// 重播：每 0.25 秒（模擬時間）記一次自己和附近的班機，飛行中或結束後回看
(function (g) {
  const STEP = 0.25, MAX = 30 * 60 / STEP; // 最多 30 分鐘
  const KEYS = ['e', 'n', 'h', 'flaps', 'spoiler', 'throttle', 'aileron', 'elevator', 'rudder', 'rpm', 'revPos'];
  const lerp = (a, b, k) => a + (b - a) * k;
  const turn = (a, b, k) => a + (((b - a + 540) % 360) - 180) * k;
  const vec = (a, b, k) => {
    const x = lerp(a.x, b.x, k), y = lerp(a.y, b.y, k), z = lerp(a.z, b.z, k), l = Math.hypot(x, y, z) || 1;
    return { x: x / l, y: y / l, z: z / l };
  };

  function create() {
    let frames = [], t = 0, acc = STEP;
    const proxies = new Map(); // 原本的班機物件 → 重播用替身（畫面靠物件認人）

    function record(dt, s, traffic, lights) {
      t += dt; acc += dt;
      if (acc < STEP - 1e-9) return;
      acc = 0;
      const f = { t, onGround: s.onGround, gear: s.gear, reverse: s.reverse, f: { ...s.f }, r: { ...s.r }, u: { ...s.u }, engine: { ...s.engine }, lights: lights ? { ...lights } : null };
      for (const k of KEYS) f[k] = s[k];
      f.traffic = (traffic || []).filter(a => Math.hypot(a.e - s.e, a.n - s.n) < 9000).map(a => [a, a.e, a.n, a.h, a.hdg]);
      frames.push(f);
      if (frames.length > MAX) frames.splice(0, frames.length - MAX);
    }

    // 取某個時間點的畫面；base 是現在的飛機（機型等不變的東西從它拿）
    function at(time, base) {
      let lo = 0, hi = frames.length - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (frames[m].t <= time) lo = m; else hi = m - 1; }
      const a = frames[lo], b = frames[Math.min(lo + 1, frames.length - 1)];
      const k = b.t > a.t ? Math.max(0, Math.min(1, (time - a.t) / (b.t - a.t))) : 0;
      const s = Object.create(base);
      for (const key of ['onGround', 'gear', 'reverse', 'engine', 'flaps', 'spoiler']) s[key] = a[key];
      for (const key of ['e', 'n', 'h', 'throttle', 'aileron', 'elevator', 'rudder', 'rpm', 'revPos']) s[key] = a[key] === undefined ? a[key] : lerp(a[key], b[key], k);
      s.f = vec(a.f, b.f, k); s.r = vec(a.r, b.r, k); s.u = vec(a.u, b.u, k);
      const next = new Map(b.traffic.map(x => [x[0], x]));
      const traffic = a.traffic.map(([ref, e, n, h, hdg]) => {
        let p = proxies.get(ref);
        if (!p) { p = { ...ref }; proxies.set(ref, p); }
        const q = next.get(ref) || [ref, e, n, h, hdg];
        p.e = lerp(e, q[1], k); p.n = lerp(n, q[2], k); p.h = lerp(h, q[3], k); p.hdg = turn(hdg, q[4], k);
        return p;
      });
      return { s, traffic, lights: a.lights };
    }

    return {
      record, at,
      get length() { return frames.length; },
      get from() { return frames.length ? frames[0].t : 0; },
      get to() { return frames.length ? frames[frames.length - 1].t : 0; }
    };
  }

  // 播放控制
  function player(rec) {
    const p = {
      time: rec.from, speed: 1, playing: true,
      tick(dt) { if (!p.playing) return; p.time = Math.min(rec.to, p.time + dt * p.speed); if (p.time >= rec.to) p.playing = false; },
      seek(k) { p.time = rec.from + (rec.to - rec.from) * Math.max(0, Math.min(1, k)); },
      toggle() { if (!p.playing && p.time >= rec.to) p.time = rec.from; p.playing = !p.playing; },
      progress: () => rec.to > rec.from ? (p.time - rec.from) / (rec.to - rec.from) : 1
    };
    return p;
  }

  const Replay = { create, player, STEP };
  g.Replay = Replay;
  if (typeof module !== 'undefined') module.exports = Replay;
})(typeof window !== 'undefined' ? window : globalThis);
