const CATS = [['All', 'all'], ['Politics', 'politics'], ['Crypto', 'crypto'], ['Sports', 'sports'], ['Economics', 'economics'], ['Finance', 'finance'], ['Tech', 'tech'], ['Culture', 'culture'], ['Esports', 'esports'], ['Climate & Science', 'climate & science'], ['Mentions', 'mentions']];
const SORTS = ['Volume', 'Smart $', 'Consensus', 'Closing soon'];
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { filter: 'Volume', tab: 'all', cat: 'all', showHidden: false, q: '', data: {}, feed: null, err: null }; }
  componentDidMount() {
    this.load('all'); this.loadFeed();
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
    const ws = SM.followAddrs();
    (ws.length ? SM.api('feed?w=' + ws.join(',')).then((d) => d.trades.filter((t) => ws.indexOf(t.w) >= 0)).catch(() => []) : Promise.resolve([])).then((feed) => this.setState({ feed }));
  }
  searchJup(q) {
    clearTimeout(this.qt);
    if (q.trim().length < 3) return this.setState({ found: null });
    this.qt = setTimeout(() => SM.api('markets?q=' + encodeURIComponent(q.trim())).then((d) => { if (this.state.q === q) this.setState({ found: d.events }); }).catch(() => {}), 400);
  }
  renderVals() {
    const st = this.state, bm = SM.store('bookmarks'), hid = SM.store('hidden');
    const evs = st.q.trim().length >= 3 && st.found ? st.found : st.data[st.cat];
    let cards = (evs || []).map((e) => {
      const c = SM.battleCard(e, this, bm), h = hid.has(e.eventId);
      return Object.assign(c, { hidden: h, hideLabel: h ? 'Unhide' : 'Hide', hideToggle: () => { hid.toggle(e.eventId); this.forceUpdate(); } });
    });
    const total = cards.length, savedCount = cards.filter((c) => c.saved).length;
    if (st.tab === 'saved') cards = cards.filter((c) => c.saved);
    const q = st.q.trim().toLowerCase(); if (q && !(q.length >= 3 && st.found)) cards = cards.filter((c) => c.title.toLowerCase().includes(q));
    const hiddenCount = cards.filter((c) => c.hidden).length;
    cards = cards.filter((c) => st.showHidden ? c.hidden : !c.hidden);
    const sorter = { 'Volume': (a, b) => b._vol - a._vol, 'Smart $': (a, b) => b._smart - a._smart, 'Consensus': (a, b) => b._cons - a._cons, 'Closing soon': (a, b) => a._close - b._close }[st.filter];
    cards.sort(sorter);
    const chips = CATS.map(([label, id]) => ({ label, style: !st.showHidden && st.cat === id ? 'background:#fff; color:#000; border:1px solid #fff' : 'background:transparent; color:#E8ECE4; border:1px solid rgba(255,255,255,.14)',
      pick: () => { this.setState({ cat: id, showHidden: false }); if (!st.data[id]) this.load(id); } }));
    const perW = {}; const trades = (st.feed || []).filter((t) => (perW[t.w] = (perW[t.w] || 0) + 1) <= 2).slice(0, 14).map((t) => {
      const buy = t.action === 'buy', yes = t.side === 'yes';
      const side = t.market && !/^(yes|no)$/i.test(t.market) ? (yes ? '' : 'NO ') + t.market : (yes ? 'YES' : 'NO');
      return { w: t.w, name: SM.short(t.w), href: 'trader.html?w=' + t.w, market: t.title, side: side.toUpperCase().slice(0, 12), px: SM.cents(t.price), amt: SM.money(t.usd), ago: SM.ago(t.ts), img: SM.avatar('', t.w),
        sideStyle: yes ? 'background:rgba(20,241,149,.14); color:#14F195' : 'background:rgba(255,92,122,.14); color:#FF8BA0',
        with: (buy ? 'bought' : 'sold') + ' on Jupiter', withColor: buy ? '#8B95A1' : '#FFB547' };
    });
    const on = 'background:#fff; color:#000', off = 'background:transparent; color:#8B95A1';
    const loading = !evs && !st.err;
    return {
      cards, trades, chips, q: st.q,
      onSearch: (e) => { this.setState({ q: e.target.value }); this.searchJup(e.target.value); },
      shownLabel: loading ? 'Loading live markets from Jupiter…' : cards.length + ' battles · ' + (st.cat === 'all' ? 'all categories' : st.cat) + ' · sorted by ' + st.filter.toLowerCase(),
      hiddenStyle: st.showHidden ? 'background:#fff; color:#000; border:1px solid #fff' : 'background:transparent; color:#E8ECE4; border:1px dashed rgba(255,255,255,.22)',
      hiddenLabel: st.showHidden ? 'Back to markets' : 'Show hidden (' + hiddenCount + ')', toggleHidden: () => this.setState({ showHidden: !st.showHidden }),
      allCount: total, savedCount,
      filters: SORTS.map((l) => ({ label: l, style: st.filter === l ? 'background:#fff; color:#000' : 'background:transparent; color:#C9C3D9', pick: () => this.setState({ filter: l }) })),
      allTab: st.tab === 'all' ? on : off, savedTab: st.tab === 'saved' ? on : off,
      tabAll: () => this.setState({ tab: 'all' }), tabSaved: () => this.setState({ tab: 'saved' }),
      status: st.err ? 'Could not load markets: ' + st.err : 'Live from the Jupiter Prediction API: top markets by volume plus the markets top Jupiter traders hold. Smart = open positions of up to 45 top wallets on the Jupiter PnL leaderboards (weekly, monthly, all-time). Search queries Jupiter markets. Sidebar = latest Jupiter fills by traders you follow.'
    };
  }
}
DC.mount(Component);
