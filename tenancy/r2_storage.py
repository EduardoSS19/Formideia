"""Private R2 backend. Access must go through the tenant authorization boundary."""
import re
from base64 import b64encode
from hashlib import md5, sha256
from functools import cached_property

import boto3
from botocore.config import Config
from django.core.exceptions import PermissionDenied, ValidationError
from storages.backends.s3 import S3Storage

# Only server-generated, content-addressed keys may use the optimized write.
BUNDLE_KEY = re.compile(r"sites/[1-9][0-9]*/bundles/[a-f0-9]{32}/(?:original/|renditions/v1/[1-9][0-9]{0,3}x[1-9][0-9]{0,3}-)([a-f0-9]{64})\.(jpg|png|webp)")
MEDIA_TYPES = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp"}


def verified_put(client, bucket, key, data, content_type):
    """One conditional, checksum-validated PUT; fail closed on ambiguous results."""
    digest = md5(data, usedforsecurity=False)
    response = client.put_object(
        Bucket=bucket, Key=key, Body=data, ContentLength=len(data),
        ContentMD5=b64encode(digest.digest()).decode("ascii"),
        ContentType=content_type, CacheControl="private, no-store",
        IfNoneMatch="*",
    )
    if (response.get("ResponseMetadata", {}).get("HTTPStatusCode") != 200
            or response.get("ETag", "").strip('"') != digest.hexdigest()):
        raise ValidationError("O R2 não confirmou a integridade do objeto.")
    return key


class PrivateR2Storage(S3Storage):
    def url(self, name, *args, **kwargs):
        # No bearer URLs for unpublished customer assets. A future authenticated
        # delivery endpoint must validate membership and registry state first.
        raise PermissionDenied("Private asset URLs are not exposed.")

    @cached_property
    def verified_client(self):
        # Separate explicit client for small single-PUT bundles. Avoid automatic
        # optional SDK checksum trailers that are not supported by every S3 API.
        return boto3.client("s3", endpoint_url=self.endpoint_url,
            region_name=self.region_name, aws_access_key_id=self.access_key,
            aws_secret_access_key=self.secret_key,
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"},
                connect_timeout=5, read_timeout=30, retries={"total_max_attempts": 1},
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required"))

    def put_verified_bundle_object(self, key, data):
        match = BUNDLE_KEY.fullmatch(key)
        if (not match or self.location or not 0 < len(data) <= 15 * 1024 * 1024
                or sha256(data).hexdigest() != match[1]):
            raise ValidationError("Objeto privado inválido.")
        return verified_put(self.verified_client, self.bucket_name, key, data, MEDIA_TYPES[match[2]])
