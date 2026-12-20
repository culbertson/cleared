// 地形高度查詢（資料在 data/terrain.js，第一次用到才解開）
(function (g) {
  let grids = null;
  function load() {
    const src = g.TERRAIN || require('./data/terrain.js');
    const bytes = s => typeof atob === 'function' ? Uint8Array.from(atob(s), c => c.charCodeAt(0)) : Buffer.from(s, 'base64');
    grids = src.map(G => {
      const rle = bytes(G.data), data = new Uint8Array(G.w * G.h);
      for (let i = 0, p = 0; i < rle.length; i++) { if (rle[i]) data[p++] = rle[i]; else p += rle[++i]; }
      return { ...G, data };
    }).sort((a, b) => a.step - b.step); // 細的優先
  }
  const metre = v => v * v * 4000 / 65025;
  // 公尺；資料範圍外回傳 0
  function height(lat, lon) {
    if (!grids) load();
    for (const G of grids) {
      const x = (lon - G.lon0) / G.step - 0.5, y = (lat - G.lat0) / G.step - 0.5;
      if (x < 0 || y < 0 || x >= G.w - 1 || y >= G.h - 1) continue;
      const i = x | 0, j = y | 0, fx = x - i, fy = y - j, o = j * G.w + i, d = G.data;
      return (metre(d[o]) * (1 - fx) + metre(d[o + 1]) * fx) * (1 - fy) + (metre(d[o + G.w]) * (1 - fx) + metre(d[o + G.w + 1]) * fx) * fy;
    }
    return 0;
  }
  g.Relief = { height };
  if (typeof module !== 'undefined') module.exports = g.Relief;
})(typeof window !== 'undefined' ? window : globalThis);
