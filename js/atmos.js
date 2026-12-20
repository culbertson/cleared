// 各地天氣：起飛地、目的地各有自己的風、氣溫、氣壓，高空有西風；機場有自己的標高
(function (g) {
  // 機場標高（呎，約略值）
  const ELEV = { RCTP: 106, RCSS: 18, ROAH: 12, RCKH: 31, RCMQ: 663, RCQC: 103, RCBS: 93, RCFN: 143, RCYU: 52, RJAA: 135, RJTT: 21, RJBB: 26, RJOO: 39, RJGG: 15, RJCC: 82, RJFF: 32, ROIG: 102, VHHH: 28, RKSI: 23 };
  const rad = d => d * Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const vec = w => ({ x: Math.sin(rad(w.from)) * w.kt, y: Math.cos(rad(w.from)) * w.kt });
  const unvec = v => ({ from: (Math.atan2(v.x, v.y) * 180 / Math.PI + 360) % 360, kt: Math.hypot(v.x, v.y) });
  const mix = (a, b, k) => unvec({ x: vec(a).x * (1 - k) + vec(b).x * k, y: vec(a).y * (1 - k) + vec(b).y * k });

  // 噴射氣流：季節決定中心緯度與風速（北半球；南半球季節相反），約 36,000 呎最強
  const JET = { winter: [33, 160], spring: [37, 115], summer: [44, 65], autumn: [39, 100] };
  const seasonOf = (month, south) => ['winter', 'spring', 'summer', 'autumn'][Math.floor(((month + (south ? 6 : 0)) % 12) / 3)];
  // j：{ month, mul 當天強弱, shift 中心南北偏移, wave 蛇行相位 }
  function jet(lat, lon, h, j) {
    const [core, peak] = JET[seasonOf(j.month, lat < 0)];
    const centre = core + j.shift + 4 * Math.sin((lon + j.wave) * Math.PI / 45), x = (Math.abs(lat) - centre) / 10;
    const km = h / 1000, prof = km < 11 ? Math.pow(clamp(km / 11, 0, 1), 1.6) : clamp(1 - (km - 11) / 9, 0.35, 1);
    const kt = (12 + peak * j.mul * Math.exp(-x * x)) * prof;
    // 蛇行的波浪讓風向偏南或偏北；熱帶高空是東風
    const tropic = Math.abs(lat) < 16;
    const from = ((tropic ? 90 : 270) - (tropic ? 0 : 18 * Math.cos((lon + j.wave) * Math.PI / 45) * (lat < 0 ? -1 : 1)) + 360) % 360;
    return { from: Math.round(from), kt: tropic ? (8 + 14 * prof) : kt };
  }
  // 大圓沿途的平均順風（節，負的是逆風），預估時間用。a、b 是 {lat, lon}
  function tail(a, b, j, h = 11000) {
    let sum = 0;
    const dLon = ((b.lon - a.lon + 540) % 360) - 180;
    for (let i = 0; i < 10; i++) {
      const k = (i + 0.5) / 10, lat = a.lat + (b.lat - a.lat) * k, lon = a.lon + dLon * k;
      const w = jet(lat, lon, h, j), course = Math.atan2(dLon * Math.cos(lat * Math.PI / 180), b.lat - a.lat);
      sum += w.kt * Math.cos((w.from + 180) * Math.PI / 180 - course);
    }
    return sum / 10;
  }

  // 目的地的地面風與氣壓跟出發地不同；高空有噴射氣流
  function make(kind, depWind, depQnh, month, rnd = Math.random) {
    const calm = kind === 'calm';
    const arr = { from: (Math.round((depWind.from + (calm ? 0 : rnd() * 70 - 35)) / 5) * 5 + 360) % 360, kt: calm ? 3 : Math.max(3, depWind.kt + rnd() * 8 - 4) };
    const j = { month, mul: calm ? 0.25 : 0.75 + rnd() * 0.45, shift: rnd() * 6 - 3, wave: rnd() * 90 };
    const upper = { ...jet(34, 135, 10500, j), j };
    upper.kt = Math.round(upper.kt);
    return { arr, arrQnh: calm ? depQnh : depQnh + Math.round(rnd() * 8 - 4), upper };
  }
  // k：0＝出發地、1＝目的地；h：高度（公尺）
  function wind(dep, arr, upper, k, h, at) {
    if (at && upper.j) upper = jet(at.lat, at.lon, h, upper.j);
    // 即時天氣：取沿途最近那一點的高空風
    else if (at && upper.live && upper.live.length) upper = upper.live.reduce((b, p) => Math.hypot(p.lat - at.lat, p.lon - at.lon) < Math.hypot(b.lat - at.lat, b.lon - at.lon) ? p : b);
    return mix(mix(dep, arr, clamp(k, 0, 1)), upper, clamp((h - 600) / 9000, 0, 1));
  }
  const elevation = icao => ELEV[icao] || 0;
  // 高度表：低空時加上機場標高，停在地面讀到的就是標高
  const indicated = (altFt, icao) => altFt + elevation(icao) * clamp(1 - altFt / 3000, 0, 1);

  const Atmos = { make, wind, mix, jet, tail, elevation, indicated, ELEV };
  g.Atmos = Atmos;
  if (typeof module !== 'undefined') module.exports = Atmos;
})(typeof window !== 'undefined' ? window : globalThis);
