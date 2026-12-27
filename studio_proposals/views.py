import json
import logging
from datetime import timedelta
from smtplib import SMTPConnectError, SMTPDataError, SMTPHeloError, SMTPRecipientsRefused, SMTPSenderRefused

from django.conf import settings
from django.core.exceptions import RequestDataTooBig, ValidationError
from django.core.mail import EmailMultiAlternatives
from django.core.validators import validate_email
from django.db import transaction
from django.db.models import Q
from django.http import JsonResponse
from django.utils import timezone
from django.utils.dateparse import parse_date
from django.utils.html import escape
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods, require_POST

from tenancy.private_api import member_site
from .models import Proposal, ProposalDelivery

MAX_CENTS = 100_000_000_000
DELIVERY_TIMEOUT = timedelta(minutes=2)
DELIVERY_REJECTED = "O provedor não aceitou a mensagem. É possível tentar novamente."
DELIVERY_UNCERTAIN = "Não foi possível confirmar se o provedor aceitou a mensagem."
logger = logging.getLogger(__name__)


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


def delivery_row(item):
    expired = item.status == "sending" and item.updated_at <= timezone.now() - DELIVERY_TIMEOUT
    old_failure = item.status == "failed" and item.error != DELIVERY_REJECTED
    status = "uncertain" if expired or old_failure else item.status
    return {
        "id": item.pk,
        "recipient": item.recipient,
        "status": status,
        "error": {
            "failed": DELIVERY_REJECTED,
            "uncertain": DELIVERY_UNCERTAIN,
        }.get(status, ""),
        "createdAt": item.created_at.isoformat(),
    }


def row(item):
    subtotal, total = totals(item.items, item.discount_cents)
    deliveries = list(item.deliveries.all())
    return {"id": item.pk, "title": item.title, "recipient": item.recipient, "status": item.status,
            "validUntil": item.valid_until.isoformat() if item.valid_until else None, "items": item.items,
            "discountCents": item.discount_cents, "subtotalCents": subtotal, "totalCents": total, "currency": "BRL", "notes": item.notes,
            "deliveries": [delivery_row(entry) for entry in deliveries]}


def email_enabled():
    return bool(getattr(settings, "STUDIO_PROPOSALS_EMAIL_ENABLED", False))


def money(cents):
    value = f"{cents / 100:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"R$ {value}"


def _send_payload(request):
    if request.content_type != "application/json":
        return None
    try:
        if len(request.body) > 4096:
            return None
        value = json.loads(request.body)
    except (ValueError, UnicodeError, RequestDataTooBig):
        return None
    if not isinstance(value, dict) or set(value) != {"recipient", "idempotencyKey"}:
        return None
    recipient, key = value["recipient"], value["idempotencyKey"]
    if not isinstance(recipient, str) or not isinstance(key, str):
        return None
    recipient, key = recipient.strip(), key.strip()
    if not recipient or len(recipient) > 254 or not 8 <= len(key) <= 64 or not all(ch.isalnum() or ch in "-_" for ch in key):
        return None
    try:
        validate_email(recipient)
    except ValidationError:
        return None
    return recipient, key


def _delivery_message(proposal, profile, recipient):
    subtotal, total = totals(proposal.items, proposal.discount_cents)
    subject = f"Proposta: {proposal.title}"
    lines = [f"{profile.name}", f"Proposta: {proposal.title}", ""]
    if proposal.recipient:
        lines.append(f"Para: {proposal.recipient}")
    if proposal.valid_until:
        lines.append(f"Válida até: {proposal.valid_until.strftime('%d/%m/%Y')}")
    lines.append("")
    for entry in proposal.items:
        lines.append(
            f"{entry['quantity']} × {entry['description']} — {money(entry['unitCents'])} cada — {money(entry['quantity'] * entry['unitCents'])}"
        )
    lines.extend(["", f"Subtotal: {money(subtotal)}"])
    if proposal.discount_cents:
        lines.append(f"Desconto: {money(proposal.discount_cents)}")
    lines.extend([f"Total: {money(total)}", ""])
    if proposal.notes:
        lines.extend([proposal.notes, ""])
    lines.append("Esta proposta foi enviada pelo painel do estúdio.")

    rows = "".join(
        "<tr>"
        f"<td>{escape(entry['description'])}</td>"
        f"<td style=\"text-align:center\">{escape(str(entry['quantity']))}</td>"
        f"<td style=\"text-align:right\">{escape(money(entry['unitCents']))}</td>"
        f"<td style=\"text-align:right\">{escape(money(entry['quantity'] * entry['unitCents']))}</td>"
        "</tr>"
        for entry in proposal.items
    )
    discount = f"<p style=\"margin:4px 0\">Desconto: {escape(money(proposal.discount_cents))}</p>" if proposal.discount_cents else ""
    notes = f"<p style=\"white-space:pre-wrap\">{escape(proposal.notes)}</p>" if proposal.notes else ""
    expiry = f"<p style=\"margin:4px 0\">Válida até: {proposal.valid_until.strftime('%d/%m/%Y')}</p>" if proposal.valid_until else ""
    html = (
        "<div style=\"font-family:Georgia,serif;max-width:640px;margin:0 auto;color:#24271f\">"
        f"<p style=\"font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#6c725f\">{escape(profile.name)}</p>"
        f"<h1 style=\"font-size:28px;margin:8px 0 18px\">{escape(proposal.title)}</h1>"
        f"<p style=\"margin:4px 0\">Para: {escape(proposal.recipient or recipient)}</p>{expiry}"
        "<table style=\"width:100%;border-collapse:collapse;margin:20px 0\">"
        "<thead><tr><th style=\"text-align:left;padding:8px;border-bottom:1px solid #c9c6bb\">Item</th>"
        "<th style=\"text-align:center;padding:8px;border-bottom:1px solid #c9c6bb\">Qtd.</th>"
        "<th style=\"text-align:right;padding:8px;border-bottom:1px solid #c9c6bb\">Unitário</th>"
        "<th style=\"text-align:right;padding:8px;border-bottom:1px solid #c9c6bb\">Total</th></tr></thead>"
        f"<tbody>{rows}</tbody></table>"
        f"<p style=\"margin:4px 0\">Subtotal: {escape(money(subtotal))}</p>{discount}"
        f"<p style=\"font-size:20px;margin:12px 0\"><strong>Total: {escape(money(total))}</strong></p>"
        f"{notes}<p style=\"margin-top:24px;font-size:12px;color:#6c725f\">Enviado pelo painel do estúdio.</p></div>"
    )
    message = EmailMultiAlternatives(subject, "\n".join(lines), getattr(settings, "DEFAULT_FROM_EMAIL", "") or None, [recipient])
    message.attach_alternative(html, "text/html")
    return message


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
        status_filter = request.GET.get("status", "all")
        if status_filter not in ("all", "draft", "sent", "accepted", "declined"):
            return JsonResponse({"error": "invalid_status"}, status=400)
        search = request.GET.get("q", "").strip()[:160]
        if search:
            scope = scope.filter(Q(title__icontains=search) | Q(recipient__icontains=search))
        if status_filter != "all":
            scope = scope.filter(status=status_filter)
        items = list(scope.prefetch_related("deliveries")[offset:offset+31])
        return JsonResponse({"results": [row(item) for item in items[:30]], "hasMore": len(items)>30, "emailEnabled": email_enabled()})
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
            if item.deliveries.filter(status="sending", updated_at__gt=timezone.now() - DELIVERY_TIMEOUT).exists():
                return JsonResponse({"error": "delivery_in_progress"}, status=409)
            item.delete()
            return JsonResponse({"deleted": True})
        data = clean(request)
        if data is None:
            return JsonResponse({"error": "invalid_proposal"}, status=400)
        for key, value in data.items():
            setattr(item, key, value)
        item.save()
        return JsonResponse(row(item))


@transaction.non_atomic_requests
@require_POST
@csrf_protect
@member_site
def proposal_send(request, profile, can_change, proposal_id):
    payload = _send_payload(request)
    if payload is None:
        return JsonResponse({"error": "invalid_delivery"}, status=400)
    recipient, key = payload
    with transaction.atomic():
        proposal = Proposal.objects.select_for_update().filter(portfolio=profile, pk=proposal_id).first()
        if proposal is None:
            return JsonResponse({"error": "not_found"}, status=404)
        delivery = ProposalDelivery.objects.select_for_update().filter(proposal=proposal, idempotency_key=key).first()
        if delivery and delivery.recipient != recipient:
            return JsonResponse({"error": "delivery_recipient_changed"}, status=409)
        if delivery and delivery.status == "sent":
            return JsonResponse({"delivery": delivery_row(delivery), "proposal": row(proposal), "duplicate": True})
        if not email_enabled():
            return JsonResponse({"error": "email_disabled"}, status=409)
        pending = proposal.deliveries.filter(recipient__iexact=recipient).exclude(
            Q(status="sent") | Q(status="failed", error=DELIVERY_REJECTED)
        ).first()
        if pending:
            entry = delivery_row(pending)
            code = "delivery_in_progress" if entry["status"] == "sending" else "delivery_uncertain"
            return JsonResponse({"error": code, "delivery": entry}, status=409)
        message = _delivery_message(proposal, profile, recipient)
        if delivery:
            delivery.status = "sending"
            delivery.error = ""
            delivery.save(update_fields=["status", "error", "updated_at"])
        else:
            delivery = ProposalDelivery.objects.create(proposal=proposal, idempotency_key=key, recipient=recipient)

    # Commit the reservation before contacting the provider so a process failure cannot erase it.
    try:
        accepted = message.send(fail_silently=False)
        outcome = "sent" if accepted == 1 else "uncertain"
    except (SMTPConnectError, SMTPHeloError, SMTPSenderRefused, SMTPRecipientsRefused, SMTPDataError):
        outcome = "failed"
    except Exception:
        logger.warning("Proposal delivery could not be confirmed.")
        outcome = "uncertain"

    with transaction.atomic():
        proposal = Proposal.objects.select_for_update().filter(portfolio=profile, pk=proposal_id).first()
        if proposal is None:
            return JsonResponse({"error": "not_found"}, status=404)
        delivery.status = outcome
        delivery.error = {"failed": DELIVERY_REJECTED, "uncertain": DELIVERY_UNCERTAIN}.get(outcome, "")
        delivery.save(update_fields=["status", "error", "updated_at"])
        if outcome == "sent":
            if proposal.status == "draft":
                proposal.status = "sent"
                proposal.save(update_fields=["status", "updated_at"])
            return JsonResponse({"delivery": delivery_row(delivery), "proposal": row(proposal)})
        code = "email_failed" if outcome == "failed" else "delivery_uncertain"
        return JsonResponse({"error": code, "delivery": delivery_row(delivery)}, status=502)
