#!/usr/bin/env node
// Local runner: serves the Worker code under Node (workerd does not start on this machine)
// and the static site from ../site. Secrets come from .dev.vars.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

if (!globalThis.caches) {
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
}
const { default: worker } = await import("./src/index.js");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(HERE, "..", "site");
const PORT = Number(process.env.PORT || 8791);
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

const cfg = JSON.parse(fs.readFileSync(path.join(HERE, "wrangler.jsonc"), "utf8"));
const devVars = {};
const devVarsPath = path.join(HERE, ".dev.vars");
if (fs.existsSync(devVarsPath)) {
  for (const line of fs.readFileSync(devVarsPath, "utf8").split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0 && !line.trim().startsWith("#")) devVars[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
}
// Empty strings in wrangler vars must not override real values from .dev.vars or the shell.
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== ""));
const env = {
  ...clean(cfg.vars),
  ...clean(devVars),
  ...clean(process.env),
  ASSETS: {
    async fetch(req) {
      const u = new URL(req.url);
      const rel = u.pathname === "/" ? "/index.html" : decodeURIComponent(u.pathname).replace(/\/+$/, "");
      let abs = path.resolve(SITE_DIR, "." + rel);
      if (abs.startsWith(SITE_DIR) && !fs.existsSync(abs) && fs.existsSync(abs + ".html")) abs += ".html";
      if (!abs.startsWith(SITE_DIR) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
        return new Response("Not found", { status: 404 });
      }
      return new Response(fs.readFileSync(abs), { headers: { "content-type": MIME[path.extname(abs).toLowerCase()] ?? "application/octet-stream" } });
    },
  },
};

const server = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const webReq = new Request(`http://127.0.0.1:${PORT}${req.url}`, {
    method: req.method,
    headers: req.headers,
    body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
  });
  const ctx = { waitUntil: (p) => Promise.resolve(p).catch(() => {}) };
  try {
    const out = await worker.fetch(webReq, env, ctx);
    res.writeHead(out.status, Object.fromEntries(out.headers.entries()));
    if (!out.body) return res.end();
    const reader = out.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(value);
    }
    res.end();
  } catch (e) {
    console.error(e);
    res.writeHead(500).end("dev server error");
  }
});

if (process.argv.includes("--sweep")) {
  const { sweepOpenEscrows } = await import("./src/agent.js");
  setInterval(() => sweepOpenEscrows(env).then((r) => r.length && console.log("sweep", r)).catch((e) => console.error("sweep failed", e.message)), 15000);
}

server.listen(PORT, "127.0.0.1", () => console.log(`[Olivine dev] http://127.0.0.1:${PORT}`));
