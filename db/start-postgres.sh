#!/bin/sh
set -eu
# Credentials stay in Docker volumes. Only the app login is shared with Node.
admin=/var/lib/postgresql/admin-password
app=/run/costdown/app-password
if [ -s "$PGDATA/PG_VERSION" ] && { [ ! -s "$app" ] || [ ! -s "$admin" ]; }; then
  echo "Missing credential volume. Reattach the original database and login volumes." >&2
  exit 1
fi
if [ ! -s "$admin" ]; then
  (umask 077 && openssl rand -hex 32 > "$admin")
  chown postgres:postgres "$admin"
fi
if [ ! -s "$app" ]; then
  (umask 077 && openssl rand -hex 32 > "$app")
  chmod 0444 "$app"
fi
export POSTGRES_PASSWORD_FILE="$admin"
exec docker-entrypoint.sh "$@"
