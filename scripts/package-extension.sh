#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
version="$(node scripts/release-version.js)"
mkdir -p dist

tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT

zip -qrX "$tmp/extension.zip" manifest.json panel.html panel.css src icons README.md LICENSE -x '*/.DS_Store'
archive="dist/goodreads-unfolded-v${version}.zip"
mv "$tmp/extension.zip" "$archive"
echo "Created $archive"
