import json

from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.http import JsonResponse
from django.utils.dateparse import parse_date
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from tenancy.private_api import member_site
from .models import Proposal

MAX_CENTS = 100_000_000_000


def totals(items, discount):
    subtotal = sum(i["quantity"] * i["unitCents"] for i in items)
    return subtotal, subtotal - discount


def clean(request):
    if request.content_type != "application/json":
        return None
    try:
        if len(request.body) > 65536:
            return None
        value = json.loads(request.body)
    except (ValueError, UnicodeError, RequestDataTooBig):
        return None
    if not isinstance(value, dict) or set(value) != {"title", "recipient", "status", "validUntil", "items", "discountCents", "notes"}:
        return None
    title, recipient, status, notes = (value[k] for k in ("title", "recipient", "status", "notes"))
    if not all(isinstance(v, str) for v in (title, recipient, status, notes)) or not title.strip() or len(title)>160 or len(recipient)>160 or len(notes)>4000 or status not in ("draft", "sent", "accepted", "declined"):
        return None
    date = value["validUntil"]
    if date is not None:
        if not isinstance(date, str) or len(date)!=10:
            return None
        try:
            date = parse_date(date)
        except ValueError:
            return None
        if date is None:
            return None
    items, discount = value["items"], value["discountCents"]
    if not isinstance(items, list) or not 1<=len(items)<=50 or type(discount) is not int or not 0<=discount<=MAX_CENTS:
        return None
    cleaned = []
    for item in items:
        if not isinstance(item, dict) or set(item)!={"description", "quantity", "unitCents"}:
            return None
        name, qty, cents = item["description"], item["quantity"], item["unitCents"]
        if not isinstance(name, str) or not name.strip() or len(name)>300 or type(qty) is not int or not 1<=qty<=10000 or type(cents) is not int or not 0<=cents<=MAX_CENTS:
            return None
        cleaned.append({"description": name.strip(), "quantity": qty, "unitCents": cents})
    subtotal, total = totals(cleaned, discount)
    if subtotal > MAX_CENTS or total < 0:
        return None
    return {"title": title.strip(), "recipient": recipient.strip(), "status": status, "valid_until": date, "items": cleaned, "discount_cents": discount, "notes": notes}


def row(item):
    subtotal, total = totals(item.items, item.discount_cents)
    return {"id": item.pk, "title": item.title, "recipient": item.recipient, "status": item.status,
            "validUntil": item.valid_until.isoformat() if item.valid_until else None, "items": item.items,
            "discountCents": item.discount_cents, "subtotalCents": subtotal, "totalCents": total, "currency": "BRL", "notes": item.notes}


@require_http_methods(["GET", "POST"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def proposals(request, profile, can_change):
    scope = Proposal.objects.filter(portfolio=profile)
    if request.method == "GET":
        try:
            offset = max(0, min(100000, int(request.GET.get("offset", "0"))))
        except ValueError:
            return JsonResponse({"error": "invalid_offset"}, status=400)
        items = list(scope[offset:offset+31])
        return JsonResponse({"results": [row(item) for item in items[:30]], "hasMore": len(items)>30})
    data = clean(request)
    if data is None:
        return JsonResponse({"error": "invalid_proposal"}, status=400)
    return JsonResponse(row(scope.create(portfolio=profile, **data)), status=201)


@require_http_methods(["PUT", "DELETE"])
@csrf_protect
@member_site
def proposal_detail(request, profile, can_change, proposal_id):
    with transaction.atomic():
        item = Proposal.objects.select_for_update().filter(portfolio=profile, pk=proposal_id).first()
        if item is None:
            return JsonResponse({"error": "not_found"}, status=404)
        if request.method == "DELETE":
            item.delete()
            return JsonResponse({"deleted": True})
        data = clean(request)
        if data is None:
            return JsonResponse({"error": "invalid_proposal"}, status=400)
        for key, value in data.items():
            setattr(item, key, value)
        item.save()
        return JsonResponse(row(item))
