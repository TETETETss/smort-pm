# SMORT.PM

Social copy-trading for Solana prediction markets. See what top prediction-market wallets believe, follow them, and join their side in one Phantom transaction via Jupiter Prediction Markets.

Live: https://smort-pm.pages.dev

Built during the Solana "Perps and Prediction Markets" hackathon (Dec 1-8, 2026).

## Stack
- Static pages in `public/` (HTML + small JS, `dc-lite.js` template renderer, `@solana/web3.js` vendored)
- Cloudflare Pages Function `functions/api/[[route]].js`: edge-cached proxy to the Jupiter Prediction API and Polymarket public data APIs
- Phantom wallet connect (`public/wallet.js`), Jupiter order flow (`public/trade.js`)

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
