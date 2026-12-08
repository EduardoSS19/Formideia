"""Private, quota-accounted image bundles. No HTTP routes or public delivery.

All objects are reserved before any network write. Partial failures retain the
whole reservation for reconciliation. Keys carry hashes and use explicit site
namespaces; never share an object's storage quota across unrelated accounts.
"""
import logging
from concurrent.futures import ThreadPoolExecutor
from time import perf_counter
from hashlib import sha256
from uuid import uuid4

from django.conf import settings
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Sum

from portfolio.models import ArtistProfile
from tenancy.image_pipeline import PIPELINE_VERSION, FULL_RECIPE, prepare_image, validate_recipe
from tenancy.media_storage import TenantMediaStorage
from tenancy.r2_storage import PrivateR2Storage
from tenancy.models import ArtistAccount, TenantAsset, TenantImageEdit


logger = logging.getLogger(__name__)


def _verify_object(backend, key, expected):
    # The streamed read already checks the exact byte count and SHA-256.
    # A separate storage.size() is an extra HEAD per object, not extra integrity.
    digest = sha256()
    size = 0
    with backend.open(key, "rb") as stream:
        while True:
            chunk = stream.read(1024 * 1024)
            if not chunk:
                break
            size += len(chunk)
            if size > len(expected):
                raise ValidationError("Tamanho do objeto não confere.")
            digest.update(chunk)
    if size != len(expected) or digest.digest() != sha256(expected).digest():
        raise ValidationError("Integridade do objeto não confere.")


def _put_pair(backend, pair):
    # No ORM access from threads. The caller checks membership before and
    # after each bounded batch; any uncertain result fails the whole bundle.
    key, data = pair
    if backend.put_verified_bundle_object(key, data) != key:
        raise ValidationError("O armazenamento alterou a chave reservada.")


class TenantImageBundles(TenantMediaStorage):
    def save_bundle(self, upload, *, require_quota=False, recipe=None, source=None, category=""):
        self._authorize(write=True)
        backend = self.storage
        if source is not None and recipe is None:
            raise ValidationError("Origem dos ajustes inválida.")
        if recipe is not None:
            recipe = validate_recipe(recipe)
            if source is not None and (source.portfolio_id != self.site_id or source.state != TenantAsset.State.STORED):
                raise PermissionDenied("Invalid source.")
        started = perf_counter()
        compact = getattr(settings, "TENANT_MEDIA_COMPACT_VARIANTS", False)
        fast_lossless = getattr(settings, "TENANT_MEDIA_FAST_LOSSLESS", False)
        bundle = prepare_image(upload, recipe=recipe, compact=compact, fast_lossless=fast_lossless)
        prepared = perf_counter()
        if source is not None and (source.size_bytes != len(bundle.original) or source.storage_key.rsplit('/', 1)[-1].split('.')[0] != bundle.original_sha256):
            raise ValidationError("Integridade do original não confere.")
        bundle_id = uuid4().hex
        root = f"sites/{self.site_id}/bundles/{bundle_id}/"
        ext = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}[bundle.source_format]
        original_key = f"{root}original/{bundle.original_sha256}.{ext}"
        objects = [(original_key, bundle.original)]
        for item in bundle.renditions:
            key = (f"{root}renditions/{PIPELINE_VERSION}/"
                   f"{item.width}x{item.height}-{item.sha256}.{item.extension}")
            objects.append((key, item.content))

        with transaction.atomic():
            account_id = ArtistProfile.objects.values_list("account_id", flat=True).get(pk=self.site_id)
            if account_id is None:
                raise PermissionDenied("Site without an account.")
            account = ArtistAccount.objects.select_for_update().get(pk=account_id)
            self._authorize(write=True)
            if require_quota and account.storage_limit_bytes is None:
                raise ValidationError("Configure a cota de armazenamento da conta.",
                                      code="storage_quota_not_configured")
            used = TenantAsset.objects.filter(portfolio__account=account).aggregate(total=Sum("size_bytes"))["total"] or 0
            if account.storage_limit_bytes is not None and used + bundle.total_bytes > account.storage_limit_bytes:
                raise ValidationError("Limite de armazenamento da conta atingido.", code="storage_quota_exceeded")
            TenantAsset.objects.bulk_create([
                TenantAsset(portfolio_id=self.site_id, uploaded_by=self.user,
                            storage_key=key, size_bytes=len(data), library_category=(category if source is None else source.library_category) if key == original_key else "")
                for key, data in objects
            ])
            if source is not None:
                source = TenantAsset.objects.select_for_update().get(pk=source.pk, portfolio_id=self.site_id, state=TenantAsset.State.STORED)
                TenantImageEdit.objects.create(original=TenantAsset.objects.get(storage_key=original_key), source=source, recipe=recipe)
            elif recipe is not None and recipe != FULL_RECIPE:
                # A first-upload crop owns its pristine original. No uncropped
                # rendition bundle is allocated; later edits use this root.
                original = TenantAsset.objects.get(storage_key=original_key)
                TenantImageEdit.objects.create(original=original, source=original, recipe=recipe)
        rows = TenantAsset.objects.filter(portfolio_id=self.site_id, storage_key__startswith=root)
        reserved = perf_counter()
        write_seconds = verify_seconds = 0.0
        fast = getattr(settings, "TENANT_R2_VERIFIED_PUT", False) and isinstance(backend, PrivateR2Storage)
        parallel = fast and getattr(settings, "TENANT_R2_PARALLEL_PUT", False)
        try:
            if parallel:
                # At most two in-flight PUTs per active request. Initialize
                # the shared boto3 client on the request thread first.
                self._authorize(write=True)
                backend.verified_client
                with ThreadPoolExecutor(max_workers=2) as executor:
                    for offset in range(0, len(objects), 2):
                        self._authorize(write=True)
                        before = perf_counter()
                        list(executor.map(lambda pair: _put_pair(backend, pair), objects[offset:offset+2]))
                        write_seconds += perf_counter() - before
            else:
                for key, data in objects:
                    self._authorize(write=True)
                    before = perf_counter()
                    stored = (backend.put_verified_bundle_object(key, data) if fast
                              else backend.save(key, ContentFile(data)))
                    write_seconds += perf_counter() - before
                    if stored != key:
                        raise ValidationError("O armazenamento alterou a chave reservada.")
                    if not fast:
                        before = perf_counter()
                        _verify_object(backend, key, data)
                        verify_seconds += perf_counter() - before
            self._authorize(write=True)
            with transaction.atomic():
                updated = rows.filter(state=TenantAsset.State.PENDING).update(state=TenantAsset.State.STORED)
                if updated != len(objects):
                    raise ValidationError("Registro incompleto do conjunto de mídia.")
        except Exception:
            rows.update(state=TenantAsset.State.FAILED)
            raise
        logger.info("media_bundle_complete objects=%d bytes=%d prepare_ms=%.0f reserve_ms=%.0f write_ms=%.0f verify_ms=%.0f total_ms=%.0f verified_put=%s compact=%s parallel_put=%s fast_lossless=%s",
                    len(objects), bundle.total_bytes, (prepared-started)*1000,
                    (reserved-prepared)*1000, write_seconds*1000, verify_seconds*1000,
                    (perf_counter()-started)*1000, fast, compact, parallel, fast_lossless)
        # Internal metadata only. Never send original keys or signed URLs to
        # the public frontend. A separate delivery boundary is required.
        return {"id": bundle_id, "original_key": original_key,
                "rendition_keys": [key for key, _ in objects[1:]],
                "total_bytes": bundle.total_bytes}
