(() => {
  const cfg = window.OLIVINE_CONFIG || {};
  const API = cfg.api || "";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  let server = { network: "mainnet", mint: null, program: null, explorerBase: "https://solscan.io/tx/" };

  const explorer = (sig) => `${server.explorerBase}${sig}${server.network === "devnet" ? "?cluster=devnet" : ""}`;
  const short = (s) => (s ? `${s.slice(0, 4)}…${s.slice(-4)}` : "");
  const usd = (raw) => `$${(Number(raw) / 1e6).toFixed(Number(raw) % 10000 === 0 ? 2 : 3)}`;
  const ago = (ts) => {
    if (!ts) return "";
    const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 60) return `${s}s ago`;
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
  };

  // ---- contract address chip. The raw {CA} placeholder stays in the HTML and config until launch.
  const caReady = cfg.ca && !cfg.ca.includes("{");
  $$("[data-ca]").forEach((chip) => {
    const text = $("[data-ca-text]", chip);
    const copy = $("[data-ca-copy]", chip);
    if (!caReady) {
      text.textContent = "launching soon";
      chip.disabled = true;
      copy.hidden = true;
      return;
    }
    text.textContent = `${cfg.ca.slice(0, 4)}…${cfg.ca.slice(-4)}`;
    chip.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(cfg.ca);
        chip.classList.add("is-copied");
        copy.textContent = "COPIED";
        setTimeout(() => {
          chip.classList.remove("is-copied");
          copy.textContent = "COPY";
        }, 1400);
      } catch {}
    });
  });
  $$("[data-origin]").forEach((n) => (n.textContent = location.origin));
  $$("[data-origin-mcp]").forEach((n) => (n.textContent = `${location.origin}/mcp`));

  const addrLink = (value, kind) => {
    const a = el("a", "", value);
    const dev = server.network === "devnet" ? "?cluster=devnet" : "";
    a.href = `https://solscan.io/${kind}/${value}${dev}`;
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  };

  // ---- server config
  async function loadConfig() {
    try {
      const c = await (await fetch(`${API}/v1/config`)).json();
      server = { ...server, ...c };
      $$("[data-network]").forEach((n) => (n.textContent = c.network === "devnet" ? "Solana devnet" : "Solana mainnet"));
      const capText = c.maxAmount ? `$${Number(c.maxAmount) / 1e6}` : null;
      if (capText) $$("[data-cap], [data-cap-line]").forEach((n) => (n.textContent = capText));
      for (const [key, url] of [["github", c.githubUrl]]) {
        $$(`[data-link="${key}"]`).forEach((a) => {
          if (url) {
            a.href = url;
            a.hidden = false;
          }
        });
      }
      // live page: addresses
      const kv = (k) => $(`[data-kv="${k}"]`);
      if (kv("network")) kv("network").textContent = c.network === "devnet" ? "Solana devnet" : "Solana mainnet";
      if (kv("cap") && capText) kv("cap").textContent = `${capText} per escrow`;
      for (const [k, kind] of [["program", "account"], ["mint", "token"], ["agent", "account"]]) {
        const v = c[k];
        if (kv(k) && v) kv(k).replaceChildren(addrLink(v, kind));
      }
    } catch {}
  }

  // ---- live demo (streamed)
  const stepNodes = Object.fromEntries($$("[data-step]").map((n) => [n.dataset.step, n]));
  const runBtn = $("[data-run-demo]");
  const tag = $("[data-run-tag]");
  const out = $("[data-out]");
  const setTag = (text, cls) => {
    tag.textContent = text;
    tag.className = `tag ${cls || ""}`;
  };
  const resetSteps = () => {
    Object.values(stepNodes).forEach((n) => {
      n.classList.remove("is-running", "is-done");
      $("[data-ms]", n).replaceChildren();
    });
    out.hidden = true;
  };
  function paintStep(ev) {
    const n = stepNodes[ev.step];
    if (!n) return;
    n.classList.toggle("is-running", ev.status === "running");
    n.classList.toggle("is-done", ev.status === "done");
    if (ev.status === "done") {
      const ms = $("[data-ms]", n);
      ms.replaceChildren();
      ms.append(document.createTextNode(`${(ev.ms / 1000).toFixed(1)}s`));
      if (ev.signature) {
        const a = el("a", "", short(ev.signature));
        a.href = ev.explorer || explorer(ev.signature);
        a.target = "_blank";
        a.rel = "noopener";
        ms.append(document.createElement("br"), a);
      }
    }
  }
  async function runDemo() {
    runBtn.disabled = true;
    resetSteps();
    setTag("running", "is-running");
    $("#main").scrollIntoView({ block: "start" });
    try {
      const res = await fetch(`${API}/v1/demo?stream=1`, { method: "POST" });
      if (!res.ok && !res.body) throw new Error((await res.json().catch(() => ({}))).error || `Request failed (${res.status})`);
      if (!res.headers.get("content-type")?.includes("ndjson")) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || "The demo is not available right now.");
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let final = null;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          const ev = JSON.parse(line);
          if (ev.type === "step") paintStep(ev);
          else if (ev.type === "done") final = ev.run;
          else if (ev.type === "error") throw new Error(ev.error);
        }
      }
      if (!final) throw new Error("The run ended without a result.");
      const total = (final.totalMs / 1000).toFixed(1);
      setTag(`done in ${total}s`, "is-done");
      $("[data-out-meta]").textContent = `${final.tool} · paid ${usd(final.amount)} · hash of result ${final.plaintextMatchesQuote ? "matches" : "DOES NOT match"} the signed quote`;
      $("[data-out-json]").textContent = JSON.stringify(final.result, null, 2).slice(0, 1400);
      out.hidden = false;
      loadFeed();
    } catch (e) {
      setTag("error", "is-error");
      $("[data-run-note]").textContent = e.message;
    } finally {
      runBtn.disabled = false;
    }
  }
  runBtn?.addEventListener("click", runDemo);

  // ---- feed
  const ledger = $("[data-ledger]");
  function paintStats(all) {
    const set = (k, v) => $$(`[data-stat="${k}"]`).forEach((n) => (n.textContent = String(v)));
    const closed = new Set(all.filter((i) => i.type !== "created").map((i) => i.orderId));
    set("total", all.length);
    set("claimed", all.filter((i) => i.type === "claimed").length);
    set("refunded", all.filter((i) => i.type === "refunded").length);
    set("open", all.filter((i) => i.type === "created" && !closed.has(i.orderId)).length);
  }
  async function loadFeed() {
    if (!ledger) return;
    try {
      const { items: all } = await (await fetch(`${API}/v1/feed`)).json();
      paintStats(all);
      const items = all.slice(0, Number(ledger.dataset.limit) || 20);
      ledger.replaceChildren();
      if (!items.length) {
        const tr = el("tr", "ledger__empty");
        const td = el("td", "", "No escrows yet. Run a live purchase on the home page and it appears here.");
        td.colSpan = 5;
        tr.append(td);
        ledger.append(tr);
        return;
      }
      for (const it of items) {
        const tr = document.createElement("tr");
        const evCell = el("td");
        evCell.append(el("span", `ev ev--${it.type}`, it.type === "created" ? "locked" : it.type));
        const link = el("a", "", short(it.signature));
        link.href = explorer(it.signature);
        link.target = "_blank";
        link.rel = "noopener";
        const txCell = el("td");
        txCell.append(link);
        tr.append(el("td", "", ago(it.time)), evCell, el("td", "mono", it.orderId), el("td", "r mono", usd(it.amount)), txCell);
        ledger.append(tr);
      }
    } catch {
      ledger.replaceChildren();
      const tr = el("tr", "ledger__empty");
      const td = el("td", "", "The feed is unavailable right now.");
      td.colSpan = 5;
      tr.append(td);
      ledger.append(tr);
    }
  }

  // ---- tools + wallet checkout
  const toolsBox = $("[data-tools]");
  const buyout = $("[data-buyout]");
  const placeholders = { holders: "Token mint address", wallet: "Wallet address", decode: "Transaction signature" };
  const paramOf = { holders: "mint", wallet: "wallet", decode: "signature" };

  function walletChooser() {
    const C = window.OlivineCheckout;
    const list = C ? C.listWallets() : [];
    return list;
  }

  async function startBuy(tool, value) {
    const C = window.OlivineCheckout;
    $("[data-buy-error]").hidden = true;
    const list = $("[data-buy-steps]");
    list.replaceChildren();
    $("[data-buy-json]").hidden = true;
    buyout.hidden = false;
    $("[data-buy-status]").textContent = "Working";
    buyout.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const fail = (msg) => {
      $("[data-buy-status]").textContent = "Stopped";
      const e = $("[data-buy-error]");
      e.textContent = msg;
      e.className = "note is-error";
      e.hidden = false;
    };
    if (!C) return fail("Checkout failed to load. Reload the page.");
    const wallets = walletChooser();
    if (!wallets.length) return fail("No Solana wallet was detected in this browser. Install one that supports the Wallet Standard (Phantom, Backpack, Solflare) and reload, or watch the live purchase above.");
    const picked = wallets[0];
    const nodes = {};
    const onStep = (ev) => {
      let li = nodes[ev.step];
      if (!li) {
        li = el("li");
        nodes[ev.step] = li;
        list.append(li);
      }
      li.className = `is-${ev.status}`;
      li.replaceChildren(document.createTextNode(ev.status === "error" ? `${ev.label}: ${ev.detail}` : ev.label));
      if (ev.status === "done" && ev.detail && /^https?:/.test(ev.detail)) {
        const a = el("a", "", " view");
        a.href = ev.detail;
        a.target = "_blank";
        a.rel = "noopener";
        li.append(a);
      }
    };
    try {
      $("[data-buy-status]").textContent = `Connecting ${picked.name}`;
      const account = await C.connect(picked.wallet);
      $("[data-buy-status]").textContent = "Working";
      const res = await C.buy({ base: API, wallet: picked.wallet, account, network: server.network, tool, params: { [paramOf[tool]]: value }, onStep });
      $("[data-buy-status]").textContent = res.matchesQuotedHash ? "Delivered, hash verified" : "Delivered, hash MISMATCH";
      const pre = $("[data-buy-json]");
      pre.textContent = JSON.stringify(res.result, null, 2);
      pre.hidden = false;
    } catch (e) {
      fail(e.message || "The purchase did not complete. If funds were locked you can refund after the deadline.");
    }
  }

  async function loadTools() {
    try {
      const { tools } = await (await fetch(`${API}/v1/tools`)).json();
      toolsBox.replaceChildren();
      for (const t of tools) {
        const card = el("article", "tool");
        const top = el("div", "tool__top");
        top.append(el("h3", "", t.title), el("span", "tool__price", usd(t.price)));
        const input = el("input");
        input.placeholder = placeholders[t.id] || "Value";
        input.setAttribute("aria-label", placeholders[t.id] || "Value");
        input.autocomplete = "off";
        input.spellcheck = false;
        const btn = el("button", "btn btn--ghost", "Buy with wallet");
        btn.type = "button";
        btn.addEventListener("click", () => {
          if (!input.value.trim()) return input.focus();
          startBuy(t.id, input.value.trim());
        });
        card.append(top, el("p", "", t.description), input, btn);
        toolsBox.append(card);
      }
    } catch {
      toolsBox.replaceChildren(el("p", "muted", "Tools are unavailable right now."));
    }
  }
  $("[data-buy-close]")?.addEventListener("click", () => (buyout.hidden = true));

  // ---- page chrome: sticky nav state, mobile menu, scroll reveal
  const nav = $("[data-nav]");
  const burger = $("[data-burger]");
  const onScroll = () => nav && nav.classList.toggle("is-stuck", window.scrollY > 12);
  onScroll();
  addEventListener("scroll", onScroll, { passive: true });
  burger?.addEventListener("click", () => {
    const open = nav.classList.toggle("nav--open");
    burger.setAttribute("aria-expanded", String(open));
  });
  $$(".nav__links a").forEach((a) => a.addEventListener("click", () => nav.classList.remove("nav--open")));

  const reveal = $$(".rv");
  if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add("in");
          io.unobserve(e.target);
        }
      }),
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    reveal.forEach((n) => io.observe(n));
  } else reveal.forEach((n) => n.classList.add("in"));

  // ---- settlement diagram: autoplay stepper, click to jump, pause on hover
  $$("[data-flow]").forEach((root) => {
    const items = $$("[data-flow-btn]", root);
    const svg = $(".flow", root);
    const groups = $$(".g", svg);
    const DUR = 4200;
    let cur = 1;
    let timer = null;
    const show = (n) => {
      cur = n;
      svg.dataset.active = String(n);
      items.forEach((b) => b.classList.toggle("is-on", Number(b.dataset.flowBtn) === n));
      groups.forEach((g) => {
        const s = Number(g.dataset.s);
        g.classList.toggle("is-now", s === n);
        g.classList.toggle("is-past", s < n);
      });
    };
    const arm = () => {
      clearTimeout(timer);
      if (matchMedia("(prefers-reduced-motion: reduce)").matches || root.classList.contains("is-paused")) return;
      timer = setTimeout(() => {
        show((cur % items.length) + 1);
        arm();
      }, DUR);
    };
    root.style.setProperty("--dur", `${DUR}ms`);
    items.forEach((b) =>
      b.addEventListener("click", () => {
        show(Number(b.dataset.flowBtn));
        // restart the progress bar animation
        b.classList.remove("is-on");
        void b.offsetWidth;
        b.classList.add("is-on");
        arm();
      }),
    );
    root.addEventListener("mouseenter", () => {
      root.classList.add("is-paused");
      clearTimeout(timer);
    });
    root.addEventListener("mouseleave", () => {
      root.classList.remove("is-paused");
      arm();
    });
    show(1);
    // only run while visible
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? arm() : clearTimeout(timer))), { threshold: 0.25 }).observe(root);
    } else arm();
  });

  // ---- code tabs
  $$("[data-tabs]").forEach((root) => {
    const tabs = $$("[data-tab]", root);
    const panels = $$("[data-panel]", root);
    tabs.forEach((t) =>
      t.addEventListener("click", () => {
        tabs.forEach((x) => x.classList.toggle("is-on", x === t));
        panels.forEach((p) => p.classList.toggle("is-on", p.dataset.panel === t.dataset.tab));
      }),
    );
  });

  loadConfig().then(() => {
    loadTools();
    loadFeed();
  });
  if (cfg.pollMs) setInterval(loadFeed, cfg.pollMs);
})();
