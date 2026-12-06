// Deploys target/deploy/olivine.so through loader-v4, which needs one rent-exempt account
// (the program itself) instead of buffer + programdata. Roughly half the SOL of loader-v3.
// Keys: ../../keys/program-devnet.json and the "deployer" seed in ../.devnet-keys.json (gitignored).
// Usage: node scripts/deploy-program-v4.mjs
import { readFileSync, existsSync } from "node:fs";
import { AccountRole, address, createKeyPairSignerFromBytes, createKeyPairSignerFromPrivateKeyBytes, createSolanaRpc } from "@solana/kit";
import { getCreateAccountInstruction, getTransferSolInstruction } from "@solana-program/system";
import { createPollingSender, PROGRAM_ID } from "../src/index.mjs";

const LOADER_V4 = address("LoaderV411111111111111111111111111111111111");
const HEADER = 48; // LoaderV4State size
const so = new Uint8Array(readFileSync(new URL("../../target/deploy/olivine.so", import.meta.url)));
const programSigner = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(readFileSync(new URL("../../keys/program-devnet.json", import.meta.url), "utf8"))));
if (programSigner.address !== PROGRAM_ID) throw new Error("program keypair does not match declared id");
const store = JSON.parse(readFileSync(new URL("../.devnet-keys.json", import.meta.url), "utf8"));
const deployer = await createKeyPairSignerFromPrivateKeyBytes(Uint8Array.from(Buffer.from(store.deployer, "hex")));

const rpc = createSolanaRpc(process.env.DEVNET_RPC ?? "https://api.devnet.solana.com");
const send = createPollingSender({ rpc, timeoutMs: 60_000 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const retry = async (fn) => {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= 5) throw e;
      await sleep(1200 * (i + 1));
    }
  }
};

const u32 = (n) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return b;
};
const u64 = (n) => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(n), true);
  return b;
};
const cat = (...p) => Uint8Array.from(p.flatMap((x) => [...x]));
const auth = { address: deployer.address, role: AccountRole.READONLY_SIGNER, signer: deployer };
const prog = { address: programSigner.address, role: AccountRole.WRITABLE };

const writeIx = (offset, bytes) => ({ programAddress: LOADER_V4, accounts: [prog, auth], data: cat(u32(0), u32(offset), u64(bytes.length), bytes) });
const setLenIx = (size) => ({ programAddress: LOADER_V4, accounts: [prog, auth, { address: deployer.address, role: AccountRole.WRITABLE }], data: cat(u32(2), u32(size)) });
const deployIx = () => ({ programAddress: LOADER_V4, accounts: [prog, auth], data: u32(3) });

const rent = await rpc.getMinimumBalanceForRentExemption(BigInt(HEADER + so.length)).send();
const bal = (await rpc.getBalance(deployer.address).send()).value;
console.log(`deployer ${deployer.address} has ${Number(bal) / 1e9} SOL, program needs ${Number(rent) / 1e9} SOL rent`);
if (bal < rent + 10_000_000n) {
  console.error("not enough SOL");
  process.exit(2);
}

const existing = await rpc.getAccountInfo(programSigner.address, { encoding: "base64" }).send();
if (!existing.value) {
  await retry(() =>
    send(
      [getCreateAccountInstruction({ payer: deployer, newAccount: programSigner, lamports: rent, space: 0, programAddress: LOADER_V4 })],
      deployer,
    ),
  );
  console.log("account created");
}
await retry(() => send([setLenIx(so.length)], deployer));
console.log("length set", so.length);

const CHUNK = 900;
const jobs = [];
for (let o = 0; o < so.length; o += CHUNK) jobs.push(o);
let done = 0;
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (jobs.length) {
      const o = jobs.shift();
      await retry(() => send([writeIx(o, so.subarray(o, o + CHUNK))], deployer));
      if (++done % 40 === 0) console.log(`  wrote ${done} chunks`);
    }
  }),
);
console.log("written, deploying");
const sig = await retry(() => send([deployIx()], deployer));
console.log("deployed", programSigner.address, sig);
const info = await rpc.getAccountInfo(programSigner.address, { encoding: "base64" }).send();
console.log("owner", info.value?.owner, "executable", info.value?.executable);
