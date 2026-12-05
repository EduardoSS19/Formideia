"""Portable editorial data and safe image reuse for the legacy workspace."""
import json

from django.core import serializers
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from .models import ArtistProfile, Category, Work, WorkImage, WorkVideo, Reference, ReferenceLink, SocialLink, BackgroundFrame
from .tenant_content import legacy_profile, legacy_queryset
from .views import _image_url


@require_GET
@never_cache
def cms_reusable_images(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "authentication_required"}, status=401)
    if not request.user.is_staff:
        return JsonResponse({"error": "staff_required"}, status=403)
    return reusable_images_for_site(request, legacy_queryset(Work))


def reusable_images_for_site(request, works):
    # Reusing an unpublished asset in a published section would disclose it.
    # This first picker deliberately exposes only already-public assets.
    query = request.GET.get("q", "").strip()[:120]
    works = works.filter(is_active=True, category__is_active=True)
    if query:
        works = works.filter(title__icontains=query)
    results = []
    for work in works.prefetch_related("gallery_images")[:100]:
        candidates = [(work.title, _image_url(work.image, work.image_url))]
        candidates.extend((work.title + " · foto " + str(item.position + 1), _image_url(item.image, "")) for item in work.gallery_images.all())
        for title, url in candidates:
            if url and url.startswith(("https://", "http://", "/media/", "/static/")):
                results.append({"title": title, "url": url})
            if len(results) >= 150:
                return JsonResponse({"results": results, "limited": True})
    return JsonResponse({"results": results, "limited": False})


@require_GET
@never_cache
def cms_export(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "authentication_required"}, status=401)
    if not request.user.is_staff or not request.user.has_perm("portfolio.change_artistprofile") or not request.user.has_perm("portfolio.view_work"):
        return JsonResponse({"error": "export_permission_required"}, status=403)
    profile = legacy_profile()
    payload = {"format": "studio-editorial-export", "version": 1, "includes_files": False, "data": {}}
    # Excludes users, memberships, tokens, payment information and credentials.
    payload["data"]["profile"] = json.loads(serializers.serialize("json", ArtistProfile.objects.filter(pk=profile.pk) if profile else ArtistProfile.objects.none(), fields=("name", "tagline", "bio", "photo", "photo_url", "brand_image", "brand_background_color", "layout_settings", "instagram_url", "contact_email", "show_in_partners")))
    for model in (Category, Work, WorkImage, WorkVideo, Reference, ReferenceLink, SocialLink, BackgroundFrame):
        payload["data"][model._meta.model_name] = json.loads(serializers.serialize("json", legacy_queryset(model)))
    response = JsonResponse(payload, json_dumps_params={"ensure_ascii": False, "indent": 2})
    response["Content-Disposition"] = 'attachment; filename="studio-conteudo.json"'
    return response
