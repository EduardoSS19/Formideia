"""Fail-closed host routing: platform root app, public-only tenant sites."""
from django.conf import settings
from django.http import HttpResponseNotFound
from django.http.request import split_domain_port
from django.db.models import Q

from .models import ArtistDomain


RESERVED_LABELS = frozenset({"www", "admin", "api", "studio", "painel", "conta", "gestao", "mail", "static", "media", "assets", "auth", "app", "staging", "status", "support"})
# Legacy public endpoints and legacy-only CMS are never served on the platform root.
PLATFORM_ROOT_BLOCKED_PATHS = frozenset({"/api/portfolio/", "/api/contact/"})
LEGACY_CMS_PREFIX = "/api/cms/"
TENANT_CMS_PREFIX = "/api/cms/sites/"
PUBLIC_API_PATHS = frozenset({"/api/portfolio/", "/api/contact/", "/api/health/"})
PRIVATE_ROOTS = frozenset({"admin", "painel", "gestao", "conta", "entrar", "sair", "studio", "api"})


def is_blocked_on_platform_root(path):
    return path in PLATFORM_ROOT_BLOCKED_PATHS or (
        path.startswith(LEGACY_CMS_PREFIX) and not path.startswith(TENANT_CMS_PREFIX)
    )


def resolve_public_domain(host):
    root = settings.PLATFORM_ROOT_DOMAIN
    if host == root or host in settings.LEGACY_SITE_HOSTS:
        return None
    if root and host.endswith("." + root):
        label = host[:-(len(root) + 1)]
        if "." in label or label in RESERVED_LABELS:
            return None
        match = Q(subdomain=label)
    else:
        match = Q(custom_domain=host)
    return ArtistDomain.objects.select_related("portfolio", "portfolio__account").filter(
        match, status=ArtistDomain.Status.ACTIVE, is_verified=True,
        portfolio__account__is_active=True,
    ).first()


class TenantPublicRoutingMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        # Health checks are safe on every configured host, including disabled roots.
        if request.path == "/api/health/":
            return self.get_response(request)
        platform_enabled = getattr(settings, "PLATFORM_PUBLIC_HOST_ENABLED", False)
        platform_root = settings.PLATFORM_ROOT_DOMAIN
        host, _ = split_domain_port(request.get_host())
        host = host.rstrip(".").lower()
        if platform_root and host in (platform_root, "www." + platform_root):
            # The platform root serves the main app (Studio included) only when
            # explicitly enabled; never fall through into the legacy portfolio.
            if not platform_enabled:
                return HttpResponseNotFound("Site não encontrado.")
            request.platform_root_host = True
            if is_blocked_on_platform_root(request.path):
                return HttpResponseNotFound("Recurso indisponível neste domínio.")
            return self.get_response(request)
        if not settings.TENANT_PUBLIC_ROUTING and not platform_enabled:
            return self.get_response(request)
        if platform_enabled and platform_root:
            if host.endswith("." + platform_root):
                label = host[:-(len(platform_root) + 1)]
                if "." in label or label in RESERVED_LABELS or not settings.TENANT_PUBLIC_ROUTING:
                    return HttpResponseNotFound("Site não encontrado.")
        if not settings.TENANT_PUBLIC_ROUTING:
            return self.get_response(request)
        if host in settings.LEGACY_SITE_HOSTS:
            return self.get_response(request)
        domain = resolve_public_domain(host)
        if domain is None:
            return HttpResponseNotFound("Site não encontrado.")
        path = request.path_info
        root = path.strip("/").split("/", 1)[0].lower()
        # Only the explicitly scoped public endpoints can serve another tenant.
        # The old CMS, Django admin, authentication and platform routes must
        # never inherit the legacy tenant merely because a host is valid.
        if root in PRIVATE_ROOTS and path not in PUBLIC_API_PATHS:
            return HttpResponseNotFound("Recurso indisponível neste domínio.")
        if request.method not in ("GET", "HEAD", "OPTIONS") and path != "/api/contact/":
            return HttpResponseNotFound("Recurso indisponível neste domínio.")
        request.tenant_portfolio = domain.portfolio
        request.tenant_domain = domain
        return self.get_response(request)
