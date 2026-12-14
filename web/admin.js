/* Robotik Fix control centre: staff (renewals, dispatch, providers, registry audit, WhatsApp, payments, bookings)
   and riders (my deliveries, proof of delivery). Every action is checked again by the database. */
const A = { staff: false, rider: false, tab: '' };
async function boot() {
  const app = $('#app');
  if (!SES.token) return signInForm(app, 'Staff / rider sign in', false, boot);
  $('#who').innerHTML = `${esc(SES.email)} <button class="sm" id="so">Sign out</button>`; $('#so').onclick = signOut;
  A.staff = await rpc('mg_is_staff').catch(() => false);
  A.rider = !!((await rest('mg_riders?select=user_id&user_id=eq.' + SES.uid)) || []).length;
  if (!A.staff && !A.rider) { app.innerHTML = '<div class="card">This account is not Robotik Fix staff or a rider. Ask an administrator to add it.</div>'; return; }
  const T = (A.staff ? [['home', 'Overview'], ['ren', 'Renewals'], ['disp', 'Dispatch'], ['prov', 'Providers'], ['pay', 'Payments'], ['book', 'Bookings'], ['reg', 'Registry & audit'], ['wa', 'WhatsApp']] : []).concat(A.rider ? [['ride', 'My deliveries']] : []);
  A.tab = A.tab || T[0][0];
  app.innerHTML = '<div class="tabs" id="tb"></div><div id="body"></div>';
  const pick = k => { A.tab = k; tabs($('#tb'), T, k, pick); const b = $('#body'); b.innerHTML = '<p class="muted">Loading…</p>';
    ({ home, ren, disp, prov, pay, book, reg, wa, ride })[k](b).catch(e => b.innerHTML = `<div class="card">⚠️ ${esc(e.message)}</div>`); };
  pick(A.tab);
}
const st = (s, good, bad) => chip(s, good.includes(s) ? 'green' : bad.includes(s) ? 'red' : 'amber');
async function home(el) {
  const [r, d, p, o, rc] = await Promise.all([rest('rc_requests?select=status'), rest('mg_deliveries?select=status'), rest('mg_providers?select=status'), rest('mg_notification_outbox?select=status&created_at=gte.' + new Date(Date.now() - 7 * 864e5).toISOString()), rest('mg_reconciliation?select=recon_status,amount_kobo,refunded_kobo,status')]);
  const n = (a, f) => (a || []).filter(f).length;
  const paid = (rc || []).filter(x => ['success', 'refunded', 'partially_refunded'].includes(x.status)).reduce((s, x) => s + x.amount_kobo - x.refunded_kobo, 0) / 100;
  el.innerHTML = `<div class="kpi"><div>Renewals open<b>${n(r, x => !['Delivered', 'Cancelled'].includes(x.status))}</b></div><div>Awaiting quote<b>${n(r, x => x.status === 'Requested')}</b></div><div>Deliveries active<b>${n(d, x => !['Delivered', 'Cancelled', 'Returned'].includes(x.status))}</b></div>
    <div>Providers to verify<b>${n(p, x => x.status === 'pending')}</b></div><div>WhatsApp sent (7 d)<b>${n(o, x => ['sent', 'delivered', 'read'].includes(x.status))}</b></div><div>WhatsApp failed (7 d)<b>${n(o, x => x.status === 'failed')}</b></div>
    <div>Net collected<b>${money(paid)}</b></div><div>Reconciliation issues<b>${n(rc, x => ['missing_settlement', 'amount_mismatch', 'settled_but_not_success'].includes(x.recon_status))}</b></div></div>`;
}
async function ren(el) {
  const rows = await rest('rc_requests?select=*&order=created_at.desc&limit=200');
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">Renewals</h3><p class="small muted">Paid is set only by a verified Paystack payment or a recorded cash/transfer receipt — it cannot be typed.</p><table><tr><th>Created</th><th>Vehicle</th><th>Items</th><th>Status</th><th>Amount</th><th></th></tr>
    ${(rows || []).map(x => `<tr><td>${when(x.created_at)}</td><td>${esc([x.vehicle.make, x.vehicle.model, x.vehicle.plate].filter(Boolean).join(' '))}</td><td class="small">${esc((x.items || []).join(', '))}</td><td>${st(x.status, ['Delivered', 'Paid'], ['Cancelled'])}</td><td>${x.amount != null ? money(x.amount) : ''}</td><td>
      ${x.status === 'Requested' ? `<button class="sm" data-q="${x.id}">Quote</button>` : ''}${x.status === 'Quoted' ? `<button class="sm ghost" data-cash="${x.id}">Record cash/transfer</button>` : ''}
      ${{ Paid: 'In progress', 'In progress': 'Ready', Ready: 'Delivered' }[x.status] ? `<button class="sm" data-s="${x.id}" data-v="${{ Paid: 'In progress', 'In progress': 'Ready', Ready: 'Delivered' }[x.status]}">→ ${{ Paid: 'In progress', 'In progress': 'Ready', Ready: 'Delivered' }[x.status]}</button>` : ''}
      ${['Requested', 'Quoted'].includes(x.status) ? `<button class="sm ghost" data-s="${x.id}" data-v="Cancelled">Cancel</button>` : ''}</td></tr>`).join('')}</table></div>`;
  const ev = async (id, body) => { try { await rest('rc_events', 'POST', Object.assign({ request_id: id }, body)); ren(el); } catch (e) { toast(e.message); } };
  $$('[data-q]', el).forEach(b => b.onclick = () => { const a = Number(prompt('Total amount for this renewal (₦):')); if (a > 0) ev(b.dataset.q, { status: 'Quoted', amount: a }); });
  $$('[data-s]', el).forEach(b => b.onclick = () => { const note = prompt(`Note for "${b.dataset.v}" (optional):`) || null; ev(b.dataset.s, { status: b.dataset.v, note }); });
  $$('[data-cash]', el).forEach(b => b.onclick = async () => { const how = prompt('cash or transfer?', 'cash'); const rec = prompt('Receipt / transfer reference:'); if (!how || !rec) return; try { await rpc('mg_record_offline_payment', { p_quote: null, p_renewal: b.dataset.cash, p_gateway: how.trim().toLowerCase(), p_receipt: rec.trim() }); ren(el); } catch (e) { toast(e.message); } });
}
async function disp(el) {
  const [d, riders] = await Promise.all([rest('mg_deliveries?select=*,mg_delivery_events(status,at,note)&order=created_at.desc&limit=200'), rest('mg_riders?select=user_id,name,active')]);
  const rname = id => (riders.find(r => r.user_id === id) || {}).name || '—';
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">Dispatch</h3><table><tr><th>Requested</th><th>Item</th><th>To</th><th>Rider</th><th>Status</th><th></th></tr>
    ${(d || []).map(x => `<tr><td>${when(x.created_at)}</td><td>${esc(x.description)}</td><td class="small">${esc(x.recipient_name)}<br>${esc(x.address)}${x.area ? ' (' + esc(x.area) + ')' : ''}</td><td>${esc(rname(x.rider_id))}</td><td>${st(x.status, ['Delivered'], ['Failed', 'Cancelled', 'Returned'])}${x.pod_name ? `<br><span class="small">POD: ${esc(x.pod_name)} <a href="#" data-pod="${esc(x.pod_photo_path)}">photo</a></span>` : ''}</td>
      <td>${['Pending', 'Failed'].includes(x.status) ? `<select data-r="${x.id}"><option value="">Assign rider…</option>${riders.filter(r => r.active).map(r => `<option value="${r.user_id}">${esc(r.name)}</option>`).join('')}</select>` : ''}
      ${x.status === 'Failed' ? `<button class="sm ghost" data-a="${x.id}" data-v="return">Returned</button>` : ''}${['Pending', 'Assigned'].includes(x.status) ? `<button class="sm ghost" data-a="${x.id}" data-v="cancel">Cancel</button>` : ''}${x.status === 'Assigned' ? `<button class="sm ghost" data-a="${x.id}" data-v="unassign">Unassign</button>` : ''}</td></tr>`).join('')}</table></div>`;
  $$('[data-r]', el).forEach(s => s.onchange = async () => { if (!s.value) return; try { await rpc('mg_dispatch', { p_delivery: s.dataset.r, p_action: 'assign', p_rider: s.value, p_note: null }); disp(el); } catch (e) { toast(e.message); } });
  $$('[data-a]', el).forEach(b => b.onclick = async () => { const note = prompt('Note (reason):') || null; try { await rpc('mg_dispatch', { p_delivery: b.dataset.a, p_action: b.dataset.v, p_rider: null, p_note: note }); disp(el); } catch (e) { toast(e.message); } });
  $$('[data-pod]', el).forEach(a => a.onclick = async e => { e.preventDefault(); window.open(await fileLink('mg-pod', a.dataset.pod), '_blank', 'noopener'); });
}
async function ride(el) {
  const d = await rest('mg_deliveries?select=*&rider_id=eq.' + SES.uid + '&status=in.(Assigned,Picked up,In transit)&order=created_at');
  el.innerHTML = (d || []).map(x => `<div class="card"><div class="row between"><b>${esc(x.description)}</b>${chip(x.status, 'amber')}</div><p class="small">${esc(x.recipient_name)} · <a href="tel:+${esc(x.recipient_phone)}">+${esc(x.recipient_phone)}</a><br>${esc(x.address)}</p>
    ${x.status === 'Assigned' ? `<button data-u="${x.id}" data-v="Picked up">Picked up</button>` : ''}${x.status === 'Picked up' ? `<button data-u="${x.id}" data-v="In transit">Start trip (sends code to receiver)</button>` : ''}
    ${x.status === 'In transit' ? `<form data-c="${x.id}"><label>Code from receiver<input name="code" inputmode="numeric" pattern="[0-9]{6}" required></label><label>Receiver's name<input name="n" required maxlength="80"></label><label>Photo of handover<input name="ph" type="file" accept="image/*" capture="environment" required></label><button class="or">Confirm delivery</button> <button type="button" class="ghost" data-u="${x.id}" data-v="Failed">Could not deliver</button></form>` : ''}</div>`).join('') || '<div class="card">No deliveries assigned to you.</div>';
  const gps = () => new Promise(res => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => res([p.coords.latitude, p.coords.longitude]), () => res([null, null]), { timeout: 8000 }) : res([null, null]));
  $$('[data-u]', el).forEach(b => b.onclick = async () => { const note = b.dataset.v === 'Failed' ? prompt('Why could it not be delivered?') : null; if (b.dataset.v === 'Failed' && !note) return; const [lat, lng] = await gps();
    try { await rpc('mg_rider_update', { p_delivery: b.dataset.u, p_status: b.dataset.v, p_note: note, p_lat: lat, p_lng: lng }); ride(el); } catch (e) { toast(e.message); } });
  $$('[data-c]', el).forEach(f => f.onsubmit = async e => { e.preventDefault(); const file = f.ph.files[0]; const [lat, lng] = await gps();
    const path = `${f.dataset.c}/pod-${Date.now()}.${(file.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg')}`;
    try { await upload('mg-pod', path, file); const ok = await rpc('mg_confirm_delivery', { p_delivery: f.dataset.c, p_code: f.code.value, p_pod_name: f.n.value.trim(), p_photo_path: path, p_signature_path: null, p_lat: lat, p_lng: lng });
      toast(ok ? '✅ Delivered' : 'Wrong code — ask the receiver to check WhatsApp'); ride(el); } catch (x) { toast(x.message); } });
}
async function prov(el) {
  const [p, docs] = await Promise.all([rest('mg_providers?select=*&order=created_at.desc'), rest('mg_provider_docs?select=*')]);
  el.innerHTML = (p || []).map(x => `<div class="card"><div class="row between"><b>${esc(x.name)}</b>${st(x.status, ['verified'], ['rejected', 'suspended'])}</div><div class="small muted">${esc(x.category)} · ${esc(x.area)} · ${esc(x.address)} · +${esc(x.phone)}${x.cac_number ? ' · CAC ' + esc(x.cac_number) : ''} · applied ${when(x.created_at)}</div>
    <p class="small">${esc(x.services || '')}</p><div class="small">Documents: ${docs.filter(d => d.provider_id === x.id).map(d => `<a href="#" data-o="${esc(d.storage_path)}">${esc(d.kind)}</a>`).join(' · ') || '<i>none uploaded</i>'}</div>
    <div class="row" style="margin-top:8px">${['verified', 'rejected', 'suspended'].filter(s => s !== x.status).map(s => `<button class="sm ${s === 'verified' ? 'or' : 'ghost'}" data-p="${x.id}" data-s="${s}">${{ verified: 'Verify', rejected: 'Reject', suspended: 'Suspend' }[s]}</button>`).join('')}</div></div>`).join('') || '<div class="card">No applications yet.</div>';
  $$('[data-o]', el).forEach(a => a.onclick = async e => { e.preventDefault(); window.open(await fileLink('mg-provider', a.dataset.o), '_blank', 'noopener'); });
  $$('[data-p]', el).forEach(b => b.onclick = async () => { const why = ['rejected', 'suspended'].includes(b.dataset.s) ? prompt('Reason (sent to the provider):') : null; if (['rejected', 'suspended'].includes(b.dataset.s) && !why) return;
    try { await rpc('mg_set_provider_status', { p_provider: b.dataset.p, p_status: b.dataset.s, p_reason: why }); prov(el); } catch (e) { toast(e.message); } });
}
async function pay(el) {
  const rows = await rest('mg_reconciliation?select=*&order=paid_at.desc.nullslast&limit=300');
  const tot = k => (rows || []).reduce((s, x) => s + (Number(x[k]) || 0), 0) / 100;
  el.innerHTML = `<div class="kpi"><div>Charged<b>${money((rows || []).filter(x => x.status !== 'initialized' && x.status !== 'failed' && x.status !== 'abandoned').reduce((s, x) => s + x.amount_kobo, 0) / 100)}</b></div><div>Refunded<b>${money(tot('refunded_kobo'))}</b></div><div>Settled by Paystack<b>${money(tot('settled_kobo'))}</b></div><div>Paystack fees<b>${money(tot('fees_kobo'))}</b></div></div>
    <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Payments & reconciliation</h3><table><tr><th>Reference</th><th>Paid</th><th>Amount</th><th>Status</th><th>Refunded</th><th>Settlement</th><th>Check</th><th></th></tr>
    ${(rows || []).map(x => `<tr><td class="small">${esc(x.reference)}<br>${esc(x.gateway)}</td><td>${when(x.paid_at)}</td><td>${money(x.amount_kobo / 100)}</td><td>${st(x.status, ['success'], ['failed', 'abandoned', 'refunded'])}</td><td>${x.refunded_kobo ? money(x.refunded_kobo / 100) : ''}</td><td class="small">${esc(x.settlement || '')}</td>
      <td>${st(x.recon_status, ['ok', 'offline'], ['missing_settlement', 'amount_mismatch', 'settled_but_not_success'])}</td><td>${['success', 'partially_refunded'].includes(x.status) ? `<button class="sm ghost" data-rf="${x.id}" data-max="${x.amount_kobo - x.refunded_kobo}">Refund</button>` : ''}</td></tr>`).join('')}</table></div>`;
  $$('[data-rf]', el).forEach(b => b.onclick = async () => { const max = Number(b.dataset.max) / 100; const a = Number(prompt(`Amount to refund (₦, up to ${max}):`, max)); if (!(a > 0)) return; const why = prompt('Reason (kept in the audit log):'); if (!why) return;
    try { const r = await fn('refund', { payment_id: b.dataset.rf, amount_kobo: Math.round(a * 100), reason: why }); toast('Refund ' + r.status); pay(el); } catch (e) { toast(e.message); } });
}
async function book(el) {
  const [b, p] = await Promise.all([rest('mg_bookings?select=*&order=slot_at.desc&limit=200'), rest('mg_providers?select=id,name')]);
  const pn = id => (p.find(x => x.id === id) || {}).name || '';
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">Bookings</h3><table><tr><th>When</th><th>Provider</th><th>Vehicle</th><th>Status</th></tr>${(b || []).map(x => `<tr><td>${when(x.slot_at)}</td><td>${esc(pn(x.provider_id))}</td><td>${esc([x.vehicle.make, x.vehicle.model, x.vehicle.plate].filter(Boolean).join(' '))}</td><td>${st(x.status, ['Completed'], ['Cancelled', 'No-show'])}</td></tr>`).join('')}</table></div>`;
}
async function reg(el) {
  const [ev, au] = await Promise.all([rest('mg_document_events?select=at,action,version,detail,mg_documents(kind,title)&order=id.desc&limit=100'), rest('mg_audit_log?select=at,actor_role,entity,action,detail&order=id.desc&limit=100')]);
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">Document Registry trail</h3><table><tr><th>When</th><th>Document</th><th>Action</th><th>Detail</th></tr>${(ev || []).map(e => `<tr><td>${when(e.at)}</td><td>${esc((e.mg_documents || {}).kind || '')}</td><td>${esc(e.action)}${e.version ? ' v' + e.version : ''}</td><td class="small">${esc(e.detail && e.detail.reason || '')}</td></tr>`).join('')}</table></div>
    <div class="card"><h3 style="margin-top:0">Audit log (append-only)</h3><table><tr><th>When</th><th>Who</th><th>What</th><th>Action</th><th>Detail</th></tr>${(au || []).map(a => `<tr><td>${when(a.at)}</td><td>${esc(a.actor_role)}</td><td>${esc(a.entity)}</td><td>${esc(a.action)}</td><td class="small">${esc(JSON.stringify(a.detail)).slice(0, 160)}</td></tr>`).join('')}</table></div>`;
}
async function wa(el) {
  const o = await rest('mg_notification_outbox?select=created_at,template,to_phone,status,attempts,error&order=created_at.desc&limit=150');
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">WhatsApp messages</h3><p class="small muted">Sent by the wa-send function through the official WhatsApp Business Platform. "skipped" = no consent or number.</p><table><tr><th>Queued</th><th>Template</th><th>To</th><th>Status</th><th>Tries</th><th>Error</th></tr>
    ${(o || []).map(x => `<tr><td>${when(x.created_at)}</td><td>${esc(x.template)}</td><td>${x.to_phone ? '+' + esc(x.to_phone.slice(0, 6)) + '•••' + esc(x.to_phone.slice(-2)) : ''}</td><td>${st(x.status, ['sent', 'delivered', 'read'], ['failed'])}</td><td>${x.attempts}</td><td class="small">${esc(x.error || '')}</td></tr>`).join('')}</table></div>`;
}
boot().catch(e => $('#app').innerHTML = `<div class="card">${esc(e.message)}</div>`);
