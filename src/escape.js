// Pure HTML-escaping helper shared by the app and tested directly.
// Prevents any user- or data-derived string from injecting markup.

const MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
  "`": "&#96;",
};

/**
 * Escape a string for safe insertion into HTML text/attribute context.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"'`]/g, (ch) => MAP[ch]);
}
