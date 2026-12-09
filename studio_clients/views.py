import json

from django import forms
from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.db.models import Q
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from tenancy.private_api import member_site
from .models import Client


class ClientForm(forms.ModelForm):
    class Meta:
        model = Client
        fields = ("name", "email", "phone", "status", "notes")

    def clean_notes(self):
        value = self.cleaned_data["notes"]
        if len(value) > 4000:
            raise forms.ValidationError("Notas muito longas.")
        return value


def payload(request):
    if request.content_type != "application/json":
        return None
    try:
        if len(request.body) > 16384:
            return None
        data = json.loads(request.body)
    except (ValueError, UnicodeError, RequestDataTooBig):
        return None
    return data if isinstance(data, dict) and set(data) == set(ClientForm.Meta.fields) and all(isinstance(v, str) for v in data.values()) else None


def row(item):
    return {"id": item.pk, **{k: getattr(item, k) for k in ClientForm.Meta.fields}}


@require_http_methods(["GET", "POST"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def clients(request, profile, can_change):
    scope = Client.objects.filter(portfolio=profile)
    if request.method == "GET":
        query = request.GET.get("q", "")[:160]
        if query:
            scope = scope.filter(Q(name__icontains=query) | Q(email__icontains=query))
        try:
            offset = max(0, min(100000, int(request.GET.get("offset", "0"))))
        except ValueError:
            return JsonResponse({"error": "invalid_offset"}, status=400)
        items = list(scope[offset:offset+51])
        return JsonResponse({"results": [row(item) for item in items[:50]], "hasMore": len(items)>50})
    form = ClientForm(payload(request))
    if not form.is_valid():
        return JsonResponse({"error": "invalid_client"}, status=400)
    item = form.save(commit=False)
    item.portfolio = profile
    item.save()
    return JsonResponse(row(item), status=201)


@require_http_methods(["PUT", "DELETE"])
@csrf_protect
@member_site
def client_detail(request, profile, can_change, client_id):
    with transaction.atomic():
        item = Client.objects.select_for_update().filter(portfolio=profile, pk=client_id).first()
        if item is None:
            return JsonResponse({"error": "not_found"}, status=404)
        if request.method == "DELETE":
            item.delete()
            return JsonResponse({"deleted": True})
        form = ClientForm(payload(request), instance=item)
        if not form.is_valid():
            return JsonResponse({"error": "invalid_client"}, status=400)
        return JsonResponse(row(form.save()))
