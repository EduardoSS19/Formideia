"""Storage primitives for new tenants. No HTTP upload/download routes yet.

A private storage backend must be explicitly configured before integration.
Do not use the legacy public Cloudinary storage for unpublished assets.
"""
import re
from io import BytesIO
from uuid import uuid4

from django.core.exceptions import PermissionDenied, ValidationError
from django.core.files.base import ContentFile
from django.core.files.storage import storages
from PIL import Image, UnidentifiedImageError

from portfolio.tenant_content import PortfolioContent

MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 20_000_000
MAX_ENCODED_BYTES = 15 * 1024 * 1024
IMAGE_FORMATS = frozenset({"JPEG", "PNG", "WEBP"})
ASSET_NAME = re.compile(r"[0-9a-f]{32}\.(?:jpg|png)")


def _site_prefix(site_id):
    if type(site_id) is not int or site_id <= 0:
        raise ValueError("An explicit positive site ID is required.")
    return f"sites/{site_id}/images/"


def _normalize_image(upload):
    """Decode actual image bytes; discard embedded metadata and client names."""
    data = upload.read(MAX_IMAGE_BYTES + 1)
    if not data or len(data) > MAX_IMAGE_BYTES:
        raise ValidationError("Imagem vazia ou muito grande.")
    try:
        with Image.open(BytesIO(data)) as source:
            if source.format not in IMAGE_FORMATS or source.width * source.height > MAX_IMAGE_PIXELS or getattr(source, "n_frames", 1) != 1:
                raise ValidationError("Formato, dimensões ou animação não permitidos.")
            source.load()
            alpha = "A" in source.getbands() or "transparency" in source.info
            normalized = source.convert("RGBA" if alpha else "RGB")
            normalized.info.clear()
            output = BytesIO()
            normalized.save(output, format="PNG" if alpha else "JPEG", **({} if alpha else {"quality": 88}))
            if output.tell() > MAX_ENCODED_BYTES:
                raise ValidationError("Imagem processada muito grande.")
            return output.getvalue(), "png" if alpha else "jpg"
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise ValidationError("Arquivo de imagem inválido.") from exc


class TenantMediaStorage:
    """Storage boundary: membership rechecked at every operation.

    A caller must additionally validate asset registry ownership before exposing
    reads in HTTP. No deletion or public URL method is provided in this phase.
    The storage argument supports isolated tests; application code must use a
    dedicated private backend, never the default public media storage.
    """
    def __init__(self, user, site_id, *, storage=None):
        self.user = user
        self.site_id = site_id
        self.prefix = _site_prefix(site_id)
        self._storage = storage

    @property
    def storage(self):
        if self._storage is None:
            return storages["tenant_private"]
        return self._storage

    def _authorize(self, *, write=False):
        return PortfolioContent.for_member(self.user, self.site_id, write=write)

    def _check_key(self, key):
        if not isinstance(key, str) or not key.startswith(self.prefix) or not ASSET_NAME.fullmatch(key[len(self.prefix):]):
            raise PermissionDenied("Invalid site asset key.")
        return key

    def save_image(self, upload):
        self._authorize(write=True)
        data, extension = _normalize_image(upload)
        name = self.prefix + uuid4().hex + "." + extension
        stored = self.storage.save(name, ContentFile(data))
        # Backend must preserve the site namespace. Do not silently accept a
        # returned key from another tenant or a different storage location.
        return self._check_key(stored)

    def open_image(self, key):
        self._authorize()
        return self.storage.open(self._check_key(key), "rb")
