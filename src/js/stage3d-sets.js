/* 3D 舞台の大道具 —— stage-spec.js の 9 つの舞台と、渡殿を渡る遊びの道。
 * 吹抜屋台：屋根と天井を外し、斜め上から室内を見下ろす。手前側の長押・壁は描かない（奥と左だけ）。
 * 座標：+X が見る人の右、+Z が手前、床が y=0、地面は y=-FH。1 間＝KEN。
 * 公開: GENJI.S3S = { build(stage, env, opt), walk(env, cfg), PLAN } */
(function (root) {
  'use strict';
  var G = root.GENJI, T = root.THREE, K = G && G.S3K;
  if (!T || !K || !K.ok) return;
  var S = G.S3S = {};
  var PI = Math.PI, KEN = 2.2, FH = 0.7, PH = 2.35, WA = K.WA;

  function M() {
    return M.c || (M.c = {
      ita: K.mat('#ffffff', { map: K.tex.ita(), rough: 0.70, bump: K.tex.ita(), bumpScale: 0.003 }), itaD: K.mat('#d8cdbd', { map: K.tex.ita(), rough: 0.76, bump: K.tex.ita(), bumpScale: 0.004 }),
      wood: K.mat('#d6b48a', { map: K.tex.hashira(), rough: 0.6 }), slab: K.mat('#a07a52', { map: K.tex.hashira(), rough: 0.8 }),
      hashira: K.mat('#b08458', { map: K.tex.hashira(), rough: 0.55, bump: K.tex.hashira(), bumpScale: 0.004 }), nageshi: K.mat('#9a704a', { map: K.tex.hashira(), rough: 0.6 }), kuro: K.mat(WA.kuro, { rough: 0.28 }), shita: K.mat('#3b2d24'),
      tatami: K.mat('#ffffff', { map: K.tex.tatami(), rough: 0.88, bump: K.tex.tatami(), bumpScale: 0.003 }), ungen: K.mat('#ffffff', { map: K.tex.ungen() }), kourai: K.mat('#ffffff', { map: K.tex.kourai() }),
      misu: K.mat('#ffffff', { map: K.tex.misu(), transparent: true, side: T.DoubleSide, depthWrite: false }),
      mokou: K.mat('#3d5a45'), shu: K.mat(WA.shu), kin: K.mat(WA.kin), kabe: K.mat(WA.kabe, { map: K.tex.nurikabe(), rough: 0.95, side: T.DoubleSide }),
      yamatoe: K.mat('#ffffff', { map: K.tex.yamatoe(), side: T.DoubleSide, rough: 0.5, metal: 0.12 }), koshi: K.mat('#ffffff', { map: K.tex.koshi(), side: T.DoubleSide }),
      hiwada: K.mat('#ffffff', { map: K.tex.hiwada(), rough: 0.9, bump: K.tex.hiwada(), bumpScale: 0.02 }), kinun: K.mat('#ffffff', { map: K.tex.kinun(), basic: true, transparent: true, depthWrite: false, fog: false }),
      kasumi: K.mat('#ffffff', { map: K.tex.kasumi(), basic: true, transparent: true, depthWrite: false, opacity: 0.8, fog: false }),
      kasumiN: K.mat('#5b6b93', { map: K.tex.kasumi(), basic: true, transparent: true, depthWrite: false, opacity: 0.3, fog: false }),   // 夜の霞：光らせず、藍にうすく
      miki: K.mat(WA.miki), iwa: K.mat(WA.iwa), yuki: K.mat(WA.yuki), mizu: K.mat(WA.mizu), shiba: K.mat('#7a6146'), take: K.mat(WA.take),
      flame: K.mat('#ffd9a0', { basic: true, map: K.tex.glow(), transparent: true, depthWrite: false, add: true, fog: false })
    });
  }
  S._reset = function () { M.c = null; if (CBOX) { CBOX.dispose(); CBOX = null; } };

  /* ---------- 小さな部品 ---------- */
  function floorTop(g, x0, z0, x1, z1, y, mat) { var w = x1 - x0, d = z1 - z0; return K.pl(g, w, d, mat || M().ita, (x0 + x1) / 2, y, (z0 + z1) / 2, w / 2.4, d / 2.4); }
  function slab(g, x0, z0, x1, z1, top, th) { K.bx(g, x1 - x0, th, z1 - z0, M().slab, (x0 + x1) / 2, top - th / 2 - 0.004, (z0 + z1) / 2); }
  /* 寄りのカメラが避ける物（柱・几帳・屏風）。舞台を作るたびに集め直す。{ x, z, r, top } */
  /* fade：寄りのとき手前にあれば消す物（柱・几帳・屏風・巻き上げた簾）。焼き固めずに残す。SOLID：消せない壁・垣の箱 [x0,y0,z0,x1,y1,z1] */
  var OCC = [], SOLID = [];
  function occ(x, z, r, top, bot, fade) { OCC.push({ x: x, z: z, r: r, top: top, bot: bot || -9, fade: fade || null }); }
  function solid(x0, y0, z0, x1, y1, z1) { SOLID.push([Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1)]); }
  function pillar(g, x, z, h, r, y) { var m = K.cy(g, r || 0.1, h || PH, M().hashira, x, y || 0, z, K.HQ ? 16 : 8); m.userData.dyn = true; occ(x, z, (r || 0.1) + 0.06, (y || 0) + (h || PH), 0, m); return m; }
  /* 面取りした角材（長押・高欄の横木）。断面は角を落とした四角、長さ方向が x */
  var CBOX = null;
  function cbox() {
    if (CBOX) return CBOX;
    var c = 0.14, sh = new T.Shape();
    sh.moveTo(-0.5 + c, -0.5); sh.lineTo(0.5 - c, -0.5); sh.lineTo(0.5, -0.5 + c); sh.lineTo(0.5, 0.5 - c); sh.lineTo(0.5 - c, 0.5); sh.lineTo(-0.5 + c, 0.5); sh.lineTo(-0.5, 0.5 - c); sh.lineTo(-0.5, -0.5 + c); sh.closePath();
    var g = new T.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false });
    g.translate(0, 0, -0.5); g.rotateY(PI / 2); g.computeVertexNormals();
    var uv = g.attributes.uv; for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
    g._gjShared = true; return (CBOX = g);
  }
  function beam(g, x0, z0, x1, z1, y, t, mat) {
    var dx = x1 - x0, dz = z1 - z0, L = Math.sqrt(dx * dx + dz * dz);
    if (!K.HQ) return K.bx(g, L, t || 0.14, t || 0.14, mat || M().nageshi, (x0 + x1) / 2, y, (z0 + z1) / 2, -Math.atan2(dz, dx));
    var m = new T.Mesh(cbox(), mat || M().nageshi); m.scale.set(L, t || 0.14, t || 0.14); m.rotation.y = -Math.atan2(dz, dx);
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
  }
  /* 置き畳（平安の畳は敷きつめず、座る所にだけ置く）。heri: 'kourai' | 'ungen' */
  function tatami(g, x, z, ry, heri, w, d, y) {
    w = w || 1.9; d = d || 0.95; y = y || 0;
    /* 畳は柱筋にそろえて置く（斜めに置くと浮いて傾いて見える）：向きを 90° 刻みに丸める */
    ry = Math.round((ry || 0) / (PI / 2)) * (PI / 2);
    var t = K.grp(g, x, y, z, ry), b = K.bx(t, w, 0.045, d, K.mat('#a39a62'), 0, 0.0225, 0);
    b.castShadow = false;
    K.pl(t, w, d - 0.14, M().tatami, 0, 0.046, 0, w * 3, d * 6);
    var hm = heri === 'ungen' ? M().ungen : M().kourai;
    K.pl(t, w, 0.08, hm, 0, 0.047, d / 2 - 0.04, w * 2.2, 1); K.pl(t, w, 0.08, hm, 0, 0.047, -d / 2 + 0.04, w * 2.2, 1);
    return t;
  }
  /* 茵（しとね）：畳の上に置く、錦の縁の敷物 */
  function shitone(g, x, z, col, y) {
    K.bx(g, 0.92, 0.035, 0.92, K.mat(col || '#7d4f9e'), x, (y || 0.06) + 0.018, z);
    K.bx(g, 0.7, 0.04, 0.7, K.mat('#efe6d0'), x, (y || 0.06) + 0.02, z);
  }
  /* 御簾：top から bottom まで垂らす。巻き上げた分は下端に巻き、上に帽額（もこう） */
  function misu(g, env, x, z, w, ry, bottom, top) {
    top = top || 2.05; bottom = bottom == null ? 0.05 : bottom;
    var m = K.grp(g, x, top, z, ry); m.userData.dyn = true;
    var h = top - bottom;
    /* 寄りのカメラが避ける帯（巻き上げた御簾も、垂らした御簾も） */
    var ox = Math.cos(ry || 0), oz = -Math.sin(ry || 0), nb = Math.max(2, Math.round(w / 0.4));
    for (var oi = 0; oi <= nb; oi++) { var f = oi / nb - 0.5; occ(x + ox * f * w, z + oz * f * w, 0.22, top + 0.05, bottom - 0.15, bottom > 0.25 ? m : null); }
    m.userData.roll = bottom > 0.25; m.userData.top = top; m.userData.bottom = bottom; m.userData.floor = 0.02;
    var p = new T.Mesh(K.G.vplane(), M().misu); p.scale.set(w, h, 1); p.position.y = -h / 2; p.renderOrder = 3; m.add(p);
    var uv = null;
    K.bx(m, w, 0.16, 0.02, M().mokou, 0, -0.08, 0.012, 0, false);
    if (bottom > 0.25) { var r = K.cy(m, Math.min(0.09, 0.03 + bottom * 0.03), w, K.mat('#c2ae66'), 0, 0, 0, 8, false); r.rotation.z = PI / 2; r.position.set(0, -h, 0); m.userData.maki = r; }
    m.userData.men = p;
    [-0.3, 0.3].forEach(function (f) { K.bx(m, 0.03, Math.min(0.5, h), 0.025, M().shu, f * w, -Math.min(0.5, h) / 2, 0.02, 0, false); });
    env.sway.push({ o: m, ax: 'x', amp: 0.006, ph: x + z });
    return m;
  }
  /* 垂らす長さを変える（簾を下ろす効果） */
  S.hangMisu = function (m, bottom) {
    var u = m.userData, h = u.top - bottom, k = Math.min(0.09, 0.03 + Math.max(0, bottom) * 0.03);
    u.men.scale.y = h; u.men.position.y = -h / 2;
    if (u.maki) { u.maki.position.y = -h; u.maki.scale.x = u.maki.scale.z = k; }
  };
  /* 几帳：土居・足・手（横木）に帷（かたびら）を垂らす */
  function kicho(g, env, x, z, ry, style, y) {
    var st = { fuyu: ['#faf2ed', '#a78ac5', '#735684'], beni: ['#fae1d4', '#b63736', '#ba843a'], ao: ['#f1f3ea', '#7fa58a', '#5a3d6e'], nibi: ['#e6e3dc', '#8c8a86', '#4a4640'] }[style || 'fuyu'];
    var k = K.grp(g, x, y || 0, z, ry), w = 1.3, h = 1.25; k.userData.dyn = true;
    occ(x - Math.cos(ry || 0) * 0.33, z + Math.sin(ry || 0) * 0.33, 0.36, (y || 0) + h, 0, k); occ(x + Math.cos(ry || 0) * 0.33, z - Math.sin(ry || 0) * 0.33, 0.36, (y || 0) + h, 0, k);
    K.bx(k, 0.5, 0.07, 0.22, M().kuro, 0, 0.035, 0);
    K.bx(k, 0.035, h, 0.035, M().kuro, -0.1, h / 2, 0); K.bx(k, 0.035, h, 0.035, M().kuro, 0.1, h / 2, 0);
    K.bx(k, w + 0.1, 0.035, 0.035, M().kuro, 0, h, 0);
    var cl = K.grp(k, 0, h, 0.012);  // 帷が静止したときも支柱の前面から離す cl.userData.dyn = true;
    var mat = K.mat('#ffffff', { map: K.tex.katabira(style || 'fuyu', st[0], st[1], st[2]), side: T.DoubleSide });
    for (var i = 0; i < 4; i++) { var p = new T.Mesh(K.G.vplane(), mat); p.scale.set(w / 4 - 0.01, h - 0.08, 1); p.position.set(-w / 2 + (i + 0.5) * w / 4, -(h - 0.08) / 2 - 0.01, 0.02); p.castShadow = true; cl.add(p); }
    env.sway.push({ o: cl, ax: 'x', amp: 0.012, ph: x * 2 + z, frontOnly: true });
    K.bake(k); return k;
  }
  /* 屏風 */
  function byobu(g, x, z, ry, n, h) {
    var b = K.grp(g, x, 0, z, ry), pw = 0.62, i; n = n || 4; h = h || 1.5; b.userData.dyn = true;
    for (i = 0; i < n; i++) { var ox = (i - (n - 1) / 2) * pw * 0.92; occ(x + Math.cos(ry || 0) * ox, z - Math.sin(ry || 0) * ox, 0.33, h, 0, b); }
    for (i = 0; i < n; i++) {
      var a = (i % 2 ? -1 : 1) * 0.42, p = K.vp(b, pw, h, M().yamatoe, (i - (n - 1) / 2) * pw * Math.cos(0.42), 0, (i % 2 ? 0 : 0) , a, 0.5, 1);
      p.castShadow = true; p.position.z = 0;
    }
    K.bake(b); return b;
  }
  /* 臥所：置き畳に衾の下敷き（臥す人の下に、舞台の外から足す） */
  S.bed = function (x, y, z, w, d) {
    var g = new T.Group(); g.position.set(x, y - 0.045, z);
    tatami(g, 0, 0, 0, 'kourai', w, d); K.bx(g, w - 0.28, 0.02, d - 0.26, K.mat('#e9e0cf'), 0, 0.052, 0);
    return K.bake(g);
  };
  /* 高欄 */
  function kouran(g, x0, z0, x1, z1, y) {
    var dx = x1 - x0, dz = z1 - z0, L = Math.sqrt(dx * dx + dz * dz), n = Math.max(1, Math.round(L / 1.5)), i;
    y = y || 0;
    for (i = 0; i <= n; i++) K.bx(g, 0.07, 0.72, 0.07, M().nageshi, x0 + dx * i / n, y + 0.36, z0 + dz * i / n);
    beam(g, x0, z0, x1, z1, y + 0.7, 0.07); beam(g, x0, z0, x1, z1, y + 0.42, 0.05); beam(g, x0, z0, x1, z1, y + 0.06, 0.08);
  }
  /* 灯台（夜・夕は灯をともす） */
  function toudai(g, env, x, z, y) {
    y = y || 0;
    if (!env.akari) env.akari = [x, y + 0.86, z];
    g = K.grp(g, 0, 0, 0); g.userData.dyn = true; occ(x, z, 0.13, y + 1.05, y, g);   /* 寄りの手前に立てば消す */
    K.cy(g, 0.11, 0.03, M().kuro, x, y, z, 10); K.cy(g, 0.014, 0.85, M().kuro, x, y, z, 6); K.cy(g, 0.08, 0.02, M().kuro, x, y + 0.85, z, 10);
    if (env.dark) {
      var f = new T.Sprite(new T.SpriteMaterial({ map: K.tex.glow(), color: 0xffc070, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
      f.position.set(x, y + 0.95, z); f.scale.set(0.7, 0.7, 1); f.renderOrder = 8; g.add(f);   /* 御簾（透ける板）より後に描く。先に描くと炎が消える */
      var h = new T.Mesh(K.G.sph(8, 6), K.mat('#fff0c0', { basic: true, fog: false })); h.scale.set(0.017, 0.045, 0.017); h.position.set(x, y + 0.915, z); g.add(h);
      env.lamps.push({ x: x, y: y + 1.0, z: z, s: f });
    }
    K.bake(g);
  }
  function night(env) { return env.light === 'night' || env.light === 'moon'; }
  /* 篝火：三本脚の鉄の籠に薪を燃やす。火は小さな錐と光の粒だけで描く */
  function kagaribi(g, env, x, z, y) {
    var k = K.grp(g, x, y, z), m = M(), i, a; k.userData.dyn = true; occ(x, z, 0.3, y + 1.7, y, k);
    for (i = 0; i < 3; i++) { a = i * PI * 2 / 3 + 0.4; var leg = K.cy(k, 0.018, 1.12, m.kuro, Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17, 6); leg.rotation.set(-Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3); }
    var iron = K.mat('#2a211c'), hot = K.mat('#ff7a22', { basic: true, fog: false }), core = K.mat('#ffd36a', { basic: true, fog: false });
    for (i = 0; i < 7; i++) { a = i * PI * 2 / 7; var bar = K.cy(k, 0.012, 0.3, iron, Math.cos(a) * 0.17, 1.0, Math.sin(a) * 0.17, 5); bar.rotation.set(Math.sin(a) * 0.32, 0, -Math.cos(a) * 0.32); }
    [[0.13, 1.01], [0.215, 1.28]].forEach(function (q) { var h = new T.Mesh(new T.TorusGeometry(q[0], 0.012, 5, 16), iron); h.rotation.x = PI / 2; h.position.y = q[1]; k.add(h); });
    for (i = 0; i < 4; i++) { var log = K.cy(k, 0.032, 0.36, K.mat('#4a2c1a'), 0, 1.06, 0, 6); log.rotation.set(1.15, i * 0.8, 0); }
    [[0, 0, 0.11, 0.5], [0.08, 0.04, 0.075, 0.34], [-0.08, -0.03, 0.08, 0.38], [0.01, -0.09, 0.07, 0.3]].forEach(function (q, j) {
      [[hot, 1], [core, 0.55]].forEach(function (c) { var f = new T.Mesh(new T.ConeGeometry(q[2] * c[1], q[3] * c[1], 7), c[0]); f.position.set(q[0], 1.18 + q[3] * c[1] / 2, q[1]); f.rotation.set(0.1 * (j % 2 ? 1 : -1), j, 0.12 * (j % 2 ? -1 : 1)); k.add(f); });
    });
    var s = new T.Sprite(new T.SpriteMaterial({ map: K.tex.glow(), color: 0xb8541c, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    s.position.set(x, y + 1.42, z); s.renderOrder = 8; g.add(s);
    env.lamps.push({ x: x, y: y + 1.5, z: z, s: s, k: 3.2 });
    var pool = K.pl(g, 3.6, 3.6, K.mat('#8a4a1c', { basic: true, map: K.tex.glow(), transparent: true, depthWrite: false, add: true, fog: false }), x, y + 0.035, z); pool.renderOrder = 3;   // 地と水への照り返し
    K.bake(k);
  }
  /* 遣水：点をなめらかに結ぶ細い流れ。岸の小石と、水の筋を添える */
  function yarimizu(g, env, pts, wd, y, seed) {
    var c = new T.CatmullRomCurve3(pts.map(function (p) { return new T.Vector3(p[0], 0, p[1]); })), r = K.rng(seed), n = env.low ? 36 : 60, i;
    function ribbon(w, h, off, mat, wave) {
      var m = new T.Mesh(K.surf(1, n, function (u, v, o) {
        var p = c.getPointAt(v), t = c.getTangentAt(v), q = (u - 0.5) * w * (wave ? 1 : 1 + 0.16 * Math.sin(v * 23) + 0.1 * Math.sin(v * 51)) + off + (wave ? 0.07 * Math.sin(v * 34 + off * 9) : 0);
        o[0] = p.x + t.z * q; o[1] = y + h; o[2] = p.z - t.x * q;
      }, false, true), mat); m.receiveShadow = !wave; g.add(m); return m;
    }
    ribbon(wd + 0.5, 0.012, 0, K.mat(cool(env, '#8d8468'), { side: T.DoubleSide }));
    ribbon(wd, 0.022, 0, K.mat('#33536b', { rough: 0.3, side: T.DoubleSide }));
    [-0.24, 0.02, 0.27].forEach(function (f) { ribbon(0.028, 0.03, f * wd, K.mat('#5d7f96', { basic: true, side: T.DoubleSide, transparent: true, opacity: 0.4, depthWrite: false }), true); });
    for (i = 0; i < 26; i++) { var v = (i + r()) / 26, p = c.getPointAt(v), t = c.getTangentAt(v), s = (i % 2 ? 1 : -1) * (wd / 2 + 0.1 + r() * 0.16); rock(g, p.x + t.z * s, y - 0.02, p.z - t.x * s, 0.1 + r() * 0.17); }
  }
  /* 金雲（すやり霞）：水平に寝かせた帯。斜め上から見ると絵巻の雲になる */
  function kinun(g, x, y, z, w, d, ry) {
    var p = K.pl(g, w, d, M().kinun, x, y, z); if (ry) p.rotation.y = ry; p.renderOrder = 6; p.receiveShadow = false; return p;
  }
  function kasumi(g, env, x, y, z, w, d) {
    var p = K.pl(null, w, d, night(env) ? M().kasumiN : M().kasumi, x, y, z); p.renderOrder = 7; p.receiveShadow = false; p.userData.dyn = true; g.add(p);
    env.drift.push({ o: p, x: x, sp: 0.12 + (x * 7 % 5) * 0.02 }); return p;
  }

  /* ---------- 草木 ---------- */
  var LEAF = {
    kiri:   { spring: ['#b3c78f', '#c5d3a0'], summer: ['#6f9a5e', '#84ab6c'], autumn: ['#c9a24a', '#b98a3c'], winter: null },
    sakura: { spring: ['#f3c9d2', '#f8e1e4'], summer: ['#6f9a5e', '#7fa868'], autumn: ['#c0703a', '#d19a4a'], winter: null },
    momiji: { spring: ['#a8c682', '#b9d090'], summer: ['#5f8f5a', '#6f9e62'], autumn: ['#c2452d', '#d98a3a'], winter: null },
    ume:    { spring: ['#e9a0a8', '#f4d0d0'], summer: ['#6f9a5e', '#7fa868'], autumn: ['#b99a52', '#a88844'], winter: null },
    nashi:  { spring: ['#f4f2e8', '#e6ecd8'], summer: ['#6f9a5e', '#84ab6c'], autumn: ['#c9a24a', '#b9763c'], winter: null },
    matsu:  { spring: ['#3f5a3c', '#4a6846'], summer: ['#3f5a3c', '#4a6846'], autumn: ['#3f5a3c', '#4a6846'], winter: ['#3f5a3c', '#4a6846'] }
  };
  function tree(g, env, kind, x, y, z, s, seed) {
    var r = K.rng(seed || (x * 31 + z * 17 + 7)), t = K.grp(g, x, y, z), c = (LEAF[kind] || LEAF.sakura)[env.season], snow = env.season === 'winter';
    s = s || 1;
    var pine = kind === 'matsu', H = (pine ? 2.6 : 3) * s;
    var can = K.grp(t, 0, 0, 0); can.userData.dyn = true;
    var bark = M().miki, up = new T.Vector3(0, 1, 0), V = T.Vector3;
    var map = K.tex.foliage(pine ? 'pine' : env.season === 'spring' && /^(sakura|ume|nashi)$/.test(kind) ? 'flower' : 'leaf');
    function limb(from, to, radius) {
      var dir = to.clone().sub(from);
      var branch = new T.Mesh(new T.CylinderGeometry(radius * .56, radius, dir.length() + .02, 6), bark);
      branch.position.copy(from).lerp(to, .5); branch.quaternion.setFromUnitVectors(up, dir.normalize());
      branch.castShadow = true; can.add(branch);
    }
    function spray(at, tint, size, texture) {
      var mat = K.mat(tint, { map: texture || map, side: T.DoubleSide, alphaTest: .38, rough: .95 });
      var phase = r() * PI;
      for (var k = 0; k < (env.low ? 2 : 3); k++) {
        var leaf = new T.Mesh(K.G.foliage(), mat);
        leaf.position.copy(at); leaf.rotation.set(k === 2 ? -1.16 : -.2 - .55 * r(), phase + k * PI / 2, .35 * (r() - .5), 'YXZ');
        leaf.scale.set(size, size * (pine ? .48 : .83), 1);
        leaf.castShadow = k === 0; can.add(leaf);
      }
    }
    var base = new V(), fork = new V((r() - .5) * s * .54, H * .54, .08 * s), tip = new V(.08 * s, H, -.1 * s);
    limb(base, fork, .18 * s); limb(fork, tip, .11 * s);
    var nb = env.low ? 5 : 8;
    for (var i = 0; i < nb; i++) {
      var a = i * 2.4 + r() * .4, len = (1.85 - i / nb + r() * .43) * s;
      var start = fork.clone().lerp(tip, i / nb);
      var elbow = start.clone().add(new V(Math.cos(a) * len * .58, len * .3, Math.sin(a) * len * .58));
      limb(start, elbow, .076 * s);
      for (var j = -1; j <= 1; j++) {
        var angle = a + j * .88;
        var end = elbow.clone().add(new V(Math.cos(angle) * len * .5, (.18 + r() * .5) * s, Math.sin(angle) * len * .5));
        limb(elbow, end, .037 * s);
        if (c) spray(end, c[(i + j + 1) % 2], (1.12 + r() * .54) * s);
        if (snow) spray(end.clone().add(new V(0, .08 * s, 0)), '#f8fbff', s * .62, K.tex.foliage('pine'));
        if (kind === 'kiri' && env.season === 'summer') spray(end.clone().add(new V(0, .45 * s, 0)), WA.kiri, .47 * s, K.tex.foliage('flower'));
      }
    }
    if (c) spray(tip, c[1], 1.8 * s);
    K.bake(can);
    env.sway.push({ o: can, ax: 'z', amp: 0.006, ph: x + z * 0.7, piv: 1 });
    return t;
  }
  function bamboo(g, env, x, y, z, n) {                              // 呉竹・河竹
    var r = K.rng(x * 13 + z), i, t = K.grp(g, x, y, z);
    K.bx(t, 1.3, 0.35, 1.3, M().nageshi, 0, 0.17, 0);
    for (i = 0; i < (n || 7); i++) {
      var px = (r() - 0.5) * 0.9, pz = (r() - 0.5) * 0.9, h = 2.2 + r() * 1.2;
      K.cy(t, 0.03, h, M().take, px, 0, pz, 5);
      var m = new T.Mesh(K.G.ico(0), K.mat(env.season === 'winter' ? '#8fa88a' : '#7fa56c')); m.scale.set(0.45, 0.25, 0.45); m.position.set(px, h, pz); t.add(m);
    }
  }
  /* 草むら（八重葎・すすき・前栽） */
  function grass(g, env, x0, z0, x1, z1, y, n, tall, cols, clear) {
    var r = K.rng(x0 * 7 + z0 * 3 + n), i;
    cols = cols || (env.season === 'autumn' ? ['#b59a62', '#a3a060', '#c9b072'] : env.season === 'winter' ? ['#b8b29a', '#c9c4b0'] : ['#7d9a5a', '#8fa868', '#6f8f5a']);
    cols = cols.map(function (c) { return cool(env, c); });
    if (env.low) n = Math.ceil(n * 0.45);
    for (i = 0; i < n; i++) {
      var h = (tall || .5) * (.6 + r() * .8), x = K.lerp(x0, x1, r()), z = K.lerp(z0, z1, r());
      if (clear && (x - clear[0]) * (x - clear[0]) + (z - clear[1]) * (z - clear[1]) < clear[2] * clear[2]) continue;
      for (var j = 0; j < (env.low ? 4 : 8); j++) {
        var a = j * 2.4 + r(), dx = Math.cos(a), dz = Math.sin(a), bend = .12 + r() * .48;
        var blade = K.surf(1, 4, function (u, v, o) {
          var width = (u - .5) * (.034 + h * .043) * (1 - v * v);
          var reach = .025 + bend * h * v * v;
          o[0] = x + dx * reach - dz * width;
          o[1] = y + h * v * (1 - bend * v * .85);
          o[2] = z + dz * reach + dx * width;
        });
        g.add(new T.Mesh(blade, K.mat(cols[(i + j) % cols.length], { side: T.DoubleSide })));
      }
    }
  }
  function rock(g, x, y, z, s) { var m = new T.Mesh(K.G.ico(0), M().iwa); m.scale.set(s, s * 0.6, s * 0.8); m.position.set(x, y + s * 0.25, z); m.rotation.y = x; m.castShadow = true; g.add(m); }
  /* 月・夜・夕の光では、地と草の色そのものを冷やす（灯の色だけでは黄土色の昼に見える） */
  function cool(env, hex) {
    var k = { moon: ['#33456e', 0.62], night: ['#2c3857', 0.5], dusk: ['#7b6170', 0.24] }[env.light]; if (!k) return hex;
    return '#' + new T.Color(hex).lerp(new T.Color(k[0]), k[1]).getHexString();
  }
  function groundCol(env, base) { return cool(env, groundCol0(env, base)); }
  function groundCol0(env, base) {
    if (env.season === 'winter') return WA.yuki;
    return base || WA.suna;
  }

  /* ---------- 殿（寝殿造りの一室）の骨組み ---------- */
  /* 縁の下から白砂、苔へ。庭の陰を頂点に焼き、影を省く端末でも床を浮かせない。 */
  function courtyard(g, env, x0, x1, z0, z1, base) {
    var sand = K.col(groundCol(env, base)), moss = K.col(cool(env, env.season === 'winter' ? '#b0c0ca' : env.season === 'autumn' ? '#ab924d' : base ? '#788049' : '#879657'));
    var w = x1 - x0, d = z1 - z0, n = env.low ? 48 : 84;
    var grid = K.surf(n, n, function (u, v, o) {
      o[1] = -FH;
      // 庭の近くに頂点を寄せる
      function axis(t, span) { return t * (span + 13 + (77 - span) * Math.pow(2 * t, 8)); }
      o[0] = (x0 + x1) / 2 + axis(u - 0.5, w);
      o[2] = (z0 + z1) / 2 + axis(v - 0.5, d);
    });
    var b = new K.Builder();
    b.add(grid, function (v, out) {
      var x = v.x, z = v.z, dist = Math.max(x0 - x, x - x1, z0 - z, z - z1, 0);
      var wave = 0.28 * Math.sin(x * 1.2 + z) + 0.16 * Math.cos(2 * z - x * 0.6) + 0.08 * Math.sin(x * 4 - z * 3);
      var t = K.clamp(dist * 0.32 + wave - (base ? 0.15 : 0.44), 0, 1);
      return out.copy(sand).lerp(moss, t).multiplyScalar(0.95 + wave * 0.13 - 0.61 * Math.exp(-dist * 2.7));
    });
    grid.dispose();
    var yard = new T.Mesh(b.build(), K.mat('#ffffff', { vc: true }));
    yard.receiveShadow = true; yard.userData.dyn = true; g.add(yard);
    // 束・礎石と縁の下の横木
    var m = M();
    function supports(x, z, dx, dz) {
      var count = Math.ceil(Math.hypot(dx, dz) / KEN);
      beam(g, x, z, x + dx, z + dz, -0.255, 0.12, m.nageshi);
      for (var i = 0; i <= count; i++) {
        var px = x + i / count * dx, pz = z + i / count * dz;
        K.bx(g, 0.14, 0.48, 0.14, m.hashira, px, -0.41, pz);
        K.bx(g, 0.31, 0.13, 0.31, m.iwa, px, -FH + 0.065, pz);
      }
    }
    supports(x0 + 0.12, z1 - 0.12, w - 0.24, 0);
    supports(x0 + 0.12, z0, 0, d - 0.3);
    supports(x1 - 0.12, z0, 0, d - 0.3);
  }

  /* 屋敷の端を築地塀で閉じ、庭の奥にもう一層の木立を置く。 */
  function rearGarden(g, env, z, kind, seed) {
    var m = M(), r = K.rng(seed);
    K.bx(g, 34, 1.35, 0.38, m.kabe, -1, -FH + 0.675, z);
    K.bx(g, 34, 0.18, 0.5, m.iwa, -1, -FH + 0.09, z);
    K.bx(g, 34.3, 0.14, 0.86, m.nageshi, -1, -FH + 1.42, z);
    K.bx(g, 34.3, 0.13, 0.26, m.wood, -1, -FH + 1.53, z);
    for (var i = 0; i < 5; i++) {
      var x = -12 + i * 5.25 + r();
      tree(g, env, i % 2 ? 'matsu' : kind, x, -FH, z + 1.6 + r(), 0.6 + 0.28 * r(), seed + i);
      rock(g, x - 1.1, -FH, z + 1.7, 0.41 + r() * 0.38);
      grass(g, env, x - 2, z + 1, x + 1, z + 2.5, -FH, 12, 0.44);
    }
  }
  function den(env, o) {
    o = o || {};
    var g = new T.Group(), m = M(), bx = o.bx || 4, W = bx * KEN, x0 = -W / 2, x1 = W / 2, z0 = -2 * KEN, lx = x0 - KEN, sx = lx - 1.3, fz = KEN, sz = KEN + 1.3, rx = x1 + 1.4, i;
    var fm = o.old ? m.itaD : m.ita;
    /* 地面と床下 */
    courtyard(g, env, sx, rx, z0, sz, o.ground);
    K.bx(g, rx - sx - 0.5, FH - 0.2, sz - z0 - 0.4, m.shita, (rx + sx) / 2, -FH / 2 - 0.1, (sz + z0) / 2, 0, false);
    /* 床：母屋・廂（同じ高さ）と、一段低い簀子 */
    slab(g, lx, z0, rx, fz, 0, 0.16); floorTop(g, lx, z0, rx, fz, 0, fm);
    slab(g, sx, z0, lx, sz, -0.1, 0.1); floorTop(g, sx, z0, lx, sz, -0.1, fm);
    slab(g, lx, fz, rx, sz, -0.1, 0.1); floorTop(g, lx, fz, rx, sz, -0.1, fm);
    /* 下長押（母屋と廂の境） */
    beam(g, x0, 0, x1, 0, 0.03, 0.07, m.wood); beam(g, x0, z0, x0, 0, 0.03, 0.07, m.wood);
    /* 柱：母屋の四周、廂の外まわり */
    for (i = 0; i <= bx; i++) { pillar(g, x0 + i * KEN, z0, PH, 0.11); pillar(g, x0 + i * KEN, 0, PH, 0.11); }
    pillar(g, x0, -KEN, PH, 0.11);
    for (i = -1; i <= bx; i += 1) if (i === -1 || i % 2 === 0) pillar(g, x0 + i * KEN, fz, PH, 0.09);
    pillar(g, lx, z0, PH, 0.09); pillar(g, lx, -KEN, PH, 0.09); pillar(g, lx, 0, PH, 0.09);
    /* 長押：奥と左だけ（手前は吹抜で省く） */
    beam(g, lx, z0, x1, z0, PH - 0.2, 0.16); beam(g, lx, z0, lx, fz, PH - 0.2, 0.14); beam(g, x0, z0, x0, 0, PH - 0.2, 0.14);
    beam(g, lx, z0, x1, z0, PH - 0.02, 0.1, m.hashira);
    /* 奥の壁（1 間ずつ）：襖障子 / 御簾 / 壁 / 蔀 */
    var back = o.back || ['fusuma', 'misu', 'fusuma', 'kabe'];
    for (i = 0; i < bx; i++) {
      var cx = x0 + (i + 0.5) * KEN, t = back[i % back.length];
      if (t === 'fusuma') K.vp(g, KEN - 0.2, 1.9, m.yamatoe, cx, 0.05, z0 + 0.02, 0, 1, 1);
      else if (t === 'misu') misu(g, env, cx, z0 + 0.05, KEN - 0.22, 0, 0.05);
      else if (t === 'shitomi') K.vp(g, KEN - 0.2, 1.9, m.koshi, cx, 0.05, z0 + 0.02, 0, 3, 3);
      else if (t === 'kabe') K.vp(g, KEN - 0.2, 1.9, m.kabe, cx, 0.05, z0 + 0.02, 0);
    }
    K.vp(g, KEN - 0.2, 1.9, m.koshi, lx + KEN / 2, 0.05, z0 + 0.02, 0, 3, 3);
    solid(lx, -FH, z0 - 0.1, x1, PH, z0 + 0.1);
    /* 左：母屋と左廂の境に御簾（内に人影）。廂の外は巻き上げた御簾 */
    misu(g, env, x0, -1.5 * KEN, KEN - 0.22, PI / 2, 0.05);
    misu(g, env, x0, -0.5 * KEN, KEN - 0.22, PI / 2, o.leftOpen === false ? 0.05 : 1.55);
    misu(g, env, lx, -1.5 * KEN, KEN - 0.22, PI / 2, 1.6); misu(g, env, lx, -0.5 * KEN, KEN - 0.22, PI / 2, 1.6); misu(g, env, lx, 0.5 * KEN, KEN - 0.22, PI / 2, 1.6);
    /* 高欄と階 */
    kouran(g, sx + 0.06, z0, sx + 0.06, -0.3, -0.1); kouran(g, sx + 0.06, 1.5, sx + 0.06, sz - 0.06, -0.1);
    if (!o.noFrontRail) kouran(g, sx + 0.06, sz - 0.06, rx, sz - 0.06, -0.1);
    for (i = 0; i < 3; i++) K.bx(g, 0.36, 0.14, 1.6, m.wood, sx - 0.2 - i * 0.36, -0.2 - i * 0.18, 0.6);
    /* 右は切り取って金雲で霞ませる（吹抜屋台の端） */
    if (!env.noKumo) {
      kinun(g, rx + 2.6, 0.6, -1.5, 9, 4.4, 0.1); kinun(g, rx + 1.4, 1.5, 3.4, 8, 3.4, -0.08);
      kinun(g, -3, 2.9, z0 - 3.2, 13, 5.2, 0.04); kinun(g, sx - 9, 0.4, z0 - 1, 9, 4, 0.2); kinun(g, sx - 7.5, 0.2, sz + 2.5, 10, 4, -0.1);
    }
    var slots = {
      kami: [0.4, -2.9, 0.12], kamiL: [-2.3, -2.9, 0.35], kamiR: [2.9, -2.9, -0.3],
      naka: [0.3, -0.95, PI * 0.86], nakaL: [-2.1, -1.15, 1.25], nakaR: [2.6, -1.15, -1.3],
      shimo: [0.5, 1.1, PI], shimoL: [-2.2, 1.1, 2.6], shimoR: [2.9, 1.1, -2.65],
      sunoko: [sx + 0.7, -0.9, PI / 2, -0.1], niwa: [sx - 2.8, 0.8, PI / 2, -FH], misu: [x0 - 1.1, -1.5 * KEN, PI / 2 + 0.2], to: [rx - 0.5, 1.15, -PI / 2]
    };
    return { g: g, slots: slots, x0: x0, x1: x1, z0: z0, lx: lx, sx: sx, fz: fz, sz: sz, rx: rx,
      cam: { t: [-1.0, 0.5, -0.9], az: 0.42, el: 0.7, rh: 8.35, rv: 5.05 }, figScale: 1.22, focusDist: 5.6, shadowR: 11, beds: { naka: [0.05, -0.85] }, amb: { x: sx - 4, z: 0, r: 7, y: 6 } };
  }
  function finish(d, env) { K.bake(d.g); d.sway = env.sway; d.lamps = env.lamps; d.drift = env.drift;
    /* 見どころ akari：人物を入れず、灯だけを低く見る */
    d.views = d.views || {}; if (env.akari) d.views.akari = { t: [env.akari[0], env.akari[1] - 0.02, env.akari[2]], az: 0.34, el: 0.07, rh: 0.42, rv: 0.34, fade: 0.93 };
    return d; }
  function sl(d, name, x, z, ry, y) { d.slots[name] = [x, z, ry || 0, y || 0]; }

  /* ---------- 淑景舎（桐壺）：壺庭に桐の木 ---------- */
  function kiritsubo(env) {
    var d = den(env, { back: ['fusuma', 'misu', 'fusuma', 'kabe'] }), g = d.g;
    tatami(g, 0.4, -2.9, 0, 'kourai'); shitone(g, 0.4, -2.9, '#b79ad0'); d.slots.kami[3] = 0.1;
    tatami(g, -2.2, -1.2, 1.25, 'kourai'); tatami(g, 2.6, -1.2, -1.3, 'kourai');
    kicho(g, env, -1.5, -3.3, 0.25, 'fuyu'); kicho(g, env, 3.9, -1.6, -1.2, 'fuyu');
    byobu(g, 2.4, -3.9, 0, 4);
    toudai(g, env, 1.5, -2.6);
    K.bx(g, 0.5, 0.3, 0.32, M().kuro, -0.9, 0.15, -3.5); K.bx(g, 0.3, 0.03, 0.2, K.mat('#efe6d0'), -0.9, 0.32, -3.5);   // 文箱
    rearGarden(g, env, -9.1, 'kiri', 81);
    /* 壺庭：白砂に桐の木と前栽、遣水 */
    tree(g, env, 'kiri', d.sx - 4.6, -FH, -1.6, 1.25, 3); tree(g, env, 'kiri', d.sx - 7.4, -FH, 2.6, 0.9, 9);
    grass(g, env, d.sx - 6, 2.5, d.sx - 1.5, 5, -FH, 16, 0.45);
    rock(g, d.sx - 2.6, -FH, 3.1, 0.5); rock(g, d.sx - 3.4, -FH, 3.5, 0.3);
    if (env.season !== 'winter') K.pl(g, 5.5, 0.9, M().mizu, d.sx - 5, -FH + 0.01, 4.4).rotation.y = 0.25;
    return finish(d, env);
  }
  /* ---------- 清涼殿：帝の御座 ---------- */
  function seiryoden(env) {
    var d = den(env, { back: ['fusuma', 'fusuma', 'misu', 'fusuma'] }), g = d.g, m = M();
    /* 昼の御座：繧繝縁の畳を二枚、その上に茵 */
    tatami(g, 0.4, -2.9, 0, 'ungen', 1.9, 1.05); tatami(g, 0.4, -2.9, 0, 'ungen', 1.7, 0.95, 0.047); shitone(g, 0.4, -2.9, '#b5432e', 0.12); d.slots.kami[3] = 0.16;
    /* 御帳台（夜の御殿の手がかり）：黒塗りの柱に帷。天井は吹抜で省く */
    var cx = -2.6, cz = -3.2;
    K.bx(g, 2.0, 0.22, 1.7, m.kuro, cx, 0.11, cz); K.pl(g, 1.8, 1.5, m.tatami, cx, 0.225, cz, 5, 8);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (p) { K.bx(g, 0.06, 1.75, 0.06, m.kuro, cx + p[0] * 0.95, 0.22 + 0.875, cz + p[1] * 0.8); });
    beam(g, cx - 0.95, cz - 0.8, cx + 0.95, cz - 0.8, 1.97, 0.06, m.kuro); beam(g, cx - 0.95, cz - 0.8, cx - 0.95, cz + 0.8, 1.97, 0.06, m.kuro);
    var km = K.mat('#ffffff', { map: K.tex.katabira('mi', '#f8f4ea', '#e7c9a0', '#b5432e'), side: T.DoubleSide });
    K.vp(g, 1.84, 1.6, km, cx, 0.3, cz - 0.78, 0, 4, 1); K.vp(g, 1.56, 1.6, km, cx - 0.93, 0.3, cz, PI / 2, 3, 1);
    d.slots.kamiL = [cx + 1.6, -2.4, 0.5, 0];
    tatami(g, -1.9, -1.0, 1.25, 'kourai'); tatami(g, 2.6, -1.1, -1.3, 'kourai'); tatami(g, 0.4, 1.1, 0, 'kourai');
    kicho(g, env, 3.6, -3.0, -0.5, 'beni'); byobu(g, 2.2, -4.0, 0, 4, 1.6);
    toudai(g, env, 1.7, -2.5); toudai(g, env, -0.9, -2.5);
    rearGarden(g, env, -10, 'matsu', 87);
    bamboo(g, env, 4.8, -FH, -6.8, 7);
    for (var i = 0; i < 4; i++) {
      var x = cx + (i % 2 ? 0.95 : -0.95), z = cz + (i < 2 ? -0.8 : 0.8);
      K.cy(g, 0.06, 0.09, m.kin, x, 1.94, z, 8);
    }
    /* 東庭の呉竹・河竹 */
    bamboo(g, env, d.sx - 3, -FH, -2.2, 8); bamboo(g, env, d.sx - 5.5, -FH, 2.4, 6);
    tree(g, env, 'matsu', d.sx - 8, -FH, -3.5, 1.1, 5);
    return finish(d, env);
  }
  /* ---------- 弘徽殿：威のあるしつらい ---------- */
  function kokiden(env) {
    var d = den(env, { back: ['misu', 'fusuma', 'fusuma', 'misu'] }), g = d.g;
    tatami(g, 0.4, -2.9, 0, 'kourai', 1.9, 1.05); shitone(g, 0.4, -2.9, '#a3202c'); d.slots.kami[3] = 0.1;
    tatami(g, -2.2, -1.2, 1.25, 'kourai'); tatami(g, 2.6, -1.2, -1.3, 'kourai'); tatami(g, -2.2, 1.1, 0.4, 'kourai'); tatami(g, 2.9, 1.1, -0.4, 'kourai');
    kicho(g, env, -1.6, -3.4, 0.2, 'beni'); kicho(g, env, 2.5, -3.5, -0.2, 'beni'); kicho(g, env, 3.9, -0.4, -1.3, 'beni');
    byobu(g, 0.4, -4.05, 0, 6, 1.7);
    toudai(g, env, 1.6, -2.5);
    K.bx(g, 0.9, 0.5, 0.4, M().kuro, -3.6, 0.25, -3.8); K.bx(g, 0.92, 0.03, 0.42, M().kin, -3.6, 0.5, -3.8);      // 二階厨子
    rearGarden(g, env, -8.9, 'momiji', 111);
    beam(g, d.lx, d.z0 + 0.09, d.x1, d.z0 + 0.09, PH - 0.18, 0.105, M().shu);
    for (var i = -1; i <= 4; i++) K.bx(g, 0.18, 0.18, 0.04, M().kin, d.x0 + i * KEN, PH - 0.18, d.z0 + 0.15);
    d.cam.az = 0.28;
    tree(g, env, 'momiji', d.sx - 4.2, -FH, -1.8, 1.1, 21); tree(g, env, 'matsu', d.sx - 6.8, -FH, 2.8, 1.0, 22);
    rock(g, d.sx - 2.4, -FH, 2.8, 0.55);
    return finish(d, env);
  }
  /* ---------- 更衣の里邸：荒れかけた庭、野分のあと ---------- */
  function sato(env) {
    var d = den(env, { back: ['kabe', 'fusuma', 'misu', 'shitomi'], old: 1, ground: '#c9bd9c' }), g = d.g;
    tatami(g, 0.4, -2.9, 0, 'kourai'); d.slots.kami[3] = 0.06;
    tatami(g, 0.3, -0.95, 0, 'kourai');
    kicho(g, env, -1.35, -3.55, 0.3, 'nibi'); kicho(g, env, 3.4, -2.4, -0.9, 'nibi');   /* 左の几帳は kamiL（母の座）にかからないよう奥へ */
    toudai(g, env, 1.6, -2.5);
    d.cam.az = 0.56;
    tree(g, env, 'momiji', 3.6, -FH, -7.5, 1.12, 48);
    grass(g, env, -9, -8, 7, -4.8, -FH, 115, 0.9);
    rock(g, 2.5, -FH, -5.9, 0.8);
    /* 草も高くなり、野分にいとど荒れたる庭。倒れた透垣 */
    var sx = d.sx;
    /* 見どころ tsuki：草の間から、軒と、その向こうの月を低く見上げる。カメラの目の前には草を生やさない */
    d.views = { tsuki: { t: [-6.6, 1.5, -2.2], az: -0.72, el: -0.05, rh: 1.6, rv: 1.75 } };
    var clear = [-11.6, 3.6, 3.9];
    grass(g, env, sx - 9, -4, sx - 0.6, 6, -FH, 130, 0.8, null, clear);
    grass(g, env, sx - 8, -3, sx - 1, 5, -FH, 28, 1.35, ['#d9cfa8', '#c9bd8f'], clear);                 // すすき
    grass(g, env, d.lx, d.sz + 0.3, d.rx, d.sz + 3, -FH, 40, 0.8);
    tree(g, env, 'momiji', sx - 5.2, -FH, -2.2, 1.1, 41); tree(g, env, 'matsu', sx - 8.4, -FH, 3.2, 1.0, 42);
    var f = K.grp(g, sx - 3.4, -FH, 4.6, 0.3); f.rotation.z = 0.5; K.bx(f, 3.2, 0.06, 0.06, M().shiba, 0, 0.9, 0); K.bx(f, 3.2, 0.06, 0.06, M().shiba, 0, 0.3, 0);
    for (var i = 0; i < 12; i++) K.bx(f, 0.05, 1.0, 0.03, M().shiba, -1.5 + i * 0.27, 0.55, 0);
    rock(g, sx - 2.2, -FH, 2.2, 0.5);
    return finish(d, env);
  }

  /* ---------- 北山の僧坊：小柴垣・西面の持仏・簾を少し上げて ---------- */
  var FENCE_Z = 8.4;   /* 垣は部屋から十分に離す（垣間見で、垣の向こうに部屋が遠く見えるように） */
  var FENCE = [[-8, -2.7, 1], [-2.7, -1.9, 0], [-1.9, -0.8, 1], [-0.8, 0.3, 0], [0.3, 1.0, 1], [1.0, 1.9, 0], [1.9, 2.7, 1], [2.7, 3.6, 0], [3.6, 9, 1]];   // [x0,x1,密]
  function soubou(env, opt) {
    opt = opt || {};
    var d = den(env, { back: ['kabe', 'fusuma', 'kabe', 'shitomi'], old: 1, ground: '#c7bf9a', noFrontRail: 1, leftOpen: false }), g = d.g, m = M(), i;
    /* 西面（手前の廂）：持仏を据え、花を奉る棚 */
    var jx = -3.6, jz = 1.0;
    K.bx(g, 0.9, 0.5, 0.7, m.kuro, jx, 0.25, jz); K.bx(g, 0.5, 0.08, 0.5, m.kin, jx, 0.54, jz);
    var bd = new T.Mesh(K.G.sph(10, 8), m.kin); bd.scale.set(0.2, 0.26, 0.17); bd.position.set(jx, 0.82, jz); g.add(bd);
    var hd = new T.Mesh(K.G.sph(10, 8), m.kin); hd.scale.setScalar(0.11); hd.position.set(jx, 1.16, jz); g.add(hd);
    var halo = new T.Mesh(K.G.disc(), K.mat(WA.kinpaku, { side: T.DoubleSide })); halo.scale.setScalar(0.3); halo.rotation.set(0, 0, PI / 2); halo.position.set(jx - 0.14, 1.1, jz); g.add(halo);
    K.bx(g, 0.5, 0.3, 0.36, m.wood, jx + 0.85, 0.15, jz);                                     // 閼伽棚
    [-0.12, 0.12].forEach(function (o) { K.cy(g, 0.035, 0.12, K.mat('#8fa0a8'), jx + 0.85 + o, 0.3, jz, 6); var fl = new T.Mesh(K.G.ico(0), K.mat(WA.sakura)); fl.scale.setScalar(0.08); fl.position.set(jx + 0.85 + o, 0.5, jz); g.add(fl); });
    /* 尼君の座：中の柱に寄り、脇息の上に経 */
    tatami(g, -0.7, 0.75, 0.25, 'kourai');
    K.bx(g, 0.5, 0.04, 0.16, m.kuro, -1.25, 0.36, 1.2, 0.5); K.bx(g, 0.04, 0.3, 0.14, m.kuro, -1.45, 0.2, 1.1, 0.5); K.bx(g, 0.04, 0.3, 0.14, m.kuro, -1.05, 0.2, 1.3, 0.5);
    K.bx(g, 0.3, 0.02, 0.12, K.mat('#efe6d0'), -1.25, 0.39, 1.2, 0.5);
    tatami(g, 1.9, -1.1, -0.4, 'kourai'); kicho(g, env, 3.6, -2.6, -0.9, 'nibi'); kicho(g, env, -2.4, -2.8, 0.3, 'nibi');
    // 尼君と若紫の寄りで、灯の光が若紫の頭に重ならないよう棚側へ寄せる。
    toudai(g, env, -1.15, -2.6);
    /* 手前（西面）の御簾：少し上げて。俯瞰では中が見えるよう、巻き上げた形だけ */
    d.sudare = []; for (i = -1; i < 4; i++) d.sudare.push(misu(g, env, d.x0 + (i + 0.5) * KEN, d.fz, KEN - 0.2, 0, opt.kaimami ? (i === 1 || i === 2 || i === 0 ? 1.5 : 0.95) : 1.7));
    /* 庭：山桜、小柴垣 */
    var gy = -FH, r = K.rng(61);
    tree(g, env, 'sakura', d.sx - 3.5, gy, -2.5, 1.2, 62); tree(g, env, 'sakura', 7.6, gy, 4.6, 1.0, 63); if (!opt.kaimami) tree(g, env, 'sakura', -9.5, gy, 5.2, 0.9, 64);
    grass(g, env, -9, 4, 9, FENCE_Z - 0.4, gy, 46, 0.4); rock(g, 2.6, gy, 5.6, 0.45); rock(g, -1.8, gy, 6.4, 0.32);
    // 垣の中央は視線を遮らず、両端の足元を濃くする。
    [-1, 1].forEach(function (side) {
      for (var i = 0; i < 5; i++) {
        var x = (4.1 + r() * 3.5) * side, z = 4.5 + r() * 3.1;
        rock(g, x, gy, z, 0.16 + r() * 0.35);
        grass(g, env, x - 0.65, z - 0.4, x + 0.65, z + 0.4, gy, 10, 0.54);
      }
    });
    tree(g, env, 'matsu', 1.9, gy, -7.6, 1.2, 69);
    tree(g, env, 'sakura', -5.3, gy, -8.6, 1.1, 70);
    FENCE.forEach(function (f) {
      solid(f[0], gy, FENCE_Z - 0.06, f[1], gy + (f[2] ? 1.9 : 0.95), FENCE_Z + 0.06);
      var x, top = f[2] ? 1.95 : 0.95, n = 0;
      for (x = f[0]; x < f[1]; x += f[2] ? 0.075 : 0.13) {
        var h = top * (0.88 + r() * 0.16), s = K.bx(g, 0.035, h, 0.035, n++ % 3 ? m.shiba : K.mat('#8f7556'), x, gy + h / 2, FENCE_Z + (r() - 0.5) * 0.07); s.rotation.z = (r() - 0.5) * 0.12;
      }
      beam(g, f[0], FENCE_Z + 0.05, f[1], FENCE_Z + 0.05, gy + top * 0.3, 0.05, K.mat('#9a8a5a')); if (f[2]) beam(g, f[0], FENCE_Z + 0.05, f[1], FENCE_Z + 0.05, gy + top * 0.62, 0.05, K.mat('#9a8a5a'));
    });
    for (var fz2 = -1.5; fz2 < FENCE_Z; fz2 += 0.1) { var hh = 1.2 * (0.85 + r() * 0.2); K.bx(g, 0.035, hh, 0.035, m.shiba, -8 + (r() - 0.5) * 0.06, gy + hh / 2, fz2); }
    /* 夜（僧都に招かれた夜）：「月もなきころなれば、遣水に篝火ともし」。部屋の前の庭を細い流れが横切り、ほとりに篝火 */
    if (night(env)) {
      yarimizu(g, env, [[9.6, 6.8], [6.4, 6.0], [3.6, 5.1], [0.6, 5.7], [-2.6, 5.1], [-5.4, 5.8], [-9.6, 5.0]], 0.85, gy, 77);
      kagaribi(g, env, 1.7, 4.5, gy); kagaribi(g, env, -4.4, 4.6, gy);
      d.fill = 1.45;   // 灯を背にする僧都の顔が沈まないよう、寄りの補助光を少し強める
    }
    /* 夕暮れの霞は部屋の向こうだけに（垣の手前に置くと、のぞく源氏の肩越しの絵が白く洗われる） */
    kasumi(g, env, 5, 2.6, -7, 30, 7);
    /* 垣の外の木立：のぞく源氏たちの横顔の背景。肩越しの視線（垣の正面）はふさがない */
    if (!opt.kaimami) {
      [[-6.4, 11.4, 'matsu', 1.05], [-9.6, 13.8, 'sakura', 1.2], [-11.5, 9.6, 'matsu', 1.2], [12.6, 8.2, 'matsu', 1.1]].forEach(function (q, j) { tree(g, env, q[2], q[0], gy, q[1], q[3], 81 + j); });
      grass(g, env, -9, FENCE_Z + 1.6, -2.8, FENCE_Z + 5, gy, 34, 0.55); grass(g, env, 4, FENCE_Z + 1.2, 9.5, FENCE_Z + 5, gy, 34, 0.55);
      rock(g, -4.6, gy, FENCE_Z + 2.1, 0.5); rock(g, 5.4, gy, FENCE_Z + 1.9, 0.42);
    }
    /* kamiR：尼君のすぐそば（左前、同じ畳の上）。若紫が尼君の方へ半ば向いて座る（髪をなでられる距離） */
    d.slots.kami = [-0.7, 0.75, 0.75, 0.065]; d.slots.kamiL = [-2.3, 0.6, 1.4, 0]; d.slots.kamiR = [0.1, 0.95, -0.8, 0.065];
    /* naka・shimo は上座（kami の僧都・尼君）の方へ向く（客と主が向き合って話す） */
    d.slots.naka = [1.7, -1.1, -0.62, 0.065]; d.slots.nakaL = [0.2, -1.6, 0.4, 0]; d.slots.nakaR = [3.0, -1.4, -0.2, 0];
    d.slots.shimo = [3.3, 0.9, -1.25, 0]; d.slots.shimoL = [2.2, 1.2, 0.3, 0]; d.slots.shimoR = [4.6, 0.6, -0.9, 0];
    d.slots.sunoko = [1.6, d.fz + 0.65, 0, -0.1]; d.slots.niwa = [3.2, 4.6, PI, -FH]; d.slots.to = [4.2, 0.25, -0.65, 0];
    sl(d, 'jibutsu', jx + 1.7, jz + 0.1, -PI / 2, 0);
    sl(d, 'kaki', 0.5, FENCE_Z + 0.75, PI, -FH); sl(d, 'kakiL', -1.1, FENCE_Z + 0.8, PI - 0.2, -FH); sl(d, 'kakiR', 2.1, FENCE_Z + 0.8, PI + 0.2, -FH);
    // 夜の導入は、遣水の篝火と座敷を一枚に収める。
    d.cam = night(env) ? { t: [-0.6, 0.55, 2.55], az: 0.36, el: 0.59, rh: 7.6, rv: 4.7 }
      : { t: [-0.4, 0.3, 2.6], az: 0.36, el: 0.8, rh: 9.8, rv: 7.4 };
    /* 垣の外、源氏の肩越しに、簾の上がった部屋をまん中に見る */
    d.views = { kaki: { t: [0.1, 0.55, 3.2], az: 0.17, el: 0.13, rh: 1.7, rv: 1.25 } };
    d.fence = { z: FENCE_Z, panels: FENCE, top: gy + 1.9, low: gy + 0.98, eye: gy + 1.5 };
    d.amb = { x: 0, z: 4, r: 8, y: 6 };
    return finish(d, env);
  }

  /* ---------- 渡殿・馬道：長い廊。両側に戸 ---------- */
  function corridorBay(g, env, x, z, dirX, dirZ, len, wd, kindL, kindR, idx) {
    /* 1 間ぶんの床・柱・両側の壁（道の向きに沿って置く） */
    var m = M(), ry = -Math.atan2(dirZ, dirX), nx = -dirZ, nz = dirX, c = K.grp(g, x, 0, z, ry);
    K.bx(c, len, 0.14, wd, m.slab, 0, -0.074, 0); K.pl(c, len, wd, m.ita, 0, 0, 0, len / 2.4, wd / 2.4);
    [[-1, kindL], [1, kindR]].forEach(function (s) {
      var zz = s[0] * wd / 2, k = s[1];
      K.cy(c, 0.09, PH, m.hashira, -len / 2, 0, zz, 8);
      K.bx(c, len, 0.12, 0.12, m.nageshi, 0, PH - 0.2, zz);
      if (k === 'open') { K.bx(c, len, 0.06, 0.06, m.nageshi, 0, 0.7, zz); K.bx(c, len, 0.05, 0.05, m.nageshi, 0, 0.4, zz); K.bx(c, 0.06, 0.7, 0.06, m.nageshi, 0, 0.35, zz); }
      else if (k) K.vp(c, len - 0.16, PH - 0.3, K.mat('#ffffff', { map: K.tex.kabe(k), side: T.DoubleSide }), 0, 0.02, zz, 0);
    });
    return c;
  }
  function watadono(env) {
    var g = new T.Group(), L = 22, wd = 3.0, n = 10, i, bl = L / n, kinds = ['to', 'misu', 'shitomi', 'misu', 'to', 'misu', 'open', 'to', 'misu', 'shitomi'];
    courtyard(g, env, -6.5, 6.5, 3 - L, 3);
    K.bx(g, wd - 0.3, FH - 0.2, L, M().shita, 0, -FH / 2 - 0.1, -L / 2 + 3, 0, false);
    for (i = 0; i < n; i++) corridorBay(g, env, 0, 3 - (i + 0.5) * bl, 0, -1, bl, wd, kinds[i], kinds[(i * 3 + 4) % n], i);
    solid(-wd / 2 - 0.08, 0.72, 3 - L, -wd / 2 + 0.02, PH, 3); solid(wd / 2 - 0.02, 0.72, 3 - L, wd / 2 + 0.08, PH, 3);
    /* 両側の局（つぼね）の床と、のぞく几帳 */
    [-1, 1].forEach(function (s) {
      K.bx(g, 5, 0.16, L, M().slab, s * (wd / 2 + 2.5), -0.09, -L / 2 + 3); floorTop(g, s * (wd / 2 + 2.5) - 2.5, -L + 3, s * (wd / 2 + 2.5) + 2.5, 3, 0);
      kouran(g, 6.43 * s, 3, 6.43 * s, 3 - L, 0);
      for (i = 0; i < 4; i++) {
        var z = 1 - i * 5.2 - (s > 0 ? 0.85 : 0);
        if ((s > 0 ? 2 : 0) === i) byobu(g, 4.6 * s, z, 0.2 * s, 4, 1.4);
        else kicho(g, env, s * (3.1 + i * 0.19), z, s * PI / 2 + 0.3, ['beni', 'fuyu', 'ao', 'beni'][i]);
        tatami(g, s * 4.4, z - 1.75, i % 2 ? PI / 2 : 0.2 * s, 'kourai');
        if ((i === 1 || i === 3) && s < 0) toudai(g, env, s * 5.75, z - 1);
        beam(g, 1.5 * s, z + 1, 6.45 * s, z + 1, 0.03, 0.06, M().wood);
        rock(g, s * 8.2, -FH, z - 2, 0.55);
        grass(g, env, s * 7.5, z - 3.5, s * 9.3, z, -FH, 24, 0.52);
      }
      tree(g, env, s > 0 ? 'kiri' : 'matsu', s * 9.6, -FH, s > 0 ? -1 : -15, 1.32, 75 + s);
      tree(g, env, 'momiji', s * 11, -FH, s > 0 ? -6 : -10, 0.87, 77 + s);
    });
    tree(g, env, 'matsu', -8.6, -FH, -6, 1, 71); tree(g, env, 'momiji', 8.8, -FH, -12, 1, 72);
    kinun(g, -10, 1.2, -4, 9, 5); kinun(g, 10.5, 1.6, -9, 9, 5); kinun(g, 0, 2.6, -L - 0.5, 13, 5); kinun(g, -7, 0.6, 6, 9, 3.5); kinun(g, 8, 0.6, 5.5, 8, 3.5);
    var zs = function (f) { return 3 - L * f; };
    var slots = {
      oku: [0, zs(0.9), 0], temae: [0, zs(0.08), PI], kami: [0, zs(0.88), 0], kamiL: [-0.8, zs(0.8), 0.3], kamiR: [0.8, zs(0.8), -0.3],
      naka: [0, zs(0.5), PI], nakaL: [-0.85, zs(0.55), 1.2], nakaR: [0.85, zs(0.45), -1.2],
      shimo: [0, zs(0.2), PI], shimoL: [-0.8, zs(0.27), 2.7], shimoR: [0.8, zs(0.15), -2.7],
      sunoko: [0.9, zs(0.66), -PI / 2], niwa: [-7, 1, PI / 2, -FH], misu: [wd / 2 + 1.0, zs(0.43), -PI / 2], to: [-wd / 2 + 0.5, zs(0.62), PI / 2]
    };
    var env2 = env, d = { g: g, slots: slots, /* 引きも廊の中から。戸の並ぶ長い廊の奥を、低い目で見通す */
      cam: { t: [0, 0.95, -2.2], az: 0.12, el: 0.12, rh: 1.3, rv: 1.15 }, wall: wd / 2, figScale: 1, focusDist: 5.2, shadowR: 14, standing: 1, amb: { x: 0, z: -7, r: 8, y: 6 } };
    return finish(d, env);
  }

  /* ---------- 後宮（内裏の北半分）の俯瞰 ---------- */
  /* 平面図（北が -Z・東が +X）。殿舎の位置関係は内裏図による。寸法は簡略 */
  var PLAN = S.PLAN = {
    halls: [
      { id: 'seiryoden', name: '清涼殿', x: -12, z: 6, w: 7, d: 13, key: 1, col: '#c9a44a' },
      { id: 'kokiden', name: '弘徽殿', x: -12, z: -8.2, w: 7, d: 10, key: 1, col: '#b5432e' },
      { id: 'kiritsubo', name: '淑景舎（桐壺）', x: 24, z: -21, w: 8, d: 7, key: 1, col: '#a58bc4', tree: 'kiri' },
      { id: 'toka', name: '登花殿', x: -12, z: -21, w: 7, d: 9 },
      { id: 'jogan', name: '貞観殿', x: 0, z: -21.5, w: 11, d: 6 },
      { id: 'jonei', name: '常寧殿', x: 0, z: -11.5, w: 11, d: 5.6 },
      { id: 'shokyo', name: '承香殿', x: 0, z: -3, w: 11, d: 6 },
      { id: 'jiju', name: '仁寿殿', x: 0, z: 8, w: 11, d: 8 },
      { id: 'senyo', name: '宣耀殿', x: 12, z: -21, w: 7, d: 8.5 },
      { id: 'reikei', name: '麗景殿', x: 12, z: -9.6, w: 7, d: 9.4 },
      { id: 'ryoki', name: '綾綺殿', x: 12, z: 8, w: 6, d: 9 },
      { id: 'shoyo', name: '昭陽舎（梨壺）', x: 24, z: -10, w: 8, d: 7, tree: 'nashi' },
      { id: 'unmei', name: '温明殿', x: 24, z: 8, w: 6, d: 10 },
      { id: 'higyo', name: '飛香舎（藤壺）', x: -24, z: -6, w: 8, d: 7, tree: 'fuji' },
      { id: 'gyoka', name: '凝花舎（梅壺）', x: -24, z: -15.5, w: 8, d: 6, tree: 'ume' },
      { id: 'shuho', name: '襲芳舎', x: -24, z: -24.5, w: 8, d: 6 },
      { id: 'koryo', name: '後涼殿', x: -20.5, z: 7, w: 5, d: 12 }
    ],
    /* 桐壺から清涼殿（上の御局）へ。宣耀殿・麗景殿、貞観殿・常寧殿、弘徽殿の前を通る */
    route: [[19.6, -20.5], [17.2, -20.5], [17.2, -15.9], [6, -15.9], [-7.2, -15.9], [-7.2, -1.6], [-10.2, -1.6], [-10.2, 1.6]]
  };
  function pathOf(pts, sc) {
    var p = pts.map(function (q) { return [q[0] * sc, q[1] * sc]; }), cum = [0], i;
    for (i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.sqrt(Math.pow(p[i][0] - p[i - 1][0], 2) + Math.pow(p[i][1] - p[i - 1][1], 2)));
    var len = cum[cum.length - 1];
    function raw(s) {
      s = K.clamp(s, 0, len); var k = 1; while (k < p.length - 1 && cum[k] < s) k++;
      var f = (s - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]), a = p[k - 1], b = p[k], L = cum[k] - cum[k - 1];
      return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, dx: (b[0] - a[0]) / L, dz: (b[1] - a[1]) / L };
    }
    return { pts: p, cum: cum, len: len, at: raw,
      /* 曲がり角でカメラが急に振れないよう、前後をならした向き */
      dir: function (s, w) { var a = raw(s - (w || 1.6)), b = raw(s + (w || 1.6)), dx = a.dx + b.dx, dz = a.dz + b.dz, l = Math.sqrt(dx * dx + dz * dz) || 1; return [dx / l, dz / l]; } };
  }
  S.pathOf = pathOf;
  /* 遠景の樹冠。枝先に交差させた葉群を置き、上空からも見えるようにする。 */
  function distantCrown(g, x, y, z, sc, c, pine, bloom) {
    var map = K.tex.foliage(pine ? 'pine' : bloom ? 'flower' : 'leaf');
    for (var j = 0; j < 5; j++) {
      var a = j * 2.4 + x, d = j === 4 ? 0 : .52 * sc, w = (pine ? 1.68 : 2.14) * sc;
      var mat = K.mat(c[j % 2], { map: map, side: T.DoubleSide, alphaTest: .34 });
      for (var k = 0; k < 2; k++) {
        var m = new T.Mesh(K.G.foliage(), mat);
        m.scale.set(w, w * (pine ? .58 : .82), 1);
        m.position.set(x + d * Math.cos(a), y + sc * (1.62 + .21 * j), z + d * Math.sin(a));
        m.rotation.set(k ? -1.15 : -.15, a + k * 1.57, 0, 'YXZ');
        m.castShadow = !k; g.add(m);
      }
    }
  }
  function miniTree(g, env, kind, x, z) {
    var c = kind === 'fuji' ? (env.season === 'summer' || env.season === 'spring' ? [WA.fuji, '#b9a2d6'] : LEAF.kiri[env.season]) : (LEAF[kind] || LEAF.sakura)[env.season];
    K.cy(g, 0.14, 1.5, M().miki, x, 0, z, 5);
    if (kind === 'kiri' && env.season === 'summer') c = [WA.kiri, '#8fae7e'];
    if (c) distantCrown(g, x, 0, z, .93, c, kind === 'matsu', kind === 'fuji' || (env.season === 'spring' && kind === 'sakura'));
    else { var s = new T.Mesh(K.G.ico(0), M().yuki); s.scale.set(0.7, 0.2, 0.7); s.position.set(x, 1.6, z); g.add(s); }
  }
  function hallMass(g, env, h) {
    var m = M(), wall = K.mat(h.key ? '#eadfc4' : '#ddd1b6'), fy = 0.55;
    K.bx(g, h.w, fy, h.d, m.slab, h.x, fy / 2, h.z);
    solid(h.x - h.w / 2 - 0.5, 0, h.z - h.d / 2 - 0.5, h.x + h.w / 2 + 0.5, fy + 1.6, h.z + h.d / 2 + 0.5); solid(h.x - h.w * 0.27, 0, h.z - h.d * 0.27, h.x + h.w * 0.27, fy + 2.8, h.z + h.d * 0.27);
    K.bx(g, h.w - 1.2, 1.5, h.d - 1.2, wall, h.x, fy + 0.75, h.z);
    K.bx(g, h.w - 1.14, 0.16, h.d - 1.14, m.nageshi, h.x, fy + 1.05, h.z);
    var rf = new T.Mesh(K.roof(h.w + 1.0, h.d + 1.0, 2.1), env.season === 'winter' ? K.mat('#e9edf0') : m.hiwada); rf.position.set(h.x, fy + 1.5, h.z); rf.castShadow = true; rf.receiveShadow = true; g.add(rf);
    K.bx(g, h.w + 1.0, 0.1, h.d + 1.0, m.nageshi, h.x, fy + 1.47, h.z);
    var long = h.w >= h.d, rl = Math.max(0.4, (long ? h.w : h.d) / 2 - (long ? h.d : h.w) / 2 * 0.8 + 0.5) * 2;
    // 隅棟と棟端
    [-1, 1].forEach(function (side) {
      var x = h.x + (long ? side * (rl / 2 - 0.4) : 0), z = h.z + (long ? 0 : side * (rl / 2 - 0.4));
      K.bx(g, 0.34, 0.25, 0.34, h.key ? m.kin : m.wood, x, fy + 3.69, z);
      [-1, 1].forEach(function (dir) {
        var endX = h.x + (long ? side : dir) * (h.w + 1) / 2, endZ = h.z + (long ? dir : side) * (h.d + 1) / 2;
        var edge = beam(g, x, z, endX, endZ, fy + 2.57, 0.13, m.nageshi);
        var len = Math.hypot(endX - x, endZ - z);
        edge.scale.x *= Math.hypot(len, 2.1) / len;
        edge.rotation.z = -Math.atan2(2.1, len);
      });
    });
    K.bx(g, long ? rl : 0.28, 0.2, long ? 0.28 : rl, m.nageshi, h.x, fy + 3.65, h.z);
  }
  function kokyu(env) {
    var g = new T.Group(), m = M(), i;
    K.pl(g, 140, 140, K.mat(groundCol(env)), 0, 0, 0);
    [[-24, 1], [-18, -11], [-7, 4], [-1, 2], [7, -6], [12, 0], [22, 0], [27, -4], [18, 10]].forEach(function (p, j) {
      var bed = new T.Mesh(K.G.ico(1), env.season === 'winter' ? m.yuki : K.mat('#8b9d65'));
      bed.scale.set(1.65, 0.15, 1.95); bed.position.set(p[0], 0, p[1]); g.add(bed);
      miniTree(g, env, j % 2 ? 'matsu' : 'sakura', p[0], p[1]);
      rock(g, p[0] + 0.9, 0, p[1] + 0.75, 0.55);
    });
    PLAN.halls.forEach(function (h) {
      hallMass(g, env, h);
      if (h.tree) miniTree(g, env, h.tree, h.x - h.w / 2 - 1.3, h.z + h.d / 2 - 1.2);
      var lb = K.label(h.name.replace(/（.*/, h.id === 'kiritsubo' ? '(桐壺)' : ''), { px: h.key ? 0 : 0, bg: h.key ? 'rgba(252,246,228,.98)' : 'rgba(244,238,220,.86)', edge: h.col || '#6b5a44' });
      if (h.id === 'kiritsubo') { lb = K.label('桐壺', { bg: 'rgba(252,246,228,.98)', edge: h.col }); }
      lb.userData.label.px = h.key ? 62 : 40; lb.userData.minor = !h.key;
      lb.position.set(h.x, 4.6, h.z); g.add(lb);
    });
    /* 渡殿（殿舎をつなぐ廊）と、まわりの廊 */
    /* open: 道のりの廊は屋根を載せない（人物が屋根の上に立って見えないように、吹き放ちの廊として見せる） */
    function roka(x0, z0, x1, z1, open) {
      var dx = x1 - x0, dz = z1 - z0, L = Math.sqrt(dx * dx + dz * dz), ry = -Math.atan2(dz, dx), c = K.grp(g, (x0 + x1) / 2, 0, (z0 + z1) / 2, ry);
      K.bx(c, L, 0.5, 1.5, m.slab, 0, 0.25, 0); if (!open) K.bx(c, L, 0.12, 1.9, env.season === 'winter' ? K.mat('#e9edf0') : K.mat('#5a4636'), 0, 1.75, 0);
      if (!open) K.bx(c, L, 0.15, 0.21, m.wood, 0, 1.86, 0);
      var n = Math.max(1, Math.round(L / 1.6)); for (var k = 0; k <= n; k++) { K.bx(c, 0.1, 1.25, 0.1, m.hashira, -L / 2 + L * k / n, 1.1, 0.7); K.bx(c, 0.1, 1.25, 0.1, m.hashira, -L / 2 + L * k / n, 1.1, -0.7); }
    }
    var R = PLAN.route; for (i = 1; i < R.length; i++) roka(R[i - 1][0], R[i - 1][1], R[i][0], R[i][1], 1);
    roka(-5.5, -21.5, -8.5, -21.5); roka(5.5, -21.5, 8.5, -21.5); roka(15.5, -10, 20, -10); roka(-20, -6, -15.5, -6); roka(-12, -13.2, -12, -16.5); roka(0, -8.7, 0, -6); roka(0, 0, 0, 4);
    roka(-8.5, 8, -5.5, 8); roka(5.5, 8, 9, 8); roka(15, 8, 21, 8); roka(24, -17.5, 24, -13.5); roka(-24, -12.5, -24, -9.5); roka(-24, -21.5, -24, -18.5); roka(-18, 7, -15.5, 7);
    roka(-30, -29, 30, -29); roka(30, -29, 30, 14); roka(-30, -29, -30, 14);
    /* 道のりを朱の札で。廊の床に敷き、立つ人の体や屋根の上には重ねない */
    var P = pathOf(PLAN.route, 1), rm = K.mat(WA.shu, { basic: true, fog: false }), edge = K.mat('#fff4c8', { basic: true, fog: false }), s;
    for (s = 0; s <= P.len; s += 1.0) {
      var q = P.at(s), rq = -Math.atan2(q.dz, q.dx);
      K.bx(g, 0.78, 0.04, 0.56, edge, q.x, 0.53, q.z, rq, false).receiveShadow = false;
      K.bx(g, 0.6, 0.05, 0.36, rm, q.x, 0.545, q.z, rq, false).receiveShadow = false;
    }
    /* 金雲：南（紫宸殿の方）と四隅を霞ませる */
    kinun(g, 8, 4, 20, 46, 13); kinun(g, -22, 3.2, 22, 30, 10, 0.1); kinun(g, 34, 3, -6, 22, 10, 1.4); kinun(g, -36, 3, -12, 24, 10, 1.5); kinun(g, 2, 2.6, -35, 44, 9); kinun(g, 30, 5, 18, 22, 9, 0.3);
    var f = function (x, z, ry) { return [x, z, ry || 0, 0]; };
    var slots = {
      seiryoden: f(-6.6, 5, PI / 2), kokiden: f(-6.4, -9.5, PI / 2), kiritsubo: f(18.4, -18.4, -PI / 2),
      michi1: f(12, -14.8, -PI / 2), michi2: f(0, -14.8, -PI / 2), michi3: f(-6.2, -5.5, PI),
      kami: f(-6.6, 3, PI / 2), kamiL: f(-6.6, 7, PI / 2), kamiR: f(-5, 10, 0.5), naka: f(4, -14.8, 0), nakaL: f(-3, -14.8, 0.6), nakaR: f(8.6, -14.8, -0.6),
      shimo: f(17.6, -14.4, -0.4), shimoL: f(14.6, -14.8, 0.3), shimoR: f(19, -16.4, -PI / 2), sunoko: f(-6.4, -12.5, PI / 2), niwa: f(6, 1, 0), misu: f(-6.2, -7.2, PI / 2), to: f(-8.8, -0.8, 0)
    };
    /* 道のりの廊のそばの立ち位置は、廊の床の上（中心線・高さ 0.5）へ寄せる */
    Object.keys(slots).forEach(function (k) {
      var sl = slots[k], j, best = 1.5, bx, bz;
      for (j = 1; j < R.length; j++) {
        var ax = R[j - 1][0], az = R[j - 1][1], ex = R[j][0] - ax, ez = R[j][1] - az, ll = ex * ex + ez * ez;
        var t = Math.max(0, Math.min(1, ((sl[0] - ax) * ex + (sl[1] - az) * ez) / ll)), px = ax + ex * t, pz = az + ez * t;
        var dd = Math.sqrt((sl[0] - px) * (sl[0] - px) + (sl[1] - pz) * (sl[1] - pz));
        if (dd < best) { best = dd; bx = px; bz = pz; }
      }
      if (bx !== undefined) { sl[0] = bx; sl[1] = bz; sl[3] = 0.5; }
    });
    /* 殿舎を金の縁で示す（at の名前で点ける）。道の途中（michi1〜3）は、前を通る方々の殿舎をまとめて示す */
    var marks = {}, views = {}, PASS = ['senyo', 'reikei', 'jogan', 'jonei', 'toka', 'kokiden'], gold = K.mat('#f6c84a', { basic: true, fog: false });
    PLAN.halls.forEach(function (h) {
      var c = marks[h.id] = K.grp(g, 0, 0, 0), w = h.w + 1.3, dd = h.d + 1.3, y = 2.12; c.userData.dyn = true; c.visible = false;
      [[0, 1], [0, -1]].forEach(function (q) { K.bx(c, w + 0.24, 0.2, 0.24, gold, h.x, y, h.z + q[1] * dd / 2, 0, false); });
      [1, -1].forEach(function (q) { K.bx(c, 0.24, 0.2, dd, gold, h.x + q * w / 2, y, h.z, 0, false); });
      K.pl(c, w + 2.2, dd + 2.2, K.mat('#ffe08a', { basic: true, fog: false }), h.x, 0.07, h.z);
      if (h.key) views[h.id] = { t: [h.x, 1.2, h.z], az: -0.5, el: 0.74, rh: 8.5, rv: 8 };
    });
    views.michi2 = { t: [-0.5, 1, -14.5], az: -0.5, el: 0.86, rh: 17, rv: 12 };
    function mark(at) { for (var k in marks) marks[k].visible = k === at || /^michi/.test(at || '') && PASS.indexOf(k) >= 0; }
    var d = { g: g, slots: slots, views: views, mark: mark, cam: { t: [1.5, 0, -8.5], az: -0.5, el: 0.9, rh: 31, rv: 21 }, figScale: 1.9, focusDist: 22, shadowR: 44, standing: 1, queue: 1, amb: { x: 0, z: -8, r: 30, y: 16 }, outdoor: 1 };
    return finish(d, env);
  }

  /* ---------- 北山：山桜と霞。高みから僧坊を見下ろす ---------- */
  function kitayama(env, opt) {
    var g = new T.Group(), m = M(), r = K.rng(91), i;
    function H(x, z) {
      return 9.5 * Math.exp(-((x + 15) * (x + 15) + (z + 15) * (z + 15)) / 150) + 7.5 * Math.exp(-((x - 17) * (x - 17) + (z + 19) * (z + 19)) / 190)
        + 5.2 * Math.exp(-((x - 11) * (x - 11) + (z - 9) * (z - 9)) / 34) + 3 * Math.exp(-((x + 22) * (x + 22) + (z - 10) * (z - 10)) / 90)
        + 0.35 * Math.sin(x * 0.5) * Math.cos(z * 0.45);
    }
    var win = env.season === 'winter', aut = env.season === 'autumn';
    var lo = K.col(win ? '#e6eaec' : aut ? '#b7a56a' : '#a9b57a'), mid = K.col(win ? '#cfd8dc' : aut ? '#9a8a52' : '#6f9a72'), hi = K.col(win ? '#f4f6f8' : '#4f7f78');
    var res = env.low ? 66 : 108;
    /* 四角い板の端を見せない：中ほどは細かく、外へ行くほど粗く 180 四方まで広げ、外まわりは遠山のうねりにする */
    function ax(t) { t = (t - 0.5) * 2; return 34 * t + (t < 0 ? -1 : 1) * 56 * Math.pow(Math.abs(t), 4); }
    function far(x, z) { var q = Math.sqrt(x * x + z * z), k = K.clamp((q - 33) / 26, 0, 1); return k * k * (3 - 2 * k) * (5.5 + 5 * Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.09) + 3 * Math.sin(z * 0.17 - x * 0.05)) * (z > 20 || x > 30 ? 0.35 : 1); }
    var sg = K.surf(res, res, function (u, v, o) { o[0] = ax(u); o[2] = ax(v); o[1] = H(o[0], o[2]) + far(o[0], o[2]); }, false, false);
    var b = new K.Builder(); b.add(sg, function (v, out) { var t = K.clamp(v.y / 8, 0, 1); if (t < 0.4) out.copy(lo).lerp(mid, t / 0.4); else out.copy(mid).lerp(hi, (t - 0.4) / 0.6);
      return out.multiplyScalar(0.94 + 0.064 * Math.cos(v.x + v.z * 0.4) + 0.065 * Math.sin(v.z * 1.38 - v.x * 0.46)); }); sg.dispose();
    var ter = new T.Mesh(b.build(), K.mat('#ffffff', { vc: true })); ter.receiveShadow = true; ter.userData.dyn = true; g.add(ter);
    /* つづら折りの道 */
    var road = new T.CatmullRomCurve3([[-2.5, 1.8], [-0.6, 3.2], [1, 3.2], [3.5, 2.2], [5.5, 4.8], [7.2, 4.4], [9.2, 7.2], [10.6, 8.6], [10.7, 12.2], [14, 15], [20, 21]].map(function (p) { return new T.Vector3(p[0], 0, p[1]); }));
    var ribbon = K.surf(144, 4, function (u, v, o) {
      var p = road.getPoint(u), tangent = road.getTangent(u), w = (v - 0.5) * (1.08 + 0.12 * Math.sin(u * 64));
      o[0] = p.x - tangent.z * w; o[2] = p.z + tangent.x * w;
      o[1] = H(o[0], o[2]) + (env.low ? 0.11 : 0.055);
    });
    var trail = new T.Mesh(ribbon, K.mat(win ? '#d8d2c2' : '#d2c29a'));
    trail.receiveShadow = true; g.add(trail);
    for (i = 1; i < 48; i++) {
      var p = road.getPoint(i / 48), tangent = road.getTangent(i / 48), w = (i % 2 ? 1 : -1) * (0.95 + 0.32 * Math.sin(i));
      var px = p.x - tangent.z * w, pz = p.z + tangent.x * w;
      rock(g, px, H(px, pz), pz, 0.17 + 0.08 * Math.sin(1.7 * i));
    }
    /* 僧坊（見下ろす小さな屋根）と小柴垣 */
    var bx = -4.5, bz = 0, by = H(bx, bz);
    K.bx(g, 6.4, 0.5, 4.4, m.slab, bx, by + 0.25, bz); K.bx(g, 5.4, 1.4, 3.4, K.mat('#ddd1b6'), bx, by + 1.2, bz);
    var rf = new T.Mesh(K.roof(7.6, 5.6, 1.9), win ? K.mat('#e9edf0') : m.hiwada); rf.position.set(bx, by + 1.9, bz); rf.castShadow = true; g.add(rf);
    K.bx(g, 3.2, 0.45, 2.6, m.slab, bx + 5.4, by + 0.22, bz - 1.4); var rf2 = new T.Mesh(K.roof(4, 3.4, 1.3), win ? K.mat('#e9edf0') : m.hiwada); rf2.position.set(bx + 5.4, by + 1.5, bz - 1.4); g.add(rf2); K.bx(g, 2.6, 1.1, 2.0, K.mat('#ddd1b6'), bx + 5.4, by + 0.95, bz - 1.4);
    var prev;
    for (i = 0; i <= 80; i++) {
      var a = i / 80 * PI * 2, fx = bx + 1.6 + Math.cos(a) * 7.2, fz = bz - 0.4 + Math.sin(a) * 4.8;
      if (Math.abs(a - 0.6) < 0.17) { prev = null; continue; }
      var fy = H(fx, fz);
      K.bx(g, 0.1, 0.95, 0.1, m.shiba, fx, fy + 0.45, fz);
      if (prev) {
        var len = Math.hypot(fx - prev.x, fz - prev.z);
        for (var h = 0.27; h < 0.9; h += 0.41) {
          var rail = beam(g, prev.x, prev.z, fx, fz, (fy + prev.y) / 2 + h, 0.069, m.shiba);
          rail.rotation.z = Math.atan2(fy - prev.y, len);
          rail.scale.x *= Math.hypot(len, fy - prev.y) / len;
        }
      }
      prev = { x: fx, y: fy, z: fz };
    }
    var lb = K.label('僧坊', { bg: 'rgba(250,244,228,.95)' }); lb.userData.label.px = 44; lb.position.set(bx, by + 4.2, bz); g.add(lb);
    /* 聖の岩屋（高い峰の上） */
    var ix = -14, iz = -13.5, iy = H(ix, iz);
    rock(g, ix - 1.4, iy, iz - 0.6, 2.2); rock(g, ix + 1.5, iy, iz - 0.9, 1.9); rock(g, ix, iy + 1.6, iz - 1.1, 2.3);
    K.bx(g, 1.5, 1.5, 0.4, K.mat('#2a2622'), ix, iy + 0.75, iz - 0.1);
    var lb2 = K.label('聖の岩屋', { bg: 'rgba(250,244,228,.95)' }); lb2.userData.label.px = 52; lb2.position.set(ix, iy + 4.4, iz - 1); g.add(lb2);
    /* 山桜・松 */
    var n = env.low ? 26 : 60, c = LEAF.sakura[env.season];
    for (i = 0; i < n; i++) {
      var x = (r() - 0.5) * 60, z = (r() - 0.5) * 56 - 3, y = H(x, z), pine = r() < 0.3, sc = 0.7 + r() * 0.8;
      if (Math.abs(x - bx - 1.6) < 8 && Math.abs(z - bz) < 5.6) continue; if (Math.abs(x - 10.5) < 2.6 && Math.abs(z - 8.5) < 2.6) continue;
      K.cy(g, 0.12 * sc, 1.5 * sc, m.miki, x, y, z, 5);
      var col = pine ? [WA.matsu, '#4a6846'] : c;
      if (col) distantCrown(g, x, y, z, sc, col, pine, env.season === 'spring');
      else K.bx(g, 1.6 * sc, 0.06, 0.06, m.miki, x, y + 1.5 * sc, z, i);
      if (win) { var sn = new T.Mesh(K.G.ico(0), m.yuki); sn.scale.set(1.0 * sc, 0.25 * sc, 1.0 * sc); sn.position.set(x, y + (col ? 2.7 : 1.6) * sc, z); g.add(sn); }
    }
    /* 霞と金雲 */
    /* 麓をめぐる霞の海：外へ行くほど濃く、空の色へ溶ける。遠山はその上に頭を出す */
    var sea = K.pl(null, 330, 330, K.mat(opt && opt.bg || '#eadfc2', { map: K.tex.umi(), basic: true, transparent: true, depthWrite: false, fog: false }), 0, 1.7, -2);
    sea.material.toneMapped = false; sea.renderOrder = 5; sea.receiveShadow = false; sea.userData.dyn = true; g.add(sea);
    kasumi(g, env, -4, 5.2, -9, 44, 9); kasumi(g, env, 8, 3.2, -2, 36, 7); kasumi(g, env, -10, 2.4, 6, 30, 6); kasumi(g, env, 4, 7.5, -20, 50, 9);
    kinun(g, -26, 8, -30, 30, 10); kinun(g, 26, 9, -32, 30, 10, 0.1); kinun(g, 30, 3, 8, 20, 9, 1.2); kinun(g, -30, 4, 14, 22, 9, 0.2); kinun(g, -2, 3.5, 22, 34, 9);
    function f(x, z, ry) { return [x, z, ry || 0, H(x, z) + 0.02]; }
    var slots = {
      takami: f(10.6, 8.6, PI + 0.75), sakamichi: f(4.6, 3.6, 0.6), iwaya: f(-13.6, -11.6, 0.4),
      kami: f(-13.6, -11.6, 0.4), kamiL: f(-15.4, -11.2, 0.7), kamiR: f(-11.8, -11.4, 0.1), naka: f(10.6, 8.6, PI + 0.75), nakaL: f(9.0, 9.4, PI + 0.6), nakaR: f(12.0, 8.0, PI + 0.9),
      shimo: f(4.6, 3.6, 0.6), shimoL: f(2.4, 3.2, 0.9), shimoR: f(6.6, 4.6, 0.3), sunoko: f(0.5, 2.2, 0.4), niwa: f(-0.5, 3.4, 0.2), misu: f(1.6, -1.4, 0.8), to: f(-2.4, 2.6, 0.5)
    };
    var d = { g: g, slots: slots, cam: { t: [-1.5, 6.1, -3.8], az: 0.52, el: 0.65, rh: 22, rv: 15.5 }, figScale: 2.0, focusDist: 17, shadowR: 34, standing: 1, amb: { x: 0, z: 0, r: 24, y: 16 }, outdoor: 1 };
    /* 高みの二人の肩ごしに、下の僧坊まで見おろす */
    d.views = { takami: { t: [slots.takami[0] - 0.6, slots.takami[3] + 2.2, slots.takami[1] - 1], az: 0.61, el: 0.42, rh: 3.4, rv: 3.3,
      empty: { t: [bx + 1.5, by + 1.05, bz + 0.35], az: 0.63, el: 0.49, rh: 8.2, rv: 4.8 } } };
    return finish(d, env);
  }

  /* ---------- 聖の岩屋：岩の洞の中。奥に本尊の壇と灯、左の口から外の光と桜 ---------- */
  function iwaya(env) {
    var g = new T.Group(), m = M(), r = K.rng(37), i, n = env.low ? 34 : 60;
    var dark = K.col('#3a322c'), mid = K.col('#76675a'), lit = K.col('#a08c76');
    function wob(a, y) { return 0.32 * Math.sin(a * 5 + y * 2.1) + 0.2 * Math.sin(a * 11 - y * 3.4) + 0.13 * Math.cos(a * 23 + y * 6) + 0.08 * Math.sin(a * 41 + y * 11); }
    /* 岩の壁：右手前から奥をまわり、左手前の口の手前まで。上は内へせり出す（天井は吹抜で省く） */
    var wall = K.surf(n * 2, n, function (u, v, o) {
      var a = K.lerp(-0.28, PI * 0.93, u), y = v * 3.5, k = 1 + 0.06 * wob(a, y) - 0.2 * v * v;
      o[0] = Math.cos(a) * 5.0 * k; o[1] = y - 0.1; o[2] = -0.4 - Math.sin(a) * 4.1 * k;
    }, false, false);
    var b = new K.Builder(); b.add(wall, function (v, out) { var t = 0.5 + 0.5 * Math.sin(v.x * 2.3 + v.y * 4 + v.z * 1.7) * Math.cos(v.y * 2.2 - v.z * 3); out.copy(dark).lerp(mid, 0.35 + 0.5 * t); if (t > 0.8) out.lerp(lit, (t - 0.8) * 2.4); return out.multiplyScalar(1 - 0.13 * v.y); }); wall.dispose();
    var wm = new T.Mesh(b.build(), K.mat('#ffffff', { vc: true, side: T.DoubleSide, rough: 0.96 })); wm.receiveShadow = true; wm.userData.dyn = true; g.add(wm);
    solid(-4.6, -1, -4.9, 4.6, 3.4, -4.1); solid(4.6, -1, -4, 5.4, 3.4, 0.6); solid(-5.4, -1, -4, -4.6, 3.4, -1.5);
    /* 床：踏み固めた土。外の山肌へ続く */
    var soil = K.col(cool(env, '#8b7760')), out = K.col(cool(env, env.season === 'winter' ? '#dfe6ea' : env.season === 'autumn' ? '#9a8a52' : '#7f9466')), fl = K.surf(48, 48, function (u, v, o) {
      o[0] = (u - 0.5) * 90 * Math.pow(Math.abs(u - 0.5) * 2, 1.2); o[2] = (v - 0.5) * 90 * Math.pow(Math.abs(v - 0.5) * 2, 1.2);
      var q = Math.max(0, Math.sqrt(o[0] * o[0] + o[2] * o[2]) - 6.5); o[1] = 0.02 * Math.sin(o[0] * 3) * Math.cos(o[2] * 2.6) - 0.02 - q * 0.075 + 0.1 * Math.sin(o[0] * 0.8) * Math.min(1, q);
    }, false, false), fb = new K.Builder();
    fb.add(fl, function (v, o) { var q = K.clamp((Math.sqrt(v.x * v.x + v.z * v.z) - 5 + 0.5 * Math.sin(v.x * 2 + v.z)) / 2.2, 0, 1); return o.copy(soil).lerp(out, q).multiplyScalar(0.93 + 0.07 * Math.sin(v.x * 5 + v.z * 3)); }); fl.dispose();
    var floor = new T.Mesh(fb.build(), K.mat('#ffffff', { vc: true, rough: 0.95 })); floor.receiveShadow = true; floor.userData.dyn = true; g.add(floor);
    for (i = 0; i < 22; i++) { var a = K.lerp(-0.25, PI * 0.95, i / 21), q = 0.92 + r() * 0.12; rock(g, Math.cos(a) * 4.75 * q, -0.08, -0.4 - Math.sin(a) * 3.85 * q, 0.35 + r() * 0.42); }
    rock(g, 4.7, -0.1, 1.7, 0.8); rock(g, -5.4, -0.1, 0.9, 0.7); rock(g, -5.9, -0.2, 2.3, 0.45); rock(g, 5.6, -0.2, 2.9, 0.5);
    /* 本尊の壇：小さな金の仏、花、鈴 */
    K.bx(g, 1.7, 0.5, 0.62, m.wood, 1.9, 0.25, -3.5); K.bx(g, 1.8, 0.05, 0.7, m.kuro, 1.9, 0.52, -3.5);
    var bd = new T.Mesh(K.G.sph(10, 8), m.kin); bd.scale.set(0.19, 0.24, 0.16); bd.position.set(1.9, 0.8, -3.6); g.add(bd);
    var hd = new T.Mesh(K.G.sph(10, 8), m.kin); hd.scale.setScalar(0.1); hd.position.set(1.9, 1.11, -3.6); g.add(hd);
    var halo = new T.Mesh(K.G.disc(), K.mat(WA.kinpaku, { side: T.DoubleSide })); halo.scale.setScalar(0.3); halo.position.set(1.9, 1.03, -3.76); halo.rotation.x = PI / 2; g.add(halo);
    [-0.55, 0.55].forEach(function (o) { K.cy(g, 0.045, 0.14, K.mat('#8fa0a8'), 1.9 + o, 0.55, -3.45, 8); for (var j = 0; j < 14; j++) { var f = new T.Mesh(K.G.sph(6, 5), j % 3 ? K.mat('#4d6b45') : K.mat(env.season === 'winter' ? '#e8e2d2' : WA.sakura)), th = j * 2.4, rr = 0.03 + 0.05 * r(); f.scale.set(0.034, 0.02, 0.034); f.rotation.set(r() * 2, th, r()); f.position.set(1.9 + o + Math.cos(th) * rr, 0.72 + j * 0.012, -3.45 + Math.sin(th) * rr); g.add(f); } });
    K.cy(g, 0.09, 0.1, m.kin, 1.45, 0.55, -3.35, 10);
    /* 筵（むしろ）：聖の座、客の座 */
    function mushiro(x, z, w, d) { K.bx(g, w, 0.03, d, K.mat('#a8925c'), x, 0.015, z); K.pl(g, w - 0.08, d - 0.08, m.tatami, x, 0.034, z, w * 2, d * 4); }
    mushiro(0.4, -2.7, 1.7, 1.2); mushiro(0.0, -0.75, 2.6, 1.25);
    toudai(g, env, 1.45, -2.2); toudai(g, env, -2.7, -2.9);
    K.bx(g, 0.7, 0.42, 0.42, m.kuro, -1.7, 0.21, -3.3); K.bx(g, 0.34, 0.05, 0.24, K.mat('#efe6d0'), -1.7, 0.45, -3.3);   // 経箱
    /* 洞の口の外：山桜と松 */
    tree(g, env, 'sakura', -7.4, -0.3, -0.2, 1.15, 52); tree(g, env, 'matsu', -9.6, -0.5, -4.4, 1.2, 53); tree(g, env, 'sakura', -10.5, -0.5, 4.2, 1.2, 54); tree(g, env, 'sakura', 7.6, -0.4, 6.5, 1.1, 55); tree(g, env, 'matsu', 9.5, -0.5, 3.2, 1.1, 56); tree(g, env, 'sakura', -3.4, -0.5, 9.8, 1.0, 57);
    grass(g, env, -8.5, 1.6, -4.5, 4.4, -0.12, 18, 0.35); grass(g, env, 3.8, 2.2, 7.5, 5, -0.15, 18, 0.35);
    kasumi(g, env, -18.5, 1.4, 1, 20, 7);   /* ゆらいでも洞の中へは入らない */ kasumi(g, env, 6, 0.6, 13, 26, 7);
    var slots = {
      kami: [0.4, -2.7, 0.1, 0.03], kamiL: [-1.5, -2.5, 0.4, 0], kamiR: [2.5, -2.3, -0.4, 0], naka: [0.1, -0.75, PI * 0.86, 0.03], nakaL: [-2.1, -0.9, 1.2, 0], nakaR: [2.5, -0.8, -1.3, 0],
      shimo: [0.5, 1.2, PI, 0], shimoL: [-2.1, 1.0, 2.5, 0], shimoR: [2.7, 1.0, -2.5, 0], sunoko: [-3.6, 0.9, 2.2, 0], niwa: [-5.2, 3.2, PI * 0.8, -0.1], misu: [-3.4, -2.2, 1.0, 0], to: [-3.9, 0.3, 1.9, 0]
    };
    return finish({ g: g, slots: slots, beds: { naka: [0.1, -0.75] }, cam: { t: [0, 0.8, -1.3], az: 0.2, el: 0.42, rh: 4.6, rv: 2.6 }, figScale: 1.22, focusDist: 5.6, shadowR: 11, amb: { x: -6, z: 2, r: 6, y: 5 } }, env);
  }

  var BUILD = { iwaya: iwaya, kokyu: kokyu, kiritsubo: kiritsubo, seiryoden: seiryoden, kokiden: kokiden, watadono: watadono, sato: sato, kitayama: kitayama, soubou: soubou };
  S.STAGES = Object.keys(BUILD);
  S.build = function (stage, env, opt) {
    env.sway = []; env.lamps = []; env.drift = []; OCC = []; SOLID = [];
    var d = (BUILD[stage] || BUILD.kiritsubo)(env, opt);
    d.stage = BUILD[stage] ? stage : 'kiritsubo'; d.occ = OCC; d.solids = SOLID;
    return d;
  };

  /* ---------- 渡殿を渡る遊びの道：後宮の平面図を歩ける大きさに広げる ---------- */
  S.walk = function (env, cfg) {
    env.sway = []; env.lamps = []; env.drift = [];
    var g = new T.Group(), m = M(), SC = 2.0, P = pathOf(PLAN.route, SC), wd = 2.8, i, s;
    K.pl(g, 260, 260, K.mat(groundCol(env)), 0, -FH, -10);
    /* 殿舎：行く手の清涼殿だけは、本文に合わせて檜皮葺の屋根も描く。 */
    var labels = [];
    var destination;
    PLAN.halls.forEach(function (h) {
      var w = h.w * SC - 1.6, dd = h.d * SC - 1.6, x = h.x * SC, z = h.z * SC, wall = K.mat('#ffffff', { map: K.tex.kabe('misu'), side: T.DoubleSide }), wall2 = K.mat('#ffffff', { map: K.tex.kabe('shitomi'), side: T.DoubleSide });
      K.bx(g, w + 1.2, FH + 0.02, dd + 1.2, m.slab, x, -FH / 2, z);
      K.vp(g, w, PH + 0.2, wall, x, 0, z + dd / 2, 0, Math.round(w / KEN), 1); K.vp(g, w, PH + 0.2, wall2, x, 0, z - dd / 2, 0, Math.round(w / KEN), 1);
      K.vp(g, dd, PH + 0.2, wall, x - w / 2, 0, z, PI / 2, Math.round(dd / KEN), 1); K.vp(g, dd, PH + 0.2, wall2, x + w / 2, 0, z, PI / 2, Math.round(dd / KEN), 1);
      K.bx(g, w + 0.3, 0.3, dd + 0.3, m.nageshi, x, PH + 0.3, z);
      if (h.tree) tree(g, env, h.tree === 'fuji' ? 'kiri' : h.tree, x - w / 2 - 3.2, -FH, z + dd / 2 - 2, 1.1, h.x);
      if (h.id === 'seiryoden') {
        var roof = new T.Mesh(K.roof(w + 2.2, dd + 2.2, 3.6), m.hiwada);
        roof.position.set(x, PH + .46, z); g.add(roof);
        K.bx(g, .32, .24, dd - .8 * w, m.nageshi, x, PH + 4.06, z);
        destination = { x: x, z: z, eaves: z - dd / 2, height: PH + 4.06 };
      }
      /* 道にいちばん近い点に札 */
      var best = null, bd = 1e9;
      for (s = 0; s <= P.len; s += 1.5) { var q = P.at(s), cx = K.clamp(q.x, x - w / 2, x + w / 2), cz = K.clamp(q.z, z - dd / 2, z + dd / 2), di = Math.pow(q.x - cx, 2) + Math.pow(q.z - cz, 2); if (di < bd) { bd = di; best = [cx, cz, s]; } }
      if (best && bd < 90) { var lb = K.label(h.name.replace(/（.*/, ''), { world: 1.7, depthTest: true, edge: h.col || '#5c3f2a' }); lb.position.set(best[0], PH + 0.5, best[1] - (h.id === 'seiryoden' ? 2.0 : 0)); g.add(lb); labels.push({ s: best[2], name: h.name, id: h.id }); }
    });
    /* 廊：道に沿って 1 間ずつ */
    var n = Math.round(P.len / KEN), bl = P.len / n, sides = [];
    for (i = 0; i < n; i++) {
      var q = P.at((i + 0.5) * bl), a = P.at(i * bl + 0.01), b = P.at((i + 1) * bl - 0.01);
      if (Math.abs(a.dx - b.dx) + Math.abs(a.dz - b.dz) > 0.1) {            // 曲がり角は広い板敷に
        var cq = P.at(Math.round(((i + 0.5) * bl)));
        K.bx(g, wd + bl, 0.14, wd + bl, m.slab, q.x, -0.074, q.z); K.pl(g, wd + bl, wd + bl, m.ita, q.x, -0.001, q.z, 2, 2);
        continue;
      }
      var pat = ['open', 'misu', 'to', 'open', 'shitomi', 'misu', 'open'];
      corridorBay(g, env, q.x, q.z, q.dx, q.dz, bl + 0.02, wd, pat[i % 7], pat[(i * 3 + 2) % 7], i);
    }
    for (s = 4; s < P.len; s += 17) { var t = P.at(s); tree(g, env, (s / 17 | 0) % 2 ? 'matsu' : 'momiji', t.x - t.dz * 6.5, -FH, t.z + t.dx * 6.5, 1, s); }
    /* 行く手の清涼殿の入口：明るい御簾 */
    var e = P.at(P.len), gate = K.grp(g, e.x + e.dx * 1.2, 0, e.z + e.dz * 1.2, -Math.atan2(e.dz, e.dx) + PI / 2);
    K.cy(gate, 0.12, PH + 0.3, m.hashira, -1.5, 0, 0, 8); K.cy(gate, 0.12, PH + 0.3, m.hashira, 1.5, 0, 0, 8); K.bx(gate, 3.2, 0.18, 0.18, m.nageshi, 0, PH + 0.1, 0);
    misu(gate, env, 0, 0, 2.8, 0, 1.2, PH);
    var d = { g: g, destination: destination, path: P, labels: labels, SC: SC, wd: wd, slots: {}, figScale: 1, shadowR: 16, cam: { t: [0, 0, 0], az: 0, el: 0.5, rh: 8, rv: 6 }, amb: { x: 0, z: 0, r: 10, y: 6 }, follow: 1 };
    d.dynRoot = new T.Group(); d.dynRoot.userData.dyn = true; g.add(d.dynRoot);
    K.bake(g); d.sway = env.sway; d.lamps = env.lamps; d.drift = env.drift;
    return d;
  };
  S.KEN = KEN; S.FH = FH; S.PH = PH;
})(typeof window !== 'undefined' ? window : globalThis);
