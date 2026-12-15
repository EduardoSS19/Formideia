"""Host helpers shared by deployment settings."""

def include_platform_hosts(hosts, root_domain):
    """Return hosts plus the platform root and its tenant subdomain wildcard."""
    root = (root_domain or "").strip().lower().strip(".")
    result = list(hosts)
    if not root:
        return result
    for host in (root, "." + root):
        if host not in result:
            result.append(host)
    return result
