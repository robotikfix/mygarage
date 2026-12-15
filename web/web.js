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
function signOut() { sessionStorage.removeItem('mgweb-session'); location.reload(); }
async function req(path, method = 'GET', body, auth = true, extra = {}) {
  if (!CFG.url || !CFG.key) throw Error('The MyGarage cloud is not configured (config.js)');
  if (auth && SES.refresh && Date.now() > SES.exp - 60000) {
    const r = await fetch(CFG.url + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: SES.refresh }) });
    if (r.ok) setSes(await r.json()); else return signOut();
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
  el.innerHTML = `<div class="card" style="max-width:420px;margin:30px auto"><h2 style="margin-top:0">${esc(title)}</h2><form id="lf"><label>Email<input name="e" type="email" required autocomplete="username"></label><label>Password<input name="p" type="password" minlength="8" required autocomplete="current-password"></label><div class="row"><button class="or grow">Sign in</button>${allowSignup ? '<button type="button" class="ghost grow" id="su">Create account</button>' : ''}</div></form></div>`;
  const go = async signup => { const f = $('#lf', el); try { const a = await req('/auth/v1/' + (signup ? 'signup' : 'token?grant_type=password'), 'POST', { email: f.e.value.trim(), password: f.p.value }, false); if (!a.access_token) return toast('Check your email to confirm, then sign in'); setSes(a); after(); } catch (x) { toast(x.message); } };
  $('#lf', el).onsubmit = e => { e.preventDefault(); go(false); }; if ($('#su', el)) $('#su', el).onclick = () => go(true);
}
function tabs(el, list, cur, onPick) { el.innerHTML = list.map(([k, l]) => `<button data-k="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join(''); $$('button', el).forEach(b => b.onclick = () => onPick(b.dataset.k)); }
const CATS = ['Mechanic workshop', 'Tyre & wheel', 'Vulcanizer', 'Panel beater & paint', 'Auto electrician', 'AC specialist', 'Towing', 'Parts dealer', 'Car wash', 'Vehicle papers agent', 'Insurance agent', 'Driving school'];
