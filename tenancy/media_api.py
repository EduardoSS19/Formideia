"""Opt-in authenticated private media library. No original download or public URL."""
import json
import re
from io import BytesIO
from hashlib import sha256
from django.conf import settings
from django.core.cache import cache
from django.core.exceptions import PermissionDenied, RequestDataTooBig, ValidationError
from django.core.files.storage import storages
from django.db import transaction
from django.db.models import Count, Q
from django.http import FileResponse, JsonResponse
from django.urls import reverse
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_http_methods
from tenancy.image_bundles import TenantImageBundles
from tenancy.image_pipeline import MAX_SOURCE_BYTES, FULL_RECIPE, validate_recipe, prepare_editor_preview
from portfolio.tenant_content import PortfolioContent
from tenancy.models import TenantAsset, TenantWorkCover, TenantWorkGalleryImage, TenantImageEdit
from tenancy.private_api import member_site
from tenancy.publication import BUNDLE, VARIANT, TYPES


def clean_library_category(value):
    if not isinstance(value,str) or len(value)>100 or any(ord(c)<32 for c in value):
        raise ValueError("Invalid media category")
    return " ".join(value.split())


def enabled():
    return getattr(settings,"TENANT_MEDIA_UPLOADS_ENABLED",False) and "tenant_private" in settings.STORAGES


@require_http_methods(["GET", "PATCH"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def work_cover(request, profile, can_change, work_id):
    if request.method != "GET" and getattr(settings, "TENANT_CLOUDINARY_UPLOADS_ENABLED", False):
        return JsonResponse({"error": "r2_uploads_paused"}, status=409)
    if not enabled():
        return JsonResponse({"error": "media_not_enabled"}, status=503)
    works = PortfolioContent(profile.pk).works()
    if request.method == "GET":
        if not works.filter(pk=work_id).exists():
            return JsonResponse({"error": "not_found"}, status=404)
        prefix = f"sites/{profile.pk}/bundles/"
        key = TenantWorkCover.objects.filter(
            work_id=work_id, work__in=works, original__portfolio=profile,
            original__storage_key__startswith=prefix,
        ).values_list("original__storage_key", flat=True).first()
        bundle = key.removeprefix(prefix).partition("/")[0] if key else ""
        return JsonResponse({"cover": payload(profile, bundle) if BUNDLE.fullmatch(bundle) else None})

    try:
        if request.content_type != "application/json" or len(request.body) > 1024:
            raise ValueError
        data = json.loads(request.body)
        if not isinstance(data, dict) or set(data) != {"bundle"}:
            raise ValueError
        bundle = data["bundle"]
        if bundle is not None and (not isinstance(bundle, str) or not BUNDLE.fullmatch(bundle)):
            raise ValueError
    except (ValueError, RequestDataTooBig):
        return JsonResponse({"error": "invalid_cover"}, status=400)

    with transaction.atomic():
        work = works.select_for_update(of=("self",)).filter(pk=work_id).first()
        if work is None:
            return JsonResponse({"error": "not_found"}, status=404)
        if bundle is None:
            TenantWorkCover.objects.filter(work=work).delete()
            return JsonResponse({"cover": None})
        prefix = f"sites/{profile.pk}/bundles/{bundle}/original/"
        original = TenantAsset.objects.select_for_update().filter(
            portfolio=profile, storage_key__startswith=prefix, state=TenantAsset.State.STORED,
        ).first()
        cover = payload(profile, bundle) if original else None
        if cover is None:
            return JsonResponse({"error": "not_found"}, status=404)
        TenantWorkCover.objects.update_or_create(work=work, defaults={"original": original})
    return JsonResponse({"cover": cover})


def payload(profile, bundle):
    prefix=f"sites/{profile.pk}/bundles/{bundle}/"
    rows=list(TenantAsset.objects.filter(portfolio=profile,storage_key__startswith=prefix))
    return payload_from_rows(profile, bundle, rows)


def payload_from_rows(profile, bundle, rows):
    prefix=f"sites/{profile.pk}/bundles/{bundle}/"
    if not rows or any(row.state != TenantAsset.State.STORED for row in rows):
        return None
    original=[row for row in rows if row.storage_key.startswith(prefix+"original/")]
    if len(original)!=1:
        return None
    result=[]
    for row in rows:
        if row == original[0]:
            continue
        rendition_prefix=prefix+"renditions/v1/"
        if not row.storage_key.startswith(rendition_prefix):
            return None
        name=row.storage_key.removeprefix(rendition_prefix)
        match=VARIANT.fullmatch(name)
        if not match:
            return None
        result.append({"width":int(match[1]),"height":int(match[2]),"format":match[4],
            "bytes":row.size_bytes,"url":reverse("tenant-media-preview",kwargs={"site_id":profile.pk,"bundle":bundle,"variant":name})})
    if not result:
        return None
    return {"id":bundle,"totalBytes":sum(row.size_bytes for row in rows),"variants":result,"category":original[0].library_category}


MAX_GALLERY_IMAGES = 499


def bundle_rows_bulk(profile, bundles, *, lock=False):
    """Bound SQL size and lock in a stable storage-key order for large galleries."""
    root=f"sites/{profile.pk}/bundles/"
    ordered=sorted(set(bundles))
    result={bundle:[] for bundle in ordered}
    for start in range(0,len(ordered),50):
        match=Q()
        for bundle in ordered[start:start+50]:
            match |= Q(storage_key__startswith=root+bundle+"/")
        qs=TenantAsset.objects.filter(portfolio=profile).filter(match).order_by("storage_key")
        if lock:
            qs=qs.select_for_update()
        for row in qs:
            bundle=row.storage_key.removeprefix(root).partition("/")[0]
            if bundle in result:
                result[bundle].append(row)
    return result


def cover_payload(profile, work):
    prefix = f"sites/{profile.pk}/bundles/"
    key = TenantWorkCover.objects.filter(work=work, original__portfolio=profile,
        original__storage_key__startswith=prefix).values_list("original__storage_key", flat=True).first()
    bundle = key.removeprefix(prefix).partition("/")[0] if key else ""
    return payload(profile, bundle) if BUNDLE.fullmatch(bundle) else None


def gallery_payload(profile, work):
    prefix = f"sites/{profile.pk}/bundles/"
    bundles=[]
    for row in TenantWorkGalleryImage.objects.filter(
        work=work, original__portfolio=profile,
        original__storage_key__startswith=prefix,
        original__state=TenantAsset.State.STORED,
    ).select_related("original"):
        bundle, _, path = row.original.storage_key.removeprefix(prefix).partition("/")
        if BUNDLE.fullmatch(bundle) and path.startswith("original/"):
            bundles.append(bundle)
    rows=bundle_rows_bulk(profile,bundles)
    return [item for bundle in bundles if (item:=payload_from_rows(profile,bundle,rows[bundle]))]


def replace_work_gallery(profile, work, bundles):
    """Call inside a transaction holding the work lock (or creating the work)."""
    if not enabled() or not isinstance(bundles, list) or len(bundles) > MAX_GALLERY_IMAGES:
        raise ValidationError("Galeria inválida.")
    if any(not isinstance(bundle, str) or not BUNDLE.fullmatch(bundle) for bundle in bundles):
        raise ValidationError("Galeria inválida.")
    if len(set(bundles)) != len(bundles):
        raise ValidationError("Imagem repetida.")
    rows=bundle_rows_bulk(profile,bundles,lock=True)
    originals=[]
    items=[]
    for bundle in bundles:
        prefix=f"sites/{profile.pk}/bundles/{bundle}/original/"
        item=payload_from_rows(profile,bundle,rows[bundle])
        original=next((row for row in rows[bundle] if row.storage_key.startswith(prefix)),None)
        if not item or original is None:
            raise ValidationError("Imagem indisponível neste site.")
        originals.append(original)
        items.append(item)
    TenantWorkGalleryImage.objects.filter(work=work).delete()
    TenantWorkGalleryImage.objects.bulk_create([
        TenantWorkGalleryImage(work=work, original=original, position=i)
        for i, original in enumerate(originals)
    ])
    return items


@require_http_methods(["GET", "PATCH"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def work_gallery(request, profile, can_change, work_id):
    if request.method != "GET" and getattr(settings, "TENANT_CLOUDINARY_UPLOADS_ENABLED", False):
        return JsonResponse({"error": "r2_uploads_paused"}, status=409)
    if not enabled():
        return JsonResponse({"error": "media_not_enabled"}, status=503)
    works = PortfolioContent(profile.pk).works()
    if request.method == "GET":
        with transaction.atomic():
            work = works.select_for_update(of=("self",)).filter(pk=work_id).first()
            if not work:
                return JsonResponse({"error": "not_found"}, status=404)
            return JsonResponse({"results": gallery_payload(profile, work), "cover": cover_payload(profile, work)})
    try:
        if request.content_type != "application/json" or len(request.body) > 24576:
            raise ValueError
        data = json.loads(request.body)
        if not isinstance(data, dict) or set(data) not in ({"bundles"}, {"bundles", "primary"}):
            raise ValueError
        unified = "primary" in data
        primary = data.get("primary")
        if unified and (not isinstance(data["bundles"], list) or (primary is not None and
                (not isinstance(primary, str) or not BUNDLE.fullmatch(primary) or primary in data["bundles"]))):
            raise ValueError
        with transaction.atomic():
            work = works.select_for_update(of=("self",)).filter(pk=work_id).first()
            if not work:
                return JsonResponse({"error": "not_found"}, status=404)
            items = replace_work_gallery(profile, work, data["bundles"])
            if unified:
                if primary is None:
                    TenantWorkCover.objects.filter(work=work).delete()
                else:
                    original = TenantAsset.objects.select_for_update().filter(
                        portfolio=profile, storage_key__startswith=f"sites/{profile.pk}/bundles/{primary}/original/",
                        state=TenantAsset.State.STORED).first()
                    if not original or not payload(profile, primary):
                        raise ValidationError("Imagem principal indisponível.")
                    TenantWorkCover.objects.update_or_create(work=work, defaults={"original": original})
            return JsonResponse({"results": items, "cover": cover_payload(profile, work)})
    except (ValueError, ValidationError, RequestDataTooBig):
        return JsonResponse({"error": "invalid_gallery"}, status=400)


@require_http_methods(["GET","POST","PATCH"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def media_library(request, profile, can_change):
    if request.method != "GET" and getattr(settings, "TENANT_CLOUDINARY_UPLOADS_ENABLED", False):
        return JsonResponse({"error": "r2_uploads_paused"}, status=409)
    if not enabled():
        return JsonResponse({"error":"media_not_enabled"},status=503)
    prefix=f"sites/{profile.pk}/bundles/"
    originals = TenantAsset.objects.filter(portfolio=profile, storage_key__startswith=prefix, storage_key__contains="/original/", state=TenantAsset.State.STORED)
    if request.method=="PATCH":
        try:
            if request.content_type != "application/json" or len(request.body)>8192:
                raise ValueError
            data=json.loads(request.body)
            if not isinstance(data,dict) or set(data)!={"bundles","category"}:
                raise ValueError
            bundles,category=data["bundles"],data["category"]
            category=clean_library_category(category)
            if not isinstance(bundles,list) or not 1<=len(bundles)<=100 or any(not isinstance(b,str) or not BUNDLE.fullmatch(b) for b in bundles) or len(set(bundles))!=len(bundles):
                raise ValueError
            match=Q()
            for bundle in bundles:
                match |= Q(storage_key__startswith=prefix+bundle+"/original/")
            with transaction.atomic():
                rows=list(originals.select_for_update().filter(match))
                if len(rows)!=len(bundles):
                    raise ValueError
                originals.filter(pk__in=[row.pk for row in rows]).update(library_category=category)
            return JsonResponse({"category":category,"updated":len(rows)})
        except (ValueError,RequestDataTooBig):
            return JsonResponse({"error":"invalid_media_category"},status=400)
    if request.method=="GET":
        # Original rows index bundles; bounded pagination, no public or original keys.
        cursor=request.GET.get("before","")
        if cursor and (not re.fullmatch(r"[1-9][0-9]{0,17}",cursor)):
            return JsonResponse({"error":"invalid_cursor"},status=400)
        categories=list(originals.values("library_category").annotate(count=Count("pk")).order_by("library_category"))
        qs=originals.order_by("-pk")
        category=request.GET.get("category")
        if category is not None:
            if len(category)>100:
                return JsonResponse({"error":"invalid_media_category"},status=400)
            qs=qs.filter(library_category=category)
        if cursor:
            qs=qs.filter(pk__lt=int(cursor))
        rows=list(qs[:21])
        items=[]
        for row in rows[:20]:
            bundle=row.storage_key.removeprefix(prefix).split("/",1)[0]
            if BUNDLE.fullmatch(bundle):
                item=payload(profile,bundle)
                if item:
                    items.append(item)
        return JsonResponse({"results":items,"nextBefore":rows[19].pk if len(rows)>20 else None,"canUpload":can_change,"categories":[{"name":row["library_category"],"count":row["count"]} for row in categories]})
    if profile.account.storage_limit_bytes is None:
        return JsonResponse({"error":"storage_quota_not_configured"},status=409)
    if request.content_type != "multipart/form-data" or set(request.FILES)!={"image"} or len(request.FILES.getlist("image"))!=1:
        return JsonResponse({"error":"exactly_one_image_required"},status=400)
    recipe = None
    try:
        if set(request.POST)-{"recipe","category"} or len(request.POST.getlist("category"))>1:
            raise ValueError
        category=clean_library_category(request.POST.get("category",""))
        if "recipe" in request.POST:
            if len(request.POST.getlist("recipe"))!=1 or len(request.POST["recipe"])>1024:
                raise ValueError
            recipe=validate_recipe(json.loads(request.POST["recipe"]))
    except (ValueError, ValidationError, RequestDataTooBig):
        return JsonResponse({"error": "invalid_recipe"}, status=400)
    image=request.FILES["image"]
    if not 0 < image.size <= MAX_SOURCE_BYTES:
        return JsonResponse({"error":"image_size_invalid"},status=413)
    # Conservative per-account fixed window. Production must use shared Redis
    # and ingress body/concurrency limits before enabling.
    try:
        key=f"tenant-media-upload:{profile.account_id}"
        cache.add(key,0,60)
        count=cache.incr(key)
    except Exception:
        return JsonResponse({"error":"rate_limiter_unavailable"},status=503)
    if count>6:
        return JsonResponse({"error":"upload_rate_limit"},status=429)
    try:
        result=TenantImageBundles(request.user,profile.pk).save_bundle(image,require_quota=True,recipe=recipe,category=category)
    except PermissionDenied:
        return JsonResponse({"error":"site_not_found"},status=404)
    except ValidationError as exc:
        status=409 if exc.code=="storage_quota_not_configured" else 400
        return JsonResponse({"error":exc.code or "invalid_image"},status=status)
    except Exception:
        return JsonResponse({"error":"storage_unavailable"},status=503)
    return JsonResponse(payload(profile,result["id"]),status=201)


def original_row(profile, bundle):
    if not BUNDLE.fullmatch(bundle):
        return None
    return TenantAsset.objects.filter(
        portfolio=profile, storage_key__startswith=f"sites/{profile.pk}/bundles/{bundle}/original/",
        state=TenantAsset.State.STORED,
    ).first()


def read_source(source):
    with storages["tenant_private"].open(source.storage_key, "rb") as stream:
        data = stream.read(MAX_SOURCE_BYTES+1)
    if (len(data) > MAX_SOURCE_BYTES or len(data) != source.size_bytes
            or sha256(data).hexdigest() != source.storage_key.rsplit("/",1)[-1].split(".")[0]):
        raise ValidationError("Integridade do original não confere.")
    return data


@require_http_methods(["GET", "POST"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def media_edit(request, profile, can_change, bundle):
    if request.method != "GET" and getattr(settings, "TENANT_CLOUDINARY_UPLOADS_ENABLED", False):
        return JsonResponse({"error": "r2_uploads_paused"}, status=409)
    if not enabled():
        return JsonResponse({"error": "media_not_enabled"}, status=503)
    selected = original_row(profile, bundle)
    if selected is None or payload(profile, bundle) is None:
        return JsonResponse({"error": "not_found"}, status=404)
    edit = TenantImageEdit.objects.filter(original=selected).select_related("source").first()
    source = edit.source if edit else selected
    prefix = f"sites/{profile.pk}/bundles/"
    source_bundle, _, path = source.storage_key.removeprefix(prefix).partition("/")
    if (source.portfolio_id != profile.pk or source.state != TenantAsset.State.STORED
            or not BUNDLE.fullmatch(source_bundle) or not path.startswith("original/")):
        return JsonResponse({"error": "not_found"}, status=404)
    item = payload(profile, source_bundle)
    if not item:
        return JsonResponse({"error": "not_found"}, status=404)
    # An initial crop stores only cropped renditions. Its root original remains
    # private; generate a bounded preview on demand instead of storing a second bundle.
    initial = TenantImageEdit.objects.filter(original=source, source=source).first()
    if request.method == "GET":
        if initial and request.GET.get("source_preview") == "1":
            try:
                key = f"tenant-editor-preview:{profile.account_id}"
                cache.add(key, 0, 60)
                if cache.incr(key) > 30:
                    return JsonResponse({"error": "upload_rate_limit"}, status=429)
                data = read_source(source)
                preview = prepare_editor_preview(BytesIO(data))
            except Exception:
                return JsonResponse({"error": "storage_unavailable"}, status=503)
            response = FileResponse(BytesIO(preview), content_type="image/webp")
            response["Cache-Control"] = "private, no-store"
            response["X-Content-Type-Options"] = "nosniff"
            response["Cross-Origin-Resource-Policy"] = "same-origin"
            return response
        result = {"source": item, "recipe": edit.recipe if edit else FULL_RECIPE}
        if initial:
            result["sourcePreviewUrl"] = reverse("tenant-media-edit", kwargs={"site_id": profile.pk, "bundle": bundle}) + "?source_preview=1"
        return JsonResponse(result)
    try:
        if request.content_type != "application/json" or len(request.body) > 1024:
            raise ValueError
        recipe = validate_recipe(json.loads(request.body))
    except (ValueError, ValidationError, RequestDataTooBig):
        return JsonResponse({"error": "invalid_recipe"}, status=400)
    if recipe == FULL_RECIPE and not initial:
        return JsonResponse(item)
    if edit and recipe == edit.recipe:
        return JsonResponse(payload(profile, bundle))
    # Reuse a verified prior edit of the exact same source and recipe.
    # Never deduplicate across sites, or return pending/failed bundles.
    for previous in TenantImageEdit.objects.filter(
        source=source, recipe=recipe, original__portfolio=profile,
        original__state=TenantAsset.State.STORED,
        original__storage_key__startswith=prefix,
    ).select_related("original").order_by("-pk")[:10]:
        prior_bundle, _, prior_path = previous.original.storage_key.removeprefix(prefix).partition("/")
        if BUNDLE.fullmatch(prior_bundle) and prior_path.startswith("original/"):
            reusable = payload(profile, prior_bundle)
            if reusable:
                return JsonResponse(reusable)
    # Share the existing upload throttle with normal uploads.
    try:
        key = f"tenant-media-upload:{profile.account_id}"
        cache.add(key, 0, 60)
        count = cache.incr(key)
    except Exception:
        return JsonResponse({"error": "rate_limiter_unavailable"}, status=503)
    if count > 6:
        return JsonResponse({"error": "upload_rate_limit"}, status=429)
    try:
        data = read_source(source)
        result = TenantImageBundles(request.user, profile.pk).save_bundle(
            BytesIO(data), require_quota=True, recipe=recipe, source=source)
        return JsonResponse(payload(profile, result["id"]), status=201)
    except PermissionDenied:
        return JsonResponse({"error": "site_not_found"}, status=404)
    except ValidationError as exc:
        return JsonResponse({"error": exc.code or "invalid_image"}, status=400)
    except Exception:
        return JsonResponse({"error": "storage_unavailable"}, status=503)


@require_GET
@member_site
def media_preview(request, profile, can_change, bundle, variant):
    if not enabled():
        return JsonResponse({"error":"media_not_enabled"},status=503)
    match=VARIANT.fullmatch(variant)
    if not BUNDLE.fullmatch(bundle) or not match:
        return JsonResponse({"error":"not_found"},status=404)
    item=payload(profile,bundle)
    if not item:
        return JsonResponse({"error":"not_found"},status=404)
    key=f"sites/{profile.pk}/bundles/{bundle}/renditions/v1/{variant}"
    row=TenantAsset.objects.filter(portfolio=profile,storage_key=key,state=TenantAsset.State.STORED).first()
    if not row:
        return JsonResponse({"error":"not_found"},status=404)
    try:
        stream=storages["tenant_private"].open(key,"rb")
    except Exception:
        return JsonResponse({"error":"storage_unavailable"},status=503)
    response=FileResponse(stream,content_type=TYPES[match[4]])
    response["Content-Length"]=str(row.size_bytes)
    response["Cache-Control"]="private, no-store"
    response["X-Content-Type-Options"]="nosniff"
    response["Cross-Origin-Resource-Policy"]="same-origin"
    return response
