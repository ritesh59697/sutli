// Drives the live Sutli site and records the pitch. Each scene lasts at least as long as its narration;
// scene start times go to out/timeline.json for merge.mjs. Overlay helpers adapted from the Sluice video pipeline.
// Inputs (env, set by render.sh): SITE_URL, EXPLORER_TX, REPO_URL, OUT_DIR, VIEW_W, VIEW_H, LEAD_MS, TAIL_MS.
import { chromium } from "playwright";
import { readFileSync, writeFileSync, readdirSync, renameSync, rmSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const env = (k) => { if (!process.env[k]) throw new Error(`Set ${k} (render.sh does this)`); return process.env[k]; };
const SITE = env("SITE_URL"), TX = env("EXPLORER_TX"), REPO = env("REPO_URL"), OUT = env("OUT_DIR");
const W = Number(env("VIEW_W")), H = Number(env("VIEW_H")), LEAD = Number(env("LEAD_MS")), TAIL = Number(env("TAIL_MS"));
const { scenes } = JSON.parse(readFileSync(new URL("./scenes.json", import.meta.url), "utf8"));
const durations = JSON.parse(readFileSync(join(OUT, "audio", "durations.json"), "utf8"));
const captions = JSON.parse(readFileSync(join(OUT, "audio", "captions.json"), "utf8")); // word-timed phrases from voice.py
const filledPng = readFileSync(new URL("./assets/filled-row.png", import.meta.url)).toString("base64");

const browser = await chromium.launch();
// Off camera: put the sandbox below the line (before recording, and again after for the next visitor).
async function resetSandbox(label) {
  const c = await browser.newContext({ viewport: { width: W, height: H } });
  const p = await c.newPage();
  await p.goto(`${SITE}/#try`, { waitUntil: "networkidle" });
  await p.locator("#app .tag").first().waitFor({ timeout: 60_000 });
  for (let i = 0; i < 4; i++) {
    if (await p.locator("#app .tag", { hasText: "waiting" }).count()) break;
    await p.getByRole("button", { name: /Reset/ }).click();
    await p.locator("#app .tag", { hasText: "waiting" }).first().waitFor({ timeout: 30_000 }).catch(() => {});
  }
  console.log(`sandbox ${label}:`, await p.locator("#app .tag").first().innerText());
  await c.close();
}
await resetSandbox("before");
const vidDir = join(OUT, "raw");
rmSync(vidDir, { recursive: true, force: true });
mkdirSync(vidDir, { recursive: true });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: "light", recordVideo: { dir: vidDir, size: { width: W, height: H } } });

// Visible cursor, caption bar, highlight ring and full-screen cards: overlays only, the app is untouched.
await ctx.addInitScript(() => {
  const ready = () => {
    if (document.getElementById("__rec")) return;
    const root = document.createElement("div");
    root.id = "__rec";
    root.innerHTML = `
      <style>
        #__cur { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none; width: 22px; height: 22px;
          transform: translate(-100px,-100px); transition: none; filter: drop-shadow(0 1px 2px rgba(0,0,0,.35)); }
        #__cur.down svg { transform: scale(.85); transform-origin: 2px 2px; }
        #__cap { position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%); z-index: 2147483646; pointer-events: none;
          max-width: 78%; padding: 12px 22px; border-radius: 12px; background: var(--band-ground, #0b0d17); color: var(--band-text, #fff);
          font: 500 24px/1.35 var(--sans, system-ui), sans-serif; text-align: center; opacity: 0; transition: opacity .15s; }
        #__cap.on { opacity: 1; }
        #__ring { position: fixed; z-index: 2147483645; pointer-events: none; border: 3px solid var(--accent, #2f4bff); border-radius: 14px;
          box-shadow: 0 0 0 9999px rgba(15,18,32,.16); opacity: 0; transition: all .45s ease; }
        #__ring.on { opacity: 1; }
        #__card { position: fixed; inset: 0; z-index: 2147483644; background: var(--ground, #fff); color: var(--text, #0f1220); display: none;
          flex-direction: column; justify-content: center; padding: 0 9vw; font-family: var(--sans, system-ui), sans-serif; }
        #__card.on { display: flex; }
        #__card .k { font: 500 16px/1 var(--mono, ui-monospace), monospace; letter-spacing: .08em; text-transform: uppercase; color: var(--accent, #2f4bff); }
        #__card h1 { font: 600 92px/1.02 var(--display, system-ui), sans-serif; letter-spacing: -.035em; margin: 22px 0 26px; }
        #__card p { font-size: 30px; line-height: 1.4; max-width: 30ch; margin: 0 0 14px; color: var(--muted, #5b6378); }
        #__card .s { font: 400 20px/1.5 var(--mono, ui-monospace), monospace; color: var(--faint, #8a91a3); max-width: none; }
      </style>
      <div id="__card"></div><div id="__ring"></div><div id="__cap"></div>
      <div id="__cur"><svg width="22" height="22" viewBox="0 0 22 22"><path d="M2 2 L2 18 L6.5 13.8 L9.6 20.5 L12.4 19.3 L9.4 12.7 L15.5 12.7 Z" fill="#0f1220" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg></div>`;
    document.documentElement.appendChild(root);
    const cur = document.getElementById("__cur");
    const at = window.__curAt || [-100, -100];
    cur.style.transform = `translate(${at[0]}px,${at[1]}px)`;
    addEventListener("mousemove", (e) => { window.__curAt = [e.clientX, e.clientY]; cur.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; }, true);
    addEventListener("mousedown", () => cur.classList.add("down"), true);
    addEventListener("mouseup", () => cur.classList.remove("down"), true);
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", ready);
  else ready();
});

const page = await ctx.newPage();
const t0 = Date.now(); // the video starts when the page opens
const now = () => Date.now() - t0;
const wait = (ms) => page.waitForTimeout(ms);
let mouse = [W / 2, H / 2];

const moveTo = async (x, y, ms = 900) => {
  const steps = Math.max(12, Math.round(ms / 16));
  const [sx, sy] = mouse;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // ease in-out
    await page.mouse.move(sx + (x - sx) * e, sy + (y - sy) * e);
  }
  mouse = [x, y];
};
const center = async (loc) => {
  const b = await loc.boundingBox();
  if (!b) throw new Error("element not visible");
  return [b.x + b.width / 2, b.y + b.height / 2];
};
const hover = async (loc, ms) => { const [x, y] = await center(loc); await moveTo(x, y, ms); };
const click = async (loc) => {
  await hover(loc, 1000);
  await wait(350);
  await page.mouse.down(); await wait(90); await page.mouse.up();
};
const scrollToY = (y, ms = 1400) =>
  page.evaluate(([y, ms]) => new Promise((done) => {
    document.documentElement.style.scrollBehavior = "auto";
    const s = scrollY, d = Math.max(0, Math.min(y, document.documentElement.scrollHeight - innerHeight)) - s, t0 = performance.now();
    const f = (t) => { const k = Math.min(1, (t - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      scrollTo(0, s + d * e); k < 1 ? requestAnimationFrame(f) : done(); };
    requestAnimationFrame(f);
  }), [y, ms]);
const scrollToEl = async (loc, offset = 90, ms) => {
  const top = await loc.evaluate((el) => el.getBoundingClientRect().top + scrollY);
  await scrollToY(top - offset, ms);
};
// Captions follow the narration: each phrase shows from its first word to the next phrase. A loop
// (not awaited by the scenes) keeps the overlay on the phrase due now, and puts it back after a navigation.
const cues = []; // absolute ms since t0: { at, until, text }
let capStop = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dueText = () => {
  const t = now();
  const c = cues.findLast((c) => c.at <= t);
  return c && t < c.until ? c.text : "";
};
const capLoop = (async () => {
  let shown = null, pushed = 0;
  while (!capStop) {
    const text = dueText();
    if (text !== shown || Date.now() - pushed > 250) {
      const ok = await page.evaluate((t) => {
        const c = document.getElementById("__cap"); if (!c) return false;
        if (c.textContent !== t) c.textContent = t;
        c.classList.toggle("on", !!t);
        return true;
      }, text).catch(() => false);
      if (ok) shown = text;
      pushed = Date.now();
    }
    await sleep(25);
  }
})();
const queueCaptions = (id, startMs) => {
  const list = captions[id] || [];
  list.forEach((c, i) => {
    const at = startMs + LEAD + c.start * 1000;
    const until = i + 1 < list.length ? startMs + LEAD + list[i + 1].start * 1000 : startMs + LEAD + c.end * 1000 + TAIL / 2;
    cues.push({ at, until, text: c.text });
  });
};
const ring = async (loc, pad = 8) => {
  if (!loc) return page.evaluate(() => document.getElementById("__ring")?.classList.remove("on"));
  const b = await loc.boundingBox();
  await page.evaluate(([b, pad]) => {
    const r = document.getElementById("__ring");
    Object.assign(r.style, { left: `${b.x - pad}px`, top: `${b.y - pad}px`, width: `${b.width + pad * 2}px`, height: `${b.height + pad * 2}px` });
    r.classList.add("on");
  }, [b, pad]);
};
const card = (html) => page.evaluate((h) => {
  const c = document.getElementById("__card");
  if (h) { c.innerHTML = h; c.classList.add("on"); } else c.classList.remove("on");
}, html);
const appTab = (name) => page.locator("#app .tabs").getByRole("button", { name });
const backToSite = async () => {
  await page.goto(`${SITE}/`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
};

const actions = {
  async title() {},
  async hero() {
    await card("");
    await hover(page.locator("#hero-h"), 1400);
    await wait(1500);
  },
  async mock() {
    const mock = page.locator(".mock").first();
    await scrollToEl(mock, 110, 1400);
    await ring(mock, 6);
    await hover(mock.locator(".big").first(), 1200);
    await wait(Math.max(2000, durations.mock * 1000 - 2600));
    await ring(null);
  },
  async example() {
    const sec = page.locator("#example");
    await scrollToEl(sec, 70, 1800);
    await wait(800);
    await hover(sec.locator('input[type="range"]').first(), 1200);
    await wait(3000);
    await ring(sec.locator(".verdict").first(), 6);
    await hover(sec.locator(".verdict").first(), 1000);
    await wait(3500);
    await ring(null);
  },
  async arm() {
    await scrollToEl(page.locator("#app"), 70, 1800);
    await click(appTab("Arm a position"));
    await wait(900);
    const steps = page.locator("#app .panel").filter({ hasText: "Arm it" }).first();
    await ring(steps, 6);
    await hover(steps.getByText("Pre-sign the close"), 1100);
    await wait(2500);
    await hover(steps.getByText("Hand it to the keeper"), 900);
    await wait(1500);
    await ring(null);
  },
  async push() {
    await click(appTab("Try it"));
    // Wait for the sandbox to finish loading (odds and the position table), so the button stops moving.
    await page.locator("#app .tag", { hasText: "waiting" }).first().waitFor({ timeout: 60_000 });
    await scrollToEl(page.locator("#app"), 70, 900);
    await wait(700);
    const push = page.getByRole("button", { name: /Push the odds up/ });
    await page.waitForFunction(() => [...document.querySelectorAll("#app button")].some(b => /Push the odds up/.test(b.textContent) && !b.disabled), null, { timeout: 90_000 });
    await click(push);
    await wait(1500);
    if (await push.isEnabled()) await push.click(); // the visual click missed: press it directly
    await page.locator("#app .tag", { hasText: "would fire" }).first().waitFor({ timeout: 90_000 }).catch(async (e) => {
      await page.screenshot({ path: join(OUT, "push-failed.png") });
      console.log("push failed, #app says:\n" + (await page.locator("#app").innerText()).slice(0, 1500));
      throw e;
    });
    await ring(page.locator("#app .odds").first(), 6);
    await hover(page.locator("#app .tag", { hasText: "would fire" }).first(), 900);
    await wait(2600);
    await ring(null);
  },
  async dryrun() {
    const btn = page.getByRole("button", { name: /Run the dry run/ });
    await scrollToEl(page.locator("#dr-h"), 140, 1200);
    await click(btn);
    await page.getByText("Mainnet accepted the close").waitFor({ timeout: 90_000 });
    await hover(page.getByText("Mainnet accepted the close"), 900);
    await wait(1000);
  },
  async fill() {
    await card(`<span class="k">Real mainnet fill · 5 December 2026</span>
      <img src="data:image/png;base64,${filledPng}" style="width:100%;max-width:1180px;border-radius:14px;margin:26px 0 22px;border:1px solid var(--rule, #e4e6eb);box-shadow:0 18px 50px rgba(15,18,32,.12)">
      <p class="s">The order fired on a line the odds had already met (YES ≤ 50%), to prove the full loop.</p>`);
    await wait(5200);
    await page.goto(TX, { waitUntil: "domcontentloaded" });
    await page.getByText("Finalized", { exact: false }).first().waitFor({ timeout: 60_000 });
    await card("");
    await wait(600);
    const ix = page.getByText(/Decrease Position|DecreasePosition/).first();
    if (await ix.count()) { await scrollToEl(ix, 220, 1800); await hover(ix, 900); }
    else await scrollToY(H * 0.8, 1800);
    await wait(1200);
  },
  async safety() {
    await backToSite();
    await scrollToEl(page.locator("#safety"), 70, 1600);
    const cells = page.locator("#safety .facts > *");
    const n = Math.min(await cells.count(), 4);
    for (let i = 0; i < n; i++) { await hover(cells.nth(i), 900); await wait(1300); }
  },
  async solana() {
    const h = page.getByRole("heading", { name: "Only practical here." });
    await scrollToEl(h, 190, 1500);
    await hover(h, 900);
    await wait(1500);
  },
  async end() {
    await moveTo(W + 40, H + 40, 600);
    await card(`<span class="k">Solana Perps and Prediction Markets hackathon</span><h1>Sutli</h1>
      <p>Close your Jupiter perp when the odds turn.</p>
      <p class="s">sutli-app.vercel.app · try it without a wallet</p>
      <p class="s">${REPO.replace(/^https?:\/\//, "")}</p>`);
  },
};

await page.goto(`${SITE}/`, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await card(`<span class="k">10 October 2025</span><h1>$19 billion liquidated in 24 hours.</h1>
  <p>Stops and liquidations act on price. After the move.</p>
  <p class="s">CoinGlass data, via Cointelegraph</p>`);
await wait(800);

const timeline = [];
for (const s of scenes) {
  if (!actions[s.id]) throw new Error(`No action for scene ${s.id}`);
  const start = now();
  queueCaptions(s.id, start);
  await actions[s.id]();
  const left = start + LEAD + durations[s.id] * 1000 + TAIL - now();
  if (left > 0) await wait(left);
  timeline.push({ id: s.id, start: start / 1000, end: now() / 1000 });
  console.log(`${s.id}: ${(start / 1000).toFixed(1)}s → ${(now() / 1000).toFixed(1)}s (voice ${durations[s.id].toFixed(1)}s)`);
}
await wait(300);
capStop = true;
await capLoop;
await ctx.close();

await resetSandbox("after");
await browser.close();
const [file] = readdirSync(vidDir).filter((f) => f.endsWith(".webm"));
renameSync(join(vidDir, file), join(OUT, "screen.webm"));
writeFileSync(join(OUT, "timeline.json"), JSON.stringify(timeline, null, 2));
