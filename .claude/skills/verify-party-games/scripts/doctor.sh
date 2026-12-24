#!/usr/bin/env bash
# Read-only: is the verification dev server ours, alive, on the expected commit, and serving the app?
ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
STATE="$ROOT/.claude/verify-runs/state"
ok=1
echo "branch: $(git -C "$ROOT" branch --show-current)  head: $(git -C "$ROOT" log --oneline -1)"
[[ -z "$(git -C "$ROOT" status --porcelain)" ]] && echo "tree: clean" || echo "tree: DIRTY (proof is for working tree, not HEAD)"
if [[ ! -f "$STATE/pid" ]]; then echo "FAIL no state file: run up.sh"; exit 1; fi
PID=$(cat "$STATE/pid"); PORT=$(cat "$STATE/port")
kill -0 "$PID" 2>/dev/null && echo "pid $PID: alive" || { echo "FAIL pid $PID dead"; ok=0; }
LISTENER=$(lsof -nP -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | head -1)
if [[ -n "$LISTENER" ]]; then
  CWD=$(lsof -a -p "$LISTENER" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')
  [[ "$CWD" == "$ROOT" ]] && echo "port $PORT: owned by pid $LISTENER in this repo" || { echo "FAIL port $PORT owned by $LISTENER in $CWD"; ok=0; }
else echo "FAIL nothing listening on $PORT"; ok=0; fi
curl -sf "http://localhost:$PORT/src/main.tsx" -o /dev/null && echo "entry: transforms" || { echo "FAIL /src/main.tsx not served"; ok=0; }
grep -iE 'error|failed' "$STATE/dev.log" | tail -5
[[ $ok == 1 ]] && echo "DOCTOR OK http://localhost:$PORT" || exit 1
