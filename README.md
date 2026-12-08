# SMORT.PM

Social copy-trading for Solana prediction markets. See what top prediction-market wallets believe, follow them, and join their side in one Phantom transaction via Jupiter Prediction Markets.

Live: https://smort-pm.pages.dev

Built during the Solana "Perps and Prediction Markets" hackathon (Dec 1-8, 2026).

## Stack
- Static pages in `public/` (HTML + small JS, `dc-lite.js` template renderer, `@solana/web3.js` vendored)
- Cloudflare Pages Function `functions/api/[[route]].js`: edge-cached proxy to the Jupiter Prediction API
- Phantom wallet connect (`public/wallet.js`), Jupiter order flow (`public/trade.js`)

## Data: Jupiter Prediction API only
Every number on the site comes from `https://api.jup.ag/prediction/v1` (keyless), proxied and cached by `functions/api/[[route]].js`:

| SMORT route | Jupiter endpoints | Used by |
|---|---|---|
| `/api/lb?period=all_time\|monthly\|weekly&sort=pnl\|volume\|win_rate` | `GET /leaderboards` (+ `summary`) | Traders, Home (Top Aura) |
| `/api/trader?w=<wallet>` | `GET /profiles/{wallet}`, `GET /positions?ownerPubkey=`, `GET /history?ownerPubkey=` | Trader page |
| `/api/feed?w=<wallets>` | `GET /trades` (live feed), `GET /history?ownerPubkey=` | Home (SMORT Buy), Markets sidebar |
| `/api/markets?cat=&n=&q=` | `GET /events`, `GET /events/search`, `GET /events/{id}` + smart index | Home, Markets |
| `/api/battle?m=<marketId>&f=<wallets>` | `GET /markets/{id}`, `GET /events/{id}`, `GET /positions`, `GET /history`, `GET /trades` | Battle |
| `/api/search?q=` | `GET /profiles/{wallet}`, `GET /leaderboards`, `GET /events/search` | Traders search, Markets search |
| `/api/index` | `GET /positions?ownerPubkey=` for up to 45 top leaderboard wallets | "Smart money" on markets/battles |

- Smart = wallet with positive realized PnL in the Jupiter top 100 (weekly, monthly or all-time), or a wallet you follow.
- Default follows (first visit) = top 10 wallets by all-time realized PnL on the Jupiter leaderboard. Follows live in `localStorage` (`smort.follows.v2.<phantom pubkey|default>`).
- Trading: browser → Jupiter `POST /orders` → Phantom signs → Jupiter `POST /execute`.
- Jupiter wallets have no usernames or profile photos; avatars are generic, picked per wallet.
- Responses are edge-cached (20 s – 10 min) to stay gentle on the keyless rate limit.

## Run locally
```
npm install
npm run dev
```

## Deploy
Pushes to `main` deploy via GitHub Actions (needs repo secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`).
Auto-deploy enabled Dec 8 2026.

## Editing
Always `git pull` before making changes; more than one editor pushes to `main`.
