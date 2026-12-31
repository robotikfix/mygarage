/* MotaMi by Robotik v5.3 — dd/mm/yyyy date field.
   Every <input type="date"> on the page is upgraded automatically: the original input becomes a hidden field that keeps
   the ISO value (yyyy-mm-dd) the rest of the app already reads and writes, and a typed dd/mm/yyyy box with its own calendar
   is shown in its place. The calendar is drawn here, not by the browser, so every phone shows day/month/year. */
(function () {
  'use strict';
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
  const pad = n => String(n).padStart(2, '0');
  const isoOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const valid = (y, m, d) => { if (!(y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1)) return false; return d <= new Date(y, m, 0).getDate(); };
  const toText = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const todayISO = () => { const t = new Date(); return isoOf(t.getFullYear(), t.getMonth() + 1, t.getDate()); };
  /* dd/mm/yyyy, d/m/yy, 15.03.2027, 15-03-2027, 15032027, 150327, 2027-03-15 → ISO; '' for empty; null when not a real date */
  function parse(s) {
    s = String(s || '').trim(); if (!s) return '';
    let d, m, y, x;
    if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) { y = +x[1]; m = +x[2]; d = +x[3]; }
    else if ((x = /^(\d{1,2})\s*[\/.\- ]\s*(\d{1,2})\s*[\/.\- ]\s*(\d{2}|\d{4})$/.exec(s))) { d = +x[1]; m = +x[2]; y = +x[3]; }
    else if ((x = /^(\d{2})(\d{2})(\d{4}|\d{2})$/.exec(s))) { d = +x[1]; m = +x[2]; y = +x[3]; }
    else return null;
    if (y < 100) y += y < 70 ? 2000 : 1900;
    return valid(y, m, d) ? isoOf(y, m, d) : null;
  }
  /* live formatting while typing: digits only → dd/mm/yyyy with the slashes added for you */
  function shape(raw, prev) {
    if (/[^\d\/.\- ]/.test(raw) || /^\d{3,4}-/.test(raw)) return raw;   // letters, or year-first (2027-03-15): checked on leaving the box   // letters or other characters: leave as typed, checked on leaving the box
    if (/[\/.\- ]/.test(raw)) {   // the person typed separators: keep them, pad a single-digit day or month once a separator follows
      const parts = raw.split(/[\/.\- ]+/).slice(0, 3);
      return parts.map((p, i) => i < 2 && p.length === 1 && i < parts.length - 1 ? '0' + p : p.slice(0, i < 2 ? 2 : 4)).join('/');
    }
    const g = raw.replace(/\D/g, '').slice(0, 8);
    const deleting = prev && prev.length > raw.length;
    let out = g.slice(0, 2);
    if (g.length > 2 || (g.length === 2 && !deleting)) out += '/' + g.slice(2, 4);
    if (g.length > 4 || (g.length === 4 && !deleting)) out += '/' + g.slice(4, 8);
    return out;
  }
  const CSS = `.dfield{position:relative;display:block}.dfield .dtext{padding-right:46px!important;font-variant-numeric:tabular-nums}
.dfield .dcal{position:absolute;right:4px;top:8px;width:40px;height:38px;border:0;border-radius:9px;background:transparent;color:inherit;display:grid;place-items:center;cursor:pointer}
.dfield .dcal:hover,.dfield .dcal:focus-visible{background:rgba(15,118,110,.12);outline:2px solid #0F766E;outline-offset:-2px}
.dfield .dcal svg{width:20px;height:20px}
.dfield.bad .dtext{border-color:#DC2626!important;box-shadow:0 0 0 3px rgba(220,38,38,.12)!important}
.dfield .derr{display:block;color:#B91C1C;font-size:12.5px;font-weight:500;margin-top:4px}
.dpop{position:absolute;z-index:70;left:0;right:0;top:calc(100% + 4px);max-width:320px;background:#fff;color:#0f172a;border:1px solid #cbd5e1;border-radius:14px;box-shadow:0 12px 30px rgba(15,23,42,.18);padding:10px}
body.dark .dpop{background:#1e293b;color:#e2e8f0;border-color:#334155}
.dpop .dhead{display:flex;gap:6px;align-items:center;margin-bottom:8px}.dpop .dhead select{flex:1;min-height:38px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:9px;background:inherit;color:inherit;font:inherit;font-size:14px}
.dpop .dnav{width:38px;height:38px;border:0;border-radius:9px;background:rgba(100,116,139,.12);color:inherit;font-size:18px;cursor:pointer}
.dpop .dgrid{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center}
.dpop .dgrid span{font-size:11.5px;color:#556275;padding:4px 0;font-weight:600}
body.dark .dpop .dgrid span{color:#94a3b8}
.dpop .dgrid button{height:38px;border:0;border-radius:9px;background:transparent;color:inherit;font:inherit;font-size:14px;cursor:pointer;font-variant-numeric:tabular-nums}
.dpop .dgrid button:hover{background:rgba(15,118,110,.12)}.dpop .dgrid button:focus-visible{outline:2px solid #0F766E;outline-offset:-2px}
.dpop .dgrid button.today{box-shadow:inset 0 0 0 1.5px #0F766E}.dpop .dgrid button.sel{background:#0F766E;color:#fff;font-weight:600}
.dpop .dfoot{display:flex;justify-content:space-between;margin-top:8px}.dpop .dfoot button{border:0;background:transparent;color:#0F766E;font:inherit;font-weight:600;font-size:14px;padding:8px 10px;border-radius:9px;cursor:pointer;min-height:38px}
body.dark .dpop .dfoot button{color:#5eead4}`;
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
  let seq = 0;
  const nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');

  function upgrade(inp) {
    if (inp.dataset.dmy) return;
    inp.dataset.dmy = '1';
    const id = 'dmy' + (++seq);
    const wrap = document.createElement('span'); wrap.className = 'dfield';
    const txt = document.createElement('input');
    txt.type = 'text'; txt.className = 'dtext'; txt.inputMode = 'numeric'; txt.autocomplete = 'off'; txt.maxLength = 10;
    txt.placeholder = 'dd/mm/yyyy'; txt.id = inp.id ? inp.id + '-txt' : id; txt.setAttribute('aria-describedby', id + '-fmt');
    if (inp.getAttribute('aria-label')) txt.setAttribute('aria-label', inp.getAttribute('aria-label'));
    if (inp.required) txt.setAttribute('aria-required', 'true');
    if (inp.disabled) txt.disabled = true;
    for (const c of inp.classList) txt.classList.add(c);
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'dcal'; btn.innerHTML = ICON;
    btn.setAttribute('aria-label', 'Choose date from calendar'); btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
    const fmt = document.createElement('span'); fmt.id = id + '-fmt'; fmt.className = 'sr dsr'; fmt.textContent = 'Format: day, month, year, e.g. 15/03/2027';
    fmt.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap';
    inp.parentNode.insertBefore(wrap, inp);
    wrap.append(txt, btn, fmt);
    inp.type = 'hidden'; wrap.appendChild(inp);
    txt.value = toText(nativeValue.get.call(inp));
    Object.defineProperty(inp, 'value', {   // code that sets the hidden ISO value later keeps the visible box in step
      configurable: true, get() { return nativeValue.get.call(this); },
      set(v) { nativeValue.set.call(this, v || ''); txt.value = toText(v); setErr(wrap, ''); }
    });
    const label = wrap.closest('label');
    if (label && !txt.getAttribute('aria-label')) {   // keep the accessible name the label gave the original input
      const t = Array.from(label.childNodes).filter(n => n !== wrap).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
      if (t) txt.setAttribute('aria-label', t.replace(/\s*\*\s*$/, '') + ' (dd/mm/yyyy)');
    }
    let prev = txt.value;
    txt.addEventListener('input', () => {
      const s = shape(txt.value, prev); if (s !== txt.value) txt.value = s; prev = txt.value;
      if (wrap.classList.contains('bad') && parse(txt.value)) setErr(wrap, '');
    });
    txt.addEventListener('blur', () => commit(wrap));
    txt.addEventListener('keydown', e => { if (e.key === 'Enter') commit(wrap); if (e.key === 'ArrowDown' && e.altKey) { e.preventDefault(); openCal(wrap); } });
    btn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); wrap.querySelector('.dpop') ? closeCal(wrap, true) : openCal(wrap); });
  }
  function setErr(wrap, msg) {
    wrap.classList.toggle('bad', !!msg);
    const txt = wrap.querySelector('.dtext'); let e = wrap.querySelector('.derr');
    if (msg) { if (!e) { e = document.createElement('span'); e.className = 'derr'; e.id = txt.id + '-err'; e.setAttribute('role', 'alert'); wrap.appendChild(e); } e.textContent = msg; txt.setAttribute('aria-invalid', 'true'); txt.setAttribute('aria-describedby', e.id + ' ' + txt.getAttribute('aria-describedby').split(' ').pop()); }
    else { if (e) e.remove(); txt.removeAttribute('aria-invalid'); txt.setAttribute('aria-describedby', txt.getAttribute('aria-describedby').split(' ').pop()); }
  }
  /* read what was typed into the hidden ISO field; true when it is a real date or empty */
  function commit(wrap) {
    const txt = wrap.querySelector('.dtext'), inp = wrap.querySelector('input[type=hidden]');
    const iso = parse(txt.value), before = nativeValue.get.call(inp);
    if (iso === null) { nativeValue.set.call(inp, ''); setErr(wrap, 'Use day/month/year, e.g. 15/03/2027'); if (before) fire(inp); return false; }
    nativeValue.set.call(inp, iso); txt.value = toText(iso); setErr(wrap, '');
    if (iso !== before) fire(inp);
    return true;
  }
  const fire = inp => { inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); };
  function setISO(wrap, iso) { const inp = wrap.querySelector('input[type=hidden]'); const before = nativeValue.get.call(inp); inp.value = iso; if (iso !== before) fire(inp); }

  /* ---- calendar ---- */
  function openCal(wrap) {
    document.querySelectorAll('.dpop').forEach(p => closeCal(p.parentNode));
    commit(wrap);
    const inp = wrap.querySelector('input[type=hidden]'), btn = wrap.querySelector('.dcal');
    const cur = nativeValue.get.call(inp) || todayISO();
    const st = { y: +cur.slice(0, 4), m: +cur.slice(5, 7), focus: +cur.slice(8, 10) };
    const pop = document.createElement('div'); pop.className = 'dpop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Choose a date');
    wrap.appendChild(pop); btn.setAttribute('aria-expanded', 'true');
    const thisY = new Date().getFullYear();
    const draw = focusDay => {
      const sel = nativeValue.get.call(inp), tdy = todayISO();
      const first = (new Date(st.y, st.m - 1, 1).getDay() + 6) % 7, n = new Date(st.y, st.m, 0).getDate();
      const fd = Math.min(focusDay || st.focus || 1, n); st.focus = fd;
      let years = ''; for (let y = Math.min(1950, st.y); y <= Math.max(thisY + 15, st.y); y++) years += `<option ${y === st.y ? 'selected' : ''}>${y}</option>`;
      pop.innerHTML = `<div class="dhead"><button type="button" class="dnav" data-n="-1" aria-label="Previous month">‹</button>
        <select aria-label="Month">${MONTHS.map((x, i) => `<option value="${i + 1}" ${i + 1 === st.m ? 'selected' : ''}>${x}</option>`).join('')}</select>
        <select aria-label="Year">${years}</select><button type="button" class="dnav" data-n="1" aria-label="Next month">›</button></div>
        <div class="dgrid" role="group" aria-label="${MONTHS[st.m - 1]} ${st.y}">${DAYS.map(d => `<span aria-hidden="true">${d}</span>`).join('')}${'<i></i>'.repeat(first)}${Array.from({ length: n }, (_, i) => { const iso = isoOf(st.y, st.m, i + 1); return `<button type="button" data-d="${i + 1}" class="${iso === sel ? 'sel' : ''} ${iso === tdy ? 'today' : ''}" tabindex="${i + 1 === fd ? 0 : -1}" aria-label="${i + 1} ${MONTHS[st.m - 1]} ${st.y}" ${iso === sel ? 'aria-pressed="true"' : ''}>${i + 1}</button>`; }).join('')}</div>
        <div class="dfoot"><button type="button" data-x="clear">Clear</button><button type="button" data-x="today">Today</button></div>`;
      const [ms, ys] = pop.querySelectorAll('select');
      ms.onchange = () => { st.m = +ms.value; draw(); pop.querySelector('select').focus(); };
      ys.onchange = () => { st.y = +ys.value; draw(); pop.querySelectorAll('select')[1].focus(); };
      pop.querySelectorAll('.dnav').forEach(b => b.onclick = () => { move(+b.dataset.n); draw(); pop.querySelector(`.dnav[data-n="${b.dataset.n}"]`).focus(); });
      pop.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { setISO(wrap, isoOf(st.y, st.m, +b.dataset.d)); closeCal(wrap, true); });
      pop.querySelector('[data-x=clear]').onclick = () => { setISO(wrap, ''); closeCal(wrap, true); };
      pop.querySelector('[data-x=today]').onclick = () => { setISO(wrap, todayISO()); closeCal(wrap, true); };
    };
    const move = n => { st.m += n; if (st.m < 1) { st.m = 12; st.y--; } if (st.m > 12) { st.m = 1; st.y++; } };
    pop.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return closeCal(wrap, true); }
      const b = e.target.closest('[data-d]'); if (!b) return;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (step) { e.preventDefault(); let d = +b.dataset.d + step; const n = new Date(st.y, st.m, 0).getDate(); if (d < 1) { move(-1); d += new Date(st.y, st.m, 0).getDate(); } else if (d > n) { d -= n; move(1); } draw(d); pop.querySelector(`[data-d="${d}"]`).focus(); }
      if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); move(e.key === 'PageUp' ? -1 : 1); draw(+b.dataset.d); pop.querySelector(`[data-d="${st.focus}"]`).focus(); }
    });
    draw(); (pop.querySelector('[data-d][tabindex="0"]') || pop.querySelector('[data-d]')).focus();
    const r = pop.getBoundingClientRect(); if (r.bottom > innerHeight - 8) { pop.style.top = 'auto'; pop.style.bottom = 'calc(100% + 4px)'; }
  }
  function closeCal(wrap, refocus) {
    const p = wrap && wrap.querySelector('.dpop'); if (!p) return;
    p.remove(); const b = wrap.querySelector('.dcal'); b.setAttribute('aria-expanded', 'false'); if (refocus) b.focus();
  }
  document.addEventListener('click', e => { if (!e.target.closest('.dfield')) document.querySelectorAll('.dpop').forEach(p => closeCal(p.parentNode)); }, true);
  document.addEventListener('submit', e => { if (e.target.querySelector && e.target.querySelector('.dfield') && !commitAll(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);   // no form is saved with a date that is not real

  function scan(root) { (root.querySelectorAll ? root : document).querySelectorAll('input[type=date]').forEach(upgrade); if (root.matches && root.matches('input[type=date]')) upgrade(root); }
  function start() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    scan(document);
    new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) scan(n); }).observe(document.documentElement, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  /* used by forms before saving: finish any half-typed date; false (and the box is marked) when a date is not real */
  function commitAll(root) { let ok = true, first = null; (root || document).querySelectorAll('.dfield').forEach(w => { if (!commit(w) && ok) { ok = false; first = w; } }); if (first) first.querySelector('.dtext').focus(); return ok; }
  window.DMY = { parse, toText, commitAll, upgrade, setError: (inp, msg) => { const w = inp && inp.closest('.dfield'); if (w) setErr(w, msg); } };
})();
