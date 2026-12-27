import json
import logging
import re

from django.conf import settings
from django.core.cache import cache
from django.core.exceptions import RequestDataTooBig, ValidationError
from django.core.mail import EmailMultiAlternatives
from django.core.validators import validate_email
from django.db import transaction
from django.db.models import Count
from django.http import JsonResponse
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils.crypto import salted_hmac
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from config.client_ip import client_ip
from tenancy.models import ArtistDomain, ArtistMembership
from tenancy.private_api import member_site
from .models import FormSubmission, FormTemplate

logger = logging.getLogger(__name__)
KINDS = ("text", "textarea", "email", "select", "checkbox")
MAX_RECIPIENTS = 3
MAX_SUBMISSIONS_PER_PAGE = 30


def _clean_recipients(profile, value):
    """Only destinations already verified for this account/site are accepted."""
    if not isinstance(value, list) or len(value) > MAX_RECIPIENTS:
        raise ValueError("invalid_recipients")
    members = {
        email.strip().lower()
        for email in ArtistMembership.objects.filter(
            account_id=profile.account_id, is_active=True, user__is_active=True
        ).values_list("user__email", flat=True)
        if email and email.strip()
    }
    domains = {
        domain.strip().lower()
        for domain in ArtistDomain.objects.filter(
            portfolio=profile, status=ArtistDomain.Status.ACTIVE, is_verified=True
        ).values_list("custom_domain", flat=True)
        if domain and domain.strip()
    }
    emails = []
    for raw in value:
        if not isinstance(raw, str):
            raise ValueError("invalid_recipients")
        email = raw.strip().lower()
        if not email or len(email) > 254 or email in emails:
            raise ValueError("invalid_recipients")
        try:
            validate_email(email)
        except ValidationError as error:
            raise ValueError("invalid_recipients") from error
        domain = email.rsplit("@", 1)[-1]
        if email not in members and domain not in domains:
            raise ValueError("unverified_recipient")
        emails.append(email)
    return emails


def clean(request, profile=None):
    if request.content_type != "application/json":
        return None, "invalid_form"
    try:
        if len(request.body) > 65536:
            return None, "invalid_form"
        value = json.loads(request.body)
    except (ValueError, UnicodeError, RequestDataTooBig):
        return None, "invalid_form"
    if not isinstance(value, dict):
        return None, "invalid_form"
    allowed = {"title", "introduction", "fields", "isPublished", "recipients"}
    if not {"title", "introduction", "fields"} <= set(value) or set(value) - allowed:
        return None, "invalid_form"
    title, intro, fields = value["title"], value["introduction"], value["fields"]
    if not isinstance(title, str) or not title.strip() or len(title) > 160 or not isinstance(intro, str) or len(intro) > 4000:
        return None, "invalid_form"
    if not isinstance(fields, list) or not 1 <= len(fields) <= 40:
        return None, "invalid_form"
    keys = set()
    cleaned = []
    for field in fields:
        if not isinstance(field, dict) or set(field) != {"key", "label", "kind", "required", "options"}:
            return None, "invalid_form"
        key, label, kind, required, options = (field[k] for k in ("key", "label", "kind", "required", "options"))
        if not isinstance(key, str) or not re.fullmatch(r"f_[a-zA-Z0-9_]{1,48}", key) or key in keys:
            return None, "invalid_form"
        if not isinstance(label, str) or not label.strip() or len(label) > 160 or kind not in KINDS or type(required) is not bool:
            return None, "invalid_form"
        if not isinstance(options, list) or len(options) > 20 or any(not isinstance(o, str) or not o.strip() or len(o) > 120 for o in options):
            return None, "invalid_form"
        options = [o.strip() for o in options]
        if len(set(options)) != len(options) or (kind == "select" and len(options) < 2) or (kind != "select" and options):
            return None, "invalid_form"
        keys.add(key)
        cleaned.append(dict(key=key, label=label.strip(), kind=kind, required=required, options=options))
    data = dict(title=title.strip(), introduction=intro, fields=cleaned)
    if "isPublished" in value:
        if type(value["isPublished"]) is not bool:
            return None, "invalid_form"
        data["is_published"] = value["isPublished"]
    if "recipients" in value:
        if profile is None:
            return None, "invalid_form"
        try:
            data["recipients"] = _clean_recipients(profile, value["recipients"])
        except ValueError as error:
            return None, str(error)
    return data, None


def row(item, submissions=None):
    return dict(
        id=item.pk,
        title=item.title,
        introduction=item.introduction,
        fields=item.fields,
        publicId=str(item.public_id),
        isPublished=item.is_published,
        recipients=item.recipients,
        submissionCount=getattr(item, "submission_count", submissions if submissions is not None else item.submissions.count()),
    )


@require_http_methods(["GET", "POST"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def forms_list(request, profile, can_change):
    scope = FormTemplate.objects.filter(portfolio=profile)
    if request.method == "GET":
        try:
            offset = max(0, min(100000, int(request.GET.get("offset", "0"))))
        except ValueError:
            return JsonResponse({"error": "invalid_offset"}, status=400)
        result = list(scope.annotate(submission_count=Count("submissions"))[offset:offset + 31])
        return JsonResponse({"results": [row(item) for item in result[:30]], "hasMore": len(result) > 30})
    data, problem = clean(request, profile)
    if data is None:
        return JsonResponse({"error": problem or "invalid_form"}, status=400)
    return JsonResponse(row(scope.create(portfolio=profile, **data)), status=201)


@require_http_methods(["PUT", "DELETE"])
@csrf_protect
@member_site
def form_detail(request, profile, can_change, form_id):
    with transaction.atomic():
        item = FormTemplate.objects.select_for_update().filter(portfolio=profile, pk=form_id).first()
        if item is None:
            return JsonResponse({"error": "not_found"}, status=404)
        if request.method == "DELETE":
            item.delete()
            return JsonResponse({"deleted": True})
        data, problem = clean(request, profile)
        if data is None:
            return JsonResponse({"error": problem or "invalid_form"}, status=400)
        for key, value in data.items():
            setattr(item, key, value)
        item.save()
        return JsonResponse(row(item, item.submissions.count()))


@require_http_methods(["GET"])
@member_site
def form_submissions(request, profile, can_change, form_id):
    item = FormTemplate.objects.filter(portfolio=profile, pk=form_id).first()
    if item is None:
        return JsonResponse({"error": "not_found"}, status=404)
    try:
        offset = max(0, min(100000, int(request.GET.get("offset", "0"))))
    except ValueError:
        return JsonResponse({"error": "invalid_offset"}, status=400)
    result = list(item.submissions.all()[offset:offset + MAX_SUBMISSIONS_PER_PAGE + 1])
    return JsonResponse({
        "results": [
            {"id": entry.pk, "createdAt": entry.created_at.isoformat(), "fields": entry.payload}
            for entry in result[:MAX_SUBMISSIONS_PER_PAGE]
        ],
        "hasMore": len(result) > MAX_SUBMISSIONS_PER_PAGE,
        "total": item.submissions.count(),
    })


def _quota(key, limit, seconds):
    cache.add(key, 0, timeout=seconds)
    try:
        return cache.incr(key) <= limit
    except ValueError:
        return False


def _render_public(request, form, *, status=200, errors=None, values=None, message=""):
    rows = []
    if form is not None:
        for field in form.fields:
            value = (values or {}).get(field["key"], "")
            rows.append({
                **field,
                "value": value,
                "checked": bool(value),
                "error": (errors or {}).get(field["key"], ""),
            })
    return render(request, "studio_forms/public_form.html", {
        "form": form,
        "rows": rows,
        "site_name": form.portfolio.name if form is not None else "",
        "message": message,
        "sent": request.GET.get("enviado") == "1",
    }, status=status)


def _submission_payload(form, values):
    return [
        {"key": field["key"], "label": field["label"], "kind": field["kind"], "value": values.get(field["key"], "")}
        for field in form.fields
    ]


def _notify_recipients(form, submission):
    if not getattr(settings, "STUDIO_FORMS_EMAIL_ENABLED", False):
        return
    try:
        recipients = _clean_recipients(form.portfolio, form.recipients)
    except ValueError:
        logger.warning("Form notification skipped: recipients are no longer verified.")
        return
    if not recipients:
        return
    lines = [f"Nova resposta em {form.title}", ""]
    contact_email = ""
    for entry in submission.payload:
        lines.append(f"{entry['label']}: {entry['value'] if entry['value'] != '' else '—'}")
        if entry["kind"] == "email" and not contact_email and isinstance(entry["value"], str):
            contact_email = entry["value"]
    lines.extend(["", "A resposta está disponível na caixa de entrada de Formulários no painel do site."])
    try:
        message = EmailMultiAlternatives(
            f"Nova resposta: {form.title}",
            "\n".join(lines),
            getattr(settings, "DEFAULT_FROM_EMAIL", "") or None,
            recipients,
            reply_to=[contact_email] if contact_email else None,
        )
        message.send(fail_silently=True)
    except (OSError, ValueError):
        logger.exception("Form notification could not be sent.")


@never_cache
@require_http_methods(["GET", "POST"])
@csrf_protect
def public_form(request, public_id):
    form = FormTemplate.objects.select_related("portfolio").filter(
        public_id=public_id, is_published=True
    ).first()
    if form is None:
        return render(request, "studio_forms/public_form.html", {"form": None}, status=404)
    if request.method == "GET":
        return _render_public(request, form)

    try:
        if int(request.META.get("CONTENT_LENGTH") or 0) > 65536:
            return _render_public(request, form, status=413, message="O envio é muito grande.")
    except ValueError:
        return _render_public(request, form, status=413, message="O envio é muito grande.")
    if request.FILES:
        return _render_public(request, form, status=400, message="Anexos não são aceitos.")

    if request.POST.get("website", "").strip():
        return redirect(f"{reverse('public-form', args=[form.public_id])}?enviado=1")

    scope = str(form.pk)
    address = salted_hmac("form-submission", f"{scope}:{client_ip(request)}").hexdigest()
    try:
        allowed = all((
            _quota("form:ip:" + scope + ":" + address, getattr(settings, "STUDIO_FORMS_SUBMISSION_LIMIT", 8), 600),
            _quota("form:site:" + scope, getattr(settings, "STUDIO_FORMS_SITE_LIMIT", 60), 3600),
        ))
    except Exception:
        logger.warning("Form anti-abuse cache unavailable.")
        return _render_public(request, form, status=503, message="O envio está temporariamente indisponível. Tente novamente em alguns instantes.")
    if not allowed:
        return _render_public(request, form, status=429, message="Muitas respostas em pouco tempo. Aguarde alguns minutos e tente novamente.")

    values, errors = {}, {}
    for field in form.fields:
        key, kind = field["key"], field["kind"]
        raw = request.POST.get(key, "")
        if not isinstance(raw, str):
            raw = ""
        if kind == "checkbox":
            value = raw.strip().lower() in {"on", "true", "1", "yes"}
            values[key] = value
            if field["required"] and not value:
                errors[key] = "Marque esta confirmação para continuar."
            continue
        value = raw.strip()
        if "\x00" in value:
            errors[key] = "O valor enviado é inválido."
        elif kind == "email":
            if not value:
                if field["required"]:
                    errors[key] = "Informe um e-mail."
            elif len(value) > 254:
                errors[key] = "Use um e-mail com até 254 caracteres."
            else:
                try:
                    validate_email(value)
                except ValidationError:
                    errors[key] = "Informe um endereço de e-mail válido."
        elif kind == "select":
            if not value:
                if field["required"]:
                    errors[key] = "Selecione uma opção."
            elif value not in field["options"]:
                errors[key] = "Selecione uma das opções disponíveis."
        elif kind == "textarea":
            if not value and field["required"]:
                errors[key] = "Preencha este campo."
            elif len(value) > 5000:
                errors[key] = "Use até 5.000 caracteres."
        else:
            if not value and field["required"]:
                errors[key] = "Preencha este campo."
            elif len(value) > 160:
                errors[key] = "Use até 160 caracteres."
        values[key] = value

    if errors:
        return _render_public(request, form, status=400, errors=errors, values=values, message="Revise os campos destacados.")

    submission = FormSubmission.objects.create(form=form, payload=_submission_payload(form, values))
    _notify_recipients(form, submission)
    return redirect(f"{reverse('public-form', args=[form.public_id])}?enviado=1")
