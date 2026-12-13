import { renderNebiusBadgeHtml } from "../nebius-open/ts/badge-helper.ts";
import type { NebiusTelemetry } from "../nebius-open/ts/nebius.ts";
import { formatDeadline } from "./reply.ts";
import type { BadgeSnapshot, Tender } from "./types.ts";

function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Linq one-tap shape required on the page: sms:+E164?&body=START */
export function smsHref(phone: string): string | null {
  const trimmed = phone.trim();
  if (!/^\+\d{8,15}$/.test(trimmed)) return null;
  return `sms:${trimmed}?&body=START`;
}

function badgeBlock(badge: BadgeSnapshot): string {
  if (badge.mode !== "live" || !badge.model || badge.latencyMs == null) {
    return `<p id="nebius-label">offline fallback</p>
      <dl id="nebius-metrics" hidden>
        <div><dt>model</dt><dd id="nebius-model"></dd></div>
        <div><dt>latencyMs</dt><dd id="nebius-latency"></dd></div>
        <div><dt>tokensPerSec</dt><dd id="nebius-tps"></dd></div>
      </dl>`;
  }
  const telemetry: NebiusTelemetry = {
    provider: "nebius-token-factory",
    model: badge.model,
    latencyMs: badge.latencyMs,
    completionTokens: null,
    tokensPerSec: badge.tokensPerSec,
  };
  const tps = badge.tokensPerSec == null ? "" : String(badge.tokensPerSec);
  return `${renderNebiusBadgeHtml(telemetry)}
    <p id="nebius-label">${esc(badge.label)}</p>
    <dl id="nebius-metrics">
      <div><dt>model</dt><dd id="nebius-model">${esc(badge.model)}</dd></div>
      <div><dt>latencyMs</dt><dd id="nebius-latency">${esc(String(badge.latencyMs))}</dd></div>
      <div><dt>tokensPerSec</dt><dd id="nebius-tps">${esc(tps)}</dd></div>
    </dl>`;
}

export function renderLanding(options: {
  phone: string;
  projectId: string;
  badge: BadgeSnapshot;
  sample: Tender[];
}): string {
  const href = smsHref(options.phone);
  const cta = href
    ? `<a class="cta" href="${esc(href)}">Text START</a><p class="hint">Opens your messages app. You text first, so the line can reply.</p>`
    : `<a class="cta" href="#setup">Text START</a><p class="hint" id="setup">Set LINQ_PHONE_NUMBER and this button becomes a one-tap text.</p>`;
  const script =
    options.projectId && /^[A-Za-z0-9_-]{1,80}$/.test(options.projectId)
      ? `<script defer src="https://app.merryshipmas.com/u.js" data-project="${esc(options.projectId)}"></script>`
      : "";
  const sampleLines =
    options.sample.length > 0
      ? options.sample
          .slice(0, 2)
          .map(
            (tender, index) =>
              `<p class="who">TenderPing</p><p class="line">${index + 1}. ${esc(tender.title)}<br>${esc(tender.buyer)} · ${esc(formatDeadline(tender.deadline))}</p>`
          )
          .join("")
      : `<p class="who">TenderPing</p><p class="line">3 open matches for commercial cleaning in Texas.</p>`;
  const state = options.badge.mode === "live" ? "live" : "offline";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>TenderPing — open contracts by text</title>
  <meta name="description" content="Text START. Tell TenderPing what you do and where you work. Get open public tenders back by text.">
  ${script}
  <style>
    :root { color-scheme: light; --ink: #1c2822; --muted: #5c675f; --paper: #f4efe4; --card: #fffaf3; --pine: #1f4a38; --coral: #c4472a; --line: #e4d8c6; }
    * { box-sizing: border-box; }
    body { margin: 0; background: radial-gradient(1200px 500px at 10% -10%, #ffe7d2, transparent 50%), var(--paper); color: var(--ink); font: 18px/1.45 "Iowan Old Style", Palatino, Georgia, serif; }
    main { max-width: 42rem; margin: 0 auto; padding: 1.25rem 1.15rem 3rem; }
    .mark { display: flex; align-items: center; gap: .55rem; font-family: ui-sans-serif, system-ui, sans-serif; font-weight: 700; letter-spacing: .02em; margin: 0 0 1rem; }
    .dot { width: .7rem; height: .7rem; border-radius: 50%; background: var(--coral); box-shadow: 0 0 0 0 rgba(196, 71, 42, .6); animation: ping 2.4s infinite; }
    @keyframes ping { 50% { box-shadow: 0 0 0 8px rgba(196, 71, 42, 0); } }
    h1 { font-size: clamp(2.1rem, 8vw, 3.4rem); line-height: 1.02; letter-spacing: -0.03em; margin: 0 0 .6rem; }
    .lede { margin: 0 0 1.1rem; font-size: 1.05rem; }
    .cta { display: flex; align-items: center; justify-content: center; min-height: 3.3rem; border-radius: 999px; background: var(--coral); color: white; text-decoration: none; font-family: ui-sans-serif, system-ui, sans-serif; font-weight: 700; }
    .cta:focus-visible, button:focus-visible, textarea:focus-visible { outline: 3px solid var(--pine); outline-offset: 3px; }
    .hint, .note, figcaption, dt { color: var(--muted); }
    .hint { font-family: ui-sans-serif, system-ui, sans-serif; font-size: .92rem; }
    section { margin-top: 1.8rem; }
    h2 { font-size: 1.25rem; margin: 0 0 .4rem; }
    .chat { margin: 0; background: var(--card); border: 1px solid var(--line); border-radius: 1.1rem; padding: .9rem 1rem 1rem; }
    .who { font-family: ui-sans-serif, system-ui, sans-serif; font-size: .75rem; letter-spacing: .08em; text-transform: uppercase; color: var(--pine); margin: .8rem 0 .15rem; }
    .line { margin: 0; background: #fff; border-radius: .8rem; padding: .65rem .75rem; }
    #nebius-badge { margin-top: .6rem; }
    #nebius-badge dl { display: grid; grid-template-columns: 8rem 1fr; gap: .2rem .6rem; margin: .7rem 0 0; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .85rem; }
    #nebius-badge dl[hidden] { display: none; }
    #nebius-badge dt { margin: 0; }
    #nebius-badge dd { margin: 0; }
    form { display: grid; gap: .6rem; }
    textarea { width: 100%; min-height: 5.5rem; border-radius: .8rem; border: 1px solid var(--line); padding: .7rem; font: 1rem/1.4 ui-sans-serif, system-ui, sans-serif; background: white; color: var(--ink); }
    button { min-height: 3rem; border: 0; border-radius: 999px; background: var(--pine); color: white; font: 700 1rem/1 ui-sans-serif, system-ui, sans-serif; }
    #out { white-space: pre-wrap; font-family: ui-sans-serif, system-ui, sans-serif; font-size: .95rem; }
    .privacy { font-size: .95rem; }
    @media (prefers-reduced-motion: reduce) { .dot { animation: none; } }
  </style>
</head>
<body>
  <main>
    <p class="mark"><span class="dot" aria-hidden="true"></span> TenderPing</p>
    <h1>Open contracts, one text away.</h1>
    <p class="lede">Text what you do and where you work. TenderPing texts back open public tenders: title, buyer, value, deadline, and a link.</p>
    ${cta}
    <section>
      <h2>How it goes</h2>
      <p>Say START. In a short chat it learns the trade and the places you cover, then sends the best open matches. New ones arrive as a daily note or right away. MORE, CHANGE, STOP, and HELP work any time.</p>
    </section>
    <section>
      <figure class="chat">
        <figcaption>Sample conversation. An illustration, not a phone screenshot.</figcaption>
        <p class="who">You</p>
        <p class="line">START</p>
        <p class="who">TenderPing</p>
        <p class="line">What do you do, and where do you work?</p>
        <p class="who">You</p>
        <p class="line">Commercial cleaning, Texas</p>
        ${sampleLines}
      </figure>
    </section>
    <section>
      <h2>Open model</h2>
      <p class="note">Last brain call. Live figures come from Nebius. With no key, or if the call does not return, this says offline fallback.</p>
      <div id="nebius-badge" data-nebius-state="${state}" aria-live="polite">${badgeBlock(options.badge)}</div>
    </section>
    <section>
      <h2>Try a message</h2>
      <form id="try">
        <label for="msg">Same brain as the text line</label>
        <textarea id="msg" name="message" maxlength="500">START</textarea>
        <button type="submit">Send</button>
      </form>
      <pre id="out"></pre>
    </section>
    <section>
      <h2>Privacy</h2>
      <p class="privacy">Your number is stored only to send the alerts you asked for. The public transcript hides phone numbers and email addresses. Contract notices are public records. Text STOP and the alerts pause. We don't sell your number.</p>
    </section>
  </main>
  <script>
    const badge = document.querySelector("#nebius-badge");
    const label = document.querySelector("#nebius-label");
    const metrics = document.querySelector("#nebius-metrics");
    function paint(data) {
      const span = badge.querySelector("[data-nebius-badge]");
      if (!data || data.mode !== "live" || data.model == null || data.latencyMs == null) {
        badge.dataset.nebiusState = "offline";
        label.textContent = "offline fallback";
        if (span) span.remove();
        metrics.hidden = true;
        return;
      }
      badge.dataset.nebiusState = "live";
      label.textContent = data.label || data.model;
      if (span) span.textContent = data.label || data.model;
      metrics.hidden = false;
      document.querySelector("#nebius-model").textContent = String(data.model);
      document.querySelector("#nebius-latency").textContent = String(data.latencyMs);
      document.querySelector("#nebius-tps").textContent = data.tokensPerSec == null ? "" : String(data.tokensPerSec);
    }
    async function refresh() {
      try {
        const res = await fetch("/api/badge");
        if (res.ok) paint(await res.json());
      } catch (_) {}
    }
    setInterval(refresh, 8000);
    document.querySelector("#try").addEventListener("submit", async (event) => {
      event.preventDefault();
      const message = document.querySelector("#msg").value;
      const res = await fetch("/api/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, sessionId: "page" })
      });
      const data = await res.json();
      document.querySelector("#out").textContent = data.reply || data.error || "";
      if (data.nebius) paint(data.nebius);
    });
  </script>
</body>
</html>`;
}
