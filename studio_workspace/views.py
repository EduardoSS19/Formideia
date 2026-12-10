"""Personal onboarding/app selection; independent of public design changes."""
import json

from django.core.exceptions import RequestDataTooBig
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from tenancy.private_api import member_site
from .models import WorkspacePreference

PROFILES = {"artist", "photo", "design", "service", "business", "other"}
MODULES = ("portfolio", "content", "proposals", "clients", "agenda", "catalog",
           "forms", "contracts", "exhibitions", "projects", "analytics")


def serialize(row):
    if row is None:
        return None
    return {"profile": row.profile, "enabled": [key for key in MODULES if key in row.enabled]}


@require_http_methods(["GET", "PUT"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def workspace_preferences(request, profile, can_change):
    scope = WorkspacePreference.objects.filter(user=request.user, portfolio=profile)
    if request.method == "GET":
        return JsonResponse({"selection": serialize(scope.first())})
    try:
        if request.content_type != "application/json" or len(request.body)>4096:
            raise ValueError
        data = json.loads(request.body)
        if not isinstance(data, dict) or set(data) != {"profile", "enabled"}:
            raise ValueError
        kind, enabled = data["profile"], data["enabled"]
        if not isinstance(kind, str) or kind not in PROFILES or not isinstance(enabled, list):
            raise ValueError
        if len(enabled)>len(MODULES) or any(not isinstance(key, str) or key not in MODULES for key in enabled) or len(set(enabled))!=len(enabled):
            raise ValueError
    except (ValueError, UnicodeError, RequestDataTooBig):
        return JsonResponse({"error": "invalid_preferences"}, status=400)
    row, _ = WorkspacePreference.objects.update_or_create(user=request.user, portfolio=profile, defaults={
        "profile": kind, "enabled": [key for key in MODULES if key in enabled],
    })
    return JsonResponse({"selection": serialize(row)})
