/* Robotik MyGarage — automatic vehicle pictures (v5.5)
   When a vehicle has no photo of its own, MyGarage shows a small picture made from its year, make, model and colour:
     1. a real studio render from IMAGIN.studio when Robotik Fix has a customer key (MG_CONFIG.imaginKey) and the phone is online;
     2. otherwise, and offline, a built-in drawing of the right body shape (saloon, hatchback, SUV, pickup, van/bus, coupe)
        painted in the vehicle's colour. Nothing is uploaded; the owner's own photo always comes first.
   The vehicle form shows the picture live as the owner types. */
const MGPIC = (() => {
  const KEY = String((window.MG_CONFIG && window.MG_CONFIG.imaginKey) || '').trim();
  const COLOURS = [
    [/pearl\s*white|snow|ivory|white/, '#f4f5f2'], [/cream|beige|sand/, '#e6d8b8'], [/champagne/, '#d8c7a0'], [/gold/, '#c9a54a'],
    [/silver/, '#c3c7cc'], [/ash|grey|gray|gun\s*metal|graphite|titanium/, '#7c8289'], [/charcoal/, '#3d4247'], [/black|onyx/, '#16181b'],
    [/wine|maroon|burgundy|claret/, '#6d1a2a'], [/red|cherry/, '#c1121f'], [/orange/, '#e8620c'], [/yellow/, '#f2c40c'],
    [/navy|dark\s*blue/, '#1d2f5a'], [/sky|light\s*blue|baby\s*blue/, '#7fb3e0'], [/blue/, '#1f5fbf'], [/teal|turquoise/, '#1a8a8a'],
    [/army|olive|khaki/, '#5b6236'], [/dark\s*green|bottle\s*green/, '#1f4a2e'], [/green/, '#2f8f46'], [/brown|bronze|coffee|chocolate/, '#6b4a2f'],
    [/purple|violet|plum/, '#5b2a7c'], [/pink/, '#e07aa5']];
  function colourHex(c) {
    const s = String(c || '').toLowerCase().trim(); if (/^#[0-9a-f]{6}$/.test(s)) return s;
    const m = COLOURS.find(([r]) => r.test(s)); return m ? m[1] : '#9aa3ad';
  }
  const STYLES = {
    pickup: /hi ?-?lux|tacoma|tundra|navara|ranger|d-?max|f-?150|f150|frontier|l200|triton|amarok|bt-?50|silverado|sierra|ram\b|pick-?up|gladiator|t60|landtrek|kb\b/,
    van: /hiace|sienna|odyssey|quest|sprinter|transit|coaster|rosa|bus|van|hiroof|urvan|alphard|previa|estima|starex|h-?1|carnival|sedona|vito|caravan|grand caravan|master|boxer|ducato|toyota noah|voxy|alza|innova/,
    suv: /rav ?4|highlander|prado|land ?cruiser|4runner|sequoia|fortuner|venza|c-?hr|cr-?v|pilot|hr-?v|passport|santa ?fe|tucson|creta|palisade|kona|sportage|sorento|seltos|telluride|pathfinder|murano|x[- ]?trail|rogue|armada|patrol|qashqai|explorer|edge|escape|expedition|everest|bronco|\bx[1-7]\b|gl[abcesk]|\bml\b|g-?class|g ?wagon|range ?rover|discovery|defender|evoque|velar|\b(rx|gx|lx|nx|ux)\b|\bq[3-8]\b|tiguan|touareg|cayenne|macan|outlander|pajero|montero|grand cherokee|cherokee|compass|wrangler|tahoe|suburban|traverse|equinox|trailblazer|captiva|escalade|navigator|cx-?[3-9]|terrain|acadia|yukon|mdx|rdx|qx\d+|fx\d+|xc\d0|jeep|suv|geely|chery tiggo|tiggo|haval|jetour|terios|rush|duster/,
    hatch: /yaris|vitz|fit\b|jazz|golf|polo|i10|i20|picanto|rio\b|matrix|swift|alto|celerio|micra|march|note|spark|aveo|sandero|clio|208|fiesta|focus hatch|mini\b|up!?|hatch|corolla hatch|auris|ist\b|passo/,
    coupe: /coupe|mustang|camaro|86\b|gt86|supra|370z|350z|challenger|corvette|911|tt\b|rc\b|brz/
  };
  function styleOf(v) {
    const p = String((v && v.picStyle) || '').toLowerCase();
    if (p && p !== 'auto') return { saloon: 'saloon', hatchback: 'hatch', suv: 'suv', pickup: 'pickup', 'van / bus': 'van', coupe: 'coupe' }[p] || 'saloon';
    const t = ((v && v.make) || '') + ' ' + ((v && v.model) || '') + ' ' + ((v && v.bodyType) || ''), s = t.toLowerCase().replace(/\s+/g, ' '), s2 = s.replace(/[-_/]+/g, ' ');
    for (const k of ['pickup', 'van', 'suv', 'coupe', 'hatch']) if (STYLES[k].test(s) || STYLES[k].test(s2)) return k;
    return 'saloon';
  }
  const shade = (hex, f) => '#' + [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * f)))).map(n => n.toString(16).padStart(2, '0')).join('');
  // side views, 200 x 100, ground at y=82, wheels drawn on top
  const BODY = {
    saloon: { b: 'M10 70 Q10 58 24 56 L58 52 Q70 36 86 34 L124 34 Q140 36 152 50 L182 54 Q192 56 192 66 L192 74 Q192 77 188 77 L14 77 Q10 77 10 72 Z', w: 'M64 52 Q74 39 87 38 L104 38 L104 52 Z M108 38 L123 38 Q136 40 146 51 L108 52 Z', wh: [[48, 76, 13], [156, 76, 13]] },
    hatch: { b: 'M14 70 Q14 58 28 55 L56 51 Q68 32 86 30 L134 30 Q150 31 160 46 Q178 50 184 58 L186 74 Q186 77 182 77 L18 77 Q14 77 14 72 Z', w: 'M62 51 Q72 35 87 34 L106 34 L106 51 Z M110 34 L133 34 Q146 35 154 48 L110 51 Z', wh: [[50, 76, 13], [152, 76, 13]] },
    suv: { b: 'M10 68 Q10 52 22 50 L42 48 Q52 26 70 24 L156 24 Q168 25 174 40 L184 48 Q192 50 192 62 L192 74 Q192 78 187 78 L15 78 Q10 78 10 73 Z', w: 'M50 48 Q58 30 72 29 L104 29 L104 48 Z M108 29 L154 29 Q164 30 168 46 L108 48 Z', wh: [[48, 76, 15], [156, 76, 15]] },
    pickup: { b: 'M8 70 Q8 54 20 52 L40 50 Q50 28 66 26 L108 26 Q116 27 118 40 L118 50 L192 50 L192 74 Q192 78 187 78 L13 78 Q8 78 8 73 Z', w: 'M48 50 Q56 32 68 31 L86 31 L86 50 Z M90 31 L106 31 Q112 32 113 40 L113 50 L90 50 Z', wh: [[44, 76, 15], [158, 76, 15]] },
    van: { b: 'M12 74 L12 40 Q14 22 32 20 L176 20 Q190 21 190 36 L192 74 Q192 78 187 78 L17 78 Q12 78 12 74 Z', w: 'M20 46 L22 34 Q26 26 36 26 L50 26 L50 46 Z M56 26 L88 26 L88 44 L56 44 Z M94 26 L126 26 L126 44 L94 44 Z M132 26 L164 26 L164 44 L132 44 Z', wh: [[44, 76, 14], [160, 76, 14]] },
    coupe: { b: 'M8 70 Q8 60 22 58 L62 54 Q78 38 96 36 L122 36 Q138 38 154 52 L184 56 Q194 58 194 66 L194 73 Q194 77 190 77 L12 77 Q8 77 8 72 Z', w: 'M70 54 Q82 42 97 40 L110 40 L110 54 Z M114 40 L121 40 Q133 42 144 53 L114 54 Z', wh: [[48, 76, 13], [158, 76, 13]] }
  };
  function svg(v) {
    const s = styleOf(v), d = BODY[s], c = colourHex(v && v.colour), light = parseInt(c.slice(1, 3), 16) + parseInt(c.slice(3, 5), 16) + parseInt(c.slice(5, 7), 16) > 600;
    const wheel = ([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#1b1d20"/><circle cx="${x}" cy="${y}" r="${r * 0.55}" fill="#b8bec5"/><circle cx="${x}" cy="${y}" r="${r * 0.18}" fill="#5c636b"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" role="img" aria-label="${s === 'hatch' ? 'hatchback' : s} in ${String((v && v.colour) || 'grey').replace(/[<>&"]/g, '')}">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(c, 1.18)}"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${shade(c, .7)}"/></linearGradient></defs>
<ellipse cx="100" cy="88" rx="92" ry="6" fill="#000" opacity=".12"/>
<path d="${d.b}" fill="url(#g)" stroke="${light ? '#9aa1a8' : shade(c, .55)}" stroke-width="1.2"/>
<path d="${d.w}" fill="#2b3a48" opacity=".9"/>
${s === 'pickup' ? '<path d="M118 50 L192 50" stroke="' + shade(c, .6) + '" stroke-width="1.4"/>' : ''}
<rect x="${s === 'van' ? 184 : 180}" y="${s === 'van' || s === 'suv' || s === 'pickup' ? 56 : 60}" width="9" height="5" rx="2" fill="#fff6c8"/><rect x="${s === 'van' ? 12 : 10}" y="${s === 'van' || s === 'suv' || s === 'pickup' ? 56 : 62}" width="6" height="5" rx="2" fill="#d1242f"/>
${d.wh.map(wheel).join('')}</svg>`;
  }
  const dataUrl = v => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(v));
  const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  /* v5.5.2: multi-word and written-differently model names ("Land Cruiser Prado", "Range Rover Sport", "CRV", "Rav-4",
     "C300") are mapped to one model family (and range). To be checked against the studio's car list once a key is issued. */
  const FAM = [['land cruiser prado', 'land-cruiser', 'land-cruiser-prado'], ['land cruiser', 'land-cruiser'], ['range rover sport', 'range-rover-sport'], ['range rover evoque', 'range-rover-evoque'],
    ['range rover velar', 'range-rover-velar'], ['range rover', 'range-rover'], ['grand cherokee', 'grand-cherokee'], ['grand caravan', 'grand-caravan'], ['santa fe', 'santa-fe'], ['x trail', 'x-trail'],
    ['cr v', 'cr-v'], ['hr v', 'hr-v'], ['c hr', 'c-hr'], ['rav 4', 'rav4'], ['4 runner', '4runner'], ['f 150', 'f-150'], ['d max', 'd-max'], ['bt 50', 'bt-50'], ['corolla cross', 'corolla-cross'],
    ['model 3', 'model-3'], ['model y', 'model-y'], ['model s', 'model-s'], ['model x', 'model-x'], ['1 series', '1-series'], ['3 series', '3-series'], ['5 series', '5-series'], ['7 series', '7-series'],
    ['a class', 'a-class'], ['c class', 'c-class'], ['e class', 'e-class'], ['s class', 's-class'], ['g class', 'g-class'], ['m class', 'm-class'], ['gl class', 'gl-class']];
  function family(model) {
    let m = ' ' + String(model || '').toLowerCase().replace(/[-_/.]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
    m = m.replace(/ rav4 /, ' rav 4 ').replace(/ crv /, ' cr v ').replace(/ hrv /, ' hr v ').replace(/ chr /, ' c hr ').replace(/ xtrail /, ' x trail ').replace(/ 4runner /, ' 4 runner ').replace(/ f150 /, ' f 150 ').replace(/ dmax /, ' d max ')
      .replace(/ ([aces])\s?(\d{3})(\s?[a-z]+)? /, ' $1 class ').replace(/ ml\s?\d{3} /, ' m class ').replace(/ gl\s?\d{3} /, ' gl class ').replace(/ ([1357])\d{2}[a-z]* /, ' $1 series ');
    const t = m.trim(), f = FAM.find(([k]) => t === k || t.startsWith(k + ' '));
    if (f) return { family: f[1], range: f[2] || '' };
    return { family: slug(t.split(' ')[0]), range: '' };
  }
  function imaginUrl(v) {
    if (!KEY || !v || !v.make || !v.model) return '';
    const fm = family(v.model);
    const q = { customer: KEY, make: slug(v.make), modelFamily: fm.family, angle: '23', zoomType: 'fullscreen', width: '400' };
    if (fm.range) q.modelRange = fm.range;
    if (/^\d{4}$/.test(String(v.year || ''))) q.modelYear = String(v.year);
    if (v.colour) q.paintDescription = slug(v.colour);
    return 'https://cdn.imagin.studio/getImage?' + new URLSearchParams(q).toString();
  }
  // <img> that tries the studio render and falls back to the drawing (offline, unknown model, or no key)
  function imgHTML(v, cls) {
    const fb = dataUrl(v), u = navigator.onLine !== false ? imaginUrl(v) : '';
    return `<img alt="${esc([v.colour, v.year, v.make, v.model].filter(Boolean).join(' ') || 'Vehicle')}" class="${cls || 'mgpic'}" src="${esc(u || fb)}"${u ? ` data-fb="${esc(fb)}"` : ''} style="object-fit:contain;background:transparent">`;
  }
  function wireFallbacks(root) { $$('img[data-fb]', root).forEach(i => { if (i.dataset.w) return; i.dataset.w = 1; i.addEventListener('error', () => { i.src = i.dataset.fb; i.removeAttribute('data-fb'); }, { once: true }); }); }
  function fillAuto(root) {
    $$('[data-pv]', root || document).forEach(el => { if (el.dataset.photo) return; const v = V(el.dataset.pv); if (!v) return; el.innerHTML = imgHTML(v); el.classList.add('autopic'); });
    wireFallbacks(root || document);
  }

  // ---- wiring (nothing removed) ----
  // 1) every vehicle picture spot knows its vehicle, so it can be drawn when there is no photo
  const tag = fn => function (v) { const h = fn.apply(this, arguments); return v && v.id ? h.replace(/data-photo="/g, `data-pv="${v.id}" data-photo="`) : h; };
  vHeroHTML = tag(vHeroHTML); vehicleCard = tag(vehicleCard);
  const _fill = fillPhotos; fillPhotos = async function (root) { try { fillAuto(root); } catch (e) { } return _fill.apply(this, arguments); };
  // the vehicle switcher and the vehicle page build their pictures inline: tag them after they render
  const _render = render; render = function () { const r = _render.apply(this, arguments);
    try { $$('[data-sv] [data-photo]').forEach(el => { if (!el.dataset.pv) el.dataset.pv = el.closest('[data-sv]').dataset.sv; });
      if (nav.page === 'vehicles' && nav.detail) $$('#view .card .vimg[data-photo]').forEach(el => { if (!el.dataset.pv) el.dataset.pv = nav.detail; });
      fillAuto(document); } catch (e) { } return r; };
  // 2) colour and picture shape in the vehicle form, with a live preview
  const vf = SCHEMA.vehicle.fields, ci = vf.findIndex(f => f.k === 'colour');
  if (ci >= 0) { const c = vf.splice(ci, 1)[0]; delete c.adv; c.g = 'id'; c.ph = 'e.g. Silver, Black, Wine'; c.hint = 'Used for the vehicle picture'; vf.splice(Math.max(0, vf.findIndex(f => f.k === 'year') + 1), 0, c); }
  if (!vf.some(f => f.k === 'picStyle')) vf.splice(vf.findIndex(f => f.k === 'photo'), 0, { k: 'picStyle', l: 'Picture shape', t: 'select', o: ['Auto', 'Saloon', 'Hatchback', 'SUV', 'Pickup', 'Van / bus', 'Coupe'], adv: 1 });
  const _open = openForm; openForm = function (type) { const r = _open.apply(this, arguments);
    if (type === 'vehicle') try { const f = $('#ff'); if (f && !$('#mgpicprev', f)) {
      const box = document.createElement('div'); box.id = 'mgpicprev'; box.className = 'card'; box.style.cssText = 'display:flex;gap:12px;align-items:center;padding:10px;margin:6px 0';
      box.innerHTML = '<div class="vimg" style="width:120px;height:64px;flex:none"></div><span class="small muted">Picture made from the year, make, model and colour. Add your own photo under More details to use it instead.</span>';
      const before = $('.fmore', f) || $('.fbtns', f); f.insertBefore(box, before);
      const val = k => f.elements[k] ? f.elements[k].value : '';
      const upd = () => { const v = { year: val('year'), make: val('make'), model: val('model'), colour: val('colour'), picStyle: val('picStyle') }; $('.vimg', box).innerHTML = imgHTML(v); wireFallbacks(box); };
      let t; ['make', 'model', 'year', 'colour', 'picStyle'].forEach(k => f.elements[k] && f.elements[k].addEventListener(k === 'picStyle' ? 'change' : 'input', () => { clearTimeout(t); t = setTimeout(upd, 350); }));
      upd(); } } catch (e) { }
    return r; };
  const css = document.createElement('style');
  css.textContent = '.autopic{background:linear-gradient(180deg,#eef2f7,#dfe6ee)!important}.autopic img,.vimg img.mgpic,.vpic img.mgpic{width:100%;height:100%;object-fit:contain}body.dark .autopic{background:linear-gradient(180deg,#1d2633,#141b24)!important}';
  document.head.appendChild(css);
  if (S && !SEC.st.locked) try { render(); } catch (e) { }
  return { svg, dataUrl, styleOf, colourHex, imaginUrl, family, fillAuto };
})();
