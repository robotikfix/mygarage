'use strict';
/* v5.5.4: moving MyGarage from its old address (robotikfix.github.io/mygarage) to its new one
   (mygarage.robotikfix.com). Each address keeps its own records in the browser, so the records are handed over
   once, on this phone, from the old page to the new one:
     1. The old page opens the new page in a window it controls.
     2. The new page says "ready" to the old page, and only to the old page's exact address.
     3. The old page sends the records and files straight to the new page (never to a server).
     4. The new page checks where they came from, asks before replacing anything, stores them and says "done".
   If a window cannot be opened (some installed apps block it), the old page falls back to the encrypted backup file.
   The old page keeps its copy; the owner can erase it later from Settings once happy. */
const MOVE = (() => {
  const OLD = 'https://robotikfix.github.io', NEW = 'https://mygarage.robotikfix.com';
  const here = location.origin;
  const cfgOn = () => !!((window.MG_CONFIG || {}).moveTo);
  const testOn = () => { try { if (/[?&]movetest=1\b/.test(location.search)) localStorage.setItem('mg-movetest', '1'); return localStorage.getItem('mg-movetest') === '1'; } catch (e) { return false; } };
  const isOld = here === OLD, isNew = here === NEW;
  const has = () => typeof S !== 'undefined' && S && Array.isArray(S.vehicles) && S.vehicles.length > 0;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));

  /* ---------- old address ---------- */
  function bar() {
    if (!isOld || !(cfgOn() || testOn())) return;
    const b0 = document.getElementById('mvbar'); if (b0) b0.remove();
    if (typeof SEC !== 'undefined' && SEC.st && SEC.st.locked) return;      // unlock first; the bar comes back on the next render
    if (!has()) return;
    const moved = S.settings && S.settings.movedAt;
    const b = document.createElement('div'); b.id = 'mvbar'; b.className = 'noprint';
    b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'MyGarage has moved');
    b.style.cssText = 'position:sticky;top:0;z-index:50;background:#1F3864;color:#fff;padding:10px 14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:14px';
    b.innerHTML = moved
      ? `<span style="flex:1 1 200px">Your records were moved on <b>${esc(moved)}</b>. Use MyGarage at its new address from now on.</span><a class="btn or sm" href="${NEW}/" style="text-decoration:none">Open new MyGarage</a>`
      : `<span style="flex:1 1 200px"><b>MyGarage has a new home.</b> Move your records to <b>mygarage.robotikfix.com</b> in one tap. Nothing is lost.</span><button class="btn or sm" type="button" id="mvgo">Move my records</button>`;
    document.body.prepend(b);
    const g = document.getElementById('mvgo'); if (g) g.onclick = start;
  }
  async function pack(msg) {
    const data = coreData(), ids = [...attIds(data)]; if (S.me) ids.push('wallet-' + S.me.driverId);
    const files = {}; let i = 0;
    for (const id of ids) { msg(`Packing files ${++i}/${ids.length}…`); const b = await FILES.get(id).catch(() => null); if (b) files[id] = b; }
    return { data, files };
  }
  function start() {
    const w = window.open(NEW + '/?move=1', 'mg-move');
    if (!w) return fallback('Your phone blocked the new window.');
    let sent = false, finished = false;
    sheet(`<h2>Moving your records</h2><p id="mvm">Opening the new MyGarage…</p><p class="small muted">Keep this page open until it says "Done". Your records go straight from this page to the new one on this phone. Nothing is sent to a server.</p>`, () => {});
    const m = t => { const e = document.getElementById('mvm'); if (e) e.textContent = t; };
    const onMsg = async e => {
      if (e.origin !== NEW || e.source !== w || !e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'mg-move-ready' && !sent) {
        sent = true; m('Packing your records…');
        try { const p = await pack(m); m('Sending…'); w.postMessage({ type: 'mg-move-data', v: VERSION, profile: (SEC.active() || {}).name || '', data: p.data, files: p.files }, NEW); m('Waiting for the new MyGarage to save them…'); }
        catch (x) { cleanup(); fallback('Packing failed: ' + (x.message || x)); }
      } else if (e.data.type === 'mg-move-done') {
        finished = true; cleanup();
        S.settings.movedAt = today(); save(); closeSheet(); render(); bar();
        sheet(`<h2>Done ✓</h2><p>${plural(e.data.vehicles || 0, 'vehicle')} and ${plural(e.data.files || 0, 'file')} are now in the new MyGarage.</p><p class="small muted">From now on open <b>mygarage.robotikfix.com</b>. If you installed MyGarage on your home screen, install it again from the new address and remove the old icon. This old copy stays on this phone until you erase it in Settings.</p><a class="btn or block" href="${NEW}/" style="text-decoration:none;text-align:center">Open new MyGarage</a>`, () => {});
      } else if (e.data.type === 'mg-move-cancelled') { cleanup(); closeSheet(); toast('Move cancelled. Nothing was changed.'); }
      else if (e.data.type === 'mg-move-failed') { cleanup(); fallback(String(e.data.reason || 'The new MyGarage could not save the records.').slice(0, 200)); }
    };
    const cleanup = () => { window.removeEventListener('message', onMsg); clearTimeout(t); };
    window.addEventListener('message', onMsg);
    const t = setTimeout(() => { if (!sent && !finished) { cleanup(); fallback('The new MyGarage did not answer.'); } }, 45000);
  }
  function fallback(why) {
    closeSheet();
    sheet(`<h2>Move with a backup file</h2><p class="small muted">${esc(why)} Use the backup file instead. It takes two steps:</p>
      <ol style="padding-left:20px;line-height:1.7"><li>Tap <b>Make backup file</b> and choose a backup password.</li><li>Open <b>mygarage.robotikfix.com</b>, tap <b>Restore a backup file</b>, pick the file and type the same password.</li></ol>
      <div class="grid2"><button class="btn or" type="button" id="mvf">Make backup file</button><a class="btn ghost" href="${NEW}/" target="_blank" rel="noopener" style="text-decoration:none;text-align:center">Open new MyGarage</a></div>`, el => { $('#mvf', el).onclick = () => { closeSheet(true); fullBackup(); }; });
  }

  /* ---------- new address ---------- */
  function receive() {
    if (!isNew || !/[?&]move=1\b/.test(location.search) || !window.opener) return;
    try { history.replaceState(null, '', location.pathname); } catch (e) { }
    const opener = window.opener;
    const reply = o => { try { opener.postMessage(o, OLD); } catch (e) { } };
    let got = false;
    window.addEventListener('message', async e => {
      if (e.origin !== OLD || e.source !== opener || got || !e.data || e.data.type !== 'mg-move-data') return;
      got = true;
      try {
        for (let i = 0; i < 100 && (typeof S === 'undefined' || !S || SEC.st.locked); i++) await wait(300);   // let the app start / be unlocked
        if (SEC.st.locked) throw Error('Unlock MyGarage on the new address first, then try again.');
        const p = e.data;
        if (!p.data || !Array.isArray(p.data.vehicles)) throw Error('No records arrived.');
        if (has() && !confirm(`The new MyGarage already has ${plural(S.vehicles.length, 'vehicle')}. Replace them with the ${plural(p.data.vehicles.length, 'vehicle')} from the old address?`)) return reply({ type: 'mg-move-cancelled' });
        const files = Object.entries(p.files || {}).filter(([id, b]) => SEC.ID_RE.test(id) && b instanceof Blob);
        if (files.length && !(await requirePin('Your records include copies of papers or IDs. Choose a PIN so the new MyGarage keeps them encrypted.'))) return reply({ type: 'mg-move-cancelled' });
        let n = 0; for (const [id, b] of files) { await FILES.put(id, b); n++; }
        applyData(Object.assign({}, p.data, SEC.cleanData(p.data))); save(); nav.page = 'home'; render();
        reply({ type: 'mg-move-done', vehicles: S.vehicles.length, files: n });
        toast(`Moved ${plural(S.vehicles.length, 'vehicle')} and ${plural(n, 'file')}. Welcome to the new MyGarage.`);
      } catch (x) { reply({ type: 'mg-move-failed', reason: x.message || String(x) }); toast(x.message || 'Move failed'); }
    });
    const hi = () => reply({ type: 'mg-move-ready' });
    if (document.readyState === 'complete') setTimeout(hi, 600); else window.addEventListener('load', () => setTimeout(hi, 600));
  }

  return { bar, receive, OLD, NEW };
})();
MOVE.receive();
/* keep the "moved" bar on top after every screen change on the old address */
if (MOVE && location.origin === MOVE.OLD) {
  const _render = render;
  render = function () { const r = _render.apply(this, arguments); try { MOVE.bar(); } catch (e) { } return r; };
  setTimeout(() => { try { MOVE.bar(); } catch (e) { } }, 800);
}
