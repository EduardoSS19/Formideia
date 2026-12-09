import json
import re

from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from tenancy.private_api import member_site
from .models import FormTemplate

KINDS = ("text", "textarea", "email", "select", "checkbox")


def clean(request):
    if request.content_type != "application/json":
        return None
    try:
        if len(request.body) > 65536:
            return None
        value = json.loads(request.body)
    except (ValueError, UnicodeError, RequestDataTooBig):
        return None
    if not isinstance(value, dict) or set(value) != {"title", "introduction", "fields"}:
        return None
    title, intro, fields = value["title"], value["introduction"], value["fields"]
    if not isinstance(title, str) or not title.strip() or len(title)>160 or not isinstance(intro,str) or len(intro)>4000:
        return None
    if not isinstance(fields,list) or not 1<=len(fields)<=40:
        return None
    keys = set()
    cleaned = []
    for field in fields:
        if not isinstance(field,dict) or set(field)!={"key","label","kind","required","options"}:
            return None
        key,label,kind,required,options = (field[k] for k in ("key","label","kind","required","options"))
        if not isinstance(key,str) or not re.fullmatch(r"f_[a-zA-Z0-9_]{1,48}", key) or key in keys:
            return None
        if not isinstance(label,str) or not label.strip() or len(label)>160 or kind not in KINDS or type(required) is not bool:
            return None
        if not isinstance(options,list) or len(options)>20 or any(not isinstance(o,str) or not o.strip() or len(o)>120 for o in options):
            return None
        options = [o.strip() for o in options]
        if len(set(options)) != len(options) or (kind=="select" and len(options)<2) or (kind!="select" and options):
            return None
        keys.add(key)
        cleaned.append(dict(key=key,label=label.strip(),kind=kind,required=required,options=options))
    return dict(title=title.strip(),introduction=intro,fields=cleaned)


def row(item):
    return dict(id=item.pk,title=item.title,introduction=item.introduction,fields=item.fields)


@require_http_methods(["GET","POST"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def forms_list(request, profile, can_change):
    scope=FormTemplate.objects.filter(portfolio=profile)
    if request.method=="GET":
        try:
            offset=max(0,min(100000,int(request.GET.get("offset","0"))))
        except ValueError:
            return JsonResponse({"error":"invalid_offset"},status=400)
        result=list(scope[offset:offset+31])
        return JsonResponse({"results":[row(item) for item in result[:30]],"hasMore":len(result)>30})
    data=clean(request)
    if data is None:
        return JsonResponse({"error":"invalid_form"},status=400)
    return JsonResponse(row(scope.create(portfolio=profile,**data)),status=201)


@require_http_methods(["PUT","DELETE"])
@csrf_protect
@member_site
def form_detail(request, profile, can_change, form_id):
    with transaction.atomic():
        item=FormTemplate.objects.select_for_update().filter(portfolio=profile,pk=form_id).first()
        if item is None:
            return JsonResponse({"error":"not_found"},status=404)
        if request.method=="DELETE":
            item.delete()
            return JsonResponse({"deleted":True})
        data=clean(request)
        if data is None:
            return JsonResponse({"error":"invalid_form"},status=400)
        for key,value in data.items():
            setattr(item,key,value)
        item.save()
        return JsonResponse(row(item))
