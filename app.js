'use strict';
/* v5.2: refuse to run inside another site's frame (clickjacking); GitHub Pages cannot send frame-ancestors headers */
if (window.top !== window.self) { document.documentElement.style.display = 'none'; try { window.top.location.replace(window.location.href); } catch (e) { } throw new Error('MyGarage cannot be shown inside another page'); }
/* Robotik MyGarage v3.0 — personal fleet manager for owners of 1–10 vehicles.
   Local-first (this device). Optional Robotik Fix cloud inbox via config.js (same MyGarage Supabase schema as v1.1–v2.8). */

const CFG = Object.assign({ url: '', key: '', whatsappNumber: '2348032516258', allowSignup: false, offlinePublicJwk: null }, window.MG_CONFIG || {});
const VERSION = '5.7.3';
/* v5.3.2 QR scan counter. A printed or posted QR code opens MyGarage at ?src=<code>. The app notes the code once (and whether
   this phone had opened that code before), removes it from the address so a bookmark or the installed app never counts again,
   and sends only "code + first time on this phone" to the anonymous counter when the cloud is on. Nothing about the person. */
(function scanSource() {
  try {
    const u = new URL(location.href), src = (u.searchParams.get('src') || '').toLowerCase();
    if (!u.searchParams.has('src')) return;
    u.searchParams.delete('src'); history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(src)) return;
    const seen = JSON.parse(localStorage.getItem('mg-scans') || '{}'), q = JSON.parse(localStorage.getItem('mg-scanq') || '[]');
    q.push({ src, first: !seen[src] }); seen[src] = seen[src] || new Date().toISOString().slice(0, 10);
    localStorage.setItem('mg-scans', JSON.stringify(seen)); localStorage.setItem('mg-scanq', JSON.stringify(q.slice(-20)));
  } catch (e) { }
})();
async function scanFlush() {   // queued until the cloud is switched on and the phone is online; sent anonymously (never tied to an account)
  if (typeof cloudOn !== 'function' || !cloudOn() || !navigator.onLine) return;
  let q; try { q = JSON.parse(localStorage.getItem('mg-scanq') || '[]'); } catch (e) { q = []; }
  while (q.length) {
    try { await api('/rest/v1/rpc/mg_scan_hit', 'POST', { p_src: q[0].src, p_first: !!q[0].first }, false); } catch (e) { if (!/Unknown code|22023/.test(String(e && e.message))) break; }
    q.shift(); localStorage.setItem('mg-scanq', JSON.stringify(q));
  }
}
const WS = {
  name: 'Robotik Fix Automobile Services Ltd.',
  address: '142 Lekki-Epe Expressway, Ikate, Lekki, Lagos',
  phone: '0803 251 6258', tel: '+2348032516258', email: String(CFG.email || ''),
  wa: String(CFG.whatsappNumber || '2348032516258').replace(/\D/g, '')
};
const KEY = SEC.storageKey(), LEGACY = 'robotik-mygarage-v1:guest', MAXV = 10;

/* ---------- utilities ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const num = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return isFinite(n) ? n : 0; };
const money = n => '₦' + Math.round(num(n)).toLocaleString('en-NG');
const km = n => Math.round(num(n)).toLocaleString('en-NG') + ' km';
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => iso(new Date());
const parseD = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const fdate = s => s ? parseD(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const daysTo = s => Math.round((parseD(s) - parseD(today())) / 86400000);
const addMonths = (s, m) => { const d = parseD(s); d.setMonth(d.getMonth() + Number(m)); return iso(d); };
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return iso(d); };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const inDays = n => n < 0 ? plural(-n, 'day') + ' overdue' : n === 0 ? 'Due today' : 'in ' + plural(n, 'day');

/* ---------- state ---------- */
const blank = () => ({
  ver: 3, profile: { name: '', phone: '' },
  vehicles: [], drivers: [], fuel: [], trips: [], maint: [], docs: [], expenses: [],
  fixdocs: [], requests: [], cloudCache: [], orders: [], ddocs: [], glovebox: [], garages: [], checks: [], renewals: [], incidents: [], aiLib: [], feedback: [],
  cloud: {}, rem: {}, settings: { remindDays: 30, remindKm: 1000, theme: 'light', lastPopup: '', lastNotify: '', trusted: { name: '', phone: '' } },
  ui: { vehicle: '' }
});
let S;
function load() {
  if (SEC.st.locked) return blank();
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { d = null; }
  if (d && d.enc === 1) return blank();
  return normalize(d);
}
function normalize(d) {
  const b = blank();
  if (!d || typeof d !== 'object') return b;
  try { const c = SEC.cleanData(d); Object.assign(d, c); } catch (e) { return b; }
  for (const k of ['fuel', 'trips', 'expenses', 'maint', 'checks', 'incidents']) (d[k] || []).forEach(r => { if (r.byDriver && r.sent && !r.dstate) { r.dstate = 'opened'; r.openedAt = r.sent; } delete r.sent; });
  (d.renewals || []).forEach(r => { if (r.status && !['Requested', 'Cancelled'].includes(r.status) && !r.serverStatus) { r.myNote = (r.myNote ? r.myNote + ' · ' : '') + 'You marked it ' + r.status; r.status = 'Requested'; } });
  for (const k of Object.keys(b)) if (d[k] === undefined || (Array.isArray(b[k]) && !Array.isArray(d[k]))) d[k] = b[k];
  // beta reports are not a records store, so check their shape here (they can arrive from an imported backup)
  d.feedback = d.feedback.filter(f => f && typeof f === 'object' && typeof f.text === 'string' && SEC.ID_RE.test(String(f.id || ''))).slice(-30)
    .map(f => ({ id: f.id, date: /^\d{4}-\d{2}-\d{2}$/.test(f.date) ? f.date : today(), kind: ['bug', 'idea', 'design', 'praise'].includes(f.kind) ? f.kind : 'idea', severity: ['low', 'medium', 'high', 'critical'].includes(f.severity) ? f.severity : null, where: String(f.where || '').slice(0, 80), text: f.text.slice(0, 2000), contact: String(f.contact || '').slice(0, 40), consent: f.consent === true, ...(f.shot && SEC.ID_RE.test(String(f.shot.id || '')) ? { shot: { id: f.shot.id, pending: true } } : {}), device: f.device && typeof f.device === 'object' ? f.device : {}, status: f.status === 'sent' ? 'sent' : 'queued', serverId: String(f.serverId || '').slice(0, 64) }));
  d.settings = Object.assign(b.settings, d.settings || {});
  d.ui = Object.assign(b.ui, d.ui || {});
  return d;
}
function save() {
  if (SEC.st.locked) return;
  if (SEC.st.key) return void SEC.persist(KEY, S);
  if (SEC.pendingPin()) return;   // migration in progress: the staged encrypted copy is the source of truth
  // no PIN: sign-in refresh tokens are never written to storage (v5.2.1); keys only exist in PIN profiles (see requirePin)
  try { localStorage.setItem(KEY, JSON.stringify(S, (k, v) => k === 'refresh' ? undefined : v)); } catch (e) { toast('Could not save — device storage is full'); }
}
S = load();

const V = id => S.vehicles.find(v => v.id === id);
const D = id => S.drivers.find(d => d.id === id);
const vname = id => { const v = V(id); return v ? v.name : 'Unknown vehicle'; };
const curV = () => S.ui.vehicle && V(S.ui.vehicle) ? S.ui.vehicle : '';
const forV = arr => curV() ? arr.filter(r => r.vehicleId === curV()) : arr;

/* ---------- file attachments (IndexedDB, this device only) ---------- */
const FILES = SEC.FILESTORE;
async function openAttachment(id) {   // v5.3: photos open in the app (over any open form); PDFs open in the phone's viewer
  try {
    const b = await FILES.get(id); if (!b) return toast('File not found on this device'); const u = URL.createObjectURL(b);
    if (!/^image\//.test(b.type)) { window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60000); return; }
    const back = document.activeElement, o = document.createElement('div'); o.className = 'pview'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Document preview');
    o.innerHTML = `<div class="pvbar"><span>Preview</span><button type="button" class="btn sm" id="pvx">Close</button></div><img alt="Attached document" src="${u}">`;
    const close = () => { o.remove(); URL.revokeObjectURL(u); back && back.focus && back.focus(); };
    document.body.appendChild(o); $('#pvx', o).onclick = close; o.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }); $('#pvx', o).focus();
  } catch (e) { toast('Could not open file'); }
}

/* ---------- schemas ---------- */
const DOC_TYPES = ['Insurance (Third party)', 'Insurance (Comprehensive)', 'Vehicle licence', 'Roadworthiness certificate', 'Proof of ownership', 'Hackney permit', 'Number plate', 'Local government permit', 'Customs papers', 'Warranty', 'Other'];
const MAINT_KINDS = ['Service (oil & filters)', 'Repair', 'Tyres', 'Wheel alignment & balancing', 'Brakes', 'Battery', 'Air conditioning', 'Electrical', 'Suspension', 'Body & paint', 'Inspection', 'Other'];
const EXP_CATS = ['Toll', 'Parking', 'Car wash', 'Fine', 'Towing', 'Accessories', 'Tracker / subscription', 'Other'];
const FIX_KINDS = ['Job card', 'Quotation', 'Invoice', 'Inspection report', 'Receipt'];
const DDOC_TYPES = ["Driver's licence", 'National ID / NIN slip', 'Guarantor form', 'Passport photograph', 'LASDRI card', 'Medical certificate', 'Police clearance', 'Employment letter', 'Other'];
const GLOVE_CATS = ['Receipt', 'Service report', "Owner's manual", 'Warranty', 'Purchase papers', 'Photos', 'Other'];
const ORDER_STATUS = ['Requested', 'Quoted', 'Ordered', 'Received', 'Fitted', 'Cancelled'];
const ASK_KINDS = ['Question', 'Book a service', 'Fault report', 'Pickup request', 'Tyres & wheels', 'Brake resurfacing', 'Quotation request'];

const SCHEMA = {
  vehicle: { title: 'Vehicle', icon: '🚗', store: 'vehicles', fields: [
    { k: 'make', l: 'Make', ph: 'e.g. Toyota', g: 'id' }, { k: 'model', l: 'Model', ph: 'e.g. Camry', g: 'id' },
    { k: 'year', l: 'Year', t: 'number', ph: 'e.g. 2015', g: 'id' }, { k: 'plate', l: 'Plate number', req: 1, ph: 'e.g. ABC 123 DE', up: 1 },
    { k: 'odo', l: 'Current odometer (km)', t: 'number', req: 1, ph: 'Reading on the dashboard', int: 1 },
    { k: 'name', l: 'Nickname (optional)', ph: 'e.g. Mummy\'s car', hint: 'What you call it. Leave blank to use make and model' },
    { k: 'vin', l: 'VIN / chassis number', adv: 1, up: 1 },
    { k: 'colour', l: 'Colour', adv: 1 }, { k: 'fuelType', l: 'Fuel', t: 'select', o: ['Petrol', 'Diesel', 'CNG', 'Hybrid', 'Electric'], adv: 1 },
    { k: 'tyreSize', l: 'Tyre size (e.g. 215/60R16)', adv: 1, up: 1 },
    { k: 'serviceKm', l: 'Service every (km)', t: 'number', def: 5000, adv: 1, int: 1 }, { k: 'serviceMonths', l: 'or every (months)', t: 'number', def: 6, adv: 1, int: 1 },
    { k: 'photo', l: 'Photo (optional)', t: 'file', accept: 'image/*', adv: 1 }, { k: 'notes', l: 'Notes', t: 'textarea', adv: 1 }] },
  driver: { title: 'Driver', icon: '🧑‍✈️', store: 'drivers', fields: [
    { k: 'name', l: 'Full name', req: 1 }, { k: 'phone', l: 'Phone', t: 'tel' }, { k: 'licenceNo', l: "Driver's licence number" },
    { k: 'licenceExpiry', l: 'Licence expiry', t: 'date' }, { k: 'vehicleId', l: 'Usually drives', t: 'vehicle', opt: 1 },
    { k: 'pay', l: 'Monthly pay (₦, optional)', t: 'number' }, { k: 'guarantor', l: 'Guarantor / next of kin' }, { k: 'notes', l: 'Notes', t: 'textarea' }] },
  fuel: { title: 'Fuel', icon: '⛽', store: 'fuel', fields: [
    { k: 'vehicleId', l: 'Vehicle', t: 'vehicle', req: 1 }, { k: 'date', l: 'Date', t: 'date', req: 1, def: 'today' },
    { k: 'litres', l: 'Litres', t: 'number', req: 1 }, { k: 'cost', l: 'Amount paid (₦)', t: 'number', req: 1 },
    { k: 'odo', l: 'Odometer (km)', t: 'number', hint: 'Needed for km per litre', int: 1 }, { k: 'full', l: 'Filled the tank', t: 'check', def: true },
    { k: 'station', l: 'Station', adv: 1 }, { k: 'driverId', l: 'Driver', t: 'driver', adv: 1 }, { k: 'att', l: 'Receipt photo', t: 'file', adv: 1 }] },
  trip: { title: 'Trip', icon: '🛣️', store: 'trips', fields: [
    { k: 'vehicleId', l: 'Vehicle', t: 'vehicle', req: 1 }, { k: 'date', l: 'Date', t: 'date', req: 1, def: 'today' },
    { k: 'driverId', l: 'Driver', t: 'driver' }, { k: 'from', l: 'From' }, { k: 'to', l: 'To', req: 1 },
    { k: 'purpose', l: 'Purpose', t: 'select', o: ['Personal', 'Business', 'School run', 'Ride-hailing', 'Delivery', 'Travel', 'Other'] },
    { k: 'startOdo', l: 'Start odometer', t: 'number' }, { k: 'endOdo', l: 'End odometer', t: 'number' },
    { k: 'cost', l: 'Trip costs (tolls, parking) ₦', t: 'number' }, { k: 'income', l: 'Income from trip ₦ (optional)', t: 'number' }, { k: 'notes', l: 'Notes', t: 'textarea' }] },
  maint: { title: 'Maintenance / repair', icon: '🔧', store: 'maint', fields: [
    { k: 'vehicleId', l: 'Vehicle', t: 'vehicle', req: 1 }, { k: 'date', l: 'Date', t: 'date', req: 1, def: 'today' },
    { k: 'kind', l: 'Type', t: 'select', o: MAINT_KINDS }, { k: 'title', l: 'What was done', req: 1 },
    { k: 'odo', l: 'Odometer (km)', t: 'number', int: 1 }, { k: 'cost', l: 'Cost (₦)', t: 'number' }, { k: 'workshop', l: 'Workshop', def: 'Robotik Fix', adv: 1 },
    { k: 'nextDate', l: 'Next due date', t: 'date', hint: 'Leave blank for service: we use your vehicle schedule', adv: 1 }, { k: 'nextKm', l: 'Next due odometer (km)', t: 'number', adv: 1, int: 1 },
    { k: 'att', l: 'Receipt / photo', t: 'file', adv: 1 }, { k: 'notes', l: 'Notes', t: 'textarea', adv: 1 }] },
  doc: { title: 'Insurance / licence paper', icon: '📄', store: 'docs', fields: [
    { k: 'vehicleId', l: 'Vehicle', t: 'vehicle', req: 1 }, { k: 'type', l: 'Paper', t: 'select', o: DOC_TYPES, req: 1 },
    { k: 'issueDate', l: 'Issue / renewal date', t: 'date', hint: 'On the paper. Leave blank if unsure' }, { k: 'expiry', l: 'Expiry date', t: 'date' },
    { k: 'att', l: 'Copy (photo or PDF)', t: 'file' },
    { k: 'ref', l: 'Policy / certificate number', adv: 1 }, { k: 'issuer', l: 'Insurer / issuer', adv: 1 },
    { k: 'cost', l: 'Amount paid (₦)', t: 'number', adv: 1 }, { k: 'notes', l: 'Notes', t: 'textarea', adv: 1 }] },
  expense: { title: 'Other expense', icon: '💳', store: 'expenses', fields: [
    { k: 'vehicleId', l: 'Vehicle', t: 'vehicle', req: 1 }, { k: 'date', l: 'Date', t: 'date', req: 1, def: 'today' },
    { k: 'category', l: 'Category', t: 'select', o: EXP_CATS }, { k: 'amount', l: 'Amount (₦)', t: 'number', req: 1 }, { k: 'notes', l: 'Details' }, { k: 'att', l: 'Receipt photo', t: 'file', adv: 1 }] },
  fixdoc: { title: 'Document from Robotik Fix', icon: '🧾', store: 'fixdocs', fields: [
    { k: 'vehicleId', l: 'Vehicle', t: 'vehicle', req: 1 }, { k: 'kind', l: 'Document', t: 'select', o: FIX_KINDS, req: 1 },
    { k: 'ref', l: 'Number (JC-, QT-, INV-)' }, { k: 'date', l: 'Date', t: 'date', def: 'today' }, { k: 'amount', l: 'Amount (₦)', t: 'number' },
    { k: 'details', l: 'Work / items', t: 'textarea' }, { k: 'att', l: 'PDF or photo', t: 'file' }] },
  ddoc: { title: 'Driver document', icon: '🔐', store: 'ddocs', fields: [
    { k: 'driverId', l: 'Driver', t: 'driverreq', req: 1 }, { k: 'type', l: 'Document', t: 'select', o: DDOC_TYPES, req: 1 },
    { k: 'ref', l: 'Number / reference' }, { k: 'expiry', l: 'Expiry date', t: 'date' }, { k: 'att', l: 'Photo or PDF', t: 'file' }, { k: 'notes', l: 'Notes', t: 'textarea' }] },
  glove: { title: 'Glovebox item', icon: '📁', store: 'glovebox', fields: [
    { k: 'vehicleId', l: 'Vehicle', t: 'vehicle', req: 1 }, { k: 'title', l: 'Title', req: 1 }, { k: 'category', l: 'Category', t: 'select', o: GLOVE_CATS },
    { k: 'date', l: 'Date', t: 'date', def: 'today' }, { k: 'att', l: 'Photo or PDF', t: 'file' }, { k: 'notes', l: 'Notes', t: 'textarea' }] },
  order: { title: 'Order', icon: '📦', store: 'orders', fields: [
    { k: 'vehicleId', l: 'Vehicle', t: 'vehicle', req: 1 }, { k: 'kind', l: 'Type', t: 'select', o: ['Part', 'Tyre', 'Accessory', 'Service', 'Other'] }, { k: 'title', l: 'Item', req: 1 },
    { k: 'partNo', l: 'Part number / size' }, { k: 'qty', l: 'Quantity', t: 'number', def: 1 }, { k: 'supplier', l: 'Supplier', def: 'Robotik Fix' },
    { k: 'status', l: 'Status', t: 'select', o: ORDER_STATUS }, { k: 'amount', l: 'Quoted / paid (₦)', t: 'number' }, { k: 'date', l: 'Date', t: 'date', def: 'today' }, { k: 'notes', l: 'Notes', t: 'textarea' }] },
  garage: { title: 'Garage / provider', icon: '📍', store: 'garages', fields: [
    { k: 'name', l: 'Name', req: 1 }, { k: 'phone', l: 'Phone', t: 'tel' }, { k: 'area', l: 'Area / address' }, { k: 'services', l: 'Services' },
    { k: 'rating', l: 'Your rating', t: 'select', o: ['★★★★★', '★★★★', '★★★', '★★', '★'] }, { k: 'notes', l: 'Notes', t: 'textarea' }] }
};
const STORE_COST = { fuel: 'cost', trips: 'cost', maint: 'cost', docs: 'cost', expenses: 'amount' };

/* ---------- UI primitives ---------- */
let toastT;
function toast(m) { let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); } t.textContent = m; clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 2600); }
let sheetBack = null;
function sheet(html, onMount) {   // v5.3: modal dialog with focus kept inside, Escape to close and focus returned to what opened it
  const back = $('#scrim') ? sheetBack : document.activeElement;
  closeSheet(true); sheetBack = back;
  const s = document.createElement('div'); s.className = 'scrim'; s.id = 'scrim';
  s.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  s.addEventListener('click', e => { if (e.target === s) closeSheet(); });
  const sh = s.firstElementChild, h = sh.querySelector('h2');
  if (h) { if (!h.id) h.id = 'sh-' + uid(); sh.setAttribute('aria-labelledby', h.id); }
  if (sh.querySelector(':scope > h2')) { sh.insertAdjacentHTML('beforeend', `<button type="button" class="sheetx" aria-label="Close">${ico('x')}</button>`); sh.querySelector('.sheetx').onclick = () => closeSheet(); }   // sheets with their own header row (search) keep theirs
  s.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !e.target.closest('.dpop')) { e.preventDefault(); return closeSheet(); }
    if (e.key !== 'Tab') return;
    const fs = [...sh.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]):not(.sr),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')].filter(x => x.offsetParent !== null);
    if (!fs.length) return; const a = fs[0], z = fs[fs.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  });
  document.body.appendChild(s); document.body.style.overflow = 'hidden';
  onMount && onMount(sh);
  const first = (!matchMedia('(pointer:coarse)').matches && sh.querySelector('form input:not([type=hidden]):not(.sr):not([type=checkbox]),form select,form textarea')) || sh.querySelector('h2');   // phones: no keyboard popping up over the form
  if (first) { if (first.tagName === 'H2') first.tabIndex = -1; try { first.focus({ preventScroll: true }); } catch (e) { } }
  return sh;
}
function closeSheet(keep) {
  const s = $('#scrim'); if (s) s.remove(); document.body.style.overflow = '';
  if (!keep && sheetBack) { const b = sheetBack; sheetBack = null; if (document.contains(b) && b.focus) try { b.focus({ preventScroll: true }); } catch (e) { } }
}
const chip = (t, c) => `<span class="chip c-${c}">${esc(t)}</span>`;
const empty = (ic, t, btn) => `<div class="empty"><b>${ic}</b>${esc(t)}${btn ? `<div style="margin-top:10px">${btn}</div>` : ''}</div>`;
const vOpts = (sel, opt) => (opt ? '<option value="">— None —</option>' : '') + S.vehicles.map(v => `<option value="${v.id}" ${v.id === sel ? 'selected' : ''}>${esc(v.name)} · ${esc(v.plate || '')}</option>`).join('');
const dOpts = sel => '<option value="">— Owner / none —</option>' + S.drivers.map(d => `<option value="${d.id}" ${d.id === sel ? 'selected' : ''}>${esc(d.name)}</option>`).join('');

/* ---------- generic form ---------- */
function openForm(type, rec, preset, opts) {
  const sc = SCHEMA[type]; const isNew = !rec; rec = rec || {}; opts = opts || {};
  if (type === 'vehicle' && isNew && S.vehicles.length >= MAXV) return toast(`MyGarage manages up to ${MAXV} vehicles`);
  if (!['vehicle', 'driver', 'garage', 'ddoc'].includes(type) && !S.vehicles.length) return openForm('vehicle');
  if (type === 'ddoc' && !S.drivers.length) { toast('Add a driver first'); return openForm('driver'); }
  const val = f => {
    if (rec[f.k] !== undefined) return rec[f.k];
    if (preset && preset[f.k] !== undefined) return preset[f.k];
    if (f.def === 'today') return today();
    if (f.t === 'vehicle' && !f.opt) return curV() || (S.vehicles[0] || {}).id;
    return f.def ?? '';
  };
  const fid = f => 'ff-' + f.k;
  const field = f => {
    const v = val(f), req = f.req ? ' aria-required="true"' : '';
    const lab = `<span class="${f.req ? 'req' : ''}">${esc(f.l)}</span>${f.req ? '<span class="sr"> (required)</span>' : ''}`;
    const hint = f.hint ? `<span class="fhint" id="${fid(f)}-h">${esc(f.hint)}</span>` : '';
    const desc = ` aria-describedby="${fid(f)}-m${f.hint ? ' ' + fid(f) + '-h' : ''}"`;
    const msg = `<span class="fmsg" id="${fid(f)}-m" aria-live="polite"></span>`;
    switch (f.t) {
      case 'vehicle': return `<label class="f">${lab}<select name="${f.k}"${req}>${vOpts(v, f.opt)}</select></label>`;
      case 'driver': return `<label class="f">${lab}<select name="${f.k}">${dOpts(v)}</select></label>`;
      case 'driverreq': return `<label class="f">${lab}<select name="${f.k}"${req}>${S.drivers.map(d => `<option value="${d.id}" ${d.id === v ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>`;
      case 'select': return `<label class="f">${lab}<select name="${f.k}"${req}>${f.o.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
      case 'textarea': return `<label class="f">${lab}<textarea name="${f.k}">${esc(v)}</textarea></label>`;
      case 'check': return `<label class="chk"><input type="checkbox" name="${f.k}" ${v ? 'checked' : ''}> ${esc(f.l)}</label>`;
      case 'file': return fileFieldHTML(f, rec[f.k] || (preset && preset[f.k]) || null);
      case 'date': return `<label class="f" data-fk="${f.k}">${lab}${hint}<input name="${f.k}" type="date" value="${esc(v)}"${req}${desc}>${msg}</label>`;
      default: return `<label class="f" data-fk="${f.k}">${lab}${hint}<input name="${f.k}" id="${fid(f)}" type="${f.t === 'number' ? 'text' : f.t || 'text'}" ${f.t === 'number' ? `inputmode="${f.int ? 'numeric' : 'decimal'}" autocomplete="off"` : ''} ${f.ph ? `placeholder="${esc(f.ph)}"` : ''} ${f.up ? 'autocapitalize="characters"' : ''} value="${esc(v)}"${req}${desc}>${msg}</label>`;
    }
  };
  const main = sc.fields.filter(f => !f.adv), adv = sc.fields.filter(f => f.adv);
  const advOpen = !isNew && adv.some(f => { const x = rec[f.k]; return x !== undefined && x !== '' && x !== null && String(x) !== String(f.def ?? ''); });
  const grouped = list => { let h = '', idg = []; const flush = () => { if (idg.length) { h += `<div class="fgrid">${idg.map(field).join('')}</div>`; idg = []; } }; for (const f of list) { if (f.g === 'id') idg.push(f); else { flush(); h += field(f); } } flush(); return h; };
  let extra = '';
  if (type === 'fuel') extra = '<p class="small muted" id="fuelcalc" aria-live="polite"></p>';
  const hasReq = sc.fields.some(f => f.req);
  const title = opts.title || `${sc.icon} ${isNew ? 'Add' : 'Edit'} ${esc(sc.title.toLowerCase())}`;
  const html = `<h2 id="fft">${title}</h2>${opts.intro ? `<p class="small muted" style="margin-top:-4px">${opts.intro}</p>` : ''}
    <form id="ff" novalidate aria-labelledby="fft">${hasReq ? '<p class="flegend"><span class="req"></span> Required</p>' : ''}${grouped(main)}${extra}
    ${adv.length ? `<details class="fmore" ${advOpen ? 'open' : ''}><summary>${esc(opts.moreLabel || 'More details (optional)')}</summary>${grouped(adv)}</details>` : ''}
    <div class="row fbtns" style="margin-top:6px"><button type="button" class="btn ghost grow" id="ffx">${esc(opts.cancelLabel || 'Cancel')}</button><button class="btn or grow">${esc(opts.saveLabel || 'Save')}</button></div>
    ${!isNew ? `<button type="button" class="btn ghost block" style="margin-top:10px;color:var(--red)" id="ffdel">Delete</button>` : ''}</form>`;
  const mount = el => {
    const f = $('#ff', el);
    $('#ffx', el).onclick = () => opts.onCancel ? opts.onCancel() : closeSheet();
    if (type === 'fuel') {
      const upd = () => { const l = num(f.litres.value), c = num(f.cost.value); $('#fuelcalc', el).textContent = l && c ? `Price: ${money(c / l)} per litre` : ''; };
      f.litres.addEventListener('input', upd); f.cost.addEventListener('input', upd); upd();
    }
    if (type === 'trip' && isNew) {
      const setStart = () => { const v = V(f.vehicleId.value); if (v && !f.startOdo.value) f.startOdo.value = v.odo || ''; };
      f.vehicleId.onchange = () => { f.startOdo.value = ''; setStart(); }; setStart();
    }
    if (type === 'doc') {   // smart default: most Nigerian vehicle papers run for one year from issue. v5.3.1: a suggested expiry must be confirmed
      const ebox = f.querySelector('[data-fk="expiry"]');
      const suggestNote = e => { ebox.dataset.suggested = '1'; formMsg(f, 'expiry', 'Suggested: one year. Check the expiry on your paper and confirm it.', 'info');
        let c = ebox.querySelector('.fconfirm'); if (!c) { c = document.createElement('span'); c.className = 'fconfirm'; ebox.appendChild(c); }
        c.innerHTML = `<button type="button" class="btn ghost sm">${ico('tick')} Yes, the paper says ${esc(DMY ? DMY.toText(e) : fdate(e))}</button>`;
        c.querySelector('button').onclick = () => { ebox.dataset.suggested = 'ok'; c.remove(); formMsg(f, 'expiry', 'Expiry date confirmed', 'info'); }; };
      const clearSuggest = () => { if (ebox.dataset.suggested === '1') { ebox.dataset.suggested = ''; const c = ebox.querySelector('.fconfirm'); if (c) c.remove(); formMsg(f, 'expiry', '', ''); } };
      const suggest = () => { if (!f.issueDate.value || f.expiry.value || !EXPIRY_REQ.test(f.type.value)) return; const e = addDays(addMonths(f.issueDate.value, 12), -1); f.expiry.value = e; suggestNote(e); };
      f.issueDate.addEventListener('change', suggest);
      f.expiry.addEventListener('change', clearSuggest);   // typed or picked by the person: their own date, no confirmation needed
      if (isNew && preset && preset.expiry) suggestNote(preset.expiry);   // renewals pre-fill a new expiry: also only a suggestion
    }
    for (const fd of sc.fields) if (fd.up && f.elements[fd.k]) f.elements[fd.k].addEventListener('blur', e => { e.target.value = e.target.value.toUpperCase(); if (fd.k === 'plate') e.target.value = fmtPlate(e.target.value); });
    f.addEventListener('focusout', e => { if (e.target.name) { const out = readForm(); if (out) showChecks(f, formChecks(type, out, rec), e.target.name); } });
    f.addEventListener('change', e => { if (e.target.type === 'hidden' && e.target.name) { const out = readForm(); if (out) showChecks(f, formChecks(type, out, rec), e.target.name); } });
    wireFileFields(f);
    if ($('#ffdel', el)) $('#ffdel', el).onclick = () => removeRecord(type, rec.id);
    function readForm() {
      const out = Object.assign({}, rec);
      for (const fd of sc.fields) {
        const inp = f.elements[fd.k]; if (!inp || fd.t === 'file') continue;
        out[fd.k] = fd.t === 'check' ? inp.checked : fd.t === 'number' ? (inp.value.trim() === '' ? '' : num(inp.value.replace(/[,\s₦]/g, ''))) : inp.value.trim();
      }
      return out;
    }
    f.onsubmit = async e => {
      e.preventDefault();
      if (window.DMY && !DMY.commitAll(f)) return toast('Check the date: use day/month/year, e.g. 15/03/2027');
      const out = readForm();
      for (const fd of sc.fields) {
        const inp = f.elements[fd.k]; if (!inp || fd.t === 'file') continue;
        if (fd.t === 'number' && inp.value.trim() !== '' && !/^\s*₦?\s*[\d,]*\.?\d+\s*$/.test(inp.value)) { openAdv(f, fd.k); formMsg(f, fd.k, 'Numbers only, e.g. 12500', 'err'); inp.focus(); return toast(fd.l + ': numbers only'); }
        if (fd.req && (out[fd.k] === '' || out[fd.k] == null)) { openAdv(f, fd.k); formMsg(f, fd.k, 'Required', 'err'); (inp.type === 'hidden' ? inp.closest('.dfield').querySelector('.dtext') : inp).focus(); return toast(fd.l.replace(/\s*\(.*\)$/, '') + ' is required'); }
      }
      const sg = f.querySelector('[data-fk="expiry"][data-suggested="1"]');
      if (sg && f.elements.expiry.value) { formMsg(f, 'expiry', 'Confirm the suggested expiry date, or type the date on your paper', 'err'); (sg.querySelector('.fconfirm button') || sg.querySelector('.dtext')).focus(); return toast('Please confirm the expiry date on your paper'); }
      const checks = formChecks(type, out, rec), errs = checks.filter(c => c.level === 'err');
      showChecks(f, checks);
      if (errs.length) { openAdv(f, errs[0].k); const i = f.elements[errs[0].k]; if (i) (i.type === 'hidden' ? i.closest('.dfield').querySelector('.dtext') : i).focus(); return toast(errs[0].msg); }
      if (type === 'trip' && out.startOdo !== '' && out.endOdo !== '' && out.endOdo < out.startOdo) return toast('End odometer is lower than start');
      if (type === 'vehicle') { out.plate = fmtPlate(out.plate); if (!out.name) out.name = [out.make, out.model].filter(Boolean).join(' ') || out.plate; }
      if (type === 'vehicle' && S.vehicles.some(v => v.id !== rec.id && v.plate && out.plate && v.plate.replace(/\s/g, '').toLowerCase() === out.plate.replace(/\s/g, '').toLowerCase())) { formMsg(f, 'plate', 'Already used by another vehicle', 'err'); return toast('A vehicle with this plate already exists'); }
      for (const fd of sc.fields.filter(x => x.t === 'file')) {
        const inp = f.elements[fd.k]; const box = inp && inp.closest('.fileb');
        if (box && box.dataset.removed === '1' && !(inp.files && inp.files[0])) { if (rec[fd.k] && rec[fd.k].id) FILES.del(rec[fd.k].id); delete out[fd.k]; continue; }
        const file = inp && inp.files && inp.files[0];
        if (file) {
          if (file.size > 8 * 1024 * 1024) return toast('File is larger than 8 MB');
          if (['doc', 'ddoc', 'glove'].includes(type) && !(await requirePin())) return toast('Not saved — a PIN is needed to keep copies of papers');
          const id = (rec[fd.k] && rec[fd.k].id) || uid();
          try { await FILES.put(id, file); out[fd.k] = { id, name: file.name, type: file.type, size: file.size }; } catch (x) { toast('Could not store the file on this device'); }
        }
      }
      if (isNew) { out.id = uid(); out.created = new Date().toISOString(); if (preset) for (const k in preset) if (!(k in out)) out[k] = preset[k]; }
      if (type === 'vehicle') { if (isNew || out.odo !== rec.odo) out.odoDate = today(); }
      const arr = S[sc.store]; const i = arr.findIndex(r => r.id === out.id);
      if (i >= 0) arr[i] = out; else arr.push(out);
      bumpOdo(out.vehicleId, type === 'trip' ? out.endOdo : out.odo, out.date);
      if (S.owner && isNew && ['fuel', 'trip', 'expense', 'maint'].includes(type)) { out.byDriver = true; if (!out.driverId && type !== 'expense' && type !== 'maint') out.driverId = S.me.driverId; }
      if (type === 'fixdoc' && isNew && !out.status) out.status = out.kind === 'Quotation' ? 'Awaiting decision' : out.kind === 'Invoice' ? 'Unpaid' : 'Received';
      const first = type === 'vehicle' && isNew && S.vehicles.length === 1;
      if (first && !S.settings.firstVehicle) S.settings.firstVehicle = today();
      save(); closeSheet(); if (first) nav.page = 'home'; render(); toast(`${sc.title} saved`);
      if (out.byDriver && isNew) setTimeout(() => offerOwnerSend(sc.title), 400);
      if (opts.after) opts.after(out);
      else if (first) setTimeout(() => setupSheet(out.id, true), 350);
    };
  };
  if (opts.into) { opts.into.innerHTML = html; mount(opts.into); return; }
  sheet(html, mount);
}
/* ---------- v5.3 form helpers: inline checks, plates, files ---------- */
const PLATE_RE = /^[A-Z]{3}\s?\d{2,3}\s?[A-Z]{2}$/;
function fmtPlate(p) { const c = String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); const m = /^([A-Z]{3})(\d{2,3})([A-Z]{2})$/.exec(c); return m ? `${m[1]} ${m[2]} ${m[3]}` : String(p || '').toUpperCase().trim(); }
function openAdv(f, k) { const i = f.elements[k]; const d = i && i.closest('details'); if (d) d.open = true; }
function formMsg(f, k, msg, level) {
  const box = f.querySelector(`[data-fk="${k}"]`); if (!box) return;
  if (msg && box.querySelector('.dfield.bad')) msg = '';   // the date box already says what is wrong
  const m = box.querySelector('.fmsg'); const inp = f.elements[k]; const vis = inp && (inp.type === 'hidden' ? inp.closest('.dfield') && inp.closest('.dfield').querySelector('.dtext') : inp);
  if (m) { m.textContent = msg || ''; m.className = 'fmsg' + (msg ? ' ' + (level || 'err') : ''); }
  box.classList.toggle('ferr', !!msg && level === 'err'); box.classList.toggle('fwarn', !!msg && level === 'warn');
  if (vis) { if (msg && level === 'err') vis.setAttribute('aria-invalid', 'true'); else vis.removeAttribute('aria-invalid'); }
}
function showChecks(f, list, only) {
  const by = {}; for (const c of list) if (!by[c.k] || (by[c.k].level !== 'err' && c.level === 'err')) by[c.k] = c;
  $$('[data-fk]', f).forEach(box => { const k = box.dataset.fk; if (only && k !== only && !box.classList.contains('ferr') && !box.classList.contains('fwarn')) return; const c = by[k]; const m = box.querySelector('.fmsg'); if (!c && m && m.classList.contains('info') && only !== k) return; formMsg(f, k, c ? c.msg : '', c ? c.level : ''); });
}
/* what is checked while you type: errors stop the save, warnings only point it out */
function formChecks(type, r, prev) {
  const out = [], err = (k, msg) => out.push({ k, msg, level: 'err' }), warn = (k, msg) => out.push({ k, msg, level: 'warn' });
  const T = today(), yNow = +T.slice(0, 4), v = V(r.vehicleId), has = k => r[k] !== '' && r[k] != null;
  const future = k => { if (has(k) && r[k] > T) err(k, 'This date is in the future'); };
  for (const k of ['cost', 'amount', 'litres', 'odo', 'startOdo', 'endOdo', 'pay', 'qty', 'nextKm', 'year', 'serviceKm', 'serviceMonths', 'income']) if (has(k) && num(r[k]) < 0) err(k, 'Cannot be negative');
  for (const k of ['cost', 'amount']) if (has(k) && num(r[k]) > 100000000) warn(k, 'That is more than ₦100 million. Is it right?');
  if (type === 'vehicle') {
    if (has('plate') && !PLATE_RE.test(fmtPlate(r.plate))) warn('plate', 'Nigerian plates look like ABC 123 DE. You can still save this one.');
    if (has('year') && (num(r.year) < 1950 || num(r.year) > yNow + 1)) err('year', `Use a year from 1950 to ${yNow + 1}`);
    if (has('odo') && num(r.odo) > 2000000) err('odo', 'That is over 2,000,000 km. Check the reading');
    if (has('odo') && prev && prev.odo && num(r.odo) < num(prev.odo)) warn('odo', `Lower than the ${km(prev.odo)} recorded before. Is that right?`);
    if (has('serviceKm') && (num(r.serviceKm) < 500 || num(r.serviceKm) > 50000)) warn('serviceKm', 'Most vehicles are serviced every 3,000 to 15,000 km');
    if (has('vin') && String(r.vin).replace(/\s/g, '').length !== 17) warn('vin', 'Modern VINs have 17 characters. Check it against the chassis plate');
  }
  if (['fuel', 'trip', 'maint', 'expense', 'fixdoc', 'glove', 'order'].includes(type)) future('date');
  if (type === 'fuel') {
    if (has('litres') && num(r.litres) === 0) err('litres', 'Enter the litres you bought');
    if (has('litres') && num(r.litres) > 200) warn('litres', 'More than most tanks hold. Is it right?');
    if (has('litres') && has('cost') && num(r.litres)) { const p = num(r.cost) / num(r.litres); if (p < 200 || p > 3000) warn('cost', `That is ${money(p)} per litre. Check the litres and the amount`); }
  }
  if (['fuel', 'maint'].includes(type) && v && has('odo') && num(r.odo) && num(r.odo) < num(v.odo) && r.date >= (v.odoDate || '')) warn('odo', `Lower than the current reading (${km(v.odo)})`);
  if (type === 'maint' && has('nextDate') && has('date') && r.nextDate <= r.date) err('nextDate', 'Next due date must be after the service date');
  if (type === 'trip' && has('startOdo') && has('endOdo') && num(r.endOdo) < num(r.startOdo)) err('endOdo', 'Lower than the start reading');
  if (type === 'doc') {
    future('issueDate');
    if (has('issueDate') && has('expiry') && r.expiry <= r.issueDate) err('expiry', 'Expiry must be after the issue date');
    else if (has('expiry') && r.expiry < T) warn('expiry', 'Already expired. It will show as expired so you can renew it');
    else if (has('expiry') && r.expiry > addMonths(T, 120)) warn('expiry', 'More than 10 years away. Check the year');
    else if (!has('expiry') && /^(Insurance|Vehicle licence|Roadworthiness)/.test(r.type || '')) warn('expiry', 'Add the expiry date so MyGarage can remind you');
  }
  if ((type === 'driver' && has('licenceExpiry') && r.licenceExpiry < T)) warn('licenceExpiry', 'This licence has expired');
  if (type === 'ddoc' && has('expiry') && r.expiry < T) warn('expiry', 'Already expired');
  return out;
}
function fileFieldHTML(f, cur) {
  const id = 'ff-' + f.k;
  return `<div class="f fileb" data-fk="${f.k}"><span class="flab" id="${id}-l">${esc(f.l)}</span>
    <div class="fprev" ${cur ? '' : 'hidden'}><span class="fthumb" data-thumb="${cur && cur.id ? cur.id : ''}" aria-hidden="true">${ico(cur && /pdf/.test(cur.type || '') ? 'folder' : 'camera')}</span>
    <span class="grow"><b class="fname">${esc(cur ? cur.name || 'Attached file' : '')}</b><span class="fsize">${cur && cur.size ? (cur.size / 1048576).toFixed(1) + ' MB' : ''}</span></span>
    <button type="button" class="btn ghost sm" data-fview ${cur && cur.id ? '' : 'hidden'}>View</button><button type="button" class="btn ghost sm" data-frep>Replace</button><button type="button" class="btn ghost sm" data-fdel aria-label="Remove ${esc(f.l.toLowerCase())}">Remove</button></div>
    <label class="fpick" ${cur ? 'hidden' : ''}><span class="btn ghost block">${ico('camera')} Take photo or choose file</span><input type="file" class="sr" name="${f.k}" accept="${f.accept || 'image/*,application/pdf'}" aria-labelledby="${id}-l"></label></div>`;
}
function wireFileFields(f) {
  $$('.fileb', f).forEach(box => {
    const inp = $('input[type=file]', box), prev = $('.fprev', box), pick = $('.fpick', box), thumb = $('.fthumb', box);
    const showThumb = async blob => { if (blob && /^image\//.test(blob.type)) { const u = URL.createObjectURL(blob); thumb.innerHTML = `<img alt="" src="${u}">`; } };
    if (thumb.dataset.thumb) FILES.get(thumb.dataset.thumb).then(showThumb).catch(() => { });
    $('[data-fview]', box).onclick = () => thumb.dataset.thumb && openAttachment(thumb.dataset.thumb);
    $('[data-frep]', box).onclick = () => inp.click();
    $('[data-fdel]', box).onclick = () => { inp.value = ''; box.dataset.removed = '1'; prev.hidden = true; pick.hidden = false; thumb.dataset.thumb = ''; toast('File will be removed when you save'); };
    inp.onchange = () => { const file = inp.files && inp.files[0]; if (!file) return; box.dataset.removed = ''; $('.fname', box).textContent = file.name; $('.fsize', box).textContent = (file.size / 1048576).toFixed(1) + ' MB' + (file.size > 8 * 1024 * 1024 ? ' — too large (8 MB max)' : ''); $('[data-fview]', box).hidden = true; thumb.innerHTML = ico(/pdf/.test(file.type) ? 'folder' : 'camera'); showThumb(file); prev.hidden = false; pick.hidden = true; };
  });
}
function bumpOdo(vid, odo, date) {
  const v = V(vid); if (!v || odo === '' || odo == null) return;
  if (num(odo) > num(v.odo)) { v.odo = num(odo); v.odoDate = date && date <= today() ? date : today(); }
}
function removeRecord(type, id) {
  const sc = SCHEMA[type];
  if (type === 'vehicle') {
    if (S.vehicles.length <= 1) return toast('Keep at least one vehicle — edit it instead');
    const linked = ['fuel', 'trips', 'maint', 'docs', 'expenses', 'fixdocs', 'orders', 'glovebox', 'incidents'].reduce((n, k) => n + (S[k] || []).filter(r => r.vehicleId === id).length, 0);
    if (!confirm(`Delete ${vname(id)}${linked ? ` and its ${linked} records` : ''}? This cannot be undone.`)) return;
    for (const k of ['fuel', 'trips', 'maint', 'docs', 'expenses', 'fixdocs', 'orders', 'glovebox', 'checks', 'renewals', 'incidents']) S[k] = (S[k] || []).filter(r => r.vehicleId !== id);
    S.drivers.forEach(d => { if (d.vehicleId === id) d.vehicleId = ''; });
    if (S.ui.vehicle === id) S.ui.vehicle = '';
    nav.detail = null;
  } else if (type === 'driver') {
    if (!confirm('Delete this driver and their documents?')) return;
    S.ddocs.filter(d => d.driverId === id).forEach(d => d.att && FILES.del(d.att.id)); S.ddocs = S.ddocs.filter(d => d.driverId !== id);
  } else if (!confirm('Delete this record?')) return;
  const r = S[sc.store].find(x => x.id === id);
  if (r) for (const k of ['att', 'photo', 'snapOdo', 'snapGauge', 'snapPump']) if (r[k] && r[k].id) FILES.del(r[k].id);
  S[sc.store] = S[sc.store].filter(x => x.id !== id);
  save(); closeSheet(); render(); toast('Deleted');
}

/* ---------- vehicle maths ---------- */
function fuelEconomy(vid, list) {
  const f = (list || S.fuel).filter(r => r.vehicleId === vid && num(r.odo) > 0).sort((a, b) => num(a.odo) - num(b.odo));
  let dist = 0, litres = 0, start = null, pending = 0;
  for (const r of f) {
    if (start === null) { if (r.full) start = num(r.odo); continue; }
    pending += num(r.litres);
    if (r.full) { dist += num(r.odo) - start; litres += pending; start = num(r.odo); pending = 0; }
  }
  return litres > 0 && dist > 0 ? dist / litres : 0;
}
function spend(filter) {
  const out = { fuel: 0, maint: 0, docs: 0, expenses: 0, trips: 0 };
  for (const k of Object.keys(out)) for (const r of S[k]) if (filter(r)) out[k] += num(r[STORE_COST[k]]);
  out.total = out.fuel + out.maint + out.docs + out.expenses + out.trips;
  return out;
}
function kmDriven(vid, from) {
  const t = S.trips.filter(r => r.vehicleId === vid && (!from || r.date >= from));
  let d = t.reduce((s, r) => s + Math.max(0, num(r.endOdo) - num(r.startOdo)) * (r.endOdo !== '' && r.startOdo !== '' ? 1 : 0), 0);
  const odos = [...S.fuel, ...S.maint].filter(r => r.vehicleId === vid && num(r.odo) > 0 && (!from || r.date >= from)).map(r => num(r.odo));
  const v = V(vid); if (v && num(v.odo) > 0 && (!from || (v.odoDate || '') >= from)) odos.push(num(v.odo));
  const span = odos.length > 1 ? Math.max(...odos) - Math.min(...odos) : 0;
  return Math.max(d, span);
}
function latestDoc(vid, prefix) {
  return S.docs.filter(d => d.vehicleId === vid && d.type.startsWith(prefix)).sort((a, b) => (b.expiry || b.issueDate || '').localeCompare(a.expiry || a.issueDate || ''))[0];
}
function nextService(v) {
  const last = S.maint.filter(m => m.vehicleId === v.id && /^Service/.test(m.kind || '')).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!last) return null;
  const dueKm = last.nextKm !== '' && last.nextKm != null ? num(last.nextKm) : (num(last.odo) && num(v.serviceKm) ? num(last.odo) + num(v.serviceKm) : 0);
  const dueDate = last.nextDate || (num(v.serviceMonths) ? addMonths(last.date, v.serviceMonths) : '');
  return { last, dueKm, dueDate };
}

/* ---------- reminders (applets) ---------- */
function reminders(includeAll) {
  const out = [], rd = num(S.settings.remindDays) || 30, rk = num(S.settings.remindKm) || 1000;
  const push = (o) => {
    let level = 'ok';
    if ((o.days != null && o.days < 0) || (o.kmLeft != null && o.kmLeft < 0)) level = 'overdue';
    else if ((o.days != null && o.days <= rd) || (o.kmLeft != null && o.kmLeft <= rk)) level = 'soon';
    if (o.level) level = o.level;
    o.level = level;
    const st = S.rem[o.key];
    o.snoozed = st && st.until && st.until > today() && st.sig === o.sig;
    o.done = st && st.done && st.sig === o.sig;
    if (includeAll || (level !== 'ok' && !o.snoozed && !o.done)) out.push(o);
  };
  for (const v of S.vehicles) {
    // papers: newest per type
    const types = [...new Set(S.docs.filter(d => d.vehicleId === v.id && d.expiry).map(d => d.type))];
    for (const t of types) {
      const d = S.docs.filter(x => x.vehicleId === v.id && x.type === t && x.expiry).sort((a, b) => b.expiry.localeCompare(a.expiry))[0];
      push({ key: 'doc:' + v.id + ':' + t, sig: d.expiry, icon: /Insurance/.test(t) ? '🛡️' : '📄', title: t + ' renewal', vehicleId: v.id, due: d.expiry, days: daysTo(d.expiry), act: 'renew', ref: d.id });
    }
    for (const t of ['Insurance', 'Vehicle licence', 'Roadworthiness']) { const d = latestDoc(v.id, t); if (noExpiry(d)) push({ key: 'noexp:' + d.id, sig: 'none', icon: '📄', title: `${t}: add the expiry date`, vehicleId: v.id, level: 'soon', act: 'paper', ref: t, sub: 'Without it MyGarage cannot remind you, and it does not count as valid' }); }
    const miss = ['Insurance', 'Vehicle licence', 'Roadworthiness'].filter(t => !latestDoc(v.id, t));
    if (miss.length) push({ key: 'miss:' + v.id, sig: miss.join(','), icon: '➕', title: miss.length > 1 ? 'Add papers: ' + miss.join(', ').toLowerCase() : `Add ${miss[0].toLowerCase()} details`, vehicleId: v.id, level: 'info', act: 'adddoc', preset: miss[0], sub: 'So we can remind you before they expire' });
    // service
    const ns = nextService(v);
    if (ns) {
      const kmLeft = ns.dueKm ? ns.dueKm - num(v.odo) : null, days = ns.dueDate ? daysTo(ns.dueDate) : null;
      push({ key: 'svc:' + v.id, sig: ns.last.id, icon: '🛢️', title: 'Routine service', vehicleId: v.id, due: ns.dueDate, days, kmLeft, act: 'service' });
    } else push({ key: 'svc0:' + v.id, sig: 'none', icon: '🛢️', title: 'Record your last service', vehicleId: v.id, level: 'info', act: 'service', sub: 'So we can remind you of the next one' });
    // other maintenance with explicit next dates (latest per kind+title)
    const seen = new Set();
    S.maint.filter(m => m.vehicleId === v.id && !/^Service/.test(m.kind || '') && (m.nextDate || m.nextKm)).sort((a, b) => b.date.localeCompare(a.date)).forEach(m => {
      const k = (m.kind + '|' + m.title).toLowerCase(); if (seen.has(k)) return; seen.add(k);
      push({ key: 'mnt:' + m.id, sig: (m.nextDate || '') + (m.nextKm || ''), icon: '🔧', title: m.title, vehicleId: v.id, due: m.nextDate, days: m.nextDate ? daysTo(m.nextDate) : null, kmLeft: m.nextKm ? num(m.nextKm) - num(v.odo) : null, act: 'maint', ref: m.id });
    });
    // odometer freshness
    if (!v.odoDate || daysTo(v.odoDate) < -14) push({ key: 'odo:' + v.id, sig: v.odoDate || 'never', icon: '🧮', title: 'Update mileage', vehicleId: v.id, level: 'info', act: 'odo', sub: v.odoDate ? 'Last updated ' + fdate(v.odoDate) : 'Keeps service reminders accurate' });
  }
  for (const d of S.drivers) if (d.licenceExpiry) push({ key: 'drv:' + d.id, sig: d.licenceExpiry, icon: '🪪', title: `${d.name}'s driver's licence`, vehicleId: d.vehicleId, due: d.licenceExpiry, days: daysTo(d.licenceExpiry), act: 'driver', ref: d.id });
  for (const v of S.vehicles) {
    const c = lastCheck(v.id), p = checkProblems(c).filter(x => !CRIT_KEYS.includes(x.k)), cr = critDefects(v.id);
    if (cr.length) push({ key: 'crit:' + c.id, sig: cr.map(x => x.k).join(','), icon: '🛑', title: 'Do not drive: ' + cr.map(x => x.label.split(' (')[0]).join(', '), vehicleId: v.id, level: 'overdue', act: 'checks', sub: "Critical defect from the driver's check " + fdate(c.date) });
    if (!c) push({ key: 'chk0:' + v.id, sig: 'none', icon: '📋', title: "Do a driver's check", vehicleId: v.id, level: 'info', act: 'check', sub: 'Jack, spanner, extinguisher, spare tyre…' });
    else {
      if (p.length) push({ key: 'chk:' + c.id, sig: c.id, icon: '🧰', title: (p.some(x => KIT_KEYS.includes(x.k)) ? 'Safety kit: ' : 'Check issues: ') + p.slice(0, 3).map(x => x.label.split(' (')[0]).join(', ') + (p.length > 3 ? '…' : ''), vehicleId: v.id, level: 'soon', act: 'checks', sub: plural(p.length, 'issue') + ' from ' + fdate(c.date) });
      else if (-daysTo(c.date) > 7) push({ key: 'chk7:' + v.id, sig: c.id, icon: '📋', title: "Time for a driver's check", vehicleId: v.id, level: 'info', act: 'check', sub: 'Last one ' + fdate(c.date) });
      if (c.extExpiry) push({ key: 'ext:' + v.id, sig: c.extExpiry, icon: '🧯', title: 'Fire extinguisher refill', vehicleId: v.id, due: c.extExpiry, days: daysTo(c.extExpiry), act: 'checks' });
    }
  }
  { const br = backupRisk(); if (br) push({ key: 'bk', sig: lastBackupDate() || 'never', icon: '💾', title: 'Back up your records', level: br.level, act: 'backup', sub: br.text }); }
  for (const i of (S.incidents || []).filter(x => x.status !== 'Closed')) push({ key: 'inc:' + i.id, sig: i.status, icon: '🚨', title: i.status === 'Reported' ? 'Accident report: notify your insurer' : 'Open incident: ' + i.status, vehicleId: i.vehicleId, level: i.status === 'Reported' ? 'soon' : 'info', act: 'incident', ref: i.id, sub: i.type + ' · ' + fdate(i.date) });
  for (const x of S.ddocs) if (x.expiry && x.type !== "Driver's licence") { const d = D(x.driverId); if (d) push({ key: 'dd:' + x.id, sig: x.expiry, icon: '🔐', title: `${d.name}: ${x.type}`, vehicleId: d.vehicleId, due: x.expiry, days: daysTo(x.expiry), act: 'ddoc', ref: x.id }); }
  for (const f of S.fixdocs) {
    if (f.kind === 'Quotation' && f.status === 'Awaiting decision') push({ key: 'fq:' + f.id, sig: f.id, icon: '🧾', title: 'Quotation awaiting your decision', vehicleId: f.vehicleId, level: 'soon', act: 'fixdoc', ref: f.id, sub: (f.ref || '') + ' · ' + money(f.amount) });
    if (f.kind === 'Invoice' && f.status === 'Unpaid') push({ key: 'fi:' + f.id, sig: f.id, icon: '💳', title: 'Unpaid Robotik Fix invoice', vehicleId: f.vehicleId, level: 'soon', act: 'fixdoc', ref: f.id, sub: (f.ref || '') + ' · ' + money(f.amount) });
  }
  for (const r of S.cloudCache) for (const d of (r.mg_workshop_docs || [])) if (d.kind === 'Quotation' && !(d.mg_quote_decisions && (Array.isArray(d.mg_quote_decisions) ? d.mg_quote_decisions.length : d.mg_quote_decisions)))
    push({ key: 'cq:' + d.id, sig: d.id, icon: '🧾', title: 'Quotation awaiting your decision', level: 'soon', act: 'cloud', sub: (d.reference || '') + ' · ' + money(d.amount) });
  const rank = { overdue: 0, soon: 1, info: 2, ok: 3 };
  out.sort((a, b) => rank[a.level] - rank[b.level] || (a.days ?? 9999) - (b.days ?? 9999));
  return out;
}
function remWhen(r) {
  const parts = [];
  if (r.days != null) parts.push(inDays(r.days));
  if (r.kmLeft != null) parts.push(r.kmLeft < 0 ? km(-r.kmLeft) + ' over' : km(r.kmLeft) + ' left');
  return parts.join(' · ') || r.sub || '';
}
function remAction(r) {
  closeSheet();
  switch (r.act) {
    case 'renewfix': go('svc', 'renew'); break;
    case 'renew': { const d = S.docs.find(x => x.id === r.ref); openForm('doc', null, { vehicleId: r.vehicleId, type: d.type, issuer: d.issuer, issueDate: today(), expiry: addMonths(d.expiry > today() ? d.expiry : today(), 12) }); break; }
    case 'paper': quickPaper(r.vehicleId, r.ref); break;
    case 'adddoc': openForm('doc', null, { vehicleId: r.vehicleId, type: DOC_TYPES.find(t => t.startsWith(r.preset)) }); break;
    case 'service': { const v = V(r.vehicleId); openForm('maint', null, { vehicleId: r.vehicleId, kind: MAINT_KINDS[0], title: 'Oil & filter service', odo: v.odo }); break; }
    case 'maint': { const m = S.maint.find(x => x.id === r.ref); openForm('maint', null, { vehicleId: m.vehicleId, kind: m.kind, title: m.title, odo: V(m.vehicleId).odo }); break; }
    case 'odo': odoPrompt(r.vehicleId); break;
    case 'driver': openForm('driver', D(r.ref)); break;
    case 'ddoc': openForm('ddoc', S.ddocs.find(x => x.id === r.ref)); break;
    case 'check': checkForm({ vehicleId: r.vehicleId }); break;
    case 'incident': go('svc', 'incidents', r.ref); break;
    case 'backup': backupNow(); break;
    case 'checks': go('svc', 'checks'); break;
    case 'fixdoc': go('fix', 'docs'); break;
    case 'cloud': go('fix', 'docs'); break;
  }
}
function remSnooze(r, n) { S.rem[r.key] = { until: addDays(today(), n || 3), sig: r.sig }; save(); render(); toast('Snoozed for ' + plural(n || 3, 'day')); }
function remDone(r) { S.rem[r.key] = { done: true, sig: r.sig }; save(); render(); toast('Marked as handled'); }
function appletHTML(r, i) {
  const v = V(r.vehicleId);
  return `<div class="applet ${r.level === 'ok' ? 'info' : r.level}">
    <div class="row between"><span class="rf3d">${EMO[r.icon] ? ico(EMO[r.icon]) : ico('bell')}</span>${r.level === 'overdue' ? chip('OVERDUE', 'red') : r.level === 'soon' ? chip('DUE SOON', 'amber') : ''}</div>
    <b>${esc(r.title)}</b><div class="when">${esc(remWhen(r))}</div>
    <div class="veh">${v ? esc(v.name + ' · ' + (v.plate || '')) : ''}${r.due ? ' · ' + fdate(r.due) : ''}</div>
    <div class="acts"><button data-ra="${i}">${{ renew: 'Renew', adddoc: 'Add', service: 'Log service', maint: 'Log it', odo: 'Update', driver: 'Update', ddoc: 'Update', check: 'Start', checks: 'Open', incident: 'Open', backup: 'Back up', fixdoc: 'Open', cloud: 'Open' }[r.act] || 'Open'}</button>
    ${r.level !== 'info' || r.act === 'odo' ? `<button data-rs="${i}">Snooze</button>` : `<button data-rs="${i}">Later</button>`}
    ${r.due ? `<button data-rc="${i}" title="Add to phone calendar">📅</button>` : ''}
    ${r.act === 'renew' || r.act === 'service' || r.act === 'maint' ? `<button data-rf="${i}" title="Ask Robotik Fix">🛠</button>` : ''}</div></div>`;
}
function wireApplets(root, list) {
  $$('[data-ra]', root).forEach(b => b.onclick = () => remAction(list[b.dataset.ra]));
  $$('[data-rs]', root).forEach(b => b.onclick = () => { closeSheet(); remSnooze(list[b.dataset.rs], list[b.dataset.rs].level === 'info' ? 7 : 3); });
  $$('[data-rd]', root).forEach(b => b.onclick = () => { closeSheet(); remDone(list[b.dataset.rd]); });
  $$('[data-rc]', root).forEach(b => b.onclick = () => downloadICS([list[b.dataset.rc]]));
  $$('[data-rf]', root).forEach(b => b.onclick = () => { const r = list[b.dataset.rf]; closeSheet(); if (r.act === 'renew') { S.ui.vehicle = S.ui.vehicle; return go('svc', 'renew'); } askFix(r.vehicleId, 'Book a service', r.title + ' — ' + remWhen(r)); });
}
function downloadICS(items) {
  items = items.filter(r => r.due);
  if (!items.length) return toast('No dated reminders to add');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ev = items.map(r => {
    const d = r.due.replace(/-/g, ''), e = addDays(r.due, 1).replace(/-/g, ''), v = V(r.vehicleId);
    return ['BEGIN:VEVENT', 'UID:' + r.key.replace(/[^a-z0-9]/gi, '') + d + '@mygarage.robotikfix', 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + e,
      'SUMMARY:' + (r.title + (v ? ' — ' + v.name + ' ' + (v.plate || '') : '')).replace(/[,;\n]/g, ' '),
      'DESCRIPTION:Robotik MyGarage reminder. Robotik Fix: ' + WS.phone,
      'BEGIN:VALARM', 'TRIGGER:-P7D', 'ACTION:DISPLAY', 'DESCRIPTION:Due in 7 days', 'END:VALARM',
      'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:Due tomorrow', 'END:VALARM', 'END:VEVENT'].join('\r\n');
  }).join('\r\n');
  download('mygarage-reminders.ics', 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Robotik Fix//MyGarage//EN\r\n' + ev + '\r\nEND:VCALENDAR', 'text/calendar');
  toast('Open the file to add ' + plural(items.length, 'reminder') + ' to your calendar');
}
function download(name, text, type) {
  const b = new Blob([text], { type: type || 'text/plain' }), a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function popupReminders(force) {   // v5.2 notification centre: compact, grouped; the automatic pop-up is only for overdue items
  if (SEC.st.locked || SEC.pendingPin() || (!SEC.active().lock && sensitivePresent())) return;   // never over the lock / secure screens
  const over = reminders().filter(r => r.level === 'overdue');
  if (!force && (!over.length || S.settings.lastPopup === today())) return;
  S.settings.lastPopup = today(); save();
  const all = (force ? reminders() : over);
  const groups = [['overdue', 'Overdue'], ['soon', 'Due soon'], ['info', 'To do'], ['ok', 'Coming up']].map(([k, l]) => [l, all.filter(r => (r.level || 'info') === k)]).filter(g => g[1].length);
  const flat = groups.flatMap(g => g[1]);
  let tip = '';
  try { if (typeof MGW !== 'undefined' && MGW.list && MGW.list.length) { const t = MGW.list[Math.floor(Date.now() / 864e5) % MGW.list.length]; tip = `<h3>Today's warning light</h3><div class="alist"><button class="arow" id="nctip" type="button"><span class="aic">${ico('alert')}</span><span class="grow"><b>${esc(t[3])}</b><span>Tap to see what it means</span></span><span class="chev" aria-hidden="true">›</span></button></div>`; } } catch (e) { }
  sheet(`<div class="row between"><h2 style="margin:0">${force ? 'Notifications' : 'Overdue for your vehicles'}</h2>${all.some(r => r.due) ? '<button class="btn ghost sm" id="pics">Add to calendar</button>' : ''}</div>
    ${groups.length ? groups.map(([l, rs]) => `<h3>${l} <span class="muted small">${rs.length}</span></h3><div class="alist">${rs.map(r => { const i = flat.indexOf(r); return attnRows([r]).replace('data-ar="0"', `data-ar="${i}"`).replace('<span class="chev" aria-hidden="true">›</span></button>', `</button><div class="aacts"><button class="btn ghost sm" data-rs="${i}">${r.level === 'info' ? 'Later' : 'Snooze 3 days'}</button>${r.act === 'renew' || r.act === 'service' || r.act === 'maint' ? `<button class="btn ghost sm" data-rf="${i}">Ask Robotik Fix</button>` : ''}</div>`); }).join('')}</div>`).join('') : `<div class="alist"><div class="arow ok"><span class="aic">${ico('tick')}</span><span class="grow"><b>All caught up</b><span>Nothing due</span></span></div></div>`}
    ${tip}<button class="btn ghost block" id="pclose" style="margin-top:14px">Close</button>`, el => {
    $$('[data-ar]', el).forEach(b => b.onclick = () => { closeSheet(); remAction(flat[b.dataset.ar]); });
    wireApplets(el, flat);
    $('#pclose', el).onclick = closeSheet;
    if ($('#pics', el)) $('#pics', el).onclick = () => downloadICS(all);
    if ($('#nctip', el)) $('#nctip', el).onclick = () => { closeSheet(); MGW.show(MGW.list[Math.floor(Date.now() / 864e5) % MGW.list.length][0], false); };
  });
}
async function deviceNotify() {
  if (!('Notification' in window) || Notification.permission !== 'granted' || S.settings.lastNotify === today()) return;
  const list = reminders().filter(r => r.level === 'overdue' || r.level === 'soon');
  if (!list.length) return;
  S.settings.lastNotify = today(); save();
  const body = list.slice(0, 3).map(r => `${r.title} (${vname(r.vehicleId)}): ${remWhen(r)}`).join('\n') + (list.length > 3 ? `\n+${list.length - 3} more` : '');
  try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); reg ? reg.showNotification('MyGarage: ' + plural(list.length, 'reminder'), { body, icon: 'rf-icon-192.png', tag: 'mg-daily' }) : new Notification('MyGarage', { body }); } catch (e) { }
}
function odoPrompt(vid) {
  const v = V(vid);
  sheet(`<h2>🧮 Update mileage</h2><p class="muted">${esc(v.name)} · last ${km(v.odo)}${v.odoDate ? ' on ' + fdate(v.odoDate) : ''}</p>
  <form id="of"><label class="f">Odometer now (km)<input name="o" type="number" inputmode="numeric" value="${esc(v.odo)}"></label><button class="btn or block">Save</button></form>`, el => {
    $('#of', el).onsubmit = e => { e.preventDefault(); const n = num(e.target.o.value); if (n < num(v.odo) && !confirm('This is lower than the last reading. Save anyway?')) return; v.odo = n; v.odoDate = today(); save(); closeSheet(); render(); toast('Mileage updated'); };
  });
}

/* ---------- navigation ---------- */
const nav = { page: 'home', sub: '', detail: null };
const TABS = [['home', 'home', 'Home'], ['vehicles', 'car', 'Vehicles'], ['wallet', 'idcard', 'Wallet'], ['more', 'wrench', 'Services'], ['account', 'menu', 'More']];
const tabOf = p => ['vehicles', 'home', 'account', 'wallet'].includes(p) ? p : p === 'more' && ['settings', 'reports', 'reminders'].includes(nav.sub) ? 'account' : (p === 'svc' && WALLET_KEYS.includes(nav.sub)) || (p === 'records' && nav.sub === 'docs') ? 'wallet' : (p === 'fix' || p === 'records') ? 'account' : 'more';
try { const n = JSON.parse(sessionStorage.getItem('mg3-nav') || 'null'); if (n && n.page) Object.assign(nav, n); } catch (e) { }
function go(page, sub, detail) { nav.page = page; nav.sub = sub || ''; nav.detail = detail || null; try { sessionStorage.setItem('mg3-nav', JSON.stringify({ page: nav.page, sub: nav.sub, detail: nav.detail })); } catch (e) { } render(); window.scrollTo(0, 0); }
function renderNav() {
  const on = tabOf(nav.page);
  $('#nav').innerHTML = TABS.map(([k, g, l]) => { const n = k === 'wallet' ? S.vehicles.reduce((a, v) => a + papersState(v.id).bad, 0) : 0; return `<button data-p="${k}" class="${on === k ? 'on' : ''}" ${on === k ? 'aria-current="page"' : ''} >${ico(g)}<span>${l}</span>${n ? `<i class="nb">${n}<span class="sr"> expired</span></i>` : ''}</button>`; }).join('');
  $$('#nav button').forEach(b => b.onclick = () => go(b.dataset.p));
  const vs = $('#vsel');
  vs.innerHTML = `<option value="">All vehicles (${S.vehicles.length})</option>` + S.vehicles.map(v => `<option value="${v.id}" ${v.id === curV() ? 'selected' : ''}>${esc(v.name)}</option>`).join('');
  vs.value = curV();
  const n = reminders().filter(r => r.level !== 'info').length;
  $('#belldot').hidden = !n; $('#belldot').textContent = n > 9 ? '9+' : n; $('#bell').setAttribute('aria-label', n ? `${n > 9 ? '9+' : n} notifications` : 'Notifications');
}
function render() {
  if (!SEC.st.locked && S && S.settings && !S.settings.look) { S.settings.look = Math.random() < .5 ? 'colour' : 'calm'; S.settings.lookSince = today(); try { save(); } catch (e) { } }   // v5.1 beta test: half get Colour, half Calm; changeable in Settings
  document.body.classList.toggle('dark', S.settings.theme === 'dark');
  document.body.classList.toggle('colour', (S.settings && S.settings.look) !== 'calm');
  const view = $('#view');
  if (SEC.st.locked) { $('#fab').hidden = true; $('#nav').innerHTML = ''; return renderLock(view); }
  if (SEC.pendingPin() || (!SEC.active().lock && sensitivePresent())) { $('#fab').hidden = true; $('#nav').innerHTML = ''; return renderSecure(view); }
  renderNav();
  if (!S.vehicles.length) { $('#fab').hidden = true; return renderWelcome(view); }
  document.body.classList.remove('onb');
  $('#fab').hidden = !['home', 'vehicles', 'records', 'wallet'].includes(nav.page) && !(nav.page === 'more' && nav.sub === 'drivers');   // v5.3: the same + on every main section where you add things
  $('#fab').setAttribute('aria-label', nav.page === 'wallet' ? 'Add a paper' : nav.page === 'vehicles' && !nav.detail ? 'Add a vehicle' : nav.page === 'more' ? 'Add a driver' : 'Add a record');
  document.body.classList.toggle('hasfab', !$('#fab').hidden);
  const fn = { home: renderHome, vehicles: nav.detail ? renderVehicle : renderVehicles, records: renderRecords, fix: renderFix, more: renderMore, svc: renderSvc, account: renderAccount, wallet: renderWallet }[nav.page] || renderHome;
  fn(view);
  view.insertAdjacentHTML('beforeend', `<div class="foot">Robotik MyGarage v${VERSION} · Powered by Robotik Fix · ${esc(WS.phone)}</div>`);
}

/* ---------- welcome / onboarding ---------- */
let onbStep = (() => { try { return Number(sessionStorage.getItem('mg-onb')) || 1; } catch (e) { return 1; } })();
const setOnb = n => { onbStep = n; try { sessionStorage.setItem('mg-onb', n); } catch (e) { } render(); window.scrollTo(0, 0); };
function renderWelcome(view) {   // v5.3: three clear steps (you → vehicle → papers & service), no tabs that lead nowhere
  $('#nav').innerHTML = ''; document.body.classList.add('onb');
  const legacy = (() => { try { const d = JSON.parse(localStorage.getItem(LEGACY)); return d && Array.isArray(d.Vehicles) && d.Vehicles.length ? d : null; } catch (e) { return null; } })();
  const steps = n => `<ol class="steps" aria-label="Setup steps">${['About you', 'Your vehicle', 'Papers & service'].map((t, i) => `<li class="${i + 1 < n ? 'done' : i + 1 === n ? 'on' : ''}" ${i + 1 === n ? 'aria-current="step"' : ''}><i aria-hidden="true">${i + 1 < n ? '✓' : i + 1}</i>${t}</li>`).join('')}</ol>`;
  if (onbStep === 2) {
    view.innerHTML = `<div class="welcome onb2">${steps(2)}<h1 class="h1s">Add your vehicle</h1>
    <p class="small muted">Plate number and odometer are all you need now. Home, Wallet and Services open as soon as you save.</p>
    <div class="card" id="onbform"></div></div>`;
    openForm('vehicle', null, null, { into: $('#onbform', view), title: 'Vehicle details', saveLabel: 'Save vehicle', cancelLabel: 'Back', onCancel: () => setOnb(1), after: v => { document.body.classList.remove('onb'); try { sessionStorage.removeItem('mg-onb'); } catch (e) { } onbStep = 1; setTimeout(() => setupSheet(v.id, true), 350); } });
    $('#fft', view).outerHTML = '<h2 class="h2s" id="fft" style="margin-top:0">Vehicle details</h2>';
    return;
  }
  view.innerHTML = installBanner(true) + `<div class="welcome">
  <div class="wlogo"><img src="logo.png" alt="Robotik Fix Automobile Services" width="480" height="398"></div>
  <h1>Your vehicles, handled.</h1>
  <p class="lead">Manage 1 to ${MAXV} vehicles: papers, fuel, service and drivers, with reminders before anything expires and Robotik Fix one tap away.</p>
  ${steps(1)}
  <form id="wf" class="card"><h2 class="h2s" style="margin-top:0">Get started</h2><p class="small muted" style="margin-top:-4px">Free. No sign-up needed: everything is kept on this phone.</p>
  <label class="f">Your name<input name="name" autocomplete="name" value="${esc(S.profile.name)}" placeholder="e.g. Tunde Bakare"></label>
  <label class="f">Phone (optional)<span class="fhint">Only used when you message Robotik Fix</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" value="${esc(S.profile.phone)}" placeholder="080…"></label>
  <p class="small muted" id="wlegal" style="margin:0 0 10px">No cookies, no tracking: this app keeps your records on this phone so that it works. By continuing you accept the <a href="https://app.robotikfix.com/legal/terms.html" target="_blank" rel="noopener">Terms of use</a>. See the <a href="privacy.html" target="_blank" rel="noopener">Privacy notice</a> and <a href="cookies.html" target="_blank" rel="noopener">Cookie notice</a>.</p>
  <button class="btn or block">Next: add your vehicle</button></form>
  <h2 class="h2s">What MyGarage tracks for you</h2>
  <ul class="wfeat"><li><span class="rf3d">${ico('shield')}</span><span>Your four key papers, with reminders before they expire</span></li><li><span class="rf3d">${ico('wrench')}</span><span>Service, fuel and costs for every vehicle</span></li><li><span class="rf3d">${ico('lock')}</span><span>Private: records stay on your phone, encrypted with your PIN</span></li></ul>
  <h3>Already use MyGarage?</h3><div class="menu2" id="wopts">
  ${legacy ? `<button id="wl" type="button"><span class="rf3d">${ico('box')}</span><span class="grow">Import earlier MyGarage records<span>Found ${plural(legacy.Vehicles.length, 'vehicle')} on this phone</span></span><span class="chev" aria-hidden="true">›</span></button>` : ''}
  <button id="wr" type="button"><span class="rf3d">${ico('folder')}</span><span class="grow">Restore a backup file<span>A MyGarage backup from another phone</span></span><span class="chev" aria-hidden="true">›</span></button></div></div>`;
  $('#wf').onsubmit = e => { e.preventDefault(); S.profile.name = e.target.name.value.trim(); S.profile.phone = e.target.phone.value.trim(); save(); setOnb(2); };
  if ($('#wl')) $('#wl').onclick = () => { importLegacy(legacy); };
  $('#wr').onclick = restoreBackup; wireInstall(view);
}
function importLegacy(L) {
  if (!L || typeof L !== 'object') return toast('Unrecognised file');
  const map = (arr, f) => (Array.isArray(arr) ? arr : []).map(f);
  const vids = new Set();
  const vs = map(L.Vehicles, r => { vids.add(r.id); return { id: r.id || uid(), name: r.name || 'Vehicle', plate: r.plate || '', vin: r.vin || '', year: r.year || '', odo: num(r.odo), odoDate: today(), serviceKm: 5000, serviceMonths: 6, fuelType: 'Petrol' }; }).slice(0, MAXV);
  const room = vs.filter(v => !S.vehicles.some(x => x.id === v.id));
  if (S.vehicles.length + room.length > MAXV) return toast(`That would exceed ${MAXV} vehicles`);
  S.vehicles.push(...room);
  const dByName = {};
  S.drivers.push(...map(L.Drivers, r => { const d = { id: r.id || uid(), name: r.name || 'Driver', phone: r.phone || '', licenceExpiry: r.expiry || '', vehicleId: r.vehicle || '' }; dByName[(d.name || '').toLowerCase()] = d.id; return d; }));
  S.fuel.push(...map(L.Fuel, r => ({ id: r.id || uid(), vehicleId: r.vehicle, date: r.date || today(), litres: num(r.litres), cost: num(r.cost), odo: r.odo === '' || r.odo == null ? '' : num(r.odo), full: r.fill !== 'Partial' })));
  S.trips.push(...map(L.Trips, r => ({ id: r.id || uid(), vehicleId: r.vehicle, date: r.date || today(), to: r.destination || '', purpose: r.purpose || 'Other', startOdo: r.start === '' || r.start == null ? '' : num(r.start), endOdo: r.end === '' || r.end == null ? '' : num(r.end), driverId: dByName[(r.driver || '').toLowerCase()] || '', cost: '' })));
  S.maint.push(...map(L.Maintenance, r => ({ id: r.id || uid(), vehicleId: r.vehicle, date: r.date || today(), kind: /service|oil/i.test(r.name || '') ? MAINT_KINDS[0] : 'Repair', title: r.name || 'Maintenance', cost: num(r.cost), nextDate: r.due || '', nextKm: r.dueKm === '' || r.dueKm == null ? '' : num(r.dueKm), odo: '', workshop: '' })));
  S.docs.push(...map(L.Documents, r => ({ id: r.id || uid(), vehicleId: r.vehicle, type: DOC_TYPES.find(t => (r.name || '').toLowerCase().includes(t.split(' ')[0].toLowerCase())) || 'Other', ref: r.reference || '', issueDate: r.date || '', expiry: r.expiry || '', cost: num(r.cost), notes: r.name || '' })));
  S.expenses.push(...map(L.Expenses, r => ({ id: r.id || uid(), vehicleId: r.vehicle, date: r.date || today(), category: 'Other', amount: num(r.cost), notes: r.name || '' })));
  for (const k of ['drivers', 'fuel', 'trips', 'maint', 'docs', 'expenses']) { const seen = new Set(); S[k] = S[k].map(r => SEC.cleanRecord(r, { newIds: true })).filter(r => r && !seen.has(r.id) && seen.add(r.id) && (k === 'drivers' || V(r.vehicleId))); }
  S.vehicles = S.vehicles.map(r => SEC.cleanRecord(r, { newIds: true })).filter(Boolean);
  S.settings.legacyImported = today();
  save(); render(); toast('Earlier MyGarage records imported');
}

/* ---------- HOME (v5.2: vehicle-first, after the reviewer's reference) ---------- */
const ico = g => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${G3[g] || G3.sparkle}</svg>`;
const PAPERS4 = ['Insurance', 'Vehicle licence', 'Roadworthiness', 'Proof of ownership'];
/* v5.3.1: papers that legally run out must have an expiry date to count as valid */
const EXPIRY_REQ = /^(Insurance|Vehicle licence|Roadworthiness|Hackney|Local government)/;
const noExpiry = d => !!d && !d.expiry && EXPIRY_REQ.test(d.type || '');
/* v5.3.1: defects found on a driver's check that make the vehicle unsafe to drive until fixed */
const CRIT_KEYS = ['brakes', 'brakefl', 'tyres', 'nuts', 'lights', 'belts', 'dash'];
function critDefects(vid) {
  const c = typeof lastCheck === 'function' ? lastCheck(vid) : null; if (!c) return [];
  return checkProblems(c).filter(p => CRIT_KEYS.includes(p.k)).map(p => Object.assign(p, { check: c }));
}
function markDefectFixed(vid, k) {
  const c = lastCheck(vid); if (!c || !c.items || !c.items[k]) return;
  c.items[k].fixed = today(); save(); render(); toast('Marked as fixed. Do a new driver\'s check to confirm');
}
function critBannerHTML(vs) {
  const rows = vs.flatMap(v => critDefects(v.id).map(p => ({ v, p })));
  if (!rows.length) return '';
  return `<section class="critb" role="alert" aria-labelledby="crith"><div class="row" style="gap:10px;align-items:flex-start"><span class="critic" aria-hidden="true">${ico('alert')}</span><div class="grow"><h2 id="crith">Do not drive until fixed</h2>
  <ul>${rows.map(({ v, p }) => `<li><b>${esc(p.label)}</b>: ${p.s === 'missing' ? 'missing' : 'fault reported'}${p.n ? ' (' + esc(p.n) + ')' : ''}${vs.length > 1 || S.vehicles.length > 1 ? ' · ' + esc(v.name) : ''} <span class="small">· driver's check ${fdate(p.check.date)}</span>
  <div class="row wrap" style="gap:6px;margin-top:6px"><button type="button" class="btn red sm" data-cfix="${v.id}">Book the repair</button><button type="button" class="btn ghost sm" data-cdone="${v.id}|${p.k}">Mark as fixed</button></div></li>`).join('')}</ul></div></div></section>`;
}
function wireCrit(root) {
  $$('[data-cfix]', root).forEach(b => b.onclick = () => { const ps = critDefects(b.dataset.cfix); askFix(b.dataset.cfix, 'Fault report', 'Urgent safety defect from our driver\'s check: ' + ps.map(p => p.label + (p.n ? ' (' + p.n + ')' : '')).join(', ') + '. Please advise.'); });
  $$('[data-cdone]', root).forEach(b => b.onclick = () => { const [vid, k] = b.dataset.cdone.split('|'); if (confirm('Has this defect been repaired?')) markDefectFixed(vid, k); });
}
function papersState(vid) {   // how many of the four key papers are on file and in date
  let ok = 0, bad = 0, soon = 0;
  let noexp = 0;
  for (const t of PAPERS4) { const d = latestDoc(vid, t); if (!d) continue; if (!d.expiry) { if (noExpiry(d)) noexp++; else ok++; continue; } const n = daysTo(d.expiry); if (n < 0) bad++; else { ok++; if (n <= 30) soon++; } }
  return { ok, bad, soon, noexp, total: PAPERS4.length };
}
/* Vehicle Care Score (v5.3, renamed and corrected in v5.3.1): earned, not given. Papers 40 + service 30 + safety 20 + mileage 10.
   v5.3.1: a paper that must expire but has no expiry date earns 3 of 10, not 10; with no driver's check recorded, safety earns
   nothing; an old check earns at most half; a critical defect takes all safety points. */
function vHealthParts(v) {
  const parts = [];
  let pp = 0; const miss = [], soonL = [], badL = [], nexL = [];
  for (const t of PAPERS4) { const d = latestDoc(v.id, t); if (!d) { miss.push(t); continue; } if (!d.expiry) { if (noExpiry(d)) { pp += 3; nexL.push(t); } else pp += 10; continue; } const n = daysTo(d.expiry); if (n < 0) badL.push(t); else if (n <= 30) { pp += 6; soonL.push(t); } else pp += 10; }
  parts.push({ k: 'papers', label: 'Papers', got: pp, max: 40, tip: badL.length ? 'Renew: ' + badL.join(', ') : miss.length ? 'Add: ' + miss.join(', ') : nexL.length ? 'Add the expiry date: ' + nexL.join(', ') : soonL.length ? 'Renew soon: ' + soonL.join(', ') : 'All four papers valid', act: badL.length ? 'renew' : miss.length ? 'paper:' + miss[0] : nexL.length ? 'paper:' + nexL[0] : soonL.length ? 'renew' : '' });
  const ns = nextService(v); let sv = 0, stip = 'Log your last service so MyGarage can work out the next one', sact = 'service';
  if (ns) { const kl = ns.dueKm ? ns.dueKm - num(v.odo) : 1e9, dl = ns.dueDate ? daysTo(ns.dueDate) : 1e9; if (kl < 0 || dl < 0) { sv = 0; stip = 'Service is overdue'; sact = 'book'; } else if (kl <= 1000 || dl <= 30) { sv = 18; stip = 'Service due soon'; sact = 'book'; } else { sv = 30; stip = 'Service up to date'; sact = ''; } }
  parts.push({ k: 'service', label: 'Service', got: sv, max: 30, tip: stip, act: sact });
  let sf = 0, ftip = "No driver's check recorded yet", fact = 'checks';
  let c = null; try { c = lastCheck(v.id); } catch (e) { }
  if (c) {
    const age = -daysTo(c.date), crit = critDefects(v.id), probs = checkProblems(c).filter(p => !CRIT_KEYS.includes(p.k));
    sf = age <= 30 ? 20 : 10; ftip = age <= 30 ? 'Recent check, no problems' : `Last check ${fdate(c.date)}: do a new one`; fact = age <= 30 ? '' : 'checks';
    if (probs.length) { sf = Math.max(0, sf - probs.length * 5); ftip = plural(probs.length, 'issue') + ' from the last check'; fact = 'checks'; }
    if (crit.length) { sf = 0; ftip = 'Critical defect: ' + crit.map(p => p.label).join(', '); fact = 'checks'; }
  }
  try { const o = incOpen().filter(i => i.vehicleId === v.id).length; if (o) { sf = Math.max(0, sf - o * 10); ftip = plural(o, 'open incident') + (c ? '' : '; no driver\'s check yet'); fact = 'checks'; } } catch (e) { }
  parts.push({ k: 'safety', label: 'Safety', got: sf, max: 20, tip: ftip, act: fact });
  const od = v.odoDate ? -daysTo(v.odoDate) : 999, om = od <= 45 ? 10 : od <= 90 ? 5 : 0;
  parts.push({ k: 'odo', label: 'Mileage', got: om, max: 10, tip: om === 10 ? 'Odometer up to date' : 'Update the odometer reading' + (v.odoDate ? ' (last ' + fdate(v.odoDate) + ')' : ''), act: om < 10 ? 'odo' : '' });
  const score = Math.max(0, Math.min(100, Math.round(parts.reduce((a, p) => a + p.got, 0))));
  return { score, parts };
}
function vHealth(v) { return vHealthParts(v).score; }
function healthSheet(v) {
  const h = vHealthParts(v);
  sheet(`<h2>Vehicle Care Score: ${h.score}/100</h2><p class="small muted">${esc(v.name)}. The score rises as you add papers, the last service and a driver's check, and falls as deadlines come close or pass, or a defect is found.</p>
  <div class="hparts">${h.parts.map(p => `<button type="button" class="hpart" data-hp="${p.k}" ${p.act ? '' : 'disabled'}><span class="grow"><b>${p.label}</b><span>${esc(p.tip)}</span></span><span class="hbar" role="img" aria-label="${p.got} of ${p.max} points"><i style="width:${Math.round(p.got / p.max * 100)}%"></i></span><b class="hpts">${p.got}/${p.max}</b></button>`).join('')}</div>`, el => {
    $$('[data-hp]', el).forEach(b => b.onclick = () => { const p = h.parts.find(x => x.k === b.dataset.hp); closeSheet(); healthAct(v, p.act); });
  });
}
function healthAct(v, act) {
  if (!act) return;
  if (act.startsWith('paper:')) return quickPaper(v.id, act.slice(6));
  ({ renew: () => go('svc', 'renew'), service: () => lastServiceForm(v.id), book: () => askFix(v.id, 'Book a service'), checks: () => go('svc', 'checks'), odo: () => odoPrompt(v.id) })[act]();
}
function quickPaper(vid, t, after) {
  const d = latestDoc(vid, t);
  if (d) return openForm('doc', d);
  openForm('doc', null, { vehicleId: vid, type: DOC_TYPES.find(x => x.startsWith(t)) || t }, { title: `${t}`, intro: 'Expiry date and a photo are enough. Everything else is optional.', after });
}
function lastServiceForm(vid, after) {
  openForm('maint', null, { vehicleId: vid, kind: MAINT_KINDS[0], title: 'Oil & filter service', date: '' }, { title: 'Last service', intro: 'When was the vehicle last serviced? An estimate is fine. MyGarage works out the next one from it.', after });
}
function vHeroHTML(v, i, n) {
  const h = vHealth(v), hc = h >= 75 ? '#2dd4bf' : h >= 50 ? '#fbbf24' : '#f87171';
  const crit = reminders().filter(r => r.vehicleId === v.id && r.level === 'overdue').length, soon = reminders().filter(r => r.vehicleId === v.id && r.level === 'soon').length;
  const cd = critDefects(v.id).length;
  const status = cd ? `Do not drive: ${plural(cd, 'critical defect')}` : crit ? `${plural(crit, 'critical alert')}` : soon ? `${plural(soon, 'item')} due soon` : 'No critical maintenance alerts';
  const meta = [v.year, v.bodyType || [v.make].filter(Boolean)[0]].filter(Boolean).join(' · ');
  return `<button class="vhero" data-v="${v.id}" type="button">
  <div class="vtop"><div class="vtxt">${n > 1 ? `<span class="lbl">Vehicle ${i + 1} of ${n}${meta ? ' · ' + esc(meta) : ''}</span>` : meta ? `<span class="lbl">${esc(meta)}</span>` : ''}<span class="nm">${esc(v.name)}</span><span class="pl">${km(v.odo)}${v.plate ? ' · ' + esc(v.plate) : ''}</span></div>
  <div class="vpic" data-photo="${v.photo ? v.photo.id : ''}">${ico('car')}</div></div>
  <div class="vstat"><span class="hs" style="background:conic-gradient(${hc} 0 ${h}%,rgba(255,255,255,.16) ${h}% 100%)"><span>${h}</span></span><span class="grow"><b class="${crit ? 'bad' : soon ? 'warn' : ''}">${esc(status)}</b><small>Care score ${h}/100</small></span>${ico(crit || soon ? 'alert' : 'tick')}</div></button>`;
}
function attnRows(list, max) {
  const icon = r => r.act === 'renew' || r.act === 'adddoc' || r.act === 'ddoc' ? 'shield' : r.act === 'service' || r.act === 'maint' ? 'wrench' : r.act === 'check' || r.act === 'checks' ? 'clip' : r.act === 'incident' ? 'crash' : r.act === 'odo' ? 'chart' : 'bell';
  return list.slice(0, max || 99).map((r, i) => `<button class="arow ${r.level}" data-ar="${i}" type="button"><span class="aic">${ico(icon(r))}</span><span class="grow"><b>${esc(r.title)}</b><span>${esc(remWhen(r))}${r.vehicleId && S.vehicles.length > 1 ? ' · ' + esc(vname(r.vehicleId)) : ''}</span></span>${r.level === 'overdue' ? '<i class="tag bad">Overdue</i>' : r.level === 'soon' ? '<i class="tag warn">Soon</i>' : ''}<span class="chev" aria-hidden="true">›</span></button>`).join('');
}
/* ---------- v5.3 first five minutes: checklist, backup, discovery ---------- */
function setupItems(v) {
  if (!v) return [];
  const it = PAPERS4.map(t => ({ k: 'p:' + t, label: t === 'Insurance' ? 'Insurance certificate' : t === 'Roadworthiness' ? 'Roadworthiness certificate' : t, done: !!latestDoc(v.id, t) && !noExpiry(latestDoc(v.id, t)), go: () => quickPaper(v.id, t, () => setupSheet(v.id)) }));
  it.push({ k: 'svc', label: 'Last service', done: !!nextService(v), go: () => lastServiceForm(v.id, () => setupSheet(v.id)) });
  it.push({ k: 'bk', label: 'Back up your records', done: !!lastBackupDate(), go: () => backupNow() });
  return it;
}
function setupSheet(vid, first) {
  const v = V(vid) || S.vehicles[0]; if (!v) return;
  const it = setupItems(v), done = it.filter(x => x.done).length;
  if (done === it.length) { closeSheet(); return toast('Setup complete. MyGarage will remind you before anything is due'); }
  sheet(`<h2>${first ? `${esc(v.name)} is saved` : 'Finish setting up'}</h2>
  <p class="small muted" style="margin-top:-4px">${first ? 'Next, what MyGarage tracks for you. ' : ''}Each takes about a minute. Reminders start as soon as an expiry date or service is added.</p>
  <div class="sprog" role="progressbar" aria-valuemin="0" aria-valuemax="${it.length}" aria-valuenow="${done}" aria-label="Setup progress"><i style="width:${Math.round(done / it.length * 100)}%"></i></div><p class="small" style="margin:4px 0 10px"><b>${done} of ${it.length}</b> done</p>
  <div class="menu2 setup">${it.map((x, i) => `<button type="button" data-su="${i}" class="${x.done ? 'done' : ''}" ${x.done ? 'aria-disabled="true"' : ''}><span class="sutick" aria-hidden="true">${x.done ? ico('tick') : ''}</span><span class="grow">${esc(x.label)}<span>${x.done ? 'Done' : x.k === 'svc' ? 'Date and odometer of the last service' : x.k === 'bk' ? 'An encrypted copy you keep, in case you change or lose your phone' : 'Expiry date and a photo'}</span></span>${x.done ? '<span class="sr">done</span>' : '<span class="chev" aria-hidden="true">›</span>'}</button>`).join('')}</div>
  <button type="button" class="btn ghost block" id="sulater" style="margin-top:12px">I'll do this later</button>`, el => {
    $$('[data-su]', el).forEach(b => b.onclick = () => { const x = it[b.dataset.su]; if (x.done) return; closeSheet(true); x.go(); });
    $('#sulater', el).onclick = () => { closeSheet(); toast('It stays on Home until it is done'); };
  });
}
function setupCardHTML(v) {
  if (!v || S.settings.setupHidden || S.owner) return '';
  const it = setupItems(v), done = it.filter(x => x.done).length;
  if (done === it.length) return '';
  const next = it.filter(x => !x.done).slice(0, 3);
  return `<section class="card setupc" aria-labelledby="suh"><div class="row between"><h2 id="suh" class="h2s" style="margin:0">Finish setting up</h2><button type="button" class="link" id="suhide">Hide</button></div>
  <div class="sprog" role="progressbar" aria-valuemin="0" aria-valuemax="${it.length}" aria-valuenow="${done}" aria-label="Setup progress"><i style="width:${Math.round(done / it.length * 100)}%"></i></div>
  <p class="small muted" style="margin:6px 0 8px">${done} of ${it.length} done${S.vehicles.length > 1 ? ' for ' + esc(v.name) : ''}</p>
  <div class="menu2">${next.map(x => `<button type="button" data-sn="${x.k}"><span class="sutick" aria-hidden="true"></span><span class="grow">${esc(x.label)}</span><span class="tag">Add</span></button>`).join('')}</div>
  ${it.length - done > 3 ? `<button type="button" class="link" id="suall" style="margin-top:8px">See all ${it.length - done} steps</button>` : ''}</section>`;
}
function wireSetupCard(view, v) {
  if (!$('.setupc', view)) return;
  const it = setupItems(v);
  $$('[data-sn]', view).forEach(b => b.onclick = () => it.find(x => x.k === b.dataset.sn).go());
  $('#suhide', view).onclick = () => { S.settings.setupHidden = today(); save(); render(); toast('Hidden. Setup steps are still in Wallet and Settings'); };
  if ($('#suall', view)) $('#suall', view).onclick = () => setupSheet(v.id);
}
const lastBackupDate = () => [S.settings.lastFullBackup, S.settings.lastBackup, S.settings.lastExport].filter(Boolean).sort().pop() || '';
function recordCount() { return ['fuel', 'trips', 'maint', 'docs', 'expenses', 'fixdocs', 'glovebox', 'ddocs'].reduce((n, k) => n + (S[k] || []).length, 0) + S.vehicles.length; }
function backupRisk() {   // null when fine
  const last = lastBackupDate(), n = recordCount();
  if (!S.vehicles.length || S.owner) return null;
  if (!last) return n >= 3 || (S.settings.firstVehicle && daysTo(S.settings.firstVehicle) <= -3) ? { level: n >= 10 ? 'soon' : 'info', text: `${plural(n, 'record')} are only on this phone` } : null;
  const age = -daysTo(last);
  return age > 30 ? { level: age > 60 ? 'soon' : 'info', text: `Last backup ${fdate(last)}, ${plural(age, 'day')} ago` } : null;
}
function backupCardHTML() {
  const r = backupRisk(); if (!r) return '';
  return `<section class="card bkc ${r.level}" aria-labelledby="bkh"><div class="row" style="align-items:flex-start;gap:10px"><span class="rf3d">${ico('cloud')}</span><div class="grow"><h2 id="bkh" class="h2s" style="margin:0">Back up your records</h2><p class="small muted" style="margin:2px 0 0">${esc(r.text)}. If the phone is lost, reset or the browser data is cleared, they cannot be recovered without a backup.</p></div></div>
  <div class="grid2" style="margin-top:10px"><button type="button" class="btn or" id="bknow">${ico('download')} Back up now</button><button type="button" class="btn ghost" id="bkinfo">What is stored where?</button></div></section>`;
}
function backupNow() {
  const signed = !!(S.cloud && S.cloud.session);
  sheet(`<h2>Back up your records</h2><p class="small muted" style="margin-top:-4px">Pick one. You can do both.</p>
  <div class="menu2"><button type="button" id="bkf"><span class="rf3d">${ico('download')}</span><span class="grow">Backup file (recommended)<span>One encrypted file with records, photos and PDFs. Save it to Google Drive or email it to yourself. Needs a backup password.</span></span><span class="chev" aria-hidden="true">›</span></button>
  ${cloudOn() ? `<button type="button" id="bkc"><span class="rf3d">${ico('cloud')}</span><span class="grow">Automatic cloud backup<span>${signed ? 'Signed in. Turn it on or check the last backup.' : 'Sign in once and MyGarage backs up for you, encrypted before it leaves the phone.'}</span></span><span class="chev" aria-hidden="true">›</span></button>` : ''}</div>
  <button type="button" class="link" id="bki" style="margin-top:12px">What is stored where?</button>`, el => {
    $('#bkf', el).onclick = () => { closeSheet(true); fullBackup(); };
    if ($('#bkc', el)) $('#bkc', el).onclick = () => { closeSheet(); go('fix', 'account'); };
    $('#bki', el).onclick = () => backupInfo();
  });
}
function backupInfo() {
  const pin = SEC.active().lock;
  sheet(`<h2>What is stored where</h2>
  <div class="where"><div><b>${ico('lock')} On this phone</b><p>All your records, photos and papers live in this browser on this phone. ${pin ? 'Your PIN encrypts them: without the PIN they cannot be read.' : 'Setting a PIN encrypts them, so nobody who picks up the phone can read them.'} Clearing browser data, resetting the phone or uninstalling the browser deletes them.</p></div>
  <div><b>${ico('download')} Backup file</b><p>A copy you keep. It is encrypted with a backup password you choose, so it is safe in Google Drive or email. Without the password it cannot be opened, not even by Robotik Fix.</p></div>
  <div><b>${ico('cloud')} Cloud backup (optional)</b><p>Only if you sign in and turn it on. Records are encrypted on the phone before upload; Robotik Fix stores the encrypted copy but cannot read it. Bookings and messages you send to Robotik Fix are not encrypted this way, because the workshop needs to read them.</p></div>
  <div><b>${ico('send')} What is never sent</b><p>Nothing leaves the phone unless you tap send, share, back up or sign in. MyGarage has no adverts and does not track you. If you opened it from one of our QR codes, that code's count goes up by one: nothing about you is sent.</p></div></div>
  <div class="grid2" style="margin-top:12px"><button type="button" class="btn or" id="wbk">Back up now</button><a class="btn ghost" href="privacy.html" target="_blank" rel="noopener">Privacy notice</a></div>`, el => { $('#wbk', el).onclick = () => backupNow(); });
}
const DISCOVER = [
  ['wallet', 'idcard', 'Checkpoint wallet', 'Show your papers to an officer, even offline', () => go('svc', 'wallet'), () => S.docs.length >= 1],
  ['compliance', 'check', 'Compliance centre', 'See at a glance if each vehicle is road-legal', () => go('svc', 'compliance'), () => S.docs.length >= 2],
  ['reports', 'chart', 'Reports', 'Monthly spend, cost per km and fuel economy', () => go('more', 'reports'), () => recordCount() >= 6],
  ['drivers', 'driver', 'Drivers', 'Add a driver, share papers safely and get their logs', () => go('more', 'drivers'), () => !S.drivers.length && !S.owner],
  ['checks', 'clip', "Driver's check", 'A 2-minute walk-round: tyres, lights, safety kit', () => go('svc', 'checks'), () => true]];
function discoverHTML(v) {
  if (!v || setupCardHTML(v)) return '';
  const seen = S.settings.tipsSeen || {}, pool = DISCOVER.filter(d => !seen[d[0]] && d[5]());
  if (!pool.length) return '';
  const off = new Date().getDate() % pool.length, pick = [pool[off], pool[(off + 1) % pool.length]].filter((x, i, a) => a.indexOf(x) === i);
  return `<section aria-labelledby="dsh"><div class="sechead"><h2 id="dsh">Do more with MyGarage</h2></div><div class="disc">${pick.map(d => `<div class="dcard"><button type="button" class="dgo" data-dg="${d[0]}"><span class="rf3d">${ico(d[1])}</span><span class="grow"><b>${esc(d[2])}</b><span>${esc(d[3])}</span></span></button><button type="button" class="dx" data-dx="${d[0]}" aria-label="Hide ${esc(d[2])} suggestion">${ico('x')}</button></div>`).join('')}</div></section>`;
}
function wireDiscover(view) {
  $$('[data-dg]', view).forEach(b => b.onclick = () => { const d = DISCOVER.find(x => x[0] === b.dataset.dg); S.settings.tipsSeen = Object.assign({}, S.settings.tipsSeen, { [d[0]]: today() }); save(); d[4](); });
  $$('[data-dx]', view).forEach(b => b.onclick = () => { S.settings.tipsSeen = Object.assign({}, S.settings.tipsSeen, { [b.dataset.dx]: today() }); save(); render(); });
}
function renderHome(view) {
  const vid = curV(), vs = vid ? [V(vid)] : S.vehicles;
  const rem = reminders().filter(r => !vid || r.vehicleId === vid || !r.vehicleId);
  const setupOn = !!setupCardHTML(vid ? V(vid) : (S.vehicles.find(v => setupItems(v).some(x => !x.done && x.k !== 'bk')) || S.vehicles[0]));
  const order = { overdue: 0, soon: 1, info: 2, ok: 3 }, att = rem.filter(r => r.level !== 'ok' && !(setupOn && (/^(miss|svc0):/.test(r.key) || r.key === 'bk'))).sort((a, b) => order[a.level] - order[b.level]);   // v5.3: setup steps live in the setup card, not twice
  const h = new Date().getHours(), greet = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const pv = vs.reduce((a, v) => { const p = papersState(v.id); a.ok += p.ok; a.total += p.total; a.bad += p.bad; return a; }, { ok: 0, total: 0, bad: 0 });
  const m0 = today().slice(0, 8) + '01', sp = spend(r => (!vid || r.vehicleId === vid) && r.date >= m0);
  const setupV = vid ? V(vid) : (S.vehicles.find(v => setupItems(v).some(x => !x.done && x.k !== 'bk')) || S.vehicles[0]);
  const QA = [['fuel', 'fuel', 'Log fuel', 'amber'], ['expense', 'card', 'Expense', 'lime'], ['book', 'wrench', 'Book service', 'indigo'], ['scan', 'camera', 'Scan', 'purple']];
  view.innerHTML = critBannerHTML(vs) + (vs.some(v => critDefects(v.id).length) ? '' : installBanner()) + `
  <div class="hello"><small>${greet}${S.profile.name ? ', ' + esc(S.profile.name.split(' ')[0]) : ''}</small></div>
  <div class="sechead"><h2>${vs.length > 1 ? 'My vehicles' : 'My vehicle'}</h2><button class="link" id="swv" type="button" aria-haspopup="dialog">${S.vehicles.length > 1 ? 'Switch vehicle' : 'Add vehicle'} <span aria-hidden="true">⌄</span></button></div>
  <div class="vstrip ${vs.length > 1 ? 'multi' : ''}" id="vstrip">${vs.map((v, i) => vHeroHTML(v, i, vs.length)).join('')}</div>
  ${vs.length > 1 ? `<div class="dots" id="vdots" aria-hidden="true">${vs.map((v, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}
  ${vs.length === 1 && vHealth(vs[0]) < 100 ? `<button type="button" class="hraise" id="hraise">${ico('chart')}<span class="grow">How to raise the Care Score</span><span class="chev" aria-hidden="true">›</span></button>` : ''}
  ${setupCardHTML(setupV)}
  <div class="stats2"><button class="stat" id="stdocs" type="button"><span>Vehicle documents</span><b class="${pv.bad ? 'bad' : 'acc'}">${pv.ok} of ${pv.total}</b><small>${pv.bad ? plural(pv.bad, 'expired') : 'valid or on file'}</small></button>
  <button class="stat" id="stexp" type="button"><span>Spent this month</span><b>${money(sp.total)}</b><small>Fuel ${money(sp.fuel)}</small></button></div>
  <div class="sechead"><h2>Needs attention</h2>${att.length > 3 ? `<button class="link" id="allrem" type="button">View all (${att.length})</button>` : '<button class="link" id="allrem" type="button">View all</button>'}</div>
  <div class="alist">${att.length ? attnRows(att, 3) : `<div class="arow ok"><span class="aic">${ico('tick')}</span><span class="grow"><b>All caught up</b><span>Nothing due for ${vid ? 'this vehicle' : 'your vehicles'}</span></span></div>`}</div>
  <h2 class="h2s">Quick actions</h2>
  <div class="qa">${QA.map(([k, g, l, c]) => `<button data-qa="${k}" type="button">${badge3d(g, c, '')}${l}</button>`).join('')}</div>
  ${setupCardHTML(setupV) ? '' : backupCardHTML()}
  ${discoverHTML(setupV)}
  ${S.owner ? `<div class="card" style="margin-top:14px"><div class="row"><span class="rf3d">${ico('driver')}</span><div class="grow"><b>Driver for ${esc(S.owner.name || 'owner')}</b><div class="small muted">${unsentCount() ? unsentCount() + ' waiting to send' : 'Nothing waiting to send'}${awaitingCount() ? ' · ' + awaitingCount() + ' awaiting owner’s receipt' : ''}</div></div><button class="btn wa sm" id="sendown" ${unsentCount() + awaitingCount() ? '' : 'disabled'}>${awaitingCount() && !unsentCount() ? 'Resend' : 'Send'}</button></div></div>` : ''}`;
  $$('.vhero', view).forEach(c => c.onclick = () => go('vehicles', '', c.dataset.v));
  const strip = $('#vstrip', view), dots = $$('#vdots i', view);
  if (strip && dots.length) strip.onscroll = () => { const i = Math.round(strip.scrollLeft / (strip.firstElementChild.offsetWidth + 10)); dots.forEach((d, j) => d.classList.toggle('on', i === j)); };
  const fv = vid || (S.vehicles[0] || {}).id;
  $$('[data-qa]', view).forEach(b => b.onclick = () => ({ fuel: () => openForm('fuel', null, { vehicleId: fv }), expense: () => openForm('expense', null, { vehicleId: fv }), book: () => askFix(vid, 'Book a service'), scan: () => go('svc', 'scan') })[b.dataset.qa]());
  $$('[data-ar]', view).forEach(b => b.onclick = () => remAction(att[b.dataset.ar]));
  if ($('#sendown', view)) $('#sendown', view).onclick = sendToOwner;
  $('#swv', view).onclick = () => S.vehicles.length > 1 ? vehicleSwitcher() : openForm('vehicle');
  $('#allrem', view).onclick = () => popupReminders(true);
  $('#stdocs', view).onclick = () => go('wallet');
  $('#stexp', view).onclick = () => go('more', 'reports');
  if ($('#hraise', view)) $('#hraise', view).onclick = () => healthSheet(vs[0]);
  wireSetupCard(view, setupV); wireDiscover(view); wireCrit(view);
  if ($('#bknow', view)) $('#bknow', view).onclick = backupNow;
  if ($('#bkinfo', view)) $('#bkinfo', view).onclick = backupInfo;
  wireInstall(view); fillPhotos(view);
}
function vehicleSwitcher() {
  const cur = curV();
  sheet(`<h2>Switch vehicle</h2><div class="menu2">
  <button data-sv="" type="button" class="${!cur ? 'sel' : ''}" aria-pressed="${!cur}"><span class="rf3d">${ico('grid')}</span><span class="grow">All vehicles<span>${plural(S.vehicles.length, 'vehicle')}</span></span>${!cur ? ico('tick') : ''}</button>
  ${S.vehicles.map(v => `<button data-sv="${v.id}" type="button" class="${cur === v.id ? 'sel' : ''}" aria-pressed="${cur === v.id}"><span class="vimg sm" data-photo="${v.photo ? v.photo.id : ''}">${ico('car')}</span><span class="grow">${esc(v.name)}<span>${esc([v.plate, km(v.odo)].filter(Boolean).join(' · '))}</span></span>${cur === v.id ? ico('tick') : ''}</button>`).join('')}</div>
  ${S.vehicles.length < MAXV ? `<button class="btn ghost block" id="svadd" style="margin-top:12px">＋ Add a vehicle (${S.vehicles.length}/${MAXV})</button>` : ''}`, el => {
    $$('[data-sv]', el).forEach(b => b.onclick = () => { S.ui.vehicle = b.dataset.sv; save(); closeSheet(); render(); });
    if ($('#svadd', el)) $('#svadd', el).onclick = () => { closeSheet(); openForm('vehicle'); };
    fillPhotos(el);
  });
}
function vehicleCard(v) {
  const ins = latestDoc(v.id, 'Insurance'), lic = latestDoc(v.id, 'Vehicle licence'), ns = nextService(v);
  const st = d => !d || !d.expiry ? chip('Not set', 'grey') : daysTo(d.expiry) < 0 ? chip('Expired', 'red') : daysTo(d.expiry) <= 30 ? chip(daysTo(d.expiry) + 'd left', 'amber') : chip('Valid', 'green');
  let svc = chip('Not set', 'grey');
  if (ns) { const kl = ns.dueKm ? ns.dueKm - num(v.odo) : 1e9, dl = ns.dueDate ? daysTo(ns.dueDate) : 1e9; svc = kl < 0 || dl < 0 ? chip('Overdue', 'red') : kl <= 1000 || dl <= 30 ? chip('Due soon', 'amber') : chip(kl < 1e9 ? km(kl) : inDays(dl), 'green'); }
  return `<div class="vcard" data-v="${v.id}"><div class="row"><div class="vimg" data-photo="${v.photo ? v.photo.id : ''}">${ico('car')}</div><div class="grow"><b>${esc(v.name)}</b><div class="small muted">${esc([v.year, v.make, v.model].filter(Boolean).join(' '))}</div><span class="plate">${esc(v.plate || '—')}</span></div></div>
  <div class="small" style="margin-top:10px;display:grid;grid-template-columns:auto 1fr;gap:4px 8px;align-items:center"><span class="muted">Odometer</span><b>${km(v.odo)}</b><span class="muted">Insurance</span><span>${st(ins)}</span><span class="muted">Licence</span><span>${st(lic)}</span><span class="muted">Service</span><span>${svc}</span></div></div>`;
}
async function fillPhotos(root) {
  for (const el of $$('[data-photo]', root)) { const id = el.dataset.photo; if (!id) continue; try { const b = await FILES.get(id); if (b) el.innerHTML = `<img alt="" src="${URL.createObjectURL(b)}">`; } catch (e) { } }
}

/* ---------- record items ---------- */
const EMO = { '⛽': 'fuel', '🛣️': 'route', '🔧': 'wrench', '🛡️': 'shield', '📄': 'folder', '💳': 'card', '🧾': 'book', '➕': 'sparkle', '💾': 'lock', '📁': 'folder', '📋': 'clip', '📍': 'pin', '📦': 'box', '🔐': 'lock', '🚗': 'car', '🚨': 'alert', '🛢️': 'wrench', '🧑‍✈️': 'driver', '🧮': 'chart', '🧯': 'alert', '🧰': 'wrench', '🪪': 'idcard' };
const icoE = e => EMO[e] ? ico(EMO[e]) : e;
const TYPE_OF = { fuel: 'fuel', trips: 'trip', maint: 'maint', docs: 'doc', expenses: 'expense', fixdocs: 'fixdoc' };
function itemHTML(store, r) {
  const v = V(r.vehicleId), vn = v && !curV() ? ' · ' + esc(v.name) : '';
  const att = r.att ? ` <a href="#" data-att="${r.att.id}" class="small">📎 file</a>` : '';
  switch (store) {
    case 'fuel': return [`⛽`, `${num(r.litres)} L${r.full ? '' : ' (part)'}${r.station ? ' · ' + esc(r.station) : ''}`, `${fdate(r.date)}${vn}${r.odo !== '' && r.odo != null ? ' · ' + km(r.odo) : ''}${num(r.litres) ? ' · ' + money(num(r.cost) / num(r.litres)) + '/L' : ''}`, money(r.cost)];
    case 'trips': { const d = r.endOdo !== '' && r.startOdo !== '' && r.endOdo != null && r.startOdo != null ? num(r.endOdo) - num(r.startOdo) : null; return ['🛣️', `${esc(r.from ? r.from + ' → ' : '')}${esc(r.to)}`, `${fdate(r.date)}${vn} · ${esc(r.purpose || '')}${r.driverId && D(r.driverId) ? ' · ' + esc(D(r.driverId).name) : ''}${d != null ? ' · ' + km(d) : ''}`, r.cost ? money(r.cost) : '']; }
    case 'maint': return ['🔧', esc(r.title), `${fdate(r.date)}${vn} · ${esc(r.kind || '')}${r.workshop ? ' · ' + esc(r.workshop) : ''}${att}`, r.cost ? money(r.cost) : ''];
    case 'docs': { const dd = r.expiry ? daysTo(r.expiry) : null; return [/Insurance/.test(r.type) ? '🛡️' : '📄', esc(r.type), `${r.expiry ? 'Expires ' + fdate(r.expiry) : 'No expiry'}${vn}${r.issuer ? ' · ' + esc(r.issuer) : ''} ${dd == null ? '' : dd < 0 ? chip('Expired', 'red') : dd <= 30 ? chip(dd + ' days', 'amber') : chip('Valid', 'green')}${att}`, r.cost ? money(r.cost) : '']; }
    case 'expenses': return ['💳', esc(r.category || 'Expense'), `${fdate(r.date)}${vn}${r.notes ? ' · ' + esc(r.notes) : ''}`, money(r.amount)];
    case 'fixdocs': return ['🧾', esc(r.kind) + (r.ref ? ' ' + esc(r.ref) : ''), `${fdate(r.date)}${vn} · ${chip(r.status || 'Received', r.status === 'Approved' || r.status === 'Paid' ? 'green' : r.status === 'Declined' ? 'red' : r.status === 'Received' ? 'blue' : 'amber')}${att}`, r.amount ? money(r.amount) : ''];
  }
}
function listHTML(store, rows) {
  return rows.map(r => { const [ic, t, sub, amt] = itemHTML(store, r); return `<div class="item tap" data-s="${store}" data-id="${r.id}"><div class="ic">${icoE(ic)}</div><div class="grow"><div class="t">${t}</div><div class="small muted">${sub}</div></div><div class="amt">${amt}</div></div>`; }).join('');
}
function recentHTML(vid, n) {
  const all = [];
  for (const s of ['fuel', 'trips', 'maint', 'docs', 'expenses', 'fixdocs']) for (const r of S[s]) if (!vid || r.vehicleId === vid) all.push([s, r]);
  all.sort((a, b) => (b[1].date || b[1].issueDate || '').localeCompare(a[1].date || a[1].issueDate || '') || (b[1].created || '').localeCompare(a[1].created || ''));
  return all.slice(0, n).map(([s, r]) => listHTML(s, [r])).join('');
}
function wireRecent(root) {
  $$('[data-att]', root).forEach(a => a.onclick = e => { e.preventDefault(); e.stopPropagation(); openAttachment(a.dataset.att); });
  $$('.item[data-s]', root).forEach(it => it.onclick = () => { const s = it.dataset.s, r = S[s].find(x => x.id === it.dataset.id); if (s === 'fixdocs') return fixDocSheet(r); openForm(TYPE_OF[s], r); });
}

/* ---------- VEHICLES ---------- */
function renderVehicles(view) {
  view.innerHTML = `<div class="row between"><h2>My vehicles <span class="muted small">${S.vehicles.length}/${MAXV}</span></h2>${S.vehicles.length < MAXV ? '<button class="btn or sm" id="addv">＋ Add</button>' : chip('Limit reached', 'grey')}</div>
  ${S.vehicles.map(v => `<div class="card tap" data-v="${v.id}">${vehicleCard(v).replace(/^<div class="vcard"[^>]*>/, '<div>')}</div>`).join('')}`;
  $$('[data-v]', view).forEach(c => c.onclick = () => go('vehicles', '', c.dataset.v));
  if ($('#addv')) $('#addv').onclick = () => openForm('vehicle');
  fillPhotos(view);
}
function renderVehicle(view) {
  const v = V(nav.detail); if (!v) return go('vehicles');
  const y0 = today().slice(0, 4) + '-01-01';
  const sp = spend(r => r.vehicleId === v.id && r.date >= y0), dist = kmDriven(v.id, y0), eco = fuelEconomy(v.id);
  const papers = ['Insurance', 'Vehicle licence', 'Roadworthiness', 'Proof of ownership'].map(t => { const d = latestDoc(v.id, t); const dd = d && d.expiry ? daysTo(d.expiry) : null; return `<div class="kpi tap" data-paper="${t}"><span>${t}</span><b style="font-size:13.5px">${!d ? chip('Add', 'grey') : dd == null ? chip('On file', 'blue') : dd < 0 ? chip('Expired', 'red') : dd <= 30 ? chip(dd + ' days', 'amber') : chip('to ' + fdate(d.expiry), 'green')}</b></div>`; }).join('');
  const ns = nextService(v), drivers = S.drivers.filter(d => d.vehicleId === v.id);
  view.innerHTML = `<button class="btn ghost sm noprint" id="back">← Vehicles</button>${critBannerHTML([v])}
  <div class="card" style="margin-top:10px"><div class="row"><div class="vimg" data-photo="${v.photo ? v.photo.id : ''}" style="width:68px;height:68px">${ico('car')}</div><div class="grow"><h2 style="margin:0">${esc(v.name)}</h2><div class="muted small">${esc([v.year, v.make, v.model, v.colour].filter(Boolean).join(' · '))}</div><span class="plate" style="display:inline-block;background:#fffbe6;color:#111;border:1.5px solid #1a7f3c;border-radius:6px;padding:1px 7px;font-weight:800;font-size:12.5px">${esc(v.plate || '')}</span></div></div>
  <div class="row wrap noprint" style="margin-top:12px"><button class="btn ghost sm" id="odo">${km(v.odo)} · Update</button><button class="btn ghost sm" id="edit">Edit</button><button class="btn ghost sm" id="hist">History</button><button class="btn or sm" id="ask">Book or ask Robotik Fix</button></div></div>
  ${(() => { const h = vHealthParts(v); return `<h3>Vehicle Care Score <span class="muted small">${h.score}/100</span></h3><div class="card hparts">${h.parts.map(p => `<button type="button" class="hpart" data-hp="${p.k}" ${p.act ? '' : 'disabled'}><span class="grow"><b>${p.label}</b><span>${esc(p.tip)}</span></span><span class="hbar" role="img" aria-label="${p.got} of ${p.max} points"><i style="width:${Math.round(p.got / p.max * 100)}%"></i></span><b class="hpts">${p.got}/${p.max}</b></button>`).join('')}</div>`; })()}
  <h3>Papers</h3><div class="grid2">${papers}</div>
  <h3>This year</h3><div class="grid4"><div class="kpi"><span>Total spend</span><b>${money(sp.total)}</b></div><div class="kpi"><span>Distance</span><b>${km(dist)}</b></div><div class="kpi"><span>Cost per km</span><b>${dist ? money(sp.total / dist) : '—'}</b></div><div class="kpi"><span>Fuel economy${eco && FUEL.info(v.id).est ? ' (estimated)' : ''}</span><b>${eco ? eco.toFixed(1) + ' km/L' : '—'}</b></div></div>
  <h3>Service</h3><div class="card">${ns ? `<div class="row between"><div><b>Next routine service</b><div class="small muted">Last: ${fdate(ns.last.date)}${ns.last.odo ? ' at ' + km(ns.last.odo) : ''}</div></div><div style="text-align:right">${ns.dueKm ? `<div>${km(ns.dueKm)}</div>` : ''}${ns.dueDate ? `<div class="small muted">${fdate(ns.dueDate)}</div>` : ''}</div></div>${ns.dueKm && num(v.serviceKm) ? `<div class="bar" style="margin-top:8px"><i style="width:${Math.min(100, Math.max(0, 100 - (ns.dueKm - num(v.odo)) / num(v.serviceKm) * 100))}%"></i></div>` : ''}` : `<span class="muted">No service recorded. </span><a href="#" id="logsvc">Log last service</a>`}<div class="small muted" style="margin-top:6px">Schedule: every ${km(v.serviceKm || 0)} or ${esc(v.serviceMonths || '—')} months${v.tyreSize ? ' · Tyres ' + esc(v.tyreSize) : ''}</div></div>
  ${drivers.length ? `<h3>Drivers</h3><div class="card list">${drivers.map(d => `<div class="item"><div class="ic">🧑‍✈️</div><div class="grow"><div class="t">${esc(d.name)}</div><div class="small muted">${esc(d.phone || '')}</div></div>${d.phone ? `<a class="btn ghost sm" href="tel:${esc(d.phone)}">Call</a>` : ''}</div>`).join('')}</div>` : ''}
  <h3>History</h3><div class="card list">${recentHTML(v.id, 60) || empty('📒', 'No records yet')}</div>
  <button class="btn ghost block noprint" id="del" style="color:var(--red);margin-top:8px">Delete vehicle</button>`;
  $('#back').onclick = () => go('vehicles'); wireCrit(view);
  $('#odo').onclick = () => odoPrompt(v.id);
  $('#edit').onclick = () => openForm('vehicle', v);
  $('#hist').onclick = () => window.print();
  $('#ask').onclick = () => askFix(v.id);
  $('#del').onclick = () => removeRecord('vehicle', v.id);
  if ($('#logsvc')) $('#logsvc').onclick = e => { e.preventDefault(); openForm('maint', null, { vehicleId: v.id, kind: MAINT_KINDS[0], title: 'Oil & filter service' }); };
  $$('[data-paper]', view).forEach(p => p.onclick = () => quickPaper(v.id, p.dataset.paper));
  $$('[data-hp]', view).forEach(b => b.onclick = () => healthAct(v, vHealthParts(v).parts.find(x => x.k === b.dataset.hp).act));
  wireRecent(view); fillPhotos(view);
}

/* ---------- RECORDS ---------- */
const REC_TABS = [['maint', 'Maintenance', 'maint'], ['fuel', 'Fuel', 'fuel'], ['trips', 'Trips', 'trip'], ['docs', 'Papers', 'doc'], ['expenses', 'Expenses', 'expense']];
function renderRecords(view) {
  const sub = nav.sub || 'maint', tab = REC_TABS.find(t => t[0] === sub);
  let rows = forV(S[sub]).slice().sort((a, b) => (b.date || b.expiry || '').localeCompare(a.date || a.expiry || ''));
  if (sub === 'docs') rows.sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'));
  const total = rows.reduce((s, r) => s + num(r[STORE_COST[sub]]), 0);
  let summary = '';
  if (sub === 'fuel') { const l = rows.reduce((s, r) => s + num(r.litres), 0); const ecos = (curV() ? [curV()] : S.vehicles.map(v => v.id)).map(id => [id, fuelEconomy(id)]).filter(x => x[1]); summary = `<div class="grid3"><div class="kpi"><span>Spent</span><b>${money(total)}</b></div><div class="kpi"><span>Litres</span><b>${Math.round(l).toLocaleString()}</b></div><div class="kpi"><span>Avg price</span><b>${l ? money(total / l) : '—'}</b></div></div>${ecos.length ? `<p class="small muted">${ecos.map(([id, e]) => `${esc(vname(id))}: <b>${e.toFixed(1)} km/L</b>${FUEL.info(id).est ? ' <span class="muted">(estimated)</span>' : ''}`).join(' · ')}</p>` : '<p class="small muted">Log fills with odometer readings (a full tank, or a snap of the fuel gauge) to see km per litre.</p>'}`; }
  else if (sub === 'trips') { const d = rows.reduce((s, r) => s + (r.endOdo !== '' && r.startOdo !== '' && r.endOdo != null ? Math.max(0, num(r.endOdo) - num(r.startOdo)) : 0), 0), inc = rows.reduce((s, r) => s + num(r.income), 0); summary = `<div class="grid3"><div class="kpi"><span>Trips</span><b>${rows.length}</b></div><div class="kpi"><span>Distance</span><b>${km(d)}</b></div><div class="kpi"><span>${inc ? 'Income' : 'Trip costs'}</span><b>${money(inc || total)}</b></div></div>`; }
  else if (sub === 'docs') { const exp = rows.filter(r => r.expiry && daysTo(r.expiry) < 0).length; summary = `<div class="card small">${exp ? `⚠️ <b>${plural(exp, 'paper')}</b> expired. ` : ''}Keep a copy of each paper here — attach a photo or PDF. Checkpoint papers: vehicle licence, proof of ownership, roadworthiness, insurance and your driver's licence.</div>`; }
  else summary = `<div class="kpi" style="margin-bottom:10px"><span>Total ${curV() ? 'for ' + esc(vname(curV())) : 'all vehicles'}</span><b>${money(total)}</b></div>`;
  view.innerHTML = `<div class="seg">${REC_TABS.map(t => `<button data-t="${t[0]}" class="${t[0] === sub ? 'on' : ''}">${t[1]}</button>`).join('')}</div>${summary}
  <div class="card list">${rows.length ? listHTML(sub, rows) : empty(tab[1].split(' ')[0], 'Nothing recorded yet', `<button class="btn or sm" id="add1">＋ Add ${SCHEMA[tab[2]].title.toLowerCase()}</button>`)}</div>`;
  $$('.seg button', view).forEach(b => b.onclick = () => go('records', b.dataset.t));
  if ($('#add1')) $('#add1').onclick = () => openForm(tab[2]);
  wireRecent(view);
}

/* ---------- v5.2.1 mandatory PIN for sensitive data ----------
   Copies of papers, driver documents/IDs, glovebox files, the owner's offline papers, driver-link and wallet keys and the cloud
   backup key are only kept in a PIN-encrypted profile. Without a PIN: refresh tokens are never written to storage. */
const hasPin = () => !!(SEC.active().lock && SEC.st.key);
function sensitivePresent(d = S) {
  if (!d) return false; const c = d.cloud || {};
  return !!(c.backupKey || c.dk || (c.grant && (c.grant.docs || []).length) || (d.me && d.me.secret) || (d.drivers || []).some(x => x && x.secret)
    || (d.docs || []).some(x => x && x.att) || (d.ddocs || []).length || (d.glovebox || []).some(x => x && x.att) || (d.aiLib || []).length || (d.me && d.me.wallet));
}
function requirePin(why) {
  if (hasPin()) return Promise.resolve(true);
  return new Promise(res => {
    let done = false;
    pinSheet('Protect this with a PIN', () => { done = true; res(true); }, why || 'This keeps copies of papers and IDs. MyGarage only stores them in a profile protected by a PIN, so nobody who picks up this phone can open them.');
    const t = setInterval(() => { if (done) return clearInterval(t); if (!$('#scrim')) { clearInterval(t); res(false); } }, 250);
  });
}
function renderSecure(view) {   // existing profiles with sensitive data but no PIN (or an interrupted migration): one required step
  const resume = SEC.pendingPin();
  view.innerHTML = `<div class="welcome" style="max-width:440px"><div class="wlogo"><img src="logo-tile.png" alt="" width="72" height="72" style="width:72px;height:72px;border-radius:20px;border:1px solid var(--line)"></div>
  <h1 style="font-size:24px">${resume ? 'Finish securing your profile' : 'Secure your papers'}</h1>
  <p class="lead">${resume ? 'Securing was interrupted. Enter the <b>new PIN</b> you chose to finish — nothing has been lost.' : 'This profile keeps copies of vehicle papers, driver IDs or keys. From this version they must be protected with a PIN. Your records stay exactly as they are; they are encrypted on this phone.'}</p>
  <form id="secf" class="card"><label class="f">${resume ? 'New PIN' : 'Choose a PIN (6–12 digits)'}<input name="a" type="password" inputmode="numeric" maxlength="12" autocomplete="new-password" required></label>
  ${resume ? '' : '<label class="f">Repeat PIN<input name="b" type="password" inputmode="numeric" maxlength="12" autocomplete="new-password" required></label>'}
  <button class="btn or block" id="secgo">${resume ? 'Finish' : 'Encrypt and continue'}</button><p id="secm" class="small" style="min-height:1em"></p></form>
  ${resume ? '' : '<button class="btn ghost block" id="secbk">Make a full backup file first (recommended)</button>'}</div>`;
  const f = $('#secf', view), m = $('#secm', view);
  f.onsubmit = async e => {
    e.preventDefault(); const a = f.a.value;
    if (!resume) { if (!/^\d{6,12}$/.test(a)) return m.textContent = 'Use 6 to 12 digits'; if (/^(\d)\1+$/.test(a) || '01234567890123'.includes(a) || '98765432109876'.includes(a)) return m.textContent = 'Too easy to guess'; if (a !== f.b.value) return m.textContent = 'PINs do not match'; }
    $('#secgo', view).disabled = true; m.textContent = 'Encrypting your records and files…';
    try {
      if (resume) { const d = await SEC.resumePin(a); if (!d) { $('#secgo', view).disabled = false; return m.textContent = 'That is not the new PIN'; } S = normalize(d); }
      else await SEC.setPin(a, S);
      toast('Done — this profile is encrypted'); render();
    } catch (x) { $('#secgo', view).disabled = false; m.textContent = 'Could not finish — nothing was lost. Try again.'; }
  };
  if ($('#secbk', view)) $('#secbk', view).onclick = () => fullBackup();
}
/* automatic lock: after N minutes without use (and when the app comes back after N minutes in the background) */
let lastUse = Date.now();
['pointerdown', 'keydown', 'touchstart', 'scroll'].forEach(ev => window.addEventListener(ev, () => { lastUse = Date.now(); }, { passive: true, capture: true }));
const autoLockMs = () => Math.max(1, Number((S && S.settings && S.settings.autoLock) || 5)) * 60000;
function lockApp() { if (!SEC.active().lock || SEC.st.locked) return; save(); setTimeout(() => { SEC.lockNow(); CLOUD.refresh = ''; closeSheet(); render(); }, 50); }
setInterval(() => { if (SEC.active().lock && !SEC.st.locked && Date.now() - lastUse > autoLockMs()) lockApp(); }, 15000);

/* ---------- ROBOTIK FIX ---------- */
const CLOUD = { token: '', uid: '', email: '', busy: false };
try { const s = JSON.parse(sessionStorage.getItem('mg3-session') || 'null'); if (s && s.token) Object.assign(CLOUD, s); } catch (e) { }
const cloudOn = () => !!(CFG.url && CFG.key);
async function refreshSession() {
  if (!CLOUD.refresh) return false;
  try {
    const r = await fetch(CFG.url.replace(/\/$/, '') + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: CLOUD.refresh }) });
    const a = await r.json(); if (!r.ok || !a.access_token) return false;
    setSession(a); return true;
  } catch (e) { return false; }
}
function setSession(a) {
  CLOUD.token = a.access_token; CLOUD.refresh = a.refresh_token || CLOUD.refresh; CLOUD.exp = Date.now() + (Number(a.expires_in) || 3600) * 1000;
  if (a.user) { CLOUD.uid = a.user.id; CLOUD.email = a.user.email; }
  try { sessionStorage.setItem('mg3-session', JSON.stringify({ token: CLOUD.token, exp: CLOUD.exp, uid: CLOUD.uid, email: CLOUD.email })); } catch (e) { }   // never the refresh token
  if (S && !SEC.st.locked) { S.cloud = S.cloud || {}; S.cloud.session = { token: CLOUD.token, refresh: hasPin() ? CLOUD.refresh : '', exp: CLOUD.exp, uid: CLOUD.uid, email: CLOUD.email }; save(); setTimeout(() => { try { fbFlush(); } catch (e) { } }, 800); }
}
async function api(path, method = 'GET', body, auth = true, retried) {
  if (!cloudOn()) throw Error('Workshop inbox is not configured yet');
  if (auth && CLOUD.refresh && CLOUD.exp && Date.now() > CLOUD.exp - 60000) await refreshSession();
  const r = await fetch(CFG.url.replace(/\/$/, '') + path, { method, headers: { apikey: CFG.key, 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer ' + CLOUD.token } : {}), Prefer: 'return=representation' + (/[?&]on_conflict=/.test(path) ? ',resolution=merge-duplicates' : '') }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const txt = await r.text(); let data = null; try { data = txt ? JSON.parse(txt) : null; } catch (e) { }
  if (r.status === 401 && auth) { if (!retried && await refreshSession()) return api(path, method, body, auth, true); signOut(); throw Error('Session expired — please sign in again'); }
  if (!r.ok) throw Error((data && (data.message || data.msg || data.error_description || data.error)) || 'Request failed (' + r.status + ')');
  return data;
}
/* v5.7.2: signing out also cancels the sign-in on the server, so a copied one stops working. An expired pass is renewed first,
   because the server refuses an expired one. Works on its own copy: the phone is cleared at once, even without internet. */
async function endSession(s) {
  if (!cloudOn() || !s.token) return true;
  const base = CFG.url.replace(/\/$/, '') + '/auth/v1/', H = { apikey: CFG.key, 'Content-Type': 'application/json' }; let t = s.token;
  try {
    if (s.refresh && s.exp && Date.now() > s.exp - 60000) {
      const r = await fetch(base + 'token?grant_type=refresh_token', { method: 'POST', keepalive: true, headers: H, body: JSON.stringify({ refresh_token: s.refresh }) });
      if (r.status >= 400 && r.status < 500 && r.status !== 429) return true;   // already cancelled
      const a = await r.json(); if (!a.access_token) return false; t = a.access_token;
    }
    const r = await fetch(base + 'logout?scope=local', { method: 'POST', keepalive: true, headers: { ...H, Authorization: 'Bearer ' + t } });
    return r.ok || r.status === 401 || r.status === 403 || r.status === 404;
  } catch (e) { return false; }
}
function signOut() { const old = { token: CLOUD.token, refresh: CLOUD.refresh, exp: CLOUD.exp }; CLOUD.token = CLOUD.uid = CLOUD.email = CLOUD.refresh = ''; CLOUD.exp = 0; try { sessionStorage.removeItem('mg3-session'); } catch (e) { } if (S && !SEC.st.locked) { S.cloudCache = []; if (S.cloud) delete S.cloud.session; save(); } return endSession(old); }
async function syncCloud(quiet) {
  if (!CLOUD.token) return;
  try {
    const d = await api('/rest/v1/mg_requests?select=id,vehicle,kind,subject,details,created_at,mg_messages(id,sender,kind,body,created_at),mg_workshop_docs(id,kind,reference,details,amount,created_at,mg_quote_decisions(decision))&owner=eq.' + CLOUD.uid + '&order=created_at.desc&limit=100');
    S.cloudCache = Array.isArray(d) ? d : []; save(); if (!quiet) toast('Workshop inbox updated');
    if (nav.page === 'fix' || nav.page === 'home') render();
  } catch (e) { if (!quiet) toast(e.message); }
}
function vehicleLine(v, withPlate) { return v ? [v.year, v.make, v.model].filter(Boolean).join(' ') + (v.name ? ` ("${v.name}")` : '') + (withPlate && v.plate ? ', plate ' + v.plate : '') + (v.odo ? ', ' + km(v.odo) : '') : 'General'; }
function waLink(text) { return 'https://wa.me/' + WS.wa + '?text=' + encodeURIComponent(text); }
function askFix(vid, kind, subject) { nav.ask = { vehicleId: vid || curV(), kind: kind || 'Question', subject: subject || '' }; go('fix', 'ask'); }

const GUIDE = [
  { re: /brake (fail|gone)|no brake|brakes? (not|aren)|pedal (to|goes to) (the )?floor/i, crit: 1, t: 'Brake failure risk', a: 'Do not drive the vehicle. A soft or sinking pedal can mean fluid loss, a failed master cylinder or air in the lines. Have it towed or call Robotik Fix for a pickup.', svc: 'Brakes' },
  { re: /overheat|temperature (high|gauge)|steam|coolant/i, crit: 1, t: 'Overheating', a: 'Pull over safely and switch off. Never open the radiator cap while hot. Common causes: low coolant, leaking hose, failed fan, thermostat or water pump. Driving on can warp the cylinder head.', svc: 'Cooling system check' },
  { re: /oil (light|pressure)|red oil/i, crit: 1, t: 'Oil pressure warning', a: 'Stop the engine as soon as it is safe. Check the dipstick when cool. Running with low oil pressure can destroy the engine within minutes.', svc: 'Oil service / diagnostics' },
  { re: /smoke|burning smell|fire/i, crit: 1, t: 'Smoke or burning smell', a: 'Stop, switch off and move away from the vehicle if there is smoke from under the bonnet. Blue exhaust smoke = burning oil; white thick smoke = coolant; black = rich fuel mixture.', svc: 'Diagnostics' },
  { re: /brake|squeal|grind|judder|pulsat/i, t: 'Brake noise or vibration', a: 'Squealing often means worn pads; grinding means metal on metal — stop driving soon. Vibration when braking usually means warped discs, which Robotik Fix can resurface instead of replacing.', svc: 'Brake pads / disc resurfacing' },
  { re: /vibrat|shak|pull(s|ing)? (to|left|right)|steering (wheel )?(off|not straight)|wobble/i, t: 'Vibration or pulling', a: 'Shaking at 80–120 km/h is usually wheel balancing; pulling to one side is alignment or uneven tyre pressure; a bent rim causes wobble at all speeds. These are quick fixes on a 3D aligner and balancer.', svc: 'Wheel alignment & balancing' },
  { re: /tyre|tire|puncture|bulge|flat/i, t: 'Tyres', a: 'Check pressures weekly when cold (see the sticker in the door frame). Replace tyres with a bulge, cuts to the sidewall, tread under 1.6 mm, or older than 5–6 years (check the 4-digit date code).', svc: 'Tyres & wheels' },
  { re: /won.?t start|not start|crank|click|battery/i, t: 'Starting problems', a: 'Rapid clicking usually means a weak battery or loose terminals. No sound at all can be the starter, ignition switch or immobiliser. Slow cranking in the morning means the battery is near the end of its life.', svc: 'Battery & electrical test' },
  { re: /check engine|engine light|warning light|ecu|code/i, t: 'Engine warning light', a: 'A steady light means a fault is stored — get it scanned soon. A flashing light means misfiring: reduce speed and avoid long trips. A loose fuel cap can also trigger it.', svc: 'Computer diagnostics' },
  { re: /a\/?c|air ?con|not cool/i, t: 'Air conditioning', a: 'Weak cooling is often low gas from a leak, a dirty condenser or cabin filter, or a failing compressor clutch. A gauge test finds the cause before refilling.', svc: 'AC diagnosis & service' },
  { re: /fuel (consumption|usage)|drinks fuel|mileage (bad|poor)|km per litre|economy/i, t: 'High fuel consumption', a: 'Check tyre pressures, air filter and spark plugs first. Dragging brakes, a faulty oxygen sensor or thermostat stuck open also raise consumption. Log full-tank fills here to track km/L.', svc: 'Service & diagnostics' },
  { re: /noise|knock|rattle|clunk/i, t: 'Noises', a: 'Clunks over bumps point to suspension bushes, links or shock absorbers. Knocking from the engine under load needs prompt attention. Note when the noise happens (speed, braking, turning) and tell the technician.', svc: 'Suspension / inspection' }
];
function localAnswer(q) {
  const hits = GUIDE.filter(g => g.re.test(q));
  if (!hits.length) return { text: 'I could not match that to a common issue. Note when it happens (cold start, speed, braking, turning), any warning lights and sounds, then send it to Robotik Fix on WhatsApp — a technician will reply.', crit: false };
  return { text: hits.slice(0, 2).map(g => `${g.crit ? '⚠️ ' : ''}${g.t}\n${g.a}\nRobotik Fix service: ${g.svc}.`).join('\n\n') + '\n\nThis is general guidance, not a diagnosis.', crit: hits.some(g => g.crit) };
}

function renderFix(view) {
  const sub = nav.sub || 'ask';
  const cloudDocs = S.cloudCache.reduce((n, r) => n + (r.mg_workshop_docs || []).length, 0);
  const pend = S.fixdocs.filter(f => f.status === 'Awaiting decision' || f.status === 'Unpaid').length;
  view.innerHTML = `<div class="fixhero"><div class="row between"><div><small style="opacity:.85">Your workshop</small><h2>Robotik Fix</h2><div class="small" style="opacity:.9">${esc(WS.address)}</div></div><img src="logo-tile.png" alt="" width="56" height="56" style="width:56px;height:56px;border-radius:14px;background:#fff;flex:none"></div>
  <div class="row wrap" style="margin-top:12px"><a class="btn sm" style="background:rgba(255,255,255,.2)" href="tel:${WS.tel}">📞 Call</a><a class="btn sm wa" href="${waLink('Hello Robotik Fix, I am contacting you from MyGarage.')}" target="_blank" rel="noopener">WhatsApp</a>${WS.email ? `<a class="btn sm" style="background:rgba(255,255,255,.2)" href="mailto:${esc(WS.email)}">✉️ Email</a>` : ''}<a class="btn sm" style="background:rgba(255,255,255,.2)" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Robotik Fix ' + WS.address)}">📍 Map</a></div></div>
  <div class="seg">${[['ask', 'Ask'], ['docs', `Documents${pend ? ' (' + pend + ')' : ''}`], ['requests', 'Requests'], ['account', cloudOn() ? (CLOUD.token ? 'Connected' : 'Sign in') : 'Inbox']].map(([k, l]) => `<button data-t="${k}" class="${k === sub ? 'on' : ''}">${l}</button>`).join('')}</div><div id="fixbody"></div>`;
  $$('.seg button', view).forEach(b => b.onclick = () => go('fix', b.dataset.t));
  const body = $('#fixbody', view);
  ({ ask: fixAsk, docs: fixDocs, requests: fixRequests, account: fixAccount })[sub](body, cloudDocs);
}
function fixAsk(body) {
  const pre = nav.ask || {}; nav.ask = null;
  body.innerHTML = `<div class="card"><h3 style="margin-top:0">Ask about your vehicle</h3>
  <div class="row wrap" style="gap:6px;margin-bottom:10px">${['My steering vibrates', 'Brakes are squealing', 'AC is not cooling', 'Check engine light is on', 'Car is drinking fuel', 'When is my next service?'].map(q => `<button class="btn ghost sm qq">${q}</button>`).join('')}</div>
  <form id="af"><label class="f">Vehicle<select name="vehicleId">${vOpts(pre.vehicleId || curV() || S.vehicles[0].id)}</select></label>
  <label class="f">Type<select name="kind">${ASK_KINDS.map(k => `<option ${k === pre.kind ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
  <label class="f">Your question or the fault<textarea name="q" maxlength="2000" placeholder="e.g. The car shakes at 100 km/h and pulls to the left">${esc(pre.subject || '')}</textarea></label>
  <label class="chk"><input type="checkbox" name="plate" checked> Include plate number</label>
  <p class="small muted" id="askshare" style="margin:2px 0 10px">WhatsApp opens with your message ready. You can read and edit it before you send. It contains only: the vehicle (make, model, year), the plate if ticked, your name and what you type.</p>
  <div class="grid2"><button type="button" class="btn ghost" id="quick">💡 Quick answer</button><button type="button" class="btn wa" id="wa">WhatsApp Robotik Fix</button></div>
  ${cloudOn() && CLOUD.token ? '<div class="grid2" style="margin-top:8px"><button type="button" class="btn" id="inbox">📨 Send to workshop</button><button type="button" class="btn or" id="ai">✨ Ask AI</button></div>' : ''}
  </form><div id="ans"></div></div>
  <section class="card" aria-labelledby="hwh"><h3 id="hwh" style="margin-top:0">What happens when you ask</h3>
  <ol class="hsteps"><li><b>You send the message</b><span>On WhatsApp to ${esc(WS.phone)}, or to the workshop inbox if you are signed in. Quick answer works offline and sends nothing.</span></li>
  <li><b>Robotik Fix replies</b><span>A technician answers your question, or asks for a photo or a visit if the fault needs looking at.</span></li>
  <li><b>You decide</b><span>For work, you get a quotation first. Nothing is booked or charged until you agree it with the workshop.</span></li></ol>
  <p class="small muted" style="margin:8px 0 0">Your papers, photos and other records stay on this phone. Robotik Fix only sees what you send. <a href="privacy.html" target="_blank" rel="noopener">Privacy notice</a></p></section>
  <div class="card small muted">Robotik Fix services: diagnostics · oil service · brake pads & disc resurfacing · 3D wheel alignment & balancing · tyres · rim straightening · aluminium welding · AC repair · shock absorbers · panel beating & spray painting · fleet tyre management.</div>`;
  const f = $('#af', body), ans = $('#ans', body);
  $$('.qq', body).forEach(b => b.onclick = () => { f.q.value = b.textContent; if (/service/.test(b.textContent)) f.kind.value = 'Book a service'; });
  const ctx = () => { const v = V(f.vehicleId.value); return { v, text: f.q.value.trim() }; };
  const record = via => { const { v, text } = ctx(); S.requests.unshift({ id: uid(), vehicleId: v ? v.id : '', kind: f.kind.value, text, date: today(), via }); save(); };
  $('#quick', body).onclick = () => {
    const { v, text } = ctx(); if (!text) return toast('Type your question first');
    let a = localAnswer(text);
    if (/service|due/i.test(text) && v) { const ns = nextService(v); a = { text: ns ? `${v.name}: next routine service ${ns.dueKm ? 'at ' + km(ns.dueKm) + ' (now ' + km(v.odo) + ')' : ''}${ns.dueDate ? ' or by ' + fdate(ns.dueDate) : ''}, whichever comes first.` : `No service has been recorded for ${v.name}. Log the last service under Records → Maintenance and MyGarage will work out the next one.` }; }
    ans.innerHTML = `<div class="answer">${esc(a.text)}</div><p class="small muted">Want a technician to look at it? Tap WhatsApp to send the details to Robotik Fix.</p>`;
  };
  $('#wa', body).onclick = () => {
    const { v, text } = ctx(); if (!text) return toast('Type your question first');
    const msg = `Hello Robotik Fix (via MyGarage)\n${f.kind.value}: ${text}\nVehicle: ${vehicleLine(v, f.plate.checked)}${S.profile.name ? '\nName: ' + S.profile.name : ''}`;
    record('WhatsApp'); window.open(waLink(msg), '_blank', 'noopener');
  };
  if ($('#inbox', body)) $('#inbox', body).onclick = async () => {
    const { v, text } = ctx(); if (!text) return toast('Type your question first');
    try { await api('/rest/v1/mg_requests', 'POST', { vehicle: vehicleLine(v, f.plate.checked).slice(0, 200), kind: f.kind.value, subject: text.slice(0, 80), details: text }); record('Workshop inbox'); toast('Sent to Robotik Fix'); f.q.value = ''; syncCloud(true); }
    catch (e) { toast(e.message); }
  };
  if ($('#ai', body)) $('#ai', body).onclick = async () => {
    const { v, text } = ctx(); if (!text) return toast('Type your question first');
    if (!confirm('Send your question and this vehicle\'s make, model, year and mileage to the AI service?')) return;
    const loc = localAnswer(text); ans.innerHTML = '<div class="answer">Thinking…</div>';
    try {
      const r = await fetch(CFG.url.replace(/\/$/, '') + '/functions/v1/ask-robotik', { method: 'POST', headers: { Authorization: 'Bearer ' + CLOUD.token, apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ question: text, vehicle: v ? { name: [v.year, v.make, v.model].filter(Boolean).join(' ') || v.name, year: String(v.year || ''), odometer: String(v.odo || ''), maintenance: S.maint.filter(m => m.vehicleId === v.id).slice(-10).map(m => ({ name: m.title, due: m.nextDate, dueKm: m.nextKm })) } : null }) });
      const d = await r.json(); if (!r.ok) throw Error(d.error || 'AI unavailable');
      ans.innerHTML = `<div class="answer">${loc.crit ? '⚠️ Safety first: stop safely and do not keep driving.\n\n' : ''}${esc(d.answer)}</div><p class="small muted">AI guidance is not a diagnosis.</p>`;
    } catch (e) { ans.innerHTML = `<div class="answer">${esc('AI unavailable (' + e.message + '). Quick answer:\n\n' + loc.text)}</div>`; }
  };
}
function fixDocs(body) {
  const local = forV(S.fixdocs).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const cloud = [];
  for (const r of S.cloudCache) for (const d of (r.mg_workshop_docs || [])) cloud.push({ r, d });
  body.innerHTML = `<div class="card small">Job cards, quotations, invoices and reports from Robotik Fix. ${cloudOn() ? (CLOUD.token ? 'Connected documents appear automatically.' : 'Sign in under ☁️ to receive them automatically.') : 'Save a document Robotik Fix sent you (PDF or photo) to keep it with the vehicle.'}</div>
  <div class="row" style="margin-bottom:10px"><button class="btn or grow" id="addfd">＋ Save a document I received</button>${CLOUD.token ? '<button class="btn ghost" id="sync">⟳</button>' : ''}</div>
  ${cloud.length ? `<h3>From the workshop inbox</h3>${cloud.map(({ r, d }, i) => { const dec = Array.isArray(d.mg_quote_decisions) ? d.mg_quote_decisions[0] : d.mg_quote_decisions; return `<div class="card doc-paper"><div class="row between"><b>🧾 ${esc(d.kind)} · ${esc(d.reference)}</b>${d.amount != null ? `<b>${money(d.amount)}</b>` : ''}</div><div class="small muted">${esc(r.vehicle)} · ${fdate((d.created_at || '').slice(0, 10))}</div><p style="white-space:pre-wrap;margin:8px 0">${esc(d.details)}</p>${d.kind === 'Quotation' ? (dec ? chip(dec.decision, dec.decision === 'Approved' ? 'green' : 'red') : `<div class="row"><button class="btn sm" data-cq="${i}" data-dec="Approved">✅ Approve</button><button class="btn ghost sm" data-cq="${i}" data-dec="Declined">Decline</button></div>`) : ''}<div class="row" style="margin-top:8px"><button class="btn ghost sm" data-keep="${i}">Save to my records</button></div></div>`; }).join('')}` : ''}
  <h3>Saved on this phone</h3><div class="card list">${local.length ? listHTML('fixdocs', local) : empty('🧾', 'No documents saved yet')}</div>`;
  $('#addfd', body).onclick = () => openForm('fixdoc');
  if ($('#sync', body)) $('#sync', body).onclick = () => syncCloud();
  $$('[data-cq]', body).forEach(b => b.onclick = async () => {
    const { d } = cloud[b.dataset.cq];
    if (!confirm(`${b.dataset.dec === 'Approved' ? 'Approve' : 'Decline'} quotation ${d.reference} for ${money(d.amount)}? This is final and Robotik Fix will be notified.`)) return;
    try { await api('/rest/v1/mg_quote_decisions', 'POST', { document_id: d.id, decision: b.dataset.dec }); toast('Decision sent'); syncCloud(true); } catch (e) { toast(e.message); }
  });
  $$('[data-keep]', body).forEach(b => b.onclick = () => {
    const { r, d } = cloud[b.dataset.keep];
    if (S.fixdocs.some(x => x.cloudId === d.id)) return toast('Already saved');
    const v = S.vehicles.find(v => v.plate && r.vehicle.toLowerCase().replace(/\s/g, '').includes(v.plate.toLowerCase().replace(/\s/g, ''))) || S.vehicles.find(v => r.vehicle.includes(v.name));
    openForm('fixdoc', null, { vehicleId: v ? v.id : curV(), kind: FIX_KINDS.includes(d.kind) ? d.kind : 'Inspection report', ref: d.reference, date: (d.created_at || '').slice(0, 10), amount: d.amount ?? '', details: d.details, cloudId: d.id });
  });
  wireRecent(body);
}
function fixDocSheet(r) {
  const v = V(r.vehicleId);
  sheet(`<h2>🧾 ${esc(r.kind)} ${esc(r.ref || '')}</h2><p class="muted">${esc(v ? v.name + ' · ' + (v.plate || '') : '')} · ${fdate(r.date)}</p>
  ${r.amount ? `<div class="kpi" style="margin-bottom:10px"><span>Amount</span><b>${money(r.amount)}</b></div>` : ''}
  <p style="white-space:pre-wrap">${esc(r.details || '')}</p><p>Status: ${chip(r.status || 'Received', 'blue')}</p>
  <div class="grid2">
  ${r.kind === 'Quotation' && r.status === 'Awaiting decision' ? '<button class="btn" data-st="Approved">✅ Approve</button><button class="btn ghost" data-st="Declined">Decline</button>' : ''}
  ${r.kind === 'Invoice' && r.status !== 'Paid' ? '<button class="btn" data-st="Paid">Mark as paid</button>' : ''}
  ${r.kind === 'Invoice' || r.kind === 'Job card' ? '<button class="btn ghost" id="tohist">Add to service history</button>' : ''}
  ${r.att ? '<button class="btn ghost" id="open">📎 Open file</button>' : ''}
  <button class="btn wa" id="wa">Ask about it</button><button class="btn ghost" id="edit">✏️ Edit</button></div>
  ${r.kind === 'Quotation' && r.status === 'Awaiting decision' ? '<p class="small muted">Approving here records your decision on this phone. Tap "Ask about it" to confirm the approval with Robotik Fix on WhatsApp.</p>' : ''}`, el => {
    $$('[data-st]', el).forEach(b => b.onclick = () => {
      r.status = b.dataset.st; r.statusDate = today(); save(); closeSheet(); render(); toast(r.kind + ' marked ' + r.status.toLowerCase());
      if (r.kind === 'Quotation') window.open(waLink(`Hello Robotik Fix, I have ${r.status === 'Approved' ? 'APPROVED' : 'DECLINED'} quotation ${r.ref || ''} (${money(r.amount)}) for ${vehicleLine(v, true)}.`), '_blank', 'noopener');
    });
    if ($('#tohist', el)) $('#tohist', el).onclick = () => { closeSheet(); openForm('maint', null, { vehicleId: r.vehicleId, date: r.date, kind: 'Repair', title: (r.details || r.kind).split('\n')[0].slice(0, 80), cost: r.kind === 'Invoice' ? r.amount : '', workshop: 'Robotik Fix', notes: (r.kind + ' ' + (r.ref || '')).trim(), odo: v ? v.odo : '' }); };
    if ($('#open', el)) $('#open', el).onclick = () => openAttachment(r.att.id);
    $('#wa', el).onclick = () => window.open(waLink(`Hello Robotik Fix, about ${r.kind} ${r.ref || ''} (${money(r.amount)}) for ${vehicleLine(v, true)}: `), '_blank', 'noopener');
    $('#edit', el).onclick = () => openForm('fixdoc', r);
  });
}
function fixRequests(body) {
  const loc = forV(S.requests.map(r => r)).filter(r => !curV() || r.vehicleId === curV());
  body.innerHTML = `${CLOUD.token ? `<h3>Workshop inbox</h3>${S.cloudCache.length ? S.cloudCache.map((r, i) => `<div class="card"><div class="row between"><b>${esc(r.kind)}: ${esc(r.subject)}</b><span class="small muted">${fdate((r.created_at || '').slice(0, 10))}</span></div><div class="small muted">${esc(r.vehicle)}</div>${(r.mg_messages || []).sort((a, b) => a.created_at.localeCompare(b.created_at)).map(m => `<div class="thread"><b>${esc(m.sender === CLOUD.uid ? 'You' : 'Robotik Fix')} · ${esc(m.kind)}</b><br>${esc(m.body)}</div>`).join('')}<form class="row" data-reply="${i}" style="margin-top:8px"><input name="m" placeholder="Reply…" style="flex:1;padding:9px;border-radius:10px;border:1.5px solid var(--line);background:var(--bg)"><button class="btn sm">Send</button></form></div>`).join('') : empty('📨', 'No workshop requests yet')}` : ''}
  <h3>Sent from this phone</h3><div class="card list">${loc.length ? loc.map(r => `<div class="item"><div class="ic">${r.via === 'WhatsApp' ? '💬' : '📨'}</div><div class="grow"><div class="t">${esc(r.kind)}</div><div class="small muted">${fdate(r.date)} · ${esc(vname(r.vehicleId))} · via ${esc(r.via)}</div><div class="small">${esc(r.text)}</div></div></div>`).join('') : empty('💬', 'Questions you send to Robotik Fix appear here')}</div>`;
  $$('[data-reply]', body).forEach(f => f.onsubmit = async e => {
    e.preventDefault(); const m = f.m.value.trim(); if (!m) return;
    try { await api('/rest/v1/mg_messages', 'POST', { request_id: S.cloudCache[f.dataset.reply].id, kind: 'Reply', body: m.slice(0, 2000) }); f.m.value = ''; syncCloud(true); toast('Reply sent'); } catch (x) { toast(x.message); }
  });
}
function fixAccount(body) {
  if (!cloudOn()) { body.innerHTML = `<div class="card"><h3 style="margin-top:0">Workshop inbox</h3><p>When Robotik Fix connects your account, job cards, quotations and invoices arrive here automatically and you can approve quotations in the app.</p><p class="small muted">Until then: everything else works offline on this phone, questions go by WhatsApp, and you can save documents Robotik Fix sends you under 🧾 Documents.</p><a class="btn wa block" target="_blank" rel="noopener" href="${waLink('Hello Robotik Fix, please connect my MyGarage account to your workshop inbox.')}">Ask Robotik Fix to connect me</a></div>`; return; }
  if (!CLOUD.token) {
    body.innerHTML = `<div class="card"><h3 style="margin-top:0">Sign in to the Robotik Fix inbox</h3><p class="small muted">Use the account Robotik Fix created for you. Your vehicle records stay on this phone unless you choose to back them up.</p>
    <form id="lf"><label class="f">Email<input name="email" type="email" autocomplete="username" required></label><label class="f">Password<input name="password" type="password" minlength="8" autocomplete="current-password" required></label><p class="small muted">Used to sign you in and answer your requests. If you create an account you accept the <a href="https://app.robotikfix.com/legal/terms.html" target="_blank" rel="noopener">Terms of use</a>. <a href="privacy.html" target="_blank" rel="noopener">Privacy notice</a></p><button class="btn or block">Sign in</button><button type="button" class="btn ghost block" id="fgp" style="margin-top:8px">Forgot password?</button>${CFG.allowSignup ? '<button type="button" class="btn ghost block" id="su" style="margin-top:8px">Create account</button>' : ''}</form></div>`;
    const go2 = async signup => { const f = $('#lf', body); const data = { email: f.email.value.trim(), password: f.password.value }; if (!data.email || data.password.length < 8) return toast('Enter email and a password of 8+ characters');
      try { const a = await api('/auth/v1/' + (signup ? 'signup' : 'token?grant_type=password'), 'POST', data, false); if (!a.access_token) return toast('Check your email to confirm, then sign in'); { const ps = SEC.profiles(), me = ps.find(x => x.id === SEC.active().id); if (me.cloudUid && me.cloudUid !== a.user.id) return toast('This profile belongs to another account — switch profile in Settings'); me.cloudUid = a.user.id; SEC.saveProfiles(ps); } setSession(a); toast('Signed in'); await syncCloud(true); go('fix', 'docs'); } catch (e) { toast(e.message); } };
    $('#lf', body).onsubmit = e => { e.preventDefault(); go2(false); };
    if ($('#su', body)) $('#su', body).onclick = () => go2(true);
    $('#fgp', body).onclick = () => forgotCloud($('#lf', body));
    return;
  }
  body.innerHTML = `<div class="card"><h3 style="margin-top:0">☁️ Connected</h3><p class="small">${esc(CLOUD.email)}</p><div class="grid2"><button class="btn" id="sync">⟳ Refresh inbox</button><button class="btn ghost" id="out">Sign out</button></div></div>
  <div class="card"><h3 style="margin-top:0">Cloud backup</h3><p class="small muted">Copies your vehicles and records (not photos or files) to your private account so you can restore them on a new phone.</p><div class="grid2"><button class="btn" id="up">⬆️ Back up</button><button class="btn ghost" id="down">⬇️ Restore</button></div></div>`;
  $('#sync', body).onclick = () => syncCloud();
  $('#out', body).onclick = async () => { const p = signOut(); render(); toast('Signed out'); if (await p === false) toast('Signed out on this phone. No connection to the server, so the sign-in there was not cancelled.'); };
  $('#up', body).onclick = async () => {
    try {
      const rec = { format: 'mygarage-v3', Vehicles: S.vehicles, data: coreData() };
      const old = await api('/rest/v1/mg_garages?select=revision&owner=eq.' + CLOUD.uid);
      if (old && old.length) { const res = await api('/rest/v1/mg_garages?owner=eq.' + CLOUD.uid + '&revision=eq.' + old[0].revision, 'PATCH', { records: rec, revision: old[0].revision + 1 }); if (!res || !res.length) throw Error('Backup changed elsewhere — try again'); }
      else await api('/rest/v1/mg_garages', 'POST', { owner: CLOUD.uid, records: rec });
      toast('Backed up to your account');
    } catch (e) { toast(e.message); }
  };
  $('#down', body).onclick = async () => {
    try { const d = await api('/rest/v1/mg_garages?select=records&owner=eq.' + CLOUD.uid); if (!d || !d.length) return toast('No cloud backup yet');
      if (!confirm('Replace the records on this phone with your cloud backup?')) return;
      const r = d[0].records; if (r.format === 'mygarage-v3') applyData(r.data); else { const keep = S; S = Object.assign(blank(), { profile: keep.profile, settings: keep.settings }); importLegacy(r); }
      save(); render(); toast('Restored');
    } catch (e) { toast(e.message); }
  };
}

/* ---------- WALLET (v5.2): every paper in one place ---------- */
const WALLET_KEYS = ['wallet', 'docs', 'renew', 'compliance', 'ddocs', 'glovebox', 'scan'];
function renderWallet(view) {
  const vid = curV(), vs = vid ? [V(vid)] : S.vehicles;
  const tot = vs.reduce((a, v) => { const p = papersState(v.id); a.ok += p.ok; a.total += p.total; a.bad += p.bad; a.soon += p.soon; return a; }, { ok: 0, total: 0, bad: 0, soon: 0 });
  const row = (v, t) => { const d = latestDoc(v.id, t), n = d && d.expiry ? daysTo(d.expiry) : null; return `<button class="drow" data-wv="${v.id}" data-wt="${esc(t)}" type="button"><span class="grow">${esc(t)}<span>${d ? esc(d.issuer || d.ref || (d.expiry ? 'Expires ' + fdate(d.expiry) : 'On file')) : 'Not added yet'}</span></span>${!d ? '<i class="tag">Add</i>' : n == null && noExpiry(d) ? '<i class="tag warn">Add expiry</i>' : n == null ? '<i class="tag ok">On file</i>' : n < 0 ? '<i class="tag bad">Expired</i>' : n <= 30 ? `<i class="tag warn">${plural(n, 'day')}</i>` : '<i class="tag ok">Valid</i>'}</button>`; };
  const MODS = [['wallet', 'idcard', 'Checkpoint wallet', 'Show papers to an officer, offline'], ['renew', 'renew', 'Renew & verify', 'Licence, roadworthiness and insurance renewals'], ['docs', 'shield', 'Insurance & licences', 'All papers, history and copies'], ['compliance', 'check', 'Compliance centre', 'Is each vehicle road-legal?'], ['ddocs', 'lock', 'Driver documents', 'Licences, IDs, guarantor forms'], ['glovebox', 'folder', 'Glovebox', 'Receipts, manuals, warranties'], ['scan', 'camera', 'Scan a document', 'Photograph and file a paper']];
  view.innerHTML = `<h2>Wallet</h2>
  <div class="wsum ${tot.bad ? 'bad' : tot.soon ? 'warn' : ''}"><span class="rf3d">${ico('shield')}</span><span class="grow"><b>${tot.ok} of ${tot.total} key papers valid or on file</b><span>${tot.bad ? plural(tot.bad, 'paper') + ' expired' : tot.soon ? plural(tot.soon, 'paper') + ' expiring within 30 days' : 'Nothing expiring in the next 30 days'}</span></span></div>
  ${vs.map(v => `<h3>${esc(v.name)}${v.plate ? ` <span class="muted small">${esc(v.plate)}</span>` : ''}</h3><div class="menu2">${PAPERS4.map(t => row(v, t)).join('')}</div>`).join('')}
  <h3>Documents & tools</h3><div class="menu2">${MODS.map(([k, g, t, d]) => { const n = tileBadge(k); return `<button data-tile="${k}" type="button"><span class="rf3d" style="--a:${P3[(TILE[k] || [])[3] || 'navy'][0]};--b:${P3[(TILE[k] || [])[3] || 'navy'][1]}">${ico(g)}</span><span class="grow">${esc(t)}<span>${esc(d)}</span></span>${n ? `<i class="tag bad">${n}</i>` : ''}<span class="chev" aria-hidden="true">›</span></button>`; }).join('')}</div>
  <p class="small muted">Copies stay encrypted on this phone. Carry originals — acceptance of digital copies is up to the officer. Insurance is sold only through licensed partners once regulatory clearance is confirmed.</p>`;
  $$('[data-wt]', view).forEach(b => b.onclick = () => quickPaper(b.dataset.wv, b.dataset.wt));
  $$('[data-tile]', view).forEach(b => b.onclick = () => openTile(b.dataset.tile));
}

/* ---------- MORE (v5.2) ---------- */
function renderAccount(view) {
  const rem = reminders().filter(r => r.level !== 'info').length, signed = !!(S.cloud && S.cloud.session), fbq = (S.feedback || []).filter(f => f.status === 'queued').length;
  const SECS = [['Robotik Fix', [
    ['fixacct', 'send', 'Robotik Fix', 'Ask a question, quotes, invoices, job updates'],
    ['cloud', 'lock', 'Cloud account & backup', signed ? 'Signed in · backup, registry, bookings, privacy' : 'Sign in to back up and use online services']]],
  ['My records', [
    ['records', 'book2', 'All records', 'Fuel, trips, maintenance, papers, expenses'],
    ['reminders', 'bell', 'Reminders', rem ? rem + ' need attention' : 'All caught up'],
    ['reports', 'chart', 'Reports', 'Spending, cost per km, fuel economy, export']]],
  ['Help', [
    ['support', 'bell', 'Help & support', 'Answers, contact us, report a lost phone or leak']]],
  ['App', [
    ['settings', 'gear', 'Settings & backup', 'Backup file, PIN lock, profile, look, alerts'],
    ['feedback', 'sparkle', 'Beta feedback & bug report', fbq ? fbq + ' waiting to send' : 'Tell us what to fix or improve'],
    ['privacy', 'shield', 'Privacy notice', 'How MyGarage handles your data']]]];
  const lb = lastBackupDate(), risk = backupRisk();
  view.innerHTML = `<h2>More</h2>
  <div class="card row bkrow ${risk ? risk.level : 'ok'}"><span class="rf3d">${ico('cloud')}</span><span class="grow"><b>Backup</b><span class="small muted">${lb ? 'Last backup ' + fdate(lb) : 'Not backed up yet: records are only on this phone'}</span></span><button type="button" class="btn ${risk ? 'or' : 'ghost'} sm" id="mbk">Back up now</button></div>
  <button class="card row prof" id="prof" type="button"><span class="rf3d big">${ico('person')}</span><span class="grow"><b>${esc(S.profile.name || 'Your name')}</b><span class="small muted">${esc(S.profile.phone || 'Add your phone in Settings')} · ${plural(S.vehicles.length, 'vehicle')}${S.drivers.length ? ' · ' + plural(S.drivers.length, 'driver') : ''}</span></span><span class="chev" aria-hidden="true">›</span></button>
  ${SECS.map(([h, rows]) => `<h3>${h}</h3><div class="menu2">${rows.map(([k, g, t, d]) => `<button data-a="${k}" type="button"><span class="rf3d">${ico(g)}</span><span class="grow">${esc(t)}<span>${esc(d)}</span></span><span class="chev" aria-hidden="true">›</span></button>`).join('')}</div>`).join('')}`;
  $('#prof', view).onclick = () => go('more', 'settings');
  $('#mbk', view).onclick = backupNow;
  $$('[data-a]', view).forEach(b => b.onclick = () => ({ fixacct: () => go('fix'), cloud: () => go('fix', 'docs'), records: () => go('records'), reminders: () => go('more', 'reminders'), reports: () => go('more', 'reports'), settings: () => go('more', 'settings'), feedback: () => feedbackForm(), privacy: () => window.open('privacy.html', '_blank', 'noopener'), support: () => supportHelp() })[b.dataset.a]());
}

/* ---------- HELP & SUPPORT (v5.7): the playbook shared with the other Robotik apps (support.js). Nothing is sent until the owner presses send. ---------- */
function supportHelp(o) {
  if (!window.RFSupport) return toast('Help did not load. Call or WhatsApp 0803 251 6258');
  RFSupport.open(Object.assign({ app: 'motami', version: VERSION, legal: 'https://app.robotikfix.com/legal/', info: () => [['Cloud', CLOUD.token ? 'signed in' : cloudOn() ? 'not signed in' : 'off'], ['Last error', FB.lastError.slice(0, 120)]] }, o || {}));
}
// "Forgot password?" for the cloud account: the database emails a link to reset.html. Same answer whether or not the address has an account.
async function forgotCloud(form) {
  const em = form.email.value.trim(); if (!/^\S+@\S+\.\S+$/.test(em)) { toast('Type your email first'); form.email.focus(); return; }
  if (!cloudOn()) return toast('The cloud is not switched on in this copy');
  try {
    const r = await fetch(CFG.url.replace(/\/$/, '') + '/auth/v1/recover?redirect_to=' + encodeURIComponent(new URL('reset.html', location.href.split(/[?#]/)[0]).href), { method: 'POST', headers: { apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: em }) });
    toast(r.status === 429 ? 'A link was sent a moment ago. Wait a minute, then try again.' : 'If that email has an account, a link is on its way. Look in Spam too.');
  } catch (e) { toast('No internet connection'); }
}

/* ---------- BETA FEEDBACK & BUG REPORTS (v5.2) ---------- */
const FB = { lastError: '' };
window.addEventListener('error', e => { FB.lastError = String((e && e.message) || '').slice(0, 300); });
window.addEventListener('unhandledrejection', e => { FB.lastError = String((e && e.reason && e.reason.message) || e.reason || '').slice(0, 300); });
function fbDevice() {
  return { app: VERSION, look: S.settings.look || '', theme: S.settings.theme || 'light', screen: `${screen.width}x${screen.height}@${window.devicePixelRatio || 1}`, viewport: `${innerWidth}x${innerHeight}`, ua: navigator.userAgent.slice(0, 200), lang: navigator.language || '', online: navigator.onLine, standalone: isStandalone(), page: [nav.page, nav.sub].filter(Boolean).join('/'), error: FB.lastError };
}
function feedbackForm(kind) {
  const where = [nav.page, nav.sub].filter(Boolean).join(' › ') || 'home';
  sheet(`<h2>Beta feedback</h2><p class="small muted">Thank you for testing MyGarage. Reports go to the Robotik Fix product team. We never include your records, papers or photos unless you attach a screenshot.</p>
  <form id="fbf"><fieldset class="segf"><legend class="f">What is it?</legend>${[['bug', 'Something is broken'], ['idea', 'Idea or request'], ['design', 'Hard to use'], ['praise', 'I like this']].map(([k, l], i) => `<label><input type="radio" name="kind" value="${k}" ${(kind || 'bug') === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</fieldset>
  <label class="f">Where in the app?<input name="where" maxlength="80" value="${esc(where)}"></label>
  <label class="f" id="fbsev">How bad is it?<select name="sev"><option value="low">Small annoyance</option><option value="medium" selected>Gets in my way</option><option value="high">I can't do what I need</option><option value="critical">Lost data, money or security problem</option></select></label>
  <label class="f">Tell us what happened (required)<textarea name="text" maxlength="2000" required placeholder="What did you do, what did you expect, what happened instead?"></textarea></label>
  <label class="f">Screenshot (optional)<input name="shot" type="file" accept="image/*"></label>
  ${S.profile.phone ? `<label class="chk"><input type="checkbox" name="contact"> I agree that Robotik Fix may contact me about this report on ${esc(S.profile.phone)}</label><p class="small muted" style="margin-top:-4px">Leave it unticked and your phone number is not sent.</p>` : '<input type="hidden" name="contact" value="">'}
  <details class="small muted"><summary>Technical details sent with this report</summary><pre style="white-space:pre-wrap">${esc(JSON.stringify(fbDevice(), null, 1))}</pre></details>
  <button class="btn or block" id="fbgo">Send report</button></form>
  ${(S.feedback || []).length ? `<h3>Your reports</h3><div class="menu2">${S.feedback.slice(-5).reverse().map(f => `<div class="drow"><span class="grow">${esc(f.text.slice(0, 60))}<span>${fdate(f.date)} · ${esc(f.kind)}</span></span><i class="tag ${f.status === 'sent' ? 'ok' : 'warn'}">${f.status === 'sent' ? 'Sent' : 'Waiting'}</i></div>`).join('')}</div>` : ''}`, el => {
    const f = $('#fbf', el), sev = $('#fbsev', el);
    const upd = () => { sev.hidden = f.kind.value !== 'bug'; }; f.querySelectorAll('[name=kind]').forEach(r => r.onchange = upd); upd();
    f.onsubmit = async e => {
      e.preventDefault(); const text = f.text.value.trim(); if (text.length < 5) return toast('Please describe it in a few words');
      const rec = { id: uid(), date: today(), kind: f.kind.value, severity: f.kind.value === 'bug' ? f.sev.value : null, where: f.where.value.trim().slice(0, 80), text: text.slice(0, 2000), contact: f.contact && f.contact.checked ? (S.profile.phone || '') : '', consent: !!(f.contact && f.contact.checked && S.profile.phone), device: fbDevice(), status: 'queued' };
      let shot = f.shot.files && f.shot.files[0];
      if (shot) { try { shot = await fbShrink(shot); } catch (err) { shot = null; } }
      // a screenshot can show papers or IDs: if it cannot be uploaded right now it is kept encrypted (PIN profile) until it is sent
      if (shot && !(CLOUD.token && navigator.onLine && cloudOn())) {
        if (await requirePin('Your screenshot will wait on this phone until you are online and signed in. Screenshots can show papers, so they are only kept in a PIN-protected profile.')) {
          rec.shot = { id: 'fbshot' + rec.id.replace(/-/g, '').slice(0, 24), pending: true }; await FILES.put(rec.shot.id, shot);
        } else { shot = null; toast('Sending the report without the screenshot'); }
      }
      S.feedback = (S.feedback || []).concat(rec).slice(-30); save();
      $('#fbgo', el).disabled = true; $('#fbgo', el).textContent = 'Sending…';
      const ok = await fbSend(rec, shot);
      closeSheet(); render();
      if (ok) toast('Thank you — report sent');
      else sheet(`<h2>Saved on this phone</h2><p>We couldn't reach the MyGarage server, so your report is saved and will be sent automatically next time you're online${cloudOn() ? '' : ' and signed in'}.</p><p class="small muted">In a hurry? Send it to Robotik Fix on WhatsApp instead.</p><a class="btn wa block" target="_blank" rel="noopener" href="https://wa.me/${esc(WS.phone.replace(/\D/g, '').replace(/^0/, '234'))}?text=${encodeURIComponent('MyGarage beta report (' + rec.kind + (rec.severity ? ', ' + rec.severity : '') + ') — ' + rec.where + '\n\n' + rec.text + '\n\nApp v' + VERSION + ' · ' + rec.device.viewport)}">Send on WhatsApp</a><button class="btn ghost block" id="fbok" style="margin-top:8px">Done</button>`, e2 => { $('#fbok', e2).onclick = closeSheet; });
    };
  });
}
function fbShrink(file) {
  return new Promise((res, rej) => { const img = new Image(), u = URL.createObjectURL(file); img.onload = () => { const s = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob(b => b ? res(b) : rej(new Error('image')), 'image/jpeg', .75); }; img.onerror = rej; img.src = u; });
}
async function fbUpload(rec, shot) {   // private bucket, own folder; true when stored
  if (!(shot && CLOUD.token && CLOUD.uid)) return null;
  const path = `${CLOUD.uid}/${rec.id}.jpg`;
  try { const r = await fetch(CFG.url.replace(/\/$/, '') + '/storage/v1/object/feedback/' + path, { method: 'POST', headers: { apikey: CFG.key, Authorization: 'Bearer ' + CLOUD.token, 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: shot }); return r.ok ? path : null; } catch (e) { return null; }
}
async function fbSend(rec, shot) {   // public RPC: works signed in or not; the screenshot goes only when signed in
  if (!cloudOn() || !navigator.onLine) return false;
  try {
    if (!shot && rec.shot && rec.shot.pending) shot = await FILES.get(rec.shot.id).catch(() => null);
    const path = await fbUpload(rec, shot);
    const r = await api('/rest/v1/rpc/mg_feedback_submit', 'POST', { p: { client_id: rec.id, kind: rec.kind, severity: rec.severity, location: rec.where, body: rec.text, contact: rec.consent ? rec.contact : '', contact_consent: !!rec.consent, device: rec.device, screenshot_path: path } }, !!CLOUD.token);
    rec.status = 'sent'; rec.serverId = typeof r === 'string' ? r : (r && r.id) || '';
    if (path && rec.shot) { await FILES.del(rec.shot.id); delete rec.shot; }
    save(); return true;
  } catch (e) { return false; }
}
async function fbAttachPending(rec) {   // report already sent (e.g. before signing in); its screenshot follows once possible
  if (!(rec.shot && rec.shot.pending && CLOUD.token)) return false;
  const shot = await FILES.get(rec.shot.id).catch(() => null); if (!shot) { delete rec.shot; save(); return false; }
  const path = await fbUpload(rec, shot); if (!path) return false;
  try { await api('/rest/v1/rpc/mg_feedback_attach', 'POST', { p_client_id: rec.id, p_path: path }); await FILES.del(rec.shot.id); delete rec.shot; save(); return true; } catch (e) { return false; }
}
async function fbFlush() {
  if (SEC.st.locked || !S || !cloudOn() || !navigator.onLine) return;
  for (const f of (S.feedback || []).filter(x => x.status === 'queued')) await fbSend(f, null);
  for (const f of (S.feedback || []).filter(x => x.status === 'sent' && x.shot && x.shot.pending)) await fbAttachPending(f);
}
window.addEventListener('online', () => { try { fbFlush(); scanFlush(); } catch (e) { } });
setTimeout(() => { try { scanFlush(); } catch (e) { } }, 1500);

/* ---------- MORE ---------- */
function renderMore(view) {
  const sub = nav.sub;
  if (/^g-/.test(sub || '')) { const g = SVC_GROUPS.find(x => x[0] === sub.slice(2)) || SVC_GROUPS[0]; view.innerHTML = `<button class="btn ghost sm noprint" id="back">← Services</button><h2 style="margin-top:14px">${esc(g[1])}</h2>${groupTiles(g[0])}`; $('#back').onclick = () => go('more'); wireTiles(view); return; }
  if (sub) { view.innerHTML = `<button class="btn ghost sm noprint" id="back">← More</button><div id="mb" style="margin-top:10px"></div>`; const toAcct = ['settings', 'reports', 'reminders'].includes(sub); $('#back').innerHTML = toAcct ? '← More' : '← Services'; $('#back').onclick = () => go(toAcct ? 'account' : 'more'); return ({ drivers: moreDrivers, reminders: moreReminders, reports: moreReports, info: moreInfo, settings: moreSettings })[sub]($('#mb')); }
  if (/^g-/.test(sub || '')) return;
  const MOST = [['fuel', 'Log fuel'], ['renew', 'Renew vehicle papers'], ['fix', 'Ask or book Robotik Fix']];
  view.innerHTML = `<h2>Services</h2><div class="cats">${SVC_GROUPS.map(g => { const n = svcGroupBadge(g); return `<button class="cat" data-g="${g[0]}" type="button" style="--t:${SVC_PAL[g[0]][1]};--b:${P3[SVC_PAL[g[0]][0]][1]}">${badge3d(g[2], SVC_PAL[g[0]][0], '')}<b>${esc(g[1])}</b><span class="d">${esc(g[3])}</span>${n ? `<i class="badge">${n}</i>` : ''}</button>`; }).join('')}</div>
  <h3>Most used</h3><div class="menu2">${MOST.map(([k, l]) => `<button data-tile="${k}" type="button"><span class="grow">${esc(l)}</span><span class="chev">›</span></button>`).join('')}</div>`;
  $$('.cat', view).forEach(c => c.onclick = () => c.dataset.g === 'papers' ? go('wallet') : go('more', 'g-' + c.dataset.g));
  $$('.menu2 [data-tile]', view).forEach(b => b.onclick = () => openTile(b.dataset.tile)); return;
  const rem = reminders().filter(r => r.level !== 'info').length;
  view.innerHTML = `<h2>More</h2><div class="card list menu">${[
    ['drivers', '🧑‍✈️', 'Drivers', `${plural(S.drivers.length, 'driver')} · licences, contacts, trips`],
    ['reminders', '🔔', 'Reminders', rem ? `${rem} need attention` : 'All caught up'],
    ['reports', '📊', 'Reports', 'Spending, cost per km, fuel economy, export'],
    ['info', '🧭', 'Road & trip info', 'Emergency numbers, checkpoint papers, pre-trip checks'],
    ['settings', '⚙️', 'Settings & backup', 'Profile, alerts, notifications, backup']].map(([k, i, t, s]) => `<div class="item" data-m="${k}"><div class="ic">${i}</div><div class="grow"><div class="t">${t}</div><div class="small muted">${esc(s)}</div></div><div class="muted">›</div></div>`).join('')}</div>`;
  $$('[data-m]', view).forEach(i => i.onclick = () => go('more', i.dataset.m));
}
function moreDrivers(el) {
  const ds = curV() ? S.drivers.filter(d => d.vehicleId === curV()) : S.drivers;
  el.innerHTML = `<div class="row between"><h2>Drivers</h2><button class="btn or sm" id="addd">＋ Add driver</button></div>${ds.length ? ds.map(d => {
    const trips = S.trips.filter(t => t.driverId === d.id), dist = trips.reduce((s, t) => s + (t.endOdo !== '' && t.startOdo !== '' && t.endOdo != null ? Math.max(0, num(t.endOdo) - num(t.startOdo)) : 0), 0), fuel = S.fuel.filter(f => f.driverId === d.id).reduce((s, f) => s + num(f.cost), 0);
    const dd = d.licenceExpiry ? daysTo(d.licenceExpiry) : null;
    return `<div class="card"><div class="row"><div class="vimg">${ico('driver')}</div><div class="grow"><b>${esc(d.name)}</b><div class="small muted">${d.vehicleId ? '🚗 ' + esc(vname(d.vehicleId)) : 'No vehicle assigned'}</div><div class="small">Licence: ${dd == null ? chip('Not set', 'grey') : dd < 0 ? chip('Expired', 'red') : dd <= 30 ? chip(dd + ' days left', 'amber') : chip('Valid to ' + fdate(d.licenceExpiry), 'green')}</div></div></div>
    <div class="grid3" style="margin-top:10px"><div class="kpi"><span>Trips</span><b>${trips.length}</b></div><div class="kpi"><span>Distance</span><b>${km(dist)}</b></div><div class="kpi"><span>Fuel bought</span><b>${money(fuel)}</b></div></div>
    <div class="row wrap" style="margin-top:10px">${d.phone ? `<a class="btn ghost sm" href="tel:${esc(d.phone)}">📞 Call</a><a class="btn wa sm" target="_blank" rel="noopener" href="https://wa.me/${esc(d.phone.replace(/\D/g, '').replace(/^0/, '234'))}">WhatsApp</a>` : ''}<button class="btn ghost sm" data-ed="${d.id}">✏️ Edit</button><button class="btn or sm" data-inv="${d.id}">📲 ${d.invited && !d.revoked ? 'Re-send invite' : 'Invite to app'}</button>${d.secret && !d.revoked ? `<button class="btn sm" data-wal="${d.id}">🔐 Send wallet</button><button class="btn ghost sm" data-rev="${d.id}" style="color:var(--red)">🚫 Revoke</button>` : ''}</div>
    <div class="small muted" style="margin-top:6px">${d.revoked ? 'App access revoked' : d.lastUpdate ? 'Last update received ' + fdate(d.lastUpdate) : d.inviteExp ? (d.inviteExp > Date.now() ? 'Invite valid until ' + new Date(d.inviteExp).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Invite expired — re-send if not joined') : ''}${d.walletSent ? ' · Wallet v' + d.walletSent.ver + (d.walletSent.exp > Date.now() ? ' valid' : ' expired') : ''}</div></div>`;
  }).join('') : `<div class="card">${empty('🧑‍✈️', 'No drivers yet. Add the people who drive your vehicles to track trips, fuel and licence expiry.')}</div>`}`;
  $('#addd').onclick = () => openForm('driver', null, { vehicleId: curV() });
  $$('[data-ed]', el).forEach(b => b.onclick = () => openForm('driver', D(b.dataset.ed)));
  $$('[data-inv]', el).forEach(b => b.onclick = () => inviteDriver(D(b.dataset.inv)));
  $$('[data-wal]', el).forEach(b => b.onclick = () => sendWallet(D(b.dataset.wal)));
  $$('[data-rev]', el).forEach(b => b.onclick = () => revokeDriver(D(b.dataset.rev)));
}
function moreReminders(el) {
  const all = reminders(true).filter(r => !curV() || r.vehicleId === curV() || !r.vehicleId);
  const act = all.filter(r => r.level !== 'ok' && !r.snoozed && !r.done), later = all.filter(r => r.level === 'ok'), hid = all.filter(r => r.level !== 'ok' && (r.snoozed || r.done));
  const rowH = (r, i, extra) => `<div class="item"><div class="ic">${icoE(r.icon)}</div><div class="grow"><div class="t">${esc(r.title)}</div><div class="small muted">${esc(vname(r.vehicleId) === 'Unknown vehicle' ? '' : vname(r.vehicleId))} · ${esc(remWhen(r))}${r.due ? ' · ' + fdate(r.due) : ''}</div></div>${extra(i)}</div>`;
  el.innerHTML = `<div class="row between"><h2>Reminders</h2><button class="btn ghost sm" id="ics">📅 Calendar</button></div>
  <div class="card small">Reminders pop up when you open MyGarage. For alerts when the app is closed, add them to your phone calendar (📅) — each gets alarms 7 days and 1 day before.${'Notification' in window && Notification.permission !== 'granted' ? ' <a href="#" id="np">Turn on notifications</a>.' : ''}</div>
  <h3>Needs attention (${act.length})</h3><div class="card list">${act.length ? act.map((r, i) => rowH(r, i, i => `<div class="row" style="gap:4px"><button class="btn sm" data-ra="${i}">Do</button><button class="btn ghost sm" data-rs="${i}">💤</button>${r.level !== 'info' ? `<button class="btn ghost sm" data-rd="${i}" title="Already handled">✓</button>` : ''}</div>`)).join('') : empty('✅', 'Nothing needs attention')}</div>
  <h3>Coming up</h3><div class="card list">${later.length ? later.map(r => rowH(r, 0, () => r.due ? chip(fdate(r.due), 'green') : '')).join('') : empty('📅', 'Add papers and services to see what is coming up')}</div>
  ${hid.length ? `<h3>Snoozed / handled</h3><div class="card list">${hid.map((r, i) => rowH(r, i, i => `<button class="btn ghost sm" data-un="${i}">Restore</button>`)).join('')}</div>` : ''}`;
  wireApplets(el, act);
  $$('[data-un]', el).forEach(b => b.onclick = () => { delete S.rem[hid[b.dataset.un].key]; save(); render(); });
  $('#ics').onclick = () => downloadICS(all.filter(r => r.due));
  if ($('#np')) $('#np').onclick = e => { e.preventDefault(); askNotify(); };
}
async function askNotify() {
  if (!('Notification' in window)) return toast('Notifications are not supported here');
  const p = await Notification.requestPermission();
  if (p === 'granted') { S.settings.lastNotify = ''; save(); deviceNotify(); toast('Notifications on — you will get a summary when you open the app'); } else toast('Notifications were not allowed');
  render();
}
function moreReports(el) {
  const per = nav.period || 'year';
  const from = { month: today().slice(0, 8) + '01', quarter: addMonths(today(), -3), year: today().slice(0, 4) + '-01-01', all: '' }[per];
  const inP = r => (!from || (r.date || r.issueDate || '') >= from);
  const vs = curV() ? [V(curV())] : S.vehicles;
  const rows = vs.map(v => { const sp = spend(r => r.vehicleId === v.id && inP(r)), d = kmDriven(v.id, from); return { v, sp, d, eco: fuelEconomy(v.id, S.fuel.filter(inP)) }; });
  const tot = rows.reduce((a, r) => { for (const k of ['fuel', 'maint', 'docs', 'expenses', 'trips', 'total']) a[k] = (a[k] || 0) + r.sp[k]; return a; }, {});
  const cats = [['Fuel', tot.fuel, '#16877c'], ['Maintenance & repairs', tot.maint, 'var(--navy2)'], ['Insurance & licences', tot.docs, '#64748b'], ['Trip costs', tot.trips, '#4f46e5'], ['Other expenses', tot.expenses, '#b45309']];
  // monthly chart, last 12 months
  const months = []; for (let i = 11; i >= 0; i--) { const d = parseD(today().slice(0, 8) + '01'); d.setMonth(d.getMonth() - i); months.push(iso(d).slice(0, 7)); }
  const mv = months.map(m => spend(r => (!curV() || r.vehicleId === curV()) && (r.date || r.issueDate || '').startsWith(m)).total), mx = Math.max(1, ...mv);
  const W = 340, H = 150, bw = W / 12;
  const chart = `<svg class="chart" viewBox="0 0 ${W} ${H + 22}" role="img" aria-label="Monthly spending">${mv.map((x, i) => { const h = x / mx * H; return `<rect x="${i * bw + 4}" y="${H - h}" width="${bw - 8}" height="${Math.max(h, 1)}" rx="4" fill="${i === 11 ? 'var(--accent-ui)' : 'var(--navy2)'}"><title>${months[i]}: ${money(x)}</title></rect><text x="${i * bw + bw / 2}" y="${H + 15}" font-size="9" text-anchor="middle" fill="currentColor" opacity=".6">${parseD(months[i] + '-01').toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3)}</text>`; }).join('')}</svg>`;
  el.innerHTML = `<div class="printonly"><h2>MyGarage report — ${esc(S.profile.name || '')}</h2><p>${{ month: 'This month', quarter: 'Last 3 months', year: 'This year', all: 'All time' }[per]} · printed ${fdate(today())}</p></div>
  <div class="row between noprint"><h2>Reports</h2><select id="per" aria-label="Report period" style="padding:7px;border-radius:10px;border:1.5px solid var(--line);background:var(--card)">${[['month', 'This month'], ['quarter', 'Last 3 months'], ['year', 'This year'], ['all', 'All time']].map(([k, l]) => `<option value="${k}" ${k === per ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  <div class="grid4"><div class="kpi"><span>Total spend</span><b>${money(tot.total)}</b></div><div class="kpi"><span>Distance</span><b>${km(rows.reduce((s, r) => s + r.d, 0))}</b></div><div class="kpi"><span>Cost per km</span><b>${rows.reduce((s, r) => s + r.d, 0) ? money(tot.total / rows.reduce((s, r) => s + r.d, 0)) : '—'}</b></div><div class="kpi"><span>Vehicles</span><b>${vs.length}</b></div></div>
  <h3>Where the money went</h3><div class="card">${cats.map(([l, x, c]) => `<div style="margin-bottom:9px"><div class="row between small"><span>${l}</span><b>${money(x)}</b></div><div class="bar"><i style="width:${tot.total ? x / tot.total * 100 : 0}%;background:${c}"></i></div></div>`).join('')}</div>
  <h3>Last 12 months</h3><div class="card">${chart}</div>
  <h3>By vehicle</h3><div class="card" style="overflow-x:auto"><table class="rep"><tr><th>Vehicle</th><th class="n">Spend</th><th class="n">km</th><th class="n">₦/km</th><th class="n">km/L</th></tr>${rows.map(r => `<tr><td>${esc(r.v.name)}<div class="small muted">${esc(r.v.plate || '')}</div></td><td class="n">${money(r.sp.total)}</td><td class="n">${Math.round(r.d).toLocaleString()}</td><td class="n">${r.d ? money(r.sp.total / r.d) : '—'}</td><td class="n">${r.eco ? r.eco.toFixed(1) : '—'}</td></tr>`).join('')}</table></div>
  ${S.drivers.length ? `<h3>By driver</h3><div class="card" style="overflow-x:auto"><table class="rep"><tr><th>Driver</th><th class="n">Trips</th><th class="n">km</th><th class="n">Fuel ₦</th></tr>${S.drivers.map(d => { const t = S.trips.filter(x => x.driverId === d.id && inP(x)); return `<tr><td>${esc(d.name)}</td><td class="n">${t.length}</td><td class="n">${Math.round(t.reduce((s, x) => s + (x.endOdo !== '' && x.startOdo !== '' && x.endOdo != null ? Math.max(0, num(x.endOdo) - num(x.startOdo)) : 0), 0)).toLocaleString()}</td><td class="n">${money(S.fuel.filter(f => f.driverId === d.id && inP(f)).reduce((s, f) => s + num(f.cost), 0))}</td></tr>`; }).join('')}</table></div>` : ''}
  <div class="grid2 noprint"><button class="btn" id="csv">⬇️ Export CSV</button><button class="btn ghost" id="pr">🖨 Print / PDF</button></div>`;
  $('#per').onchange = e => { nav.period = e.target.value; render(); };
  $('#csv').onclick = exportCSV;
  $('#pr').onclick = () => window.print();
}
function exportCSV() {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const lines = [['Type', 'Date', 'Vehicle', 'Plate', 'Description', 'Amount (NGN)', 'Odometer', 'Litres', 'Driver', 'Expiry / next due'].map(q).join(',')];
  const add = (t, r, desc, amt, extra = {}) => { const v = V(r.vehicleId) || {}; lines.push([t, r.date || r.issueDate || '', v.name, v.plate, desc, amt, extra.odo ?? r.odo ?? '', extra.litres ?? '', r.driverId && D(r.driverId) ? D(r.driverId).name : '', extra.due ?? ''].map(q).join(',')); };
  S.fuel.forEach(r => add('Fuel', r, r.station || 'Fuel', r.cost, { litres: r.litres }));
  S.trips.forEach(r => add('Trip', r, (r.from ? r.from + ' to ' : '') + r.to + ' (' + (r.purpose || '') + ')', r.cost, { odo: r.endOdo }));
  S.maint.forEach(r => add('Maintenance', r, r.kind + ': ' + r.title, r.cost, { due: [r.nextDate, r.nextKm ? r.nextKm + ' km' : ''].filter(Boolean).join(' / ') }));
  S.docs.forEach(r => add('Paper', r, r.type + (r.ref ? ' ' + r.ref : ''), r.cost, { due: r.expiry }));
  S.expenses.forEach(r => add('Expense', r, r.category + (r.notes ? ': ' + r.notes : ''), r.amount));
  S.fixdocs.forEach(r => add('Robotik Fix ' + r.kind, r, (r.ref || '') + ' ' + (r.status || ''), r.amount));
  download('mygarage-records-' + today() + '.csv', '﻿' + lines.join('\r\n'), 'text/csv');
}
function moreInfo(el) {
  el.innerHTML = `<h2>Road & trip info</h2>
  <div class="card"><h3 style="margin-top:0">🚨 Emergency</h3><div class="grid2"><a class="btn red" href="tel:112">📞 112 Emergency</a><a class="btn" href="tel:122">📞 122 FRSC</a><a class="btn or" href="tel:${WS.tel}">🛠 Robotik Fix</a><a class="btn wa" target="_blank" rel="noopener" href="${waLink('Hello Robotik Fix, I need roadside help. My location: ')}">Roadside help</a></div><p class="small muted">Numbers as published by government agencies — confirm the local number for your state.</p></div>
  <div class="card"><h3 style="margin-top:0">📋 Papers to carry</h3>${['Vehicle licence', 'Proof of ownership', 'Roadworthiness certificate (commercial / older vehicles)', 'Insurance certificate', "Driver's licence", 'Hackney permit (commercial vehicles)'].map(t => `<label class="chk"><input type="checkbox"> ${esc(t)}</label>`).join('')}<p class="small muted">Store copies under Records → Insurance & licences so you always have them on your phone.</p></div>
  <div class="card"><h3 style="margin-top:0">✅ Before a long trip</h3>${['Tyre pressures (cold) and spare tyre', 'Tyre condition: no bulges, tread above 1.6 mm', 'Engine oil, coolant, brake fluid levels', 'All lights and indicators working', 'Wipers and washer fluid', 'Fire extinguisher and warning triangle', 'Jack and wheel spanner', 'Papers in the car, phone charged', 'Tell someone your route and arrival time'].map(t => `<label class="chk"><input type="checkbox"> ${esc(t)}</label>`).join('')}<button class="btn or block" id="pre">Book a pre-trip check at Robotik Fix</button></div>
  <div class="card"><h3 style="margin-top:0">💡 Driving tips</h3><ul class="small" style="padding-left:18px;margin:0"><li>Steering shaking at highway speed is usually wheel balancing — cheap to fix, hard on suspension if ignored.</li><li>Brake judder is often warped discs: resurfacing costs less than new discs.</li><li>Fill up to full and note the odometer to measure your real fuel economy here.</li><li>Check tyre pressure monthly — under-inflation wastes fuel and wears tyres faster.</li></ul></div>`;
  $('#pre').onclick = () => askFix(curV(), 'Book a service', 'Pre-trip safety check please. Travelling on: ');
}
function coreData() { const c = Object.assign({}, S); delete c.ui; delete c.cloudCache; delete c.cloud; return c; }
function applyData(d) {
  if (!d || !Array.isArray(d.vehicles)) throw Error('This is not a MyGarage v3 backup');
  d = Object.assign({}, d, SEC.cleanData(d));
  if (d.vehicles.length > MAXV) throw Error(`Backup has more than ${MAXV} vehicles`);
  const b = blank(); for (const k of Object.keys(b)) if (k !== 'ui' && k !== 'cloudCache' && d[k] !== undefined) b[k] = d[k];
  b.settings = Object.assign(blank().settings, d.settings || {}); b.ui = S.ui; b.cloudCache = S.cloudCache; b.cloud = S.cloud || {}; S = b;
}
function restoreBackup() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/json,.json,.mgbak';
  i.onchange = async () => {
    try { const d = JSON.parse(await i.files[0].text());
      if (d && d.fmt === 'mgfull1') return restoreFull(d);
      if (d.format === 'mygarage-v3' || Array.isArray(d.vehicles)) { if (S.vehicles.length && !confirm('Replace the records on this phone with this backup?')) return; applyData(d.data || d); }
      else if (Array.isArray(d.Vehicles)) importLegacy(d); else throw Error('Unrecognised backup file');
      save(); nav.page = 'home'; render(); toast('Backup restored');
    } catch (e) { toast(e.message); }
  };
  i.click();
}
function moreSettings(el) {
  const lb = lastBackupDate();
  el.innerHTML = `<h2>Settings & backup</h2>
  <div class="card"><h3 style="margin-top:0">Backup</h3><p class="small">${lb ? 'Last backup: <b>' + fdate(lb) + '</b>' : '<b>Not backed up yet.</b> Your records are only on this phone.'}</p><div class="grid2"><button type="button" class="btn or" id="sbk">Back up now</button><button type="button" class="btn ghost" id="sbki">What is stored where?</button></div></div>
  <div class="card"><form id="sf"><label class="f">Your name<input name="name" value="${esc(S.profile.name)}"></label><label class="f">Phone<input name="phone" type="tel" value="${esc(S.profile.phone)}"></label>
  <div class="grid2"><label class="f">Remind me (days before)<input name="rd" type="number" value="${esc(S.settings.remindDays)}"></label><label class="f">and (km before service)<input name="rk" type="number" value="${esc(S.settings.remindKm)}"></label></div>
  <label class="f">Look<select name="look"><option value="colour" ${S.settings.look !== 'calm' ? 'selected' : ''}>Colourful</option><option value="calm" ${S.settings.look === 'calm' ? 'selected' : ''}>Calm (fewer colours)</option></select></label><label class="chk"><input type="checkbox" name="dark" ${S.settings.theme === 'dark' ? 'checked' : ''}> Dark mode</label><button class="btn or block">Save settings</button></form></div>
  <div class="card"><h3 style="margin-top:0">🤝 Share MyGarage</h3><p class="small muted">Send the app to friends, family or other car owners. Each person's records stay on their own phone.</p><button class="btn wa block" id="shapp">Share the app</button>${S.owner ? `<button class="btn ghost block" id="leave" style="margin-top:8px">Stop being ${esc(S.owner.name || 'the owner')}'s driver</button>` : ''}</div>
  <div class="card"><h3 style="margin-top:0">🔔 Notifications</h3><p class="small muted">Status: ${'Notification' in window ? Notification.permission : 'not supported'}. Install MyGarage on your home screen (browser menu → Add to Home screen) for the best experience.</p><div class="grid2"><button class="btn" id="np">Turn on</button><button class="btn ghost" id="ics">📅 All to calendar</button></div></div>
  ${securityCardHTML()}
  <div class="card"><h3 style="margin-top:0">About</h3><div style="background:#fff;border-radius:12px;text-align:center;padding:8px;margin-bottom:8px"><img src="logo.png" alt="Robotik Fix" width="480" height="398" style="max-width:180px;width:55%;height:auto"></div><p class="small">Robotik MyGarage v${VERSION} — personal fleet manager for 1 to ${MAXV} vehicles. © ${new Date().getFullYear()} Robotik Fix Automobile Services Ltd. Free to use. ${esc(WS.address)} · ${esc(WS.phone)}${WS.email ? ' · ' + esc(WS.email) : ''}</p><p class="small">${[['terms', 'Terms of use'], ['refunds', 'Refund policy'], ['support', 'Support policy'], ['cyber', 'Cyber liability']].map(x => `<a href="https://app.robotikfix.com/legal/${x[0]}.html" target="_blank" rel="noopener">${x[1]}</a>`).join(' · ')} · <a href="privacy.html" target="_blank" rel="noopener">Privacy notice</a></p>
</div>`;
  $('#sf').onsubmit = e => { e.preventDefault(); const f = e.target; S.profile.name = f.name.value.trim(); S.profile.phone = f.phone.value.trim(); S.settings.remindDays = Math.max(1, num(f.rd.value) || 30); S.settings.remindKm = Math.max(100, num(f.rk.value) || 1000); S.settings.theme = f.dark.checked ? 'dark' : 'light'; if (f.look && f.look.value !== S.settings.look) { S.settings.look = f.look.value; S.settings.lookSince = today(); } save(); render(); toast('Settings saved'); };
  $('#np').onclick = askNotify; $('#shapp').onclick = shareApp;
  $('#sbk').onclick = backupNow; $('#sbki').onclick = backupInfo;
  if ($('#leave')) $('#leave').onclick = () => { if (!confirm('Stop sending updates to the owner? Your records stay on this phone.')) return; delete S.owner; delete S.me; save(); render(); toast('Driver link removed'); };
  $('#ics').onclick = () => downloadICS(reminders(true).filter(r => r.due));
  wireSecurityCard(el);
}

/* ---------- install ---------- */
let installEvt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; render(); });
window.addEventListener('appinstalled', () => { installEvt = null; toast('MyGarage installed on your home screen'); render(); });
function installBanner(welcome) {   // v5.3: one banner at a time; not during setup or on the first day
  if (welcome || isStandalone() || S.settings.hideInstall === today() || !S.settings.firstVehicle || S.settings.firstVehicle === today()) return '';
  if (!$('#upd').hidden || !navigator.onLine || (S.settings.hideInstallUntil && S.settings.hideInstallUntil > today())) return '';
  return `<div class="card noprint row" id="instcard" style="padding:10px 12px;gap:10px"><span class="rf3d">${ico('sparkle')}</span><div class="grow small"><b>Install MyGarage</b> <span class="muted">— opens like an app, works offline</span></div><button class="btn or sm" id="instbtn">Install</button><button class="btn ghost sm" id="instx" aria-label="Not now">✕</button></div>`;
}
function wireInstall(root) {
  const b = $('#instbtn', root); if (!b) return;
  b.onclick = async () => {
    if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice; installEvt = null; if (r.outcome !== 'accepted') toast('You can install it any time from here'); render(); return; }
    sheet(`<h2>📲 Install MyGarage</h2>${isIOS() ? `<ol style="padding-left:20px;line-height:1.8"><li>Open this page in <b>Safari</b></li><li>Tap the <b>Share</b> button (square with arrow)</li><li>Scroll and tap <b>Add to Home Screen</b></li><li>Tap <b>Add</b></li></ol>` : `<ol style="padding-left:20px;line-height:1.8"><li>Open this page in <b>Chrome</b> (not inside WhatsApp or Facebook)</li><li>Tap the <b>⋮</b> menu (top right or bottom right)</li><li>Tap <b>Add to Home screen</b> or <b>Install app</b></li><li>Tap <b>Install</b></li></ol><p class="small muted">If the option is missing, reload the page once and try again.</p>`}<button class="btn or block" id="ok">OK</button>`, el => $('#ok', el).onclick = closeSheet);
  };
  $('#instx', root).onclick = () => { S.settings.hideInstall = today(); S.settings.hideInstallUntil = addDays(today(), 7); save(); render(); };
}

/* ---------- FAB & boot ---------- */
$('#fab').onclick = () => {
  if (nav.page === 'records') return openForm((REC_TABS.find(t => t[0] === (nav.sub || 'maint')) || REC_TABS[0])[2]);
  if (nav.page === 'more' && nav.sub === 'drivers') return openForm('driver', null, { vehicleId: curV() });
  if (nav.page === 'vehicles' && !nav.detail) return openForm('vehicle');
  if (nav.page === 'wallet') return openForm('doc', null, curV() ? { vehicleId: curV() } : undefined);
  const vid = nav.page === 'vehicles' ? nav.detail : curV();
  sheet(`<h2>Add…</h2><div class="quick" style="grid-template-columns:repeat(3,1fr)">${[['fuel', '⛽', 'Fuel'], ['trip', '🛣️', 'Trip'], ['maint', '🔧', 'Service / repair'], ['doc', '📄', 'Insurance / licence'], ['expense', '💳', 'Expense'], ['driver', '🧑‍✈️', 'Driver'], ['fixdoc', '🧾', 'Robotik Fix doc'], ['incident', '🚨', 'Accident report'], ['check', '📋', "Driver's check"], ['odo', '🧮', 'Mileage'], ['vehicle', '🚗', 'Vehicle']].map(([k, i, l]) => `<button data-a="${k}"><b>${i}</b>${l}</button>`).join('')}</div>`, el => {
    $$('[data-a]', el).forEach(b => b.onclick = () => { const a = b.dataset.a; closeSheet(); if (a === 'odo') return odoPrompt(vid || S.vehicles[0].id); if (a === 'check') return checkForm({ vehicleId: vid }); if (a === 'incident') return incidentForm(null, { vehicleId: vid }); openForm(a, null, vid && a !== 'vehicle' ? { vehicleId: vid } : undefined); });
  });
};
$('#vsel').onchange = e => { S.ui.vehicle = e.target.value; save(); if (nav.page === 'vehicles' && e.target.value) nav.detail = e.target.value; render(); };
$('#bell').onclick = () => popupReminders(true);
$('#me').onclick = () => go('account');
$('#brand').onclick = () => go('home');
setTimeout(() => { try { fbFlush(); } catch (e) { } }, 3000);
render();
if (!SEC.st.locked) handleLinkHash(); window.addEventListener('hashchange', () => { if (!SEC.st.locked) handleLinkHash(); });
if (!SEC.st.locked && S.vehicles.length && !/^#(join|imp|ack)=/.test(location.hash) && S.settings.firstVehicle !== today()) setTimeout(() => { if (!$('#scrim') && !$('.pview')) { popupReminders(false); deviceNotify(); } }, 900);
/* v5.3 offline / back-online message */
function netBanner() {
  const b = $('#net'); if (!b) return;
  if (navigator.onLine) { if (!b.hidden && b.dataset.st === 'off') { b.dataset.st = 'on'; b.className = 'netb on'; b.innerHTML = `${ico('cloud')}<span>Back online.${CLOUD.token ? ' Syncing now.' : ''}</span>`; setTimeout(() => { if (navigator.onLine) b.hidden = true; }, 3500); if (CLOUD.token) syncCloud(true); try { fbFlush(); } catch (e) { } } return; }
  b.dataset.st = 'off'; b.className = 'netb off'; b.hidden = false;
  b.innerHTML = `${ico('wifioff')}<span><b>You are offline.</b> Everything you add is saved on this phone.${CLOUD.token ? ' Cloud backup and messages to Robotik Fix go out when you are back online.' : ' WhatsApp, cloud and online services need a connection.'}</span>`;
}
window.addEventListener('online', () => { netBanner(); render(); }); window.addEventListener('offline', () => { netBanner(); render(); }); netBanner();
if (CLOUD.token && !SEC.st.locked) syncCloud(true);
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').then(reg => {
  const show = () => { if (reg.waiting && navigator.serviceWorker.controller) { $('#upd').hidden = false; $('#updgo').onclick = () => reg.waiting && reg.waiting.postMessage('SKIP_WAITING'); } };
  show(); reg.addEventListener('updatefound', () => { const w = reg.installing; w && w.addEventListener('statechange', () => w.state === 'installed' && show()); });
  setInterval(() => reg.update().catch(() => { }), 3600e3);
}).catch(() => { });
let reloading = false; const hadController = 'serviceWorker' in navigator && !!navigator.serviceWorker.controller; if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloading && hadController) { reloading = true; location.reload(); } });
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
  if (SEC.active().lock && !SEC.st.locked && hiddenAt && Date.now() - hiddenAt > autoLockMs()) return lockApp();
  if (!SEC.st.locked && S.vehicles.length) { render(); deviceNotify(); }
});
