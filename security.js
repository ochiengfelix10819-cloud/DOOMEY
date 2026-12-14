// Fingerprint login (passkeys): add, list and remove the logins saved on this account.
(function () {
  var addBtn = document.getElementById('addBtn');
  var listBox = document.getElementById('pkList');
  var msgBox = document.getElementById('message');

  function say(text, isError) {
    msgBox.textContent = text;
    msgBox.className = 'message ' + (isError ? 'error' : 'success');
    msgBox.style.display = 'block';
  }
  function friendly(e, fallback) {
    var code = e && (e.code || e.error_code) || '';
    if (code === 'passkey_disabled') return 'Fingerprint login is not switched on for DOOMEY yet.';
    if (code === 'webauthn_credential_exists') return 'This device is already saved on your account.';
    if (code === 'too_many_passkeys') return 'You have reached the maximum number of saved logins. Remove one first.';
    return fallback;
  }
  function when(v) { try { return new Date(v).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); } catch (e) { return ''; } }

  document.getElementById('logoutLink').addEventListener('click', async function (ev) {
    ev.preventDefault();
    try { await supabaseClient.auth.signOut(); } catch (e) {}
    window.location.href = 'index.html';
  });

  function row(p) {
    var item = document.createElement('div'); item.className = 'pk-item';
    var info = document.createElement('div');
    var name = document.createElement('strong'); name.textContent = p.friendly_name || 'Saved login';
    var meta = document.createElement('small');
    meta.textContent = 'Added: ' + when(p.created_at) + (p.last_used_at ? ' • Last used: ' + when(p.last_used_at) : '');
    info.appendChild(name); info.appendChild(document.createElement('br')); info.appendChild(meta);
    var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'btn btn-outline pk-remove'; rm.textContent = 'Remove';
    rm.addEventListener('click', async function () {
      if (!confirm('Remove this fingerprint login?')) return;
      rm.disabled = true;
      var r = await supabaseClient.auth.passkey.delete({ passkeyId: p.id });
      if (r && r.error) { rm.disabled = false; say(friendly(r.error, 'Something went wrong. Please try again.'), true); return; }
      say('Fingerprint login removed.', false);
      refresh();
    });
    item.appendChild(info); item.appendChild(rm);
    return item;
  }

  async function refresh() {
    var r = await supabaseClient.auth.passkey.list();
    listBox.textContent = '';
    if (r && r.error) { say('Could not load your saved logins.', true); return; }
    var items = (r && r.data) || [];
    if (!items.length) {
      var empty = document.createElement('p'); empty.className = 'auth-sub'; empty.textContent = 'No fingerprint login added yet.';
      listBox.appendChild(empty); return;
    }
    items.forEach(function (p) { listBox.appendChild(row(p)); });
  }

  async function init() {
    if (!window.PublicKeyCredential) { say('Fingerprint login is not available in this browser. Try Chrome or Edge on your phone or computer.', true); return; }
    if (!supabaseClient.auth || typeof supabaseClient.auth.registerPasskey !== 'function' || !supabaseClient.auth.passkey) {
      say('Fingerprint login is not available right now. Please try again later.', true); return;
    }
    var s = await supabaseClient.auth.getSession();
    if (!s || !s.data || !s.data.session) { window.location.href = 'login.html'; return; }
    addBtn.disabled = false;
    await refresh();
  }

  addBtn.addEventListener('click', async function () {
    addBtn.disabled = true;
    try {
      var r = await supabaseClient.auth.registerPasskey();
      if (r && r.error) throw r.error;
      say('Fingerprint login added. Next time, tap "Log in with fingerprint" on the login page.', false);
      await refresh();
    } catch (e) {
      try { console.warn('DOOMEY passkey register', e && (e.code || e.name), e && e.message); } catch (x) {}
      say(friendly(e, 'Could not add fingerprint login. You may have cancelled it, or this device does not support it.'), true);
    }
    addBtn.disabled = false;
  });

  init();
})();
