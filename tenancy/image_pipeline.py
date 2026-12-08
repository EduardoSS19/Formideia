"""Deterministic rendition generation; no storage writes or public URLs.

Original bytes are returned untouched. Public renditions strip identifying metadata
and are generated once from the decoded source, never from another rendition.
This is not wired to live uploads yet; quota accounting must reserve the entire
bundle before writing it to R2.
"""
from contextlib import contextmanager
from dataclasses import dataclass
from hashlib import sha256
from io import BytesIO
from time import perf_counter, process_time

from django.core.exceptions import ValidationError
from PIL import Image, ImageCms, ImageOps, UnidentifiedImageError

MAX_SOURCE_BYTES = 10 * 1024 * 1024
MAX_SOURCE_PIXELS = 20_000_000
MAX_RENDITION_BYTES = 15 * 1024 * 1024
MAX_BUNDLE_BYTES = 64 * 1024 * 1024
WIDTHS = (320, 640, 1280, 1920, 2560)
SOURCE_FORMATS = {"JPEG", "PNG", "WEBP"}
PIPELINE_VERSION = "v1"
SRGB_PROFILE = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB"))
SRGB_BYTES = SRGB_PROFILE.tobytes()


@dataclass(frozen=True)
class Rendition:
    width: int
    height: int
    extension: str
    content: bytes

    @property
    def size_bytes(self):
        return len(self.content)

    @property
    def sha256(self):
        return sha256(self.content).hexdigest()


@dataclass(frozen=True)
class ImageBundle:
    original: bytes
    source_format: str
    width: int
    height: int
    renditions: tuple[Rendition, ...]

    @property
    def original_sha256(self):
        return sha256(self.original).hexdigest()

    @property
    def total_bytes(self):
        return len(self.original) + sum(item.size_bytes for item in self.renditions)


def _display_pixels(source):
    """Honor EXIF orientation, transform tagged colors to sRGB, retain alpha."""
    oriented = ImageOps.exif_transpose(source)
    if oriented.mode not in {"1", "L", "LA", "P", "RGB", "RGBA", "CMYK"}:
        raise ValidationError("Modo de cor ainda não suportado para publicação.")
    alpha = None
    if "A" in oriented.getbands() or "transparency" in oriented.info:
        alpha = oriented.convert("RGBA").getchannel("A")
    icc = oriented.info.get("icc_profile")
    if icc:
        # Keep the original color space as input when the source is CMYK or gray.
        if oriented.mode == "CMYK":
            colors = oriented
        elif oriented.mode in {"L", "LA", "1"}:
            colors = oriented.convert("L")
        else:
            colors = oriented.convert("RGB")
        try:
            profile = ImageCms.ImageCmsProfile(BytesIO(icc))
            pixels = ImageCms.profileToProfile(
                colors, profile, SRGB_PROFILE, outputMode="RGB"
            )
        except (ImageCms.PyCMSError, OSError, ValueError, TypeError) as exc:
            raise ValidationError("Perfil de cor inválido ou incompatível.") from exc
    else:
        if oriented.mode == "CMYK":
            raise ValidationError("Imagens CMYK precisam de um perfil ICC.")
        pixels = oriented.convert("RGB")
    if alpha is not None:
        pixels.putalpha(alpha)
    # Do not carry GPS, camera identifiers, comments or source metadata into
    # publicly delivered images. Include only the generated sRGB profile.
    pixels.info.clear()
    return pixels


def _encode(pixels, extension, **options):
    output = BytesIO()
    pixels.save(output, format={"webp": "WEBP", "jpg": "JPEG", "png": "PNG"}[extension],
                icc_profile=SRGB_BYTES, **options)
    if output.tell() > MAX_RENDITION_BYTES:
        raise ValidationError("Uma versão processada excede o limite de tamanho.")
    return Rendition(pixels.width, pixels.height, extension, output.getvalue())


# Crop coordinates are integer basis points of the EXIF-oriented, rotated
# and flipped source. A recipe never changes the original bytes.
FULL_RECIPE = {"x": 0, "y": 0, "w": 10000, "h": 10000,
               "rotation": 0, "flipX": False, "flipY": False}


def validate_recipe(recipe):
    if not isinstance(recipe, dict) or set(recipe) != set(FULL_RECIPE):
        raise ValidationError("Ajustes de imagem inválidos.", code="invalid_recipe")
    if any(type(recipe[k]) is not int for k in ("x", "y", "w", "h", "rotation")):
        raise ValidationError("Ajustes de imagem inválidos.", code="invalid_recipe")
    if any(type(recipe[k]) is not bool for k in ("flipX", "flipY")):
        raise ValidationError("Ajustes de imagem inválidos.", code="invalid_recipe")
    x, y, w, h = (recipe[k] for k in ("x", "y", "w", "h"))
    if (x < 0 or y < 0 or w < 100 or h < 100 or x+w > 10000 or y+h > 10000
            or recipe["rotation"] not in (0, 90, 180, 270)):
        raise ValidationError("Recorte fora da imagem.", code="invalid_recipe")
    return dict(recipe)


def apply_recipe(pixels, recipe):
    recipe = validate_recipe(recipe)
    if recipe["rotation"]:
        pixels = pixels.rotate(-recipe["rotation"], expand=True)
    if recipe["flipX"]:
        pixels = ImageOps.mirror(pixels)
    if recipe["flipY"]:
        pixels = ImageOps.flip(pixels)
    width, height = pixels.size
    left = min(width-1, recipe["x"]*width//10000)
    top = min(height-1, recipe["y"]*height//10000)
    right = max(left+1, ((recipe["x"]+recipe["w"])*width+9999)//10000)
    bottom = max(top+1, ((recipe["y"]+recipe["h"])*height+9999)//10000)
    return pixels.crop((left, top, min(width,right), min(height,bottom)))


@contextmanager
def _phase(timings, name):
    if timings is None:
        yield
        return
    wall, cpu = perf_counter(), process_time()
    try:
        yield
    finally:
        previous_wall, previous_cpu = timings.get(name, (0.0, 0.0))
        timings[name] = (previous_wall + perf_counter() - wall, previous_cpu + process_time() - cpu)


def _decode_image(upload, *, timings=None):
    with _phase(timings, "read_memory"):
        original = upload.read(MAX_SOURCE_BYTES + 1)
    if not original or len(original) > MAX_SOURCE_BYTES:
        raise ValidationError("Imagem vazia ou muito grande.")
    try:
        with _phase(timings, "decode"):
            source = Image.open(BytesIO(original))
        with source:
            with _phase(timings, "decode"):
                fmt = source.format
                if (fmt not in SOURCE_FORMATS or source.width * source.height > MAX_SOURCE_PIXELS
                        or getattr(source, "n_frames", 1) != 1):
                    raise ValidationError("Formato, dimensões ou animação não permitidos.")
                source.load()
            with _phase(timings, "orient_color"):
                pixels = _display_pixels(source)
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise ValidationError("Arquivo de imagem inválido.") from exc

    return original, fmt, pixels


def prepare_editor_preview(upload):
    """Bounded, metadata-free private preview, generated without storing a rendition."""
    _, _, pixels = _decode_image(upload)
    pixels.thumbnail((1280, 1280), Image.Resampling.LANCZOS)
    return _encode(pixels, "webp", quality=85, method=4).content


def prepare_image(upload, *, recipe=None, compact=False, fast_lossless=False, timings=None, rendition_stage="all"):
    """Accept bounded still images, preserve original bytes and generate variants.

    PNG/transparent images use lossless codecs to protect illustration edges.
    Photographic JPEG/WebP input uses high-quality WebP and a JPEG fallback
    without chroma subsampling. All widths are bounded by the source width.
    """
    if rendition_stage not in {"all", "initial", "detail"} or (rendition_stage != "all" and not compact):
        raise ValueError("Experimental stages require compact mode.")
    original, fmt, pixels = _decode_image(upload, timings=timings)

    if recipe is not None:
        recipe = validate_recipe(recipe)
        if recipe != FULL_RECIPE:
            with _phase(timings, "edit"):
                pixels = apply_recipe(pixels, recipe)
    lossless = fmt == "PNG" or pixels.mode == "RGBA"
    renditions = []
    total = len(original)
    # Bound both dimensions (portrait photographs also need a max edge).
    max_edge = max(pixels.size)
    # The public renderer currently selects the closest compatible rendition
    # at or below 1400px. Preserve that exact rendition; modern variants keep
    # the maximum edge and existing quality/colour/alpha policy.
    fallback_edge = max_edge if max_edge <= 1400 else 1280
    modern_edges = {min(edge, max_edge) for edge in (320, 1280, 2560)}
    # Candidate only: preserve the exact existing fallback and a thumbnail;
    # larger modern variants are generated separately when requested.
    include_fallback = rendition_stage != "detail"
    thumbnail_edge = min(320, max_edge)
    if rendition_stage == "initial":
        modern_edges = {thumbnail_edge}
    elif rendition_stage == "detail":
        modern_edges -= {thumbnail_edge}
    edges = sorted(modern_edges | ({fallback_edge} if include_fallback else set())) if compact else sorted({min(edge, max_edge) for edge in WIDTHS})
    try:
        for edge in edges:
            scale = edge / max_edge
            size = (max(1, round(pixels.width * scale)), max(1, round(pixels.height * scale)))
            with _phase(timings, "resize"):
                resized = pixels if size == pixels.size else pixels.resize(size, Image.Resampling.LANCZOS)
            outputs = []
            quality = 92 if edge >= 1920 or edge == max_edge else 88
            if not compact or edge in modern_edges:
                with _phase(timings, "encode_webp"):
                    outputs.append(_encode(resized, "webp", lossless=True, method=2 if fast_lossless else 4) if lossless
                                   else _encode(resized, "webp", quality=quality, method=4))
            if not compact or (include_fallback and edge == fallback_edge):
                with _phase(timings, "encode_png" if lossless else "encode_jpeg"):
                    outputs.append(_encode(resized, "png", compress_level=3 if fast_lossless else 6) if lossless
                                   else _encode(resized, "jpg", quality=quality, subsampling=0, optimize=True))
            for item in outputs:
                total += item.size_bytes
                if total > MAX_BUNDLE_BYTES:
                    raise ValidationError("O conjunto de versões excede o limite de tamanho.")
                renditions.append(item)
    except (OSError, ValueError) as exc:
        raise ValidationError("Não foi possível gerar as versões da imagem.") from exc
    return ImageBundle(original, fmt, pixels.width, pixels.height, tuple(renditions))
