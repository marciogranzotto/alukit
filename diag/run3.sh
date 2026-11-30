#!/bin/sh
# Diagnosis only (branch diag/ci-e2e): the affected tests, 10 times each, on one host, for each
# pair of app and tests. "old" is main at 105bcb9, "new" the fix branch's commit given. Each
# pair's results follow its "== CASE <app>-app <tests>-tests" line.
set -eu

NEW=$1
OLD=105bcb9
OLD_TESTS="A5 by pointer|N3: at 1440 px|the section plane cuts|m11, n1"
NEW_TESTS="$OLD_TESTS|once the default bar arms|has left the view|under a resting pointer"

sha() { if [ "$1" = new ]; then echo "$NEW"; else echo "$OLD"; fi; }

for v in old new; do
  git checkout -q "$(sha $v)" -- src
  pnpm build > /dev/null
  mv dist "dist-$v"
done

for pair in $2; do
  app=${pair%%/*}
  tests=${pair##*/}
  # The server runs from src, so it has to be the same version as the built app.
  git checkout -q "$(sha "$app")" -- src
  git checkout -q "$(sha "$tests")" -- tests/e2e
  if [ "$tests" = new ]; then names=$NEW_TESTS; else names=$OLD_TESTS; fi
  mv "dist-$app" dist
  echo "== CASE $app-app $tests-tests"
  pnpm exec playwright test --grep "$names" --repeat-each=10 --reporter=list || true
  mv dist "dist-$app"
done
