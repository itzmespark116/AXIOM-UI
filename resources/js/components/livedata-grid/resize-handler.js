/**
 * resize-handler.js
 * Pure resize rules (clampResize / tryResize) plus the pointer interaction that drives them.
 * The card element is not touched while dragging: a single preview element shows the target size,
 * and the layout is only committed on pointerup if it is valid.
 */
// ===== IMPORT PATHS =====
import { getGridMetrics, pointToCell, placementToGridStyle, validateLayout, clamp, MOBILE_MEDIA_QUERY, isPositiveInt } from './grid-utils.js';
import { getCard, getSizeLimits, cloneLayout } from './card-utils.js';
// ========================

// ===== CONFIG (edit here) =====
const CARD_SELECTOR = '.livedata-card';
const HANDLE_SELECTOR = '[data-resize-handle]';
const CLASS_RESIZING = 'is-resizing';
const CLASS_GESTURE_ACTIVE = 'is-gesture-active';
const CLASS_INVALID = 'is-invalid';
const CANCEL_KEY = 'Escape';
// ==============================

/** Clamp a requested size to the card's min/max and to the right edge of the grid. */
export function clampResize(card, width, height, columns) {
  const l = getSizeLimits(card.type, columns);
  return {
    width: clamp(width, l.minWidth, Math.min(l.maxWidth, columns - card.x + 1)),
    height: clamp(height, l.minHeight, l.maxHeight),
  };
}

/** Result shape: { ok, cards, reason?, changed? } (same as swap-handler). */
export function tryResize(cards, id, width, height, columns) {
  const card = getCard(cards, id);
  if (!card) return { ok: false, cards, reason: 'card not found' };
  if (!isPositiveInt(width) || !isPositiveInt(height)) return { ok: false, cards, reason: 'invalid size' };
  const l = getSizeLimits(card.type, columns);
  if (width < l.minWidth || width > l.maxWidth || height < l.minHeight || height > l.maxHeight) {
    return { ok: false, cards, reason: 'size outside limits' };
  }
  if (width === card.width && height === card.height) return { ok: true, cards, changed: false };
  const next = cloneLayout(cards);
  const target = getCard(next, id);
  target.width = width; target.height = height;
  const check = validateLayout(next, columns);
  return check.valid ? { ok: true, cards: next, changed: true } : { ok: false, cards, reason: check.reason };
}

export function attachResizeHandler({ gridEl, getCards, getColumns, getPreviewEl, onCommit, onReject }) {
  let s = null;
  const isMobile = () => window.matchMedia(MOBILE_MEDIA_QUERY).matches;

  function onPointerDown(e) {
    if (s || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0) || isMobile()) return;
    const handle = e.target.closest(HANDLE_SELECTOR);
    if (!handle) return;
    const cardEl = handle.closest(CARD_SELECTOR);
    const card = cardEl && getCard(getCards(), cardEl.dataset.cardId);
    if (!card) return;
    e.preventDefault();
    s = { pointerId: e.pointerId, handle, cardEl, card, lastX: e.clientX, lastY: e.clientY, frame: 0, key: '', eval: null };
    try { handle.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    cardEl.classList.add(CLASS_RESIZING);
    gridEl.classList.add(CLASS_GESTURE_ACTIVE);
  }

  function evaluate() {
    const columns = getColumns();
    const cell = pointToCell(getGridMetrics(gridEl, columns), s.lastX, s.lastY);
    const { width, height } = clampResize(s.card, cell.x - s.card.x + 1, cell.y - s.card.y + 1, columns);
    s.eval = { width, height, result: tryResize(getCards(), s.card.id, width, height, columns) };
  }

  function paint() {
    const { width, height, result } = s.eval;
    const key = `${width}x${height}:${result.ok}`;
    if (key === s.key) return;
    s.key = key;
    const preview = getPreviewEl();
    const style = placementToGridStyle({ ...s.card, width, height });
    preview.style.gridColumn = style.gridColumn;
    preview.style.gridRow = style.gridRow;
    preview.classList.toggle(CLASS_INVALID, !result.ok);
    preview.hidden = false;
  }

  function onPointerMove(e) {
    if (!s || e.pointerId !== s.pointerId) return;
    s.lastX = e.clientX; s.lastY = e.clientY;
    if (!s.frame) s.frame = requestAnimationFrame(() => { if (!s) return; s.frame = 0; evaluate(); paint(); });
  }

  function finish(commit) {
    if (!s) return;
    if (s.frame) cancelAnimationFrame(s.frame);
    let result = null;
    if (commit) { evaluate(); result = s.eval.result; }
    const { handle, pointerId, cardEl } = s;
    s = null;
    try { handle.releasePointerCapture(pointerId); } catch { /* already released */ }
    cardEl.classList.remove(CLASS_RESIZING);
    gridEl.classList.remove(CLASS_GESTURE_ACTIVE);
    const preview = getPreviewEl();
    preview.hidden = true;
    preview.classList.remove(CLASS_INVALID);
    if (!result) return;
    if (!result.ok) onReject?.(result.reason);
    else if (result.changed) onCommit(result.cards);
  }

  const onPointerUp = (e) => { if (s && e.pointerId === s.pointerId) finish(true); };
  const onPointerCancel = (e) => { if (s && e.pointerId === s.pointerId) finish(false); };
  const onBlur = () => { if (s) finish(false); };
  const onKeyDown = (e) => { if (s && e.key === CANCEL_KEY) finish(false); };

  gridEl.addEventListener('pointerdown', onPointerDown);
  gridEl.addEventListener('pointermove', onPointerMove);
  gridEl.addEventListener('pointerup', onPointerUp);
  gridEl.addEventListener('pointercancel', onPointerCancel);
  gridEl.addEventListener('lostpointercapture', onPointerCancel);
  window.addEventListener('blur', onBlur);
  document.addEventListener('keydown', onKeyDown);
  return () => {
    finish(false);
    gridEl.removeEventListener('pointerdown', onPointerDown);
    gridEl.removeEventListener('pointermove', onPointerMove);
    gridEl.removeEventListener('pointerup', onPointerUp);
    gridEl.removeEventListener('pointercancel', onPointerCancel);
    gridEl.removeEventListener('lostpointercapture', onPointerCancel);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('keydown', onKeyDown);
  };
}
