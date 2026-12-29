// 舞台の切り替え・喪失、しおりの引き継ぎ、複数のタブ、保存できない端末、公開の仕組みの回帰テスト（jsdom）。実行: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const SCRIPTS = ['src/js/core.js', 'src/data/chars.js', 'src/data/stage-spec.js', 'src/data/bunpo.js', 'src/data/kiritsubo.js', 'src/data/wakamurasaki.js', 'src/data/old-marks.js',
  'src/js/stage2d.js', 'src/js/games.js', 'src/js/study.js', 'src/js/ui.js', 'src/js/saves.js', 'src/js/engine.js'];
const KEY = 'genji:v1';
const SET = { view: '2d', big: false, instant: true, ruby: true, sound: false, classroom: true };
const saveOf = (ch, last, set) => ({ v: 1, settings: Object.assign({}, SET, set), ch: ch || {}, last: last || null });
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 5));

const opened = [];
test.after(() => opened.forEach((w) => w.close()));   // 3D の印を書き直す時計などが残ると、いつまでも終わらない
/** before(w) は、部品を読んだあと・起動の前に呼ぶ（データや舞台を差し替える）。 */
function boot(saved, before, store) {
  const dom = new JSDOM('<!doctype html><html><body><div id="gj-stage"></div><div id="gj-ui"></div></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://example.test/' });
  const w = dom.window; opened.push(w);
  if (store) Object.defineProperty(w, 'localStorage', { get: () => store });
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
  E.start(g === 'kaimami' ? 'wakamurasaki' : 'kiritsubo', E._index(g === 'kaimami' ? 'wakamurasaki' : 'kiritsubo').map[k].act.id); await tick(400);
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

/* ---------- 版が上がって節が増減したときの、しおりと読み違えた問い ---------- */
const nodeAt = (w, ch, key) => w.GENJI.Engine._index(ch).map[key].n;
const textOf = (n) => n && (n.x || n.q || n.g);
const plainSay = (i) => ({ w: null, x: 'あとから足した地の文' + i });
/** 段 act の id のない問いを一つ読み違え、その次の文まで進めた記録を作る。 */
function makeSave(id, act) {
  const w = boot(saveOf()), E = w.GENJI.Engine, ix = E._index(id);
  const qs = ix.keys.filter((k) => ix.map[k].act.id === act && ix.map[k].n.t === 'ask' && !ix.map[k].n.id && ix.map[k].n.o.some((o) => o.ok));
  assert.ok(qs.length >= 2, act + ' に id のない問いがある');
  const q = qs[1];
  E.start(id, act); E._go(q); E.pick(ix.map[q].n.o.findIndex((o) => !o.ok));
  assert.equal(E._state().phase.kind, 'retry');
  const saved = JSON.parse(w.localStorage.getItem(KEY));
  assert.equal(saved.ch[id].missed[q], 1);
  return { saved, q, text: ix.map[q].n.q, ix };
}
const bare = (saved, id) => { const s = JSON.parse(JSON.stringify(saved)); delete s.ch[id].save.mark; delete s.ch[id].fp; return s; };
const grow = (id, act) => (w) => { const a = w.GENJI.chapters[id].acts.find((x) => x.id === act); a.nodes.splice(2, 0, plainSay(1), plainSay(2)); };

for (const [id, act] of [['kiritsubo', 'k2'], ['wakamurasaki', 'w1']]) {
  test(id + '：段の途中に節が増えても、しおりは同じ問いを指し、復習にも同じ問いが出る', () => {
    const { saved, q, text } = makeSave(id, act);
    const w = boot(saved, grow(id, act)), E = w.GENJI.Engine;
    assert.notEqual(nodeAt(w, id, q).q, text, '番号のままなら、別の節を指してしまう版');
    const c = E._meta().ch[id], key = Object.keys(c.missed)[0];
    assert.equal(nodeAt(w, id, key).q, text); assert.equal(c.missed[key], 1); assert.deepEqual(Object.keys(c.fp), [key]);
    E.continueSave(id);
    return tick(20).then(() => { assert.equal(E._cur().q, text); assert.equal(E._state().phase.kind, 'retry', '一度目のヒントの続きから'); assert.equal(E._mode(), 'ask'); });
  });
  test(id + '：指紋の無い古い記録も、前の版の番号表で読み替える。表が無ければ番号のまま開ける', async () => {
    const { saved, q, text, ix } = makeSave(id, act), old = bare(saved, id);
    const w = boot(old, (w) => {
      const S = w.GENJI.Saves; w.GENJI.oldMarks = { [id]: {} };
      w.GENJI.chapters[id].acts.forEach((a) => { w.GENJI.oldMarks[id][a.id] = a.nodes.map(S.mark).join(' '); });
      grow(id, act)(w);
    });
    const c = w.GENJI.Engine._meta().ch[id];
    assert.equal(nodeAt(w, id, c.save.node).q, text); assert.equal(nodeAt(w, id, Object.keys(c.missed)[0]).q, text);
    const w2 = boot(old, (w) => { delete w.GENJI.oldMarks; }), E2 = w2.GENJI.Engine;
    assert.equal(E2._meta().ch[id].save.node, q);
    E2.continueSave(id); await tick(20); assert.equal(E2._cur().q, text);
  });
}

test('しおりの節の文が書き直され、前に節が増えても、前後の節から同じ所を探し当てる', () => {
  const { saved, q } = makeSave('kiritsubo', 'k2');
  const w = boot(saved, (w) => { const a = w.GENJI.chapters.kiritsubo.acts.find((x) => x.id === 'k2'), n = a.nodes[+q.split('#')[1]]; n.q = 'まったく書き直した問いの文'; n.o = n.o.map((o) => Object.assign({}, o, { x: '別の' + (o.x || o.c), c: undefined })); grow('kiritsubo', 'k2')(w); });
  const c = w.GENJI.Engine._meta().ch.kiritsubo;
  assert.equal(nodeAt(w, 'kiritsubo', c.save.node).q, 'まったく書き直した問いの文');
  assert.deepEqual(Object.keys(c.missed), [], '問いも選択肢も変わったら別の問い：復習から外す');
});

test('答えたあとの行き先も、いまの並びで取り直す', async () => {
  const w0 = boot(saveOf()), E0 = w0.GENJI.Engine, ix = E0._index('kiritsubo');
  const q = ix.keys.find((k) => { const n = ix.map[k].n; return ix.map[k].act.id === 'k2' && n.t === 'ask' && !n.id && n.o.some((o) => o.ok && !o.r && !o.go); });
  E0.start('kiritsubo', 'k2'); E0._go(q); E0.pick(ix.map[q].n.o.findIndex((o) => o.ok));
  assert.equal(E0._mode(), 'feedback');
  const want = textOf(ix.map[E0._state().phase.after].n), saved = JSON.parse(w0.localStorage.getItem(KEY));
  const w = boot(saved, grow('kiritsubo', 'k2')), E = w.GENJI.Engine;
  E.continueSave('kiritsubo'); await tick(20);
  assert.equal(E._mode(), 'feedback');
  assert.equal(textOf(nodeAt(w, 'kiritsubo', E._state().phase.after)), want);
});

test('番号表：公開していた版の番号が、いまの帖の節に読み替えられる', () => {
  const w = boot(saveOf()), G = w.GENJI, S = G.Saves;
  for (const id of ['kiritsubo', 'wakamurasaki']) {
    const ix = G.Engine._index(id), now = new Set(Object.values(S.marks(ix)).map((m) => m.slice(0, 5)));
    let kept = 0, right = 0;
    Object.entries(G.oldMarks[id]).forEach(([act, s]) => s.split(' ').forEach((m, i) => {
      const to = S.find(ix, act + '#' + i, null);
      assert.ok(to && ix.map[to], id + ' ' + act + '#' + i + ' の行き先がある');
      if (now.has(m.slice(0, 5)) && !ix.map[act + '#' + i]?.n.id) { kept++; if (S.marks(ix)[to].slice(0, 5) === m.slice(0, 5)) right++; }
    }));
    assert.ok(kept > 50, '文の残っている節がある');
    assert.equal(right, kept, id + '：文が残っている節は、すべて同じ文の節へ');
  }
});

/* ---------- 複数のタブ ---------- */
const sharedStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };
const read = (s) => JSON.parse(s.getItem(KEY));
const say = (w, act, i) => { const ix = w.GENJI.Engine._index(act[0] === 'k' ? 'kiritsubo' : 'wakamurasaki'); return ix.keys.filter((k) => ix.map[k].act.id === act && (ix.map[k].n.t || 'say') === 'say')[i]; };

test('2 枚のタブ：置いてあった古いタブを閉じても、先に進めた記録を戻さない', async () => {
  const store = sharedStore(), a = boot(saveOf(), null, store), A = a.GENJI.Engine;
  A.start('kiritsubo', 'k1'); await tick(400); A._go(say(a, 'k1', 1));
  const b = boot(null, null, store), B = b.GENJI.Engine;
  B.continueSave('kiritsubo'); await tick(20);
  B._state().act = 'k4'; B._go(say(b, 'k5', 0));   // k4 を読み終えて k5 へ
  const at = B._state().node; assert.equal(read(store).ch.kiritsubo.save.node, at); assert.equal(read(store).ch.kiritsubo.cleared.k4, 1);
  a.dispatchEvent(new a.Event('pagehide'));
  assert.equal(read(store).ch.kiritsubo.save.node, at, 'しおりは進めた方のまま');
  assert.equal(read(store).ch.kiritsubo.cleared.k4, 1, '読了も消えない');
  a.dispatchEvent(new a.StorageEvent('storage', { key: KEY }));
  assert.match(a.document.querySelector('.gj-toast').textContent, /別のタブ/, '古いタブに知らせる');
  A.title();
  assert.equal(read(store).ch.kiritsubo.save.node, at, '表紙へ戻っても戻さない');
  A.continueSave('kiritsubo'); await tick(20);
  assert.equal(A._state().node, at, '古いタブの「続きから」も、進めた所から');
  A._go(say(a, 'k5', 1));
  assert.equal(read(store).ch.kiritsubo.save.node, say(a, 'k5', 1), '読み進めたタブのしおりが残る');
});

test('2 枚のタブ：別の帖を並行して読んでも、どちらの記録も残る。読解の数は足し合わせる', async () => {
  const store = sharedStore(), a = boot(saveOf(), null, store), b = boot(null, null, store), A = a.GENJI.Engine, B = b.GENJI.Engine;
  A.start('kiritsubo', 'k1'); B.start('wakamurasaki', 'w1'); await tick(400);
  A._go(say(a, 'k1', 1)); B._go(say(b, 'w1', 1)); A._go(say(a, 'k1', 2));
  const m = read(store);
  assert.equal(m.ch.kiritsubo.save.node, say(a, 'k1', 2)); assert.equal(m.ch.wakamurasaki.save.node, say(b, 'w1', 1));
  const S = a.GENJI.Saves, base = { settings: {}, last: null, ch: { x: { q: 10, ok: 6, missed: { p: 1, r: 1 } } } }, C = (o) => JSON.parse(JSON.stringify(o));
  const ours = C(base), disk = C(base);
  ours.ch.x.q = 14; ours.ch.x.ok = 9; delete ours.ch.x.missed.p; disk.ch.x.q = 12; disk.ch.x.ok = 7; disk.ch.x.missed.s = 1;
  S.merge(ours, base, disk);
  assert.equal(ours.ch.x.q, 16); assert.equal(ours.ch.x.ok, 10); assert.deepEqual(Object.keys(ours.ch.x.missed).sort(), ['r', 's'], '復習で外した問いは戻らない');
});

test('記録を消したあと、ほかのタブが古い記録を書き戻さない', async () => {
  const store = sharedStore(), a = boot(saveOf({ kiritsubo: { cleared: { k0: 1 }, gen: { k01: 1 } } }), null, store), b = boot(null, null, store);
  a.GENJI.Engine.start('kiritsubo', 'k1'); await tick(400);
  press(b, 'erase'); const btn = b.document.createElement('button'); btn.setAttribute('data-gj', 'erase'); b.document.querySelector('.gj-screen').parentNode.appendChild(btn); btn.click();
  assert.deepEqual(read(store).ch, {});
  a.dispatchEvent(new a.Event('pagehide'));
  assert.ok(!(read(store).ch.kiritsubo || { cleared: {} }).cleared.k0, '消した読了は戻らない');
  assert.ok(!(read(store).ch.kiritsubo || {}).save, '進めていないタブのしおりも戻らない');
});

/* ---------- 保存できない端末 ---------- */
for (const [name, store] of [['localStorage が禁止', null], ['容量がいっぱい', Object.assign(sharedStore(), { setItem() { throw new Error('QuotaExceededError'); } })]]) {
  test('保存できない端末（' + name + '）：表紙の文と、読み始めの一度だけの知らせで伝える', async () => {
    const w = boot(null, null, store || { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } }), E = w.GENJI.Engine, d = w.document;
    assert.match(d.querySelector('.gj-title').textContent, /この端末では記録を保存できません/);
    assert.doesNotMatch(d.querySelector('.gj-title').textContent, /ブラウザにだけ保存されます/);
    const said = []; const t = w.GENJI.UI.toast; w.GENJI.UI.toast = (x) => { said.push(x); t(x); };
    E.start('kiritsubo', 'k1'); await tick(400); E._go(say(w, 'k1', 1)); E._go(say(w, 'k1', 2));
    assert.equal(said.filter((x) => /保存できません/.test(x)).length, 1);
    press(w, 'menu'); assert.match(d.querySelector('.gj-modal').textContent, /続きを保存できません/);
  });
}
test('保存できる端末では、これまでどおりの文', () => { assert.match(boot(saveOf()).document.querySelector('.gj-title').textContent, /この端末のブラウザにだけ保存されます/); });

/* ---------- 起動（index.html をそのまま読む。WebGL は無いので絵巻で出る） ---------- */
const { VirtualConsole } = require('jsdom');
async function openIndex(file, before) {
  const errors = [], vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) errors.push(e.message + (e.detail && e.detail.stack ? '\n' + e.detail.stack.slice(0, 300) : '')); });
  vc.on('error', (m) => errors.push(String(m)));
  const dom = await JSDOM.fromFile(file, { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) { w.scrollTo = () => {}; if (before) before(w); } });
  await new Promise((r) => dom.window.addEventListener('load', r));
  await tick(50);
  return { w: dom.window, errors };
}
test('index.html：3D の部品を含む全ファイルが例外なく読み込まれ、WebGL が無ければ絵巻で出て、人物データは取りに行かない', async () => {
  const { w, errors } = await openIndex(path.join(root, 'index.html')), G = w.GENJI;
  assert.deepEqual(errors, []);
  for (const k of ['Stage3D', 'Stage2D', 'S3K', 'S3F', 'S3S', 'S3A', 'S3H', 'Games', 'Study', 'UI', 'Engine', 'Saves']) assert.ok(G[k], 'GENJI.' + k + ' がある');
  assert.equal(G.Engine._mode(), 'title'); assert.equal(G.Engine.stageName(), '絵巻（軽量）');
  const hd = () => w.document.querySelector('script[src*="stage3d-hd-assets"]');
  await tick(400);
  assert.equal(hd(), null, 'WebGL の無い端末は 3.5MB を落とさない');
  // 表紙の絵が届くまでは待ち、届いたら（または始めたら）取りに行く
  const img = w.document.querySelector('.gj-cover img'); Object.defineProperty(img, 'complete', { value: false, configurable: true });
  G.S3H.soon(); await tick(30);
  assert.equal(hd(), null, '表紙の絵より先に取りに行かない');
  img.dispatchEvent(new w.Event('load'));
  assert.ok(hd(), '表紙の絵のあとに取りに行く');
  assert.ok(await G.S3H.ready()); assert.ok(G.S3H.loaded());
  w.close();
});
test('スタイル：画面の要になる部品の指定がある（空や読み込み漏れに気づく）', () => {
  const css = [...fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/<link rel="stylesheet" href="([^"?]+)/g)].map((m) => fs.readFileSync(path.join(root, m[1]), 'utf8')).join('\n');
  for (const c of ['gj-panel', 'gj-opt', 'gj-screen', 'gj-modal', 'gj-card', 'gj-nb-item', 'gj-ms-item', 'gj-book-pick', 'gj3-act', 'gj3-canvas']) assert.match(css, new RegExp('\\.' + c + '[^{};]*\\{[^}]*:'), '.' + c + ' の指定がある');
});
test('スタイル：古い Safari（iPadOS 12〜14）で画面が大きさ 0 になる書き方を使わない', () => {
  for (const f of fs.readdirSync(path.join(root, 'src/styles'))) {
    const css = fs.readFileSync(path.join(root, 'src/styles', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(css, /[;{]\s*inset\s*:/, f + '：inset は top / right / bottom / left に分けて書く');
    assert.doesNotMatch(css, /\bclamp\(/, f + '：clamp(a, b, c) は max(a, min(b, c)) と書く（窓の高さが決まらなくなる）');
    assert.doesNotMatch(css, /:is\(|:where\(/, f + '：:is() は並べて書く（知らないブラウザーでは規則ごと捨てられる）');
  }
});

/* ---------- 公開するひとそろいに付ける版の印 ---------- */
test('公開用の版の印：index.html の全ファイルと人物データに付き、変えたファイルの印だけが変わる', async () => {
  const os = require('node:os'), { execFileSync } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'genji-site-')), src = path.join(root, 'index.html'), before = fs.readFileSync(src, 'utf8');
  try {
    const site = () => {
      fs.cpSync(src, path.join(dir, 'index.html')); execFileSync('node', [path.join(root, 'tools/stamp.mjs'), dir]);
      const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), v = {};
      for (const m of html.matchAll(/\b(?:src|href)="(src\/[^"]+)"/g)) { const [p, q] = m[1].split('?v='); assert.match(q || '', /^[0-9a-f]{10}$/, p + ' に印がある'); v[p] = q; }
      v.assets = (/<script data-assets="([0-9a-f]{10})" src="src\/js\/stage3d-hd\.js\?/.exec(html) || [])[1]; assert.ok(v.assets, '人物データの印');
      return v;
    };
    fs.cpSync(path.join(root, 'src'), path.join(dir, 'src'), { recursive: true });
    const a = site(); fs.appendFileSync(path.join(dir, 'src/js/core.js'), '\n// 直した\n'); const b = site();
    assert.deepEqual(Object.keys(a).filter((k) => a[k] !== b[k]), ['src/js/core.js']);
    assert.equal(fs.readFileSync(src, 'utf8'), before, '手元の index.html は変えない');
    assert.doesNotMatch(before, /\?v=|data-assets/);
    // 印の付いた版が、そのまま起動して人物データも印つきで読む
    const { w, errors } = await openIndex(path.join(dir, 'index.html'));
    assert.deepEqual(errors, []); assert.equal(w.GENJI.Engine._mode(), 'title');
    assert.ok(await w.GENJI.S3H.ready());
    assert.match(w.document.querySelector('script[src*="stage3d-hd-assets"]').src, new RegExp('/src/js/stage3d-hd-assets\\.js\\?v=' + b.assets + '$'));
    w.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

/* ---------- 結末のふり返りと、異聞からの戻り先 ---------- */
test('版が上がって節が増えても、結末のふり返りに出る「答えた問い」は同じ問いを指す', () => {
  const { saved, q, text } = makeSave('kiritsubo', 'k2');
  for (const p of [{ key: q, q: text, k: 'read' }, { key: q, q: text, k: 'read', f: 'なし' }]) {
    const s = JSON.parse(JSON.stringify(saved)); if (p.f) delete p.f; s.ch.kiritsubo.save.picks = [p];
    const w = boot(s, grow('kiritsubo', 'k2')), key = w.GENJI.Engine._meta().ch.kiritsubo.save.picks[0].key;
    assert.notEqual(key, q); assert.equal(nodeAt(w, 'kiritsubo', key).q, text);
  }
});

/* ---------- 重い端末の画質 ---------- */
test('遅いコマの見張り：続いたときだけ一度知らせる。組んだ直後の重さや、一時の引っかかりでは知らせない', async () => {
  const { w } = await openIndex(path.join(root, 'index.html')), mk = w.GENJI.Stage3D._slowWatch;
  const run = (seq) => { let n = 0, t = 1000; const W = mk(0.045, () => n++); seq.forEach(([dt, sec]) => { if (dt === 'scene') return W.calm(); for (let i = 0; i < sec / dt; i++) { t += dt * 1000; W.frame(t, dt); } }); return n; };
  assert.equal(run([[1 / 60, 60]]), 0, '速い端末');
  assert.equal(run([[1 / 30, 60]]), 0, '省電力の 30 コマ');
  assert.equal(run([[0.1, 60]]), 1, '遅いままなら、一度だけ');
  assert.equal(run([[0.1, 6], [1 / 60, 20], [0.1, 5], [1 / 60, 20]]), 0, '一時の引っかかり');
  assert.equal(run([[0.4, 1.4], ['scene'], [0.4, 1.4], ['scene'], [0.4, 1.4], [1 / 60, 20]]), 0, '場面を組んだ直後');
  w.close();
});
test('自動の画質：遅ければ次の場面から一段だけ下げ、次に開いたときも戻らない。生徒が選び直したら従う', async () => {
  const nav = (w) => Object.defineProperty(w, 'innerWidth', { value: 1280, configurable: true });
  let F; const w = boot(saveOf({}, null, { view: '3d' }), (w) => { nav(w); F = fake3D(w); }), E = w.GENJI.Engine;
  const ix = E._index('kiritsubo'), scene = (i) => ix.keys.filter((k) => ix.map[k].n.t === 'scene')[i];
  assert.equal(F.q, 'high');
  E.start('kiritsubo'); await tick(400);
  F.opts.onSlow();
  assert.equal(F.q, 'high', '読んでいる途中では組み直さない');
  E._go(scene(1)); await tick(400);
  assert.equal(F.q, 'low'); assert.match(w.document.querySelector('.gj-toast').textContent, /標準/);
  F.opts.onSlow(); E._go(scene(2)); await tick(400);
  assert.equal(F.q, 'low', '二段は下げない');
  let F2; const again = boot(w.localStorage.getItem(KEY), (w) => { nav(w); F2 = fake3D(w); });
  assert.equal(F2.q, 'low', '開き直しても行き来しない');
  press(again, 'quality', 'high'); assert.equal(F2.q, 'high', '選んだ画質に従う');
  F2.opts.onSlow(); again.GENJI.Engine.start('kiritsubo'); await tick(400);
  assert.equal(F2.q, 'high', '選んだ画質は勝手に下げない');
});
test('舞台が覆われているかを 3D に伝える（表紙・目次＝2、帳面＝1、読んでいる間＝0）', async () => {
  let F; const w = boot(saveOf({}, null, { view: '3d' }), (w) => { F = fake3D(w); }), E = w.GENJI.Engine;
  assert.equal(F.opts.covered(), 2);
  E.start('kiritsubo', 'k1'); await tick(400); assert.equal(F.opts.covered(), 0);
  press(w, 'book'); assert.equal(F.opts.covered(), 1);
  press(w, 'closemodal'); assert.equal(F.opts.covered(), 0);
  E.chapter('kiritsubo'); assert.equal(F.opts.covered(), 2);
});

/* ---------- 学習記録・段の終わりのまとめ・端末の「戻る」 ---------- */
const type = (w, sel, x) => { const t = w.document.querySelector(sel); t.value = x; t.dispatchEvent(new w.Event('input', { bubbles: true })); return t; };
const lastEnd = (w, id) => { const ix = w.GENJI.Engine._index(id); return ix.keys.filter((k) => ix.map[k].n.t === 'end' && w.GENJI.chapters[id].endings[ix.map[k].n.e].kind === 'true').pop(); };
/** 問いに一つ答え、一言を書いた回を、結末まで進める。 */
async function finishOnce(w, memo) {
  const E = w.GENJI.Engine, ix = E._index('kiritsubo'), q = ix.keys.find((k) => ix.map[k].act.id === 'k2' && ix.map[k].n.t === 'ask' && ix.map[k].n.k === 'read');
  E.start('kiritsubo', 'k2'); await tick(20);
  E._go(q); E.pick(ix.map[q].n.o.findIndex((o) => o.ok)); E._state().memo.k2 = memo;
  E._go(lastEnd(w, 'kiritsubo'));
  if (E._mode() === 'actend') { E.advance(); await tick(20); }
  assert.equal(E._mode(), 'end');
  return ix.map[q].n;
}
test('学習記録：結末のあと読み込み直しても、目次から開いてコピー・印刷でき、一言とふり返りも残る', async () => {
  const store = sharedStore(), w = boot(saveOf(), null, store), n = await finishOnce(w, '里がちが心細い');
  type(w, '.gj-end textarea[data-act="k6"]', '結末の一言'); type(w, '.gj-end textarea[data-note]', '<img src=x onerror="alert(1)">と思う');
  assert.match(w.GENJI.UI.summaryText(), /結末の一言/, '書いてすぐのコピーにも入る');
  assert.equal(read(store).ch.kiritsubo.save, null, 'しおりは消える');
  const v = boot(null, null, store), d = v.document, E = v.GENJI.Engine;
  E.chapter('kiritsubo');
  d.querySelector('.gj-records [data-gj="record"]').click();
  assert.equal(d.querySelectorAll('.gj-picks li').length, 1); assert.equal(d.querySelector('.gj-picks p').textContent, v.GENJI.plain(n.q));
  const t = v.GENJI.UI.summaryText();
  for (const x of ['里がちが心細い', '結末の一言', 'onerror', '年　　組　　番　氏名：', '日付：']) assert.ok(t.includes(x), x);
  assert.equal(d.querySelectorAll('.gj-end img').length, 0, '書いた文はタグとして働かない');
  const inks = [...d.querySelectorAll('.gj-ink')].map((e) => e.textContent).join('\n');
  assert.ok(inks.includes('里がちが心細い') && inks.includes('結末の一言') && inks.includes('onerror'), '印刷に出る控え');
  assert.match(d.querySelector('.gj-sheet-h').textContent, /年.*組.*番.*氏名/);
  // 開いた記録にも書き足せる
  type(v, '.gj-end textarea[data-act="k2"]', '書き直した一言');
  assert.equal(Object.values(read(store).ch.kiritsubo.done)[0].memo.k2, '書き直した一言');
  // 新しく読み始めても残り、次の読了で新しい記録が加わる（3 回分まで）
  E.start('kiritsubo'); await tick(20); assert.equal(Object.keys(read(store).ch.kiritsubo.done).length, 1);
  for (let i = 0; i < 3; i++) await finishOnce(v, i + '回目');
  const done = read(store).ch.kiritsubo.done;
  assert.deepEqual(Object.values(done).map((r) => r.memo.k2).sort(), ['0回目', '1回目', '2回目']);
  E.chapter('kiritsubo'); assert.equal(d.querySelectorAll('.gj-records [data-gj="record"]').length, 3);
});
test('学習記録：版が変わって問いが無くなっても、記録の答えはそのまま出る。壊れた記録では止まらない', async () => {
  const store = sharedStore(), w = boot(saveOf(), null, store), n = await finishOnce(w, 'x');
  const v = boot(null, (v) => { const a = v.GENJI.chapters.kiritsubo.acts.find((x) => x.id === 'k2'); a.nodes = a.nodes.filter((m) => m.t !== 'ask' || m.id); }, store);
  v.GENJI.Engine.chapter('kiritsubo'); v.document.querySelector('[data-gj="record"]').click();
  assert.equal(v.document.querySelector('.gj-picks p').textContent, v.GENJI.plain(n.q));
  for (const done of [[], 'x', { a: 1, 5: null, 6: {}, 7: { picks: 'x', memo: [], fq: [1], astat: { k1: 3 }, m: 0, e: 'なし' } }]) {
    const b = boot(saveOf({ kiritsubo: { done } })), E = b.GENJI.Engine; E.chapter('kiritsubo');
    [...b.document.querySelectorAll('[data-gj="record"]')].map((x) => x.getAttribute('data-key')).forEach((k) => { E.chapter('kiritsubo'); b.document.querySelector('[data-key="' + k + '"]').click(); assert.ok(b.document.querySelector('.gj-end')); });
  }
});
test('学習記録：2 枚のタブで同じ記録に書いても、欄ごとに合わせて両方残る', async () => {
  const store = sharedStore(), w = boot(saveOf(), null, store); await finishOnce(w, 'はじめ');
  const a = boot(null, null, store), b = boot(null, null, store);
  for (const v of [a, b]) { v.GENJI.Engine.chapter('kiritsubo'); v.document.querySelector('[data-gj="record"]').click(); }
  type(a, 'textarea[data-act="k2"]', 'タブAの一言'); type(b, 'textarea[data-act="k6"]', 'タブBの一言'); type(b, 'textarea[data-note]', 'タブBの考え');
  const r = Object.values(read(store).ch.kiritsubo.done)[0];
  assert.equal(r.memo.k2, 'タブAの一言'); assert.equal(r.memo.k6, 'タブBの一言'); assert.deepEqual(Object.values(r.note), ['タブBの考え']);
});
test('読み終えた帖の段リンクを読み込み直しても、黙って始めからにせず、学習記録への道を見せる', async () => {
  const store = sharedStore(), w = boot(saveOf(), null, store); await finishOnce(w, 'x');
  w.GENJI.Engine.title(); w.location.hash = '#kiritsubo/k6'; await tick(30);
  assert.equal(w.GENJI.Engine._mode(), 'title');
  w.document.querySelector('.gj-modal [data-gj="record"]').click(); assert.ok(w.document.querySelector('.gj-end')); assert.equal(w.GENJI.UI.modalId(), null);
});
test('段の終わりのまとめ：読み込み直すとまとめに戻る。「今日はここまで」なら次の段のはじめ', async () => {
  const store = sharedStore(), w = boot(saveOf(), null, store), E = w.GENJI.Engine;
  E.start('kiritsubo', 'k2'); await tick(20); E._go(say(w, 'k2', 1)); E._go(E._index('kiritsubo').first.k3);
  assert.equal(E._mode(), 'actend'); type(w, '.gj-actend textarea', 'まとめの一言');
  const v = boot(null, null, store), V = v.GENJI.Engine, d = v.document;
  assert.match(d.querySelector('.gj-resume').textContent, /まとめ/);
  V.continueSave('kiritsubo'); await tick(30);
  assert.equal(V._mode(), 'actend'); assert.match(d.querySelector('.gj-actend h2').textContent, /第二段/); assert.equal(d.querySelector('.gj-actend textarea').value, 'まとめの一言');
  d.querySelector('.gj-actend [data-gj="next"]').click(); await tick(20);
  assert.equal(V._state().act, 'k3'); assert.notEqual(V._mode(), 'actend');
  V._go(V._index('kiritsubo').first.k4); assert.equal(V._mode(), 'actend');
  d.querySelector('.gj-actend [data-gj="title"]').click();
  V.continueSave('kiritsubo'); await tick(30); assert.notEqual(V._mode(), 'actend'); assert.equal(V._state().act, 'k4');
  // 段リンクで開いていたときも、読み終えた段のまとめに戻る
  V._go(V._index('kiritsubo').first.k5); const u = boot(null, null, store); u.location.hash = '#kiritsubo/k4'; await tick(40);
  assert.equal(u.GENJI.Engine._mode(), 'actend');
});
test('まとめを開いたまま置いた古いタブで表紙へ戻っても、先に進めたタブのしおりを戻さない', async () => {
  const store = sharedStore(), a = boot(saveOf(), null, store), A = a.GENJI.Engine;
  A.start('kiritsubo', 'k2'); await tick(20); A._go(say(a, 'k2', 1)); A._go(A._index('kiritsubo').first.k3);
  const b = boot(null, null, store), B = b.GENJI.Engine;
  B.continueSave('kiritsubo'); await tick(30); b.document.querySelector('.gj-actend [data-gj="next"]').click(); await tick(30); B._go(say(b, 'k3', 2));
  const at = B._state().node; A.title();
  assert.equal(read(store).ch.kiritsubo.save.node, at);
});
test('端末の「戻る」：読んでいる途中・結末からは目次へ。目次では履歴を余分に残さず、もう一度で離れられる', async () => {
  const w = boot(saveOf()), E = w.GENJI.Engine, len = w.history.length, depth = () => (w.history.state || {}).gj || 0;
  const settle = async (n) => { for (let i = 0; i < 100 && depth() !== n; i++) await tick(10); return depth(); };   // 履歴の移動は遅れて届く
  const back = async () => { const moved = new Promise((r) => w.addEventListener('popstate', r, { once: true })); w.history.back(); await moved; await tick(20); };   // 決まった時間だけ待つと、混んだ機械で落ちる
  E.start('kiritsubo', 'k1'); await tick(20); E._go(say(w, 'k1', 1)); const node = E._state().node;
  assert.equal(depth(), 1);
  w.GENJI.UI.modal({ id: 'a', title: 'a', html: 'a' }); assert.equal(depth(), 2);
  await back(); assert.equal(w.GENJI.UI.modalId(), null); assert.equal(E._state().node, node, 'まず窓だけを閉じる');
  await back();
  assert.equal(E._mode(), 'title'); assert.ok(w.document.querySelector('.gj-acts'), '目次'); assert.equal(E._meta().ch.kiritsubo.save.node, node); assert.equal(await settle(0), 0, '次の「戻る」で離れる');
  // 窓からボタンで目次へ：積んだ二つが、まとめて取り除かれる
  E.continueSave('kiritsubo'); await tick(20); w.GENJI.UI.modal({ id: 'menu', title: 'a', html: 'a' }); assert.equal(depth(), 2);
  press(w, 'toc'); assert.equal(await settle(0), 0); await tick(40); assert.ok(w.document.querySelector('.gj-acts'));
  await finishOnce(w, 'x'); await back();
  assert.ok(w.document.querySelector('.gj-records'), '結末からも目次へ'); assert.equal(await settle(0), 0); assert.ok(w.history.length <= len + 2);
});
test('結末：メーターは数字でなく言葉で示し、読解率と並べない', async () => {
  const w = boot(saveOf()), d = w.document; w.GENJI.Engine.start('kiritsubo', 'k5'); await tick(20); w.GENJI.Engine._state().meters.kokochi = 0;
  w.GENJI.Engine._go(lastEnd(w, 'kiritsubo')); if (w.GENJI.Engine._mode() === 'actend') { w.GENJI.Engine.advance(); await tick(20); }
  assert.doesNotMatch(d.querySelector('.gj-end-stats').textContent, /心地|御おぼえ/);
  const m = d.querySelector('.gj-end-m').textContent; assert.match(m, /心地細りきった/); assert.doesNotMatch(m, /[0-9]/);
  // 数値の動く段（第五段）を読まずに終だけを開いた回では、初めの値の言葉を出さない
  for (const first of ['k6', 'k1']) {
    const v = boot(saveOf()), E = v.GENJI.Engine; E.start('kiritsubo', first); await tick(20);
    if (first !== 'k6') { E._go(say(v, first, 1)); E.start('kiritsubo', 'k6'); await tick(20); }
    E._go(lastEnd(v, 'kiritsubo')); assert.ok(v.document.querySelector('.gj-end')); assert.equal(v.document.querySelector('.gj-end-m'), null, first);
  }
});

/* ---------- 部品が届かなかったとき ---------- */
test('部品の読み込みに失敗したら「読み込めませんでした／もう一度」を出し、欠けたまま始めない。3D の部品なら絵巻で始める', async () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'genji-miss-'));
  try {
    for (const f of ['index.html', 'src']) fs.cpSync(path.join(root, f), path.join(dir, f), { recursive: true, filter: (p) => !/hd-assets|\.b64$/.test(p) });
    const openWithout = async (f) => {
      const p = path.join(dir, f), keep = fs.readFileSync(p); fs.rmSync(p);
      const { w } = await openIndex(path.join(dir, 'index.html')); fs.writeFileSync(p, keep);
      const box = w.document.getElementById('gj-boot'), r = { text: box && box.textContent, again: box && !w.document.getElementById('gj-boot-b').hidden, booted: !!(w.GENJI && w.GENJI.booted), stage: w.GENJI && w.GENJI.booted && w.GENJI.Engine.stageName() };
      w.close(); return r;
    };
    for (const f of ['src/js/ui.js', 'src/js/engine.js', 'src/js/core.js', 'src/data/wakamurasaki.js', 'src/styles/ui.css']) {
      const r = await openWithout(f);
      assert.match(r.text || '', /読み込めませんでした/, f); assert.ok(r.again, f + '：もう一度のボタン'); assert.ok(!r.booted, f + '：始めない');
    }
    for (const f of ['src/vendor/three.min.js', 'src/js/bgm.js']) {
      const r = await openWithout(f);
      assert.equal(r.text, null, f + '：受け皿は片づく'); assert.ok(r.booted); assert.equal(r.stage, '絵巻（軽量）');
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

/* ---------- 3D の途中で落ちたとき ---------- */
test('3D の途中で落ちた端末は、次に画質を一段だけ下げて開く。閉じた・別のアプリへ移った・別のタブで動いている、では下げない', () => {
  const RUN = 'genji:3d', key = (w) => w.localStorage.getItem(RUN), ago = (n) => Date.now() - n;
  const at = (mark, set, tab) => {
    let F; const w = boot(saveOf({}, null, Object.assign({ view: '3d' }, set)), (w) => {
      Object.defineProperty(w, 'innerWidth', { value: 1280, configurable: true }); F = fake3D(w);
      if (mark) w.localStorage.setItem(RUN, JSON.stringify(mark)); if (tab) w.sessionStorage.setItem(RUN, tab);
    });
    return { w, F, toast: w.document.querySelector('.gj-toast').textContent };
  };
  const a = at(null); assert.equal(a.F.q, 'high'); assert.equal(JSON.parse(key(a.w)).q, 'high', '動いている間は印がある');
  const hide = (h) => { Object.defineProperty(a.w.document, 'hidden', { configurable: true, get: () => h }); a.w.document.dispatchEvent(new a.w.Event('visibilitychange')); };
  hide(true); assert.equal(key(a.w), null, '別のアプリへ移ったら消す'); hide(false); assert.ok(key(a.w), '戻ったら置く');
  press(a.w, 'view', '2d'); assert.equal(key(a.w), null, '絵巻では置かない'); press(a.w, 'view', '3d'); assert.ok(key(a.w));
  a.w.dispatchEvent(new a.w.Event('pagehide')); assert.equal(key(a.w), null, '閉じたら消す');
  const b = at({ tab: 'x', q: 'high', t: ago(60000) }); assert.equal(b.F.q, 'low'); assert.match(b.toast, /標準/); assert.equal(JSON.parse(b.w.localStorage.getItem(KEY)).settings.autoCap, 'low');
  assert.equal(at({ tab: 'x', q: 'high', t: ago(500) }, {}, 'x').F.q, 'low', '同じタブが、すぐ開き直された');
  const c = at({ tab: 'x', q: 'high', t: ago(500) }); assert.equal(c.F.q, 'high', '別のタブで動いている'); assert.equal(c.toast, '');
  assert.equal(at({ tab: 'x', q: 'low', t: ago(60000) }, { autoCap: 'low' }).F.q, 'lite');
  assert.equal(at({ tab: 'x', q: 'high', t: ago(60000) }, { autoCap: 'low' }).F.q, 'low', 'もう下げてあれば、重ねて下げない');
  assert.equal(at({ tab: 'x', q: 'high', t: ago(60000) }, { quality: 'high' }).F.q, 'low', '選んだ画質でも、落ちた設定では開き直さない');
  assert.equal(at('壊れた値').F.q, 'high');
});

/* ---------- 音楽 ---------- */
function withBgm(set, net) {
  const L = [];
  const w = boot(saveOf({}, null, set), (w) => {
    w.Audio = function () { const e = w.document.createElement('audio'); let paused = true, src = ''; L.push(e);
      Object.defineProperties(e, { paused: { get: () => paused }, src: { get: () => src, set: (v) => { src = v; paused = true; if (/^blob/.test(v) && net.broken) setTimeout(() => e.dispatchEvent(new w.Event('error'))); } } });
      e.play = () => { if (net.deny) return Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })); if (net.broken && /^blob/.test(src)) return Promise.reject(Object.assign(new Error('x'), { name: 'NotSupportedError' })); paused = false; return Promise.resolve(); }; e.pause = () => { paused = true; }; return e; };
    w.URL.createObjectURL = () => 'blob:x'; w.URL.revokeObjectURL = () => {};
    w.fetch = () => { net.n = (net.n || 0) + 1; return Promise.resolve({ ok: !net.down, text: () => Promise.resolve('AAAA') }); };
    w.eval(fs.readFileSync(path.join(root, 'src/js/bgm.js'), 'utf8'));
    w.now = 0; w.eval('Date.now = (function (f) { return function () { return f() + window.now; }; })(Date.now)');
  });
  return { w, B: w.GJ_BGM, toast: () => w.document.querySelector('.gj-toast').textContent, tap: () => w.document.dispatchEvent(new w.Event('pointerdown')), L };
}
test('音楽：読み込めなければそう知らせ、次の操作で取り直す。「入れました」は鳴ってから', async () => {
  const net = { down: true }, t = withBgm({}, net);
  press(t.w, 'bgm'); await tick(20);
  assert.match(t.toast(), /読み込めませんでした/); assert.ok(!t.B.playing()); assert.equal(net.n, 1);
  t.tap(); await tick(20); assert.equal(net.n, 1, '続けざまには取りに行かない');
  t.w.now += 4000; net.down = false; t.tap(); await tick(20);
  assert.equal(net.n, 2); assert.ok(t.B.playing()); assert.match(t.toast(), /^音楽を入れました/);
  // 壊れたデータ
  const bad = { broken: true }, u = withBgm({}, bad);
  press(u.w, 'bgm'); await tick(30); assert.match(u.toast(), /読み込めませんでした/); assert.ok(!u.B.playing());
  bad.broken = false; u.w.now += 4000; u.w.GENJI.Engine.start('kiritsubo'); await tick(30); assert.ok(u.B.playing(), '次の場面で取り直す');
  // 再生が拒まれたら、次の操作で鳴らす
  const no = { deny: true }, v = withBgm({}, no);
  press(v.w, 'bgm'); await tick(20); assert.match(v.toast(), /触れると/);
  no.deny = false; v.tap(); await tick(20); assert.ok(v.B.playing()); assert.match(v.toast(), /^音楽を入れました/);
  // 読み込みの途中で切ったら、鳴らさない
  const x = withBgm({}, {}); press(x.w, 'bgm'); press(x.w, 'bgm'); await tick(20); assert.ok(!x.B.playing()); assert.match(x.toast(), /切りました/);
});
test('音楽：画面が隠れたら止め、戻ったら続ける。隠れている間は場面が変わっても鳴らさない', async () => {
  const t = withBgm({ bgm: true }, {}), hide = (h) => { Object.defineProperty(t.w.document, 'hidden', { configurable: true, get: () => h }); t.w.document.dispatchEvent(new t.w.Event('visibilitychange')); };
  await tick(20); assert.ok(t.B.playing());
  hide(true); assert.ok(!t.B.playing()); t.B.mood('low'); t.B.where('read'); assert.ok(!t.B.playing());
  hide(false); assert.ok(t.B.playing()); assert.equal(t.L.length, 1, '同じ曲の続き');
});
test('音の出口：電話などで interrupted になっても、次の操作で起こす', () => {
  const t = withBgm({}, {}); let n = 0;
  const node = () => ({ gain: {}, connect() {} });
  t.w.AudioContext = function () { return { state: 'interrupted', sampleRate: 10, resume() { n++; return Promise.resolve(); }, createGain: node, createDynamicsCompressor: node, createConvolver: node, createBuffer: () => ({ getChannelData: () => [] }) }; };
  t.tap(); assert.equal(n, 1);
});

/* ---------- 初回に読む量 ---------- */
test('初回に読む量（gzip）が上限を超えない', () => {
  const zlib = require('node:zlib'), gz = (f) => zlib.gzipSync(fs.readFileSync(path.join(root, f)), { level: 6 }).length / 1024;
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), list = [...html.matchAll(/<(?:script src|link rel="stylesheet" href)="([^"?]+)/g)].map((m) => m[1]);
  const start = gz('index.html') + list.reduce((s, f) => s + gz(f), 0), cover = fs.statSync(path.join(root, 'src/img/cover.webp')).size / 1024, hd = gz('src/js/stage3d-hd-assets.js');
  console.log(`起動 ${start | 0}KB＋表紙の絵 ${cover | 0}KB＋人物 ${hd | 0}KB＝${start + cover + hd | 0}KB`);
  assert.ok(start <= 600, '起動の部品 ' + (start | 0) + 'KB'); assert.ok(cover <= 250, '表紙の絵 ' + (cover | 0) + 'KB');
  assert.ok(start + cover + hd <= 4400, '合計 ' + (start + cover + hd | 0) + 'KB（上げる前に、減らせないかを考える。docs/CONTRACT.md）');
});

/* ---------- 段リンク・これまで・段ごとの記録・記号 ---------- */
const toActEnd = async (w, act, next) => { const E = w.GENJI.Engine; E._go(say(w, act, 1)); E._go(E._index(act[0] === 'k' ? 'kiritsubo' : 'wakamurasaki').first[next]); await tick(20); assert.equal(E._mode(), 'actend'); };
const mainOf = (w) => w.document.querySelector('.gj-actend .gj-actend-go').getAttribute('data-gj');
test('段リンクで来た段の終わりは「今日はここまで」が主なボタン。目次から来たときと、次の段からは「次の段へ」', async () => {
  const store = sharedStore(), w = boot(saveOf(), null, store), E = w.GENJI.Engine, d = w.document;
  w.location.hash = '#kiritsubo/k2'; await tick(40); assert.equal(E._state().act, 'k2');
  await toActEnd(w, 'k2', 'k3'); assert.equal(mainOf(w), 'title'); assert.ok(d.querySelector('.gj-actend [data-gj="next"]'), '次の段へも進める');
  d.activeElement.blur(); d.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); assert.equal(E._mode(), 'actend', 'Enter の勢いで次の段へ進まない');
  const v = boot(null, null, store); v.GENJI.Engine.continueSave('kiritsubo'); await tick(30); assert.equal(mainOf(v), 'title', '読み込み直しても同じ');
  d.querySelector('.gj-actend [data-gj="next"]').click(); await tick(20); await toActEnd(w, 'k3', 'k4'); assert.equal(mainOf(w), 'next');
  E.chapter('kiritsubo'); d.querySelector('[data-gj="jump"][data-act="k2"]').click(); const go = d.querySelector('.gj-restart [data-gj="start-go"]'); if (go) go.click(); await tick(20);
  await toActEnd(w, 'k2', 'k3'); assert.equal(mainOf(w), 'next', '目次から開いたときはいままでどおり');
});
test('目次の各段から、段リンクをコピーできる（挑戦モードには出さない）', async () => {
  const w = boot(saveOf()), d = w.document; let got = ''; Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: (x) => { got = x; return Promise.resolve(); } } });
  w.GENJI.Engine.chapter('wakamurasaki'); d.querySelector('[data-gj="copy-link"][data-act="w3"]').click(); await tick(5);
  assert.equal(got, 'https://example.test/#wakamurasaki/w3'); assert.match(d.querySelector('.gj-toast').textContent, /リンクをコピー/);
  const c = boot(saveOf({}, null, { classroom: false })); c.GENJI.Engine.chapter('wakamurasaki'); assert.equal(c.document.querySelector('[data-gj="copy-link"]'), null);
});
test('段の途中から始めた人にだけ、段の札に「これまで」を見せ、数値は段ごとの標準にする', async () => {
  const set = (w) => { const a = w.GENJI.chapters.kiritsubo.acts; a[4].before = '更衣は{若宮|わかみや}を産んだ。'; a[3].before = '三段まで。'; a[4].meters = { oboe: 7, soshiri: 6, kokochi: 5 }; };
  const w = boot(saveOf(), set), E = w.GENJI.Engine, d = w.document, card = () => d.querySelector('.gj-card-before');
  E.start('kiritsubo', 'k4'); await tick(700);
  assert.equal(E._mode(), 'card'); assert.match(card().textContent, /これまで更衣は若宮/); assert.deepEqual({ ...E._state().meters }, { oboe: 7, soshiri: 6, kokochi: 5 });
  // 読んだことのある段へ戻るときは、そのときの値
  E._state().entry.k4.m.oboe = 9; E.start('kiritsubo', 'k4'); await tick(700); assert.equal(E._state().meters.oboe, 9);
  E.start('kiritsubo'); await tick(700); assert.equal(card(), null, 'はじめからなら出さない'); assert.equal(E._state().meters.oboe, w.GENJI.chapters.kiritsubo.meters[0].init);
  const v = boot(saveOf(), (v) => v.GENJI.chapters.kiritsubo.acts.forEach((a) => { delete a.before; })); v.GENJI.Engine.start('kiritsubo', 'k4'); await tick(700); assert.equal(v.document.querySelector('.gj-card-before'), null, '文が無ければ出さない');
});
test('帖の画面：読んでいる途中の記録を開け、段ごとの記録をコピーできる', async () => {
  const store = sharedStore(), w = boot(saveOf(), null, store), E = w.GENJI.Engine, ix = E._index('kiritsubo'); let got = '';
  await finishOnce(w, '前の回の一言');
  E.start('kiritsubo', 'k1'); await tick(20); const q = ix.keys.find((k) => ix.map[k].act.id === 'k1' && ix.map[k].n.t === 'ask' && ix.map[k].n.k === 'read'), n = ix.map[q].n;
  E._go(q); E.pick(n.o.findIndex((o) => !o.ok)); E.pick(n.o.findIndex((o) => o.ok));
  E.chapter('kiritsubo'); const d = w.document;
  Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: (x) => { got = x; return Promise.resolve(); } } });
  assert.equal(d.querySelectorAll('[data-gj="record"]').length, 2);
  d.querySelector('[data-gj="copy-act"][data-act="k1"]').click(); await tick(5); assert.match(got, /第一段/); assert.match(got, /1\. ○［/, '読み直して正解は ○'); assert.match(got, /◎ 一度目で正解　○ 読み直して正解　△ 読み違い　◇ 決断/);
  d.querySelector('[data-gj="copy-act"][data-act="k2"]').click(); await tick(5); assert.match(got, /第二段/); assert.match(got, /前の回の一言/); assert.match(got, /1\. ◎［/);
  d.querySelector('[data-gj="record"][data-key="now"]').click(); assert.match(d.querySelector('.gj-end-kind').textContent, /途中/);
  assert.equal(d.querySelector('.gj-picks .gj-pk').textContent, '○');
  type(w, '.gj-end textarea[data-act="k1"]', '途中の一言'); assert.equal(read(store).ch.kiritsubo.save.memo.k1, '途中の一言');
  d.querySelector('[data-gj="continue"]').click(); await tick(30); assert.equal(E._state().memo.k1, '途中の一言'); assert.equal(E._state().act, 'k1');
});
test('結末：答えの一覧は畳んでおき、成績のすぐ下に復習・コピー・次の帖へ。記号は履歴と同じ意味', async () => {
  const w = boot(saveOf()), d = w.document; await finishOnce(w, 'x');
  const go = d.querySelector('.gj-end-go'), f = d.querySelector('.gj-fold'), list = d.querySelector('.gj-picks');
  assert.deepEqual([...go.querySelectorAll('button')].map((b) => b.getAttribute('data-gj')), ['review', 'copy', 'chapter']);
  assert.ok(go.compareDocumentPosition(list) & 4, '一覧より前');
  assert.equal(f.getAttribute('aria-expanded'), 'false'); f.click(); assert.equal(f.getAttribute('aria-expanded'), 'true');
  assert.equal(list.querySelector('.gj-pk').textContent, '◎');
  assert.match(w.GENJI.UI.logHTML([['', '答え', 0, 'a', 1]], ''), /◎ 一度目で正解.*◎.*一度目で正解/);
});
