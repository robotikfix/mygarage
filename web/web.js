/* v5.2: refuse to run inside another site's frame (clickjacking); GitHub Pages cannot send frame-ancestors headers */
if (window.top !== window.self) { document.documentElement.style.display = 'none'; try { window.top.location.replace(window.location.href); } catch (e) { } throw new Error('MyGarage cannot be shown inside another page'); }
/* Shared helpers for the MyGarage web pages (portal, provider, admin). Uses config.js of the MyGarage project:
   only the publishable anon key — every permission is enforced by the database (RLS + SQL functions). */
const CFG = Object.assign({ url: '', key: '', whatsappNumber: '2348032516258' }, window.MG_CONFIG || {});
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '₦' + Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 });
const chip = (t, c) => `<span class="chip c-${c}">${esc(t)}</span>`;
const when = s => s ? new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const intl = p => { let d = String(p || '').replace(/\D/g, ''); if (/^0[789][01]\d{8}$/.test(d)) d = '234' + d.slice(1); return d; };
function toast(m) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => t.style.display = 'none', 3500); }
const SES = { token: '', refresh: '', exp: 0, uid: '', email: '' };
try { Object.assign(SES, JSON.parse(sessionStorage.getItem('mgweb-session') || '{}')); } catch (e) { }
function setSes(a) { Object.assign(SES, { token: a.access_token, refresh: a.refresh_token, exp: Date.now() + (a.expires_in || 3600) * 1000, uid: a.user ? a.user.id : SES.uid, email: a.user ? a.user.email : SES.email }); sessionStorage.setItem('mgweb-session', JSON.stringify(SES)); }
// v5.7.1: also cancels the sign-in on the server (an expired pass is renewed first); never waits more than 5 seconds
async function signOut() {
  const s = { ...SES }; sessionStorage.removeItem('mgweb-session'); Object.assign(SES, { token: '', refresh: '', exp: 0, uid: '', email: '' });
  const end = async () => {
    const base = CFG.url.replace(/\/$/, '') + '/auth/v1/', H = { apikey: CFG.key, 'Content-Type': 'application/json' }; let t = s.token;
    if (s.refresh && s.exp && Date.now() > s.exp - 60000) { const r = await fetch(base + 'token?grant_type=refresh_token', { method: 'POST', keepalive: true, headers: H, body: JSON.stringify({ refresh_token: s.refresh }) }); if (!r.ok) return; t = (await r.json()).access_token; }
    await fetch(base + 'logout?scope=local', { method: 'POST', keepalive: true, headers: { ...H, Authorization: 'Bearer ' + t } });
  };
  if (s.token) await Promise.race([end().catch(() => { }), new Promise(ok => setTimeout(ok, 5000))]);
  location.reload();
}
async function req(path, method = 'GET', body, auth = true, extra = {}) {
  if (!CFG.url || !CFG.key) throw Error('The MyGarage cloud is not configured (config.js)');
  if (auth && SES.refresh && Date.now() > SES.exp - 60000) {
    const r = await fetch(CFG.url + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: SES.refresh }) });
    if (r.ok) setSes(await r.json()); else { await signOut(); throw Error('Please sign in again'); }
  }
  const r = await fetch(CFG.url.replace(/\/$/, '') + path, { method, headers: { apikey: CFG.key, Authorization: 'Bearer ' + (auth && SES.token ? SES.token : CFG.key), 'Content-Type': 'application/json', Prefer: 'return=representation', ...extra }, ...(body === undefined ? {} : { body: body instanceof Blob ? body : JSON.stringify(body) }) });
  const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch (e) { }
  if (!r.ok) throw Error((d && (d.message || d.msg || d.error_description || d.error)) || 'Request failed (' + r.status + ')');
  return d;
}
const rest = (p, m, b) => req('/rest/v1/' + p, m, b);
const rpc = (f, a = {}) => req('/rest/v1/rpc/' + f, 'POST', a);
const fn = (f, b) => req('/functions/v1/' + f, 'POST', b || {});
const upload = (bucket, path, file) => req('/storage/v1/object/' + bucket + '/' + path, 'POST', file, true, { 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'false' });
async function fileLink(bucket, path) { const r = await req('/storage/v1/object/sign/' + bucket + '/' + path, 'POST', { expiresIn: 300 }); return CFG.url + '/storage/v1' + r.signedURL; }
function signInForm(el, title, allowSignup, after) {
  el.innerHTML = `<div class="card" style="max-width:420px;margin:30px auto"><h2 style="margin-top:0">${esc(title)}</h2><form id="lf"><label>Email<input name="e" type="email" required autocomplete="username"></label><label>Password<input name="p" type="password" minlength="8" required autocomplete="current-password"></label><div class="row"><button class="or grow">Sign in</button>${allowSignup ? '<button type="button" class="ghost grow" id="su">Create account</button>' : ''}</div><button type="button" class="ghost" id="fg" style="margin-top:8px">Forgot password?</button><p class="small muted">Need help? <a href="https://app.robotikfix.com/legal/support.html">Support</a> · WhatsApp 0803 251 6258</p></form></div>`;
  $('#fg', el).onclick = async () => { const em = $('#lf', el).e.value.trim(); if (!/^\S+@\S+\.\S+$/.test(em)) return toast('Type your email first');
    try { const r = await fetch(CFG.url.replace(/\/$/, '') + '/auth/v1/recover?redirect_to=' + encodeURIComponent(new URL('reset.html', location.href.split(/[?#]/)[0]).href), { method: 'POST', headers: { apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: em }) }); toast(r.status === 429 ? 'A link was sent a moment ago. Wait a minute, then try again.' : 'If that email has an account, a link is on its way. Look in Spam too.'); } catch (x) { toast('No internet connection'); } };
  const go = async signup => { const f = $('#lf', el); try { const a = await req('/auth/v1/' + (signup ? 'signup' : 'token?grant_type=password'), 'POST', { email: f.e.value.trim(), password: f.p.value }, false); if (!a.access_token) return toast('Check your email to confirm, then sign in'); setSes(a); after(); } catch (x) { toast(x.message); } };
  $('#lf', el).onsubmit = e => { e.preventDefault(); go(false); }; if ($('#su', el)) $('#su', el).onclick = () => go(true);
}
/* v5.3.1: Robotik Fix staff must complete a second factor (authenticator-app code) before any staff role works. The database
   enforces it (migration 23: roles only count at aal2); this screen gets the staff member there. Riders and customers skip it. */
async function staffMfaGate(el, after) {
  let st = null, err = ''; try { st = await rpc('mg_staff_mfa_state'); } catch (e) { err = e && e.message || String(e); }
  if (!st) {   // v5.5.3: say why instead of quietly treating the account as non-staff
    el.innerHTML = `<div class="card" style="max-width:460px;margin:30px auto"><h2 style="margin-top:0">Could not check your account</h2><p>The server did not answer the staff check: <code>${esc(err || 'no answer')}</code></p><div class="row"><button class="or" id="mfr">Try again</button><button class="ghost" id="mfo">Sign out</button></div></div>`;
    $('#mfr', el).onclick = () => location.reload(); $('#mfo', el).onclick = signOut; return;
  }
  if (!st || !st.staff || st.aal === 'aal2') return after();
  const u = await req('/auth/v1/user'), totp = (u.factors || []).filter(f => f.factor_type === 'totp'), ver = totp.find(f => f.status === 'verified');
  if (ver) return codeForm(ver.id, null);
  for (const f of totp) await req('/auth/v1/factors/' + f.id, 'DELETE').catch(() => { });   // an earlier set-up that was never finished
  const e = await req('/auth/v1/factors', 'POST', { factor_type: 'totp', friendly_name: 'Robotik Fix staff ' + new Date().toISOString().slice(0, 10), issuer: 'Robotik MyGarage' });
  codeForm(e.id, e.totp);
  function codeForm(fid, t) {
    const qr = t && t.qr_code ? (t.qr_code.startsWith('data:') ? t.qr_code : 'data:image/svg+xml;utf-8,' + encodeURIComponent(t.qr_code)) : '';
    el.innerHTML = `<div class="card" style="max-width:460px;margin:30px auto"><h2 style="margin-top:0">${t ? 'Set up two-step sign-in' : 'Two-step sign-in'}</h2>
      ${t ? `<p>Staff accounts need a second step. Install an authenticator app (Google Authenticator, Microsoft Authenticator or Authy), then scan this code:</p>
      <div style="text-align:center"><img src="${qr}" alt="QR code for the authenticator app" width="200" height="200" style="background:#fff;padding:8px;border-radius:12px"></div>
      <p class="small">Can't scan? Enter this key in the app: <code id="mfasecret" style="word-break:break-all">${esc(t.secret || '')}</code></p>` : '<p>Enter the 6-digit code from your authenticator app.</p>'}
      <form id="mf"><label>6-digit code<input id="mfac" name="c" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
      <button class="or" style="width:100%">${t ? 'Turn on and continue' : 'Continue'}</button></form>
      <p class="small muted">Lost your phone? Another administrator removes the old authenticator in the Supabase dashboard (Authentication → Users), then you set it up again.</p>
      <button class="ghost sm" id="mfx">Sign out</button></div>`;
    $('#mfx', el).onclick = signOut;
    $('#mf', el).onsubmit = async ev => { ev.preventDefault(); const code = $('#mfac', el).value.trim(); if (!/^\d{6}$/.test(code)) return toast('Enter the 6 digits');
      try { const ch = await req('/auth/v1/factors/' + fid + '/challenge', 'POST', {}); const s = await req('/auth/v1/factors/' + fid + '/verify', 'POST', { challenge_id: ch.id, code }); setSes(s); toast('Two-step sign-in complete'); after(); }
      catch (x) { toast(/invalid|code/i.test(x.message) ? 'That code is not right. Wait for a new one and try again' : x.message); } };
    $('#mfac', el).focus();
  }
}
function tabs(el, list, cur, onPick) { el.innerHTML = list.map(([k, l]) => `<button data-k="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join(''); $$('button', el).forEach(b => b.onclick = () => onPick(b.dataset.k)); }
const CATS = ['Mechanic workshop', 'Tyre & wheel', 'Vulcanizer', 'Panel beater & paint', 'Auto electrician', 'AC specialist', 'Towing', 'Parts dealer', 'Car wash', 'Vehicle papers agent', 'Insurance agent', 'Driving school'];
