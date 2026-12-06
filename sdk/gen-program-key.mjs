import { generateKeyPairSigner, createKeyPairSignerFromPrivateKeyBytes } from "@solana/kit";
import { writeFileSync, existsSync } from "node:fs";
const out = new URL("../keys/program-devnet.json", import.meta.url);
if (existsSync(out)) { console.log("exists"); process.exit(0); }
const seed = crypto.getRandomValues(new Uint8Array(32));
const s = await createKeyPairSignerFromPrivateKeyBytes(seed);
// solana-keygen format: 64 bytes = seed + pubkey
const pub = new Uint8Array(await crypto.subtle.exportKey("raw", s.keyPair.publicKey));
writeFileSync(out, JSON.stringify(Array.from([...seed, ...pub])));
console.log(s.address);
