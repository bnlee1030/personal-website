// Builds assets/world.json: every country as an SVG path (Equal Earth
// projection), for the Places map on the Blog page.
// Run from the repo root:  npm install --prefix tools/map && node tools/map/build-map.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { feature } from 'topojson-client';
import { presimplify, simplify, quantile } from 'topojson-simplify';
import { geoEqualEarth, geoPath } from 'd3-geo';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', '..', 'assets', 'world.json');
let topo = JSON.parse(fs.readFileSync(path.join(here, 'node_modules/world-atlas/countries-50m.json')));
topo = presimplify(topo);
topo = simplify(topo, quantile(topo, 0.42)); // keep the detail that shows at this size

const fc = feature(topo, topo.objects.countries);
fc.features = fc.features.filter((f) => f.properties.name !== 'Antarctica');
// France as mainland France and Corsica only (not French Guiana, Réunion, ...)
for (const f of fc.features) if (f.id === '250' && f.geometry.type === 'MultiPolygon')
  f.geometry.coordinates = f.geometry.coordinates.filter((p) => p[0].every(([lon, lat]) => lon > -10 && lat > 35));

// Natural Earth abbreviates long names; spell them out for the hover label
const NAMES = { '840': 'United States', '214': 'Dominican Republic', '180': 'Democratic Republic of the Congo', '140': 'Central African Republic', '070': 'Bosnia and Herzegovina', '226': 'Equatorial Guinea', '728': 'South Sudan', '090': 'Solomon Islands', '238': 'Falkland Islands', '732': 'Western Sahara', '260': 'French Southern Lands', '304': 'Greenland', '178': 'Republic of the Congo', '626': 'Timor-Leste' };
const W = 960, H = 470;
const proj = geoEqualEarth().fitExtent([[4, 4], [W - 4, H - 4]], fc);
const p = geoPath(proj).digits(1);
const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, '-');
const countries = fc.features.map((f) => {
  const d = p(f); if (!d) return null;
  const [[x0, y0], [x1, y1]] = p.bounds(f);
  const [cx, cy] = p.centroid(f);
  return { id: f.id || slug(f.properties.name), name: NAMES[f.id] || f.properties.name, d,
           c: [+cx.toFixed(1), +cy.toFixed(1)], size: +Math.max(x1 - x0, y1 - y0).toFixed(1) };
}).filter(Boolean);
fs.writeFileSync(out, JSON.stringify({ W, H, outline: p({ type: 'Sphere' }), countries }));
console.log(`${countries.length} countries -> ${path.relative(process.cwd(), out)} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
