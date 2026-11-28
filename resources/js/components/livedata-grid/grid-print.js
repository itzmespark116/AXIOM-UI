/**
 * grid-print.js
 * Creates the grid container and reconciles the DOM with a list of cards.
 * Reconciliation touches only cards that were added, removed or changed, so moving or
 * resizing one card never rebuilds the others (and live data on them is undisturbed).
 */
// ===== IMPORT PATHS =====
import { printCard, applyPlacement, getCardSignature } from './card-print.js';
// ========================

// ===== CONFIG (edit here) =====
const CLASS_GRID = 'livedata-grid';
const CLASS_PREVIEW = 'livedata-drop-preview';
const CSS_VAR_COLUMNS = '--ld-columns';
const CSS_VAR_ROWS = '--ld-rows';
// ==============================

export function createGridElement(container, { columns, rows }) {
  const gridEl = document.createElement('section');
  gridEl.className = CLASS_GRID;
  gridEl.setAttribute('aria-label', 'Live data cards');
  setGridDimensions(gridEl, columns, rows);
  container.appendChild(gridEl);
  return gridEl;
}

export function setGridDimensions(gridEl, columns, rows) {
  gridEl.style.setProperty(CSS_VAR_COLUMNS, String(columns));
  gridEl.style.setProperty(CSS_VAR_ROWS, String(rows));
}

/** One reusable element, positioned with grid-column/grid-row while dragging or resizing. */
export function createPreviewElement(gridEl) {
  const el = document.createElement('div');
  el.className = CLASS_PREVIEW;
  el.hidden = true;
  el.setAttribute('aria-hidden', 'true');
  gridEl.appendChild(el);
  return el;
}

/**
 * records: Map(id -> card record) owned by the caller; updated in place.
 * Returns { added: [ids], removed: [ids], rerendered: [ids] }.
 */
export function syncCards(gridEl, cards, records) {
  const added = [], removed = [], rerendered = [];
  const wanted = new Set(cards.map((c) => c.id));

  for (const [id, rec] of records) {
    if (!wanted.has(id)) { rec.dispose(); rec.element.remove(); records.delete(id); removed.push(id); }
  }

  const fragment = document.createDocumentFragment();
  for (const card of cards) {
    let rec = records.get(card.id);
    if (rec && rec.signature !== getCardSignature(card)) {
      rec.dispose(); rec.element.remove(); records.delete(card.id); rec = undefined;
      rerendered.push(card.id);
    }
    if (!rec) {
      rec = printCard(card);
      records.set(card.id, rec);
      fragment.appendChild(rec.element);
      if (!rerendered.includes(card.id)) added.push(card.id);
    } else {
      applyPlacement(rec.element, card);
    }
  }
  gridEl.appendChild(fragment);
  return { added, removed, rerendered };
}
