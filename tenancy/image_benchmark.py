"""In-memory fixtures and measurements used by the read-only image benchmark."""
import random
from hashlib import sha256
from io import BytesIO
from time import perf_counter, process_time

from PIL import Image, ImageDraw

from tenancy import image_pipeline
from tenancy.image_pipeline import FULL_RECIPE, prepare_image


def align_benchmark_icc(profile):
    # LittleCMS embeds profile creation time. Use the parent's bytes in each
    # benchmark subprocess so the ICC equality check holds across spawn times.
    image_pipeline.SRGB_BYTES = profile


def synthetic_images():
    """Fixed mixed corpus with flat color, alpha, noise and an edited crop."""
    randomizer = random.Random(20261207)
    fixtures = []
    for label, mode in (("illustration", "RGB"), ("alpha", "RGBA")):
        size = (2400, 1600)
        canvas = Image.new(mode, size, "white")
        draw = ImageDraw.Draw(canvas)
        for index in range(1500):
            x, y = randomizer.randrange(size[0] - 100), randomizer.randrange(size[1] - 100)
            color = tuple(randomizer.randrange(256) for _ in range(3))
            if mode == "RGBA":
                color += (48 + index % 208,)
            draw.rectangle((x, y, x + 80, y + 80), fill=color)
        buffer = BytesIO()
        canvas.save(buffer, format="PNG")
        recipe = FULL_RECIPE if mode == "RGB" else {**FULL_RECIPE, "w": 8500, "rotation": 90, "flipX": True}
        fixtures.append((label, buffer.getvalue(), recipe))

    low = Image.frombytes("RGB", (600, 400), randomizer.randbytes(600 * 400 * 3))
    photo = low.resize((3000, 2000), Image.Resampling.BICUBIC)
    buffer = BytesIO()
    exif = Image.Exif()
    exif[274] = 6
    photo.save(buffer, format="JPEG", quality=90, exif=exif)
    fixtures.append(("photo", buffer.getvalue(), FULL_RECIPE))
    return fixtures


def measure_image(task):
    """Function at module scope so spawn workers need no Django app registry."""
    label, data, recipe, fast = task
    timings = {}
    wall, cpu = perf_counter(), process_time()
    bundle = prepare_image(BytesIO(data), recipe=recipe, compact=True, fast_lossless=fast, timings=timings)
    wall, cpu = perf_counter() - wall, process_time() - cpu
    if bundle.original != data:
        raise ValueError("Original bytes changed.")
    signatures = []
    for item in bundle.renditions:
        with Image.open(BytesIO(item.content)) as pixels:
            signatures.append((
                pixels.size, pixels.format, (item.width, item.height, item.extension),
                sha256(pixels.convert("RGBA").tobytes()).hexdigest(),
                sha256(pixels.info.get("icc_profile", b"")).hexdigest(),
                bool(pixels.getexif()), bool(pixels.info.get("xmp")),
            ))
    return {
        "image": label, "wall": wall, "cpu": cpu, "phases": timings,
        "bytes": sum(item.size_bytes for item in bundle.renditions),
        "signature": (bundle.width, bundle.height, bundle.source_format, tuple(signatures)),
    }
