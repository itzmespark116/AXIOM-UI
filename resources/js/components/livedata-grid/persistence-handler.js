/**
 * persistence-handler.js
 * Loads grid settings (user-settings.json) and card layout (states.json), validates them,
 * and saves layout changes through a pluggable writer.
 *
 * IMPORTANT: a browser page cannot write a local JSON file with fetch(). Saving needs a real
 * file-writing function from the desktop wrapper/backend. Register it with
 *   configurePersistence({ writeStates: async (documentObject) => { ... } })
 * Until one is registered, saves are skipped and reported ({ saved:false, reason:'no-writer' });
 * nothing pretends to have been saved.
 */
// ===== IMPORT PATHS =====
import { normalizeGridSize } from './grid-utils.js';
import { validateCard, serializeCard } from './card-utils.js';
// ========================

// ===== PATHS & KEYS (edit here; URLs are relative to livedata.html) =====
const SETTINGS_URL = 'resources/data/user-settings.json';
const STATES_URL = 'resources/data/states.json';
const SETTINGS_GRID_KEY = 'livedata-grid-size';
const STATES_ROOT_KEY = 'states';
const STATES_LAYOUT_KEY = 'livedata';
const SAVE_DEBOUNCE_MS = 400;
// ========================================================================

let writer = null;            // (documentObject) => void | Promise<void>
let loadedDocument = null;    // full states.json as loaded; every save merges into a copy of this
let rejectedRaw = [];         // invalid saved entries, kept so a save never destroys them
let saveTimer = 0;
let pendingCards = null;
let saveChain = Promise.resolve({ saved: false, reason: 'idle' });
let warnedNoWriter = false;

export function configurePersistence({ writeStates } = {}) {
  writer = typeof writeStates === 'function' ? writeStates : null;
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

/** Always resolves to a valid {columns, rows}. */
export async function loadGridSize() {
  try {
    const settings = await fetchJson(SETTINGS_URL);
    return normalizeGridSize(settings?.[SETTINGS_GRID_KEY]);
  } catch (err) {
    console.warn('[livedata] Could not load user settings; using default grid size.', err);
    return normalizeGridSize(undefined);
  }
}

/**
 * Loads and validates saved cards.
 * Returns { cards: Array|null, rejected: [{index, errors}] }.  cards === null means "no saved layout"
 * (missing key, unreadable file): the caller should build its default layout.
 */
export async function loadLayout({ columns, knownTypes }) {
  rejectedRaw = [];
  try {
    loadedDocument = await fetchJson(STATES_URL);
  } catch (err) {
    loadedDocument = null; // saving stays disabled so other state is never overwritten
    console.warn('[livedata] Could not load states.json; no saved layout.', err);
    return { cards: null, rejected: [] };
  }
  const raw = loadedDocument?.[STATES_ROOT_KEY]?.[STATES_LAYOUT_KEY];
  if (!Array.isArray(raw)) return { cards: null, rejected: [] };

  const cards = [], rejected = [], seen = new Set();
  raw.forEach((entry, index) => {
    const v = validateCard(entry, { columns, knownTypes });
    const errors = v.valid ? [] : [...v.errors];
    if (v.valid && seen.has(v.card.id)) errors.push(`duplicate id "${v.card.id}"`);
    if (errors.length) {
      rejected.push({ index, errors });
      rejectedRaw.push(entry);
      console.warn(`[livedata] Skipping saved card #${index}: ${errors.join('; ')}`);
    } else {
      seen.add(v.card.id);
      cards.push(v.card);
    }
  });
  return { cards, rejected };
}

async function saveNow(cards) {
  if (!loadedDocument) return { saved: false, reason: 'states-not-loaded' };
  if (!writer) {
    if (!warnedNoWriter) {
      warnedNoWriter = true;
      console.warn('[livedata] No state writer configured; layout changes are NOT being saved. Call configurePersistence({ writeStates }).');
    }
    return { saved: false, reason: 'no-writer' };
  }
  const doc = structuredClone(loadedDocument);
  if (!doc[STATES_ROOT_KEY] || typeof doc[STATES_ROOT_KEY] !== 'object') doc[STATES_ROOT_KEY] = {};
  doc[STATES_ROOT_KEY][STATES_LAYOUT_KEY] = [...cards.map(serializeCard), ...rejectedRaw];
  try {
    await writer(doc);
    loadedDocument = doc;
    return { saved: true };
  } catch (err) {
    console.error('[livedata] Saving layout failed.', err);
    return { saved: false, reason: 'write-failed', error: err };
  }
}

/** Debounced save. Call after every committed change; never during pointer movement. */
export function scheduleSave(cards) {
  pendingCards = cards;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, SAVE_DEBOUNCE_MS);
}

/** Writes any pending change now. Safe to call repeatedly (e.g. on visibilitychange). */
export function flushSave() {
  clearTimeout(saveTimer);
  if (!pendingCards) return saveChain;
  const cards = pendingCards;
  pendingCards = null;
  saveChain = saveChain.then(() => saveNow(cards));
  return saveChain;
}
