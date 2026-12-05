"""Storage primitives for new tenants. No HTTP upload/download routes yet.

A private storage backend must be explicitly configured before integration.
Do not use the legacy public Cloudinary storage for unpublished assets.
"""
import re
from io import BytesIO
from uuid import uuid4

from django.core.exceptions import PermissionDenied, ValidationError
from django.core.files.base import ContentFile
from django.core.files.storage import storages
from django.db import transaction
from django.db.models import Sum
from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, TenantAsset
from PIL import Image, UnidentifiedImageError

from portfolio.tenant_content import PortfolioContent

MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 20_000_000
MAX_ENCODED_BYTES = 15 * 1024 * 1024
IMAGE_FORMATS = frozenset({"JPEG", "PNG", "WEBP"})
ASSET_NAME = re.compile(r"[0-9a-f]{32}\.(?:jpg|png)")


def _site_prefix(site_id):
    if type(site_id) is not int or site_id <= 0:
        raise ValueError("An explicit positive site ID is required.")
    return f"sites/{site_id}/images/"


def _normalize_image(upload):
    """Decode actual image bytes; discard embedded metadata and client names."""
    data = upload.read(MAX_IMAGE_BYTES + 1)
    if not data or len(data) > MAX_IMAGE_BYTES:
        raise ValidationError("Imagem vazia ou muito grande.")
    try:
        with Image.open(BytesIO(data)) as source:
            if source.format not in IMAGE_FORMATS or source.width * source.height > MAX_IMAGE_PIXELS or getattr(source, "n_frames", 1) != 1:
                raise ValidationError("Formato, dimensões ou animação não permitidos.")
            source.load()
            alpha = "A" in source.getbands() or "transparency" in source.info
            normalized = source.convert("RGBA" if alpha else "RGB")
            normalized.info.clear()
            output = BytesIO()
            normalized.save(output, format="PNG" if alpha else "JPEG", **({} if alpha else {"quality": 88}))
            if output.tell() > MAX_ENCODED_BYTES:
                raise ValidationError("Imagem processada muito grande.")
            return output.getvalue(), "png" if alpha else "jpg"
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise ValidationError("Arquivo de imagem inválido.") from exc


class TenantMediaStorage:
    """Storage boundary: membership rechecked at every operation.

    A caller must additionally validate asset registry ownership before exposing
    reads in HTTP. No deletion or public URL method is provided in this phase.
    The storage argument supports isolated tests; application code must use a
    dedicated private backend, never the default public media storage.
    """
    def __init__(self, user, site_id, *, storage=None):
        self.user = user
        self.site_id = site_id
        self.prefix = _site_prefix(site_id)
        self._storage = storage

    @property
    def storage(self):
        if self._storage is None:
            return storages["tenant_private"]
        return self._storage

    def _authorize(self, *, write=False):
        return PortfolioContent.for_member(self.user, self.site_id, write=write)

    def _check_key(self, key):
        if not isinstance(key, str) or not key.startswith(self.prefix) or not ASSET_NAME.fullmatch(key[len(self.prefix):]):
            raise PermissionDenied("Invalid site asset key.")
        return key

    def save_image(self, upload):
        self._authorize(write=True)
        data, extension = _normalize_image(upload)
        name = self.prefix + uuid4().hex + "." + extension
        # Resolve the backend before reserving capacity. Never silently fall
        # back to the legacy public backend.
        backend = self.storage
        with transaction.atomic():
            account_id = ArtistProfile.objects.values_list("account_id", flat=True).get(pk=self.site_id)
            if account_id is None:
                raise PermissionDenied("Site without an account.")
            account = ArtistAccount.objects.select_for_update().get(pk=account_id)
            self._authorize(write=True)
            # Pending/failed uploads reserve capacity until reconciliation.
            used = TenantAsset.objects.filter(portfolio__account=account).aggregate(total=Sum("size_bytes"))["total"] or 0
            if account.storage_limit_bytes is not None and used + len(data) > account.storage_limit_bytes:
                raise ValidationError("Limite de armazenamento da conta atingido.", code="storage_quota_exceeded")
            asset = TenantAsset.objects.create(portfolio_id=self.site_id, uploaded_by=self.user,
                                               storage_key=name, size_bytes=len(data))
        try:
            stored = self._check_key(backend.save(name, ContentFile(data)))
            if stored != name or backend.size(stored) != len(data):
                raise ValidationError("O armazenamento não preservou o objeto registrado.")
        except Exception:
            # Failure may occur after the object was written. Keep the reservation
            # visible to operators rather than guessing that no bytes were used.
            TenantAsset.objects.filter(pk=asset.pk).update(state=TenantAsset.State.FAILED)
            raise
        TenantAsset.objects.filter(pk=asset.pk).update(state=TenantAsset.State.STORED)
        return stored

    def open_image(self, key):
        self._authorize()
        key = self._check_key(key)
        if not TenantAsset.objects.filter(portfolio_id=self.site_id, storage_key=key, state=TenantAsset.State.STORED).exists():
            raise PermissionDenied("Unregistered asset.")
        return self.storage.open(key, "rb")
