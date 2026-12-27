"""Private site APIs. Each route carries its own explicit site ID.

There is no global current-site session and no fallback to legacy content.
Membership is checked for every request, even for Django staff/superusers.
The existing legacy CMS is deliberately not redirected to these endpoints.
"""
import json
from functools import wraps

from django.core.exceptions import RequestDataTooBig, ValidationError
from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count, Max
from django.utils.text import slugify
from django.forms.models import model_to_dict
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_http_methods

from portfolio.cms_api import (
    CmsArtistProfileForm, _cms_image_url, works_for_site, work_detail_for_site,
    work_create_for_site, work_publish_for_site, work_bulk_publish_for_site,
    work_videos_for_site, work_video_update_for_site, work_video_delete_for_site, category_work_order_for_site,
)
from portfolio.cms_layout_api import layout_for_site, layout_history_for_site
from portfolio.models import ArtistProfile, Category, Work, WorkImage, WorkVideo, Reference, SocialLink
from portfolio.cms_content_api import content_for_site, content_detail_for_site, content_toggle_for_site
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
        # File deletion and uploads remain disabled until storage is scoped.
        "permissions": {
            "canEditProfile": can_change, "canEditLayout": can_change,
            "canCreateWork": can_change, "canEditWork": can_change, "canDeleteWork": False,
            "mediaLibraryEnabled": bool(getattr(settings, "TENANT_MEDIA_UPLOADS_ENABLED", False) and "tenant_private" in settings.STORAGES and not getattr(settings, "TENANT_CLOUDINARY_UPLOADS_ENABLED", False)),
            "cloudinaryMediaEnabled": getattr(settings, "TENANT_CLOUDINARY_UPLOADS_ENABLED", False),
            "publicationQueueEnabled": bool(getattr(settings, "TENANT_PUBLICATION_QUEUE_ENABLED", False) and getattr(settings, "TENANT_WORK_PUBLICATION_ENABLED", False) and not getattr(settings, "TENANT_CLOUDINARY_UPLOADS_ENABLED", False)),
            "canCreateCategory": can_change, "canEditCategory": can_change, "canDeleteCategory": False,
        },
    })


def cms_cover_urls(profile, works):
    """Smallest signed preview for each stored private cover, scoped to one tenant."""
    # Import lazily: media_api uses member_site from this module.
    from tenancy.media_api import enabled, payload
    from tenancy.models import TenantAsset, TenantWorkCover
    from tenancy.publication import BUNDLE

    if not enabled():
        return {}
    works = list(works)
    prefix = f"sites/{profile.pk}/bundles/"
    covers = TenantWorkCover.objects.filter(
        work_id__in=[work.pk for work in works],
        original__portfolio=profile,
        original__state=TenantAsset.State.STORED,
        original__storage_key__startswith=prefix,
    ).select_related("original")
    urls = {}
    bundles = {}
    for cover in covers:
        bundle, _, path = cover.original.storage_key.removeprefix(prefix).partition("/")
        if not BUNDLE.fullmatch(bundle) or not path.startswith("original/"):
            continue
        if bundle not in bundles:
            bundles[bundle] = payload(profile, bundle)
        item = bundles[bundle]
        if not item:
            continue
        variants = [v for v in item["variants"] if v["format"] in ("jpg", "png", "webp")]
        if variants:
            thumb = min(variants, key=lambda v: (max(v["width"], v["height"]), v["format"] != "webp"))
            urls[cover.work_id] = thumb["url"]
    return urls


@require_GET
@member_site
def site_works(request, profile, can_change):
    content = PortfolioContent(profile.pk)
    queries = {Work: content.works, WorkImage: content.work_images, WorkVideo: content.work_videos}
    from tenancy.media_api import enabled
    from tenancy.models import TenantAsset, TenantWorkGalleryImage
    from tenancy.publication import BUNDLE

    def private_gallery_counts(works):
        if not enabled():
            return {}
        prefix = f"sites/{profile.pk}/bundles/"
        rows = TenantWorkGalleryImage.objects.filter(
            work_id__in=[work.pk for work in works], original__portfolio=profile,
            original__storage_key__startswith=prefix, original__state=TenantAsset.State.STORED,
        ).select_related("original", "work__tenant_cover")
        counts = {}
        for row in rows:
            cover = getattr(row.work, "tenant_cover", None)
            if cover and cover.original_id == row.original_id:
                continue
            bundle, _, path = row.original.storage_key.removeprefix(prefix).partition("/")
            if BUNDLE.fullmatch(bundle) and path.startswith("original/"):
                counts[row.work_id] = counts.get(row.work_id, 0) + 1
        return counts

    return works_for_site(request, lambda model: queries[model](),
                          private_cover_urls=lambda works: cms_cover_urls(profile, works),
                          private_gallery_counts=private_gallery_counts)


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


def work_scope(profile):
    content = PortfolioContent(profile.pk)
    accessors = {Category: content.categories, Work: content.works, WorkImage: content.work_images, WorkVideo: content.work_videos}
    return lambda model: accessors[model]()


@require_http_methods(["GET", "PATCH"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def site_work_detail(request, profile, can_change, work_id):
    try:
        response = work_detail_for_site(request, work_id, work_scope(profile), can_change=can_change)
        if response.status_code == 200 and getattr(settings, "TENANT_CLOUDINARY_UPLOADS_ENABLED", False):
            from tenancy.cloudinary_media_api import has_r2_media
            data = json.loads(response.content)
            data["r2MediaRetained"] = has_r2_media(work_id)
            return JsonResponse(data)
        return response
    except RequestDataTooBig:
        return JsonResponse({"error": "payload_too_large"}, status=413)


@require_http_methods(["POST"])
@csrf_protect
@member_site
def site_work_create(request, profile, can_change):
    from tenancy.media_api import enabled, payload, replace_work_gallery
    from tenancy.models import TenantAsset, TenantWorkCover
    from tenancy.publication import BUNDLE

    def attach_cover(work, bundle):
        if getattr(settings, "TENANT_CLOUDINARY_UPLOADS_ENABLED", False) or not enabled() or not isinstance(bundle, str) or not BUNDLE.fullmatch(bundle):
            raise ValidationError("Capa indisponível.")
        prefix = f"sites/{profile.pk}/bundles/{bundle}/original/"
        original = TenantAsset.objects.select_for_update().filter(
            portfolio=profile, storage_key__startswith=prefix, state=TenantAsset.State.STORED,
        ).first()
        if original is None or payload(profile, bundle) is None:
            raise ValidationError("Capa indisponível.")
        TenantWorkCover.objects.create(work=work, original=original)

    def attach_r2_gallery(work, bundles):
        if getattr(settings, "TENANT_CLOUDINARY_UPLOADS_ENABLED", False) and bundles:
            raise ValidationError("Novos envios R2 pausados.")
        return replace_work_gallery(profile, work, bundles)

    try:
        return work_create_for_site(request, work_scope(profile), attach_cover=attach_cover,
                                    attach_gallery=lambda work, bundles: attach_r2_gallery(work, bundles))
    except ValidationError:
        return JsonResponse({"error": "invalid_cover", "message": "Uma imagem não está disponível neste site ou a galeria é inválida. Revise a seleção."}, status=400)
    except RequestDataTooBig:
        return JsonResponse({"error": "payload_too_large"}, status=413)


@require_http_methods(["GET", "POST"])
@csrf_protect
@member_site
def site_work_publish(request, profile, can_change, work_id):
    from tenancy.work_publication import publication_enabled, publish_prepared_work
    from tenancy.publication_queue import queue_enabled, publication_request
    try:
        if getattr(settings, "TENANT_CLOUDINARY_UPLOADS_ENABLED", False):
            if request.method == "GET":
                return JsonResponse({"error": "queue_disabled"}, status=404)
            return work_publish_for_site(request, work_id, work_scope(profile))
        if queue_enabled():
            return publication_request(request, profile, work_id)
        if request.method == "GET":
            return JsonResponse({"error": "queue_disabled"}, status=404)
        if publication_enabled():
            return publish_prepared_work(request, profile, work_id)
        return work_publish_for_site(request, work_id, work_scope(profile))
    except RequestDataTooBig:
        return JsonResponse({"error": "payload_too_large"}, status=413)


@require_http_methods(["POST"])
@csrf_protect
@member_site
def site_work_bulk_publish(request, profile, can_change):
    from tenancy.work_publication import publication_enabled, bulk_publish_prepared_guard
    try:
        if publication_enabled() and not getattr(settings, "TENANT_CLOUDINARY_UPLOADS_ENABLED", False):
            return bulk_publish_prepared_guard(request, profile)
        return work_bulk_publish_for_site(request, work_scope(profile))
    except RequestDataTooBig:
        return JsonResponse({"error": "payload_too_large"}, status=413)


def category_payload(item):
    return {"id": item.pk, "title": item.title, "key": item.key, "animation": item.animation,
            "position": item.position, "active": item.is_active, "workCount": item.works.count()}


def category_list(content):
    return JsonResponse({"results": [category_payload(item) for item in content.categories().order_by("position", "pk")]})


def category_data(request):
    if request.content_type != "application/json" or len(request.body) > 8192:
        raise ValueError
    data = json.loads(request.body.decode("utf-8"))
    if not isinstance(data, dict) or not data:
        raise ValueError
    return data


def apply_category_data(item, data):
    if set(data) - {"title", "key", "animation", "active", "position"}:
        raise ValueError
    if "title" in data:
        value = data["title"]
        if not isinstance(value, str) or not value.strip() or len(value.strip()) > 100:
            raise ValueError
        item.title = value.strip()
    if "key" in data:
        value = data["key"]
        if not isinstance(value, str) or len(value) > 100 or not slugify(value):
            raise ValueError
        item.key = slugify(value)[:50]
    if "animation" in data:
        value = data["animation"]
        if not isinstance(value, str) or value not in dict(Category.ANIMATION_CHOICES):
            raise ValueError
        item.animation = value
    if "active" in data:
        if type(data["active"]) is not bool:
            raise ValueError
        item.is_active = data["active"]
    if "position" in data:
        if type(data["position"]) is not int or not 0 <= data["position"] <= 2147483647:
            raise ValueError
        item.position = data["position"]


@require_http_methods(["GET", "POST", "PATCH"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def site_categories(request, profile, can_change):
    content = PortfolioContent(profile.pk)
    if request.method == "GET":
        return category_list(content)
    try:
        data = category_data(request)
        with transaction.atomic():
            # Serialize category mutations within one site only.
            ArtistProfile.objects.select_for_update().get(pk=profile.pk)
            if request.method == "PATCH":
                ids = data.get("ids")
                if set(data) != {"ids"} or not isinstance(ids, list) or any(type(i) is not int for i in ids):
                    raise ValueError
                current = list(content.categories().values_list("pk", flat=True))
                if len(ids) != len(current) or set(ids) != set(current):
                    return JsonResponse({"error": "category_order_mismatch"}, status=400)
                for position, pk in enumerate(ids):
                    content.categories().filter(pk=pk).update(position=position)
                return category_list(content)
            if "title" not in data or set(data) - {"title", "key", "animation"}:
                raise ValueError
            data["key"] = data.get("key") or data["title"]
            position = content.categories().aggregate(last=Max("position"))["last"]
            item = Category(portfolio=profile, position=0 if position is None else position+1)
            apply_category_data(item, data)
            if content.categories().filter(key=item.key).exists():
                return JsonResponse({"error": "category_key_conflict"}, status=409)
            item.save()
            return JsonResponse(category_payload(item), status=201)
    except (ValueError, UnicodeDecodeError, RequestDataTooBig):
        return JsonResponse({"error": "invalid_category_payload"}, status=400)
    except IntegrityError:
        return JsonResponse({"error": "category_key_conflict"}, status=409)


@require_http_methods(["GET", "POST", "PATCH"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def site_category_detail(request, profile, can_change, category_id):
    content = PortfolioContent(profile.pk)
    try:
        with transaction.atomic():
            ArtistProfile.objects.select_for_update().get(pk=profile.pk)
            item = content.categories().filter(pk=category_id).first()
            if item is None:
                return JsonResponse({"error": "category_not_found"}, status=404)
            if request.method == "GET":
                return JsonResponse(category_payload(item))
            data = category_data(request)
            apply_category_data(item, data)
            if content.categories().filter(key=item.key).exclude(pk=item.pk).exists():
                return JsonResponse({"error": "category_key_conflict"}, status=409)
            item.save(update_fields=["title", "key", "animation", "position", "is_active"])
            return JsonResponse(category_payload(item))
    except (ValueError, UnicodeDecodeError, RequestDataTooBig):
        return JsonResponse({"error": "invalid_category_payload"}, status=400)
    except IntegrityError:
        return JsonResponse({"error": "category_key_conflict"}, status=409)


@require_GET
@ensure_csrf_cookie
@member_site
def site_preview(request, profile, can_change):
    """Private preview of one site's published content, including empty sites."""
    from portfolio.views import portfolio_data
    request.tenant_portfolio = profile
    return portfolio_data(request, private_design_preview=True)


@require_GET
@member_site
def site_reusable_images(request, profile, can_change):
    from portfolio.cms_utilities import reusable_images_for_site
    return reusable_images_for_site(request, PortfolioContent(profile.pk).works())


# Text-only editorial content: uploaded background images are deliberately
# excluded until the private asset lifecycle is available.
def editorial_scope(profile):
    content = PortfolioContent(profile.pk)
    accessors = {Reference: content.references, SocialLink: content.social_links}
    return lambda model: accessors[model]()


def editorial_permissions(can_change):
    return lambda model: {"canView": True, "canAdd": can_change, "canChange": can_change, "canDelete": can_change}


@require_http_methods(["GET", "POST", "PATCH"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def site_content(request, profile, can_change):
    try:
        return content_for_site(request, editorial_scope(profile), profile, editorial_permissions(can_change))
    except RequestDataTooBig:
        return JsonResponse({"error": "payload_too_large"}, status=413)


@require_http_methods(["POST", "PATCH", "DELETE"])
@csrf_protect
@member_site
def site_content_detail(request, profile, can_change, content_type, item_id):
    try:
        return content_detail_for_site(request, content_type, item_id, editorial_scope(profile), editorial_permissions(can_change))
    except RequestDataTooBig:
        return JsonResponse({"error": "payload_too_large"}, status=413)


@require_http_methods(["POST"])
@csrf_protect
@member_site
def site_content_toggle(request, profile, can_change, content_type, item_id):
    return content_toggle_for_site(request, content_type, item_id, editorial_scope(profile), editorial_permissions(can_change))

@require_http_methods(["GET", "POST", "PATCH"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def site_work_videos(request, profile, can_change, work_id):
    try:
        return work_videos_for_site(request, work_id, work_scope(profile))
    except RequestDataTooBig:
        return JsonResponse({"error": "payload_too_large"}, status=413)


@require_http_methods(["PATCH"])
@csrf_protect
@member_site
def site_work_video_update(request, profile, can_change, work_id, video_id):
    try:
        return work_video_update_for_site(request, work_id, video_id, work_scope(profile))
    except RequestDataTooBig:
        return JsonResponse({"error": "payload_too_large"}, status=413)


@require_http_methods(["POST"])
@csrf_protect
@member_site
def site_work_video_delete(request, profile, can_change, work_id, video_id):
    return work_video_delete_for_site(request, work_id, video_id, work_scope(profile))


@require_http_methods(["POST"])
@csrf_protect
@member_site
def site_category_work_order(request, profile, can_change, category_id):
    try:
        return category_work_order_for_site(request, category_id, work_scope(profile))
    except RequestDataTooBig:
        return JsonResponse({"error": "payload_too_large"}, status=413)


@require_GET
@member_site
def site_analytics(request, profile, can_change):
    from .site_analytics import site_analytics_data
    return JsonResponse(site_analytics_data(profile))
