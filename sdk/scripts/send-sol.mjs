// Sends SOL from the mainnet deployer wallet (keys in ../.mainnet-keys.json).
// Usage: node scripts/send-sol.mjs <destination> <amount in SOL>
import { readFileSync, existsSync } from "node:fs";
import { address, createKeyPairSignerFromPrivateKeyBytes, createSolanaRpc, lamports } from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { createPollingSender } from "../src/index.mjs";

const [to, amountSol] = process.argv.slice(2);
if (!to || !(Number(amountSol) > 0)) {
  console.error("Usage: node scripts/send-sol.mjs <destination> <amount in SOL>");
  process.exit(1);
}
const devVars = new URL("../../worker/.dev.vars", import.meta.url);
const key = existsSync(devVars) && readFileSync(devVars, "utf8").match(/^HELIUS_API_KEY=(.+)$/m)?.[1]?.trim().replace(/^["']|["']$/g, "");
const rpc = createSolanaRpc(key ? `https://mainnet.helius-rpc.com/?api-key=${key}` : "https://api.mainnet-beta.solana.com");
const store = JSON.parse(readFileSync(new URL("../.mainnet-keys.json", import.meta.url), "utf8"));
const deployer = await createKeyPairSignerFromPrivateKeyBytes(Uint8Array.from(Buffer.from(store.deployer, "hex")));
const amount = BigInt(Math.round(Number(amountSol) * 1e9));
const sig = await createPollingSender({ rpc })([getTransferSolInstruction({ source: deployer, destination: address(to), amount: lamports(amount) })], deployer);
const left = (await rpc.getBalance(deployer.address, { commitment: "confirmed" }).send()).value;
console.log(`sent ${amountSol} SOL to ${to}\n${sig}\ndeployer now ${Number(left) / 1e9} SOL`);
