#!/usr/bin/env bash
set -euo pipefail

if [ -z "${GPU_WORKER_TOKEN:-}" ]; then
  echo "ERROR: Set GPU_WORKER_TOKEN before launching the worker."
  exit 1
fi

exec uvicorn worker_server:app --host 0.0.0.0 --port "${PORT:-8000}"
