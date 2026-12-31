// 進行・保存・学習機能の回帰テスト（jsdom）。実行: npm test
// 画面を実際に組み立てて、ボタンを押しながら帖を最後まで通す。3D は読み込まず、絵巻モード（Stage2D）で確かめる。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const SCRIPTS = ['src/js/core.js', 'src/data/chars.js', 'src/data/stage-spec.js', 'src/data/bunpo.js', 'src/data/kiritsubo.js', 'src/data/wakamurasaki.js', 'src/data/old-marks.js',
  'src/js/stage2d.js', 'src/js/games.js', 'src/js/study.js', 'src/js/ui.js', 'src/js/saves.js', 'src/js/engine.js'];
const KEY = 'genji:v1';

function boot(saved, extra) {
  const dom = new JSDOM('<!doctype html><html><body><div id="gj-stage"></div><div id="gj-ui"></div></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://example.test/' });
  const w = dom.window;
  w.localStorage.setItem(KEY, JSON.stringify(saved || { v: 1, settings: { view: '2d', big: false, instant: true, ruby: true, sound: false, classroom: true }, ch: {} }));
  w.GENJI_NO_AUTOBOOT = true;
  w.scrollTo = () => {};
  w.Element.prototype.scrollIntoView = w.Element.prototype.scrollIntoView || function () {};
  SCRIPTS.concat(extra || []).forEach((f) => w.eval(fs.readFileSync(path.join(root, f), 'utf8')));
  w.GENJI.Engine.boot();
  return w;
}
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 5));

/** 押せるものを一つ押す。wrong を渡すと、読解でわざと一度まちがえる。 */
function step(w, opt) {
  const E = w.GENJI.Engine, d = w.document, q = (s) => d.querySelector(s), live = (e) => e && !e.disabled && !e.closest('[hidden]');
  const m = E._mode(), n = E._cur();
  if (m === 'card') return q('.gj-card').click();
  if (m === 'actend') return q('.gj-actend [data-gj="next"]').click();
  let b = q('.gj-panel .gj-next') || q('[data-g="done"]');
  if (live(b)) return b.click();
  if (m === 'ask' && n) {
    let i = n.o.findIndex((o) => o.ok); if (i < 0) i = 0;
    if (opt && opt.wrong && opt.wrong(n)) i = n.o.findIndex((o) => !o.ok);
    if (opt && opt.pick) { const j = opt.pick(n); if (j >= 0) i = j; }
    b = q('.gj-opt[data-i="' + i + '"]');
    if (live(b)) return b.click();
  }
  if (q('.gj-musubi') && n && n.cfg && n.cfg.left) {
    const c = n.cfg, left = c.left.find((l) => !q('.gj-ms-item.L.linked[data-id="' + l.id + '"]'));
    if (left) { const L = q('.gj-ms-item.L[data-id="' + left.id + '"]'); if (!L.classList.contains('sel')) L.click(); return q('.gj-ms-item.R[data-id="' + c.pairs[left.id] + '"]').click(); }
  }
  b = q('[data-g="check"]') || q('[data-s2="step"]') || q('[data-s2="gap"]');
  if (live(b)) return b.click();
}
async function playToEnd(w, opt, guard = 40000) {
  const E = w.GENJI.Engine; let last = '', same = 0;
  for (let i = 0; i < guard; i++) {
    if (E._mode() === 'end') return i;
    step(w, opt); await tick(1);
    const sig = E._mode() + '/' + (E._state() || {}).node + '/' + w.document.querySelectorAll('.gj-ms-item.linked, [data-s2].done, .gj-fb').length;
    if (sig === last) { if (++same > 400) throw new Error('進みません: ' + sig); } else { same = 0; last = sig; }
  }
  throw new Error('結末に届きません: ' + E._mode() + ' ' + (E._state() || {}).node);
}

test('表紙に帖が並び、目次から段を選べる', () => {
  const w = boot(), d = w.document, G = w.GENJI;
  assert.equal(G.Engine._mode(), 'title');
  assert.equal(G.chapterOrder.join(), 'kiritsubo,wakamurasaki');
  assert.ok(d.querySelector('.gj-chap[data-ch="kiritsubo"]') && d.querySelector('.gj-chap[data-ch="wakamurasaki"]'));
  d.querySelector('.gj-chap[data-ch="kiritsubo"]').click();
  assert.equal(d.querySelectorAll('.gj-acts [data-gj="jump"]').length, G.chapters.kiritsubo.acts.length, '授業モードでは全段を開ける');
  assert.equal(G.Engine.stageName(), '絵巻（軽量）');
});

for (const id of ['kiritsubo', 'wakamurasaki']) {
  test(id + '：はじめから本文どおりの結末まで通る（授業モード）', async () => {
    const w = boot(), E = w.GENJI.Engine, ch = w.GENJI.chapters[id];
    E.start(id);
    // 決断を二度ともいったん保留して全63問を通る。最後の心情は誤答後、二つ目の読みを選ぶ。
    let retried = false;
    await playToEnd(w, { pick(n) {
      if (id !== 'kiritsubo') return -1;
      if (n.k === 'judge') return n.o.findIndex(o => /inamu|shibashi/.test(o.go || ''));
      if (n.q.includes('藤壺を慕う幼い若宮')) {
        if (retried) return n.o.map(o => !!o.ok).lastIndexOf(true);
        retried = true;
        return n.o.findIndex(o => !o.ok);
      }
      return -1;
    } });
    if (id === 'kiritsubo') {
      const rows = w.document.querySelectorAll('.gj-picks li'), text = w.GENJI.UI.summaryText();
      assert.equal(rows.length, 63);
      assert.equal((text.match(/^[0-9]+[.] [◎○△◇]/gm) || []).length, rows.length);
      for (const out of [w.document.querySelector('.gj-picks').textContent, text]) {
        assert.match(out, /父の遺言。「本意」/);
        assert.match(out, /再回答：幼い心に/);
        assert.match(out, /本文の読み：顔も知らない母.*／幼い心に/);
      }
    }
    const st = E._state(), cm = E._meta().ch[id];
    assert.equal(ch.endings[st.ending || Object.keys(cm.endings)[0]].kind, 'true', '本文どおりの結末');
    assert.equal(Object.keys(cm.gen).length, ch.genbun.length, '原文の段がすべて綴じられる');
    ch.acts.forEach((a) => assert.ok(cm.cleared[a.id], a.id + ' を読み終えた'));
    assert.ok(w.document.querySelector('.gj-end'), '結末とふり返りの画面');
    assert.ok(JSON.parse(w.localStorage.getItem(KEY)).ch[id], '保存される');
  });
}

test('授業モード：読解は一度目にヒントで読み直し、二度目に解説。読解率は一度目で数える', async () => {
  const w = boot(), E = w.GENJI.Engine, d = w.document;
  E.start('kiritsubo', 'k1');
  for (let i = 0; i < 400 && !(E._mode() === 'ask' && ['read', 'subject', 'keigo'].includes(E._cur().k)); i++) { step(w); await tick(1); }
  const n = E._cur();
  assert.ok(n && n.hint && n.exp);
  const wrong = n.o.findIndex((o) => !o.ok), right = n.o.findIndex((o) => o.ok);
  d.querySelector('.gj-opt[data-i="' + wrong + '"]').click();
  assert.ok(d.querySelector('.gj-fb.retry'), '読み直しの表示');
  assert.ok(d.querySelector('.gj-hint'), 'ヒントが出る');
  assert.equal(E._mode(), 'ask', 'まだ同じ問い');
  d.querySelector('.gj-opt[data-i="' + right + '"]').click();
  assert.ok(d.querySelector('.gj-fb.ok'), '解説が出る');
  assert.equal(E._state().q, 1, '問いを一つ数える');
  assert.equal(E._state().ok, 0, '読解率は一度目の答えで数える（誤り）');
});

test('保存と再開：途中でやめても同じ所から続けられる', async () => {
  const w = boot(), E = w.GENJI.Engine;
  E.start('wakamurasaki');
  for (let i = 0; i < 60; i++) { step(w); await tick(1); }
  const at = E._state().node, act = E._state().act;
  E.title();
  const saved = JSON.parse(w.localStorage.getItem(KEY));
  const w2 = boot(saved), E2 = w2.GENJI.Engine;
  assert.ok(w2.document.querySelector('[data-gj="continue"]'), '表紙に「続きから」');
  E2.continueSave('wakamurasaki');
  assert.equal(E2._state().act, act);
  assert.equal(E2._state().node, at);
});

test('保存が使えなくても起動して遊べる', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="gj-stage"></div><div id="gj-ui"></div></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://example.test/' });
  const w = dom.window;
  Object.defineProperty(w, 'localStorage', { get() { throw new Error('blocked'); } });
  w.GENJI_NO_AUTOBOOT = true; w.scrollTo = () => {};
  SCRIPTS.forEach((f) => w.eval(fs.readFileSync(path.join(root, f), 'utf8')));
  w.GENJI.Engine.boot();
  w.GENJI.Engine.start('kiritsubo');
  for (let i = 0; i < 30; i++) { step(w); await tick(1); }
  assert.ok(w.GENJI.Engine._state().node, '進められる');
});

test('授業の異聞は未完の段にしおりを残し、再開しても読解率を二重計上しない', async () => {
  for (const [id, act, target] of [['kiritsubo', 'k0', 'k0-modori'], ['kiritsubo', 'k2', 'k2-modori'], ['wakamurasaki', 'w3', 'w3-modori']]) {
    const w = boot(), E = w.GENJI.Engine;
    E.start(id, act === 'w3' ? 'w2' : act);
    await playToEnd(w, { pick: n => n.k === 'judge' ? n.o.findIndex(o => /inamu|shibashi|ibun/.test(o.go || '') || o.fx?.kehai === 2) : -1 });
    const cm = E._meta().ch[id];
    assert.equal(cm.save.node, target);
    assert.equal(cm.cleared[act], undefined);
    assert.equal(cm.q, undefined);
    const q = cm.save.q, bound = Object.keys(cm.gen).length;
    const button = w.document.querySelector('.gj-end [data-gj="continue"]');
    assert.match(button.textContent, /本文の分岐に戻る/);
    button.click();
    assert.equal(E._state().node, target);
    assert.equal(E._state().q, q);
    assert.equal(Object.keys(cm.gen).length, bound);
    if (id === 'wakamurasaki') {   // 気づかれなかった筋へ戻るので、気配も下げる（増減の札は出さない）
      const full = E._state().meters.kehai;
      for (let i = 0; i < 20 && E._state().node !== 'w3-saruha'; i++) { step(w); await tick(1); }
      assert.equal(E._state().node, 'w3-saruha'); assert.equal(E._state().meters.kehai, full - 4);
    }
    w.close();
  }
});

test('挑戦モード：三つの異聞の結末に届き、表紙の記録に残る', async () => {
  // 異聞へ向かう決断：「ibun」へ続く道、または気配の増える道を選ぶ
  const toward = (n) => {
    if (n.k !== 'judge') return -1;
    let j = n.o.findIndex((o) => /ibun|inamu|shibashi/.test(o.go || ''));
    if (j < 0) { let best = 0; n.o.forEach((o, k) => { const v = (o.fx && o.fx.kehai) || 0; if (v > best) { best = v; j = k; } }); }
    return j;
  };
  const only = (re) => (n) => n.o.some((o) => re.test(o.go || '')) ? toward(n) : -1;
  const cases = [['kiritsubo', 'k-ibun-hajimaranu', only(/^k0-/)], ['kiritsubo', 'k-ibun-sato', only(/^k2-/)], ['wakamurasaki', 'w-ibun', toward]];
  for (const [ch, eid, pick] of cases) {
    const w = boot({ v: 1, settings: { view: '2d', big: false, instant: true, ruby: true, sound: false, classroom: false }, ch: {} });
    w.GENJI.Engine.start(ch);
    await playToEnd(w, { pick });
    const saved = JSON.parse(w.localStorage.getItem(KEY));
    assert.equal(saved.ch[ch].endings[eid], 1, eid + ' に届く');
    assert.match(w.document.querySelector('.gj-end').textContent, /異聞/);
    assert.match(w.document.querySelector('.gj-end').textContent, eid === 'w-ibun' ? /気配が5以上/ : /ため、この異聞に分かれました/);
    w.close();
  }
});

test('架空の帖：全ノード種別・分岐・遊びを通る', async () => {
  const w = boot(null, ['tests/fixtures/chapter.js']), E = w.GENJI.Engine;
  E.start('tameshi');
  await playToEnd(w);
  assert.ok(w.document.querySelector('.gj-end'));
});

test('原文帳と図鑑が開ける', () => {
  const w = boot(), d = w.document;
  d.querySelector('.gj-chap[data-ch="kiritsubo"]').click();
  [...d.querySelectorAll('[data-gj="book"]')].pop().click();
  assert.ok(d.querySelector('.gj-book .gj-gen-text'), '原文帳');
  d.querySelector('.gj-book [data-st="layer"][data-l="hinshi"]').click();
  assert.ok(d.querySelector('.gj-book .gj-tok'), '品詞分解の層');
  d.querySelector('.gj-book [data-st="zukan"]').click();
  assert.ok(d.querySelector('.gj-zk-item'), '図鑑の項目');
});

test('履歴：これまでの文・段の見出し・問いと自分の答えが残り、読み返せる', async () => {
  const w = boot(), E = w.GENJI.Engine, d = w.document;
  E.start('kiritsubo', 'k1');
  for (let i = 0; i < 400 && !(E._mode() === 'ask' && ['read', 'subject', 'keigo'].includes(E._cur().k)); i++) { step(w); await tick(1); }
  const n = E._cur();
  d.querySelector('.gj-opt[data-i="' + n.o.findIndex((o) => !o.ok) + '"]').click();
  d.querySelector('.gj-opt[data-i="' + n.o.findIndex((o) => o.ok) + '"]').click();
  const log = E._state().log;
  assert.ok(log.some((l) => l[3] === 'act'), '段の見出し');
  assert.ok(log.some((l) => l[3] === 'q' && l[1] === n.q), '問い');
  assert.equal(JSON.stringify(log.filter((l) => l[3] === 'a').slice(-2).map((l) => l[4])), '[0,2]', '一度目の誤り・読み直しての正解');
  d.querySelector('[data-gj="log"]').click();
  assert.ok(d.querySelector('.gj-modal .gj-log-q') && d.querySelector('.gj-modal .gj-log-a.ng') && d.querySelector('.gj-modal .gj-log-a.re'), '履歴の画面');
  assert.ok(E._meta().ch.kiritsubo.stat.k1, '段ごとの読解が記録される');
});

test('古い記録（段ごとの読解・履歴の種類がない）でも、目次と続きが開ける', () => {
  const old = { v: 1, settings: { view: '2d', big: false, instant: true, ruby: true, sound: false, classroom: true },
    ch: { kiritsubo: { gen: { k01: 1 }, cleared: { k0: 1 }, endings: {}, missed: {}, q: 3, ok: 2, save: { ch: 'kiritsubo', node: 'k1#0', act: 'k1', meters: {}, flags: {}, q: 1, ok: 1, picks: [], log: [['', '前の文', 0]], phase: null, met: {}, hinted: {}, seed: 1 } } }, last: 'kiritsubo' };
  const w = boot(old), E = w.GENJI.Engine, d = w.document;
  assert.ok(d.querySelector('[data-gj="continue"]'), '続きから');
  d.querySelector('.gj-chap[data-ch="kiritsubo"]').click();
  assert.ok(d.querySelector('.gj-acts'), '目次');
  E.continueSave('kiritsubo');
  assert.equal(E._state().node, 'k1#0');
});

test('和歌は上の句・下の句の二行に組む', () => {
  const w = boot(), U = w.GENJI.UI;
  const s = (x) => { const r = U.wakaSplit(x); return r && r.kami.map((u) => u.b).join('') + '/' + r.shimo.map((u) => u.b).join(''); };
  assert.equal(s('「限りとて別るる道の悲しきにいかまほしきは命なりけり」'), '限りとて別るる道の悲しきに/いかまほしきは命なりけり');
  assert.equal(s('「{初草|はつくさ}の若葉の上を見つるより旅寝の袖も露ぞ{乾|かわ}かぬ」'), '初草の若葉の上を見つるより/旅寝の袖も露ぞ乾かぬ');
  assert.equal(U.wakaSplit('「雀の子を犬君が逃がしつる。」'), null, '歌でない台詞は分けない');
});

test('結末：学習記録（コピー用の文）に読解率・読み・ふり返りが入る', async () => {
  const w = boot(null, ['tests/fixtures/chapter.js']), E = w.GENJI.Engine;
  E.start('tameshi');
  await playToEnd(w);
  const t = w.GENJI.UI.summaryText();
  assert.match(t, /読解率/);
  assert.match(t, /ふり返り/);
  assert.ok(w.document.querySelector('.gj-end [data-gj="copy"]') && w.document.querySelector('.gj-end [data-gj="print"]'));
});

test('自動歩行：原文の行だけは「次へ」まで待ち、ほかの文では止まらない。全行程が 1 分を大きく下回る。止まって 4 秒で説明が戻る', async () => {
  const w = boot();
  const G = w.GENJI, d = w.document, stage = d.createElement('div'), canvas = d.createElement('canvas');
  const surface = { clearRect() {}, drawImage() {}, fillRect() {}, strokeRect() {}, setLineDash() {},
    beginPath() {}, lineTo() {}, moveTo() {}, stroke() {}, arc() {}, fill() {}, strokeText() {}, fillText(x) { this.names = (this.names || []).concat(x); } };
  w.HTMLCanvasElement.prototype.getContext = () => surface;
  const S = { ui: stage, cv: canvas, w: 390, h: 844, cam: { t: { set() {} } },
    camera: { position: { set(x) { this.x = x; } }, lookAt() {} } };
  const route = { len: 103.4, at: (x) => ({ x, z: 0, dx: 1, dz: 0 }), dir: () => [1, 0] };
  const boxes = [], guide = { root: { position: { set(x) { this.x = x; } }, rotation: {} } };
  G.S3K = { bx: (...a) => { boxes.push(a); return { rotation: {} }; }, mat() {} };
  G.S3S = { KEN: 2.2, PLAN: { halls: [['kiritsubo', '淑景舎（桐壺）'], ['kokiden', '弘徽殿'], ['seiryoden', '清涼殿']].map(([id, name], i) => ({ id, name, x: i, z: 0, w: 1, d: 1 })), route: [[0, 0], [10, 0]] } };
  w.THREE = {};
  w.eval(fs.readFileSync(path.join(root, 'src/js/stage3d-activities.js'), 'utf8'));
  const ctx = { S, load: () => ({ path: route, SC: 2, wd: 3, dynRoot: { remove() {} } }), resize() {}, fx() {}, addFig: () => guide,
    div(cls, parent, tag = 'div') { const el = d.createElement(tag); el.className = cls; parent.appendChild(el); return el; },
    say(cb, line) { return line ? cb.say(line) : Promise.resolve(); } };
  const act = {};
  const seen = [], tagged = [];
  let ended = false, blocking = 0, next = null;
  const events = [{ at: .1, x: '淑景舎を出る。' }, { at: .3, kind: 'whisper', x: '「また、桐壺の方よ。」御簾の内から、声がもれる。' },
    { at: .5, kind: 'door', x: '行く手の戸が、内から閉ざされた。' }, { at: .7, kind: 'block', x: '振り返ると、来た側の戸も閉ざされている。' },
    { at: .8, kind: 'dirt', w: 'kataribe', src: 'gen', x: 'あやしきわざをしつつ、' }, { at: .9, x: '戸が開いた。' }];
  G.S3A.wataru(ctx, act, { intro: 'はじめ', outro: 'おわり', events }, {
    say(line) { seen.push(line.x); if (!line.flow) blocking++; if (line.src === 'gen') tagged.push(line.x);
      return /^あやしき/.test(line.x) ? new Promise((res) => { next = res; }) : Promise.resolve(); }
  }, () => { ended = true; });
  await Promise.resolve(); await Promise.resolve();
  const cap = () => stage.querySelector('.gj3-map-cap').textContent;
  assert.match(cap(), /あと 47 間/);
  /* 「進む」を短く押すと説明が消え、立ち止まって 4 秒たつと戻る */
  const hint = stage.querySelector('.gj3-hint'), go = stage.querySelector('.gj3-go');
  go.dispatchEvent(new w.Event('pointerdown')); act.frame(.05, 0, .1); go.dispatchEvent(new w.Event('pointerup'));
  assert.equal(hint.style.opacity, '0', '歩きだすと説明は消える');
  for (let i = 0; i < 6; i++) act.frame(.05, 0, .5);
  assert.equal(hint.style.opacity, '0', '3 秒では戻らない');
  for (let i = 0; i < 3; i++) act.frame(.05, 0, .5);
  assert.equal(hint.style.opacity, '1', '4 秒たつと操作の説明が戻る');
  stage.querySelector('[data-a3="auto"]').click();
  // 描画が 1 秒に 2 コマしか出ない重い端末を想定（elapsed = 0.5 秒）
  let t = 0, lastX = S.camera.position.x, stalled = 0;
  while (!ended && t < 120) {
    act.frame(.05, 0, .5); t += .5;
    await Promise.resolve();
    if (next) {   // 原文：押すまで何秒でも待ち、先へ進まない
      const x0 = S.camera.position.x, n0 = seen.length;
      for (let i = 0; i < 40; i++) act.frame(.05, 0, .5);
      assert.equal(S.camera.position.x, x0, '原文を読む間は立ち止まる'); assert.equal(seen.length, n0, '読み終えるまで次の文は出ない');
      next(); next = null; await Promise.resolve(); await Promise.resolve();
    }
    if (seen.length > 1 && seen.length < 7) { if (S.camera.position.x === lastX) stalled += .5; }
    lastX = S.camera.position.x;
  }
  assert.equal(ended, true, '最後まで歩ける');
  assert.ok(t < 45, '全行程（本文を読む時間こみ）は 45 秒未満：' + t + ' 秒');
  assert.deepEqual(seen.slice(1, 7), events.map((e) => e.x), 'すべての出来事の文が出る');
  assert.deepEqual(tagged, ['あやしきわざをしつつ、'], '原文の行だけ、原文の札が付くように src を渡す');
  assert.equal(blocking, 3, '「次へ」が要るのは、はじめ・おわりの文と、原文の行だけ');
  assert.ok(stalled < 12, '本文が出ても、ほとんど立ち止まらない（' + stalled + ' 秒）');
  assert.equal(boxes.length, 2, '廊に置くのは二枚の戸だけ。「あやしきわざ」では床に何も置かない（本文は何をしたかを書かない）');
  ['桐', '弘', '清'].forEach((c) => assert.ok(surface.names.includes(c), '地図に ' + c + ' の名')); assert.ok(surface.names.includes('いまここ'));
  assert.ok(guide.root.position.x > 0, '供の女房が前を行く');
  assert.equal(cap(), '着いた');
  act.cleanup();
  w.close();
});

test('絵巻：臥す姿は横になった絵、枕もとの人は離れて並ぶ。簾は人々の手前・垣の源氏の奥に下りる', () => {
  const w = boot(), S2 = w.GENJI.Stage2D, el = w.document.createElement('div');
  S2.mount(el);
  S2.setScene({ stage: 'sato', light: 'night', cast: [{ id: 'koui', at: 'naka', pose: 'lie' }, { id: 'haha', at: 'naka', pose: 'weep' }] });
  assert.ok(el.querySelector('.gj-s2-doll[data-id="koui"] .gj-s2-lie'), '臥す姿の絵');
  const at = (id) => el.querySelector('.gj-s2-doll[data-id="' + id + '"]').getAttribute('style').match(/translate\((-?[\d.]+)px,(-?[\d.]+)px/).slice(1).map(Number);
  assert.ok(at('haha')[1] < at('koui')[1] && at('haha')[0] > at('koui')[0], '母は枕もと（奥・頭の側）');
  ['koui+haha', 'koui@yoko', 'akari', 'tsuki', 'wide'].forEach((a) => S2.focus(a));
  S2.setScene({ stage: 'soubou', light: 'dusk', cast: [{ id: 'amagimi', at: 'kami' }, { id: 'genji', at: 'kaki', pose: 'peek' }] });
  S2.fx('misu');
  const kids = [...el.querySelector('.gj-s2-cast').children], i = kids.findIndex((e) => e.classList.contains('gj-s2-misu'));
  const ix = (id) => kids.findIndex((e) => e.getAttribute('data-id') === id);
  assert.ok(i > ix('amagimi') && i < ix('genji'), '簾は尼君の手前、源氏の奥');
  S2.unmount(); w.close();
});

/* 絵巻の遊び：帖データの遊びを、舞台の枠の大きさ（PC・スマホ縦）を決めて最後まで動かす */
const FRAMES = { '1180×820': [880, 550], '390×844': [390, 405] };
const gamesOf = (G, kind) => Object.values(G.chapters).flatMap((ch) => ch.acts.flatMap((a) => a.nodes.map((n, i) => ({ ch, a, n, i })))).filter((x) => x.n.t === 'game' && x.n.g === kind)
  .map((x) => Object.assign(x, { scene: x.a.nodes.slice(0, x.i).filter((n) => n.t === 'scene').pop() }));
function emaki(w, size) {
  const S2 = w.GENJI.Stage2D, el = w.document.createElement('div');
  w.document.body.appendChild(el); S2.mount(el);
  const box = el.querySelector('.gj-s2-box');
  Object.defineProperty(box, 'clientWidth', { value: size[0] }); Object.defineProperty(box, 'clientHeight', { value: size[1] });
  return { S2, el, box };
}
/* 人形の胸のあたりが、枠の中のどこに見えるか（%）。viewBox・寄り・人形の transform を画面から読んで計算する（舞台の内側の計算は使わない） */
function where(el, id, size) {
  const d = el.querySelector('.gj-s2-cast .gj-s2-doll[data-id="' + id + '"]');
  if (!d || d.style.display === 'none' || d.classList.contains('gj-veil')) return null;
  const n = (re, t, z) => (re.exec(t || '') || z).slice(1).map(Number), vb = el.querySelector('.gj-s2-svg').getAttribute('viewBox').split(' ').map(Number);
  const [x, y, s] = n(/translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\) scale\(([\d.]+)\)/, d.getAttribute('style'));
  const [tx, ty, z] = n(/translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\) scale\(([\d.]+)\)/, el.querySelector('.gj-s2-cam').getAttribute('style'), [0, 0, 0, 1]);
  const k = Math.max(size[0] / vb[2], size[1] / vb[3]);
  return [((tx + x * z - vb[0]) * k + (size[0] - vb[2] * k) / 2), ((ty + (y - 7 * s) * z - vb[1]) * k + (size[1] - vb[3] * k) / 2)];
}
/* 垣にあいた穴（px）：[x, y, rx, ry] */
const holesOf = (el) => (el.querySelector('.gj-s2-fencing path[fill-rule]').getAttribute('d').match(/M[-\d.]+ [-\d.]+a[-\d.]+ [-\d.]+/g) || []).map((m) => { const [x, y, rx, ry] = m.match(/-?[\d.]+/g).map(Number); return [x + rx, y, rx, ry]; });
const inHole = (h, p) => Math.pow((p[0] - h[0]) / h[2], 2) + Math.pow((p[1] - h[1]) / h[3], 2) < .5;

test('絵巻「渡る」：歩く人がずっと画面に出て先へ進み、札に内部の名前が出ない', async () => {
  const w = boot(), G = w.GENJI, tick = () => new Promise((r) => setTimeout(r, 0)), list = gamesOf(G, 'wataru');
  assert.ok(list.length >= 2);
  for (const size of Object.values(FRAMES)) for (const { ch, n, scene } of list) {
    const { S2, el } = emaki(w, size); let ended = null, last = null, moved = 0;
    S2.setScene(scene);
    S2.activity('wataru', n.cfg, { pov: ch.pov, say: () => Promise.resolve(), done: (r) => { ended = r; } });
    for (let i = 0; i < 30 && !ended; i++) {
      await tick();
      const p = where(el, ch.pov, size), name = n.cfg.stage + ' ' + size;
      assert.ok(p, name + '：歩く人の人形が画面にある');
      assert.ok(p[0] > 0 && p[0] < size[0] && p[1] > 0 && p[1] < size[1], name + '：歩く人は枠の中（' + p + '）');
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) > 5) moved++;
      last = p;
      const tags = [...el.querySelectorAll('.gj-s2-way span')].map((e) => e.textContent);
      tags.forEach((t) => { assert.ok(t.length > 0, '札が空でない'); assert.doesNotMatch(t, /[A-Za-z0-9]/, '札に内部名が出ない：' + t); });
      const b = el.querySelector('[data-s2="step"]'); if (b) b.click();
    }
    assert.ok(ended && ended.ok, '最後まで歩ける'); assert.ok(moved >= n.cfg.events.length, '出来事ごとに先へ進む');
    S2.unmount(); el.remove();
  }
  w.close();
});

test('絵巻「渡る」：どの立ち位置を始点・終点にしても、札は日本語の名（知らない名は出さない）', async () => {
  const w = boot(), G = w.GENJI, sp = G.stageSpec, { S2, el } = emaki(w, FRAMES['390×844']);
  const slots = new Set(sp.commonSlots.concat(...Object.values(sp.stages).map((s) => s.slots)));
  for (const from of slots) {
    S2.activity('wataru', { stage: 'watadono', from, to: 'nazo', events: [] }, { pov: 'koui' });
await new Promise((r) => setTimeout(r, 0));
    const [a, b] = [...el.querySelectorAll('.gj-s2-way span')].map((e) => e.textContent);
    assert.match(a, /[ぁ-んァ-ヶ一-龠]/, from); assert.doesNotMatch(a + b, /[A-Za-z]/, from);
  }
  S2.unmount(); w.close();
});

test('絵巻「垣間見」：押した隙間の人が見え、名札と人が合う。垣の外の源氏と惟光は入らない（PC・スマホ縦、どの順でも）', async () => {
  const w = boot(), G = w.GENJI, tick = () => new Promise((r) => setTimeout(r, 0)), [{ ch, n, scene }] = gamesOf(G, 'kaimami'), T = n.cfg.targets;
  assert.equal(T.length, 4);
  for (const [frame, size] of Object.entries(FRAMES)) for (const order of [[0, 1, 2, 3], [3, 1, 0, 2]]) {
    const { S2, el } = emaki(w, size); let next = null, said = [], ended = null;
    S2.setScene(scene);
    S2.activity('kaimami', n.cfg, { pov: ch.pov, say: (m) => { said.push(m.x); return new Promise((r) => { next = r; }); }, done: (r) => { ended = r; } });
    const send = async () => { const f = next; next = null; f(); await tick(); };
    await send();
    const gone = () => ['genji', 'koremitsu'].forEach((id) => assert.equal(where(el, id, size), null, frame + '：' + id + ' は垣の中の絵に出ない'));
    const label = (t) => { const e = [...el.querySelectorAll('.gj-s2-seen')].filter((q) => q.textContent === t.label); assert.equal(e.length, 1, frame + '：' + t.label + 'の名札'); return [parseFloat(e[0].style.left) / 100 * size[0], parseFloat(e[0].style.top) / 100 * size[1]]; };
    const agree = (t) => {   // 名札のすぐ上に開いた穴の中に、その人がいる
      const p = where(el, t.id, size), l = label(t), h = holesOf(el).filter((q) => inHole(q, p));
      assert.equal(h.length, 1, frame + '：' + t.label + 'は開いた所に見える');
      assert.ok(Math.abs(l[1] - (h[0][1] + h[0][3])) < 14 && Math.abs(l[0] - h[0][0]) < 60, frame + '：' + t.label + 'の名札はその人の穴の下');
      T.filter((o) => o !== t).forEach((o) => { const q = where(el, o.id, size); assert.ok(!q || !inHole(h[0], q), frame + '：' + t.label + 'の穴に' + o.label + 'がいない'); });
    };
    const seen = [];
    for (const k of order) {
      const t = T[k], gaps = [...el.querySelectorAll('[data-s2="gap"]')];
      assert.equal(gaps.length, 4 - seen.length); gone(); seen.forEach(agree);
      const b = el.querySelector('[data-s2="gap"][data-i="' + k + '"]'), bx = parseFloat(b.style.left) / 100 * size[0], by = parseFloat(b.style.top) / 100 * size[1];
      const d = el.querySelector('.gj-s2-doll[data-id="' + t.id + '"]'); d.classList.remove('gj-veil');
      const p = where(el, t.id, size); d.classList.add('gj-veil');
      assert.ok(Math.hypot(bx - p[0], by - p[1]) < 20, frame + '：隙間は、その向こうの人の所にある');
      b.click(); await tick();
      assert.equal(said[said.length - 1], t.x, '押した隙間の人の原文が出る');
      assert.equal(holesOf(el).length, 1); assert.equal(el.querySelectorAll('.gj-s2-seen').length, 1); agree(t); gone();
      seen.push(t); await send(); await send();
    }
    assert.equal(said[said.length - 1], n.cfg.outro); T.forEach((t) => assert.ok(where(el, t.id, size), '結びではみな見える'));
    await send(); assert.ok(ended && ended.found === 4);
    assert.ok(where(el, 'genji', size), '遊びが終わると、垣の外の源氏が戻る');
    S2.unmount(); el.remove();
  }
  w.close();
});

test('絵巻：平伏は体を回さず、頭を低くした専用の絵。振り向く姿でも胸の字は裏返らない', () => {
  const w = boot(), G = w.GENJI, S2 = G.Stage2D, d = w.document.createElement('div');
  for (const id of ['koui', 'amagimi', 'murasaki', 'mikado', 'hijiri', 'wakamiya']) {
    d.innerHTML = S2.dollSVG(id, 'bow');
    assert.ok(d.querySelector('.gj-s2-bow'), id); assert.doesNotMatch(d.querySelector('.gj-s2-body').getAttribute('transform'), /rotate/, id);
    for (const pose of G.stageSpec.poses) {
      d.innerHTML = S2.dollSVG(id, pose);
      const texts = d.querySelectorAll('text'); assert.equal(texts.length, 1, id + ' ' + pose + '：印の字は一つ');
      for (let e = texts[0]; e && e !== d; e = e.parentNode) assert.doesNotMatch(e.getAttribute('transform') || '', /scale\(-/, id + ' ' + pose + '：印の字が裏返っていない');
    }
  }
  /* 相手が左にいれば左へ頭を下げる。そのときも字は裏返さない */
  const el = w.document.createElement('div'); S2.mount(el);
  S2.setScene({ stage: 'iwaya', light: 'day', cast: [{ id: 'hijiri', at: 'kami', pose: 'bow' }, { id: 'genji', at: 'nakaL' }] });
  const h = el.querySelector('[data-id="hijiri"]'); assert.ok(h.querySelector('.gj-s2-bow [transform="scale(-1 1)"]')); assert.equal(h.querySelector('[transform="scale(-1 1)"] text'), null);
  S2.unmount(); w.close();
});

test('絵巻：夜の僧坊の庭には、遣水と篝火がある（スマホ縦でも枠に入る）', () => {
  const w = boot(), { S2, el } = emaki(w, FRAMES['390×844']), cast = [{ id: 'sozu', at: 'kami' }, { id: 'genji', at: 'naka' }];
  S2.setScene({ stage: 'soubou', light: 'night', season: 'spring', cast });
  const x = +/translate\((\d+)/.exec(el.querySelector('.gj-s2-kagari').getAttribute('transform'))[1], vb = el.querySelector('.gj-s2-svg').getAttribute('viewBox').split(' ').map(Number);
  assert.ok(x > vb[0] && x < vb[0] + vb[2]);
  S2.setScene({ stage: 'soubou', light: 'dusk', season: 'spring', cast });
  assert.equal(el.querySelector('.gj-s2-kagari'), null, '夕暮れにはともさない');
  S2.unmount(); w.close();
});

test('結び：左と右を一度ずつ押して組を作り、番号を保ったまま組み替えられる', async () => {
  const w = boot(null, ['tests/fixtures/chapter.js']), G = w.GENJI;
  const cfg = G.chapters.tameshi.acts[1].nodes.find((n) => n.g === 'musubi').cfg;
  const host = w.document.createElement('div');
  w.document.body.appendChild(host);
  const result = G.Games.run('musubi', cfg, host, { classroom: true, seed: 'test' });
  const card = (side, id) => host.querySelector('[data-g="' + side + '"][data-id="' + id + '"]');
  const badge = (side, id) => card(side, id).querySelector('.gj-ms-n').textContent;
  const check = () => host.querySelector('[data-g="check"]');
  assert.match(host.querySelector('.gj-ms-status').textContent, /札を押し/);
  assert.equal(host.querySelector('.gj-ms-item.sel'), null);
  card('left', 'l1').click();
  card('left', 'l1').click();
  assert.equal(card('left', 'l1').getAttribute('aria-pressed'), 'true', '同じ札を押しても選択を保つ');
  card('right', 'r2').click();
  assert.equal(badge('left', 'l1'), '1');
  assert.equal(badge('right', 'r2'), '1');
  card('left', 'l2').click();
  card('right', 'r1').click();
  assert.equal(badge('right', 'r1'), '2');
  check().click();
  assert.equal(host.querySelectorAll('.gj-ms-wrong').length, 4);
  card('left', 'l1').click();
  assert.equal(badge('left', 'l1'), '1', '組み替え先を選ぶまで今の組を保つ');
  card('right', 'r1').click();
  assert.equal(badge('right', 'r1'), '1');
  assert.equal(check().disabled, true, '同じ右札が二組に入らない');
  card('left', 'l2').click();
  card('right', 'r2').click();
  assert.equal(badge('right', 'r2'), '2');
  // 右の札から先に選んでも組める
  card('right', 'r2').click();
  card('right', 'r2').click();
  assert.equal(card('right', 'r2').getAttribute('aria-pressed'), 'true', '右の札も二度押しで外れない');
  card('left', 'l2').click();
  assert.equal(badge('right', 'r2'), '2', '右→左の順でも一度ずつで組める');
  check().click();
  assert.ok(host.querySelector('.gj-fb.ok'));
  host.querySelector('[data-g="done"]').click();
  const report = await result;
  assert.equal(report.tries, 2);
  assert.equal(report.ok, false, '一度目の成否を返す');
  w.close();
});

test('復習：保存した誤答だけを出し、正解した問いを外して読解率としおりを維持する', () => {
  const w = boot(null, ['tests/fixtures/chapter.js']), E = w.GENJI.Engine;
  E.start('tameshi');
  E._go('q-read');
  E.pick(1);
  E.pick(0);
  E._go('q-subj');
  E.pick(1);
  E.pick(0);
  const saved = JSON.parse(w.localStorage.getItem(KEY));
  const w2 = boot(saved, ['tests/fixtures/chapter.js']), E2 = w2.GENJI.Engine, d = w2.document;
  const click = (action, i) => d.querySelector('[data-gj="' + action + '"]' + (i == null ? '' : '[data-i="' + i + '"]')).click();
  E2.chapter('tameshi');
  click('review');
  assert.match(d.querySelector('.gj-modal-body').textContent, /1／2問/);
  click('review-hint');
  assert.ok(d.querySelector('.gj-modal .gj-hint'));
  click('review-pick', 0);
  assert.ok(d.querySelector('.gj-modal .gj-fb.ok .gj-exp'));
  click('review-next');
  click('review-pick', 1);
  assert.ok(d.querySelector('.gj-modal .gj-fb.ng .gj-fb-right'));
  click('review-next');
  assert.match(d.querySelector('.gj-modal-body').textContent, /2問中1問正解/);
  d.querySelector('.gj-modal-body [data-gj="closemodal"]').click();
  click('review');
  assert.match(d.querySelector('.gj-modal-body').textContent, /1／1問.*主語は誰か/);
  const record = JSON.parse(w2.localStorage.getItem(KEY)).ch.tameshi;
  assert.deepEqual(record.missed, { 'q-subj': 1 });
  assert.deepEqual(Object.keys(record.fp), ['q-subj'], '問いの指紋も一緒に外れる');
  const { missed, fp, ...story } = record;
  const { missed: oldMissed, fp: oldFp, ...oldStory } = saved.ch.tameshi;
  assert.deepEqual(story, oldStory, '復習は物語の採点や進行に影響しない');
  w.close();
  w2.close();
});

test('この回の復習は過去の読み違いと累計読解率を混ぜない', () => {
  const w = boot(null, ['tests/fixtures/chapter.js']), E = w.GENJI.Engine, d = w.document;
  const ix = E._index('tameshi'), end = ix.keys.find((key) => ix.map[key].n.e === 't-true');
  const click = (action, selector = '') => d.querySelector('[data-gj="' + action + '"]' + selector).click();
  function complete(questions) {
    E.start('tameshi');
    questions.forEach(([key, i]) => {
      E._go(key);
      E.pick(i);
      if (i !== 0) E.pick(0);
    });
    E._go(end);
  }
  complete([['q-read', 1], ['q-subj', 0]]);
  complete([['q-subj', 1]]);
  assert.match(d.querySelector('.gj-end-stats').textContent, /今回の読解率.*0％.*累計読解率.*33％/);
  assert.match(d.querySelector('[data-gj="review"]').textContent, /この回の復習（1問）/);
  click('review', '[data-scope="run"]');
  assert.match(d.querySelector('.gj-modal-body').textContent, /1／1問.*主語は誰か/);
  click('review-pick', '[data-i="0"]');
  click('review-next');
  d.querySelector('.gj-modal-body [data-gj="closemodal"]').click();
  E.chapter('tameshi');
  click('review');
  assert.match(d.querySelector('.gj-modal-body').textContent, /1／2問.*どういう意味か/);
  d.querySelector('.gj-modal [data-gj="closemodal"]').click();
  const records = d.querySelectorAll('[data-gj="record"]');
  assert.equal(records.length, 2);
  records[1].click();
  click('review', '[data-scope="run"]');
  assert.match(d.querySelector('.gj-modal-body').textContent, /1／1問.*どういう意味か/);
  w.close();
});

test('壊れた遷移で読了・結末・読解率を更新せず、目次へ戻れる', () => {
  const cases = [
    { t: 'go', to: 'missing' },
    { t: 'unknown' },
    { t: 'end', e: 'missing' },
    { id: 'bad', t: 'go', to: 'bad' },
    { t: 'set', set: { x: true } }
  ];
  for (const broken of cases) {
    const w = boot(null, ['tests/fixtures/chapter.js']), E = w.GENJI.Engine, d = w.document;
    const ch = w.GENJI.chapters.tameshi;
    w.GENJI.chapters.tameshi = { ...ch, acts: [
      { id: 'good', title: '最初の段', nodes: [{ id: 'good', x: '最初の文', next: broken.id || 'bad#0' }] },
      { id: 'bad', title: '壊れた段', nodes: [broken] }
    ] };
    const warnings = [];
    w.console.warn = (...args) => warnings.push(args.join(' '));
    E.start('tameshi');
    E._state().q = E._state().ok = 2;
    d.querySelector('.gj-panel .gj-next').click();
    const record = E._meta().ch.tameshi;
    assert.equal(d.querySelector('.gj-modal h3').textContent, '物語を進められません');
    assert.ok(d.querySelector('.gj-chapter'));
    assert.ok(!d.querySelector('.gj-end'));
    assert.deepEqual(Object.keys(record.cleared), []);
    assert.deepEqual(Object.keys(record.endings), []);
    assert.equal(record.q, undefined);
    assert.equal(record.ok, undefined);
    assert.equal(record.save.node, 'good');
    assert.match(warnings[0], /tameshi \/ good/);
    w.close();
  }
});

test('データ検証：next の参照切れを検出する', () => {
  const { load, verify } = require('../tools/verify-data.cjs');
  const G = load();
  G.chapters.kiritsubo.acts[0].nodes[0].next = 'missing-target';
  assert.ok(verify(G, ['kiritsubo']).errors.some((e) => e.includes('分岐先 missing-target がありません')));
});

test('文字送り：表示済みのルビとカーソルを残し、途中と最後で全文表示と一致する', () => {
  const w = boot(), G = w.GENJI, d = w.document;
  const pending = new Map();
  let serial = 0;
  w.setTimeout = (fn, ms) => { pending.set(++serial, { fn, ms }); return serial; };
  w.clearTimeout = (id) => { pending.delete(id); };
  function stepTimer(delay) {
    const [id, task] = pending.entries().next().value;
    assert.equal(task.ms, delay);
    pending.delete(id);
    task.fn();
  }

  const x = '【{御時|おほんとき}】、\n<&𠮷。';
  G.UI.say({ x, instant: true });
  const text = () => d.querySelector('.gj-text');
  const expected = text().innerHTML;
  G.UI.say({ x });
  assert.equal(text().textContent, '');
  stepTimer(60);
  const firstRuby = text().querySelector('em ruby'), caret = text().querySelector('.gj-caret');
  assert.equal(firstRuby.querySelector('rt').textContent, 'おほんとき');
  stepTimer(38);
  assert.equal(text().querySelector('em ruby'), firstRuby);
  assert.equal(text().querySelector('.gj-caret'), caret);
  stepTimer(98);
  assert.ok(text().querySelector('br'));
  assert.equal(G.UI.finishTyping(), true);
  assert.equal(text().querySelector('em ruby'), firstRuby);
  assert.equal(text().innerHTML, expected);
  assert.equal(pending.size, 0);
  assert.equal(G.UI.finishTyping(), false);

  G.UI.say({ x });
  assert.equal(G.UI.finishTyping(), true, '最初の一字が出る前でも全文を表示できる');
  assert.equal(text().innerHTML, expected);
  G.UI.say({ x });
  [60, 38, 98, 18, 18, 18, 18].forEach(stepTimer);
  assert.equal(pending.size, 0);
  assert.equal(text().innerHTML, expected, '最後まで待っても同じ本文になる');

  G.UI.say({ x });
  stepTimer(60);
  G.UI.panel(false);
  assert.equal(pending.size, 0);
  assert.equal(text().querySelector('.gj-caret'), null, '本文の窓を閉じたらタイマーとカーソルを片づける');
  w.close();
});

test('並べ替え：▲▼で一つずつ動き、押したボタンにフォーカスが残る。札を二枚押すと入れ替わる', async () => {
  const w = boot(null, ['tests/fixtures/chapter.js']), G = w.GENJI, d = w.document;
  const node = G.chapters.tameshi.acts.flatMap((a) => a.nodes).find((n) => n.g === 'narabe');
  const host = d.createElement('div');
  d.body.appendChild(host);
  const result = G.Games.run('narabe', node.cfg, host, { classroom: true, seed: 'test' });
  const order = () => [...host.querySelectorAll('.gj-nb-item')].map((li) => li.getAttribute('data-id'));
  const start = order();
  host.querySelector('.gj-nb-mv[data-g="up"][data-id="' + start[1] + '"]').click();
  assert.deepEqual(order().slice(0, 2), [start[1], start[0]], '▲で一つ上へ');
  assert.equal(d.activeElement.getAttribute('data-id'), start[1], '動かした札のボタンにフォーカスが残る');
  host.querySelector('.gj-nb-mv[data-g="down"][data-id="' + start[1] + '"]').click();
  assert.deepEqual(order(), start, '▼で元へ');
  const a = start[0], b = start[start.length - 1];
  host.querySelector('.gj-nb-main[data-id="' + a + '"]').click();
  host.querySelector('.gj-nb-main[data-id="' + b + '"]').click();
  assert.equal(order()[0], b, '二枚押すと入れ替わる');
  assert.equal(order()[start.length - 1], a);
  // 正しい順に並べて確かめる
  node.cfg.order.forEach((id, i) => { while (order().indexOf(id) > i) host.querySelector('.gj-nb-mv[data-g="up"][data-id="' + id + '"]').click(); });
  host.querySelector('[data-g="check"]').click();
  assert.ok(host.querySelector('.gj-fb.ok'));
  host.querySelector('[data-g="done"]').click();
  assert.equal((await result).ok, true);
  w.close();
});

test('原文帳の敬語の層：どの敬語も本文に印がつき、誰から誰へが名前で出る', () => {
  const w = boot(), G = w.GENJI, S = G.Study.state.layers, was = Object.assign({}, S);
  Object.assign(S, { yaku: false, chu: false, hinshi: false, keigo: true });
  let n = 0;
  ['kiritsubo', 'wakamurasaki'].forEach((id) => {
    const ch = G.chapters[id];
    ch.genbun.filter((g) => (g.keigo || []).length).forEach((g) => {
      const box = w.document.createElement('div'); box.innerHTML = G.Study.genHTML(ch, g);
      box.querySelectorAll('.gj-gen-text rt').forEach((r) => r.remove());
      g.keigo.forEach((k, i) => {
        const at = [...box.querySelectorAll('.gj-gen-text .q-' + i)];
        const word = k.w.replace(/（[^）]*）/g, '');
        assert.equal(at.map((e) => e.textContent).join(''), word, id + ' ' + g.id + ' ' + k.w);
        n++;
      });
      box.querySelectorAll('.gj-gen-keigo .gj-plate-n').forEach((p) => assert.ok(p.textContent.trim(), id + ' ' + g.id + ' 名前のない矢印'));
    });
  });
  assert.ok(n > 130, '確かめた敬語 ' + n);
  Object.assign(S, was);
});

test('若紫も桐壺も、訳（原文の段）を見せる前に、その原文を問う', () => {
  const w = boot(), G = w.GENJI;
  const norm = (s) => G.plain(s || '').replace(/[「」『』、。\s　]/g, '');
  ['kiritsubo', 'wakamurasaki'].forEach((id) => {
    const ch = G.chapters[id], text = {}, seen = [], late = [];
    ch.genbun.forEach((g) => { text[g.id] = norm(g.text); });
    ch.acts.forEach((a) => a.nodes.forEach((n, i) => {
      if (n.t === 'gen') seen.push(n.g);
      if (n.t !== 'ask' || n.k === 'judge' || !n.stem) return;
      const parts = n.stem.split('…').map(norm).filter((p) => p.length > 3);
      if (seen.some((g) => parts.some((p) => text[g].includes(p)))) late.push(a.id + '#' + i);
    }));
    assert.deepEqual(late, [], id + ': 訳のあとに問うている');
  });
});

test('敬意の問い：尊敬・謙譲・丁寧のどれも正解になる問いがある（「丁寧語は外れ」と覚えさせない）', () => {
  const G = boot().GENJI, n = { 尊敬語: 0, 謙譲語: 0, 丁寧語: 0 };
  G.chapterOrder.forEach((id) => G.chapters[id].acts.forEach((a) => a.nodes.forEach((q) => {
    if (q.k !== 'keigo') return;
    const x = G.plain(q.o.find((o) => o.ok).x), kind = Object.keys(n).find((k) => x.startsWith(k));
    if (kind) n[kind]++;
    if (kind && q.arrows && q.o.every((o) => /^(尊敬|謙譲|丁寧)語/.test(G.plain(o.x)))) assert.ok(q.arrows.some((r) => ({ sonkei: '尊敬語', kenjo: '謙譲語', teinei: '丁寧語' })[r.kind] === kind), q.q + ' の矢印と正解の種類');
  })));
  Object.keys(n).forEach((k) => assert.ok(n[k] >= 2, k + ' が正解の問い ' + n[k]));
});

test('立后前の藤壺を「后」と呼ばない（総称の「后妃」や、位の説明は別）', () => {
  const G = boot().GENJI;
  G.chapterOrder.forEach((id) => {
    const c = G.chapters[id], hits = JSON.stringify([c.acts, c.genbun, c.cutin, c.endings]).replace(/后妃|皇后|立后|后などに|后や皇太子/g, '').match(/.{0,20}后.{0,10}/g);
    assert.equal(hits, null, id);
  });
});

test('初登場の札は、あとの問いの答えや先の筋を明かさない。素性は人物一覧で開いて読む', () => {
  const w = boot(), G = w.GENJI, d = w.document;
  G.chapterOrder.forEach((id) => Object.keys(G.chapters[id].cutin).forEach((c) => {
    const card = G.chapters[id].cutin[c].slice(0, 4).join('　');
    assert.doesNotMatch(card, /祖母|紫の上|若紫|尼君の兄|かの人|慕う|のちの|まうけの君|一の皇子の女御|国の乱れ|おとしめ/, id + ' ' + c);
  }));
  G.Study.openChars('wakamurasaki');
  assert.match([...d.querySelectorAll('.gj-char details')].map((e) => e.textContent).join(), /素性.*のちに「紫の上」/);
});

test('遊びの中の原文は、創作の文と混ぜずに独立した出来事にする', () => {
  const G = boot().GENJI;
  G.chapterOrder.forEach((id) => G.chapters[id].acts.forEach((a) => a.nodes.forEach((n) => ((n.cfg && n.cfg.events) || []).forEach((e) => {
    if (e.w === 'kataribe') { assert.equal(e.src, 'gen', e.x); assert.doesNotMatch(e.x, /[「」—]/); }
    if (e.w && e.src !== 'gen') assert.doesNotMatch(e.x, /[「」]/, '創作の台詞にかぎを付けない');
  }))));
});

test('第五段の病の床では、心地の増減の札を出さない（目盛りは下がる）', async () => {
  const w = boot(), E = w.GENJI.Engine, notes = [], was = w.GENJI.UI.meterNote;
  w.GENJI.UI.meterNote = function (moved) { notes.push(moved.map((m) => m.name + m.delta).join()); return was.apply(this, arguments); };
  E.start('kiritsubo', 'k5');
  const from = notes.length;
  await until(w, () => E._state().node === 'k5-saigo');
  assert.equal(notes.slice(from).filter((x) => /心地/.test(x)).join(), '');
});

test('段の途中から読む人の「これまで」と標準の数値：数値は本筋を通した値と同じ、文は短く', async () => {
  for (const id of ['kiritsubo', 'wakamurasaki']) {
    const w = boot(), G = w.GENJI, E = G.Engine;
    E.start(id);
    await playToEnd(w);
    G.chapters[id].acts.forEach((a, i) => {
      if (!i) return assert.equal(a.before, undefined, a.id + '：最初の段には要らない');
      const n = G.plain(a.before || '').length;
      assert.ok(n >= 50 && n <= 90, a.id + ' の「これまで」は 50〜90 字：' + n);
      if (a.meters !== false) assert.deepEqual({ ...a.meters }, { ...E._state().entry[a.id].m }, a.id + ' の標準の数値');
    });
    w.close();
  }
});

test('meters: false の段では、メーターを出さない', () => {
  const w = boot(), E = w.GENJI.Engine, d = w.document;
  E.start('kiritsubo', 'k5');
  assert.ok(d.querySelectorAll('.gj-meter').length > 0, '更衣が生きている段では出る');
  E.start('kiritsubo', 'k6');
  assert.equal(d.querySelectorAll('.gj-meter').length, 0, '終の段では出さない');
});

test('桐壺の「心地」は、どの選び方でも第四段までは残り、第五段の別れの前に尽きる', () => {
  const G = boot().GENJI, ch = G.chapters.kiritsubo, def = ch.meters.find((m) => m.id === 'kokochi');
  const run = (pick) => {
    let v = def.init; const at = {};
    const add = (fx) => { if (fx && typeof fx.kokochi === 'number') v = Math.max(def.min, Math.min(def.max, v + fx.kokochi)); };
    ch.acts.forEach((a) => {
      a.nodes.forEach((n) => {
        if (n.id === 'k5-saigo') at.saigo = v;
        if (n.t === 'set') add(n.fx);
        if (n.t === 'ask') add({ kokochi: pick(n.o.map((o) => (o.fx && o.fx.kokochi) || 0)) });
        if (n.t === 'game') ((n.cfg && n.cfg.events) || []).forEach((e) => add(e.fx));
      });
      at[a.id] = v;
    });
    return at;
  };
  [Math.min, Math.max].forEach((f) => {
    const at = run((xs) => f(...xs));
    assert.ok(at.k4 > 0, '第四段の終わりに ' + at.k4);
    assert.equal(at.saigo, 0);
  });
});

test('若紫の序は出典を明示し、同じ問いの選択肢番号をモード間で保つ', () => {
  const w = boot(), E = w.GENJI.Engine, d = w.document;
  const ix = E._index('wakamurasaki');
  const question = ix.keys.find((key) => ix.map[key].n.source), kokoro = ix.keys.find((key) => ix.map[key].n.k === 'kokoro');
  const ending = ix.keys.find((key) => ix.map[key].n.t === 'end' && ix.map[key].n.e !== 'w-ibun');
  const order = () => Array.from(d.querySelectorAll('.gj-opt[data-i]'), (b) => b.getAttribute('data-i'));
  E.start('wakamurasaki', kokoro.split('#')[0]);
  E._go(kokoro);
  assert.match(d.querySelector('.gj-choose').textContent, /正解は複数。選ぶのは一つ/);
  E.start('wakamurasaki');
  E._go(question);
  const classroomOrder = order();
  E.pick(0);
  E._state().picks.push({key:'k1#12',q:'別帖の記録',a:'別帖の答え'});
  E._go(ending);
  assert.doesNotMatch(d.querySelector('.gj-picks').textContent, /別帖の記録/);
  assert.match(d.querySelector('.gj-picks').textContent, /十八の春.*桐壺からの引用/);
  assert.match(d.querySelector('.gj-end details').textContent, /第三段.*気配が5以上.*下ろされた簾/);
  assert.match(w.GENJI.UI.summaryText(), /累計読解率.*100％/);
  E.title();
  d.querySelector('.gj-seg[data-v="0"]').click();
  E.start('wakamurasaki');
  E._go(question);
  assert.deepEqual(order(), classroomOrder);
  E.pick(2);
  E._go(ending);
  const stats = d.querySelector('.gj-end-stats').textContent;
  assert.match(stats, /今回の読解率.*0％/);
  assert.match(stats, /累計読解率.*50％/);
  E.title();
  assert.match(d.querySelector('.gj-chap[data-ch="wakamurasaki"]').textContent, /累計読解率 50％/);
  w.close();
});

/* ---------- しおり・段の終わり・初登場・音 ---------- */
const settings = (classroom) => ({ v: 1, settings: { view: '2d', big: false, instant: true, ruby: true, sound: false, classroom }, ch: {} });
async function until(w, ok, opt, guard = 6000) {
  for (let i = 0; i < guard; i++) { if (ok()) return true; step(w, opt); await tick(1); }
  throw new Error('そこまで進めません: ' + w.GENJI.Engine._mode() + ' ' + (w.GENJI.Engine._state() || {}).node);
}
test('しおり：段へ飛ぶ・はじめから、の前に確かめ、段へ飛んでも答えと読解率を引き継ぐ', async () => {
  const w = boot(), E = w.GENJI.Engine, d = w.document;
  E.start('kiritsubo');
  await until(w, () => E._state().act === 'k2' && E._state().q > (E._state().astat.k1 || [0])[0]);
  const s = E._state(), q = s.q, k1 = s.astat.k1[0], picks = s.picks.length, node = s.node;
  E.chapter('kiritsubo');
  d.querySelector('[data-gj="jump"][data-act="k1"]').click();
  assert.equal(E._mode(), 'title', 'まだ始めない'); assert.ok(d.querySelector('.gj-restart'), '確かめの窓');
  d.querySelector('.gj-restart [data-gj="closemodal"]').click();
  assert.equal(E._meta().ch.kiritsubo.save.node, node, 'やめれば、しおりはそのまま');
  d.querySelector('[data-gj="jump"][data-act="k1"]').click();
  d.querySelector('.gj-restart [data-gj="start-go"]').click();
  assert.equal(E._state().act, 'k1');
  assert.equal(E._state().q, q - k1, '読み直す段の答えだけ取りなおす');
  assert.ok(E._state().picks.length > 0 && E._state().picks.length < picks, 'ほかの段の答えは残る');
  E.chapter('kiritsubo');
  d.querySelector('.gj-chapter-go [data-gj="start"]').click();
  assert.ok(d.querySelector('.gj-restart .danger'), 'はじめから、は記録が消えることを見せる');
});

test('段リンク：途中で読み込み直すと、しおりの続きから。別の段なら確かめてから。開いたまま替えても効く', async () => {
  const w = boot(), E = w.GENJI.Engine;
  E.start('kiritsubo', 'k1');
  for (let i = 0; i < 30; i++) { step(w); await tick(1); }
  const node = E._state().node; assert.equal(E._state().act, 'k1');
  w.location.hash = '#kiritsubo/k1'; await tick(20);
  assert.equal(E._state().node, node, 'しおりの続き');
  w.location.hash = '#kiritsubo/k3'; await tick(20);
  assert.equal(E._mode(), 'title'); assert.ok(w.document.querySelector('.gj-restart'));
  assert.equal(E._meta().ch.kiritsubo.save.node, node, '確かめるまで、しおりは動かない');
});

test('端末の「戻る」：開いている窓を一つ閉じるだけで、読んでいる所は変わらない', async () => {
  const w = boot(), E = w.GENJI.Engine, d = w.document, UI = w.GENJI.UI;
  E.start('kiritsubo', 'k1');
  const node = E._state().node, len = w.history.length;
  UI.modal({ id: 'a', title: 'a', html: 'a' }); UI.modal({ id: 'b', title: 'b', html: 'b', push: true });
  assert.equal(w.history.length, len + 1);
  w.history.back(); await tick(30);
  assert.equal(UI.modalId(), 'a', '重なった窓は一つずつ');
  w.history.back(); await tick(30);
  assert.equal(UI.modalId(), null); assert.equal(E._state().node, node);
  UI.modal({ id: 'a', title: 'a', html: 'a' }); UI.closeModal(); await tick(30);
  UI.modal({ id: 'c', title: 'c', html: 'c' }); await tick(30);
  assert.equal(UI.modalId(), 'c', 'ボタンで閉じたあとに開いた窓は、勝手に閉じない');
  assert.equal(d.querySelector('.gj-panel').inert, true, '背後は操作できない');
  UI.closeModal(); assert.equal(d.querySelector('.gj-panel').inert, false);
});

test('段の終わり：まとめに正答数・今日の語・一言が出て、記録をコピーでき、次の段の札を重ねない', async () => {
  const w = boot(), E = w.GENJI.Engine, d = w.document;
  E.start('kiritsubo', 'k1');
  await until(w, () => E._mode() === 'actend');
  const box = d.querySelector('.gj-actend'), s = E._state();
  assert.ok(!box.hidden); assert.ok(box.textContent.includes(s.astat.k1[1] + '／' + s.astat.k1[0]));
  assert.ok(box.querySelectorAll('.gj-words .gj-chip').length >= 3, '今日の語');
  const ta = box.querySelector('textarea'); ta.value = '「すぐれて」が大事'; ta.dispatchEvent(new w.Event('input', { bubbles: true })); ta.dispatchEvent(new w.Event('change', { bubbles: true }));
  const tx = w.GENJI.UI.actText();
  assert.ok(tx.includes('第一段') && tx.includes('「すぐれて」が大事') && tx.includes('今日の語'));
  assert.equal((tx.match(/^\d+\. .［第一段/gm) || []).length, s.picks.filter((p) => p.key.startsWith('k1')).length, 'この段の答えが、結末の記録と同じ形で全部入る');
  assert.equal(JSON.parse(w.localStorage.getItem(KEY)).ch.kiritsubo.save.memo.k1, '「すぐれて」が大事', '一言も保存される');
  box.querySelector('[data-gj="next"]').click();
  assert.ok(box.hidden); assert.equal(E._state().act, 'k2'); assert.notEqual(E._mode(), 'card');
});

test('初登場の札：視点人物には出さず、和歌と音を消した場面では出さない', async () => {
  for (const id of ['kiritsubo', 'wakamurasaki']) {
    const w = boot(), G = w.GENJI, E = G.Engine, seen = [], cut = G.UI.cutin, ch = G.chapters[id];
    G.UI.cutin = (c, info) => { if (info) seen.push([c, E._cur(), E._state().node]); return cut(c, info); };
    E.start(id); await playToEnd(w);
    const ids = seen.map((x) => x[0]);
    assert.ok(!ids.includes(ch.pov), id + '：あなた自身の札は出ない');
    seen.forEach(([c, n]) => { assert.notEqual(n.b, 'waka', c); assert.notEqual(n.k, 'waka', c); });
    // 本筋で一度も寄らない・話さない人（異聞だけに出る童たち）を除いて、全員の札が出る
    const missing = Object.keys(ch.cutin).filter((c) => c !== ch.pov && !ids.includes(c));
    assert.deepEqual(missing, id === 'wakamurasaki' ? ['warawabe'] : []);
  }
});

test('音楽：辞世から崩御の知らせまでは消え、段が変わると戻る', async () => {
  const w = boot(), G = w.GENJI, E = G.Engine, seq = []; let now = 'on';
  w.GJ_BGM = { sync() {}, mood(m) { if (m !== now) { now = m; seq.push(m); } } };
  E.start('kiritsubo', 'k5'); await until(w, () => E._mode() === 'end' || (E._state().act === 'k6' && E._mode() !== 'actend'));
  assert.deepEqual(seq, ['low', 'off', 'low', 'on']);
});

test('問い：始まりの焦点は問いの文にあり、Enter では答えを選ばない。読み直しでは問いを頭に残す', async () => {
  const w = boot(), E = w.GENJI.Engine, d = w.document;
  E.start('kiritsubo', 'k1');
  await until(w, () => E._mode() === 'ask' && E._cur().k === 'read');
  assert.ok(d.activeElement.classList.contains('gj-ask-q'));
  d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  assert.equal(E._mode(), 'ask'); assert.equal(d.querySelectorAll('.gj-fb').length, 0);
  d.querySelector('.gj-opt[data-i="' + E._cur().o.findIndex((o) => !o.ok) + '"]').click();
  assert.ok(d.activeElement.classList.contains('gj-ask-q'), '読み直しでも、次の選択肢に焦点を移さない');
  assert.ok(d.querySelector('.gj-ask .gj-ask-q') && !d.querySelector('.gj-hint').hidden);
});

test('原文帳：用意のない層は、敬語が無いという意味ではないと知らせる', () => {
  const w = boot(), d = w.document, G = w.GENJI;
  const g = G.chapters.kiritsubo.genbun[0]; g.keigo = [];
  const idx = G.Engine._index('kiritsubo').map, key = Object.keys(idx).find((k) => idx[k].n.t === 'gen' && idx[k].n.g === g.id);
  G.Engine.start('kiritsubo', idx[key].act.id); G.Engine._go(key);
  const b = d.querySelector('.gj-panel [data-st="layer"][data-l="keigo"]');
  assert.equal(b.getAttribute('aria-disabled'), 'true'); b.click();
  assert.match(d.querySelector('.gj-toast').textContent, /敬語が無いという意味ではありません/);
});
