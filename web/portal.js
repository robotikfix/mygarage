/* Public automotive portal: verified providers only (view mg_public_providers, readable without signing in). */
(async () => {
  const app = $('#app');
  app.innerHTML = `<div class="card"><div class="row"><input id="q" class="grow" placeholder="Search name, service or area" style="flex:2"><select id="cat" style="flex:1"><option value="">All categories</option>${CATS.map(c => `<option>${esc(c)}</option>`).join('')}</select></div>
    <p class="small muted" style="margin-bottom:0">Every provider here has been checked by Robotik Fix (CAC or ID on file). Book and pay inside the free MyGarage app.</p></div><div id="list" class="grid"></div>
    <div class="card" style="margin-top:12px"><b>Are you a workshop, vulcanizer, parts dealer or agent?</b><p class="small">Apply to be listed. Robotik Fix verifies your documents before you appear here.</p><a class="btn or" href="provider.html">Apply as a provider</a> <a class="btn ghost" href="./">Open MyGarage</a></div>`;
  let all = [], cat = {};
  try {
    all = await req('/rest/v1/mg_public_providers?select=*&order=name', 'GET', undefined, false) || [];
    const c = await req('/rest/v1/mg_services_catalog?select=provider_id,name,price,duration_min&active=eq.true&order=price', 'GET', undefined, false) || [];
    c.forEach(s => (cat[s.provider_id] = cat[s.provider_id] || []).push(s));
  } catch (e) { $('#list').innerHTML = `<div class="card">${esc(e.message)}</div>`; return; }
  const show = () => {
    const q = $('#q').value.toLowerCase(), k = $('#cat').value;
    const rows = all.filter(p => (!k || p.category === k) && (!q || [p.name, p.area, p.services, p.address, ...(cat[p.id] || []).map(s => s.name)].join(' ').toLowerCase().includes(q)));
    $('#list').innerHTML = rows.map(p => `<div class="card"><div class="row between"><b>${esc(p.name)}</b>${chip('✔ Verified', 'green')}</div><div class="small muted">${esc(p.category)} · ${esc(p.area || '')}</div><p class="small">${esc(p.address || '')}</p>
      ${(cat[p.id] || []).slice(0, 6).map(s => `<div class="row between small"><span>${esc(s.name)}</span><span>${s.price != null ? money(s.price) : 'Quote'}</span></div>`).join('')}
      <div class="row" style="margin-top:8px">${p.phone ? `<a class="btn ghost" href="tel:${esc(p.phone)}">Call</a>` : ''}${p.whatsapp ? `<a class="btn ghost" target="_blank" rel="noopener" href="https://wa.me/${esc(intl(p.whatsapp))}">WhatsApp</a>` : ''}<a class="btn or" href="./#svc">Book in MyGarage</a></div></div>`).join('') || '<div class="card">No verified providers match yet.</div>';
  };
  $('#q').oninput = $('#cat').onchange = show; show();
})();
