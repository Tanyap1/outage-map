// ============================================================
//  Services to watch. Edit this file to add or remove companies.
// ============================================================
//
// 1) STATUS_PAGES: companies that publish a free public status page
//    (Atlassian Statuspage format: <url>/api/v2/summary.json).
//    Any open incident shows up on the map.
//
// 2) WEBSITE_CHECKS: banks and telecoms that have NO public status API.
//    The server checks whether their website answers. If it times out
//    or returns a server error, it is flagged as a possible outage.
//    (A website being up does not prove the app, ATMs or phone
//    network are fine, so treat this as an early warning only.)
//
// category must be one of: power, internet, telecom, banking, weather
// lat/lon is where the pin is drawn (company headquarters).

const STATUS_PAGES = [
  // ---- Phone / communications ----
  { name: 'Twilio (SMS & voice)', url: 'https://status.twilio.com', category: 'telecom', lat: 37.79, lon: -122.39 },
  { name: 'Zoom', url: 'https://status.zoom.us', category: 'telecom', lat: 37.33, lon: -121.89 },
  { name: 'Discord', url: 'https://discordstatus.com', category: 'telecom', lat: 37.77, lon: -122.41 },

  // ---- Banking / payments ----
  { name: 'Square', url: 'https://www.issquareup.com', category: 'banking', lat: 37.78, lon: -122.40 },
  { name: 'Wise', url: 'https://status.wise.com', category: 'banking', lat: 40.71, lon: -74.0 },
  { name: 'Plaid', url: 'https://status.plaid.com', category: 'banking', lat: 37.79, lon: -122.40 },
  { name: 'Coinbase', url: 'https://status.coinbase.com', category: 'banking', lat: 37.78, lon: -122.39 },
];

const WEBSITE_CHECKS = [
  // ---- Canadian banks ----
  { name: 'RBC Royal Bank', url: 'https://www.rbcroyalbank.com', category: 'banking', lat: 43.649, lon: -79.381 },
  { name: 'TD Bank', url: 'https://www.td.com', category: 'banking', lat: 43.647, lon: -79.380 },
  { name: 'Scotiabank', url: 'https://www.scotiabank.com', category: 'banking', lat: 43.650, lon: -79.379 },
  { name: 'BMO', url: 'https://www.bmo.com', category: 'banking', lat: 43.648, lon: -79.382 },
  { name: 'CIBC', url: 'https://www.cibc.com', category: 'banking', lat: 43.647, lon: -79.383 },
  { name: 'National Bank', url: 'https://www.nbc.ca', category: 'banking', lat: 45.503, lon: -73.565 },
  { name: 'Desjardins', url: 'https://www.desjardins.com', category: 'banking', lat: 46.803, lon: -71.177 },
  { name: 'Tangerine', url: 'https://www.tangerine.ca', category: 'banking', lat: 43.760, lon: -79.411 },
  { name: 'Interac', url: 'https://www.interac.ca', category: 'banking', lat: 43.651, lon: -79.384 },
  { name: 'ATB Financial', url: 'https://www.atb.com', category: 'banking', lat: 53.544, lon: -113.490 },

  // ---- US banks ----
  { name: 'Chase', url: 'https://www.chase.com', category: 'banking', lat: 40.755, lon: -73.975 },
  { name: 'Bank of America', url: 'https://www.bankofamerica.com', category: 'banking', lat: 35.227, lon: -80.843 },
  { name: 'Wells Fargo', url: 'https://www.wellsfargo.com', category: 'banking', lat: 37.793, lon: -122.401 },
  { name: 'Citi', url: 'https://www.citi.com', category: 'banking', lat: 40.721, lon: -74.011 },
  { name: 'Capital One', url: 'https://www.capitalone.com', category: 'banking', lat: 38.925, lon: -77.211 },
  { name: 'U.S. Bank', url: 'https://www.usbank.com', category: 'banking', lat: 44.977, lon: -93.265 },
  { name: 'PNC', url: 'https://www.pnc.com', category: 'banking', lat: 40.441, lon: -79.996 },

  // ---- Canadian telecoms ----
  { name: 'Rogers', url: 'https://www.rogers.com', category: 'telecom', lat: 43.669, lon: -79.387 },
  { name: 'Bell', url: 'https://www.bell.ca', category: 'telecom', lat: 45.468, lon: -73.565 },
  { name: 'Telus', url: 'https://www.telus.com', category: 'telecom', lat: 49.283, lon: -123.117 },
  { name: 'Vidéotron', url: 'https://videotron.com', category: 'telecom', lat: 45.517, lon: -73.556 },
  { name: 'Freedom Mobile', url: 'https://www.freedommobile.ca', category: 'telecom', lat: 43.645, lon: -79.390 },
  { name: 'SaskTel', url: 'https://www.sasktel.com', category: 'telecom', lat: 50.448, lon: -104.617 },

  // ---- US telecoms ----
  { name: 'Verizon', url: 'https://www.verizon.com', category: 'telecom', lat: 40.751, lon: -73.990 },
  { name: 'AT&T', url: 'https://www.att.com', category: 'telecom', lat: 32.780, lon: -96.800 },
  { name: 'T-Mobile', url: 'https://www.t-mobile.com', category: 'telecom', lat: 47.579, lon: -122.165 },
  { name: 'Xfinity (Comcast)', url: 'https://www.xfinity.com', category: 'telecom', lat: 39.955, lon: -75.168 },
  { name: 'Spectrum', url: 'https://www.spectrum.com', category: 'telecom', lat: 41.053, lon: -73.539 },
];

// 3) KUBRA_UTILITIES: power companies whose outage map runs on Kubra.
//    How to add one:
//      a) Open the company's outage map in Chrome.
//      b) Press F12 -> "Network" tab -> type  currentState  in the filter box.
//      c) Refresh the page (F5). Click the request that appears.
//      d) Copy its full "Request URL" and paste it as  url  below.
//    Each company shows up as its own line on the "Data sources" tab.
const KUBRA_UTILITIES = [
  {
    name: 'Pepco',
    url: 'https://kubra.io/stormcenter/api/v1/stormcenters/bac68083-1c42-44ee-bb3c-6d1c1c026f52/views/8300abbf-e4dc-4d99-8453-821fd49e2e32/currentState?preview=false',
    region: 'Maryland',
    website: 'https://www.pepco.com/outages/experiencing-an-outage/view-outage-map',
  },

  // Template for the next one (replace the url with the real one you copied):
  // {
  //   name: 'Duke Energy',
  //   url: 'https://kubra.io/stormcenter/api/v1/stormcenters/xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx/views/xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx/currentState?preview=false',
  //   region: 'North Carolina',
  //   website: 'https://outagemap.duke-energy.com',
  // },
];

module.exports = { STATUS_PAGES, WEBSITE_CHECKS, KUBRA_UTILITIES };