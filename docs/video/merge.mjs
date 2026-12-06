// Lays each scene's narration over the recording at the scene's start time, trims the
// pre-roll, scales to the output size and writes H.264/AAC.
// Inputs (env, set by render.sh): OUT_DIR, OUT_FILE, OUT_W, OUT_H, FPS, LEAD_MS, LOUDNESS_LUFS.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const env = (k) => { if (!process.env[k]) throw new Error(`Set ${k}`); return process.env[k]; };
const OUT = env("OUT_DIR");
const timeline = JSON.parse(readFileSync(join(OUT, "timeline.json"), "utf8"));
const lead = Number(env("LEAD_MS"));
// The recording's clock can run a little ahead of the recorder's: when record/tech wrote sync.json, find
// its black-to-white flash in the video and shift the cut so video time matches the recorder's clock.
let offset = 0;
if (existsSync(join(OUT, "sync.json"))) {
  const { flashAt } = JSON.parse(readFileSync(join(OUT, "sync.json"), "utf8"));
  const probe = spawnSync("ffmpeg", ["-v", "info", "-i", join(OUT, "screen.webm"), "-t", String(flashAt + 5), "-vf", "blackdetect=d=0.3:pix_th=0.1", "-an", "-f", "null", "-"], { encoding: "utf8" });
  const m = /black_end:([\d.]+)/.exec(probe.stderr);
  if (!m) throw new Error("sync flash not found in screen.webm");
  offset = Number(m[1]) - flashAt;
  console.log(`video clock offset ${offset.toFixed(3)}s`);
}
const t0 = timeline[0].start + offset;
const end = timeline.at(-1).end + offset;

const args = ["-y", "-v", "error", "-ss", String(t0), "-to", String(end), "-i", join(OUT, "screen.webm")];
const mix = [];
timeline.forEach((s, i) => {
  args.push("-i", join(OUT, "audio", `${s.id}.wav`));
  const ms = Math.round((s.start + offset - t0) * 1000 + lead);
  mix.push(`[${i + 1}:a]aresample=48000,adelay=${ms}:all=1[a${i}]`);
});
const filter = [
  `[0:v]scale=${env("OUT_W")}:${env("OUT_H")}:flags=lanczos,fps=${env("FPS")},format=yuv420p[v]`,
  ...mix,
  `${timeline.map((_, i) => `[a${i}]`).join("")}amix=inputs=${timeline.length}:normalize=0,loudnorm=I=${env("LOUDNESS_LUFS")}:TP=-1.5:LRA=11,aresample=48000,apad,atrim=0:${(end - t0).toFixed(3)}[a]`,
];
args.push("-filter_complex", filter.join(";"), "-map", "[v]", "-map", "[a]",
  "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
  env("OUT_FILE"));
const r = spawnSync("ffmpeg", args, { stdio: "inherit" });
process.exit(r.status ?? 1);
