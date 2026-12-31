/* MotaMi by Robotik — search (v4.2). One search box finds:
   • services (all 30 tiles), using everyday Nigerian words as well as the official names
   • quick actions (log fuel, report accident, call Robotik Fix …)
   • your own records (vehicles, plates, papers, services, fuel, drivers, receipts, incidents …)
   Typing mistakes are tolerated (one wrong letter). Voice search where the phone supports it. Works offline. */
const MGS = (() => {
  // everyday words people actually type → service
  const WORDS = {
    vehicles: 'car cars motor jeep suv bus truck add car my cars plate number chassis vin',
    drivers: 'driver drivers chauffeur staff invite driver employ driver',
    checks: 'inspection daily check pre trip pretrip jack wheel spanner fire extinguisher triangle first aid spare tyre towing rope checklist',
    incidents: 'accident crash collision police lastma vio frsc theft stolen hijack robbery fine scratch dent claim knock hit okada',
    fuel: 'petrol pms diesel ago gas cng filling station litres liters fuel consumption top up',
    trips: 'journey travel trip log distance km kilometre mileage odometer',
    maint: 'service servicing oil change repair mechanic brake pads plug filter battery ac aircon gear gearbox engine shock absorber suspension timing belt',
    docs: 'insurance papers particulars vehicle licence license roadworthiness road worthiness proof of ownership hackney permit expiry renew certificate',
    expenses: 'spend spending cost parking toll car wash money expense',
    reminders: 'reminder alert due expiry notification remind',
    reports: 'report summary analytics pdf monthly statement export',
    fix: 'robotik fix ask question workshop quotation quote invoice job card advice chat whatsapp',
    roadside: 'breakdown stranded tow towing flat tyre jumpstart jump start battery dead emergency help 112 sos',
    parts: 'spare parts part tokunbo genuine aftermarket buy parts',
    renew: 'renewal renew papers vehicle licence road worthiness insurance renewal verify plate niid autoreg mvaa third party',
    tyres: 'tyre tyres tire tires vulcanizer vulcaniser rim wheel puncture balancing alignment tyre age dot',
    orders: 'order orders supplier delivery tracking',
    hub: 'book service appointment booking robotik services brake resurfacing 3d alignment',
    wallet: 'papers documents checkpoint show papers police check vehicle wallet',
    ddocs: 'driver licence driver license id card guarantor nin driver documents',
    glovebox: 'receipt receipts manual warranty photos glovebox',
    compliance: 'road legal legal expired valid compliance',
    scan: 'camera ocr snap receipt scan photo',
    intel: 'fuel economy km per litre health running cost intelligence',
    passport: 'service history history sell car resale vehicle passport',
    women: 'ladies women safety tips female woman',
    finder: 'garage mechanic near me nearby workshop near me map find garage',
    info: 'road info trip tips traffic speed limit road safety',
    settings: 'backup restore pin password lock profile dark mode erase install settings',
    warnlights: 'dashboard warning light lights sign signs signal symbol meaning check engine oil light battery light abs airbag red light orange light',
    cloud: 'cloud online backup booking book provider pay payment paystack delivery dispatch complaint privacy review rating buy insurance'
  };
  const ACTIONS = [
    ['⛽', 'Log fuel', 'petrol diesel fill up add fuel', () => openForm('fuel')],
    ['🪪', 'Open my wallet (all papers)', 'wallet my papers all documents', () => go('wallet')],
    ['🚗', 'Switch vehicle', 'change vehicle choose car select car', () => vehicleSwitcher()],
    ['💡', 'Send beta feedback or report a bug', 'feedback bug report problem broken idea suggestion', () => feedbackForm()],
    ['🔧', 'Log a service or repair', 'oil change maintenance add service repair', () => openForm('maint')],
    ['🚗', 'Add a vehicle', 'new car add car', () => openForm('vehicle')],
    ['📄', 'Add insurance or licence paper', 'add papers add insurance add document particulars', () => openForm('doc')],
    ['🧑‍✈️', 'Add a driver', 'new driver add driver', () => openForm('driver')],
    ['🚨', 'Report an accident or incident', 'accident crash police theft report', () => go('svc', 'incidents')],
    ['📋', 'Start a driver check', 'daily inspection check', () => go('svc', 'checks')],
    ['📞', 'Call Robotik Fix', 'phone call workshop contact', () => { location.href = 'tel:' + WS.tel; }],
    ['💬', 'WhatsApp Robotik Fix', 'chat message whatsapp contact', () => window.open(waLink('Hello Robotik Fix'), '_blank', 'noopener')],
    ['🆘', 'Roadside help now', 'breakdown stranded emergency tow', () => go('svc', 'roadside')],
    ['🔁', 'Renew vehicle papers', 'renew licence roadworthiness insurance', () => go('svc', 'renew')],
    ['✅', 'Verify insurance (NIID)', 'check insurance fake insurance niid verify', () => window.open('https://askniid.org/', '_blank', 'noopener')],
    ['📷', 'Scan a receipt', 'camera scan ocr receipt', () => go('svc', 'scan')],
    ['💾', 'Back up my data', 'backup save export', () => go('more', 'settings')],
    ['📅', 'Book a service', 'booking appointment book', () => { nav.ctab = 'book'; go('svc', 'cloud'); }],
  ];
  // records: store → [form type, icon, label fn]
  const REC = {
    vehicles: [null, '🚗', r => `${r.name} ${r.plate || ''} ${r.make || ''} ${r.model || ''} ${r.year || ''}`],
    drivers: ['driver', '🧑‍✈️', r => `${r.name} ${r.phone || ''}`, r => r.name],
    docs: ['doc', '📄', r => `${r.type} ${r.issuer || ''} ${r.ref || ''}`, r => r.type + (r.issuer ? ' · ' + r.issuer : '')],
    maint: ['maint', '🔧', r => `${r.title || ''} ${r.kind || ''} ${r.notes || ''}`, r => r.title || r.kind],
    fuel: ['fuel', '⛽', r => `fuel ${r.station || ''} ${r.litres || ''} litres`],
    trips: ['trip', '🛣️', r => `trip ${r.from || ''} ${r.to || ''}`],
    expenses: ['expense', '💳', r => `${r.category || ''} ${r.notes || ''}`],
    fixdocs: ['fixdoc', '🧾', r => `${r.kind || ''} ${r.ref || ''} ${r.details || ''}`],
    ddocs: ['ddoc', '🔐', r => `${r.type || ''} ${r.number || ''}`],
    glovebox: ['glove', '📁', r => `${r.title || r.name || ''} ${r.category || ''} ${r.notes || ''}`],
    orders: ['order', '📦', r => `${r.item || r.title || ''} ${r.supplier || ''} ${r.status || ''}`],
    garages: ['garage', '📍', r => `${r.name || ''} ${r.area || ''} ${r.service || ''}`],
    incidents: [null, '🚨', r => `${r.type || ''} ${r.location || ''} ${r.desc || ''}`],
    checks: [null, '📋', r => `driver check ${r.date || ''}`],
  };
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9₦ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const words = s => norm(s).split(' ').filter(Boolean);
  function near(a, b) {                       // one wrong, missing or extra letter
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, d = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++d > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return d + (a.length - i) + (b.length - j) <= 1;
  }
  // score one token against a word list: exact 3, prefix 2, typo 1
  function tok(t, ws) {
    let best = 0;
    for (const w of ws) {
      if (w === t) return 3;
      if (w.startsWith(t) && t.length >= 2) best = Math.max(best, 2);
      else if (t.length >= 5 && (near(t, w) || (w.length > t.length && near(t, w.slice(0, t.length))))) best = Math.max(best, 1);
    }
    return best;
  }
  function score(q, title, extra) {
    const qs = words(q); if (!qs.length) return 0;
    const tw = words(title), ew = words(extra); let s = 0;
    for (const t of qs) { const a = tok(t, tw) * 2, b = tok(t, ew); if (!a && !b) return 0; s += Math.max(a, b); }
    if (norm(title).startsWith(norm(q))) s += 4;
    return s;
  }
  function index() {
    const out = [];
    for (const [k, t] of Object.entries(TILE)) out.push({ kind: 'Service', icon: null, tile: k, title: t[2], extra: (SVC_INTRO[k] || '') + ' ' + (WORDS[k] || ''), go: () => openTile(k) });
    if (typeof MGW !== 'undefined') for (const x of MGW.list) out.push({ kind: 'Warning light', icon: '🚦', title: x[3], sub: x[4].slice(0, 70) + '…', extra: x[4] + ' warning light dashboard ' + x[0], go: () => MGW.show(x[0], false) });
    for (const [icon, title, extra, fn] of ACTIONS) out.push({ kind: 'Action', icon, title, extra, go: fn });
    for (const [store, [form, icon, label, short]] of Object.entries(REC)) for (const r of (S[store] || [])) {
      const v = r.vehicleId && V(r.vehicleId);
      const title = store === 'vehicles' ? `${r.name}${r.plate ? ' · ' + r.plate : ''}` : short ? String(short(r) || '') : label(r).replace(/\s+/g, ' ').trim().slice(0, 70);
      out.push({ kind: 'My records', icon, title, sub: [v ? v.name : '', r.date || r.expiry ? fdate(r.date || r.expiry) : ''].filter(Boolean).join(' · '),
        extra: label(r) + ' ' + (v ? v.name + ' ' + (v.plate || '') : '') + ' ' + store,
        go: () => store === 'vehicles' ? go('vehicles', '', r.id) : store === 'incidents' ? go('svc', 'incidents') : store === 'checks' ? go('svc', 'checks') : openForm(form, r) });
    }
    return out;
  }
  function find(q, limit = 30) {
    if (!norm(q)) return [];
    return index().map(it => { const sc = score(q, it.title, it.extra); return Object.assign(it, { s: sc ? sc + (it.kind === 'Action' ? 0.5 : 0) : 0 }); }).filter(it => it.s > 0)
      .sort((a, b) => b.s - a.s).slice(0, limit);
  }
  const POPULAR = ['Accident', 'Vulcanizer', 'Insurance', 'Oil change', 'Fuel', 'Renew papers', 'Driver check', 'Roadside help'];
  function rowHTML(it, i) {
    const MAPI = { '⛽': 'fuel', '🔧': 'wrench', '🚗': 'car', '📄': 'folder', '🧑‍✈️': 'driver', '🚨': 'alert', '📋': 'clip', '📞': 'send', '💬': 'send', '🆘': 'alert', '🔁': 'renew', '✅': 'check', '💳': 'card', '🛣️': 'route', '🧾': 'book', '🔐': 'lock', '📁': 'folder', '📦': 'box', '📍': 'pin', '🪪': 'idcard', '💡': 'sparkle', '🛡️': 'shield' };
    const ic = it.tile ? badge3d(TILE[it.tile][1], TILE[it.tile][3], '') : MAPI[it.icon] ? badge3d(MAPI[it.icon], 'navy', '') : `<span style="font-size:22px;width:38px;text-align:center" aria-hidden="true">${it.icon}</span>`;
    return `<button class="srow" data-i="${i}">${ic}<span class="grow" style="text-align:left"><b>${esc(it.title)}</b>${it.sub || it.tile ? `<br><span class="small muted">${esc(it.sub || SVC_INTRO[it.tile] || '')}</span>` : ''}</span><span class="small muted">${esc(it.kind)}</span></button>`;
  }
  function open(prefill) {
    sheet(`<div class="row" style="gap:8px"><input id="sq" type="search" placeholder="Search services, papers, plates…" autocomplete="off" enterkeyhint="search" style="flex:1;font-size:16px;padding:12px;border-radius:14px;border:2px solid var(--line);background:var(--bg)">${voiceOK() ? '<button class="iconbtn" id="smic" aria-label="Search by voice" style="background:var(--or,#f26b1d)">🎤</button>' : ''}</div><div id="sres" style="margin-top:10px;min-height:50vh"></div>`, el => {
      const inp = $('#sq', el), res = $('#sres', el);
      const draw = () => {
        const q = inp.value, items = find(q);
        if (!norm(q)) {
          const recent = (S.ui.searches || []).slice(0, 5);
          res.innerHTML = `${recent.length ? `<div class="small muted">Recent</div><div class="row wrap" style="margin:6px 0 12px">${recent.map(r => `<button class="chip c-blue" data-q="${esc(r)}">${esc(r)}</button>`).join('')}</div>` : ''}<div class="small muted">Popular</div><div class="row wrap" style="margin-top:6px">${POPULAR.map(r => `<button class="chip" data-q="${esc(r)}">${esc(r)}</button>`).join('')}</div>`;
          $$('[data-q]', res).forEach(b => b.onclick = () => { inp.value = b.dataset.q; draw(); });
          return;
        }
        res.innerHTML = items.length ? items.map(rowHTML).join('') : `<div class="empty"><b>🔍</b>Nothing found for “${esc(q)}”.<div style="margin-top:10px"><button class="btn wa sm" id="sask">Ask Robotik Fix on WhatsApp</button></div></div>`;
        $$('.srow', res).forEach(b => b.onclick = () => { remember(q); closeSheet(); items[b.dataset.i].go(); });
        if ($('#sask', res)) $('#sask', res).onclick = () => window.open(waLink('Hello Robotik Fix, I need help with: ' + q), '_blank', 'noopener');
      };
      inp.oninput = draw;
      inp.onkeydown = e => { if (e.key === 'Enter') { const it = find(inp.value)[0]; if (it) { remember(inp.value); closeSheet(); it.go(); } } };
      if ($('#smic', el)) $('#smic', el).onclick = () => listen(t => { inp.value = t; draw(); });
      if (prefill) inp.value = prefill;
      draw(); setTimeout(() => inp.focus(), 50);
    });
  }
  function remember(q) { q = String(q).trim().slice(0, 40); if (!q) return; S.ui.searches = [q].concat((S.ui.searches || []).filter(x => x.toLowerCase() !== q.toLowerCase())).slice(0, 8); save(); }
  const voiceOK = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  function listen(cb) {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition; if (!R) return;
    if (!S.settings.micOkAt) {   // say once where the voice goes, before the microphone is used
      if (!confirm("Voice search sends what you say to your browser's speech service (Google on Android and Chrome, Apple on iPhone) to turn it into text. Robotik Fix does not keep the recording. Go ahead?")) return;
      S.settings.micOkAt = new Date().toISOString(); save();
    }
    const r = new R(); r.lang = 'en-NG'; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = e => cb(e.results[0][0].transcript); r.onerror = () => toast('Could not hear that — please type instead'); r.start(); toast('Listening…');
  }
  const BAR = `<button class="sbar noprint" id="sbar" type="button"><span style="color:var(--muted);display:flex"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></span><span class="grow" style="text-align:left">Search services, papers, plates…</span></button>`;
  function wire(view) { const b = $('#sbar', view); if (b) b.onclick = () => open(); }
  // put the search bar on Home and All services; magnifier in the header (nothing removed)
  const _home = renderHome, _more = renderMore;
  renderHome = function (view) { _home(view); const h = $('.hello', view); h ? h.insertAdjacentHTML('afterend', BAR) : view.insertAdjacentHTML('afterbegin', BAR); wire(view); };      // eslint-disable-line no-global-assign
  renderMore = function (view) { _more(view); if (!nav.sub) { const h = view.querySelector('h2'); h ? h.insertAdjacentHTML('afterend', BAR) : view.insertAdjacentHTML('afterbegin', BAR); wire(view); } };   // eslint-disable-line no-global-assign
  const css = document.createElement('style');
  css.textContent = `.sbar{display:flex;gap:10px;align-items:center;width:100%;margin:0 0 12px;min-height:46px;padding:0 14px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--muted);font-size:14px;cursor:pointer;font-family:inherit}
    .srow{display:flex;gap:10px;align-items:center;width:100%;padding:9px 6px;border:0;border-bottom:1px solid var(--line);background:none;color:var(--ink);cursor:pointer;font-size:14px}.srow:active{background:var(--bg)}.srow .rf3d{width:38px;height:38px;border-radius:12px}`;
  document.head.appendChild(css);
  const hb = document.createElement('button'); hb.className = 'iconbtn'; hb.id = 'sbtn'; hb.setAttribute('aria-label', 'Search'); hb.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'; hb.onclick = () => open();
  const bell = document.getElementById('bell'); if (bell) bell.parentNode.insertBefore(hb, bell);
  if (!SEC.st.locked && S.vehicles.length && (nav.page === 'home' || nav.page === 'more')) render();
  return { open, find, score };
})();
