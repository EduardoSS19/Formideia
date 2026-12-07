"""Read-only benchmark of a candidate encoder; never used by live uploads."""
from io import BytesIO
from math import log10
from time import perf_counter

from django.core.files.storage import storages
from django.core.management.base import BaseCommand, CommandError
from PIL import Image, ImageChops, ImageStat

from tenancy.image_pipeline import (
    MAX_SOURCE_BYTES, MAX_RENDITION_BYTES, SRGB_BYTES, FULL_RECIPE,
    _decode_image, apply_recipe, prepare_image,
)
from tenancy.models import TenantAsset, TenantImageEdit


def psnr(reference, actual):
    # Composite against both dark and light backgrounds to include visible
    # alpha edges without penalizing invisible RGB in transparent pixels.
    errors = []
    for bg in ("black", "white"):
        def composite(img):
            rgba = img.convert("RGBA")
            base = Image.new("RGBA", rgba.size, bg)
            return Image.alpha_composite(base, rgba).convert("RGB")
        diff = ImageChops.difference(composite(reference), composite(actual))
        errors.extend(value ** 2 for value in ImageStat.Stat(diff).rms)
    mse = sum(errors) / len(errors)
    return 99.0 if mse == 0 else 10 * log10(255 ** 2 / mse)


def candidate(data, recipe, shapes, vips):
    # Keep the proven bounded decode, ICC normalization, crop and resize.
    # Isolate the native encoder; this is NOT a full libvips pipeline.
    _, fmt, pixels = _decode_image(BytesIO(data))
    if recipe != FULL_RECIPE:
        pixels = apply_recipe(pixels, recipe)
    lossless = fmt == "PNG" or pixels.mode == "RGBA"
    outputs = {}
    references = {}
    for width, height, ext in shapes:
        size = (width, height)
        if size not in references:
            references[size] = pixels if size == pixels.size else pixels.resize(size, Image.Resampling.LANCZOS)
        reference = references[size]
        raw = reference.tobytes()
        image = vips.Image.new_from_memory(raw, width, height, len(reference.getbands()), "uchar").copy(interpretation="srgb")
        image.set_type(vips.GValue.blob_type, "icc-profile-data", SRGB_BYTES)
        quality = 92 if max(size) >= 1920 or max(size) == max(pixels.size) else 88
        opts = {"keep": vips.ForeignKeep.ICC}
        if ext == "webp":
            encoded = image.webpsave_buffer(Q=75 if lossless else quality,
                lossless=lossless, effort=4, **opts)
        elif ext == "png":
            encoded = image.pngsave_buffer(compression=6, **opts)
        else:
            encoded = image.jpegsave_buffer(Q=quality, subsample_mode="off",
                optimize_coding=True, **opts)
        if len(encoded) > MAX_RENDITION_BYTES:
            raise CommandError("Candidate exceeded rendition size limit.")
        outputs[(width, height, ext)] = encoded
    return outputs, references


class Command(BaseCommand):
    help = "Read-only comparison of Pillow and libvips on latest stored originals from an explicit account."

    def add_arguments(self, parser):
        parser.add_argument("--account", required=True)
        parser.add_argument("--limit", type=int, default=6)

    def handle(self, *args, **options):
        try:
            import pyvips
        except ImportError as exc:
            raise CommandError("Install requirements-media-benchmark.txt only in a disposable benchmark container.") from exc
        limit = options["limit"]
        if not 1 <= limit <= 6:
            raise CommandError("Limit must be between 1 and 6.")
        pyvips.cache_set_max(0)
        rows = list(TenantAsset.objects.filter(
            portfolio__account__slug=options["account"],
            state=TenantAsset.State.STORED, storage_key__contains="/original/",
        ).order_by("-pk")[:limit])
        if not rows:
            raise CommandError("No stored originals found for the requested account.")
        storage = storages["tenant_private"]
        total_old = total_new = 0.0
        bytes_old = bytes_new = 0
        for i, row in enumerate(reversed(rows), 1):
            with storage.open(row.storage_key, "rb") as stream:
                data = stream.read(MAX_SOURCE_BYTES + 1)
            if len(data) != row.size_bytes or len(data) > MAX_SOURCE_BYTES:
                raise CommandError("Invalid original size.")
            from hashlib import sha256
            if sha256(data).hexdigest() != row.storage_key.rsplit("/", 1)[-1].split(".")[0]:
                raise CommandError("Original hash mismatch.")
            edit = TenantImageEdit.objects.filter(original=row).first()
            recipe = edit.recipe if edit else FULL_RECIPE
            start = perf_counter()
            old = prepare_image(BytesIO(data), recipe=recipe, compact=True)
            old_time = perf_counter() - start
            shapes = [(r.width, r.height, r.extension) for r in old.renditions]
            start = perf_counter()
            new, refs = candidate(data, recipe, shapes, pyvips)
            new_time = perf_counter() - start
            old_size = sum(len(r.content) for r in old.renditions)
            new_size = sum(map(len, new.values()))
            total_old += old_time
            total_new += new_time
            bytes_old += old_size
            bytes_new += new_size
            self.stdout.write(f"image={i} pillow_ms={old_time*1000:.0f} vips_ms={new_time*1000:.0f} pillow_bytes={old_size} vips_bytes={new_size}")
            for rendition in old.renditions:
                key = (rendition.width, rendition.height, rendition.extension)
                ref = refs[key[:2]]
                with Image.open(BytesIO(rendition.content)) as a, Image.open(BytesIO(new[key])) as b:
                    if a.size != b.size or b.size != ref.size:
                        raise CommandError("Candidate changed dimensions.")
                    alpha_ok = a.convert("RGBA").getchannel("A").tobytes() == b.convert("RGBA").getchannel("A").tobytes()
                    icc_ok = b.info.get("icc_profile") == SRGB_BYTES
                    self.stdout.write(f"  {key[0]}x{key[1]} {key[2]} pillow_psnr={psnr(ref,a):.2f} vips_psnr={psnr(ref,b):.2f} alpha_equal={alpha_ok} icc_equal={icc_ok}")
        self.stdout.write(f"TOTAL pillow_ms={total_old*1000:.0f} vips_ms={total_new*1000:.0f} pillow_bytes={bytes_old} vips_bytes={bytes_new}")
        self.stdout.write("Benchmark only; no files or database rows changed. Visual review required before activation.")
