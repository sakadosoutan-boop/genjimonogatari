// 公開の直前に、公開するひとそろい（版の印つき）を実ブラウザーで通しで確かめる（30 秒〜1 分半ほど）。pages.yml はこれに合格しないと公開しない。
//   表紙（音楽が鳴る）→ 段を開く → 文 → 問いに答える → 遊び（3D の渡殿・並べ替え）→ 結末。
//   どの段階でも、3D のまま（絵巻に落ちていない）・舞台に絵が出ている・文字の窓が見えて文がある・例外が 0。
// 実行: node tests/publish-smoke.cjs [公開するフォルダ]（省くと、いまの index.html と src から作る）
// 押すのは画面のボタン。GENJI.Engine には状態を聞き、段の途中の節へ飛ぶところだけ _go を使う。
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp' };
const LIMIT = 240000;

(async () => {
  let site = process.argv[2] && path.resolve(process.argv[2]), temp = null;
  if (!site) {
    site = temp = fs.mkdtempSync(path.join(os.tmpdir(), 'genji-pub-'));
    for (const f of ['index.html', 'src']) fs.cpSync(path.join(root, f), path.join(site, f), { recursive: true });
    execFileSync('node', [path.join(root, 'tools/stamp.mjs'), site]);
  }
  const lost = [];
  const server = await new Promise((ok) => { const s = http.createServer((q, a) => {
    const u = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'), f = path.join(site, u);
    if (!f.startsWith(site) || !fs.existsSync(f)) { if (!/favicon/.test(u)) lost.push(u); a.writeHead(404); return a.end(); }
    a.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); a.end(fs.readFileSync(f));
  }).listen(0, '127.0.0.1', () => ok(s)); });
  const browser = await chromium.launch(), t0 = Date.now(), errors = [];
  const guard = setTimeout(() => { console.error('✖ 時間切れ（' + LIMIT / 1000 + ' 秒）'); process.exit(1); }, LIMIT);
  const step = (s) => console.log('✔ ' + s + '（' + ((Date.now() - t0) / 1000).toFixed(0) + ' 秒）');
  try {
    // GPU の無い機械で速く描けるよう、画面は小さく。人物データも読む画質（標準）で見る
    const p = await browser.newPage({ viewport: { width: 760, height: 480 }, reducedMotion: 'reduce' });
    p.setDefaultTimeout(45000);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' || /\[GENJI\]|\[S3H\]/.test(m.text())) errors.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('genji:v1', JSON.stringify({ v: 1, settings: { view: '3d', quality: 'std', instant: true, classroom: true }, ch: {} })));
    const ask = (f, a) => p.evaluate(f, a);
    const mode = () => ask(() => window.GENJI.Engine._mode());
    const until = (f, a) => p.waitForFunction(f, a, { polling: 100 });
    const press = async (sel) => { const l = p.locator(sel).locator('visible=true').first(); await l.click(); };
    /** 3D のまま、舞台に絵が出ているか（一枚の色ではないか）。 */
    const stage = async (at) => {
      assert.equal(await ask(() => window.GENJI.Engine.stageName()), '3D', at + '：3D のまま');
      const colors = await ask(() => {
        const s = window.GENJI.Stage3D._state, c = document.createElement('canvas'), g = c.getContext('2d'), n = {};
        c.width = 48; c.height = 32; s.renderer.render(s.scene, s.camera); g.drawImage(s.renderer.domElement, 0, 0, 48, 32);
        const d = g.getImageData(0, 0, 48, 32).data; for (let i = 0; i < d.length; i += 4) n[(d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4)] = 1;
        return Object.keys(n).length;
      });
      assert.ok(colors >= 12, at + '：舞台に絵が出ている（色の数 ' + colors + '）');
      assert.deepEqual(errors, [], at + '：例外 0');
    };
    /** 文字の窓（または sel）が、画面の中に見えていて、文があるか。いちばん手前にあることも見る。 */
    const seen = async (at, sel) => {
      const r = await ask((sel) => {
        const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length); if (!e) return '出ていない';
        const b = e.getBoundingClientRect(), s = getComputedStyle(e), x = b.left + b.width / 2, y = Math.min(innerHeight - 2, b.top + Math.min(b.height / 2, 60));
        if (s.visibility === 'hidden' || +s.opacity < 0.5) return '透けて見えない';
        if (b.width < 100 || b.height < 30 || y < 0 || b.top > innerHeight - 20 || x < 0 || x > innerWidth) return '画面の外か小さすぎる ' + JSON.stringify(b);
        const hit = document.elementFromPoint(x, y); if (!hit || !e.contains(hit)) return '何かに覆われている ' + (hit && (hit.id || hit.className));
        return e.innerText.trim().length > 3 ? 'ok' : '文が無い';
      }, sel || '.gj-panel');
      assert.equal(r, 'ok', at + '：' + (sel || '文字の窓') + ' が見える');
    };
    /** 表紙から帖を選び、目次で段を開く。段の題の札まで送る。 */
    const openAct = async (ch, act) => {
      await ask(() => window.GENJI.Engine.title()); await press('.gj-chap[data-ch="' + ch + '"]');
      await press('[data-gj="jump"][data-act="' + act + '"]');
      await until(() => window.GENJI.UI.modalId() === 'restart' || window.GENJI.Engine._state());
      if (await ask(() => window.GENJI.UI.modalId() === 'restart')) await press('[data-gj="start-go"]');
      await until(() => /^(card|say|ask|gen)$/.test(window.GENJI.Engine._mode()));
      if (await mode() === 'card') await press('.gj-card');
      await until(() => /^(say|ask|gen)$/.test(window.GENJI.Engine._mode()));
    };
    const find = (ch, kind) => ask(([ch, kind]) => { const ix = window.GENJI.Engine._index(ch), key = ix.keys.find((k) => ix.map[k].n.g === kind || (kind === 'ask' && ix.map[k].n.t === 'ask' && ix.map[k].n.o.some((o) => o.ok))); return { key, act: ix.map[key].act.id }; }, [ch, kind]);
    const jump = (key) => ask((k) => window.GENJI.Engine._go(k), key);

    await p.goto('http://127.0.0.1:' + server.address().port + '/');
    await until(() => window.GENJI && window.GENJI.booted && !document.getElementById('gj-boot'));
    await seen('表紙', '.gj-title-sheet');
    assert.deepEqual(await ask(() => window.GENJI.chapterOrder), ['kiritsubo', 'wakamurasaki'], '二つの帖がある');
    await press('[data-gj="bgm"]');
    await until(() => /入れました|読み込めません/.test(document.querySelector('.gj-toast').textContent));
    assert.ok(await ask(() => window.GJ_BGM.playing()), '音楽が鳴る');
    await press('[data-gj="bgm"]');
    await until(() => window.GENJI.S3H.loaded());
    step('表紙・音楽・人物データ');

    const q = await find('kiritsubo', 'ask');
    await openAct('kiritsubo', q.act);
    await seen('文'); await stage('文');
    assert.ok(await ask(() => Object.values(window.GENJI.Stage3D._state.figs).some((l) => l.some((f) => f.hd))), '高精細の人物が立っている');
    await jump(q.key); await until(() => window.GENJI.Engine._mode() === 'ask');
    await seen('問い'); await seen('選択肢', '.gj-opt'); await stage('問い');
    const right = await ask(() => window.GENJI.Engine._cur().o.findIndex((o) => o.ok));
    await press('.gj-opt[data-i="' + right + '"]');
    await until(() => window.GENJI.Engine._mode() === 'feedback'); await seen('解説');
    step('文と問い');

    const w = await find('kiritsubo', 'wataru');
    await openAct('kiritsubo', w.act); await jump(w.key);
    await until(() => window.GENJI.Engine._mode() === 'actsay'); await seen('遊びの前置き');
    await press('[data-a3="auto"]');
    const place = () => ask(() => window.GENJI.Stage3D._state.camera.position.toArray().map((v) => v.toFixed(1)).join());
    const from = await place();
    let walked = false;
    for (let i = 0; i < 60 && !walked; i++) {
      if (await ask(() => window.GENJI.Engine._mode() === 'actsay' && [...document.querySelectorAll('.gj-panel .gj-next')].some((e) => e.offsetParent))) await press('.gj-panel .gj-next');
      await p.waitForTimeout(250); walked = await place() !== from;
    }
    assert.ok(walked, '渡殿を歩ける');
    await stage('遊び（渡殿）');
    const nb = await find('kiritsubo', 'narabe');
    await openAct('kiritsubo', nb.act); await jump(nb.key); await seen('遊び（並べ替え）', '.gj-nb-item');
    step('遊び');

    for (const ch of ['kiritsubo', 'wakamurasaki']) {
      const end = await ask((ch) => { const ix = window.GENJI.Engine._index(ch), c = window.GENJI.chapters[ch], key = ix.keys.find((k) => ix.map[k].n.t === 'end' && c.endings[ix.map[k].n.e].kind === 'true'); return { key, prev: ix.keys[ix.keys.indexOf(key) - 1], act: ix.map[key].act.id }; }, ch);
      await openAct(ch, end.act); await stage(ch + ' の終わりの段');
      await jump(end.prev); await until(() => /^(say|gen|ask|end)$/.test(window.GENJI.Engine._mode()));
      if (await mode() === 'say' || await mode() === 'gen') { await seen('結末の前'); for (let i = 0; i < 12 && await mode() !== 'end'; i++) { await press('.gj-panel .gj-next'); await p.waitForTimeout(80); } }
      else if (await mode() !== 'end') await jump(end.key);
      await until(() => window.GENJI.Engine._mode() === 'end');
      await seen('結末', '.gj-end'); await stage(ch + ' の結末');
    }
    step('二つの帖の結末');
    assert.deepEqual(errors, []); assert.deepEqual(lost, [], '見つからないファイル');
    console.log('✔ publish-smoke OK');
  } finally { clearTimeout(guard); await browser.close(); server.closeAllConnections(); server.close(); if (temp) fs.rmSync(temp, { recursive: true, force: true }); }
})().catch((e) => { console.error('✖ ' + (e && e.stack || e)); process.exit(1); });
