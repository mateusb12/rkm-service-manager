#!/bin/sh
set -eu

host="${1:?Informe o host PostgreSQL}"
port="${2:?Informe a porta PostgreSQL}"
response="$(printf '\000\000\000\010\004\322\026\057' | nc -w 2 "$host" "$port" 2>/dev/null | head -c 1 || true)"

case "$response" in
  S|N) exit 0 ;;
  *) exit 1 ;;
esac
