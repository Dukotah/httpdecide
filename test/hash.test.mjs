import { test } from "node:test";
import assert from "node:assert/strict";
import { encodePath, decodePath } from "../src/tree.js";

test("encode/decode round-trips a normal path", () => {
  const paths = [[], [0], [2, 1, 0], [0, 1], [4, 0], [3, 2, 1], [10, 0, 5]];
  for (const p of paths) {
    const encoded = encodePath(p);
    const decoded = decodePath(encoded);
    assert.deepEqual(decoded, p, `round-trip failed for ${JSON.stringify(p)}`);
  }
});

test("empty path encodes to an empty string and decodes back", () => {
  assert.equal(encodePath([]), "");
  assert.deepEqual(decodePath(""), []);
  assert.deepEqual(decodePath("#"), []);
  assert.deepEqual(decodePath("   "), []);
});

test("encodePath produces the documented p=... format", () => {
  assert.equal(encodePath([2, 1, 0]), "p=2-1-0");
  assert.equal(encodePath([0]), "p=0");
});

test("decodePath tolerates a leading # and whitespace", () => {
  assert.deepEqual(decodePath("#p=2-1-0"), [2, 1, 0]);
  assert.deepEqual(decodePath("  #p=0-1  "), [0, 1]);
  assert.deepEqual(decodePath("#p=0-1"), decodePath("p=0-1"));
});

test("decodePath accepts a bare index list without the p= prefix", () => {
  assert.deepEqual(decodePath("2-1-0"), [2, 1, 0]);
  assert.deepEqual(decodePath("#0"), [0]);
});

test("decodePath ignores unrelated query params but reads p", () => {
  assert.deepEqual(decodePath("#foo=bar&p=1-2&baz=3"), [1, 2]);
  assert.deepEqual(decodePath("#foo=bar"), []);
});

test("decodePath rejects malformed input by returning []", () => {
  const bad = [
    "#p=1-",
    "#p=-1",
    "#p=1--2",
    "#p=a-b",
    "#p=1.5-2",
    "#p=1 2",
    "#p=99999999999999999999", // beyond safe integer
    "#p=0x1f",
    "#p=",
    "#p=1-2-", // trailing separator
  ];
  for (const b of bad) {
    assert.deepEqual(decodePath(b), [], `expected [] for ${JSON.stringify(b)}`);
  }
});

test("decodePath handles hostile / unicode / non-string input", () => {
  assert.deepEqual(decodePath(null), []);
  assert.deepEqual(decodePath(undefined), []);
  assert.deepEqual(decodePath(12345), []);
  assert.deepEqual(decodePath({}), []);
  assert.deepEqual(decodePath("#p=<script>"), []);
  assert.deepEqual(decodePath("#p=１-２"), []); // full-width digits are not ASCII
  assert.deepEqual(decodePath("#p=1;DROP TABLE"), []);
});

test("encodePath rejects invalid arrays", () => {
  assert.throws(() => encodePath([-1]), TypeError);
  assert.throws(() => encodePath([1.5]), TypeError);
  assert.throws(() => encodePath(["a"]), TypeError);
});

test("encodePath treats non-array input as empty", () => {
  assert.equal(encodePath(null), "");
  assert.equal(encodePath(undefined), "");
});

test("decoded then re-encoded is stable (idempotent normalization)", () => {
  const inputs = ["#p=2-1-0", "2-1-0", "#p=0", ""];
  for (const input of inputs) {
    const once = decodePath(input);
    const twice = decodePath(encodePath(once));
    assert.deepEqual(once, twice);
  }
});
