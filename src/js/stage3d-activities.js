/* 3D の遊び —— 渡殿を渡る（wataru）と垣間見（kaimami）。window.GENJI.S3A[kind](ctx, act, cfg, cb, finish)
 * stage3d.js の activity() から呼ばれる。act.frame(dt, t) を置くと、その間のカメラはここが動かす。
 * 操作のボタンは ctx.S.ui（文字の窓より上の領域）の中に gj3- クラスで作る。 */
(function (root) {
  'use strict';
  var G = root.GENJI = root.GENJI || {}, T = root.THREE, PI = Math.PI;
  var A = G.S3A = G.S3A || {};
  if (!T) return;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* 画面をなぞって見回す。返り値の off() で外す。onDrag(dx, dy) は画面の幅に対する割合 */
  function dragLook(S, onDrag, onTap) {
    var cv = S.cv, id = null, lx = 0, ly = 0, sx = 0, sy = 0, st = 0, far = false;
    function down(e) { id = e.pointerId; lx = sx = e.clientX; ly = sy = e.clientY; st = Date.now(); far = false; try { cv.setPointerCapture(id); } catch (x) {} }
    function move(e) { if (e.pointerId !== id) return; if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 10) far = true; onDrag((e.clientX - lx) / Math.max(1, S.w), (e.clientY - ly) / Math.max(1, S.h)); lx = e.clientX; ly = e.clientY; e.preventDefault(); }
    /* 動かさずに押して離したら「押した」（その場所を onTap へ。キャンバスの中の座標） */
    function up(e) {
      if (e.pointerId !== id) return; id = null;
      if (onTap && !far && Date.now() - st < 900) { var r = cv.getBoundingClientRect(); onTap(e.clientX - r.left, e.clientY - r.top); }
    }
    cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    return function () { cv.style.touchAction = ''; cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); };
  }
  function keys(map) {
    function kd(e) { if (map[e.key]) { map[e.key](true, e); } }
    function ku(e) { if (map[e.key]) { map[e.key](false, e); } }
    root.addEventListener('keydown', kd); root.addEventListener('keyup', ku);
    return function () { root.removeEventListener('keydown', kd); root.removeEventListener('keyup', ku); };
  }
  function button(ctx, cls, html, parent) { var b = ctx.div(cls, parent, 'button'); b.type = 'button'; b.innerHTML = html; return b; }

  /* ================= 渡殿を渡る ================= */
  A.wataru = function (ctx, act, cfg, cb, finish) {
    var S = ctx.S, K = G.S3K, SETS = G.S3S, node = S.node || {};
    var narrow = cfg.stage === 'watadono';   // 廊ひとつ分を近くで歩く
    var set = ctx.load({ stage: 'kokyu', light: node.light || 'day', season: node.season || 'summer', cast: [] }, { custom: function (env) { return SETS.walk(env, cfg); }, noShadow: true });
    var P = set.path, s0 = narrow ? P.len * 0.40 : 0, s1 = narrow ? P.len * 0.74 : P.len, span = s1 - s0;
    var s = s0, yaw = 0, pitch = 0, bob = 0, blockT = 0, hold = false, auto = false, busy = true, ended = false;
    var events = (cfg.events || []).slice().sort(function (a, b) { return a.at - b.at; }), ei = 0, doors = [];
    /* 速さ：自動なら全行程を十数秒で歩く（本文を読む間は少しゆるめ、読み終える前に次の出来事へは進まない）。全体で 1 分を大きく下回る */
    var speed = span / (narrow ? 11 : 15), autoSpeed = span / (narrow ? 10 : 14);
    var readLeft = 0, standLeft = 0;   // いま出ている文を読む残り時間・立ち止まる残り時間（秒）
    function readTime(x) { return clamp(String(x || '').replace(/[{}|【】「」]/g, '').length * 0.085, 2.2, 6); }
    var destination = narrow ? '奥の戸口まで' : '清涼殿まで';
    S.fovOver = S.w / S.h < 0.8 ? 62 : 50; ctx.resize();

    /* 小さな地図：いまどこか、あとどれだけか */
    var ui = S.ui, map = ctx.div('gj3-map gj3-plate', ui), mc = ctx.div('', map, 'canvas'), cap = ctx.div('gj3-map-cap', map);
    mc.width = 264; mc.height = 196;
    var background = mc.ownerDocument.createElement('canvas');
    background.width = mc.width; background.height = mc.height;
    var plan = background.getContext('2d'), g2 = mc.getContext('2d'), PL = SETS.PLAN;
    var bx0 = -30, bx1 = 30, bz0 = -30, bz1 = 14, sc = Math.min(mc.width / (bx1 - bx0), mc.height / (bz1 - bz0));
    function mx(x) { return (x - bx0) * sc; } function mz(z) { return (z - bz0) * sc; }
    PL.halls.forEach(function (h) {
      var me = /kiritsubo|shigei/.test(h.id) || /桐壺/.test(h.name), target = /清涼殿/.test(h.name), ko = /弘徽殿/.test(h.name);
      plan.fillStyle = me ? '#c9a9d6' : target ? '#e9c46a' : ko ? '#d9534f' : '#d8cdb0'; plan.strokeStyle = '#5c3f2a'; plan.lineWidth = 1;
      plan.fillRect(mx(h.x - h.w / 2), mz(h.z - h.d / 2), h.w * sc, h.d * sc); plan.strokeRect(mx(h.x - h.w / 2), mz(h.z - h.d / 2), h.w * sc, h.d * sc);
    });
    /* 名：桐壺・弘徽殿・清涼殿の三つだけ（いちばん遠いこと、弘徽殿の脇を通ることが読めるように） */
    plan.textAlign = 'center'; plan.textBaseline = 'middle'; plan.font = 'bold 25px serif'; plan.fillStyle = '#2a1a10';
    PL.halls.forEach(function (h) { var c = { kiritsubo: '桐', kokiden: '弘', seiryoden: '清' }[h.id]; if (c) plan.fillText(c, mx(h.x), mz(h.z)); });
    plan.strokeStyle = 'rgba(181,67,46,.45)'; plan.lineWidth = 3; plan.setLineDash([5, 4]); plan.beginPath();
    PL.route.forEach(function (q, i) { if (i) plan.lineTo(mx(q[0]), mz(q[1])); else plan.moveTo(mx(q[0]), mz(q[1])); });
    plan.stroke();
    var mapAt = null, lastDistance = null;
    function drawMap() {
      if (s !== mapAt) {
        mapAt = s;
        g2.clearRect(0, 0, mc.width, mc.height);
        g2.drawImage(background, 0, 0);
        /* 歩いたところは濃い実線で（残りは点線のまま）。数字の「あと何間」と同じ s から描く */
        g2.strokeStyle = '#b5432e'; g2.lineWidth = 3.5; g2.lineCap = 'round'; g2.beginPath();
        for (var ss = s0, first = true; ss <= s + 0.01; ss += Math.max(0.5, span / 80)) { var pq = P.at(Math.min(ss, s)); if (first) { g2.moveTo(mx(pq.x / set.SC), mz(pq.z / set.SC)); first = false; } else g2.lineTo(mx(pq.x / set.SC), mz(pq.z / set.SC)); }
        g2.stroke();
        var q = P.at(s); g2.fillStyle = '#b5432e'; g2.beginPath(); g2.arc(mx(q.x / set.SC), mz(q.z / set.SC), 6, 0, PI * 2); g2.fill();
        g2.strokeStyle = '#fff'; g2.lineWidth = 2; g2.stroke();
        var lx = clamp(mx(q.x / set.SC), 42, mc.width - 42), my = mz(q.z / set.SC), ly = my > 36 ? my - 21 : my + 22;
        g2.font = 'bold 19px sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.lineWidth = 5; g2.strokeStyle = 'rgba(255,250,236,.95)'; g2.strokeText('いまここ', lx, ly); g2.fillStyle = '#b5432e'; g2.fillText('いまここ', lx, ly);
      }
      var distance = ended ? 0 : Math.max(1, Math.round((s1 - s) / SETS.KEN));
      if (lastDistance !== distance) {
        lastDistance = distance;
        cap.innerHTML = ended ? '<b>着いた</b>' : destination + ' あと <b>' + distance + '</b> 間';
      }
    }
    var go = button(ctx, 'gj3-go', '進む<small>押し続ける</small>', ui);
    go.disabled = true;
    var au = button(ctx, 'gj3-auto gj3-plate', '自動で歩く', ui); au.setAttribute('data-a3', 'auto');
    au.setAttribute('aria-pressed', 'false');
    var hint = ctx.div('gj3-hint gj3-plate', ui);
    function hintText() {
      hint.textContent = auto ? '自動で歩いています。本文は歩きながら読めます（「止まる」で立ち止まる）' :
        '「進む」を押し続けて歩く（↑キー・W でも）。「自動で歩く」なら手を離して読めます';
    }
    hintText();
    var shade = ctx.div('gj3-shade', ui);
    var still = 0;   // 立ち止まっている時間（秒）。4 秒で操作の説明を戻す
    function setHold(v) { hold = v; go.classList.toggle('gj3-on', v); if (v) { still = 0; if (!busy) hint.style.opacity = 0; } }
    go.addEventListener('pointerdown', function (e) { e.preventDefault(); setHold(true); try { go.setPointerCapture(e.pointerId); } catch (x) {} });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { go.addEventListener(n, function () { setHold(false); }); });
    go.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    au.addEventListener('click', function () {
      auto = !auto;
      au.classList.toggle('gj3-on', auto);
      au.setAttribute('aria-pressed', String(auto));
      au.textContent = auto ? '止まる' : '自動で歩く';
      hint.style.opacity = 1; hintText();
    });
    var offDrag = dragLook(S, function (dx, dy) { yaw = clamp(yaw - dx * 2.6, -1.9, 1.9); pitch = clamp(pitch - dy * 1.4, -0.5, 0.45); });
    var offKeys = keys({ ArrowUp: function (d, e) { setHold(d); e.preventDefault(); }, w: setHold, ' ': function (d, e) { if (!busy) { setHold(d); e.preventDefault(); } },
      ArrowLeft: function (d) { if (d) yaw = clamp(yaw + 0.25, -1.9, 1.9); }, ArrowRight: function (d) { if (d) yaw = clamp(yaw - 0.25, -1.9, 1.9); } });
    act.cleanup = function () { offDrag(); offKeys(); };

    /* 供の女房：右の少し前を行く。「あやしきわざ」では足を止めて立ちすくむ。
     * 本文は「何をしたか」を書かない。だから床には何も置かず、立ちすくむ人・裾・暗さ・衣ずれの音だけで見せる */
    var guide = events.some(function (e) { return e.kind === 'dirt'; }) ? ctx.addFig({ id: 'nyobo', pos: [0, 0, 0, 0], pose: 'stand' }) : null, guideS = s0 + 3, frozen = false;
    function walkGuide(dt) {
      if (!guide) return;
      if (frozen && s > guideS - 1.7) frozen = false;
      var to = frozen ? guideS : Math.max(guideS, s + 3);
      doors.forEach(function (door) { if (door.at > s) to = Math.min(to, door.at - 0.7); });
      guideS += clamp(to - guideS, 0, dt * 3.2);
      var q = P.at(guideS), side = S.w / S.h < 0.8 ? -0.42 : frozen ? 0.25 : 0.62;
      guide.root.position.set(q.x - q.dz * side, 0, q.z + q.dx * side); guide.root.rotation.y = Math.atan2(q.dx, q.dz) + (frozen ? 0.9 : 0);
    }
    /* 戸など、その場で置くもの */
    function across(at, h, th, col, y) {
      var q = P.at(at), m = K.bx(set.dynRoot, set.wd + 0.2, h, th, K.mat(col), q.x, y, q.z);
      m.rotation.y = Math.atan2(q.dx, q.dz); return m;
    }
    function clearDoors() { doors.forEach(function (door) { set.dynRoot.remove(door.mesh); }); doors = []; shade.classList.remove('gj3-on'); }
    function stage(ev) {
      var k = ev.kind, PH = SETS.PH || 2.6;
      if (ev.w === 'nyobo' || k && k !== 'dirt') { frozen = false; shade.classList.remove('gj3-kage'); }   // 女房が「先に参ります」と言うまで、立ちすくんだまま
      if (k !== 'door' && k !== 'block' && doors.length) { clearDoors(); yaw = 0; }   // 次の出来事で戸は開く
      if (k === 'door') doors.push({ at: s + 4.2, mesh: across(s + 4.2, PH, 0.14, '#4a2f1c', PH / 2) });
      else if (k === 'block') { doors.push({ at: s - 4.5, mesh: across(s - 4.5, PH, 0.14, '#4a2f1c', PH / 2) }); shade.classList.add('gj3-on'); yaw = PI * 0.92; }
      else if (k === 'dirt') { frozen = true; pitch = -0.2; shade.classList.add('gj3-kage'); ctx.fx('dim'); }
      else if (k === 'whisper') { yaw = (ei % 2 ? 1 : -1) * 1.1; ctx.fx('dim'); }
      else if (doors.length) { clearDoors(); yaw = 0; }
    }
    /* 原文を引く出来事（語り手の「…」。あとの問いの根拠になる）は、自動で歩いていても「次へ」まで立ち止まって読む */
    function isGen(ev) { return ev.src === 'gen' || ev.w === 'kataribe' && /「/.test(ev.x || ''); }
    /* そのほかの出来事：文は「歩きながら」窓に流す（次へは要らない）。振り返った（block）ときだけ、読むあいだ立ち止まる */
    var lookBackT = 0;
    function fire(ev) {
      stage(ev);
      if (ev.fx && cb.meter) try { cb.meter(ev.fx); } catch (x) {}
      var snd = { door: 'to', block: 'to', dirt: 'kinu' }[ev.kind]; if (snd && cb.sfx) try { cb.sfx(snd); } catch (x) {}
      if (isGen(ev)) {
        busy = true; readLeft = standLeft = lookBackT = 0; hint.style.opacity = 0; go.classList.add('gj3-wait'); go.setAttribute('aria-disabled', 'true');
        ctx.say(cb, { w: ev.w, x: ev.x, src: ev.src }).then(function () {
          if (act.dead) return;
          busy = false; still = 0; if (ev.kind === 'dirt') lookBackT = 0.01;
          go.classList.remove('gj3-wait'); go.removeAttribute('aria-disabled');
        });
        return;
      }
      readLeft = readTime(ev.x);
      if (ev.kind === 'block') standLeft = readLeft;
      lookBackT = (ev.kind === 'whisper' || ev.kind === 'dirt') ? Math.min(readLeft, 2.4) : 0;
      ctx.say(cb, { w: ev.w, x: ev.x, flow: true });
    }
    act.frame = function (dt, t, elapsed) {
      var real = Math.min(elapsed === undefined ? dt : elapsed, 1);   // 描画が重い端末でも、歩く速さは実時間で
      if (!busy) { readLeft = Math.max(0, readLeft - real); standLeft = Math.max(0, standLeft - real); }
      if (lookBackT > 0 && !busy) { lookBackT -= real; if (lookBackT <= 0) { yaw = 0; pitch = 0; } }
      var nextEvent = events[ei], limit = nextEvent ? s0 + span * nextEvent.at : s1;
      var moving = !busy && !ended && (hold || auto) && standLeft <= 0, doorStop = s1;
      doors.forEach(function (door) { if (door.at >= s) doorStop = Math.min(doorStop, door.at - (guide ? 2.4 : 1.2)); });
      if (doorStop <= s && doorStop < limit && !busy) {
        // 戸の前：読み終えるまで待つと、戸は何事もなかったように開く（進めなくならない）
        blockT += real;
        if (blockT >= Math.max(1.6, readLeft)) { clearDoors(); blockT = 0; }
      } else {
        blockT = 0;
        if (moving) {
          var v = (auto ? autoSpeed : speed) * (readLeft > 0 ? 0.6 : 1);
          s = Math.min(limit, doorStop, s + v * real);
          bob += dt * 7;
        }
      }
      if (!hold && !busy) { yaw += (0 - yaw) * (1 - Math.exp(-dt * 0.6)); }
      var q = P.at(s), d = P.dir(s, 1.4), a = Math.atan2(d[0], d[1]) + yaw, cam = S.camera, eye = 1.36 + Math.sin(bob) * 0.025;
      cam.position.set(q.x, eye, q.z);
      cam.lookAt(q.x + Math.sin(a) * Math.cos(pitch), eye + Math.sin(pitch), q.z + Math.cos(a) * Math.cos(pitch));
      // 最後の曲がり角からは軒先を見渡す。道の終点は殿舎内なので壁を通り抜けない。
      if (!narrow && set.destination && s >= s1 - span * .10) {
        var hall = set.destination;
        cam.position.set(hall.x + 10, hall.height + 2, hall.eaves - 12);
        cam.lookAt(hall.x, 2.5, hall.eaves + 3);
      }
      walkGuide(real);
      S.cam.t.set(q.x, 1, q.z); S.cam.dist = 8;
      drawMap();
      if (busy || ended) return;
      if (moving) still = 0; else if ((still += real) >= 4) hint.style.opacity = 1;
      if (nextEvent && s >= limit - 0.001 && readLeft <= 0) { ei++; fire(nextEvent); return; }
      if (s >= s1 - 0.001 && ei >= events.length && readLeft <= 0) {
        ended = true; busy = true; go.disabled = au.disabled = true; hint.style.opacity = 0; clearDoors(); drawMap();
        ctx.say(cb, cfg.outro).then(function () { finish({ ok: true, kind: 'wataru' }); });
      }
    };
    drawMap();
    ctx.say(cb, cfg.intro).then(function () { if (!act.dead) { busy = false; go.disabled = false; hintText(); } });
  };

  /* ================= 垣間見 ================= */
  A.kaimami = function (ctx, act, cfg, cb, finish) {
    var S = ctx.S, node = S.node || {}, targets = (cfg.targets || []).slice();
    var cast = (node.cast || []).filter(function (c) { var id = typeof c === 'string' ? c : c.id; return id !== 'genji' && id !== 'koremitsu'; });
    var has = {}; cast.forEach(function (c) { has[typeof c === 'string' ? c : c.id] = 1; });
    var DEF = { amagimi: { at: 'kami', pose: 'pray' }, otona: { at: 'nakaR', pose: 'sit' }, warawabe: { at: 'shimo', pose: 'stand' }, murasaki: { at: 'naka', pose: 'stand' }, shonagon: { at: 'kamiR', pose: 'sit' }, inuki: { at: 'shimoR', pose: 'stand' } };
    targets.forEach(function (t) { if (!has[t.id]) { cast.push({ id: t.id, at: (DEF[t.id] || {}).at, pose: (DEF[t.id] || {}).pose }); has[t.id] = 1; } });
    var set = ctx.load({ stage: 'soubou', light: node.light || 'dusk', season: node.season || 'spring', cast: cast }, { kaimami: true, noShadow: true });
    var fence = set.fence || { z: 6.2, eye: 1.2 };
    /* 垣から一歩さがった所から、望遠ぎみに。手前の小柴垣が画面に掛かり、部屋は垣の向こうに遠く見える */
    S.fovOver = S.w / S.h < 0.8 ? 50 : 40; ctx.resize();
    ctx.fx('mist');
    /* touched：見回す・人を押すなどの最初の操作をしたか。するまでは、輪に人が入っても見つけたことにしない */
    var touched = false, moved = 0, rustleT = 0, rustleWait = 0;
    var x = 0.4, tx = 0.4, pitch = 0, tp = 0, found = {}, nFound = 0, busy = true, dwellSince = 0, cur = null, autoT = null, done = false;
    /* 走り来たる女子は、ほかの人を見つけたあとで走ってくる */
    var runner = S.figs.murasaki && targets.some(function (t) { return t.id === 'murasaki'; }) ? S.figs.murasaki[0] : null, runT = -1, runTo = null, runFrom = null;
    if (runner) { runTo = runner.root.position.clone(); var d0 = set.slots.to || [6, -0.6]; runFrom = new T.Vector3(d0[0], runTo.y, d0[1]); runner.root.visible = false; }
    function avail(t) { return !found[t.id] && S.figs[t.id] && (t.id !== 'murasaki' || !runner || runT >= 1); }

    var ui = S.ui, vig = ctx.div('gj3-vig', ui);
    /* 目の前の柴（ピントの外れた前ぼけ）。見回すと、奥の部屋より速く横へ流れる */
    var bok = ctx.div('gj3-kaki', ui, 'canvas'), bokW = 0;
    function drawBok() {
      var w = Math.max(1, S.w), h = Math.max(1, S.h * (1 - S.panel)), W = Math.round(w * 1.8), g2 = bok.getContext('2d'), rr = G.S3K.rng(83), i;
      if (W === bokW) return; bokW = W; bok.width = Math.round(W / 2); bok.height = Math.round(h / 2); g2.scale(0.5, 0.5);
      bok.style.width = W + 'px'; bok.style.height = h + 'px';
      for (i = 0; i < 46; i++) {
        var x = rr() * W, cen = Math.abs(x / W - 0.5) * 2, edge = Math.abs(((x % w) / w) - 0.5) * 2;
        if (edge < 0.42 && rr() < 0.75) continue;                       /* 真ん中はすき間を多めに */
        var bw = 10 + rr() * (edge > 0.7 ? 60 : 26), tilt = (rr() - 0.5) * 0.12;
        var gr = g2.createLinearGradient(x - bw, 0, x + bw, 0);
        gr.addColorStop(0, 'rgba(38,26,16,0)'); gr.addColorStop(0.3, 'rgba(52,36,22,.88)'); gr.addColorStop(0.7, 'rgba(70,50,30,.9)'); gr.addColorStop(1, 'rgba(38,26,16,0)');
        g2.save(); g2.translate(x, h); g2.rotate(tilt); g2.fillStyle = gr; g2.fillRect(-bw, -h * (0.55 + rr() * 0.6), bw * 2, h * 1.2); g2.restore();
      }
      g2.strokeStyle = 'rgba(60,44,26,.8)'; g2.lineCap = 'round';
      for (i = 0; i < 40; i++) {     /* 小枝 */
        var x0 = rr() * W, y0 = h * (0.2 + rr() * 0.8), e2 = Math.abs(((x0 % w) / w) - 0.5) * 2; if (e2 < 0.5) continue;
        g2.lineWidth = 3 + rr() * 6; g2.beginPath(); g2.moveTo(x0, y0); g2.quadraticCurveTo(x0 + (rr() - 0.5) * 120, y0 - 60 - rr() * 80, x0 + (rr() - 0.5) * 200, y0 - 120 - rr() * 120); g2.stroke();
      }
    }
    var controls = ctx.div('gj3-kaimami-controls', ui);
    controls.hidden = true;
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', '垣間見の操作');
    controls.setAttribute('aria-describedby', 'gj3-kaimami-hint');
    var ret = button(ctx, 'gj3-reticle', '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/><circle class="gj3-ring" cx="50" cy="50" r="46" stroke-dasharray="289" stroke-dashoffset="289"/></svg>', controls);
    ret.setAttribute('data-a3', 'peek');
    ret.setAttribute('aria-label', '輪の中の人を見る');
    ret.disabled = true;
    var ring = ret.querySelector('.gj3-ring');
    var note = ctx.div('gj3-note gj3-plate', controls), hint = ctx.div('gj3-hint gj3-plate', controls);
    note.setAttribute('role', 'status');
    var cl = button(ctx, 'gj3-chev gj3-l', '‹', controls), cr = button(ctx, 'gj3-chev gj3-r', '›', controls);
    cl.setAttribute('aria-label', '左を見る'); cr.setAttribute('aria-label', '右を見る');
    var au = button(ctx, 'gj3-auto gj3-plate', '手がかり', controls); au.setAttribute('data-a3', 'auto');
    hint.id = 'gj3-kaimami-hint';
    var HINT = {
      start: 'まず画面をなぞるか〈 〉で見回して。人の顔を輪の中に入れ、輪が金色に満ちるまで、そのまま待ちます',
      kasa: '柴が、かさりと鳴った。——身を縮めて、息をひそめる（ゆっくり動かせば、音は立ちません）',
      next: 'ほかにも人がいます。画面をなぞるか〈 〉で見回して、次の人の顔を輪の中へ',
      look: '人の顔を輪の中に入れ、輪が金色に満ちるまでそのまま。見回すには画面をなぞるか〈 〉、人を押すとその人へ向きます',
      hold: 'とらえました。輪が満ちるまで、そのまま……（輪を押してもよい）',
      lost: '光っている〈 〉の方に、まだ人がいます。「手がかり」を押すと、その人へ向きます',
      miss: 'そこには人がいません。人の顔のあたりを押すか、〈 〉で見回しましょう'
    }, hintNow = '';
    function setHint(k) { if (hintNow === k) return; hintNow = k; hint.textContent = HINT[k]; hint.classList.toggle('gj3-hint-on', k === 'hold'); }
    setHint('start');
    var idle = 0, missT = 0;
    function upNote() { note.innerHTML = 'あと <b>' + (targets.length - nFound) + '</b>'; }
    upNote();
    function nearest() { var best = null, bd = 1e9; targets.forEach(function (t) { if (!avail(t)) return; var p = S.figs[t.id][0].root.position, d = Math.abs(p.x - x); if (d < bd) { bd = d; best = t; } }); return best; }
    function look(dx, dy) {
      if (busy || done) return;
      touched = true;
      var nx = clamp(tx + dx, -4.2, 5.6); moved += Math.abs(nx - tx); tx = nx;
      if (moved > 2.6 && rustleWait <= 0) rustle();
      tp = clamp(tp + dy, -0.3, 0.4);
      autoT = null; idle = 0;
    }
    /* 急に大きく見回すと、目の前の柴が鳴り、一瞬身を縮める（気配の演出だけ。失敗にも足止めにもしない） */
    function rustle() {
      moved = 0; rustleT = 1.1; rustleWait = 5; missT = 2.6; setHint('kasa');
      vig.classList.add('gj3-kasa');
      if (G.UI && G.UI.sfx) try { G.UI.sfx('kaze'); } catch (e) {}
    }
    /* 始めは、誰の顔も輪に入らない所からのぞく（操作を覚える前に見つかってしまわないように） */
    function emptyLook() {
      var cz = fence.z + 1.2, k = 2 * Math.tan(S.camera.fov * PI / 360) / Math.max(1, S.h), r = (ret.offsetWidth || 130) * 0.62 * k * 1.25, best = 0.4, bd = 1e9, i;
      for (i = 0; i <= 49; i++) {
        var c = -4.2 + i * 0.2, ok = targets.every(function (t) { if (!avail(t)) return true; var p = ctx.headOf(t.id, new T.Vector3()); return !p || Math.abs(p.x - c) > r * (cz - p.z); });
        if (ok && Math.abs(c - 0.4) < bd) { bd = Math.abs(c - 0.4); best = c; }
      }
      return best;
    }
    /* 画面の人を押したら、その人の顔が輪の真ん中に来るよう向く（あとは輪が満ちるのを待つだけ） */
    function tapAt(px, py) {
      if (busy || done) return;
      var best = null, bd = Math.max(56, Math.min(S.w, S.h) * 0.14);
      targets.forEach(function (t) {
        if (!avail(t)) return;
        var p = ctx.headOf(t.id, v); if (!p) return; var q = ctx.scr(p);
        if (q[2] > 1) return;
        var d = Math.sqrt(Math.pow(q[0] - px, 2) + Math.pow(q[1] - (py + S.h * 0.04), 2));   // 顔から胸のあたりまでを当たりにする
        if (d < bd) { bd = d; best = t; }
      });
      touched = true;
      if (best) { autoT = best; idle = 0; } else { missT = 2.4; setHint('miss'); }
    }
    cl.addEventListener('click', function () { look(-1.1, 0); });
    cr.addEventListener('click', function () { look(1.1, 0); });
    ret.addEventListener('click', function () { if (cur && !busy && !done) { touched = true; discover(cur); } });
    au.addEventListener('click', function () { if (!busy && !done) { touched = true; autoT = nearest(); } });
    var offDrag = dragLook(S, function (dx, dy) { look(-dx * 7.5, -dy * 0.8); }, tapAt);
    var offKeys = keys({
      ArrowLeft: function (d) { if (d) look(-1.1, 0); }, ArrowRight: function (d) { if (d) look(1.1, 0); },
      ArrowUp: function (d) { if (d) look(0, 0.08); }, ArrowDown: function (d) { if (d) look(0, -0.08); }
    });
    act.cleanup = function () { offDrag(); offKeys(); };
    var v = new T.Vector3();
    x = tx = emptyLook();

    /* 見つけた人：読むあいだ、手前の垣・柱・簾をよけて、顔の見える所まで寄る */
    var shown = null, shownK = 0, look3 = new T.Vector3();
    /* 見つけた人の印：頭の上に小さな札。見回すと一緒に動く */
    var pins = [];
    function pinUp() {
      pins.forEach(function (p) {
        var h = ctx.headOf(p.id, v), q = h && ctx.scr(h.setY(h.y + 0.34)), on = !busy && !done && q && q[2] <= 1 && q[0] > 0 && q[0] < S.w;
        p.el.hidden = !on; if (on) p.el.style.transform = 'translate(-50%,-100%) translate(' + q[0].toFixed(0) + 'px,' + Math.max(96, q[1]).toFixed(0) + 'px)';
      });
    }
    function discover(t) {
      busy = true; shown = ctx.lookAt3(t.id);
      controls.hidden = true;
      found[t.id] = 1; nFound++; upNote();
      var pin = ctx.div('gj3-pin', ui); pin.hidden = true; pin.textContent = '✓ ' + String(t.label || '見つけた').replace(/（.*/, ''); pins.push({ id: t.id, el: pin });
      cur = autoT = null;
      ret.disabled = true;
      ring.setAttribute('stroke-dashoffset', 289);
      ret.classList.remove('gj3-hit');
      if (t.gen && cb.gen) try { cb.gen(t.gen); } catch (e) {}
      ctx.say(cb, { w: 'kataribe', x: t.x, src: 'gen' })
        .then(function () { return t.yaku ? ctx.say(cb, { x: '（' + (t.label || '') + '）' + t.yaku }) : null; })
        .then(function () {
          if (act.dead) return;
          if (nFound < targets.length) { ctx.lookAt3(null); shown = null; }
          if (nFound >= targets.length) { done = true; return ctx.say(cb, cfg.outro).then(function () { finish({ ok: true, kind: 'kaimami', found: nFound }); }); }
          if (runner && runT < 0 && targets.every(function (q) { return q.id === 'murasaki' || found[q.id]; })) { runT = 0; runner.root.visible = true; runner.setPose('run'); }
          /* 再開のあとも、一度見回すか人を押すまでは判定しない（たまたま輪の中にいる次の人が、勝手に見つからないように） */
          touched = false; moved = 0; cur = null;
          busy = false; controls.hidden = false; idle = 0; setHint('next');
        });
    }
    act.frame = function (dt) {
      if (runner && runT >= 0 && runT < 1) {
        runT = Math.min(1, runT + dt / 2.2);
        runner.root.position.lerpVectors(runFrom, runTo, runT * runT * (3 - 2 * runT));
        if (runT >= 1) runner.setPose('stand');
      }
      drawBok();
      bok.style.transform = 'translateX(' + (-(S.w * 0.4) - (x - 0.7) / 4.9 * S.w * 0.36).toFixed(1) + 'px)';
      var cam = S.camera, eye = fence.eye != null ? fence.eye + 0.1 : 1.2, cz = fence.z + 1.2;
      if (autoT && S.figs[autoT.id]) {   // 手がかり：その人の頭が輪の真ん中に来る向きへ
        var hp = ctx.headOf(autoT.id, v);
        if (hp) { tx = clamp(hp.x, -4.2, 5.6); tp = clamp(((hp.y - eye) / Math.max(0.5, cz - hp.z) * 8 + 0.12) / 6, -0.3, 0.4); }
      }
      moved = Math.max(0, moved - dt * 3.2); rustleWait -= dt;   // ゆっくり動かすぶんには溜まらない
      var duck = 0;
      if (rustleT > 0) { rustleT -= dt; duck = Math.sin(clamp(rustleT / 1.1, 0, 1) * PI) * 0.12; if (rustleT <= 0) vig.classList.remove('gj3-kasa'); }
      pitch += (tp - pitch) * (1 - Math.exp(-dt * 4));
      x += (tx - x) * (1 - Math.exp(-dt * 4));
      eye -= duck;
      cam.position.set(x, eye, cz);
      look3.set(x, eye - 0.12 + pitch * 6, cz - 8);
      shownK += ((shown ? 1 : 0) - shownK) * (1 - Math.exp(-dt * 3.4)); if (shownK < 0.004) shownK = 0;
      if (shown) act.shown = shown;
      if (shownK && act.shown) { cam.position.lerp(act.shown.p, shownK); look3.lerp(act.shown.t, shownK); }
      bok.style.opacity = vig.style.opacity = (1 - shownK * 0.92).toFixed(2);
      cam.lookAt(look3);
      // 見回す間も、人物といまの視点との間に立つ柱や巻き簾を透かす。
      ctx.fadePeople(cam.position, shown ? [shown.id] : targets.filter(avail).map(function (t) { return t.id; }));
      cam.updateMatrixWorld();
      S.cam.t.set(x, 1, 0); S.cam.dist = 7;
      pinUp();
      if (busy || done) return;
      if (missT > 0) missT -= dt;
      /* 輪の中にとらえているか */
      var cx = S.w / 2, cy = S.h * (1 - S.panel) / 2, r = ret.offsetWidth * 0.62, hit = null, hd = 1e9;
      targets.forEach(function (t) {
        if (!touched || !avail(t)) return;
        var p = ctx.headOf(t.id, v); if (!p) return; var q = ctx.scr(p);
        if (q[2] > 1) return; var d = Math.sqrt(Math.pow(q[0] - cx, 2) + Math.pow(q[1] - cy, 2));
        if (d < r && d < hd) { hd = d; hit = t; }
      });
      var now = root.performance.now();
      if (hit !== cur) {
        cur = hit; dwellSince = now;
        ret.disabled = !hit;
        ret.classList.toggle('gj3-hit', !!hit);
        ring.setAttribute('stroke-dashoffset', 289);
      }
      if (hit) {
        idle = 0;
        var progress = Math.min(1, (now - dwellSince) / 900);
        ring.setAttribute('stroke-dashoffset', 289 * (1 - progress));
        setHint('hold');
        if (progress === 1) { cl.classList.remove('gj3-show'); cr.classList.remove('gj3-show'); discover(hit); return; }
      } else idle += dt;
      /* しばらく誰も輪に入らなければ、人のいる側の〈 〉を光らせる */
      var nb = idle > 4 ? nearest() : null, px = nb ? S.figs[nb.id][0].root.position.x : x;
      cl.classList.toggle('gj3-show', !!nb && px < x - 0.3); cr.classList.toggle('gj3-show', !!nb && px > x + 0.3);
      if (!hit && missT <= 0) setHint(!touched ? (!nFound ? 'start' : nb ? 'lost' : 'next') : nb ? 'lost' : 'look');
    };
    ctx.say(cb, cfg.intro).then(function () {
      if (act.dead) return;
      if (!targets.length) return finish({ ok: true, kind: 'kaimami', found: 0 });
      busy = false; controls.hidden = false; idle = 0; setHint('start');
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
