// Olivine's own agent: sells the tools in tools.js, locks nothing it cannot honour,
// and claims an escrow only when the buyer has locked the quoted amount.
import {
  address,
  createKeyPairSignerFromPrivateKeyBytes,
  createSolanaRpc,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getSignatureFromTransaction,
  getTransactionDecoder,
} from "@solana/kit";
import * as olv from "olivine-sdk";
import { TOOLS, ToolError, rpcUrl, runTool } from "./tools.js";

const te = new TextEncoder();
const td = new TextDecoder();
export const QUOTE_TTL_SECS = 600;
const COMPUTE_BUDGET = "ComputeBudget111111111111111111111111111111";
const USDC_MAINNET = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export const safe = (v) => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x)));
const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex32 = (name, value) => {
  if (!/^[0-9a-f]{64}$/.test(String(value ?? ""))) throw new ToolError(`${name} must be 64 hex characters`);
  return olv.fromHex(value);
};

let cached;
export async function setup(env) {
  if (cached && cached.env === env) return cached;
  if (env.PROGRAM_ID) olv.setProgramId(env.PROGRAM_ID);
  if (!/^[0-9a-f]{64}$/.test(env.AGENT_SEED ?? "")) throw new ToolError("AGENT_SEED is not configured", 503);
  const seed = olv.fromHex(env.AGENT_SEED);
  const agent = await createKeyPairSignerFromPrivateKeyBytes(seed);
  const mint = address(env.PAY_MINT || USDC_MAINNET);
  const rpc = createSolanaRpc(rpcUrl(env));
  cached = {
    env,
    rpc,
    send: olv.createPollingSender({ rpc }),
    agent,
    mint,
    keySeed: olv.sha256(olv.concat(te.encode("olivine-key-seed"), seed)),
    network: env.NETWORK === "devnet" ? "devnet" : "mainnet",
  };
  return cached;
}

export const explorer = (ctx, sig) => `https://solscan.io/tx/${sig}${ctx.network === "devnet" ? "?cluster=devnet" : ""}`;

export function listTools(env) {
  return Object.entries(TOOLS).map(([id, t]) => ({
    id,
    title: t.title,
    description: t.description,
    params: t.params,
    price: t.price.toString(),
    priceUsd: Number(t.price) / 1e6,
    mint: env.PAY_MINT || USDC_MAINNET,
  }));
}

/** Run the tool, seal the result, and return a signed quote plus the ciphertext. */
export async function makeQuote(env, { tool, params }) {
  const ctx = await setup(env);
  const def = TOOLS[tool];
  if (!def) throw new ToolError(`Unknown tool "${tool}"`, 404);
  const ran = await runTool(env, tool, params);
  const plaintext = te.encode(JSON.stringify(safe(ran)));
  const orderId = olv.randomBytes(32);
  const amount = def.price;
  const key = olv.deriveKey(ctx.keySeed, orderId, ctx.mint, amount);
  const sealed = olv.sealDelivery(plaintext, key);
  const deadline = BigInt(Math.floor(Date.now() / 1000) + QUOTE_TTL_SECS);
  const quote = await olv.signQuote(ctx.agent, {
    orderId: olv.toHex(orderId),
    agent: ctx.agent.address,
    mint: ctx.mint,
    amount,
    deadline,
    commitment: olv.toHex(sealed.commitment),
    blobHash: olv.toHex(sealed.blobHash),
    plaintextHash: olv.toHex(sealed.plaintextHash),
  });
  return { tool, quote: safe(quote), blob: b64(sealed.blob), program: olv.PROGRAM_ID, network: ctx.network };
}

/** Unsigned lock transaction for a buyer's own wallet to sign. */
export async function lockTransaction(env, { buyer, quote }) {
  const ctx = await setup(env);
  let buyerAddress;
  try {
    buyerAddress = address(String(buyer));
  } catch {
    throw new ToolError("buyer is not a valid address");
  }
  if (!quote || quote.agent !== ctx.agent.address || !(await olv.verifyQuote(quote))) {
    throw new ToolError("The quote is not a valid signed quote from this agent.");
  }
  const orderId = hex32("orderId", quote.orderId);
  const buyerToken = await olv.ata(buyerAddress, ctx.mint);
  const bal = await ctx.rpc.getTokenAccountBalance(buyerToken, { commitment: "confirmed" }).send().catch(() => null);
  if (!bal || BigInt(bal.value.amount) < BigInt(quote.amount)) {
    throw new ToolError("This wallet does not hold enough of the payment token.", 402);
  }
  const ix = await olv.createInstruction({
    buyer: buyerAddress,
    agent: ctx.agent.address,
    mint: ctx.mint,
    buyerToken,
    orderId,
    amount: BigInt(quote.amount),
    deadline: BigInt(quote.deadline),
    commitment: hex32("commitment", quote.commitment),
  });
  const unsigned = await olv.buildUnsignedTransaction({ rpc: ctx.rpc, feePayer: buyerAddress, instructions: [ix] });
  return {
    ...unsigned,
    escrow: await olv.escrowAddress(buyerAddress, orderId),
    program: olv.PROGRAM_ID,
    note: "Sign and submit with your own wallet. The funds can be refunded after the deadline if the agent never claims.",
  };
}

/** Forward a buyer-signed lock transaction. Only Olivine instructions are accepted. */
export async function submitSigned(env, { transaction }) {
  const ctx = await setup(env);
  let tx;
  let message;
  try {
    tx = getTransactionDecoder().decode(getBase64Encoder().encode(String(transaction)));
    message = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
  } catch {
    throw new ToolError("transaction is not a valid base64 transaction");
  }
  const programs = message.instructions.map((i) => message.staticAccounts[i.programAddressIndex]);
  if (!programs.length || programs.some((p) => p !== olv.PROGRAM_ID && p !== COMPUTE_BUDGET)) {
    throw new ToolError("Only Olivine instructions can be submitted through this endpoint.");
  }
  const signature = getSignatureFromTransaction(tx);
  try {
    await ctx.rpc.sendTransaction(String(transaction), { encoding: "base64", preflightCommitment: "confirmed" }).send();
  } catch (e) {
    const logs = e?.cause?.context?.logs ?? [];
    throw new ToolError(`The network rejected the transaction: ${e?.cause?.message ?? e?.message}${logs.length ? " | " + logs.slice(-2).join(" | ") : ""}`, 422);
  }
  const started = Date.now();
  while (Date.now() - started < 40_000) {
    const { value } = await ctx.rpc.getSignatureStatuses([signature]).send();
    const st = value[0];
    if (st?.err) throw new ToolError(`The transaction failed onchain: ${JSON.stringify(st.err, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`, 422);
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) {
      return { signature, explorer: explorer(ctx, signature) };
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  throw new ToolError("The transaction was sent but is not confirmed yet. Check the signature on an explorer.", 504);
}

/** Claim an open escrow if it matches a quote we issued. Returns the revealed key. */
export async function release(env, escrowAddress) {
  const ctx = await setup(env);
  let escrow;
  try {
    escrow = address(String(escrowAddress ?? ""));
  } catch {
    throw new ToolError("escrow is not a valid address");
  }
  const state = await olv.fetchEscrow(ctx.rpc, escrow);
  if (!state) throw new ToolError("No open Olivine escrow at that address (already claimed, refunded, or never created).", 404);
  if ((await olv.escrowAddress(state.buyer, state.orderId)) !== escrow) throw new ToolError("Address is not the escrow PDA for its order.");
  if (state.agent !== ctx.agent.address) throw new ToolError("This escrow pays a different agent.");
  if (state.mint !== ctx.mint) throw new ToolError("This escrow uses a different mint than the one this agent accepts.");
  if (BigInt(Math.floor(Date.now() / 1000)) > state.deadline) throw new ToolError("The escrow deadline has passed. The buyer can refund.", 410);

  const key = olv.deriveKey(ctx.keySeed, state.orderId, state.mint, state.amount);
  if (olv.toHex(olv.commitmentOf(key)) !== olv.toHex(state.commitment)) {
    throw new ToolError("Escrow does not match a quote from this agent: wrong amount, mint, or order.");
  }
  const agentAta = await olv.ata(ctx.agent.address, ctx.mint);
  const signature = await ctx.send(
    [
      olv.createAtaIdempotentInstruction(ctx.agent, ctx.agent.address, ctx.mint, agentAta),
      await olv.claimInstruction({ agent: ctx.agent, buyer: state.buyer, mint: ctx.mint, agentToken: agentAta, orderId: state.orderId, key }),
    ],
    ctx.agent,
  );
  return { signature, key: olv.toHex(key), amount: state.amount.toString(), explorer: explorer(ctx, signature) };
}

/** Cron: claim every open escrow that was locked for us and matches a quote. */
export async function sweepOpenEscrows(env) {
  const ctx = await setup(env);
  const accounts = await ctx.rpc
    .getProgramAccounts(olv.PROGRAM_ID, {
      encoding: "base64",
      commitment: "confirmed",
      filters: [
        { dataSize: 193n },
        { memcmp: { offset: 40n, bytes: ctx.agent.address, encoding: "base58" } },
      ],
    })
    .send();
  const out = [];
  for (const { pubkey } of accounts) {
    try {
      out.push({ escrow: pubkey, ...(await release(env, pubkey)) });
    } catch (e) {
      out.push({ escrow: pubkey, skipped: String(e.message) });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Public feed straight from chain events.

export async function feed(env, limit = 20) {
  const ctx = await setup(env).catch(() => null);
  if (env.PROGRAM_ID) olv.setProgramId(env.PROGRAM_ID);
  const rpc = ctx?.rpc ?? createSolanaRpc(rpcUrl(env));
  const sigs = (await rpc.getSignaturesForAddress(olv.PROGRAM_ID, { limit: 40, commitment: "confirmed" }).send()).filter((s) => !s.err);
  const rows = await Promise.all(
    sigs.slice(0, 30).map(async (s) => {
      try {
        const tx = await rpc.getTransaction(s.signature, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "confirmed" }).send();
        const events = olv.parseEvents(tx?.meta?.logMessages ?? []);
        return events.map((e) => ({
          type: e.type,
          signature: s.signature,
          time: s.blockTime ? Number(s.blockTime) * 1000 : null,
          amount: e.amount.toString(),
          orderId: olv.toHex(e.orderId).slice(0, 12),
          agent: e.agent ?? null,
          buyer: e.buyer ?? null,
        }));
      } catch {
        return [];
      }
    }),
  );
  return rows.flat().sort((a, b) => (b.time ?? 0) - (a.time ?? 0)).slice(0, limit);
}

// ---------------------------------------------------------------------------
// Live demo: Olivine's own wallet buys from Olivine's own agent on the real network.
// It exists so a visitor can watch the full cycle without a wallet. It is labelled as ours.

let lastDemoAt = 0;
export async function demoTargets(ctx, env) {
  if (env.DEMO_TARGETS) return JSON.parse(env.DEMO_TARGETS);
  const list = [
    { tool: "holders", params: { mint: ctx.mint } },
    { tool: "wallet", params: { wallet: ctx.agent.address } },
  ];
  const last = await ctx.rpc.getSignaturesForAddress(ctx.agent.address, { limit: 1, commitment: "confirmed" }).send().catch(() => []);
  if (last[0]) list.push({ tool: "decode", params: { signature: last[0].signature } });
  return list;
}

export async function runDemo(env, emit = () => {}) {
  const ctx = await setup(env);
  if (!/^[0-9a-f]{64}$/.test(env.DEMO_BUYER_SEED ?? "")) throw new ToolError("The live demo is not configured.", 503);
  if (Date.now() - lastDemoAt < 6000) throw new ToolError("The demo wallet is busy. Try again in a few seconds.", 429);
  lastDemoAt = Date.now();

  const buyer = await createKeyPairSignerFromPrivateKeyBytes(olv.fromHex(env.DEMO_BUYER_SEED));
  const targets = await demoTargets(ctx, env);
  const pick = targets[Math.floor(Date.now() / 1000) % targets.length];
  const buyerAta = await olv.ata(buyer.address, ctx.mint);
  const steps = [];
  const mark = async (name, fn) => {
    const t = Date.now();
    emit({ type: "step", step: name, status: "running" });
    const value = await fn();
    const row = { step: name, ms: Date.now() - t, ...(value?.signature ? { signature: value.signature, explorer: explorer(ctx, value.signature) } : {}) };
    steps.push(row);
    emit({ type: "step", status: "done", ...row });
    return value;
  };

  const q = await mark("quote", () => makeQuote(env, pick));
  if (!(await olv.verifyQuote(q.quote))) throw new ToolError("The quote signature did not verify.", 500);
  const blob = unb64(q.blob);
  if (olv.toHex(olv.sha256(blob)) !== q.quote.blobHash) throw new ToolError("The ciphertext does not match the quoted hash.", 500);

  const orderId = hex32("orderId", q.quote.orderId);
  const lock = await mark("lock", async () => ({
    signature: await ctx.send(
      [
        await olv.createInstruction({
          buyer,
          agent: ctx.agent.address,
          mint: ctx.mint,
          buyerToken: buyerAta,
          orderId,
          amount: BigInt(q.quote.amount),
          deadline: BigInt(q.quote.deadline),
          commitment: hex32("commitment", q.quote.commitment),
        }),
      ],
      buyer,
    ),
  })).catch((e) => {
    throw new ToolError(`The demo wallet could not lock funds: ${String(e.message).split("\n")[0]}`, 503);
  });
  const escrow = await olv.escrowAddress(buyer.address, orderId);
  const claim = await mark("claim", () => release(env, escrow));
  const plaintext = await mark("decrypt", async () => olv.openDelivery(blob, olv.fromHex(claim.key)));
  const text = td.decode(plaintext);
  return {
    label: "Purchase made by Olivine's own demo wallet from Olivine's own agent.",
    tool: pick.tool,
    amount: q.quote.amount,
    steps,
    escrow,
    lockTx: lock.signature,
    claimTx: claim.signature,
    result: JSON.parse(text),
    plaintextMatchesQuote: olv.toHex(olv.sha256(plaintext)) === q.quote.plaintextHash,
    totalMs: steps.reduce((s, x) => s + x.ms, 0),
  };
}
