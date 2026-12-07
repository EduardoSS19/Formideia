"""Read-only comparison of lossless compression effort on stored originals."""
from hashlib import sha256
from io import BytesIO
from time import perf_counter

from django.core.files.storage import storages
from django.core.management.base import BaseCommand, CommandError
from PIL import Image

from tenancy.image_pipeline import MAX_SOURCE_BYTES, FULL_RECIPE, prepare_image
from tenancy.models import TenantAsset, TenantImageEdit


class Command(BaseCommand):
    help = "Compare standard and fast lossless compression without writing any data."

    def add_arguments(self, parser):
        parser.add_argument("--account", required=True)
        parser.add_argument("--limit", type=int, default=6)

    def handle(self, *args, **options):
        if not 1 <= options["limit"] <= 6:
            raise CommandError("Limit must be between 1 and 6.")
        rows = list(TenantAsset.objects.filter(
            portfolio__account__slug=options["account"], state=TenantAsset.State.STORED,
            storage_key__contains="/original/",
        ).order_by("-pk")[:options["limit"]])
        if not rows:
            raise CommandError("No stored originals found.")
        storage = storages["tenant_private"]
        standard_ms = fast_ms = 0.0
        standard_bytes = fast_bytes = 0
        for i, row in enumerate(reversed(rows), 1):
            with storage.open(row.storage_key, "rb") as stream:
                data = stream.read(MAX_SOURCE_BYTES + 1)
            if (len(data) != row.size_bytes or len(data) > MAX_SOURCE_BYTES
                    or sha256(data).hexdigest() != row.storage_key.rsplit("/", 1)[-1].split(".")[0]):
                raise CommandError("Original integrity mismatch.")
            edit = TenantImageEdit.objects.filter(original=row).first()
            recipe = edit.recipe if edit else FULL_RECIPE
            # Alternate execution order to reduce systematic warm-up bias.
            variants = {}
            for fast in ((False, True) if i % 2 else (True, False)):
                started = perf_counter()
                result = prepare_image(BytesIO(data), recipe=recipe, compact=True, fast_lossless=fast)
                variants[fast] = (result, (perf_counter()-started)*1000)
            old, old_ms = variants[False]
            new, new_ms = variants[True]
            if old.original != new.original or len(old.renditions) != len(new.renditions):
                raise CommandError("Candidate changed original or variant count.")
            for a, b in zip(old.renditions, new.renditions):
                if (a.width, a.height, a.extension) != (b.width, b.height, b.extension):
                    raise CommandError("Candidate changed dimensions or format.")
                with Image.open(BytesIO(a.content)) as left, Image.open(BytesIO(b.content)) as right:
                    if (left.convert("RGBA").tobytes() != right.convert("RGBA").tobytes()
                            or left.info.get("icc_profile") != right.info.get("icc_profile")):
                        raise CommandError("Candidate changed decoded pixels or ICC profile.")
            old_bytes = sum(r.size_bytes for r in old.renditions)
            new_bytes = sum(r.size_bytes for r in new.renditions)
            standard_ms += old_ms
            fast_ms += new_ms
            standard_bytes += old_bytes
            fast_bytes += new_bytes
            self.stdout.write(f"image={i} standard_ms={old_ms:.0f} fast_ms={new_ms:.0f} standard_bytes={old_bytes} fast_bytes={new_bytes} pixels_equal=True")
        self.stdout.write(f"TOTAL standard_ms={standard_ms:.0f} fast_ms={fast_ms:.0f} standard_bytes={standard_bytes} fast_bytes={fast_bytes}")
        self.stdout.write("No writes; compare size/latency before enabling TENANT_MEDIA_FAST_LOSSLESS.")
