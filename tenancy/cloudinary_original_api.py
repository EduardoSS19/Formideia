"""Opt-in private original vault, independent of public cover/gallery fields."""
import hashlib

from django.conf import settings
from django.db import transaction
from django.http import JsonResponse, HttpResponseRedirect
from django.urls import reverse
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods, require_GET
from django.views.decorators.debug import sensitive_variables

from portfolio.tenant_content import PortfolioContent
from .cloudinary_accounts import CloudinaryConnectionError
from .cloudinary_media_api import upload
from .cloudinary_private_originals import store_private_original, original_download_url, REFERENCE
from .models import TenantCloudinaryOriginal
from .private_api import member_site

MAX_ORIGINALS = 500


def enabled():
    return getattr(settings, "TENANT_CLOUDINARY_PRIVATE_ORIGINALS_ENABLED", False)


def fail(code, status):
    return JsonResponse({"error": code}, status=status)


def payload(row):
    return {
        "id": row.pk, "size": row.size, "sha256": row.sha256,
        "createdAt": row.created_at.isoformat(),
        "download": reverse("tenant-cloudinary-original-download", kwargs={
            "site_id": row.portfolio_id, "work_id": row.work_id, "original_id": row.pk,
        }),
    }


@require_http_methods(["GET", "POST"])
@ensure_csrf_cookie
@csrf_protect
@member_site
@sensitive_variables("reference", "file")
def originals(request, profile, can_change, work_id):
    if not enabled():
        return fail("private_originals_disabled", 503)
    if not can_change:
        return fail("original_permission_required", 403)
    scope = PortfolioContent(profile.pk).works()
    if not scope.filter(pk=work_id).exists():
        return fail("work_not_found", 404)
    rows = TenantCloudinaryOriginal.objects.filter(portfolio=profile, work_id=work_id)
    if request.method == "GET":
        try:
            offset = max(0, min(100000, int(request.GET.get("offset", "0"))))
        except ValueError:
            return fail("invalid_offset", 400)
        page = list(rows[offset:offset+31])
        return JsonResponse({"results": [payload(r) for r in page[:30]], "hasMore": len(page)>30})
    file, extension, error = upload(request)
    if error:
        return error
    digest = hashlib.sha256()
    for chunk in file.chunks():
        digest.update(chunk)
    file.seek(0)
    try:
        with transaction.atomic():
            work = scope.select_for_update(of=("self",)).filter(pk=work_id).first()
            if work is None:
                return fail("work_not_found", 404)
            if rows.count() >= MAX_ORIGINALS:
                return fail("original_limit", 409)
            reference = store_private_original(profile.account_id, file, extension)
            match = REFERENCE.fullmatch(reference)
            if not match or match.group(1) != str(profile.account_id):
                raise CloudinaryConnectionError("Invalid original reference.")
            row = TenantCloudinaryOriginal.objects.create(
                portfolio=profile, work=work, reference=reference,
                size=file.size, sha256=digest.hexdigest(), created_by=request.user,
            )
            return JsonResponse(payload(row), status=201)
    except CloudinaryConnectionError:
        return fail("private_original_storage_failed", 503)


@require_GET
@member_site
@sensitive_variables("url")
def original_download(request, profile, can_change, work_id, original_id):
    if not enabled():
        return fail("private_originals_disabled", 503)
    if not can_change:
        return fail("original_permission_required", 403)
    row = TenantCloudinaryOriginal.objects.filter(
        pk=original_id, portfolio=profile, work_id=work_id,
        work__category__portfolio=profile,
    ).first()
    if row is None:
        return fail("original_not_found", 404)
    try:
        url = original_download_url(profile.account_id, row.reference)
    except CloudinaryConnectionError:
        return fail("private_original_storage_failed", 503)
    response = HttpResponseRedirect(url)
    response["Referrer-Policy"] = "no-referrer"
    return response
