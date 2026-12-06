// Close loader-v3 buffer accounts left behind by an interrupted deploy and return the rent to the deployer.
// Run: node scripts/reclaim-buffers.mjs   (uses DEVNET_RPC, or HELIUS_API_KEY from ../worker/.dev.vars)
import { readFileSync, existsSync } from "node:fs";
import { createSolanaRpc, createKeyPairSignerFromPrivateKeyBytes } from "@solana/kit";
import { getCloseInstruction, LOADER_V3_PROGRAM_ADDRESS } from "@solana-program/loader-v3";
import { createPollingSender } from "../src/index.mjs";

let RPC = process.env.DEVNET_RPC;
if (!RPC) {
  const vars = new URL("../../worker/.dev.vars", import.meta.url);
  const m = existsSync(vars) && readFileSync(vars, "utf8").match(/^HELIUS_API_KEY=(.+)$/m);
  RPC = m ? `https://devnet.helius-rpc.com/?api-key=${m[1].trim().replace(/^["']|["']$/g, "")}` : "https://api.devnet.solana.com";
}
const rpc = createSolanaRpc(RPC);
const send = createPollingSender({ rpc, timeoutMs: 60_000 });
const store = JSON.parse(readFileSync(new URL("../.devnet-keys.json", import.meta.url), "utf8"));
const deployer = await createKeyPairSignerFromPrivateKeyBytes(Uint8Array.from(Buffer.from(store.deployer, "hex")));

const found = await rpc
  .getProgramAccounts(LOADER_V3_PROGRAM_ADDRESS, {
    encoding: "base64",
    filters: [{ memcmp: { offset: 5n, bytes: deployer.address, encoding: "base58" } }],
    dataSlice: { offset: 0, length: 0 },
  })
  .send();
const list = (found.value ?? found).filter((a) => a.account.owner === LOADER_V3_PROGRAM_ADDRESS);
console.log(`deployer ${deployer.address}: ${list.length} loader-v3 account(s) with it as authority`);
for (const a of list) {
  const info = (await rpc.getAccountInfo(a.pubkey, { encoding: "base64" }).send()).value;
  const kind = info && Buffer.from(info.data[0], "base64")[0];
  // 1 = Buffer, 3 = ProgramData
  if (kind !== 1) {
    console.log(" skip", a.pubkey, "kind", kind);
    continue;
  }
  const sig = await send([getCloseInstruction({ bufferOrProgramDataAccount: a.pubkey, destinationAccount: deployer.address, authority: deployer })], deployer);
  console.log(" closed buffer", a.pubkey, "reclaimed", Number(info.lamports) / 1e9, "SOL", sig);
}
console.log("balance", Number((await rpc.getBalance(deployer.address, { commitment: "confirmed" }).send()).value) / 1e9);
