// 実際のブラウザー（Chromium）で画面を開く確認。実行: npm run test:browser
// 表紙 → 帖を選ぶ → 数ノード進める、を PC 幅とスマホ縦（390×844）で行い、コンソールエラーが 0 であることを確かめる。
// あわせて tests/fixtures の架空の帖を最後まで通し、全ノード種別・遊び（絵巻の wataru / kaimami を含む）が完走することを見る。
// 帖データがまだ無いときは、fixtures の帖だけで動かす。SKIP_3D=1 で 3D の確認を省く。
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const page = 'file://' + path.resolve(__dirname, '..', process.argv[2] || 'index.html');
const FIXTURE = path.resolve(__dirname, 'fixtures', 'chapter.js');
const KEY = 'genji:v1';

async function open(browser, viewport, view, url) {
  const p = await browser.newPage({ viewport, hasTouch: viewport.width < 600, isMobile: viewport.width < 600 });
  // 3D は CI（GPU なしのソフトウェア描画）で 1 コマ数秒かかる。押す操作の待ちを長めにとる（実機の速さとは別）
  if (view === '3d') p.setDefaultTimeout(120000);
  const errors = [];
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  // 別の担当が作成中のファイルが無いときの「読み込めない」は数えない（それでも起動することを見る）
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FILE_NOT_FOUND/.test(m.text())) errors.push('console: ' + m.text()); });
  await p.addInitScript(([key, view]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ v: 1, settings: { view, big: false, instant: true, ruby: true, sound: false, classroom: true }, ch: {} }));
  }, [KEY, view]);
  await p.goto(url || page);
  await p.waitForFunction(() => window.GENJI && window.GENJI.Engine && window.GENJI.Engine._mode() === 'title');
  const real = await p.evaluate(() => window.GENJI.chapterOrder.slice());
  await p.addScriptTag({ path: FIXTURE });
  await p.evaluate(() => window.GENJI.Engine.title());
  return { p, errors, real };
}

/** 一手進める：札 → 次へ → 選択肢 → 遊び、の順に押せるものを押す。 */
const STEP = () => {
  const E = window.GENJI.Engine, vis = (s) => [...document.querySelectorAll(s)].find((e) => e.offsetParent && !e.disabled);
  if (E._mode() === 'card') return document.querySelector('.gj-card').click();
  if (E._mode() === 'actend') return document.querySelector('.gj-actend [data-gj="next"]').click();
  let b = vis('.gj-panel .gj-next') || vis('[data-g="done"]');
  if (b) return b.click();
  const n = E._cur();
  if (E._mode() === 'ask' && n) {
    const i = n.o.findIndex((o) => o.ok), pickI = i >= 0 ? i : 0;
    b = document.querySelector('.gj-opt[data-i="' + pickI + '"]');
    if (b && !b.disabled) return b.click();
  }
  if (vis('.gj-musubi')) {
    const c = n.cfg, left = c.left.find((l) => !document.querySelector('.gj-ms-item.L.linked[data-id="' + l.id + '"]'));
    if (left) { const L = document.querySelector('.gj-ms-item.L[data-id="' + left.id + '"]'); if (!L.classList.contains('sel')) L.click(); return document.querySelector('.gj-ms-item.R[data-id="' + c.pairs[left.id] + '"]').click(); }
  }
  b = vis('[data-g="check"]') || vis('[data-s2="step"]') || vis('[data-s2="gap"]');
  if (b) return b.click();
  b = vis('[data-a3="peek"]');
  if (b) return b.click();
  // 3D の遊び：補助ボタン（自動で歩く・手がかり）で進める
  b = vis('[data-a3="auto"]');
  if (b && !b.classList.contains('gj3-on')) return b.click();
};
async function play(p, until, guard = 700) {
  for (let i = 0; i < guard; i++) {
    if (await p.evaluate(until)) return i;
    await p.evaluate(STEP);
    // 3D の遊びの最中は、歩く・目をとめる時間を待つ
    await p.waitForTimeout(await p.evaluate(() => !!(window.GENJI.Stage3D && window.GENJI.Stage3D._state && window.GENJI.Stage3D._state.act)) ? 300 : 40);
  }
  throw new Error('進みませんでした: mode=' + await p.evaluate(() => window.GENJI.Engine._mode() + ' node=' + (window.GENJI.Engine._state() || {}).node));
}
const rect = (p, s) => p.$eval(s, (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height, w: r.width }; });

// 本物の全問を小さな縦画面で読み切れ、各選択肢を直接押せること。
async function smallQuestions(browser) {
  const { p, real, errors } = await open(browser, {width:320,height:568}, '2d');
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.locator('[data-gj=howto]:visible').first().click();
  for (const key of ['Shift+Tab','Tab','Tab']) {
    await p.keyboard.press(key);
    assert.ok(await p.evaluate(() => document.activeElement.closest('.gj-modal') !== null));
  }
  await p.keyboard.press('Escape');
  assert.ok(await p.evaluate(() => !document.querySelector('.gj-screen').inert));
  await p.click('.gj-chap[data-ch="'+real[0]+'"]');
  await p.click('[data-gj="start"]');
  await play(p, () => GENJI.Engine._mode() === 'ask');
  const snap = () => p.evaluate(() => {
    const E = GENJI.Engine, s = E._state();
    return [E._mode(), s.node, s.phase, s.q];
  });
  const before = await snap();
  for (const k of ['h','1','Enter','Space']) await p.keyboard.press(k);
  assert.deepEqual(await snap(), before, '非表示中に採点しない');
  await p.keyboard.press('Escape');
  const guide = p.locator('.gj-choice-page');
  assert.match(await guide.innerText(), /下にあと[1-4]件/);
  for (let i = 0; i < 5 && !(await guide.innerText()).includes('先頭'); i++) {
    await guide.tap();
    await p.waitForFunction(() => {
      const s = document.querySelector('.gj-choice-list');
      return s.scrollTop > 0;
    });
  }
  await p.waitForFunction(() => document.querySelector('.gj-choice-page').textContent.includes('先頭'));
  await guide.tap();
  await p.waitForFunction(() => document.querySelector('.gj-choice-list').scrollTop === 0);
  assert.deepEqual(await snap(), before, '選択肢の頁送りでは採点しない');
  for (const [width,height] of [[320,568],[360,800],[375,667],[390,844],[768,1024],[1024,768],[1180,820]]) {
    await p.setViewportSize({width,height});
    for (const big of [false,true]) {
      const result = await p.evaluate(({big,real}) => {
        document.documentElement.classList.toggle('gj-big',big);
        const failed = [];
        let count = 0;
        for (const id of real) {
          const c = GENJI.chapters[id];
          for (const act of c.acts) for (const n of act.nodes) if (n.t === 'ask') {
            GENJI.UI.ask(n,{pov:c.pov,order:n.o.map((_,i)=>i)});
            const f = document.querySelector('.gj-float-opts');
            const q = document.querySelector('.gj-panel');
            const list = f.querySelector('.gj-choice-list');
            if (f.querySelector('.gj-choice-page').hidden !== (list.scrollHeight <= list.clientHeight + 1))
              failed.push([act.id,'選択肢の残り件数',n.q]);
            if (f.getBoundingClientRect().top < q.getBoundingClientRect().bottom - 1 ||
                f.getBoundingClientRect().bottom > innerHeight + 1) failed.push([act.id,'問いと選択肢の位置',n.q]);
            for (const o of f.querySelectorAll('.gj-opt')) {
              count++;
              o.scrollIntoView({block:'nearest',behavior:'instant'});
              const r = o.getBoundingClientRect();
              const target = document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
              if (!o.contains(target) || r.top < document.querySelector('.gj-top').getBoundingClientRect().bottom-1 ||
                  r.bottom > f.getBoundingClientRect().bottom+1) failed.push([act.id,n.q]);
            }
          }
        }
        return {count,failed};
      },{big,real});
      assert.ok(result.count > 0);
      assert.deepEqual(result.failed, [], width+'px big='+big);
      console.log('✔',width,'big='+big,result.count,'選択肢');
    }
  }
  assert.deepEqual(errors,[]);
  await p.close();
}

async function story(browser, name, viewport, view) {
  const { p, errors, real } = await open(browser, viewport, view);
  const phone = viewport.width < 600;
  assert.ok(await p.isVisible('.gj-title h1'), name + ': 表紙が出る');
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, name + ': 表紙が横にはみ出さない');
  // 表紙の絵（src/img/cover.webp、dist では埋め込み）が読み込まれて敷かれる
  await p.waitForFunction(() => { const b = document.querySelector('.gj-cover'); return b && (b.classList.contains('on') || b.classList.contains('none')); });
  assert.ok(await p.evaluate(() => { const i = document.querySelector('.gj-cover.on img'); return !!i && i.naturalWidth >= 1600; }), name + ': 表紙の絵が出る');
  const stageKind = await p.evaluate(() => window.GENJI.Engine.stageName());
  const check = async (label) => {
    // 文字の窓は画面内。スマホでは会話・問いは下 4 割以内、読む量の多い原文だけ 5.6 割以内（解説は 7 割以内）。ボタンは 44px 以上
    if (!(await p.isVisible('.gj-panel'))) return;
    const r = await rect(p, '.gj-panel');
    assert.ok(r.bottom <= viewport.height + 1 && r.left >= -1 && r.right <= viewport.width + 1, name + ': ' + label + ' 窓が画面内');
    const feedback = await p.$('.gj-panel.gj-p-fb'), genbun = await p.$('.gj-panel.gj-p-gen');
    if (phone) assert.ok(r.h <= viewport.height * (feedback ? 0.7 : genbun ? 0.56 : 0.4) + 2, name + ': ' + label + ' 窓の高さ（' + Math.round(r.h) + 'px）');
    const small = await p.$$eval('.gj-panel button', (bs) => bs.filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.className + ':' + Math.round(b.getBoundingClientRect().height)));
    assert.deepEqual(small, [], name + ': ' + label + ' タップ領域は 44px 以上');
  };

  assert.ok(await p.$eval('.gj-s-title', el => el.scrollWidth <= el.clientWidth), name + ': 表紙の横はみ出しなし');
  // 本物の帖：表紙 → 帖 → はじめから → 数ノード
  for (const id of real) {
    await p.click('.gj-chap[data-ch="' + id + '"]');
    assert.ok(await p.isVisible('.gj-acts'), name + ': ' + id + ' の目次');
    await p.click('[data-gj="start"]');
    let seen = 0;
    for (let i = 0; i < 14; i++) {
      await p.evaluate(STEP); await p.waitForTimeout(60);
      const m = await p.evaluate(() => window.GENJI.Engine._mode());
      if (/say|ask|gen|feedback/.test(m)) { seen++; await check(id + ' ' + m); }
    }
    assert.ok(seen >= 3, name + ': ' + id + ' を数ノード進められる');
    assert.ok(await p.evaluate((k) => !!JSON.parse(localStorage.getItem(k)).ch, KEY), name + ': 保存される');
    await p.evaluate(() => window.GENJI.Engine.title());
    assert.ok(await p.isVisible('[data-gj="continue"]'), name + ': 表紙に「続きから」');
  }

  // 架空の帖を最後まで
  await p.click('.gj-chap[data-ch="tameshi"]');
  await p.click('[data-gj="start"]');
  await play(p, () => window.GENJI.Engine._mode() === 'say');
  await check('台詞');
  if (!phone) { await p.keyboard.press('Enter'); }
  // 文字を隠す → 戻す
  await p.click('[data-gj="hide"]');
  assert.equal(await p.isVisible('.gj-panel'), false, name + ': 文字を隠すと窓が消える');
  await p.click('[data-gj="reveal"]');
  assert.ok(await p.isVisible('.gj-panel'), name + ': 文字を表示で戻る');
  // 原文の段：層を重ねる
  await play(p, () => window.GENJI.Engine._mode() === 'gen');
  await check('原文の段');
  await p.click('.gj-panel [data-st="layer"][data-l="hinshi"]');
  assert.ok(await p.isVisible('.gj-panel .gj-tok'), name + ': 品詞分解の層');
  await p.click('.gj-panel [data-st="layer"][data-l="keigo"]');
  assert.ok(await p.isVisible('.gj-panel .gj-u-k'), name + ': 敬語の層');
  // 読解：一度目はヒント、二度目に解説
  await play(p, () => window.GENJI.Engine._mode() === 'ask');
  await check('問い');
  if (!phone) {
    const wm = await p.$eval('.gj-float .gj-stem', (e) => getComputedStyle(e).writingMode);
    assert.equal(wm, 'vertical-rl', name + ': 広い画面では問う原文が縦書き');
    assert.ok(await p.isVisible('.gj-float .gj-stem-float') && !(await p.isVisible('.gj-panel-body .gj-stem')), name + ': 問う原文は窓の外（上）に浮かべ、窓を大きくしない');
    await p.keyboard.press('2');   // 画面の二番目の選択肢
    assert.notEqual(await p.evaluate(() => window.GENJI.Engine._state().phase), null, name + ': 数字キーで選べる');
    await p.evaluate(() => { const E = window.GENJI.Engine, s = E._state(); if (E._mode() !== 'ask') E._go(s.node); else { s.phase = null; E._go(s.node); } });
    await p.waitForFunction(() => window.GENJI.Engine._mode() === 'ask');
  }
  assert.ok(await p.isVisible('.gj-float .gj-opt'), name + ': 選択肢は窓の上に浮かべる');
  await p.click('.gj-opt[data-i="2"]');
  assert.ok(await p.isVisible('.gj-fb.retry'), name + ': 授業モードの読み直し');
  assert.ok(await p.isVisible('.gj-hint'), name + ': ヒントが出る');
  await p.click('.gj-opt[data-i="0"]');
  assert.ok(await p.isVisible('.gj-fb.ok'), name + ': 解説が出る');
  assert.equal(await p.isVisible('.gj-float .gj-opt'), false, name + ': 答えたら選択肢は消える');
  await check('解説');
  // 敬語：矢印の帯
  await play(p, () => window.GENJI.Engine._state().node === 'q-keigo' && window.GENJI.Engine._mode() === 'feedback');
  assert.ok(await p.isVisible('.gj-arrow'), name + ': 敬意の方向の帯');
  if (stageKind !== '3D') assert.ok(await p.$('.gj-s2-arrow'), name + ': 絵巻の舞台に矢印');
  await check('敬語の解説');
  // 遊びを通って結末へ
  await play(p, () => window.GENJI.Engine._state().node === 'g-narabe');
  await check('並べ替え');
  {
    // ▲ を本物のマウスで押すと一つ上がり、押したボタンにフォーカスが残る（続けて押せる）
    const order = () => p.$$eval('.gj-nb-item', (li) => li.map((e) => e.getAttribute('data-id')));
    const before = await order(), id = before[1];
    await p.click('.gj-nb-mv[data-g="up"][data-id="' + id + '"]');
    const after = await order();
    assert.equal(after[0], id, name + ': 並べ替えの ▲ で一つ上へ');
    assert.equal(await p.evaluate(() => { const a = document.activeElement, li = a && a.closest('.gj-nb-item'); return li && li.getAttribute('data-id'); }), id, name + ': 押したあとも、動かした札にフォーカスが残る');
    await p.click('.gj-nb-mv[data-g="down"][data-id="' + id + '"]');
    assert.deepEqual(await order(), before, name + ': ▼ で元へ戻る');
  }
  await play(p, () => window.GENJI.Engine._state().node === 'g-musubi');
  await check('結ぶ');
  await p.click('.gj-ms-item.L[data-id="l1"]');
  await p.click('.gj-ms-item.R[data-id="r1"]');
  assert.equal(await p.textContent('.gj-ms-item.R[data-id="r1"] .gj-ms-n'), '1', name + ': 左右の札を一回ずつ押すと結べる');
  await play(p, () => window.GENJI.Engine._state().node === 'g-kaimami');
  if (stageKind === '3D') {
    await play(p, () => window.GENJI.Engine._mode() === 'game' && document.querySelector('.gj3-kaimami-controls:not([hidden])'));
    await p.getByRole('button', { name: '右を見る' }).click();
    assert.match(await p.textContent('.gj3-kaimami-controls .gj3-hint'), /輪の中に入れ、輪が金色に満ちるまで/, name + ': 垣間見の手がかり');
  }
  await play(p, () => window.GENJI.Engine._mode() === 'end');
  assert.ok(await p.isVisible('.gj-end'), name + ': 結末とふり返り');
  assert.match(await p.textContent('.gj-end'), /春の終わり/, name + ': 本文どおりの結末');
  // 原文帳・図鑑・設定
  await p.click('.gj-end [data-gj="book"]');
  assert.ok(await p.isVisible('.gj-book .gj-gen-text'), name + ': 原文帳');
  await p.click('.gj-book [data-st="zukan"]');
  assert.ok(await p.isVisible('.gj-zk-item'), name + ': 図鑑の項目');
  await p.click('[data-gj="modalback"]');
  await p.click('[data-gj="closemodal"]');
  await p.click('.gj-end [data-gj="title"]');
  await p.click('.gj-screen [data-gj="settings"]');   // 上の帯にも同じボタンがある（表紙では隠れている）
  await p.click('[data-gj="set"][data-k="big"]');
  assert.ok(await p.evaluate(() => document.documentElement.classList.contains('gj-big')), name + ': 文字を大きく');
  await p.click('[data-gj="closemodal"]');
  assert.deepEqual(errors, [], name + ': エラーなし');
  await p.close();
  console.log('✔ ' + name + '（舞台：' + stageKind + '、本物の帖 ' + real.length + '）');
}

/** 話し手の頭の画面上の位置（3D は頭の座標を投影、絵巻は光っている人形の上の方）。舞台にいなければ null。 */
const HEAD = () => {
  const G = window.GENJI, E = G.Engine, n = E._cur(), ch = G.chapters[E._state().ch], id = n.w === 'you' ? ch.pov : n.w;
  if (G.stage === G.Stage3D) {
    const S = G.Stage3D._state, f = S.figs[id] && S.figs[id][0];
    if (!f) return null;
    const v = f.headWorld(new window.THREE.Vector3()); v.project(S.camera);
    const r = S.cv.getBoundingClientRect();
    return { id, x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
  }
  const d = document.querySelector('.gj-s2-doll.gj-on'); if (!d) return null;
  const r = d.getBoundingClientRect();
  return { id, x: r.left + r.width / 2, y: r.top + r.height * 0.22 };
};
/** 窓とその上に重なるもの（名札・札・浮かべた選択肢）のいちばん上。 */
const COVER_TOP = () => Math.min(...[...document.querySelectorAll('.gj-panel, .gj-wname, .gj-wtab, .gj-float-opts')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect().top));
/** タブレット横：文字の窓は文の長さで伸び縮みせず小さめ。話し手の顔は窓・選択肢に隠れない。 */
async function layout(browser, name, viewport, view) {
  const { p, errors } = await open(browser, viewport, view);
  const at = async (key) => {
    // 着いたかを確かめてから一手進める、を一度の evaluate で行う（3D の場面の切り替えが間に終わって、目当ての節を押し過ごさないように）
    const stepUnless = new Function('k', 'const E = window.GENJI.Engine; if (E._state() && E._state().node === k && /^(say|ask)$/.test(E._mode())) return true; (' + STEP.toString() + ')(); return false;');
    for (let i = 0; i < 600; i++) {
      if (await p.evaluate(stepUnless, key)) return;
      await p.waitForTimeout(40);
    }
    throw new Error(name + ': ' + key + ' に着かない（' + await p.evaluate(() => { const E = window.GENJI.Engine, b = document.querySelector('.gj-panel-body'); return E._mode() + ' ' + (E._state() || {}).node + ' scroll ' + Math.round(b.scrollTop) + '/' + (b.scrollHeight - b.clientHeight) + ' next=' + ((document.querySelector('.gj-panel .gj-next') || {}).textContent || '-'); }) + '）');
  };
  const settle = async () => {
    // 3D：寄りのカメラを目標まで進めてから測る（ソフトウェア描画では一コマが遅いので、補間を待たない）
    await p.evaluate(() => { const G = window.GENJI, S = G.Stage3D && G.Stage3D._state; if (G.stage === G.Stage3D && S.cam) { S.cam.t.copy(S.goal.t); S.cam.az = S.goal.az; S.cam.el = S.goal.el; S.cam.dist = S.goal.dist; } });
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  };
  await p.evaluate(() => window.GENJI.Engine.start('kiritsubo', 'k1'));
  const hs = [];
  let seen = 0;
  // k1#9 弘徽殿の短い台詞、k1#10 長めの原文、k1#12 読解（解説が長い）、k1#17 女房の台詞、k1-meshi 視点人物（更衣）への問い
  for (const key of ['k1#9', 'k1#10', 'k1#12', 'k1#17', 'k1-meshi']) {
    await at(key); await settle();
    const r = await rect(p, '.gj-panel'), mode = await p.evaluate(() => window.GENJI.Engine._mode());
    hs.push(Math.round(r.h));
    assert.ok(r.h <= viewport.height * 0.25 && r.h >= 100, name + ': ' + key + ' 窓は小さめ（' + Math.round(r.h) + 'px）');
    if (mode === 'ask') assert.ok(await p.isVisible('.gj-float .gj-opt'), name + ': 選択肢が見える');
    const head = await p.evaluate(HEAD), top = await p.evaluate(COVER_TOP);
    if (head) {
      seen++;
      assert.ok(head.y > 0 && head.y < top - 8 && head.x > 0 && head.x < viewport.width, name + ': ' + key + ' ' + head.id + ' の顔が窓・選択肢に隠れない（顔 ' + Math.round(head.y) + 'px／窓 ' + Math.round(top) + 'px）');
    }
    if (key === 'k1#12') {
      // 答えると解説に合わせて窓が広がり、解説の末尾まで読める。
      await p.evaluate(() => { const n = window.GENJI.Engine._cur(); document.querySelector('.gj-opt[data-i="' + n.o.findIndex((o) => o.ok) + '"]').click(); });
      assert.equal(await p.isVisible('.gj-float .gj-opt'), false, name + ': 答えたら選択肢は消える');
      const body = await rect(p, '.gj-panel-body');
      const feedback = await rect(p, '.gj-fb');
      assert.ok(feedback.top >= body.top && feedback.bottom <= body.bottom + 1, name + ': 解説が窓に収まる');
      if (await p.evaluate(() => { const b = document.querySelector('.gj-panel-body'); return b.scrollHeight - b.clientHeight - b.scrollTop > 6; })) {
        assert.equal((await p.textContent('.gj-panel .gj-next')).trim(), '続き', name + ': 続きがあるときは「続き」');
        await p.click('.gj-panel .gj-next'); await p.waitForTimeout(600);
        assert.ok(await p.evaluate(() => document.querySelector('.gj-panel-body').scrollTop > 0) && await p.evaluate(() => window.GENJI.Engine._mode() === 'feedback'), name + ': 「続き」で窓の中を送る');
      }
    }
  }
  assert.ok(Math.max(...hs) - Math.min(...hs) <= 1, name + ': 窓の高さは文の長さで変わらない（' + hs.join('・') + '）');
  assert.ok(seen >= 3, name + ': 話し手の顔を確かめられた');
  assert.deepEqual(errors, [], name + ': エラーなし');
  await p.close();
  console.log('✔ ' + name + '（窓 ' + hs[0] + 'px）');
}


/** 押せること：段の札が上の帯（設定・目次）を覆わない。文字を大きくしても「次へ」は窓の中をスクロールせずに押せる。音楽は最初の操作のあと鳴りはじめる。 */
async function reach(browser, name, viewport, url) {
  const { p, errors } = await open(browser, viewport, '2d', url);
  const onTop = (sel) => p.evaluate((sel) => {
    const e = [...document.querySelectorAll(sel)].find((x) => x.offsetParent); if (!e) return 'なし';
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.top < -1) return '画面の外';
    const hit = document.elementFromPoint(x, y);
    return hit && (hit === e || e.contains(hit)) ? 'ok' : '覆われている：' + (hit && hit.className);
  }, sel);
  // 音楽を入にして、最初の操作（表紙の帖を押す）のあと鳴る
  await p.evaluate(() => { const m = JSON.parse(localStorage.getItem('genji:v1')); m.settings.bgm = true; m.settings.big = true; localStorage.setItem('genji:v1', JSON.stringify(m)); });
  await p.reload();
  await p.waitForFunction(() => window.GENJI && window.GENJI.Engine && window.GENJI.Engine._mode() === 'title');
  await p.click('.gj-screen [data-gj="settings"]');
  await p.click('[data-gj="closemodal"]');
  if (await p.evaluate(() => !!window.GJ_BGM)) {
    await p.waitForFunction(() => window.GJ_BGM.playing(), null, { timeout: 15000 }).catch(() => {});
    assert.ok(await p.evaluate(() => window.GJ_BGM.playing()), name + ': 最初の操作のあと音楽が鳴る');
  }
  await p.evaluate(() => window.GENJI.Engine.start('kiritsubo', 'k1'));
  await p.waitForFunction(() => window.GENJI.Engine._mode() === 'card');
  assert.ok(await p.evaluate(() => document.documentElement.classList.contains('gj-big')), name + ': 文字を大きく');
  let tops = 0;
  for (const sel of ['.gj-top [data-gj="settings"]', '.gj-top [data-gj="menu"]', '.gj-top [data-gj="sound"]']) {
    const r = await onTop(sel); if (r === 'なし') continue;   // 狭い幅では、設定はメニューの中
    assert.equal(r, 'ok', name + ': 段の札が出ていても ' + sel + ' を押せる'); tops++;
  }
  assert.ok(tops >= 1, name + ': 上の帯のボタンを確かめた');
  // 30 手ほど進め、「次へ」（または選択肢）がいつも画面の中で、窓の内側を送らずに押せる
  let checked = 0;
  for (let i = 0; i < 60 && checked < 30; i++) {
    const mode = await p.evaluate(() => window.GENJI.Engine._mode());
    if (mode === 'say' || mode === 'gen' || mode === 'feedback' || mode === 'react') {
      assert.equal(await onTop('.gj-panel .gj-next'), 'ok', name + ': ' + mode + ' ' + await p.evaluate(() => window.GENJI.Engine._state().node) + ' の「次へ」');
      checked++;
    } else if (mode === 'ask') {
      assert.equal(await onTop('.gj-float .gj-opt'), 'ok', name + ': 選択肢');
      checked++;
    }
    await p.evaluate(STEP); await p.waitForTimeout(30);
  }
  assert.ok(checked >= 20, name + ': 十分に確かめた（' + checked + '）');
  assert.deepEqual(errors, [], name + ': エラーなし');
  await p.close();
  console.log('✔ ' + name + '（' + checked + ' 手）');
}

/** 遊びの窓（並べ替え・結ぶ）：本物の帖のすべてで、札が折れずに読めて、「確かめる」が窓を送らなくても見える。
 *  （CSS の読み込み順で札の幅が 46px に潰れたことがある。架空の帖の短い札では気づけないので、本物の帖で幅を測る） */
async function games(browser, name, viewport, big) {
  const { p, errors } = await open(browser, viewport, '2d');
  if (big) await p.evaluate(() => document.documentElement.classList.add('gj-big'));
  const list = await p.evaluate(() => window.GENJI.chapterOrder.filter((id) => id !== 'tameshi').flatMap((ch) => window.GENJI.chapters[ch].acts.flatMap((a) => a.nodes.map((n, i) => ({ ch, act: a.id, key: n.id || a.id + '#' + i, g: n.t === 'game' && n.g })).filter((x) => x.g === 'narabe' || x.g === 'musubi'))));
  for (const x of list) {
    const at = name + ': ' + x.ch + ' ' + x.key + ' ' + x.g;
    await p.evaluate((x) => { const E = window.GENJI.Engine; E.start(x.ch, x.act); window.GENJI.UI.card(null); E._go(x.key); }, x);
    await p.waitForSelector('.gj-panel .gj-game');
    const m = await p.evaluate(() => {
      const R = (e) => e.getBoundingClientRect(), pn = document.querySelector('.gj-panel'), P = R(pn), c = document.querySelector('.gj-game [data-g="check"]'), C = R(c);
      const body = pn.querySelector('.gj-panel-body');
      return { w: R(document.querySelector('.gj-game')).width, sw: Math.max(pn.scrollWidth - pn.clientWidth, body.scrollWidth - body.clientWidth),
        nb: [...document.querySelectorAll('.gj-nb-item')].map((li) => { const k = [...li.children].map(R); return { w: k[1].width, h: k[1].height, row: Math.max(...k.map((r) => r.top)) - Math.min(...k.map((r) => r.top)) }; }),
        checkText: (() => { const r = document.createRange(); r.selectNodeContents(c); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size; })(), seen: [...document.querySelectorAll('.gj-nb-item')].every((li) => R(li).bottom <= C.top + 1 && R(li).top >= P.top),
        ms: [...document.querySelectorAll('.gj-ms-item')].map((e) => ({ w: R(e).width })),
        check: C.top >= P.top && C.bottom <= Math.min(P.bottom, innerHeight) + 1 && C.width > 60 && (c.disabled || c.contains(document.elementFromPoint(C.left + C.width / 2, C.top + C.height / 2))) };
    });
    m.nb.forEach((r, i) => {
      assert.ok(r.w >= m.w * 0.5, at + ' 札' + (i + 1) + ' の幅（' + Math.round(r.w) + '／窓 ' + Math.round(m.w) + 'px）');
      assert.ok(r.row < 2, at + ' 札' + (i + 1) + ' の番号・札・▲▼ が一行に並ぶ');
      assert.ok(r.h <= (big ? 130 : 96), at + ' 札' + (i + 1) + ' が縦に折れない（高さ ' + Math.round(r.h) + 'px）');
    });
    m.ms.forEach((r) => assert.ok(r.w >= m.w * 0.4, at + ' 札の幅（' + Math.round(r.w) + 'px）'));
    assert.ok(m.check, at + ' 「確かめる」が窓の中に見える');
    assert.ok(m.checkText <= 1, at + ' 「確かめる」が折り返さない');
    if (m.nb.length && m.nb.length <= 4 && !big && viewport.height > 600) assert.ok(m.seen, at + ' 札がすべて一度に見える');
    assert.ok(m.sw <= 1, at + ' 横にはみ出さない');
    if (x.g === 'musubi') {
      // 「同じ番号・同じ色が一組」：二組結ぶと、番号の丸は組ごとに違う色・左右で同じ色
      const cols = await p.evaluate(() => {
        const ids = (s) => [...document.querySelectorAll('.gj-ms-item.' + s)].map((e) => e.getAttribute('data-id')), L = ids('L'), R = ids('R');
        [0, 1].forEach((i) => { document.querySelector('.gj-ms-item.L[data-id="' + L[i] + '"]').click(); document.querySelector('.gj-ms-item.R[data-id="' + R[i] + '"]').click(); });
        const c = (s, id) => getComputedStyle(document.querySelector('.gj-ms-item.' + s + '[data-id="' + id + '"] .gj-ms-n')).backgroundColor;
        return [0, 1].map((i) => [c('L', L[i]), c('R', R[i])]);
      });
      assert.ok(cols[0][0] === cols[0][1] && cols[1][0] === cols[1][1] && cols[0][0] !== cols[1][0], at + ' 番号の丸が組ごとに色分けされる（' + JSON.stringify(cols) + '）');
    }
  }
  assert.ok(list.length >= 5, name + ': 本物の帖の遊びを確かめた（' + list.length + '）');
  assert.deepEqual(errors, [], name + ': エラーなし');
  await p.close();
  console.log('✔ ' + name + '（' + list.length + ' つ）');
}

/** 問い・読み直し・解説・原文・段の終わり：どの幅でも、読むものと押すものが画面に収まる。 */
async function reading(browser, name, viewport, big) {
  const { p, errors } = await open(browser, viewport, '2d');
  if (big) await p.evaluate(() => document.documentElement.classList.add('gj-big'));
  const goTo = async (act, src) => {
    await p.evaluate(([act, src]) => {
      const f = new Function('n', 'return ' + src), E = window.GENJI.Engine, ix = E._index('kiritsubo').map, k = Object.keys(ix).find((k) => ix[k].act.id === act && f(ix[k].n));
      E.start('kiritsubo', act); window.GENJI.UI.card(null); E._go(k); window.GENJI.UI.cutin(null); window.GENJI.UI.caption(null);
    }, [act, src]);
    await p.waitForTimeout(350);
  };
  const pick = (ok) => p.evaluate((ok) => { const n = window.GENJI.Engine._cur(); document.querySelector('.gj-opt[data-i="' + n.o.findIndex((o) => !!o.ok === ok) + '"]').click(); }, ok);
  const look = () => p.evaluate(() => {
    const R = (e) => e.getBoundingClientRect(), $ = (s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent), b = document.querySelector('.gj-panel-body'), B = R(b), P = R(document.querySelector('.gj-panel')), nx = $('.gj-panel .gj-next')[0], q = $('.gj-ask-q')[0];
    const lines = (e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((c) => Math.round(c.top))).size; };
    return { bar: R(document.querySelector('.gj-top')).bottom, panel: P.height, inside: P.top >= 0 && P.bottom <= innerHeight + 1 && P.right <= innerWidth + 1, sw: b.scrollWidth - b.clientWidth, top: b.scrollTop,
      pages: Math.ceil((b.scrollHeight - 6) / b.clientHeight), body: b.clientHeight, opts: $('.gj-float-opts').map((e) => [R(e).top, R(e).bottom, e.scrollHeight - e.clientHeight])[0] || null,
      q: q ? R(q).top >= B.top - 1 && R(q).top + 20 <= B.bottom : null, focus: document.activeElement && document.activeElement.className, stem: $('.gj-stem-k').map(lines),
      next: nx ? R(nx).top >= P.top && R(nx).bottom <= Math.min(P.bottom, innerHeight) + 1 : null, text: b.textContent,
      arrows: $('.gj-panel .gj-arrow').map((a) => { const k = [...a.children].map(R), mid = k.map((r) => (r.top + r.bottom) / 2); return { row: Math.max(...mid) - Math.min(...mid), order: k.every((r, i) => !i || r.left >= k[i - 1].right - 1), over: k[k.length - 1].right - R(a).right }; }) };
  });
  const base = (r, at) => { assert.ok(r.inside, at + ' 窓が画面の中'); assert.ok(r.sw <= 1, at + ' 横にはみ出さない'); r.stem.forEach((n) => assert.equal(n, 1, at + ' 「問う原文」の札は折れない')); };
  for (const [act, src] of [['k5', "n.k === 'read'"], ['k5', "n.k === 'keigo' && n.arrows && n.arrows.length > 1"], ['k1', "n.k === 'subject'"]]) {
    await goTo(act, src);
    let at = name + ': ' + act + ' ' + src, r = await look();
    base(r, at); assert.ok(r.q, at + ' 問いの文が見える');
    if (viewport.height > 520) assert.ok(r.opts && r.opts[0] >= r.bar - 1 && r.opts[1] <= viewport.height + 1, at + ' 選択肢が上の帯に潜らず、画面に収まる');   // 横向きのスマホは窓ごと送る
    assert.match(r.focus, /gj-ask-q/, at + ' 焦点は問いの文');
    await p.keyboard.press('Enter');
    assert.equal(await p.evaluate(() => window.GENJI.Engine._mode()), 'ask', at + ' Enter で答えを選ばない');
    await p.evaluate(() => { document.querySelector('.gj-panel-body').scrollTop = 0; });
    await p.waitForTimeout(400); await pick(false); await p.waitForTimeout(400); r = await look(); at += '（読み直し）';
    base(r, at); assert.match(r.focus, /gj-ask-q/, at + ' 読み直しでも、次の選択肢に焦点を移さない');
    await pick(true); await p.waitForTimeout(350); r = await look(); at += '（解説）';
    base(r, at); if (viewport.height > 520) assert.ok(r.next, at + ' 「次へ」が見える');
    assert.ok(r.pages <= 4, at + ' 解説は四頁まで（' + r.pages + '）');
    r.arrows.forEach((a) => assert.ok(a.row < 4 && a.order && a.over <= 1, at + ' 敬意の図は「誰から → 誰へ」が一行に並ぶ ' + JSON.stringify(a)));
    if (/arrows/.test(src)) assert.equal(r.arrows.length, 2, at + ' 敬意の図が二つ');
  }
  await goTo('k1', "n.t === 'gen'");
  const g = await look(); base(g, name + ': 原文'); if (viewport.height > 520) { assert.ok(g.next, name + ': 原文の「次へ」が見える'); assert.ok(g.body >= Math.min(380, viewport.height * .28), name + ': 原文を読む広さ（' + g.body + 'px）'); }
  // 段の終わりのまとめ
  await p.evaluate(() => { const E = window.GENJI.Engine, ix = E._index('kiritsubo'), ks = ix.order || Object.keys(ix.map); E.start('kiritsubo', 'k1'); window.GENJI.UI.card(null); E._go(ks.filter((k) => ix.map[k].act.id === 'k1').pop()); });
  await play(p, () => window.GENJI.Engine._mode() === 'actend', 60);
  await p.waitForTimeout(600);
  const a = await p.evaluate(() => { const e = document.querySelector('.gj-actend'), n = e.querySelector('[data-gj="next"]'); n.scrollIntoView({ block: 'end' }); const r = n.getBoundingClientRect(); return { sw: e.scrollWidth - e.clientWidth, ok: r.top >= 0 && r.bottom <= innerHeight + 1 && n.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)), small: [...e.querySelectorAll('button, summary')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).length }; });
  assert.ok(a.sw <= 1 && a.ok, name + ': 段の終わりのまとめから次の段へ進める'); assert.equal(a.small, 0, name + ': まとめのボタンは 44px 以上');
  assert.deepEqual(errors, [], name + ': エラーなし');
  await p.close();
  console.log('✔ ' + name);
}

/** 読み落とさせない：全部の問いで読み直しのときに問いと原文が残る・縦書きは左端まで見せてから訳へ・遊びの解説・原文帳・初登場の札。 */
async function keep(browser, viewport) {
  const name = '読み落とさない ' + viewport.width + '×' + viewport.height, flat = viewport.height <= 520, { p, errors } = await open(browser, viewport, '2d');
  await p.emulateMedia({ reducedMotion: 'reduce' });   // 送りの動きを待たずに数える
  const asks = await p.evaluate(async () => {
    const out = [], G = window.GENJI, frame = () => new Promise((r) => requestAnimationFrame(r));
    for (const id of G.chapterOrder.filter((c) => c !== 'tameshi')) { const c = G.chapters[id]; for (const act of c.acts) for (const [i, n] of act.nodes.entries()) { if (n.t !== 'ask') continue;
      G.UI.ask(n, { pov: c.pov, order: n.o.map((_, j) => j) }); await frame();
      const list = document.querySelector('.gj-choice-list'), page = document.querySelector('.gj-choice-page'), hidden = list.scrollHeight - list.clientHeight > 8, told = !page.hidden;
      G.UI.askRetry(n, [n.o.findIndex((o) => !o.ok)]); await frame();
      const B = document.querySelector('.gj-panel-body').getBoundingClientRect();
      const see = (s) => { const e = [...document.querySelectorAll(s)].find((x) => x.offsetParent); if (!e) return null; const r = e.getBoundingClientRect(); return Math.max(0, Math.min(r.bottom, B.bottom) - Math.max(r.top, B.top)) / r.height; };
      out.push({ k: act.id + '#' + i, hidden, told, q: see('.gj-ask-q'), stem: see('.gj-panel-body .gj-stem'), hint: !n.hint || !!document.querySelector('.gj-hint').offsetParent });
    } } return out;
  });
  assert.ok(asks.length > 100, name + ': 本物の帖の問いをすべて見る（' + asks.length + '）');
  asks.forEach((r) => { assert.ok(r.q >= .97, name + ': 読み直しでも問いの文が窓に残る ' + JSON.stringify(r)); assert.ok(r.hint, name + ': ヒントが見える ' + r.k);
    if (!flat) assert.ok(r.stem === null || r.stem >= .97, name + ': 読み直しでも問う原文が窓に残る ' + JSON.stringify(r));
    assert.ok(!r.hidden || r.told, name + ': 隠れた選択肢の件数を知らせる ' + r.k); });
  const gens = await p.evaluate(async () => {
    const G = window.GENJI, E = G.Engine, out = [], wait = () => new Promise((r) => setTimeout(r, 5));
    for (const c of G.chapterOrder.filter((x) => x !== 'tameshi')) { const ix = E._index(c).map; for (const k of Object.keys(ix)) { if (ix[k].n.t !== 'gen') continue;
      E.start(c, ix[k].act.id); G.UI.card(null); E._go(k); await wait();
      const v = () => document.querySelector('.gj-panel .gj-gen-text'), nx = document.querySelector('.gj-panel .gj-next').getBoundingClientRect(), P = document.querySelector('.gj-panel').getBoundingClientRect();
      const over = v().scrollWidth - v().clientWidth, r = { k, next: nx.height > 0 && nx.top >= P.top && nx.bottom <= Math.min(P.bottom, innerHeight) + 1, vt: v().classList.contains('gj-vt'), over, left: 0, n: 0 };
      while (E._mode() === 'gen' && E._state().node === k && r.n < 20) { r.left = Math.max(r.left, Math.abs(v().scrollLeft)); r.n++; E.advance(); await wait(); }
      out.push(r);
    } } return out;
  });
  assert.ok(gens.length > 40);
  gens.forEach((r) => { assert.ok(r.next, name + ': 原文の「次へ／続き」が窓の中に見える ' + r.k); assert.ok(!r.vt || r.left >= r.over - 2, name + ': 縦書きは左端まで見せてから次へ ' + JSON.stringify(r)); assert.ok(r.n <= (flat ? 8 : 6), name + ': 送る回数が増えすぎない ' + JSON.stringify(r)); });
  // 並べ替え・結ぶ：答えたあと、解説を終わりまで見せてから次へ
  const games = await p.evaluate(async () => {
    const G = window.GENJI, E = G.Engine, out = [], wait = () => new Promise((r) => setTimeout(r, 60)), q = (s) => document.querySelector(s);
    for (const c of G.chapterOrder.filter((x) => x !== 'tameshi')) { const ix = E._index(c).map; for (const k of Object.keys(ix)) { const n = ix[k].n; if (n.t !== 'game' || !/^(narabe|musubi)$/.test(n.g)) continue;
      E.start(c, ix[k].act.id); G.UI.card(null); E._go(k); await wait();
      if (n.g === 'musubi') { n.cfg.left.forEach((l) => { q('.gj-ms-item.L[data-id="' + l.id + '"]').click(); q('.gj-ms-item.R[data-id="' + n.cfg.pairs[l.id] + '"]').click(); }); q('[data-g=check]').click(); }
      else for (let i = 0; i < 2; i++) if (q('[data-g=check]')) q('[data-g=check]').click();
      await wait();
      const r = { k, n: 0, left: 0 }, b = q('.gj-panel-body');
      while (q('[data-g=done]') && r.n < 9) { r.left = b.scrollHeight - b.clientHeight - b.scrollTop; r.n++; q('[data-g=done]').click(); await wait(); }
      out.push(r);
    } } return out;
  });
  games.forEach((r) => { assert.ok(r.n > 0 && r.left <= 24, name + ': 解説を終わりまで見せてから次へ ' + JSON.stringify(r)); assert.ok(r.n <= (flat ? 4 : viewport.width < 720 ? 2 : 1), name + ': 解説が一目で読める ' + JSON.stringify(r)); });
  // 原文帳：選ぶ欄・次の原文・品詞の札・印刷
  await p.evaluate(() => { const E = window.GENJI.Engine, ix = E._index('kiritsubo').map; E.start('kiritsubo', 'k1'); window.GENJI.UI.card(null); E._go(Object.keys(ix).find((k) => ix[k].act.id === 'k1' && ix[k].n.t === 'gen')); });
  await p.click('.gj-top [data-gj="book"]'); await p.waitForSelector('.gj-book-pick select');
  const book = () => p.evaluate(() => ({ i: document.querySelector('.gj-book-pick select').selectedIndex, t: document.querySelector('.gj-book .gj-gen-h b').textContent, hinshi: !!document.querySelector('.gj-book [data-l="hinshi"]'), top: document.querySelector('.gj-book-pick select').getBoundingClientRect().top, focus: document.activeElement.tagName }));
  const b0 = await book(); assert.ok(b0.hinshi, name + ': 品詞分解のある原文には品詞の札');
  await p.click('.gj-book-pick [aria-label="次の原文"]'); const b1 = await book(); assert.ok(b1.i === b0.i + 1 && b1.t !== b0.t, name + ': 次の原文へ');
  await p.selectOption('.gj-book-pick select', { index: 9 }); const b2 = await book();
  assert.ok(b2.i === 9 && b2.focus === 'SELECT' && b2.top > 0 && b2.top < viewport.height, name + ': 選んだ欄が見えたまま ' + JSON.stringify(b2)); assert.ok(!b2.hinshi, name + ': 品詞分解の無い原文では品詞の札を出さない');
  await p.emulateMedia({ media: 'print' });
  assert.ok(await p.isVisible('.gj-book .gj-gen-text') && !await p.isVisible('.gj-panel') && !await p.isVisible('.gj-book-pick'), name + ': 原文帳を印刷するとその原文が出る');
  await p.emulateMedia({ media: 'screen' }); await p.click('[data-gj="closemodal"]');
  // 初登場の札は、窓（話し手の名札）に重ならない
  await p.evaluate(() => { const E = window.GENJI.Engine, c = window.GENJI.chapters.wakamurasaki, ix = E._index('wakamurasaki').map, U = window.GENJI.UI; E.start('wakamurasaki', 'w1'); U.card(null); E._go(Object.keys(ix).find((k) => ix[k].act.id === 'w1' && ix[k].n.x)); U.cutin(null); U.caption(null); const id = Object.keys(c.cutin)[0]; U.cutin(id, c.cutin[id]); });
  await p.waitForSelector('.gj-cutin.on'); await p.waitForTimeout(600);
  const cut = await rect(p, '.gj-cutin'), win = await rect(p, '.gj-panel'), tag = await rect(p, '.gj-wbar');
  assert.ok(cut.h > 30 && (cut.bottom <= tag.top + 1 || cut.right <= win.left + 1), name + ': 初登場の札が話し手の名札に重ならない ' + JSON.stringify([cut, tag]));
  if (viewport.width < 720) assert.ok(tag.top - cut.bottom < 40, name + ': スマホ縦では札が窓のすぐ上（顔を覆わない）');
  assert.deepEqual(errors, [], name + ': エラーなし'); await p.close();
  console.log('✔ ' + name + '（問い ' + asks.length + '・原文 ' + gens.length + '・送る回数 ' + gens.reduce((s, r) => s + r.n, 0) + '）');
}

/** 和歌の窓（歌が全部見えているのに「続き」を出さない）と、端末の「戻る」・学習記録の開き直し。 */
async function records(browser, viewport, url) {
  const name = '和歌の窓・戻る・学習記録 ' + viewport.width + '×' + viewport.height, { p, errors } = await open(browser, viewport, '2d', url);
  const waka = await p.evaluate(() => {
    const E = window.GENJI.Engine, out = [];
    ['kiritsubo', 'wakamurasaki'].forEach((id) => { const ix = E._index(id); E.start(id); window.GENJI.UI.card(null);
      ix.keys.filter((k) => ix.map[k].n.b === 'waka').forEach((k) => { const n = ix.map[k].n; window.GENJI.UI.say({ w: n.w, x: n.x, src: n.src, b: n.b, instant: true });
        const text = document.querySelector('.gj-panel .gj-text').getBoundingClientRect().bottom, end = document.querySelector('.gj-panel-body').getBoundingClientRect().bottom;
        out.push({ k: id + '/' + k, more: document.querySelector('.gj-panel').classList.contains('gj-has-more'), hidden: Math.round(text - end) }); }); });
    E.title(); return out;
  });
  assert.ok(waka.length >= 6);
  waka.forEach((x) => assert.ok(!x.more || x.hidden > 0, name + ': 空押しの「続き」 ' + JSON.stringify(x)));
  await p.waitForTimeout(100);
  await p.click('.gj-chap[data-ch="kiritsubo"]'); await p.click('.gj-acts [data-act="k1"]');
  const go = '.gj-restart [data-gj="start-go"]'; if (await p.isVisible(go)) await p.click(go);
  await p.waitForFunction(() => window.GENJI.Engine._mode() === 'card'); await p.click('.gj-card');
  await p.click('.gj-burger'); await p.goBack(); await p.waitForFunction(() => !window.GENJI.UI.modalId());
  assert.equal(await p.evaluate(() => window.GENJI.Engine._mode()), 'say', name + ': まず窓を閉じる');
  await p.goBack(); await p.waitForSelector('.gj-acts');
  assert.ok(await p.isVisible('.gj-chapter-go [data-gj="continue"]'), name + ': 戻ると目次。しおりは残る');
  await p.click('.gj-chapter-go [data-gj="continue"]');
  await p.evaluate(() => { const E = window.GENJI.Engine, ix = E._index('kiritsubo'); E._go(ix.keys.filter((k) => ix.map[k].n.t === 'end').pop()); if (E._mode() === 'actend') E.advance(); });
  await p.waitForSelector('.gj-end'); await p.fill('.gj-furikaeri textarea >> nth=0', 'わたしの考え、一つめ');
  await p.reload(); await p.waitForSelector('.gj-chap'); await p.click('.gj-chap[data-ch="kiritsubo"]'); await p.click('.gj-records [data-gj="record"]');
  assert.equal(await p.inputValue('.gj-furikaeri textarea >> nth=0'), 'わたしの考え、一つめ', name + ': 読み込み直しても残る');
  await p.emulateMedia({ media: 'print' });
  assert.ok(await p.isVisible('.gj-sheet-h') && await p.isVisible('.gj-furikaeri .gj-ink') && !await p.isVisible('.gj-furikaeri textarea'), name + ': 印刷には氏名の欄と書いた文が出る');
  assert.deepEqual(errors, [], name + ': エラーなし'); await p.close(); console.log('✔ ' + name);
}

/** 公開と同じく http で配る（音楽の素材は fetch で読むので、file:// では読めない） */
function serve() {
  const http = require('node:http'), fs = require('node:fs'), base = path.resolve(__dirname, '..');
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.b64': 'text/plain' };
  const srv = http.createServer((q, r) => {
    const f = path.join(base, decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
    if (!f.startsWith(base)) { r.statusCode = 403; return r.end(); }
    fs.readFile(f, (e, b) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream'); r.end(b); });
  });
  return new Promise((res) => srv.listen(0, '127.0.0.1', () => res(srv)));
}
(async () => {
  const browser = await chromium.launch();
  try {
    await smallQuestions(browser);
    await story(browser, 'PC 1280×800・絵巻', { width: 1280, height: 800 }, '2d');
    await story(browser, 'スマホ縦 390×844・絵巻', { width: 390, height: 844 }, '2d');
    await story(browser, 'タブレット横 1180×820・絵巻', { width: 1180, height: 820 }, '2d');
    await layout(browser, 'タブレット横 1180×820・絵巻・窓と人物', { width: 1180, height: 820 }, '2d');
    await layout(browser, 'タブレット横 1024×768・絵巻・窓と人物', { width: 1024, height: 768 }, '2d');
    for (const [w, h] of [[390, 844], [844, 390], [1180, 820], [1920, 999]]) for (const big of [false, true]) await games(browser, '遊びの窓 ' + w + '×' + h + (big ? '・文字を大きく' : ''), { width: w, height: h }, big);
    for (const [w, h] of [[390, 844], [844, 390], [1180, 820], [1920, 999]]) for (const big of [false, true]) await reading(browser, '問い・解説・原文・段の終わり ' + w + '×' + h + (big ? '・文字を大きく' : ''), { width: w, height: h }, big);
    for (const [w, h] of [[1180, 820], [390, 844], [844, 390]]) await keep(browser, { width: w, height: h });
    const srv = await serve(), url = 'http://127.0.0.1:' + srv.address().port + '/' + (process.argv[2] || 'index.html');
    try {
      for (const [w, h] of [[1180, 820], [1366, 768], [390, 844]]) await records(browser, { width: w, height: h }, url);
      await reach(browser, 'PC 1920×999・文字を大きく・押せること', { width: 1920, height: 999 }, url);
      await reach(browser, 'PC 2560×1440・文字を大きく・押せること', { width: 2560, height: 1440 }, url);
      await reach(browser, 'スマホ縦 390×844・文字を大きく・押せること', { width: 390, height: 844 }, url);
    } finally { srv.close(); }
    if (!process.env.SKIP_3D) {
      await story(browser, 'PC 1280×800・3D（無ければ絵巻に落ちる）', { width: 1280, height: 800 }, '3d');
      await story(browser, 'スマホ縦 390×844・3D（無ければ絵巻に落ちる）', { width: 390, height: 844 }, '3d');
      await layout(browser, 'タブレット横 1180×820・3D・窓と人物', { width: 1180, height: 820 }, '3d');
    }
    console.log('✔ browser-smoke OK');
  } finally { await browser.close(); }
})().catch((e) => { console.error('✖ ' + (e && e.stack || e)); process.exit(1); });
