// 地圖資料：Natural Earth 10m（公有領域）→ js/data/mapdata.js（海岸、湖、河、國界、城市）
// 用法：node tools/mapdata.js     （先要有 tools/dl/ne10/*.geojson）
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, 'dl/ne10/'), load = n => JSON.parse(fs.readFileSync(dir + n + '.geojson', 'utf8'));
function dp(pts, tol) { // Douglas-Peucker（迭代版）
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let best = -1, bd = tol;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L; if (d > bd) { bd = d; best = i; } }
    if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
// 一條線 → [x0, y0, dx, dy, ...]，單位 0.001°
function pack(pts) {
  const out = []; let px = 0, py = 0;
  pts.forEach(([x, y], i) => { const X = Math.round(x * 1000), Y = Math.round(y * 1000); out.push(i ? X - px : X, i ? Y - py : Y); px = X; py = Y; });
  return out;
}
const lines = (fc, tol, keep) => { const o = []; for (const f of fc.features) { if (keep && !keep(f.properties)) continue; const g = f.geometry; const ls = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []; for (const l of ls) { const s = dp(l, tol); if (s.length >= 2) o.push(pack(s)); } } return o; };
const ring = (r, tol) => { let k = 0, bd = -1; r.forEach((p, i) => { const d = Math.hypot(p[0] - r[0][0], p[1] - r[0][1]); if (d > bd) { bd = d; k = i; } }); if (k < 2) return r; const a = dp(r.slice(0, k + 1), tol), b = dp(r.slice(k), tol); return a.concat(b.slice(1)); };
const polys = (fc, tol, keep) => { const o = []; for (const f of fc.features) { if (keep && !keep(f.properties)) continue; const g = f.geometry; const ps = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []; for (const p of ps) { const rings = p.map(r => ring(r, tol)).filter(r => r.length >= 4).map(pack); if (rings.length) o.push(rings); } } return o; };
const land = polys(load('ne_10m_land'), 0.006);
const lakes = polys(load('ne_10m_lakes'), 0.01, p => p.scalerank <= 4);
const rivers = lines(load('ne_10m_rivers_lake_centerlines'), 0.01, p => p.scalerank <= 6);
const borders = lines(load('ne_10m_admin_0_boundary_lines_land'), 0.01);
const places = load('ne_10m_populated_places').features.map(f => f.properties).filter(p => p.POP_MAX >= 250000 || p.ADM0CAP === 1 || p.FEATURECLA === 'Admin-0 capital').map(p => [p.NAME, p.NAME_ZH || '', +p.LATITUDE.toFixed(3), +p.LONGITUDE.toFixed(3), p.POP_MAX, p.SCALERANK, p.ADM0CAP ? 1 : 0]);
const data = { land, lakes, rivers, borders, places };
const text = '// 地圖資料：Natural Earth 10m（公有領域；https://www.naturalearthdata.com/），簡化後。線與多邊形以 0.001° 差分存放\n(function (g) { g.MAPDATA = ' + JSON.stringify(data) + '; })(typeof window !== \'undefined\' ? window : globalThis);\n';
fs.writeFileSync(path.join(__dirname, '../js/data/mapdata.js'), text);
console.log('land', land.length, 'lakes', lakes.length, 'rivers', rivers.length, 'borders', borders.length, 'places', places.length, (text.length / 1e6).toFixed(2) + ' MB');
