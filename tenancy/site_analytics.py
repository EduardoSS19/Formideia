"""Explicit binding of the existing Luli GA4 property to its known site.

Do not infer analytics ownership from a matching display name or from a
domain registered by another tenant. Additional clients need independently
configured properties/streams or an explicitly verified scope.
"""
from django.conf import settings
from portfolio.analytics import get_ga4_dashboard_data

LULI_HOSTS = ("lulibecker.com.br", "www.lulibecker.com.br")


def site_analytics_data(profile):
    if profile.pk != settings.LEGACY_PORTFOLIO_ID:
        return {"status": "not_configured", "historical": None, "realtime": None}
    return get_ga4_dashboard_data(hostnames=LULI_HOSTS)
