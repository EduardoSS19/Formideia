"""Shared Cloudinary storage with immutable dedicated delivery references."""
from cloudinary_storage.storage import MediaCloudinaryStorage
from .cloudinary_references import PREFIX, dedicated_url


class TenantCloudinaryStorage(MediaCloudinaryStorage):
    def url(self, name, *args, **kwargs):
        return dedicated_url(name) or super().url(name, *args, **kwargs)

    def delete(self, name):
        # Legacy deletion paths must never send dedicated IDs to the shared cloud.
        if name.startswith(PREFIX):
            return
        return super().delete(name)

    def _save(self, name, content):
        if name.startswith(PREFIX):
            raise ValueError("Dedicated media requires explicit account credentials.")
        return super()._save(name,content)

    def _open(self, name, mode="rb"):
        if name.startswith(PREFIX):
            raise ValueError("Dedicated media requires explicit account credentials.")
        return super()._open(name,mode)

    def exists(self, name):
        if name.startswith(PREFIX):
            return False
        return super().exists(name)

    def size(self, name):
        if name.startswith(PREFIX):
            raise ValueError("Dedicated media requires explicit account credentials.")
        return super().size(name)
