"""Durable PostgreSQL publication queue. No network writes in HTTP requests."""
import json
import logging

from django.conf import settings
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import connection, transaction
from contextlib import contextmanager
from django.http import JsonResponse
from django.utils import timezone
from portfolio.tenant_content import PortfolioContent
from tenancy.models import (ArtistAccount, TenantAsset, TenantWorkPublicationJob,
    TenantPublishedWorkCover, TenantPublishedWorkGalleryImage)
from tenancy.publication import PublicationService, roots, variants
from tenancy.work_publication import (
    publication_enabled, selected_media, selection_bundle, prepared_bundle,
    apply_snapshot, publish_prepared_work,
)

logger = logging.getLogger(__name__)
ACTIVE = ("queued", "running")
MAX_ACTIVE_PER_ACCOUNT = 10


def queue_enabled():
    return publication_enabled() and getattr(settings, "TENANT_PUBLICATION_QUEUE_ENABLED", False)


def snapshot(profile, work):
    cover, gallery = selected_media(profile, work)
    return {
        "site": profile.pk, "category": work.category_id,
        "cover": selection_bundle(profile, cover.original) if cover else None,
        "gallery": [selection_bundle(profile, row.original) for row in gallery],
    }


def bundles_for(data):
    return list(dict.fromkeys(([data["cover"]] if data["cover"] else []) + data["gallery"]))


def job_data(job):
    if not job:
        return None
    return {"status": job.status, "total": job.total, "completed": job.completed, "error": job.error}


class AutoPublicationBlocked(Exception):
    def response(self):
        return JsonResponse({"error": "publication_unavailable", "message": str(self)}, status=409)


def queue_after_edit(profile, work, user):
    """Called in the same transaction as an edit, holding the work row lock."""
    if not queue_enabled() or not work.is_active or not work.category.is_active:
        return None
    PortfolioContent.for_member(user, profile.pk, write=True)
    selection = snapshot(profile, work)
    job = TenantWorkPublicationJob.objects.select_for_update().filter(work=work).first()
    if job and job.status == "running":
        # Never change the authorization or selection of an in-flight copy.
        # Record the latest authorized edit for promotion at a safe boundary.
        job.pending_edit = {"selection": selection, "user_id": user.pk} if selection != job.snapshot else None
        job.save(update_fields=["pending_edit", "updated_at"])
        return job_data(job)
    if job and job.status == "failed" and job.error == "reconciliation_required":
        # Keep the visible error and do not replay ambiguous storage writes.
        return job_data(job)
    cover, gallery = selected_media(profile, work)
    published_cover = TenantPublishedWorkCover.objects.filter(work=work).values_list("original_id", flat=True).first()
    published_gallery = list(TenantPublishedWorkGalleryImage.objects.filter(work=work).order_by("position", "pk").values_list("original_id", flat=True))
    desired_cover = cover.original_id if cover else None
    desired_gallery = [row.original_id for row in gallery if row.original_id != desired_cover]
    if desired_cover == published_cover and desired_gallery == published_gallery:
        if job and job.status == "queued":
            job.status = "cancelled"
            job.pending_edit = None
            job.save(update_fields=["status", "pending_edit", "updated_at"])
        return job_data(job) if job else None
    if not settings.TENANT_PUBLIC_MEDIA_HOST or not settings.TENANT_PUBLIC_R2 or "tenant_private" not in settings.STORAGES:
        raise AutoPublicationBlocked("Entrega pública indisponível. A alteração não foi salva.")
    account = ArtistAccount.objects.select_for_update().get(pk=profile.account_id, is_active=True)
    if not job or job.status != "queued":
        if TenantWorkPublicationJob.objects.filter(work__category__portfolio__account=account, status__in=ACTIVE).count() >= MAX_ACTIVE_PER_ACCOUNT:
            raise AutoPublicationBlocked("Fila de publicação cheia. Tente salvar novamente após a conclusão.")
    job, _ = TenantWorkPublicationJob.objects.update_or_create(work=work, defaults={
        "requested_by": user, "snapshot": selection, "pending_edit": None,
        "status": "queued", "total": len(bundles_for(selection)), "completed": 0, "error": "",
    })
    return job_data(job)


def promote_pending_edit(profile, work, job):
    """Under the work and job locks, requeue only a recorded authorized edit.

    Called before any writes or after all copies are confirmed, never after an
    uncertain storage operation. An out-of-band change still fails closed.
    """
    pending = job.pending_edit
    if not pending or not work.is_active or not work.category.is_active or snapshot(profile, work) != pending["selection"]:
        return False
    from django.contrib.auth import get_user_model
    user = get_user_model().objects.filter(pk=pending["user_id"], is_active=True).first()
    if user is None:
        raise PermissionDenied
    PortfolioContent.for_member(user, profile.pk, write=True)
    job.requested_by = user
    job.snapshot = pending["selection"]
    job.pending_edit = None
    job.status = "queued"
    job.total = len(bundles_for(job.snapshot))
    job.completed = 0
    job.error = ""
    job.save(update_fields=["requested_by", "snapshot", "pending_edit", "status", "total", "completed", "error", "updated_at"])
    return True


def publication_request(request, profile, work_id):
    works = PortfolioContent(profile.pk).works()
    if request.method == "GET":
        work = works.filter(pk=work_id).first()
        if not work:
            return JsonResponse({"error": "work_not_found"}, status=404)
        return JsonResponse({"id": work.pk, "published": work.is_active,
                             "job": job_data(TenantWorkPublicationJob.objects.filter(work=work).first())})
    try:
        if request.content_type != "application/json" or len(request.body) > 4096:
            raise ValueError
        data = json.loads(request.body)
        if not isinstance(data, dict) or set(data) != {"published"} or type(data["published"]) is not bool:
            raise ValueError
    except ValueError:
        return JsonResponse({"error": "invalid_publication_state"}, status=400)
    try:
        with transaction.atomic():
            work = works.select_for_update(of=("self",)).filter(pk=work_id).first()
            if not work:
                return JsonResponse({"error": "work_not_found"}, status=404)
            job = TenantWorkPublicationJob.objects.select_for_update().filter(work=work).first()
            if job and job.status in ACTIVE:
                if data["published"]:
                    return JsonResponse({"id": work.pk, "published": work.is_active, "job": job_data(job)}, status=202)
                if job.status == "running":
                    return JsonResponse({"error": "publication_busy", "message": "Aguarde o processamento terminar antes de despublicar."}, status=409)
                job.status = "cancelled"
                job.save(update_fields=["status", "updated_at"])
            if not data["published"]:
                response = publish_prepared_work(request, profile, work_id)
                if response.status_code == 200 and job:
                    job.status = "cancelled"
                    job.save(update_fields=["status", "updated_at"])
                return response
            if not work.category.is_active:
                raise ValidationError("Ative a categoria antes de publicar.")
            selection = snapshot(profile, work)
            bundles = bundles_for(selection)
            if not bundles:
                response = publish_prepared_work(request, profile, work_id)
                if response.status_code == 200 and job:
                    job.delete()
                return response
            if not settings.TENANT_PUBLIC_MEDIA_HOST or not settings.TENANT_PUBLIC_R2 or "tenant_private" not in settings.STORAGES:
                raise ValidationError("Entrega pública R2 indisponível.")
            # Bound queue growth across all sites of the account.
            account = ArtistAccount.objects.select_for_update().get(pk=profile.account_id, is_active=True)
            count = TenantWorkPublicationJob.objects.filter(work__category__portfolio__account=account, status__in=ACTIVE).count()
            if count >= MAX_ACTIVE_PER_ACCOUNT:
                return JsonResponse({"error": "publication_queue_full", "message": "Há muitas obras na fila. Tente novamente após a conclusão."}, status=429)
            job, _ = TenantWorkPublicationJob.objects.update_or_create(
                work=work, defaults={"requested_by": request.user, "snapshot": selection,
                "status": "queued", "total": len(bundles), "completed": 0, "error": "", "pending_edit": None},
            )
            return JsonResponse({"id": work.pk, "published": work.is_active, "job": job_data(job)}, status=202)
    except ValidationError:
        return JsonResponse({"error": "publication_unavailable", "message": "Revise a categoria, as imagens e a configuração de publicação."}, status=409)


class JobPublicationService(PublicationService):
    """Narrow authorization: an active job may publish only its selected bundles."""
    def __init__(self, job, *, private=None, public=None):
        self.job_id = job.pk
        self.allowed = set(bundles_for(job.snapshot))
        super().__init__(job.requested_by, job.snapshot["site"], private=private, public=public)

    def _authorize(self):
        if not queue_enabled() or not TenantWorkPublicationJob.objects.filter(
            pk=self.job_id, requested_by=self.user, status="running",
            work__category__portfolio_id=self.site_id,
        ).exists():
            raise PermissionDenied
        PortfolioContent.for_member(self.user, self.site_id, write=True)

    def publish(self, bundle):
        if bundle not in self.allowed:
            raise PermissionDenied
        return super().publish(bundle)

    def revoke(self, bundle):
        raise PermissionDenied


# Session advisory lock: one processor/maintenance command per database.
# Never use a transaction-pooling connection for this command.
WORKER_LOCK = 913470611


@contextmanager
def exclusive_worker():
    if connection.vendor != "postgresql":
        raise RuntimeError("Publication worker requires PostgreSQL.")
    connection.ensure_connection()
    session = connection.connection
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_try_advisory_lock(%s)", [WORKER_LOCK])
        acquired = cursor.fetchone()[0]
    if not acquired:
        raise RuntimeError("Another publication worker or maintenance command is active.")
    try:
        yield
    finally:
        if connection.connection is session:
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_advisory_unlock(%s)", [WORKER_LOCK])


def recover_interrupted_jobs():
    """Only run under exclusive_worker, before claiming new work.

    Never replay uncertain R2 operations or release their reservations.
    """
    return TenantWorkPublicationJob.objects.filter(status="running").update(
        status="failed", error="reconciliation_required", updated_at=timezone.now(),
    )


def claim_job():
    with transaction.atomic():
        job = TenantWorkPublicationJob.objects.select_for_update(skip_locked=True).filter(status="queued").order_by("updated_at", "pk").first()
        if not job:
            return None
        job.status = "running"
        job.save(update_fields=["status", "updated_at"])
        return job.pk


def process_next(*, private=None, public=None, heartbeat=None):
    if not queue_enabled():
        return False
    job_id = claim_job()
    if job_id is None:
        return False
    try:
        job = TenantWorkPublicationJob.objects.select_related("requested_by", "work__category__portfolio").get(pk=job_id)
        profile = job.work.category.portfolio
        with transaction.atomic():
            work = PortfolioContent(profile.pk).works().select_for_update(of=("self",)).get(pk=job.work_id)
            locked = TenantWorkPublicationJob.objects.select_for_update().get(pk=job_id)
            if snapshot(profile, work) != locked.snapshot:
                if promote_pending_edit(profile, work, locked):
                    return True
                raise ValidationError("Selection changed.", code="selection_changed")
        service = JobPublicationService(job, private=private, public=public)
        for bundle in bundles_for(job.snapshot):
            if heartbeat:
                heartbeat()
            service._authorize()
            _, root = roots(profile, bundle)
            if TenantAsset.objects.filter(portfolio=profile, storage_key__startswith=root).exists():
                # Do not retry an uncertain write. Reuse only complete stored bundles.
                with transaction.atomic():
                    prepared_bundle(profile, bundle)
            else:
                service.publish(bundle)
            TenantWorkPublicationJob.objects.filter(pk=job_id, status="running").update(
                completed=job.completed+1, updated_at=timezone.now())
            job.completed += 1
        with transaction.atomic():
            work = PortfolioContent(profile.pk).works().select_for_update(of=("self",)).get(pk=job.work_id)
            locked = TenantWorkPublicationJob.objects.select_for_update().get(pk=job_id)
            service._authorize()
            if not work.category.is_active or snapshot(profile, work) != locked.snapshot:
                if promote_pending_edit(profile, work, locked):
                    return True
                raise ValidationError("Selection changed.", code="selection_changed")
            apply_snapshot(profile, work)
            locked.status = "succeeded"
            locked.completed = locked.total
            locked.error = ""
            locked.save(update_fields=["status", "completed", "error", "updated_at"])
    except (ValidationError, PermissionDenied) as exc:
        code = getattr(exc, "code", None)
        error = code if code in ("selection_changed", "storage_quota_exceeded") else "publication_blocked"
        TenantWorkPublicationJob.objects.filter(pk=job_id, status="running").update(status="failed", error=error, updated_at=timezone.now())
        logger.warning("Publication job %s blocked: %s", job_id, error)
    except Exception:
        TenantWorkPublicationJob.objects.filter(pk=job_id, status="running").update(status="failed", error="reconciliation_required", updated_at=timezone.now())
        logger.exception("Publication job %s requires reconciliation", job_id)
    return True
