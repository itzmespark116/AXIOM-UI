// Run: node --test logic.test.mjs   (from this folder)
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

// ===== PATHS (edit here) =====
const FRONTEND_ROOT = path.resolve(import.meta.dirname, '../../../..');
const GRID = 'resources/js/components/livedata-grid';
// =============================
const load = (p) => import(pathToFileURL(path.join(FRONTEND_ROOT, GRID, p)).href);

const grid = await load('grid-utils.js');
const cu = await load('card-utils.js');
const ids = await load('card-id-generator.js');
const place = await load('placement-handler.js');
const swap = await load('swap-handler.js');
const rz = await load('resize-handler.js');
const mgr = await load('card-management-handler.js');

const C = (id, x, y, width, height, type = 'custom') => ({ id, type, x, y, width, height, content: { title: id, text: '' } });
const quiet = (fn) => { const w = console.warn; console.warn = () => {}; try { return fn(); } finally { console.warn = w; } };

test('grid size: defaults, valid and invalid settings', () => {
  assert.deepEqual(grid.normalizeGridSize(undefined), { columns: 12, rows: 12 });
  assert.deepEqual(grid.normalizeGridSize({ columns: 8, rows: 6 }), { columns: 8, rows: 6 });
  assert.deepEqual(quiet(() => grid.normalizeGridSize({ columns: 0, rows: 'x' })), { columns: 12, rows: 12 });
  assert.deepEqual(quiet(() => grid.normalizeGridSize('nope')), { columns: 12, rows: 12 });
  assert.deepEqual(quiet(() => grid.normalizeGridSize({ columns: 8 })), { columns: 8, rows: 12 });
});

test('overlap + layout validation', () => {
  assert.equal(grid.rectsOverlap(C('a', 1, 1, 3, 2), C('b', 4, 1, 3, 2)), false); // touching edges
  assert.equal(grid.rectsOverlap(C('a', 1, 1, 3, 2), C('b', 3, 2, 3, 2)), true);
  assert.equal(grid.validateLayout([C('a', 1, 1, 3, 2), C('b', 4, 1, 3, 2)], 12).valid, true);
  assert.equal(grid.validateLayout([C('a', 11, 1, 3, 2)], 12).valid, false);       // past right edge
  assert.equal(grid.validateLayout([C('a', 1, 1, 3, 2), C('b', 2, 2, 3, 2)], 12).valid, false);
});

test('rows extend vertically beyond configured rows', () => {
  assert.equal(grid.computeRowCount([C('a', 1, 1, 3, 2)], 12), 12);
  assert.equal(grid.computeRowCount([C('a', 1, 15, 3, 2)], 12), 16);
});

test('placement: first free slot, row-major, extends grid', () => {
  assert.deepEqual(place.findFirstAvailable([], 3, 2, 12), { x: 1, y: 1 });
  assert.deepEqual(place.findFirstAvailable([C('a', 1, 1, 3, 2)], 3, 2, 12), { x: 4, y: 1 });
  // hole at x=4..5 is too small for width 3, so it goes to the next gap
  assert.deepEqual(place.findFirstAvailable([C('a', 1, 1, 3, 2), C('b', 6, 1, 7, 2)], 3, 2, 12), { x: 1, y: 3 });
  // full first row band -> below
  const full = [C('a', 1, 1, 12, 2)];
  assert.deepEqual(place.findFirstAvailable(full, 3, 2, 12), { x: 1, y: 3 });
  assert.equal(place.findFirstAvailable([], 13, 1, 12), null);   // wider than grid
  assert.equal(place.findFirstAvailable([], 0, 1, 12), null);    // invalid size
  assert.equal(place.findFirstAvailable([], 1.5, 1, 12), null);
});

test('placement: many cards never overlap and grid keeps growing', () => {
  let cards = [];
  for (let i = 0; i < 60; i++) {
    const size = [[3, 2], [2, 1], [4, 3], [1, 1]][i % 4];
    const p = place.placeNewCard(cards, C(`c${i}`, 1, 1, size[0], size[1]), 12);
    assert.ok(p, 'placement found');
    cards = [...cards, p];
  }
  assert.equal(grid.validateLayout(cards, 12).valid, true);
  assert.ok(grid.getBottomRow(cards) > 12, 'grid extended past 12 rows');
});

test('initial placement relocates overlapping/out-of-bounds cards instead of dropping them', () => {
  const r = place.resolveInitialPlacement([C('a', 1, 1, 3, 2), C('b', 2, 1, 3, 2), C('c', 11, 1, 3, 2)], 12);
  assert.equal(r.cards.length, 3);
  assert.deepEqual(r.relocated.sort(), ['b', 'c']);
  assert.equal(grid.validateLayout(r.cards, 12).valid, true);
});

test('swap: exchanges positions, keeps sizes, original untouched', () => {
  const cards = [C('a', 1, 1, 3, 2), C('b', 4, 1, 3, 2)];
  const r = swap.trySwap(cards, 'a', 'b', 12);
  assert.equal(r.ok, true);
  const a = r.cards.find((c) => c.id === 'a'), b = r.cards.find((c) => c.id === 'b');
  assert.deepEqual([a.x, a.y, a.width, a.height], [4, 1, 3, 2]);
  assert.deepEqual([b.x, b.y, b.width, b.height], [1, 1, 3, 2]);
  assert.deepEqual([cards[0].x, cards[1].x], [1, 4]); // input not mutated
});

test('swap: different sizes that fit are accepted', () => {
  const cards = [C('a', 1, 1, 2, 2), C('b', 5, 1, 4, 2)];
  const r = swap.trySwap(cards, 'a', 'b', 12);
  assert.equal(r.ok, true);
  assert.equal(grid.validateLayout(r.cards, 12).valid, true);
  // ...but swapping equal-position-different-width cards that collide is rejected
  assert.equal(swap.trySwap([C('a', 1, 1, 2, 2), C('b', 3, 1, 4, 2)], 'a', 'b', 12).ok, false);
});

test('swap: rejected when result would overlap or leave the grid; layout restored', () => {
  // wide card swapped to the right edge would overflow
  const cards = [C('a', 1, 1, 6, 2), C('b', 11, 1, 2, 2)];
  const r = swap.trySwap(cards, 'a', 'b', 12);
  assert.equal(r.ok, false);
  assert.equal(r.cards, cards); // exact original returned
  // swap that makes the swapped-in card overlap a third card
  const c2 = [C('a', 1, 1, 2, 2), C('b', 3, 1, 4, 2), C('c', 5, 3, 2, 2)];
  // a->(3,1) is 2 wide (3-4): fine; b->(1,1) is 4 wide (1-4) overlaps a at (3,1)
  assert.equal(swap.trySwap(c2, 'a', 'b', 12).ok, false);
  assert.equal(swap.trySwap(cards, 'a', 'a', 12).ok, false);
  assert.equal(swap.trySwap(cards, 'a', 'zzz', 12).ok, false);
});

test('move: free space ok, overlap rejected, no-op reported', () => {
  const cards = [C('a', 1, 1, 3, 2), C('b', 4, 1, 3, 2)];
  assert.equal(swap.tryMove(cards, 'a', 1, 5, 12).ok, true);
  assert.equal(swap.tryMove(cards, 'a', 3, 1, 12).ok, false);
  assert.equal(swap.tryMove(cards, 'a', 10, 1, 12).ok, true);   // 10..12 fits
  assert.equal(swap.tryMove(cards, 'a', 11, 1, 12).ok, false);  // 11..13 leaves the grid
  assert.equal(swap.tryMove(cards, 'a', 1, 1, 12).changed, false);
});

test('resize: grid-cell increments, limits, bounds, overlap', () => {
  const cards = [C('a', 1, 1, 3, 2), C('b', 6, 1, 3, 2)];
  assert.equal(rz.tryResize(cards, 'a', 5, 2, 12).ok, true);    // exactly touches b
  assert.equal(rz.tryResize(cards, 'a', 6, 2, 12).ok, false);   // overlaps b
  assert.equal(rz.tryResize(cards, 'a', 1, 2, 12).ok, false);   // below minWidth 2
  assert.equal(rz.tryResize(cards, 'a', 3, 0, 12).ok, false);
  assert.equal(rz.tryResize(cards, 'a', 3.5, 2, 12).ok, false);
  assert.equal(rz.tryResize(cards, 'a', 3, 20, 12).ok, false);  // above maxHeight
  assert.equal(rz.tryResize(cards, 'a', 3, 6, 12).ok, true);    // grows downward
  assert.equal(rz.tryResize(cards, 'zzz', 3, 2, 12).ok, false);
  assert.equal(rz.tryResize(cards, 'a', 3, 2, 12).changed, false);
});

test('resize: clampResize respects min, max and right edge', () => {
  const card = C('a', 10, 1, 2, 2);
  assert.deepEqual(rz.clampResize(card, 9, 99, 12), { width: 3, height: 12 }); // right edge: 12-10+1 = 3
  assert.deepEqual(rz.clampResize(card, -4, -4, 12), { width: 2, height: 1 }); // minimums
});

test('resize: does not touch other cards', () => {
  const cards = [C('a', 1, 1, 3, 2), C('b', 6, 1, 3, 2)];
  const r = rz.tryResize(cards, 'a', 4, 3, 12);
  assert.deepEqual(r.cards.find((c) => c.id === 'b'), cards[1]);
});

test('card validation', () => {
  const opts = { columns: 12, knownTypes: new Set(['parameter', 'custom']) };
  assert.equal(cu.validateCard(C('a', 1, 1, 3, 2), opts).valid, true);
  assert.equal(cu.validateCard({ id: 'p', type: 'parameter', pid: 'ZZ', x: 1, y: 1, width: 3, height: 2 }, opts).valid, true); // unknown PID still renders as "unavailable"
  for (const bad of [
    null, [], { ...C('a', 1, 1, 3, 2), id: '' }, { ...C('a', 1, 1, 3, 2), id: 'has space' },
    { ...C('a', 1, 1, 3, 2), type: 'nope' }, { ...C('a', 0, 1, 3, 2) }, { ...C('a', 1, 1.5, 3, 2) },
    { ...C('a', 1, 1, 0, 2) }, { ...C('a', 1, 1, 99, 2) },
    { id: 'p', type: 'parameter', x: 1, y: 1, width: 3, height: 2 },            // no pid
    { id: 'c', type: 'custom', x: 1, y: 1, width: 3, height: 2 },               // no content
  ]) assert.equal(cu.validateCard(bad, opts).valid, false, JSON.stringify(bad));
});

test('card validation: only whitelisted fields survive; custom content is plain strings', () => {
  const v = cu.validateCard({
    ...C('a', 1, 1, 3, 2), evil: '<img onerror=x>', onclick: 'alert(1)',
    content: { title: 'T', text: '<script>alert(1)</script>', items: ['ok', 5, { a: 1 }], html: '<b>x</b>' },
  }, { columns: 12 });
  assert.equal(v.valid, true);
  assert.equal(v.card.evil, undefined);
  assert.equal(v.card.onclick, undefined);
  assert.deepEqual(v.card.content, { title: 'T', text: '<script>alert(1)</script>', items: ['ok'] }); // kept as inert text; printer uses textContent
});

test('PID is not the card id; same PID can appear on many cards', () => {
  const list = [];
  const cards = [];
  for (let i = 0; i < 3; i++) {
    const r = mgr.createCardManager({ getCards: () => cards, getColumns: () => 12, getKnownTypes: () => true, commit: (n) => { cards.length = 0; cards.push(...n); } }).addCard({ type: 'parameter', pid: '0C' });
    assert.equal(r.ok, true); list.push(r.card.id);
  }
  assert.equal(new Set(list).size, 3);
  assert.ok(list.every((id) => id !== '0C'));
  assert.ok(cards.every((c) => c.pid === '0C'));
  assert.equal(grid.validateLayout(cards, 12).valid, true);
});

test('id generator: unique, never reuses live ids', () => {
  assert.equal(ids.generateCardId([]), 'widget-001');
  assert.equal(ids.generateCardId(['widget-001', 'widget-002']), 'widget-003');
  assert.equal(ids.generateCardId(['widget-009']), 'widget-010');
  assert.equal(ids.generateCardId(['0C', 'widget-001']), 'widget-002');
  const used = new Set();
  for (let i = 0; i < 500; i++) { const id = ids.generateCardId(used); assert.ok(!used.has(id)); used.add(id); }
});

test('card management: add / remove / replace / update', () => {
  let cards = [];
  const commits = [];
  const m = mgr.createCardManager({ getCards: () => cards, getColumns: () => 12, getKnownTypes: () => new Set(['parameter', 'custom']), commit: (n, why) => { cards = n; commits.push(why); } });
  const a = m.addCard({ type: 'custom', content: { title: 'A', text: 't' } });
  const b = m.addCard({ type: 'parameter', pid: '0C', width: 4, height: 3 });
  assert.deepEqual([a.card.x, a.card.y, b.card.x, b.card.y], [1, 1, 4, 1]);
  assert.equal(m.addCard({ type: 'bogus' }).ok, false);
  assert.equal(m.addCard({ type: 'parameter' }).ok, false);          // missing pid
  assert.equal(m.addCard({ type: 'custom', content: {}, width: 99 }).ok, false);
  const rep = m.replaceCard(b.card.id, { type: 'custom', content: { title: 'X', text: '' } });
  assert.equal(rep.ok, true);
  assert.equal(cards.find((c) => c.id === b.card.id).pid, undefined);       // old type's fields dropped
  assert.deepEqual([rep.card.x, rep.card.y], [b.card.x, b.card.y]);        // slot preserved
  assert.equal(m.updateCard(a.card.id, { x: 9, y: 9, content: { title: 'A2', text: '' } }).ok, true);
  const a2 = cards.find((c) => c.id === a.card.id);
  assert.deepEqual([a2.x, a2.y, a2.content.title], [1, 1, 'A2']);          // position cannot be changed through update
  assert.equal(m.updateCard(a.card.id, { width: 12 }).ok, false);           // would overlap neighbour -> rejected
  assert.equal(cards.find((c) => c.id === a.card.id).width, 3);
  assert.equal(m.removeCard('nope').ok, false);
  assert.equal(m.removeCard(a.card.id).ok, true);
  assert.equal(cards.length, 1);
  assert.deepEqual(commits, ['add', 'add', 'replace', 'replace', 'remove']);
});
