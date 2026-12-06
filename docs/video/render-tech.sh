#!/usr/bin/env bash
# Renders the technical walkthrough: proofs (proofs.sh), Kokoro narration of tech.json (voice.py),
# Playwright capture of code scenes and the mainnet transactions (tech.mjs), then ffmpeg (merge.mjs).
# Writes to out-tech/ and sutli-technical.mp4, so the pitch's out/ and sutli-pitch.mp4 stay untouched.
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(git rev-parse --show-toplevel)"
export SCENES="${SCENES:-tech.json}"
export REPO_URL="${REPO_URL:-$(node -p "require('$ROOT/sutli.config.json').repoUrl")}"
export OUT_DIR="${OUT_DIR:-$PWD/out-tech}" OUT_FILE="${OUT_FILE:-$PWD/sutli-technical.mp4}"
export VIEW_W="${VIEW_W:-1440}" VIEW_H="${VIEW_H:-810}" OUT_W="${OUT_W:-1920}" OUT_H="${OUT_H:-1080}"
export LOUDNESS_LUFS="${LOUDNESS_LUFS:--16}" FPS="${FPS:-30}" LEAD_MS="${LEAD_MS:-400}" TAIL_MS="${TAIL_MS:-900}"
PY="${KOKORO_PY:-$HOME/dev/sluice/docs/video/.venv/bin/python}"

mkdir -p "$OUT_DIR/audio"
[ -n "${SKIP_PROOFS:-}" ] && [ -s "$OUT_DIR/proof/simpin.txt" ] || ./proofs.sh
"$PY" voice.py 2>&1 | grep -vE "Warning|warn\(|super\(\).__init__|WeightNorm" || true
[ -s "$OUT_DIR/audio/durations.json" ] || { echo "Narration failed" >&2; exit 1; }
node tech.mjs
node merge.mjs
node captions.mjs
ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT_FILE" | xargs printf "Wrote $OUT_FILE (%.1fs)\n"
