"""Opt-in durable image processing core, intentionally not exposed via HTTP yet.

One verified original PUT before enqueue; the worker reads that same original
and creates variants without uploading another copy. The existing asset ledger
reserves the entire bounded bundle, including pending/failed jobs. An uncertain
write is never replayed or released automatically.
"""
import logging
from contextlib import contextmanager
from hashlib import sha256
from io import BytesIO
from uuid import uuid4

from django.conf import settings
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.files.storage import storages
from django.db import connection, transaction
from django.db.models import Sum
from django.utils import timezone
from PIL import Image, UnidentifiedImageError

from portfolio.tenant_content import PortfolioContent
from tenancy.image_pipeline import (
    FULL_RECIPE, MAX_BUNDLE_BYTES, MAX_SOURCE_BYTES, MAX_SOURCE_PIXELS,
    PIPELINE_VERSION, SOURCE_FORMATS, prepare_image, validate_recipe,
)
from tenancy.models import ArtistAccount, TenantAsset, TenantImageEdit, TenantImageUploadJob
from tenancy.r2_storage import PrivateR2Storage

logger = logging.getLogger(__name__)
ACTIVE = ("receiving", "queued", "running")
MAX_ACTIVE_PER_ACCOUNT = 6
WORKER_LOCK = 913470612
EXTENSIONS = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}


def queue_enabled():
    return (getattr(settings, "TENANT_MEDIA_QUEUE_ENABLED", False)
            and getattr(settings, "TENANT_MEDIA_UPLOADS_ENABLED", False)
            and getattr(settings, "TENANT_R2_VERIFIED_PUT", False))


def storage_for(private=None):
    if private is not None:  # Explicit test injection only.
        return private
    backend = storages["tenant_private"]
    if not isinstance(backend, PrivateR2Storage):
        raise ValidationError("Private R2 required.")
    return backend


def root_for(job):
    return f"sites/{job.original.portfolio_id}/bundles/{job.id.hex}/"


def bundle_rows(job):
    return TenantAsset.objects.filter(portfolio_id=job.original.portfolio_id,
                                     storage_key__startswith=root_for(job))


def authorize(job):
    if not queue_enabled() or not job.original.uploaded_by_id:
        raise PermissionDenied
    return PortfolioContent.for_member(job.original.uploaded_by, job.original.portfolio_id, write=True)


def header(data):
    if not 0 < len(data) <= MAX_SOURCE_BYTES:
        raise ValidationError("Invalid image size.", code="image_size_invalid")
    try:
        with Image.open(BytesIO(data)) as source:
            if (source.format not in SOURCE_FORMATS or source.width * source.height > MAX_SOURCE_PIXELS
                    or getattr(source, "n_frames", 1) != 1):
                raise ValidationError("Invalid image.")
            return source.format
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise ValidationError("Invalid image.") from exc


def fail_job(job_id, error="reconciliation_required"):
    with transaction.atomic():
        job = TenantImageUploadJob.objects.select_for_update().select_related("original").get(pk=job_id)
        if job.status not in ACTIVE:
            return
        # Scope to this job's unique bundle plus its exact original row.
        bundle_rows(job).filter(state=TenantAsset.State.PENDING).update(state=TenantAsset.State.FAILED)
        TenantAsset.objects.filter(pk=job.original_id, state=TenantAsset.State.PENDING).update(state=TenantAsset.State.FAILED)
        job.status, job.error = "failed", error
        job.save(update_fields=["status", "error", "updated_at"])


def enqueue(user, site_id, upload, *, recipe=None, private=None, category=""):
    """Reserve and durably receive the original; no rendition encoding here."""
    if not queue_enabled():
        raise PermissionDenied
    PortfolioContent.for_member(user, site_id, write=True)
    # Resolve the actual site/account independently of the membership return value.
    from portfolio.models import ArtistProfile
    site = ArtistProfile.objects.get(pk=site_id)
    if not site.account_id:
        raise PermissionDenied
    backend = storage_for(private)
    recipe = validate_recipe(FULL_RECIPE if recipe is None else recipe)
    data = upload.read(MAX_SOURCE_BYTES + 1)
    fmt = header(data)
    job_id = uuid4()
    key = f"sites/{site_id}/bundles/{job_id.hex}/original/{sha256(data).hexdigest()}.{EXTENSIONS[fmt]}"
    with transaction.atomic():
        account = ArtistAccount.objects.select_for_update().get(pk=site.account_id, is_active=True)
        PortfolioContent.for_member(user, site_id, write=True)
        if account.storage_limit_bytes is None:
            raise ValidationError("Quota not configured.", code="storage_quota_not_configured")
        if TenantImageUploadJob.objects.filter(
                original__portfolio__account=account, status__in=ACTIVE).count() >= MAX_ACTIVE_PER_ACCOUNT:
            raise ValidationError("Upload queue full.", code="upload_queue_full")
        used = TenantAsset.objects.filter(portfolio__account=account).aggregate(total=Sum("size_bytes"))["total"] or 0
        # Conservative worst-case reservation; synchronous uploads see the same
        # ledger and cannot spend this space while the worker is processing.
        if used + MAX_BUNDLE_BYTES > account.storage_limit_bytes:
            raise ValidationError("Insufficient quota.", code="storage_quota_exceeded")
        original = TenantAsset.objects.create(portfolio=site, uploaded_by=user,
            storage_key=key, size_bytes=MAX_BUNDLE_BYTES, library_category=category)
        job = TenantImageUploadJob.objects.create(id=job_id, original=original,
            source_bytes=len(data), recipe=recipe)
    try:
        authorize(job)
        if backend.put_verified_bundle_object(key, data) != key:
            raise ValidationError("Storage changed reserved key.")
        authorize(job)
        if TenantImageUploadJob.objects.filter(pk=job_id, status="receiving").update(
                status="queued", updated_at=timezone.now()) != 1:
            raise ValidationError("Upload job changed unexpectedly.")
    except Exception:
        fail_job(job_id)
        raise
    job.refresh_from_db()
    return job


def claim_job():
    """One worker, oldest pending job; prefer a different account from last job."""
    with transaction.atomic():
        pending = TenantImageUploadJob.objects.select_for_update(skip_locked=True).filter(status="queued")
        last = TenantImageUploadJob.objects.filter(status__in=("running", "succeeded", "failed")).order_by(
            "-updated_at").values_list("original__portfolio__account_id", flat=True).first()
        job = pending.exclude(original__portfolio__account_id=last).order_by("created_at", "pk").first() if last else None
        if job is None:
            job = pending.order_by("created_at", "pk").first()
        if job is None:
            return None
        job.status = "running"
        job.save(update_fields=["status", "updated_at"])
        return job.pk


def recover_interrupted_jobs():
    """Under exclusive worker ownership only. Receiving jobs are not replayed."""
    ids = list(TenantImageUploadJob.objects.filter(status="running").values_list("pk", flat=True))
    for job_id in ids:
        fail_job(job_id)
    return len(ids)


def process_next(*, private=None):
    if not queue_enabled():
        return False
    job_id = claim_job()
    if job_id is None:
        return False
    try:
        job = TenantImageUploadJob.objects.select_related("original__uploaded_by", "original__portfolio").get(pk=job_id)
        authorize(job)
        original = job.original
        root = root_for(job)
        if (original.state != TenantAsset.State.PENDING or original.size_bytes != MAX_BUNDLE_BYTES
                or not original.storage_key.startswith(root + "original/")
                or not 0 < job.source_bytes <= MAX_SOURCE_BYTES):
            raise ValidationError("Invalid reserved original.")
        backend = storage_for(private)
        with backend.open(original.storage_key, "rb") as stream:
            data = stream.read(MAX_SOURCE_BYTES + 1)
        if (len(data) != job.source_bytes
                or sha256(data).hexdigest() != original.storage_key.rsplit("/", 1)[-1].split(".")[0]):
            raise ValidationError("Original integrity mismatch.")
        recipe = validate_recipe(job.recipe)
        bundle = prepare_image(BytesIO(data), recipe=recipe,
            compact=getattr(settings, "TENANT_MEDIA_COMPACT_VARIANTS", False),
            fast_lossless=getattr(settings, "TENANT_MEDIA_FAST_LOSSLESS", False))
        if (bundle.original != data or bundle.total_bytes > MAX_BUNDLE_BYTES
                or original.storage_key != f"{root}original/{bundle.original_sha256}.{EXTENSIONS[bundle.source_format]}"):
            raise ValidationError("Invalid prepared bundle.")
        objects = [(f"{root}renditions/{PIPELINE_VERSION}/{r.width}x{r.height}-{r.sha256}.{r.extension}",
                    r.content) for r in bundle.renditions]
        # Exchange worst-case reservation for actual original + derivatives
        # atomically, so quota never has an unreserved interval.
        with transaction.atomic():
            ArtistAccount.objects.select_for_update().get(pk=original.portfolio.account_id, is_active=True)
            locked = TenantImageUploadJob.objects.select_for_update().get(pk=job_id, status="running")
            asset = TenantAsset.objects.select_for_update().get(pk=locked.original_id, state=TenantAsset.State.PENDING)
            authorize(job)
            if asset.size_bytes != MAX_BUNDLE_BYTES or bundle_rows(job).exclude(pk=asset.pk).exists():
                raise ValidationError("Unexpected bundle inventory.")
            asset.size_bytes = len(data)
            asset.save(update_fields=["size_bytes", "updated_at"])
            TenantAsset.objects.bulk_create([
                TenantAsset(portfolio_id=original.portfolio_id, uploaded_by_id=original.uploaded_by_id,
                            storage_key=key, size_bytes=len(content))
                for key, content in objects
            ])
            if recipe != FULL_RECIPE:
                TenantImageEdit.objects.create(original=asset, source=asset, recipe=recipe)
        # Never upload the original a second time. All generated bytes are
        # verified by R2; no database work runs in transfer threads.
        for key, content in objects:
            authorize(job)
            if backend.put_verified_bundle_object(key, content) != key:
                raise ValidationError("Storage changed reserved key.")
        with transaction.atomic():
            locked = TenantImageUploadJob.objects.select_for_update().get(pk=job_id, status="running")
            authorize(job)
            if bundle_rows(job).filter(state=TenantAsset.State.PENDING).update(
                    state=TenantAsset.State.STORED, updated_at=timezone.now()) != len(objects) + 1:
                raise ValidationError("Incomplete reserved bundle.")
            locked.status, locked.error = "succeeded", ""
            locked.save(update_fields=["status", "error", "updated_at"])
    except Exception:
        fail_job(job_id)
        logger.exception("Private image job requires reconciliation")
    return True


@contextmanager
def exclusive_worker():
    if connection.vendor != "postgresql":
        raise RuntimeError("Image worker requires PostgreSQL.")
    connection.ensure_connection()
    session = connection.connection
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_try_advisory_lock(%s)", [WORKER_LOCK])
        acquired = cursor.fetchone()[0]
    if not acquired:
        raise RuntimeError("Another image worker is active.")
    try:
        yield session
    finally:
        if connection.connection is session:
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_advisory_unlock(%s)", [WORKER_LOCK])
