/* 絵巻モード（GENJI.Stage2D）—— WebGL が無くても動く、軽い代役の舞台。
 * 舞台ごとの色面の背景（SVG）に、人物を「襲の色の人形」（seal の一字つき）で立ち位置に並べる。
 * API は docs/CONTRACT.md の「舞台 API」と同じ形（3D と差し替えられる）。
 * 画面は 160×100 の絵巻の一コマ（.gj-s2-box）。操作のボタンはコマの下（文字の窓と重ならない位置）に出す。 */
(function (root) {
  'use strict';
  var G = root.GENJI = root.GENJI || {};
  var NS = 'http://www.w3.org/2000/svg';
  var W = 160, H = 100;

  /* ---------- 立ち位置（吹抜屋台の床の上。x,y は絵の座標） ---------- */
  var SLOT = {
    kami: [80, 36], kamiL: [54, 38], kamiR: [106, 38],
    naka: [78, 54], nakaL: [50, 56], nakaR: [106, 56],
    shimo: [74, 73], shimoL: [46, 75], shimoR: [102, 75],
    sunoko: [128, 82], niwa: [146, 92], misu: [32, 34], to: [136, 52]
  };
  var STAGE_SLOT = {
    kokyu: { seiryoden: [40, 76], kokiden: [42, 44], kiritsubo: [128, 26], michi1: [108, 36], michi2: [88, 50], michi3: [64, 64] },
    watadono: { oku: [99, 31], temae: [60, 78] },
    iwaya: { kami: [92, 44], naka: [74, 66], nakaL: [48, 66], nakaR: [104, 66], sunoko: [30, 78], to: [26, 70], niwa: [20, 88] },
    kitayama: { takami: [112, 34], sakamichi: [72, 66], iwaya: [40, 40] },
    soubou: { kaki: [80, 93], kakiL: [50, 93], kakiR: [110, 93], jibutsu: [40, 38], kamiR: [94, 40], naka: [104, 55], shimo: [114, 75] }   // kamiR：尼君（kami）のすぐそば
  };
  /* 道のりの札に出す名（立ち位置の内部名を画面に出さない）。殿舎と同じ名の立ち位置は、舞台の名を使う */
  var SLOT_NAME = { temae: 'こちら', oku: '奥の戸口', michi1: '桐壺寄りの渡殿', michi2: '中ほどの渡殿', michi3: '清涼殿寄りの渡殿',
    kami: '上座', kamiL: '上座', kamiR: '上座', naka: '部屋の中央', nakaL: '部屋の中央', nakaR: '部屋の中央', shimo: '下座', shimoL: '下座', shimoR: '下座',
    sunoko: '簀子', niwa: '庭', misu: '御簾の内', to: '戸口', takami: '高み', sakamichi: '坂道', kaki: '垣の外', kakiL: '垣の外', kakiR: '垣の外', jibutsu: '持仏の前' };
  /* 後宮の図の上の道（絵に描いた廊のとおりに歩く。kiritsubo から seiryoden へ） */
  var ROAD = [[126, 35], [108, 37], [88, 51], [64, 65], [50, 74]];
  var AUTO = ['naka', 'nakaL', 'nakaR', 'kami', 'shimo', 'kamiL', 'kamiR', 'shimoL', 'shimoR', 'sunoko', 'to', 'misu', 'niwa'];
  var KEIGO = { sonkei: ['尊敬', '#6a3d8f'], kenjo: ['謙譲', '#2f5d8c'], teinei: ['丁寧', '#4a7a32'] };   // UI の凡例・3D の矢印と同じ系統
  var LIGHT = { dawn: ['#f3c9c2', .16], day: ['#fff', 0], dusk: ['#d9783a', .24], night: ['#141a3a', .3], moon: ['#1c2550', .3] };
  var SKY = { dawn: ['#f6d8cf', '#f7ecd6'], day: ['#dfe9ea', '#f5efdc'], dusk: ['#e9a56c', '#f2dcb4'], night: ['#1a2040', '#3a3f5e'], moon: ['#222a52', '#59608a'] };

  var S = { el: null, wrap: null, svg: null, layer: {}, ctl: null, scene: null, stage: null, cast: {}, order: [], act: null, fxT: null };

  function esc(s) { return G.esc ? G.esc(s) : String(s == null ? '' : s); }
  function reduced() { try { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
  function charOf(id) { return (G.chars && G.chars[id]) || { name: id, seal: String(id || '?').charAt(0) }; }
  function slotXY(stage, at) {
    var st = STAGE_SLOT[stage] || {};
    return st[at] || SLOT[at] || null;
  }

  /* 見どころ（stage-spec の views）：灯・月 */
  var VIEW = { akari: [24, 36], tsuki: [134, 20] };
  function parseAt(at) { var m = /^([^@+]+)(?:\+([^@]+))?(?:@(.+))?$/.exec(at || '') || []; return { at: m[1] || null, mate: m[2] || null }; }

  /* ---------- 人形（襲の色の重なり＋印の一字）。原点は裾の中央 ---------- */
  function mound(w, h, fill, extra) {
    return '<path d="M' + (-w) + ' 0 Q' + (-w * .92) + ' ' + (-h * .78) + ' 0 ' + (-h) + ' Q' + (w * .92) + ' ' + (-h * .78) + ' ' + w + ' 0 Z" fill="' + fill + '"' + (extra || '') + '/>';
  }
  /* 額から頬へかかる髪（尼は頭巾） */
  function frontHair(kind, hy) {
    return kind === 'ama' ? '<path d="M-2.6 ' + (hy - .6) + ' Q0 ' + (hy - 4) + ' 2.6 ' + (hy - .6) + ' L3 ' + (hy + 3) + ' L-3 ' + (hy + 3) + ' Z" fill="#4a4648"/>' :
      '<path d="M-2.7 ' + (hy - .5) + ' Q0 ' + (hy - 4.2) + ' 2.7 ' + (hy - .5) + ' Q3.4 ' + (hy + 2.6) + ' 2.6 ' + (hy + 4) + ' L2 ' + (hy + .4) + ' L-2 ' + (hy + .4) + ' L-2.6 ' + (hy + 4) + ' Q-3.4 ' + (hy + 2.6) + ' -2.7 ' + (hy - .5) + ' Z" fill="#17131a"/>';
  }
  function dollInner(id, pose, dir) {
    var c = charOf(id), look = c.look || { kind: 'juni', colors: ['#b9a7c9', '#e6dcee', '#f6f2f8'] };
    if (S.age && S.age[id] && S.age[id] !== look.kind) look = { kind: S.age[id], colors: look.colors };   /* 場面での年ごろ（cast の age） */
    var col = look.colors && look.colors.length ? look.colors : ['#b9a7c9'];
    var kind = look.kind || 'juni', k = '', i;
    var female = /juni|kouchiki|shojo|ama/.test(kind), small = { shojo: .8, warawa: .68, chigo: .5 }[kind] || 1;
    if (pose === 'bow') return bowInner(c, kind, col, female, small, dir);
    if (pose === 'lie') return '<g class="gj-s2-body gj-s2-lie" transform="scale(' + small + ')">' + lieInner(c, kind, col, female) + '</g>';
    var standing = pose === 'stand' || pose === 'run' || pose === 'peek';
    var hy = female ? -11 : -13;            // 頭の高さ
    var ink = ' stroke="rgba(38,22,30,.55)" stroke-width=".22" stroke-linejoin="round"';
    var top = hy; if (pose === 'utsumuku') hy += 2.4;   // うつむくと、垂髪の付け根も頭といっしょに下がる
    if (female) {
      // 長い垂髪：衣の後ろから床まで流れる（尼は肩までの尼削ぎ、少女は扇のように広がる）
      if (kind === 'ama') k += '<path d="M-3.2 ' + (hy - .6) + ' Q-4.6 ' + (hy + 4) + ' -4.2 ' + (hy + 6.4) + ' L4.2 ' + (hy + 6.4) + ' Q4.6 ' + (hy + 4) + ' 3.2 ' + (hy - .6) + ' Z" fill="#3f3b3e"/>';
      else if (kind === 'shojo') k += '<path d="M-2.8 ' + (hy - .6) + ' Q-6.4 ' + (hy + 4) + ' -6 ' + (hy + 8.4) + ' Q0 ' + (hy + 10) + ' 6 ' + (hy + 8.4) + ' Q6.4 ' + (hy + 4) + ' 2.8 ' + (hy - .6) + ' Z" fill="#1b1519"/>';
      else k += '<path d="M-2.9 ' + (hy - .6) + ' Q-5.6 ' + (hy + 5) + ' -6.4 -.4 L-1 -.2 Q-1.4 -3 -.6 ' + (hy + 3) + ' L.6 ' + (hy + 3) + ' Q1.4 -3 1 -.2 L6.6 -.4 Q5.6 ' + (hy + 5) + ' 2.9 ' + (hy - .6) + ' Z" fill="#141015"/>';
      hy = top;
      // 裳（十二単の後ろに引く白い裳）
      if (kind === 'juni') k += '<path d="M2 -5 Q8 -4 13 -.6 Q9 .8 4 .4 Z" fill="#f6f2ea" opacity=".9"' + ink + '/><path d="M5 -3.4 Q8.6 -2.4 11 -.8" stroke="#c9b07a" stroke-width=".3" fill="none"/>';
      // 女房装束：裾に襲の色がのぞく。外の色から重ねる
      for (i = col.length - 1; i >= 1; i--) k += mound(7.4 + i * 1.6, 8.4 - i * .45, col[i], i === col.length - 1 ? ink : '');
      k += mound(7.4, 9.4, col[0], ink) + mound(7.4, 9.4, 'url(#gj-s2-shade)');
      // 袖：左右に重ねの色の口
      [-1, 1].forEach(function (sd) {
        var x = sd * 5.4;
        for (var j = Math.min(col.length, 3) - 1; j >= 0; j--) k += '<ellipse cx="' + (x + sd * j * .5) + '" cy="' + (-3.6 + j * .25) + '" rx="' + (3.2 + j * .45) + '" ry="' + (2.1 + j * .3) + '" fill="' + col[j] + '"' + (j === Math.min(col.length, 3) - 1 ? ink : '') + '/>';
      });
      // 文様（金の小さな菱）
      k += '<path d="M-2.4 -6.4 l.5 -.5 l.5 .5 l-.5 .5 Z M1.6 -4.2 l.5 -.5 l.5 .5 l-.5 .5 Z M-.6 -2 l.5 -.5 l.5 .5 l-.5 .5 Z" fill="rgba(255,240,190,.55)"/>';
      k += frontHair(kind, hy);
    } else {
      hy = top;
      // 男の装束・僧・童：袖の広い袍。下に袴（指貫）の色が広がる
      var bw = kind === 'sou' ? 6 : 5.6, hk = col[1] || col[0];
      if (kind !== 'warawa' && kind !== 'chigo' && kind !== 'sou') k += '<path d="M' + (-bw * 1.5) + ' 0 Q' + (-bw * 1.3) + ' -3 ' + (-bw * .7) + ' -4 L' + (bw * .7) + ' -4 Q' + (bw * 1.3) + ' -3 ' + (bw * 1.5) + ' 0 Z" fill="' + hk + '"' + ink + '/>';
      else k += '<path d="M' + (-bw) + ' 0 L' + (-bw * .62) + ' -11 L' + (bw * .62) + ' -11 L' + bw + ' 0 Z" fill="' + hk + '"/>';
      k += '<path d="M' + (-bw * 1.25) + ' -2.6 L' + (-bw * .6) + ' -11.4 L' + (bw * .6) + ' -11.4 L' + (bw * 1.25) + ' -2.6 Q0 -1.2 ' + (-bw * 1.25) + ' -2.6 Z" fill="' + col[0] + '"' + ink + '/>';
      k += '<path d="M' + (-bw * 1.25) + ' -2.6 L' + (-bw * .6) + ' -11.4 L' + (bw * .6) + ' -11.4 L' + (bw * 1.25) + ' -2.6 Q0 -1.2 ' + (-bw * 1.25) + ' -2.6 Z" fill="url(#gj-s2-shade)"/>';
      // 広い袖（左右に垂れる）
      if (kind !== 'chigo') [-1, 1].forEach(function (sd) {
        k += '<path d="M' + (sd * bw * .55) + ' -10.6 Q' + (sd * bw * 1.7) + ' -8.4 ' + (sd * bw * 1.62) + ' -3 L' + (sd * bw * .9) + ' -3.4 Q' + (sd * bw * .9) + ' -7 ' + (sd * bw * .5) + ' -8 Z" fill="' + col[0] + '"' + ink + '/>';
        if (col[2]) k += '<path d="M' + (sd * bw * 1.62) + ' -3 L' + (sd * bw * .9) + ' -3.4" stroke="' + col[2] + '" stroke-width=".6"/>';
      });
      if (col[2]) k += '<path d="M-1.6 -11.3 L0 -8.6 L1.6 -11.3 Z" fill="' + col[2] + '"/>';
      if (kind === 'sokutai') k += '<path d="M-' + (bw * .7) + ' -5.4 H' + (bw * .7) + '" stroke="#c9a44a" stroke-width=".45"/><path d="M-.5 -9.4 L.5 -9.4 L.4 -5 L-.4 -5 Z" fill="#e9dcc0" stroke="#6a5540" stroke-width=".15"/>';
      if (kind === 'sou') k += '<path d="M' + (-bw * .6) + ' -11 L' + (bw * 1.1) + ' -3.4 L' + (bw * .5) + ' -2.6 L' + (-bw * .8) + ' -9 Z" fill="' + (col[1] || '#a58c5c') + '" opacity=".85"/>';
    }
    // 顔（引目のみ。精密な顔は作らない）。うつむく姿は、頭ごと前へ垂れる
    var body = k, down = pose === 'utsumuku'; k = '';
    if (down && female) { k += frontHair(kind, hy); body = body.replace(frontHair(kind, hy), ''); }
    k += '<circle cx="0" cy="' + hy + '" r="2.5" fill="#f6ecdc" stroke="rgba(60,40,30,.4)" stroke-width=".2"/>';
    if (kind !== 'sou') k += '<path d="M-2.56 ' + (hy - .3) + ' A2.6 2.6 0 0 1 2.56 ' + (hy - .3) + ' Q0 ' + (hy - 1.5) + ' -2.5 ' + (hy - .3) + ' Z" fill="#17131a"/>';
    if (down) k += '<path d="M-1.7 ' + (hy + 1) + ' q.55 .45 1.1 0 M.6 ' + (hy + 1) + ' q.55 .45 1.1 0" stroke="#2a2024" stroke-width=".28" fill="none" stroke-linecap="round"/>';
    else if (pose === 'weep') k += '<path d="M-1.6 ' + (hy + .1) + ' q.55 .5 1.1 .1 M.5 ' + (hy + .2) + ' q.55 .4 1.1 -.1" stroke="#2a2024" stroke-width=".28" fill="none" stroke-linecap="round"/>';
    else k += '<path d="M-1.5 ' + (hy + .4) + ' h1.1 M.4 ' + (hy + .4) + ' h1.1" stroke="#2a2024" stroke-width=".28" stroke-linecap="round"/>';
    if (kind === 'noshi' || kind === 'kariginu') k += '<path d="M-1.3 ' + (hy - 2.2) + ' Q-1.5 ' + (hy - 6) + ' .4 ' + (hy - 6.4) + ' Q1.9 ' + (hy - 5.6) + ' 1.4 ' + (hy - 2.2) + ' Z" fill="#141216"/>';
    if (kind === 'sokutai') k += '<path d="M-1.6 ' + (hy - 2) + ' h3.2 v-1.6 h-3.2 Z M.4 ' + (hy - 3.4) + ' Q.6 ' + (hy - 6.8) + ' 3.4 ' + (hy - 5.2) + ' L2.9 ' + (hy - 4.6) + ' Q1.4 ' + (hy - 5.4) + ' 1.3 ' + (hy - 3.4) + ' Z" fill="#141216"/>';
    if (kind === 'warawa' || kind === 'chigo') k += '<circle cx="-2.4" cy="' + (hy + .2) + '" r=".9" fill="#17131a"/><circle cx="2.4" cy="' + (hy + .2) + '" r=".9" fill="#17131a"/>';
    if (down && female && kind !== 'ama') k += '<path d="M-3 ' + (hy + .4) + ' Q-2.6 ' + (hy + 3.6) + ' -1.6 ' + (hy + 4) + ' L-1.5 ' + (hy - .6) + ' Z M3 ' + (hy + .4) + ' Q2.6 ' + (hy + 3.6) + ' 1.6 ' + (hy + 4) + ' L1.5 ' + (hy - .6) + ' Z" fill="#17131a"/>';
    k = body + (down ? '<g transform="translate(0 1.7) scale(1 .94) translate(0 ' + (-hy * .06).toFixed(2) + ')">' + k + '</g>' : k);
    // 姿勢ごとの小道具
    if (pose === 'fan') k += '<path d="M-3.6 ' + (hy + 2.2) + ' L0 ' + (hy - 1.6) + ' L3.6 ' + (hy + 2.2) + ' Q0 ' + (hy + 3.4) + ' -3.6 ' + (hy + 2.2) + ' Z" fill="#e2c26a" stroke="#8a6a24" stroke-width=".25"/>';
    // 泣く：片袖を持ち上げて、目の下から口もとをおおう
    if (pose === 'weep') k += '<path d="M-6 ' + (hy + 7) + ' Q-5.8 ' + (hy + 2.4) + ' -2.9 ' + (hy + 1.1) + ' Q-.4 ' + (hy + .2) + ' 2.5 ' + (hy + .7) + ' Q3.6 ' + (hy + 1.7) + ' 2.9 ' + (hy + 3.6) + ' Q.8 ' + (hy + 4.6) + ' -.6 ' + (hy + 7.4) + ' Z" fill="' + col[0] + '"' + ink + '/><path d="M2.5 ' + (hy + .7) + ' Q3.6 ' + (hy + 1.7) + ' 2.9 ' + (hy + 3.6) + '" stroke="' + (col[1] || '#f3ecdc') + '" stroke-width=".7" fill="none" stroke-linecap="round"/>';
    if (pose === 'pray') k += '<path d="M-.7 ' + (hy + 5) + ' L0 ' + (hy + 3.2) + ' L.7 ' + (hy + 5) + ' Z" fill="#f6ecdc" stroke="#6a5540" stroke-width=".2"/>';
    if (pose === 'write') k += '<rect x="2.6" y="-3.2" width="5" height="2.2" fill="#fbf6e8" stroke="#8a7a5a" stroke-width=".2" transform="rotate(-8 5 -2)"/>';
    if (pose === 'hold') k += '<ellipse cx="1.2" cy="-6.2" rx="3" ry="1.6" fill="#fbf8f2" stroke="#b9a58a" stroke-width=".25" transform="rotate(-14 1.2 -6.2)"/><circle cx="3.6" cy="-7" r="1.15" fill="#f6ecdc" stroke="rgba(60,40,30,.4)" stroke-width=".15"/>';
    // 撫でる：子の側（dir）へ袖をのばし、手を子の頭に
    if (pose === 'stroke') { var sd = dir || 1; k += '<path d="M' + (sd * 1.5) + ' ' + (hy + 4.6) + ' Q' + (sd * 6) + ' ' + (hy + 1) + ' ' + (sd * 10.5) + ' ' + (hy + 2.4) + ' L' + (sd * 10.4) + ' ' + (hy + 4.4) + ' Q' + (sd * 6) + ' ' + (hy + 3.6) + ' ' + (sd * 2.4) + ' ' + (hy + 7.4) + ' Z" fill="' + col[0] + '"' + ink + '/><ellipse cx="' + (sd * 11.6) + '" cy="' + (hy + 2.6) + '" rx="1.2" ry=".7" fill="#f6ecdc" stroke="rgba(60,40,30,.4)" stroke-width=".15"/>'; }
    // 印（seal）：誰かが一目で分かる小さな名札
    var sy = -4.2, sx = 0;
    var seal = '<circle cx="' + sx + '" cy="' + sy + '" r="2.5" fill="#fbf5e6" stroke="' + col[0] + '" stroke-width=".55"/><circle cx="' + sx + '" cy="' + sy + '" r="2.05" fill="none" stroke="' + col[0] + '" stroke-width=".18"/><text x="' + sx + '" y="' + (sy + 1.15) + '" text-anchor="middle" font-size="3.1" font-weight="700" fill="#3a2a3c">' + esc(c.seal || '?') + '</text>';
    var back = pose === 'turn' ? '<g transform="scale(' + small + ') rotate(7)">' + seal + '</g>' : '';   // 振り向く姿は体を裏返して描くので、印の字は裏返さずに別に置く
    if (!back) k += seal;
    var tf = 'scale(' + small + ')';
    if (standing && female) tf += ' scale(.86,1.2)';
    if (standing && !female) tf += ' scale(.95,1.12)';
    if (pose === 'peek') tf += ' rotate(-13)';
    if (pose === 'run') tf += ' rotate(11)';
    if (pose === 'turn') tf += ' scale(-1,1) rotate(-7)';
    return '<g class="gj-s2-body' + (pose === 'run' ? ' gj-s2-run' : '') + '" transform="' + tf + '">' + k + '</g>' + back;
  }
  /* 平伏：床に膝をつき、背を丸めて頭を低く垂れ、袖を前の床に広げる（横から見た絵。dir の側へ頭を下げる）。印は背に立てたまま */
  function bowInner(c, kind, col, female, small, dir) {
    var ink = ' stroke="rgba(38,22,30,.55)" stroke-width=".22" stroke-linejoin="round"', k = '', sd = dir < 0 ? -1 : 1, i, n = Math.min(col.length, 4);
    // 裾：重ねの色を、後ろと下にのぞかせる
    for (i = n - 1; i >= 1; i--) k += '<path d="M' + (-11 - i * 1.15) + ' ' + (.1 + i * .16) + ' Q' + (-11.4 - i * .8) + ' ' + (-5.6 + i * .7) + ' -6 ' + (-7 + i * .5) + ' L4 0 Z" fill="' + col[i] + '"' + (i === n - 1 ? ink : '') + '/>';
    var robe = '<path d="M-10.6 .3 Q-11 -5.4 -8.2 -7.8 Q-5.4 -9.7 -2 -8.2 Q2.4 -6.2 6 -4.6 L6.6 .3 Z" fill="';
    k += robe + col[0] + '"' + ink + '/>' + robe + 'url(#gj-s2-shade)"/>';
    if (kind === 'sou') k += '<path d="M-4.4 -8.9 Q1 -5.6 3.2 .3 L.4 .3 Q-2 -5 -7 -8.5 Z" fill="' + (col[1] || '#a58c5c') + '" opacity=".85"/>';
    if (female) k += '<path d="M-7.4 -3.4 l.5 -.5 l.5 .5 l-.5 .5 Z M-5 -1.4 l.5 -.5 l.5 .5 l-.5 .5 Z M2.6 -4.6 l.5 -.5 l.5 .5 l-.5 .5 Z" fill="rgba(255,240,190,.55)"/>';
    // 長い髪は、背を越えて後ろの床へ流れる
    if (female && kind !== 'ama') k += kind === 'shojo'
      ? '<path d="M8.6 -6.6 Q4.6 -8.4 1 -8.4 Q-2.6 -8.6 -4.6 -6 Q-1 -6.6 2 -5.4 Q4.6 -4.2 5.6 -2 L8 -3 Z" fill="#1b1519"/>'
      : '<path d="M8.6 -6.6 Q4 -8.2 .6 -9 Q-4.8 -11.4 -9 -8.8 Q-12.6 -5.8 -12.4 -1.6 Q-12.8 -.4 -14.6 .4 Q-10.8 .5 -10 -2 Q-9.4 -6.4 -5.8 -7.4 Q-2.6 -7.6 1 -5.8 Q4.2 -4.4 5.6 -2 L8 -3 Z" fill="#17131a"/>';
    // 頭：額を袖のすぐ上まで下げる
    k += '<g transform="translate(8.2 -4.1) rotate(34)"><circle r="2.5" fill="#f6ecdc" stroke="rgba(60,40,30,.4)" stroke-width=".2"/>';
    if (kind === 'ama') k += '<path d="M1.6 -2.1 Q-.6 -3.6 -2.7 -1.6 Q-4.2 1 -3.6 3.6 Q-1.6 3.6 -.9 1.8 Q-1 -.6 1.6 -2.1 Z" fill="#4a4648"/>';
    else if (kind !== 'sou') k += '<path d="M2 -1.7 Q.2 -3.7 -2.1 -2.2 Q-3.6 -.6 -2.5 1.9 Q-1.3 1.9 -1 .1 Q-.2 -1.4 2 -1.7 Z" fill="#17131a"/>';
    k += '<path d="M.7 .2 q.5 .45 1.1 .1" stroke="#2a2024" stroke-width=".28" fill="none" stroke-linecap="round"/>';
    if (kind === 'noshi' || kind === 'kariginu') k += '<path d="M-2 -1.9 Q-3 -5.4 -1 -6.3 Q.8 -5.8 .9 -2.3 Z" fill="#141216"/>';
    if (kind === 'sokutai') k += '<path d="M-2 -1.7 L-1.8 -3.7 L1.2 -3.5 L1.2 -2 Z M-1.7 -3.4 Q-3 -6.4 -5 -5 L-4.6 -4.2 Q-3.2 -4.6 -2.6 -3 Z" fill="#141216"/>';
    if (kind === 'warawa' || kind === 'chigo') k += '<circle cx="-1.7" cy="1.2" r=".9" fill="#17131a"/>';
    k += '</g>';
    // 袖：前の床に広げ、口に重ねの色を見せる
    for (i = Math.min(n, 3) - 1; i >= 0; i--) k += '<path d="M2.2 -4.4 Q4.6 ' + (-2.9 - i * .1) + ' 7.2 ' + (-1.7 - i * .15) + ' Q9.8 ' + (-1.5 - i * .3) + ' ' + (12 + i * .75) + ' ' + (-1.1 - i * .3) + ' Q' + (13.4 + i * .8) + ' .2 ' + (11.6 + i * .8) + ' ' + (1.5 + i * .12) + ' Q5 ' + (2 + i * .1) + ' .4 .9 Q-.4 -2.4 2.2 -4.4 Z" fill="' + col[i] + '"' + (i === Math.min(n, 3) - 1 ? ink : '') + '/>';
    k += '<path d="M2.2 -4.4 Q-.4 -2.4 .4 .9 M4.4 -2.7 Q3.6 -.8 4.6 1.4 M7.6 -1.6 Q7.2 0 8 1.6" stroke="rgba(30,20,30,.28)" stroke-width=".25" fill="none"/>';
    var x = -4.6 * sd;
    return '<g class="gj-s2-body gj-s2-bow" transform="scale(' + small + ')"><g' + (sd < 0 ? ' transform="scale(-1 1)"' : '') + '>' + k + '</g>' +
      '<circle cx="' + x + '" cy="-3.2" r="2.5" fill="#fbf5e6" stroke="' + col[0] + '" stroke-width=".55"/><circle cx="' + x + '" cy="-3.2" r="2.05" fill="none" stroke="' + col[0] + '" stroke-width=".18"/><text x="' + x + '" y="-2.05" text-anchor="middle" font-size="3.1" font-weight="700" fill="#3a2a3c">' + esc(c.seal || '?') + '</text></g>';
  }
  /* 臥す姿：畳の上に横になり、枕に頭（右）をのせ、衾（ふすま）を掛ける。印は衾の上に立てたまま */
  function lieInner(c, kind, col, female) {
    var line = ' stroke="rgba(38,22,30,.55)" stroke-width=".22" stroke-linejoin="round"', k = '';
    k += '<rect x="-14.5" y="-1.4" width="29" height="3.6" rx=".5" fill="#c9c08a" stroke="#4a5040" stroke-width=".45"/>';
    if (female && kind !== 'ama') k += '<path d="M8.6 -5.6 Q13.4 -6.2 13.6 -2.4 Q13.4 .8 6 1.3 Q-1 1.7 -6.5 1.4 Q0 .4 5.4 -.4 Q7.4 -2 8.6 -5.6 Z" fill="#17131a"/>';
    k += '<rect x="7" y="-2.2" width="5.6" height="2.5" rx=".7" fill="#5b3a66"' + line + '/>';
    k += '<ellipse cx="9.4" cy="-3.9" rx="2.5" ry="2.2" fill="#f6ecdc" stroke="rgba(60,40,30,.45)" stroke-width=".2"/>';
    k += kind === 'sou' ? '' : '<path d="M8.7 -6.1 Q12.6 -6.6 12.2 -2.6 Q11.2 -2.2 10.8 -3.2 Q10.6 -5 8.7 -6.1 Z" fill="' + (kind === 'ama' ? '#3f3b3e' : '#17131a') + '"/>';
    k += '<path d="M7.7 -4.5 q.5 .35 1 .05 M7.6 -3 q.35 .2 .7 .05" stroke="#2a2024" stroke-width=".26" fill="none" stroke-linecap="round"/>';
    k += '<path d="M7.4 -1.2 Q5.4 -5.4 .4 -5.5 Q-8 -5.4 -13.4 -2.2 Q-14.4 -.4 -13.6 1 L6.6 1 Q7.8 0 7.4 -1.2 Z" fill="' + col[0] + '"' + line + '/>';
    k += '<path d="M7.4 -1.2 Q5.4 -5.4 .4 -5.5 L-1.2 -5.5 Q3.6 -4.6 4.6 1 L6.6 1 Q7.8 0 7.4 -1.2 Z" fill="' + (col[1] || '#f3ecdc') + '"' + line + '/>';
    k += '<path d="M-3.4 -4.8 Q-1.2 -2.6 -1.4 1 M-8.4 -3.8 Q-6.6 -2 -6.8 1" stroke="rgba(30,20,30,.22)" stroke-width=".25" fill="none"/>';
    return k + '<circle cx="-4.4" cy="-2" r="2.3" fill="#fbf5e6" stroke="' + col[0] + '" stroke-width=".5"/><text x="-4.4" y="-.9" text-anchor="middle" font-size="3" fill="#3a2230">' + esc(c.seal || String(c.name || '?').charAt(0)) + '</text>';
  }
  /** 人物一覧などで使う、単体の人形の SVG 文字列。 */
  function dollSVG(id, pose) {
    return '<svg class="gj-doll" viewBox="-12 -19 24 20" aria-hidden="true">' + dollInner(id, pose || 'sit') + '</svg>';
  }

  /* ---------- 背景（舞台ごとの色面） ---------- */
  function room(o) {
    o = o || {};
    var k = '';
    // 庭と簀子、吹抜屋台の床（斜めの平行四辺形）、柱と長押
    k += '<rect x="0" y="0" width="160" height="100" fill="' + (o.ground || '#c9c79a') + '"/>';
    k += '<polygon points="34,14 160,14 160,100 118,100 142,16" fill="' + (o.garden || '#a9b98a') + '" opacity=".7"/>';
    // 板の継ぎ目は畳の下へ。板目と差し込む光は各室の地色に重ねる。
    var floor = '30,16 142,16 120,98 2,98', mat = '46,24 122,24 116,46 38,46';
    k += '<polygon points="' + floor + '" fill="' + (o.floor || '#c8a877') + '"/>' +
      '<polygon points="' + floor + '" fill="url(#gj-s2-grain)"/>';
    for (var i = 0; i < 6; i++) {
      var seam = 'M' + (30 - i * 5.6) + ' ' + (16 + i * 16.4) + ' H' + (142 - i * 4.4);
      k += '<path d="' + seam + '" stroke="#553419" stroke-opacity=".38" stroke-width=".32"/>' +
        '<path d="' + seam + '" transform="translate(0 .3)" stroke="#fff0be" stroke-opacity=".45" stroke-width=".24"/>';
    }
    k += '<polygon points="' + floor + '" fill="url(#gj-s2-light)"/>' +
      '<polygon points="' + mat + '" transform="translate(-.45 .8)" fill="#402431" opacity=".32"/>' +
      '<polygon points="' + mat + '" fill="' + (o.tatami || '#b7bf8a') + '" stroke="#566039" stroke-width=".35"/>' +
      '<polygon points="' + mat + '" fill="url(#gj-s2-weave)" opacity=".48"/>' +
      '<path d="M46 24H122L121.6 25.5H45.45ZM38.18 45.5H116.14L116.55 44H38.73Z" fill="url(#gj-s2-heri)"/>' +
      '<path d="M45.5 25.6H121.5M38.8 43.9H116.55" stroke="#f4df9d" stroke-width=".22"/>';
    k += '<polygon points="142,16 148,16 126,98 120,98" fill="' + (o.sunoko || '#d9c092') + '" stroke="rgba(70,45,20,.4)" stroke-width=".3"/>';
    k += '<polygon points="30,16 142,16 142,12 30,12" fill="#5a3a22"/>';
    [[30, 16], [86, 16], [142, 16]].forEach(function (p) { k += '<rect x="' + (p[0] - 1) + '" y="4" width="2" height="13" fill="#4a2e1a"/>'; });
    // 御簾（左奥）
    var braid = o.misu || '#7d2f3a';
    k += '<path d="M14 44H40L35 48H9Z M118 43H133L128 46H113Z" fill="#422936" opacity=".2"/>' +
      '<rect x="14" y="20" width="26" height="24" fill="#d7bc70"/>' +
      '<rect x="14" y="20" width="26" height="24" fill="url(#gj-s2-reed)"/>' +
      '<path d="M14 20H40V22.4H14Z M14 22H15.5V44H14Z M26 22H27.6V44H26Z M38.5 22H40V44H38.5Z M14 43H40V44H14Z" fill="' + braid + '"/>' +
      '<path d="M14 22.2H40 M14 43.2H40 M26.8 22V43 M39.2 22V43 M14.8 22V43" stroke="#efd08a" stroke-width=".25"/>';
    // 几帳の布の襞と裾
    k += '<rect x="118" y="30" width="15" height="13" fill="' + (o.kicho || '#e9dff0') + '" stroke="#7a5a8a" stroke-width=".3"/>' +
      '<rect x="118" y="30" width="15" height="13" fill="url(#gj-s2-fold)"/>' +
      '<path d="M118 41.6H133 M118 42.3H133" stroke="#a77840" stroke-width=".25"/>' +
      '<path d="M116 30H135 M125.5 30V46" stroke="#2a1c12" stroke-width=".75"/>';
    return k;
  }
  function tree(x, y, bloom) {
    var k = '<path d="M' + x + ' ' + y + ' q-1 -10 1 -18 q2 8 1 18 Z" fill="#5a4030"/>';
    [[-6, -18, 6], [5, -21, 7], [0, -27, 6], [-9, -25, 4.5], [9, -14, 4.5]].forEach(function (p) { k += '<circle cx="' + (x + p[0]) + '" cy="' + (y + p[1]) + '" r="' + p[2] + '" fill="' + bloom + '" opacity=".86"/>'; });
    return k;
  }
  function hall(x, y, w, h, name, roof) {
    return '<g><rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="#e9dcc0" stroke="#5a3a22" stroke-width=".5"/>' +
      '<polygon points="' + (x - 3) + ',' + y + ' ' + (x + w + 3) + ',' + y + ' ' + (x + w - 3) + ',' + (y - 6) + ' ' + (x + 3) + ',' + (y - 6) + '" fill="' + (roof || '#6b5a4a') + '"/>' +
      '<text x="' + (x + w / 2) + '" y="' + (y + h / 2 + 1.6) + '" text-anchor="middle" font-size="4.2" fill="#3a2a22">' + name + '</text></g>';
  }
  var BACK = {
    kiritsubo: function () { return room({ kicho: '#e7d6ee', misu: '#6a4a86' }) + tree(146, 70, '#b79ad0') + '<text x="150" y="78" font-size="3.2" fill="#4a3a52" text-anchor="middle">桐</text>'; },
    seiryoden: function () {
      return room({ floor: '#cfae7a', tatami: '#c0c890', kicho: '#f4efe2', misu: '#b53a3a' }) +
        '<polygon points="64,26 100,26 98,40 60,40" fill="#d8dca8" stroke="#b53a3a" stroke-width="1"/><polygon points="64,26 100,26 100,24.6 64,24.6" fill="#e2c26a"/>';
    },
    kokiden: function () { return room({ floor: '#c9a070', kicho: '#d9534f', misu: '#a3202c', tatami: '#bcc088' }) + '<rect x="96" y="20" width="14" height="12" fill="#a3202c" opacity=".8"/>'; },
    sato: function () {
      var k = room({ floor: '#b89a70', garden: '#8f9a6a', ground: '#a9a67c', tatami: '#aab080', kicho: '#d8d4dc', misu: '#6b6470' });
      for (var i = 0; i < 12; i++) k += '<path d="M' + (136 + (i * 7) % 22) + ' ' + (96 - (i * 11) % 60) + ' q-2 -6 1 -11 M' + (137 + (i * 7) % 22) + ' ' + (96 - (i * 11) % 60) + ' q3 -5 2 -10" stroke="#6f7a44" stroke-width=".5" fill="none"/>';
      return k;
    },
    kokyu: function () {
      var k = '<rect width="160" height="100" fill="#d9cfa6"/>';
      k += '<path d="M128 30 L108 36 L88 50 L64 64 L46 74" stroke="#b9945e" stroke-width="5" fill="none" stroke-linejoin="round"/><path d="M128 30 L108 36 L88 50 L64 64 L46 74" stroke="#e6d2a2" stroke-width="3.4" fill="none" stroke-dasharray="1.6 1" stroke-linejoin="round"/>';
      k += hall(18, 66, 44, 20, '清涼殿', '#5a4a3a') + hall(22, 34, 38, 16, '弘徽殿', '#7d2f3a') + hall(112, 14, 36, 14, '淑景舎（桐壺）', '#6a4a86');
      k += hall(78, 16, 22, 10, '', '#6b5a4a') + hall(96, 58, 26, 12, '', '#6b5a4a') + hall(126, 44, 22, 12, '', '#6b5a4a');
      return k + tree(152, 36, '#b79ad0').replace(/r="(\d+(\.\d+)?)"/g, function (m, r) { return 'r="' + (r * .5) + '"'; });
    },
    watadono: function () {
      var k = '<rect width="160" height="100" fill="#b9bf98"/>';
      k += '<polygon points="96,10 132,10 76,98 16,98" fill="#c8a877" stroke="#5a3a22" stroke-width=".6"/>';
      for (var i = 0; i < 7; i++) {
        var t = i / 6, x1 = 96 - 80 * t, x2 = 132 - 56 * t, y = 10 + 88 * t;
        k += '<line x1="' + x1 + '" y1="' + y + '" x2="' + x2 + '" y2="' + y + '" stroke="rgba(70,45,20,.3)" stroke-width=".3"/>';
        if (i < 6) k += '<rect x="' + (x1 - 5 - t * 3) + '" y="' + (y + 2) + '" width="' + (4 + t * 3) + '" height="' + (9 + t * 3) + '" fill="#7a5a3a" opacity=".85"/><rect x="' + (x2 + 1) + '" y="' + (y + 2) + '" width="' + (4 + t * 3) + '" height="' + (9 + t * 3) + '" fill="#7a5a3a" opacity=".85"/>';
      }
      return k;
    },
    kitayama: function () {
      var k = '<rect width="160" height="100" fill="#dfe6d8"/>';
      k += '<path d="M0 60 Q30 14 62 46 Q84 8 118 40 Q140 22 160 44 V100 H0 Z" fill="#8fa98a"/><path d="M0 76 Q40 44 80 70 Q118 46 160 66 V100 H0 Z" fill="#6f8f6c"/>';
      k += '<path d="M40 100 Q66 76 72 66 Q84 50 112 36" stroke="#d9c9a0" stroke-width="2.4" fill="none" stroke-dasharray="3 1.4"/>';
      [[30, 46], [52, 40], [98, 30], [126, 40], [70, 58], [20, 68], [140, 58], [112, 60], [88, 44]].forEach(function (p) { k += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4.2" fill="#f3d3dc" opacity=".9"/><circle cx="' + (p[0] + 3) + '" cy="' + (p[1] + 2) + '" r="3" fill="#f8e3e8" opacity=".9"/>'; });
      k += '<rect x="98" y="62" width="22" height="9" fill="#e9dcc0" stroke="#5a3a22" stroke-width=".4"/><polygon points="95,62 123,62 118,56 100,56" fill="#6b5a4a"/><text x="109" y="68.6" text-anchor="middle" font-size="3.4" fill="#3a2a22">僧坊</text>';
      k += '<path d="M30 44 q10 -8 20 0 v6 h-20 Z" fill="#5d6a5a"/><text x="40" y="49" text-anchor="middle" font-size="3" fill="#eee">岩屋</text>';
      return k + '<rect y="50" width="160" height="12" fill="#fff" opacity=".28"/>';
    },
    iwaya: function () {
      /* 岩の洞の中：奥に壇と金の仏、左の口に外の光と桜、床に筵 */
      var k = '<rect width="160" height="100" fill="#4a4038"/><path d="M0 100 V30 Q10 12 26 20 Q40 6 62 14 Q84 2 108 12 Q136 6 160 26 V100 Z" fill="#6b5d50"/>';
      k += '<path d="M0 34 Q14 24 34 34 L40 60 L30 100 H0 Z" fill="#dfe6d8"/><path d="M0 60 Q14 46 36 58 L32 100 H0 Z" fill="#8fa98a"/>';
      [[8, 46], [16, 40], [24, 48], [12, 54], [28, 42]].forEach(function (p) { k += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4.4" fill="#f3d3dc" opacity=".92"/>'; });
      k += '<path d="M34 32 Q48 44 42 62 Q46 80 34 100 L52 100 Q60 74 52 56 Q54 38 34 32 Z" fill="#5a4d42"/><path d="M42 74 Q90 58 160 72 V100 H34 Z" fill="#8b7760"/>';
      [[66, 22, 74, 40], [92, 18, 88, 36], [128, 20, 134, 44], [148, 34, 144, 58]].forEach(function (l) { k += '<path d="M' + l[0] + ' ' + l[1] + ' L' + l[2] + ' ' + l[3] + '" stroke="#3c332c" stroke-width=".7" opacity=".6"/>'; });
      k += '<rect x="106" y="46" width="26" height="9" fill="#3d2a1c"/><rect x="104" y="44.6" width="30" height="1.8" fill="#201713"/><circle cx="119" cy="35" r="4.6" fill="none" stroke="#e2c26a" stroke-width=".8"/><circle cx="119" cy="35" r="1.9" fill="#e2c26a"/><path d="M114.6 44.6 Q114.6 37.4 119 37.4 Q123.4 37.4 123.4 44.6 Z" fill="#e2c26a"/>';
      k += '<circle cx="109" cy="42" r="1.4" fill="#f3d3dc"/><circle cx="129" cy="42" r="1.4" fill="#f3d3dc"/><polygon points="62,60 118,60 114,72 56,72" fill="#a8925c" stroke="#6b5a34" stroke-width=".4"/>';
      return k;
    },
    soubou: function (night) {
      var k = room({ floor: '#c2a274', tatami: '#b4b888', kicho: '#c8c6c0', misu: '#5b4a3a', garden: '#9fb088' });
      k += '<g><rect x="33" y="24" width="12" height="9" fill="#3d2a1c"/><rect x="35.5" y="26" width="7" height="6" fill="#e2c26a"/><text x="39" y="31" text-anchor="middle" font-size="3.4" fill="#5a3a12">仏</text></g>';
      if (night) k += yarimizu();
      k += tree(150, 60, '#f3d3dc');
      return k;
    }
  };
  /* 夜の僧坊の庭：遣水（細い流れ）と、ほとりの篝火（鉄の籠に薪の火。原文「月もなきころなれば、遣水に篝火ともし」） */
  function yarimizu() {
    var run = 'M160 34 Q150 42 147 52 Q144 62 137 68 Q129 75 132 84 Q134 92 128 100';
    return '<path d="' + run + '" stroke="#5d5a48" stroke-width="6.6" fill="none"/><path d="' + run + '" stroke="#5f86a6" stroke-width="4.8" fill="none"/>' +
      '<path d="M157 38 Q149 46 147 55 M143 63 Q135 70 131 77 M132 86 Q133 92 129 98" stroke="#d3e6ee" stroke-width=".5" fill="none" stroke-linecap="round" opacity=".8"/>' +
      '<path d="M135 72 Q130 77 132 83" stroke="#ffc56e" stroke-width="1.5" fill="none" stroke-linecap="round" opacity=".85"/>' +
      [[151, 41, 1.6], [141, 61, 1.8], [128, 80, 1.5], [137, 88, 1.9]].map(function (p) { return '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="' + p[2] + '" ry="' + p[2] * .65 + '" fill="#77756a" stroke="#4a483e" stroke-width=".25"/>'; }).join('');
  }
  /* 篝火は、夜の色を重ねた上に描く（火と照り返しを暗くしない） */
  function kagari(x, y) {
    return '<g class="gj-s2-kagari" transform="translate(' + x + ' ' + y + ')"><ellipse cx="0" cy="1" rx="17" ry="7" fill="#f2a54a" opacity=".2"/><circle cx="0" cy="-15" r="13" fill="#f2b45a" opacity=".2"/><circle cx="0" cy="-15" r="7" fill="#f8d98a" opacity=".3"/>' +
      '<path d="M0 -10 L-3.6 1.4 M0 -10 L3.6 1.4 M0 -10 V2" stroke="#201713" stroke-width=".8" stroke-linecap="round"/>' +
      '<path class="gj-s2-hi" d="M-3 -13 Q-4.4 -17 -1.6 -19.6 Q-1.4 -17.8 -.3 -17.4 Q-.8 -21 1.2 -23.4 Q1.4 -20 3 -18 Q4.2 -15.4 2.8 -13 Z" fill="#ef8a35"/><path class="gj-s2-hi" d="M-1.7 -13 Q-2.4 -15.6 -.6 -17 Q.2 -16 .6 -18.8 Q2.6 -15.8 1.6 -13 Z" fill="#ffe08a"/>' +
      '<path d="M-3.8 -14 H3.8 L2.4 -9.8 H-2.4 Z M-1.6 -14 L-1 -9.8 M1.6 -14 L1 -9.8 M-3.2 -12 H3.2" fill="rgba(32,23,19,.55)" stroke="#201713" stroke-width=".55"/></g>';
  }
  /** 絵の外（縦長の画面で見える上下）を空と地でつなぎ、境目を金雲（すやり霞）で隠す。 */
  function edge(stage, light) {
    var low = { kokyu: '#d9cfa6', watadono: '#b9bf98', iwaya: '#8b7760', kitayama: '#6f8f6c' }[stage] || '#b8a070';
    var k = '<rect x="-80" y="-160" width="320" height="162" fill="url(#gj-s2-sky)"/><rect x="-80" y="98" width="320" height="170" fill="' + low + '"/>';
    k += '<rect x="-80" y="98" width="320" height="170" fill="url(#gj-s2-low)"/>';
    return k;
  }
  function kumo(y, flip, seed) {
    // 横に長い雲。輪郭の弧をいくつか重ね、金砂子を散らす
    var k = '', x = -70 + (seed % 3) * 9;
    for (var i = 0; i < 6; i++) {
      var w = 34 + ((seed + i * 7) % 4) * 6, cy = y + (flip ? -1 : 1) * ((i * 3 + seed) % 4), r = 4.2 + ((i + seed) % 3);
      k += '<path d="M' + x + ' ' + cy + ' q' + (w * .18) + ' ' + (-r) + ' ' + (w * .36) + ' 0 q' + (w * .14) + ' ' + (-r * .8) + ' ' + (w * .3) + ' 0 q' + (w * .2) + ' ' + (-r * .9) + ' ' + (w * .34) + ' 0 l0 ' + (r * 1.3) + ' q' + (-w * .5) + ' ' + (r * .8) + ' ' + (-w) + ' 0 Z" fill="url(#gj-s2-kin)"' + (flip ? ' transform="matrix(1 0 0 -1 0 ' + (cy * 2) + ')"' : '') + '/>';
      x += w * .82 + 6;
    }
    return '<g class="gj-s2-kumo" opacity=".96">' + k + '</g>';
  }
  function fence() {
    // 小柴垣（僧坊の手前）
    var k = '<g class="gj-s2-fence"><rect x="0" y="84" width="160" height="16" fill="#7c6a48" opacity=".5"/>';
    for (var i = 0; i < 54; i++) k += '<line x1="' + (i * 3 + 1) + '" y1="' + (83 + (i % 3)) + '" x2="' + (i * 3 + (i % 2 ? 2 : 0)) + '" y2="100" stroke="#5d4a2c" stroke-width="1"/>';
    return k + '<line x1="0" y1="88" x2="160" y2="88" stroke="#3d2f1a" stroke-width=".8"/><line x1="0" y1="95" x2="160" y2="95" stroke="#3d2f1a" stroke-width=".8"/></g>';
  }
  function seasonDeco(season, stage) {
    var k = '', i, col = { spring: '#f6cfd9', autumn: '#c9582e', winter: '#ffffff' }[season];
    if (!col || stage === 'kokyu' || stage === 'watadono') return '';
    for (i = 0; i < 14; i++) k += '<circle cx="' + (128 + (i * 13) % 30) + '" cy="' + (20 + (i * 29) % 76) + '" r="' + (season === 'winter' ? 1.1 : .9) + '" fill="' + col + '" opacity=".85"/>';
    return k;
  }

  /* ---------- 組み立て ---------- */
  function g(cls) { var e = document.createElementNS(NS, 'g'); if (cls) e.setAttribute('class', cls); return e; }
  function supported() { return true; }
  function mount(el, opts) {
    if (S.el) unmount();
    S.el = el;
    var wrap = document.createElement('div');
    wrap.className = 'gj-s2';
    wrap.innerHTML = '<div class="gj-s2-sky"></div><div class="gj-s2-wrap"><div class="gj-s2-box"><svg class="gj-s2-svg" viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" role="img" aria-label="絵巻の舞台"></svg><div class="gj-s2-grain" aria-hidden="true"></div><div class="gj-s2-fx"></div><div class="gj-s2-over"></div><div class="gj-s2-label"></div></div><div class="gj-s2-ctl"></div></div>';
    el.appendChild(wrap);
    S.wrap = wrap;
    S.box = wrap.querySelector('.gj-s2-box');
    S.svg = wrap.querySelector('svg');
    S.ctl = wrap.querySelector('.gj-s2-ctl');
    S.over = wrap.querySelector('.gj-s2-over');
    S.fxEl = wrap.querySelector('.gj-s2-fx');
    S.label = wrap.querySelector('.gj-s2-label');
    S.svg.innerHTML = '<defs>' + Object.keys(KEIGO).map(function (k) {
      return '<marker id="gj-s2-ah-' + k + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 Z" fill="' + KEIGO[k][1] + '"/></marker>';
    }).join('') +
      '<linearGradient id="gj-s2-light" x1="0" y1="0" x2=".64" y2=".82"><stop stop-color="#361a2c" stop-opacity=".42"/><stop offset=".55" stop-color="#7d4932" stop-opacity=".06"/><stop offset="1" stop-color="#ffe6a3" stop-opacity=".55"/></linearGradient>' +
      '<pattern id="gj-s2-grain" width="52" height="16.4" patternUnits="userSpaceOnUse"><path d="M0 3C18 3 25 1 52 3 M9 6Q27 4.8 43 6 M0 10C22 10 24 13 52 10 M0 12Q14 14 30 13 M21 15Q28 14.3 45 14.7" fill="none" stroke="#72391d" stroke-width=".22" opacity=".2"/></pattern>' +
      '<pattern id="gj-s2-weave" width="2" height=".9" patternUnits="userSpaceOnUse"><path d="M0 .25H2" stroke="#fff7ae" stroke-width=".26" opacity=".48"/><path d="M0 .7H2" stroke="#536036" stroke-width=".18" opacity=".45"/></pattern>' +
      '<pattern id="gj-s2-heri" width="3" height="1.5" y="24" patternUnits="userSpaceOnUse"><rect width="3" height="1.5" fill="#3f4350"/><path d="M0 .75L1.5 .1 3 .75 1.5 1.4Z" fill="none" stroke="#dcc187" stroke-width=".2"/></pattern>' +
      '<pattern id="gj-s2-reed" width="4" height="1" patternUnits="userSpaceOnUse"><path d="M0 .8H4 M2 0V1" stroke="#84602f" stroke-width=".24"/><path d="M0 .2H4" stroke="#fae8ab" stroke-width=".25"/></pattern>' +
      '<pattern id="gj-s2-fold" width="3" height="13" x="118" y="30" patternUnits="userSpaceOnUse"><path d="M0 0V13H1Z" fill="#543153" opacity=".23"/><path d="M3 0V13H1Z" fill="#fff" opacity=".35"/></pattern>' +
      '<linearGradient id="gj-s2-shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#2a1830" stop-opacity=".22"/></linearGradient>' +
      '<linearGradient id="gj-s2-kin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3e2a8"/><stop offset=".6" stop-color="#e2c98a"/><stop offset="1" stop-color="#c9a85a"/></linearGradient>' +
      '<linearGradient id="gj-s2-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--s2-sky0, #efe6cf)"/><stop offset="1" style="stop-color:var(--s2-sky1, #f5efdc)"/></linearGradient>' +
      '<linearGradient id="gj-s2-low" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#3a2a1a" stop-opacity=".25"/></linearGradient>' +
      '</defs>';
    S.cam = g('gj-s2-cam');
    S.svg.appendChild(S.cam);
    ['back', 'cast', 'front', 'tint', 'arrows'].forEach(function (n) { S.layer[n] = g('gj-s2-' + n); S.cam.appendChild(S.layer[n]); });
    S.layer.away = g('gj-s2-away'); S.svg.appendChild(S.layer.away);   // 寄っても動かない層：その場にいない人の札と、そこへの矢印
    S.cast = {}; S.order = [];
    S.quality = (opts && opts.quality) || 'low';
    return true;
  }
  function unmount() {
    stopActivity();
    clearTimeout(S.fxT);
    if (S.wrap && S.wrap.parentNode) S.wrap.parentNode.removeChild(S.wrap);
    S.el = S.wrap = S.svg = S.ctl = S.over = S.fxEl = S.label = S.cam = null; S.layer = {}; S.cast = {}; S.order = []; S.scene = null;
  }
  /** 画面の縦横に合わせて、絵の見える範囲（viewBox）を決める。縦長では人物のいる所を中心に寄せ、上下は空と金雲でつなぐ。 */
  var VB = { x: 0, y: 0, w: W, h: H };
  function resize() { fit(); if (S.act && S.act.redraw) S.act.redraw(); }
  function fit() {
    if (!S.svg || !S.box) return;
    var bw = S.box.clientWidth, bh = S.box.clientHeight;
    if (!bw || !bh) return;
    var a = bw / bh;
    if (a >= 1.5) { VB = { x: 0, y: 0, w: W, h: H }; S.svg.setAttribute('viewBox', '0 0 160 100'); S.svg.setAttribute('preserveAspectRatio', 'xMidYMid slice'); return; }
    var xs = S.order.map(function (id) { return S.cast[id].x; });
    var lo = xs.length ? Math.min.apply(null, xs) - 16 : 30, hi = xs.length ? Math.max.apply(null, xs) + 16 : 130;
    if (S.fire) hi = Math.max(hi, S.fire[0] + 10);                     // 庭の篝火まで入れる
    var big = S.stage === 'kokyu' || S.stage === 'kitayama';          // 地図のような舞台は全体を見せる
    var vw = big ? W : Math.max(100, Math.min(W, hi - lo));
    if (H * a > vw) vw = Math.min(W, H * a);
    var cx = Math.max(vw / 2, Math.min(W - vw / 2, (lo + hi) / 2));
    var vh = vw / a, vy = H / 2 - vh / 2 - Math.max(0, vh - H) * .08;     // 上の余白を少し多めに（金雲と空）
    VB = { x: cx - vw / 2, y: vy, w: vw, h: vh };
    S.svg.setAttribute('viewBox', VB.x.toFixed(2) + ' ' + VB.y.toFixed(2) + ' ' + vw.toFixed(2) + ' ' + vh.toFixed(2));
    S.svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  }
  function setQuality(q) { S.quality = q; }

  function place(id) {
    var c = S.cast[id]; if (!c) return;
    var s = (.78 + c.y / 100 * .62) * (c.k || 1);
    c.el.setAttribute('style', 'transform:translate(' + c.x + 'px,' + c.y + 'px) scale(' + s.toFixed(3) + ')');
    c.el.setAttribute('data-y', c.y);
  }
  function addDoll(id, at, pose, dir) {
    var xy = (typeof at === 'string' ? slotXY(S.stage, at) : at) || SLOT.naka;
    var el = g('gj-s2-doll');
    el.setAttribute('data-id', id);
    el.innerHTML = '<ellipse cx="0" cy=".4" rx="7.5" ry="1.6" fill="rgba(30,20,10,.22)"/>' + dollInner(id, pose || 'sit', dir);
    S.cast[id] = { el: el, x: xy[0], y: xy[1], at: at, pose: pose || 'sit' };
    S.order.push(id);
    place(id);
    S.layer.cast.appendChild(el);   // 画面に足すのはここ（重なりの順は sortDolls が整える）
    return el;
  }
  function sortDolls() {
    S.order.slice().sort(function (a, b) { return S.cast[a].y - S.cast[b].y; }).forEach(function (id) { S.layer.cast.appendChild(S.cast[id].el); });
  }
  function setScene(n) {
    if (!S.svg) return Promise.resolve();
    n = n || {};
    S.scene = n; S.stage = n.stage;
    var light = LIGHT[n.light] ? n.light : 'day';
    var sky = SKY[light];
    S.wrap.querySelector('.gj-s2-sky').style.background = 'linear-gradient(180deg,' + sky[0] + ',' + sky[1] + ')';
    S.wrap.setAttribute('data-light', light);
    S.wrap.setAttribute('data-stage', n.stage || '');
    S.svg.style.setProperty('--s2-sky0', sky[0]); S.svg.style.setProperty('--s2-sky1', sky[1]);
    var sd = String(n.stage || '').length;
    S.fire = n.stage === 'soubou' && (light === 'night' || light === 'moon') ? [146, 76] : null;
    S.layer.back.innerHTML = edge(n.stage, light) + (BACK[n.stage] || BACK.kiritsubo)(light === 'night' || light === 'moon') + seasonDeco(n.season, n.stage) + kumo(-1, false, sd) + kumo(100.5, true, sd + 1);
    S.layer.front.innerHTML = n.stage === 'soubou' ? fence() : '';
    S.layer.tint.innerHTML = '<rect x="-80" y="-160" width="320" height="430" fill="' + LIGHT[light][0] + '" opacity="' + LIGHT[light][1] + '" pointer-events="none"/>' +
      (light === 'moon' ? '<circle cx="138" cy="14" r="6" fill="#f6efc8" opacity=".95"/>' : '') +
      (light === 'night' || light === 'moon' ? '<circle cx="24" cy="30" r="13" fill="#f2c56a" opacity=".2"/><circle cx="24" cy="30" r="6" fill="#f8d98a" opacity=".34"/><path d="M24 32 V52 M19 52 H29" stroke="#201713" stroke-width="1"/><ellipse cx="24" cy="32" rx="3.4" ry="1" fill="#201713"/><path d="M24 26 Q26 29.4 24 31.4 Q22 29.4 24 26 Z" fill="#fff0b8"/>' : '') +
      (S.fire ? kagari(S.fire[0], S.fire[1]) : '');
    S.layer.arrows.innerHTML = ''; S.layer.away.innerHTML = '';
    S.layer.cast.innerHTML = '';
    S.cast = {}; S.order = []; S.age = {};
    (n.cast || []).forEach(function (c) { if (c && c.age) S.age[c.id] = c.age; });
    var used = {};
    (n.cast || []).forEach(function (c) {
      var id = typeof c === 'string' ? c : c.id, at = typeof c === 'object' ? c.at : null;
      if (!id || S.cast[id]) return;
      if (!at || !slotXY(n.stage, at)) { at = AUTO.filter(function (a) { return !used[a]; })[0] || 'naka'; }
      /* 幼子（chigo）を hold の人と同じ立ち位置に置いたとき：抱かれた嬰児として、その人の胸に（別の人形は立てない） */
      var hk = /chigo/.test(S.age[id] || (charOf(id).look || {}).kind || '') && S.order.filter(function (k) { return S.cast[k].at === at && S.cast[k].pose === 'hold'; })[0];
      if (hk) { S.cast[id] = { el: g(), x: S.cast[hk].x + 1, y: S.cast[hk].y - 2, at: at, pose: 'held', held: hk }; return; }
      var xy = slotXY(n.stage, at).slice();
      var lieAt = used[at] && S.order.some(function (k) { return S.cast[k].at === at && S.cast[k].pose === 'lie'; });
      if (lieAt) { xy[0] += used[at] > 1 ? -5 : 10; xy[1] -= 6; }       // 臥している人の枕もと（少し奥）に
      else if (used[at]) { xy[0] += 7 * used[at]; xy[1] += 2 * used[at]; }   // 同じ場所に重なるときは少しずらす
      used[at] = (used[at] || 0) + 1;
      addDoll(id, xy, typeof c === 'object' ? c.pose : null);
      S.cast[id].at = at;
    });
    S.order.forEach(function (k) { if (/^(stroke|bow)$/.test(S.cast[k].pose)) pose(k, S.cast[k].pose); });
    sortDolls();
    var spec = G.stageSpec && G.stageSpec.stages && G.stageSpec.stages[n.stage];
    S.label.textContent = spec ? spec.name : '';
    resize();
    focus('wide'); speak(null);
    return Promise.resolve();
  }
  function focus(at) {
    if (!S.cam) return;
    var xy = null, q = parseAt(at), mt = q.mate && S.cast[q.mate]; at = q.at;
    if (S.stage === 'soubou' && at === 'kaki') at = 'wide';   // 垣から見る絵は、部屋と垣の両方を見せる
    if (VIEW[at]) xy = VIEW[at];
    else if (S.cast[at] && mt) xy = [(S.cast[at].x + mt.x) / 2, (S.cast[at].y + mt.y) / 2 - 8];
    else if (at && at !== 'wide') xy = S.cast[at] ? [S.cast[at].x, S.cast[at].y - 8] : slotXY(S.stage, at);
    if (!xy) { S.view = [0, 0, 1]; S.cam.setAttribute('style', 'transform:none'); return; }
    // 見えている範囲の中心へ寄せる。絵の外が見えすぎないように留める
    var z = VB.w < W ? 1.35 : 1.55, cx = VB.x + VB.w / 2, cy = VB.y + VB.h / 2;
    function hold(t, v0, vl, pl) { return pl >= vl ? Math.min(v0, Math.max(v0 + vl - pl, t)) : v0 + (vl - pl) / 2; }
    var tx = hold(cx - xy[0] * z, VB.x, VB.w, W * z), ty = hold(cy - xy[1] * z, VB.y, VB.h, H * z);
    S.view = [tx, ty, z];
    S.cam.setAttribute('style', 'transform:translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) scale(' + z + ')');
  }
  /** 絵の座標（寄りの前）が、いまの画面のどこに来るか。舞台の枠の左上から % で */
  function onBox(x, y) {
    var v = S.view || [0, 0, 1], bw = S.box.clientWidth, bh = S.box.clientHeight, px = v[0] + x * v[2] - VB.x, py = v[1] + y * v[2] - VB.y;
    if (!bw || !bh) return [px / VB.w * 100, py / VB.h * 100];
    var k = Math.max(bw / VB.w, bh / VB.h);                             // 横長では slice（枠いっぱい）。縦長は枠と同じ比なので、どちらでも同じ
    return [(px * k + (bw - VB.w * k) / 2) / bw * 100, (py * k + (bh - VB.h * k) / 2) / bh * 100];
  }
  /** その人の見えている所（胸のあたり x,y と、半分の幅・高さ。枠に対する %） */
  function spot(id) {
    var c = S.cast[id], s = (.78 + c.y / 100 * .62) * (c.k || 1), kd = (S.age && S.age[id]) || (charOf(id).look || {}).kind, h = kd === 'warawa' || kd === 'shojo' ? 5.6 : 7.4;
    var a = onBox(c.x, c.y - h * s), b = onBox(c.x + 11 * s, c.y - h * s + 11 * s);
    return { x: a[0], y: a[1], w: b[0] - a[0], h: b[1] - a[1] };
  }
  function speak(id) {
    if (!S.svg) return;
    S.order.forEach(function (k) {
      var cl = S.cast[k].el.classList;
      cl.toggle('gj-on', !!id && k === id);
      cl.toggle('gj-off', !!id && !!S.cast[id] && k !== id);
    });
  }
  function pose(id, p) {
    var c = S.cast[id]; if (!c || c.held) return;
    c.pose = p;
    /* 撫でる・平伏する：いちばん近い人の側へ手をのばし、頭を下げる */
    var dir = 1, bd = 1e9;
    if (p === 'stroke' || p === 'bow') S.order.forEach(function (k) { var o = S.cast[k]; if (k === id) return; var d = Math.abs(o.x - c.x) + Math.abs(o.y - c.y) * 0.5; if (d < bd) { bd = d; dir = o.x < c.x - 8 ? -1 : 1; } });
    c.el.innerHTML = '<ellipse cx="0" cy=".4" rx="7.5" ry="1.6" fill="rgba(30,20,10,.22)"/>' + dollInner(id, p, dir);
  }
  /* 簾を下ろす（僧坊）：部屋の人々の手前・垣の源氏の奥に、上から下りてくる。場面が替わるまで下りたまま */
  function lowerMisu() {
    if (S.stage !== 'soubou' || S.layer.cast.querySelector('.gj-s2-misu')) return;
    var e = g('gj-s2-misu'), k = '', i;
    for (i = 0; i < 4; i++) k += '<g transform="translate(' + (3 + i * 34) + ' 18)"><rect width="33" height="62" fill="#c9ab62"/><rect width="33" height="62" fill="url(#gj-s2-reed)"/><path d="M8 0V62 M16.5 0V62 M25 0V62" stroke="#6b4a26" stroke-width=".9"/><rect width="33" height="3.4" fill="#5f6a48"/><rect y="59" width="33" height="3" rx="1.4" fill="#8a6a34"/></g>';
    e.innerHTML = k;
    var front = S.order.map(function (id) { return S.cast[id]; }).filter(function (c) { return c.y > 85 && c.el.parentNode === S.layer.cast; }).sort(function (a, b) { return a.y - b.y; })[0];
    S.layer.cast.insertBefore(e, front ? front.el : null);
  }
  function fx(name) {
    if (!S.box) return;
    var list = (G.stageSpec && G.stageSpec.fx) || [];
    if (list.length && list.indexOf(name) === -1) return;
    S.box.classList.remove('gj-fx-shake', 'gj-fx-flash', 'gj-fx-dim');
    S.fxEl.innerHTML = '';
    clearTimeout(S.fxT);
    if (name === 'misu') { lowerMisu(); return; }
    if (name === 'shake' || name === 'flash' || name === 'dim') {
      void S.box.offsetWidth;
      S.box.classList.add('gj-fx-' + name);
    } else if (name) {
      var k = '', n = reduced() ? 5 : 16;
      for (var i = 0; i < n; i++) k += '<i style="left:' + ((i * 37) % 100) + '%;top:' + ((i * 23) % 70) + '%;animation-delay:' + (-(i * .37) % 3).toFixed(2) + 's"></i>';
      S.fxEl.className = 'gj-s2-fx gj-fx-' + name;
      S.fxEl.innerHTML = k;
    }
    S.fxT = setTimeout(function () { if (S.box) { S.box.classList.remove('gj-fx-shake', 'gj-fx-flash', 'gj-fx-dim'); S.fxEl.innerHTML = ''; } }, 4200);
  }
  function arrows(list) {
    if (!S.layer.arrows) return;
    var k = '', m = '', cam = S.view || [0, 0, 1], away = {}, ay = VB.y + 13;
    /* その場にいない人は、絵の左の端に札を立てる（3D と同じ） */
    (list || []).forEach(function (a) { [a.from, a.to].forEach(function (id) {
      if (!id || id === 'kataribe' || S.cast[id] || away[id]) return;
      var name = charOf(id).name, w = name.length * 3.8 + 26, q = away[id] = { x: VB.x + 21, y: ay, w: w }; ay += 13;
      m += '<g class="gj-s2-tag" data-id="' + esc(id) + '"><rect x="' + q.x + '" y="' + (q.y - 4) + '" width="' + w + '" height="8" rx="1.8" fill="#fbf5e6" stroke="#5c3f2a" stroke-width=".4" stroke-dasharray="1.4 .8"/><text x="' + (q.x + 2) + '" y="' + (q.y + 1.3) + '" font-size="3.8" fill="#3a2a22">' + esc(name) + '<tspan font-size="3">（ここにいない）</tspan></text></g>';
    }); });
    function onScreen(c) { return [c.x * cam[2] + cam[0], (c.y - 14) * cam[2] + cam[1]]; }
    (list || []).forEach(function (a, i) {
      var kd = KEIGO[a.kind]; if (!kd) return;
      var f = S.cast[a.from], t = S.cast[a.to];
      var p1 = f ? [f.x, f.y - 9] : [W / 2 - 24 + i * 16, H - 2];        // 語り手などは画面の手前から
      var p2 = t ? [t.x, t.y - 16] : [W / 2 + 30, 10];
      if (f && t && f === t) return;
      if (away[a.to] || away[a.from]) {
        var P0, P1, q0 = away[a.from], q1 = away[a.to];
        if (q1) { P1 = f ? [q1.x + q1.w + 1.5, q1.y] : [q1.x - 1.5, q1.y]; P0 = f ? onScreen(f) : q0 ? [q0.x - 1, q0.y] : [VB.x + 3, q1.y - 8]; }
        else { P0 = [q0.x + q0.w, q0.y]; P1 = t ? onScreen(t) : [W / 2, H / 2]; }
        var cx = q1 ? P0[0] : P1[0], cy = q1 ? P1[1] : P0[1], hx = (P0[0] + 2 * cx + P1[0]) / 4, hy = (P0[1] + 2 * cy + P1[1]) / 4;
        m += '<path class="gj-s2-arrow" d="M' + P0[0] + ' ' + P0[1] + ' Q' + cx + ' ' + cy + ' ' + P1[0] + ' ' + P1[1] + '" fill="none" stroke="' + kd[1] + '" stroke-width="1.3" stroke-linecap="round" marker-end="url(#gj-s2-ah-' + a.kind + ')"/>' + kindTag(hx, hy, kd);
        return;
      }
      var mx = (p1[0] + p2[0]) / 2, my = Math.min(p1[1], p2[1]) - 12 - i * 3;
      k += '<path class="gj-s2-arrow" d="M' + p1[0] + ' ' + p1[1] + ' Q' + mx + ' ' + my + ' ' + p2[0] + ' ' + p2[1] + '" fill="none" stroke="' + kd[1] + '" stroke-width="1.3" stroke-linecap="round" marker-end="url(#gj-s2-ah-' + a.kind + ')"/>';
      var lx = (p1[0] + 2 * mx + p2[0]) / 4, ly = (p1[1] + 2 * my + p2[1]) / 4;
      k += kindTag(lx, ly, kd);
    });
    S.layer.arrows.innerHTML = k; S.layer.away.innerHTML = m;
  }
  function kindTag(lx, ly, kd) {
    return '<rect x="' + (lx - 7) + '" y="' + (ly - 3.6) + '" width="14" height="6" rx="1.4" fill="#fbf5e6" stroke="' + kd[1] + '" stroke-width=".4"/><text x="' + lx + '" y="' + (ly + 1) + '" text-anchor="middle" font-size="3.6" fill="' + kd[1] + '">' + kd[0] + '</text>';
  }

  /* ---------- 遊び（簡易版）：必ず完走できる ---------- */
  function stopActivity() {
    if (!S.act) return;
    S.act.dead = true; S.act = null;
    if (S.ctl) S.ctl.innerHTML = '';
    if (S.over) S.over.innerHTML = '';
    if (S.wrap) S.wrap.classList.remove('gj-s2-playing');
  }
  function say(cb, m) {
    try { return Promise.resolve(cb && cb.say ? cb.say(m) : null); } catch (e) { return Promise.resolve(); }
  }
  function stageName(id) {
    var st = G.stageSpec && G.stageSpec.stages && G.stageSpec.stages[id];
    return SLOT_NAME[id] || (st ? st.name : G.chars && G.chars[id] ? G.chars[id].name : '');   // 知らない名は出さない（内部名を画面に漏らさない）
  }
  /** 渡る：道のりを「進む」で進み、events を順に出す。 */
  function wataru(cfg, cb, act) {
    var events = (cfg.events || []).slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
    var who = (cb && cb.pov) || 'you', i = 0;
    var stage = BACK[cfg.stage] ? cfg.stage : 'watadono';
    var a = slotXY(stage, cfg.from) || (stage === 'kokyu' ? STAGE_SLOT.kokyu.kiritsubo : stage === 'watadono' ? STAGE_SLOT.watadono.oku : [130, 30]);
    var b = slotXY(stage, cfg.to) || (stage === 'kokyu' ? STAGE_SLOT.kokyu.seiryoden : stage === 'watadono' ? STAGE_SLOT.watadono.temae : [40, 80]);
    setScene({ stage: stage, light: (S.scene && S.scene.light) || 'day', season: S.scene && S.scene.season, cast: [] });
    addDoll(who, a.slice(), 'stand').classList.add('gj-on');
    /* 図の上では、描いた廊のとおりに小さめの姿で歩く。渡殿では、まっすぐ奥へ */
    var road = stage === 'kokyu' ? ROAD : [a, b];
    if (stage === 'kokyu') { S.cast[who].k = .92; if (a[0] < b[0]) road = ROAD.slice().reverse(); }
    move(0);
    S.wrap.classList.add('gj-s2-playing');
    function move(t) {
      var c = S.cast[who]; if (!c) return;
      var len = road.slice(1).map(function (q, k) { return Math.sqrt(Math.pow(q[0] - road[k][0], 2) + Math.pow(q[1] - road[k][1], 2)); });
      var d = len.reduce(function (m, l) { return m + l; }, 0) * Math.max(0, Math.min(1, t)), k = 0;
      while (k < len.length - 1 && d > len[k]) d -= len[k++];
      var u = len[k] ? d / len[k] : 0;
      c.x = road[k][0] + (road[k + 1][0] - road[k][0]) * u; c.y = road[k][1] + (road[k + 1][1] - road[k][1]) * u; place(who);
      var bar = S.ctl.querySelector('.gj-s2-way i'); if (bar) bar.style.width = Math.round(t * 100) + '%';
    }
    function ui(on) {
      S.ctl.innerHTML = '<div class="gj-s2-way" aria-hidden="true"><span>' + esc(stageName(cfg.from || '')) + '</span><b><i></i></b><span>' + esc(stageName(cfg.to || '')) + '</span></div>' +
        (on ? '<button type="button" class="gj-s2-btn" data-s2="step">進む　▶</button>' : '');
      var btn = S.ctl.querySelector('[data-s2="step"]');
      if (btn) btn.onclick = step;
      move(i === 0 ? 0 : i > events.length ? 1 : (events[i - 1].at || 0));
    }
    function step() {
      if (act.dead) return;
      var e = events[i++];
      ui(false);
      if (!e) {
        move(1);
        return say(cb, cfg.outro ? { x: cfg.outro } : null).then(function () { finish(act, cb, { ok: true, kind: 'wataru' }); });
      }
      move(e.at || 0);
      if (e.fx && cb && cb.meter) cb.meter(e.fx);
      var snd = { door: 'to', block: 'to', dirt: 'kinu' }[e.kind]; if (snd && cb && cb.sfx) cb.sfx(snd);
      if (e.kind === 'block' || e.kind === 'dirt') fx('shake');
      say(cb, { w: e.w, x: e.x, src: e.src }).then(function () { if (!act.dead) ui(true); });
    }
    (cfg.intro ? say(cb, { x: cfg.intro }) : Promise.resolve()).then(function () { if (!act.dead) ui(true); });
  }
  /** 垣間見：垣の隙間をタップして、その向こうの人（targets）を見つける。押す順は自由。 */
  function kaimami(cfg, cb, act) {
    var targets = cfg.targets || [], found = 0, busy = false;
    S.wrap.classList.add('gj-s2-playing');
    if (cfg.stage && BACK[cfg.stage] && S.stage !== cfg.stage) setScene({ stage: cfg.stage, light: (S.scene && S.scene.light) || 'day', cast: targets.map(function (t) { return t.id; }) });
    targets.forEach(function (t, k) { if (!S.cast[t.id]) { addDoll(t.id, AUTO[k % AUTO.length], 'sit'); } });
    sortDolls();
    /* のぞいているのは源氏たち。遊びの間、垣の手前の二人は絵に出さない（3D と同じ） */
    act.away = S.order.filter(function (id) { return /^kaki/.test(S.cast[id].at) && !targets.some(function (t) { return t.id === id; }); });
    act.away.forEach(function (id) { S.cast[id].el.style.display = 'none'; });
    var seen = {}, now = null;
    function name(t) { return t.label || charOf(t.id).name; }
    /* 垣（枠いっぱい）に、人のいる所だけ穴をあける。穴も名札も、その人の画面の上の位置から作る */
    function fenceSVG(holes) {
      var bw = S.box.clientWidth || VB.w * 6, bh = S.box.clientHeight || VB.h * 6;
      var d = 'M0 0H' + bw + 'V' + bh + 'H0Z', rim = '';
      holes.forEach(function (o) {
        var x = o.x / 100 * bw, y = o.y / 100 * bh, rx = o.w / 100 * bw, ry = o.h / 100 * bh;
        var e = 'M' + (x - rx).toFixed(1) + ' ' + y.toFixed(1) + 'a' + rx.toFixed(1) + ' ' + ry.toFixed(1) + ' 0 1 0 ' + (rx * 2).toFixed(1) + ' 0a' + rx.toFixed(1) + ' ' + ry.toFixed(1) + ' 0 1 0 ' + (-rx * 2).toFixed(1) + ' 0Z';
        d += e; rim += e;
      });
      return '<svg class="gj-s2-fencing" viewBox="0 0 ' + bw + ' ' + bh + '" preserveAspectRatio="none" aria-hidden="true"><defs><pattern id="gj-s2-shiba" width="24" height="90" patternUnits="userSpaceOnUse" patternTransform="rotate(3)">' +
        '<rect width="24" height="90" fill="#4a381e"/><path d="M3 0V90M15 0V90" stroke="#6c5632" stroke-width="5"/><path d="M9 0V90M21 0V90" stroke="#5c4828" stroke-width="4"/><path d="M6 0V90M12 0V90M18.4 0V90" stroke="#33260f" stroke-width="1.4"/><path d="M0 44H24" stroke="#2e220f" stroke-width="5"/><path d="M0 42.4H24" stroke="#8a7044" stroke-width="1.2"/></pattern></defs>' +
        '<path d="' + d + '" fill="url(#gj-s2-shiba)" fill-rule="evenodd"/><path d="' + rim + '" fill="none" stroke="#2a1d0a" stroke-width="7" opacity=".55"/><path d="' + rim + '" fill="none" stroke="#8a7044" stroke-width="1.6"/></svg>';
    }
    function tag(t, o) {
      var bw = S.box.clientWidth || VB.w * 6, half = (name(t).length * 6.8 + 12) / bw * 100;
      return '<span class="gj-s2-seen" data-id="' + esc(t.id) + '" style="left:' + Math.max(half, Math.min(100 - half, o.x)).toFixed(2) + '%;top:' + Math.min(94, o.y + o.h).toFixed(2) + '%"><b>' + esc(name(t)) + '</b></span>';
    }
    // まだ見つけていない人物は薄く
    function veil() { targets.forEach(function (t) { if (S.cast[t.id]) S.cast[t.id].el.classList.toggle('gj-veil', !seen[t.id]); }); }
    /* 垣の全体：見つけた人は穴があいて姿と名が見え、まだの人の所は暗い隙間（押すとのぞく） */
    function draw() {
      veil();
      var holes = [], k = '';
      targets.forEach(function (t, j) {
        var o = spot(t.id);
        if (seen[t.id]) { holes.push(o); k += tag(t, o); }
        else k += '<button type="button" class="gj-s2-gap" data-s2="gap" data-i="' + j + '" style="left:' + o.x.toFixed(2) + '%;top:' + o.y.toFixed(2) + '%;width:' + (o.w * 1.5).toFixed(2) + '%;height:' + (o.h * 1.7).toFixed(2) + '%" aria-label="垣の隙間からのぞく（' + (o.x < 34 ? '左' : o.x > 66 ? '右' : '中') + 'の' + (o.y < 55 ? '奥' : '手前') + '）">隙間</button>';
      });
      S.over.innerHTML = fenceSVG(holes) + k;
      Array.prototype.forEach.call(S.over.querySelectorAll('[data-s2="gap"]'), function (b) { b.onclick = function () { peek(targets[+b.getAttribute('data-i')]); }; });
      S.ctl.innerHTML = '<p class="gj-s2-note">垣の隙間をタップしてのぞく（' + found + '／' + targets.length + '）</p>';
    }
    /* のぞいている間：その人に寄り、その人のいる所だけ垣を開く */
    function open(t) {
      veil(); focus(t.id); speak(t.id);
      var o = spot(t.id); o.w *= 1.45; o.h *= 1.35;
      S.over.innerHTML = fenceSVG([o]) + tag(t, o);
      S.ctl.innerHTML = '';
    }
    act.redraw = function () { if (now) open(now); else if (found < targets.length && S.over.firstChild) draw(); };
    function peek(t) {
      if (act.dead || busy || !t || seen[t.id]) return;
      busy = true; found++; seen[t.id] = 1; now = t;
      open(t);
      if (t.gen && cb && cb.gen) cb.gen(t.gen);
      say(cb, { x: t.x, src: 'gen' })
        .then(function () { return t.yaku ? say(cb, { x: t.yaku }) : null; })
        .then(function () {
          if (act.dead) return;
          busy = false; now = null; focus('wide'); speak(null);
          if (found < targets.length) return draw();
          S.over.innerHTML = '';   // みな見つけたら、垣ごしの部屋ぜんたいを見せて結ぶ
          return say(cb, cfg.outro ? { x: cfg.outro } : null).then(function () { finish(act, cb, { ok: true, kind: 'kaimami', found: found }); });
        });
    }
    (cfg.intro ? say(cb, { x: cfg.intro }) : Promise.resolve()).then(function () {
      if (act.dead) return;
      if (!targets.length) return finish(act, cb, { ok: true, kind: 'kaimami', found: 0 });
      draw();
    });
  }
  function finish(act, cb, result) {
    if (act.dead) return;
    stopActivity();
    Object.keys(S.cast).forEach(function (id) { S.cast[id].el.classList.remove('gj-veil'); });
    (act.away || []).forEach(function (id) { if (S.cast[id]) S.cast[id].el.style.display = ''; });
    if (cb && cb.done) cb.done(result);
  }
  function activity(kind, cfg, cb) {
    stopActivity();
    var act = S.act = { dead: false };
    cfg = cfg || {};
    if (kind === 'wataru') wataru(cfg, cb, act);
    else if (kind === 'kaimami') kaimami(cfg, cb, act);
    else { setTimeout(function () { finish(act, cb, { ok: true, skipped: true }); }, 0); }
    return { stop: function () { if (S.act === act) stopActivity(); else act.dead = true; } };
  }

  G.Stage2D = {
    is3D: false, supported: supported, mount: mount, unmount: unmount, resize: resize, setQuality: setQuality,
    setScene: setScene, focus: focus, speak: speak, pose: pose, fx: fx, arrows: arrows, activity: activity,
    dollSVG: dollSVG, _state: S
  };
})(typeof window !== 'undefined' ? window : globalThis);
