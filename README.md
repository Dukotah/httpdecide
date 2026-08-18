# HTTPDecide

[![CI](https://github.com/Dukotah/httpdecide/actions/workflows/ci.yml/badge.svg)](https://github.com/Dukotah/httpdecide/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

**Answer 2-4 plain-English questions and get the exact HTTP status code — with a reason, the traps to avoid, and copy-ready snippets for Express, FastAPI, and Django.**

Live demo: **https://dukotah.github.io/httpdecide/**

Stop guessing between `401` and `403`, or `400` and `422`, or `301` / `302` / `307` / `308`. Describe what your endpoint needs to communicate, click through a couple of questions, and land on the right code — no login, no tracking, nothing leaves your browser.

---

## Features

- **Decision-tree walker** — a short, plain-English question flow (2-4 questions) that ends at a single, correct status code. Every terminal includes:
  - a one-sentence **reason** the code fits,
  - a **when NOT to use it** note so you do not overreach,
  - a **common-confusion callout** for the classic mix-ups (`301` vs `302` vs `307` vs `308`, `401` vs `403`, `400` vs `422`, `429` vs `503`, `200` vs `202` vs `204`, `404` vs `410`),
  - **copy-ready snippets** for Express (`res.status`), FastAPI (`HTTPException` / `Response`), and Django (`HttpResponse` subclasses).
- **Deep-linkable decisions** — your path is encoded in the URL hash (`#p=2-1-0`), so you can bookmark or share a specific answer. A breadcrumb lets you jump back to any earlier question.
- **Full reference table** — every standard, IANA-registered status code with a one-line "when you actually want this", instantly searchable by number or word. Decision tree first, reference second.
- **Built-in examples** — one-click walkthroughs of the most-argued-about decisions.
- **Data-driven** — the whole product is `data/tree.json` + `data/reference.json`. Contributing a better callout or a new snippet is a JSON pull request, not a code change.
- **Zero dependencies, zero network** — no runtime libraries, no CDN, no analytics. It is static files you can host anywhere or open locally.

---

## How it works

```
data/tree.json        the decision tree (questions -> terminals) + full reference content
data/reference.json   every standard status code + a one-line "when you want this"
src/tree.js           pure engine: walk the tree, encode/decode the URL hash, validate structure
src/reference.js      pure engine: search + group the reference table
src/escape.js         pure HTML-escaping used everywhere user/data text hits the DOM
src/app.js            thin DOM glue — reads state, renders escaped HTML, wires clicks
index.html            the page; styles/main.css the dark theme
```

The core modules under `src/` have **no DOM access** and no I/O. The page imports them to render; the test suite imports the exact same code. The decision path is stored as a list of answer indices and serialized to the URL as `#p=2-1-0`, which decodes back to the same path — so a shared link reproduces the same decision.

### A note on correctness

Status-code advice is opinionated at the edges (the `400`-vs-`422` debate is real, and some purists send `400` for all client input errors). Where a code has a legitimate rival, HTTPDecide names it in the "common confusion" callout rather than pretending there is one true answer. The reference table follows the [IANA HTTP Status Code Registry](https://www.iana.org/assignments/http-status-codes/http-status-codes.xhtml); the semantics follow [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110).

---

## Comparison

| | **HTTPDecide** | httpstatuses.com / http.cat | MDN HTTP status reference | httpstatus.io |
| --- | --- | --- | --- | --- |
| Guides you to a code by questions | ✅ decision tree | ❌ you already know the number | ❌ reference only | ❌ (it checks live URLs) |
| Explains the classic confusions | ✅ per-code callouts | ➖ short blurbs | ✅ thorough prose | ❌ |
| Copy-ready framework snippets | ✅ Express / FastAPI / Django | ❌ | ❌ | ❌ |
| Full searchable reference table | ✅ | ✅ | ✅ | ❌ |
| Deep-linkable decisions | ✅ URL-hash path | ➖ per-code pages | ➖ per-code pages | ➖ |
| Runs fully offline, no tracking | ✅ static, zero deps | ➖ | ➖ | ❌ (server tool) |
| Contribute via JSON PR | ✅ data-driven | ❌ | ❌ | ❌ |

HTTPDecide is the **"I know what happened, tell me the code and how to send it"** tool. If you already have the number and just want the definition, MDN is excellent; if you want a picture of a cat, http.cat is unbeatable.

---

## Local development

No build step, no dependencies.

```bash
# clone, then from the repo root:
python3 -m http.server 8000   # or: npx serve .
# open http://localhost:8000
```

> Open it through a local server, not by double-clicking `index.html`. Browsers block `fetch()` of local JSON over `file://`, and HTTPDecide loads its data files at startup. The app shows a clear message if you hit this.

### Tests

The test suite is the credibility of the tool: it asserts that **every** decision path terminates at a valid code, that there are **no orphan nodes**, that every terminal has all required fields and all three framework snippets, that the URL-hash encode/decode round-trips exactly (including hostile input), and that the reference table covers the common IANA codes.

```bash
node --test
```

Requires Node 22+ (uses the built-in test runner). No packages to install.

---

## Limitations (honest)

- **Scope is standard codes.** The decision tree covers the codes you reach for in day-to-day API work. The reference table lists the full standard/IANA set, but the *guided tree* deliberately does not branch to every obscure WebDAV code — those are in the table with a one-liner instead.
- **Advice, not law.** HTTP semantics have genuinely contested edges (`400` vs `422`, when `404` is preferable to `403`). HTTPDecide takes a clear position and shows you the rival; your API's existing conventions still win.
- **Snippets are idiomatic, not framework-version-pinned.** They target current Express, FastAPI, and Django idioms and are meant to be pasted and adjusted, not dropped in blind.
- **No content negotiation for you.** It tells you *which* code; wiring headers like `Retry-After`, `Location`, `Allow`, or `WWW-Authenticate` correctly is on you (the snippets show them where they matter).

---

## Contributing

The content lives in `data/tree.json` (the guided tree + terminal copy) and `data/reference.json` (the full table). Improve a callout, add a snippet, or sharpen a "when not to use" note, then run `node --test` — the suite will tell you immediately if a path no longer terminates or a required field is missing.

---

MIT · Built in the open · Part of the [Dukotah toolkit](https://github.com/Dukotah)
