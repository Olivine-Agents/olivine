// Olivine client: protocol crypto, instruction builders, account and event decoding.
// No framework: only @solana/kit plus noble hashes and ciphers.
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  createTransactionMessage,
  getAddressEncoder,
  compileTransaction,
  getBase64Decoder,
  getBase64Encoder,
  getBase64EncodedWireTransaction,
  setTransactionMessageFeePayer,
  getProgramDerivedAddress,
  getSignatureFromTransaction,
  getAddressDecoder,
  getU64Encoder,
  getI64Encoder,
  pipe,
  sendAndConfirmTransactionFactory,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  getPublicKeyFromAddress,
  signBytes,
  verifySignature,
} from "@solana/kit";
import { sha256 } from "@noble/hashes/sha2.js";
import { hmac } from "@noble/hashes/hmac.js";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";

/** Program ids per network. The default is mainnet; call `setProgramId(DEVNET_PROGRAM_ID)` for devnet. */
export const MAINNET_PROGRAM_ID = address("5dSrXRsdgPuEd1VZgPtyrFFGrNcpMSujdGmwnTxe4CDh");
export const DEVNET_PROGRAM_ID = address("2RCNmfmZ8KoeTierBy5Msug5sARq1MWKRLYNycD118FQ");
export let PROGRAM_ID = MAINNET_PROGRAM_ID;
export function setProgramId(id) {
  PROGRAM_ID = address(id);
}
export const TOKEN_PROGRAM = address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const SYSTEM_PROGRAM = address("11111111111111111111111111111111");

export const MIN_TIMEOUT_SECS = 30;
export const MAX_TIMEOUT_SECS = 7 * 24 * 60 * 60;
export const MAX_AMOUNT = 50_000_000n;

const te = new TextEncoder();
const addrEnc = getAddressEncoder();
const addrDec = getAddressDecoder();
const u64 = getU64Encoder();
const i64 = getI64Encoder();

export const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
export const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));
export const toHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export const fromHex = (h) => Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16)));
const disc = (name) => sha256(te.encode(name)).slice(0, 8);
const DISC = {
  create: disc("global:create"),
  claim: disc("global:claim"),
  refund: disc("global:refund"),
  escrow: disc("account:Escrow"),
  created: disc("event:Created"),
  claimed: disc("event:Claimed"),
  refunded: disc("event:Refunded"),
};

// ---------------------------------------------------------------------------
// Delivery crypto. The agent encrypts the result with a random key K, sends the
// blob to the buyer, and commits to sha256(K). K is revealed onchain by `claim`.

/**
 * Stateless per-order key: the agent can re-derive K at claim time from its secret seed,
 * the order id, the mint and the amount. If the buyer locks a different amount or mint than
 * quoted, the derived key does not match the escrow commitment and the agent cannot claim.
 */
export function deriveKey(seed, orderId, mint, amount) {
  return hmac(sha256, seed, concat(te.encode("olivine-k1"), orderId, addrEnc.encode(mint), u64.encode(BigInt(amount))));
}

/** Seal a result. `blob` goes to the buyer; `key` stays with the agent until claim. */
export function sealDelivery(plaintext, fixedKey) {
  const key = fixedKey ?? randomBytes(32);
  const nonce = randomBytes(24);
  const blob = concat(nonce, xchacha20poly1305(key, nonce).encrypt(plaintext));
  return {
    key,
    blob,
    commitment: sha256(key),
    blobHash: sha256(blob),
    plaintextHash: sha256(plaintext),
  };
}

/** Decrypt a blob with the key revealed by `claim`. Throws if the key is wrong. */
export function openDelivery(blob, key) {
  return xchacha20poly1305(key, blob.slice(0, 24)).decrypt(blob.slice(24));
}

export const commitmentOf = (key) => sha256(key);

// ---------------------------------------------------------------------------
// Signed quote. The buyer verifies it before locking funds.

function quoteBytes(q) {
  return te.encode(
    [
      "olivine-quote-v1",
      q.orderId,
      q.agent,
      q.mint,
      q.amount.toString(),
      q.deadline.toString(),
      q.commitment,
      q.blobHash,
      q.plaintextHash,
    ].join("\n"),
  );
}

/** `fields` use hex for 32-byte values and base58 for addresses. */
export async function signQuote(agentSigner, fields) {
  const sig = await signBytes(agentSigner.keyPair.privateKey, quoteBytes(fields));
  return { ...fields, signature: toHex(sig) };
}

export async function verifyQuote(quote) {
  const pub = await getPublicKeyFromAddress(address(quote.agent));
  return verifySignature(pub, fromHex(quote.signature), quoteBytes(quote));
}

// ---------------------------------------------------------------------------
// Addresses

export async function escrowAddress(buyer, orderId) {
  const [pda] = await getProgramDerivedAddress({
    programAddress: PROGRAM_ID,
    seeds: [te.encode("escrow"), addrEnc.encode(buyer), orderId],
  });
  return pda;
}

export async function vaultAddress(escrow) {
  const [pda] = await getProgramDerivedAddress({
    programAddress: PROGRAM_ID,
    seeds: [te.encode("vault"), addrEnc.encode(escrow)],
  });
  return pda;
}

const ATA_PROGRAM = address("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
export async function ata(owner, mint) {
  const [pda] = await getProgramDerivedAddress({
    programAddress: ATA_PROGRAM,
    seeds: [addrEnc.encode(owner), addrEnc.encode(TOKEN_PROGRAM), addrEnc.encode(mint)],
  });
  return pda;
}

// ---------------------------------------------------------------------------
// Instructions. Accounts accept either an address or a signer object.

const addr = (x) => (typeof x === "string" ? x : x.address);
function meta(x, role) {
  return typeof x === "string" ? { address: x, role } : { address: x.address, role, signer: x };
}
const { READONLY, WRITABLE, READONLY_SIGNER, WRITABLE_SIGNER } = AccountRole;

export async function createInstruction({ buyer, agent, mint, buyerToken, orderId, amount, deadline, commitment }) {
  const escrow = await escrowAddress(addr(buyer), orderId);
  const vault = await vaultAddress(escrow);
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      meta(buyer, WRITABLE_SIGNER),
      meta(agent, READONLY),
      meta(mint, READONLY),
      meta(buyerToken, WRITABLE),
      meta(escrow, WRITABLE),
      meta(vault, WRITABLE),
      meta(TOKEN_PROGRAM, READONLY),
      meta(SYSTEM_PROGRAM, READONLY),
    ],
    data: concat(DISC.create, orderId, u64.encode(amount), i64.encode(deadline), commitment),
  };
}

export async function claimInstruction({ agent, buyer, mint, agentToken, orderId, key }) {
  const escrow = await escrowAddress(addr(buyer), orderId);
  const vault = await vaultAddress(escrow);
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      meta(agent, READONLY_SIGNER),
      meta(addr(buyer), WRITABLE),
      meta(mint, READONLY),
      meta(escrow, WRITABLE),
      meta(vault, WRITABLE),
      meta(agentToken, WRITABLE),
      meta(TOKEN_PROGRAM, READONLY),
    ],
    data: concat(DISC.claim, key),
  };
}

export async function refundInstruction({ buyer, mint, buyerToken, orderId }) {
  const escrow = await escrowAddress(addr(buyer), orderId);
  const vault = await vaultAddress(escrow);
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      meta(buyer, WRITABLE_SIGNER),
      meta(mint, READONLY),
      meta(escrow, WRITABLE),
      meta(vault, WRITABLE),
      meta(buyerToken, WRITABLE),
      meta(TOKEN_PROGRAM, READONLY),
    ],
    data: DISC.refund,
  };
}

/** Idempotent create-ATA instruction (payer funds it, owner is the wallet). */
export function createAtaIdempotentInstruction(payer, owner, mint, tokenAccount) {
  return {
    programAddress: ATA_PROGRAM,
    accounts: [
      meta(payer, WRITABLE_SIGNER),
      meta(tokenAccount, WRITABLE),
      meta(addr(owner), READONLY),
      meta(mint, READONLY),
      meta(SYSTEM_PROGRAM, READONLY),
      meta(TOKEN_PROGRAM, READONLY),
    ],
    data: Uint8Array.of(1),
  };
}

// ---------------------------------------------------------------------------
// Account and event decoding

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Decode a raw Escrow account (Uint8Array). Returns null if it is not one. */
export function decodeEscrow(data) {
  if (data.length < 193 || !same(data.slice(0, 8), DISC.escrow)) return null;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let o = 8;
  const pk = () => {
    const v = addrDec.decode(data.slice(o, o + 32));
    o += 32;
    return v;
  };
  const buyer = pk();
  const agent = pk();
  const mint = pk();
  const amount = dv.getBigUint64(o, true);
  o += 8;
  const createdAt = dv.getBigInt64(o, true);
  o += 8;
  const deadline = dv.getBigInt64(o, true);
  o += 8;
  const commitment = data.slice(o, o + 32);
  o += 32;
  const orderId = data.slice(o, o + 32);
  o += 32;
  return { buyer, agent, mint, amount, createdAt, deadline, commitment, orderId, bump: data[o] };
}

/** Parse Anchor events out of transaction log lines. */
export function parseEvents(logMessages = []) {
  const b64 = getBase64Encoder();
  const out = [];
  for (const line of logMessages) {
    if (!line.startsWith("Program data: ")) continue;
    const raw = Uint8Array.from(b64.encode(line.slice("Program data: ".length)));
    const d = raw.slice(0, 8);
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const pk = (o) => addrDec.decode(raw.slice(o, o + 32));
    if (same(d, DISC.claimed)) {
      out.push({
        type: "claimed",
        escrow: pk(8),
        agent: pk(40),
        orderId: raw.slice(72, 104),
        key: raw.slice(104, 136),
        amount: dv.getBigUint64(136, true),
      });
    } else if (same(d, DISC.created)) {
      out.push({
        type: "created",
        escrow: pk(8),
        buyer: pk(40),
        agent: pk(72),
        mint: pk(104),
        orderId: raw.slice(136, 168),
        amount: dv.getBigUint64(168, true),
        deadline: dv.getBigInt64(176, true),
        commitment: raw.slice(184, 216),
      });
    } else if (same(d, DISC.refunded)) {
      out.push({
        type: "refunded",
        escrow: pk(8),
        buyer: pk(40),
        orderId: raw.slice(72, 104),
        amount: dv.getBigUint64(104, true),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sending

/** Build a sender: `send([ix...], feePayerSigner)` signs, sends, confirms, and returns the signature. */
export function createSender({ rpc, rpcSubscriptions }) {
  const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions });
  return async function send(instructions, feePayer, { commitment = "confirmed" } = {}) {
    const { value: latestBlockhash } = await rpc.getLatestBlockhash().send();
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(feePayer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
      (m) => appendTransactionMessageInstructions(instructions, m),
    );
    const signed = await signTransactionMessageWithSigners(message);
    await sendAndConfirm(signed, { commitment });
    return getSignatureFromTransaction(signed);
  };
}

/**
 * Same as `createSender` but confirms by polling, so it needs no websocket.
 * Use this in Workers and scripts. Throws with the simulation error on failure.
 */
export function createPollingSender({ rpc, timeoutMs = 45_000 }) {
  return async function send(instructions, feePayer, { commitment = "confirmed" } = {}) {
    const { value: latestBlockhash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(feePayer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
      (m) => appendTransactionMessageInstructions(instructions, m),
    );
    const signed = await signTransactionMessageWithSigners(message);
    const signature = getSignatureFromTransaction(signed);
    const wire = getBase64EncodedWireTransaction(signed);
    try {
      await rpc.sendTransaction(wire, { encoding: "base64", preflightCommitment: "confirmed" }).send();
    } catch (e) {
      const logs = e?.cause?.context?.logs ?? e?.context?.logs;
      const err = new Error(`${e?.cause?.message ?? e?.message ?? e}${logs ? `\n${logs.slice(-4).join("\n")}` : ""}`);
      err.logs = logs;
      throw err;
    }
    const want = commitment === "finalized" ? ["finalized"] : ["confirmed", "finalized"];
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const { value } = await rpc.getSignatureStatuses([signature]).send();
      const st = value[0];
      if (st?.err) throw new Error(`transaction failed: ${JSON.stringify(st.err, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`);
      if (st && want.includes(st.confirmationStatus)) return signature;
      await new Promise((r) => setTimeout(r, 600));
    }
    throw new Error(`timed out waiting for ${signature}`);
  };
}

/** Unsigned base64 wire transaction for a wallet to sign (used by the MCP `build_lock_tx` tool). */
export async function buildUnsignedTransaction({ rpc, feePayer, instructions }) {
  const { value: latestBlockhash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(address(feePayer), m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  return { transaction: getBase64EncodedWireTransaction(compileTransaction(message)), lastValidBlockHeight: latestBlockhash.lastValidBlockHeight.toString() };
}

/** Fetch the logs of a confirmed transaction and return its Olivine events. */
export async function eventsOf(rpc, signature) {
  const tx = await rpc
    .getTransaction(signature, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "confirmed" })
    .send();
  return parseEvents(tx?.meta?.logMessages ?? []);
}

export async function fetchEscrow(rpc, escrow) {
  const res = await rpc.getAccountInfo(escrow, { encoding: "base64", commitment: "confirmed" }).send();
  if (!res.value || res.value.owner !== PROGRAM_ID) return null;
  const bytes = Uint8Array.from(getBase64Encoder().encode(res.value.data[0]));
  return decodeEscrow(bytes);
}

export { getBase64Decoder, sha256 };
