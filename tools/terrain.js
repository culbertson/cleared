// 地形高程：AWS Terrain Tiles（terrarium PNG；Mapzen/Tilezen joerd，SRTM、GMTED 等公開資料）→ js/data/terrain.js
const fs = require('fs'), path = require('path'), zlib = require('zlib'), https = require('https');
const dir = path.join(__dirname, 'dl/terrain/');
fs.mkdirSync(dir, { recursive: true });
// 範圍與格距（度）：東亞粗格、台灣細格
const REGIONS = [
  { id: 'asia', z: 7, lon0: 119, lon1: 146, lat0: 21, lat1: 46, step: 0.02 },
  { id: 'tw', z: 9, lon0: 119.9, lon1: 122.1, lat0: 21.8, lat1: 25.4, step: 0.005 }
];
const tx = (lon, z) => (lon + 180) / 360 * 2 ** z;
const ty = (lat, z) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z;
const get = url => new Promise((res, rej) => https.get(url, r => {
  if (r.statusCode !== 200) return rej(new Error(r.statusCode + ' ' + url));
  const c = []; r.on('data', d => c.push(d)); r.on('end', () => res(Buffer.concat(c)));
}).on('error', rej));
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
(async () => {
  const result = []; let files = 0, bytes = 0;
  for (const R of REGIONS) {
    const cache = new Map();
    const x0 = Math.floor(tx(R.lon0, R.z)), x1 = Math.floor(tx(R.lon1, R.z)), y0 = Math.floor(ty(R.lat1, R.z)), y1 = Math.floor(ty(R.lat0, R.z));
    const jobs = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push([x, y]);
    for (let i = 0; i < jobs.length; i += 8) await Promise.all(jobs.slice(i, i + 8).map(async ([x, y]) => {
      const f = `${dir}${R.z}_${x}_${y}.png`;
      if (!fs.existsSync(f)) fs.writeFileSync(f, await get(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${R.z}/${x}/${y}.png`));
      const b = fs.readFileSync(f); files++; bytes += b.length; cache.set(x + ',' + y, png(b));
    }));
    const elev = (lat, lon) => {
      const fx = tx(lon, R.z), fy = ty(lat, R.z), t = cache.get(Math.floor(fx) + ',' + Math.floor(fy));
      if (!t) return 0;
      const i = (Math.floor((fy % 1) * t.h) * t.w + Math.floor((fx % 1) * t.w)) * t.ch;
      return t.data[i] * 256 + t.data[i + 1] + t.data[i + 2] / 256 - 32768;
    };
    const W = Math.round((R.lon1 - R.lon0) / R.step), H = Math.round((R.lat1 - R.lat0) / R.step);
    // 高度開根號存成一個位元組；一串海（0）用 [0, 個數] 表示
    const out = []; let zeros = 0;
    const flush = () => { while (zeros) { const n = Math.min(255, zeros); out.push(0, n); zeros -= n; } };
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const lat = R.lat0 + (j + 0.5) * R.step, lon = R.lon0 + (i + 0.5) * R.step, q = R.step / 4;
      const m = Math.max(elev(lat - q, lon - q), elev(lat + q, lon + q), elev(lat - q, lon + q), elev(lat + q, lon - q));
      const v = m < 8 ? 0 : Math.min(255, Math.max(1, Math.round(Math.sqrt(m / 4000) * 255)));
      if (v) { flush(); out.push(v); } else zeros++;
    }
    flush();
    result.push({ id: R.id, lon0: R.lon0, lat0: R.lat0, step: R.step, w: W, h: H, data: Buffer.from(out).toString('base64') });
    console.log(R.id, W, H, result.at(-1).data.length);
  }
  fs.writeFileSync(path.join(__dirname, '../js/data/terrain.js'),
    '// 地形高程：Terrain Tiles（https://registry.opendata.aws/terrain-tiles/），資料含 SRTM、GMTED2010、ETOPO1（NASA/USGS/NOAA）\n' +
    `(function (g) { g.TERRAIN = ${JSON.stringify(result)}; if (typeof module !== 'undefined') module.exports = g.TERRAIN; })(typeof window !== 'undefined' ? window : globalThis);\n`);
  console.log('下載', files, '檔', (bytes / 1e6).toFixed(1), 'MB');
})();
