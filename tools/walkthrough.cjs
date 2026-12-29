// 実際の帖を 3D で最初から最後まで進め、ノードごとにスクリーンショットと構図の診断を残す（カメラ・人物・舞台の見直し用）。
// 実行例:
//   node tools/walkthrough.cjs                                   … 両帖 × 1920x999
//   node tools/walkthrough.cjs --ch wakamurasaki --vp 390x844,1180x820 --out /tmp/shots
//   node tools/walkthrough.cjs --ch kiritsubo --from k3 --to k4  … 段 id（acts[].id）の範囲だけ撮る（それより前は撮らずに進める）
//   node tools/walkthrough.cjs --sheet-only --out DIR            … 撮ってある絵から一覧（contact sheet）だけ作り直す
// 出力: <out>/<幅x高さ>/<帖>/NNN-<段>-<種類>.jpg、<out>/<幅x高さ>/<帖>/report.json、<out>/sheet-<幅x高さ>-<帖>-N.jpg
// 診断（report.json）: 主な人物（寄り先・話し手）の画面上の箱が「見える範囲」（上の帯・文字の窓・選択肢を除く）から
// はみ出していないか、冠・烏帽子の上が切れていないか、手前の物に遮られていないか（occl）、画面の手前をふさぐ物の割合（near）。
// 環境: NODE_PATH に playwright（例: export NODE_PATH=/opt/node22/lib/node_modules）。
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const root = path.resolve(__dirname, '..');
const PAGE = 'file://' + path.join(root, opt('page', 'index.html'));
const OUT = path.resolve(opt('out', path.join(root, 'tmp-walkthrough')));
const CHS = String(opt('ch', 'kiritsubo,wakamurasaki')).split(',');
const VPS = String(opt('vp', '1920x999')).split(',').map((s) => { const [w, h] = s.split('x').map(Number); return { width: w, height: h }; });
const FROM = opt('from', null), TO = opt('to', null);
const QUALITY = opt('quality', null);          // 3D の画質を固定（high / low / lite）。省くとエンジンの判定どおり
const BIG = !!opt('big', false);               // 文字を大きく
const KEY = 'genji:v1';

/** 一手進める（tests/browser-smoke.cjs と同じ考え）：札 → 次へ → 正しい選択肢 → 遊び。 */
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
    if (left) { const L = document.querySelector('.gj-ms-item.L[data-id="' + left.id + '"]'); if (!L.classList.contains('sel')) L.click(); const R = document.querySelector('.gj-ms-item.R[data-id="' + c.pairs[left.id] + '"]'); if (R) return R.click(); }
  }
  b = vis('[data-g="check"]') || vis('[data-s2="step"]') || vis('[data-s2="gap"]');
  if (b) return b.click();
  b = vis('[data-a3="auto"]');
  if (b && !b.classList.contains('gj3-on')) return b.click();
  b = vis('.gj-end button, [data-gj="title"]');
  return null;
};

/** 見える範囲に対する主な人物の診断を、ひとことの「問題」に直す */
function judge(r) {
  const bad = [];
  if (!r || !r.fr) return bad;
  const f = r.fr, sr = f.safe, s = (f.figs || []).find((x) => x.subj);
  if (s && s.box) {
    const [x0, y0, x1, y1] = s.box, hb = s.head || s.box, top = hb[1];
    if (top < sr.y0 - 2) bad.push('頭上が切れる/上の帯に掛かる(' + Math.round(sr.y0 - top) + 'px)');
    if (s.hp[1] > sr.y1) bad.push('顔が窓・選択肢の下');
    if (s.hp[0] < sr.x0 || s.hp[0] > sr.x1) bad.push('顔が画面の外(横)');
    else if (hb[0] < sr.x0 - 4 || hb[2] > sr.x1 + 4) bad.push('頭が左右で切れる');
    const hh = (hb[3] - hb[1]) / (sr.y1 - sr.y0);
    if (hh < 0.035 && f.mode === 'fig') bad.push('寄りなのに顔が小さい(' + (hh * 100).toFixed(1) + '%)');
    if (s.hp[2] > 1) bad.push('顔がカメラの後ろ');
  }
  if (f.occl > 0.3) bad.push('手前の物が主な人物を遮る(' + Math.round(f.occl * 100) + '%)');
  if (f.near > 0.2) bad.push('手前の物が画面をふさぐ(' + Math.round(f.near * 100) + '%)');
  return bad;
}

async function walk(browser, ch, vp) {
  const dir = path.join(OUT, vp.width + 'x' + vp.height, ch);
  fs.mkdirSync(dir, { recursive: true });
  const phone = vp.width < 600;
  const p = await browser.newPage({ viewport: vp, hasTouch: phone, isMobile: phone, deviceScaleFactor: 1 });
  p.setDefaultTimeout(180000);
  const errors = [];
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FILE_NOT_FOUND/.test(m.text())) errors.push('console: ' + m.text()); });
  await p.addInitScript(([key, big]) => {
    localStorage.setItem(key, JSON.stringify({ v: 1, settings: { view: '3d', big, instant: true, ruby: true, sound: false, classroom: true }, ch: {} }));
  }, [KEY, BIG]);
  const T0 = Date.now(), log = (m) => { if (process.env.WT_DEBUG) console.log('   [' + ((Date.now() - T0) / 1000).toFixed(1) + 's] ' + m); };
  await p.goto(PAGE); log('goto');
  await p.waitForFunction(() => window.GENJI && window.GENJI.Engine && window.GENJI.Engine._mode() === 'title');
  await p.click('.gj-chap[data-ch="' + ch + '"]');
  await p.click('[data-gj="start"]'); log('start');
  await p.waitForFunction(() => window.GENJI.S3H && window.GENJI.S3H.loaded(), null, { timeout: 120000 }).catch(() => {});
  log('hd ' + await p.evaluate(() => window.GENJI.S3H && window.GENJI.S3H.loaded()));
  if (QUALITY) await p.evaluate((q) => window.GENJI.Stage3D.setQuality(q), QUALITY);
  const seen = new Set(), report = [];
  let n = 0, shooting = !FROM, done = false;
  for (let i = 0; i < 2500 && !done; i++) {
    const st = await p.evaluate(() => {
      const E = window.GENJI.Engine, s = E._state(), m = E._mode(), S3 = window.GENJI.Stage3D && window.GENJI.Stage3D._state;
      return { mode: m, node: s && s.node, act: s && s.act, playing: !!(S3 && S3.act) };
    });
    if (st.mode === 'end' || st.mode === 'title' || !st.node && st.mode !== 'card') { done = true; }
    if (FROM && st.act === FROM) shooting = true;
    if (TO && shooting && st.act !== TO && seen.size && report.length && report[report.length - 1].act === TO) done = true;
    const key = st.node + '|' + st.mode;
    if (shooting && !st.playing && /say|ask|feedback|gen|react|card|end/.test(st.mode) && !seen.has(key)) {
      seen.add(key);
      await p.waitForTimeout(st.mode === 'card' || st.mode === 'actend' ? 500 : 120);
      const info = await p.evaluate(() => {
        const St = window.GENJI.Stage3D, E = window.GENJI.Engine, n = E._cur() || {};
        const t0 = performance.now();
        St._state.hold = true;
        try { if (St._settle) St._settle(); } catch (e) {}
        const t1 = performance.now();
        let fr = null; try { fr = St._frame ? St._frame() : null; } catch (e) { fr = { err: String(e) }; }
        if (fr) fr.ms = [Math.round(t1 - t0), Math.round(performance.now() - t1)];
        const ps = document.querySelector('.gj-panel'), pr = ps && ps.offsetParent ? ps.getBoundingClientRect() : null;
        return { fr, t: n.t || 'say', w: n.w || '', at: n.at || '', x: String(n.x || n.q || '').replace(/\{([^|}]*)\|[^}]*\}/g, '$1').slice(0, 40), panel: pr && { top: pr.top, h: pr.height } };
      });
      n++;
      const name = String(n).padStart(3, '0') + '-' + st.act + '-' + st.mode + '.jpg';
      await p.screenshot({ path: path.join(dir, name), type: 'jpeg', quality: 72 });
      const rec = Object.assign({ n, file: name, node: st.node, act: st.act, mode: st.mode }, info);
      rec.bad = judge(rec);
      report.push(rec);
      log(name + ' ' + JSON.stringify(info.fr && info.fr.ms));
      if (rec.bad.length) console.log('  ' + ch + ' ' + vp.width + 'x' + vp.height + ' ' + name + ' ' + rec.bad.join(' / '));
    }
    if (done) break;
    if (st.mode === 'end') break;
    await p.evaluate((pl) => { const S3 = window.GENJI.Stage3D && window.GENJI.Stage3D._state; if (S3) S3.hold = !pl; }, st.playing);
    await p.evaluate(STEP);
    await p.waitForTimeout(st.playing ? 400 : 60);
  }
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify({ ch, vp, errors, report }, null, 1));
  await p.close();
  console.log('✔ ' + ch + ' ' + vp.width + 'x' + vp.height + ': ' + report.length + ' 枚, 問題 ' + report.filter((r) => r.bad.length).length + ' 枚, エラー ' + errors.length);
  return { dir, report };
}

/** 一覧（contact sheet）：縮小した絵に番号・段・問題を添えて並べる */
async function sheets(browser, ch, vp) {
  const dir = path.join(OUT, vp.width + 'x' + vp.height, ch), rp = path.join(dir, 'report.json');
  if (!fs.existsSync(rp)) return;
  const { report } = JSON.parse(fs.readFileSync(rp, 'utf8'));
  const cols = vp.width < 600 ? 8 : 5, per = cols * (vp.width < 600 ? 3 : 6), tw = vp.width < 600 ? 220 : 380;
  const p = await browser.newPage({ viewport: { width: cols * (tw + 8) + 8, height: 800 } });
  for (let s = 0; s * per < report.length; s++) {
    const part = report.slice(s * per, (s + 1) * per);
    const cells = part.map((r) => '<figure><img src="file://' + path.join(dir, r.file) + '"><figcaption><b>' + r.n + '</b> ' + r.act + ' ' + r.mode + (r.at ? ' at:' + r.at : '') + (r.w ? ' w:' + r.w : '') +
      (r.bad.length ? '<br><span>' + r.bad.join(' / ') + '</span>' : '') + '</figcaption></figure>').join('');
    await p.setContent('<style>body{margin:4px;background:#222;font:11px/1.3 sans-serif;color:#eee;display:grid;grid-template-columns:repeat(' + cols + ',' + tw + 'px);gap:8px}figure{margin:0}img{width:100%;display:block}span{color:#ff9a7a}</style>' + cells);
    /* 画像の読み込みと復号を待つ（決まった時間だけ待つと、枚数が多いとき絵が欠ける） */
    await p.evaluate(() => Promise.all([].map.call(document.images, (im) => im.decode().catch(() => null))));
    await p.screenshot({ path: path.join(OUT, 'sheet-' + vp.width + 'x' + vp.height + '-' + ch + '-' + (s + 1) + '.jpg'), type: 'jpeg', quality: 70, fullPage: true });
  }
  await p.close();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const vp of VPS) for (const ch of CHS) {
    if (!opt('sheet-only', false)) await walk(browser, ch, vp);
    await sheets(browser, ch, vp);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
