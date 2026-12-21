// 機場空側設施：進場燈（依有沒有儀降）、跑道中線燈、接地區燈、滑行道中線燈、航向台與下滑台、風向袋、機場燈標
(function (g) {
  const Nav = g.Nav;
  const WHITE = [1, 0.95, 0.8], RED = [1, 0.15, 0.1], GREEN = [0.2, 1, 0.3];

  function build(scene, ap, tower) {
    const o = ap.center, d = ap.data, v3 = (e, h, n) => new THREE.Vector3(e, h, -n), P = a => ({ e: a[0], n: a[1] });
    const pts = [], col = [], tcl = [];
    const L = (p, c, y = 0.45) => { pts.push(p.e - o.e, y, -(p.n - o.n)); col.push(c[0], c[1], c[2]); };
    const approach = (ap.icao && Nav.AERO && Nav.AERO.APPROACH && Nav.AERO.APPROACH[ap.icao]) || {};
    const prec = r => !!approach[r.id] || r.len >= 2200; // 沒有程序資料時：2200 公尺以上的跑道視為有儀降
    const grey = new THREE.MeshLambertMaterial({ color: 0xb9bec4 }), white = new THREE.MeshLambertMaterial({ color: 0xeeeeee }), dark = new THREE.MeshLambertMaterial({ color: 0x555a60 });
    const box = (p, w, h, dd, hdg, mat, y = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), mat); m.position.copy(v3(p.e, y + h / 2, p.n)); m.rotation.y = -hdg * Math.PI / 180; scene.add(m); return m; };
    const seen = new Set();
    for (const r of ap.ends) {
      const at = (a, c) => Nav.off(Nav.off(r.thr, r.hdg, a), r.hdg + 90, c);
      const pr = prec(r), len = pr ? 900 : r.len > 1500 ? 420 : r.len > 900 ? 240 : 0;
      // 進場燈：中線每 30 公尺一組，橫排燈
      for (let a = 30; a <= len; a += 30) for (const c of [-1.2, 0, 1.2]) L(at(-a, c), WHITE, 0.8 + a * 0.003);
      const bars = pr ? [[150, 15], [300, 12], [450, 9], [600, 9], [750, 9]] : len >= 420 ? [[150, 12], [300, 9]] : len ? [[150, 9]] : [];
      for (const [a, w] of bars) if (a <= len) for (let c = -w; c <= w; c += 1.8) if (Math.abs(c) > 1.5) L(at(-a, c), WHITE, 0.8 + a * 0.003);
      if (pr) for (let a = 30; a <= 270; a += 30) for (const c of [-9, 9, -10.8, 10.8]) L(at(-a, c), RED, 0.8 + a * 0.003);
      // 跑道頭翼排燈（綠）
      for (let c = 1; c <= 6; c++) for (const side of [-1, 1]) L(at(-0.5, side * (r.width / 2 + c * 1.6)), GREEN);
      // 接地區燈
      if (pr) for (let a = 150; a <= 900; a += 150) for (const side of [-1, 1]) for (let k = 0; k < 3; k++) L(at(a, side * (6 + k * 1.5)), WHITE);
      // 航向台（在對面跑道頭後方）與下滑台
      if (pr && !seen.has(r.id)) {
        seen.add(r.id);
        const far = Nav.off(r.end, r.hdg, 280);
        box(far, 26, 2.4, 0.7, r.hdg + 90, white, 0);
        for (let k = -3; k <= 3; k++) box(Nav.off(far, r.hdg + 90, k * 4), 0.5, 3.4, 0.5, r.hdg, dark, 0);
        const gs = at(300, r.width / 2 + 120);
        box(gs, 1.2, 9, 1.2, r.hdg, white, 0); box(Nav.off(gs, r.hdg + 90, 4), 2.6, 2.2, 3, r.hdg, grey, 0);
      }
    }
    // 跑道中線燈（有儀降的跑道）：末端 900 公尺紅白交錯、最後 300 公尺全紅
    const done = new Set();
    for (const r of ap.ends) {
      if (done.has(r.pair)) continue; done.add(r.pair);
      if (!(prec(r) || ap.ends.some(q => q.pair === r.pair && prec(q)))) continue;
      const at = (a, c) => Nav.off(Nav.off(r.thr, r.hdg, a), r.hdg + 90, c);
      for (let a = 15; a < r.len; a += 30) {
        const rem = Math.min(a, r.len - a);
        L(at(a, 0), rem < 300 ? RED : rem < 900 && Math.floor(a / 30) % 2 ? RED : WHITE, 0.3);
      }
    }
    // 滑行道中線燈（綠）：天黑才亮
    for (const t of d.taxiways) for (let i = 1; i < t.pts.length; i++) {
      const a = P(t.pts[i - 1]), b = P(t.pts[i]), len = Nav.dist(a, b); if (len < 6) continue;
      const hd = Nav.brg(a, b);
      for (let k = 6; k < len; k += 14) { const q = Nav.off(a, hd, k); if (!Nav.onAnyRunway(ap.icao, q, 3)) tcl.push(q.e - o.e, 0.25, -(q.n - o.n)); }
    }
    const mk = (arr, colors, size) => {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      if (colors) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      const m = new THREE.Points(geo, new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: !!colors, color: colors ? 0xffffff : 0x3dff7a, toneMapped: false }));
      m.position.copy(v3(o.e, 0, o.n)); m.frustumCulled = false; scene.add(m); return m;
    };
    const lamps = mk(pts, col, 2.4), taxi = mk(tcl, null, 1.7);
    // 風向袋：每座機場兩支
    const socks = [], seenP = new Set();
    for (const r of ap.ends) {
      if (seenP.has(r.pair)) continue; seenP.add(r.pair);
      for (const [a, side] of [[260, 1], [r.len - 260, -1]]) {
        const p = Nav.off(Nav.off(r.thr, r.hdg, a), r.hdg + 90, side * (r.width / 2 + 38));
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 7, 6), white); pole.position.copy(v3(p.e, 3.5, p.n)); scene.add(pole);
        const sock = new THREE.Group(); sock.position.copy(v3(p.e, 7, p.n));
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 3.6, 8, 1, true), new THREE.MeshLambertMaterial({ color: 0xff7a1a, side: THREE.DoubleSide }));
        cone.rotation.z = -Math.PI / 2; cone.position.x = 1.8; sock.add(cone); scene.add(sock); socks.push(sock);
        if (socks.length >= 2) break;
      }
      if (socks.length >= 2) break;
    }
    // 機場燈標（塔台上，綠白交替）
    const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false }));
    beacon.scale.set(6, 6, 1); if (tower) beacon.position.copy(tower).add(new THREE.Vector3(0, 9, 0)); scene.add(beacon);
    const near = Math.hypot;
    return {
      update(s, env, t, wind) {
        const dim = !!(env && env.dim), close = near(s.e - o.e, s.n - o.n) < 3500;
        lamps.visible = dim || close; lamps.material.size = env && env.night ? 3.2 : 2.2;
        taxi.visible = dim; taxi.material.size = env && env.night ? 1.6 : 1.4;
        beacon.visible = dim && Math.floor(t * 0.9) % 2 === 0 ? true : false;
        if (beacon.visible) beacon.material.color.setHex(Math.floor(t * 0.45) % 2 ? 0x37ff7a : 0xffffff);
        if (wind) { const th = (90 - (wind.from + 180)) * Math.PI / 180; for (const k of socks) k.rotation.y += ((((th - k.rotation.y + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI) * 0.1; }
      }
    };
  }
  g.Airside = { build };
  if (typeof module !== 'undefined') module.exports = g.Airside;
})(typeof window !== 'undefined' ? window : globalThis);
