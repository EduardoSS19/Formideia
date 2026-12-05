"""Authenticated API for safe portfolio layout customization."""
import json

from django.http import JsonResponse
from django.db import transaction
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from .layout_settings import is_valid_layout_setting, normalize_layout_settings
from .tenant_content import legacy_profile
from .models import ArtistProfile, LayoutRevision


def _staff_required(view):
    def wrapped(request, *args, **kwargs):
        if not request.user.is_authenticated:
            return JsonResponse({"error": "authentication_required"}, status=401)
        if not request.user.is_staff:
            return JsonResponse({"error": "staff_required"}, status=403)
        return view(request, *args, **kwargs)
    return wrapped


@require_http_methods(["GET", "PATCH"])
@never_cache
@ensure_csrf_cookie
@csrf_protect
@_staff_required
def cms_layout(request):
    profile = legacy_profile()
    return layout_for_site(request, profile, can_change=request.user.has_perm("portfolio.change_artistprofile"), legacy=True)


def layout_for_site(request, profile, *, can_change, legacy=False):
    """Shared validation and revision storage for an explicitly authorized site."""
    if request.method == "GET":
        return JsonResponse({
            "settings": normalize_layout_settings(profile.layout_settings if profile else {}, legacy_profile=bool(profile) and legacy),
            "permissions": {"canChange": bool(profile and can_change)},
        })
    if request.content_type != "application/json" or len(request.body) > 65536:
        return JsonResponse({"error": "invalid_request"}, status=400)
    try:
        payload = json.loads(request.body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return JsonResponse({"error": "invalid_json"}, status=400)
    allowed_keys = set(normalize_layout_settings({}))
    if not isinstance(payload, dict) or not payload or set(payload) - allowed_keys:
        return JsonResponse({"error": "invalid_layout_payload"}, status=400)
    if not profile:
        return JsonResponse({"error": "profile_not_found"}, status=404)
    if not can_change:
        return JsonResponse({"error": "layout_edit_permission_required"}, status=403)
    for key, value in payload.items():
        if not is_valid_layout_setting(key, value):
            return JsonResponse({"error": "invalid_layout_setting", "field": key}, status=400)
    # Snapshot and update in one transaction. The original layout is retained
    # even if the artist switches away from the legacy design for the first time.
    with transaction.atomic():
        profile = ArtistProfile.objects.select_for_update().filter(pk=profile.pk).first()
        if profile is None:
            return JsonResponse({"error": "profile_not_found"}, status=404)
        previous = normalize_layout_settings(profile.layout_settings, legacy_profile=legacy)
        settings = dict(previous)
        settings.update({key: value.lower() if "_color_" in key else value for key, value in payload.items()})
        if settings != previous:
            LayoutRevision.objects.create(portfolio=profile, settings=previous)
            profile.layout_settings = settings
            profile.save(update_fields=["layout_settings"])
            # Limit storage to the 30 latest superseded versions per portfolio.
            stale_ids = list(profile.layout_revisions.values_list("pk", flat=True)[30:])
            if stale_ids:
                profile.layout_revisions.filter(pk__in=stale_ids).delete()
    return JsonResponse({"settings": settings, "permissions": {"canChange": True}})


@require_http_methods(["GET"])
@never_cache
@_staff_required
def cms_layout_history(request):
    profile = legacy_profile()
    if profile is None:
        return JsonResponse({"results": []})
    if not request.user.has_perm("portfolio.change_artistprofile"):
        return JsonResponse({"error": "layout_edit_permission_required"}, status=403)
    return layout_history_for_site(request, profile, legacy=True)


def layout_history_for_site(request, profile, *, legacy=False):
    """History must always remain scoped to the authorized portfolio."""
    revisions = LayoutRevision.objects.filter(portfolio=profile)
    revision_id = request.GET.get("revision")
    if revision_id is not None:
        if not revision_id.isascii() or not revision_id.isdigit() or len(revision_id) > 18:
            return JsonResponse({"error": "invalid_revision"}, status=400)
        revision = revisions.filter(pk=int(revision_id)).first()
        if not revision:
            return JsonResponse({"error": "revision_not_found"}, status=404)
        return JsonResponse({"settings": normalize_layout_settings(revision.settings, legacy_profile=legacy)})
    results = []
    for revision in revisions[:30]:
        schema = revision.settings.get("page_schema") or {}
        results.append({"id": revision.pk, "recordedAt": revision.recorded_at.isoformat(), "recipe": schema.get("recipe")})
    return JsonResponse({"results": results})
