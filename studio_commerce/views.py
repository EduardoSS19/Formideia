import json

from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.db.models import Q
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from portfolio.tenant_content import PortfolioContent
from tenancy.private_api import member_site
from .models import Product


def clean(request, profile):
    if request.content_type != "application/json":
        return None
    try:
        if len(request.body)>32768:
            return None
        data=json.loads(request.body)
    except (ValueError, UnicodeError, RequestDataTooBig):
        return None
    if not isinstance(data, dict) or set(data)!={"title","description","kind","priceCents","stock","active","workId"}:
        return None
    title, desc, kind, price, stock, active, work = (data[k] for k in ("title","description","kind","priceCents","stock","active","workId"))
    if not isinstance(title,str) or not title.strip() or len(title)>160 or not isinstance(desc,str) or len(desc)>4000 or kind not in ("physical","digital","service"):
        return None
    if type(price) is not int or not 0<=price<=100_000_000_000 or type(active) is not bool:
        return None
    if stock is not None and (kind!="physical" or type(stock) is not int or not 0<=stock<=1_000_000):
        return None
    if work is not None and (type(work) is not int or not 0<work<2**63 or not PortfolioContent(profile.pk).works().filter(pk=work).exists()):
        return None
    return dict(title=title.strip(), description=desc, kind=kind, price_cents=price, stock=stock, active=active, work_id=work)


def row(item, profile):
    work = item.work_id
    if work and not PortfolioContent(profile.pk).works().filter(pk=work).exists():
        work = None
    return {"id":item.pk,"title":item.title,"description":item.description,"kind":item.kind,"priceCents":item.price_cents,"currency":"BRL","stock":item.stock,"active":item.active,"workId":work}


@require_http_methods(["GET","POST"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def products(request, profile, can_change):
    scope=Product.objects.filter(portfolio=profile)
    if request.method=="GET":
        try:
            offset=max(0,min(100000,int(request.GET.get("offset","0"))))
        except ValueError:
            return JsonResponse({"error":"invalid_offset"},status=400)
        query=request.GET.get("q","").strip()[:160]
        kind=request.GET.get("kind","all")
        status=request.GET.get("status","all")
        if kind not in ("all","physical","digital","service") or status not in ("all","active","inactive","sold-out"):
            return JsonResponse({"error":"invalid_filter"},status=400)
        if query:
            scope=scope.filter(Q(title__icontains=query)|Q(description__icontains=query))
        if kind!="all":
            scope=scope.filter(kind=kind)
        if status in ("active","inactive"):
            scope=scope.filter(active=status=="active")
        elif status=="sold-out":
            scope=scope.filter(kind="physical",stock=0)
        result=list(scope[offset:offset+31])
        return JsonResponse({"results":[row(item,profile) for item in result[:30]],"hasMore":len(result)>30})
    data=clean(request,profile)
    if data is None:
        return JsonResponse({"error":"invalid_product"},status=400)
    return JsonResponse(row(scope.create(portfolio=profile,**data),profile),status=201)


@require_http_methods(["PUT","DELETE"])
@csrf_protect
@member_site
def product_detail(request, profile, can_change, product_id):
    with transaction.atomic():
        item=Product.objects.select_for_update().filter(portfolio=profile,pk=product_id).first()
        if item is None:
            return JsonResponse({"error":"not_found"},status=404)
        if request.method=="DELETE":
            item.delete()
            return JsonResponse({"deleted":True})
        data=clean(request,profile)
        if data is None:
            return JsonResponse({"error":"invalid_product"},status=400)
        for key,value in data.items():
            setattr(item,key,value)
        item.save()
        return JsonResponse(row(item,profile))
