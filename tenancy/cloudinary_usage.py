"""Read-only Cloudinary reconciliation. Count originals once per account.

Provider metrics describe the configured product environment, not necessarily
every environment in the billing account. Never infer bytes from reference counts.
"""
from collections import defaultdict
from hashlib import sha256
from math import isfinite
import re
from time import monotonic
from urllib.parse import unquote, urlsplit

from django.conf import settings
from django.core.cache import cache
from django.utils import timezone
from portfolio.models import ArtistProfile, BackgroundFrame, LayoutRevision, ReferenceLink, Work, WorkImage, WorkVideo
from studio_catalog.models import StudioTemplate

EXT = re.compile(r"\.(?:jpg|jpeg|png|webp|gif|avif|svg|heic|tiff|bmp|ico)$", re.I)
URLS = re.compile(r'https?://[^\s<>"\']+')
SNAPSHOT_TTL = 7 * 86400


def _reference_candidates(value, cloud_name, *, exact_urls=False):
    """Yield a group of possible public IDs for each normalized reference."""
    if isinstance(value, dict):
        for item in value.values():
            yield from _reference_candidates(item, cloud_name, exact_urls=exact_urls)
    elif isinstance(value, (list, tuple)):
        for item in value:
            yield from _reference_candidates(item, cloud_name, exact_urls=exact_urls)
    elif isinstance(value, str):
        candidates = URLS.findall(value)
        if not candidates and not value.startswith(("http:", "https:")):
            candidates = [value]
        for candidate in candidates:
            try:
                parsed = urlsplit(candidate)
            except ValueError:
                continue
            if parsed.netloc:
                if parsed.hostname != "res.cloudinary.com":
                    continue
                parts = unquote(parsed.path).strip("/").split("/")
                if len(parts)<4 or parts[:3]!=[cloud_name,"image","upload"]:
                    continue
                parts=parts[3:]
                versions=[i for i,p in enumerate(parts) if re.fullmatch(r"v\d+",p)]
                if versions:
                    parts=parts[versions[0]+1:]
                else:
                    # Unversioned transformed delivery URLs: strip only recognized
                    # transformation components, not arbitrary folder names.
                    while len(parts)>1 and re.match(r"^(?:[a-z]{1,3}_|t_)",parts[0]):
                        parts=parts[1:]
                key="/".join(parts)
            else:
                key=unquote(candidate).strip().strip("/")
                if not re.match(r"^(?:media/)?(?:obras|fundos|sobre|identidade|tenants)/",key):
                    continue
            group = {key, EXT.sub("", key)} - {""}
            if not (parsed.netloc and exact_urls):
                group |= {variant[6:] if variant.startswith("media/") else "media/" + variant
                          for variant in group}
            if group:
                yield frozenset(group)


def _paths(value, cloud_name):
    for group in _reference_candidates(value, cloud_name):
        yield from group


def _references(cloud_name, *, grouped=False):
    def candidates(value):
        if grouped:
            return _reference_candidates(value, cloud_name, exact_urls=True)
        return _paths(value, cloud_name)

    site_refs=defaultdict(set)
    for site,photo,photo_url,brand,layout in ArtistProfile.objects.values_list("pk","photo","photo_url","brand_image","layout_settings").iterator():
        site_refs[site].update(candidates((photo,photo_url,brand,layout)))
    sources = [
        (Work,("category__portfolio_id","image","image_url")),
        (WorkImage,("work__category__portfolio_id","image")),
        (BackgroundFrame,("portfolio_id","image")),
        (LayoutRevision,("portfolio_id","settings")),
    ]
    if grouped:
        sources.extend([
            (ReferenceLink, ("reference__portfolio_id", "url")),
            (WorkVideo, ("work__category__portfolio_id", "thumbnail_url")),
        ])
    for model, fields in sources:
        for site,*values in model.objects.values_list(*fields).iterator():
            site_refs[site].update(candidates(values))
    catalog=set()
    for config in StudioTemplate.objects.values_list("layout_config",flat=True).iterator():
        catalog.update(candidates(config))
    return site_refs,catalog


def number(value):
    return value if isinstance(value,(int,float)) and not isinstance(value,bool) and isfinite(value) and value>=0 else None


def metric(report,name):
    value=report.get(name)
    if not isinstance(value,dict):
        return {"used":None,"limit":None,"remaining":None}
    used,limit=number(value.get("usage")),number(value.get("limit"))
    return {"used":used,"limit":limit,"remaining":max(0,limit-used) if used is not None and limit is not None else None}


def snapshot_key():
    cloud=(settings.CLOUDINARY_STORAGE or {}).get("CLOUD_NAME") or ""
    return "studio-cloud-usage-v1:"+sha256(cloud.encode()).hexdigest()


def get_snapshot():
    return cache.get(snapshot_key())


def refresh_snapshot():
    credentials=settings.CLOUDINARY_STORAGE
    if not all(credentials.get(key) for key in ("CLOUD_NAME","API_KEY","API_SECRET")):
        raise ValueError("Cloudinary não configurado.")
    import cloudinary.api
    import cloudinary_storage.storage  # noqa: F401
    cloud=credentials["CLOUD_NAME"]
    refs,catalog=_references(cloud)
    by_site={site:{"bytes":0,"count":0,"shared_bytes":0} for site in refs if site is not None}
    site_accounts=dict(ArtistProfile.objects.values_list('pk','account_id'))
    by_account={account:{'bytes':0,'count':0} for account in site_accounts.values() if account is not None}
    owners=defaultdict(set)
    for site,paths in refs.items():
        for path in paths:
            owners[path].add(site)
    report=cloudinary.api.usage(timeout=8)
    provider={name:metric(report,name) for name in ("storage","credits","bandwidth","transformations")}
    cursor=None
    seen=set()
    totals={"original_bytes":0,"original_count":0,"unmatched_bytes":0,"unmatched_count":0,"shared_bytes":0,"catalog_bytes":0,"unassigned_bytes":0}
    started=monotonic()
    for page in range(40):
        if monotonic()-started>18:
            raise TimeoutError("Inventário excedeu a janela de consulta.")
        kwargs={"type":"upload","resource_type":"image","max_results":500,"timeout":6}
        if cursor:
            kwargs["next_cursor"]=cursor
        result=cloudinary.api.resources(**kwargs)
        for item in result["resources"]:
            key=item["public_id"]
            identity=item.get("asset_id") or key
            if identity in seen:
                continue
            seen.add(identity)
            size=number(item.get("bytes"))
            if size is None:
                raise ValueError("Tamanho não retornado pelo provedor.")
            totals["original_bytes"]+=size
            totals["original_count"]+=1
            # The resource public ID is authoritative, with an optional media
            # prefix from django-cloudinary-storage on the stored reference.
            sites=owners.get(key,set())
            in_catalog=key in catalog
            if not sites:
                if in_catalog:
                    totals["catalog_bytes"]+=size
                else:
                    totals["unmatched_bytes"]+=size
                    totals["unmatched_count"]+=1
                continue
            if None in sites:
                totals["unassigned_bytes"]+=size
            elif len(sites)>1 or in_catalog:
                totals["shared_bytes"]+=size
            accounts={site_accounts.get(site) for site in sites}-{None}
            for account in accounts:
                by_account[account]['bytes']+=size
                by_account[account]['count']+=1
            for site in sites-{None}:
                row=by_site[site]
                row["bytes"]+=size
                row["count"]+=1
                if len(sites)>1 or in_catalog:
                    row["shared_bytes"]+=size
        cursor=result.get("next_cursor")
        if not cursor:
            break
    else:
        raise ValueError("Inventário incompleto; limite de páginas atingido.")
    snapshot={"at":timezone.now(),"provider":provider,"sites":by_site,"accounts":by_account,**totals}
    cache.set(snapshot_key(),snapshot,SNAPSHOT_TTL)
    return snapshot
