import json

from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from tenancy.private_api import member_site
from .models import ContractDraft


def clean(request):
    if request.content_type != "application/json":
        return None
    try:
        if len(request.body) > 131072:
            return None
        value = json.loads(request.body)
    except (ValueError, UnicodeError, RequestDataTooBig):
        return None
    if not isinstance(value, dict) or set(value) != {"title", "body", "isTemplate"}:
        return None
    title, body, template = value["title"], value["body"], value["isTemplate"]
    if not isinstance(title, str) or not title.strip() or len(title)>160 or not isinstance(body,str) or not body.strip() or len(body)>24000 or type(template) is not bool:
        return None
    return dict(title=title.strip(),body=body,is_template=template)


def row(item):
    return dict(id=item.pk,title=item.title,body=item.body,isTemplate=item.is_template)


@require_http_methods(["GET","POST"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def contracts(request, profile, can_change):
    scope=ContractDraft.objects.filter(portfolio=profile)
    if request.method=="GET":
        try:
            offset=max(0,min(100000,int(request.GET.get("offset","0"))))
        except ValueError:
            return JsonResponse({"error":"invalid_offset"},status=400)
        result=list(scope[offset:offset+21])
        return JsonResponse({"results":[row(item) for item in result[:20]],"hasMore":len(result)>20})
    data=clean(request)
    if data is None:
        return JsonResponse({"error":"invalid_contract"},status=400)
    return JsonResponse(row(scope.create(portfolio=profile,**data)),status=201)


@require_http_methods(["PUT","DELETE"])
@csrf_protect
@member_site
def contract_detail(request, profile, can_change, contract_id):
    with transaction.atomic():
        item=ContractDraft.objects.select_for_update().filter(portfolio=profile,pk=contract_id).first()
        if item is None:
            return JsonResponse({"error":"not_found"},status=404)
        if request.method=="DELETE":
            item.delete()
            return JsonResponse({"deleted":True})
        data=clean(request)
        if data is None:
            return JsonResponse({"error":"invalid_contract"},status=400)
        for key,value in data.items():
            setattr(item,key,value)
        item.save()
        return JsonResponse(row(item))
