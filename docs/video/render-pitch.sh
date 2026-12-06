#!/usr/bin/env bash
# Renders the pitch with the founder's recorded voice: voice-take.mjs cleans and cuts takes/pitch.m4a into
# scenes with word-timed captions (Whisper), record.mjs captures the live site to that timing, then merge,
# burned-in captions (captions.mjs) and the music bed (music.py, mix-music.mjs). Output: sutli-pitch-voice.mp4.
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(git rev-parse --show-toplevel)"
CFG="$ROOT/sutli.config.json"
export SCENES="${SCENES:-pitch-voice.json}" TAKE="${TAKE:-takes/pitch.m4a}"
export WHISPER_MODEL="${WHISPER_MODEL:?Set WHISPER_MODEL to a whisper.cpp ggml model file}"
export SITE_URL="${SITE_URL:-$(node -p "require('$CFG').siteUrl")}"
export REPO_URL="${REPO_URL:-$(node -p "require('$CFG').repoUrl")}"
export EXPLORER_TX="${EXPLORER_TX:?Set EXPLORER_TX to the explorer.solana.com URL of the fill transaction}"
export OUT_DIR="${OUT_DIR:-$PWD/out-pitch}" OUT_FILE="${OUT_FILE:-$PWD/sutli-pitch-voice.mp4}"
export VIEW_W="${VIEW_W:-1440}" VIEW_H="${VIEW_H:-810}" OUT_W="${OUT_W:-1920}" OUT_H="${OUT_H:-1080}"
export LOUDNESS_LUFS="${LOUDNESS_LUFS:--19}" FPS="${FPS:-30}" LEAD_MS="${LEAD_MS:-250}" TAIL_MS="${TAIL_MS:-450}"
export KOKORO_PY="${KOKORO_PY:-$HOME/dev/sluice/docs/video/.venv/bin/python}"

mkdir -p "$OUT_DIR"
node voice-take.mjs
node record.mjs
node merge.mjs
node captions.mjs
node mix-music.mjs
ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT_FILE" | xargs printf "Wrote $OUT_FILE (%.1fs)\n"
