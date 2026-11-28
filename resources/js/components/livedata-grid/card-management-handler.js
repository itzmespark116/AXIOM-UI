/**
 * card-management-handler.js
 * Add / remove / replace / update cards. Owns ID assignment and calls
 * placement for new cards. Every change goes through `commit(nextCards, reason)`.
 * No DOM access.
 */
// ===== IMPORT PATHS =====
import { validateLayout } from './grid-utils.js';
import { validateCard, getCard, getCardIndex, getDefaultSize, cloneLayout } from './card-utils.js';
import { generateCardId } from './card-id-generator.js';
import { placeNewCard } from './placement-handler.js';
// ========================

const ok = (card) => ({ ok: true, card });
const fail = (errors) => ({ ok: false, errors: Array.isArray(errors) ? errors : [errors] });

/**
 * getCards(): current layout; getColumns(): number; getKnownTypes(): Set|fn;
 * commit(nextCards, reason): applies + persists.
 */
export function createCardManager({ getCards, getColumns, getKnownTypes, commit }) {
  const validateOpts = (extra = {}) => ({ columns: getColumns(), knownTypes: getKnownTypes(), ...extra });

  /** definition: { type, pid? | content?, width?, height? }. The id is always generated here. */
  function addCard(definition) {
    const cards = getCards();
    const size = getDefaultSize(definition?.type);
    const draft = {
      ...definition,
      id: generateCardId(cards.map((c) => c.id)),
      width: definition?.width ?? size.width,
      height: definition?.height ?? size.height,
      x: 1, y: 1,
    };
    const v = validateCard(draft, validateOpts({ requirePosition: false }));
    if (!v.valid) return fail(v.errors);
    const placed = placeNewCard(cards, v.card, getColumns());
    if (!placed) return fail('no valid placement for this card size');
    commit([...cards, placed], 'add');
    return ok(placed);
  }

  function removeCard(id) {
    const cards = getCards();
    if (getCardIndex(cards, id) < 0) return fail('card not found');
    commit(cards.filter((c) => c.id !== id), 'remove');
    return ok(getCard(cards, id));
  }

  /** Swap a card's content/type in place (same id and position). Size may change if the layout stays valid. */
  function replaceCard(id, definition) {
    const cards = getCards();
    const old = getCard(cards, id);
    if (!old) return fail('card not found');
    const { pid: _p, content: _c, ...base } = old; // drop type-specific fields of the old card
    const draft = { ...base, ...definition, id, x: old.x, y: old.y };
    const v = validateCard(draft, validateOpts());
    if (!v.valid) return fail(v.errors);
    const next = cloneLayout(cards);
    next[getCardIndex(next, id)] = v.card;
    const check = validateLayout(next, getColumns());
    if (!check.valid) return fail(check.reason);
    commit(next, 'replace');
    return ok(v.card);
  }

  /** Patch type-specific data or size. Position is never changed here (use swap/move). */
  function updateCard(id, patch) {
    const old = getCard(getCards(), id);
    if (!old) return fail('card not found');
    const { x: _x, y: _y, id: _id, ...safe } = patch || {};
    return replaceCard(id, { ...old, ...safe });
  }

  return { addCard, removeCard, replaceCard, updateCard };
}
