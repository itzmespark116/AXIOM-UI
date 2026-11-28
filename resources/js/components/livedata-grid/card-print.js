/**
 * card-print.js
 * Central card renderer. Builds the outer card (header, controls, content slot, resize handle),
 * applies identity + CSS Grid placement, and delegates the inside of the card to the content
 * printer registered for the card's type. It contains no type-specific rendering.
 *
 * Content printer contract (register with registerContentPrinter):
 *   printer(card, { contentEl, setTitle }) -> { update?(card), dispose?() } | void
 *   - draw into contentEl with safe DOM APIs; call setTitle(text) to set the header title
 *   - the returned object is kept on the card record so live data can call record.update(...)
 */
// ===== IMPORT PATHS =====
import { placementToGridStyle } from './grid-utils.js';
import { createCardControls, createResizeHandle } from './card-controls-print.js';
// ========================

// ===== CONFIG (edit here) =====
const CLASS_CARD = 'livedata-card';
const CLASS_HEADER = 'livedata-card__header';
const CLASS_TITLE = 'livedata-card__title';
const CLASS_CONTENT = 'livedata-card__content';
const CLASS_ERROR = 'livedata-card__error';
// ==============================

const contentPrinters = new Map();

export function registerContentPrinter(type, printer) {
  if (typeof type !== 'string' || typeof printer !== 'function') throw new TypeError('registerContentPrinter(type: string, printer: function)');
  contentPrinters.set(type, printer);
}
export const getRegisteredTypes = () => new Set(contentPrinters.keys());

/** Changes when a card must be re-rendered (anything but position/size). */
export const getCardSignature = (card) => JSON.stringify([card.type, card.pid ?? null, card.content ?? null]);

export function applyPlacement(element, card) {
  const style = placementToGridStyle(card);
  element.style.gridColumn = style.gridColumn;
  element.style.gridRow = style.gridRow;
}

function showError(contentEl, message) {
  contentEl.textContent = '';
  const p = document.createElement('p');
  p.className = CLASS_ERROR;
  p.textContent = message;
  contentEl.appendChild(p);
}

/** Returns a card record: { id, type, element, signature, update, dispose }. Never throws. */
export function printCard(card) {
  const element = document.createElement('article');
  element.className = CLASS_CARD;
  element.dataset.cardId = card.id;
  element.dataset.cardType = card.type;

  const header = document.createElement('header');
  header.className = CLASS_HEADER;
  const titleEl = document.createElement('h3');
  titleEl.className = CLASS_TITLE;
  header.append(titleEl, createCardControls(card));

  const contentEl = document.createElement('div');
  contentEl.className = CLASS_CONTENT;

  element.append(header, contentEl, createResizeHandle());
  applyPlacement(element, card);

  const setTitle = (text) => { titleEl.textContent = String(text ?? ''); };
  setTitle(card.type);

  let handle = null;
  const printer = contentPrinters.get(card.type);
  if (!printer) {
    console.error(`[livedata] No content printer registered for card type "${card.type}" (card ${card.id}).`);
    showError(contentEl, 'Unsupported card type');
  } else {
    try {
      handle = printer(card, { contentEl, setTitle }) || null;
    } catch (err) {
      console.error(`[livedata] Card ${card.id} failed to render.`, err);
      showError(contentEl, 'This card could not be displayed');
    }
  }

  return {
    id: card.id,
    type: card.type,
    element,
    signature: getCardSignature(card),
    update: (...args) => handle?.update?.(...args),
    dispose: () => { try { handle?.dispose?.(); } catch (err) { console.error('[livedata] dispose failed', err); } },
  };
}
