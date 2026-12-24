#!/usr/bin/env bash
# Start `pnpm dev` for verification on a free port and wait until the app is usable.
# Prints the URL on the last line. State lives in .claude/verify-runs/state/ (pid, port, dev.log).
set -euo pipefail
ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
STATE="$ROOT/.claude/verify-runs/state"
mkdir -p "$STATE"

if [[ -f "$STATE/pid" ]] && kill -0 "$(cat "$STATE/pid")" 2>/dev/null; then
  echo "already running: pid $(cat "$STATE/pid")"; echo "http://localhost:$(cat "$STATE/port")"; exit 0
fi

# 5173 and 5199 are often taken by the user's own dev servers (this or another repo); start higher.
PORT=${PORT:-5300}
while lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; do PORT=$((PORT + 1)); done

cd "$ROOT"
[[ -d node_modules ]] || pnpm install --frozen-lockfile
nohup pnpm dev --port "$PORT" --strictPort >"$STATE/dev.log" 2>&1 &
echo $! >"$STATE/pid"
echo "$PORT" >"$STATE/port"

URL="http://localhost:$PORT"
for _ in $(seq 1 60); do
  # Ready = the page shell is served AND Vite can transform the app entry (a bare 200 on / is not enough).
  if curl -sf "$URL/" | grep -q 'id="root"' && curl -sf -o /dev/null "$URL/src/main.tsx"; then
    echo "ready: pid $(cat "$STATE/pid")"; echo "$URL"; exit 0
  fi
  sleep 0.5
done
echo "not ready after 30 s; tail of dev.log:" >&2; tail -20 "$STATE/dev.log" >&2; exit 1
