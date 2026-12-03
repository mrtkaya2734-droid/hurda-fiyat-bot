#!/bin/sh
# macOS: çift tıklayarak açın. Linux: ./baslat.command
cd "$(dirname "$0")" || exit 1
exec python3 sunucu.py "$@"
