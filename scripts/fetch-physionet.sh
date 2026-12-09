#!/usr/bin/env bash
# Download MIT-BIH Arrhythmia Database records (public, ODC-By 1.0) into data/physionet/.
# Usage: bash scripts/fetch-physionet.sh 100 105 ...   (defaults to record 100)
# Raw files are gitignored; task 6 converts them into compact test fixtures.
# Citation: Moody G, Mark R. MIT-BIH Arrhythmia Database (v1.0.0). PhysioNet, 2005. https://doi.org/10.13026/C2F305
set -euo pipefail
BASE="https://physionet.org/files/mitdb/1.0.0"
DEST="$(cd "$(dirname "$0")/.." && pwd)/data/physionet"
mkdir -p "$DEST"
records=("$@"); [ ${#records[@]} -eq 0 ] && records=(100)
for rec in "${records[@]}"; do
  for ext in hea dat atr; do
    out="$DEST/$rec.$ext"
    if [ -s "$out" ]; then echo "skip $rec.$ext (exists)"; continue; fi
    # -L is required: physionet.org redirects file downloads to its S3 mirror.
    curl -sS -f -L --retry 2 -o "$out" "$BASE/$rec.$ext"
    [ -s "$out" ] || { echo "empty download: $rec.$ext" >&2; exit 1; }
    echo "got $rec.$ext ($(wc -c < "$out") bytes)"
  done
done
