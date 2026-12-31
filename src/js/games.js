/* 小さな遊び（DOM）：narabe＝並べ替え、musubi＝組を作る。どちらもタップだけで操作できる。
 * GENJI.Games.run(kind, cfg, host, opts) → Promise<{ ok, tries }>
 *   opts.classroom … 授業モード。一度目のまちがいは選び直し、二度目に正解と解説を見せる（失敗はない）。
 *   opts.seed      … 並べる順のたね（再開しても同じ並びにする）。 */
(function (root) {
  'use strict';
  var G = root.GENJI = root.GENJI || {};
  function rich(s) { return G.rich ? G.rich(s) : String(s == null ? '' : s); }

  /** たね付きの並べ替え（Fisher–Yates）。 */
  function shuffle(arr, seedStr) {
    var a = arr.slice(), seed = 2166136261;
    String(seedStr == null ? Math.random() : seedStr).split('').forEach(function (c) { seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0; });
    function next() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(next() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function same(a, b) { return a.length === b.length && a.every(function (x, i) { return x === b[i]; }); }
  function resultHTML(final, exp, correction) {
    var heading = final.ok ? (final.tries === 1 ? '◎ 一度で正解' : '◎ 選び直して正解') : '△ ' + correction;
    return '<div class="gj-fb ' + (final.ok ? 'ok' : 'ng') + '" role="status"><div class="gj-fb-h" tabindex="-1">' + heading + '</div>' +
      (exp ? '<p class="gj-exp">' + rich(exp) + '</p>' : '') + '</div>' +
      '<div class="gj-nav"><span></span><button type="button" class="gj-btn gold gj-next" data-g="done" data-label="次へ"><span class="gj-next-l">次へ</span><i class="gj-next-a" aria-hidden="true"></i></button></div>';
  }

  /** 描いたあと：窓に収まらない分があれば「続き」のしるしを出す。答えのあとは、頭から読めるようにする。 */
  function drawn(host, final) {
    if (!G.UI || !G.UI.more) return;
    var pn = host.closest && host.closest('.gj-panel');
    if (pn) pn.classList.toggle('gj-p-done', !!final);
    if (final && host.parentNode) host.parentNode.scrollTop = 0;
    G.UI.more();
  }
  /** 解説がまだ下に残っているときの「次へ」は、先に窓の中を送る。 */
  function paged() { return !!(G.UI && G.UI.page && G.UI.page()); }
  function focusResult(host) {
    var heading = host.querySelector('.gj-fb-h');
    if (heading) try { heading.focus({ preventScroll: true }); } catch (e) {}
  }
  function gameButton(host) {
    var lastConfirm = -Infinity;
    return function (e) {
      var button = e.target.closest ? e.target.closest('[data-g]') : null;
      if (!button || !host.contains(button) || button.disabled) return null;
      var action = button.getAttribute('data-g');
      if (action === 'check' || action === 'done') {
        if (e.detail > 1 || (e.detail === 1 && e.timeStamp - lastConfirm < 350)) return null;
        if (e.detail === 1) lastConfirm = e.timeStamp;
      }
      return button;
    };
  }

  /* ---------- 並べ替え ---------- */
  function reducedMotion() { try { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
  function narabe(cfg, host, opts, resolve) {
    var items = {}, tries = 0, sel = null, locked = false, moved = null, say = '', previous = null, firstOk = false;
    (cfg.items || []).forEach(function (it) { items[it.id] = it; });
    var right = (cfg.order || []).slice();
    var order = shuffle(right, 'n' + opts.seed);
    if (right.length > 1 && same(order, right)) order.push(order.shift());   // たまたま正解の並びなら一つずらす
    function label(id) { return G.plain((items[id] || { x: id }).x); }
    function draw(msg, final, focus) {
      // 動かす前の位置（札が滑って入れ替わるように見せる）
      var before = {};
      Array.prototype.forEach.call(host.querySelectorAll('.gj-nb-item'), function (li) { before[li.getAttribute('data-id')] = li.getBoundingClientRect().top; });
      var bad = {};
      if (msg === 'retry') order.forEach(function (id, i) { if (id !== right[i]) bad[id] = 1; });
      host.innerHTML = '<div class="gj-game gj-narabe' + (final ? ' done' : '') + (sel ? ' picking' : '') + '"><div class="gj-ask-h"><span class="gj-tag game">並べる</span><span class="gj-ask-q">' + rich(cfg.q) + '</span></div>' +
        (cfg.top || cfg.bottom ? '<p class="gj-nb-lead" aria-hidden="true">▲ 上ほど' + rich(cfg.top || '') + (cfg.bottom ? '　▼ 下ほど' + rich(cfg.bottom) : '') + '</p>' : '') +
        (cfg.top ? '<div class="gj-nb-end top">▲ ' + rich(cfg.top) + '</div>' : '') +
        (final && !final.ok ? '<p class="gj-game-answer">正しい順番（位置が変わった札には元の番号を表示）</p>' : '') +
        '<ol class="gj-nb-list">' + order.map(function (id, i) {
          var it = items[id] || { x: id };
          var prior = final && !final.ok ? previous.indexOf(id) : i;
          var correction = prior !== i ? '<small>回答では ' + (prior + 1) + ' 番目</small>' : '';
          return '<li class="gj-nb-item' + (sel === id ? ' sel' : '') + (bad[id] ? ' ng' : '') + (final ? ' fix' : '') + (moved === id ? ' moved' : '') + '" data-id="' + G.esc(id) + '">' +
            '<span class="gj-nb-no" aria-hidden="true">' + (i + 1) + '</span>' +
            '<button type="button" class="gj-nb-main" data-g="sel" data-id="' + G.esc(id) + '" aria-pressed="' + (sel === id) + '"' + (locked ? ' disabled' : '') + '><b>' + rich(it.x) + '</b>' + (it.sub ? '<small>' + rich(it.sub) + '</small>' : '') + correction + '</button>' +
            '<button type="button" class="gj-nb-mv" data-g="up" data-id="' + G.esc(id) + '" aria-label="「' + G.esc(label(id)) + '」を一つ上へ"' + (locked || i === 0 ? ' disabled' : '') + '>▲</button>' +
            '<button type="button" class="gj-nb-mv" data-g="down" data-id="' + G.esc(id) + '" aria-label="「' + G.esc(label(id)) + '」を一つ下へ"' + (locked || i === order.length - 1 ? ' disabled' : '') + '>▼</button></li>';
        }).join('') + '</ol>' +
        (cfg.bottom ? '<div class="gj-nb-end bottom">▼ ' + rich(cfg.bottom) + '</div>' : '') +
        '<p class="gj-sr" role="status">' + G.esc(say) + '</p>' +
        (final ? resultHTML(final, cfg.exp, '正しい順に並べ直しました') :
          (msg === 'retry' ? '<div class="gj-fb retry" role="status"><div class="gj-fb-h" tabindex="-1">もう一度、並べ直そう</div><p>赤い札の位置がちがいます。</p></div>' : '') +
          '<div class="gj-nav"><span class="gj-keyhint">' + (sel ? '入れ替える相手の札を押す（同じ札でやめる）' : '▲▼で一つずつ動かす／札を二枚押すと入れ替わる') + '</span><button type="button" class="gj-btn gold" data-g="check">確かめる</button></div>') + '</div>';
      say = '';
      if (!reducedMotion()) Array.prototype.forEach.call(host.querySelectorAll('.gj-nb-item'), function (li) {
        var id = li.getAttribute('data-id'), was = before[id];
        if (was == null) return;
        var d = was - li.getBoundingClientRect().top;
        if (Math.abs(d) < 1) return;
        li.style.transition = 'none'; li.style.transform = 'translateY(' + d + 'px)';
        li.getBoundingClientRect();
        li.style.transition = 'transform .26s cubic-bezier(.2,.7,.2,1)'; li.style.transform = '';
      });
      if (focus) {
        var f = host.querySelector('[data-g="' + focus[0] + '"][data-id="' + focus[1] + '"]:not([disabled])') || host.querySelector('.gj-nb-main[data-id="' + focus[1] + '"]');
        if (f) { try { f.focus({ preventScroll: true }); } catch (e) {} if (f.scrollIntoView) try { f.closest('.gj-nb-item').scrollIntoView({ block: 'nearest' }); } catch (e) {} }
      }
      moved = null;
      drawn(host, final);
    }
    function swap(i, j) { if (j < 0 || j >= order.length || i < 0) return false; var t = order[i]; order[i] = order[j]; order[j] = t; return true; }
    var buttonFor = gameButton(host);
    host.onclick = function (e) {
      var b = buttonFor(e); if (!b) return;
      var a = b.getAttribute('data-g'), id = b.getAttribute('data-id');
      if (a === 'done') { if (paged()) return; host.onclick = null; return resolve({ ok: firstOk, tries: tries }); }
      if (locked) return;
      if (a === 'up' || a === 'down') {
        var i = order.indexOf(id);
        if (swap(i, i + (a === 'up' ? -1 : 1))) { moved = id; say = '「' + label(id) + '」を ' + (order.indexOf(id) + 1) + ' 番目へ'; }
        sel = null; draw(null, null, [a, id]);
      } else if (a === 'sel') {
        if (sel && sel !== id) { swap(order.indexOf(sel), order.indexOf(id)); moved = id; say = '「' + label(sel) + '」と「' + label(id) + '」を入れ替えました'; sel = null; }
        else sel = sel === id ? null : id;
        draw(null, null, ['sel', id]);
      } else if (a === 'check') {
        previous = order.slice();
        tries++;
        var ok = same(order, right);
        if (!ok && opts.classroom && tries < 2) { draw('retry'); return focusResult(host); }
        firstOk = ok && tries === 1;
        locked = true; sel = null;
        order = right.slice();
        draw(null, { ok: ok, tries: tries });
        focusResult(host);
      }
    };
    draw();
  }

  /* ---------- 結ぶ ---------- */
  // 組ごとの色（番号と同じ色で左右の札を染める。線は引かないので交差しない）
  var PAIR = ['#6b3f8e', '#2f5d8c', '#5e8a2e', '#a3374f', '#b07d1a', '#2f7f7a', '#7a4b2a', '#5a5a8a'];
  function musubi(cfg, host, opts, resolve) {
    var left = cfg.left || [], rightItems = shuffle(cfg.right || [], 'm' + opts.seed), pairs = cfg.pairs || {};
    var link = {}, sel = null, tries = 0, locked = false, firstOk = false, flash = null;
    var num = {};
    left.forEach(function (l, i) { num[l.id] = i + 1; });
    function ownerOf(rid) { var k = Object.keys(link); for (var i = 0; i < k.length; i++) if (link[k[i]] === rid) return k[i]; return null; }
    function col(lid) { return PAIR[(num[lid] - 1) % PAIR.length]; }
    function badge(lid, wrong) {
      return lid ? '<i class="gj-ms-n" style="--p:' + col(lid) + '">' + num[lid] + '</i>' +
        (wrong ? '<span class="gj-ms-wrong" aria-label="組み合わせが違います">×</span>' : '') : '<i class="gj-ms-n empty" aria-hidden="true"></i>';
    }
    function status(n) {
      if (sel && sel.side === 'L') return '「' + G.plain(left.filter(function (l) { return l.id === sel.id; })[0].x) + '」と組む札を、右から選んでください。';
      if (sel) return 'この札と組む札を、左から選んでください。';
      return n === left.length ? 'すべて組みました。「確かめる」を押すか、札を選び直して組み替えます。' : '左右どちらかの札を押し、つぎに組む札を押します。';
    }
    function answerRows() {
      var rightById = {};
      rightItems.forEach(function (r) { rightById[r.id] = r; });
      return '<dl class="gj-ms-answer" aria-label="正しい組み合わせ">' + left.map(function (l) {
        var r = rightById[pairs[l.id]];
        return '<div class="gj-ms-answer-row" style="--p:' + col(l.id) + '">' +
          '<dt class="gj-ms-item L linked">' + badge(l.id) + '<span>' + rich(l.x) + '</span></dt>' +
          '<dd class="gj-ms-item R linked"><span>' + rich(r && r.x) + '</span>' + badge(l.id) + '</dd></div>';
      }).join('') + '</dl>';
    }
    function draw(msg, final) {
      var active = host.ownerDocument.activeElement;
      var action = host.contains(active) ? active.getAttribute('data-g') : null, id = action && active.getAttribute('data-id');
      var n = Object.keys(link).length;
      var bad = {};
      if (msg === 'retry') left.forEach(function (l) { if (link[l.id] !== pairs[l.id]) bad[l.id] = 1; });
      var selL = sel && sel.side === 'L' ? sel.id : null, selR = sel && sel.side === 'R' ? sel.id : null;
      host.innerHTML = '<div class="gj-game gj-musubi' + (final ? ' done' : '') + (sel ? ' picking-' + sel.side : '') + '"><div class="gj-ask-h"><span class="gj-tag game">結ぶ</span><span class="gj-ask-q">' + rich(cfg.q) + '</span></div>' +
        (!final ? '<p class="gj-ms-status" role="status">' + G.esc(status(n)) + '</p>' : '') +
        (final ? answerRows() : '<div class="gj-ms-grid"><div class="gj-ms-col" role="group" aria-label="左の札">' + left.map(function (l) {
          var on = link[l.id];
          return '<button type="button" class="gj-ms-item L' + (selL === l.id ? ' sel' : '') + (on ? ' linked' : '') + (bad[l.id] ? ' ng' : '') + (flash === l.id ? ' flash' : '') + '"' + (on ? ' style="--p:' + col(l.id) + '"' : '') +
            ' data-g="left" data-id="' + G.esc(l.id) + '" aria-pressed="' + (selL === l.id) + '"' + (locked ? ' disabled' : '') + '>' +
            '<span>' + rich(l.x) + '</span>' + badge(on && l.id, bad[l.id]) + '</button>';
        }).join('') + '</div><div class="gj-ms-col" role="group" aria-label="右の札">' + rightItems.map(function (r) {
          var o = ownerOf(r.id);
          return '<button type="button" class="gj-ms-item R' + (selR === r.id ? ' sel' : '') + (o ? ' linked' : '') + (o && bad[o] ? ' ng' : '') + (o && flash === o ? ' flash' : '') + '"' + (o ? ' style="--p:' + col(o) + '"' : '') +
            ' data-g="right" data-id="' + G.esc(r.id) + '" aria-pressed="' + (selR === r.id) + '"' + (locked ? ' disabled' : '') + '>' +
            badge(o, o && bad[o]) + '<span>' + rich(r.x) + '</span></button>';
        }).join('') + '</div></div>') +
        (final ? resultHTML(final, cfg.exp, '正しく結び直しました') :
          (msg === 'retry' ? '<div class="gj-fb retry" role="status"><div class="gj-fb-h" tabindex="-1">もう一度、結び直そう</div><p>×の付いた組を確かめてください。</p></div>' : '') +
          '<div class="gj-nav"><span class="gj-ms-key">同じ番号・同じ色が一組　' + n + '／' + left.length + '</span><button type="button" class="gj-btn gold" data-g="check"' + (n < left.length ? ' disabled' : '') + '>確かめる</button></div>') + '</div>';
      flash = null;
      if (action && !final) {
        var next = Array.prototype.filter.call(host.querySelectorAll('[data-g]'), function (b) {
          return !b.disabled && b.getAttribute('data-g') === action && b.getAttribute('data-id') === id;
        })[0];
        if (next) try { next.focus({ preventScroll: true }); } catch (e) {}
      }
      drawn(host, final);
    }
    function join(lid, rid) {
      var o = ownerOf(rid);
      if (o) delete link[o];
      link[lid] = rid;
      sel = null; flash = lid;
      if (G.UI && G.UI.sfx) G.UI.sfx('page');
    }
    var buttonFor = gameButton(host);
    host.onclick = function (e) {
      var b = buttonFor(e); if (!b) return;
      var a = b.getAttribute('data-g'), id = b.getAttribute('data-id');
      if (a === 'done') { if (paged()) return; host.onclick = null; return resolve({ ok: firstOk, tries: tries }); }
      if (locked) return;
      if (a === 'left' || a === 'right') {
        var side = a === 'left' ? 'L' : 'R';
        if (sel && sel.side !== side) { if (side === 'L') join(id, sel.id); else join(sel.id, id); }   // 反対側の札を選んでいれば、組にする
        else sel = { side: side, id: id };                                                             // 同じ側の札は選び直し（二度押しても選んだまま）
        draw();
      } else if (a === 'check') {
        tries++;
        var ok = left.every(function (l) { return link[l.id] === pairs[l.id]; });
        if (!ok && opts.classroom && tries < 2) { draw('retry'); return focusResult(host); }
        firstOk = ok && tries === 1;
        locked = true; sel = null;
        draw(null, { ok: ok, tries: tries });
        focusResult(host);
      }
    };
    draw();
  }

  G.Games = {
    kinds: { narabe: narabe, musubi: musubi },
    has: function (kind) { return !!this.kinds[kind]; },
    shuffle: shuffle,
    run: function (kind, cfg, host, opts) {
      var fn = this.kinds[kind];
      opts = opts || {};
      return new Promise(function (resolve) {
        if (!fn || !host) return resolve({ ok: true, skipped: true });
        try { fn(cfg || {}, host, opts, resolve); } catch (e) { resolve({ ok: true, error: String(e && e.message || e) }); }
      });
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
