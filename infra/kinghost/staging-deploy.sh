#!/usr/bin/env bash
# Root-owned staging-only receiver. Do not run from a mutable repository checkout.
set -Eeuo pipefail
umask 077
[[ "$#" == 1 && "$1" =~ ^[a-f0-9]{40}$ ]] || exit 64
sha="$1"
cd /opt/portfolio-staging
project=portfolio-kinghost-staging
image="portfolio-staging:$sha"
state=/var/lib/portfolio-staging-deploy
install -d -m 0700 "$state" "$state/backups"
exec 9>"$state/lock"
flock -n 9 || { echo "Deployment already running." >&2; exit 1; }
if [[ -e "$state/in-progress" ]]; then
    echo "Previous deployment requires manual inspection; refusing to continue." >&2
    exit 1
fi
# A separate worker can still write the staging database during the dump.
workers="$(docker ps --quiet --filter label=portfolio.kinghost.staging.image-worker=true)"
publication_workers="$(docker ps --quiet --filter label=portfolio.kinghost.staging.publication-worker=true)"
if [[ -n "$workers" || -n "$publication_workers" ]]; then
    echo "Stop the staging image and publication workers before deploying." >&2
    exit 1
fi
base=(docker compose -p "$project" --env-file .env.kinghost-staging -f compose.kinghost-staging.yml -f compose.ssh-staging.yml)
"${base[@]}" config --quiet
# Initial version deliberately refuses an unknown topology or a live queue worker.
test "$("${base[@]}" config --services | sort | tr '\n' ' ')" = "db redis web "
old_container="$("${base[@]}" ps -q web)"
test -n "$old_container"
test "$(docker inspect -f '{{.State.Running}}' "$old_container")" = true
old_id="$(docker inspect -f '{{.Image}}' "$old_container")"
rollback_image="portfolio-staging:rollback-$sha"
docker image tag "$old_id" "$rollback_image"
# Reserve free space on both storage locations (threshold is intentionally conservative).
for directory in "$state" "$(docker info --format '{{.DockerRootDir}}')"; do
    available="$(df -Pk "$directory" | awk 'END {print $4}')"
    [[ "$available" =~ ^[0-9]+$ ]] && (( available >= 6 * 1024 * 1024 )) || {
        echo "Insufficient free space (6 GiB minimum)." >&2; exit 1;
    }
done
# No registry or persistent credential on the host. Only the trusted runner sends images.
gzip -dc | docker load
test "$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" = "$sha"
next="$state/next-$sha.yml"
previous="$state/rollback-$sha.yml"
printf 'services:\n  web:\n    image: %s\n' "$image" > "$next"
printf 'services:\n  web:\n    image: %s\n' "$rollback_image" > "$previous"
candidate=("${base[@]}" -f "$next")
rollback=("${base[@]}" -f "$previous")
"${candidate[@]}" config --quiet
"${rollback[@]}" config --quiet
# Verify the composition does not mask the compiled application or use an unexpected image.
"${candidate[@]}" config --format json | python3 -c '
import json, sys
cfg = json.load(sys.stdin)
web = cfg["services"]["web"]
assert web["image"] == sys.argv[1], "Unexpected web image"
assert not web.get("volumes"), "Web mounts require manual review"
assert not web.get("entrypoint") and not web.get("command"), "Custom startup requires manual review"
ports = web.get("ports", [])
assert len(ports) == 1 and ports[0].get("host_ip") == "127.0.0.1" and str(ports[0]["published"]) == "10001" and str(ports[0]["target"]) == "10000", "Unexpected staging bind"
' "$image"
"${candidate[@]}" run --rm --no-deps --pull never web python manage.py check
"${candidate[@]}" run --rm --no-deps --pull never web python manage.py migrate --plan
pending=1
if "${candidate[@]}" run --rm --no-deps --pull never web python manage.py migrate --check; then pending=0; fi
health() {
    local attempt
    for attempt in {1..30}; do
        if curl -fsS --max-time 5 http://localhost:10001/api/health/ | python3 -c 'import json,sys; assert json.load(sys.stdin)["status"]=="ok"' &&
           curl -fsS --max-time 5 'http://localhost:10001/painel/?workspace=sites' >/dev/null; then
            return 0
        fi
        sleep 2
    done
    return 1
}
# Stop staging writes before taking a consistent dump. Never touch Redis/Postgres volumes.
printf '%s\n' "$sha" > "$state/in-progress"
"${base[@]}" stop web
backup="$state/backups/$sha-$(date -u +%Y%m%dT%H%M%SZ).dump"
if ! "${base[@]}" exec -T db sh -ec 'pg_dump -Fc --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$backup.partial" ||
   ! "${base[@]}" exec -T db pg_restore -l < "$backup.partial" >/dev/null; then
    echo "Backup failed; restoring prior web service." >&2
    if "${rollback[@]}" up -d --no-deps --no-build --wait --wait-timeout 180 web && health; then
        rm -f "$state/in-progress"
    fi
    exit 1
fi
mv "$backup.partial" "$backup"
sha256sum "$backup" > "$backup.sha256"
# Startup performs migrate/setup_admin before serving HTTP, as in the existing Dockerfile.
if "${candidate[@]}" up -d --no-deps --no-build --force-recreate --wait --wait-timeout 240 web &&
   health &&
   "${candidate[@]}" exec -T web python manage.py migrate --check &&
   test "$(docker inspect -f '{{.Image}}' "$("${candidate[@]}" ps -q web)")" = "$(docker image inspect -f '{{.Id}}' "$image")"; then
    cp "$next" "$state/release.yml.tmp"
    mv "$state/release.yml.tmp" "$state/release.yml"
    printf '%s\n' "$sha" > "$state/current-sha.tmp"
    mv "$state/current-sha.tmp" "$state/current-sha"
    rm -f "$state/in-progress"
    echo "Staging release healthy: $sha"
else
    echo "Deployment failed." >&2
    if (( pending == 0 )); then
        if "${rollback[@]}" up -d --no-deps --no-build --force-recreate --wait --wait-timeout 240 web && health; then
            cp "$previous" "$state/release.yml"
            rm -f "$state/in-progress"
            echo "Previous image restored; database not restored." >&2
        fi
    else
        "${candidate[@]}" stop web || true
        echo "Migration may have changed schema. Manual recovery required; backup retained." >&2
    fi
    exit 1
fi
