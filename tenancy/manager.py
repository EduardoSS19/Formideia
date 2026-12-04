"""Platform management: deliberately separate from artist membership."""
from django.contrib.auth.decorators import login_required
from django.http import HttpResponseForbidden
from django.shortcuts import render
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET
from django.db.models import Count

from portfolio.models import ArtistProfile
from studio_catalog.models import StudioTemplate
from tenancy.models import ArtistAccount, ArtistDomain, ArtistMembership


@require_GET
@never_cache
@login_required(login_url="studio-login")
def platform_manager(request):
    # Do not infer platform-wide access from an artist membership or is_staff.
    # Delegated platform roles can be added after explicit permission design.
    if not request.user.is_active or not request.user.is_superuser:
        return HttpResponseForbidden("Acesso restrito à gestão da plataforma.")
    accounts = ArtistAccount.objects.annotate(
        site_count=Count("portfolios", distinct=True),
        member_count=Count("memberships", distinct=True),
    ).order_by("name", "pk")
    domains = ArtistDomain.objects.select_related("portfolio").order_by("portfolio__name", "pk")
    return render(request, "studio_auth/manager.html", {
        "account_count": accounts.count(),
        "active_count": accounts.filter(is_active=True).count(),
        "portfolio_count": ArtistProfile.objects.count(),
        "domain_count": domains.count(),
        "active_domain_count": domains.filter(status=ArtistDomain.Status.ACTIVE, is_verified=True).count(),
        "member_count": ArtistMembership.objects.filter(is_active=True).count(),
        "template_count": StudioTemplate.objects.count(),
        "accounts": accounts[:100],
        "domains": domains[:100],
    })
