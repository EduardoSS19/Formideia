#!/usr/bin/env bash
# Install as root-owned /usr/local/bin/portfolio-staging-ssh.
set -euo pipefail
if [[ ! "${SSH_ORIGINAL_COMMAND:-}" =~ ^deploy\ ([a-f0-9]{40})$ ]]; then
    echo "Only an explicit staging deployment is allowed." >&2
    exit 64
fi
exec sudo -n /usr/local/sbin/portfolio-staging-deploy "${BASH_REMATCH[1]}"
