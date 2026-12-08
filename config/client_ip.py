"""Resolve an address only from a deliberately trusted local reverse proxy."""
from ipaddress import ip_address

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


def _address(value):
    if not isinstance(value, str) or not value or "%" in value:
        return None
    try:
        parsed = ip_address(value.strip())
    except ValueError:
        return None
    # Treat IPv4-mapped IPv6 addresses as their IPv4 equivalent.
    return getattr(parsed, "ipv4_mapped", None) or parsed


def parse_trusted_proxy_ips(value):
    """Only exact addresses, never CIDR ranges or wildcards."""
    addresses = []
    for item in value.split(","):
        if not item.strip():
            continue
        address = _address(item)
        if address is None or address.is_unspecified or address.is_multicast:
            raise ImproperlyConfigured("TRUSTED_CLIENT_IP_PROXIES must contain exact proxy IPs.")
        addresses.append(str(address))
    return frozenset(addresses)


def client_ip(request):
    peer = _address(request.META.get("REMOTE_ADDR"))
    if peer is None:
        return "unknown"
    if str(peer) in settings.TRUSTED_CLIENT_IP_PROXIES:
        # Nginx must overwrite this dedicated header with its validated remote_addr.
        # Do not accept a list, an arbitrary X-Forwarded-For, or raw CF headers.
        forwarded = _address(request.META.get("HTTP_X_PORTFOLIO_CLIENT_IP"))
        if forwarded is not None:
            return str(forwarded)
    return str(peer)
