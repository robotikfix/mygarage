/* Robotik Fix control centre: staff (renewals, dispatch, providers, registry audit, WhatsApp, payments, bookings)
   and riders (my deliveries, proof of delivery). Every action is checked again by the database. */
const A = { staff: false, rider: false, tab: '', roles: [] };
const has = r => A.roles.includes(r);
async function boot() {
  const app = $('#app');
  if (!SES.token) return signInForm(app, 'Staff / rider sign in', false, boot);
  if (!A.mfa) { A.mfa = true; return staffMfaGate(app, boot); }   // v5.3.1: staff roles only work after the second factor
  $('#who').innerHTML = `${esc(SES.email)} <button class="sm" id="so">Sign out</button>`; $('#so').onclick = signOut;
  let rerr = ''; A.roles = (await rpc('mg_my_roles').catch(e => { rerr = e.message; return []; })) || [];
  A.staff = A.roles.length > 0;
  A.rider = !!((await rest('mg_riders?select=user_id&user_id=eq.' + SES.uid)) || []).length;
  if (!A.staff && !A.rider) { app.innerHTML = '<div class="card">This account is not Robotik Fix staff or a rider. Ask an administrator to add it.' + (rerr ? '<p class="small muted">Server said: ' + esc(rerr) + '</p>' : '') + '</div>'; return; }
  const T = [];
  if (A.staff) T.push(['home', 'Overview'], ['appr', 'Approvals']);
  if (has('operations')) T.push(['ren', 'Renewals'], ['disp', 'Dispatch'], ['book', 'Bookings']);
  if (has('verification') || has('admin')) T.push(['prov', 'Providers & licences'], ['ins', 'Insurance']);
  if (has('finance') || has('admin')) T.push(['pay', 'Payments & refunds'], ['fin', 'Payouts & commission']);
  if (has('support')) T.push(['care', 'Complaints & reviews']);
  if (has('privacy') || has('admin')) T.push(['priv', 'Privacy & incidents'], ['reg', 'Audit']);
  else if (A.staff) T.push(['inc', 'Report incident']);
  if (has('support') || has('operations') || has('admin')) T.push(['fb', 'Beta feedback']);
  if (has('admin')) T.push(['staff', 'Staff & roles']);
  if (has('operations') || has('admin')) T.push(['wa', 'WhatsApp']);
  if (A.rider) T.push(['ride', 'My deliveries']);
  A.tab = T.some(t => t[0] === A.tab) ? A.tab : T[0][0];
  app.innerHTML = `<div class="small muted" style="margin-bottom:8px">Your roles: ${esc(A.roles.join(', ') || 'rider')}</div><div class="tabs" id="tb"></div><div id="body"></div>`;
  const pick = k => { A.tab = k; tabs($('#tb'), T, k, pick); const b = $('#body'); b.innerHTML = '<p class="muted">Loading…</p>';
    ({ home, appr, ren, disp, prov, ins, pay, fin, book, care, priv, reg, inc, staff, wa, ride, fb })[k](b).catch(e => b.innerHTML = `<div class="card">⚠️ ${esc(e.message)}</div>`); };
  pick(A.tab);
}
const st = (s, good, bad) => chip(s, good.includes(s) ? 'green' : bad.includes(s) ? 'red' : 'amber');
async function home(el) {
  const [r, d, p, o, rc] = await Promise.all([rest('rc_requests?select=status&status=not.in.(Delivered,Cancelled)'), rest('mg_deliveries?select=status&status=not.in.(Delivered,Cancelled,Returned)'), rest('mg_providers?select=status&status=eq.pending'), rest('mg_notification_outbox?select=status&created_at=gte.' + new Date(Date.now() - 7 * 864e5).toISOString()), rest('mg_reconciliation?select=recon_status,amount_kobo,refunded_kobo,status')]);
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
  $$('[data-cash]', el).forEach(b => b.onclick = async () => { const how = prompt('cash or transfer?', 'cash'); const rec = prompt('Receipt / transfer reference:'); if (!how || !rec) return; try { await rpc('mg_record_offline_payment', { p_quote: null, p_renewal: b.dataset.cash, p_gateway: how.trim().toLowerCase(), p_receipt: rec.trim() }); toast('Sent for approval by a second finance officer'); ren(el); } catch (e) { toast(e.message); } });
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
async function appr(el) {
  const rows = await rest('mg_approvals?select=*&order=created_at.desc&limit=100');
  const pend = (rows || []).filter(a => a.status === 'pending');
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">Waiting for a second person (${pend.length})</h3><p class="small muted">Maker-checker: the person who asked can never approve. You need the role shown.</p>
    ${pend.map(a => `<div class="card" style="margin:8px 0"><div class="row between"><b>${esc(a.action.replace('_', ' '))}</b>${chip('needs ' + a.checker_role, 'amber')}</div><p>${esc(a.summary)}</p><div class="small muted">Asked ${when(a.created_at)}${a.maker === SES.uid ? ' · by you' : ''}${a.maker_note ? ' · ' + esc(a.maker_note) : ''}</div>
      <div class="row" style="margin-top:6px">${a.maker === SES.uid ? `<button class="sm ghost" data-w="${a.id}">Withdraw</button>` : has(a.checker_role) ? `<button class="sm or" data-ok="${a.id}">Approve</button><button class="sm ghost" data-no="${a.id}">Reject</button>` : '<span class="small muted">Not your role</span>'}</div></div>`).join('') || '<p class="muted">Nothing waiting.</p>'}</div>
    <div class="card"><h3 style="margin-top:0">Decided</h3><table><tr><th>When</th><th>Action</th><th>Request</th><th>Result</th></tr>${(rows || []).filter(a => a.status !== 'pending').map(a => `<tr><td>${when(a.decided_at)}</td><td>${esc(a.action)}</td><td class="small">${esc(a.summary)}</td><td>${st(a.status, ['approved'], ['rejected', 'failed'])}</td></tr>`).join('')}</table></div>`;
  $$('[data-ok]', el).forEach(b => b.onclick = async () => { const note = prompt('Approval note (optional):') || null; try { await rpc('mg_approval_decide', { p_id: b.dataset.ok, p_approve: true, p_note: note }); toast('Approved and carried out'); appr(el); } catch (e) { toast(e.message); } });
  $$('[data-no]', el).forEach(b => b.onclick = async () => { const note = prompt('Reason for rejecting:'); if (!note) return; try { await rpc('mg_approval_decide', { p_id: b.dataset.no, p_approve: false, p_note: note }); appr(el); } catch (e) { toast(e.message); } });
  $$('[data-w]', el).forEach(b => b.onclick = async () => { try { await rpc('mg_approval_withdraw', { p_id: b.dataset.w }); appr(el); } catch (e) { toast(e.message); } });
}
async function prov(el) {
  const [p, docs, lic, req] = await Promise.all([rest('mg_providers?select=*&order=created_at.desc'), rest('mg_provider_docs?select=*'), rest('mg_provider_licences?select=*&order=created_at.desc'), rest('mg_licence_requirements?select=*')]);
  el.innerHTML = (p || []).map(x => { const need = req.filter(r => r.category === x.category && r.required); const L = lic.filter(l => l.provider_id === x.id);
    return `<div class="card"><div class="row between"><b>${esc(x.name)}</b>${st(x.status, ['verified'], ['rejected', 'suspended'])}</div><div class="small muted">${esc(x.category)} · ${esc(x.area)} · ${esc(x.address)} · +${esc(x.phone)}${x.cac_number ? ' · CAC ' + esc(x.cac_number) : ''} · applied ${when(x.created_at)}</div>
    <p class="small">${esc(x.services || '')}</p><div class="small">Documents: ${docs.filter(d => d.provider_id === x.id).map(d => `<a href="#" data-o="mg-provider|${esc(d.storage_path)}">${esc(d.kind)}</a>`).join(' · ') || '<i>none uploaded</i>'}</div>
    <div class="small" style="margin-top:4px">Required licences: ${need.map(r => { const l = L.find(l => l.licence_type === r.licence_type && l.status === 'verified'); return (l ? '✅ ' : '❌ ') + esc(r.licence_type); }).join(' · ') || 'none for this category'}</div>
    ${L.map(l => `<div class="row between small" style="border-top:1px solid var(--line);padding:4px 0"><span>${esc(l.licence_type)} · ${esc(l.licence_number)} · ${esc(l.issuer)}${l.expires_on ? ' · expires ' + esc(l.expires_on) : ''} · <a href="#" data-o="mg-provider|${esc(l.storage_path)}">view</a></span><span>${st(l.status, ['verified'], ['rejected', 'expired'])} ${l.status === 'pending' && has('verification') ? `<button class="sm" data-lok="${l.id}">Verify</button><button class="sm ghost" data-lno="${l.id}">Reject</button>` : ''}</span></div>`).join('')}
    ${has('verification') ? `<div class="row" style="margin-top:8px">${['verified', 'rejected', 'suspended'].filter(s => s !== x.status).map(s => `<button class="sm ${s === 'verified' ? 'or' : 'ghost'}" data-p="${x.id}" data-s="${s}">${{ verified: 'Request verification', rejected: 'Request rejection', suspended: 'Request suspension' }[s]}</button>`).join('')}</div>` : ''}</div>`; }).join('') || '<div class="card">No applications yet.</div>';
  $$('[data-o]', el).forEach(a => a.onclick = async e => { e.preventDefault(); const [b, path] = a.dataset.o.split('|'); window.open(await fileLink(b, path), '_blank', 'noopener'); });
  $$('[data-lok],[data-lno]', el).forEach(b => b.onclick = async () => { const ok = !!b.dataset.lok; const why = ok ? null : prompt('Reason:'); if (!ok && !why) return;
    try { await rpc('mg_licence_review', { p_licence: b.dataset.lok || b.dataset.lno, p_ok: ok, p_reason: why }); prov(el); } catch (e) { toast(e.message); } });
  $$('[data-p]', el).forEach(b => b.onclick = async () => { const why = ['rejected', 'suspended'].includes(b.dataset.s) ? prompt('Reason (sent to the provider):') : null; if (['rejected', 'suspended'].includes(b.dataset.s) && !why) return;
    try { await rpc('mg_set_provider_status', { p_provider: b.dataset.p, p_status: b.dataset.s, p_reason: why }); toast('Sent for approval by a second verification officer'); prov(el); } catch (e) { toast(e.message); } });
}
async function ins(el) {
  const [set, ps] = await Promise.all([rest('mg_settings?select=value&key=eq.insurance_sales'), rest('mg_insurance_partners?select=*&order=created_at.desc')]);
  const v = (set[0] || {}).value || {};
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">Insurance sales: ${v.enabled ? chip('ACTIVE', 'green') + ' clearance ' + esc(v.clearance_ref) : chip('OFF — regulatory clearance pending', 'red')}</h3>
    <p class="small">MyGarage never collects premiums: customers pay the licensed insurer on the insurer's own checkout. Switching sales on needs the regulator's clearance reference and a second admin's approval.</p>
    ${has('admin') ? (v.enabled ? '<button class="ghost" id="isoff">Request deactivation</button>' : '<button class="or" id="ison">Request activation…</button>') : ''}</div>
    <div class="card"><h3 style="margin-top:0">Licensed partners</h3><table><tr><th>Name</th><th>Type</th><th>NAICOM licence</th><th>Expires</th><th>Status</th></tr>${ps.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.kind)}</td><td>${esc(x.naicom_licence)}</td><td>${esc(x.licence_expires)}</td><td>${st(x.status, ['approved'], ['suspended'])}</td></tr>`).join('')}</table>
    ${has('verification') ? `<form id="ipf"><h4>Add partner (needs admin approval)</h4><div class="row"><input name="n" placeholder="Name" required style="flex:2"><select name="k" style="flex:1"><option>insurer</option><option>broker</option><option>agent</option><option value="insurtech_platform">insurtech platform</option></select></div>
      <div class="row"><input name="l" placeholder="NAICOM licence no." required><input name="e" type="date" required><select name="a"><option>manual</option><option>mycover</option><option>curacel</option></select></div><input name="u" type="url" placeholder="https:// partner checkout page" required><button class="or">Submit for approval</button></form>` : ''}</div>`;
  if ($('#ison', el)) $('#ison', el).onclick = async () => { const ref = prompt('Regulator clearance reference (e.g. NAICOM letter number):'); if (!ref) return; try { await rpc('mg_insurance_sales_set', { p_enabled: true, p_clearance_ref: ref }); toast('Sent for a second admin'); ins(el); } catch (e) { toast(e.message); } };
  if ($('#isoff', el)) $('#isoff', el).onclick = async () => { try { await rpc('mg_insurance_sales_set', { p_enabled: false, p_clearance_ref: null }); toast('Sent for a second admin'); } catch (e) { toast(e.message); } };
  if ($('#ipf', el)) $('#ipf', el).onsubmit = async e => { e.preventDefault(); const f = e.target; try { await rpc('mg_insurance_partner_add', { p_name: f.n.value, p_kind: f.k.value, p_licence: f.l.value, p_expires: f.e.value, p_adapter: f.a.value, p_url: f.u.value }); toast('Partner sent for approval'); ins(el); } catch (x) { toast(x.message); } };
}
async function pay(el) {
  const [rows, refs] = await Promise.all([rest('mg_reconciliation?select=*&order=paid_at.desc.nullslast&limit=300'), rest('mg_refunds?select=*&order=created_at.desc&limit=100')]);
  const tot = k => (rows || []).reduce((s, x) => s + (Number(x[k]) || 0), 0) / 100;
  el.innerHTML = `<div class="kpi"><div>Charged<b>${money((rows || []).filter(x => !['initialized', 'failed', 'abandoned', 'superseded'].includes(x.status)).reduce((s, x) => s + x.amount_kobo, 0) / 100)}</b></div><div>Refunded<b>${money(tot('refunded_kobo'))}</b></div><div>Settled by Paystack<b>${money(tot('settled_kobo'))}</b></div><div>Paystack fees<b>${money(tot('fees_kobo'))}</b></div></div>
    <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Refunds</h3><table><tr><th>Requested</th><th>Amount</th><th>Reason</th><th>Status</th><th></th></tr>${refs.map(r => `<tr><td>${when(r.created_at)}</td><td>${money(r.amount_kobo / 100)}</td><td class="small">${esc(r.reason)}</td><td>${st(r.status, ['processed'], ['failed', 'rejected'])}</td><td>${r.status === 'pending' && has('finance') ? `<button class="sm or" data-send="${r.id}">Send to Paystack</button>` : ''}</td></tr>`).join('')}</table></div>
    <div class="card"><h3 style="margin-top:0">Payments & reconciliation</h3><table><tr><th>Reference</th><th>Paid</th><th>Amount</th><th>Status</th><th>Refunded</th><th>Settlement</th><th>Check</th><th></th></tr>
    ${(rows || []).map(x => `<tr><td class="small">${esc(x.reference)}<br>${esc(x.gateway)}</td><td>${when(x.paid_at)}</td><td>${money(x.amount_kobo / 100)}</td><td>${st(x.status, ['success'], ['failed', 'abandoned', 'refunded'])}</td><td>${x.refunded_kobo ? money(x.refunded_kobo / 100) : ''}</td><td class="small">${esc(x.settlement || '')}</td>
      <td>${st(x.recon_status, ['ok', 'offline'], ['missing_settlement', 'amount_mismatch', 'settled_but_not_success'])}</td><td>${['success', 'partially_refunded'].includes(x.status) && (has('finance') || has('support')) ? `<button class="sm ghost" data-rf="${x.id}" data-max="${x.amount_kobo - x.refunded_kobo}">Request refund</button>` : ''}</td></tr>`).join('')}</table></div>`;
  $$('[data-rf]', el).forEach(b => b.onclick = async () => { const max = Number(b.dataset.max) / 100; const a = Number(prompt(`Amount to refund (₦, up to ${max}):`, max)); if (!(a > 0)) return; const why = prompt('Reason (kept in the audit log):'); if (!why) return;
    try { await rpc('mg_refund_request', { p_payment: b.dataset.rf, p_amount_kobo: Math.round(a * 100), p_reason: why }); toast('Refund sent for approval by a second finance officer'); pay(el); } catch (e) { toast(e.message); } });
  $$('[data-send]', el).forEach(b => b.onclick = async () => { b.disabled = true; try { const r = await fn('refund', { refund_id: b.dataset.send }); toast('Refund ' + r.status); pay(el); } catch (e) { toast(e.message); b.disabled = false; } });
}
async function fin(el) {
  const [rates, prov, outs, ctl, acc] = await Promise.all([rest('mg_commission_rates?select=*&order=category'), rest('mg_providers?select=id,name&status=eq.verified'), rest('mg_payouts?select=*&order=created_at.desc&limit=50'), rest('mg_finance_controls?select=*'), rest('mg_payout_accounts?select=provider_id,bank_name,approved_at')]);
  const bal = {}; for (const p of prov) bal[p.id] = await rpc('mg_provider_available', { p_provider: p.id }).catch(() => 0);
  const pn = id => (prov.find(p => p.id === id) || {}).name || id.slice(0, 8);
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">Financial controls</h3><table>${ctl.map(c => `<tr><td>${esc(c.control)}</td><td>${c.exceptions == 0 ? chip('0 — OK', 'green') : chip(c.exceptions + ' exception(s)', 'red')}</td></tr>`).join('')}</table></div>
    <div class="card"><h3 style="margin-top:0">Provider balances</h3><table><tr><th>Provider</th><th>Available</th><th>Payout account</th><th></th></tr>${prov.map(p => { const a = acc.find(x => x.provider_id === p.id); return `<tr><td>${esc(p.name)}</td><td>${money((bal[p.id] || 0) / 100)}</td><td>${a ? esc(a.bank_name) + ' ✅' : '—'}</td><td>${has('finance') && a && bal[p.id] > 0 ? `<button class="sm or" data-po="${p.id}">Create payout</button>` : ''}</td></tr>`; }).join('')}</table>
    <p class="small muted">Earnings become available after the hold period and are held while a complaint about the payment is open.</p></div>
    <div class="card"><h3 style="margin-top:0">Payouts</h3><table><tr><th>Created</th><th>Provider</th><th>Amount</th><th>Status</th><th></th></tr>${outs.map(o => `<tr><td>${when(o.created_at)}</td><td>${esc(pn(o.provider_id))}</td><td>${money(o.amount_kobo / 100)}</td><td>${st(o.status, ['paid'], ['rejected'])}${o.bank_reference ? '<br><span class="small">' + esc(o.bank_reference) + '</span>' : ''}</td><td>${o.status === 'approved' && has('finance') ? `<button class="sm" data-paid="${o.id}">Mark paid</button>` : ''}</td></tr>`).join('')}</table></div>
    <div class="card"><h3 style="margin-top:0">Commission rates</h3><table>${rates.map(r => `<tr><td>${esc(r.category)}</td><td>${r.rate_pct}%</td><td>${has('finance') ? `<button class="sm ghost" data-rate="${esc(r.category)}">Change…</button>` : ''}</td></tr>`).join('')}</table><p class="small muted">Commission is charged on the price before VAT. Changes need an admin's approval.</p></div>`;
  $$('[data-po]', el).forEach(b => b.onclick = async () => { try { await rpc('mg_payout_create', { p_provider: b.dataset.po }); toast('Payout sent for approval'); fin(el); } catch (e) { toast(e.message); } });
  $$('[data-paid]', el).forEach(b => b.onclick = async () => { const ref = prompt('Bank transfer reference:'); if (!ref) return; try { await rpc('mg_payout_mark_paid', { p_payout: b.dataset.paid, p_bank_ref: ref }); fin(el); } catch (e) { toast(e.message); } });
  $$('[data-rate]', el).forEach(b => b.onclick = async () => { const r = Number(prompt('New commission % for ' + b.dataset.rate + ':')); if (!(r >= 0 && r <= 50)) return; try { await rpc('mg_set_commission', { p_category: b.dataset.rate, p_rate: r, p_note: null }); toast('Sent for admin approval'); } catch (e) { toast(e.message); } });
}
async function care(el) {
  const [c, rv] = await Promise.all([rest('mg_complaints?select=*,mg_complaint_messages(role,body,at,internal)&order=created_at.desc&limit=100'), rest('mg_reviews?select=*&order=created_at.desc&limit=50')]);
  el.innerHTML = (c || []).map(x => `<div class="card"><div class="row between"><b>${esc(x.category)}</b>${st(x.status, ['resolved'], ['rejected', 'escalated'])}</div><div class="small muted">Opened ${when(x.created_at)} · due ${when(x.sla_due)}${new Date(x.sla_due) < new Date() && !['resolved', 'rejected'].includes(x.status) ? ' · ' + chip('OVERDUE', 'red') : ''}${x.desired_outcome ? ' · wants: ' + esc(x.desired_outcome) : ''}</div>
    ${(x.mg_complaint_messages || []).sort((a, b) => a.at.localeCompare(b.at)).map(m => `<p class="small"><b>${esc(m.role)}${m.internal ? ' (internal)' : ''}:</b> ${esc(m.body)}</p>`).join('')}
    ${['resolved', 'rejected'].includes(x.status) ? `<p class="small"><b>Outcome:</b> ${esc(x.resolution || '')}</p>` : `<form data-m="${x.id}" class="row"><input name="m" placeholder="Message" style="flex:3"><label class="small"><input type="checkbox" name="i" style="width:auto"> internal</label><button class="sm">Send</button></form>
      <div class="row" style="margin-top:6px"><button class="sm or" data-res="${x.id}" data-pay="${x.payment_id || ''}">Decide…</button></div>`}</div>`).join('') + `<div class="card"><h3 style="margin-top:0">Reviews</h3><table>${(rv || []).map(r => `<tr><td>${'★'.repeat(r.rating)}</td><td class="small">${esc(r.body || '')}</td><td>${st(r.status, ['published'], ['hidden'])}</td><td><button class="sm ghost" data-hide="${r.id}" data-h="${r.status === 'published' ? 1 : 0}">${r.status === 'published' ? 'Hide' : 'Publish'}</button></td></tr>`).join('')}</table></div>`;
  $$('[data-m]', el).forEach(f => f.onsubmit = async e => { e.preventDefault(); try { await rpc('mg_complaint_message', { p_complaint: f.dataset.m, p_body: f.m.value, p_internal: f.i.checked }); care(el); } catch (x) { toast(x.message); } });
  $$('[data-res]', el).forEach(b => b.onclick = async () => { const out = confirm('Uphold the complaint? (OK = resolved in the customer\'s favour, Cancel = reject)') ? 'resolved' : 'rejected'; const why = prompt('Decision explained to the customer:'); if (!why) return;
    const amt = out === 'resolved' && b.dataset.pay ? Number(prompt('Refund amount in ₦ (0 for none):', '0')) : 0;
    try { await rpc('mg_complaint_resolve', { p_complaint: b.dataset.res, p_outcome: out, p_resolution: why, p_refund_kobo: amt > 0 ? Math.round(amt * 100) : null }); toast(amt > 0 ? 'Decided — refund sent for finance approval' : 'Decided'); care(el); } catch (x) { toast(x.message); } });
  $$('[data-hide]', el).forEach(b => b.onclick = async () => { const hide = b.dataset.h === '1'; const why = hide ? prompt('Reason for hiding (e.g. abusive, personal data):') : null; if (hide && !why) return; try { await rpc('mg_review_moderate', { p_review: b.dataset.hide, p_hide: hide, p_reason: why }); care(el); } catch (x) { toast(x.message); } });
}
const INCIDENT_FORM = `<form id="incf"><h3 style="margin-top:0">Report a security incident</h3><input name="t" placeholder="What happened (short title)" required><textarea name="d" placeholder="Details" required></textarea>
  <div class="row"><select name="s"><option>low</option><option>medium</option><option>high</option><option>critical</option></select><label class="small"><input type="checkbox" name="p" style="width:auto"> personal data affected</label></div>
  <div class="row"><input name="c" placeholder="Data categories (names, phones…)"><input name="n" type="number" min="0" placeholder="People affected"><input name="w" type="datetime-local" title="When detected"></div><button class="or">Report</button></form>`;
const wireIncident = (el, after) => $('#incf', el).onsubmit = async e => { e.preventDefault(); const f = e.target;
  try { await rpc('mg_incident_report', { p_title: f.t.value, p_description: f.d.value, p_severity: f.s.value, p_personal: f.p.checked, p_categories: f.c.value || null, p_affected: f.n.value ? Number(f.n.value) : null, p_detected: f.w.value ? new Date(f.w.value).toISOString() : null }); toast('Incident reported to the privacy team'); after(); } catch (x) { toast(x.message); } };
async function fb(el, filter) {   // v5.2 beta feedback triage (support / operations / admin)
  filter = filter || 'open';
  const q = filter === 'open' ? '&status=in.(new,triaged,in_progress)' : filter === 'all' ? '' : '&status=eq.' + filter;
  const [rows, sum, scans] = await Promise.all([rest('mg_feedback?select=*&order=created_at.desc&limit=300' + q), rest('mg_feedback_summary?select=*'), rest('mg_scan_summary?select=*&order=opens.desc').catch(() => [])]);
  const cnt = k => (sum || []).filter(x => x.kind === k).reduce((a, x) => a + x.reports, 0);
  const SEV = { critical: 'red', high: 'red', medium: 'amber', low: 'grey' };
  el.innerHTML = `<div class="kpi"><div>Bugs<b>${cnt('bug')}</b></div><div>Ideas<b>${cnt('idea')}</b></div><div>Hard to use<b>${cnt('design')}</b></div><div>Praise<b>${cnt('praise')}</b></div><div>Open<b>${(sum || []).filter(x => ['new', 'triaged', 'in_progress'].includes(x.status)).reduce((a, x) => a + x.reports, 0)}</b></div></div>
  <div class="card"><h3 style="margin-top:0">QR code scans</h3>${(scans || []).length ? `<div class="tablewrap"><table><thead><tr><th>Code</th><th>Opens</th><th>New phones</th><th>Last 7 days</th><th>First</th><th>Last</th></tr></thead><tbody>${scans.map(x => `<tr><td><b>${esc(x.src)}</b></td><td>${x.opens}</td><td>${x.new_devices}</td><td>${x.opens_7d || 0}</td><td>${esc(x.first_day)}</td><td>${esc(x.last_day)}</td></tr>`).join('')}</tbody></table></div><p class="small muted">Opens of MyGarage from each QR code. "New phones" = the first open on that phone. No personal data is collected.</p>` : '<p class="small muted">No scans counted yet. Counting starts once the MyGarage cloud project is connected.</p>'}</div>
  <div class="tabs" id="fbt">${[['open', 'Open'], ['new', 'New'], ['fixed', 'Fixed'], ['all', 'All']].map(([k, l]) => `<button data-f="${k}" class="${k === filter ? 'on' : ''}">${l}</button>`).join('')}</div>
  ${(rows || []).length ? `<div class="tablewrap"><table><thead><tr><th>When</th><th>Kind</th><th>Where</th><th>Report</th><th>Device</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(new Date(r.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</td><td>${esc(r.kind)}${r.severity ? ' ' + chip(r.severity, SEV[r.severity]) : ''}</td><td>${esc(r.location || '')}</td><td style="max-width:360px;white-space:pre-wrap">${esc(r.body)}${r.contact ? `<div class="small muted">Contact: ${esc(r.contact)}</div>` : ''}${r.staff_note ? `<div class="small">Note: ${esc(r.staff_note)}</div>` : ''}</td><td class="small muted">v${esc(r.app_version || '?')} · ${esc((r.device && r.device.viewport) || '')} · ${esc((r.device && r.device.look) || '')}${r.device && r.device.error ? `<div style="color:var(--red)">${esc(r.device.error)}</div>` : ''}</td><td>${chip(r.status.replace('_', ' '), r.status === 'fixed' ? 'green' : r.status === 'new' ? 'amber' : 'grey')}${r.priority ? ' ' + esc(r.priority.toUpperCase()) : ''}</td><td><button class="sm" data-fu="${r.id}">Update</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="card muted">No reports here.</div>'}`;
  $$('#fbt [data-f]', el).forEach(b => b.onclick = () => fb(el, b.dataset.f));
  $$('[data-fu]', el).forEach(b => b.onclick = async () => {
    const st = prompt('Status: new, triaged, in_progress, fixed, wont_fix, duplicate', 'triaged'); if (!st) return;
    const pr = prompt('Priority p1–p4 (blank to keep)', '') || null, note = prompt('Note for the team (blank to keep)', '') || null;
    try { await rpc('mg_feedback_update', { p_id: b.dataset.fu, p_status: st.trim(), p_priority: pr, p_assignee: null, p_note: note }); fb(el, filter); } catch (e) { alert(e.message); }
  });
}
async function inc(el) { el.innerHTML = `<div class="card">${INCIDENT_FORM}</div>`; wireIncident(el, () => inc(el)); }
async function priv(el) {
  const [d, i, rp, q] = await Promise.all([rest('mg_dsr?select=*&order=created_at.desc&limit=100'), rest('mg_incident_deadlines?select=*&order=detected_at.desc'), rest('mg_retention_policies?select=*&order=entity'), rest('mg_privacy_queue?select=kind,bucket,status,reason,queued_at&order=id.desc&limit=30')]);
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">Data subject requests</h3><table><tr><th>Received</th><th>Type</th><th>Details</th><th>Due</th><th>Status</th><th></th></tr>${d.map(x => `<tr><td>${when(x.created_at)}</td><td>${esc(x.kind)}</td><td class="small">${esc(x.details || '')}</td><td>${when(x.due_at)}</td><td>${st(x.status, ['completed'], ['refused'])}</td><td>${x.kind !== 'erasure' && !['completed', 'refused'].includes(x.status) && has('privacy') ? `<button class="sm" data-dsr="${x.id}">Respond</button>` : x.kind === 'erasure' && x.status === 'awaiting_approval' ? '<span class="small">see Approvals</span>' : ''}</td></tr>`).join('')}</table></div>
    <div class="card"><h3 style="margin-top:0">Security incidents</h3><table><tr><th>Detected</th><th>Incident</th><th>Severity</th><th>Regulator (72 h)</th><th>Status</th><th></th></tr>${i.map(x => `<tr><td>${when(x.detected_at)}</td><td>${esc(x.title)}</td><td>${esc(x.severity)}</td><td>${st(x.regulator_status, ['notified', 'not a personal-data breach'], ['OVERDUE'])}</td><td>${esc(x.status)}</td><td>${x.status !== 'closed' && has('privacy') ? `<button class="sm" data-inc="${x.id}">Update</button>` : ''}</td></tr>`).join('')}</table>${INCIDENT_FORM}</div>
    <div class="card"><h3 style="margin-top:0">Retention schedule</h3><table>${rp.map(r => `<tr><td>${esc(r.entity)}</td><td>${r.keep_days} days</td><td>${esc(r.action)}</td><td class="small">${esc(r.basis)}</td></tr>`).join('')}</table><p class="small muted">Applied daily by the notify-cron job. Defaults to be confirmed by the DPO.</p></div>
    <div class="card"><h3 style="margin-top:0">Deletion queue</h3><table>${q.map(x => `<tr><td>${when(x.queued_at)}</td><td>${esc(x.kind)} ${esc(x.bucket || '')}</td><td>${esc(x.reason)}</td><td>${st(x.status, ['done'], ['failed'])}</td></tr>`).join('')}</table></div>`;
  wireIncident(el, () => priv(el));
  $$('[data-dsr]', el).forEach(b => b.onclick = async () => { const done = confirm('Mark as completed? (Cancel = refuse)'); const r = prompt('Response to the person:'); if (!r) return; try { await rpc('mg_dsr_respond', { p_dsr: b.dataset.dsr, p_status: done ? 'completed' : 'refused', p_response: r }); priv(el); } catch (e) { toast(e.message); } });
  $$('[data-inc]', el).forEach(b => b.onclick = async () => { const ref = prompt('Regulator notification reference (blank if not yet):') || null; const cont = prompt('Containment so far:') || null; const close = confirm('Close the incident now?');
    try { await rpc('mg_incident_update', { p_id: b.dataset.inc, p_status: close ? 'closed' : 'contained', p_containment: cont, p_root_cause: null, p_regulator_ref: ref, p_users_notified: false }); priv(el); } catch (e) { toast(e.message); } });
}
const ROLES = ['admin', 'operations', 'finance', 'verification', 'support', 'privacy'];
async function staff(el) {
  const s = await rest('mg_staff?select=*');
  el.innerHTML = `<div class="card"><h3 style="margin-top:0">Staff and roles</h3><p class="small muted">Role changes need a second admin. Nobody can change their own roles. Add a new person: create their login in Supabase Auth, then enter their user id below.</p>
    <table><tr><th>User</th><th>Roles</th><th></th></tr>${s.map(x => `<tr><td class="small">${esc(x.display_name || x.user_id)}${x.active ? '' : ' (inactive)'}</td><td>${esc((x.roles || []).join(', '))}</td><td>${x.user_id !== SES.uid ? `<button class="sm ghost" data-u="${x.user_id}" data-r="${esc((x.roles || []).join(','))}">Change…</button>` : 'you'}</td></tr>`).join('')}</table>
    <form id="sf" class="row"><input name="u" placeholder="User id (uuid)" style="flex:2" required><button class="sm">Add / change…</button></form></div>`;
  const ask = async (u, cur) => { const r = prompt('Roles, comma separated (' + ROLES.join(', ') + '). Empty = deactivate:', cur || 'operations'); if (r === null) return;
    try { await rpc('mg_set_staff_roles', { p_user: u, p_roles: r.split(',').map(x => x.trim()).filter(Boolean), p_note: null }); toast('Sent for a second admin'); } catch (e) { toast(e.message); } };
  $$('[data-u]', el).forEach(b => b.onclick = () => ask(b.dataset.u, b.dataset.r));
  $('#sf', el).onsubmit = e => { e.preventDefault(); ask(e.target.u.value.trim(), ''); };
}
boot().catch(e => $('#app').innerHTML = `<div class="card">${esc(e.message)}</div>`);
