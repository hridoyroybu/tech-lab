#!/bin/sh
# Read-only copy of a shard: clone the primary once (pg_basebackup), then
# run as a hot standby that streams WAL from it. Runs as the postgres user.
set -eu
PRIMARY_HOST="${PRIMARY_HOST:?set PRIMARY_HOST}"
PRIMARY_PORT="${PRIMARY_PORT:-5432}"
if [ ! -s "$PGDATA/PG_VERSION" ]; then
  echo "replica: cloning $PRIMARY_HOST:$PRIMARY_PORT …"
  until pg_basebackup -d "host=$PRIMARY_HOST port=$PRIMARY_PORT user=$POSTGRES_USER password=$POSTGRES_PASSWORD application_name=read-copy" \
        -D "$PGDATA" -R -X stream -c fast; do
    echo "replica: primary not ready, retrying in 2 s"
    rm -rf "${PGDATA:?}"/* 2>/dev/null || true
    sleep 2
  done
  chmod 700 "$PGDATA"
fi
# max_connections must not be lower than on the primary, or the copy refuses to start.
exec postgres -c hot_standby=on -c shared_buffers=24MB -c max_connections=60 -c max_wal_senders=4 -c work_mem=2MB \
  -c hot_standby_feedback=on -c max_standby_streaming_delay=5s
