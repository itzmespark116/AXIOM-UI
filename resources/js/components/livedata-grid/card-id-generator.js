/**
 * card-id-generator.js
 * Unique card IDs ("widget-001", ...). Never derived from PIDs.
 */

// ===== CONFIG (edit here) ===================================================
const ID_PREFIX = 'widget-';
const ID_PAD = 3;
// ============================================================================

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ID_RE = new RegExp(`^${escapeRe(ID_PREFIX)}(\\d+)$`);
const format = (n) => `${ID_PREFIX}${String(n).padStart(ID_PAD, '0')}`;

/** existingIds: Iterable of ids currently in use. Returns an id guaranteed not to be in it. */
export function generateCardId(existingIds = []) {
  const used = existingIds instanceof Set ? existingIds : new Set(existingIds);
  let n = 1;
  for (const id of used) {
    const m = ID_RE.exec(id);
    if (m) n = Math.max(n, Number(m[1]) + 1);
  }
  while (used.has(format(n))) n++;
  return format(n);
}
