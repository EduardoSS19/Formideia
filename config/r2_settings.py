"""Explicit opt-in configuration for a dedicated private R2 bucket."""
import re

from django.core.exceptions import ImproperlyConfigured


def public_media_host(environ):
    """A blank host keeps public portfolio responses on the legacy path."""
    host = environ.get("TENANT_PUBLIC_MEDIA_HOST", "").strip().lower()
    if not host:
        return ""
    label = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
    if len(host) > 253 or not re.fullmatch(rf"(?:{label}\.)+{label}", host) or not host.rsplit(".", 1)[1][0].isalpha():
        raise ImproperlyConfigured("TENANT_PUBLIC_MEDIA_HOST must be a DNS hostname.")
    return host


def tenant_r2_storage(environ):
    flag = environ.get("TENANT_R2_ENABLED", "false").strip().lower()
    if flag not in {"true", "false"}:
        raise ImproperlyConfigured("TENANT_R2_ENABLED must be true or false.")
    if flag == "false":
        return None

    names = (
        "TENANT_R2_ACCOUNT_ID", "TENANT_R2_BUCKET",
        "TENANT_R2_ACCESS_KEY_ID", "TENANT_R2_SECRET_ACCESS_KEY",
    )
    values = {name: environ.get(name, "").strip() for name in names}
    missing = [name for name, value in values.items() if not value]
    if missing:
        raise ImproperlyConfigured("Missing private R2 configuration: " + ", ".join(missing))
    account = values["TENANT_R2_ACCOUNT_ID"]
    bucket = values["TENANT_R2_BUCKET"]
    if not re.fullmatch(r"[a-f0-9]{32}", account):
        raise ImproperlyConfigured("Invalid TENANT_R2_ACCOUNT_ID.")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,61}[a-z0-9]", bucket):
        raise ImproperlyConfigured("Invalid TENANT_R2_BUCKET.")

    return {
        "BACKEND": "tenancy.r2_storage.PrivateR2Storage",
        "OPTIONS": {
            "bucket_name": bucket,
            "endpoint_url": f"https://{account}.r2.cloudflarestorage.com",
            "region_name": "auto",
            "addressing_style": "path",
            "signature_version": "s3v4",
            "access_key": values["TENANT_R2_ACCESS_KEY_ID"],
            "secret_key": values["TENANT_R2_SECRET_ACCESS_KEY"],
            "default_acl": None,
            "file_overwrite": False,
            "querystring_auth": True,
            "custom_domain": None,
            "location": "",
            "object_parameters": {"CacheControl": "private, no-store"},
        },
    }



def published_r2_config(environ):
    flag = environ.get("TENANT_PUBLIC_R2_ENABLED", "false").strip().lower()
    if flag not in {"true","false"}:
        raise ImproperlyConfigured("Invalid TENANT_PUBLIC_R2_ENABLED.")
    if flag == "false":
        return None
    private = tenant_r2_storage(environ)
    if private is None:
        raise ImproperlyConfigured("Private R2 must be configured first.")
    opts = private["OPTIONS"]
    bucket = environ.get("TENANT_PUBLIC_R2_BUCKET","").strip()
    key = environ.get("TENANT_PUBLIC_R2_ACCESS_KEY_ID","").strip()
    secret = environ.get("TENANT_PUBLIC_R2_SECRET_ACCESS_KEY","").strip()
    if (not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,61}[a-z0-9]",bucket)
            or bucket == opts["bucket_name"] or not key or not secret
            or key == opts["access_key"] or secret == opts["secret_key"]):
        raise ImproperlyConfigured("Use distinct published bucket and scoped credentials.")
    return {"bucket":bucket,"key":key,"secret":secret,"endpoint":opts["endpoint_url"]}
