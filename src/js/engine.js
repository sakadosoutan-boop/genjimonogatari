/* 物語の進行（GENJI.Engine）：ノードを順にたどり、状態・保存・学習モードを受け持つ。
 * 画面は GENJI.UI、帳面は GENJI.Study、遊びは GENJI.Games、舞台は GENJI.stage（3D か絵巻）に任せる。
 * 舞台は docs/CONTRACT.md の API だけを呼ぶ。Stage3D が無い・例外を出すときは Stage2D に落として進み続ける。
 * 保存は localStorage['genji:v1']（使えなくても遊べる）。番号のずれの直しと、ほかのタブの記録との合流は GENJI.Saves。 */
(function (root) {
  'use strict';
  var G = root.GENJI = root.GENJI || {};
  var KEY = 'genji:v1';
  var SCORED = { read: 1, subject: 1, keigo: 1, kokoro: 1, waka: 1 };   // 読解率に数える問い（judge は数えない）
  var UI, V = G.Saves, meta, st = null, cur = null, mode = 'boot', epoch = 0;
  var review = null, record = null;   // record：開いている学習記録 { ch, key }（結末の直後と、目次から開いたとき）
  var IDX = {}, lastScene = null, cardNext = null, actNext = null, pendingSay = null, activity = null, gameMeters = null, screenNow = null, eraseArmed = false;

  /* ---------- 保存 ---------- */
  function blankMeta() {
    return { v: 1, settings: { view: '3d', big: false, instant: false, ruby: true, sound: false, bgm: false, quality: 'auto', autoCap: '', classroom: true }, ch: {}, last: null };
  }
  function storage() { try { return root.localStorage || null; } catch (e) { return null; } }
  /** 保存した文字列 → 記録。壊れた値は初めの値に、しおりと問いの番号はいまの帖に合わせる。読めなければ null。 */
  function parseMeta(raw) {
    var m = blankMeta(), p;
    try { p = raw ? JSON.parse(raw) : null; } catch (e) { return null; }
    if (!p || typeof p !== 'object') return null;
    if (p.settings && typeof p.settings === 'object') Object.keys(m.settings).forEach(function (k) { if (typeof p.settings[k] === typeof m.settings[k]) m.settings[k] = p.settings[k]; });
    if (QUALITY.indexOf(m.settings.quality) < 0) m.settings.quality = 'auto';
    if (!/^(low|lite)?$/.test(m.settings.autoCap)) m.settings.autoCap = '';
    if (p.ch && typeof p.ch === 'object' && !Array.isArray(p.ch)) m.ch = p.ch;
    if (typeof p.last === 'string') m.last = p.last;
    Object.keys(m.ch).forEach(function (id) {
      var c = m.ch[id] = V.fixCh(m.ch[id]);
      try { if (index(id)) V.refit(index(id), c); } catch (e) { warn('しおりを今の版に合わせられませんでした', e); }
    });
    return m;
  }
  function loadMeta() {
    try { var s = storage(); seen = s && s.getItem(KEY); } catch (e) { seen = null; }
    meta = parseMeta(seen) || blankMeta();
    canSave = false;
    try { if (s) { s.setItem(KEY + ':t', new Array(4001).join('-')); s.removeItem(KEY + ':t'); canSave = true; } } catch (e) {}
  }
  /* 保存。seen は、このタブが最後に読んだ／書いた文字列。違っていたら、ほかのタブが書いている。 */
  var seen = null, canSave = true, warned = false, mine = null, told = false, stale = false;   // stale：合わせたが、まだ画面に出していない
  /** ほかのタブが書いた記録を手もとに合わせる。合わせたら true。 */
  function pull() {
    var s = storage(), raw = null, disk;
    try { raw = s && s.getItem(KEY); } catch (e) {}
    if (!raw || raw === seen || !(disk = parseMeta(raw))) return false;
    var was = JSON.stringify(meta.settings);
    V.merge(meta, parseMeta(seen) || blankMeta(), disk, function (id) { return st && meta.ch[id] && meta.ch[id].save === st ? place(st) !== mine : undefined; });
    seen = raw; stale = true;
    if (JSON.stringify(meta.settings) !== was) UI.applySettings(meta.settings);
    return true;
  }
  function saveMeta(force) {
    if (!force) pull();   // 書く直前に読み直す（古いタブが、新しい記録を上書きしない）
    var raw = JSON.stringify(meta), s = storage();
    try { if (!s) throw new Error('localStorage がありません'); if (raw !== seen) s.setItem(KEY, raw); seen = raw; canSave = true; }
    catch (e) { canSave = false; }   // 保存できなくても遊べる
    if (!canSave && st && !warned) { warned = true; UI.toast('この端末では記録を保存できません。閉じると、続きから読めなくなります', 7000); }
  }
  function chMeta(id) {
    var c = meta.ch[id];
    return c && c.missed && c.fp && c.save !== undefined ? c : (meta.ch[id] = V.fixCh(c));
  }
  /** 読み進めた所の目印（履歴などは含めない）。これが前に書いたときと同じなら、このタブでは進めていない。 */
  function place(s) { return JSON.stringify([s.node, s.phase, s.q, s.ok, s.picks.length, s.hinted, s.meters, s.flags, s.memo, s.note, s.day, s.only]); }
  function persist() {
    if (!st) return;
    var now = place(st);
    if (now !== mine) {   // 進めていないタブは、ほかのタブのしおりに触らない
      if (index(st.ch).map[st.node]) st.mark = V.where(index(st.ch), st.node);
      if (mode !== 'end') chMeta(st.ch).save = st;   // 結末でのしおりは finish が決める
      meta.last = st.ch;
      told = false;
    }
    saveMeta();
    mine = now;
  }
  /** ほかのタブが書いたとき、このタブに戻ってきたとき。 */
  function sync() {
    pull();
    if (root.document.hidden || !stale) return;
    stale = false;
    if (st && mode !== 'end') {
      var c = chMeta(st.ch);
      if (c.save && c.save !== st && !told) { told = true; UI.toast('別のタブで読み進めた記録があります。ここで進めると、しおりはこちらに移ります', 7000); }
    } else if (!UI.modalId()) {
      if (screenNow === 'title') showTitle();
      else if (screenNow && screenNow.indexOf('chapter:') === 0) showChapter(screenNow.slice(8));
    }
  }
  function miss(cm, key) { cm.missed[key] = (cm.missed[key] || 0) + 1; cm.fp[key] = V.marks(index(st.ch))[key]; }
  function classroom() { return meta.settings.classroom !== false; }

  /* ---------- 帖の索引（id のないノードは「段id#番号」で指す） ---------- */
  function index(chId) {
    var ch = G.chapters[chId];
    if (!ch) return null;
    if (IDX[chId] && IDX[chId].ch === ch) return IDX[chId];
    var ix = IDX[chId] = { ch: ch, keys: [], map: Object.create(null), first: Object.create(null) };
    (ch.acts || []).forEach(function (act, ai) {
      (act.nodes || []).forEach(function (n, i) {
        var key = n.id || (act.id + '#' + i);
        if (ix.map[key]) key = act.id + '#' + i;
        ix.map[key] = { n: n, act: act, ai: ai, i: i, key: key };
        ix.keys.push(key);
        if (i === 0) ix.first[act.id] = key;
      });
    });
    return ix;
  }
  function entry(key) { var ix = st && index(st.ch); return ix && ix.map[key] || null; }
  function nextOf(key) {
    var ix = index(st.ch), e = ix.map[key];
    if (!e) return null;
    if (e.n.next !== undefined) return e.n.next;
    var at = ix.keys.indexOf(key);
    return ix.keys[at + 1] || null;
  }
  function chapterNow() { return st ? G.chapters[st.ch] : null; }

  /* ---------- 状態 ---------- */
  function freshState(chId, key) {
    var ch = G.chapters[chId], ix = index(chId), m = {};
    (ch.meters || []).forEach(function (x) { m[x.id] = typeof x.init === 'number' ? x.init : (x.min || 0); });
    return { ch: chId, node: key || ix.keys[0], act: null, meters: m, flags: {}, q: 0, ok: 0, picks: [], log: [], phase: null, met: {}, hinted: {}, astat: {}, entry: {}, memo: {}, note: {}, day: {}, only: null, seed: Math.floor(Math.random() * 1e9) };
  }
  function hydrate(chId, saved) {
    var s = freshState(chId), ix = index(chId);
    if (!saved || typeof saved !== 'object' || !ix.map[saved.node]) return null;
    s.node = saved.node;
    ['q', 'ok', 'seed'].forEach(function (k) { if (typeof saved[k] === 'number' && isFinite(saved[k])) s[k] = saved[k]; });
    ['flags', 'met', 'hinted', 'astat', 'entry', 'memo', 'note', 'day'].forEach(function (k) { if (saved[k] && typeof saved[k] === 'object' && !Array.isArray(saved[k])) s[k] = saved[k]; });
    if (saved.meters && typeof saved.meters === 'object') Object.keys(s.meters).forEach(function (k) { if (typeof saved.meters[k] === 'number') s.meters[k] = saved.meters[k]; });
    if (Array.isArray(saved.picks)) s.picks = saved.picks.filter(function (p) { return p && typeof p === 'object'; });
    if (Array.isArray(saved.log)) s.log = saved.log.filter(Array.isArray);
    if (typeof saved.only === 'string' && ix.first[saved.only]) s.only = saved.only;
    var p = saved.phase, n = ix.map[s.node].n;
    if (p && typeof p === 'object' && p.node === s.node && (n.t === 'ask') && /^(retry|feedback|react)$/.test(p.kind)) {
      // 版が上がって選択肢が変わっていたら、問いから出し直す
      if (p.kind === 'retry' ? Array.isArray(p.wrong) && p.wrong.every(function (i) { return n.o[i] && !n.o[i].ok; }) && n.o[p.first]
        : p.kind === 'react' || (n.o[p.choice] && !!n.o[p.choice].ok === !!p.ok)) s.phase = p;
    }
    if (atActEnd(ix, saved)) s.phase = p;
    return s;
  }
  /** 段の終わりのまとめを見ている途中のしおりなら、その段の id。 */
  function atActEnd(ix, s) { var p = s && s.phase, e = p && p.kind === 'actend' && p.node === s.node && ix.map[s.node]; return e && ix.first[p.act] && p.act !== e.act.id ? p.act : null; }
  function copyOf(o) { return JSON.parse(JSON.stringify(o)); }
  /** 答えの記録 p が、どの問いのものか（key の無い古い記録は、問いの文で探す）。見当たらなければ null。 */
  function pickItem(ix, p) {
    if (!ix.asks) { ix.asks = Object.create(null); ix.keys.forEach(function (key) { var e = ix.map[key]; if (e.n.t === 'ask') ix.asks[G.plain(e.n.q)] = e; }); }
    var item = p.key ? ix.map[p.key] : ix.asks[p.q];
    return item && item.n.t === 'ask' ? item : null;
  }
  /** その段の答えと正答数を消す（段を読み直すとき。ほかの段の分は残す）。 */
  function clearAct(s, actId) {
    var a = s.astat[actId];
    if (Array.isArray(a)) { s.q = Math.max(0, s.q - a[0]); s.ok = Math.max(0, s.ok - a[1]); }
    delete s.astat[actId];
    s.picks = s.picks.filter(function (p) { var e = pickItem(index(s.ch), p); return !e || e.act.id !== actId; });
  }
  /** しおりの記録を引き継いで、別の段のはじめに立つ。メーターとフラグは、読んだことのある段ならその段に入ったときの値に、初めての段なら段ごとの標準の値（acts[].meters）にする。 */
  function carryTo(chId, actId) {
    var s = hydrate(chId, chMeta(chId).save) || freshState(chId), key = index(chId).first[actId], act = index(chId).map[key].act;
    clearAct(s, actId);
    var en = s.entry[actId];
    if (en && en.m && en.f) { s.meters = copyOf(en.m); s.flags = copyOf(en.f); }
    else if (act.meters) Object.keys(s.meters).forEach(function (k) { if (typeof act.meters[k] === 'number') s.meters[k] = act.meters[k]; });   // 初めてこの段から入る：通して読んだ人に近い値
    s.node = key; s.phase = null; s.only = null;
    return s;
  }
  function meterList() {
    var ch = chapterNow();
    return (ch.meters || []).map(function (m) { return { id: m.id, name: m.name, desc: m.desc, tone: m.tone, min: m.min || 0, max: typeof m.max === 'number' ? m.max : 10, val: st.meters[m.id] }; });
  }
  /** 画面に出すメーター。段に meters: false とあれば出さない（視点人物の死後など、増減のない段）。 */
  function meterView() { var e = entry(st.node); return e && e.act.meters === false ? [] : meterList(); }
  /** 選択肢やノードの効果（メーターの増減・フラグ）を当てる。reason は「なぜ動いたか」の一言（画面の小さな札に出す）。 */
  function apply(o, reason) {
    if (!o) return;
    var ch = chapterNow(), moved = [];
    if (o.fx) Object.keys(o.fx).forEach(function (k) {
      var def = (ch.meters || []).filter(function (m) { return m.id === k; })[0];
      if (!def || typeof o.fx[k] !== 'number') return;
      var max = typeof def.max === 'number' ? def.max : 10, was = st.meters[k] || 0;
      st.meters[k] = Math.max(def.min || 0, Math.min(max, was + o.fx[k]));
      var d = st.meters[k] - was;
      if (d) moved.push({ id: k, name: def.name, tone: def.tone, delta: d });
    });
    if (moved.length) {
      UI.meters(meterView(), classroom());
      if (!o.quiet) moved.forEach(function (x) { UI.bumpMeter(x.id, x.delta); });   // quiet：病の床などでは、増減の札を出さない
      if (UI.meterNote && !o.quiet) UI.meterNote(moved, reason ? clip(reason, 22) : '');
    }
    if (o.set) Object.keys(o.set).forEach(function (k) { st.flags[k] = o.set[k]; });
  }
  function clip(s, n) { s = G.plain(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; }
  function test(n) {
    if (n.f && !st.flags[n.f]) return false;
    if (n.m && !Object.keys(n.m).every(function (k) { return (st.meters[k] || 0) >= n.m[k]; })) return false;
    return !!(n.f || n.m);
  }
  /** 履歴に一行。kind：省くと文、'act'＝段の見出し、'q'＝問い（extra＝種類）、'a'＝自分の答え（extra＝1 正・0 誤・-1 決断）。 */
  function logLine(w, x, gen, kind, extra) {
    var l = [w || '', x, gen ? 1 : 0];
    if (kind) { l.push(kind); if (extra !== undefined) l.push(extra); }
    // 再開したときに同じ見出し・問いを重ねない
    if (kind === 'q' && st.log.slice(-4).some(function (m) { return m[3] === 'q' && m[1] === x; })) return;
    st.log.push(l);
    if (st.log.length > 160) st.log.shift();
  }

  /* ---------- 舞台（3D／絵巻の切り替えと、落ちたときの受け皿） ---------- */
  function can3d() {
    try { return !!(G.Stage3D && typeof G.Stage3D.mount === 'function' && G.Stage3D.supported && G.Stage3D.supported()); } catch (e) { return false; }
  }
  /* 画質：設定（auto／high／std／lite）→ 3D の段階（high／low／lite）。
     自動は小さい画面・少ないメモリなら low。描いてみて遅いコマが続いたら、一段だけ下げて（autoCap）、その端末では以後もそうする。生徒が画質を選び直すまで戻さない。
     GENJI.quality に今の値を出し、変わったら 'genji:quality' を知らせる。 */
  var QUALITY = ['auto', 'high', 'std', 'lite'];
  function quality() {
    var q = meta && meta.settings.quality;
    if (q === 'high') return 'high';
    if (q === 'std') return 'low';
    if (q === 'lite') return 'lite';
    if (meta.settings.autoCap) return meta.settings.autoCap;
    var small = (root.innerWidth || 1024) < 720, mem = root.navigator && root.navigator.deviceMemory;
    return small || (mem && mem <= 4) ? 'low' : 'high';
  }
  function publishQuality() {
    var q = { setting: meta.settings.quality, level: quality() };
    G.quality = q;
    try { root.dispatchEvent(new root.CustomEvent('genji:quality', { detail: q })); } catch (e) {}
    return q;
  }
  function setQuality(v) {
    if (QUALITY.indexOf(v) < 0) return;
    meta.settings.quality = v;
    meta.settings.autoCap = ''; lower = false;
    var q = publishQuality();
    remakeStage(q.level);
    refresh();
  }
  /** 3D が「遅いコマが続く」と知らせてきた。自動のときだけ、次に場面が替わるところで一段下げる（読んでいる途中で絵を組み直さない）。 */
  var lower = false;
  function tooSlow() {
    var now = quality();
    if (meta.settings.quality !== 'auto' || meta.settings.autoCap || now === 'lite') return;
    meta.settings.autoCap = now === 'high' ? 'low' : 'lite';
    lower = true;
    publishQuality(); saveMeta();
  }
  /** 音楽：表紙・目次では普通の音量、読んでいる間は小さく。 */
  function bgm(where) { if (root.GJ_BGM) root.GJ_BGM.sync(meta.settings.bgm, where); }
  /** 音楽を入れたあと、鳴ったら知らせる（読めなければ、そのことを）。all が偽なら、鳴らないときだけ。 */
  function sayBgm(all) {
    if (!meta.settings.bgm) return;
    var TEXT = { fail: '音楽を読み込めませんでした。つぎの操作で、もう一度試します', tap: '画面に触れると音楽が鳴ります',
      quiet: '音楽を入れました（この場面では鳴りません）', on: '音楽を入れました' + (st && mode !== 'end' ? '（読んでいる間は小さく流れます）' : '') };
    if (!root.GJ_BGM) return UI.toast('音楽を読み込めませんでした。開き直すと、もう一度試します');
    root.GJ_BGM.when(function (r) { if (all || r === 'fail' || r === 'tap') UI.toast(TEXT[r], r === 'fail' ? 5000 : 0); });
  }
  /** 3D の舞台を、その画質で組み直す。組み直せなければ絵巻に落とす。 */
  function remakeStage(level) {
    if (!G.stage || G.stage !== G.Stage3D || typeof G.stage.setQuality !== 'function') return;
    var r;
    try { r = G.stage.setQuality(level); if (r === false) throw new Error('3D を作り直せません'); }
    catch (e) { fallback(e); return; }
    if (r) replay();
  }
  /** 舞台を作り直したあと、いまの節の見せ方を新しい舞台に当て直す。3D の遊びの途中なら、その遊びを始めからやり直す（止まったままにしない）。 */
  function replay() {
    if (!st || !cur) return;
    if (activity && cur.t === 'game') {
      stopActivity();
      epoch++;
      if (gameMeters) { st.meters = JSON.parse(gameMeters); UI.meters(meterList(), classroom()); }   // 途中までの増減を二重に数えない
      return doGame(cur, st.node);
    }
    if (!/^(say|ask|feedback|react|gen)$/.test(mode)) return;
    if (UI.floatRoom) UI.floatRoom();   // 選択肢の分の余白を、新しい舞台にも伝える
    if (cur.pose) Object.keys(cur.pose).forEach(function (k) { stg('pose', k, cur.pose[k]); });
    if (cur.at) stg('focus', cur.at);
    stg('speak', mode === 'gen' ? null : povId(mode === 'react' ? st.phase.rw : cur.w));
    if (mode === 'feedback' && cur.arrows) stg('arrows', cur.arrows);
  }
  /** その節での音楽（節の music：'off' 消す／'low' ごく小さく／'on' 戻す）。段の中で次の指定まで続き、段が変わると戻る。 */
  function musicAt(key) {
    var e = entry(key); if (!e) return 'on';
    for (var i = e.i; i >= 0; i--) if (e.act.nodes[i].music) return e.act.nodes[i].music;
    return 'on';
  }
  function music(key) { if (root.GJ_BGM && root.GJ_BGM.mood) root.GJ_BGM.mood(musicAt(key)); }
  /* 3D の途中でブラウザーごと落ちたか（メモリ不足など）を、次に開いたときに知るための印。
     3D が動いていて画面に見えている間だけ置き、閉じる・別のアプリやタブへ移る・絵巻にするときに消す。残っていたら、落ちたということ。
     別のタブでいま動いている分の印と間違えないよう、タブの名と時刻（5 秒ごとに書き直す）を添える。 */
  var RUN = 'genji:3d', in3d = false, tabId = '', beat = null;
  function readRun() { try { return JSON.parse(storage().getItem(RUN)); } catch (e) { return null; } }
  function markRun(leaving) {
    var on = in3d && !root.document.hidden && leaving !== true, m;
    clearInterval(beat);
    function write() { try { storage().setItem(RUN, JSON.stringify({ tab: tabId, q: quality(), t: Date.now() })); } catch (e) {} }
    if (on) { write(); beat = setInterval(write, 5000); }
    else { m = readRun(); if (m && m.tab === tabId) try { storage().removeItem(RUN); } catch (e) {} }
  }
  /** 起動のとき：前回 3D の途中で落ちていたら、画質を一段下げておく。下げたら true。 */
  function afterCrash() {
    var m = readRun();
    try { tabId = root.sessionStorage.getItem(RUN) || ''; if (!tabId) root.sessionStorage.setItem(RUN, tabId = String(Math.random()).slice(2)); } catch (e) { tabId = tabId || String(Math.random()).slice(2); }
    if (!m || (m.tab !== tabId && Math.abs(Date.now() - m.t) < 20000)) return false;
    try { storage().removeItem(RUN); } catch (e) {}
    if (meta.settings.view === '2d' || m.q !== quality() || m.q === 'lite') return false;
    meta.settings.autoCap = m.q === 'high' ? 'low' : 'lite';
    meta.settings.quality = 'auto';   // 選んだ画質で落ちたときも、同じ設定で開き直さない
    return true;
  }
  function useStage(S) {
    var host = UI.el().stage;
    in3d = !!S && S === G.Stage3D; markRun();
    if (G.stage) { try { G.stage.unmount(); } catch (e) {} }
    host.innerHTML = '';
    G.stage = S;
    // 3D は WebGL を作れないとき false を返す
    if (S && S.mount(host, { quality: quality(), covered: function () { return UI.covered ? UI.covered() : 0; }, onSlow: function () { if (G.stage === S) tooSlow(); }, onLost: function () { if (G.stage === S) fallback(new Error('WebGL が失われたまま戻りません')); } }) === false) throw new Error('舞台を作れません');
  }
  function wantStage() { return meta.settings.view !== '2d' && can3d() ? G.Stage3D : G.Stage2D; }
  function mountStage() {
    var want = wantStage();
    try { useStage(want); }
    catch (e) {
      warn('舞台を用意できませんでした。絵巻モードに切り替えます。', e);
      try { useStage(want === G.Stage2D ? null : G.Stage2D); if (G.stage && UI.toast) UI.toast(FELL); } catch (e2) { G.stage = null; }
    }
    if (G.stage && lastScene) applyScene(lastScene);
  }
  function warn(msg, e) { if (root.console && root.console.warn) root.console.warn('[GENJI] ' + msg, e && e.message ? e.message : ''); }
  var FELL = '3D を表示できないので、絵巻モードに切り替えました';
  /** 3D が例外を出したら（描画が失われたままのときも）絵巻に落とす。遊びの途中なら絵巻の遊びでやり直す。成功したら true。 */
  function fallback(e) {
    if (!G.Stage2D || G.stage === G.Stage2D) return false;
    warn('3D の舞台でエラーが起きたので、絵巻モードに切り替えます。', e);
    try { useStage(G.Stage2D); if (lastScene) G.Stage2D.setScene(lastScene); } catch (e2) { G.stage = null; return false; }
    if (UI.toast) UI.toast(FELL);
    replay();
    return true;
  }
  function stg(name, a, b, c) {
    var S = G.stage;
    if (!S || typeof S[name] !== 'function') return undefined;
    try { return S[name](a, b, c); }
    catch (e) {
      if (fallback(e) && name !== 'setScene') { try { return G.stage[name](a, b, c); } catch (e2) {} }
    }
    return undefined;
  }
  function applyScene(n) {
    lastScene = n;
    var r;
    try {
      if (lower && G.stage && G.stage === G.Stage3D) {
        r = G.stage.setQuality(quality(), n);
        if (r === false) throw new Error('3D を作り直せません');
        if (r) UI.toast('表示が重いので、画質を「' + (quality() === 'low' ? '標準' : '軽量') + '」に下げました（設定で変えられます）', 5000);
      }
      lower = false;
      if (!r) r = G.stage && G.stage.setScene ? G.stage.setScene(n) : null;
    } catch (e) { fallback(e); r = null; }
    var wait = Promise.resolve(r).catch(function (e) { fallback(e); });
    // 舞台の用意が返ってこなくても、物語は止めない
    var limit = new Promise(function (res) { setTimeout(res, 4000); });
    return Promise.race([wait, limit]);
  }
  function povId(w) { var ch = chapterNow(); return w === 'you' ? (ch && ch.pov) || null : w || null; }

  /* ---------- 進行 ---------- */
  function brokenStory(detail) {
    var chId = st.ch, from = st.node || '開始';
    warn('物語データ ' + chId + ' / ' + from + '：' + detail);
    mode = 'error';
    showChapter(chId);
    UI.modal({ id: 'story-error', title: '物語を進められません', html: '<p>物語データに不備があります。目次から別の段を選べます。</p>' });
  }
  /** passed：段の終わりのまとめを見て「次の段へ」を押したあと（段の題はまとめで見せたので、札は重ねない）。 */
  function go(key, resuming, passed) {
    if (!st) return;
    var ch = chapterNow(), cm = chMeta(st.ch), act = st.act, cleared = [];
    var e, n, t;
    var ended = resuming && atActEnd(index(st.ch), st);
    if (ended) { st.act = ended; UI.top({ ch: ch.title, act: entry(index(st.ch).first[ended]).act.title }); return showActEnd(entry(key), key, true); }   // まとめの途中で読み込み直した：まとめに戻る
    // 制御ノードをたどり、表示先が確かめられてから段の読了を記録する。
    for (var count = 0; count < 400; count++) {
      e = key && entry(key);
      if (!e) return brokenStory('遷移先 ' + (key || '（未指定）') + ' がありません');
      n = e.n; t = n.t === undefined ? 'say' : n.t;
      if (act && act !== e.act.id && !resuming) cleared.push(act);
      act = e.act.id;
      if (t === 'if') key = test(n) ? n.go : (n.el || nextOf(key));
      else if (t === 'set') { apply(n); key = nextOf(key); }
      else if (t === 'go') key = n.to;
      else break;
    }
    if (count === 400) return brokenStory('分岐が堂々めぐりになっています：' + key);
    if (['scene', 'say', 'gen', 'ask', 'game', 'end'].indexOf(t) < 0) return brokenStory(key + ' のノード種別 ' + t + ' は不明です');
    if (t === 'end' && !(ch.endings && Object.prototype.hasOwnProperty.call(ch.endings, n.e) && ch.endings[n.e])) return brokenStory(key + ' の結末 ' + n.e + ' がありません');
    if (t === 'gen' && !G.Study.findGen(ch, n.g)) return brokenStory(key + ' の原文 ' + n.g + ' がありません');

    cleared.forEach(function (id) { cm.cleared[id] = 1; });
    var turned = st.act !== act;
    if (cleared.length && !passed && t !== 'end') return showActEnd(e, key);
    if (turned && (!resuming || e.i === 0)) {
      if (st.astat[act]) clearAct(st, act);   // 読み直しの段は、答えを新しく取りなおす
      st.entry[act] = { m: copyOf(st.meters), f: copyOf(st.flags) };
    }
    if (turned && !st.log.some(function (l) { return l[3] === 'act' && l[1] === e.act.title; })) logLine('', e.act.title, 0, 'act');
    st.act = act;
    st.node = key; cur = n;
    if (turned) UI.meters(meterView(), classroom());
    if (!resuming) st.phase = null;
    UI.top({ ch: ch.title, act: e.act.title });
    music(key);
    if (t === 'end') return finish(n.e);
    persist();
    if (t === 'scene') return doScene(n, key, passed);
    if (t === 'say') return doSay(n);
    if (t === 'gen') return doGen(n);
    if (t === 'ask') return doAsk(n, key, resuming);
    return doGame(n, key);
  }
  /* ---------- 段の終わりのまとめ ---------- */
  /** その段で出会った文法・ことば（図鑑の項目）。読み違えた問いのものを先に、六つまで。 */
  function actWords(chId, act) {
    var ch = G.chapters[chId], missed = chMeta(chId).missed, first = [], rest = [];
    act.nodes.forEach(function (n, i) {
      if (n.t === 'ask' && n.bunpo) (missed[n.id || act.id + '#' + i] ? first : rest).push(n.bunpo);
      if (n.t === 'gen') { var g = G.Study.findGen(ch, n.g); (g && g.bunpo || []).forEach(function (b) { rest.push(b); }); }
    });
    return first.concat(rest).filter(function (b, i, a) { return G.bunpo && G.bunpo[b] && a.indexOf(b) === i; }).slice(0, 6)
      .map(function (b) { return { id: b, title: G.bunpo[b].title }; });
  }
  /** 答えの記録に、段の題と出典を添えて出す（結末・段の終わり・コピーで同じ形）。 */
  function picksOf(s) {
    var ix = index(s.ch);
    return s.picks.map(function (p) {
      var item = pickItem(ix, p);
      return item && Object.assign({}, p, { act: item.act.title, actId: item.act.id, source: item.n.source });
    }).filter(Boolean);
  }
  /** 状態（読んでいる途中のしおり）を、読み終えた回の記録（cm.done）と同じ形にする。 */
  function recOf(s, eid) {
    // 結末の数値の言葉は、数値の動く最後の段まで読んだ回にだけ出す（桐壺の終だけを開いた人に、初めの値の言葉を見せない）
    var ix = index(s.ch), moved = ix.ch.acts.slice(0, ix.map[s.node].ai + 1).filter(function (a) { return a.meters !== false; }).pop(), shown = moved && s.entry[moved.id];
    return { e: eid || null, act: atActEnd(ix, s) || ix.map[s.node].act.id, q: s.q, ok: s.ok, picks: picksOf(s), astat: copyOf(s.astat), memo: copyOf(s.memo), note: copyOf(s.note), day: copyOf(s.day),
      fq: eid ? (ix.ch.furikaeri || []).slice() : [], m: shown && eid ? copyOf(s.meters) : {} };
  }
  /** 記録 rec のうち、一段ぶん。段の終わりのまとめと、段ごとのコピーが使う。 */
  function actInfo(chId, rec, act) {
    var x = rec.astat[act.id];
    return { ch: G.chapters[chId], act: { id: act.id, title: act.title }, q: x ? x[0] : 0, ok: x ? x[1] : 0, allQ: rec.q, allOk: rec.ok, at: rec.day[act.id] || null,
      words: actWords(chId, act), picks: rec.picks.filter(function (p) { return p.actId === act.id; }), memo: rec.memo[act.id] || '' };
  }
  function hasAct(rec, id) { return !!rec.memo[id] || rec.picks.some(function (p) { return p.actId === id; }); }
  /** その帖に残っている記録を新しい順に：読んでいる途中の回（'now'）、読み終えた回。 */
  function recordsOf(chId) {
    var cm = chMeta(chId), s = hasSave(chId) && hydrate(chId, cm.save), now = s && recOf(s);
    return (now && (now.picks.length || Object.keys(now.memo).length) ? [{ key: 'now', rec: now }] : []).concat(recordKeys(cm).map(function (k) { return { key: k, rec: cm.done[k] }; }));
  }
  function showActEnd(e, key, resumed) {
    var was = index(st.ch).ch.acts.filter(function (a) { return a.id === st.act; })[0], sc = e.act.nodes[0] || {};
    stg('arrows', null); stg('speak', null);
    UI.panel(false); UI.caption(null);
    dropCutin();
    st.node = key; st.phase = { node: key, kind: 'actend', act: st.act }; cur = e.n;
    if (!resumed) st.day[was.id] = Date.now();
    mode = 'actend'; actNext = key;
    persist();
    var m = actInfo(st.ch, recOf(st), was);
    m.only = st.only === was.id;   // この段だけを読む段リンクで来た
    m.next = { title: e.act.title, sub: sc.card && sc.card.sub, scope: e.act.scope, minutes: e.act.minutes };
    UI.actEnd(m);
  }
  /** 段の開始の札に、帖の名・段の位置・目安の時間・教科書の範囲を添える。 */
  /** 段の途中から読み始めた人（段リンク・目次・次の時間の再開）には、段の札に「これまで」を添える。 */
  function cardInfo(c, key) {
    var ch = chapterNow(), e = entry(key), acts = (ch && ch.acts) || [], i = e ? acts.indexOf(e.act) : -1;
    return { title: c.title, sub: c.sub, ch: ch && ch.title, scope: e && e.act.scope, minutes: e && e.act.minutes, at: i + 1, total: acts.length, before: i > 0 && key === cameIn ? e.act.before : null };
  }
  function doScene(n, key, noCard) {
    mode = 'scene';
    var my = epoch;
    UI.panel(false);
    dropCutin();
    stg('arrows', null);
    UI.fade(n.fade, function () {
      applyScene(n).then(function () {
        if (my !== epoch || !st || st.node !== key) return;
        if (n.caption) UI.caption(n.caption);
        if (n.card && !noCard) { mode = 'card'; cardNext = nextOf(key); UI.card(cardInfo(n.card, key)); }
        else go(nextOf(key));
      });
    });
  }
  /** 上の札を片づける。まだ出ていなかった札は、次に出会ったときに出す。 */
  function dropCutin() { (UI.cutin(null) || []).forEach(function (id) { delete st.met[id]; }); }
  /** 初登場の札。初めて話すか、初めて寄ったときに出す。視点人物（あなた）には出さない。
   *  和歌と、音を消した場面（臨終など）のあいだは出さず、次の節まで待つ。 */
  function meet(w) {
    var ch = chapterNow(), id = w === 'you' ? null : w;
    if (!id || id === ch.pov || !ch.cutin || !ch.cutin[id] || st.met[id]) return;
    if (cur && (cur.b === 'waka' || cur.k === 'waka')) return;
    if (musicAt(st.node) === 'off') return;
    st.met[id] = 1;
    UI.cutin(id, ch.cutin[id]);
  }
  /** 節の寄り先と話し手を札の候補にする。抱かれた幼子（寄り先の人と同じ立ち位置）もいっしょに見る。一つの節で出す札は一枚。 */
  function meetNode(n) {
    var at = String(n.at || '').split(/[+@]/)[0], list = [at, n.w], cast = (lastScene && lastScene.cast || []).filter(function (c) { return c && c.id; });
    var on = cast.filter(function (c) { return c.id === at; })[0];
    if (on && on.pose === 'hold') cast.forEach(function (c) { if (c.at === on.at) list.push(c.id); });
    var before = Object.keys(st.met).length;
    for (var i = 0; i < list.length && Object.keys(st.met).length === before; i++) if (list[i]) meet(list[i]);
  }
  function doSay(n) {
    mode = 'say';
    if (n.pose) Object.keys(n.pose).forEach(function (k) { stg('pose', k, n.pose[k]); });
    if (n.at) stg('focus', n.at);
    stg('speak', povId(n.w));
    if (n.fx) stg('fx', n.fx);
    if (n.sfx) UI.sfx(n.sfx);
    meetNode(n);
    logLine(povId(n.w), n.x, n.src === 'gen');
    UI.say({ w: n.w, pov: chapterNow().pov, x: n.x, src: n.src, b: n.b, instant: meta.settings.instant });
  }
  function bind(gid, quiet) {
    var ch = chapterNow(), cm = chMeta(st.ch);
    if (!G.Study.findGen(ch, gid)) return false;
    var isNew = !cm.gen[gid];
    cm.gen[gid] = 1;
    saveMeta();
    if (isNew && !quiet) UI.toast('原文帳に綴じました');
    return true;
  }
  function doGen(n) {
    var ch = chapterNow(), g = G.Study.findGen(ch, n.g);
    mode = 'gen';
    stg('speak', null);
    bind(n.g, true);
    logLine('', g.text, true);
    UI.gen(ch, g);
  }

  /* ---------- 問い ---------- */
  function optLabel(o) { return o ? (o.c && !o.x ? ((G.chars[o.c] || {}).name || o.c) : G.plain(o.x || '')) : ''; }
  function askOrder(n, key) {
    return G.Games.shuffle(n.o.map(function (o, i) { return i; }), st.ch + ':' + key);
  }
  function doAsk(n, key, resuming) {
    mode = 'ask';
    stg('arrows', null);
    if (n.at) stg('focus', n.at);
    stg('speak', povId(n.w));
    dropCutin();   // 問いの間は上の札を出さない。まだ出ていない札は、次に話す・寄る節で出す
    var p = st.phase;
    logLine('', n.q, 0, 'q', n.k);
    if (resuming && p && p.kind === 'react') return showReact();
    UI.ask(n, { order: askOrder(n, key), pov: chapterNow().pov, hinted: !!st.hinted[key], wrong: p && p.kind === 'retry' ? p.wrong : null });
    if (resuming && p && p.kind === 'feedback') showFeedback(n);
  }
  function showFeedback(n) {
    var p = st.phase;
    mode = 'feedback';
    UI.askFeedback(n, { choice: p.choice, ok: p.ok, retried: p.retried });
    if (n.k === 'keigo' || (n.arrows && n.arrows.length)) stg('arrows', n.arrows || null);
  }
  function showReact() {
    var p = st.phase;
    mode = 'react';
    stg('arrows', null);
    stg('speak', povId(p.rw));
    UI.say({ w: p.rw, pov: chapterNow().pov, x: p.r, instant: meta.settings.instant });
  }
  function pick(i) {
    var n = cur, key = st && st.node;
    if (mode !== 'ask' || !n || n.t !== 'ask') return;
    var o = n.o[i], p = st.phase;
    if (!o || (p && p.kind === 'retry' && p.wrong.indexOf(i) !== -1)) return;
    var to;
    if (!SCORED[n.k]) {
      // 決断：正誤を数えない。選んだ道へ進む
      st.picks.push({ key: key, f: V.marks(index(st.ch))[key], k: n.k, q: G.plain(n.q), a: optLabel(o) });
      logLine(chapterNow().pov, optLabel(o), 0, 'a', -1);
      apply(o, 'あなたの決断');
      to = o.go || nextOf(key);
      if (o.r) { st.phase = { node: key, kind: 'react', after: to, r: o.r, rw: o.rw || null }; logLine(o.rw, o.r); persist(); return showReact(); }
      return go(to);
    }
    var retried = !!(p && p.kind === 'retry'), cm = chMeta(st.ch);
    if (!o.ok && classroom() && !retried) {
      // 授業モードの一度目：答えを見せず、ヒントを添えて選び直す（読解率は、この一度目で数える）
      st.phase = { node: key, kind: 'retry', wrong: [i], first: i };
      miss(cm, key);
      logLine(chapterNow().pov, optLabel(o), 0, 'a', 0);
      persist();
      return UI.askRetry(n, [i]);
    }
    var rights = n.o.filter(function (x) { return x.ok; }), right = rights[0], firstOk = !!o.ok && !retried;
    st.q++; if (firstOk) st.ok++;
    var as = st.astat[st.act] = Array.isArray(st.astat[st.act]) ? st.astat[st.act] : [0, 0];
    as[0]++; if (firstOk) as[1]++;
    cm.stat[st.act] = as.slice();
    if (!o.ok && !retried) miss(cm, key);
    // 授業モードで二度目も読み違えたときは、本文の読み（正解）の道で物語を進める
    var eff = classroom() && !o.ok && right ? right : o;
    apply(eff, firstOk ? '読み解いた' : '読み違えた');
    to = eff.go || nextOf(key);
    var first = retried ? n.o[p.first] : o;
    st.picks.push({ key: key, f: V.marks(index(st.ch))[key], k: n.k, q: G.plain(n.q), a: optLabel(first), ok: firstOk, right: rights.map(optLabel).join('／'),
      retry: retried ? optLabel(o) : null, re: retried && o.ok ? 1 : 0 });
    logLine(chapterNow().pov, optLabel(o), 0, 'a', o.ok ? (retried ? 2 : 1) : 0);
    st.phase = { node: key, kind: 'feedback', choice: i, ok: !!o.ok, retried: retried, after: to, r: eff.r || null, rw: eff.rw || null };
    persist();
    showFeedback(n);
  }
  function hint() {
    if (mode !== 'ask' || !cur || !cur.hint) return;
    st.hinted[st.node] = 1;
    persist();
    UI.showHint();
  }

  /* ---------- 誤答の復習 ---------- */
  function drawReview(opening) {
    var r = review, e = r.items[r.at], n = e && e.n;
    var html = UI.reviewHTML({ act: e && e.act.title, n: n, at: r.at, total: r.items.length, correct: r.correct,
      order: n && G.Games.shuffle(n.o.map(function (o, i) { return i; }), r.ch + ':' + e.key),
      choice: r.choice, hinted: r.hinted, scoped: r.scoped, pov: G.chapters[r.ch].pov });
    if (opening) UI.modal({ id: 'review', title: G.chapters[r.ch].title + (r.scoped ? '　この回の復習' : '　これまでの復習'), html: html });
    else UI.modalBody(html);
    UI.focusReview();
  }
  function reviewItems(chId, picks) {
    var ix = index(chId), missed = chMeta(chId).missed;
    if (!picks) return ix.keys.map(function (key) { return ix.map[key]; }).filter(function (e) {
      return missed[e.key] > 0 && e.n.t === 'ask' && SCORED[e.n.k];
    });
    return picks.filter(function (p) { return !p.ok; }).map(function (p) { return pickItem(ix, p); }).filter(function (e, i, items) {
      return e && SCORED[e.n.k] && items.indexOf(e) === i;
    });
  }
  function openReview(chId, scoped) {
    var picks = scoped && UI.ending.last && UI.ending.last.picks;
    review = { ch: chId, at: 0, correct: 0, choice: null, hinted: false, scoped: scoped,
      items: reviewItems(chId, scoped ? picks || [] : null) };
    drawReview(true);
  }
  function reviewPick(i) {
    var r = review, e = r.items[r.at];
    if (!e || r.choice !== null || !e.n.o[i]) return;
    r.choice = i;
    if (e.n.o[i].ok) {
      r.correct++;
      if (!r.scoped) {
        delete chMeta(r.ch).missed[e.key]; delete chMeta(r.ch).fp[e.key];
        saveMeta();
      }
    }
    drawReview(false);
  }

  /* ---------- 遊び ---------- */
  function doGame(n, key) {
    mode = 'game';
    var my = epoch;
    stg('speak', null);
    if (G.Games.has(n.g)) {
      return G.Games.run(n.g, n.cfg, UI.gameHost(), { classroom: classroom(), seed: key + ':' + st.seed }).then(function (res) {
        if (my === epoch && st && st.node === key) endGame(n, key, res, false);
      });
    }
    UI.panel(false);
    gameMeters = JSON.stringify(st.meters);
    var finished = false;
    var cb = {
      pov: chapterNow().pov,
      say: function (m) {
        if (!m || !m.x || my !== epoch) return Promise.resolve();
        if (m.flow) {   // 遊びを止めない文：窓に出して記録し、すぐに戻る（「次へ」は要らない）
          if (m.w) meet(m.w);
          logLine(povId(m.w), m.x, m.src === 'gen');
          UI.say({ w: m.w, pov: cb.pov, x: m.x, src: m.src, instant: meta.settings.instant, flow: true });
          return Promise.resolve();
        }
        return new Promise(function (res) {
          mode = 'actsay';
          if (m.w) meet(m.w);
          logLine(povId(m.w), m.x, m.src === 'gen');
          pendingSay = res;
          UI.say({ w: m.w, pov: cb.pov, x: m.x, src: m.src, instant: meta.settings.instant });
        });
      },
      meter: function (fx) { if (my === epoch && st) { apply({ fx: fx }); persist(); } },
      sfx: function (name) { if (my === epoch) UI.sfx(name); },
      gen: function (gid) { if (my === epoch && st) bind(gid); },
      done: function (result) {
        if (finished || my !== epoch || !st || st.node !== key) return;
        finished = true;
        endGame(n, key, result, true);
      }
    };
    function start() { return G.stage && typeof G.stage.activity === 'function' ? G.stage.activity(n.g, n.cfg, cb) : null; }
    try { activity = start(); if (!activity && !finished) throw new Error('activity がありません'); }
    catch (e) {
      // 3D の遊びが始められないときは、絵巻の簡易版で必ず完走できるようにする
      if (fallback(e)) { try { activity = start(); } catch (e2) { activity = null; } }
      if (!activity && !finished) cb.done({ ok: true, skipped: true });
    }
  }
  function endGame(n, key, result, staged) {
    var ok = !(result === false || (result && result.ok === false));
    activity = null; pendingSay = null;
    var to = (ok || classroom()) ? (n.go || nextOf(key)) : (n.el || nextOf(key));   // 授業モードでは遊びに失敗はない
    if (!staged || !lastScene) return go(to);
    var my = epoch;
    mode = 'scene';
    UI.panel(false);
    applyScene(lastScene).then(function () { if (my === epoch && st && st.node === key) go(to); });
  }
  function stopActivity() {
    if (activity && activity.stop) { try { activity.stop(); } catch (e) {} }
    activity = null;
    if (pendingSay) { var r = pendingSay; pendingSay = null; r(); }
  }

  /** Enter・Space・タップ・「次へ」。 */
  function advance() {
    if (!st) return;
    if (mode === 'card') { UI.card(null); var to = cardNext; cardNext = null; return go(to); }
    if (mode === 'say' || mode === 'react' || mode === 'actsay') { if (UI.finishTyping()) return; }
    if (mode === 'actend') { var nx = actNext; actNext = null; UI.actEnd(null); return go(nx, false, true); }
    if (mode === 'ask') { if (UI.page) UI.page(true); return; }   // 問いの途中の Enter は、窓の中を送るだけ（答えは選ばない）
    // 窓の大きさは固定。続きがあれば、まず窓の中を一頁送る
    if (/^(say|react|actsay|gen|feedback)$/.test(mode) && UI.page && UI.page()) return;
    if (mode === 'say' || mode === 'gen') return go(nextOf(st.node));
    if (mode === 'react') return go(st.phase.after);
    if (mode === 'feedback') {
      var p = st.phase;
      stg('arrows', null);
      if (p.r) { st.phase = { node: st.node, kind: 'react', after: p.after, r: p.r, rw: p.rw }; logLine(p.rw, p.r); persist(); return showReact(); }
      return go(p.after);
    }
    if (mode === 'actsay' && pendingSay) {
      var res = pendingSay; pendingSay = null;
      mode = 'game';
      UI.panel(false);          // 次の文が来なければ、舞台の操作に戻る
      res();
    }
  }

  /* ---------- 結末 ---------- */
  function finish(eid) {
    var ch = chapterNow(), cm = chMeta(st.ch), e = ch.endings[eid];
    stopActivity();
    stg('arrows', null); stg('speak', null);
    // 授業の異聞は寄り道。本筋にしおりを挟み、今回の成績は最後に一度だけ集計する。
    var resume = classroom() && e.kind === 'ibun' && cur.next;
    if (resume && !entry(resume)) return brokenStory('本文の戻り先 ' + resume + ' がありません');
    if (!resume && st.act) cm.cleared[st.act] = 1;
    cm.endings[eid] = 1;
    mode = 'end';
    bgm('title');
    if (resume) {
      cm.save = Object.assign({}, st, { node: resume, phase: null, mark: V.where(index(st.ch), resume) });
    } else {
      cm.save = null;
      cm.q = (cm.q || 0) + st.q; cm.ok = (cm.ok || 0) + st.ok;
    }
    var act = entry(st.node).act, order = G.chapterOrder || [], nextCh = e.kind !== 'ibun' && G.chapters[order[order.indexOf(st.ch) + 1]];
    st.day[act.id] = Date.now();
    var rec = recOf(st, eid);
    record = resume ? null : { ch: st.ch, key: keepRecord(cm, rec) };
    saveMeta();
    screenNow = 'end';
    UI.ending(Object.assign(recordView(st.ch, rec, record ? +record.key : Date.now()), { resume: !!resume, lost: !canSave, nextCh: nextCh ? { id: nextCh.id, title: nextCh.title } : null }));
  }
  /* 読み終えた回の学習記録。しおり（save）は結末で消えるので、答え・一言・ふり返りをここ（cm.done）に写して残す。新しく読み始めても消えず、新しいもの 3 回分を持つ。 */
  var RECORDS = 3;
  function recordKeys(cm) { return Object.keys(cm.done).sort(function (a, b) { return b - a; }); }
  function keepRecord(cm, rec) {
    var key = Date.now();
    while (cm.done[key]) key++;
    cm.done[key] = rec;
    recordKeys(cm).slice(RECORDS).forEach(function (k) { delete cm.done[k]; });
    return String(key);
  }
  /** 学習記録 rec を、結末の画面・コピー・印刷が使う形にする。 */
  function recordView(chId, rec, at) {
    var ch = G.chapters[chId], cm = chMeta(chId), last = (ch.acts || []).filter(function (a) { return a.id === rec.act; })[0];
    return { ch: ch, at: at, endingId: rec.e, ending: ch.endings && ch.endings[rec.e] || {}, q: rec.q, ok: rec.ok, totalQ: cm.q || 0, totalOk: cm.ok || 0,
      words: last ? actWords(chId, last) : [], picks: rec.picks, reviewCount: reviewItems(chId, rec.picks).length,
      memos: (ch.acts || []).filter(function (a) { return a.id === rec.act || rec.memo[a.id]; }).map(function (a) { return { id: a.id, title: a.title, x: rec.memo[a.id] || '' }; }),
      furikaeri: rec.fq.map(function (q) { var id = V.textMark(q); return { id: id, q: q, x: rec.note[id] || '' }; }),
      meters: (ch.meters || []).map(function (m) { return { name: m.name, x: meterWord(m, rec.m[m.id]) }; }).filter(function (m) { return m.x; }),
      acts: (ch.acts || []).map(function (a) { var x = rec.astat[a.id]; return { id: a.id, title: a.title, q: x ? x[0] : 0, ok: x ? x[1] : 0 }; }),
      bound: (ch.genbun || []).filter(function (g) { return cm.gen[g.id]; }).length, genTotal: (ch.genbun || []).length };
  }
  /** 結末でメーターを数字でなく言葉で示す（帖データの meters[].end：[この値以上, 言葉] の並び）。 */
  function meterWord(m, v) {
    return typeof v === 'number' ? (m.end || []).reduce(function (w, x) { return v >= x[0] ? x[1] : w; }, '') : '';
  }
  /** 目次から、残しておいた学習記録を開く。 */
  function openRecord(chId, key) {
    leave(); pull(); stale = false;
    var found = G.chapters[chId] && recordsOf(chId).filter(function (r) { return r.key === key; })[0], rec = found && found.rec;
    if (!rec) return showChapter(chId);
    mode = 'record'; screenNow = 'record'; st = null; cur = null;
    record = { ch: chId, key: key };
    UI.reading(true);
    UI.ending(Object.assign(recordView(chId, rec, key === 'now' ? Date.now() : +key), { kept: true, now: key === 'now' }));
  }
  /** 一言（memo）・ふり返り（note）を書いた。読み終えた回の記録なら、その記録に。読んでいる途中なら、しおりに。 */
  function write(map, id, x) {
    x = String(x || '').slice(0, 400);
    var c = record && chMeta(record.ch), rec = c && (record.key === 'now' ? c.save : c.done[record.key]);
    if (rec) { (rec[map] = rec[map] || {})[id] = x; saveMeta(); }
    else if (st) { st[map][id] = x; persist(); }
  }

  /* ---------- 表紙・目次・開始 ---------- */
  function whereOf(chId) {
    var cm = chMeta(chId), ix = index(chId), e = cm.save && ix && ix.map[cm.save.node];
    var end = e && atActEnd(ix, cm.save);
    return end ? ix.map[ix.first[end]].act.title + '（まとめ）' : e ? e.act.title : '';
  }
  function hasSave(chId) { var cm = chMeta(chId), ix = index(chId); return !!(cm.save && ix && ix.map[cm.save.node]); }
  function leave() {
    epoch++;
    stopActivity();
    // 段の終わりで読むのをやめた：しおりは次の段のはじめ（ほかのタブが先へ進めていたら触らない）
    if (st && mode === 'actend') { pull(); if (chMeta(st.ch).save === st) st.phase = null; }
    record = null;
    if (st && mode !== 'end' && mode !== 'title' && mode !== 'error') persist();
    actNext = null;
    UI.closeModal(); UI.card(null); UI.actEnd(null); UI.cutin(null); UI.caption(null); UI.textHidden(false);
    stg('arrows', null);
  }
  function showTitle() {
    leave(); pull(); stale = false;
    mode = 'title'; screenNow = 'title'; st = null; cur = null;
    UI.reading(false);
    var last = meta.last && G.chapters[meta.last] && hasSave(meta.last) ? { id: meta.last, title: G.chapters[meta.last].title, where: whereOf(meta.last) } : null;
    UI.title({ classroom: classroom(), last: last, canSave: canSave, sound: meta.settings.sound, bgm: meta.settings.bgm, chapters: (G.chapterOrder || []).map(function (id) {
      var c = G.chapters[id], cm = chMeta(id), pc = G.chars && G.chars[c.pov], saved = hasSave(id),
        latest = saved ? cm.save : cm.done[recordKeys(cm)[0]];
      return { id: id, no: c.no, title: c.title, sub: c.sub, povNote: c.povNote, total: (c.acts || []).length, color: pc && pc.look && pc.look.colors ? pc.look.colors[0] : null,
        rate: cm.q ? Math.round((cm.ok || 0) / cm.q * 100) : null, latest: latest ? { q: latest.q, ok: latest.ok, active: saved } : null,
        cleared: (c.acts || []).filter(function (a) { return cm.cleared[a.id]; }).length, endings: Object.keys(cm.endings).length, hasSave: hasSave(id) };
    }) });
    bgm('title');
  }
  function actOpen(ch, cm, i) { return classroom() || i === 0 || !!cm.cleared[ch.acts[i].id] || !!cm.cleared[ch.acts[i - 1].id]; }
  function showChapter(chId) {
    var ch = G.chapters[chId];
    if (!ch) return showTitle();
    leave(); pull(); stale = false;
    mode = 'title'; screenNow = 'chapter:' + chId; st = null; cur = null;
    UI.reading(false);
    bgm('title');
    var cm = chMeta(chId), ix = index(chId), recs = recordsOf(chId), here = hasSave(chId) ? ix.map[cm.save.node].act.id : null;
    UI.chapter({ ch: ch, hasSave: hasSave(chId), where: whereOf(chId), classroom: classroom(),
      records: recs.map(function (r) { var e = ch.endings && ch.endings[r.rec.e]; return { key: r.key, at: +r.key, q: r.rec.q, ok: r.rec.ok, title: e ? G.plain(e.title) : r.key === 'now' ? '' : '読了' }; }),
      copyActs: (ch.acts || []).filter(function (a) { return recs.some(function (r) { return hasAct(r.rec, a.id); }); }).map(function (a) { return { id: a.id, title: a.title }; }),
      acts: (ch.acts || []).map(function (a, i) {
        var x = Array.isArray(cm.stat[a.id]) ? cm.stat[a.id] : null;
        return { id: a.id, title: a.title, scope: a.scope, minutes: a.minutes, cleared: !!cm.cleared[a.id], open: actOpen(ch, cm, i), here: a.id === here, q: x ? x[0] : 0, ok: x ? x[1] : 0 };
      }),
      endings: Object.keys(cm.endings).map(function (e) { return ch.endings && ch.endings[e] ? G.plain(ch.endings[e].title) : e; }) });
  }
  var cameIn = null;   // ここから読み始めた（通して読み進めて来たのではない）節
  function begin(state, resuming) {
    epoch++;
    mine = null; told = false;
    st = state; cameIn = st.node; cur = null; lastScene = null; screenNow = null;
    meta.last = st.ch;
    UI.hideScreen(); UI.closeModal(); UI.reading(true);
    UI.meters(meterView(), classroom());
    bgm('read');
    if (!G.stage) mountStage();
    stg('warm');
    var ix = index(st.ch), at = ix.keys.indexOf(st.node), sc = null, my = epoch;
    if (resuming && atActEnd(ix, st)) at--;   // まとめの後ろには、読み終えた段の舞台を置く
    // 途中から始めるときは、その前の場面をまず舞台に組む
    for (var i = at; i >= 0 && !sc; i--) if (ix.map[ix.keys[i]].n.t === 'scene') sc = ix.map[ix.keys[i]].n;
    if (sc && ix.map[st.node].n !== sc) { mode = 'scene'; return applyScene(sc).then(function () { if (my === epoch && st) go(st.node, resuming); }); }
    go(st.node, resuming);
  }
  /** link：段リンク（#帖/段）から。その段の終わりでは「今日はここまで」を主な道にする。 */
  function start(chId, actId, link) {
    var ix = index(chId);
    if (!ix || !ix.keys.length) return;
    var ch = G.chapters[chId], cm = chMeta(chId), key = ix.keys[0];
    if (actId) {
      var ai = (ch.acts || []).map(function (a) { return a.id; }).indexOf(actId);
      if (ai < 0 || !actOpen(ch, cm, ai) || !ix.first[actId]) return;
      key = ix.first[actId];
    }
    leave();
    var s = actId ? carryTo(chId, actId) : freshState(chId, key);
    if (actId && link) s.only = actId;
    begin(s, false);
  }
  /** しおりがあるのに、はじめから・別の段から読もうとした：何が残り、何が消えるかを見せてから進む。 */
  function askStart(chId, actId, link) {
    var s = hasSave(chId) ? hydrate(chId, chMeta(chId).save) : null, ch = G.chapters[chId];
    var act = actId && ch.acts.filter(function (a) { return a.id === actId; })[0], kept = recordKeys(chMeta(chId));
    // 読み終えた帖の段リンクを読み込み直したとき：黙って始めからにせず、学習記録への道も見せる
    if (link && act && !s && kept.length && chMeta(chId).cleared[actId]) return UI.modal({ id: 'restart', title: '読み終えた段', html: UI.rereadHTML({ ch: chId, act: { id: act.id, title: act.title }, key: kept[0], at: +kept[0] }) });
    if (!s || (!s.q && !s.picks.length && index(chId).map[s.node].ai === 0)) return start(chId, actId, link);
    if (actId && !act) return;
    UI.modal({ id: 'restart', title: act ? '段を開く' : 'はじめから読む', html: UI.restartHTML({ ch: chId, act: act ? { id: act.id, title: act.title } : null, where: whereOf(chId),
      link: !!link, kept: !!kept.length, same: !!act && index(chId).map[s.node].act.id === act.id, q: s.q, ok: s.ok, redo: !!(act && s.astat[act.id]) }) });
  }
  function continueSave(chId, link) {
    pull();
    chId = chId || meta.last;
    var s = chId && G.chapters[chId] ? hydrate(chId, chMeta(chId).save) : null;
    if (!s) return chId && G.chapters[chId] ? start(chId) : showTitle();
    if (link) s.only = link;
    leave();
    begin(s, true);
  }

  /* ---------- 設定・メニュー ---------- */
  function stageName() { return G.stage && G.stage === G.Stage3D ? '3D' : G.stage ? '絵巻（軽量）' : 'なし'; }
  function openSettings(push) {
    eraseArmed = false;
    UI.modal({ id: 'settings', title: '設定', html: UI.settingsHTML(meta.settings, { can3d: can3d(), now: stageName() }), push: push });
  }
  function refresh() {
    UI.applySettings(meta.settings);
    saveMeta();
    if (UI.modalId() === 'settings') UI.modalBody(UI.settingsHTML(meta.settings, { can3d: can3d(), now: stageName() }));
    else if (screenNow === 'title') showTitle();
    if (st) UI.meters(meterView(), classroom());
  }
  function setMode(on) {
    meta.settings.classroom = !!on;
    refresh();
    if (screenNow && screenNow.indexOf('chapter:') === 0 && UI.modalId() !== 'settings') showChapter(screenNow.slice(8));
  }
  function setView(v) {
    meta.settings.view = v === '2d' ? '2d' : '3d';
    if (!G.stage || G.stage !== wantStage()) { mountStage(); replay(); }
    refresh();
  }
  var ACT = {
    advance: function () { if (mode !== 'actend' || st.only !== st.act) advance(); }, next: advance, card: advance,   // 段リンクで来た段の終わりでは、Enter の勢いで次の段へ進まない
    review: function (b) { openReview(b.getAttribute('data-ch'), b.getAttribute('data-scope') === 'run'); },
    'review-pick': function (b) { if (UI.modalId() === 'review') reviewPick(+b.getAttribute('data-i')); },
    'review-hint': function () {
      if (UI.modalId() !== 'review' || review.choice !== null) return;
      review.hinted = true;
      drawReview(false);
    },
    'review-next': function () {
      if (UI.modalId() !== 'review' || review.choice === null) return;
      review.at++; review.choice = null; review.hinted = false;
      drawReview(false);
    },
    pick: function (b) { pick(+b.getAttribute('data-i')); },
    hint: hint,
    title: showTitle,
    chapter: function (b) { showChapter(b.getAttribute('data-ch')); },
    start: function (b) { askStart(b.getAttribute('data-ch')); },
    jump: function (b) { askStart(b.getAttribute('data-ch'), b.getAttribute('data-act')); },
    'start-go': function (b) { start(b.getAttribute('data-ch'), b.getAttribute('data-act') || undefined, !!b.getAttribute('data-link')); },
    memo: function (b) { write('memo', b.getAttribute('data-act'), b.value); },
    note: function (b) { write('note', b.getAttribute('data-note'), b.value); },
    record: function (b) { openRecord(b.getAttribute('data-ch'), b.getAttribute('data-key')); },
    /** 端末の「戻る」：読んでいる途中・結末・学習記録からは、ゲームを離れずに目次へ。 */
    back: function () {
      var id = st ? st.ch : record && record.ch, reading = st && mode !== 'end';
      if (!id) return;
      showChapter(id);
      if (reading && canSave) UI.toast('目次に戻りました。しおりは残っています');
    },
    'continue': function (b) { continueSave(b.getAttribute('data-ch')); },
    quit: showTitle,
    toc: function () { if (st) showChapter(st.ch); },
    menu: function () { UI.modal({ id: 'menu', title: st ? chapterNow().title + '　' + (entry(st.node) ? entry(st.node).act.title : '') : 'メニュー', html: UI.menuHTML({ sound: meta.settings.sound, bgm: meta.settings.bgm, canSave: canSave, rate: st && st.q ? 'この読みの読解率 ' + Math.round(st.ok / st.q * 100) + '％（' + st.ok + '／' + st.q + ' 問・一度目の答え）' : '' }) }); },
    book: function (b) { var id = (b && b.getAttribute('data-ch')) || (st && st.ch); if (id) G.Study.openBook(id, cur && cur.t === 'gen' ? cur.g : null); },
    zukan: function () { G.Study.openZukan(); },
    chars: function (b) { var id = (b && b.getAttribute('data-ch')) || (st && st.ch); if (id) G.Study.openChars(id); },
    log: function () { UI.modal({ id: 'log', title: '履歴　これまでの文と答え', html: UI.logHTML(st ? st.log : [], chapterNow() && chapterNow().pov), push: UI.modalId() === 'menu', wide: true, scroll: 'end' }); },
    howto: function () { UI.modal({ id: 'howto', title: '遊び方', html: UI.howtoHTML(), push: !!UI.modalId() }); },
    sound: function () {
      meta.settings.sound = !meta.settings.sound;
      refresh();
      if (UI.modalId() === 'menu') ACT.menu();
      if (meta.settings.sound) UI.sfx('on');
      UI.toast(meta.settings.sound ? '効果音を入れました' : '効果音を切りました');
    },
    bgm: function () {
      meta.settings.bgm = !meta.settings.bgm;
      refresh();
      bgm();
      if (UI.modalId() === 'menu') ACT.menu();
      UI.toast(meta.settings.bgm ? '音楽を読み込んでいます…' : '音楽を切りました', meta.settings.bgm ? 20000 : 0);
      sayBgm(true);
    },
    quality: function (b) { setQuality(b.getAttribute('data-v')); },
    copy: function () {
      UI.copyText(mode === 'actend' ? UI.actText() : UI.summaryText()).then(function (ok) { UI.toast(ok ? '学習記録をコピーしました' : 'コピーできませんでした。印刷を使ってください'); });
    },
    /** 一段ぶんの記録を、いちばん新しい回から写す（帖の画面）。 */
    'copy-act': function (b) {
      var id = b.getAttribute('data-ch'), a = b.getAttribute('data-act'), act = index(id).ch.acts.filter(function (x) { return x.id === a; })[0], r = recordsOf(id).filter(function (r) { return hasAct(r.rec, a); })[0];
      if (act && r) UI.copyText(UI.actText(Object.assign(actInfo(id, r.rec, act), { kept: true }))).then(function (ok) { UI.toast(ok ? '「' + G.plain(act.title) + '」の記録をコピーしました' : 'コピーできませんでした。記録を開いて印刷してください'); });
    },
    'copy-link': function (b) {
      var url = String(root.location.href).split('#')[0] + '#' + b.getAttribute('data-ch') + '/' + b.getAttribute('data-act');
      UI.copyText(url).then(function (ok) { UI.toast(ok ? 'この段のリンクをコピーしました。開くと、この段から始まります' : url, 5000); });
    },
    print: function () { try { root.print(); } catch (e) {} },
    settings: function () { openSettings(UI.modalId() === 'menu'); },
    set: function (b) { var k = b.getAttribute('data-k'); if (k in meta.settings) { meta.settings[k] = !meta.settings[k]; refresh(); if (k === 'sound' && meta.settings.sound) UI.sfx('on'); if (k === 'bgm') { bgm(); sayBgm(false); } } },
    mode: function (b) { setMode(b.getAttribute('data-v') === '1'); },
    view: function (b) { setView(b.getAttribute('data-v')); },
    erase: function (b) {
      if (!eraseArmed) { eraseArmed = true; b.textContent = 'もう一度押すと、すべての記録を消します'; return; }
      var s = meta.settings; meta = blankMeta(); meta.settings = s; saveMeta(true);
      UI.closeModal(); showTitle(); UI.toast('記録を消しました');
    },
    meter: function (b) {
      if (!st) return;
      var id = b.getAttribute('data-id'), ch = chapterNow();
      var list = meterList().map(function (m) {
        return '<div class="gj-gauge' + (id === m.id ? ' current' : '') + '"><b>' + G.esc(m.name) + '　' + m.val + '／' + m.max + '</b><p>' + G.esc(m.desc || '') + '</p></div>';
      }).join('');
      var how = ch.id === 'kiritsubo' ? '入内や再出仕を断り続けると異聞へ進みます。三つの数値は更衣の境遇を示します。' :
        ch.id === 'wakamurasaki' ? '出立や垣間見での行動によって気配が増えます。少女がこちらを向いた場面の決断後、気配が5以上なら異聞へ進みます。心ひかれは源氏の気持ちを示します。' : '';
      UI.modal({ id: 'meters', title: '数値の見方', html: list + '<p>「異聞」は原文とは異なる結末です。' + how + (classroom() ? '授業モードでは異聞から本文に戻れます。' : '') + '</p><p>読解率は読解問題に一度目で正解した割合です。登場人物として行動を選ぶ「決断」は採点に含みません。</p>' });
    },
    hide: function () { UI.textHidden(true); },
    reveal: function () { UI.textHidden(false); },
    closemodal: function () { UI.closeModal(); },
    modalback: function () { UI.modalBack(); }
  };
  function handle(name, el, ev) { if (ACT[name]) ACT[name](el, ev); }

  /** 場面リンク：#帖id または #帖id/段id */
  function fromHash() {
    var h = String((root.location && root.location.hash) || '').replace(/^#/, '').split('/');
    if (!h[0] || !G.chapters[h[0]]) return false;
    if (h[1] && index(h[0]).first[h[1]]) {
      // 読み込み直したとき、しおりがその段の中にあれば続きから。ほかの段にあれば、確かめてから移る
      var sv = hasSave(h[0]) && chMeta(h[0]).save, ix = index(h[0]);
      if (sv && (atActEnd(ix, sv) || ix.map[sv.node].act.id) === h[1]) { continueSave(h[0], h[1]); return !!st; }
      showChapter(h[0]); askStart(h[0], h[1], true); return true;
    }
    showChapter(h[0]);
    return true;
  }
  function boot() {
    UI = G.UI;
    UI.init(handle);
    loadMeta();
    UI.applySettings(meta.settings);
    var fell = afterCrash();
    publishQuality();
    mountStage();
    root.addEventListener('resize', function () { stg('resize'); });
    root.addEventListener('pagehide', function () { if (st && mode !== 'end') persist(); });
    root.addEventListener('storage', function (e) { if (!e.key || e.key === KEY) sync(); });
    root.document.addEventListener('visibilitychange', sync);
    root.document.addEventListener('visibilitychange', markRun);
    root.addEventListener('pagehide', function () { markRun(true); });
    root.addEventListener('pageshow', markRun);
    // 開いたまま段リンク（#帖/段）を替えたとき
    root.addEventListener('hashchange', function () {
      var h = String(root.location.hash || '').replace(/^#/, '');
      if (h && !G.chapters[h.split('/')[0]]) return;
      leave();
      if (!fromHash()) showTitle();
    });
    if (!fromHash()) showTitle();
    if (fell) { saveMeta(); UI.toast('前に開いたとき、3D の途中で止まったようです。画質を「' + (quality() === 'low' ? '標準' : '軽量') + '」に下げました（設定で変えられます）', 7000); }
    G.booted = true;   // index.html の受け皿が、始められたかを見る
    return G.Engine;
  }

  G.Engine = {
    KEY: KEY, boot: boot, start: start, continueSave: continueSave, title: showTitle, chapter: showChapter, advance: advance, pick: pick,
    /** 原文帳が使う：その帖で開けてよい段。 */
    bookInfo: function (chId) { return { all: classroom(), bound: chMeta(chId).gen }; },
    stageName: stageName,
    _state: function () { return st; }, _mode: function () { return mode; }, _meta: function () { return meta; }, _cur: function () { return cur; },
    _go: function (key) { if (st) { stopActivity(); epoch++; go(key); } }, _index: index
  };
  if (root.document && !root.GENJI_NO_AUTOBOOT) {
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', boot);
    else boot();
  }
})(typeof window !== 'undefined' ? window : globalThis);
