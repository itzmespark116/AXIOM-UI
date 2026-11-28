/**
 * card-utils.js
 * Card data validation, size limits and lookup helpers.
 * Depends only on grid-utils.
 */
import { isPositiveInt } from './grid-utils.js';

// ===== CONFIG (edit here) ===================================================
export const SIZE_LIMITS = Object.freeze({
  parameter: { minWidth: 2, minHeight: 1, maxWidth: 12, maxHeight: 12 },
  custom:    { minWidth: 2, minHeight: 1, maxWidth: 12, maxHeight: 12 },
});
const FALLBACK_SIZE_LIMITS = { minWidth: 1, minHeight: 1, maxWidth: 12, maxHeight: 12 }; // card types without an entry above
export const DEFAULT_CARD_SIZE = Object.freeze({
  parameter: { width: 3, height: 2 },
  custom:    { width: 3, height: 2 },
  fallback:  { width: 3, height: 2 },
});
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_PID_LENGTH = 32;
const MAX_TITLE = 120, MAX_TEXT = 2000, MAX_ITEMS = 20, MAX_ITEM_LENGTH = 200;
// ============================================================================

export function getSizeLimits(type, columns) {
  const l = SIZE_LIMITS[type] || FALLBACK_SIZE_LIMITS;
  return {
    minWidth: Math.min(l.minWidth, columns), minHeight: l.minHeight,
    maxWidth: Math.min(l.maxWidth, columns), maxHeight: l.maxHeight,
  };
}

export const getDefaultSize = (type) => ({ ...(DEFAULT_CARD_SIZE[type] || DEFAULT_CARD_SIZE.fallback) });

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Structured custom content only: strings and a string list. Nothing executable or HTML. */
export function sanitizeCustomContent(raw) {
  if (!isPlainObject(raw)) return { ok: false, error: 'custom card needs a "content" object' };
  const value = {
    title: typeof raw.title === 'string' ? raw.title.slice(0, MAX_TITLE) : '',
    text: typeof raw.text === 'string' ? raw.text.slice(0, MAX_TEXT) : '',
  };
  if (Array.isArray(raw.items)) {
    const items = raw.items.filter((i) => typeof i === 'string').slice(0, MAX_ITEMS).map((i) => i.slice(0, MAX_ITEM_LENGTH));
    if (items.length) value.items = items;
  }
  return { ok: true, value };
}

function isKnownType(knownTypes, type) {
  if (knownTypes instanceof Set) return knownTypes.has(type);
  if (typeof knownTypes === 'function') return !!knownTypes(type);
  return true;
}

/**
 * Validates one card and returns a clean copy containing only whitelisted fields.
 * Does NOT reject cards for overlapping or sticking out past the right edge: placement
 * handles those. Unknown PIDs are NOT rejected either (parameter cards show "unavailable").
 * options: { columns, knownTypes: Set|fn, requirePosition = true }
 */
export function validateCard(raw, { columns, knownTypes, requirePosition = true } = {}) {
  if (!isPlainObject(raw)) return { valid: false, errors: ['card is not an object'] };
  const errors = [];
  const { id, type, x, y, width, height } = raw;

  if (typeof id !== 'string' || !ID_PATTERN.test(id)) errors.push('invalid or missing id');
  if (typeof type !== 'string' || !isKnownType(knownTypes, type)) errors.push(`unknown card type "${type}"`);
  if (requirePosition) {
    if (!isPositiveInt(x)) errors.push('x must be an integer >= 1');
    if (!isPositiveInt(y)) errors.push('y must be an integer >= 1');
  }
  if (!isPositiveInt(width) || !isPositiveInt(height)) {
    errors.push('width and height must be integers >= 1');
  } else if (typeof type === 'string') {
    const l = getSizeLimits(type, columns);
    if (width < l.minWidth || width > l.maxWidth || height < l.minHeight || height > l.maxHeight) {
      errors.push(`size ${width}x${height} outside limits (${l.minWidth}-${l.maxWidth} x ${l.minHeight}-${l.maxHeight})`);
    }
  }

  const card = { id, type, x: requirePosition ? x : 1, y: requirePosition ? y : 1, width, height };

  if (type === 'parameter') {
    if (typeof raw.pid !== 'string' || !raw.pid.trim() || raw.pid.length > MAX_PID_LENGTH) errors.push('parameter card needs a "pid" string');
    else card.pid = raw.pid;
  } else if (type === 'custom') {
    const c = sanitizeCustomContent(raw.content);
    if (!c.ok) errors.push(c.error); else card.content = c.value;
  } else if (isPlainObject(raw.content)) {
    try { card.content = JSON.parse(JSON.stringify(raw.content)); } catch { errors.push('content is not JSON-safe'); }
  }

  return errors.length ? { valid: false, errors } : { valid: true, card };
}

export const getCard = (cards, id) => cards.find((c) => c.id === id) || null;
export const getCardIndex = (cards, id) => cards.findIndex((c) => c.id === id);
export const cloneLayout = (cards) => cards.map((c) => ({ ...c }));

/** Only the fields that belong in states.json. */
export function serializeCard(c) {
  const out = { id: c.id, type: c.type };
  if (c.pid !== undefined) out.pid = c.pid;
  out.x = c.x; out.y = c.y; out.width = c.width; out.height = c.height;
  if (c.content !== undefined) out.content = c.content;
  return out;
}
