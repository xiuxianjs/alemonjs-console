#!/bin/sh
# Ephemeral PostgreSQL, local Unix socket only. Never connect to a configured server.
set -eu
bindir=${PG_BINDIR:-/opt/homebrew/opt/postgresql@17/bin}
dir=$(mktemp -d /tmp/acpg.XXXXXXXX)
cleanup(){
 if test -f "$dir/db/postmaster.pid";then
  "$bindir/pg_ctl" -D "$dir/db" -m fast -w stop >/dev/null || return 1
 fi
 if ! test -f "$dir/db/postmaster.pid" && test -d "$dir" && ! test -L "$dir";then rm -rf -- "$dir";fi
}
trap cleanup EXIT
"$bindir/initdb" -D "$dir/db" -U console_test -A trust -E UTF8 --locale=C >/dev/null
"$bindir/pg_ctl" -D "$dir/db" -o "-k $dir -h '' -p 5432" -l "$dir/server.log" -w start >/dev/null
CONSOLE_TEST_PG_SOCKET="$dir" node --test test/worker.test.mjs
