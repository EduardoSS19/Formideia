"""Operational inventory, not provider billing. No remote storage requests."""
from collections import defaultdict
from django.db.models import Count, Q, Sum

from portfolio.models import ArtistProfile, BackgroundFrame, Category, Reference, SocialLink, Work, WorkImage, WorkVideo
from tenancy.models import TenantAsset


def grouped_counts(model, site_field, **counts):
    return {row[site_field]: row for row in model.objects.order_by().values(site_field).annotate(**counts)}


def usage_inventory():
    sites = list(ArtistProfile.objects.select_related("account").order_by("name", "pk"))
    works = grouped_counts(Work, "category__portfolio_id",
        works=Count("pk"), published=Count("pk", filter=Q(is_active=True, category__is_active=True)), drafts=Count("pk", filter=Q(is_active=False)),
        covers=Count("pk", filter=~Q(image="")), external_covers=Count("pk", filter=Q(image="") & ~Q(image_url="")))
    images = grouped_counts(WorkImage, "work__category__portfolio_id", images=Count("pk"))
    videos = grouped_counts(WorkVideo, "work__category__portfolio_id", videos=Count("pk"))
    categories = grouped_counts(Category, "portfolio_id", categories=Count("pk"))
    references = grouped_counts(Reference, "portfolio_id", references=Count("pk"))
    socials = grouped_counts(SocialLink, "portfolio_id", socials=Count("pk"))
    backgrounds = grouped_counts(BackgroundFrame, "portfolio_id", backgrounds=Count("pk"))
    # Only classify registered private objects; pre-bundle objects remain separate.
    original_key = Q(storage_key__contains="/bundles/") & Q(storage_key__contains="/original/")
    rendition_key = Q(storage_key__contains="/bundles/") & Q(storage_key__contains="/renditions/")
    public_key = Q(storage_key__startswith="accounts/")
    confirmed = Q(state=TenantAsset.State.STORED)
    assets = grouped_counts(TenantAsset, "portfolio_id",
        original_bytes=Sum("size_bytes", filter=confirmed & original_key),
        rendition_bytes=Sum("size_bytes", filter=confirmed & rendition_key),
        public_bytes=Sum("size_bytes", filter=confirmed & public_key),
        other_private_bytes=Sum("size_bytes", filter=confirmed & ~(original_key | rendition_key | public_key)),
        assets=Count("pk", filter=Q(state=TenantAsset.State.STORED)),
        stored_bytes=Sum("size_bytes", filter=Q(state=TenantAsset.State.STORED)),
        reserved_bytes=Sum("size_bytes", filter=~Q(state=TenantAsset.State.STORED)),
        pending=Count("pk", filter=Q(state=TenantAsset.State.PENDING)),
        failed=Count("pk", filter=Q(state=TenantAsset.State.FAILED)))
    rows = []
    numeric = ("works","published","drafts","hidden","categories","images","videos","references","socials","backgrounds","pages","published_pages","assets","stored_bytes","original_bytes","rendition_bytes","public_bytes","other_private_bytes","reserved_bytes","pending","failed","legacy_refs","external_covers")
    totals = dict.fromkeys(numeric, 0)
    accounts = defaultdict(lambda: dict.fromkeys(numeric, 0))
    for site in sites:
        row = dict.fromkeys(numeric, 0)
        for group in (works, images, videos, categories, references, socials, backgrounds, assets):
            row.update({key: value or 0 for key, value in group.get(site.pk, {}).items() if key in row})
        work_counts = works.get(site.pk, {})
        # Works in an inactive category are not publicly visible.
        row["hidden"] = row["works"] - row["published"]
        row["legacy_refs"] = (work_counts.get("covers", 0) + row["images"] + row["backgrounds"]
                              + int(bool(site.photo)) + int(bool(site.brand_image)))
        schema = (site.layout_settings or {}).get("page_schema") if isinstance(site.layout_settings, dict) else None
        pages = schema.get("pages") if isinstance(schema, dict) else None
        if isinstance(pages, list) and pages:
            row["pages"] = len([p for p in pages if isinstance(p, dict)])
            row["published_pages"] = sum(1 for p in pages if isinstance(p, dict) and p.get("published", True))
        else:
            row["pages"] = row["published_pages"] = 1
        for key in numeric:
            totals[key] += row[key]
            if site.account_id:
                accounts[site.account_id][key] += row[key]
        row.update(site=site, account=site.account, storage_bytes=row["stored_bytes"]+row["reserved_bytes"])
        rows.append(row)
    # Rows lacking ownership are shown separately; never assign them to a client.
    totals["unassigned_works"] = works.get(None, {}).get("works", 0)
    return rows, dict(accounts), totals
