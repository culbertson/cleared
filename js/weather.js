// 即時天氣：Open-Meteo（免金鑰、免註冊，資料 CC BY 4.0）。連不上就回 null，由遊戲改用模擬天氣
(function (g) {
  const WNav = g.WNav || (typeof require === 'function' ? require('./wnav.js') : null);
  const CUR = 'temperature_2m,wind_speed_10m,wind_direction_10m,pressure_msl,cloud_cover,precipitation,weather_code';
  const cache = {};
  const url = pts => `https://api.open-meteo.com/v1/forecast?latitude=${pts.map(p => p.lat.toFixed(2))}&longitude=${pts.map(p => p.lon.toFixed(2))}&current=${CUR}&hourly=wind_speed_250hPa,wind_direction_250hPa&forecast_hours=1&wind_speed_unit=kn`;
  const sky = c => c.weather_code === 45 || c.weather_code === 48 ? 'fog' : c.weather_code >= 51 ? 'rain' : c.cloud_cover > 55 ? 'cloud' : 'clear';
  const surface = r => ({ wind: { from: Math.round(r.current.wind_direction_10m / 5) * 5 % 360 || 360, kt: Math.round(r.current.wind_speed_10m) }, qnh: Math.round(r.current.pressure_msl), temp: Math.round(r.current.temperature_2m), sky: sky(r.current) });
  // a、b：{lat, lon}；沿大圓取 7 個點的高空風
  function parse(pts, json) {
    const list = Array.isArray(json) ? json : [json];
    const upper = list.map((r, i) => ({ lat: pts[i].lat, lon: pts[i].lon, from: r.hourly.wind_direction_250hPa[0], kt: Math.round(r.hourly.wind_speed_250hPa[0]) })).filter(p => isFinite(p.kt) && isFinite(p.from));
    return { dep: surface(list[0]), arr: surface(list[list.length - 1]), upper };
  }
  const get = key => cache[key] && Date.now() - cache[key].at < 900000 ? cache[key].data : null;
  async function load(key, a, b) {
    if (get(key)) return get(key);
    const pts = [a, ...[1, 2, 3, 4, 5].map(i => WNav.between(a, b, i / 6)), b];
    try {
      const res = await fetch(url(pts), { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return null;
      const data = parse(pts, await res.json());
      cache[key] = { at: Date.now(), data };
      return data;
    } catch (e) { return null; }
  }
  const Weather = { load, get, parse, url };
  g.Weather = Weather;
  if (typeof module !== 'undefined') module.exports = Weather;
})(typeof window !== 'undefined' ? window : globalThis);
