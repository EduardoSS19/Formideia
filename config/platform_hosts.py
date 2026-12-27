"""Host helpers shared by deployment settings."""


def normalize_host(host):
    return (host or "").strip().lower().strip(".")


def include_platform_hosts(hosts, root_domain):
    """Return hosts plus the platform root and its tenant subdomain wildcard."""
    root = normalize_host(root_domain)
    result = list(hosts)
    if not root:
        return result
    for host in (root, "." + root):
        if host not in result:
            result.append(host)
    return result


def is_platform_root_host(host, root_domain):
    """Whether host is the platform root (apex or www), not a tenant.

    When PLATFORM_PUBLIC_HOST_ENABLED is on, this host serves the public
    storefront and the Studio routes. Tenant subdomains remain public-only.
    """
    root = normalize_host(root_domain)
    candidate = normalize_host(host)
    return bool(root and candidate in (root, "www." + root))
