import * as olv from "olivine-sdk";
import { feed, listTools, lockTransaction, makeQuote, release, runDemo, safe, setup, submitSigned, sweepOpenEscrows } from "./agent.js";
import { handleMcp } from "./mcp.js";
import { ToolError } from "./tools.js";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(safe(data)), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...CORS, ...extra },
  });

const LLMS = (env) => `# Olivine

Pay-on-delivery escrow for paying software agents on Solana. You lock the price in escrow,
the agent can take it only by publishing the key that decrypts your result, and you can
refund yourself if it does nothing before the deadline.

It proves payment and delivery of the key happen together. It does not judge whether a
result is good. Buyers check the result against the plaintext hash in the signed quote.

## Endpoints
GET  /v1/tools      Paid tools and prices (raw units of a 6-decimal stablecoin).
POST /v1/quote      {"tool":"holders","params":{"mint":"..."}} -> signed quote + encrypted result.
POST /v1/release    {"escrow":"..."} -> claims after you locked funds; returns the key.
GET  /v1/feed       Recent escrow events read from chain.
GET  /v1/config     Program id, mint, agent address, network.
POST /mcp           MCP (tools/list, tools/call).

## Flow
1. POST /v1/quote, verify the quote signature and sha256(blob) == quote.blobHash.
2. Lock quote.amount in escrow with the program instruction create(orderId, amount, deadline, commitment).
3. POST /v1/release with the escrow address. The claim transaction publishes the key.
4. Decrypt the blob with XChaCha20-Poly1305 (first 24 bytes of the blob are the nonce).
5. Check sha256(plaintext) == quote.plaintextHash.

Network: ${env.NETWORK ?? "mainnet"}. Program: ${env.PROGRAM_ID ?? olv.PROGRAM_ID}.
`;

/**
 * Best-effort per-IP limiter on the Cache API (per data center, so it is a brake, not a quota).
 * It keeps a visitor from draining the demo wallet or the RPC budget on mainnet.
 */
async function limit(req, name, max, windowSecs) {
  const ip = req.headers.get("cf-connecting-ip") ?? "local";
  const bucket = Math.floor(Date.now() / 1000 / windowSecs);
  const key = new Request(`https://limit.olivinepay.com/${name}/${encodeURIComponent(ip)}/${bucket}`);
  const cache = caches.default;
  const hit = await cache.match(key);
  const used = hit ? Number(await hit.text()) : 0;
  if (used >= max) throw new ToolError("Too many requests from your address. Try again in a little while.", 429);
  await cache.put(key, new Response(String(used + 1), { headers: { "cache-control": `max-age=${windowSecs}` } }));
}

async function body(req) {
  try {
    return await req.json();
  } catch {
    throw new ToolError("Request body must be JSON");
  }
}

export default {
  async fetch(req, env, ctx) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const { pathname } = new URL(req.url);
    try {
      if (pathname === "/llms.txt") return new Response(LLMS(env), { headers: { "content-type": "text/plain; charset=utf-8", ...CORS } });
      if (pathname === "/mcp" || pathname.startsWith("/mcp/")) return await handleMcp(req, env, CORS);

      if (pathname === "/v1/config") {
        const c = await setup(env);
        return json({
          network: c.network,
          program: olv.PROGRAM_ID,
          mint: c.mint,
          agent: c.agent.address,
          tokenAddress: env.TOKEN_ADDRESS || null,
          githubUrl: env.GITHUB_URL || null,
          xUrl: env.X_URL || null,
          maxAmount: olv.MAX_AMOUNT.toString(),
          minTimeoutSecs: olv.MIN_TIMEOUT_SECS,
        });
      }
      if (pathname === "/v1/health") return json({ ok: true, network: env.NETWORK ?? "mainnet", program: env.PROGRAM_ID ?? olv.PROGRAM_ID });
      if (pathname === "/v1/tools" && req.method === "GET") return json({ tools: listTools(env) });

      if (pathname === "/v1/quote" && req.method === "POST") await limit(req, "quote", 40, 60);
      if (pathname === "/v1/quote" && req.method === "POST") return json(await makeQuote(env, await body(req)));
      if (pathname === "/v1/release" && req.method === "POST") {
        const { escrow } = await body(req);
        return json(await release(env, escrow));
      }
      if (pathname === "/v1/feed" && req.method === "GET") {
        const cache = caches.default;
        const key = new Request(new URL("/v1/feed", req.url).toString());
        const hit = await cache.match(key);
        if (hit) return new Response(hit.body, { headers: { ...Object.fromEntries(hit.headers), ...CORS } });
        const items = await feed(env);
        const res = json({ items }, 200, { "cache-control": "public, max-age=8" });
        ctx.waitUntil(cache.put(key, res.clone()));
        return res;
      }
      if (pathname === "/v1/demo" && req.method === "POST") {
        await limit(req, "demo", 6, 3600);
        if (new URL(req.url).searchParams.get("stream") !== "1") return json(await runDemo(env));
        // NDJSON: one line per step as it finishes, then a final line with the whole run.
        const { readable, writable } = new TransformStream();
        const writer = writable.getWriter();
        const enc = new TextEncoder();
        const line = (o) => writer.write(enc.encode(JSON.stringify(safe(o)) + "\n"));
        ctx.waitUntil(
          runDemo(env, line)
            .then((run) => line({ type: "done", run }))
            .catch((e) => line({ type: "error", error: e instanceof ToolError ? e.message : "The demo run failed." }))
            .finally(() => writer.close()),
        );
        return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", ...CORS } });
      }

      // Browser checkout helpers: build the lock transaction, submit the signed one.
      if (pathname === "/v1/lock-tx" && req.method === "POST") return json(await lockTransaction(env, await body(req)));
      if (pathname === "/v1/submit" && req.method === "POST") return json(await submitSigned(env, await body(req)));

      return env.ASSETS ? env.ASSETS.fetch(req) : json({ error: "not found" }, 404);
    } catch (e) {
      if (e instanceof ToolError) return json({ error: e.message }, e.status);
      console.error(e?.stack ?? e);
      return json({ error: "Internal error. The request was not completed." }, 500);
    }
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(sweepOpenEscrows(env).catch((e) => console.error("sweep failed", e?.message)));
  },
};
