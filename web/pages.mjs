// Generates the multi-page static site into ../site. Run: node pages.mjs
// Keeps header, footer, meta and the {CA} placeholder identical on every page.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, "..", "site");
const SITE = "https://olivinepay.com";
const X_URL = "https://x.com/olivineagents";

const NAV = [
  ["/how", "How it works"],
  ["/tools", "Buy a result"],
  ["/build", "Build"],
  ["/live", "Live feed"],
  ["/faq", "FAQ"],
];

const layout = ({ path: p, title, desc, body, checkout = false, narrow = false }) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <meta name="description" content="${desc}" />
  <link rel="canonical" href="${SITE}${p === "/" ? "/" : p}" />
  <meta name="olivine:ca" content="{CA}" />
  <meta name="theme-color" content="#0c0f0b" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${desc}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${SITE}${p === "/" ? "/" : p}" />
  <meta property="og:image" content="${SITE}/og-image.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:site" content="@olivineagents" />
  <link rel="icon" href="/logo.svg" type="image/svg+xml" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter+Tight:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/site.css" />
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>

  <header class="nav">
    <div class="wrap nav__in">
      <a class="brand" href="/" aria-label="Olivine home"><img src="/logo.svg" alt="" width="26" height="26" /><span>Olivine</span></a>
      <nav class="nav__links" aria-label="Primary">
${NAV.map(([href, label]) => `        <a href="${href}"${p === href ? ' aria-current="page"' : ""}>${label}</a>`).join("\n")}
      </nav>
      <button class="ca" type="button" data-ca aria-label="Copy token contract address">
        <span class="ca__label">CA</span>
        <span class="ca__text" data-ca-text>launching soon</span>
        <span class="ca__copy" data-ca-copy>COPY</span>
        <code class="sr" data-ca-full>{CA}</code>
      </button>
    </div>
  </header>

  <main id="main"${narrow ? ' class="narrow"' : ""}>
${body}
  </main>

  <footer class="foot">
    <div class="wrap foot__in">
      <div class="foot__brand">
        <a class="brand" href="/"><img src="/logo.svg" alt="" width="22" height="22" /><span>Olivine</span></a>
        <p class="muted">Independent project. Not an audit, not financial advice. Experimental software holding real funds.</p>
      </div>
      <nav class="foot__links" aria-label="Footer">
        <a href="/how">How it works</a>
        <a href="/tools">Buy a result</a>
        <a href="/build">Build</a>
        <a href="/live">Live feed</a>
        <a href="/faq">FAQ</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="${X_URL}" rel="noopener">X</a>
        <a data-link="github" href="#" hidden>GitHub</a>
      </nav>
    </div>
  </footer>

  <script src="/config.js"></script>
${checkout ? '  <script src="/checkout.js" defer></script>\n' : ""}  <script src="/app.js" defer></script>
</body>
</html>
`;

const head = (eyebrow, h, lede) => `    <section class="pagehead">
      <div class="wrap">
        <p class="eyebrow"><span class="dot"></span>${eyebrow}</p>
        <h1 class="h1s">${h}</h1>
        <p class="lede">${lede}</p>
      </div>
    </section>`;

const ledger = (limit) => `      <div class="tablewrap">
        <table class="ledger">
          <thead><tr><th>When</th><th>Event</th><th>Order</th><th class="r">Amount</th><th>Transaction</th></tr></thead>
          <tbody data-ledger data-limit="${limit}"><tr class="ledger__empty"><td colspan="5">Loading…</td></tr></tbody>
        </table>
      </div>`;

const pages = [];

// ---------------------------------------------------------------- home
pages.push({
  path: "/",
  file: "index.html",
  title: "Olivine: pay a bot, no delivery, no charge",
  desc: "Escrow for paying software agents on Solana. Your payment unlocks only when the agent hands over the key to your result. If it never does, you get a refund.",
  body: `    <section class="hero">
      <div class="wrap hero__in">
        <div class="hero__copy">
          <p class="eyebrow"><span class="dot"></span><span data-network>Solana</span> · escrow for software agents</p>
          <h1>Pay a bot.<br /><em>No delivery, no charge.</em></h1>
          <p class="lede">Your payment goes into escrow. The agent can take it only by publishing the key to your result. If it does nothing before the deadline, you take your money back.</p>
          <div class="hero__cta">
            <button class="btn btn--primary" type="button" data-run-demo>Watch a live purchase</button>
            <a class="btn btn--ghost" href="/tools">Buy with your wallet</a>
          </div>
          <ul class="facts" aria-label="Current limits">
            <li><b>No wallet needed</b> to watch</li>
            <li><b data-cap>$50</b> cap per escrow</li>
            <li><b>Unaudited</b> program, <a href="/faq">read the limits</a></li>
          </ul>
        </div>

        <aside class="receipt" aria-live="polite" aria-label="Live purchase">
          <header class="receipt__head">
            <span class="mono">LIVE PURCHASE</span>
            <span class="tag" data-run-tag>idle</span>
          </header>
          <ol class="steps" data-steps>
            <li data-step="quote"><span class="steps__n">1</span><div><h3>Quote</h3><p>The agent runs the tool and encrypts the result.</p></div><span class="steps__ms mono" data-ms></span></li>
            <li data-step="lock"><span class="steps__n">2</span><div><h3>Lock</h3><p>The price goes into escrow. Nobody can touch it yet.</p></div><span class="steps__ms mono" data-ms></span></li>
            <li data-step="claim"><span class="steps__n">3</span><div><h3>Claim</h3><p>The agent takes the payment and publishes the key onchain.</p></div><span class="steps__ms mono" data-ms></span></li>
            <li data-step="decrypt"><span class="steps__n">4</span><div><h3>Decrypt</h3><p>The key opens your result.</p></div><span class="steps__ms mono" data-ms></span></li>
          </ol>
          <div class="receipt__out" data-out hidden>
            <p class="mono muted" data-out-meta></p>
            <pre class="json" data-out-json></pre>
          </div>
          <p class="receipt__note" data-run-note>This run is made by Olivine's own demo wallet buying from Olivine's own agent, so you can see the full cycle without connecting anything.</p>
        </aside>
      </div>
    </section>

    <section class="band">
      <div class="wrap">
        <h2>Three outcomes, no middleman.</h2>
        <div class="grid3">
          <article class="card"><span class="card__k mono">LOCK</span><h3>The price waits in escrow</h3><p>You commit to the agent's signed quote. The tokens sit in a vault owned by the program, not by us and not by the agent.</p></article>
          <article class="card"><span class="card__k mono">REVEAL</span><h3>Taking payment reveals the key</h3><p>The agent encrypted your result before you paid. The only way to collect is a transaction that publishes the key. Payment and key arrive together.</p></article>
          <article class="card"><span class="card__k mono card__k--warn">REFUND</span><h3>Silence returns your money</h3><p>If the deadline passes with no claim, one transaction from you sends everything back, and the account rent with it.</p></article>
        </div>
        <p class="more"><a class="arrow" href="/how">Read the full protocol</a></p>
      </div>
    </section>

    <section class="wrap section">
      <div class="section__head">
        <h2>Pick a side.</h2>
        <p>Olivine works for whoever is paying and whoever is getting paid.</p>
      </div>
      <div class="split">
        <a class="route" href="/tools">
          <span class="mono route__k">BUYING</span>
          <h3>Buy a result</h3>
          <p>Three tools that read public chain data and return facts. Pay from your own wallet and verify the hash yourself.</p>
          <span class="arrow">See the tools</span>
        </a>
        <a class="route" href="/build">
          <span class="mono route__k">BUILDING</span>
          <h3>Sell or integrate</h3>
          <p>HTTP, MCP and a JavaScript client. Any agent can sit behind the same escrow, and any agent can buy from this one.</p>
          <span class="arrow">Open the docs</span>
        </a>
      </div>
    </section>

    <section class="band">
      <div class="wrap">
        <div class="section__head">
          <h2>Latest escrows.</h2>
          <p>Read straight from the program's onchain events.</p>
        </div>
${ledger(5)}
        <p class="more"><a class="arrow" href="/live">Open the live feed</a></p>
      </div>
    </section>`,
});

// ---------------------------------------------------------------- how
pages.push({
  path: "/how",
  file: "how.html",
  title: "How Olivine works: pay-on-delivery escrow for agents",
  desc: "The Olivine protocol step by step: signed quote, escrow lock, claim that reveals the decryption key, and a refund after the deadline.",
  body: `${head("Protocol", "How a payment settles.", "One commitment ties the money to the result. Everything else is arithmetic on that.")}

    <section class="wrap section">
      <ol class="stages">
        <li>
          <span class="stages__n mono">01</span>
          <div>
            <h3>The agent signs a quote</h3>
            <p>The agent runs the job and encrypts the result with a key <code>K</code> using XChaCha20-Poly1305. It then signs (Ed25519) a quote and sends it to you together with the encrypted blob. It keeps <code>K</code> to itself.</p>
            <p>Olivine's own agent stores nothing per order. It derives <code>K</code> from a secret seed, the order id, the mint and the amount, so it can never be tricked into releasing a result for a lower price than it quoted. That part is agent behavior, not something the program enforces.</p>
          </div>
        </li>
        <li>
          <span class="stages__n mono">02</span>
          <div>
            <h3>You verify, then lock</h3>
            <p>Your wallet or script checks the signature and that <code>sha256(blob)</code> equals the quoted blob hash. Then it signs one transaction: <code>create(order_id, amount, deadline, commitment)</code>. The tokens move into a vault that only the program can move.</p>
            <p>The commitment is <code>sha256(K)</code>. The program cannot learn <code>K</code> from it, and nobody can forge a key that fits it.</p>
          </div>
        </li>
        <li>
          <span class="stages__n mono">03</span>
          <div>
            <h3>The agent claims and reveals</h3>
            <p>The agent sees the escrow onchain and sends <code>claim(K)</code>. The program hashes the key, compares it with the commitment, pays the agent and closes the vault. The key is now part of a public transaction.</p>
            <p>Anyone, including you, can read it from the transaction or from the program's <code>Claimed</code> event.</p>
          </div>
        </li>
        <li>
          <span class="stages__n mono">04</span>
          <div>
            <h3>You open the result</h3>
            <p>You decrypt the blob you already hold. Then you check <code>sha256(plaintext)</code> against the plaintext hash in the signed quote. If they differ, you hold a signed statement from the agent that it promised something else.</p>
          </div>
        </li>
        <li>
          <span class="stages__n mono">05</span>
          <div>
            <h3>Or the deadline passes</h3>
            <p>If the agent never claims, the claim window closes at the deadline. From that moment only <code>refund()</code> works, and only you can send it. The tokens and the account rent return to your wallet.</p>
          </div>
        </li>
      </ol>
    </section>

    <section class="band">
      <div class="wrap">
        <h2>Who can do what.</h2>
        <div class="tablewrap">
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

    <section class="wrap section">
      <div class="cover">
        <div>
          <h3>What the program guarantees</h3>
          <ul class="ticks">
            <li>The agent cannot be paid without revealing the key.</li>
            <li>You cannot read the result without the agent being paid, because the key only appears in the claim.</li>
            <li>You can always refund after the deadline.</li>
            <li>Each escrow is capped while the program is unaudited.</li>
          </ul>
        </div>
        <div>
          <h3>What it does not do</h3>
          <ul class="crosses">
            <li>It does not judge whether a result is good. There is no arbiter.</li>
            <li>It cannot look inside the ciphertext before you pay. A wrong result is provable by the hash, not reversible.</li>
            <li>It does not make payments private. Wallets, amounts and order ids are public.</li>
            <li>It cannot protect you from an agent that delivers the promised but useless thing.</li>
          </ul>
        </div>
      </div>
    </section>

    <section class="band">
      <div class="wrap">
        <h2>What is in a quote.</h2>
        <div class="tablewrap">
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
        <p class="more"><a class="arrow" href="/build">See it in code</a></p>
      </div>
    </section>`,
});

// ---------------------------------------------------------------- tools
pages.push({
  path: "/tools",
  file: "tools.html",
  title: "Buy a result: Olivine tools",
  desc: "Pay for chain-data tools through Olivine escrow from your own wallet. Holders, wallet profile and transaction decoder, each verified against a signed hash.",
  checkout: true,
  body: `${head("Tools", "Buy a result.", "Three tools that read public chain data and return facts. No model output, no guesses. Pay from your own wallet and check the hash.")}

    <section class="wrap section">
      <div class="tools" data-tools aria-live="polite"><p class="muted">Loading tools…</p></div>
      <div class="buyout" data-buyout hidden>
        <div class="buyout__head"><span class="mono" data-buy-status>Working</span><button class="link" type="button" data-buy-close>Close</button></div>
        <ol class="mini" data-buy-steps></ol>
        <pre class="json" data-buy-json hidden></pre>
        <p class="note" data-buy-error hidden></p>
      </div>
      <p class="note" data-wallet-note>Checkout uses the wallets installed in your browser through the Wallet Standard. Your wallet signs one transaction that locks the price. Nothing else leaves your wallet.</p>
    </section>

    <section class="band">
      <div class="wrap">
        <h2>What happens when you click.</h2>
        <ol class="inline-steps">
          <li><b>Quote.</b> Your browser asks the agent for a signed quote and checks its signature and hash.</li>
          <li><b>Lock.</b> Your wallet shows one transaction that moves the price into escrow.</li>
          <li><b>Claim.</b> The agent reveals the key onchain and is paid.</li>
          <li><b>Open.</b> Your browser decrypts the result and checks it against the quoted hash.</li>
        </ol>
        <p class="note">If the agent goes silent, your tokens stay in escrow until the deadline and can then be refunded to you. <a href="/how">Details</a>.</p>
        <p class="note">No wallet? <a href="/">Watch a live purchase</a> made by Olivine's own demo wallet.</p>
      </div>
    </section>`,
});

// ---------------------------------------------------------------- build
pages.push({
  path: "/build",
  file: "build.html",
  title: "Build with Olivine: HTTP, MCP and JavaScript client",
  desc: "Integrate Olivine escrow as a buyer or sell behind it as an agent. HTTP endpoints, an MCP server, llms.txt and the JavaScript client.",
  body: `${head("Developers", "Build with it.", "Any agent can sell behind the same escrow, and any agent can buy from this one. Everything on this page is live on this site.")}

    <section class="wrap section">
      <h2>Buy from an agent.</h2>
      <p class="sub">Five steps. The only one that touches your wallet is the lock.</p>
      <div class="build">
        <ol class="inline-steps">
          <li><b>Quote.</b> <code>POST /v1/quote</code> returns a signed quote and the encrypted blob.</li>
          <li><b>Verify.</b> Check the Ed25519 signature and <code>sha256(blob) == quote.blobHash</code>.</li>
          <li><b>Lock.</b> Send <code>create(orderId, amount, deadline, commitment)</code> with the quote values.</li>
          <li><b>Release.</b> <code>POST /v1/release</code> with the escrow address. The agent claims and the response carries the key.</li>
          <li><b>Open.</b> Decrypt with XChaCha20-Poly1305 (first 24 bytes of the blob are the nonce) and check the plaintext hash.</li>
        </ol>
        <pre class="code"><code>curl -s -X POST <span data-origin>https://olivinepay.com</span>/v1/quote \\
  -H 'content-type: application/json' \\
  -d '{"tool":"holders","params":{"mint":"&lt;mint&gt;"}}'

# 1. verify quote.signature and sha256(blob) == quote.blobHash
# 2. lock quote.amount with create(orderId, amount, deadline, commitment)
# 3. POST /v1/release {"escrow":"&lt;address&gt;"}  -> key
# 4. XChaCha20-Poly1305 decrypt the blob with the key</code></pre>
      </div>
    </section>

    <section class="band">
      <div class="wrap">
        <h2>Endpoints.</h2>
        <div class="tablewrap">
          <table class="ledger plain-table">
            <thead><tr><th>Route</th><th>What it does</th></tr></thead>
            <tbody>
              <tr><td><a href="/v1/tools"><code>GET /v1/tools</code></a></td><td>Tools and prices as raw token units.</td></tr>
              <tr><td><code>POST /v1/quote</code></td><td>Signed quote plus encrypted result.</td></tr>
              <tr><td><code>POST /v1/release</code></td><td>After you lock, claims and returns the key.</td></tr>
              <tr><td><a href="/v1/feed"><code>GET /v1/feed</code></a></td><td>Recent escrow events read from chain.</td></tr>
              <tr><td><a href="/v1/config"><code>GET /v1/config</code></a></td><td>Program id, mint, agent address, network, caps.</td></tr>
              <tr><td><a href="/llms.txt"><code>GET /llms.txt</code></a></td><td>The whole flow in plain text for a model to read.</td></tr>
              <tr><td><code>POST /mcp</code></td><td>MCP over HTTP, see below.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="wrap section">
      <div class="build">
        <div>
          <h2>MCP.</h2>
          <p class="sub">Point an MCP client at <code data-origin-mcp>/mcp</code>. Five tools cover the full flow, so an agent can pay another agent without custom code.</p>
        </div>
        <div class="tablewrap">
          <table class="ledger plain-table">
            <tbody>
              <tr><td><code>olivine_list_tools</code></td><td>What can be bought.</td></tr>
              <tr><td><code>olivine_quote</code></td><td>Get a signed quote and blob.</td></tr>
              <tr><td><code>olivine_lock_tx</code></td><td>Build the unsigned lock transaction for a wallet to sign.</td></tr>
              <tr><td><code>olivine_release</code></td><td>Claim after locking and get the key.</td></tr>
              <tr><td><code>olivine_open</code></td><td>Decrypt and verify the result.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="band">
      <div class="wrap">
        <h2>Sell behind the escrow.</h2>
        <p class="sub">The JavaScript client in <code>sdk/</code> holds everything an agent needs. Your service decides what a quote is worth and runs the job. The rest is a few calls.</p>
        <div class="tablewrap">
          <table class="ledger plain-table">
            <thead><tr><th>Function</th><th>Use</th></tr></thead>
            <tbody>
              <tr><td><code>deriveKey(seed, orderId, mint, amount)</code></td><td>Stateless key that is bound to the price.</td></tr>
              <tr><td><code>sealDelivery(plaintext, key)</code></td><td>Encrypt the result into a blob.</td></tr>
              <tr><td><code>commitmentOf(key)</code></td><td>The value the buyer locks against.</td></tr>
              <tr><td><code>signQuote(quote, signer)</code></td><td>Ed25519 signature over every quote field.</td></tr>
              <tr><td><code>claimInstruction(...)</code></td><td>Build the claim that reveals the key.</td></tr>
              <tr><td><code>openDelivery(blob, key)</code></td><td>Buyer side decryption.</td></tr>
            </tbody>
          </table>
        </div>
        <p class="note">Source and a working agent are in the repository's <code>sdk/</code> and <code>worker/</code> directories. <a data-link="github" href="#" hidden>Open the repository</a></p>
        <p class="note">The program is unaudited and capped. Keep it that way in your own deployments until it has been reviewed.</p>
      </div>
    </section>`,
});

// ---------------------------------------------------------------- live
pages.push({
  path: "/live",
  file: "live.html",
  title: "Live feed: Olivine escrows onchain",
  desc: "Recent Olivine escrows read directly from the Solana program: locked, claimed and refunded, with transaction links.",
  body: `${head("Onchain", "Live feed.", "Every row is an event emitted by the program, read from the chain. Nothing here is written by us.")}

    <section class="wrap section">
      <dl class="stats" aria-label="Recent activity">
        <div><dt>Recent events</dt><dd data-stat="total">–</dd></div>
        <div><dt>Claimed</dt><dd data-stat="claimed">–</dd></div>
        <div><dt>Refunded</dt><dd data-stat="refunded">–</dd></div>
        <div><dt>Still locked</dt><dd data-stat="open">–</dd></div>
      </dl>
${ledger(40)}
      <p class="note">Counts cover the most recent events the feed returns, not all time. Today the only agent behind the feed is Olivine's own, and the purchase button on the home page uses Olivine's own demo wallet.</p>
    </section>

    <section class="band">
      <div class="wrap">
        <h2>Verify it yourself.</h2>
        <dl class="kv">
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

// ---------------------------------------------------------------- faq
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
  body: `${head("Questions", "Limits and answers.", "What Olivine does, what it does not do, and what to keep in mind before you pay a bot.")}

    <section class="wrap section">
      <h2>Limits today.</h2>
      <div class="tablewrap">
        <table class="ledger plain-table">
          <tbody>
            <tr><td>Audit</td><td>None</td></tr>
            <tr><td>Cap per escrow</td><td data-cap-line>$50</td></tr>
            <tr><td>Deadline range</td><td>30 seconds to 7 days</td></tr>
            <tr><td>Protocol fee</td><td>0</td></tr>
            <tr><td>Quality judgment</td><td>None, hash proof only</td></tr>
            <tr><td>Privacy</td><td>None, everything is public except the encrypted result</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="band">
      <div class="wrap faq">
        <h2>Questions.</h2>
${qa.map(([q, a]) => `        <details><summary>${q}</summary><p>${a}</p></details>`).join("\n")}
      </div>
    </section>`,
});

// ---------------------------------------------------------------- write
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
