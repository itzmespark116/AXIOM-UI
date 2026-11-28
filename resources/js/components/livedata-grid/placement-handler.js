/**
 * placement-handler.js
 * Finds valid positions: first-free-slot search for new cards and
 * normalisation of loaded layouts. Pure logic, no DOM.
 */
// ===== IMPORT PATHS (static imports must be literals, so they are grouped here) =====
import { rectsOverlap, isWithinColumns, getBottomRow, isPositiveInt } from './grid-utils.js';
// =====================================================================================

/** First free {x, y} in row-major order from the top-left, or null if the size is impossible. */
export function findFirstAvailable(cards, width, height, columns) {
  if (!isPositiveInt(width) || !isPositiveInt(height) || !isPositiveInt(columns) || width > columns) return null;
  const lastRow = getBottomRow(cards) + 1; // a row below every card is always free, so the grid extends vertically
  for (let y = 1; y <= lastRow; y++) {
    for (let x = 1; x + width - 1 <= columns; x++) {
      const rect = { x, y, width, height };
      if (!cards.some((c) => rectsOverlap(rect, c))) return { x, y };
    }
  }
  return null;
}

/** Returns the card with x/y filled in at the first free slot, or null. */
export function placeNewCard(cards, definition, columns) {
  const pos = findFirstAvailable(cards, definition.width, definition.height, columns);
  return pos ? { ...definition, x: pos.x, y: pos.y } : null;
}

/**
 * Makes a loaded set of (already validated) cards safe to render.
 * Cards that fit where saved are kept; ones that overlap or stick out are moved to the
 * first free slot in memory (the saved file is not touched until the user commits a change).
 */
export function resolveInitialPlacement(cards, columns) {
  const accepted = [], relocated = [], rejected = [];
  for (const card of cards) {
    const fits = isWithinColumns(card, columns) && !accepted.some((c) => rectsOverlap(card, c));
    if (fits) { accepted.push(card); continue; }
    const placed = placeNewCard(accepted, card, columns);
    if (placed) { accepted.push(placed); relocated.push(card.id); }
    else rejected.push(card.id);
  }
  return { cards: accepted, relocated, rejected };
}
