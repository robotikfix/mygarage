/* Robotik MyGarage — Dashboard warning lights (v4.3)
   A random warning light pops up 3 times a day (morning, afternoon, evening) when the app is opened,
   with its meaning in English and Nigerian Pidgin and what to do. Never the same sign twice until all have been shown.
   Full guide: tile "Warning Lights". Icons are simplified drawings of the standard (ISO 2575) dashboard symbols. */
const MGW = (() => {
  // colour: red = stop now, amber = check soon, green/blue = information
  const C = { red: '#e11d2e', amber: '#f59e0b', green: '#16a34a', blue: '#2563eb' };
  const S_ = 'fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"';
  const I = {
    engine: `<path ${S_} d="M14 26h6l3-5h12l3 5h5v6h4v-4h3v14h-3v-4h-4v8H23l-5-5h-4z"/><path ${S_} d="M8 30v10M8 35h6"/>`,
    oil: `<path ${S_} d="M8 30l8-4h16l4 4 16-6-12 14H16l-8-4z"/><path ${S_} d="M20 26v-5h8M24 21v5"/><path fill="currentColor" d="M54 34c0 2-1.5 3.5-3 3.5S48 36 48 34s3-6 3-6 3 4 3 6z"/>`,
    temp: `<path ${S_} d="M32 10v24"/><circle ${S_} cx="32" cy="40" r="5"/><path ${S_} d="M32 16h7M32 22h7M32 28h7"/><path ${S_} d="M10 50c4-3 7 3 11 0s7 3 11 0 7 3 11 0 7 3 11 0"/>`,
    battery: `<rect ${S_} x="10" y="22" width="44" height="26" rx="3"/><path ${S_} d="M18 22v-5h7v5M39 22v-5h7v5M18 35h8M22 31v8M38 35h8"/>`,
    brake: `<circle ${S_} cx="32" cy="32" r="13"/><path ${S_} d="M14 18a22 22 0 0 0 0 28M50 18a22 22 0 0 1 0 28M32 25v9"/><circle fill="currentColor" cx="32" cy="39" r="2"/>`,
    abs: `<circle ${S_} cx="32" cy="32" r="15"/><path ${S_} d="M12 18a22 22 0 0 0 0 28M52 18a22 22 0 0 1 0 28"/><text x="32" y="37" font-size="12" font-weight="800" text-anchor="middle" fill="currentColor" font-family="Arial">ABS</text>`,
    airbag: `<circle fill="currentColor" cx="22" cy="14" r="5"/><path ${S_} d="M22 21l-4 14h12l6 12M18 35l-2 12"/><circle ${S_} cx="42" cy="30" r="9"/><path ${S_} d="M12 26l6 4"/>`,
    tyre: `<path ${S_} d="M16 44c-6-5-8-16-3-24 2-4 3-6 3-8h32c0 2 1 4 3 8 5 8 3 19-3 24"/><path ${S_} d="M12 50h40M32 22v12"/><circle fill="currentColor" cx="32" cy="40" r="2"/>`,
    esp: `<path ${S_} d="M14 30l5-9h26l5 9v8H14z"/><circle ${S_} cx="21" cy="40" r="2"/><circle ${S_} cx="43" cy="40" r="2"/><path ${S_} d="M14 50c3-4 6 4 9 0M28 50c3-4 6 4 9 0M42 50c3-4 6 4 9 0"/>`,
    steer: `<circle ${S_} cx="30" cy="32" r="15"/><circle ${S_} cx="30" cy="32" r="4"/><path ${S_} d="M15 32h11M34 32h11M30 36v11"/><path ${S_} d="M52 22v12"/><circle fill="currentColor" cx="52" cy="40" r="2"/>`,
    fuel: `<path ${S_} d="M14 50V16h22v34M10 50h30M18 22h14v8H18zM36 26l8 6v12a3 3 0 0 0 6 0V24l-6-6"/>`,
    belt: `<circle fill="currentColor" cx="30" cy="12" r="5"/><path ${S_} d="M30 19v14l-6 14M30 33l8 14M22 22l18 18"/><path ${S_} d="M20 44h20"/>`,
    door: `<path ${S_} d="M24 8h16a6 6 0 0 1 6 6v36a6 6 0 0 1-6 6H24a6 6 0 0 1-6-6V14a6 6 0 0 1 6-6z"/><path ${S_} d="M18 26l-10 6M46 26l10 6M22 18h20M22 46h20"/>`,
    bonnet: `<path ${S_} d="M10 42l6-12h32l6 12v6H10z"/><path ${S_} d="M16 30l10-14h18"/><circle ${S_} cx="18" cy="48" r="3"/><circle ${S_} cx="46" cy="48" r="3"/>`,
    boot: `<path ${S_} d="M10 42l6-12h32l6 12v6H10z"/><path ${S_} d="M48 30l-6-14H30"/><circle ${S_} cx="18" cy="48" r="3"/><circle ${S_} cx="46" cy="48" r="3"/>`,
    glow: `<path ${S_} d="M12 32c4-6 8 6 12 0s8 6 12 0 8 6 12 0 8 6 12 0"/><path ${S_} d="M10 20h44M10 44h44"/>`,
    dpf: `<rect ${S_} x="12" y="18" width="40" height="28" rx="6"/><path fill="currentColor" d="M20 26h3v3h-3zM28 30h3v3h-3zM36 25h3v3h-3zM24 36h3v3h-3zM40 35h3v3h-3z"/><path ${S_} d="M8 32h4M52 32h4"/>`,
    coolant: `<path ${S_} d="M20 14h24l-2 6v22a10 10 0 0 1-20 0V20z"/><path ${S_} d="M22 34h20"/><path ${S_} d="M10 52c4-3 7 3 11 0s7 3 11 0 7 3 11 0 7 3 11 0"/>`,
    washer: `<path ${S_} d="M10 44c10-14 34-14 44 0z"/><path ${S_} d="M32 30V18M24 22l8-6 8 6"/><path ${S_} d="M18 26l-4-6M46 26l4-6"/>`,
    pads: `<circle ${S_} cx="32" cy="32" r="12"/><path ${S_} d="M12 18a22 22 0 0 0 0 28M52 18a22 22 0 0 1 0 28"/><path ${S_} stroke-dasharray="3 4" d="M8 12a30 30 0 0 0 0 40M56 12a30 30 0 0 1 0 40"/>`,
    gear: `<circle ${S_} cx="32" cy="32" r="13"/><path ${S_} d="M32 12v6M32 46v6M12 32h6M46 32h6M18 18l4 4M42 42l4 4M18 46l4-4M42 22l4-4"/><path ${S_} d="M29 28v8M35 28v8M29 32h6"/>`,
    key: `<path ${S_} d="M8 30l6-8h36l6 8v8H8z"/><circle ${S_} cx="40" cy="44" r="6"/><path ${S_} d="M34 44H20v4M24 44v4"/>`,
    service: `<path ${S_} d="M40 12a10 10 0 0 0-10 14L12 44a4 4 0 0 0 6 6l18-18a10 10 0 0 0 14-10l-6 6-6-2-2-6z"/>`,
    water: `<path ${S_} d="M18 16h22v34H18zM40 22l6 4v18"/><path fill="currentColor" d="M29 30c0 3-2 5-4 5s-4-2-4-5 4-8 4-8 4 5 4 8z"/>`,
    highbeam: `<path ${S_} d="M30 16c-10 0-14 7-14 16s4 16 14 16c4 0 6-7 6-16s-2-16-6-16z"/><path ${S_} d="M40 20h14M40 28h14M40 36h14M40 44h14"/>`,
    lowbeam: `<path ${S_} d="M30 16c-10 0-14 7-14 16s4 16 14 16c4 0 6-7 6-16s-2-16-6-16z"/><path ${S_} d="M40 22l12 4M40 30l12 4M40 38l12 4M40 46l12 4"/>`,
    fog: `<path ${S_} d="M26 16c-8 0-12 7-12 16s4 16 12 16c4 0 6-7 6-16s-2-16-6-16z"/><path ${S_} d="M36 22h14M36 32h14M36 42h14"/><path ${S_} d="M40 16c3 5 3 27 0 32"/>`,
    indicator: `<path fill="currentColor" d="M6 32l14-12v7h8v10h-8v7zM58 32L44 20v7h-8v10h8v7z"/>`,
    cruise: `<path ${S_} d="M14 42a20 20 0 1 1 36 0"/><path ${S_} d="M32 38l9-12"/><circle fill="currentColor" cx="32" cy="38" r="3"/>`,
    lock: `<path ${S_} d="M12 34l6-10h28l6 10v10H12z"/><rect ${S_} x="34" y="10" width="16" height="12" rx="2"/><path ${S_} d="M37 10V7a5 5 0 0 1 10 0v3"/>`,
    handbrake: `<circle ${S_} cx="32" cy="32" r="13"/><path ${S_} d="M14 18a22 22 0 0 0 0 28M50 18a22 22 0 0 1 0 28"/><text x="32" y="38" font-size="16" font-weight="800" text-anchor="middle" fill="currentColor" font-family="Arial">P</text>`,
  };
  // [id, icon, colour, name, English meaning, English action, Pidgin meaning + action]
  const L = [
    ['engine', 'engine', 'amber', 'Check engine light', 'The engine computer has found a fault — it can be small (loose fuel cap) or serious (misfire, sensor, catalytic converter).', 'If steady: drive gently and get a diagnostic scan soon. If FLASHING: slow down and stop — the engine is misfiring and can damage the catalytic converter.', 'Engine computer don see wahala for engine. If e just dey on, drive jeje go do scan quick. If e dey blink, slow down park — engine dey misfire, e fit spoil am pass.'],
    ['oil', 'oil', 'red', 'Engine oil pressure', 'The engine is not getting enough oil pressure. Driving on can destroy the engine within minutes.', 'Stop safely and switch off NOW. Check the oil level. Do not drive until it is fixed.', 'Engine no dey get enough oil. Park sharp-sharp, off the engine, check oil. No drive am like that o — engine fit knock for few minutes.'],
    ['temp', 'temp', 'red', 'Engine overheating', 'The engine coolant is too hot. Driving on can blow the head gasket or warp the engine.', 'Stop and switch off. Wait 30 minutes — never open the radiator cap while hot. Check coolant and fan.', 'Engine don too hot. Park, off am, wait like 30 minutes. No open radiator cover when e still hot — hot water fit burn you. Check water and fan.'],
    ['battery', 'battery', 'red', 'Battery / charging fault', 'The alternator is not charging the battery. The car will run on battery power only and soon die.', 'Switch off AC, radio and extra lights. Drive straight to a workshop or home. Do not switch off the engine on the way if you can avoid it.', 'Alternator no dey charge battery. Motor dey use only battery power, e go soon die. Off AC and radio, drive straight go mechanic. No off engine for road if you fit avoid am.'],
    ['brake', 'brake', 'red', 'Brake system warning', 'Brake fluid is low, the brake system has a fault, or the handbrake is still on.', 'First release the handbrake. If the light stays on, stop and check brake fluid. Do not drive if the pedal feels soft.', 'Brake get problem — brake oil fit don low, or handbrake still dey up. Release handbrake first. If light still dey, park check brake oil. If brake pedal soft, no drive am at all.'],
    ['handbrake', 'handbrake', 'red', 'Parking brake on', 'The handbrake (parking brake) is engaged.', 'Release it fully before driving. Driving with it on overheats the rear brakes.', 'Handbrake still dey up. Release am finish before you move. If you drive with am, back brake go hot and spoil.'],
    ['abs', 'abs', 'amber', 'ABS warning', 'The anti-lock braking system is off because of a fault. Normal brakes still work, but wheels can lock in an emergency stop.', 'Drive carefully, keep more distance and get the ABS sensor checked.', 'ABS no dey work. Normal brake still dey, but if you match brake hard, tyre fit lock and motor slide. Drive softly, give space, go check ABS sensor.'],
    ['airbag', 'airbag', 'red', 'Airbag (SRS) fault', 'There is a fault in the airbag system — the airbags may NOT open in a crash.', 'Get it checked as soon as possible. Do not ignore it.', 'Airbag system get fault — if accident happen, airbag fit no open. Go check am quick, no just leave am.'],
    ['tyre', 'tyre', 'amber', 'Low tyre pressure (TPMS)', 'One or more tyres has low air pressure.', 'Check all tyres and pump to the pressure on the door sticker. Look for a nail or puncture.', 'One tyre or more no get enough air. Check all tyre, pump am reach the pressure wey dey door sticker. Check if nail dey inside — go vulcanizer.'],
    ['esp', 'esp', 'amber', 'Stability / traction control', 'FLASHING: the system is working to stop wheel spin on a slippery road. STEADY: the system is off or faulty.', 'Flashing: ease off the throttle. Steady: drive carefully and have it checked.', 'If e dey blink, e mean say motor dey slide and the system dey help you — reduce speed. If e just dey on, the system don off or spoil — drive gently, go check am.'],
    ['steer', 'steer', 'red', 'Power steering fault', 'The power steering has a fault. Steering may become very heavy.', 'Drive slowly with both hands firmly on the wheel and get it checked.', 'Power steering get fault — steering fit become heavy well-well. Hold steering with two hands, drive slow, go mechanic.'],
    ['fuel', 'fuel', 'amber', 'Low fuel', 'The fuel tank is nearly empty — usually 40–60 km of driving left.', 'Go to the nearest filling station. Running dry can damage the fuel pump.', 'Fuel don almost finish. Go filling station wey near. If fuel finish for tank, e fit spoil fuel pump.'],
    ['belt', 'belt', 'red', 'Seatbelt reminder', 'Driver or passenger seatbelt is not fastened.', 'Buckle up — it is the law and it saves lives.', 'Person never wear seatbelt. Wear am — na law, and e dey save life. FRSC go catch you too.'],
    ['door', 'door', 'red', 'Door open', 'One or more doors is not fully closed.', 'Stop and close all doors properly before moving.', 'One door never close well. Stop, close all the door well before you move.'],
    ['bonnet', 'bonnet', 'red', 'Bonnet open', 'The bonnet (hood) is not fully closed.', 'Stop and close it — it can fly open at speed and block your view.', 'Bonnet never close well. Stop close am — e fit open for road when you dey speed, block your eye.'],
    ['boot', 'boot', 'red', 'Boot open', 'The boot (trunk) is not fully closed.', 'Close it before driving so nothing falls out and fumes do not enter.', 'Boot never close well. Close am before you drive, make load no fall comot.'],
    ['glow', 'glow', 'amber', 'Glow plug (diesel)', 'On a diesel engine the glow plugs are warming up. If it stays on or flashes while driving, there is an engine fault.', 'Wait for it to go out before starting. If it flashes while driving, get a scan.', 'For diesel engine, glow plug dey warm. Wait make light off before you start. If e dey blink when you dey drive, engine get fault — go do scan.'],
    ['dpf', 'dpf', 'amber', 'Diesel particulate filter', 'The DPF (soot filter) on a diesel is getting blocked.', 'Drive at steady highway speed for 15–20 minutes to clean it. If it stays on, see a mechanic.', 'Diesel filter don block with soot. Drive for express steady like 15–20 minutes make e clean. If light no off, go mechanic.'],
    ['coolant', 'coolant', 'amber', 'Low coolant', 'The coolant (radiator water) level is low.', 'When the engine is COLD, top up with coolant and check for leaks.', 'Radiator water don low. When engine don cold, add coolant, check if e dey leak.'],
    ['washer', 'washer', 'amber', 'Low washer fluid', 'The windscreen washer bottle is nearly empty.', 'Top up with water and screen-wash.', 'Water for windscreen washer don almost finish. Fill am with water and screen-wash.'],
    ['pads', 'pads', 'amber', 'Brake pads worn', 'The brake pads are worn thin.', 'Replace the brake pads soon — worn pads damage the discs and increase stopping distance.', 'Brake pad don wear finish. Change am quick — if you leave am, e go chop disc and brake no go hold well.'],
    ['gear', 'gear', 'red', 'Transmission / gearbox warning', 'The automatic gearbox has a fault or is overheating.', 'Stop and let it cool. If it comes back, drive gently to a workshop — do not tow an automatic far on its wheels.', 'Gearbox get problem or don too hot. Park make e cool. If e still show, drive softly go mechanic.'],
    ['key', 'key', 'amber', 'Key / immobiliser', 'The car does not recognise the key, or the key battery is low.', 'Try the spare key or replace the key battery. If the car will not start, call Robotik Fix.', 'Motor no recognise the key, or key battery don low. Try spare key or change key battery. If motor no gree start, call Robotik Fix.'],
    ['service', 'service', 'amber', 'Service due', 'The car is due for its scheduled service (oil change and checks).', 'Book a service soon to avoid bigger repairs.', 'Time don reach to service the motor — oil change and checks. Book service quick so bigger wahala no come.'],
    ['water', 'water', 'amber', 'Water in fuel (diesel)', 'Water has collected in the diesel fuel filter.', 'Have the filter drained soon. Bad fuel can damage the injectors.', 'Water don enter diesel filter. Make dem drain am quick — bad fuel fit spoil injector.'],
    ['lock', 'lock', 'red', 'Security / anti-theft', 'Flashing when parked is normal (alarm armed). On while driving means a security system fault.', 'If it stays on and the car will not start, try the spare key or call for help.', 'If e dey blink when motor park, normal — alarm dey on. If e dey on when you dey drive or motor no start, security system get fault — try spare key or call help.'],
    ['highbeam', 'highbeam', 'blue', 'High beam (full lights) on', 'Your headlights are on full beam.', 'Switch to dipped lights when cars are coming towards you — full beam blinds other drivers.', 'Your headlight dey for full. When motor dey come from front, dim am — full light dey blind other drivers.'],
    ['lowbeam', 'lowbeam', 'green', 'Headlights on', 'Your dipped headlights are on.', 'Normal. Use them at night, in rain and in dust.', 'Your headlight dey on. Normal — use am for night, rain and when dust plenty.'],
    ['fog', 'fog', 'green', 'Fog lights on', 'Your front fog lights are on.', 'Use only in fog, heavy rain or harmattan haze — switch off in clear weather.', 'Fog light dey on. Use am only for fog, heavy rain or harmattan — off am when weather clear.'],
    ['indicator', 'indicator', 'green', 'Indicators / hazard lights', 'Your turn signals (or both, for hazard lights) are flashing.', 'Cancel after turning. Very fast flashing means a bulb has blown.', 'Your trafficator dey on. Off am after you turn. If e dey blink too fast, one bulb don blow.'],
    ['cruise', 'cruise', 'green', 'Cruise control on', 'Cruise control is holding your speed.', 'Do not use it in traffic, rain or on bad roads.', 'Cruise control dey hold speed for you. No use am for traffic, rain or bad road.'],
  ];
  const byId = Object.fromEntries(L.map(x => [x[0], x]));
  const icon = (id, size = 72) => { const x = byId[id]; return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" style="color:${C[x[2]]}" role="img" aria-label="${esc(x[3])}">${I[x[1]]}</svg>`; };
  const LEVEL = { red: '🔴 Stop now / Park sharp-sharp', amber: '🟠 Check soon / Check am quick', green: '🟢 Information / Na info', blue: '🔵 Information / Na info' };
  function card(id) {
    const x = byId[id];
    return `<div style="text-align:center"><div style="display:inline-grid;place-items:center;width:110px;height:110px;border-radius:24px;background:#0b1220;box-shadow:inset 0 0 18px rgba(0,0,0,.6),0 6px 16px -6px ${C[x[2]]}">${icon(id, 80)}</div>
      <h2 style="margin:10px 0 2px">${esc(x[3])}</h2><div class="small" style="color:${C[x[2]]};font-weight:700">${LEVEL[x[2]]}</div></div>
      <div class="card" style="margin-top:12px"><div class="small muted" style="font-weight:700">🇬🇧 ENGLISH</div><p style="margin:4px 0">${esc(x[4])}</p><p style="margin:4px 0"><b>What to do:</b> ${esc(x[5])}</p></div>
      <div class="card"><div class="small muted" style="font-weight:700">🇳🇬 PIDGIN</div><p style="margin:4px 0">${esc(x[6])}</p></div>`;
  }
  // ---- 3 times a day: morning (5–12), afternoon (12–17), evening (17–23) ----
  const slot = (d = new Date()) => { const h = d.getHours(); return h >= 5 && h < 12 ? 'm' : h >= 12 && h < 17 ? 'a' : h >= 17 && h < 23 ? 'e' : null; };
  const st = () => (S.settings.wl = S.settings.wl || { day: '', shown: [], seen: [] });
  function pick() {
    const w = st(); let left = L.map(x => x[0]).filter(id => !w.seen.includes(id));
    if (!left.length) { w.seen = []; left = L.map(x => x[0]); }
    // red (most important) signs come up a little more often
    const pool = left.flatMap(id => byId[id][2] === 'red' ? [id, id] : [id]);
    return pool[Math.floor(Math.random() * pool.length)];
  }
  function due(now = new Date()) {
    if (S.settings.wlOff || SEC.st.locked || !S.vehicles.length) return false;
    const s = slot(now); if (!s) return false;
    const w = st(), d = today();
    if (w.day !== d) { w.day = d; w.shown = []; }
    return !w.shown.includes(s);
  }
  function show(id, auto) {
    id = id || pick(); const w = st();
    if (!w.seen.includes(id)) w.seen.push(id);
    if (auto) { const s = slot(); if (s && !w.shown.includes(s)) w.shown.push(s); }
    save();
    const n = w.seen.length;
    sheet(`<div class="small muted" style="text-align:center">🚦 Know your dashboard · sign ${n} of ${L.length}</div>${card(id)}
      <div class="grid2"><button class="btn" id="wlnext">Next sign</button><button class="btn ghost" id="wlall">See all signs</button></div>
      <button class="btn wa block" id="wlask" style="margin-top:8px">This light is ON in my car — ask Robotik Fix</button>
      <button class="btn ghost block" id="wlok" style="margin-top:8px">Got it</button>
      ${auto ? '<p class="small muted" style="text-align:center;margin:8px 0 0">You see one sign in the morning, afternoon and evening. <a href="#" id="wloff">Turn off</a></p>' : ''}`, el => {
      $('#wlnext', el).onclick = () => show(pick(), false);
      $('#wlall', el).onclick = () => { closeSheet(); go('svc', 'warnlights'); };
      $('#wlok', el).onclick = closeSheet;
      $('#wlask', el).onclick = () => window.open(waLink(`Hello Robotik Fix, the "${byId[id][3]}" warning light is on in my car${curV() && V(curV()) ? ' (' + V(curV()).name + ' ' + (V(curV()).plate || '') + ')' : ''}. What should I do?`), '_blank', 'noopener');
      if ($('#wloff', el)) $('#wloff', el).onclick = e => { e.preventDefault(); S.settings.wlOff = true; save(); closeSheet(); toast('Daily warning-light tips turned off — turn on again under Warning Lights'); };
    });
  }
  // never interrupt: only on the Home screen, no window open, and the user has not touched the phone for a few seconds
  let lastTouch = Date.now();
  ['pointerdown', 'keydown', 'scroll'].forEach(ev => document.addEventListener(ev, () => { lastTouch = Date.now(); }, { passive: true, capture: true }));
  function maybeShow(force) { if (due() && !$('#scrim') && (force || (nav.page === 'home' && Date.now() - lastTouch > 3500))) show(null, true); }
  // ---- the guide page ----
  function page(el) {
    const groups = [['red', '🔴 Red — stop as soon as it is safe'], ['amber', '🟠 Amber — check soon'], ['green', '🟢 Green / 🔵 Blue — information']];
    el.innerHTML = `<div class="card small">Tap any light for its meaning in English and Pidgin. A random sign also pops up three times a day to help you learn them.
      <label class="row" style="margin-top:8px"><input type="checkbox" id="wlon" style="width:auto" ${S.settings.wlOff ? '' : 'checked'}> Show me a sign 3 times a day</label></div>
      ${groups.map(([c, t]) => `<h3>${t}</h3><div class="wlgrid">${L.filter(x => x[2] === c || (c === 'green' && x[2] === 'blue')).map(x => `<button class="wlcell" data-wl="${x[0]}"><span class="wlico">${icon(x[0], 44)}</span><span>${esc(x[3])}</span></button>`).join('')}</div>`).join('')}
      <p class="small muted">Symbols vary a little between makes. Always check your owner's manual — and if a red light comes on, stop safely and call Robotik Fix: ${esc(WS.phone || '0803 251 6258')}.</p>`;
    $('#wlon', el).onchange = e => { S.settings.wlOff = !e.target.checked; save(); toast(e.target.checked ? 'Daily signs on' : 'Daily signs off'); };
    $$('[data-wl]', el).forEach(b => b.onclick = () => show(b.dataset.wl, false));
  }
  // ---- wiring (nothing removed) ----
  G3.dash = '<path d="M5 17a8 8 0 1 1 14 0"/><path d="M12 13l3-4"/><circle cx="12" cy="14" r="1.4" fill="currentColor"/><path d="M8 18h8"/>';
  const tile = ['warnlights', 'dash', 'Warning Lights', 'amber'];
  const grp = TILE_GROUPS.find(g => /smart/i.test(g[0])) || TILE_GROUPS[0];
  grp[1].push(tile); TILE.warnlights = tile;
  SVC_INTRO.warnlights = 'What each dashboard warning light means — in English and Pidgin — and what to do.';
  SVC.warnlights = page;
  if (typeof MGS !== 'undefined') { /* searchable through the tile; extra words below */ }
  const css = document.createElement('style');
  css.textContent = `.wlgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:8px}.wlcell{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 6px;border-radius:14px;border:1px solid var(--line);background:var(--card);color:var(--ink);font-size:12px;cursor:pointer}
    .wlico{display:grid;place-items:center;width:58px;height:58px;border-radius:14px;background:#0b1220}`;
  document.head.appendChild(css);
  // after the daily reminders, if no other window is open
  setTimeout(() => maybeShow(), 4500);
  setInterval(() => { if (document.visibilityState === 'visible') maybeShow(); }, 20000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(() => maybeShow(), 4500); });
  if (!SEC.st.locked && S.vehicles.length && (nav.page === 'home' || nav.page === 'more')) render();
  return { show, due, slot, list: L, maybeShow };
})();
