import json

from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from portfolio.models import PortfolioCollection
from tenancy.private_api import member_site
from .models import Exhibition


def date(value):
    if not isinstance(value,str) or len(value)>64:
        return None
    try:
        result=parse_datetime(value)
        if result and timezone.is_aware(result) and 1900<=result.year<=2200:
            return result
    except (ValueError,OverflowError):
        pass
    return None


def clean(request,profile):
    if request.content_type!="application/json":
        return None
    try:
        if len(request.body)>32768:
            return None
        data=json.loads(request.body)
    except (ValueError,UnicodeError,RequestDataTooBig):
        return None
    if not isinstance(data,dict) or set(data)!={"title","introduction","collectionId","startsAt","endsAt","cancelled"}:
        return None
    title,intro,cid,cancelled=(data[k] for k in ("title","introduction","collectionId","cancelled"))
    start,end=date(data["startsAt"]),date(data["endsAt"])
    if not isinstance(title,str) or not title.strip() or len(title)>160 or not isinstance(intro,str) or len(intro)>4000 or type(cancelled) is not bool or start is None or end is None or end<=start:
        return None
    if cid is not None and (type(cid) is not int or not 0<cid<2**63 or not PortfolioCollection.objects.filter(pk=cid,portfolio=profile).exists()):
        return None
    return dict(title=title.strip(),introduction=intro,collection_id=cid,starts_at=start,ends_at=end,cancelled=cancelled)


def row(item,profile,now):
    collection_id=item.collection_id if item.collection_id and item.collection and item.collection.portfolio_id==profile.pk else None
    status="cancelled" if item.cancelled else "upcoming" if now<item.starts_at else "ended" if now>=item.ends_at else "current"
    return {"id":item.pk,"title":item.title,"introduction":item.introduction,"collectionId":collection_id,"startsAt":item.starts_at.isoformat(),"endsAt":item.ends_at.isoformat(),"cancelled":item.cancelled,"status":status}


@require_http_methods(["GET","POST"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def exhibitions(request,profile,can_change):
    scope=Exhibition.objects.filter(portfolio=profile).select_related("collection")
    if request.method=="GET":
        try:
            offset=max(0,min(100000,int(request.GET.get("offset","0"))))
        except ValueError:
            return JsonResponse({"error":"invalid_offset"},status=400)
        result=list(scope[offset:offset+31])
        now=timezone.now()
        return JsonResponse({"results":[row(item,profile,now) for item in result[:30]],"hasMore":len(result)>30})
    data=clean(request,profile)
    if data is None:
        return JsonResponse({"error":"invalid_exhibition"},status=400)
    return JsonResponse(row(Exhibition.objects.create(portfolio=profile,**data),profile,timezone.now()),status=201)


@require_http_methods(["PUT","DELETE"])
@csrf_protect
@member_site
def exhibition_detail(request,profile,can_change,exhibition_id):
    with transaction.atomic():
        item=Exhibition.objects.select_for_update().filter(portfolio=profile,pk=exhibition_id).first()
        if item is None:
            return JsonResponse({"error":"not_found"},status=404)
        if request.method=="DELETE":
            item.delete()
            return JsonResponse({"deleted":True})
        data=clean(request,profile)
        if data is None:
            return JsonResponse({"error":"invalid_exhibition"},status=400)
        for key,value in data.items():
            setattr(item,key,value)
        item.save()
        return JsonResponse(row(item,profile,timezone.now()))
