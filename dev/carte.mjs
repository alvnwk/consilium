// Fabrique docs/carte.json (fond de carte allégé) à partir de Natural Earth (domaine public) :
//   node dev/carte.mjs chemin/vers/ne_50m_admin_0_countries.geojson
import { readFileSync, writeFileSync } from 'node:fs';

const WIDTH = 1000;
const k = WIDTH / (2 * Math.PI);
const miller = (lat) => 1.25 * Math.log(Math.tan(Math.PI / 4 + (0.4 * lat * Math.PI) / 180));
const top = miller(84);
// Projection de Miller, sans l'Antarctique.
const project = ([lon, lat]) => [((lon + 180) / 360) * WIDTH, (top - miller(Math.max(-58, Math.min(84, lat)))) * k];

// Simplification de Douglas-Peucker.
function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points[points.length - 1];
  const length = Math.hypot(bx - ax, by - ay);
  let far = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const d = length ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length : Math.hypot(x - ax, y - ay);
    if (d > far) { far = d; index = i; }
  }
  if (far <= tolerance) return [points[0], points[points.length - 1]];
  return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)];
}

const area = (ring) => Math.abs(ring.reduce((sum, [x, y], i) => {
  const [u, v] = ring[(i + 1) % ring.length];
  return sum + x * v - u * y;
}, 0)) / 2;

const num = (v) => Math.round(v * 10) / 10;
const source = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const countries = source.features.filter((f) => f.properties.ADM0_A3 !== 'ATA').map(({ properties: p, geometry }) => {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const rings = polygons.map((polygon) => polygon[0].map(project)).sort((a, b) => area(b) - area(a));
  const d = rings
    .filter((ring, i) => i === 0 || area(ring) > 0.3) // les îlots invisibles sont écartés
    .map((ring) => {
      const middle = Math.floor(ring.length / 2);
      let points = [...simplify(ring.slice(0, middle + 1), 0.15).slice(0, -1), ...simplify(ring.slice(middle), 0.15)];
      if (points.length < 4) points = ring;
      return `M${points.map(([x, y]) => `${num(x)} ${num(y)}`).join('L')}Z`;
    }).join('');
  const [x, y] = project([p.LABEL_X, p.LABEL_Y]);
  // t : pays trop petit pour être repéré sans un point.
  // a : code à deux lettres, pour le drapeau.
  const a = /^[A-Z]{2}$/.test(p.ISO_A2_EH) ? p.ISO_A2_EH : '';
  return { c: p.ADM0_A3, a, n: p.NAME_FR, e: p.NAME_EN, x: num(x), y: num(y), t: area(rings[0]) < 4 ? 1 : 0, d };
});
writeFileSync(new URL('../docs/carte.json', import.meta.url), JSON.stringify(countries));
console.log(`${countries.length} pays écrits dans docs/carte.json`);
