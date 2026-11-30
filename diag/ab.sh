#!/bin/sh
# Diagnosis only (branch diag/ci-e2e): the section plane test on one host, 10 times for each of
#   plain    the code as it is
#   unstack  the viewport's stacking rules put back as they were before 5cbe395
#   partial  the code as it is, with Chromium's --disable-partial-raster
# in the order the job gives. Each variant's results follow its "== AB" line.
set -eu

pnpm build
mv dist dist-plain
node diag/unstack.mjs
pnpm build
mv dist dist-unstack
git checkout -- src/ui/styles/viewport.css

for v in $1; do
  flags=""
  from=dist-plain
  [ "$v" = unstack ] && from=dist-unstack
  [ "$v" = partial ] && flags="--disable-partial-raster"
  mv "$from" dist
  echo "== AB $v"
  DIAG_ARGS="$flags" pnpm exec playwright test -c diag/pw.config.ts view.spec.ts \
    --grep "the section plane cuts" --repeat-each=10 --reporter=list || true
  mv dist "$from"
done
