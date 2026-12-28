/* Robotik MyGarage v4.0 — cloud layer (needs config.js url + key of the SEPARATE MyGarage Supabase project).
   Without a cloud configuration every v3.9 feature keeps working offline exactly as before.
   1 automatic encrypted backup · 2 server invites & assignments · 3 Document Registry · 4 owner↔driver sync + offline grant
   6 delivery tracking · 9 bookings, quotations, payments. WhatsApp notifications (5) are sent by the server. */
const MGC = (() => {
  const _save = save;          // original v3.9 save (the wrapped one below also schedules a backup)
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

  /* ---------- 1 automatic encrypted cloud backup (v4.1: versions, conflict merge, recovery code, atomic restore) ---------- */
  const aesKey = raw => crypto.subtle.importKey('raw', typeof raw === 'string' ? ub64(raw) : raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function seal(raw, bytes) { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(raw), bytes); const out = new Uint8Array(12 + ct.byteLength); out.set(iv); out.set(new Uint8Array(ct), 12); return out; }
  async function unseal(raw, bytes) { const u = new Uint8Array(bytes); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, await aesKey(raw), u.slice(12))); }
  const RC_ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const newRecoveryCode = () => [...crypto.getRandomValues(new Uint8Array(30))].map(x => RC_ALPHA[x % 32]).join('').match(/.{5}/g).join('-');
  const normCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').match(/.{1,5}/g)?.join('-') || '';
  async function wrapKey(secret, raw) { const w = await SEC.encryptWithPass(secret, { k: raw }); return { wrapped: w.iv + '.' + w.ct, kdf: w.kdf }; }
  async function unwrapKey(secret, wrapped, kdf) { const [iv, ct] = wrapped.split('.'); return (await SEC.decryptWithPass(secret, { kdf, iv, ct })).k; }
  async function enableBackup(pass) {
    const raw = b64(crypto.getRandomValues(new Uint8Array(32))), code = newRecoveryCode();
    const a = await wrapKey(pass, raw), r = await wrapKey(code, raw);
    await api('/rest/v1/mg_backup_keys?on_conflict=owner', 'POST', { wrapped_key: a.wrapped, kdf: a.kdf, recovery_wrapped: r.wrapped, recovery_kdf: r.kdf });
    Object.assign(C(), { backupKey: raw, files: {}, backupSeq: null }); save();
    await consent('cloud_backup', true);
    await new Promise(res => sheet(`<h2>🔑 Your recovery code</h2><p>If you forget your backup password, this code is the <b>only</b> way to open your backup. Robotik Fix cannot recover it.</p>
      <div class="card" style="font:700 18px/1.6 monospace;text-align:center;letter-spacing:1px" id="rcode">${code}</div><p class="small muted">Write it on paper and keep it safe. It is shown only once.</p>
      <label class="row"><input type="checkbox" id="rcok" style="width:auto"> I have written it down</label><button class="btn or block" id="rcgo" disabled>Continue</button>`, el => {
      $('#rcok', el).onchange = e => $('#rcgo', el).disabled = !e.target.checked; $('#rcgo', el).onclick = () => { closeSheet(); res(); };
    }));
    return backupNow(true);
  }
  async function keyRow() { const k = (await api('/rest/v1/mg_backup_keys?select=wrapped_key,kdf,recovery_wrapped,recovery_kdf,key_version'))[0]; if (!k) throw Error('No cloud backup on this account yet'); return k; }
  async function unlockBackup(pass) { const k = await keyRow(); try { return await unwrapKey(pass, k.wrapped_key, k.kdf); } catch (e) { throw Error('Wrong backup password'); } }
  async function unlockWithCode(code, newPass) {
    const k = await keyRow(); if (!k.recovery_wrapped) throw Error('This backup has no recovery code');
    let raw; try { raw = await unwrapKey(normCode(code), k.recovery_wrapped, k.recovery_kdf); } catch (e) { throw Error('Recovery code not accepted'); }
    const a = await wrapKey(newPass, raw);
    await api('/rest/v1/mg_backup_keys?owner=eq.' + CLOUD.uid, 'PATCH', { wrapped_key: a.wrapped, kdf: a.kdf, key_version: (k.key_version || 1) + 1 });
    return raw;
  }
  async function changePassword(oldPass, newPass) {
    const raw = await unlockBackup(oldPass), k = await keyRow(), a = await wrapKey(newPass, raw);
    await api('/rest/v1/mg_backup_keys?owner=eq.' + CLOUD.uid, 'PATCH', { wrapped_key: a.wrapped, kdf: a.kdf, key_version: (k.key_version || 1) + 1 });
  }
  // merge another device's snapshot into this phone: records are joined by id; when both phones changed the same record, this phone's copy wins
  const STORES = ['vehicles', 'drivers', 'fuel', 'trips', 'maint', 'docs', 'expenses', 'fixdocs', 'requests', 'orders', 'ddocs', 'glovebox', 'garages', 'checks', 'renewals', 'incidents'];
  function mergeInto(local, remote) {
    const rem = SEC.cleanData(remote); let added = 0, same = 0;
    for (const k of STORES) {
      const have = new Map((local[k] || []).map(r => [r.id, r]));
      for (const r of rem[k] || []) { if (have.has(r.id)) { same++; continue; } if (k === 'vehicles' && (local.vehicles || []).length >= MAXV) continue; (local[k] = local[k] || []).push(r); added++; }
    }
    return { added, same };
  }
  let busy = false, timer = null;
  async function snapshotBytes() { return te.encode(JSON.stringify(Object.assign(coreData(), { fmt: 'mgsnap2', at: new Date().toISOString() }))); }
  async function latestVersion() { return ((await api('/rest/v1/mg_backup_versions?select=seq,path,sha256,size,device,created_at,merged&order=seq.desc&limit=1')) || [])[0]; }
  async function readVersion(raw, v) {
    const bytes = new Uint8Array(await (await download('mg-backups', v.path)).arrayBuffer());
    if (await sha256(bytes) !== v.sha256) throw Error('Backup version ' + v.seq + ' failed its integrity check');
    return JSON.parse(new TextDecoder().decode(await unseal(raw, bytes)));
  }
  async function backupNow(loud) {
    const c = C(); if (!on() || !c.backupKey || busy) return; busy = true;
    try {
      c.files = c.files || {}; let n = 0; const idx = [];
      for (const id of attIds(coreData())) {                  // original photos / PDFs: uploaded once each (content never changes for an id)
        if (c.files[id] || !SEC.ID_RE.test(id)) continue;
        const blob = await FILES.get(id); if (!blob) continue;
        const sealedF = await seal(c.backupKey, te.encode(JSON.stringify({ type: blob.type, b: await SEC.blobToB64(blob) })));
        await upload('mg-backups', CLOUD.uid + '/files/' + id + '.bin', new Blob([sealedF]), 'application/octet-stream');
        idx.push({ owner: CLOUD.uid, object_id: 'f_' + id, kind: 'file', sha256: await sha256(sealedF), size: sealedF.length, device: 'MyGarage', updated_at: new Date().toISOString() });
        c.files[id] = 1; n++;
      }
      if (idx.length) await api('/rest/v1/mg_backup_index?on_conflict=owner,object_id', 'POST', idx);
      let merged = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        const sealed = await seal(c.backupKey, await snapshotBytes());
        const path = CLOUD.uid + '/snapshots/' + crypto.randomUUID() + '.bin';
        await upload('mg-backups', path, new Blob([sealed]), 'application/octet-stream');
        try {
          c.backupSeq = await rpc('mg_backup_commit', { p_parent: c.backupSeq ?? null, p_path: path, p_sha256: await sha256(sealed), p_size: sealed.length, p_device: (navigator.userAgent.match(/\(([^)]+)\)/) || [, 'phone'])[1].slice(0, 60), p_files: Object.keys(c.files).length, p_merged: merged });
          break;
        } catch (e) {
          if (!/backup conflict/.test(e.message)) throw e;
          // another phone backed up since: bring its records in, then commit on top of it
          await removeObjects([path]);
          const v = await latestVersion(); const m = mergeInto(S, await readVersion(c.backupKey, v));
          c.backupSeq = v.seq; merged = true; c.lastMerge = { at: new Date().toISOString(), from: v.device, added: m.added };
          if (m.added) { _save(); render(); toast(`☁️ Joined ${m.added} record${m.added === 1 ? '' : 's'} from your other phone`); }
        }
      }
      const purge = await api('/rest/v1/mg_backup_purge?select=path');
      if (purge && purge.length) { await removeObjects(purge.map(p => p.path)); await api('/rest/v1/mg_backup_purge?owner=eq.' + CLOUD.uid, 'DELETE'); }
      c.lastBackup = new Date().toISOString(); c.backupError = ''; S.settings.lastBackup = today(); _save();
      if (loud) toast('☁️ Backed up as version ' + c.backupSeq + (n ? ` (${n} new file${n === 1 ? '' : 's'})` : ''));
    } catch (e) { c.backupError = e.message; _save(); if (loud) toast(e.message); }
    finally { busy = false; }
  }
  async function removeObjects(paths) {
    if (!paths.length) return;
    await fetch(base() + '/storage/v1/object/mg-backups', { method: 'DELETE', headers: { Authorization: 'Bearer ' + CLOUD.token, apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: paths }) }).catch(() => { });
  }
  // atomic restore: everything is downloaded, integrity-checked and decrypted first; the phone changes only if ALL of it succeeded
  async function restoreFromCloud(secret, opts = {}) {
    if (!(await requirePin('Your cloud backup holds your papers and the backup key. They are only kept on this phone in a PIN-protected profile.'))) throw Error('A PIN is needed to restore the backup');
    const raw = opts.raw || await unlockBackup(secret);
    const v = opts.seq ? ((await api('/rest/v1/mg_backup_versions?select=seq,path,sha256,size,device,created_at&seq=eq.' + opts.seq)) || [])[0] : await latestVersion();
    if (!v) throw Error('No backup versions found');
    const snap = await readVersion(raw, v);
    const idx = new Map(((await api('/rest/v1/mg_backup_index?select=object_id,sha256&kind=eq.file')) || []).map(r => [r.object_id.replace(/^f_/, ''), r.sha256]));
    const staged = [];
    for (const id of attIds(snap)) {
      if (!idx.has(id)) continue;
      const bytes = new Uint8Array(await (await download('mg-backups', CLOUD.uid + '/files/' + id + '.bin')).arrayBuffer());
      if (await sha256(bytes) !== idx.get(id)) throw Error('A stored photo failed its integrity check — nothing was changed on this phone');
      const o = JSON.parse(new TextDecoder().decode(await unseal(raw, bytes)));
      staged.push([id, SEC.b64ToBlob(o.b, o.type)]);
    }
    const before = JSON.stringify(coreData()), written = [];
    try {
      for (const [id, blob] of staged) { if (!(await FILES.get(id))) { await FILES.put(id, blob); written.push(id); } }
      const keep = S.cloud; applyData(snap);
      S.cloud = Object.assign(keep || {}, { backupKey: raw, files: Object.fromEntries(staged.map(([id]) => [id, 1])), backupSeq: opts.seq ? null : v.seq, restoredFrom: v.seq });
      _save();
    } catch (e) {
      for (const id of written) await FILES.del(id).catch(() => { });       // roll back: remove files written by this attempt
      try { applyData(JSON.parse(before)); } catch (x) { }
      throw Error('Restore failed and was undone: ' + e.message);
    }
    render(); toast(`Restored version ${v.seq} (${staged.length} file${staged.length === 1 ? '' : 's'})`);
    return { seq: v.seq, files: staged.length };
  }
  function schedule() { if (!on() || !C().backupKey) return; clearTimeout(timer); timer = setTimeout(() => { backupNow(false); syncAll(); }, 15000); }
  async function consent(purpose, granted) { try { await api('/rest/v1/mg_consents', 'POST', { user_id: CLOUD.uid, purpose, granted }); } catch (e) { } }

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
  // ---- offline authorization (v4.1): device-bound, key-id checked, clock-rollback aware; papers encrypted at rest ----
  const AUD = 'mygarage-driver-papers';
  const device = () => { const c = C(); if (!c.dev) { c.dev = b64(crypto.getRandomValues(new Uint8Array(18))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); _save(); } return c.dev; };
  const offlineKeys = () => Object.assign({}, CFG.offlinePublicJwk ? { k1: CFG.offlinePublicJwk } : {}, CFG.offlineKeys || {});
  const ub = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
  async function verifyGrant(token) {
    const parts = String(token).split('.'); if (parts.length !== 2) throw Error('Offline authorization is malformed');
    let g; try { g = JSON.parse(new TextDecoder().decode(ub(parts[0]))); } catch (e) { throw Error('Offline authorization is malformed'); }
    const jwk = offlineKeys()[g.kid]; if (!jwk) throw Error('Offline authorization signed with an unknown key');
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, ub(parts[1]), te.encode(parts[0]))) throw Error('Offline authorization failed its security check');
    if (g.v !== 2 || g.aud !== AUD) throw Error('Offline authorization is not for MyGarage papers');
    if (g.sub !== CLOUD.uid) throw Error('Offline authorization belongs to another account');
    if (g.dev !== device()) throw Error('Offline authorization belongs to another phone');
    if (g.exp - g.iat > 48 * 3600 + 60) throw Error('Offline authorization longer than 48 hours refused');
    if (g.nbf * 1000 > Date.now() + 5 * 60e3) throw Error('Phone clock is wrong — set the correct time');
    return g;
  }
  const paperId = d => 'reg_' + d.id.replace(/-/g, '') + '_v' + d.v;
  async function purgePapers(why) {
    const c = C(); const g = c.grant;
    for (const d of (g && g.docs) || []) await FILES.del(paperId(d)).catch(() => { });
    for (const k of (await FILES.keys().catch(() => [])) || []) if (String(k).startsWith('reg_')) await FILES.del(k).catch(() => { });
    delete c.dk; if (g) { g.docs = []; g.purged = why; }
    _save();
  }
  async function renewGrant(force) {
    if (!on() || !S.me || !S.me.server) return;
    if (!hasPin()) { if (C().grant || C().dk) await purgePapers('no_pin'); return; }   // v5.2.1: owner papers only in a PIN-protected profile
    const c = C(); const g = c.grant;
    if (g && g.jti && !force) {
      const st = await rpc('mg_offline_grant_status', { p_jti: g.jti }).catch(() => 'valid');
      if (st === 'revoked') { S.me.revoked = true; await purgePapers('revoked'); return; }
    }
    if (!force && g && g.exp * 1000 - Date.now() > 12 * 3600e3 && c.dk) return;
    const r = await fn('offline-auth', { device: device() });
    if (!(r.manifest.assignments || []).length) { S.me.revoked = true; await purgePapers('revoked'); return; }
    const grant = await verifyGrant(r.token);
    c.dk = r.dk;
    for (const d of r.manifest.documents || []) {
      const fid = paperId({ id: d.id, v: d.version });
      if (await FILES.get(fid)) continue;
      const bytes = new Uint8Array(await (await download('mg-docs', d.path)).arrayBuffer());
      if (await sha256(bytes) !== d.sha256) continue;                  // tampered or wrong file: not stored
      await FILES.put(fid, new Blob([await seal(ub(c.dk), bytes)], { type: 'application/octet-stream' }));   // encrypted with the grant's paper key
    }
    c.grant = Object.assign(grant, { token: r.token, mimes: Object.fromEntries((r.manifest.documents || []).map(d => [d.id, d.mime])) });
    c.maxSeen = Math.max(c.maxSeen || 0, Date.now()); _save();
  }
  // valid = signed grant not expired, not revoked, clock not turned back; anything else locks AND wipes the papers
  function grantValid() {
    const c = C(), g = c.grant, now = Date.now();
    if (!g || !g.docs) return false;
    if (S.me && S.me.revoked) { if (g.docs.length) purgePapers('revoked'); return false; }
    if (c.maxSeen && now < c.maxSeen - 10 * 60e3) return false;       // clock moved back: locked until the next online renewal
    if (g.exp * 1000 <= now || !c.dk) { if (g.docs.length) purgePapers('expired'); return false; }
    if (now > (c.maxSeen || 0)) { c.maxSeen = now; _save(); }
    return true;
  }
  function driverDocsCard() {
    if (!S.me || !S.me.server) return '';
    const g = C().grant;
    if (!hasPin()) return `<div class="card"><h3 style="margin-top:0">Owner's vehicle papers</h3><p class="small">Set a PIN to keep the owner's papers on this phone for offline checkpoints.</p><button class="btn or block" id="gpin">Set a PIN</button></div>`;
    if (!grantValid()) return `<div class="card"><h3 style="margin-top:0">🔐 Owner's vehicle papers</h3><p class="small">${S.me.revoked ? 'The owner has ended your access. The papers were removed from this phone.' : C().maxSeen && Date.now() < C().maxSeen - 10 * 60e3 ? 'The phone clock was turned back. Connect to the internet to unlock the papers.' : 'Offline authorization has expired and the papers were locked. Connect to the internet to renew it.'}</p>${!S.me.revoked ? '<button class="btn or block" id="grn">Renew now</button>' : ''}</div>`;
    return `<div class="card"><h3 style="margin-top:0">🔐 Owner's vehicle papers</h3><p class="small muted">Signed by Robotik Fix for this phone · valid offline until ${new Date(g.exp * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
      ${(g.docs || []).map((d, i) => `<div class="row between" style="padding:6px 0;border-top:1px solid var(--line)"><span><b>${esc(d.kind)}</b> v${d.v}<br><span class="small muted">${d.expires_on ? 'expires ' + fdate(d.expires_on) : ''}</span></span><button class="btn sm" data-gd="${i}">Show</button></div>`).join('') || '<p class="small">No papers shared yet.</p>'}</div>`;
  }
  function wireDriverDocs(el) {
    if ($('#gpin', el)) $('#gpin', el).onclick = () => requirePin().then(ok => ok && renewGrant(true).then(() => render()).catch(e => toast(e.message)));
    const g = C().grant; if ($('#grn', el)) $('#grn', el).onclick = () => renewGrant(true).then(() => render()).catch(e => toast(e.message));
    $$('[data-gd]', el).forEach(b => b.onclick = async () => {
      if (!grantValid()) { render(); return toast('Authorization expired'); }
      const d = g.docs[b.dataset.gd]; const sealed = await FILES.get(paperId(d));
      if (!sealed) return toast('Not downloaded yet — connect once');
      try {
        const bytes = await unseal(ub(C().dk), await sealed.arrayBuffer());
        if (await sha256(bytes) !== d.sha256) return toast('This paper failed its integrity check');
        window.open(URL.createObjectURL(new Blob([bytes], { type: (g.mimes || {})[d.id] || 'application/pdf' })), '_blank', 'noopener');
      } catch (e) { toast('Could not open the paper'); }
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
  const TABS = [['acct', 'Backup & alerts'], ['reg', 'Registry'], ['drv', 'Drivers'], ['del', 'Delivery'], ['book', 'Bookings & pay'], ['care', 'Complaints'], ['priv', 'Privacy']];
  function page(el) {
    if (!cloudOn()) { el.innerHTML = `<div class="card"><h3 style="margin-top:0">Cloud not set up on this copy</h3><p>Everything works offline on this phone. Automatic cloud backup, the Document Registry, secure driver links, delivery tracking and bookings start when Robotik Fix switches on the MyGarage cloud.</p><a class="btn wa block" target="_blank" rel="noopener" href="${waLink('Hello Robotik Fix, please connect my MyGarage to the cloud.')}">Ask Robotik Fix</a></div>`; return; }
    if (!CLOUD.token) { el.innerHTML = `<div class="card"><p>Sign in first.</p><button class="btn or block" id="si">Sign in</button></div>`; $('#si', el).onclick = () => go('fix', 'account'); return; }
    const t = nav.ctab || 'acct';
    el.innerHTML = `<div class="seg">${TABS.map(([k, l]) => `<button data-ct="${k}" class="${k === t ? 'on' : ''}">${l}</button>`).join('')}</div><div id="cb" style="margin-top:10px"></div>`;
    $$('[data-ct]', el).forEach(b => b.onclick = () => { nav.ctab = b.dataset.ct; page(el); });
    const cb = $('#cb', el); cb.innerHTML = '<p class="small muted">Loading…</p>';
    ({ acct: tabBackup, reg: tabRegistry, drv: tabDrivers, del: tabDelivery, book: tabBookings, care: tabCare, priv: tabPrivacy })[t](cb).catch(e => { cb.innerHTML = `<div class="card"><p>⚠️ ${esc(e.message)}</p></div>`; });
  }
  const restoreFlow = seq => sheet(`<h2>Restore ${seq ? 'version ' + seq : 'latest backup'}</h2><p class="small">Everything is downloaded and checked first. Your phone only changes if the whole restore succeeds.</p>
    <form id="rf"><label class="f">Backup password<input name="p" type="password"></label><button class="btn or block">Restore</button></form>
    <details style="margin-top:10px"><summary>Forgot the password? Use the recovery code</summary><form id="rcf"><label class="f">Recovery code<input name="c" autocapitalize="characters" placeholder="XXXXX-XXXXX-…"></label><label class="f">New backup password (10+ characters)<input name="n" type="password"></label><button class="btn block">Recover and restore</button></form></details>`, s => {
    const go2 = async (secret, raw) => { if (!confirm('Replace the records on this phone with this backup?')) return; try { await restoreFromCloud(secret, { seq, raw }); closeSheet(); } catch (x) { toast(x.message); } };
    $('#rf', s).onsubmit = e => { e.preventDefault(); go2(e.target.p.value); };
    $('#rcf', s).onsubmit = async e => { e.preventDefault(); if (e.target.n.value.length < 10) return toast('New password: at least 10 characters');
      try { const raw = await unlockWithCode(e.target.c.value, e.target.n.value); toast('Password reset with the recovery code'); go2(null, raw); } catch (x) { toast(x.message); } };
  });
  async function tabBackup(el) {
    const c = C();
    const vers = (await api('/rest/v1/mg_backup_versions?select=seq,device,created_at,merged,files&order=seq.desc&limit=10').catch(() => []));
    el.innerHTML = `<div class="card"><h3 style="margin-top:0">Automatic encrypted backup</h3>
      ${c.backupKey ? `<p>✅ On. Records and original photos/PDFs are encrypted on this phone, 15 seconds after each change. Every backup is a new version (last 10 kept).</p>
        <p class="small muted">Last backup: ${c.lastBackup ? new Date(c.lastBackup).toLocaleString('en-GB') + ' · version ' + (c.backupSeq || '—') : 'not yet'}${c.lastMerge ? ' · joined ' + c.lastMerge.added + ' record(s) from ' + esc(c.lastMerge.from || 'another phone') : ''}${c.backupError ? ' · ⚠️ ' + esc(c.backupError) : ''}</p>
        <div class="grid2"><button class="btn" id="bn">Back up now</button><button class="btn ghost" id="bp">Change password</button></div><button class="btn ghost block" id="bo" style="margin-top:8px">Turn off on this phone</button>`
      : `<p>Choose a backup password. Robotik Fix never sees it and cannot read your backup. You also get a one-time <b>recovery code</b> in case you forget the password.</p><div class="grid2"><button class="btn or" id="be">Turn on</button><button class="btn ghost" id="br">Restore from cloud</button></div>`}</div>
      ${vers && vers.length ? `<div class="card"><h3 style="margin-top:0">Backup versions</h3>${vers.map(v => `<div class="row between" style="padding:5px 0;border-top:1px solid var(--line)"><span class="small"><b>v${v.seq}</b> · ${new Date(v.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${esc(v.device || '')}${v.merged ? ' · merged' : ''}</span><button class="btn ghost sm" data-rv="${v.seq}">Restore</button></div>`).join('')}</div>` : ''}`;
    const prof = ((await api('/rest/v1/mg_profiles?select=phone,whatsapp_opt_in&user_id=eq.' + CLOUD.uid)) || [])[0] || {};
    el.insertAdjacentHTML('beforeend', `<div class="card"><h3 style="margin-top:0">WhatsApp alerts</h3><p class="small muted">Official Robotik Fix WhatsApp Business messages: expiry reminders, driver incidents, quotations with Accept/Decline buttons, payment receipts and delivery codes. Reply STOP at any time.</p>
      <form id="waf"><label class="f">WhatsApp number<input name="ph" inputmode="tel" value="${esc(prof.phone ? '0' + prof.phone.slice(3) : S.profile.phone || '')}"></label><label class="row"><input type="checkbox" name="ok" ${prof.whatsapp_opt_in ? 'checked' : ''} style="width:auto"> I agree to receive these WhatsApp messages</label><button class="btn block">Save</button></form></div>`);
    $('#waf', el).onsubmit = async e => { e.preventDefault(); const ph = intl(e.target.ph.value); if (!/^234[789][01]\d{8}$/.test(ph)) return toast('Enter a valid Nigerian mobile number');
      try { await api('/rest/v1/mg_profiles?on_conflict=user_id', 'POST', { user_id: CLOUD.uid, display_name: (S.profile.name || '').slice(0, 80) || null, phone: ph, whatsapp_opt_in: e.target.ok.checked }); toast(e.target.ok.checked ? 'WhatsApp alerts on' : 'WhatsApp alerts off'); } catch (x) { toast(x.message); } };
    if ($('#be', el)) $('#be', el).onclick = async () => { if (!(await requirePin('Cloud backup keeps its encryption key on this phone. It is only kept in a PIN-protected profile.'))) return; passSheet('Backup password', true, async p => { try { closeSheet(); await enableBackup(p); tabBackup(el); } catch (e) { toast(e.message); } }); };
    if ($('#br', el)) $('#br', el).onclick = () => restoreFlow(null);
    $$('[data-rv]', el).forEach(b => b.onclick = () => restoreFlow(Number(b.dataset.rv)));
    if ($('#bn', el)) $('#bn', el).onclick = () => backupNow(true).then(() => tabBackup(el));
    if ($('#bp', el)) $('#bp', el).onclick = () => sheet(`<h2>Change backup password</h2><form id="cp"><label class="f">Current password<input name="o" type="password"></label><label class="f">New password (10+)<input name="n" type="password"></label><button class="btn or block">Change</button></form>`, s => {
      $('#cp', s).onsubmit = async e => { e.preventDefault(); if (e.target.n.value.length < 10) return toast('At least 10 characters'); try { await changePassword(e.target.o.value, e.target.n.value); closeSheet(); toast('Backup password changed'); } catch (x) { toast(x.message); } }; });
    if ($('#bo', el)) $('#bo', el).onclick = () => { if (!confirm('Stop automatic backup on this phone? The cloud copy stays.')) return; delete c.backupKey; _save(); consent('cloud_backup', false); tabBackup(el); };
  }
  async function tabRegistry(el) {
    if (S.me) { el.innerHTML = driverDocsCard(); wireDriverDocs(el); return; }
    await syncDocs();
    const reg = await api('/rest/v1/mg_document_current?select=id,kind,title,version,expires_on,validity,status,local_id,share_with_drivers&owner=eq.' + CLOUD.uid + '&order=kind');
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
    const asg = await api('/rest/v1/mg_assignments?select=id,driver_name,status,offline_hours,started_at,vehicle_id,local_driver_id&owner=eq.' + CLOUD.uid + '&order=started_at.desc');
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
    const list = await api('/rest/v1/mg_deliveries?select=id,description,status,recipient_name,address,created_at,delivered_at,pod_name,mg_delivery_events(status,at,note)&owner=eq.' + CLOUD.uid + '&order=created_at.desc&limit=30');
    const docs = S.docs.filter(d => d.regId && !d.regCancelled);
    el.innerHTML = `<div class="card"><h3 style="margin-top:0">Deliver my papers</h3><p class="small muted">A Robotik Fix rider brings the physical document. The receiver gives the 6-digit code sent to their WhatsApp; the rider takes a photo as proof of delivery.</p>
      <form id="dlf"><label class="f">Document<select name="doc">${docs.map(d => `<option value="${d.regId}">${esc(d.type)} — ${esc(vname(d.vehicleId))}</option>`).join('')}<option value="">Other item</option></select></label>
      <label class="f">What to deliver<input name="desc" required minlength="2" maxlength="300" placeholder="e.g. New insurance certificate"></label>
      <label class="f">Receiver's name<input name="name" required maxlength="80" value="${esc(S.profile.name || '')}"></label>
      <label class="f">Receiver's WhatsApp number<input name="phone" required inputmode="tel" value="${esc(S.profile.phone || '')}"></label>
      <label class="f">Address<textarea name="addr" required minlength="5" maxlength="300"></textarea></label><label class="f">Area<input name="area" maxlength="60" placeholder="Lekki, Ikoyi, VI…"></label>
      <p class="small muted">Used only to deliver this item and to prove it arrived. If someone else is receiving it, tell them you have given us their name and number. <a href="privacy.html" target="_blank" rel="noopener">Privacy notice</a></p>
      <button class="btn or block">Request delivery</button></form></div>
      <h3>My deliveries</h3>${(list || []).map(x => `<div class="card"><div class="row between"><b>${esc(x.description)}</b>${chip(x.status, x.status === 'Delivered' ? 'green' : ['Failed', 'Cancelled', 'Returned'].includes(x.status) ? 'red' : 'amber')}</div>
        <div class="small muted">${esc(x.recipient_name)} · ${esc(x.address)}</div><div class="small" style="margin:6px 0">${(x.mg_delivery_events || []).sort((p, q) => p.at.localeCompare(q.at)).map(e => `✔︎ ${esc(e.status)} · ${new Date(e.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`).join('<br>')}${DSTEPS.slice(DSTEPS.indexOf(x.status) + 1).length && DSTEPS.includes(x.status) ? '<br><span class="muted">Next: ' + DSTEPS[DSTEPS.indexOf(x.status) + 1] + '</span>' : ''}</div>
        ${x.delivered_at ? `<div class="small">✅ Received by ${esc(x.pod_name)} · ${new Date(x.delivered_at).toLocaleString('en-GB')}</div>` : ''}</div>`).join('') || '<p class="small muted">No deliveries yet.</p>'}`;
    $('#dlf', el).onsubmit = async e => { e.preventDefault(); const f = e.target; const ph = intl(f.phone.value);
      if (!/^234[789][01]\d{8}$/.test(ph)) return toast('Enter a valid Nigerian mobile number');
      try { await rpc('mg_request_delivery', { p_source_type: f.doc.value ? 'document' : 'other', p_source: f.doc.value || null, p_description: f.desc.value.trim(), p_name: f.name.value.trim(), p_phone: ph, p_address: f.addr.value.trim(), p_area: f.area.value.trim() || null }); toast('Delivery requested'); tabDelivery(el); } catch (x) { toast(x.message); } };
  }
  // pay with an idempotency key per order: a second tap or a retry reuses the same checkout
  async function pay(body, btn) {
    const c = C(); c.idem = c.idem || {}; const k = body.quotation_id || body.renewal_id;
    c.idem[k] = c.idem[k] || ('pay-' + crypto.randomUUID().replace(/-/g, '')); _save();
    if (btn) { btn.disabled = true; btn.textContent = 'Opening Paystack…'; }
    try { const r = await fn('pay-init', Object.assign({}, body, { idempotency_key: c.idem[k] })); location.href = r.authorization_url; }
    catch (e) { toast(e.message); if (/Already paid/.test(e.message)) delete c.idem[k]; if (btn) { btn.disabled = false; btn.textContent = 'Try again'; } }
  }
  async function insuranceCard() {
    const [set, partners] = await Promise.all([api('/rest/v1/mg_settings?select=value&key=eq.insurance_sales').catch(() => []), api('/rest/v1/mg_insurance_partners?select=id,name,kind,naicom_licence,adapter&status=eq.approved').catch(() => [])]);
    const live = set && set[0] && set[0].value.enabled;
    if (!live || !partners.length) return `<div class="card"><h3 style="margin-top:0">🛡 Motor insurance</h3><p class="small">Robotik Fix does not sell insurance or collect premiums. Buying through licensed insurers in MyGarage opens after regulatory clearance. Meanwhile verify any certificate at <a href="https://askniid.org/" target="_blank" rel="noopener">askniid.org</a> or dial *565*11#.</p></div>`;
    return `<div class="card"><h3 style="margin-top:0">🛡 Motor insurance from licensed partners</h3><p class="small muted">You pay the insurer directly on their own secure page. Robotik Fix never receives your premium.</p>
      ${partners.map(p => `<div class="row between" style="padding:6px 0;border-top:1px solid var(--line)"><span><b>${esc(p.name)}</b><br><span class="small muted">NAICOM ${esc(p.naicom_licence)}</span></span><span><button class="btn sm" data-ins="${p.id}" data-ad="${esc(p.adapter || '')}" data-pr="third_party">Third party</button> <button class="btn ghost sm" data-ins="${p.id}" data-ad="${esc(p.adapter || '')}" data-pr="comprehensive">Comprehensive</button></span></div>`).join('')}</div>`;
  }
  async function tabBookings(el) {
    const [prov, books, quotes, pays, revs] = await Promise.all([
      api('/rest/v1/mg_public_providers?select=id,name,category,area,rating,reviews&order=name'), api('/rest/v1/mg_bookings?select=id,slot_at,status,provider_id,vehicle&owner=eq.' + CLOUD.uid + '&order=slot_at.desc&limit=30'),
      api('/rest/v1/mg_quotations?select=id,provider_id,items,subtotal,vat,total,status,valid_until&owner=eq.' + CLOUD.uid + '&order=created_at.desc&limit=30'), api('/rest/v1/mg_payments?select=id,reference,amount_kobo,status,paid_at,gateway,duplicate_of&owner=eq.' + CLOUD.uid + '&order=created_at.desc&limit=20'),
      api('/rest/v1/mg_reviews?select=booking_id&owner=eq.' + CLOUD.uid)]);
    const pname = id => (prov.find(p => p.id === id) || {}).name || 'Provider';
    const reviewed = new Set((revs || []).map(r => r.booking_id));
    const renew = (S.renewals || []).filter(r => r.remoteId && r.serverStatus === 'Quoted');
    el.innerHTML = `${renew.map(r => `<div class="card"><b>Renewal quote ready</b><p class="small">${esc(vname(r.vehicleId))} · ${money(r.serverAmount)}</p><button class="btn or block" data-pr="${r.remoteId}">Pay securely with Paystack</button></div>`).join('')}
      ${quotes.filter(q => ['Sent', 'Accepted'].includes(q.status)).map(q => `<div class="card doc-paper"><div class="row between"><b>🧾 Quotation · ${esc(pname(q.provider_id))}</b>${chip(q.status, q.status === 'Accepted' ? 'green' : 'amber')}</div>
        ${q.items.map(i => `<div class="row between small"><span>${esc(i.desc)} × ${i.qty}</span><span>${money(i.qty * i.unit)}</span></div>`).join('')}
        <div class="row between small"><span>VAT</span><span>${money(q.vat)}</span></div><div class="row between"><b>Total</b><b>${money(q.total)}</b></div><div class="small muted">Valid until ${fdate(q.valid_until)}</div>
        <div class="grid2" style="margin-top:8px">${q.status === 'Sent' ? `<button class="btn" data-qa="${q.id}">✅ Accept</button><button class="btn ghost" data-qd="${q.id}">Decline</button>` : `<button class="btn or" data-pq="${q.id}" style="grid-column:1/3">Pay ${money(q.total)} with Paystack</button>`}</div></div>`).join('')}
      ${await insuranceCard()}
      <div class="card"><h3 style="margin-top:0">Book a verified provider</h3>
      <form id="bkf"><label class="f">Provider<select name="p" required>${prov.map(p => `<option value="${p.id}">${esc(p.name)} — ${esc(p.category)}, ${esc(p.area || '')}${p.reviews ? ' · ★ ' + p.rating + ' (' + p.reviews + ')' : ''}</option>`).join('')}</select></label>${vehiclePicker(null, 'bkv')}
      <label class="f">Date and time<input name="slot" type="datetime-local" required></label><label class="f">What do you need?<textarea name="notes" maxlength="1000"></textarea></label><p class="small muted">The provider you choose and Robotik Fix see your vehicle, plate, the time and what you write, to handle this booking. <a href="privacy.html" target="_blank" rel="noopener">Privacy notice</a></p><button class="btn or block" ${prov.length ? '' : 'disabled'}>Request booking</button></form>
      <a class="small" href="portal.html" target="_blank" rel="noopener">See all verified providers and reviews →</a></div>
      <h3>My bookings</h3>${books.map(b => `<div class="card"><div class="row between"><span><b>${esc(pname(b.provider_id))}</b><br><span class="small muted">${new Date(b.slot_at).toLocaleString('en-GB')} · ${esc((b.vehicle || {}).plate || '')}</span></span>${chip(b.status, b.status === 'Completed' ? 'green' : b.status === 'Cancelled' ? 'red' : 'amber')}</div>
        <div class="row wrap" style="margin-top:6px">${['Requested', 'Confirmed'].includes(b.status) ? `<button class="btn ghost sm" data-bc="${b.id}">Cancel</button>` : ''}${b.status === 'Completed' && !reviewed.has(b.id) ? `<button class="btn sm" data-rate="${b.id}" data-p="${b.provider_id}">★ Rate</button>` : ''}${b.status !== 'Requested' ? `<button class="btn ghost sm" data-cpl="${b.id}">Report a problem</button>` : ''}</div></div>`).join('') || '<p class="small muted">No bookings yet.</p>'}
      <h3>Payments</h3>${pays.map(p => `<div class="row between small" style="padding:4px 0"><span>${esc(p.reference)}${p.duplicate_of ? ' · duplicate, refunded automatically' : ''}</span><span>${money(p.amount_kobo / 100)} ${chip(p.status, ['success'].includes(p.status) ? 'green' : ['initialized', 'partially_refunded'].includes(p.status) ? 'amber' : 'red')}</span></div>`).join('') || '<p class="small muted">None yet.</p>'}`;
    $$('[data-pq]', el).forEach(b => b.onclick = () => pay({ quotation_id: b.dataset.pq }, b));
    $$('[data-pr]', el).forEach(b => b.onclick = () => pay({ renewal_id: b.dataset.pr }, b));
    $$('[data-ins]', el).forEach(b => b.onclick = async () => { const v = V(curV()) || S.vehicles[0] || {};
      try { const r = await fn('insurance-checkout', { partner_id: b.dataset.ins, adapter: b.dataset.ad, product: b.dataset.pr, vehicle: { plate: v.plate, make: v.make, model: v.model, year: v.year } }); location.href = r.checkout_url; } catch (e) { toast(e.message); } });
    $$('[data-qa],[data-qd]', el).forEach(b => b.onclick = async () => { try { toast(await rpc('mg_quote_respond', { p_quote: b.dataset.qa || b.dataset.qd, p_accept: !!b.dataset.qa })); tabBookings(el); } catch (e) { toast(e.message); } });
    $$('[data-bc]', el).forEach(b => b.onclick = async () => { if (!confirm('Cancel this booking?')) return; try { await rpc('mg_booking_set', { p_booking: b.dataset.bc, p_status: 'Cancelled' }); tabBookings(el); } catch (e) { toast(e.message); } });
    $$('[data-rate]', el).forEach(b => b.onclick = () => sheet(`<h2>Rate ${esc(pname(b.dataset.p))}</h2><form id="rvf"><div class="row" id="stars">${[1, 2, 3, 4, 5].map(n => `<label style="font-size:28px"><input type="radio" name="r" value="${n}" style="width:auto" ${n === 5 ? 'checked' : ''}>${'★'.repeat(n)}</label>`).join('')}</div><label class="f">Your review (shown publicly, without your name)<textarea name="t" maxlength="1000"></textarea></label><button class="btn or block">Publish</button></form>`, s => {
      $('#rvf', s).onsubmit = async e => { e.preventDefault(); try { await api('/rest/v1/mg_reviews', 'POST', { booking_id: b.dataset.rate, provider_id: b.dataset.p, rating: Number(e.target.r.value), body: e.target.t.value.trim() || null }); closeSheet(); toast('Thank you for your review'); tabBookings(el); } catch (x) { toast(x.message); } }; }));
    $$('[data-cpl]', el).forEach(b => b.onclick = () => complaintForm({ booking: b.dataset.cpl }, () => { nav.ctab = 'care'; go('svc', 'cloud'); }));
    $('#bkf', el).onsubmit = async e => { e.preventDefault(); const f = e.target; const v = V($('#bkv', el).value) || {};
      const slot = new Date(f.slot.value); if (!(slot > new Date())) return toast('Choose a future time');
      try { await api('/rest/v1/mg_bookings', 'POST', { provider_id: f.p.value, vehicle: { name: v.name, plate: v.plate, make: v.make, model: v.model, year: v.year }, slot_at: slot.toISOString(), notes: f.notes.value.slice(0, 1000) }); toast('Booking requested — the provider will confirm'); tabBookings(el); } catch (x) { toast(x.message); } };
  }
  const CPL_CATS = ['Poor workmanship', 'Overcharging', 'No-show / delay', 'Damage to vehicle', 'Payment problem', 'Delivery problem', 'Rude conduct', 'Privacy', 'Other'];
  function complaintForm(link, after) {
    sheet(`<h2>Report a problem</h2><p class="small muted">Robotik Fix customer care answers within 7 days. If you are not satisfied with the provider's answer you can escalate it as a dispute.</p>
      <form id="cpf"><label class="f">What happened?<select name="c">${CPL_CATS.map(c => `<option>${esc(c)}</option>`).join('')}</select></label><label class="f">Details (10+ characters)<textarea name="d" minlength="10" maxlength="2000" required></textarea></label><label class="f">What would put it right?<input name="o" maxlength="300" placeholder="e.g. redo the work, partial refund"></label><button class="btn or block">Send</button></form>`, s => {
      $('#cpf', s).onsubmit = async e => { e.preventDefault(); const f = e.target;
        try { await rpc('mg_complaint_open', { p_category: f.c.value, p_description: f.d.value.trim(), p_booking: link.booking || null, p_payment: link.payment || null, p_delivery: link.delivery || null, p_outcome: f.o.value.trim() || null }); closeSheet(); toast('Complaint received'); after && after(); } catch (x) { toast(x.message); } };
    });
  }
  async function tabCare(el) {
    const list = await api('/rest/v1/mg_complaints?select=id,category,status,created_at,sla_due,resolution,mg_complaint_messages(role,body,at)&owner=eq.' + CLOUD.uid + '&order=created_at.desc');
    el.innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn or grow" id="newc">Report a problem</button></div>` + ((list || []).map(c => `<div class="card"><div class="row between"><b>${esc(c.category)}</b>${chip(c.status, c.status === 'resolved' ? 'green' : c.status === 'rejected' ? 'red' : 'amber')}</div>
      <div class="small muted">Opened ${fdate(c.created_at.slice(0, 10))} · answer due by ${fdate(c.sla_due.slice(0, 10))}</div>
      ${(c.mg_complaint_messages || []).sort((a, b) => a.at.localeCompare(b.at)).map(m => `<div class="thread"><b>${{ customer: 'You', provider: 'Provider', staff: 'Robotik Fix care' }[m.role]}</b><br>${esc(m.body)}</div>`).join('')}
      ${['open', 'in_review', 'escalated'].includes(c.status) ? `<form class="row" data-cm="${c.id}" style="margin-top:8px"><input name="m" placeholder="Reply…" style="flex:1;padding:9px;border-radius:10px;border:1.5px solid var(--line);background:var(--bg)"><button class="btn sm">Send</button></form>${c.status !== 'escalated' ? `<button class="btn ghost sm" data-esc="${c.id}" style="margin-top:6px">Not resolved? Escalate to Robotik Fix</button>` : '<p class="small">⚖️ Escalated — Robotik Fix will decide.</p>'}` : `<p class="small"><b>Outcome:</b> ${esc(c.resolution || '')}</p>`}</div>`).join('') || empty('🛟', 'No complaints. We hope it stays that way!'));
    $('#newc', el).onclick = () => complaintForm({}, () => tabCare(el));
    $$('[data-cm]', el).forEach(f => f.onsubmit = async e => { e.preventDefault(); if (!f.m.value.trim()) return; try { await rpc('mg_complaint_message', { p_complaint: f.dataset.cm, p_body: f.m.value.trim() }); tabCare(el); } catch (x) { toast(x.message); } });
    $$('[data-esc]', el).forEach(b => b.onclick = async () => { if (!confirm('Escalate this complaint to Robotik Fix for a decision?')) return; try { await rpc('mg_complaint_escalate', { p_complaint: b.dataset.esc }); tabCare(el); } catch (x) { toast(x.message); } });
  }
  async function tabPrivacy(el) {
    const reqs = await api('/rest/v1/mg_dsr?select=kind,status,created_at,due_at,response&user_id=eq.' + CLOUD.uid + '&order=created_at.desc');
    el.innerHTML = `<div class="card"><h3 style="margin-top:0">🛡 Your data</h3><p class="small">Your vehicle records live on this phone. With cloud on, Robotik Fix processes the data listed in the <a href="privacy.html" target="_blank" rel="noopener">privacy notice</a> under the Nigeria Data Protection Act 2023.</p>
      <div class="grid2"><button class="btn" id="dx">Download my data</button><button class="btn ghost" id="dc">Correct my data</button></div><button class="btn ghost block" id="dd" style="margin-top:8px;color:var(--red)">Delete my account</button></div>
      <h3>My requests</h3>${(reqs || []).map(r => `<div class="card small"><div class="row between"><b>${esc(r.kind)}</b>${chip(r.status, r.status === 'completed' ? 'green' : r.status === 'refused' ? 'red' : 'amber')}</div>Made ${fdate(r.created_at.slice(0, 10))} · due ${fdate(r.due_at.slice(0, 10))}${r.response ? '<br>' + esc(r.response) : ''}</div>`).join('') || '<p class="small muted">None.</p>'}`;
    $('#dx', el).onclick = async () => { try { const d = await rpc('mg_export_my_data'); const blob = new Blob([JSON.stringify({ server: d, this_phone: coreData() }, null, 1)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'mygarage-my-data.json'; a.click(); toast('Your data was downloaded'); } catch (e) { toast(e.message); } };
    $('#dc', el).onclick = async () => { const what = prompt('What should be corrected?'); if (!what) return; try { await rpc('mg_dsr_open', { p_kind: 'correction', p_details: what }); tabPrivacy(el); } catch (e) { toast(e.message); } };
    $('#dd', el).onclick = async () => { if (!confirm('Ask Robotik Fix to delete your account and cloud data? Payment records are kept (anonymised) for tax law. Records on this phone stay until you erase them in Settings.')) return;
      try { await rpc('mg_dsr_open', { p_kind: 'erasure', p_details: 'Requested in the app' }); toast('Deletion requested — done within 30 days'); tabPrivacy(el); } catch (e) { toast(e.message); } };
  }

  /* ---------- wiring into the v3.9 app (nothing removed) ---------- */
  G3.cloud = '<path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 9.2 4.5 4.5 0 0 0 7 18z"/><path d="M12 11v5m-2.5-2.5L12 16l2.5-2.5"/>';
  const tile = ['cloud', 'cloud', 'Cloud, Bookings & Delivery', 'blue'];
  TILE_GROUPS[1][1].push(tile); TILE.cloud = tile;
  SVC_INTRO.cloud = 'Automatic encrypted backup, document registry, secure driver links, delivery tracking, bookings and payments.';
  SVC.cloud = page;
  // 01 insurance: renewals never take premiums (the server refuses to quote them); say so where the customer chooses
  const _renew = SVC.renew;
  SVC.renew = el => { _renew(el); el.insertAdjacentHTML('afterbegin', `<div class="card small" style="border-left:4px solid var(--amber,#d97706)">🛡 <b>Insurance:</b> Robotik Fix does not sell insurance or collect premiums. We can verify cover (NIID) and, once regulatory clearance is in place, send you to a licensed insurer's own checkout under Cloud → Bookings & pay.</div>`); };
  const _wallet = SVC.wallet;
  SVC.wallet = el => { _wallet(el); if (S.me && S.me.server) { const d = document.createElement('div'); d.innerHTML = driverDocsCard(); el.prepend(d); wireDriverDocs(d); } };
  save = function () { _save(); schedule(); };    // eslint-disable-line no-global-assign
  function handleHash() {
    const m = /^#(sjoin|paid)(?:=([\w.-]+))?/.exec(location.hash); if (!m) return;
    history.replaceState(null, '', location.pathname + location.search);
    if (m[1] === 'paid') return setTimeout(() => { toast('Checking your payment. The result shows under Payments once Paystack confirms it.'); nav.ctab = 'book'; go('svc', 'cloud'); }, 400);
    setTimeout(() => {
      if (!cloudOn()) return toast('This copy of MyGarage is not connected to the cloud');
      const run = () => acceptInvite(m[2]).catch(e => sheet(`<h2>⚠️ Invite not accepted</h2><p>${esc(e.message)}</p><p class="small muted">Ask the owner to send a new invite.</p><button class="btn block" id="ok">OK</button>`, el => $('#ok', el).onclick = closeSheet));
      // 5.7.2: signed in or not, joining is always the person's own choice (records saved later go to the owner who sent the link)
      if (CLOUD.token) return sheet(`<h2>🧑‍✈️ Become a driver?</h2><p>This link connects your phone to another person's vehicle. After you join, the fuel, trips, checks and incident reports you save are sent to that owner.</p><p class="small muted">${S.me && S.me.server ? 'You are already connected to a vehicle. Joining replaces that connection. ' : ''}Join only if you know the owner and expected this invite.</p><button class="btn or block" id="sjy" type="button">Join as driver</button><button class="btn ghost block" id="sjn" type="button" style="margin-top:8px">Not now</button>`, el => { $('#sjn', el).onclick = closeSheet; $('#sjy', el).onclick = () => { closeSheet(); run(); }; });
      sheet(`<h2>🧑‍✈️ Join as driver</h2><p class="small">Create your MyGarage driver account (or sign in) to accept the invite.</p><form id="jf"><label class="f">Email<input name="email" type="email" autocomplete="email" required></label><label class="f">Password<input name="password" type="password" autocomplete="current-password" minlength="8" required></label><p class="small muted">The vehicle owner will see the trips, checks and fuel records you send. By creating an account you accept the <a href="https://app.robotikfix.com/legal/terms.html" target="_blank" rel="noopener">Terms of use</a>. <a href="privacy.html" target="_blank" rel="noopener">Privacy notice</a></p><div class="grid2"><button class="btn ghost" type="button" id="jin">Sign in</button><button class="btn or">Create account</button></div><button type="button" class="btn ghost block" id="fgj" style="margin-top:8px">Forgot password?</button></form>`, el => {
        $('#fgj', el).onclick = () => forgotCloud($('#jf', el));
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
    const box = $('#wopts', view), item = `<button id="wcr" type="button"><span class="rf3d">${ico('lock')}</span><span class="grow">Sign in and restore from the cloud<span>Your encrypted MyGarage cloud backup</span></span><span class="chev" aria-hidden="true">›</span></button>`;
    box ? box.insertAdjacentHTML('afterbegin', item) : view.insertAdjacentHTML('beforeend', '<div class="menu2">' + item + '</div>');
    $('#wcr', view).onclick = () => sheet(`<h2>Sign in</h2><p class="small muted">Use the email and password of your MyGarage cloud account.</p><form id="wsf"><label class="f">Email<input name="email" type="email" autocomplete="email" required></label><label class="f">Password<input name="password" type="password" autocomplete="current-password" minlength="8" required></label><button class="btn or block">Continue</button><button type="button" class="btn ghost block" id="fgw" style="margin-top:8px">Forgot password?</button></form>`, el => {
      $('#fgw', el).onclick = () => forgotCloud($('#wsf', el));
      $('#wsf', el).onsubmit = async e => { e.preventDefault(); const f = e.target;
        try { const a = await api('/auth/v1/token?grant_type=password', 'POST', { email: f.email.value.trim(), password: f.password.value }, false); setSession(a); closeSheet();
          restoreFlow(null);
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
  // v5.2: signing out also wipes the owner's papers that were shared to this phone for offline use
  const _signOut = window.signOut;
  if (typeof _signOut === 'function') window.signOut = function () { try { if (S && !SEC.st.locked && C().grant) { purgePapers('signed_out'); delete C().grant; } } catch (e) { } return _signOut.apply(this, arguments); };
  return { init, on, backupNow, restoreFromCloud, enableBackup, secureInvite, acceptInvite, pullDriverRecords, pushDriverRecords, renewGrant, verifyGrant, registerDoc, syncAll, grantValid, driverDocsCard, wireDriverDocs };
})();
MGC.init();
