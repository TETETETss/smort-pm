const BIGP = [[60, 40, 120], [0, 0, 70], [0, 118, 76], [176, 8, 64], [184, 98, 88], [120, 150, 54], [90, 0, 46]];
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { ticket: null, b: null, err: null, sol: null }; }
  componentDidMount() {
    const id = new URLSearchParams(location.search).get('m') || 'POLY-7287077';
    const load = () => SM.api('battle?m=' + encodeURIComponent(id)).then((b) => this.setState({ b, err: null })).catch((e) => this.setState({ err: e.message }));
    load(); setInterval(() => { if (!document.hidden) load(); }, 60000);
    this.mid = id; SM.solIndex().then((x) => this.setState({ sol: x }));
    document.addEventListener('smort:follows', () => this.forceUpdate());
  }
  renderVals() {
    const t = this.state.ticket, b = this.state.b, L = window.SmortTrade ? SmortTrade.view() : { meta: '', title: 'Loading market…', yesNow: '…', noNow: '…', yesX: '50%', noX: '50%', amt: '10', est: () => '…' };
    const H0 = (b && b.holders) || { yes: [], no: [] };
    const SH = (this.state.sol && this.state.sol.markets && this.state.sol.markets[this.mid]) || { yes: [], no: [] };
    const solRows = (a) => a.map((x) => Object.assign({}, x, { name: null, img: '', rank: null, sol: true }));
    const H = { yes: solRows(SH.yes).concat(H0.yes), no: solRows(SH.no).concat(H0.no) };
    const fol = new Set(SM.followAddrs());
    const tag = (x) => { const f = fol.has(SM.norm(x.w)); return { followed: f, smart: !!x.rank || !!x.sol || f }; };
    const enrich = (arr) => arr.map((x) => Object.assign({}, x, tag(x)));
    const yesAll = enrich(H.yes), noAll = enrich(H.no);
    const smartOf = (a) => a.filter((x) => x.smart);
    const ys = smartOf(yesAll), ns = smartOf(noAll);
    const sum = (a, k) => a.reduce((s, x) => s + (x[k] || 0), 0);
    const wavg = (a) => { const sh = sum(a, 'amt'); return sh ? a.reduce((s, x) => s + (x.avg || 0) * x.amt, 0) / sh : null; };
    const yv = sum(ys, 'val'), nv = sum(ns, 'val');
    const tr = (n) => n + (n === 1 ? ' smart trader' : ' smart traders');
    const person = (x) => ({ img: SM.avatar(x.img, x.w, x.name), w: x.w, name: SM.name(x.name, x.w), href: 'trader.html?w=' + x.w });
    const cl = (a, ring, right) => SM.cluster((a.length ? a : []).slice(0, 7).map((x) => Object.assign(person(x), { img: x.img })), ring, right, BIGP)
      .map((c, i) => Object.assign(c, person(a[i]), { style: c.style.replace(/0 0 0 2px #0A0A0F, 0 0 0 3.5px/, '0 0 0 3px #0A0A0F, 0 0 0 5px') }));
    const h = { yesN: ys.length, noN: ns.length, yesAvg: SM.cents(wavg(ys)), noAvg: SM.cents(wavg(ns)), yesVal: SM.money(yv), noVal: SM.money(nv),
      yesSub: b ? SM.money(yv) + ' · ' + tr(ys.length) : 'Loading holders…', noSub: b ? tr(ns.length) + ' · ' + SM.money(nv) : '' };
    // balances
    const bal = (label, meta, src, y, n) => { const tot = y + n, p = tot ? Math.round(y / tot * 100) : 0;
      return { label, meta: meta + ' · ' + SM.money(tot), src, yesW: tot ? Math.max(p, 4) + '%' : '0%', yesTxt: tot ? 'YES ' + p + '%' + (p >= 15 ? ' · ' + SM.money(y) : '') : '', noTxt: tot ? 'NO ' + (100 - p) + '%' + (100 - p >= 15 ? ' · ' + SM.money(n) : '') : 'no holders' }; };
    const fy = yesAll.filter((x) => x.followed), fn = noAll.filter((x) => x.followed);
    const sy = ys.filter((x) => x.sol), sn = ns.filter((x) => x.sol);
    const balances = [
      bal('◎ Solana top traders', (sy.length + sn.length) + ' Jupiter wallets' + (this.state.sol ? '' : ' (loading)'), 'JUPITER · SOLANA', sum(sy, 'val'), sum(sn, 'val')),
      bal('Smart money', (ys.length + ns.length) + ' top PnL wallets', 'POLYMARKET + JUPITER', yv, nv),
      bal('Traders you follow', (fy.length + fn.length) + ' wallets', 'FOLLOWING', sum(fy, 'val'), sum(fn, 'val')),
      bal('Top holders', (yesAll.length + noAll.length) + ' largest wallets', 'POLYMARKET', sum(yesAll, 'val'), sum(noAll, 'val'))
    ];
    const tot = yv + nv, sp = tot ? Math.round(yv / tot * 100) : null;
    // sides
    const hist = (a, color) => { const bins = {}; a.forEach((x) => { const k = Math.min(99, Math.max(0, Math.round((x.avg || 0) * 100))); bins[k] = (bins[k] || 0) + (x.val || 0); });
      const mx = Math.max(1, ...Object.values(bins)); return Object.keys(bins).map((k) => ({ style: 'left:' + k + '%; height:' + Math.max(6, Math.round(bins[k] / mx * 100)) + '%; background:' + color })); };
    const side = (title, color, barColor, all, smart, nowMicro) => {
      const base = smart.length ? smart : all;
      const sv = sum(base, 'val'), pnl = sum(base, 'pnl'), av = wavg(base);
      const rows = base.slice().sort((a, c) => (c.val || 0) - (a.val || 0)).slice(0, 8).map((x) => Object.assign(person(x), {
        addr: SM.short(x.w), tag: (x.followed ? '★ following · ' : '') + (x.sol ? '◎ Solana · Jupiter top trader' : x.rank ? 'PnL rank #' + x.rank : SM.short(x.w)), tagColor: x.followed ? '#FFB547' : '#7D7692',
        value: SM.money(x.val), size: SM.money(x.amt).replace('$', ''), avg: SM.cents(x.avg), pct: sv ? Math.round((x.val || 0) / sv * 100) + '%' : '—', pnl: SM.money(x.pnl, true), pnlColor: SM.pnlColor(x.pnl || 0) }));
      const now = nowMicro != null ? Number(nowMicro) / 1e6 : null;
      return { title, color, meta: SM.money(sv) + ' · ' + base.length + (smart.length ? ' smart' : ' top holders'),
        histLabel: smart.length ? 'WHERE SMART MONEY GOT IN' : 'WHERE TOP HOLDERS GOT IN', holding: base.length + ' HOLDING · AVG ' + SM.cents(av),
        now: SM.cents(now), nowX: now != null ? Math.round(now * 100) + '%' : '50%', avgX: av != null ? Math.round(av * 100) + '%' : '50%',
        bars: hist(base, barColor), rows, pnl: SM.money(pnl, true), pnlColor: SM.pnlColor(pnl), pnlLabel: (smart.length ? 'Smart' : 'Top-holder') + ' PnL on this market' };
    };
    const m = (b && b.market) || {};
    const sides = b ? [side('YES', 'color:#14F195', '#14F195', yesAll, ys, m.sellYes || m.yes), side('NO', 'color:#FF8BA0', '#FF5C7A', noAll, ns, m.sellNo || m.no)] : [];
    const trades = ((b && b.trades) || []).slice(0, 15).map((x) => { const f = fol.has(x.w.toLowerCase()); const yes = x.idx === 0;
      return Object.assign(person(x), { tag: (f ? '★ following · ' : '') + (x.rank ? 'PnL rank #' + x.rank : SM.short(x.w)), tagColor: f ? '#FFB547' : '#7D7692',
        action: (x.side === 'BUY' ? 'BUY ' : 'SELL ') + (x.outcome || '').toUpperCase(), style: yes ? 'background:rgba(20,241,149,.14); color:#14F195' : 'background:rgba(255,92,122,.14); color:#FF8BA0',
        size: Math.round(x.size).toLocaleString(), price: SM.cents(x.price), usd: SM.money(x.usd), ago: SM.ago(x.ts), tx: 'https://polygonscan.com/tx/' + x.tx }); });
    return {
      yesBig: cl(ys.length ? ys : yesAll, '#14F195', false), noBig: cl(ns.length ? ns : noAll, '#FF5C7A', true), h,
      balances, balHead: sp == null ? (b ? 'No smart money in the top holders yet' : '') : 'Smart money backs ' + (sp >= 50 ? 'YES · ' + sp + '%' : 'NO · ' + (100 - sp) + '%'), balColor: sp != null && sp >= 50 ? '#14F195' : '#FF8BA0',
      balNote: '◎ Solana top traders = the most profitable wallets on the Jupiter Prediction leaderboard (weekly, monthly, all-time) holding this exact market. Smart = those plus the top 1,000 all-time PnL wallets on Polymarket (the liquidity behind this Jupiter market). Top holders = the 60 largest YES and NO wallets.',
      sides, trades, tradesNote: 'Polymarket fills on this market, $100+, newest first',
      ticketOpen: !!t, ticketSide: t === 'no' ? 'NO' : 'YES', ticketColor: t === 'no' ? 'color:#FF8BA0' : 'color:#14F195',
      ticketShares: L.est(t), ticketPrice: t === 'no' ? L.noNow : L.yesNow, ticketAmt: L.amt, ticketSideLc: t === 'no' ? 'no' : 'yes',
      ticketCta: (window.SmortWallet && SmortWallet.pubkey) ? 'Review order' : 'Sign in Phantom', mkt: L,
      pickYes: () => this.setState({ ticket: 'yes' }), pickNo: () => this.setState({ ticket: 'no' }), closeTicket: () => this.setState({ ticket: null }),
      status: this.state.err ? 'Holder data error: ' + this.state.err : 'Live: title, prices and trading via the Jupiter Prediction API; holders, entries and trades from Polymarket public data (this market\'s liquidity). Updated ' + (b ? new Date(b.updated).toLocaleTimeString() : '…') + '.'
    };
  }
}
DC.mount(Component);
