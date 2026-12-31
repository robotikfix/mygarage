/* (c) 2026 Robotik Fix Automobile Services Ltd. All rights reserved. Proprietary - see LICENSE. */
/* MotaMi by Robotik v5.6 — fuel snaps and partial fill-ups
   1. Fuel tank size: filled in from year, make and model (built-in list of vehicles common in Nigeria, or Robotik AI for others).
      Like a suggested expiry date, the owner confirms it once: one wrong tank size would skew every calculation.
   2. Three snaps on a fuel record: the odometer, the fuel gauge (before pumping) and the pump display. The phone's own text
      reader fills in the numbers it can read; Robotik AI can read a photo too, only when the owner taps "Read with Robotik AI".
      The gauge is set with a slider lined up against the photo (small AI models misread needles). Nothing is saved unchecked.
   3. Fuel economy from partial fill-ups: fuel in the tank = gauge × tank size, so km per litre can be worked out between any two
      fills with a known level. Full-tank to full-tank stays exact; anything using a gauge reading is marked "estimated".
   Photos stay on this phone in the encrypted file store (PIN), like receipts; they are never sent to the owner or a server
   unless the owner taps to send one to Robotik AI. */
const FUEL = (() => {
  /* ---------- 1. tank sizes (litres). Typical manufacturer figures per model generation; the owner always confirms. ---------- */
  const T = [
    [/toyota corolla/, [[0, 9999, 50]]], [/toyota camry/, [[0, 2011, 70], [2012, 2017, 64], [2018, 9999, 60]]],
    [/toyota sienna/, [[0, 2020, 79], [2021, 9999, 68]]], [/toyota highlander/, [[0, 2019, 72], [2020, 9999, 68]]],
    [/toyota rav ?4/, [[0, 2018, 60], [2019, 9999, 55]]], [/toyota venza/, [[0, 2017, 67]]], [/toyota hi ?-?lux/, [[0, 9999, 80]]],
    [/toyota hi ?ace/, [[0, 9999, 70]]], [/toyota (land ?cruiser )?prado/, [[0, 9999, 87]]], [/toyota land ?cruiser/, [[0, 9999, 93]]],
    [/toyota (yaris|vitz)/, [[0, 9999, 42]]], [/toyota avalon/, [[0, 2012, 70], [2013, 9999, 64]]], [/toyota 4 ?runner/, [[0, 9999, 87]]],
    [/toyota matrix/, [[0, 9999, 50]]], [/toyota tacoma/, [[0, 9999, 80]]],
    [/lexus rx/, [[0, 9999, 72]]], [/lexus es/, [[0, 2012, 70], [2013, 2018, 65], [2019, 9999, 60]]], [/lexus gx/, [[0, 9999, 87]]],
    [/lexus lx/, [[0, 9999, 93]]], [/lexus is/, [[0, 2013, 65]]],
    [/honda accord/, [[0, 2007, 65], [2008, 2012, 70], [2013, 2017, 65], [2018, 9999, 56]]], [/honda civic/, [[0, 2015, 50], [2016, 9999, 47]]],
    [/honda cr ?-?v/, [[0, 2016, 58], [2017, 9999, 53]]], [/honda pilot/, [[0, 2015, 79], [2016, 9999, 74]]], [/honda odyssey/, [[0, 2017, 79], [2018, 9999, 74]]],
    [/hyundai elantra/, [[0, 9999, 50]]], [/hyundai sonata/, [[0, 2019, 70], [2020, 9999, 60]]],
    [/hyundai santa ?fe/, [[0, 2012, 75], [2013, 2018, 71], [2019, 9999, 67]]], [/hyundai tucson/, [[0, 2015, 58], [2016, 2021, 62]]],
    [/kia sportage/, [[0, 2016, 58], [2017, 2021, 62]]], [/kia sorento/, [[0, 9999, 70]]], [/kia rio/, [[0, 9999, 45]]], [/kia picanto/, [[0, 9999, 35]]],
    [/nissan altima/, [[0, 2012, 76], [2013, 2018, 68], [2019, 9999, 61]]], [/nissan pathfinder/, [[2013, 2020, 74]]], [/nissan (almera|sunny)/, [[0, 9999, 41]]],
    [/(mercedes|benz).*(c ?class|\bc ?\d{3}\b)/, [[0, 9999, 66]]], [/(mercedes|benz).*(e ?class|\be ?\d{3}\b)/, [[0, 2016, 80]]],
    [/ford explorer/, [[0, 2019, 70], [2020, 9999, 68]]], [/ford ranger/, [[0, 9999, 80]]],
    [/peugeot 406/, [[0, 9999, 70]]], [/peugeot 307/, [[0, 9999, 60]]], [/peugeot 301/, [[0, 9999, 50]]], [/peugeot 508/, [[0, 9999, 72]]],
    [/(volkswagen|vw) golf/, [[0, 9999, 55]]], [/(volkswagen|vw) passat/, [[0, 9999, 70]]],
    [/mitsubishi l ?200/, [[0, 9999, 75]]], [/mitsubishi pajero/, [[0, 9999, 88]]]];
  function tankFor(make, model, year) {
    const s = (String(make || '') + ' ' + String(model || '')).toLowerCase().replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s || !String(model || '').trim()) return null;
    const y = num(year) || new Date().getFullYear();
    for (const [re, gens] of T) if (re.test(s)) { const g = gens.find(([a, b]) => y >= a && y <= b); return g ? g[2] : null; }
    return null;
  }
  const aiReady = () => typeof RAI !== 'undefined' && RAI.fixed && typeof CLOUD !== 'undefined' && !!CLOUD.token;
  /* v5.7.0: the photo button only shows when the AI server has its photo model (the server may run text only) */
  let VIS = { ok: false, at: 0 };
  const photoAI = () => aiReady() && VIS.ok;
  async function checkPhotoAI() {
    if (!aiReady()) return false;
    if (Date.now() - VIS.at > 10 * 60 * 1000) { let st = null; try { st = await RAI.status(); } catch (e) { } VIS = { ok: !!(st && st.ok && st.vision), at: Date.now() }; }
    return VIS.ok;
  }
  const pickJSON = t => { const m = String(t || '').match(/\{[\s\S]*?\}/); if (!m) return null; try { return JSON.parse(m[0]); } catch (e) { return null; } };
  async function aiTank(make, model, year) {
    const a = await RAI.chat({ temperature: 0, maxTokens: 60, messages: [{ role: 'system', content: 'You give vehicle specifications. Reply with JSON only.' },
      { role: 'user', content: `Fuel tank capacity in litres of a ${[year, make, model].filter(Boolean).join(' ')}. Reply only {"litres": number} or {"litres": null} if you do not know.` }] });
    const j = pickJSON(a), l = j && num(j.litres);
    return l >= 20 && l <= 200 ? Math.round(l) : null;
  }

  /* ---------- 3. the maths ---------- */
  const hasGauge = r => r.gauge !== '' && r.gauge != null && isFinite(+r.gauge);
  function segments(vid, list) {
    const v = V(vid), C = num(v && v.tank);
    const f = (list || S.fuel).filter(r => r.vehicleId === vid && num(r.odo) > 0).sort((a, b) => num(a.odo) - num(b.odo) || String(a.date || '').localeCompare(String(b.date || '')));
    const level = r => {   // fuel in the tank before and after this fill
      const L = num(r.litres);
      if (r.full) return { full: true, before: C ? Math.max(0, C - L) : null, after: C || null };
      if (C && hasGauge(r)) { const b = Math.max(0, Math.min(1, +r.gauge)) * C; return { full: false, before: b, after: Math.min(C, b + L) }; }
      return null;
    };
    const out = []; let start = null, sl = null, pend = 0;
    for (const r of f) {
      const lv = level(r);
      if (!lv) { if (start) pend += num(r.litres); continue; }
      if (start) {
        let used = null, exact = false;
        if (sl.full && lv.full) { used = pend + num(r.litres); exact = true; }               // classic full-to-full: tank size cancels out
        else if (sl.after != null && lv.before != null) used = sl.after + pend - lv.before;     // gauge-based estimate
        const kmd = num(r.odo) - num(start.odo);
        if (used != null && kmd > 0 && used > 0.5) { const eco = kmd / used; out.push({ date: r.date, km: kmd, litres: used, eco, est: !exact, ok: eco >= 2 && eco <= 40, from: start.id, to: r.id }); }
      }
      start = r; sl = lv; pend = 0;
    }
    return out;
  }
  function info(vid, list) {
    const s = segments(vid, list).filter(x => x.ok), kmd = s.reduce((a, x) => a + x.km, 0), l = s.reduce((a, x) => a + x.litres, 0);
    return { eco: l > 0 && kmd > 0 ? kmd / l : 0, est: s.some(x => x.est), n: s.length };
  }
  fuelEconomy = function (vid, list) { return info(vid, list).eco; };
  fuelCycles = function (vid) { return segments(vid).filter(x => x.ok); };

  /* ---------- 2. reading photos ---------- */
  const nums = t => (String(t || '').replace(/(\d)[ ,](?=\d{3}\b)/g, '$1').match(/\d+(?:[.,]\d+)?/g) || []).map(x => parseFloat(x.replace(',', '.')));
  function parseOdo(text, last) {   // digits on an odometer are often read with spaces between them
    const t = String(text || '').replace(/(\d) (?=\d)/g, '$1');
    const c = (t.match(/\d{3,7}/g) || []).map(Number).filter(n => n > 0 && n <= 2000000);
    if (!c.length) return null;
    const L = num(last);
    const near = c.filter(n => n >= L && n <= L + 30000).sort((a, b) => a - b);
    return near.length ? near[0] : c.sort((a, b) => b - a)[0];
  }
  function parsePump(text) {   // a pump shows amount, litres and price per litre: find the three that agree
    const c = [...new Set(nums(text))].filter(n => n > 0);
    let best = null;
    for (const L of c) for (const P of c) if (L !== P && L >= 1 && L <= 300 && P >= 150 && P <= 3000) for (const A of c) {
      if (A === L || A === P) continue; const err = Math.abs(L * P - A) / A;
      if (err <= 0.03 && (!best || err < best.err)) best = { litres: L, ppl: P, amount: A, err };
    }
    if (best) return { litres: best.litres, ppl: best.ppl, amount: best.amount, sure: true };
    const dec = c.filter(n => n % 1 && n >= 1 && n <= 300), big = c.filter(n => n >= 500).sort((a, b) => b - a);
    return dec.length || big.length ? { litres: dec[0] || null, amount: big[0] || null, ppl: null, sure: false } : null;
  }
  const PROMPT = {
    odo: 'This is a photo of a vehicle dashboard. Read the ODOMETER (total distance, not the trip meter). Reply only {"km": number} or {"km": null}.',
    pump: 'This is a photo of a fuel pump display in Nigeria. Read it. Reply only {"litres": number|null, "amount": number|null, "price_per_litre": number|null}.',
    gauge: 'This is a photo of a fuel gauge. Where is the needle from E (empty, 0) to F (full, 1)? Reply only {"level": number between 0 and 1} or {"level": null}.'
  };
  async function aiRead(kind, file) {
    const img = await RAI.shrinkImage(file);
    const a = await RAI.chat({ temperature: 0, maxTokens: 80, images: [img.b64], messages: [{ role: 'system', content: 'You read numbers from photos. Reply with JSON only.' }, { role: 'user', content: PROMPT[kind] }] });
    return pickJSON(a);
  }

  /* ---------- the fuel form ---------- */
  const FRAC = g => { const e = Math.round(g * 8); return ['E', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞', 'F'][e]; };
  const SNAPS = [['snapOdo', 'odo', 'Odometer'], ['snapGauge', 'gauge', 'Fuel gauge'], ['snapPump', 'pump', 'Pump display']];
  const fsc = SCHEMA.fuel.fields;
  if (!fsc.some(f => f.k === 'gauge')) {
    fsc.splice(fsc.findIndex(f => f.k === 'full') + 1, 0, { k: 'gauge', l: 'Fuel gauge before pumping', t: 'number' });
    fsc.splice(fsc.findIndex(f => f.k === 'station'), 0, { k: 'ppl', l: 'Price per litre (₦)', t: 'number', adv: 1 });
    for (const [k, , l] of SNAPS) fsc.push({ k, l: l + ' photo', t: 'file', accept: 'image/*', snap: 1 });
  }
  const vsc = SCHEMA.vehicle.fields;
  if (!vsc.some(f => f.k === 'tank')) vsc.splice(vsc.findIndex(f => f.k === 'odo') + 1, 0, { k: 'tank', l: 'Fuel tank (litres)', t: 'number', hint: 'Filled in from make, model and year. Check the owner\'s manual or the fuel cap' });

  function wireFuel(f, rec) {
    const vOf = () => V(f.vehicleId.value);
    // the gauge: a slider lined up against the photo (stored as a fraction of the tank)
    const gbox = f.querySelector('[data-fk="gauge"]'), gin = f.elements.gauge;
    gin.type = 'hidden';
    const g0 = hasGauge(rec) ? +rec.gauge : 0.5;
    const gauge = document.createElement('div'); gauge.className = 'fgauge'; gauge.id = 'fgauge';
    gauge.innerHTML = `<input type="range" id="fgr" min="0" max="1" step="0.0625" value="${g0}" aria-label="Fuel gauge needle before pumping, from empty to full" aria-describedby="fgt">
      <div class="fgticks" aria-hidden="true"><span>E</span><span>¼</span><span>½</span><span>¾</span><span>F</span></div><p class="small" id="fgt" aria-live="polite"></p>
      <div class="fgtank" hidden><label class="f">Fuel tank of this vehicle (litres)<input id="fgtank" inputmode="numeric" autocomplete="off"></label><span class="fmsg" id="fgtankm"></span></div>`;
    gbox.after(gauge);
    const range = gauge.querySelector('#fgr'), gt = gauge.querySelector('#fgt'), tk = gauge.querySelector('.fgtank'), tin = gauge.querySelector('#fgtank');
    const tank = () => num((vOf() || {}).tank) || num(tin.value);
    const showGauge = () => {
      const g = +range.value, C = tank();
      gt.textContent = `About ${FRAC(g)} of the tank` + (C ? ` — ${Math.round(g * C)} L of ${C} L before pumping` + (num(f.litres.value) ? `, about ${Math.round(Math.min(C, g * C + num(f.litres.value)))} L after` : '') : '');
    };
    const syncFull = () => {
      const partial = !f.full.checked; gbox.hidden = !partial; gauge.hidden = !partial;
      gin.value = partial && gin.dataset.set ? range.value : '';   // a full tank needs no gauge reading
      const v = vOf(); tk.hidden = !(partial && v && !num(v.tank));
      if (!tk.hidden && !tin.value) { const s = tankFor(v.make, v.model, v.year); if (s) { tin.value = s; $('#fgtankm', gauge).textContent = `Suggested for ${[v.year, v.make, v.model].filter(Boolean).join(' ')}. Check it and change it if needed.`; $('#fgtankm', gauge).className = 'fmsg info'; } }
      showGauge();
    };
    range.addEventListener('input', () => { gin.value = range.value; gin.dataset.set = '1'; showGauge(); });
    if (hasGauge(rec)) { gin.value = rec.gauge; gin.dataset.set = '1'; }
    f.full.addEventListener('change', syncFull); f.vehicleId.addEventListener('change', syncFull); f.litres.addEventListener('input', showGauge); tin.addEventListener('input', showGauge);
    // the three snaps
    const row = document.createElement('div'); row.className = 'fsnaps'; row.id = 'fsnaps';
    row.innerHTML = `<p class="flab" id="fsnl">Snap to fill in <span class="muted small">(optional)</span></p><div class="fsnrow">${SNAPS.map(([k, kind, l]) => `
      <div class="fsn" data-snap="${k}"><label class="fsnpick"><span class="fsnimg" aria-hidden="true">${ico('camera')}</span><span class="fsnl">${l}</span>
      <input type="file" accept="image/*" capture="environment" class="sr" aria-label="Take or choose a photo of the ${l.toLowerCase()}"></label>
      <span class="fsnst small" aria-live="polite"></span><button type="button" class="btn ghost sm fsnai" hidden>Read with Robotik AI</button></div>`).join('')}</div>
      <p class="small muted" style="margin:6px 0 0">Photos stay on this phone. The numbers they show are filled in for you to check.</p>`;
    const first = f.querySelector('[data-fk="litres"]') || f.querySelector('.fbtns');
    f.insertBefore(row, first);
    const note = (k, msg) => formMsg(f, k, msg, 'info');
    const apply = (kind, val, src) => {
      if (!val) return false; let n = 0;
      if (kind === 'odo' && num(val.km) > 0) { f.odo.value = Math.round(num(val.km)); note('odo', `From the odometer photo${src}. Check it.`); n++; }
      if (kind === 'pump') {
        if (num(val.litres) > 0) { f.litres.value = +num(val.litres).toFixed(2); note('litres', `From the pump photo${src}. Check it.`); n++; }
        if (num(val.amount) > 0) { f.cost.value = Math.round(num(val.amount)); note('cost', `From the pump photo${src}. Check it.`); n++; }
        const p = num(val.ppl || val.price_per_litre); if (p > 0 && f.ppl) f.ppl.value = p;
        f.litres.dispatchEvent(new Event('input'));
      }
      if (kind === 'gauge' && val.level != null && num(val.level) >= 0 && num(val.level) <= 1) { range.value = Math.round(num(val.level) * 16) / 16; range.dispatchEvent(new Event('input')); n++; }
      return n > 0;
    };
    $$('.fsn', row).forEach(box => {
      const k = box.dataset.snap, kind = SNAPS.find(s => s[0] === k)[1], label = SNAPS.find(s => s[0] === k)[2];
      const inp = box.querySelector('input[type=file]'), st = box.querySelector('.fsnst'), ai = box.querySelector('.fsnai'), img = box.querySelector('.fsnimg');
      const real = f.elements[k], realBox = real && real.closest('.fileb'); if (realBox) realBox.hidden = true;
      const show = blob => { if (blob && /^image\//.test(blob.type)) { const u = URL.createObjectURL(blob); img.innerHTML = `<img alt="" src="${u}">`; box.classList.add('has'); } };
      if (rec[k] && rec[k].id) FILES.get(rec[k].id).then(show).catch(() => { });
      ai.setAttribute('aria-label', `Read with Robotik AI: the ${label.toLowerCase()} photo (sends this photo)`);
      let file = null;
      inp.onchange = async () => {
        file = inp.files && inp.files[0]; if (!file) return;
        try { const dt = new DataTransfer(); dt.items.add(file); real.files = dt.files; real.dispatchEvent(new Event('change')); } catch (e) { }
        show(file); ai.hidden = true; checkPhotoAI().then(v => { ai.hidden = !v; });
        if (kind === 'gauge') { if (f.full.checked) { f.full.checked = false; syncFull(); } st.textContent = 'Move the slider to where the needle is.'; range.focus(); return; }
        st.textContent = 'Reading…';
        try {
          const shrunk = await shrinkBlob(file, 1600, true);
          const text = await ocrRead(shrunk || file);
          const val = kind === 'odo' ? { km: parseOdo(text, (vOf() || {}).odo) } : parsePump(text);
          st.textContent = apply(kind, val, '') ? 'Filled in. Please check.' : 'Could not read it. Type the numbers' + (photoAI() ? ' or ask Robotik AI.' : '.');
        } catch (e) { st.textContent = 'Could not read it. Type the numbers' + (photoAI() ? ' or ask Robotik AI.' : '.'); }
      };
      ai.onclick = async () => {
        if (!file) return; ai.disabled = true; st.textContent = 'Asking Robotik AI…';
        try { st.textContent = apply(kind, await aiRead(kind, file), ' (Robotik AI)') ? 'Filled in by Robotik AI. Please check.' : 'Robotik AI could not read it. Type the numbers.'; }
        catch (e) { st.textContent = e.message || 'Robotik AI is not available right now.'; }
        ai.disabled = false;
      };
    });
    // before saving: a partial fill with a gauge needs the tank size; it is stored on the vehicle (typed or confirmed here)
    f.addEventListener('submit', e => {
      if (f.full.checked || !gin.dataset.set) return;
      const v = vOf(); if (!v || num(v.tank)) return;
      const C = num(tin.value);
      if (!(C >= 15 && C <= 200)) { e.preventDefault(); e.stopImmediatePropagation(); $('#fgtankm', gauge).textContent = 'Enter the tank size in litres (15 to 200), or tick "Filled the tank"'; $('#fgtankm', gauge).className = 'fmsg err'; tin.focus(); toast('Fuel tank size needed for a gauge reading'); return; }
      v.tank = Math.round(C);
    }, true);
    syncFull();
  }

  function wireVehicle(f, rec) {
    const tb = f.querySelector('[data-fk="tank"]'); if (!tb) return;
    const val = k => f.elements[k] ? f.elements[k].value : '';
    let aiBtn = null;
    const confirmUI = (n, src) => {
      tb.dataset.suggested = '1'; formMsg(f, 'tank', `Suggested${src}: ${n} litres. Check the owner's manual or fuel cap and confirm.`, 'info');
      let c = tb.querySelector('.fconfirm'); if (!c) { c = document.createElement('span'); c.className = 'fconfirm'; tb.appendChild(c); }
      c.innerHTML = `<button type="button" class="btn ghost sm">${ico('tick')} Yes, ${n} litres is right</button>`;
      c.querySelector('button').onclick = () => { tb.dataset.suggested = 'ok'; c.remove(); formMsg(f, 'tank', 'Tank size confirmed', 'info'); };
    };
    const clear = () => { if (tb.dataset.suggested === '1') { tb.dataset.suggested = ''; const c = tb.querySelector('.fconfirm'); if (c) c.remove(); formMsg(f, 'tank', '', ''); } };
    const suggest = () => {
      if (f.tank.value && tb.dataset.suggested !== '1') return;
      const n = tankFor(val('make'), val('model'), val('year'));
      if (n) { f.tank.value = n; confirmUI(n, ` for ${[val('year'), val('make'), val('model')].filter(Boolean).join(' ')}`); if (aiBtn) aiBtn.hidden = true; return; }
      if (tb.dataset.suggested === '1') { f.tank.value = ''; clear(); }
      if (aiReady() && val('make') && val('model')) {
        if (!aiBtn) { aiBtn = document.createElement('button'); aiBtn.type = 'button'; aiBtn.className = 'btn ghost sm'; aiBtn.id = 'ftankai'; aiBtn.style.marginTop = '6px'; tb.appendChild(aiBtn);
          aiBtn.onclick = async () => { aiBtn.disabled = true; formMsg(f, 'tank', 'Asking Robotik AI…', 'info');
            try { const n2 = await aiTank(val('make'), val('model'), val('year')); if (n2) { f.tank.value = n2; confirmUI(n2, ' by Robotik AI'); aiBtn.hidden = true; } else formMsg(f, 'tank', 'Robotik AI does not know this one. Type the size from the owner\'s manual.', 'info'); }
            catch (e) { formMsg(f, 'tank', e.message || 'Robotik AI is not available right now.', 'info'); }
            aiBtn.disabled = false; }; }
        aiBtn.textContent = 'Ask Robotik AI for the tank size'; aiBtn.hidden = false;
      }
    };
    let t; ['make', 'model', 'year'].forEach(k => f.elements[k] && f.elements[k].addEventListener('input', () => { clearTimeout(t); t = setTimeout(suggest, 400); }));
    f.tank.addEventListener('input', clear);
    f.addEventListener('submit', e => {
      if (tb.dataset.suggested === '1' && f.tank.value) { e.preventDefault(); e.stopImmediatePropagation(); formMsg(f, 'tank', 'Confirm the suggested tank size, or type the size from the owner\'s manual', 'err'); (tb.querySelector('.fconfirm button') || f.tank).focus(); toast('Please confirm the fuel tank size'); }
    }, true);
    if (!num(rec.tank)) suggest();
  }

  const _open = openForm;
  openForm = function (type, rec) {
    const r = _open.apply(this, arguments);
    try { const f = $('#ff'); if (f && type === 'fuel' && !$('#fsnaps', f)) wireFuel(f, rec || {}); if (f && type === 'vehicle') wireVehicle(f, rec || {}); } catch (e) { console.error(e); }
    return r;
  };
  const _checks = formChecks;
  formChecks = function (type, r, prev) {
    const out = _checks.apply(this, arguments);
    if (type === 'vehicle' && r.tank !== '' && r.tank != null && (num(r.tank) < 15 || num(r.tank) > 200)) out.push({ k: 'tank', msg: 'Use the size in litres, from 15 to 200', level: 'err' });
    if (type === 'fuel') {
      const p = num(r.ppl), L = num(r.litres), A = num(r.cost);
      if (p && L && A && Math.abs(L * p - A) / A > 0.03) out.push({ k: 'cost', msg: `${L} L × ${money(p)} = ${money(L * p)}, not ${money(A)}. Check the pump display`, level: 'warn' });
      const v = V(r.vehicleId), C = num(v && v.tank);
      if (!r.full && hasGauge(r) && C && L > C * (1 - +r.gauge) + 2) out.push({ k: 'litres', msg: `More than fits: the gauge showed ${FRAC(+r.gauge)}, so about ${Math.round(C * (1 - +r.gauge))} L could go in a ${C} L tank`, level: 'warn' });
    }
    return out;
  };
  const css = document.createElement('style');
  css.textContent = `.fsnaps{margin:2px 0 12px}.fsnaps .flab{font-size:13px;font-weight:500;margin:0 0 6px}
.fsnrow{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.fsn{display:flex;flex-direction:column;gap:4px;min-width:0}
.fsnpick{display:flex;flex-direction:column;align-items:center;gap:4px;border:1.5px dashed var(--line);border-radius:12px;padding:8px 4px;cursor:pointer;min-height:96px;justify-content:center;text-align:center}
.fsnpick:focus-within{outline:2px solid var(--accent);outline-offset:2px}.fsn.has .fsnpick{border-style:solid;border-color:var(--accent)}
.fsnimg{width:64px;height:48px;border-radius:8px;background:var(--tint);display:grid;place-items:center;overflow:hidden}.fsnimg svg{width:22px;height:22px;color:var(--muted)}.fsnimg img{width:100%;height:100%;object-fit:cover}
.fsnl{font-size:12.5px;font-weight:600;line-height:1.2}.fsnst{color:var(--muted);font-size:12px;line-height:1.3}.fsnai{min-height:36px;font-size:12px;padding:4px 6px}
.fgauge{margin-top:6px}.fgauge input[type=range]{width:100%;min-height:44px;accent-color:var(--accent)}
.fgticks{display:flex;justify-content:space-between;font-size:12px;font-weight:600;color:var(--muted);padding:0 4px;margin-top:-6px}
.fgtank{margin-top:8px}`;
  document.head.appendChild(css);
  return { tankFor, segments, info, parseOdo, parsePump, aiReady, checkPhotoAI, recheckAI: () => { VIS = { ok: false, at: 0 }; }, TANKS: T };
})();
