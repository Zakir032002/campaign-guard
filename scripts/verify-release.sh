#!/usr/bin/env bash
# From the root of a clean checkout. The demo has no install step.
set -euo pipefail
cd "$(dirname "$0")/.."
mode=${1:-check}
case "$mode" in
  demo|check|release) ;;
  *) echo 'Usage: bash scripts/verify-release.sh [demo|check|release]' >&2; exit 2 ;;
esac
node -e 'const [major,minor]=process.versions.node.split(".").map(Number);if(major!==24||minor<12)throw Error("Use Node 24.12 or newer on 24.x")'
node --version
export NO_COLOR=1
unset FORCE_COLOR
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export npm_config_offline=true
if [[ "$mode" != demo ]]; then
  [[ -f day-3-4/node_modules/typescript/bin/tsc ]] || {
    echo 'Install the pinned toolchain with npm --prefix day-3-4 ci --include=dev --ignore-scripts --no-audit --no-fund' >&2
    exit 1
  }
  # The repository launches a binary literally named chromium. Test the real
  # executable, since a distribution can leave a launcher with a missing target.
  if ! chromium --version 2>/dev/null; then
    found=''
    for bin in google-chrome-stable google-chrome chromium-browser; do
      if command -v "$bin" >/dev/null && "$bin" --version >/dev/null 2>&1; then
        found=$(command -v "$bin")
        break
      fi
    done
    [[ -n "$found" ]] || { echo 'No working Chromium or Chrome binary. Browser verification is incomplete.' >&2; exit 1; }
    export CAMPAIGN_GUARD_CHROME="$found"
    printf '%s\n' '#!/usr/bin/env bash' 'exec "$CAMPAIGN_GUARD_CHROME" "$@"' > "$work/chromium"
    chmod 700 "$work/chromium"
    export PATH="$work:$PATH"
    chromium --version
  fi
  if [[ "$mode" == release ]]; then
    ffmpeg -version >/dev/null
    ffprobe -version >/dev/null
  fi
  run_suite() {
    local label="$1" minimum="$2"
    shift 2
    "$@" 2>&1 | tee "$work/$label.log"
    node scripts/check-results.mjs "$work/$label.log" "$minimum" "$label"
  }
  run_suite root 58 npm run check
  run_suite preview 24 npm --prefix day-3-4 run check
  run_suite execution 62 npm --prefix day-5-6 run check
  run_suite scheduling 80 npm --prefix day-7-8 run check
  run_suite operator 64 npm --prefix day-9-10 run check
fi

# Reproject the same capture and compare bytes, then validate the live demo path.
out=day-9-10/.local
npm --prefix day-9-10 run demo
for item in capture.json operator.json operator.html operator.sha256; do
  cp "$out/$item" "$work/$item"
done
npm --prefix day-9-10 run day9
for item in capture.json operator.json operator.html operator.sha256; do
  cmp "$out/$item" "$work/$item"
done
node scripts/check-demo.mjs
if [[ "$mode" == release ]]; then
  npm --prefix day-9-10 run day10
  node scripts/check-demo.mjs --movie
  ffprobe -v error -select_streams v:0 -show_entries stream=duration,nb_frames,width,height,r_frame_rate -of json "$out/Campaign-Guard-Walkthrough.mp4"
  ffmpeg -nostdin -v error -xerror -i "$out/Campaign-Guard-Walkthrough.mp4" -f null -
fi
echo "Completed $mode. Dashboard at $out/operator.html"
