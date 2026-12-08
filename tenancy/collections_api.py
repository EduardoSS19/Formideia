"""Member-only curated collections. No public token or media exposure."""
import json

from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from portfolio.models import ArtistProfile, PortfolioCollection
from portfolio.tenant_content import PortfolioContent
from tenancy.private_api import member_site

MAX_WORKS = 100
MAX_COLLECTIONS = 100


def serialize(collection, profile):
    available = set(PortfolioContent(profile.pk).works().filter(
        pk__in=collection.work_ids).values_list("pk", flat=True))
    return {"id": collection.pk, "title": collection.title,
            "introduction": collection.introduction,
            "workIds": [pk for pk in collection.work_ids if pk in available],
            "updatedAt": collection.updated_at.isoformat()}


def clean(request, profile):
    if request.content_type != "application/json":
        return None
    try:
        if len(request.body) > 32768:
            return None
        value = json.loads(request.body)
    except (ValueError, UnicodeError, RequestDataTooBig):
        return None
    if not isinstance(value, dict) or set(value) != {"title", "introduction", "workIds"}:
        return None
    title, intro, ids = value["title"], value["introduction"], value["workIds"]
    if not isinstance(title, str) or not title.strip() or len(title) > 120 or not isinstance(intro, str) or len(intro) > 4000:
        return None
    if not isinstance(ids, list) or len(ids) > MAX_WORKS or any(type(pk) is not int or not 0 < pk < 2**63 for pk in ids):
        return None
    if len(set(ids)) != len(ids):
        return None
    if PortfolioContent(profile.pk).works().filter(pk__in=ids).count() != len(ids):
        return None
    return {"title": title.strip(), "introduction": intro, "work_ids": ids}


@require_http_methods(["GET", "POST"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def collections(request, profile, can_change):
    scope = PortfolioCollection.objects.filter(portfolio=profile)
    if request.method == "GET":
        return JsonResponse({"results": [serialize(item, profile) for item in scope[:MAX_COLLECTIONS]],
                             "canChange": can_change})
    data = clean(request, profile)
    if data is None:
        return JsonResponse({"error": "invalid_collection"}, status=400)
    with transaction.atomic():
        ArtistProfile.objects.select_for_update().get(pk=profile.pk)
        if scope.count() >= MAX_COLLECTIONS:
            return JsonResponse({"error": "collection_limit"}, status=409)
        item = scope.create(portfolio=profile, **data)
    return JsonResponse(serialize(item, profile), status=201)


@require_http_methods(["GET", "PUT", "DELETE"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def collection_detail(request, profile, can_change, collection_id):
    scope = PortfolioCollection.objects.filter(portfolio=profile, pk=collection_id)
    if request.method == "GET":
        item = scope.first()
        return JsonResponse(serialize(item, profile)) if item else JsonResponse({"error": "not_found"}, status=404)
    with transaction.atomic():
        item = scope.select_for_update().first()
        if not item:
            return JsonResponse({"error": "not_found"}, status=404)
        if request.method == "DELETE":
            item.delete()
            return JsonResponse({"deleted": True})
        data = clean(request, profile)
        if data is None:
            return JsonResponse({"error": "invalid_collection"}, status=400)
        for key, value in data.items():
            setattr(item, key, value)
        item.save()
        return JsonResponse(serialize(item, profile))
