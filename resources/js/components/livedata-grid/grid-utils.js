/**
 * grid-utils.js
 * Pure grid maths: dimensions, bounds, overlap, cell <-> pointer conversion.
 * Depends on nothing else in the Live Data card system.
 */

// ===== CONFIG (edit here) ===================================================
export const DEFAULT_GRID_SIZE = Object.freeze({ columns: 12, rows: 12 }); // fallback only; user-settings.json is the source of truth
export const GRID_LIMITS = Object.freeze({ minColumns: 1, maxColumns: 48, minRows: 1, maxRows: 200 });
export const MOBILE_MEDIA_QUERY = '(max-width: 768px)'; // keep in sync with the @media rule in livedata.css
const FALLBACK_ROW_HEIGHT_PX = 80;                       // used only if the computed row height cannot be read
// ============================================================================

export const isPositiveInt = (v) => Number.isInteger(v) && v >= 1;
export const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

/** Validates a raw `livedata-grid-size` setting. Always returns a usable {columns, rows}. */
export function normalizeGridSize(raw) {
  const out = { ...DEFAULT_GRID_SIZE };
  if (raw === undefined || raw === null) return out;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    console.warn('[livedata] "livedata-grid-size" must be an object; using defaults.');
    return out;
  }
  const { minColumns, maxColumns, minRows, maxRows } = GRID_LIMITS;
  if (Number.isInteger(raw.columns) && raw.columns >= minColumns && raw.columns <= maxColumns) out.columns = raw.columns;
  else console.warn(`[livedata] Invalid grid columns (${raw.columns}); using ${out.columns}.`);
  if (Number.isInteger(raw.rows) && raw.rows >= minRows && raw.rows <= maxRows) out.rows = raw.rows;
  else console.warn(`[livedata] Invalid grid rows (${raw.rows}); using ${out.rows}.`);
  return out;
}

/** Rect = anything with 1-based integer x, y, width, height. */
export function rectsOverlap(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width &&
         a.y < b.y + b.height && b.y < a.y + a.height;
}

export function isWithinColumns(rect, columns) {
  return isPositiveInt(rect.x) && isPositiveInt(rect.y) &&
         isPositiveInt(rect.width) && isPositiveInt(rect.height) &&
         rect.x + rect.width - 1 <= columns;
}

/** Whole-layout check. Returns { valid, reason? }. */
export function validateLayout(cards, columns) {
  for (let i = 0; i < cards.length; i++) {
    const a = cards[i];
    if (!isWithinColumns(a, columns)) return { valid: false, reason: `card "${a.id}" is outside the grid` };
    for (let j = i + 1; j < cards.length; j++) {
      if (rectsOverlap(a, cards[j])) return { valid: false, reason: `cards "${a.id}" and "${cards[j].id}" overlap` };
    }
  }
  return { valid: true };
}

export function getBottomRow(cards) {
  let bottom = 0;
  for (const c of cards) bottom = Math.max(bottom, c.y + c.height - 1);
  return bottom;
}

/** Rows to render: configured rows, extended when cards reach further down. */
export function computeRowCount(cards, configuredRows) {
  return Math.max(configuredRows, getBottomRow(cards));
}

/** The card (other than `ignoreId`) that covers grid cell (x, y), if any. */
export function cellAt(cards, x, y, ignoreId = null) {
  return cards.find((c) => c.id !== ignoreId &&
    x >= c.x && x < c.x + c.width && y >= c.y && y < c.y + c.height) || null;
}

/** CSS Grid placement for a card. Applied by the card printer. */
export function placementToGridStyle(card) {
  return { gridColumn: `${card.x} / span ${card.width}`, gridRow: `${card.y} / span ${card.height}` };
}

/**
 * Reads the live geometry of the grid element (viewport coordinates, so it is
 * correct under scrolling). Call once per animation frame, not per pointer event.
 */
export function getGridMetrics(gridEl, columns) {
  const rect = gridEl.getBoundingClientRect();
  const cs = getComputedStyle(gridEl);
  const num = (v) => parseFloat(v) || 0;
  const padL = num(cs.paddingLeft), padR = num(cs.paddingRight);
  const innerWidth = gridEl.clientWidth - padL - padR;
  const gapX = num(cs.columnGap), gapY = num(cs.rowGap);
  const tracks = (cs.gridTemplateRows || '').split(' ').map(parseFloat).filter(Number.isFinite);
  const cellH = tracks[0] || num(cs.gridAutoRows) || FALLBACK_ROW_HEIGHT_PX;
  return {
    columns,
    originX: rect.left + num(cs.borderLeftWidth) + padL,
    originY: rect.top + num(cs.borderTopWidth) + num(cs.paddingTop),
    cellW: (innerWidth - gapX * (columns - 1)) / columns,
    cellH, gapX, gapY,
  };
}

/** Viewport pointer position -> 1-based grid cell. x is clamped to the grid; y only to >= 1 (grid may grow). */
export function pointToCell(m, clientX, clientY) {
  const stepX = m.cellW + m.gapX > 0 ? m.cellW + m.gapX : 1;
  const stepY = m.cellH + m.gapY > 0 ? m.cellH + m.gapY : 1;
  const x = Math.floor((clientX - m.originX) / stepX) + 1;
  const y = Math.floor((clientY - m.originY) / stepY) + 1;
  return { x: clamp(x, 1, m.columns), y: Math.max(1, y) };
}
