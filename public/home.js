class Component extends DCLogic {
  constructor(p) { super(p); this.state = { period: 'week', lb: {}, feed: null, events: null, err: null }; }
  componentDidMount() {
    this.loadLb('week'); this.loadLb('all');
    this.loadFeed();
    setInterval(() => { if (!document.hidden) this.loadFeed(); }, 45000);
    SM.api('markets?n=24&sort=volume').then((d) => this.setState({ events: d.events })).catch((e) => this.setState({ err: e.message }));
    document.addEventListener('smort:follows', () => { this.loadFeed(); this.forceUpdate(); });
    if (window.SmortWallet) SmortWallet.onChange(() => { this.loadFeed(); this.forceUpdate(); });
  }
  loadLb(p) { SM.api('lb?sort=pnl&limit=30&period=' + (p === 'week' ? 'weekly' : 'all_time')).then((d) => this.setState({ lb: Object.assign({}, this.state.lb, { [p]: d.rows }) })).catch(() => {}); }
  loadFeed() { SM.api('feed?w=' + SM.followAddrs().join(',')).then((d) => this.setState({ feed: d.trades })).catch(() => this.setState({ feed: [] })); }
  renderVals() {
    const st = this.state, week = st.period === 'week';
    const rows = st.lb[st.period] || [];
    const aura = rows.slice(0, 12).map((r) => {
      const on = SM.isFollowing(r.w);
      return { rank: r.rank, w: r.w, name: SM.name(r.name, r.w), img: SM.avatar(r.img, r.w, r.name), href: 'trader.html?w=' + r.w,
        sub: (r.n ? r.wr.toFixed(0) + '% win · ' + r.n + ' predictions' : SM.money(r.vol) + ' volume'), pnl: SM.money(r.pnl, true), pnlColor: SM.pnlColor(r.pnl),
        flabel: on ? 'Following' : 'Follow', fstyle: on ? 'background:#fff; color:#000; border:1px solid #fff' : 'background:rgba(255,255,255,.06); color:#fff; border:1px solid rgba(255,255,255,.16)',
        follow: () => { SM.toggleFollow(r.w, r.name); } };
    });
    // live Solana buys on Jupiter, grouped by market + side; top traders and people you follow first
    const fol = new Set(SM.followAddrs()), groups = {};
    (st.feed || []).filter((t) => t.action === 'buy').forEach((t) => {
      const k = t.mid + '|' + t.side;
      const g = groups[k] || (groups[k] = { title: t.title + (t.market && !/^(yes|no)$/i.test(t.market) && t.market !== t.title ? ' · ' + t.market : ''), side: t.side, mid: t.mid, usd: 0, px: 0, ts: 0, who: {}, top: 0 });
      g.usd += t.usd || 0; g.px = t.price; g.ts = Math.max(g.ts, t.ts); g.who[t.w] = t; if (t.smart || fol.has(t.w)) g.top++;
    });
    const buys = Object.values(groups).sort((a, b) => (b.top - a.top) || (b.usd - a.usd)).slice(0, 12).map((g) => {
      const who = Object.values(g.who); const yes = g.side === 'yes';
      return { side: yes ? 'YES' : 'NO', price: SM.cents(g.px), ago: SM.ago(g.ts), title: g.title, amt: SM.money(g.usd),
        href: 'battle.html?m=' + encodeURIComponent(g.mid),
        sideStyle: yes ? 'background:rgba(20,241,149,.14); color:#14F195' : 'background:rgba(255,92,122,.14); color:#FF8BA0',
        n: g.top ? g.top + (g.top === 1 ? ' top trader / followed' : ' top traders / followed') : who.length + (who.length === 1 ? ' Solana wallet' : ' Solana wallets'),
        avs: who.slice(0, 4).map((t) => ({ img: SM.avatar('', t.w, ''), w: t.w, name: SM.short(t.w) })) };
    });
    const bm = SM.store('bookmarks');
    const sm = (e) => e.smart.yesUsd + e.smart.noUsd;
    const pool = (st.events || []).filter((e) => e.smart && e.smart.yesN + e.smart.noN > 0 && e.main.yes >= 20000 && e.main.yes <= 980000);
    const battles = (pool.length ? pool.sort((a, b) => sm(b) - sm(a)) : (st.events || []).slice()).slice(0, 3).map((e) => SM.battleCard(e, this, bm));
    const on = 'background:#fff; color:#000', off = 'background:transparent; color:#C9C3D9';
    const status = st.err ? 'Could not load markets: ' + st.err
      : 'All data from the Jupiter Prediction API: Top Aura = Jupiter PnL leaderboard; SMORT Buy = live Jupiter buys plus fills by wallets you follow; battles = markets where top Jupiter traders hold open positions (prices, volume and holders from Jupiter).';
    return {
      aura: aura.concat(aura), buys: buys.length > 3 ? buys.concat(buys) : buys, battles, followCount: SM.follows().length,
      auraLabel: week ? 'This Week' : 'All Time', weekStyle: week ? on : off, allStyle: week ? off : on,
      setWeek: () => this.setState({ period: 'week' }), setAll: () => this.setState({ period: 'all' }), status
    };
  }
}
DC.mount(Component);
