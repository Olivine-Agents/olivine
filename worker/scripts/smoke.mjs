// Hits a running worker (default http://127.0.0.1:8791) with real and adversarial inputs.
const base = process.argv[2] ?? "http://127.0.0.1:8791";
const post = async (path, body, raw = false) => {
  const res = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: raw ? body : JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => null) };
};
let failures = 0;
const check = (cond, label, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${extra ? "  " + extra : ""}`);
  if (!cond) failures++;
};

const cfg = await (await fetch(base + "/v1/config")).json();
console.log("config", cfg.network, cfg.program, cfg.agent);

let r = await post("/v1/quote", { tool: "holders", params: { mint: "So11111111111111111111111111111111111111112" } });
check(r.status === 200 && r.json?.quote?.signature, "wrapped SOL gets a quote (tool reports unsupported honestly)", `status ${r.status}`);

r = await post("/v1/quote", { tool: "holders", params: { mint: "not-an-address" } });
check(r.status === 400, "invalid mint -> 400", r.json?.error);

r = await post("/v1/quote", { tool: "holders", params: { mint: "11111111111111111111111111111111" } });
check(r.status === 400, "system program is not a mint -> 400", r.json?.error);

r = await post("/v1/quote", { tool: "nope", params: {} });
check(r.status === 404, "unknown tool -> 404", r.json?.error);

r = await post("/v1/quote", "{not json", true);
check(r.status === 400, "bad JSON -> 400", r.json?.error);

r = await post("/v1/quote", { tool: "wallet", params: { wallet: cfg.agent } });
check(r.status === 200 && r.json?.quote?.amount === "20000", "wallet tool quote", `status ${r.status} ${r.json?.error ?? ""}`);

r = await post("/v1/quote", { tool: "decode", params: { signature: "abc" } });
check(r.status === 400, "bad signature -> 400", r.json?.error);

r = await post("/v1/release", { escrow: "11111111111111111111111111111111" });
check(r.status === 404 || r.status === 400, "release of a non-escrow is refused", `${r.status} ${r.json?.error}`);

const feed = await (await fetch(base + "/v1/feed")).json();
check(Array.isArray(feed.items), "feed returns a list", `${feed.items?.length} items`);

const mcp = await post("/mcp", { jsonrpc: "2.0", id: 1, method: "tools/list" });
check(mcp.json?.result?.tools?.length === 5, "mcp lists 5 tools");

console.log(failures ? `\n${failures} failed` : "\nsmoke ok");
process.exit(failures ? 1 : 0);
