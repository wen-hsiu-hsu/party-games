#!/usr/bin/env bash
# Stop only the dev server up.sh started (pnpm and its vite child). Evidence dirs are left alone.
ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
STATE="$ROOT/.claude/verify-runs/state"
[[ -f "$STATE/pid" ]] || { echo "nothing to stop"; exit 0; }
PID=$(cat "$STATE/pid"); PORT=$(cat "$STATE/port")
# pnpm -> sh -> node vite: kill the tree from the leaves up.
kill_tree() { for c in $(pgrep -P "$1"); do kill_tree "$c"; done; kill "$1" 2>/dev/null; }
kill_tree "$PID"
sleep 1
lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1 && echo "WARN port $PORT still listening" || echo "stopped pid $PID, port $PORT free"
rm -f "$STATE/pid" "$STATE/port"
