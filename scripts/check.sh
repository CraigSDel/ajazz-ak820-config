#!/usr/bin/env bash
# Runs every check that a change needs, and prints only totals and failures.
# Needs Node 22+ and installed dependencies: `npm ci`, then
# `npm rebuild canvas --ignore-scripts=false` for the tests.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

LOGS=.run/checks
GOLDEN=src/__tests__/fixtures/wire-golden.json
MAX_FAILURE_LINES=40
FAILURES='FAIL|Error:|ERROR|error TS|━━|^  [×✖]'
TOTALS='^ +Tests .*|^Checked .*|built in .*'
export NO_COLOR=1

if [[ ! -x node_modules/.bin/biome ]]; then
  echo "Dependencies are not installed. Run: npm ci && npm rebuild canvas --ignore-scripts=false" >&2
  exit 2
fi

rm -rf "$LOGS"
mkdir -p "$LOGS"

# The checks do not depend on each other, so they run at the same time.
npm run test:coverage >"$LOGS/tests.log" 2>&1 &
tests=$!
npm run lint >"$LOGS/lint.log" 2>&1 &
lint=$!
npm run format:check >"$LOGS/format.log" 2>&1 &
format=$!
npm run build >"$LOGS/build.log" 2>&1 &
build=$!
node scripts/find-leftovers.mjs >"$LOGS/leftovers.log" 2>&1 &
leftovers=$!

failed=0

# report NAME PID: waits for a check, then prints its totals or failures.
report() {
  local name=$1 log="$LOGS/$1.log"
  if wait "$2"; then
    echo "PASS $name: $(grep -oE "$TOTALS" "$log" | tail -1 | sed 's/^ *//')"
    return
  fi
  failed=1
  echo "FAIL $name, full log in $log"
  grep -m "$MAX_FAILURE_LINES" -E "$FAILURES" "$log" || tail -20 "$log"
}

report tests "$tests"
report lint "$lint"
report format "$format"
report build "$build"
report leftovers "$leftovers"

if ! git diff --quiet HEAD -- "$GOLDEN"; then
  echo "NOTE $GOLDEN changed: the app now sends different bytes to the keyboard."
fi
exit "$failed"
