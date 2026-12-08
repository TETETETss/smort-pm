const CATS = [['All', 'all'], ['Politics', 'politics'], ['Crypto', 'crypto'], ['Sports', 'sports'], ['Economics', 'economics'], ['Finance', 'finance'], ['Tech', 'tech'], ['Culture', 'culture'], ['Esports', 'esports'], ['Climate & Science', 'climate & science'], ['Mentions', 'mentions']];
const SORTS = ['Volume', 'Smart $', 'Consensus', 'Closing soon'];
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { filter: 'Volume', tab: 'all', cat: 'all', showHidden: false, q: '', data: {}, feed: null, err: null }; }
  componentDidMount() {
    this.load('all'); this.loadFeed(); SM.seedSol();
    document.addEventListener('smort:follows', () => this.loadFeed());
    if (window.SmortWallet) SmortWallet.onChange(() => this.loadFeed());
    setInterval(() => { if (!document.hidden) { this.load(this.state.cat, true); this.loadFeed(); } }, 90000);
  }
  load(cat, quiet) {
    SM.api('markets?n=48&sort=volume&cat=' + encodeURIComponent(cat))
      .then((d) => this.setState({ data: Object.assign({}, this.state.data, { [cat]: d.events }), err: null }))
      .catch((e) => { if (!quiet) this.setState({ err: e.message }); });
  }
  loadFeed() {
    const pm = SM.followPm(), sol = SM.followSol();
    const a = pm.length ? SM.api('feed?per=6&w=' + pm.join(',')).then((d) => d.trades).catch(() => []) : Promise.resolve([]);
    const b = sol.length ? SM.api('sol-feed?w=' + sol.join(',')).then((d) => d.trades.filter((t) => sol.indexOf(t.w) >= 0)).catch(() => []) : Promise.resolve([]);
    Promise.all([a, b]).then(([x, y]) => this.setState({ feed: x.concat(y).sort((p, q) => q.ts - p.ts) }));
  }
  renderVals() {
    const st = this.state, bm = SM.store('bookmarks'), hid = SM.store('hidden');
    const evs = st.data[st.cat];
    let cards = (evs || []).map((e) => {
      const c = SM.battleCard(e, this, bm), h = hid.has(e.eventId);
      return Object.assign(c, { hidden: h, hideLabel: h ? 'Unhide' : 'Hide', hideToggle: () => { hid.toggle(e.eventId); this.forceUpdate(); } });
    });
    const total = cards.length, savedCount = cards.filter((c) => c.saved).length;
    if (st.tab === 'saved') cards = cards.filter((c) => c.saved);
    const q = st.q.trim().toLowerCase(); if (q) cards = cards.filter((c) => c.title.toLowerCase().includes(q));
    const hiddenCount = cards.filter((c) => c.hidden).length;
    cards = cards.filter((c) => st.showHidden ? c.hidden : !c.hidden);
    const sorter = { 'Volume': (a, b) => b._vol - a._vol, 'Smart $': (a, b) => b._smart - a._smart, 'Consensus': (a, b) => b._cons - a._cons, 'Closing soon': (a, b) => a._close - b._close }[st.filter];
    cards.sort(sorter);
    const chips = CATS.map(([label, id]) => ({ label, style: !st.showHidden && st.cat === id ? 'background:#fff; color:#000; border:1px solid #fff' : 'background:transparent; color:#E8ECE4; border:1px solid rgba(255,255,255,.14)',
      pick: () => { this.setState({ cat: id, showHidden: false }); if (!st.data[id]) this.load(id); } }));
    const perW = {}; const trades = (st.feed || []).filter((t) => (perW[t.w] = (perW[t.w] || 0) + 1) <= 2).slice(0, 14).map((t) => {
      const sol = t.chain === 'sol';
      const buy = sol ? t.action === 'buy' : t.side === 'BUY', yes = sol ? t.side === 'yes' : !/^no$/i.test(t.outcome);
      const side = sol ? (t.market && !/^(yes|no)$/i.test(t.market) ? (yes ? '' : 'NO ') + t.market : (yes ? 'YES' : 'NO')) : (t.outcome || '');
      return { w: t.w, name: (sol ? '◎ ' : '') + SM.name(t.name, t.w), href: 'trader.html?w=' + t.w, market: t.title, side: side.toUpperCase().slice(0, 12), px: SM.cents(t.price), amt: SM.money(t.usd), ago: SM.ago(t.ts), img: SM.avatar(t.img && !sol ? t.img : '', t.w, t.name),
        sideStyle: yes ? 'background:rgba(20,241,149,.14); color:#14F195' : 'background:rgba(255,92,122,.14); color:#FF8BA0',
        with: (buy ? 'bought' : 'sold') + (sol ? ' on Jupiter' : ''), withColor: buy ? '#8B95A1' : '#FFB547' };
    });
    const on = 'background:#fff; color:#000', off = 'background:transparent; color:#8B95A1';
    const loading = !evs && !st.err;
    return {
      cards, trades, chips, q: st.q,
      onSearch: (e) => this.setState({ q: e.target.value }),
      shownLabel: loading ? 'Loading live markets from Jupiter…' : cards.length + ' battles · ' + (st.cat === 'all' ? 'all categories' : st.cat) + ' · sorted by ' + st.filter.toLowerCase(),
      hiddenStyle: st.showHidden ? 'background:#fff; color:#000; border:1px solid #fff' : 'background:transparent; color:#E8ECE4; border:1px dashed rgba(255,255,255,.22)',
      hiddenLabel: st.showHidden ? 'Back to markets' : 'Show hidden (' + hiddenCount + ')', toggleHidden: () => this.setState({ showHidden: !st.showHidden }),
      allCount: total, savedCount,
      filters: SORTS.map((l) => ({ label: l, style: st.filter === l ? 'background:#fff; color:#000' : 'background:transparent; color:#C9C3D9', pick: () => this.setState({ filter: l }) })),
      allTab: st.tab === 'all' ? on : off, savedTab: st.tab === 'saved' ? on : off,
      tabAll: () => this.setState({ tab: 'all' }), tabSaved: () => this.setState({ tab: 'saved' }),
      status: st.err ? 'Could not load markets: ' + st.err : 'Live: top Jupiter prediction markets by volume (Polymarket liquidity). Smart = holders in the top 1,000 all-time PnL on Polymarket; avatars are their real profiles. Sidebar = latest trades by traders you follow.'
    };
  }
}
DC.mount(Component);
