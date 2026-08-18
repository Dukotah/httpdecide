// Pure decision-tree engine for HTTPDecide. No DOM, no I/O.
// The data (tree.json) is injected so tests can run offline and the browser
// can fetch it once at startup.

/**
 * @typedef {Object} Answer
 * @property {string} label
 * @property {string} [hint]
 * @property {string} next  - id of the next node (a question id or a terminal key)
 */

/**
 * A node is either a question (has `answers`) or a terminal (looked up in `terminals`).
 */

/** Prefix used to distinguish terminal ids from question ids in the tree. */
export const TERMINAL_PREFIX = "code_";

/**
 * Is this id a terminal (leaf) rather than a question node?
 * @param {object} tree
 * @param {string} id
 */
export function isTerminalId(tree, id) {
  return Object.prototype.hasOwnProperty.call(tree.terminals, id);
}

/**
 * Look up a question node by id.
 * @returns {object|null}
 */
export function getNode(tree, id) {
  if (!id) return null;
  return Object.prototype.hasOwnProperty.call(tree.nodes, id) ? tree.nodes[id] : null;
}

/**
 * Look up a terminal by id.
 * @returns {object|null}
 */
export function getTerminal(tree, id) {
  if (!id) return null;
  return isTerminalId(tree, id) ? tree.terminals[id] : null;
}

/**
 * Resolve a target id: returns { kind: 'question'|'terminal'|'unknown', id, node }.
 */
export function resolve(tree, id) {
  if (isTerminalId(tree, id)) {
    return { kind: "terminal", id, node: tree.terminals[id] };
  }
  const q = getNode(tree, id);
  if (q) return { kind: "question", id, node: q };
  return { kind: "unknown", id, node: null };
}

/**
 * Given a path of answer indices from the root, walk the tree.
 * Returns { steps, terminal, invalidAt }.
 *   steps: array of { nodeId, node, choiceIndex, chosen } for each question answered
 *   terminal: the terminal node reached, or null if the path is incomplete
 *   invalidAt: index into the path where an out-of-range choice was found, or -1
 * The walk stops early on an invalid choice or when a terminal is reached.
 *
 * @param {object} tree
 * @param {number[]} path - array of answer indices
 */
export function walk(tree, path) {
  const steps = [];
  let currentId = tree.root;
  let invalidAt = -1;

  for (let i = 0; i < path.length; i++) {
    if (isTerminalId(tree, currentId)) {
      // Path is longer than the tree depth; extra answers are ignored.
      break;
    }
    const node = getNode(tree, currentId);
    if (!node || node.type !== "question" || !Array.isArray(node.answers)) {
      invalidAt = i;
      break;
    }
    const choiceIndex = path[i];
    if (
      !Number.isInteger(choiceIndex) ||
      choiceIndex < 0 ||
      choiceIndex >= node.answers.length
    ) {
      invalidAt = i;
      break;
    }
    const chosen = node.answers[choiceIndex];
    steps.push({ nodeId: currentId, node, choiceIndex, chosen });
    currentId = chosen.next;
  }

  const terminal = isTerminalId(tree, currentId) ? getTerminal(tree, currentId) : null;
  const terminalId = isTerminalId(tree, currentId) ? currentId : null;

  return { steps, terminal, terminalId, currentId, invalidAt };
}

/**
 * The current question to show given a path, or null if we have reached a
 * terminal or the path is invalid.
 */
export function currentQuestion(tree, path) {
  const { steps, invalidAt } = walk(tree, path);
  if (invalidAt !== -1) return null;
  let currentId = tree.root;
  for (const s of steps) currentId = s.chosen.next;
  if (isTerminalId(tree, currentId)) return null;
  return { id: currentId, node: getNode(tree, currentId) };
}

// ---- Hash encoding (deep-linkable decision paths) ----------------------------

/**
 * Encode a path (array of small non-negative integers) into a compact hash
 * string. Format: "p=" followed by the indices joined with "-".
 * An empty path encodes to "".
 *
 * We deliberately keep this human-readable so URLs are legible and diffable,
 * and so a round-trip is exact.
 *
 * @param {number[]} path
 * @returns {string} e.g. "p=0-1-2"
 */
export function encodePath(path) {
  if (!Array.isArray(path) || path.length === 0) return "";
  for (const n of path) {
    if (!Number.isInteger(n) || n < 0) {
      throw new TypeError("encodePath expects an array of non-negative integers");
    }
  }
  return "p=" + path.join("-");
}

/**
 * Decode a hash string back into a path array. Tolerant of a leading '#',
 * surrounding whitespace, and empty input. Returns [] for anything it cannot
 * parse into a clean list of non-negative integers.
 *
 * @param {string} hash
 * @returns {number[]}
 */
export function decodePath(hash) {
  if (typeof hash !== "string") return [];
  let s = hash.trim();
  if (s.startsWith("#")) s = s.slice(1).trim();
  if (s === "") return [];
  // Accept both "p=0-1" and a bare "0-1"; ignore other query-ish params.
  let body = s;
  if (s.includes("=")) {
    const params = s.split("&");
    body = "";
    for (const p of params) {
      const [k, v] = p.split("=");
      if (k === "p") {
        body = v ?? "";
        break;
      }
    }
    if (body === "") return [];
  }
  const parts = body.split("-");
  const out = [];
  for (const part of parts) {
    if (part === "") return [];
    if (!/^\d+$/.test(part)) return [];
    const n = Number(part);
    if (!Number.isSafeInteger(n) || n < 0) return [];
    out.push(n);
  }
  return out;
}

// ---- Validation (used by tests and by the app at load time) ------------------

/**
 * Enumerate every root-to-terminal path through the tree.
 * Returns an array of { path, terminalId }.
 * Throws if a cycle or a dangling reference is detected (defensive; the test
 * suite asserts a clean, acyclic tree).
 *
 * @param {object} tree
 */
export function enumeratePaths(tree) {
  const results = [];
  const visitingLimit = 1000; // safety net against accidental cycles

  function recurse(nodeId, path, seen) {
    if (path.length > visitingLimit) {
      throw new Error("Decision tree appears to contain a cycle at " + nodeId);
    }
    if (isTerminalId(tree, nodeId)) {
      results.push({ path: path.slice(), terminalId: nodeId });
      return;
    }
    if (seen.has(nodeId)) {
      throw new Error("Cycle detected at question node " + nodeId);
    }
    const node = getNode(tree, nodeId);
    if (!node) {
      throw new Error("Dangling reference to node " + nodeId);
    }
    const nextSeen = new Set(seen);
    nextSeen.add(nodeId);
    node.answers.forEach((ans, idx) => {
      recurse(ans.next, path.concat(idx), nextSeen);
    });
  }

  recurse(tree.root, [], new Set());
  return results;
}

/**
 * Return the set of question-node ids that are reachable from the root.
 */
export function reachableQuestionIds(tree) {
  const reachable = new Set();
  function recurse(nodeId, seen) {
    if (isTerminalId(tree, nodeId)) return;
    if (seen.has(nodeId)) return;
    seen.add(nodeId);
    reachable.add(nodeId);
    const node = getNode(tree, nodeId);
    if (!node) throw new Error("Dangling reference to node " + nodeId);
    for (const ans of node.answers) recurse(ans.next, seen);
  }
  recurse(tree.root, new Set());
  return reachable;
}

/**
 * Return the set of terminal ids reachable from the root.
 */
export function reachableTerminalIds(tree) {
  const set = new Set();
  for (const { terminalId } of enumeratePaths(tree)) set.add(terminalId);
  return set;
}
