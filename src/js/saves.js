/* しおり・記録の引き継ぎ（GENJI.Saves）。エンジンの保存・再開が使う、画面を持たない道具。
 *
 * 1. 指紋：id のない節は「段id#番号」で指すので、節を足し引きすると番号がずれる。
 *    そこで、しおり（save.mark）と読み違えた問い（fp）に、節の文から作った短い指紋を添えておき、
 *    版が上がって番号と文が合わなくなったら、同じ段の中（無ければ帖の中）から同じ文の節を探し直す。
 *    指紋の無い古い記録は、指紋を付け始める前の版の番号表（src/data/old-marks.js）で読み替える。表が無ければ番号のまま。
 * 2. 合流：2 枚のタブで読んでも片方の記録が消えないよう、書く直前に、最後に見た記録・手もと・いまの記録の三つを突き合わせる。 */
(function (root) {
  'use strict';
  var G = root.GENJI = root.GENJI || {};
  var J = JSON.stringify;

  /* ---------- 指紋 ---------- */
  function norm(s) { return G.plain(s).replace(/[\s「」『』、。・…―—（）()？！?!]/g, ''); }   // 句読点・ルビだけの直しでは変わらない
  function hash(s) {
    var h = 0x811c9dc5, i;
    for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    h = ((h >>> 0) % 60466176).toString(36);   // 36^5
    return '0000'.slice(0, 5 - h.length) + h;
  }
  /** 節の指紋（5 文字）。問いは、問いの文 5 文字＋選択肢 5 文字。 */
  function mark(n) {
    var t = n.t === undefined ? 'say' : n.t;
    if (t === 'ask') return hash('ask' + norm(n.q)) + hash('opt' + (n.o || []).map(function (o) { return o.c || norm(o.x); }).sort().join('|'));
    return hash(t + (t === 'say' ? norm(n.x) : t === 'gen' ? n.g : t === 'end' ? n.e : t === 'game' ? n.g + norm(n.cfg && n.cfg.q)
      : t === 'scene' ? (n.stage || '') + norm(n.card ? n.card.title : n.caption) : [n.f, n.to, n.go, n.el].join('|')));
  }
  function marks(ix) {
    if (!ix.fp) { ix.fp = Object.create(null); ix.keys.forEach(function (k) { ix.fp[k] = mark(ix.map[k].n); }); }
    return ix.fp;
  }
  var AROUND = [-2, -1, 1, 2];
  /** しおりに添える手がかり：段、番号、指紋、前後 2 つずつの指紋。 */
  function where(ix, key) {
    var e = ix.map[key], fp = marks(ix), list = keysOf(ix, e.act.id);
    return { a: e.act.id, i: e.i, f: fp[key], c: AROUND.map(function (d) { return fp[list[e.i + d]] || ''; }) };
  }
  function keysOf(ix, act) {
    if (!ix.acts) { ix.acts = Object.create(null); ix.keys.forEach(function (k) { var a = ix.map[k].act.id; (ix.acts[a] = ix.acts[a] || []).push(k); }); }
    return ix.acts[act] || [];
  }
  /** 指紋の無い古い記録の番号から、手がかりを作る。 */
  function old(ix, key) {
    var m = /^(.+)#(\d+)$/.exec(key || ''), t = m && G.oldMarks && G.oldMarks[ix.ch.id], s = t && t[m[1]];
    if (!s) return null;
    var list = s.split(' '), i = +m[2];
    return list[i] ? { a: m[1], i: i, f: list[i], c: AROUND.map(function (d) { return list[i + d] || ''; }) } : null;
  }
  function sameText(a, b) { return !!a && !!b && a.slice(0, 5) === b.slice(0, 5); }
  function sameOpts(a, b) { return !!a && !!b && a.length > 5 && a.slice(5) === b.slice(5); }

  /** しおりの節が、いまの帖のどこに当たるか。見当たらなければ null。 */
  function find(ix, key, w) {
    var e = ix.map[key];
    if (e && e.n.id === key) return key;            // 決まった id の節
    w = w && w.f ? w : old(ix, key);
    if (!w) return e ? key : null;
    var fp = marks(ix), best = null, top = 0;
    function look(list, need) {
      list.forEach(function (k, i) {
        var self = (sameText(fp[k], w.f) ? 8 : 0) + (sameOpts(fp[k], w.f) ? 6 : 0), s = self;
        if (need && !self) return;
        AROUND.forEach(function (d, j) { var c = w.c && w.c[j]; if (c && fp[list[i + d]] === c) s += 1; });
        s -= Math.min(0.9, Math.abs(i - w.i) / 100);     // 同点なら、もとの番号に近い方
        if (s > top) { top = s; best = k; }
      });
    }
    var here = keysOf(ix, w.a);
    look(here, false);
    if (top < 5) { var b = best, t = top; best = null; top = 0; look(ix.keys, true); if (!best) { best = b; top = t; } }   // 段の外へ移った
    if (best && top > 1) return best;                  // 文が書き直されていても、前後の節が合えばそこ
    return here.length ? here[Math.min(w.i, here.length - 1)] : e ? key : null;
  }
  /** 読み違えた問いが、いまの帖のどの問いに当たるか。問いの文も選択肢も変わっていたら、別の問いとみなして null。 */
  function findAsk(ix, key, f) {
    var e = ix.map[key], w = f ? { f: f } : old(ix, key);
    if (e && e.n.id === key) return key;
    if (!w) return e ? key : null;
    var fp = marks(ix), asks = ix.keys.filter(function (k) { return ix.map[k].n.t === 'ask'; });
    function pickOne(list) { return list.indexOf(key) >= 0 ? key : list[0]; }
    var text = asks.filter(function (k) { return sameText(fp[k], w.f); }), both = text.filter(function (k) { return sameOpts(fp[k], w.f); });
    if (text.length) return pickOne(both.length ? both : text);
    var opts = asks.filter(function (k) { return sameOpts(fp[k], w.f); });
    return opts.length === 1 ? opts[0] : null;       // 人物を選ぶ問いは選択肢が同じことがあるので、一つに決まるときだけ
  }
  function nextIn(ix, key) { var n = ix.map[key].n; return n.next !== undefined ? n.next : ix.keys[ix.keys.indexOf(key) + 1] || null; }

  function textMark(q) { return hash('ask' + norm(q)); }
  /** 一つの帖の記録 c を、いまの帖の番号に合わせる。 */
  function refit(ix, c) {
    var s = c.save, k;
    if (s && typeof s.node === 'string') {
      var to = find(ix, s.node, s.mark);
      if (to) {
        var p = s.phase, was = s.node;
        if (to !== was) {
          s.node = to;
          if (p && p.node === was) p.node = to;
          s.hinted = s.hinted && s.hinted[was] ? one(to) : {};
        }
        // 答えたあとの行き先も番号で控えてあるので、いまの並びで取り直す
        if (p && typeof p.after === 'string' && (/#\d+$/.test(p.after) || !ix.map[p.after])) p.after = nextIn(ix, to);
        s.mark = where(ix, to);
      }
      // 結末のふり返りが使う、答えた問いの番号（問いの文も控えてある）
      if (Array.isArray(s.picks)) s.picks.forEach(function (a) {
        var at = a && typeof a.key === 'string' && findAsk(ix, a.key, a.f || textMark(a.q));
        if (at) { a.key = at; a.f = marks(ix)[at]; }
      });
    }
    var missed = {}, fp = {};
    for (k in c.missed) {
      var q = findAsk(ix, k, c.fp[k]);
      if (q) { missed[q] = (missed[q] || 0) + c.missed[k]; fp[q] = marks(ix)[q]; }
    }
    c.missed = missed; c.fp = fp;
  }
  function one(k) { var o = {}; o[k] = 1; return o; }

  /* ---------- 合流 ---------- */
  var MAPS = ['gen', 'cleared', 'endings', 'missed', 'fp', 'stat', 'done'];
  function same(a, b) { return a === b || J(a) === J(b); }
  /** ours を書き換える。手もとで変えた項目は手もと、変えていない項目は disk（消えていれば消す）。 */
  function mergeMap(ours, base, disk) {
    var all = {}, k;
    [ours, base, disk].forEach(function (o) { for (k in o) all[k] = 1; });
    for (k in all) {
      if (!same(ours[k], base[k])) continue;
      if (k in disk) ours[k] = disk[k]; else delete ours[k];
    }
  }
  /** 手もとの meta に、ほかのタブが書いた disk を合わせる。base は最後に見た記録。moved(帖id) は、そのしおりを手もとで進めたか（分からなければ undefined）。 */
  function merge(ours, base, disk, moved) {
    var ids = {}, k;
    mergeMap(ours.settings, base.settings, disk.settings);
    if (same(ours.last, base.last)) ours.last = disk.last;
    [ours, base, disk].forEach(function (m) { for (k in m.ch) ids[k] = 1; });
    Object.keys(ids).forEach(function (id) {
      var o = ours.ch[id] = fixCh(ours.ch[id]), b = fixCh(base.ch[id]), d = fixCh(disk.ch[id]), mv = moved && moved(id);
      Object.keys(o.done).forEach(function (r) {   // 同じ学習記録を 2 枚のタブで書き足したとき：一言・ふり返りは欄ごとに合わせる
        if (b.done[r] && d.done[r]) ['memo', 'note'].forEach(function (m) { mergeMap(o.done[r][m], b.done[r][m], d.done[r][m]); });
      });
      MAPS.forEach(function (m) { mergeMap(o[m], b[m], d[m]); });
      ['q', 'ok'].forEach(function (m) { var v = (d[m] || 0) + (o[m] || 0) - (b[m] || 0); if (v || o[m]) o[m] = Math.max(0, v); });   // 読解率の分母・分子は足し合わせる
      if (mv === undefined) mv = !same(o.save, b.save);
      if (!mv && !same(d.save, b.save)) o.save = d.save;
    });
  }
  /** 帖ごとの記録の入れ物を整える（壊れた値は空に）。 */
  function fixCh(c) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) c = {};
    MAPS.forEach(function (k) { if (!c[k] || typeof c[k] !== 'object' || Array.isArray(c[k])) c[k] = {}; });
    if (!c.save || typeof c.save !== 'object') c.save = null;
    Object.keys(c.done).forEach(function (k) { if (!fixDone(c.done[k]) || !(+k > 0)) delete c.done[k]; });
    return c;
  }
  function isMap(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  /** 読み終えた回の学習記録（c.done[読み終えた時刻]）。答えは段の題と問いの文ごと控えるので、版が変わっても番号の読み替えは要らない。 */
  function fixDone(r) {
    if (!isMap(r)) return null;
    r.picks = Array.isArray(r.picks) ? r.picks.filter(isMap) : [];
    r.fq = Array.isArray(r.fq) ? r.fq.filter(function (q) { return typeof q === 'string'; }) : [];
    ['astat', 'memo', 'note', 'm', 'day'].forEach(function (k) { if (!isMap(r[k])) r[k] = {}; });
    ['q', 'ok'].forEach(function (k) { if (typeof r[k] !== 'number' || !isFinite(r[k])) r[k] = 0; });
    return r;
  }

  G.Saves = { textMark: textMark, mark: mark, marks: marks, where: where, find: find, findAsk: findAsk, refit: refit, merge: merge, fixCh: fixCh };
})(typeof window !== 'undefined' ? window : globalThis);
