"""Isolated provider client; no global SDK configuration changes or secrets in URLs."""
import json
import re
from uuid import uuid4
from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.views.decorators.debug import sensitive_variables
import requests

from .cloudinary_usage import metric
from .cloudinary_account_storage import CLOUD_NAME, dedicated_url
from .models import TenantCloudinaryConnection


class CloudinaryConnectionError(Exception):
    """Sanitized provider failure; never include response body or credentials."""


def cipher():
    try:
        return Fernet(settings.TENANT_CLOUDINARY_CREDENTIAL_KEY.encode("ascii"))
    except (ValueError, UnicodeError, AttributeError, TypeError):
        raise CloudinaryConnectionError("Credential encryption unavailable.") from None


def credentials_ready():
    try:
        cipher()
        return True
    except CloudinaryConnectionError:
        return False


@sensitive_variables("api_key","api_secret")
def seal(account_id, cloud, api_key, api_secret):
    if not CLOUD_NAME.fullmatch(cloud) or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}",api_key) or not re.fullmatch(r"[A-Za-z0-9_-]{1,256}",api_secret):
        raise CloudinaryConnectionError("Invalid credential format.")
    return cipher().encrypt(json.dumps([account_id,cloud,api_key,api_secret]).encode("utf-8"))


@sensitive_variables("value","decoded")
def unseal(connection):
    try:
        decoded = json.loads(cipher().decrypt(bytes(connection.encrypted_credentials)))
        if len(decoded) != 4 or decoded[:2] != [connection.account_id,connection.cloud_name]:
            raise ValueError
        return decoded[2],decoded[3]
    except (InvalidToken,ValueError,TypeError,UnicodeError):
        raise CloudinaryConnectionError("Credential decryption failed.") from None


@sensitive_variables("credentials","response","result","kwargs")
def provider_request(method,cloud,credentials,path,**kwargs):
    if not CLOUD_NAME.fullmatch(cloud) or path not in ("usage","image/upload"):
        raise CloudinaryConnectionError("Invalid provider destination.")
    try:
        response = requests.request(method, f"https://api.cloudinary.com/v1_1/{cloud}/{path}",
            auth=credentials, timeout=(5,60 if method=="POST" else 10), allow_redirects=False, **kwargs)
        if response.status_code < 200 or response.status_code >= 300:
            raise CloudinaryConnectionError("Provider rejected request.")
        result=response.json()
        if not isinstance(result,dict) or "error" in result:
            raise CloudinaryConnectionError("Invalid provider response.")
        return result
    except (requests.RequestException,ValueError):
        raise CloudinaryConnectionError("Provider request failed.") from None


@sensitive_variables("credentials","report")
def query_usage(cloud,credentials):
    report=provider_request("GET",cloud,credentials,"usage")
    snapshot={name:metric(report,name) for name in ("storage","credits","bandwidth","transformations")}
    if all(value["used"] is None for value in snapshot.values()):
        raise CloudinaryConnectionError("No usage metrics returned.")
    return snapshot


@sensitive_variables("credentials","connection","result")
def store_for_account(account_id,file,extension):
    connection=TenantCloudinaryConnection.objects.filter(account_id=account_id).first()
    if connection is None:
        return None  # Only an unconfigured account may use shared storage.
    credentials=unseal(connection)
    public_id="f-"+uuid4().hex
    cloud=connection.cloud_name
    result=provider_request("POST",cloud,credentials,"image/upload",
        files={"file":(f"{public_id}.{extension}",file)},
        data={"public_id":public_id,"overwrite":"false","type":"upload"})
    name=f"tenant-cloud/{cloud}/{public_id}.{extension}"
    # Unique, immutable ID; reject account/format mismatch rather than storing a URL
    # controlled by a remote response. Existing assets never change destination.
    if (result.get("public_id")!=public_id or result.get("resource_type")!="image" or
            result.get("type")!="upload" or result.get("format") not in ({"jpg","jpeg"} if extension=="jpg" else {extension}) or
            not dedicated_url(name) or len(name)>100):
        raise CloudinaryConnectionError("Unexpected upload response.")
    return name
