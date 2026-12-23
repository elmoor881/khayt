#!/bin/sh
# KHAYT Backend (الصورة الكاملة) — إقلاع PostgreSQL محلي ثم خادم Rust
# القرص مؤقت: تُطبَّق التهجيرات وتُبذر بيانات العرض (SEED_DEMO=1) عند كل إقلاع تلقائياً.
set -e

export PORT="${PORT:-3000}"
PG_BIN=/usr/lib/postgresql/15/bin
export PGDATA="${PGDATA:-/var/lib/postgresql/data}"

# 1) تهيئة عنقود جديد عند أول إقلاع (C locale = initdb سريع)
if [ ! -s "$PGDATA/PG_VERSION" ]; then
  mkdir -p "$PGDATA" /var/run/postgresql
  chown -R postgres:postgres "$PGDATA" /var/run/postgresql
  su postgres -c "$PG_BIN/initdb -D $PGDATA -E UTF8 --no-locale -A trust" > /dev/null
  cat >> "$PGDATA/postgresql.conf" <<'CONF'
listen_addresses = '127.0.0.1'
shared_buffers = 64MB
max_connections = 20
work_mem = 4MB
fsync = off
synchronous_commit = off
full_page_writes = off
CONF
fi
chown -R postgres:postgres "$PGDATA" /var/run/postgresql 2>/dev/null || true

# 2) إقلاع الخادم المحلي (127.0.0.1 فقط — غير مكشوف للشبكة)
su postgres -c "$PG_BIN/pg_ctl -D $PGDATA -l /tmp/pg.log start" || su postgres -c "$PG_BIN/pg_ctl -D $PGDATA -l /tmp/pg.log restart"
i=0
until su postgres -c "$PG_BIN/pg_isready -h 127.0.0.1 -p 5432 -q"; do
  i=$((i+1)); [ "$i" -gt 40 ] && (cat /tmp/pg.log >&2; exit 1)
  sleep 1
done
su postgres -c "$PG_BIN/psql -h 127.0.0.1 -p 5432 -d postgres -qc 'CREATE DATABASE khayt;'" 2>/dev/null || true

# 3) خادم Rust — يطبّق التهجيرات + بذرة العرض ثم يستمع على PORT
export DATABASE_URL="${DATABASE_URL:-postgres://postgres@127.0.0.1:5432/khayt}"
export SEED_DEMO="${SEED_DEMO:-1}"
export BIND_ADDR="0.0.0.0:${PORT}"
exec /app/khayt-backend
