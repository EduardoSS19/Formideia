"""Explicit staging entry and member-only published-content inspection."""
from django.conf import settings
from django.http.request import split_domain_port
from django.shortcuts import redirect
from django.views.decorators.http import require_GET
from portfolio.views import frontend, portfolio_data
from tenancy.private_api import member_site


@require_GET
def workspace_entry(request):
    host, _ = split_domain_port(request.get_host())
    # Only configured internal staging hosts. Query-bearing previews keep
    # their existing authorization and rendering paths.
    if not request.GET and host.rstrip(".").lower() in settings.STAGING_WORKSPACE_ENTRY_HOSTS:
        response = redirect("/painel/?workspace=sites")
        response["Cache-Control"] = "private, no-store"
        return response
    return frontend(request)


@require_GET
@member_site
def published_preview(request, profile, can_change):
    request.tenant_portfolio = profile
    # Use the public serializer, never the private design draft or originals.
    return portfolio_data(request)
