"""Finalize a prepared work publication without exposing private image URLs.

This is the database commit boundary for a future background preparation job.
It does not perform network writes, and does not revoke shared public bundles.
"""
import json

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import JsonResponse
from portfolio.tenant_content import PortfolioContent
from tenancy.models import (
    TenantAsset, TenantWorkCover, TenantWorkGalleryImage,
    TenantPublishedWorkCover, TenantPublishedWorkGalleryImage,
)
from tenancy.publication import BUNDLE, roots, variants


def publication_enabled():
    return getattr(settings, "TENANT_WORK_PUBLICATION_ENABLED", False)


def selection_bundle(profile, original):
    prefix = f"sites/{profile.pk}/bundles/"
    bundle, _, path = original.storage_key.removeprefix(prefix).partition("/")
    if (original.portfolio_id != profile.pk or original.state != TenantAsset.State.STORED
            or not original.storage_key.startswith(prefix) or not BUNDLE.fullmatch(bundle)
            or not path.startswith("original/")):
        raise ValidationError("Seleção de imagem inválida.")
    return bundle


def selected_media(profile, work):
    cover = TenantWorkCover.objects.filter(work=work).select_related("original").first()
    gallery = list(TenantWorkGalleryImage.objects.filter(work=work).select_related("original"))
    originals = ([cover.original] if cover else []) + [row.original for row in gallery]
    # Validate even selections that duplicate the cover.
    for original in originals:
        selection_bundle(profile, original)
    return cover, gallery


def prepared_bundle(profile, bundle):
    private_root, public_root = roots(profile, bundle)
    sources = variants(profile, private_root)
    expected = {public_root + name: row.size_bytes for row, name, _, _ in sources}
    rows = list(TenantAsset.objects.select_for_update().filter(
        portfolio=profile, storage_key__startswith=public_root,
    ))
    actual = {row.storage_key: row.size_bytes for row in rows if row.state == TenantAsset.State.STORED}
    # Only accept complete, size-matching sets confirmed by the publication service.
    if actual != expected or len(rows) != len(expected):
        raise ValidationError("As versões públicas ainda não estão prontas.")
    if not any(name.endswith((".jpg", ".png")) for name in expected):
        raise ValidationError("Versão de compatibilidade indisponível.")


def apply_snapshot(profile, work):
    """Called with work locked; any validation failure rolls back all bindings."""
    cover, gallery = selected_media(profile, work)
    if (cover or gallery) and not settings.TENANT_PUBLIC_MEDIA_HOST:
        raise ValidationError("Entrega pública R2 indisponível.")
    originals = ([cover.original] if cover else []) + [row.original for row in gallery]
    for bundle in sorted({selection_bundle(profile, original) for original in originals}):
        prepared_bundle(profile, bundle)
    if cover:
        TenantPublishedWorkCover.objects.update_or_create(work=work, defaults={"original": cover.original})
    else:
        TenantPublishedWorkCover.objects.filter(work=work).delete()
    TenantPublishedWorkGalleryImage.objects.filter(work=work).delete()
    TenantPublishedWorkGalleryImage.objects.bulk_create([
        TenantPublishedWorkGalleryImage(work=work, original=row.original, position=position)
        for position, row in enumerate(gallery)
        if not cover or row.original_id != cover.original_id
    ])
    work.is_active = True
    work.save(update_fields=["is_active"])


def publish_prepared_work(request, profile, work_id):
    if request.content_type != "application/json" or len(request.body) > 4096:
        return JsonResponse({"error": "invalid_request"}, status=400)
    try:
        data = json.loads(request.body)
        if not isinstance(data, dict) or set(data) != {"published"} or type(data["published"]) is not bool:
            raise ValueError
    except ValueError:
        return JsonResponse({"error": "invalid_publication_state"}, status=400)
    try:
        with transaction.atomic():
            work = PortfolioContent(profile.pk).works().select_for_update(of=("self",)).filter(pk=work_id).first()
            if work is None:
                return JsonResponse({"error": "work_not_found"}, status=404)
            if data["published"]:
                if not work.category.is_active:
                    return JsonResponse({"error": "inactive_category", "message": "Ative a categoria antes de publicar a obra."}, status=409)
                apply_snapshot(profile, work)
            else:
                work.is_active = False
                work.save(update_fields=["is_active"])
                TenantPublishedWorkCover.objects.filter(work=work).delete()
                TenantPublishedWorkGalleryImage.objects.filter(work=work).delete()
        return JsonResponse({"id": work.pk, "published": work.is_active})
    except ValidationError:
        return JsonResponse({"error": "media_not_prepared", "message": "As imagens ainda não estão prontas para publicação. A versão pública anterior foi mantida."}, status=409)


def bulk_publish_prepared_guard(request, profile):
    """R2 works must go through the individual publication boundary."""
    from portfolio.cms_api import work_bulk_publish_for_site
    from tenancy.private_api import work_scope
    if request.content_type != "application/json" or len(request.body) > 16384:
        return JsonResponse({"error": "invalid_request"}, status=400)
    try:
        data = json.loads(request.body)
        ids = data.get("ids") if isinstance(data, dict) else None
        if (not isinstance(ids, list) or not ids or any(type(i) is not int or i <= 0 for i in ids)
                or len(ids) != len(set(ids)) or type(data.get("published")) is not bool):
            raise ValueError
    except ValueError:
        return JsonResponse({"error": "invalid_bulk_publication"}, status=400)
    with transaction.atomic():
        works = list(PortfolioContent(profile.pk).works().filter(pk__in=ids).order_by("pk").select_for_update(of=("self",)))
        if len(works) != len(ids):
            return JsonResponse({"error": "work_selection_mismatch"}, status=400)
        scoped = [work.pk for work in works]
        from tenancy.models import TenantWorkPublicationJob
        if TenantWorkPublicationJob.objects.filter(work_id__in=scoped, status__in=("queued", "running")).exists():
            return JsonResponse({"error": "publication_busy", "message": "Há uma publicação em andamento. Aguarde a conclusão."}, status=409)
        if data["published"] and (
            TenantWorkCover.objects.filter(work_id__in=scoped).exists()
            or TenantWorkGalleryImage.objects.filter(work_id__in=scoped).exists()
            or TenantPublishedWorkCover.objects.filter(work_id__in=scoped).exists()
            or TenantPublishedWorkGalleryImage.objects.filter(work_id__in=scoped).exists()
        ):
            return JsonResponse({"error": "individual_publication_required", "message": "Publique obras com mídias R2 individualmente pelo editor."}, status=409)
        response = work_bulk_publish_for_site(request, work_scope(profile))
        if response.status_code == 200 and not data["published"]:
            TenantPublishedWorkCover.objects.filter(work_id__in=scoped).delete()
            TenantPublishedWorkGalleryImage.objects.filter(work_id__in=scoped).delete()
        return response


def assert_unreferenced(profile, bundle):
    """Conservative: protect even inactive works with published bindings."""
    from tenancy.models import TenantWorkPublicationJob
    private_root, _ = roots(profile, bundle)
    originals = TenantAsset.objects.filter(portfolio=profile, storage_key__startswith=private_root+"original/")
    if (TenantPublishedWorkCover.objects.filter(original__in=originals).exists()
            or TenantPublishedWorkGalleryImage.objects.filter(original__in=originals).exists()):
        raise ValidationError("Conjunto ainda referenciado por obra publicada.")
    for data in TenantWorkPublicationJob.objects.filter(
        work__category__portfolio=profile, status__in=("queued", "running"),
    ).values_list("snapshot", flat=True):
        if not isinstance(data, dict) or not isinstance(data.get("gallery"), list):
            raise ValidationError("Solicitação de publicação inválida; revise antes de limpar.")
        if bundle == data.get("cover") or bundle in data["gallery"]:
            raise ValidationError("Conjunto reservado por publicação em andamento.")
