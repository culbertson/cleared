// 畫面上的標籤（跑道、航點、其他飛機）和停靠時的引導員小視窗
(function (g) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const NM = 1852;

  function tag(x, p, text, bg, fg, sub) {
    x.font = '600 11px system-ui, sans-serif';
    const w = Math.max(x.measureText(text).width, sub ? x.measureText(sub).width : 0) + 10, h = sub ? 27 : 15;
    const px = Math.round(p.x - w / 2), py = Math.round(p.y - h - 6);
    x.fillStyle = bg; x.fillRect(px, py, w, h);
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text, p.x, py + 8); if (sub) x.fillText(sub, p.x, py + 20);
    x.beginPath(); x.moveTo(p.x - 3, py + h); x.lineTo(p.x + 3, py + h); x.lineTo(p.x, py + h + 5); x.fillStyle = bg; x.fill();
  }

  function labels(x, W, H, d) {
    const { G, r, world } = d, s = G.s;
    const show = p => p && p.x > 20 && p.x < W - 20 && p.y > 30 && p.y < H - 50 && !(p.x < 210 && p.y < 195) && !(p.x > W - 100);
    if (G.ui.wp) {
      // 跑道牌：起飛或目的地的使用跑道
      const ends = [];
      const add = (icao, rwy) => { if (!icao || !rwy) return; const e = Nav.runway(icao, rwy); if (e && e.thr) ends.push({ e, id: rwy }); };
      add(G.o.dep, G.atc.depRwy); add(G.o.arr, G.atc.arrRwy);
      for (const { e, id } of ends) {
        const t = e.thr, dist = Nav.dist(s, t);
        if (dist > 25 * NM) continue;
        const p = world.project(t.e, Math.max(0, Nav.heightAt(t.e, t.n)) + 6, t.n);
        if (show(p)) tag(x, p, 'RW' + id, '#ffd23f', '#111', dist > 1500 ? (dist / NM).toFixed(1) + ' NM' : '');
      }
      // 航點：下幾個
      const plan = G.atc.nav && G.atc.nav.plan || [], next = G.atc.nav && G.atc.nav.wp || 0;
      if (!s.onGround) for (let i = next; i < Math.min(plan.length, next + 3); i++) {
        const w = plan[i]; if (!w || w.e === undefined || w.type) continue;
        const dist = Nav.dist(s, w); if (dist > 60 * NM) continue;
        const alt = w.alt ? w.alt / 3.28084 : s.h, p = world.project(w.e, alt, w.n);
        if (show(p)) tag(x, p, w.name, '#d13ad1', '#fff', 'DE ' + Math.round(dist / NM).toLocaleString());
      }
    }
    if (G.ui.ac) {
      for (const a of G.atc.traffic || []) {
        const dist = Nav.dist(s, a); if (dist > 12 * NM || !(a.h >= 0)) continue;
        const p = world.project(a.e, Math.max(0, Nav.heightAt(a.e, a.n)) + a.h + 8, a.n);
        if (show(p)) tag(x, p, a.cs, 'rgba(20,28,38,.78)', '#e8f0f6', `${a.model || ''} ${(dist / NM).toFixed(1)}NM`.trim());
      }
    }
  }

  // ---- 停靠時左上角的引導員 ----
  function marshaller(x, d) {
    const { G } = d, s = G.s, atc = G.atc;
    const st = atc.arrStand;
    if (!G.jet || !s.onGround || !st || !['vacated', 'taxiin', 'done'].includes(atc.stage)) return;
    const dist = Math.hypot(st.e - s.e, st.n - s.n), gs = Math.hypot(s.v.x, s.v.y);
    if (dist > 130 || (atc.stage === 'done' && gs < 0.3)) return;
    const nose = Airfield.geom(G.o.plane).noseAhead, hdg = Flight.attitude(s).hdg * Math.PI / 180;
    const de = st.e - s.e, dn = st.n - s.n;
    const along = de * Math.sin(hdg) + dn * Math.cos(hdg), side = de * Math.cos(hdg) - dn * Math.sin(hdg); // side>0：停機點在右邊
    const togo = along;
    const X = 6, Y = 6, w = 150, h = 108;
    x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip();
    x.fillStyle = '#4f5b66'; x.fillRect(X, Y, w, h);
    x.fillStyle = '#8fb6d6'; x.fillRect(X, Y, w, 36);
    x.fillStyle = '#c8ced4'; x.fillRect(X, Y + 22, w, 18);
    x.strokeStyle = '#ffd23f'; x.lineWidth = 2; x.beginPath(); x.moveTo(X + w / 2, Y + h); x.lineTo(X + w / 2, Y + 40); x.stroke();
    // 引導員手勢
    const cmd = togo < 1.5 && togo > -2 ? 'stop' : togo <= -2 ? 'back' : side > 2 ? 'right' : side < -2 ? 'left' : togo < 12 ? 'slow' : 'ahead';
    const cx = X + w / 2, cy = Y + 62, t = performance.now() / 1000, sw = Math.sin(t * (cmd === 'slow' ? 2 : 5));
    x.strokeStyle = '#1b222a'; x.lineWidth = 6; x.lineCap = 'round';
    x.beginPath(); x.moveTo(cx - 6, cy + 34); x.lineTo(cx - 4, cy + 14); x.moveTo(cx + 6, cy + 34); x.lineTo(cx + 4, cy + 14); x.stroke();
    x.fillStyle = '#ff8a1f'; x.fillRect(cx - 9, cy - 8, 18, 24);
    x.fillStyle = '#e8d2b6'; x.beginPath(); x.arc(cx, cy - 15, 7, 0, 7); x.fill();
    const arm = (sgn, ang) => {
      const sx = cx + sgn * 8, sy = cy - 5, ex = sx + sgn * Math.cos(ang) * 17, ey = sy - Math.sin(ang) * 17;
      x.strokeStyle = '#ff8a1f'; x.lineWidth = 5; x.beginPath(); x.moveTo(sx, sy); x.lineTo(ex, ey); x.stroke();
      x.strokeStyle = '#ff3b1f'; x.lineWidth = 3; x.beginPath(); x.moveTo(ex, ey); x.lineTo(ex + sgn * Math.cos(ang) * 11, ey - Math.sin(ang) * 11); x.stroke();
    };
    if (cmd === 'stop') { arm(-1, 1.25); arm(1, 1.25); }
    else if (cmd === 'back') { arm(-1, -0.6 + sw * 0.5); arm(1, -0.6 + sw * 0.5); }
    else if (cmd === 'right') { arm(-1, 0.6 + sw * 0.7); arm(1, 0); }
    else if (cmd === 'left') { arm(1, 0.6 + sw * 0.7); arm(-1, 0); }
    else { arm(-1, 0.9 + sw * 0.5); arm(1, 0.9 + sw * 0.5); }
    const TEXT = { stop: '停！', back: '後退', right: '右轉一點', left: '左轉一點', slow: '慢慢前進', ahead: '直行' };
    x.fillStyle = 'rgba(8,10,13,.7)'; x.fillRect(X, Y + h - 17, w, 17);
    x.fillStyle = cmd === 'stop' ? '#ff6b5c' : '#4dffb4'; x.font = '700 11px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(`${TEXT[cmd]}　${togo > 0 ? Math.round(togo) : 0} m`, cx, Y + h - 8);
    x.restore();
    x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 1; x.strokeRect(X + .5, Y + .5, w, h);
    return true;
  }

  let had = false;
  // 駕駛艙看出去的擋風玻璃雨滴，雨刷刷過就清掉
  const drops = []; let wipe = 0;
  function rain(x, W, H, d) {
    const { G } = d, s = G.s, dt = Math.min(d.dt || 0.016, 0.05);
    if (G.env.sky !== 'rain' || d.G.view !== 'cockpit' || s.h > 1600) { drops.length = 0; return; }
    const speed = Math.hypot(s.v.x, s.v.y), glass = H * 0.46, on = G.sw && G.sw.wipers;
    for (let i = 0; i < 3 && drops.length < 220; i++) drops.push({ x: Math.random() * W, y: Math.random() * glass, r: 1 + Math.random() * 2.6, age: 0 });
    // 速度快時雨滴被氣流往上吹
    for (const p of drops) { p.age += dt; const k = speed / 90; p.y -= k * (40 + p.r * 30) * dt; p.x += (p.x - W / 2) / W * k * 120 * dt; }
    const arms = [W * 0.27, W * 0.73], pivot = H * 0.56, len = H * 0.5;
    if (on) wipe += dt * 3.6;
    const angle = -Math.PI / 2 + Math.sin(wipe) * 1.05;
    for (let i = drops.length - 1; i >= 0; i--) {
      const p = drops[i];
      let gone = p.y < 0 || p.x < 0 || p.x > W || p.age > 9;
      if (on) for (const ax of arms) {
        const dx = p.x - ax, dy = p.y - pivot, r = Math.hypot(dx, dy);
        if (r > len * 0.25 && r < len && Math.abs(Math.atan2(dy, dx) - angle) < 0.16) gone = true;
      }
      if (gone) drops.splice(i, 1);
    }
    x.save();
    for (const p of drops) {
      x.fillStyle = 'rgba(200,220,240,.28)'; x.beginPath(); x.ellipse(p.x, p.y, p.r, p.r * (1 + speed / 110), 0, 0, 7); x.fill();
      x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(p.x - p.r * 0.4, p.y - p.r * 0.6, 1, 1);
    }
    if (on) {
      x.strokeStyle = 'rgba(14,16,20,.85)'; x.lineWidth = 4; x.lineCap = 'round';
      for (const ax of arms) { x.beginPath(); x.moveTo(ax + Math.cos(angle) * len * 0.25, pivot + Math.sin(angle) * len * 0.25); x.lineTo(ax + Math.cos(angle) * len, pivot + Math.sin(angle) * len); x.stroke(); }
    }
    x.restore();
  }

  function draw(x, W, H, d) {
    const view = d.G.view;
    rain(x, W, H, d);
    if (view !== 'cockpit' && view !== 'walk') labels(x, W, H, d);
    const on = !!marshaller(x, d);
    if (on !== had) { had = on; document.getElementById('game').classList.toggle('marsh', on); }
  }

  g.Overlay = { draw };
})(window);
