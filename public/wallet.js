/* SMORT.PM wallet: Phantom connect / disconnect, shared across pages. */
(function () {
  var KEY = 'smort.wallet';
  var W = window.SmortWallet = { pubkey: null, listeners: [] };

  function provider() {
    if (window.phantom && window.phantom.solana && window.phantom.solana.isPhantom) return window.phantom.solana;
    if (window.solana && window.solana.isPhantom) return window.solana;
    return null;
  }
  W.provider = provider;
  W.short = function (k) { return k ? k.slice(0, 4) + '…' + k.slice(-4) : ''; };

  /* ---- toast ---- */
  W.toast = function (html, ms) {
    var t = document.getElementById('smort-toast');
    if (!t) {
      t = document.createElement('div'); t.id = 'smort-toast'; t.setAttribute('role', 'status');
      t.style.cssText = 'position:fixed; left:50%; bottom:28px; transform:translateX(-50%); z-index:1000; max-width:min(560px,92vw); padding:14px 18px; border-radius:16px; background:#14141B; border:1px solid rgba(255,255,255,.16); color:#F4F1FA; font:500 14px/1.45 Figtree,sans-serif; box-shadow:0 20px 60px rgba(0,0,0,.6)';
      document.body.appendChild(t);
    }
    t.innerHTML = html; t.style.display = 'block';
    clearTimeout(t._h); t._h = setTimeout(function () { t.style.display = 'none'; }, ms || 6000);
  };

  function notInstalled() {
    var here = encodeURIComponent(location.href), ref = encodeURIComponent(location.origin);
    var mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    W.toast('<b>Phantom not found.</b> ' + (mobile
      ? '<a href="https://phantom.app/ul/browse/' + here + '?ref=' + ref + '" style="color:#14F195">Open SMORT.PM in the Phantom app →</a>'
      : 'Install the <a href="https://phantom.app/download" target="_blank" rel="noopener" style="color:#14F195">Phantom extension</a>, then reload this page.'), 9000);
  }

  function set(pk) {
    W.pubkey = pk || null;
    try { pk ? localStorage.setItem(KEY, pk) : localStorage.removeItem(KEY); } catch (e) {}
    paint();
    W.listeners.forEach(function (f) { try { f(W.pubkey); } catch (e) {} });
  }
  W.onChange = function (f) { W.listeners.push(f); };

  function paint() {
    document.querySelectorAll('[data-wallet]').forEach(function (b) {
      var lab = b.querySelector('[data-wallet-label]'), dot = b.querySelector('[data-wallet-dot]');
      if (lab) lab.textContent = W.pubkey ? W.short(W.pubkey) : 'Connect';
      if (dot) dot.style.display = W.pubkey ? 'inline-block' : 'none';
      b.setAttribute('aria-label', W.pubkey ? 'Wallet ' + W.pubkey + ' (click to disconnect)' : 'Connect Phantom wallet');
      b.title = W.pubkey ? W.pubkey + ' · click to disconnect' : 'Connect Phantom';
    });
  }

  W.connect = function () {
    var p = provider();
    if (!p) { notInstalled(); return Promise.reject(new Error('Phantom not installed')); }
    return p.connect().then(function (r) { set((r && r.publicKey ? r.publicKey : p.publicKey).toString()); return W.pubkey; })
      .catch(function (e) { W.toast('Connection cancelled' + (e && e.message ? ': ' + e.message : '') + '.'); throw e; });
  };
  W.disconnect = function () {
    var p = provider();
    try { p && p.disconnect && p.disconnect(); } catch (e) {}
    set(null); W.toast('Wallet disconnected.', 3000);
  };

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-wallet]');
    if (!b) return;
    e.preventDefault();
    if (W.pubkey) { if (confirm('Disconnect ' + W.short(W.pubkey) + '?')) W.disconnect(); }
    else W.connect().catch(function () {});
  }, true);
  document.addEventListener('dc:render', paint);

  function init() {
    paint();
    var saved = null; try { saved = localStorage.getItem(KEY); } catch (e) {}
    var p = provider();
    if (p) {
      p.on && p.on('accountChanged', function (pk) { set(pk ? pk.toString() : null); });
      p.on && p.on('disconnect', function () { set(null); });
      if (saved) p.connect({ onlyIfTrusted: true })
        .then(function (r) { set((r && r.publicKey ? r.publicKey : p.publicKey).toString()); })
        .catch(function () { set(null); });
    } else if (saved) {
      set(null);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
