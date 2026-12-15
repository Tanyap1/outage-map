// ============================================================
//  Free data sources (no API keys). Each function returns an
//  array of outages in one common shape:
//
//  { id, category, title, detail, lat, lon, region, source,
//    sourceUrl, severity (1-3), started (ISO or null), customers }
// ============================================================

const { REGIONS, findRegionByName, findRegionByCode } = require('./regions');
const { STATUS_PAGES, WEBSITE_CHECKS, KUBRA_UTILITIES } = require('./services');
const { readKubra } = require('./kubra');

const USER_AGENT = 'NorthAmericaOutageMap/1.0 (personal project)';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

async function getJSON(url, { timeout = 15000, headers = {} } = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json, application/geo+json', ...headers },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.json();
}

const toISO = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(v);
  return isNaN(d) ? null : d.toISOString();
};

const severityFromCustomers = (n) => (n >= 1000 ? 3 : n >= 100 ? 2 : 1);

// Average point of a GeoJSON geometry (good enough to place a pin).
function geometryCenter(geom) {
  if (!geom) return null;
  const pts = [];
  const walk = (c) => {
    if (typeof c[0] === 'number') pts.push(c);
    else c.forEach(walk);
  };
  if (geom.type === 'GeometryCollection') geom.geometries.forEach((g) => walk(g.coordinates));
  else walk(geom.coordinates);
  if (!pts.length) return null;
  const lon = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return { lat, lon };
}

// ------------------------------------------------------------
// POWER: Hydro-Québec open data (updated every ~15 min)
// ------------------------------------------------------------
async function hydroQuebec() {
  const base = 'https://pannes.hydroquebec.com/pannes/donnees/v3_0/';
  const version = await getJSON(base + 'bisversion.json');
  const data = await getJSON(`${base}bismarkers${version}.json`);
  return (data.pannes || []).map((p, i) => {
    const [customers, start, eta, , coords] = p;
    const [lon, lat] = JSON.parse(coords);
    return {
      id: `hq-${version}-${i}`,
      category: 'power',
      title: `Power outage – ${customers} customer${customers == 1 ? '' : 's'}`,
      detail: eta ? `Estimated restoration: ${eta}` : 'Restoration time not yet known',
      lat, lon,
      region: 'Quebec',
      source: 'Hydro-Québec',
      sourceUrl: 'https://pannes.hydroquebec.com/pannes/',
      severity: severityFromCustomers(Number(customers)),
      started: toISO(start),
      customers: Number(customers),
    };
  });
}

// ------------------------------------------------------------
// POWER: BC Hydro outage map data
// ------------------------------------------------------------
async function bcHydro() {
  const data = await getJSON('https://www.bchydro.com/power-outages/app/outages-map-data.json');
  return (Array.isArray(data) ? data : []).map((o) => {
    let { latitude: lat, longitude: lon } = o;
    if ((lat == null || lon == null) && Array.isArray(o.polygon) && o.polygon.length >= 2) {
      lon = o.polygon[0]; // polygon is flat [lng, lat, lng, lat, ...]
      lat = o.polygon[1];
    }
    const n = Number(o.numCustomersOut) || 0;
    return {
      id: `bch-${o.id}`,
      category: 'power',
      title: `Power outage – ${o.municipality || o.regionName || 'BC'}`,
      detail: [
        `${n} customer${n === 1 ? '' : 's'} affected`,
        o.area && `Area: ${o.area}`,
        o.cause && `Cause: ${o.cause}`,
        o.crewStatusDescription && `Crew: ${o.crewStatusDescription}`,
      ].filter(Boolean).join(' · '),
      lat, lon,
      region: 'British Columbia',
      source: 'BC Hydro',
      sourceUrl: 'https://www.bchydro.com/power-outages/app/outage-map.html',
      severity: severityFromCustomers(n),
      started: toISO(o.dateOff),
      customers: n,
    };
  }).filter((o) => o.lat != null && o.lon != null);
}

// ------------------------------------------------------------
// INTERNET: Georgia Tech IODA – regional internet disruptions
// for every US state and Canadian province (last 6 hours)
// ------------------------------------------------------------
async function iodaInternet() {
  const until = Math.floor(Date.now() / 1000);
  const from = until - 6 * 3600;
  const out = [];
  for (const country of ['US', 'CA']) {
    const url =
      `https://api.ioda.inetintel.cc.gatech.edu/v2/outages/summary?from=${from}&until=${until}` +
      `&entityType=region&relatedTo=country/${country}&limit=100`;
    const json = await getJSON(url, { timeout: 25000 });
    for (const row of json.data || []) {
      const name = row.entity?.name;
      const region = findRegionByName(name);
      if (!region || region.country !== country) continue; // skips "Unknown Region" etc.
      const score = Number(row.scores?.overall) || 0;
      out.push({
        id: `ioda-${country}-${row.entity.code}`,
        category: 'internet',
        title: `Internet disruption – ${region.name}`,
        detail: `${row.event_cnt || 1} disruption event(s) detected in the last 6 hours (IODA score ${Math.round(score).toLocaleString()})`,
        lat: region.lat, lon: region.lon,
        region: region.name,
        source: 'IODA (Georgia Tech)',
        sourceUrl: `https://ioda.inetintel.cc.gatech.edu/region/${row.entity.code}`,
        severity: score > 100000 ? 3 : score > 1000 ? 2 : 1,
        started: null,
      });
    }
  }
  return out;
}

// ------------------------------------------------------------
// WEATHER: US National Weather Service – severe & extreme alerts
// (storms are the #1 cause of power and phone outages)
// ------------------------------------------------------------
async function nwsAlerts() {
  const data = await getJSON(
    'https://api.weather.gov/alerts/active?status=actual&message_type=alert,update',
    { headers: { Accept: 'application/geo+json' }, timeout: 25000 }
  );
  // Keep every WARNING (winter storm, ice storm, wind, flood...) plus anything rated Severe/Extreme.
  // Skips minor advisories and statements so the map doesn't fill with thousands of pins.
  const important = (data.features || []).filter((f) => {
    const p = f.properties || {};
    return /warning/i.test(p.event || '') || p.severity === 'Severe' || p.severity === 'Extreme';
  });
  // The Weather Service sends one copy per county – keep one per warning per state
  const seen = new Set();
  return important.filter((f) => {
    const p = f.properties || {};
    const key = `${p.event}|${p.senderName}|${p.geocode?.UGC?.[0]?.slice(0, 2)}|${p.onset || p.effective}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((f) => {
    const p = f.properties || {};
    let center = geometryCenter(f.geometry);
    let region = null;
    const ugc = p.geocode?.UGC?.[0]; // e.g. "TXZ123" -> TX
    if (ugc) region = findRegionByCode(ugc.slice(0, 2), 'US');
    if (!center && region) center = { lat: region.lat, lon: region.lon };
    if (!center) return null;
    return {
      id: `nws-${p.id || f.id}`,
      category: 'weather',
      title: p.event || 'Weather alert',
      detail: p.headline || p.areaDesc || '',
      lat: center.lat, lon: center.lon,
      region: region?.name || p.areaDesc,
      source: 'US National Weather Service',
      sourceUrl: 'https://alerts.weather.gov',
      severity: p.severity === 'Extreme' ? 3 : p.severity === 'Severe' ? 2 : 1,
      started: toISO(p.onset || p.effective),
    };
  }).filter(Boolean);
}

// ------------------------------------------------------------
// WEATHER: Environment Canada – active warnings
// ------------------------------------------------------------
async function ecccAlerts() {
  const data = await getJSON(
    'https://api.weather.gc.ca/collections/weather-alerts/items?f=json&lang=en&limit=1000'
  );
  const seen = new Set();
  const out = [];
  for (const f of data.features || []) {
    const p = f.properties || {};
    if (p.alert_type && !['warning', 'watch'].includes(String(p.alert_type).toLowerCase())) continue;
    if (p.status_en && /ended|cancel/i.test(p.status_en)) continue;
    const center = geometryCenter(f.geometry);
    if (!center) continue;
    const name = p.alert_name_en || p.alert_short_name_en || 'Weather alert';
    const key = `${name}|${p.feature_name_en}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const region = findRegionByCode(p.province, 'CA');
    out.push({
      id: `eccc-${p.id || key}`,
      category: 'weather',
      title: name.replace(/\b\w/g, (c) => c.toUpperCase()),
      detail: p.feature_name_en || '',
      lat: center.lat, lon: center.lon,
      region: region?.name || p.province || '',
      source: 'Environment Canada',
      sourceUrl: 'https://weather.gc.ca/warnings/index_e.html',
      severity: /red/i.test(p.risk_colour_en) ? 3 : String(p.alert_type).toLowerCase() === 'warning' ? 2 : 1,
      started: toISO(p.validity_datetime || p.publication_datetime),
    });
  }
  return out;
}

// ------------------------------------------------------------
// TELECOM + BANKING: public status pages (Statuspage format)
// ------------------------------------------------------------
async function statusPages() {
  const results = await Promise.allSettled(
    STATUS_PAGES.map(async (s) => {
      const json = await getJSON(`${s.url}/api/v2/summary.json`, { timeout: 10000 });
      const incidents = (json.incidents || []).filter((i) => i.status !== 'resolved' && i.status !== 'postmortem');
      const broken = (json.components || []).filter((c) => /outage|degraded/.test(c.status));
      return { s, incidents, broken, indicator: json.status?.indicator };
    })
  );
  const outages = [];
  const services = [];
  results.forEach((r, idx) => {
    const s = STATUS_PAGES[idx];
    if (r.status === 'rejected') {
      services.push({ name: s.name, category: s.category, state: 'unknown', note: 'Status page did not respond' });
      return;
    }
    const { incidents, broken, indicator } = r.value;
    const down = incidents.length > 0 || broken.length > 0 || (indicator && indicator !== 'none');
    services.push({ name: s.name, category: s.category, state: down ? 'issue' : 'ok', note: down ? 'Reported issue' : 'Operational' });
    if (!down) return;
    const impact = incidents[0]?.impact || indicator;
    outages.push({
      id: `sp-${s.name}`,
      category: s.category,
      title: `${s.name}: ${incidents[0]?.name || 'service issue reported'}`,
      detail: incidents.length
        ? incidents.map((i) => `${i.name} (${i.status})`).join(' · ')
        : `Affected: ${broken.map((c) => c.name).slice(0, 5).join(', ')}`,
      lat: s.lat, lon: s.lon,
      region: 'Nationwide (pin = HQ)',
      source: `${s.name} status page`,
      sourceUrl: s.url,
      severity: impact === 'critical' ? 3 : impact === 'major' ? 2 : 1,
      started: toISO(incidents[0]?.created_at),
    });
  });
  return { outages, services };
}

// ------------------------------------------------------------
// TELECOM + BANKING: website reachability checks
// ------------------------------------------------------------
async function checkSite(s) {
  const t0 = Date.now();
  try {
    const res = await fetch(s.url, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
      signal: AbortSignal.timeout(12000),
    });
    res.body?.cancel?.(); // we only need the status code
    const ms = Date.now() - t0;
    if (res.status >= 500) return { state: 'down', note: `Server error ${res.status}`, ms };
    if (ms > 8000) return { state: 'slow', note: `Very slow (${(ms / 1000).toFixed(1)}s)`, ms };
    return { state: 'ok', note: `Responding (${ms} ms)`, ms };
  } catch (e) {
    return { state: 'down', note: e.name === 'TimeoutError' ? 'No response (timeout)' : 'Could not connect', ms: Date.now() - t0 };
  }
}

async function websiteChecks() {
  const checks = await Promise.all(WEBSITE_CHECKS.map(async (s) => ({ s, r: await checkSite(s) })));
  const failed = checks.filter((c) => c.r.state === 'down').length;

  // If most sites fail at once, the problem is probably YOUR connection.
  const localProblem = failed > checks.length * 0.5;

  const services = checks.map(({ s, r }) => ({
    name: s.name, category: s.category,
    state: localProblem ? 'unknown' : r.state === 'ok' ? 'ok' : 'issue',
    note: localProblem ? 'Skipped – your own connection looks down' : r.note,
  }));
  const outages = localProblem ? [] : checks
    .filter(({ r }) => r.state !== 'ok')
    .map(({ s, r }) => ({
      id: `web-${s.name}`,
      category: s.category,
      title: `${s.name}: website ${r.state === 'slow' ? 'very slow' : 'not responding'}`,
      detail: `${r.note}. Possible outage of online services – confirm with the company.`,
      lat: s.lat, lon: s.lon,
      region: 'Nationwide (pin = HQ)',
      source: 'Website check',
      sourceUrl: s.url,
      severity: r.state === 'down' ? 2 : 1,
      started: new Date().toISOString(),
    }));
  return { outages, services, localProblem };
}

// ------------------------------------------------------------
// POWER (USA): ODIN – US Dept. of Energy / Oak Ridge National Lab.
// Free public feed of active outages by county from 100+ utilities.
// ------------------------------------------------------------
const STATE_FIPS = { '01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', '10': 'DE', '11': 'DC',
  '12': 'FL', '13': 'GA', '15': 'HI', '16': 'ID', '17': 'IL', '18': 'IN', '19': 'IA', '20': 'KS', '21': 'KY', '22': 'LA', '23': 'ME',
  '24': 'MD', '25': 'MA', '26': 'MI', '27': 'MN', '28': 'MS', '29': 'MO', '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH', '34': 'NJ',
  '35': 'NM', '36': 'NY', '37': 'NC', '38': 'ND', '39': 'OH', '40': 'OK', '41': 'OR', '42': 'PA', '44': 'RI', '45': 'SC', '46': 'SD',
  '47': 'TN', '48': 'TX', '49': 'UT', '50': 'VT', '51': 'VA', '53': 'WA', '54': 'WV', '55': 'WI', '56': 'WY', '72': 'PR' };

// Plan B: the plain county list (GET /odi). Pins go at the state centre.
function odinFromCountyList(data) {
  const list = data.outage || data.outages || (Array.isArray(data) ? data : []);
  if (list.length) console.log('  [ODIN check] /odi sample:', JSON.stringify(list[0]).slice(0, 500));
  return list.map((o, i) => {
    const fips = (JSON.stringify(o.outageArea || o.names || '').match(/\b(\d{5})\b/) || [])[1];
    const region = fips ? findRegionByCode(STATE_FIPS[fips.slice(0, 2)], 'US') : null;
    if (!region) return null;
    const n = Number(o.metersAffected ?? o.originalMetersAffected) || 0;
    return {
      id: `odin-${o.mrid || i}`,
      category: 'power',
      title: `Power outage – ${region.name}`,
      detail: `${n.toLocaleString()} customer${n === 1 ? '' : 's'} without power${o.cause ? ' · Cause: ' + o.cause : ''}`,
      lat: region.lat, lon: region.lon,
      region: region.name,
      source: 'ODIN (US Dept. of Energy)',
      sourceUrl: 'https://odin.ornl.gov',
      severity: severityFromCustomers(n),
      started: toISO(o.reportedStartTime),
      customers: n,
    };
  }).filter((o) => o && o.customers > 0);
}

async function odinPower() {
  // ODIN's address has changed before, so try a few versions in order
  const attempts = [
    'https://odin.ornl.gov/odi/map?scale=COUNTY',
    'https://odin.ornl.gov/odi/map',
    'https://odin.ornl.gov/odi?format=JSON&view=county&pageSize=1000',
  ];
  let data = null, used = null;
  const errors = [];
  for (const url of attempts) {
    try {
      data = await getJSON(url, { timeout: 30000 });
      used = url;
      break;
    } catch (e) {
      errors.push(`${url.replace('https://odin.ornl.gov', '')} → ${e.message.replace(' from odin.ornl.gov', '')}`);
    }
  }
  if (!data) throw new Error(errors.join(' | '));
  console.log(`  [ODIN check] working address: ${used}`);
  if (used.includes('/odi?')) return odinFromCountyList(data);

  const list = Array.isArray(data) ? data : data.features || data.data || data.outages || data.items || [];
  if (!list.length || list[0].metersOut === undefined) {
    // Prints what ODIN actually sent, so we can adjust the code
    console.log('  [ODIN check] sent:', JSON.stringify(data).slice(0, 500));
  }
  return list.map((a, i) => {
    let geom = a.feature;
    if (typeof geom === 'string') { try { geom = JSON.parse(geom); } catch { geom = null; } }
    if (geom && geom.geometry) geom = geom.geometry;
    let center = geom && geom.coordinates ? geometryCenter(geom) : null;
    const region = findRegionByName(a.stateName) || findRegionByCode(a.stateName, 'US');
    if (!center && region) center = { lat: region.lat, lon: region.lon };
    if (!center) return null;
    const n = Number(a.metersOut) || 0;
    const county = a.countyName ? `${a.countyName}${/county|parish/i.test(a.countyName) ? '' : ' County'}` : '';
    return {
      id: `odin-${a.id ?? i}`,
      category: 'power',
      title: `Power outage – ${county || region?.name || 'USA'}`,
      detail: `${n.toLocaleString()} customer${n === 1 ? '' : 's'} without power`,
      lat: center.lat, lon: center.lon,
      region: region?.name || a.stateName || '',
      source: 'ODIN (US Dept. of Energy)',
      sourceUrl: 'https://odin.ornl.gov',
      severity: severityFromCustomers(n),
      started: toISO(a.outages?.[0]?.reportedStartTime),
      customers: n,
    };
  }).filter((o) => o && o.customers > 0);
}

// ------------------------------------------------------------
// INTERNET: Cloudflare Radar outage reports (free token needed)
// Put your token in the .env file:  CLOUDFLARE_API_TOKEN=...
// ------------------------------------------------------------
const COUNTRY_CENTERS = {
  US: { lat: 39.8, lon: -98.6, name: 'United States' },
  CA: { lat: 52.0, lon: -100.0, name: 'Canada' },
};
const prettyCause = (s) => String(s || '').toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

async function cloudflareRadar() {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!token || token.includes('paste')) throw new Error('No token yet – add CLOUDFLARE_API_TOKEN to the .env file');

  const out = [];
  const dayAgo = Date.now() - 24 * 3600 * 1000;
  for (const country of Object.keys(COUNTRY_CENTERS)) {
    const json = await getJSON(
      `https://api.cloudflare.com/client/v4/radar/annotations/outages?dateRange=7d&location=${country}&limit=50&format=json`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    for (const a of json.result?.annotations || []) {
      const ongoing = !a.endDate;
      if (!ongoing && new Date(a.endDate).getTime() < dayAgo) continue; // only current or last 24h

      // Try to find a state/province named in the report; otherwise pin the country centre
      const text = `${a.scope || ''} ${a.description || ''}`;
      const region = REGIONS.find((r) => r.country === country && new RegExp(`\\b${r.name}\\b`, 'i').test(text));
      const spot = region || COUNTRY_CENTERS[country];
      const isps = (a.asnsDetails || []).map((x) => x.name).filter(Boolean);
      const type = a.outage?.outageType;

      out.push({
        id: `cf-${a.id}`,
        category: 'internet',
        title: `${ongoing ? 'Internet outage' : 'Internet outage (resolved)'}${isps.length ? ' – ' + isps.slice(0, 2).join(', ') : ''}`,
        detail: [
          a.description,
          a.outage?.outageCause && `Cause: ${prettyCause(a.outage.outageCause)}`,
          type && `Scope: ${prettyCause(type)}`,
          a.scope && `Area: ${a.scope}`,
          !ongoing && `Ended ${new Date(a.endDate).toLocaleString()}`,
        ].filter(Boolean).join(' · '),
        lat: spot.lat, lon: spot.lon,
        region: region?.name || COUNTRY_CENTERS[country].name,
        source: 'Cloudflare Radar',
        sourceUrl: a.linkedUrl || 'https://radar.cloudflare.com/outage-center',
        severity: !ongoing ? 1 : type === 'NATIONWIDE' ? 3 : 2,
        started: toISO(a.startDate),
      });
    }
  }
  return out;
}

// Registry: id -> { name, category, run }
const FEEDS = [
  { id: 'hydroquebec', name: 'Hydro-Québec', category: 'power', run: hydroQuebec },
  { id: 'bchydro', name: 'BC Hydro', category: 'power', run: bcHydro },
  // { id: 'odin', name: 'ODIN – US power outages', category: 'power', run: odinPower },
  { id: 'ioda', name: 'IODA internet monitor', category: 'internet', run: iodaInternet },
  { id: 'cloudflare', name: 'Cloudflare Radar', category: 'internet', run: cloudflareRadar },
  { id: 'nws', name: 'US Weather Service', category: 'weather', run: nwsAlerts },
  { id: 'eccc', name: 'Environment Canada', category: 'weather', run: ecccAlerts },
  // one line per power company listed in KUBRA_UTILITIES (services.js)
  ...(KUBRA_UTILITIES || []).map((u, i) => ({
    id: `kubra-${i}`, name: `${u.name} (Kubra)`, category: 'power', run: () => readKubra(u),
  })),
];

module.exports = { FEEDS, statusPages, websiteChecks };