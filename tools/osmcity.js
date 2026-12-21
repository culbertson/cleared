// 機場周圍的建築、主要道路、鐵路、高樓地標 → img/<icao>/bld.bin、roads.json、tall.json
// 資料：© OpenStreetMap contributors（ODbL），Overpass API 公共站（4 公里一格、慢慢抓）
// 用法：node tools/osmcity.js [ICAO ...]   環境變數 R=半徑公里（預設 8）
const fs = require('fs'), path = require('path'), https = require('https');
const refs = require('./dl/ap_refs.json');
const OUT = path.join(__dirname, '../img'), RAD = +(process.env.R || 8);
const MIRRORS = ['https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
let mi = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function post(url, q) {
  return new Promise((res, rej) => {
    const u = new URL(url), body = 'data=' + encodeURIComponent(q);
    const r = https.request({ hostname: u.hostname, path: u.pathname, method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body), 'User-Agent': 'cleared-flightsim-offline-build/1.0' }, timeout: 200000 }, rs => {
      const c = []; rs.on('data', d => c.push(d)); rs.on('end', () => {
        const t = Buffer.concat(c).toString();
        if (rs.statusCode !== 200) return rej(new Error(rs.statusCode + ' ' + t.slice(0, 80)));
        try { res(JSON.parse(t)); } catch (e) { rej(new Error('json ' + t.slice(0, 80))); }
      });
    });
    r.on('timeout', () => r.destroy(new Error('timeout'))); r.on('error', rej); r.end(body);
  });
}
async function query(q) {
  for (let t = 0; t < 8; t++) {
    try { return await post(MIRRORS[mi % MIRRORS.length], q); } catch (e) { mi++; process.stderr.write('  重試 ' + e.message.slice(0, 60) + '\n'); await sleep(4000 + t * 3000); }
  }
  throw new Error('Overpass 都失敗');
}
// 最小外接矩形（用每條邊的方向試）；座標單位公尺
function obb(pts) {
  let best = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dy);
    if (l < 0.5) continue;
    const c = dx / l, s = dy / l; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const [x, y] of pts) { const u = x * c + y * s, v = -x * s + y * c; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
    const a = (x1 - x0) * (y1 - y0);
    if (!best || a < best.a) best = { a, c, s, x0, x1, y0, y1 };
  }
  if (!best) return null;
  const u = (best.x0 + best.x1) / 2, v = (best.y0 + best.y1) / 2;
  let w = best.x1 - best.x0, d = best.y1 - best.y0, ang = Math.atan2(best.s, best.c) * 180 / Math.PI;
  return { x: u * best.c - v * best.s, y: u * best.s + v * best.c, w, d, ang: ((ang % 180) + 180) % 180, area: best.a };
}
const hOf = t => {
  if (t.height) { const v = parseFloat(String(t.height).replace(',', '.')); if (v > 0) return v; }
  if (t['building:levels']) { const v = parseFloat(t['building:levels']); if (v > 0) return v * 3.3 + 1; }
  return 0;
};
const rnd = (a, b) => { let h = Math.imul((a * 73856093) ^ (b * 19349663), 0x85ebca6b); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
async function build(icao) {
  const dir = path.join(OUT, icao); fs.mkdirSync(dir, { recursive: true });
  if (fs.existsSync(path.join(dir, 'bld.bin'))) return console.log(icao, '略過');
  const [lat, lon] = refs[icao], K = 111320 * Math.cos(lat * Math.PI / 180), M = 110574;
  const cell = 4, n = Math.round(2 * RAD / cell), t0 = Date.now(), blds = new Map(), roads = [], tall = new Map();
  let raw = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const s = lat + (-RAD + j * cell) * 1000 / M, w = lon + (-RAD + i * cell) * 1000 / K, nn = s + cell * 1000 / M, e = w + cell * 1000 / K, bb = `${s},${w},${nn},${e}`;
    const d = await query(`[out:json][timeout:150];way["building"](${bb});out tags geom qt;`);
    raw += JSON.stringify(d).length;
    for (const el of d.elements) {
      if (!el.geometry || el.geometry.length < 4) continue;
      const pts = el.geometry.map(p => [(p.lon - lon) * K, (p.lat - lat) * M]), o = obb(pts);
      if (!o || Math.abs(o.x) > RAD * 1000 || Math.abs(o.y) > RAD * 1000) continue;
      const h = hOf(el.tags || {}); if (o.area < 40 && !h) continue;
      if (o.area > 250000) continue;
      blds.set(el.id, { ...o, h, name: el.tags && (el.tags.name || el.tags['name:en']) });
    }
    await sleep(1200);
  }
  // 主要道路與鐵路：整個 RAD 方框，一次一個查詢
  const bb = `${lat - RAD * 1000 / M},${lon - RAD * 1000 / K},${lat + RAD * 1000 / M},${lon + RAD * 1000 / K}`;
  const rd = await query(`[out:json][timeout:150];(way["highway"~"^(motorway|trunk|primary|secondary|motorway_link|trunk_link)$"](${bb});way["railway"="rail"](${bb}););out tags geom qt;`);
  for (const el of rd.elements) {
    if (!el.geometry) continue;
    const kind = el.tags.railway ? 'rail' : el.tags.highway.replace('_link', '');
    // 抽稀：保留間距 > 25 m 的點
    const g = [];
    for (const p of el.geometry) { const q = [Math.round((p.lon - lon) * K), Math.round((p.lat - lat) * M)]; if (!g.length || Math.hypot(q[0] - g.at(-1)[0], q[1] - g.at(-1)[1]) > 25) g.push(q); }
    if (g.length >= 2) roads.push({ k: kind, p: g.flat() });
  }
  // 高樓地標：以機場為中心 60 公里內，高度 ≥ 150 m
  const r2 = 0.6, tb = `${lat - r2},${lon - r2 / Math.cos(lat * Math.PI / 180)},${lat + r2},${lon + r2 / Math.cos(lat * Math.PI / 180)}`;
  let tl = [];
  try {
    const td = await query(`[out:json][timeout:150];way["building"]["height"](if:number(t["height"])>=150)(${tb});out tags geom qt;`);
    for (const el of td.elements) {
      if (!el.geometry || el.geometry.length < 4) continue;
      const pts = el.geometry.map(p => [(p.lon - lon) * K, (p.lat - lat) * M]), o = obb(pts), h = hOf(el.tags);
      if (o && h >= 150) tl.push({ x: Math.round(o.x), y: Math.round(o.y), w: Math.round(o.w), d: Math.round(o.d), ang: Math.round(o.ang), h: Math.round(h), name: el.tags.name || el.tags['name:en'] || '' });
    }
  } catch (e) { console.log('  地標查詢失敗', e.message); }
  // 打包建築：沒有高度的用隨機高度（依面積）；超過 6 萬棟只留離機場近的
  let list = [...blds.values()];
  if (list.length > 60000) list = list.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y)).slice(0, 60000);
  const buf = Buffer.alloc(4 + list.length * 8); buf.writeUInt32LE(list.length, 0);
  list.forEach((b, i) => {
    const h = b.h || Math.min(60, 4 + 5 * rnd(Math.round(b.x), Math.round(b.y)) * (1 + Math.sqrt(b.area) / 25));
    const o = 4 + i * 8;
    buf.writeInt16LE(Math.max(-32000, Math.min(32000, Math.round(b.x))), o); buf.writeInt16LE(Math.max(-32000, Math.min(32000, Math.round(b.y))), o + 2);
    buf[o + 4] = Math.min(255, Math.max(2, Math.round(b.w))); buf[o + 5] = Math.min(255, Math.max(2, Math.round(b.d))); buf[o + 6] = Math.round(b.ang) % 180; buf[o + 7] = Math.min(255, Math.max(3, Math.round(h)));
  });
  fs.writeFileSync(path.join(dir, 'bld.bin'), buf);
  fs.writeFileSync(path.join(dir, 'roads.json'), JSON.stringify(roads));
  fs.writeFileSync(path.join(dir, 'tall.json'), JSON.stringify(tl));
  console.log(icao, `建築 ${list.length}/${blds.size}  道路 ${roads.length}  高樓 ${tl.length}  原始 ${(raw / 1e6).toFixed(1)}MB  輸出 ${(buf.length / 1e3).toFixed(0)}KB  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
(async () => {
  for (const icao of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(refs)) { try { await build(icao); } catch (e) { console.log(icao, '錯誤', e.message); } }
})();
