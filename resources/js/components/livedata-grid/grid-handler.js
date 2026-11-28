/**
 * grid-handler.js
 * Coordinates the grid: owns the current layout, renders it, wires drag/resize/remove,
 * and reports committed changes. It knows nothing about OBD data.
 */
// ===== IMPORT PATHS (all siblings in this folder) =====
import { computeRowCount } from './grid-utils.js';
import { createGridElement, createPreviewElement, setGridDimensions, syncCards } from './grid-print.js';
import { getRegisteredTypes } from './card-print.js';
import { resolveInitialPlacement } from './placement-handler.js';
import { attachDragHandler } from './drag-handler.js';
import { attachResizeHandler } from './resize-handler.js';
import { createCardManager } from './card-management-handler.js';
// ========================

const CARD_SELECTOR = '.livedata-card';
const REMOVE_SELECTOR = '[data-action="remove"]';

/**
 * container: element that receives the grid.      gridSize: {columns, rows} (already validated).
 * cards: validated cards.                         onCommit(cards, reason): called after every committed change.
 * onSync({added, removed, rerendered}, cards): called after each render; use it to (un)subscribe card data.
 */
export function createGridHandler({ container, gridSize, cards, onCommit, onSync }) {
  const { columns, rows } = gridSize;
  const gridEl = createGridElement(container, gridSize);
  const previewEl = createPreviewElement(gridEl);
  const records = new Map();

  const placement = resolveInitialPlacement(cards, columns);
  if (placement.relocated.length) console.warn('[livedata] Moved overlapping/out-of-bounds saved cards to free slots:', placement.relocated);
  if (placement.rejected.length) console.warn('[livedata] Could not place cards:', placement.rejected);
  let current = placement.cards;

  function render() {
    setGridDimensions(gridEl, columns, computeRowCount(current, rows));
    const changes = syncCards(gridEl, current, records);
    onSync?.(changes, current);
  }

  function commit(next, reason) {
    current = next;
    render();
    onCommit?.(current, reason);
  }

  const getCards = () => current;
  const getColumns = () => columns;
  const manager = createCardManager({ getCards, getColumns, getKnownTypes: getRegisteredTypes, commit });

  const detachDrag = attachDragHandler({
    gridEl, getCards, getColumns, getPreviewEl: () => previewEl,
    onCommit: (next) => commit(next, 'move'),
    onReject: (reason) => console.warn('[livedata] Move rejected:', reason),
  });
  const detachResize = attachResizeHandler({
    gridEl, getCards, getColumns, getPreviewEl: () => previewEl,
    onCommit: (next) => commit(next, 'resize'),
    onReject: (reason) => console.warn('[livedata] Resize rejected:', reason),
  });

  const onClick = (e) => {
    const btn = e.target.closest(REMOVE_SELECTOR);
    const cardEl = btn && btn.closest(CARD_SELECTOR);
    if (cardEl) manager.removeCard(cardEl.dataset.cardId);
  };
  gridEl.addEventListener('click', onClick);

  render();

  return {
    gridEl,
    getCards,
    getRecord: (id) => records.get(id) || null,
    forEachRecord: (fn) => records.forEach(fn),
    ...manager,
    destroy() {
      detachDrag(); detachResize();
      gridEl.removeEventListener('click', onClick);
      records.forEach((r) => r.dispose?.());
      records.clear();
      gridEl.remove();
    },
  };
}
