"""Keep dedicated public references independent from shared SDK credentials."""
import re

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


