// OSM JSON -> js/data/airports.js；Natural Earth -> js/data/geo.js
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, '../js/data/');
const old = path.join(__dirname, 'dl/osm/'), dir = path.join(__dirname, 'dl/osm/');
const M = 110574, K0 = Math.cos(25.5 * Math.PI / 180) * 111320, LAT0 = 25.0777, LON0 = 121.2328;
const AP = { RCTP: [25.0777, 121.2328], RCSS: [25.0694, 121.552], ROAH: [26.196, 127.646], RCKH: [22.5771, 120.35], RCMQ: [24.2647, 120.6206], RCQC: [23.5687, 119.6283], RCBS: [24.4279, 118.3592], RCFN: [22.755, 121.1017], RCYU: [24.0231, 121.6178],
  RJAA: [35.7647, 140.3864], RJTT: [35.5523, 139.7798], RJBB: [34.432, 135.23], RJOO: [34.7855, 135.4382], RJGG: [34.8584, 136.8054], RJCC: [42.7752, 141.6923], RJFF: [33.5859, 130.4507], ROIG: [24.3964, 124.245], VHHH: [22.308, 113.9185], RKSI: [37.4602, 126.4407] };
// world 模式：node tools/convert.js world → data/airports-world.js，座標以各機場參考點為原點
const WORLD = process.argv[2] === 'world';
const META = WORLD ? JSON.parse(fs.readFileSync(path.join(__dirname, 'dl/other/world-airports.json'), 'utf8')) : null;
function clip(ring, x0, y0, x1, y1) {
  let p = ring;
  for (const [axis, v, keepGreater] of [[0, x0, true], [0, x1, false], [1, y0, true], [1, y1, false]]) {
    const inside = q => keepGreater ? q[axis] >= v : q[axis] <= v, next = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], ia = inside(a), ib = inside(b);
      if (ia) next.push(a);
      if (ia !== ib) { const t = (v - a[axis]) / (b[axis] - a[axis]); next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    p = next; if (!p.length) break;
  }
  return p;
}
// Douglas-Peucker
function simp(p, tol) {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1;
  const st = [[0, p.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    const [x1, y1] = p[a], dx = p[b][0] - x1, dy = p[b][1] - y1, l2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const t = l2 ? Math.max(0, Math.min(1, ((p[i][0] - x1) * dx + (p[i][1] - y1) * dy) / l2)) : 0;
      const d = Math.hypot(p[i][0] - x1 - dx * t, p[i][1] - y1 - dy * t);
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return p.filter((_, i) => keep[i]);
}
// 多段線拼成的輪廓（multipolygon 的 outer 成員）頭尾接成封閉的環
function stitch(lines) {
  const rest = lines.filter(l => l.length > 1), rings = [];
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1;
  while (rest.length) {
    let cur = rest.shift().slice();
    while (!(cur.length > 3 && near(cur[0], cur[cur.length - 1]))) {
      const end = cur[cur.length - 1], i = rest.findIndex(l => near(l[0], end) || near(l[l.length - 1], end));
      if (i < 0) break;
      const l = rest.splice(i, 1)[0];
      cur = cur.concat((near(l[0], end) ? l : l.slice().reverse()).slice(1));
    }
    if (cur.length > 3) rings.push(cur); // 接不起來的零碎線段丟掉
  }
  return rings;
}
const res = {};
for (const [icao, [rlat, rlon]] of WORLD ? Object.entries(META).map(([i, m]) => [i, [m.lat, m.lon]]) : Object.entries(AP)) {
  const name = icao.toLowerCase() + '.json';
  let d;
  try { d = JSON.parse(fs.readFileSync(fs.existsSync(dir + name) ? dir + name : old + name, 'utf8')); } catch (e) { console.log(icao, '沒有資料'); continue; }
  // 機場形狀用當地緯度投影，再平移到全域座標
  const k = Math.cos(rlat * Math.PI / 180) * 111320, oe = WORLD ? 0 : (rlon - LON0) * K0, on = WORLD ? 0 : (rlat - LAT0) * M;
  const xy = (lat, lon) => [Math.round((oe + (lon - rlon) * k) * 10) / 10, Math.round((on + (lat - rlat) * M) * 10) / 10];
  const a = { runways: [], taxiways: [], stands: [], gates: [], aprons: [], terminals: [], tinfo: [], bridges: [], hangars: [], towers: [] }, rw = {};
  for (const el of d.elements) {
    const t = el.tags || {}, kind = t.aeroway, ref = String(t.ref || t.name || '').slice(0, 12);
    const pts = el.geometry ? el.geometry.map(p => xy(p.lat, p.lon)) : null;
    const node = el.lat !== undefined ? xy(el.lat, el.lon) : null;
    if (kind === 'runway' && pts && /^\d\d[LRC]?\/\d\d[LRC]?$/.test(ref)) (rw[ref] = rw[ref] || []).push({ pts: [pts[0], pts[pts.length - 1]], width: parseFloat(t.width) || 45 });
    else if (kind === 'taxiway' && pts) a.taxiways.push({ ref, pts });
    else if (kind === 'parking_position') a.stands.push({ ref, pts: pts ? simp(pts, 2) : [node] });
    else if (kind === 'gate' && node) a.gates.push({ ref, pts: [node] });
    else if (kind === 'apron' && pts) a.aprons.push(simp(pts, 4));
    else if (kind === 'terminal' || kind === 'concourse') {
      // tinfo 跟 terminals 一一對應：[高度(公尺，0=沒標), 名稱]
      const info = [Math.round(parseFloat(t.height) || (parseFloat(t['building:levels']) ? parseFloat(t['building:levels']) * 5 + 4 : 0)), t['name:en'] || t.name || ''];
      const add = p => { a.terminals.push(simp(p, 3)); a.tinfo.push(info); };
      if (pts) add(pts);
      else for (const ring of stitch((el.members || []).filter(m => m.role === 'outer' && m.geometry).map(m => m.geometry.map(p => xy(p.lat, p.lon))))) add(ring);
    }
    else if (kind === 'jet_bridge' && pts) a.bridges.push(simp(pts, 1.5));
    else if (kind === 'hangar' && pts) a.hangars.push(simp(pts, 3));
    else if ((kind === 'tower' || kind === 'aircraft_control') && (node || pts)) a.towers.push(node || pts[0]);
  }
  // 同一跑道被切成多段時，取最遠的兩端
  for (const [ref, parts] of Object.entries(rw)) {
    const P = parts.flatMap(p => p.pts); let best = [0, P[0], P[0]];
    for (const x of P) for (const y of P) { const l = Math.hypot(x[0] - y[0], x[1] - y[1]); if (l > best[0]) best = [l, x, y]; }
    if (icao === 'RJCC' && /^(18|36)/.test(ref)) continue; // 千歲基地的軍用跑道
    if (best[0] > 800) a.runways.push({ ref, pts: [best[1], best[2]], width: Math.max(...parts.map(p => p.width)) });
  }
  res[icao] = a;
  console.log(icao, 'rwy', a.runways.map(r => r.ref + ':' + Math.round(Math.hypot(r.pts[0][0] - r.pts[1][0], r.pts[0][1] - r.pts[1][1]))).join(' '), 'twy', a.taxiways.length, 'stands', a.stands.filter(s => s.ref).length, 'gates', a.gates.length, 'bridges', a.bridges.length, 'hangars', a.hangars.length, 'towers', a.towers.length);
}
if (WORLD) writeWorld(); else fs.writeFileSync(out + 'airports.js', '// 機場資料 © OpenStreetMap contributors（ODbL 授權）https://www.openstreetmap.org/copyright\n' +
  '(function (g) { const D = ' + JSON.stringify(res) + ';\n g.AIRPORT_DATA = D; if (typeof module !== "undefined") module.exports = D; })(typeof window !== "undefined" ? window : globalThis);\n');
if (!WORLD) console.log('airports.js', (fs.statSync(out + 'airports.js').size / 1e3).toFixed(0), 'KB');

// ---- 海岸線 ----
if (!WORLD) coast();
function coast() {
const geo = JSON.parse(fs.readFileSync(path.join(__dirname, 'dl/other/ne_50m_land.geojson'), 'utf8'));
const rings = [];
for (const f of geo.features) { const g = f.geometry; for (const poly of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) rings.push(poly[0]); }
const r3 = p => p.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
const area = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s / 2); };
const region = rings.map(r => clip(r.slice(0, -1), 105, 15, 150, 47)).filter(p => p.length >= 4).map(p => r3(simp(p, 0.004)));
const world = rings.filter(r => area(r) > 0.6).map(r => simp(r, 0.25).map(([x, y]) => [Math.round((x < -30 ? x + 360 : x) * 10) / 10, Math.round(y * 10) / 10])).filter(p => p.length >= 4);
fs.writeFileSync(out + 'geo.js', '// 海岸線：Natural Earth（公有領域）。每點是 [經度, 緯度]\n(function (g) { g.GEO = ' + JSON.stringify({ region, world }) + ';\n if (typeof module !== "undefined") module.exports = g.GEO; })(typeof window !== "undefined" ? window : globalThis);\n');
console.log('geo.js', (fs.statSync(out + 'geo.js').size / 1e3).toFixed(0), 'KB', region.length, world.length);
}

// 世界機場：圖資＋名稱、標高、頻率（OurAirports，公有領域）＋機場周圍的海岸線
function writeWorld() {
  const csv = f => fs.readFileSync(path.join(__dirname, 'dl/other', f), 'utf8').split('\n').filter(Boolean)
    .map(l => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map(v => v.replace(/,\s*$/, '').replace(/^"|"\s*$/g, '')));
  const freq = csv('airport-frequencies.csv'), runways = csv('runways.csv'), head = runways[0];
  const col = n => head.indexOf(n);
  const all = {};
  for (const [icao, a] of Object.entries(res)) {
    const m = META[icao];
    // OSM 沒有跑道的，用 OurAirports 的兩端座標
    if (!a.runways.length) for (const r of runways.filter(r => r[col('airport_ident')] === icao && r[col('closed')] !== '1')) {
      const la = +r[col('le_latitude_deg')], lo = +r[col('le_longitude_deg')], ha = +r[col('he_latitude_deg')], ho = +r[col('he_longitude_deg')];
      if (!la || !ha) continue;
      const k = Math.cos(m.lat * Math.PI / 180) * 111320, p = (lat, lon) => [Math.round((lon - m.lon) * k), Math.round((lat - m.lat) * M)];
      a.runways.push({ ref: r[col('le_ident')] + '/' + r[col('he_ident')], pts: [p(la, lo), p(ha, ho)], width: Math.round((+r[col('width_ft')] || 150) * 0.3048) });
    }
    if (!a.runways.length) { console.log(icao, '沒有跑道，略過'); continue; }
    const f = {};
    for (const r of freq) if (r[2] === icao && +r[5] >= 118 && +r[5] < 137) f[r[3].toUpperCase()] = f[r[3].toUpperCase()] || String(+r[5]);
    const pick = (...k) => k.map(x => f[x]).find(Boolean);
    const elev = m.elev;
    all[icao] = { ref: [m.lat, m.lon], elev, iata: m.iata, name: m.name, city: m.city, country: m.country,
      freq: { delivery: pick('CLD', 'CLNC', 'DEL'), ground: pick('GND'), tower: pick('TWR'), app: pick('APP', 'A/D', 'ARR', 'DEP'), atis: pick('ATIS') }, data: a };
  }
  // 海岸線：每座機場周圍 ±2.5 度
  const g0 = JSON.parse(fs.readFileSync(path.join(__dirname, 'dl/other/ne_50m_land.geojson'), 'utf8'));
  const rs = [];
  for (const ft of g0.features) { const g = ft.geometry; for (const poly of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) rs.push(poly[0].slice(0, -1)); }
  for (const a of Object.values(all)) {
    const [lat, lon] = a.ref;
    a.land = rs.map(r => clip(r, lon - 3, lat - 2.5, lon + 3, lat + 2.5)).filter(p => p.length >= 4).map(p => simp(p, 0.006).map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000])).filter(p => p.length >= 3);
  }
  fs.writeFileSync(out + 'airports-world.js', '// 世界機場：© OpenStreetMap contributors（ODbL）；名稱、頻率 OurAirports（公有領域）；海岸線 Natural Earth\n' +
    '(function (g) { const D = ' + JSON.stringify(all) + ';\n g.AIRPORT_WORLD = D; if (typeof module !== "undefined") module.exports = D; })(typeof window !== "undefined" ? window : globalThis);\n');
  console.log('airports-world.js', (fs.statSync(out + 'airports-world.js').size / 1e3).toFixed(0), 'KB', Object.keys(all).length, '座');
}
