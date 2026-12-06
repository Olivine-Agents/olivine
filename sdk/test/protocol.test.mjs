import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSigner } from "@solana/kit";
import {
  claimInstruction,
  commitmentOf,
  createInstruction,
  decodeEscrow,
  escrowAddress,
  openDelivery,
  randomBytes,
  refundInstruction,
  sealDelivery,
  signQuote,
  toHex,
  vaultAddress,
  verifyQuote,
} from "../src/index.mjs";

const text = new TextEncoder();

test("sealed delivery opens with the committed key only", () => {
  const plain = text.encode('{"holders":4213}');
  const d = sealDelivery(plain);
  assert.deepEqual(commitmentOf(d.key), d.commitment);
  assert.deepEqual(openDelivery(d.blob, d.key), plain);
  assert.throws(() => openDelivery(d.blob, randomBytes(32)));
});

test("tampered blob does not decrypt", () => {
  const d = sealDelivery(text.encode("hello"));
  const bad = d.blob.slice();
  bad[bad.length - 1] ^= 1;
  assert.throws(() => openDelivery(bad, d.key));
});

test("quote signature verifies and rejects edits", async () => {
  const agent = await generateKeyPairSigner();
  const d = sealDelivery(text.encode("x"));
  const quote = await signQuote(agent, {
    orderId: toHex(randomBytes(32)),
    agent: agent.address,
    mint: agent.address,
    amount: 10_000n,
    deadline: 1_900_000_000n,
    commitment: toHex(d.commitment),
    blobHash: toHex(d.blobHash),
    plaintextHash: toHex(d.plaintextHash),
  });
  assert.equal(await verifyQuote(quote), true);
  assert.equal(await verifyQuote({ ...quote, amount: 1n }), false);
});

test("instruction data layout", async () => {
  const buyer = await generateKeyPairSigner();
  const agent = await generateKeyPairSigner();
  const orderId = randomBytes(32);
  const ix = await createInstruction({
    buyer,
    agent: agent.address,
    mint: agent.address,
    buyerToken: buyer.address,
    orderId,
    amount: 5_000n,
    deadline: 1_900_000_000n,
    commitment: randomBytes(32),
  });
  assert.equal(ix.data.length, 8 + 32 + 8 + 8 + 32);
  assert.equal(ix.accounts.length, 8);
  const claim = await claimInstruction({
    agent,
    buyer: buyer.address,
    mint: agent.address,
    agentToken: agent.address,
    orderId,
    key: randomBytes(32),
  });
  assert.equal(claim.data.length, 40);
  assert.equal(claim.accounts.length, 7);
  const refund = await refundInstruction({ buyer, mint: agent.address, buyerToken: buyer.address, orderId });
  assert.equal(refund.data.length, 8);
  assert.equal(refund.accounts.length, 6);
});

test("pdas are deterministic and distinct", async () => {
  const buyer = await generateKeyPairSigner();
  const a = await escrowAddress(buyer.address, new Uint8Array(32).fill(1));
  const b = await escrowAddress(buyer.address, new Uint8Array(32).fill(2));
  assert.notEqual(a, b);
  assert.equal(a, await escrowAddress(buyer.address, new Uint8Array(32).fill(1)));
  assert.notEqual(await vaultAddress(a), a);
});

test("decodeEscrow rejects foreign data", () => {
  assert.equal(decodeEscrow(new Uint8Array(193)), null);
});
