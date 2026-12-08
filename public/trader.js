const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { range: 'all', cal: 'daily', res: 'wins', d: null, err: null, w: null, mOff: 0, yOff: 0, nAct: 12, copied: '' }; }
  componentDidMount() {
    const q = (new URLSearchParams(location.search).get('w') || '').trim();
    const go = (w) => { this.setState({ w }); SM.api('trader?w=' + w).then((d) => { this.setState({ d }); document.title = 'SMORT.PM — ' + SM.name(d.name, d.w); if ((d.errors || []).some((e) => /positions/.test(e))) this.directPositions(w); }).catch((e) => this.setState({ err: e.message })); };
    const goSol = (w) => { this.setState({ w }); SM.api('sol-trader?w=' + w).then((d) => { this.setState({ d }); document.title = 'SMORT.PM — ' + SM.short(w); }).catch((e) => this.setState({ err: e.message })); };
    if (SM.isSol(q)) goSol(q);
    else if (/^0x[0-9a-fA-F]{40}$/.test(q)) go(q.toLowerCase());
    else if (q) SM.api('search?q=' + encodeURIComponent(q)).then((r) => { const x = (r.results || []).find((p) => p.exact) || r.results[0]; if (x) go(x.w); else this.setState({ err: 'No Polymarket profile named "' + q + '"' }); }).catch((e) => this.setState({ err: e.message }));
    else go((SM.follows()[0] || SM.DEFAULTS[0]).w);
    document.addEventListener('smort:follows', () => this.forceUpdate());
  }
  directPositions(w) {
    // edge proxy got rate-limited on /v2/positions: read it straight from Polymarket (CORS-enabled) in the browser
    const PM = 'https://data-api.polymarket.com/v2/positions?user=' + w;
    const pos = (r) => ({ title: r.title, outcome: r.outcome, size: r.current_size, total: r.total_size, avg: r.avg_price, price: r.current_price, val: r.current_value, rpnl: r.realized_pnl, pnl: r.total_pnl, pct: r.percent_pnl, last: r.last_event_at });
    const f = (q) => fetch(PM + q).then((r) => r.json()).then((j) => (j.data || []).map(pos)).catch(() => []);
    f('&status=OPEN&sort_by=CURRENT_VALUE&limit=25').then((open) => { this.state.d.open = open; this.forceUpdate(); })
      .then(() => f('&status=CLOSED&sort_by=REALIZED_PNL&sort_direction=DESC&limit=8')).then((wins) => { this.state.d.wins = wins; this.forceUpdate(); })
      .then(() => f('&status=CLOSED&sort_by=REALIZED_PNL&sort_direction=ASC&limit=8')).then((losses) => { this.state.d.losses = losses; this.forceUpdate(); });
  }
  renderVals() {
    const S = this.state, d = S.d || {}, w = d.w || S.w || '';
    const on = 'background:#fff; color:#000', off = 'background:transparent; color:#C9C3D9';
    const daily = d.daily || [];
    // ---- profit chart ----
    const span = { '1w': 7, '1m': 30, '3m': 90, 'all': 1e9 }[S.range];
    const pts = daily.length ? daily.slice(Math.max(0, daily.length - 1 - span)) : [];
    const vals = pts.map((p) => p[1]);
    const rangePnl = vals.length ? (S.range === 'all' ? vals[vals.length - 1] : vals[vals.length - 1] - vals[0]) : (S.range === 'all' && d.allPnl != null ? d.allPnl : null);
    const big = SM.spark(vals, 1000, 220);
    const up = (rangePnl || 0) >= 0;
    // ---- daily pnl map (UTC day) ----
    const dayMap = {};
    for (let i = 1; i < daily.length; i++) { const k = new Date(daily[i][0] * 1000).toISOString().slice(0, 10); dayMap[k] = daily[i][1] - daily[i - 1][1]; }
    const fmt = (x) => x == null ? '' : x === 0 ? '$0' : SM.money(x, true);
    const col = (x) => x > 0 ? '#9CF5CC' : (x < 0 ? '#FFB3C0' : '#8B95A1');
    const maxAbs = Math.max(1, ...Object.values(dayMap).slice(-120).map(Math.abs));
    const tile = (x, scale) => x == null ? 'background:transparent; border:1px solid rgba(255,255,255,.04)' : x > 0 ? 'background:rgba(20,241,149,' + (0.08 + Math.min(1, x / scale) * 0.34).toFixed(2) + ')' : x < 0 ? 'background:rgba(255,92,122,' + (0.1 + Math.min(1, -x / scale) * 0.3).toFixed(2) + ')' : 'background:rgba(255,255,255,.05)';
    const now = new Date();
    const base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + S.mOff, 1));
    const Y = base.getUTCFullYear(), M = base.getUTCMonth();
    const dim = new Date(Date.UTC(Y, M + 1, 0)).getUTCDate();
    const lead = (base.getUTCDay() + 6) % 7;
    const cells = []; for (let i = 0; i < lead; i++) cells.push(null);
    for (let dd = 1; dd <= dim; dd++) cells.push(dd);
    while (cells.length % 7) cells.push(null);
    const cal = []; const mvals = [];
    for (let wk = 0; wk < cells.length / 7; wk++) {
      let sum = 0, any = false;
      for (let k = 0; k < 7; k++) {
        const dd = cells[wk * 7 + k];
        const key = dd ? Y + '-' + String(M + 1).padStart(2, '0') + '-' + String(dd).padStart(2, '0') : null;
        const x = key && key in dayMap ? dayMap[key] : null;
        if (x != null) { sum += x; any = true; mvals.push(x); }
        cal.push({ n: dd || '', v: fmt(x), style: tile(x, maxAbs / 3), color: col(x), numColor: dd ? '#fff' : 'transparent' });
      }
      cal.push({ n: '', v: any ? fmt(sum) : '', style: 'background:transparent', color: sum >= 0 ? '#14F195' : '#FF8BA0', numColor: '#fff' });
    }
    // monthly view
    const YY = now.getUTCFullYear() + S.yOff;
    const monthTot = MONTHS.map((n, i) => { let t = null; Object.keys(dayMap).forEach((k) => { if (+k.slice(0, 4) === YY && +k.slice(5, 7) === i + 1) t = (t || 0) + dayMap[k]; }); return t; });
    const mMax = Math.max(1, ...monthTot.filter((x) => x != null).map(Math.abs));
    const months = monthTot.map((t, i) => ({ n: MONTHS[i].slice(0, 3), v: t == null ? '—' : fmt(t), color: col(t || 0), style: tile(t, mMax / 2) }));
    const daily_ = S.cal === 'daily';
    const set = daily_ ? mvals : monthTot.filter((x) => x != null);
    const wins = set.filter((x) => x > 0).length, losses = set.filter((x) => x < 0).length;
    const tot = set.reduce((a, b) => a + b, 0);
    // results
    const rows = S.res === 'wins' ? d.wins : S.res === 'losses' ? d.losses : d.open;
    const results = (rows || []).map((r) => {
      const open = S.res === 'open', p = open ? r.pnl : r.rpnl;
      return { cat: open ? 'OPEN' : (p >= 0 ? 'WIN' : 'LOSS'), title: r.title, side: (r.outcome || '').toUpperCase(), sideColor: /^no$/i.test(r.outcome) ? '#FF8BA0' : '#14F195', avg: SM.cents(r.avg),
        when: open ? 'now ' + SM.cents(r.price) + ' · value ' + SM.money(r.val) : 'last trade ' + SM.date(r.last, { year: 'numeric' }).toLowerCase(),
        pnl: SM.money(p, true), color: SM.pnlColor(p), pct: open ? (r.pct != null ? (r.pct >= 0 ? '+' : '') + r.pct.toFixed(1) + '% on cost' : '') : (r.total ? Math.round(r.total).toLocaleString() + ' shares traded' : '') };
    });
    const rk = d.ranks || {};
    const ranks = [['week', 'THIS WEEK'], ['month', 'THIS MONTH'], ['all', 'ALL TIME']].map(([k, n], i) => {
      const x = rk[k] || {};
      return { name: n, rank: x.rank ? x.rank.toLocaleString() : '—', pnl: x.pnl != null ? SM.money(x.pnl, true) : '—', color: SM.pnlColor(x.pnl || 0), labelColor: i === 2 ? '#000' : '#8A87A0',
        style: i === 2 ? 'background:#fff; color:#000' : 'background:rgba(0,0,0,.35); border:1px solid rgba(255,255,255,.08)' };
    });
    const acts = (d.activity || []).slice(0, S.nAct).map((a) => {
      const t = a.type === 'TRADE' ? (a.side === 'BUY' ? 'Buy' : 'Sell') : a.type === 'REDEEM' ? 'Claim' : (a.type || '').charAt(0) + (a.type || '').slice(1).toLowerCase();
      const st = t === 'Buy' ? 'background:rgba(20,241,149,.14); color:#14F195' : t === 'Sell' ? 'background:rgba(255,92,122,.14); color:#FF8BA0' : 'background:rgba(255,255,255,.1); color:#E8ECE4';
      return { type: t, typeStyle: st, market: a.title, side: (a.outcome || '—').toUpperCase().slice(0, 12), sideColor: /^no$/i.test(a.outcome) ? '#FF8BA0' : '#14F195', outcome: a.type === 'TRADE' ? 'Trade' : a.type,
        shares: a.size != null ? Math.round(a.size).toLocaleString() : '—', price: a.price ? SM.cents(a.price) : '—', usdc: a.usd != null ? '$' + Math.round(a.usd).toLocaleString() : '—', time: SM.ago(a.ts) + ' ago' };
    });
    const green = Object.values(dayMap).filter((x) => x > 0).length, nz = Object.values(dayMap).filter((x) => x !== 0).length;
    const worst = d.losses && d.losses[0] ? d.losses[0].rpnl : null;
    const fol = w && SM.isFollowing(w);
    const nm = S.d ? SM.name(d.name, w) : (S.err ? 'Trader not found' : 'Loading…');
    return {
      w, name: nm, pfp: SM.avatar(d.img, w, d.name), verStyle: d.verified ? '' : 'display:none',
      sub: w ? SM.short(w) + (d.joined ? ' · joined ' + SM.date(d.joined, { year: 'numeric' }).toLowerCase() : '') + (d.views ? ' · ' + d.views.toLocaleString() + ' profile views' : '') : '',
      xHref: d.x ? 'https://x.com/' + d.x : '#', xStyle: d.x ? '' : 'display:none !important;',
      pmHref: SM.explorer(w), exLabel: SM.isSol(w) ? 'Open on Solscan' : 'Open on Polymarket', lbSub: SM.isSol(w) ? '◎ Jupiter Prediction (Solana) PnL leaderboards' : 'Polymarket PnL leaderboards',
      copy: () => { navigator.clipboard && navigator.clipboard.writeText(w); window.SmortWallet && SmortWallet.toast('Address copied: ' + w, 2500); },
      allPnl: d.allPnl != null ? SM.money(d.allPnl, true) : '…', allColor: SM.pnlColor(d.allPnl || 0), bestWin: d.biggestWin ? SM.money(d.biggestWin, true) : '—',
      stats: [
        { label: 'PORTFOLIO', value: d.value != null ? SM.money(d.value) : '—', sub: (d.open || []).length + (d.open && d.open.length >= 25 ? '+' : '') + ' open positions' },
        { label: 'VOLUME', value: d.volume ? SM.money(d.volume) : '—', sub: 'all time' },
        { label: d.chain === 'sol' ? 'PREDICTIONS' : 'TRADES', value: d.trades ? d.trades.toLocaleString() : '—', sub: d.chain === 'sol' ? (d.wins_n || 0) + 'W ' + (d.losses_n || 0) + 'L on Jupiter' : 'on Polymarket' },
        { label: 'MONTH PNL', value: rk.month && rk.month.pnl != null ? SM.money(rk.month.pnl, true) : '—', sub: rk.month && rk.month.rank ? 'rank #' + rk.month.rank.toLocaleString() : '' }
      ],
      followLabel: fol ? 'Following' : 'Follow', followStyle: fol ? 'background:#fff; color:#000; border:1px solid #fff' : 'background:transparent; color:#fff; border:1px solid rgba(255,255,255,.22)',
      toggleFollow: () => { if (w) SM.toggleFollow(w, d.name); },
      rangePnl: rangePnl != null ? SM.money(rangePnl, true) : '…', rangeColor: SM.pnlColor(rangePnl || 0),
      ranges: [['1w', '1W'], ['1m', '1M'], ['3m', '3M'], ['all', 'All time']].map(([k, l]) => ({ label: l, style: S.range === k ? on : off, pick: () => this.setState({ range: k }) })),
      line: big.line, area: big.area, stroke: up ? '#14F195' : '#FF5C7A', fill: up ? 'rgba(20,241,149,.12)' : 'rgba(255,92,122,.12)',
      isDaily: daily_, isMonthly: !daily_, dailyStyle: daily_ ? on : off, monthlyStyle: daily_ ? off : on,
      setDaily: () => this.setState({ cal: 'daily' }), setMonthly: () => this.setState({ cal: 'monthly' }),
      prev: () => this.setState(daily_ ? { mOff: S.mOff - 1 } : { yOff: S.yOff - 1 }), next: () => this.setState(daily_ ? { mOff: Math.min(0, S.mOff + 1) } : { yOff: Math.min(0, S.yOff + 1) }),
      wd: ['M', 'T', 'W', 'T', 'F', 'S', 'S', 'WK'], cal, months,
      calTitle: daily_ ? MONTHS[M] + ' ' + Y : String(YY), calTotal: set.length ? fmt(tot) : '', calTotalColor: SM.pnlColor(tot),
      winPct: wins + losses ? Math.round(wins / (wins + losses) * 100) + '%' : '—', wl: wins + 'W ' + losses + 'L',
      best: set.length ? fmt(Math.max(...set)) : '—', worst: set.length ? fmt(Math.min(...set)) : '—',
      resSub: S.res === 'open' ? 'Current open positions by value' : 'Closed positions by realized PnL',
      resTabs: [['wins', 'Biggest wins'], ['losses', 'Biggest losses'], ['open', 'Open positions']].map(([k, l]) => ({ label: l, style: S.res === k ? on : off, pick: () => this.setState({ res: k }) })),
      results, lbTabs: [], ranks, acts,
      more: () => this.setState({ nAct: S.nAct + 14 }), moreStyle: (d.activity || []).length > S.nAct ? '' : 'display:none !important;',
      repLine: SM.spark(daily.map((p) => p[1]), 1000, 160).line,
      rep: [
        { label: 'VOLUME', value: d.volume ? SM.money(d.volume) : '—', color: '#fff' },
        { label: 'GREEN DAYS', value: nz ? Math.round(green / nz * 100) + '%' : '—', color: '#14F195' },
        { label: 'BEST WIN', value: d.biggestWin ? SM.money(d.biggestWin, true) : '—', color: '#14F195' },
        { label: 'WORST LOSS', value: worst != null ? SM.money(worst, true) : '—', color: '#FF8BA0' },
        { label: 'RANK ALL-TIME', value: rk.all && rk.all.rank ? '#' + rk.all.rank.toLocaleString() : '—', color: '#fff' },
        { label: 'PORTFOLIO', value: d.value != null ? SM.money(d.value) : '—', color: '#fff' }
      ],
      shareLabel: S.copied || 'Copy share link',
      share: () => { const u = location.origin + '/trader.html?w=' + w; navigator.clipboard && navigator.clipboard.writeText(u); this.setState({ copied: 'Link copied ✓' }); setTimeout(() => this.setState({ copied: '' }), 2000); },
      status: S.err ? 'Error: ' + S.err : d.chain === 'sol' ? '◎ Live Solana data for ' + w + ' from the Jupiter Prediction API: profile, open positions and on-chain order history. Daily PnL = realized PnL from closed positions (UTC days, last 200 events).' + (d.notFound ? ' This wallet has no Jupiter prediction profile yet.' : '') : 'Live Polymarket data for ' + w + '. PnL = Polymarket economic PnL (trading + rewards), daily from /v2/user-pnl (UTC days).'
    };
  }
}
DC.mount(Component);
