import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeHtml } from "../src/escape.js";

test("escapes the dangerous HTML characters", () => {
  assert.equal(escapeHtml("<script>"), "&lt;script&gt;");
  assert.equal(escapeHtml('a & b'), "a &amp; b");
  assert.equal(escapeHtml('"quoted"'), "&quot;quoted&quot;");
  assert.equal(escapeHtml("it's"), "it&#39;s");
  assert.equal(escapeHtml("`tick`"), "&#96;tick&#96;");
});

test("neutralizes a full XSS payload", () => {
  const payload = '<img src=x onerror="alert(1)">';
  const out = escapeHtml(payload);
  assert.ok(!out.includes("<"), "must not contain a raw <");
  assert.ok(!out.includes(">"), "must not contain a raw >");
  assert.ok(!out.includes('"'), "must not contain a raw double quote");
  assert.match(out, /&lt;img/);
});

test("escapes ampersand first (no double-escaping bug)", () => {
  // If & were escaped after <, we'd get &amp;lt; — verify correct ordering.
  assert.equal(escapeHtml("<&>"), "&lt;&amp;&gt;");
});

test("passes through safe text and unicode untouched", () => {
  assert.equal(escapeHtml("Hello, world 200 OK"), "Hello, world 200 OK");
  assert.equal(escapeHtml("café — résumé ✅ 日本語"), "café — résumé ✅ 日本語");
});

test("coerces non-string input safely", () => {
  assert.equal(escapeHtml(200), "200");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(true), "true");
  assert.equal(escapeHtml(0), "0");
});

test("is idempotent-safe when re-run over its own output does not lose data", () => {
  const once = escapeHtml("<a>");
  // Re-escaping should escape the ampersands it introduced (expected), proving
  // it never silently drops characters.
  const twice = escapeHtml(once);
  assert.equal(twice, "&amp;lt;a&amp;gt;");
});
