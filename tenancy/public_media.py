"""Resolve published work covers without reading private storage or calling R2."""
from django.conf import settings
from django.db.models.functions import Substr

from tenancy.image_pipeline import MAX_RENDITION_BYTES
from tenancy.models import TenantAsset, TenantPublishedWorkCover, TenantPublishedWorkGalleryImage
from tenancy.publication import BUNDLE, VARIANT


def work_cover_urls(profile, works):
    host = settings.TENANT_PUBLIC_MEDIA_HOST
    if not host or not profile or not profile.account_id:
        return {}

    work_ids = [work.pk for work in works if work.is_active]
    if not work_ids:
        return {}
    private_root = f"sites/{profile.pk}/bundles/"
    selections = TenantPublishedWorkCover.objects.filter(
        work_id__in=work_ids,
        work__category__portfolio=profile,
        original__portfolio=profile,
        original__state=TenantAsset.State.STORED,
        original__storage_key__startswith=private_root,
    ).values_list("work_id", "original__storage_key")
    bundle_by_work = {}
    for work_id, key in selections:
        bundle, _, path = key.removeprefix(private_root).partition("/")
        if BUNDLE.fullmatch(bundle) and path.startswith("original/"):
            bundle_by_work[work_id] = bundle
    if not bundle_by_work:
        return {}

    best = stored_cover_variants(profile, set(bundle_by_work.values()))
    return {work_id: f"https://{host}/media/v1/{best[bundle]}"
            for work_id, bundle in bundle_by_work.items() if bundle in best}


def work_gallery_urls(profile, works):
    host = settings.TENANT_PUBLIC_MEDIA_HOST
    if not host or not profile or not profile.account_id:
        return {}
    work_ids = [work.pk for work in works if work.is_active]
    prefix = f"sites/{profile.pk}/bundles/"
    selections = TenantPublishedWorkGalleryImage.objects.filter(
        work_id__in=work_ids, work__category__portfolio=profile,
        original__portfolio=profile, original__state=TenantAsset.State.STORED,
        original__storage_key__startswith=prefix,
    ).values_list("work_id", "original__storage_key").order_by("work_id", "position", "pk")
    pairs = []
    for work_id, key in selections:
        bundle, _, path = key.removeprefix(prefix).partition("/")
        if BUNDLE.fullmatch(bundle) and path.startswith("original/"):
            pairs.append((work_id, bundle))
    best = stored_cover_variants(profile, {bundle for _, bundle in pairs})
    result = {}
    for work_id, bundle in pairs:
        if bundle in best:
            result.setdefault(work_id, []).append(f"https://{host}/media/v1/{best[bundle]}")
    return result


def stored_cover_variants(profile, bundles):
    public_root = f"accounts/{profile.account_id}/sites/{profile.pk}/"
    variants = TenantAsset.objects.filter(
        portfolio=profile,
        storage_key__startswith=public_root,
        state=TenantAsset.State.STORED,
        size_bytes__gt=0,
        size_bytes__lte=MAX_RENDITION_BYTES,
    ).annotate(
        bundle_id=Substr("storage_key", len(public_root) + 1, 32),
    ).filter(bundle_id__in=bundles).values_list("storage_key", flat=True)
    best = {}
    for key in variants:
        bundle, _, name = key.removeprefix(public_root).partition("/")
        if bundle not in bundles:
            continue
        variant = VARIANT.fullmatch(name)
        if not variant or variant[4] not in ("jpg", "png"):
            continue
        edge = max(int(variant[1]), int(variant[2]))
        if edge > 2560:
            continue
        rank = (edge > 1400, abs(1400 - edge), key)
        if bundle not in best or rank < best[bundle]:
            best[bundle] = rank

    return {bundle: rank[2] for bundle, rank in best.items()}
