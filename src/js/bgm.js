/* 音楽（BGM）。再生素材は src/audio/title-bgm.b64（MP3 を Base64 化したテキスト）。
   初回読み込みを軽く保つため、音楽を「入」にしたときにだけ読み込む。
   一枚 HTML（dist）では、データが <script type="text/plain" id="gj-bgm-data"> に埋め込まれている。
   曲：Suno で生成した「Dusk at the Imperial Court」（非商用・個人利用）。

   確実に鳴らすための作り：
   - WebAudio（効果音と同じ AudioContext）で鳴らす。最初の操作（タップ・キー）の中で AudioContext を resume しておけば、
     そのあと非同期で読み込み・復号が終わってからでも、どのブラウザでも鳴らせる（<audio>.play() は Safari で拒まれやすい）。
   - 表紙・目次では普通の音量、読んでいる間は文字の邪魔をしない小さな音量（duck）。切り替えはゆっくりフェード。
   - WebAudio が無い環境では <audio> で代わりに鳴らす。
   GJ_BGM.sync(on, where)：where は 'title'（表紙・目次）／'read'（読書中）／'off'（鳴らさない）。 */
(function () {
  'use strict';
  var root = window, doc = document, G = root.GENJI = root.GENJI || {};
  var VOL = { title: 0.42, read: 0.16, off: 0 };
  var MOOD = { on: 1, low: 0.45, off: 0 };   // 読んでいる間の場面ごとの加減（臨終などでは静かに消す）
  var on = false, where = 'title', mood = 'on', fadeT = null, buf = null, loading = false, failed = false;
  var src = null, gain = null, el = null, startedAt = 0;

  function ctx() { return G.UI && G.UI.audio ? G.UI.audio() : null; }
  function dataText(cb) {
    var inl = doc.getElementById('gj-bgm-data');
    if (inl && inl.textContent) { cb(inl.textContent.replace(/\s+/g, '')); return; }
    if (!root.fetch) { cb(null); return; }
    fetch('src/audio/title-bgm.b64').then(function (r) { return r.ok ? r.text() : null; })
      .then(function (t) { cb(t ? t.replace(/\s+/g, '') : null); })
      .catch(function () { cb(null); });
  }
  function bytesOf(b64) {
    var bin = atob(b64), bytes = new Uint8Array(bin.length), i;
    for (i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  function load() {
    if (buf || el || loading || failed) return;
    loading = true;
    dataText(function (b64) {
      if (!b64) { loading = false; failed = true; return; }
      var bytes;
      try { bytes = bytesOf(b64); } catch (e) { loading = false; failed = true; return; }
      var a = ctx();
      if (a && a.decodeAudioData) {
        var ok = function (b) { loading = false; buf = b; apply(); };
        var ng = function () { loading = false; htmlAudio(bytes); };
        try { var p = a.decodeAudioData(bytes.buffer.slice(0), ok, ng); if (p && p.catch) p.catch(ng); } catch (e) { ng(); }
      } else { loading = false; htmlAudio(bytes); }
    });
  }
  /* WebAudio が無い（または復号できない）とき */
  function htmlAudio(bytes) {
    try {
      el = new Audio();
      el.src = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
      el.loop = true; el.preload = 'auto'; el.volume = 0;
      apply();
    } catch (e) { el = null; failed = true; }
  }
  function target() { return on ? (VOL[where] || 0) * (where === 'read' ? MOOD[mood] : 1) : 0; }
  /** 消えていく・戻るまでの秒数。場面で消すときは、余韻を残してゆっくり。 */
  function fadeSec(v, now) { return on && where === 'read' && (mood !== 'on') ? 3.6 : v > now ? 1.6 : 1.1; }
  /** いまの設定・場所に合わせて、鳴らす・音量を変える・止める。 */
  function apply() {
    var v = target(), a = ctx();
    if (v > 0 && !buf && !el) { load(); return; }
    if (buf && a) {
      if (a.state === 'suspended' && a.resume) { try { a.resume(); } catch (e) {} }
      if (v > 0 && !src) {
        gain = a.createGain(); gain.gain.value = 0.0001;
        gain.connect(G.UI && G.UI.audioOut ? G.UI.audioOut() : a.destination);
        src = a.createBufferSource(); src.buffer = buf; src.loop = true;
        src.connect(gain);
        try { src.start(0, startedAt % buf.duration); } catch (e) { try { src.start(0); } catch (e2) {} }
        src._t0 = a.currentTime - (startedAt % buf.duration);
      }
      if (gain) {
        var t = a.currentTime;
        try {
          gain.gain.cancelScheduledValues(t);
          gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
          var sec = fadeSec(v, gain.gain.value);
          gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, v), t + sec);
        } catch (e) { gain.gain.value = v; }
      }
      if (v === 0 && src) {
        var old = src, og = gain; src = null; gain = null;
        startedAt = (a.currentTime - (old._t0 || 0));
        setTimeout(function () { try { old.stop(); } catch (e) {} try { og.disconnect(); } catch (e) {} }, (sec || 1.1) * 1000 + 200);
      }
      return;
    }
    if (el) {
      if (v > 0 && el.paused) { var p = el.play(); if (p && p.catch) p.catch(function () {}); }
      clearInterval(fadeT);
      var from = el.volume, n = 0, steps = Math.round(fadeSec(v, from) * 10);
      fadeT = setInterval(function () {
        n++; el.volume = Math.max(0, Math.min(1, from + (v - from) * n / steps));
        if (n >= steps) { clearInterval(fadeT); if (v === 0 && !el.paused) el.pause(); }
      }, 100);
    }
  }
  /* 自動再生が止められている場合に備え、操作のたびに（操作の中で）音の出口を起こしておく */
  function wake() {
    var a = ctx();
    if (a && a.state === 'suspended' && a.resume) { try { a.resume(); } catch (e) {} }
    if (on && target() > 0) {
      if (el && el.paused) { var p = el.play(); if (p && p.catch) p.catch(function () {}); }
      apply();
    }
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) { doc.addEventListener(ev, wake, { passive: true, capture: true }); });

  root.GJ_BGM = {
    /** on：音楽の設定。w：'title' | 'read' | 'off'（省略時はいまのまま） */
    sync: function (o, w) { on = !!o; if (w) where = w; apply(); },
    play: function () { on = true; apply(); },
    stop: function () { on = false; apply(); },
    /** 場面の加減：'on' | 'low' | 'off' */
    mood: function (m) { m = MOOD[m] === undefined ? 'on' : m; if (m !== mood) { mood = m; apply(); } },
    where: function (w) { where = w; apply(); },
    /** テスト用 */
    loaded: function () { return !!(buf || el); },
    playing: function () { return !!(src || (el && !el.paused)); },
    level: function () { return target(); }
  };
})();
