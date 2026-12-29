/* 学びの帳面（GENJI.Study）：原文帳・図鑑・人物一覧。
 * 原文帳は「重ね読み」ができる：原文の上に 現代語訳／語注／品詞分解(hinshi)／敬語(keigo) の層を重ねたり外したりする。
 * 物語の途中の gen ノード（文字の窓）も、同じ genHTML を使う。
 * 画面の枠（モーダル）は GENJI.UI.modal に出す。data-st="…" のボタンは UI が Study.handle に渡す。 */
(function (root) {
  'use strict';
  var G = root.GENJI = root.GENJI || {};
  var KEIGO = { sonkei: '尊敬', kenjo: '謙譲', teinei: '丁寧' };
  var CATS = [['keigo', '敬語'], ['jodoshi', '助動詞'], ['joshi', '助詞'], ['kogo', '重要古語'], ['shikitari', 'しきたり'], ['waka', '和歌']];
  var LAYERS = [['yaku', '現代語訳', '訳'], ['chu', '語注', '語注'], ['hinshi', '品詞分解', '品詞'], ['keigo', '敬語', '敬語']];
  // 品詞の色分け（判定の順が大事：「補助動詞」「助動詞」は「動詞」より先に見る）
  var POS = [['jodoshi', /助動詞/, '助動詞'], ['joshi', /助詞/, '助詞'], ['doshi', /動詞/, '動詞'], ['keiyo', /形容/, '形容詞・形容動詞'], ['meishi', /名詞/, '名詞・代名詞'], ['fuku', /副詞|連体詞|接続詞|感動詞/, '副詞など']];
  // 「補助動詞」は字面に「助動詞」を含むので、まず動詞として見る
  function posOf(h) { if (/補助動詞/.test(h || '')) return 'doshi'; for (var i = 0; i < POS.length; i++) if (POS[i][1].test(h || '')) return POS[i][0]; return 'other'; }

  var St = {
    layers: { yaku: true, chu: false, hinshi: false, keigo: false },   // 重ねている層
    vert: null,                                                         // 縦書き（null＝画面の幅で決める）
    book: null, zukan: null
  };
  function esc(s) { return G.esc(s); }
  function rich(s) { return G.rich(s); }
  function wide() { try { return !!(root.matchMedia && root.matchMedia('(min-width: 720px) and (min-height: 521px)').matches); } catch (e) { return false; } }
  function vertical() { return St.vert == null ? wide() : St.vert; }

  /* ---------- 本文を「単位」に分ける（ルビ・強調つき）。文字送りと重ね読みで使う ---------- */
  function units(s) {
    var out = [], mark = false, m;
    s = String(s == null ? '' : s);
    for (var i = 0; i < s.length;) {
      var c = String.fromCodePoint(s.codePointAt(i));
      if (c === '{' && (m = /^\{([^|{}]+)\|([^|{}]+)\}/.exec(s.slice(i)))) { out.push({ b: m[1], r: m[2], m: mark }); i += m[0].length; continue; }
      if (c === '【') { mark = true; i++; continue; }
      if (c === '】') { mark = false; i++; continue; }
      out.push(c === '\n' ? { nl: true, b: '' } : { b: c, m: mark });
      i += c.length;
    }
    return out;
  }
  function unitHTML(u, cls) {
    if (u.nl) return '<br>';
    var k = u.r ? '<ruby>' + esc(u.b) + '<rt>' + esc(u.r) + '</rt></ruby>' : esc(u.b);
    if (u.m) k = '<em class="gj-mark">' + k + '</em>';
    // 語注・敬語の印のついた字は、押すと説明が出る
    return cls ? '<span class="' + cls + '"' + (/\b[cq]-\d/.test(cls) ? ' data-st="tip"' : '') + '>' + k + '</span>' : k;
  }
  function unitsHTML(us, n, cls) {
    var k = '';
    for (var i = 0; i < us.length && (n == null || i < n); i++) k += unitHTML(us[i], cls && cls[i]);
    return k;
  }
  /** 単位の列の中から語を探す（空白は無視）。from は探し始める単位の位置。→ [始, 終) か null */
  function findRange(us, word, from) {
    var plain = '', map = [];
    us.forEach(function (u, i) { String(u.b || '').split('').forEach(function (ch) { if (!/[\s　]/.test(ch)) { plain += ch; map.push(i); } }); });
    var w = G.plain(word).replace(/[\s　]/g, '');
    if (!w) return null;
    var start = 0;
    if (from) { while (start < map.length && map[start] < from) start++; }
    var at = plain.indexOf(w, start);
    if (at < 0) return null;
    return [map[at], map[at + w.length - 1] + 1];
  }

  /** 敬語の語を探す。「（さぶらひ）たまひ」「たまひ（のぞきたまひ）」のように添えた前後の語は、場所を決めるためだけに使う。
   *  → 印をつける [始, 終) か null */
  function keigoRange(us, w, from) {
    var m = /^（([^（）]+)）(.+)$/.exec(w = G.plain(w)), n = /^(.+)（([^（）]+)）$/.exec(w), word = m ? m[2] : n ? n[1] : w, r = null;
    if (m) r = findRange(us, m[1] + m[2], from);
    else if (n && n[2].indexOf(n[1]) >= 0) r = findRange(us, n[2], from);
    if (!r) return findRange(us, word, from);
    // 添えた語の中での位置：前に添えた形は終わり、あとに添えた形は最後に出るところ
    var at = null, x = findRange(us, word, r[0]);
    while (x && x[1] <= r[1]) { at = x; x = findRange(us, word, x[0] + 1); }
    return at;
  }

  /* ---------- 名札・敬意の矢印（UI からも使う） ---------- */
  function charOf(id) { return (G.chars && G.chars[id]) || { name: id || '', seal: String(id || '?').charAt(0) }; }
  function sealHTML(id) {
    var c = charOf(id), col = (c.look && c.look.colors && c.look.colors[0]) || '#8a7a9a';
    return '<span class="gj-seal" style="--c:' + esc(col) + '" aria-hidden="true">' + esc(c.seal || '・') + '</span>';
  }
  function plate(id, label) {
    var c = charOf(id);
    return '<span class="gj-plate">' + sealHTML(id) + '<span class="gj-plate-n">' + esc(label || c.name) + '</span></span>';
  }
  /** 「誰から誰へ・どの種類」を帯で示す。 */
  function arrowHTML(a) {
    var who = function (id) { return id === 'kataribe' ? '語り手（作者）' : charOf(id).name; };
    return '<div class="gj-arrow k-' + esc(a.kind) + '">' + plate(a.from, who(a.from)) +
      '<span class="gj-arrow-line"><b>' + (KEIGO[a.kind] || '') + '</b></span>' + plate(a.to, who(a.to)) + '</div>';
  }

  /* ---------- 原文の段（重ね読み） ---------- */
  function textHTML(g, L) {
    var us = units(g.text), cls = [], i;
    function add(r, c) { if (r) for (var j = r[0]; j < r[1]; j++) cls[j] = (cls[j] ? cls[j] + ' ' : '') + c; }
    if (L.chu) (g.chu || []).forEach(function (c, n) { add(findRange(us, c.w, 0), 'gj-u-chu c-' + n); });
    if (L.keigo) {
      var cur = {};
      (g.keigo || []).forEach(function (k, n) {
        var r = keigoRange(us, k.w, cur[k.w] || 0);
        if (r) { cur[k.w] = r[1]; add(r, 'gj-u-k k-' + k.kind + ' q-' + n); }
      });
    }
    var hin = L.hinshi && g.hinshi && g.hinshi.length ? findRange(us, g.hinshi.map(function (t) { return t.s; }).join(''), 0) : null;
    if (!hin) return unitsHTML(us, null, cls);
    // 品詞分解のある範囲は、語ごとの札（語＋品詞）に置きかえる
    var k = '';
    for (i = 0; i < hin[0]; i++) k += unitHTML(us[i], cls[i]);
    k += '<span class="gj-toks">' + g.hinshi.map(function (t) {
      return '<span class="gj-tok p-' + posOf(t.h) + (t.k ? ' k-' + esc(t.k) : '') + '"><b>' + esc(t.s) + '</b><i>' + esc(t.h) + (t.k && t.to ? '<u>' + (KEIGO[t.k] || '') + '→' + esc(charOf(t.to).name) + '</u>' : '') + '</i></span>';
    }).join('') + '</span>';
    for (i = hin[1]; i < us.length; i++) k += unitHTML(us[i], cls[i]);
    return k;
  }
  function hasOf(g) { return { yaku: !!g.yaku, chu: !!(g.chu && g.chu.length), hinshi: !!(g.hinshi && g.hinshi.length), keigo: !!(g.keigo && g.keigo.length) }; }
  /** 重ねる層のボタン。tab＝物語の窓の上のふちに並べる小さな札（短い名・押せる所は 44px）。 */
  function layersHTML(ch, g, tab) {
    var L = St.layers, has = hasOf(g), vt = vertical() && !(L.hinshi && has.hinshi);
    var cls = tab ? 'gj-wtab gj-layer' : 'gj-chip gj-layer', at = ' data-ch="' + esc(ch.id) + '" data-g="' + esc(g.id) + '"';
    var k = tab ? '<span class="gj-wtabs-k" aria-hidden="true">重ねる</span>' : '<div class="gj-layers" role="group" aria-label="重ねて読む層"><span class="gj-layers-k" aria-hidden="true">重ねる</span>';
    // 品詞分解は用意のある原文だけ札を出す。敬語の札は、無いことの意味を知らせるのでいつも出す
    k += LAYERS.filter(function (l) { return l[0] !== 'hinshi' || has.hinshi; }).map(function (l) {
      var on = L[l[0]] && has[l[0]];
      return '<button type="button" class="' + cls + ' l-' + l[0] + '" data-st="layer" data-l="' + l[0] + '"' + at + ' aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + l[1] + 'を重ねる"' + (has[l[0]] ? '' : ' aria-disabled="true" title="この原文の' + l[1] + 'は、まだ用意がありません"') + '><i aria-hidden="true"></i><span>' + (tab ? l[2] : l[1]) + '</span></button>';
    }).join('') + '<button type="button" class="' + cls + (tab ? '' : ' sub') + '" data-st="vert"' + at + ' aria-pressed="' + (vt ? 'true' : 'false') + '" aria-label="縦書きにする"' + (L.hinshi && has.hinshi ? ' title="品詞分解は横書きで見せます"' : '') + '><i aria-hidden="true"></i><span>縦書き</span></button>';
    return k + (tab ? '' : '</div>');
  }
  // 考証メモで確認した大島本系の校訂本文との違い。本文・設問の読みは切り替えない。
  var variants = {
    w04: '「日もいと長きに」を「人なくて」、「小柴垣のもと」を「小柴垣のほど」、「持仏」を「仏」とする本文もあります。日の長さと人の不在で、源氏の手持ちぶさたの理由はどう変わるでしょう。',
    w06: '「十ばかりにやあらむ」の「に」がない本文もあります。ここでは「に」を断定の助動詞「なり」の連用形として読みます。',
    w08: '「少納言の乳母とぞ」を「少納言の乳母とこそ」とする本文もあります。係助詞の違いに注意しましょう。',
    w15: '「まうでざりける」を、縮めた形の「までざりける」とする本文もあります。',
    w16: '「光源氏」を「光る源氏」とする本文もあります。',
    w19: '「女は」を「女人は」とする本文もあります。'
  };
  function genHTML(ch, g, opts) {
    opts = opts || {};
    var L = St.layers, has = hasOf(g), vt = vertical() && !(L.hinshi && has.hinshi);   // 品詞の札は横書きで見せる
    var k = '<div class="gj-gen' + (opts.compact ? ' compact' : '') + '" data-ch="' + esc(ch.id) + '" data-g="' + esc(g.id) + '"' + (opts.compact ? ' data-compact="1"' : '') + (opts.noLayers ? ' data-nolayers="1"' : '') + '>';
    k += '<div class="gj-gen-h"><span class="gj-tag gen">原文</span><b>' + rich(g.title) + '</b>' + (g.scope ? '<span class="gj-scope">' + esc(g.scope === '教科書' ? '教科書採録例' : g.scope) + '</span>' : '') + '</div>';
    if (!opts.noLayers) k += layersHTML(ch, g, false);
    // 重ねた層の凡例と、押すと出る説明の場所
    var leg = '';
    if (L.hinshi && has.hinshi) leg += '<span class="gj-leg-h">' + POS.map(function (p) { return '<i class="p-' + p[0] + '">' + p[2] + '</i>'; }).join('') + '</span>';
    if (L.keigo && has.keigo) leg += '<span class="gj-legend">' + Object.keys(KEIGO).map(function (kk) { return '<span class="k-' + kk + '"><i></i>' + KEIGO[kk] + '</span>'; }).join('') + '</span>';
    if ((L.chu && has.chu) || (L.keigo && has.keigo)) leg += '<small>' + (L.chu && has.chu ? '波線の語' : '') + (L.chu && has.chu && L.keigo && has.keigo ? '・' : '') + (L.keigo && has.keigo ? '色の帯の敬語' : '') + 'を押すと、説明が出ます。</small>';
    if (leg) k += '<div class="gj-gen-leg">' + leg + '</div>';
    k += (vt ? '<div class="gj-vt-w">' : '') + '<div class="gj-gen-text' + (vt ? ' gj-vt' : '') + (L.hinshi && has.hinshi ? ' hin' : '') + '" lang="ja">' + textHTML(g, L) + '</div>' + (vt ? '<span class="gj-vt-go" aria-hidden="true">◀ 続き</span></div>' : '') + '<div class="gj-tip" role="status" hidden></div>';
    if (L.yaku && has.yaku) k += '<div class="gj-gen-yaku"><h5>現代語訳</h5><p>' + rich(g.yaku) + '</p></div>';
    if (L.keigo && has.keigo) k += '<div class="gj-gen-keigo"><h5>敬語（誰から誰へ）</h5>' + g.keigo.map(function (x) {
      return '<div class="gj-kg"><em class="gj-u-k k-' + esc(x.kind) + '">' + rich(x.w) + '</em>' + arrowHTML(x) + (x.note ? '<p>' + rich(x.note) + '</p>' : '') + '</div>';
    }).join('') + '</div>';
    if (L.chu && has.chu) k += '<dl class="gj-gen-chu">' + g.chu.map(function (c) { return '<div><dt>' + rich(c.w) + '</dt><dd>' + rich(c.x) + '</dd></div>'; }).join('') + '</dl>';
    if (!opts.compact) {
      var variant = ch.id === 'wakamurasaki' && variants[g.id];
      k += '<details class="gj-source"><summary>本文の出典' + (variant ? 'と異文' : '') + '</summary><p>渋谷栄一校訂『源氏物語』を参照し、表記を一部整えました。異文は『新編日本古典文学全集』の形を補注で確認できた箇所で採用しています。お手元の教科書とは異なる場合があります。</p>' +
        (variant ? '<p>' + esc(variant) + '</p>' : '') + '</details>';
    }
    var bs = (g.bunpo || []).filter(function (b) { return G.bunpo && G.bunpo[b]; });
    if (bs.length) k += '<div class="gj-gen-bunpo"><span>図鑑</span>' + bs.map(function (b) { return '<button type="button" class="gj-chip link" data-st="zukan" data-id="' + esc(b) + '">' + rich(G.bunpo[b].title) + '</button>'; }).join('') + '</div>';
    return k + '</div>';
  }
  function findGen(ch, gid) { return (ch.genbun || []).filter(function (g) { return g.id === gid; })[0] || null; }

  /* ---------- 原文帳 ---------- */
  function bookInfo(chId) {
    var info = G.Engine && G.Engine.bookInfo ? G.Engine.bookInfo(chId) : null;
    return info || { all: true, bound: {} };
  }
  /** 原文を、物語のどの段で出てくるかで分ける（遊びの中で出会う原文も、その段に入れる）。 */
  function groupsOf(ch) {
    var at = {}, out = (ch.acts || []).map(function (a, i) {
      (a.nodes || []).forEach(function (n) {
        (n.t === 'gen' ? [n.g] : n.t === 'game' && n.cfg && n.cfg.targets ? n.cfg.targets.map(function (t) { return t.gen; }) : []).forEach(function (id) { if (id && at[id] == null) at[id] = i; });
      });
      return { title: a.title, list: [] };
    }), last = 0;
    (ch.genbun || []).forEach(function (g) { if (at[g.id] != null) last = at[g.id]; if (out[last]) out[last].list.push(g); });
    return out.filter(function (a) { return a.list.length; });
  }
  function bookHTML() {
    var b = St.book, ch = G.chapters[b.ch]; if (!ch) return '<p>帖がありません。</p>';
    var info = bookInfo(b.ch), list = ch.genbun || [];
    var open = function (g) { return info.all || info.bound[g.id]; };
    var cur = findGen(ch, b.g);
    if (!cur || !open(cur)) cur = list.filter(open)[0] || null;
    b.g = cur ? cur.id : null;
    var nb = list.filter(function (g) { return info.bound[g.id]; }).length;
    var opened = list.filter(open), at = opened.indexOf(cur), pv = opened[at - 1], nx = opened[at + 1];
    var step = function (g, label, name) { return '<button type="button" class="gj-btn" data-st="bookgo" data-id="' + esc(g ? g.id : '') + '" aria-label="' + name + '"' + (g ? '' : ' disabled') + '>' + label + '</button>'; };
    var k = '<div class="gj-book"><p class="gj-book-lead">綴じた原文 ' + nb + '／' + list.length + '編。' + (info.all ? '授業モードでは全編を開けます。' : '物語で読んだものから開きます。') + '層のボタンで、訳・語注・品詞・敬語を重ねて読めます。</p>';
    // 原文は物語の段ごとに分けて選ぶ（✓＝綴じた原文）
    k += '<div class="gj-book-pick">' + step(pv, '←', '前の原文') + '<select data-st="bookgo" aria-label="原文を選ぶ">' + groupsOf(ch).map(function (a) {
      return '<optgroup label="' + esc(G.plain(a.title)) + '">' + a.list.map(function (g) {
        var ok = open(g);
        return '<option value="' + esc(g.id) + '"' + (cur && g.id === cur.id ? ' selected' : '') + (ok ? '' : ' disabled') + '>' + (list.indexOf(g) + 1) + '　' + (ok ? esc(G.plain(g.title)) : '（まだ読んでいない原文）') + (info.bound[g.id] ? '　✓' : '') + '</option>';
      }).join('') + '</optgroup>';
    }).join('') + '</select>' + step(nx, '→', '次の原文') + '</div>';
    k += cur ? genHTML(ch, cur) : '<p class="gj-empty">まだ綴じた原文がありません。物語を読み進めると、ここに原文が綴じられます。</p>';
    if (cur) k += '<div class="gj-book-nav">' + step(pv, '← 前の原文', '前の原文') + '<span>' + (list.indexOf(cur) + 1) + '／' + list.length + '</span>' + step(nx, '次の原文 →', '次の原文') + '</div>';
    return k + '</div>';
  }
  function openBook(chId, gid) {
    St.book = { ch: chId, g: gid || (St.book && St.book.ch === chId ? St.book.g : null) };
    var ch = G.chapters[chId] || {};
    G.UI.modal({ id: 'book', title: '原文帳　' + (ch.title || ''), html: bookHTML(), wide: true });
  }

  /* ---------- 図鑑 ---------- */
  function zukanHTML() {
    var z = St.zukan, all = (G.bunpoOrder || []).map(function (id) { return G.bunpo[id]; });
    if (!all.length) return '<p class="gj-empty">図鑑の項目がまだありません。</p>';
    var cur = z.id && G.bunpo[z.id];
    if (cur) z.cat = cur.cat;
    if (!z.cat) z.cat = (all[0] || {}).cat;
    var k = '<div class="gj-zukan">' + (cur ? '' : '<label class="gj-zk-q"><span aria-hidden="true">探す</span><input type="search" data-st="zq" value="' + esc(z.q || '') + '" placeholder="ことばで探す（例：たまふ・けり・更衣）" aria-label="図鑑をことばで探す" autocomplete="off"></label>') +
      '<div class="gj-zk-cats" role="tablist">' + CATS.map(function (c) {
      var n = all.filter(function (b) { return b.cat === c[0]; }).length;
      return n ? '<button type="button" role="tab" class="gj-chip' + (z.cat === c[0] && !z.q ? ' on' : '') + '" aria-pressed="' + (z.cat === c[0] && !z.q) + '" data-st="zcat" data-id="' + c[0] + '">' + c[1] + '<small>' + n + '</small></button>' : '';
    }).join('') + '</div>';
    if (cur) {
      k += '<article class="gj-zk-item"><button type="button" class="gj-chip sub" data-st="zcat" data-id="' + esc(cur.cat) + '">← 一覧へ</button>' +
        '<h4>' + rich(cur.title) + (cur.yomi ? '<small>' + esc(cur.yomi) + '</small>' : '') + '</h4><p>' + rich(cur.x) + '</p>' +
        ((cur.rei || []).length ? '<div class="gj-zk-rei"><h5>用例</h5>' + cur.rei.map(function (r) { return '<div><p class="gj-zk-g" lang="ja">' + rich(r.g) + '</p><p class="gj-zk-y">' + rich(r.y) + '</p></div>'; }).join('') + '</div>' : '') + '</article>';
    } else k += '<div class="gj-zk-res">' + zukanList(all) + '</div>';
    return k + '</div>';
  }
  function zukanList(all) {
    var z = St.zukan, q = G.plain(z.q || '').replace(/[\s　]/g, '');
    var catName = {}; CATS.forEach(function (c) { catName[c[0]] = c[1]; });
    var hit = q ? all.filter(function (b) { return (G.plain(b.title) + (b.yomi || '') + G.plain(b.x)).indexOf(q) >= 0; }) : all.filter(function (b) { return b.cat === z.cat; });
    if (q && hit.length > 1) {
      // 見出しに当たったものを先に
      hit.sort(function (a, b) { return (G.plain(b.title).indexOf(q) >= 0) - (G.plain(a.title).indexOf(q) >= 0); });
    }
    if (!hit.length) return '<p class="gj-empty">「' + esc(z.q) + '」は見つかりませんでした。ひらがなや、短いことばで探してみてください。</p>';
    return (q ? '<p class="gj-zk-n">' + hit.length + ' 件</p>' : '') + '<div class="gj-zk-list">' + hit.map(function (b) {
      var x = G.plain(b.x);
      return '<button type="button" class="gj-zk-row c-' + esc(b.cat) + '" data-st="zukan" data-id="' + esc(b.id) + '"><b>' + rich(b.title) + (q ? '<i>' + esc(catName[b.cat] || '') + '</i>' : '') + '</b><span>' + esc(x.length > 40 ? x.slice(0, 40) + '…' : x) + '</span></button>';
    }).join('') + '</div>';
  }
  function openZukan(id) {
    St.zukan = { id: id && G.bunpo && G.bunpo[id] ? id : null, cat: St.zukan ? St.zukan.cat : null, q: St.zukan && !id ? St.zukan.q || '' : '' };
    G.UI.modal({ id: 'zukan', title: '図鑑　ことばとしきたり', html: zukanHTML(), wide: true, push: true });
  }

  /* ---------- 人物一覧 ---------- */
  function castOf(ch) {
    var seen = {}, out = [];
    function add(id) { if (id && id !== 'you' && G.chars && G.chars[id] && !seen[id]) { seen[id] = 1; out.push(id); } }
    add(ch.pov);
    Object.keys(ch.cutin || {}).forEach(add);
    (ch.acts || []).forEach(function (a) { (a.nodes || []).forEach(function (n) {
      if (n.t === 'scene') (n.cast || []).forEach(function (c) { add(typeof c === 'string' ? c : c.id); });
      else add(n.w);
    }); });
    return out;
  }
  function openChars(chId) {
    var ch = G.chapters[chId]; if (!ch) return;
    var k = '<details class="gj-source"><summary>装束と化粧の見方</summary>' +
      '<p>人物の表情が伝わるよう、引眉やお歯黒などの化粧は省きました。衣の重ねの数や文様も簡略化しています。</p>' +
      (ch.id === 'kiritsubo' ? '<p>帝の冠の後ろに付く帯を「纓（えい）」といいます。時代によって形が変わり、ここでは高い位置で後ろに反る姿に描きました。</p>' :
       ch.id === 'wakamurasaki' ? '<p>若紫の「白き衣、山吹などのなえたる」は、白い衣の上に、表が薄朽葉色で裏が黄色の衣を重ねた姿と解釈しました。</p>' : '') +
      '</details><div class="gj-chars">' + castOf(ch).map(function (id) {
      var c = G.chars[id], cut = (ch.cutin || {})[id] || [];
      return '<div class="gj-char">' + (G.Stage2D && G.Stage2D.dollSVG ? G.Stage2D.dollSVG(id) : sealHTML(id)) +
        '<div><h4>' + esc(cut[0] || c.name) + (id === ch.pov ? '<span class="gj-scope">あなた</span>' : '') + '</h4>' +
        '<small>' + esc(cut[1] || c.yomi || '') + (cut[2] ? '　／　' + esc(cut[2]) : '') + '</small><p>' + esc(cut[3] || c.full || '') + '</p>' +
        (cut[4] ? '<details class="gj-source"><summary>素性（先の話を含みます）</summary><p>' + esc(cut[4]) + '</p></details>' : '') + '</div></div>';
    }).join('') + '</div>';
    G.UI.modal({ id: 'chars', title: '人物　' + ch.title, html: k, wide: true, push: true });
  }

  /* ---------- ボタン ---------- */
  function rerenderGen(el) {
    // 層のボタンは段の中（原文帳）か、物語の窓の上のふちの札（data-ch・data-g で段を指す）
    var inTab = !el.closest('.gj-gen'), box = inTab ? document.querySelector('.gj-panel .gj-gen[data-g="' + el.getAttribute('data-g') + '"]') : el.closest('.gj-gen');
    if (!box) return;
    var ch = G.chapters[box.getAttribute('data-ch')], g = ch && findGen(ch, box.getAttribute('data-g'));
    if (!g) return;
    var tmp = document.createElement('div'), focus = el.getAttribute('data-st') + ':' + (el.getAttribute('data-l') || '');
    tmp.innerHTML = genHTML(ch, g, { compact: box.hasAttribute('data-compact'), noLayers: box.hasAttribute('data-nolayers') });
    box.parentNode.replaceChild(tmp.firstChild, box);
    if (G.UI && G.UI.vtMarks) G.UI.vtMarks();
    if (inTab && G.UI && G.UI.tabs) {
      G.UI.tabs(layersHTML(ch, g, true));
      // 押した札にフォーカスを戻す（キーボードで続けて切りかえられるように）
      var b = Array.prototype.filter.call(document.querySelectorAll('.gj-wtabs [data-st]'), function (x) { return x.getAttribute('data-st') + ':' + (x.getAttribute('data-l') || '') === focus; })[0];
      if (b && b.focus) try { b.focus({ preventScroll: true }); } catch (e) {}
    }
  }
  /** 語注・敬語の印を押したとき：その語の説明を本文の下に出す。 */
  function showTip(el) {
    var box = el.closest('.gj-gen'); if (!box) return;
    var ch = G.chapters[box.getAttribute('data-ch')], g = ch && findGen(ch, box.getAttribute('data-g')), tip = box.querySelector('.gj-tip');
    if (!g || !tip) return;
    var m = /\b([cq])-(\d+)/.exec(el.className), key = m && m[0];
    Array.prototype.forEach.call(box.querySelectorAll('.gj-hot'), function (x) { x.classList.remove('gj-hot'); });
    if (!m || tip.getAttribute('data-k') === key) { tip.hidden = true; tip.removeAttribute('data-k'); return; }
    Array.prototype.forEach.call(box.querySelectorAll('.' + key), function (x) { x.classList.add('gj-hot'); });
    var html = '';
    if (m[1] === 'c') { var c = (g.chu || [])[+m[2]]; if (c) html = '<b>' + rich(c.w) + '</b><span>' + rich(c.x) + '</span>'; }
    else { var q = (g.keigo || [])[+m[2]]; if (q) html = '<b class="gj-u-k k-' + esc(q.kind) + '">' + rich(q.w) + '</b>' + arrowHTML(q) + (q.note ? '<span>' + rich(q.note) + '</span>' : ''); }
    tip.innerHTML = html + '<button type="button" class="gj-mini" data-st="tip">閉じる</button>';
    tip.setAttribute('data-k', key);
    tip.hidden = !html;
    if (tip.scrollIntoView) try { tip.scrollIntoView({ block: 'nearest' }); } catch (e) {}
  }
  function handle(act, el) {
    var id = el.getAttribute('data-id');
    if (act === 'layer') { var l = el.getAttribute('data-l');
      if (el.getAttribute('aria-disabled') === 'true') {
        var nm = LAYERS.filter(function (x) { return x[0] === l; })[0][1];
        return G.UI.toast('この原文の' + nm + 'は、まだ用意がありません' + (l === 'keigo' ? '（敬語が無いという意味ではありません）' : ''));
      }
      St.layers[l] = el.getAttribute('aria-pressed') !== 'true'; rerenderGen(el); }
    else if (act === 'vert') { St.vert = el.getAttribute('aria-pressed') !== 'true'; if (St.vert) St.layers.hinshi = false; rerenderGen(el); }
    else if (act === 'bookgo') {
      var pick = el.tagName === 'SELECT', bar = !!el.closest('.gj-book-pick'), name = el.getAttribute('aria-label');
      id = pick ? el.value : id;
      if (!id || id === St.book.g) return;
      St.book.g = id; G.UI.modalBody(bookHTML());
      // 押したものにフォーカスを戻す（続けて送れるように）。端まで来て押せなくなったら、選ぶ欄へ
      if (pick || bar) { var f = Array.prototype.filter.call(document.querySelectorAll('.gj-book-pick [data-st]'), function (x) { return !x.disabled && x.getAttribute('aria-label') === name; })[0] || document.querySelector('.gj-book-pick select'); if (f) f.focus({ preventScroll: true }); }
    }
    else if (act === 'tip') showTip(el);
    else if (act === 'zq') {
      St.zukan.q = el.value || '';
      var res = el.closest('.gj-zukan') && el.closest('.gj-zukan').querySelector('.gj-zk-res');
      if (res) res.innerHTML = zukanList((G.bunpoOrder || []).map(function (b) { return G.bunpo[b]; }));
      Array.prototype.forEach.call(document.querySelectorAll('.gj-zk-cats .gj-chip'), function (c) { var on = !St.zukan.q && c.getAttribute('data-id') === St.zukan.cat; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
    }
    else if (act === 'zukan') {
      if (G.UI.modalId() === 'zukan') { St.zukan.id = id; G.UI.modalBody(zukanHTML()); } else openZukan(id);
    }
    else if (act === 'zcat') { St.zukan.id = null; St.zukan.cat = id; St.zukan.q = ''; G.UI.modalBody(zukanHTML()); }
  }

  G.Study = {
    state: St, units: units, unitHTML: unitHTML, unitsHTML: unitsHTML, findRange: findRange, keigoRange: keigoRange,
    sealHTML: sealHTML, plate: plate, arrowHTML: arrowHTML, keigoName: KEIGO,
    genHTML: genHTML, layersHTML: layersHTML, findGen: findGen, openBook: openBook, openZukan: openZukan, openChars: openChars, castOf: castOf, handle: handle
  };
})(typeof window !== 'undefined' ? window : globalThis);
