// Browser checkout. Talks to the Worker for quotes, the lock transaction and the claim,
// and to the buyer's own wallet (Wallet Standard) for the single signature.
import { getWallets } from "@wallet-standard/app";
import { fromHex, openDelivery, sha256, toHex, verifyQuote } from "olivine-sdk";

const b64ToBytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const bytesToB64 = (b) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};

const usable = (w) => w.features["standard:connect"] && w.features["solana:signTransaction"];

export function listWallets() {
  return getWallets().get().filter(usable).map((w) => ({ name: w.name, icon: w.icon, wallet: w }));
}

export function onWalletsChange(cb) {
  const reg = getWallets();
  const off1 = reg.on("register", cb);
  const off2 = reg.on("unregister", cb);
  return () => {
    off1();
    off2();
  };
}

export async function connect(wallet) {
  const { accounts } = await wallet.features["standard:connect"].connect();
  if (!accounts?.length) throw new Error("The wallet did not share an account.");
  return accounts[0];
}

async function api(base, path, body) {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json;
}

/**
 * Full purchase. `onStep({ step, status, detail })` reports progress.
 * Returns { result, quote, lockTx, claimTx, matchesQuotedHash }.
 */
export async function buy({ base = "", wallet, account, network, tool, params, onStep = () => {} }) {
  const step = async (name, label, fn) => {
    onStep({ step: name, label, status: "running" });
    try {
      const value = await fn();
      onStep({ step: name, label, status: "done", detail: value?.detail });
      return value;
    } catch (e) {
      onStep({ step: name, label, status: "error", detail: e.message });
      throw e;
    }
  };

  const q = await step("quote", "Agent runs the tool and encrypts the result", () => api(base, "/v1/quote", { tool, params }));
  await step("verify", "Check the agent's signature and the ciphertext hash", async () => {
    if (!(await verifyQuote(q.quote))) throw new Error("The quote signature does not verify. Nothing was paid.");
    if (toHex(sha256(b64ToBytes(q.blob))) !== q.quote.blobHash) throw new Error("The ciphertext does not match the signed hash. Nothing was paid.");
  });

  const lock = await step("build", "Build the lock transaction", () => api(base, "/v1/lock-tx", { buyer: account.address, quote: q.quote }));
  const signed = await step("sign", "Approve one transaction in your wallet", async () => {
    const [out] = await wallet.features["solana:signTransaction"].signTransaction({
      account,
      transaction: b64ToBytes(lock.transaction),
      chain: network === "devnet" ? "solana:devnet" : "solana:mainnet",
    });
    return { signedTransaction: out.signedTransaction };
  });
  const sent = await step("lock", "Price locked in escrow", async () => {
    const r = await api(base, "/v1/submit", { transaction: bytesToB64(signed.signedTransaction) });
    return { ...r, detail: r.explorer };
  });
  const claim = await step("claim", "Agent claims and publishes the key", async () => {
    const r = await api(base, "/v1/release", { escrow: lock.escrow });
    return { ...r, detail: r.explorer };
  });
  const plain = await step("decrypt", "Decrypt your result", async () => openDelivery(b64ToBytes(q.blob), fromHex(claim.key)));
  const matchesQuotedHash = toHex(sha256(plain)) === q.quote.plaintextHash;
  return {
    result: JSON.parse(new TextDecoder().decode(plain)),
    quote: q.quote,
    lockTx: sent.signature,
    claimTx: claim.signature,
    escrow: lock.escrow,
    matchesQuotedHash,
  };
}
