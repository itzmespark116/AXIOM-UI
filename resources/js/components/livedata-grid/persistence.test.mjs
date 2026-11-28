// Run: node --test persistence.test.mjs   (from this folder)
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

// ===== PATHS (edit here) =====
const FRONTEND_ROOT = path.resolve(import.meta.dirname, '../../../..');
const PERSISTENCE = 'resources/js/components/livedata-grid/persistence-handler.js';
const SETTINGS_URL = 'resources/data/user-settings.json';   // must match the constants inside persistence-handler.js
const STATES_URL = 'resources/data/states.json';
// =============================

const files = {};
globalThis.fetch = async (url) => {
  if (!(url in files)) return { ok: false, status: 404, json: async () => { throw new Error('404'); } };
  return { ok: true, status: 200, json: async () => structuredClone(files[url]) };
};
const quiet = async (fn) => { const w = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = w; } };

const fresh = () => import(pathToFileURL(path.join(FRONTEND_ROOT, PERSISTENCE)).href + '?' + Math.random()); // fresh module state per test
const base = () => ({ states: { username: 'user', account: false, windowed: true, CONNECTION: 'healthy', REC: 'on' } });
const good = (id, x) => ({ id, type: 'custom', x, y: 1, width: 3, height: 2, content: { title: id, text: '' } });
const known = new Set(['parameter', 'custom']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('grid size comes from settings; defaults when file or key is missing', async () => {
  const p = await fresh();
  files[SETTINGS_URL] = { units: { bitrate: 'kbps' }, 'livedata-grid-size': { columns: 8, rows: 6 } };
  assert.deepEqual(await p.loadGridSize(), { columns: 8, rows: 6 });
  files[SETTINGS_URL] = { units: {} };
  assert.deepEqual(await p.loadGridSize(), { columns: 12, rows: 12 });
  delete files[SETTINGS_URL];
  assert.deepEqual(await quiet(() => p.loadGridSize()), { columns: 12, rows: 12 });
});

test('invalid cards are skipped individually; valid ones survive', async () => {
  const p = await fresh();
  files[STATES_URL] = { ...base(), states: { ...base().states, livedata: [
    good('widget-001', 1), { id: 'bad', type: 'nope', x: 1, y: 1, width: 3, height: 2 },
    good('widget-001', 4),                                 // duplicate id
    good('widget-002', 7), 'garbage', null,
  ] } };
  const r = await quiet(() => p.loadLayout({ columns: 12, knownTypes: known }));
  assert.deepEqual(r.cards.map((c) => c.id), ['widget-001', 'widget-002']);
  assert.equal(r.rejected.length, 4);
});

test('missing/unreadable layout -> cards === null (caller builds defaults)', async () => {
  const p = await fresh();
  files[STATES_URL] = base();
  assert.equal((await p.loadLayout({ columns: 12, knownTypes: known })).cards, null);
  delete files[STATES_URL];
  assert.equal((await quiet(() => p.loadLayout({ columns: 12, knownTypes: known }))).cards, null);
});

test('save keeps unrelated state, writes only layout, and re-appends rejected entries', async () => {
  const p = await fresh();
  const bad = { id: 'bad', type: 'nope' };
  files[STATES_URL] = { ...base(), states: { ...base().states, livedata: [good('widget-001', 1), bad] } };
  const { cards } = await quiet(() => p.loadLayout({ columns: 12, knownTypes: known }));
  const written = [];
  p.configurePersistence({ writeStates: async (doc) => { written.push(doc); } });
  const moved = [{ ...cards[0], x: 5 }];
  p.scheduleSave(moved);
  const res = await p.flushSave();
  assert.equal(res.saved, true);
  assert.equal(written.length, 1);
  const s = written[0].states;
  assert.equal(s.username, 'user'); assert.equal(s.CONNECTION, 'healthy'); assert.equal(s.REC, 'on'); assert.equal(s.windowed, true);
  assert.equal(s.livedata[0].x, 5);
  assert.deepEqual(s.livedata[1], bad); // invalid entry preserved
});

test('saves are debounced: many rapid changes -> one write with the latest layout', async () => {
  const p = await fresh();
  files[STATES_URL] = { ...base(), states: { ...base().states, livedata: [good('widget-001', 1)] } };
  const { cards } = await p.loadLayout({ columns: 12, knownTypes: known });
  const written = [];
  p.configurePersistence({ writeStates: async (doc) => { written.push(doc); } });
  for (let x = 1; x <= 20; x++) p.scheduleSave([{ ...cards[0], x: Math.min(x, 10) }]);
  assert.equal(written.length, 0);          // nothing written during the burst
  await sleep(700);
  assert.equal(written.length, 1);
  assert.equal(written[0].states.livedata[0].x, 10);
});

test('no writer configured -> reports not saved (does not pretend)', async () => {
  const p = await fresh();
  files[STATES_URL] = { ...base(), states: { ...base().states, livedata: [good('widget-001', 1)] } };
  const { cards } = await p.loadLayout({ columns: 12, knownTypes: known });
  p.scheduleSave(cards);
  const res = await quiet(() => p.flushSave());
  assert.deepEqual([res.saved, res.reason], [false, 'no-writer']);
});

test('states.json unreadable -> saving is disabled so other state is never overwritten', async () => {
  const p = await fresh();
  delete files[STATES_URL];
  await quiet(() => p.loadLayout({ columns: 12, knownTypes: known }));
  let wrote = false;
  p.configurePersistence({ writeStates: async () => { wrote = true; } });
  p.scheduleSave([good('widget-001', 1)]);
  const res = await p.flushSave();
  assert.equal(wrote, false);
  assert.equal(res.reason, 'states-not-loaded');
});

test('writer failure is reported and does not throw', async () => {
  const p = await fresh();
  files[STATES_URL] = { ...base(), states: { ...base().states, livedata: [good('widget-001', 1)] } };
  const { cards } = await p.loadLayout({ columns: 12, knownTypes: known });
  p.configurePersistence({ writeStates: async () => { throw new Error('disk full'); } });
  p.scheduleSave(cards);
  const w = console.error; console.error = () => {};
  const res = await p.flushSave().finally(() => { console.error = w; });
  assert.deepEqual([res.saved, res.reason], [false, 'write-failed']);
});
