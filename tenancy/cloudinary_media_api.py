"""Temporary Cloudinary uploads for tenant work media.

Use existing Django storage, never legacy/global CMS scope. Original bytes are
uploaded unchanged. No automatic remote deletion or R2 migration.
Cloudinary's existing public delivery policy is not private draft storage.
"""
import json
import logging
from uuid import uuid4

from django.conf import settings
from django.core.files.storage import default_storage
from django.db import transaction
from django.db.models import Max
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods, require_POST
from PIL import Image

from portfolio.cms_api import _validate_cms_gallery_image, _cms_image_url, ALLOWED_COVER_FORMATS
from portfolio.tenant_content import PortfolioContent
from tenancy.models import (TenantWorkCover, TenantWorkGalleryImage,
    TenantPublishedWorkCover, TenantPublishedWorkGalleryImage)
from tenancy.private_api import member_site
from tenancy.cloudinary_accounts import store_for_account, CloudinaryConnectionError

logger = logging.getLogger(__name__)
MAX_BYTES = 10_000_000
MAX_PIXELS = 25_000_000
MAX_GALLERY = 499


def has_r2_media(work_id):
    return any(model.objects.filter(work_id=work_id).exists() for model in (
        TenantWorkCover, TenantWorkGalleryImage, TenantPublishedWorkCover, TenantPublishedWorkGalleryImage))


def available():
    return getattr(settings, "TENANT_CLOUDINARY_UPLOADS_ENABLED", False)


def image_payload(item):
    return {"id": item.pk, "url": _cms_image_url(item.image), "alt_text": item.alt_text, "position": item.position}


def list_gallery(work):
    rows = [image_payload(item) for item in work.gallery_images.order_by("position", "pk")]
    return JsonResponse({"results": rows, "total": len(rows)})


def fail(code, status=400, message=None):
    return JsonResponse({"error":code, **({"message":message} if message else {})}, status=status)


def upload(request):
    if not request.content_type.startswith("multipart/form-data") or set(request.FILES) != {"image"} or len(request.FILES.getlist("image")) != 1:
        return None, None, fail("exactly_one_image_required")
    image = request.FILES["image"]
    if image.size > MAX_BYTES:
        return None, None, fail("image_too_large",413,"Cada imagem deve ter até 10 MB.")
    error = _validate_cms_gallery_image(image)
    if error:
        return None, None, fail(error)
    with Image.open(image) as source:
        if source.width * source.height > MAX_PIXELS or getattr(source,"n_frames",1) != 1:
            return None,None,fail("invalid_image_dimensions",400,"Imagem deve ter até 25 megapixels e não ser animada.")
        extension = ALLOWED_COVER_FORMATS[source.format]
    image.seek(0)
    return image, extension, None


def store(profile, work, file, extension):
    dedicated = store_for_account(profile.account_id, file, extension)
    if dedicated is not None:
        return dedicated
    name = f"tenants/{profile.account_id}/sites/{profile.pk}/works/{work.pk}/{uuid4().hex}.{extension}"
    return default_storage.save(name,file)


def get_locked(profile, work_id):
    return PortfolioContent(profile.pk).works().select_for_update(of=("self",)).filter(pk=work_id).first()


def check(work):
    if not work:
        return fail("work_not_found",404)
    if has_r2_media(work.pk):
        return fail("r2_media_retained",409,"Esta obra usa mídias R2 preservadas. Crie uma nova obra para enviar pelo Cloudinary.")
    return None


@require_POST
@csrf_protect
@member_site
def cloudinary_cover(request, profile, can_change, work_id):
    if not available():
        return fail("cloudinary_disabled",503)
    file, ext, error = upload(request)
    if error:
        return error
    try:
        with transaction.atomic():
            work = get_locked(profile,work_id)
            error=check(work)
            if error:
                return error
            name=store(profile,work,file,ext)
            work.image.name=name
            work.image_url=""
            work.save(update_fields=["image","image_url"])
            return JsonResponse({"id":work.pk,"image":_cms_image_url(work.image)})
    except CloudinaryConnectionError:
        return fail("cloudinary_connection_failed",503,"Não foi possível enviar ao Cloudinary desta conta. Consulte a gestão.")
    except Exception:
        logger.exception("Tenant cover upload failed for work %s",work_id)
        return fail("image_storage_failed",503,"Não foi possível enviar a imagem ao Cloudinary.")


@require_http_methods(["GET","POST","PATCH"])
@ensure_csrf_cookie
@csrf_protect
@member_site
def cloudinary_gallery(request, profile, can_change, work_id):
    if not available():
        return fail("cloudinary_disabled",503)
    if request.method == "GET":
        work=PortfolioContent(profile.pk).works().filter(pk=work_id).first()
        error=check(work)
        return error if error else list_gallery(work)
    try:
        with transaction.atomic():
            work=get_locked(profile,work_id)
            error=check(work)
            if error:
                return error
            if request.method == "POST":
                if work.gallery_images.count() >= MAX_GALLERY:
                    return fail("gallery_limit",409,"A obra aceita até 500 imagens, incluindo a capa.")
                file,ext,error=upload(request)
                if error:
                    return error
                name=store(profile,work,file,ext)
                last=work.gallery_images.aggregate(v=Max("position"))["v"]
                item=work.gallery_images.create(image=name,position=0 if last is None else last+1)
                return JsonResponse(image_payload(item),status=201)
            if request.content_type != "application/json" or len(request.body)>16384:
                return fail("invalid_image_order")
            data=json.loads(request.body)
            ids=data.get("imageIds") if isinstance(data,dict) else None
            if not isinstance(ids,list) or any(type(i) is not int for i in ids) or len(ids)!=len(set(ids)):
                return fail("invalid_image_order")
            rows={item.pk:item for item in work.gallery_images.all()}
            if set(ids)!=set(rows):
                return fail("image_order_mismatch")
            for position,pk in enumerate(ids):
                rows[pk].position=position
            work.gallery_images.bulk_update(rows.values(),["position"])
            return list_gallery(work)
    except (ValueError,TypeError):
        return fail("invalid_request")
    except CloudinaryConnectionError:
        return fail("cloudinary_connection_failed",503,"Não foi possível enviar ao Cloudinary desta conta. Consulte a gestão.")
    except Exception:
        logger.exception("Tenant gallery mutation failed for work %s",work_id)
        return fail("image_storage_failed",503)


@require_POST
@csrf_protect
@member_site
def cloudinary_gallery_item(request, profile, can_change, work_id, image_id):
    if not available():
        return fail("cloudinary_disabled",503)
    try:
        with transaction.atomic():
            work=get_locked(profile,work_id)
            error=check(work)
            if error:
                return error
            item=work.gallery_images.filter(pk=image_id).first()
            if not item:
                return fail("gallery_image_not_found",404)
            if request.content_type=="application/json":
                if len(request.body)>4096:
                    return fail("invalid_alt_text")
                data=json.loads(request.body)
                if not isinstance(data,dict) or set(data)!={"alt_text"} or not isinstance(data["alt_text"],str) or len(data["alt_text"])>250:
                    return fail("invalid_alt_text")
                item.alt_text=data["alt_text"].strip()
                item.save(update_fields=["alt_text"])
            else:
                file,ext,error=upload(request)
                if error:
                    return error
                item.image.name=store(profile,work,file,ext)
                item.save(update_fields=["image"])
            return JsonResponse(image_payload(item))
    except (ValueError,TypeError):
        return fail("invalid_request")
    except CloudinaryConnectionError:
        return fail("cloudinary_connection_failed",503,"Não foi possível enviar ao Cloudinary desta conta. Consulte a gestão.")
    except Exception:
        logger.exception("Tenant gallery replacement failed for work %s",work_id)
        return fail("image_storage_failed",503)


@require_POST
@csrf_protect
@member_site
def cloudinary_gallery_delete(request, profile, can_change, work_id, image_id):
    if not available():
        return fail("cloudinary_disabled",503)
    with transaction.atomic():
        work=get_locked(profile,work_id)
        error=check(work)
        if error:
            return error
        item=work.gallery_images.filter(pk=image_id).first()
        if not item:
            return fail("gallery_image_not_found",404)
        # Retain remote object until a scoped reference audit; no destructive rollback.
        item.delete()
        return JsonResponse({"deleted":image_id})
