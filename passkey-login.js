// "Log in with fingerprint" on the login page.
// The newer Supabase library that supports passkeys is loaded only when the button is tapped,
// so the normal password login keeps using the library it always used.
(function () {
  var LIBS = [
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js',
    'https://unpkg.com/@supabase/supabase-js@2.120.0/dist/umd/supabase.js'
  ];
  var box = document.getElementById('passkeyBox');
  var btn = document.getElementById('passkeyBtn');
  if (!box || !btn) return;
  if (!window.PublicKeyCredential) return;       // this browser cannot do it: keep the button hidden
  box.hidden = false;

  var client = null;
  function load(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = function () { reject(new Error('load')); };
      document.head.appendChild(s);
    });
  }
  async function getClient() {
    if (client) return client;
    var previous = window.supabase;
    var ok = false;
    for (var i = 0; i < LIBS.length && !ok; i++) {
      try { await load(LIBS[i]); ok = !!(window.supabase && window.supabase.createClient); } catch (e) {}
    }
    var lib = window.supabase;
    window.supabase = previous;
    if (!ok || !lib) throw new Error('load');
    client = lib.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storage: dmAuthStorage, experimental: { passkey: true } } });
    return client;
  }
  function friendly(e) {
    var code = e && (e.code || e.error_code || e.name) || '';
    if (e && e.message === 'load') return 'Network problem. Check your internet and try again.';
    if (code === 'passkey_disabled') return 'Fingerprint login is not switched on for DOOMEY yet.';
    if (code === 'webauthn_credential_not_found') return 'No fingerprint login found for this device. Log in with your password, then add it under "Fingerprint login".';
    if (code === 'email_not_confirmed') return 'Please confirm your email first. Check your inbox (and spam folder) for the link we sent.';
    if (code === 'user_banned') return 'This account cannot log in.';
    return 'Fingerprint login did not complete. You may have cancelled it, or this device has no saved login for DOOMEY. Log in with your password instead.';
  }

  btn.addEventListener('click', async function () {
    var remember = document.getElementById('remember');
    try { localStorage.setItem('dm_remember', remember && !remember.checked ? '0' : '1'); } catch (e) {}
    btn.disabled = true;
    var label = btn.textContent;
    btn.textContent = 'Please wait...';
    try {
      var c = await getClient();
      if (!c.auth || typeof c.auth.signInWithPasskey !== 'function') throw new Error('unsupported');
      var res = await c.auth.signInWithPasskey();
      if (res && res.error) throw res.error;
      if (!res || !res.data || !res.data.session) throw new Error('nosession');
      showMessage('Logged in! Redirecting...', false);
      setTimeout(function () { window.location.href = 'dashboard.html'; }, 800);
    } catch (e) {
      try { console.warn('DOOMEY passkey login', e && (e.code || e.name), e && e.message); } catch (x) {}
      showMessage(friendly(e), true);
      btn.disabled = false;
      btn.textContent = label;
    }
  });
})();
