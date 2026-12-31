/* 3D 舞台の本体 —— window.GENJI.Stage3D（API は docs/CONTRACT.md「舞台 API」）。
 * 吹抜屋台の俯瞰を基本に、focus(人物) で構図を切り替え、姿勢に合わせて追尾する。
 * 文字の窓（画面の下 4 割）に隠れないよう、絵の中心を上 6 割の真ん中へずらして描く。
 * 依存: THREE r128, stage3d-kit.js, stage3d-figures.js, stage3d-sets.js, stage3d-activities.js */
(function (root) {
  'use strict';
  var G = root.GENJI = root.GENJI || {}, T = root.THREE, K = G.S3K, F = G.S3F, SETS = G.S3S;
  var PI = Math.PI, doc = root.document;
  var S = { q: 'high', panel: 0.4, figs: {}, order: [], wind: 0, t: 0 };

  /* 光：空（上・下）の色、日／月の色と向き、地の色（絵巻の紙色）、灯 */
  var LIGHTS = {
    dawn:  { bg: '#ecd2c8', hemi: ['#ffdcd2', '#7f7a98', 0.66], sun: ['#ffb48c', 0.58, [-9, 3.4, 5]], amb: 0.08, exp: 0.84 },
    day:   { bg: '#eadfc2', hemi: ['#fffaf0', '#b3a586', 0.74], sun: ['#fff3dc', 0.42, [5, 10, 6]], amb: 0.1, exp: 0.76 },
    dusk:  { bg: '#e2b98e', hemi: ['#ffdcb8', '#86697a', 0.68], sun: ['#ffae6c', 0.5, [-8, 4.5, 4]], amb: 0.08, dark: 1, exp: 0.95, env: 'l' },
    night: { bg: '#20263c', hemi: ['#6f7ba6', '#262637', 0.62], sun: ['#93a4d6', 0.22, [3, 9, 5]], amb: 0.06, dark: 1, lamp: 1.1, exp: 0.95 },
    moon:  { bg: '#313c5c', hemi: ['#97a8d0', '#2e3046', 0.72], sun: ['#d3deff', 0.5, [-6, 9, 3]], amb: 0.06, dark: 1, lamp: 0.7, moon: 1, exp: 1.0 }
  };
  // カメラを回しても稜線がつながる遠景。水平方向は周期関数で閉じる。
  function horizon(sc, env) {
    var night=env.light==='night'||env.light==='moon', autumn=env.season==='autumn', winter=env.season==='winter';
    var sky={day:'#83b2cb',dawn:'#aa9eb4',dusk:'#865f89',night:'#10162e',moon:'#182344'}[env.light];
    var canvas=K.canvas(env.low?1024:2048,512,function(g,w,h){
      var rand=K.rng(417), grad=g.createLinearGradient(0,0,0,h);
      grad.addColorStop(0,sky);grad.addColorStop(.49,LIGHTS[env.light].bg);
      grad.addColorStop(.75,night?'#242b40':winter?'#c5cddd':autumn?'#ad8957':'#84935f');
      g.fillStyle=grad;g.fillRect(0,0,w,h);
      if(night) for(var j=0;j<370;j++){
        g.fillStyle='rgba(255,246,221,'+(.2+rand()*.62)+')';g.fillRect(rand()*w,rand()*215,1.2,1.2);
      }
      for(var i=0;i<3;i++){
        g.beginPath();g.moveTo(0,h);
        for(var x=0;x<=w;x++){
          var a=x*2*PI/w, y=209+i*21+(16-i*3)*Math.sin(a*9+i*4)+7*Math.cos(a*19+i)+3*Math.sin(a*47+2*i);
          g.lineTo(x,y+rand()*(i+1));
        }
        var mist=g.createLinearGradient(0,185+i*21,0,266+i*21);
        mist.addColorStop(0,night?'#101a32':winter?'#9bafc4':autumn?'#8b6656':'#527776');
        mist.addColorStop(1,LIGHTS[env.light].bg);g.globalAlpha=.42+.16*i;
        g.lineTo(w,h);g.fillStyle=mist;g.fill();
      }
    });
    var map=new T.CanvasTexture(canvas);map.encoding=T.sRGBEncoding;
    var mat=new T.MeshBasicMaterial({map:map,side:T.BackSide,fog:false,depthWrite:false,toneMapped:false});
    mat.addEventListener('dispose',function(){map.dispose();});
    var hills=new T.Mesh(new T.CylinderGeometry(165,165,240,96,1,true),mat);
    hills.renderOrder=-5;sc.add(hills);
  }
  /* 月：空に置く（屋内の寄りでは壁や柱の向こうに隠れ、地面や几帳の手前に浮かない） */
  function moonDisc(sc) {
    [[17, K.tex.glow(), 0.5], [7.6, moonTex(), 1]].forEach(function (d, i) {
      var m = new T.Sprite(new T.SpriteMaterial({ map: d[1], color: 0xfff6dc, transparent: true, opacity: d[2], depthWrite: false, fog: false, toneMapped: false }));
      m.position.set(75, 29, -130); m.scale.set(d[0] * (i ? 1 : 1.9), d[0] * (i ? 1 : 1.9), 1); m.renderOrder = -4 + i; sc.add(m);
    });
  }
  function moonTex() {
    if (moonTex.t && moonTex.r === S.renderer) return moonTex.t;
    var t = new T.CanvasTexture(K.canvas(128, 128, function (g) {
      var gr = g.createRadialGradient(56, 54, 8, 64, 64, 60); gr.addColorStop(0, '#fffdf2'); gr.addColorStop(0.8, '#f6eecb'); gr.addColorStop(1, '#e4d9ae');
      g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 58, 0, PI * 2); g.fill();
      g.fillStyle = 'rgba(190,180,140,.2)'; [[46, 50, 13], [74, 44, 9], [70, 76, 15], [42, 82, 7]].forEach(function (c) { g.beginPath(); g.arc(c[0], c[1], c[2], 0, PI * 2); g.fill(); });
    })); t.encoding = T.sRGBEncoding; moonTex.t = t; moonTex.r = S.renderer; return t;
  }
  var KEIGO = { sonkei: '尊敬', kenjo: '謙譲', teinei: '丁寧' };
  /* 映り込み用の環境（外部の HDRI は使わず、紙の色の箱に明るい窓を描いたもの。鴻門の会 koumon-lighting.js と同じ考え） */
  var ENV = {};
  function envMap(dark) {
    var k = dark ? 'd' : 'l'; if (ENV[k] && ENV[k].r === S.renderer) return ENV[k].t;
    var faces = [], i;
    for (i = 0; i < 6; i++) {
      var c = K.canvas(64, 64, function (g, w, h) {
        var gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, dark ? '#25283a' : '#d9c9a8'); gr.addColorStop(0.6, dark ? '#14131b' : '#8a7356'); gr.addColorStop(1, dark ? '#08070a' : '#3a2c20');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        if (i === 2) { g.fillStyle = dark ? '#2e3248' : '#efe4cc'; g.fillRect(0, 0, w, h); }
        if (i === 3) { g.fillStyle = dark ? '#080606' : '#4a3828'; g.fillRect(0, 0, w, h); }
        if (i === 0 || i === 4) { g.fillStyle = dark ? 'rgba(255,170,90,.55)' : 'rgba(255,248,230,.85)'; g.fillRect(10, 8, 44, 30); }
      });
      faces.push(c);
    }
    var cube = new T.CubeTexture(faces); cube.encoding = T.sRGBEncoding; cube.needsUpdate = true;
    var gen = new T.PMREMGenerator(S.renderer), tgt = gen.fromCubemap(cube); gen.dispose(); cube.dispose();
    if (ENV[k]) ENV[k].t.dispose();
    ENV[k] = { r: S.renderer, t: tgt.texture }; tgt.texture._gjShared = true;
    return tgt.texture;
  }

  function supported() {
    if (!T || !K || !K.ok || !F || !SETS || !doc) return false;
    if (S.sup != null) return S.sup;
    try { var c = doc.createElement('canvas'); S.sup = !!(root.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl'))); }
    catch (e) { S.sup = false; }
    return S.sup;
  }
  function div(cls, parent, tag) { var e = doc.createElement(tag || 'div'); e.className = cls; if (parent) parent.appendChild(e); return e; }

  /* ---------- 取り付け ---------- */
  function mount(el, opts) {
    if (S.el) unmount();
    if (!supported()) return false;
    opts = opts || {};
    S.opts = opts; S.fresh = 0; S.lost = false;   // 前の canvas で失われた印を、新しい canvas に持ち越さない
    /* 画質：high（PC）／low（小さい画面・少ないメモリ。高精細の人物は軽い設定で）／lite（簡素な人形だけ） */
    S.q = opts.quality === 'low' || opts.quality === 'lite' ? opts.quality : 'high';
    if (S.q === 'low' && root.navigator && root.navigator.deviceMemory && root.navigator.deviceMemory <= 2) S.q = 'lite';
    if (opts.panel != null) S.panel = opts.panel;
    S.el = el;
    S.wrap = div('gj3-root', el);
    S.cv = div('gj3-canvas', S.wrap, 'canvas');
    S.cv.setAttribute('aria-hidden', 'true');
    try {
      S.renderer = new T.WebGLRenderer({ canvas: S.cv, antialias: S.q === 'high', alpha: false, powerPreference: 'high-performance' });
    } catch (e) { S.sup = false; el.removeChild(S.wrap); S.el = null; return false; }
    S.renderer.outputEncoding = T.sRGBEncoding;
    K.HQ = S.q === 'high';
    if (K.HQ) { S.renderer.toneMapping = T.ACESFilmicToneMapping; S.renderer.toneMappingExposure = 1.2; }
    S.renderer.shadowMap.enabled = S.q === 'high'; S.renderer.shadowMap.type = T.PCFSoftShadowMap;
    S.camera = new T.PerspectiveCamera(30, 1, 0.3, 400);
    S.cam = { t: new T.Vector3(), az: 0.4, el: 0.85, dist: 20 }; S.goal = { t: new T.Vector3(), az: 0.4, el: 0.85, dist: 20 };
    S.kumo = div('gj3-kumo', S.wrap); S.veil = div('gj3-veil', S.wrap);
    S.svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'); S.svg.setAttribute('class', 'gj3-arrows'); S.svg.setAttribute('aria-hidden', 'true'); S.wrap.appendChild(S.svg);
    S.legend = div('gj3-legend', S.wrap); S.legend.hidden = true;
    S.ui = div('gj3-act', S.wrap);
    S.onRes = function () { resize(); };
    root.addEventListener('resize', S.onRes);
    if (root.ResizeObserver) { S.ro = new root.ResizeObserver(S.onRes); S.ro.observe(el); }
    S.onVis = function () { S.hidden = doc.hidden; S.last = 0; if (S.lost) waitBack(); };
    doc.addEventListener('visibilitychange', S.onVis);
    if (root.IntersectionObserver) { S.io = new root.IntersectionObserver(function (es) { S.off = !es[0].isIntersecting; }); S.io.observe(S.wrap); }
    S.cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); if (S.cv !== this) return; S.lost = true; waitBack(); });
    S.cv.addEventListener('webglcontextrestored', function () { if (S.cv !== this) return; S.lost = false; root.clearTimeout(S.lostT); relight(); });
    resize();
    S.slow = opts.onSlow ? slowWatch(S.q === 'high' ? 0.045 : 0.08, opts.onSlow) : null;
    S.running = true; S.last = 0; S.raf = root.requestAnimationFrame(frame);
    if (G.S3H && S.q !== 'lite') { G.S3H.soon(); G.S3H.onReady(hdSwap); }
    return true;
  }
  /* WebGL が失われたら少し待ち、戻らなければ知らせる（エンジンが絵巻に落とす）。裏に回っている間は数えない */
  var LOST_WAIT = 2500;
  function waitBack() {
    root.clearTimeout(S.lostT);
    if (doc.hidden) return;
    S.lostT = root.setTimeout(function () { if (S.el && S.lost && !doc.hidden && S.opts.onLost) S.opts.onLost(); }, LOST_WAIT);
  }
  /* 戻ってきたとき：描画先に焼いた映り込みの環境は中身が消えているので、作り直す */
  function relight() {
    for (var k in ENV) { ENV[k].t.dispose(); } ENV = {};
    if (S.scene && S.scene.environment) S.scene.environment = envMap(S.L.env ? false : !!S.L.dark);
  }
  function unmount() {
    if (!S.el) return;
    root.clearTimeout(S.lostT);
    stopActivity();
    root.cancelAnimationFrame(S.raf); S.running = false;
    clearScene();
    root.removeEventListener('resize', S.onRes); doc.removeEventListener('visibilitychange', S.onVis);
    if (S.ro) S.ro.disconnect(); if (S.io) S.io.disconnect();
    K.disposeAll(); SETS._reset();
    for (var ek in ENV) { ENV[ek].t.dispose(); } ENV = {};
    S.renderer.dispose();
    if (S.wrap.parentNode) S.wrap.parentNode.removeChild(S.wrap);
    S.el = S.wrap = S.cv = S.renderer = S.scene = S.set = S.node = null; S.figs = {}; S.order = [];
  }
  function resize() {
    if (!S.renderer) return;
    var r = S.wrap.getBoundingClientRect();
    S.w = Math.max(1, Math.round(r.width)); S.h = Math.max(1, Math.round(r.height));
    var dpr = root.devicePixelRatio || 1;
    S.renderer.setPixelRatio(S.q === 'high' ? Math.min(2, dpr) : Math.min(1.5, Math.max(1, dpr)));
    S.renderer.setSize(S.w, S.h, false);
    S.camera.aspect = S.w / S.h;
    S.camera.fov = S.fovOver || (S.w / S.h < 0.8 ? 38 : 30);
    measureTop();
    /* 絵の中心を、上の帯と文字の窓のあいだに残る領域の真ん中へ */
    viewOffset();
    S.svg.setAttribute('viewBox', '0 0 ' + S.w + ' ' + S.h);
    if (S.legend) S.legend.style.top = Math.round((S.topF || 0) * S.h + 6) + 'px';
    if (S.set) { if (S.focusReq && !S.act) focus(S.focusReq[0], S.focusReq[1]); else fitWide(); K.fitLabels(S.set.g, S.camera, S.h); labelDensity(); }
    if (S.act && S.act.resize) S.act.resize();
  }
  /* 上の帯（.gj-top）の高さを測る。人物の冠・頭が帯の下に隠れないよう、その分も除いて構図を決める（遊びの間は除かない） */
  function measureTop() {
    S.topF = 0;
    var tb = doc.querySelector && doc.querySelector('.gj-top');
    if (tb && tb.offsetHeight && S.wrap) { var d = tb.getBoundingClientRect().bottom - S.wrap.getBoundingClientRect().top; if (d > 0 && d < S.h * 0.2) S.topF = (d + 6) / S.h; }
  }
  // 選択肢に残された領域に同じ構図を収める。人物と障害物の位置関係は変えない。
  function questionRoom(top, left) {
    S.questionTop = top; S.questionLeft = left;
    if (S.renderer && S.camera && S.h) viewOffset();
  }
  function viewOffset() {
    var tf = S.act ? 0 : (S.topF || 0);
    var bottom = S.panel, x = 0, zoom = 1;
    if (!S.act && S.questionTop) {
      bottom = Math.max(bottom, 1 - (S.questionTop - 8) / S.h);
      zoom = K.clamp((1 - bottom - tf) / (1 - S.panel - tf), .25, 1);
    } else if (!S.act && S.questionLeft) {
      x = (S.w - S.questionLeft) / 2;
      zoom = S.questionLeft / S.w;
      bottom = 0;
    }
    S.camera.zoom = zoom * (S.act ? 1 : S.frameZoom || 1);
    S.camera.setViewOffset(S.w, S.h, x, S.h * (bottom - tf) / 2, S.w, S.h);
    S.camera.updateProjectionMatrix();
  }
  /* 遅いコマが続くかを見る：場面を組んだ直後の 1.5 秒は数えず、4 秒ぶんのコマ間隔の真ん中の値が limit 秒を超えることが 2 回続いたら、一度だけ知らせる */
  function slowWatch(limit, cb) {
    var from = 0, list = [], sum = 0, times = 0, done = false;
    function clear() { list = []; sum = 0; }
    return {
      calm: function () { from = 0; clear(); },
      frame: function (now, dt) {
        if (done) return;
        if (!from) from = now + 1500;
        if (now < from) return;
        list.push(dt); sum += dt;
        if (sum < 4 || list.length < 8) return;
        list.sort(function (a, b) { return a - b; });
        times = list[list.length >> 1] > limit ? times + 1 : 0; clear();
        if (times >= 2) { done = true; cb(); }
      }
    };
  }
  /** 画質を替える。next があれば、作り直したあとその場面を組む（無ければ、いまの場面）。作り直したら true、作れなかったら false、替える必要がなければ undefined。遊びの途中なら遊びは止まる（やり直すのはエンジン）。 */
  function setQuality(q, next) {
    q = q === 'low' || q === 'lite' ? q : 'high'; if (q === S.q) return; S.q = q;
    if (!S.el) return;
    var el = S.el, node = S.node, o = { panel: S.panel }, k;
    for (k in S.opts) if (k !== 'panel') o[k] = S.opts[k];
    o.quality = q;
    unmount(); if (!mount(el, o)) return false;
    if (next || node) setScene(next || node);
    return true;
  }
  /** 物語が始まる（幕が上がる前）。表紙の絵を待たずに、人物のデータを取りに行く。 */
  function warm() {
    if (!S.el || S.q === 'lite' || !G.S3H) return;
    if (!G.S3H.loaded() && (hdMiss || G.S3H.failed)) return hdAgain();
    G.S3H.ready().then(function (ok) { hdMiss = !ok; });
  }
  /** 人物のデータが届かなかったあと、次の場面でもう一度取りに行く。届いたら、いまの舞台の人物を差し替える。 */
  var hdMiss = false, hdBusy = false;
  function hdAgain() {
    var old = doc.querySelector('script[src*="stage3d-hd-assets"]'), s;
    if (hdBusy || !old) return;
    hdBusy = true;
    s = doc.createElement('script'); s.src = old.src; s.async = true;
    s.onload = s.onerror = function () { hdBusy = false; if (G.S3H.loaded()) { hdMiss = G.S3H.failed = false; hdSwap(); } };
    old.parentNode.replaceChild(s, old);
  }
  function setPanel(f) { S.panel = K.clamp(+f || 0, 0, 0.6); resize(); }

  /* ---------- 舞台の組み替え ---------- */
  function clearScene() {
    var k;
    for (k in S.figs) S.figs[k].forEach(function (f) { f.dispose(); });
    S.figs = {}; S.order = []; S.speaker = null; S.faded = null; S.beds = {};
    // 同じ役が次の舞台にいても、前の舞台の追尾位置を引き継がない。
    S.focusAt = S.focusFig = S.focusOff = S.focusReq = S.explicitFig = S.wantSpeaker = null;
    S.frameZoom = 1;
    if (S.camera && S.h) viewOffset();
    if (S.set) K.dispose(S.set.g);
    if (S.scene) { S.scene.traverse(function (o) { if (o.geometry && !o.geometry._gjShared) o.geometry.dispose(); if (o.material && !o.material._gjShared && o.material.dispose) o.material.dispose(); if (o.shadow && o.shadow.map) o.shadow.map.dispose(); }); }
    S.set = null; S.povHide = null; S.scene = null; S.parts = null; S.rain = null; S.mistOn = 0; S.dimOn = 0;
    if (S.veil) S.veil.className = 'gj3-veil';
    arrows(null);
  }
  function load(node, opt) {
    opt = opt || {};
    clearScene();
    warm();
    S.fresh = 3; if (S.slow) S.slow.calm();
    var spec = G.stageSpec || {}, lt = LIGHTS[node.light] ? node.light : 'day', L = LIGHTS[lt];
    var season = (spec.seasons || ['spring', 'summer', 'autumn', 'winter']).indexOf(node.season) >= 0 ? node.season : 'spring';
    S.light = lt; S.season = season; S.L = L;
    var env = { light: lt, season: season, low: S.q === 'low', dark: !!L.dark, noKumo: false };
    if (node.stage && SETS.STAGES.indexOf(node.stage) < 0 && !opt.custom) root.console && console.warn('[Stage3D] 知らない舞台: ' + node.stage);
    var set = S.set = opt.custom ? opt.custom(env) : SETS.build(node.stage, env, Object.assign({ bg: L.bg }, opt));
    var sc = S.scene = new T.Scene();
    sc.background = K.col(L.bg);
    if (!opt.custom) horizon(sc, env);
    sc.fog = new T.Fog(K.col(L.bg), 60, 240);
    sc.add(set.g);
    /* 高画質では映り込みの環境が回り込む光を担うので、半球光は弱める */
    var hemi = new T.HemisphereLight(K.col(L.hemi[0]), K.col(L.hemi[1]), L.hemi[2] * (K.HQ ? (L.dark && !L.env ? 0.4 : 0.5) : 1)); sc.add(hemi);
    if (!K.HQ) sc.add(new T.AmbientLight(0xffffff, L.amb));
    if (K.HQ) { sc.environment = envMap(L.env ? false : !!L.dark); S.renderer.toneMappingExposure = L.exp || 1; }
    var sun = S.sun = new T.DirectionalLight(K.col(L.sun[0]), L.sun[1]);
    sun.position.set(L.sun[2][0], L.sun[2][1], L.sun[2][2]).multiplyScalar(4);
    if (S.q === 'high' && !opt.noShadow) {
      var R = set.shadowR || 12, c = sun.shadow.camera;
      sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
      c.left = -R; c.right = R; c.top = R; c.bottom = -R; c.near = 1; c.far = 160; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    }
    sc.add(sun); sc.add(sun.target);
    if (L.moon && !opt.custom) moonDisc(sc);
    /* 顔の補助光：カメラの位置からやわらかく当てる（逆光・暗い室内でも話し手の顔が読めるように）。寄っているときは強める */
    S.fill = new T.DirectionalLight(0xfff0e4, 0); sc.add(S.fill); sc.add(S.fill.target); S.fillK = (L.dark ? 0.55 : 0.32) * (set.fill || 1);
    (set.lamps || []).slice(0, 2).forEach(function (l) { if (!L.lamp) return; var p = new T.PointLight(0xffb060, L.lamp, 9, 1.6); p.position.set(l.x, l.y, l.z); sc.add(p); l.light = p; });
    /* 話し手の足もとの光の輪 */
    S.ring = new T.Mesh(K.G.plane(), K.mat('#ffe9b0', { basic: true, map: K.tex.glow(), transparent: true, depthWrite: false, add: true, fog: false, opacity: 0.999 }));
    S.ring.material = S.ring.material.clone(); S.ring.material.opacity = 0; S.ring.renderOrder = 4; S.ring.visible = false; sc.add(S.ring);
    S.wrap.setAttribute('data-light', lt); S.wrap.setAttribute('data-season', season); S.wrap.setAttribute('data-stage', set.stage || 'act');
    makeParticles();
    (node.cast || []).forEach(function (c) { addFig(typeof c === 'string' ? { id: c } : c); });
    applyTouches();
    // 初回の寄りでも座位・臥位を反映した頭の位置を使う。
    S.order.forEach(function (id) {
      S.figs[id].forEach(function (f) { f.update(0, S.t); f.root.updateMatrixWorld(true); });
    });
    if (!S.act) { var tf = S.topF; measureTop(); if (tf !== S.topF) resize(); }
    fitWide(true);
    /* 人物の用意より先に話し手が指定されていたら、用意ができたところで寄る */
    if (S.wantSpeaker && S.figs[S.wantSpeaker] && !S.speaker) speak(S.wantSpeaker);
    K.fitLabels(set.g, S.camera, S.h); labelDensity();
    return set;
  }
  function labelDensity() {   // 幅の狭い画面では、主でない殿舎の札を小さく
    if (!S.set) return; var narrow = S.w < 560;
    S.set.g.traverse(function (o) { if (o.userData.minor && narrow) { o.scale.multiplyScalar(0.72); } });
  }
  function setScene(node) {
    if (!S.el) return Promise.resolve();
    stopActivity();
    node = node || {};
    S.node = { stage: node.stage, light: node.light, season: node.season, cast: (node.cast || []).slice() };
    load(S.node);
    return Promise.resolve();
  }

  /* ---------- 高精細の人物（stage3d-hd.js）が届いたら、いまの舞台の人物を差し替える ---------- */
  function hdSwap() {
    if (!S.scene || S.q === 'lite' || S.act) return;
    var k;
    for (k in S.figs) S.figs[k] = S.figs[k].map(function (f, i) {
      if (f.hd) return f;
      var n = F.make(k, { variant: i, seed: f.seed, pose: f.pose, age: f.age, quality: S.q, far: (S.set.figScale || 1) > 1.6 || S.figs[k].length > 1 && (S.set.figScale || 1) > 1.3 });
      if (!n.hd) return f;
      n.root.position.copy(f.root.position); n.root.rotation.copy(f.root.rotation); n.root.scale.multiplyScalar(S.set.figScale || 1);
      n.root.visible = f.root.visible; n.at = f.at; n.age = f.age; n.home = f.home; n.bedOf = f.bedOf; n.speak(k === S.speaker && i === 0);
      S.scene.add(n.root); f.dispose();
      return n;
    });
    applyTouches();
    S.fresh = 3; if (S.slow) S.slow.calm();
    if (S.focusReq) focus(S.focusReq[0], S.focusReq[1]);
  }

  /* ---------- 人物 ---------- */
  var AUTO = ['naka', 'nakaL', 'nakaR', 'shimo', 'shimoL', 'shimoR', 'kamiL', 'kamiR', 'kami', 'sunoko', 'to', 'niwa', 'misu'];
  var STANDS = { sunoko: 1, niwa: 1, to: 1, kaki: 1, kakiL: 1, kakiR: 1 };
  function addFig(c) {
    var set = S.set, id = c.id; if (!id || !set || S.figs[id]) return null;
    var used = {}; S.order.forEach(function (k) { used[S.figs[k][0].at] = 1; });
    var at = c.at && set.slots[c.at] ? c.at : null, i;
    if (!at) { if (id === 'mikado' && !used.kami) at = 'kami'; else for (i = 0; i < AUTO.length; i++) if (set.slots[AUTO[i]] && !used[AUTO[i]]) { at = AUTO[i]; break; } }
    at = at || 'naka';
    var sl = c.pos || set.slots[at] || [0, 0, 0, 0], same = 0;
    S.order.forEach(function (k) { if (S.figs[k][0].at === at) same++; });
    var kind = F.kindOf(id, c.age), pose = c.pose || ((set.standing || STANDS[at]) ? 'stand' : 'sit');
    /* 幼子（chigo）を、hold の人と同じ立ち位置に置いたとき：その人の腕の中の嬰児として扱い、別の人形は立てない */
    if (kind === 'chigo') for (i = 0; i < S.order.length; i++) {
      var hf = S.figs[S.order[i]][0];
      if (hf.at === at && hf.pose === 'hold' && !hf.held) { var px = heldProxy(id, S.order[i]); px.at = at; S.scene.add(px.root); S.figs[id] = [px]; S.order.push(id); return px; }
    }
    var n = F.GROUPS[id] || 1, list = [], fs = set.figScale || 1;
    for (i = 0; i < n; i++) {
      var f = F.make(id, { variant: i, seed: i * 3.1 + S.order.length, pose: pose, age: c.age, quality: S.q, lite: S.q === 'lite', far: fs > 1.6 || n > 1 && fs > 1.3 });
      f.root.scale.multiplyScalar(fs);
      var off = (i ? (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.95 : 0) + same * 1.15, ry = sl[2] || 0, back = i ? 0.45 : 0;
      f.root.position.set(sl[0] + (Math.cos(ry) * off - Math.sin(ry) * back) * fs, sl[3] || 0, sl[1] + (-Math.sin(ry) * off - Math.cos(ry) * back) * fs);
      f.root.rotation.y = ry + (i ? (i % 2 ? -0.25 : 0.25) : 0);
      /* 同じ立ち位置の二人目以降（枕もと・連れ立つ人）は、その立ち位置の一人目の方へ半ば向き直る */
      if (same && !i) { var first = S.order.filter(function (k) { return S.figs[k][0].at === at && !S.figs[k][0].held; })[0], fh = first && headOf(first, new T.Vector3());
        if (fh) { var ta = Math.atan2(fh.x - f.root.position.x, fh.z - f.root.position.z), dd = ta - ry; while (dd > PI) dd -= PI * 2; while (dd < -PI) dd += PI * 2; f.root.rotation.y = ry + K.clamp(dd, -1.3, 1.3) * 0.6; } }
      f.at = at; f.age = c.age; S.scene.add(f.root); list.push(f);
      if (same && !i) bedside(f, at, same);
      if (i && set.queue) {   /* 狭い廊の上の組は、道に沿って一列に並べる（横へ広げると廊から落ち、殿舎の屋根に埋まる） */
        var qd = Math.ceil(i / 2) * (i % 2 ? 1 : -1) * 0.95 * fs;
        f.root.position.set(sl[0] - Math.sin(ry) * qd, sl[3] || 0, sl[1] - Math.cos(ry) * qd);
      }
      if (pose === 'lie') layDown(f, id);
    }
    S.figs[id] = list; S.order.push(id);
    return list[0];
  }
  /* 臥す人：柱の間の広い所に東西（絵の左右）に臥し、下に臥所の畳を敷く。横顔が手前から見え、頭が柱に掛からない */
  function layDown(f, id) {
    var set = S.set; if (set.standing || f.home) return;
    var p = f.root.position, b = (set.beds || {})[f.at] || [p.x, p.z], sc = f.root.scale.x;
    f.home = { x: p.x, y: p.y, z: p.z, ry: f.root.rotation.y };
    var y = p.y + 0.05; p.set(b[0], y, b[1]); f.root.rotation.y = -PI / 2;
    var m = SETS.bed && SETS.bed(b[0] - 0.22 * sc, y - 0.004, b[1], 1.95 * sc, 1.02 * sc); if (m) { S.scene.add(m); S.beds[id] = m; }
  }
  function getUp(f, id) {
    var h = f.home; if (!h) return; f.home = null;
    f.root.position.set(h.x, h.y, h.z); f.root.rotation.y = h.ry;
    if (S.beds[id]) { K.dispose(S.beds[id]); S.beds[id] = null; }
    /* 枕もとにいた人は、起き直った人のかたわらへ下がる（顔が触れ合わない間をあけ、半ば向き合う） */
    S.order.forEach(function (k) {
      var o = S.figs[k][0]; if (o.bedOf !== id) return; o.bedOf = null;
      o.root.position.set(h.x + Math.cos(h.ry) * 1.3 + Math.sin(h.ry) * 0.35, h.y, h.z - Math.sin(h.ry) * 1.3 + Math.cos(h.ry) * 0.35); o.root.rotation.y = h.ry - 1.1;
    });
  }
  /* 臥す人と同じ立ち位置の人：枕もと（臥す人の向こう側）に座り、こちら向きに顔をのぞきこむ */
  function bedside(f, at, n) {
    var k = S.order.filter(function (k) { return S.figs[k][0].at === at && S.figs[k][0].pose === 'lie' && S.figs[k][0].home; })[0]; if (!k) return;
    var h = headOf(k, new T.Vector3()), sc = f.root.scale.x, home = S.figs[k][0].home;
    f.root.position.set(h.x - (n > 1 ? 1.05 : 0.2) * sc, home.y, h.z - 0.74 * sc);
    f.root.rotation.y = Math.atan2(h.x - f.root.position.x, 0.74 * sc) * 0.8;
    f.bedOf = k;
  }
  function pose(id, p, instant) {
    var l = S.figs[id]; if (!l) return;
    if (!l[0].held) { if (p === 'lie') l.forEach(function (f) { layDown(f, id); }); else l.forEach(function (f) { getUp(f, id); }); }
    if (p === 'stroke') { var t = touchFor(id); l.forEach(function (f, i) { f.setPose(p, instant, { touch: i ? null : t && t.p }); }); setContact(id, t && t.id); reframe(id); return; }
    l.forEach(function (f) { f.setPose(p, instant); });
    if (S.contact && (S.contact.a === id)) S.contact = null;
    reframe(id);
  }
  /* 寄っている間に姿勢が変わったら（同じ節に寄りの指定が無くても）、落ち着いた先の頭で構図を決め直す */
  function reframe(id) {
    if (!S.focusFig || S.act || (S.focusFig !== id && mateOf(S.focusFig) !== id)) return;
    var r = S.focusReq; S.reframe = r;
    Promise.resolve().then(function () { if (S.reframe === r && S.focusReq === r && S.set) focus(r[0], r[1]); S.reframe = null; });
  }
  /* 抱かれた嬰児の代わり（舞台の上の人物の形だけ合わせる）：位置は抱く人に、頭は腕の中の嬰児の頭に */
  function heldProxy(id, hid) {
    var r = new T.Group();
    function holder() { return S.figs[hid] && S.figs[hid][0]; }
    var p = { id: id, held: hid, hd: true, pose: 'held', root: r, seed: 0,
      setPose: function () {}, speak: function () {},
      update: function () { var h = holder(); if (h) { r.position.copy(h.root.position); r.rotation.copy(h.root.rotation); r.scale.copy(h.root.scale); } },
      headWorld: function (v) { var h = holder(); if (!h) return v.copy(r.position); h.root.updateMatrixWorld(true); return (h.heldHead && h.heldHead(v)) || h.headWorld(v); },
      dispose: function () { if (r.parent) r.parent.remove(r); } };
    p.update();
    return p;
  }
  /* 撫でる（stroke）：いちばん近い子（いなければ近い人）の頭の上を、撫でる人の pivot の座標で返す */
  function touchFor(id) {
    var f = S.figs[id] && S.figs[id][0]; if (!f || f.held) return null;
    var best = null, bid = null, bd = 1e9, fp = f.root.position, sc = f.root.scale.x || 1, k;
    for (k in S.figs) if (k !== id) S.figs[k].forEach(function (o, i) {
      if (o.held || i) return;
      var kd = F.kindOf(k, o.age), child = kd === 'shojo' || kd === 'warawa' || kd === 'chigo';
      var d = Math.sqrt(Math.pow(o.root.position.x - fp.x, 2) + Math.pow(o.root.position.z - fp.z, 2)) / sc + (child ? 0 : 0.8);
      if (d < bd) { bd = d; best = o; bid = k; }
    });
    if (!best || bd > 1.5) return null;
    best.root.updateMatrixWorld(true); f.root.updateMatrixWorld(true);
    var h = best.headWorld(new T.Vector3()); h.y += 0.085 * best.root.scale.x * (best.headScale || 1);
    return { id: bid, p: f.pivot.worldToLocal(h) };
  }
  function setContact(a, b) { S.contact = b ? { a: a, b: b } : (S.contact && S.contact.a === a ? null : S.contact); }
  function applyTouches() { S.contact = null; S.order.forEach(function (k) { var f = S.figs[k][0]; if (f.pose === 'stroke') pose(k, 'stroke', true); }); }
  /* 寄るときに一緒に収める相手（撫でる・撫でられる二人） */
  function mateOf(id) {
    var c = S.contact; if (c && (c.a === id || c.b === id)) return c.a === id ? c.b : c.a;
    /* 触れ合うほどすぐそば（体が重なる距離）に座る人も一緒に収める（手前の人の体で寄りがふさがれないように） */
    var f = S.figs[id] && S.figs[id][0], best = null, bd = 0.8, k; if (!f) return null;
    if (f.bedOf && S.figs[f.bedOf]) return f.bedOf;
    if (f.pose === 'lie') { for (k in S.figs) if (S.figs[k][0].bedOf === id) return k; return null; }
    for (k in S.figs) if (k !== id && S.figs[k].length === 1 && !S.figs[k][0].held) {
      var o = S.figs[k][0], d = Math.sqrt(Math.pow(o.root.position.x - f.root.position.x, 2) + Math.pow(o.root.position.z - f.root.position.z, 2)) / (f.root.scale.x || 1);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }
  // 同じ節の focus → speak の間だけ人物指定を優先する。早送りで次の節に持ち越さない。
  function focusNode(at, face) {
    focus(at, face);
    S.explicitFig = S.focusFig;
    Promise.resolve().then(function () { S.explicitFig = null; });
  }
  function speak(id) {
    S.wantSpeaker = id || null;
    S.speaker = id && S.figs[id] ? id : null;
    for (var k in S.figs) S.figs[k].forEach(function (f, i) { f.speak(k === S.speaker && i === 0); });
    /* 話し手の顔が読めるよう、その人に寄る。節が寄り（at）を指定した直後や遊びの最中は動かさない */
    /* （節が場所へ寄せた直後でも、話し手には寄る。別の人物へ寄せた直後だけは節の指定を優先） */
    if (S.speaker && !S.act && S.set && (!S.explicitFig || S.explicitFig === S.speaker) && (S.focusFig !== S.speaker || !S.faceFocus)) focus(S.speaker, true);
  }
  var _v = T ? new T.Vector3() : null, _v2 = T ? new T.Vector3() : null, _v3 = T ? new T.Vector3() : null;
  function headOf(id, v) { var l = S.figs[id]; if (!l) return null; l[0].root.updateMatrixWorld(true); return l[0].headWorld(v || new T.Vector3()); }

  /* ---------- カメラ ---------- */
  function tanF() { return Math.tan(S.camera.fov * PI / 360); }
  function fitDist(rh, rv) { var t = tanF(); return Math.max(rv / (t * Math.max(0.3, 1 - S.panel - (S.act ? 0 : S.topF || 0))), rh / (t * S.camera.aspect)) * 1.04; }
  function fitWide(instant) {
    if (!S.set || (S.focusAt && !instant)) return;
    var c = S.set.cam; S.focusAt = null; S.focusFig = null; S.focusReq = null; S.faded = null;
    S.goal.t.set(c.t[0], c.t[1], c.t[2]); S.goal.az = c.az; S.goal.el = c.el; S.goal.dist = fitDist(c.rh, c.rv);
    if (!S.act && (S.set.figScale || 1) < 1.6) {
      var ids = S.order.filter(function (k) { var f = S.figs[k][0]; return !f.held && !/^(kaki|misu)/.test(f.at); });
      fadePeople(candCam(S.goal.t, c.az, c.el, S.goal.dist).pos, ids);
    }
    if (instant) snapCam();
  }
  function snapCam() { S.cam.t.copy(S.goal.t); S.cam.az = S.goal.az; S.cam.el = S.goal.el; S.cam.dist = S.goal.dist; }
  /* ---- 寄りのカメラ ----
   * 一般の決まり：①寄り先の顔が必ず見える側へ回る（後ろ姿は @ushiro・垣間見の時だけ）
   * ②話し相手などほかの人が「胴だけ」「頭だけ手前」で写り込む向きは避ける
   * ③主な人物より手前の柱・几帳・屏風・巻き上げた簾は消す（fadeFront）
   * ④壁・垣・人物の体に遮られる向きは避ける。候補の向きごとに損を足し、いちばん小さいものを選ぶ */
  /* 節の at：'wide'／人物／立ち位置／見どころ（views）。人物には「A+B」（二人を一枚に）と「@撮り方」（stage-spec の shots）を付けられる */
  function parseAt(at) {
    var m = /^([^@+]+)(?:\+([^@]+))?(?:@(.+))?$/.exec(at || '') || [];
    return { at: m[1] || null, mate: m[2] || null, shot: m[3] || null };
  }
  /* 姿勢の移り変わりの途中でも、落ち着いた先の頭の位置で構図を決める（次の update で元の動きに戻る） */
  function aimPose(f) {
    if (!f || f.held || !f.upper || !f.headG || !f.tgt || f.tgt.wy == null) return;
    var g = f.tgt; f.upper.position.y = g.wy; f.upper.rotation.set(g.lean || 0, g.yaw || 0, 0); f.headG.rotation.set(g.hp || 0, g.hy || 0, 0);
  }
  /* 顔の向き（体の向きに、上体のひねりと首の振りを足す） */
  function faceDir(f) { var g = f.tgt || {}; return f.root.rotation.y + ((g.yaw || 0) + (g.hy || 0)) * 0.75; }
  /* 線分 p→q が箱 b＝[x0,y0,z0,x1,y1,z1] を横切るか（q のすぐ手前までを見る） */
  function hitBox(p, q, b) {
    var t0 = 0, t1 = 0.93, P = [p.x, p.y, p.z], D = [q.x - p.x, q.y - p.y, q.z - p.z], i;
    for (i = 0; i < 3; i++) {
      if (Math.abs(D[i]) < 1e-6) { if (P[i] < b[i] || P[i] > b[i + 3]) return false; continue; }
      var a = (b[i] - P[i]) / D[i], c = (b[i + 3] - P[i]) / D[i]; if (a > c) { var s = a; a = c; c = s; }
      t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return false;
    }
    return true;
  }
  /* 縦の円柱 o＝{x,z,r,top,bot} が線分 p→q を遮るか */
  function hitPost(p, q, o) {
    var dx = q.x - p.x, dz = q.z - p.z, u = K.clamp(((o.x - p.x) * dx + (o.z - p.z) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1);
    if (u > 0.96) return false;
    var px = p.x + dx * u - o.x, pz = p.z + dz * u - o.z, y = p.y + (q.y - p.y) * u;
    return px * px + pz * pz < o.r * o.r && y < o.top && y > (o.bot == null ? -9 : o.bot);
  }
  /* 候補のカメラ。at(p) は、見える範囲を ±1 とした横・縦と奥行き */
  function candCam(t, az, el, dist) {
    var ce = Math.cos(el), se = Math.sin(el), sa = Math.sin(az), ca = Math.cos(az), k = tanF(), vis = Math.max(0.3, 1 - S.panel - (S.act ? 0 : S.topF || 0));
    var pos = new T.Vector3(t.x + dist * sa * ce, t.y + dist * se, t.z + dist * ca * ce);
    return { pos: pos, at: function (p) {
      var x = p.x - pos.x, y = p.y - pos.y, z = p.z - pos.z, dep = -(x * sa * ce + y * se + z * ca * ce);
      return [(x * ca - z * sa) / (Math.max(0.05, dep) * k * S.camera.aspect), (-x * sa * se + y * ce - z * ca * se) / (Math.max(0.05, dep) * k * vis), dep];
    } };
  }
  /* 主な人物 h の頭の輪郭（半径 r）に、b＝{p,r}（ほかの人の頭・灯）が画面の上で重なるか */
  function overlaps(c, h, b, r) {
    var dx = h.x - c.x, dy = h.y - c.y, dz = h.z - c.z, x = b.p.x - c.x, y = b.p.y - c.y, z = b.p.z - c.z, u = (x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz);
    if (u <= 0) return false;
    var w = b.r + r * u; x -= u * dx; y -= u * dy; z -= u * dz;
    return x * x + y * y + z * z < w * w;
  }
  /* o：room 居てよい所, back 頭の輪郭の半径（一人の寄り）, t 目標, see 見えていなければならない点, pref 望む方位, offs, els, dist, sc, ids（主な人物）。いちばん損の小さい [az, el, dist] を返す */
  function pickCam(o) {
    var solids = (S.set.solids || []).concat(S.fence || []), occs = (S.set.occ || []).filter(function (c) { return !(c.fade); }), rest = [], k, best = null, bc = 1e9;
    for (k in S.figs) if (o.ids.indexOf(k) < 0 && !S.figs[k][0].held) S.figs[k].forEach(function (f) {
      var sc = f.root.scale.x, h = f.headWorld(new T.Vector3()), lie = f.pose === 'lie';
      rest.push({ h: h, f: new T.Vector3(f.root.position.x, f.root.position.y + 0.25 * sc, f.root.position.z), c: lie ? h : new T.Vector3((h.x + f.root.position.x) / 2, h.y - 0.4 * sc, (h.z + f.root.position.z) / 2), lie: lie, post: { x: f.root.position.x, z: f.root.position.z, r: 0.3 * sc, top: h.y + 0.14 * sc }, head: { x: h.x, z: h.z, r: 0.16 * sc, top: h.y + 0.3 * sc, bot: h.y - 0.5 * sc } });
    });
    var behind = rest.map(function (r) { return { p: r.h, r: 0.13 }; }).concat((S.set.lamps || []).map(function (l) { return { p: l.s.position, r: 0.19 }; }));
    o.kds.forEach(function (kd) { o.els.forEach(function (el, ei) { o.offs.forEach(function (off) {
      var az = o.pref + off, dd = o.dist * kd, cam = candCam(o.t, az, el, dd), cost = Math.abs(off) * 0.7 + (1 - kd) * 2.4 + ei * (o.elCost || 0.22), i, sub = cam.at(o.see[0])[2];
      (o.faces || []).forEach(function (a) { var turn = Math.abs(near(az, a) - a); if (turn > 1) cost += (turn - 1) * (o.faces.length > 1 ? 1.1 : 2.2); });   /* 横顔より後ろへは回らない */
      if (cost >= bc) return;
      if (cam.pos.y < o.floor + 0.12) cost += 4;
      if (o.room && !o.room(cam.pos)) cost += 6;
      if (o.back) for (i = 0; i < behind.length; i++) if (overlaps(cam.pos, o.see[0], behind[i], o.back)) { cost += 0.5; break; }
      o.see.forEach(function (p) {
        for (i = 0; i < solids.length; i++) if (hitBox(cam.pos, p, solids[i])) { cost += 1.1; break; }
        for (i = 0; i < occs.length; i++) if (hitPost(cam.pos, p, occs[i])) { cost += 0.7; break; }
        for (i = 0; i < rest.length; i++) if (!rest[i].lie && (hitPost(cam.pos, p, rest[i].post) || hitPost(cam.pos, p, rest[i].head))) { cost += 1.6; break; }
      });
      rest.forEach(function (r) {
        var h = cam.at(r.h), c = cam.at(r.c); if (h[2] < 0.25 && c[2] < 0.25) return;
        var headIn = h[2] > 0.25 && Math.abs(h[0]) < 0.94 && h[1] < 0.86 && h[1] > -1, bodyIn = c[2] > 0.25 && Math.abs(c[0]) < 1.02 && c[1] > -0.95 && c[1] < 1.05;
        if (o.lie && !bodyIn) { var ft = cam.at(r.f); bodyIn = ft[2] > 0.25 && Math.abs(ft[0]) < 1.02 && Math.abs(ft[1]) < 1; }   /* 臥す人の寄りでは、膝だけの写り込みも避ける */
        if (bodyIn && !headIn && !r.lie) cost += o.lie ? 2 : 1;                                    /* 胴だけ・首から下だけが写る */
        if (h[2] < sub * 0.72 && Math.abs(h[0]) < 1.15 && Math.abs(h[1]) < 1.15) cost += 0.55;   /* 手前の大きな後頭部 */
      });
      if (cost < bc) { bc = cost; best = [az, el, dd]; }
    }); }); });
    return best;
  }
  /* 主な人物より手前（カメラとの間・画面の中）にある柱・几帳・屏風・巻き上げた簾を消す。t から先（奥）の物は残す */
  function fadeFront(cam, keep, see) {
    var L = S.set.occ || [], hide = [], i, j;
    if (cam) for (i = 0; i < L.length; i++) {
      var o = L[i]; if (!o.fade || hide.indexOf(o.fade) >= 0 || o.fade.userData.down) continue;
      if (see && see.some(function (p) { return hitPost(cam.pos, p, o); })) { hide.push(o.fade); continue; }
      for (j = 0; keep > 0 && j <= 4; j++) {
        var top = Math.min(o.top, 3), p = cam.at({ x: o.x, y: K.lerp(Math.max(o.bot, -0.1), top, j / 4), z: o.z });
        if (p[2] > 0 && p[2] < keep && Math.abs(p[0]) < 1.12 && Math.abs(p[1]) < 1.5) { hide.push(o.fade); break; }
      }
    }
    S.faded = hide;
  }
  /* 頭の中心だけでなく、顔の両側と胸への視線も調べる。 */
  function faceSight(pos, ids) {
    var points = [];
    ids.forEach(function (id) {
      S.figs[id].forEach(function (f) {
        if (!f.root.visible) return;
        var p = f.headWorld(new T.Vector3()), sc = f.root.scale.x, dx = pos.x - p.x, dz = pos.z - p.z;
        var side = new T.Vector3(dz, 0, -dx).normalize().multiplyScalar(0.16 * sc);
        points.push(p, p.clone().add(side), p.clone().sub(side), p.clone().setY(p.y - 0.3 * sc));
      });
    });
    return points;
  }
  function fadePeople(pos, ids) { fadeFront({ pos: pos }, 0, faceSight(pos, ids)); }
  function updateFades(dt) {
    var L = S.set.occ || [], seen = [];
    L.forEach(function (c) {
      var o = c.fade; if (!o || seen.indexOf(o) >= 0) return; seen.push(o);
      var u = o.userData, want = S.faded && S.faded.indexOf(o) >= 0 ? 0 : 1, v = u.vis == null ? 1 : u.vis; if (v === want) return;
      v = Math.abs(want - v) < 0.02 ? want : v + (want - v) * (1 - Math.exp(-dt * 7)); u.vis = v;
      o.visible = v > 0.02;
      if (u.roll) { o.scale.y = Math.max(0.02, v); return; }      /* 簾はもう一段巻き上げる */
      o.traverse(function (m) {
        if (!m.isMesh) return;
        if (v < 1 && !m.userData.solid) { m.userData.solid = m.material; m.material = m.material.clone(); m.material._gjShared = false; m.material.transparent = true; }
        if (v < 1) m.material.opacity = v; else if (m.userData.solid) { m.material.dispose(); m.material = m.userData.solid; m.userData.solid = null; }
      });
    });
  }
  function keepHead(o, t, b) {
    var ce = Math.cos(b[1]), right = new T.Vector3(Math.cos(b[0]), 0, -Math.sin(b[0])), back = new T.Vector3(Math.sin(b[0]) * ce, Math.sin(b[1]), Math.cos(b[0]) * ce);
    var up = new T.Vector3().crossVectors(back, right), height = Math.max(0.25, 1 - S.panel - (S.topF || 0));
    var p = o.headWorld(new T.Vector3()), unit = o.root.scale.x, top = p.y + 0.17 * unit;
    if (o.headG) { _hb.setFromObject(o.headG); if (!_hb.isEmpty()) top = K.clamp(_hb.max.y, p.y + 0.1 * unit, p.y + 0.55 * unit); }
    p.y = top; p.sub(t);
    var span = Math.max(0.1, b[2] - p.dot(back) - 0.13 * unit) * tanF();
    S.frameZoom = Math.min(S.frameZoom, span * height / Math.max(0.01, p.dot(up) + 0.055 * unit), span * S.camera.aspect / (Math.abs(p.dot(right)) + 0.19 * unit));
  }
  function setGoal(t, az, el, dist) { S.goal.t.copy(t); S.goal.az = az; S.goal.el = el; S.goal.dist = dist; }
  function near(a, to) { while (a - to > PI) a -= PI * 2; while (a - to < -PI) a += PI * 2; return a; }
  function unhide() { if (S.povHide) { S.povHide.visible = true; S.povHide = null; } }
  /* force：遊びの最中でも構図を決める（垣間見で見つけた人の顔。lookAt3 が使う） */
  function focus(req, face, force) {
    if (!S.set || S.act && !force) return;
    unhide();
    var c = S.set.cam, fs = S.set.figScale || 1, fd = S.set.focusDist || 5.2, q = parseAt(req), at = q.at, shot = q.shot;
    S.focusFig = S.focusOff = null; S.focusReq = [req, face]; S.faded = null; S.faceFocus = !!(face || shot || q.mate);
    S.frameZoom = 1; viewOffset();
    if (S.set.mark) S.set.mark(at);   /* 後宮の俯瞰：話している殿舎を金の縁で示す（人は屋外に立たせない） */
    if (!at || at === 'wide') { fitWide(true); return; }
    var narrow = S.camera.aspect < 0.8 ? 1.25 : 1, view = S.set.views && S.set.views[at];
    if (view && view.empty && !S.order.some(function (k) { return S.figs[k][0].at === at; })) view = view.empty;
    if (view) {   /* 見どころ（灯・月・垣など）：舞台が決めた構図 */
      S.focusAt = at; setGoal(_v.set(view.t[0], view.t[1], view.t[2]), view.az, view.el, fitDist(view.rh, view.rv));
      if (view.fade) fadeFront(candCam(S.goal.t, view.az, view.el, S.goal.dist), S.goal.dist * view.fade);
      snapCam(); return;
    }
    if (S.figs[at]) {
      var f = S.figs[at][0], k;
      for (k in S.figs) S.figs[k].forEach(function (o) { aimPose(o); o.root.updateMatrixWorld(true); });
      var h = headOf(at, new T.Vector3()), h0 = h.clone(), lie = f.pose === 'lie', ry = near(lie ? f.root.rotation.y : faceDir(f), c.az), d = ry - c.az, sc = f.root.scale.x;
      S.focusAt = at; S.focusFig = at;
      if (shot === 'mae') face = true;
      /* 顔が見える側へ回り込む。地の文の寄りは斜め前から、話し手は正面に近く */
      var pref = face ? ry - K.clamp(d * 0.25, -0.5, 0.5) : Math.abs(d) < 1.9 ? c.az + K.clamp(d * 0.75, -1, 1) : ry - (d > 0 ? 1 : -1) * 0.8;
      if (shot === 'yoko') pref = near(ry + PI * 0.45, c.az) - c.az < c.az - near(ry - PI * 0.45, c.az) ? ry + PI * 0.45 : ry - PI * 0.45;
      if (shot === 'ushiro') pref = ry + PI - (S.set.stage === 'kitayama' ? 0.9 : 0.4);
      var grp = S.figs[at].length > 1, close = (fs < 1.6 || !!face) && !grp && shot !== 'hiki' && shot !== 'ushiro';   /* 遠景の舞台（後宮・北山）は全身の寄り。話し手へは胸から上。何人かの組（上達部など）は皆を収める */
      if (grp) pref = ry - K.clamp(d * 0.25, -0.5, 0.5);
      // 垣の外で覗く源氏は、垣と同じ側から横顔を捉える。
      var peeking = (f.at === 'kaki' || f.at === 'kakiL') && !shot, room = null;
      if (peeking) { pref = f.at === 'kaki' ? 1.55 : -1.55; room = function (p) { return p.z >= f.root.position.z - 0.24; }; }
      /* 寄り：顔が読める胸から上（スマホでも顔が小さくならないよう、以前より詰める） */
      var rv = close ? 0.31 * sc : (fs < 1.6 ? 0.72 : 1.4) * sc, rh = rv * 1.15, t = new T.Vector3(h.x, h.y - (close ? 0.1 : fs < 1.6 ? 0.34 : 0.5) * sc, h.z), see = [h], ids = [at];
      if (grp) {   /* 組の全員の頭のまん中を中心に、左右の広がりぶん引く */
        var gx = 0, gz = 0, gy = 0, gr = 0, gn = S.figs[at].length, heads = S.figs[at].map(function (o) { return o.headWorld(new T.Vector3()); });
        heads.forEach(function (p) { gx += p.x / gn; gy += p.y / gn; gz += p.z / gn; });
        heads.forEach(function (p) { gr = Math.max(gr, Math.sqrt((p.x - gx) * (p.x - gx) + (p.z - gz) * (p.z - gz))); });
        t.set(gx, gy - 0.35 * sc, gz); rh = Math.max(rh, gr + 0.5 * sc); rv = 0.75 * sc; see = heads;
      }
      /* 嬰児を抱く人・抱かれた嬰児：胸の嬰児まで収める */
      if (close && (f.pose === 'hold' || f.held)) { rv = 0.4 * sc; t.y = h.y - (f.held ? 0.06 : 0.17) * sc; rh = rv * 1.15; }
      /* 二人を一枚に：「A+B」の指定、撫でる・撫でられる二人、体が重なるほどそばの二人、臥す人とその枕もとの人 */
      // 立っている人（座る人のそばに来た若紫など）は一人に寄る。撫でる動作の間は二人を残す。
      var solo = close && (f.pose === 'stand' || f.pose === 'run') && !(S.contact && (S.contact.a === at || S.contact.b === at));
      // 元服前の回想では、若宮に寄るときも父帝の顔を画面に残す。
      var courtPair = !shot && at === 'wakamiya' && S.node.stage === 'seiryoden' && S.figs.mikado && S.figs.fujitsubo;
      var mate = q.mate && S.figs[q.mate] ? q.mate : courtPair ? 'mikado' : (close && !shot && !solo ? mateOf(at) : null), mh = mate && headOf(mate, new T.Vector3());
      if (mate) ids.push(mate);
      if (f.held) ids.push(f.held);
      if (mh) {
        var mf = S.figs[mate][0], ml = mf.pose === 'lie', mp = mf.root.position, aa = Math.atan2(mp.x - f.root.position.x, mp.z - f.root.position.z);   /* 向きは体の位置で（礼・泣く姿勢では頭どうしが寄って向きが定まらない） */
        var sep = Math.sqrt((mh.x - h.x) * (mh.x - h.x) + (mh.z - h.z) * (mh.z - h.z)), mry = ml ? mf.root.rotation.y : faceDir(mf);
        if (lie || ml) pref = lie ? mry : ry;                                        /* 臥す人と枕もとの人：臥所ごしに、枕もとの人の正面から */
        else {
          var sx = Math.sin(ry) + Math.sin(mry), sz = Math.cos(ry) + Math.cos(mry), want = sx * sx + sz * sz > 0.35 ? Math.atan2(sx, sz) : c.az, c1 = aa + PI / 2, c2 = aa - PI / 2;
          if (courtPair) want = c.az;   // 向かい合う二人は、舞台の正面に近い側から横顔を捉える
          pref = Math.cos(c1 - want) > Math.cos(c2 - want) ? c1 : c2;
        }
        var top2 = Math.max(lie ? -9 : headTopOf(at, h), ml ? -9 : headTopOf(mate, mh)) + 0.08 * sc, low = Math.min(h.y, mh.y) - (lie || ml ? 0.16 : 0.36) * sc;
        rh = Math.max(0.36 * sc, (lie || ml ? Math.abs(Math.cos(pref) * (mh.x - h.x) - Math.sin(pref) * (mh.z - h.z)) : sep) / 2 + 0.34 * sc); rv = Math.max(0.36 * sc, (top2 - low) / 2);
        t.set((h.x + mh.x) / 2, (top2 + low) / 2, (h.z + mh.z) / 2); see = [h, mh];
      } else if (lie && shot === 'yoko' && mateOf(at)) {   /* 枕もとの人の目から見た、臥す人の顔（枕もとの人は画面に入れない） */
        var near1 = S.figs[mateOf(at)][0]; pref = Math.atan2(near1.root.position.x - h.x, near1.root.position.z - h.z); S.povHide = near1.root; near1.root.visible = false;
        t.set(h.x + Math.sin(ry) * 0.12 * sc, h.y, h.z + Math.cos(ry) * 0.12 * sc); rv = 0.3 * sc; rh = 0.44 * sc; ids.push(mateOf(at));
      } else if (lie) {   /* 臥す人ひとり：低い横顔。胸もとまで */
        var sa = Math.sin(ry), ca = Math.cos(ry), s1 = near(ry + PI / 2, c.az), s2 = near(ry - PI / 2, c.az);
        pref = Math.abs(s1 - c.az) < Math.abs(s2 - c.az) ? s1 : s2;
        t.set(h.x + sa * 0.16 * sc, h.y + 0.03 * sc, h.z + ca * 0.16 * sc); rv = (shot === 'hiki' ? 0.7 : 0.27) * sc; rh = (shot === 'hiki' ? 1 : 0.44) * sc;
        if (shot === 'hiki') { t.x += sa * 0.35 * sc; t.z += ca * 0.35 * sc; t.y += 0.25 * sc; }
      } else {
        /* 冠・烏帽子・髪のいちばん上まで、少し余白を残して収める（下の端はそのまま） */
        var top = headTopOf(at, h) + 0.07 * sc; if (top > t.y + rv) { var bot = t.y - rv; t.y = (top + bot) / 2; rv = (top - bot) / 2; rh = Math.max(rh, rv); }
        if (!close && !grp) see.push(new T.Vector3(h.x, h.y - 0.6 * sc, h.z));   /* 全身の寄り：連れの体に隠れない向きを選ぶ */
        if (close) { var rx = Math.cos(pref), rz = -Math.sin(pref); see.push(new T.Vector3(h.x, h.y - 0.28 * sc, h.z), new T.Vector3(h.x + rx * 0.17 * sc, h.y - 0.22 * sc, h.z + rz * 0.17 * sc), new T.Vector3(h.x - rx * 0.17 * sc, h.y - 0.22 * sc, h.z - rz * 0.17 * sc)); }
      }
      var dist = Math.max(close ? 0.9 : fs < 1.6 ? 1.6 : 4, fitDist(rh, rv)) * narrow;
      // 御簾の内側には奥行きがない。縦画面でも御簾の手前まで引かず、同じ側から顔を捉える。
      if (close && at === 'fujitsubo' && f.at === 'misu' && S.set.x0 != null) {
        dist = Math.min(dist, 1.44 * sc); pref = ry - 1.14; room = function (p) { return p.x < S.set.x0 - 0.06; };
      }
      var one = close && !mh && !lie && !f.held;
      var best = pickCam({ room: room, lie: lie && !mh, back: one ? 0.13 * sc : 0, faces: lie || shot === 'yoko' || shot === 'ushiro' || mh && S.figs[mate][0].pose === 'lie' ? null : mh ? [ry, faceDir(S.figs[mate][0])] : [ry], t: t, see: see, pref: pref, ids: ids, dist: dist, kds: [1, 0.82, 0.66], floor: f.root.position.y, elCost: lie ? 0.3 : 0.22,
        /* 座って話す一人の顔は目の高さに近づけ、眉の影で伏し目になるのを避ける */
        els: lie && !mh ? [0.42, 0.6, 0.8, 1] : lie || mate && S.figs[mate][0].pose === 'lie' ? [0.42, 0.6, 0.8] : one && f.pose === 'sit' ? [0.13, 0.26, 0.4, 0.58] : close ? [0.24, 0.36, 0.5, 0.66] : shot === 'ushiro' ? [0.3, 0.42] : fs < 1.6 ? [0.3, 0.44, 0.6] : [0.42, 0.6, 0.8],
        offs: lie ? [0, 0.18, -0.18, 0.36, -0.36, 0.55, -0.55].concat(mh ? [] : [0.85, -0.85]) : mh ? [0, 0.18, -0.18, 0.36, -0.36, 0.55, -0.55, 0.75, -0.75] : [0, 0.18, -0.18, 0.36, -0.36, 0.55, -0.55, 0.8, -0.8, 1.05, -1.05] });
      setGoal(t, near(best[0], S.cam.az), best[1], best[2]);
      var cc = candCam(t, best[0], best[1], best[2]), keep = 1e9; see.forEach(function (p) { keep = Math.min(keep, cc.at(p)[2]); });
      fadeFront(cc, keep + 0.12 * sc, see.concat(faceSight(cc.pos, ids)));
      S.focusOff = new T.Vector3(t.x - h0.x, t.y - h0.y, t.z - h0.z);   /* 頭から見た目標のずれ（二人を収めるときは二人のあいだ） */
      // 画面上で冠と髪の上端を確認。二人の高低差、手前に並んだ人の遠近差も含める。
      S.figs[at].forEach(function (o) { keepHead(o, t, best); });
      if (mh) keepHead(S.figs[mate][0], t, best);
      viewOffset();
    } else if (S.set.slots[at]) {
      /* その立ち位置に人物がいれば、その人へ寄る（床だけを大写しにしない） */
      var who = S.order.filter(function (k) { return S.figs[k][0].at === at && !S.figs[k][0].held; })[0];
      if (who) { focus(who + (shot ? '@' + shot : '')); return; }
      var s = S.set.slots[at]; S.focusAt = at;
      S.goal.t.set(s[0], (s[3] || 0) + 0.6 * fs, s[1]); S.goal.az = c.az; S.goal.el = 0.5; S.goal.dist = fd * 1.5 * narrow;
    } else { focus('wide'); return; }
    // 節の切替で柱・簾を横切らず、新しい画角から姿勢の追尾を始める。
    snapCam();
  }
  /* 冠・烏帽子・髪のいちばん上（世界の y） */
  var _hb = T ? new T.Box3() : null;
  function headTopOf(id, h) {
    var f = S.figs[id][0], sc = f.root.scale.x || 1;
    if (f.headG) { f.headG.updateMatrixWorld(true); _hb.setFromObject(f.headG); if (!_hb.isEmpty()) return K.clamp(_hb.max.y, h.y + 0.08 * sc, h.y + 0.55 * sc); }
    return h.y + 0.16 * sc;
  }
  function frameIds(ids) {
    unhide();
    var c = S.set.cam, cx = 0, cy = 0, cz = 0, r = 0, sc = 1, n = ids.length;
    ids.forEach(function (k) { var p = headOf(k, _v2); cx += p.x / n; cy += p.y / n; cz += p.z / n; sc = S.figs[k][0].root.scale.x || 1; });
    ids.forEach(function (k) { var p = headOf(k, _v2); r = Math.max(r, Math.sqrt((p.x - cx) * (p.x - cx) + (p.z - cz) * (p.z - cz))); });
    S.focusAt = null; S.focusFig = null; S.focusReq = null; S.faded = null; S.frameZoom = 1; viewOffset();
    /* 頭の上に、矢印の弧と凡例のための余白を残す（目標を上げ、縦にも広めに） */
    S.goal.t.set(cx, cy + 0.12 * sc, cz); S.goal.az = c.az; S.goal.el = 0.5; S.goal.dist = Math.max(3, fitDist(r + 0.6 * sc, 1.15 * sc + r * 0.4)); snapCam();
    fadePeople(candCam(S.goal.t, S.goal.az, S.goal.el, S.goal.dist).pos, ids);
  }
  function applyCam(dt) {
    var c = S.cam, g = S.goal, k = 1 - Math.exp(-dt * 3.2);
    /* 人物に寄っている間は、その人の今の頭の位置へ目標を追う（姿勢の変化・置き直し・高精細版への差し替えのあとも外れない） */
    if (S.focusFig && S.figs[S.focusFig] && S.focusOff) { var hh = headOf(S.focusFig, _v3); if (hh) g.t.copy(hh).add(S.focusOff); }
    c.t.lerp(g.t, k); c.az += (g.az - c.az) * k; c.el += (g.el - c.el) * k; c.dist += (g.dist - c.dist) * k;
    var ce = Math.cos(c.el), cam = S.camera;
    cam.position.set(c.t.x + c.dist * Math.sin(c.az) * ce, c.t.y + c.dist * Math.sin(c.el), c.t.z + c.dist * Math.cos(c.az) * ce);
    cam.lookAt(c.t);
    if (S.fill) {
      S.fill.position.copy(cam.position); S.fill.position.x -= .56*c.dist*Math.cos(c.az); S.fill.position.z += .56*c.dist*Math.sin(c.az); S.fill.position.y += .42*c.dist; S.fill.target.position.copy(c.t);
      var want = (S.focusFig ? 1 : 0.35) * S.fillK * (K.HQ ? 1 : 0.8); S.fill.intensity += (want - S.fill.intensity) * k;
    }
  }

  /* ---------- 粒（花びら・紅葉・雪・雨） ---------- */
  var PCOL = { petals: ['#f6cdd6', '#fbe6ea', '#f0b9c6'], leaves: ['#c2452d', '#d98a3a', '#d9ae45'], snow: ['#ffffff', '#eef2f6'] };
  function makeParticles() {
    var n = S.q !== 'high' ? 70 : 220, g = new T.BufferGeometry();
    var P = S.parts = { n: n, pos: new Float32Array(n * 3), col: new Float32Array(n * 3), vel: new Float32Array(n * 3), life: new Float32Array(n), ph: new Float32Array(n), live: 0, rate: 0, kind: 'petals', until: 0 };
    for (var i = 0; i < n; i++) { P.pos[i * 3 + 1] = -999; P.ph[i] = Math.random() * 6.28; }
    g.setAttribute('position', new T.BufferAttribute(P.pos, 3)); g.setAttribute('color', new T.BufferAttribute(P.col, 3));
    var fs = S.set.figScale || 1;
    P.mat = new T.PointsMaterial({ size: 0.13 * (fs > 1.5 ? 3 : 1), map: K.tex.hira(), vertexColors: true, transparent: true, depthWrite: false, alphaTest: 0.2, fog: false });
    P.obj = new T.Points(g, P.mat); P.obj.frustumCulled = false; P.obj.renderOrder = 8; S.scene.add(P.obj);
    /* 季節のあしらい（庭の見える舞台でひかえめに） */
    var a = { spring: ['petals', 0.5], autumn: ['leaves', 0.35], winter: ['snow', 1.6] }[S.season];
    P.base = a && S.set.amb && !S.set.follow ? a : null;
    if (S.set.stage === 'kokyu' && P.base) P.base = [P.base[0], P.base[1] * 0.6];
    if (S.set.stage === 'kitayama' && P.base) { P.base = [P.base[0], P.base[1] * (S.q === 'low' ? 5 : 6)]; P.mat.size *= 1.7; }   /* 花盛りの山：引きの絵でも、花の散るのが見えるように */
  }
  function spawn(P, i, kind, wide) {
    var a = wide || S.set.amb || { x: 0, z: 0, r: 8, y: 6 }, c = PCOL[kind] || PCOL.petals, col = K.col(c[(Math.random() * c.length) | 0]);
    P.pos[i * 3] = a.x + (Math.random() - 0.5) * 2 * a.r; P.pos[i * 3 + 1] = a.y * (0.6 + Math.random() * 0.5); P.pos[i * 3 + 2] = a.z + (Math.random() - 0.5) * 2 * a.r;
    P.vel[i * 3] = (Math.random() - 0.3) * 0.5; P.vel[i * 3 + 1] = -(kind === 'snow' ? 0.7 : 0.9) - Math.random() * 0.5; P.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
    P.col[i * 3] = col.r; P.col[i * 3 + 1] = col.g; P.col[i * 3 + 2] = col.b; P.life[i] = 12;
  }
  function updateParticles(dt) {
    var P = S.parts; if (!P) return;
    var burst = S.t < P.until, kind = burst ? P.kind : (P.base ? P.base[0] : null), rate = burst ? P.rate : (P.base ? P.base[1] * (S.q === 'low' ? 3 : 8) : 0), i, floor = (S.set.amb && S.set.amb.floor != null) ? S.set.amb.floor : -0.8;
    var area = burst && S.focusAt ? null : null, sc = (S.set.figScale || 1) > 1.5 ? 2.4 : 1;
    P.acc = (P.acc || 0) + rate * dt;
    for (i = 0; i < P.n; i++) {
      if (P.life[i] <= 0) { if (P.acc >= 1 && kind) { P.acc -= 1; spawn(P, i, kind, burst ? { x: S.cam.t.x, z: S.cam.t.z, r: (S.set.amb ? S.set.amb.r : 8), y: (S.set.amb ? S.set.amb.y : 6) } : null); } continue; }
      P.life[i] -= dt;
      var w = S.wind * 5 * sc;
      P.pos[i * 3] += (P.vel[i * 3] + Math.sin(S.t * 1.7 + P.ph[i]) * 0.5 + w) * dt * sc;
      P.pos[i * 3 + 1] += P.vel[i * 3 + 1] * dt * sc;
      P.pos[i * 3 + 2] += (P.vel[i * 3 + 2] + Math.cos(S.t * 1.3 + P.ph[i]) * 0.4) * dt * sc;
      if (P.pos[i * 3 + 1] < floor || P.life[i] <= 0) { P.life[i] = 0; P.pos[i * 3 + 1] = -999; }
    }
    if (P.acc > 3) P.acc = 3;
    P.obj.geometry.attributes.position.needsUpdate = true; P.obj.geometry.attributes.color.needsUpdate = true;
    /* 雨 */
    if (S.rain) {
      var R = S.rain, p = R.pos, a = S.set.amb || { x: 0, z: 0, r: 8, y: 6 }, top = a.y * 1.2;
      for (i = 0; i < R.n; i++) {
        p[i * 6 + 1] -= R.sp * dt; p[i * 6 + 4] -= R.sp * dt; p[i * 6] += S.wind * 6 * dt; p[i * 6 + 3] += S.wind * 6 * dt;
        if (p[i * 6 + 4] < -0.7) { var x = S.cam.t.x + (Math.random() - 0.5) * 2.4 * a.r, z = S.cam.t.z + (Math.random() - 0.5) * 2.4 * a.r, y = top * (0.5 + Math.random()); p[i * 6] = x; p[i * 6 + 1] = y; p[i * 6 + 2] = z; p[i * 6 + 3] = x + 0.05; p[i * 6 + 4] = y - R.len; p[i * 6 + 5] = z; }
      }
      R.obj.geometry.attributes.position.needsUpdate = true;
    }
  }
  function startRain() {
    if (S.rain || !S.scene) return;
    var n = S.q === 'low' ? 90 : 260, fs = (S.set.figScale || 1) > 1.5 ? 3 : 1, R = S.rain = { n: n, pos: new Float32Array(n * 6), sp: 15 * fs, len: 0.7 * fs }, g = new T.BufferGeometry();
    for (var i = 0; i < n; i++) R.pos[i * 6 + 4] = -5 - Math.random() * 3;
    g.setAttribute('position', new T.BufferAttribute(R.pos, 3));
    R.obj = new T.LineSegments(g, new T.LineBasicMaterial({ color: S.L.dark ? 0xb8c4dc : 0x8f9aa6, transparent: true, opacity: 0.55, fog: false }));
    R.obj.frustumCulled = false; R.obj.renderOrder = 9; S.scene.add(R.obj);
  }

  /* 簾を下ろす：巻き上げてある簾（僧坊では庭に面した一列）を、するすると下ろす。場面が替わるまで下りたまま */
  function lowerMisu() {
    var L = S.set.sudare || []; if (!L.length) return;
    L.forEach(function (m, i) { var u = m.userData; if (u.down) return; u.down = true; u.roll = false; u.vis = 1; m.visible = true; m.scale.y = 1; u.wait = i * 0.12; });
    (S.set.occ || []).forEach(function (o) { if (o.fade && o.fade.userData.down) { o.bot = -0.1; o.fade = null; } });
    S.faded = (S.faded || []).filter(function (o) { return !o.userData.down; });
  }
  function updateMisu(dt) {
    (S.set.sudare || []).forEach(function (m) {
      var u = m.userData; if (!u.down || u.bottom <= u.floor) return;
      if ((u.wait -= dt) > 0) return;
      u.sp = Math.min(1.15, (u.sp || 0.25) + dt * 0.9); u.bottom = Math.max(u.floor, u.bottom - u.sp * dt); SETS.hangMisu(m, u.bottom);
    });
  }

  /* ---------- 効果 ---------- */
  function fx(name) {
    if (!S.scene) return;
    var P = S.parts;
    if (name === 'shake') S.shake = 0.55;
    else if (name === 'petals' || name === 'leaves') { P.kind = name; P.rate = S.q === 'low' ? 14 : 40; P.until = S.t + 7; }
    else if (name === 'rain') { startRain(); S.veil.classList.add('gj3-rainy'); }
    else if (name === 'mist') { S.mistOn = 1; S.veil.classList.add('gj3-misty'); }
    else if (name === 'misu') lowerMisu();
    else if (name === 'dim') { S.dimOn = 1; S.veil.classList.add('gj3-dim'); }
    else if (name === 'flash') { S.veil.classList.remove('gj3-flash'); void S.veil.offsetWidth; S.veil.classList.add('gj3-flash'); }
    else if (name === 'wind') { S.windT = 5; if (P && S.season !== 'summer') { P.kind = S.season === 'spring' ? 'petals' : S.season === 'winter' ? 'snow' : 'leaves'; P.rate = S.q === 'low' ? 10 : 26; P.until = S.t + 5; } }
    else if (name === 'clear' || name == null) {
      S.mistOn = 0; S.dimOn = 0; S.windT = 0; S.veil.className = 'gj3-veil'; if (P) P.until = 0;
      if (S.rain) { S.scene.remove(S.rain.obj); S.rain.obj.geometry.dispose(); S.rain.obj.material.dispose(); S.rain = null; }
    }
  }

  /* ---------- 敬意の矢印（SVG。色と凡例は stage3d.css） ---------- */
  function inView(id) { S.camera.updateMatrixWorld(); var p = anchorOf(id, new T.Vector3()); return !!p && p[2] <= 1 && p[0] > 10 && p[0] < S.w - 10 && p[1] > (S.topF || 0) * S.h && p[1] < S.h * (1 - (S.panel || 0)); }
  function arrows(list) {
    S.arrowList = list && list.length ? list.slice() : null;
    if (!S.svg) return;
    while (S.svg.firstChild) S.svg.removeChild(S.svg.firstChild);
    S.arrowEls = [];
    Object.keys(S.away || {}).forEach(function (k) { S.wrap.removeChild(S.away[k]); }); S.away = {};
    S.legend.hidden = !S.arrowList; S.legend.innerHTML = '';
    if (!S.arrowList) return;
    var seen = {}, NS = 'http://www.w3.org/2000/svg';
    S.arrowList.forEach(function (a, i) {
      var kind = KEIGO[a.kind] ? a.kind : 'sonkei', g = doc.createElementNS(NS, 'g'); g.setAttribute('class', 'gj3-arrow gj3-arrow-' + kind);
      var halo = doc.createElementNS(NS, 'path'); halo.setAttribute('class', 'gj3-arrow-halo');
      var p = doc.createElementNS(NS, 'path'); p.setAttribute('class', 'gj3-arrow-line');
      var hd = doc.createElementNS(NS, 'path'); hd.setAttribute('class', 'gj3-arrow-head');
      var tx = doc.createElementNS(NS, 'text'); tx.setAttribute('class', 'gj3-arrow-text'); tx.textContent = KEIGO[kind];
      g.appendChild(halo); g.appendChild(p); g.appendChild(hd); g.appendChild(tx); S.svg.appendChild(g);
      S.arrowEls.push({ a: a, g: g, halo: halo, p: p, hd: hd, tx: tx, i: i });
      if (!seen[kind]) { seen[kind] = 1; var li = div('gj3-legend-item gj3-legend-' + kind, S.legend, 'span'); li.innerHTML = '<i></i>' + KEIGO[kind] + '語'; }
    });
    if (S.arrowList.some(function (a) { return a.from === 'kataribe'; })) { var n = div('gj3-legend-item gj3-legend-note', S.legend, 'span'); n.textContent = '左上から＝語り手（作者）'; }
    /* 敬意の両端のうち、この場面にいない人：画面の左の端に札を立て、矢印をその札に結ぶ（凡例だけにしない） */
    S.arrowList.forEach(function (a) { [a.from, a.to].forEach(function (k) {
      if (!k || k === 'kataribe' || S.figs[k] || S.away[k] || S.w < 600) return;   /* スマホ縦では、札も凡例も人物の顔に重なるので出さない */
      var c = G.chars && G.chars[k], e = S.away[k] = div('gj3-away', S.wrap); e.setAttribute('aria-hidden', 'true'); e.innerHTML = '<b></b><small>（ここにいない）</small>'; e.firstChild.textContent = c ? c.name : k;
    }); });
    /* 矢印の両端の人物が皆、画面に収まり、頭の上に弧を描く余白が残る構図へ。一人だけのときは、いまの画面の外にいる場合だけ動かす */
    var ids = []; S.arrowList.forEach(function (a) { [a.from, a.to].forEach(function (k) { if (k && S.figs[k] && ids.indexOf(k) < 0) ids.push(k); }); });
    if (S.set && !S.act && (ids.length > 1 || ids.length === 1 && !inView(ids[0]))) frameIds(ids);
  }
  function scr(v) { v.project(S.camera); return [(v.x + 1) / 2 * S.w, (1 - v.y) / 2 * S.h, v.z]; }
  /* 矢印は人物の頭の上を通す（顔・髪・装束を横切らない）。両端は冠・髪のいちばん上の少し上、
   * 弧はあいだにいる人の頭より高く、上の帯より下。語り手（作者）からの矢印は、左上から弧を描いて頭の上へ降りる */
  function anchorOf(id, v) {
    var l = S.figs[id]; if (!l) return null;
    var h = headOf(id, v); if (!h) return null;
    var f = l[0], sc = f.root.scale.x || 1; h.y = (f.held ? h.y + 0.1 * sc : headTopOf(f.held || id, h)) + 0.05 * sc;
    var p = scr(h); p[1] -= 8; return p;
  }
  /* 三次曲線 q=[x0,y0,c1x,c1y,c2x,c2y,x1,y1] に、矢印の線・先・種類の名を置く */
  function curve(e, q, yTop) {
    var x0 = q[0], y0 = q[1], c1x = q[2], c1y = q[3], c2x = q[4], c2y = q[5], x1 = q[6], y1 = q[7];
    var d = 'M' + x0.toFixed(1) + ' ' + y0.toFixed(1) + ' C' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) + ' ' + c2x.toFixed(1) + ' ' + c2y.toFixed(1) + ' ' + x1.toFixed(1) + ' ' + y1.toFixed(1);
    e.p.setAttribute('d', d); e.halo.setAttribute('d', d);
    var hx = x1 - c2x, hy = y1 - c2y, hl = Math.sqrt(hx * hx + hy * hy) || 1; hx /= hl; hy /= hl;
    var s = 10, px = -hy, py = hx, tx = x1 + hx * s, ty = y1 + hy * s;
    e.hd.setAttribute('d', 'M' + tx.toFixed(1) + ' ' + ty.toFixed(1) + ' L' + (x1 + px * s * 0.6).toFixed(1) + ' ' + (y1 + py * s * 0.6).toFixed(1) + ' L' + (x1 - px * s * 0.6).toFixed(1) + ' ' + (y1 - py * s * 0.6).toFixed(1) + 'Z');
    var mx = 0.125 * x0 + 0.375 * c1x + 0.375 * c2x + 0.125 * x1, my = 0.125 * y0 + 0.375 * c1y + 0.375 * c2y + 0.125 * y1;
    e.tx.setAttribute('x', mx.toFixed(1)); e.tx.setAttribute('y', Math.max(yTop + 4, my - 8).toFixed(1));
  }
  /* 凡例は、見えている矢印があるときだけ。スマホ縦では人物の顔に重なるので出さない（窓の中に同じ図がある） */
  function updateArrows() {
    if (!S.arrowEls || !S.arrowEls.length) return;
    placeArrows();
    S.legend.hidden = S.w < 600 || !S.arrowEls.some(function (e) { return e.g.style.display !== 'none'; });
  }
  function placeArrows() {
    var yTop = (S.topF || 0) * S.h + 16, nOut = 0, per = {}, cnt = {};
    if (S.legend && !S.legend.hidden && S.legend.offsetHeight) yTop = Math.max(yTop, S.legend.offsetTop + S.legend.offsetHeight + 10);
    var ay = yTop + 34; Object.keys(S.away).forEach(function (k) { var el = S.away[k]; el.style.top = ay + 'px'; ay += el.offsetHeight + 26; });
    S.arrowEls.forEach(function (e) { cnt[e.a.to] = (cnt[e.a.to] || 0) + 1; });
    var tops = S.order.map(function (k) { return S.figs[k][0].held ? null : anchorOf(k, new T.Vector3()); }).filter(function (p) { return p && p[2] <= 1; });
    S.arrowEls.forEach(function (e) {
      var to = S.away[e.a.to], fr = S.away[e.a.from], ty0;
      if (to) {   /* 札へ：語り手からは左上から札の左の端へ、人からは頭の上から札の右の端へ */
        ty0 = to.offsetTop + to.offsetHeight / 2;
        var F0 = e.a.from !== 'kataribe' && anchorOf(e.a.from, _v), l0 = to.offsetLeft, r0 = l0 + to.offsetWidth;
        e.g.style.display = '';
        if (F0 && F0[2] <= 1) curve(e, [F0[0], F0[1], F0[0], ty0, (F0[0] + r0) / 2, ty0, r0 + 13, ty0], yTop);
        else curve(e, [l0 * 0.24, yTop - 8, l0 * 0.24, ty0, l0 * 0.5, ty0, l0 - 13, ty0], yTop);
        return;
      }
      var B = anchorOf(e.a.to, _v), A, i;
      if (!B || B[2] > 1 || B[0] < 0 || B[0] > S.w || B[1] < 0 || B[1] > S.h) { e.g.style.display = 'none'; return; }
      var k = per[e.a.to] = (per[e.a.to] || 0) + 1; B[0] += (k - 1 - (cnt[e.a.to] - 1) / 2) * 16;
      var from = e.a.from !== 'kataribe' && anchorOf(e.a.from, _v2);
      if (e.a.from !== 'kataribe' && !from && !fr) { e.g.style.display = 'none'; return; }
      B[1] = Math.max(B[1], yTop + 30);   /* 纓（冠の尾）が高く立つ人でも、矢の先を凡例の下に隠さない */
      if (from && from[2] <= 1) A = from;
      else if (fr) { ty0 = fr.offsetTop + fr.offsetHeight / 2; A = [fr.offsetLeft + fr.offsetWidth + 4, ty0]; curve(e, [A[0], A[1], (A[0] + B[0]) / 2, A[1], B[0], Math.min(A[1], B[1] - 40), B[0], B[1] - 12], yTop); e.g.style.display = ''; return; }
      else { A = [K.clamp(B[0] - 150 - nOut * 40, 24, S.w - 24), yTop + 6]; if (Math.abs(A[0] - B[0]) < 60) A[0] = K.clamp(B[0] + 150, 24, S.w - 24); nOut++; from = null; }
      var dx = B[0] - A[0], L = Math.sqrt(dx * dx + (B[1] - A[1]) * (B[1] - A[1]));
      if (L < 12) { e.g.style.display = 'none'; return; }
      e.g.style.display = '';
      /* 弧の頂：両端の高い方よりさらに上。あいだに立つ人の頭の上も越える */
      var lo = Math.min(A[0], B[0]), hi = Math.max(A[0], B[0]), peak = Math.min(A[1], B[1]) - Math.max(34, Math.abs(dx) * 0.22);
      for (i = 0; i < tops.length; i++) if (tops[i][0] > lo + 10 && tops[i][0] < hi - 10) peak = Math.min(peak, tops[i][1] - 22);
      peak = Math.max(yTop, peak);
      var c1x, c1y, c2x, c2y;
      if (from) { var ctl = Math.max(yTop - 24, Math.min(A[1], B[1]) - (Math.min(A[1], B[1]) - peak) / 0.75); c1x = A[0]; c1y = ctl; c2x = B[0]; c2y = ctl; }
      else { c1x = A[0] + dx * 0.6; c1y = A[1]; c2x = B[0]; c2y = Math.min(A[1], B[1] - 30); }
      var x0 = A[0], y0 = A[1] + (from ? -4 : 0), x1 = B[0], y1 = B[1] - 12;
      curve(e, [x0, y0, c1x, c1y, c2x, c2y, x1, y1], yTop);
    });
  }

  /* ---------- 毎フレーム ---------- */
  function frame(now) {
    if (!S.running) return;
    S.raf = root.requestAnimationFrame(frame);
    /* 表紙・目次などの紙で覆われている間（2）は描かない。帳面・設定が重なっている間（1）は、場面を組み直したときの数コマだけ描いて止める */
    var cover = S.opts.covered ? S.opts.covered() : 0;
    if (cover === 2 || cover === 1 && !S.fresh) { S.last = 0; if (S.slow) S.slow.calm(); return; }
    if (S.hold || S.hidden || S.off || S.lost || !S.scene || !S.wrap.offsetParent && root.getComputedStyle(S.wrap).position !== 'fixed' && !S.wrap.offsetWidth) { S.last = 0; return; }
    var elapsed = S.last ? (now - S.last) / 1000 : 0.016;
    if (S.last && S.slow && !S.act) S.slow.frame(now, elapsed);
    S.last = now; if (S.fresh) S.fresh--;
    draw(Math.min(0.05, elapsed), elapsed);
  }
  function draw(dt, elapsed) {
    var t0 = root.performance ? performance.now() : 0, k, set = S.set;
    S.t += dt; var t = S.t;
    if (S.windT > 0) S.windT -= dt;
    S.wind += ((S.windT > 0 ? 1 : 0) - S.wind) * (1 - Math.exp(-dt * 2));
    for (k in S.figs) S.figs[k].forEach(function (f) { f.update(dt, t); if (f.lod) f.lod(S.camera.position); });
    if (!S.act) updateMisu(dt);
    var wa = 1 + S.wind * 9;
    (set.sway || []).forEach(function (s) {
      var wave = Math.sin(t * (0.8 + S.wind * 2.2) + s.ph);
      // 几帳の帷は支柱の手前に垂れる。強風時も裾が奥へ回り込まないよう、前方にだけ揺らす。
      if (s.frontOnly) s.o.rotation.x = -s.amp * ((1 + wave) * 0.5 * wa + S.wind * 4);
      else s.o.rotation[s.ax] = wave * s.amp * wa + S.wind * s.amp * (s.ax === 'x' ? 4 : 3);
    });
    (set.drift || []).forEach(function (d) { d.o.position.x = d.x + Math.sin(t * d.sp * (set.outdoor ? 1.5 : 0.5) + d.x) * (set.outdoor ? 7 : 2.5); d.o.material.opacity = 0.8; });
    (set.lamps || []).forEach(function (l) { var fl = 0.9 + Math.sin(t * 11 + l.x) * 0.06 + Math.sin(t * 23) * 0.04; l.s.scale.set(0.7 * fl * (l.k || 1), 0.7 * fl * (l.k || 1), 1); if (l.light) l.light.intensity = S.L.lamp * fl; });
    if (S.act && S.act.frame) S.act.frame(dt, t, elapsed === undefined ? dt : elapsed); else applyCam(dt);
    updateFades(dt);
    if (S.shake > 0) { S.shake -= dt; var a = S.shake * 0.16 * (set.figScale || 1); S.camera.position.x += Math.sin(t * 61) * a; S.camera.position.y += Math.cos(t * 53) * a * 0.7; }
    /* 話し手の光の輪 */
    var sp = S.speaker && S.figs[S.speaker] && S.figs[S.speaker][0], rm = S.ring.material;
    rm.opacity += ((sp ? 0.62 : 0) - rm.opacity) * (1 - Math.exp(-dt * 5));
    if (sp) { var fs = set.figScale || 1; S.ring.position.set(sp.root.position.x, sp.root.position.y + 0.03, sp.root.position.z); S.ring.scale.set(3.3 * fs, 1, 3.3 * fs); }
    S.ring.visible = rm.opacity > 0.01;
    /* 霞 */
    var fogFar = S.mistOn ? 60 * Math.max(1, (set.figScale || 1)) + S.cam.dist : Math.max(240, S.cam.dist * 2.6);
    S.scene.fog.far += (fogFar - S.scene.fog.far) * (1 - Math.exp(-dt * 1.5)); S.scene.fog.near = S.mistOn ? S.cam.dist * 0.55 : Math.max(60, S.cam.dist * 1.1); // 縦持ちの俯瞰（引きが遠い）で全体がかすまないように
    updateParticles(dt);
    S.renderer.render(S.scene, S.camera);
    updateArrows();
    S.ms = root.performance ? performance.now() - t0 : 0;
  }

  /* ---------- 遊び（wataru・kaimami） ---------- */
  function stopActivity() {
    var a = S.act; if (!a) return;
    S.act = null; a.dead = true;
    if (a.cleanup) a.cleanup();
    if (S.ui) S.ui.innerHTML = '';
    if (S.wrap) S.wrap.classList.remove('gj3-playing');
    S.fovOver = 0;
  }
  function activity(kind, cfg, cb) {
    stopActivity();
    cfg = cfg || {}; cb = cb || {};
    var A = G.S3A && G.S3A[kind], act = { dead: false, kind: kind };
    var back = S.node;
    function finish(result) {
      if (act.dead) return;
      stopActivity();
      if (back && S.el) { load(back); }
      resize();
      if (cb.done) cb.done(result);
    }
    if (!A || !S.el) { root.setTimeout(function () { if (!act.dead) { act.dead = true; if (cb.done) cb.done({ ok: true, skipped: true, kind: kind }); } }, 0); return { stop: function () { act.dead = true; } }; }
    S.act = act; S.wrap.classList.add('gj3-playing');
    try { A(ctx, act, cfg, cb, finish); }
    catch (e) { root.console && console.error('[Stage3D] activity', e); finish({ ok: true, skipped: true, kind: kind, error: String(e) }); }
    return { stop: function () { if (S.act === act) { stopActivity(); if (back && S.el) load(back); resize(); } else act.dead = true; } };
  }
  /* 垣間見：見つけた人の顔がよく見える所を求める（カメラは遊びの側が動かす）。手前の柱・簾は消す。id なしで元へ戻す */
  function lookAt3(id) {
    if (!id || !S.figs[id]) { S.faded = null; return null; }
    focus(id, true, true);
    var g = S.goal, d = g.dist * 1.35 / Math.min(1, S.frameZoom || 1); S.frameZoom = 1; viewOffset(); S.focusFig = S.focusAt = null;
    var cam = candCam(g.t, g.az, g.el, d);
    fadePeople(cam.pos, [id]);
    return { id: id, t: g.t.clone(), p: cam.pos };
  }
  /* 遊びの部品に渡す手がかり */
  var ctx = { S: S, load: load, addFig: addFig, resize: resize, div: div, scr: scr, headOf: headOf, lookAt3: lookAt3, fadePeople: fadePeople, LIGHTS: LIGHTS, fx: fx,
    say: function (cb, m) { if (!m) return Promise.resolve(); try { return Promise.resolve(cb && cb.say ? cb.say(typeof m === 'string' ? { x: m } : m) : null); } catch (e) { return Promise.resolve(); } } };

  /* 確認用：1 コマ描いて、明るさのばらつきと描画時間を返す（tests/stage-smoke.cjs が使う） */
  function probe() {
    if (!S.scene) return null;
    var t0 = performance.now(); draw(0.016); var ms = performance.now() - t0;
    var gl = S.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, n = 24, px = new Uint8Array(4), i, j, sum = 0, sq = 0, c = 0, mn = 255, mx = 0;
    for (j = 1; j < n; j++) for (i = 1; i < n; i++) {
      gl.readPixels((w * i / n) | 0, (h * j / n) | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      var l = (px[0] * 2 + px[1] * 3 + px[2]) / 6; sum += l; sq += l * l; c++; if (l < mn) mn = l; if (l > mx) mx = l;
    }
    var info = S.renderer.info;
    return { ms: ms, mean: sum / c, sd: Math.sqrt(Math.max(0, sq / c - sum * sum / c / c)), min: mn, max: mx, calls: info.render.calls, tris: info.render.triangles, geos: info.memory.geometries, texs: info.memory.textures, figs: S.order.length };
  }

  /* 確認用：カメラを目標へ寄せきって（動きの途中を飛ばして）1 コマ描く（tools/walkthrough.cjs が使う） */
  function settle(n) {
    if (!S.scene || S.act) return;
    n = n || 40;
    for (var i = 0; i < n; i++) { S.t += 0.05; for (var k in S.figs) S.figs[k].forEach(function (f) { f.update(0.05, S.t); }); }
    if (S.focusFig && S.figs[S.focusFig] && S.focusOff) { var hh = headOf(S.focusFig, _v3); if (hh) S.goal.t.copy(hh).add(S.focusOff); }
    if (S.settleHook) S.settleHook(); else snapCam();
    updateFades(9); for (i = 0; i < 90; i++) updateMisu(0.05);
    draw(0.016);
  }
  /* 確認用：いまの構図の診断。主な人物（寄り先・話し手）の画面上の箱、見える範囲（文字の窓などを除く）、
   * 主な人物の手前を遮る物の割合、画面の手前を大きくふさぐ物の割合 */
  function shown(o) { for (; o; o = o.parent) if (!o.visible) return false; return true; }
  function frameReport() {
    if (!S.scene || !S.set) return null;
    var cam = S.camera, box = new T.Box3(), v = new T.Vector3(), rc = new T.Raycaster(), out = { figs: [] }; rc.camera = cam;
    cam.updateMatrixWorld(true);
    var sr = S.safeRect ? S.safeRect() : { x0: 0, y0: 0, x1: S.w, y1: S.h * (1 - S.panel) };
    out.safe = sr; out.w = S.w; out.h = S.h;
    function sbox(o) {
      box.setFromObject(o); if (box.isEmpty()) return null;
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, i;
      for (i = 0; i < 8; i++) { v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z); var p = scr(v); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      return [x0, y0, x1, y1];
    }
    var subj = S.focusFig || S.speaker;
    S.order.forEach(function (k) {
      var f = S.figs[k][0]; if (f.held) return;
      f.root.updateMatrixWorld(true);
      var b = sbox(f.root), hb = f.headG ? sbox(f.headG) : null, hw = f.headWorld(new T.Vector3()), hp = scr(hw.clone());
      out.figs.push({ id: k, pose: f.pose, box: b, head: hb, hp: hp, subj: k === subj });
    });
    out.subj = subj || null; out.mode = S.focusFig ? 'fig' : S.focusAt ? 'slot' : 'wide';
    var setObjs = [S.set.g];
    /* 主な人物の頭と胸のあたりの 9 点へ、カメラから線を引いて、人物より手前で舞台の物に当たる割合 */
    if (subj && S.figs[subj]) {
      var f = S.figs[subj][0], h = f.headWorld(new T.Vector3()), sc = f.root.scale.x, blk = 0, n = 0;
      [[0, 0.04], [0, -0.12], [0, -0.3], [-0.12, -0.2], [0.12, -0.2], [-0.07, 0.02], [0.07, 0.02], [-0.18, -0.36], [0.18, -0.36]].forEach(function (o) {
        var p = new T.Vector3(o[0] * sc, o[1] * sc, 0).applyQuaternion(cam.quaternion).add(h), d = p.clone().sub(cam.position), L = d.length();
        rc.set(cam.position, d.normalize()); rc.far = L - 0.12 * sc;
        var hit = rc.intersectObjects(setObjs, true).filter(function (x) { return shown(x.object) && !(x.object.material && x.object.material.opacity < 0.3); })[0];
        n++; if (hit) blk++;
      });
      out.occl = blk / n;
    }
    /* 画面（見える範囲）の 7×7 点のうち、カメラのすぐ手前（目標までの 45% より近く）で物に当たる割合 */
    var near = 0, tot = 0, lim = S.cam.dist * 0.45, i, j;
    for (j = 0; j < 7; j++) for (i = 0; i < 7; i++) {
      var sx = sr.x0 + (sr.x1 - sr.x0) * (i + 0.5) / 7, sy = sr.y0 + (sr.y1 - sr.y0) * (j + 0.5) / 7;
      v.set(sx / S.w * 2 - 1, -(sy / S.h * 2 - 1), 0.5); rc.setFromCamera(v, cam); rc.far = lim;
      tot++; if (rc.intersectObjects(setObjs, true).some(function (x) { return shown(x.object) && x.object.isMesh && !x.object.material.transparent; })) near++;
    }
    out.near = near / tot;
    out.cam = { az: S.cam.az, el: S.cam.el, dist: S.cam.dist };
    return out;
  }

  G.Stage3D = {
    supported: supported, mount: mount, unmount: unmount, resize: resize, setQuality: setQuality, setPanel: setPanel, questionRoom: questionRoom, warm: warm,
    setScene: setScene, focus: focusNode, speak: speak, pose: pose, fx: fx, arrows: arrows, activity: activity,
    _probe: probe, _state: S, _settle: settle, _frame: frameReport, _slowWatch: slowWatch
  };
})(typeof window !== 'undefined' ? window : globalThis);
