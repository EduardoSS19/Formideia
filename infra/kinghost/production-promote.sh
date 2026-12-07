#!/usr/bin/env bash
# Root-owned manual promotion. No network image pull, no automatic migrations.
set -Eeuo pipefail
umask 077
[[ $EUID == 0 && $# == 1 && "$1" =~ ^[a-f0-9]{40}$ ]] || exit 64
sha="$1"
stage=/var/lib/portfolio-staging-deploy
state=/var/lib/portfolio-production-deploy
install -d -m 0700 "$state"
exec 8>"$stage/lock"
flock -n 8 || { echo "Staging deployment running."; exit 1; }
exec 9>"$state/lock"
flock -n 9 || { echo "Production deployment running."; exit 1; }
test ! -e "$stage/in-progress"
test ! -e "$state/in-progress"
test "$(cat "$stage/current-sha")" = "$sha"
image="portfolio-staging:$sha"
image_id="$(docker image inspect -f '{{.Id}}' "$image")"
test "$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" = "$sha"
staging_id="$(docker compose -p portfolio-kinghost-staging --project-directory /opt/portfolio-staging --env-file /opt/portfolio-staging/.env.kinghost-staging -f /opt/portfolio-staging/compose.kinghost-staging.yml -f /opt/portfolio-staging/compose.ssh-staging.yml -f "$stage/release.yml" ps -q web)"
test "$(docker inspect -f '{{.Image}}' "$staging_id")" = "$image_id"
test "$(docker inspect -f '{{.State.Health.Status}}' "$staging_id")" = healthy
curl -fsS --max-time 10 http://127.0.0.1:10001/api/health/ | python3 -c 'import json,sys; assert json.load(sys.stdin)["status"]=="ok"'
cd /opt/portfolio-production
base=(docker compose -p portfolio-kinghost-production --project-directory /opt/portfolio-production -f compose.yml)
current=("${base[@]}" -f compose.override.yaml)
test "$("${current[@]}" config --services | sort | tr '\n' ' ')" = "db redis web "
for directory in "$state" "$(docker info --format '{{.DockerRootDir}}')"; do
    available="$(df -Pk "$directory" | awk 'END {print $4}')"
    [[ "$available" =~ ^[0-9]+$ ]] && (( available >= 4 * 1024 * 1024 )) || {
        echo "Insufficient free space (4 GiB minimum)." >&2; exit 1;
    }
done
old_container="$("${current[@]}" ps -q web)"
old_id="$(docker inspect -f '{{.Image}}' "$old_container")"
test "$(docker inspect -f '{{.State.Health.Status}}' "$old_container")" = healthy
rollback_image="portfolio-production:rollback-$sha-$(date -u +%Y%m%dT%H%M%SZ)"
docker image tag "$old_id" "$rollback_image"
release="$(mktemp -d "$state/release-$sha.XXXXXXXX")"
cp -p compose.override.yaml "$release/original.json"
# This installation uses a JSON compose override. Preserve all other settings byte-for-byte
# in the rollback copy. Never print resolved compose configuration or credentials.
python3 - "$release" "$image" "$rollback_image" <<'PY'
import json, pathlib, sys
release = pathlib.Path(sys.argv[1])
for name, tag in (("candidate.json", sys.argv[2]), ("rollback.json", sys.argv[3])):
    config = json.loads((release / "original.json").read_text())
    config["services"]["web"]["image"] = tag
    (release / name).write_text(json.dumps(config, indent=2) + "\n")
PY
candidate=("${base[@]}" -f "$release/candidate.json")
rollback=("${base[@]}" -f "$release/rollback.json")
"${candidate[@]}" config --format json | python3 -c '
import json, sys
s = json.load(sys.stdin)["services"]["web"]
assert s["image"] == sys.argv[1]
assert not s.get("volumes") and not s.get("entrypoint")
command = s.get("command", [])
assert isinstance(command, list) and command and command[0] == "gunicorn", "Review nonstandard startup manually"
assert "config.wsgi:application" in command
ports = s.get("ports", [])
assert len(ports)==1 and ports[0]["host_ip"]=="127.0.0.1" and str(ports[0]["published"])=="10002" and str(ports[0]["target"])=="10000"
' "$image"
"${rollback[@]}" config --quiet
"${candidate[@]}" run --rm --no-deps --pull never web python manage.py check
"${candidate[@]}" run --rm --no-deps --pull never web python manage.py migrate --check
# No deployment without an independently verified external backup of the active DB.
db="$("${current[@]}" exec -T web python manage.py shell -c 'from django.db import connection; print("ACTIVE_DB="+connection.settings_dict["NAME"])' | sed -n 's/^ACTIVE_DB=//p')"
[[ "$db" =~ ^[a-zA-Z][a-zA-Z0-9_]{0,62}$ ]]
started="$(date -u +%s)"
systemctl start portfolio-production-backup.service
read -r stamp snapshot backed_db < /var/lib/portfolio-production-backup/last-success
[[ "$snapshot" =~ ^[a-f0-9]{64}$ && "$backed_db" == "$db" ]]
(( $(date -u -d "$stamp" +%s) >= started ))
health() {
    local i
    for i in {1..30}; do
        if curl -fsS --max-time 5 http://127.0.0.1:10002/api/health/ | python3 -c 'import json,sys; assert json.load(sys.stdin)["status"]=="ok"' &&
           curl -fsS --max-time 10 --resolve www.lulibecker.com.br:443:127.0.0.1 https://www.lulibecker.com.br/ >/dev/null &&
           curl -fsS --max-time 10 --resolve www.lulibecker.com.br:443:127.0.0.1 https://www.lulibecker.com.br/api/portfolio/ >/dev/null; then
            return 0
        fi
        sleep 2
    done
    return 1
}
persist_override() {
    install -m 0600 "$1" compose.override.yaml.next
    mv -f compose.override.yaml.next compose.override.yaml
}
printf '%s\n' "$release" > "$state/in-progress"
persist_override "$release/candidate.json"
if "${current[@]}" up -d --no-deps --no-build --pull never --force-recreate --wait --wait-timeout 180 web &&
    health &&
    "${current[@]}" exec -T web python manage.py migrate --check &&
    test "$(docker inspect -f '{{.Image}}' "$("${current[@]}" ps -q web)")" = "$image_id"; then
    printf '%s %s %s\n' "$sha" "$snapshot" "$release" > "$state/current-release.tmp"
    mv "$state/current-release.tmp" "$state/current-release"
    rm -f "$state/in-progress"
    echo "Production release healthy: $sha"
else
    echo "Promotion failed; restoring previous image and configuration." >&2
    persist_override "$release/rollback.json"
    if "${current[@]}" up -d --no-deps --no-build --pull never --force-recreate --wait --wait-timeout 180 web && health; then
        test "$(docker inspect -f '{{.Image}}' "$("${current[@]}" ps -q web)")" = "$old_id"
        rm -f "$state/in-progress"
        echo "Previous image restored. Database left intact." >&2
    fi
    exit 1
fi
