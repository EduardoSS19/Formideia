"""Build an offline migration candidate manifest without mutating storage."""
import json
import re
from collections import defaultdict
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from portfolio.models import ArtistProfile
from tenancy.cloudinary_usage import _paths, _references
from tenancy.image_pipeline import MAX_SOURCE_BYTES, MAX_SOURCE_PIXELS


MAX_INVENTORY_BYTES = 32 * 1024 * 1024
SOURCE_FORMATS = {"jpg", "jpeg", "png", "webp"}


def positive_int(value):
    return type(value) is int and value > 0


class Command(BaseCommand):
    help = "Gera um manifesto em dry-run a partir de um inventário completo e local do Cloudinary."

    def add_arguments(self, parser):
        parser.add_argument("inventory", type=Path)
        parser.add_argument("--cloud-name", required=True)

    def handle(self, *args, **options):
        cloud_name = options["cloud_name"]
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", cloud_name):
            raise CommandError("Nome do Cloudinary inválido.")
        try:
            with options["inventory"].open("rb") as source:
                raw = source.read(MAX_INVENTORY_BYTES + 1)
            if len(raw) > MAX_INVENTORY_BYTES:
                raise CommandError("Inventário excede o limite de 32 MiB.")
            inventory = json.loads(raw)
        except (OSError, ValueError) as exc:
            raise CommandError("Não foi possível ler o inventário JSON.") from exc
        if (
            not isinstance(inventory, dict)
            or inventory.get("cloud_name") != cloud_name
            or inventory.get("complete") is not True
            or inventory.get("next_cursor")
            or not isinstance(inventory.get("resources"), list)
        ):
            raise CommandError("O inventário deve cobrir todas as páginas do ambiente selecionado.")

        assets = {}
        public_ids = set()
        aliases = defaultdict(set)
        for item in inventory["resources"]:
            if not isinstance(item, dict):
                raise CommandError("Recurso inválido no inventário.")
            asset_id, public_id = item.get("asset_id"), item.get("public_id")
            if (
                not isinstance(asset_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", asset_id)
                or not isinstance(public_id, str) or not 0 < len(public_id) <= 512
                or any(ord(char) < 32 for char in public_id)
                or item.get("resource_type") != "image"
                or item.get("type") != "upload"
                or not isinstance(item.get("format"), str)
                or not re.fullmatch(r"[a-z0-9]{1,16}", item["format"])
                or not all(positive_int(item.get(field)) for field in ("version", "bytes", "width", "height"))
                or asset_id in assets or public_id in public_ids
            ):
                raise CommandError("Recurso incompleto, incompatível ou duplicado no inventário.")
            assets[asset_id] = item
            public_ids.add(public_id)
            aliases[public_id].add(asset_id)
            for alias in _paths(public_id, cloud_name):
                aliases[alias].add(asset_id)

        site_refs, catalog = _references(cloud_name)
        site_accounts = dict(ArtistProfile.objects.values_list("pk", "account_id"))
        sites_by_asset = defaultdict(set)
        catalog_assets = set()
        ambiguous_assets = set()
        unmatched_aliases = set()
        for site, refs, is_catalog in [
            *((site, refs, False) for site, refs in site_refs.items()),
            (None, catalog, True),
        ]:
            for ref in refs:
                matches = aliases.get(ref)
                if not matches:
                    unmatched_aliases.add(ref)
                    continue
                if len(matches) > 1:
                    ambiguous_assets.update(matches)
                for asset_id in matches:
                    if is_catalog:
                        catalog_assets.add(asset_id)
                    else:
                        sites_by_asset[asset_id].add(site)

        manifest = []
        for asset_id, item in sorted(assets.items()):
            sites = sites_by_asset[asset_id]
            if asset_id in ambiguous_assets:
                status = "ambiguous_reference"
            elif asset_id in catalog_assets or len(sites) > 1 or any(not site_accounts.get(site) for site in sites):
                status = "ownership_review"
            elif not sites:
                status = "no_reference_candidate"
            elif (
                item["format"] not in SOURCE_FORMATS
                or item["bytes"] > MAX_SOURCE_BYTES
                or item["width"] * item["height"] > MAX_SOURCE_PIXELS
            ):
                status = "outside_pipeline_limits"
            else:
                status = "candidate"
            manifest.append({
                **{key: item[key] for key in ("asset_id", "public_id", "version", "format", "bytes", "width", "height")},
                "sites": [{"site_id": site, "account_id": site_accounts.get(site)} for site in sorted(sites - {None})],
                "catalog": asset_id in catalog_assets,
                "status": status,
            })
        self.stdout.write(json.dumps({
            "schema_version": 1,
            "mode": "dry-run",
            "cloud_name": cloud_name,
            "unmatched_reference_alias_count": len(unmatched_aliases),
            "assets": manifest,
        }, ensure_ascii=False, sort_keys=True))
