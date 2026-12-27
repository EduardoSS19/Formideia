"""Membership-scoped registry for the explicit site workspace selector."""
from django.http import JsonResponse
from django.conf import settings
from django.http.request import split_domain_port
from portfolio.tenant_content import legacy_cms_allowed, legacy_profile
from config.platform_hosts import is_platform_root_host
from .routing import resolve_public_domain
from django.views.decorators.http import require_GET
from django.views.decorators.cache import never_cache

from .models import ArtistMembership
from .image_upload_queue import queue_enabled


@never_cache
@require_GET
def site_registry(request):
    if not request.user.is_authenticated or not request.user.is_active:
        return JsonResponse({"error": "authentication_required"}, status=401)
    memberships = ArtistMembership.objects.filter(
        user=request.user, is_active=True, account__is_active=True
    ).select_related("account").prefetch_related("account__portfolios__domains")
    sites = []
    legacy = legacy_profile()
    host, _ = split_domain_port(request.get_host())
    host = host.rstrip('.').lower()
    platform_root = is_platform_root_host(host, settings.PLATFORM_ROOT_DOMAIN)
    legacy_host = not platform_root and (not settings.TENANT_PUBLIC_ROUTING or host in settings.LEGACY_SITE_HOSTS)
    for membership in memberships:
        for portfolio in membership.account.portfolios.all():
            domains = list(portfolio.domains.all())
            public_url = "/" if legacy_host and host not in settings.STAGING_WORKSPACE_ENTRY_HOSTS and legacy and portfolio.pk == legacy.pk else ""
            public_hostname = host if public_url and host in settings.LEGACY_SITE_HOSTS else ""
            if not public_url and settings.TENANT_PUBLIC_ROUTING:
                for domain in domains:
                    hostname = domain.hostname
                    if hostname and domain.is_verified and domain.status == "active":
                        resolved = resolve_public_domain(hostname)
                        if resolved and resolved.portfolio_id == portfolio.pk:
                            public_url = "https://" + hostname + "/"
                            public_hostname = hostname
                            break
            sites.append({
                "id": portfolio.pk,
                "name": portfolio.name,
                "account": membership.account.name,
                "role": membership.role,
                **({"queuedMediaUploads": True} if queue_enabled() and membership.role in ("owner", "editor", "admin") else {}),
                "publicUrl": public_url,
                "publicHostname": public_hostname,
                "domains": [
                    {"hostname": domain.hostname, "status": domain.status}
                    for domain in domains
                ],
            })
    return JsonResponse({"sites": sites, "switchingEnabled": True, "workspaceUserId": request.user.pk, "canUseLegacy": not platform_root and legacy_cms_allowed(request.user)})
