/* 3D 舞台の人物（高精細版）—— 解剖学的な頭部・手の網目（CC0）に、平安の装束・髪・化粧を手続きで着せる。
 *   頭部・手のデータ（src/js/stage3d-hd-assets.js、約 4MB）は、表紙の絵が出たあと（先に物語を始めたらその時）に裏で読み込む（script タグを足す。file:// でも動く）。
 *   読み始めを頼むのは stage3d.js だけ。絵巻・画質 lite・WebGL の無い端末では読まない。
 *   届くまで・画質 low・読み込み失敗のときは、stage3d-figures.js の簡素な人形がそのまま使われる。
 *   届いたら、いま映っている舞台の人物もその場で差し替える（stage3d.js の hdSwap）。
 * 公開: GENJI.S3H = { loaded(), ready(), soon(), make(id, opts), onReady(fn) }
 * 網目の出典：Blender Studio「Human Base Meshes v1.2.0」（CC0）を姉妹作「鴻門の会」（MIT）が整えたもの。
 * 復号の手順は鴻門の会 koumon-heads.js / koumon-hands.js（同じ作者・MIT）にならう。 */
(function (root) {
  'use strict';
  var G = root.GENJI, T = root.THREE, K = G && G.S3K;
  if (!T || !K || !K.ok) return;
  var H = G.S3H = {}, doc = root.document, PI = Math.PI;

  /* ================= 読み込み ================= */
  var me = doc && doc.currentScript, BASE = '', VER = '';
  if (me && me.src) BASE = me.src.replace(/[?#].*$/, '').replace(/[^\/]*$/, '');
  /* 公開するとき tools/stamp.mjs が、データの版の印を data-assets に入れる（手元と dist では空） */
  if (me && me.getAttribute('data-assets')) VER = '?v=' + me.getAttribute('data-assets');
  var pending = null, waiters = [];
  H.loaded = function () { return !!(root.GJ3_HD_ASSETS && root.GJ3_HD_ASSETS.heads); };
  H.failed = false;
  H.onReady = function (fn) { if (H.loaded()) fn(); else if (waiters.indexOf(fn) < 0) waiters.push(fn); };
  function fire() { var w = waiters; waiters = []; w.forEach(function (f) { try { f(); } catch (e) { root.console && console.error('[S3H]', e); } }); }
  H.ready = function () {
    if (pending) return pending;
    if (H.loaded()) { pending = Promise.resolve(true); return pending; }
    pending = new Promise(function (res) {
      if (!doc) return res(false);
      /* 一枚 HTML（dist）では、データが <script type="text/plain" id="gj3-hd-data"> に埋め込まれている */
      var inl = doc.getElementById('gj3-hd-data');
      var s = doc.createElement('script');
      if (inl) { s.text = inl.textContent; doc.head.appendChild(s); return res(H.loaded()); }
      s.src = BASE + 'stage3d-hd-assets.js' + VER; s.async = true;
      s.onload = function () { res(H.loaded()); };
      s.onerror = function () { H.failed = true; res(false); };
      doc.head.appendChild(s);
    }).then(function (ok) { if (ok) fire(); return ok; });
    return pending;
  };
  /* 表紙の絵を先に出す：絵の読み込みが終わってから（絵が無ければすぐ）読み始める。物語が始まったら stage3d.js が ready() を直に呼ぶ */
  H.soon = function () {
    if (pending || !doc) return;
    root.setTimeout(function () {
      var img = doc.querySelector('.gj-cover img');
      if (!img || img.complete) return H.ready();
      img.addEventListener('load', H.ready); img.addEventListener('error', H.ready);
    }, 0);
  };

  /* ================= 復号（koumon-heads.js と同じ形式） ================= */
  function bytes(s) {
    var raw = root.atob(s), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function decodeIdx(encoded, count, encoding, vcount) {
    var raw = bytes(encoded), out = new Uint32Array(count), prev = 0, w = 0, off = 0;
    if (encoding !== 'delta-zigzag-varint') { var dv = new DataView(raw.buffer); for (var j = 0; j < count; j++) out[j] = dv.getUint16(j * 2, true); return out; }
    while (off < raw.length && w < count) {
      var v = 0, sh = 0, b;
      do { b = raw[off++]; v |= (b & 127) << sh; sh += 7; } while (b & 128);
      prev += (v >>> 1) ^ -(v & 1);
      out[w++] = prev < 0 ? 0 : prev >= vcount ? vcount - 1 : prev;
    }
    return out;
  }
  function decodeAttr(encoded, count, position, encoding, comps) {
    var raw = bytes(encoded), size = position ? 2 : 1, nc = comps || 3;
    if (!encoding) return raw;
    var res = new Uint8Array(count * size), view = new DataView(res.buffer), prev = [0, 0, 0], off = 0, w = 0, mask = position ? 65535 : 255;
    function num() { var v = 0, sh = 0, b; do { b = raw[off++]; v |= (b & 127) << sh; sh += 7; } while (b & 128); return v; }
    function put(d) { var ax = w % nc, v = (prev[ax] + d) & mask; prev[ax] = v; if (position) view.setUint16(w * 2, v, true); else res[w] = v; w++; }
    while (off < raw.length && w < count) {
      var v = num();
      if (v === 0) { var run = num(); while (run-- && w < count) put(0); }
      else put((v >>> 1) ^ -(v & 1));
    }
    return res;
  }
  /* 頭の部品 1 つ → 位置（Float32）・頂点色（0..1）・index */
  var RAW = {};
  function rawPart(role, q, kind) {
    var key = role + '|' + q + '|' + kind; if (RAW[key]) return RAW[key];
    var A = root.GJ3_HD_ASSETS, d = A.heads[role].lod[q][kind]; if (!d) return null;
    var pk = decodeAttr(d.p, d.v * 3, true, d.encoding && d.encoding.p), dv = new DataView(pk.buffer), pos = new Float32Array(d.v * 3), i;
    for (i = 0; i < pos.length; i++) pos[i] = dv.getInt16(i * 2, true) * A.quantization;
    var col = null;
    if (d.c) { var c = decodeAttr(d.c, d.v * 3, false, d.encoding && d.encoding.c); col = new Float32Array(d.v * 3); for (i = 0; i < col.length; i++) col[i] = c[i] / 255; }
    var idx = decodeIdx(A.indices[d.i], d.t * 3, A.indexEncoding, d.v), uv = null;
    if (d.uv) { var uq = decodeAttr(A.uvs[d.uv], d.v * 2, true, 'delta-rle-v1', 2), uvv = new DataView(uq.buffer); uv = new Float32Array(d.v * 2); for (i = 0; i < uv.length; i++) uv[i] = uvv.getUint16(i * 2, true) / 65535; }
    var dn = null;   /* 表情（微笑み）なしへの差（モーフ） */
    if (d.dn) { var dq = decodeAttr(d.dn, d.v * 3, true, 'delta-rle-v1'), dvv = new DataView(dq.buffer); dn = new Float32Array(d.v * 3); for (i = 0; i < dn.length; i++) dn[i] = dvv.getInt16(i * 2, true) * A.quantization; }
    return (RAW[key] = { pos: pos, col: col, idx: idx, v: d.v, uv: uv, dn: dn });
  }

  /* ================= 色の道具 ================= */
  function lin(hex) { return K.col(hex); }
  function smooth(a, b, x) { var t = K.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function mixc(out, a, b, t) { out.r = a.r + (b.r - a.r) * t; out.g = a.g + (b.g - a.g) * t; out.b = a.b + (b.b - a.b) * t; return out; }

  /* ================= 手続きテクスチャ ================= */
  var TX = {};
  function ctex(name, w, h, draw, rep) {
    if (TX[name]) return TX[name];
    var t = new T.CanvasTexture(K.canvas(w, h, draw));
    if (rep !== false) t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 4; t._gjShared = true;
    return (TX[name] = t);
  }
  /* 髪の筋（明暗の細い縦すじ。bumpMap と色の両方に使う） */
  function hairTex() {
    return ctex('hair', 256, 256, function (g, w, h) {
      var r = K.rng(17), x, i;
      g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, w, h);
      for (i = 0; i < 900; i++) {
        x = r() * w; var l = 0.3 + r() * 0.7, c = (80 + r() * 90) | 0;
        g.strokeStyle = 'rgba(' + c + ',' + c + ',' + c + ',' + (0.25 + r() * 0.4) + ')'; g.lineWidth = 0.6 + r() * 1.4;
        g.beginPath(); var y0 = r() * h; g.moveTo(x, y0); g.bezierCurveTo(x + (r() - 0.5) * 6, y0 + h * l * 0.33, x + (r() - 0.5) * 6, y0 + h * l * 0.66, x + (r() - 0.5) * 4, y0 + h * l); g.stroke();
        g.beginPath(); g.moveTo(x, y0 - h); g.bezierCurveTo(x + (r() - 0.5) * 6, y0 - h + h * l * 0.33, x, y0 - h + h * l * 0.66, x, y0 - h + h * l); g.stroke();
      }
    });
  }
  /* 絹の地紋（ごく淡い菱文と織り目）。頂点色に掛ける */
  function silkTex() {
    return ctex('silk', 256, 256, function (g, w, h) {
      var im = g.createImageData(w, h), d = im.data, x, y, r = K.rng(5);
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
        var i = (y * w + x) * 4, weave = ((x + y) % 2 ? 3 : -3) + (y % 4 < 2 ? 2 : -2), dia = Math.abs(((x + y) % 64) - 32) + Math.abs(((x - y + 256) % 64) - 32);
        /* 有職文様：菱の格子と、菱の中の小さな花菱（四弁）。白っぽく浮く織りの文様として、ごく控えめに */
        var cx2 = ((x % 64) + 64) % 64 - 32, cy2 = ((y % 64) + 64) % 64 - 32, pr = Math.abs(cx2) + Math.abs(cy2);
        var petal = pr < 9 && (Math.abs(cx2) < 2.5 || Math.abs(cy2) < 2.5) ? 1 : 0, kk = pr > 3 && pr < 9 && Math.abs(Math.abs(cx2) - Math.abs(cy2)) < 2.2 ? 1 : 0;
        var hishi = dia > 28 && dia < 32 ? -11 : 0, flower = (petal || kk) ? 9 : 0, n = (r() - 0.5) * 6, v = 236 + weave + hishi + flower + n;
        d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
      }
      g.putImageData(im, 0, 0);
    });
  }
  /* 袿の丸文（まるもん）：大きな丸の中に四弁の花を、白く浮く織りの文様として。一つのくり返しに一つ */
  function maruTex() {
    return ctex('maru', 256, 256, function (g, w, h) {
      var im = g.createImageData(w, h), d = im.data, x, y, r = K.rng(9);
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
        var i = (y * w + x) * 4, weave = ((x + y) % 2 ? 3 : -3) + (y % 4 < 2 ? 2 : -2);
        var dx = x - w / 2 + 0.5, dy = y - h / 2 + 0.5, rr = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx);
        var ring = rr > 78 && rr < 90 ? 1 : 0;
        var pet = 48 * Math.abs(Math.cos(2 * a)) + 10, flower = rr < pet && rr > 6 ? 1 : 0, core = rr < 10 ? 1 : 0;
        var ray = rr > 54 && rr < 74 && Math.abs(Math.sin(a * 8)) < 0.18 ? 1 : 0;
        var v = 214 + weave + (r() - 0.5) * 5 + 34 * Math.max(ring, flower * 0.9, ray * 0.7) - 14 * core;
        d[i] = d[i + 1] = d[i + 2] = Math.min(255, v); d[i + 3] = 255;
      }
      g.putImageData(im, 0, 0);
    });
  }
  function silkBump() {
    return ctex('silkb', 128, 128, function (g, w, h) {
      var im = g.createImageData(w, h), d = im.data, x, y;
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) { var i = (y * w + x) * 4, v = 128 + ((x % 2) ? 30 : -30) * (y % 2 ? 1 : -1); d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
      g.putImageData(im, 0, 0);
    });
  }

  /* ================= 頭 ================= */
  var GEO = {};
  /* CC0 の頭。目尻の傾き、瞼の開き、目幅、虹彩、眉の高さ・反り・太さ、
     鼻梁・頬骨・顎先の前後、口角。距離の単位は mm。 */
  function features(slant, aperture, span, iris, brow, arch, weight, bridge, cheek, chin, smile) {
    return { slant: slant, aperture: aperture, span: span, iris: iris, brow: brow, arch: arch,
      weight: weight, bridge: bridge, cheek: cheek, chin: chin, smile: smile };
  }
  var COURT = [
    features(0.21, 1.04, 1.12, 0.51, 45, 6, 2.6, 4, -2, 1, -1),
    features(-0.09, 1.58, 0.96, 0.61, 44, 3, 4, -4, 5, -3, 2),
    features(0.02, 0.89, 1.04, 0.49, 42, 1, 3.6, 2, 2, 4, -2)
  ];
  var FEATURES = {
    genji: features(0.078, 1.49, 1.07, 0.65, 39.3, 4.8, 3.4, 1.4, 0.8, 3.0, 2.3),
    mikado: features(0.095, 1.18, 1.09, 0.55, 44, 2.8, 3.4, 2, 2, 0, 0),
    koremitsu: features(0.16, 1.48, 0.98, 0.56, 42, 5.6, 4, -2, 3, 2, 1.7),
    hijiri: features(-0.15, 1.05, 1.05, 0.52, 42, -2, 3, 3, -3, 1, 0.8)
  };
  // 「鴻門の会」の portrait_form と同じく、額・こめかみ・頬骨・頬・顎角・顎先の幅を別々に補間する。
  var BANDS = [0.085, 0.045, 0.005, -0.025, -0.047, -0.067];
  function planes(face, widths, hollow, angle, ala, hood, bag) {
    Object.assign(face, { widths: widths, hollow: hollow, angle: angle, ala: ala, hood: hood, bag: bag });
  }
  planes(FEATURES.genji,     [1, 1, 1.008, 0.98, 0.97, 0.92], 0.6, 0.8, -1.4, 0.3, 0.4);
  planes(FEATURES.mikado,    [1, 1.01, 1.04, 1.06, 1.03, 1], 1.2, 1, -0.4, 1.2, 0.9);
  planes(FEATURES.koremitsu, [1, 1.02, 1.05, 1.03, 1.06, 1.03], 1.4, 2, 1.4, 0.6, 0.3);
  planes(FEATURES.hijiri,    [1, 0.99, 1.04, 0.98, 0.97, 1.04], 3, 0, -0.6, 2, 2.4);
  planes(COURT[0], [1, 0.99, 1, 0.96, 0.95, 0.91], 2.5, -1, -1.3, 0.5, 0.3);
  planes(COURT[1], [1, 1.04, 1.10, 1.13, 1.12, 1.10], -1.6, 0, 2, 0.8, 1.2);
  planes(COURT[2], [1, 1.02, 1.02, 1.05, 1.09, 1.15], 2, 2.4, 0.4, 1.6, 1.4);
  function bandWidth(face, y) {
    var i = 1;
    while (i < BANDS.length - 1 && y < BANDS[i]) i++;
    return K.lerp(face.widths[i], face.widths[i-1], smooth(BANDS[i], BANDS[i-1], y));
  }
  function bell(x, w) { return Math.exp(-x * x / (w * w)); }
  var COURT_LIFT = [0, 0.006, -0.005];
  function mouthHeight(role, look) {
    if (look.person === 'genji') return -0.031;
    if (look.person === 'kandachime') return -0.036 + COURT_LIFT[look.variant || 0];
    return role === 'female' ? -0.042 : role === 'young' ? -0.029 : role === 'elder' ? -0.040 : -0.036;
  }
  function featuresOf(look) {
    return look.person === 'kandachime' ? COURT[look.variant || 0] : FEATURES[look.person];
  }
  /* 役ごとの頭の網目（子どもの比率への変形・肌の塗り分けを含む）。同じ鍵は使い回す */
  function headGeo(role, q, look) {
    var key = [role, q, look.person, look.variant, look.tone, look.child || 0, look.paint || ''].join('|');
    if (GEO[key]) return GEO[key];
    var R = rawPart(role, q, 'skin'), n = R.v, pos = new Float32Array(R.pos), col = new Float32Array(n * 3), i;
    var child = look.child || 0, A = root.GJ3_HD_ASSETS.heads[role], eyeY = A.anchors.eyes[0].center[1];
    /* 子ども：顔の下半分を短く、あごを細く、首を短く */
    if (child) for (i = 0; i < n; i++) {
      var x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      if (y < eyeY) { var k = 1 - 0.2 * child; pos[i * 3 + 1] = eyeY + (y - eyeY) * k; if (y < eyeY - 0.03) pos[i * 3] = x * (1 - 0.1 * child * smooth(eyeY - 0.03, -0.08, y)); }
      if (y > eyeY + 0.02) { var s = 1 + 0.06 * child * smooth(eyeY + 0.02, 0.1, y); pos[i * 3] = x * s; pos[i * 3 + 2] = (z + 0.01) * s - 0.01; pos[i * 3 + 1] = eyeY + 0.02 + (y - eyeY - 0.02) * (1 + 0.04 * child); }
    }
    var face = featuresOf(look), eyeX = Math.abs(A.anchors.eyes[0].center[0]);
    // 男性は眉間の隆起を抑え、鼻先を少し引く。若い顔は下顎を短く。
    if (role !== 'female') for (i = 0; i < n * 3; i += 3) {
      var ax = Math.abs(pos[i]), yy = pos[i + 1], zz = pos[i + 2];
      // 冠に隠れる額の上部だけを内側に収め、俯いた時の突き抜けを防ぐ。
      if (look.person === 'mikado' || look.person === 'kandachime') {
        var tuck = smooth(0.049, 0.068, yy) * smooth(0.032, 0.07, zz);
        pos[i + 2] -= 0.012 * tuck;
      }
      var socket = smooth(0, 0.014, ax) * Math.exp(-Math.pow((ax - Math.abs(A.anchors.eyes[0].center[0])) / 0.022, 2) - Math.pow((yy - eyeY) / 0.019, 2)) * smooth(0.036, 0.061, zz);
      var rise = face ? face.slant * (ax - eyeX) : 0;
      pos[i + 1] += socket * (rise + (yy - eyeY) * (face ? face.aperture - 1 : role === 'young' ? 0.42 : 0.21));
      if (face) pos[i] += Math.sign(pos[i]) * (ax - eyeX) * (face.span - 1) * socket;
      var front = smooth(0.018, 0.057, zz), youth = role === 'young';
      var nose = Math.exp(-ax * ax / 0.0005 - yy * yy / 0.00049) * smooth(0.065, 0.092, zz);
      var lower = front * smooth(0.016,-0.044,yy);
      var court = look.person === 'kandachime', v = look.variant || 0;
      pos[i] *= 1 - nose * 0.11;
      if (look.person === 'genji') {
        // 鼻根から鼻先へ傾斜を通す。小鼻と鼻先は別々に下げ、口元の突出を抑える。
        var nasal = bell(ax, 0.013) * bell(yy - 0.001, 0.015) * smooth(0.072, 0.09, zz);
        pos[i + 1] -= 0.005 * nasal + 0.003 * smooth(0.01, -0.058, yy) * front;
        pos[i + 2] += front * (0.003 * bell(ax, 0.009) * bell(yy - 0.015, 0.014)
          + 0.0024 * bell(ax, 0.007) * bell(yy + 0.004, 0.008)
          - 0.004 * bell(ax, 0.024) * bell(yy + 0.032, 0.014));
        // 頭を肩の上へ引き、顎下から下だけを盤領の中心へ戻す。
        var nape = smooth(-0.018, -0.093, yy) * (1 - smooth(0.038, 0.065, zz));
        var collar = smooth(-0.042, -0.119, yy);
        pos[i] *= 1 - 0.18 * collar;
        pos[i + 2] += 0.015 * nape + collar * (0.002 - 0.14 * zz) * (1 - front);
      }
      if (look.person === 'koremitsu') {
        // 狩衣の襟を首の左右が突き抜けないよう、首の根元だけを絞る。
        var baseNeck = smooth(-0.052, -0.092, yy);
        pos[i] *= 1 - 0.24 * baseNeck;
        pos[i + 2] *= 1 - 0.22 * baseNeck;
      }
      if (court) pos[i + 1] += COURT_LIFT[v] * lower;
      pos[i + 1] += (youth ? 0.009 : 0.004) * smooth(0.012, -0.068, yy) * front;
      pos[i + 2] -= nose * (youth ? 0.006 : 0.004);
      if (face) {
        var side = Math.sign(pos[i]) * smooth(0, 0.008, ax);
        var cheek = bell(ax - 0.044, 0.017) * bell(yy - 0.003, 0.019);
        var chin = bell(ax, 0.029) * bell(yy + 0.063, 0.015);
        var neck = smooth(-0.087, -0.063, yy);
        pos[i] *= 1 + (bandWidth(face, yy) - 1) * neck * front;
        pos[i] += 0.001 * side * front * (face.angle * bell(ax - 0.041, 0.016) * bell(yy + 0.05, 0.013)
          + face.ala * bell(ax - 0.012, 0.007) * bell(yy + 0.01, 0.011));
        pos[i + 2] += 0.001 * front * (face.bridge * (0.75 * nose + 0.42 * bell(ax, 0.007) * bell(yy - 0.018, 0.019))
          + face.cheek * cheek + face.chin * chin - face.hollow * bell(ax - 0.039, 0.016) * bell(yy + 0.026, 0.018)
          + bell(ax - eyeX, 0.018) * (face.hood * bell(yy - eyeY - 0.009, 0.005) + face.bag * bell(yy - eyeY + 0.010, 0.006)));
        pos[i + 1] += 0.001 * face.smile * front * Math.exp(-Math.pow((ax - 0.019) / 0.009, 2) - Math.pow((yy + 0.04) / 0.012, 2));
      }
    }
    /* 肌の色：網目の頂点色の明暗（彫りの陰影）は残し、色味だけを役の肌（白粉など）へ */
    var M = [0, 0, 0];
    for (i = 0; i < n * 3; i++) M[i % 3] += R.col[i];
    M = M.map(function (v) { return v / n; });
    var base = lin(look.tone), beni = lin(look.lip || '#a8202a'), ink = lin('#2a2226'), blush = lin(look.blush || '#e0a0a0'), c = new T.Color(), tmp = new T.Color();
    var fem = role === 'female';
    for (i = 0; i < n; i++) {
      var x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      var vr = R.col[i * 3] / M[0], vg = R.col[i * 3 + 1] / M[1], vb = R.col[i * 3 + 2] / M[2];
      var lum = (vr + vg + vb) / 3, red = K.clamp((vr - vg) * 1.5, 0, 1);
      var d = 1 + (lum - 1) * (look.paint === 'oshiroi' ? 0.45 : 0.75);
      c.setRGB(base.r * d, base.g * d, base.b * d);
      /* 口紅：女は小さく（唇の中ほどだけ）、男・子は控えめに地の赤み */
      var mouthY = mouthHeight(role, look);
      var lipM = smooth(0.06, 0.08, z) * (1 - smooth(fem ? 0.004 : 0.014, fem ? 0.011 : 0.022, Math.abs(x))) * (1 - smooth(0.006, 0.012, Math.abs(y - mouthY)));
      lipM = K.clamp(lipM * (0.4 + red * 1.6), 0, 1);
      if (lipM > 0) mixc(c, c, look.paint === 'oshiroi' ? beni : tmp.copy(base).lerp(beni, 0.35), Math.min(1, lipM * (fem ? 1 : 2.3)) * (look.paint === 'oshiroi' ? 0.8 : 0.6));
      /* 頬のほのかな赤み（子ども・若い女） */
      if (look.cheek) { var ch = Math.exp(-(Math.pow(Math.abs(x) - 0.036, 2) + Math.pow(y + 0.008, 2)) / 0.00035) * smooth(0.03, 0.06, z); mixc(c, c, blush, ch * look.cheek); }
      /* 引眉（殿上眉）：もとの眉の上、額の高いところにぼかした墨 */
      if (look.paint === 'oshiroi' && !child) {
        var bx = Math.abs(x) - 0.022, by = y - 0.058 + bx * 0.12, mb = Math.exp(-(bx * bx / 0.00014 + by * by / 0.00002)) * smooth(0.04, 0.07, z);
        mixc(c, c, ink, K.clamp(mb * 0.8, 0, 0.6));
      }
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    g.setIndex(new T.BufferAttribute(R.idx, 1));
    // 若い男性の原型には鼻根で左右の面が重なる細い帯がある。断面を揃え、光の筋を消す。
    if (role === 'young') for (i = 0; i < n * 3; i += 3) {
      var px = pos[i], py = pos[i + 1], pz = pos[i + 2];
      var band = smooth(0.006, 0.002, Math.abs(px)) * smooth(0.009, 0.017, py) * smooth(0.04, 0.031, py) * smooth(0.074, 0.082, pz);
      var ridge = 0.0843 + 17 * Math.pow(py - 0.03, 2) + 0.0016 * smooth(0.027, 0.014, py) - 110 * px * px;
      if (look.person === 'genji') {
        ridge = 0.085 + 0.34 * Math.max(0, 0.029 - py) - 105 * px * px;
        band = smooth(0.009, 0.002, Math.abs(px)) * smooth(-0.003, 0.007, py) * smooth(0.04, 0.031, py) * smooth(0.074, 0.082, pz);
      }
      pos[i + 2] = K.lerp(pz, ridge, band);
    }
    weldNormals(g); g.computeBoundingSphere();
    /* 首の下（襟に隠れる帯）は網目が粗く陰影が筋になるので、法線を円筒の向きにならす */
    var NN = g.attributes.normal;
    if (face) {
      var normal = new T.Vector3();
      for (i = 0; i < n; i++) {
        var xN = pos[i * 3], yN = pos[i * 3 + 1], zN = pos[i * 3 + 2];
        var blend = smooth(0.006, 0.0018, Math.abs(xN)) * smooth(-0.004, 0.014, yN) * smooth(0.048, 0.033, yN) * smooth(0.065, 0.08, zN);
        if (!blend) continue;
        normal.set(xN * 180, (0.031 - yN) * 24, 1).normalize();
        NN.setXYZ(i, K.lerp(NN.getX(i), normal.x, blend), K.lerp(NN.getY(i), normal.y, blend), K.lerp(NN.getZ(i), normal.z, blend));
      }
    }
    for (i = 0; i < n; i++) {
      var yy = pos[i * 3 + 1], f = smooth(-0.07, -0.1, yy); if (f <= 0) continue;
      var nx = pos[i * 3], nz = pos[i * 3 + 2] + 0.015, l = Math.sqrt(nx * nx + nz * nz) || 1;
      NN.setXYZ(i, K.lerp(NN.getX(i), nx / l, f), K.lerp(NN.getY(i), 0, f), K.lerp(NN.getZ(i), nz / l, f));
    }
    g._gjShared = true;
    return (GEO[key] = g);
  }
  function partGeo(role, q, kind, hex) {
    var key = role + '|' + q + '|' + kind + '|' + hex; if (GEO[key]) return GEO[key];
    var R = rawPart(role, q, kind); if (!R) return null;
    var g = new T.BufferGeometry(), n = R.v, col = new Float32Array(n * 3), b = lin(hex), i;
    var M = 0; for (i = 0; i < n * 3; i++) M += R.col ? R.col[i] : 1; M /= n * 3;
    for (i = 0; i < n; i++) { var l = R.col ? (R.col[i * 3] + R.col[i * 3 + 1] + R.col[i * 3 + 2]) / 3 / M : 1; l = 0.7 + 0.3 * l; col[i * 3] = b.r * l; col[i * 3 + 1] = b.g * l; col[i * 3 + 2] = b.b * l; }
    var part = new Float32Array(R.pos);
    for (i = 0; i < part.length; i += 3) {
      if (kind === 'beard') {
        part[i + 1] += 0.001 + 0.015 * smooth(-0.066, -0.115, part[i + 1]);
      }
    }
    g.setAttribute('position', new T.BufferAttribute(part, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3));
    g.setIndex(new T.BufferAttribute(R.idx, 1)); g.computeVertexNormals(); g._gjShared = true;
    return (GEO[key] = g);
  }

  /* ---------- 平安の女性・子どもの頭（tools/build-heian-heads.py：可愛く脚色した CC0 の頭。UV と肌のテクスチャつき） ---------- */
  function isHeian(role) { var A = root.GJ3_HD_ASSETS; return !!(A && A.heads && A.heads[role] && A.heads[role].from === 'heian'); }
  function femRole(role) { return role === 'female' || isHeian(role); }
  /* 継ぎ目（UV の境）で分かれた頂点の法線を、同じ位置どうしでそろえる（陰に筋が出ないように） */
  function weldNormals(g) {
    var p = g.attributes.position.array, I = g.index.array, n = p.length / 3, gid = new Int32Array(n), map = {}, i, k, ng = 0;
    for (i = 0; i < n; i++) { k = Math.round(p[i * 3] * 2e5) + ',' + Math.round(p[i * 3 + 1] * 2e5) + ',' + Math.round(p[i * 3 + 2] * 2e5); if (map[k] == null) map[k] = ng++; gid[i] = map[k]; }
    var acc = new Float32Array(ng * 3);
    for (i = 0; i < I.length; i += 3) {
      var a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      var ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (k = 0; k < 3; k++) { var q = gid[I[i + k]] * 3; acc[q] += nx; acc[q + 1] += ny; acc[q + 2] += nz; }
    }
    var nn = new Float32Array(n * 3);
    for (i = 0; i < n; i++) { var q2 = gid[i] * 3, l = Math.sqrt(acc[q2] * acc[q2] + acc[q2 + 1] * acc[q2 + 1] + acc[q2 + 2] * acc[q2 + 2]) || 1; nn[i * 3] = acc[q2] / l; nn[i * 3 + 1] = acc[q2 + 1] / l; nn[i * 3 + 2] = acc[q2 + 2] / l; }
    g.setAttribute('normal', new T.BufferAttribute(nn, 3));
  }
  /* 人ごとの少しの違い（顔の幅 w・目の大きさ e・あごの長さ c）と、幼子（若宮）をさらに幼く（extra） */
  function heianShape(A, pos, n, sh, extra) {
    var e0 = A.anchors.eyes[0], ey = e0.center[1], ex = Math.abs(e0.center[0]), ez = e0.center[2], my = A.anchors.mouth[1], i;
    for (i = 0; i < n; i++) {
      var x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      if (extra) {   /* 眉より下の顔を小さく、額は大きいまま */
        var cy = ey + 0.016, w0 = smooth(cy + 0.04, cy - 0.035, y) * smooth(-0.06, 0.01, z) * smooth(-0.112, -0.08, y), k0 = 1 - 0.1 * extra * w0;
        x *= k0; y = cy + (y - cy) * k0; z = -0.005 + (z + 0.005) * (1 - 0.05 * extra * w0);
      }
      if (sh) {
        var wf = smooth(ey + 0.012, ey - 0.03, y) * smooth(-0.03, 0.02, z);
        x *= 1 + ((sh.w || 1) - 1) * wf;
        if (sh.e && sh.e !== 1) {
          var sx = x < 0 ? -1 : 1, dx = x - sx * ex, dy = y - ey, we = Math.exp(-(dx * dx / 2.2e-4 + dy * dy / 1.6e-4)) * smooth(ez - 0.025, ez - 0.006, z);
          x = sx * ex + dx * (1 + (sh.e - 1) * we); y = ey + dy * (1 + (sh.e - 1) * we);
        }
        if (sh.c && sh.c !== 1) { var wc = smooth(my, my - 0.035, y) * smooth(-0.02, 0.03, z) * smooth(-0.112, -0.095, y); y = my + (y - my) * (1 + (sh.c - 1) * wc); }
      }
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    }
  }
  function heianGeo(role, q, look) {
    var sh = look.shape, extra = look.extra || 0;
    var key = ['H', role, q, extra, sh ? [sh.w, sh.e, sh.c].join(',') : ''].join('|');
    if (GEO[key]) return GEO[key];
    var R = rawPart(role, q, 'skin'), n = R.v, pos = new Float32Array(R.pos), A = root.GJ3_HD_ASSETS.heads[role];
    if (sh || extra) heianShape(A, pos, n, sh, extra);
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.BufferAttribute(R.uv, 2));
    g.setIndex(new T.BufferAttribute(R.idx, 1));
    weldNormals(g); g.computeBoundingSphere(); g._gjShared = true;
    if (R.dn) { g.morphAttributes.position = [new T.BufferAttribute(R.dn, 3)]; g.morphTargetsRelative = true; }
    return (GEO[key] = g);
  }
  /* 頭の表面の半径（縦の軸 x=0, z=-0.01 のまわり）を、高さと向きで引く表。髪の房を頭・耳の外へ沿わせるのに使う */
  function surfTable(geo) {
    if (geo._surf) return geo._surf;
    var P = geo.attributes.position.array, NY = 50, NA = 48, y0 = -0.12, y1 = 0.13, tab = new Float32Array(NY * NA), i, j;
    for (i = 0; i < P.length; i += 3) {
      var x = P[i], y = P[i + 1], z = P[i + 2] + 0.01, r = Math.sqrt(x * x + z * z), a = Math.atan2(x, z);
      var iy = Math.round((y - y0) / (y1 - y0) * (NY - 1)), ia = ((Math.round(a / (2 * PI) * NA) % NA) + NA) % NA;
      if (iy >= 0 && iy < NY && r > tab[iy * NA + ia]) tab[iy * NA + ia] = r;
    }
    for (var pass = 0; pass < 4; pass++) {   /* 空いた升を近所で埋める */
      var t2 = tab.slice();
      for (j = 0; j < NY; j++) for (i = 0; i < NA; i++) if (!tab[j * NA + i]) {
        var m = 0; [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(function (d) { var jj = j + d[0], ii = (i + d[1] + NA) % NA; if (jj >= 0 && jj < NY) m = Math.max(m, tab[jj * NA + ii]); });
        t2[j * NA + i] = m;
      }
      tab = t2;
    }
    var f = function (y, a) {
      var fy = K.clamp((y - y0) / (y1 - y0) * (NY - 1), 0, NY - 1.001), fa = ((a / (2 * PI) * NA) % NA + NA) % NA;
      var jy = Math.floor(fy), ja = Math.floor(fa), ty = fy - jy, ta = fa - ja, jb = (ja + 1) % NA, r0, r1;
      r0 = tab[jy * NA + ja] * (1 - ta) + tab[jy * NA + jb] * ta; r1 = tab[(jy + 1) * NA + ja] * (1 - ta) + tab[(jy + 1) * NA + jb] * ta;
      return r0 * (1 - ty) + r1 * ty;
    };
    return (geo._surf = f);
  }
  var HTEX = {};
  function dataTex(key, uri, rep) {
    if (HTEX[key]) return HTEX[key];
    var t = new T.TextureLoader().load(uri); t.encoding = T.sRGBEncoding; t.anisotropy = 4; t._gjShared = true;
    if (rep) t.wrapS = T.RepeatWrapping;
    /* 画像を読み終えるまでの仮の 1 点。無いと Three.js は真っ黒で描き、遅い端末で顔が一瞬黒くなる */
    if (doc && !t.image) {
      var c = doc.createElement('canvas'), x; c.width = c.height = 1; x = c.getContext('2d');
      if (x && !rep) { x.fillStyle = key === 'iris' ? '#2a1c14' : '#e8c8ae'; x.fillRect(0, 0, 1, 1); }
      t.image = c; t.needsUpdate = true;
    }
    return (HTEX[key] = t);
  }
  function headTex(role, q) { return dataTex(role + '|' + q, root.GJ3_HD_ASSETS.heads[role].tex[q]); }

  /* 肌の材質：口（あご）を少し動かす uniform を差し込む。my は口の合わせ目の高さ */
  function skinMat(rough, my, tex, role, person, face) {
    var m = new T.MeshStandardMaterial({ vertexColors: true, map: tex || null, roughness: rough || 0.55, metalness: 0 });
    if (tex) m.morphTargets = true;
    var hq = !!K.HQ;
    var u = m.userData.jaw = { value: 0 }, um = { value: my == null ? -0.0435 : my };
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uJaw = u; sh.uniforms.uMY = um;
      if (tex) {
        /* 肌：やわらかな暖かい補助光（影側が灰色・黄ばみに沈まない）と、輪郭のほのかな透け（皮膚の下の赤み）。
           白塗りにはせず、陰影は残す */
        sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>',
          '#include <aomap_fragment>\n  { float facing = saturate(dot(normal, normalize(vViewPosition)));\n    float rimF = pow(1.0 - facing, 2.2);\n' +
          (hq ? '    reflectedLight.indirectDiffuse += diffuseColor.rgb * (0.15 + 0.30 * rimF) * vec3(1.0, 0.84, 0.74);\n    reflectedLight.directDiffuse *= vec3(1.0, 0.985, 0.965); }'
              /* 低画質はトーンマッピングなし・環境光が強く白っぽくなるので、暖かい桃色へ寄せて少し沈める */
              : '    reflectedLight.indirectDiffuse *= vec3(0.93, 0.84, 0.77);\n    reflectedLight.directDiffuse *= vec3(0.98, 0.92, 0.86);\n    reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.18 * rimF * vec3(1.0, 0.8, 0.7); }'));
      }
      if (!tex && role !== 'female') {
        // 眉は顔の座標で描く。視点を動かしても肌に沈まず、毛先を淡くぼかす。
        var young = role === 'young', monk = role === 'elder', prince = person === 'genji';
        var arch = prince ? 0.0046 : person === 'mikado' ? 0.0022 : monk ? -0.002 : 0.005;
        var width = prince ? 0.0029 : monk ? 0.0028 : 0.0033;
        if (face) { arch = face.arch * 0.001; width = face.weight * 0.001; }
        var browY = face ? (face.brow * 0.001).toFixed(4) : monk ? '0.040' : young ? '0.043' : '0.044';
        sh.vertexShader = 'varying vec3 vFace;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFace = position;');
        sh.fragmentShader = 'varying vec3 vFace;\n' + sh.fragmentShader.replace('#include <color_fragment>',
          '#include <color_fragment>\n' +
          'float xF=abs(vFace.x), tF=clamp((xF-0.009)/0.043,0.,1.);\n' +
          'float yF=' + browY + '+(' + arch.toFixed(5) + ')' + '*sin(tF*2.55)-0.0025*tF*tF;\n' +
          'float browF=(vFace.y-yF)/(' + width.toFixed(5) + '*(1.-0.55*tF));\n' +
          (prince ? 'browF=(vFace.y-yF-0.0015*smoothstep(0.38,0.73,tF))/(' + (width * 0.91).toFixed(5) + '*(1.-0.5*tF)); browF*=0.78+0.22*abs(browF);\n' : '') +
          'float inkF=exp(-browF*browF)*smoothstep(0.,0.15,tF)*(1.-smoothstep(0.64,1.,tF))*smoothstep(0.04,0.06,vFace.z);\n' +
          'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.035,0.018,0.021),inkF*' + (monk ? '0.57' : '0.96') + ');\n' +
          (person === 'hijiri' ? 'float scalpF=smoothstep(0.054,0.109,vFace.y-0.33*vFace.z+0.25*xF); diffuseColor.rgb*=mix(vec3(1.),vec3(.72,.76,.84),scalpF);\n' : '') +
          'float lipF=exp(-pow(xF/0.017,4.)-pow(abs(vFace.y+' + (-my).toFixed(4) + ')/0.005,2.))*smoothstep(0.053,0.069,vFace.z);\n' +
          'float eyeF=exp(-pow(abs(xF-0.026)/0.017,4.)-pow(abs(vFace.y-0.031-(' + (face ? face.slant : 0).toFixed(3) + ')*(xF-0.026))/0.004,2.))*smoothstep(0.045,0.060,vFace.z);\n' +
          'float foldF=exp(-pow(abs(xF-0.025)/0.016,4.)-pow(abs(vFace.y-0.027-(' + (face ? face.slant : 0).toFixed(3) + ')*(xF-0.026))/0.004,2.))*smoothstep(0.047,0.063,vFace.z);\n' +
          (prince ? 'float rim=exp(-pow(abs(xF-.026)/.014,4.)-pow(abs(vFace.y-.032-.11*(xF-.026)+17.*(xF-.026)*(xF-.026))/.0015,2.))*smoothstep(.048,.063,vFace.z); diffuseColor.rgb*=1.-.42*rim;\n' : '') +
          'diffuseColor.rgb*=vec3(1.,1.-0.31*lipF,1.-0.19*lipF)*(1.-eyeF*0.49-foldF*0.32);');
        sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(0.20,0.155,0.15);');
      }
      sh.vertexShader = 'uniform float uJaw;\nuniform float uMY;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n  float jw = smoothstep(uMY + 0.0035, uMY - 0.0035, position.y) * (1.0 - smoothstep(0.018, 0.04, abs(position.x))) * smoothstep(0.035, 0.07, position.z);\n  jw *= 1.0 - smoothstep(uMY - 0.0365, uMY - 0.0665, position.y);\n  transformed.y -= uJaw * jw * 0.0045;\n  transformed.z -= uJaw * jw * 0.0012;');
    };
    m.customProgramCacheKey = function () { return tex ? (hq ? 'gj3skinT' : 'gj3skinTL') : 'gj3skin-' + person + (face ? face.brow + '/' + face.arch : ''); };
    return m;
  }

  /* 目：白目の球・虹彩・上まぶた（まばたきと伏し目） */
  var EYEG = {};
  function irisTex() {
    return ctex('iris', 128, 128, function (g, w, h) {
      var im = g.createImageData(w, h), d = im.data, x, y;
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
        var dx = (x - w / 2) / (w / 2), dy = (y - h / 2) / (h / 2), r = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx);
        var st = 0.5 + 0.5 * Math.sin(a * 71 + Math.sin(a * 17) * 3 + r * 18), edge = K.clamp((1 - r) * 8, 0, 1), pup = r < 0.4, i = (y * w + x) * 4;
        var shine = 212 * Math.exp(-((dx - 0.28) * (dx - 0.28) + (dy - 0.05) * (dy - 0.05)) / 0.023);
        d[i] = shine + (pup ? 10 : (85 + 29 * st) * edge); d[i + 1] = shine + (pup ? 7 : (48 + 21 * st) * edge); d[i + 2] = shine + (pup ? 6 : (36 + 14 * st) * edge); d[i + 3] = 255;
      }
      g.putImageData(im, 0, 0);
    }, false);
  }
  /* まつ毛：上まぶたのふちの点（anchors.eyes[].lash）から、外へ・上へ反る帯。まぶた（半球）の座標に置き、瞬きで一緒に下りる */
  function lashGeo(e, open, k) {
    var c = e.center, pts = e.lash, n = pts.length, pos = [], uv = [], idx = [], ca = Math.cos(-open), sa = Math.sin(-open), i;
    function put(x, y, z) { pos.push(x, y * ca - z * sa, y * sa + z * ca); }
    for (i = 0; i < n; i++) {
      var t = i / (n - 1), p = pts[i], ox = p[0] - c[0], oy = p[1] - c[1], oz = p[2] - c[2], l = Math.sqrt(ox * ox + oy * oy) || 1;
      var ln = (0.0012 + 0.0026 * Math.pow(t, 1.2)) * k, dx = ox / l * 0.55, dy = oy / l * 0.55 + 0.5, dz = 0.55, dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
      dx /= dl; dy /= dl; dz /= dl;
      put(ox, oy, oz + 0.0002); put(ox + dx * ln, oy + dy * ln + ln * 0.35, oz + 0.0002 + dz * ln);
      uv.push(t * 3, 0, t * 3, 1);
      if (i < n - 1) idx.push(2 * i, 2 * i + 2, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 1);
    }
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  /* 虹彩：同心の輪で眼球の球面に沿わせ、角膜のふくらみぶん少し前へ（平らな三角形が白目に沈まないように） */
  function irisGeoH(R, ir) {
    var k = 'h' + R + '|' + ir; if (EYEG[k]) return EYEG[k];
    var nr = 5, ns = 24, pos = [0, 0, R + 0.00035], uv = [0.5, 0.5], idx = [], i, j;
    for (j = 1; j <= nr; j++) for (i = 0; i < ns; i++) {
      var r = ir * j / nr, a = i / ns * PI * 2, x = r * Math.cos(a), y = r * Math.sin(a), f = r / ir;
      pos.push(x, y, Math.sqrt(Math.max(0, R * R - x * x - y * y)) + 0.0001 + 0.00025 * (1 - f * f)); uv.push(0.5 + 0.5 * x / ir, 0.5 + 0.5 * y / ir);
    }
    for (i = 0; i < ns; i++) idx.push(0, 1 + i, 1 + (i + 1) % ns);
    for (j = 0; j < nr - 1; j++) for (i = 0; i < ns; i++) { var a0 = 1 + j * ns + i, b0 = 1 + j * ns + (i + 1) % ns; idx.push(a0, a0 + ns, b0 + ns, a0, b0 + ns, b0); }
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals(); g._gjShared = true; return (EYEG[k] = g);
  }
  /* キャッチライト：瞳の右上に小さな光（照明によらず見える。まぶたの半球より内なので、まばたきでは隠れる） */
  var CATCHM = null;
  function addGlint(eye, radius, iris, second) {
    if (!CATCHM) { CATCHM = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, fog: false }); CATCHM._gjShared = true; }
    var glint = new T.Mesh(catchGeo(radius, iris, second), CATCHM); glint.renderOrder = 3; eye.add(glint);
  }
  function catchGeo(R, ir, two) {
    var k = 'c' + R + '|' + ir + (two ? 'b' : ''); if (EYEG[k]) return EYEG[k];
    var g = new T.CircleGeometry(ir * (two ? 0.06 : 0.12), 12), p = g.attributes.position, cx = ir * (two ? -0.34 : 0.36), cy = ir * (two ? -0.36 : 0.4), i;
    for (i = 0; i < p.count; i++) { var x = p.getX(i) * 1.15 + cx, y = p.getY(i) + cy; p.setXYZ(i, x, y, Math.sqrt(Math.max(0, R * R - x * x - y * y)) + 0.00045); }
    g.computeVertexNormals(); g._gjShared = true; return (EYEG[k] = g);
  }
  var LASHM = null, IRISM = null;
  function makeEyesH(role, look, q) {
    var A = root.GJ3_HD_ASSETS, H = A.heads[role], grp = new T.Group(), lids = [];
    var white = new T.MeshStandardMaterial({ color: lin('#d8d0c8'), roughness: 0.3 });
    if (!IRISM) { IRISM = new T.MeshStandardMaterial({ map: dataTex('iris', A.tex.iris), roughness: 0.28 }); IRISM._gjShared = true; }
    if (!LASHM) { LASHM = new T.MeshStandardMaterial({ map: dataTex('lash', A.tex.lash, true), roughness: 0.7, alphaTest: 0.35, side: T.DoubleSide }); LASHM._gjShared = true; }
    var lidM = new T.MeshStandardMaterial({ color: lin(H.anchors.lid || look.tone), roughness: 0.6 });
    var seg = q === 'low' ? 16 : 28, es = (look.shape && look.shape.e) || 1, geo = heianGeo(role, q, look), gp = geo.attributes.position.array, gu = geo.attributes.uv.array;
    H.anchors.eyes.forEach(function (e0) {
      /* 人ごとの違い・幼子の変形（heianShape）を、眼球の中心と大きさにも同じようにかける */
      var e = e0;
      if (look.shape || look.extra) {
        var q3 = new Float32Array([e0.center[0], e0.center[1], e0.center[2], e0.center[0] + e0.radius, e0.center[1], e0.center[2], e0.center[0], e0.center[1] + e0.radius, e0.center[2]]);
        heianShape(H, q3, 3, look.shape, look.extra || 0);
        var sc3 = (Math.hypot(q3[3] - q3[0], q3[4] - q3[1], q3[5] - q3[2]) + Math.hypot(q3[6] - q3[0], q3[7] - q3[1], q3[8] - q3[2])) / 2 / e0.radius;
        e = { center: [q3[0], q3[1], q3[2]], radius: e0.radius, open: e0.open, lash: e0.lash, s: sc3 };
      }
      var eg = new T.Group(); eg.position.fromArray(e.center); eg.scale.setScalar(e.s || 1);
      /* まぶたの半球・眼球が、この網目のまぶたの皮膚を突き抜けないよう、要るだけ奥へ下げる（粗い網目は皮膚が目に近い） */
      var c = e.center, rho = e.radius * 1.03 * (e.s || 1) + 0.00015, back = 0, i, k, cand = [];
      for (i = 0; i < gp.length / 3; i++) {
        if (gu[i * 2] > 0.774 && gu[i * 2 + 1] < 0.35) continue;   /* 眼窩の内側（見えない面）は除く */
        var dx = gp[i * 3] - c[0], dy = gp[i * 3 + 1] - c[1];
        if (dx * dx + dy * dy <= 4e-4 && gp[i * 3 + 2] > c[2] - 0.004) cand.push(dx * dx + dy * dy, gp[i * 3 + 2]);
      }
      for (k = 0; k <= 30; k++) {
        var cz = c[2] - k * 0.0001, bad = false;
        for (i = 0; i < cand.length && !bad; i += 2) { var dz = cand[i + 1] - cz; if (dz >= 0 && cand[i] + dz * dz < rho * rho) bad = true; }
        back = k * 0.0001; if (!bad) break;
      }
      eg.position.z -= back;
      var R = e.radius;
      eg.add(new T.Mesh(new T.SphereGeometry(R, seg, seg * 0.7 | 0), white));
      eg.add(new T.Mesh(irisGeoH(R, R * (H.anchors.iris || 0.5)), IRISM));
      addGlint(eg, R, R * (H.anchors.iris || 0.5));
      addGlint(eg, R, R * (H.anchors.iris || 0.5), true);
      var lid = new T.Mesh(new T.SphereGeometry(R * 1.03, seg, 10, 0, PI * 2, 0, PI / 2), lidM);
      if (e0.lash && e0.lash.length > 2) lid.add(new T.Mesh(lashGeo(e0, e0.open, H.anchors.child ? 0.55 : 1), LASHM));
      eg.add(lid); lids.push(lid);
      grp.add(eg);
    });
    return { g: grp, lids: lids, mats: [white, lidM], open: H.anchors.eyes[0].open };
  }
  function makeEyes(role, look, skin, q) {
    if (isHeian(role)) return makeEyesH(role, look, q);
    var A = root.GJ3_HD_ASSETS.heads[role], grp = new T.Group(), lids = [];
    var white = new T.MeshStandardMaterial({ color: lin(role === 'female' ? '#d9cdc2' : '#cdbfae'), roughness: 0.48 });
    var iris = new T.MeshStandardMaterial({ map: irisTex(), roughness: 0.18 }); iris.map.encoding = T.sRGBEncoding;
    var lidM = new T.MeshStandardMaterial({ color: lin(look.lid || look.tone), roughness: 0.6 });
    var lining = lidM;
    if (look.person === 'genji') {
      lining = lidM.clone();
      // 上瞼の縁を半球に直接描いて瞬きに追従させる。
      lidM.onBeforeCompile = function (sh) {
        sh.vertexShader = 'varying float lidY;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n lidY = position.y;');
        sh.fragmentShader = 'varying float lidY;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(0.12,1.,smoothstep(0.0002,0.0015,abs(lidY)));');
      };
    }
    var seg = q === 'low' ? 20 : 36;
    A.anchors.eyes.forEach(function (e) {
      var eg = new T.Group(); eg.position.fromArray(e.center); if (e.scale) eg.scale.fromArray(e.scale);
      var f = featuresOf(look);
      eg.scale.y *= f ? 1 + (f.aperture - 1) * 0.72 : role === 'young' ? 1.38 : 1.18;
      if (f) { eg.scale.x *= f.span * 1.09; eg.position.x *= bandWidth(f, e.center[1]); eg.position.z -= 0.00032; eg.rotation.z = Math.sign(e.center[0]) * Math.atan(f.slant); }
      if (look.person === 'genji') {
        eg.position.z += 0.00025;
        eg.position.y -= 0.00035;
      }
      var R = e.radius;
      var ball = new T.Mesh(new T.SphereGeometry(R, seg, seg * 0.7 | 0), white); eg.add(ball);
      if (f) {
        // 目尻まで白目が届かないときも、裏に暖色の薄い陰を残す。
        var inner = new T.Mesh(ball.geometry, lining);
        inner.scale.set(look.person === 'genji' ? 1.29 : 1.48, 1.05, 0.84); inner.position.z = -0.003; eg.add(inner);
      }
      // 虹彩を球面に沿わせ、中心が白目の内側へ沈むのを防ぐ。
      var radius = R * (f ? f.iris * 1.115 : role === 'young' ? 0.59 : 0.55);
      var ir = new T.Mesh(irisGeoH(R, radius), iris); eg.add(ir);
      if (f) { addGlint(eg, R, radius); addGlint(eg, R, radius, true); }
      ir.scale.x = 1 / Math.sqrt(eg.scale.x); ir.position.z = 0.00018;
      /* 上まぶた：目の球より少し大きい半球。x 軸まわりに回して伏せる */
      var lid = new T.Mesh(new T.SphereGeometry(R * 1.06, seg, 8, 0, PI * 2, 0, PI / 2), lidM);
      eg.add(lid); lids.push(lid);
      grp.add(eg);
    });
    return { g: grp, lids: lids, mats: lining === lidM ? [white, iris, lidM] : [white, iris, lidM, lining] };
  }

  /* 髪の殻：頭皮（網目）の生え際より上を法線方向に浮かせる。生え際は頂点の不透明度でぼかす。
   *   style: long（女：中央で分け、耳の上まで。耳から下は下がり髪で隠す） / bob（尼・少女） / male（冠・烏帽子の下の髪と髻） */
  function hairShellGeo(role, q, child, style, hlook) {
    var hk = hlook ? '|' + (hlook.extra || 0) + '|' + (hlook.shape ? [hlook.shape.w, hlook.shape.e, hlook.shape.c].join(',') : '') : '';
    var key = 'shell|' + role + '|' + q + '|' + (child || 0) + '|' + style + hk; if (GEO[key]) return GEO[key];
    var skin = hlook ? heianGeo(role, q, hlook) : headGeo(role, q, { tone: '#ffffff', child: child }), P = skin.attributes.position, N = skin.attributes.normal, I = skin.index.array, n = P.count, i;
    var prince = style === 'genji', male = prince || style === 'male';
    function edge(x, y, z) {   /* 生え際からの距離（正＝髪の内側, m）。新しい頭は額の生え際を丸い弧に */
      var ax = Math.abs(x), front = smooth(-0.01, 0.05, z);
      var hy = male ? 0.074 + (z - 0.06) * 0.5 - ax * 0.12 : hlook ? 0.080 - 8.5 * ax * ax + Math.max(0, z - 0.06) * 0.4 : 0.07 - ax * 0.42 + Math.max(0, z - 0.06) * 0.6;
      var side = male ? 0.03 + Math.max(0, z - 0.02) * 0.6 : (style === 'bob' ? -0.02 : 0.028);
      var back = male ? -0.055 : -0.08;
      var lim = K.lerp(K.lerp(back, side, smooth(-0.06, -0.02, z)), Math.max(hy, side), front);
      if (prince) {
        // 耳前の鬢を細く落とし、こめかみから額へ緩く立ち上げる。
        lim -= (.026 * bell(z-.029,.010) + .011 * bell(z-.053,.018)) * smooth(.071,.061,ax);
      }
      return y - lim;
    }
    var al = new Float32Array(n), map = new Int32Array(n).fill(-1), pos = [], nor = [], uv = [], col = [], idx = [];
    for (i = 0; i < n; i++) al[i] = hlook ? smooth(-0.004, 0.009, edge(P.getX(i), P.getY(i), P.getZ(i))) : smooth(-0.002, 0.006, edge(P.getX(i), P.getY(i), P.getZ(i)));
    function vid(j) {
      if (map[j] >= 0) return map[j];
      var x = P.getX(j), y = P.getY(j), z = P.getZ(j), nx = N.getX(j), ny = N.getY(j), nz = N.getZ(j);
      var th = (male ? 0.0022 : 0.003) + (male ? 0.003 : 0.007) * smooth(-0.02, 0.1, y) * (1 - 0.6 * smooth(0.02, 0.08, z));
      if (!male && Math.abs(x) > 0.06 && y < 0.06) th += 0.006 * smooth(0.06, 0.08, Math.abs(x));
      th *= 0.4 + 0.6 * al[j];
      pos.push(x + nx * th, y + ny * th, z + nz * th); nor.push(nx, ny, nz);
      if (hlook) uv.push((z + 0.12) * 30, Math.atan2(Math.abs(x), y + 0.005) / PI * 3.2);   /* 新しい頭：中央の分け目から左右へ下りる流れ */
      else { var a = Math.atan2(x, z + 0.02); uv.push(a / PI * 4, (y + 0.1) * 6); }
      var ring = hlook ? 1 + 0.9 * Math.exp(-Math.pow((y - 0.085 + 0.25 * Math.max(0, -z - 0.02)) / 0.012, 2)) * smooth(-0.07, 0.02, z) : 1;
      col.push(ring, ring, ring, al[j]);
      return (map[j] = pos.length / 3 - 1);
    }
    for (i = 0; i < I.length; i += 3) {
      var a = I[i], b = I[i + 1], c = I[i + 2];
      if (al[a] + al[b] + al[c] > 0.02) idx.push(vid(a), vid(b), vid(c));
    }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 4));
    g.setIndex(idx); g.computeVertexNormals(); g._gjShared = true;
    return (GEO[key] = g);
  }
  /* 毛のほつれの透明度（縦に長い細い毛が、ところどころ途切れる。くり返して貼る） */
  function fuzzAlpha() {
    return ctex('fuzzA', 128, 256, function (g, w, h) {
      var im = g.createImageData(w, h), d = im.data, r = K.rng(41), x, y, segs = [];
      for (x = 0; x < w; x++) { var L = []; for (var k = 0; k < 3; k++) { var s0 = r(); L.push([s0, s0 + 0.18 + r() * 0.5]); } segs.push(L); }
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
        var v = (y + 0.5) / h, on = 0, i = (y * w + x) * 4;
        segs[x].forEach(function (sg) { var vv = v < sg[0] ? v + 1 : v; if (vv >= sg[0] && vv <= sg[1]) on = 1; });
        var a = on ? 230 : 0; d[i] = d[i + 1] = d[i + 2] = a; d[i + 3] = 255;
      }
      g.putImageData(im, 0, 0);
    });
  }
  var FUZZM = {};
  function fuzzMat(hex) {
    if (FUZZM[hex]) return FUZZM[hex];
    var m = new T.MeshStandardMaterial({ color: lin(hex), roughness: 0.42, metalness: 0, map: hairTex(), alphaMap: fuzzAlpha(), alphaTest: 0.5, side: T.DoubleSide, vertexColors: true });
    m._gjShared = true; return (FUZZM[hex] = m);
  }
  function fuzzShellGeo(base) {
    if (base._fuzz) return base._fuzz;
    var g = base.clone(), p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, i;
    for (i = 0; i < p.count; i++) {
      var k = 0.0016 * c.getW(i);
      p.setXYZ(i, p.getX(i) + n.getX(i) * k, p.getY(i) + n.getY(i) * k, p.getZ(i) + n.getZ(i) * k);
      c.setW(i, Math.min(1, c.getW(i) * 1.4));
    }
    g._gjShared = true; return (base._fuzz = g);
  }
  var HAIRM = {};
  function hairMat(hex, gloss) {
    var k = hex + gloss; if (HAIRM[k]) return HAIRM[k];
    var m = new T.MeshStandardMaterial({ color: lin(hex), roughness: gloss === 'lie' ? 0.9 : gloss ? 0.4 : 0.5, metalness: 0.0, bumpMap: hairTex(), bumpScale: 0.0007, side: T.DoubleSide, map: hairTex(), vertexColors: true, transparent: true });
    m._gjShared = true;
    return (HAIRM[k] = m);
  }

  /* 房の透明度の画像：真ん中は詰まり、縁と毛先では細い毛が 1 本ずつ途切れる（帯が板に見えないように）。
     u＝房の幅（0..1）、v＝根元 0 → 毛先 1（画像の上が毛先） */
  function strandAlpha() {
    return ctex('strandA', 128, 256, function (g, w, h) {
      var im = g.createImageData(w, h), d = im.data, r = K.rng(31), endC = [], keep = [], x, y;
      for (x = 0; x < w; x++) { endC.push(0.72 + 0.28 * Math.pow(r(), 0.6)); keep.push(r()); }
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
        var u = (x + 0.5) / w, v = 1 - (y + 0.5) / h, e = Math.min(u, 1 - u) * 2, i = (y * w + x) * 4;
        var on = v < endC[x] && keep[x] > 1 - Math.min(1, e * 2.2 + 0.15) ? 1 : 0;
        var a = on ? 255 * (1 - 0.35 * K.clamp((v - endC[x] + 0.12) / 0.12, 0, 1)) : 0;
        d[i] = d[i + 1] = d[i + 2] = a; d[i + 3] = 255;
      }
      g.putImageData(im, 0, 0);
    }, false);
  }
  /* 房の色の画像：細い毛の筋に、根元寄り（頭頂の高さ）の艶の帯を重ねる。画像の上が毛先 */
  function lockTex() {
    return ctex('lockC', 128, 256, function (g, w, h) {
      var r = K.rng(23), i;
      g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, w, h);
      for (i = 0; i < 260; i++) { var x = r() * w, c = (70 + r() * 90) | 0; g.strokeStyle = 'rgba(' + c + ',' + c + ',' + c + ',' + (0.3 + r() * 0.4) + ')'; g.lineWidth = 0.5 + r(); g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (r() - 0.5) * 3, h); g.stroke(); }
      var gr = g.createLinearGradient(0, h * 0.6, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,240,225,0.42)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, h * 0.6, w, h * 0.4);
    }, false);
  }
  var LOCKM = {};
  function lockMat(hex) {
    if (LOCKM[hex]) return LOCKM[hex];
    var m = hairMat(hex, true).clone(); m.map = lockTex(); m.map.encoding = T.sRGBEncoding; m.alphaMap = strandAlpha(); m.alphaTest = 0.4; m._gjShared = true;
    return (LOCKM[hex] = m);
  }

  /* 頭 1 つを組み立てる。look: { role, tone, paint, lip, child, hair, brow, beard } → { g, skin, lids, jaw, mouth } */
  function buildHead(look, q) {
    if ((isHeian(look.role) || look.person === 'sozu') && G.buildPortrait) {
      var woman = isHeian(look.role) && look.role !== 'girl' && !look.child;
      return G.buildPortrait(look, q, woman ? rawPart('female', q, 'skin') : null);
    }
    var role = look.role, A = root.GJ3_HD_ASSETS.heads[role], g = new T.Group(), mats = [], hz = isHeian(role), fem = femRole(role);
    var sm = hz ? skinMat(0.52, A.anchors.mouth[1], headTex(role, q)) : skinMat(look.paint === 'oshiroi' ? 0.5 : 0.68, mouthHeight(role, look), null, role, look.person, featuresOf(look)); mats.push(sm);
    var skin = new T.Mesh(hz ? heianGeo(role, q, look) : headGeo(role, q, look), sm); skin.castShadow = true; skin.receiveShadow = true; g.add(skin);
    var eyes = makeEyes(role, look, skin, q); g.add(eyes.g); mats = mats.concat(eyes.mats);
    /* 口の奥（口が開いたときに透けないよう） */
    var mo = new T.Mesh(K.G.sph(8, 6), new T.MeshBasicMaterial({ color: 0x2a0f12 })); mo.scale.set(0.012, 0.004, 0.006); mo.position.set(0, hz ? A.anchors.mouth[1] - 0.001 : mouthHeight(role, look) - 0.001, look.extra ? 0.056 : hz ? 0.068 : 0.061); g.add(mo); mats.push(mo.material);
    var hk = look.hair || (fem ? 'long' : 'male');
    if (hk !== 'shaved' && hk !== 'none') {
      var shell = new T.Mesh(hairShellGeo(role, q, hz ? 0 : look.child || 0, !fem ? (look.person === 'genji' ? 'genji' : 'male') : hk === 'ama' || hk === 'bob' ? 'bob' : 'long', hz ? look : null), hairMat(look.hairCol || '#120f14', fem));
      shell.castShadow = true; shell.renderOrder = 1; g.add(shell);
      if (hz && q === 'high' && hk !== 'shaved') {   /* 寄ったときだけ、外へ毛先がほつれる殻を 1 枚（粗い網目から作るので軽い） */
        var fz = new T.Mesh(fuzzShellGeo(hairShellGeo(role, 'low', 0, hk === 'ama' || hk === 'bob' ? 'bob' : 'long', look)), fuzzMat(look.hairCol || '#1d1512'));
        fz.renderOrder = 1; g.add(fz);
      }
    }
    if (!fem) {
      var bd = look.beard && partGeo(role, q, 'beard', look.hairCol || '#352620');
      if (bd) { var bm = new T.Mesh(bd, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })); g.add(bm); }
      if (hk === 'male') {   /* 髻（もとどり）：冠の巾子・烏帽子の中に収まる */
        var mk = new T.Mesh(K.G.sph(12, 10), hairMat(look.hairCol || '#17131a', false)); mk.scale.set(0.022, 0.03, 0.022); mk.position.set(0, 0.13, -0.035); g.add(mk);
      }
    }
    return { g: g, skin: skin, lids: eyes.lids, jaw: sm.userData.jaw, mats: mats, anchors: A.anchors, open: eyes.open };
  }


  /* ================= 網目の組み立て（頂点色・uv つき） ================= */
  function Mesher(alpha) { this.p = []; this.c = []; this.u = []; this.i = []; this.a = !!alpha; }
  /* fn(u, v, o) で位置 o=[x,y,z]、col(u, v, o) で色（THREE.Color）。uv は (u*us, v*vs) */
  Mesher.prototype.surf = function (nu, nv, fn, col, us, vs, closeU, flip, alphaFn) {
    var base = this.p.length / 3, cols = closeU ? nu : nu + 1, o = [0, 0, 0], i, j, cc;
    for (j = 0; j <= nv; j++) for (i = 0; i < cols; i++) {
      var u = i / nu, v = j / nv; fn(u, v, o); this.p.push(o[0], o[1], o[2]);
      cc = typeof col === 'function' ? col(u, v, o) : col; this.c.push(cc.r, cc.g, cc.b); if (this.a) this.c.push(alphaFn ? alphaFn(u, v) : 1);
      this.u.push(u * (us || 1), v * (vs || 1));
    }
    for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) {
      var a = base + j * cols + i, b = base + j * cols + (i + 1) % cols, c = base + (j + 1) * cols + i, d = base + (j + 1) * cols + (i + 1) % cols;
      if (!closeU && i === nu) continue;
      if (flip) this.i.push(a, b, c, b, d, c); else this.i.push(a, c, b, b, c, d);
    }
    return this;
  };
  Mesher.prototype.build = function () {
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, this.a ? 4 : 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i); g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  };
  /* 曲線に沿う帯（髪の房・纓・紐）。pts を通り、幅 w(t)、厚み bulge、面の向き out */
  function strip(M, pts, widths, bulge, out, nv, col, alphaFn, nu, drape) {
    var curve = new T.CatmullRomCurve3(pts.map(function (p) { return new T.Vector3(p[0], p[1], p[2]); }), false, 'centripetal');
    nv = nv || 16; nu = nu || 4;
    /* out が関数のときは、その点での外向き（頭の表面の法線）に帯を寝かせる（房が顔から突き出た板にならない） */
    var radial = typeof out === 'function', up = new T.Vector3(0, 1, 0), prev = new T.Vector3(1, 0, 0), ov = radial ? new T.Vector3() : new T.Vector3(out[0], out[1], out[2]), P = [], S = [], N = [], W = [], j;
    for (j = 0; j <= nv; j++) {
      var t = j / nv, p = curve.getPoint(t), tg = curve.getTangent(t), sd;
      if (radial) { var o0 = out(p); ov.set(o0[0], o0[1], o0[2]).normalize(); sd = new T.Vector3().crossVectors(tg, ov); if (sd.length() < 1e-4) sd.copy(prev); else sd.normalize(); }
      else if (drape) { sd = new T.Vector3(1, 0, 0).addScaledVector(tg, -tg.x).normalize(); }
      else { sd = new T.Vector3().crossVectors(up, tg); if (sd.length() < 0.3) sd.copy(prev); else sd.normalize(); }
      if (sd.dot(prev) < 0) sd.negate(); prev.copy(sd);
      var n = new T.Vector3().crossVectors(tg, sd).normalize(); if (n.dot(ov) < 0) n.negate();
      var f = t * (widths.length - 1), i0 = Math.min(widths.length - 2, Math.floor(f));
      P.push(p); S.push(sd); N.push(n); W.push(K.lerp(widths[i0], widths[i0 + 1], f - i0));
    }
    // 裾の傾きが急に変わる腰では、接触点を保ったまま前後の房を背側に丸める。
    if (drape) {
      var depth = P.map(function (p) {
        var q = [p.x, p.y, p.z]; drape(q); return q[2];
      });
      for (var pass = 0; pass < 12; pass++) {
        var prevZ = depth[0];
        for (j = 1; j < nv; j++) {
          var z = depth[j];
          depth[j] = Math.min(z, (prevZ + 2 * z + depth[j + 1]) / 4);
          prevZ = z;
        }
      }
      for (j = 1; j < nv; j++) P[j].z = depth[j];
    }
    M.surf(nu, nv, function (u, v, o) {
      var k = Math.round(v * nv), p = P[k], sd = S[k], n = N[k], w = W[k], a = u - 0.5, b = (typeof bulge === 'function' ? bulge(v) : bulge) * (1 - 4 * a * a);
      o[0] = p.x + sd.x * a * w + n.x * b; o[1] = p.y + sd.y * a * w + n.y * b; o[2] = p.z + sd.z * a * w + n.z * b;
      if (drape) drape(o);
    }, col, 1, 1, false, false, alphaFn);
    return M;
  }

  /* ================= 人物の型 ================= */
  var F = null;
  var SKIN = { lady: '#f8f1ec', child: '#f6e7dc', noble: '#efdcc9', man: '#e4c8ad', monk: '#d6b494' };
  function roleOf(id, kind) {
    if (kind === 'sou') return 'elder';
    if (kind === 'sokutai' || id === 'mikado') return 'adult';
    if (kind === 'noshi' || kind === 'kariginu') return 'young';
    return 'female';
  }
  /* 新しい頭の役：若い女性 lady / 大人の女性 woman / 尼君 ama / 少女・子ども girl。人ごとの少しの違い（shape） */
  var HROLE = { nyobo: 'woman', haha: 'matron', shonagon: 'matron', myobu: 'woman', otona: 'woman', kokiden: 'woman', amagimi: 'ama' };
  var HEAD_RATIO = {
    genji: [1.025, 1.038], koremitsu: [1.10, 1.02], mikado: [1.07, 1], kandachime: [1, 1.035],
    sozu: [1.00, 1.00], hijiri: [0.965, 1.04]
  };
  function heianRole(id, kind) {
    if (!isHeian('lady')) return null;
    if (kind === 'shojo' || kind === 'warawa' || kind === 'chigo') return isHeian('girl') ? 'girl' : null;
    if (kind === 'ama') return isHeian('ama') ? 'ama' : 'lady';
    var r = HROLE[id]; return r && isHeian(r) ? r : 'lady';
  }
  function headLookOf(id, kind, fem) {
    var L = { role: roleOf(id, kind), person: id };
    var hr = L.role === 'female' && heianRole(id, kind);
    if (hr) {
      L.role = hr; L.tone = '#' + root.GJ3_HD_ASSETS.heads[hr].skin;
      L.hair = kind === 'ama' ? 'ama' : hr === 'girl' ? 'bob' : 'long';
      L.extra = kind === 'chigo' ? 0.65 : 0;
      L.hairCol = '#1d1512';
      return L;
    }
    if (L.role === 'female') {
      var child = { shojo: 0.75, warawa: 1, chigo: 1.25 }[kind] || 0;
      L.child = child;
      if (child) { L.tone = SKIN.child; L.cheek = 0.22; L.lip = '#c05a5a'; L.hair = 'bob'; }
      else { L.tone = SKIN.lady; L.paint = 'oshiroi'; L.lip = '#b4323e'; L.hair = kind === 'ama' ? 'ama' : 'long'; L.lid = '#efe2da'; }
      if (id === 'haha' || id === 'amagimi') { L.tone = '#f2e9e2'; }
    } else if (L.role === 'elder') { L.tone = SKIN.monk; L.hair = 'shaved'; }
    else { L.tone = id === 'genji' ? '#f0c6ad' : id === 'mikado' ? '#edc6ae' : SKIN.man; L.beard = id === 'mikado'; L.cheek = id === 'genji' ? 0.16 : 0.06; }
    return L;
  }
  var BOY = { ichinomiya: 1, wakamiya: 1 };   /* 元服前の男の子（童の装束でも男の体つき・角髪） */
  function hairStyleOf(kind, id) {
    if (kind === 'juni' || kind === 'kouchiki') return 'long';
    if (kind === 'ama') return 'ama'; if (kind === 'shojo') return 'ougi'; if (kind === 'warawa') return BOY[id] ? 'mizura' : 'mid';
    if (kind === 'chigo') return 'short';
    return 'none';
  }

  /* 裾の広がり（θ=0 が正面、π が後ろ）。女性は後ろへ長く引く（stage3d-figures.js と同じ考え） */
  function footFn(fem, stand, seed, trail, wide) {
    return function (th) {
      var c = Math.cos(th - 0.15), b = (1 - c) / 2, s = Math.sin(th), w = 0.012 * Math.sin(th * 7 + seed) + 0.008 * Math.sin(th * 13 + seed * 2);
      if (fem) return stand ? 0.22 + 0.04 * s * s + 0.75 * trail * b * b * b + w * 0.6 : (0.40 + 0.11 * s * s + 0.68 * trail * b * b * b) * (wide || 1) + w;
      return stand ? 0.22 + 0.04 * s * s + 0.6 * trail * b * b * b : 0.36 + 0.16 * s * s + 0.6 * trail * b * b * b + w;
    };
  }

  function HFig(id, opts) {
    F = F || G.S3F;
    var look = F.lookOf(id, opts.age), kd = F.KIND[look.kind] || F.KIND.juni;
    this.id = id; this.kd = kd; this.kind = look.kind; this.hd = true;
    var cols = (look.colors || ['#888']).slice();
    if (opts.variant) cols = cols.map(function (c, i) { var k = new T.Color(c); k.offsetHSL(0.035 * opts.variant * (i % 2 ? -1 : 1), 0, i ? 0 : -0.03 * opts.variant); return '#' + k.getHexString(); });
    this.fem = kd.fem && !(BOY[id] && look.kind === 'warawa');
    /* 女房装束・小袿：重ねの色目を 6 枚に（隣り合う色のあいだを補って匂のぼかしに）。袖口・襟・裾に細い段で見せる */
    this.nLay = this.fem ? Math.min(cols.length, kd.layers || 3) : 2;
    if (this.fem && (look.kind === 'juni' || look.kind === 'kouchiki') && cols.length >= 3) {
      var ex = [], cc = new T.Color();
      for (var ci = 0; ci < cols.length - 1 && ex.length < 6; ci++) { ex.push(cols[ci]); if (ex.length < 6 && ci < 2) { cc.set(cols[ci]).lerp(new T.Color(cols[ci + 1]), 0.5); ex.push('#' + cc.getHexString()); } }
      while (ex.length < 6) ex.push(cols[Math.min(cols.length - 1, ex.length)]);
      cols = ex.slice(0, 6); this.nLay = 6;
    }
    if (HROLE[id] === 'matron' && isHeian('matron')) cols = cols.map(function (c0) { var k = new T.Color(c0); k.offsetHSL(0, -0.18, -0.05); return '#' + k.getHexString(); });
    this.cols = cols;
    this.child = { shojo: 1, warawa: 1, chigo: 1 }[look.kind] ? 1 : 0;
    this.seed = (opts.seed || 0) + id.length * 1.7;
    this.q = 'high'; this.tier = opts.quality === 'low' ? 'low' : 'high';   /* low：人数・網目を控えめに（頭は寄ったときだけ細かく） */
    this.far = !!opts.far;
    this.scale = kd.sc * (opts.scale || 1);
    this.trail = look.kind === 'juni' || look.kind === 'kouchiki' ? 1 : look.kind === 'ama' ? 0.55 : id === 'mikado' ? 0.7 : 0.35;
    this.hairStyle = hairStyleOf(look.kind, id);
    this.headLook = headLookOf(id, look.kind, this.fem);
    this.headLook.variant = opts.variant || 0;
    if (id === 'wakamiya' && look.kind === 'warawa') this.headLook.person = 'youngGenji';
    if ((id === 'ichinomiya' || id === 'wakamiya') && !femRole(this.headLook.role)) { this.headLook.role = 'female'; }
    /* 材質：装束（頂点色×絹の地紋）・髪 */
    this.mat = new T.MeshStandardMaterial({ vertexColors: true, map: this.fem && (look.kind === 'juni' || look.kind === 'kouchiki') ? maruTex() : silkTex(), bumpMap: silkBump(), bumpScale: 0.0004, roughness: 0.74, metalness: 0, side: T.DoubleSide });
    this.mat.emissive = new T.Color(0, 0, 0);
    this.mat.onBeforeCompile = rimOnly;   // 話し手の光は輪郭にだけ差す（黒い袍を灰色に変えない）
    this.hmat = hairMat(this.fem || this.child ? '#120f14' : '#17131a', true);
    if (isHeian(this.headLook.role)) this.hmat = lockMat('#1d1512');
    this.root = new T.Group(); this.root.scale.setScalar(this.scale);
    this.pivot = new T.Group(); this.root.add(this.pivot);
    this.upper = new T.Group(); this.pivot.add(this.upper);
    var male = !this.fem;
    this.dim = male ? { H: 0.45, sx: 0.145, sy: 0.37, wSit: 0.3, wStand: 0.94 } : { H: 0.42, sx: 0.14, sy: 0.355, wSit: 0.26, wStand: 0.9 };
    this.wSit = this.dim.wSit; this.wStand = this.dim.wStand;
    this.headG = new T.Group(); this.headG.position.set(0, this.dim.H - 0.01, 0.0); this.upper.add(this.headG);
    /* 子どもは頭を大きめに（頭身を下げる） */
    this.headScale = this.child ? Math.pow(kd.sc, -0.6) : 1;
    // 襟は胴の寸法、頭は年齢ごとの倍率。顎下の長さを基準に首を襟へ差し込む。
    var neckY = id === 'wakamiya' ? 0.112 : this.child ? 0.111 : isHeian(this.headLook.role) ? 0.105 : 0.112;
    this.headO = new T.Vector3(0, neckY, id === 'genji' ? -0.009 : 0.009);
    this.headWrap = new T.Group(); this.headWrap.position.copy(this.headO).multiplyScalar(1); this.headWrap.scale.setScalar(this.headScale); this.headG.add(this.headWrap);
    var ratio = HEAD_RATIO[id] || [1, 1];
    this.headWrap.scale.x *= ratio[0] + (opts.variant || 0) * 0.018;
    this.headWrap.scale.y *= ratio[1];
    /* 腕：肩（armL/R）→ 肘で曲がる前腕（foreL/R。手首に置き、手と持ち物をつける）。上腕 a・前腕 b の長さ */
    this.armLen = male ? { a: 0.245, b: 0.225 } : { a: 0.225, b: 0.205 };
    this.armL = new T.Group(); this.armL.position.set(this.dim.sx, this.dim.sy, -0.01); this.upper.add(this.armL);
    this.armR = new T.Group(); this.armR.position.set(-this.dim.sx, this.dim.sy, -0.01); this.upper.add(this.armR);
    this.foreL = new T.Group(); this.armL.add(this.foreL); this.foreR = new T.Group(); this.armR.add(this.foreR);
    this.props = {}; this.lowers = {}; this.sleeveKey = ''; this.hairKey = '';
    this.ph = (this.seed * 2.3) % 6.28;
    this.cur = {}; this.tgt = {}; this.spk = 0; this.spkT = 0; this.blinkT = 2 + (this.seed % 3); this.blink = 0;
    this.heads = {};
    this._mesh(this.upper, this._torso());
    this._setHead('low');
    this._headDeco();
    this.setPose(opts.pose || 'sit', true);
    this.update(0, 0);
  }
  HFig.prototype._mesh = function (parent, geo, mat) {
    var m = new T.Mesh(geo, mat || this.mat); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  };
  HFig.prototype._setHead = function (q) {
    if (this.headQ === q) return;
    var h = this.heads[q];
    if (!h) { h = this.heads[q] = buildHead(this.headLook, q); this.headWrap.add(h.g); if (this.P) this._lieHair(this.P); }
    for (var k in this.heads) this.heads[k].g.visible = k === q;
    this.headQ = q; this.head = h;
  };
  /* 視点からの距離で、頭の網目の細かさを切り替える */
  HFig.prototype.lod = function (camPos) {
    if (this.far) return;
    var hw = this.headWorld(_lv), d = hw.distanceTo(camPos) / (this.root.scale.x || 1);
    var near = this.tier === 'low' ? 2.0 : 3.2;
    this._setHead(d < near ? 'high' : d > near + 0.4 ? 'low' : this.headQ);
  };
  var _lv = new T.Vector3();

  /* ---------- 胴（上半身）と襟 ---------- */
  HFig.prototype._torsoR = function (v, th) {
    /* v: 0=腰 .. 1=首。返り値 [rx, rz, dz] */
    var fem = this.fem, P = fem ? [[0.158, 0.132], [0.162, 0.13], [0.16, 0.122], [0.148, 0.108], [0.108, 0.082], [0.054, 0.052]] : [[0.168, 0.13], [0.174, 0.134], [0.168, 0.126], [0.15, 0.11], [0.105, 0.084], [0.056, 0.054]];
    var V = [0, 0.3, 0.6, 0.8, 0.92, 1], k = 0; v = K.clamp(v, 0, 1);
    while (k < V.length - 2 && v > V[k + 1]) k++;
    var t = smooth(V[k], V[k + 1], v);
    return [K.lerp(P[k][0], P[k + 1][0], t), K.lerp(P[k][1], P[k + 1][1], t), 0.012 * Math.sin(v * PI) - 0.01 * v];
  };
  HFig.prototype._torsoPt = function (th, v, off, o) {
    var r = this._torsoR(v, th), H = this.dim.H, fold = 0.0025 * Math.sin(th * 7 + this.seed) * (1 - v);
    var c = Math.cos(th), s = Math.sin(th), nx = s / r[0], nz = c / r[1], nl = Math.sqrt(nx * nx + nz * nz);
    o[0] = (r[0] + fold) * s + off * nx / nl; o[2] = (r[1] + fold) * c + r[2] + off * nz / nl; o[1] = v * H;
    return o;
  };
  HFig.prototype._torso = function () {
    var M = new Mesher(), self = this, c = this.cols, kd = this.kd, H = this.dim.H, outer = lin(c[0]), i;
    /* 上着の胴。腰より下にも少し伸ばし、裾との継ぎ目を隠す */
    M.surf(40, 16, function (u, v, o) { var vv = v * 1.12 - 0.12; self._torsoPt(u * PI * 2, Math.max(0, vv), 0, o); if (vv < 0) { o[1] = vv * H * 0.8; o[0] *= 1.02; o[2] *= 1.02; } }, outer, 8, 3, true);
    var kind = this.kind;
    if (kind === 'noshi' || kind === 'sokutai' || kind === 'kariginu') this._roundCollar(M);
    else this._vCollar(M);
    // 胴の開口から首の根元まで内襟を折り返す。首を傾けても背景が透けない。
    M.surf(48, 4, function (u, v, o) {
      var th=u*2*PI, r=0.059-0.041*v;
      o[0]=Math.sin(th)*r;
      var front = Math.cos(th);
      var backRise = kd.kesa ? 0.025 * Math.max(0, -front) * Math.sin(v * PI / 2) : 0;
      o[1]=H+0.001+0.002*Math.sin(v*PI)-0.009*v*v-0.013*Math.max(0,front)*v+backRise;
      o[2]=Math.cos(th)*r-0.009*(1-v);
    }, lin(kd.kesa ? c[0] : '#eee6dc'), 3, 1, true, true);
    if (kd.kesa) this._kesa(M);
    if (kind === 'sokutai') {   /* 石帯 */
      M.surf(40, 2, function (u, v, o) { self._torsoPt(u * PI * 2, 0.08 + v * 0.06, 0.006, o); }, lin('#151316'), 8, 1, true);
    }
    if (kind === 'kariginu' || kind === 'noshi') {   /* 当帯（腰の帯） */
      M.surf(40, 2, function (u, v, o) { self._torsoPt(u * PI * 2, 0.06 + v * 0.05, 0.005, o); }, lin(c[0]).multiplyScalar(0.82), 8, 1, true);
    }
    return M.build();
  };
  /* 女・僧・子：前で合わせる襟。外の衣ほど V が深く、内へ行くほど首に近い。襲の色が段に見える */
  HFig.prototype._vCollar = function (M) {
    var self = this, c = this.cols, n = this.fem ? this.nLay : 2, layers = [], i;
    for (i = 0; i < n; i++) layers.push(i === 3 && (this.id === 'otona' || this.id === 'nyobo') ? c[1] : c[i]);
    if (!this.fem || this.kind === 'ama') layers = [c[0], c[1] || c[0]];
    layers.push('#f6f2ea');                          /* いちばん内の白（単・小袖） */
    var L = layers.length, depth0 = this.child ? 0.7 : 0.66;
    for (i = 0; i < L; i++) {
      var col = lin(layers[i]), vd = depth0 + i * (0.22 / L), off = 0.003 + (L - i) * 0.002, w = 0.06;
      [-1, 1].forEach(function (sd) {
        M.surf(14, 2, function (u, v, o) {
          /* u: 0 = 前の合わせ目 .. 1 = 後ろ首。v: 帯の幅 */
          var th = sd * (0.02 + u * (PI - 0.02)), vv = K.lerp(vd, 0.975, smooth(0, 0.2, u)) + v * w * (0.6 + 0.4 * smooth(0, 0.2, u));
          self._torsoPt(th, Math.min(1, vv), off + 0.002 * v, o);
          if (u < 0.06 && sd > 0) o[0] -= 0.02 * (1 - u / 0.06);
        }, col, 2, 1);
      });
    }
  };
  /* 男：盤領（あげくび）。首に沿って立つ丸い襟（浮いた輪にしない）：胴の肩から首の付け根へ立ち上がり、上の縁は丸く折り返して
     内側へ下りる（縁から内の単の白がのぞく）。右の首の横に留め（蜻蛉）。首の太さは頭の網目から測った値（首の中心は胴より少し前） */
  HFig.prototype._roundCollar = function (M) {
    var self = this, c = this.cols, H = this.dim.H, col = lin(c[0]), hit = lin('#f6f2ea'), dark = lin(c[0]).multiplyScalar(0.55);
    var nx = 0.054, nz = 0.049, ncz = 0.002, top = H + 0.011, vb = 0.973;
    function ring(th, v, o) {   /* v：0＝胴の上の付け根 … 1＝首のまわりの上の縁 */
      var tr = self._torsoR(vb, th), bx = (tr[0] + 0.004) * Math.sin(th), bz = (tr[1] + 0.004) * Math.cos(th) + tr[2];
      var t = smooth(0, 1, v), bulge = 0.004 * Math.sin(v * PI);
      var tx = (nx + bulge) * Math.sin(th), tz = (nz + bulge) * Math.cos(th) + ncz;
      o[0] = K.lerp(bx, tx, t); o[2] = K.lerp(bz, tz, t); o[1] = K.lerp(vb * H, top, Math.pow(v, 0.8));
      return o;
    }
    M.surf(40, 6, function (u, v, o) { ring(u * PI * 2, v, o); }, col, 4, 1, true);
    /* 上の縁：丸く折り返す（厚み） */
    M.surf(40, 4, function (u, v, o) {
      var th = u * PI * 2, a = v * PI, r = 0.0042;
      ring(th, 1, o); var sx = Math.sin(th), cz = Math.cos(th);
      o[0] += sx * r * (Math.cos(a) - 1); o[2] += cz * r * (Math.cos(a) - 1); o[1] += r * Math.sin(a);
    }, col, 4, 1, true);
    /* 内側：縁のすぐ内に単の白、その下は陰 */
    M.surf(40, 3, function (u, v, o) {
      var th = u * PI * 2; ring(th, 1, o); var k = 1 - 0.0084 / 0.05;
      o[0] *= k; o[2] = ncz + (o[2] - ncz) * k; o[1] = top - v * 0.03;
    }, function (u, v) { return v < 0.34 ? hit : dark; }, 4, 1, true, true);
    var k = new T.SphereGeometry(0.0085, 8, 6); k.translate(-0.052, top - 0.012, 0.03);
    addGeo(M, k, col); k.dispose();
  };
  function addGeo(M, g, col) {
    var P = g.attributes.position, I = g.index, base = M.p.length / 3, i;
    for (i = 0; i < P.count; i++) { M.p.push(P.getX(i), P.getY(i), P.getZ(i)); M.c.push(col.r, col.g, col.b); if (M.a) M.c.push(1); M.u.push(0, 0); }
    if (I) for (i = 0; i < I.count; i++) M.i.push(base + I.getX(i)); else for (i = 0; i < P.count; i++) M.i.push(base + i);
  }
  /* 袈裟：左肩から右の脇へ斜めにかける */
  HFig.prototype._kesa = function (M) {
    var self = this, col = lin(this.cols[1] || '#a58c5c'), line = lin(this.cols[1] || '#a58c5c').multiplyScalar(0.7);
    M.surf(48, 4, function (u, v, o) {
      var th = u * PI * 2, vc = 0.55 + 0.32 * Math.sin(th - PI / 2) * 0.9;
      self._torsoPt(th, K.clamp(vc - 0.1 + v * 0.2, 0, 0.97), 0.008, o);
    }, function (u, v) { return (Math.round(u * 48) % 6 === 0 || v === 0 || v === 1) ? line : col; }, 6, 1, true);
  };

  /* ---------- 腕の IK：肩から手首の行き先へ、上腕 a・前腕 b の二関節で届かせる ----------
   * 肩（armL/R）の回転は Euler(-lf, 0, z)、前腕（foreL/R）は Euler(-fx, 0, fz)。どちらも「下（-Y）」を骨の向きへ回す。
   * pole＝肘の向かう側（上体の座標）。結果 { lf, z, fx, fz } */
  var _ik = { d: new T.Vector3(), p: new T.Vector3(), u: new T.Vector3(), e: new T.Vector3(), f: new T.Vector3(), q: new T.Quaternion(), eu: new T.Euler() };
  function solveArm(S, Tg, a, b, pole) {
    var d = _ik.d.copy(Tg).sub(S), D = d.length(), mx = (a + b) * 0.995, mn = Math.abs(a - b) + 0.03;
    if (D > mx) { d.multiplyScalar(mx / D); D = mx; } else if (D < mn) { d.multiplyScalar(mn / Math.max(D, 1e-4)); D = mn; }
    var dn = d.clone().normalize(), A = Math.acos(K.clamp((a * a + D * D - b * b) / (2 * a * D), -1, 1));
    var p = _ik.p.copy(pole).addScaledVector(dn, -pole.dot(dn)); if (p.lengthSq() < 1e-6) p.set(0, -1, 0); p.normalize();
    var u = _ik.u.copy(dn).multiplyScalar(Math.cos(A)).addScaledVector(p, Math.sin(A)).normalize();
    var E = _ik.e.copy(S).addScaledVector(u, a), f = _ik.f.copy(S).add(d).sub(E).normalize();
    var z = Math.asin(K.clamp(u.x, -1, 1)), lf = Math.atan2(u.z, -u.y);
    _ik.q.setFromEuler(_ik.eu.set(-lf, 0, z)).invert(); f.applyQuaternion(_ik.q);
    return { lf: lf, z: z, fx: Math.atan2(f.z, -f.y), fz: Math.asin(K.clamp(f.x, -1, 1)) };
  }
  /* 袖の芯（肩 0 → 袖口）の点と向き：肘のまわり（a±r）で前腕の向きへなめらかに曲がる弧。表を作って引く */
  function bendTable(a, r, Ls, fx, fz) {
    var N = 40, C = new Float32Array((N + 1) * 3), Q = [], q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), i, ds = Ls / N, x = 0, y = 0, z = 0;
    for (i = 0; i <= N; i++) {
      var s = i * ds, w = smooth(a - r, a + r, s); q.setFromEuler(e.set(-fx * w, 0, fz * w)); Q.push(q.clone());
      C[i * 3] = x; C[i * 3 + 1] = y; C[i * 3 + 2] = z;
      var wm = smooth(a - r, a + r, s + ds / 2); q.setFromEuler(e.set(-fx * wm, 0, fz * wm)); v.set(0, -ds, 0).applyQuaternion(q); x += v.x; y += v.y; z += v.z;
    }
    return { N: N, ds: ds, C: C, Q: Q, a: a, r: r };
  }
  function bendAt(B, s, outP, outQ) {
    if (s <= 0) { outP.set(0, -s, 0); outQ.set(0, 0, 0, 1); return; }
    var f = Math.min(B.N - 1e-6, s / B.ds), i = Math.floor(f), t = f - i, C = B.C;
    outP.set(K.lerp(C[i * 3], C[i * 3 + 3], t), K.lerp(C[i * 3 + 1], C[i * 3 + 4], t), K.lerp(C[i * 3 + 2], C[i * 3 + 5], t));
    if (s > B.N * B.ds) outP.add(_bv.set(0, -(s - B.N * B.ds), 0).applyQuaternion(B.Q[B.N]));
    outQ.copy(B.Q[i]).slerp(B.Q[Math.min(B.N, i + 1)], t);
  }
  var _bv = new T.Vector3(), _bp = new T.Vector3(), _bq = new T.Quaternion(), _bm = new T.Matrix4(), _bm2 = new T.Matrix4();

  /* ---------- 袖（上腕から前腕へ、肘で曲がる）。袖口に襲の色目、袂は重力の側へ平たく垂れる ----------
   * 網目は「芯の長さ s」と「その点の断面での位置 q」で持ち、肘の角度が変わるたびに芯の弧へ巻き直す（bendSleeve）。
   * 目標の姿勢での形を作るときに、胴・頭・裾（膝）・床へめり込む点を外へ押し出す。 */
  HFig.prototype._sleeve = function (side, P, A) {
    var M = new Mesher(), self = this, c = this.cols, fem = this.fem, al = this.armLen;
    var n = fem ? this.nLay : 2, i, reach = A.reach || 0, Lw = al.a + al.b, L;
    var layers = []; for (i = 0; i < n; i++) layers.push(fem ? c[i] : (i ? (this.kind === 'kariginu' ? c[1] : '#f4efe2') : c[0]));
    if (this.kind === 'sou' || this.kind === 'ama') layers = [c[0], '#f2eee6'];
    var bag = (this.kind === 'ama' ? 0.153 : fem ? 0.2 : 0.15) * (this.child ? 0.8 : 1);
    var hi = this.tier !== 'low' && !this.far, seed = this.seed, R0 = 0.07;
    /* 目標の姿勢での、肩の座標 → 上体 → pivot の行列と、肩の座標での重力の向き */
    var B = bendTable(al.a, R0, Lw + 0.12, A.fx, A.fz);
    var Mua = new T.Matrix4().compose(this[side > 0 ? 'armL' : 'armR'].position, new T.Quaternion().setFromEuler(new T.Euler(-A.lf, 0, A.z)), new T.Vector3(1, 1, 1));
    var Mpu = new T.Matrix4().compose(new T.Vector3(0, P.lie ? 0.15 : P.st ? this.wStand : this.wSit, 0), new T.Quaternion().setFromEuler(new T.Euler(P.lean || 0, P.yaw || 0, 0)), new T.Vector3(1, 1, 1));
    var Mpa = new T.Matrix4().multiplyMatrices(Mpu, Mua), Mpai = new T.Matrix4().copy(Mpa).invert(), Muai = new T.Matrix4().copy(Mua).invert();
    var gArm = new T.Vector3(0, -1, 0).transformDirection(Mpai), gl = new T.Vector3(), qq = new T.Quaternion();
    /* 前腕を上げると（袖口が肘より高い）、袖は肘の方へずり落ちて手首が出る */
    bendAt(B, Lw, _bp, qq); gl.copy(gArm).applyQuaternion(qq.invert());
    reach += 0.075 * smooth(0.05, 0.7, gl.y); L = Lw + 0.035 - reach;
    var Sarr = [], THa = [], VVa = [];
    /* 袖の面の 1 点：th＝腕のまわりの角度、vv＝肩 0 → 袖口 1。ひだ・袖口への広がり・波打つ袖口・袂の垂れ。まっすぐな腕の座標で返す */
    function pt(th, vv, shrink, len, off, o) {
      /* 肩口（vv<0）：表の衣を首の方へ少し延ばし、胴の肩の線となだらかにつなぐ */
      /* 肩口（vv<0）は丸い蓋に閉じる：肩の線へなだらかに上がって首の方へ寄り、筒の口（中の暗い穴）を見せない */
      var cap = vv < 0 ? Math.min(1, -vv / 0.24) : 0, cph = cap * PI / 2, dome = Math.cos(cph), lift = Math.sin(cph); vv = Math.max(0, vv);
      THa.push(th); VVa.push(vv); var s = len * vv; Sarr.push(s);
      var rx = K.lerp(0.055, fem ? 0.094 : 0.082, smooth(0, 0.55, vv)) - shrink, rz = K.lerp(0.068, fem ? 0.14 : 0.127, smooth(0, 0.65, vv)) - shrink;
      if (cap) { rx *= dome; rz *= dome; }
      var fl = 1 + 0.07 * smooth(0.8, 1, vv);
      var fold = (0.011 * Math.sin(th * 4 + seed + side + vv * 1.6) + 0.006 * Math.sin(th * 7 + seed * 2 - vv * 2.2) + 0.0028 * Math.sin(th * 13 + side * 3 + seed)) * smooth(0.12, 0.9, vv);
      var x = ((rx * fl + fold + off) * Math.sin(th) - 0.05 * lift) * side, z = (rz * fl + fold + off) * Math.cos(th), y = -s + 0.04 * lift;
      /* その点での重力（断面の座標）。袂は重力の側に平たい袋になって垂れる */
      bendAt(B, s, _bp, qq); gl.copy(gArm).applyQuaternion(qq.invert());
      var sg = Math.sqrt(gl.x * gl.x + gl.z * gl.z), thG = Math.atan2(gl.x, gl.z - 0.15), tha = Math.atan2(x, z);
      /* 腕の上側（重力と反対の側）は布が腕に沿って落ちる：筒にならないよう、上の面を腕へ寄せる */
      var up = Math.max(0, -Math.cos(tha - thG)), kc = (1 - 0.42 * up * sg * smooth(0.08, 0.45, vv)) * (1 - 0.32 * smooth(0, 0.8, gl.y) * smooth(0.5, 1, vv));
      x *= kc; z *= kc;
      var dn = Math.max(0, Math.cos(tha - thG)), drop = bag * smooth(0.15, 1, vv) * Math.pow(dn, 0.6);
      var hem = (0.012 * Math.sin(th * 3 + seed) + 0.006 * Math.sin(th * 5 + side * 2)) * smooth(0.82, 1, vv);
      var ex = Math.cos(thG), ez = -Math.sin(thG), cr = (x * ex + z * ez) * 0.35 * drop / (bag + 1e-6) * sg;
      o[0] = x - cr * ex + drop * gl.x * 1.1; o[1] = y + hem + drop * (gl.y < 0 ? -1 : 1) * (1 - sg) * 0.6; o[2] = z - cr * ez + drop * gl.z * 1.1;
      return o;
    }
    var LAY = [];
    layers.forEach(function (hex, li) {
      /* 重ねが多いとき（6 枚）は段を細く。内の衣は袖口の近くだけなので粗く */
      /* 内の衣は表と同じ周の分け方にし、少しあいだを空ける（粗い面が表の曲面を突き抜けないように） */
      var many = n > 4, col = lin(hex), len = L + li * (many ? 0.0085 : 0.014), shrink = li * (many ? 0.0034 : 0.008), v0 = li ? (many ? 0.8 : 0.72) : -0.24;
      var k0 = Sarr.length, nu0 = hi ? 30 : 28, nv0 = li ? (many ? 2 : 4) : (hi ? 18 : 16);
      M.surf(nu0, nv0, function (u, v, o) { pt(u * PI * 2, K.lerp(v0, 1, v), shrink, len, 0, o); }, col, 3, 2, true);
      LAY.push([k0, Sarr.length, li, nu0, nv0, v0]);
    });
    /* 一番内側の袖を手首へ返し、口から筒の奥が見えないよう裏地を置く。 */
    var last = layers.length - 1, fine = n > 4, liningLen = L + last * (fine ? 0.0085 : 0.014);
    var liningShrink = last * (fine ? 0.0034 : 0.008), liningStart = Sarr.length;
    var liningColor = lin(layers[0]).multiplyScalar(1.06), liningSides = hi ? 30 : 28;
    M.surf(liningSides, 3, function (u, v, o) {
      pt(u * 2 * PI, 1, liningShrink, liningLen, 0, o);
    }, liningColor, 3, 1, true);
    /* 狩衣：袖口の袖括（そでぐくり）の紐を縁に通す */
    if (this.kind === 'kariginu') {
      var cord = lin(c[1] || '#d8cfb0'), k1 = Sarr.length;
      M.surf(28, 3, function (u, v, o) {
        var th = u * PI * 2, a2 = v * PI * 2, r0 = 0.005;
        pt(th, 1, 0, L, r0 * Math.cos(a2), o); o[1] += 0.006 + r0 * Math.sin(a2);
      }, cord, 3, 1, true);
      LAY.push([k1, Sarr.length, 0]);
    }
    var g = M.build(), pos = g.attributes.position.array, nv = pos.length / 3, S = new Float32Array(Sarr), Qd = new Float32Array(nv * 3);
    /* 断面の位置 q（まっすぐな腕では芯が (0,-s,0)） */
    for (i = 0; i < nv; i++) { Qd[i * 3] = pos[i * 3]; Qd[i * 3 + 1] = pos[i * 3 + 1] + Math.max(0, S[i]); Qd[i * 3 + 2] = pos[i * 3 + 2]; }
    /* 目標の姿勢で、胴・頭・膝（裾の山）・床へのめり込みを外へ押し出す */
    var sk = P.lie ? null : this._lower(!!P.st).userData.info, H = this.dim.H, hc = this._headCenterU(P), hr = 0.1 * this.headScale;
    var pA = new T.Vector3(), pU = new T.Vector3(), pP = new T.Vector3(), o3 = [0, 0, 0];
    /* 内の衣（袖口の重ね・紐）は、表の衣と同じだけ動かす（別々に押し出すと、内の衣が表を突き抜けて斑に見える） */
    var L0 = LAY[0], dQ = new Float32Array((L0[1] - L0[0]) * 3);
    function outerD(th, vv, out) {
      var nu0 = L0[3], nv0 = L0[4], fu = ((th / (PI * 2)) % 1 + 1) % 1 * nu0, fv = K.clamp((vv - L0[5]) / (1 - L0[5]), 0, 1) * nv0;
      var i0 = Math.floor(fu) % nu0, i1 = (i0 + 1) % nu0, tu = fu - Math.floor(fu), j0 = Math.min(nv0 - 1, Math.floor(fv)), tv = fv - j0, k;
      for (k = 0; k < 3; k++) {
        var a = dQ[(j0 * nu0 + i0) * 3 + k], b = dQ[(j0 * nu0 + i1) * 3 + k], c2 = dQ[((j0 + 1) * nu0 + i0) * 3 + k], d2 = dQ[((j0 + 1) * nu0 + i1) * 3 + k];
        out[k] = K.lerp(K.lerp(a, b, tu), K.lerp(c2, d2, tu), tv);
      }
      return out;
    }
    LAY.forEach(function (Ly, ly) {
      var m = 0.016 - Ly[2] * 0.0016;
      for (i = Ly[0]; i < Ly[1]; i++) {
        var s = S[i]; if (s < 0.05) continue;
        if (ly) {
          outerD(THa[i], VVa[i], o3); Qd[i * 3] += o3[0]; Qd[i * 3 + 1] += o3[1]; Qd[i * 3 + 2] += o3[2];
          continue;
        }
        var q0x = Qd[i * 3], q0y = Qd[i * 3 + 1], q0z = Qd[i * 3 + 2];
        var wgt = smooth(0.05, 0.16, s);
        bendAt(B, s, _bp, qq); pA.set(Qd[i * 3], Qd[i * 3 + 1], Qd[i * 3 + 2]).applyQuaternion(qq).add(_bp);
        pU.copy(pA).applyMatrix4(Mua);
        var x0 = pU.x, y0 = pU.y, z0 = pU.z;
        /* 胴（上体の座標の楕円柱） */
        var vT = y0 / H;
        if (vT < 1.02 && vT > -0.15) {
          var tr = self._torsoR(Math.max(0, vT)), ex2 = pU.x / (tr[0] + m), ez2 = (pU.z - tr[2]) / (tr[1] + m), e2 = ex2 * ex2 + ez2 * ez2;
          if (e2 < 1 && e2 > 1e-6) { var kk = 1 / Math.sqrt(e2); pU.x *= kk; pU.z = tr[2] + (pU.z - tr[2]) * kk; }
        }
        /* 頭（球） */
        _bv.copy(pU).sub(hc); var hl = _bv.length();
        if (hl < hr + m && s > 0.15) pU.copy(hc).addScaledVector(_bv.normalize(), hr + m);
        pU.set(x0 + (pU.x - x0) * wgt, y0 + (pU.y - y0) * wgt, z0 + (pU.z - z0) * wgt);
        pP.copy(pU).applyMatrix4(Mpu);
        /* 裾の山（膝・裾の上に袖が載る）と床 */
        if (sk) { var ys = moundY(sk, pP.x, pP.z, o3); if (ys > -1 && pP.y < ys + m) pP.y = K.lerp(pP.y, ys + m, wgt); }
        var fy = 0.008 + (2 - Ly[2]) * 0.0012; if (pP.y < fy) pP.y = fy;
        pA.copy(pP).applyMatrix4(Mpai).sub(_bp).applyQuaternion(qq.invert());
        Qd[i * 3] = pA.x; Qd[i * 3 + 1] = pA.y; Qd[i * 3 + 2] = pA.z;
        var di = (i - L0[0]) * 3; dQ[di] = pA.x - q0x; dQ[di + 1] = pA.y - q0y; dQ[di + 2] = pA.z - q0z;
      }
    });
    // 衝突補正を済ませた袖口から裏地を張り、折り返しを布の内側に留める。
    var opening = LAY[last][1] - liningSides, cx = 0, cy = 0, cz = 0;
    for (i = opening; i < opening + liningSides; i++) {
      cx += Qd[i * 3] / liningSides;
      cy += Qd[i * 3 + 1] / liningSides;
      cz += Qd[i * 3 + 2] / liningSides;
    }
    for (i = 0; i < 4 * liningSides; i++) {
      var u = i % liningSides, v = Math.floor(i / liningSides) / 3;
      var hem = (opening + u) * 3, dst = (liningStart + i) * 3;
      Qd[dst] = K.lerp(Qd[hem], cx, v * 0.98);
      Qd[dst + 1] = K.lerp(Qd[hem + 1], cy + 0.018, v);
      Qd[dst + 2] = K.lerp(Qd[hem + 2], cz, v * 0.98);
    }
    g.userData.bend = { S: S, Q: Qd, a: al.a, r: R0, L: Lw + 0.12, fx: null, fz: null };
    bendSleeve(g, A.fx, A.fz);
    return g;
  };
  /* 裾の山の高さ（pivot の座標 x,z の上）。山の外なら -9 */
  function moundY(sk, x, z, o) {
    var th = Math.atan2(x, z), r = Math.sqrt(x * x + z * z), lo = 0, hi = 1, k;
    sk.S(th, 0, 0, o); var r0 = Math.sqrt(o[0] * o[0] + o[2] * o[2]); if (r <= r0) return sk.H + 0.012;
    sk.S(th, 1, 0, o); if (r >= Math.sqrt(o[0] * o[0] + o[2] * o[2])) return -9;
    for (k = 0; k < 14; k++) { var mid = (lo + hi) / 2; sk.S(th, mid, 0, o); if (Math.sqrt(o[0] * o[0] + o[2] * o[2]) < r) lo = mid; else hi = mid; }
    sk.S(th, (lo + hi) / 2, 0, o); return o[1];
  }
  /* 肘の角度（fx, fz）で、袖の網目を芯の弧へ巻き直す */
  function bendSleeve(g, fx, fz) {
    var D = g.userData.bend; if (!D || (D.fx === fx && D.fz === fz)) return;
    D.fx = fx; D.fz = fz;
    var B = bendTable(D.a, D.r, D.L, fx, fz), pos = g.attributes.position, p = pos.array, n = pos.count, i;
    for (i = 0; i < n; i++) {
      bendAt(B, D.S[i], _bp, _bq); _bv.set(D.Q[i * 3], D.Q[i * 3 + 1], D.Q[i * 3 + 2]).applyQuaternion(_bq).add(_bp);
      p[i * 3] = _bv.x; p[i * 3 + 1] = _bv.y; p[i * 3 + 2] = _bv.z;
    }
    pos.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
    D.B = B;
  }
  /* 手首（前腕の群れ）を、袖の芯の弧に合わせて置く */
  HFig.prototype._placeFore = function (side, fx, fz) {
    var fg = side > 0 ? this.foreL : this.foreR, al = this.armLen, sl = side > 0 ? this.sleeveL : this.sleeveR;
    var D = sl && sl.geometry.userData.bend, B = D && D.B && D.fx === fx && D.fz === fz ? D.B : bendTable(al.a, 0.07, al.a + al.b + 0.1, fx, fz);
    bendAt(B, al.a + al.b, fg.position, fg.quaternion);
  };
  /* 上体の座標での頭の中心（姿勢の目標の うつむき・振り で） */
  HFig.prototype._headCenterU = function (P, off) {
    var hs = this.headScale, v = new T.Vector3(off ? off[0] * hs : 0, this.headO.y + (off ? off[1] * hs : 0), this.headO.z + (off ? off[2] * hs : 0));
    v.applyEuler(new T.Euler(P.hp || 0, P.hy || 0, 0)); v.y += this.headG.position.y;
    return v;
  };
  HFig.prototype._hands = function () {
    if (this.handsMade || !root.GJ3_HD_ASSETS.hands) return;
    this.handsMade = true;
    var tone = this.headLook.tone, P = { skin: new T.Color(tone).getHex(), skinRed: new T.Color(tone).offsetHSL(-0.01, 0.1, -0.12).getHex(), skinLight: new T.Color(tone).offsetHSL(0, 0, 0.04).getHex() };
    this.handP = P; this.hand = {};
  };
  HFig.prototype._hand = function (side, pose) {
    this._hands(); if (!this.hand) return null;
    var key = side + pose; if (this.hand[key]) return this.hand[key];
    var m = buildHand(pose, side > 0 ? 'L' : 'R', this.handP, this.tier === 'low' || this.far ? 'low' : 'high');
    if (!m) return null;
    var g = new T.Group(); g.add(m); (side > 0 ? this.foreL : this.foreR).add(g);
    m.rotation.set(PI, side > 0 ? -PI / 2 : PI / 2, 0, 'YXZ');
    g.position.set(0, 0, 0.005);
    g.scale.setScalar(this.child ? 0.75 : this.fem ? 0.88 : 0.95);
    return (this.hand[key] = g);
  };

  /* ---------- 裾（下半身） ---------- */
  HFig.prototype._lower = function (stand) {
    var key = stand ? 'st' : 'si'; if (this.lowers[key]) return this.lowers[key];
    var M = new Mesher(), self = this, c = this.cols, kd = this.kd, fem = this.fem, kind = this.kind, i;
    var foot = footFn(fem, stand, this.seed, this.trail, this.child ? 0.85 : 1), H = (stand ? this.wStand : this.wSit) + 0.03;
    var topRx = stand ? 0.17 : 0.145, topRz = stand ? 0.14 : 0.115, p = stand ? 2.2 : (fem ? 1.6 : 1.3);
    var outer = lin(c[0]);
    var hak = fem ? (kind === 'ama' ? lin('#6d6863') : kind === 'shojo' || kind === 'warawa' || kind === 'chigo' ? null : lin(this.id === 'murasaki' ? '#5a2440' : '#a3202a')) : lin(kind === 'kariginu' ? (c[2] || c[1]) : (c[1] || c[0]));
    if (kind === 'sou') hak = null;
    var nl = fem ? this.nLay : 1, many = nl > 4;
    var openW = function (v) { return fem ? (0.1 + 0.36 * v) : (kind === 'kariginu' ? 0.35 + 0.55 * v : 0.2 + 0.4 * v); };
    function S(th, v, off, o) {
      var r0x = topRx, r0z = topRz, R = foot(th), t = Math.pow(v, stand ? 1.25 : 0.7);
      var rr = K.lerp(Math.sqrt(1 / (Math.pow(Math.sin(th) / r0x, 2) + Math.pow(Math.cos(th) / r0z, 2))), R, t);
      /* ひだ：裾に近いほど深く */
      var fold = (0.016 * Math.sin(th * 11 + self.seed) + 0.009 * Math.sin(th * 23 + self.seed * 3)) * smooth(0.15, 1, v);
      if (self.id === 'genji' && !stand) fold += 0.022 * Math.cos(th * 6 + v * 2) * Math.sin(PI * v);
      rr += fold + off;
      var y = H * Math.pow(1 - v, p) + 0.012 + Math.max(0, fold) * 0.4 * v;
      /* 座る男：膝のふくらみ（あぐら）を前に */
      if (!fem && !stand) { var kn = Math.exp(-Math.pow((Math.abs(Math.sin(th)) - 0.55) / 0.35, 2)) * smooth(0, 0.6, Math.cos(th)); y += 0.06 * kn * smooth(0.3, 0.7, v) * (1 - smooth(0.8, 1, v)); }
      o[0] = rr * Math.sin(th); o[1] = y; o[2] = rr * Math.cos(th);
      return o;
    }
    function inOpen(th, v) { var a = Math.atan2(Math.sin(th), Math.cos(th)); return Math.abs(a) < openW(v); }
    /* 表の衣：前の合わせ目（くさび形）を空け、そこに一段奥の袴を置く */
    var W1 = hak ? openW : function () { return 0; };
    var NU = this.tier === 'low' || this.far ? 56 : 88;
    M.surf(NU, 20, function (u, v, o) { var w = W1(v); S(w + u * (PI * 2 - 2 * w), v, 0, o); }, outer, 10, 3, !hak);
    if (hak) M.surf(16, 22, function (u, v, o) { var w = openW(v) * 1.04; S(-w + u * 2 * w, v, -0.006, o); }, hak, 2, 3);
    /* 合わせ目の縁：内の衣の色が段に見える（女） */
    if (fem && hak && nl > 1) {
      for (i = 1; i < nl; i++) {
        (function (i) {
          var col = lin(c[i]);
          [-1, 1].forEach(function (sd) {
            M.surf(1, 20, function (u, v, o) {
              var st = many ? 0.017 : 0.026, vv = 0.04 + v * 0.96, w = openW(vv), th = sd * (w - (i) * st + u * st);
              S(th, vv, -0.0015 * i, o);
            }, col, 1, 4);
          });
        })(i);
      }
    }
    /* 裾の重なり：内の衣ほど外へ少しずつはみ出す */
    for (i = 1; i < nl; i++) {
      (function (i) {
        var col = lin(c[i]), k = 1 + (many ? 0.026 : 0.04) * i, w = hak ? openW(1) - i * (many ? 0.017 : 0.026) : 0;
        M.surf(many ? 60 : 88, many ? 1 : 2, function (u, v, o) {
          var th = w + u * (PI * 2 - 2 * w), R = foot(th) * K.lerp(0.95, k, v) + (0.016 * Math.sin(th * 11 + self.seed) + 0.009 * Math.sin(th * 23 + self.seed * 3));
          o[0] = R * Math.sin(th); o[2] = R * Math.cos(th); o[1] = 0.016 - i * 0.003 - v * 0.006;
        }, col, 10, 1, !hak);
      })(i);
    }
    /* 束帯の裾（下襲の裾＝きょ）・御引直衣の後ろへ引く裾 */
    if (kd.kyo || this.id === 'mikado') {
      var kcol = lin(kd.kyo ? (c[1] || c[0]) : c[0]), long = kd.kyo ? 1.55 : 0.9;
      M.surf(10, 18, function (u, v, o) {
        var w = 0.28 + 0.06 * v, x = (u - 0.5) * w * 2, z = -0.18 - v * long, y = Math.max(0.012, H * 0.6 * Math.pow(1 - smooth(0, 0.3, v), 2)) + 0.004 * Math.sin(u * 12 + v * 4);
        o[0] = x + 0.04 * v; o[1] = y; o[2] = z;
      }, kcol, 3, 6);
    }
    var m = this._mesh(this.pivot, M.build()); m.userData.info = { foot: foot, H: H, topR: topRx, p: p, S: S };
    return (this.lowers[key] = m);
  };


  /* ---------- 頭の飾り：髪の房（頭について動く分）・冠・烏帽子 ---------- */
  HFig.prototype._headDeco = function () {
    if (G.buildPortrait && isHeian(this.headLook.role) && this.hairStyle !== 'mizura') return;
    var M = new Mesher(true), hs = this.hairStyle, self = this, black = lin('#ffffff'), i, r = K.rng(this.seed * 100 | 0);
    function fadeEnd(k) { return function (u, v) { return 1 - smooth(1 - k, 1, v); }; }
    function clumps(n, mk) { for (var j = 0; j < n; j++) mk(j, (j + 0.5) / n - 0.5, r()); }
    if (this.fem || this.child) {
      /* 後ろ頭を覆う房（髪の殻との継ぎ目を隠す） */
      var backLen = hs === 'ama' ? -0.2 : hs === 'ougi' ? -0.3 : hs === 'mid' ? -0.52 : hs === 'short' ? -0.06 : -0.15;
      if (hs !== 'none' && hs !== 'mizura') clumps(hs === 'short' ? 5 : 9, function (j, f, rr) {
        var x = f * 0.15, sp = hs === 'ougi' ? 2.6 : hs === 'ama' ? 1.35 : 1.15, z0 = -0.088 + Math.abs(f) * 0.05;
        var end = backLen * (0.94 + rr * 0.1);
        var pts = [[x * 0.6, 0.075, -0.06], [x * 0.9, 0.045, z0 - 0.002], [x, 0.0, z0 - 0.012], [x * (1 + (sp - 1) * 0.5), -0.09, z0 - 0.006], [x * sp, end, z0 - 0.02 - (hs === 'ougi' ? 0.02 : 0)]];
        if (end > -0.1) pts = pts.slice(0, 4).map(function (q, k) { return k === 3 ? [q[0], end, q[2]] : q; });
        strip(M, pts, [0.006, 0.03, 0.034, 0.036 * sp * 0.8, 0.04 * sp], 0.006, [x * 2, 0, -1], 18, black, hs === 'ama' || hs === 'ougi' || hs === 'mid' ? fadeEnd(0.04) : fadeEnd(0.1));
      });
      var hz = isHeian(this.headLook.role) && this.heads.low;
      if (hz && !G.buildPortrait) this._locksH(M, hs, r, fadeEnd);
      /* 鬢（びん）・額髪：顔の両脇に下がる房。耳を隠し、肩の前へ */
      var sideLen = hs === 'long' ? -0.36 : hs === 'ama' ? -0.19 : hs === 'ougi' ? -0.22 : hs === 'mid' ? -0.2 : 0;
      if (sideLen && !hz) [-1, 1].forEach(function (sd) {
        clumps(3, function (j, f, rr) {
          var x0 = 0.05 + j * 0.006, z0 = 0.026 - j * 0.022, wd = j === 1 ? 0.056 : 0.032;
          var pts = [[sd * x0 * 0.9, 0.07, z0 - 0.012], [sd * (x0 + 0.024), 0.045, z0 + 0.0], [sd * (0.088 + j * 0.005), -0.015, z0 - 0.008], [sd * (0.094 + j * 0.006), -0.12, z0 - 0.004], [sd * (0.096 + j * 0.008), sideLen * (0.95 + rr * 0.08), z0 + 0.016]];
          strip(M, pts, [0.004, wd * 0.8, wd, wd, hs === 'ougi' ? wd * 1.6 : wd * 0.9], 0.004, [sd, 0, 0.3], 18, black, fadeEnd(hs === 'long' ? 0.12 : 0.04));
        });
      });
      if (hs === 'mizura') [-1, 1].forEach(function (sd) {   /* 角髪：耳の横で輪に結う */
        // 耳の上から束を下ろし、耳たぶの下で小さく折り返した角髪。
        var side = sd * (self.id === 'ichinomiya' ? 0.071 : 0.065);
        var curve = new T.CatmullRomCurve3([[sd*0.056,0.056,0.01],[side,0.029,0.01],
          [side,0.005,0.009],[side,-0.019,0.006],[side,-0.031,-0.001],
          [side,-0.020,-0.009],[side,0.006,-0.007],[sd*0.057,0.038,-0.021]]
          .map(function (v) { return new T.Vector3(v[0],v[1],v[2]); }));
        var loop = new T.TubeGeometry(curve, 30, self.id === 'wakamiya' ? 0.0048 : 0.006, 8, false);
        addGeo(M, loop, black); loop.dispose();
      });
    }
    var hairM = M.p.length ? this._mesh(this.headWrap, M.build(), this.hmat) : null;
    if (hairM) hairM.renderOrder = 2;
    this.hairDeco = hairM;
    var kind = this.kind;
    if (kind === 'noshi' || kind === 'sokutai') this._mesh(this.headWrap, this._kanmuri(this.id === 'mikado'), lacquer());
    else if (kind === 'kariginu') this._mesh(this.headWrap, this._eboshi(), lacquer(true)).name = 'eboshi';
  };
  /* 新しい頭の房。頭の表面の表（surfTable）で、房を頭・耳の外へ沿わせる。角度 a：0＝正面、±π/2＝耳
   *   鬢削ぎ（びんそぎ）：分け目から頬へかかる房。顔まわりを柔らかく縁どる（若い女性はあごの高さ、少女は頬まで）
   *   長い髪：耳の後ろから肩の後ろへ（重ねた細い房。毛先は細り、透ける） */
  HFig.prototype._locksH = function (M, hs, r, fadeEnd) {
    var geo = heianGeo(this.headLook.role, 'low', this.headLook), R = surfTable(geo), white = lin('#ffffff');
    function hp(a, y, off) { var rr = R(y, a) + off; return [Math.sin(a) * rr, y, Math.cos(a) * rr - 0.01]; }
    function outw(p) { return [p.x, 0, p.z + 0.01]; }
    var girl = this.headLook.role === 'girl', ama = hs === 'ama', A = root.GJ3_HD_ASSETS.heads[this.headLook.role], ey = A.anchors.eyes[0].center[1];
    if (girl && (hs === 'ougi' || hs === 'mid')) {
      /* 目刺し（めざし）：子どもの前髪を眉の高さで切りそろえる（平安の童の髪。肩で切る振分髪と合わせて）。
         根元は髪の殻の下に隠し、生え際から額に沿って下ろす。毛先は細い毛に分かれる */
      var nf = 11, endY = ey + 0.024;
      for (var f = 0; f < nf; f++) {
        var a = (f / (nf - 1) - 0.5) * 1.3 + (r() - 0.5) * 0.05, rf = r(), e2 = endY - 0.007 * rf * rf - 0.005 * Math.pow(Math.abs(a) / 0.65, 2) + 0.002 * Math.sin(f * 2.7);
        var pf = [hp(a * 0.55, 0.09, 0.003), hp(a * 0.85, 0.074, 0.0045), hp(a * 1.0, (0.074 + e2) / 2, 0.004), hp(a * 1.03 + (r() - 0.5) * 0.04, e2, 0.0035)];
        strip(M, pf, [0.01, 0.016, 0.017, 0.012], 0.0012, outw, 10, white, fadeEnd(0.3), 3);
      }
    }
    [-1, 1].forEach(function (sd) {
      if (!girl && !ama) {
        /* こめかみの細い後れ毛（若い女性・大人の女性） */
        for (var t2 = 0; t2 < 2; t2++) {
          var a0 = sd * (0.8 + t2 * 0.08), rt = r();
          var pw = [hp(a0, 0.066, 0.0035), hp(a0 + sd * 0.12, 0.045, 0.0055), hp(a0 + sd * 0.18, 0.015 - rt * 0.006, 0.006), hp(a0 + sd * 0.16, -0.012 - rt * 0.01, 0.0055)];
          strip(M, pw, [0.004, 0.006, 0.005, 0.002], 0.0006, outw, 10, white, fadeEnd(0.35), 2);
        }
      }
      /* 鬢削ぎ：前の 2 房（頬の外の縁をおおい、毛先はあごの線へ内に寄る） */
      var cut = girl ? -0.045 : ama ? -0.03 : -0.07;
      [0, 1].forEach(function (j) {
        var da = j * 0.16, rr = r(), end = cut - j * 0.018 - rr * 0.008;
        var pts = [hp(sd * (0.3 + da * 0.5), 0.088, 0.001), hp(sd * (0.74 + da), 0.066, 0.0035), hp(sd * (1.0 + da), 0.035, 0.0045), hp(sd * (1.08 + da), 0.0, 0.005),
          hp(sd * (1.05 + da), (end + 0.0) * 0.5, 0.004), hp(sd * (0.98 + da), end, 0.0035)];
        var w = girl ? 0.02 : 0.022;
        strip(M, pts, [0.006, w * 0.8, w, w * 0.95, w * 0.7, w * 0.25], function (v) { return 0.0022 * (1 - v * 0.6); }, outw, 14, white, fadeEnd(0.16), 4);
      });
      if (hs === 'ama' || hs === 'ougi' || hs === 'mid') {
        /* 尼削ぎ（肩で切りそろえる）・少女の髪（肩で扇のように広がる）・童の髪：耳の後ろから肩へ */
        var len = hs === 'ama' ? -0.17 : hs === 'ougi' ? -0.2 : -0.19, spread = hs === 'ougi' ? 1.55 : 1.0;
        for (var j3 = 0; j3 < 3; j3++) {
          var a3 = sd * (1.22 + j3 * 0.2), r3 = r(), x3 = sd * (0.072 + j3 * 0.006), z3 = -0.004 - j3 * 0.026;
          var pts3 = [hp(a3, 0.062, 0.003), hp(a3 + sd * 0.05, 0.0, 0.0045), [x3, -0.07, z3], [x3 * (1 + 0.3 * (spread - 1)), (len - 0.07) / 2, z3 - 0.006], [x3 * spread, len - r3 * 0.02, z3 - 0.012]];
          strip(M, pts3, [0.012, 0.03, 0.034, 0.036 * spread, 0.042 * spread], 0.004, outw, 12, white, fadeEnd(hs === 'ama' ? 0.03 : 0.08), 3);
        }
      }
      if (hs !== 'long') return;
      /* 長い髪：耳の後ろから肩の後ろへ、細い房を重ねる */
      for (var j = 0; j < 4; j++) {
        var a0 = sd * (1.3 + j * 0.16), rr2 = r(), x1 = sd * (0.085 + j * 0.008 + rr2 * 0.006), z1 = -0.02 - j * 0.02;
        var p0 = hp(a0, 0.06, 0.003), p1 = hp(a0 + sd * 0.05, 0.0, 0.004);
        var pts2 = [p0, p1, [x1, -0.08, z1 + 0.006], [x1 * 1.12, -0.17, z1], [x1 * 1.16, -0.3 - rr2 * 0.04, z1 - 0.01]];
        strip(M, pts2, [0.012, 0.028, 0.03, 0.03, 0.012], 0.004, outw, 14, white, fadeEnd(0.15), 3);
      }
    });
  };
  var LAQ = {};
  function lacquer(soft) {
    var k = soft ? 's' : 'h'; if (LAQ[k]) return LAQ[k];
    var m = new T.MeshStandardMaterial({ color: lin(soft ? '#1a181b' : '#121014'), roughness: soft ? 0.62 : 0.54, metalness: 0, side: T.DoubleSide, bumpMap: silkBump(), bumpScale: soft ? 0.0008 : 0.0003 });
    m._gjShared = true; return (LAQ[k] = m);
  }
  /* 冠：頭にかぶる甲・髻を入れる巾子（こじ）・纓（えい）。帝は立纓（纓を立てる） */
  HFig.prototype._kanmuri = function (ryu) {
    var M = new Mesher(), k = lin('#ffffff');
    M.surf(48, 12, function (u, v, o) {          /* 甲：頭頂をおおう浅い椀 */
      var th = u * PI * 2, a = v * PI * 0.5, rx = 0.067, rz = 0.086;
      o[0] = Math.sin(th) * Math.pow(Math.cos(a), 0.78) * rx; o[2] = Math.cos(th) * Math.pow(Math.cos(a), 0.78) * rz - 0.003; o[1] = 0.067 + Math.sin(a) * 0.064 + 0.009 * Math.cos(th) * Math.cos(a);
    }, k, 4, 1, true, true);
    // 冠の裾を額まで折り返す。俯いた時も髪と冠の境に地肌が出ないようにする。
    M.surf(56, 6, function (u, v, o) {
      var a = u * 2 * PI, c = Math.cos(a), r = 0.0006*Math.sin(v*PI);
      o[0] = (0.067 + r) * Math.sin(a);
      o[1] = 0.059 + 0.011*c + 0.011*v;
      o[2] = (0.091 + r - 0.001*v) * c - 0.004;
    }, k, 4, 1, true, true);
    // 額に沿う縁。内側へ折り返して生え際との隙間を閉じる。
    M.surf(48, 8, function (u, v, o) {
      var th = u * PI * 2, a = PI * 2 * v, lip = Math.cos(a);
      o[0] = Math.sin(th) * (0.061 + 0.0074 * lip);
      o[2] = Math.cos(th) * (0.08 + 0.0087 * lip) - 0.003;
      o[1] = 0.060 + 0.011 * Math.cos(th) + 0.0016 * Math.sin(a);
    }, k, 4, 1, true, true);
    M.surf(24, 4, function (u, v, o) {          /* 巾子：後ろに立つ筒 */
      var th = u * PI * 2, rx = 0.03, rz = 0.026, y = 0.11 + v * 0.085;
      o[0] = Math.sin(th) * rx * (1 - v * 0.08); o[2] = Math.cos(th) * rz - 0.048 - v * 0.012; o[1] = y + (v === 1 ? 0.004 * Math.cos(th) : 0);
    }, k, 3, 1, true);
    M.surf(24, 1, function (u, v, o) { var th = u * PI * 2; o[0] = Math.sin(th) * 0.028 * (1 - v); o[2] = Math.cos(th) * 0.024 * (1 - v) - 0.06; o[1] = 0.195; }, k, 1, 1, true, true);
    /* 纓：巾子の後ろから。立纓は上へ反り、垂纓は背へ垂れる */
    var pts = ryu ? [[0, 0.17, -0.075], [0, 0.22, -0.11], [0, 0.27, -0.16], [0, 0.29, -0.22]] : [[0, 0.17, -0.075], [0, 0.15, -0.14], [0, 0.04, -0.18], [0, -0.1, -0.19], [0, -0.22, -0.18]];
    strip(M, pts, ryu ? [0.034, 0.042, 0.048, 0.05] : [0.03, 0.038, 0.042, 0.044, 0.044], 0.002, [0, 0.3, -1], 14, k);
    return M.build();
  };
  /* 立烏帽子：漆で固めた紗の高い帽子。頭にかぶる口から上はやや細り、頂は丸く後ろへ反る。前に「招き」のくぼみ、表に皺（さび） */
  HFig.prototype._eboshi = function () {
    var M = new Mesher(), k = lin('#ffffff'), seed = this.seed;
    function surface(u, v, o) {
      var th = u * PI * 2, front = Math.cos(th);
      // 若い男性の頭部断面に合わせ、口の前端を額、後端を髪のすぐ外に留める。
      var brim = 1 - smooth(0, 0.25, v), taper = smooth(0.05, 0.74, v);
      var rx = 0.067 - 0.015 * taper, rz = 0.074 - 0.012 * taper;
      var center = 0.015 - 0.006 * (1 - brim) - 0.046 * smooth(0.16, 0.94, v);
      // 正面の継ぎ目をまたぐくぼみ。頂は楕円弧で閉じ、皺も消してゆく。
      var dent = 0.011 * Math.exp((front - 1) * 10) * smooth(0.3, 0.6, v) * (1 - smooth(0.72, 0.93, v));
      var crumple = 0.002 * Math.sin(th * 7 + seed + v * 11) * smooth(0.1, 0.5, v) + 0.0014 * Math.sin(v * 37 + th * 3);
      var arc = Math.max(0, v - 0.75) * 2 * PI, round = v === 1 ? 0 : Math.cos(arc);
      o[0] = Math.sin(th) * (rx + crumple) * round;
      o[2] = center + front * (rz + crumple - dent) * round;
      o[1] = 0.06 + Math.min(v, 0.75) * 0.18 + 0.045 * Math.sin(arc) + 0.009 * front * brim;
    }
    M.surf(40, 24, surface, k, 4, 3, true, true);
    // 口の布を内側へ折り返し、髪との境界に細い縁を残す。
    M.surf(40, 5, function (u, v, o) {
      surface(u, 0, o);
      var inset = 0.002 * (1 - Math.cos(PI * v)) + 0.005 * v * v;
      o[0] -= Math.sin(u * PI * 2) * inset;
      o[2] -= Math.cos(u * PI * 2) * inset;
      o[1] -= 0.002 * Math.sin(PI * v);
    }, k, 4, 1, true, false);
    return M.build();
  };

  /* ---------- 臥す：枕と、枕もとの面の高さ（pivot の座標。枕の上 → 敷物 → 畳 → 板敷） ---------- */
  var PILLOW = { w: 0.34, h: 0.125, d: 0.15, z: -0.475 };
  function lieY(z) {
    /* 段の角に沿わせると折れて見えるので、髪の厚みのぶん、角の上をなだらかに渡す */
    var back = PILLOW.z - PILLOW.d / 2, floor = K.lerp(0.017, -0.046, smooth(-0.755, -0.93, z));
    return K.lerp(PILLOW.h, floor, smooth(back + 0.004, back - 0.13, z));
  }
  /* 臥す人の頭の髪：起きているときの形のままだと、肩で切れた別の髪に見える。耳から下を、いったん枕へ落とし、
   * 枕の上で頭頂の方へ流して、床に広げた長い髪につなぐ（形は人・細かさごとに 1 度だけ作る） */
  HFig.prototype._lieHair = function (P) {
    var self = this, k;
    if (this.hairStyle !== 'long') return;
    for (k in this.heads) (this.heads[k].coif || []).forEach(function (m) {
      var u = m.userData; if (!u.up) u.up = m.geometry;
      if (!u.upM) u.upM = m.material;
      if (P.lie && !u.lieM) { u.lieM = u.upM.clone(); u.lieM._gjShared = false; u.lieM.roughness = 0.88; }   /* 上を向いた面が灯でてからないように */
      m.geometry = P.lie ? (u.lie || (u.lie = self._lieGeo(m, P))) : u.up; m.material = P.lie ? u.lieM : u.upM;
    });
  };
  HFig.prototype._lieGeo = function (m, P) {
    var g = m.geometry.clone(), pos = g.attributes.position, one = new T.Vector3(1, 1, 1), X = new T.Vector3(1, 0, 0), M = new T.Matrix4(), i, s;
    M.compose(new T.Vector3(0, 0.15, 0), new T.Quaternion().setFromAxisAngle(X, P.lean || 0), one);
    M.multiply(new T.Matrix4().compose(this.headG.position, new T.Quaternion().setFromAxisAngle(X, P.hp || 0), one));
    M.multiply(new T.Matrix4().compose(this.headWrap.position, new T.Quaternion(), this.headWrap.scale));
    var inv = new T.Matrix4().copy(M).invert(), v = new T.Vector3(), STEP = 0.006;
    for (i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i); var x0 = v.x, y0 = v.y, z0 = v.z, side = smooth(-0.035, 0.0, z0), Y0 = 0.02 - 0.05 * side, d = Math.max(0, Y0 - y0);   /* 横の髪は耳を覆ってから落とす */
      if (d) v.y = Y0;
      v.applyMatrix4(M);
      var lift = 0.004 + 0.012 * (0.5 + 0.5 * Math.sin(x0 * 900 + z0 * 300)) * side, wide = 0.09 * this.headWrap.scale.x;
      v.y = Math.max(v.y, lieY(v.z) + lift);
      for (s = 0; s < d; s += STEP) {
        var ds = Math.min(STEP, d - s), up = K.lerp(lift, -0.014, smooth(PILLOW.z - 0.05, PILLOW.z - 0.19, v.z)), h = lieY(v.z) + up, gap = v.y - h, fall = smooth(0, 0.045, gap), turn = smooth(0, 0.03, s);
        /* はじめは首の方へ、すぐ真下へ。枕に近づくにつれ頭頂の方へ */
        v.z += ds * (0.5 * (1 - turn) * fall - (1 - fall)); v.y -= ds * fall * (0.4 + 0.6 * turn);
        v.y = Math.max(v.y, lieY(v.z) + up);   /* 毛先は長い髪の下へもぐらせ、切り口を見せない */
        if (side) v.x += (x0 < 0 ? -1 : 1) * Math.max(0, wide - Math.abs(v.x)) * side * 0.25;
      }
      v.applyMatrix4(inv); pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); g._gjShared = false;
    return g;
  };

  /* 臥す人の長い髪：頭の下（枕の上）から始め、枕の縁を越えて、敷物・畳・板敷の面をなぞる */
  HFig.prototype._lieTail = function (M, r, N, col) {
    var W = [0.2, 0.23, 0.25, 0.27, 0.29, 0.3, 0.31, 0.31, 0.29, 0.22];
    var C = new T.CatmullRomCurve3([[0, -0.475], [0, -0.51], [0.004, -0.56], [0.015, -0.64], [0.04, -0.74], [0.09, -0.86], [0.17, -0.99], [0.28, -1.11], [0.42, -1.21], [0.58, -1.28]]
      .map(function (q) { return new T.Vector3(q[0], 0, q[1]); }), false, 'centripetal');
    function lay(f, w, len, up, wig, nu, tone) {
      M.surf(nu, 64, function (u, v, o) {
        var t = v * len, k = t * (W.length - 1), i = Math.min(W.length - 2, Math.floor(k)), wd = K.lerp(W[i], W[i + 1], k - i), c = C.getPoint(t), g = C.getTangent(t), a = u - 0.5;
        var off = f * wd + a * w * wd + wig * Math.sin(t * 8 + f * 20);
        o[0] = c.x - g.z * off; o[2] = c.z + g.x * off; o[1] = lieY(o[2]) + up + 0.006 * (1 - 4 * a * a) * (1 - 0.6 * t);
      }, function (u, v) {   /* 房の背は明るく、合わせ目は暗く：つやを抑えても、髪の筋が見えるように */
        var a = 2 * u - 1; return cc.copy(col).multiplyScalar(tone * (1.12 - 0.62 * a * a) * (1 + 0.12 * Math.sin(v * 17 + f * 40)));
      }, 1, 1, false, false, function (u, v) { return (1 - smooth(0.8, 1, v)) * smooth(0, 0.04, v); });
    }
    var cc = new T.Color(), n = Math.round(N * 2.2), j;
    lay(0, 0.92, 0.9, 0.002, 0, 6, 0.45);
    for (j = 0; j < n; j++) lay((j + 0.5) / n - 0.5 + (r() - 0.5) * 0.02, (1.5 + r() * 1.1) / n, 0.86 + r() * 0.14, 0.004 + (j % 3) * 0.003 + r() * 0.002, (r() - 0.5) * 0.02, 4, 0.7 + r() * 1.1);
  };

  /* ---------- 長い髪：背から裾の上へ流し、床に広がる（姿勢ごとに作り直す） ---------- */
  HFig.prototype._longHair = function (P) {
    if (this.hairStyle !== 'long') return;
    var key = (P.st ? 's' : 'i') + (P.lie ? 'l' : '') + Math.round(P.lean * 10) + '|' + Math.round((P.hp || 0) * 10);
    if (key === this.hairKey) return; this.hairKey = key;
    if (this.longHair) { this.longHair.geometry.dispose(); this.pivot.remove(this.longHair); this.longHair = null; }
    var self = this, M = new Mesher(true), a = P.lean || 0, hp = P.hp || 0, wy = P.lie ? 0.15 : P.st ? this.wStand : this.wSit, Hn = this.headG.position.y, hs = this.headScale, ho = this.headO;
    var ca = Math.cos(a), sa = Math.sin(a), ch = Math.cos(hp), sh = Math.sin(hp);
    function fromHead(y, z) { var yy = ho.y + y * hs, zz = ho.z + z * hs, y2 = yy * ch - zz * sh, z2 = yy * sh + zz * ch; return fromUpper(Hn + y2, z2); }
    function fromUpper(y, z) { return [0, wy + y * ca - z * sa, y * sa + z * ca]; }
    var r = K.rng(this.seed * 31 | 0), N = this.tier === 'low' || this.far ? 6 : 10, white = lin('#ffffff'), j;
    var spine = [], drape, rows = 72;
    if (P.lie) {
      this._lieTail(M, r, N, white);
    } else {
      var sk = this._lower(!!P.st).userData.info, o = [0, 0, 0], k2;
      var skirtBack = [];
      for (k2 = 0; k2 <= 64; k2++) {
        var edge = sk.S(PI, k2 / 64, 0.025, o).slice();
        if (!skirtBack.length || edge[1] < skirtBack[skirtBack.length - 1][1]) skirtBack.push(edge);
      }
      // Catmull-Rom interpolation can cut through the robe between spine points.
      // Keep the complete ribbon behind the skirt, including its backing.
      drape = function (point) {
        var y = point[1];
        if (y > skirtBack[0][1] + 0.06) return;
        for (var i = 1; i < skirtBack.length; i++) {
          var upper = skirtBack[i - 1], lower = skirtBack[i];
          if (y < lower[1]) continue;
          var t = K.clamp((upper[1] - y) / (upper[1] - lower[1]), 0, 1);
          var z = K.lerp(upper[2], lower[2], t);
          var pull = 1 - smooth(skirtBack[0][1], skirtBack[0][1] + 0.06, y);
          var gap = z - point[2], blend = 0.035;
          // Round the transition into contact while retaining clearance.
          var transition = Math.max(0, blend - Math.abs(gap)) / blend;
          point[2] += (Math.min(0, gap) - blend * transition * transition * 0.25) * pull;
          return;
        }
      };
      spine.push(fromHead(-0.038, -0.085), fromHead(-0.1, -0.104), fromUpper(Hn - 0.1, -0.133), fromUpper(Hn * 0.5, -0.16));
      /* 腰から下は裾の面（背の側）をなぞる。裾の面は表の衣の S() と同じ式 */
      var last = spine[spine.length - 1], zs = [];
      for (k2 = 0; k2 <= 12; k2++) { var p = sk.S(PI, k2 / 12, 0.028, o).slice(); if (-p[2] > -last[2] + 0.02 && p[1] < last[1] - 0.02) zs.push(p); }
      var stepN = Math.max(1, Math.floor(zs.length / 6));
      zs.forEach(function (p, k3) { if (k3 % stepN === 0 || k3 === zs.length - 1) spine.push(p); });
      var tail = spine[spine.length - 1]; spine.push([0.02, 0.022, tail[2] - (P.st ? 0.12 : 0.28)]);
    }
    var hzL = isHeian(this.headLook.role);
    /* 新しい頭：肩で広がり、背の上の方でゆるく束ねて（元結）、そこから床へ広がる */
    var widths = hzL ? [0.095, 0.17, 0.2, 0.115, 0.125, 0.17, 0.22, 0.26, 0.29, 0.31, 0.3] : [0.14, 0.18, 0.22, 0.25, 0.28, 0.3, 0.32, 0.34, 0.34, 0.3];
    function widthAt(t) {
      var index = t * (widths.length - 1), i = Math.min(widths.length - 2, Math.floor(index));
      return K.lerp(widths[i], widths[i + 1], index - i);
    }
    /* 下地の一枚（房のすき間から下の衣が透けないように） */
    if (!P.lie) strip(M, spine.map(function (q) { return [q[0], q[1] - 0.002, q[2] + 0.002]; }), widths.map(function (w) { return w * 0.92; }), 0.004, [0, 1, -0.4], rows, white, function (u, v) { return 1 - smooth(0.8, 0.97, v); }, 4, drape);
    if (!P.lie) for (j = 0; j < N; j++) {
      var f = (j + 0.5) / N - 0.5, len = 0.93 + r() * 0.07, wig = (r() - 0.5) * 0.02, lay = (j % 2) * 0.004 + r() * 0.002;
      var pts = spine.map(function (q, k) { var t = k / (spine.length - 1), wd = widthAt(t); return [q[0] + f * wd + wig * Math.sin(t * 9 + j), q[1] + lay * (1 - t * 0.6), q[2] - lay]; });
      var cut = Math.max(2, Math.round(pts.length * len)); pts = pts.slice(0, cut);
      strip(M, pts, pts.map(function (q, k) { var t = k / (pts.length - 1); return (widthAt(t * (cut - 1) / (spine.length - 1)) / N) * 2.2; }), 0.004, [0, 1, -0.4], rows, white, function (u, v) { return 1 - smooth(0.86, 1, v); }, 3, drape);
    }
    /* 床に広げた髪は面が灯を向くので、つやを抑える（金色に光って見えないように） */
    this.longHair = this._mesh(this.pivot, M.build(), P.lie ? hairMat('#2e2830', 'lie') : this.hmat); this.longHair.renderOrder = 2;
    if (this.motoyui) { this.motoyui.geometry.dispose(); this.pivot.remove(this.motoyui); this.motoyui = null; }
    if (hzL && !P.lie && spine.length > 4) {   /* 元結（もとゆい）：束ねたところに白い紙の紐 */
      var tt = 0.3 * (spine.length - 1), k0 = Math.floor(tt), fr = tt - k0, q0 = spine[k0], q1 = spine[Math.min(spine.length - 1, k0 + 1)];
      var c0 = new T.Vector3(K.lerp(q0[0], q1[0], fr), K.lerp(q0[1], q1[1], fr), K.lerp(q0[2], q1[2], fr)), dir = new T.Vector3(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]).normalize();
      var bg = new T.CylinderGeometry(1, 1, 0.014, 18, 1, true); bg.scale(0.068, 1, 0.016);
      var bm = new T.Mesh(bg, new T.MeshStandardMaterial({ color: lin('#f3eee4'), roughness: 0.8, side: T.DoubleSide }));
      bm.position.copy(c0); bm.position.z -= 0.006; bm.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir); this.pivot.add(bm); this.motoyui = bm;
    }
  };


  /* ---------- 小道具（檜扇・笏・数珠・文机・衾・抱いた幼子） ---------- */
  function fanTex(fem) {
    return ctex(fem ? 'hiougi' : 'kawahori', 256, 128, function (g, w, h) {
      var r = K.rng(fem ? 3 : 4), i;
      var gr = g.createLinearGradient(0, 0, 0, h);
      if (fem) { gr.addColorStop(0, '#f1e3b4'); gr.addColorStop(1, '#d9b96a'); } else { gr.addColorStop(0, '#f3ecdc'); gr.addColorStop(1, '#e2d6bb'); }
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      if (fem) {   /* 金地に、すやり霞（白い角の丸い帯）・松の枝・桜の花（五弁）の絵 */
        for (i = 0; i < 260; i++) { g.fillStyle = 'rgba(255,236,170,' + (0.15 + r() * 0.25) + ')'; g.fillRect(r() * w, r() * h, 3 + r() * 6, 3 + r() * 6); }   /* 金箔の切箔 */
        g.fillStyle = 'rgba(255,255,250,.72)';
        [[20, 26, 120], [150, 40, 96], [60, 92, 130]].forEach(function (b) { var x0 = b[0], y0 = b[1], L = b[2]; g.beginPath(); g.moveTo(x0 + 8, y0); g.lineTo(x0 + L - 8, y0); g.quadraticCurveTo(x0 + L, y0, x0 + L, y0 + 8); g.quadraticCurveTo(x0 + L, y0 + 16, x0 + L - 8, y0 + 16); g.lineTo(x0 + 8, y0 + 16); g.quadraticCurveTo(x0, y0 + 16, x0, y0 + 8); g.quadraticCurveTo(x0, y0, x0 + 8, y0); g.fill(); });
        g.strokeStyle = '#5b4632'; g.lineWidth = 3; g.beginPath(); g.moveTo(40, 120); g.bezierCurveTo(80, 96, 120, 108, 170, 78); g.stroke();   /* 松の枝 */
        g.fillStyle = '#3f6e4e'; for (i = 0; i < 9; i++) { var px = 60 + i * 13, py = 104 - i * 3 + (r() - 0.5) * 8; g.beginPath(); g.ellipse(px, py, 12, 5, -0.2, 0, PI * 2); g.fill(); }
        for (i = 0; i < 9; i++) {   /* 桜：五弁の花 */
          var fx = 30 + r() * 200, fy = 50 + r() * 60, fr = 4 + r() * 2;
          g.fillStyle = '#f2b8c6'; for (var pq = 0; pq < 5; pq++) { var an = pq / 5 * PI * 2; g.beginPath(); g.arc(fx + Math.cos(an) * fr, fy + Math.sin(an) * fr, fr * 0.75, 0, PI * 2); g.fill(); }
          g.fillStyle = '#d9606e'; g.beginPath(); g.arc(fx, fy, fr * 0.35, 0, PI * 2); g.fill();
        }
      } else { g.strokeStyle = '#6b7f9a'; g.lineWidth = 2; g.beginPath(); g.moveTo(10, 90); g.bezierCurveTo(80, 40, 160, 110, 246, 50); g.stroke(); }
      g.fillStyle = 'rgba(80,60,30,.35)'; for (i = 0; i < w; i += 9) g.fillRect(i, 0, 1, h);   /* 檜の板の継ぎ目 */
    }, false);
  }
  function fanGeo(fem) {
    var M = new Mesher(), n = fem ? 26 : 16, W = 1.7;
    M.surf(n * 2, 3, function (u, v, o) {
      var a = -W / 2 + u * W, rr = 0.035 + v * 0.19, z = (Math.round(u * n * 2) % 2 ? 0.003 : -0.003) * v;
      o[0] = Math.sin(a) * rr; o[1] = Math.cos(a) * rr; o[2] = z;
    }, lin('#ffffff'), 1, 1);
    return M.build();
  }
  /* 抱かれた幼子（おくるみにくるんだ嬰児）。体の軸は X（頭は +X の端）。顔は上（+Y）から外（+Z＝抱く人の胸の外）へ向け、
     正面から寝顔が見えるようにする。おくるみの頭巾が後ろ頭と両脇を包み、頭がおくるみの中にあることが一目で分かる形に */
  function infantGroup(mat) {
    var grp = new T.Group(), M = new Mesher(), white = lin('#f8f5ef'), wrap = lin('#efe6d4'), edge = lin('#d9c9a6'), lining = lin('#f3d9d6');
    var fa = 0.95, ca = Math.cos(fa), sa = Math.sin(fa), x0 = -0.19, xn = 0.085, hx = 0.118;
    /* 顔の向き f と、それに直交する横 e（体の軸 X のまわり） */
    function P(x, r, psi, o) { var cy = Math.cos(psi), sz = Math.sin(psi); o[0] = x; o[1] = r * (cy * ca - sz * sa); o[2] = r * (cy * sa + sz * ca); return o; }
    /* おくるみの胴：足の側は丸く閉じ、胸の上で頭巾へつながる */
    M.surf(28, 16, function (u, v, o) {
      var psi = u * PI * 2, x = K.lerp(x0, xn, v), t = (x - x0) / (xn - x0), prof = Math.sqrt(Math.max(0, Math.sin(Math.min(1, t * 1.25) * PI * 0.5)));
      var fold = 0.0035 * Math.sin(psi * 4 + v * 6) * (1 - t * 0.5) * prof;
      P(x, (0.064 * prof + fold) * (1 + 0.08 * Math.cos(psi)), psi, o);
    }, function (u, v) { var a = Math.abs(((u * 2 + 0.25) % 1) - 0.5); return a < 0.012 ? edge : wrap; }, 3, 2, true);
    /* 前の合わせ目：斜めにかかる布の縁（重ねの厚み） */
    M.surf(16, 2, function (u, v, o) {
      var x = K.lerp(x0 + 0.04, xn - 0.005, u), psi = -0.6 + 1.5 * u + 0.12 * v, t = (x - x0) / (xn - x0), prof = Math.sqrt(Math.max(0, Math.sin(Math.min(1, t * 1.25) * PI * 0.5)));
      P(x, 0.064 * prof + 0.004 + 0.003 * v, psi, o);
    }, edge, 2, 1);
    /* 頭巾：後ろ頭と両脇を包み、顔のまわりだけ開ける（裏地はうす紅） */
    [[0.0, white], [-0.004, lining]].forEach(function (L, li) {
      M.surf(22, 10, function (u, v, o) {
        var psi = PI * (0.34 + 1.32 * u), x = K.lerp(xn - 0.02, hx + 0.082, v), d = (x - hx) / 0.082;
        var r = (0.066 + L[0]) * Math.sqrt(Math.max(0, 1 - Math.max(0, d) * Math.max(0, d))) + (d < 0 ? 0.002 : 0);
        P(x, r, psi, o);
      }, L[1], 3, 2, false, !!li);
    });
    /* 顔を縁どる頭巾の折り返し（開いた縁に沿う細い筒） */
    M.surf(30, 4, function (u, v, o) {
      var k = u < 0.5 ? u * 2 : (1 - u) * 2, x = K.lerp(xn - 0.02, hx + 0.08, k), d = Math.max(0, (x - hx) / 0.082), ph = v * PI * 2, rr = 0.0042;
      var r = 0.066 * Math.sqrt(Math.max(0, 1 - d * d)) + rr * Math.cos(ph);
      P(x + rr * Math.sin(ph), r, u < 0.5 ? PI * 0.34 : PI * 1.66, o);
    }, white, 2, 1, false);
    /* 首から後頭部へ続く、厚く折った産着の受け */
    M.surf(24, 12, function (u, v, o) {
      var a = u * PI * 2, r = Math.sin(v * PI);
      o[0] = 0.093 - 0.081 * Math.cos(v * PI);
      o[1] = -0.043 + 0.041 * r * Math.cos(a);
      o[2] = 0.062 * r * Math.sin(a);
    }, white, 2, 1, true);
    var bundle = new T.Mesh(M.build(), mat); grp.add(bundle);
    var look = isHeian('girl') ? { role: 'girl', tone: '#' + root.GJ3_HD_ASSETS.heads.girl.skin, extra: 1.15, hair: 'none', hairCol: '#3a2c26' } : { role: 'female', tone: SKIN.child, child: 1.4, cheek: 0.3, lip: '#c05a5a', hair: 'none' };
    look.person = 'infant';
    var bh = buildHead(look, 'low');
    /* 頭の +Y（頭頂）→ 体の +X、顔（+Z）→ f、頭の +X → Y×f */
    var f = new T.Vector3(0, ca, sa), yA = new T.Vector3(1, 0, 0), xA = new T.Vector3().crossVectors(yA, f);
    bh.g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(xA, yA, f));
    bh.g.scale.setScalar(0.53); bh.g.position.set(hx, 0, 0).addScaledVector(f, -0.006); grp.add(bh.g);
    /* 眠っている：まぶたを閉じる */
    if (bh.blink) bh.blink.value = 1;
    bh.lids.forEach(function (l) { l.rotation.x = 0.62; });
    grp.userData.head = bh.g;
    return grp;
  }
  HFig.prototype._prop = function (name) {
    if (this.props[name]) return this.props[name];
    var self = this, grp = new T.Group(), parent = this.pivot, c = this.cols, M, m;
    if (name === 'fan') {
      /* 檜扇・蝙蝠扇：要（かなめ）を右手に。扇の面は上体の座標で立てる（setPose が向きを合わせる） */
      parent = this.foreR;
      m = new T.Mesh(fanGeo(this.fem), new T.MeshStandardMaterial({ map: fanTex(this.fem), roughness: 0.5, metalness: this.fem ? 0.15 : 0, side: T.DoubleSide }));
      m.material.map.encoding = T.sRGBEncoding; grp.add(m);
      if (this.kind === 'ama') m.scale.setScalar(0.76);
      if (this.fem && this.kind !== 'ama') {   /* 飾り糸（色糸を長く垂らす） */
        var cm = new Mesher();
        ['#b5432e', '#e9c46a', '#7f9bd0', '#5f8f78', '#f3eadb', '#9a7fc0'].forEach(function (hx, i) {
          strip(cm, [[-0.004 + i * 0.002, 0.03, 0.006], [-0.03 + i * 0.004, -0.06, 0.02], [-0.04 + i * 0.006, -0.2, 0.02]], [0.006, 0.006, 0.006], 0.001, [0, 0, 1], 8, lin(hx));
        });
        grp.add(new T.Mesh(cm.build(), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: T.DoubleSide })));
      }
      grp.userData.hold = this.kind === 'ama'
        ? { side: -1, at: [0.052, -0.012, 0.005], rot: [-0.12, -0.43, 0.52] }
        : { side: -1, at: [0.081, -0.022, -0.021], rot: [-0.12, 0, 0], yawHead: 0.8 };
    } else if (name === 'shaku') {
      /* 笏：右手で胸の前に立てて持つ */
      parent = this.foreR;
      m = new T.Mesh(new T.BoxGeometry(0.05, 0.3, 0.008), new T.MeshStandardMaterial({ color: lin('#e3d3ad'), roughness: 0.6 })); m.position.set(0, 0.09, 0); grp.add(m);
      grp.userData.hold = { side: -1, at: [0.088, 0.012, -0.022], rot: [-0.18, 0, 0] };
    } else if (name === 'juzu') {
      /* 数珠：合わせた手から下へ垂らす */
      parent = this.foreR; M = new Mesher();
      for (var i = 0; i < 36; i++) { var a = i / 36 * PI * 2, sg = new T.SphereGeometry(0.008, 6, 4); sg.translate(Math.sin(a) * 0.05, -0.085 + Math.cos(a) * 0.085, 0); addGeo(M, sg, lin(i % 9 ? '#4a2f22' : '#c9a44a')); sg.dispose(); }
      grp.add(new T.Mesh(M.build(), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 })));
      grp.userData.hold = { side: -1, at: [0.016, 0.07, 0.019], rot: [-0.15, 0, 0] };
    } else if (name === 'desk') {
      var lq = new T.MeshStandardMaterial({ color: lin('#1d1512'), roughness: 0.32 });
      var top = new T.Mesh(new T.BoxGeometry(0.62, 0.025, 0.3), lq); top.position.set(0, 0.24, 0.55); grp.add(top);
      [-1, 1].forEach(function (s) { var lg = new T.Mesh(new T.BoxGeometry(0.03, 0.23, 0.24), lq); lg.position.set(s * 0.27, 0.115, 0.55); grp.add(lg); });
      var pap = new T.Mesh(new T.BoxGeometry(0.34, 0.004, 0.22), new T.MeshStandardMaterial({ color: lin('#f4eede'), roughness: 0.9 })); pap.position.set(0.04, 0.255, 0.56); pap.rotation.y = 0.1; grp.add(pap);
      var ink = new T.Mesh(new T.BoxGeometry(0.07, 0.02, 0.1), new T.MeshStandardMaterial({ color: lin('#26201c'), roughness: 0.4 })); ink.position.set(-0.23, 0.26, 0.52); grp.add(ink);
      /* 筆：右手に（穂先を紙へ） */
      var br = new T.Group(), bm = new T.Mesh(new T.CylinderGeometry(0.004, 0.003, 0.18, 6), new T.MeshStandardMaterial({ color: lin('#3b2a1c') })); bm.position.y = 0.02; br.add(bm);
      var tip = new T.Mesh(new T.ConeGeometry(0.0045, 0.025, 6), new T.MeshStandardMaterial({ color: lin('#15110f') })); tip.rotation.x = PI; tip.position.y = -0.082; br.add(tip);
      this.foreR.add(br); br.userData.hold = { side: -1, at: [0.036, 0.032, 0.088], rot: [-0.47, 0, 0.15] }; grp.userData.extra = br;
    } else if (name === 'fusuma') {
      M = new Mesher();
      c.slice(0, 3).forEach(function (hx, i) {
        var col = lin(hx);
        // 衾は肩で折り返し、体の左右と足元で床へ落とす。三枚の縁は少しずつずらす。
        M.surf(36, 30, function (u, v, o) {
          var x = u * 2 - 1, a = Math.abs(x), edge = smooth(.33, .99, a);
          var z = -.315 + 1.55 * v + .035 * a * a - .012 * i * (1 - 2 * v);
          var fold = .016 * Math.sin(21 * x + 3 * v) + .008 * Math.sin(35 * x - 7 * v);
          var height = .405 - .18 * smooth(.15, .78, v) - .038 * i;
          var turn = 1 - smooth(.035, .09, v);
          o[0] = x * (.47 + .045 * i + .032 * Math.sin(v * 4) + .01 * Math.cos(13 * v));
          o[1] = .025 - .007 * i + (height + fold + .025 * turn - .06 * (1 - smooth(0, .04, v))) *
            (1 - edge) * (1 - smooth(.79, 1, v));
          o[2] = z + .018 * Math.cos(x * 9) * turn;
        }, function (u, v) { return v < .06 && i === 0 ? lin(c[2]) : col; }, 4, 6, false, false);
      });
      grp.add(new T.Mesh(M.build(), this.mat));
      var pil = new T.Mesh(new T.BoxGeometry(PILLOW.w, PILLOW.h, PILLOW.d), new T.MeshStandardMaterial({ color: lin('#3a2a44'), roughness: 0.5 })); pil.position.set(0, PILLOW.h / 2, PILLOW.z); pil.name = 'makura'; grp.add(pil);
    } else if (name === 'chigo') {
      /* 抱いた幼子：胸の高さで、左の肘の内に頭、右手で下から支える */
      parent = this.upper;
      var inf = infantGroup(this.mat); grp.add(inf);
      var s0 = 1 / (this.kd.sc || 1);   /* 抱く人の背丈によらず、嬰児の大きさはそろえる */
      inf.scale.setScalar(s0 * (this.fem ? 1 : 1.02));
      grp.position.set(0, 0.265, 0.224); grp.rotation.set(0, 0.13, 0.23);
      grp.userData.infant = inf;
    }
    parent.add(grp);
    grp.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    return (this.props[name] = grp);
  };
  /* 抱いた幼子の頭の中心（ワールド）。抱いていなければ null */
  HFig.prototype.heldHead = function (v) {
    var p = this.props.chigo; if (!p || !p.visible) return null;
    var h = p.userData.infant.userData.head; h.updateMatrixWorld(true);
    return v.set(0, 0, 0).applyMatrix4(h.matrixWorld);
  };

  /* ---------- 姿勢（高精細版）：体の構えは S3F.POSE_TABLE。腕は手首の行き先から IK で ----------
   * 行き先 [x, y, z, 座標]：'w'＝pivot（y は腰の高さから）/ 'f'＝pivot（床から）/ 'u'＝上体 / 'h'＝頭の中心から（うつむき・振りこみ）。
   *   'sit' と書けば座った時の手（膝の上）。pole＝肘の向かう側（上体の座標。x は外向きを正）。reach＝袖口から手首を出す長さ。
   *   hand＝見せる手の形 [左, 右]（女・子は持ち物のない手を袖の内に隠す）。tw＝手首のひねり [左, 右] */
  var HP = {
    sit:    { L: [0.075, 0.035, 0.27, 'w'], R: [-0.07, 0.02, 0.245, 'w'], man: { L: [0.14, -0.005, 0.27, 'w'], R: [-0.14, -0.005, 0.27, 'w'], hand: ['lap', 'lap'] } },
    stand:  { L: [0.075, -0.03, 0.2, 'w'], R: [-0.07, -0.045, 0.185, 'w'], man: { L: [0.17, -0.05, 0.09, 'w'], R: [-0.17, -0.05, 0.09, 'w'], hand: ['relax', 'relax'] } },
    bow:    { L: [0.13, 0.05, 0.52, 'f'], R: [-0.13, 0.05, 0.5, 'f'], pole: [0.9, 0.1, -0.2], man: { hand: ['rest', 'rest'] } },
    fan:    { L: 'sit', R: [-0.03, 0.27, 0.2, 'u'], poleR: [0.8, -0.6, 0.1], hand: [null, 'fan'], man: { hand: ['lap', 'fan'] } },
    weep:   { L: 'sit', R: [0.035, -0.022, 0.125, 'h'], poleR: [0.9, -0.5, 0.1] },
    lie:    { L: [0.2, 0.03, 0.03, 'u'], R: [-0.2, 0.03, 0.03, 'u'], pole: [1, 0, -0.4] },
    peek:   { L: [0.09, 0.19, 0.2, 'u'], R: [-0.08, 0.27, 0.34, 'u'], poleR: [0.7, -0.7, -0.1], man: { hand: [null, 'reach'] } },
    run:    { L: [0.2, 0.04, -0.02, 'u'], R: [-0.2, 0.04, -0.02, 'u'], pole: [0.6, -0.4, -0.7] },
    write:  { L: [0.15, 0.29, 0.43, 'f'], R: [-0.03, 0.31, 0.47, 'f'], hand: ['rest', 'brush'] },
    pray:   { L: [0.014, 0.27, 0.2, 'u'], R: [-0.014, 0.27, 0.2, 'u'], reach: 0.05, pole: [0.7, -0.7, -0.1], hand: ['reach', 'reach'] },
    turn:   { L: 'sit', R: 'sit', man: { hand: ['lap', 'lap'] } },
    /* 左の手は袖の中。前腕で首を受け、右手を産着に添える。 */
    hold:   { L: [0.026, 0.164, 0.141, 'u'], R: [-0.122, 0.19, 0.274, 'u'], poleL: [0.7, -0.55, 0.25], poleR: [0.8, -0.6, 0.0], hand: [null, 'hold'] },
    stroke: { L: 'sit', R: [-0.36, 0.42, 0.3, 'f'], poleR: [0.6, -0.7, -0.2], hand: [null, 'lap'] }
  };
  var HKEYS = ['lean', 'yaw', 'hp', 'hy', 'lf', 'ls', 'rf', 'rs', 'lfx', 'lfz', 'rfx', 'rfz', 'wy'];
  var HANDPOSE = { fan: ['relax', 'fan'], write: ['rest', 'brush'], pray: ['reach', 'reach'], hold: [null, 'hold'] };
  /* 姿勢の名前 → 体の構え（P）と左右の腕（A）。opt.touch＝撫でる相手の頭（pivot の座標） */
  HFig.prototype._armsFor = function (name, P, opt) {
    var self = this, hp = HP[name] || HP.sit, man = !this.fem && !this.child ? hp.man || {} : {}, wy = P.lie ? 0.15 : P.st ? this.wStand : this.wSit;
    var Rup = new T.Quaternion().setFromEuler(new T.Euler(P.lean || 0, P.yaw || 0, 0)), Rinv = Rup.clone().invert(), out = {};
    var tgt = { L: man.L || hp.L, R: man.R || hp.R };
    if (opt && opt.touch && name === 'stroke') {
      /* 撫でる相手の側の手を、相手の頭の上（少し手前）へ。もう一方は膝に */
      var t = opt.touch, sd = t.x > 0 ? 'L' : 'R', back = new T.Vector3(t.x, 0, t.z).normalize();
      tgt[sd] = [t.x - back.x * 0.11, t.y + 0.035, t.z - back.z * 0.11, 'f']; tgt[sd === 'L' ? 'R' : 'L'] = 'sit';
      out.strokeSide = sd === 'L' ? 1 : -1;
    } else if (name === 'stroke') out.strokeSide = -1;
    if (this.kind === 'ama' && name === 'fan') tgt.R = [-0.13, 0.18, 0.213, 'u'];
    if (this.kd.shaku && (name === 'sit' || name === 'stand')) tgt.R = [-0.004, 0.1, 0.2, 'u'];
    ['L', 'R'].forEach(function (k) {
      var side = k === 'L' ? 1 : -1, T0 = tgt[k];
      if (T0 === 'sit') T0 = !self.fem && !self.child ? HP.sit.man[k] : HP.sit[k];
      var v = new T.Vector3(T0[0], T0[1], T0[2]), fr = T0[3];
      if (fr === 'w' || fr === 'f') { if (fr === 'f') v.y -= wy; v.applyQuaternion(Rinv); }   /* pivot → 上体：腰の高さを引いて上体の傾きを戻す */
      else if (fr === 'h') v.copy(self._headCenterU(P, [T0[0], T0[1], T0[2]]));
      var pl = hp['pole' + k] || hp.pole || [0.55, -0.6, -0.5], pole = new T.Vector3(pl[0] * side, pl[1], pl[2]).normalize();
      var S = self[side > 0 ? 'armL' : 'armR'].position, r = solveArm(S, v, self.armLen.a, self.armLen.b, pole);
      r.reach = name === 'hold' && side < 0 ? (self.fem ? 0.017 : -0.011) : hp.reach || 0;
      if (self.kind === 'ama' && name === 'fan' && side < 0) r.reach = 0.045;
      out[k] = r;
    });
    var hands = man.hand || hp.hand || null;
    if (name === 'stroke') hands = out.strokeSide > 0 ? ['lap', null] : [null, 'lap'];
    if (this.child && hands && !HANDPOSE[name]) hands = null;
    out.hand = hands;
    return out;
  };
  /* 手に持つ物を、目標の姿勢で上体の座標の向き（ud.rot）になるよう前腕の座標へ置く */
  HFig.prototype._seat = function (obj, A, P) {
    var ud = obj.userData.hold; if (!ud) return;
    var side = ud.side, a = A[side > 0 ? 'L' : 'R'], al = this.armLen;
    var B = bendTable(al.a, 0.07, al.a + al.b + 0.1, a.fx, a.fz), wp = new T.Vector3(), wq = new T.Quaternion();
    bendAt(B, al.a + al.b, wp, wq);
    var Mua = new T.Matrix4().compose(this[side > 0 ? 'armL' : 'armR'].position, new T.Quaternion().setFromEuler(new T.Euler(-a.lf, 0, a.z)), new T.Vector3(1, 1, 1));
    var Mfu = new T.Matrix4().multiplyMatrices(Mua, new T.Matrix4().compose(wp, wq, new T.Vector3(1, 1, 1)));
    /* 置きたい所：手首から（上体の座標で）ud.at だけずらし、向きは ud.rot（頭の振りに合わせることも） */
    var w = new T.Vector3().setFromMatrixPosition(Mfu), q = new T.Quaternion().setFromEuler(new T.Euler(ud.rot[0], ud.rot[1] + (ud.yawHead ? (P.hy || 0) * ud.yawHead : 0), ud.rot[2]));
    var want = new T.Matrix4().compose(w.add(new T.Vector3(ud.at[0], ud.at[1], ud.at[2])), q, new T.Vector3(1, 1, 1));
    var loc = new T.Matrix4().copy(Mfu).invert().multiply(want), sc = new T.Vector3();
    loc.decompose(obj.position, obj.quaternion, sc);
  };
  HFig.prototype.setPose = function (name, instant, opt) {
    var TAB = F.POSE_TABLE, P = TAB[name] || TAB.sit, k, self = this;
    this.pose = TAB[name] ? name : 'sit'; name = this.pose;
    // 御簾内の藤壺は扇を持つ上体ごと若宮側へ向け、目元を見せる。
    if (this.id === 'fujitsubo' && name === 'fan') {
      P = Object.assign({}, P, { yaw: -0.29, hp: 0.05 });
    }
    // 平常時は肩の上に耳を置く。手の位置も同じ姿勢で解く。
    if (this.id === 'genji' && (name === 'sit' || name === 'stand')) {
      P = Object.assign({}, P, { lean: name === 'sit' ? 0.025 : 0.015, hp: 0.025 });
    }
    if (name === 'stroke') {   /* 撫でる：相手の方へ上体と顔を向ける */
      var P2 = {}; for (k in P) P2[k] = P[k]; P = P2;
      if (opt && opt.touch) { var ang = Math.atan2(opt.touch.x, opt.touch.z); P.yaw = K.clamp(ang * 0.3, -0.45, 0.45); P.hy = K.clamp(ang * 0.45 - P.yaw, -0.7, 0.7); }
    }
    this.P = P; this.touch = opt && opt.touch ? opt.touch.clone() : null;
    var wy = P.lie ? 0.15 : (P.st ? this.wStand : this.wSit);
    var A = this.arms = this._armsFor(name, P, opt);
    var tv = { lf: A.L.lf, ls: A.L.z, rf: A.R.lf, rs: -A.R.z, lfx: A.L.fx, lfz: A.L.fz, rfx: A.R.fx, rfz: A.R.fz };
    HKEYS.forEach(function (key) { self.tgt[key] = key === 'wy' ? wy : key in tv ? tv[key] : (P[key] || 0); if (instant || self.cur[key] == null) self.cur[key] = self.tgt[key]; });
    var st = this._lower(!!P.st);
    for (k in this.lowers) this.lowers[k].visible = !P.lie && this.lowers[k] === st;
    /* 袖：姿勢で肘の向き・袂の垂れ・押し出しが変わるので作り直す（同じ形なら使い回す） */
    var skey = name + '|' + [tv.lf, tv.ls, tv.rf, tv.rs, tv.lfx, tv.lfz, tv.rfx, tv.rfz].map(function (x) { return Math.round(x * 50); }).join(',');
    if (skey !== this.sleeveKey) {
      this.sleeveKey = skey;
      [this.sleeveL, this.sleeveR].forEach(function (m) { if (m) { m.geometry.dispose(); m.parent.remove(m); } });
      this.sleeveL = this._mesh(this.armL, this._sleeve(1, P, A.L)); this.sleeveR = this._mesh(this.armR, this._sleeve(-1, P, A.R));
      this.bent = {};
    }
    this._longHair(P); this._hangHair(P); this._lieHair(P);
    for (k in this.props) { this.props[k].visible = false; if (this.props[k].userData.extra) this.props[k].userData.extra.visible = false; }
    if (P.prop) { var pr = this._prop(P.prop); pr.visible = true; this._seat(pr, A, P); if (pr.userData.extra) { pr.userData.extra.visible = true; this._seat(pr.userData.extra, A, P); } }
    if (this.kd.shaku && (name === 'stand' || name === 'sit')) { var sh = this._prop('shaku'); sh.visible = true; this._seat(sh, A, P); }
    /* 手：女・子は袖の内に隠す。持つもののある姿勢と、男は見せる */
    var hp = A.hand || HANDPOSE[name] || null;
    if (this.kd.shaku && (name === 'stand' || name === 'sit')) hp = [hp ? hp[0] : null, 'grasp'];
    if (this.hand) for (k in this.hand) this.hand[k].visible = false;
    if (hp && root.GJ3_HD_ASSETS.hands) {
      var hl = hp[0] && this._hand(1, hp[0]), hr = hp[1] && this._hand(-1, hp[1]);
      /* 手首を前腕の曲がりから独立させ、床・机・持ち物に対して掌を向ける。 */
      [hl, hr].forEach(function (g, i) {
        if (!g) return;
        g.visible = true;
        var side = i ? -1 : 1, rot, flat = PI / 2 - (P.lean || 0);
        if (name === 'hold' && side < 0) rot = [-1.31, -0.75, -1.46];
        else if (name === 'pray') rot = [0.24, side * PI / 2, 0];
        else if (hp[i] === 'fan' || hp[i] === 'grasp') rot = [0, 0, -PI / 2];
        else if (hp[i] === 'brush') rot = [flat, -PI / 2, 0];
        else if (hp[i] === 'rest' || hp[i] === 'lap') {
          var tilt = name === 'bow' ? 0.12 : name === 'write' ? 0.1 : 0.26;
          rot = [flat + tilt, PI, side * (name === 'stroke' ? 0.65 : -0.24)];
        }
        if (!rot) {
          if (hp[i] === 'reach') { g.quaternion.identity(); g.position.set(0, 0, 0.005); }
          return;
        }
        g.userData.hold = { side: side, at: name === 'hold' ? [0, 0.018, 0.003] : [0, 0, 0], rot: rot };
        self._seat(g, A, P);
        g.quaternion.multiply(g.children[0].quaternion.clone().invert());
      });
    }
    /* 臥す：腕は衾の下（見せない） */
    this.armL.visible = this.armR.visible = !P.lie;
    this.height = (wy + this.dim.H + 0.25) * this.scale;
    if (instant) this._bendNow();
  };
  /* 頭について動く髪の房：上体と頭を深く傾ける姿勢（礼・泣く）では、耳より下を重力の向きへ垂らす（こぼれかかる髪） */
  HFig.prototype._hangHair = function (P) {
    var m = this.hairDeco; if (!m || !(this.fem || this.child)) return;
    var g = m.geometry, pos = g.attributes.position, p0 = g.userData.p0 || (g.userData.p0 = new Float32Array(pos.array));
    var pitch = (P.lean || 0) + (P.hp || 0), a = Math.abs(pitch) > 0.3 ? -pitch * 0.85 : 0, i;
    if (g.userData.hang === a) return; g.userData.hang = a;
    var py = 0.01, pz = -0.05, arr = pos.array;
    for (i = 0; i < pos.count; i++) {
      var y = p0[i * 3 + 1], z = p0[i * 3 + 2], w = smooth(0.02, -0.16, y), an = a * w, ca = Math.cos(an), sa = Math.sin(an), dy = y - py, dz = z - pz;
      arr[i * 3] = p0[i * 3]; arr[i * 3 + 1] = py + dy * ca - dz * sa; arr[i * 3 + 2] = pz + dy * sa + dz * ca;
    }
    pos.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
  };
  /* いまの肘の角度で、袖を巻き直し、手首を置く */
  HFig.prototype._bendNow = function () {
    var c = this.cur, b = this.bent || (this.bent = {});
    if (this.sleeveL && (b.lx !== c.lfx || b.lz !== c.lfz)) { bendSleeve(this.sleeveL.geometry, c.lfx, c.lfz); this._placeFore(1, c.lfx, c.lfz); b.lx = c.lfx; b.lz = c.lfz; }
    if (this.sleeveR && (b.rx !== c.rfx || b.rz !== c.rfz)) { bendSleeve(this.sleeveR.geometry, c.rfx, c.rfz); this._placeFore(-1, c.rfx, c.rfz); b.rx = c.rfx; b.rz = c.rfz; }
  };
  function rimOnly(sh) {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 5.0);');
  }
  HFig.prototype.speak = function (on) { this.spkT = on ? 1 : 0; };
  HFig.prototype.update = function (dt, t) {
    var c = this.cur, g = this.tgt, k = 1 - Math.exp(-dt * 6), i, key, P = this.P, ph = this.ph, PK = HKEYS;
    for (i = 0; i < PK.length; i++) { key = PK[i]; var d0 = g[key] - c[key]; c[key] = Math.abs(d0) < 2e-3 ? g[key] : c[key] + d0 * k; }
    this._bendNow();
    this.spk += (this.spkT - this.spk) * (1 - Math.exp(-dt * 5));
    var br = Math.sin(t * 1.5 + ph), sw = Math.sin(t * 1.05 + ph * 1.7) * 0.012, bob = 0, lean = c.lean, rz = 0, hp = c.hp - this.spk * 0.05, swL = -sw, swR = sw;
    if (P.anim === 'run') { bob = Math.abs(Math.sin(t * 9 + ph)) * 0.05; lean += Math.sin(t * 9 + ph) * 0.04; sw = Math.sin(t * 9 + ph) * 0.3; swL = -sw; swR = sw; }
    if (P.anim === 'weep') { rz = Math.sin(t * 13) * 0.008 * (0.5 + 0.5 * Math.sin(t * 0.9)); hp += Math.sin(t * 1.3) * 0.03; }
    if (this.pose === 'stroke' && this.arms) { var st2 = Math.sin(t * 1.4 + ph) * 0.07; if (this.arms.strokeSide > 0) swL += st2; else swR += st2; }
    this.pivot.position.y = bob;
    this.upper.position.y = c.wy; this.upper.rotation.set(lean + br * 0.006, c.yaw, rz);
    this.headG.rotation.set(hp + br * 0.006, c.hy + Math.sin(t * 0.4 + ph) * 0.03 * (1 - this.spk) + this.spk * Math.sin(t * 1.7) * 0.04, Math.sin(t * 0.31 + ph) * 0.015);
    this.armL.rotation.set(-c.lf + swL, 0, c.ls + br * 0.008);
    this.armR.rotation.set(-c.rf + swR, 0, -c.rs - br * 0.008);
    /* まばたき */
    this.blinkT -= dt; if (this.blinkT < 0) { this.blink = 1; this.blinkT = 2.5 + ((t * 7.3 + ph) % 3); }
    this.blink = Math.max(0, this.blink - dt * 7);
    var open = this.fem ? -0.04 : -0.48, shut = 0.62, b = this.blink > 0 ? Math.sin(this.blink * PI) : 0;
    var low = P.anim === 'weep' || this.pose === 'bow' ? 0.25 : 0;
    var h = this.head; if (h) {
      if (h.sway) {
        // 走りから立ち止まると、肩の毛先だけが少し遅れて揺れ戻る。
        var run = P.anim === 'run', wave = Math.sin(t * (run ? 9 : 2.6) + ph - .7);
        var flare = run ? .88 : this.pose === 'stand' ? .56 : .13;
        var swing = (run ? .9 : this.pose === 'stand' ? .49 : .11) * wave - .7 * c.hy;
        var follow = 1 - Math.exp(-dt * 7);
        for (i = 0; i < h.sway.length; i++) {
          var tip = h.sway[i];
          tip[0] += (flare + .09 * wave - tip[0]) * follow;
          tip[1] += (swing - tip[1]) * follow;
        }
      }
      if (h.open != null) { open = h.open; low = low ? 0.45 : 0; }
      for (i = 0; i < h.lids.length; i++) h.lids[i].rotation.x = open + low + (shut - open - low) * b;
      /* 口：話し手だけ、音節ほどの速さで小さく開け閉め */
      var jw = this.spk > 0.05 ? this.spk * Math.max(0, Math.sin(t * 13 + Math.sin(t * 3.1) * 2)) * (0.6 + 0.4 * Math.sin(t * 2.3)) : 0;
      h.jaw.value = jw;
      if (h.blink) h.blink.value = low ? 0.7 + 0.3*b : b;
      var inf = h.skin.morphTargetInfluences;
      if (inf) { var neu = P.anim === 'weep' || this.pose === 'lie' || this.pose === 'bow' || this.pose === 'pray' || this.pose === 'write' ? 1 : 0; inf[0] += (neu - inf[0]) * (1 - Math.exp(-dt * 4)); }
    }
    var e = this.spk * 0.25; this.mat.emissive.setRGB(e, e * 0.9, e * 0.62);
  };
  HFig.prototype.headWorld = function (v) { v.set(0, this.headO.y, this.headO.z); return this.headG.localToWorld(v); };
  HFig.prototype.dispose = function () {
    this.root.traverse(function (o) {
      if (o.geometry && !o.geometry._gjShared) o.geometry.dispose();
      if (o.userData.lie) { o.userData.lie.dispose(); o.userData.lieM.dispose(); }
      var m = o.material; if (m && !m._gjShared && m.dispose) { if (Array.isArray(m)) m.forEach(function (x) { if (!x._gjShared) x.dispose(); }); else m.dispose(); }
    });
    if (this.root.parent) this.root.parent.remove(this.root);
  };

  /* ---------- 手（koumon-hands.js と同じ形式。手首が原点、+Y が指先、+Z が手の甲、親指が -X） ---------- */
  var HANDC = {};
  function values16(enc, signed) { var raw = bytes(enc), dv = new DataView(raw.buffer), out = signed ? new Int16Array(raw.length / 2) : new Uint16Array(raw.length / 2); for (var i = 0; i < out.length; i++) out[i] = signed ? dv.getInt16(i * 2, true) : dv.getUint16(i * 2, true); return out; }
  function buildHand(pose, side, P, q) {
    var A = root.GJ3_HD_ASSETS && root.GJ3_HD_ASSETS.hands; if (!A) return null;
    var d = A.lod[q === 'high' ? 'high' : 'low']; if (!d.poses[pose]) pose = 'relax';
    var key = pose + side + q + P.skin;
    if (!HANDC[key]) {
      var src = values16(d.poses[pose], true), pos = new Float32Array(src.length), idx = values16(d.indices, false), i;
      for (i = 0; i < src.length; i++) pos[i] = src[i] / A.scale * (side === 'L' && i % 3 === 0 ? -1 : 1);
      if (side === 'L') for (i = 0; i < idx.length; i += 3) { var sw = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = sw; }
      var marks = bytes(d.marks), col = new Float32Array(marks.length), sk = lin('#' + new T.Color(P.skin).getHexString()), rd = lin('#' + new T.Color(P.skinRed).getHexString()), li = lin('#' + new T.Color(P.skinLight).getHexString()), tmp = new T.Color(), nail = sk.clone().lerp(li, 0.3);
      for (i = 0; i < marks.length; i += 3) {
        if (marks[i + 2]) tmp.copy(nail); else { tmp.copy(sk).lerp(li, marks[i] / 255).lerp(rd, marks[i + 1] / 255 * 0.6); }
        col[i] = tmp.r; col[i + 1] = tmp.g; col[i + 2] = tmp.b;
      }
      var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3));
      g.setIndex(new T.BufferAttribute(idx, 1)); g.computeVertexNormals(); g._gjShared = true; HANDC[key] = g;
    }
    var m = new T.Mesh(HANDC[key], handMat()); m.castShadow = true; return m;
  }
  var HM = null;
  function handMat() { if (!HM) { HM = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }); HM._gjShared = true; } return HM; }

  H.make = function (id, opts) { return new HFig(id, opts || {}); };

  H._Mesher = Mesher; H._HFig = HFig;

  H._buildHead = buildHead;
  H._tex = { hair: hairTex, silk: silkTex, silkBump: silkBump };
})(typeof window !== 'undefined' ? window : globalThis);
