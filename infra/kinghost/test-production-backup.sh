#!/usr/bin/env bash
# Only run on a disposable GitHub-hosted runner; uses production paths with synthetic data.
set -Eeuo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted && $EUID == 0 ]]
script="$(realpath infra/kinghost/production-backup.sh)"
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
real_docker="$(command -v docker)"
real_restic="$(command -v restic)"
[[ "$real_docker" == /usr/bin/docker && "$real_restic" == /usr/bin/restic ]]
test ! -e /opt/portfolio-production
test ! -e /var/lib/portfolio-production-backup
test ! -e /usr/local/bin/docker
test ! -e /usr/local/bin/restic
tmp="$(mktemp -d)"
container=portfolio-backup-ci-fixture
cleanup() {
    "$real_docker" rm -f -v "$container" >/dev/null 2>&1 || true
    rm -f /usr/local/bin/docker /usr/local/bin/restic
    rm -rf /opt/portfolio-production /var/lib/portfolio-production-backup "$tmp"
}
trap cleanup EXIT
mkdir -m 0700 /opt/portfolio-production
"$real_docker" run -d --name "$container" --network none -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=portfolio_cutover postgres:18 >/dev/null
for i in {1..60}; do
    if "$real_docker" exec "$container" pg_isready -h 127.0.0.1 -U postgres -d portfolio_cutover >/dev/null 2>&1; then break; fi
    sleep 1
done
"$real_docker" exec "$container" psql -U postgres -d portfolio_cutover -v ON_ERROR_STOP=1 -c "CREATE TABLE fixture (id integer PRIMARY KEY, title text); INSERT INTO fixture VALUES (1,'synthetic backup');"
# A separate initial database must not be selected by mistake.
"$real_docker" exec "$container" createdb -U postgres portfolio
cat > /usr/local/bin/docker <<'SH'
#!/usr/bin/env bash
set -eu
[[ "$1 $2 $3 $4 $5 $6 $7" == "compose -p portfolio-kinghost-production -f compose.yml -f compose.override.yaml" ]]
shift 7
[[ "$1 $2" == "exec -T" ]]
case "$3" in
    web) printf 'BACKUP_DB=portfolio_cutover\n';;
    db) shift 3; exec /usr/bin/docker exec -i portfolio-backup-ci-fixture "$@";;
    *) exit 1;;
esac
SH
cat > /usr/local/bin/restic <<SH
#!/usr/bin/env bash
export RESTIC_REPOSITORY="$tmp/repository"
exec /usr/bin/restic "\$@"
SH
chmod 755 /usr/local/bin/docker /usr/local/bin/restic
export RESTIC_PASSWORD_FILE="$tmp/password"
umask 077
printf 'synthetic-ci-password\n' > "$RESTIC_PASSWORD_FILE"
export RESTIC_REPOSITORY=s3:https://00000000000000000000000000000000.r2.cloudflarestorage.com/portfolio-production-backups
restic init >/dev/null
bash "$script"
state=/var/lib/portfolio-production-backup
read -r timestamp snapshot database < "$state/last-success"
[[ "$database" == portfolio_cutover && "$snapshot" =~ ^[0-9a-f]{64}$ ]]
restic restore "$snapshot" --target "$tmp/restore" >/dev/null
"$real_docker" exec "$container" createdb -U postgres portfolio_restore_ci
"$real_docker" exec -i "$container" pg_restore -U postgres -d portfolio_restore_ci --no-owner --no-privileges --exit-on-error < "$tmp/restore$state/spool/database.dump"
[[ "$("$real_docker" exec "$container" psql -U postgres -d portfolio_restore_ci -Atc 'SELECT title FROM fixture WHERE id=1')" == "synthetic backup" ]]
# A failed upload must not overwrite the last successful snapshot.
cp "$state/last-success" "$tmp/last-success"
cat > /usr/local/bin/restic <<'SH'
#!/usr/bin/env bash
if [[ "$1 $2" == "--json backup" ]]; then exit 3; fi
exec /usr/bin/restic "$@"
SH
# cat config still needs the local fixture; set the repository in the wrapper, not production script.
sed -i "2i export RESTIC_REPOSITORY='$tmp/repository'" /usr/local/bin/restic
if bash "$script"; then echo "Partial upload unexpectedly succeeded"; exit 1; fi
cmp "$tmp/last-success" "$state/last-success"
test ! -e "$state/spool"
test ! -e "$state/verify"
echo "PostgreSQL 18 restore and failed-upload regression passed."
