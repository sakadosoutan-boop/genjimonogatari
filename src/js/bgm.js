/* 音楽（BGM）。再生素材は src/audio/title-bgm.b64（MP3 を Base64 化したテキスト）。
   初回読み込みを軽く保つため、音楽を「入」にしたときにだけ読み込む。
   一枚 HTML（dist）では、データが <script type="text/plain" id="gj-bgm-data"> に埋め込まれている。
   曲：Suno で生成した「Dusk at the Imperial Court」（非商用・個人利用）。

   作り：
   - <audio> で少しずつ復号しながら流す（曲をまるごと WebAudio に展開すると 138MB ほどになり、古い端末には重い）。
     音量は WebAudio の gain で動かす（iPhone・iPad では <audio> の volume が効かない）。WebAudio が無ければ volume で代える。
   - 操作（タップ・キー）の外で始めた再生は拒まれることがある。押したときに無音を一度鳴らしておき、それでも拒まれたら次の操作で鳴らす。
   - 表紙・目次では普通の音量、読んでいる間は文字の邪魔をしない小さな音量（duck）。切り替えはゆっくりフェード。
   - 画面が隠れたら止め、戻ったら続きから。読み込めなかったら、次の操作や場面で取り直す。
   GJ_BGM.sync(on, where)：where は 'title'（表紙・目次）／'read'（読書中）／'off'（鳴らさない）。 */
(function () {
  'use strict';
  var root = window, doc = document, G = root.GENJI = root.GENJI || {};
  var VOL = { title: 0.42, read: 0.16, off: 0 };
  var MOOD = { on: 1, low: 0.45, off: 0 };   // 読んでいる間の場面ごとの加減（臨終などでは静かに消す）
  var SILENT = 'data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA';
  var on = false, where = 'title', mood = 'on', el = null, gain = null, url = null;
  var loading = false, fails = 0, retryAt = 0, fadeT = null, stopT = null, say = null, said = '', live = false;   // live：いまのデータで実際に鳴り始めた

  function ctx() { return G.UI && G.UI.audio ? G.UI.audio() : null; }
  /** 音の出口を起こす。電話などのあと、iPhone・iPad では 'interrupted' になっている。 */
  function rouse(a) {
    if (!a || a.state === 'running' || a.state === 'closed' || !a.resume) return;
    try { var p = a.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }

  /* ---------- 読み込み ---------- */
  function dataText(cb) {
    var inl = doc.getElementById('gj-bgm-data');
    if (inl && inl.textContent) { cb(inl.textContent.replace(/\s+/g, '')); return; }
    if (!root.fetch) { cb(null); return; }
    fetch('src/audio/title-bgm.b64').then(function (r) { return r.ok ? r.text() : null; })
      .then(function (t) { cb(t ? t.replace(/\s+/g, '') : null); }, function () { cb(null); });
  }
  function bytesOf(b64) {
    var bin = atob(b64), bytes = new Uint8Array(bin.length), i;
    for (i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  /** 読めなかった。少し間をおけば（続けて失敗するほど長く）、次の操作・場面でまた取りに行く。 */
  function failed() {
    loading = false; url = null; live = false;
    retryAt = Date.now() + Math.min(60000, 3000 * Math.pow(2, fails++));
    tell('fail');
  }
  function load() {
    if (url || loading || Date.now() < retryAt) return;
    loading = true;
    if (!make()) return failed();
    dataText(function (b64) {
      try { url = b64 && URL.createObjectURL(new Blob([bytesOf(b64)], { type: 'audio/mpeg' })); } catch (e) { url = null; }
      if (!url) return failed();
      loading = false;
      el.loop = true; el.src = url;
      apply();
    });
  }
  function make() {
    if (el) return true;
    if (!root.Audio) return false;
    el = new root.Audio(); el.preload = 'auto';
    el.addEventListener('error', function () { if (url) { try { URL.revokeObjectURL(url); } catch (e) {} failed(); } });   // 壊れたデータ
    var a = ctx();
    if (a && a.createMediaElementSource) {
      try {
        gain = a.createGain(); gain.gain.value = 0.0001;
        a.createMediaElementSource(el).connect(gain);
        gain.connect(G.UI.audioOut ? G.UI.audioOut() : a.destination);
      } catch (e) { gain = null; }
    }
    if (!gain) el.volume = 0;
    el.src = SILENT;
    try { quiet(el.play()); } catch (e) {}
    return true;
  }
  function quiet(p) { if (p && p.catch) p.catch(function () {}); }

  /* ---------- 鳴らす・音量を変える・止める ---------- */
  function target() { return on ? (VOL[where] || 0) * (where === 'read' ? MOOD[mood] : 1) : 0; }
  function playing() { return !!(url && live && !el.paused); }
  function start() {
    rouse(ctx());
    if (live && !el.paused) return tell('on');
    function went() { live = true; if (playing()) tell('on'); }
    var p; try { p = el.play(); } catch (e) { return; }
    if (p && p.then) p.then(went, function (e) { if (e && e.name === 'NotAllowedError') tell('tap'); });
    else went();
  }
  /** 消えていく・戻るまでの秒数。場面で消すときは、余韻を残してゆっくり。 */
  function fadeSec(v, now) { return on && where === 'read' && (mood !== 'on') ? 3.6 : v > now ? 1.6 : 1.1; }
  function fade(v) {
    var now = gain ? gain.gain.value : el.volume, sec = fadeSec(v, now), n = 0, steps = Math.round(sec * 10);
    clearInterval(fadeT); clearTimeout(stopT);
    if (gain) {
      var t = ctx().currentTime;
      try {
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(Math.max(0.0001, now), t);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, v), t + sec);
      } catch (e) { gain.gain.value = v; }
    } else {
      fadeT = setInterval(function () {
        n++; el.volume = Math.max(0, Math.min(1, now + (v - now) * n / steps));
        if (n >= steps) clearInterval(fadeT);
      }, 100);
    }
    if (v === 0) stopT = setTimeout(function () { el.pause(); }, sec * 1000 + 200);
  }
  /** いまの設定・場所に合わせる。 */
  function apply() {
    var v = target();
    if (doc.hidden) { if (url) el.pause(); return; }   // 別のタブやアプリに移っている間は鳴らさない
    if (v > 0 && !url) return load();
    if (!url) return;
    if (v > 0) start();
    fade(v);
  }
  /** say に、どうなったかを一度ずつ知らせる：'on' 鳴った／'quiet' この場面では鳴らさない／'tap' 次の操作で鳴る／'fail' 読めなかった */
  function tell(r) {
    if (!say || r === said) return;
    var f = say; said = r;
    if (r === 'on' || r === 'quiet') say = null;
    f(r);
  }
  /* 操作のたびに（操作の中で）音の出口を起こし、止まっていれば鳴らし直す・取り直す */
  function wake() {
    rouse(ctx());
    if (target() > 0 && !playing()) apply();
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) { doc.addEventListener(ev, wake, { passive: true, capture: true }); });
  doc.addEventListener('visibilitychange', apply);

  root.GJ_BGM = {
    /** on：音楽の設定。w：'title' | 'read' | 'off'（省略時はいまのまま） */
    sync: function (o, w) { if (o && !on) retryAt = 0; if (!o) say = null; on = !!o; if (w) where = w; apply(); },
    /** 音楽を入れた結果を、わかったときに知らせる（tell の四つ）。 */
    when: function (fn) {
      say = fn; said = '';
      if (target() === 0) tell('quiet'); else if (playing()) tell('on'); else if (!url && !loading) tell('fail');
    },
    play: function () { on = true; apply(); },
    stop: function () { on = false; apply(); },
    /** 場面の加減：'on' | 'low' | 'off' */
    mood: function (m) { m = MOOD[m] === undefined ? 'on' : m; if (m !== mood) { mood = m; apply(); } },
    where: function (w) { where = w; apply(); },
    /** テスト用 */
    loaded: function () { return !!url; },
    playing: playing,
    level: function () { return target(); }
  };
})();
