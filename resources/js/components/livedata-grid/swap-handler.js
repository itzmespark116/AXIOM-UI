/**
 * swap-handler.js
 * Committed position changes: swap two cards, or move one into free space.
 * Always works on a temporary copy and returns the original layout on failure,
 * so a rejected change can never leave the layout half-modified.
 * Result shape: { ok, cards, reason?, changed? }
 */
// ===== IMPORT PATHS =====
import { validateLayout } from './grid-utils.js';
import { getCard, cloneLayout } from './card-utils.js';
// ========================

const reject = (cards, reason) => ({ ok: false, cards, reason });

/** Exchange x/y of two cards; each keeps its own width/height. */
export function trySwap(cards, idA, idB, columns) {
  if (idA === idB) return reject(cards, 'cannot swap a card with itself');
  if (!getCard(cards, idA) || !getCard(cards, idB)) return reject(cards, 'card not found');
  const next = cloneLayout(cards);
  const a = getCard(next, idA), b = getCard(next, idB);
  [a.x, b.x] = [b.x, a.x];
  [a.y, b.y] = [b.y, a.y];
  const check = validateLayout(next, columns);
  return check.valid ? { ok: true, cards: next, changed: true } : reject(cards, check.reason);
}

/** Move one card's top-left to (x, y) if the result is valid. */
export function tryMove(cards, id, x, y, columns) {
  const card = getCard(cards, id);
  if (!card) return reject(cards, 'card not found');
  if (card.x === x && card.y === y) return { ok: true, cards, changed: false };
  const next = cloneLayout(cards);
  const moved = getCard(next, id);
  moved.x = x; moved.y = y;
  const check = validateLayout(next, columns);
  return check.valid ? { ok: true, cards: next, changed: true } : reject(cards, check.reason);
}
