import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  codeClass,
  classLabel,
  searchCodes,
  groupByClass,
} from "../src/reference.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ref = JSON.parse(
  readFileSync(join(__dirname, "..", "data", "reference.json"), "utf8"),
);
const codes = ref.codes;

// ---- Dataset integrity -------------------------------------------------------

test("reference has a non-trivial number of codes", () => {
  assert.ok(codes.length >= 55, `expected 55+ codes, got ${codes.length}`);
});

test("every reference entry is well-formed", () => {
  for (const c of codes) {
    assert.ok(Number.isInteger(c.code), `bad code ${JSON.stringify(c)}`);
    assert.ok(c.code >= 100 && c.code <= 599, `code ${c.code} out of range`);
    assert.ok(typeof c.name === "string" && c.name.length > 0, `code ${c.code} missing name`);
    assert.ok(
      typeof c.whenYouWant === "string" && c.whenYouWant.length > 15,
      `code ${c.code} needs a real "whenYouWant"`,
    );
    assert.equal(c.category, codeClass(c.code), `code ${c.code} category mismatch`);
  }
});

test("reference codes are unique and sorted ascending", () => {
  const seen = new Set();
  let prev = 0;
  for (const c of codes) {
    assert.ok(!seen.has(c.code), `duplicate reference code ${c.code}`);
    seen.add(c.code);
    assert.ok(c.code >= prev, `codes should be ascending near ${c.code}`);
    prev = c.code;
  }
});

test("the common IANA codes are all present (spot-check list)", () => {
  const mustHave = [
    100, 101,
    200, 201, 202, 204, 206,
    301, 302, 303, 304, 307, 308,
    400, 401, 403, 404, 405, 406, 409, 410, 412, 413, 415, 422, 429, 451,
    500, 501, 502, 503, 504,
  ];
  const present = new Set(codes.map((c) => c.code));
  for (const code of mustHave) {
    assert.ok(present.has(code), `reference table missing common code ${code}`);
  }
});

test("each status class is represented", () => {
  const classes = new Set(codes.map((c) => c.category));
  for (const cls of ["1xx", "2xx", "3xx", "4xx", "5xx"]) {
    assert.ok(classes.has(cls), `no codes in class ${cls}`);
  }
});

// ---- codeClass / classLabel --------------------------------------------------

test("codeClass buckets correctly", () => {
  assert.equal(codeClass(100), "1xx");
  assert.equal(codeClass(204), "2xx");
  assert.equal(codeClass(301), "3xx");
  assert.equal(codeClass(404), "4xx");
  assert.equal(codeClass(500), "5xx");
  assert.equal(codeClass(600), "unknown");
  assert.equal(codeClass(99), "unknown");
});

test("classLabel names each class", () => {
  assert.equal(classLabel("2xx"), "Success");
  assert.equal(classLabel("4xx"), "Client Error");
  assert.equal(classLabel("5xx"), "Server Error");
  assert.equal(classLabel("zzz"), "Unknown");
});

// ---- searchCodes -------------------------------------------------------------

test("empty query returns all codes (a copy, not the original)", () => {
  const r = searchCodes(codes, "");
  assert.equal(r.length, codes.length);
  assert.notEqual(r, codes);
  assert.equal(searchCodes(codes, "   ").length, codes.length);
});

test("numeric prefix search matches by code", () => {
  const r = searchCodes(codes, "40");
  assert.ok(r.every((c) => String(c.code).startsWith("40")));
  assert.ok(r.some((c) => c.code === 404));
  assert.equal(searchCodes(codes, "404").length, 1);
});

test("word search matches name and description case-insensitively", () => {
  const notFound = searchCodes(codes, "not found");
  assert.ok(notFound.some((c) => c.code === 404));

  const rate = searchCodes(codes, "RATE");
  assert.ok(rate.some((c) => c.code === 429));

  const redirect = searchCodes(codes, "redirect");
  const redirectCodes = redirect.map((c) => c.code);
  assert.ok(redirectCodes.includes(307));
  assert.ok(redirectCodes.includes(308));
});

test("search returns [] for no matches and handles hostile input", () => {
  assert.deepEqual(searchCodes(codes, "zzznope"), []);
  assert.equal(searchCodes(codes, "<script>alert(1)</script>").length, 0);
  assert.equal(searchCodes(null, "x").length, 0);
  // Non-string query is coerced safely.
  assert.equal(searchCodes(codes, undefined).length, codes.length);
});

// ---- groupByClass ------------------------------------------------------------

test("groupByClass returns ordered non-empty groups", () => {
  const groups = groupByClass(codes);
  const order = groups.map((g) => g.cls);
  assert.deepEqual(order, ["1xx", "2xx", "3xx", "4xx", "5xx"]);
  for (const g of groups) {
    assert.ok(g.items.length > 0);
    assert.ok(typeof g.label === "string" && g.label.length > 0);
  }
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  assert.equal(total, codes.length);
});

test("groupByClass on a filtered subset drops empty classes", () => {
  const only4xx = searchCodes(codes, "40");
  const groups = groupByClass(only4xx);
  assert.ok(groups.every((g) => g.cls === "4xx"));
});
