// Devnet end-to-end for the Olivine escrow program.
// Runs: happy path (pay, claim, decrypt), wrong key, early refund, timeout refund,
// claim after deadline, amount cap. Keys live in ../.devnet-keys.json (gitignored).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import {
  address,
  createKeyPairSignerFromPrivateKeyBytes,
  createSolanaRpc,
  generateKeyPairSigner,
  lamports,
} from "@solana/kit";
import { getInitializeMint2Instruction, getMintSize, getMintToInstruction, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { getCreateAccountInstruction, getTransferSolInstruction } from "@solana-program/system";
import {
  PROGRAM_ID,
  DEVNET_PROGRAM_ID,
  setProgramId,
  ata,
  claimInstruction,
  createAtaIdempotentInstruction,
  createInstruction,
  createPollingSender,
  escrowAddress,
  eventsOf,
  fetchEscrow,
  openDelivery,
  randomBytes,
  refundInstruction,
  sealDelivery,
  signQuote,
  toHex,
  verifyQuote,
  fromHex,
  vaultAddress,
} from "../src/index.mjs";

setProgramId(DEVNET_PROGRAM_ID); // the SDK defaults to mainnet
const root = new URL("../../", import.meta.url);
const varsFile = [new URL("worker/.dev.vars", root), new URL(".dev.vars", root)].find((u) => existsSync(u));
const vars = varsFile
  ? Object.fromEntries(
      readFileSync(varsFile, "utf8")
        .split(/\r?\n/)
        .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/))
        .filter(Boolean)
        .map((m) => [m[1], m[2]]),
    )
  : {};
const key = process.env.HELIUS_API_KEY ?? vars.HELIUS_API_KEY;
const http = key ? `https://devnet.helius-rpc.com/?api-key=${key}` : "https://api.devnet.solana.com";
const ws = key ? `wss://devnet.helius-rpc.com/?api-key=${key}` : "wss://api.devnet.solana.com";
const rpc = createSolanaRpc(http);
const send = createPollingSender({ rpc });

const KEYS = new URL("../.devnet-keys.json", import.meta.url);
const store = existsSync(KEYS) ? JSON.parse(readFileSync(KEYS, "utf8")) : {};
for (const n of ["buyer", "agent", "mintAuthority", "mint"]) {
  store[n] ??= Buffer.from(randomBytes(32)).toString("hex");
}
writeFileSync(KEYS, JSON.stringify(store, null, 2));
const signerOf = (n) => createKeyPairSignerFromPrivateKeyBytes(Uint8Array.from(Buffer.from(store[n], "hex")));
const [buyer, agent, mintAuthority, mintSigner] = await Promise.all(["buyer", "agent", "mintAuthority", "mint"].map(signerOf));
const mint = mintSigner.address;

const link = (sig) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
const log = (...a) => console.log(...a);
const tokenBalance = async (acct) => {
  const r = await rpc.getTokenAccountBalance(acct, { commitment: "confirmed" }).send().catch(() => null);
  return r ? BigInt(r.value.amount) : null;
};
const chainNow = async () => {
  const slot = await rpc.getSlot({ commitment: "confirmed" }).send();
  return await rpc.getBlockTime(slot).send();
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (cond, label) => {
  log(`  ${cond ? "PASS" : "FAIL"}  ${label}`);
  if (!cond) failures++;
};
async function expectFail(fn, label) {
  try {
    await fn();
    check(false, `${label} (expected a failure, tx succeeded)`);
  } catch (e) {
    const msg = String(e?.cause?.message ?? e?.message ?? e).split("\n")[0];
    check(true, `${label} -> rejected (${msg.slice(0, 90)})`);
  }
}

// ---- funding
async function ensureSol(signer, min) {
  const bal = async () => (await rpc.getBalance(signer.address, { commitment: "confirmed" }).send()).value;
  if ((await bal()) >= min) return;
  // The public faucets are rate limited, so top up from the deployer wallet when it has the SOL.
  if (store.deployer) {
    const deployer = await createKeyPairSignerFromPrivateKeyBytes(Uint8Array.from(Buffer.from(store.deployer, "hex")));
    const need = min - (await bal());
    const have = (await rpc.getBalance(deployer.address, { commitment: "confirmed" }).send()).value;
    if (have > need + 20_000_000n) {
      await send([getTransferSolInstruction({ source: deployer, destination: signer.address, amount: need })], deployer);
      log(`  funded ${signer.address} with ${Number(need) / 1e9} SOL from the deployer`);
    }
  }
  if ((await bal()) < min) {
    try {
      await rpc.requestAirdrop(signer.address, lamports(1_000_000_000n)).send();
      for (let i = 0; i < 30 && (await bal()) < min; i++) await sleep(2000);
    } catch (e) {
      log(`  airdrop failed for ${signer.address}: ${e.message}`);
    }
  }
  if ((await bal()) < min) {
    log(`Fund ${signer.address} with >= ${Number(min) / 1e9} devnet SOL (https://faucet.solana.com) and rerun.`);
    process.exit(2);
  }
}
log("program", PROGRAM_ID);
const progInfo = await rpc.getAccountInfo(PROGRAM_ID, { encoding: "base64" }).send();
if (!progInfo.value?.executable) {
  log("Program is not deployed on devnet yet. Deploy olivine.so first.");
  process.exit(3);
}
log("buyer", buyer.address, "agent", agent.address, "mint", mint);
await ensureSol(buyer, 300_000_000n);
await ensureSol(agent, 100_000_000n);
await ensureSol(mintAuthority, 50_000_000n);

// ---- test mint + balances
const buyerAta = await ata(buyer.address, mint);
const agentAta = await ata(agent.address, mint);
if (!(await rpc.getAccountInfo(mint, { encoding: "base64" }).send()).value) {
  log("creating test mint (6 decimals)");
  const space = BigInt(getMintSize());
  const rent = await rpc.getMinimumBalanceForRentExemption(space).send();
  await send(
    [
      getCreateAccountInstruction({ payer: mintAuthority, newAccount: mintSigner, lamports: rent, space, programAddress: TOKEN_PROGRAM_ADDRESS }),
      getInitializeMint2Instruction({ mint, decimals: 6, mintAuthority: mintAuthority.address }),
    ],
    mintAuthority,
  );
}
if ((await tokenBalance(buyerAta)) === null || (await tokenBalance(buyerAta)) < 10_000_000n) {
  await send(
    [
      createAtaIdempotentInstruction(buyer, buyer.address, mint, buyerAta),
      createAtaIdempotentInstruction(buyer, agent.address, mint, agentAta),
      getMintToInstruction({ mint, token: buyerAta, mintAuthority, amount: 40_000_000n }),
    ],
    buyer,
  );
}
log("buyer tokens", await tokenBalance(buyerAta), "agent tokens", await tokenBalance(agentAta));

// ---- helpers for the protocol flow
async function quoteFor(text, amount, ttl) {
  const plain = new TextEncoder().encode(text);
  const delivery = sealDelivery(plain);
  const orderId = randomBytes(32);
  const deadline = (await chainNow()) + BigInt(ttl);
  const quote = await signQuote(agent, {
    orderId: toHex(orderId),
    agent: agent.address,
    mint,
    amount,
    deadline,
    commitment: toHex(delivery.commitment),
    blobHash: toHex(delivery.blobHash),
    plaintextHash: toHex(delivery.plaintextHash),
  });
  return { plain, delivery, orderId, deadline, quote };
}
const buildCreate = async (o, amount) =>
  createInstruction({ buyer, agent: agent.address, mint, buyerToken: buyerAta, orderId: o.orderId, amount, deadline: o.deadline, commitment: o.delivery.commitment });

// 1. happy path
log("\n[1] pay, claim, decrypt");
{
  const amount = 1_500_000n;
  const o = await quoteFor('{"tool":"holders","mint":"demo","top10_pct":41.2}', amount, 120);
  check(await verifyQuote(o.quote), "buyer verified the agent's signed quote");
  check(toHex((await import("@noble/hashes/sha2.js")).sha256(o.delivery.blob)) === o.quote.blobHash, "ciphertext matches the quoted hash");
  const buyerBefore = await tokenBalance(buyerAta);
  const agentBefore = await tokenBalance(agentAta);
  const sigCreate = await send([await buildCreate(o, amount)], buyer);
  log("  create", link(sigCreate));
  const escrow = await escrowAddress(buyer.address, o.orderId);
  const state = await fetchEscrow(rpc, escrow);
  check(state && state.amount === amount && toHex(state.commitment) === toHex(o.delivery.commitment), "escrow state holds amount and commitment");
  check((await tokenBalance(await vaultAddress(escrow))) === amount, "vault holds the locked amount");
  check((await tokenBalance(buyerAta)) === buyerBefore - amount, "buyer balance dropped");
  const sigClaim = await send(
    [await claimInstruction({ agent, buyer: buyer.address, mint, agentToken: agentAta, orderId: o.orderId, key: o.delivery.key })],
    agent,
  );
  log("  claim ", link(sigClaim));
  const ev = (await eventsOf(rpc, sigClaim)).find((e) => e.type === "claimed");
  check(ev && toHex(ev.key) === toHex(o.delivery.key), "buyer reads K from the onchain Claimed event");
  const opened = openDelivery(o.delivery.blob, ev.key);
  check(new TextDecoder().decode(opened) === new TextDecoder().decode(o.plain), "decrypted result equals the original");
  check((await tokenBalance(agentAta)) === agentBefore + amount, "agent received the payment");
  check((await fetchEscrow(rpc, escrow)) === null, "escrow account closed");
}

// 2. wrong key
log("\n[2] wrong key is rejected");
{
  const amount = 500_000n;
  const o = await quoteFor("secret", amount, 120);
  await send([await buildCreate(o, amount)], buyer);
  await expectFail(
    async () => send([await claimInstruction({ agent, buyer: buyer.address, mint, agentToken: agentAta, orderId: o.orderId, key: randomBytes(32) })], agent),
    "claim with a wrong key",
  );
  // another wallet cannot claim with the right key
  const thief = await generateKeyPairSigner();
  await expectFail(
    async () => send([await claimInstruction({ agent: thief, buyer: buyer.address, mint, agentToken: agentAta, orderId: o.orderId, key: o.delivery.key })], agent),
    "claim signed by a different agent",
  );
  await expectFail(
    async () => send([await refundInstruction({ buyer, mint, buyerToken: buyerAta, orderId: o.orderId })], buyer),
    "refund before the deadline",
  );
  // leave it open: it is refunded in step 3 after the deadline
  globalThis.__open = o;
}

// 3. amount cap and short deadline
log("\n[3] limits");
{
  const big = await quoteFor("big", 51_000_000n, 120);
  await expectFail(async () => send([await buildCreate(big, 51_000_000n)], buyer), "amount above the cap");
  const soon = await quoteFor("soon", 100_000n, 5);
  await expectFail(async () => send([await buildCreate(soon, 100_000n)], buyer), "deadline closer than 30 seconds");
}

// 4. timeout refund
log("\n[4] timeout refund and late claim");
{
  const o = globalThis.__open;
  const escrow = await escrowAddress(buyer.address, o.orderId);
  const state = await fetchEscrow(rpc, escrow);
  log("  waiting for the chain clock to pass the deadline", state.deadline.toString());
  while ((await chainNow()) <= state.deadline) await sleep(4000);
  await expectFail(
    async () => send([await claimInstruction({ agent, buyer: buyer.address, mint, agentToken: agentAta, orderId: o.orderId, key: o.delivery.key })], agent),
    "claim after the deadline",
  );
  const before = await tokenBalance(buyerAta);
  const sig = await send([await refundInstruction({ buyer, mint, buyerToken: buyerAta, orderId: o.orderId })], buyer);
  log("  refund", link(sig));
  check((await tokenBalance(buyerAta)) === before + 500_000n, "buyer got the tokens back");
  check((await fetchEscrow(rpc, escrow)) === null, "escrow account closed after refund");
}

log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
