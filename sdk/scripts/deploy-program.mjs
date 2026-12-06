// Deploys target/deploy/olivine.so through the upgradeable loader, in plain JS. No Solana CLI needed.
// Devnet by default: keys/program-devnet.json (program id) and the "deployer" seed in ../.devnet-keys.json.
// --mainnet: keys/program-mainnet.json and ../.mainnet-keys.json, real SOL, no airdrop.
// --check: print addresses and the needed balance, send nothing. --upgrade: replace an existing program.
// All key files are gitignored. Usage: node scripts/deploy-program.mjs [--mainnet] [--check] [--upgrade]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import {
  address,
  createKeyPairSignerFromBytes,
  createKeyPairSignerFromPrivateKeyBytes,
  createSolanaRpc,
  getAddressEncoder,
  getProgramDerivedAddress,
  lamports,
} from "@solana/kit";
import { getCreateAccountInstruction } from "@solana-program/system";
import {
  LOADER_V3_PROGRAM_ADDRESS,
  getDeployWithMaxDataLenInstruction,
  getInitializeBufferInstruction,
  getUpgradeInstruction,
  getWriteInstruction,
} from "@solana-program/loader-v3";
import { createPollingSender, randomBytes, DEVNET_PROGRAM_ID as PROGRAM_ID } from "../src/index.mjs";

const upgrade = process.argv.includes("--upgrade");
const MAIN = process.argv.includes("--mainnet");
const CHECK = process.argv.includes("--check");
const NET = MAIN ? "mainnet" : "devnet";
// The program id is compiled in, so each network has its own build (mainnet: CI artifact in target/deploy-mainnet).
const soPath = new URL(MAIN ? "../../target/deploy-mainnet/olivine.so" : "../../target/deploy/olivine.so", import.meta.url);
const programKeyPath = new URL(MAIN ? "../../keys/program-mainnet.json" : "../../keys/program-devnet.json", import.meta.url);
const KEYS = new URL(MAIN ? "../.mainnet-keys.json" : "../.devnet-keys.json", import.meta.url);
// The id the program was compiled with. Mainnet reads it from the source so a stale build is caught.
const DECLARED = MAIN ? readFileSync(new URL("../../program/src/lib.rs", import.meta.url), "utf8").match(/declare_id!\("([1-9A-HJ-NP-Za-km-z]+)"\)/)?.[1] : PROGRAM_ID;
const devVars = new URL("../../worker/.dev.vars", import.meta.url);
const heliusKey = existsSync(devVars) && readFileSync(devVars, "utf8").match(/^HELIUS_API_KEY=(.+)$/m)?.[1]?.trim().replace(/^["']|["']$/g, "");
const RPC =
  (MAIN ? process.env.MAINNET_RPC : process.env.DEVNET_RPC) ??
  (heliusKey ? `https://${NET}.helius-rpc.com/?api-key=${heliusKey}` : MAIN ? "https://api.mainnet-beta.solana.com" : "https://api.devnet.solana.com");
const rpc = createSolanaRpc(RPC);
const send = createPollingSender({ rpc, timeoutMs: 60_000 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const so = new Uint8Array(readFileSync(soPath));
if (MAIN && !existsSync(programKeyPath)) {
  // Fresh program id for mainnet, same solana-keygen format (seed + public key).
  const seed = randomBytes(32);
  const s = await createKeyPairSignerFromPrivateKeyBytes(seed);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", s.keyPair.publicKey));
  writeFileSync(programKeyPath, JSON.stringify([...seed, ...pub]));
  console.log("generated mainnet program key", s.address);
}
const programSigner = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(readFileSync(programKeyPath, "utf8"))));
if (programSigner.address !== DECLARED) {
  console.error(`keypair ${programSigner.address} does not match declare_id! ${DECLARED}. Update program/src/lib.rs, rebuild olivine.so, then rerun.`);
  process.exit(3);
}

const store = existsSync(KEYS) ? JSON.parse(readFileSync(KEYS, "utf8")) : {};
store.deployer ??= Buffer.from(randomBytes(32)).toString("hex");
writeFileSync(KEYS, JSON.stringify(store, null, 2));
const deployer = await createKeyPairSignerFromPrivateKeyBytes(Uint8Array.from(Buffer.from(store.deployer, "hex")));
console.log("deployer", deployer.address, "| program", programSigner.address, "| so", so.length, "bytes");

const rentOf = async (n) => rpc.getMinimumBalanceForRentExemption(BigInt(n)).send();
const balance = async () => (await rpc.getBalance(deployer.address, { commitment: "confirmed" }).send()).value;

const BUFFER_META = 37;
const PROGRAM_META = 36;
const PROGRAMDATA_META = 45;
const bufferRent = await rentOf(BUFFER_META + so.length);
const programRent = await rentOf(PROGRAM_META);
const programDataRent = await rentOf(PROGRAMDATA_META + so.length);
const need = bufferRent + (upgrade ? 0n : programRent + programDataRent) + 20_000_000n;
console.log(`need about ${(Number(need) / 1e9).toFixed(2)} SOL (buffer is refunded after deploy)`);

if (CHECK) {
  console.log(`${NET}: deployer balance ${Number(await balance()) / 1e9} SOL`);
  console.log(`program already deployed: ${Boolean((await rpc.getAccountInfo(programSigner.address, { encoding: "base64" }).send()).value)}`);
  process.exit(0);
}

// Fund the deployer from the public faucet if needed (devnet only).
for (let attempt = 0; !MAIN && (await balance()) < need && attempt < 8; attempt++) {
  const want = need - (await balance());
  const ask = want > 2_000_000_000n ? 2_000_000_000n : want;
  try {
    await rpc.requestAirdrop(deployer.address, lamports(ask)).send();
    console.log(`airdrop requested ${Number(ask) / 1e9} SOL`);
  } catch (e) {
    console.log("airdrop refused:", String(e?.cause?.message ?? e.message).slice(0, 140));
    await sleep(8000);
  }
  await sleep(4000);
}
if ((await balance()) < need) {
  console.error(`Deployer ${deployer.address} has ${Number(await balance()) / 1e9} SOL; fund it with ${Number(need) / 1e9} ${NET} SOL and rerun.`);
  process.exit(2);
}

const withRetry = async (fn, label) => {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= 5) throw e;
      await sleep(1500 * (i + 1));
    }
  }
};

// 1. buffer
// The buffer seed is stored so an interrupted run resumes instead of stranding rent in a lost buffer.
store.buffer ??= Buffer.from(randomBytes(32)).toString("hex");
writeFileSync(KEYS, JSON.stringify(store, null, 2));
const buffer = await createKeyPairSignerFromPrivateKeyBytes(Uint8Array.from(Buffer.from(store.buffer, "hex")));
const existing = (await rpc.getAccountInfo(buffer.address, { encoding: "base64" }).send()).value;
if (!existing) {
  await withRetry(
    () =>
      send(
        [
          getCreateAccountInstruction({ payer: deployer, newAccount: buffer, lamports: bufferRent, space: BUFFER_META + so.length, programAddress: LOADER_V3_PROGRAM_ADDRESS }),
          getInitializeBufferInstruction({ sourceAccount: buffer.address, bufferAuthority: deployer.address }),
        ],
        deployer,
      ),
    "buffer",
  );
}
console.log(existing ? "resuming buffer" : "buffer", buffer.address);

// 2. write in chunks, a few in parallel
const CHUNK = 900;
const jobs = [];
for (let off = 0; off < so.length; off += CHUNK) jobs.push(off);
let done = 0;
const PAR = 4;
async function worker() {
  while (jobs.length) {
    const off = jobs.shift();
    await withRetry(
      () => send([getWriteInstruction({ bufferAccount: buffer.address, bufferAuthority: deployer, offset: off, bytes: so.subarray(off, off + CHUNK) })], deployer),
      "write",
    );
    done++;
    if (done % 25 === 0) console.log(`  wrote ${done} chunks`);
  }
}
await Promise.all(Array.from({ length: PAR }, worker));
console.log("buffer written");

// 3. deploy or upgrade
const [programData] = await getProgramDerivedAddress({ programAddress: LOADER_V3_PROGRAM_ADDRESS, seeds: [getAddressEncoder().encode(programSigner.address)] });
let sig;
if (upgrade) {
  sig = await send(
    [getUpgradeInstruction({ programDataAccount: programData, programAccount: programSigner.address, bufferAccount: buffer.address, spillAccount: deployer.address, authority: deployer })],
    deployer,
  );
} else {
  sig = await withRetry(
    () =>
      send(
        [
          getCreateAccountInstruction({ payer: deployer, newAccount: programSigner, lamports: programRent, space: PROGRAM_META, programAddress: LOADER_V3_PROGRAM_ADDRESS }),
          getDeployWithMaxDataLenInstruction({
            payerAccount: deployer,
            programDataAccount: programData,
            programAccount: programSigner.address,
            bufferAccount: buffer.address,
            authority: deployer,
            maxDataLen: so.length,
          }),
        ],
        deployer,
      ),
    "deploy",
  );
}
console.log(upgrade ? "upgraded" : "deployed", programSigner.address, sig);
delete store.buffer;
writeFileSync(KEYS, JSON.stringify(store, null, 2));
const info = await rpc.getAccountInfo(programSigner.address, { encoding: "base64" }).send();
console.log("executable:", info.value?.executable);
