#!/usr/bin/env bash
# OPTIONAL (Linux, Debian/Ubuntu): runs the real SQL schema and the real database layer against
# a local PostgreSQL + PostgREST, the same REST layer Supabase uses. Auth, Storage and Gemini are faked.
#
# Needs:  sudo apt-get install postgresql   and the PostgREST binary on PATH (or POSTGREST_BIN=/path)
#         https://github.com/PostgREST/postgrest/releases
set -euo pipefail
cd "$(dirname "$0")"

PG_VER="$(ls /usr/lib/postgresql | sort -V | tail -1)"
POSTGREST_BIN="${POSTGREST_BIN:-postgrest}"
export IT_DB=carewise_it IT_JWT_SECRET="integration-test-secret-integration-test-secret"
export PGHOST=127.0.0.1 PGUSER=postgres PGCONNECT_TIMEOUT=5

# trust local connections (throwaway test cluster)
HBA="/etc/postgresql/$PG_VER/main/pg_hba.conf"
sed -i -E 's/^(host\s+all\s+all\s+127\.0\.0\.1\/32\s+)\S+/\1trust/; s/^(local\s+all\s+postgres\s+)\S+/\1trust/' "$HBA"
pg_ctlcluster "$PG_VER" main start 2>/dev/null || pg_ctlcluster "$PG_VER" main reload
for _ in $(seq 1 30); do pg_isready -q && break; sleep 0.5; done

psql -q -d postgres -c "drop database if exists $IT_DB with (force)" -c "create database $IT_DB"
# roles are cluster-wide: recreate cleanly
psql -q -d postgres -c "drop role if exists authenticator" -c "drop role if exists anon" -c "drop role if exists authenticated" -c "drop role if exists service_role" 2>/dev/null || true
psql -q -v ON_ERROR_STOP=1 -d "$IT_DB" -f 00-supabase-stub.sql
psql -q -v ON_ERROR_STOP=1 -d "$IT_DB" -f ../supabase/schema.sql   # the REAL schema file
echo "✔ schema applied"

cat > /tmp/postgrest-it.conf <<CONF
db-uri = "postgres://authenticator:pw@127.0.0.1:5432/$IT_DB"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$IT_JWT_SECRET"
server-host = "127.0.0.1"
server-port = 3101
CONF
"$POSTGREST_BIN" /tmp/postgrest-it.conf >/tmp/postgrest-it.log 2>&1 &
PGRST_PID=$!
trap 'kill $PGRST_PID 2>/dev/null || true' EXIT
for _ in $(seq 1 40); do curl -fs http://127.0.0.1:3101/ >/dev/null && break; sleep 0.25; done
echo "✔ PostgREST up"

cd ..
npx tsx --experimental-test-module-mocks --test test-integration/integration.test.ts
