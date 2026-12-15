// ============================================================
//  Kubra Storm Center reader
//  Many power companies (US and Canada) use Kubra for their
//  outage maps. This reads the same public data their map loads.
//  Based on the open-source "kubra" scraper by fgregg (Python).
// ============================================================

const BASE = 'https://kubra.io';
const MIN_ZOOM = 7;
const MAX_ZOOM = 14;
const MAX_REQUESTS = 400; // safety limit per company per refresh
const UA = 'NorthAmericaOutageMap/1.0 (personal project)';

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) return null; // missing tile = no outages there
  return res.json();
}

// Google "encoded polyline" -> [[lat, lon], ...]
function decodePolyline(str) {
  const points = [];
  let i = 0, lat = 0, lon = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let shift = 0, result = 0, b;
      do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += delta; else lon += delta;
    }
    points.push([lat / 1e5, lon / 1e5]);
  }
  return points;
}

// Map tile helpers (Web Mercator, same as mercantile in Python)
function tileFor(lat, lon, z) {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return { x: Math.min(Math.max(x, 0), n - 1), y: Math.min(Math.max(y, 0), n - 1), z };
}
function quadkey({ x, y, z }) {
  let q = '';
  for (let i = z; i > 0; i--) {
    const mask = 1 << (i - 1);
    q += ((x & mask ? 1 : 0) + (y & mask ? 2 : 0)).toString();
  }
  return q;
}

// Accepts the full "currentState" URL copied from DevTools
function parseIds(url) {
  const m = String(url).match(/stormcenters\/([0-9a-f-]{36})\/views\/([0-9a-f-]{36})/i);
  if (!m) throw new Error('Kubra URL must contain /stormcenters/<id>/views/<id>/');
  return { instanceId: m[1], viewId: m[2] };
}

async function readKubra(utility) {
  const { instanceId, viewId } = parseIds(utility.url);
  const api = `${BASE}/stormcenter/api/v1/stormcenters/${instanceId}/views/${viewId}`;

  // 1) current state -> where today's data files live
  const state = await get(`${api}/currentState?preview=false`);
  if (!state) throw new Error('Kubra did not answer (check the URL in services.js)');
  const clusterPath = state.data.cluster_interval_generation_data;
  const [regionsKey] = Object.keys(state.datastatic);
  const regionsPath = state.datastatic[regionsKey];

  // 2) configuration -> name of the outage layer
  const config = await get(`${api}/configuration/${state.stormcenterDeploymentId}?preview=false`);
  const layer = config.config.layers.data.interval_generation_data.find((l) => l.type.startsWith('CLUSTER_LAYER'));
  if (!layer) throw new Error('No outage layer found in this Kubra map');

  // 3) service area -> which map tiles to start from
  const areas = await get(`${BASE}/${regionsPath}/${regionsKey}/serviceareas.json`);
  const pts = areas.file_data[0].geom.a.flatMap(decodePolyline);
  const lats = pts.map((p) => p[0]), lons = pts.map((p) => p[1]);
  const nw = tileFor(Math.max(...lats), Math.min(...lons), MIN_ZOOM);
  const se = tileFor(Math.min(...lats), Math.max(...lons), MIN_ZOOM);
  let queue = [];
  for (let x = nw.x; x <= se.x; x++) for (let y = nw.y; y <= se.y; y++) queue.push(quadkey({ x, y, z: MIN_ZOOM }));

  // 4) read tiles; zoom into clusters until single outages appear
  const tileUrl = (q) => `${BASE}/${clusterPath.replace('{qkh}', q.slice(-3).split('').reverse().join(''))}/public/${layer.id}/${q}.json`;
  const found = new Map();
  let requests = 0;
  while (queue.length && requests < MAX_REQUESTS) {
    const batch = queue.splice(0, 6); // 6 at a time, to be polite
    requests += batch.length;
    const results = await Promise.all(batch.map((q) => get(tileUrl(q)).then((d) => ({ q, d })).catch(() => ({ q, d: null }))));
    for (const { q, d } of results) {
      const items = d?.file_data || [];
      const hasClusters = items.some((o) => o.desc?.cluster);
      if (hasClusters && q.length < MAX_ZOOM) {
        queue.push(q + '0', q + '1', q + '2', q + '3');
        continue;
      }
      for (const o of items) {
        const [lat, lon] = decodePolyline(o.geom.p[0])[0];
        const id = o.desc.inc_id || `${o.geom.p[0]}-${o.desc.start_time}`;
        found.set(id, { o, lat, lon, id });
      }
    }
  }
  if (requests >= MAX_REQUESTS) console.warn(`  ! ${utility.name}: stopped at ${MAX_REQUESTS} requests (very large event)`);

  return [...found.values()].map(({ o, lat, lon, id }) => {
    const d = o.desc;
    const n = Number(d.cust_a?.val ?? d.n_out) || 0;
    return {
      id: `kubra-${utility.name}-${id}`,
      category: 'power',
      title: `Power outage – ${n.toLocaleString()} customer${n === 1 ? '' : 's'}`,
      detail: [
        `${utility.name}`,
        d.cause?.['EN-US'] && `Cause: ${d.cause['EN-US']}`,
        d.crew_status && `Crew: ${d.crew_status}`,
        d.etr && !isNaN(Date.parse(d.etr)) && `Estimated restoration: ${new Date(d.etr).toLocaleString()}`,
      ].filter(Boolean).join(' · '),
      lat, lon,
      region: utility.region || '',
      source: utility.name,
      sourceUrl: utility.website || '',
      severity: n >= 1000 ? 3 : n >= 100 ? 2 : 1,
      started: d.start_time ? new Date(d.start_time).toISOString() : null,
      customers: n,
    };
  });
}

module.exports = { readKubra, decodePolyline, quadkey, tileFor };
