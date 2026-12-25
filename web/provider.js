/* Provider dashboard: apply, upload verification documents, services & prices, bookings, quotations. */
const P = { me: null, tab: 'profile' };
async function boot() {
  const app = $('#app');
  if (!SES.token) return signInForm(app, 'Provider sign in', true, boot);
  $('#who').innerHTML = `${esc(SES.email)} <button class="sm" id="so">Sign out</button>`; $('#so').onclick = signOut;
  const mine = await rest('mg_providers?select=*&order=created_at.desc');
  const mem = await rest('mg_provider_members?select=provider_id&user_id=eq.' + SES.uid);
  P.me = (mine || []).find(p => (mem || []).some(m => m.provider_id === p.id)) || null;
  if (!P.me) return applyForm(app);
  app.innerHTML = `<div class="card row between"><span><b>${esc(P.me.name)}</b><br><span class="small muted">${esc(P.me.category)} · ${esc(P.me.area || '')}</span></span>${chip(P.me.status, P.me.status === 'verified' ? 'green' : ['rejected', 'suspended'].includes(P.me.status) ? 'red' : 'amber')}</div>
    ${P.me.status_reason ? `<div class="card small">Robotik Fix note: ${esc(P.me.status_reason)}</div>` : ''}<div class="tabs" id="tb"></div><div id="body"></div>`;
  const pick = k => { P.tab = k; tabs($('#tb'), [['profile', 'Documents'], ['lic', 'Licences'], ['services', 'Services & prices'], ['bookings', 'Bookings'], ['quotes', 'Quotations'], ['money', 'Earnings & payouts'], ['rev', 'Reviews & complaints']], k, pick); ({ profile: docsTab, lic: licTab, services: svcTab, bookings: bookTab, quotes: quoteTab, money: moneyTab, rev: revTab })[k]($('#body')).catch(e => $('#body').innerHTML = `<div class="card">${esc(e.message)}</div>`); };
  pick(P.tab);
}
function applyForm(app) {
  app.innerHTML = `<div class="card" style="max-width:620px;margin:auto"><h2 style="margin-top:0">Apply to be listed</h2><p class="small muted">After you apply, upload your CAC certificate or a valid ID. Robotik Fix checks it before you appear on the public portal.</p>
  <form id="af"><label>Business name<input name="n" required minlength="2" maxlength="100"></label><label>Category<select name="c">${CATS.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>
  <label>Area<input name="a" required maxlength="60" placeholder="e.g. Ikate, Lekki"></label><label>Address<input name="ad" required maxlength="200"></label>
  <label>Phone<input name="p" required inputmode="tel"></label><label>WhatsApp (if different)<input name="w" inputmode="tel"></label><label>Email<input name="e" type="email"></label>
  <label>CAC number (if registered)<input name="cac" maxlength="30"></label><label>Services you offer<textarea name="s" maxlength="1000"></textarea></label><p class="small muted">We use these details and your documents to check your business and, if you are approved, to list your business name, category, area and phone on the public page. By applying you accept the <a href="https://app.robotikfix.com/legal/terms.html">Terms of use</a>. <a href="privacy.html">Privacy notice</a></p><button class="or">Submit application</button></form></div>`;
  $('#af').onsubmit = async e => { e.preventDefault(); const f = e.target;
    try { await rpc('mg_apply_provider', { p_name: f.n.value.trim(), p_category: f.c.value, p_area: f.a.value.trim(), p_address: f.ad.value.trim(), p_phone: intl(f.p.value), p_whatsapp: f.w.value ? intl(f.w.value) : null, p_email: f.e.value || null, p_services: f.s.value || null, p_cac: f.cac.value || null }); toast('Application received'); boot(); } catch (x) { toast(x.message); } };
}
async function docsTab(el) {
  const docs = await rest('mg_provider_docs?select=*&provider_id=eq.' + P.me.id + '&order=created_at.desc');
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">Verification documents</h3><form id="df" class="row"><select name="k" style="flex:1"><option>CAC certificate</option><option>Owner ID</option><option>Trade licence</option><option>Shop photo</option><option>Other</option></select><input name="f" type="file" accept="application/pdf,image/*" required style="flex:2"><button class="or">Upload</button></form>
    <table><tr><th>Document</th><th>Uploaded</th><th></th></tr>${(docs || []).map(d => `<tr><td>${esc(d.kind)}</td><td>${when(d.created_at)}</td><td><button class="ghost sm" data-o="${esc(d.storage_path)}">Open</button></td></tr>`).join('')}</table></div>`;
  $('#df').onsubmit = async e => { e.preventDefault(); const f = e.target.f.files[0]; if (!f) return; if (f.size > 10e6) return toast('Max 10 MB');
    const path = `${P.me.id}/${Date.now()}-${f.name.replace(/[^\w.-]/g, '_').slice(-60)}`;
    try { await upload('mg-provider', path, f); await rest('mg_provider_docs', 'POST', { provider_id: P.me.id, kind: e.target.k.value, storage_path: path }); toast('Uploaded'); docsTab(el); } catch (x) { toast(x.message); } };
  $$('[data-o]', el).forEach(b => b.onclick = async () => window.open(await fileLink('mg-provider', b.dataset.o), '_blank', 'noopener'));
}
async function svcTab(el) {
  const s = await rest('mg_services_catalog?select=*&provider_id=eq.' + P.me.id + '&order=name');
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">Services & prices</h3><p class="small muted">Shown on the public portal once you are verified.</p><form id="sf" class="row"><input name="n" placeholder="Service" required style="flex:2"><input name="p" type="number" min="0" step="0.01" placeholder="Price ₦ (blank = quote)" style="flex:1"><input name="d" type="number" min="5" max="1440" placeholder="Minutes" style="flex:1"><button class="or">Add</button></form>
    <table><tr><th>Service</th><th>Price</th><th>Minutes</th><th></th></tr>${(s || []).map(x => `<tr><td>${esc(x.name)}</td><td>${x.price != null ? money(x.price) : 'Quote'}</td><td>${x.duration_min || ''}</td><td><button class="ghost sm" data-t="${x.id}" data-a="${x.active ? 0 : 1}">${x.active ? 'Hide' : 'Show'}</button></td></tr>`).join('')}</table></div>`;
  $('#sf').onsubmit = async e => { e.preventDefault(); const f = e.target; try { await rest('mg_services_catalog', 'POST', { provider_id: P.me.id, name: f.n.value.trim(), price: f.p.value === '' ? null : Number(f.p.value), duration_min: f.d.value ? Number(f.d.value) : null }); svcTab(el); } catch (x) { toast(x.message); } };
  $$('[data-t]', el).forEach(b => b.onclick = async () => { await rest('mg_services_catalog?id=eq.' + b.dataset.t, 'PATCH', { active: b.dataset.a === '1' }); svcTab(el); });
}
const NEXT = { Requested: ['Confirmed', 'Cancelled'], Confirmed: ['In progress', 'No-show', 'Cancelled'], 'In progress': ['Completed'] };
async function bookTab(el) {
  const b = await rest('mg_bookings?select=*&provider_id=eq.' + P.me.id + '&order=slot_at.desc&limit=100');
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">Bookings</h3><table><tr><th>When</th><th>Vehicle</th><th>Notes</th><th>Status</th><th></th></tr>${(b || []).map(x => `<tr><td>${when(x.slot_at)}</td><td>${esc([x.vehicle.make, x.vehicle.model, x.vehicle.plate].filter(Boolean).join(' '))}</td><td class="small">${esc(x.notes || '')}</td><td>${chip(x.status, x.status === 'Completed' ? 'green' : x.status === 'Cancelled' ? 'red' : 'amber')}</td>
    <td>${(NEXT[x.status] || []).map(s => `<button class="sm ${s === 'Cancelled' || s === 'No-show' ? 'ghost' : ''}" data-b="${x.id}" data-s="${s}">${s}</button>`).join(' ')} <button class="sm ghost" data-q="${x.id}" data-o="${x.owner}">Quote</button></td></tr>`).join('')}</table></div>`;
  $$('[data-s]', el).forEach(btn => btn.onclick = async () => { try { await rpc('mg_booking_set', { p_booking: btn.dataset.b, p_status: btn.dataset.s }); bookTab(el); } catch (x) { toast(x.message); } });
  $$('[data-q]', el).forEach(btn => btn.onclick = () => { P.quoteFor = { booking: btn.dataset.q, owner: btn.dataset.o }; P.tab = 'quotes'; boot(); });
}
async function quoteTab(el) {
  const q = await rest('mg_quotations?select=*&provider_id=eq.' + P.me.id + '&order=created_at.desc&limit=100');
  const f = P.quoteFor;
  el.innerHTML = `${f ? `<div class="card"><h3 style="margin-top:0">New quotation</h3><p class="small muted">Totals and 7.5% VAT are calculated by the server. Sending locks the quotation and notifies the customer on WhatsApp with Accept/Decline buttons.</p>
    <div id="lines"></div><button class="ghost sm" id="add">+ Line</button><label>Valid until<input id="vu" type="date" value="${new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)}"></label><div class="row"><button class="or" id="save">Save draft</button></div></div>` : ''}
    <div class="card"><h3 style="margin-top:0">Quotations</h3><table><tr><th>Created</th><th>Items</th><th>Total</th><th>Status</th><th></th></tr>${(q || []).map(x => `<tr><td>${when(x.created_at)}</td><td class="small">${x.items.map(i => esc(i.desc) + ' ×' + i.qty).join('<br>')}</td><td>${money(x.total)}</td><td>${chip(x.status, x.status === 'Paid' ? 'green' : x.status === 'Accepted' ? 'blue' : ['Declined', 'Expired'].includes(x.status) ? 'red' : 'amber')}</td><td>${x.status === 'Draft' ? `<button class="sm" data-send="${x.id}">Send</button>` : ''}</td></tr>`).join('')}</table></div>`;
  if (f) {
    const line = () => { const d = document.createElement('div'); d.className = 'row'; d.innerHTML = '<input placeholder="Description" class="ds" style="flex:3"><input type="number" min="0.01" step="0.01" value="1" class="qt" style="flex:1"><input type="number" min="0" step="0.01" placeholder="Unit ₦" class="up" style="flex:1">'; $('#lines').appendChild(d); };
    line(); $('#add').onclick = line;
    $('#save').onclick = async () => { const items = $$('#lines .row').map(r => ({ desc: $('.ds', r).value.trim(), qty: Number($('.qt', r).value), unit: Number($('.up', r).value) })).filter(i => i.desc);
      try { await rest('mg_quotations', 'POST', { provider_id: P.me.id, owner: f.owner, booking_id: f.booking, items, valid_until: $('#vu').value }); P.quoteFor = null; quoteTab(el); toast('Draft saved — press Send when ready'); } catch (x) { toast(x.message); } };
  }
  $$('[data-send]', el).forEach(b => b.onclick = async () => { if (!confirm('Send this quotation? It cannot be edited afterwards.')) return; try { await rpc('mg_quote_send', { p_quote: b.dataset.send }); quoteTab(el); } catch (x) { toast(x.message); } });
}
async function licTab(el) {
  const [req, lic] = await Promise.all([rest('mg_licence_requirements?select=*&category=eq.' + encodeURIComponent(P.me.category)), rest('mg_provider_licences?select=*&provider_id=eq.' + P.me.id + '&order=created_at.desc')]);
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">Licences for ${esc(P.me.category)}</h3>${req.map(r => `<p class="small">${r.required ? '<b>Required</b>' : 'Recommended'}: ${esc(r.licence_type)} — ${esc(r.issuer)}${r.note ? ' · ' + esc(r.note) : ''}</p>`).join('') || '<p class="small">No special licence for this category (CAC or ID is enough).</p>'}
    <p class="small muted">Robotik Fix checks each licence. An expired required licence hides your listing until you upload the renewal.</p>
    <form id="lf2"><label>Licence<select name="t">${req.map(r => `<option>${esc(r.licence_type)}</option>`).join('')}<option value="__other">Other accreditation</option></select></label><input name="o" placeholder="Other: licence name" style="display:none">
      <div class="row"><input name="n" placeholder="Licence number" required><input name="i" placeholder="Issued by" required></div><div class="row"><label>Issued<input name="d1" type="date"></label><label>Expires<input name="d2" type="date"></label></div>
      <input name="f" type="file" accept="application/pdf,image/*" required><button class="or">Upload for checking</button></form></div>
    <div class="card"><table><tr><th>Licence</th><th>Number</th><th>Expires</th><th>Status</th></tr>${lic.map(l => `<tr><td>${esc(l.licence_type)}</td><td>${esc(l.licence_number)}</td><td>${esc(l.expires_on || '')}</td><td>${chip(l.status, l.status === 'verified' ? 'green' : l.status === 'pending' ? 'amber' : 'red')}${l.status_reason ? '<br><span class="small">' + esc(l.status_reason) + '</span>' : ''}</td></tr>`).join('')}</table></div>`;
  const f = $('#lf2'); f.t.onchange = () => f.o.style.display = f.t.value === '__other' ? '' : 'none';
  if (req.length) f.i.value = req[0].issuer.split(' (')[0];
  f.onsubmit = async e => { e.preventDefault(); const file = f.f.files[0]; if (file.size > 10e6) return toast('Max 10 MB');
    const path = `${P.me.id}/lic-${Date.now()}-${file.name.replace(/[^\w.-]/g, '_').slice(-50)}`;
    try { await upload('mg-provider', path, file); await rest('mg_provider_licences', 'POST', { provider_id: P.me.id, licence_type: f.t.value === '__other' ? f.o.value : f.t.value, licence_number: f.n.value, issuer: f.i.value, issued_on: f.d1.value || null, expires_on: f.d2.value || null, storage_path: path }); toast('Uploaded — Robotik Fix will check it'); licTab(el); } catch (x) { toast(x.message); } };
}
async function moneyTab(el) {
  const [earn, outs, acc, avail] = await Promise.all([rest('mg_earnings?select=*&provider_id=eq.' + P.me.id + '&order=created_at.desc&limit=200'), rest('mg_payouts?select=*&provider_id=eq.' + P.me.id + '&order=created_at.desc'), rest('mg_payout_accounts?select=bank_name,account_name,account_number,approved_at&provider_id=eq.' + P.me.id), rpc('mg_provider_available', { p_provider: P.me.id })]);
  const a = acc[0];
  el.innerHTML = `<div class="kpi"><div>Available now<b>${money(avail / 100)}</b></div><div>Total earned (net)<b>${money(earn.reduce((s, e) => s + e.net_kobo, 0) / 100)}</b></div><div>Robotik commission<b>${money(earn.reduce((s, e) => s + e.commission_kobo, 0) / 100)}</b></div><div>Paid out<b>${money(outs.filter(o => o.status === 'paid').reduce((s, o) => s + o.amount_kobo, 0) / 100)}</b></div></div>
    <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Payout account</h3>${a ? `<p>${esc(a.bank_name)} · ${esc(a.account_name)} · ••••${esc(a.account_number.slice(-4))} ✅</p>` : '<p class="small">No approved account yet.</p>'}
      <form id="paf"><div class="row"><input name="b" placeholder="Bank" required><input name="n" placeholder="Account name (as on CAC)" required><input name="a" placeholder="10-digit account number" pattern="[0-9]{10}" required></div><button class="or">${a ? 'Change account' : 'Add account'} (Robotik Fix approves)</button></form></div>
    <div class="card"><h3 style="margin-top:0">Statement</h3><p class="small muted">Each job: what the customer paid, Robotik commission (on the price before VAT), your share. Earnings are held for a few days and while a complaint is open.</p><table><tr><th>Date</th><th>Type</th><th>Paid</th><th>Commission</th><th>Your share</th><th>Status</th></tr>
      ${earn.map(e => `<tr><td>${when(e.created_at)}</td><td>${e.kind === 'sale' ? 'Job' : 'Refund'}</td><td>${money(e.gross_kobo / 100)}</td><td>${money(e.commission_kobo / 100)} (${e.rate_pct}%)</td><td>${money(e.net_kobo / 100)}</td><td>${e.payout_id ? 'paid out' : new Date(e.available_at) > new Date() ? 'held until ' + when(e.available_at) : 'available'}</td></tr>`).join('')}</table></div>
    <div class="card"><h3 style="margin-top:0">Payouts</h3><table>${outs.map(o => `<tr><td>${when(o.created_at)}</td><td>${money(o.amount_kobo / 100)}</td><td>${chip(o.status, o.status === 'paid' ? 'green' : 'amber')}</td><td class="small">${esc(o.bank_reference || '')}</td></tr>`).join('')}</table></div>`;
  $('#paf').onsubmit = async e => { e.preventDefault(); const f = e.target; try { await rpc('mg_set_payout_account', { p_provider: P.me.id, p_bank: f.b.value, p_name: f.n.value, p_number: f.a.value }); toast('Sent to Robotik Fix for approval'); moneyTab(el); } catch (x) { toast(x.message); } };
}
async function revTab(el) {
  const [rv, cp] = await Promise.all([rest('mg_reviews?select=*&provider_id=eq.' + P.me.id + '&order=created_at.desc'), rest('mg_complaints?select=*,mg_complaint_messages(role,body,at)&provider_id=eq.' + P.me.id + '&order=created_at.desc')]);
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">Complaints</h3>${cp.map(c => `<div style="border-top:1px solid var(--line);padding:8px 0"><div class="row between"><b>${esc(c.category)}</b>${chip(c.status, c.status === 'resolved' ? 'green' : 'amber')}</div>${(c.mg_complaint_messages || []).sort((a, b) => a.at.localeCompare(b.at)).map(m => `<p class="small"><b>${esc(m.role)}:</b> ${esc(m.body)}</p>`).join('')}
      ${['open', 'in_review', 'escalated'].includes(c.status) ? `<form class="row" data-cm="${c.id}"><input name="m" placeholder="Your answer" style="flex:3"><button class="sm">Send</button></form>` : `<p class="small"><b>Outcome:</b> ${esc(c.resolution || '')}</p>`}</div>`).join('') || '<p class="small muted">No complaints.</p>'}</div>
    <div class="card"><h3 style="margin-top:0">Reviews</h3>${rv.map(r => `<div style="border-top:1px solid var(--line);padding:8px 0"><b>${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</b> <span class="small muted">${when(r.created_at)}${r.status === 'hidden' ? ' · hidden' : ''}</span><p class="small">${esc(r.body || '')}</p>${r.provider_reply ? `<p class="small"><b>Your reply:</b> ${esc(r.provider_reply)}</p>` : `<form class="row" data-rr="${r.id}"><input name="m" placeholder="Reply publicly (once)" style="flex:3"><button class="sm">Reply</button></form>`}</div>`).join('') || '<p class="small muted">No reviews yet.</p>'}</div>`;
  $$('[data-cm]', el).forEach(f => f.onsubmit = async e => { e.preventDefault(); try { await rpc('mg_complaint_message', { p_complaint: f.dataset.cm, p_body: f.m.value, p_internal: false }); revTab(el); } catch (x) { toast(x.message); } });
  $$('[data-rr]', el).forEach(f => f.onsubmit = async e => { e.preventDefault(); try { await rpc('mg_review_reply', { p_review: f.dataset.rr, p_reply: f.m.value }); revTab(el); } catch (x) { toast(x.message); } });
}
boot().catch(e => $('#app').innerHTML = `<div class="card">${esc(e.message)}</div>`);
