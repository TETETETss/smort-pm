const BIGP = [[60, 40, 120], [0, 0, 70], [0, 118, 76], [176, 8, 64], [184, 98, 88], [120, 150, 54], [90, 0, 46]];
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { ticket: null, b: null, err: null }; }
  componentDidMount() {
    const id = new URLSearchParams(location.search).get('m') || 'POLY-7287077';
    const load = () => SM.api('battle?m=' + encodeURIComponent(id) + '&f=' + SM.followAddrs().slice(0, 10).join(',')).then((b) => this.setState({ b, err: null })).catch((e) => this.setState({ err: e.message }));
    load(); setInterval(() => { if (!document.hidden) load(); }, 60000);
    this.mid = id;
    document.addEventListener('smort:follows', () => this.forceUpdate());
  }
  renderVals() {
    const t = this.state.ticket, b = this.state.b, L = window.SmortTrade ? SmortTrade.view() : { meta: '', title: 'Loading market…', yesNow: '…', noNow: '…', yesX: '50%', noX: '50%', amt: '10', est: () => '…' };
    const H = (b && b.holders) || { yes: [], no: [] };
    const fol = new Set(SM.followAddrs());
    const tag = (x) => { const f = fol.has(x.w); return { followed: f, smart: !!x.smart || f }; };
    const enrich = (arr) => arr.map((x) => Object.assign({}, x, tag(x)));
    const yesAll = enrich(H.yes), noAll = enrich(H.no);
    const smartOf = (a) => a.filter((x) => x.smart);
    const ys = smartOf(yesAll), ns = smartOf(noAll);
    const sum = (a, k) => a.reduce((s, x) => s + (x[k] || 0), 0);
    const wavg = (a) => { const sh = sum(a, 'amt'); return sh ? a.reduce((s, x) => s + (x.avg || 0) * x.amt, 0) / sh : null; };
    const yv = sum(ys, 'val'), nv = sum(ns, 'val');
    const tr = (n) => n + (n === 1 ? ' smart trader' : ' smart traders');
    const person = (x) => ({ img: SM.avatar('', x.w), w: x.w, name: SM.short(x.w), href: 'trader.html?w=' + x.w });
    const cl = (a, ring, right) => SM.cluster((a.length ? a : []).slice(0, 7).map((x) => person(x)), ring, right, BIGP)
      .map((c, i) => Object.assign(c, person(a[i]), { style: c.style.replace(/0 0 0 2px #0A0A0F, 0 0 0 3.5px/, '0 0 0 3px #0A0A0F, 0 0 0 5px') }));
    const h = { yesN: ys.length, noN: ns.length, yesAvg: SM.cents(wavg(ys)), noAvg: SM.cents(wavg(ns)), yesVal: SM.money(yv), noVal: SM.money(nv),
      yesSub: b ? SM.money(yv) + ' · ' + tr(ys.length) : 'Loading holders…', noSub: b ? tr(ns.length) + ' · ' + SM.money(nv) : '' };
    // balances
    const bal = (label, meta, src, y, n) => { const tot = y + n, p = tot ? Math.round(y / tot * 100) : 0;
      return { label, meta: meta + ' · ' + SM.money(tot), src, yesW: tot ? Math.max(p, 4) + '%' : '0%', yesTxt: tot ? 'YES ' + p + '%' + (p >= 15 ? ' · ' + SM.money(y) : '') : '', noTxt: tot ? 'NO ' + (100 - p) + '%' + (100 - p >= 15 ? ' · ' + SM.money(n) : '') : 'no holders' }; };
    const fy = yesAll.filter((x) => x.followed), fn = noAll.filter((x) => x.followed);
    const balances = [
      bal('Smart money', (ys.length + ns.length) + ' top Jupiter wallets', 'JUPITER LEADERBOARD', yv, nv),
      bal('Traders you follow', (fy.length + fn.length) + ' wallets', 'FOLLOWING', sum(fy, 'val'), sum(fn, 'val')),
      bal('All tracked holders', (yesAll.length + noAll.length) + ' wallets', 'JUPITER POSITIONS', sum(yesAll, 'val'), sum(noAll, 'val'))
    ];
    const tot = yv + nv, sp = tot ? Math.round(yv / tot * 100) : null;
    // sides
    const hist = (a, color) => { const bins = {}; a.forEach((x) => { const k = Math.min(99, Math.max(0, Math.round((x.avg || 0) * 100))); bins[k] = (bins[k] || 0) + (x.val || 0); });
      const mx = Math.max(1, ...Object.values(bins)); return Object.keys(bins).map((k) => ({ style: 'left:' + k + '%; height:' + Math.max(6, Math.round(bins[k] / mx * 100)) + '%; background:' + color })); };
    const side = (title, color, barColor, all, smart, nowMicro) => {
      const base = smart.length ? smart : all;
      const sv = sum(base, 'val'), pnl = sum(base, 'pnl'), av = wavg(base);
      const rows = base.slice().sort((a, c) => (c.val || 0) - (a.val || 0)).slice(0, 8).map((x) => Object.assign(person(x), {
        addr: SM.short(x.w), tag: (x.followed ? '★ following · ' : '') + (x.rank ? 'Jupiter all-time #' + x.rank : x.smart ? 'Jupiter top trader' : SM.short(x.w)), tagColor: x.followed ? '#FFB547' : '#7D7692',
        value: SM.money(x.val), size: SM.money(x.amt).replace('$', ''), avg: SM.cents(x.avg), pct: sv ? Math.round((x.val || 0) / sv * 100) + '%' : '—', pnl: SM.money(x.pnl, true), pnlColor: SM.pnlColor(x.pnl || 0) }));
      const now = nowMicro != null ? Number(nowMicro) / 1e6 : null;
      return { title, color, meta: SM.money(sv) + ' · ' + base.length + (smart.length ? ' smart' : ' holders'),
        histLabel: smart.length ? 'WHERE SMART MONEY GOT IN' : 'WHERE TRACKED HOLDERS GOT IN', holding: base.length + ' HOLDING · AVG ' + SM.cents(av),
        now: SM.cents(now), nowX: now != null ? Math.round(now * 100) + '%' : '50%', avgX: av != null ? Math.round(av * 100) + '%' : '50%',
        bars: hist(base, barColor), rows, pnl: SM.money(pnl, true), pnlColor: SM.pnlColor(pnl), pnlLabel: (smart.length ? 'Smart' : 'Holder') + ' unrealized PnL on this market' };
    };
    const m = (b && b.market) || {};
    const sides = b ? [side('YES', 'color:#14F195', '#14F195', yesAll, ys, m.sellYes || m.yes), side('NO', 'color:#FF8BA0', '#FF5C7A', noAll, ns, m.sellNo || m.no)] : [];
    const trades = ((b && b.trades) || []).slice(0, 15).map((x) => { const f = fol.has(x.w); const yes = x.side === 'yes';
      const holder = H.yes.concat(H.no).find((h) => h.w === x.w);
      return Object.assign(person(x), { tag: (f ? '★ following · ' : '') + (holder && holder.rank ? 'Jupiter all-time #' + holder.rank : x.smart || holder ? 'Jupiter top trader' : SM.short(x.w)), tagColor: f ? '#FFB547' : '#7D7692',
        action: (x.action === 'buy' ? 'BUY ' : 'SELL ') + (yes ? 'YES' : 'NO'), style: yes ? 'background:rgba(20,241,149,.14); color:#14F195' : 'background:rgba(255,92,122,.14); color:#FF8BA0',
        size: x.size != null ? Math.round(x.size).toLocaleString() : '—', price: SM.cents(x.price), usd: SM.money(x.usd), ago: SM.ago(x.ts), tx: SM.txUrl(x.tx, x.w) }); });
    return {
      yesBig: cl(ys.length ? ys : yesAll, '#14F195', false), noBig: cl(ns.length ? ns : noAll, '#FF5C7A', true), h,
      balances, balHead: sp == null ? (b ? 'No top Jupiter trader holds this market right now' : '') : 'Smart money backs ' + (sp >= 50 ? 'YES · ' + sp + '%' : 'NO · ' + (100 - sp) + '%'), balColor: sp != null && sp >= 50 ? '#14F195' : '#FF8BA0',
      balNote: 'Smart = the most profitable wallets on the Jupiter Prediction leaderboards (weekly, monthly, all-time; up to 45 wallets scanned) with an open position in this exact market, plus wallets you follow. Values = Jupiter position value at the current mark price.',
      sides, trades, tradesNote: 'Jupiter fills on this market by tracked wallets + the live Jupiter trade feed, newest first',
      ticketOpen: !!t, ticketSide: t === 'no' ? 'NO' : 'YES', ticketColor: t === 'no' ? 'color:#FF8BA0' : 'color:#14F195',
      ticketShares: L.est(t), ticketPrice: t === 'no' ? L.noNow : L.yesNow, ticketAmt: L.amt, ticketSideLc: t === 'no' ? 'no' : 'yes',
      ticketCta: (window.SmortWallet && SmortWallet.pubkey) ? 'Review order' : 'Sign in Phantom', mkt: L,
      pickYes: () => this.setState({ ticket: 'yes' }), pickNo: () => this.setState({ ticket: 'no' }), closeTicket: () => this.setState({ ticket: null }),
      status: this.state.err ? 'Data error: ' + this.state.err : 'Live from the Jupiter Prediction API: market, prices, volume, holder positions and fills; trading via Jupiter + Phantom. Updated ' + (b ? new Date(b.updated).toLocaleTimeString() : '…') + '.'
    };
  }
}
DC.mount(Component);
