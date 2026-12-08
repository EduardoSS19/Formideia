"""Keep dedicated public references independent from shared SDK credentials."""
import re
from cloudinary_storage.storage import MediaCloudinaryStorage

PREFIX = "tenant-cloud/"
CLOUD_NAME = re.compile(r"[a-z0-9_-]{1,40}\Z")
REFERENCE = re.compile(r"tenant-cloud/([a-z0-9_-]{1,40})/(f-[0-9a-f]{32})\.(jpg|png|webp)\Z")


def dedicated_url(name):
    if not name.startswith(PREFIX):
        return None
    match = REFERENCE.fullmatch(name)
    if not match:
        raise ValueError("Invalid dedicated Cloudinary reference.")
    cloud, public_id, extension = match.groups()
    return f"https://res.cloudinary.com/{cloud}/image/upload/{public_id}.{extension}"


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
