class Component extends DCLogic {
  constructor(p) { super(p); this.state = { period: 'week', lb: {}, feed: null, events: null, err: null }; }
  componentDidMount() {
    this.loadLb('week'); this.loadLb('all');
    this.loadFeed();
    SM.api('markets?n=24&sort=volume').then((d) => this.setState({ events: d.events })).catch((e) => this.setState({ err: e.message }));
    document.addEventListener('smort:follows', () => { this.loadFeed(); this.forceUpdate(); });
    if (window.SmortWallet) SmortWallet.onChange(() => { this.loadFeed(); this.forceUpdate(); });
  }
  loadLb(p) { SM.api('leaderboard?period=' + p + '&limit=20').then((d) => this.setState({ lb: Object.assign({}, this.state.lb, { [p]: d.rows }) })).catch(() => {}); }
  loadFeed() { const ws = SM.followAddrs(); if (!ws.length) return this.setState({ feed: [] }); SM.api('feed?per=15&w=' + ws.join(',')).then((d) => this.setState({ feed: d.trades })).catch(() => this.setState({ feed: [] })); }
  renderVals() {
    const st = this.state, week = st.period === 'week';
    const rows = st.lb[st.period] || [];
    const aura = rows.slice(0, 12).map((r) => {
      const on = SM.isFollowing(r.w);
      return { rank: r.rank, w: r.w, name: SM.name(r.name, r.w), img: SM.avatar(r.img, r.w, r.name), href: 'trader.html?w=' + r.w,
        sub: SM.money(r.vol) + ' volume', pnl: SM.money(r.pnl, true), pnlColor: SM.pnlColor(r.pnl),
        flabel: on ? 'Following' : 'Follow', fstyle: on ? 'background:#fff; color:#000; border:1px solid #fff' : 'background:rgba(255,255,255,.06); color:#fff; border:1px solid rgba(255,255,255,.16)',
        follow: () => { SM.toggleFollow(r.w, r.name); } };
    });
    // following feed: group recent BUYs of followed traders by market+outcome
    const groups = {};
    (st.feed || []).filter((t) => t.side === 'BUY').forEach((t) => {
      const k = t.cond + '|' + t.outcome;
      const g = groups[k] || (groups[k] = { title: t.title, outcome: t.outcome, slug: t.slug, usd: 0, sh: 0, ts: 0, who: {} });
      g.usd += t.usd; g.sh += t.size; g.ts = Math.max(g.ts, t.ts); g.who[t.w] = t;
    });
    const buys = Object.values(groups).filter((g) => g.usd >= 100).sort((a, b) => b.ts - a.ts).slice(0, 12).map((g) => {
      const who = Object.values(g.who); const yes = !/^no$/i.test(g.outcome);
      return { side: (g.outcome || '').toUpperCase().slice(0, 14), price: SM.cents(g.usd / g.sh), ago: SM.ago(g.ts), title: g.title, amt: SM.money(g.usd),
        href: 'https://polymarket.com/event/' + g.slug,
        sideStyle: yes ? 'background:rgba(20,241,149,.14); color:#14F195' : 'background:rgba(255,92,122,.14); color:#FF8BA0',
        n: who.length === 1 ? SM.name(who[0].name, who[0].w) : who.length + ' traders you follow',
        avs: who.slice(0, 4).map((t) => ({ img: SM.avatar(t.img, t.w, t.name), w: t.w, name: SM.name(t.name, t.w) })) };
    });
    const bm = SM.store('bookmarks');
    const battles = (st.events || []).filter((e) => e.smart && e.smart.yesN > 0 && e.smart.noN > 0 && e.main.yes >= 50000 && e.main.yes <= 950000)
      .sort((a, b) => (b.smart.yesUsd + b.smart.noUsd) - (a.smart.yesUsd + a.smart.noUsd)).slice(0, 3).map((e) => SM.battleCard(e, this, bm));
    const on = 'background:#fff; color:#000', off = 'background:transparent; color:#C9C3D9';
    const status = st.err ? 'Could not load markets: ' + st.err
      : 'Live data: markets and prices from the Jupiter Prediction API; traders, holders and trades from Polymarket public data. Smart traders = top 1,000 all-time PnL on Polymarket.';
    return {
      aura: aura.concat(aura), buys: buys.length > 3 ? buys.concat(buys) : buys, battles, followCount: SM.follows().length,
      auraLabel: week ? 'This Week' : 'All Time', weekStyle: week ? on : off, allStyle: week ? off : on,
      setWeek: () => this.setState({ period: 'week' }), setAll: () => this.setState({ period: 'all' }), status
    };
  }
}
DC.mount(Component);
