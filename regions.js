// Approximate centre points for US states and Canadian provinces/territories.
// Used to place region-level alerts (internet outages, weather zones) on the map.

const REGIONS = [
  // ---- United States ----
  { code: 'AL', name: 'Alabama', country: 'US', lat: 32.8, lon: -86.8 },
  { code: 'AK', name: 'Alaska', country: 'US', lat: 64.0, lon: -152.0 },
  { code: 'AZ', name: 'Arizona', country: 'US', lat: 34.3, lon: -111.7 },
  { code: 'AR', name: 'Arkansas', country: 'US', lat: 34.9, lon: -92.4 },
  { code: 'CA', name: 'California', country: 'US', lat: 37.2, lon: -119.5 },
  { code: 'CO', name: 'Colorado', country: 'US', lat: 39.0, lon: -105.5 },
  { code: 'CT', name: 'Connecticut', country: 'US', lat: 41.6, lon: -72.7 },
  { code: 'DE', name: 'Delaware', country: 'US', lat: 39.0, lon: -75.5 },
  { code: 'DC', name: 'District of Columbia', country: 'US', lat: 38.9, lon: -77.03 },
  { code: 'FL', name: 'Florida', country: 'US', lat: 28.6, lon: -82.4 },
  { code: 'GA', name: 'Georgia', country: 'US', lat: 32.7, lon: -83.4 },
  { code: 'HI', name: 'Hawaii', country: 'US', lat: 20.8, lon: -156.3 },
  { code: 'ID', name: 'Idaho', country: 'US', lat: 44.4, lon: -114.6 },
  { code: 'IL', name: 'Illinois', country: 'US', lat: 40.0, lon: -89.2 },
  { code: 'IN', name: 'Indiana', country: 'US', lat: 39.9, lon: -86.3 },
  { code: 'IA', name: 'Iowa', country: 'US', lat: 42.1, lon: -93.5 },
  { code: 'KS', name: 'Kansas', country: 'US', lat: 38.5, lon: -98.4 },
  { code: 'KY', name: 'Kentucky', country: 'US', lat: 37.5, lon: -85.3 },
  { code: 'LA', name: 'Louisiana', country: 'US', lat: 31.1, lon: -92.0 },
  { code: 'ME', name: 'Maine', country: 'US', lat: 45.4, lon: -69.2 },
  { code: 'MD', name: 'Maryland', country: 'US', lat: 39.0, lon: -76.8 },
  { code: 'MA', name: 'Massachusetts', country: 'US', lat: 42.3, lon: -71.8 },
  { code: 'MI', name: 'Michigan', country: 'US', lat: 44.3, lon: -85.4 },
  { code: 'MN', name: 'Minnesota', country: 'US', lat: 46.3, lon: -94.3 },
  { code: 'MS', name: 'Mississippi', country: 'US', lat: 32.7, lon: -89.7 },
  { code: 'MO', name: 'Missouri', country: 'US', lat: 38.4, lon: -92.5 },
  { code: 'MT', name: 'Montana', country: 'US', lat: 47.0, lon: -109.6 },
  { code: 'NE', name: 'Nebraska', country: 'US', lat: 41.5, lon: -99.8 },
  { code: 'NV', name: 'Nevada', country: 'US', lat: 39.3, lon: -116.6 },
  { code: 'NH', name: 'New Hampshire', country: 'US', lat: 43.7, lon: -71.6 },
  { code: 'NJ', name: 'New Jersey', country: 'US', lat: 40.2, lon: -74.7 },
  { code: 'NM', name: 'New Mexico', country: 'US', lat: 34.4, lon: -106.1 },
  { code: 'NY', name: 'New York', country: 'US', lat: 42.9, lon: -75.5 },
  { code: 'NC', name: 'North Carolina', country: 'US', lat: 35.6, lon: -79.4 },
  { code: 'ND', name: 'North Dakota', country: 'US', lat: 47.5, lon: -100.5 },
  { code: 'OH', name: 'Ohio', country: 'US', lat: 40.3, lon: -82.8 },
  { code: 'OK', name: 'Oklahoma', country: 'US', lat: 35.6, lon: -97.5 },
  { code: 'OR', name: 'Oregon', country: 'US', lat: 43.9, lon: -120.6 },
  { code: 'PA', name: 'Pennsylvania', country: 'US', lat: 40.9, lon: -77.8 },
  { code: 'RI', name: 'Rhode Island', country: 'US', lat: 41.7, lon: -71.5 },
  { code: 'SC', name: 'South Carolina', country: 'US', lat: 33.9, lon: -80.9 },
  { code: 'SD', name: 'South Dakota', country: 'US', lat: 44.4, lon: -100.2 },
  { code: 'TN', name: 'Tennessee', country: 'US', lat: 35.9, lon: -86.4 },
  { code: 'TX', name: 'Texas', country: 'US', lat: 31.5, lon: -99.3 },
  { code: 'UT', name: 'Utah', country: 'US', lat: 39.3, lon: -111.7 },
  { code: 'VT', name: 'Vermont', country: 'US', lat: 44.1, lon: -72.7 },
  { code: 'VA', name: 'Virginia', country: 'US', lat: 37.5, lon: -78.8 },
  { code: 'WA', name: 'Washington', country: 'US', lat: 47.4, lon: -120.5 },
  { code: 'WV', name: 'West Virginia', country: 'US', lat: 38.6, lon: -80.6 },
  { code: 'WI', name: 'Wisconsin', country: 'US', lat: 44.6, lon: -89.9 },
  { code: 'WY', name: 'Wyoming', country: 'US', lat: 43.0, lon: -107.6 },
  { code: 'PR', name: 'Puerto Rico', country: 'US', lat: 18.2, lon: -66.5 },

  // ---- Canada ----
  { code: 'AB', name: 'Alberta', country: 'CA', lat: 53.9, lon: -116.6 },
  { code: 'BC', name: 'British Columbia', country: 'CA', lat: 53.7, lon: -127.6 },
  { code: 'MB', name: 'Manitoba', country: 'CA', lat: 53.8, lon: -98.8 },
  { code: 'NB', name: 'New Brunswick', country: 'CA', lat: 46.5, lon: -66.2 },
  { code: 'NL', name: 'Newfoundland and Labrador', country: 'CA', lat: 53.1, lon: -57.7 },
  { code: 'NS', name: 'Nova Scotia', country: 'CA', lat: 45.0, lon: -63.0 },
  { code: 'NT', name: 'Northwest Territories', country: 'CA', lat: 64.8, lon: -124.8 },
  { code: 'NU', name: 'Nunavut', country: 'CA', lat: 70.3, lon: -83.1 },
  { code: 'ON', name: 'Ontario', country: 'CA', lat: 50.0, lon: -85.3 },
  { code: 'PE', name: 'Prince Edward Island', country: 'CA', lat: 46.4, lon: -63.2 },
  { code: 'QC', name: 'Quebec', country: 'CA', lat: 52.9, lon: -73.5 },
  { code: 'SK', name: 'Saskatchewan', country: 'CA', lat: 52.9, lon: -106.5 },
  { code: 'YT', name: 'Yukon', country: 'CA', lat: 64.3, lon: -135.0 },
];

// Strip accents and lowercase so "Québec" matches "Quebec".
function normalize(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

function findRegionByName(name) {
  const n = normalize(name);
  return REGIONS.find((r) => normalize(r.name) === n) || null;
}

function findRegionByCode(code, country) {
  const c = String(code || '').toUpperCase();
  return REGIONS.find((r) => r.code === c && (!country || r.country === country)) || null;
}

module.exports = { REGIONS, findRegionByName, findRegionByCode, normalize };