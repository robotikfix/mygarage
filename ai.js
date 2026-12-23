/* Robotik MyGarage — Robotik AI (v5.4)
   Services → Robotik AI. Ideas adapted from the open-source awesome-llm-apps collection (Apache 2.0), rebuilt for the phone:
     • Ask about my vehicle   — built-in answers from this phone's records (offline, nothing leaves the phone)
     • AI (optional)          — the Robotik AI server (MG_CONFIG.aiServer) or Ollama on the same computer; the owner ticks consent each session
     • Photo check            — warning lights, tyres, leaks, damage (local vision model)
     • Manuals                — owner's manuals kept on this device; answers cite the page
     • Accident report / claim letter drafts — from an Accidents & Incidents report; built-in template, or written by the local AI
     • Read aloud             — the phone's own voice
   Rules: drafts are never sent by the app; the owner copies them or taps "Ask Robotik Fix" to open WhatsApp themselves.
   Nothing here changes records. Insurance sales stay off. */
const MGAI = (() => {
  if (typeof RAI === 'undefined') return null;
  RAI.init({ ns: 'mg' });
  /* v5.5.4 storage: manuals live in S.aiLib (index) + the profile's encrypted file store (content), so they are
     PIN-encrypted, separate for each profile/account, included in full and cloud backups and removed by erase. */
  const AIID = id => 'ailib_' + id;
  const STORE = {
    async all() { const out = []; for (const m of (S.aiLib || [])) { try { const b = await FILES.get(m.att.id); if (b) out.push(Object.assign({}, JSON.parse(await b.text()), { id: m.id, name: m.name, added: m.added })); } catch (e) { } } return out; },
    async before() { if (!(await requirePin('Manuals are kept encrypted on this phone. MyGarage only stores them in a profile protected by a PIN.'))) throw new Error('A PIN is needed to keep manuals on this phone.'); },
    async put(rec) { const blob = new Blob([JSON.stringify({ chunks: rec.chunks })], { type: 'application/json' }), aid = AIID(rec.id);
      await FILES.put(aid, blob); (S.aiLib = S.aiLib || []).push({ id: rec.id, name: rec.name, added: rec.added, chunks: rec.chunks.length, semantic: rec.chunks.some(c => c.v), att: { id: aid, name: rec.name + '.json', type: 'application/json', size: blob.size } }); save(); },
    async del(id) { const m = (S.aiLib || []).find(x => x.id === id); if (m) { await FILES.del(m.att.id); S.aiLib = S.aiLib.filter(x => x.id !== id); save(); } },
    async clear() { for (const m of (S.aiLib || []).slice()) await FILES.del(m.att.id); S.aiLib = []; save(); }
  };
  RAI.lib.useStore(STORE, { docs: 10, chunks: 1500 });
  // online AI: the signed-in MyGarage account's access token, refreshed when close to expiry
  RAI.setAuth(async () => { if (!cloudOn() || !CLOUD.token) return null; if (CLOUD.exp && CLOUD.exp - Date.now() < 120000) await refreshSession(); return CLOUD.token || null; });
  // manuals saved by v5.4/v5.5 in the old unencrypted library: moved into the encrypted store once a PIN is set, then the old copy is deleted
  async function migrateLegacy() {
    let old = []; try { old = await RAI.lib.legacy.all(); } catch (e) { return 0; } if (!old.length) return 0;
    if (!hasPin()) return -old.length;
    for (const d of old) { if ((S.aiLib || []).some(x => x.name === d.name)) continue; await STORE.put({ id: d.id, name: d.name, added: d.added, chunks: d.chunks }); }
    await RAI.lib.legacy.drop(); RAI.lib.useStore(STORE, { docs: 10, chunks: 1500 }); return old.length;
  }
  const _eraseAll = SEC.eraseEverything; SEC.eraseEverything = async function () { const r = await _eraseAll.apply(this, arguments); try { await RAI.lib.legacy.drop(); } catch (e) { } return r; };
  const st = { mode: 'rules', consent: false, photo: null, busy: false, ctl: null, vid: '' };
  const vehOf = () => V(st.vid) || V(curV()) || S.vehicles[0];
  const monthStart = () => today().slice(0, 8) + '01';

  /* ---------- facts from this phone's records ---------- */
  function topic(k, v) {
    if (!v) return 'Add a vehicle first.';
    const rows = (t, a) => t + '\n' + (a.length ? a.map(x => '• ' + x).join('\n') : '• Nothing to show.');
    if (k === 'due') return rows('What needs attention — ' + v.name, reminders().filter(r => r.vehicleId === v.id).map(r => r.title + (remWhen(r) ? ' — ' + remWhen(r) : '')));
    if (k === 'papers') { const types = [...new Set(S.docs.filter(d => d.vehicleId === v.id).map(d => d.type))];
      return rows('Papers on file — ' + v.name, types.map(t => { const d = S.docs.filter(x => x.vehicleId === v.id && x.type === t).sort((a, b) => (b.expiry || '').localeCompare(a.expiry || ''))[0];
        return t + (d.expiry ? ' — expires ' + fdate(d.expiry) + ' (' + inDays(daysTo(d.expiry)) + ')' : ' — no expiry date recorded'); })
        .concat(PAPERS4.filter(p => !types.some(t => t.startsWith(p))).map(p => p + ' — not on file'))); }
    if (k === 'costs') { const s = spend(r => r.vehicleId === v.id && (r.date || '') >= monthStart());
      return rows('Spending this month — ' + v.name, [['Fuel', s.fuel], ['Maintenance', s.maint], ['Papers', s.docs], ['Trips', s.trips], ['Other expenses', s.expenses]].filter(x => x[1]).map(x => x[0] + ': ' + money(x[1])).concat(['Total: ' + money(s.total)])); }
    if (k === 'fuel') { const e = fuelEconomy(v.id); const f = S.fuel.filter(r => r.vehicleId === v.id).sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
      return rows('Fuel — ' + v.name, [e ? 'Average ' + e.toFixed(1) + ' km per litre' + (FUEL.info(v.id).est ? ' (estimated from fuel gauge readings)' : ' (from full-tank fill-ups)') : 'Not enough fill-ups with odometer readings yet to work out km per litre.', f ? 'Last fill-up ' + fdate(f.date) + ': ' + (num(f.litres) ? num(f.litres) + ' L, ' : '') + money(f.cost) : 'No fuel recorded yet.']); }
    if (k === 'safety') { const c = critDefects(v.id); return rows('Safety — ' + v.name, c.length ? c.map(x => '🛑 Do not drive until fixed: ' + x.label) : ['No critical defect in the last driver\'s check.']); }
    if (k === 'service') { const m = S.maint.filter(r => r.vehicleId === v.id).sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5);
      return rows('Recent maintenance — ' + v.name, m.map(r => fdate(r.date) + ' — ' + (r.title || r.kind || 'Work') + (num(r.cost) ? ' — ' + money(r.cost) : '') + (r.odo ? ' — ' + km(r.odo) : ''))); }
    if (k === 'incidents') return rows('Accidents & incidents — ' + v.name, (S.incidents || []).filter(i => i.vehicleId === v.id).map(i => fdate(i.date) + ' — ' + (i.type || 'Incident') + ' at ' + (i.location || '?') + ' — ' + i.status));
    return '';
  }
  const TOPICS = [['due', 'What needs attention'], ['papers', 'My papers'], ['service', 'Recent maintenance'], ['costs', 'Spending this month'], ['fuel', 'Fuel economy'], ['safety', 'Safety'], ['incidents', 'Accidents']];
  function lightFor(q) {
    if (typeof MGW === 'undefined' || !MGW || !MGW.list) return null;
    const words = String(q).toLowerCase(); if (!/\b(light|lights|lamp|dashboard|dash|warning|sign|symbol|icon|blinking|flashing)\b/.test(words)) return null;
    const has = w => new RegExp('\\b' + w + '\\b').test(words); let best = null, bs = 0;
    MGW.list.forEach(l => { const s = (has(String(l[0]).toLowerCase()) ? 2 : 0) + String(l[3]).toLowerCase().split(/[^a-z]+/).filter(w => w.length >= 3 && !['light', 'check', 'the', 'and', 'low'].includes(w) && has(w)).length;
      if (s > bs) { bs = s; best = l; } });
    return best;
  }
  const lightText = l => '"' + l[3] + '" (' + ({ red: 'red — stop as soon as it is safe', amber: 'amber — check soon', green: 'information', blue: 'information' }[l[2]] || l[2]) + ')\nWhat it means: ' + l[4] + '\nWhat to do: ' + l[5] + '\nFor Pidgin: ' + l[6];
  function builtIn(q, v) {
    const s = String(q || '').toLowerCase(), L = lightFor(s);
    if (L) return lightText(L);
    const R = [['safety', /safe|defect|brake|steer|drive it|okay to drive/], ['papers', /paper|insur|licen[cs]e|roadworth|document|expir|renew|particulars/], ['fuel', /fuel|petrol|diesel|litre|km per|consum|mileage/],
      ['costs', /spend|spent|cost|money|expense|how much/], ['service', /service|repair|maint|oil|last time|history/], ['incidents', /accident|incident|crash|claim/], ['due', /due|attention|remind|next|what should|to do|overdue/]];
    const hit = R.filter(([, r]) => r.test(s)).map(([k]) => k);
    if (/summary|overview|everything|report|all/.test(s)) return TOPICS.map(([k]) => topic(k, v)).join('\n\n');
    return hit.length ? hit.slice(0, 2).map(k => topic(k, v)).join('\n\n') : 'Pick a topic above, or ask about papers, service, fuel, costs, safety, accidents or a warning light. For anything else, switch on the local AI or tap Ask Robotik Fix.';
  }
  const evidence = v => ({ vehicle: RAI.guard(vehicleLine(v, true)).text, facts: RAI.guard(TOPICS.map(([k]) => topic(k, v)).join('\n\n')).text });

  /* ---------- accident report / claim letter ---------- */
  function claimDraft(i) {
    const v = V(i.vehicleId), ins = v && latestDoc(v.id, 'Insurance'), o = i.other || {}, w = i.witness || {};
    return ['DRAFT — please check every line before you send it', '', 'To: ' + ((ins && ins.issuer) || '[Your insurer]'), 'Subject: Notice of ' + (i.type || 'incident').toLowerCase() + ' — ' + (v ? v.plate : '') + (ins && ins.ref ? ' — Policy ' + ins.ref : ''), '',
      'Dear Sir/Madam,', '', 'I write to notify you of ' + (i.type ? 'a ' + i.type.toLowerCase() : 'an incident') + ' involving my insured vehicle, ' + vehicleLine(v, true) + ', on ' + fdate(i.date) + (i.time ? ' at about ' + i.time : '') + ' at ' + (i.location || '[location]') + '.', '',
      'What happened: ' + (i.desc || '[description]'), (i.areas || []).length ? 'Damaged areas: ' + i.areas.join(', ') + '.' : '', i.drivable ? 'Vehicle drivable: ' + i.drivable + '.' : '', i.injuries ? 'Injuries: ' + i.injuries + '.' : '',
      i.police ? 'Police: ' + i.police + (i.policeRef ? ', reference ' + i.policeRef : '') + '.' : '', o.name || o.plate ? 'Other party: ' + [o.name, o.phone, o.vehicle, o.plate, o.insurer ? 'insured with ' + o.insurer : '', o.policy ? 'policy ' + o.policy : ''].filter(Boolean).join(', ') + '.' : '',
      w.name ? 'Witness: ' + [w.name, w.phone].filter(Boolean).join(', ') + '.' : '', i.estimate !== '' && i.estimate != null ? 'Estimated repair cost so far: ' + money(i.estimate) + ' (to be confirmed by a workshop inspection).' : '', (i.pics || []).length ? (i.pics.length + ' photo(s) available on request.') : '', '',
      'Please let me know the next steps, the documents you need and when your assessor can inspect the vehicle.', '', 'Yours faithfully,', S.profile.name || '[Your name]', S.profile.phone || '[Your phone]'].filter((x, n, a) => x !== '' || a[n - 1] !== '').join('\n');
  }

  /* ---------- the page ---------- */
  function page(el) {
    const v = vehOf(); st.vid = v ? v.id : '';
    const open = (S.incidents || []).filter(i => !v || i.vehicleId === v.id);
    el.innerHTML = `<div class="card small">Built-in answers come from this phone's records and work offline. <b>Check before you act</b> — the assistant only drafts; it never sends, pays or changes anything.</div>
      ${S.vehicles.length > 1 ? `<label class="f">Vehicle<select id="aiv">${vOpts(st.vid)}</select></label>` : ''}
      <label class="f">How to answer<select id="aimode"><option value="rules">Built-in — works offline, nothing leaves this phone</option><option value="ollama">${esc(RAI.remote() ? 'Robotik AI (online)' : 'Local AI on this computer (Ollama)')}</option></select></label>
      <div id="ailocal" hidden class="card" style="background:var(--bg)">
        <label class="row" style="align-items:flex-start;gap:8px"><input type="checkbox" id="aicons" style="width:auto;margin-top:3px"> <span class="small">${RAI.remote() ? 'Send this vehicle\'s records, my question and any photo to the Robotik AI server run by Robotik Fix, for this session. They are used only to answer and are not stored on the server. Do not include sensitive personal details.' : 'Let the local AI on this computer read this vehicle\'s records for this session. It only works when MyGarage is open on the same computer as Ollama; nothing is sent to the internet.'}</span></label>
        ${RAI.remote() ? '<label class="row" id="aiphcrow" hidden style="align-items:flex-start;gap:8px;margin-top:6px"><input type="checkbox" id="aiphcons" style="width:auto;margin-top:3px"> <span class="small">Send this photo to the Robotik AI server for this question.</span></label>' : ''}
        <div class="row wrap" style="margin-top:8px;gap:8px;align-items:center"><label class="btn ghost sm" style="cursor:pointer">📷 Photo check<input id="aiph" type="file" accept="image/*" capture="environment" hidden></label><img id="aithumb" alt="Photo to check" hidden style="max-height:64px;border-radius:10px"><button class="btn ghost sm" id="ainoph" hidden>Remove photo</button></div>
        ${RAI.remote() ? '' : `<p class="small muted" style="margin:8px 0 0">Set up once on the computer: install Ollama, run <b>ollama pull ${esc(RAI.cfg().chat)}</b> and <b>ollama pull ${esc(RAI.cfg().vision)}</b>, and set OLLAMA_ORIGINS to https://robotikfix.github.io.</p>`}</div>
      <label class="row" style="gap:8px;margin:8px 0"><input type="checkbox" id="ailib" style="width:auto"> <span class="small" id="ailibl">Search my manuals</span></label>${RAI.remote() ? '<p class="small muted" style="margin:-4px 0 8px">With the online AI, only the passages that match your question are sent with it.</p>' : ''}
      <div class="row wrap" style="gap:6px">${TOPICS.map(([k, l]) => `<button class="btn ghost sm" data-ait="${k}">${esc(l)}</button>`).join('')}</div>
      <label class="f" style="margin-top:8px">Your question<textarea id="aiq" maxlength="1500" rows="3" placeholder="e.g. Is my insurance still valid? · The oil light came on — what do I do? · Abeg, wetin dey due for my car?"></textarea></label>
      <div class="grid2"><button class="btn" id="aigo">Ask</button><button class="btn ghost" id="aistop">Stop</button></div>
      <p class="small muted" id="aist" role="status"></p><div class="answer" id="aiout" hidden style="white-space:pre-wrap"></div>
      <div class="critb" id="aisafe" hidden role="alert"><p id="aisafet" style="margin:0 0 8px"></p><button class="btn" id="aisafebook">Book an inspection with Robotik Fix</button></div>
      <div class="row wrap noprint" id="aiacts" hidden style="gap:6px;margin-top:8px"><button class="btn ghost sm" id="aicopy">Copy</button>${RAI.canSpeak() ? '<button class="btn ghost sm" id="aispeak">🔊 Read aloud</button>' : ''}<button class="btn wa sm" id="aiwa">Ask Robotik Fix</button></div>
      <h3>Accident report or claim letter</h3>
      <div class="card">${open.length ? `<label class="f">Report<select id="aiinc">${open.map(i => `<option value="${esc(i.id)}">${esc(fdate(i.date) + ' · ' + (i.type || 'Incident') + ' · ' + (i.location || ''))}</option>`).join('')}</select></label>
        <button class="btn ghost" id="aiclaim">Draft the letter to my insurer</button><p class="small muted" style="margin:6px 0 0">Built-in template from your report; with the AI switched on, it is written up for you. Always a draft — you send it yourself.</p>`
        : `<p class="small" style="margin:0">No accident or incident report${v ? ' for this vehicle' : ''} yet. Make one in <a href="#" id="aitoinc">Accidents & Incidents</a>, then come back to draft the letter.</p>`}</div>
      <h3>Manuals</h3>
      <div class="card"><p class="small" style="margin-top:0">Add your owner's manual (PDF with text, or a .txt file). It stays on this device and the assistant quotes the page it used.</p>
        <label class="btn ghost sm" style="cursor:pointer">＋ Add manual<input id="aimf" type="file" accept=".pdf,.txt,.md,application/pdf,text/plain" hidden></label>
        <p class="small muted" id="aimst" role="status"></p><div id="aiml" class="list"></div></div>
      <details class="card"><summary class="small"><b>AI settings</b></summary>
        <label class="f">Text model<input id="aicm" value="${esc(RAI.cfg().chat)}" maxlength="80"></label><label class="f">Photo model<input id="aivm" value="${esc(RAI.cfg().vision)}" maxlength="80"></label><label class="f">Manuals search model<input id="aiem" value="${esc(RAI.cfg().embed)}" maxlength="80"></label>
        <div class="grid2"><button class="btn ghost sm" id="aisave">Save</button><button class="btn ghost sm" id="aitest">Test connection</button></div><p class="small muted" id="aisetst" role="status"></p>
        <p class="small muted">Models: phi4-mini (MIT), qwen2.5vl:7b and nomic-embed-text (Apache 2.0) — all allow commercial use. PDF reading: Mozilla pdf.js (Apache 2.0).</p></details>`;
    const q = s => $(s, el), out = q('#aiout'), stat = q('#aist');
    q('#aimode').value = st.mode; q('#ailocal').hidden = st.mode !== 'ollama'; q('#aicons').checked = st.consent;
    if (q('#aiv')) q('#aiv').onchange = e => { stop(); st.vid = e.target.value; st.consent = false; page(el); };
    q('#aimode').onchange = e => { stop(); st.mode = e.target.value; st.consent = false; clearPhoto(); q('#ailocal').hidden = st.mode !== 'ollama'; q('#aicons').checked = false; };
    q('#aicons').onchange = e => { st.consent = e.target.checked; if (!st.consent) stop(); };
    const clearPhoto = () => { st.photo = null; q('#aithumb').hidden = true; q('#ainoph').hidden = true; if (q('#aiphcrow')) { q('#aiphcrow').hidden = true; q('#aiphcons').checked = false; } };
    q('#aiph').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try { st.photo = await RAI.shrinkImage(f); q('#aithumb').src = st.photo.dataUrl; q('#aithumb').hidden = false; q('#ainoph').hidden = false; if (!q('#aiq').value.trim()) q('#aiq').value = 'What does this photo show, and what should I do?'; }
      catch (err) { clearPhoto(); stat.textContent = err.message; } if (q('#aiphcrow')) { q('#aiphcrow').hidden = !st.photo; q('#aiphcons').checked = false; } };
    q('#ainoph').onclick = clearPhoto;
    const show = (t, s, qtext) => { out.textContent = t; out.hidden = !t; q('#aiacts').hidden = !t; stat.textContent = s || '';
      const sf = t ? RAI.safety(qtext != null ? qtext : q('#aiq').value, t) : null; q('#aisafe').hidden = !sf; if (sf) q('#aisafet').textContent = sf.text; };
    q('#aisafebook').onclick = () => { const v = vehOf(); window.open(waLink('Hello Robotik Fix, I would like a safety inspection for my ' + vehicleLine(v, true) + '. ' + (q('#aiq').value.trim() ? 'Problem: ' + q('#aiq').value.trim() : '')), '_blank', 'noopener'); };
    function stop() { if (st.ctl) st.ctl.abort(); st.ctl = null; RAI.stopSpeak(); }
    $$('[data-ait]', el).forEach(b => b.onclick = () => { q('#aiq').value = b.textContent; show(topic(b.dataset.ait, vehOf()), 'Built-in · from this phone\'s records'); });
    async function ask() {
      const text = q('#aiq').value.trim(), v = vehOf(); if (!text || st.busy) return; if (!v) return toast('Add a vehicle first');
      st.busy = true; q('#aigo').disabled = true; RAI.stopSpeak(); show('', 'Working…');
      try {
        if (st.mode === 'rules') {
          let a = builtIn(text, v); const hits = q('#ailib').checked ? await RAI.lib.search(text, { k: 3, semantic: false }).catch(() => []) : [];
          if (hits.length) a = (/^Pick a topic/.test(a) ? '' : a + '\n\n') + 'From your manuals (keyword match — check the page):\n\n' + RAI.citeView(hits);
          return show(a, 'Built-in · from this phone\'s records' + (hits.length ? ' and manuals' : ''));
        }
        if (!st.consent) throw new Error(RAI.remote() ? 'Tick the box to agree to send this vehicle\'s records to the Robotik AI server.' : 'Tick the box to let the local AI read this vehicle\'s records.');
        if (st.photo && RAI.remote() && !q('#aiphcons').checked) throw new Error('Tick "Send this photo" to send the photo, or remove it.');
        if (RAI.remote()) { S.settings.aiConsentAt = new Date().toISOString(); save(); }
        st.ctl = new AbortController(); const sig = st.ctl.signal, timer = setTimeout(() => st.ctl && st.ctl.abort(), 300000);
        try {
          const hits = q('#ailib').checked ? await RAI.lib.search(text, { k: 4, signal: sig }).catch(e => { if (e.name === 'AbortError') throw e; return []; }) : [];
          const L = lightFor(text), ev = evidence(v), man = hits.length ? '\n\nManual passages:\n' + RAI.cite(hits) : '';
          const sys = 'You are Robotik AI inside MyGarage, a friendly vehicle-care assistant for car owners in Nigeria, by Robotik Fix (Lekki, Lagos, 0803 251 6258). Answer in simple English; if the owner writes in Pidgin, answer in Pidgin. Use ONLY the records given for facts about this vehicle. ' + (hits.length ? 'For technical facts use the manual passages and cite them like [1]. ' : '') + RAI.RULES + ' When a repair is needed, suggest booking Robotik Fix. Keep it short.';
          stat.textContent = st.photo ? 'Looking at the photo…' : 'Thinking…';
          const ans = await RAI.chat({ signal: sig, maxTokens: 500, onToken: t => { if (out.isConnected) out.textContent = t; }, images: st.photo ? [st.photo.b64] : null, messages: [{ role: 'system', content: st.photo ? RAI.PHOTO + ' Speak to a car owner, not a mechanic. ' + sys : sys },
            { role: 'user', content: 'Vehicle: ' + ev.vehicle + '\n\nRecords:\n' + ev.facts + (L ? '\n\nWarning-light guide:\n' + lightText(L) : '') + man + '\n\nQuestion: ' + text }] });
          if (!out.isConnected) return;
          show(ans + '\n\n— Sources —\n' + ['Your records for ' + v.name, st.photo ? '📷 Your photo' : '', L ? 'MyGarage warning-light guide' : '', hits.length ? '📚 ' + RAI.sources(hits) : ''].filter(Boolean).join('\n'), RAI.where() + ' (' + (st.photo ? RAI.cfg().vision : RAI.cfg().chat) + ') · check before you act');
        } finally { clearTimeout(timer); st.ctl = null; }
      } catch (e) { if (out.isConnected) { const fb = st.photo ? '' : builtIn(text, v); show(fb, (e.name === 'AbortError' ? 'Stopped' : (e.message || String(e))) + (fb ? ' — built-in answer shown.' : '')); } }
      finally { st.busy = false; if (q('#aigo')) q('#aigo').disabled = false; }
    }
    q('#aigo').onclick = ask; q('#aistop').onclick = () => { stop(); stat.textContent = 'Stopped'; };
    q('#aicopy').onclick = async () => { try { await navigator.clipboard.writeText(out.textContent); toast('Copied'); } catch (e) { toast('Select the text and copy it'); } };
    if (q('#aispeak')) q('#aispeak').onclick = () => { try { RAI.speak(out.textContent.split('\n— Sources —')[0]); } catch (e) { toast(e.message); } };
    q('#aiwa').onclick = () => { const v = vehOf(); window.open(waLink('Hello Robotik Fix, I have a question about my ' + vehicleLine(v, true) + ': ' + (q('#aiq').value.trim() || 'please call me.')), '_blank', 'noopener'); };
    if (q('#aitoinc')) q('#aitoinc').onclick = e => { e.preventDefault(); go('svc', 'incidents'); };
    if (q('#aiclaim')) q('#aiclaim').onclick = async () => {
      const i = (S.incidents || []).find(x => x.id === q('#aiinc').value); if (!i) return; const draft = claimDraft(i); q('#aiq').value = 'Draft the letter to my insurer';
      if (st.mode !== 'ollama' || !st.consent) return show(draft, 'Built-in draft · fill in anything in [brackets] and check it before you send');
      if (st.busy) return; st.busy = true; st.ctl = new AbortController(); show('', 'Writing the letter…');
      try { const a = await RAI.chat({ signal: st.ctl.signal, messages: [{ role: 'system', content: 'Rewrite this accident notice as a clear, polite, factual letter from a Nigerian vehicle owner to their insurer. Keep every fact exactly as given; do not add facts, admit fault or guess amounts. Keep the first line "DRAFT" and any [brackets]. ' + RAI.RULES }, { role: 'user', content: draft }] });
        if (out.isConnected) show(a, RAI.where() + ' draft · check every line before you send it'); }
      catch (e) { if (out.isConnected) show(draft, (e.name === 'AbortError' ? 'Stopped' : e.message) + ' — built-in draft shown.'); }
      finally { st.busy = false; st.ctl = null; } };
    // manuals
    const libDraw = async () => { let L = []; try { L = await RAI.lib.list(); } catch (e) { q('#aimst').textContent = e.message; }
      if (!el.isConnected || !q('#aiml')) return; q('#ailib').checked = L.length > 0; q('#ailibl').textContent = 'Search my manuals (' + L.length + ')';
      q('#aiml').innerHTML = L.map(d => `<div class="item"><div style="flex:1"><b>${esc(d.name)}</b><div class="small muted">${d.chunks} passages · ${d.semantic ? 'smart search' : 'keyword search'}</div></div><button class="btn ghost sm" data-aimrm="${esc(d.id)}">Remove</button></div>`).join('');
      $$('[data-aimrm]', el).forEach(b => b.onclick = async () => { if (!confirm('Remove this manual from this device?')) return; await RAI.lib.remove(b.dataset.aimrm); libDraw(); }); };
    q('#aimf').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; q('#aimst').textContent = 'Adding ' + f.name + '…';
      try { const r = await RAI.lib.add(f, m => { if (q('#aimst')) q('#aimst').textContent = m; }); toast(r.name + ' added'); if (q('#aimst')) q('#aimst').textContent = r.name + ' added — ' + r.passages + ' passages' + (r.semantic ? '' : ' (keyword search; the AI was not reachable)'); }
      catch (err) { if (q('#aimst')) q('#aimst').textContent = err.message || String(err); else toast(err.message || String(err)); } if (!el.isConnected && nav.page === 'svc' && nav.sub === 'ai') render(); else libDraw(); };
    migrateLegacy().then(n => { if (n < 0 && q('#aimst')) q('#aimst').textContent = 'You have ' + (-n) + ' manual(s) from an earlier version. Set a PIN in Settings to keep them encrypted; they are not used until then.'; else if (n > 0) libDraw(); }).catch(() => { });
    libDraw();
    // settings
    q('#aisave').onclick = () => { try { RAI.setCfg({ chat: q('#aicm').value.trim(), vision: q('#aivm').value.trim(), embed: q('#aiem').value.trim() }); q('#aisetst').textContent = 'Saved'; } catch (e) { q('#aisetst').textContent = e.message; } };
    q('#aitest').onclick = async () => { q('#aisetst').textContent = 'Checking…'; const s = await RAI.status(); if (!q('#aisetst')) return;
      q('#aisetst').textContent = !s.ok ? 'Not reachable: ' + s.error + (RAI.remote() ? '. Check your internet connection.' : '. Open MyGarage on the computer running Ollama.') : 'Connected · text ' + (s.chat ? 'ready' : 'missing') + ' · photo ' + (s.vision ? 'ready' : 'missing') + ' · manuals ' + (s.embed ? 'ready' : 'missing'); };
  }

  // ---- wiring (nothing removed) ----
  G3.ai = '<path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/><path d="M5 15l.6 1.4L7 17l-1.4.6L5 19l-.6-1.4L3 17l1.4-.6z"/>';
  const tile = ['ai', 'ai', 'Robotik AI', 'violet'];
  const grp = TILE_GROUPS.find(g => /smart/i.test(g[0])) || TILE_GROUPS[0];
  grp[1].unshift(tile); TILE.ai = tile;
  const mg = SVC_GROUPS.find(g => g[0] === 'maintenance'); if (mg && !mg[4].includes('ai')) mg[4].unshift('ai');
  if (!HOME_TILES.includes('ai')) HOME_TILES.splice(Math.max(0, HOME_TILES.indexOf('fix') + 1), 0, 'ai');
  SVC_INTRO.ai = 'Ask about your vehicle, check a photo, read your manual, or draft an accident report — offline, or with the local AI on your computer.';
  SVC.ai = page;
  if (!SEC.st.locked && S && S.vehicles && S.vehicles.length && (nav.page === 'home' || nav.page === 'more')) render();
  return { topic, builtIn, claimDraft, lightFor, page };
})();
