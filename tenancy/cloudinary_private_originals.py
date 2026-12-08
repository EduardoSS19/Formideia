"""Provider primitives for authenticated originals; deliberately not public delivery.

Callers must authorize membership and resolve the reference from a tenant-scoped
database record before requesting a download. Never persist or log signed URLs.
"""
import re
import time
from uuid import uuid4

from cloudinary.utils import private_download_url
from django.views.decorators.debug import sensitive_variables

from .cloudinary_accounts import CloudinaryConnectionError, provider_request, unseal
from .cloudinary_references import CLOUD_NAME
from .models import TenantCloudinaryConnection

EXTENSIONS = {"jpg", "png", "webp"}
REFERENCE = re.compile(
    r"tenant-original/([1-9][0-9]*)/([a-z0-9_-]{1,40})/(o-[0-9a-f]{32})\.(jpg|jpeg|png|webp)\Z"
)
DOWNLOAD_TTL_SECONDS = 120


def _connection(account_id):
    connection = TenantCloudinaryConnection.objects.filter(account_id=account_id).first()
    if connection is None or not CLOUD_NAME.fullmatch(connection.cloud_name):
        raise CloudinaryConnectionError("Dedicated storage required for private originals.")
    return connection


@sensitive_variables("credentials", "connection", "result", "file")
def store_private_original(account_id, file, extension):
    """Store original bytes in the customer's cloud, with no shared/public fallback."""
    if extension not in EXTENSIONS:
        raise CloudinaryConnectionError("Unsupported original format.")
    connection = _connection(account_id)
    credentials = unseal(connection)
    public_id = "o-" + uuid4().hex
    file.seek(0)
    result = provider_request(
        "POST", connection.cloud_name, credentials, "image/upload",
        files={"file": (f"{public_id}.{extension}", file)},
        data={"public_id": public_id, "overwrite": "false", "type": "authenticated"},
    )
    actual_format = result.get("format")
    expected = {"jpg", "jpeg"} if extension == "jpg" else {extension}
    if (
        result.get("public_id") != public_id
        or result.get("resource_type") != "image"
        or result.get("type") != "authenticated"
        or not isinstance(actual_format, str)
        or actual_format not in expected
    ):
        raise CloudinaryConnectionError("Unexpected private upload response.")
    return f"tenant-original/{account_id}/{connection.cloud_name}/{public_id}.{actual_format}"


@sensitive_variables("credentials", "connection", "api_key", "api_secret")
def original_download_url(account_id, reference):
    """Mint a short-lived bearer URL only for an already-authorized record.

    The account ID is provided by the caller's authorized site scope, never
    from the request body. Cloud changes fail closed instead of rerouting.
    """
    match = REFERENCE.fullmatch(reference) if isinstance(reference, str) else None
    if not match or match.group(1) != str(account_id):
        raise CloudinaryConnectionError("Invalid private original reference.")
    _, cloud, public_id, extension = match.groups()
    connection = _connection(account_id)
    if connection.cloud_name != cloud:
        raise CloudinaryConnectionError("Original belongs to a different storage environment.")
    api_key, api_secret = unseal(connection)
    return private_download_url(
        public_id, extension, resource_type="image", type="authenticated",
        cloud_name=cloud, api_key=api_key, api_secret=api_secret,
        expires_at=int(time.time()) + DOWNLOAD_TTL_SECONDS,
        attachment=True,
    )
