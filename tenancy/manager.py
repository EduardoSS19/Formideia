"""Platform management: deliberately separate from artist membership."""
from django.contrib.auth.decorators import login_required
from django.http import HttpResponseForbidden
from django.shortcuts import render
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET
from django.db.models import Count
from django.core.paginator import Paginator
from django.utils import timezone
from .usage import usage_inventory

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
    site_rows, account_usage, totals = usage_inventory()
    # Counts are live database inventory, never estimates from the provider bill.
    query = request.GET.get("q", "").strip()[:120]
    order = request.GET.get("sort", "storage")
    if order not in {"storage", "works", "name"}:
        order = "storage"
    rows = [row for row in site_rows if not query or query.casefold() in
            (row["site"].name + " " + (row["account"].name if row["account"] else "")).casefold()]
    if order == "storage":
        rows.sort(key=lambda row: (-row["storage_bytes"], row["site"].name.casefold(), row["site"].pk))
    elif order == "works":
        rows.sort(key=lambda row: (-row["works"], row["site"].name.casefold(), row["site"].pk))
    else:
        rows.sort(key=lambda row: (row["site"].name.casefold(), row["site"].pk))
    page = Paginator(rows, 25).get_page(request.GET.get("usage_page"))
    account_rows = list(accounts[:100])
    for account in account_rows:
        usage = account_usage.get(account.pk, {})
        account.usage = usage
        account.used_bytes = usage.get("stored_bytes", 0) + usage.get("reserved_bytes", 0)
        account.quota_percent = (round(account.used_bytes * 100 / account.storage_limit_bytes)
                                 if account.storage_limit_bytes else None)
    return render(request, "studio_auth/manager.html", {
        "account_count": accounts.count(),
        "active_count": accounts.filter(is_active=True).count(),
        "portfolio_count": ArtistProfile.objects.count(),
        "domain_count": domains.count(),
        "active_domain_count": domains.filter(status=ArtistDomain.Status.ACTIVE, is_verified=True).count(),
        "member_count": ArtistMembership.objects.filter(is_active=True).count(),
        "template_count": StudioTemplate.objects.count(),
        "accounts": account_rows,
        "usage_page": page,
        "usage_totals": totals,
        "usage_query": query,
        "usage_sort": order,
        "usage_at": timezone.now(),
        "domains": domains[:100],
    })
