'use strict';
/* MotaMi by Robotik v3.9 — security layer (loaded first).
   01 profiles: each person on a shared phone gets separate storage + attachment database, optional PIN that
      ENCRYPTS that profile's records and files at rest (AES-GCM, PBKDF2-SHA256 310k).
   02 driver links: per-driver secret, expiring invites, HMAC-signed driver updates and owner receipts,
      replay protection, revocation by key rotation, updates only accepted for the driver's assigned vehicle.
   03 encrypted driver wallet: owner sends an AES-GCM wallet file (24/48 h), versioned, revocable by key rotation.
   04 full encrypted backup including photos/PDFs.   05 complete erase.   07 import validation.
   Limits (documented in README): without the Robotik cloud there is no server to vouch for an invite's sender, and
   expiry is enforced by the app, not by a server. */
const SEC = (() => {
  const BASE = 'robotik-mygarage-v3', PKEY = BASE + ':profiles', ACT = BASE + ':active', LEGACY_FILES = 'mygarage-v3-files';
  const ID_RE = /^[A-Za-z0-9_-]{1,64}$/, DATE_RE = /^\d{4}-\d{2}-\d{2}$/, MIME_RE = /^[\w.+-]{1,40}\/[\w.+-]{1,80}$/;
  const te = new TextEncoder(), td = new TextDecoder();
  const b64 = buf => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  const ub64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const b64u = buf => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const ub64u = s => ub64(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4));
  const rnd = n => crypto.getRandomValues(new Uint8Array(n));
  const ITER = 310000;

  /* ---------- profiles ---------- */
  function profiles() {
    let p = null; try { p = JSON.parse(localStorage.getItem(PKEY)); } catch (e) { }
    if (Array.isArray(p) && p.length && p.every(x => x && ID_RE.test(x.id))) return p;
    p = [{ id: 'p1', name: 'My garage', created: new Date().toISOString(), migrateFiles: true }];
    try { const old = localStorage.getItem(BASE); if (old !== null) { localStorage.setItem(BASE + ':p:p1', old); localStorage.removeItem(BASE); } localStorage.setItem(PKEY, JSON.stringify(p)); } catch (e) { }
    return p;
  }
  const saveProfiles = p => localStorage.setItem(PKEY, JSON.stringify(p));
  function active() { const p = profiles(); let id = null; try { id = localStorage.getItem(ACT); } catch (e) { } return p.find(x => x.id === id) || p[0]; }
  const storageKey = (id = active().id) => BASE + ':p:' + id;
  const filesDb = (id = active().id) => 'mygarage-v3-files:' + id;
  function setActive(id) { localStorage.setItem(ACT, id); try { sessionStorage.clear(); } catch (e) { } location.reload(); }

  /* ---------- crypto primitives ---------- */
  async function pinKey(pin, salt, iter = ITER) {
    const base = await crypto.subtle.importKey('raw', te.encode(pin), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function encBytes(key, bytes) { const iv = rnd(12); const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes); return { iv: b64(iv), ct: b64(ct) }; }
  async function decBytes(key, o) { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(o.iv) }, key, ub64(o.ct))); }
  const encJSON = async (key, obj) => encBytes(key, te.encode(JSON.stringify(obj)));
  const decJSON = async (key, o) => JSON.parse(td.decode(await decBytes(key, o)));
  async function hmac(secret, msg) { const k = await crypto.subtle.importKey('raw', ub64u(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return b64u(await crypto.subtle.sign('HMAC', k, te.encode(msg))); }
  async function hmacOk(secret, msg, sig) { const k = await crypto.subtle.importKey('raw', ub64u(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']); try { return await crypto.subtle.verify('HMAC', k, ub64u(sig), te.encode(msg)); } catch (e) { return false; } }
  async function walletKey(secret, did, kv) {
    const base = await crypto.subtle.importKey('raw', ub64u(secret), 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: te.encode('mygarage-wallet-v1'), info: te.encode(did + ':' + kv) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const newSecret = () => b64u(rnd(32));

  /* ---------- session state for the active profile ---------- */
  const st = { key: null, kid: '', keys: {}, locked: false, pending: null, saving: false };
  function envelope(raw) { try { const o = JSON.parse(raw); return o && o.enc === 1 && o.iv && o.ct ? o : null; } catch (e) { return null; } }
  function isLockedAtStart() { const p = active(); if (!p.lock) return false; const raw = localStorage.getItem(storageKey()); return !!(raw && envelope(raw)) || !!p.lock; }
  st.locked = isLockedAtStart();
  async function persist(key, obj) {
    st.pending = obj; if (st.saving) return; st.saving = true;
    try { while (st.pending) { const o = st.pending; st.pending = null; const e = await encJSON(st.key, o); localStorage.setItem(key, JSON.stringify(Object.assign({ enc: 1 }, e))); } }
    catch (e) { console.error(e); } finally { st.saving = false; }
  }
  async function keyFor(L, pin, id) { const key = await pinKey(pin, ub64(L.salt), L.iter); try { if (td.decode(await decBytes(key, L.check)) !== 'mygarage-ok:' + id) return null; } catch (e) { return null; } return key; }
  async function unlock(pin) {
    const p = active(), L = p.lock; if (!L) return null;
    const key = await keyFor(L, pin, p.id); if (!key) return null;
    const raw = localStorage.getItem(storageKey()), env = raw && envelope(raw);
    const data = env ? await decJSON(key, env) : (raw ? JSON.parse(raw) : null);
    st.key = key; st.kid = L.kid || ''; st.keys = { [st.kid]: key }; st.locked = false; try { sessionStorage.setItem('mg3-unlocked', p.id); } catch (e) { }
    return data;
  }
  /* v5.2.1 crash-safe PIN set / change / migration of an unencrypted profile:
     1) the new lock is written as lockNext (the old state stays valid)   2) the encrypted records are staged under ':next'
     3) every file is re-sealed with the new key (files say which key sealed them)   4) commit: records + lock switch, staging removed.
     If the phone dies or the tab closes in between, nothing is lost: the next start asks for the NEW PIN and finishes. */
  async function setPin(pin, data) {
    const p = active(), salt = rnd(16), key = await pinKey(pin, salt), kid = b64u(rnd(6));
    const check = await encBytes(key, te.encode('mygarage-ok:' + p.id));
    let ps = profiles(), me = ps.find(x => x.id === p.id); me.lockNext = { salt: b64(salt), iter: ITER, check, kid }; saveProfiles(ps);
    await finishPin(key, kid, data);
  }
  async function finishPin(key, kid, data) {
    const p = active();
    const e = await encJSON(key, data); localStorage.setItem(storageKey() + ':next', JSON.stringify(Object.assign({ enc: 1 }, e)));
    st.keys[kid] = key;
    for (const k of await FILESTORE.keys()) { const v = await tx('readonly', s => s.get(k)); if (v && v.enc && v.kid === kid) continue; const blob = await openBlob(st.key, v); const nv = await sealBlob(key, blob, kid); await tx('readwrite', s => s.put(nv, k)); }
    localStorage.setItem(storageKey(), localStorage.getItem(storageKey() + ':next'));
    const ps = profiles(), me = ps.find(x => x.id === p.id); me.lock = me.lockNext; delete me.lockNext; saveProfiles(ps);
    localStorage.removeItem(storageKey() + ':next');
    st.key = key; st.kid = kid; st.keys = { [kid]: key }; st.locked = false;
  }
  // an interrupted migration: the NEW PIN completes it (records come from the staged copy, which is complete)
  const pendingPin = () => !!active().lockNext;
  async function resumePin(pin) {
    const p = active(), L = p.lockNext; if (!L) return null;
    const key = await keyFor(L, pin, p.id); if (!key) return null;
    const staged = envelope(localStorage.getItem(storageKey() + ':next') || '');
    let data = staged ? await decJSON(key, staged) : null;
    if (!data) { const raw = localStorage.getItem(storageKey()), env = raw && envelope(raw); if (env && p.lock) return null; data = raw ? JSON.parse(raw) : null; }
    if (p.lock && !st.key) return null;           // changing an existing PIN: unlock with the old PIN first, then the new one
    await finishPin(key, L.kid, data);
    return data;
  }
  async function removePin(data) {
    await reencryptFiles(st.key, null);
    const ps = profiles(), me = ps.find(x => x.id === active().id); delete me.lock; saveProfiles(ps);
    st.key = null; st.kid = ''; st.keys = {}; localStorage.setItem(storageKey(), JSON.stringify(data));
  }
  function lockNow() { st.key = null; st.keys = {}; st.locked = true; try { sessionStorage.removeItem('mg3-session'); sessionStorage.removeItem('mg3-unlocked'); } catch (e) { } }

  /* ---------- attachment store (per profile, encrypted when PIN is set) ---------- */
  let dbp = null;
  function openDb(name = filesDb()) {
    return new Promise((res, rej) => { const r = indexedDB.open(name, 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  }
  async function db() {
    if (dbp) return dbp;
    dbp = (async () => {
      const d = await openDb(); const p = active();
      if (p.migrateFiles) { // one-time move of v3.0–3.8 attachments into profile p1
        try {
          const old = await openDb(LEGACY_FILES);
          const all = await new Promise((res, rej) => { const out = []; const q = old.transaction('files').objectStore('files').openCursor(); q.onsuccess = () => { const c = q.result; if (c) { out.push([c.key, c.value]); c.continue(); } else res(out); }; q.onerror = () => rej(q.error); });
          await new Promise((res, rej) => { const t = d.transaction('files', 'readwrite'); all.forEach(([k, v]) => t.objectStore('files').put(v, k)); t.oncomplete = res; t.onerror = () => rej(t.error); });
          old.close(); indexedDB.deleteDatabase(LEGACY_FILES);
        } catch (e) { }
        const ps = profiles(); const me = ps.find(x => x.id === p.id); delete me.migrateFiles; saveProfiles(ps);
      }
      return d;
    })();
    return dbp;
  }
  const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('files', mode); const q = fn(t.objectStore('files')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  // v5.2.1: sealed files carry the id of the PIN key that sealed them (kid), so an interrupted PIN migration can be resumed
  async function sealBlob(key, blob, kid) { if (!key) return blob; const e = await encBytes(key, await blob.arrayBuffer()); return { enc: 1, kid: kid || st.kid || '', type: blob.type || 'application/octet-stream', iv: e.iv, ct: e.ct }; }
  async function openBlob(key, v) { if (!v || !v.enc) return v; const k = v.kid && st.keys[v.kid] ? st.keys[v.kid] : key; if (!k) throw Error('Locked'); return new Blob([await decBytes(k, v)], { type: v.type }); }
  const FILESTORE = {
    async put(id, blob) { if (!ID_RE.test(id)) throw Error('Bad file id'); const v = await sealBlob(st.key, blob); return tx('readwrite', s => s.put(v, id)); },
    async get(id) { if (!ID_RE.test(id)) return null; return openBlob(st.key, await tx('readonly', s => s.get(id))); },
    async del(id) { try { await tx('readwrite', s => s.delete(id)); } catch (e) { } },
    async keys() { return tx('readonly', s => s.getAllKeys()); }
  };
  async function reencryptFiles(fromKey, toKey) {
    const keys = await FILESTORE.keys();
    for (const k of keys) { const v = await tx('readonly', s => s.get(k)); const blob = await openBlob(fromKey, v); const nv = await sealBlob(toKey, blob); await tx('readwrite', s => s.put(nv, k)); }
  }

  /* ---------- erase ---------- */
  function delDb(name) { return new Promise(res => { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = () => res(); }); }
  async function eraseProfile(id) {
    if (dbp) { try { (await dbp).close(); } catch (e) { } dbp = null; }
    localStorage.removeItem(storageKey(id)); await delDb(filesDb(id));
    const ps = profiles().filter(x => x.id !== id);
    if (ps.length) saveProfiles(ps); else { localStorage.removeItem(PKEY); }
    localStorage.removeItem(ACT); try { sessionStorage.clear(); } catch (e) { }
  }
  async function eraseEverything() {
    for (const p of profiles()) await eraseProfile(p.id);
    for (const k of Object.keys(localStorage)) if (k.startsWith(BASE) || k.startsWith('robotik-mygarage-v1')) localStorage.removeItem(k);
    await delDb(LEGACY_FILES); await delDb('mygarage-v3-files');
    try { if (indexedDB.databases) for (const d of await indexedDB.databases()) if (d.name && d.name.startsWith('mygarage')) await delDb(d.name); } catch (e) { }
    try { for (const k of await caches.keys()) if (k.startsWith('mygarage')) await caches.delete(k); } catch (e) { }
    try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch (e) { }
    try { sessionStorage.clear(); } catch (e) { }
  }

  /* ---------- 07 validation of anything that comes from outside ---------- */
  const STR_MAX = 5000;
  function cleanAtt(a) { if (!a || typeof a !== 'object' || !ID_RE.test(a.id)) return undefined; return { id: a.id, name: String(a.name || 'file').slice(0, 200), type: MIME_RE.test(a.type || '') ? a.type : 'application/octet-stream', size: Number(a.size) || 0, ...(a.tag ? { tag: String(a.tag).slice(0, 20) } : {}) }; }
  function cleanVal(k, v, depth) {
    if (v === null || v === undefined) return v;
    if (k === 'att' || k === 'photo') return cleanAtt(v);
    if (k === 'pics') return Array.isArray(v) ? v.slice(0, 20).map(cleanAtt).filter(Boolean) : [];
    if (/(^id$|Id$)/.test(k)) return typeof v === 'string' && (v === '' || ID_RE.test(v)) ? v : undefined;
    if (typeof v === 'string') return v.slice(0, STR_MAX);
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (typeof v === 'boolean') return v;
    if (Array.isArray(v)) return depth > 3 ? [] : v.slice(0, 200).map(x => typeof x === 'object' ? cleanObj(x, depth + 1) : cleanVal('', x, depth + 1)).filter(x => x !== undefined);
    if (typeof v === 'object') return depth > 3 ? {} : cleanObj(v, depth + 1);
    return undefined;
  }
  function cleanObj(o, depth = 0) {
    const out = {};
    for (const [k, v] of Object.entries(o || {})) { if (!/^[A-Za-z0-9_]{1,40}$/.test(k) || k === '__proto__') continue; const c = cleanVal(k, v, depth); if (c !== undefined) out[k] = c; }
    return out;
  }
  function cleanRecord(r, { newIds } = {}) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
    let id = r.id; if (!ID_RE.test(String(id || ''))) { if (!newIds) return null; id = (crypto.randomUUID ? crypto.randomUUID() : b64u(rnd(12))); }
    const o = cleanObj(r); o.id = id;
    for (const f of ['date', 'expiry', 'issueDate', 'nextDate', 'licenceExpiry', 'extExpiry', 'odoDate', 'neededBy']) if (o[f] !== undefined && o[f] !== '' && !DATE_RE.test(o[f])) delete o[f];
    return o;
  }
  const STORES = ['vehicles', 'drivers', 'fuel', 'trips', 'maint', 'docs', 'expenses', 'fixdocs', 'requests', 'orders', 'ddocs', 'glovebox', 'garages', 'checks', 'renewals', 'incidents', 'aiLib'];
  function cleanData(d, opts = {}) {
    if (!d || typeof d !== 'object') throw Error('Invalid data');
    const out = {};
    for (const s of STORES) { const arr = Array.isArray(d[s]) ? d[s] : []; const seen = new Set(); out[s] = arr.slice(0, 5000).map(r => cleanRecord(r, opts)).filter(r => r && !seen.has(r.id) && seen.add(r.id)); }
    out.vehicles = out.vehicles.slice(0, 10);
    out.profile = cleanObj(d.profile || {}); out.settings = cleanObj(d.settings || {}); out.rem = {};
    for (const [k, v] of Object.entries(d.rem || {})) if (typeof k === 'string' && k.length < 200 && v && typeof v === 'object') out.rem[k.slice(0, 200)] = cleanObj(v);
    if (d.owner) out.owner = cleanObj(d.owner); if (d.me) out.me = cleanObj(d.me);
    return out;
  }

  /* ---------- 02 signed driver links ---------- */
  const b64e = o => b64u(te.encode(JSON.stringify(o)));
  const b64d = s => JSON.parse(td.decode(ub64u(s)));
  async function signLink(secret, obj) { const body = b64e(obj); return body + '.' + await hmac(secret, body); }
  async function readSigned(code, secretFor) {
    const [body, sig] = String(code).split('.');
    if (!body || !sig) throw Error('This link is from an older app version — ask for it to be sent again');
    const p = b64d(body); const secret = secretFor(p);
    if (!secret) throw Error('This link is not from a driver or owner linked on this phone');
    if (!(await hmacOk(secret, body, sig))) throw Error('This link failed its security check and was not used');
    return p;
  }

  /* ---------- 04 full encrypted backup / 03 wallet files ---------- */
  async function encryptWithPass(pass, obj) { const salt = rnd(16), key = await pinKey(pass, salt); const e = await encJSON(key, obj); return { kdf: { salt: b64(salt), iter: ITER }, iv: e.iv, ct: e.ct }; }
  async function decryptWithPass(pass, env) { const key = await pinKey(pass, ub64(env.kdf.salt), env.kdf.iter); return decJSON(key, env); }
  const blobToB64 = async b => b64(await b.arrayBuffer());
  const b64ToBlob = (s, type) => new Blob([ub64(s)], { type });

  return {
    ID_RE, profiles, active, saveProfiles, setActive, storageKey, filesDb, st, unlock, setPin, removePin, persist, envelope, pendingPin, resumePin, lockNow,
    FILESTORE, eraseProfile, eraseEverything, cleanData, cleanRecord, cleanObj, signLink, readSigned, b64e, b64d, newSecret,
    walletKey, encJSON, decJSON, encryptWithPass, decryptWithPass, blobToB64, b64ToBlob, hmac
  };
})();
