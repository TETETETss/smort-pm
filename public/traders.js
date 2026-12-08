const PERIODS = [['all_time', 'All time'], ['monthly', 'Month'], ['weekly', 'Week']];
const SORTS = [['pnl', 'PnL'], ['volume', 'Volume'], ['win_rate', 'Win rate']];
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { tab: 'follow', period: 'all_time', sort: 'pnl', boards: {}, profiles: {}, q: '', results: null, searching: false, err: null }; }
  componentDidMount() {
    this.loadBoard('all_time', 'pnl'); this.loadBoard('monthly', 'pnl'); this.loadBoard('weekly', 'pnl');
    this.loadProfiles();
    document.addEventListener('smort:follows', () => this.loadProfiles());
    if (window.SmortWallet) SmortWallet.onChange(() => this.loadProfiles());
  }
  loadBoard(period, sort) {
    const k = period + '|' + sort; if (this.state.boards[k]) return;
    SM.api('lb?limit=100&period=' + period + '&sort=' + sort).then((d) => { this.setState({ boards: Object.assign({}, this.state.boards, { [k]: d }) }); if (k === 'all_time|pnl') this.loadProfiles(); }).catch((e) => this.setState({ err: e.message }));
  }
  loadProfiles() {
    // followed wallets outside the top 100: read their Jupiter profile (all-time stats)
    const top = this.state.boards['all_time|pnl'];
    if (!top) return this.forceUpdate();
    SM.followAddrs().filter((w) => !this.state.profiles[w] && !top.rows.some((r) => r.w === w)).forEach((w) => SM.api('trader?w=' + w).then((d) => this.setState({ profiles: Object.assign({}, this.state.profiles, { [w]: d }) })).catch(() => {}));
    this.forceUpdate();
  }
  row(w, period) {
    const b = this.state.boards[period + '|pnl'];
    const r = b && b.rows.find((x) => x.w === w);
    if (r) return r;
    if (period !== 'all_time' && b) return { pnl: null };
    const p = this.state.profiles[w];
    return p ? { pnl: p.allPnl, vol: p.volume, n: p.predictions, wr: p.winRate, rank: null } : null;
  }
  search(e) {
    if (e && e.preventDefault) e.preventDefault();
    const q = this.state.q.trim(); if (!q) return;
    this.setState({ searching: true, results: [] });
    SM.api('search?q=' + encodeURIComponent(q)).then((d) => this.setState({ results: d.traders, searching: false })).catch((err) => this.setState({ results: [], searching: false, err: err.message }));
  }
  card(w, i, inFollowTab, r) {
    const st = this.state, on = SM.isFollowing(w);
    r = r || this.row(w, st.period) || {};
    const all = this.row(w, 'all_time') || {};
    const wr = r.wr != null ? r.wr : all.wr;
    return {
      w, rank: String(i + 1).padStart(2, '0'), name: SM.short(w), addr: r.rank ? '#' + r.rank + ' · ' + PERIODS.find((p) => p[0] === st.period)[1].toLowerCase() : SM.short(w), img: SM.avatar('', w), href: 'trader.html?w=' + w,
      p: r.pnl != null ? SM.money(r.pnl, true) : (st.boards[st.period + '|pnl'] ? '—' : '…'), pColor: SM.pnlColor(r.pnl || 0),
      all: all.pnl != null ? SM.money(all.pnl, true) : (st.boards['all_time|pnl'] ? '—' : '…'), allColor: SM.pnlColor(all.pnl || 0),
      vol: r.vol != null ? SM.money(r.vol) : '—', wr: wr != null ? Math.round(wr) + '%' : '—', wrW: wr != null ? Math.round(wr) + '%' : '0%', n: r.n != null ? Number(r.n).toLocaleString() : '—',
      foot: r.rank ? 'Jupiter rank #' + r.rank : (all.rank ? 'All-time rank #' + all.rank : 'Outside the Jupiter top 100'),
      followLabel: on ? (inFollowTab ? 'Unfollow' : 'Following') : 'Follow',
      followStyle: on ? (inFollowTab ? 'background:transparent; color:#FF8BA0; border:1px solid rgba(255,92,122,.45)' : 'background:#fff; color:#000; border:1px solid #fff') : 'background:transparent; color:#fff; border:1px solid rgba(255,255,255,.22)',
      toggle: () => { SM.toggleFollow(w, null); this.forceUpdate(); },
      sort: r.pnl == null ? -1e15 : r.pnl
    };
  }
  renderVals() {
    const st = this.state, follow = st.tab === 'follow';
    const fl = SM.follows(), pl = PERIODS.find((p) => p[0] === st.period)[1];
    const board = st.boards[st.period + '|' + st.sort];
    let list;
    if (follow) list = fl.map((f, i) => this.card(f.w, i, true)).sort((a, b) => b.sort - a.sort);
    else list = ((board && board.rows) || []).slice(0, 60).map((r, i) => this.card(r.w, i, false, r));
    if (follow) list.forEach((r, i) => { r.rank = String(i + 1).padStart(2, '0'); });
    const res = st.results || [];
    const on = 'background:#fff; color:#000', off = 'background:transparent; color:#C9C3D9';
    const sum = board && board.summary;
    return {
      list, followCount: fl.length, empty: follow && fl.length === 0, showWhy: !follow,
      whyLabel: '◎ Jupiter Prediction leaderboard · ' + pl.toLowerCase() + ' · sorted by ' + SORTS.find((s) => s[0] === st.sort)[1].toLowerCase() + (sum ? ' · total volume ' + SM.money(sum.vol) + ' · ' + Number(sum.n).toLocaleString() + ' predictions' : ''),
      eyebrow: follow ? fl.length + ' TRADERS YOU FOLLOW · SORTED BY ' + pl.toUpperCase() + ' PNL' : '◎ JUPITER PREDICTION LEADERBOARD · ' + pl.toUpperCase(),
      periodLabel: pl.toUpperCase() + ' PNL',
      followTab: follow ? on : off, topTab: follow ? off : on,
      periods: PERIODS.map(([k, l]) => ({ label: l, style: st.period === k ? on : off, pick: () => { this.setState({ period: k }); this.loadBoard(k, 'pnl'); this.loadBoard(k, st.sort); } })),
      sorts: SORTS.map(([k, l]) => ({ label: l, style: st.sort === k ? on : off, pick: () => { this.setState({ sort: k, tab: 'top' }); this.loadBoard(st.period, k); } })),
      tabFollow: () => this.setState({ tab: 'follow' }), tabTop: () => { this.setState({ tab: 'top' }); this.loadBoard(st.period, st.sort); },
      q: st.q, onQ: (e) => { this.state.q = e.target.value; }, doSearch: (e) => this.search(e),
      showResults: st.results !== null,
      resultsLabel: st.searching ? 'Searching Jupiter…' : res.length ? res.length + ' Jupiter trader' + (res.length === 1 ? '' : 's') + ' for "' + st.q + '"' : 'No Jupiter trader matches "' + st.q + '" (paste a full Solana wallet, or part of a leaderboard address)',
      clearResults: () => this.setState({ results: null, q: '' }),
      results: res.map((r) => { const on2 = SM.isFollowing(r.w); return { w: r.w, name: SM.short(r.w) + (r.pnl != null ? ' · ' + SM.money(r.pnl, true) + ' PnL' : ''), addr: r.w, img: SM.avatar('', r.w), href: 'trader.html?w=' + r.w,
        followLabel: on2 ? 'Following' : 'Follow', followStyle: on2 ? 'background:#fff; color:#000; border:1px solid #fff' : 'background:transparent; color:#fff; border:1px solid rgba(255,255,255,.22)',
        toggle: () => { SM.toggleFollow(r.w, null); this.forceUpdate(); } }; }),
      status: st.err ? 'Some data failed to load: ' + st.err : 'All numbers from the Jupiter Prediction API leaderboards (realized PnL, volume, win rate, predictions) and wallet profiles. Follows are saved in this browser' + (window.SmortWallet && SmortWallet.pubkey ? ' for wallet ' + SmortWallet.short(SmortWallet.pubkey) : '') + '.'
    };
  }
}
DC.mount(Component);
