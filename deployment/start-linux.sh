#!/bin/bash
# Own SIGTERM in PID 1. Allow the listener to finish its active transaction.
set -eu
state=$(mktemp -d)
export AEGIS_STOP_FILE="$state/stop"
trap 'touch "$AEGIS_STOP_FILE"' TERM INT
pwsh -NoLogo -NoProfile -File ./server.ps1 &
child=$!
while true; do
  rc=0
  wait "$child" || rc=$?
  if ! kill -0 "$child" 2>/dev/null; then
    exit "$rc"
  fi
done
