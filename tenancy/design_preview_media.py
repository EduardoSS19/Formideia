"""Authenticated design preview only; never called from the public site."""
from tenancy.media_api import enabled, cover_payload, gallery_payload


def _preview_url(item):
    variants = (item or {}).get("variants", [])
    if not variants:
        return ""
    # Prefer a reasonably sized compatible rendition, never the original.
    compatible = [v for v in variants if v["format"] in ("jpg", "png")]
    choices = compatible or variants
    def rank(v):
        edge = max(v["width"], v["height"])
        return (edge > 1400, abs(1400 - edge), v["url"])
    return min(choices, key=rank)["url"]


def private_work_urls(profile, works):
    if not enabled() or not profile or not profile.account_id:
        return {}, {}
    covers, galleries = {}, {}
    for work in works:
        # The caller supplies only works already scoped to this profile.
        cover = _preview_url(cover_payload(profile, work))
        if cover:
            covers[work.pk] = cover
        gallery = list(dict.fromkeys(
            url for item in gallery_payload(profile, work)
            if (url := _preview_url(item)) and url != cover
        ))
        if gallery:
            galleries[work.pk] = gallery
    return covers, galleries
