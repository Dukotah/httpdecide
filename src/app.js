// Thin DOM glue for HTTPDecide. All logic lives in the pure modules below;
// this file only reads state, wires events, and renders escaped HTML.

import {
  walk,
  currentQuestion,
  encodePath,
  decodePath,
  getNode,
  isTerminalId,
} from "./tree.js";
import { searchCodes, groupByClass } from "./reference.js";
import { escapeHtml } from "./escape.js";

const state = {
  tree: null,
  reference: null,
  path: [],
};

// ---- Boot --------------------------------------------------------------------

async function boot() {
  try {
    const [tree, reference] = await Promise.all([
      fetchJson("./data/tree.json"),
      fetchJson("./data/reference.json"),
    ]);
    state.tree = tree;
    state.reference = reference;
  } catch (err) {
    showFatal(err);
    return;
  }

  wireStaticControls();
  restoreFromHash();
  window.addEventListener("hashchange", () => {
    restoreFromHash();
  });
  renderReference();
  const search = document.getElementById("ref-search");
  if (search) search.addEventListener("input", renderReference);
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`Failed to load ${url} (HTTP ${res.status})`);
  return res.json();
}

function showFatal(err) {
  const el = document.getElementById("walker");
  if (!el) return;
  el.innerHTML =
    '<div class="error-state" role="alert"><h2>Could not load the decision tree</h2>' +
    "<p>" +
    escapeHtml(err && err.message ? err.message : String(err)) +
    "</p><p>If you are opening this file directly with <code>file://</code>, run a local " +
    "server instead (see the README). Browsers block <code>fetch</code> of local JSON over file URLs.</p></div>";
}

// ---- Hash <-> state ----------------------------------------------------------

function restoreFromHash() {
  const decoded = decodePath(window.location.hash);
  // Validate the decoded path against the tree; truncate at the first invalid step.
  const { steps, invalidAt } = walk(state.tree, decoded);
  state.path = steps.map((s) => s.choiceIndex);
  render();
  if (invalidAt !== -1) {
    // Rewrite the hash to the valid prefix without adding history noise.
    syncHash(true);
  }
}

function syncHash(replace) {
  const encoded = encodePath(state.path);
  const target = "#" + encoded;
  if (window.location.hash === target) return;
  if (replace && window.history.replaceState) {
    window.history.replaceState(null, "", target);
  } else {
    window.location.hash = encoded;
  }
}

// ---- Rendering ---------------------------------------------------------------

function render() {
  const el = document.getElementById("walker");
  if (!el) return;
  const { steps, terminal } = walk(state.tree, state.path);

  const parts = [];
  parts.push(renderBreadcrumb(steps));

  if (terminal) {
    parts.push(renderTerminal(terminal));
  } else {
    const q = currentQuestion(state.tree, state.path);
    if (q) parts.push(renderQuestion(q.node, steps.length));
    else parts.push(renderEmpty());
  }

  el.innerHTML = parts.join("");
  wireDynamicControls();
}

function renderBreadcrumb(steps) {
  if (steps.length === 0) {
    return (
      '<nav class="breadcrumb" aria-label="Your answers">' +
      '<span class="crumb crumb-start">Start</span></nav>'
    );
  }
  const crumbs = steps
    .map((s, i) => {
      const label = escapeHtml(s.chosen.label);
      return (
        '<button class="crumb crumb-link" type="button" data-jump="' +
        i +
        '" title="Go back to this question">' +
        label +
        "</button>"
      );
    })
    .join('<span class="crumb-sep" aria-hidden="true">›</span>');
  return (
    '<nav class="breadcrumb" aria-label="Your answers">' +
    '<button class="crumb crumb-link crumb-start" type="button" data-jump="-1" title="Back to start">Start</button>' +
    '<span class="crumb-sep" aria-hidden="true">›</span>' +
    crumbs +
    '<div class="breadcrumb-actions">' +
    '<button class="btn-back" type="button" data-back title="Undo last answer">← Back</button>' +
    '<button class="btn-reset" type="button" data-reset>Start over</button>' +
    "</div></nav>"
  );
}

function renderQuestion(node, depth) {
  const help = node.help
    ? '<p class="q-help">' + escapeHtml(node.help) + "</p>"
    : "";
  const answers = node.answers
    .map((a, idx) => {
      const hint = a.hint
        ? '<span class="answer-hint">' + escapeHtml(a.hint) + "</span>"
        : "";
      return (
        '<button class="answer" type="button" data-choose="' +
        idx +
        '">' +
        '<span class="answer-label">' +
        escapeHtml(a.label) +
        "</span>" +
        hint +
        "</button>"
      );
    })
    .join("");
  return (
    '<section class="question" aria-live="polite">' +
    '<p class="q-step">Question ' +
    (depth + 1) +
    "</p>" +
    '<h2 class="q-prompt">' +
    escapeHtml(node.prompt) +
    "</h2>" +
    help +
    '<div class="answers">' +
    answers +
    "</div></section>"
  );
}

function renderEmpty() {
  return (
    '<section class="question"><h2 class="q-prompt">Pick a starting point above</h2>' +
    '<p class="q-help">Answer a couple of plain-English questions to land on the exact status code.</p></section>'
  );
}

function renderTerminal(t) {
  const cls = String(t.code)[0] + "xx";
  const snippets = renderSnippets(t.snippets);
  const shareUrl = window.location.origin + window.location.pathname + "#" + encodePath(state.path);
  return (
    '<section class="result" aria-live="polite">' +
    '<div class="result-head class-' +
    cls +
    '">' +
    '<span class="result-code">' +
    escapeHtml(t.code) +
    "</span>" +
    '<span class="result-name">' +
    escapeHtml(t.name) +
    "</span>" +
    "</div>" +
    '<p class="result-reason">' +
    escapeHtml(t.reason) +
    "</p>" +
    calloutBlock("When NOT to use it", t.whenNot, "callout-warn") +
    calloutBlock("Common confusion", t.confusion, "callout-info") +
    '<h3 class="snippets-title">Copy-ready snippets</h3>' +
    snippets +
    '<div class="result-actions">' +
    '<button class="btn-copy" type="button" data-copy="' +
    escapeHtml(shareUrl) +
    '">Copy shareable link</button>' +
    '<button class="btn-reset" type="button" data-reset>Start over</button>' +
    "</div></section>"
  );
}

function calloutBlock(title, body, cls) {
  if (!body) return "";
  return (
    '<div class="callout ' +
    cls +
    '"><span class="callout-title">' +
    escapeHtml(title) +
    "</span><p>" +
    escapeHtml(body) +
    "</p></div>"
  );
}

const FRAMEWORK_LABELS = {
  express: "Express",
  fastapi: "FastAPI",
  django: "Django",
};

function renderSnippets(snippets) {
  if (!snippets) return "";
  const keys = Object.keys(snippets);
  const tabs = keys
    .map((k, i) => {
      return (
        '<button class="snip-tab' +
        (i === 0 ? " active" : "") +
        '" type="button" role="tab" aria-selected="' +
        (i === 0 ? "true" : "false") +
        '" data-snip-tab="' +
        escapeHtml(k) +
        '">' +
        escapeHtml(FRAMEWORK_LABELS[k] || k) +
        "</button>"
      );
    })
    .join("");
  const panes = keys
    .map((k, i) => {
      return (
        '<div class="snip-pane' +
        (i === 0 ? " active" : "") +
        '" role="tabpanel" data-snip-pane="' +
        escapeHtml(k) +
        '">' +
        '<button class="snip-copy" type="button" data-copy="' +
        escapeHtml(snippets[k]) +
        '">Copy</button>' +
        "<pre><code>" +
        escapeHtml(snippets[k]) +
        "</code></pre></div>"
      );
    })
    .join("");
  return (
    '<div class="snippets"><div class="snip-tabs" role="tablist">' +
    tabs +
    "</div>" +
    panes +
    "</div>"
  );
}

// ---- Reference table ---------------------------------------------------------

function renderReference() {
  const el = document.getElementById("reference");
  if (!el || !state.reference) return;
  const search = document.getElementById("ref-search");
  const query = search ? search.value : "";
  const matches = searchCodes(state.reference.codes, query);
  const countEl = document.getElementById("ref-count");
  if (countEl) {
    countEl.textContent =
      matches.length + " of " + state.reference.codes.length + " codes";
  }

  if (matches.length === 0) {
    el.innerHTML =
      '<div class="empty-state"><p>No status code matches “' +
      escapeHtml(query) +
      "”.</p><p>Try a number like <code>404</code> or a word like <code>redirect</code>.</p></div>";
    return;
  }

  const groups = groupByClass(matches);
  el.innerHTML = groups
    .map((g) => {
      const rows = g.items
        .map((c) => {
          return (
            '<tr class="ref-row class-' +
            escapeHtml(g.cls) +
            '"><td class="ref-code">' +
            escapeHtml(c.code) +
            '</td><td class="ref-name">' +
            escapeHtml(c.name) +
            '</td><td class="ref-when">' +
            escapeHtml(c.whenYouWant) +
            "</td></tr>"
          );
        })
        .join("");
      return (
        '<div class="ref-group"><h3 class="ref-group-title class-' +
        escapeHtml(g.cls) +
        '">' +
        escapeHtml(g.cls) +
        " · " +
        escapeHtml(g.label) +
        "</h3>" +
        '<table class="ref-table"><thead><tr><th scope="col">Code</th><th scope="col">Name</th>' +
        '<th scope="col">When you actually want this</th></tr></thead><tbody>' +
        rows +
        "</tbody></table></div>"
      );
    })
    .join("");
}

// ---- Event wiring ------------------------------------------------------------

function wireStaticControls() {
  document.querySelectorAll("[data-example]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const raw = btn.getAttribute("data-example") || "";
      const path = raw
        .split("-")
        .filter((s) => s !== "")
        .map((n) => Number(n));
      state.path = path;
      syncHash(false);
      render();
      scrollToWalker();
    });
  });
}

function wireDynamicControls() {
  const el = document.getElementById("walker");
  if (!el) return;

  el.querySelectorAll("[data-choose]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.getAttribute("data-choose"));
      state.path = state.path.concat(idx);
      syncHash(false);
      render();
    });
  });

  el.querySelectorAll("[data-back]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.path = state.path.slice(0, -1);
      syncHash(false);
      render();
    });
  });

  el.querySelectorAll("[data-reset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.path = [];
      syncHash(false);
      render();
    });
  });

  el.querySelectorAll("[data-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const at = Number(btn.getAttribute("data-jump"));
      // jump=-1 goes to start; jump=i goes back to before answering question i.
      state.path = at < 0 ? [] : state.path.slice(0, at);
      syncHash(false);
      render();
    });
  });

  el.querySelectorAll("[data-snip-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-snip-tab");
      el.querySelectorAll("[data-snip-tab]").forEach((t) => {
        const on = t === btn;
        t.classList.toggle("active", on);
        t.setAttribute("aria-selected", on ? "true" : "false");
      });
      el.querySelectorAll("[data-snip-pane]").forEach((p) => {
        p.classList.toggle("active", p.getAttribute("data-snip-pane") === key);
      });
    });
  });

  el.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", () => copyText(btn.getAttribute("data-copy"), btn));
  });
}

async function copyText(text, btn) {
  const original = btn.textContent;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "absolute";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    btn.textContent = "Copied!";
  } catch {
    btn.textContent = "Copy failed";
  }
  setTimeout(() => {
    btn.textContent = original;
  }, 1400);
}

function scrollToWalker() {
  const el = document.getElementById("walker");
  if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

boot();
