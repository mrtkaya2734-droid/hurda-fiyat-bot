#!/bin/sh
# macOS: çift tıklayın. Linux: ./baslat.command
# Defter'i kendi penceresinde açar; pencere kapanınca program da kapanır.
cd "$(dirname "$0")" || exit 1
exec python3 masaustu.py "$@"
