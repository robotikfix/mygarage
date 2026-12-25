'use strict';
/* Robotik MyGarage v3.1 — colourful 3D service tiles and the extra services:
   Robotik Fix shop (roadside, parts, tyres, orders, service hub), document wallets
   (vehicle wallet, driver documents, glovebox, compliance), smart tools (SmartScan,
   vehicle intelligence, vehicle passport, women's auto care) and directories (garage finder).
   Loaded before app.js; uses app.js helpers only inside functions (called after boot). */

const P3 = { orange: ['#ffc56b', '#ff6a2b'], blue: ['#7cb4ff', '#2f5bea'], green: ['#58e6a9', '#0a9a64'], purple: ['#c4a2ff', '#7c3aed'], pink: ['#ff9fcf', '#e0337d'], amber: ['#ffe07a', '#f08c00'],
  cyan: ['#7eeefc', '#0891b2'], red: ['#ff8f8f', '#e11d48'], teal: ['#5eead4', '#0f766e'], indigo: ['#a5b4ff', '#4f46e5'], violet: ['#e0a8ff', '#9333ea'], slate: ['#b8c4d6', '#475569'],
  navy: ['#7d9de0', '#1F3864'], lime: ['#c7f36b', '#4d9a06'], yellow: ['#ffe97a', '#d99a00'] };
const G3 = {
  x: '<path d="M6 6l12 12M18 6L6 18"/>', cloud: '<path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1 0 8z"/>', wifioff: '<path d="M2 8.8a15 15 0 0 1 4.2-2.6M9.9 5.1A15 15 0 0 1 22 8.8M5 12.5a10 10 0 0 1 3.5-2M15.5 10.6a10 10 0 0 1 3.5 1.9M8.5 16a5 5 0 0 1 7 0M12 20h.01M3 3l18 18"/>', download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>', star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  car: '<path d="M5 17h14v-5l-2-5H7l-2 5z"/><path d="M3 12h18"/><circle cx="7.5" cy="17" r="1.8"/><circle cx="16.5" cy="17" r="1.8"/>',
  driver: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M3.5 10h6M14.5 10h6M12 14.5V21"/>',
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M3 21h13M15 10h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3"/><path d="M7 7h5v4H7z"/>',
  route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h8"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  bell: '<path d="M18 16V11a6 6 0 0 0-12 0v5l-2 2h16z"/><path d="M10 21a2 2 0 0 0 4 0"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.01"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h11L21 7H6"/>',
  tyre: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>',
  box: '<path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M3 7l9 5 9-5M12 12v10"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  idcard: '<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8" cy="11" r="2"/><path d="M5 16a3 3 0 0 1 6 0M14 10h5M14 14h4"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 15v2"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 10h18"/>',
  clip: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9zM8.5 11l1.5 1.5L13 9.5M8.5 16.5l1.5 1.5 3-3"/>',
  crash: '<path d="M12 3l10 18H2z"/><path d="M12 9v5"/><circle cx="12" cy="17.2" r=".6" fill="#fff"/><path d="M4 3l2 3M20 3l-2 3"/>',
  renew: '<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/>',
  check: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9zM9 13l2 2 4-4"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21a2 2 0 0 1 2-2h13v2M9 7h6M9 11h4"/>',
  heart: '<path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.6l-1-1a5.5 5.5 0 0 0-7.8 7.8L12 22l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/>',
  pin: '<path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M4.2 6l2.1 2.1M17.7 15.9l2.1 2.1M2.5 12h3M18.5 12h3M4.2 18l2.1-2.1M17.7 8.1L19.8 6"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  tick: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  book2: '<path d="M3 6h18M3 12h18M3 18h12"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  fuelpump: '<path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M3 21h13"/><path d="M7 7h5v4H7z"/>',
  hospital: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M12 7v10M7 12h10"/>',
  police: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M12 8l1.2 2.5 2.8.3-2 2 .5 2.7L12 14.2 9.5 15.5l.5-2.7-2-2 2.8-.3z"/>',
  parking: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 17V7h4a3 3 0 0 1 0 6H9"/>',
  wash: '<path d="M12 3s5 5.5 5 9a5 5 0 0 1-10 0c0-3.5 5-9 5-9z"/>',
  atm: '<rect x="2" y="6" width="20" height="13" rx="2"/><circle cx="12" cy="12.5" r="3"/>',
  towing: '<path d="M2 17h11V9H6l-4 4z"/><path d="M13 13h4l4-6M21 7v4"/><circle cx="6" cy="18" r="1.8"/><circle cx="16" cy="18" r="1.8"/>'
};
function badge3d(glyph, pal, cls) {   // v5: flat line icon on a soft tile (class name kept for compatibility)
  const g = G3[glyph] || G3.sparkle, red = ['alert', 'crash', 'towing'].includes(glyph), [a, b] = P3[pal] || P3.navy;   // colours are used by the v5.1 Colour look only
  return `<span class="rf3d ${red ? 't-red ' : ''}${cls || ''}" style="--a:${a};--b:${b}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${g}</svg></span>`;
}
const TILE_GROUPS = [
  ['My vehicles', [
    ['vehicles', 'car', 'Vehicles', 'blue'], ['drivers', 'driver', 'Drivers', 'violet'], ['checks', 'clip', 'Driver Checks', 'green'], ['incidents', 'crash', 'Accidents & Incidents', 'red'], ['fuel', 'fuel', 'Fuel', 'amber'],
    ['trips', 'route', 'Trips', 'cyan'], ['maint', 'wrench', 'Maintenance', 'indigo'], ['docs', 'shield', 'Insurance & Licences', 'green'],
    ['expenses', 'card', 'Expenses', 'lime'], ['reminders', 'bell', 'Reminders', 'pink'], ['reports', 'chart', 'Reports', 'purple']]],
  ['Robotik Fix', [
    ['fix', 'send', 'Ask Robotik Fix', 'orange'], ['roadside', 'alert', 'Roadside Assist', 'red'], ['parts', 'cart', 'Parts Connect', 'blue'],
    ['renew', 'renew', 'Renewals & Verify', 'orange'], ['tyres', 'tyre', 'Tyre Connect', 'slate'], ['orders', 'box', 'Supplier Orders', 'amber'], ['hub', 'globe', 'Service Hub', 'teal']]],
  ['Document wallets', [
    ['wallet', 'idcard', 'Vehicle Wallet', 'cyan'], ['ddocs', 'lock', 'Driver Documents', 'indigo'], ['glovebox', 'folder', 'Glovebox', 'yellow'],
    ['compliance', 'check', 'Compliance Centre', 'green']]],
  ['Smart tools', [
    ['scan', 'camera', 'SmartScan', 'purple'], ['intel', 'pulse', 'Vehicle Intelligence', 'teal'], ['passport', 'book', 'Vehicle Passport', 'navy'],
    ['women', 'heart', "Women's Auto Care", 'pink']]],
  ['Directories & info', [
    ['finder', 'pin', 'Garage Finder', 'red'], ['info', 'compass', 'Road & Trip Info', 'blue'], ['settings', 'gear', 'Settings & Backup', 'slate']]]
];
const TILE = Object.fromEntries(TILE_GROUPS.flatMap(g => g[1]).map(t => [t[0], t]));
/* v5: six everyday groups for the Services tab (every tile still exists; TILE_GROUPS keeps the full index) */
const SVC_GROUPS = [
  ['maintenance', 'Maintenance', 'wrench', 'Service, repairs, tyres, checks, warning lights', ['maint', 'checks', 'warnlights', 'tyres', 'intel', 'passport', 'women']],
  ['papers', 'Papers & insurance', 'shield', 'Document wallet, renewals, insurance, compliance', ['docs', 'renew', 'wallet', 'compliance', 'glovebox', 'scan']],
  ['costs', 'Fuel & costs', 'fuel', 'Fuel log, trips, expenses, reports', ['fuel', 'trips', 'expenses', 'reports']],
  ['drivers', 'Vehicles & drivers', 'driver', 'Vehicles, drivers, driver documents, reminders', ['vehicles', 'drivers', 'ddocs', 'reminders']],
  ['emergency', 'Emergency', 'alert', 'Roadside help, accidents, road info, garages', ['roadside', 'incidents', 'info', 'finder']],
  ['fix', 'Robotik Fix & parts', 'cart', 'Ask Robotik Fix, parts, orders, bookings', ['fix', 'parts', 'orders', 'hub']]
];
const SVC_PAL = { maintenance: ['indigo', '#e0e7ff'], papers: ['green', '#d1fae5'], costs: ['amber', '#fff1c7'], drivers: ['violet', '#f3e8ff'], emergency: ['red', '#ffe4e6'], fix: ['orange', '#ffedd5'] };
const svcGroupItems = g => { const placed = new Set(SVC_GROUPS.flatMap(x => x[4]).concat(['settings'])); const extra = g[0] === 'maintenance' ? Object.keys(TILE).filter(k => !placed.has(k)) : []; return g[4].concat(extra).filter(k => TILE[k]); };
const svcGroupBadge = g => Math.max(0, ...svcGroupItems(g).map(tileBadge));   // largest, so shared counts (papers in two places) are not added twice
const HOME_TILES = ['incidents', 'checks', 'fuel', 'trips', 'maint', 'fix', 'docs', 'roadside', 'tyres', 'wallet', 'scan', 'intel', 'drivers'];
const shade = (hex, f = .62) => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('');
const tileCount = () => Object.keys(TILE).length;

function tileBadge(k) {
  try {
    if (k === 'reminders') return reminders().filter(r => r.level !== 'info').length;
    if (k === 'docs' || k === 'wallet') return S.docs.filter(d => d.expiry && daysTo(d.expiry) < 0).length;
    if (k === 'compliance') return S.vehicles.reduce((n, v) => n + complianceRows(v).filter(r => r.state === 'bad').length, 0);
    if (k === 'checks') return S.vehicles.reduce((n, v) => n + checkProblems(lastCheck(v.id)).length, 0);
    if (k === 'incidents') return incOpen().length;
    if (k === 'renew') return (S.renewals || []).filter(r => r.status !== 'Cancelled' && !r.ownerDone && r.serverStatus !== 'Delivered').length;
    if (k === 'orders') return S.orders.filter(o => !['Received', 'Fitted', 'Cancelled'].includes(o.status)).length;
    if (k === 'fix') return S.fixdocs.filter(f => f.status === 'Awaiting decision' || f.status === 'Unpaid').length;
    if (k === 'ddocs') return S.ddocs.filter(d => d.expiry && daysTo(d.expiry) < 0).length + S.drivers.filter(d => d.licenceExpiry && daysTo(d.licenceExpiry) < 0).length;
  } catch (e) { }
  return 0;
}
let tileIdx = 0;
function tileHTML(k) {
  const [key, gl, label, pal] = TILE[k]; const n = tileBadge(key);
  tileIdx++; return `<button class="tile" data-tile="${key}">${badge3d(gl, pal, 'big')}<span>${esc(label)}</span>${n ? `<i class="badge">${n}</i>` : ''}</button>`;
}
const homeTiles = () => (tileIdx = 0, '') + `<div class="tiles">${HOME_TILES.map(tileHTML).join('')}</div>`;
const allTiles = () => (tileIdx = 0, '') + SVC_GROUPS.map(g => `<div class="tgroup">${esc(g[1])}</div><div class="tiles">${svcGroupItems(g).map(tileHTML).join('')}</div>`).join('');
const groupTiles = id => { const g = SVC_GROUPS.find(x => x[0] === id); return g ? `<div class="tiles">${svcGroupItems(g).map(tileHTML).join('')}</div>` : ''; };
function wireTiles(root) { $$('.tile', root).forEach(t => t.onclick = () => openTile(t.dataset.tile)); }
function openTile(k) {
  if (k === 'vehicles') return go('vehicles');
  if (['drivers', 'reminders', 'reports', 'info', 'settings'].includes(k)) return go('more', k);
  if (['fuel', 'trips', 'maint', 'docs', 'expenses'].includes(k)) return go('records', k);
  if (k === 'fix') return go('fix');
  go('svc', k);
}

/* ---------- shared helpers ---------- */
const SVC_INTRO = {
  roadside: 'Stranded? Get help from Robotik Fix fast — share where you are.',
  parts: 'Ask Robotik Fix to source genuine, aftermarket or tokunbo parts.',
  tyres: 'Order tyres and wheel services; check your tyres’ age.',
  orders: 'Track every part, tyre and supplier order in one place.',
  hub: 'Book Robotik Fix services and find renewal portals.',
  wallet: 'Your vehicle papers, ready to show at a checkpoint.',
  ddocs: 'Licences, IDs and guarantor forms for every driver.',
  glovebox: 'Receipts, manuals, warranties and photos — all in one place.',
  compliance: 'See at a glance if each vehicle is road-legal.',
  scan: 'Snap a receipt or document and file it in seconds.',
  intel: 'Fuel economy, running costs and vehicle health.',
  passport: 'A clean service history to share or print.',
  women: 'Practical car care and safety for every driver.',
  finder: 'Robotik Fix, nearby help and your trusted garages.',
  incidents: 'Report an accident, theft or police stop in minutes — with photos, GPS and a claim pack.',
  renew: 'Vehicle licence, roadworthiness and insurance — renewed for you, verified in one tap.',
  checks: 'Jack, spanner, extinguisher, spare tyre and more — checked before every trip.'
};
function renderSvc(view) {
  const k = nav.sub, t = TILE[k];
  if (!t || !SVC[k]) return go('more');
  view.innerHTML = `<button class="btn ghost sm noprint" id="sback">← Services</button>
  <div class="svchead" style="--a:${P3[t[3]][0]};--b:${P3[t[3]][1]}">${badge3d(t[1], t[3], 'big')}<div><h2>${esc(t[2])}</h2><p>${esc(SVC_INTRO[k] || '')}</p></div></div><div id="sb"></div>`;
  $('#sback').onclick = () => go('more');
  SVC[k]($('#sb'));
}
function vehiclePicker(sel, id) { return `<label class="f">Vehicle<select id="${id || 'vp'}">${vOpts(sel || curV() || S.vehicles[0].id)}</select></label>`; }
function sendToFix(kind, vid, lines, opts = {}) {
  const v = V(vid), body = lines.filter(Boolean).join('\n');
  const msg = `Hello Robotik Fix (via MyGarage)\n${kind}\n${body}\nVehicle: ${vehicleLine(v, opts.plate !== false)}${S.profile.name ? '\nName: ' + S.profile.name : ''}${S.profile.phone ? '\nPhone: ' + S.profile.phone : ''}`;
  S.requests.unshift({ id: uid(), vehicleId: v ? v.id : '', kind, text: body, date: today(), via: 'WhatsApp' }); save();
  window.open(waLink(msg), '_blank', 'noopener');
}
async function sendToInbox(kind, vid, lines) {
  const v = V(vid), body = lines.filter(Boolean).join('\n');
  await api('/rest/v1/mg_requests', 'POST', { vehicle: vehicleLine(v, true).slice(0, 200), kind, subject: (lines[0] || kind).slice(0, 80), details: body.slice(0, 8000) });
  S.requests.unshift({ id: uid(), vehicleId: v ? v.id : '', kind, text: body, date: today(), via: 'Workshop inbox' }); save();
  toast('Sent to Robotik Fix'); syncCloud(true);
}
const sendButtons = () => `<div class="grid2" style="margin-top:6px"><button type="button" class="btn wa" data-send="wa">WhatsApp Robotik Fix</button>${CLOUD.token ? '<button type="button" class="btn" data-send="inbox">📨 Send to workshop</button>' : `<a class="btn ghost" href="tel:${WS.tel}">📞 Call instead</a>`}</div>`;
function wireSend(el, kind, getVid, getLines, after) {
  $$('[data-send]', el).forEach(b => b.onclick = async () => {
    const lines = getLines(); if (!lines) return;
    try { if (b.dataset.send === 'wa') sendToFix(kind, getVid(), lines); else await sendToInbox(kind, getVid(), lines); after && after(b.dataset.send); }
    catch (e) { toast(e.message); }
  });
}
async function fileURL(att) { try { const b = await FILES.get(att.id); return b ? URL.createObjectURL(b) : ''; } catch (e) { return ''; } }
async function fillThumbs(root) {
  for (const el of $$('[data-thumb]', root)) {
    const id = el.dataset.thumb, type = el.dataset.type || '';
    if (!id || !type.startsWith('image/')) continue;
    const b = await FILES.get(id).catch(() => null); if (b) el.innerHTML = `<img alt="" src="${URL.createObjectURL(b)}">`;
  }
}
const thumbHTML = (att, ic) => `<div class="thumb" data-thumb="${att ? att.id : ''}" data-type="${att ? esc(att.type || '') : ''}">${att && /pdf/.test(att.type || '') ? '📄' : ic}</div>`;
async function shareFile(att, title) {
  try {
    const b = await FILES.get(att.id); if (!b) return toast('File not found on this phone');
    const f = new File([b], att.name || 'document', { type: att.type || b.type });
    if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: title || att.name });
    else { openAttachment(att.id); toast('Sharing files is not supported here — file opened instead'); }
  } catch (e) { if (e.name !== 'AbortError') toast('Could not share the file'); }
}
async function viewer(items, title) {
  const urls = [];
  for (const it of items) urls.push(it.att && (it.att.type || '').startsWith('image/') ? await fileURL(it.att) : '');
  sheet(`<h2>${esc(title)}</h2><div class="gallery">${items.map((it, i) => `<div><div class="row between" style="margin-bottom:6px"><b>${esc(it.label)}</b>${it.chip || ''}</div>${urls[i] ? `<img alt="${esc(it.label)}" src="${urls[i]}">` : `<div class="card" style="text-align:center">${it.att ? `<p>📄 ${esc(it.att.name)}</p><button class="btn" data-open="${it.att.id}">Open file</button>` : '<p class="muted">No copy attached yet</p>'}</div>`}<div class="small muted" style="margin-top:6px">${esc(it.sub || '')}</div></div>`).join('')}</div>
  ${items.length > 1 ? `<p class="small muted" style="text-align:center">Swipe for the next paper (${items.length})</p>` : ''}<button class="btn ghost block" id="vclose">Close</button>`, el => {
    $$('[data-open]', el).forEach(b => b.onclick = () => openAttachment(b.dataset.open));
    $('#vclose', el).onclick = closeSheet;
  });
}
const docChip = exp => { if (!exp) return chip('No expiry', 'grey'); const d = daysTo(exp); return d < 0 ? chip('Expired', 'red') : d <= 30 ? chip(d + ' days left', 'amber') : chip('Valid to ' + fdate(exp), 'green'); };

/* ---------- service pages ---------- */
const SVC = {};

SVC.roadside = el => {
  el.innerHTML = `<div class="card"><div class="grid2"><a class="btn red" href="tel:112">📞 112 Emergency</a><a class="btn" href="tel:122">📞 122 FRSC</a></div>
  <a class="btn or block" style="margin-top:8px" href="tel:${WS.tel}">🛠 Call Robotik Fix · ${esc(WS.phone)}</a>
  <p class="small muted">If anyone is hurt or you are in danger, call 112 first. Turn on hazard lights and stand away from traffic.</p></div>
  <div class="card"><h3 style="margin-top:0">Request roadside help</h3>${vehiclePicker()}
  <label class="f">What happened?<select id="rk">${['Breakdown', 'Flat tyre', 'Battery / won’t start', 'Overheating', 'Accident', 'Locked out', 'Out of fuel', 'Need towing'].map(o => `<option>${o}</option>`).join('')}</select></label>
  <label class="f">Where are you? (landmark, road, bus stop)<textarea id="rl" placeholder="e.g. Lekki-Epe Expressway, after Chevron roundabout, by the filling station"></textarea></label>
  <button class="btn ghost block" id="gps" type="button">📍 Add my GPS location</button>
  <label class="f" style="margin-top:10px">Anything else?<input id="rd" placeholder="e.g. car is on the hard shoulder, two passengers"></label>
  <p class="small muted">Used only to send you help. Your location is added only if you tap the button, and you see the message before you send it. <a href="privacy.html" target="_blank" rel="noopener">Privacy notice</a></p>
  ${sendButtons()}</div>`;
  $('#gps', el).onclick = () => {
    if (!navigator.geolocation) return toast('Location is not available on this phone');
    $('#gps', el).textContent = 'Finding you…';
    navigator.geolocation.getCurrentPosition(p => { const u = `https://maps.google.com/?q=${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}`; $('#rl', el).value = ($('#rl', el).value.trim() + '\n' + u).trim(); $('#gps', el).textContent = '📍 Location added'; },
      () => { $('#gps', el).textContent = '📍 Add my GPS location'; toast('Could not get your location — type a landmark instead'); }, { enableHighAccuracy: true, timeout: 15000 });
  };
  wireSend(el, 'ROADSIDE HELP NEEDED', () => $('#vp', el).value, () => {
    const loc = $('#rl', el).value.trim(); if (!loc) { toast('Tell us where you are'); return null; }
    return [`Problem: ${$('#rk', el).value}`, `Location: ${loc}`, $('#rd', el).value.trim() && 'Details: ' + $('#rd', el).value.trim()];
  });
};

function orderForm(el, kind) {
  const isT = kind === 'Tyre';
  el.innerHTML = `<div class="card">${vehiclePicker()}
  ${isT ? `<label class="f">Tyre size<input id="osz" placeholder="e.g. 215/60R16"></label>
    <div class="grid2"><label class="f">Quantity<select id="oq">${[1, 2, 3, 4, 5, 6].map(n => `<option ${n === 4 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="f">Preference<select id="obr"><option>Best value</option><option>Mid-range brand</option><option>Premium brand</option><option>Same as current</option></select></label></div>
    <div class="small muted" style="margin-bottom:6px">Add services</div>${['Fitting', 'Wheel balancing', '3D wheel alignment', 'New valves', 'Rim straightening', 'Puncture repair'].map((o, i) => `<label class="chk"><input type="checkbox" class="oadd" value="${o}" ${i < 2 ? 'checked' : ''}> ${o}</label>`).join('')}`
      : `<label class="f req">Part needed<input id="ot" placeholder="e.g. Front brake pads"></label>
    <div class="grid2"><label class="f">Part number (if known)<input id="opn"></label><label class="f">Quantity<input id="oq" type="number" min="1" value="1"></label></div>
    <label class="f">Condition<select id="oc"><option>New – genuine (OEM)</option><option>New – aftermarket</option><option>Tokunbo / used</option><option>Advise me</option></select></label>
    <label class="chk"><input type="checkbox" id="ovin"> Include VIN / chassis number (helps match the exact part)</label>
    <label class="chk"><input type="checkbox" id="ofit" checked> I also want Robotik Fix to fit it</label>`}
  <label class="f">Notes<input id="on" placeholder="${isT ? 'e.g. need it by Friday' : 'e.g. car pulls when braking'}"></label>
  ${sendButtons()}<p class="small muted">Robotik Fix will reply with price and availability. Nothing is charged until you agree.</p></div>
  <h3>${isT ? 'Tyre orders' : 'Part orders'}</h3><div class="card list" id="olist"></div>`;
  const vp = $('#vp', el);
  const setSize = () => { if (isT) { const v = V(vp.value); $('#osz', el).value = (v && v.tyreSize) || ''; } };
  vp.onchange = setSize; setSize();
  const draw = () => { const rows = S.orders.filter(o => o.kind === kind && (!curV() || o.vehicleId === curV())).sort((a, b) => b.date.localeCompare(a.date)); $('#olist', el).innerHTML = rows.length ? orderRows(rows) : empty(isT ? '🛞' : '🛒', 'No orders yet'); wireOrderRows(el); };
  draw();
  wireSend(el, isT ? 'Tyre order' : 'Parts request', () => vp.value, () => {
    const v = V(vp.value);
    if (isT) {
      const sz = $('#osz', el).value.trim(); if (!sz) { toast('Enter the tyre size (on the tyre wall)'); return null; }
      const adds = $$('.oadd', el).filter(c => c.checked).map(c => c.value);
      el._o = { title: `${$('#oq', el).value} × tyre ${sz}`, partNo: sz, qty: num($('#oq', el).value), notes: [$('#obr', el).value, adds.join(', '), $('#on', el).value.trim()].filter(Boolean).join(' · ') };
      if (v && !v.tyreSize) { v.tyreSize = sz; save(); }
      return [`Tyres: ${$('#oq', el).value} × ${sz}`, `Preference: ${$('#obr', el).value}`, adds.length && 'Services: ' + adds.join(', '), $('#on', el).value.trim() && 'Notes: ' + $('#on', el).value.trim()];
    }
    const t = $('#ot', el).value.trim(); if (!t) { toast('Enter the part you need'); return null; }
    el._o = { title: t, partNo: $('#opn', el).value.trim(), qty: num($('#oq', el).value) || 1, notes: [$('#oc', el).value, $('#ofit', el).checked ? 'fit at Robotik Fix' : '', $('#on', el).value.trim()].filter(Boolean).join(' · ') };
    return [`Part: ${t}`, $('#opn', el).value.trim() && 'Part no: ' + $('#opn', el).value.trim(), `Qty: ${el._o.qty}`, `Condition: ${$('#oc', el).value}`, $('#ofit', el).checked && 'Please fit it as well', $('#ovin', el).checked && v && v.vin && 'VIN: ' + v.vin, $('#on', el).value.trim() && 'Notes: ' + $('#on', el).value.trim()];
  }, via => { S.orders.push(Object.assign({ id: uid(), vehicleId: vp.value, kind, status: 'Requested', supplier: 'Robotik Fix', date: today(), amount: '', via }, el._o)); save(); draw(); });
}
function orderRows(rows) {
  const col = s => ({ Requested: 'blue', Quoted: 'amber', Ordered: 'amber', Received: 'green', Fitted: 'green', Cancelled: 'grey' }[s] || 'grey');
  return rows.map(o => `<div class="item tap" data-oid="${o.id}"><div class="ic">${o.kind === 'Tyre' ? '🛞' : o.kind === 'Part' ? '🛒' : '📦'}</div><div class="grow"><div class="t">${esc(o.title)}</div><div class="small muted">${fdate(o.date)} · ${esc(vname(o.vehicleId))} · ${esc(o.supplier || '')} ${chip(o.status, col(o.status))}</div>${o.notes ? `<div class="small muted">${esc(o.notes)}</div>` : ''}</div><div class="amt">${o.amount ? money(o.amount) : ''}</div></div>`).join('');
}
function wireOrderRows(root) {
  $$('[data-oid]', root).forEach(r => r.onclick = () => {
    const o = S.orders.find(x => x.id === r.dataset.oid); const i = ORDER_STATUS.indexOf(o.status), next = ORDER_STATUS[i + 1];
    sheet(`<h2>📦 ${esc(o.title)}</h2><p class="muted">${esc(vname(o.vehicleId))} · ${esc(o.supplier || '')} · ${chip(o.status, 'blue')}</p>${o.notes ? `<p>${esc(o.notes)}</p>` : ''}
    <div class="grid2">${next && next !== 'Cancelled' ? `<button class="btn" id="onext">Mark ${next.toLowerCase()}</button>` : ''}<button class="btn ghost" id="oedit">✏️ Edit / add price</button>
    ${['Received', 'Fitted'].includes(o.status) && !o.logged ? '<button class="btn or" id="olog">Add to service history</button>' : ''}<button class="btn wa" id="oask">Ask about it</button></div>`, el => {
      if ($('#onext', el)) $('#onext', el).onclick = () => { o.status = next; if (next === 'Quoted' && !o.amount) { closeSheet(); return openForm('order', o); } save(); closeSheet(); render(); toast('Order ' + next.toLowerCase()); };
      $('#oedit', el).onclick = () => openForm('order', o);
      if ($('#olog', el)) $('#olog', el).onclick = () => { o.logged = true; save(); closeSheet(); openForm('maint', null, { vehicleId: o.vehicleId, kind: o.kind === 'Tyre' ? 'Tyres' : 'Repair', title: o.title, cost: o.amount, workshop: o.supplier, odo: (V(o.vehicleId) || {}).odo }); };
      $('#oask', el).onclick = () => window.open(waLink(`Hello Robotik Fix, about my order: ${o.title} (${o.status}) for ${vehicleLine(V(o.vehicleId), true)}. `), '_blank', 'noopener');
    });
  });
}
SVC.parts = el => orderForm(el, 'Part');
SVC.tyres = el => {
  orderForm(el, 'Tyre');
  el.insertAdjacentHTML('beforeend', `<h3>Tyre age check</h3><div class="card"><p class="small muted">Find the 4-digit code at the end of “DOT …” on the tyre wall, e.g. <b>2321</b> = week 23 of 2021.</p>
  <div class="row"><input id="dot" inputmode="numeric" maxlength="4" placeholder="WWYY" style="flex:1;padding:10px;border-radius:11px;border:1.5px solid var(--line);background:var(--bg);font-size:16px"><button class="btn" id="dotb">Check</button></div><div id="doto"></div>
  <p class="small muted" style="margin-top:10px">Check pressures monthly when cold — the correct value is on the sticker inside the driver’s door frame.</p></div>`);
  $('#dotb', el).onclick = () => {
    const m = /^(\d{2})(\d{2})$/.exec($('#dot', el).value.trim()); if (!m || +m[1] < 1 || +m[1] > 53) return toast('Enter 4 digits, e.g. 2321');
    const made = new Date(2000 + +m[2], 0, 1 + (+m[1] - 1) * 7), yrs = (Date.now() - made) / 31557600000;
    $('#doto', el).innerHTML = `<div class="answer">${yrs < 0 ? 'That date is in the future — check the code.' : `Made ${made.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} · about ${yrs.toFixed(1)} years old.\n${yrs >= 6 ? '⚠️ Replace soon — rubber hardens and can fail even with good tread.' : yrs >= 5 ? '⚠️ Getting old — have it inspected and plan a replacement.' : '✅ Age is fine. Keep checking tread and pressure.'}`}</div>`;
  };
};
SVC.orders = el => {
  const rows = S.orders.filter(o => !curV() || o.vehicleId === curV()).sort((a, b) => b.date.localeCompare(a.date));
  const open = rows.filter(o => !['Received', 'Fitted', 'Cancelled'].includes(o.status)), spent = rows.filter(o => ['Received', 'Fitted'].includes(o.status)).reduce((s, o) => s + num(o.amount), 0);
  el.innerHTML = `<div class="grid3"><div class="kpi"><span>Open</span><b>${open.length}</b></div><div class="kpi"><span>All orders</span><b>${rows.length}</b></div><div class="kpi"><span>Received value</span><b>${money(spent)}</b></div></div>
  <div class="row" style="margin:12px 0"><button class="btn or grow" id="oadd">＋ Add order (any supplier)</button></div>
  <div class="card list">${rows.length ? orderRows(rows) : empty('📦', 'No orders yet. Request parts or tyres from Parts Connect and Tyre Connect.')}</div>`;
  $('#oadd', el).onclick = () => openForm('order', null, { supplier: '', status: 'Ordered' });
  wireOrderRows(el);
};

const HUB = [
  ['🔍', 'Pre-purchase inspection', 'Buying a car? We check it before you pay.'], ['📜', 'Vehicle history check', 'Service records, accident signs and mileage check.'],
  ['🛡️', 'Insurance renewal help', 'We help you renew or get quotes.'], ['🪪', 'Vehicle licence renewal help', 'Licence and papers renewed on time.'],
  ['✅', 'Roadworthiness help', 'Pre-inspection check and renewal support.'], ['💿', 'Brake disc resurfacing (pickup & drop)', 'Skimming instead of new discs.'],
  ['🎯', '3D wheel alignment & balancing', 'Stop vibration and uneven tyre wear.'], ['❄️', 'AC diagnosis & repair', 'Gauge test, leak check and re-gas.'],
  ['🎨', 'Panel beating & spray painting', 'Body repairs and refinishing.'], ['🚚', 'Fleet tyre management', 'For owners with several vehicles.'],
  ['💰', 'Repair financing referral', 'Spread the cost of big repairs (referral only).'], ['🏷️', 'Help selling my vehicle', 'Inspection report and buyer referrals.']
];
const PORTALS = [['AutoReg', 'https://autoreg.ng/', 'Vehicle licence renewal'], ['Lagos MVAA', 'https://numberplates.mvaa.lagosstate.gov.ng/', 'Plates & vehicle papers (Lagos)'],
  ['Leadway Assurance', 'https://www.leadway.com', 'Motor insurance'], ['AXA Mansard', 'https://www.axamansard.com', 'Motor insurance'],
  ['AIICO Insurance', 'https://www.aiicoplc.com', 'Motor insurance'], ['Cornerstone Insurance', 'https://www.cornerstone.com.ng', 'Motor insurance']];
SVC.hub = el => {
  el.innerHTML = `<h3 style="margin-top:4px">Robotik Fix services</h3>${HUB.map((h, i) => `<div class="card row tap" data-hub="${i}"><div class="vimg" style="width:44px;height:44px;font-size:22px">${h[0]}</div><div class="grow"><b>${esc(h[1])}</b><div class="small muted">${esc(h[2])}</div></div><span class="btn or sm">Request</span></div>`).join('')}
  <h3>Renewal & insurance portals</h3><div class="card list">${PORTALS.map(p => `<a class="item" style="color:inherit;text-decoration:none" href="${p[1]}" target="_blank" rel="noopener"><div class="ic">🌐</div><div class="grow"><div class="t">${esc(p[0])}</div><div class="small muted">${esc(p[2])}</div></div><div class="muted">↗</div></a>`).join('')}</div>
  <p class="small muted">External websites open separately. MyGarage does not pay or renew anything for you — record the new paper under Insurance & Licences when done.</p>`;
  $$('[data-hub]', el).forEach(c => c.onclick = () => {
    const h = HUB[c.dataset.hub];
    sheet(`<h2>${h[0]} ${esc(h[1])}</h2>${vehiclePicker(null, 'hv')}<label class="f">Preferred date<input id="hd" type="date" value="${today()}"></label><label class="f">Notes<textarea id="hn" placeholder="Anything we should know"></textarea></label>${sendButtons()}`, s => {
      wireSend(s, 'Service request: ' + h[1], () => $('#hv', s).value, () => [`Preferred date: ${fdate($('#hd', s).value)}`, $('#hn', s).value.trim() && 'Notes: ' + $('#hn', s).value.trim()], () => closeSheet());
    });
  });
};

/* wallets */
const WALLET_TYPES = ['Insurance', 'Vehicle licence', 'Roadworthiness', 'Proof of ownership', 'Hackney permit', 'Number plate', 'Local government permit'];
SVC.wallet = el => {
  const vid = curV() || el._v || S.vehicles[0].id, v = V(vid);
  const papers = WALLET_TYPES.map(t => [t, latestDoc(vid, t)]).filter(([t, d]) => d || ['Insurance', 'Vehicle licence', 'Roadworthiness', 'Proof of ownership'].includes(t));
  const others = S.docs.filter(d => d.vehicleId === vid && !WALLET_TYPES.some(t => d.type.startsWith(t)));
  const withCopy = papers.filter(p => p[1] && p[1].att);
  el.innerHTML = driverWalletCard() + `${S.vehicles.length > 1 && !curV() ? `<div class="chips">${S.vehicles.map(x => `<button data-wv="${x.id}" class="${x.id === vid ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div>` : ''}
  <div class="card" style="background:#142c45;color:#fff;border:0"><div class="row between"><div><b style="font-size:17px">${esc(v.name)}</b><div class="small" style="opacity:.85">${esc([v.year, v.make, v.model].filter(Boolean).join(' '))}</div></div><span class="plate" style="background:#fffbe6;color:#111;border:1.5px solid #1a7f3c;border-radius:6px;padding:2px 8px;font-weight:800">${esc(v.plate || '')}</span></div>
  <button class="btn or block" id="cp" style="margin-top:12px" ${withCopy.length ? '' : 'disabled'}>👮 Checkpoint mode${withCopy.length ? ` (${withCopy.length})` : ' — attach copies first'}</button></div>
  <div class="card list">${papers.map(([t, d]) => `<div class="item tap" data-wt="${t}">${thumbHTML(d && d.att, /Insurance/.test(t) ? '🛡️' : '📄')}<div class="grow"><div class="t">${esc(d ? d.type : t)}</div><div class="small muted">${d ? esc(d.ref || d.issuer || '') : 'Not added'}</div><div style="margin-top:3px">${d ? docChip(d.expiry) : chip('Add', 'grey')}${d && !d.att ? ' ' + chip('No copy', 'grey') : ''}</div></div></div>`).join('')}
  ${others.map(d => `<div class="item tap" data-wd="${d.id}">${thumbHTML(d.att, '📄')}<div class="grow"><div class="t">${esc(d.type)}</div><div style="margin-top:3px">${docChip(d.expiry)}</div></div></div>`).join('')}</div>
  <button class="btn ghost block" id="wadd">＋ Add a paper</button>
  <p class="small muted">Copies stay on this phone. Carry originals — acceptance of digital copies is up to the officer.</p>`;
  $$('[data-wv]', el).forEach(b => b.onclick = () => { el._v = b.dataset.wv; SVC.wallet(el); });
  wireDriverWallet(el);
  const openDoc = d => sheet(`<h2>${esc(d.type)}</h2><p>${docChip(d.expiry)}</p><p class="muted small">${esc([d.ref, d.issuer].filter(Boolean).join(' · '))}</p><div class="grid2">${d.att ? '<button class="btn" id="dv">👁 View</button><button class="btn ghost" id="ds">📤 Share</button>' : ''}<button class="btn ghost" id="de">✏️ Edit / attach</button><button class="btn or" id="dr">Renew</button></div>`, s => {
    if (d.att) { $('#dv', s).onclick = () => viewer([{ att: d.att, label: d.type, chip: docChip(d.expiry), sub: d.ref }], d.type); $('#ds', s).onclick = () => shareFile(d.att, d.type); }
    $('#de', s).onclick = () => openForm('doc', d);
    $('#dr', s).onclick = () => { closeSheet(); openForm('doc', null, { vehicleId: d.vehicleId, type: d.type, issuer: d.issuer, issueDate: today(), expiry: d.expiry ? addMonths(d.expiry > today() ? d.expiry : today(), 12) : '' }); };
  });
  $$('[data-wt]', el).forEach(r => r.onclick = () => { const d = latestDoc(vid, r.dataset.wt); d ? openDoc(d) : openForm('doc', null, { vehicleId: vid, type: DOC_TYPES.find(t => t.startsWith(r.dataset.wt)) || 'Other' }); });
  $$('[data-wd]', el).forEach(r => r.onclick = () => openDoc(S.docs.find(d => d.id === r.dataset.wd)));
  $('#wadd', el).onclick = () => openForm('doc', null, { vehicleId: vid });
  $('#cp', el).onclick = () => viewer(withCopy.map(([t, d]) => ({ att: d.att, label: d.type, chip: docChip(d.expiry), sub: `${v.name} · ${v.plate || ''}` })), '👮 ' + (v.plate || v.name));
  fillThumbs(el);
};
SVC.ddocs = el => {
  if (!S.drivers.length) { el.innerHTML = `<div class="card">${empty('👤', 'Add your drivers first, then keep their licence, ID and guarantor papers here.', '<button class="btn or sm" id="adrv">＋ Add driver</button>')}</div>`; $('#adrv', el).onclick = () => openForm('driver'); return; }
  el.innerHTML = S.drivers.filter(d => !curV() || d.vehicleId === curV()).map(d => {
    const docs = S.ddocs.filter(x => x.driverId === d.id);
    return `<div class="card"><div class="row"><div class="vimg">👤</div><div class="grow"><b>${esc(d.name)}</b><div class="small muted">${d.vehicleId ? '🚗 ' + esc(vname(d.vehicleId)) : 'No vehicle'}${d.phone ? ' · ' + esc(d.phone) : ''}</div></div><button class="btn or sm" data-add="${d.id}">＋ Add</button></div>
    <div class="list" style="margin-top:6px"><div class="item tap" data-lic="${d.id}"><div class="ic">🪪</div><div class="grow"><div class="t">Driver's licence${d.licenceNo ? ' · ' + esc(d.licenceNo) : ''}</div><div>${d.licenceExpiry ? docChip(d.licenceExpiry) : chip('Expiry not set', 'grey')}</div></div></div>
    ${docs.map(x => `<div class="item tap" data-dd="${x.id}">${thumbHTML(x.att, '📄')}<div class="grow"><div class="t">${esc(x.type)}</div><div class="small muted">${esc(x.ref || '')}</div><div>${x.expiry ? docChip(x.expiry) : x.att ? chip('On file', 'blue') : chip('No copy', 'grey')}</div></div></div>`).join('')}</div></div>`;
  }).join('') + '<p class="small muted">Copies stay on this phone. Use Share to send a copy to the driver on WhatsApp.</p>';
  $$('[data-add]', el).forEach(b => b.onclick = () => openForm('ddoc', null, { driverId: b.dataset.add }));
  $$('[data-lic]', el).forEach(b => b.onclick = () => { const list = S.ddocs.filter(x => x.driverId === b.dataset.lic && x.type === "Driver's licence"); list.length ? openDd(list[0]) : openForm('ddoc', null, { driverId: b.dataset.lic, type: "Driver's licence", ref: D(b.dataset.lic).licenceNo || '', expiry: D(b.dataset.lic).licenceExpiry || '' }); });
  $$('[data-dd]', el).forEach(b => b.onclick = () => openDd(S.ddocs.find(x => x.id === b.dataset.dd)));
  function openDd(x) {
    const d = D(x.driverId);
    sheet(`<h2>🔐 ${esc(x.type)}</h2><p class="muted">${esc(d ? d.name : '')}${x.ref ? ' · ' + esc(x.ref) : ''}</p><p>${x.expiry ? docChip(x.expiry) : ''}</p><div class="grid2">${x.att ? '<button class="btn" id="xv">👁 View</button><button class="btn ghost" id="xs">📤 Share</button>' : ''}<button class="btn ghost" id="xe">✏️ Edit / attach</button></div>`, s => {
      if (x.att) { $('#xv', s).onclick = () => viewer([{ att: x.att, label: x.type, sub: d ? d.name : '' }], x.type); $('#xs', s).onclick = () => shareFile(x.att, x.type); }
      $('#xe', s).onclick = () => openForm('ddoc', x);
    });
  }
  // keep licence expiry in sync with driver profile when a licence doc is saved
  S.ddocs.filter(x => x.type === "Driver's licence" && x.expiry).forEach(x => { const d = D(x.driverId); if (d && (!d.licenceExpiry || x.expiry > d.licenceExpiry)) { d.licenceExpiry = x.expiry; if (x.ref) d.licenceNo = x.ref; save(); } });
  fillThumbs(el);
};
SVC.glovebox = el => {
  const cat = el._c || 'All';
  const rows = S.glovebox.filter(g => (!curV() || g.vehicleId === curV()) && (cat === 'All' || g.category === cat)).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  el.innerHTML = `<div class="chips">${['All', ...GLOVE_CATS].map(c => `<button data-gc="${c}" class="${c === cat ? 'on' : ''}">${esc(c)}</button>`).join('')}</div>
  <button class="btn or block" id="gadd" style="margin-bottom:10px">＋ Add to glovebox</button>
  <div class="card list">${rows.length ? rows.map(g => `<div class="item tap" data-g="${g.id}">${thumbHTML(g.att, '📁')}<div class="grow"><div class="t">${esc(g.title)}</div><div class="small muted">${esc(g.category || '')} · ${fdate(g.date)}${curV() ? '' : ' · ' + esc(vname(g.vehicleId))}</div></div></div>`).join('') : empty('📁', 'Nothing here yet. Keep receipts, manuals, warranties and photos.')}</div>
  <p class="small muted">Insurance and licence papers live in Vehicle Wallet. Files stay on this phone and are not in backups — keep originals.</p>`;
  $$('[data-gc]', el).forEach(b => b.onclick = () => { el._c = b.dataset.gc; SVC.glovebox(el); });
  $('#gadd', el).onclick = () => openForm('glove', null, { category: cat === 'All' ? 'Receipt' : cat });
  $$('[data-g]', el).forEach(r => r.onclick = () => {
    const g = S.glovebox.find(x => x.id === r.dataset.g);
    sheet(`<h2>📁 ${esc(g.title)}</h2><p class="muted">${esc(g.category || '')} · ${fdate(g.date)} · ${esc(vname(g.vehicleId))}</p>${g.notes ? `<p>${esc(g.notes)}</p>` : ''}<div class="grid2">${g.att ? '<button class="btn" id="gv">👁 View</button><button class="btn ghost" id="gs">📤 Share</button>' : ''}<button class="btn ghost" id="ge">✏️ Edit</button></div>`, s => {
      if (g.att) { $('#gv', s).onclick = () => viewer([{ att: g.att, label: g.title }], g.title); $('#gs', s).onclick = () => shareFile(g.att, g.title); }
      $('#ge', s).onclick = () => openForm('glove', g);
    });
  });
  fillThumbs(el);
};
function complianceRows(v) {
  const rows = [];
  const add = (label, d, needed) => {
    let state = 'ok', text = '';
    if (!d) { state = needed ? 'bad' : 'opt'; text = needed ? 'Not recorded' : 'Optional'; }
    else if (d.expiry && daysTo(d.expiry) < 0) { state = 'bad'; text = 'Expired ' + fdate(d.expiry); }
    else if (d.expiry && daysTo(d.expiry) <= 30) { state = 'warn'; text = daysTo(d.expiry) + ' days left'; }
    else if (noExpiry(d)) { state = 'warn'; text = 'Expiry date missing'; }
    else text = d.expiry ? 'Valid to ' + fdate(d.expiry) : 'On file';
    rows.push({ label, d, state, text, needed });
  };
  add('Insurance', latestDoc(v.id, 'Insurance'), true);
  add('Vehicle licence', latestDoc(v.id, 'Vehicle licence'), true);
  add('Roadworthiness', latestDoc(v.id, 'Roadworthiness'), true);
  add('Proof of ownership', latestDoc(v.id, 'Proof of ownership'), true);
  const commercial = S.trips.some(t => t.vehicleId === v.id && /Ride-hailing|Delivery/.test(t.purpose || '')) || !!latestDoc(v.id, 'Hackney');
  add('Hackney permit', latestDoc(v.id, 'Hackney'), commercial);
  { const c = lastCheck(v.id), miss = checkProblems(c).filter(p => KIT_KEYS.includes(p.k));
    const extExp = c && c.extExpiry && daysTo(c.extExpiry) < 0;
    rows.push({ label: 'Safety kit (extinguisher, triangle…)', kit: true, needed: true, state: !c ? 'bad' : miss.length || extExp ? 'bad' : -daysTo(c.date) > 30 ? 'warn' : 'ok', text: !c ? 'No driver\'s check yet' : miss.length ? 'Missing: ' + miss.map(m => m.label).join(', ') : extExp ? 'Extinguisher expired' : 'Checked ' + fdate(c.date) }); }
  for (const d of S.drivers.filter(x => x.vehicleId === v.id)) {
    const state = !d.licenceExpiry ? 'bad' : daysTo(d.licenceExpiry) < 0 ? 'bad' : daysTo(d.licenceExpiry) <= 30 ? 'warn' : 'ok';
    rows.push({ label: `${d.name}'s licence`, driver: d, state, needed: true, text: !d.licenceExpiry ? 'Expiry not set' : daysTo(d.licenceExpiry) < 0 ? 'Expired' : daysTo(d.licenceExpiry) <= 30 ? daysTo(d.licenceExpiry) + ' days left' : 'Valid to ' + fdate(d.licenceExpiry) });
  }
  return rows;
}
SVC.compliance = el => {
  const vs = curV() ? [V(curV())] : S.vehicles;
  el.innerHTML = vs.map(v => {
    const rows = complianceRows(v), need = rows.filter(r => r.needed), ok = need.filter(r => r.state === 'ok').length, pct = need.length ? Math.round(ok / need.length * 100) : 100;
    const col = pct === 100 ? '#16884a' : pct >= 60 ? '#c77700' : '#d93636';
    return `<div class="card"><div class="row"><div class="ring" style="--p:${pct};--c:${col}"><span>${pct}%</span></div><div class="grow"><b>${esc(v.name)}</b><div class="small muted">${esc(v.plate || '')}</div><div class="small" style="color:${col};font-weight:700">${pct === 100 ? 'Road-legal on record ✅' : `${need.length - ok} item${need.length - ok === 1 ? '' : 's'} to sort out`}</div></div></div>
    <div class="list" style="margin-top:6px">${rows.map((r, i) => `<div class="item"><div class="ic" style="background:${{ ok: 'var(--greenbg)', warn: 'var(--amberbg)', bad: 'var(--redbg)', opt: 'var(--line)' }[r.state]}">${{ ok: '✅', warn: '⏳', bad: '❌', opt: '➖' }[r.state]}</div><div class="grow"><div class="t">${esc(r.label)}</div><div class="small muted">${esc(r.text)}</div></div>${r.state !== 'ok' && r.state !== 'opt' ? `<div class="row" style="gap:4px"><button class="btn sm" data-cf="${v.id}|${i}">Fix</button><button class="btn ghost sm" data-ch="${v.id}|${i}" title="Ask Robotik Fix to help">🛠</button></div>` : ''}</div>`).join('')}</div></div>`;
  }).join('') + `<p class="small muted">Based on what you have recorded. Renew or verify papers in Renewals & Verify.</p><button class="btn ghost block" id="tohub">🔁 Renew or verify papers</button>`;
  const get = s => { const [vid, i] = s.split('|'); return [V(vid), complianceRows(V(vid))[+i]]; };
  $$('[data-cf]', el).forEach(b => b.onclick = () => { const [v, r] = get(b.dataset.cf); if (r.driver) return openForm('driver', r.driver); if (r.kit) return checkForm({ vehicleId: v.id }); const d = r.d; openForm('doc', null, { vehicleId: v.id, type: DOC_TYPES.find(t => t.startsWith(r.label)) || 'Other', issuer: d ? d.issuer : '', issueDate: today(), expiry: '' }); });
  $$('[data-ch]', el).forEach(b => b.onclick = () => { const [v, r] = get(b.dataset.ch); sendToFix('Renewal help: ' + r.label, v.id, [`Status: ${r.text}`, 'Please help me renew this.']); });
  $('#tohub', el).onclick = () => go('svc', 'renew');
};

/* smart tools */
let OCR_WORKER = null;
function loadScript(src) { return new Promise((res, rej) => { if ([...document.scripts].some(s => s.src.endsWith(src))) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(Error('Could not load the reader — check your internet')); document.head.appendChild(s); }); }
async function ocrRead(blob, onProgress) {
  await loadScript('ocr/tesseract.min.js');
  if (!OCR_WORKER) OCR_WORKER = await Tesseract.createWorker('eng', 1, {
    workerPath: new URL('ocr/worker.min.js', location.href).href, corePath: new URL('ocr/', location.href).href,
    langPath: new URL('ocr/lang', location.href).href, gzip: true,
    logger: m => onProgress && onProgress(m)
  });
  const { data } = await OCR_WORKER.recognize(blob);
  return data.text || '';
}
async function shrinkBlob(file, max = 1600, gray) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const x = c.getContext('2d'); if (gray) x.filter = 'grayscale(1) contrast(1.3)'; x.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
  } finally { URL.revokeObjectURL(url); }
}
const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, SEPT: 9, OCT: 10, NOV: 11, DEC: 12 };
function parseScan(text) {
  const T = text.toUpperCase().replace(/[|]/g, ' '), lines = T.split(/\n+/).map(l => l.trim()).filter(Boolean), out = {};
  const n = s => parseFloat(String(s).replace(/[, ]/g, ''));
  const mkDate = (d, m, y) => { y = +y; if (y < 100) y += 2000; d = +d; m = +m; if (m > 12 && d <= 12) [d, m] = [m, d]; if (!(d >= 1 && d <= 31 && m >= 1 && m <= 12 && y > 1990 && y < 2100)) return ''; return y + '-' + pad(m) + '-' + pad(d); };
  const dates = [];
  for (const l of lines) {
    let m; const re1 = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/g, re2 = /\b(\d{1,2})(?:ST|ND|RD|TH)?[\s\-]*(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEPT?|OCT|NOV|DEC)[A-Z]*[\s,\-]*(\d{2,4})\b/g, re3 = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
    while ((m = re1.exec(l))) { const d = mkDate(m[1], m[2], m[3]); if (d) dates.push([d, l]); }
    while ((m = re2.exec(l))) { const d = mkDate(m[1], MONTHS[m[2]], m[3]); if (d) dates.push([d, l]); }
    while ((m = re3.exec(l))) { const d = mkDate(m[3], m[2], m[1]); if (d) dates.push([d, l]); }
  }
  const exp = dates.find(([d, l]) => /EXPIR|VALID|TILL|UNTIL|TO:|END/.test(l));
  if (exp) out.expiry = exp[0];
  const issue = dates.find(([d, l]) => !exp || d !== exp[0]);
  if (issue) out.date = issue[0]; else if (dates[0]) out.date = dates[0][0];
  if (out.expiry && out.date === out.expiry) delete out.date;
  const money = l => (l.match(/(?:₦|NGN|N)?\s?\d{1,3}(?:[, ]\d{3})+(?:\.\d{1,2})?|\d+\.\d{2}\b|\b\d{3,7}\b/g) || []).map(n).filter(x => x > 0 && x < 1e8);
  let total = 0;
  for (const l of lines) if (/TOTAL|AMOUNT|AMT|GRAND|NET|PAID|SUM|NGN|₦/.test(l) && !/SUB ?TOTAL|VAT|TAX|LITRE|LTR|PRICE|RATE|CHANGE/.test(l)) total = Math.max(total, ...money(l), 0);
  if (!total) total = Math.max(0, ...lines.filter(l => !/PHONE|TEL|ODO|KM|INVOICE NO|RECEIPT NO|DATE/.test(l)).flatMap(money).filter(x => x >= 100));
  if (total) out.amount = total;
  for (const l of lines) { const m = /(\d+(?:[.,]\d+)?)\s*(?:L|LT|LTR|LTRS|LITRES?|LITERS?)\b/.exec(l) || (/(QTY|QUANTITY|VOLUME|VOL)/.test(l) && /(\d+[.,]\d+)/.exec(l)); if (m) { const v = n(m[1].replace(',', '.')); if (v > 0 && v < 500) { out.litres = v; break; } } }
  for (const l of lines) if (/PRICE|RATE|UNIT|P\/L|PER L/.test(l)) { const v = money(l).filter(x => x >= 100 && x < 5000)[0]; if (v) { out.price = v; break; } }
  if (!out.litres && out.price && out.amount) out.litres = Math.round(out.amount / out.price * 100) / 100;
  for (const l of lines) { const m = /(ODO|ODOMETER|MILEAGE|KM READING|KMS?)\D{0,6}(\d[\d,]{2,8})/.exec(l); if (m && !/NEXT/.test(l)) { out.odo = n(m[2]); break; } }
  for (const l of lines) { const m = /NEXT.*?(\d[\d,]{3,8})\s*KM/.exec(l); if (m) { out.nextKm = n(m[1]); break; } }
  for (const l of lines) { const m = /(POLICY|CERT(?:IFICATE)?|INVOICE|RECEIPT|REF(?:ERENCE)?|JOB ?CARD|QUOTE|QUOTATION|INV|QT|JC)\s*(?:NO|NUMBER|#)?\s*[:.\-]?\s*([A-Z0-9][A-Z0-9\/\-]{3,})/.exec(l); if (m && /\d/.test(m[2])) { out.ref = m[2]; break; } }
  const st = lines.slice(0, 4).find(l => /[A-Z]{3,}/.test(l) && !/\d{3,}/.test(l)); if (st) out.merchant = st.replace(/[^A-Z0-9 &.'-]/g, '').trim().slice(0, 40);
  if (/INSURANCE|ASSURANCE|POLICY/.test(T)) out.docType = /COMPREHENSIVE/.test(T) ? 'Insurance (Comprehensive)' : 'Insurance (Third party)';
  else if (/ROADWORTH/.test(T)) out.docType = 'Roadworthiness certificate';
  else if (/PROOF OF OWNERSHIP/.test(T)) out.docType = 'Proof of ownership';
  else if (/VEHICLE LICEN[CS]E|MOTOR VEHICLE LICEN/.test(T)) out.docType = 'Vehicle licence';
  else if (/HACKNEY/.test(T)) out.docType = 'Hackney permit';
  if (/QUOTATION|QUOTE/.test(T)) out.fixKind = 'Quotation'; else if (/JOB CARD/.test(T)) out.fixKind = 'Job card'; else if (/INVOICE/.test(T)) out.fixKind = 'Invoice';
  if (/PMS|PETROL|DIESEL|AGO|FUEL|PUMP|LITRE|LTR/.test(T)) out.looksFuel = true;
  return out;
}
SVC.scan = el => {
  const canAI = cloudOn() && CLOUD.token;
  el.innerHTML = `<div class="card"><label class="f">1. Take a photo or choose a picture<input type="file" id="sf" accept="image/*,application/pdf"></label><div id="sprev"></div>
  <label class="f">2. What is it?<select id="st"><option value="auto">✨ Detect for me</option><option value="fuel">⛽ Fuel receipt</option><option value="maint">🔧 Service / repair invoice</option><option value="doc">📄 Insurance / licence paper</option><option value="expense">💳 Other receipt (toll, parking…)</option><option value="fixdoc">🧾 Robotik Fix job card / quotation / invoice</option><option value="glove">📁 Glovebox (manual, warranty, photo)</option></select></label>
  ${vehiclePicker()}
  <label class="chk"><input type="checkbox" id="socr" checked> Read the text for me (on this phone)</label>
  ${canAI ? '<label class="chk"><input type="checkbox" id="sai"> Use online AI instead (sends the photo to the AI service)</label>' : ''}
  <button class="btn or block" id="sgo">3. Scan & fill in →</button>
  <div class="bar" id="spbar" style="margin-top:10px;display:none"><i style="width:0%"></i></div><p id="sst" class="small muted"></p><div id="stext"></div></div>
  <div class="card small muted">Tips: lay the paper flat in good light, fill the screen with it, and hold the phone steady. The first scan downloads the reader (about 11 MB) — after that it works offline. Always check the figures before you save.</div>`;
  const st = $('#sst', el), bar = $('#spbar', el);
  $('#sf', el).onchange = () => { const f = $('#sf', el).files[0]; $('#stext', el).innerHTML = ''; st.textContent = ''; $('#sprev', el).innerHTML = f ? (f.type.startsWith('image/') ? `<img alt="" src="${URL.createObjectURL(f)}" style="width:100%;max-height:260px;object-fit:contain;border-radius:12px;background:var(--bg);margin-bottom:10px">` : `<p>📄 ${esc(f.name)} — PDFs are attached but not read; take a photo of the page to read it.</p>`) : ''; };
  $('#sgo', el).onclick = async () => {
    const btn = $('#sgo', el), f = $('#sf', el).files[0]; if (!f) return toast('Take a photo or choose a picture first');
    const isImg = (f.type || '').startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name || '');
    if (!isImg && f.size > 8 * 1024 * 1024) return toast('File is larger than 8 MB');
    if (!(await requirePin())) return toast('Not saved — a PIN is needed to keep copies of papers');
    btn.disabled = true; st.textContent = 'Saving the photo…';
    let type = $('#st', el).value; const vid = $('#vp', el).value, id = uid();
    let keep = f; if (isImg) { try { keep = await shrinkBlob(f, 1800) || f; } catch (e) { keep = f; } }
    try { await FILES.put(id, keep); } catch (e) { btn.disabled = false; st.textContent = ''; return toast('Could not store the photo on this phone'); }
    const preset = { vehicleId: vid, att: { id, name: (f.name || 'scan').replace(/\.\w+$/, '') + (isImg ? '.jpg' : ''), type: isImg ? 'image/jpeg' : f.type, size: keep.size } };
    let p = {};
    try {
      if (canAI && $('#sai', el) && $('#sai', el).checked && isImg) {
        st.textContent = 'Reading with online AI…';
        const image = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(keep); });
        const r = await fetch(CFG.url.replace(/\/$/, '') + '/functions/v1/smartscan', { method: 'POST', headers: { Authorization: 'Bearer ' + CLOUD.token, apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ image, text: '' }) });
        const d = await r.json(); if (!r.ok) throw Error(d.error || 'AI unavailable');
        const x = d.fields || {}; p = { date: x.date, amount: x.cost, litres: x.litres, odo: x.odo, expiry: x.expiry, ref: x.reference, merchant: x.name, nextKm: x.dueKm };
        st.textContent = d.summary ? 'AI: ' + String(d.summary).slice(0, 200) : 'Read — check every field.';
      } else if ($('#socr', el).checked && isImg) {
        bar.style.display = 'block'; st.textContent = 'Getting the reader ready…';
        const g = await shrinkBlob(f, 2000, true);
        const text = await ocrRead(g, m => { if (m.status === 'recognizing text') { st.textContent = 'Reading… ' + Math.round(m.progress * 100) + '%'; $('i', bar).style.width = Math.round(m.progress * 100) + '%'; } else if (/load|initiali/.test(m.status)) st.textContent = 'Getting the reader ready (first time only)…'; });
        p = parseScan(text);
        const found = [p.date && 'date ' + fdate(p.date), p.amount && money(p.amount), p.litres && p.litres + ' L', p.expiry && 'expiry ' + fdate(p.expiry), p.ref && 'ref ' + p.ref].filter(Boolean);
        st.textContent = found.length ? 'Found: ' + found.join(' · ') + '. Check before saving.' : 'Could not pick out the figures — please type them in. Try a sharper, flatter photo next time.';
        $('#stext', el).innerHTML = text.trim() ? `<details style="margin-top:6px"><summary class="small">Text read from the photo</summary><pre class="small" style="white-space:pre-wrap;background:var(--bg);padding:8px;border-radius:8px;max-height:200px;overflow:auto">${esc(text.trim())}</pre></details>` : '';
      }
    } catch (e) { st.textContent = 'Reading failed (' + e.message + '). Please type the details in.'; }
    bar.style.display = 'none'; btn.disabled = false;
    if (type === 'auto') type = p.docType || p.expiry ? 'doc' : p.fixKind ? 'fixdoc' : p.looksFuel || p.litres ? 'fuel' : p.amount ? 'expense' : 'glove';
    const dt = p.date && p.date <= today() ? p.date : undefined;
    if (type === 'fuel') Object.assign(preset, { date: dt, litres: p.litres, cost: p.amount, odo: p.odo, station: p.merchant });
    if (type === 'maint') Object.assign(preset, { date: dt, cost: p.amount, odo: p.odo, nextKm: p.nextKm, workshop: p.merchant, title: p.merchant ? 'Service at ' + p.merchant : undefined });
    if (type === 'doc') Object.assign(preset, { type: p.docType, ref: p.ref, issuer: p.merchant, issueDate: dt, expiry: p.expiry, cost: p.amount });
    if (type === 'expense') Object.assign(preset, { date: dt, amount: p.amount, notes: p.merchant });
    if (type === 'fixdoc') Object.assign(preset, { kind: p.fixKind || 'Invoice', ref: p.ref, date: dt, amount: p.amount });
    if (type === 'glove') Object.assign(preset, { title: p.merchant || 'Scan ' + fdate(today()), category: 'Receipt', date: dt });
    for (const k of Object.keys(preset)) if (preset[k] === undefined || preset[k] === '' || preset[k] === null) delete preset[k];
    openForm(type, null, preset);
  };
};
function fuelCycles(vid) {
  const f = S.fuel.filter(r => r.vehicleId === vid && num(r.odo) > 0).sort((a, b) => num(a.odo) - num(b.odo));
  const out = []; let start = null, litres = 0;
  for (const r of f) {
    if (start === null) { if (r.full) start = r; continue; }
    litres += num(r.litres);
    if (r.full) { const kmd = num(r.odo) - num(start.odo); if (kmd > 0 && litres > 0) out.push({ date: r.date, km: kmd, litres, eco: kmd / litres }); start = r; litres = 0; }
  }
  return out;
}
function healthScore(v) { return vHealth(v); }   // v5.3.1: one Vehicle Care Score everywhere
function healthScoreV4(v) {
  const rows = complianceRows(v).filter(r => r.needed); let s = 100;
  s -= rows.filter(r => r.state === 'bad').length * 15 + rows.filter(r => r.state === 'warn').length * 5;
  const ns = nextService(v);
  if (!ns) s -= 10; else { const kl = ns.dueKm ? ns.dueKm - num(v.odo) : 1e9, dl = ns.dueDate ? daysTo(ns.dueDate) : 1e9; if (kl < 0 || dl < 0) s -= 20; else if (kl < 1000 || dl < 30) s -= 5; }
  if (!v.odoDate || daysTo(v.odoDate) < -30) s -= 5;
  return Math.max(0, Math.min(100, s));
}
SVC.intel = el => {
  const vs = curV() ? [V(curV())] : S.vehicles, y0 = today().slice(0, 4) + '-01-01';
  const dayOfYear = Math.max(1, daysTo(today()) - daysTo(y0) + 1);
  el.innerHTML = vs.map(v => {
    const cyc = fuelCycles(v.id), last = cyc.slice(-3), prev = cyc.slice(-6, -3);
    const avg = a => a.length ? a.reduce((s, c) => s + c.km, 0) / a.reduce((s, c) => s + c.litres, 0) : 0;
    const eco = avg(last), base = avg(prev), worse = base && eco && eco < base * 0.8;
    const sp = spend(r => r.vehicleId === v.id && r.date >= y0), dist = kmDriven(v.id, y0), hs = healthScore(v);
    const hc = hs >= 85 ? '#16884a' : hs >= 60 ? '#c77700' : '#d93636';
    const pts = cyc.slice(-10), mx = Math.max(...pts.map(c => c.eco), 1), mn = Math.min(...pts.map(c => c.eco), mx);
    const spark = pts.length > 1 ? `<svg viewBox="0 0 300 60" style="width:100%;height:60px"><polyline fill="none" stroke="var(--accent-ui)" stroke-width="3" stroke-linejoin="round" points="${pts.map((c, i) => `${(i / (pts.length - 1) * 290 + 5).toFixed(1)},${(55 - (c.eco - mn) / Math.max(mx - mn, .1) * 48).toFixed(1)}`).join(' ')}"/></svg>` : '';
    return `<div class="card"><div class="row"><div class="ring" style="--p:${hs};--c:${hc}"><span>${hs}</span></div><div class="grow"><b>${esc(v.name)}</b><div class="small muted">Vehicle Care Score · papers, service, safety and mileage</div></div></div>
    ${worse ? `<div class="answer" style="background:var(--amberbg);margin-top:10px">⚠️ Fuel economy has dropped ${Math.round((1 - eco / base) * 100)}% (${eco.toFixed(1)} vs ${base.toFixed(1)} km/L). Check tyre pressure, air filter, plugs and dragging brakes. <a href="#" data-ask="${v.id}">Ask Robotik Fix</a></div>` : ''}
    <div class="grid2" style="margin-top:10px"><div class="kpi"><span>Fuel economy (recent${last.some(c => c.est) ? ', estimated' : ''})</span><b>${eco ? eco.toFixed(1) + ' km/L' : '—'}</b></div><div class="kpi"><span>Consumption</span><b>${eco ? (100 / eco).toFixed(1) + ' L/100km' : '—'}</b></div>
    <div class="kpi"><span>Cost per km (this year)</span><b>${dist ? money(sp.total / dist) : '—'}</b></div><div class="kpi"><span>Projected yearly cost</span><b>${sp.total ? money(sp.total / dayOfYear * 365) : '—'}</b></div></div>
    ${spark ? `<div class="small muted" style="margin-top:10px">km per litre, last ${pts.length} fills</div>${spark}` : `<p class="small muted">Log at least three fills with odometer readings (a full tank, or a fuel gauge reading) to see fuel trends.</p>`}</div>`;
  }).join('');
  $$('[data-ask]', el).forEach(a => a.onclick = e => { e.preventDefault(); askFix(a.dataset.ask, 'Question', 'My fuel consumption has gone up. Please check the car.'); });
};
SVC.passport = el => {
  const vid = curV() || el._v || S.vehicles[0].id, v = V(vid);
  const recs = S.maint.filter(m => m.vehicleId === vid).sort((a, b) => b.date.localeCompare(a.date));
  const verified = r => /robotik/i.test(r.workshop || '');
  el.innerHTML = `${S.vehicles.length > 1 && !curV() ? `<div class="chips">${S.vehicles.map(x => `<button data-pv="${x.id}" class="${x.id === vid ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div>` : ''}
  <div class="card"><div class="printonly"><img src="logo.png" alt="" style="width:140px"></div><h3 style="margin-top:0">📖 ${esc([v.year, v.make, v.model].filter(Boolean).join(' ') || v.name)}</h3>
  <div class="grid3"><div class="kpi"><span>Odometer</span><b>${km(v.odo)}</b></div><div class="kpi"><span>Records</span><b>${recs.length}</b></div><div class="kpi"><span>At Robotik Fix</span><b>${recs.filter(verified).length}</b></div></div>
  <label class="chk noprint" style="margin-top:10px"><input type="checkbox" id="pp"> Include plate number when sharing</label>
  <div class="grid2 noprint"><button class="btn" id="psh">📤 Share history</button><button class="btn ghost" id="ppr">🖨 Print / PDF</button></div></div>
  <div class="card list">${recs.length ? recs.map(r => `<div class="item"><div class="ic">${verified(r) ? '✅' : '🔧'}</div><div class="grow"><div class="t">${esc(r.title)}</div><div class="small muted">${fdate(r.date)}${r.odo ? ' · ' + km(r.odo) : ''} · ${esc(r.workshop || 'Owner record')}</div></div></div>`).join('') : empty('📖', 'No service history yet')}</div>
  <p class="small muted">✅ = done at Robotik Fix. Owner-entered history — not a certified inspection.</p>`;
  $$('[data-pv]', el).forEach(b => b.onclick = () => { el._v = b.dataset.pv; SVC.passport(el); });
  $('#ppr', el).onclick = () => window.print();
  $('#psh', el).onclick = async () => {
    const text = `Service history — ${[v.year, v.make, v.model].filter(Boolean).join(' ') || v.name}${$('#pp', el).checked && v.plate ? ' (' + v.plate + ')' : ''}\nOdometer: ${km(v.odo)}\n\n` + recs.map(r => `${fdate(r.date)}${r.odo ? ' · ' + km(r.odo) : ''} — ${r.title} (${r.workshop || 'owner record'})`).join('\n') + '\n\nFrom Robotik MyGarage · robotikfix.github.io/mygarage';
    try { if (navigator.share) await navigator.share({ title: 'Vehicle service history', text }); else window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener'); } catch (e) { }
  };
};
SVC.women = el => {
  const t = S.settings.trusted || (S.settings.trusted = { name: '', phone: '' });
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">🧭 Share my trip</h3><p class="small muted">Send your route, car and arrival time to someone you trust.</p>
  <div class="grid2"><label class="f">Trusted contact<input id="tn" value="${esc(t.name)}" placeholder="Name"></label><label class="f">Their phone<input id="tp" type="tel" value="${esc(t.phone)}" placeholder="080…"></label></div>
  ${vehiclePicker()}<div class="grid2"><label class="f">From<input id="tf" placeholder="e.g. Lekki"></label><label class="f">To<input id="tt" placeholder="e.g. Ikeja"></label></div>
  <label class="f">Expected arrival<input id="te" type="time"></label><button class="btn wa block" id="tgo">Send on WhatsApp</button></div>
  <div class="tiles" style="grid-template-columns:repeat(4,minmax(0,1fr))">${['roadside', 'fix', 'finder', 'passport'].map(tileHTML).join('')}</div>
  ${[['🔧', 'Know your car', 'Check tyre pressure monthly using the sticker in the driver’s door. Learn the red warning lights: oil, temperature, brake and battery mean stop soon.'],
    ['🧾', 'Workshop confidence', 'Ask for an itemised quotation before work starts, ask to see the old parts, and approve any extra work first. Keep invoices in your Vehicle Passport.'],
    ['🚨', 'Breakdown safety', 'Pull over somewhere lit and busy if you can, hazards on, doors locked. Call Robotik Fix or a trusted contact; do not accept help that feels wrong. If in danger, call 112.'],
    ['🛞', 'Be ready', 'Keep a charged power bank, the spare tyre inflated, a reflective triangle and fire extinguisher in the car.']].map(c => `<div class="card"><b>${c[0]} ${esc(c[1])}</b><p class="small" style="margin:6px 0 0">${esc(c[2])}</p></div>`).join('')}`;
  wireTiles(el);
  $('#tgo', el).onclick = () => {
    const ph = $('#tp', el).value.replace(/\D/g, '').replace(/^0/, '234'); if (ph.length < 10) return toast('Enter your trusted contact’s phone');
    S.settings.trusted = { name: $('#tn', el).value.trim(), phone: $('#tp', el).value.trim() }; save();
    const v = V($('#vp', el).value);
    const msg = `Hi${S.settings.trusted.name ? ' ' + S.settings.trusted.name : ''}, I'm driving from ${$('#tf', el).value.trim() || '…'} to ${$('#tt', el).value.trim() || '…'}${$('#te', el).value ? ', expecting to arrive by ' + $('#te', el).value : ''}. Car: ${[v.colour, v.make, v.model].filter(Boolean).join(' ') || v.name}${v.plate ? ', plate ' + v.plate : ''}. I'll message when I arrive.`;
    window.open('https://wa.me/' + ph + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
  };
};
SVC.finder = el => {
  const q = s => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s);
  el.innerHTML = `<div class="card"><div class="row"><img src="logo-tile.png" alt="" style="width:52px;height:52px;border-radius:12px;background:#fff"><div class="grow"><b>Robotik Fix Automobile Services</b><div class="small muted">${esc(WS.address)}</div></div></div>
  <div class="grid3" style="margin-top:10px"><a class="btn sm" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent('Robotik Fix ' + WS.address)}">🧭 Directions</a><a class="btn ghost sm" href="tel:${WS.tel}">📞 Call</a><a class="btn wa sm" target="_blank" rel="noopener" href="${waLink('Hello Robotik Fix, I want to bring my car in.')}">WhatsApp</a></div></div>
  <h3>Find near me</h3><div class="tiles" style="grid-template-columns:repeat(4,minmax(0,1fr))">${[['fuelpump', 'Fuel station', 'amber'], ['tyre', 'Vulcanizer', 'slate'], ['wash', 'Car wash', 'cyan'], ['towing', 'Towing', 'red'], ['hospital', 'Hospital', 'pink'], ['police', 'Police station', 'navy'], ['parking', 'Parking', 'blue'], ['atm', 'ATM', 'green']].map(([g, l, c], i) => `<a class="tile" style="--glow:${P3[c][1]};--i:${i}" target="_blank" rel="noopener" href="${q(l + ' near me')}">${badge3d(g, c, 'big')}<span>${l}</span></a>`).join('')}</div>
  <div class="row between"><h3>My garages & contacts</h3><button class="btn or sm" id="fadd">＋ Add</button></div>
  <div class="card list">${S.garages.length ? S.garages.map(g => `<div class="item"><div class="ic">📍</div><div class="grow tap" data-ge="${g.id}"><div class="t">${esc(g.name)} <span class="small" style="color:#c77700">${esc(g.rating || '')}</span></div><div class="small muted">${esc([g.area, g.services].filter(Boolean).join(' · '))}</div></div>${g.phone ? `<a class="btn ghost sm" href="tel:${esc(g.phone)}">📞</a>` : ''}</div>`).join('') : empty('📍', 'Save mechanics, panel beaters, electricians and tow trucks you trust')}</div>
  ${CLOUD.token ? '<h3>Robotik partner garages</h3><div class="card" id="fpart"><p class="small muted">Loading…</p></div>' : ''}`;
  $('#fadd', el).onclick = () => openForm('garage');
  $$('[data-ge]', el).forEach(r => r.onclick = () => openForm('garage', S.garages.find(g => g.id === r.dataset.ge)));
  if (CLOUD.token) api('/rest/v1/mg_partners?select=*&order=name').then(rows => { const b = $('#fpart', el); if (b) b.innerHTML = rows && rows.length ? rows.map(r => `<div class="item"><div class="ic">🔧</div><div class="grow"><div class="t">${esc(r.name)}</div><div class="small muted">${esc([r.area, r.services, r.phone].filter(Boolean).join(' · '))}</div></div></div>`).join('') : '<p class="small muted">No partner garages listed yet.</p>'; }).catch(() => { const b = $('#fpart', el); if (b) b.innerHTML = '<p class="small muted">Partner list not available.</p>'; });
};

/* driver's checks — safety kit & vehicle condition */
const CHECK_ITEMS = [
  ['Safety kit', [['jack', 'Jack'], ['spanner', 'Wheel spanner'], ['spare', 'Spare tyre (inflated)'], ['ext', 'Fire extinguisher'], ['triangle', 'Warning triangle'], ['rope', 'Towing rope'], ['firstaid', 'First aid kit'], ['vest', 'Reflective vest'], ['torch', 'Torch / phone charger']]],
  ['Tyres & wheels', [['tyres', 'Tyre pressure & condition'], ['nuts', 'Wheel nuts tight']]],
  ['Under the bonnet', [['oil', 'Engine oil level'], ['coolant', 'Coolant level'], ['brakefl', 'Brake fluid'], ['washer', 'Washer water'], ['battery', 'Battery terminals']]],
  ['Lights & controls', [['lights', 'Head / brake / indicator lights'], ['horn', 'Horn'], ['wipers', 'Wipers'], ['mirrors', 'Mirrors'], ['belts', 'Seat belts'], ['brakes', 'Brakes feel normal'], ['dash', 'No warning lights on dashboard']]],
  ['Papers in the car', [['papers', 'Vehicle papers'], ['dlicence', "Driver's licence"]]]
];
const CHECK_ALL = CHECK_ITEMS.flatMap(g => g[1]);
const KIT_KEYS = CHECK_ITEMS[0][1].map(i => i[0]);
const lastCheck = vid => (S.checks || []).filter(c => c.vehicleId === vid).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0];
const checkProblems = c => c ? Object.entries(c.items || {}).filter(([k, v]) => v.s !== 'ok' && !v.fixed).map(([k, v]) => ({ k, s: v.s, n: v.n, label: (CHECK_ALL.find(i => i[0] === k) || [k, (S.settings.checkExtra || []).find(x => x.k === k)?.l || k])[1] })) : [];
const itemsFor = () => [...CHECK_ITEMS.map(g => [g[0], g[1]]), ...((S.settings.checkExtra || []).length ? [['Your own items', S.settings.checkExtra.map(x => [x.k, x.l])]] : [])];

SVC.checks = el => {
  if (!S.checks) S.checks = [];
  const vs = curV() ? [V(curV())] : S.vehicles;
  el.innerHTML = `<button class="btn or block" id="ncheck" style="margin-bottom:12px">＋ Start a driver's check</button>
  ${vs.map(v => {
    const c = lastCheck(v.id), probs = checkProblems(c), age = c ? -daysTo(c.date) : null;
    return `<div class="card"><div class="row between"><div><b>${esc(v.name)}</b> <span class="small muted">${esc(v.plate || '')}</span>
    <div class="small muted">${c ? `Last check ${age === 0 ? 'today' : age === 1 ? 'yesterday' : age + ' days ago'}${c.driverId && D(c.driverId) ? ' by ' + esc(D(c.driverId).name) : ''}` : 'No check yet'}</div></div>
    ${!c ? chip('Not checked', 'grey') : probs.length ? chip(probs.length + ' issue' + (probs.length > 1 ? 's' : ''), 'red') : chip('All OK', 'green')}</div>
    ${probs.length ? `<div class="list" style="margin-top:6px">${probs.map(p => `<div class="item"><div class="ic" style="background:${p.s === 'missing' ? 'var(--redbg)' : 'var(--amberbg)'}">${p.s === 'missing' ? '❌' : '⚠️'}</div><div class="grow"><div class="t">${esc(p.label)}</div><div class="small muted">${p.s === 'missing' ? 'Missing' : 'Needs attention'}${p.n ? ' · ' + esc(p.n) : ''}</div></div></div>`).join('')}</div>
    <div class="grid2" style="margin-top:8px"><button class="btn wa sm" data-buy="${v.id}">🛒 Get missing items</button><button class="btn sm" data-fixit="${v.id}">🛠 Book a fix</button></div>` : ''}
    ${c && c.extExpiry ? `<div class="small" style="margin-top:8px">🧯 Fire extinguisher ${docChip(c.extExpiry)}</div>` : ''}</div>`;
  }).join('')}
  <h3>Check history</h3><div class="card list">${S.checks.filter(c => !curV() || c.vehicleId === curV()).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).slice(0, 30).map(c => { const p = checkProblems(c); return `<div class="item tap" data-ck="${c.id}"><div class="ic">${p.length ? '⚠️' : '✅'}</div><div class="grow"><div class="t">${esc(vname(c.vehicleId))} · ${fdate(c.date)} ${esc(c.time || '')}</div><div class="small muted">${c.driverId && D(c.driverId) ? esc(D(c.driverId).name) + ' · ' : ''}${c.odo ? km(c.odo) + ' · ' : ''}${p.length ? p.length + ' issue(s): ' + esc(p.map(x => x.label).join(', ')) : 'All OK'}</div></div></div>`; }).join('') || empty('📋', 'No checks yet. Ask drivers to do one every morning before driving.')}</div>
  <div class="card"><b>Add your own check item</b><div class="row" style="margin-top:8px"><input id="cxl" aria-label="New check item" placeholder="e.g. Car seat, Dashcam, Tracker light" style="flex:1;min-width:0;padding:10px;border-radius:11px;border:1.5px solid var(--line);background:var(--bg)"><button class="btn sm" id="cxa">Add</button></div>
  ${(S.settings.checkExtra || []).map(x => `<span class="chip c-blue" style="margin:6px 4px 0 0">${esc(x.l)} <a href="#" data-cxd="${x.k}" style="color:inherit">✕</a></span>`).join('')}</div>`;
  $('#ncheck', el).onclick = () => checkForm();
  $$('[data-ck]', el).forEach(r => r.onclick = () => checkView(S.checks.find(c => c.id === r.dataset.ck)));
  $$('[data-buy]', el).forEach(b => b.onclick = () => { const c = lastCheck(b.dataset.buy), miss = checkProblems(c).filter(p => KIT_KEYS.includes(p.k) || p.s === 'missing'); if (!miss.length) return toast('Nothing missing from the safety kit'); sendToFix('Safety kit items needed', b.dataset.buy, ['Please supply:', ...miss.map(p => '• ' + p.label + (p.n ? ' (' + p.n + ')' : ''))]); });
  $$('[data-fixit]', el).forEach(b => b.onclick = () => { const c = lastCheck(b.dataset.fixit), p = checkProblems(c).filter(x => !KIT_KEYS.includes(x.k)); sendToFix("Driver's check — issues found", b.dataset.fixit, [...(p.length ? p : checkProblems(c)).map(x => '• ' + x.label + ': ' + (x.s === 'missing' ? 'missing' : 'needs attention') + (x.n ? ' (' + x.n + ')' : '')), 'Please advise / book me in.']); });
  $('#cxa', el).onclick = () => { const l = $('#cxl', el).value.trim(); if (!l) return; (S.settings.checkExtra = S.settings.checkExtra || []).push({ k: 'x' + uid().slice(0, 6), l }); save(); SVC.checks(el); };
  $$('[data-cxd]', el).forEach(a => a.onclick = e => { e.preventDefault(); S.settings.checkExtra = S.settings.checkExtra.filter(x => x.k !== a.dataset.cxd); save(); SVC.checks(el); });
};
function checkForm(pre) {
  const vid = (pre && pre.vehicleId) || curV() || S.vehicles[0].id, v = V(vid), prev = lastCheck(vid);
  const st = {}; for (const [, items] of itemsFor()) for (const [k] of items) st[k] = 'ok';
  const row = (k, l) => `<div class="item" data-row="${k}" style="align-items:center"><div class="grow"><div class="t" style="font-weight:600">${esc(l)}</div><input data-note="${k}" placeholder="Note (optional)" style="display:none;width:100%;margin-top:4px;padding:6px 8px;border-radius:8px;border:1px solid var(--line);background:var(--bg)"></div>
    <div class="row" style="gap:4px">${[['ok', '✓', 'var(--green)'], ['faulty', '!', 'var(--amber)'], ['missing', '✕', 'var(--red)']].map(([s, t, c]) => `<button type="button" data-k="${k}" data-s="${s}" title="${s}" style="width:36px;height:36px;border-radius:10px;border:2px solid ${c};font-weight:800;cursor:pointer;background:${s === 'ok' ? c : 'transparent'};color:${s === 'ok' ? '#fff' : c}">${t}</button>`).join('')}</div></div>`;
  sheet(`<h2>📋 Driver's check</h2>
  <form id="cf"><div class="grid2"><label class="f">Vehicle<select name="vehicleId">${vOpts(vid)}</select></label><label class="f">Driver<select name="driverId">${dOpts(S.drivers.find(d => d.vehicleId === vid)?.id || '')}</select></label></div>
  <label class="f">Odometer (km)<input name="odo" type="number" inputmode="numeric" value="${esc(v.odo || '')}"></label>
  <p class="small muted" style="margin:0 0 6px">Tap ✓ OK · ! needs attention · ✕ missing. Everything starts as OK.</p>
  ${itemsFor().map(([g, items]) => `<div class="tgroup">${esc(g)}</div><div class="list">${items.map(([k, l]) => row(k, l)).join('')}</div>`).join('')}
  <label class="f" style="margin-top:12px">Fire extinguisher expiry date (on its label)<input name="extExpiry" type="date" value="${esc(prev && prev.extExpiry || '')}"></label>
  <label class="f">Other notes<textarea name="notes" placeholder="Anything else the owner should know"></textarea></label>
  ${S.owner ? '' : `<label class="chk"><input type="checkbox" name="share" ${S.drivers.length ? 'checked' : ''}> Send the result on WhatsApp after saving</label>`}
  <div class="row"><button type="button" class="btn ghost grow" id="cx">Cancel</button><button class="btn or grow">Save check</button></div></form>`, el => {
    const paint = k => $$(`[data-k="${k}"]`, el).forEach(b => { const on = b.dataset.s === st[k], c = b.style.borderColor; b.style.background = on ? c : 'transparent'; b.style.color = on ? '#fff' : c; });
    $$('[data-k]', el).forEach(b => b.onclick = () => { st[b.dataset.k] = b.dataset.s; paint(b.dataset.k); $(`[data-note="${b.dataset.k}"]`, el).style.display = b.dataset.s === 'ok' ? 'none' : 'block'; });
    const f = $('#cf', el);
    f.vehicleId.onchange = () => { const nv = V(f.vehicleId.value); f.odo.value = nv.odo || ''; const d = S.drivers.find(x => x.vehicleId === nv.id); if (d) f.driverId.value = d.id; };
    $('#cx', el).onclick = closeSheet;
    f.onsubmit = e => {
      e.preventDefault();
      const items = {}; for (const k of Object.keys(st)) items[k] = { s: st[k], n: ($(`[data-note="${k}"]`, el).value || '').trim() };
      const now = new Date(), c = { id: uid(), vehicleId: f.vehicleId.value, driverId: f.driverId.value, date: today(), time: pad(now.getHours()) + ':' + pad(now.getMinutes()), odo: f.odo.value === '' ? '' : num(f.odo.value), items, extExpiry: f.extExpiry.value, notes: f.notes.value.trim() };
      if (S.owner) c.byDriver = true;
      (S.checks = S.checks || []).push(c); bumpOdo(c.vehicleId, c.odo, c.date); save(); closeSheet();
      const p = checkProblems(c); toast(p.length ? `Saved — ${p.length} issue(s) found` : 'Saved — all OK ✅');
      go('svc', 'checks');
      if (S.owner) offerOwnerSend("Driver's check"); else if (f.share && f.share.checked) shareCheck(c);
    };
  });
}
function checkText(c) {
  const v = V(c.vehicleId), p = checkProblems(c), d = c.driverId && D(c.driverId);
  return `Driver's check — ${v ? v.name + ' ' + (v.plate || '') : ''}\n${fdate(c.date)} ${c.time || ''}${d ? ' · ' + d.name : ''}${c.odo ? ' · ' + km(c.odo) : ''}\n` +
    (p.length ? `⚠️ ${p.length} issue(s):\n` + p.map(x => `• ${x.label}: ${x.s === 'missing' ? 'MISSING' : 'needs attention'}${x.n ? ' (' + x.n + ')' : ''}`).join('\n') : '✅ All items OK') +
    (c.extExpiry ? `\nFire extinguisher expires ${fdate(c.extExpiry)}` : '') + (c.notes ? `\nNotes: ${c.notes}` : '') + '\n— Robotik MyGarage';
}
function shareCheck(c) {
  const t = checkText(c);
  sheet(`<h2>📤 Send check result</h2><div class="answer small">${esc(t)}</div><div class="grid2" style="margin-top:10px"><button class="btn wa" id="s1">WhatsApp (choose chat)</button><button class="btn or" id="s2">Send to Robotik Fix</button></div><button class="btn ghost block" id="s3" style="margin-top:8px">Close</button>`, el => {
    $('#s1', el).onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank', 'noopener');
    $('#s2', el).onclick = () => window.open(waLink('Hello Robotik Fix (via MyGarage)\n' + t), '_blank', 'noopener');
    $('#s3', el).onclick = closeSheet;
  });
}
function checkView(c) {
  const p = checkProblems(c), all = itemsFor();
  sheet(`<h2>📋 ${esc(vname(c.vehicleId))}</h2><p class="muted">${fdate(c.date)} ${esc(c.time || '')}${c.driverId && D(c.driverId) ? ' · ' + esc(D(c.driverId).name) : ''}${c.odo ? ' · ' + km(c.odo) : ''}</p>
  <div class="list">${all.flatMap(g => g[1]).filter(([k]) => c.items[k]).map(([k, l]) => { const s = c.items[k].s; return `<div class="item"><div class="ic" style="background:${s === 'ok' ? 'var(--greenbg)' : s === 'missing' ? 'var(--redbg)' : 'var(--amberbg)'}">${s === 'ok' ? '✅' : s === 'missing' ? '❌' : '⚠️'}</div><div class="grow"><div class="t" style="font-weight:600">${esc(l)}</div>${c.items[k].n ? `<div class="small muted">${esc(c.items[k].n)}</div>` : ''}</div></div>`; }).join('')}</div>
  ${c.notes ? `<p><b>Notes:</b> ${esc(c.notes)}</p>` : ''}<div class="grid2" style="margin-top:10px"><button class="btn wa" id="vs">📤 Send result</button><button class="btn ghost" id="vd" style="color:var(--red)">Delete</button></div>`, el => {
    $('#vs', el).onclick = () => shareCheck(c);
    $('#vd', el).onclick = () => { if (!confirm('Delete this check?')) return; S.checks = S.checks.filter(x => x.id !== c.id); save(); closeSheet(); render(); };
  });
}

/* ---------- owner ⇄ driver links (v3.9: per-driver secret, expiring invites, signed updates & receipts) ---------- */
const APP_URL = () => location.origin + location.pathname.replace(/index\.html$/, '');
const intl = ph => String(ph || '').replace(/\D/g, '').replace(/^0/, '234');
const strip = r => { const o = Object.assign({}, r); for (const k of ['att', 'photo', 'snapOdo', 'snapGauge', 'snapPump', 'sent', 'dstate', 'openedAt', 'ackedAt', 'byDriver']) delete o[k]; if (o.pics) { o.picCount = o.pics.length; delete o.pics; } return o; };
const INVITE_HOURS = 72;

function shareApp() {
  const t = `I'm using Robotik MyGarage to manage my vehicles — fuel, trips, drivers, insurance & licence reminders, safety checks and Robotik Fix one tap away. It's free. Open it and tap "Install": ${APP_URL()}`;
  if (navigator.share) navigator.share({ title: 'Robotik MyGarage', text: t }).catch(() => { });
  else window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank', 'noopener');
}
async function inviteDriver(d) {
  if (!S.profile.phone) { toast('Add your phone number first so your driver can send updates back'); return go('more', 'settings'); }
  if (!(await requirePin('Driver invites use a secret key that signs your driver\'s updates. It is only kept in a PIN-protected profile.'))) return;
  const pick = vid => {
    const v = V(vid); if (!v) return toast('Choose a vehicle for this driver');
    if (d.vehicleId !== vid) d.vehicleId = vid;
    if (!d.secret || d.revoked) { d.secret = SEC.newSecret(); d.kv = (d.kv || 0) + 1; delete d.revoked; d.seen = []; }
    d.inviteId = uid().replace(/-/g, '').slice(0, 16); d.inviteExp = Date.now() + INVITE_HOURS * 3600e3;
    const docs = DOC_TYPES.map(t => latestDoc(v.id, t.split(' (')[0])).filter((x, i, a) => x && a.indexOf(x) === i).map(x => ({ id: x.id, type: x.type, expiry: x.expiry || '', issuer: x.issuer || '' }));
    const code = SEC.b64e({ t: 'join', v: 2, iid: d.inviteId, exp: d.inviteExp, o: { n: S.profile.name, p: S.profile.phone },
      d: { id: d.id, name: d.name, phone: d.phone || '', licenceExpiry: d.licenceExpiry || '', kv: d.kv, k: d.secret },
      veh: (({ id, name, make, model, year, plate, colour, fuelType, tyreSize, odo, serviceKm, serviceMonths }) => ({ id, name, make, model, year, plate, colour, fuelType, tyreSize, odo, serviceKm, serviceMonths }))(v), docs });
    const msg = `Hello ${d.name.split(' ')[0]}, I've added you as the driver of our ${[v.make, v.model].filter(Boolean).join(' ') || v.name} (${v.plate || ''}) on Robotik MyGarage.\n\n1. Open this link on YOUR phone within ${INVITE_HOURS} hours (it is personal — don't forward it):\n${APP_URL()}#join=${code}\n2. Tap "Join as driver", then "Install".\n\nDo the Driver's Check every morning and log fuel and trips — the app sends them to me on WhatsApp.`;
    save(); closeSheet();
    window.open((d.phone ? 'https://wa.me/' + intl(d.phone) : 'https://wa.me/') + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
    d.invited = today(); save(); render();
  };
  if (d.vehicleId && V(d.vehicleId)) return pick(d.vehicleId);
  sheet(`<h2>📲 Invite ${esc(d.name)}</h2><p class="muted">Which vehicle will ${esc(d.name.split(' ')[0])} drive?</p>${vehiclePicker(null, 'iv')}<button class="btn wa block" id="ivgo">Send invite on WhatsApp</button>`, el => $('#ivgo', el).onclick = () => pick($('#iv', el).value));
}
function revokeDriver(d) {
  if (!confirm(`Revoke ${d.name}'s app access? Their old links, updates and wallet files will stop working. You can invite them again later.`)) return;
  d.secret = null; d.revoked = true; d.kv = (d.kv || 0) + 1; delete d.inviteExp; save(); render(); toast('Access revoked');
}
function joinAsDriver(p) {
  const bad = m => sheet(`<h2>⚠️ Invite not valid</h2><p>${esc(m)}</p><button class="btn block" id="ok">OK</button>`, el => $('#ok', el).onclick = closeSheet);
  if (!p || p.t !== 'join' || p.v !== 2 || !p.d || !p.veh) return bad('This invite is from an older version of the app. Ask the owner to send a new one.');
  if (!(p.exp > Date.now())) return bad('This invite has expired. Ask the owner to send a new one from Drivers → Invite to app.');
  const v = SEC.cleanRecord(p.veh), dId = String(p.d.id || ''), k = String(p.d.k || '');
  if (!v || !SEC.ID_RE.test(dId) || !/^[\w-]{40,}$/.test(k)) return bad('This invite link is damaged. Ask the owner to send it again.');
  const own = SEC.cleanObj(p.o || {}), dn = String(p.d.name || 'Driver').slice(0, 80);
  if ((S.usedInvites || []).includes(p.iid)) return bad('This invite has already been used on this phone.');
  const mine = S.vehicles.filter(x => x.id !== v.id).length;
  sheet(`<h2>👋 Welcome, ${esc(dn.split(' ')[0])}</h2>
  <p><b>${esc(own.n || 'The owner')}</b> (${esc(own.p || '')}) has added you as the driver of:</p>
  <div class="card" style="background:#142c45;color:#fff;border:0"><b style="font-size:17px">${esc(v.name || '')}</b><div class="small" style="opacity:.85">${esc([v.year, v.make, v.model].filter(Boolean).join(' '))}</div><div style="margin-top:6px;font-weight:800">${esc(v.plate || '')}</div></div>
  <p class="small muted">Only join if you know this owner and expected this invite. You can do driver's checks, log fuel, trips and accidents, and send them to ${esc(own.n || 'the owner')} on WhatsApp. ${mine ? 'Your own vehicles on this phone are kept.' : ''}</p>
  <button class="btn or block" id="jgo">Join as driver</button><button class="btn ghost block" id="jno" style="margin-top:8px">Not now</button>`, el => {
    $('#jno', el).onclick = closeSheet;
    $('#jgo', el).onclick = async () => {
      if (S.vehicles.length >= MAXV && !V(v.id)) return toast(`This phone already has ${MAXV} vehicles`);
      if (!(await requirePin('Joining as a driver stores the owner\'s link key and papers on this phone. They are only kept in a PIN-protected profile.'))) return;
      const ex = V(v.id); if (ex) Object.assign(ex, v); else S.vehicles.push(Object.assign({ odoDate: today() }, v));
      for (const x of (p.docs || []).map(r => SEC.cleanRecord(r)).filter(Boolean)) if (!S.docs.some(y => y.id === x.id)) S.docs.push(Object.assign(x, { vehicleId: v.id, fromOwner: true }));
      if (!D(dId)) S.drivers.push({ id: dId, name: dn, phone: String(p.d.phone || '').slice(0, 30), licenceExpiry: /^\d{4}-\d{2}-\d{2}$/.test(p.d.licenceExpiry || '') ? p.d.licenceExpiry : '', vehicleId: v.id });
      S.profile.name = S.profile.name || dn; S.profile.phone = S.profile.phone || String(p.d.phone || '').slice(0, 30);
      S.owner = { name: String(own.n || '').slice(0, 80), phone: String(own.p || '').slice(0, 30) };
      S.me = { driverId: dId, vehicleId: v.id, secret: k, kv: Number(p.d.kv) || 1, iid: p.iid };
      S.usedInvites = (S.usedInvites || []).concat(p.iid).slice(-20); S.ui.vehicle = v.id;
      save(); closeSheet(); go('home'); toast('You are now set up as the driver 🚗');
    };
  });
}
const DRIVER_STORES = ['incidents', 'checks', 'fuel', 'trips', 'expenses', 'maint'];
const driverRecs = () => S.owner ? DRIVER_STORES.flatMap(k => (S[k] || []).filter(r => r.byDriver && r.dstate !== 'acked').map(r => [k, r])) : [];
const unsentCount = () => driverRecs().filter(([, r]) => !r.dstate || r.dstate === 'pending').length;
const awaitingCount = () => driverRecs().filter(([, r]) => r.dstate === 'opened').length;
async function sendToOwner() {
  if (!S.owner || !S.me || !S.me.secret) return toast('Ask the owner for a new invite first');
  const recs = driverRecs(); if (!recs.length) return toast('Everything has been received by the owner');
  const pack = {}, lines = [];
  for (const [k, r] of recs) (pack[k] = pack[k] || []).push(strip(r));
  const v = V(S.me.vehicleId) || {};
  (pack.incidents || []).forEach(i => lines.push(`🚨 ${i.type} ${fdate(i.date)} ${i.time || ''} at ${String(i.location || '').split('\n')[0]} — injuries: ${i.injuries}, drivable: ${i.drivable}${i.picCount ? ', ' + i.picCount + ' photos (ask me to share)' : ''}\n   ${i.desc}`));
  (pack.checks || []).forEach(c => { const p = checkProblems(c); lines.push(`📋 Check ${fdate(c.date)}: ${p.length ? p.map(x => x.label + (x.s === 'missing' ? ' MISSING' : ' ⚠️')).join(', ') : 'all OK'}`); });
  (pack.fuel || []).forEach(f => lines.push(`⛽ Fuel ${fdate(f.date)}: ${num(f.litres)} L, ${money(f.cost)}${f.odo ? ', ' + km(f.odo) : ''}`));
  (pack.trips || []).forEach(t => lines.push(`🛣️ Trip ${fdate(t.date)}: ${(t.from ? t.from + ' → ' : '') + t.to}${t.endOdo && t.startOdo ? ', ' + km(t.endOdo - t.startOdo) : ''}`));
  (pack.expenses || []).forEach(e => lines.push(`💳 ${e.category} ${fdate(e.date)}: ${money(e.amount)}`));
  (pack.maint || []).forEach(m => lines.push(`🔧 ${m.title} ${fdate(m.date)}${m.cost ? ': ' + money(m.cost) : ''}`));
  const code = await SEC.signLink(S.me.secret, { t: 'imp', v: 2, from: S.me.driverId, kv: S.me.kv, ts: Date.now(), n: uid().replace(/-/g, ''), vid: S.me.vehicleId, plate: v.plate || '', by: S.profile.name, r: pack });
  const msg = `MyGarage update from ${S.profile.name || 'your driver'} — ${v.name || ''} ${v.plate || ''}\n${lines.join('\n')}\n\nTap to add to your MyGarage:\n${APP_URL()}#imp=${code}`;
  window.open('https://wa.me/' + intl(S.owner.phone) + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
  for (const [, r] of recs) { r.dstate = 'opened'; r.openedAt = r.openedAt || today(); }
  save(); render(); toast('Tap Send in WhatsApp. Items show “awaiting receipt” until the owner confirms.');
}
async function importFromDriver(code) {
  const bad = m => sheet(`<h2>⚠️ Update not added</h2><p>${esc(m)}</p><button class="btn block" id="ok">OK</button>`, el => $('#ok', el).onclick = closeSheet);
  let p;
  try { p = await SEC.readSigned(code, x => { const d = D(x && x.from); return d && !d.revoked && d.secret && d.kv === x.kv ? d.secret : null; }); }
  catch (e) { return bad(e.message); }
  const d = D(p.from);
  if (p.t !== 'imp' || p.v !== 2) return bad('Unrecognised update.');
  if (!(Date.now() - p.ts < 30 * 864e5)) return bad('This update is more than 30 days old.');
  const vid = d.vehicleId; if (!V(vid) || p.vid !== vid) return bad(`${d.name} is not assigned to that vehicle on this phone.`);
  if ((d.seen || []).includes(p.n)) return sheet(`<h2>✅ Already added</h2><p>This update from ${esc(d.name)} was added before.</p><div class="grid2"><button class="btn ghost" id="ok">OK</button><button class="btn wa" id="rc">Re-send receipt</button></div>`, el => { $('#ok', el).onclick = closeSheet; $('#rc', el).onclick = () => { closeSheet(); sendReceipt(d, Object.values(p.r || {}).flat().map(r => r.id).filter(Boolean)); }; });
  const incoming = []; const label = { incidents: 'accident / incident reports', checks: "driver's checks", fuel: 'fuel', trips: 'trips', expenses: 'expenses', maint: 'maintenance' };
  for (const k of DRIVER_STORES) for (const r of (Array.isArray((p.r || {})[k]) ? p.r[k] : []).slice(0, 200)) { const c = SEC.cleanRecord(r); if (c) incoming.push([k, c]); }
  if (!incoming.length) return bad('The update was empty.');
  const summary = Object.entries(incoming.reduce((a, [k]) => (a[k] = (a[k] || 0) + 1, a), {})).map(([k, n]) => `${n} ${label[k]}`).join(', ');
  sheet(`<h2>📥 Update from ${esc(d.name)}</h2><p>${esc(summary)} for <b>${esc(vname(vid))}</b>.</p><p class="small muted">✅ Security check passed: sent from ${esc(d.name)}'s linked phone.</p><button class="btn or block" id="igo">Add to my records</button><button class="btn ghost block" id="ino" style="margin-top:8px">Ignore</button>`, el => {
    $('#ino', el).onclick = closeSheet;
    $('#igo', el).onclick = () => {
      let add = 0, dup = 0; const ids = [];
      for (const [k, r] of incoming) {
        S[k] = S[k] || []; ids.push(r.id);
        if (S[k].some(x => x.id === r.id)) { dup++; continue; }
        const o = Object.assign(r, { vehicleId: vid, fromDriver: d.name }); if (['fuel', 'trips', 'checks', 'incidents'].includes(k)) o.driverId = d.id;
        if (k === 'incidents') o.status = o.status && INC_STATUS.includes(o.status) ? o.status : 'Reported';
        S[k].push(o); add++; bumpOdo(vid, k === 'trips' ? o.endOdo : o.odo, o.date);
      }
      d.seen = (d.seen || []).concat(p.n).slice(-200); d.lastUpdate = today();
      save(); closeSheet(); render(); toast(add ? `Added ${plural(add, 'record')}` + (dup ? ` (${dup} already here)` : '') : 'Already added before');
      sheet(`<h2>📨 Confirm to ${esc(d.name)}?</h2><p>Send ${esc(d.name.split(' ')[0])} a receipt so their app knows the update arrived.</p><div class="grid2"><button class="btn ghost" id="rl">Later</button><button class="btn wa" id="rs">Send receipt</button></div>`, s => { $('#rl', s).onclick = closeSheet; $('#rs', s).onclick = () => { closeSheet(); sendReceipt(d, ids); }; });
    };
  });
}
async function sendReceipt(d, ids) {
  if (!d.secret) return toast('Driver access was revoked');
  const code = await SEC.signLink(d.secret, { t: 'ack', v: 2, did: d.id, kv: d.kv, ts: Date.now(), ids: ids.slice(0, 400) });
  window.open((d.phone ? 'https://wa.me/' + intl(d.phone) : 'https://wa.me/') + '?text=' + encodeURIComponent(`✅ I've received your MyGarage update (${ids.length} item${ids.length === 1 ? '' : 's'}). Tap to confirm on your phone:\n${APP_URL()}#ack=${code}`), '_blank', 'noopener');
}
async function readReceipt(code) {
  try {
    const p = await SEC.readSigned(code, x => S.me && x && x.did === S.me.driverId && x.kv === S.me.kv ? S.me.secret : null);
    if (p.t !== 'ack') throw Error('Unrecognised receipt');
    const ids = new Set(p.ids || []); let n = 0;
    for (const k of DRIVER_STORES) (S[k] || []).forEach(r => { if (r.byDriver && ids.has(r.id) && r.dstate !== 'acked') { r.dstate = 'acked'; r.ackedAt = today(); n++; } });
    save(); render(); toast(n ? `Owner confirmed ${plural(n, 'item')} ✅` : 'Already confirmed');
  } catch (e) { sheet(`<h2>⚠️ Receipt not used</h2><p>${esc(e.message)}</p><button class="btn block" id="ok">OK</button>`, el => $('#ok', el).onclick = closeSheet); }
}
function handleLinkHash() {
  const m = /^#(join|imp|ack)=([\w.-]+)$/.exec(location.hash); if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  setTimeout(() => {
    if (m[1] === 'join') { let p; try { p = SEC.b64d(m[2]); } catch (e) { return toast('This link is damaged — ask for it to be sent again'); } joinAsDriver(p); }
    else if (m[1] === 'imp') importFromDriver(m[2]); else readReceipt(m[2]);
  }, 300);
}
function offerOwnerSend(what) {
  if (!S.owner) return;
  sheet(`<h2>📤 Send to ${esc(S.owner.name || 'owner')}?</h2><p>${esc(what)} saved. Send it to ${esc(S.owner.name || 'the owner')} on WhatsApp now?</p><p class="small muted">${unsentCount()} waiting to send · ${awaitingCount()} awaiting the owner's receipt.</p><div class="grid2"><button class="btn ghost" id="ol">Later</button><button class="btn wa" id="os">Send now</button></div>`, el => {
    $('#ol', el).onclick = closeSheet; $('#os', el).onclick = () => { closeSheet(); sendToOwner(); };
  });
}

/* ---------- 03 encrypted driver document wallet ---------- */
async function sendWallet(d) {
  if (!d.secret || d.revoked) return toast('Invite the driver to the app first');
  const v = V(d.vehicleId); if (!v) return toast('Assign a vehicle to this driver first');
  const papers = ['Insurance', 'Vehicle licence', 'Roadworthiness', 'Proof of ownership', 'Hackney permit'].map(t => latestDoc(v.id, t)).filter(x => x && x.att);
  const own = S.ddocs.filter(x => x.driverId === d.id && x.att);
  const items = [...papers.map(x => ['doc', x, x.type]), ...own.map(x => ['dd', x, x.type])];
  if (!items.length) return toast('Attach photos of the papers first (Vehicle Wallet / Driver Documents)');
  sheet(`<h2>🔐 Wallet for ${esc(d.name)}</h2><p class="small muted">An encrypted file only ${esc(d.name.split(' ')[0])}'s linked phone can open. It stops opening after the time you choose; send a new one to renew.</p>
  <div class="list">${items.map(([t, x, l], i) => `<label class="item"><input type="checkbox" class="wsel" value="${i}" checked style="width:20px;height:20px"><div class="grow"><div class="t">${esc(l)}</div><div class="small muted">${x.expiry ? 'expires ' + fdate(x.expiry) : ''}</div></div></label>`).join('')}</div>
  <label class="f" style="margin-top:8px">Valid for<select id="wh"><option value="24">24 hours</option><option value="48" selected>48 hours</option></select></label>
  <button class="btn or block" id="wgo">Create & share wallet file</button>`, el => {
    $('#wgo', el).onclick = async () => {
      const sel = $$('.wsel', el).filter(c => c.checked).map(c => items[+c.value]); if (!sel.length) return toast('Choose at least one paper');
      $('#wgo', el).disabled = true; $('#wgo', el).textContent = 'Encrypting…';
      try {
        const docs = []; let size = 0;
        for (const [, x, l] of sel) { const b = await FILES.get(x.att.id); if (!b) continue; size += b.size; if (size > 15e6) throw Error('Too many large files — choose fewer'); docs.push({ label: l, ref: x.ref || '', expiry: x.expiry || '', mime: b.type || x.att.type, data: await SEC.blobToB64(b) }); }
        d.walletVer = (d.walletVer || 0) + 1; const hrs = +$('#wh', el).value;
        const pack = { t: 'wallet', v: 1, ver: d.walletVer, did: d.id, kv: d.kv, plate: v.plate || '', vname: v.name, owner: S.profile.name, iat: Date.now(), exp: Date.now() + hrs * 3600e3, docs };
        const e = await SEC.encJSON(await SEC.walletKey(d.secret, d.id, d.kv), pack);
        const name = `MyGarage-wallet-${(v.plate || 'car').replace(/\W/g, '')}-v${d.walletVer}.json`;
        const file = new File([JSON.stringify({ fmt: 'mgw1', did: d.id, kv: d.kv, ver: d.walletVer, iv: e.iv, ct: e.ct })], name, { type: 'application/json' });
        d.walletSent = { ver: d.walletVer, exp: pack.exp, date: today() }; save();
        if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'MyGarage wallet', text: `Wallet for ${v.plate || v.name} — open it in MyGarage → Vehicle Wallet. Valid ${hrs} h.` });
        else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Saved — send this file to the driver on WhatsApp'); }
        closeSheet(); render();
      } catch (x) { if (x.name !== 'AbortError') toast(x.message || 'Could not create the wallet'); $('#wgo', el).disabled = false; $('#wgo', el).textContent = 'Create & share wallet file'; }
    };
  });
}
async function openWalletPack() {
  const blob = await FILES.get('wallet-' + S.me.driverId); if (!blob) return null;
  const f = JSON.parse(await blob.text());
  const pack = await SEC.decJSON(await SEC.walletKey(S.me.secret, S.me.driverId, S.me.kv), f);
  if (!(pack.exp > Date.now())) { await FILES.del('wallet-' + S.me.driverId); S.me.wallet = { expired: true, ver: pack.ver }; save(); return null; }
  return pack;
}
function driverWalletCard() {
  if (!S.me) return '';
  const w = S.me.wallet, ok = w && !w.expired && w.exp > Date.now();
  return `<div class="card" style="border:2px solid #0891b2"><b>🔐 Owner's document wallet</b><div class="small muted" style="margin:4px 0 8px">${ok ? `Version ${w.ver} · opens until ${new Date(w.exp).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : w && (w.expired || w.exp <= Date.now()) ? 'Expired — ask the owner to send a new wallet file.' : 'Ask the owner to send your wallet file on WhatsApp, then open it here.'}</div>
  <div class="grid2">${ok ? '<button class="btn" id="wopen">👮 Show papers</button>' : ''}<label class="btn ghost" style="cursor:pointer">📂 Open wallet file<input type="file" id="wfile" accept=".json,application/json,text/plain,*/*" hidden></label></div></div>`;
}
function wireDriverWallet(el) {
  if (!S.me) return;
  const f = $('#wfile', el);
  if (f) f.onchange = async () => {
    try {
      const text = await f.files[0].text(), o = JSON.parse(text);
      if (o.fmt !== 'mgw1') throw Error('This is not a MyGarage wallet file');
      if (o.did !== S.me.driverId) throw Error('This wallet was made for a different driver');
      if (o.kv !== S.me.kv) throw Error('This wallet is from an old or revoked link — ask the owner for a new invite');
      const pack = await SEC.decJSON(await SEC.walletKey(S.me.secret, S.me.driverId, S.me.kv), o).catch(() => { throw Error('This wallet failed its security check'); });
      if (!(pack.exp > Date.now())) throw Error('This wallet file has expired — ask for a new one');
      if (S.me.wallet && pack.ver < S.me.wallet.ver) throw Error('You already have a newer wallet (version ' + S.me.wallet.ver + ')');
      await FILES.put('wallet-' + S.me.driverId, new Blob([text], { type: 'application/json' }));
      S.me.wallet = { ver: pack.ver, exp: pack.exp, iat: pack.iat, count: pack.docs.length }; save(); render(); toast('Wallet saved — ' + plural(pack.docs.length, 'paper'));
    } catch (e) { toast(e.message); }
  };
  if ($('#wopen', el)) $('#wopen', el).onclick = async () => {
    try {
      const pack = await openWalletPack(); if (!pack) { render(); return toast('Wallet expired — ask the owner for a new one'); }
      const urls = pack.docs.map(x => /^image\//.test(x.mime) ? URL.createObjectURL(SEC.b64ToBlob(x.data, x.mime)) : '');
      sheet(`<h2>👮 ${esc(pack.plate || pack.vname)}</h2><p class="small muted">From ${esc(pack.owner || 'owner')} · valid until ${new Date(pack.exp).toLocaleString('en-GB')}</p><div class="gallery">${pack.docs.map((x, i) => `<div><b>${esc(x.label)}</b> ${x.expiry ? docChip(x.expiry) : ''}${urls[i] ? `<img alt="${esc(x.label)}" src="${urls[i]}" style="margin-top:6px">` : `<div class="card" style="margin-top:6px"><button class="btn" data-pdf="${i}">Open ${esc(x.label)}</button></div>`}</div>`).join('')}</div><button class="btn ghost block" id="wc" style="margin-top:10px">Close</button>`, s => {
        $$('[data-pdf]', s).forEach(b => b.onclick = () => { const x = pack.docs[+b.dataset.pdf], u = URL.createObjectURL(SEC.b64ToBlob(x.data, x.mime)); window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60000); });
        $('#wc', s).onclick = () => { urls.forEach(u => u && URL.revokeObjectURL(u)); closeSheet(); };
      });
    } catch (e) { toast('Could not open the wallet'); }
  };
}

/* ---------- Renewals & Verify (Robotik Connect, phase 1) ---------- */
const RENEW_ITEMS = [
  ['vlicence', 'Vehicle licence', 'Vehicle licence'], ['roadworthy', 'Roadworthiness (with inspection booking)', 'Roadworthiness'],
  ['tpins', 'Third-party insurance', 'Insurance (Third party)'], ['compins', 'Comprehensive insurance quote', 'Insurance (Comprehensive)'],
  ['hackney', 'Hackney permit', 'Hackney permit'], ['pofo', 'Proof of ownership (replacement)', 'Proof of ownership'],
  ['changeown', 'Change of ownership', ''], ['dlicence', "Driver's licence renewal", '']];
const RENEW_STAGES = ['Requested', 'Quoted', 'Paid', 'In progress', 'Ready', 'Delivered'];
const CONNECT = {
  on: () => !!(CFG.connectUrl && CLOUD.token),
  async call(path, method = 'GET', body) {
    const r = await fetch(CFG.connectUrl.replace(/\/$/, '') + path, { method, headers: { Authorization: 'Bearer ' + CLOUD.token, apikey: CFG.key, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const d = await r.json().catch(() => ({})); if (!r.ok) throw Error(d.error || 'Robotik Connect unavailable (' + r.status + ')'); return d;
  }
};
function renewDue(vid, docType) {
  if (!docType) return null;
  const d = latestDoc(vid, docType.split(' (')[0] === 'Insurance' ? docType : docType.split(' (')[0]);
  return d ? d.expiry : null;
}
SVC.renew = el => {
  S.renewals = S.renewals || [];
  const vid = el._v || curV() || S.vehicles[0].id, v = V(vid);
  const fee = k => CFG.renewFees && CFG.renewFees[k] ? money(CFG.renewFees[k]) : '';
  el.innerHTML = `${S.vehicles.length > 1 && !curV() ? `<div class="chips">${S.vehicles.map(x => `<button data-rv="${x.id}" class="${x.id === vid ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div>` : ''}
  <div class="card"><h3 style="margin-top:0">🔁 Renew with Robotik Fix</h3><p class="small muted">Pick what ${esc(v.name)} needs. Robotik Fix renews it on the official portals (AutoReg, insurers, VIS) and saves the new papers in your Vehicle Wallet.</p>
  <div class="list">${RENEW_ITEMS.map(([k, l, t]) => { const ex = renewDue(vid, t), d = ex ? daysTo(ex) : null, pre = d !== null && d <= 30; return `<label class="item" style="cursor:pointer"><input type="checkbox" class="rni" value="${k}" ${pre ? 'checked' : ''} style="width:22px;height:22px;margin-top:8px"><div class="grow"><div class="t">${esc(l)}</div><div class="small muted">${t ? (ex ? docChip(ex) : chip('Not on file', 'grey')) : ''} ${fee(k) ? '· from ' + fee(k) : ''}</div></div></label>`; }).join('')}</div>
  <div class="grid2" style="margin-top:8px"><label class="f">Collect papers<select id="rdel"><option>Pick up at Robotik Fix</option><option>Deliver to me (Lekki–Ajah)</option><option>Send soft copies only</option></select></label><label class="f">Needed by<input id="rby" type="date" value="${addDays(today(), 7)}"></label></div>
  <label class="f">Notes<input id="rnote" placeholder="e.g. NIN-linked phone ready; car available for inspection on Saturday"></label>
  ${CONNECT.on() ? '<button class="btn or block" id="rsend">📨 Send renewal request</button>' : '<button class="btn wa block" id="rsend">Request renewal on WhatsApp</button>'}
  <p class="small muted">Government and insurer fees are passed through at cost; Robotik Fix's service charge is shown separately in the quote. Since Sept 2025 licence renewals need your Payer ID and NIN — have them ready.</p></div>
  <div class="row between"><h3>My renewal requests</h3>${CONNECT.on() ? '<button class="btn ghost sm" id="rsync">⟳ Update</button>' : ''}</div><div class="card list">${S.renewals.filter(r => !curV() || r.vehicleId === curV()).sort((a, b) => b.date.localeCompare(a.date)).map(r => { const ss = r.serverStatus, i = ss ? RENEW_STAGES.indexOf(ss) : -1; return `<div class="item tap" data-rn="${r.id}"><div class="ic">🔁</div><div class="grow"><div class="t">${esc((r.items || []).map(k => (RENEW_ITEMS.find(x => x[0] === k) || [, k])[1].split(' (')[0]).join(', '))}</div><div class="small muted">${esc(vname(r.vehicleId))} · ${fdate(r.date)} · via ${esc(r.via || 'WhatsApp')}</div>${ss ? `<div class="bar" style="margin-top:6px"><i style="width:${(i + 1) / RENEW_STAGES.length * 100}%;background:${ss === 'Delivered' ? '#047857' : 'var(--accent-ui)'}"></i></div><div class="small" style="margin-top:3px">${chip('Robotik Fix: ' + ss, ss === 'Delivered' ? 'green' : 'blue')}${r.serverAmount ? ' · ' + money(r.serverAmount) : ''}</div>` : `<div class="small" style="margin-top:3px">${r.status === 'Cancelled' ? chip('Cancelled', 'grey') : r.ownerDone ? chip('Papers received (your record)', 'green') : chip('Awaiting confirmation from Robotik Fix', 'amber')}</div>`}</div></div>`; }).join('') || empty('🔁', 'No renewal requests yet')}</div>
  <h3>Verify papers yourself</h3><div class="card"><p class="small muted">Free official checks. Your plate (${esc(v.plate || 'not set')}) is copied so you can paste it.</p>
  <div class="grid2"><a class="btn" data-ver="https://askniid.org/" href="#">🛡️ Insurance on NIID</a><a class="btn" data-ver="https://verify.autoreg.ng/" href="#">🪪 Plate on AutoReg</a></div>
  <div class="grid2" style="margin-top:8px"><a class="btn ghost" data-ver="https://portal.autoreg.ng/" href="#">Renew myself on AutoReg</a><a class="btn ghost" href="tel:*565*11%23">📞 USSD *565*11#</a></div>
  <p class="small muted">A motor policy that is not on NIID should be treated as fake. After checking, record the result under Insurance & Licences.</p></div>
  <h3>Insurance quotes</h3><div class="card"><p class="small">Compare motor insurance from several insurers in the app — <b>coming soon</b> through Robotik Connect partners.</p><button class="btn ghost block" id="rq">Ask Robotik Fix for an insurance quote now</button></div>`;
  $$('[data-rv]', el).forEach(b => b.onclick = () => { el._v = b.dataset.rv; SVC.renew(el); });
  $$('[data-ver]', el).forEach(a => a.onclick = async e => { e.preventDefault(); try { if (v.plate) await navigator.clipboard.writeText(v.plate.replace(/\s/g, '')); } catch (x) { } toast(v.plate ? 'Plate copied — paste it on the site' : 'Opening…'); window.open(a.dataset.ver, '_blank', 'noopener'); });
  $('#rq', el).onclick = () => askFix(vid, 'Quotation request', `Motor insurance quote please (third-party / comprehensive) for ${vehicleLine(v, true)}. Estimated value: ₦`);
  $('#rsend', el).onclick = async () => {
    const items = $$('.rni', el).filter(c => c.checked).map(c => c.value); if (!items.length) return toast('Tick at least one item');
    const lab = items.map(k => RENEW_ITEMS.find(x => x[0] === k)[1]), req = { id: uid(), vehicleId: vid, items, delivery: $('#rdel', el).value, neededBy: $('#rby', el).value, notes: $('#rnote', el).value.trim(), date: today(), status: 'Requested' };
    const lines = ['Please renew:', ...lab.map(l => '• ' + l + (RENEW_ITEMS.find(x => x[1] === l)[2] && renewDue(vid, RENEW_ITEMS.find(x => x[1] === l)[2]) ? ' (expires ' + fdate(renewDue(vid, RENEW_ITEMS.find(x => x[1] === l)[2])) + ')' : '')), `Collect: ${req.delivery}`, `Needed by: ${fdate(req.neededBy)}`, req.notes && 'Notes: ' + req.notes];
    try {
      if (CONNECT.on()) { const d = await CONNECT.call('/v1/renewals', 'POST', { vehicle: { name: v.name, make: v.make, model: v.model, year: v.year, plate: v.plate }, items, delivery: req.delivery, needed_by: req.neededBy, notes: req.notes }); req.remoteId = d.id; req.via = 'Robotik Connect'; toast('Renewal request sent'); }
      else { sendToFix('Renewal request', vid, lines); req.via = 'WhatsApp'; }
      S.renewals.push(req); save(); SVC.renew(el);
    } catch (e) { toast(e.message); }
  };
  if ($('#rsync', el)) $('#rsync', el).onclick = async () => { try { const d = await CONNECT.call('/v1/renewals'); for (const x of d.requests || []) { const r = S.renewals.find(y => y.remoteId === x.id); if (r && RENEW_STAGES.concat('Cancelled').includes(x.status)) { r.serverStatus = x.status; r.serverAmount = x.amount; } } save(); SVC.renew(el); toast('Updated from Robotik Fix'); } catch (e) { toast(e.message); } };
  $$('[data-rn]', el).forEach(r => r.onclick = () => {
    const q = S.renewals.find(x => x.id === r.dataset.rn);
    sheet(`<h2>🔁 Renewal · ${esc(vname(q.vehicleId))}</h2><p class="muted">${fdate(q.date)} · ${esc(q.delivery || '')} · via ${esc(q.via || 'WhatsApp')}</p>
    <div class="card" style="background:var(--bg)"><b>Status from Robotik Fix</b><div style="margin-top:4px">${q.serverStatus ? chip(q.serverStatus, 'blue') + (q.serverAmount ? ' · ' + money(q.serverAmount) : '') : '<span class="small muted">Not confirmed yet. Payment and delivery status can only be confirmed by Robotik Fix through the workshop system.</span>'}</div></div>
    <label class="f" style="margin-top:10px">Your notes (e.g. price Robotik Fix quoted on WhatsApp)<textarea id="rmn" placeholder="Not a confirmed status">${esc(q.myNote || '')}</textarea></label>
    <div class="grid2"><button class="btn ghost" id="rsn">Save note</button><button class="btn wa" id="rwa">Ask Robotik Fix</button>
    ${q.status !== 'Cancelled' && !q.ownerDone ? '<button class="btn or" id="rpap">I have the new papers</button><button class="btn ghost" id="rcx">Cancel request</button>' : ''}<button class="btn ghost" id="rdl" style="color:var(--red)">Delete</button></div>`, s => {
      $('#rsn', s).onclick = () => { q.myNote = $('#rmn', s).value.trim().slice(0, 1000); save(); closeSheet(); render(); toast('Note saved'); };
      $('#rwa', s).onclick = () => window.open(waLink(`Hello Robotik Fix, any update on my renewal (${(q.items || []).join(', ')}) for ${vehicleLine(V(q.vehicleId), true)}? Sent ${fdate(q.date)}.`), '_blank', 'noopener');
      if ($('#rpap', s)) $('#rpap', s).onclick = () => { q.ownerDone = today(); save(); closeSheet(); const t = (RENEW_ITEMS.find(x => x[0] === (q.items || [])[0]) || [])[2] || 'Other'; openForm('doc', null, { vehicleId: q.vehicleId, type: DOC_TYPES.find(x => x.startsWith(t.split(' (')[0])) || 'Other', issuer: /Insurance/.test(t) ? '' : 'AutoReg / Lagos MVAA', issueDate: today(), expiry: addMonths(today(), 12) }); };
      if ($('#rcx', s)) $('#rcx', s).onclick = async () => { if (!confirm('Cancel this renewal request?')) return; if (q.remoteId && CONNECT.on()) { try { await CONNECT.call('/v1/renewals/' + q.remoteId + '/status', 'POST', { status: 'Cancelled' }); } catch (e) { return toast(e.message); } } q.status = 'Cancelled'; save(); closeSheet(); render(); if (!q.remoteId) window.open(waLink(`Hello Robotik Fix, please cancel my renewal request of ${fdate(q.date)} for ${vehicleLine(V(q.vehicleId), true)}.`), '_blank', 'noopener'); };
      $('#rdl', s).onclick = () => { if (!confirm('Delete this renewal request from your phone?')) return; S.renewals = S.renewals.filter(x => x.id !== q.id); save(); closeSheet(); render(); };
    });
  });
};

/* ---------- Accidents & incidents (owners and drivers) ---------- */
const INC_TYPES = ['Collision with another vehicle', 'Hit pedestrian / okada / cyclist', 'Single-vehicle crash', 'Theft or attempted theft', 'Break-in / vandalism', 'Robbery / hijack', 'Flood or fire damage', 'Breakdown on the road', 'Police / LASTMA / VIO stop or fine', 'Other'];
const INC_STATUS = ['Reported', 'Insurer notified', 'Assessed', 'Repairing', 'Closed'];
const INC_AREAS = ['Front', 'Rear', 'Left side', 'Right side', 'Roof', 'Windscreen / glass', 'Tyres / wheels', 'Underneath', 'Interior', 'Engine'];
const incOpen = () => (S.incidents || []).filter(i => i.status !== 'Closed');
function incCard() {
  return `<details class="card" style="border:2px solid #e11d48" ${incOpen().length ? '' : 'open'}><summary style="font-weight:800;cursor:pointer">🚨 Just had an accident? Do this first</summary>
  <div class="grid3" style="margin-top:10px"><a class="btn red sm" href="tel:112">📞 112</a><a class="btn sm" href="tel:122">📞 FRSC 122</a><a class="btn or sm" href="tel:${WS.tel}">🛠 Robotik</a></div>
  <ol class="small" style="padding-left:18px;margin:10px 0 0;line-height:1.6"><li>Stop safely, hazard lights on. Put out the warning triangle.</li><li>Check for injuries. If anyone is hurt or in danger, call 112 first.</li><li>Do not move a vehicle after a serious crash unless it blocks traffic dangerously — take photos first.</li><li>Photograph all vehicles, number plates, damage, the road and any road signs.</li><li>Exchange names, phone numbers, plates and insurance details. Note witnesses.</li><li>Stay calm and don't argue about fault at the scene.</li><li>Tell the owner and your insurer as soon as possible — check your policy for the deadline.</li></ol></details>`;
}
async function incPhotos(files, tag) {
  const out = [];
  for (const f of files) {
    try { const b = (f.type || '').startsWith('image/') ? await shrinkBlob(f, 1600) : f; const id = uid(); await FILES.put(id, b); out.push({ id, name: (f.name || 'photo').replace(/\.\w+$/, '') + '.jpg', type: b.type || 'image/jpeg', size: b.size, tag }); }
    catch (e) { toast('One photo could not be saved'); }
  }
  return out;
}
function incidentForm(rec, pre) {
  const isNew = !rec; rec = rec || {}; pre = pre || {};
  const v0 = rec.vehicleId || pre.vehicleId || curV() || (S.me && S.me.vehicleId) || S.vehicles[0].id;
  const now = new Date(), dr = rec.driverId || (S.me && S.me.driverId) || (S.drivers.find(d => d.vehicleId === v0) || {}).id || '';
  let pics = (rec.pics || []).slice();
  const val = k => esc(rec[k] ?? '');
  const op = rec.other || {}, wt = rec.witness || {};
  sheet(`<h2>🚨 ${isNew ? 'Report an accident or incident' : 'Edit report'}</h2>
  <form id="incf" novalidate>
  <label class="f"><span class="req">What happened?</span><select name="type">${INC_TYPES.map(t => `<option ${t === rec.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  <div class="grid2"><label class="f">Vehicle<select name="vehicleId">${vOpts(v0)}</select></label><label class="f">Driver<select name="driverId">${dOpts(dr)}</select></label></div>
  <div class="grid2"><label class="f"><span class="req">Date</span><input type="date" name="date" value="${val('date') || today()}"></label><label class="f">Time<input type="time" name="time" value="${val('time') || pad(now.getHours()) + ':' + pad(now.getMinutes())}"></label></div>
  <label class="f"><span class="req">Where?</span><textarea name="location" placeholder="Road, landmark, bus stop, area">${val('location')}</textarea></label>
  <button type="button" class="btn ghost block" id="igps">📍 Add my GPS location</button>
  <div class="grid2" style="margin-top:10px"><label class="f">Injuries<select name="injuries">${['None', 'Minor', 'Serious', 'Fatal', 'Not sure'].map(o => `<option ${o === rec.injuries ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
  <label class="f">Police / authority<select name="police">${['Not involved', 'Reported to police', 'FRSC / LASTMA / VIO at scene', 'Vehicle impounded'].map(o => `<option ${o === rec.police ? 'selected' : ''}>${o}</option>`).join('')}</select></label></div>
  <label class="f">Police report / ticket number<input name="policeRef" value="${val('policeRef')}"></label>
  <label class="f"><span class="req">Describe what happened</span><textarea name="desc" placeholder="e.g. Stopped at the traffic light at Chevron; a bus hit the rear bumper.">${val('desc')}</textarea></label>
  <div class="small muted" style="margin:4px 0">Where is the damage?</div><div class="row wrap" style="gap:4px 12px;margin-bottom:10px">${INC_AREAS.map(a => `<label class="chk" style="margin:0"><input type="checkbox" class="iarea" value="${a}" ${(rec.areas || []).includes(a) ? 'checked' : ''}> ${a}</label>`).join('')}</div>
  <div class="grid2"><label class="f">Can it be driven?<select name="drivable">${['Yes', 'No — needs towing', 'Not sure'].map(o => `<option ${o === rec.drivable ? 'selected' : ''}>${o}</option>`).join('')}</select></label><label class="f">Estimated repair (₦)<input name="estimate" type="number" inputmode="numeric" value="${val('estimate')}"></label></div>
  <details ${op.name || op.plate ? 'open' : ''}><summary style="font-weight:700;margin:6px 0 10px;cursor:pointer">Other vehicle / person involved</summary>
  <div class="grid2"><label class="f">Name<input name="oName" value="${esc(op.name || '')}"></label><label class="f">Phone<input name="oPhone" type="tel" value="${esc(op.phone || '')}"></label>
  <label class="f">Plate number<input name="oPlate" value="${esc(op.plate || '')}"></label><label class="f">Vehicle<input name="oVehicle" placeholder="e.g. Danfo bus, Toyota Corolla" value="${esc(op.vehicle || '')}"></label>
  <label class="f">Their insurer<input name="oIns" value="${esc(op.insurer || '')}"></label><label class="f">Policy number<input name="oPol" value="${esc(op.policy || '')}"></label></div></details>
  <details ${wt.name ? 'open' : ''}><summary style="font-weight:700;margin:6px 0 10px;cursor:pointer">Witness</summary><div class="grid2"><label class="f">Name<input name="wName" value="${esc(wt.name || '')}"></label><label class="f">Phone<input name="wPhone" type="tel" value="${esc(wt.phone || '')}"></label></div></details>
  <label class="f" style="margin-top:6px">📷 Photos (damage, scene, other vehicle, their papers)<input type="file" id="ipics" accept="image/*" multiple></label>
  <div id="ipv" class="row wrap" style="gap:6px;margin-bottom:10px"></div>
  <div class="row"><button type="button" class="btn ghost grow" id="ix">Cancel</button><button class="btn red grow">Save report</button></div>
  ${!isNew ? '<button type="button" class="btn ghost block" id="idel" style="margin-top:10px;color:var(--red)">Delete report</button>' : ''}</form>`, async el => {
    const f = $('#incf', el), pv = $('#ipv', el);
    const drawPics = async () => { pv.innerHTML = pics.map((p, i) => `<div style="position:relative">${thumbHTML(p, '📷')}<button type="button" data-rm="${i}" style="position:absolute;top:-6px;right:-6px;border:0;border-radius:50%;width:22px;height:22px;background:#e11d48;color:#fff;font-weight:800;cursor:pointer">×</button></div>`).join(''); $$('[data-rm]', pv).forEach(b => b.onclick = () => { FILES.del(pics[b.dataset.rm].id); pics.splice(+b.dataset.rm, 1); drawPics(); }); fillThumbs(pv); };
    drawPics();
    $('#ipics', el).onchange = async e => { if (pics.length + e.target.files.length > 20) return toast('Up to 20 photos per report'); toast('Saving photos…'); pics = pics.concat(await incPhotos([...e.target.files], 'scene')); e.target.value = ''; drawPics(); };
    $('#igps', el).onclick = () => { if (!navigator.geolocation) return toast('Location not available'); $('#igps', el).textContent = 'Finding you…'; navigator.geolocation.getCurrentPosition(p => { const u = `https://maps.google.com/?q=${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}`; f.location.value = (f.location.value.trim() + '\n' + u).trim(); $('#igps', el).textContent = '📍 Location added'; }, () => { $('#igps', el).textContent = '📍 Add my GPS location'; toast('Could not get location — type a landmark'); }, { enableHighAccuracy: true, timeout: 15000 }); };
    $('#ix', el).onclick = () => { if (isNew) pics.forEach(p => FILES.del(p.id)); closeSheet(); };
    if ($('#idel', el)) $('#idel', el).onclick = () => { if (!confirm('Delete this report and its photos?')) return; (rec.pics || []).forEach(p => FILES.del(p.id)); S.incidents = S.incidents.filter(x => x.id !== rec.id); save(); closeSheet(); nav.detail = null; render(); };
    f.onsubmit = e => {
      e.preventDefault();
      if (!f.location.value.trim()) { f.location.focus(); return toast('Where did it happen?'); }
      if (!f.desc.value.trim()) { f.desc.focus(); return toast('Describe what happened'); }
      const o = Object.assign(rec, {
        type: f.type.value, vehicleId: f.vehicleId.value, driverId: f.driverId.value, date: f.date.value || today(), time: f.time.value,
        location: f.location.value.trim(), injuries: f.injuries.value, police: f.police.value, policeRef: f.policeRef.value.trim(), desc: f.desc.value.trim(),
        areas: $$('.iarea', el).filter(c => c.checked).map(c => c.value), drivable: f.drivable.value, estimate: f.estimate.value === '' ? '' : num(f.estimate.value),
        other: { name: f.oName.value.trim(), phone: f.oPhone.value.trim(), plate: f.oPlate.value.trim(), vehicle: f.oVehicle.value.trim(), insurer: f.oIns.value.trim(), policy: f.oPol.value.trim() },
        witness: { name: f.wName.value.trim(), phone: f.wPhone.value.trim() }, pics
      });
      if (isNew) { o.id = uid(); o.created = new Date().toISOString(); o.status = 'Reported'; o.reporter = S.profile.name || ''; if (S.owner) o.byDriver = true; (S.incidents = S.incidents || []).push(o); }
      else if (o.byDriver) { o.dstate = 'pending'; }
      save(); closeSheet(); go('svc', 'incidents', o.id);
      toast('Report saved');
      if (S.owner && o.byDriver) setTimeout(() => offerOwnerSend('Accident / incident report'), 400);
      else if (isNew && (o.injuries === 'Serious' || o.injuries === 'Fatal')) toast('If anyone is badly hurt, call 112 now');
    };
  });
}
function incText(i, forInsurer) {
  const v = V(i.vehicleId) || {}, d = i.driverId && D(i.driverId), ins = latestDoc(i.vehicleId, 'Insurance'), o = i.other || {}, w = i.witness || {};
  return [`${forInsurer ? 'MOTOR INCIDENT REPORT' : '🚨 Incident report'} — ${i.type}`,
    `Vehicle: ${[v.year, v.make, v.model].filter(Boolean).join(' ') || v.name || ''}${v.plate ? ', plate ' + v.plate : ''}`,
    ins ? `Policy: ${ins.type}${ins.issuer ? ' · ' + ins.issuer : ''}${ins.ref ? ' · ' + ins.ref : ''}${ins.expiry ? ' · valid to ' + fdate(ins.expiry) : ''}` : '',
    `When: ${fdate(i.date)} ${i.time || ''}`, `Where: ${i.location}`, d ? `Driver: ${d.name}${d.phone ? ' (' + d.phone + ')' : ''}` : '',
    `Injuries: ${i.injuries}`, `Police: ${i.police}${i.policeRef ? ' · ref ' + i.policeRef : ''}`, `What happened: ${i.desc}`,
    i.areas && i.areas.length ? `Damage: ${i.areas.join(', ')}` : '', `Drivable: ${i.drivable}`, i.estimate ? `Estimated repair: ${money(i.estimate)}` : '',
    o.name || o.plate ? `Other party: ${[o.name, o.phone, o.plate, o.vehicle, o.insurer && 'insurer ' + o.insurer, o.policy && 'policy ' + o.policy].filter(Boolean).join(' · ')}` : '',
    w.name ? `Witness: ${w.name}${w.phone ? ' · ' + w.phone : ''}` : '', i.claimRef ? `Claim number: ${i.claimRef}` : '',
    `Photos: ${(i.pics || []).length}${i.fromDriver ? ' (on the driver’s phone)' : ''}`].filter(Boolean).join('\n');
}
async function sharePics(i, text) {
  try {
    const files = []; for (const p of i.pics || []) { const b = await FILES.get(p.id); if (b) files.push(new File([b], p.name || 'photo.jpg', { type: p.type || 'image/jpeg' })); }
    const data = { title: 'Incident report', text, files };
    if (files.length && navigator.canShare && navigator.canShare(data)) return await navigator.share(data);
    if (navigator.share) return await navigator.share({ title: 'Incident report', text });
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  } catch (e) { if (e.name !== 'AbortError') toast('Sharing failed — try WhatsApp text instead'); }
}
function incReport(el, i) {
  const v = V(i.vehicleId) || {}, idx = INC_STATUS.indexOf(i.status);
  el.innerHTML = `<button class="btn ghost sm noprint" id="iback">← All reports</button>
  <div class="card" style="margin-top:10px;border-left:6px solid ${i.status === 'Closed' ? '#16884a' : '#e11d48'}"><div class="printonly"><img src="logo.png" alt="" style="width:140px"><h2>Incident report</h2></div>
  <div class="row between"><b style="font-size:16px">${esc(i.type)}</b>${chip(i.status, i.status === 'Closed' ? 'green' : 'red')}</div>
  <div class="small muted">${esc(v.name || '')} ${esc(v.plate || '')} · ${fdate(i.date)} ${esc(i.time || '')}${i.fromDriver ? ' · reported by ' + esc(i.fromDriver === true ? 'driver' : i.fromDriver) : i.reporter ? ' · by ' + esc(i.reporter) : ''}</div>
  <pre class="small" style="white-space:pre-wrap;font-family:inherit;margin:10px 0 0">${esc(incText(i, true).split('\n').slice(1).join('\n'))}</pre></div>
  ${(i.pics || []).length ? `<div class="card"><b>Photos (${i.pics.length})</b><div class="row wrap" style="gap:6px;margin-top:8px">${i.pics.map((p, k) => `<div class="tap" data-pk="${k}">${thumbHTML(p, '📷')}</div>`).join('')}</div></div>` : i.fromDriver ? '<div class="card small muted">Photos stay on the driver’s phone — ask them to tap “Share photos” in their report.</div>' : ''}
  <div class="card noprint"><b>Progress</b><div class="row wrap" style="gap:6px;margin:8px 0">${INC_STATUS.map((s, k) => `<button class="btn sm ${k <= idx ? '' : 'ghost'}" data-st="${s}">${k <= idx ? '✓ ' : ''}${s}</button>`).join('')}</div>
  <div class="grid2"><label class="f">Insurance claim number<input id="icr" value="${esc(i.claimRef || '')}"></label><label class="f">Final repair cost (₦)<input id="icost" type="number" value="${esc(i.cost || '')}"></label></div>
  <label class="f">Insurer paid (₦)<input id="ipay" type="number" value="${esc(i.payout || '')}"></label><button class="btn sm" id="isave">Save progress</button></div>
  <div class="grid2 noprint"><button class="btn or" id="ifix">🛠 Robotik Fix: tow / repair estimate</button><button class="btn wa" id="iins">📤 Insurance claim pack</button>
  ${S.owner && i.byDriver ? `<button class="btn" id="iown">📤 Send to ${esc(S.owner.name || 'owner')}</button>` : ''}${(i.pics || []).length ? '<button class="btn ghost" id="ipsh">📷 Share photos</button>' : ''}
  <button class="btn ghost" id="ipr">🖨 Print / PDF</button><button class="btn ghost" id="ied">✏️ Edit report</button></div>`;
  $('#iback', el).onclick = () => go('svc', 'incidents');
  $$('[data-pk]', el).forEach(t => t.onclick = () => viewer(i.pics.map((p, k) => ({ att: p, label: 'Photo ' + (k + 1) })), 'Incident photos'));
  $$('[data-st]', el).forEach(b => b.onclick = () => { i.status = b.dataset.st; save(); incReport(el, i); toast('Status: ' + i.status); });
  $('#isave', el).onclick = () => { i.claimRef = $('#icr', el).value.trim(); i.cost = $('#icost', el).value === '' ? '' : num($('#icost', el).value); i.payout = $('#ipay', el).value === '' ? '' : num($('#ipay', el).value); save(); toast('Saved');
    if (i.cost && !i.costLogged && confirm('Add the repair cost to this vehicle’s maintenance history?')) { i.costLogged = true; save(); openForm('maint', null, { vehicleId: i.vehicleId, kind: 'Body & paint', title: 'Accident repair — ' + i.type, cost: Math.max(0, num(i.cost) - num(i.payout)), notes: `Total ${money(i.cost)}${i.payout ? ', insurer paid ' + money(i.payout) : ''}${i.claimRef ? ', claim ' + i.claimRef : ''}`, workshop: 'Robotik Fix' }); } };
  $('#ifix', el).onclick = () => sendToFix('ACCIDENT — need help', i.vehicleId, [incText(i, false), i.drivable !== 'Yes' ? 'Please arrange towing.' : 'Please give me a repair estimate.']);
  $('#iins', el).onclick = () => sharePics(i, incText(i, true) + `\n\nReported via Robotik MyGarage${S.profile.name ? ' by ' + S.profile.name : ''}${S.profile.phone ? ', ' + S.profile.phone : ''}.`);
  if ($('#iown', el)) $('#iown', el).onclick = sendToOwner;
  if ($('#ipsh', el)) $('#ipsh', el).onclick = () => sharePics(i, `Photos — ${i.type}, ${fdate(i.date)}, ${(V(i.vehicleId) || {}).plate || ''}`);
  $('#ipr', el).onclick = () => window.print();
  $('#ied', el).onclick = () => incidentForm(i);
  fillThumbs(el);
}
SVC.incidents = el => {
  S.incidents = S.incidents || [];
  if (nav.detail) { const i = S.incidents.find(x => x.id === nav.detail); if (i) return incReport(el, i); nav.detail = null; }
  const rows = S.incidents.filter(i => !curV() || i.vehicleId === curV()).sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  const y0 = today().slice(0, 4) + '-01-01', yr = rows.filter(i => i.date >= y0);
  el.innerHTML = `<button class="btn red block" id="inew" style="font-size:16px;padding:14px">🚨 Report an accident or incident</button>
  <div style="margin-top:12px">${incCard()}</div>
  <div class="grid3"><div class="kpi"><span>Open</span><b>${rows.filter(i => i.status !== 'Closed').length}</b></div><div class="kpi"><span>This year</span><b>${yr.length}</b></div><div class="kpi"><span>Repair cost (yr)</span><b>${money(yr.reduce((s, i) => s + num(i.cost || i.estimate), 0))}</b></div></div>
  <h3>Reports</h3><div class="card list">${rows.map(i => `<div class="item tap" data-inc="${i.id}"><div class="ic" style="background:${i.status === 'Closed' ? 'var(--greenbg)' : 'var(--redbg)'}">${i.status === 'Closed' ? '✅' : '🚨'}</div><div class="grow"><div class="t">${esc(i.type)}</div><div class="small muted">${esc(vname(i.vehicleId))} · ${fdate(i.date)} · ${esc(i.location.split('\n')[0].slice(0, 40))}</div><div class="small">${chip(i.status, i.status === 'Closed' ? 'green' : 'red')} ${i.injuries !== 'None' ? chip('Injuries: ' + i.injuries, 'amber') : ''} ${i.fromDriver ? chip('From driver', 'blue') : ''} ${i.byDriver ? (i.dstate === 'acked' ? chip('Owner received', 'green') : i.dstate === 'opened' ? chip('Awaiting owner receipt', 'amber') : chip('Not sent to owner', 'amber')) : ''}</div></div></div>`).join('') || empty('🛡️', 'No accidents or incidents recorded. Drive safe!')}</div>`;
  $('#inew', el).onclick = () => incidentForm();
  $$('[data-inc]', el).forEach(r => r.onclick = () => go('svc', 'incidents', r.dataset.inc));
};

/* ---------- 01 lock screen, profiles, PIN ---------- */
function renderLock(view) {
  const p = SEC.active(), others = SEC.profiles().filter(x => x.id !== p.id);
  const tries = +(localStorage.getItem('mg3-tries:' + p.id) || 0), waitUntil = +(localStorage.getItem('mg3-wait:' + p.id) || 0);
  view.innerHTML = `<div style="max-width:380px;margin:30px auto;text-align:center"><img src="logo-tile.png" alt="" width="72" height="72" style="width:72px;height:72px;border-radius:20px;background:#fff;border:1px solid var(--line)">
  <div class="wm big" aria-hidden="true"><b>ROBOTIK</b><span>MyGarage</span></div>
  <h2 style="margin-top:14px">${esc(p.name)}</h2><p class="muted small">This profile is locked and its records are encrypted on this phone.</p>
  <form id="lk" class="card" style="text-align:left"><label class="f">PIN<input id="lpin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="12" style="font-size:22px;letter-spacing:6px;text-align:center"></label>
  <button class="btn or block" id="lgo">Unlock</button><p id="lmsg" class="small" style="color:var(--red);min-height:1em"></p></form>
  ${others.length ? `<div class="card" style="text-align:left"><b>Switch profile</b>${others.map(o => `<button class="btn ghost block" data-sw="${o.id}" style="margin-top:8px">${esc(o.name)}${o.lock ? ' · PIN' : ''}</button>`).join('')}</div>` : ''}
  <button class="btn ghost block" id="lnew">＋ New profile on this phone</button>
  <button class="btn ghost block" id="lforgot" style="margin-top:8px;color:var(--red)">Forgot PIN — erase this profile</button></div>`;
  const msg = $('#lmsg', view);
  if (waitUntil > Date.now()) msg.textContent = `Too many wrong tries. Wait ${Math.ceil((waitUntil - Date.now()) / 1000)} s.`;
  $('#lk', view).onsubmit = async e => {
    e.preventDefault(); const w = +(localStorage.getItem('mg3-wait:' + p.id) || 0); if (w > Date.now()) { msg.textContent = `Too many wrong tries. Wait ${Math.ceil((w - Date.now()) / 1000)} s.`; return; }
    $('#lgo', view).disabled = true; $('#lgo', view).textContent = 'Checking…';
    const data = await SEC.unlock($('#lpin', view).value).catch(() => null);
    if (!data && SEC.st.locked) {
      const t = (+(localStorage.getItem('mg3-tries:' + p.id) || 0)) + 1; localStorage.setItem('mg3-tries:' + p.id, t);
      if (t >= 5) localStorage.setItem('mg3-wait:' + p.id, Date.now() + Math.min(3600, 30 * 2 ** (t - 5)) * 1000);   // 30 s, 1, 2, 4, 8, 16, 32 min, then 1 h
      $('#lgo', view).disabled = false; $('#lgo', view).textContent = 'Unlock'; msg.textContent = 'Wrong PIN' + (t >= 5 ? ' — please wait before trying again' : ''); return;
    }
    localStorage.removeItem('mg3-tries:' + p.id); localStorage.removeItem('mg3-wait:' + p.id);
    S = normalize(data); render(); handleLinkHash(); setTimeout(() => { popupReminders(false); deviceNotify(); }, 600);
  };
  $$('[data-sw]', view).forEach(b => b.onclick = () => SEC.setActive(b.dataset.sw));
  $('#lnew', view).onclick = () => newProfile();
  $('#lforgot', view).onclick = async () => { if (prompt(`Type ERASE to permanently delete "${p.name}" and all its records and photos on this phone`) !== 'ERASE') return; await SEC.eraseProfile(p.id); location.reload(); };
}
function newProfile() {
  sheet(`<h2>New profile</h2><p class="small muted">Each profile keeps its own vehicles, records and photos. Use one per person sharing this phone.</p><form id="np"><label class="f">Name<input name="n" maxlength="40" placeholder="e.g. Tunde's cars" required></label><button class="btn or block">Create and switch</button></form>`, el => {
    $('#np', el).onsubmit = e => { e.preventDefault(); const n = e.target.n.value.trim(); if (!n) return; const ps = SEC.profiles(); const id = 'p' + uid().replace(/-/g, '').slice(0, 10); ps.push({ id, name: n.slice(0, 40), created: new Date().toISOString() }); SEC.saveProfiles(ps); SEC.setActive(id); };
  });
}
function securityCardHTML() {
  const p = SEC.active(), ps = SEC.profiles();
  return `<div class="card"><h3 style="margin-top:0">🔐 Security & profiles</h3>
  <p class="small">Profile: <b>${esc(p.name)}</b> ${p.lock ? chip('PIN on · encrypted', 'green') : chip('No PIN', 'amber')}${p.cloudUid ? ' ' + chip('Linked to cloud account', 'blue') : ''}</p>
  <div class="grid2">${p.lock ? '<button class="btn" id="spin">Change PIN</button><button class="btn ghost" id="slock">Lock now</button><button class="btn ghost" id="sunpin">Remove PIN</button>' : '<button class="btn or" id="spin">Set a PIN (encrypts this profile)</button>'}<button class="btn ghost" id="sren">Rename profile</button></div>
  ${p.lock ? `<label class="f" style="margin-top:10px">Lock automatically after<select id="salock">${[1, 2, 5, 15].map(n => `<option value="${n}" ${Number(S.settings.autoLock || 5) === n ? 'selected' : ''}>${n} minute${n > 1 ? 's' : ''} without use</option>`).join('')}</select></label>` : '<p class="small muted" style="margin-top:8px">A PIN is required before MyGarage keeps copies of papers, driver IDs or keys.</p>'}
  <div style="margin-top:10px"><b class="small">Profiles on this phone</b>${ps.map(x => `<div class="row between" style="margin-top:6px"><span>${x.lock ? '🔒' : '👤'} ${esc(x.name)}${x.id === p.id ? ' <span class="small muted">(this one)</span>' : ''}</span>${x.id === p.id ? '' : `<button class="btn ghost sm" data-swp="${x.id}">Switch</button>`}</div>`).join('')}<button class="btn ghost block" id="sadd" style="margin-top:8px">＋ Add profile</button></div></div>
  <div class="card"><h3 style="margin-top:0">💾 Backup</h3><p class="small muted">The full backup is one encrypted file with your records <b>and</b> photos, receipts and PDFs. Keep it somewhere safe (Google Drive, email to yourself). You need the backup password to restore it.${S.settings.lastFullBackup ? ' Last full backup: ' + fdate(S.settings.lastFullBackup) + '.' : ''}</p>
  <div class="grid2"><button class="btn or" id="sfull">🔐 Full backup</button><button class="btn ghost" id="srest">⬆️ Restore</button></div>
  <button class="btn ghost block" id="squick" style="margin-top:8px">Records only (no photos, not encrypted)</button>
  ${(() => { try { return localStorage.getItem(LEGACY) && !S.settings.legacyImported ? '<button class="btn ghost block" id="slg" style="margin-top:8px">Import earlier MyGarage (v2) records</button>' : ''; } catch (e) { return ''; } })()}</div>
  <div class="card"><h3 style="margin-top:0">🗑️ Erase</h3><p class="small muted">Erasing removes records, photos, files, wallet and saved sign-in from this phone. It cannot be undone.</p>
  <div class="grid2"><button class="btn ghost" id="serase" style="color:var(--red)">Erase this profile</button><button class="btn red" id="sall">Erase everything</button></div></div>`;
}
function pinSheet(title, after, why) {
  sheet(`<h2>${title}</h2>${why ? `<p class="small">${esc(why)}</p>` : ''}<p class="small muted">6–12 digits. If you forget it, this profile can only be erased — make a full backup first.</p><form id="ps"><label class="f">New PIN<input name="a" type="password" inputmode="numeric" maxlength="12" autocomplete="new-password"></label><label class="f">Repeat PIN<input name="b" type="password" inputmode="numeric" maxlength="12" autocomplete="new-password"></label><button class="btn or block">Save PIN</button></form>`, el => {
    $('#ps', el).onsubmit = async e => { e.preventDefault(); const a = e.target.a.value, b = e.target.b.value; if (!/^\d{6,12}$/.test(a)) return toast('Use 6 to 12 digits'); if (/^(\d)\1+$/.test(a) || '01234567890123'.includes(a) || '98765432109876'.includes(a)) return toast('Too easy to guess'); if (a !== b) return toast('PINs do not match');
      e.target.querySelector('button').disabled = true; e.target.querySelector('button').textContent = 'Encrypting…';
      try { await SEC.setPin(a, S); closeSheet(); toast('PIN set — this profile is now encrypted'); after && after(); render(); } catch (x) { toast('Could not set PIN'); e.target.querySelector('button').disabled = false; } };
  });
}
function passSheet(title, confirm2, cb) {
  sheet(`<h2>${title}</h2><form id="pw"><label class="f">Backup password (at least 10 characters)<input name="a" type="password" autocomplete="new-password"></label>${confirm2 ? '<label class="f">Repeat password<input name="b" type="password" autocomplete="new-password"></label>' : ''}<button class="btn or block">Continue</button><p class="small muted" id="pwm"></p></form>`, el => {
    $('#pw', el).onsubmit = async e => { e.preventDefault(); const a = e.target.a.value; if (a.length < 10) return toast('At least 10 characters'); if (confirm2 && a !== e.target.b.value) return toast('Passwords do not match');
      const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Working…'; try { await cb(a, $('#pwm', el)); } catch (x) { toast(x.message || 'Failed'); } btn.disabled = false; btn.textContent = 'Continue'; };
  });
}
function attIds(o, out = new Set()) {
  if (Array.isArray(o)) o.forEach(x => attIds(x, out));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if ((k === 'att' || k === 'photo' || /^snap[A-Z]/.test(k)) && v && v.id) out.add(v.id); else if (k === 'pics' && Array.isArray(v)) v.forEach(x => x && x.id && out.add(x.id)); else if (typeof v === 'object') attIds(v, out); }
  return out;
}
function fullBackup() {
  passSheet('🔐 Full encrypted backup', true, async (pass, m) => {
    const ids = [...attIds(coreData())]; if (S.me) ids.push('wallet-' + S.me.driverId);
    const files = {}; let i = 0, bytes = 0;
    for (const id of ids) { m.textContent = `Packing files ${++i}/${ids.length}…`; const b = await FILES.get(id).catch(() => null); if (b) { bytes += b.size; files[id] = { type: b.type, b64: await SEC.blobToB64(b) }; } }
    m.textContent = 'Encrypting…';
    const env = await SEC.encryptWithPass(pass, { fmt: 'mgfull1', saved: new Date().toISOString(), data: coreData(), files });
    download(`mygarage-full-backup-${today()}.mgbak`, JSON.stringify(Object.assign({ fmt: 'mgfull1', app: 'Robotik MyGarage', v: VERSION }, env)), 'application/octet-stream');
    S.settings.lastFullBackup = today(); save(); closeSheet(); render(); toast(`Backup saved: ${Object.keys(files).length} files, ${(bytes / 1048576).toFixed(1)} MB`);
  });
}
async function restoreFull(env) {
  if (!(await requirePin('A full backup can hold copies of papers and IDs. They are only kept on this phone in a PIN-protected profile.'))) return;
  passSheet('⬆️ Restore full backup', false, async (pass, m) => {
    let payload; try { payload = await SEC.decryptWithPass(pass, env); } catch (e) { throw Error('Wrong password or damaged file'); }
    if (S.vehicles.length && !confirm('Replace the records on this phone with this backup?')) return;
    const data = SEC.cleanData(payload.data); let n = 0;
    for (const [id, f] of Object.entries(payload.files || {})) { if (!SEC.ID_RE.test(id) || !f || typeof f.b64 !== 'string') continue; m.textContent = `Restoring files ${++n}…`; await FILES.put(id, SEC.b64ToBlob(f.b64, /^[\w.+-]+\/[\w.+-]+$/.test(f.type || '') ? f.type : 'application/octet-stream')); }
    applyData(Object.assign({}, payload.data, data)); save(); closeSheet(); nav.page = 'home'; render(); toast(`Restored with ${plural(n, 'file')}`);
  });
}
function wireSecurityCard(el) {
  const p = SEC.active();
  $('#spin', el).onclick = () => pinSheet(p.lock ? 'Change PIN' : '🔐 Set a PIN', null);
  if ($('#slock', el)) $('#slock', el).onclick = () => lockApp();
  if ($('#salock', el)) $('#salock', el).onchange = e => { S.settings.autoLock = Number(e.target.value); save(); toast('Saved'); };
  if ($('#sunpin', el)) $('#sunpin', el).onclick = async () => { if (sensitivePresent()) return toast('This profile keeps copies of papers, IDs or keys, so the PIN must stay on'); if (!confirm('Remove the PIN? Records and photos on this phone will no longer be encrypted.')) return; await SEC.removePin(S); toast('PIN removed'); render(); };
  $('#sren', el).onclick = () => { const n = prompt('Profile name', p.name); if (!n) return; const ps = SEC.profiles(); ps.find(x => x.id === p.id).name = n.trim().slice(0, 40); SEC.saveProfiles(ps); render(); };
  $$('[data-swp]', el).forEach(b => b.onclick = () => SEC.setActive(b.dataset.swp));
  $('#sadd', el).onclick = () => newProfile();
  $('#sfull', el).onclick = fullBackup;
  $('#srest', el).onclick = restoreBackup;
  $('#squick', el).onclick = () => { download('mygarage-records-' + today() + '.json', JSON.stringify({ format: 'mygarage-v3', saved: new Date().toISOString(), data: coreData() }, null, 1), 'application/json'); S.settings.lastExport = today(); save(); };
  if ($('#slg', el)) $('#slg', el).onclick = () => { try { importLegacy(JSON.parse(localStorage.getItem(LEGACY))); } catch (e) { toast('Could not read earlier records'); } };
  $('#serase', el).onclick = async () => { if (prompt(`Type ERASE to delete the profile "${p.name}", its records, photos and files from this phone`) !== 'ERASE') return; signOut(); await SEC.eraseProfile(p.id); location.reload(); };
  $('#sall', el).onclick = async () => { if (prompt('Type ERASE ALL to delete every MyGarage profile, record, photo, file and cached app data on this phone') !== 'ERASE ALL') return; signOut(); await SEC.eraseEverything(); location.reload(); };
}
