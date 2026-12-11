#!/bin/sh
set -eu

mkdir -p "$HOME"
# First run downloads upstream assets; persistent HOME keeps app data on /data.
if [ ! -f "$HOME/.local/share/thirtytutors/.setup_complete" ]; then
  thirtytutors setup
fi

exec uvicorn thirtytutors.main:app --host 0.0.0.0 --port "${PORT:-10000}" --proxy-headers
