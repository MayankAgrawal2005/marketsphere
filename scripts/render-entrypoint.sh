#!/usr/bin/env sh
set -eu

# Start Python FastAPI commerce engine on internal loopback only
/app/services/commerce-engine/.venv/bin/uvicorn app.main:app \
  --app-dir /app/services/commerce-engine \
  --host 127.0.0.1 \
  --port 8000 \
  --workers 1 \
  --log-level warning &
PYTHON_PID=$!

# Start Express API (includes startup recovery & 30s outbox/reservation sweepers)
node /app/apps/api/dist/server.js &
NODE_PID=$!

cleanup() {
  echo "Forwarding shutdown signal to API and Python commerce engine..."
  kill -TERM "$NODE_PID" 2>/dev/null || true
  kill -TERM "$PYTHON_PID" 2>/dev/null || true
  wait "$NODE_PID" 2>/dev/null || true
  wait "$PYTHON_PID" 2>/dev/null || true
  exit 0
}

trap cleanup TERM INT

# Monitor both child processes; exit cleanly if either terminates unexpectedly
while kill -0 "$NODE_PID" 2>/dev/null && kill -0 "$PYTHON_PID" 2>/dev/null; do
  sleep 2
done

echo "A supervised process exited; shutting down container."
cleanup
