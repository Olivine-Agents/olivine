// Renders brand PNGs from the SVG gem. Needs `sharp`; reuses the copy installed under mole/worker.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.resolve(here, "../../mole/worker/package.json"));
const sharp = require("sharp");

const BG = "#0c0f0b";
const gem = (x, y, s) => `
  <g transform="translate(${x} ${y}) scale(${s / 64})">
    <defs>
      <linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e3f59b"/><stop offset="1" stop-color="#b4d35a"/></linearGradient>
      <linearGradient id="l" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b4d35a"/><stop offset="1" stop-color="#86a834"/></linearGradient>
      <linearGradient id="r" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fb23c"/><stop offset="1" stop-color="#5d7c22"/></linearGradient>
      <linearGradient id="p1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9dbf45"/><stop offset="1" stop-color="#56741f"/></linearGradient>
      <linearGradient id="p2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7c9f2e"/><stop offset="1" stop-color="#3f5a16"/></linearGradient>
      <linearGradient id="p3" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5f7f25"/><stop offset="1" stop-color="#34480f"/></linearGradient>
    </defs>
    <g stroke="${BG}" stroke-width="1.1" stroke-linejoin="round">
      <path d="M10 24 22 8 26 24z" fill="url(#l)"/>
      <path d="M22 8h20l-4 16H26z" fill="url(#t)"/>
      <path d="M42 8 54 24H38z" fill="url(#r)"/>
      <path d="M10 24h16L32 58z" fill="url(#p1)"/>
      <path d="M26 24h12L32 58z" fill="url(#p2)"/>
      <path d="M38 24h16L32 58z" fill="url(#p3)"/>
    </g>
  </g>`;

const glow = (cx, cy, r) => `
  <defs><radialGradient id="gl" cx="${cx}" cy="${cy}" r="${r}" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#b4d35a" stop-opacity="0.22"/><stop offset="1" stop-color="#b4d35a" stop-opacity="0"/>
  </radialGradient></defs>
  <rect width="100%" height="100%" fill="url(#gl)"/>`;

const serif = "Instrument Serif, Georgia, 'Times New Roman', serif";
const mono = "JetBrains Mono, Consolas, monospace";

const svgs = {
  avatar: (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 ${n} ${n}">
    <rect width="${n}" height="${n}" fill="${BG}"/>${glow(n / 2, n / 2, n * 0.6)}${gem(n * 0.16, n * 0.16, n * 0.68)}</svg>`,

  header: `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="500" viewBox="0 0 1500 500">
    <rect width="1500" height="500" fill="${BG}"/>${glow(1180, 250, 520)}
    ${gem(1170, 110, 280)}
    <text x="96" y="176" font-family="${serif}" font-size="104" fill="#ece9d6" letter-spacing="-2">Pay a bot.</text>
    <text x="96" y="284" font-family="${serif}" font-style="italic" font-size="104" fill="#b4d35a" letter-spacing="-2">No delivery, no charge.</text>
    <text x="100" y="344" font-family="${mono}" font-size="24" fill="#9aa18c" letter-spacing="3">OLIVINE  ·  ESCROW FOR SOFTWARE AGENTS ON SOLANA</text>
  </svg>`,

  og: `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <rect width="1200" height="630" fill="${BG}"/>${glow(930, 315, 520)}
    ${gem(790, 110, 360)}
    <text x="80" y="290" font-family="${serif}" font-size="104" fill="#ece9d6" letter-spacing="-2">Pay a bot.</text>
    <text x="80" y="400" font-family="${serif}" font-style="italic" font-size="104" fill="#b4d35a" letter-spacing="-2">No delivery,</text>
    <text x="80" y="510" font-family="${serif}" font-style="italic" font-size="104" fill="#b4d35a" letter-spacing="-2">no charge.</text>
    <text x="84" y="570" font-family="${mono}" font-size="22" fill="#9aa18c" letter-spacing="3">OLIVINE · SOLANA</text>
  </svg>`,
};

const out = (f) => path.join(here, f);
const png = (svg) => sharp(Buffer.from(svg)).png({ compressionLevel: 9 });

await png(svgs.avatar(1024)).toFile(out("avatar.png"));
await png(svgs.avatar(1024)).resize(512, 512).toFile(out("logo.png"));
await png(svgs.avatar(1024)).resize(48, 48).toFile(out("small48.png"));
await png(svgs.avatar(1024)).resize(400, 400).toFile(out("avatar-400.png"));
await png(svgs.header).toFile(out("x-header.png"));
await png(svgs.og).toFile(out("og-image.png"));
await fs.copyFile(path.resolve(here, "../site/logo.svg"), out("logo.svg"));
await fs.copyFile(out("og-image.png"), path.resolve(here, "../site/og-image.png"));
console.log("brand rendered:", (await fs.readdir(here)).filter((f) => /\.(png|svg)$/.test(f)).join(", "));
