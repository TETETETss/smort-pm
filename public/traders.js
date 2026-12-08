class Component extends DCLogic {
  constructor(p) { super(p); this.state = { dHidOpen: false, dN: 30, tab: 'follow', period: 'month', cards: {}, lb: {}, sol: {}, q: '', results: null, searching: false, err: null }; }
  componentDidMount() {
    ['weekly', 'monthly', 'all_time'].forEach((p) => SM.api('sol-lb?period=' + p + '&limit=100').then((d) => this.setState({ sol: Object.assign({}, this.state.sol, { [p]: d.rows }) })).catch(() => {}));
    SM.seedSol(); this.loadFollow(); this.loadLb('month');
    document.addEventListener('smort:follows', () => { this.loadFollow(); });
    if (window.SmortWallet) SmortWallet.onChange(() => this.loadFollow());
  }
  loadCards(ws) {
    const need = ws.filter((w) => !this.state.cards[w]);
    for (let i = 0; i < need.length; i += 10) {
      SM.api('cards?w=' + need.slice(i, i + 10).join(',')).then((d) => {
        const c = Object.assign({}, this.state.cards); d.cards.forEach((x) => { c[x.w] = x; }); this.setState({ cards: c });
      }).catch((e) => this.setState({ err: e.message }));
    }
    this.forceUpdate();
  }
  loadFollow() { this.loadCards(SM.followPm()); }
  loadLb(p) { this.forceUpdate(); }
  solCard(w) {
    const S = this.state.sol, f = (k) => (S[k] || []).find((r) => r.w === w);
    const wk = f('weekly'), mo = f('monthly'), al = f('all_time'), any = al || mo || wk;
    if (!S.weekly && !S.monthly) return {};
    return { sol: true, name: null, img: '', all: al ? al.pnl : null, week: wk ? wk.pnl : null, month: mo ? mo.pnl : null, curve: [0, 0], vol: any ? any.vol : null, rankAll: al ? al.rank : null,
      n: any ? any.n : null, wr: any ? any.wr : null };
  }
  search(e) {
    if (e && e.preventDefault) e.preventDefault();
    const q = this.state.q.trim(); if (!q) return;
    this.setState({ searching: true, results: [] });
    SM.api('search?q=' + encodeURIComponent(q)).then((d) => this.setState({ results: d.results, searching: false })).catch((err) => this.setState({ results: [], searching: false, err: err.message }));
  }
  card(w, nameHint, i, inFollowTab) {
    const c = SM.isSol(w) ? this.solCard(w) : (this.state.cards[w] || {}), week = this.state.period === 'week';
    const on = SM.isFollowing(w), p = week ? c.week : c.month;
    const sp = SM.spark(c.curve || []);
    const up = (c.all || 0) >= 0;
    return Object.assign({
      w, rank: String(i + 1).padStart(2, '0'), name: SM.name(c.name || nameHint, w), addr: SM.short(w), img: SM.avatar(c.img, w, c.name || nameHint), href: 'trader.html?w=' + w,
      p: c.curve ? SM.money(p, true) : '…', pColor: SM.pnlColor(p || 0), all: c.curve ? SM.money(c.all, true) : '…', allColor: SM.pnlColor(c.all || 0),
      stroke: up ? '#14F195' : '#FF5C7A', fill: up ? 'rgba(20,241,149,.12)' : 'rgba(255,92,122,.12)',
      foot: c.error ? 'Could not load' : c.sol ? '◎ Solana · ' + (c.n ? Math.round(c.wr) + '% win · ' + c.n + ' predictions' : (c.rankAll ? 'Jupiter rank #' + c.rankAll : 'Jupiter trader')) : c.curve ? (c.rankAll ? 'Rank #' + c.rankAll.toLocaleString() + ' all-time' : 'Unranked') + ' · ' + (c.vol ? SM.money(c.vol) + ' vol' : (c.days || 0) + ' days') : 'Loading…',
      followLabel: on ? (inFollowTab ? 'Unfollow' : 'Following') : 'Follow',
      followStyle: on ? (inFollowTab ? 'background:transparent; color:#FF8BA0; border:1px solid rgba(255,92,122,.45)' : 'background:#fff; color:#000; border:1px solid #fff') : 'background:transparent; color:#fff; border:1px solid rgba(255,255,255,.22)',
      toggle: () => { SM.toggleFollow(w, c.name || nameHint); this.forceUpdate(); },
      sort: p == null ? -1e15 : p
    }, sp);
  }
  dPref(k, d) { try { const v = localStorage.getItem('smort.disc.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  dSet(k, v) { try { localStorage.setItem('smort.disc.' + k, JSON.stringify(v)); } catch (e) {} this.setState({ dN: 30 }); }
  discover() {
    const S = this.state.sol, all = S.all_time || [], mo = new Map((S.monthly || []).map((r) => [r.w, r])), wk = new Map((S.weekly || []).map((r) => [r.w, r]));
    const P = (k, d) => this.dPref(k, d), min = P('min', 5000), wr = P('wr', 0), np = P('np', 5), sort = P('sort', 'pnl'), hideF = P('hideF', false), bucket = P('bucket', null), catV = P('catV', null);
    const hid = P('hid', {}), cats = P('cats', {});
    const on = 'background:#fff; color:#000; border-color:#fff', off = '';
    const opt = (k, cur, v, l) => ({ label: l, style: v === cur ? on : off, click: () => this.dSet(k, v) });
    const rows = all.map((r) => { const m = mo.get(r.w), w = wk.get(r.w);
      return { w: r.w, pnl: r.pnl, rank: r.rank, vol: r.vol, n: r.n, wins: r.wins, losses: r.losses, wr: r.wr, roi: r.vol > 0 ? r.pnl / r.vol : null,
        p30: m ? m.pnl : null, p7: w ? w.pnl : null, mRank: m ? m.rank : null }; });
    const BK = [['Under $10K', (x) => x.pnl < 1e4], ['Over $10K', (x) => x.pnl >= 1e4], ['Over $25K', (x) => x.pnl >= 25e3], ['Over $50K', (x) => x.pnl >= 5e4]];
    const base = rows.filter((x) => !hid[x.w] && x.wr >= wr && x.n >= np && (!hideF || !SM.isFollowing(x.w)));
    let L = base.filter((x) => (bucket == null ? x.pnl >= min : BK[bucket][1](x)) && (!catV || cats[x.w] === catV));
    const sk = { pnl: (x) => x.pnl, p30: (x) => (x.p30 == null ? -1e12 : x.p30), wr: (x) => x.wr * 1e6 + x.n, roi: (x) => (x.roi == null ? -1 : x.roi) }[sort] || ((x) => x.pnl);
    L.sort((a, b) => sk(b) - sk(a));
    const CATS = ['Sports', 'Crypto', 'Potential'];
    const pct = (v) => (v == null ? '—' : Math.round(v * 100) + '%');
    const dList = L.slice(0, this.state.dN).map((x, i) => { const f = SM.isFollowing(x.w), dec = x.wins + x.losses || 1;
      return { w: x.w, rank: i + 1, name: SM.name(null, x.w), addr: SM.short(x.w), img: SM.avatar('', x.w, null), href: 'trader.html?w=' + x.w,
        followLabel: f ? 'Following' : 'Follow', followStyle: f ? 'background:#fff; color:#000; border:1px solid #fff' : 'background:transparent; color:#fff; border:1px solid rgba(255,255,255,.22)',
        toggle: () => { SM.toggleFollow(x.w, null); this.forceUpdate(); },
        hide: () => { const h = P('hid', {}); h[x.w] = SM.name(null, x.w); this.dSet('hid', h); },
        cats: CATS.map((c) => ({ label: c, style: cats[x.w] === c ? on : off, click: () => { const m = P('cats', {}); if (m[x.w] === c) delete m[x.w]; else m[x.w] = c; this.dSet('cats', m); } })),
        stats: [['ALL-TIME', SM.money(x.pnl, true), SM.pnlColor(x.pnl)], ['30 DAYS', x.p30 == null ? '—' : SM.money(x.p30, true), x.p30 == null ? '#8B95A1' : SM.pnlColor(x.p30)],
          ['WIN RATE', Math.round(x.wr) + '%', '#fff'], ['ROI', x.roi == null ? '—' : (x.roi >= 0 ? '+' : '') + pct(x.roi), x.roi == null ? '#8B95A1' : SM.pnlColor(x.roi)]]
          .map(([label, value, color], j) => ({ label, value, color, pad: j ? '14px' : '0', bl: j ? 'border-left:1px solid rgba(255,255,255,.08)' : '' })),
        wins: x.wins, losses: x.losses, wPct: (x.wins / dec * 100).toFixed(1), lPct: (x.losses / dec * 100).toFixed(1),
        mini: [['7 DAYS', x.p7 == null ? '—' : SM.money(x.p7, true), x.p7 == null ? '#8B95A1' : SM.pnlColor(x.p7)], ['VOLUME', SM.money(x.vol), '#fff'], ['AVG / PREDICTION', x.n ? SM.money(x.pnl / x.n, true) : '—', SM.pnlColor(x.pnl)]]
          .map(([label, value, color]) => ({ label, value, color })),
        f1: x.n + ' prediction' + (x.n === 1 ? '' : 's'), f2: 'Jupiter rank #' + x.rank, f3: x.mRank ? '#' + x.mRank + ' this month' : 'not top 100 this month' }; });
    const hk = Object.keys(hid);
    return {
      dLead: '◎ Jupiter Prediction · ' + all.length + ' top traders by all-time realized PnL · click a trader to see their bets',
      dGroups: [{ label: 'MIN ALL-TIME PROFIT', opts: [[5000, '$5K'], [10000, '$10K'], [25000, '$25K'], [50000, '$50K']].map(([v, l]) => opt('min', min, v, l)) },
        { label: 'MIN WIN RATE', opts: [[0, 'Any'], [50, '50%'], [60, '60%'], [70, '70%']].map(([v, l]) => opt('wr', wr, v, l)) },
        { label: 'MIN PREDICTIONS', opts: [[1, 'Any'], [5, '5'], [20, '20'], [50, '50']].map(([v, l]) => opt('np', np, v, l)) },
        { label: 'SORT', opts: [['pnl', 'Profit'], ['p30', '30d profit'], ['wr', 'Win rate'], ['roi', 'ROI']].map(([v, l]) => opt('sort', sort, v, l)) }],
      dHideF: () => this.dSet('hideF', !hideF), dHideFStyle: hideF ? 'color:#fff; border-color:rgba(255,255,255,.4)' : '', dHideFMark: hideF ? '✓' : '',
      dBuckets: BK.map(([l, f], i) => ({ label: l, n: base.filter(f).length, style: bucket === i ? on : off, click: () => this.dSet('bucket', bucket === i ? null : i) })),
      dCats: CATS.map((c) => ({ label: c, n: Object.values(cats).filter((v) => v === c).length, style: catV === c ? on : off, click: () => this.dSet('catV', catV === c ? null : c) })),
      dHidN: hk.length, dHidOpen: this.state.dHidOpen, dHidToggle: () => this.setState({ dHidOpen: !this.state.dHidOpen }),
      dHidRestoreAll: () => { if (confirm('Bring back all hidden traders?')) this.dSet('hid', {}); },
      dHid: hk.map((w) => ({ name: hid[w] === 1 ? SM.short(w) : hid[w], addr: SM.short(w), restore: () => { const h = P('hid', {}); delete h[w]; this.dSet('hid', h); } })),
      dList, dEmpty: !!all.length && !L.length, dEmptyMsg: 'No traders match these filters. Try a lower profit, win rate or prediction count.',
      dMore: L.length > this.state.dN, dShowMore: () => this.setState({ dN: this.state.dN + 30 })
    };
  }
  renderVals() {
    const st = this.state, week = st.period === 'week', follow = st.tab === 'follow';
    const fl = SM.follows();
    let list;
    if (follow) list = fl.map((f, i) => this.card(f.w, f.name, i, true)).sort((a, b) => b.sort - a.sort);
    else list = (st.sol[week ? 'weekly' : 'monthly'] || []).slice(0, 30).map((r, i) => this.card(r.w, null, i, false));
    list.forEach((r, i) => { r.rank = String(i + 1).padStart(2, '0'); });
    const res = st.results || [];
    const on = 'background:#fff; color:#000', off = 'background:transparent; color:#C9C3D9';
    return Object.assign(follow ? {} : this.discover(), {
      isFollow: follow, isTop: !follow,
      list, followCount: fl.length, empty: follow && fl.length === 0, showWhy: false,
      whyLabel: '◎ Jupiter Prediction (Solana) ' + (week ? 'weekly' : 'monthly') + ' PnL leaderboard · top 30 by realized PnL',
      eyebrow: follow ? fl.length + ' TRADERS YOU FOLLOW · SORTED BY ' + (week ? 'WEEKLY' : 'MONTHLY') + ' PNL' : '◎ JUPITER PREDICTION · ALL-TIME LEADERBOARD',
      periodLabel: week ? 'WEEKLY PNL' : 'MONTHLY PNL',
      followTab: follow ? on : off, topTab: follow ? off : on, weekStyle: week ? off : on, allStyle: week ? on : off,
      tabFollow: () => this.setState({ tab: 'follow' }), tabTop: () => { this.setState({ tab: 'top' }); this.loadLb(st.period); },
      setWeek: () => { this.setState({ period: 'month' }); if (!follow) this.loadLb('month'); },
      setAll: () => { this.setState({ period: 'week' }); if (!follow) this.loadLb('week'); },
      q: st.q, onQ: (e) => { this.state.q = e.target.value; }, doSearch: (e) => this.search(e),
      showResults: st.results !== null,
      resultsLabel: st.searching ? 'Searching…' : res.length ? res.length + ' result' + (res.length === 1 ? '' : 's') + ' for "' + st.q + '"' : 'No trader found for "' + st.q + '"',
      clearResults: () => this.setState({ results: null, q: '' }),
      results: res.map((r) => { const on2 = SM.isFollowing(r.w); return { w: r.w, name: SM.name(r.name, r.w), addr: r.w, img: SM.avatar(r.img, r.w, r.name), href: 'trader.html?w=' + r.w,
        followLabel: on2 ? 'Following' : 'Follow', followStyle: on2 ? 'background:#fff; color:#000; border:1px solid #fff' : 'background:transparent; color:#fff; border:1px solid rgba(255,255,255,.22)',
        toggle: () => { SM.toggleFollow(r.w, r.name); this.forceUpdate(); } }; }),
      status: st.err ? 'Some data failed to load: ' + st.err : 'Discover = Solana wallets on the Jupiter Prediction leaderboard (realized PnL). Polymarket traders you follow use Polymarket data. All-time PnL = Polymarket economic PnL (trading + rewards); monthly/weekly = change in that PnL over the last 30/7 days. Follows are saved in this browser' + (window.SmortWallet && SmortWallet.pubkey ? ' for wallet ' + SmortWallet.short(SmortWallet.pubkey) : '') + '.'
    });
  }
}
DC.mount(Component);
