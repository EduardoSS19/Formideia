"""Membership-scoped registry for the explicit site workspace selector."""
from django.http import JsonResponse
from django.views.decorators.http import require_GET
from django.views.decorators.cache import never_cache

from .models import ArtistMembership


@never_cache
@require_GET
def site_registry(request):
    if not request.user.is_authenticated or not request.user.is_active:
        return JsonResponse({"error": "authentication_required"}, status=401)
    memberships = ArtistMembership.objects.filter(
        user=request.user, is_active=True, account__is_active=True
    ).select_related("account").prefetch_related("account__portfolios__domains")
    sites = []
    for membership in memberships:
        for portfolio in membership.account.portfolios.all():
            sites.append({
                "id": portfolio.pk,
                "name": portfolio.name,
                "account": membership.account.name,
                "role": membership.role,
                "domains": [
                    {"hostname": domain.hostname, "status": domain.status}
                    for domain in portfolio.domains.all()
                ],
            })
    return JsonResponse({"sites": sites, "switchingEnabled": True})
