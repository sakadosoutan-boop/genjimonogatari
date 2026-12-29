// 3D の起動まわりだけを実ブラウザーで手早く確かめる（1〜2 分）。実行: node tests/tech-smoke.cjs
//   - 表紙の絵を先に、人物データをあとに読む。絵巻・軽量・WebGL の無い端末では人物データを読まない
//   - 表紙と原文帳で覆われている間は描画が止まり、閉じると戻る
//   - 遊びの途中で画質・見え方を替えても操作のボタンが残る。WebGL が失われたら絵巻で続けられる
//   - 並べ替えの札が縦に潰れない
//   - 人物データが届かなかったら、次の場面で取り直して差し替える。音楽は鳴り、隠れたら止まり、戻ったら続く
//   - 公開用に版の印を付けたひとそろい（tools/stamp.mjs）が、印つきの URL だけで動く
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp' };
const net = { down: null };   // 当てはまる URL は 503 を返す（混んだ回線）
const serve = (dir, seen) => new Promise((ok) => {
  const s = http.createServer((q, a) => {
    const f = path.join(dir, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (!f.startsWith(dir) || !fs.existsSync(f)) { a.writeHead(404); return a.end(); }
    seen.push(q.url);
    if (net.down && net.down.test(q.url)) { a.writeHead(503); return a.end(); }
    const send = () => { a.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); a.end(fs.readFileSync(f)); };
    if (/cover\.webp/.test(q.url)) setTimeout(send, 600); else send();   // 絵が遅れて届く回線
  }).listen(0, '127.0.0.1', () => ok(s));
});
const NOGL = () => { const o = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : o.call(this, t, ...a); }; };

(async () => {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'genji-site-')), browser = await chromium.launch();
  const open = async (dir, set, pre) => {
    const seen = [], server = await serve(dir, seen), p = await browser.newPage({ viewport: { width: 1000, height: 640 } }), errors = [];
    p.setDefaultTimeout(60000);
    p.on('pageerror', (e) => errors.push(e.message));
    await p.addInitScript((s) => { if (!localStorage.getItem('genji:v1')) localStorage.setItem('genji:v1', s); }, JSON.stringify({ v: 1, settings: Object.assign({ view: '3d', instant: true, quality: 'std', classroom: true }, set), ch: {} }));
    if (pre) await p.addInitScript(pre);
    await p.goto('http://127.0.0.1:' + server.address().port + '/');
    await p.waitForSelector('.gj-cover.on', { state: 'attached' });
    return { p, seen, errors, hd: () => seen.filter((u) => /hd-assets/.test(u)), close: async () => { assert.deepEqual(errors, []); await p.close(); server.close(); } };
  };
  const press = (p, act, v) => p.evaluate(([act, v]) => { const b = document.createElement('button'); b.setAttribute('data-gj', act); if (v) b.setAttribute('data-v', v); document.querySelector('.gj-screen').parentNode.appendChild(b); b.click(); b.remove(); }, [act, v]);
  /** その遊びのある段を開き、遊びの節へ進む（段をまたいで飛ぶと、段の終わりのまとめが出る）。 */
  const toGame = async (p, ch, g) => {
    const key = await p.evaluate(([ch, g]) => {
      const E = window.GENJI.Engine, ix = E._index(ch), key = ix.keys.find((k) => ix.map[k].n.t === 'game' && ix.map[k].n.g === g);
      E.start(ch, ix.map[key].act.id); return key;
    }, [ch, g]);
    await p.waitForTimeout(900);
    await p.evaluate((key) => { window.GENJI.UI.card(null); window.GENJI.Engine._go(key); }, key);
    assert.equal(await p.evaluate(() => window.GENJI.Engine._state().node), key, g + ' の節に着く');
  };
  /** 遊びの前置きを送り、操作のボタンが出るまで待つ。 */
  const controls = async (p, sel) => {
    for (let i = 0; i < 80; i++) {
      if (await p.evaluate((s) => [...document.querySelectorAll(s)].some((e) => e.offsetParent), sel)) return true;
      await p.evaluate(() => { if (window.GENJI.Engine._mode() === 'actsay') window.GENJI.Engine.advance(); }); await p.waitForTimeout(150);
    }
    return false;
  };
  try {
    for (const [name, set, pre] of [['絵巻', { view: '2d' }], ['軽量', { quality: 'lite' }], ['WebGL なし', {}, NOGL]]) {
      const t = await open(root, set, pre); await t.p.waitForTimeout(1200);
      assert.deepEqual(t.hd(), [], name + '：人物データを読まない');
      if (name === 'WebGL なし') assert.match(await t.p.evaluate(() => window.GENJI.Engine.stageName()), /絵巻/);
      await t.close();
    }
    console.log('✔ 使わない端末では人物データを読まない');

    net.down = /hd-assets/;
    const r = await open(root, {}); await r.p.waitForFunction(() => window.GENJI.S3H.failed);
    net.down = null;
    await r.p.evaluate(() => window.GENJI.Engine.start('kiritsubo', 'k1'));
    await r.p.waitForFunction(() => { const f = Object.values(window.GENJI.Stage3D._state.figs).flat(); return f.length && f.every((x) => x.hd); });
    assert.equal(r.hd().length, 2, '取り直しは一度');
    console.log('✔ 人物データが届かなくても、次の場面で取り直して差し替える');
    const sound = () => r.p.evaluate(() => window.GJ_BGM.playing()), hide = (h) => r.p.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, h);
    await press(r.p, 'bgm'); await r.p.waitForFunction(() => window.GJ_BGM.playing());
    const loud = await r.p.evaluate(async () => {   // 音の出口に、本当に音が来ているか
      const n = window.GENJI.UI.audio().createAnalyser(), d = new Float32Array(2048); window.GENJI.UI.audioOut().connect(n); let m = 0;
      for (let i = 0; i < 40 && m < 0.005; i++) { await new Promise((ok) => setTimeout(ok, 100)); n.getFloatTimeDomainData(d); m = Math.max(m, ...d.map(Math.abs)); }
      return m;
    });
    assert.ok(loud >= 0.005, '音が出ている ' + loud);
    await hide(true); assert.equal(await sound(), false, '隠れたら止まる'); await hide(false); await r.p.waitForFunction(() => window.GJ_BGM.playing());
    await r.close();
    console.log('✔ 音楽が鳴り、隠れたら止まり、戻ったら続く');

    // 公開するひとそろいで、残りをまとめて見る
    fs.cpSync(path.join(root, 'index.html'), path.join(site, 'index.html')); fs.cpSync(path.join(root, 'src'), path.join(site, 'src'), { recursive: true });
    execFileSync('node', [path.join(root, 'tools/stamp.mjs'), site]);
    const t = await open(site, {}), p = t.p;
    await p.waitForFunction(() => window.GENJI.S3H.loaded());
    const order = t.seen.map((u) => u.split('/').pop());
    assert.ok(order.findIndex((u) => /^cover/.test(u)) < order.findIndex((u) => /^stage3d-hd-assets/.test(u)), '表紙の絵が先');
    t.seen.filter((u) => /\.(js|css)/.test(u)).forEach((u) => assert.match(u, /\?v=[0-9a-f]{10}$/, u + ' に版の印'));
    console.log('✔ 表紙の絵が先、JS・CSS・人物データに版の印');

    const drawn = async (ms) => { const n = () => p.evaluate(() => window.GENJI.Stage3D._state.renderer.info.render.frame); const a = await n(); await p.waitForTimeout(ms); return (await n()) - a; };
    await p.evaluate(() => window.GENJI.Engine.start('kiritsubo', 'k1')); await p.waitForTimeout(1500);
    assert.ok(await drawn(1500) > 0, '読んでいる間は描く');
    await press(p, 'book'); await p.waitForTimeout(1500);
    assert.equal(await drawn(1000), 0, '原文帳で覆われている間は描かない');
    await press(p, 'closemodal'); assert.ok(await drawn(2000) > 0, '閉じたら描く');
    await press(p, 'title'); await p.waitForTimeout(500);
    assert.equal(await drawn(1000), 0, '表紙に戻ったら描かない');
    console.log('✔ 覆われている間は描画を休む');

    await toGame(p, 'kiritsubo', 'narabe');
    const items = await p.$$eval('.gj-nb-item', (l) => l.map((e) => { const r = e.getBoundingClientRect(), c = [...e.children].map((x) => x.getBoundingClientRect().width); return { w: r.width, h: r.height, widest: Math.max(...c) / r.width }; }));
    assert.ok(items.length > 1 && items.every((r) => r.w > r.h && r.h < 160), '並べ替えの札は横長：' + JSON.stringify(items));

    await toGame(p, 'kiritsubo', 'wataru');
    assert.ok(await controls(p, '[data-a3="auto"]'), '歩くボタン');
    await press(p, 'quality', 'lite');
    assert.equal(await p.evaluate(() => window.GENJI.Engine.stageName()), '3D');
    assert.ok(await controls(p, '[data-a3="auto"]'), '画質を替えたあとも歩ける');
    await press(p, 'view', '2d');
    assert.ok(await controls(p, '[data-s2="step"]'), '絵巻に替えても歩ける');
    await press(p, 'view', '3d');
    assert.ok(await controls(p, '[data-a3="auto"]'), '3D に戻しても歩ける');
    await p.evaluate(() => window.GENJI.Stage3D._state.renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
    await p.waitForFunction(() => /絵巻/.test(window.GENJI.Engine.stageName()), null, { timeout: 15000 });
    assert.ok(await controls(p, '[data-s2="step"]'), 'WebGL が失われても、絵巻で歩ける');
    console.log('✔ 遊びの途中の切り替えと、WebGL の喪失');
    await t.close();
    console.log('✔ tech-smoke OK');
  } finally { await browser.close(); fs.rmSync(site, { recursive: true, force: true }); }
})().catch((e) => { console.error('✖ ' + (e && e.stack || e)); process.exit(1); });
