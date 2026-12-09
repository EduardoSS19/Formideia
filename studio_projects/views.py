import json

from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.db.models import Q
from django.http import JsonResponse
from django.utils.dateparse import parse_date
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from portfolio.models import PortfolioCollection
from studio_clients.models import Client
from tenancy.private_api import member_site
from .models import Project

STATUSES = {key for key, _ in Project._meta.get_field("status").choices}


def scoped_id(value, model, profile):
    return value is None or (type(value) is int and 0 < value < 2**63 and model.objects.filter(portfolio=profile, pk=value).exists())


def clean(request, profile):
    if request.content_type != "application/json":
        return None
    try:
        if len(request.body) > 65536:
            return None
        data = json.loads(request.body)
    except (ValueError, UnicodeError, RequestDataTooBig):
        return None
    if not isinstance(data, dict) or set(data) != {"title", "status", "dueDate", "notes", "tasks", "clientId", "collectionId"}:
        return None
    title, status, notes, tasks, client, collection = (data[k] for k in ("title","status","notes","tasks","clientId","collectionId"))
    if not isinstance(title,str) or not title.strip() or len(title)>160 or not isinstance(status,str) or status not in STATUSES or not isinstance(notes,str) or len(notes)>4000:
        return None
    due = data["dueDate"]
    if due is not None:
        if not isinstance(due,str) or len(due)!=10:
            return None
        try:
            due=parse_date(due)
        except ValueError:
            return None
        if due is None:
            return None
    if not isinstance(tasks,list) or len(tasks)>50:
        return None
    cleaned=[]
    for task in tasks:
        if not isinstance(task,dict) or set(task)!={"label","done"} or not isinstance(task["label"],str) or not task["label"].strip() or len(task["label"])>200 or type(task["done"]) is not bool:
            return None
        cleaned.append({"label":task["label"].strip(),"done":task["done"]})
    if not scoped_id(client,Client,profile) or not scoped_id(collection,PortfolioCollection,profile):
        return None
    return dict(title=title.strip(),status=status,due_date=due,notes=notes,tasks=cleaned,client_id=client,collection_id=collection)


def row(item,profile):
    client=item.client if item.client_id and item.client.portfolio_id==profile.pk else None
    collection=item.collection if item.collection_id and item.collection.portfolio_id==profile.pk else None
    return {"id":item.pk,"title":item.title,"status":item.status,"dueDate":item.due_date.isoformat() if item.due_date else None,
            "notes":item.notes,"tasks":item.tasks,"clientId":client.pk if client else None,"clientName":client.name if client else "",
            "collectionId":collection.pk if collection else None,"collectionTitle":collection.title if collection else ""}


@require_http_methods(["GET","POST"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def projects(request,profile,can_change):
    scope=Project.objects.filter(portfolio=profile).select_related("client","collection")
    if request.method=="GET":
        status=request.GET.get("status","")
        if status:
            if status not in STATUSES:
                return JsonResponse({"error":"invalid_status"},status=400)
            scope=scope.filter(status=status)
        query=request.GET.get("q","")[:160]
        if query:
            scope=scope.filter(Q(title__icontains=query)|Q(client__portfolio=profile,client__name__icontains=query))
        try:
            offset=max(0,min(100000,int(request.GET.get("offset","0"))))
        except ValueError:
            return JsonResponse({"error":"invalid_offset"},status=400)
        items=list(scope[offset:offset+31])
        return JsonResponse({"results":[row(item,profile) for item in items[:30]],"hasMore":len(items)>30})
    data=clean(request,profile)
    if data is None:
        return JsonResponse({"error":"invalid_project"},status=400)
    return JsonResponse(row(Project.objects.create(portfolio=profile,**data),profile),status=201)


@require_http_methods(["PUT","DELETE"])
@csrf_protect
@member_site
def project_detail(request,profile,can_change,project_id):
    with transaction.atomic():
        item=Project.objects.select_for_update().filter(portfolio=profile,pk=project_id).first()
        if item is None:
            return JsonResponse({"error":"not_found"},status=404)
        if request.method=="DELETE":
            item.delete()
            return JsonResponse({"deleted":True})
        data=clean(request,profile)
        if data is None:
            return JsonResponse({"error":"invalid_project"},status=400)
        for key,value in data.items():
            setattr(item,key,value)
        item.save()
        return JsonResponse(row(item,profile))
