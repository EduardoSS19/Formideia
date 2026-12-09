import json
from datetime import timedelta

from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from portfolio.models import ArtistProfile
from tenancy.private_api import member_site
from .models import Appointment


def parse_date(value):
    if not isinstance(value, str) or len(value) > 64:
        return None
    try:
        date = parse_datetime(value)
        if date is not None and timezone.is_aware(date) and 1900 <= date.year <= 2200:
            return date
    except (ValueError, OverflowError):
        pass
    return None


def clean(request):
    if request.content_type != "application/json":
        return None
    try:
        if len(request.body) > 16384:
            return None
        value = json.loads(request.body)
    except (ValueError, UnicodeError, RequestDataTooBig):
        return None
    if not isinstance(value, dict) or set(value) != {"title", "startsAt", "endsAt", "notes", "cancelled"}:
        return None
    title, notes, cancelled = value["title"], value["notes"], value["cancelled"]
    start, end = parse_date(value["startsAt"]), parse_date(value["endsAt"])
    if not isinstance(title, str) or not title.strip() or len(title) > 160 or not isinstance(notes, str) or len(notes) > 4000 or type(cancelled) is not bool:
        return None
    if start is None or end is None or end <= start or end - start > timedelta(days=7):
        return None
    return {"title": title.strip(), "starts_at": start, "ends_at": end, "notes": notes, "cancelled": cancelled}


def row(item):
    return {"id": item.pk, "title": item.title, "startsAt": item.starts_at.isoformat(),
            "endsAt": item.ends_at.isoformat(), "notes": item.notes, "cancelled": item.cancelled}


def conflict(scope, data):
    return not data["cancelled"] and scope.filter(cancelled=False, starts_at__lt=data["ends_at"], ends_at__gt=data["starts_at"]).exists()


@require_http_methods(["GET", "POST"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def appointments(request, profile, can_change):
    scope = Appointment.objects.filter(portfolio=profile)
    if request.method == "GET":
        start = parse_date(request.GET.get("from"))
        end = parse_date(request.GET.get("to"))
        if start is None or end is None or end <= start or end - start > timedelta(days=93):
            return JsonResponse({"error": "invalid_period"}, status=400)
        result = list(scope.filter(starts_at__lt=end, ends_at__gt=start)[:501])
        return JsonResponse({"results": [row(item) for item in result[:500]], "truncated": len(result) > 500})
    data = clean(request)
    if data is None:
        return JsonResponse({"error": "invalid_appointment"}, status=400)
    with transaction.atomic():
        ArtistProfile.objects.select_for_update().get(pk=profile.pk)
        if conflict(scope, data):
            return JsonResponse({"error": "time_conflict"}, status=409)
        item = scope.create(portfolio=profile, **data)
    return JsonResponse(row(item), status=201)


@require_http_methods(["PUT", "DELETE"])
@csrf_protect
@member_site
def appointment_detail(request, profile, can_change, appointment_id):
    with transaction.atomic():
        ArtistProfile.objects.select_for_update().get(pk=profile.pk)
        scope = Appointment.objects.filter(portfolio=profile)
        item = scope.filter(pk=appointment_id).first()
        if item is None:
            return JsonResponse({"error": "not_found"}, status=404)
        if request.method == "DELETE":
            item.delete()
            return JsonResponse({"deleted": True})
        data = clean(request)
        if data is None:
            return JsonResponse({"error": "invalid_appointment"}, status=400)
        if conflict(scope.exclude(pk=item.pk), data):
            return JsonResponse({"error": "time_conflict"}, status=409)
        for key, value in data.items():
            setattr(item, key, value)
        item.save()
        return JsonResponse(row(item))
