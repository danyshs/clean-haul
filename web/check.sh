#!/bin/sh
cd "$(dirname "$0")" || exit 1

red() { printf '\033[31m%s\033[0m\n' "$1"; }
grn() { printf '\033[32m%s\033[0m\n' "$1"; }

src_files=$(find src tests -name '*.ts' -o -name '*.tsx' -o -name '*.sql' | wc -l | tr -d ' ')
printf 'gate: checking %s source files\n' "$src_files"
if [ "$src_files" -lt 10 ]; then
  red "gate: FAIL — expected at least 10 source files, found $src_files (glob may be empty)"
  exit 1
fi

# run the pinned local binaries, never bunx: a bunx resolution can fall back
# to fetching an unrelated same-named package from npm (seen with "tsc"),
# and a gate must not depend on registry resolution.
tsc_out="$(./node_modules/.bin/tsc --noEmit 2>&1)"
tsc_rc=$?
if [ "$tsc_rc" -ne 0 ] || [ -n "$tsc_out" ]; then
  red "gate: FAIL — typecheck exited $tsc_rc and output must be empty:"
  printf '%s\n' "$tsc_out"
  exit 1
fi
grn "gate: typecheck clean (no output)"

test_out="$(bun test 2>&1)"
test_rc=$?
printf '%s\n' "$test_out" | tail -n 3
pass_line="$(printf '%s\n' "$test_out" | grep -E '^ *[0-9]+ pass' | tail -n 1)"
fail_line="$(printf '%s\n' "$test_out" | grep -E '^ *[1-9][0-9]* (fail|skip|error)' | tail -n 1)"
if [ "$test_rc" -ne 0 ]; then
  red "gate: FAIL — bun test exited $test_rc"
  printf '%s\n' "$test_out" | tail -n 25
  exit 1
fi
if [ -z "$pass_line" ]; then
  red "gate: FAIL — no 'N pass' line in bun test output (run may have found no tests)"
  exit 1
fi
if [ -n "$fail_line" ]; then
  red "gate: FAIL — non-zero fail/skip/error count: $fail_line"
  exit 1
fi
pass_count="$(printf '%s' "$pass_line" | grep -Eo '[0-9]+' | tail -n 1)"
if [ "$pass_count" -lt 80 ]; then
  red "gate: FAIL — only $pass_count tests passed; expected at least 80 (an emptied run cannot look green)"
  exit 1
fi
grn "gate: $pass_line across $src_files source files"

for f in src/lib/offline.ts src/lib/api.ts src/hooks/usePolling.ts \
  src/app.tsx src/entry-client.tsx public/manifest.webmanifest public/sw.js public/favicon.svg \
  src/pages/driver.tsx src/pages/plant.tsx src/pages/property.tsx src/pages/board.tsx \
  src/worker/index.ts \
  src/components/StateBadge.tsx src/components/DebugBar.tsx src/components/SaveRetry.tsx \
  src/components/ServiceWorkerRegister.tsx src/components/WhatsAppQRCard.tsx .env.example \
  ../site/index.html ../site/styles.css ../site/qr-app.svg ../site/qr-whatsapp.svg ../site/favicon.svg ../site/.assetsignore; do
  if [ ! -e "$f" ]; then
    red "gate: FAIL — missing expected file: $f"
    exit 1
  fi
done
grn "gate: all surface and site files present"

css_out="$(bun run build:css 2>&1)"
css_rc=$?
if [ "$css_rc" -ne 0 ] || printf '%s' "$css_out" | grep -qiE 'error|✖|✘|failed'; then
  red "gate: FAIL — tailwind build output is not clean (exit $css_rc):"
  printf '%s\n' "$css_out" | tail -n 20
  exit 1
fi
css_bytes=$(wc -c < public/app.css | tr -d ' ')
if [ "$css_bytes" -lt 1000 ]; then
  red "gate: FAIL — public/app.css is $css_bytes bytes (did the tailwind build really emit?)"
  exit 1
fi
grn "gate: tailwind build clean (public/app.css: $css_bytes bytes)"

vite_out="$(bun run build:ui 2>&1)"
vite_rc=$?
if [ "$vite_rc" -ne 0 ] || ! printf '%s' "$vite_out" | grep -qE 'built in [0-9.]+s|✓ built in'; then
  red "gate: FAIL — vite build never reported success (exit $vite_rc):"
  printf '%s\n' "$vite_out" | tail -n 20
  exit 1
fi
if printf '%s' "$vite_out" | grep -qiE 'error|failed'; then
  red "gate: FAIL — vite build reported an error:"
  printf '%s\n' "$vite_out" | tail -n 20
  exit 1
fi
emitted=$(ls dist 2>/dev/null | wc -l | tr -d ' ')
if [ "$emitted" -lt 3 ]; then
  red "gate: FAIL — dist has only $emitted entries (build may have emitted nothing)"
  exit 1
fi
grn "gate: vite build clean (dist: $emitted entries)"

wrangler_out="$(./node_modules/.bin/wrangler deploy --dry-run --outdir=dist-worker 2>&1)"
wrangler_rc=$?
if [ "$wrangler_rc" -ne 0 ] || ! printf '%s' "$wrangler_out" | grep -q 'Total Upload'; then
  red "gate: FAIL — wrangler dry-run never bundled the worker (exit $wrangler_rc):"
  printf '%s\n' "$wrangler_out" | tail -n 20
  exit 1
fi
if [ ! -e dist-worker/index.js ]; then
  red "gate: FAIL — wrangler dry-run emitted no dist-worker/index.js"
  exit 1
fi
grn "gate: worker bundles under wrangler dry-run"

site_out="$(./node_modules/.bin/wrangler deploy --dry-run -c ../site/wrangler.jsonc --outdir=dist-site 2>&1)"
site_rc=$?
rm -rf dist-site ../site/.wrangler
if [ "$site_rc" -ne 0 ] || ! printf '%s' "$site_out" | grep -q 'Total Upload'; then
  red "gate: FAIL — site wrangler dry-run failed (exit $site_rc):"
  printf '%s\n' "$site_out" | tail -n 20
  exit 1
fi
grn "gate: site bundles under wrangler dry-run"
grn "gate: PASS"
