// ============================================================
//  North America Outage Map – browser code
// ============================================================

const CATEGORIES = {
  power:     { label: 'Power',            color: '#ff5a5f', icon: '⚡' },
  internet:  { label: 'Internet',         color: '#a46bf5', icon: '🌐' },
  telecom:   { label: 'Phone & Telecom',  color: '#3fb6ff', icon: '📞' },
  banking:   { label: 'Banking',          color: '#f7c948', icon: '🏦' },
  weather:   { label: 'Severe Weather',   color: '#ff9f43', icon: '⛈️' },
  community: { label: 'User Reports',     color: '#e879f9', icon: '📣' },
};
const CITY_RADIUS_KM = 50;
const AUTO_REFRESH_MIN = 5;
const DEMO = new URLSearchParams(location.search).get('demo') === '1';

const state = { data: null, filter: null, city: null };

// ---------- helpers ----------
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const catOf = (o) => (o.community ? 'community' : o.category);
const colorOf = (o) => CATEGORIES[catOf(o)]?.color || '#999';

function timeAgo(iso) {
  if (!iso) return '';
  const mins = Math.round((Date.now() - new Date(iso)) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

function distanceKm(a, b) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

// ---------- map ----------
const map = L.map('map', { zoomControl: true, worldCopyJump: true, minZoom: 3 }).setView([45, -97], 4);

// Free OpenStreetMap tiles (no key), turned dark with CSS (see .dark-tiles in styles.css)
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  maxZoom: 19,
  className: 'dark-tiles',
}).addTo(map);

// Clusters look like the bubbles in your screenshot: colour = most common outage type.
const clusters = L.markerClusterGroup({
  showCoverageOnHover: false,
  maxClusterRadius: 55,
  iconCreateFunction(cluster) {
    const kids = cluster.getAllChildMarkers();
    const counts = {};
    let urgent = false;
    kids.forEach((m) => {
      const o = m.options.outage;
      counts[catOf(o)] = (counts[catOf(o)] || 0) + 1;
      if (o.severity >= 2) urgent = true;
    });
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    const n = kids.length;
    const size = n < 10 ? 34 : n < 100 ? 44 : 56;
    return L.divIcon({
      html: `<div class="cluster ${urgent ? '' : 'calm'}" style="--c:${CATEGORIES[top].color};width:${size}px;height:${size}px"><span>${n}</span></div>`,
      className: '',
      iconSize: [size, size],
    });
  },
});
map.addLayer(clusters);

let cityLayer = L.layerGroup().addTo(map);

// Legend (bottom-right, like the screenshot)
const legend = L.control({ position: 'bottomright' });
legend.onAdd = () => {
  const div = L.DomUtil.create('div', 'legend');
  div.innerHTML = Object.values(CATEGORIES).map((c) => `<div><i style="background:${c.color}"></i>${c.label}</div>`).join('');
  return div;
};
legend.addTo(map);

function makeMarker(o) {
  const size = o.severity >= 3 ? 22 : o.severity === 2 ? 17 : 13;
  const icon = L.divIcon({
    html: `<div class="pin sev-${o.severity}" style="--c:${colorOf(o)};width:${size}px;height:${size}px"><span class="ring"></span><span class="core"></span></div>`,
    className: '',
    iconSize: [size, size],
  });
  const m = L.marker([o.lat, o.lon], { icon, outage: o });
  m.bindPopup(popupHTML(o), { maxWidth: 300 });
  return m;
}

function popupHTML(o) {
  const c = CATEGORIES[catOf(o)];
  return `
    <span class="popup-tag" style="--c:${c.color}">${c.icon} ${c.label}</span>
    <h4>${esc(o.title)}</h4>
    <div>${esc(o.detail)}</div>
    <div class="muted" style="margin-top:6px;font-size:12px">
      ${o.region ? esc(o.region) + '<br>' : ''}
      ${o.started ? 'Started ' + timeAgo(o.started) + '<br>' : ''}
      Source: ${o.sourceUrl && o.sourceUrl !== '#' ? `<a href="${esc(o.sourceUrl)}" target="_blank" rel="noopener">${esc(o.source)}</a>` : esc(o.source)}
    </div>`;
}

// ---------- data loading ----------
async function load(force = false) {
  const btn = $('#refresh-btn');
  btn.classList.add('spinning');
  try {
    const params = new URLSearchParams();
    if (force) params.set('force', '1');
    if (DEMO) params.set('demo', '1');
    const res = await fetch('/api/outages?' + params);
    state.data = await res.json();
    const t = new Date(state.data.updated).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    $('#updated').textContent = `Updated ${t} · refreshes every ${AUTO_REFRESH_MIN} min${DEMO ? ' · DEMO DATA ON' : ''}`;
    render();
  } catch (e) {
    $('#updated').textContent = 'Could not reach the local server. Is "npm start" running?';
  } finally {
    btn.classList.remove('spinning');
  }
}

function visibleOutages() {
  const all = state.data?.outages || [];
  return state.filter ? all.filter((o) => catOf(o) === state.filter) : all;
}

// ---------- rendering ----------
function render() {
  renderCards();
  renderMarkers();
  renderList();
  renderServices();
  renderSources();
  if (state.city) renderCityPanel();
}

function renderCards() {
  const all = state.data?.outages || [];
  const counts = {};
  all.forEach((o) => (counts[catOf(o)] = (counts[catOf(o)] || 0) + 1));

  const card = (key, label, color, icon, n) => `
    <button class="card ${state.filter === key ? 'active' : ''} ${n ? 'has-outage' : ''}" data-cat="${key ?? ''}" style="--c:${color}">
      <div class="label"><span class="swatch"></span>${icon} ${label}</div>
      <div class="count">${n}</div>
      <div class="state ${n ? 'down' : 'clear'}">${n ? 'Active outages' : 'No outages reported'}</div>
    </button>`;

  $('#cards').innerHTML =
    card(null, 'All types', '#e7eaf0', '🗺️', all.length) +
    Object.entries(CATEGORIES).map(([k, c]) => card(k, c.label, c.color, c.icon, counts[k] || 0)).join('');

  document.querySelectorAll('.card').forEach((el) =>
    el.addEventListener('click', () => {
      const key = el.dataset.cat || null;
      state.filter = state.filter === key ? null : key;
      render();
    })
  );
}

function renderMarkers() {
  clusters.clearLayers();
  clusters.addLayers(visibleOutages().filter((o) => isFinite(o.lat) && isFinite(o.lon)).map(makeMarker));
}

function itemHTML(o) {
  return `
    <div class="item" data-id="${esc(o.id)}" style="--c:${colorOf(o)}">
      <div class="bar"></div>
      <div>
        <h4>${CATEGORIES[catOf(o)].icon} ${esc(o.title)}</h4>
        <p>${esc(o.detail)}</p>
        <div class="meta">${esc(o.region || '')}${o.started ? ' · ' + timeAgo(o.started) : ''} · ${esc(o.source)}</div>
      </div>
    </div>`;
}

function bindItems(container, list) {
  container.querySelectorAll('.item').forEach((el) =>
    el.addEventListener('click', () => {
      const o = list.find((x) => x.id === el.dataset.id);
      if (!o) return;
      map.flyTo([o.lat, o.lon], Math.max(map.getZoom(), 9));
      // open the marker's popup once the cluster has expanded
      setTimeout(() => {
        clusters.eachLayer((m) => {
          if (m.options.outage?.id === o.id) clusters.zoomToShowLayer(m, () => m.openPopup());
        });
      }, 900);
    })
  );
}

function renderList() {
  const box = $('#tab-list');
  const list = [...visibleOutages()].sort((a, b) => b.severity - a.severity || new Date(b.started || 0) - new Date(a.started || 0));
  if (!list.length) {
    const what = state.filter ? CATEGORIES[state.filter].label.toLowerCase() + ' ' : '';
    box.innerHTML = `<div class="empty"><strong>✓ All clear</strong>No ${what}outages reported right now.</div>`;
    return;
  }
  const MAX = 250;
  box.innerHTML =
    list.slice(0, MAX).map(itemHTML).join('') +
    (list.length > MAX ? `<div class="empty">Showing the ${MAX} most serious of ${list.length}. Zoom the map to see all.</div>` : '');
  bindItems(box, list);
}

function renderServices() {
  const services = state.data?.services || [];
  const group = (cat) => services.filter((s) => s.category === cat).sort((a, b) => (a.state === 'issue' ? -1 : 1) - (b.state === 'issue' ? -1 : 1));
  const row = (s) => `<div class="svc"><span class="dot ${s.state}"></span>${esc(s.name)}<span class="note">${esc(s.note)}</span></div>`;
  $('#tab-services').innerHTML = `
    ${state.data?.localProblem ? '<div class="note-box" style="color:var(--power)">⚠ Most sites could not be reached. Your own internet connection may be down.</div>' : ''}
    <div class="svc-group"><h3>🏦 Banking &amp; payments</h3>${group('banking').map(row).join('')}</div>
    <div class="svc-group"><h3>📞 Phone &amp; telecom</h3>${group('telecom').map(row).join('')}</div>
    <div class="note-box">Banks and phone companies don't publish free outage data, so this checks every ${AUTO_REFRESH_MIN} minutes whether their websites respond. A working website doesn't guarantee the app, ATMs or phone network are fine. Add or remove companies in <code>services.js</code>.</div>`;
}

function renderSources() {
  const sources = state.data?.sources || [];
  $('#tab-sources').innerHTML = `
    ${sources.map((s) => `
      <div class="svc"><span class="dot ${s.ok ? 'ok' : 'issue'}"></span>${esc(s.name)}
        <span class="note">${s.ok ? `${s.count} item${s.count === 1 ? '' : 's'}` : esc(s.error || 'Failed')}</span></div>`).join('')}
    <div class="note-box">
      <b>Coverage:</b> live power outages come from Hydro-Québec and BC Hydro, which publish free open data.
      Most other utilities (Hydro One, Toronto Hydro, US utilities) don't offer a free feed, so power outages
      elsewhere show up through severe-weather alerts, internet disruptions and user reports.
    </div>`;
}

// ---------- city lookup ----------
let searchTimer;
$('#search-input').addEventListener('input', () => {
  clearTimeout(searchTimer);
  const q = $('#search-input').value.trim();
  if (q.length < 3) return ($('#search-results').hidden = true);
  searchTimer = setTimeout(() => runSearch(q), 600); // stay under the 1 request/second limit
});

$('#search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#search-input').value.trim();
  if (q) runSearch(q, true);
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('#search-form')) $('#search-results').hidden = true;
});

async function geocode(q) {
  const res = await fetch('/api/geocode?q=' + encodeURIComponent(q));
  if (!res.ok) throw new Error('Lookup failed');
  return res.json();
}

async function runSearch(q, pickFirst = false) {
  const ul = $('#search-results');
  try {
    const places = await geocode(q);
    if (!places.length) {
      ul.innerHTML = '<li class="muted">No matching place in Canada, the US or Mexico</li>';
      ul.hidden = false;
      return;
    }
    if (pickFirst) {
      ul.hidden = true;
      return selectCity(places[0]);
    }
    ul.innerHTML = places.map((p, i) => `<li data-i="${i}">${esc(p.name)}</li>`).join('');
    ul.hidden = false;
    ul.querySelectorAll('li').forEach((li) =>
      li.addEventListener('click', () => {
        ul.hidden = true;
        selectCity(places[Number(li.dataset.i)]);
      })
    );
  } catch {
    ul.innerHTML = '<li class="muted">City lookup is unavailable right now</li>';
    ul.hidden = false;
  }
}

function selectCity(place) {
  state.city = place;
  $('#search-input').value = place.name.split(',')[0];
  cityLayer.clearLayers();
  L.circle([place.lat, place.lon], {
    radius: CITY_RADIUS_KM * 1000, color: '#a46bf5', weight: 2, dashArray: '6 6', fillOpacity: 0.06, className: 'city-ring',
  }).addTo(cityLayer);
  L.circleMarker([place.lat, place.lon], { radius: 5, color: '#fff', fillColor: '#a46bf5', fillOpacity: 1 }).addTo(cityLayer);
  map.flyTo([place.lat, place.lon], 9);
  renderCityPanel();
}

function renderCityPanel() {
  const c = state.city;
  const all = state.data?.outages || [];
  const nearby = all.filter((o) => !/Nationwide/.test(o.region) && distanceKm(c, o) <= CITY_RADIUS_KM);
  // region-wide alerts (internet / weather) for the same state or province
  const regional = all.filter((o) => !nearby.includes(o) && c.state && o.region &&
    o.region.toLowerCase() === c.state.toLowerCase());
  const national = all.filter((o) => /Nationwide/.test(o.region));
  const local = [...nearby, ...regional];

  const chips = Object.entries(CATEGORIES).filter(([k]) => k !== 'community').map(([k, cat]) => {
    // user reports count toward their own type too
    const n = local.filter((o) => o.category === k).length + (k === 'banking' || k === 'telecom' ? national.filter((o) => o.category === k).length : 0);
    return `<span class="chip ${n ? 'down' : 'ok'}" style="--c:${cat.color}">${cat.icon} ${cat.label}: ${n ? n + ' issue' + (n > 1 ? 's' : '') : 'OK'}</span>`;
  }).join('');

  const panel = $('#city-panel');
  panel.hidden = false;
  panel.innerHTML = `
    <button class="close" title="Close">×</button>
    <h3>📍 ${esc(c.name.split(',').slice(0, 2).join(','))}</h3>
    <div class="muted" style="font-size:12px">Within ${CITY_RADIUS_KM} km, plus ${esc(c.state || 'region')}-wide alerts</div>
    <div class="city-status ${local.length ? 'down' : 'clear'}">
      ${local.length ? `⚠ ${local.length} active outage${local.length > 1 ? 's' : ''} / alert${local.length > 1 ? 's' : ''} near here` : '✓ No local outages reported near here'}
    </div>
    <div class="chips">${chips}</div>
    ${local.slice(0, 30).map(itemHTML).join('')}
    ${national.length ? `<div class="muted" style="margin:8px 0 4px;font-size:12px">Company-wide issues that may affect you:</div>${national.map(itemHTML).join('')}` : ''}`;
  panel.querySelector('.close').onclick = () => {
    state.city = null;
    panel.hidden = true;
    cityLayer.clearLayers();
  };
  bindItems(panel, all);
}

// ---------- tabs ----------
document.querySelectorAll('.tab').forEach((t) =>
  t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
    ['list', 'services', 'sources'].forEach((name) => ($('#tab-' + name).hidden = name !== t.dataset.tab));
  })
);

// ---------- report an outage ----------
const dialog = $('#report-dialog');
$('#report-btn').onclick = () => {
  const form = $('#report-form');
  form.reset();
  if (state.city) form.place.value = state.city.name.split(',').slice(0, 2).join(',');
  $('#report-error').hidden = true;
  dialog.showModal();
};
$('#report-cancel').onclick = () => dialog.close();

$('#report-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const err = $('#report-error');
  err.hidden = true;
  $('#report-submit').disabled = true;
  try {
    const [place] = await geocode(f.place.value);
    if (!place) throw new Error("Couldn't find that place. Try 'City, Province'.");
    const res = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: f.category.value, title: f.title.value, detail: f.detail.value,
        place: place.name.split(',').slice(0, 2).join(','), lat: place.lat, lon: place.lon,
      }),
    });
    if (!res.ok) throw new Error('Could not save the report');
    dialog.close();
    await load();
    map.flyTo([place.lat, place.lon], 9);
  } catch (ex) {
    err.textContent = ex.message;
    err.hidden = false;
  } finally {
    $('#report-submit').disabled = false;
  }
});

// ---------- start ----------
$('#refresh-btn').onclick = () => load(true);
load();
setInterval(load, AUTO_REFRESH_MIN * 60 * 1000);