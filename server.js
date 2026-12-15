// North America Outage Map – local server
// Run:  npm start   (or press F5 in VS Code)
// Open: http://localhost:3000
// No packages to install, no API keys. Needs Node.js 18+.

const http = require('http');
const fs = require('fs');
const path = require('path');

// Load secret keys from the .env file (e.g. CLOUDFLARE_API_TOKEN=...)
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* no .env file yet – that's fine */ }

const { FEEDS, statusPages, websiteChecks } = require('./sources');

const PORT = process.env.PORT || 3000;
const REFRESH_MINUTES = 5;
const PUBLIC_DIR = path.join(__dirname, 'public');
const REPORTS_FILE = path.join(__dirname, 'data', 'reports.json');
const REPORT_HOURS = 6; // community reports disappear after this

// data cache
let cache = { updated: null, outages: [], sources: [], services: [], localProblem: false };
let refreshing = null;
const lastGood = {}; // last successful result per source

async function refreshAll() {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const started = Date.now();
    const sources = [];
    let outages = [];

    const feedResults = await Promise.allSettled(FEEDS.map((f) => f.run()));
    const summary = [];
    feedResults.forEach((r, i) => {
      const f = FEEDS[i];
      if (r.status === 'fulfilled') {
        lastGood[f.id] = { items: r.value, at: Date.now() };
        outages = outages.concat(r.value);
        sources.push({ id: f.id, name: f.name, category: f.category, ok: true, count: r.value.length });
        summary.push(`${f.name}: ${r.value.length}`);
      } else {
        const msg = String(r.reason?.message || r.reason);
        const prev = lastGood[f.id];
        // A source that hiccups keeps showing its last good data (up to 1 hour old)
        if (prev && Date.now() - prev.at < 3600 * 1000) {
          outages = outages.concat(prev.items);
          const mins = Math.round((Date.now() - prev.at) / 60000);
          sources.push({ id: f.id, name: f.name, category: f.category, ok: true, count: prev.items.length,
            error: `Showing data from ${mins} min ago (${msg})` });
          console.warn(`  ~ ${f.name}: ${msg} – kept last data from ${mins} min ago`);
        } else {
          sources.push({ id: f.id, name: f.name, category: f.category, ok: false, count: 0, error: msg });
          console.warn(`  ✗ ${f.name}: ${msg}`);
        }
        summary.push(`${f.name}: failed`);
      }
    });
    console.log('  ' + summary.join(' · '));

    const [sp, web] = await Promise.all([statusPages(), websiteChecks()]);
    outages = outages.concat(sp.outages, web.outages);
    sources.push({ id: 'statuspages', name: 'Company status pages', category: 'telecom', ok: true, count: sp.outages.length });
    sources.push({ id: 'websites', name: 'Bank & telecom website checks', category: 'banking', ok: !web.localProblem, count: web.outages.length,
      error: web.localProblem ? 'Most sites unreachable – check your own internet' : undefined });

    cache = {
      updated: new Date().toISOString(),
      outages,
      sources,
      services: [...sp.services, ...web.services],
      localProblem: web.localProblem,
    };
    console.log(`  ✓ Refreshed: ${outages.length} outages in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  })().finally(() => { refreshing = null; });
  return refreshing;
}

// community reports
function loadReports() {
  try {
    const all = JSON.parse(fs.readFileSync(REPORTS_FILE, 'utf8'));
    const cutoff = Date.now() - REPORT_HOURS * 3600 * 1000;
    return all.filter((r) => new Date(r.started).getTime() > cutoff);
  } catch {
    return [];
  }
}
function saveReports(list) {
  fs.mkdirSync(path.dirname(REPORTS_FILE), { recursive: true });
  fs.writeFileSync(REPORTS_FILE, JSON.stringify(list, null, 2));
}

// demo data (for testing the look)
function demoOutages() {
  const now = new Date().toISOString();
  const d = (id, category, title, lat, lon, severity, region) => ({
    id: `demo-${id}`, category, title: `[DEMO] ${title}`, detail: 'Sample data so you can test the map. Remove ?demo=1 from the address to see real data.',
    lat, lon, region, source: 'Demo', sourceUrl: '#', severity, started: now,
  });
  return [
    d(1, 'power', 'Power outage – 2,400 customers', 43.70, -79.42, 3, 'Ontario'),
    d(2, 'power', 'Power outage – 80 customers', 45.50, -73.57, 1, 'Quebec'),
    d(3, 'internet', 'Internet disruption – Texas', 31.5, -99.3, 2, 'Texas'),
    d(4, 'telecom', 'Mobile network down', 51.05, -114.07, 3, 'Alberta'),
    d(5, 'telecom', 'Landline outage', 40.71, -74.0, 2, 'New York'),
    d(6, 'banking', 'Online banking unavailable', 43.65, -79.38, 2, 'Ontario'),
    d(7, 'banking', 'Card payments failing', 41.88, -87.63, 1, 'Illinois'),
    d(8, 'weather', 'Ice Storm Warning', 46.81, -71.21, 3, 'Quebec'),
    d(9, 'weather', 'Winter Storm Warning', 44.98, -93.27, 2, 'Minnesota'),
    d(10, 'power', 'Power outage – 650 customers', 49.28, -123.12, 2, 'British Columbia'),
  ];
}

// helpers
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

function sendJSON(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 10000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

const clean = (s, max) => String(s || '').replace(/[<>]/g, '').trim().slice(0, max);

// routes
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  try {
    // All outages
    if (url.pathname === '/api/outages' && req.method === 'GET') {
      if (!cache.updated || url.searchParams.has('force')) await refreshAll();
      const reports = loadReports();
      const demo = url.searchParams.get('demo') === '1' ? demoOutages() : [];
      return sendJSON(res, 200, { ...cache, outages: [...cache.outages, ...reports, ...demo] });
    }

    // City lookup (OpenStreetMap Nominatim – free, max 1 request/second)
    if (url.pathname === '/api/geocode' && req.method === 'GET') {
      const q = clean(url.searchParams.get('q'), 100);
      if (!q) return sendJSON(res, 400, { error: 'Missing ?q=' });
      const r = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=ca,us,mx&addressdetails=1&q=${encodeURIComponent(q)}`,
        { headers: { 'User-Agent': 'NorthAmericaOutageMap/1.0 (personal project)' }, signal: AbortSignal.timeout(10000) }
      );
      const list = await r.json();
      return sendJSON(res, 200, list.map((p) => ({
        name: p.display_name,
        lat: Number(p.lat), lon: Number(p.lon),
        state: p.address?.state || p.address?.province || '',
        country: (p.address?.country_code || '').toUpperCase(),
      })));
    }

    // "Use my location" -> nearest city name (OpenStreetMap, free)
    if (url.pathname === '/api/reverse' && req.method === 'GET') {
      const lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
      if (!isFinite(lat) || !isFinite(lon)) return sendJSON(res, 400, { error: 'Need lat and lon' });
      const r = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&addressdetails=1&lat=${lat}&lon=${lon}`,
        { headers: { 'User-Agent': 'NorthAmericaOutageMap/1.0 (personal project)' }, signal: AbortSignal.timeout(10000) }
      );
      const p = await r.json();
      const a = p.address || {};
      return sendJSON(res, 200, {
        name: [a.city || a.town || a.village || a.municipality || a.county, a.state || a.province].filter(Boolean).join(', ') || p.display_name,
        state: a.state || a.province || '',
        country: (a.country_code || '').toUpperCase(),
      });
    }

    // Community reports
    if (url.pathname === '/api/reports' && req.method === 'POST') {
      const b = await readBody(req);
      const categories = ['power', 'internet', 'telecom', 'banking'];
      const lat = Number(b.lat), lon = Number(b.lon);
      if (!categories.includes(b.category) || !isFinite(lat) || !isFinite(lon)) {
        return sendJSON(res, 400, { error: 'Need category, lat and lon' });
      }
      const report = {
        id: `rep-${Date.now()}`,
        category: b.category,
        title: `Reported: ${clean(b.title, 80) || 'Outage'}`,
        detail: clean(b.detail, 300) || 'Reported by a user of this map',
        lat, lon,
        region: clean(b.place, 120),
        source: 'Community report',
        sourceUrl: '',
        severity: 1,
        started: new Date().toISOString(),
        community: true,
      };
      const list = loadReports();
      list.push(report);
      saveReports(list);
      return sendJSON(res, 201, report);
    }

    // Static files from /public
    let filePath = path.join(PUBLIC_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!filePath.startsWith(PUBLIC_DIR)) return sendJSON(res, 403, { error: 'Forbidden' });
    fs.readFile(filePath, (err, content) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
      res.end(content);
    });
  } catch (e) {
    console.error(e);
    sendJSON(res, 500, { error: e.message });
  }
});

server.listen(PORT, () => {
  console.log(`\n  🗺️  Outage map running at  http://localhost:${PORT}`);
  console.log(`  🧪  Demo mode (sample pins): http://localhost:${PORT}/?demo=1\n`);
  refreshAll();
  setInterval(refreshAll, REFRESH_MINUTES * 60 * 1000);
});