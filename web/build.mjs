import { build } from "esbuild";

await build({
  entryPoints: ["checkout.mjs"],
  outfile: "../site/checkout.js",
  bundle: true,
  format: "iife",
  globalName: "OlivineCheckout",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "none",
  logLevel: "info",
});
