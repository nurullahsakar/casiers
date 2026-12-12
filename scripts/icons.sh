#!/bin/sh
# Génère les icônes PNG (macOS : sips). icon.svg = coins arrondis, icon-full.svg = plein cadre (iOS, Android « maskable »).
set -e
cd "$(dirname "$0")/.."
sips -s format png icons/icon.svg --out icons/icon-192.png -z 192 192 >/dev/null
sips -s format png icons/icon.svg --out icons/icon-512.png -z 512 512 >/dev/null
sips -s format png icons/icon-full.svg --out icons/icon-180.png -z 180 180 >/dev/null
sips -s format png icons/icon-full.svg --out icons/icon-maskable-512.png -z 512 512 >/dev/null
echo "Icônes générées."
