// Writes the site's brand files into web/public from the site itself, so they never drift from it:
//   favicon.svg            the header logo mark (ink square, accent rule), light and dark from styles.css tokens
//   apple-touch-icon.png   the same mark, full bleed (iOS rounds the corners)
//   og.png                 1200x630 share image: the live hero in light mode, nav, buttons and mock hidden
// Run: node brand.mjs (SITE_URL overrides sutli.config.json's siteUrl, e.g. a local preview).
import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const cfg = JSON.parse(readFileSync(new URL("sutli.config.json", root), "utf8"));
const SITE = process.env.SITE_URL || cfg.siteUrl;
const css = readFileSync(new URL("web/src/styles.css", root), "utf8");
const pub = new URL("web/public/", root);

// Tokens from the light :root block and the dark theme block.
const block = (sel) => css.slice(css.indexOf(sel), css.indexOf("}", css.indexOf(sel)));
const token = (blk, name) => {
  const m = blk.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`No --${name} in styles.css`);
  return m[1].trim();
};
const light = block(":root {"), dark = block(':root[data-theme="dark"] {');
const ink = token(light, "text"), accent = token(light, "accent");
const inkDark = token(dark, "text"), accentDark = token(dark, "accent");

// The header mark is a 22px square, radius 6, with a 2px rule inset 5px at the middle (styles.css .logo-mark).
const mark = (size, radius) => {
  const u = size / 22, h = Math.max(2 * u, size / 11);
  return { r: radius ? 6 * u : 0, x: 5 * u, w: 12 * u, y: size / 2 - h / 2, h };
};
const m = mark(32, true);
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<style>.b{fill:${ink}}.a{fill:${accent}}@media (prefers-color-scheme: dark){.b{fill:${inkDark}}.a{fill:${accentDark}}}</style>
<rect class="b" width="32" height="32" rx="${m.r.toFixed(2)}"/>
<rect class="a" x="${m.x.toFixed(2)}" y="${m.y.toFixed(2)}" width="${m.w.toFixed(2)}" height="${m.h.toFixed(2)}" rx="${(m.h / 2).toFixed(2)}"/>
</svg>
`;
writeFileSync(new URL("favicon.svg", pub), favicon);

const browser = await chromium.launch();
const shoot = async (w, h, scheme, fn) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
  const page = await ctx.newPage();
  const buf = await fn(page);
  await ctx.close();
  return buf;
};

const T = 180, t = mark(T, false);
writeFileSync(new URL("apple-touch-icon.png", pub), await shoot(T, T, "light", async (page) => {
  await page.setContent(`<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="${T}" height="${T}">
    <rect width="${T}" height="${T}" fill="${ink}"/><rect x="${t.x}" y="${t.y}" width="${t.w}" height="${t.h}" rx="${t.h / 2}" fill="${accent}"/></svg></body>`);
  return page.screenshot();
}));

writeFileSync(new URL("og.png", pub), await shoot(1200, 630, "light", async (page) => {
  await page.addInitScript(() => { try { localStorage.setItem("sutli.theme", "light"); } catch {} });
  await page.goto(`${SITE}/`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: `
    .nav-links, .nav-right, .ctas, .hero .mock-stage, .hero .mock, .hero ~ * { display: none !important; }
    .hero { min-height: calc(630px - var(--nav-h, 61px)); display: flex; align-items: center; padding-block: 0 !important; }` });
  await page.locator(".hero .facts-row").waitFor();
  return page.screenshot();
}));
await browser.close();
console.log(`Wrote favicon.svg, apple-touch-icon.png, og.png from ${SITE}`);
