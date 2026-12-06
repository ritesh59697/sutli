// Turns one recorded take of pitch-script.md into the per-scene clips, durations and word-timed
// captions that the recorder, merge.mjs and captions.mjs use (the same files voice.py writes for Kokoro).
//   1. cleans the voice (rumble, noise, level, long pauses), settings in voice.json "take";
//   2. transcribes it with whisper.cpp for word times;
//   3. lines the script's words up with what Whisper heard (so captions show the script's spelling at the
//      times the words were said; words Whisper misses get times between their neighbours);
//   4. cuts one clip per scene at the script part boundaries.
// Inputs (env): OUT_DIR, TAKE (audio file), SCENES (scene list with "part" numbers), WHISPER_MODEL.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const env = (k) => { if (!process.env[k]) throw new Error(`Set ${k}`); return process.env[k]; };
const OUT = env("OUT_DIR"), TAKE = env("TAKE"), MODEL = env("WHISPER_MODEL");
const here = (f) => new URL(`./${f}`, import.meta.url).pathname;
const { scenes } = JSON.parse(readFileSync(here(env("SCENES")), "utf8"));
const cfg = JSON.parse(readFileSync(here("voice.json"), "utf8"));
const t = cfg.take, capCfg = cfg.captions;
const AUDIO = join(OUT, "audio");
mkdirSync(AUDIO, { recursive: true });
const ff = (...a) => execFileSync("ffmpeg", ["-y", "-v", "error", ...a]);

// 1. Clean: high-pass and denoise; shorten every pause longer than t.maxPauseS to t.keepPauseS (found with
// silencedetect on the denoised voice, before any gain lifts the room noise); then compress and set loudness.
const clean = join(OUT, "take-clean.wav"), den = join(OUT, "take-denoised.wav");
ff("-i", TAKE, "-af", `highpass=f=${t.highpassHz},afftdn=nf=${t.noiseFloorDb}`, "-ar", String(cfg.sampleRate), "-ac", "2", den);
const cuts = []; // the middle of each long pause, removed
for (const m of spawnSync("ffmpeg", ["-hide_banner", "-i", den, "-af", `silencedetect=n=${t.silenceDb}dB:d=${t.maxPauseS}`, "-f", "null", "-"], { encoding: "utf8" }).stderr.matchAll(/silence_end: ([\d.]+) \| silence_duration: ([\d.]+)/g)) {
  const end = Number(m[1]), dur = Number(m[2]), keep = t.keepPauseS / 2;
  cuts.push([end - dur + keep, end - keep]);
}
const drop = cuts.map(([a, b]) => `between(t,${a.toFixed(3)},${b.toFixed(3)})`).join("+") || "0";
ff("-i", den, "-af", [`aselect='not(${drop})'`, "asetpts=N/SR/TB",
  `acompressor=threshold=${t.compThresholdDb}dB:ratio=${t.compRatio}:attack=5:release=120:makeup=1`,
  `loudnorm=I=${t.lufs}:TP=-1.5:LRA=7`].join(","), "-ar", String(cfg.sampleRate), "-ac", "2", clean);
console.log(`shortened ${cuts.length} pauses by ${cuts.reduce((s, [a, b]) => s + b - a, 0).toFixed(1)}s`);

// 2. Word times from whisper.cpp (one word per segment).
const w16 = join(OUT, "take16.wav");
ff("-i", clean, "-ar", "16000", "-ac", "1", w16);
execFileSync("whisper-cli", ["-m", MODEL, "-f", w16, "-l", "en", "-ml", "1", "-sow", "-oj", "-of", join(OUT, "take-words"), "-np"], { stdio: "ignore" });
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const heard = JSON.parse(readFileSync(join(OUT, "take-words.json"), "utf8")).transcription
  .map((s) => ({ w: norm(s.text), from: s.offsets.from / 1000, to: s.offsets.to / 1000 })).filter((x) => x.w);

// 3. Script words, part by part (the quoted lines under each "## N." heading).
const md = readFileSync(here("pitch-script.md"), "utf8");
const parts = {};
for (const block of md.split(/^## /m).slice(1)) {
  const n = Number(/^(\d+)\./.exec(block)?.[1]);
  if (n) parts[n] = block.split("\n").filter((l) => l.startsWith("> ")).map((l) => l.slice(2)).join(" ");
}
const script = []; // { text, part }
for (const s of scenes) for (const w of (parts[s.part] ?? "").split(/\s+/).filter(Boolean)) script.push({ text: w, part: s.part });
const sim = (a, b) => { // 0..1, from edit distance
  if (!a || !b) return 0;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[a.length][b.length] / Math.max(a.length, b.length);
};
// Global alignment (Needleman-Wunsch): a match scores by similarity, gaps cost a little.
const A = script.map((x) => norm(x.text)), B = heard.map((x) => x.w), GAP = -0.4;
const S = Array.from({ length: A.length + 1 }, (_, i) => Float64Array.from({ length: B.length + 1 }, (_, j) => (i + j) * GAP));
for (let i = 1; i <= A.length; i++) for (let j = 1; j <= B.length; j++) {
  const m = sim(A[i - 1], B[j - 1]);
  S[i][j] = Math.max(S[i - 1][j - 1] + (m >= 0.5 ? m : -0.6), S[i - 1][j] + GAP, S[i][j - 1] + GAP);
}
const times = new Array(A.length).fill(null);
for (let i = A.length, j = B.length; i > 0 && j > 0;) {
  const m = sim(A[i - 1], B[j - 1]);
  if (S[i][j] === S[i - 1][j - 1] + (m >= 0.5 ? m : -0.6)) { if (m >= 0.5) times[i - 1] = [heard[j - 1].from, heard[j - 1].to]; i--; j--; }
  else if (S[i][j] === S[i - 1][j] + GAP) i--;
  else j--;
}
const matched = times.filter(Boolean).length;
for (let i = 0; i < times.length; i++) if (!times[i]) { // between the nearest matched neighbours, spread evenly
  let a = i - 1; while (a >= 0 && !times[a]) a--;
  let b = i + 1; while (b < times.length && !times[b]) b++;
  const lo = a >= 0 ? times[a][1] : 0, hi = b < times.length ? times[b][0] : lo + 0.4 * (b - i);
  const k = (i - a) / (b - a);
  times[i] = [lo + (hi - lo) * k, lo + (hi - lo) * Math.min(1, k + 1 / (b - a))];
}
// Whisper's word starts wander by about a quarter second. Where the voice starts after a pause, the audio
// itself says exactly when: snap the nearest word start to each onset (silencedetect on the clean take).
const onsets = [...spawnSync("ffmpeg", ["-hide_banner", "-i", clean, "-af", `silencedetect=n=${t.onsetDb}dB:d=${t.onsetGapS}`, "-f", "null", "-"], { encoding: "utf8" })
  .stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
let snapped = 0;
for (const o of onsets) {
  let best = -1;
  times.forEach((tm, i) => { if (Math.abs(tm[0] - o) <= t.snapWithinS && (best < 0 || Math.abs(tm[0] - o) < Math.abs(times[best][0] - o))) best = i; });
  if (best < 0 || (best > 0 && times[best - 1][0] >= o)) continue;
  times[best][0] = o; snapped++;
  if (best > 0 && times[best - 1][1] > o) times[best - 1][1] = o;
}
console.log(`aligned ${matched}/${A.length} script words to the recording; ${snapped} starts snapped to voice onsets`);
// Words said after the script ends (a closing "Thank you") join the last part.
const lastEnd = times.at(-1)[1];
const extra = heard.filter((h) => h.from > lastEnd + 0.05);
const lastPart = scenes.at(-1).part;
for (const h of extra) { script.push({ text: h.w[0].toUpperCase() + h.w.slice(1), part: lastPart }); times.push([h.from, h.to]); }
if (extra.length) script.at(-1).text += ".";

// 4. One clip per scene: from just before its first word to just after its last, captions relative to the clip.
function cues(words) { // same phrase rules as voice.py: break at sentence ends, at a comma past minWords, at maxWords
  const out = []; let cur = [];
  words.forEach((w, i) => {
    cur.push(w);
    const brk = words.findIndex((x, j) => j > i && /[.!?;:,]$/.test(x[0]));
    const shortTail = (brk < 0 ? words.length - 1 : brk) - i < Math.floor(capCfg.minWords / 2) + 1;
    if ((cur.length >= capCfg.maxWords && !shortTail) || i === words.length - 1 || /[.!?;:]$/.test(w[0]) || (/,$/.test(w[0]) && cur.length >= capCfg.minWords)) {
      out.push({ text: cur.map((x) => x[0]).join(" "), start: cur[0][1], end: cur.at(-1)[2], words: cur }); cur = [];
    }
  });
  return out;
}
// Loudness of the clean take every 10 ms (50 ms RMS), to put cuts in the quietest spot of a pause:
// Whisper's word starts are a quarter second out, so cutting at them clips the neighbouring words.
const ER = 16000, HOP = 160;
const pcm = new Float32Array(Uint8Array.from(execFileSync("ffmpeg", ["-v", "error", "-i", clean, "-ac", "1", "-ar", String(ER), "-f", "f32le", "-"], { maxBuffer: 1 << 30 })).buffer);
const energy = [];
for (let i = 0, acc = 0, win = 800; i < pcm.length; i += HOP) {
  acc = 0; for (let j = Math.max(0, i - win / 2); j < Math.min(pcm.length, i + win / 2); j++) acc += pcm[j] * pcm[j];
  energy.push(acc / win);
}
const quietest = (from, to) => { // seconds, in take time
  let best = Math.round(from * 100);
  for (let k = best; k <= Math.round(to * 100) && k < energy.length; k++) if (energy[k] < energy[best]) best = k;
  return best / 100;
};
const durations = {}, captions = {};
for (const s of scenes) {
  let idx = script.map((x, i) => (x.part === s.part ? i : -1)).filter((i) => i >= 0);
  const from = Math.max(0, times[idx[0]][0] - t.padBeforeS), to = times[idx.at(-1)][1] + t.padAfterS;
  // Sentences listed in the scene's "drop" are cut from the clip: from the dropped first word's start to
  // the next kept word's start, so the pause before the drop stays and the voice runs on naturally.
  const holes = []; // [a, b] in take time
  for (const phrase of s.drop ?? []) {
    const want = phrase.split(/\s+/).map(norm).filter(Boolean);
    const at = idx.findIndex((_, k) => want.every((w, j) => norm(script[idx[k + j]]?.text ?? "") === w));
    if (at < 0 || at + want.length >= idx.length) throw new Error(`scene ${s.id}: drop "${phrase}" not found mid-part`);
    // Each edge in the quietest spot from t.cutSearchS before the word Whisper places there to just after it.
    const edge = (w) => quietest(times[w][0] - t.cutSearchS, times[w][0] + t.cutAfterS);
    holes.push([edge(idx[at]), edge(idx[at + want.length])]);
    console.log(`${s.id}: cut ${holes.at(-1).map((x) => x.toFixed(2)).join("–")}s of the take`);
    idx = idx.filter((_, k) => k < at || k >= at + want.length);
  }
  const keep = [[from, to]];
  for (const [a, b] of holes) { const last = keep.pop(); keep.push([last[0], a], [b, last[1]]); }
  const shift = (x) => x - from - holes.filter(([a, b]) => b <= x).reduce((sum, [a, b]) => sum + b - a, 0);
  // Each kept piece fades in and out over t.joinFadeS so a join never clicks, then the pieces are joined.
  const f = t.joinFadeS, graph = keep.map(([a, b], k) =>
    `[0:a]atrim=${a.toFixed(3)}:${b.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=${k ? f : 0.04},afade=t=out:st=${(b - a - f).toFixed(3)}:d=${f}[p${k}]`);
  graph.push(`${keep.map((_, k) => `[p${k}]`).join("")}concat=n=${keep.length}:v=0:a=1[out]`);
  ff("-i", clean, "-filter_complex", graph.join(";"), "-map", "[out]", join(AUDIO, `${s.id}.wav`));
  durations[s.id] = keep.reduce((sum, [a, b]) => sum + b - a, 0);
  captions[s.id] = cues(idx.map((i) => [script[i].text, +shift(times[i][0]).toFixed(3), +shift(times[i][1]).toFixed(3)]));
  console.log(`${s.id.padEnd(8)} part ${s.part}  ${durations[s.id].toFixed(2)}s  ${captions[s.id].length} captions`);
}
writeFileSync(join(AUDIO, "durations.json"), JSON.stringify(durations, null, 2));
writeFileSync(join(AUDIO, "captions.json"), JSON.stringify(captions, null, 2));
console.log("total voice", Object.values(durations).reduce((a, b) => a + b, 0).toFixed(1), "s");
