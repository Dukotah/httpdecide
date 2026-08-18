import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  isTerminalId,
  getNode,
  getTerminal,
  resolve,
  walk,
  currentQuestion,
  enumeratePaths,
  reachableQuestionIds,
  reachableTerminalIds,
  TERMINAL_PREFIX,
} from "../src/tree.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const tree = JSON.parse(
  readFileSync(join(__dirname, "..", "data", "tree.json"), "utf8"),
);

// ---- Structural integrity ----------------------------------------------------

test("tree has a root, nodes, and terminals", () => {
  assert.ok(typeof tree.root === "string" && tree.root.length > 0);
  assert.ok(tree.nodes && typeof tree.nodes === "object");
  assert.ok(tree.terminals && typeof tree.terminals === "object");
  assert.ok(getNode(tree, tree.root), "root must resolve to a question node");
});

test("every question node is well-formed", () => {
  for (const [id, node] of Object.entries(tree.nodes)) {
    assert.equal(node.type, "question", `node ${id} must be a question`);
    assert.ok(typeof node.prompt === "string" && node.prompt.length > 0, `node ${id} needs a prompt`);
    assert.ok(Array.isArray(node.answers) && node.answers.length >= 2, `node ${id} needs >= 2 answers`);
    assert.ok(node.answers.length <= 6, `node ${id} has too many answers`);
    for (const [i, a] of node.answers.entries()) {
      assert.ok(typeof a.label === "string" && a.label.length > 0, `node ${id} answer ${i} needs a label`);
      assert.ok(typeof a.next === "string" && a.next.length > 0, `node ${id} answer ${i} needs next`);
    }
  }
});

test("every answer's `next` points at a real node or terminal (no dangling refs)", () => {
  for (const [id, node] of Object.entries(tree.nodes)) {
    for (const a of node.answers) {
      const isNode = Object.prototype.hasOwnProperty.call(tree.nodes, a.next);
      const isTerm = isTerminalId(tree, a.next);
      assert.ok(isNode || isTerm, `node ${id} references missing target "${a.next}"`);
    }
  }
});

test("no orphan question nodes (every node is reachable from the root)", () => {
  const reachable = reachableQuestionIds(tree);
  for (const id of Object.keys(tree.nodes)) {
    assert.ok(reachable.has(id), `node "${id}" is an orphan (unreachable from root)`);
  }
  assert.equal(reachable.size, Object.keys(tree.nodes).length);
});

test("no orphan terminals (every terminal is reachable from the root)", () => {
  const reachable = reachableTerminalIds(tree);
  for (const id of Object.keys(tree.terminals)) {
    assert.ok(reachable.has(id), `terminal "${id}" is an orphan (unreachable)`);
  }
});

test("the tree is acyclic (enumeratePaths terminates and covers real leaves)", () => {
  const paths = enumeratePaths(tree);
  assert.ok(paths.length > 0);
  for (const { terminalId } of paths) {
    assert.ok(isTerminalId(tree, terminalId), `path ends at non-terminal ${terminalId}`);
  }
});

test("every path terminates at a valid terminal in <= 4 questions", () => {
  const paths = enumeratePaths(tree);
  for (const { path, terminalId } of paths) {
    assert.ok(path.length >= 2, `path to ${terminalId} is too shallow (${path.length})`);
    assert.ok(path.length <= 4, `path to ${terminalId} exceeds 4 questions (${path.length})`);
  }
});

// ---- Terminal completeness ---------------------------------------------------

test("every terminal has all required fields", () => {
  const required = ["code", "name", "reason", "whenNot", "confusion", "snippets"];
  for (const [id, t] of Object.entries(tree.terminals)) {
    for (const field of required) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(t, field),
        `terminal ${id} missing field "${field}"`,
      );
    }
    assert.ok(Number.isInteger(t.code), `terminal ${id} code must be an integer`);
    assert.ok(t.code >= 100 && t.code <= 599, `terminal ${id} code out of range`);
    assert.ok(
      typeof t.name === "string" && t.name.trim().length >= 2,
      `terminal ${id} field "name" too short`,
    );
    for (const textField of ["reason", "whenNot", "confusion"]) {
      assert.ok(
        typeof t[textField] === "string" && t[textField].trim().length > 20,
        `terminal ${id} field "${textField}" too short`,
      );
    }
  }
});

test("every terminal id matches the TERMINAL_PREFIX + its code", () => {
  for (const [id, t] of Object.entries(tree.terminals)) {
    assert.equal(id, TERMINAL_PREFIX + t.code, `terminal id ${id} should be ${TERMINAL_PREFIX}${t.code}`);
  }
});

test("every terminal ships Express, FastAPI, and Django snippets that reference the code", () => {
  for (const [id, t] of Object.entries(tree.terminals)) {
    for (const fw of ["express", "fastapi", "django"]) {
      const snip = t.snippets[fw];
      assert.ok(typeof snip === "string" && snip.length > 0, `terminal ${id} missing ${fw} snippet`);
    }
    // The status code should appear literally in at least one snippet (sanity).
    const all = Object.values(t.snippets).join("\n");
    assert.ok(
      all.includes(String(t.code)) || /HTTP_\d/.test(all),
      `terminal ${id} snippets should reference the code ${t.code}`,
    );
  }
});

test("terminal codes are unique", () => {
  const seen = new Set();
  for (const t of Object.values(tree.terminals)) {
    assert.ok(!seen.has(t.code), `duplicate terminal code ${t.code}`);
    seen.add(t.code);
  }
});

// ---- Confusion callouts the spec demands -------------------------------------

test("the required confusion callouts exist across terminals", () => {
  const byCode = {};
  for (const t of Object.values(tree.terminals)) byCode[t.code] = t;
  const demands = [
    [301, /302|307|308/],
    [401, /403/],
    [400, /422/],
    [429, /503/],
    [200, /202|204/],
    [404, /410/],
  ];
  for (const [code, re] of demands) {
    assert.ok(byCode[code], `expected a terminal for ${code}`);
    assert.match(byCode[code].confusion, re, `terminal ${code} confusion should mention the sibling code`);
  }
});

// ---- resolve / getNode / getTerminal -----------------------------------------

test("resolve classifies questions, terminals, and unknowns", () => {
  assert.equal(resolve(tree, tree.root).kind, "question");
  assert.equal(resolve(tree, "code_200").kind, "terminal");
  assert.equal(resolve(tree, "nope").kind, "unknown");
  assert.equal(getNode(tree, "code_200"), null, "terminals are not question nodes");
  assert.equal(getTerminal(tree, tree.root), null, "questions are not terminals");
  assert.equal(getNode(tree, ""), null);
  assert.equal(getTerminal(tree, undefined), null);
});

// ---- Walking -----------------------------------------------------------------

test("walk from the root with an empty path yields no terminal and no steps", () => {
  const r = walk(tree, []);
  assert.equal(r.steps.length, 0);
  assert.equal(r.terminal, null);
  assert.equal(r.invalidAt, -1);
});

test("walk follows valid choices to a terminal", () => {
  // start -> success (0) -> created a resource (1) => 201
  const r = walk(tree, [0, 1]);
  assert.equal(r.invalidAt, -1);
  assert.ok(r.terminal);
  assert.equal(r.terminal.code, 201);
  assert.equal(r.terminalId, "code_201");
});

test("walk reports an out-of-range choice via invalidAt", () => {
  const r = walk(tree, [99]);
  assert.equal(r.invalidAt, 0);
  assert.equal(r.terminal, null);
});

test("walk reports a negative or non-integer choice as invalid", () => {
  assert.equal(walk(tree, [-1]).invalidAt, 0);
  assert.equal(walk(tree, [1.5]).invalidAt, 0);
  assert.equal(walk(tree, [NaN]).invalidAt, 0);
});

test("walk stops at a terminal even if extra answers are supplied", () => {
  const r = walk(tree, [0, 1, 0, 0, 0]);
  assert.ok(r.terminal);
  assert.equal(r.terminal.code, 201);
  // Only the two real steps are recorded.
  assert.equal(r.steps.length, 2);
});

test("currentQuestion returns the next question or null at a terminal", () => {
  assert.equal(currentQuestion(tree, []).id, tree.root);
  const q = currentQuestion(tree, [0]);
  assert.ok(q && q.node.type === "question");
  assert.equal(currentQuestion(tree, [0, 1]), null); // reached 201
  assert.equal(currentQuestion(tree, [99]), null); // invalid path
});

// ---- Spot-check specific decisions the README/examples promise --------------

test("known decision paths land on the promised codes", () => {
  const cases = [
    { path: [2, 1, 0], code: 401, label: "unauthenticated" },
    { path: [2, 1, 1], code: 403, label: "authenticated-not-allowed" },
    { path: [2, 0, 0], code: 422, label: "validation failed" },
    { path: [2, 0, 1], code: 400, label: "malformed" },
    { path: [1, 0, 0], code: 308, label: "permanent, preserve method" },
    { path: [1, 0, 1], code: 301, label: "permanent GET move" },
    { path: [1, 1, 0], code: 303, label: "temporary, force GET" },
    { path: [1, 1, 1], code: 307, label: "temporary, preserve method" },
    { path: [0, 0], code: 200, label: "read/update body" },
    { path: [0, 1], code: 201, label: "created" },
    { path: [0, 2], code: 204, label: "no content" },
    { path: [4, 0], code: 202, label: "accepted async" },
    { path: [3, 0], code: 500, label: "server bug" },
    { path: [3, 1], code: 503, label: "overloaded" },
    { path: [3, 2, 1], code: 504, label: "gateway timeout" },
  ];
  for (const c of cases) {
    const r = walk(tree, c.path);
    assert.ok(r.terminal, `path ${c.path} (${c.label}) should reach a terminal`);
    assert.equal(r.terminal.code, c.code, `path ${c.path} (${c.label}) should be ${c.code}`);
  }
});

test("index.html example paths all resolve to terminals", () => {
  // These mirror the data-example attributes in index.html.
  const examplePaths = [
    [2, 1, 0],
    [2, 0, 0],
    [1, 0, 0],
    [0, 1],
  ];
  for (const p of examplePaths) {
    const r = walk(tree, p);
    assert.ok(r.terminal, `example path ${p} must resolve to a terminal`);
  }
});
