/**
 * drag-handler.js
 * Pointer-based card dragging. The whole card is a drag surface except interactive controls.
 * While dragging only transient visuals change (transform on the dragged card, one preview
 * element, one highlighted target). The layout is committed once, on pointerup, via swap-handler.
 *  - pointer over another card -> swap with it
 *  - pointer over free space   -> move the card there
 */
// ===== IMPORT PATHS =====
import { getGridMetrics, pointToCell, placementToGridStyle, cellAt, clamp, MOBILE_MEDIA_QUERY } from './grid-utils.js';
import { getCard } from './card-utils.js';
import { trySwap, tryMove } from './swap-handler.js';
// ========================

// ===== CONFIG (edit here) =====
const CARD_SELECTOR = '.livedata-card';
const INTERACTIVE_SELECTOR = 'button, input, select, textarea, a[href], label, [contenteditable="true"], [data-no-drag], [data-resize-handle], [data-action]';
const DRAG_THRESHOLD_PX = 4;            // movement before a press becomes a drag (keeps clicks working)
const CLASS_DRAGGING = 'is-dragging';
const CLASS_GESTURE_ACTIVE = 'is-gesture-active';
const CLASS_DROP_TARGET = 'is-drop-target';
const CLASS_INVALID = 'is-invalid';
const CANCEL_KEY = 'Escape';
// ==============================

export function attachDragHandler({ gridEl, getCards, getColumns, getPreviewEl, onCommit, onReject }) {
  let s = null;
  const isMobile = () => window.matchMedia(MOBILE_MEDIA_QUERY).matches;

  function onPointerDown(e) {
    if (s || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0) || isMobile()) return;
    const cardEl = e.target.closest(CARD_SELECTOR);
    if (!cardEl || !gridEl.contains(cardEl) || e.target.closest(INTERACTIVE_SELECTOR)) return;
    const card = getCard(getCards(), cardEl.dataset.cardId);
    if (!card) return;
    s = {
      pointerId: e.pointerId, cardEl, card,
      startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY,
      gridLeft0: 0, gridTop0: 0,
      active: false, frame: 0, key: '', eval: null, grab: null, targetEl: null,
    };
    try { cardEl.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  }

  function startDrag() {
    s.active = true;
    const rect = gridEl.getBoundingClientRect();
    s.gridLeft0 = rect.left;
    s.gridTop0 = rect.top;
    const columns = getColumns();
    const start = pointToCell(getGridMetrics(gridEl, columns), s.startX, s.startY);
    s.grab = { dx: clamp(start.x - s.card.x, 0, s.card.width - 1), dy: clamp(start.y - s.card.y, 0, s.card.height - 1) };
    s.cardEl.classList.add(CLASS_DRAGGING);
    gridEl.classList.add(CLASS_GESTURE_ACTIVE);
    window.getSelection?.()?.removeAllRanges(); // clear any selection started during the first pixels
  }

  function evaluate() {
    const cards = getCards(), columns = getColumns(), card = s.card;
    const cell = pointToCell(getGridMetrics(gridEl, columns), s.lastX, s.lastY);
    const target = cellAt(cards, cell.x, cell.y, card.id);
    let dest, result;
    if (target) {
      dest = { x: target.x, y: target.y };
      result = trySwap(cards, card.id, target.id, columns);
    } else {
      dest = { x: clamp(cell.x - s.grab.dx, 1, columns - card.width + 1), y: Math.max(1, cell.y - s.grab.dy) };
      result = tryMove(cards, card.id, dest.x, dest.y, columns);
    }
    s.eval = { target, dest, result };
  }

  function paint() {
    const { target, dest, result } = s.eval;
    const key = `${target ? 's:' + target.id : 'm'}:${dest.x},${dest.y}:${result.ok}`;
    if (key !== s.key) {
      s.key = key;
      const preview = getPreviewEl();
      const style = placementToGridStyle({ ...s.card, ...dest });
      preview.style.gridColumn = style.gridColumn;
      preview.style.gridRow = style.gridRow;
      preview.classList.toggle(CLASS_INVALID, !result.ok);
      preview.hidden = false;
      s.targetEl?.classList.remove(CLASS_DROP_TARGET);
      s.targetEl = target ? gridEl.querySelector(`[data-card-id="${CSS.escape(target.id)}"]`) : null;
      s.targetEl?.classList.add(CLASS_DROP_TARGET);
    }
    const rect = gridEl.getBoundingClientRect();
    const tx = s.lastX - s.startX + (s.gridLeft0 - rect.left);
    const ty = s.lastY - s.startY + (s.gridTop0 - rect.top);
    s.cardEl.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
  }

  function onPointerMove(e) {
    if (!s || e.pointerId !== s.pointerId) return;
    s.lastX = e.clientX; s.lastY = e.clientY;
    if (!s.active) {
      if (Math.hypot(s.lastX - s.startX, s.lastY - s.startY) < DRAG_THRESHOLD_PX) return;
      startDrag();
    }
    if (!s.frame) s.frame = requestAnimationFrame(() => { if (!s) return; s.frame = 0; evaluate(); paint(); });
  }

  function finish(commit) {
    if (!s) return;
    if (s.frame) cancelAnimationFrame(s.frame);
    let result = null;
    if (commit && s.active) { evaluate(); result = s.eval.result; }
    const { cardEl, pointerId, targetEl } = s;
    s = null;
    try { cardEl.releasePointerCapture(pointerId); } catch { /* already released */ }
    cardEl.style.transform = '';
    cardEl.classList.remove(CLASS_DRAGGING);
    targetEl?.classList.remove(CLASS_DROP_TARGET);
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
