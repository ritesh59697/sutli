import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nodePolyfills } from "vite-plugin-node-polyfills";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

// index.html placeholders: the site URL from sutli.config.json, and the browser-bar colours from the
// --ground token of each theme in styles.css, so the head never drifts from config or tokens.
const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const cfg = JSON.parse(read("../sutli.config.json"));
const css = read("./src/styles.css");
const ground = (sel: string) => {
  const blk = css.slice(css.indexOf(sel), css.indexOf("}", css.indexOf(sel)));
  const m = blk.match(/--ground:\s*([^;]+);/);
  if (!m) throw new Error(`No --ground in ${sel}`);
  return m[1].trim();
};
const htmlVars: Record<string, string> = {
  SITE_URL: String(cfg.siteUrl).replace(/\/$/, ""),
  THEME_LIGHT: ground(":root {"),
  THEME_DARK: ground(':root[data-theme="dark"] {'),
};

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  envDir: fileURLToPath(new URL("..", import.meta.url)),
  plugins: [
    { name: "html-vars", transformIndexHtml: { order: "pre", handler: (html: string) => html.replace(/%(SITE_URL|THEME_LIGHT|THEME_DARK)%/g, (_, k) => htmlVars[k]) } },
    react(), nodePolyfills({ include: ["buffer", "crypto", "stream", "util"], globals: { Buffer: true } })],
  server: { port: Number(process.env.WEB_PORT || 5199), fs: { allow: [".."] } },
  build: { outDir: "../dist", emptyOutDir: true },
});
