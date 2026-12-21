// 世界地圖用的粗地形：AWS Terrain Tiles z5（約 5 公里一格）重取樣成 0.08° → js/data/relief-world.js（地圖的地形陰影用）
const fs = require('fs'), path = require('path'), zlib = require('zlib'), https = require('https');
const dir = path.join(__dirname, 'dl/terrain_world/'); fs.mkdirSync(dir, { recursive: true });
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

(async () => {
  const Z = 5, N = 2 ** Z, tiles = new Map();
  const jobs = []; for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) jobs.push([x, y]);
  for (let i = 0; i < jobs.length; i += 8) await Promise.all(jobs.slice(i, i + 8).map(async ([x, y]) => {
    const f = `${dir}${Z}_${x}_${y}.png`;
    if (!fs.existsSync(f)) fs.writeFileSync(f, await get(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`));
    tiles.set(x + ',' + y, png(fs.readFileSync(f)));
  }));
  const step = 0.08, W = Math.round(360 / step), H = Math.round(170 / step), lat1 = 85;
  const tx = lon => (lon + 180) / 360 * N, ty = lat => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * N;
  const elev = (lat, lon) => { const fx = tx(lon), fy = ty(lat), t = tiles.get(Math.floor(fx) + ',' + Math.floor(fy)); if (!t) return 0; const i = (Math.min(t.h - 1, Math.floor((fy % 1) * t.h)) * t.w + Math.min(t.w - 1, Math.floor((fx % 1) * t.w))) * t.ch; return t.data[i] * 256 + t.data[i + 1] + t.data[i + 2] / 256 - 32768; };
  const out = []; let zeros = 0;
  const flush = () => { while (zeros) { const n = Math.min(255, zeros); out.push(0, n); zeros -= n; } };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const lat = lat1 - (j + 0.5) * step, lon = -180 + (i + 0.5) * step, q = step / 3;
    const m = Math.max(elev(lat, lon), elev(lat + q, lon + q), elev(lat - q, lon - q), elev(lat + q, lon - q), elev(lat - q, lon + q));
    const v = m < 3 ? 0 : Math.min(255, Math.max(1, Math.round(Math.sqrt(m / 9000) * 255)));
    if (v) { flush(); out.push(v); } else zeros++;
  }
  flush();
  const data = Buffer.from(out).toString('base64');
  fs.writeFileSync(path.join(__dirname, '../js/data/relief-world.js'), '// 世界地形（地圖陰影用）：AWS Terrain Tiles z5（SRTM、GMTED、ETOPO 等公開資料），0.08° 一格，高度開根號存一位元組\n(function (g) { g.RELIEF_WORLD = ' + JSON.stringify({ lon0: -180, lat1, step, w: W, h: H, max: 9000, data }) + '; })(typeof window !== \'undefined\' ? window : globalThis);\n');
  console.log('完成', W, H, (data.length / 1e6).toFixed(2), 'MB');
})();
