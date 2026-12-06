// Lays the music bed (music.py) under the finished video: the music sits at voice.json music.bedLufs and
// ducks further whenever the voice speaks (sidechain), then the mix is set to LOUDNESS_LUFS.
// Inputs (env): OUT_FILE, OUT_DIR, LOUDNESS_LUFS, KOKORO_PY (python with numpy and soundfile).
import { readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const env = (k) => { if (!process.env[k]) throw new Error(`Set ${k}`); return process.env[k]; };
const FILE = env("OUT_FILE"), OUT = env("OUT_DIR"), PY = env("KOKORO_PY");
const m = JSON.parse(readFileSync(new URL("./voice.json", import.meta.url), "utf8")).music;
const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", FILE], { encoding: "utf8" }));
const bed = join(OUT, "music.wav");
execFileSync(PY, [new URL("./music.py", import.meta.url).pathname, String(dur), bed], { stdio: "inherit" });
const tmp = FILE.replace(/\.mp4$/, ".music.mp4");
const filter = [
  `[1:a]loudnorm=I=${m.bedLufs}:TP=-6,aresample=48000[bed]`,
  `[0:a]asplit=2[voice][key]`,
  `[bed][key]sidechaincompress=threshold=${m.duckThreshold}:ratio=${m.duckRatio}:attack=${m.duckAttackMs}:release=${m.duckReleaseMs}[ducked]`,
  `[voice][ducked]amix=inputs=2:normalize=0,loudnorm=I=${env("LOUDNESS_LUFS")}:TP=-1.5:LRA=11,aresample=48000[a]`,
].join(";");
const r = spawnSync("ffmpeg", ["-y", "-v", "error", "-i", FILE, "-i", bed, "-filter_complex", filter, "-map", "0:v", "-map", "[a]",
  "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", tmp], { stdio: "inherit" });
if (r.status !== 0) process.exit(r.status ?? 1);
renameSync(tmp, FILE);
console.log("music mixed under the voice");
