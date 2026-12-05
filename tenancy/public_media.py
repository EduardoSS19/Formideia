"""Resolve published work covers without reading private storage or calling R2."""
from django.conf import settings

from tenancy.image_pipeline import MAX_RENDITION_BYTES
from tenancy.models import TenantAsset, TenantWorkCover
from tenancy.publication import BUNDLE, VARIANT


def work_cover_urls(profile, works):
    host = settings.TENANT_PUBLIC_MEDIA_HOST
    if not host or not profile or not profile.account_id:
        return {}

    work_ids = [work.pk for work in works if work.is_active]
    if not work_ids:
        return {}
    private_root = f"sites/{profile.pk}/bundles/"
    selections = TenantWorkCover.objects.filter(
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

    bundles = set(bundle_by_work.values())
    public_root = f"accounts/{profile.account_id}/sites/{profile.pk}/"
    variants = TenantAsset.objects.filter(
        portfolio=profile,
        storage_key__startswith=public_root,
        state=TenantAsset.State.STORED,
        size_bytes__gt=0,
        size_bytes__lte=MAX_RENDITION_BYTES,
    ).values_list("storage_key", flat=True)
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

    return {work_id: f"https://{host}/media/v1/{best[bundle][2]}"
            for work_id, bundle in bundle_by_work.items() if bundle in best}
