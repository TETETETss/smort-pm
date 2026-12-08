// SMORT.PM data API (Cloudflare Pages Function).
// Read-only proxy + aggregation over the Jupiter Prediction API only, cached at the edge.
const JUP = 'https://api.jup.ag/prediction/v1';
const UA = { 'user-agent': 'smort-pm/2.0 (+https://smort-pm.pages.dev)', accept: 'application/json' };
const VER = 'jup3';

const json = (d, ttl = 60, status = 200) => new Response(JSON.stringify(d), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${Math.min(ttl, 30)}, s-maxage=${ttl}`, 'access-control-allow-origin': '*' }
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Every upstream call goes through the Cloudflare cache (cf.cacheTtl) so repeat requests don't hit Jupiter.
async function get(url, ttl = 60, tries = 3) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(url, { headers: UA, cf: { cacheTtl: ttl, cacheEverything: true } });
    if (r.status === 429 || r.status >= 500) { await sleep(2000 * (i + 1)); continue; }
    if (!r.ok) throw new Error(`${r.status} ${url.split('?')[0].replace(JUP, '')}`);
    return r.json();
  }
  throw new Error(`rate limited ${url.split('?')[0].replace(JUP, '')}`);
}
const isSol = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s || '');
const U = (x) => (x == null || x === '' ? null : Number(x) / 1e6);
const PERIOD = { week: 'weekly', weekly: 'weekly', month: 'monthly', monthly: 'monthly', all: 'all_time', all_time: 'all_time' };
const METRIC = { pnl: 'pnl', volume: 'volume', vol: 'volume', win_rate: 'win_rate', winrate: 'win_rate', wr: 'win_rate' };
const mtitle = (em, mm) => (em.title && mm.title && !/^(yes|no)$/i.test(mm.title) && mm.title !== em.title ? em.title + ' · ' + mm.title : (em.title || mm.title));

// ---------- leaderboards ----------
async function board(period, metric = 'pnl') {
  const d = await get(`${JUP}/leaderboards?period=${period}&metric=${metric}&limit=100`, 300);
  const rows = (d.data || []).map((r, i) => ({ rank: i + 1, w: r.ownerPubkey, pnl: U(r.realizedPnlUsd), vol: U(r.totalVolumeUsd),
    n: +r.predictionsCount || 0, wins: +r.correctPredictions || 0, losses: +r.wrongPredictions || 0, wr: parseFloat(r.winRatePct) || 0 }));
  const s = (d.summary || {})[period] || {};
  return { rows, summary: { vol: U(s.totalVolumeUsd), n: +s.predictionsCount || 0 } };
}
// smart = wallets with positive realized PnL in the top 100 of the weekly, monthly or all-time Jupiter PnL leaderboard
async function smartMap() {
  const ps = ['all_time', 'monthly', 'weekly'];
  const bs = await Promise.all(ps.map((p) => board(p).catch(() => ({ rows: [] }))));
  const m = new Map();
  bs.forEach((b, j) => b.rows.filter((r) => r.pnl > 0).forEach((r) => { const x = m.get(r.w) || { w: r.w }; x[ps[j]] = r; m.set(r.w, x); }));
  return m;
}
async function lb(url) {
  const period = PERIOD[(url.searchParams.get('period') || 'all_time').toLowerCase()] || 'all_time';
  const metric = METRIC[(url.searchParams.get('sort') || 'pnl').toLowerCase()] || 'pnl';
  const limit = Math.min(+url.searchParams.get('limit') || 100, 100);
  const [b, all] = await Promise.all([board(period, metric), period === 'all_time' && metric === 'pnl' ? null : board('all_time').catch(() => ({ rows: [] }))]);
  const allMap = new Map((all || b).rows.map((r) => [r.w, r]));
  const rows = b.rows.slice(0, limit).map((r) => Object.assign(r, { all: allMap.has(r.w) ? allMap.get(r.w).pnl : null, allRank: allMap.has(r.w) ? allMap.get(r.w).rank : null }));
  return json({ period, sort: metric, summary: b.summary, rows }, 300);
}

// ---------- positions index of the smart wallets ----------
function posRow(p, w, extra) {
  return Object.assign({ w, amt: Number(p.contractsDecimal || 0), avg: U(p.avgPriceUsd), val: U(p.valueUsd), cost: U(p.totalCostUsd || p.sizeUsd), pnl: U(p.pnlUsd), side: p.isYes ? 'yes' : 'no' }, extra || {});
}
async function smartIndex() {
  const smart = await smartMap();
  // up to 45 wallets: interleave the weekly, monthly and all-time top PnL lists (active traders hold open positions)
  const all = [...smart.values()].map((x) => ({ w: x.w, pnl: Math.max((x.all_time || {}).pnl || 0, (x.monthly || {}).pnl || 0, (x.weekly || {}).pnl || 0), rank: (x.all_time || {}).rank || null, x }));
  const lists = ['weekly', 'monthly', 'all_time'].map((k) => all.filter((r) => r.x[k]).sort((a, b) => a.x[k].rank - b.x[k].rank));
  const ws = [], got = new Set();
  for (let i = 0; ws.length < 45 && i < 100; i++) lists.forEach((l) => { const r = l[i]; if (r && !got.has(r.w) && ws.length < 45) { got.add(r.w); ws.push(r); } });
  const markets = {};
  for (let i = 0; i < ws.length; i += 15) {
    const rs = await Promise.all(ws.slice(i, i + 15).map((x) => get(`${JUP}/positions?ownerPubkey=${x.w}`, 600, 2).then((d) => ({ x, d })).catch(() => null)));
    rs.forEach((r) => r && ((r.d && r.d.data) || []).forEach((p) => {
      if ((p.marketMetadata || {}).status && p.marketMetadata.status !== 'open') return;
      const m = markets[p.marketId] || (markets[p.marketId] = { eid: p.eventId, yes: [], no: [] });
      m[p.isYes ? 'yes' : 'no'].push(posRow(p, r.x.w, { smartPnl: r.x.pnl, rank: r.x.rank }));
    }));
  }
  return { updated: Date.now(), wallets: ws.length, markets };
}
let idxMemo = null;
async function getIndex(ctx) {
  // shared across routes; cached at the edge for 10 minutes
  if (idxMemo && Date.now() - idxMemo.t < 120000) return idxMemo.v;
  const key = new Request(`https://smort-pm.internal/idx?v=${VER}`);
  const hit = await caches.default.match(key);
  if (hit) { const v = await hit.json(); idxMemo = { t: Date.now(), v }; return v; }
  const v = await smartIndex();
  ctx.waitUntil(caches.default.put(key, new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json', 'cache-control': 's-maxage=600' } })));
  idxMemo = { t: Date.now(), v };
  return v;
}

// ---------- markets ----------
function slimMarket(m) {
  const p = m.pricing || {};
  return { id: m.marketId, title: m.title, status: m.status, close: m.closeTime, open: m.openTime,
    yes: p.buyYesPriceUsd, no: p.buyNoPriceUsd, sellYes: p.sellYesPriceUsd, sellNo: p.sellNoPriceUsd, vol: p.volume, img: m.imageUrl, eventId: m.eventId };
}
const tradable = (m) => m.status === 'open' && m.pricing && m.pricing.buyYesPriceUsd > 0 && m.pricing.buyNoPriceUsd > 0;
function pickMain(markets, idx) {
  const open = (markets || []).filter(tradable);
  const sv = (m) => { const x = idx.markets[m.marketId]; return x ? x.yes.concat(x.no).reduce((s, r) => s + (r.val || 0), 0) : 0; };
  const withSmart = open.filter((m) => sv(m) > 0).sort((a, b) => sv(b) - sv(a));
  if (withSmart.length) return withSmart[0];
  const interesting = open.filter((m) => m.pricing.buyYesPriceUsd >= 30000 && m.pricing.buyYesPriceUsd <= 970000);
  const pool = interesting.length ? interesting : open;
  pool.sort((a, b) => (b.pricing.volume || 0) - (a.pricing.volume || 0));
  return pool[0];
}
function slimEvent(e, main) {
  const md = e.metadata || {};
  return { eventId: e.eventId, title: md.title, cat: e.category, sub: e.subcategory, vol: e.volumeUsd, vol24: e.volume24hr,
    img: md.imageUrl, live: e.isLive, nMarkets: (e.markets || []).length, main: main ? slimMarket(main) : null };
}
function smartSplit(idx, mid) {
  const x = idx.markets[mid] || { yes: [], no: [] };
  const sum = (a) => a.reduce((s, r) => s + (r.val || 0), 0);
  const by = (a) => a.slice().sort((p, q) => (q.val || 0) - (p.val || 0));
  return { yes: by(x.yes).slice(0, 7), no: by(x.no).slice(0, 7), yesN: x.yes.length, noN: x.no.length, yesUsd: sum(x.yes), noUsd: sum(x.no) };
}
async function listMarkets(url, ctx) {
  const cat = url.searchParams.get('cat') || 'all';
  const q = (url.searchParams.get('q') || '').trim();
  const n = Math.min(+url.searchParams.get('n') || 40, 60);
  let api;
  if (q) api = `${JUP}/events/search?query=${encodeURIComponent(q)}&limit=${Math.min(n, 20)}&includeMarkets=true`;
  else {
    api = `${JUP}/events?includeMarkets=true&start=0&end=${n}&sortBy=volume&sortDirection=desc`;
    if (cat !== 'all') api += `&category=${encodeURIComponent(cat)}`;
  }
  const [d, idx] = await Promise.all([get(api, 120), getIndex(ctx).catch(() => ({ markets: {} }))]);
  const evs = (d.data || []).map((e) => slimEvent(e, pickMain(e.markets, idx))).filter((e) => e.main);
  if (!q) {
    // also bring in the open markets the smart wallets actually hold, even if they aren't top-volume
    const have = new Set(evs.map((e) => e.eventId));
    const eids = [...new Set(Object.values(idx.markets || {}).map((x) => x.eid))].filter((id) => id && !have.has(id)).slice(0, 12);
    const more = await Promise.all(eids.map((id) => get(`${JUP}/events/${encodeURIComponent(id)}?includeMarkets=true`, 300, 2).catch(() => null)));
    more.forEach((r) => { const e = r && (r.data || r); if (!e || !e.eventId) return; if (cat !== 'all' && e.category !== cat) return; const ev = slimEvent(e, pickMain(e.markets, idx)); if (ev.main) evs.push(ev); });
  }
  evs.forEach((e) => { e.smart = smartSplit(idx, e.main.id); });
  return json({ updated: Date.now(), cat, q, smartWallets: idx.wallets || 0, events: evs }, 120);
}

// ---------- history helpers ----------
function fill(h) {
  const filled = Number(h.filledContractsDecimal || 0), avg = U(h.avgFillPriceUsd);
  if (!(filled > 0) || !avg) return null;
  const mm = h.marketMetadata || {}, em = h.eventMetadata || {};
  return { w: h.ownerPubkey, title: em.title || mm.title, market: mm.title, side: h.isYes ? 'yes' : 'no', action: h.isBuy ? 'buy' : 'sell', price: avg, size: filled,
    usd: U(h.totalCostUsd) || filled * avg, ts: h.timestamp, img: em.imageUrl || '', mid: h.marketId, eid: h.eventId, tx: h.signature };
}
const tradeRow = (t, smart) => ({ w: t.ownerPubkey, title: t.eventTitle, market: t.marketTitle, side: t.side, action: t.action, price: U(t.priceUsd), usd: U(t.amountUsd),
  size: U(t.priceUsd) ? U(t.amountUsd) / U(t.priceUsd) : null, ts: t.timestamp, img: t.eventImageUrl || '', mid: t.marketId, eid: t.eventId, tx: null, smart: smart && smart.has(t.ownerPubkey) ? 1 : 0 });

// ---------- battle ----------
async function battle(url, ctx) {
  const id = url.searchParams.get('m');
  if (!id) return json({ error: 'm required' }, 10, 400);
  const fol = (url.searchParams.get('f') || '').split(',').filter(isSol).slice(0, 10);
  const m = await get(`${JUP}/markets/${encodeURIComponent(id)}`, 30);
  let ev = null;
  try { const e = await get(`${JUP}/events/${encodeURIComponent(m.eventId)}`, 300); ev = e.data || e; } catch (e) {}
  const [idx, smart] = await Promise.all([getIndex(ctx).catch(() => ({ markets: {} })), smartMap().catch(() => new Map())]);
  const x = idx.markets[id] || { yes: [], no: [] };
  const holders = { yes: x.yes.slice(), no: x.no.slice() };
  const have = new Set(holders.yes.concat(holders.no).map((r) => r.w));
  // followed wallets that aren't in the smart index: read their positions directly
  const extra = fol.filter((w) => !have.has(w));
  const ps = await Promise.all(extra.map((w) => get(`${JUP}/positions?ownerPubkey=${w}`, 120, 2).then((d) => ({ w, d })).catch(() => null)));
  ps.forEach((r) => r && ((r.d && r.d.data) || []).forEach((p) => { if (p.marketId === id) holders[p.isYes ? 'yes' : 'no'].push(posRow(p, r.w, { rank: null })); }));
  // recent fills on this market: histories of the biggest holders + the global live trade feed
  const top = holders.yes.concat(holders.no).sort((a, b) => (b.val || 0) - (a.val || 0)).slice(0, 8).map((r) => r.w);
  const [hs, g] = await Promise.all([
    Promise.all(top.map((w) => get(`${JUP}/history?ownerPubkey=${w}&start=0&end=60`, 120, 2).catch(() => null))),
    get(`${JUP}/trades`, 20).catch(() => ({ data: [] }))
  ]);
  const trades = [], seen = new Set();
  hs.forEach((h) => ((h && h.data) || []).forEach((r) => { if (r.marketId !== id) return; const t = fill(r); if (t && !seen.has(t.tx)) { seen.add(t.tx); trades.push(t); } }));
  (g.data || []).filter((t) => t.marketId === id).forEach((t) => trades.push(tradeRow(t, smart)));
  trades.sort((a, b) => b.ts - a.ts);
  const sm = slimMarket(m);
  const evs = ev ? slimEvent(ev, m) : { title: m.title };
  const rk = (w) => { const s = smart.get(w); return s && s.all_time ? s.all_time.rank : null; };
  ['yes', 'no'].forEach((k) => holders[k].forEach((r) => { r.rank = r.rank || rk(r.w); r.smart = smart.has(r.w) ? 1 : 0; }));
  return json({ updated: Date.now(), market: sm, event: evs, holders, trades: trades.slice(0, 40), smartWallets: idx.wallets || 0 }, 60);
}

// ---------- feed ----------
async function feed(url) {
  const ws = (url.searchParams.get('w') || '').split(',').filter(isSol).slice(0, 12);
  const smart = await smartMap().catch(() => new Map());
  const out = [];
  const g = await get(`${JUP}/trades`, 20).catch(() => ({ data: [] }));
  (g.data || []).forEach((t) => out.push(tradeRow(t, smart)));
  const hs = await Promise.all(ws.map((w) => get(`${JUP}/history?ownerPubkey=${w}&start=0&end=30`, 90, 2).catch(() => null)));
  const seen = new Set(out.map((t) => t.w + t.ts + t.mid));
  hs.forEach((h) => ((h && h.data) || []).forEach((x) => { const t = fill(x); if (t && !seen.has(t.w + t.ts + t.mid)) { seen.add(t.w + t.ts + t.mid); t.smart = smart.has(t.w) ? 1 : 0; out.push(t); } }));
  out.sort((a, b) => b.ts - a.ts);
  return json({ trades: out.slice(0, 150) }, 30);
}

// ---------- trader ----------
function openPos(p) {
  const em = p.eventMetadata || {}, mm = p.marketMetadata || {};
  return { title: mtitle(em, mm), outcome: p.isYes ? 'Yes' : 'No', size: Number(p.contractsDecimal || 0), avg: U(p.avgPriceUsd), price: U(p.markPriceUsd),
    val: U(p.valueUsd), cost: U(p.totalCostUsd || p.sizeUsd), pnl: U(p.pnlUsd), pct: p.pnlUsdPercent != null ? Number(p.pnlUsdPercent) : null, last: p.updatedAt, mid: p.marketId, status: mm.status };
}
async function trader(url) {
  const w = (url.searchParams.get('w') || '').trim();
  if (!isSol(w)) return json({ error: 'w must be a Solana wallet address' }, 10, 400);
  const errs = [];
  const g = (u, ttl) => get(u, ttl).catch((e) => { errs.push(e.message); return null; });
  const [prof, pos, h1, h2, smart] = await Promise.all([
    g(`${JUP}/profiles/${w}`, 120), g(`${JUP}/positions?ownerPubkey=${w}`, 60),
    g(`${JUP}/history?ownerPubkey=${w}&start=0&end=100`, 120), g(`${JUP}/history?ownerPubkey=${w}&start=100&end=200`, 300),
    smartMap().catch(() => new Map())
  ]);
  const p = prof || {};
  const hist = [].concat((h1 && h1.data) || [], (h2 && h2.data) || []);
  // realized PnL per closing event -> cumulative daily curve anchored to the profile's all-time realized PnL
  const closes = hist.filter((x) => x.realizedPnl != null && x.realizedPnl !== '').map((x) => ({ ts: x.timestamp, pnl: U(x.realizedPnl), x }));
  closes.sort((a, b) => a.ts - b.ts);
  const allPnl = U(p.realizedPnlUsd);
  const seen = closes.reduce((s, c) => s + c.pnl, 0);
  const start = (allPnl != null ? allPnl : seen) - seen;
  let run = start; const byDay = new Map();
  closes.forEach((c) => { run += c.pnl; byDay.set(Math.floor(c.ts / 86400) * 86400, run); });
  const daily = [...byDay.entries()].map(([t, v]) => [t, Math.round(v * 100) / 100]);
  if (daily.length) daily.unshift([daily[0][0] - 86400, Math.round(start * 100) / 100]);
  const res = (c) => { const mm = c.x.marketMetadata || {}, em = c.x.eventMetadata || {}; return { title: mtitle(em, mm), outcome: c.x.isYes ? 'Yes' : 'No', avg: U(c.x.avgFillPriceUsd), rpnl: c.pnl, last: c.ts, total: Number(c.x.filledContractsDecimal || c.x.contractsDecimal || 0), tx: c.x.signature, mid: c.x.marketId }; };
  const wins = closes.filter((c) => c.pnl > 0).sort((a, b) => b.pnl - a.pnl).slice(0, 8).map(res);
  const losses = closes.filter((c) => c.pnl < 0).sort((a, b) => a.pnl - b.pnl).slice(0, 8).map(res);
  const TYPES = { order_filled: 'TRADE', payout_claimed: 'CLAIM', position_lost: 'LOST', position_won: 'WON' };
  const activity = hist.map((x) => {
    const t = TYPES[x.eventType]; const f = fill(x);
    if (!t && !f) return null;
    const mm = x.marketMetadata || {}, em = x.eventMetadata || {};
    return { type: f ? 'TRADE' : t, side: x.isBuy ? 'BUY' : 'SELL', title: mtitle(em, mm), outcome: x.isYes ? 'Yes' : 'No', mid: x.marketId,
      size: Number(x.filledContractsDecimal || x.contractsDecimal || 0), usd: f ? f.usd : U(x.payoutAmountUsd), price: f ? f.price : null, ts: x.timestamp, tx: x.signature };
  }).filter(Boolean);
  const sm = smart.get(w) || {};
  const rk = (k) => (sm[k] ? { rank: sm[k].rank, pnl: sm[k].pnl, vol: sm[k].vol, wr: sm[k].wr, n: sm[k].n } : { rank: null, pnl: null, vol: null });
  const open = ((pos && pos.data) || []).map(openPos).sort((a, b) => (b.val || 0) - (a.val || 0));
  const nW = +p.correctPredictions || 0, nL = +p.wrongPredictions || 0;
  return json({ w, joined: hist.length ? hist[hist.length - 1].timestamp : null, histN: hist.length,
    allPnl, volume: U(p.totalVolumeUsd), value: U(p.totalPositionsValueUsd), predictions: +p.predictionsCount || null, trades: +p.trades || null,
    wins_n: nW, losses_n: nL, winRate: nW + nL ? nW / (nW + nL) * 100 : null,
    biggestWin: wins.length ? wins[0].rpnl : null, daily, ranks: { week: rk('weekly'), month: rk('monthly'), all: rk('all_time') }, smart: smart.has(w),
    open, wins, losses, activity, errors: errs, notFound: !prof }, errs.length ? 15 : 120);
}

// ---------- search (Jupiter traders + markets) ----------
async function search(url) {
  const q = (url.searchParams.get('q') || '').trim();
  if (!q) return json({ traders: [], markets: [] }, 60);
  const traders = [];
  if (isSol(q)) {
    const p = await get(`${JUP}/profiles/${q}`, 120).catch(() => null);
    if (p) traders.push({ w: q, exact: true, pnl: U(p.realizedPnlUsd), vol: U(p.totalVolumeUsd), n: +p.predictionsCount || 0 });
  } else if (q.length >= 3) {
    // Jupiter traders have no usernames: match the query against wallet addresses on the leaderboards
    const combos = [['all_time', 'pnl'], ['monthly', 'pnl'], ['weekly', 'pnl'], ['all_time', 'volume'], ['all_time', 'win_rate']];
    const bs = await Promise.all(combos.map(([p, m]) => board(p, m).catch(() => ({ rows: [] }))));
    const seen = new Set(), ql = q.toLowerCase();
    bs.forEach((b) => b.rows.forEach((r) => { if (!seen.has(r.w) && r.w.toLowerCase().includes(ql)) { seen.add(r.w); traders.push({ w: r.w, pnl: r.pnl, vol: r.vol, n: r.n }); } }));
  }
  let markets = [];
  if (!isSol(q)) {
    const d = await get(`${JUP}/events/search?query=${encodeURIComponent(q)}&limit=8&includeMarkets=true`, 120).catch(() => ({ data: [] }));
    markets = (d.data || []).map((e) => { const m = pickMain(e.markets, { markets: {} }); return m ? { id: m.marketId, title: (e.metadata || {}).title, market: m.title, yes: m.pricing.buyYesPriceUsd, img: (e.metadata || {}).imageUrl } : null; }).filter(Boolean);
  }
  return json({ traders: traders.slice(0, 20), markets }, 120);
}

async function indexRoute(ctx) { return json(await getIndex(ctx), 300); }

export async function onRequestGet(ctx) {
  const url = new URL(ctx.request.url);
  const route = url.pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
  const cache = caches.default;
  const ku = new URL(url.toString()); ku.searchParams.set('__v', VER);
  const key = new Request(ku.toString(), { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit;
  const R = { markets: listMarkets, battle, lb, feed, trader, search, index: (u, c) => indexRoute(c) };
  let res;
  try {
    res = R[route] ? await R[route](url, ctx) : json({ error: 'unknown route', routes: Object.keys(R) }, 60, 404);
  } catch (e) {
    return json({ error: String(e && e.message || e) }, 5, 502);
  }
  if (res.status === 200) ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}
