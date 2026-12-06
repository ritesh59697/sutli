#!/usr/bin/env bash
# Renders the Sutli pitch video from the live site: Kokoro narration (voice.py), Playwright capture
# (record.mjs), then ffmpeg (merge.mjs). Kokoro's venv is the one set up for the Sluice video
# (KOKORO_PY overrides it). Playwright comes from this folder's node_modules.
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(git rev-parse --show-toplevel)"
CFG="$ROOT/sutli.config.json"
export SITE_URL="${SITE_URL:-https://sutli-app.vercel.app}"
export REPO_URL="${REPO_URL:-$(node -p "require('$CFG').repoUrl")}"
# Jupiter's fill of the real mainnet order (README proof table); explorer.solana.com loads headless, Solscan does not.
export EXPLORER_TX="${EXPLORER_TX:?Set EXPLORER_TX to the explorer.solana.com URL of the fill transaction}"
export OUT_DIR="${OUT_DIR:-$PWD/out}" OUT_FILE="${OUT_FILE:-$PWD/sutli-pitch.mp4}"
export VIEW_W="${VIEW_W:-1440}" VIEW_H="${VIEW_H:-810}" OUT_W="${OUT_W:-1920}" OUT_H="${OUT_H:-1080}"
export LOUDNESS_LUFS="${LOUDNESS_LUFS:--16}" FPS="${FPS:-30}" LEAD_MS="${LEAD_MS:-400}" TAIL_MS="${TAIL_MS:-900}"
PY="${KOKORO_PY:-$HOME/dev/sluice/docs/video/.venv/bin/python}"

mkdir -p "$OUT_DIR/audio"
"$PY" voice.py 2>&1 | grep -vE "Warning|warn\(|super\(\).__init__|WeightNorm" || true
[ -s "$OUT_DIR/audio/durations.json" ] || { echo "Narration failed" >&2; exit 1; }
echo "Recording $SITE_URL"
node record.mjs
echo "Merging"
node merge.mjs
node captions.mjs
ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT_FILE" | xargs printf "Wrote $OUT_FILE (%.1fs)\n"
