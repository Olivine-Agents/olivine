// Renders the Olivine explainer: video.html is drawn by headless Chrome at any time t, frames go to ffmpeg.
// 1920x1080, 30 fps, silent. Fonts (Bricolage Grotesque, Inter Tight, JetBrains Mono) load from Google Fonts like the site.
// Run:  node render-video.mjs                 -> olivine-explainer.mp4
//       CA=<token address> node render-video.mjs   -> olivine-launch.mp4 (end card carries the address)
//       STILLS=2,8,14.5 node render-video.mjs      -> PNGs at those seconds into ./stills (for review, no video)
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.resolve(here, "../../../x-setup/package.json"));
const { chromium } = require("playwright-core");
const FFMPEG = process.env.FFMPEG || path.resolve(here, "../../../tools/ffmpeg.exe");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const FPS = 30;
const CA = process.env.CA || "";

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--force-color-profile=srgb", "--hide-scrollbars"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(path.join(here, "video.html")).href + (CA ? `?ca=${CA}` : ""));
await page.evaluate(() => window.ready);
const duration = await page.evaluate(() => window.DURATION);

if (process.env.STILLS) {
  const dir = path.join(here, "stills");
  mkdirSync(dir, { recursive: true });
  for (const s of process.env.STILLS.split(",").map(Number)) {
    await page.evaluate((t) => window.render(t), s);
    await page.screenshot({ path: path.join(dir, `t${String(s).replace(".", "_")}.png`) });
    console.log("still", s);
  }
  await browser.close();
  process.exit(0);
}

const out = path.join(here, CA ? "olivine-launch.mp4" : "olivine-explainer.mp4");
const ff = spawn(
  FFMPEG,
  ["-y", "-f", "image2pipe", "-framerate", String(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "15", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out],
  { stdio: ["pipe", "ignore", "inherit"] },
);
const frames = Math.round(duration * FPS);
const t0 = Date.now();
for (let i = 0; i < frames; i++) {
  await page.evaluate((t) => window.render(t), i / FPS);
  const png = await page.screenshot({ type: "png" });
  if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once("drain", r));
  if (i % 60 === 0) console.log(`frame ${i}/${frames}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
ff.stdin.end();
await new Promise((r) => ff.on("close", r));
await browser.close();
writeFileSync(path.join(here, ".last-render"), new Date().toISOString());
console.log("wrote", out, `${duration}s`);
