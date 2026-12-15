import os
from pathlib import Path

import dj_database_url
from config.client_ip import parse_trusted_proxy_ips
from config.platform_hosts import include_platform_hosts
from config.r2_settings import tenant_r2_storage, published_r2_config, public_media_host
from django.core.exceptions import ImproperlyConfigured


BASE_DIR = Path(__file__).resolve().parent.parent
PLATFORM_ROOT_DOMAIN = os.environ.get("PLATFORM_ROOT_DOMAIN", "").strip().lower().strip(".")
# Public platform host is opt-in; never expose the legacy CMS by host alias.
PLATFORM_PUBLIC_HOST_ENABLED = os.environ.get("PLATFORM_PUBLIC_HOST_ENABLED", "false").lower() == "true"
PLATFORM_NAME = os.environ.get("PLATFORM_NAME", "Formideia").strip() or "Formideia"
# Opt-in until domain certificates, analytics and CMS isolation are verified.
TENANT_PUBLIC_ROUTING = os.environ.get("TENANT_PUBLIC_ROUTING", "false").lower() == "true"
# Set explicitly in staging only; default production entry is unchanged.
STAGING_WORKSPACE_ENTRY_HOSTS = frozenset(host.strip().lower().rstrip(".") for host in os.environ.get("STAGING_WORKSPACE_ENTRY_HOSTS", "").split(",") if host.strip())
LEGACY_PORTFOLIO_ID = int(os.environ.get("LEGACY_PORTFOLIO_ID", "1"))
LEGACY_SITE_HOSTS = frozenset({"www.lulibecker.com.br", "lulibecker.com.br", "localhost", "127.0.0.1", *(host.strip().lower().rstrip(".") for host in os.environ.get("LEGACY_SITE_HOSTS", "").split(",") if host.strip()), os.environ.get("RAILWAY_PUBLIC_DOMAIN", "").lower().rstrip(".")}) - {""}
DEBUG = os.environ.get("DEBUG", "false").lower() == "true"
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY")
if not SECRET_KEY:
    if not DEBUG:
        raise ImproperlyConfigured(
            "DJANGO_SECRET_KEY precisa estar definida quando DEBUG estiver desativado."
        )
    SECRET_KEY = "local-development-only"
ALLOWED_HOSTS = [
    host.strip()
    for host in os.environ.get("ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
    if host.strip()
]
# Domínios públicos no Cloudflare e domínio interno/gerado do Railway.
for extra_host in (
    "www.lulibecker.com.br",
    "lulibecker.com.br",
    os.environ.get("RAILWAY_PUBLIC_DOMAIN"),
    "healthcheck.railway.app",
):
    if extra_host and extra_host not in ALLOWED_HOSTS:
        ALLOWED_HOSTS.append(extra_host)
# Tenant subdomains resolve only when PLATFORM_ROOT_DOMAIN is configured;
# the wildcard keeps unknown labels fail-closed in TenantPublicRoutingMiddleware.
ALLOWED_HOSTS = include_platform_hosts(ALLOWED_HOSTS, PLATFORM_ROOT_DOMAIN)

# Origens confiáveis para o login do /admin (CSRF), derivadas do ALLOWED_HOSTS.
# Também aceita extras pela variável CSRF_TRUSTED_ORIGINS (separadas por vírgula).
CSRF_TRUSTED_ORIGINS = []
for host in ALLOWED_HOSTS:
    if host in ("localhost", "127.0.0.1", "healthcheck.railway.app", "*"):
        continue
    origin = f"https://*{host}" if host.startswith(".") else f"https://{host}"
    if origin not in CSRF_TRUSTED_ORIGINS:
        CSRF_TRUSTED_ORIGINS.append(origin)
for origin in os.environ.get("CSRF_TRUSTED_ORIGINS", "").split(","):
    origin = origin.strip()
    if origin and origin not in CSRF_TRUSTED_ORIGINS:
        CSRF_TRUSTED_ORIGINS.append(origin)

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "cloudinary_storage",
    "cloudinary",
    "portfolio.apps.PortfolioConfig",
    "tenancy.apps.TenancyConfig",
    "studio_identity",
    "studio_workspace",
    "studio_catalog.apps.StudioCatalogConfig",
    "studio_exhibitions",
    "studio_projects",
    "studio_forms",
    "studio_contracts",
    "studio_commerce",
    "studio_agenda",
    "studio_clients",
    "studio_proposals",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "tenancy.routing.TenantPublicRoutingMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        # Prioriza os templates editoriais do projeto sobre os templates padrão
        # do Django Admin (o app portfolio vem depois de django.contrib.admin).
        "DIRS": [BASE_DIR / "portfolio" / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]
WSGI_APPLICATION = "config.wsgi.application"

DATABASES = {
    "default": dj_database_url.config(
        default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}",
        conn_max_age=600,
        ssl_require=(
            not DEBUG
            and os.environ.get("DATABASE_SSL_REQUIRE", "true").lower() == "true"
        ),
    )
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "pt-br"
TIME_ZONE = "America/Sao_Paulo"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"
STATIC_ROOT = BASE_DIR / "staticfiles"
FRONTEND_DIST = BASE_DIR / "frontend" / "dist"
STATICFILES_DIRS = [FRONTEND_DIST] if FRONTEND_DIST.is_dir() else ([BASE_DIR / "public"] if (BASE_DIR / "public").is_dir() else [])
CLOUDINARY_STORAGE = {
    "CLOUD_NAME": os.environ.get("CLOUDINARY_CLOUD_NAME"),
    "API_KEY": os.environ.get("CLOUDINARY_API_KEY"),
    "API_SECRET": os.environ.get("CLOUDINARY_API_SECRET"),
}
cloudinary_configured = all(CLOUDINARY_STORAGE.values())
# Independent key, never stored in the database or exposed to the client.
TENANT_CLOUDINARY_CREDENTIAL_KEY = os.environ.get('TENANT_CLOUDINARY_CREDENTIAL_KEY', '')
if not DEBUG and not cloudinary_configured:
    raise ImproperlyConfigured("Configure as credenciais do Cloudinary para uploads em produção.")

STORAGES = {
    "default": {
        "BACKEND": (
            "tenancy.cloudinary_account_storage.TenantCloudinaryStorage"
            if cloudinary_configured
            else "django.core.files.storage.FileSystemStorage"
        ),
    },
    "staticfiles": {
        "BACKEND": (
            "django.contrib.staticfiles.storage.StaticFilesStorage"
            if DEBUG
            else "whitenoise.storage.CompressedManifestStaticFilesStorage"
        ),
    },
}

# Opt-in private media storage; legacy Cloudinary remains unchanged.
_private_r2 = tenant_r2_storage(os.environ)
if _private_r2 is not None:
    STORAGES["tenant_private"] = _private_r2
TENANT_PUBLIC_R2 = published_r2_config(os.environ)
TENANT_PUBLIC_MEDIA_HOST = public_media_host(os.environ)
TENANT_MEDIA_UPLOADS_ENABLED = os.environ.get("TENANT_MEDIA_UPLOADS_ENABLED","false").lower() == "true"
# Temporary staging opt-in; R2 readers remain available for existing assets.
TENANT_CLOUDINARY_UPLOADS_ENABLED = os.environ.get("TENANT_CLOUDINARY_UPLOADS_ENABLED", "false").lower() == "true"
if TENANT_CLOUDINARY_UPLOADS_ENABLED and not cloudinary_configured:
    raise ImproperlyConfigured("Configure Cloudinary before enabling tenant uploads.")
# Opt in only after the publication preparation worker is configured and tested.
TENANT_WORK_PUBLICATION_ENABLED = os.environ.get("TENANT_WORK_PUBLICATION_ENABLED","false").lower() == "true"
TENANT_PUBLICATION_QUEUE_ENABLED = os.environ.get("TENANT_PUBLICATION_QUEUE_ENABLED","false").lower() == "true"
if TENANT_MEDIA_UPLOADS_ENABLED and _private_r2 is None:
    raise ImproperlyConfigured("Private R2 is required for media uploads.")
if TENANT_MEDIA_UPLOADS_ENABLED and not DEBUG and not os.environ.get("REDIS_URL"):
    raise ImproperlyConfigured("Shared Redis is required for production media upload limits.")

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
TRUSTED_CLIENT_IP_PROXIES = parse_trusted_proxy_ips(os.environ.get("TRUSTED_CLIENT_IP_PROXIES", ""))
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = (
    not DEBUG and os.environ.get("SECURE_SSL_REDIRECT", "true").lower() == "true"
)
SECURE_REDIRECT_EXEMPT = [r"^api/health/$"]
SECURE_HSTS_SECONDS = int(
    os.environ.get("SECURE_HSTS_SECONDS", "31536000" if not DEBUG else "0")
)
SECURE_HSTS_INCLUDE_SUBDOMAINS = not DEBUG
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
# Permite que o próprio site seja exibido no iframe de prévia do CMS.
# SAMEORIGIN continua bloqueando incorporação por sites externos (clickjacking).
X_FRAME_OPTIONS = "SAMEORIGIN"
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG

# Shared production cache for anti-abuse limits. Local memory remains available
# in development; configure REDIS_URL for coordinated multi-worker limits.
CONTACT_REDIS_URL = os.environ.get("REDIS_URL", "")
if CONTACT_REDIS_URL:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": CONTACT_REDIS_URL}}

RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "")
if RESEND_API_KEY:
    _default_email_backend = "config.email_backends.ResendEmailBackend"
elif DEBUG:
    _default_email_backend = "django.core.mail.backends.console.EmailBackend"
else:
    _default_email_backend = "django.core.mail.backends.smtp.EmailBackend"
EMAIL_BACKEND = os.environ.get("EMAIL_BACKEND", _default_email_backend)
EMAIL_HOST = os.environ.get("EMAIL_HOST", "")
EMAIL_PORT = int(os.environ.get("EMAIL_PORT", "587"))
EMAIL_HOST_USER = os.environ.get("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.environ.get("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = os.environ.get("EMAIL_USE_TLS", "true").lower() == "true"
EMAIL_USE_SSL = os.environ.get("EMAIL_USE_SSL", "false").lower() == "true"
DEFAULT_FROM_EMAIL = os.environ.get(
    "DEFAULT_FROM_EMAIL",
    EMAIL_HOST_USER or ("webmaster@localhost" if DEBUG else ""),
)
EMAIL_TIMEOUT = 15

# Respostas de formulários são sempre guardadas na caixa de entrada do painel.
# O encaminhamento por e-mail para destinatários verificados exige ativação explícita.
STUDIO_FORMS_EMAIL_ENABLED = os.environ.get("STUDIO_FORMS_EMAIL_ENABLED", "false").lower() == "true"
STUDIO_FORMS_SUBMISSION_LIMIT = int(os.environ.get("STUDIO_FORMS_SUBMISSION_LIMIT", "8"))
STUDIO_FORMS_SITE_LIMIT = int(os.environ.get("STUDIO_FORMS_SITE_LIMIT", "60"))
# O envio de propostas para clientes e uma integracao sensivel: desativado por padrao.
STUDIO_PROPOSALS_EMAIL_ENABLED = os.environ.get("STUDIO_PROPOSALS_EMAIL_ENABLED", "false").lower() == "true"
YOUTUBE_API_KEY = os.environ.get("YOUTUBE_API_KEY", "")

if EMAIL_USE_TLS and EMAIL_USE_SSL:
    raise ImproperlyConfigured("EMAIL_USE_TLS e EMAIL_USE_SSL não podem estar ativos juntos.")
# Canonical origin of the installation; never take reset links from request headers.
STUDIO_PASSWORD_RESET_ORIGIN = os.environ.get("STUDIO_PASSWORD_RESET_ORIGIN", "http://localhost:8000" if DEBUG else "https://www.lulibecker.com.br").strip()

# Upload stage durations, without filenames, account IDs or credentials.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"media_timing": {"class": "logging.StreamHandler"}},
    "loggers": {"tenancy.image_bundles": {
        "handlers": ["media_timing"], "level": "INFO", "propagate": False,
    }},
}

# Enable independently after the live private-bucket probe and visual checks.
TENANT_R2_VERIFIED_PUT = os.environ.get("TENANT_R2_VERIFIED_PUT", "false").lower() == "true"
TENANT_MEDIA_COMPACT_VARIANTS = os.environ.get("TENANT_MEDIA_COMPACT_VARIANTS", "false").lower() == "true"

# Independent staging-only performance experiments until measured and approved.
TENANT_MEDIA_FAST_LOSSLESS = os.environ.get("TENANT_MEDIA_FAST_LOSSLESS", "false").lower() == "true"
TENANT_R2_PARALLEL_PUT = os.environ.get("TENANT_R2_PARALLEL_PUT", "false").lower() == "true"

# No HTTP route or automatic worker until staging topology and UX are ready.
TENANT_MEDIA_QUEUE_ENABLED = os.environ.get("TENANT_MEDIA_QUEUE_ENABLED", "false").lower() == "true"

# Google sign-in is disabled until a central HTTPS callback is configured.
STUDIO_GOOGLE_CLIENT_ID = os.environ.get("STUDIO_GOOGLE_CLIENT_ID", "")
STUDIO_GOOGLE_CLIENT_SECRET = os.environ.get("STUDIO_GOOGLE_CLIENT_SECRET", "")
STUDIO_GOOGLE_ORIGIN = os.environ.get("STUDIO_GOOGLE_ORIGIN", "")
