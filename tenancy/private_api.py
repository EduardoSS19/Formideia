"""Private site APIs. Each route carries its own explicit site ID.

There is no global current-site session and no fallback to legacy content.
Membership is checked for every request, even for Django staff/superusers.
The existing legacy CMS is deliberately not redirected to these endpoints.
"""
import json
from functools import wraps

from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.forms.models import model_to_dict
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_http_methods

from portfolio.cms_api import CmsArtistProfileForm, _cms_image_url, works_for_site
from portfolio.cms_layout_api import layout_for_site, layout_history_for_site
from portfolio.models import ArtistProfile, Work, WorkImage, WorkVideo
from portfolio.tenant_content import PortfolioContent, READ_ROLES, WRITE_ROLES
from .models import ArtistMembership


def member_site(view):
    """Return indistinguishable not-found responses for unrelated/missing sites."""
    @wraps(view)
    @never_cache
    def wrapped(request, site_id, *args, **kwargs):
        user = request.user
        if not user.is_authenticated:
            return JsonResponse({"error": "authentication_required"}, status=401)
        if not user.is_active:
            return JsonResponse({"error": "site_not_found"}, status=404)
        membership = ArtistMembership.objects.filter(
            account__portfolios__pk=site_id, account__is_active=True,
            user=user, is_active=True, role__in=READ_ROLES,
        ).first()
        if membership is None:
            return JsonResponse({"error": "site_not_found"}, status=404)
        profile = ArtistProfile.objects.filter(pk=site_id, account_id=membership.account_id).first()
        if profile is None:
            return JsonResponse({"error": "site_not_found"}, status=404)
        can_change = membership.role in WRITE_ROLES
        if request.method not in ("GET", "HEAD", "OPTIONS") and not can_change:
            return JsonResponse({"error": "site_edit_permission_required"}, status=403)
        return view(request, profile, can_change, *args, **kwargs)
    return wrapped


@require_GET
@member_site
def site_overview(request, profile, can_change):
    content = PortfolioContent(profile.pk)
    return JsonResponse({
        "site": {"id": profile.pk, "name": profile.name},
        "works": {
            "total": content.works().count(),
            "published": content.works().filter(is_active=True).count(),
            "drafts": content.works().filter(is_active=False).count(),
        },
        "categories": content.categories().count(),
        "categoryOptions": list(content.categories().order_by("position", "pk").values("id", "key", "title")),
        "references": content.references().count(),
        "videos": content.work_videos().count(),
        # Work/category mutation routes are not enabled yet.
        "permissions": {
            "canEditProfile": can_change, "canEditLayout": can_change,
            "canCreateWork": False, "canEditWork": False, "canDeleteWork": False,
            "canCreateCategory": False, "canEditCategory": False, "canDeleteCategory": False,
        },
    })


@require_GET
@member_site
def site_works(request, profile, can_change):
    content = PortfolioContent(profile.pk)
    queries = {Work: content.works, WorkImage: content.work_images, WorkVideo: content.work_videos}
    return works_for_site(request, lambda model: queries[model]())


def profile_payload(profile, can_change):
    return JsonResponse({
        "profile": {
            **model_to_dict(profile, fields=CmsArtistProfileForm.Meta.fields),
            "id": profile.pk,
            "photo": _cms_image_url(profile.photo),
            "brand_image": _cms_image_url(profile.brand_image),
        },
        "permissions": {"canAdd": False, "canChange": can_change},
    })


@require_http_methods(["GET", "PATCH"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def site_profile(request, profile, can_change):
    if request.method == "GET":
        return profile_payload(profile, can_change)
    try:
        if request.content_type != "application/json" or len(request.body) > 16384:
            return JsonResponse({"error": "invalid_request"}, status=400)
        payload = json.loads(request.body.decode("utf-8"))
    except (RequestDataTooBig, UnicodeDecodeError, json.JSONDecodeError):
        return JsonResponse({"error": "invalid_json"}, status=400)
    fields = set(CmsArtistProfileForm.Meta.fields)
    if not isinstance(payload, dict) or not payload or set(payload) - fields:
        return JsonResponse({"error": "invalid_profile_payload"}, status=400)
    if "show_in_partners" in payload and type(payload["show_in_partners"]) is not bool:
        return JsonResponse({"error": "invalid_profile_payload"}, status=400)
    with transaction.atomic():
        profile = ArtistProfile.objects.select_for_update().filter(pk=profile.pk, account_id=profile.account_id).first()
        if profile is None:
            return JsonResponse({"error": "site_not_found"}, status=404)
        # Public listing is deferred until domain activation and consent are wired.
        if payload.get("show_in_partners", False) and not profile.show_in_partners:
            return JsonResponse({"error": "partner_publication_not_enabled"}, status=403)
        values = model_to_dict(profile, fields=fields)
        values.update(payload)
        form = CmsArtistProfileForm(values, instance=profile)
        form.fields["bio"].required = False
        if not form.is_valid():
            return JsonResponse({"error": "invalid_profile", "fields": {
                field: [{"message": str(error)} for error in errors]
                for field, errors in form.errors.items()
            }}, status=400)
        edited = form.save(commit=False)
        # Do not overwrite layout, owner, media or other concurrently managed data.
        edited.save(update_fields=list(payload))
    return profile_payload(edited, can_change)


@require_http_methods(["GET", "PATCH"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def site_layout(request, profile, can_change):
    try:
        return layout_for_site(request, profile, can_change=can_change)
    except RequestDataTooBig:
        return JsonResponse({"error": "invalid_request"}, status=400)


@require_GET
@member_site
def site_layout_history(request, profile, can_change):
    return layout_history_for_site(request, profile)
