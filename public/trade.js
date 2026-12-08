/* SMORT.PM live market + Jupiter Prediction trade flow (user's Phantom signs; nothing is signed server-side). */
(function () {
  var API = 'https://api.jup.ag/prediction/v1';
  var USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  var DEFAULT_MARKET = 'POLY-7287077'; // Jensen Huang out as NVIDIA CEO again by December 31, 2026
  var qs = new URLSearchParams(location.search);
  var MARKET = qs.get('m') || DEFAULT_MARKET;
  var T = window.SmortTrade = { market: null, event: null, amt: '10', error: null };

  var last = 0;
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function api(path, opt, tries) {
    tries = tries == null ? 3 : tries;
    var wait = Math.max(0, last + 2100 - Date.now()); // keyless limit: 0.5 req/s
    return sleep(wait).then(function () {
      last = Date.now();
      return fetch(API + path, opt);
    }).then(function (r) {
      return r.text().then(function (txt) {
        var j = null; try { j = JSON.parse(txt); } catch (e) {}
        if (r.status === 429 && tries > 0) return sleep(2500).then(function () { return api(path, opt, tries - 1); });
        if (!r.ok) { var err = new Error((j && (j.message || j.error)) || ('HTTP ' + r.status)); err.code = j && j.code; err.status = r.status; throw err; }
        return j;
      });
    });
  }
  function cents(micro) { if (micro == null) return '…'; var c = Number(micro) / 10000; return (c < 10 && c % 1 ? c.toFixed(1) : Math.round(c)) + '¢'; }
  function usd(micro) { return '$' + (Number(micro) / 1e6).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function bigUsd(micro) { var v = Number(micro) / 1e6; return v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + Math.round(v); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function rerender() { if (window.DC && DC.instance) DC.instance.forceUpdate(); }

  T.title = function () {
    var m = T.market, e = T.event;
    if (!m) return T.error ? 'Market unavailable' : 'Loading live market…';
    var et = e && e.metadata && e.metadata.title;
    if (et && et.indexOf('...') >= 0) return et.replace(/\.\.\.\s*\?/, ' ' + m.title + '?').replace('...', ' ' + m.title);
    if (et && et !== m.title && !/^(yes|no)$/i.test(m.title)) return et + ' — ' + m.title;
    return et || m.title;
  };
  T.view = function () {
    var m = T.market, p = (m && m.pricing) || {};
    var yesP = p.buyYesPriceUsd, noP = p.buyNoPriceUsd;
    var ends = m && m.closeTime ? new Date(m.closeTime * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }).toUpperCase() : '';
    var cat = (T.event && T.event.category || '').toUpperCase();
    return {
      id: MARKET,
      link: 'https://jup.ag/prediction',
      title: T.title(),
      img: (m && m.imageUrl) || (T.event && T.event.metadata && T.event.metadata.imageUrl) || '',
      meta: m ? [cat, 'ENDS ' + ends, 'VIA JUPITER PREDICTION', (m.provider || '').toUpperCase() + ' LIQUIDITY'].filter(Boolean).join(' · ') : (T.error ? 'COULD NOT LOAD MARKET' : 'LOADING…'),
      badge: T.error ? 'API ERROR · ' + T.error : m ? '● LIVE · ' + (m.status || '').toUpperCase() + (T.event && T.event.volumeUsd ? ' · ' + bigUsd(T.event.volumeUsd) + ' VOL' : '') : '○ CONNECTING TO JUPITER',
      badgeColor: T.error ? '#FF8BA0' : '#14F195', badgeBorder: T.error ? 'rgba(255,92,122,.4)' : 'rgba(20,241,149,.4)',
      yesNow: cents(yesP), noNow: cents(noP),
      yesX: yesP ? Math.round(yesP / 10000) + '%' : '50%', noX: noP ? Math.round(noP / 10000) + '%' : '50%',
      amt: T.amt,
      est: function (side) { var pr = side === 'no' ? noP : yesP; var a = parseFloat(T.amt); return pr && a > 0 ? (a / (pr / 1e6)).toFixed(1) : '…'; }
    };
  };

  function load() {
    return api('/markets/' + encodeURIComponent(MARKET)).then(function (m) {
      T.market = m; T.error = null; rerender();
      if (m.eventId && !T.event) return api('/events/' + encodeURIComponent(m.eventId)).then(function (e) { T.event = e.data || e; rerender(); }).catch(function () {});
    }).catch(function (e) { T.error = e.message; rerender(); });
  }

  /* amount input: keep value without re-rendering (so typing isn't interrupted) */
  document.addEventListener('input', function (e) {
    if (!e.target.matches || !e.target.matches('[data-amt]')) return;
    T.amt = e.target.value.replace(/[^0-9.]/g, '');
    var side = (document.querySelector('[data-trade]') || {}).getAttribute ? document.querySelector('[data-trade]').getAttribute('data-side') : 'yes';
    var est = document.querySelector('[data-est]'); if (est) est.textContent = T.view().est(side);
  });

  /* ---------- modal ---------- */
  function modal(html) {
    var m = document.getElementById('smort-modal');
    if (!m) {
      m = document.createElement('div'); m.id = 'smort-modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
      m.style.cssText = 'position:fixed; inset:0; z-index:900; display:flex; align-items:center; justify-content:center; background:rgba(0,0,0,.7); backdrop-filter:blur(6px); padding:20px; font-family:Figtree,sans-serif; color:#F4F1FA';
      m.addEventListener('click', function (e) { if (e.target === m || (e.target.closest && e.target.closest('[data-close]'))) close(); });
      document.body.appendChild(m);
    }
    m.innerHTML = '<div style="width:min(460px,100%); border-radius:24px; background:#0E0E14; border:1px solid rgba(255,255,255,.14); padding:24px; box-shadow:0 30px 80px rgba(0,0,0,.7)">' + html + '</div>';
    m.style.display = 'flex';
    return m;
  }
  function close() { var m = document.getElementById('smort-modal'); if (m) m.style.display = 'none'; }
  function row(k, v, color) { return '<div style="display:flex; justify-content:space-between; gap:12px; padding:9px 0; border-bottom:1px solid rgba(255,255,255,.07); font-size:14px"><span style="color:#8B95A1">' + k + '</span><span style="font-weight:700; text-align:right;' + (color ? 'color:' + color : '') + '">' + v + '</span></div>'; }
  var btn = 'height:46px; padding:0 20px; border-radius:14px; font-family:inherit; font-weight:800; font-size:14px; cursor:pointer;';
  function head(t) { return '<div style="display:flex; justify-content:space-between; align-items:center"><div style="font-family:\'Bricolage Grotesque\'; font-weight:800; font-size:20px">' + t + '</div><button data-close aria-label="Close" style="width:36px; height:36px; border-radius:10px; border:1px solid rgba(255,255,255,.14); background:transparent; color:#fff; cursor:pointer">✕</button></div>'; }
  function errBox(e) {
    var msg = esc(e.message || e);
    if (e.code === 'unsupported_region') msg = '<b>Jupiter blocks prediction-market buys from your region</b> (unsupported_region). Jupiter rejects buy orders from the United States, South Korea and Australia, plus some other regions. Nothing was signed or sent.';
    else if (/insufficient|balance/i.test(msg)) msg = 'Not enough USDC (or SOL for fees) in this wallet. ' + msg;
    return '<div style="margin-top:14px; padding:12px 14px; border-radius:12px; background:rgba(255,92,122,.1); border:1px solid rgba(255,92,122,.35); color:#FFB3C0; font-size:13px; line-height:1.45">' + msg + (e.code ? '<div style="margin-top:6px; font-family:\'JetBrains Mono\'; font-size:11px; color:#8B95A1">code: ' + esc(e.code) + '</div>' : '') + '</div>';
  }

  function b64ToBytes(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function bytesToB64(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }

  /* ---------- trade flow ---------- */
  function startTrade(side) {
    var W = window.SmortWallet;
    var amt = parseFloat(T.amt);
    if (!(amt >= 5)) { W.toast('Minimum order is $5 USDC.'); return; }
    if (!T.market) { W.toast('Market still loading — try again in a second.'); return; }
    var ensure = W.pubkey ? Promise.resolve(W.pubkey) : W.connect();
    ensure.then(function (owner) {
      rerender();
      var isYes = side !== 'no';
      modal(head('Building order…') + '<p style="color:#8B95A1; font-size:14px">Fetching a fresh price and an unsigned transaction from Jupiter. Nothing is signed yet.</p>');
      var fresh;
      api('/markets/' + encodeURIComponent(MARKET)).then(function (m) {
        T.market = m; fresh = m; rerender();
        if (m.status !== 'open') throw new Error('Market is ' + m.status + ', not open for trading.');
        return api('/orders', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ownerPubkey: owner, marketId: MARKET, isYes: isYes, isBuy: true, depositAmount: String(Math.round(amt * 1e6)), depositMint: USDC })
        });
      }).then(function (build) {
        if (!build || !build.transaction) throw new Error('Jupiter returned no transaction' + (build && build.message ? ': ' + build.message : ''));
        var o = build.order || {};
        var price = isYes ? fresh.pricing.buyYesPriceUsd : fresh.pricing.buyNoPriceUsd;
        var sideTxt = isYes ? 'YES' : 'NO', col = isYes ? '#14F195' : '#FF8BA0';
        modal(head('Confirm order') +
          '<div style="margin-top:12px; font-size:15px; font-weight:700; line-height:1.35">' + esc(T.title()) + '</div>' +
          '<div style="margin-top:4px; font-family:\'JetBrains Mono\'; font-size:11px; color:#8B95A1">' + esc(MARKET) + '</div>' +
          '<div style="margin-top:14px">' +
          row('Side', 'BUY ' + sideTxt, col) +
          row('You pay', usd(Math.round(amt * 1e6)) + ' USDC') +
          row('Price now', cents(price)) +
          (o.contractsDecimal ? row('Contracts (est.)', esc(o.contractsDecimal)) : '') +
          (o.maxBuyPriceUsd ? row('Max fill price', cents(o.maxBuyPriceUsd)) : '') +
          (o.estimatedTotalFeeUsd ? row('Est. fees', usd(o.estimatedTotalFeeUsd)) : '') +
          (o.payoutUsd ? row('Max payout if ' + sideTxt + ' wins', usd(o.payoutUsd), col) : '') +
          row('Wallet', W.short(owner)) +
          '</div><p style="font-size:12px; color:#8B95A1; line-height:1.45; margin:14px 0 0">Phantom will ask you to approve this transaction. Jupiter\'s keepers then fill the order on the underlying market.</p>' +
          '<div style="display:flex; gap:10px; margin-top:16px"><button data-close style="' + btn + ' flex:1; border:1px solid rgba(255,255,255,.16); background:transparent; color:#fff">Cancel</button>' +
          '<button id="smort-sign" style="' + btn + ' flex:2; border:0; background:' + col + '; color:#000">Sign in Phantom · ' + sideTxt + '</button></div>');
        document.getElementById('smort-sign').onclick = function () { signAndSend(build, sideTxt, col, o); };
      }).catch(function (e) {
        modal(head('Order not built') + errBox(e) + '<div style="display:flex; justify-content:flex-end; margin-top:16px"><button data-close style="' + btn + ' border:1px solid rgba(255,255,255,.16); background:transparent; color:#fff">Close</button></div>');
      });
    }).catch(function () {});
  }

  function signAndSend(build, sideTxt, col, o) {
    var p = window.SmortWallet.provider();
    var b = document.getElementById('smort-sign'); if (b) { b.disabled = true; b.textContent = 'Waiting for Phantom…'; }
    var tx;
    try { tx = solanaWeb3.VersionedTransaction.deserialize(b64ToBytes(build.transaction)); }
    catch (e) { modal(head('Could not read transaction') + errBox(e)); return; }
    p.signTransaction(tx).then(function (signed) {
      modal(head('Submitting…') + '<p style="color:#8B95A1; font-size:14px">Signed in Phantom. Sending to Jupiter for execution.</p>');
      return api('/execute', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ signedTransaction: bytesToB64(signed.serialize()), context: build.execution && build.execution.context }) });
    }).then(function (r) {
      if (!r || r.status !== 'Success' || !r.signature) throw Object.assign(new Error((r && r.error) || 'Execution failed'), { code: 'execute_failed' });
      var sig = r.signature, url = 'https://solscan.io/tx/' + sig;
      modal(head('Order sent ✓') +
        '<div style="margin-top:12px">' + row('Side', 'BUY ' + sideTxt, col) + (o.orderPubkey ? row('Order', window.SmortWallet.short(o.orderPubkey)) : '') + row('Status', '<span id="smort-status">submitted</span>') + '</div>' +
        '<div style="margin-top:14px; font-size:12px; color:#8B95A1">Transaction signature</div>' +
        '<div style="margin-top:4px; font-family:\'JetBrains Mono\'; font-size:12px; word-break:break-all">' + esc(sig) + '</div>' +
        '<div style="display:flex; gap:10px; margin-top:16px"><a href="' + url + '" target="_blank" rel="noopener" style="' + btn + ' flex:2; display:flex; align-items:center; justify-content:center; background:#fff; color:#000">View on Solscan ↗</a>' +
        '<button data-close style="' + btn + ' flex:1; border:1px solid rgba(255,255,255,.16); background:transparent; color:#fff">Done</button></div>');
      if (o.orderPubkey) pollStatus(o.orderPubkey, 6);
    }).catch(function (e) {
      if (e && (e.code === 4001 || /reject|cancel/i.test(e.message || ''))) { close(); window.SmortWallet.toast('Signature cancelled in Phantom. Nothing was sent.'); return; }
      modal(head('Trade failed') + errBox(e) + '<div style="display:flex; justify-content:flex-end; margin-top:16px"><button data-close style="' + btn + ' border:1px solid rgba(255,255,255,.16); background:transparent; color:#fff">Close</button></div>');
    });
  }

  function pollStatus(orderPk, n) {
    if (n <= 0) return;
    sleep(3000).then(function () { return api('/orders/status/' + orderPk, null, 1); }).then(function (s) {
      var st = s && (s.status || (s.data && s.data.status)); var el = document.getElementById('smort-status');
      if (el && st) el.textContent = st;
      if (st !== 'filled' && st !== 'failed') pollStatus(orderPk, n - 1);
    }).catch(function () { pollStatus(orderPk, n - 1); });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-trade]');
    if (!b) return;
    e.preventDefault();
    var inp = document.querySelector('[data-amt]'); if (inp) T.amt = inp.value.replace(/[^0-9.]/g, '');
    startTrade(b.getAttribute('data-side'));
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  if (window.SmortWallet) SmortWallet.onChange(rerender);

  load();
  setInterval(function () { if (!document.hidden) load(); }, 30000);
})();
