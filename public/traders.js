class Component extends DCLogic {
  constructor(p) { super(p); this.state = { tab: 'follow', period: 'month', cards: {}, lb: {}, sol: {}, q: '', results: null, searching: false, err: null }; }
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
  renderVals() {
    const st = this.state, week = st.period === 'week', follow = st.tab === 'follow';
    const fl = SM.follows();
    let list;
    if (follow) list = fl.map((f, i) => this.card(f.w, f.name, i, true)).sort((a, b) => b.sort - a.sort);
    else list = (st.sol[week ? 'weekly' : 'monthly'] || []).filter((r) => r.n >= 2).slice(0, 30).map((r, i) => this.card(r.w, null, i, false));
    list.forEach((r, i) => { r.rank = String(i + 1).padStart(2, '0'); });
    const res = st.results || [];
    const on = 'background:#fff; color:#000', off = 'background:transparent; color:#C9C3D9';
    return {
      list, followCount: fl.length, empty: follow && fl.length === 0, showWhy: !follow,
      whyLabel: '◎ Jupiter Prediction (Solana) ' + (week ? 'weekly' : 'monthly') + ' PnL leaderboard · wallets with 2+ predictions',
      eyebrow: follow ? fl.length + ' TRADERS YOU FOLLOW · SORTED BY ' + (week ? 'WEEKLY' : 'MONTHLY') + ' PNL' : '◎ SOLANA TOP ' + (week ? 'WEEKLY' : 'MONTHLY') + ' PNL ON JUPITER',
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
    };
  }
}
DC.mount(Component);
