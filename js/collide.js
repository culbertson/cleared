// 地面與空中的碰撞：別的飛機、航廈與機庫、衝出鋪面
(function (g) {
  const Nav = g.Nav || require('./nav.js').Nav;

  // 多邊形內部判定
  function inside(poly, p) {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.n > p.n) !== (b.n > p.n) && p.e < (b.e - a.e) * (p.n - a.n) / (b.n - a.n) + a.e) hit = !hit;
    }
    return hit;
  }
  const cache = new WeakMap(); // 換座標中心後機場物件是新的，快取自然失效
  function field(icao) {
    const ap = Nav.airports[icao];
    if (cache.has(ap)) return cache.get(ap);
    const d = Nav.airports[icao].data, poly = a => (a || []).map(r => (r.pts || r).map(Nav.local));
    const segs = [];
    for (const t of d.taxiways) { const pts = t.pts.map(Nav.local); for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1], pts[i]]); }
    const made = { buildings: [...poly(d.terminals), ...poly(d.hangars)], aprons: poly(d.aprons), segs, stands: Nav.stands(icao) };
    cache.set(ap, made);
    return made;
  }
  const nearStand = (f, p, r) => f.stands.some(s => Nav.dist(p, s) < r || Nav.dist(p, s.join) < r);
  const offLine = (f, p) => Math.min(...f.segs.map(([a, b]) => {
    const dx = b.e - a.e, dy = b.n - a.n, t = Math.max(0, Math.min(1, ((p.e - a.e) * dx + (p.n - a.n) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p.e - a.e - dx * t, p.n - a.n - dy * t);
  }));
  // 有些滑行道本來就從空橋、天橋下方穿過，停機位也常貼著建築，這兩處不算撞上
  function building(icao, p) {
    const f = field(icao);
    return f.buildings.some(b => inside(b, p)) && !nearStand(f, p, 40) && offLine(f, p) > 14;
  }
  function paved(icao, p) {
    if (Nav.onAnyRunway(icao, p, 25)) return true;
    const f = field(icao);
    if (nearStand(f, p, 110) || f.aprons.some(a => inside(a, p))) return true;
    return f.segs.some(([a, b]) => {
      const dx = b.e - a.e, dy = b.n - a.n, t = Math.max(0, Math.min(1, ((p.e - a.e) * dx + (p.n - a.n) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(p.e - a.e - dx * t, p.n - a.n - dy * t) < 45;
    });
  }

  // me：{e, n, h, hdg, gs(公尺/秒), onGround, span, length}；回傳 {crash} 或 {off:true} 或 null
  function check(me, traffic, spanOf, pushing) {
    for (const a of traffic || []) {
      const gap = (me.span + spanOf(a)) * 0.34;
      if (Math.abs(me.h - a.h) < 8 && Math.hypot(me.e - a.e, me.n - a.n) < gap && (!me.onGround || me.gs > 0.5)) return { crash: `與 ${a.cs} 相撞` };
    }
    if (!me.onGround) return null;
    const ap = Nav.nearestAirport(me);
    if (Nav.dist(me, ap.center) > 6000) return null;
    const h = me.hdg * Math.PI / 180, f = { e: Math.sin(h), n: Math.cos(h) };
    if (!pushing && me.gs > 1) {
      const at = (ahead, right) => ({ e: me.e + f.e * ahead + f.n * right, n: me.n + f.n * ahead - f.e * right });
      if (building(ap.icao, me)) return { crash: '撞上建築物' };
      const tips = [at(me.length * 0.45, 0), at(-2, me.span / 2), at(-2, -me.span / 2)];
      // 機身壓在滑行道中線上就不查翼尖（現實中照中線滑是安全的，圖資的建築輪廓有時偏近）
      if (!nearStand(field(ap.icao), me, 60) && offLine(field(ap.icao), me) > 6 && tips.some(p => building(ap.icao, p))) return { crash: '機翼或機鼻撞上建築物' };
    }
    return paved(ap.icao, me) ? null : { off: true };
  }

  const Collide = { check, paved, building, inside };
  g.Collide = Collide;
  if (typeof module !== 'undefined') module.exports = Collide;
})(typeof window !== 'undefined' ? window : globalThis);
