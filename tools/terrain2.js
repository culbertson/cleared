// 每座機場一個地形檔：近處約 200 公尺格距（±0.6°）、遠處約 1.1 公里（±1.6°）→ js/data/terrain/<icao>.js
// 資料：AWS Terrain Tiles（terrarium；SRTM、GMTED、各國 DEM；https://registry.opendata.aws/terrain-tiles/）
// 用法：node tools/terrain2.js [ICAO ...]
const fs = require('fs'), path = require('path'), zlib = require('zlib'), https = require('https');
const dir = path.join(__dirname, 'dl/terrain2/'), outDir = path.join(__dirname, '../js/data/terrain/');
fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(outDir, { recursive: true });
const { Nav } = require('../js/nav.js');
const tx = (lon, z) => (lon + 180) / 360 * 2 ** z;
const ty = (lat, z) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z;
const get = (url, n = 4) => new Promise((res, rej) => https.get(url, r => {
  if (r.statusCode !== 200) { r.resume(); return n > 0 ? setTimeout(() => get(url, n - 1).then(res, rej), 800) : rej(new Error(r.statusCode + ' ' + url)); }
  const c = []; r.on('data', d => c.push(d)); r.on('end', () => res(Buffer.concat(c)));
}).on('error', e => n > 0 ? setTimeout(() => get(url, n - 1).then(res, rej), 800) : rej(e)));
function png(buf) {
  let p = 8, w, h, ch; const idat = [];
  while (p < buf.length) {
    const n = buf.readUInt32BE(p), t = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + n);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ch = d[9] === 6 ? 4 : 3; }
    if (t === 'IDAT') idat.push(d);
    p += 12 + n;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), out = Buffer.alloc(w * h * ch), row = w * ch;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= ch ? out[y * row + x - ch] : 0, b = y ? out[(y - 1) * row + x] : 0, c = x >= ch && y ? out[(y - 1) * row + x - ch] : 0;
      let v = raw[y * (row + 1) + 1 + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[y * row + x] = v & 255;
    }
  }
  return { w, h, ch, data: out };
}
async function tiles(z, lon0, lon1, lat0, lat1) {
  const cache = new Map(), x0 = Math.floor(tx(lon0, z)), x1 = Math.floor(tx(lon1, z)), y0 = Math.floor(ty(lat1, z)), y1 = Math.floor(ty(lat0, z)), jobs = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push([x, y]);
  for (let i = 0; i < jobs.length; i += 6) await Promise.all(jobs.slice(i, i + 6).map(async ([x, y]) => {
    const f = `${dir}${z}_${x}_${y}.png`;
    if (!fs.existsSync(f)) fs.writeFileSync(f, await get(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`));
    cache.set(x + ',' + y, png(fs.readFileSync(f)));
  }));
  return (lat, lon) => { // 雙線性
    const fx = tx(lon, z), fy = ty(lat, z), t = cache.get(Math.floor(fx) + ',' + Math.floor(fy));
    if (!t) return 0;
    const px = (fx % 1) * t.w - 0.5, py = (fy % 1) * t.h - 0.5, i = Math.max(0, Math.min(t.w - 2, Math.floor(px))), j = Math.max(0, Math.min(t.h - 2, Math.floor(py))), a = Math.min(1, Math.max(0, px - i)), b = Math.min(1, Math.max(0, py - j));
    const e = (ii, jj) => { const k = (jj * t.w + ii) * t.ch; return t.data[k] * 256 + t.data[k + 1] + t.data[k + 2] / 256 - 32768; };
    return (e(i, j) * (1 - a) + e(i + 1, j) * a) * (1 - b) + (e(i, j + 1) * (1 - a) + e(i + 1, j + 1) * a) * b;
  };
}
// 一格高度（公尺，負的當 0）→ 位元組：sqrt 對應，0 表示 <0.3 m（海或極低地）
function encode(vals, max) {
  const out = []; let zeros = 0;
  const flush = () => { while (zeros) { const n = Math.min(255, zeros); out.push(0, n); zeros -= n; } };
  for (const m of vals) {
    const v = m < 0.3 ? 0 : Math.min(255, Math.max(1, Math.round(Math.sqrt(m / max) * 255)));
    if (v) { flush(); out.push(v); } else zeros++;
  }
  flush();
  return Buffer.from(out).toString('base64');
}
async function grid(z, lat, lon, halfLat, stepLat, samples) {
  const k = Math.max(0.5, Math.cos(lat * Math.PI / 180)), halfLon = halfLat / k, stepLon = stepLat / k;
  const lat0 = lat - halfLat, lon0 = lon - halfLon, w = Math.round(2 * halfLon / stepLon), h = Math.round(2 * halfLat / stepLat);
  const elev = await tiles(z, lon0 - 0.01, lon0 + w * stepLon + 0.01, lat0 - 0.01, lat0 + h * stepLat + 0.01);
  const vals = new Float32Array(w * h); let mx = 1;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const la = lat0 + (j + 0.5) * stepLat, lo = lon0 + (i + 0.5) * stepLon;
    let m = -1e9;
    if (samples === 1) m = elev(la, lo);
    else for (const [dx, dy] of [[0, 0], [-1, -1], [1, 1], [-1, 1], [1, -1]]) m = Math.max(m, elev(la + dy * stepLat * 0.35, lo + dx * stepLon * 0.35));
    vals[j * w + i] = Math.max(0, m); mx = Math.max(mx, m);
  }
  const max = Math.ceil(mx / 100) * 100 + 100;
  return { lon0, lat0, sx: +stepLon.toFixed(6), sy: stepLat, w, h, max, data: encode(vals, max) };
}
(async () => {
  const want = process.argv.slice(2), list = Object.values(Nav.airports).filter(a => !want.length || want.includes(a.icao));
  for (const a of list) {
    const f = outDir + a.icao + '.js';
    if (fs.existsSync(f) && !want.length) { console.log('略過', a.icao); continue; }
    const { lat, lon } = a.ref, far = await grid(8, lat, lon, 1.6, 0.01, 5), near = await grid(10, lat, lon, 0.6, 0.002, 1);
    // 機場所在處的高度：跑道周邊 1 公里內平均，當作這座機場的「地面零點」
    const k = Math.max(0.5, Math.cos(lat * Math.PI / 180)), m = v => v * v * near.max / 65025;
    const rle = Buffer.from(near.data, 'base64'), d = new Uint8Array(near.w * near.h);
    for (let i = 0, p = 0; i < rle.length; i++) { if (rle[i]) d[p++] = rle[i]; else p += rle[++i]; }
    let s = 0, c = 0;
    for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
      const i = Math.round((lon - near.lon0) / near.sx) + di, j = Math.round((lat - near.lat0) / near.sy) + dj;
      s += m(d[j * near.w + i]); c++;
    }
    const base = Math.round(s / c * 10) / 10;
    fs.writeFileSync(f, `// ${a.icao} 地形：AWS Terrain Tiles（SRTM、GMTED 等；NASA/USGS/各國 DEM）\n(function (g) { (g.TERRAIN_AP = g.TERRAIN_AP || {}).${a.icao} = ${JSON.stringify({ lat, lon, base, grids: [far, near] })}; })(typeof window !== 'undefined' ? window : globalThis);\n`);
    console.log(a.icao, '零點', base, 'm', '遠', far.data.length, '近', near.data.length, 'max', near.max, far.max);
  }
})();
