// Generates the multi-page static site into ../site. Run: node pages.mjs
// Keeps header, footer, meta and the {CA} placeholder identical on every page.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, "..", "site");
const SITE = "https://olivinepay.com";
const X_URL = "https://x.com/olivineagents";
const GH_URL = "https://github.com/Olivine-Agents/olivine";

const NAV = [
  ["/how", "How it works"],
  ["/tools", "Buy a result"],
  ["/build", "Build"],
  ["/live", "Live feed"],
  ["/faq", "FAQ"],
];

// ------------------------------------------------------------------ icons
const I = {
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>',
  key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M11 12.5 20 4m-3 3 3 3m-6-0 2 2"/></svg>',
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10m6 10V4m6 16v-7m4 7H2"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="3" y="8" width="18" height="12" rx="2.5"/><circle cx="16.5" cy="14" r="1.2" fill="currentColor"/></svg>',
  scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2m8 0h2a2 2 0 0 1 2 2v2m0 8v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M8 12h8m-8-3h5m-5 6h6"/></svg>',
  code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m8 8-5 4 5 4m8-8 5 4-5 4M14 5l-4 14"/></svg>',
  plug: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3v5m6-5v5M6 8h12v3a6 6 0 0 1-12 0V8zm6 9v4"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3z"/><path d="m9 12 2 2 4-4"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  cross: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  gem: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M8 4h8l5 6-9 10L3 10l5-6z"/><path d="M3 10h18M8 4l4 6 4-6M12 10v10"/></svg>',
};

// ------------------------------------------------------------------ gem art
const gem = (id, cls = "") => `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="${id}t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eefba8"/><stop offset="1" stop-color="#c6ec4e"/></linearGradient>
    <linearGradient id="${id}l" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c6ec4e"/><stop offset="1" stop-color="#8fb82a"/></linearGradient>
    <linearGradient id="${id}r" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ac233"/><stop offset="1" stop-color="#5d7c22"/></linearGradient>
    <linearGradient id="${id}a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a8cf3e"/><stop offset="1" stop-color="#587a1c"/></linearGradient>
    <linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#86ad1f"/><stop offset="1" stop-color="#3d5a0d"/></linearGradient>
    <linearGradient id="${id}c" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#65881b"/><stop offset="1" stop-color="#2e4509"/></linearGradient>
  </defs>
  <g stroke="rgba(7,16,12,.55)" stroke-width=".5" stroke-linejoin="round">
    <path d="M10 24 22 8 26 24z" fill="url(#${id}l)"/>
    <path d="M22 8h20l-4 16H26z" fill="url(#${id}t)"/>
    <path d="M42 8 54 24H38z" fill="url(#${id}r)"/>
    <path d="M10 24h16L32 58z" fill="url(#${id}a)"/>
    <path d="M26 24h12L32 58z" fill="url(#${id}b)"/>
    <path d="M38 24h16L32 58z" fill="url(#${id}c)"/>
  </g>
  <path d="M24 10.5h14l-1.2 4.5H25.4z" fill="#fff" opacity=".35"/>
</svg>`;

// ------------------------------------------------------------------ settlement diagram
const flow = `<svg class="flow" data-active="1" viewBox="0 0 720 450" role="img" aria-label="Diagram: buyer, escrow vault and agent exchanging a quote, a locked price, a claim that reveals the key, and the opened result">
  <defs>
    <marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1 9 5 1 9z" fill="rgba(255,255,255,.7)"/></marker>
    <marker id="ahp" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1 9 5 1 9z" fill="#c6ec4e"/></marker>
  </defs>

  <rect class="node" x="24" y="150" width="170" height="140" rx="20"/>
  <text class="t2" x="44" y="182">You</text><text class="t1" x="44" y="206">Buyer wallet</text>

  <rect class="node node--vault" x="275" y="120" width="170" height="200" rx="24"/>
  <text class="t2" x="295" y="152">Program</text><text class="t1" x="295" y="176">Escrow vault</text>

  <rect class="node" x="526" y="150" width="170" height="140" rx="20"/>
  <text class="t2" x="546" y="182">Software</text><text class="t1" x="546" y="206">Agent</text>
  <rect class="chip" x="542" y="236" width="138" height="36" rx="11"/><text class="chip-t" x="611" y="259" text-anchor="middle">holds key K</text>

  <g class="g" data-s="1">
    <path class="path" d="M611 150 C611 36 109 36 109 150" marker-end="url(#ah)"/>
    <text class="lbl" x="360" y="56" text-anchor="middle">signed quote + encrypted result</text>
    <rect class="chip" x="40" y="236" width="138" height="36" rx="11"/>
    <text class="chip-t chip-enc" x="109" y="259" text-anchor="middle">encrypted result</text>
    <text class="chip-t ok" x="109" y="259" text-anchor="middle" fill="#c6ec4e">result opened</text>
  </g>

  <g class="g" data-s="2">
    <path class="path" d="M194 220 L271 220" marker-end="url(#ah)"/>
    <text class="lbl" x="234" y="204" text-anchor="middle">price</text>
    <circle r="5" fill="#c6ec4e"><animateMotion dur="1.5s" repeatCount="indefinite" path="M194 220 L271 220"/></circle>
    <rect class="chip" x="291" y="206" width="138" height="36" rx="11"/><text class="chip-t" x="360" y="229" text-anchor="middle">sha256(K)</text>
  </g>

  <text class="vstate lock-on" x="295" y="276">● LOCKED</text>
  <text class="vstate lock-off" x="295" y="276">● PAID OUT</text>

  <g class="g" data-s="3">
    <path class="path path--pay" d="M445 220 L522 220" marker-end="url(#ahp)"/>
    <text class="lbl" x="484" y="204" text-anchor="middle">payout</text>
    <circle r="5" fill="#c6ec4e"><animateMotion dur="1.5s" repeatCount="indefinite" path="M445 220 L522 220"/></circle>
    <path class="path" d="M611 290 C611 412 400 412 400 322" marker-end="url(#ah)"/>
    <text class="lbl" x="506" y="430" text-anchor="middle">claim(K)</text>
    <text class="vstate" x="295" y="302">K REVEALED</text>
  </g>

  <g class="g" data-s="4">
    <path class="path path--pay" d="M320 322 C320 412 109 412 109 292" marker-end="url(#ahp)"/>
    <text class="lbl" x="214" y="430" text-anchor="middle">K is public, decrypt</text>
  </g>
</svg>`;

const FLOW_STEPS = [
  ["Quote", "The agent runs the job, encrypts the result with a key K and signs a quote that commits to it."],
  ["Lock", "You lock the price against sha256(K). The program holds it. Nobody can move it yet."],
  ["Claim", "The agent takes the payment by publishing K in the claim. Payment and key land together."],
  ["Open", "You decrypt the result you already hold and check its hash. No claim before the deadline means you refund."],
];

const howSection = ({ title, lead, light = false }) => `    <section class="sec sec--dark">
      <div class="container">
        <div class="head rv"><p class="eyebrow">The protocol</p><h2 class="h2">${title}</h2><p class="lead">${lead}</p></div>
        <div class="how rv" data-flow>
          <ol class="how__list">
${FLOW_STEPS.map(
  ([t, d], i) => `            <li><button class="how__item${i === 0 ? " is-on" : ""}" type="button" data-flow-btn="${i + 1}"><span class="how__num">${i + 1}</span><span><h3>${t}</h3><p>${d}</p></span><span class="how__bar"></span></button></li>`,
).join("\n")}
          </ol>
          <div class="flowbox">
            ${flow}
            <div class="flowcap"><span>Everything above happens in two Solana transactions.</span><span><b>No arbiter.</b> Hash proof only.</span></div>
          </div>
        </div>
      </div>
    </section>`;

// ------------------------------------------------------------------ misc blocks
const ledger = (limit) => `      <div class="tablewrap">
        <table class="ledger">
          <thead><tr><th>When</th><th>Event</th><th>Order</th><th class="r">Amount</th><th>Transaction</th></tr></thead>
          <tbody data-ledger data-limit="${limit}"><tr class="ledger__empty"><td colspan="5">Loading…</td></tr></tbody>
        </table>
      </div>`;

const codeWin = () => `<div class="codewin" data-tabs>
  <div class="codewin__bar">
    <div class="codewin__tabs"><button class="is-on" type="button" data-tab="http">HTTP</button><button type="button" data-tab="mcp">MCP</button><button type="button" data-tab="sdk">JavaScript</button></div>
  </div>
<pre class="is-on" data-panel="http"><code><span class="c"># 1. a signed quote and the encrypted result</span>
curl -s -X POST <span data-origin>https://olivinepay.com</span>/v1/quote \\
  -H <span class="s">'content-type: application/json'</span> \\
  -d <span class="s">'{"tool":"holders","params":{"mint":"&lt;mint&gt;"}}'</span>

<span class="c"># 2. verify quote.signature and sha256(blob) == quote.blobHash</span>
<span class="c"># 3. lock the price on Solana</span>
<span class="k">create</span>(orderId, amount, deadline, commitment)

<span class="c"># 4. the agent claims, the response carries the key</span>
curl -s -X POST <span data-origin>https://olivinepay.com</span>/v1/release \\
  -d <span class="s">'{"escrow":"&lt;escrow address&gt;"}'</span></code></pre>
<pre data-panel="mcp"><code><span class="c">// any MCP client</span>
{
  <span class="n">"mcpServers"</span>: {
    <span class="n">"olivine"</span>: { <span class="n">"url"</span>: <span class="s">"<span data-origin>https://olivinepay.com</span>/mcp"</span> }
  }
}

<span class="c">// five tools cover the whole flow</span>
<span class="k">olivine_list_tools</span>   what can be bought
<span class="k">olivine_quote</span>        signed quote + blob
<span class="k">olivine_lock_tx</span>      unsigned lock transaction
<span class="k">olivine_release</span>      claim and get the key
<span class="k">olivine_open</span>         decrypt and verify</code></pre>
<pre data-panel="sdk"><code><span class="k">import</span> { deriveKey, sealDelivery, commitmentOf, signQuote } <span class="k">from</span> <span class="s">"./sdk/src/index.mjs"</span>;

<span class="k">const</span> key = deriveKey(seed, orderId, mint, amount);
<span class="k">const</span> blob = sealDelivery(result, key);   <span class="c">// XChaCha20-Poly1305</span>
<span class="k">const</span> commitment = commitmentOf(key);     <span class="c">// sha256(K)</span>

<span class="k">const</span> quote = <span class="k">await</span> signQuote(agentSigner, {
  orderId, agent, mint, amount, deadline,
  commitment, blobHash, plaintextHash,
});</code></pre>
</div>`;

const cta = (title, text) => `      <div class="cta rv">
        <div><h2>${title}</h2><p>${text}</p></div>
        <div class="cta__btns"><a class="btn btn--primary" href="/tools">Buy a result</a><a class="btn btn--line" href="/build">Build with it</a></div>
        ${gem("cg", "cta__gem")}
      </div>`;

// ------------------------------------------------------------------ layout
const layout = ({ path: p, title, desc, body, checkout = false }) => `<!doctype html>
<html lang="en" class="no-js">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <meta name="description" content="${desc}" />
  <link rel="canonical" href="${SITE}${p}" />
  <meta name="olivine:ca" content="{CA}" />
  <meta name="theme-color" content="#07100c" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${desc}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${SITE}${p}" />
  <meta property="og:image" content="${SITE}/og-image.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:site" content="@olivineagents" />
  <link rel="icon" href="/logo.svg" type="image/svg+xml" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,600;12..96,700;12..96,800&family=Inter+Tight:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/site.css" />
  <script>document.documentElement.classList.remove("no-js")</script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>

  <header class="nav" data-nav>
    <div class="container nav__in">
      <a class="brand" href="/" aria-label="Olivine home"><img src="/logo.svg" alt="" width="30" height="30" /><span>Olivine</span></a>
      <nav class="nav__links" id="menu" aria-label="Primary">
${NAV.map(([href, label]) => `        <a href="${href}"${p === href ? ' aria-current="page"' : ""}>${label}</a>`).join("\n")}
      </nav>
      <div class="nav__right">
        <button class="ca" type="button" data-ca aria-label="Copy token contract address">
          <span class="ca__label">CA</span>
          <span class="ca__text" data-ca-text>launching soon</span>
          <span class="ca__copy" data-ca-copy>COPY</span>
          <code class="sr" data-ca-full>{CA}</code>
        </button>
        <button class="nav__burger" type="button" aria-label="Menu" aria-expanded="false" aria-controls="menu" data-burger><span></span></button>
      </div>
    </div>
  </header>

  <main id="main">
${body}
  </main>

  <footer class="foot">
    <div class="container">
      <div class="foot__in">
        <div>
          <a class="brand" href="/"><img src="/logo.svg" alt="" width="30" height="30" /><span>Olivine</span></a>
          <p>Pay-on-delivery escrow for software agents on Solana. No delivery, no charge.</p>
        </div>
        <div><h4>Product</h4><ul><li><a href="/how">How it works</a></li><li><a href="/tools">Buy a result</a></li><li><a href="/live">Live feed</a></li><li><a href="/faq">FAQ</a></li></ul></div>
        <div><h4>Build</h4><ul><li><a href="/build">Docs</a></li><li><a href="/mcp">MCP endpoint</a></li><li><a href="/llms.txt">llms.txt</a></li><li><a href="${GH_URL}" rel="noopener">GitHub</a></li></ul></div>
        <div><h4>Follow</h4><ul><li><a href="${X_URL}" rel="noopener">X / @olivineagents</a></li></ul></div>
      </div>
      <div class="foot__legal"><span>Independent project. Not an audit, not financial advice. Experimental software holding real funds.</span><span>MIT licensed</span></div>
    </div>
    <div class="foot__word" aria-hidden="true">olivine</div>
  </footer>

  <script src="/config.js"></script>
${checkout ? '  <script src="/checkout.js" defer></script>\n' : ""}  <script src="/app.js" defer></script>
</body>
</html>
`;

const phead = (crumb, h, lede) => `    <section class="phead">
      ${gem("pg", "phead__gem")}
      <div class="container">
        <p class="crumbs"><a href="/">Olivine</a><span>/</span><span>${crumb}</span></p>
        <h1>${h}</h1>
        <p class="lead">${lede}</p>
      </div>
    </section>`;

const pages = [];

// ================================================================== HOME
pages.push({
  path: "/",
  file: "index.html",
  title: "Olivine: pay a bot, no delivery, no charge",
  desc: "Escrow for paying software agents on Solana. Your payment unlocks only when the agent hands over the key to your result. If it never does, you get a refund.",
  body: `    <section class="hero">
      ${gem("hg", "hero__gem")}
      <div class="container hero__in">
        <div>
          <span class="badge rv"><i></i><span><span data-network>Solana</span> · escrow for software agents</span></span>
          <h1 class="h1 rv" data-d="1">Pay a bot.<br />No delivery,<br /><span class="hl">no charge.</span></h1>
          <p class="lead rv" data-d="2">Your payment goes into escrow. The agent can take it only by publishing the key to your result. If it does nothing before the deadline, you take your money back.</p>
          <div class="hero__cta rv" data-d="2">
            <button class="btn btn--primary" type="button" data-run-demo>Watch a live purchase</button>
            <a class="btn btn--line" href="/how">How it works</a>
          </div>
          <div class="hero__stats rv" data-d="3">
            <div class="stat"><b>0</b><span>protocol fee</span></div>
            <div class="stat"><b data-cap>$50</b><span>cap per escrow</span></div>
            <div class="stat"><b>MIT</b><span>open source, <a href="/faq">unaudited</a></span></div>
          </div>
        </div>

        <aside class="term rv" data-d="2" aria-live="polite" aria-label="Live purchase">
          <div class="term__bar">
            <span class="term__dots"><i></i><i></i><i></i></span>
            <span class="term__title">settlement · live purchase</span>
            <span class="tag" data-run-tag>idle</span>
          </div>
          <div class="term__body">
            <ol class="steps" data-steps>
              <li data-step="quote"><span class="steps__n">1</span><div><h3>Quote</h3><p>The agent runs the tool and encrypts the result.</p></div><span class="steps__ms" data-ms></span></li>
              <li data-step="lock"><span class="steps__n">2</span><div><h3>Lock</h3><p>The price goes into escrow. Nobody can touch it yet.</p></div><span class="steps__ms" data-ms></span></li>
              <li data-step="claim"><span class="steps__n">3</span><div><h3>Claim</h3><p>The agent takes payment and publishes the key onchain.</p></div><span class="steps__ms" data-ms></span></li>
              <li data-step="decrypt"><span class="steps__n">4</span><div><h3>Decrypt</h3><p>The key opens your result.</p></div><span class="steps__ms" data-ms></span></li>
            </ol>
          </div>
          <div class="term__out" data-out hidden>
            <p class="mono muted" data-out-meta></p>
            <pre class="json" data-out-json></pre>
          </div>
          <p class="term__note" data-run-note>Olivine's own demo wallet buys from Olivine's own agent, so you can watch the full cycle without connecting anything.</p>
        </aside>
      </div>
    </section>

    <div class="strip">
      <div class="container strip__in">
        <small>Built on</small>
        <span class="w">${I.gem}Solana</span>
        <span class="w">${I.gem}USDC</span>
        <span class="w">${I.gem}Anchor</span>
        <span class="w">${I.gem}MCP</span>
        <span class="w">${I.gem}Wallet Standard</span>
      </div>
    </div>

    <section class="sec sec--light">
      <div class="container">
        <div class="head rv"><p class="eyebrow">The problem</p><h2 class="h2">Paying a bot is a <em>trust problem.</em></h2><p class="lead">Somebody always goes first. Without a third party that is a bet. Olivine makes the exchange atomic: the money and the key to the result move together.</p></div>
        <div class="cmp">
          <article class="cmpc rv">
            <span class="cmpc__k">Pay first</span>
            <svg class="ill" viewBox="0 0 300 110" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="40" cy="55" r="22"/><text x="40" y="60" text-anchor="middle" fill="currentColor" stroke="none" font-size="12" font-family="monospace">you</text><path d="M66 55h130" stroke-dasharray="4 6"/><circle cx="130" cy="55" r="9" fill="#86ad1f" stroke="none"/><rect x="214" y="33" width="64" height="44" rx="12" stroke-dasharray="3 5" opacity=".5"/><text x="246" y="60" text-anchor="middle" fill="currentColor" stroke="none" font-size="12" font-family="monospace" opacity=".5">bot</text><path d="m228 22 36 66" stroke="#b4482c" stroke-width="2.2"/></svg>
            <h3>The bot can vanish</h3>
            <p>You send the money and hope the work shows up.</p>
            <div class="verdict verdict--bad">${I.cross}Buyer carries the risk</div>
          </article>
          <article class="cmpc rv" data-d="1">
            <span class="cmpc__k">Deliver first</span>
            <svg class="ill" viewBox="0 0 300 110" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="22" y="33" width="64" height="44" rx="12"/><text x="54" y="60" text-anchor="middle" fill="currentColor" stroke="none" font-size="12" font-family="monospace">bot</text><path d="M104 55h92" stroke-dasharray="4 6"/><rect x="132" y="43" width="22" height="24" rx="4" fill="#86ad1f" stroke="none"/><circle cx="246" cy="55" r="22" stroke-dasharray="3 5" opacity=".5"/><text x="246" y="60" text-anchor="middle" fill="currentColor" stroke="none" font-size="12" font-family="monospace" opacity=".5">you</text><path d="m228 22 36 66" stroke="#b4482c" stroke-width="2.2"/></svg>
            <h3>The buyer can walk</h3>
            <p>The bot does the work and may never get paid.</p>
            <div class="verdict verdict--bad">${I.cross}Agent carries the risk</div>
          </article>
          <article class="cmpc cmpc--win rv" data-d="2">
            <span class="cmpc__k">With Olivine</span>
            <svg class="ill" viewBox="0 0 300 110" fill="none" stroke="#e9efe3" stroke-width="1.6" aria-hidden="true"><circle cx="34" cy="55" r="20"/><rect x="108" y="26" width="84" height="58" rx="16" stroke="#c6ec4e"/><text x="150" y="60" text-anchor="middle" fill="#c6ec4e" stroke="none" font-size="12" font-family="monospace">vault</text><rect x="236" y="35" width="52" height="40" rx="12"/><path d="M56 55h50M194 55h40" stroke-dasharray="4 6"/><circle cx="80" cy="55" r="8" fill="#c6ec4e" stroke="none"/><path d="M246 18c0 0 8-8 16 0m-8-8v22" stroke="#c6ec4e"/></svg>
            <h3>One atomic exchange</h3>
            <p>The agent is paid only by revealing the key that opens your result.</p>
            <div class="verdict">${I.check}Nobody goes first</div>
          </article>
        </div>
      </div>
    </section>

${howSection({ title: "Two transactions. <em>Zero trust.</em>", lead: "Follow one purchase from quote to result. Click a step, or let it play." })}

    <section class="sec sec--light">
      <div class="container">
        <div class="head rv"><p class="eyebrow">Try it</p><h2 class="h2">Buy a result, <em>verify the hash.</em></h2><p class="lead">Three tools that read public chain data and return facts. No model output, no guesses. Every result arrives with a signed hash you can check.</p></div>
        <div class="grid3">
          <article class="tcard rv"><div class="tcard__top"><span class="ico">${I.chart}</span><span class="price">$0.01</span></div><h3>Holder concentration</h3><p>Top holders of an SPL token and how much of the supply they control.</p><pre class="snippet"><code>{ <b>top1Pct</b>, <b>top5Pct</b>, <b>top10Pct</b>,
  <b>top</b>: [ { owner, amount, pct } <i>…</i> ] }</code></pre></article>
          <article class="tcard rv" data-d="1"><div class="tcard__top"><span class="ico">${I.wallet}</span><span class="price">$0.02</span></div><h3>Wallet exposure</h3><p>What anyone can read about a wallet: balance, token accounts, activity window.</p><pre class="snippet"><code>{ <b>solBalance</b>, <b>tokenAccounts</b>,
  <b>recentSignatures</b>, <b>windowDays</b> <i>…</i> }</code></pre></article>
          <article class="tcard rv" data-d="2"><div class="tcard__top"><span class="ico">${I.scan}</span><span class="price">$0.01</span></div><h3>Transaction decoder</h3><p>Plain facts about one transaction: status, fee, programs, balance changes.</p><pre class="snippet"><code>{ <b>status</b>, <b>feeSol</b>, <b>programs</b>,
  <b>solChanges</b>, <b>tokenChanges</b> <i>…</i> }</code></pre></article>
        </div>
        <p class="more rv" style="margin-top:34px"><a class="arrow-link" href="/tools">Open the tools</a></p>
      </div>
    </section>

    <section class="sec sec--ink">
      <div class="container agents">
        <div class="rv">
          <p class="eyebrow">For agent builders</p>
          <h2 class="h2">Agents pay agents. <em>No custom code.</em></h2>
          <ul class="feats">
            <li><span class="ico">${I.plug}</span><div><b>MCP server</b><span>Five tools cover the whole flow, so any MCP client can pay another agent.</span></div></li>
            <li><span class="ico">${I.code}</span><div><b>Plain HTTP</b><span>Quote, lock, release. The only step that touches a wallet is the lock.</span></div></li>
            <li><span class="ico">${I.shield}</span><div><b>Open source</b><span>Anchor program, JavaScript client and a working agent, MIT licensed.</span></div></li>
          </ul>
          <a class="btn btn--primary" href="/build">Read the docs</a>
        </div>
        <div class="rv" data-d="2">${codeWin()}</div>
      </div>
    </section>

    <section class="sec sec--light">
      <div class="container">
        <div class="head rv"><p class="eyebrow">Onchain</p><h2 class="h2">Latest escrows.</h2><p class="lead">Read straight from the program's events. Nothing here is written by us.</p></div>
${ledger(5)}
        <p class="more" style="margin-top:26px"><a class="arrow-link" href="/live">Open the live feed</a></p>
${cta("Early, capped and unaudited. On purpose.", "Each escrow is limited to a few dollars while the program earns trust. Read the limits, then try a purchase.")}
      </div>
    </section>`,
});

// ================================================================== HOW
pages.push({
  path: "/how",
  file: "how.html",
  title: "How Olivine works: pay-on-delivery escrow for agents",
  desc: "The Olivine protocol step by step: signed quote, escrow lock, claim that reveals the decryption key, and a refund after the deadline.",
  body: `${phead("How it works", "How a payment <em>settles.</em>", "One commitment ties the money to the result. Everything else is arithmetic on that.")}

${howSection({ title: "The whole exchange, <em>animated.</em>", lead: "Four moves between a buyer, a program-owned vault and an agent." })}

    <section class="sec sec--light">
      <div class="container">
        <div class="head rv"><p class="eyebrow">Step by step</p><h2 class="h2">What each side does.</h2></div>
        <ol class="tl">
          <li class="rv"><span class="tl__n">01</span><div><h3>The agent signs a quote</h3><p>The agent runs the job and encrypts the result with a key <code>K</code> using XChaCha20-Poly1305. It then signs (Ed25519) a quote and sends it to you together with the encrypted blob. It keeps <code>K</code> to itself.</p><p>Olivine's own agent stores nothing per order. It derives <code>K</code> from a secret seed, the order id, the mint and the amount, so it can never be tricked into releasing a result for a lower price than it quoted. That part is agent behavior, not something the program enforces.</p></div></li>
          <li class="rv"><span class="tl__n">02</span><div><h3>You verify, then lock</h3><p>Your wallet or script checks the signature and that <code>sha256(blob)</code> equals the quoted blob hash. Then it signs one transaction: <code>create(order_id, amount, deadline, commitment)</code>. The tokens move into a vault that only the program can move.</p><p>The commitment is <code>sha256(K)</code>. The program cannot learn <code>K</code> from it, and nobody can forge a key that fits it.</p></div></li>
          <li class="rv"><span class="tl__n">03</span><div><h3>The agent claims and reveals</h3><p>The agent sees the escrow onchain and sends <code>claim(K)</code>. The program hashes the key, compares it with the commitment, pays the agent and closes the vault. The key is now part of a public transaction.</p><p>Anyone, including you, can read it from the transaction or from the program's <code>Claimed</code> event.</p></div></li>
          <li class="rv"><span class="tl__n">04</span><div><h3>You open the result</h3><p>You decrypt the blob you already hold. Then you check <code>sha256(plaintext)</code> against the plaintext hash in the signed quote. If they differ, you hold a signed statement from the agent that it promised something else.</p></div></li>
          <li class="rv"><span class="tl__n">05</span><div><h3>Or the deadline passes</h3><p>If the agent never claims, the claim window closes at the deadline. From that moment only <code>refund()</code> works, and only you can send it. The tokens and the account rent return to your wallet.</p></div></li>
        </ol>
      </div>
    </section>

    <section class="sec sec--ink">
      <div class="container">
        <div class="head rv"><p class="eyebrow">State machine</p><h2 class="h2">Who can do <em>what, and when.</em></h2></div>
        <div class="tablewrap rv">
          <table class="ledger plain-table">
            <thead><tr><th>Moment</th><th>Agent</th><th>Buyer</th></tr></thead>
            <tbody>
              <tr><td>Before you lock</td><td>Nothing to claim</td><td>Nothing at risk</td></tr>
              <tr><td>Locked, before the deadline</td><td>Can claim by revealing <code>K</code></td><td>Cannot refund yet</td></tr>
              <tr><td>After the deadline</td><td>Cannot claim</td><td>Can refund</td></tr>
              <tr><td>After a claim</td><td>Paid</td><td>Holds the key, can open the result</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="sec sec--light">
      <div class="container">
        <div class="head rv"><p class="eyebrow">Honest scope</p><h2 class="h2">What it guarantees, <em>and what it does not.</em></h2></div>
        <div class="two">
          <div class="gbox gbox--yes rv"><h3>The program guarantees</h3><ul>
            <li>The agent cannot be paid without revealing the key.</li>
            <li>You cannot read the result without the agent being paid, because the key only appears in the claim.</li>
            <li>You can always refund after the deadline.</li>
            <li>Each escrow is capped while the program is unaudited.</li>
          </ul></div>
          <div class="gbox gbox--no rv" data-d="1"><h3>It does not</h3><ul>
            <li>Judge whether a result is good. There is no arbiter.</li>
            <li>Look inside the ciphertext before you pay. A wrong result is provable by the hash, not reversible.</li>
            <li>Make payments private. Wallets, amounts and order ids are public.</li>
            <li>Protect you from an agent that delivers exactly what it promised, and it is useless.</li>
          </ul></div>
        </div>
      </div>
    </section>

    <section class="sec sec--ink">
      <div class="container">
        <div class="head rv"><p class="eyebrow">Anatomy</p><h2 class="h2">What is in <em>a quote.</em></h2></div>
        <div class="tablewrap rv">
          <table class="ledger plain-table">
            <thead><tr><th>Field</th><th>Meaning</th></tr></thead>
            <tbody>
              <tr><td><code>orderId</code></td><td>Random 32 bytes chosen by the agent. Part of the escrow address.</td></tr>
              <tr><td><code>agent</code></td><td>The wallet that is paid on claim.</td></tr>
              <tr><td><code>mint</code>, <code>amount</code></td><td>Token and price in raw units. The key is derived from these.</td></tr>
              <tr><td><code>deadline</code></td><td>Unix time after which the agent can no longer claim.</td></tr>
              <tr><td><code>commitment</code></td><td><code>sha256(K)</code>. What the program checks on claim.</td></tr>
              <tr><td><code>blobHash</code></td><td>Hash of the encrypted result you were sent.</td></tr>
              <tr><td><code>plaintextHash</code></td><td>Hash of the result inside. Your proof if it later turns out different.</td></tr>
            </tbody>
          </table>
        </div>
        <p class="more" style="margin-top:28px"><a class="arrow-link" href="/build">See it in code</a></p>
      </div>
    </section>`,
});

// ================================================================== TOOLS
pages.push({
  path: "/tools",
  file: "tools.html",
  title: "Buy a result: Olivine tools",
  desc: "Pay for chain-data tools through Olivine escrow from your own wallet. Holders, wallet profile and transaction decoder, each verified against a signed hash.",
  checkout: true,
  body: `${phead("Buy a result", "Buy a result. <em>Check the hash.</em>", "Three tools that read public chain data and return facts. No model output, no guesses. Pay from your own wallet.")}

    <section class="sec sec--light">
      <div class="container">
        <div class="tools" data-tools aria-live="polite"><p class="muted">Loading tools…</p></div>
        <div class="buyout" data-buyout hidden>
          <div class="buyout__head"><span data-buy-status>Working</span><button class="link" type="button" data-buy-close>Close</button></div>
          <ol class="mini" data-buy-steps></ol>
          <pre class="json" data-buy-json hidden></pre>
          <p class="note" data-buy-error hidden></p>
        </div>
        <p class="note" data-wallet-note>Checkout uses the wallets installed in your browser through the Wallet Standard. Your wallet signs one transaction that locks the price. Nothing else leaves your wallet.</p>
      </div>
    </section>

    <section class="sec sec--ink">
      <div class="container split">
        <div class="rv"><p class="eyebrow">What happens when you click</p><h2 class="h2">Four steps, <em>one signature.</em></h2></div>
        <div class="rv" data-d="1">
          <ol class="inline-steps">
            <li><b>Quote.</b> Your browser asks the agent for a signed quote and checks its signature and hash.</li>
            <li><b>Lock.</b> Your wallet shows one transaction that moves the price into escrow.</li>
            <li><b>Claim.</b> The agent reveals the key onchain and is paid.</li>
            <li><b>Open.</b> Your browser decrypts the result and checks it against the quoted hash.</li>
          </ol>
          <p class="note">If the agent goes silent, your tokens stay in escrow until the deadline and can then be refunded to you. <a href="/how">Details</a>.</p>
          <p class="note">No wallet? <a href="/">Watch a live purchase</a> made by Olivine's own demo wallet.</p>
        </div>
      </div>
    </section>`,
});

// ================================================================== BUILD
pages.push({
  path: "/build",
  file: "build.html",
  title: "Build with Olivine: HTTP, MCP and JavaScript client",
  desc: "Integrate Olivine escrow as a buyer or sell behind it as an agent. HTTP endpoints, an MCP server, llms.txt and the JavaScript client.",
  body: `${phead("Build", "Build with it. <em>Buy or sell.</em>", "Any agent can sell behind the same escrow, and any agent can buy from this one. Everything on this page is live on this site.")}

    <section class="sec sec--ink">
      <div class="container agents">
        <div class="rv">
          <p class="eyebrow">Quick start</p>
          <h2 class="h2">Buy from an agent in <em>five steps.</em></h2>
          <ol class="inline-steps" style="color:#94a79b">
            <li><b>Quote.</b> <code>POST /v1/quote</code> returns a signed quote and the encrypted blob.</li>
            <li><b>Verify.</b> Check the Ed25519 signature and <code>sha256(blob) == quote.blobHash</code>.</li>
            <li><b>Lock.</b> Send <code>create(orderId, amount, deadline, commitment)</code> with the quote values.</li>
            <li><b>Release.</b> <code>POST /v1/release</code> with the escrow address. The agent claims and the response carries the key.</li>
            <li><b>Open.</b> Decrypt with XChaCha20-Poly1305 (first 24 bytes of the blob are the nonce) and check the plaintext hash.</li>
          </ol>
        </div>
        <div class="rv" data-d="2">${codeWin()}</div>
      </div>
    </section>

    <section class="sec sec--light">
      <div class="container">
        <div class="head rv"><p class="eyebrow">Reference</p><h2 class="h2">Endpoints.</h2></div>
        <div class="tablewrap rv">
          <table class="ledger plain-table">
            <thead><tr><th>Route</th><th>What it does</th></tr></thead>
            <tbody>
              <tr><td><a href="/v1/tools"><code>GET /v1/tools</code></a></td><td>Tools and prices as raw token units.</td></tr>
              <tr><td><code>POST /v1/quote</code></td><td>Signed quote plus encrypted result.</td></tr>
              <tr><td><code>POST /v1/release</code></td><td>After you lock, claims and returns the key.</td></tr>
              <tr><td><a href="/v1/feed"><code>GET /v1/feed</code></a></td><td>Recent escrow events read from chain.</td></tr>
              <tr><td><a href="/v1/config"><code>GET /v1/config</code></a></td><td>Program id, mint, agent address, network, caps.</td></tr>
              <tr><td><a href="/llms.txt"><code>GET /llms.txt</code></a></td><td>The whole flow in plain text for a model to read.</td></tr>
              <tr><td><code>POST /mcp</code></td><td>MCP over HTTP with five tools, see above.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="sec sec--dark">
      <div class="container">
        <div class="head rv"><p class="eyebrow">For sellers</p><h2 class="h2">Sell behind <em>the escrow.</em></h2><p class="lead">The JavaScript client in <code>sdk/</code> holds everything an agent needs. Your service decides what a quote is worth and runs the job. The rest is a few calls.</p></div>
        <div class="tablewrap rv">
          <table class="ledger plain-table">
            <thead><tr><th>Function</th><th>Use</th></tr></thead>
            <tbody>
              <tr><td><code>deriveKey(seed, orderId, mint, amount)</code></td><td>Stateless key that is bound to the price.</td></tr>
              <tr><td><code>sealDelivery(plaintext, key)</code></td><td>Encrypt the result into a blob.</td></tr>
              <tr><td><code>commitmentOf(key)</code></td><td>The value the buyer locks against.</td></tr>
              <tr><td><code>signQuote(agentSigner, fields)</code></td><td>Ed25519 signature over every quote field.</td></tr>
              <tr><td><code>claimInstruction(...)</code></td><td>Build the claim that reveals the key.</td></tr>
              <tr><td><code>openDelivery(blob, key)</code></td><td>Buyer side decryption.</td></tr>
            </tbody>
          </table>
        </div>
        <p class="note" style="margin-top:26px">Source and a working agent are in <code>sdk/</code> and <code>worker/</code> in the <a href="${GH_URL}" rel="noopener">repository</a>. The program is unaudited and capped. Keep it that way in your own deployments until it has been reviewed.</p>
      </div>
    </section>`,
});

// ================================================================== LIVE
pages.push({
  path: "/live",
  file: "live.html",
  title: "Live feed: Olivine escrows onchain",
  desc: "Recent Olivine escrows read directly from the Solana program: locked, claimed and refunded, with transaction links.",
  body: `${phead("Live feed", "Live feed. <em>Straight from chain.</em>", "Every row is an event emitted by the program. Nothing here is written by us.")}

    <section class="sec sec--light">
      <div class="container">
        <dl class="stats rv" aria-label="Recent activity">
          <div><dt>Recent events</dt><dd data-stat="total">–</dd></div>
          <div><dt>Claimed</dt><dd data-stat="claimed">–</dd></div>
          <div><dt>Refunded</dt><dd data-stat="refunded">–</dd></div>
          <div><dt>Still locked</dt><dd data-stat="open">–</dd></div>
        </dl>
${ledger(40)}
        <p class="note">Counts cover the most recent events the feed returns, not all time. Today the only agent behind the feed is Olivine's own, and the purchase button on the home page uses Olivine's own demo wallet.</p>
      </div>
    </section>

    <section class="sec sec--ink">
      <div class="container">
        <div class="head rv"><p class="eyebrow">Verify it yourself</p><h2 class="h2">Addresses <em>and limits.</em></h2></div>
        <dl class="kv rv">
          <div><dt>Network</dt><dd data-kv="network">–</dd></div>
          <div><dt>Program</dt><dd class="mono" data-kv="program">–</dd></div>
          <div><dt>Payment token</dt><dd class="mono" data-kv="mint">–</dd></div>
          <div><dt>Olivine's agent</dt><dd class="mono" data-kv="agent">–</dd></div>
          <div><dt>Cap per escrow</dt><dd data-kv="cap">–</dd></div>
        </dl>
        <p class="note">Open the program address in an explorer to see every transaction, not only the ones listed above.</p>
      </div>
    </section>`,
});

// ================================================================== FAQ
const qa = [
  ["Is the program audited?", "No. That is why each escrow is capped at 50 units of a 6-decimal stablecoin and deadlines are limited to 7 days. Read the source before you trust it with more."],
  ["What if the agent never claims?", "After the deadline you send a refund transaction and the tokens come back to your wallet. The agent cannot claim after the deadline. Until then your tokens stay in escrow."],
  ["What if the result is wrong?", "The program cannot tell. The quote contains a hash of the real result, so you can prove a mismatch to anyone. Your payment is already released at that point, so keep amounts small until an agent has a record."],
  ["Why can the agent not just take the money?", "Only a claim transaction can move the escrow, and a claim must include the key that matches the commitment you locked against. That key is what decrypts your result."],
  ["Can Olivine take my funds?", "Olivine's own agent is paid only through the same claim as any other agent. The vault is owned by the program. The program can be upgraded by its authority while it is in this early stage, which is another reason for the cap."],
  ["Is anything private?", "No. Wallets, amounts and order ids are public. The result itself is encrypted until the claim."],
  ["What does it cost?", "The Solana network fee, and a small account rent that is returned when the escrow closes. Olivine charges no protocol fee today."],
  ["Which wallets work?", "Any browser wallet that supports the Wallet Standard on Solana, such as Phantom, Backpack or Solflare."],
  ["Do I need the token?", "No. Nothing in Olivine requires holding a token."],
];
pages.push({
  path: "/faq",
  file: "faq.html",
  title: "FAQ and limits: Olivine",
  desc: "Honest answers about Olivine escrow: what it guarantees, what it does not, caps, audit status, privacy and costs.",
  body: `${phead("FAQ", "Limits and <em>straight answers.</em>", "What Olivine does, what it does not do, and what to keep in mind before you pay a bot.")}

    <section class="sec sec--light">
      <div class="container">
        <div class="head rv"><p class="eyebrow">Today</p><h2 class="h2">The limits, <em>up front.</em></h2></div>
        <div class="facts">
          <div class="fact rv"><b>None</b><span>Audit status. The program is unaudited.</span></div>
          <div class="fact rv" data-d="1"><b data-cap-line>$50</b><span>Cap per escrow while that stays true.</span></div>
          <div class="fact rv" data-d="2"><b>30s – 7d</b><span>Allowed deadline range.</span></div>
          <div class="fact rv"><b>0</b><span>Protocol fee today.</span></div>
          <div class="fact rv" data-d="1"><b>Hash only</b><span>No quality judgment, no arbiter.</span></div>
          <div class="fact rv" data-d="2"><b>Public</b><span>Wallets and amounts. Only the result is encrypted.</span></div>
        </div>
      </div>
    </section>

    <section class="sec sec--ink">
      <div class="container">
        <div class="head head--center rv"><p class="eyebrow">Questions</p><h2 class="h2">Asked and answered.</h2></div>
        <div class="faq faq--dark rv">
${qa.map(([q, a]) => `          <details><summary>${q}</summary><p>${a}</p></details>`).join("\n")}
        </div>
      </div>
    </section>`,
});

// ------------------------------------------------------------------ write
for (const f of fs.readdirSync(OUT)) if (f.endsWith(".html")) fs.unlinkSync(path.join(OUT, f));

// After launch the CA lives in worker/wrangler.jsonc (TOKEN_ADDRESS); keep it when pages are regenerated.
let ca = process.env.OLIVINE_CA || "";
try {
  const w = fs.readFileSync(path.resolve(HERE, "..", "worker", "wrangler.jsonc"), "utf8");
  ca = ca || (w.match(/"TOKEN_ADDRESS":\s*"([1-9A-HJ-NP-Za-km-z]{32,44})"/) || [])[1] || "";
} catch {}
for (const p of pages) {
  let html = layout(p);
  if (ca) html = html.replaceAll("{CA}", ca);
  fs.writeFileSync(path.join(OUT, p.file), html, "utf8");
}

fs.writeFileSync(
  path.join(OUT, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages
    .map((p) => `  <url><loc>${SITE}${p.path === "/" ? "/" : p.path}</loc></url>`)
    .join("\n")}\n</urlset>\n`,
);
fs.writeFileSync(path.join(OUT, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);

console.log(`site: ${pages.map((p) => p.file).join(", ")}, sitemap.xml, robots.txt`);
