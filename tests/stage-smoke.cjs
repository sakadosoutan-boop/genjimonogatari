// 3D 舞台（GENJI.Stage3D）だけを実ブラウザーで確かめる。実行: node tests/stage-smoke.cjs （数分かかる）
// tools/stage-preview.html を file:// で開き、次を見る。
//   - 高精細の人物のデータ（stage3d-hd-assets.js）が表紙のあとに裏で届き、人物が差し替わる（file:// でも）
//   - 9 つの舞台 × 光で描け、真っ白・真っ黒にならない。コンソールのエラーが 0
//   - 構図の決まり：顔が柱・簾・人に隠れない／臥す人と枕もとの人の顔がそろう／簾が下りる／組の人が殿舎に埋まらない／月が空にある
//   - 全人物 × stage-spec.js の全姿勢を高精細版で作れる。寄り（focus）で顔が文字の窓（下 4 割）より上に来る
//   - 画質 lite では簡素な人形のまま。遊び（wataru・kaimami）が最後まで進む
//   - 女性・子どもは新しい頭（lady / woman / ama / girl。stage3d-portraits.js）で、肌の画像・左右の瞬きと表情がそろう。データは 8MB 以下
//   - 一枚 HTML（dist/index.html）でも、埋め込んだデータから高精細の人物を作れる
// QUICK=1 で舞台と姿勢の組み合わせを減らす。
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const PREVIEW = 'file://' + path.join(root, 'tools/stage-preview.html');
const QUICK = !!process.env.QUICK;

async function open(browser, viewport, qs) {
  const p = await browser.newPage({ viewport, hasTouch: viewport.width < 600, isMobile: viewport.width < 600 });
  const errors = [];
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await p.goto(PREVIEW + '?' + qs);
  await p.waitForFunction(() => window.GENJI && window.GENJI.Stage3D && window.GENJI.Stage3D._state.scene);
  return { p, errors };
}
const hdReady = (p) => p.waitForFunction(() => window.GENJI.S3H && window.GENJI.S3H.loaded(), null, { timeout: 90000 });

async function stages(browser) {
  const { p, errors } = await open(browser, { width: 1280, height: 800 }, 'stage=kiritsubo&bare=1');
  await hdReady(p);
  await p.waitForTimeout(400);
  const swapped = await p.evaluate(() => { const S = window.GENJI.Stage3D._state; return S.order.every((k) => S.figs[k].every((f) => f.hd)); });
  assert.ok(swapped, '届いたあと、いまの舞台の人物が高精細版に差し替わる');
  const spec = await p.evaluate(() => ({ stages: Object.keys(window.GENJI.stageSpec.stages), lights: window.GENJI.stageSpec.lights }));
  const lights = QUICK ? ['day', 'night'] : spec.lights;
  for (const st of spec.stages) {
    for (const lt of (st === 'kokyu' || st === 'kitayama' ? ['day'] : lights)) {
      const r = await p.evaluate(([st, lt]) => {
        const P = window.__preview.PRESET[st] || [];
        window.GENJI.Stage3D.setScene({ stage: st, light: lt, season: 'spring', cast: P });
        const pr = window.GENJI.Stage3D._probe();
        const S = window.GENJI.Stage3D._state;
        return { pr, hd: S.order.every((k) => S.figs[k].every((f) => f.hd)), n: P.length };
      }, [st, lt]);
      assert.ok(r.pr.sd > 6, st + '/' + lt + ': 絵が単色でない（sd=' + r.pr.sd.toFixed(1) + '）');
      assert.ok(r.pr.mean > 12 && r.pr.mean < 250, st + '/' + lt + ': 明るさが極端でない（' + r.pr.mean.toFixed(0) + '）');
      assert.equal(r.pr.figs, r.n, st + ': 配役の数だけ人物がいる');
      assert.ok(r.hd, st + ': 人物は高精細版');
    }
  }
  assert.deepEqual(errors, [], '舞台めぐり: エラーなし');
  await p.close();
  console.log('✔ 9 つの舞台 × 光（高精細の人物）');
}

/* 監査で見つかった構図の不具合が戻らないか */
async function framing(browser, viewport, label) {
  const { p, errors } = await open(browser, viewport, 'stage=soubou&bare=1&q=low');
  await hdReady(p);
  const shot = (scene, steps) => p.evaluate(async ([scene, steps]) => {
    const St = window.GENJI.Stage3D, S = St._state;
    S.hold = true; St.setScene(scene);
    for (const [fn, ...a] of steps) { St[fn](...a); await null; await null; }
    St._settle();
    const r = St._frame(), pos = {}; S.order.forEach((k) => { pos[k] = S.figs[k].map((f) => { const q = f.root.position; return [q.x, q.y, q.z]; }); });
    return { occl: r.occl, el: S.cam.el, safe: r.safe, w: S.w, heads: Object.fromEntries(r.figs.map((f) => [f.id, f.hp])), pos,
      solids: S.set.solids, misu: (S.set.sudare || []).map((m) => m.userData.bottom), moon: S.scene.children.filter((o) => o.isSprite).length, dom: !!document.querySelector('.gj3-moon') };
  }, [scene, steps]);
  const inView = (r, id, why) => { const h = r.heads[id], s = r.safe; assert.ok(h && h[0] > s.x0 && h[0] < s.x1 && h[1] > s.y0 && h[1] < s.y1, label + ' ' + why + ': ' + id + ' の顔が見える範囲にある（' + h + '）'); };
  /* 若紫 第三段：駆けてきた少女が座る。寄っている間に姿勢が変わっても、顔が見える側から撮り直す */
  const nokiba = { stage: 'soubou', light: 'dusk', season: 'spring', cast: [{ id: 'amagimi', at: 'kami', pose: 'sit' }, { id: 'murasaki', at: 'kamiR', pose: 'stand' }, { id: 'shonagon', at: 'naka', pose: 'sit' }] };
  let r = await shot(nokiba, [['focus', 'murasaki'], ['pose', 'murasaki', 'sit']]);
  inView(r, 'murasaki', '少女の寄り'); assert.ok(r.occl < 0.35, label + ': 少女の顔が柱や簾に隠れない（' + r.occl + '）'); assert.ok(r.el < 0.7, label + ': 見下ろしの逃げ道に落ちない');
  /* 簾が下りる */
  assert.ok(r.misu.length && r.misu.every((b) => b > 0.8), label + ': はじめ簾は巻き上げてある');
  r = await shot(nokiba, [['focus', 'kaki'], ['fx', 'misu']]);
  assert.ok(r.misu.every((b) => b < 0.05), label + ': fx misu で簾が床まで下りる（' + r.misu + '）');
  /* 臥す人と枕もとの人 */
  for (const st of ['sato', 'seiryoden', 'iwaya']) {
    r = await shot({ stage: st, light: 'night', season: 'summer', cast: [{ id: 'koui', at: 'naka', pose: 'lie' }, { id: 'haha', at: 'naka', pose: 'sit' }] }, [['focus', 'haha']]);
    inView(r, 'koui', st + ' 臥す人'); inView(r, 'haha', st + ' 枕もと');
    assert.ok(r.occl < 0.35, label + ' ' + st + ': 枕もとの人が隠れない'); assert.ok(r.el < 0.95, label + ' ' + st + ': 真上から見ない');
    r = await shot({ stage: st, light: 'night', season: 'summer', cast: [{ id: 'koui', at: 'naka', pose: 'lie' }] }, [['focus', 'koui@yoko']]);
    inView(r, 'koui', st + ' 横顔'); assert.ok(r.occl < 0.5, label + ' ' + st + ': 臥す人の顔が柱に掛からない（' + r.occl + '）');
  }
  /* 臥す人の髪：枕の箱を突き抜けない／肩で切れた髪が残らず、頭の髪と床の髪が枕の上でつながる／起きると元の髪に戻る */
  await shot({ stage: 'sato', light: 'night', season: 'summer', cast: [{ id: 'koui', at: 'naka', pose: 'lie' }] }, [['focus', 'koui@yoko']]);
  const hair = await p.evaluate(() => {
    const T = window.THREE, S = window.GENJI.Stage3D._state, f = S.figs.koui[0];
    f.root.updateMatrixWorld(true);
    const inv = new T.Matrix4().copy(f.pivot.matrixWorld).invert();
    const pts = (m) => { const M = new T.Matrix4().multiplyMatrices(inv, m.matrixWorld), a = m.geometry.attributes.position, r = []; for (let i = 0; i < a.count; i++) r.push(new T.Vector3().fromBufferAttribute(a, i).applyMatrix4(M)); return r; };
    let pil = null; f.root.traverse((o) => { if (o.name === 'makura') pil = o; });
    const b = new T.Box3().setFromPoints(pts(pil)), tail = pts(f.longHair), head = pts(f.head.coif[0]);
    /* 角の丸みのぶんは見逃す（6mm より深く入っていれば突き抜け） */
    const deep = tail.filter((q) => q.x > b.min.x + 0.006 && q.x < b.max.x - 0.006 && q.y > 0 && q.y < b.max.y - 0.006 && q.z > b.min.z + 0.006 && q.z < b.max.z - 0.006).length;
    const up = f.head.coif[0].userData.up, r = { deep, tailFrom: Math.max(...tail.map((q) => q.z)), pil: [b.min.z, b.max.z], headTo: Math.min(...head.map((q) => q.z)), neck: Math.max(...head.map((q) => q.z)), jaw: f.headG.getWorldPosition(new T.Vector3()).applyMatrix4(inv).z };
    f.setPose('sit', true); r.back = f.head.coif[0].geometry === up;
    return r;
  });
  assert.equal(hair.deep, 0, label + ': 臥す人の長い髪が枕を突き抜けない');
  assert.ok(hair.tailFrom > hair.pil[0] && hair.headTo < hair.pil[0], label + ': 頭の髪と床の髪が枕の上で重なる（' + JSON.stringify(hair) + '）');
  assert.ok(hair.neck < hair.jaw - 0.03, label + ': 肩で切れた髪が残らない（' + JSON.stringify(hair) + '）');
  assert.ok(hair.back, label + ': 起きると元の髪に戻る');
  /* 臥していた人が起きると、枕もとの人は間をあけて座り直す */
  r = await shot({ stage: 'sato', light: 'night', season: 'spring', cast: [{ id: 'genji', at: 'naka', pose: 'lie' }, { id: 'koremitsu', at: 'naka', pose: 'sit' }] }, [['pose', 'genji', 'sit'], ['focus', 'genji', true]]);
  inView(r, 'genji', '起き直った人');
  const gap = Math.hypot(r.pos.genji[0][0] - r.pos.koremitsu[0][0], r.pos.genji[0][2] - r.pos.koremitsu[0][2]);
  assert.ok(gap > 1.1 && gap < 2, label + ': 起き直った人と枕もとの人の間（' + gap + '）');
  /* 話している臥す人へ寄っても、枕もとの人の首が切れない（二人の顔が入る） */
  r = await shot({ stage: 'seiryoden', light: 'night', season: 'summer', cast: [{ id: 'koui', at: 'naka', pose: 'lie' }, { id: 'mikado', at: 'naka', pose: 'utsumuku' }] }, [['focus', 'koui'], ['speak', 'koui']]);
  inView(r, 'koui', '別れの歌'); inView(r, 'mikado', '別れの歌');
  /* 敬意の相手が舞台にいないとき：広い画面では「ここにいない」の札、スマホ縦では札も凡例も出さない */
  const away = await p.evaluate(async () => {
    const St = window.GENJI.Stage3D; St.setScene({ stage: 'kiritsubo', light: 'day', cast: [{ id: 'koui', at: 'naka' }] });
    St.arrows([{ from: 'kataribe', to: 'mikado', kind: 'sonkei' }]); await null; St._settle(); St._probe();
    const n = document.querySelectorAll('.gj3-away').length; St.arrows(null); return { n, left: document.querySelectorAll('.gj3-away').length };
  });
  assert.equal(away.n, viewport.width < 600 ? 0 : 1, label + ': いない相手の札'); assert.equal(away.left, 0, label + ': 札は残らない');
  /* 後宮：三人組が殿舎に埋まらず、三人とも廊の上にいる */
  r = await shot({ stage: 'kokyu', light: 'day', season: 'summer', cast: [{ id: 'kata', at: 'michi2' }] }, [['focus', 'michi2']]);
  inView(r, 'kata', '後宮の三人組'); assert.equal(r.pos.kata.length, 3);
  r.pos.kata.forEach((q) => assert.ok(!r.solids.some((b) => q[0] > b[0] && q[0] < b[3] && q[2] > b[2] && q[2] < b[5]), label + ': 三人組が殿舎に埋まらない（' + q + '）'));
  /* 横幅の変更後も、指定した二人と撮り方を保つ。 */
  const pair = { stage: 'seiryoden', light: 'day', season: 'spring', cast: [{ id: 'mikado', at: 'kami', pose: 'sit' }, { id: 'wakamiya', at: 'naka', pose: 'sit' }] };
  await shot(pair, [['focus', 'mikado+wakamiya']]);
  await p.setViewportSize({ width: viewport.width + 24, height: viewport.height });
  const resized = await p.evaluate(() => {
    const St = window.GENJI.Stage3D, S = St._state;
    St.resize(); St._settle();
    const r = St._frame();
    return { req: S.focusReq[0], safe: r.safe, occl: r.occl, heads: Object.fromEntries(r.figs.map((f) => [f.id, f.hp])) };
  });
  assert.equal(resized.req, 'mikado+wakamiya', label + ': 画面の幅が変わっても二人の寄りを保つ');
  inView(resized, 'mikado', '帝と若宮'); inView(resized, 'wakamiya', '帝と若宮');
  assert.equal(resized.occl, 0, label + ': 二人の寄りで帝が柱に隠れない');
  const hill = { stage: 'kitayama', light: 'dawn', season: 'spring', cast: [{ id: 'genji', at: 'sakamichi', pose: 'stand' }] };
  await shot(hill, [['focus', 'takami']]);
  const lookout = await p.evaluate(() => {
    const S = window.GENJI.Stage3D._state;
    return [S.cam.t.x, S.set.slots.takami[0]];
  });
  assert.ok(lookout[0] < 0 && lookout[1] > 0, label + ': 若紫 終段は無人の高みから僧坊へ向ける');
  /* 月は画面に貼らず、空にある */
  r = await shot({ stage: 'sato', light: 'moon', season: 'autumn', cast: [] }, [['focus', 'tsuki']]);
  assert.ok(r.moon >= 1 && !r.dom, label + ': 月が空にある');
  assert.deepEqual(errors, [], label + ' 構図: エラーなし');
  await p.close();
  console.log('✔ ' + label + '：構図の決まり');
}

async function figures(browser, viewport, label) {
  const { p, errors } = await open(browser, viewport, 'stage=kiritsubo&bare=1&cast=koui:kami');
  await hdReady(p);
  const ids = await p.evaluate(() => Object.keys(window.GENJI.chars).filter((k) => window.GENJI.chars[k].look));
  const poses = await p.evaluate(() => window.GENJI.stageSpec.poses);
  const profiles = new Map();
  for (const id of ids) {
    const r = await p.evaluate(([id, poses, quick]) => {
      const St = window.GENJI.Stage3D, S = St._state;
      St.setScene({ stage: 'kiritsubo', light: 'day', cast: [{ id: id, at: 'naka' }, { id: id === 'koui' ? 'mikado' : 'koui', at: 'kamiR' }] });
      const f = S.figs[id][0], out = { hd: !!f.hd, poses: [] };
      (quick ? poses.slice(0, 4) : poses).forEach((ps) => { St.pose(id, ps); for (let i = 0; i < 4; i++) f.update(0.1, i * 0.1); out.poses.push(f.pose); });
      St.pose(id, 'sit'); St.focus(id); St.speak(id);
      for (let i = 0; i < 90; i++) { S.figs[id].forEach((g) => g.update(0.05, i * 0.05)); }
      const pr = St._probe();
      /* 寄ったときの顔の位置：画面の上 6 割の中、左右も画面の内側 */
      const v = new THREE.Vector3(); f.headWorld(v); v.project(S.camera);
      const x = (v.x + 1) / 2 * S.w, y = (1 - v.y) / 2 * S.h;
      // 衣装・髪・色を除き、同じ解像度の素顔で幅と前方への張り出しを比較する。
      // 同じメッシュへの退行を検出するための数値検査。似顔の判定は別途画像で行う。
      out.sections = S.figs[id].map(actor => {
        const pos = actor.heads.low.skin.geometry.attributes.position;
        const bands = Array.from({length: 12}, () => [0,0]);
        for (let j=0; j<pos.count; j++) {
          const b = bands[Math.floor(pos.getY(j)*100)+7];
          if (!b || pos.getZ(j)<.015) continue;
          b[0] = Math.max(b[0], Math.round(Math.abs(pos.getX(j))*1000));
          b[1] = Math.max(b[1], Math.round(pos.getZ(j)*1000));
        }
        return bands.flat();
      });
      return Object.assign(out, { x, y, w: S.w, h: S.h, panel: S.panel, sd: pr.sd, jaw: f.head && f.head.jaw ? 1 : 0 });
    }, [id, poses, QUICK]);
    assert.ok(r.hd, label + ' ' + id + ': 高精細版');
    r.sections.forEach((bands,i) => {
      const key = bands.join(','), actor = id+'['+i+']';
      assert.ok(bands.every(Number.isFinite) && bands.some(n=>n>0), actor+' の顔の断面を取得');
      assert.ok(!profiles.has(key), actor+' と '+profiles.get(key)+' が全断面で同形');
      profiles.set(key,actor);
    });
    assert.equal(r.poses.length, QUICK ? 4 : poses.length, label + ' ' + id + ': 姿勢');
    assert.ok(r.y > 0 && r.y < r.h * (1 - r.panel), label + ' ' + id + ': 寄りの顔は文字の窓より上（y=' + Math.round(r.y) + '）');
    assert.ok(r.x > 0 && r.x < r.w, label + ' ' + id + ': 寄りの顔は画面の内側');
    assert.ok(r.sd > 6, label + ' ' + id + ': 寄りの絵が単色でない');
  }
  const visible = await p.evaluate(() => {
    const st = window.GENJI.Stage3D, s = st._state;
    st.setScene({stage:'seiryoden',light:'day',season:'spring',cast:[
      {id:'mikado',at:'kami',pose:'sit'}, {id:'fujitsubo',at:'misu',pose:'fan'},
      {id:'wakamiya',at:'naka',pose:'sit',age:'warawa'}
    ]});
    return ['fan','sit'].every(pose => {
      st.pose('fujitsubo', pose, true);
      st.focus('fujitsubo', true);
      const g = s.goal;
      const cameraX = g.t.x + g.dist*Math.sin(g.az)*Math.cos(g.el);
      return cameraX < s.set.x0 - .05 && g.t.x < s.set.x0;
    });
  });
  await require('./portrait-scenes.cjs')(p);
  assert.ok(visible, label + ': 藤壺と寄りのカメラが共に御簾の内側');
  assert.deepEqual(errors, [], label + ': エラーなし');
  await p.close();
  console.log('✔ ' + label + '：全人物 × 全姿勢・寄り（' + ids.length + ' 人）');
}

async function heian(browser) {
  const fs = require('node:fs');
  const mb = fs.statSync(path.join(root, 'src/js/stage3d-hd-assets.js')).size / 1048576;
  assert.ok(mb < 8, '裏読み込みのデータは 8MB 以下（' + mb.toFixed(2) + ' MB）');
  const { p, errors } = await open(browser, { width: 1280, height: 800 }, 'stage=kiritsubo&bare=1&cast=koui:kami');
  await hdReady(p);
  const WANT = { genji: 'young', sozu: 'elder', koui: 'lady', fujitsubo: 'lady', kokiden: 'woman', nyobo: 'woman', haha: 'matron', shonagon: 'matron', myobu: 'woman', amagimi: 'ama', murasaki: 'girl', inuki: 'girl', wakamiya: 'girl', ichinomiya: 'girl' };
  for (const id of Object.keys(WANT)) {
    await p.evaluate((id) => { const St = window.GENJI.Stage3D; St.setScene({ stage: 'kiritsubo', light: 'day', cast: [{ id: id, at: 'naka' }] }); St.focus(id); }, id);
    await p.waitForFunction((id) => { const f = window.GENJI.Stage3D._state.figs[id][0]; let ok = true; f.root.traverse((o) => { const im = o.isMesh && o.material && o.material.map && o.material.map.image; if (im && im.tagName === 'IMG' && !im.complete) ok = false; }); return ok; }, id, { timeout: 20000 });
    const r = await p.evaluate((id) => {
      const S = window.GENJI.Stage3D._state, f = S.figs[id][0];
      for (let i = 0; i < 40; i++) f.update(0.05, i * 0.05);
      const h = f.head, skin = h.skin;
      // 首が別の筒に戻っていないか、顔の頂点から襟の下まで三角形の辺をたどる。
      const pos = skin.geometry.attributes.position, indices = skin.geometry.index.array;
      if (!pos.array.every(Number.isFinite)) throw new Error(id + 'の頭部に無効な座標');
      const parent = Int32Array.from({length: pos.count}, (_, i) => i);
      function root(i) {
        while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
        return i;
      }
      for (let i=0; i<indices.length; i+=3) {
        parent[root(indices[i])] = root(indices[i+1]);
        parent[root(indices[i+2])] = root(indices[i+1]);
      }
      skin.geometry.computeBoundingBox();
      const box = skin.geometry.boundingBox;
      if (id === 'genji') {
        // 人体メッシュでは口内などに独立した面がある。鼻先・頭頂・首の下端が同じ面でつながるか確認。
        let nose = 0, crown = 0, neck = 0;
        for (let i=1; i<pos.count; i++) {
          if (pos.getZ(i) > pos.getZ(nose)) nose = i;
          if (pos.getY(i) > pos.getY(crown)) crown = i;
          if (pos.getY(i) < pos.getY(neck)) neck = i;
        }
        const connected = root(nose) === root(crown) && root(nose) === root(neck) && box.min.y < -.1;
        f.blinkT=2; f.blink=.57; f.update(.01,2);
        const closed = h.lids.map(l => l.rotation.x);
        f.update(.1,2.1);
        const blink = closed.length === 2 && closed.every((x,i) => x > .6 && h.lids[i].rotation.x < 0);
        // 耳の高さでの頭の中心が襟の中心から前後に大きく外れないこと。
        const posture = ['sit','stand'].every(pose => {
          f.setPose(pose, true);
          f.update(.01, 2.2);
          const head = f.headWorld(new THREE.Vector3());
          const collar = f.upper.localToWorld(new THREE.Vector3(0, f.dim.H + .011, .002));
          return Math.abs(f.pivot.worldToLocal(head).z - f.pivot.worldToLocal(collar).z) < .014;
        });
        // 後ろの裾が後頭部から大きく浮かず、頂が閉じていること。
        const cap = f.headWrap.getObjectByName('eboshi').geometry.attributes.position;
        let back = Infinity, tip = 0;
        for (let i=0; i<cap.count; i++) {
          if (cap.getY(i) < .060) back = Math.min(back, cap.getZ(i));
          if (cap.getY(i) > .2399) tip = Math.max(tip, Math.abs(cap.getX(i)));
        }
        return { connected, blink, posture, back, tip, role: f.headLook.role, anatomy: !!(h.anchors && h.jaw && skin.geometry.attributes.color), sd: window.GENJI.Stage3D._probe().sd };
      }
      if (['lady','woman','matron','ama'].includes(f.headLook.role)) {
        // 成人女性は両解像度で虞美人の頂点・三角形を使い、配役別の目鼻を同じ座標に投影する。
        for (const q of ['low','high']) {
          f._setHead(q);
          const geo = f.head.skin.geometry, raw = window.GJ3_HD_ASSETS.heads.female.lod[q].skin;
          const {position,uv,normal} = geo.attributes;
          if (position.count !== raw.v || geo.index.count !== raw.t*3 || !normal.array.every(Number.isFinite))
            throw new Error(id+' '+q+' 人体メッシュの形状が不正');
          // 顔と首は閉じた面。各辺を共有する三角形が過不足なく2枚あること。
          const edges = new Map(), index = geo.index.array;
          for (let i=0; i<index.length; i++) {
            const a=index[i], b=index[i%3===2 ? i-2 : i+1];
            const key=Math.min(a,b)*position.count+Math.max(a,b);
            edges.set(key, (edges.get(key)||0)+1);
          }
          for (const count of edges.values()) {
            if (count!==2) throw new Error(id+' '+q+' 頭部の辺に隙間または重複がある');
          }
          let samples = 0;
          for (let i=0;i<position.count;i++) {
            if (position.getZ(i) < .052 || Math.abs(position.getY(i)) > .048) continue;
            if (Math.abs(uv.getX(i)*180-90-position.getX(i)*1000) > .01 ||
                Math.abs(uv.getY(i)*220-90-position.getY(i)*1000) > .01)
              throw new Error(id+' '+q+' 顔の表情と頂点の位置がずれている');
            samples++;
          }
          if (samples < 100) throw new Error(id+' '+q+' 顔の前面を検出できない');
        }
        f._setHead(h === f.heads.high ? 'high' : 'low');
      }
      const atlas = h.eyeAtlas.image;
      const connected = box.min.y < -.1 && box.max.y > .1 && parent.every((_,i) => root(i) === root(0));
      // 左右別に、開眼時と閉眼時の不透明な画素数を比較する。
      const ctx = atlas.getContext('2d'), w = atlas.width / 2, ht = atlas.height / 8;
      function coverage(side, frame) {
        const pixels = ctx.getImageData(side*w, frame*ht, w, ht).data;
        let count = 0;
        for (let i=3; i<pixels.length; i+=4) if (pixels[i] > 160) count++;
        return count;
      }
      const eyes = [0,1].map(side => [coverage(side,0), coverage(side,7)]);
      f.blinkT=2; f.blink=.57; f.update(.01,2);
      const closed = h.blink.value; f.update(.1,2.1);
      const opened = h.blink.value;
      const St = window.GENJI.Stage3D, mo = skin.geometry.morphAttributes.position; St.pose(id, 'weep'); for (let i = 0; i < 40; i++) f.update(0.05, i * 0.05); const weep = skin.morphTargetInfluences ? skin.morphTargetInfluences[0] : 0; St.pose(id, 'sit'); for (let i = 0; i < 40; i++) f.update(0.05, i * 0.05);
      return { connected, morph: !!(mo && mo.length === 1), weep, role: f.headLook.role, uv: !!skin.geometry.attributes.uv, map: !!(skin.material.map && skin.material.map.image && skin.material.map.image.width >= 512), eyes, closed, opened, sd: window.GENJI.Stage3D._probe().sd };
    }, id);
    assert.equal(r.role, WANT[id], id + ': 頭は ' + WANT[id]);
    assert.ok(r.connected, id + ': 頭から首まで連続した曲面');
    if (id === 'genji') {
      assert.ok(r.back > -.07 && r.back < -.05 && r.tip < .001, '源氏の烏帽子の裾と頂');
      assert.ok(r.posture, '源氏の座位・立位で頭が襟の上にある');
      assert.ok(r.anatomy && r.blink && r.sd > 6, '源氏の人体メッシュ・左右の瞬き・描画');
      continue;
    }
    assert.ok(r.uv && r.map, id + ': 肌の画像（UV つき）');
    assert.ok(r.morph && r.weep > 0.5, id + ': 表情（微笑み）を泣く姿勢でゆるめる（' + r.weep + '）');
    for (const [open, shut] of r.eyes) assert.ok(shut > 0 && open > shut*2, id + ': 左右の瞼が閉じる');
    assert.ok(r.closed > .95 && r.opened < .05, id + ': 瞬きから開眼へ戻る');
    assert.ok(r.sd > 6, id + ': 絵が単色でない');
  }
  assert.deepEqual(errors, [], '新しい頭: エラーなし');
  await p.close();
  console.log('✔ 頭と首の接続・表情（' + Object.keys(WANT).length + ' 人。データ ' + mb.toFixed(2) + ' MB）');
}

async function lite(browser) {
  const { p, errors } = await open(browser, { width: 1280, height: 800 }, 'stage=soubou&bare=1&q=lite');
  await p.waitForTimeout(2500);
  const r = await p.evaluate(() => { const S = window.GENJI.Stage3D._state; return { q: S.q, hd: S.order.some((k) => S.figs[k].some((f) => f.hd)), sd: window.GENJI.Stage3D._probe().sd }; });
  assert.equal(r.q, 'lite'); assert.equal(r.hd, false, '画質 lite は簡素な人形'); assert.ok(r.sd > 6);
  assert.deepEqual(errors, []);
  await p.close();
  console.log('✔ 画質 lite（簡素な人形）');
}

async function activities(browser, viewport, label) {
  const { p, errors } = await open(browser, viewport, 'stage=soubou&light=dusk&bare=1&q=low&auto=150');
  await hdReady(p);
  for (const act of ['kaimami', 'wataru']) {
    await p.evaluate((a) => { window.__done = null; document.getElementById(a === 'kaimami' ? 'act2' : 'act1').click(); }, act);
    const t0 = Date.now();
    while (!(await p.evaluate(() => window.__done))) {
      if (Date.now() - t0 > 600000) throw new Error(label + ' ' + act + ' が終わらない');
      await p.evaluate(() => { const b = [...document.querySelectorAll('[data-a3="auto"]')].find((e) => e.offsetParent && !e.classList.contains('gj3-on')); if (b) b.click(); });
      await p.waitForTimeout(500);
    }
    const r = await p.evaluate(() => window.__done);
    assert.ok(r.ok, label + ' ' + act + ': 完走');
    if (act === 'kaimami') assert.ok(r.found >= 1, label + ': 垣間見で人を見つけた');
  }
  assert.deepEqual(errors, [], label + ' 遊び: エラーなし');
  await p.close();
  console.log('✔ ' + label + '：遊び（kaimami・wataru）');
}

async function dist(browser) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('file://' + path.join(root, 'dist/index.html'));
  await p.waitForFunction(() => window.GENJI && window.GENJI.S3H);
  const ok = await p.evaluate(() => window.GENJI.S3H.ready());
  assert.ok(ok, 'dist: 埋め込んだデータから読み込める');
  const hd = await p.evaluate(() => { const f = window.GENJI.S3F.make('fujitsubo', { pose: 'sit' }); const r = !!f.hd; f.dispose(); return r; });
  assert.ok(hd, 'dist: 高精細の人物を作れる');
  /* 顔の画像を読み終える前に描いても黒くならない（作った直後＝同じ処理の中で画像があるか） */
  const blank = await p.evaluate(() => { const f = window.GENJI.S3F.make('haha', { pose: 'sit' }), out = []; let n = 0;
    f.root.traverse((o) => [].concat(o.material || []).forEach((m) => { if (m.map) { n++; if (!m.map.image) out.push(o.name || o.type); } })); f.dispose(); return { n, out }; });
  assert.ok(blank.n > 0, 'dist: 顔の画像を使っている'); assert.deepEqual(blank.out, [], 'dist: 読み終える前の画像が空（黒い顔になる）');
  assert.deepEqual(errors, [], 'dist: エラーなし');
  await p.close();
  console.log('✔ 一枚 HTML（dist）でも高精細の人物');
}

/* 話し手の強調で衣の色を変えない（黒い袍の一人だけが灰色にならない）。夜の僧坊の遣水と篝火、僧都の顔の明るさ */
async function lights(browser) {
  const { p, errors } = await open(browser, { width: 1180, height: 820 }, 'stage=soubou&bare=1&q=low');
  await hdReady(p);
  const look = (scene, id, talk, down) => p.evaluate(([scene, id, talk, down]) => {
    const St = window.GENJI.Stage3D, S = St._state, T = window.THREE;
    S.hold = true; St.setScene(scene); St.focus(id); St._settle();
    const f = S.figs[id][0]; f.speak(!!talk); for (let i = 0; i < 60; i++) f.update(0.05, 1);
    S.fill.intensity = S.fillK * 0.8; S.renderer.render(S.scene, S.camera);
    const c = document.createElement('canvas'); c.width = S.cv.width; c.height = S.cv.height; const g = c.getContext('2d'); g.drawImage(S.cv, 0, 0);
    const v = f.headWorld(new T.Vector3()); v.y -= down * f.root.scale.x; v.project(S.camera);
    const x = Math.round((v.x + 1) / 2 * c.width), y = Math.round((1 - v.y) / 2 * c.height), d = g.getImageData(x - 8, y - 8, 16, 16).data, m = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += d[i + k] / 256;
    return { m, lum: (m[0] + m[1] + m[2]) / 3, lamps: S.set.lamps.length, lit: S.set.lamps.filter((l) => l.light).length };
  }, [scene, id, talk, down]);
  const court = { stage: 'seiryoden', light: 'day', season: 'spring', cast: [{ id: 'kandachime', at: 'naka', pose: 'sit' }] };
  const a = await look(court, 'kandachime', false, 0.45), b = await look(court, 'kandachime', true, 0.45);
  assert.ok(a.lum < 60, '袍は黒い（' + a.m + '）'); assert.ok(b.lum - a.lum < 8, '話し手になっても袍の黒さは変わらない（' + a.lum.toFixed(1) + ' → ' + b.lum.toFixed(1) + '）');
  const bou = (light) => ({ stage: 'soubou', light, season: 'spring', cast: [{ id: 'sozu', at: 'kami', pose: 'sit' }, { id: 'genji', at: 'naka', pose: 'sit' }] });
  const n = await look(bou('night'), 'sozu', false, 0), d = await look(bou('dusk'), 'sozu', false, 0);
  assert.equal(n.lamps - d.lamps, 2, '夜の僧坊の庭に篝火がともる'); assert.equal(n.lit, 2, '灯台と篝火が、まわりを照らす');
  assert.ok(n.lum > 175 && n.lum < 230, '夜の僧都の顔が暗くつぶれない（' + n.lum.toFixed(0) + '）');
  assert.deepEqual(errors, [], '灯と強調: エラーなし');
  await p.close();
  console.log('✔ 話し手の衣の色・夜の僧坊の篝火（顔の明るさ ' + n.lum.toFixed(0) + '）');
}

(async () => {
  const browser = await chromium.launch();
  try {
    await stages(browser);
    await framing(browser, { width: 1180, height: 820 }, 'PC 1180×820');
    await framing(browser, { width: 390, height: 844 }, 'スマホ縦 390×844');
    await lights(browser);
    await heian(browser);
    const wide = await open(browser, {width:1920,height:999}, 'stage=seiryoden&bare=1&q=low');
    await hdReady(wide.p);
    await require('./portrait-scenes.cjs')(wide.p);
    assert.deepEqual(wide.errors, []);
    await wide.p.close();
    console.log('✔ 1920×999：場面切り替えと顔の遮蔽');
    await figures(browser, { width: 1280, height: 800 }, 'PC 1280×800');
    await figures(browser, { width: 390, height: 844 }, 'スマホ縦 390×844');
    await lite(browser);
    if (!process.env.SKIP_ACT) await activities(browser, { width: 1280, height: 800 }, 'PC 1280×800');
    await dist(browser);
    console.log('✔ stage-smoke OK');
  } finally { await browser.close(); }
})().catch((e) => { console.error('✖ ' + (e && e.stack || e)); process.exit(1); });
