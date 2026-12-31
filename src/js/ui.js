/* 画面（GENJI.UI）：表紙・帖の目次・文字の窓・選択肢・メーター・初登場の帯・設定・履歴・結末とふり返り・効果音。
 * ここは「描くだけ」。物語の進行と状態は engine.js が持ち、ボタン（data-gj="…"）は init に渡された handler へ返す。
 * DOM は #gj-stage（舞台）と #gj-ui（その上の文字と操作）。クラス名は gj-。 */
(function (root) {
  'use strict';
  var G = root.GENJI = root.GENJI || {};
  var el = {}, handler = function () {}, typing = null, modalStack = [], timers = {}, lastFocus = null;
  var ASK = { read: '読解', subject: '主語', keigo: '敬意の方向', kokoro: '心情', judge: '決断', waka: '和歌' };
  var BUBBLE = { hush: 'ささやき', anger: '怒り', think: '心の内', waka: '和歌', cry: '涙' };
  var NUM = '一二三四五六七八九';
  // 文字送り：一字ずつの間（ミリ秒）と、約物のあとの「間」
  var TYPE = { base: 18, pause: { '、': 80, '，': 80, '。': 160, '！': 160, '？': 160, '」': 70, '』': 70, '…': 55, '—': 35, '―': 35, '　': 55 } };

  function esc(s) { return G.esc(s); }
  function rich(s) { return G.rich(s); }
  function reduced() { try { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
  function charOf(id) { return (G.chars && G.chars[id]) || { name: id || '', seal: '・' }; }
  function colorOf(id) { var c = charOf(id); return (c.look && c.look.colors && c.look.colors[0]) || '#8a7a9a'; }
  function kanji(n) { return n <= 10 ? '一二三四五六七八九十'.charAt(n - 1) : n <= 19 ? '十' + NUM.charAt(n - 11) : (NUM.charAt(Math.floor(n / 10) - 1) + '十' + (n % 10 ? NUM.charAt(n % 10 - 1) : '')); }
  function pct(a, b) { return b ? Math.round(a / b * 100) : null; }
  function bar(v, max, cls) { var p = max ? Math.max(0, Math.min(100, v / max * 100)) : 0; return '<span class="gj-bar' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><i style="width:' + p.toFixed(0) + '%"></i></span>'; }

  /* ---------- 組み立て ---------- */
  // 上の帯のボタン。wide＝スマホでは隠す、mid＝タブレットの幅でも隠す（どれもメニュー ≡ から開ける）
  var TOOLS = [['toc', '目次', 'wide'], ['book', '原文帳', ''], ['chars', '人物', 'wide mid'], ['zukan', '図鑑', 'wide'], ['log', '履歴', 'mid'], ['settings', '設定', 'wide'], ['bgm', '音楽', 'wide'], ['sound', '効果音', 'wide']];
  function init(h) {
    handler = h || handler;
    var stage = document.getElementById('gj-stage'), ui = document.getElementById('gj-ui');
    if (!stage) { stage = document.createElement('div'); stage.id = 'gj-stage'; document.body.appendChild(stage); }
    if (!ui) { ui = document.createElement('div'); ui.id = 'gj-ui'; document.body.appendChild(ui); }
    ui.className = 'gj-ui';
    ui.innerHTML =
      '<header class="gj-top"><button type="button" class="gj-ib gj-burger" data-gj="menu" aria-label="メニュー（目次・人物・図鑑・設定・表紙へ）"><i></i></button>' +
        '<div class="gj-top-t"><b></b><span></span></div><div class="gj-meters" role="group" aria-label="メーター"></div>' +
        '<nav class="gj-tools" aria-label="帳面と設定">' + TOOLS.map(function (t) {
          var tog = t[0] === 'sound' || t[0] === 'bgm';
          return '<button type="button" class="gj-tool' + (t[2] ? ' ' + t[2] : '') + (tog ? ' gj-tog' : '') + '" data-gj="' + t[0] + '"' + (tog ? ' aria-pressed="false"' : '') + '>' +
            (tog ? '<i class="' + (t[0] === 'bgm' ? 'gj-onpu' : 'gj-snd') + '" aria-hidden="true"></i><span>' + t[1] + '</span>' : t[1]) + '</button>';
        }).join('') + '</nav></header>' +
      '<div class="gj-notes" aria-live="polite"></div>' +
      '<div class="gj-cutin" aria-live="polite"></div><div class="gj-caption" aria-live="polite"></div>' +
      '<button type="button" class="gj-card" data-gj="card" hidden></button>' +
      // 文字の窓：大きさは固定。上のふちに名札（左）と小さな札のボタン（右）、窓の中は本文と「次へ」だけ。問いの選択肢と問う原文は窓の上に浮かべる
      '<section class="gj-actend" aria-label="段の終わりのまとめ" hidden></section>' +
      '<section class="gj-panel" aria-label="本文の窓" hidden><div class="gj-wbar"><div class="gj-wname"></div><div class="gj-wtabs" role="toolbar" aria-label="窓の操作"></div></div>' +
        '<div class="gj-wmain"><div class="gj-panel-body" tabindex="-1"></div><div class="gj-more" aria-hidden="true">▼ 続き</div></div><div class="gj-float" hidden></div><div class="gj-wact"></div></section>' +
      '<button type="button" class="gj-reveal" data-gj="reveal" hidden><span>文字を表示</span></button>' +
      '<main class="gj-screen" hidden></main>' +
      '<div class="gj-fade" aria-hidden="true"></div>' +
      '<div class="gj-modal" hidden><div class="gj-modal-box" role="dialog" aria-modal="true" aria-labelledby="gj-modal-title"><header><button type="button" class="gj-mini" data-gj="modalback" hidden>← 戻る</button><h3 id="gj-modal-title"></h3><button type="button" class="gj-ib gj-x" data-gj="closemodal" aria-label="閉じる">×</button></header><div class="gj-modal-body"></div></div></div>' +
      '<div class="gj-toast" role="status" aria-live="polite"></div>';
    el = { root: ui, stage: stage, top: ui.querySelector('.gj-top'), meters: ui.querySelector('.gj-meters'), cutin: ui.querySelector('.gj-cutin'), caption: ui.querySelector('.gj-caption'),
      notes: ui.querySelector('.gj-notes'), card: ui.querySelector('.gj-card'), actend: ui.querySelector('.gj-actend'), panel: ui.querySelector('.gj-panel'), body: ui.querySelector('.gj-panel-body'), reveal: ui.querySelector('.gj-reveal'),
      wname: ui.querySelector('.gj-wname'), wtabs: ui.querySelector('.gj-wtabs'), float: ui.querySelector('.gj-float'), wact: ui.querySelector('.gj-wact'),
      screen: ui.querySelector('.gj-screen'), fade: ui.querySelector('.gj-fade'), modal: ui.querySelector('.gj-modal'), toast: ui.querySelector('.gj-toast'), sound: ui.querySelector('[data-gj="sound"]'), bgm: ui.querySelector('[data-gj="bgm"]') };
    ui.addEventListener('click', protectAdvance, true);
    ui.addEventListener('click', onClick);
    ui.addEventListener('input', function (e) { var t = e.target; if (!t || !t.getAttribute) return;
      if (t.getAttribute('data-act') || t.getAttribute('data-note')) wrote(t); else if (t.getAttribute('data-st') && G.Study) G.Study.handle(t.getAttribute('data-st'), t); });
    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', expireToast);
    root.addEventListener('pageshow', expireToast);
    href = root.location.href;
    root.addEventListener('popstate', onPop);
    root.addEventListener('hashchange', function () { href = root.location.href; });
    root.addEventListener('scroll', function (e) { if (e.target === el.body || (e.target.closest && e.target.closest('.gj-panel-body, .gj-vt'))) checkMore(); }, true);
    ui.addEventListener('wheel', onWheel, { passive: false });
    root.addEventListener('resize', floatRoom);
    if (root.ResizeObserver) {
      var observer = new root.ResizeObserver(floatRoom);
      observer.observe(el.panel);
      observer.observe(el.float);
    }
    return el;
  }
  /** 一言・ふり返りの欄に書いた：保存に渡し、コピーと印刷が使う控えも合わせる。 */
  function wrote(t) {
    var m = ending.last, id = t.getAttribute('data-note'), act = t.getAttribute('data-act');
    handler(id ? 'note' : 'memo', t);
    var p = t.parentNode.querySelector('.gj-ink'); if (p) p.textContent = t.value;
    if (m && !el.screen.hidden) (id ? m.furikaeri : m.memos).forEach(function (x) { if (x.id === (id || act)) x.x = t.value; });
  }
  // 送りボタンが消えた位置で続いている連打だけを無視する。
  // 番号キー、支援技術のクリック、別の位置を選び直した操作は止めない。
  var lastAdvance = null;
  function protectAdvance(e) {
    expireToast();
    if (!e.detail && !e.pointerType) return;
    var t = e.target, now = performance.now();
    var same = lastAdvance && now - lastAdvance.time < 450 &&
      Math.hypot(e.clientX - lastAdvance.x, e.clientY - lastAdvance.y) < 44;
    var next = t.closest('[data-gj="next"], [data-gj="card"], [data-gj="advance"]') ||
      (el.panel.contains(t) && el.body.querySelector('[data-tap]') && !t.closest('button,a,input,.gj-gen,.gj-float,.gj-wbar'));
    if (next) lastAdvance = { x: e.clientX, y: e.clientY, time: now };
    else if (same && el.panel.contains(t)) {
      lastAdvance.time = now;
      e.preventDefault();
      e.stopImmediatePropagation();
    } else lastAdvance = null;
  }
  function onClick(e) {
    var t = e.target, st = t.closest('[data-st]'), b = t.closest('[data-gj]');
    if (st && !st.disabled && !/^(INPUT|SELECT)$/.test(st.tagName)) { if (G.Study) G.Study.handle(st.getAttribute('data-st'), st, e); return; }
    if (b) { if (!b.disabled) handler(b.getAttribute('data-gj'), b, e); return; }
    if (t.closest('.gj-fold')) return fold(t.closest('.gj-fold'));
    if (t === el.modal) return handler('closemodal', el.modal, e);
    // 本文の窓の余白を押すと送る（ボタンや原文の層の上は除く）
    if (el.panel.contains(t) && el.body.querySelector('[data-tap]') && !t.closest('button,a,input,.gj-gen,.gj-float,.gj-wbar')) handler('advance', el.panel, e);
    // 問いの窓は、続きを押すと中を送る（答えは選ばない）
    else if (el.panel.contains(t) && el.body.querySelector('.gj-ask') && t.closest('.gj-wmain') && !t.closest('button,a,input')) page(true);
  }
  function onKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var tag = e.target && e.target.tagName, k = e.key;
    if (k === 'Escape') { if (!el.modal.hidden) handler('closemodal'); else if (!el.reveal.hidden) handler('reveal'); return; }
    if (!el.modal.hidden) {
      if (k === 'Tab') {
        var tabs = Array.prototype.filter.call(el.modal.querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex]'), function (b) {
          return !b.disabled && b.tabIndex >= 0 && b.getClientRects().length;
        });
        var i = tabs.indexOf(document.activeElement);
        if (tabs.length && (i < 0 || i === (e.shiftKey ? 0 : tabs.length - 1))) {
          e.preventDefault();
          tabs[e.shiftKey ? tabs.length - 1 : 0].focus();
        }
      }
      return;
    }
    if (!el.screen.hidden) return;
    if (!el.reveal.hidden) {
      if (k === 'h' || k === 'H') handler('reveal');
      return;
    }
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag || '')) return;
    if (k === 'Enter' || k === ' ' || k === 'Spacebar') {
      if (tag === 'BUTTON' || tag === 'A') return;              // フォーカスのあるボタンは、そのまま押される
      e.preventDefault(); handler('advance');
    } else if (/^[1-9]$/.test(k)) {
      var opts = el.float.querySelectorAll('.gj-opt'), o = opts[+k - 1];
      if (o && !o.disabled && !el.panel.hidden) { e.preventDefault(); press(o); o.click(); }
    } else if (k === 'h' || k === 'H') handler('hide');
    else if ((k === 'l' || k === 'L') && el.screen.hidden) handler('log');
  }
  /** キーで選んだときも、押した手応えを見せる。 */
  function press(b) { if (reduced()) return; b.classList.add('gj-press'); setTimeout(function () { b.classList.remove('gj-press'); }, 160); }
  /** 縦書きの原文の上では、ホイールの上下で左右へ送る。端まで来たら、ふつうに窓を送る。 */
  function onWheel(e) {
    var v = e.target.closest && e.target.closest('.gj-vt');
    if (!v || e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    if (e.deltaY > 0 ? vtLeft(v) <= 2 : Math.abs(v.scrollLeft) <= 2) return;
    e.preventDefault();
    v._pageTo = null;
    v.scrollLeft -= e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? v.clientWidth * .8 : 1);
  }
  /** 縦書きの原文の、まだ左に隠れている幅（px）。縦書きの scrollLeft は、右端が 0 で左へ負になる。 */
  function vtLeft(v) { return v.scrollWidth - v.clientWidth - Math.abs(v.scrollLeft); }
  /** 左右に隠れた原文があるときの、端のぼかしと「◀ 続き」（.gj-vt-w。物語の窓と原文帳の両方）。 */
  function vtMarks() {
    Array.prototype.forEach.call(el.root.querySelectorAll('.gj-vt-w'), function (w) {
      var v = w.querySelector('.gj-vt');
      w.classList.toggle('more-l', vtLeft(v) > 16);
      w.classList.toggle('more-r', Math.abs(v.scrollLeft) > 16);
    });
  }
  /** 窓の中で送る所：ふだんは本文の全体。ヒントを出している間は、問いと原文を残してヒントだけ（場所が足りないときは、問いだけを残して原文から下）。 */
  function scroller() {
    var c = el.panel.classList;
    return (c.contains('gj-hinted') && el.body.querySelector(c.contains('gj-tight') ? '.gj-ask-rest' : '.gj-hint')) || el.body;
  }
  function css(node, p) { try { return parseFloat(root.getComputedStyle(node)[p]) || 0; } catch (e) { return 0; } }
  /** 窓の中に続きがあるか。あれば「次へ」は「続き」になり、押すと一頁ぶん送る（原文の縦書きが左に残っていれば、先に左へ）。 */
  function checkMore() {
    var b = scroller(), v = el.body.querySelector('.gj-vt'), left = !!v && !el.panel.hidden && vtLeft(v) > 16;
    // 残りが下の余白だけなら、文字はもう全部見えている。「続き」にしない
    // 原文末尾には図鑑ボタンがある。余白を引きすぎると下端が欠ける。
    var margin = el.panel.classList.contains('gj-p-gen') ? 1 : Math.max(6, css(b, 'paddingBottom') + 2);
    var more = left || (!el.panel.hidden && b.scrollHeight - b.clientHeight - b.scrollTop > margin);
    vtMarks();
    el.panel.classList.toggle('gj-has-more', more);
    el.wact.classList.toggle('gj-to-left', left);
    var nx = el.wact.querySelector('.gj-next') || el.body.querySelector('.gj-game .gj-next'), l = nx && nx.querySelector('.gj-next-l');
    if (l) {
      var want = more ? '続き' : nx.getAttribute('data-label');
      if (l.textContent !== want) l.textContent = want;
      nx.classList.toggle('gj-paging', more);
      nx.setAttribute('aria-label', more ? '続きを読む（この窓の次の頁）' : nx.getAttribute('data-label'));
    }
    return more;
  }
  /** 窓の中を一頁ぶん送る（前の頁の最後の一行は残す）。送ったら true。round：終わりまで来ていたら頭へ戻る（問いの窓）。 */
  function page(round) {
    if (el.panel.hidden) return false;
    var b = scroller(), lh = 32, v = el.body.querySelector('.gj-vt');
    if (!checkMore()) { if (round && b.scrollTop > 0) { b.scrollTop = 0; b._pageTo = null; checkMore(); } return false; }
    var original = el.panel.classList.contains('gj-p-gen');
    if (v && vtLeft(v) > 16) {
      // 縦書きの原文：まず左端まで送る（前の頁の最後の二行ほどを残す）。訳へはそのあとで
      if (v._pageTo != null && v._pageTo > Math.abs(v.scrollLeft) + 2) { v.scrollLeft = -v._pageTo; v._pageTo = null; checkMore(); return true; }
      b.scrollTop = 0; b._pageTo = null;
      v._pageTo = Math.min(v.scrollWidth - v.clientWidth, Math.abs(v.scrollLeft) + Math.max(60, v.clientWidth - css(v, 'lineHeight') * 1.8));
      if (original) { v.scrollLeft = -v._pageTo; v._pageTo = null; checkMore(); return true; }
      if (v.scrollTo && !reduced()) v.scrollTo({ left: -v._pageTo, behavior: 'smooth' }); else v.scrollLeft = -v._pageTo;
      setTimeout(checkMore, reduced() ? 0 : 420);
      return true;
    }
    var bar = b.querySelector('.gj-game > .gj-nav'), foot = bar ? bar.offsetHeight : 0;   // 遊びの窓は、下に「次へ」の行が重なる
    lh = css(b.querySelector('.gj-text, .gj-exp, .gj-ask-q') || b, 'lineHeight') || lh;
    // 前の頁送りがまだ動いている途中で押されたら、まずその頁まで送り切る（速く続けて押しても、遅い端末でも、必ず進む）
    if (b._pageTo != null && b._pageTo > b.scrollTop + 2) { b.scrollTop = b._pageTo; b._pageTo = null; checkMore(); return true; }
    var top = Math.min(b.scrollHeight - b.clientHeight, b.scrollTop + Math.max(lh * 1.5, b.clientHeight - foot - lh * 1.1));
    if (original && b.scrollHeight - b.clientHeight - top < lh) top = b.scrollHeight - b.clientHeight;
    if (original) { b.scrollTop = top; b._pageTo = null; checkMore(); return true; }
    b._pageTo = top;
    if (b.scrollTo && !reduced()) b.scrollTo({ top: top, behavior: 'smooth' }); else b.scrollTop = top;
    setTimeout(checkMore, reduced() ? 0 : 420);
    return true;
  }
  var HIDE = '<button type="button" class="gj-wtab gj-hide-b" data-gj="hide" title="文字を隠して舞台を見る（H キー）" aria-label="文字を隠して舞台を見る"><span><span class="gj-lg">文字を</span>隠す</span></button>';
  /** 窓を描く。o：{ who 名札, tabs 上のふちの札, body 本文, float 窓の上に浮かべるもの, act 主な操作（次へ） } */
  function setBody(o, cls) {
    if (typeof o === 'string') o = { body: o };
    stopTyping();
    el.panel.hidden = false;
    el.panel.className = 'gj-panel' + (cls ? ' ' + cls : '') + (o.float ? ' gj-has-float' : '') + (o.act ? '' : ' gj-noact');
    el.wname.innerHTML = o.who || '';
    el.wname.hidden = !o.who;
    el.wtabs.innerHTML = (o.tabs || '') + HIDE;
    el.float.innerHTML = o.float || '';
    el.float.hidden = !o.float;
    el.wact.innerHTML = o.act || '';
    el.wact.hidden = !o.act;
    el.body.innerHTML = o.body || '';
    el.body.scrollTop = 0; el.body._pageTo = null;
    var choices = el.float.querySelector('.gj-choice-list');
    if (choices) {
      choices.addEventListener('scroll', function () { choiceGuide(choices); }, { passive: true });
      el.float.querySelector('.gj-choice-page').onclick = function () {
        var end = choices.scrollHeight - choices.clientHeight;
        var next = choices.scrollTop >= end - 1 ? 0 : Math.min(end, choices.scrollTop + Math.max(1, choices.clientHeight - 16));
        if (reduced()) { choices.scrollTop = next; choiceGuide(choices); }
        else choices.scrollTo({ top: next, behavior: 'smooth' });
      };
    }
    floatRoom();
    checkMore();
    return el.body;
  }
  function choiceGuide(list) {
    var button = list.parentNode.querySelector('.gj-choice-page');
    button.hidden = list.scrollHeight <= list.clientHeight + 1;
    if (button.hidden) return;
    var bottom = list.getBoundingClientRect().bottom, below = 0;
    list.querySelectorAll('.gj-opt').forEach(function (o) {
      if (o.getBoundingClientRect().bottom > bottom + 1) below++;
    });
    var atEnd = list.scrollTop >= list.scrollHeight - list.clientHeight - 1;
    var label = atEnd ? '先頭へ ↑' : '下にあと' + Math.max(1, below) + '件 ↓';
    if (button.textContent !== label) button.textContent = label;
  }
  /** 選択肢の高さを測り、絵巻と3Dの両方で人物が見える範囲を更新する。 */
  function floatRoom() {
    if (!root.document || !el.panel.isConnected) return;
    var fo = el.reveal.hidden && !el.panel.hidden && !el.float.hidden && el.float.querySelector('.gj-float-opts'), h = fo ? fo.offsetHeight + 6 : 0;
    // 速く読み進めても、前の場面のメーター通知が選択肢の上に残らないようにする。
    if (fo && el.notes.childElementCount) el.notes.replaceChildren();
    var reserve = fo || (el.reveal.hidden && !el.panel.hidden && el.panel.classList.contains('gj-p-fb'));
    var side = reserve && root.matchMedia && root.matchMedia('(orientation: landscape) and (max-height: 520px)').matches;
    // スマホ縦の原文の窓は会話の窓より高い。その分も舞台を上へ寄せる
    var tall = !reserve && el.reveal.hidden && !el.panel.hidden && el.panel.classList.contains('gj-p-gen') && mq('(max-width: 719px) and (min-height: 521px)');
    if (tall) h = Math.max(0, el.panel.offsetHeight - winH());
    document.documentElement.style.setProperty('--gj-float-h', h + 'px');
    if (el.panel.offsetHeight) document.documentElement.style.setProperty('--gj-panel-h', el.panel.offsetHeight + 'px');
    el.root.classList.toggle('gj-answering', !!reserve);
    if (reserve && !fo) el.float.style.setProperty('--gj-feedback-height', el.panel.offsetHeight + 'px');
    if (G.stage && G.stage.questionRoom) {
      var top = reserve || tall ? el.panel.getBoundingClientRect().top - el.wtabs.parentNode.offsetHeight : 0;
      G.stage.questionRoom((reserve || tall) && !side ? Math.max(1, top) : 0, side ? el.panel.getBoundingClientRect().left : 0);
    }
    if (fo) choiceGuide(fo.querySelector('.gj-choice-list'));
    fitHint();
    checkMore();
  }
  /** ヒントを出している間：問いの文（と問う原文）を窓に残して、残りの場所にヒントを収める。二行ぶんも残らない小さな窓では、問いだけを残す。 */
  function fitHint() {
    var h = el.body.querySelector('.gj-hint'), c = el.panel.classList;
    if (!h || !c.contains('gj-hinted')) return;
    var was = c.contains('gj-tight');
    c.remove('gj-tight');
    var tight = h.clientHeight < Math.min(h.scrollHeight - 4, css(h, 'lineHeight') * 1.9) || el.body.scrollHeight > el.body.clientHeight + 2;
    c.toggle('gj-tight', tight);
    if (tight && !was) {
      var rest = scroller();
      rest.scrollTop = Math.min(rest.scrollHeight - rest.clientHeight, Math.max(0, h.getBoundingClientRect().top - rest.getBoundingClientRect().top));
    }
  }
  function mq(q) { try { return !!(root.matchMedia && root.matchMedia(q).matches); } catch (e) { return false; } }
  /** ふだんの文字の窓の高さ（px）。 */
  function winH() {
    var d = document.createElement('i'); d.style.cssText = 'position:absolute;visibility:hidden;height:var(--gj-win-h)';
    el.root.appendChild(d); var h = d.offsetHeight; el.root.removeChild(d); return h;
  }
  /** 上のふちの札だけを描きかえる（原文の層を切りかえたときなど）。 */
  function tabs(html) { el.wtabs.innerHTML = (html || '') + HIDE; checkMore(); }
  function focusNext() {
    var b = el.wact.querySelector('.gj-next');
    if (b && b.focus) try { b.focus({ preventScroll: true }); } catch (e) {}
  }
  function nav(action, label) {
    label = label || '次へ';
    return '<button type="button" class="gj-btn gold gj-next" data-gj="' + action + '" data-label="' + esc(label) + '" aria-label="' + esc(label) + '" title="タップ／Enter で次へ"><span class="gj-next-l">' + esc(label) + '</span><i class="gj-next-a" aria-hidden="true"></i></button>';
  }

  /* ---------- 設定の反映 ---------- */
  function applySettings(s) {
    var c = el.root.classList, d = document.documentElement.classList;
    d.toggle('gj-big', !!s.big);
    d.toggle('gj-noruby', s.ruby === false);
    c.toggle('gj-classroom', s.classroom !== false);
    Sound.on = !!s.sound;
    el.screen.querySelectorAll('.gj-sndchip').forEach(function (chip) {
      var on = !!s[chip.getAttribute('data-gj')];
      chip.setAttribute('aria-checked', String(on));
      chip.querySelector('em').textContent = on ? '入' : '切';
    });
    if (el.sound) { el.sound.setAttribute('aria-pressed', String(!!s.sound)); el.sound.title = s.sound ? '効果音：入（押すと切る）' : '効果音：切（押すと入れる）'; el.sound.setAttribute('aria-label', el.sound.title); }
    if (el.bgm) { el.bgm.setAttribute('aria-pressed', String(!!s.bgm)); el.bgm.title = s.bgm ? '音楽：入（押すと切る）' : '音楽：切（押すと入れる）'; el.bgm.setAttribute('aria-label', el.bgm.title); }
  }

  /* ---------- 上の帯・メーター ---------- */
  function top(info) {
    el.top.querySelector('.gj-top-t b').textContent = info ? info.ch : '';
    var a = info ? String(info.act || '') : '', sp = a.split(/[　\s]+/);
    el.top.querySelector('.gj-top-t span').innerHTML = sp.length > 1 ? '<em>' + esc(sp[0]) + '</em>' + esc(sp.slice(1).join(' ')) : esc(a);
  }
  function meters(list, classroom) {
    el.meters.innerHTML = (list || []).map(function (m) {
      var span = (m.max - m.min) || 1, p = Math.max(0, Math.min(100, (m.val - m.min) / span * 100));
      return '<button type="button" class="gj-meter t-' + esc(m.tone || 'good') + '" data-gj="meter" data-id="' + esc(m.id) + '" title="' + esc(m.name + '：' + (m.desc || '')) + '" aria-haspopup="dialog" aria-label="' + esc(m.name + ' ' + m.val + '／' + m.max + '　意味を見る') + '">' +
        '<span>' + esc(m.name) + '</span><b><i style="width:' + p.toFixed(0) + '%"></i></b><em>' + m.val + '</em></button>';
    }).join('');
    el.meters.classList.toggle('ref', !!classroom);
  }
  function bumpMeter(id, delta) {
    var m = el.meters.querySelector('[data-id="' + id + '"]');
    if (!m || reduced()) return;
    m.classList.remove('bump', 'up', 'down'); void m.offsetWidth; m.classList.add('bump', delta < 0 ? 'down' : 'up');
  }
  /** メーターが動いた：どれが・どちらへ・なぜ、を小さな札で一瞬だけ見せる。 */
  function meterNote(items, reason) {
    if (!items || !items.length || !el.notes) return;
    var n = document.createElement('div');
    n.className = 'gj-note';
    n.innerHTML = items.map(function (x) {
      return '<span class="gj-note-m t-' + esc(x.tone || 'good') + '"><b>' + esc(x.name) + '</b><em>' + (x.delta > 0 ? '＋' : '−') + Math.abs(x.delta) + '</em><i aria-hidden="true">' + (x.delta > 0 ? '▲' : '▼') + '</i></span>';
    }).join('') + (reason ? '<small>' + esc(reason) + '</small>' : '');
    function show() {
      if (el.root.classList.contains('gj-answering')) return;   // 答えを選ぶ画面には重ねない（数値は上の目盛りで分かる）
      el.notes.appendChild(n);
      while (el.notes.children.length > 3) el.notes.removeChild(el.notes.firstChild);
      setTimeout(function () { n.classList.add('out'); }, 2800);
      setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 3400);
    }
    // 広い画面では右上の空いた所に出るのですぐに。狭い画面では、ほかの札が消えてから
    if (mq('(min-width: 900px)')) show(); else inTurn(2200, show);
  }

  /* ---------- 表紙（帖が増えても並ぶ） ---------- */
  function screen(html, cls) {
    stopTyping();
    el.screen.hidden = false;
    el.screen.className = 'gj-screen ' + (cls || '');
    el.screen.innerHTML = html;
    el.screen.scrollTop = 0;
    el.root.classList.add('gj-at-screen');
    el.panel.hidden = true; el.card.hidden = true; el.actend.hidden = true; el.reveal.hidden = true;
    el.root.classList.remove('gj-text-hidden');
    var h = el.screen.querySelector('h1');
    if (h) { h.setAttribute('tabindex', '-1'); try { h.focus({ preventScroll: true }); } catch (e) {} }
  }
  /** 舞台がどれだけ覆われているか：2＝表紙・目次・結末の紙で全部、1＝帳面や設定の窓が重なっている、0＝見えている。3D はこれを見て描画を休む。 */
  function covered() { return !el.screen.hidden ? 2 : !el.modal.hidden ? 1 : 0; }
  function hideScreen() { el.screen.hidden = true; el.screen.innerHTML = ''; el.root.classList.remove('gj-at-screen'); }
  function modeSwitch(classroom) {
    return '<div class="gj-mode" role="group" aria-label="学習モード">' +
      '<button type="button" class="gj-seg" data-gj="mode" data-v="1" aria-pressed="' + !!classroom + '"><b><i class="gj-seg-d" aria-hidden="true"></i>授業モード</b><small>全段を開ける・異聞から本文に戻れる</small></button>' +
      '<button type="button" class="gj-seg" data-gj="mode" data-v="0" aria-pressed="' + !classroom + '"><b><i class="gj-seg-d" aria-hidden="true"></i>挑戦モード</b><small>答えは一度きり・段は順に開く・選び方で物語の終わりが変わる</small></button></div>';
  }
  function kumo() {
    // 金雲（すやり霞）の飾り。表紙と札で使う
    return '<svg class="gj-kumo" viewBox="0 0 320 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 22 Q20 8 46 16 Q60 4 86 12 Q104 2 128 14 L196 14 Q214 4 236 12 Q258 0 280 12 Q300 6 320 18 L320 28 Q296 38 270 30 Q252 40 226 30 L128 30 Q108 40 86 30 Q64 38 44 30 Q20 38 0 30 Z"/></svg>';
  }
  /** 表紙の絵（寝殿造の庭）。一枚にまとめた版（dist）は埋め込んだデータ、ふだんは src/img/cover.webp。無ければ料紙の地のまま。 */
  var coverURI = null;
  // 帖の絵印。表紙の題簽と目次で同じ意匠を使う。
  function chapterArt(id) {
    var art;
    if (id === 'kiritsubo') {
      var bloom = '<path fill="#9874ac" d="M0 0Q-13-5-9-16Q-4-19 0-11Q4-20 9-16Q13-5 0 0"/><path fill="#654583" d="M0 0Q-6-8 0-15Q6-8 0 0"/>';
      art = '<path fill="none" stroke="#8b7947" stroke-width="2" d="M49 87V23M49 63Q27 49 24 33M49 63Q71 49 74 33"/>' +
        '<g transform="translate(49 25)">' + bloom + '</g><g transform="translate(25 39) rotate(-32)">' + bloom + '</g><g transform="translate(73 39) rotate(32)">' + bloom + '</g>' +
        '<path fill="#80906b" d="M49 66Q34 44 4 60Q12 89 49 66Q86 89 94 60Q64 44 49 66"/><path fill="#566e54" d="M49 59Q19 70 49 95Q79 70 49 59"/>' +
        '<path stroke="#e9d498" fill="none" d="M49 89V66L10 61M49 66L88 61"/>';
    } else if (id === 'wakamurasaki') {
      art = '<circle cx="59" cy="41" r="32" fill="#edce89"/><path fill="none" stroke="#776042" stroke-width="3" d="M5 89Q36 68 96 65M28 78L13 56"/>' +
        '<path fill="#788661" d="M22 69Q1 69 4 47Q21 51 22 69M22 69Q11 49 28 41Q38 55 22 69M65 70Q85 69 90 88Q69 89 65 70"/>' +
        '<path fill="#483337" d="M60 48L97 34L71 59Z"/><path fill="#fffaed" d="M27 39Q20 67 49 68Q64 66 74 49L44 36Z"/>' +
        '<path fill="#a55c39" d="M23 37Q34 12 51 35L77 49Q62 66 42 54L45 36Z"/><path fill="#4b3636" d="M26 34L13 39L27 41L32 50L37 42L42 43L44 36Z"/>' +
        '<circle cx="32" cy="35" r="2.8" fill="#fff"/><circle cx="32" cy="35" r="1.7"/><path stroke="#f2d7ad" stroke-width="2" fill="none" d="M49 41L66 48M47 46L61 53"/>';
    } else return '';
    return '<svg class="gj-chap-art" aria-hidden="true" viewBox="0 0 100 100">' + art + '</svg>';
  }
  function coverSrc() {
    if (coverURI) return coverURI;
    var d = document.getElementById('gj-cover-data');
    coverURI = d && d.textContent.trim() ? 'data:image/webp;base64,' + d.textContent.trim() : 'src/img/cover.webp';
    return coverURI;
  }
  function coverWire() {
    var img = el.screen.querySelector('.gj-cover img'); if (!img) return;
    var box = img.parentNode;
    img.onload = function () { box.classList.add('on'); };
    img.onerror = function () { box.classList.add('none'); if (img.parentNode) img.parentNode.removeChild(img); };
    if (img.complete) { if (img.naturalWidth) img.onload(); else img.onerror(); }
  }
  function title(m) {
    var k = '<div class="gj-title"><div class="gj-cover" aria-hidden="true"><img alt="" src="' + coverSrc() + '" decoding="async"><div class="gj-kasumi"><i></i><i></i></div>' + petals() + '</div>' +
      '<div class="gj-title-head">' + kumo() + '<p class="gj-title-kicker">古典探究　読みながら、舞台に立つ</p><h1><ruby>源氏物語<rt>げんじものがたり</rt></ruby></h1>' +
      '<p class="gj-title-lead">登場人物の目で、物語の中へ。<br>主語と敬語から原文を読み解きます。</p><div class="gj-kasane" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div></div><div class="gj-title-sheet">';
    if (m.last) k += '<button type="button" class="gj-resume" data-gj="continue" data-ch="' + esc(m.last.id) + '"><span class="gj-resume-k">しおり</span><span class="gj-resume-b"><b>続きから　' + esc(m.last.title) + '</b><small>' + esc(m.last.where || '') + '</small></span><i class="gj-next-a" aria-hidden="true"></i></button>';
    k += '<h2 class="gj-h">学習モード</h2>' + modeSwitch(m.classroom);
    k += '<h2 class="gj-h">帖を選ぶ<small>' + m.chapters.length + ' 帖</small></h2>';
    if (!m.chapters.length) k += '<p class="gj-empty">帖のデータがまだ読み込まれていません。</p>';
    k += '<div class="gj-chapters">' + m.chapters.map(function (c) {
      var done = c.total && c.cleared >= c.total;
      return '<button type="button" class="gj-chap' + (done ? ' done' : '') + '" data-gj="chapter" data-ch="' + esc(c.id) + '" style="--c:' + esc(c.color || '#7d4f9e') + '">' +
        chapterArt(c.id) + '<span class="gj-chap-t">' + esc(c.title) + '</span>' +
        '<span class="gj-chap-no">第' + kanji(c.no || 1) + '帖' + (c.hasSave ? '<i class="gj-chip-s">途中</i>' : '') + (done ? '<i class="gj-chip-s done">読了</i>' : '') + '</span>' +
        '<span class="gj-chap-b"><b>' + esc(c.sub || '') + '</b><small>' + esc(c.povNote || '') + '</small>' +
        '<span class="gj-chap-p">' + (c.total ? bar(c.cleared, c.total) + '<em>段 ' + c.cleared + '／' + c.total + '</em>' : '') + (c.latest ? '<em>' + (c.latest.active ? '今回ここまで' : '前回の読了') + ' ' + (c.latest.q ? c.latest.ok + '／' + c.latest.q + ' 問' : '読解の回答なし') + '</em>' : '') + (c.rate != null ? '<em>累計読解率 ' + c.rate + '％</em>' : '') + (c.endings ? '<em>結末 ' + c.endings + '</em>' : '') + '</span></span></button>';
    }).join('') + '</div>';
    if (m.chapters.some(function (c) { return c.rate != null; })) k += '<p class="gj-title-note">累計読解率は、各帖で結末まで読み終えた回の一度目の答えを通算した割合です。今回の答えは、しおりと学習記録で確認できます。</p>';
    k += '<div class="gj-title-foot"><button type="button" class="gj-btn" data-gj="zukan">図鑑</button><button type="button" class="gj-btn" data-gj="howto">遊び方</button><button type="button" class="gj-btn" data-gj="settings">設定</button></div>' +
      '<div class="gj-title-snd" role="group" aria-label="音">' + sndChip('bgm', '音楽', m.bgm) + sndChip('sound', '効果音', m.sound) + '</div>' +
      '<p class="gj-title-note">' + (m.canSave === false ? '<b>この端末では記録を保存できません。</b>読むことはできますが、画面を閉じると続きから読めなくなります（結末の画面の「学習記録をコピー」で控えを残せます）。' : '記録はこの端末のブラウザにだけ保存されます。別のブラウザや端末で開くと、そのブラウザでの記録が表示されます。') + '原文の引用は紫の明朝、創作の地の文・台詞は墨色で区別しています。</p></div></div>';
    screen(k, 'gj-s-title');
    coverWire();
  }
  /** 表紙の音のスイッチ（音楽と効果音は別々に入れ切りできる） */
  function sndChip(k, label, on) {
    return '<button type="button" class="gj-sndchip" role="switch" aria-checked="' + !!on + '" data-gj="' + k + '"><i class="' + (k === 'bgm' ? 'gj-onpu' : 'gj-snd') + '" aria-hidden="true"></i><span>' + label + '</span><em>' + (on ? '入' : '切') + '</em></button>';
  }
  /** 表紙に舞う花びら（動きを減らす設定では CSS で止める） */
  function petals() {
    var k = '<div class="gj-petals">';
    for (var i = 0; i < 16; i++) {
      var x = (i * 37 + 11) % 100, d = 9 + (i * 7) % 8, dl = -((i * 2.3) % d), s = 0.6 + ((i * 13) % 7) / 10, sw = ((i * 29) % 60) - 30;
      k += '<i style="left:' + x + '%;--d:' + d + 's;--dl:' + dl.toFixed(1) + 's;--s:' + s.toFixed(2) + ';--sw:' + sw + 'px"></i>';
    }
    return k + '</div>';
  }
  function reviewButton(chId, count) {
    var scoped = typeof count === 'number';
    return '<button type="button" class="gj-btn" data-gj="review" data-ch="' + esc(chId) + '"' + (scoped ? ' data-scope="run"' : '') + (count === 0 ? ' disabled' : '') + '>' +
      (scoped ? 'この回の復習（' + count + '問）' : 'これまでの読み違いを復習') + '</button>';
  }
  function chapter(m) {
    var c = m.ch, nAct = 0;
    var k = '<div class="gj-chapter"><button type="button" class="gj-mini" data-gj="title">← 表紙へ</button>' +
      '<div class="gj-chapter-head">' + (chapterArt(c.id) || kumo()) + '<span class="gj-chap-no">第' + kanji(c.no || 1) + '帖</span><h1>' + esc(c.title) + '</h1><p class="gj-chapter-sub">' + esc(c.sub || '') + '</p></div>' +
      '<p class="gj-pov">' + (G.Study ? G.Study.sealHTML(c.pov) : '') + esc(c.povNote || '') + '</p>' +
      '<p class="gj-intro">' + rich(c.intro || '') + '</p>' +
      (c.id === 'kiritsubo' ? '<p class="gj-title-note">入内や再出仕を断り続けると異聞に進みます。上の数字を押すと、帝の寵愛・周囲の非難・更衣の体調を確認できます。</p>' :
        c.id === 'wakamurasaki' ? '<p class="gj-title-note">出立や垣間見での行動によって気配が増えます。少女がこちらを向いた場面の決断後、気配が5以上なら異聞に進みます。</p>' : '') +
      '<div class="gj-chapter-go">' +
      (m.hasSave ? '<button type="button" class="gj-btn gold" data-gj="continue" data-ch="' + esc(c.id) + '">続きから<small>' + esc(m.where || '') + '</small></button>' : '') +
      '<button type="button" class="gj-btn' + (m.hasSave ? '' : ' gold') + '" data-gj="start" data-ch="' + esc(c.id) + '">はじめから読む</button>' + reviewButton(c.id) + '</div>' +
      (m.records && m.records.length ? '<h2 class="gj-h">学習記録<small>答えと一言。開いてコピー・印刷できます</small></h2><div class="gj-records">' + m.records.map(function (r) {
        return '<button type="button" class="gj-btn" data-gj="record" data-ch="' + esc(c.id) + '" data-key="' + esc(r.key) + '">' + (r.key === 'now' ? '読んでいる途中の記録' : dateOf(r.at) + 'の記録') + '<small>' + esc(r.title) + (r.q ? (r.title ? '　' : '') + '読解 ' + r.ok + '／' + r.q + ' 問' : '') + '</small></button>';
      }).join('') + '</div>' + (m.copyActs.length ? '<div class="gj-copyacts" role="group" aria-label="段ごとに記録をコピー"><span>段ごとにコピー</span>' + m.copyActs.map(function (a) {
        return '<button type="button" class="gj-chip link" data-gj="copy-act" data-ch="' + esc(c.id) + '" data-act="' + esc(a.id) + '" aria-label="' + esc(G.plain(a.title)) + 'の記録をコピー">' + esc(G.plain(a.title).split(/[　\s]+/)[0]) + '</button>';
      }).join('') + '</div>' : '') : '') +
      '<h2 class="gj-h">目次<small>' + (m.classroom ? '授業モード：どの段からでも開けます' : '挑戦モード：前の段を読むと次が開きます') + '</small></h2>' +
      (m.acts.some(function (a) { return a.q; }) ? '<p class="gj-title-note">目次の読解率は各段で最後に回答したときの結果です。今回の段ごとの成績は学習記録で確認できます。</p>' : '') + '<ol class="gj-acts">' + m.acts.map(function (a) {
        var t = String(a.title || ''), sp = t.split(/[　\s]+/), head = sp.length > 1 ? sp[0] : '', name = sp.length > 1 ? sp.slice(1).join(' ') : t;
        if (head) nAct++;
        var st = a.here ? '<i class="gj-st here">しおり</i>' : a.cleared ? '<i class="gj-st done">読了</i>' : a.open ? '' : '<i class="gj-st lock">前の段を読むと開く</i>';
        return '<li><button type="button" class="gj-act' + (a.cleared ? ' done' : '') + (a.here ? ' here' : '') + '" data-gj="jump" data-ch="' + esc(c.id) + '" data-act="' + esc(a.id) + '"' + (a.open ? '' : ' disabled') + '>' +
          '<span class="gj-act-n">' + esc(head || '・') + '</span><b>' + esc(name) + '</b>' +
          '<span class="gj-act-m">' + (a.scope ? '<i class="gj-scope">' + esc(a.scope === '教科書' ? '教科書採録例' : a.scope) + '</i>' : '') + (a.minutes ? '<small>約' + a.minutes + '分</small>' : '') +
          (a.q ? '<small class="gj-act-r">直近の読解 ' + pct(a.ok, a.q) + '％</small>' : '') + st + '</span></button>' +
          (m.classroom ? '<button type="button" class="gj-act-l" data-gj="copy-link" data-ch="' + esc(c.id) + '" data-act="' + esc(a.id) + '" aria-label="' + esc(G.plain(t)) + '　この段のリンクをコピー" title="この段のリンクをコピー"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3.3-3.3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-5.7 0L5 13.300a4 4 0 0 0 5.700 5.700l1.200-1.200"/></svg><small>リンク</small></button>' : '') + '</li>';
      }).join('') + '</ol>' +
      '<div class="gj-title-foot"><button type="button" class="gj-btn" data-gj="book" data-ch="' + esc(c.id) + '">原文帳</button><button type="button" class="gj-btn" data-gj="chars" data-ch="' + esc(c.id) + '">人物</button><button type="button" class="gj-btn" data-gj="zukan">図鑑</button></div>' +
      (m.endings && m.endings.length ? '<p class="gj-title-note">見た結末：' + m.endings.map(esc).join('、') + '</p>' : '') + '</div>';
    screen(k, 'gj-s-chapter');
  }
  function dateOf(t) { var d = new Date(t); return isNaN(d) ? '' : d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日'; }
  var OTHER_PATHS = {
    'k-true': '序で入内を断り続けると「はじまらない物語」、里に戻った更衣が再出仕を断り続けると「里にこもる更衣」に分かれます。',
    'w-true': '第三段で少女がこちらを向いた直後の決断で、気配が5以上になると、垣間見に気づかれて「下ろされた簾」に分かれます。序で大勢で出立し、第二段で供人をみな連れ、第三段で垣に身を乗り出すと届きます。第四段以降からは分岐しません。'
  };
  var IBUN_REASON = {
    'k-ibun-hajimaranu': '入内を勧められても断り続けたため、この異聞に分かれました。',
    'k-ibun-sato': '再出仕を勧められても里にとどまる決断を重ねたため、この異聞に分かれました。',
    'w-ibun': '少女がこちらを向いた場面での決断後、気配が5以上だったため、この異聞に分かれました。'
  };
  /* 答えの記号。履歴・段の終わり・結末・コピーで同じ意味に使う（答えた直後の札 .gj-fb も同じ） */
  var MARK = { ok: ['◎', '一度目で正解'], re: ['○', '読み直して正解'], ng: ['△', '読み違い'], judge: ['◇', '決断'] };
  function markOf(p) { return p.k === 'judge' ? 'judge' : p.ok ? 'ok' : p.re || (p.retry && ('／' + (p.right || '') + '／').indexOf('／' + p.retry + '／') >= 0) ? 're' : 'ng'; }
  function legendText() { return Object.keys(MARK).map(function (k) { return MARK[k][0] + ' ' + MARK[k][1]; }).join('　'); }
  function readingNotes(p) {
    if (p.k === 'judge' || p.ok) return [];
    var notes = [];
    if (p.retry) notes.push('再回答：' + p.retry);
    if (p.right) notes.push('本文の読み：' + p.right);
    return notes;
  }
  /** 結末とふり返り。授業のまとめに使えるよう、コピーと印刷ができる。 */
  function ending(m) {
    var e = m.ending || {}, rate = pct(m.ok, m.q);
    var k = '<div class="gj-end"><p class="gj-sheet-h">' + esc('源氏物語「' + m.ch.title + '」　学習記録　' + dateOf(m.at)) + '<span>' + NAMES + '</span></p><div class="gj-end-head">' + kumo() + '<p class="gj-end-kind ' + esc(e.kind || 'true') + '">' + (m.now ? '読んでいる途中' : e.kind === 'ibun' ? '異聞の結末' : e.kind ? '物語の結末' : '読了') + '</p>' +
      '<h1>' + rich(e.title || m.ch.title) + '</h1><p class="gj-end-ch">' + esc(m.ch.title) + '　' + esc(m.ch.sub || '') + (m.kept ? '<span>' + (m.now ? 'ここまでの' : dateOf(m.at) + 'の') + '学習記録</span>' : '') + '</p></div>' + (e.x ? '<div class="gj-end-x">' + rich(e.x) + '</div>' : '') +
      (OTHER_PATHS[m.endingId] ? '<details class="gj-title-note"><summary>別の結末を見るには（異聞の条件）</summary><p>' + esc(OTHER_PATHS[m.endingId]) + '</p></details>' : '') +
      (IBUN_REASON[m.endingId] ? '<p class="gj-title-note">' + IBUN_REASON[m.endingId] + '</p>' : '') +
      (m.resume ? '<div class="gj-title-foot"><button type="button" class="gj-btn gold" data-gj="continue" data-ch="' + esc(m.ch.id) + '">本文の分岐に戻る</button></div><p class="gj-title-note">ここまでの記録を残し、物語の続きを読めます。</p>' : '') +
      '<div class="gj-end-stats"><div class="main"><small>' + (m.kept && !m.now ? 'この回' : '今回') + 'の読解率（一度目の答え）</small><b>' + (rate == null ? '—' : rate + '<s>％</s>') + '</b><span>' + (m.q ? m.ok + '／' + m.q + ' 問' : '設問なし') + '</span></div>' +
      (m.totalQ ? '<div><small>累計読解率（読了した回）</small><b>' + pct(m.totalOk, m.totalQ) + '<s>％</s></b><span>' + m.totalOk + '／' + m.totalQ + ' 問</span></div>' : '') +
      '<div><small>綴じた原文</small><b>' + m.bound + '<s>／' + m.genTotal + '</s></b><span>編</span></div></div>' +
      (m.meters && m.meters.length ? '<dl class="gj-end-m">' + m.meters.map(function (x) { return '<div><dt>' + esc(x.name) + '</dt><dd>' + esc(x.x) + '</dd></div>'; }).join('') + '</dl>' : '');
    k += '<div class="gj-end-go">' + reviewButton(m.ch.id, m.reviewCount || 0) + '<button type="button" class="gj-btn" data-gj="copy">学習記録をコピー</button>' + nextHTML(m) + '</div>';
    if (m.acts && m.acts.some(function (a) { return a.q; })) k += '<h2 class="gj-h">この回の段ごとの読解<small>一度目の答えで数えます</small></h2><ul class="gj-end-acts">' + m.acts.filter(function (a) { return a.q; }).map(function (a) {
      return '<li><span>' + esc(a.title) + '</span>' + bar(a.ok, a.q) + '<b>' + a.ok + '／' + a.q + '</b></li>';
    }).join('') + '</ul>';
    if (m.picks && m.picks.length) k += '<h2 class="gj-h">あなたの読みと決断<small>' + legendText() + '</small></h2>' + foldHTML(m.picks) + '<ol class="gj-picks" id="gj-picks">' + m.picks.map(function (p) {
      var c = markOf(p);
      return '<li class="' + c + '"><i class="gj-pk" role="img" aria-label="' + MARK[c][1] + '">' + MARK[c][0] + '</i><div><small>' + esc([p.act, p.source, ASK[p.k]].filter(Boolean).join('　')) + '</small><p>' + esc(p.q) + '</p><b>' + esc(p.a) + '</b>' + readingNotes(p).map(function (s) { return '<span>' + esc(s) + '</span>'; }).join('') + '</div></li>';
    }).join('') + '</ol>';
    if (m.furikaeri && m.furikaeri.length) k += '<h2 class="gj-h">ふり返り<small>話し合ってみよう・書いてみよう</small></h2><ol class="gj-furikaeri">' + m.furikaeri.map(function (f, i) { return '<li><p id="gj-fq' + i + '">' + rich(f.q) + '</p><div class="gj-memo">' + field('data-note="' + esc(f.id) + '" aria-labelledby="gj-fq' + i + '" placeholder="わたしの考え"', f.x) + '</div></li>'; }).join('') + '</ol>';
    if (m.memos && m.memos.length) k += '<h2 class="gj-h">段ごとの一言<small>わかったこと・気になったこと</small></h2>' + m.memos.map(function (a) { return '<label class="gj-memo"><span>' + esc(G.plain(a.title)) + '</span>' + field('data-act="' + esc(a.id) + '"', a.x) + '</label>'; }).join('');
    if (m.words && m.words.length) k += '<h2 class="gj-h gj-noprint">最後の段の語</h2>' + wordsHTML(m.words);
    k += '<div class="gj-end-out"><button type="button" class="gj-btn" data-gj="copy">学習記録をコピー</button><button type="button" class="gj-btn" data-gj="print">印刷する</button><span class="gj-title-note">' + (m.resume || m.lost ? 'ノートや提出用の文書に貼りつけられます。' : 'この記録は残ります。目次の「学習記録」から、あとで開けます。') + '</span></div>';
    k += '<div class="gj-title-foot">' + (m.nextCh ? nextHTML(m) : '') +
      '<button type="button" class="gj-btn' + (m.nextCh || m.resume ? '' : ' gold') + '" data-gj="chapter" data-ch="' + esc(m.ch.id) + '">目次へ</button><button type="button" class="gj-btn" data-gj="book" data-ch="' + esc(m.ch.id) + '">原文帳で読み直す</button><button type="button" class="gj-btn" data-gj="title">表紙へ</button></div></div>';
    screen(k, 'gj-s-end');
    ending.last = m;
  }
  function nextHTML(m) {
    return m.nextCh ? '<button type="button" class="gj-btn gold" data-gj="chapter" data-ch="' + esc(m.nextCh.id) + '">次の帖へ　' + esc(m.nextCh.title) + '</button>' : m.now ? '<button type="button" class="gj-btn gold" data-gj="continue" data-ch="' + esc(m.ch.id) + '">続きから読む</button>' : '';
  }
  /** 答えの一覧は長いので、画面では畳んでおく（印刷では、畳んでいても全部出す）。 */
  function foldHTML(picks) {
    var n = {}; picks.forEach(function (p) { var c = markOf(p); n[c] = (n[c] || 0) + 1; });
    return '<button type="button" class="gj-btn gj-fold" aria-expanded="false" aria-controls="gj-picks"><span class="gj-fold-l">答えの一覧を開く</span><small>' + Object.keys(MARK).filter(function (c) { return n[c]; }).map(function (c) { return MARK[c][0] + ' ' + n[c]; }).join('　') + '</small></button>';
  }
  function fold(b) {
    var open = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(open));
    b.querySelector('.gj-fold-l').textContent = open ? '答えの一覧を畳む' : '答えの一覧を開く';
  }
  function wordsHTML(words) {
    return words && words.length ? '<div class="gj-words">' + words.map(function (w) { return '<button type="button" class="gj-chip link" data-st="zukan" data-id="' + esc(w.id) + '"><i class="gj-zk-i" aria-hidden="true">図</i>' + rich(w.title) + '</button>'; }).join('') + '</div>' : '';
  }
  var NAMES = '　　年　　組　　番　氏名　　　　　　　　　　　　';
  /** 書き込む欄。印刷では、入力欄の代わりに書いた文（空なら罫線）を出す（.gj-ink）。 */
  function field(attr, x) {
    return '<textarea ' + attr + ' rows="2" maxlength="400">' + esc(x || '') + '</textarea><div class="gj-ink" aria-hidden="true">' + esc(x || '') + '</div>';
  }
  function memoHTML(m) {
    return '<label class="gj-memo"><span>この段の一言<small>わかったこと・気になったこと。学習記録に入ります</small></span>' + field('data-act="' + esc(m.act.id) + '"', m.memo) + '</label>';
  }
  /** 段の終わりのまとめ：この段の読解・今日の語・一言・記録のコピー。次の段の題もここで見せる（札は重ねない）。null で閉じる。 */
  function actEnd(m) {
    if (!m) { el.actend.hidden = true; el.actend.innerHTML = ''; return; }
    actEnd.last = m;
    var r = pct(m.ok, m.q), redo = m.picks.filter(function (p) { return p.k !== 'judge' && !p.ok; }), nx = m.next;
    // 段リンクで来た段（先生がこの段だけを渡した）では「今日はここまで」を主な道に、ふだんは「次の段へ」を主な道にする
    var big = function (on) { return 'gj-btn' + (on ? ' gold gj-actend-go' : ''); }, info = nx.minutes ? '（約' + esc(nx.minutes) + '分' + (nx.scope ? '・' + esc(nx.scope) : '') + '）' : '';
    var stop = '<button type="button" class="' + big(m.only) + '" data-gj="title"><span>今日はここまで<small>しおりは次の段のはじめ</small></span></button>';
    var next = '<button type="button" class="' + big(!m.only) + '" data-gj="next"><span><small>次の段へ' + info + '</small>' + rich(nx.title) + '</span>' + (m.only ? '' : '<i class="gj-next-a" aria-hidden="true"></i>') + '</button>';
    el.actend.innerHTML = '<div class="gj-actend-in">' + kumo() + '<p class="gj-actend-k">ここまで</p><h2 tabindex="-1">' + rich(m.act.title) + '</h2>' +
      '<div class="gj-actend-r"><span>この段の読解</span><b>' + (r == null ? '—' : m.ok + '<s>／' + m.q + ' 問</s>') + '</b>' + (r == null ? '' : bar(m.ok, m.q)) + '<small>一度目の答え' + (m.allQ > m.q ? '　通して ' + pct(m.allOk, m.allQ) + '％' : '') + '</small></div>' +
      (redo.length ? '<details class="gj-actend-redo"><summary>読み直した問い　' + redo.length + ' つ</summary><ul>' + redo.map(function (p) { var c = markOf(p); return '<li><i class="' + c + '" role="img" aria-label="' + MARK[c][1] + '">' + MARK[c][0] + '</i>' + esc(p.q) + '<b>' + esc(p.right || '') + '</b></li>'; }).join('') + '</ul><p class="gj-title-note">' + legendText() + '</p></details>' : '') +
      (m.words.length ? '<h3>今日の語<small>押すと図鑑が開く</small></h3>' + wordsHTML(m.words) : '') + memoHTML(m) +
      '<div class="gj-actend-b"><button type="button" class="gj-btn" data-gj="copy">記録をコピー</button>' + (m.only ? next : stop) + '</div>' + (m.only ? stop : next) + '</div>';
    el.actend.hidden = false; el.actend.scrollTop = 0;
    el.panel.hidden = true;
    sfx('page');
    var h = el.actend.querySelector('.gj-actend-go'); try { h.focus({ preventScroll: true }); } catch (e) {}
  }
  function picksText(L, picks) {
    picks.forEach(function (p, i) {
      L.push((i + 1) + '. ' + MARK[markOf(p)][0] + '［' + [p.act, p.source, ASK[p.k]].filter(Boolean).join('　') + '］' + p.q, '　→ ' + p.a + readingNotes(p).map(function (s) { return '（' + s + '）'; }).join(''));
    });
  }
  /** 一段ぶんの学習記録（一時間の授業の提出用）。 */
  function actText(m) {
    m = m || actEnd.last; if (!m) return '';
    var L = ['源氏物語「' + m.ch.title + '」　' + G.plain(m.act.title) + '　学習記録', '年　　組　　番　氏名：', '日付：' + dateOf(m.at || Date.now())];
    L.push('この段の読解（一度目の答え）：' + (m.q ? m.ok + '／' + m.q + '問（' + pct(m.ok, m.q) + '％）' : '—'));
    if (m.words.length) L.push('今日の語：' + m.words.map(function (w) { return G.plain(w.title); }).join('、'));
    if (m.picks.length) { L.push('', '■ わたしの読みと決断（' + legendText() + '）'); picksText(L, m.picks); }
    var ta = !m.kept && el.actend.querySelector('textarea'), memo = ta ? ta.value : m.memo;
    L.push('', '■ この段の一言', memo || '');
    return L.join('\n');
  }
  /** しおりがあるのに別の所から読もうとしたときの確かめ。 */
  function restartHTML(m) {
    var at = ' data-ch="' + esc(m.ch) + '"', rec = m.q ? '（読解 ' + m.ok + '／' + m.q + ' 問）' : '';
    var x = m.act ? '<p>「' + rich(m.act.title) + '」のはじめから読みます。</p><p>いまのしおり（' + esc(m.where) + '）は、' + (m.same ? 'この段のはじめに戻ります' : 'ここへ移ります') + '。これまでの答えと読解率' + rec + 'は引き継ぎます。' + (m.redo ? 'この段の答えだけは、新しく取りなおします。' : '') + '</p>'
      : '<p>いまのしおり（' + esc(m.where) + '）と、これまでの答え・一言・読解率' + rec + 'が消え、序から読みなおします。</p><p>綴じた原文と、読み終えた段の印' + (m.kept ? '、読み終えた回の学習記録' : '') + 'は残ります。</p>';
    var on = m.act && !m.link;   // 主な道：目次で段を選んだときは「開く」、はじめから・段リンク（読み込み直しのことが多い）では「続きから」
    var keep = '<button type="button" class="gj-btn' + (on ? '' : ' gold') + '" data-gj="continue"' + at + '>続きから読む</button>';
    var go = '<button type="button" class="gj-btn' + (on ? ' gold' : m.act ? '' : ' danger') + '" data-gj="start-go"' + at + (m.act ? ' data-act="' + esc(m.act.id) + '"' : '') + (m.link ? ' data-link="1"' : '') + '>' + (m.act ? 'この段を開く' : '消して、はじめから読む') + '</button>';
    return '<div class="gj-restart">' + x + '<div class="gj-restart-b">' + (on ? go + keep : keep + go) + '<button type="button" class="gj-btn" data-gj="closemodal">やめる</button></div></div>';
  }
  /** 読み終えた帖の段リンクから開いたとき：記録を開くか、段を読み直すかを選ぶ。 */
  function rereadHTML(m) {
    var at = ' data-ch="' + esc(m.ch) + '"';
    return '<div class="gj-restart"><p>この帖は、' + dateOf(m.at) + 'に結末まで読み終えています。答えと一言は、学習記録に残っています。</p><div class="gj-restart-b">' +
      '<button type="button" class="gj-btn gold" data-gj="record"' + at + ' data-key="' + esc(m.key) + '">学習記録を開く</button>' +
      '<button type="button" class="gj-btn" data-gj="start-go"' + at + ' data-act="' + esc(m.act.id) + '" data-link="1">「' + rich(m.act.title) + '」を読み直す</button><button type="button" class="gj-btn" data-gj="closemodal">やめる</button></div></div>';
  }
  /** 学習記録（コピー用のプレーンテキスト）。 */
  function summaryText(m) {
    m = m || ending.last; if (!m) return '';
    var e = m.ending || {}, L = [], rate = pct(m.ok, m.q);
    L.push('源氏物語「' + m.ch.title + '」　学習記録', '年　　組　　番　氏名：', '日付：' + dateOf(m.at));
    L.push(m.now ? '読んでいる途中' : '結末：' + G.plain(e.title || '読了') + (e.kind === 'ibun' ? '（異聞）' : ''));
    L.push('今回の読解率（一度目の答え）：' + (rate == null ? '—' : rate + '％（' + m.ok + '／' + m.q + '問）') + '　綴じた原文：' + m.bound + '／' + m.genTotal + '編');
    if (m.totalQ) L.push('累計読解率（読了した回）：' + pct(m.totalOk, m.totalQ) + '％（' + m.totalOk + '／' + m.totalQ + '問）');
    (m.acts || []).filter(function (a) { return a.q; }).forEach(function (a) { L.push('　' + G.plain(a.title) + '：' + a.ok + '／' + a.q); });
    if (m.picks && m.picks.length) {
      L.push('', '■ わたしの読みと決断（' + legendText() + '）');
      picksText(L, m.picks);
    }
    var memos = (m.memos || []).filter(function (a) { return a.x; });
    if (memos.length) { L.push('', '■ 段ごとの一言'); memos.forEach(function (a) { L.push('　' + G.plain(a.title) + '：' + a.x); }); }
    if (m.furikaeri && m.furikaeri.length) {
      L.push('', '■ ふり返りの問い');
      m.furikaeri.forEach(function (f, i) { L.push((i + 1) + '. ' + G.plain(f.q), '　わたしの考え：' + f.x, ''); });
    }
    return L.join('\n');
  }
  function copyText(text) {
    function fallback() {
      var t = document.createElement('textarea');
      t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(t);
      return ok;
    }
    try {
      if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
        return root.navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
      }
    } catch (e) {}
    return Promise.resolve(fallback());
  }

  /* ---------- 文字の窓：台詞 ---------- */
  /** 名札（窓の上のふちに出す）。pre は名の前に置く札（問いの種類など）。 */
  function speakerHTML(w, povId, extra, pre) {
    if (!w) return extra || pre ? '<div class="gj-who none">' + (pre || '') + (extra || '') + '</div>' : '';
    var id = w === 'you' && povId ? povId : w, c = charOf(id), me = w === 'you' || (povId && w === povId);
    return '<div class="gj-who" style="--c:' + esc(colorOf(id)) + '">' + (pre || '') + (G.Study ? G.Study.sealHTML(id) : '') + '<b>' + esc(c.name) + '</b>' + (me ? '<small class="gj-you">あなた</small>' : '') + (extra || '') + '</div>';
  }
  function stopTyping() {
    if (!typing) return;
    clearTimeout(typing.id);
    typing.caret.remove();
    typing.node.classList.remove('gj-typing');
    typing = null;
  }
  function cue() { var n = el.body.querySelector('.gj-text'); if (n && !n.querySelector('.gj-cue')) n.insertAdjacentHTML('beforeend', '<i class="gj-cue" aria-hidden="true">▼</i>'); el.panel.classList.add('gj-typed'); }
  /** 文字送りの途中なら、残りの単位だけを足して true を返す。 */
  function finishTyping() {
    if (!typing) return false;
    var t = typing;
    if (t.at < t.units.length) t.node.insertAdjacentHTML('beforeend', G.Study.unitsHTML(t.units.slice(t.at)));
    stopTyping();
    cue(); checkMore();
    return true;
  }
  function typeUnits(node, units) {
    var caret = document.createElement('span');
    caret.className = 'gj-caret';
    caret.setAttribute('aria-hidden', 'true');
    var t = typing = { node: node, caret: caret, units: units, at: 0, id: null };
    node.classList.add('gj-typing');
    function tick() {
      if (typing !== t) return;
      if (!caret.parentNode) node.appendChild(caret);
      var u = units[t.at++];
      // 表示済みの文字やルビを残し、カーソルの前に今回の単位だけを入れる。
      caret.insertAdjacentHTML('beforebegin', G.Study.unitHTML(u));
      // 読み始めを固定し、長い文の下段は「続き」で表示する。
      if (t.at === units.length) { finishTyping(); return; }
      if (t.at % 12 === 0) checkMore();
      var wait = TYPE.base + (TYPE.pause[u.b] || 0) + (u.r ? 20 : 0);
      t.id = setTimeout(tick, wait);
    }
    t.id = setTimeout(tick, 60);
  }
  /** 和歌を上の句・下の句の二行に組む。文の中の「…」から歌を探し、拍の見積もりで分ける。 */
  function wakaSplit(x) {
    var s = String(x || ''), a = s.indexOf('「'), b = s.indexOf('」', a + 1);
    if (a < 0 || b < 0) return null;
    var inner = s.slice(a + 1, b), tail = '', sp = inner.indexOf('　');
    if (sp > 0) { tail = inner.slice(sp + 1); inner = inner.slice(0, sp); }
    var us = G.Study.units(inner);
    if (us.length < 18 || us.length > 48 || /[、。！？]/.test(G.plain(inner))) return null;
    var small = /[ゃゅょャュョぁぃぅぇぉ]/, hira = /[ぁ-ゖ]/, kanjiRe = /[一-龠々〆ヵヶ]/, parts = 'にをはもぞやかてばどのへと';
    var mora = [], sum = 0;
    us.forEach(function (u) { sum += u.r ? String(u.r).replace(/[ゃゅょャュョぁぃぅぇぉ]/g, '').length : small.test(u.b) ? 0 : kanjiRe.test(u.b) ? 2 : 1; mora.push(sum); });
    var target = 17 * sum / 31, best = -1, bestD = 99;
    for (var i = 4; i < us.length - 5; i++) {
      var prev = us[i], next = us[i + 1];
      if (!next || (!prev.r && kanjiRe.test(prev.b) && hira.test(next.b) && !next.r) || small.test(next.b)) continue;
      var d = Math.abs(mora[i] - target) - (parts.indexOf(prev.b) >= 0 && !prev.r ? .35 : 0);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0 || bestD > 2.2) return null;
    return { lead: s.slice(0, a), kami: us.slice(0, best + 1), shimo: us.slice(best + 1), tail: tail, after: s.slice(b + 1) };
  }
  function say(m) {
    var narr = !m.w, gen = m.src === 'gen';
    var cls = 'gj-say' + (gen ? ' gen' : '') + (narr ? ' narr' : ' line') + (m.b ? ' b-' + m.b : '');
    var tags = (gen ? '<span class="gj-tag gen" title="校訂本文からの引用（表記を一部調整）">原文</span>' : '') + (m.b && BUBBLE[m.b] ? '<span class="gj-tag bub b-' + m.b + '">' + BUBBLE[m.b] + '</span>' : '') + (m.label ? '<span class="gj-tag note">' + esc(m.label) + '</span>' : '');
    var wk = m.b === 'waka' ? wakaSplit(m.x) : null;
    // flow：遊びの最中に流れる文（歩きながら読む）。「次へ」は出さず、押さなくても遊びは続く
    if (m.flow) tags += '<span class="gj-tag flow">歩きながら</span>';
    setBody({ who: speakerHTML(m.w, m.pov, tags), body: '<div class="' + cls + '"' + (m.flow ? '' : ' data-tap="1"') + '><div class="gj-text" lang="ja"></div></div>', act: m.flow ? '' : nav('next') }, 'gj-p-say' + (narr ? ' gj-p-narr' : '') + (m.flow ? ' gj-p-flow' : ''));
    var node = el.body.querySelector('.gj-text');
    if (wk) {
      var U = G.Study.unitsHTML;
      node.innerHTML = (wk.lead ? '<span class="gj-waka-lead">' + rich(wk.lead) + '</span>' : '') +
        '<span class="gj-waka"><span class="gj-waka-l">' + U(wk.kami) + '</span><span class="gj-waka-l shimo">' + U(wk.shimo) + '</span></span>' +
        (wk.tail ? '<span class="gj-waka-tail">' + rich(wk.tail) + '</span>' : '') + (wk.after ? '<span class="gj-waka-after">' + rich(wk.after) + '</span>' : '');
      if (!reduced() && !m.instant) node.classList.add('gj-waka-in');
      cue(); checkMore(); focusNext();
      return;
    }
    var us = G.Study.units(m.x);
    if (m.instant || reduced() || us.length < 3) { node.innerHTML = G.Study.unitsHTML(us); cue(); checkMore(); }
    else typeUnits(node, us);
    focusNext();
  }
  function gen(ch, g) {
    // 重ねる層のボタンは、窓の上のふちの札に出す
    setBody({ tabs: G.Study.layersHTML ? G.Study.layersHTML(ch, g, true) : '', body: G.Study.genHTML(ch, g, { compact: true, noLayers: !!G.Study.layersHTML }), act: nav('next', '原文帳に綴じて次へ') }, 'gj-p-gen');
    focusNext();
  }

  /* ---------- 文字の窓：問い ---------- */
  function optHTML(n, o, i, k, reviewChoice) {
    var inner = n.k === 'subject' && o.c
      ? (G.Study ? G.Study.plate(o.c) : esc(charOf(o.c).name)) + (o.x ? '<span class="gj-opt-x">' + rich(o.x) + '</span>' : '')
      : '<span class="gj-opt-x">' + rich(o.x) + '</span>';
    var review = reviewChoice !== undefined, answered = review && reviewChoice !== null;
    var mark = answered && (o.ok || i === reviewChoice) ? (o.ok ? ' ok' : ' ng') : '';
    return '<button type="button" class="gj-opt' + mark + (answered && i === reviewChoice ? ' chosen' : '') + '" data-gj="' +
      (review ? 'review-pick' : 'pick') + '" data-i="' + i + '"' + (answered ? ' disabled' : '') + (n.k === 'subject' && o.c ? ' style="--c:' + esc(colorOf(o.c)) + '"' : '') + '><span class="gj-opt-n">' + NUM.charAt(k) + '</span>' + inner + '<span class="gj-opt-m" aria-hidden="true"></span></button>';
  }
  function legendHTML() {
    var K = (G.Study && G.Study.keigoName) || { sonkei: '尊敬', kenjo: '謙譲', teinei: '丁寧' };
    return '<div class="gj-legend" aria-label="敬語の色">' + Object.keys(K).map(function (k) { return '<span class="k-' + k + '"><i></i>' + K[k] + '</span>'; }).join('') + '<small>矢印は「敬う人 → 敬われる人」</small></div>';
  }
  function questionHTML(n, pov) {
    return '<div class="gj-ask-h"><span class="gj-tag k-' + esc(n.k) + '">' + (ASK[n.k] || '問い') + '</span>' +
      (n.w ? speakerHTML(n.w, pov) : '') + '<p class="gj-ask-q">' + rich(n.q) + '</p></div>' +
      (n.stem ? '<div class="gj-stem-wrap"><span class="gj-stem-k">原文</span><div class="gj-stem" lang="ja">' + rich(n.stem) + '</div></div>' : '');
  }
  /** 問い：窓には問いの一文だけ。選択肢は窓の上に、問う原文は広い画面では右に縦書きの帯で浮かべる（狭い画面では窓の中）。 */
  function ask(n, m) {
    var stem = n.stem ? '<span class="gj-stem-k">② 原文</span><div class="gj-stem" lang="ja">' + rich(n.stem) + '</div>' : '';
    var short = n.k !== 'subject' && n.o.every(function (o) { return G.plain(o.x || '').length <= 13; });
    var tag = '<span class="gj-tag k-' + esc(n.k) + '">' + (ASK[n.k] || '問い') + '</span>';
    var body = '<div class="gj-ask k-' + esc(n.k) + (n.stem ? ' has-stem' : '') + '"><p class="gj-ask-q" tabindex="-1"><span class="gj-step">① 問い</span>' + rich(n.q) + '</p><div class="gj-ask-rest">' +
      (n.stem ? '<div class="gj-stem-wrap gj-stem-in">' + stem + '</div>' : '') +
      '<div class="gj-fb-slot"></div>' +
      (n.hint ? '<div class="gj-hint" hidden><b>ヒント</b><p>' + rich(n.hint) + '</p></div>' : '') +
      '<p class="gj-askfoot">' + (n.k === 'judge' ? '<span class="gj-judge-p">あなたなら、どうする？</span>' : '') + '<span class="gj-keyhint">1〜' + m.order.length + ' キーでも選べます</span></p></div></div>';
    var float = (n.stem ? '<div class="gj-stem-wrap gj-stem-float" role="note" aria-label="問う原文">' + stem + '</div>' : '') +
      '<div class="gj-float-opts"><div class="gj-choose"><span class="gj-choose-t">' + (n.stem ? '③' : '②') + (n.o.filter(function (o) { return o.ok; }).length > 1 ? ' 正解は複数。選ぶのは一つ' : ' 答えを選ぶ') + '</span><button type="button" class="gj-choice-page" hidden></button></div><div class="gj-choice-list">' + (n.k === 'keigo' ? legendHTML() : '') + '<div class="gj-opts' + (n.k === 'subject' ? ' subject' : '') + (short ? ' short' : '') + '" role="group" aria-label="選択肢">' +
      m.order.map(function (i, kk) { return optHTML(n, n.o[i], i, kk); }).join('') + '</div></div></div>';
    var tabs = n.hint ? '<button type="button" class="gj-wtab gj-hint-b" data-gj="hint" aria-pressed="false" title="ヒントを見る"><i aria-hidden="true">？</i><span>ヒント</span></button>' : '';
    setBody({ who: n.w ? speakerHTML(n.w, m.pov, null, tag) : speakerHTML(null, null, null, tag), tabs: tabs, body: body, float: float }, 'gj-p-ask' + (n.stem ? ' gj-with-source' : '') + (n.k === 'judge' ? ' gj-p-judge' : ''));
    if (m.hinted) showHint();
    if (m.wrong && m.wrong.length) askRetry(n, m.wrong);
    focusAsk();
  }
  /** 焦点は問いの文に置く（Enter で読み進めた勢いのまま、選択肢を選んでしまわないように）。Tab で選択肢へ、数字キーで直接選べる。 */
  function focusAsk() { var q = el.body.querySelector('.gj-ask-q'); if (q && q.focus) try { q.focus({ preventScroll: true }); } catch (e) {} }
  function showHint() {
    var h = el.body.querySelector('.gj-hint'); if (!h) return;
    h.hidden = false; h.scrollTop = 0; el.body.scrollTop = 0;
    el.panel.classList.add('gj-hinted');
    if (!reduced()) { h.classList.remove('gj-in'); void h.offsetWidth; h.classList.add('gj-in'); }
    var b = el.wtabs.querySelector('[data-gj="hint"]');
    if (b) { b.setAttribute('aria-pressed', 'true'); b.classList.add('on'); b.title = 'ヒントを見ている'; }
    floatRoom();
  }
  /** 授業モードの一度目：答えは見せず、選んだ札を閉じてヒントを出す。 */
  function askRetry(n, wrong) {
    wrong.forEach(function (i) { var b = el.float.querySelector('.gj-opt[data-i="' + i + '"]'); if (b) { b.disabled = true; b.classList.add('ng', 'tried'); } });
    // 読み直しの知らせは、選び直す札のすぐ上に出す（小さな窓は、問い・原文・ヒントのために空けておく）
    var bar = el.float.querySelector('.gj-choose-t');
    if (bar) { bar.innerHTML = '<i class="gj-fb-i" aria-hidden="true">↺</i>もう一度、本文に戻ろう'; bar.className = 'gj-choose-t gj-fb retry'; bar.setAttribute('role', 'status'); bar.parentNode.classList.add('retry'); }
    sfx('retry');
    showHint();
    focusAsk();
  }
  /** 解説を読みやすく：長い文は二文ずつの段落に分ける。 */
  function expHTML(x) {
    var s = String(x || '');
    if (G.plain(s).length < 110) return '<p class="gj-exp">' + rich(s) + '</p>';
    // 「。」のあとで切る（閉じ括弧が続くときはその後ろで）。古い Safari のため後読みの正規表現は使わない
    var parts = [], cur = '';
    for (var i = 0; i < s.length; i++) { cur += s.charAt(i); if (s.charAt(i) === '。' && !/[」』）]/.test(s.charAt(i + 1))) { parts.push(cur); cur = ''; } }
    if (cur) parts.push(cur);
    var out = [], buf = '';
    parts.forEach(function (p, i) { buf += p; if (i % 2 === 1) { out.push(buf); buf = ''; } });
    if (buf) out.push(buf);
    return '<div class="gj-exp">' + out.map(function (p) { return '<p>' + rich(p) + '</p>'; }).join('') + '</div>';
  }
  function feedbackHTML(n, m) {
    var head = m.ok ? (m.retried ? '読み直して、たどり着いた' : n.k === 'kokoro' ? '本文に根拠のある読み' : '読み解いた') : '本文の読みを確かめよう';
    var icon = m.ok ? (m.retried ? '○' : '◎') : '△';
    var label = function (o) { return o ? (o.c && !o.x ? charOf(o.c).name : G.plain(o.x || '')) : ''; };
    var right = n.o.filter(function (o) { return o.ok; }).map(label);
    return '<div class="gj-fb ' + (m.ok ? 'ok' : 'ng') + (m.retried ? ' retried' : '') + '" role="status"><div class="gj-fb-h"><i class="gj-fb-i" aria-hidden="true">' + icon + '</i><b>' + head + '</b>' +
      (m.choice != null ? '<span class="gj-fb-pick">あなたの答え：<em>' + esc(label(n.o[m.choice])) + '</em></span>' : '') + '</div>' +
      ((!m.ok || right.length > 1) && right.length ? '<p class="gj-fb-right">本文の読み：<b>' + right.map(esc).join('／') + '</b></p>' : '') +
      (n.arrows && n.arrows.length && G.Study ? '<div class="gj-arrows"><span class="gj-arrows-k">敬意の方向</span>' + n.arrows.map(G.Study.arrowHTML).join('') + '</div>' : '') +
      (n.exp ? expHTML(n.exp) : '') +
      (n.bunpo && G.bunpo && G.bunpo[n.bunpo] ? '<button type="button" class="gj-chip link" data-st="zukan" data-id="' + esc(n.bunpo) + '"><i class="gj-zk-i" aria-hidden="true">図</i>図鑑で確かめる：' + rich(G.bunpo[n.bunpo].title) + '</button>' : '') + '</div>';
  }
  /** 答えたあと：選択肢は消し、窓に「あなたの答え」と正解・解説を出す。keigo は「誰から誰へ・どの種類」の帯も。 */
  function askFeedback(n, m) {
    // 選択肢は答えたら消す（問う原文の帯は、解説を読むあいだも残す）
    var fo = el.float.querySelector('.gj-float-opts');
    if (fo) fo.parentNode.removeChild(fo);
    el.float.hidden = !el.float.querySelector('.gj-stem-float');
    el.panel.classList.toggle('gj-has-float', !el.float.hidden);
    el.panel.classList.remove('gj-noact', 'gj-with-source', 'gj-hinted', 'gj-tight');
    var slot = el.body.querySelector('.gj-fb-slot');
    if (slot) slot.innerHTML = feedbackHTML(n, m);
    var hint = el.body.querySelector('.gj-hint'); if (hint) hint.hidden = true;
    var kh = el.body.querySelector('.gj-askfoot'); if (kh) kh.parentNode.removeChild(kh);
    el.panel.classList.add('gj-p-fb');
    tabs('');
    el.wact.innerHTML = nav('next', '次へ'); el.wact.hidden = false;
    el.body.scrollTop = 0;
    el.body._pageTo = null;
    sfx(m.ok ? 'ok' : 'ng');
    floatRoom(); focusNext();
  }
  function reviewHTML(m) {
    if (!m.n) {
      var result = m.total ? m.total + '問中' + m.correct + '問正解。' +
        (m.correct < m.total ? (m.scoped ? 'この回の学習記録から、もう一度練習できます。' : '読み違えた問いは次の復習に残ります。') : '今回の問いをすべて読み解きました。') : '復習する問いはありません。';
      return '<p role="status">' + result + '</p><button type="button" class="gj-btn" data-gj="closemodal">復習を閉じる</button>';
    }
    var n = m.n, answered = m.choice !== null;
    var k = '<p class="gj-title-note">' + (m.at + 1) + '／' + m.total + '問　' + esc(m.act) + '</p>' +
      '<div class="gj-ask">' + questionHTML(n, m.pov) + (n.o.filter(function (o) { return o.ok; }).length > 1 ? '<p class="gj-title-note">正解は複数あります。根拠のある読みを一つ選んでください。</p>' : '') + '<div class="gj-opts' + (answered ? ' answered' : '') + (n.k === 'subject' ? ' subject' : '') + '">' +
      m.order.map(function (i, k) { return optHTML(n, n.o[i], i, k, m.choice); }).join('') + '</div>';
    if (answered) k += feedbackHTML(n, { ok: !!n.o[m.choice].ok }) +
      nav('review-next', m.at + 1 < m.total ? '次の問いへ' : '結果を見る', '<span></span>');
    else if (m.hinted) k += '<div class="gj-hint"><b>ヒント</b><p>' + rich(n.hint) + '</p></div>';
    else if (n.hint) k += '<div class="gj-nav"><button type="button" class="gj-btn" data-gj="review-hint">ヒントを見る</button></div>';
    return k + '</div>';
  }
  function focusReview() {
    var b = el.modal.querySelector('.gj-modal-body button[data-gj="review-next"], .gj-modal-body button[data-gj="closemodal"], .gj-opt:not([disabled])');
    if (b) b.focus({ preventScroll: true });
    var reveal = el.modal.querySelector('.gj-fb, .gj-hint');
    if (reveal && reveal.scrollIntoView) reveal.scrollIntoView({ block: 'nearest' });
  }

  /** DOM の遊び（並べ・結び）を入れる場所。 */
  function gameHost() { el.cutin.classList.remove('on', 'out'); return setBody('<div class="gj-game-host"></div>', 'gj-p-game').firstChild; }
  function panel(on) { el.panel.hidden = !on; if (!on) stopTyping(); floatRoom(); }
  function textHidden(on) {
    el.root.classList.toggle('gj-text-hidden', !!on);
    el.reveal.hidden = !on;
    floatRoom();
  }

  /* ---------- 帯・札・暗転・お知らせ ---------- */
  // 画面の上に出る札（場面の名・初登場・メーター）は、重ねずに順番に出す。topFree＝上が空く時刻
  var topFree = 0, waiting = { cutin: [], caption: null };
  function inTurn(hold, fn) {
    var now = Date.now(), at = Math.max(now, topFree);
    topFree = at + hold;
    if (at <= now) { fn(); return null; }
    return setTimeout(fn, at - now);
  }
  /** 初登場の札。info を省くと消す。まだ出ていなかった札の人物 id を返す（次の機会に出せるように）。 */
  function cutin(id, info) {
    if (!info) {
      var lost = waiting.cutin.map(function (c) { clearTimeout(c.t); return c.id; });
      waiting.cutin = [];
      if (lost.length || el.cutin.classList.contains('on')) topFree = 0;
      clearTimeout(timers.cutin); clearTimeout(timers.cutout);
      el.cutin.classList.remove('on', 'out');
      return lost;
    }
    var hold = reduced() ? 3400 : 4200;
    var mine = { id: id, t: null };
    waiting.cutin.push(mine);
    mine.t = inTurn(hold + 500, function () {
      waiting.cutin.splice(waiting.cutin.indexOf(mine), 1);
      clearTimeout(timers.cutin); clearTimeout(timers.cutout); clearTimeout(timers.caption);
      el.caption.classList.remove('on');
      el.cutin.style.setProperty('--c', colorOf(id));
      el.cutin.innerHTML = (G.Study ? G.Study.sealHTML(id) : '') + '<div class="gj-cutin-b"><span class="gj-cutin-k">初登場</span><b>' + esc(info[0] || '') + '</b><small>' + esc(info[1] || '') + '</small>' + (info[2] ? '<small class="alt">' + esc(info[2]) + '</small>' : '') + '<p>' + esc(info[3] || '') + '</p></div>';
      el.cutin.classList.remove('out'); void el.cutin.offsetWidth;
      el.cutin.classList.add('on');
      timers.cutin = setTimeout(function () { el.cutin.classList.add('out'); timers.cutout = setTimeout(function () { el.cutin.classList.remove('on', 'out'); }, 500); }, hold);
    });
    return [];
  }
  function caption(text) {
    clearTimeout(timers.caption); clearTimeout(waiting.caption);
    el.caption.classList.remove('on');
    if (!waiting.cutin.length && !el.cutin.classList.contains('on')) topFree = 0;   // 前の場面の名は待たない
    if (!text) return;
    waiting.caption = inTurn(2600, function () {
      el.caption.innerHTML = '<i aria-hidden="true"></i><span>' + rich(text) + '</span>';
      void el.caption.offsetWidth;
      el.caption.classList.add('on');
      timers.caption = setTimeout(function () { el.caption.classList.remove('on'); }, 5200);
    });
  }
  function card(info) {
    if (!info) { el.card.hidden = true; return; }
    var t = String(info.title || ''), m = /^(序|終|第[一二三四五六七八九十〇]+段)[　\s]+(.+)$/.exec(G.plain(t));
    el.card.hidden = false;
    var dots = '';
    if (info.total > 1) for (var i = 1; i <= info.total; i++) dots += '<i class="' + (i < info.at ? 'done' : i === info.at ? 'now' : '') + '"></i>';
    el.card.setAttribute('aria-label', G.plain(t) + (info.sub ? '　' + G.plain(info.sub) : '') + (info.before ? '。これまで：' + G.plain(info.before) : '') + '。押すと始まります');
    el.card.innerHTML = '<span class="gj-card-in">' + kumo() +
      (info.ch ? '<span class="gj-card-ch">' + esc(info.ch) + '</span>' : '') +
      (m ? '<span class="gj-card-no">' + esc(m[1]) + '</span><b>' + rich(t.replace(/^(序|終|第[一二三四五六七八九十〇]+段)[　\s]+/, '')) + '</b>' : '<b>' + rich(t) + '</b>') +
      (info.sub ? '<small>' + rich(info.sub) + '</small>' : '') +
      (info.before ? '<span class="gj-card-before"><i>これまで</i>' + rich(info.before) + '</span>' : '') +
      ((info.scope || info.minutes) ? '<span class="gj-card-meta">' + (info.scope ? '<em>' + esc(info.scope === '教科書' ? '教科書採録例' : info.scope + 'の範囲') + '</em>' : '') + (info.minutes ? '<em>目安 ' + esc(info.minutes) + ' 分</em>' : '') + '</span>' : '') +
      (dots ? '<span class="gj-card-dots" aria-hidden="true">' + dots + '</span>' : '') +
      '<span class="gj-card-go"><span>読みはじめる</span><i class="gj-next-a" aria-hidden="true"></i></span><span class="gj-card-key" aria-hidden="true">タップ／Enter</span></span>';
    el.panel.hidden = true;
    sfx('page');
    try { el.card.focus({ preventScroll: true }); } catch (e) {}
  }
  function fade(kind, fn) {
    if (!kind || reduced()) return fn();
    el.fade.className = 'gj-fade on k-' + kind;
    setTimeout(function () { try { fn(); } finally { setTimeout(function () { el.fade.className = 'gj-fade'; }, 80); } }, 420);
  }
  var toastUntil = 0;
  function expireToast() {
    if (!toastUntil || Date.now() < toastUntil) return;
    toastUntil = 0;
    el.toast.classList.remove('on');
    el.toast.textContent = '';
  }
  function toast(text, ms) {
    clearTimeout(timers.toast);
    el.toast.textContent = text; el.toast.classList.add('on');
    toastUntil = Date.now() + (ms || 2600);
    timers.toast = setTimeout(function () {
      toastUntil = 1;
      expireToast();
    }, ms || 2600);
  }

  /* ---------- モーダル（原文帳・図鑑・設定など）。push で重ね、閉じると一つ戻る ---------- */
  function drawModal() {
    var m = modalStack[modalStack.length - 1];
    var was = !el.modal.hidden;
    if (m && !was) lastFocus = document.activeElement;
    if (!!m !== was) {
      el.stage.inert = !!m;
      Array.prototype.forEach.call(el.root.children, function (node) {
        if (node !== el.modal && node !== el.toast) node.inert = !!m;
      });
    }
    el.modal.hidden = !m;
    el.root.classList.toggle('gj-modal-open', !!m);
    el.root.classList.toggle('gj-book-open', !!m && m.id === 'book');   // 原文帳を開いたまま印刷すると、その原文が出る
    if (!m) { syncHistory(); if (was && lastFocus && lastFocus.isConnected) try { lastFocus.focus({ preventScroll: true }); } catch (e) {} return; }
    el.modal.querySelector('h3').textContent = m.title || '';
    el.modal.querySelector('.gj-modal-box').className = 'gj-modal-box' + (m.wide ? ' wide' : '') + ' m-' + (m.id || 'x');
    var body = el.modal.querySelector('.gj-modal-body');
    body.innerHTML = m.html;
    el.modal.querySelector('[data-gj="modalback"]').hidden = modalStack.length < 2;
    body.scrollTop = m.scroll === 'end' ? body.scrollHeight : 0;
    vtMarks();
    var x = el.modal.querySelector('[data-gj="closemodal"]');
    try { x.focus({ preventScroll: true }); } catch (e) {}
    syncHistory();
  }
  function modal(m) {
    if (!m.push || (modalStack.length && modalStack[modalStack.length - 1].id === m.id)) modalStack = m.push ? modalStack.slice(0, -1) : [];
    modalStack.push(m);
    drawModal();
  }
  function modalBody(html, keepScroll) {
    var m = modalStack[modalStack.length - 1]; if (!m) return;
    var body = el.modal.querySelector('.gj-modal-body'), y = body.scrollTop;
    m.html = html; body.innerHTML = html;
    if (keepScroll) body.scrollTop = y;
    vtMarks();
  }
  function modalId() { var m = modalStack[modalStack.length - 1]; return m ? m.id : null; }
  function modalBack() { modalStack.pop(); drawModal(); }
  function closeModal() { modalStack = []; drawModal(); }
  /* 端末の「戻る」：窓が開いていれば窓を一つ閉じ、読んでいる途中なら目次へ戻る（ゲームを離れない）。表紙・目次では、ふつうに前のページへ戻る。
     読んでいる間に一つ、窓を開いている間にもう一つ履歴を積み、ボタンで閉じたら取り除く。いま何段目かは履歴の側（history.state.gj）に持たせるので、読み込み直してもずれない */
  var inBook = false, going = null, trim = null, href = '';
  function depth() { try { return +((root.history.state || {}).gj) || 0; } catch (e) { return 0; } }
  function wantDepth() { return (inBook ? 1 : 0) + (modalStack.length ? 1 : 0); }
  function reading(on) { inBook = !!on; syncHistory(); }
  function syncHistory() {
    if (going) return;   // 自分で戻している途中。着いてから（onPop）合わせる
    try {
      for (var d = depth(); d < wantDepth(); d++) root.history.pushState({ gj: d + 1 }, '');
      // 取り除くのは一度にまとめて（窓を閉じて目次へ、のように続けて減るとき、back() を二度呼ぶと一度しか効かないブラウザーがある）
      if (d > wantDepth() && !trim) trim = setTimeout(function () {
        trim = null;
        var n = wantDepth() - depth();
        if (n >= 0) return syncHistory();
        going = setTimeout(arrived, 1000);
        try { root.history.go(n); } catch (e) { arrived(); }
      }, 0);
    } catch (e) {}
  }
  function arrived() { clearTimeout(going); going = null; syncHistory(); }
  function onPop() {
    if (root.location.href !== href) { href = root.location.href; if (going) arrived(); return; }   // 段リンクの書き替えは hashchange で
    if (going) return arrived();
    if (depth() >= wantDepth()) return syncHistory();
    if (modalStack.length) { modalStack.pop(); drawModal(); }
    else handler('back');
  }

  function menuHTML(m) {
    m = m || {};
    var B = function (a, t, s) { return '<button type="button" class="gj-mbtn" data-gj="' + a + '"><b>' + t + '</b><small>' + s + '</small></button>'; };
    return '<div class="gj-menu">' +
      B('toc', '目次', '段をえらぶ') + B('book', '原文帳', '綴じた原文を重ね読み') + B('log', '履歴', 'これまでの文と答え') + B('chars', '人物', '登場人物と襲の色') +
      B('zukan', '図鑑', '敬語・助動詞・しきたり') + B('settings', '設定', '文字・舞台・モード') +
      '<button type="button" class="gj-mbtn" data-gj="bgm" aria-pressed="' + !!m.bgm + '"><b>音楽　' + (m.bgm ? '入' : '切') + '</b><small>押すと' + (m.bgm ? '切ります' : '入れます') + '</small></button>' +
      '<button type="button" class="gj-mbtn" data-gj="sound" aria-pressed="' + !!m.sound + '"><b>効果音　' + (m.sound ? '入' : '切') + '</b><small>押すと' + (m.sound ? '切ります' : '入れます') + '</small></button>' + B('howto', '遊び方', '操作とキー') +
      '<button type="button" class="gj-mbtn wide" data-gj="quit"><b>表紙へ戻る</b><small>' + (m.canSave === false ? 'この端末では続きを保存できません' : '続きは自動で保存されます') + '</small></button></div>' +
      (m.rate ? '<p class="gj-title-note gj-menu-rate">' + esc(m.rate) + '</p>' : '');
  }
  function sw(key, on, label, note) {
    return '<button type="button" class="gj-switch" role="switch" aria-checked="' + !!on + '" data-gj="set" data-k="' + key + '"><span><b>' + label + '</b><small>' + note + '</small></span><i></i></button>';
  }
  function settingsHTML(s, info) {
    return '<div class="gj-settings"><h4 class="gj-sh">学習モード</h4>' + modeSwitch(s.classroom !== false) +
      '<h4 class="gj-sh">舞台</h4><div class="gj-mode" role="group" aria-label="舞台"><button type="button" class="gj-seg" data-gj="view" data-v="3d" aria-pressed="' + (s.view !== '2d') + '"' + (info.can3d ? '' : ' disabled') + '><b><i class="gj-seg-d" aria-hidden="true"></i>3D の舞台</b><small>' + (info.can3d ? '人物と殿舎を立体で' : 'この端末では使えません') + '</small></button>' +
      '<button type="button" class="gj-seg" data-gj="view" data-v="2d" aria-pressed="' + (s.view === '2d') + '"><b><i class="gj-seg-d" aria-hidden="true"></i>絵巻（軽量）</b><small>古い端末・電池の節約に</small></button></div>' +
      '<h4 class="gj-sh">画質<small>3D の舞台の描き込み</small></h4>' + qualityHTML(s.quality || 'auto', info) +
      '<h4 class="gj-sh">文字</h4>' +
      sw('big', s.big, '文字を大きく', '教室のスクリーンに映すとき') + sw('instant', s.instant, '文字をすぐに表示', '一文字ずつ出さない') +
      sw('ruby', s.ruby !== false, 'ルビを表示', '読みがなを出す') +
      '<h4 class="gj-sh">音</h4>' +
      sw('bgm', s.bgm, '音楽', '表紙で流れる曲。読んでいる間は小さく流れます') + sw('sound', s.sound, '効果音', '琴・鐘・風・雨・答えたときの音など') +
      '<p class="gj-title-note">キー操作：Enter／スペース＝次へ　1〜4＝選択肢　H＝文字を隠す　L＝履歴　Esc＝閉じる</p>' +
      '<button type="button" class="gj-btn danger" data-gj="erase">記録を消す</button><p class="gj-title-note">今の舞台：' + esc(info.now) + '</p></div>';
  }
  var QL = [['auto', '自動', '端末に合わせる'], ['high', '高', '影・材質まで'], ['std', '標準', '影なし・軽め'], ['lite', '軽量', '簡素な人形']];
  function qualityHTML(q, info) {
    return '<div class="gj-mode gj-mode4" role="group" aria-label="画質">' + QL.map(function (o) {
      return '<button type="button" class="gj-seg" data-gj="quality" data-v="' + o[0] + '" aria-pressed="' + (q === o[0]) + '"' + (info && info.can3d === false ? ' disabled' : '') + '><b><i class="gj-seg-d" aria-hidden="true"></i>' + o[1] + '</b><small>' + o[2] + '</small></button>';
    }).join('') + '</div>' + (q === 'auto' && G.quality ? '<p class="gj-title-note">いまは「' + ({ high: '高', low: '標準', lite: '軽量' })[G.quality.level] + '」で描いています。</p>' : '');
  }
  function howtoHTML() {
    var R = function (k, x) { return '<div><dt>' + k + '</dt><dd>' + x + '</dd></div>'; };
    return '<dl class="gj-howto">' +
      R('進める', '文字の窓をタップ、または「次へ」。Enter・スペースキーでも進みます。文字が出ている途中で押すと、まず全文が出ます。') +
      R('原文と創作', '<span class="gj-tag gen">原文</span> の札がついた紫の文は、『源氏物語』の校訂本文からの引用です。表記は一部整えています。教科書によって本文や採録範囲が異なります。墨色の地の文・台詞は、場面をつかむための創作です。') +
      R('問い', '「読解」「主語」「敬意の方向」「心情」「決断」「和歌」の 6 種類（問いの左上の札に出ます）。授業モードでは、一度目に読み違えると答えは出さず、ヒントを見て選び直せます。読解率は一度目の答えで数えます。') +
      R('異聞への分かれ道', '桐壺では入内や再出仕を断り続けると異聞に進みます。若紫では出立や垣間見で気配が増えます。第三段で少女がこちらを向いた場面の決断後、気配が5以上なら「下ろされた簾」に進みます。第五段や終からは分岐しません。') +
      R('敬意の方向', '<span class="gj-legend inline"><span class="k-sonkei"><i></i>尊敬</span><span class="k-kenjo"><i></i>謙譲</span><span class="k-teinei"><i></i>丁寧</span></span> 答えたあと、舞台の人物の間に矢印が出ます。') +
      R('上の目盛り', '桐壺なら「御おぼえ」、若紫なら「気配」など。決断や読みで動き、その人の立場や心のようすを表します。') +
      R('ことばの遊び', '「並べる」は ▲▼ か、札を二枚押して入れ替えます。「結ぶ」は左右の札を一つずつ押して組にします。') +
      R('歩く・垣間見る', '「進む」を押し続けて歩きます（↑キー）。「自動で歩く」なら手を離して読めます。垣間見では、人を輪の中に入れてしばらく待ちます。「手がかり」を押すと場所を教えます。') +
      R('段の終わり', '段を読み終えるとまとめが出ます。「記録をコピー」で、答えと一言をノートや提出用の文書に貼れます。') +
      R('しおり', '読んだ所は自動で保存されます。表紙の「続きから」で、同じ所から始められます。') +
      R('学習モード', '授業モードは、どの段からでも読めて、まちがえても選び直せます。異聞（原文にない別の道）に入っても、本筋へ戻れます。挑戦モードは答えが一度きりで、異聞の結末でその回が終わることがあります。') +
      R('帳面', '上の「原文帳」に読んだ原文が綴じられます。現代語訳・語注・品詞分解・敬語の層を重ねて読めます。「履歴」で、これまでの文と自分の答えを読み返せます。') +
      R('舞台を見る', '「文字を隠す」（H キー）で、文字の窓を隠して舞台だけを眺められます。') +
      R('キー', 'Enter／スペース＝次へ　1〜4＝選択肢　H＝文字を隠す　L＝履歴　Esc＝閉じる') + '</dl>';
  }
  /** 履歴：これまでの文と、自分の答え。log の一行は [話し手, 文, 原文か, 種類?, 正誤?]。 */
  function logHTML(log, pov) {
    if (!log || !log.length) return '<p class="gj-empty">まだ何もありません。物語を読み進めると、ここに文と答えが残ります。</p>';
    return (log.some(function (l) { return l[3] === 'a'; }) ? '<p class="gj-title-note">' + legendText() + '</p>' : '') + '<div class="gj-log">' + log.map(function (l) {
      var kind = l[3];
      if (kind === 'act') return '<h4 class="gj-log-act">' + rich(l[1]) + '</h4>';
      if (kind === 'q') return '<div class="gj-log-q"><span class="gj-tag k-' + esc(l[4] || 'read') + '">' + esc(ASK[l[4]] || '問い') + '</span>' + rich(l[1]) + '</div>';
      if (kind === 'a') {
        var c = l[4] === 1 ? 'ok' : l[4] === 2 ? 're' : l[4] === 0 ? 'ng' : 'judge';
        return '<div class="gj-log-a ' + c + '"><i aria-hidden="true">' + MARK[c][0] + '</i><span>' + (c === 'judge' ? 'あなたの決断' : 'あなたの答え') + '</span><b>' + rich(l[1]) + '</b><small>' + (c === 'judge' ? '' : MARK[c][1]) + '</small></div>';
      }
      var w = l[0];
      return '<div class="gj-log-l' + (l[2] ? ' gen' : '') + (w ? '' : ' narr') + '">' + (w ? '<span class="gj-log-w" style="--c:' + esc(colorOf(w)) + '">' + esc(charOf(w).name) + (pov && w === pov ? '<small>あなた</small>' : '') + '</span>' : '') +
        (l[2] ? '<span class="gj-tag gen">原文</span>' : '') + '<p>' + rich(l[1]) + '</p></div>';
    }).join('') + '</div>';
  }

  /* ---------- 効果音（WebAudio の簡素な合成。未対応の名前は何もしない） ---------- */
  var Sound = { on: false, ctx: null, out: null, verb: null };
  function ac() {
    if (Sound.ctx) return Sound.ctx;
    var C = root.AudioContext || root.webkitAudioContext;
    if (!C) return null;
    try {
      var a = Sound.ctx = new C();
      // 全体の音量と、弱い残響（部屋の響き）
      var master = a.createGain(), comp = a.createDynamicsCompressor();
      master.gain.value = .7; master.connect(comp); comp.connect(a.destination);
      var verb = a.createConvolver(), len = Math.floor(a.sampleRate * 1.8), imp = a.createBuffer(2, len, a.sampleRate);
      for (var ch = 0; ch < 2; ch++) { var d = imp.getChannelData(ch); for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
      verb.buffer = imp;
      var wet = a.createGain(); wet.gain.value = .22; verb.connect(wet); wet.connect(master);
      Sound.out = master; Sound.verb = verb;
    } catch (e) { return null; }
    return Sound.ctx;
  }
  function dest(a, g) { g.connect(Sound.out || a.destination); if (Sound.verb) g.connect(Sound.verb); }
  function tone(a, type, f, t, peak, dec, f2) {
    var o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dec);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + .012); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    o.connect(g); dest(a, g); o.start(t); o.stop(t + dec + .05);
  }
  /** 撥弦（琴）：倍音を重ね、高い倍音ほど早く消す。 */
  function pluck(a, f, t, peak, dec) {
    [[1, 1], [2, .42], [3, .18], [4.02, .08]].forEach(function (h, i) { tone(a, i ? 'sine' : 'triangle', f * h[0], t, peak * h[1], dec / (1 + i * .9)); });
    tone(a, 'sine', f * 1.003, t, peak * .3, dec * .9);
  }
  function noise(a, t, peak, dec, ftype, freq) {
    var n = Math.floor(a.sampleRate * dec), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    var s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    s.buffer = buf; f.type = ftype; f.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + dec * .3); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    s.connect(f); f.connect(g); dest(a, g); s.start(t);
  }
  var SFX = {
    koto: function (a, t) { [293.7, 392, 440, 587.3, 440].forEach(function (f, i) { pluck(a, f, t + i * .2 + (i === 4 ? .25 : 0), .16, 1.6); }); },
    fue: function (a, t) { tone(a, 'sine', 880, t, .1, 1.5, 990); tone(a, 'sine', 1320, t + .5, .04, 1); noise(a, t, .02, 1.4, 'bandpass', 1800); },
    kane: function (a, t) { tone(a, 'sine', 196, t, .26, 3.2); tone(a, 'sine', 392.5, t, .1, 2.4); tone(a, 'sine', 588, t, .05, 1.6); tone(a, 'sine', 197.4, t, .12, 3); },
    suzume: function (a, t) { for (var i = 0; i < 5; i++) tone(a, 'sine', 3200 + (i % 2) * 500, t + i * .13, .06, .08, 4200); },
    kaze: function (a, t) { noise(a, t, .1, 2.4, 'bandpass', 500); noise(a, t + .6, .06, 2, 'bandpass', 760); },
    ame: function (a, t) { noise(a, t, .08, 2.6, 'highpass', 2400); },
    mushi: function (a, t) { for (var i = 0; i < 8; i++) tone(a, 'sine', 4300, t + i * .09, .035, .06); },
    ashioto: function (a, t) { for (var i = 0; i < 4; i++) noise(a, t + i * .28, .2, .09, 'lowpass', 300); },
    to: function (a, t) { noise(a, t, .26, .16, 'lowpass', 420); tone(a, 'sine', 90, t, .26, .25, 50); },
    // 衣ずれ：絹の裾が床を引く。さらさらと二度、三度
    kinu: function (a, t) { [[0, .06, .7, 3600], [.55, .045, .8, 4200], [1.2, .03, .9, 3200]].forEach(function (k) { noise(a, t + k[0], k[1], k[2], 'bandpass', k[3]); }); },
    // 簾：竹がこすれ合いながら下りて、裾が床に触れる
    sudare: function (a, t) { for (var i = 0; i < 13; i++) noise(a, t + i * .085, .05 + (i % 3) * .014, .07, 'bandpass', 2100 + (i * 37 % 5) * 260); noise(a, t + 1.15, .12, .14, 'lowpass', 700); },
    // 扇：骨を畳んで、ぱちりと鳴らす
    ougi: function (a, t) { for (var i = 0; i < 6; i++) noise(a, t + i * .028, .05, .03, 'highpass', 2600); noise(a, t + .2, .3, .05, 'bandpass', 1500); tone(a, 'triangle', 620, t + .2, .08, .07, 380); },
    namida: function (a, t) { tone(a, 'sine', 660, t, .08, 1.3, 440); },
    // 画面の手応え（控えめに）
    page: function (a, t) { noise(a, t, .05, .22, 'bandpass', 2600); pluck(a, 587.3, t + .06, .06, 1.2); },
    ok: function (a, t) { pluck(a, 587.3, t, .09, 1.1); pluck(a, 880, t + .12, .08, 1.4); },
    ng: function (a, t) { pluck(a, 293.7, t, .08, 1.2); },
    retry: function (a, t) { pluck(a, 440, t, .06, .9); pluck(a, 392, t + .14, .05, 1); },
    on: function (a, t) { pluck(a, 440, t, .08, 1.2); pluck(a, 587.3, t + .1, .07, 1.4); }
  };
  function sfx(name) {
    if (!Sound.on || !SFX[name]) return;
    var a = ac(); if (!a) return;
    try { if (a.state !== 'running' && a.resume) a.resume(); SFX[name](a, a.currentTime + .02); } catch (e) {}
  }

  G.UI = {
    init: init, el: function () { return el; }, applySettings: applySettings, top: top, meters: meters, bumpMeter: bumpMeter, meterNote: meterNote,
    title: title, chapter: chapter, ending: ending, hideScreen: hideScreen, summaryText: summaryText, copyText: copyText,
    reviewHTML: reviewHTML, focusReview: focusReview,
    say: say, finishTyping: finishTyping, page: page, gen: gen, ask: ask, askRetry: askRetry, askFeedback: askFeedback, showHint: showHint,
    gameHost: gameHost, panel: panel, vtMarks: vtMarks, more: checkMore, textHidden: textHidden, tabs: tabs,
    covered: covered, floatRoom: floatRoom, cutin: cutin, caption: caption, card: card, actEnd: actEnd, actText: actText, restartHTML: restartHTML, rereadHTML: rereadHTML, reading: reading, fade: fade, toast: toast,
    modal: modal, modalBody: modalBody, modalId: modalId, modalBack: modalBack, closeModal: closeModal,
    audio: ac, audioOut: function () { ac(); return Sound.out; },
    menuHTML: menuHTML, settingsHTML: settingsHTML, logHTML: logHTML, howtoHTML: howtoHTML, sfx: sfx, askNames: ASK, wakaSplit: wakaSplit
  };
})(typeof window !== 'undefined' ? window : globalThis);
