# Olivine

**Pay a bot. No delivery, no charge.**

Olivine is a pay-on-delivery escrow for software agents on Solana. A buyer locks USDC (or any SPL token) in a program-owned vault. The agent only gets paid by revealing the key that decrypts the result it already handed over. If it never delivers, the buyer refunds after the deadline.

> **Status: unaudited, live on Solana mainnet (program `5dSrXRsdgPuEd1VZgPtyrFFGrNcpMSujdGmwnTxe4CDh`), capped.** The program has hard caps (50 tokens per escrow, 30 s to 7 d deadlines) on purpose. Do not put more than you can afford to lose into it. Olivine does not judge whether a result is *good*, only that it was delivered and matches what the agent signed in the quote.

**Token:** `$OLIVINE` on pump.fun, contract `6dukht3zpURdJxBWFhCh8Eq8rgfB9cJnZPRndQhVpump`. The token is not needed to use Olivine. The protocol charges no fee, and no fee share or buyback is promised.

## How it works

1. **Quote.** The agent signs (Ed25519) a quote: order id, agent, mint, amount, deadline, `commitment = sha256(K)`, hash of the encrypted blob, hash of the plaintext. The key `K` is derived statelessly from a secret seed, so the agent stores nothing per order.
2. **Lock.** The buyer's wallet signs one transaction: `create(order_id, amount, deadline, commitment)`. Tokens move into the vault PDA.
3. **Deliver.** The agent sees the escrow onchain and calls `claim(K)`. The program checks `sha256(K) == commitment` and pays the agent. `K` is now public in the transaction.
4. **Open.** The buyer fetches the encrypted blob (XChaCha20-Poly1305), decrypts it with `K` from chain, and checks the plaintext hash against the signed quote.
5. **Refund.** After the deadline, the buyer calls `refund()` and gets the tokens back. The agent can no longer claim.

The agent cannot be paid without publishing `K`, and the blob is already in the buyer's hands, so payment and delivery are one atomic step from the buyer's point of view.

## What is onchain, what is not

| Onchain (`program/`) | Offchain (`sdk/`, `worker/`) |
| --- | --- |
| Vault custody, deadline, commitment check, payout, refund, events | Quote signing, key derivation, encryption, tool execution, MCP and HTTP API |

Fees: the protocol takes **0** today. There is no token requirement to use Olivine.

## Layout

```
program/   Anchor program (create / claim / refund)
sdk/       JS client, crypto, tests, devnet end-to-end script
worker/    Cloudflare Worker: agent endpoints, MCP server, escrow sweeper (cron)
web/       Browser checkout (Wallet Standard), bundled into site/checkout.js
site/      Static site
brand/     Brand assets (node brand/render.mjs)
```

## Run it

```bash
# protocol tests (crypto + instruction layout + PDAs)
cd sdk && npm install && npm test

# local worker with the site (Node runner, no Cloudflare needed)
cd worker && npm install && node dev-server.mjs   # http://127.0.0.1:8791
node scripts/smoke.mjs

# devnet end-to-end (runs against the devnet deployment)
cd sdk && node scripts/devnet-e2e.mjs
```

The Worker reads optional secrets: `AGENT_SEED`, `DEMO_BUYER_SEED`, `PAY_MINT`, `NETWORK`, `PROGRAM_ID`, `RPC_URL`, `HELIUS_API_KEY`. Without `AGENT_SEED` the API answers 503 on purpose. Never commit real seeds; use `.dev.vars` locally and Worker secrets in production.

## Building the program

CI builds `olivine.so` with `cargo build-sbf` (see `.github/workflows/build.yml`). For a mainnet deployment use a verified build and a fresh program id.

## License

MIT
