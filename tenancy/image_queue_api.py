from django.conf import settings
"""Explicit opt-in intake and status; existing synchronous API stays unchanged."""
import json
from django.core.cache import cache
from django.core.exceptions import PermissionDenied, RequestDataTooBig, ValidationError
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST
from tenancy.image_pipeline import MAX_SOURCE_BYTES, validate_recipe
from tenancy.image_upload_queue import enqueue, queue_enabled
from tenancy.media_api import enabled, payload, clean_library_category
from tenancy.models import TenantImageUploadJob
from tenancy.private_api import member_site


def available():
    return enabled() and queue_enabled()


def job_payload(profile, job):
    result = {"id": str(job.pk), "status": job.status}
    if job.status == "failed":
        result["error"] = "reconciliation_required"
    if job.status == "succeeded":
        item = payload(profile, job.pk.hex)
        if item is None:
            return None
        result["item"] = item
    return result


@require_POST
@ensure_csrf_cookie
@csrf_protect
@member_site
def image_intake(request, profile, can_change):
    if getattr(settings, "TENANT_CLOUDINARY_UPLOADS_ENABLED", False):
        return JsonResponse({"error": "r2_uploads_paused"}, status=409)
    if not available():
        return JsonResponse({"error": "media_queue_disabled"}, status=503)
    try:
        if request.content_type != "multipart/form-data" or set(request.FILES) != {"image"} or len(request.FILES.getlist("image")) != 1:
            return JsonResponse({"error": "exactly_one_image_required"}, status=400)
        recipe = None
        if set(request.POST)-{"recipe","category"} or len(request.POST.getlist("category"))>1:
            raise ValueError
        category=clean_library_category(request.POST.get("category",""))
        if "recipe" in request.POST:
            if len(request.POST.getlist("recipe")) != 1 or len(request.POST["recipe"]) > 1024:
                raise ValueError
            recipe = validate_recipe(json.loads(request.POST["recipe"]))
    except (ValueError, ValidationError, RequestDataTooBig):
        return JsonResponse({"error": "invalid_recipe"}, status=400)
    image = request.FILES["image"]
    if not 0 < image.size <= MAX_SOURCE_BYTES:
        return JsonResponse({"error": "image_size_invalid"}, status=413)
    try:
        key = f"tenant-media-upload:{profile.account_id}"
        cache.add(key, 0, 60)
        count = cache.incr(key)
    except Exception:
        return JsonResponse({"error": "rate_limiter_unavailable"}, status=503)
    if count > 6:
        return JsonResponse({"error": "upload_rate_limit"}, status=429, headers={"Retry-After": "61"})
    try:
        job = enqueue(request.user, profile.pk, image, recipe=recipe, category=category)
    except PermissionDenied:
        return JsonResponse({"error": "site_not_found"}, status=404)
    except ValidationError as exc:
        codes = {"storage_quota_not_configured": 409, "storage_quota_exceeded": 409,
                 "upload_queue_full": 429, "image_size_invalid": 413}
        code = exc.code if exc.code in codes else "invalid_image"
        return JsonResponse({"error": code}, status=codes.get(code, 400), headers={"Retry-After": "5"} if code == "upload_queue_full" else {})
    except Exception:
        return JsonResponse({"error": "storage_unavailable"}, status=503)
    return JsonResponse(job_payload(profile, job) or {"id": str(job.pk), "status": "queued"}, status=202)


@require_GET
@member_site
def image_status(request, profile, can_change, job_id):
    if not available():
        return JsonResponse({"error": "media_queue_disabled"}, status=503)
    job = TenantImageUploadJob.objects.filter(pk=job_id, original__portfolio=profile,
                                              original__uploaded_by=request.user).first()
    if job is None:
        return JsonResponse({"error": "not_found"}, status=404)
    result = job_payload(profile, job)
    if result is None:
        return JsonResponse({"error": "storage_unavailable"}, status=503)
    return JsonResponse(result)
