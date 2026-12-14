/* Robotik MyGarage v4.0 — cloud layer (needs config.js url + key of the SEPARATE MyGarage Supabase project).
   Without a cloud configuration every v3.9 feature keeps working offline exactly as before.
   1 automatic encrypted backup · 2 server invites & assignments · 3 Document Registry · 4 owner↔driver sync + offline grant
   6 delivery tracking · 9 bookings, quotations, payments. WhatsApp notifications (5) are sent by the server. */
const MGC = (() => {
  const on = () => cloudOn() && !!CLOUD.token && !SEC.st.locked;
  const base = () => CFG.url.replace(/\/$/, '');
  const te = new TextEncoder();
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const C = () => (S.cloud = S.cloud || {});
  const rpc = (fn, args = {}) => api('/rest/v1/rpc/' + fn, 'POST', args);
  const b64 = a => { let s = ''; const u = new Uint8Array(a); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const ub64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const sha256 = async bytes => hex(await crypto.subtle.digest('SHA-256', bytes));
  async function fn(name, body) {
    if (CLOUD.exp && Date.now() > CLOUD.exp - 60000) await refreshSession();
    const r = await fetch(base() + '/functions/v1/' + name, { method: 'POST', headers: { Authorization: 'Bearer ' + CLOUD.token, apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const d = await r.json().catch(() => ({})); if (!r.ok) throw Error(d.error || name + ' failed (' + r.status + ')'); return d;
  }
  async function upload(bucket, path, blob, type) {
    if (CLOUD.exp && Date.now() > CLOUD.exp - 60000) await refreshSession();
    const r = await fetch(base() + '/storage/v1/object/' + bucket + '/' + path, { method: 'POST', headers: { Authorization: 'Bearer ' + CLOUD.token, apikey: CFG.key, 'x-upsert': 'true', 'Content-Type': type || blob.type || 'application/octet-stream' }, body: blob });
    if (!r.ok) { const d = await r.json().catch(() => ({})); throw Error('Upload failed: ' + (d.message || d.error || r.status)); }
  }
  async function download(bucket, path) {
    const r = await fetch(base() + '/storage/v1/object/authenticated/' + bucket + '/' + path, { headers: { Authorization: 'Bearer ' + CLOUD.token, apikey: CFG.key } });
    if (!r.ok) throw Error('Download failed (' + r.status + ')'); return r.blob();
  }

  /* ---------- 1 automatic encrypted cloud backup ---------- */
  const aesKey = raw => crypto.subtle.importKey('raw', ub64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function seal(raw, bytes) { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(raw), bytes); const out = new Uint8Array(12 + ct.byteLength); out.set(iv); out.set(new Uint8Array(ct), 12); return out; }
  async function unseal(raw, bytes) { const u = new Uint8Array(bytes); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, await aesKey(raw), u.slice(12))); }
  async function enableBackup(pass) {
    const raw = b64(crypto.getRandomValues(new Uint8Array(32)));
    const w = await SEC.encryptWithPass(pass, { k: raw });
    await api('/rest/v1/mg_backup_keys?on_conflict=owner', 'POST', { wrapped_key: w.iv + '.' + w.ct, kdf: w.kdf });
    C().backupKey = raw; C().files = {}; save(); return backupNow(true);
  }
  async function unlockBackup(pass) {
    const k = (await api('/rest/v1/mg_backup_keys?select=wrapped_key,kdf'))[0];
    if (!k) throw Error('No cloud backup on this account yet');
    const [iv, ct] = k.wrapped_key.split('.');
    let o; try { o = await SEC.decryptWithPass(pass, { kdf: k.kdf, iv, ct }); } catch (e) { throw Error('Wrong backup password'); }
    return o.k;
  }
  let busy = false, timer = null;
  async function backupNow(loud) {
    const c = C(); if (!on() || !c.backupKey || busy) return; busy = true;
    try {
      const snap = te.encode(JSON.stringify(Object.assign(coreData(), { fmt: 'mgsnap1', at: new Date().toISOString() })));
      const sealed = await seal(c.backupKey, snap);
      await upload('mg-backups', CLOUD.uid + '/snapshot.bin', new Blob([sealed]), 'application/octet-stream');
      const idx = [{ object_id: 'snapshot', kind: 'snapshot', sha256: await sha256(sealed), size: sealed.length, device: navigator.userAgent.slice(0, 60), updated_at: new Date().toISOString() }];
      c.files = c.files || {}; let n = 0;
      for (const id of attIds(coreData())) {
        if (c.files[id] || !SEC.ID_RE.test(id)) continue;
        const blob = await FILES.get(id); if (!blob) continue;
        const sealedF = await seal(c.backupKey, te.encode(JSON.stringify({ type: blob.type, b: SEC.blobToB64 ? await SEC.blobToB64(blob) : '' })));
        await upload('mg-backups', CLOUD.uid + '/files/' + id + '.bin', new Blob([sealedF]), 'application/octet-stream');
        idx.push({ object_id: 'f_' + id, kind: 'file', sha256: await sha256(sealedF), size: sealedF.length, device: 'MyGarage', updated_at: new Date().toISOString() });
        c.files[id] = 1; n++;
      }
      await api('/rest/v1/mg_backup_index?on_conflict=owner,object_id', 'POST', idx.map(x => Object.assign(x, { owner: CLOUD.uid })));
      c.lastBackup = new Date().toISOString(); c.backupError = ''; S.settings.lastBackup = today(); save();
      if (loud) toast('☁️ Backed up' + (n ? ` (${n} new file${n === 1 ? '' : 's'})` : ''));
    } catch (e) { c.backupError = e.message; save(); if (loud) toast(e.message); }
    finally { busy = false; }
  }
  async function restoreFromCloud(pass) {
    const raw = await unlockBackup(pass);
    const snap = JSON.parse(new TextDecoder().decode(await unseal(raw, await (await download('mg-backups', CLOUD.uid + '/snapshot.bin')).arrayBuffer())));
    const keep = S.cloud; applyData(snap); S.cloud = Object.assign(keep || {}, { backupKey: raw, files: {} });
    const idx = await api('/rest/v1/mg_backup_index?select=object_id&kind=eq.file');
    let n = 0;
    for (const { object_id } of idx || []) {
      const id = object_id.replace(/^f_/, '');
      try { const o = JSON.parse(new TextDecoder().decode(await unseal(raw, await (await download('mg-backups', CLOUD.uid + '/files/' + id + '.bin')).arrayBuffer())));
        await FILES.put(id, SEC.b64ToBlob(o.b, o.type)); S.cloud.files[id] = 1; n++; } catch (e) { }
    }
    save(); render(); toast(`Restored from cloud backup (${n} file${n === 1 ? '' : 's'})`);
  }
  function schedule() { if (!on() || !C().backupKey) return; clearTimeout(timer); timer = setTimeout(() => { backupNow(false); syncAll(); }, 15000); }

  /* ---------- 2 + 4 owner side: vehicles, secure invites, driver records ---------- */
  async function ensureVehicle(v) {
    const c = C(); c.vmap = c.vmap || {};
    if (c.vmap[v.id]) return c.vmap[v.id];
    const r = await api('/rest/v1/mg_fleet_vehicles?on_conflict=owner,local_id', 'POST', { local_id: v.id, name: String(v.name || 'Vehicle').slice(0, 80), plate: (v.plate || '').slice(0, 20) || null, make: (v.make || '').slice(0, 40) || null, model: (v.model || '').slice(0, 40) || null, year: Number(v.year) || null });
    c.vmap[v.id] = (Array.isArray(r) ? r[0] : r).id; save(); return c.vmap[v.id];
  }
  async function secureInvite(d) {
    if (!d.vehicleId || !V(d.vehicleId)) return toast('Assign a vehicle to ' + d.name + ' first');
    const vid = await ensureVehicle(V(d.vehicleId));
    const hours = Number(d.offlineHours) === 24 ? 24 : 48;
    const r = await rpc('mg_create_invite', { p_vehicle: vid, p_driver_name: d.name, p_phone: /^0[789][01]\d{8}$/.test(intl(d.phone).replace(/^234/, '0')) ? intl(d.phone) : null, p_local_driver: d.id, p_hours: 72, p_offline_hours: hours });
    const t = (Array.isArray(r) ? r[0] : r);
    d.srvInvite = { at: Date.now(), exp: Date.now() + 72 * 3600e3 }; d.invited = true; save();
    const msg = `Hello ${d.name.split(' ')[0]}, I've added you as driver of ${vname(d.vehicleId)} in Robotik MyGarage. Open this link on your phone (valid 72 hours, works once):\n${APP_URL()}#sjoin=${t.token}`;
    window.open((d.phone ? 'https://wa.me/' + intl(d.phone) : 'https://wa.me/') + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
  }
  async function pullDriverRecords(loud) {
    if (!on() || S.me) return 0;
    const vmap = C().vmap || {}; const back = Object.fromEntries(Object.entries(vmap).map(([l, s]) => [s, l]));
    const rows = await api('/rest/v1/mg_driver_records?select=id,kind,payload,vehicle_id,assignment_id,mg_assignments(driver_name,local_driver_id)&acked_at=is.null&owner=eq.' + CLOUD.uid + '&order=received_at');
    const ids = []; let add = 0;
    for (const x of rows || []) {
      const vid = back[x.vehicle_id]; const c = SEC.cleanRecord(Object.assign({}, x.payload, { id: x.id }));
      if (!vid || !c || !S[x.kind]) { ids.push(x.id); continue; }
      if (!S[x.kind].some(r => r.id === x.id)) {
        const a = x.mg_assignments || {}; const o = Object.assign(c, { vehicleId: vid, fromDriver: a.driver_name || 'Driver', viaCloud: true });
        if (a.local_driver_id && D(a.local_driver_id)) { o.driverId = a.local_driver_id; D(a.local_driver_id).lastUpdate = today(); }
        if (x.kind === 'incidents') o.status = INC_STATUS.includes(o.status) ? o.status : 'Reported';
        S[x.kind].push(o); add++; bumpOdo(vid, x.kind === 'trips' ? o.endOdo : o.odo, o.date);
      }
      ids.push(x.id);
    }
    if (ids.length) { await rpc('mg_ack_driver_records', { p_ids: ids }); save(); if (add) { render(); toast(`📥 ${add} new record${add === 1 ? '' : 's'} from your drivers`); } }
    else if (loud) toast('No new driver records');
    return add;
  }

  /* ---------- 2 + 4 driver side: accept, send records, offline grant ---------- */
  async function acceptInvite(token) {
    const r = await rpc('mg_accept_invite', { p_token: token }); const a = Array.isArray(r) ? r[0] : r;
    const lid = 'srv-' + a.vehicle_id;
    if (!V(lid)) { if (S.vehicles.length >= MAXV) throw Error('This phone already has ' + MAXV + ' vehicles'); S.vehicles.push({ id: lid, name: a.vehicle_name || 'Assigned vehicle', plate: a.plate || '', odo: '' }); }
    S.me = { server: true, asg: a.assignment_id, vehicleId: lid, srvVehicle: a.vehicle_id, driverId: 'me' };
    S.owner = Object.assign(S.owner || {}, { name: S.owner && S.owner.name || 'Vehicle owner', server: true });
    S.ui.vehicle = lid; save();
    await renewGrant(true);
    sheet(`<h2>✅ You're connected</h2><p>You are the driver of <b>${esc(a.vehicle_name)}</b> ${esc(a.plate || '')}.</p><p class="small muted">Fuel, trips, checks and incident reports you save are sent to the owner automatically when you are online. The owner's vehicle papers are on this phone and can be shown offline for up to ${C().grant ? Math.round((C().grant.exp - C().grant.iat)) / 3600 : 48} hours, renewed automatically.</p><button class="btn or block" id="ok">Start</button>`, el => $('#ok', el).onclick = () => { closeSheet(); go('home'); });
  }
  async function pushDriverRecords() {
    if (!on() || !S.me || !S.me.server) return 0;
    const recs = driverRecs().filter(([, r]) => r.dstate !== 'acked' && UUID.test(r.id) && !r.srvSent);
    for (const [k, r] of recs) {
      await api('/rest/v1/mg_driver_records', 'POST', { id: r.id, assignment_id: S.me.asg, kind: k, payload: strip(r), client_created: new Date().toISOString(), owner: CLOUD.uid, vehicle_id: S.me.srvVehicle }).catch(e => { if (!/duplicate/i.test(e.message)) throw e; });
      r.srvSent = 1; r.dstate = 'opened'; r.openedAt = r.openedAt || today();
    }
    const sent = driverRecs().filter(([, r]) => r.srvSent && r.dstate !== 'acked').map(([, r]) => r.id);
    if (sent.length) {
      const acked = await api('/rest/v1/mg_driver_records?select=id&acked_at=not.is.null&id=in.(' + sent.slice(0, 150).join(',') + ')');
      const set = new Set((acked || []).map(x => x.id));
      driverRecs().forEach(([, r]) => { if (set.has(r.id)) { r.dstate = 'acked'; r.ackedAt = today(); } });
    }
    if (recs.length || sent.length) save();
    return recs.length;
  }
  async function verifyGrant(token) {
    if (!CFG.offlinePublicJwk) throw Error('Offline key missing in config.js');
    const [body, sig] = String(token).split('.');
    const ub = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('jwk', CFG.offlinePublicJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, ub(sig), te.encode(body))) throw Error('Offline authorization failed its security check');
    return JSON.parse(new TextDecoder().decode(ub(body)));
  }
  async function renewGrant(force) {
    if (!on() || !S.me || !S.me.server) return;
    const g = C().grant; if (!force && g && g.exp * 1000 - Date.now() > 12 * 3600e3) return;
    const r = await fn('offline-auth');
    const grant = await verifyGrant(r.token);
    const docs = r.manifest.documents || [];
    for (const d of docs) {
      const fid = 'reg_' + d.id.replace(/-/g, '') + '_v' + d.version;
      if (await FILES.get(fid)) continue;
      const blob = await download('mg-docs', d.path);
      if (await sha256(await blob.arrayBuffer()) !== d.sha256) continue;   // tampered or wrong file: not stored
      await FILES.put(fid, blob);
    }
    if (!(r.manifest.assignments || []).length) { S.me.revoked = true; }
    C().grant = Object.assign(grant, { token: r.token, docs }); save();
  }
  const grantValid = () => { const g = C().grant; return !!(g && g.exp * 1000 > Date.now() && !(S.me && S.me.revoked)); };
  function driverDocsCard() {
    if (!S.me || !S.me.server) return '';
    const g = C().grant;
    if (!grantValid()) return `<div class="card"><h3 style="margin-top:0">🔐 Owner's vehicle papers</h3><p class="small">${S.me.revoked ? 'The owner has ended your access.' : 'Offline authorization has expired. Connect to the internet to renew it.'}</p>${!S.me.revoked ? '<button class="btn or block" id="grn">Renew now</button>' : ''}</div>`;
    return `<div class="card"><h3 style="margin-top:0">🔐 Owner's vehicle papers</h3><p class="small muted">Verified by Robotik Fix · valid offline until ${new Date(g.exp * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
      ${(g.docs || []).map((d, i) => `<div class="row between" style="padding:6px 0;border-top:1px solid var(--line)"><span><b>${esc(d.kind)}</b> v${d.version}<br><span class="small muted">${esc(d.ref_no || '')} ${d.expires_on ? '· expires ' + fdate(d.expires_on) : ''}</span></span><button class="btn sm" data-gd="${i}">Show</button></div>`).join('') || '<p class="small">No papers shared yet.</p>'}</div>`;
  }
  function wireDriverDocs(el) {
    const g = C().grant; if ($('#grn', el)) $('#grn', el).onclick = () => renewGrant(true).then(() => render()).catch(e => toast(e.message));
    $$('[data-gd]', el).forEach(b => b.onclick = async () => {
      if (!grantValid()) return toast('Authorization expired');
      const d = g.docs[b.dataset.gd]; const blob = await FILES.get('reg_' + d.id.replace(/-/g, '') + '_v' + d.version);
      if (!blob) return toast('Not downloaded yet — connect once');
      window.open(URL.createObjectURL(blob), '_blank', 'noopener');
    });
  }

  /* ---------- 3 Universal Document Registry (owner) ---------- */
  const regSig = d => [d.att && d.att.id, d.expiry, d.ref, d.issuer, d.type].join('|');
  const regBusy = new Set();
  async function registerDoc(doc, quiet) {
    if (regBusy.has(doc.id)) return; regBusy.add(doc.id);
    try { await registerDoc1(doc, quiet); } finally { regBusy.delete(doc.id); }
  }
  async function registerDoc1(doc, quiet) {
    const sig = regSig(doc), meta = { ref: doc.ref, issuer: doc.issuer, issued: doc.issueDate, expiry: doc.expiry, type: doc.type };
    const v = V(doc.vehicleId); if (!v) throw Error('Vehicle missing');
    const blob = doc.att && doc.att.id ? await FILES.get(doc.att.id) : null;
    if (!blob) throw Error('Add a photo or PDF of the paper first');
    const mime = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(blob.type) ? blob.type : null;
    if (!mime) throw Error('Registry accepts PDF, JPG, PNG or WebP');
    const vid = await ensureVehicle(v);
    if (!doc.regId) doc.regId = await rpc('mg_create_document', { p_subject: 'vehicle', p_vehicle: vid, p_driver: null, p_kind: meta.type, p_title: (meta.issuer || meta.type).slice(0, 80), p_local_id: doc.id });
    const n = (doc.regVer || 0) + 1, bytes = await blob.arrayBuffer();
    const path = `${CLOUD.uid}/${doc.regId}/v${n}.${{ 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[mime]}`;
    await upload('mg-docs', path, blob, mime);
    doc.regVer = await rpc('mg_add_document_version', { p_doc: doc.regId, p_path: path, p_sha256: await sha256(bytes), p_mime: mime, p_size: bytes.byteLength, p_ref: meta.ref || null, p_issuer: meta.issuer || null, p_issued: meta.issued || null, p_expires: meta.expiry || null });
    doc.regSig = sig; delete doc.regError; save(); if (!quiet) toast(`Registered version ${doc.regVer}`);
  }
  async function syncDocs() {
    if (!on() || S.me) return;
    for (const d of S.docs) if (d.att && d.att.id && !d.regCancelled && d.regSig !== regSig(d)) { try { await registerDoc(d, true); } catch (e) { d.regError = e.message; } }
  }
  async function syncAll() {
    if (!on()) return;
    try { await syncDocs(); await pullDriverRecords(false); await pushDriverRecords(); await renewGrant(false); } catch (e) { console.warn('sync', e.message); }
  }

  /* ---------- the Cloud service page ---------- */
  const TABS = [['acct', '☁️ Backup & alerts'], ['reg', '📚 Registry'], ['drv', '🧑‍✈️ Drivers'], ['del', '🚚 Delivery'], ['book', '📅 Bookings & pay']];
  function page(el) {
    if (!cloudOn()) { el.innerHTML = `<div class="card"><h3 style="margin-top:0">Cloud not set up on this copy</h3><p>Everything works offline on this phone. Automatic cloud backup, the Document Registry, secure driver links, delivery tracking and bookings start when Robotik Fix switches on the MyGarage cloud.</p><a class="btn wa block" target="_blank" rel="noopener" href="${waLink('Hello Robotik Fix, please connect my MyGarage to the cloud.')}">Ask Robotik Fix</a></div>`; return; }
    if (!CLOUD.token) { el.innerHTML = `<div class="card"><p>Sign in first.</p><button class="btn or block" id="si">Sign in</button></div>`; $('#si', el).onclick = () => go('fix', 'account'); return; }
    const t = nav.ctab || 'acct';
    el.innerHTML = `<div class="seg">${TABS.map(([k, l]) => `<button data-ct="${k}" class="${k === t ? 'on' : ''}">${l}</button>`).join('')}</div><div id="cb" style="margin-top:10px"></div>`;
    $$('[data-ct]', el).forEach(b => b.onclick = () => { nav.ctab = b.dataset.ct; page(el); });
    const cb = $('#cb', el); cb.innerHTML = '<p class="small muted">Loading…</p>';
    ({ acct: tabBackup, reg: tabRegistry, drv: tabDrivers, del: tabDelivery, book: tabBookings })[t](cb).catch(e => { cb.innerHTML = `<div class="card"><p>⚠️ ${esc(e.message)}</p></div>`; });
  }
  async function tabBackup(el) {
    const c = C();
    el.innerHTML = `<div class="card"><h3 style="margin-top:0">Automatic encrypted backup</h3>
      ${c.backupKey ? `<p>✅ On. Records and original photos/PDFs are encrypted on this phone before upload, 15 seconds after each change.</p><p class="small muted">Last backup: ${c.lastBackup ? new Date(c.lastBackup).toLocaleString('en-GB') : 'not yet'}${c.backupError ? ' · ⚠️ ' + esc(c.backupError) : ''}</p><div class="grid2"><button class="btn" id="bn">Back up now</button><button class="btn ghost" id="bo">Turn off on this phone</button></div>`
      : `<p>Choose a backup password. Robotik Fix never sees it and cannot read your backup — if you lose it, the backup cannot be opened.</p><div class="grid2"><button class="btn or" id="be">Turn on</button><button class="btn ghost" id="br">Restore from cloud</button></div>`}</div>`;
    const prof = ((await api('/rest/v1/mg_profiles?select=phone,whatsapp_opt_in&user_id=eq.' + CLOUD.uid)) || [])[0] || {};
    el.insertAdjacentHTML('beforeend', `<div class="card"><h3 style="margin-top:0">WhatsApp alerts</h3><p class="small muted">Official Robotik Fix WhatsApp Business messages: expiry reminders, driver incidents, quotations with Accept/Decline buttons, payment receipts and delivery codes. Reply STOP at any time.</p>
      <form id="waf"><label class="f">WhatsApp number<input name="ph" inputmode="tel" value="${esc(prof.phone ? '0' + prof.phone.slice(3) : S.profile.phone || '')}"></label><label class="row"><input type="checkbox" name="ok" ${prof.whatsapp_opt_in ? 'checked' : ''} style="width:auto"> I agree to receive these WhatsApp messages</label><button class="btn block">Save</button></form></div>`);
    $('#waf', el).onsubmit = async e => { e.preventDefault(); const ph = intl(e.target.ph.value); if (!/^234[789][01]\d{8}$/.test(ph)) return toast('Enter a valid Nigerian mobile number');
      try { await api('/rest/v1/mg_profiles?on_conflict=user_id', 'POST', { user_id: CLOUD.uid, display_name: (S.profile.name || '').slice(0, 80) || null, phone: ph, whatsapp_opt_in: e.target.ok.checked }); toast(e.target.ok.checked ? 'WhatsApp alerts on' : 'WhatsApp alerts off'); } catch (x) { toast(x.message); } };
    if ($('#be', el)) $('#be', el).onclick = () => passSheet('Backup password', true, async p => { try { await enableBackup(p); closeSheet(); tabBackup(el); } catch (e) { toast(e.message); } });
    if ($('#br', el)) $('#br', el).onclick = () => passSheet('Backup password', false, async p => { if (!confirm('Replace the records on this phone with the cloud backup?')) return; try { await restoreFromCloud(p); closeSheet(); } catch (e) { toast(e.message); } });
    if ($('#bn', el)) $('#bn', el).onclick = () => backupNow(true).then(() => tabBackup(el));
    if ($('#bo', el)) $('#bo', el).onclick = () => { if (!confirm('Stop automatic backup on this phone? The cloud copy stays.')) return; delete c.backupKey; save(); tabBackup(el); };
  }
  async function tabRegistry(el) {
    if (S.me) { el.innerHTML = driverDocsCard(); wireDriverDocs(el); return; }
    await syncDocs();
    const reg = await api('/rest/v1/mg_document_current?select=id,kind,title,version,expires_on,validity,status,local_id,share_with_drivers&order=kind');
    el.innerHTML = `<div class="card small">Your insurance and licence papers are registered with version history. A new photo or expiry date creates a new version automatically; drivers always get the current one.</div>
      ${(reg || []).map(r => `<div class="card"><div class="row between"><b>${esc(r.kind)}</b>${chip(r.status === 'cancelled' ? 'Cancelled' : r.validity, r.status === 'cancelled' ? 'red' : r.validity === 'valid' ? 'green' : r.validity === 'expiring' ? 'amber' : 'red')}</div>
        <div class="small muted">${esc(r.title || '')} · version ${r.version || 0}${r.expires_on ? ' · expires ' + fdate(r.expires_on) : ''}</div>
        <div class="row wrap" style="margin-top:8px"><button class="btn ghost sm" data-hist="${r.id}">History</button>${r.status === 'active' ? `<button class="btn ghost sm" data-share="${r.id}" data-on="${r.share_with_drivers ? 1 : 0}">${r.share_with_drivers ? '👁 Shared with drivers' : '🙈 Not shared'}</button><button class="btn ghost sm" data-cx="${r.id}" style="color:var(--red)">Cancel</button>` : `<button class="btn ghost sm" data-ri="${r.id}">Reinstate</button>`}</div></div>`).join('') || empty('📚', 'Add insurance and licence papers with a photo under Insurance & Licences — they register automatically.')}`;
    $$('[data-hist]', el).forEach(b => b.onclick = async () => { const ev = await api('/rest/v1/mg_document_events?select=at,action,version,detail&document_id=eq.' + b.dataset.hist + '&order=id');
      sheet(`<h2>Document history</h2>${ev.map(e => `<div class="small" style="padding:6px 0;border-bottom:1px solid var(--line)"><b>${esc(e.action.replace('_', ' '))}</b>${e.version ? ' v' + e.version : ''} · ${new Date(e.at).toLocaleString('en-GB')}${e.detail && e.detail.reason ? '<br>Reason: ' + esc(e.detail.reason) : ''}</div>`).join('')}<button class="btn block" id="ok" style="margin-top:10px">Close</button>`, s => $('#ok', s).onclick = closeSheet); });
    $$('[data-cx]', el).forEach(b => b.onclick = async () => { const why = prompt('Reason for cancelling this document (kept in the audit trail):'); if (!why || !why.trim()) return; try { await rpc('mg_cancel_document', { p_doc: b.dataset.cx, p_reason: why.trim() }); const d = S.docs.find(x => x.regId === b.dataset.cx); if (d) d.regCancelled = true; save(); tabRegistry(el); } catch (e) { toast(e.message); } });
    $$('[data-ri]', el).forEach(b => b.onclick = async () => { const why = prompt('Reason for reinstating:'); if (!why) return; try { await rpc('mg_reinstate_document', { p_doc: b.dataset.ri, p_reason: why }); const d = S.docs.find(x => x.regId === b.dataset.ri); if (d) delete d.regCancelled; save(); tabRegistry(el); } catch (e) { toast(e.message); } });
    $$('[data-share]', el).forEach(b => b.onclick = async () => { await api('/rest/v1/mg_documents?id=eq.' + b.dataset.share, 'PATCH', { share_with_drivers: b.dataset.on !== '1' }); tabRegistry(el); });
  }
  async function tabDrivers(el) {
    if (S.me) { const n = await pushDriverRecords(); el.innerHTML = `<div class="card"><h3 style="margin-top:0">Sending to the owner</h3><p>${n ? `Sent ${n} new record${n === 1 ? '' : 's'}.` : 'Everything you saved has been sent.'}</p><p class="small muted">${driverRecs().filter(([, r]) => r.dstate !== 'acked').length} waiting for the owner to receive.</p></div>${driverDocsCard()}`; wireDriverDocs(el); return; }
    const asg = await api('/rest/v1/mg_assignments?select=id,driver_name,status,offline_hours,started_at,vehicle_id,local_driver_id&order=started_at.desc');
    const back = Object.fromEntries(Object.entries(C().vmap || {}).map(([l, s]) => [s, l]));
    el.innerHTML = `<div class="card small">Secure invites are checked by the server: each link works once, for one driver, for 72 hours. Drivers' records arrive here automatically.</div>
      <div class="row" style="margin-bottom:10px"><button class="btn or grow" id="pull">⟳ Get driver records</button></div>
      ${S.drivers.map(d => `<div class="card"><div class="row between"><b>${esc(d.name)}</b><span class="small muted">${esc(d.vehicleId ? vname(d.vehicleId) : 'no vehicle')}</span></div>
        <label class="f">Papers available offline for<select data-oh="${d.id}"><option value="48" ${Number(d.offlineHours) !== 24 ? 'selected' : ''}>48 hours</option><option value="24" ${Number(d.offlineHours) === 24 ? 'selected' : ''}>24 hours</option></select></label>
        <button class="btn sm" data-si="${d.id}">📲 Send secure invite</button>${d.srvInvite ? `<span class="small muted"> · sent ${new Date(d.srvInvite.at).toLocaleDateString('en-GB')}</span>` : ''}</div>`).join('') || empty('🧑‍✈️', 'Add drivers under Drivers first')}
      <h3>Active driver links</h3>${(asg || []).filter(a => a.status === 'active').map(a => `<div class="card row between"><span><b>${esc(a.driver_name)}</b><br><span class="small muted">${esc(back[a.vehicle_id] ? vname(back[a.vehicle_id]) : 'vehicle')} · offline ${a.offline_hours} h</span></span><button class="btn ghost sm" data-ra="${a.id}" style="color:var(--red)">End access</button></div>`).join('') || '<p class="small muted">None yet.</p>'}`;
    $('#pull', el).onclick = () => pullDriverRecords(true).catch(e => toast(e.message));
    $$('[data-oh]', el).forEach(s => s.onchange = () => { D(s.dataset.oh).offlineHours = Number(s.value); save(); });
    $$('[data-si]', el).forEach(b => b.onclick = () => secureInvite(D(b.dataset.si)).catch(e => toast(e.message)));
    $$('[data-ra]', el).forEach(b => b.onclick = async () => { if (!confirm('End this driver\'s access now? Their offline papers stop working when the current authorization ends and cannot be renewed.')) return; try { await rpc('mg_revoke_assignment', { p_assignment: b.dataset.ra }); tabDrivers(el); } catch (e) { toast(e.message); } });
  }
  const DSTEPS = ['Pending', 'Assigned', 'Picked up', 'In transit', 'Delivered'];
  async function tabDelivery(el) {
    const list = await api('/rest/v1/mg_deliveries?select=id,description,status,recipient_name,address,created_at,delivered_at,pod_name,mg_delivery_events(status,at,note)&order=created_at.desc&limit=30');
    const docs = S.docs.filter(d => d.regId && !d.regCancelled);
    el.innerHTML = `<div class="card"><h3 style="margin-top:0">Deliver my papers</h3><p class="small muted">A Robotik Fix rider brings the physical document. The receiver gives the 6-digit code sent to their WhatsApp; the rider takes a photo as proof of delivery.</p>
      <form id="dlf"><label class="f">Document<select name="doc">${docs.map(d => `<option value="${d.regId}">${esc(d.type)} — ${esc(vname(d.vehicleId))}</option>`).join('')}<option value="">Other item</option></select></label>
      <label class="f">What to deliver<input name="desc" required minlength="2" maxlength="300" placeholder="e.g. New insurance certificate"></label>
      <label class="f">Receiver's name<input name="name" required maxlength="80" value="${esc(S.profile.name || '')}"></label>
      <label class="f">Receiver's WhatsApp number<input name="phone" required inputmode="tel" value="${esc(S.profile.phone || '')}"></label>
      <label class="f">Address<textarea name="addr" required minlength="5" maxlength="300"></textarea></label><label class="f">Area<input name="area" maxlength="60" placeholder="Lekki, Ikoyi, VI…"></label>
      <button class="btn or block">Request delivery</button></form></div>
      <h3>My deliveries</h3>${(list || []).map(x => `<div class="card"><div class="row between"><b>${esc(x.description)}</b>${chip(x.status, x.status === 'Delivered' ? 'green' : ['Failed', 'Cancelled', 'Returned'].includes(x.status) ? 'red' : 'amber')}</div>
        <div class="small muted">${esc(x.recipient_name)} · ${esc(x.address)}</div><div class="small" style="margin:6px 0">${(x.mg_delivery_events || []).sort((p, q) => p.at.localeCompare(q.at)).map(e => `✔︎ ${esc(e.status)} · ${new Date(e.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`).join('<br>')}${DSTEPS.slice(DSTEPS.indexOf(x.status) + 1).length && DSTEPS.includes(x.status) ? '<br><span class="muted">Next: ' + DSTEPS[DSTEPS.indexOf(x.status) + 1] + '</span>' : ''}</div>
        ${x.delivered_at ? `<div class="small">✅ Received by ${esc(x.pod_name)} · ${new Date(x.delivered_at).toLocaleString('en-GB')}</div>` : ''}</div>`).join('') || '<p class="small muted">No deliveries yet.</p>'}`;
    $('#dlf', el).onsubmit = async e => { e.preventDefault(); const f = e.target; const ph = intl(f.phone.value);
      if (!/^234[789][01]\d{8}$/.test(ph)) return toast('Enter a valid Nigerian mobile number');
      try { await rpc('mg_request_delivery', { p_source_type: f.doc.value ? 'document' : 'other', p_source: f.doc.value || null, p_description: f.desc.value.trim(), p_name: f.name.value.trim(), p_phone: ph, p_address: f.addr.value.trim(), p_area: f.area.value.trim() || null }); toast('Delivery requested'); tabDelivery(el); } catch (x) { toast(x.message); } };
  }
  async function tabBookings(el) {
    const [prov, books, quotes, pays] = await Promise.all([
      api('/rest/v1/mg_public_providers?select=*&order=name'), api('/rest/v1/mg_bookings?select=id,slot_at,status,provider_id,vehicle,notes&order=slot_at.desc&limit=30'),
      api('/rest/v1/mg_quotations?select=id,provider_id,items,subtotal,vat,total,status,valid_until&order=created_at.desc&limit=30'), api('/rest/v1/mg_payments?select=reference,amount_kobo,status,paid_at,gateway&order=created_at.desc&limit=20')]);
    const pname = id => (prov.find(p => p.id === id) || {}).name || 'Provider';
    const renew = (S.renewals || []).filter(r => r.remoteId && r.serverStatus === 'Quoted');
    el.innerHTML = `${renew.map(r => `<div class="card"><b>Renewal quote ready</b><p class="small">${esc(vname(r.vehicleId))} · ${money(r.serverAmount)}</p><button class="btn or block" data-pr="${r.remoteId}">Pay securely with Paystack</button></div>`).join('')}
      ${quotes.filter(q => ['Sent', 'Accepted'].includes(q.status)).map(q => `<div class="card doc-paper"><div class="row between"><b>🧾 Quotation · ${esc(pname(q.provider_id))}</b>${chip(q.status, q.status === 'Accepted' ? 'green' : 'amber')}</div>
        ${q.items.map(i => `<div class="row between small"><span>${esc(i.desc)} × ${i.qty}</span><span>${money(i.qty * i.unit)}</span></div>`).join('')}
        <div class="row between small"><span>VAT</span><span>${money(q.vat)}</span></div><div class="row between"><b>Total</b><b>${money(q.total)}</b></div><div class="small muted">Valid until ${fdate(q.valid_until)}</div>
        <div class="grid2" style="margin-top:8px">${q.status === 'Sent' ? `<button class="btn" data-qa="${q.id}">✅ Accept</button><button class="btn ghost" data-qd="${q.id}">Decline</button>` : `<button class="btn or" data-pq="${q.id}" style="grid-column:1/3">Pay ${money(q.total)} with Paystack</button>`}</div></div>`).join('')}
      <div class="card"><h3 style="margin-top:0">Book a verified provider</h3>
      <form id="bkf"><label class="f">Provider<select name="p" required>${prov.map(p => `<option value="${p.id}">${esc(p.name)} — ${esc(p.category)}, ${esc(p.area || '')}</option>`).join('')}</select></label>${vehiclePicker(null, 'bkv')}
      <label class="f">Date and time<input name="slot" type="datetime-local" required></label><label class="f">What do you need?<textarea name="notes" maxlength="1000"></textarea></label><button class="btn or block" ${prov.length ? '' : 'disabled'}>Request booking</button></form>
      <a class="small" href="portal.html" target="_blank" rel="noopener">See all verified providers →</a></div>
      <h3>My bookings</h3>${books.map(b => `<div class="card row between"><span><b>${esc(pname(b.provider_id))}</b><br><span class="small muted">${new Date(b.slot_at).toLocaleString('en-GB')} · ${esc((b.vehicle || {}).plate || '')}</span></span><span>${chip(b.status, b.status === 'Completed' ? 'green' : b.status === 'Cancelled' ? 'red' : 'amber')}${['Requested', 'Confirmed'].includes(b.status) ? ` <button class="btn ghost sm" data-bc="${b.id}">Cancel</button>` : ''}</span></div>`).join('') || '<p class="small muted">No bookings yet.</p>'}
      <h3>Payments</h3>${pays.map(p => `<div class="row between small" style="padding:4px 0"><span>${esc(p.reference)}</span><span>${money(p.amount_kobo / 100)} ${chip(p.status, p.status === 'success' ? 'green' : p.status === 'initialized' ? 'amber' : 'red')}</span></div>`).join('') || '<p class="small muted">None yet.</p>'}`;
    const pay = async body => { try { const r = await fn('pay-init', body); location.href = r.authorization_url; } catch (e) { toast(e.message); } };
    $$('[data-pq]', el).forEach(b => b.onclick = () => pay({ quotation_id: b.dataset.pq }));
    $$('[data-pr]', el).forEach(b => b.onclick = () => pay({ renewal_id: b.dataset.pr }));
    $$('[data-qa],[data-qd]', el).forEach(b => b.onclick = async () => { try { toast(await rpc('mg_quote_respond', { p_quote: b.dataset.qa || b.dataset.qd, p_accept: !!b.dataset.qa })); tabBookings(el); } catch (e) { toast(e.message); } });
    $$('[data-bc]', el).forEach(b => b.onclick = async () => { if (!confirm('Cancel this booking?')) return; try { await rpc('mg_booking_set', { p_booking: b.dataset.bc, p_status: 'Cancelled' }); tabBookings(el); } catch (e) { toast(e.message); } });
    $('#bkf', el).onsubmit = async e => { e.preventDefault(); const f = e.target; const v = V($('#bkv', el).value) || {};
      const slot = new Date(f.slot.value); if (!(slot > new Date())) return toast('Choose a future time');
      try { await api('/rest/v1/mg_bookings', 'POST', { provider_id: f.p.value, vehicle: { name: v.name, plate: v.plate, make: v.make, model: v.model, year: v.year }, slot_at: slot.toISOString(), notes: f.notes.value.slice(0, 1000) }); toast('Booking requested — the provider will confirm'); tabBookings(el); } catch (x) { toast(x.message); } };
  }

  /* ---------- wiring into the v3.9 app (nothing removed) ---------- */
  G3.cloud = '<path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 9.2 4.5 4.5 0 0 0 7 18z"/><path d="M12 11v5m-2.5-2.5L12 16l2.5-2.5"/>';
  const tile = ['cloud', 'cloud', 'Cloud, Bookings & Delivery', 'blue'];
  TILE_GROUPS[1][1].push(tile); TILE.cloud = tile;
  SVC_INTRO.cloud = 'Automatic encrypted backup, document registry, secure driver links, delivery tracking, bookings and payments.';
  SVC.cloud = page;
  const _wallet = SVC.wallet;
  SVC.wallet = el => { _wallet(el); if (S.me && S.me.server) { const d = document.createElement('div'); d.innerHTML = driverDocsCard(); el.prepend(d); wireDriverDocs(d); } };
  const _save = save;
  save = function () { _save(); schedule(); };    // eslint-disable-line no-global-assign
  function handleHash() {
    const m = /^#(sjoin|paid)(?:=([\w.-]+))?/.exec(location.hash); if (!m) return;
    history.replaceState(null, '', location.pathname + location.search);
    if (m[1] === 'paid') return setTimeout(() => { toast('Payment received — confirmation arrives on WhatsApp'); nav.ctab = 'book'; go('svc', 'cloud'); }, 400);
    setTimeout(() => {
      if (!cloudOn()) return toast('This copy of MyGarage is not connected to the cloud');
      const run = () => acceptInvite(m[2]).catch(e => sheet(`<h2>⚠️ Invite not accepted</h2><p>${esc(e.message)}</p><p class="small muted">Ask the owner to send a new invite.</p><button class="btn block" id="ok">OK</button>`, el => $('#ok', el).onclick = closeSheet));
      if (CLOUD.token) return run();
      sheet(`<h2>🧑‍✈️ Join as driver</h2><p class="small">Create your MyGarage driver account (or sign in) to accept the invite.</p><form id="jf"><label class="f">Email<input name="email" type="email" required></label><label class="f">Password<input name="password" type="password" minlength="8" required></label><div class="grid2"><button class="btn ghost" type="button" id="jin">Sign in</button><button class="btn or">Create account</button></div></form>`, el => {
        const go2 = async signup => { const f = $('#jf', el); try { const a = await api('/auth/v1/' + (signup ? 'signup' : 'token?grant_type=password'), 'POST', { email: f.email.value.trim(), password: f.password.value }, false);
          if (!a.access_token) return toast('Check your email to confirm, then open the invite link again'); setSession(a); closeSheet(); run(); } catch (e) { toast(e.message); } };
        $('#jf', el).onsubmit = e => { e.preventDefault(); go2(true); }; $('#jin', el).onclick = () => go2(false);
      });
    }, 300);
  }
  // new phone: restore straight from the welcome screen
  const _welcome = renderWelcome;
  renderWelcome = function (view) {   // eslint-disable-line no-global-assign
    _welcome(view);
    if (!cloudOn()) return;
    view.insertAdjacentHTML('beforeend', '<div class="card"><h3 style="margin-top:0">☁️ Already use MyGarage?</h3><p class="small muted">Sign in and restore your vehicles, records and photos from your encrypted cloud backup.</p><button class="btn or block" id="wcr">Restore from cloud backup</button></div>');
    $('#wcr', view).onclick = () => sheet(`<h2>Sign in</h2><form id="wsf"><label class="f">Email<input name="email" type="email" required></label><label class="f">Password<input name="password" type="password" minlength="8" required></label><button class="btn or block">Continue</button></form>`, el => {
      $('#wsf', el).onsubmit = async e => { e.preventDefault(); const f = e.target;
        try { const a = await api('/auth/v1/token?grant_type=password', 'POST', { email: f.email.value.trim(), password: f.password.value }, false); setSession(a); closeSheet();
          passSheet('Backup password', false, async p => { await restoreFromCloud(p); closeSheet(); });
        } catch (x) { toast(x.message); } };
    });
  };
  function init() {
    if (!S.cloud) S.cloud = {};
    if (!CLOUD.token && S.cloud.session && S.cloud.session.refresh) Object.assign(CLOUD, S.cloud.session);
    if (!SEC.st.locked && !S.vehicles.length) render();   // show the restore option on a new phone
    handleHash(); window.addEventListener('hashchange', handleHash);
    window.addEventListener('online', () => syncAll());
    setInterval(() => { if (navigator.onLine) syncAll(); }, 30 * 60e3);
    if (navigator.onLine) setTimeout(syncAll, 4000);
  }
  return { init, on, backupNow, restoreFromCloud, enableBackup, secureInvite, acceptInvite, pullDriverRecords, pushDriverRecords, renewGrant, verifyGrant, registerDoc, syncAll, grantValid, driverDocsCard, wireDriverDocs };
})();
MGC.init();
