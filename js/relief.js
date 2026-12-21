// 地形高度查詢。
// 1. 每座機場一個檔（data/terrain/<icao>.js；近處約 200 m、遠處約 1.1 km），用到才載入；高度已扣掉機場地面，機場處為 0
// 2. 東亞舊的大範圍格網（data/terrain.js）當作航路上的背景
(function (g) {
  const node = typeof window === 'undefined' || typeof require === 'function' && typeof document === 'undefined';
  const bytes = s => typeof atob === 'function' ? Uint8Array.from(atob(s), c => c.charCodeAt(0)) : Buffer.from(s, 'base64');
  function unpack(G) {
    const rle = bytes(G.data), data = new Uint8Array(G.w * G.h);
    for (let i = 0, p = 0; i < rle.length; i++) { if (rle[i]) data[p++] = rle[i]; else p += rle[++i]; }
    return data;
  }
  // 舊的全區格網
  let old = null;
  function loadOld() {
    const src = g.TERRAIN || (node ? require('./data/terrain.js') : []);
    old = src.map(G => ({ ...G, data: unpack(G) })).sort((a, b) => a.step - b.step);
  }
  const oldMetre = v => v * v * 4000 / 65025;
  function heightOld(lat, lon) {
    if (!old) loadOld();
    for (const G of old) {
      const x = (lon - G.lon0) / G.step - 0.5, y = (lat - G.lat0) / G.step - 0.5;
      if (x < 0 || y < 0 || x >= G.w - 1 || y >= G.h - 1) continue;
      const i = x | 0, j = y | 0, fx = x - i, fy = y - j, o = j * G.w + i, d = G.data;
      return (oldMetre(d[o]) * (1 - fx) + oldMetre(d[o + 1]) * fx) * (1 - fy) + (oldMetre(d[o + G.w]) * (1 - fx) + oldMetre(d[o + G.w + 1]) * fx) * fy;
    }
    return 0;
  }

  // 機場格網
  const refs = {}, aps = {}, pending = new Set(), listeners = [];
  let last = [];
  function build(icao, raw) {
    const grids = raw.grids.map(G => ({ ...G, data: unpack(G), k: G.max / 65025 }));
    return { icao, lat: raw.lat, lon: raw.lon, base: raw.base, far: grids[0], near: grids[1], cosk: Math.max(0.5, Math.cos(raw.lat * Math.PI / 180)) };
  }
  function sample(G, lat, lon) {
    const x = (lon - G.lon0) / G.sx - 0.5, y = (lat - G.lat0) / G.sy - 0.5;
    if (x < 0 || y < 0 || x >= G.w - 1 || y >= G.h - 1) return -1;
    const i = x | 0, j = y | 0, fx = x - i, fy = y - j, o = j * G.w + i, d = G.data, k = G.k;
    const a = d[o], b = d[o + 1], c = d[o + G.w], e = d[o + G.w + 1];
    return ((a * a * (1 - fx) + b * b * fx) * (1 - fy) + (c * c * (1 - fx) + e * e * fx) * fy) * k;
  }
  function load(icao) {
    if (aps[icao] || pending.has(icao)) return aps[icao] ? Promise.resolve(aps[icao]) : null;
    if (node) { // Node：直接讀檔
      let raw = g.TERRAIN_AP && g.TERRAIN_AP[icao];
      if (!raw) { try { require('./data/terrain/' + icao + '.js'); raw = g.TERRAIN_AP && g.TERRAIN_AP[icao]; } catch (e) { raw = null; } }
      pending.add(icao);
      if (raw) { aps[icao] = build(icao, raw); last = []; }
      return Promise.resolve(aps[icao]);
    }
    pending.add(icao);
    return new Promise(res => {
      if (g.TERRAIN_AP && g.TERRAIN_AP[icao]) { aps[icao] = build(icao, g.TERRAIN_AP[icao]); last = []; return res(aps[icao]); }
      const s = document.createElement('script');
      s.src = 'js/data/terrain/' + icao + '.js';
      s.onload = () => { if (g.TERRAIN_AP && g.TERRAIN_AP[icao]) { aps[icao] = build(icao, g.TERRAIN_AP[icao]); last = []; listeners.forEach(f => f(icao)); } res(aps[icao]); };
      s.onerror = () => res(null);
      document.head.appendChild(s);
    });
  }
  // 機場在附近就載入（node 立刻載；瀏覽器背景載）
  const missed = new Set();
  function need(lat, lon) {
    const key = Math.round(lat * 2) + ',' + Math.round(lon * 2);
    if (missed.has(key)) return false;
    missed.add(key);
    let got = false;
    for (const [icao, [la, lo]] of Object.entries(refs)) {
      const k = Math.max(0.5, Math.cos(la * Math.PI / 180));
      if (Math.abs(lat - la) < 1.6 && Math.abs(lon - lo) * k < 1.6) { load(icao); if (aps[icao]) got = true; }
    }
    return got;
  }
  function height(lat, lon) {
    // 在哪座機場的格網裡（最近的優先）
    let best = null, bd = 1e9;
    for (const A of Object.values(aps)) {
      const dy = (lat - A.lat) / 1.6, dx = (lon - A.lon) * A.cosk / 1.6, f = Math.max(Math.abs(dx), Math.abs(dy));
      if (f < 1 && f < bd) { bd = f; best = A; }
    }
    if (!best) return need(lat, lon) ? height(lat, lon) : heightOld(lat, lon);
    let h = sample(best.near, lat, lon);
    if (h < 0) h = sample(best.far, lat, lon);
    if (h < 0) return heightOld(lat, lon);
    const w = Math.min(1, Math.max(0, (1 - bd) / 0.62)); // 近處格網（f=0.375）內完全扣掉機場零點，到遠處邊緣漸漸不扣
    return Math.max(0, h - best.base * w);
  }
  // 地圖用：不載機場檔，只看東亞舊格網和世界粗格網
  let world = null;
  function mapHeight(lat, lon) {
    const h = heightOld(lat, lon);
    if (h > 0) return h;
    if (!g.RELIEF_WORLD) return 0;
    if (!world) { const W = g.RELIEF_WORLD, rle = bytes(W.data), data = new Uint8Array(W.w * W.h); for (let i = 0, p = 0; i < rle.length; i++) { if (rle[i]) data[p++] = rle[i]; else p += rle[++i]; } world = { ...W, data }; }
    const W = world; lon = ((lon + 180) % 360 + 360) % 360 - 180;
    const x = (lon - W.lon0) / W.step - 0.5, y = (W.lat1 - lat) / W.step - 0.5;
    if (y < 0 || y >= W.h - 1) return 0;
    const xi = Math.floor(x), j = Math.floor(y), fx = x - xi, fy = y - j, X = i => (i + W.w) % W.w, d = W.data, k = W.max / 65025;
    const v = (i, jj) => { const a = d[jj * W.w + X(i)]; return a * a * k; };
    return (v(xi, j) * (1 - fx) + v(xi + 1, j) * fx) * (1 - fy) + (v(xi, j + 1) * (1 - fx) + v(xi + 1, j + 1) * fx) * fy;
  }
  g.Relief = {
    height, load, mapHeight, register(map) { Object.assign(refs, map); },
    ensure: list => Promise.all(list.map(load)),
    onLoad: fn => listeners.push(fn),
    loaded: () => Object.keys(aps),
    base: icao => aps[icao] ? aps[icao].base : 0
  };
  if (typeof module !== 'undefined') module.exports = g.Relief;
})(typeof window !== 'undefined' ? window : globalThis);
