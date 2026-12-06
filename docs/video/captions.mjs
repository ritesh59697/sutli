// Burns the captions into the merged video after the fact, at the exact times the words are heard:
// each scene's narration starts at (scene start - first scene start) + LEAD_MS in the output (merge.mjs),
// and voice.py gives every word's time inside its clip. Each phrase stays up until the next one, and
// the word being spoken is highlighted. Rendered as transparent PNGs (one per word) and overlaid by ffmpeg,
// so the recording's own timing can't shift them. Style: the site's caption band, from its tokens.
// Inputs (env): OUT_DIR, OUT_FILE, OUT_W, OUT_H, FPS, LEAD_MS, TAIL_MS. Reads timeline.json and audio/captions.json.
import { chromium } from "playwright";
import { readFileSync, writeFileSync, mkdirSync, rmSync, renameSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const env = (k) => { if (!process.env[k]) throw new Error(`Set ${k}`); return process.env[k]; };
const OUT = env("OUT_DIR"), FILE = env("OUT_FILE"), OW = Number(env("OUT_W")), OH = Number(env("OUT_H"));
const LEAD = Number(env("LEAD_MS")) / 1000, TAIL = Number(env("TAIL_MS")) / 1000, FPS = env("FPS");
const timeline = JSON.parse(readFileSync(join(OUT, "timeline.json"), "utf8"));
const captions = JSON.parse(readFileSync(join(OUT, "audio", "captions.json"), "utf8"));
const css = readFileSync(new URL("../../web/src/styles.css", import.meta.url), "utf8");
const root = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")) + 1);
const fonts = [...readFileSync(new URL("../../web/index.html", import.meta.url), "utf8").matchAll(/<link[^>]+fonts\.(googleapis|gstatic)[^>]*>/g)].map((m) => m[0]).join("");

// Absolute states: [start, text words, index of the highlighted word]. Between phrases the band clears.
const t0 = timeline[0].start, end = timeline.at(-1).end - t0;
const states = [];
for (const s of timeline) {
  const base = s.start - t0 + LEAD, list = captions[s.id] || [];
  list.forEach((c, ci) => {
    if (!c.words) throw new Error(`captions.json has no word times for ${s.id}: re-run voice.py`);
    const words = c.words.map((w) => w[0]);
    const phraseEnd = ci + 1 < list.length ? base + list[ci + 1].start : base + c.end + TAIL / 2;
    c.words.forEach((w, wi) => states.push({ at: base + w[1], words, on: wi }));
    states.push({ at: phraseEnd, words: null }); // overwritten by the next phrase if it starts at once
  });
}
states.sort((a, b) => a.at - b.at);
const tl = []; // collapse same-time entries, keeping the last (the next phrase wins over a clear)
for (const st of states) { if (tl.length && Math.abs(tl.at(-1).at - st.at) < 1e-3) tl[tl.length - 1] = st; else tl.push(st); }

const dir = join(OUT, "captions");
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: OW, height: OH } });
await page.setContent(`<!doctype html><html><head><meta charset="utf-8">${fonts}<style>${root}
  html,body{margin:0;background:transparent}
  #c{position:fixed;left:50%;bottom:${Math.round(OH * 0.035)}px;transform:translateX(-50%);max-width:78%;padding:${Math.round(OH * 0.015)}px ${Math.round(OH * 0.028)}px;
    border-radius:${Math.round(OH * 0.015)}px;background:var(--band-ground);color:var(--band-text);font:500 ${Math.round(OH * 0.03)}px/1.35 var(--sans),sans-serif;text-align:center}
  #c b{font-weight:500}#c b.on{background:var(--accent);color:var(--accent-fg);border-radius:6px;box-shadow:0 0 0 4px var(--accent)}</style></head><body><div id="c"></div></body></html>`, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
const blank = join(dir, "blank.png");
await page.evaluate(() => { document.getElementById("c").style.display = "none"; });
await page.screenshot({ path: blank, omitBackground: true });
const list = [];
let n = 0;
for (const st of tl) {
  let file = blank;
  if (st.words) {
    file = join(dir, `${String(++n).padStart(4, "0")}.png`);
    await page.evaluate(([words, on]) => {
      const c = document.getElementById("c");
      c.style.display = "";
      c.innerHTML = words.map((w, i) => `<b class="${i === on ? "on" : ""}">${w.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</b>`).reduce((out, w, i) => out + (i && !/^['’]/.test(words[i]) ? " " : "") + w, ""); // "Sutli" + "'s" has no space
    }, [st.words, st.on]);
    await page.screenshot({ path: file, omitBackground: true });
  }
  list.push({ at: st.at, file });
}
await browser.close();

// Concat list: blank until the first word, then each state until the next one, to the end of the video.
const lines = ["ffconcat version 1.0"];
const add = (file, dur) => { if (dur > 0) lines.push(`file '${file}'`, `duration ${dur.toFixed(3)}`); };
add(blank, list[0].at);
list.forEach((s, i) => add(s.file, (i + 1 < list.length ? list[i + 1].at : end) - s.at));
lines.push(`file '${list.at(-1).file}'`);
writeFileSync(join(dir, "list.ffconcat"), lines.join("\n") + "\n");

const tmp = FILE.replace(/\.mp4$/, ".captioned.mp4");
const r = spawnSync("ffmpeg", ["-y", "-v", "error", "-i", FILE, "-f", "concat", "-safe", "0", "-i", join(dir, "list.ffconcat"),
  "-filter_complex", `[1:v]fps=${FPS},format=rgba[c];[0:v][c]overlay=0:0:eof_action=pass:format=auto,format=yuv420p[v]`,
  "-map", "[v]", "-map", "0:a", "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-c:a", "copy", "-movflags", "+faststart", tmp], { stdio: "inherit" });
if (r.status !== 0) process.exit(r.status ?? 1);
renameSync(tmp, FILE);
console.log(`captions: ${n} word states burned in`);
