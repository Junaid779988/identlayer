#!/usr/bin/env bash
# Database tests for supabase/migrations.
#
# Creates a fresh database, applies the Supabase shim (supabase/tests/00_shim.sql),
# every migration in order (as the non-superuser "postgres" role, as on
# Supabase), then every other file in supabase/tests in order. Exits non-zero
# on the first failure and prints which file failed and why.
#
# If nothing is listening on the port, a throwaway Postgres is started first
# and stopped again at the end.
#
# Settings (environment variables):
#   DB_TEST_PORT       port to use                          default 54329
#   DB_TEST_HOST       host to connect to                   default 127.0.0.1
#   DB_TEST_DIR        data directory of the throwaway      default ${TMPDIR:-/tmp}/identlayer-db-test
#   DB_TEST_SUPERUSER  superuser to connect as              default supabase_admin
#   DB_TEST_DATABASE   database to drop and recreate        default identlayer_test
#   DB_TEST_OS_USER    OS user for the throwaway server     default postgres
#                      when this script runs as root
#   DB_TEST_KEEP       set to 1 to leave the throwaway server running
#   PG_BIN             directory holding initdb and pg_ctl  default: found on PATH
#                      or under /usr/lib/postgresql

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${DB_TEST_PORT:-54329}"
HOST="${DB_TEST_HOST:-127.0.0.1}"
DIR="${DB_TEST_DIR:-${TMPDIR:-/tmp}/identlayer-db-test}"
SUPERUSER="${DB_TEST_SUPERUSER:-supabase_admin}"
DATABASE="${DB_TEST_DATABASE:-identlayer_test}"
OS_USER="${DB_TEST_OS_USER:-postgres}"
KEEP="${DB_TEST_KEEP:-0}"

say() { printf '%s\n' "$*"; }
fail() { printf '\nDatabase tests FAILED: %s\n' "$*" >&2; exit 1; }

command -v psql >/dev/null 2>&1 || fail "psql is not on PATH"

find_pg_bin() {
  if [ -n "${PG_BIN:-}" ]; then printf '%s' "$PG_BIN"; return; fi
  if command -v pg_ctl >/dev/null 2>&1; then dirname "$(command -v pg_ctl)"; return; fi
  local candidate
  for candidate in $(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -rV); do
    if [ -x "$candidate/pg_ctl" ]; then printf '%s' "$candidate"; return; fi
  done
}

# Postgres refuses to run as root. As root, run its programs as an
# unprivileged user. If that user cannot reach the data directory because a
# parent directory is closed to it, keep only the capability to search
# directories rather than opening the parents up.
RUN_AS=()
setup_run_as() {
  [ "$(id -u)" -eq 0 ] || return 0
  id "$OS_USER" >/dev/null 2>&1 || fail "running as root and OS user '$OS_USER' does not exist. Set DB_TEST_OS_USER"
  command -v setpriv >/dev/null 2>&1 || fail "running as root and setpriv is not available"
  RUN_AS=(setpriv "--reuid=$OS_USER" "--regid=$(id -gn "$OS_USER")" --init-groups)
  if ! "${RUN_AS[@]}" sh -c 'cd "$1"' sh "$DIR" 2>/dev/null; then
    RUN_AS+=(--inh-caps=+dac_read_search --ambient-caps=+dac_read_search)
    "${RUN_AS[@]}" sh -c 'cd "$1"' sh "$DIR" 2>/dev/null || fail "OS user '$OS_USER' cannot reach $DIR"
  fi
}

STARTED=0
stop_server() {
  if [ "$STARTED" -eq 1 ] && [ "$KEEP" != "1" ]; then
    "${RUN_AS[@]}" "$PG_BIN_DIR/pg_ctl" -D "$DIR/data" -m fast -w stop >/dev/null 2>&1 || true
  fi
}
trap stop_server EXIT

listening() {
  psql -X -h "$HOST" -p "$PORT" -U "$SUPERUSER" -d postgres -Atqc 'select 1' >/dev/null 2>&1
}

port_open() {
  (exec 3<>"/dev/tcp/$HOST/$PORT") >/dev/null 2>&1
}

if listening; then
  say "Using the Postgres already listening on $HOST:$PORT"
elif port_open; then
  fail "something is listening on $HOST:$PORT but '$SUPERUSER' cannot connect to it. Set DB_TEST_SUPERUSER or DB_TEST_PORT"
else
  PG_BIN_DIR="$(find_pg_bin)"
  [ -n "$PG_BIN_DIR" ] || fail "initdb and pg_ctl were not found. Set PG_BIN"
  mkdir -p "$DIR"
  setup_run_as
  if [ "$(id -u)" -eq 0 ]; then chown "$OS_USER" "$DIR"; fi
  if [ ! -s "$DIR/data/PG_VERSION" ]; then
    say "Creating a throwaway Postgres in $DIR"
    "${RUN_AS[@]}" "$PG_BIN_DIR/initdb" -D "$DIR/data" -U "$SUPERUSER" --auth=trust -E UTF8 --locale=C >"$DIR/initdb.log" 2>&1 \
      || { cat "$DIR/initdb.log" >&2; fail "initdb failed"; }
  fi
  say "Starting the throwaway Postgres on $HOST:$PORT"
  "${RUN_AS[@]}" "$PG_BIN_DIR/pg_ctl" -D "$DIR/data" -l "$DIR/server.log" -w \
    -o "-p $PORT -c listen_addresses=$HOST -c unix_socket_directories='' -c fsync=off" start >"$DIR/pg_ctl.log" 2>&1 \
    || { cat "$DIR/pg_ctl.log" >&2; tail -n 20 "$DIR/server.log" >&2 2>/dev/null || true; fail "the throwaway Postgres did not start"; }
  STARTED=1
fi

PSQL_SUPER=(psql -X -q -h "$HOST" -p "$PORT" -U "$SUPERUSER" -v ON_ERROR_STOP=1)

"${PSQL_SUPER[@]}" -d postgres -c "drop database if exists \"$DATABASE\" with (force)" >/dev/null 2>&1
"${PSQL_SUPER[@]}" -d postgres -c "create database \"$DATABASE\"" >/dev/null

LOG="$(mktemp)"
trap 'rm -f "$LOG"; stop_server' EXIT

run_file() {
  local user="$1" file="$2"
  local name="${file#"$ROOT"/}"
  if psql -X -q -h "$HOST" -p "$PORT" -U "$user" -d "$DATABASE" -v ON_ERROR_STOP=1 -f "$file" >"$LOG" 2>&1; then
    say "  ok    $name"
  else
    say "  FAIL  $name"
    grep -v '^psql:.*NOTICE:' "$LOG" | sed 's/^/        /' >&2
    passed="$("${PSQL_SUPER[@]}" -d "$DATABASE" -Atc "select case when is_called then last_value else 0 end from tests.passed" 2>/dev/null || echo 0)"
    fail "$name ($passed assertions had passed before it stopped)"
  fi
}

shopt -s nullglob
MIGRATIONS=("$ROOT"/supabase/migrations/*.sql)
TESTS=("$ROOT"/supabase/tests/*.sql)
[ "${#MIGRATIONS[@]}" -gt 0 ] || fail "no migrations found in supabase/migrations"

say "Shim"
run_file "$SUPERUSER" "$ROOT/supabase/tests/00_shim.sql"

# On Supabase the migrations run as "postgres", which is not a superuser.
MIGRATION_USER=postgres
say "Migrations (as $MIGRATION_USER)"
for file in "${MIGRATIONS[@]}"; do
  run_file "$MIGRATION_USER" "$file"
done

say "Tests"
count=0
for file in "${TESTS[@]}"; do
  [ "$(basename "$file")" = "00_shim.sql" ] && continue
  run_file "$SUPERUSER" "$file"
  count=$((count + 1))
done

# Concurrent writers must not fork an organisation's event chain. Eight
# sessions append to the same chain at once; afterwards every event must be
# there, seq must have no gaps or repeats, and the chain must verify.
say "Concurrent event inserts"
WRITERS=8
PER_WRITER=40
before="$("${PSQL_SUPER[@]}" -d "$DATABASE" -Atc "select count(*) from public.events where org_id = tests.id('a')")"
pids=()
for writer in $(seq 1 "$WRITERS"); do
  "${PSQL_SUPER[@]}" -d "$DATABASE" >/dev/null 2>>"$LOG.concurrent" <<SQL &
set role service_role;
select set_config('tests.writer', '$writer', false);
do \$\$
begin
  for i in 1..$PER_WRITER loop
    insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash)
    values (tests.id('a'), 'deal', tests.id('a.deal1'), 'deal.updated', 'system:test',
            'Concurrent write', tests.hash(current_setting('tests.writer') || '-' || i));
    commit;
  end loop;
end
\$\$;
SQL
  pids+=("$!")
done
writers_failed=0
for pid in "${pids[@]}"; do wait "$pid" || writers_failed=1; done
if [ "$writers_failed" -ne 0 ]; then
  sed 's/^/        /' "$LOG.concurrent" >&2; rm -f "$LOG.concurrent"
  fail "a concurrent writer failed"
fi
rm -f "$LOG.concurrent"
cat >"$LOG.sql" <<SQL
select tests.ok(
  (select count(*) from public.events where org_id = tests.id('a')) = $before + $WRITERS * $PER_WRITER,
  'every concurrent insert was stored');
select tests.ok(
  (select count(*) = max(seq) and min(seq) = 1 from public.events where org_id = tests.id('a')),
  'seq has no gaps or repeats after concurrent inserts');
select tests.ok(public.verify_event_chain(tests.id('a')) is null, 'the chain verifies after concurrent inserts');
SQL
if "${PSQL_SUPER[@]}" -d "$DATABASE" -f "$LOG.sql" >"$LOG" 2>&1; then
  say "  ok    $WRITERS writers, $PER_WRITER events each, one chain"
else
  sed 's/^/        /' "$LOG" >&2; rm -f "$LOG.sql"
  fail "concurrent event inserts"
fi
rm -f "$LOG.sql"

# Two sessions, one chain, with the first holding its transaction open. The
# second must wait for it and take the next seq, not the same one. Then a
# writer whose snapshot is older than the last event (REPEATABLE READ): it
# must be refused, not allowed to fork the chain.
say "Two sessions on one chain"
event_sql() {
  printf "insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (tests.id('a'), 'deal', tests.id('a.deal1'), 'deal.updated', 'system:test', '%s', tests.hash('%s'));" "$1" "$1"
}
before="$("${PSQL_SUPER[@]}" -d "$DATABASE" -Atc "select max(seq) from public.events where org_id = tests.id('a')")"
"${PSQL_SUPER[@]}" -d "$DATABASE" >/dev/null 2>>"$LOG.concurrent" <<SQL &
begin;
set local role service_role;
$(event_sql 'First session')
select pg_sleep(1.5);
commit;
SQL
first=$!
"${PSQL_SUPER[@]}" -d "$DATABASE" -c "select pg_sleep(0.5)" >/dev/null
# Runs while the first session still holds its row uncommitted.
"${PSQL_SUPER[@]}" -d "$DATABASE" >/dev/null 2>>"$LOG.concurrent" <<SQL || { sed 's/^/        /' "$LOG.concurrent" >&2; rm -f "$LOG.concurrent"; fail "the second session failed"; }
set role service_role;
$(event_sql 'Second session')
SQL
wait "$first" || { sed 's/^/        /' "$LOG.concurrent" >&2; rm -f "$LOG.concurrent"; fail "the first session failed"; }

"${PSQL_SUPER[@]}" -d "$DATABASE" >/dev/null 2>"$LOG.stale" <<SQL &
begin isolation level repeatable read;
set local role service_role;
select count(*) from public.events;
select pg_sleep(1.5);
$(event_sql 'Stale session')
commit;
SQL
stale=$!
"${PSQL_SUPER[@]}" -d "$DATABASE" -c "select pg_sleep(0.5)" >/dev/null
"${PSQL_SUPER[@]}" -d "$DATABASE" >/dev/null 2>>"$LOG.concurrent" <<SQL || { sed 's/^/        /' "$LOG.concurrent" >&2; rm -f "$LOG.concurrent"; fail "the session beside the stale one failed"; }
set role service_role;
$(event_sql 'Fresh session')
SQL
stale_failed=0
wait "$stale" || stale_failed=1
grep -q 'events_org_id_seq_key\|could not serialize' "$LOG.stale" || stale_failed=0
rm -f "$LOG.concurrent" "$LOG.stale"
[ "$stale_failed" -eq 1 ] || fail "a writer with a stale snapshot was not refused by unique (org_id, seq)"

cat >"$LOG.sql" <<SQL
select tests.ok(
  (select array_agg(summary order by seq) from public.events where org_id = tests.id('a') and seq > $before)
    = array['First session', 'Second session', 'Fresh session'],
  'the second session waited for the first, and the stale writer added nothing');
select tests.ok(
  (select count(*) = max(seq) and min(seq) = 1 from public.events where org_id = tests.id('a')),
  'seq has no gaps or repeats after the two-session cases');
select tests.ok(public.verify_event_chain(tests.id('a')) is null, 'the chain verifies after the two-session cases');
SQL
if "${PSQL_SUPER[@]}" -d "$DATABASE" -f "$LOG.sql" >"$LOG" 2>&1; then
  say "  ok    an open transaction makes the next writer wait; a stale snapshot is refused"
else
  sed 's/^/        /' "$LOG" >&2; rm -f "$LOG.sql"
  fail "two sessions on one chain"
fi
rm -f "$LOG.sql"

passed="$("${PSQL_SUPER[@]}" -d "$DATABASE" -Atc "select case when is_called then last_value else 0 end from tests.passed")"
[ "$passed" -gt 0 ] || fail "no assertions ran"

say ""
say "Database tests passed: $passed assertions, $count test files, ${#MIGRATIONS[@]} migrations."
