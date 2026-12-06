#!/usr/bin/env node
// Exports a clean public copy of Olivine to ../olivine-github (no keys, no .dev.vars, no logs).
// Git identity is the project's, never a personal account. Override with GIT_AUTHOR_NAME / GIT_AUTHOR_EMAIL.
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, "..");
const DEST = path.resolve(SRC, "..", "olivine-github");

const COPY_ITEMS = [
  ".gitignore",
  ".github",
  "LICENSE",
  "README.md",
  "Cargo.toml",
  "program",
  "sdk/package.json",
  "sdk/package-lock.json",
  "sdk/src",
  "sdk/test",
  "sdk/scripts",
  "sdk/gen-program-key.mjs",
  "worker/package.json",
  "worker/package-lock.json",
  "worker/wrangler.jsonc",
  "worker/dev-server.mjs",
  "worker/src",
  "worker/scripts",
  "web/package.json",
  "web/package-lock.json",
  "web/build.mjs",
  "web/pages.mjs",
  "web/checkout.mjs",
  "site",
  "brand",
  "scripts/export-github.mjs",
];

const IGNORE = new Set(["node_modules", "target", "keys", ".wrangler", ".env", ".dev.vars", ".devnet-keys.json", ".mainnet-keys.json", "stills"]);
const IGNORE_EXT = [".log", ".mp4"];

function copy(from, to) {
  const name = path.basename(from);
  if (IGNORE.has(name) || IGNORE_EXT.some((e) => name.endsWith(e))) return;
  const st = fs.statSync(from);
  if (st.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from)) copy(path.join(from, e), path.join(to, e));
    return;
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

// Keep an existing .git (remote + history) so repeated exports become new commits, not a rewritten repo.
const hadGit = fs.existsSync(path.join(DEST, ".git"));
fs.mkdirSync(DEST, { recursive: true });
for (const e of fs.readdirSync(DEST)) if (e !== ".git") fs.rmSync(path.join(DEST, e), { recursive: true, force: true });
for (const rel of COPY_ITEMS) {
  const from = path.join(SRC, rel);
  if (fs.existsSync(from)) copy(from, path.join(DEST, rel));
  else console.warn("skip (missing):", rel);
}

// Safety net: fail the export if anything secret-looking slipped in.
const bad = [];
(function scan(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === ".git") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) scan(p);
    else if (/(\.dev\.vars|\.devnet-keys\.json|\.mainnet-keys\.json|program-.*\.json|\.env.*)$/.test(e.name)) bad.push(p);
  }
})(DEST);
if (bad.length) {
  console.error("Refusing to export, secret-looking files found:\n" + bad.join("\n"));
  process.exit(1);
}

const name = process.env.GIT_AUTHOR_NAME || "Olivine";
const email = process.env.GIT_AUTHOR_EMAIL || "dev@olivinepay.com";
const env = { ...process.env, GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email };
const run = (c) => execSync(c, { cwd: DEST, env, stdio: "ignore" });
if (!hadGit) run("git init -b main");
run(`git config user.name "${name}"`);
run(`git config user.email "${email}"`);
run("git add -A");
const dirty = execSync("git status --porcelain", { cwd: DEST, env }).toString().trim();
if (dirty) {
  run(`git commit -m "${hadGit ? "chore: sync from workspace" : "feat: Olivine pay-on-delivery escrow for agents on Solana (program, SDK, worker, site)"}"`);
}

console.log(`Exported clean repository -> ${DEST}`);
