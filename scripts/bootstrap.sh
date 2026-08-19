#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$ROOT/data/raw" "$ROOT/data/forms"
if [ -f "$ROOT/BNS bare act 2023.pdf" ] && [ ! -f "$ROOT/data/raw/bns.pdf" ]; then
  cp "$ROOT/BNS bare act 2023.pdf" "$ROOT/data/raw/bns.pdf"
fi
if [ ! -f "$ROOT/data/raw/bns.pdf" ]; then
  echo "Missing data/raw/bns.pdf — copy the assignment PDF there."
  exit 1
fi
cd "$ROOT/backend"
npm run extract-forms
npm run ingest
echo "Bootstrap complete."
