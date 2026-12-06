// Records the technical walkthrough from tech.json: real code excerpts (cut from the repo by text
// anchors, so they follow the code), highlights timed to the narration, proof output from proofs.sh
// and the two mainnet transactions on explorer.solana.com. Scene start times go to timeline.json for merge.mjs.
// Inputs (env, set by render-tech.sh): OUT_DIR, REPO_URL, VIEW_W, VIEW_H, LEAD_MS, TAIL_MS, SCENES.
import { chromium } from "playwright";
import { readFileSync, writeFileSync, readdirSync, renameSync, rmSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const env = (k) => { if (!process.env[k]) throw new Error(`Set ${k} (render-tech.sh does this)`); return process.env[k]; };
const OUT = env("OUT_DIR"), REPO = env("REPO_URL");
const W = Number(env("VIEW_W")), H = Number(env("VIEW_H")), LEAD = Number(env("LEAD_MS")), TAIL = Number(env("TAIL_MS"));
const ROOT = new URL("../../", import.meta.url).pathname;
const { scenes } = JSON.parse(readFileSync(new URL(`./${env("SCENES")}`, import.meta.url), "utf8"));
const durations = JSON.parse(readFileSync(join(OUT, "audio", "durations.json"), "utf8"));
const captions = JSON.parse(readFileSync(join(OUT, "audio", "captions.json"), "utf8"));

// Light theme tokens straight from the site's stylesheet, so the video matches the app.
const css = readFileSync(join(ROOT, "web/src/styles.css"), "utf8");
const lightBlock = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")) + 1);
const tokens = Object.fromEntries([...lightBlock.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const resolveVars = (t) => { for (let i = 0; i < 5; i++) t = t.replace(/var\((--[\w-]+)(?:,[^()]*)?\)/g, (_, k) => tokens[k] ?? ""); return t; };

// ---- code excerpts --------------------------------------------------------------------------
const match = (line, anchor) => (anchor.startsWith("^") ? new RegExp(anchor).test(line) : line.includes(anchor));
function excerpt(file, parts) {
  const lines = readFileSync(join(ROOT, file), "utf8").split("\n");
  return parts.map(([from, to]) => {
    const a = lines.findIndex((l) => match(l, from));
    if (a < 0) throw new Error(`${file}: anchor not found: ${from}`);
    const b = lines.findIndex((l, i) => i >= a && match(l, to));
    if (b < 0) throw new Error(`${file}: end anchor not found after ${from}: ${to}`);
    return lines.slice(a, b + 1).map((text, i) => ({ n: a + i + 1, text }));
  });
}
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const KW = /\b(export|async|function|const|let|return|await|if|else|for|while|new|import|from|type|interface|throw|true|false|null|of|in|do|break|continue)\b/g;
function highlight(src) { // comments, strings, keywords, numbers; one pass so tokens never nest
  const re = /(\/\/.*$|\/\*\*?.*?(\*\/|$)|^\s*\*.*$)|("(?:\\.|[^"])*"|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`)|\b(\d[\d_]*n?)\b|([A-Za-z_$][\w$]*)/g;
  let out = "", last = 0;
  for (const m of src.matchAll(re)) {
    out += esc(src.slice(last, m.index));
    const [t] = m;
    if (m[1]) out += `<i class="c">${esc(t)}</i>`;
    else if (m[3]) out += `<i class="s">${esc(t)}</i>`;
    else if (m[4]) out += `<i class="n">${esc(t)}</i>`;
    else if (t.match(KW)) out += `<i class="k">${t}</i>`;
    else out += esc(t);
    last = m.index + t.length;
  }
  return out + esc(src.slice(last));
}
const block = (file, parts) => `<div class="file">${esc(file)}</div>` + excerpt(file, parts).map((seg) =>
  seg.map(({ n, text }) => `<div class="ln" data-file="${file}" data-n="${n}" data-t="${esc(text).replace(/"/g, "&quot;")}"><b>${n}</b><span>${highlight(text) || " "}</span></div>`).join("")
).join(`<div class="gap">⋯</div>`);

// ---- page -----------------------------------------------------------------------------------
const pageCss = `${lightBlock}
  html,body{margin:0;height:100%;background:var(--ground);color:var(--text);font-family:var(--sans),system-ui,sans-serif}
  .wrap{position:absolute;inset:0;padding:44px 64px 120px;display:flex;flex-direction:column;gap:18px}
  .kick{font:500 15px/1 var(--mono),ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--accent)}
  h2{font:600 40px/1.1 var(--display),system-ui,sans-serif;letter-spacing:-.02em;margin:0}
  .code{flex:1;min-height:0;overflow:hidden;border:1px solid var(--rule);border-radius:14px;background:var(--panel,var(--ground));
    padding:14px 0;font:400 19px/1.5 var(--mono),ui-monospace,monospace;position:relative;font-variant-ligatures:none}
  .file{font:500 14px/1 var(--mono),monospace;color:var(--faint);padding:4px 22px 12px}
  .ln{display:flex;padding:0 22px;transition:background .35s,opacity .35s}
  .ln b{flex:none;width:3.2em;color:var(--faint);font-weight:400;user-select:none}
  .ln span{white-space:pre-wrap;word-break:break-word;padding-left:1.2em;text-indent:-1.2em}
  .code.focus .ln{opacity:.38}.code.focus .ln.on{opacity:1;background:color-mix(in srgb,var(--accent) 11%,transparent)}
  .ln.on b{color:var(--accent)}
  .gap{color:var(--faint);padding:2px 22px 2px calc(22px + 3.2em)}
  i{font-style:normal}.c{color:var(--faint)}.s{color:var(--ok)}.n{color:var(--warn)}.k{color:var(--accent);font-weight:500}
  .term{position:absolute;left:64px;right:64px;bottom:120px;background:var(--band-ground);color:var(--band-text);border-radius:14px;padding:18px 24px;
    font:400 17px/1.55 var(--mono),monospace;font-variant-ligatures:none;white-space:pre-wrap;word-break:break-all;box-shadow:var(--shadow-float);
    transform:translateY(20px);opacity:0;transition:all .4s}
  .term.on{transform:none;opacity:1}.term .p{color:var(--band-muted)}.term .ok{color:color-mix(in srgb,var(--ok) 55%,white)}.term .bad{color:color-mix(in srgb,var(--destructive) 50%,white)}
  .proof{font:400 16px/1.4 var(--mono),monospace;color:var(--muted)}
  .card{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:0 9vw 60px}
  .card h1{font:600 92px/1.02 var(--display),system-ui,sans-serif;letter-spacing:-.035em;margin:22px 0 26px}
  .card p{font-size:30px;line-height:1.4;max-width:32ch;margin:0 0 14px;color:var(--muted)}
  .card .sm{font:400 20px/1.5 var(--mono),monospace;color:var(--faint);max-width:none}
  .hid{opacity:0;transform:translateY(10px)}
  .dg{position:relative;flex:1;min-height:0}
  .node{position:absolute;transform:translate(-50%,-50%);width:200px;padding:16px 18px;border:1.5px solid var(--rule-strong);border-radius:14px;
    background:var(--panel);box-shadow:var(--shadow-card);text-align:center;transition:opacity .5s,transform .5s,border-color .35s,box-shadow .35s}
  .node.hid{transform:translate(-50%,-40%)}
  .node b{display:block;font:600 24px/1.2 var(--display),sans-serif;letter-spacing:-.01em}
  .node span{display:block;margin-top:6px;font:400 14px/1.4 var(--mono),monospace;color:var(--muted)}
  .node.on{border-color:var(--accent);box-shadow:0 0 0 5px var(--accent-soft),var(--shadow-float)}
  .node.on b{color:var(--accent)}
  svg.edges{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
  .edge path{fill:none;stroke:var(--rule-strong);stroke-width:2.5;transition:stroke-dashoffset .9s ease,stroke .35s}
  .edge.hid path{stroke-dashoffset:var(--len)!important;marker-end:none}.edge{transition:opacity .3s}.edge.hid{opacity:1;transform:none}
  .edge.on path{stroke:var(--accent)}
  .edge text{font:500 15px var(--mono),monospace;fill:var(--muted);transition:opacity .5s .4s}.edge.hid text{opacity:0}
  .rcpt{display:flex;gap:18px;margin-top:10px}
  .rc{border:1px solid var(--rule);border-radius:14px;padding:18px 24px;min-width:420px;transition:opacity .5s,transform .5s,border-color .35s}
  .rc .l{font:500 13px/1 var(--mono),monospace;letter-spacing:.06em;text-transform:uppercase;color:var(--faint)}
  .rc .v{font:500 26px/1.3 var(--mono),monospace;margin-top:10px}.rc .ok{color:var(--ok);font:500 17px var(--mono),monospace;margin-top:8px}
  .rc.on{border-color:var(--accent)}`;
const fontLinks = [...readFileSync(join(ROOT, "web/index.html"), "utf8").matchAll(/<link[^>]+fonts\.(googleapis|gstatic)[^>]*>/g)].map((m) => m[0]).join("");

// Elements that a step reveals start hidden; ids come from the scene's own steps.
const hiddenIds = (s) => new Set((s.steps || []).flatMap((st) => st.show || []));
const short = (sig) => `${sig.slice(0, 8)}…${sig.slice(-6)}`;
function sceneHtml(s) {
  const hid = hiddenIds(s), cls = (id) => (hid.has(id) ? " hid" : "");
  if (s.view === "card") return `<div class="card"><span class="kick">${esc(s.kicker)}</span><h1>${esc(s.title)}</h1>
    ${(s.lines || []).map((l) => `<p>${esc(l)}</p>`).join("")}
    ${s.receipts ? `<div class="rcpt">${s.receipts.map((r) => `<div class="rc${cls(r.id)}" data-id="${r.id}"><div class="l">${esc(r.label)}</div>
      <div class="v">${esc(short(new URL(r.url).pathname.split("/").pop()))}</div><div class="ok">✓ ${esc(r.result)}</div></div>`).join("")}</div>` : ""}
    ${(s.small || []).map((l) => `<p class="sm">${esc(l.replace("{repo}", REPO.replace(/^https?:\/\//, "")))}</p>`).join("")}</div>`;
  if (s.view === "diagram") return `<div class="wrap"><span class="kick">${esc(s.kicker)}</span><h2>${esc(s.title)}</h2><div class="dg" id="dg">
    <svg class="edges"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker></defs>${s.edges.map((e) => `<g class="edge${cls(e.id)}" data-id="${e.id}" data-from="${e.from}" data-to="${e.to}"><path marker-end="url(#ah)"/><text>${esc(e.label || "")}</text></g>`).join("")}</svg>
    ${s.nodes.map((n) => `<div class="node${cls(n.id)}" data-id="${n.id}" style="left:${n.x}%;top:${n.y}%"><b>${esc(n.label)}</b><span>${esc(n.sub || "")}</span></div>`).join("")}
    </div></div><script>
    window.__layout = () => { // edges run between node borders; their length drives the draw-in animation
      const dg = document.getElementById("dg"), box = dg.getBoundingClientRect();
      const r = (id) => { const b = dg.querySelector('.node[data-id="' + id + '"]').getBoundingClientRect();
        return { x: b.left - box.left + b.width / 2, y: b.top - box.top + b.height / 2, w: b.width / 2 + 8, h: b.height / 2 + 8 }; };
      const clip = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, k = Math.min(Math.abs(a.w / (dx || 1e-9)), Math.abs(a.h / (dy || 1e-9)));
        return { x: a.x + dx * k, y: a.y + dy * k }; };
      for (const g of dg.querySelectorAll(".edge")) {
        const A = r(g.dataset.from), B = r(g.dataset.to), p = clip(A, B), q = clip(B, A);
        const path = g.querySelector("path"); path.setAttribute("d", "M" + p.x + " " + p.y + "L" + q.x + " " + q.y);
        const len = Math.hypot(q.x - p.x, q.y - p.y); path.style.strokeDasharray = len; path.style.strokeDashoffset = 0; g.style.setProperty("--len", len);
        const t = g.querySelector("text"), mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, vert = Math.abs(q.x - p.x) < Math.abs(q.y - p.y);
        t.setAttribute("x", vert ? mx + 14 : mx); t.setAttribute("y", vert ? my + 5 : my - 12); t.setAttribute("text-anchor", vert ? "start" : "middle");
      }
    };</script>`;
  const extra = s.extra ? `<div style="height:14px"></div>` + block(s.extra.file, s.extra.parts) : "";
  const term = s.term ? `<div class="term" id="term"><span class="p">$ ${esc(s.term.cmd)}</span>\n${termBody(s.term.file)}</div>` : "";
  return `<div class="wrap"><span class="kick">${esc(s.kicker)}</span><h2>${esc(s.title)}</h2>
    <div class="code" id="code">${block(s.file, s.parts)}${extra}</div>
    ${s.proof ? `<div class="proof">✓ ${esc(s.proof)}</div>` : ""}</div>${term}`;
}
function termBody(file) {
  const raw = readFileSync(join(OUT, "proof", file), "utf8").trim();
  // As printed, except long program ids are shortened and the " | "-joined log lines go one per line.
  return esc(raw).replace(/Program (\w{8})\w{24,}/g, "Program $1…").split(/\n| \| /).map((l, i, all) => {
    const line = /^Program /.test(l) ? `    ${l}` : l;
    return /err=null|success$|advanced: true|rejected/.test(l) ? `<span class="ok">${line}</span>`
      : /6001|0x1771|failed|err = /.test(l) ? `<span class="bad">${line}</span>` : line;
  }).join("\n");
}

// ---- recording ------------------------------------------------------------------------------
const browser = await chromium.launch();
const vidDir = join(OUT, "raw");
rmSync(vidDir, { recursive: true, force: true });
mkdirSync(vidDir, { recursive: true });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: "light", recordVideo: { dir: vidDir, size: { width: W, height: H } } });
const page = await ctx.newPage();
const t0 = Date.now();
const now = () => Date.now() - t0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const show = async (s) => {
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8">${fontLinks}<style>${pageCss}</style></head>
    <body>${sceneHtml(s)}</body></html>`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  if (s.view === "diagram") await page.evaluate(() => window.__layout());
};

// When a phrase is spoken: the time of its first word, from voice.py's per-word times (ms into the clip).
const norm = (w) => w.toLowerCase().replace(/[^a-z0-9]/g, "");
function sayAt(id, phrase) { // matched on letters only, since the voice may split a word ("Sutli" + "'s")
  const words = (captions[id] || []).flatMap((c) => c.words).filter((w) => norm(w[0]));
  let text = "", starts = [];
  for (const w of words) { starts.push(text.length); text += norm(w[0]); }
  const at = text.indexOf(norm(phrase));
  if (at < 0) throw new Error(`scene ${id}: "${phrase}" is not in the narration`);
  return words[starts.findLastIndex((p) => p <= at)][1] * 1000;
}
const focus = (anchors, file) => page.evaluate(([anchors, file]) => {
  const code = document.getElementById("code");
  code.classList.toggle("focus", anchors.length > 0);
  const rows = [...code.querySelectorAll(".ln")];
  let first = null;
  for (const r of rows) {
    const on = anchors.some((a) => r.dataset.t.includes(a) && (!file || r.dataset.file === file));
    r.classList.toggle("on", on);
    if (on && !first) first = r;
  }
  if (anchors.length && !first) return `none of ${JSON.stringify(anchors)} found on screen`;
  if (first) { // scroll only when the highlighted line is out of view (excerpt taller than the panel)
    const last = rows.filter((r) => r.classList.contains("on")).at(-1);
    const top = first.offsetTop, bottom = last.offsetTop + last.offsetHeight;
    if (top < code.scrollTop || bottom > code.scrollTop + code.clientHeight)
      code.scrollTo({ top: Math.max(0, top - code.clientHeight * 0.3), behavior: "smooth" });
  }
  return null;
}, [anchors, file]);
// Cards and diagrams: reveal elements and move the accent to the ones being named.
const reveal = (show, on) => page.evaluate(([show, on]) => {
  for (const id of show) { const el = document.querySelector(`[data-id="${id}"]`); if (!el) return `no element ${id}`; el.classList.remove("hid"); }
  if (on) for (const el of document.querySelectorAll("[data-id]")) el.classList.toggle("on", on.includes(el.dataset.id));
  return null;
}, [show, on ?? null]);

// Sync flash: black, then white at a known time. merge.mjs finds the cut in the video and lines the
// recording up with this clock, so scene changes and highlights land on the narration.
await page.setContent(`<body style="margin:0;background:#000"></body>`);
await page.waitForTimeout(800);
await page.evaluate(() => { document.body.style.background = "#fff"; });
const flashAt = now() / 1000;
await page.waitForTimeout(400);

const timeline = [];
for (const s of scenes) {
  if (s.view === "url") { // the voice starts once the transaction is on screen
    await page.goto(s.url, { waitUntil: "domcontentloaded" });
    await page.getByText("Finalized", { exact: false }).first().waitFor({ timeout: 60_000 });
  } else await show(s);
  const start = now();
  const events = [];
  for (const st of s.steps || []) events.push({ t: sayAt(s.id, st.say), run: () => (st.lines ? focus(st.lines) : reveal(st.show || [], st.on)) });
  if (s.extra) events.push({ t: sayAt(s.id, s.extra.say), run: () => page.evaluate((f) => {
    const code = document.getElementById("code"); code.classList.add("focus");
    for (const r of code.querySelectorAll(".ln")) r.classList.toggle("on", r.dataset.file === f);
    code.scrollTo({ top: code.scrollHeight, behavior: "smooth" }); return null;
  }, s.extra.file) });
  if (s.term) events.push({ t: sayAt(s.id, s.term.say), run: () => page.evaluate(() => { document.getElementById("term").classList.add("on"); return null; }) });
  if (s.term?.hide) events.push({ t: sayAt(s.id, s.term.hide), run: () => page.evaluate(() => { document.getElementById("term").classList.remove("on"); return null; }) });
  if (s.scrollTo) events.push({ t: 1500, run: async () => {
    const el = page.getByText(new RegExp(s.scrollTo)).first();
    if (await el.count()) await el.evaluate((e) => window.scrollTo({ top: e.getBoundingClientRect().top + scrollY - 260, behavior: "smooth" }));
    return null;
  } });
  events.sort((a, b) => a.t - b.t);
  for (const e of events) {
    const due = start + LEAD + e.t - now();
    if (due > 0) await page.waitForTimeout(due);
    const err = await e.run();
    if (err) throw new Error(`scene ${s.id}: ${err}`);
  }
  const left = start + LEAD + durations[s.id] * 1000 + TAIL - now();
  if (left > 0) await page.waitForTimeout(left);
  timeline.push({ id: s.id, start: start / 1000, end: now() / 1000 });
  console.log(`${s.id}: ${(start / 1000).toFixed(1)}s → ${(now() / 1000).toFixed(1)}s (voice ${durations[s.id].toFixed(1)}s)`);
}
await page.waitForTimeout(300);
await ctx.close();
await browser.close();
const [file] = readdirSync(vidDir).filter((f) => f.endsWith(".webm"));
renameSync(join(vidDir, file), join(OUT, "screen.webm"));
writeFileSync(join(OUT, "timeline.json"), JSON.stringify(timeline, null, 2));
writeFileSync(join(OUT, "sync.json"), JSON.stringify({ flashAt }, null, 2));
