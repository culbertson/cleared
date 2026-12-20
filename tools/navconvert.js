// FlightGear 導航資料（GPL v2+，© Robin A. Peel）→ js/data/worldnav.js
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const dir = path.join(__dirname, 'dl/fg/');
const read = f => zlib.gunzipSync(fs.readFileSync(dir + f)).toString('latin1').split(/\r?\n/).slice(3);
const pts = [], seen = new Map();
const key = (n, la, lo) => n + ' ' + la.toFixed(2) + ' ' + lo.toFixed(2);
function add(name, lat, lon, type) {
  const k = key(name, lat, lon);
  if (!seen.has(k)) { seen.set(k, pts.length); pts.push({ name, lat, lon, type }); }
  return seen.get(k);
}
for (const l of read('nav.dat.gz')) {
  const p = l.trim().split(/\s+/);
  if (p[0] !== '2' && p[0] !== '3') continue; // NDB、VOR
  add(p[7], +p[1], +p[2], p[0] === '3' ? 'v' : 'n');
}
for (const l of read('fix.dat.gz')) {
  const p = l.trim().split(/\s+/);
  if (p.length === 3) add(p[2], +p[0], +p[1], '');
}
const ways = new Map();
for (const l of read('awy.dat.gz')) {
  const p = l.trim().split(/\s+/);
  if (p.length < 10) continue;
  const a = add(p[0], +p[1], +p[2], ''), b = add(p[3], +p[4], +p[5], '');
  for (const n of p[9].split('-')) { if (!ways.has(n)) ways.set(n, new Set()); ways.get(n).add(a < b ? a + ' ' + b : b + ' ' + a); }
}
const num = v => Math.round(v * 1e4).toString(36);
const P = pts.map(p => `${p.name},${num(p.lat)},${num(p.lon)}${p.type ? ',' + p.type : ''}`).join(';');
const W = [...ways].map(([n, set]) => n + ':' + [...set].map(s => s.split(' ').map(v => (+v).toString(36)).join('.')).join(',')).join(';');
fs.writeFileSync(path.join(__dirname, '../js/data/worldnav.js'),
  '// 全球航點、導航台、航路。資料來自 FlightGear（X-Plane 2013.10 週期），© Robin A. Peel，GPL v2 或更新版本\n' +
  `(function (g) { g.WORLDNAV = { pts: ${JSON.stringify(P)}, ways: ${JSON.stringify(W)} }; if (typeof module !== 'undefined') module.exports = g.WORLDNAV; })(typeof window !== 'undefined' ? window : globalThis);\n`);
console.log(pts.length, '點', ways.size, '條航路');
