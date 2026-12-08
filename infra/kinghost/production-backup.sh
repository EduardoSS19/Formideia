#!/usr/bin/env bash
# Installed root-owned, outside the repository checkout. Never run as an untrusted user.
set -Eeuo pipefail
umask 077
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
[[ $# == 0 && $EUID == 0 ]] || exit 64
: "${RESTIC_REPOSITORY:?Configure external encrypted repository}"
: "${RESTIC_PASSWORD_FILE:?Configure repository password file}"
[[ "$RESTIC_REPOSITORY" =~ ^s3:https://[a-f0-9]{32}\.r2\.cloudflarestorage\.com/portfolio-production-backups(/.*)?$ ]] || {
    echo "Refusing unexpected backup destination." >&2; exit 1;
}
test -f "$RESTIC_PASSWORD_FILE"
test "$(stat -c '%u:%a' "$RESTIC_PASSWORD_FILE")" = "0:600"
cd /opt/portfolio-production
dc=(docker compose -p portfolio-kinghost-production -f compose.yml -f compose.override.yaml)
state=/var/lib/portfolio-production-backup
install -d -m 0700 "$state"
exec 9>"$state/lock"
flock -n 9 || { echo "Backup already running." >&2; exit 1; }
# An interrupted or failed attempt must not look successful.
printf '%s\n' "$(date -u +%FT%TZ)" > "$state/last-attempt"
available="$(df -Pk "$state" | awk 'END {print $4}')"
[[ "$available" =~ ^[0-9]+$ ]] && (( available >= 2 * 1024 * 1024 )) || {
    echo "Insufficient free disk space." >&2; exit 1;
}
restic cat config >/dev/null
# The database actually used by Django can differ from POSTGRES_DB.
db="$("${dc[@]}" exec -T web python manage.py shell -c 'from django.db import connection; s=connection.settings_dict; assert s["ENGINE"] == "django.db.backends.postgresql" and s["HOST"] == "db" and str(s["PORT"] or 5432) == "5432"; print("BACKUP_DB="+s["NAME"])' | sed -n 's/^BACKUP_DB=//p')"
[[ "$db" =~ ^[a-zA-Z][a-zA-Z0-9_]{0,62}$ ]] || { echo "Unexpected active database." >&2; exit 1; }
# Stable backup paths for retention grouping. A stale spool requires manual inspection.
spool="$state/spool"
verify="$state/verify"
mkdir -m 0700 "$spool"
trap 'rm -rf -- "$spool" "$verify"' EXIT
mkdir -m 0700 "$verify"
"${dc[@]}" exec -T db pg_dump -U postgres --dbname="$db" --format=custom --no-owner --no-privileges > "$spool/database.dump"
test -s "$spool/database.dump"
"${dc[@]}" exec -T db pg_restore --list < "$spool/database.dump" > "$spool/catalog.txt"
grep -Eq ' TABLE ' "$spool/catalog.txt"
(cd "$spool"; sha256sum database.dump > database.dump.sha256)
printf 'database=%s\ncreated_utc=%s\n' "$db" "$(date -u +%FT%TZ)" > "$spool/metadata.txt"
# A nonzero exit (including a partial snapshot) is a failure.
restic --json backup --host portfolio-production --tag postgres-production "$spool" > "$state/backup-result.json"
snapshot="$(python3 - "$state/backup-result.json" <<'PY'
import json, re, sys
with open(sys.argv[1]) as source:
    summaries = [row for line in source if (row := json.loads(line)).get("message_type") == "summary"]
assert len(summaries) == 1
snapshot = summaries[0]["snapshot_id"]
assert re.fullmatch(r"[0-9a-f]{64}", snapshot)
print(snapshot)
PY
)"
# Read back the precise external snapshot, not 'latest'.
restic restore "$snapshot" --target "$verify" >/dev/null
(cd "$verify$spool"; sha256sum -c database.dump.sha256)
cmp "$spool/database.dump" "$verify$spool/database.dump"
cmp "$spool/metadata.txt" "$verify$spool/metadata.txt"
"${dc[@]}" exec -T db pg_restore --list < "$verify$spool/database.dump" >/dev/null
printf '%s %s %s\n' "$(date -u +%FT%TZ)" "$snapshot" "$db" > "$state/last-success.tmp"
mv "$state/last-success.tmp" "$state/last-success"
echo "External PostgreSQL backup verified: $snapshot ($db)"
