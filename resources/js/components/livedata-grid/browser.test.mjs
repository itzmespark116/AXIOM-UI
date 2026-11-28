// Real-browser interaction tests (Chromium via Playwright).
// Run: node browser.test.mjs      (needs `npm i playwright` + a Chromium install)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// ===== PATHS (edit here) =====
const SERVE_ROOT = path.resolve(import.meta.dirname, '../../../..');   // the frontend/ folder
const HARNESS_PATH = '/resources/js/components/livedata-grid/harness.html';
// =============================

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const file = path.join(SERVE_ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(SERVE_ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}${HARNESS_PATH}`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));

const results = [];
async function t(name, fn) {
  try { await fn(); results.push([true, name]); }
  catch (e) { results.push([false, name, e.message.split('\n')[0]]); }
}

const C = (id, x, y, width, height, extra = {}) => ({ id, type: 'custom', x, y, width, height, content: { title: id, text: `body ${id}` }, ...extra });
const P = (id, x, y, width, height, pid) => ({ id, type: 'parameter', pid, x, y, width, height });
const boot = async (cards, size) => { await page.evaluate(([c, s]) => window.__ld.boot(c, s), [cards, size]); };
const commits = () => page.evaluate(() => window.__ld.commits);
const layout = () => page.evaluate(() => window.__ld.api.getCards().map((c) => ({ id: c.id, x: c.x, y: c.y, width: c.width, height: c.height })));
const pos = async (id) => (await layout()).find((c) => c.id === id);
const warns = () => page.evaluate(() => window.__ld.warns);

// geometry computed independently of the code under test: from the grid element's own box + the CSS gap/row height
async function cellCenter(x, y, w = 1, h = 1) {
  return page.evaluate(([x, y, w, h]) => {
    const g = document.querySelector('.livedata-grid'); const r = g.getBoundingClientRect();
    const cs = getComputedStyle(g); const gap = parseFloat(cs.columnGap); const rowH = parseFloat(getComputedStyle(g).gridTemplateRows.split(' ')[0]);
    const cols = Number(cs.getPropertyValue('--ld-columns'));
    const cw = (g.clientWidth - gap * (cols - 1)) / cols;
    return { x: r.left + (x - 1) * (cw + gap) + (w * cw + (w - 1) * gap) / 2, y: r.top + (y - 1) * (rowH + gap) + (h * rowH + (h - 1) * gap) / 2 };
  }, [x, y, w, h]);
}
const bodyOf = (id) => `[data-card-id="${id}"] .livedata-card__content`;
const headerOf = (id) => `[data-card-id="${id}"] .livedata-card__header`;
async function box(sel) { return (await page.locator(sel).boundingBox()); }
async function dragTo(fromSel, to, { release = true, steps = 12 } = {}) {
  const b = await box(fromSel);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  if (release) await page.mouse.up();
}
const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

await page.goto(url);
await page.waitForFunction(() => window.__ready === true);

const base = () => [C('A', 1, 1, 3, 2), C('B', 4, 1, 3, 2), P('P1', 7, 1, 3, 2, '0C'), C('D', 1, 3, 3, 2)];

// ---------- initialisation ----------
await t('init: cards render with CSS grid placement from layout data', async () => {
  await boot(base());
  const s = await page.evaluate(() => [...document.querySelectorAll('.livedata-card')].map((e) => [e.dataset.cardId, e.dataset.cardType, e.style.gridColumn, e.style.gridRow]));
  assert.deepEqual(s.find((c) => c[0] === 'A'), ['A', 'custom', '1 / span 3', '1 / span 2']);
  assert.deepEqual(s.find((c) => c[0] === 'P1'), ['P1', 'parameter', '7 / span 3', '1 / span 2']);
  assert.equal(s.length, 4);
});
await t('init: grid uses configured columns/rows (CSS vars) and real geometry matches', async () => {
  await boot(base(), { columns: 8, rows: 6 });
  const v = await page.evaluate(() => { const g = document.querySelector('.livedata-grid'); const cs = getComputedStyle(g); return [cs.getPropertyValue('--ld-columns'), cs.getPropertyValue('--ld-rows').trim(), cs.gridTemplateColumns.split(' ').length]; });
  assert.deepEqual(v.map(String), ['8', '6', '8']);
  const a = await box('[data-card-id="A"]'), b = await box('[data-card-id="B"]');
  assert.ok(Math.abs(b.x - (a.x + a.width + 12)) < 1.5, 'B starts one gap after A'); // adjacent cells, 12px gap
});
await t('init: overlapping saved cards are relocated, none overlap', async () => {
  await boot([C('A', 1, 1, 3, 2), C('B', 2, 1, 3, 2), C('C', 20, 1, 3, 2)]);
  const l = await layout();
  assert.equal(l.length, 3);
  const bad = await page.evaluate(() => { const r = [...document.querySelectorAll('.livedata-card')].map((e) => e.getBoundingClientRect()); for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i].left < r[j].right - 0.5 && r[j].left < r[i].right - 0.5 && r[i].top < r[j].bottom - 0.5 && r[j].top < r[i].bottom - 0.5) return true; return false; });
  assert.equal(bad, false);
  assert.equal((await commits()).length, 0, 'relocation must not trigger a save');
});

// ---------- drag + swap ----------
await t('drag: nothing is committed while moving; swap committed once on release', async () => {
  await boot(base());
  const target = await cellCenter(4, 1, 3, 2);
  await dragTo(bodyOf('A'), target, { release: false });
  await settle();
  assert.equal((await commits()).length, 0, 'no commit mid-drag');
  assert.equal(await page.locator('[data-card-id="A"].is-dragging').count(), 1);
  assert.equal(await page.locator('[data-card-id="B"].is-drop-target').count(), 1);
  assert.equal(await page.locator('.livedata-drop-preview:not([hidden])').count(), 1);
  await page.mouse.up();
  await settle();
  const c = await commits();
  assert.equal(c.length, 1); assert.equal(c[0].reason, 'move');
  const A = await pos('A'), B = await pos('B');
  assert.deepEqual([A.x, A.y, A.width, A.height], [4, 1, 3, 2]);
  assert.deepEqual([B.x, B.y, B.width, B.height], [1, 1, 3, 2]);
  assert.equal(await page.locator('.is-dragging, .is-drop-target').count(), 0, 'visual state cleaned up');
  assert.equal(await page.locator('.livedata-drop-preview:not([hidden])').count(), 0);
});
await t('drag: header is also a drag surface', async () => {
  await boot(base());
  await dragTo(headerOf('A'), await cellCenter(4, 1, 3, 2));
  await settle();
  assert.equal((await pos('A')).x, 4);
});
await t('drag: move into free space', async () => {
  await boot(base());
  await dragTo(bodyOf('A'), await cellCenter(1, 8, 3, 2));
  await settle();
  const A = await pos('A');
  assert.ok(A.y >= 7 && A.y <= 8 && A.x === 1, JSON.stringify(A)); // grab offset keeps card under pointer
  assert.equal((await commits()).length, 1);
});
await t('drag: swapping cards of different sizes keeps each size', async () => {
  await boot([C('A', 1, 1, 2, 2), C('B', 5, 1, 4, 3)]);
  await dragTo(bodyOf('A'), await cellCenter(5, 1, 4, 3));
  await settle();
  const A = await pos('A'), B = await pos('B');
  assert.deepEqual([A.x, A.y, A.width, A.height], [5, 1, 2, 2]);
  assert.deepEqual([B.x, B.y, B.width, B.height], [1, 1, 4, 3]);
});
await t('drag: invalid swap is rejected and layout is untouched', async () => {
  await boot([C('A', 1, 1, 6, 2), C('B', 11, 1, 2, 2)]);
  const before = await layout();
  await dragTo(bodyOf('A'), await cellCenter(11, 1, 2, 2), { release: false });
  await settle();
  assert.equal(await page.locator('.livedata-drop-preview.is-invalid:not([hidden])').count(), 1, 'preview flags invalid');
  await page.mouse.up(); await settle();
  assert.deepEqual(await layout(), before);
  assert.equal((await commits()).length, 0);
  assert.ok((await warns()).some((w) => w.includes('Move rejected')));
});
await t('drag: Escape cancels and restores', async () => {
  await boot(base());
  const before = await layout();
  await dragTo(bodyOf('A'), await cellCenter(4, 1, 3, 2), { release: false });
  await page.keyboard.press('Escape'); await page.mouse.up(); await settle();
  assert.deepEqual(await layout(), before);
  assert.equal((await commits()).length, 0);
  assert.equal(await page.locator('.is-dragging').count(), 0);
  assert.equal(await page.evaluate(() => document.querySelector('[data-card-id="A"]').style.transform), '');
});
await t('drag: pointercancel cancels and restores', async () => {
  await boot(base());
  const before = await layout();
  await dragTo(bodyOf('A'), await cellCenter(4, 1, 3, 2), { release: false });
  await page.evaluate(() => document.querySelector('.livedata-grid').dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, isPrimary: true, bubbles: true })));
  await settle();
  assert.deepEqual(await layout(), before);
  assert.equal((await commits()).length, 0);
  assert.equal(await page.locator('.is-dragging').count(), 0);
  await page.mouse.up();
  assert.equal((await commits()).length, 0, 'a late pointerup after cancel commits nothing');
});
await t('drag: a plain click (no movement) does not drag or commit', async () => {
  await boot(base());
  await page.locator(bodyOf('A')).click();
  await settle();
  assert.equal((await commits()).length, 0);
});
await t('drag: interactive elements do not start a drag; input stays usable', async () => {
  await boot(base());
  const before = await layout();
  const input = page.locator('[data-card-id="P1"] input.probe');
  await input.click(); await page.keyboard.type('hello');
  assert.equal(await input.inputValue(), 'hello');
  const b = await input.boundingBox();
  await page.mouse.move(b.x + 5, b.y + 5); await page.mouse.down();
  await page.mouse.move(b.x + 300, b.y + 300, { steps: 8 });
  assert.equal(await page.locator('.is-dragging').count(), 0, 'no drag from input');
  await page.mouse.up();
  assert.deepEqual(await layout(), before);
  // remove button: press + drag away must not drag
  const rb = await page.locator('[data-card-id="A"] [data-action="remove"]').boundingBox();
  await page.mouse.move(rb.x + 5, rb.y + 5); await page.mouse.down();
  await page.mouse.move(rb.x + 400, rb.y + 300, { steps: 8 });
  assert.equal(await page.locator('.is-dragging').count(), 0, 'no drag from button');
  await page.mouse.up();
  assert.deepEqual(await layout(), before);
});
await t('controls: remove button removes the card and commits', async () => {
  await boot(base());
  await page.locator('[data-card-id="B"] [data-action="remove"]').click();
  await settle();
  assert.equal(await page.locator('[data-card-id="B"]').count(), 0);
  assert.deepEqual((await layout()).map((c) => c.id).sort(), ['A', 'D', 'P1']);
  assert.equal((await commits()).at(-1).reason, 'remove');
});
await t('drag works after the page is scrolled', async () => {
  await page.evaluate(() => { document.getElementById('spacer').style.height = '900px'; });
  await boot(base());
  await page.evaluate(() => window.scrollTo(0, 880));
  await settle();
  const a = await box(bodyOf('A'));
  assert.ok(a && a.y < 800, 'card visible after scroll');
  await dragTo(bodyOf('A'), await cellCenter(4, 1, 3, 2));
  await settle();
  assert.equal((await pos('A')).x, 4);
  assert.equal((await pos('B')).x, 1);
  await page.evaluate(() => { document.getElementById('spacer').style.height = '0'; window.scrollTo(0, 0); });
});

// ---------- resize ----------
const handleOf = (id) => `[data-card-id="${id}"] [data-resize-handle]`;
await t('resize: grid-cell increments, preview during, single commit after', async () => {
  await boot([C('A', 1, 1, 3, 2), C('B', 8, 1, 3, 2)]);
  const hb = await box(handleOf('A'));
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.mouse.down();
  const to = await cellCenter(5, 3);   // bottom-right cell = (5,3) -> 5x3
  await page.mouse.move(to.x, to.y, { steps: 10 }); await settle();
  assert.equal((await commits()).length, 0);
  assert.equal(await page.locator('.livedata-drop-preview:not([hidden])').count(), 1);
  await page.mouse.up(); await settle();
  const A = await pos('A');
  assert.deepEqual([A.width, A.height], [5, 3]);
  assert.equal((await commits()).length, 1); assert.equal((await commits())[0].reason, 'resize');
  assert.deepEqual(await pos('B'), { id: 'B', x: 8, y: 1, width: 3, height: 2 }, 'others unaffected');
});
await t('resize: into a neighbour is rejected and size restored', async () => {
  await boot([C('A', 1, 1, 3, 2), C('B', 5, 1, 3, 2)]);
  const hb = await box(handleOf('A'));
  await page.mouse.move(hb.x + 8, hb.y + 8); await page.mouse.down();
  const to = await cellCenter(6, 2);
  await page.mouse.move(to.x, to.y, { steps: 10 }); await settle();
  assert.equal(await page.locator('.livedata-drop-preview.is-invalid:not([hidden])').count(), 1);
  await page.mouse.up(); await settle();
  assert.deepEqual([(await pos('A')).width, (await pos('A')).height], [3, 2]);
  assert.equal((await commits()).length, 0);
});
await t('resize: minimum size respected; cannot leave the grid on the right', async () => {
  await boot([C('A', 9, 3, 3, 3)]);
  let hb = await box(handleOf('A'));
  await page.mouse.move(hb.x + 8, hb.y + 8); await page.mouse.down();
  const tiny = await cellCenter(9, 3);
  await page.mouse.move(tiny.x - 200, tiny.y - 200, { steps: 8 }); await page.mouse.up(); await settle();
  let A = await pos('A');
  assert.deepEqual([A.width, A.height], [2, 1], 'clamped to type minimum 2x1');
  hb = await box(handleOf('A'));
  await page.mouse.move(hb.x + 8, hb.y + 8); await page.mouse.down();
  await page.mouse.move(1190, hb.y + 8, { steps: 8 }); await page.mouse.up(); await settle();
  A = await pos('A');
  assert.ok(A.x + A.width - 1 <= 12, `inside grid: ${JSON.stringify(A)}`);
});
await t('resize: grid extends vertically past configured rows', async () => {
  await boot([C('A', 1, 5, 3, 2)], { columns: 12, rows: 6 });
  const hb = await box(handleOf('A'));
  await page.mouse.move(hb.x + 8, hb.y + 8); await page.mouse.down();
  const to = await cellCenter(3, 9);   // below row 6
  await page.mouse.move(to.x, to.y, { steps: 12 }); await settle();
  await page.mouse.up(); await settle();
  const A = await pos('A');
  assert.ok(A.y + A.height - 1 >= 9, JSON.stringify(A));
  const rows = await page.evaluate(() => getComputedStyle(document.querySelector('.livedata-grid')).getPropertyValue('--ld-rows').trim());
  assert.ok(Number(rows) >= 9, `rows var grew to ${rows}`);
  const r = await page.evaluate(() => { const g = document.querySelector('.livedata-grid').getBoundingClientRect(), c = document.querySelector('.livedata-card').getBoundingClientRect(); return c.bottom <= g.bottom + 1; });
  assert.ok(r, 'card inside grid box');
});
await t('resize: Escape cancels', async () => {
  await boot([C('A', 1, 1, 3, 2)]);
  const hb = await box(handleOf('A'));
  await page.mouse.move(hb.x + 8, hb.y + 8); await page.mouse.down();
  const to = await cellCenter(6, 4);
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.keyboard.press('Escape'); await page.mouse.up(); await settle();
  assert.deepEqual([(await pos('A')).width, (await pos('A')).height], [3, 2]);
  assert.equal((await commits()).length, 0);
});
await t('resize handle does not start a drag', async () => {
  await boot([C('A', 1, 1, 3, 2)]);
  const hb = await box(handleOf('A'));
  await page.mouse.move(hb.x + 8, hb.y + 8); await page.mouse.down();
  await page.mouse.move(hb.x + 120, hb.y + 120, { steps: 6 });
  assert.equal(await page.locator('.is-dragging').count(), 0);
  await page.mouse.up();
});

// ---------- card management / growth ----------
await t('add: first free slot, grid grows, DOM cards never overlap', async () => {
  await boot([], { columns: 12, rows: 4 });
  const sizes = [[3, 2], [2, 1], [4, 3], [1, 1]];
  for (let i = 0; i < 40; i++) {
    const [w, h] = sizes[i % 4];
    const r = await page.evaluate(([w, h, i]) => window.__ld.api.addCard({ type: 'custom', width: Math.max(w, 2), height: h, content: { title: 'n' + i, text: '' } }).ok, [w, h, i]);
    assert.equal(r, true);
  }
  const n = await page.locator('.livedata-card').count();
  assert.equal(n, 40);
  const overlap = await page.evaluate(() => { const r = [...document.querySelectorAll('.livedata-card')].map((e) => e.getBoundingClientRect()); for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i].left < r[j].right - 0.5 && r[j].left < r[i].right - 0.5 && r[i].top < r[j].bottom - 0.5 && r[j].top < r[i].bottom - 0.5) return true; return false; });
  assert.equal(overlap, false);
  const rows = await page.evaluate(() => Number(getComputedStyle(document.querySelector('.livedata-grid')).getPropertyValue('--ld-rows')));
  assert.ok(rows > 4);
  const ids = await page.evaluate(() => window.__ld.api.getCards().map((c) => c.id));
  assert.equal(new Set(ids).size, 40);
});
await t('add: rejected cleanly for bad definitions', async () => {
  await boot([]);
  const r = await page.evaluate(() => [window.__ld.api.addCard({ type: 'parameter' }).ok, window.__ld.api.addCard({ type: 'nope' }).ok, window.__ld.api.addCard({ type: 'custom', content: {}, width: 99 }).ok]);
  assert.deepEqual(r, [false, false, false]);
  assert.equal((await commits()).length, 0);
});
await t('same PID on several cards: ids stay unique and independent of the PID', async () => {
  await boot([]);
  const ids = await page.evaluate(() => [1, 2, 3].map(() => window.__ld.api.addCard({ type: 'parameter', pid: '0C' }).card.id));
  assert.equal(new Set(ids).size, 3);
  assert.ok(ids.every((i) => i !== '0C'));
});

// ---------- live updates ----------
await t('live update: updates one card in place; moving/resizing keeps the same DOM node and update still works', async () => {
  await boot([P('P1', 1, 1, 3, 2, '0C'), C('B', 4, 1, 3, 2)]);
  await page.evaluate(() => { window.__nodeP = document.querySelector('[data-card-id="P1"]'); window.__nodeB = document.querySelector('[data-card-id="B"]'); window.__ld.api.getRecord('P1').update('3200 rpm'); });
  assert.equal(await page.locator('[data-card-id="P1"] .val').textContent(), '3200 rpm');
  assert.equal(await page.locator('[data-card-id="B"] .livedata-card__content').textContent(), 'body B');
  await dragTo(bodyOf('P1'), await cellCenter(4, 1, 3, 2)); await settle();
  assert.equal((await pos('P1')).x, 4);
  const same = await page.evaluate(() => window.__nodeP === document.querySelector('[data-card-id="P1"]') && window.__nodeB === document.querySelector('[data-card-id="B"]'));
  assert.ok(same, 'DOM nodes preserved across a swap');
  await page.evaluate(() => window.__ld.api.getRecord('P1').update('4100 rpm'));
  assert.equal(await page.locator('[data-card-id="P1"] .val').textContent(), '4100 rpm', 'value survives the move');
});
await t('live update: high-frequency updates during a drag do not disturb the drag, and nothing else is rebuilt', async () => {
  await boot([P('P1', 1, 1, 3, 2, '0C'), P('P2', 4, 1, 3, 2, '0D'), C('B', 7, 1, 3, 2)]);
  await page.evaluate(() => { window.__nodes = [...document.querySelectorAll('.livedata-card')]; window.__n = 0;
    window.__timer = setInterval(() => { window.__n++; window.__ld.api.getRecord('P1').update('v' + window.__n); window.__ld.api.getRecord('P2').update('w' + window.__n); }, 5); });
  await dragTo(bodyOf('B'), await cellCenter(1, 1, 3, 2), { steps: 25 });
  await settle();
  const n = await page.evaluate(() => { clearInterval(window.__timer); return window.__n; });
  assert.ok(n > 20, `updates ran (${n})`);
  const B = await pos('B'), P1 = await pos('P1');
  assert.deepEqual([B.x, P1.x], [1, 7], 'swap completed under load');
  const same = await page.evaluate(() => window.__nodes.every((n, i) => n === [...document.querySelectorAll('.livedata-card')].find((e) => e.dataset.cardId === n.dataset.cardId)));
  assert.ok(same, 'no card rebuilt by telemetry');
  assert.equal((await commits()).length, 1, 'telemetry caused no commits');
});

// ---------- replace ----------
await t('replace: swaps content in place; other cards untouched', async () => {
  await boot([P('P1', 1, 1, 3, 2, '0C'), C('B', 4, 1, 3, 2)]);
  await page.evaluate(() => { window.__nodeB = document.querySelector('[data-card-id="B"]'); });
  const r = await page.evaluate(() => window.__ld.api.replaceCard('P1', { type: 'custom', content: { title: 'Now custom', text: 'x' } }).ok);
  assert.equal(r, true);
  assert.equal(await page.locator('[data-card-id="P1"] .livedata-card__title').textContent(), 'Now custom');
  assert.equal(await page.evaluate(() => window.__nodeB === document.querySelector('[data-card-id="B"]')), true);
  assert.equal((await commits()).at(-1).reason, 'replace');
});

// ---------- safe content ----------
await t('custom card content is inert text (no HTML execution)', async () => {
  await boot([C('X', 1, 1, 3, 2, { content: { title: '<img src=x onerror="window.__pwn=1">', text: '<script>window.__pwn=1</script><b>bold</b>', items: ['<i>i</i>'] } })]);
  await settle();
  assert.equal(await page.evaluate(() => window.__pwn), undefined);
  assert.equal(await page.locator('[data-card-id="X"] b, [data-card-id="X"] img, [data-card-id="X"] script, [data-card-id="X"] i').count(), 0);
  assert.ok((await page.locator('[data-card-id="X"] .livedata-card__content').textContent()).includes('<b>bold</b>'));
});
await t('one card with a failing/unknown printer does not break the others', async () => {
  await boot([C('A', 1, 1, 3, 2), { id: 'W', type: 'weird', x: 4, y: 1, width: 3, height: 2 }, C('B', 7, 1, 3, 2)]);
  assert.equal(await page.locator('.livedata-card').count(), 3);
  assert.equal(await page.locator('[data-card-id="W"] .livedata-card__error').count(), 1);
  assert.equal(await page.locator('[data-card-id="B"] .livedata-card__error').count(), 0);
});

// ---------- mobile ----------
await t('mobile: single column, desktop data untouched, no drag/resize; desktop restored', async () => {
  await boot(base());
  const desktopData = await layout();
  const desktopBoxes = await page.evaluate(() => [...document.querySelectorAll('.livedata-card')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.cardId, Math.round(r.left), Math.round(r.top)]; }));
  await page.setViewportSize({ width: 500, height: 800 });
  await settle();
  const m = await page.evaluate(() => [...document.querySelectorAll('.livedata-card')].map((e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: r.top, w: Math.round(r.width) }; }));
  assert.ok(m.every((c) => c.l === m[0].l && c.w === m[0].w), 'all cards share left edge and width');
  assert.ok(m.every((c, i) => i === 0 || c.t > m[i - 1].t), 'stacked top to bottom');
  assert.ok(m[0].w > 400, 'full width');
  assert.deepEqual(await layout(), desktopData, 'saved coordinates unchanged');
  assert.equal(await page.locator('[data-resize-handle]').first().isVisible(), false);
  // drag attempt does nothing on mobile
  await dragTo(bodyOf('A'), { x: 250, y: 600 });
  assert.equal(await page.locator('.is-dragging').count(), 0);
  assert.deepEqual(await layout(), desktopData);
  assert.equal((await commits()).length, 0);
  await page.setViewportSize({ width: 1200, height: 800 });
  await settle();
  const back = await page.evaluate(() => [...document.querySelectorAll('.livedata-card')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.cardId, Math.round(r.left), Math.round(r.top)]; }));
  assert.deepEqual(back, desktopBoxes, 'desktop arrangement restored');
});

await browser.close();
server.close();

let failed = 0;
for (const [ok, name, err] of results) { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${err ? '\n        ' + err : ''}`); }
if (pageErrors.length) { failed++; console.log('PAGE ERRORS:', pageErrors); }
console.log(`\n${results.length - failed + (pageErrors.length ? 1 : 0)}/${results.length} passed`);
process.exit(failed ? 1 : 0);
