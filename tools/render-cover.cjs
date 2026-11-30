/* 表紙の絵（src/img/cover.webp）を作る。 実行: node tools/render-cover.cjs [--png 下絵.png] [--ss 1.5] [--out 先.webp]
 * 本作の 3D の道具箱（src/js/stage3d-kit.js の手続きテクスチャ：板敷・畳・繧繝縁・御簾・やまと絵・帷・檜皮）で
 * 寝殿造の寝殿と南庭（池・中島・反橋・遣水・桜・松・山吹）を組み、吹抜屋台の構図で平行投影に描く。
 * そこへ手続きで、夕月夜の空と月・遠山・墨の輪郭・金雲（すやり霞と箔足）・砂子・切箔・散る花びら・料紙の地を重ねる。
 * 外部の画像・モデル・フォントは使わない（人物も文字も描かない）。乱数は種を固定しているので、同じ絵が出る。
 * Playwright の Chromium で描き、WebP（150〜250KB）に書き出す。 */
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(root, 'src/img/cover.webp')));
const PNG = arg('--png', null);
const SS = +arg('--ss', 1.5);            // 3D を描く倍率（大きく描いて縮め、なめらかにする）
const W = 2400, H = 1350;                 // 絵の大きさ（16:9）

/* ======== ここから下はブラウザーの中で動く ======== */
async function paint(o) {
  const T = window.THREE, K = window.GENJI.S3K, PI = Math.PI;
  const W = o.W, H = o.H, SS = o.SS, RW = Math.round(W * SS), RH = Math.round(H * SS);
  const R = K.rng(20240611);
  const col = (h) => K.col(h);
  const log = [];

  /* ---------- 3D：材質（平らな塗りに近い Lambert） ---------- */
  const MATS = {};
  function mat(hex, opt) {
    opt = opt || {};
    const key = hex + JSON.stringify(Object.keys(opt).map((k) => [k, opt[k] && opt[k].uuid || opt[k]]));
    if (MATS[key]) return MATS[key];
    const p = { color: col(hex) };
    if (opt.map) p.map = opt.map;
    if (opt.side) p.side = opt.side;
    if (opt.transparent) { p.transparent = true; p.depthWrite = false; }
    if (opt.opacity != null) { p.transparent = true; p.opacity = opt.opacity; }
    if (opt.alphaTest) p.alphaTest = opt.alphaTest;
    if (opt.emissive) p.emissive = col(opt.emissive);
    const m = opt.basic ? new T.MeshBasicMaterial(p) : new T.MeshLambertMaterial(p);
    if (opt.fog === false) m.fog = false;
    return (MATS[key] = m);
  }
  function rep(tex, u, v) { const t = tex.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(u, v); return t; }

  const scene = new T.Scene();
  /* ---------- 写す：平行投影（吹抜屋台の斜め上から）。o.anchor の点が絵の o.anchor.s の位置に来るよう寄せる ---------- */
  const az = o.az, el = o.el, aspect = W / H, vh = o.viewH, vw = vh * aspect;
  const cam = new T.OrthographicCamera(-vw / 2, vw / 2, vh / 2, -vh / 2, 1, 400);
  const AP = new T.Vector3(o.anchor.p[0], o.anchor.p[1], o.anchor.p[2]);
  const fwd = new T.Vector3(-Math.sin(az) * Math.cos(el), -Math.sin(el), -Math.cos(az) * Math.cos(el));
  const rgt = new T.Vector3(Math.cos(az), 0, -Math.sin(az)), upv = new T.Vector3().crossVectors(rgt, fwd);
  const C = AP.clone().addScaledVector(rgt, -(o.anchor.s[0] - 0.5) * vw).addScaledVector(upv, (o.anchor.s[1] - 0.5) * vh);
  cam.position.copy(C).addScaledVector(fwd, -150); cam.up.copy(upv); cam.lookAt(C); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const proj = (x, y, z) => { const v = new T.Vector3(x, y, z).project(cam); return [((v.x + 1) / 2 * 100).toFixed(1), ((1 - v.y) / 2 * 100).toFixed(1)]; };
  /* 画面の横一線（地平）に地面の奥のふちが来るよう、地面の形を決める */
  const onGround = (sx, sy) => { const a = new T.Vector3(sx * 2 - 1, 1 - sy * 2, -1).unproject(cam); const t = -a.y / fwd.y; return [a.x + fwd.x * t, a.z + fwd.z * t]; };
  const ink = (m, id) => { m.userData.ink = id == null ? 1 : id; return m; };
  let IDN = 2;
  const nid = () => IDN++;

  /* 形の道具 */
  function box(p, w, h, d, m, x, y, z, ry, id) { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); if (ry) o.rotation.y = ry; p.add(o); return ink(o, id); }
  function cyl(p, r0, r1, h, m, x, y, z, seg, id) { const o = new T.Mesh(new T.CylinderGeometry(r0, r1, h, seg || 10), m); o.position.set(x, y + h / 2, z); p.add(o); return ink(o, id); }
  function limb(p, a, b, r0, r1, m, id) {        // a→b を結ぶ、先細りの円柱
    const A = new T.Vector3(a[0], a[1], a[2]), B = new T.Vector3(b[0], b[1], b[2]), d = B.clone().sub(A), L = d.length();
    const g = new T.CylinderGeometry(r1, r0, L, 7, 1); g.translate(0, L / 2, 0);
    const o = new T.Mesh(g, m); o.position.copy(A); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); p.add(o); return ink(o, id);
  }
  function hplane(p, w, d, m, x, y, z, id) { const g = new T.PlaneGeometry(w, d); g.rotateX(-PI / 2); const o = new T.Mesh(g, m); o.position.set(x, y, z); p.add(o); return ink(o, id); }
  function vplane(p, w, h, m, x, y, z, ry, id) { const g = new T.PlaneGeometry(w, h); g.translate(0, h / 2, 0); const o = new T.Mesh(g, m); o.position.set(x, y, z); if (ry) o.rotation.y = ry; p.add(o); return ink(o, id); }
  function shape(pts, y) {                          // 水平の多角形（xz）。UV は世界の xz
    const s = new T.Shape(pts.map((q) => new T.Vector2(q[0], -q[1])));
    const g = new T.ShapeGeometry(s, 24); g.rotateX(-PI / 2); g.translate(0, y, 0);
    const uv = g.attributes.uv, ps = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / 12, ps.getZ(i) / 12);
    return g;
  }
  function blob(cx, cz, rx, rz, n, wob, seed) {     // ゆがんだ楕円（池・島の輪郭）
    const r = K.rng(seed), ph = [r() * 6, r() * 6, r() * 6], pts = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * PI * 2, k = 1 + wob * (Math.sin(a * 2 + ph[0]) * 0.5 + Math.sin(a * 3 + ph[1]) * 0.3 + Math.sin(a * 5 + ph[2]) * 0.2);
      pts.push([cx + Math.cos(a) * rx * k, cz + Math.sin(a) * rz * k]);
    }
    return pts;
  }

  /* ---------- 手続きの模様（道具箱にないもの） ---------- */
  function ctex(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 8;
    if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  }
  /* 池の水：群青から緑青へ、白い細い波の筋（やまと絵の水） */
  const waterTex = ctex(1024, 1024, (g, w, h) => {
    const r = K.rng(5);
    g.fillStyle = '#5a7f8c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(' + (r() < 0.5 ? '40,80,110' : '90,140,140') + ',' + (0.08 + r() * 0.1) + ')'; g.beginPath(); g.ellipse(r() * w, r() * h, 80 + r() * 160, 30 + r() * 50, 0, 0, PI * 2); g.fill(); }
    g.lineCap = 'round';
    for (let row = 0; row < 26; row++) {
      const y0 = row * (h / 26) + r() * 10;
      for (let x = -40; x < w + 40; x += 70 + r() * 50) {
        const len = 30 + r() * 40, yy = y0 + r() * 14;
        g.strokeStyle = 'rgba(232,240,236,' + (0.35 + r() * 0.35) + ')'; g.lineWidth = 1.6 + r() * 1.2;
        g.beginPath(); g.moveTo(x, yy); g.quadraticCurveTo(x + len * 0.5, yy - 6 - r() * 5, x + len, yy); g.stroke();
      }
    }
  }, true);
  /* 白砂：ほのかな粒と、熊手の筋 */
  const sandTex = ctex(512, 512, (g, w, h) => {
    const r = K.rng(8); g.fillStyle = '#ebe3cf'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(170,150,120,.18)' : 'rgba(255,255,250,.5)'; g.fillRect(r() * w, r() * h, 1.5, 1.5); }
    g.strokeStyle = 'rgba(160,140,110,.05)'; g.lineWidth = 2;
    for (let y = 0; y < h; y += 16) { g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.0123 + y) * 2); g.stroke(); }
  }, true);
  /* 帽額（御簾の上の布）：紫の地に白い輪の文 */
  const mokouTex = ctex(256, 32, (g, w, h) => {
    g.fillStyle = '#5b3a6e'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(240,230,210,.85)'; g.lineWidth = 2;
    for (let x = 16; x < w; x += 32) { g.beginPath(); g.arc(x, h / 2, 8, 0, PI * 2); g.stroke(); g.beginPath(); g.arc(x, h / 2, 3, 0, PI * 2); g.stroke(); }
    g.fillStyle = '#c9a44a'; g.fillRect(0, 0, w, 2); g.fillRect(0, h - 2, w, 2);
  }, true);
  /* 花びらの塊（桜の花の筆の点） */
  const dabTex = ctex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * PI * 2 - PI / 2, x = 32 + Math.cos(a) * 12, y = 32 + Math.sin(a) * 12;
      const gr = g.createRadialGradient(x, y, 1, x, y, 15); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.75, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, 15, 0, PI * 2); g.fill();
    }
    g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 14, 0, PI * 2); g.fill();
  });
  const dotTex = ctex(32, 32, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(16, 16, 14, 0, PI * 2); g.fill(); });
  /* 打出（出だし衣）・帷の色の重ね：桜襲・紅梅匂・藤 */
  const KASANE = [
    ['#fbf4f0', '#f6d9de', '#eeb8c4', '#e095a8', '#c86f8a', '#8f3f63'],  // 紅梅匂
    ['#fbf7f2', '#efe2f0', '#d9c3e3', '#b99ad0', '#94739f', '#5f8f78'],  // 藤
    ['#fffdf7', '#fbe8ec', '#f4cbd3', '#7a9a6a', '#4f7a55', '#b5432e']   // 桜・萌黄
  ];

  /* ======== 寝殿 ======== */
  const KEN = 2.2, FL = 1.15, PHT = 3.0;
  const NB = 7;                                     // 7 間（母屋 5 間＋東西の廂）
  const X0 = -NB * KEN / 2, X1 = NB * KEN / 2, ZN = -2 * KEN - KEN * 0, ZM = 0, ZS = KEN, ZSN = ZS + 1.5; // 北の壁・母屋の南・廂の南・簀子の外
  const den = new T.Group(); scene.add(den);
  const M = {
    shita: mat('#4a3a30'), dodai: mat('#8c6a4c'),
    hashira: mat('#c79c6c', { map: K.tex.hashira() }), nageshi: mat('#9c7048', { map: K.tex.hashira() }),
    kouran: mat('#a8522f'), kouranK: mat('#2c2420'), gibo: mat('#d0aa52'),
    kuro: mat('#1e1916'), kin: mat('#cfa94e'), shu: mat('#b8442c'),
    tatami: mat('#ffffff', { map: rep(K.tex.tatami(), 2, 1) }), ungen: mat('#ffffff', { map: K.tex.ungen() }), kourai: mat('#ffffff', { map: K.tex.kourai() }),
    misu: mat('#ffffff', { map: K.tex.misu(), transparent: true, side: T.DoubleSide }),
    misuR: mat('#e2cf8e'), mokou: mat('#ffffff', { map: mokouTex }),
    yamatoe: mat('#ffffff', { map: K.tex.yamatoe(), side: T.DoubleSide }),
    koshi: mat('#ffffff', { map: rep(K.tex.koshi(), 3, 3), side: T.DoubleSide }),
    kabe: mat('#efe6d2', { side: T.DoubleSide }), hiwada: mat('#ffffff', { map: rep(K.tex.hiwada(), 4, 2) })
  };
  const floorMat = (w, d) => mat('#f3e7d6', { map: rep(K.tex.ita(), w / 2.6, d / 2.6) });

  /* 床下と床：母屋・廂は同じ高さ、簀子は一段低い */
  const FX0 = X0 - 1.5, FX1 = X1 + 1.5;
  box(den, FX1 - FX0 - 0.6, FL - 0.15, ZSN - ZN - 0.4, M.shita, (FX0 + FX1) / 2, (FL - 0.15) / 2, (ZN + ZSN) / 2, 0, nid());
  box(den, X1 - X0, 0.16, ZS - ZN, M.dodai, 0, FL - 0.08, (ZN + ZS) / 2, 0, nid());
  hplane(den, X1 - X0, ZS - ZN, floorMat(X1 - X0, ZS - ZN), 0, FL + 0.001, (ZN + ZS) / 2, nid());
  const sunokoY = FL - 0.12;
  box(den, FX1 - FX0, 0.1, ZSN - ZS, M.dodai, (FX0 + FX1) / 2, sunokoY - 0.05, (ZS + ZSN) / 2, 0, nid());
  hplane(den, FX1 - FX0, ZSN - ZS, floorMat(FX1 - FX0, ZSN - ZS), (FX0 + FX1) / 2, sunokoY + 0.001, (ZS + ZSN) / 2, nid());
  box(den, 1.5, 0.1, ZS - ZN, M.dodai, X0 - 0.75, sunokoY - 0.05, (ZN + ZS) / 2, 0, nid()); hplane(den, 1.5, ZS - ZN, floorMat(1.5, ZS - ZN), X0 - 0.75, sunokoY + 0.001, (ZN + ZS) / 2, nid());
  box(den, 1.5, 0.1, ZS - ZN, M.dodai, X1 + 0.75, sunokoY - 0.05, (ZN + ZS) / 2, 0, nid()); hplane(den, 1.5, ZS - ZN, floorMat(1.5, ZS - ZN), X1 + 0.75, sunokoY + 0.001, (ZN + ZS) / 2, nid());
  /* 床束（簀子の下） */
  for (let x = FX0 + 0.3; x <= FX1; x += KEN) cyl(den, 0.08, 0.08, sunokoY - 0.1, M.shita, x, 0, ZSN - 0.25, 6);

  /* 柱 */
  for (let i = 0; i <= NB; i++) {
    const x = X0 + i * KEN;
    cyl(den, 0.13, 0.13, PHT, M.hashira, x, FL, ZN, 12, nid());
    cyl(den, 0.13, 0.13, PHT, M.hashira, x, FL, ZS, 12, nid());
    if (i === 0 || i === NB || (i >= 1 && i <= NB - 1)) cyl(den, 0.13, 0.13, PHT, M.hashira, x, FL, ZM, 12, nid());
  }
  cyl(den, 0.13, 0.13, PHT, M.hashira, X0, FL, -KEN, 12, nid()); cyl(den, 0.13, 0.13, PHT, M.hashira, X1, FL, -KEN, 12, nid());
  /* 長押：奥（北）と西だけ。南は御簾を掛ける細い長押 */
  box(den, X1 - X0 + 0.3, 0.22, 0.2, M.nageshi, 0, FL + PHT - 0.25, ZN, 0, nid());
  box(den, X1 - X0 + 0.3, 0.12, 0.16, M.nageshi, 0, FL + PHT - 0.02, ZN, 0, nid());
  box(den, 0.2, 0.22, ZS - ZN + 0.3, M.nageshi, X0, FL + PHT - 0.25, (ZN + ZS) / 2, 0, nid());
  box(den, X1 - X0 + 0.2, 0.12, 0.14, M.nageshi, 0, FL + 2.45, ZS, 0, nid());
  box(den, X1 - X0 + 0.2, 0.08, 0.12, M.nageshi, 0, FL + 0.05, ZM, 0, nid());     // 下長押

  /* 北の襖障子：やまと絵（金地に山水） */
  for (let i = 0; i < NB; i++) {
    const cx = X0 + (i + 0.5) * KEN;
    if (i === 0 || i === NB - 1) vplane(den, KEN - 0.24, PHT - 0.3, M.koshi, cx, FL, ZN + 0.03, 0, nid());
    else vplane(den, KEN - 0.24, PHT - 0.3, M.yamatoe, cx, FL, ZN + 0.03, 0, nid());
  }
  /* 西の妻：蔀（格子）と壁 */
  vplane(den, KEN - 0.24, PHT - 0.3, M.koshi, X0 + 0.03, FL, ZN + KEN * 0.5, PI / 2, nid());
  vplane(den, KEN - 0.24, PHT - 0.3, M.kabe, X0 + 0.03, FL, ZN + KEN * 1.5, PI / 2, nid());
  vplane(den, KEN - 0.24, PHT - 0.3, M.koshi, X0 + 0.03, FL, ZM + KEN * 0.5, PI / 2, nid());

  /* 御簾：南の廂の外まわり。巻き上げた間と、下ろした間（下から打出の衣がこぼれる） */
  function misuDown(cx, z, w, h, id) {
    vplane(den, w, h, M.misu, cx, FL + 2.45 - h, z, 0, id);
    box(den, w, 0.16, 0.05, M.mokou, cx, FL + 2.45 - 0.08, z + 0.03, 0, id);
    [-0.32, 0.32].forEach((f) => { box(den, 0.025, 0.6, 0.025, M.shu, cx + f * w, FL + 2.45 - 0.45, z + 0.06, 0, id); });
  }
  function misuUp(cx, z, w, id, ry) {
    const p = K.grp(den, cx, 0, z, ry), g = new T.CylinderGeometry(0.11, 0.11, w, 12); g.rotateZ(PI / 2);
    const o = new T.Mesh(g, M.misuR); o.position.set(0, FL + 2.3, 0); p.add(o); ink(o, id);
    box(p, w, 0.18, 0.05, M.mokou, 0, FL + 2.45 - 0.09, 0.12, 0, id);
    [-0.3, 0.3].forEach((f) => { box(p, 0.03, 0.4, 0.03, M.shu, f * w, FL + 2.05, 0.12, 0, id); cyl(p, 0.05, 0.02, 0.18, M.shu, f * w, FL + 1.72, 0.12, 6, id); });
  }
  function uchiide(cx, z, w, kas, seed) {           // 打出：御簾の下から簀子へこぼれる重ねの袖と裾
    const r = K.rng(seed);
    kas.forEach((c, k) => {
      const m = mat(c), dz = 0.06 + k * 0.07, ww = w * (0.55 - k * 0.035), id = nid();
      const g = new T.BoxGeometry(ww, 0.05, 0.42 + k * 0.05); const o = new T.Mesh(g, m);
      o.position.set(cx + (r() - 0.5) * 0.1, FL + 0.03 + (kas.length - k) * 0.018, z + dz + 0.18); o.rotation.y = (r() - 0.5) * 0.06; den.add(o); ink(o, id);
      const s = new T.Mesh(new T.BoxGeometry(0.05, 0.55 - k * 0.04, 0.2), m); s.position.set(cx - ww * 0.42, FL + 0.3, z + 0.08 + k * 0.012); s.rotation.z = 0.12; den.add(s); ink(s, id);
    });
  }
  for (let i = 0; i < NB; i++) {
    const cx = X0 + (i + 0.5) * KEN, id = nid();
    if (i === 4 || i === 5) { misuDown(cx, ZS + 0.02, KEN - 0.24, 2.3, id); uchiide(cx, ZS + 0.02, KEN - 0.24, KASANE[i === 4 ? 0 : 1], i * 7); }
    else misuUp(cx, ZS + 0.02, KEN - 0.24, id);
  }
  /* 西の廂の外にも御簾（巻き上げ） */
  misuUp(X0 - 0.02, ZM + KEN * 0.5, KEN - 0.24, nid(), -PI / 2);

  /* 高欄（簀子のまわり。朱の欄と黒い架木、四隅の擬宝珠） */
  function kouran(xa, za, xb, zb) {
    const L = Math.hypot(xb - xa, zb - za), ry = -Math.atan2(zb - za, xb - xa), cx = (xa + xb) / 2, cz = (za + zb) / 2, y = sunokoY, id = nid();
    box(den, L, 0.07, 0.07, M.kouranK, cx, y + 0.78, cz, ry, id);
    box(den, L, 0.05, 0.05, M.kouran, cx, y + 0.5, cz, ry, id);
    box(den, L, 0.06, 0.08, M.kouran, cx, y + 0.08, cz, ry, id);
    const n = Math.max(1, Math.round(L / 1.1));
    for (let k = 0; k <= n; k++) { const t = k / n; box(den, 0.07, 0.78, 0.07, M.kouran, xa + (xb - xa) * t, y + 0.39, za + (zb - za) * t, ry, id); }
    [[xa, za], [xb, zb]].forEach((p) => { cyl(den, 0.07, 0.07, 0.95, M.kouran, p[0], y, p[1], 8, id); const gb = new T.Mesh(new T.SphereGeometry(0.1, 10, 8), M.gibo); gb.scale.set(1, 1.3, 1); gb.position.set(p[0], y + 1.02, p[1]); den.add(gb); ink(gb, id); });
  }
  const KZ = ZSN - 0.06, KX0 = FX0 + 0.06, KX1 = FX1 - 0.06, STW = 2.6;
  kouran(KX0, KZ, -STW / 2 - 0.2, KZ); kouran(STW / 2 + 0.2, KZ, KX1, KZ);
  kouran(KX0, ZN + 0.4, KX0, KZ);
  /* 階（中央の南）と階隠の柱 */
  const nStep = 6;
  for (let k = 0; k < nStep; k++) box(den, STW, 0.08, 0.42, mat('#d9c4a0'), 0, sunokoY - (k + 1) * (sunokoY / (nStep + 0.5)), ZSN + 0.2 + k * 0.4, 0, nid());
  const sid = nid();
  [-1, 1].forEach((s) => { limb(den, [s * (STW / 2 + 0.05), sunokoY + 0.75, ZSN - 0.05], [s * (STW / 2 + 0.05), 0.55, ZSN + nStep * 0.4 + 0.1], 0.05, 0.05, M.kouranK, sid); });

  /* ---- 室内のしつらい ---- */
  /* 御帳台（母屋の中央の奥）：黒漆の柱、帷、浜床 */
  const CX = -0.6, CZ = -2.6, CW = 2.7, CD = 2.3, cid = nid();
  box(den, CW + 0.3, 0.28, CD + 0.3, M.kuro, CX, FL + 0.14, CZ, 0, cid);
  hplane(den, CW, CD, mat('#ffffff', { map: rep(K.tex.tatami(), 1, 2) }), CX, FL + 0.285, CZ, cid);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach((p) => box(den, 0.08, 2.2, 0.08, M.kuro, CX + p[0] * CW / 2, FL + 0.28 + 1.1, CZ + p[1] * CD / 2, 0, cid));
  box(den, CW + 0.1, 0.08, 0.08, M.kuro, CX, FL + 2.5, CZ - CD / 2, 0, cid); box(den, CW + 0.1, 0.08, 0.08, M.kuro, CX, FL + 2.5, CZ + CD / 2, 0, cid);
  box(den, 0.08, 0.08, CD + 0.1, M.kuro, CX - CW / 2, FL + 2.5, CZ, 0, cid); box(den, 0.08, 0.08, CD + 0.1, M.kuro, CX + CW / 2, FL + 2.5, CZ, 0, cid);
  const kataM = mat('#ffffff', { map: K.tex.katabira('cv', '#fbf6ec', '#efd9c0', '#b5432e'), side: T.DoubleSide });
  vplane(den, CW, 2.15, kataM, CX, FL + 0.3, CZ - CD / 2 + 0.02, 0, nid());
  vplane(den, CD, 2.15, kataM, CX - CW / 2 + 0.02, FL + 0.3, CZ, PI / 2, nid());
  vplane(den, CW * 0.36, 2.15, kataM, CX + CW * 0.3, FL + 0.3, CZ + CD / 2 - 0.02, 0, nid());
  vplane(den, CW * 0.3, 2.15, kataM, CX - CW * 0.33, FL + 0.3, CZ + CD / 2 - 0.02, 0, nid());
  /* 帳台の前の畳（繧繝縁）と茵 */
  function tatami(x, z, ry, heri, w, d, y) {
    w = w || 1.9; d = d || 0.95; y = y || FL;
    const g = K.grp(den, x, y, z, ry), id = nid();
    box(g, w, 0.07, d, M.tatami, 0, 0.035, 0, 0, id);
    const hm = heri === 'ungen' ? M.ungen : M.kourai;
    box(g, w, 0.072, 0.09, hm, 0, 0.036, -d / 2 + 0.045, 0, id); box(g, w, 0.072, 0.09, hm, 0, 0.036, d / 2 - 0.045, 0, id);
    return g;
  }
  tatami(CX, CZ + CD / 2 + 0.75, 0, 'ungen', 2.0, 1.0);
  box(den, 0.95, 0.08, 0.95, mat('#8c3a5a'), CX, FL + 0.11, CZ + CD / 2 + 0.75, 0, nid());
  box(den, 0.8, 0.02, 0.8, mat('#e7c9a0'), CX, FL + 0.16, CZ + CD / 2 + 0.75, 0, nid());
  /* 几帳（色の帷） */
  function kicho(x, z, ry, top, bottom, suji, nm) {
    const g = K.grp(den, x, FL, z, ry), id = nid();
    box(g, 0.5, 0.08, 0.32, M.kuro, 0, 0.04, 0, 0, id); box(g, 0.05, 1.75, 0.05, M.kuro, 0, 0.9, 0, 0, id); box(g, 1.3, 0.05, 0.05, M.kuro, 0, 1.75, 0, 0, id);
    const km = mat('#ffffff', { map: K.tex.katabira(nm, top, bottom, suji), side: T.DoubleSide });
    for (let k = 0; k < 4; k++) { const p = vplane(g, 0.32, 1.66, km, -0.48 + k * 0.32, 0.05, 0.03 + (k % 2) * 0.02, 0, id); p.rotation.y = (k % 2 ? 0.12 : -0.12); }
    return g;
  }
  kicho(-4.2, -1.9, 0.55, '#fbf0f2', '#d9849c', '#7a2e4a', 'kb');
  kicho(3.4, -1.0, -0.4, '#f6f2e4', '#8fae7a', '#3f6a4a', 'km');
  kicho(-2.6, 1.1, 0.25, '#f8f2fb', '#a98bc8', '#5b3a6e', 'kf');
  kicho(5.4, 1.15, -0.2, '#fbf1ec', '#e2a07e', '#b5432e', 'kk');
  /* 屏風（金地のやまと絵、六曲） */
  (function () {
    const n = 6, pw = 0.62, h = 1.55, x = 3.6, z = -3.7, id = nid();
    for (let k = 0; k < n; k++) {
      const o = vplane(den, pw, h, M.yamatoe, x - (n / 2 - k - 0.5) * pw * 0.94, FL, z + (k % 2 ? 0.12 : 0), (k % 2 ? 0.35 : -0.35), id);
      o.geometry = o.geometry.clone(); const uv = o.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + k) / n); }
    box(den, n * pw * 0.94 + 0.06, 0.05, 0.05, M.kuro, x, FL + h + 0.02, z + 0.06, 0, id);
  })();
  /* 二階厨子（黒漆に金）・唐櫃 */
  box(den, 1.1, 0.95, 0.5, M.kuro, -4.6, FL + 0.48, -3.85, 0, nid()); box(den, 1.12, 0.04, 0.52, M.kin, -4.6, FL + 0.97, -3.85, 0, nid());
  box(den, 1.12, 0.03, 0.52, M.kin, -4.6, FL + 0.5, -3.85, 0, nid());
  box(den, 0.9, 0.5, 0.6, mat('#3a2a24'), 5.6, FL + 0.25, -3.6, 0, nid()); box(den, 0.92, 0.04, 0.62, M.kin, 5.6, FL + 0.52, -3.6, 0, nid());
  /* 南の廂：高麗縁の畳、箏の琴、文と扇（人のいない名残） */
  tatami(-5.0, 1.0, 0, 'kourai'); tatami(2.8, 1.05, 0, 'kourai');
  (function () {                                    // 箏（十三弦）
    const g = K.grp(den, 2.7, FL + 0.08, 1.05, -0.12), id = nid();
    const body = new T.Mesh(new T.BoxGeometry(1.8, 0.07, 0.26), mat('#9a6a3c')); body.position.y = 0.06; g.add(body); ink(body, id);
    box(g, 0.08, 0.1, 0.27, M.kin, -0.86, 0.09, 0, 0, id); box(g, 0.08, 0.1, 0.27, M.kin, 0.86, 0.09, 0, 0, id);
    for (let k = 0; k < 13; k++) { box(g, 0.035, 0.05, 0.02, mat('#f3eadb'), -0.5 + (k % 5) * 0.22 + k * 0.03, 0.12, -0.1 + k * 0.016, 0, 0); }
  })();
  box(den, 0.32, 0.02, 0.22, mat('#f4ead6'), -4.5, FL + 0.08, 1.2, 0.3, nid());            // 文
  box(den, 0.34, 0.015, 0.12, mat('#c9a44a'), -5.3, FL + 0.08, 0.85, -0.4, nid());         // 檜扇
  /* 灯台（火をともす） */
  const lamps = [];
  function toudai(x, z) {
    const id = nid();
    cyl(den, 0.12, 0.14, 0.04, M.kuro, x, FL, z, 10, id); cyl(den, 0.022, 0.022, 1.0, M.kuro, x, FL, z, 6, id); cyl(den, 0.1, 0.06, 0.04, M.kin, x, FL + 1.0, z, 10, id);
    lamps.push([x, FL + 1.1, z]);
  }
  toudai(1.3, -1.3); toudai(-3.0, -0.6); toudai(4.4, 0.7); toudai(-6.4, 1.4);

  /* 東へ続く透渡殿（中ほどで金雲に消える） */
  (function () {
    const id = nid(), z0 = -1.2, w = 3.0, x0 = FX1, x1 = FX1 + 16, y = FL - 0.1;
    box(den, x1 - x0, 0.12, w, M.dodai, (x0 + x1) / 2, y - 0.06, z0, 0, id);
    hplane(den, x1 - x0, w, floorMat(x1 - x0, w), (x0 + x1) / 2, y + 0.001, z0, id);
    box(den, x1 - x0, y - 0.1, w - 0.4, M.shita, (x0 + x1) / 2, (y - 0.1) / 2, z0, 0, id);
    for (let x = x0 + 1.2; x < x1; x += KEN) { cyl(den, 0.11, 0.11, 2.6, M.hashira, x, y, z0 - w / 2 + 0.15, 10, id); cyl(den, 0.11, 0.11, 2.6, M.hashira, x, y, z0 + w / 2 - 0.15, 10, id); }
    box(den, x1 - x0, 0.06, 0.06, M.kouran, (x0 + x1) / 2, y + 0.6, z0 + w / 2 - 0.1, 0, id);
    box(den, x1 - x0, 0.18, 0.16, M.nageshi, (x0 + x1) / 2, y + 2.6, z0 + w / 2 - 0.15, 0, id);
    box(den, x1 - x0, 0.18, 0.16, M.nageshi, (x0 + x1) / 2, y + 2.6, z0 - w / 2 + 0.15, 0, id);
  })();

  /* ======== 南庭：白砂・池・中島・反橋 ======== */
  const garden = new T.Group(); scene.add(garden); garden.position.set(o.pond[0] + 17, 0, o.pond[1] - 13.5);
  const sandM = mat('#e9dfd6', { map: rep(sandTex, 1, 1) }); sandM.map.repeat.set(1 / 6, 1 / 6);
  const GL = onGround(-0.2, o.horizon), GR = onGround(1.2, o.horizon), NL = onGround(-0.2, 1.3), NR = onGround(1.2, 1.3);
  const ground = new T.Mesh(shape([GL, GR, NR, NL], 0), sandM); scene.add(ground); ink(ground, nid());
  ground.geometry.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 2; });
  const POND = blob(-17, 13.5, 13.5, 8.5, 48, 0.2, 7);
  const SHORE = POND.map((p) => [(p[0] + 17) * 1.1 - 17, (p[1] - 13.5) * 1.12 + 13.5]);
  const shoreM = mat('#d9ceb2'); const sh = new T.Mesh(shape(SHORE, 0.02), shoreM); garden.add(sh); ink(sh, nid());
  const waterM = mat('#ffffff', { map: waterTex }); waterTex.repeat.set(1, 1);
  const water = new T.Mesh(shape(POND, 0.05), waterM); garden.add(water); ink(water, nid());
  /* 洲浜の石（池のふち） */
  const iwaM = mat('#8a8274'), iwaM2 = mat('#6f6a60');
  function rock(x, z, s, seed) {
    const r = K.rng(seed), g = new T.IcosahedronGeometry(1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 0.75 + r() * 0.4; p.setXYZ(i, p.getX(i) * k, Math.max(-0.2, p.getY(i)) * k, p.getZ(i) * k); }
    g.computeVertexNormals();
    const o = new T.Mesh(g, r() < 0.5 ? iwaM : iwaM2); o.scale.set(s, s * 0.62, s * 0.85); o.position.set(x, s * 0.12, z); o.rotation.y = r() * 6; garden.add(o); return ink(o, nid());
  }
  POND.forEach((p, i) => { if (i % 4 === 1) { const a = Math.atan2(p[1] - 13.5, p[0] + 17); rock(p[0] + Math.cos(a) * 0.4, p[1] + Math.sin(a) * 0.4, 0.4 + R() * 0.5, i + 100); } });
  /* 中島（苔と松） */
  const ISLE = blob(-20.5, 15.5, 4.2, 2.6, 28, 0.25, 21);
  const isle = new T.Mesh(shape(ISLE, 0.16), mat('#9aa36a')); garden.add(isle); ink(isle, nid());
  const isleS = new T.Mesh(shape(ISLE.map((p) => [(p[0] + 20.5) * 1.12 - 20.5, (p[1] - 15.5) * 1.14 + 15.5]), 0.1), mat('#d8cfb0')); garden.add(isleS); ink(isleS, nid());
  rock(-22.6, 14.6, 0.8, 301); rock(-18.2, 17.2, 0.6, 302); rock(-17.4, 14.8, 0.45, 303);
  /* 反橋：南庭の白砂から中島へ。朱の欄干と擬宝珠 */
  (function () {
    const a = new T.Vector3(-9.2, 0.1, 13.4), b = new T.Vector3(-16.8, 0.2, 15.0), id = nid(), N = 18, Wd = 1.4, rise = 1.5;
    const dir = b.clone().sub(a), L = dir.length(), side = new T.Vector3(-dir.z, 0, dir.x).normalize();
    const pt = (t) => a.clone().lerp(b, t).add(new T.Vector3(0, Math.sin(t * PI) * rise, 0));
    const deck = mat('#c27a4a'), rail = M.kouran;
    for (let k = 0; k < N; k++) {
      const p0 = pt(k / N), p1 = pt((k + 1) / N), m = p0.clone().add(p1).multiplyScalar(0.5), seg = p1.clone().sub(p0);
      const o = new T.Mesh(new T.BoxGeometry(seg.length() + 0.02, 0.12, Wd), deck); o.position.copy(m);
      o.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), seg.clone().normalize()); garden.add(o); ink(o, id);
      [-1, 1].forEach((s) => {
        const q0 = p0.clone().addScaledVector(side, s * Wd / 2).add(new T.Vector3(0, 0.62, 0)), q1 = p1.clone().addScaledVector(side, s * Wd / 2).add(new T.Vector3(0, 0.62, 0));
        limb(garden, [q0.x, q0.y, q0.z], [q1.x, q1.y, q1.z], 0.045, 0.045, rail, id);
        if (k % 3 === 0) { const b0 = p0.clone().addScaledVector(side, s * Wd / 2); limb(garden, [b0.x, b0.y, b0.z], [q0.x, q0.y + 0.05, q0.z], 0.05, 0.05, rail, id); }
      });
    }
    [0, 1].forEach((t) => [-1, 1].forEach((s) => { const p = pt(t).addScaledVector(side, s * Wd / 2); cyl(garden, 0.07, 0.07, 0.85, rail, p.x, p.y, p.z, 8, id); const gb = new T.Mesh(new T.SphereGeometry(0.11, 10, 8), M.gibo); gb.scale.set(1, 1.35, 1); gb.position.set(p.x, p.y + 0.95, p.z); garden.add(gb); ink(gb, id); }));
    /* 橋脚 */
    for (let k = 3; k < N; k += 4) { const p = pt(k / N); [-1, 1].forEach((s) => { const q = p.clone().addScaledVector(side, s * Wd * 0.4); limb(garden, [q.x, 0, q.z], [q.x, q.y, q.z], 0.08, 0.08, mat('#5a3a2a'), id); }); }
  })();
  /* 遣水（寝殿の東から池へ） */
  (function () {
    const pts = [[18, 1.2], [13, 4.4], [9, 6.2], [5, 7.4], [1, 9.6], [-3.5, 10.2], [-8, 9.8], [-9.8, 9.2]], w = 0.8, poly = [];
    pts.forEach((p) => poly.push([p[0], p[1] - w / 2])); pts.slice().reverse().forEach((p) => poly.push([p[0], p[1] + w / 2]));
    const o = new T.Mesh(shape(poly, 0.04), waterM); garden.add(o); ink(o, nid());
    pts.forEach((p, i) => { if (i % 2) rock(p[0] + 0.6, p[1] + 0.6, 0.3, 500 + i); else rock(p[0] - 0.3, p[1] - 0.7, 0.25, 520 + i); });
  })();

  /* ======== 草木 ======== */
  const blossoms = [];                  // [x,y,z,大きさ,色]
  const bark = mat('#4a3730'), bark2 = mat('#5a463a');
  function sakura(x, z, s, seed, lean, opts) {
    opts = opts || {};
    const r = K.rng(seed), tips = [];
    function grow(a, dir, len, rad, depth) {
      const b = [a[0] + dir[0] * len, a[1] + dir[1] * len, a[2] + dir[2] * len];
      limb(scene, a, b, rad, rad * 0.68, depth > 2 ? bark : bark2, 0);
      if (depth >= (opts.depth || 5)) { tips.push(b); return; }
      if (depth >= 2) tips.push(b);
      const n = depth < 2 ? 2 + (r() < 0.5 ? 1 : 0) : 2;
      for (let k = 0; k < n; k++) {
        const ang = r() * PI * 2, spread = 0.5 + r() * 0.45;
        let d = [dir[0] + Math.cos(ang) * spread, dir[1] * (0.75 + r() * 0.2) + (depth > 1 ? -0.05 : 0.15), dir[2] + Math.sin(ang) * spread];
        const l = Math.hypot(d[0], d[1], d[2]); d = d.map((v) => v / l);
        grow(b, d, len * (0.68 + r() * 0.15), rad * 0.68, depth + 1);
      }
    }
    const lx = lean ? lean[0] : 0, lz = lean ? lean[1] : 0, l0 = Math.hypot(lx, 1, lz);
    grow([x, 0, z], [lx / l0, 1 / l0, lz / l0], 3.6 * s, 0.34 * s, 0);
    tips.forEach((t) => {
      const n = Math.round((opts.dens || 46) * s);
      for (let k = 0; k < n; k++) {
        const u = r(), v = r(), w = r(), rr = 1.25 * s * Math.cbrt(u), th = v * PI * 2, ph = Math.acos(2 * w - 1);
        const px = t[0] + rr * Math.sin(ph) * Math.cos(th) * 1.25, py = t[1] + rr * Math.cos(ph) * 0.55 + 0.25 * s, pz = t[2] + rr * Math.sin(ph) * Math.sin(th) * 1.25;
        const hgt = (py - t[1]) / (1.25 * s), tone = r();
        blossoms.push([px, py, pz, tone, hgt]);
      }
    });
  }
  function pine(x, z, s, seed, lean) {
    const r = K.rng(seed), needle = mat('#3e5c45'), needle2 = mat('#4f6f50');
    let p = [x, 0, z], d = [lean || 0.25, 1, 0.1];
    const pts = [p];
    for (let k = 0; k < 4; k++) { const l = Math.hypot(d[0], d[1], d[2]); const q = [p[0] + d[0] / l * 1.4 * s, p[1] + d[1] / l * 1.4 * s, p[2] + d[2] / l * 1.4 * s]; limb(scene, p, q, (0.28 - k * 0.05) * s, (0.23 - k * 0.05) * s, bark, 0); p = q; pts.push(p); d = [d[0] + (r() - 0.5) * 0.9, 1, d[2] + (r() - 0.5) * 0.5]; }
    pts.slice(1).forEach((q, k) => {
      const n = k === pts.length - 2 ? 1 : 2;
      for (let j = 0; j < n; j++) {
        const a = r() * PI * 2, L = (1.2 + r() * 0.9) * s * (1 - k * 0.15), e = [q[0] + Math.cos(a) * L, q[1] + 0.2 * s, q[2] + Math.sin(a) * L];
        limb(scene, q, e, 0.09 * s, 0.05 * s, bark, 0);
        const pad = new T.Mesh(new T.SphereGeometry(1, 16, 10), (j + k) % 2 ? needle : needle2);
        pad.scale.set((0.95 + r() * 0.4) * s, 0.28 * s, (0.75 + r() * 0.3) * s); pad.position.set(e[0], e[1] + 0.12 * s, e[2]); scene.add(pad); ink(pad, nid());
      }
    });
    const top = new T.Mesh(new T.SphereGeometry(1, 16, 10), needle2); top.scale.set(1.0 * s, 0.32 * s, 0.85 * s); top.position.set(p[0], p[1] + 0.2 * s, p[2]); scene.add(top); ink(top, nid());
  }
  const willowStr = [];
  function willow(x, z, s, seed) {
    const r = K.rng(seed);
    const top = [x + 0.5 * s, 4.0 * s, z];
    limb(scene, [x, 0, z], [x + 0.25 * s, 2.2 * s, z], 0.26 * s, 0.19 * s, bark, 0);
    limb(scene, [x + 0.25 * s, 2.2 * s, z], top, 0.19 * s, 0.1 * s, bark, 0);
    for (let k = 0; k < 220; k++) {
      const a = r() * PI * 2, rr = (0.2 + Math.sqrt(r()) * 2.1) * s, x0 = top[0] + Math.cos(a) * rr, z0 = top[2] + Math.sin(a) * rr;
      const y0 = top[1] + 0.7 * s - (rr / s) * (rr / s) * 0.22 * s, len = (1.6 + r() * 2.6) * s * (0.6 + rr / s * 0.25);
      willowStr.push([x0, y0, z0, len, Math.cos(a) * rr * 0.12, Math.sin(a) * rr * 0.12]);
    }
  }
  /* 配置：左手前に大きな桜（月にかかる）、寝殿の階のそばに桜（左近の桜のこころ）、池の向こうに桜と柳、中島に松 */
  const ox = o.pond[0] + 17, oz = o.pond[1] - 13.5;
  sakura(o.bigSakura[0], o.bigSakura[1], 1.25, 11, [-0.3, 0.2], { dens: 52 });
  sakura(-15.5, -3.0, 0.7, 53, [0.05, -0.1], { dens: 60 });
  sakura(13.0, 11.5, 0.75, 41, [0.1, 0.05], { dens: 60 });
  sakura(4.5, -8.5, 0.7, 77, [0, -0.1], { dens: 60 });
  pine(-21.5 + ox, 15.2 + oz, 1.2, 61, 0.35); pine(-19.4 + ox, 16.2 + oz, 0.8, 62, -0.2);
  pine(11, -7.2, 0.9, 63, 0.2); pine(-4.5, -7.6, 0.8, 64, -0.1);

  /* 散り敷いた花びら（木の下の白砂）と、池の花筏 */
  const fallen = [];
  [[o.bigSakura[0], o.bigSakura[1], 5], [13, 11.5, 4], [-15.5, -3, 3], [-5, 9, 6]].forEach((t, i) => {
    const r = K.rng(900 + i); for (let k = 0; k < 420; k++) { const a = r() * PI * 2, d = Math.pow(r(), 0.7) * t[2] * 1.5; fallen.push([t[0] + Math.cos(a) * d * 1.3, 0.03, t[1] + Math.sin(a) * d, r(), 0]); }
  });
  (function () {
    const r = K.rng(950), P0 = o.pond;
    [[-3.5, 13.6, 0.4], [-14.5, 19.5, 1.3], [-7, 21.5, 2.6], [-17, 13.2, 0.2], [0.5, 18.5, 1.9]].forEach((f) => {   // 花筏：ゆるく曲がった花びらの帯
      for (let j = 0; j < 150; j++) {
        const t = (r() - 0.5) * 5, bend = t * t * 0.08, w = (r() + r() + r() - 1.5) * 0.45 * (1 - Math.abs(t) / 2.8);
        fallen.push([f[0] + Math.cos(f[2]) * t - Math.sin(f[2]) * (w + bend), 0.07, f[1] + Math.sin(f[2]) * t + Math.cos(f[2]) * (w + bend), r(), 0]);
      }
    });
  })();
  /* 山吹（遣水のほとり）と前栽の小さな茂み */
  const yama = [], leafy = [];
  [[12.8, 8.9], [8.4, 11.4], [4.0, 14.5], [-4.4, 5.6], [4.8, 5.8]].forEach((p, i) => {
    const r = K.rng(970 + i), gx = p[0], gz = p[1];
    for (let k = 0; k < 260; k++) { const a = r() * PI * 2, d = Math.sqrt(r()) * 1.1, h = Math.sqrt(Math.max(0, 1 - d * d / 1.3)) * 0.9 * r(); (r() < 0.45 ? yama : leafy).push([gx + Math.cos(a) * d * 1.3, 0.1 + h, gz + Math.sin(a) * d * 0.9, r(), 0]); }
  });
  /* 桜の花（点の雲）：色は胡粉・薄桜・桜。上は明るく、下は少し濃く */
  function addPoints(list, size, colorFn, mapTex) {
    const pos = new Float32Array(list.length * 3), cl = new Float32Array(list.length * 3), c = new T.Color();
    list.forEach((b, i) => { pos[i * 3] = b[0]; pos[i * 3 + 1] = b[1]; pos[i * 3 + 2] = b[2]; colorFn(b, c); cl[i * 3] = c.r; cl[i * 3 + 1] = c.g; cl[i * 3 + 2] = c.b; });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(cl, 3));
    const m = new T.PointsMaterial({ size: size, map: mapTex, vertexColors: true, alphaTest: 0.5, sizeAttenuation: false });
    const p = new T.Points(g, m); p.userData.points = true; scene.add(p); return p;
  }
  const PINK = ['#fff8f6', '#fbe4e8', '#f6cdd6', '#f0b6c4', '#e59bb0'].map(col);
  const sizes = [11, 15, 20];
  sizes.forEach((sz, si) => {
    const part = blossoms.filter((b, i) => i % sizes.length === si);
    addPoints(part, sz * SS, (b, c) => {
      const k = Math.max(0, Math.min(4, Math.round((1 - (b[4] + 1) / 2) * 3 + b[3] * 1.6)));
      c.copy(PINK[k]);
    }, dabTex);
  });
  /* 柳の糸：細い点を連ねる */
  (function () {
    const pts = [];
    willowStr.forEach((w) => { const n = Math.round(w[3] / 0.05); for (let k = 0; k < n; k++) { const t = k / n; pts.push([w[0] + w[4] * Math.sin(t * 1.6), w[1] - w[3] * t, w[2] + w[5] * Math.sin(t * 1.6), t]); } });
    addPoints(pts, 2.4 * SS, (b, c) => { c.copy(col(b[3] > 0.55 ? '#c9d99c' : b[3] > 0.25 ? '#b0c886' : '#94b273')); }, dotTex);
  })();

  addPoints(fallen, 6 * SS, (b, c) => { c.copy(PINK[1 + Math.floor(b[3] * 3)]); }, dabTex);
  addPoints(leafy, 7 * SS, (b, c) => { c.copy(col(b[3] < 0.5 ? '#6f9160' : '#88a86c')); }, dotTex);
  addPoints(yama, 7 * SS, (b, c) => { c.copy(col(b[3] < 0.5 ? '#f0c040' : '#f6d66a')); }, dabTex);
  /* 灯：ともしびの暈（足し算の光） */
  const glowTex = ctex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 1, 32, 32, 32); gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.25, 'rgba(255,200,120,.6)'); gr.addColorStop(1, 'rgba(255,160,80,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
  lamps.forEach((p) => {
    const s = new T.Sprite(new T.SpriteMaterial({ map: glowTex, blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); s.scale.set(1.6, 1.6, 1); s.position.set(p[0], p[1], p[2]); s.userData.glow = true; scene.add(s);
    const L = new T.PointLight(0xffb070, 0.9, 7, 2); L.position.set(p[0], p[1] + 0.1, p[2]); scene.add(L);
  });

  /* ---------- 光：夕月夜（空の藤色と、西の残照、室内の灯） ---------- */
  scene.add(new T.HemisphereLight(0xd9d3ee, 0xe9d6b8, 0.78));
  const sun = new T.DirectionalLight(0xffe2c4, 0.55); sun.position.set(-30, 26, 18); scene.add(sun);
  const fill = new T.DirectionalLight(0xb8c4ff, 0.18); fill.position.set(20, 30, -10); scene.add(fill);
  const dOf = (q) => new T.Vector3(q[0], 0, q[1]).sub(cam.position).dot(fwd), DH = Math.min(dOf(GL), dOf(GR));
  scene.fog = new T.Fog(new T.Color(o.fog).convertSRGBToLinear(), DH - o.fogSpan, DH + 1);

  log.push('寝殿 西南 ' + proj(FX0, FL, ZSN) + ' 東南 ' + proj(FX1, FL, ZSN) + ' 西北 ' + proj(X0, FL, ZN) + ' 東北 ' + proj(X1, FL, ZN));
  log.push('池 ' + proj(o.pond[0], 0, o.pond[1]) + ' 左の桜 ' + proj(o.bigSakura[0], 0, o.bigSakura[1]));
  const cv = document.createElement('canvas'); cv.width = RW; cv.height = RH;
  const rd = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
  rd.setPixelRatio(1); rd.setSize(RW, RH, false); rd.outputEncoding = T.sRGBEncoding; rd.setClearColor(0x000000, 0);
  rd.render(scene, cam);
  const colorC = document.createElement('canvas'); colorC.width = RW; colorC.height = RH; colorC.getContext('2d').drawImage(cv, 0, 0);

  /* ---------- 墨の輪郭：法線・奥行き・部品の境から線を拾う ---------- */
  const rt = new T.WebGLRenderTarget(RW, RH, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, format: T.RGBAFormat, type: T.UnsignedByteType });
  function pass(kind) {
    const saved = [];
    scene.traverse((ob) => {
      if (ob.isMesh || ob.isPoints || ob.isSprite) {
        saved.push([ob, ob.material, ob.visible]);
        if (ob.isSprite || ob.userData.glow) { ob.visible = false; return; }
        if (ob.isPoints) {
          if (kind === 'n') ob.material = new T.PointsMaterial({ size: ob.material.size, map: ob.material.map, alphaTest: 0.5, color: 0x000000, sizeAttenuation: false });
          else ob.visible = false;
          return;
        }
        if (kind === 'n') ob.material = NRM;
        else if (kind === 'd') ob.material = DEP;
        else { const id = ob.userData.ink || 0; ob.material = new T.MeshBasicMaterial({ color: new T.Color((id & 255) / 255, ((id >> 8) & 255) / 255, ob.userData.ink ? 1 : 0), side: T.DoubleSide }); }
      }
    });
    const fog = scene.fog; scene.fog = null;
    rd.setRenderTarget(rt); rd.setClearColor(0x000000, 0); rd.clear(); rd.render(scene, cam);
    const buf = new Uint8Array(RW * RH * 4); rd.readRenderTargetPixels(rt, 0, 0, RW, RH, buf); rd.setRenderTarget(null);
    scene.fog = fog;
    saved.forEach((s) => { s[0].material = s[1]; s[0].visible = s[2]; });
    return buf;
  }
  const NRM = new T.MeshNormalMaterial({ side: T.DoubleSide });
  const DEP = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide });
  const bn = pass('n'), bd = pass('d'), bi = pass('i');
  const depth = new Float32Array(RW * RH);
  for (let i = 0; i < RW * RH; i++) { const j = i * 4; depth[i] = (bd[j] / 255 / 16777216 + bd[j + 1] / 255 / 65536 + bd[j + 2] / 255 / 256 + bd[j + 3] / 255) * 255 / 256 * (cam.far - cam.near); }
  const inkC = document.createElement('canvas'); inkC.width = RW; inkC.height = RH;
  const ictx = inkC.getContext('2d'), inkD = ictx.createImageData(RW, RH), id8 = inkD.data;
  const st = Math.max(1, Math.round(SS * 0.9));
  for (let y = st; y < RH - st; y++) {
    for (let x = st; x < RW - st; x++) {
      const i = y * RW + x, j = i * 4;      // 読み出しは上下が逆
      const a0 = bn[j + 3];
      if (a0 && !bn[j] && !bn[j + 1] && !bn[j + 2]) continue;                 // 花の上には線を引かない
      let e = 0;
      for (const [dx, dy] of [[st, 0], [0, st], [st, st], [-st, st]]) {
        const k = (y + dy) * RW + (x + dx), kk = k * 4, a1 = bn[kk + 3];
        if (a1 && !bn[kk] && !bn[kk + 1] && !bn[kk + 2]) continue;
        if (!a0 && !a1) continue;
        if (!a0 || !a1) { e = Math.max(e, 0.9); continue; }
        const n0x = bn[j] / 127.5 - 1, n0y = bn[j + 1] / 127.5 - 1, n0z = bn[j + 2] / 127.5 - 1, n1x = bn[kk] / 127.5 - 1, n1y = bn[kk + 1] / 127.5 - 1, n1z = bn[kk + 2] / 127.5 - 1;
        const dot = n0x * n1x + n0y * n1y + n0z * n1z; if (dot < 0.82) e = Math.max(e, Math.min(1, (0.82 - dot) * 3 + 0.45));
        const dz = Math.abs(depth[i] - depth[k]); if (dz > 0.35) e = Math.max(e, Math.min(1, 0.5 + (dz - 0.35) * 0.4));
        if (bi[j + 2] && bi[kk + 2] && (bi[j] !== bi[kk] || bi[j + 1] !== bi[kk + 1])) e = Math.max(e, 0.7);
      }
      if (e > 0) { const q = ((RH - 1 - y) * RW + x) * 4; id8[q] = 52; id8[q + 1] = 36; id8[q + 2] = 30; id8[q + 3] = Math.min(255, e * 200); }
    }
  }
  ictx.putImageData(inkD, 0, 0);

  /* ======== 2D：空・月・遠山・3D・霞・金雲・砂子・花びら・料紙 ======== */
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const g = out.getContext('2d');
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  const r2 = K.rng(99);
  const HZ = o.horizon * H;
  /* 空 */
  const sky = g.createLinearGradient(0, 0, 0, HZ);
  sky.addColorStop(0, '#26305e'); sky.addColorStop(0.35, '#4b4f8a'); sky.addColorStop(0.62, '#8f7fae'); sky.addColorStop(0.85, '#d6aab5'); sky.addColorStop(1, o.fog);
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  /* 月と暈 */
  const MX = o.moon[0] * W, MY = o.moon[1] * H, MR = o.moon[2] * H;
  let gr = g.createRadialGradient(MX, MY, MR * 0.8, MX, MY, MR * 5);
  gr.addColorStop(0, 'rgba(255,246,222,.55)'); gr.addColorStop(0.3, 'rgba(240,226,220,.18)'); gr.addColorStop(1, 'rgba(240,226,220,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  gr = g.createRadialGradient(MX - MR * 0.3, MY - MR * 0.3, MR * 0.1, MX, MY, MR);
  gr.addColorStop(0, '#fffdf4'); gr.addColorStop(0.7, '#fbf1d6'); gr.addColorStop(1, '#efdcb4');
  g.fillStyle = gr; g.beginPath(); g.arc(MX, MY, MR, 0, PI * 2); g.fill();
  g.save(); g.beginPath(); g.arc(MX, MY, MR, 0, PI * 2); g.clip();
  for (let i = 0; i < 7; i++) { g.fillStyle = 'rgba(214,198,168,' + (0.03 + r2() * 0.04) + ')'; g.beginPath(); g.ellipse(MX + (r2() - 0.5) * MR * 1.2, MY + (r2() - 0.5) * MR * 1.2, MR * (0.15 + r2() * 0.25), MR * (0.1 + r2() * 0.2), r2() * 3, 0, PI * 2); g.fill(); }
  g.restore();
  g.strokeStyle = 'rgba(255,250,230,.6)'; g.lineWidth = 2; g.beginPath(); g.arc(MX, MY, MR + 1, 0, PI * 2); g.stroke();
  /* 遠山：緑青と群青を薄く、裾は霞へ */
  function hills(y, amp, colA, colB, seed, alpha) {
    const r = K.rng(seed); g.save(); g.globalAlpha = alpha;
    let x = -100; const pts = [];
    while (x < W + 200) { const w = 260 + r() * 340; pts.push([x, x + w / 2, x + w, y - amp * (0.5 + r() * 0.6)]); x += w * (0.55 + r() * 0.2); }
    pts.forEach((p) => {
      const gg = g.createLinearGradient(0, p[3], 0, y + 40); gg.addColorStop(0, colA); gg.addColorStop(1, colB);
      g.fillStyle = gg; g.beginPath(); g.moveTo(p[0], y + 60); g.bezierCurveTo(p[0] + (p[1] - p[0]) * 0.4, p[3] + amp * 0.3, p[1] - (p[1] - p[0]) * 0.3, p[3], p[1], p[3]);
      g.bezierCurveTo(p[1] + (p[2] - p[1]) * 0.3, p[3], p[2] - (p[2] - p[1]) * 0.4, p[3] + amp * 0.3, p[2], y + 60); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(60,60,80,.25)'; g.lineWidth = 1.5; g.stroke();
    });
    g.restore();
  }
  hills(HZ - 10, 90, '#7d86a8', 'rgba(214,190,200,0)', 3, 0.55);
  hills(HZ + 10, 60, '#6f8f8a', 'rgba(220,200,200,0)', 4, 0.5);
  /* 3D と墨線 */
  (function () {
    const c = colorC.getContext('2d'), gg = c.createLinearGradient(0, RH * o.horizon, 0, RH);
    gg.addColorStop(0, 'rgba(196,178,214,.3)'); gg.addColorStop(0.5, 'rgba(222,206,222,.16)'); gg.addColorStop(1, 'rgba(240,228,226,.06)');
    c.globalCompositeOperation = 'multiply'; c.fillStyle = gg; c.fillRect(0, 0, RW, RH);
    c.globalCompositeOperation = 'destination-in'; c.drawImage(cv, 0, 0); c.globalCompositeOperation = 'source-over';
  })();
  g.drawImage(colorC, 0, 0, W, H);
  g.save(); g.filter = 'blur(' + (0.35 * SS) + 'px)'; g.globalAlpha = 0.9; g.drawImage(inkC, 0, 0, W, H); g.restore();
  /* 池に映る月：縦に長い淡い光と、横に揺れる光の筋 */
  (function () {
    const x = o.reflect[0] * W, y = o.reflect[1] * H, rw = MR * 0.9, rh = MR * 2.2;
    g.save(); g.globalCompositeOperation = 'screen';
    g.translate(x, y); g.scale(1, rh / rw);
    const gg = g.createRadialGradient(0, 0, 1, 0, 0, rw); gg.addColorStop(0, 'rgba(255,246,214,.55)'); gg.addColorStop(1, 'rgba(255,246,214,0)');
    g.fillStyle = gg; g.beginPath(); g.arc(0, 0, rw, 0, PI * 2); g.fill(); g.restore();
    g.save(); g.globalCompositeOperation = 'screen'; g.lineCap = 'round';
    for (let k = -3; k <= 3; k++) {
      const ww = rw * (1 - Math.abs(k) / 4.5) * (0.35 + r2() * 0.35), yy = y + k * rh * 0.26 + (r2() - 0.5) * 8, xx = x + (r2() - 0.5) * rw * 0.5;
      g.strokeStyle = 'rgba(255,248,222,' + (0.22 + r2() * 0.2) + ')'; g.lineWidth = 1.5 + r2() * 1.5;
      g.beginPath(); g.moveTo(xx - ww, yy); g.quadraticCurveTo(xx, yy - 4, xx + ww, yy); g.stroke();
    }
    g.restore();
  })();

  /* 金雲（すやり霞）：端の丸い帯を重ね、箔足（金箔の継ぎ目）・砂子・切箔をのせる */
  function cloudPath(c, bands) {
    c.beginPath();
    bands.forEach((b, bi) => {
      const [x, y, w, h] = b, rr = h / 2, rq = K.rng(Math.round(x * 7 + y * 13 + bi * 101)), step = h * 2.2;
      c.moveTo(x + rr, y);
      for (let u = x + rr; u < x + w - rr - step * 0.5; u += step) { const e = Math.min(u + step, x + w - rr); c.quadraticCurveTo((u + e) / 2, y - h * (0.06 + rq() * 0.16), e, y); }
      c.lineTo(x + w - rr, y); c.arc(x + w - rr, y + rr, rr, -PI / 2, PI / 2);
      for (let u = x + w - rr; u > x + rr + step * 0.5; u -= step) { const e = Math.max(u - step, x + rr); c.quadraticCurveTo((u + e) / 2, y + h + h * (0.03 + rq() * 0.1), e, y + h); }
      c.lineTo(x + rr, y + h); c.arc(x + rr, y + rr, rr, PI / 2, PI * 1.5); c.closePath();
    });
  }
  function kinun(bands, alpha) {
    const L = document.createElement('canvas'); L.width = W; L.height = H; const c = L.getContext('2d');
    cloudPath(c, bands);
    const ys = bands.map((b) => b[1]), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, bands.map((b) => b[1] + b[3]));
    const gg = c.createLinearGradient(0, y0, 0, y1); gg.addColorStop(0, '#f1dc9a'); gg.addColorStop(0.5, '#dcbc6a'); gg.addColorStop(1, '#c9a04a');
    c.fillStyle = gg; c.fill();
    c.save(); c.clip();
    /* 箔足：四角い箔の継ぎ目と、箔ごとの色の揺らぎ */
    const S = 46, rr = K.rng(bands.length * 31 + Math.round(y0));
    for (let y = Math.floor(y0 / S) * S; y < y1; y += S) for (let x = 0; x < W; x += S) {
      const ox = (Math.floor(y / S) % 2) * S / 2;
      c.fillStyle = rr() < 0.5 ? 'rgba(255,240,190,' + (0.08 + rr() * 0.12) + ')' : 'rgba(160,120,40,' + (0.05 + rr() * 0.08) + ')';
      c.fillRect(x + ox, y, S, S);
      c.strokeStyle = 'rgba(150,112,40,.11)'; c.lineWidth = 1; c.strokeRect(x + ox + 0.5, y + 0.5, S, S);
    }
    /* 金の上の光 */
    const sh = c.createLinearGradient(0, y0, W, y1); sh.addColorStop(0, 'rgba(255,250,220,0)'); sh.addColorStop(0.45, 'rgba(255,250,220,.25)'); sh.addColorStop(0.55, 'rgba(255,250,220,.05)'); sh.addColorStop(1, 'rgba(255,250,220,0)');
    c.fillStyle = sh; c.fillRect(0, y0, W, y1 - y0);
    c.restore();
    cloudPath(c, bands); c.strokeStyle = 'rgba(150,108,40,.6)'; c.lineWidth = 1.6; c.stroke();
    /* 縁の外にこぼれる砂子 */
    bands.forEach((b) => {
      for (let i = 0; i < b[2] / 6; i++) {
        const x = b[0] + rr() * b[2], up = rr() < 0.5, y = up ? b[1] - Math.pow(rr(), 2) * 40 : b[1] + b[3] + Math.pow(rr(), 2) * 40, s = 0.8 + rr() * 2.2;
        c.fillStyle = 'rgba(' + (230 + rr() * 25 | 0) + ',' + (195 + rr() * 30 | 0) + ',' + (110 + rr() * 40 | 0) + ',' + (0.5 + rr() * 0.5) + ')'; c.fillRect(x, y, s, s);
      }
    });
    g.save(); g.globalAlpha = alpha == null ? 1 : alpha; g.shadowColor = 'rgba(80,50,20,.25)'; g.shadowBlur = 10; g.shadowOffsetY = 3; g.drawImage(L, 0, 0); g.restore();
  }
  /* 白い霞（地平と画面の下） */
  function haze(y, h, a, x0, x1) {
    const gg = g.createLinearGradient(0, y - h, 0, y + h); gg.addColorStop(0, 'rgba(244,236,226,0)'); gg.addColorStop(0.5, 'rgba(244,236,226,' + a + ')'); gg.addColorStop(1, 'rgba(244,236,226,0)');
    g.fillStyle = gg; g.fillRect(x0 == null ? 0 : x0, y - h, (x1 == null ? W : x1) - (x0 == null ? 0 : x0), h * 2);
  }
  haze(HZ + 6, 46, 0.75); haze(HZ + 40, 90, 0.35);
  /* 中ほどの霞：細長い白い雲を幾筋か（吹抜屋台の奥をぼかし、題の後ろを静かにする） */
  [[0.18, 0.31, 0.3, 0.035, 0.4], [0.5, 0.34, 0.22, 0.03, 0.3], [0.08, 0.42, 0.2, 0.03, 0.25], [0.86, 0.3, 0.2, 0.03, 0.3]].forEach((m) => {
    g.save(); g.translate(m[0] * W, m[1] * H); g.scale(1, m[3] / m[2]);
    const gg = g.createRadialGradient(0, 0, 0, 0, 0, m[2] * W); gg.addColorStop(0, 'rgba(248,242,236,' + m[4] + ')'); gg.addColorStop(0.6, 'rgba(248,242,236,' + m[4] * 0.6 + ')'); gg.addColorStop(1, 'rgba(248,242,236,0)');
    g.fillStyle = gg; g.beginPath(); g.arc(0, 0, m[2] * W, 0, PI * 2); g.fill(); g.restore();
  });
  /* 地に撒いた砂子と切箔（下ほど濃く） */
  for (let i = 0; i < 1700; i++) {
    const y = HZ + Math.pow(r2(), 0.7) * (H - HZ), x = r2() * W, s = 0.8 + r2() * 2.2, k = (y - HZ) / (H - HZ);
    g.fillStyle = 'rgba(' + (220 + r2() * 30 | 0) + ',' + (180 + r2() * 35 | 0) + ',' + (90 + r2() * 50 | 0) + ',' + (0.2 + r2() * 0.45 * (0.4 + k)) + ')';
    if (r2() < 0.06) { g.save(); g.translate(x, y); g.rotate(r2() * PI); g.fillRect(-s * 1.6, -s * 1.6, s * 3.2, s * 3.2); g.restore(); } else g.fillRect(x, y, s, s);
  }
  o.clouds.forEach((cl) => kinun(cl.map((b) => [b[0] * W, b[1] * H, b[2] * W, b[3] * H])));

  /* 切箔・野毛・砂子を空と雲のまわりに */
  for (let i = 0; i < 260; i++) {
    const x = r2() * W, y = Math.pow(r2(), 1.6) * H * 0.45, s = 1 + r2() * 3;
    g.fillStyle = 'rgba(' + (225 + r2() * 30 | 0) + ',' + (190 + r2() * 30 | 0) + ',' + (100 + r2() * 50 | 0) + ',' + (0.25 + r2() * 0.5) + ')';
    if (r2() < 0.12) { g.save(); g.translate(x, y); g.rotate(r2() * PI); g.fillRect(-s * 2, -s * 2, s * 4, s * 4); g.restore(); }
    else if (r2() < 0.15) { g.save(); g.translate(x, y); g.rotate(r2() * PI); g.fillRect(-s * 6, -0.6, s * 12, 1.2); g.restore(); }
    else g.fillRect(x, y, s, s);
  }
  /* 散る花びら */
  function petal(x, y, s, a, c) { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.beginPath(); g.moveTo(0, -s); g.bezierCurveTo(s * 0.9, -s * 0.6, s * 0.7, s * 0.7, 0, s); g.bezierCurveTo(-s * 0.7, s * 0.7, -s * 0.9, -s * 0.6, 0, -s); g.fill(); g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.ellipse(-s * 0.1, -s * 0.2, s * 0.25, s * 0.45, 0, 0, PI * 2); g.fill(); g.restore(); }
  o.petals.forEach((pz) => { for (let i = 0; i < pz[4]; i++) { const x = (pz[0] + (r2() - 0.5) * pz[2]) * W, y = (pz[1] + (r2() - 0.5) * pz[3]) * H; petal(x, y, 3 + r2() * 4.5, r2() * PI * 2, 'rgba(' + (246 + r2() * 9 | 0) + ',' + (200 + r2() * 30 | 0) + ',' + (210 + r2() * 25 | 0) + ',' + (0.7 + r2() * 0.3) + ')'); } });

  /* 料紙：繊維と、ゆるやかなむら。色は少し黄みに寄せ、四隅を沈める */
  const P = document.createElement('canvas'); P.width = W; P.height = H; const pc = P.getContext('2d');
  pc.fillStyle = '#808080'; pc.fillRect(0, 0, W, H);
  const sm = document.createElement('canvas'); sm.width = 48; sm.height = 27; const sc = sm.getContext('2d');
  for (let y = 0; y < 27; y++) for (let x = 0; x < 48; x++) { const v = 128 + (r2() - 0.5) * 26 | 0; sc.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; sc.fillRect(x, y, 1, 1); }
  pc.save(); pc.filter = 'blur(30px)'; pc.drawImage(sm, -60, -60, W + 120, H + 120); pc.restore();
  for (let i = 0; i < 2600; i++) {
    const x = r2() * W, y = r2() * H, l = 6 + r2() * 22, a = r2() * PI;
    pc.strokeStyle = r2() < 0.55 ? 'rgba(255,255,255,' + (0.1 + r2() * 0.2) + ')' : 'rgba(40,30,20,' + (0.05 + r2() * 0.1) + ')';
    pc.lineWidth = 0.6 + r2() * 0.8; pc.beginPath(); pc.moveTo(x, y); pc.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (r2() - 0.5) * 6, y + Math.sin(a) * l * 0.5 + (r2() - 0.5) * 6, x + Math.cos(a) * l, y + Math.sin(a) * l); pc.stroke();
  }
  g.save(); g.globalCompositeOperation = 'soft-light'; g.globalAlpha = 0.55; g.drawImage(P, 0, 0); g.restore();
  g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgba(250,238,214,.18)'; g.fillRect(0, 0, W, H); g.restore();
  const vg = g.createRadialGradient(W / 2, H * 0.48, H * 0.45, W / 2, H * 0.5, H * 1.15); vg.addColorStop(0, 'rgba(60,36,30,0)'); vg.addColorStop(1, 'rgba(60,36,30,.32)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);

  const res = { log, png: o.png ? out.toDataURL('image/png') : null, webp: [] };
  for (const w of o.widths) {
    let c = out;
    if (w !== W) { c = document.createElement('canvas'); c.width = w; c.height = Math.round(H * w / W); const cc = c.getContext('2d'); cc.imageSmoothingQuality = 'high'; cc.drawImage(out, 0, 0, c.width, c.height); }
    for (const q of o.qs) res.webp.push({ w, q, d: c.toDataURL('image/webp', q) });
  }
  return res;
}
/* ======== ここまでブラウザーの中 ======== */

const SCENE = {
  az: 0.62, el: 0.62, viewH: 27, anchor: { p: [0, 1.15, -1.5], s: [0.66, 0.4] },
  pond: [-8.5, 16.5], bigSakura: [-21.5, 15],
  fog: '#e2c4c6', fogSpan: 6, horizon: 0.21,
  moon: [0.27, 0.1, 0.058], reflect: [0.36, 0.5],
  /* 金雲の帯 [x, y, 幅, 高さ]（絵の幅・高さに対する割合） */
  clouds: [
    [[-0.05, -0.02, 0.38, 0.06], [0.08, 0.035, 0.22, 0.04]],
    [[0.55, -0.015, 0.52, 0.055], [0.7, 0.035, 0.34, 0.045]],
    [[-0.06, 0.175, 0.24, 0.04], [0.02, 0.205, 0.17, 0.03]],
    [[0.7, 0.16, 0.4, 0.042], [0.77, 0.195, 0.3, 0.032]],
    [[0.78, 0.6, 0.3, 0.05], [0.86, 0.64, 0.2, 0.04]],
    [[-0.05, 0.9, 0.5, 0.06], [0.2, 0.94, 0.55, 0.07], [0.62, 0.9, 0.45, 0.055]]
  ],
  /* 散る花びら [中心x, 中心y, 幅, 高さ, 枚数] */
  petals: [[0.15, 0.3, 0.3, 0.4, 50], [0.5, 0.45, 0.25, 0.4, 30], [0.75, 0.25, 0.4, 0.3, 26]]
};

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    page.on('pageerror', (e) => console.error('pageerror:', e.message));
    page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
    await page.setContent('<!doctype html><meta charset="utf-8"><body></body>');
    for (const f of ['src/vendor/three.min.js', 'src/js/core.js', 'src/js/stage3d-kit.js']) await page.addScriptTag({ path: path.join(root, f) });
    const widths = [2400, 2160, 1920], qs = [0.86, 0.82, 0.78, 0.74, 0.7, 0.66, 0.62];
    const res = await page.evaluate(paint, Object.assign({ W, H, SS, png: !!PNG, widths, qs }, SCENE));
    res.log.forEach((l) => console.log('  ' + l));
    if (PNG) fs.writeFileSync(PNG, Buffer.from(res.png.split(',')[1], 'base64'));
    /* 150〜250KB に収まる、いちばん大きく・きれいなもの */
    const pick = res.webp.map((v) => ({ w: v.w, q: v.q, buf: Buffer.from(v.d.split(',')[1], 'base64') })).find((v) => v.buf.length <= 250 * 1024);
    if (!pick) throw new Error('250KB に収まりません');
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, pick.buf);
    const sha = require('node:crypto').createHash('sha256').update(pick.buf).digest('hex');
    console.log('✔ ' + path.relative(root, OUT) + '  ' + pick.w + '×' + Math.round(H * pick.w / W) + '  q' + pick.q + '  ' + Math.round(pick.buf.length / 1024) + 'KB  sha256 ' + sha);
  } finally { await browser.close(); }
})().catch((e) => { console.error('✖ ' + (e && e.stack || e)); process.exit(1); });
