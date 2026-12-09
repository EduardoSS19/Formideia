"""Google OpenID Connect for the central workspace, independent of media accounts."""
import base64
import hashlib
import secrets
import time
from urllib.parse import urlencode,urlsplit

import requests
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token
from django.conf import settings
from django.contrib import messages
from django.contrib.auth import get_user_model,login
from django.core.cache import cache
from django.core.validators import validate_email
from django.core.exceptions import ValidationError
from django.db import connection,transaction,IntegrityError
from django.shortcuts import redirect
from django.urls import reverse
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.clickjacking import xframe_options_deny
from django.views.decorators.debug import sensitive_post_parameters,sensitive_variables
from django.views.decorators.http import require_GET,require_POST
from config.client_ip import client_ip

from .models import GoogleIdentity

SESSION="studio_google_oauth"
DEFAULT_NEXT="/painel/?workspace=sites"
TOKEN_URL="https://oauth2.googleapis.com/token"
AUTH_URL="https://accounts.google.com/o/oauth2/v2/auth"


class FlowError(Exception):
    pass


def configured(request):
    origin=settings.STUDIO_GOOGLE_ORIGIN.rstrip("/")
    try:
        parsed=urlsplit(origin)
        return bool(settings.STUDIO_GOOGLE_CLIENT_ID and settings.STUDIO_GOOGLE_CLIENT_SECRET
            and parsed.scheme in (("http","https") if settings.DEBUG else ("https",))
            and parsed.netloc and not parsed.username and not parsed.password
            and not parsed.path and not parsed.query and not parsed.fragment
            and request.get_host().lower()==parsed.netloc.lower()
            and not getattr(request,"tenant_portfolio",None))
    except ValueError:
        return False


def callback_uri():
    return settings.STUDIO_GOOGLE_ORIGIN.rstrip("/")+reverse("studio-google-callback")


def safe_next(value):
    # Only workspace and account paths; never arbitrary hosts or admin routes.
    if not isinstance(value,str) or not value.startswith("/") or value.startswith("//") or "\\" in value:
        return DEFAULT_NEXT
    parts=urlsplit(value)
    if parts.scheme or parts.netloc or parts.fragment:
        return DEFAULT_NEXT
    if parts.path not in ("/painel/","/conta/","/conta/convite/aceitar/"):
        return DEFAULT_NEXT
    return value


def limit(request,kind):
    key="studio-google:"+kind+":"+hashlib.sha256(client_ip(request).encode()).hexdigest()
    if cache.add(key,1,600):
        return True
    try:
        return cache.incr(key)<=20
    except ValueError:
        return False


@sensitive_post_parameters("password")
@require_POST
@csrf_protect
@never_cache
@xframe_options_deny
def google_start(request):
    if not configured(request) or not limit(request,"start"):
        messages.error(request,"O acesso Google está temporariamente indisponível.")
        return redirect("studio-login")
    mode=request.POST.get("mode","login")
    if mode=="connect":
        if (not request.user.is_authenticated or not request.user.is_active or request.user.is_staff
                or request.user.is_superuser or not request.user.check_password(request.POST.get("password",""))):
            messages.error(request,"Não foi possível confirmar sua conta. Confira a senha.")
            return redirect("studio-account")
        owner=request.user.pk
        target="/conta/"
    elif mode=="login" and not request.user.is_authenticated:
        owner=None
        target=safe_next(request.POST.get("next"))
    else:
        return redirect("studio-account")
    state=secrets.token_urlsafe(32)
    nonce=secrets.token_urlsafe(32)
    verifier=secrets.token_urlsafe(64)
    challenge=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    request.session[SESSION]={"state":state,"nonce":nonce,"verifier":verifier,"at":int(time.time()),"owner":owner,"next":target}
    return redirect(AUTH_URL+"?"+urlencode({
        "client_id":settings.STUDIO_GOOGLE_CLIENT_ID,"redirect_uri":callback_uri(),
        "response_type":"code","scope":"openid email profile","state":state,"nonce":nonce,
        "code_challenge":challenge,"code_challenge_method":"S256","prompt":"select_account",
    }))


@sensitive_variables("code","flow","response","data","raw")
def exchange(code,flow):
    response=requests.post(TOKEN_URL,data={
        "code":code,"client_id":settings.STUDIO_GOOGLE_CLIENT_ID,
        "client_secret":settings.STUDIO_GOOGLE_CLIENT_SECRET,"redirect_uri":callback_uri(),
        "grant_type":"authorization_code","code_verifier":flow["verifier"],
    },timeout=(5,10),allow_redirects=False)
    if response.status_code!=200:
        raise FlowError
    data=response.json()
    raw=data.get("id_token")
    if not isinstance(raw,str):
        raise FlowError
    return id_token.verify_oauth2_token(raw,GoogleRequest(),settings.STUDIO_GOOGLE_CLIENT_ID)


def identity_claims(claims,nonce):
    if not isinstance(claims,dict) or claims.get("email_verified") is not True or claims.get("nonce")!=nonce:
        raise FlowError
    subject,email=claims.get("sub"),claims.get("email")
    if not isinstance(subject,str) or not 1<=len(subject)<=255 or not isinstance(email,str) or len(email)>254:
        raise FlowError
    validate_email(email)
    return subject,email.strip().lower()


@transaction.atomic
def resolve_identity(request,flow,claims):
    subject,email=identity_claims(claims,flow["nonce"])
    User=get_user_model()
    # Same PostgreSQL email lock as invitation signup.
    if connection.vendor=="postgresql":
        email_lock=int.from_bytes(hashlib.sha256(email.encode()).digest()[:8],"big",signed=True)
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock(%s)",[email_lock])
    users=list(User.objects.select_for_update().filter(email__iexact=email)[:2])
    identity=GoogleIdentity.objects.select_for_update().filter(subject=subject).first()
    if flow["owner"] is not None:
        if not request.user.is_authenticated or request.user.pk!=flow["owner"]:
            raise FlowError
        if len(users)!=1 or users[0].pk!=flow["owner"]:
            raise FlowError
        user=users[0]
        if not user.is_active or user.is_staff or user.is_superuser:
            raise FlowError
        existing=GoogleIdentity.objects.filter(user=user).first()
        if (identity and identity.user_id!=user.pk) or (existing and existing.subject!=subject):
            raise FlowError
        GoogleIdentity.objects.get_or_create(subject=subject,defaults={"user":user})
        return user
    if request.user.is_authenticated:
        raise FlowError
    if identity:
        user=User.objects.select_for_update().get(pk=identity.user_id)
        if not user.is_active or user.is_staff or user.is_superuser:
            raise FlowError
        # A linked immutable Google subject identifies the account. Never
        # silently update the local email, especially when invites depend on it.
        if user.email.lower()!=email:
            raise FlowError
        return user
    if users:
        # A matching email is not permission to take over an existing account.
        raise FlowError
    user=User(username="google-"+secrets.token_hex(16),email=email,is_staff=False,is_superuser=False)
    user.set_unusable_password()
    user.save()
    GoogleIdentity.objects.create(subject=subject,user=user)
    return user


@require_GET
@never_cache
@xframe_options_deny
@sensitive_variables("flow","code","claims")
def google_callback(request):
    flow=request.session.pop(SESSION,None)
    destination="studio-account" if request.user.is_authenticated else "studio-login"
    try:
        if not configured(request) or not isinstance(flow,dict) or not limit(request,"callback"):
            raise FlowError
        state=request.GET.get("state","")
        code=request.GET.get("code","")
        if (not state or not secrets.compare_digest(state,flow["state"]) or not code
                or len(code)>4096 or not 0<=time.time()-flow["at"]<=600 or request.GET.get("error")):
            raise FlowError
        claims=exchange(code,flow)
        user=resolve_identity(request,flow,claims)
        if flow["owner"] is None:
            login(request,user,backend="django.contrib.auth.backends.ModelBackend")
        else:
            messages.success(request,"Conta Google vinculada.")
        response=redirect(safe_next(flow["next"]))
    except (FlowError,ValidationError,IntegrityError,ValueError,KeyError,TypeError,requests.RequestException):
        messages.error(request,"Não foi possível continuar com Google. Se você já tem uma conta, entre com sua senha e vincule o Google em Minha conta.")
        response=redirect(destination)
    except Exception:
        # Do not log OAuth responses, credentials or tokens.
        messages.error(request,"Não foi possível autenticar com Google. Tente novamente.")
        response=redirect(destination)
    response["Referrer-Policy"]="no-referrer"
    return response
