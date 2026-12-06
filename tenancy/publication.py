"""Explicit operator-approved publication of verified renditions only.

Public copies use the existing TenantAsset ledger and account quota. A failed
or interrupted write keeps its reservation. No original is ever copied.
This service is not attached to editorial publication yet.
"""
import re
from hashlib import sha256
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.files.storage import storages
from django.db import transaction
from django.db.models import Sum
from portfolio.models import ArtistProfile
from tenancy.models import ArtistAccount, TenantAsset
from tenancy.image_pipeline import MAX_RENDITION_BYTES

BUNDLE = re.compile(r"[a-f0-9]{32}")
VARIANT = re.compile(r"([1-9][0-9]{0,3})x([1-9][0-9]{0,3})-([a-f0-9]{64})\.(webp|jpg|png)")
TYPES = {"webp":"image/webp","jpg":"image/jpeg","png":"image/png"}
PUBLICATION_MARKER = "_published"


def require_operator(user):
    if not (user.is_authenticated and user.is_active and user.is_superuser):
        raise PermissionDenied("Platform operator required.")


def roots(site, bundle):
    if not isinstance(bundle, str) or not BUNDLE.fullmatch(bundle):
        raise ValidationError("Conjunto inválido.")
    if not site.account_id or max(site.pk, site.account_id) >= 10**15:
        raise ValidationError("Site sem conta válida.")
    return (f"sites/{site.pk}/bundles/{bundle}/",
            f"accounts/{site.account_id}/sites/{site.pk}/{bundle}/")


def variants(site, root):
    rows = list(TenantAsset.objects.filter(portfolio=site, storage_key__startswith=root))
    original = [row for row in rows if row.storage_key.startswith(root+"original/")]
    if len(original) != 1 or any(row.state != TenantAsset.State.STORED for row in rows):
        raise ValidationError("Conjunto privado incompleto.")
    result = []
    for row in rows:
        if row == original[0]:
            continue
        prefix = root+"renditions/v1/"
        name = row.storage_key.removeprefix(prefix)
        match = VARIANT.fullmatch(name)
        if not row.storage_key.startswith(prefix) or not match or max(int(match[1]),int(match[2])) > 2560 or not 0 < row.size_bytes <= MAX_RENDITION_BYTES:
            raise ValidationError("Versão inválida.")
        result.append((row, name, match[3], match[4]))
    if not result:
        raise ValidationError("Nenhuma versão disponível.")
    return result


class PublishedR2:
    """Dedicated non-public bucket; the Worker is the only delivery entry."""
    def __init__(self):
        from django.conf import settings
        import boto3
        from botocore.config import Config
        cfg = settings.TENANT_PUBLIC_R2
        if not cfg:
            raise ValidationError("Publicação R2 desativada.")
        self.bucket = cfg["bucket"]
        self.client = boto3.client("s3", endpoint_url=cfg["endpoint"], region_name="auto",
            aws_access_key_id=cfg["key"], aws_secret_access_key=cfg["secret"],
            config=Config(signature_version="s3v4", s3={"addressing_style":"path"},
                          connect_timeout=5, read_timeout=30, retries={"max_attempts":2}))

    def put(self, key, data, metadata, content_type):
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data,
            Metadata=metadata, ContentType=content_type, CacheControl="public, max-age=60",
            IfNoneMatch="*")
        response = self.client.get_object(Bucket=self.bucket, Key=key)
        with response["Body"] as body:
            actual = body.read(len(data)+1)
        if actual != data or response.get("Metadata") != metadata:
            raise ValidationError("Cópia pública não confere.")

    def remove(self, key):
        from botocore.exceptions import ClientError
        self.client.delete_object(Bucket=self.bucket, Key=key)
        try:
            self.client.head_object(Bucket=self.bucket, Key=key)
        except ClientError as exc:
            if exc.response.get("ResponseMetadata",{}).get("HTTPStatusCode") == 404:
                return
            raise
        raise ValidationError("Exclusão pública não confirmada.")

    def activate(self, root, site, names):
        self.client.put_object(
            Bucket=self.bucket, Key=root + PUBLICATION_MARKER, Body=b"",
            Metadata={"visibility": "published", "account_id": str(site.account_id),
                      "site_id": str(site.pk), "variants": ",".join(sorted(names))},
            IfNoneMatch="*",
        )


class PublicationService:
    def __init__(self, user, site_id, *, private=None, public=None):
        self.user = user
        self.site_id = site_id
        self._authorize()
        self.private = private if private is not None else storages["tenant_private"]
        self.public = public if public is not None else PublishedR2()

    def _authorize(self):
        require_operator(self.user)

    def publish(self, bundle):
        self._authorize()
        with transaction.atomic():
            site = ArtistProfile.objects.get(pk=self.site_id)
            root, public_root = roots(site, bundle)
            account = ArtistAccount.objects.select_for_update().get(pk=site.account_id, is_active=True)
            sources = variants(site, root)
            existing = TenantAsset.objects.filter(portfolio=site, storage_key__startswith=public_root)
            if existing.exists():
                raise ValidationError("Publicação existente ou pendente; revise antes de repetir.")
            total = sum(row.size_bytes for row, *_ in sources)
            used = TenantAsset.objects.filter(portfolio__account=account).aggregate(total=Sum("size_bytes"))["total"] or 0
            if account.storage_limit_bytes is None or used+total > account.storage_limit_bytes:
                raise ValidationError("Cota insuficiente ou não configurada.", code="storage_quota_exceeded")
            TenantAsset.objects.bulk_create([TenantAsset(portfolio=site, uploaded_by=self.user,
                storage_key=public_root+name, size_bytes=row.size_bytes) for row,name,_,_ in sources])
        verified_keys = []
        activation_attempted = False
        try:
            for row, name, digest, ext in sources:
                self._authorize()
                with self.private.open(row.storage_key,"rb") as stream:
                    data = stream.read(row.size_bytes+1)
                if len(data) != row.size_bytes or sha256(data).hexdigest() != digest:
                    raise ValidationError("Versão privada corrompida.")
                self.public.put(public_root+name, data, {"visibility":"published",
                    "account_id":str(site.account_id),"site_id":str(site.pk),"sha256":digest}, TYPES[ext])
                verified_keys.append(public_root+name)
            # The Worker ignores every rendition until the whole bundle is verified.
            self._authorize()
            activation_attempted = True
            self.public.activate(public_root, site, [name for _, name, _, _ in sources])
            with transaction.atomic():
                changed = existing.filter(state=TenantAsset.State.PENDING).update(state=TenantAsset.State.STORED)
                if changed != len(sources):
                    raise ValidationError("Registro de publicação inconsistente.")
        except Exception:
            # Activation can succeed at R2 even if the client loses its response.
            # Retain that complete bundle for explicit revocation. Before
            # activation, only compensate confirmed writes.
            if not activation_attempted:
                for key in verified_keys:
                    try:
                        self.public.remove(key)
                    except Exception:
                        pass
            existing.update(state=TenantAsset.State.FAILED)
            raise
        return [public_root+name for _,name,_,_ in sources]

    def revoke(self, bundle, *, only_unreferenced=False, reconcile_pending=False):
        require_operator(self.user)
        if reconcile_pending and not only_unreferenced:
            raise ValidationError("Conciliação exige checagem de referências.")
        with transaction.atomic():
            site = ArtistProfile.objects.get(pk=self.site_id)
            _, root = roots(site, bundle)
            ArtistAccount.objects.select_for_update().get(pk=site.account_id)
            rows = TenantAsset.objects.filter(portfolio=site, storage_key__startswith=root)
            locked = list(rows.select_for_update().order_by("pk"))
            if only_unreferenced:
                from tenancy.work_publication import assert_unreferenced
                assert_unreferenced(site, bundle)
            if any(row.state == TenantAsset.State.PENDING for row in locked) and not reconcile_pending:
                raise ValidationError("Operação pendente; requer conciliação manual.")
            keys = [row.storage_key for row in locked]
            if any(not VARIANT.fullmatch(key.removeprefix(root)) for key in keys):
                raise ValidationError("Chave pública inválida.")
            rows.update(state=TenantAsset.State.PENDING)
        try:
            if keys:
                self.public.remove(root + PUBLICATION_MARKER)
            for key in keys:
                self.public.remove(key)
        except Exception:
            rows.update(state=TenantAsset.State.FAILED)
            raise
        rows.delete()
        return len(keys)
