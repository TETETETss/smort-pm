/* SMORT.PM shared data layer: API client, follows, formatters, avatars. */
(function () {
  var SM = window.SM = {};
  var DEFAULTS = [
    ['0x9d84ce0306f8551e02efef1680475fc0f1dc1344', 'ImJustKen'], ['0xed107a85a4585a381e48c7f7ca4144909e7dd2e5', 'elmcap2'],
    ['0xbaa2bcb5439e985ce4ccf815b4700027d1b92c73', 'denizz'], ['0x44c1dfe43260c94ed4f1d00de2e1f80fb113ebc1', 'aenews2'],
    ['0x7c3db723f1d4d8cb9c550095203b686cb11e5c6b', 'Car'], ['0xf2f6af4f27ec2dcf4072095ab804016e14cd5817', 'gopfan2'],
    ['0x6bab41a0dc40d6dd4c1a915b8c01969479fd1292', 'Dropper'], ['0xd1acd3925d895de9aec98ff95f3a30c5279d08d5', 'Kickstand7'],
    ['0x8a4c788f043023b8b28a762216d037e9f148532b', 'occasionalAwareness'], ['0x5a218c7ad04135830a45c41aaed7294df7809318', 'balthazar']
  ].map(function (x) { return { w: x[0], name: x[1] }; });
  SM.DEFAULTS = DEFAULTS;
  SM.isSol = function (w) { return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w || ''); };
  SM.norm = function (w) { w = (w || '').trim(); return SM.isSol(w) ? w : w.toLowerCase(); };
  SM.explorer = function (w) { return SM.isSol(w) ? 'https://solscan.io/account/' + w : 'https://polymarket.com/profile/' + w; };
  SM.chainTag = function (w) { return SM.isSol(w) ? '◎ Solana' : 'Polymarket'; };

  /* ---------- api ---------- */
  var memo = {};
  SM.api = function (path) {
    if (memo[path]) return memo[path];
    var p = fetch('/api/' + path).then(function (r) { return r.json().then(function (j) { if (!r.ok || j.error) throw new Error(j.error || ('HTTP ' + r.status)); return j; }); });
    memo[path] = p; p.catch(function () { delete memo[path]; });
    setTimeout(function () { delete memo[path]; }, 30000);
    return p;
  };

  /* ---------- follows ---------- */
  function key() { var pk = window.SmortWallet && SmortWallet.pubkey; return 'smort.follows.' + (pk || 'default'); }
  function read(k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  SM.follows = function () {
    var k = key(), v = read(k);
    if (!v) { v = read('smort.follows.default') || DEFAULTS.slice(); try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
    return v;
  };
  SM.isFollowing = function (w) { w = SM.norm(w); return SM.follows().some(function (f) { return f.w === w; }); };
  SM.setFollow = function (w, name, on) {
    w = SM.norm(w); var list = SM.follows().filter(function (f) { return f.w !== w; });
    if (on) list.push({ w: w, name: name || null });
    try { localStorage.setItem(key(), JSON.stringify(list)); } catch (e) {}
    document.dispatchEvent(new CustomEvent('smort:follows'));
    return list;
  };
  SM.toggleFollow = function (w, name) { var on = !SM.isFollowing(w); SM.setFollow(w, name, on); return on; };
  SM.followAddrs = function () { return SM.follows().map(function (f) { return f.w; }); };
  SM.followPm = function () { return SM.followAddrs().filter(function (w) { return !SM.isSol(w); }); };
  SM.followSol = function () { return SM.followAddrs().filter(SM.isSol); };
  // first visit: also follow the top 5 Solana (Jupiter) traders this week
  SM.seedSol = function () {
    if (read('smort.solseeded')) return Promise.resolve(false);
    return SM.api('sol-lb?period=all_time&limit=100').then(function (d) {
      var k = key(), list = SM.follows();
      (d.rows || []).filter(function (r) { return r.n >= 20 && r.wr >= 55; }).slice(0, 5).forEach(function (r) { if (!list.some(function (f) { return f.w === r.w; })) list.push({ w: r.w, name: null }); });
      try { localStorage.setItem(k, JSON.stringify(list)); localStorage.setItem('smort.solseeded', '1'); } catch (e) {}
      document.dispatchEvent(new CustomEvent('smort:follows'));
      return true;
    }).catch(function () { return false; });
  };
  SM.solIndex = function () { return SM.api('sol-index').catch(function () { return { markets: {}, events: {} }; }); };

  /* ---------- bookmarks / hidden ---------- */
  SM.store = function (name) {
    var k = 'smort.' + name;
    return {
      all: function () { return read(k) || {}; },
      has: function (id) { return !!(read(k) || {})[id]; },
      toggle: function (id) { var v = read(k) || {}; if (v[id]) delete v[id]; else v[id] = 1; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} return !!v[id]; }
    };
  };

  /* ---------- formatters ---------- */
  SM.money = function (v, sign) {
    if (v == null || isNaN(v)) return '—';
    var a = Math.abs(v), s = v < 0 ? '−' : (sign ? '+' : '');
    var t = a >= 1e9 ? (a / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M' : a >= 1e3 ? (a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K' : a.toFixed(a >= 100 ? 0 : a >= 1 ? 0 : 2);
    return s + '$' + t;
  };
  SM.pnlColor = function (v) { return v < 0 ? '#FF8BA0' : '#14F195'; };
  SM.cents = function (p) { if (p == null) return '—'; var c = p * 100; return (c < 1 ? c.toFixed(1) : c < 10 && c % 1 ? c.toFixed(1) : Math.round(c)) + '¢'; };
  SM.microCents = function (m) { return m == null ? '—' : SM.cents(Number(m) / 1e6); };
  SM.ago = function (ts) {
    var s = Math.max(0, Date.now() / 1000 - ts);
    return s < 60 ? Math.round(s) + 's' : s < 3600 ? Math.round(s / 60) + 'm' : s < 86400 ? Math.round(s / 3600) + 'h' : Math.round(s / 86400) + 'd';
  };
  SM.date = function (ts, opt) { return ts ? new Date(ts * 1000).toLocaleDateString('en-US', Object.assign({ month: 'short', day: 'numeric', timeZone: 'America/New_York' }, opt || {})).toUpperCase() : '—'; };
  SM.short = function (w) { return w ? w.slice(0, 6) + '…' + w.slice(-4) : ''; };
  SM.name = function (n, w) {
    if (!n || /^0x[0-9a-f]{40}(-\d+)?$/i.test(n)) return SM.short(w || (n || '').slice(0, 42));
    return n.length > 22 ? n.slice(0, 20) + '…' : n;
  };
  SM.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  /* ---------- avatars (real Polymarket image, else deterministic identicon) ---------- */
  var COLORS = ['#7C5CFF', '#14F195', '#FF5C7A', '#FFB547', '#3BA7FF', '#E35DFF', '#00D1C1', '#FF7A45'];
  SM.avatar = function (img, w, name) {
    if (img) return img;
    if (SM.isSol(w)) { var hs = 0; for (var j = 0; j < w.length; j++) hs = (hs * 31 + w.charCodeAt(j)) >>> 0; return '/avatars/a' + String(hs % 24).padStart(2, '0') + '.png'; }
    var h = 0, s = (w || name || '?'); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    var c1 = COLORS[h % COLORS.length], c2 = COLORS[(h >> 3) % COLORS.length];
    var ch = (name && !/^0x/i.test(name) ? name[0] : (w || '?').slice(2, 3)).toUpperCase();
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><text x="32" y="42" font-family="Arial,sans-serif" font-weight="700" font-size="28" text-anchor="middle" fill="#0A0A0F">' + SM.esc(ch) + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  };
  // broken remote images -> identicon
  document.addEventListener('error', function (e) {
    var t = e.target; if (t && t.tagName === 'IMG' && !t.dataset.fb) { t.dataset.fb = 1; t.src = SM.avatar('', t.getAttribute('data-w') || t.src, ''); }
  }, true);

  /* ---------- sparkline paths ---------- */
  SM.spark = function (vals, W, H) {
    W = W || 300; H = H || 90;
    if (!vals || vals.length < 2) return { line: 'M0 ' + H / 2 + ' L' + W + ' ' + H / 2, area: 'M0 ' + H / 2 + ' L' + W + ' ' + H / 2 + ' L' + W + ' ' + H + ' L0 ' + H + ' Z' };
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), r = mx - mn || 1;
    var pts = vals.map(function (v, i) { return [(i / (vals.length - 1) * W).toFixed(1), (H - 6 - (v - mn) / r * (H - 12)).toFixed(1)]; });
    var line = 'M' + pts.map(function (p) { return p[0] + ' ' + p[1]; }).join(' L');
    return { line: line, area: line + ' L' + W + ' ' + H + ' L0 ' + H + ' Z' };
  };

  /* ---------- keep focus in inputs across dc-lite re-renders ---------- */
  var focusSel = null, caret = 0;
  document.addEventListener('focusin', function (e) { var k = e.target.getAttribute && e.target.getAttribute('data-keep'); if (k) focusSel = '[data-keep="' + k + '"]'; });
  document.addEventListener('input', function (e) { if (e.target.getAttribute && e.target.getAttribute('data-keep')) caret = e.target.selectionStart; });
  document.addEventListener('dc:render', function () {
    if (!focusSel) return; var el = document.querySelector(focusSel);
    if (el && document.activeElement !== el) { el.focus(); try { el.setSelectionRange(caret, caret); } catch (e) {} }
  });
  document.addEventListener('focusout', function (e) { setTimeout(function () { if (!document.activeElement || !document.activeElement.getAttribute('data-keep')) focusSel = null; }, 0); });

  /* ---------- battle card (shared by Home + Markets) ---------- */
  var PB = [[20, 24, 62], [0, 2, 36], [0, 66, 40], [78, 6, 34], [80, 52, 44], [54, 82, 30], [40, 0, 26]];
  SM.cluster = function (people, ring, right, P) {
    P = P || PB;
    return people.slice(0, P.length).map(function (x, i) {
      var p = P[i];
      return { img: SM.avatar(x.img, x.w, x.name), w: x.w,
        style: (right ? 'right:' : 'left:') + p[0] + 'px; top:' + p[1] + 'px; width:' + p[2] + 'px; height:' + p[2] + 'px; z-index:' + (i === 0 ? 3 : 1) + '; box-shadow:0 0 0 2px #0A0A0F, 0 0 0 3.5px ' + ring + (i === 0 ? ', 0 0 14px ' + ring : '') };
    });
  };
  SM.battleCard = function (e, comp, bm) {
    var m = e.main, s = e.smart || { yes: [], no: [], yesN: 0, noN: 0, yesUsd: 0, noUsd: 0 };
    var tot = s.yesUsd + s.noUsd, pct = tot > 0 ? Math.round(s.yesUsd / tot * 100) : Math.round(m.yes / 1e4);
    var tr = function (n) { return n + (n === 1 ? ' trader' : ' traders'); };
    var title = e.title;
    if (m.title && !/^(yes|no)$/i.test(m.title) && m.title !== e.title) title = e.title.indexOf('...') >= 0 ? e.title.replace(/\.\.\.\s*\?/, ' ' + m.title + '?').replace('...', ' ' + m.title) : e.title + ' · ' + m.title;
    var saved = bm.has(e.eventId);
    var lead = m.yes >= m.no;
    return {
      id: e.eventId, img: m.img || e.img || SM.avatar('', e.eventId, e.title), href: 'battle.html?m=' + encodeURIComponent(m.id), cat: (e.cat || '').toUpperCase(), catName: e.cat, ends: SM.date(m.close), title: title,
      yesN: s.yesN, noN: s.noN, ay: SM.microCents(m.yes), an: SM.microCents(m.no), now: SM.money(Number(e.vol) / 1e6), nowColor: '#fff',
      yesUsd: SM.money(s.yesUsd) + ' · ' + tr(s.yesN), noUsd: tr(s.noN) + ' · ' + SM.money(s.noUsd),
      yesPct: pct + '%', noPct: (100 - pct) + '%',
      arena: 'rgba(20,241,149,' + (0.06 + pct / 400).toFixed(2) + ') 0%, rgba(20,241,149,.02) 46%, rgba(255,92,122,.02) 54%, rgba(255,92,122,' + (0.06 + (100 - pct) / 400).toFixed(2) + ') 100%',
      saved: saved, saveColor: saved ? '#000' : '#8B95A1', saveBg: saved ? '#fff' : 'transparent',
      toggle: function () { bm.toggle(e.eventId); comp.forceUpdate(); },
      yes: SM.cluster(s.yes, '#14F195', false), no: SM.cluster(s.no, '#FF5C7A', true),
      _vol: Number(e.vol) || 0, _smart: tot, _cons: tot > 0 ? Math.abs(s.yesUsd - s.noUsd) / tot * Math.min(1, (s.yesN + s.noN) / 4) : 0, _close: m.close || 9e12, _lead: lead
    };
  };
})();
