// 舞台の切り替え・喪失、しおりの引き継ぎ、複数のタブ、保存できない端末、公開の仕組みの回帰テスト（jsdom）。実行: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const SCRIPTS = ['src/js/core.js', 'src/data/chars.js', 'src/data/stage-spec.js', 'src/data/bunpo.js', 'src/data/kiritsubo.js', 'src/data/wakamurasaki.js',
  'src/js/stage2d.js', 'src/js/games.js', 'src/js/study.js', 'src/js/ui.js', 'src/js/engine.js'];
const KEY = 'genji:v1';
const SET = { view: '2d', big: false, instant: true, ruby: true, sound: false, classroom: true };
const saveOf = (ch, last, set) => ({ v: 1, settings: Object.assign({}, SET, set), ch: ch || {}, last: last || null });
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 5));

/** before(w) は、部品を読んだあと・起動の前に呼ぶ（データや舞台を差し替える）。 */
function boot(saved, before) {
  const dom = new JSDOM('<!doctype html><html><body><div id="gj-stage"></div><div id="gj-ui"></div></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://example.test/' });
  const w = dom.window;
  if (saved) w.localStorage.setItem(KEY, typeof saved === 'string' ? saved : JSON.stringify(saved));
  w.GENJI_NO_AUTOBOOT = true;
  w.scrollTo = () => {};
  w.Element.prototype.scrollIntoView = w.Element.prototype.scrollIntoView || function () {};
  w.console.warn = () => {};
  SCRIPTS.forEach((f) => w.eval(fs.readFileSync(path.join(root, f), 'utf8')));
  if (before) before(w);
  w.GENJI.Engine.boot();
  return w;
}

/* ---------- 舞台の切り替えと喪失（3D の代わりに、呼ばれ方だけを記録する舞台を置く） ---------- */
function fake3D(w, over) {
  const F = w.GENJI.Stage3D = Object.assign({
    calls: [], opts: null, q: null, acts: [],
    supported: () => true,
    mount(el, opts) { F.calls.push('mount'); F.opts = opts; F.q = opts.quality; F.acts.forEach((a) => { a.dead = true; }); return true; },
    unmount() { F.calls.push('unmount'); F.acts.forEach((a) => { a.dead = true; }); },
    resize() {}, setPanel() {}, setScene() { F.calls.push('scene'); }, focus() {}, speak() {}, pose() {}, fx() {}, arrows() {},
    setQuality(q) { if (q === F.q) return undefined; F.unmount(); if (F.mount(null, Object.assign({}, F.opts, { quality: q })) === false) return false; F.setScene(); return true; },
    activity(kind, cfg, cb) { const a = { dead: false, cb }; F.acts.push(a); return { stop() { a.dead = true; } }; }
  }, over);
  return F;
}
const gameKey = (w, g) => { const ix = w.GENJI.Engine._index(g === 'kaimami' ? 'wakamurasaki' : 'kiritsubo'); return ix.keys.find((k) => ix.map[k].n.t === 'game' && ix.map[k].n.g === g); };
async function atGame(w, g) {
  const E = w.GENJI.Engine, k = gameKey(w, g);
  E.start(g === 'kaimami' ? 'wakamurasaki' : 'kiritsubo'); await tick(400);
  E._go(k); await tick(20);
  assert.equal(E._state().node, k);
  return k;
}
const live = (F) => F.acts.filter((a) => !a.dead).length;
const press = (w, act, v) => {
  const b = w.document.createElement('button'); b.setAttribute('data-gj', act); if (v) b.setAttribute('data-v', v);
  w.document.querySelector('.gj-screen').parentNode.appendChild(b); b.click(); b.remove();
};

for (const g of ['wataru', 'kaimami']) {
  test('遊び（' + g + '）の途中で画質・見え方を替えても、遊びをやり直して続けられる', async () => {
    let F; const w = boot(saveOf({}, null, { view: '3d', quality: 'high' }), (w) => { F = fake3D(w); }), E = w.GENJI.Engine;
    const k = await atGame(w, g);
    assert.equal(live(F), 1);
    F.acts[0].cb.meter({ kehai: 1, soshiri: 1 });
    const meters = JSON.stringify(E._state().meters);
    press(w, 'quality', 'high');
    assert.equal(live(F), 1, '同じ画質を押しても止まらない'); assert.equal(F.acts.length, 1);
    press(w, 'quality', 'std');
    assert.equal(live(F), 1, '画質を替えたら、新しい舞台で遊びが始まっている'); assert.equal(F.acts.length, 2);
    F.acts[1].cb.meter({ kehai: 1, soshiri: 1 });
    assert.equal(JSON.stringify(E._state().meters), meters, 'やり直しでメーターを二重に数えない');
    F.acts[0].cb.done({ ok: true });
    assert.equal(E._state().node, k, '止めた遊びの「終わり」では進まない');
    press(w, 'view', '2d'); await tick(5);
    assert.equal(E.stageName(), '絵巻（軽量）');
    assert.ok(w.GENJI.Stage2D._state.act, '絵巻の遊びが始まっている');
    assert.ok(/^(game|actsay)$/.test(E._mode())); assert.equal(E._state().node, k);
  });
  test('遊び（' + g + '）の途中で 3D が失われたら、絵巻の遊びでやり直す', async () => {
    let F; const w = boot(saveOf({}, null, { view: '3d' }), (w) => { F = fake3D(w); }), E = w.GENJI.Engine;
    const k = await atGame(w, g);
    F.opts.onLost();
    assert.equal(E.stageName(), '絵巻（軽量）');
    assert.ok(w.GENJI.Stage2D._state.act, '絵巻の遊びが始まっている');
    assert.equal(E._state().node, k);
    assert.match(w.document.querySelector('.gj-toast').textContent, /絵巻/);
  });
}

test('3D を作れない端末では、始めから絵巻で出る（無地のままにしない）', () => {
  const w = boot(saveOf({}, null, { view: '3d' }), (w) => fake3D(w, { mount: () => false }));
  assert.equal(w.GENJI.Engine.stageName(), '絵巻（軽量）');
  assert.ok(w.document.querySelector('#gj-stage .gj-s2'));
});

test('画質を替えて 3D を作り直せなかったら、絵巻に落とす', async () => {
  let F; const w = boot(saveOf({}, null, { view: '3d', quality: 'high' }), (w) => { F = fake3D(w); });
  w.GENJI.Engine.start('kiritsubo'); await tick(400);
  F.mount = () => false;
  press(w, 'quality', 'lite');
  assert.equal(w.GENJI.Engine.stageName(), '絵巻（軽量）');
  assert.ok(w.document.querySelector('#gj-stage .gj-s2'));
});
