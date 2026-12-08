// SMORT.PM data API (Cloudflare Pages Function). Read-only proxy + aggregation over
// Jupiter Prediction API (markets/prices) and Polymarket public APIs (traders), cached at the edge.
const JUP = 'https://api.jup.ag/prediction/v1';
const PM = 'https://data-api.polymarket.com/v2';
const GAMMA = 'https://gamma-api.polymarket.com';
const UA = { 'user-agent': 'smort-pm/1.0 (+https://smort-pm.pages.dev)', accept: 'application/json' };

const json = (d, ttl = 60, status = 200) => new Response(JSON.stringify(d), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${Math.min(ttl, 30)}, s-maxage=${ttl}`, 'access-control-allow-origin': '*' }
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, ttl = 60, tries = 3) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(url, { headers: UA, cf: { cacheTtl: ttl, cacheEverything: true } });
    if (r.status === 429 || r.status >= 500) { await sleep(700 * (i + 1)); continue; }
    if (!r.ok) throw new Error(`${r.status} ${url.split('?')[0]}`);
    return r.json();
  }
  throw new Error(`rate limited ${url.split('?')[0]}`);
}
const pmData = (d) => (d && d.data !== undefined ? d.data : d);
const isAddr = (s) => /^0x[0-9a-fA-F]{40}$/.test(s || '');

// ---------- smart set: Polymarket all-time PnL leaderboard top 1000 ----------
async function smartSet() {
  const d = await get(`${PM}/leaderboard?time_period=all&sort_by=PNL&limit=1000`, 3600);
  const m = new Map();
  (pmData(d) || []).forEach((r) => m.set(r.user_id.toLowerCase(), r.rank));
  return m;
}

// ---------- markets ----------
function slimMarket(m) {
  const p = m.pricing || {};
  return { id: m.marketId, title: m.title, status: m.status, cond: m.conditionId, close: m.closeTime, open: m.openTime,
    yes: p.buyYesPriceUsd, no: p.buyNoPriceUsd, toks: m.clobTokenIds || [], sellYes: p.sellYesPriceUsd, sellNo: p.sellNoPriceUsd, vol: p.volume, img: m.imageUrl, provider: m.provider, eventId: m.eventId };
}
function pickMain(markets) {
  const open = (markets || []).filter((m) => m.status === 'open' && m.pricing && m.pricing.buyYesPriceUsd > 0 && m.pricing.buyNoPriceUsd > 0);
  const interesting = open.filter((m) => m.pricing.buyYesPriceUsd >= 30000 && m.pricing.buyYesPriceUsd <= 970000);
  const pool = interesting.length ? interesting : open;
  pool.sort((a, b) => (b.pricing.volume || 0) - (a.pricing.volume || 0));
  return pool[0];
}
function slimEvent(e, main) {
  return { eventId: e.eventId, title: e.metadata && e.metadata.title, cat: e.category, sub: e.subcategory, vol: e.volumeUsd, vol24: e.volume24hr,
    img: e.metadata && e.metadata.imageUrl, live: e.isLive, begin: e.beginAt, nMarkets: (e.markets || []).length, main: main ? slimMarket(main) : null };
}
function battleTitle(ev, m) {
  const et = ev.title || '';
  if (!m) return et;
  if (et.includes('...')) return et.replace(/\.\.\.\s*\?/, ' ' + m.title + '?').replace('...', ' ' + m.title);
  if (/^(yes|no)$/i.test(m.title) || m.title === et) return et;
  return `${et}: ${m.title}`;
}

async function listMarkets(url) {
  const cat = url.searchParams.get('cat') || 'all';
  const sort = url.searchParams.get('sort') || 'volume';
  const n = Math.min(+url.searchParams.get('n') || 40, 60);
  let q = `${JUP}/events?includeMarkets=true&start=0&end=${n}`;
  if (sort === 'trending' || sort === 'new' || sort === 'live') q += `&filter=${sort}`;
  else q += `&sortBy=volume&sortDirection=desc`;
  if (cat !== 'all') q += `&category=${encodeURIComponent(cat)}`;
  const d = await get(q, 120);
  const evs = (d.data || []).map((e) => slimEvent(e, pickMain(e.markets))).filter((e) => e.main);
  // smart-money split from Polymarket holders of each main market
  const smart = await smartSet().catch(() => new Map());
  const conds = evs.map((e) => e.main.cond).filter(Boolean);
  const tokSide = {}; // token_id -> {cond, side}
  evs.forEach((e) => { const c = (e.main.cond || '').toLowerCase(); if (e.main.toks[0]) tokSide[e.main.toks[0]] = { c, side: 'yes' }; if (e.main.toks[1]) tokSide[e.main.toks[1]] = { c, side: 'no' }; });
  const byCond = {};
  for (let i = 0; i < conds.length; i += 20) {
    const chunk = conds.slice(i, i + 20);
    try {
      const h = await get(`${PM}/holders?condition=${chunk.join(',')}&limit=40`, 300);
      (pmData(h) || []).forEach((tok) => {
        (tok.holders || []).forEach((x) => {
          const ts = tokSide[tok.token_id] || { c: null, side: x.outcome_index === 0 ? 'yes' : 'no' };
          const c = ts.c || null;
          if (!c) return;
          const b = byCond[c] || (byCond[c] = { yes: [], no: [] });
          b[ts.side].push(x);
        });
      });
    } catch (e) {}
  }
  evs.forEach((e) => {
    const c = (e.main.cond || '').toLowerCase();
    const b = byCond[c] || { yes: [], no: [] };
    const sm = (arr, price) => arr.filter((x) => smart.has(x.proxy_wallet.toLowerCase())).map((x) => ({
      w: x.proxy_wallet, name: x.name || x.pseudonym, img: x.profile_image || '', amt: x.amount, val: x.amount * price, rank: smart.get(x.proxy_wallet.toLowerCase()) }));
    const sy = sm(b.yes, (e.main.sellYes || e.main.yes) / 1e6), sn = sm(b.no, (e.main.sellNo || e.main.no) / 1e6);
    e.smart = { yes: sy.slice(0, 7), no: sn.slice(0, 7), yesN: sy.length, noN: sn.length,
      yesUsd: sy.reduce((s, x) => s + x.val, 0), noUsd: sn.reduce((s, x) => s + x.val, 0), holdersSeen: b.yes.length + b.no.length };
  });
  return json({ updated: Date.now(), cat, sort, events: evs }, 120);
}

async function battle(url) {
  const id = url.searchParams.get('m');
  if (!id) return json({ error: 'm required' }, 10, 400);
  const m = await get(`${JUP}/markets/${encodeURIComponent(id)}`, 30);
  let ev = null;
  try { const e = await get(`${JUP}/events/${encodeURIComponent(m.eventId)}`, 300); ev = e.data || e; } catch (e) {}
  const sm = slimMarket(m);
  const evs = ev ? slimEvent(ev, m) : { title: m.title };
  const smart = await smartSet().catch(() => new Map());
  const yesTok = m.clobTokenIds && m.clobTokenIds[0], noTok = m.clobTokenIds && m.clobTokenIds[1];
  let holders = { yes: [], no: [] };
  try {
    const h = await get(`${PM}/holders?condition=${m.conditionId}&limit=60&include_pnl=true`, 120);
    (pmData(h) || []).forEach((tok) => {
      const side = tok.token_id === yesTok ? 'yes' : tok.token_id === noTok ? 'no' : ((tok.holders && tok.holders[0] && tok.holders[0].outcome_index) === 0 ? 'yes' : 'no');
      holders[side] = (tok.holders || []).map((x) => ({ w: x.proxy_wallet, name: x.name || x.pseudonym, img: x.profile_image || '', amt: x.amount,
        avg: x.avg_price, cost: x.entry_cost_usdc, price: x.current_price, val: x.current_value, pnl: x.total_pnl, rank: smart.get(x.proxy_wallet.toLowerCase()) || null }));
    });
  } catch (e) {}
  // fresh wallets: recent big trades on this market from wallets with few trades is expensive; use recent trades feed instead
  let trades = [];
  try {
    const t = await get(`${PM}/trades?condition=${m.conditionId}&limit=40&filter_type=CASH&filter_amount=100`, 60);
    trades = (pmData(t) || []).map((x) => ({ w: x.proxy_wallet, name: x.name || x.pseudonym, img: x.profile_image || '', side: x.side, outcome: x.outcome, idx: x.outcome_index, size: x.size, price: x.price, usd: x.size * x.price, ts: x.timestamp, tx: x.transaction_hash, rank: smart.get(x.proxy_wallet.toLowerCase()) || null }));
  } catch (e) {}
  return json({ updated: Date.now(), market: sm, event: evs, title: battleTitle(evs, sm), holders, trades }, 60);
}

// ---------- traders ----------
async function leaderboard(url) {
  const period = (url.searchParams.get('period') || 'month').toLowerCase();
  const limit = Math.min(+url.searchParams.get('limit') || 50, 200);
  const cat = url.searchParams.get('category') || 'overall';
  const d = await get(`${PM}/leaderboard?time_period=${period}&sort_by=PNL&limit=${limit}&category=${cat}`, 600);
  return json({ period, rows: (pmData(d) || []).map((r) => ({ rank: r.rank, w: r.user_id, name: r.user_name, img: r.profile_image, x: r.x_username, verified: r.verified, pnl: r.pnl, vol: r.volume })) }, 600);
}

function curveFrom(points) {
  const s = (points || []).map((p) => ({ t: p.timestamp, v: p.economic_pnl != null ? p.economic_pnl : 0 }));
  return s;
}
function downsample(s, n) {
  if (s.length <= n) return s;
  const out = []; const st = (s.length - 1) / (n - 1);
  for (let i = 0; i < n; i++) out.push(s[Math.round(i * st)]);
  return out;
}
async function card(w) {
  const [pnl, lb] = await Promise.all([
    get(`${PM}/user-pnl?user=${w}&interval=all&fidelity=1d`, 900).catch(() => null),
    get(`${PM}/leaderboard?time_period=all&user=${w}`, 900).catch(() => null)
  ]);
  const s = curveFrom(pmData(pnl) && pmData(pnl).points);
  const last = s.length ? s[s.length - 1].v : null;
  const at = (days) => { if (!s.length) return null; const cut = s[s.length - 1].t - days * 86400; let b = s[0].v; for (const p of s) { if (p.t <= cut) b = p.v; else break; } return last - b; };
  const l = pmData(lb) || {};
  return { w, name: l.user_name || null, img: l.profile_image || '', x: l.x_username || '', verified: !!l.verified, rankAll: l.rank_pnl || null,
    all: last, month: at(30), week: at(7), day: at(1), vol: l.volume || null, days: s.length, curve: downsample(s, 60).map((p) => Math.round(p.v)) };
}
async function cards(url) {
  const ws = (url.searchParams.get('w') || '').split(',').filter(isAddr).slice(0, 30).map((x) => x.toLowerCase());
  const out = [];
  for (let i = 0; i < ws.length; i += 6) out.push(...await Promise.all(ws.slice(i, i + 6).map((w) => card(w).catch((e) => ({ w, error: e.message })))));
  return json({ cards: out }, 900);
}

async function trader(url) {
  const w = (url.searchParams.get('w') || '').toLowerCase();
  if (!isAddr(w)) return json({ error: 'w must be a 0x address' }, 10, 400);
  const errs = [];
  const g = (u, ttl) => get(u, ttl, 4).catch((e) => { errs.push(e.message); return null; });
  const [pnl, stats, value, act, rw, rm, ra] = await Promise.all([
    g(`${PM}/user-pnl?user=${w}&interval=all&fidelity=1d`, 900),
    g(`${PM}/user-stats?user=${w}`, 900),
    g(`${PM}/value?user=${w}`, 300),
    g(`${PM}/activity?user=${w}&limit=40&exclude_deposits_withdrawals=true`, 120),
    g(`${PM}/leaderboard?time_period=week&user=${w}`, 900),
    g(`${PM}/leaderboard?time_period=month&user=${w}`, 900),
    g(`${PM}/leaderboard?time_period=all&user=${w}`, 900)
  ]);
  // positions route is stricter on concurrency: fetch sequentially
  const open = await g(`${PM}/positions?user=${w}&status=OPEN&sort_by=CURRENT_VALUE&limit=25`, 300);
  const wins = await g(`${PM}/positions?user=${w}&status=CLOSED&sort_by=REALIZED_PNL&sort_direction=DESC&limit=8`, 900);
  const losses = await g(`${PM}/positions?user=${w}&status=CLOSED&sort_by=REALIZED_PNL&sort_direction=ASC&limit=8`, 900);
  const s = curveFrom(pmData(pnl) && pmData(pnl).points);
  const st = pmData(stats) || {};
  const ap = st.all_time_pnl || {};
  const pos = (r) => ({ title: r.title, event: r.event_title, group: r.group_item_title, slug: r.event_slug, icon: r.icon, outcome: r.outcome, size: r.current_size, total: r.total_size,
    avg: r.avg_price, price: r.current_price, val: r.current_value, cost: r.entry_cost_usdc || r.total_cost_usdc, rpnl: r.realized_pnl, upnl: r.unrealized_pnl, pnl: r.total_pnl, pct: r.percent_pnl, end: r.end_date, last: r.last_event_at, cond: r.condition_id, status: r.status });
  const rk = (d) => { const x = pmData(d) || {}; return { rank: x.rank_pnl || null, pnl: x.pnl != null ? x.pnl : null, vol: x.volume || null }; };
  const a = pmData(ra) || {};
  return json({
    w, name: a.user_name || (pmData(open) || [])[0]?.name || null, img: a.profile_image || '', x: a.x_username || '', verified: !!a.verified,
    joined: st.join_date || null, trades: st.trades || null, biggestWin: st.biggest_win || null, views: st.views || null,
    allPnl: ap.economic_pnl != null ? ap.economic_pnl : (s.length ? s[s.length - 1].v : null), volume: ap.volume_usdc || a.volume || null,
    value: (pmData(value) || {}).value || null,
    daily: s.map((p) => [p.t, Math.round(p.v * 100) / 100]),
    ranks: { week: rk(rw), month: rk(rm), all: rk(ra) },
    open: (pmData(open) || []).map(pos), wins: (pmData(wins) || []).map(pos), losses: (pmData(losses) || []).map(pos),
    errors: errs,
    activity: (pmData(act) || []).map((x) => ({ type: x.type, side: x.side, title: x.title, outcome: x.outcome, size: x.size, usd: x.usdc_size, price: x.price, ts: x.timestamp, tx: x.transaction_hash, slug: x.event_slug }))
  }, errs.length ? 15 : 300);
}

async function feed(url) {
  const ws = (url.searchParams.get('w') || '').split(',').filter(isAddr).slice(0, 25).map((x) => x.toLowerCase());
  const per = Math.min(+url.searchParams.get('per') || 6, 20);
  const all = [];
  for (let i = 0; i < ws.length; i += 8) {
    // /trades?user= returns nothing right now; /activity works, so read trades from there
    const rs = await Promise.all(ws.slice(i, i + 8).map((w) => get(`${PM}/activity?user=${w}&limit=${per * 3}&exclude_deposits_withdrawals=true`, 60).then((d) => ({ w, d })).catch(() => null)));
    rs.forEach((r) => r && (pmData(r.d) || []).forEach((x) => {
      if (x.type && x.type !== 'TRADE') return;
      const usd = x.usdc_size != null ? x.usdc_size : (x.size || 0) * (x.price || 0);
      if (usd < 1) return;
      all.push({ w: (x.proxy_wallet || r.w).toLowerCase(), name: x.name || x.pseudonym || null, img: x.profile_image || '', side: x.side, outcome: x.outcome, idx: x.outcome_index,
        title: x.title, slug: x.event_slug, cond: x.condition_id, mimg: x.icon || '', size: x.size, price: x.price, usd, ts: x.timestamp, tx: x.transaction_hash });
    }));
  }
  all.sort((a, b) => b.ts - a.ts);
  return json({ trades: all.slice(0, 80) }, 60);
}

async function search(url) {
  const q = (url.searchParams.get('q') || '').trim().replace(/^@/, '');
  if (!q) return json({ results: [] }, 60);
  if (isSol(q)) return json({ results: [{ w: q, chain: 'sol', name: null, img: '' }] }, 300);
  if (isAddr(q)) {
    const lb = await get(`${PM}/leaderboard?time_period=all&user=${q}`, 900).catch(() => null);
    const l = pmData(lb) || {};
    return json({ results: [{ w: q.toLowerCase(), name: l.user_name || null, img: l.profile_image || '', pnl: l.pnl != null ? l.pnl : null }] }, 300);
  }
  const d = await get(`${GAMMA}/public-search?q=${encodeURIComponent(q)}&search_profiles=true&limit_per_type=8`, 300);
  const ps = (d.profiles || []).filter((p) => p.proxyWallet).map((p) => ({ w: p.proxyWallet.toLowerCase(), name: p.name || p.pseudonym, img: p.profileImage || '', exact: (p.name || '').toLowerCase() === q.toLowerCase() }));
  ps.sort((a, b) => b.exact - a.exact);
  return json({ results: ps }, 300);
}


// ---------- Solana (Jupiter Prediction) social layer ----------
const isSol = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s || '');
const U = (x) => (x == null || x === '' ? null : Number(x) / 1e6);
const SOLP = { week: 'weekly', weekly: 'weekly', month: 'monthly', monthly: 'monthly', all: 'all_time', all_time: 'all_time' };
async function solBoard(period) {
  const d = await get(`${JUP}/leaderboards?period=${period}&metric=pnl&limit=100`, 300);
  return (d.data || []).filter((r) => +r.realizedPnlUsd > 0).map((r, i) => ({ rank: i + 1, w: r.ownerPubkey, pnl: U(r.realizedPnlUsd), vol: U(r.totalVolumeUsd),
    n: +r.predictionsCount || 0, wins: +r.correctPredictions || 0, losses: +r.wrongPredictions || 0, wr: parseFloat(r.winRatePct) || 0 }));
}
async function solSmart() {
  const ps = ['all_time', 'monthly', 'weekly'];
  const bs = await Promise.all(ps.map((p) => solBoard(p).catch(() => [])));
  const m = new Map();
  bs.forEach((b, j) => b.forEach((r) => { const x = m.get(r.w) || { w: r.w }; x[ps[j]] = r; m.set(r.w, x); }));
  return m;
}
async function solLb(url) {
  const period = SOLP[(url.searchParams.get('period') || 'weekly').toLowerCase()] || 'weekly';
  const limit = Math.min(+url.searchParams.get('limit') || 50, 100);
  const [rows, all] = await Promise.all([solBoard(period), period === 'all_time' ? null : solBoard('all_time').catch(() => [])]);
  const allMap = new Map((all || rows).map((r) => [r.w, r]));
  return json({ period, rows: rows.slice(0, limit).map((r) => Object.assign(r, { all: allMap.has(r.w) ? allMap.get(r.w).pnl : null, allRank: allMap.has(r.w) ? allMap.get(r.w).rank : null })) }, 300);
}
const solTrade = (t, smart) => ({ chain: 'sol', w: t.ownerPubkey, title: t.eventTitle, market: t.marketTitle, side: t.side, action: t.action, price: U(t.priceUsd), usd: U(t.amountUsd),
  ts: t.timestamp, img: t.eventImageUrl || '', mid: t.marketId, eid: t.eventId, smart: smart && smart.has(t.ownerPubkey) ? 1 : 0 });
function solFill(h) {
  // one history row -> trade, only real fills
  const filled = Number(h.filledContractsDecimal || 0), avg = U(h.avgFillPriceUsd);
  if (!(filled > 0) || !avg) return null;
  const mm = h.marketMetadata || {}, em = h.eventMetadata || {};
  return { chain: 'sol', w: h.ownerPubkey, title: em.title || mm.title, market: mm.title, side: h.isYes ? 'yes' : 'no', action: h.isBuy ? 'buy' : 'sell', price: avg,
    usd: U(h.totalCostUsd) || filled * avg, ts: h.timestamp, img: em.imageUrl || '', mid: h.marketId, eid: h.eventId, tx: h.signature, smart: 1 };
}
async function solFeed(url) {
  const ws = (url.searchParams.get('w') || '').split(',').filter(isSol).slice(0, 10);
  const smart = await solSmart().catch(() => new Map());
  const out = [];
  const g = await get(`${JUP}/trades`, 20).catch(() => ({ data: [] }));
  (g.data || []).forEach((t) => out.push(solTrade(t, smart)));
  const hs = await Promise.all(ws.map((w) => get(`${JUP}/history?ownerPubkey=${w}&start=0&end=40`, 60).catch(() => null)));
  const seen = new Set(out.map((t) => t.w + t.ts + t.mid));
  hs.forEach((h) => (h && h.data || []).forEach((x) => { const t = solFill(x); if (t && !seen.has(t.w + t.ts + t.mid)) { seen.add(t.w + t.ts + t.mid); out.push(t); } }));
  out.sort((a, b) => b.ts - a.ts);
  return json({ trades: out.slice(0, 120) }, 20);
}
function solPos(p) {
  const em = p.eventMetadata || {}, mm = p.marketMetadata || {};
  const t = em.title && mm.title && !/^(yes|no)$/i.test(mm.title) && mm.title !== em.title ? em.title + ' · ' + mm.title : (em.title || mm.title);
  return { title: t, outcome: p.isYes ? 'Yes' : 'No', size: Number(p.contractsDecimal || 0), total: Number(p.contractsDecimal || 0), avg: U(p.avgPriceUsd), price: U(p.markPriceUsd),
    val: U(p.valueUsd), cost: U(p.sizeUsd || p.totalCostUsd), pnl: U(p.pnlUsd), pct: p.pnlUsdPercent, last: p.updatedAt, mid: p.marketId, eid: p.eventId, icon: em.imageUrl || '', status: mm.status };
}
async function solTrader(url) {
  const w = (url.searchParams.get('w') || '').trim();
  if (!isSol(w)) return json({ error: 'w must be a Solana address' }, 10, 400);
  const errs = [];
  const g = (u, ttl) => get(u, ttl).catch((e) => { errs.push(e.message); return null; });
  const [prof, pos, h1, h2, smart] = await Promise.all([
    g(`${JUP}/profiles/${w}`, 120), g(`${JUP}/positions?ownerPubkey=${w}`, 60),
    g(`${JUP}/history?ownerPubkey=${w}&start=0&end=100`, 120), g(`${JUP}/history?ownerPubkey=${w}&start=100&end=200`, 300),
    solSmart().catch(() => new Map())
  ]);
  const p = prof || {};
  const hist = [].concat((h1 && h1.data) || [], (h2 && h2.data) || []);
  // realized pnl per close event -> daily cumulative curve
  const closes = hist.filter((x) => x.realizedPnl != null && x.realizedPnl !== '').map((x) => ({ ts: x.timestamp, pnl: U(x.realizedPnl), x }));
  closes.sort((a, b) => a.ts - b.ts);
  const allPnl = U(p.realizedPnlUsd);
  const seen = closes.reduce((s, c) => s + c.pnl, 0);
  let run = (allPnl != null ? allPnl : seen) - seen; const byDay = new Map();
  closes.forEach((c) => { run += c.pnl; byDay.set(Math.floor(c.ts / 86400) * 86400, run); });
  const daily = [...byDay.entries()].map(([t, v]) => [t, Math.round(v * 100) / 100]);
  if (daily.length < 3) daily.length = 0;
  if (daily.length) daily.unshift([daily[0][0] - 86400, Math.round(((allPnl != null ? allPnl : seen) - seen) * 100) / 100]);
  const res = (c) => { const mm = c.x.marketMetadata || {}, em = c.x.eventMetadata || {}; return { title: em.title && mm.title && !/^(yes|no)$/i.test(mm.title) ? em.title + ' · ' + mm.title : (em.title || mm.title), outcome: c.x.isYes ? 'Yes' : 'No', avg: U(c.x.avgFillPriceUsd), rpnl: c.pnl, last: c.ts, total: Number(c.x.contractsDecimal || 0) }; };
  const wins = closes.filter((c) => c.pnl > 0).sort((a, b) => b.pnl - a.pnl).slice(0, 8).map(res);
  const losses = closes.filter((c) => c.pnl < 0).sort((a, b) => a.pnl - b.pnl).slice(0, 8).map(res);
  const TYPES = { order_filled: 'TRADE', payout_claimed: 'REDEEM', position_lost: 'LOST', position_won: 'WON' };
  const activity = hist.map((x) => {
    const t = TYPES[x.eventType]; const f = solFill(x);
    if (!t && !f) return null;
    const mm = x.marketMetadata || {}, em = x.eventMetadata || {};
    return { type: f ? 'TRADE' : t, side: x.isBuy ? 'BUY' : 'SELL', title: em.title && mm.title && !/^(yes|no)$/i.test(mm.title) ? em.title + ' · ' + mm.title : (em.title || mm.title), outcome: x.isYes ? 'Yes' : 'No',
      size: Number(x.filledContractsDecimal || x.contractsDecimal || 0), usd: f ? f.usd : U(x.payoutAmountUsd), price: f ? f.price : null, ts: x.timestamp, tx: x.signature };
  }).filter(Boolean);
  const sm = smart.get(w) || {};
  const rk = (k) => (sm[k] ? { rank: sm[k].rank, pnl: sm[k].pnl, vol: sm[k].vol } : { rank: null, pnl: null, vol: null });
  const open = ((pos && pos.data) || []).map(solPos).sort((a, b) => (b.val || 0) - (a.val || 0));
  return json({ chain: 'sol', w, name: null, img: '', joined: hist.length ? hist[hist.length - 1].timestamp : null,
    allPnl, volume: U(p.totalVolumeUsd), value: U(p.totalPositionsValueUsd), trades: +p.predictionsCount || null, wins_n: +p.correctPredictions || 0, losses_n: +p.wrongPredictions || 0,
    biggestWin: wins.length ? wins[0].rpnl : null, daily, ranks: { week: rk('weekly'), month: rk('monthly'), all: rk('all_time') },
    open, wins, losses, activity, errors: errs, notFound: !prof }, errs.length ? 15 : 120);
}
async function solIndex() {
  // positions of the top Solana prediction traders, grouped by Jupiter market (max ~45 wallets: Pages subrequest budget)
  const smart = await solSmart();
  const ws = [...smart.values()].map((x) => ({ w: x.w, pnl: Math.max((x.all_time || {}).pnl || 0, (x.monthly || {}).pnl || 0, (x.weekly || {}).pnl || 0) }))
    .sort((a, b) => b.pnl - a.pnl).slice(0, 44);
  const markets = {}, events = {};
  for (let i = 0; i < ws.length; i += 15) {
    const rs = await Promise.all(ws.slice(i, i + 15).map((x) => get(`${JUP}/positions?ownerPubkey=${x.w}`, 300, 2).then((d) => ({ x, d })).catch(() => null)));
    rs.forEach((r) => r && ((r.d && r.d.data) || []).forEach((p) => {
      if ((p.marketMetadata || {}).status && p.marketMetadata.status !== 'open') return;
      const m = markets[p.marketId] || (markets[p.marketId] = { yes: [], no: [] });
      const row = { w: r.x.w, chain: 'sol', smartPnl: r.x.pnl, amt: Number(p.contractsDecimal || 0), avg: U(p.avgPriceUsd), val: U(p.valueUsd), pnl: U(p.pnlUsd) };
      m[p.isYes ? 'yes' : 'no'].push(row);
      events[p.eventId] = (events[p.eventId] || 0) + 1;
    }));
  }
  return json({ updated: Date.now(), wallets: ws.length, markets, events }, 600);
}

export async function onRequestGet(ctx) {
  const url = new URL(ctx.request.url);
  const route = url.pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
  const cache = caches.default;
  const ku = new URL(url.toString()); ku.searchParams.set('__v', '3');
  const key = new Request(ku.toString(), { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit;
  let res;
  try {
    if (route === 'markets') res = await listMarkets(url);
    else if (route === 'battle') res = await battle(url);
    else if (route === 'leaderboard') res = await leaderboard(url);
    else if (route === 'cards') res = await cards(url);
    else if (route === 'trader') res = await trader(url);
    else if (route === 'feed') res = await feed(url);
    else if (route === 'search') res = await search(url);
    else if (route === 'sol-lb') res = await solLb(url);
    else if (route === 'sol-feed') res = await solFeed(url);
    else if (route === 'sol-trader') res = await solTrader(url);
    else if (route === 'sol-index') res = await solIndex();
    else res = json({ error: 'unknown route', routes: ['markets', 'battle', 'leaderboard', 'cards', 'trader', 'feed', 'search', 'sol-lb', 'sol-feed', 'sol-trader', 'sol-index'] }, 60, 404);
  } catch (e) {
    return json({ error: String(e && e.message || e) }, 5, 502);
  }
  if (res.status === 200) ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}
