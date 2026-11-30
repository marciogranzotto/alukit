#!/bin/sh
# Diagnosis only (branch diag/ci-e2e): whether the browser's own binary names each flag used.
find "$HOME/.cache/ms-playwright" -type f -name 'chrome-headless-shell' | while read -r f; do
  echo "BINARY $f"
  for a in disable-partial-raster force-device-scale-factor font-render-hinting; do
    echo "FLAG $a $(LC_ALL=C grep -a -c -e "$a" "$f")"
  done
done
