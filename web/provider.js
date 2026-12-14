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
  const pick = k => { P.tab = k; tabs($('#tb'), [['profile', 'Documents'], ['services', 'Services & prices'], ['bookings', 'Bookings'], ['quotes', 'Quotations']], k, pick); ({ profile: docsTab, services: svcTab, bookings: bookTab, quotes: quoteTab })[k]($('#body')).catch(e => $('#body').innerHTML = `<div class="card">${esc(e.message)}</div>`); };
  pick(P.tab);
}
function applyForm(app) {
  app.innerHTML = `<div class="card" style="max-width:620px;margin:auto"><h2 style="margin-top:0">Apply to be listed</h2><p class="small muted">After you apply, upload your CAC certificate or a valid ID. Robotik Fix checks it before you appear on the public portal.</p>
  <form id="af"><label>Business name<input name="n" required minlength="2" maxlength="100"></label><label>Category<select name="c">${CATS.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>
  <label>Area<input name="a" required maxlength="60" placeholder="e.g. Ikate, Lekki"></label><label>Address<input name="ad" required maxlength="200"></label>
  <label>Phone<input name="p" required inputmode="tel"></label><label>WhatsApp (if different)<input name="w" inputmode="tel"></label><label>Email<input name="e" type="email"></label>
  <label>CAC number (if registered)<input name="cac" maxlength="30"></label><label>Services you offer<textarea name="s" maxlength="1000"></textarea></label><button class="or">Submit application</button></form></div>`;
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
boot().catch(e => $('#app').innerHTML = `<div class="card">${esc(e.message)}</div>`);
