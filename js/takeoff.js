// 起飛與落地性能：用跟飛行模型同一套推力、阻力、煞車數字，算出這架飛機、這個重量、
// 這條跑道、今天天氣下需要多長。定義照 FAA Pilot's Handbook 第 11 章：
//   全發起飛距離（到 35 呎）× 1.15、加速停止距離、單發繼續起飛距離，三者取最長。
// 落地照航空公司簽派規定：實際距離 ÷ 0.6，濕跑道再 × 1.15。
(function (g) {
  const Flight = g.Flight || require('./flight.js');
  const Gv = 9.81, KT = 1.94384, dt = 0.05;

  // 氣壓（QNH）與氣溫對空氣密度的影響。air 給氣動力、thr 給引擎（渦扇在 ISA+15 以內推力不打折）
  function density(o = {}) {
    const elev = o.elev || 0, std = 288.15 - 0.0065 * elev, rho = 1.225 * Math.pow(std / 288.15, 4.2559) * ((o.qnh || 1013.25) / 1013.25);
    const dev = o.oat === undefined ? 0 : o.oat + 273.15 - std;
    return { air: rho * std / (std + dev), thr: rho * std / (std + Math.max(0, dev - 15)), dev };
  }

  // 全部引擎（或少一具）在某空速的推力
  function thrust(T, V, d, out, idle) {
    const E = T.engine, n = (T.quad ? 4 : 2) - (out ? 1 : 0), p = idle ? 0 : 1;
    if (E.kind === 'fan') {
      const m = Math.min(V / 340, 0.9), lapse = Math.pow(d.thr / 1.225, 0.8) * (1 - 0.75 * m + 0.45 * m * m);
      return E.thrust * lapse * (0.05 + 0.95 * p) * n;
    }
    const P = E.power * Math.min(1, Math.pow(d.thr / 1.225, 0.75) * 1.12) * (0.04 + 0.96 * p);
    return Math.min(E.static * (0.06 + 0.94 * p), P * E.eff / Math.max(V, 20)) * n;
  }

  // 地面姿態的升力與阻力
  function aero(T, fi, air, d, alpha, gear, agl = 0) {
    const CL = Math.min(T.CL0 + T.CLa * alpha, T.CL0 + T.CLa * 0.26) + T.dCL[fi];
    const CD = T.CD0 + T.K * CL * CL * Flight.groundEffect(T, agl) + T.dCD[fi] + (gear && T.jet ? 0.018 : 0);
    const q = 0.5 * d.air * air * air * T.S;
    return { L: q * CL, D: q * CD };
  }

  const vrOf = (T, mass) => Math.round(T.vrRef * Math.sqrt(mass / T.vrMass));
  const vappOf = (T, mass) => Math.max(T.flapMin[T.flaps.length - 1] + 5, Math.round(T.vappRef * Math.sqrt(mass / T.mlw)));

  // 一次起飛：fail = 引擎在幾節失效（null 不失效）。回傳滑到 35 呎的水平距離
  function goRun(T, c, fail) {
    const { d, mass, fi, head, slope } = c, vr = vrOf(T, mass) / KT, W = mass * Gv;
    let v = 0, x = 0, h = 0, gam = 0, tr = 0, dead = false, t = 0;
    while (h < 10.7 && t < 200) {
      t += dt;
      const air = Math.max(0, v + head);
      if (fail !== null && !dead && air >= fail / KT) dead = true;
      const rot = air >= vr || tr > 0;
      if (rot) tr += dt;
      // 抬頭約每秒 3 度
      const alpha = rot ? Math.min(tr * 0.052, 0.17) : 0;
      const f = aero(T, fi, air, d, alpha, true), windmill = dead ? 0.5 * d.air * air * air * T.S * 0.004 : 0;
      if (h <= 0 && f.L < W) {
        const N = Math.max(0, W - f.L), F = thrust(T, air, d, dead) - f.D - windmill;
        v = Math.max(0, v + (F - 0.018 * N - W * slope) / mass * dt); x += v * dt;
        if (dead && F < 0.018 * N && v < 1) return Infinity;
      } else {
        // 離地後：飛行員只拉到撐得住重量（升力＝重量），多的推力拿來爬升和加速
        const q = 0.5 * d.air * air * air * T.S, CL = W * 1.05 / q, fa = T.K * CL * CL * Flight.groundEffect(T, h) + T.CD0 + T.dCD[fi] + (T.jet ? 0.018 : 0);
        const F = thrust(T, air, d, dead) - q * fa - windmill;
        const gMax = Math.max(0.004, F / W - 0.005);
        gam = Math.min(gMax, gam + Gv * 0.08 / Math.max(v, 30) * dt);
        v += (F / mass - Gv * Math.sin(gam)) * dt;
        x += v * Math.cos(gam) * dt; h += v * Math.sin(gam) * dt;
      }
    }
    return h < 10.7 ? Infinity : x;
  }

  // 中斷起飛：加速到 v1 失效一具，1 秒反應加 1 秒收油門，之後只用煞車和擾流板（不算反推）
  function stopRun(T, c, v1) {
    const { d, mass, fi, head, slope, wet } = c, W = mass * Gv;
    let v = 0, x = 0, t = 0, since = 0, dead = false;
    while (t < 200) {
      t += dt;
      const air = Math.max(0, v + head);
      if (!dead && air >= v1 / KT) dead = true;
      if (dead) since += dt;
      const braking = since > 2, f = aero(T, fi, air, d, 0, true);
      if (braking) { f.L *= 0.25; f.D += 0.5 * d.air * air * air * T.S * 0.08; }
      const N = Math.max(0, W - f.L);
      const push = braking ? thrust(T, air, d, true, true) : thrust(T, air, d, since > 1);
      const mu = braking ? (T.jet ? 0.32 : 0.4) * (wet ? 0.75 : 1) : 0.018;
      v += (push - f.D - mu * N - W * slope) / mass * dt;
      if (v <= 0) break;
      x += v * dt;
    }
    return x;
  }

  function conditions(T, o) {
    const mass = o.mass || T.mtow, last = T.flaps.length - 1;
    // 起飛襟翼：第一段或第二段
    const fi = o.fi !== undefined ? o.fi : Math.min(o.flaps !== undefined ? Math.max(0, T.flaps.indexOf(o.flaps)) : 1, last);
    return { mass, fi: fi || 1, d: density(o), head: (o.head || 0) / KT, slope: (o.slope || 0) / 100, wet: !!o.wet };
  }

  function takeoff(type, o = {}) {
    const T = Flight.TYPES[type], c = conditions(T, o), vr = vrOf(T, c.mass);
    const all = goRun(T, c, null);
    // 平衡場長：找出「停得下來」和「飛得出去」一樣長的 V1
    let lo = vr * 0.6, hi = vr;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (stopRun(T, c, mid) > goRun(T, c, mid)) hi = mid; else lo = mid;
    }
    const v1 = Math.floor(lo), asd = stopRun(T, c, v1), agd = goRun(T, c, v1);
    const list = [['全發起飛 ×1.15', all * 1.15], ['加速停止', asd], ['單發繼續起飛', agd]];
    const worst = list.reduce((a, b) => (b[1] > a[1] ? b : a));
    return { v1, vr, v2: vr + 6, all: Math.round(all), asd: Math.round(asd), agd: Math.round(agd), required: Math.round(worst[1]), limit: worst[0], mass: c.mass, flaps: T.flapNames[c.fi] };
  }

  // 兩種起飛襟翼都算一次，取需要跑道比較短的那個
  function best(type, o = {}) {
    return [1, 2].filter(i => i < Flight.TYPES[type].flaps.length).map(fi => ({ ...takeoff(type, { ...o, fi }), fi })).reduce((a, b) => (b.required < a.required ? b : a));
  }

  function landing(type, o = {}) {
    const T = Flight.TYPES[type], mass = o.mass || T.mlw, d = density(o), head = (o.head || 0) / KT, W = mass * Gv, last = T.flaps.length - 1;
    const vapp = vappOf(T, mass), ias = vapp / KT, tas = ias * Math.sqrt(1.225 / d.air);
    // 50 呎進跑道、3 度下滑，拉平後約 1 秒觸地
    const air = 15.2 / Math.tan(3 * Math.PI / 180) * Math.max(0.5, (tas - head) / tas) + Math.max(0, tas - 2 - head);
    let v = tas - 3 - head, x = 0, t = 0;
    while (v > 0 && t < 120) {
      t += dt;
      const a = Math.max(0, v + head), f = aero(T, last, a, d, t < 1 ? 0.05 : 0, true);
      const braking = t > 1;
      if (braking) { f.L *= 0.25; f.D += 0.5 * d.air * a * a * T.S * 0.08; }
      const N = Math.max(0, W - f.L), mu = braking ? (T.jet ? 0.32 : 0.4) * (o.wet ? 0.75 : 1) : 0.018;
      v += (thrust(T, a, d, false, true) * (T.jet ? 1 : 0) - f.D - mu * N) / mass * dt;
      x += Math.max(0, v) * dt;
    }
    const actual = air + x;
    return { vapp, actual: Math.round(actual), required: Math.round(actual / 0.6 * (o.wet ? 1.15 : 1)), mass };
  }

  // 這條跑道今天最多能用多重起飛（公斤）
  function maxWeight(type, length, o = {}) {
    const T = Flight.TYPES[type];
    if (best(type, { ...o, mass: T.mtow }).required <= length) return T.mtow;
    let lo = T.zfw * 0.8, hi = T.mtow;
    for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (best(type, { ...o, mass: m }).required <= length) lo = m; else hi = m; }
    return Math.floor(lo / 100) * 100;
  }

  // 某條跑道、某天氣下的條件（跑道物件來自 Nav.runway）
  const forRunway = (rwy, wx, wet) => ({ head: wx.wind.kt * Math.cos((wx.wind.from - rwy.hdg) * Math.PI / 180), oat: wx.oat, qnh: wx.qnh, wet, elev: 0 });

  const Takeoff = { takeoff, best, landing, maxWeight, density, forRunway };
  g.Takeoff = Takeoff;
  if (typeof module !== 'undefined') module.exports = Takeoff;
})(typeof window !== 'undefined' ? window : globalThis);
