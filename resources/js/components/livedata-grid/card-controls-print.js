/**
 * card-controls-print.js
 * Builds card controls and the resize handle. Contains no card-content logic.
 * Controls are marked with data-action so grid-handler can use one delegated click listener,
 * and so drag-handler ignores presses on them.
 */

// ===== CONFIG (edit here) =====
const CLASS_CONTROLS = 'livedata-card__controls';
const CLASS_CONTROL_BUTTON = 'livedata-card__control';
const CLASS_RESIZE_HANDLE = 'livedata-card__resize-handle';
// ==============================

export function createCardControls() {
  const wrap = document.createElement('div');
  wrap.className = CLASS_CONTROLS;

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = CLASS_CONTROL_BUTTON;
  remove.dataset.action = 'remove';
  remove.setAttribute('aria-label', 'Remove card');
  remove.title = 'Remove card';
  remove.textContent = '\u00D7';
  wrap.appendChild(remove);

  return wrap;
}

export function createResizeHandle() {
  const handle = document.createElement('span');
  handle.className = CLASS_RESIZE_HANDLE;
  handle.dataset.resizeHandle = '';
  handle.setAttribute('aria-hidden', 'true');
  return handle;
}
