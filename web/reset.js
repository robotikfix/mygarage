/* (c) 2026 Robotik Fix Automobile Services Ltd. Choose a new password for the MotaMi cloud account, from the emailed link. */
(() => {
  'use strict';
  const $ = i => document.getElementById(i), C = window.MG_CONFIG || {}, say = t => { $('m').textContent = t; };
  const h = new URLSearchParams(location.hash.slice(1)), tok = h.get('access_token');
  history.replaceState(null, '', location.pathname);   // the one-time key does not stay in the address bar or history
  if (!C.url || !C.key || !tok || h.get('type') !== 'recovery') return say(h.get('error') ? 'This link has expired or was already used. In MotaMi, press “Forgot password?” and use the newest email.' : 'This link is incomplete. In MotaMi, press “Forgot password?” and use the link in the email.');
  const U = C.url.replace(/\/$/, '') + '/auth/v1/', H = { apikey: C.key, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
  say('Type a new password for your MotaMi cloud account.'); $('f').hidden = false; $('a').focus();
  $('f').onsubmit = async e => {
    e.preventDefault(); const p = $('a').value;
    if (p.length < 8) { say('Use at least 8 characters.'); return $('a').focus(); }
    if (p !== $('b').value) { say('The two passwords are not the same.'); return $('b').focus(); }
    $('g').disabled = true;
    try {
      const r = await fetch(U + 'user', { method: 'PUT', headers: H, body: JSON.stringify({ password: p }) }), j = await r.json().catch(() => ({}));
      if (r.ok) { $('f').reset(); $('f').hidden = true; fetch(U + 'logout?scope=global', { method: 'POST', headers: H }).catch(() => {}); return say('Your password is changed and you are signed out on every device. Close this page, open MotaMi and sign in with the new password.'); }
      const c = (j.error_code || '') + ' ' + (j.msg || j.message || '');
      say(/same/i.test(c) ? 'That is your old password. Choose a different one.' : /weak|characters/i.test(c) ? 'That password is too easy to guess. Choose a longer one.' : /aal2|insufficient/i.test(c) ? 'Your account uses two-step sign-in, so it cannot be changed here. Contact support.' : r.status === 401 || r.status === 403 ? 'This link has expired. Press “Forgot password?” in MotaMi again.' : 'That did not work. Wait a minute and try again.');
    } catch (x) { say('No internet connection. Connect, then press Save again.'); }
    $('g').disabled = false;
  };
})();
