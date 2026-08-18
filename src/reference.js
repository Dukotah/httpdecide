// Pure helpers for the full status-code reference table. No DOM.

/**
 * Class label for a numeric status code.
 * @param {number} code
 */
export function codeClass(code) {
  if (code >= 100 && code < 200) return "1xx";
  if (code >= 200 && code < 300) return "2xx";
  if (code >= 300 && code < 400) return "3xx";
  if (code >= 400 && code < 500) return "4xx";
  if (code >= 500 && code < 600) return "5xx";
  return "unknown";
}

/**
 * Human label for a class.
 */
export function classLabel(cls) {
  switch (cls) {
    case "1xx": return "Informational";
    case "2xx": return "Success";
    case "3xx": return "Redirection";
    case "4xx": return "Client Error";
    case "5xx": return "Server Error";
    default: return "Unknown";
  }
}

/**
 * Case-insensitive search over the reference codes. Matches on the numeric
 * code (prefix), the name, and the "whenYouWant" text. Returns matches in the
 * original registry order.
 *
 * @param {Array} codes
 * @param {string} query
 */
export function searchCodes(codes, query) {
  if (!Array.isArray(codes)) return [];
  const q = String(query ?? "").trim().toLowerCase();
  if (q === "") return codes.slice();
  return codes.filter((c) => {
    if (String(c.code).startsWith(q)) return true;
    const hay = (c.name + " " + (c.whenYouWant || "") + " " + c.category).toLowerCase();
    return hay.includes(q);
  });
}

/**
 * Group codes by their category (1xx..5xx), preserving order.
 * @param {Array} codes
 * @returns {Array<{ cls: string, label: string, items: Array }>}
 */
export function groupByClass(codes) {
  const order = ["1xx", "2xx", "3xx", "4xx", "5xx"];
  const buckets = new Map(order.map((c) => [c, []]));
  for (const c of codes) {
    const cls = c.category || codeClass(c.code);
    if (!buckets.has(cls)) buckets.set(cls, []);
    buckets.get(cls).push(c);
  }
  const out = [];
  for (const cls of order) {
    const items = buckets.get(cls) || [];
    if (items.length) out.push({ cls, label: classLabel(cls), items });
  }
  return out;
}
