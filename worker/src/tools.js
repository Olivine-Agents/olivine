// Paid tools. Every tool is deterministic: it reads public chain data over RPC and
// returns facts. No model output, no template text dressed up as reasoning.
import { address } from "@solana/kit";

export const WRAPPED_SOL = "So11111111111111111111111111111111111111112";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export class ToolError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Price per call in raw units of a 6-decimal stablecoin. */
export const TOOLS = {
  holders: {
    price: 10_000n,
    title: "Holder concentration",
    description: "Top holders of an SPL token and how much of the supply they control.",
    params: { mint: "Token mint address" },
  },
  wallet: {
    price: 20_000n,
    title: "Wallet exposure",
    description: "What anyone can read about a wallet: balance, token accounts, activity window.",
    params: { wallet: "Wallet address" },
  },
  decode: {
    price: 10_000n,
    title: "Transaction decoder",
    description: "Plain facts about one transaction: status, fee, programs, balance changes.",
    params: { signature: "Transaction signature" },
  },
};

export function rpcUrl(env) {
  if (env.RPC_URL) return env.RPC_URL;
  const net = env.NETWORK === "devnet" ? "devnet" : "mainnet";
  return env.HELIUS_API_KEY
    ? `https://${net}.helius-rpc.com/?api-key=${env.HELIUS_API_KEY}`
    : net === "devnet"
      ? "https://api.devnet.solana.com"
      : "https://api.mainnet-beta.solana.com";
}

async function rpc(env, method, params) {
  const res = await fetch(rpcUrl(env), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (res.status === 429) throw new ToolError("The RPC provider rate-limited this request. Try again shortly.", 503);
  if (!res.ok) throw new ToolError(`RPC returned HTTP ${res.status}`, 502);
  const json = await res.json();
  if (json.error) throw new ToolError(json.error.message ?? "RPC error", 502);
  return json.result;
}

function needAddress(value, label) {
  try {
    return address(String(value ?? "").trim());
  } catch {
    throw new ToolError(`${label} is not a valid Solana address`);
  }
}

const pct = (part, whole) => (whole === 0n ? 0 : Number((part * 100000n) / whole) / 1000);

async function holders(env, params) {
  const mint = needAddress(params.mint, "mint");
  if (mint === WRAPPED_SOL) {
    return {
      mint,
      supported: false,
      note: "This is native wrapped SOL. Its token accounts are not a meaningful holder list, so no concentration figure is produced.",
    };
  }
  const info = await rpc(env, "getAccountInfo", [mint, { encoding: "jsonParsed", commitment: "confirmed" }]);
  const parsed = info?.value?.data?.parsed;
  if (!parsed || parsed.type !== "mint") throw new ToolError("That address is not an SPL token mint.");
  const decimals = parsed.info.decimals;
  const supply = BigInt(parsed.info.supply);
  if (supply === 0n) return { mint, decimals, supply: "0", note: "The supply is zero." };

  const largest = await rpc(env, "getTokenLargestAccounts", [mint, { commitment: "confirmed" }]);
  const accounts = (largest?.value ?? []).map((a) => ({ tokenAccount: a.address, amount: BigInt(a.amount) }));
  const owners = await rpc(env, "getMultipleAccounts", [
    accounts.map((a) => a.tokenAccount),
    { encoding: "jsonParsed", commitment: "confirmed" },
  ]);
  const byOwner = new Map();
  accounts.forEach((a, i) => {
    const owner = owners?.value?.[i]?.data?.parsed?.info?.owner ?? a.tokenAccount;
    const row = byOwner.get(owner) ?? { owner, amount: 0n, tokenAccounts: [] };
    row.amount += a.amount;
    row.tokenAccounts.push(a.tokenAccount);
    byOwner.set(owner, row);
  });
  const ranked = [...byOwner.values()].sort((x, y) => (y.amount > x.amount ? 1 : -1));
  const sum = (n) => ranked.slice(0, n).reduce((s, r) => s + r.amount, 0n);
  return {
    mint,
    decimals,
    supply: supply.toString(),
    holdersListed: ranked.length,
    top1Pct: pct(sum(1), supply),
    top5Pct: pct(sum(5), supply),
    top10Pct: pct(sum(10), supply),
    top: ranked.slice(0, 10).map((r) => ({
      owner: r.owner,
      amount: r.amount.toString(),
      pct: pct(r.amount, supply),
      tokenAccounts: r.tokenAccounts.length,
    })),
    note: "Built from the 20 largest token accounts the RPC returns. Owners holding several accounts are merged. Pools, exchanges and vaults appear as holders; the tool does not label them.",
  };
}

async function wallet(env, params) {
  const owner = needAddress(params.wallet, "wallet");
  const [bal, tokenV1, token22, sigs] = await Promise.all([
    rpc(env, "getBalance", [owner, { commitment: "confirmed" }]),
    rpc(env, "getTokenAccountsByOwner", [owner, { programId: TOKEN_PROGRAM }, { encoding: "base64", commitment: "confirmed" }]),
    rpc(env, "getTokenAccountsByOwner", [owner, { programId: TOKEN_2022_PROGRAM }, { encoding: "base64", commitment: "confirmed" }]),
    rpc(env, "getSignaturesForAddress", [owner, { limit: 1000, commitment: "confirmed" }]),
  ]);
  const times = sigs.map((s) => s.blockTime).filter(Boolean);
  const newest = times.length ? Math.max(...times) : null;
  const oldest = times.length ? Math.min(...times) : null;
  const spanDays = newest && oldest ? Math.round(((newest - oldest) / 86400) * 10) / 10 : 0;
  return {
    wallet: owner,
    solBalance: bal.value / 1e9,
    tokenAccounts: (tokenV1.value?.length ?? 0) + (token22.value?.length ?? 0),
    recentSignatures: sigs.length,
    windowIsCapped: sigs.length === 1000,
    failedRecently: sigs.filter((s) => s.err).length,
    newestActivity: newest ? new Date(newest * 1000).toISOString() : null,
    oldestInWindow: oldest ? new Date(oldest * 1000).toISOString() : null,
    windowDays: spanDays,
    note: "Everything above is readable by anyone from public chain data. When the window is capped at 1000, older activity exists that is not counted.",
  };
}

async function decode(env, params) {
  const signature = String(params.signature ?? "").trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(signature)) throw new ToolError("signature is not a valid transaction signature");
  const tx = await rpc(env, "getTransaction", [signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]);
  if (!tx) throw new ToolError("Transaction not found at confirmed commitment.", 404);
  const keys = tx.transaction.message.accountKeys.map((k) => (typeof k === "string" ? k : k.pubkey));
  const programs = new Set();
  for (const ix of tx.transaction.message.instructions) programs.add(ix.programId);
  for (const group of tx.meta?.innerInstructions ?? []) for (const ix of group.instructions) programs.add(ix.programId);
  const sol = [];
  (tx.meta?.preBalances ?? []).forEach((pre, i) => {
    const delta = (tx.meta.postBalances[i] ?? pre) - pre;
    if (delta !== 0) sol.push({ account: keys[i], deltaSol: delta / 1e9 });
  });
  const tokenKey = (b) => `${b.accountIndex}:${b.mint}`;
  const pre = new Map((tx.meta?.preTokenBalances ?? []).map((b) => [tokenKey(b), b]));
  const tokens = [];
  for (const post of tx.meta?.postTokenBalances ?? []) {
    const before = pre.get(tokenKey(post));
    const delta = Number(post.uiTokenAmount.amount) - Number(before?.uiTokenAmount.amount ?? 0);
    if (delta !== 0) tokens.push({ owner: post.owner ?? keys[post.accountIndex], mint: post.mint, delta: delta / 10 ** post.uiTokenAmount.decimals });
  }
  return {
    signature,
    slot: tx.slot,
    time: tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null,
    status: tx.meta?.err ? "failed" : "success",
    error: tx.meta?.err ?? null,
    feeSol: (tx.meta?.fee ?? 0) / 1e9,
    signers: keys.slice(0, tx.transaction.message.header?.numRequiredSignatures ?? 1),
    programs: [...programs],
    solChanges: sol.slice(0, 10),
    tokenChanges: tokens.slice(0, 10),
    note: "Balance changes are computed from the transaction's pre and post balances.",
  };
}

const RUNNERS = { holders, wallet, decode };

/** Run a tool and return a plain JSON-safe object. Throws ToolError on bad input. */
export async function runTool(env, tool, params = {}) {
  const run = RUNNERS[tool];
  if (!run) throw new ToolError(`Unknown tool "${tool}"`, 404);
  const result = await run(env, params ?? {});
  return { tool, generatedAt: new Date().toISOString(), result };
}
