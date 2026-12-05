// Writes the site's brand files into web/public from the site itself, so they never drift from it:
//   favicon.svg            web/src/logo-mark.svg (the header's mark), light and dark from styles.css tokens
//   apple-touch-icon.png   the same mark, full bleed (iOS rounds the corners)
//   og.png                 1200x630 share image: the live hero in light mode, nav, buttons and mock hidden
// Run: node brand.mjs (SITE_URL overrides sutli.config.json's siteUrl; point it at a local preview
// when the header itself changed, since og.png is a picture of the site).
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

// The mark is web/src/logo-mark.svg, the same file the header draws. Its parts are classed; colour them
// here with the light and dark tokens (styles.css gives the header the same rules).
const svgSrc = readFileSync(new URL("web/src/logo-mark.svg", root), "utf8").trim();
const ground = token(light, "ground"), groundDark = token(dark, "ground");
const rules = (i, g, a) => `.m-box{fill:${i}}.m-line{stroke:${g};opacity:.45}.m-curve{stroke:${g}}.m-dot{fill:${a}}`;
const withStyle = (svg, css) => svg.replace(/(<svg[^>]*>)/, `$1<style>${css}</style>`);
const favicon = withStyle(svgSrc, `${rules(ink, ground, accent)}@media (prefers-color-scheme: dark){${rules(inkDark, groundDark, accentDark)}}`) + "\n";
writeFileSync(new URL("favicon.svg", pub), favicon);

const browser = await chromium.launch();
const shoot = async (w, h, scheme, fn) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
  const page = await ctx.newPage();
  const buf = await fn(page);
  await ctx.close();
  return buf;
};

const T = 180; // full bleed: iOS rounds the corners itself
const touch = withStyle(svgSrc.replace(/rx="[^"]*"/, 'rx="0"'), rules(ink, ground, accent)).replace("<svg ", `<svg width="${T}" height="${T}" `);
writeFileSync(new URL("apple-touch-icon.png", pub), await shoot(T, T, "light", async (page) => {
  await page.setContent(`<body style="margin:0">${touch}</body>`);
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
