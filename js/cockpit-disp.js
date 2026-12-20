// 駕駛艙裡各種螢幕與面板的畫法。版面依各機型公開照片的配置自己畫，不使用原廠圖面。
// 每個函式畫在自己的畫布座標裡；要拼成大螢幕就用 sub() 平移縮放。
(function (g) {
  const R = Math.PI / 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const h3 = h => String(Math.round(h) % 360 || 360).padStart(3, '0');
  const ln = (x, a, b, c, d) => { x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); };
  function txt(x, t, px, py, size = 14, color = '#fff', align = 'center', weight = 600) {
    x.font = `${weight} ${size}px ui-monospace, Menlo, Consolas, monospace`; x.textAlign = align; x.textBaseline = 'middle'; x.fillStyle = color; x.fillText(t, px, py);
  }
  const poly = (x, pts, color) => { x.fillStyle = color; x.beginPath(); pts.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); x.fill(); };
  const rect = (x, a, b, w, h, color) => { x.fillStyle = color; x.fillRect(a, b, w, h); };
  const frame = (x, a, b, w, h, color = '#59636f', lw = 2) => { x.strokeStyle = color; x.lineWidth = lw; x.strokeRect(a, b, w, h); };
  const dot = (x, a, b, r, color) => { x.fillStyle = color; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); };
  const sub = (x, px, py, k, fn) => { x.save(); x.translate(px, py); x.scale(k, k); fn(); x.restore(); };
  const BG = '#05070a', GREEN = '#2bff6a', CYAN = '#21d4ff', AMBER = '#ffb100', RED = '#ff3b30', MAG = '#ff54e0', GREY = '#cfd5dd';
  const PAL = {
    airbus: { fam: 'airbus', nav: GREEN, sel: CYAN, mag: MAG, sym: '#ffdc00' },
    boeing: { fam: 'boeing', nav: MAG, sel: MAG, mag: MAG, sym: '#ffffff' },
    atr: { fam: 'atr', nav: GREEN, sel: CYAN, mag: MAG, sym: '#ffdc00' }
  };

  // ---------------- 主要飛行顯示 ----------------
  function attitude(x, d, P, cx, cy) {
    const k = 4.2, airbus = P.fam === 'airbus';
    x.save(); x.beginPath();
    if (airbus) { x.moveTo(68, 108); x.quadraticCurveTo(150, 46, 232, 108); x.lineTo(232, 222); x.quadraticCurveTo(150, 284, 68, 222); x.closePath(); }
    else x.rect(70, 72, 160, 182);
    x.clip();
    x.translate(cx, cy); x.rotate(-d.bank * R);
    const off = d.pitch * k;
    rect(x, -260, -600 + off, 520, 600, '#1f8fe0'); rect(x, -260, off, 520, 600, '#8a5424');
    x.strokeStyle = '#fff'; x.lineWidth = 2; ln(x, -260, off, 260, off);
    x.lineWidth = 1.5;
    for (let p = -30; p <= 30; p += 2.5) {
      if (!p) continue;
      const y = off - p * k; if (Math.abs(y) > 90) continue;
      const w = p % 10 === 0 ? 34 : p % 5 === 0 ? 18 : 8;
      ln(x, -w, y, w, y);
      if (p % 10 === 0) { txt(x, Math.abs(p), -w - 12, y, 12); txt(x, Math.abs(p), w + 12, y, 12); }
    }
    x.restore();
    x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.beginPath(); x.arc(cx, cy, 86, -135 * R, -45 * R); x.stroke();
    for (const a of [-45, -30, -20, -10, 0, 10, 20, 30, 45]) ln(x, cx + Math.sin(a * R) * 86, cy - Math.cos(a * R) * 86, cx + Math.sin(a * R) * (a % 30 ? 92 : 96), cy - Math.cos(a * R) * (a % 30 ? 92 : 96));
    x.save(); x.translate(cx, cy); x.rotate(clamp(d.bank, -55, 55) * R); poly(x, [[0, -85], [-7, -73], [7, -73]], airbus ? P.sym : '#fff'); rect(x, -7, -72, 14, 3, airbus ? P.sym : '#fff'); x.restore();
    // 飛機符號
    if (P.fam === 'boeing') {
      const bar = pts => { poly(x, pts, '#000'); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); };
      bar([[cx - 62, cy - 3], [cx - 24, cy - 3], [cx - 24, cy + 12], [cx - 30, cy + 12], [cx - 30, cy + 3], [cx - 62, cy + 3]]);
      bar([[cx + 62, cy - 3], [cx + 24, cy - 3], [cx + 24, cy + 12], [cx + 30, cy + 12], [cx + 30, cy + 3], [cx + 62, cy + 3]]);
      frame(x, cx - 4, cy - 4, 8, 8, '#fff', 2);
    } else {
      x.lineWidth = 5; x.strokeStyle = P.sym;
      ln(x, cx - 56, cy, cx - 24, cy); ln(x, cx - 24, cy, cx - 24, cy + 9); ln(x, cx + 56, cy, cx + 24, cy); ln(x, cx + 24, cy, cx + 24, cy + 9);
      rect(x, cx - 3, cy - 3, 6, 6, P.sym);
    }
    // 飛行指引
    if (d.fd) {
      const fy = cy - clamp(d.fd.pitch - d.pitch, -12, 12) * k, fx = cx + clamp(d.fd.bank - d.bank, -20, 20) * 2.2;
      x.strokeStyle = airbus ? GREEN : MAG; x.lineWidth = 3; ln(x, cx - 46, fy, cx + 46, fy); ln(x, fx, cy - 46, fx, cy + 46);
    }
    // 空巴在地面顯示側桿指令（白色小十字與最大行程角框）
    if (airbus && d.onGround && d.eng[0]) {
      x.strokeStyle = '#fff'; x.lineWidth = 1.5;
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) { ln(x, cx + sx * 46, cy + sy * 46, cx + sx * 36, cy + sy * 46); ln(x, cx + sx * 46, cy + sy * 46, cx + sx * 46, cy + sy * 36); }
      const px = cx + clamp(d.aileron, -1, 1) * 42, py = cy + clamp(d.elevator, -1, 1) * 42;
      x.lineWidth = 2; ln(x, px - 7, py, px + 7, py); ln(x, px, py - 7, px, py + 7);
    }
  }
  function tapes(x, d, P, cx, cy) {
    const airbus = P.fam === 'airbus';
    rect(x, 8, 72, 50, 186, '#3a4350');
    x.save(); x.beginPath(); x.rect(8, 72, 70, 186); x.clip();
    const sk = 2.1;
    x.lineWidth = 1.5; x.strokeStyle = '#fff';
    for (let v = Math.max(30, Math.floor((d.ias - 45) / 10) * 10); v <= d.ias + 50; v += 10) { const y = cy - (v - d.ias) * sk; x.strokeStyle = '#fff'; ln(x, 48, y, 58, y); if (v % 20 === 0) txt(x, v, 44, y, 13, '#fff', 'right'); }
    if (d.vmax) rect(x, 58, cy - 200 - (d.vmax - d.ias) * sk, 6, 200, '#e0241b');
    if (d.vmin) rect(x, 58, cy - (d.vmin - d.ias) * sk, 6, 200, AMBER);
    if (d.vr && d.onGround) { const y = cy - (d.vr - d.ias) * sk; x.strokeStyle = airbus ? CYAN : GREEN; x.lineWidth = 2; ln(x, 46, y, 66, y); txt(x, airbus ? '1' : 'VR', 72, y, 11, airbus ? CYAN : GREEN); }
    x.restore();
    if (d.tgtSpd) { const y = clamp(cy - (d.tgtSpd - d.ias) * sk, 72, 258); poly(x, [[58, y], [72, y - 7], [72, y + 7]], P.sel); txt(x, d.tgtSpd, 34, 62, 15, P.sel); }
    if (airbus) { rect(x, 8, cy - 1, 62, 2, P.sym); }
    else { poly(x, [[2, cy - 15], [46, cy - 15], [46, cy - 7], [58, cy], [46, cy + 7], [46, cy + 15], [2, cy + 15]], '#000'); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); txt(x, Math.max(30, Math.round(d.ias)), 25, cy + 1, 19); }
    if (airbus) { rect(x, 8, cy - 13, 42, 26, '#000'); txt(x, Math.max(30, Math.round(d.ias)), 29, cy + 1, 18, '#fff'); }
    if (d.mach > 0.45) txt(x, '.' + Math.round(d.mach * 1000).toString().padStart(3, '0'), 31, 270, 14);
    // 高度
    rect(x, 244, 72, 52, 186, '#3a4350');
    x.save(); x.beginPath(); x.rect(236, 72, 70, 186); x.clip();
    const ak = 0.24;
    x.lineWidth = 1.5;
    for (let v = Math.floor((d.alt - 420) / 100) * 100; v <= d.alt + 450; v += 100) { const y = cy - (v - d.alt) * ak; x.strokeStyle = '#fff'; ln(x, 244, y, 250, y); if (v % 200 === 0) txt(x, v >= 0 ? String(Math.round(v / 100)).padStart(3, '0') : v, 254, y, 12, '#fff', 'left'); }
    x.restore();
    if (d.tgtAlt !== null) { const y = clamp(cy - (d.tgtAlt - d.alt) * ak, 72, 258); x.strokeStyle = P.sel; x.lineWidth = 2.5; ln(x, 244, y - 9, 252, y - 9); ln(x, 244, y - 9, 244, y + 9); ln(x, 244, y + 9, 252, y + 9); txt(x, d.tgtAlt >= 18000 ? 'FL' + Math.round(d.tgtAlt / 100) : d.tgtAlt, 270, 62, 15, P.sel); }
    rect(x, 240, cy - 14, 66, 28, '#000'); frame(x, 240, cy - 14, 66, 28, airbus ? P.sym : '#fff');
    txt(x, Math.round(d.alt / 20) * 20, 273, cy + 1, 18, airbus ? GREEN : '#fff');
    txt(x, d.std ? 'STD' : (airbus ? 'QNH ' : '') + d.qnh + (airbus ? '' : ' HPA'), 270, 270, 12, airbus ? CYAN : GREEN);
    // 升降率
    rect(x, 306, 96, 12, 138, '#2a313b');
    const vy = clamp(d.vs / 3000, -1, 1) * 66;
    x.strokeStyle = airbus ? GREEN : '#fff'; x.lineWidth = 3; ln(x, 318, cy, 306, cy - vy);
    if (Math.abs(d.vs) > 200) txt(x, Math.round(Math.abs(d.vs) / 100), 310, d.vs > 0 ? 86 : 244, 12, airbus ? GREEN : '#fff');
  }
  function headingTape(x, d, P, cx) {
    rect(x, 68, 284, 164, 36, '#3a4350');
    x.save(); x.beginPath(); x.rect(68, 284, 164, 36); x.clip();
    x.strokeStyle = '#fff'; x.lineWidth = 1.5;
    for (let a = 0; a < 360; a += 5) {
      const rel = ((a - d.hdg + 540) % 360) - 180; if (Math.abs(rel) > 28) continue;
      const px = cx + rel * 3.2; ln(x, px, 284, px, a % 10 ? 289 : 293);
      if (a % 10 === 0) txt(x, a / 10, px, 305, a % 30 ? 11 : 14);
    }
    x.restore();
    const mark = (a, color) => { const px = cx + clamp(((a - d.hdg + 540) % 360) - 180, -26, 26) * 3.2; poly(x, [[px, 284], [px - 6, 275], [px + 6, 275]], color); };
    if (d.bug !== null) mark(d.bug, P.sel);
    mark(d.track, GREEN);
    x.strokeStyle = P.sym; x.lineWidth = 3; ln(x, cx, 276, cx, 298);
  }
  function headingRose(x, d, P, cx) {
    const cy = 372, r = 100;
    x.save(); x.beginPath(); x.rect(40, 262, 240, 58); x.clip();
    dot(x, cx, cy, r, '#262d36');
    x.strokeStyle = '#fff'; x.lineWidth = 1.5;
    for (let a = 0; a < 360; a += 5) {
      const rel = (((a - d.hdg + 540) % 360) - 180) * R, s = Math.sin(rel), c = -Math.cos(rel), l = a % 10 ? 5 : 9;
      ln(x, cx + s * r, cy + c * r, cx + s * (r - l), cy + c * (r - l));
      if (a % 30 === 0) txt(x, a / 10, cx + s * (r - 19), cy + c * (r - 19), 13);
    }
    x.restore();
    const mark = (a, color) => { const rel = clamp(((a - d.hdg + 540) % 360) - 180, -40, 40) * R, s = Math.sin(rel), c = -Math.cos(rel); poly(x, [[cx + s * r, cy + c * r], [cx + s * (r + 9) + c * 6, cy + c * (r + 9) - s * 6], [cx + s * (r + 9) - c * 6, cy + c * (r + 9) + s * 6]], color); };
    if (d.bug !== null) mark(d.bug, P.sel);
    poly(x, [[cx, cy - r], [cx - 7, cy - r - 11], [cx + 7, cy - r - 11]], '#fff');
    txt(x, h3(d.hdg), cx + 62, 272, 13, '#fff'); txt(x, 'MAG', cx + 62, 286, 10, GREEN);
  }
  function fma(x, d, P) {
    const m = d.modes;
    rect(x, 0, 0, 320, 46, '#0b0f14'); x.strokeStyle = '#59636f'; x.lineWidth = 1;
    if (P.fam === 'airbus') {
      // 五欄：推力｜垂直｜水平｜進場能力｜自動駕駛狀態
      for (const px of [64, 128, 192, 256]) ln(x, px, 2, px, 44);
      txt(x, m.thr, 32, 13, 12, m.thr === 'MAN TOGA' ? '#fff' : GREEN); txt(x, m.vert, 96, 13, 12, GREEN); txt(x, m.lat, 160, 13, 12, GREEN);
      txt(x, m.vert2, 96, 31, 11, CYAN);
      if (d.apMode === 'APP') { txt(x, 'CAT 3', 224, 13, 12); txt(x, m.ap ? 'DUAL' : 'SINGLE', 224, 31, 11); }
      txt(x, m.ap ? 'AP1' : '', 288, 9, 11); txt(x, '1 FD 2', 288, 23, 11); txt(x, m.athr ? 'A/THR' : '', 288, 37, 11);
    } else {
      // 波音：自動油門｜橫向｜縱向，狀態寫在下面一行
      for (const px of [107, 214]) ln(x, px, 2, px, 34);
      txt(x, m.thr, 53, 18, 13, GREEN); txt(x, m.lat, 160, 18, 13, GREEN); txt(x, m.vert, 267, 18, 13, GREEN);
      txt(x, m.vert2, 267, 31, 10, '#fff');
      txt(x, m.ap ? (P.fam === 'atr' ? 'AP' : 'CMD') : 'FD', 160, 55, 14, GREEN);
    }
  }
  function ils(x, d, cx, cy) {
    if (!d.ils) return;
    x.strokeStyle = '#fff'; x.lineWidth = 1.5;
    for (const i of [-2, -1, 1, 2]) { x.beginPath(); x.arc(cx + i * 28, 250, 3, 0, 7); x.stroke(); x.beginPath(); x.arc(224, cy + i * 30, 3, 0, 7); x.stroke(); }
    const dia = (px, py) => poly(x, [[px, py - 8], [px + 7, py], [px, py + 8], [px - 7, py]], MAG);
    dia(cx + clamp(d.ils.loc, -2, 2) * 28, 250); dia(224, cy + clamp(d.ils.gs, -2, 2) * 30);
    txt(x, d.ils.rwy, 74, 250, 11, '#fff', 'left');
  }
  function pfd(x, d, fam) {
    const P = PAL[fam], cx = 150, cy = 165;
    rect(x, 0, 0, 320, 320, BG);
    attitude(x, d, P, cx, cy);
    tapes(x, d, P, cx, cy);
    if (d.agl < 2500 && !d.onGround) txt(x, Math.round(d.agl / (d.agl > 50 ? 10 : 5)) * (d.agl > 50 ? 10 : 5), cx, 236, 18, d.agl < 400 ? AMBER : GREEN);
    ils(x, d, cx, cy);
    if (fam === 'airbus') headingTape(x, d, P, cx); else headingRose(x, d, P, cx);
    fma(x, d, P);
    const warn = d.stall ? 'STALL' : d.overspeed ? 'OVERSPEED' : null;
    if (warn) { rect(x, 90, 96, 120, 24, '#000'); txt(x, warn, 150, 108, 17, RED); }
  }

  // ---------------- 導航顯示 ----------------
  function nd(x, d, fam, range) {
    const P = PAL[fam], airbus = fam === 'airbus';
    rect(x, 0, 0, 320, 320, BG);
    const cx = 160, cy = 262, r = 200, pxm = r / (range * 1852), h = d.hdg * R;
    const project = p => { const de = p.e - d.e, dn = p.n - d.n, along = de * Math.sin(h) + dn * Math.cos(h), right = de * Math.cos(h) - dn * Math.sin(h); return [cx + right * pxm, cy - along * pxm]; };
    x.save(); x.beginPath(); x.rect(0, 40, 320, 280); x.clip();
    if (d.runway) { const a = project(d.runway.thr), b = project(d.runway.end); x.strokeStyle = '#fff'; x.lineWidth = 5; ln(x, ...a, ...b); txt(x, d.runway.id, a[0] + 6, a[1] + 14, 11, '#fff', 'left'); }
    if (d.plan) {
      x.strokeStyle = airbus ? GREEN : MAG; x.lineWidth = 2; x.beginPath();
      let started = false;
      for (let i = Math.max(0, d.wp - 1); i < d.plan.length; i++) { const p = project(d.plan[i]); if (started) x.lineTo(...p); else { x.moveTo(...p); started = true; } }
      x.stroke();
      for (let i = d.wp; i < d.plan.length; i++) {
        const [px, py] = project(d.plan[i]); if (px < -20 || px > 340 || py < 20 || py > 340) continue;
        const col = i === d.wp ? (airbus ? '#fff' : MAG) : airbus ? GREEN : '#fff';
        x.strokeStyle = col; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px, py - 7); x.lineTo(px + 2, py - 2); x.lineTo(px + 7, py); x.lineTo(px + 2, py + 2); x.lineTo(px, py + 7); x.lineTo(px - 2, py + 2); x.lineTo(px - 7, py); x.lineTo(px - 2, py - 2); x.closePath(); x.stroke();
        if (i === d.wp || range <= 80) txt(x, d.plan[i].name, px + 10, py - 8, 11, col, 'left');
      }
    }
    for (const t of d.traffic || []) {
      if (t.phase === 'wait') continue;
      const [px, py] = project(t); if (px < 0 || px > 320 || py < 40 || py > 320 || Math.hypot(t.e - d.e, t.n - d.n) < 100) continue;
      poly(x, [[px, py - 6], [px + 6, py], [px, py + 6], [px - 6, py]], '#e8ecf1');
      const rel = Math.round((t.h - d.h) * 3.28084 / 100);
      txt(x, (rel >= 0 ? '+' : '−') + String(Math.abs(rel)).padStart(2, '0'), px, rel >= 0 ? py - 13 : py + 14, 10);
    }
    x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, r, -165 * R, -15 * R); x.stroke();
    x.lineWidth = 1; x.setLineDash([5, 5]); x.beginPath(); x.arc(cx, cy, r / 2, -180 * R, 0); x.stroke(); x.setLineDash([]);
    txt(x, range / 2, cx - r / 2 * 0.77, cy - r / 2 * 0.77, 11, CYAN); txt(x, range, cx - r * 0.8, cy - r * 0.66, 11, CYAN);
    for (let a = 0; a < 360; a += 5) {
      const rel = ((a - d.hdg + 540) % 360) - 180; if (Math.abs(rel) > 72) continue;
      const s = Math.sin(rel * R), c = -Math.cos(rel * R), l = a % 10 ? 5 : 10;
      x.strokeStyle = '#fff'; x.lineWidth = 1.5; ln(x, cx + s * r, cy + c * r, cx + s * (r - l), cy + c * (r - l));
      if (a % 30 === 0) txt(x, a / 10, cx + s * (r - 21), cy + c * (r - 21), 13);
    }
    const mark = (a, color, inner) => { const rel = clamp(((a - d.hdg + 540) % 360) - 180, -72, 72) * R, s = Math.sin(rel), c = -Math.cos(rel); if (inner) { x.strokeStyle = color; x.lineWidth = 1.5; ln(x, cx, cy, cx + s * r, cy + c * r); } else poly(x, [[cx + s * r, cy + c * r], [cx + s * (r + 12) + c * 7, cy + c * (r + 12) - s * 7], [cx + s * (r + 12) - c * 7, cy + c * (r + 12) + s * 7]], color); };
    if (!d.onGround) mark(d.track, airbus ? GREEN : '#fff', true);
    if (d.bug !== null) mark(d.bug, P.sel);
    x.restore();
    x.strokeStyle = airbus ? P.sym : '#fff'; x.lineWidth = airbus ? 4 : 2;
    if (airbus) { ln(x, cx, cy - 14, cx, cy + 16); ln(x, cx - 17, cy - 2, cx + 17, cy - 2); ln(x, cx - 7, cy + 13, cx + 7, cy + 13); }
    else { x.beginPath(); x.moveTo(cx, cy - 13); x.lineTo(cx - 9, cy + 9); x.lineTo(cx + 9, cy + 9); x.closePath(); x.stroke(); }
    txt(x, `GS ${Math.round(d.gs)}  TAS ${Math.round(d.tas)}`, 6, 12, 12, '#fff', 'left');
    txt(x, `${h3(d.wind.from)}°/${Math.round(d.wind.kt)}`, 6, 29, 12, airbus ? GREEN : '#fff', 'left');
    x.save(); x.translate(18, 48); x.rotate((d.wind.from + 180 - d.hdg) * R); x.strokeStyle = airbus ? GREEN : '#fff'; x.lineWidth = 2; ln(x, 0, 9, 0, -9); ln(x, 0, -9, -4, -3); ln(x, 0, -9, 4, -3); x.restore();
    const w = d.plan && d.plan[d.wp];
    if (w) {
      const nm = Math.hypot(w.e - d.e, w.n - d.n) / 1852, brg = (Math.atan2(w.e - d.e, w.n - d.n) / R + 360) % 360, eta = d.gs > 40 ? nm / d.gs * 3600 : 0;
      txt(x, w.name, 314, 12, 13, airbus ? '#fff' : MAG, 'right');
      txt(x, `${h3(brg)}° ${nm < 10 ? nm.toFixed(1) : Math.round(nm)}NM`, 314, 29, 12, airbus ? GREEN : '#fff', 'right');
      if (eta && eta < 36000) txt(x, `${String(Math.floor((d.clock + eta) / 3600) % 24).padStart(2, '0')}:${String(Math.floor((d.clock + eta) / 60) % 60).padStart(2, '0')}`, 314, 45, 12, airbus ? GREEN : '#fff', 'right');
    }
    txt(x, airbus ? `HDG ${h3(d.hdg)}` : `HDG  ${h3(d.hdg)}  MAG`, cx, 48, 13, airbus ? GREEN : '#fff');
  }

  // ---------------- 引擎與系統 ----------------
  function dial(x, cx, cy, r, v, max, red, color, decimals, from = 150, sweep = 210) {
    const a = t => (from + t * sweep) * R;
    x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.arc(cx, cy, r, a(0), a(1)); x.stroke();
    if (red < max) { x.strokeStyle = RED; x.lineWidth = 5; x.beginPath(); x.arc(cx, cy, r, a(red / max), a(1)); x.stroke(); }
    const t = clamp(v / max, 0, 1);
    x.fillStyle = 'rgba(150,160,175,.35)'; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, r - 3, a(0), a(t)); x.fill();
    x.strokeStyle = color; x.lineWidth = 4; ln(x, cx, cy, cx + Math.cos(a(t)) * (r - 2), cy + Math.sin(a(t)) * (r - 2));
    frame(x, cx - 2, cy + 6, r + 8, 21, '#59636f', 1);
    txt(x, decimals ? v.toFixed(1) : Math.round(v), cx + r + 3, cy + 17, 16, color, 'right');
  }
  function reverseTag(x, d, cx, cy) {
    if (!d.revPos || d.revPos <= 0.02) return;
    const full = d.revPos > 0.9;
    txt(x, 'REV', cx, cy, 16, full ? GREEN : AMBER, 'center', 800);
  }
  function memos(d, fam) {
    const m = [], ok = fam === 'boeing' ? '#fff' : GREEN;
    if (d.stall) m.push(['STALL', RED]);
    if (d.overspeed) m.push(['OVERSPEED', RED]);
    if (d.gearWarn) m.push([fam === 'boeing' ? 'CONFIG GEAR' : 'L/G NOT DOWN', RED]);
    if (d.brake) m.push([fam === 'boeing' ? 'PARK BRAKE SET' : 'PARK BRK', d.throttle > 0.3 ? RED : fam === 'boeing' ? '#fff' : AMBER]);
    if (d.spoiler) m.push([fam === 'boeing' ? 'SPEEDBRAKE' : d.onGround ? 'GND SPLRS' : 'SPD BRK', ok]);
    else if (d.spoilArm) m.push([fam === 'boeing' ? 'SPEEDBRAKE ARMED' : 'GND SPLRS ARMED', ok]);
    if (d.reverse) m.push(['REVERSE', ok]);
    if (!d.eng[0] && !d.eng[1]) m.push(['ENG OFF', AMBER]);
    if (d.apu) m.push([fam === 'boeing' ? 'APU RUNNING' : 'APU AVAIL', ok]);
    if (d.beacon && d.onGround) m.push(['BEACON ON', ok]);
    return m;
  }
  const kg = v => Math.round(v / 10) * 10;
  // 空巴的推力百分比與 N2
  const thrPct = n1 => clamp((n1 - 20) / 80 * 100, 0, 100), n2of = n1 => n1 > 1 ? 55 + n1 * 0.42 : 0;
  // 空巴引擎／警告顯示。kind：'a320'（N1 為主）或 'thr'（A330neo、A350 以推力百分比為主）
  function ewdAirbus(x, d, kind) {
    rect(x, 0, 0, 320, 320, BG);
    const thr = kind === 'thr', col = GREEN;
    // 四發機排四欄
    const quad = d.n1.length === 4, col4 = i => quad ? 40 + i * 80 : 84 + i * 152;
    d.n1.forEach((v, i) => {
      const cx = col4(i);
      dial(x, cx, 50, quad ? 30 : 40, thr ? thrPct(v) : v, 110, 100, col, true);
      dial(x, cx, 126, quad ? 24 : 30, d.egt[i], 1000, 900, col, false);
      reverseTag(x, d, cx - 4, 36);
    });
    txt(x, thr ? 'THR' : 'N1', 160, 46, 12, GREY); txt(x, '%', 160, 60, 11, CYAN);
    txt(x, 'EGT', 160, 122, 12, GREY); txt(x, '°C', 160, 136, 11, CYAN);
    d.n1.forEach((v, i) => { txt(x, (thr ? v : n2of(v)).toFixed(1), col4(i), 170, quad ? 12 : 15, col); txt(x, d.ff[i], col4(i), 190, quad ? 12 : 15, col); });
    txt(x, thr ? 'N1 %' : 'N2 %', 160, 170, 11, GREY); txt(x, 'FF KG/H', 160, 190, 11, GREY);
    x.strokeStyle = '#59636f'; x.lineWidth = 1; ln(x, 6, 204, 314, 204);
    txt(x, 'FOB :', 12, 219, 12, GREY, 'left'); txt(x, `${kg(d.fuel)} KG`, 130, 219, 14, col, 'right');
    // 襟翼／縫翼圖：中間是機翼剖面，左 S 右 F
    const f = d.flapN > 1 ? d.flapIdx / (d.flapN - 1) : 0;
    poly(x, [[196, 222], [232, 218], [232, 230], [196, 232]], '#aab2bc');
    x.strokeStyle = d.flapIdx ? GREEN : '#fff'; x.lineWidth = 4; ln(x, 232, 224, 232 + Math.cos(f * 40 * R) * 36, 224 + Math.sin(f * 40 * R) * 36);
    ln(x, 196, 224, 196 - 8 - f * 16, 224 + f * 14);
    txt(x, 'S', 172, 214, 11, '#fff'); txt(x, 'F', 284, 214, 11, '#fff'); txt(x, d.flapName, 222, 250, 17, d.flapIdx ? CYAN : GREY);
    x.strokeStyle = '#59636f'; x.lineWidth = 1; ln(x, 6, 262, 314, 262); ln(x, 196, 262, 196, 316);
    const m = memos(d, 'airbus');
    m.slice(0, 3).forEach(([t, c], i) => txt(x, t, 12, 276 + i * 16, 13, c, 'left'));
    m.slice(3, 6).forEach(([t, c], i) => txt(x, t, 204, 276 + i * 16, 12, c, 'left'));
  }
  // 737NG 上中央顯示器：N1、EGT、N2、FF、三個油箱
  function eng737(x, d) {
    rect(x, 0, 0, 320, 320, BG);
    txt(x, `TAT ${Math.round(15 - d.alt * 0.0019)}c`, 10, 14, 13, CYAN, 'left');
    txt(x, d.athr ? 'CRZ' : d.onGround ? 'TO' : '', 160, 14, 13, GREEN);
    d.n1.forEach((v, i) => {
      const cx = 80 + i * 144;
      dial(x, cx, 66, 38, v, 110, 104, '#fff', true, 0, 225);
      dial(x, cx, 140, 28, d.egt[i], 1000, 950, '#fff', false, 0, 225);
      reverseTag(x, d, cx - 6, 30);
      txt(x, n2of(v).toFixed(1), cx, 196, 15); txt(x, (d.ff[i] / 1000).toFixed(2), cx, 216, 15);
    });
    txt(x, 'N1', 152, 80, 13, CYAN); txt(x, 'EGT', 152, 152, 13, CYAN); txt(x, 'N2', 152, 196, 12, CYAN); txt(x, 'FF/1000', 152, 216, 10, CYAN);
    x.strokeStyle = '#59636f'; x.lineWidth = 1; ln(x, 6, 232, 314, 232);
    const wing = Math.min(d.fuel / 2, 3900), ctr = Math.max(0, d.fuel - wing * 2);
    [[60, 278, wing, '1'], [160, 262, ctr, 'CTR'], [260, 278, wing, '2']].forEach(([px, py, v, name]) => {
      x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.arc(px, py, 26, 150 * R, 390 * R); x.stroke();
      x.strokeStyle = GREEN; x.lineWidth = 4; x.beginPath(); x.arc(px, py, 26, 150 * R, (150 + clamp(v / (name === 'CTR' ? 13000 : 3900), 0, 1) * 240) * R); x.stroke();
      txt(x, kg(v), px, py, 13); txt(x, name, px, py + 24, 10, CYAN);
    });
    txt(x, 'FUEL KG', 160, 308, 11, CYAN);
  }
  // 777／787 的 EICAS
  function eicas(x, d) {
    rect(x, 0, 0, 320, 320, BG);
    txt(x, 'TAT', 8, 14, 12, CYAN, 'left'); txt(x, `${Math.round(15 - d.alt * 0.0019)}c`, 62, 14, 13, '#fff', 'left');
    const quad = d.n1.length === 4;
    d.n1.forEach((v, i) => {
      const cx = quad ? 26 + i * 50 : 48 + i * 98;
      dial(x, cx, 70, quad ? 21 : 34, v, 110, 106, '#fff', true, 0, 225);
      dial(x, cx, 148, quad ? 18 : 27, d.egt[i], 1000, 940, '#fff', false, 0, 225);
      reverseTag(x, d, cx - 4, 34);
    });
    txt(x, 'N1', 96, 104, 12, CYAN); txt(x, 'EGT', 96, 178, 12, CYAN);
    memos(d, 'boeing').slice(0, 6).forEach(([t, c], i) => txt(x, t, 208, 16 + i * 17, 11, c, 'left'));
    // 起落架
    txt(x, 'GEAR', 254, 132, 11, CYAN);
    const moving = d.gearPos > 0.02 && d.gearPos < 0.98;
    frame(x, 228, 142, 52, 24, moving ? AMBER : d.gearPos > 0.5 ? GREEN : '#fff');
    txt(x, moving ? '▨▨▨' : d.gearPos > 0.5 ? 'DOWN' : 'UP', 254, 155, 13, moving ? AMBER : d.gearPos > 0.5 ? GREEN : '#fff');
    // 襟翼直條
    const f = d.flapN > 1 ? d.flapIdx / (d.flapN - 1) : 0;
    txt(x, 'FLAPS', 254, 184, 11, CYAN); frame(x, 244, 194, 20, 92, '#fff', 1.5); rect(x, 245, 195, 18, 90 * f, '#d8dde4');
    rect(x, 238, 193 + 90 * f, 32, 3, GREEN); txt(x, d.flapName, 292, 196 + 90 * f, 14, GREEN);
    txt(x, 'TOTAL FUEL', 70, 232, 11, CYAN); txt(x, (d.fuel / 1000).toFixed(1), 150, 232, 18, '#fff', 'left');
    txt(x, 'KGS X 1000', 96, 252, 10, CYAN);
    txt(x, 'F.F', 24, 284, 11, CYAN); txt(x, (d.ff[0] / 1000).toFixed(1), 78, 284, 14); txt(x, (d.ff[1] / 1000).toFixed(1), 150, 284, 14);
    txt(x, 'N2', 24, 304, 11, CYAN); txt(x, n2of(d.n1[0]).toFixed(1), 78, 304, 14); txt(x, n2of(d.n1[1]).toFixed(1), 150, 304, 14);
  }
  // ATR 的引擎與警告顯示：扭力、螺旋槳轉速、ITT、NH、油耗
  function ewdAtr(x, d) {
    rect(x, 0, 0, 320, 320, BG);
    const run = i => d.eng[i] ? 1 : 0;
    d.n1.forEach((v, i) => {
      const cx = 82 + i * 150;
      dial(x, cx, 52, 40, v, 120, 100, GREEN, true, 135, 270);
      dial(x, cx, 134, 30, run(i) * (d.throttle > 0.8 ? 100 : 82), 110, 101, GREEN, true, 135, 270);
      reverseTag(x, d, cx, 30);
      txt(x, Math.round(d.egt[i]), cx, 190, 16, GREEN); txt(x, (run(i) * (66 + v * 0.3)).toFixed(1), cx, 210, 15, GREEN); txt(x, d.ff[i], cx, 230, 15, GREEN);
    });
    txt(x, 'TQ %', 156, 60, 12, GREY); txt(x, 'NP %', 156, 140, 12, GREY); txt(x, 'ITT °C', 156, 190, 11, GREY); txt(x, 'NH %', 156, 210, 11, GREY); txt(x, 'FF KG/H', 156, 230, 11, GREY);
    x.strokeStyle = '#59636f'; x.lineWidth = 1; ln(x, 6, 244, 314, 244);
    txt(x, 'FLAPS', 12, 260, 12, GREY, 'left'); txt(x, d.flapName + '°', 92, 260, 17, CYAN);
    txt(x, `FUEL ${kg(d.fuel)} KG`, 308, 260, 13, GREEN, 'right');
    memos(d, 'atr').slice(0, 4).forEach(([t, c], i) => txt(x, t, i < 2 ? 12 : 180, 282 + (i % 2) * 18, 12, c, 'left'));
  }
  // 系統頁（空巴 SD、波音下方顯示器、ATR MFD 系統頁）：地面看輪子與擾流板，空中看燃油與客艙
  function system(x, d, fam) {
    rect(x, 0, 0, 320, 320, BG);
    const ttl = fam === 'airbus' ? '#fff' : CYAN;
    if (d.onGround) {
      txt(x, fam === 'airbus' ? 'WHEEL' : 'STATUS', 160, 18, 16, ttl);
      for (const [px, py] of [[62, 190], [100, 190], [220, 190], [258, 190], [160, 90]]) {
        frame(x, px - 14, py - 26, 28, 52, '#fff'); txt(x, d.gearPos > 0.9 ? '▼' : '—', px, py - 40, 13, GREEN);
        if (py > 100) { txt(x, Math.round(40 + (d.brake ? 120 : 0) + d.gs), px, py + 40, 13, GREEN); txt(x, '°C', px, py + 56, 10, CYAN); }
      }
      for (let i = 0; i < 5; i++) for (const k of [-1, 1]) { const px = 160 + k * (40 + i * 22); rect(x, px - 8, d.spoiler ? 112 : 128, 16, d.spoiler ? 20 : 4, GREEN); }
      txt(x, d.brake ? 'PARK BRK ON' : 'BRAKES OFF', 160, 270, 13, d.brake ? AMBER : GREEN);
    } else {
      txt(x, fam === 'airbus' ? 'CRUISE' : 'FUEL', 160, 18, 16, ttl);
      const wing = Math.min(d.fuel / 2, d.fuel * 0.42);
      poly(x, [[20, 120], [160, 62], [300, 120], [300, 140], [20, 140]], '#1c2633');
      [[76, wing], [160, d.fuel - wing * 2], [244, wing]].forEach(([px, v]) => txt(x, kg(Math.max(0, v)), px, 115, 15, GREEN));
      txt(x, 'FOB ' + kg(d.fuel) + ' KG', 160, 160, 14, GREEN);
      txt(x, 'CAB ALT', 70, 210, 12, CYAN); txt(x, Math.round(Math.min(8000, d.alt * 0.21) / 50) * 50 + ' FT', 70, 232, 16, GREEN);
      txt(x, 'ΔP', 250, 210, 12, CYAN); txt(x, (Math.max(0, d.alt - 8000) / 4200).toFixed(1) + ' PSI', 250, 232, 16, GREEN);
    }
    x.strokeStyle = '#59636f'; x.lineWidth = 1; ln(x, 6, 288, 314, 288);
    txt(x, `SAT ${Math.round(15 - d.alt * 0.0019)}°C`, 12, 304, 12, GREEN, 'left');
    const t = Math.floor(d.clock); txt(x, `${String(Math.floor(t / 3600) % 24).padStart(2, '0')}H${String(Math.floor(t / 60) % 60).padStart(2, '0')}`, 160, 304, 13, GREEN);
    txt(x, `GW ${kg(d.mass)} KG`, 308, 304, 11, GREEN, 'right');
  }
  // 飛行管理電腦畫面（MCDU／CDU／MFD）：列出接下來的航點
  function fms(x, d, fam) {
    rect(x, 0, 0, 320, 320, '#030806');
    const airbus = fam === 'airbus', head = airbus ? 'F-PLN' : 'RTE 1 LEGS';
    txt(x, head, 160, 20, 20, '#fff'); txt(x, 'BRV801', 310, 20, 14, '#fff', 'right');
    let last = { e: d.e, n: d.n };
    (d.plan || []).slice(d.wp, d.wp + 6).forEach((w, i) => {
      const nm = Math.hypot(w.e - last.e, w.n - last.n) / 1852, brg = (Math.atan2(w.e - last.e, w.n - last.n) / R + 360) % 360; last = w;
      const y = 62 + i * 40;
      txt(x, w.name, 12, y, 20, i ? (airbus ? GREEN : '#fff') : airbus ? '#fff' : MAG, 'left');
      txt(x, `${h3(brg)}°`, 190, y, 15, airbus ? GREEN : '#fff'); txt(x, `${Math.round(nm)}NM`, 308, y, 15, airbus ? GREEN : '#fff', 'right');
    });
    txt(x, airbus ? '< INIT          DIR >' : '< RTE DATA      ACTIVATE >', 160, 304, 13, CYAN);
  }
  // 備用儀表
  function standby(x, d) {
    rect(x, 0, 0, 160, 160, BG);
    x.save(); x.beginPath(); x.rect(36, 18, 88, 118); x.clip(); x.translate(80, 78); x.rotate(-d.bank * R);
    rect(x, -120, -300 + d.pitch * 2.4, 240, 300, '#1f8fe0'); rect(x, -120, d.pitch * 2.4, 240, 300, '#8a5424');
    x.strokeStyle = '#fff'; x.lineWidth = 1.5; for (const p of [-20, -10, 0, 10, 20]) ln(x, p ? -14 : -60, (d.pitch - p) * 2.4, p ? 14 : 60, (d.pitch - p) * 2.4);
    x.restore();
    x.strokeStyle = '#ffdc00'; x.lineWidth = 4; ln(x, 52, 78, 70, 78); ln(x, 90, 78, 108, 78);
    txt(x, Math.max(30, Math.round(d.ias)), 18, 78, 14); txt(x, Math.round(d.alt / 20) * 20, 142, 78, 12, GREEN);
    txt(x, d.std ? 'STD' : d.qnh, 80, 148, 12, CYAN);
  }
  // 787 外側螢幕的輔助區、A350 的機載資訊螢幕
  function aux(x, d, title) {
    rect(x, 0, 0, 160, 320, '#070b10');
    txt(x, title, 80, 18, 13, CYAN);
    const t = Math.floor(d.clock);
    [['FLT', 'BRV801'], ['UTC', `${String((Math.floor(t / 3600) + 16) % 24).padStart(2, '0')}${String(Math.floor(t / 60) % 60).padStart(2, '0')}z`], ['COM', d.freq], ['XPDR', d.squawk], ['QNH', String(d.qnh)], ['FOB', (d.fuel / 1000).toFixed(1)]].forEach(([k, v], i) => { txt(x, k, 14, 56 + i * 42, 11, GREY, 'left'); txt(x, v, 146, 72 + i * 42, 17, GREEN, 'right'); });
  }
  // A350 主螢幕下半部：備忘與襟翼
  function memoPanel(x, d) {
    rect(x, 0, 0, 320, 70, '#070b10'); x.strokeStyle = '#59636f'; x.lineWidth = 1; ln(x, 4, 2, 316, 2);
    memos(d, 'airbus').slice(0, 3).forEach(([t, c], i) => txt(x, t, 10, 16 + i * 18, 13, c, 'left'));
    txt(x, 'FLAPS', 236, 18, 12, GREY); txt(x, d.flapName, 236, 42, 22, d.flapIdx ? CYAN : GREY);
    if (d.gearPos > 0.9) txt(x, '▼ ▼ ▼', 236, 62, 13, GREEN);
  }
  // 787 抬頭顯示器（透明底）
  function hudGlass(x, d) {
    x.clearRect(0, 0, 320, 240);
    const G = 'rgba(90,255,140,.95)';
    x.fillStyle = 'rgba(120,220,170,.07)'; x.fillRect(0, 0, 320, 240);
    x.save(); x.beginPath(); x.rect(60, 30, 200, 180); x.clip(); x.translate(160, 120); x.rotate(-d.bank * R);
    x.strokeStyle = G; x.lineWidth = 2;
    for (let p = -20; p <= 20; p += 5) { const y = (d.pitch - p) * 14; if (p) { ln(x, -52, y, -22, y); ln(x, 22, y, 52, y); txt(x, p, -64, y, 11, G); } else ln(x, -110, y, 110, y); }
    x.restore();
    x.strokeStyle = G; x.lineWidth = 2; x.beginPath(); x.arc(160, 120 + clamp(d.pitch - d.vs / Math.max(d.gs, 60) * 0.566, -6, 6) * 14, 7, 0, 7); x.stroke();
    ln(x, 140, 120, 148, 120); ln(x, 172, 120, 180, 120);
    frame(x, 14, 103, 48, 24, G); txt(x, Math.round(d.ias), 38, 116, 15, G); frame(x, 252, 103, 58, 24, G); txt(x, Math.round(d.alt / 20) * 20, 281, 116, 14, G);
    txt(x, h3(d.hdg), 160, 18, 14, G); if (d.agl < 2500 && !d.onGround) txt(x, Math.round(d.agl), 160, 216, 14, G);
  }

  // ---------------- 起落架面板、襟翼表、時鐘 ----------------
  function gearPanel(x, d, fam) {
    rect(x, 0, 0, 80, 260, fam === 'boeing' ? '#3d3b35' : '#1c252f');
    frame(x, 2, 2, 76, 256, 'rgba(255,255,255,.3)');
    txt(x, 'LDG GEAR', 40, 14, 11, GREY);
    const down = d.gearPos > 0.98, moving = d.gearPos > 0.02 && !down;
    [[40, 36], [18, 60], [62, 60]].forEach(([px, py]) => {
      rect(x, px - 13, py - 10, 26, 20, '#0a0d11');
      if (fam === 'boeing') { dot(x, px - 5, py, 5, moving || d.gearWarn ? RED : '#3a1d1b'); dot(x, px + 6, py, 5, down ? GREEN : '#163a22'); }
      else if (down) poly(x, [[px - 9, py - 6], [px + 9, py - 6], [px, py + 8]], GREEN);
      else if (moving) txt(x, 'UNLK', px, py, 9, RED);
    });
    // 起落架手柄：輪子造型
    rect(x, 30, 84, 20, 110, '#0a0d11');
    const gy = d.gear ? 176 : 102;
    rect(x, 36, Math.min(gy, 140), 8, Math.abs(gy - 140) + 2, '#8d97a5');
    dot(x, 40, gy, 19, '#e8ecf1'); dot(x, 40, gy, 8, fam === 'boeing' ? '#6b665c' : '#8d97a5');
    txt(x, 'UP', 15, 100, 10, GREY); txt(x, 'DN', 15, 178, 10, GREY);
    // 自動煞車
    txt(x, 'AUTO BRK', 40, 210, 10, GREY);
    if (fam === 'boeing') { dot(x, 40, 236, 14, '#15171a'); x.strokeStyle = '#fff'; x.lineWidth = 3; ln(x, 40, 236, 40 + Math.cos(-2.4) * 13, 236 + Math.sin(-2.4) * 13); txt(x, 'RTO', 12, 232, 8, GREY); txt(x, 'MAX', 68, 232, 8, GREY); }
    else ['LO', 'MED', 'MAX'].forEach((n, i) => { rect(x, 6 + i * 24, 222, 20, 28, '#0a0d11'); txt(x, n, 16 + i * 24, 236, 8, GREY); });
  }
  // 737 的指針式襟翼表
  function flapGauge(x, d) {
    rect(x, 0, 0, 100, 100, '#3d3b35'); dot(x, 50, 50, 46, '#0c0e11');
    const pos = deg => (-210 + deg / 40 * 240) * R;
    x.strokeStyle = '#fff'; x.lineWidth = 2;
    for (const [v, l] of [[0, 'UP'], [5, '5'], [15, '15'], [25, '25'], [30, '30'], [40, '40']]) { const a = pos(v); ln(x, 50 + Math.cos(a) * 38, 50 + Math.sin(a) * 38, 50 + Math.cos(a) * 44, 50 + Math.sin(a) * 44); txt(x, l, 50 + Math.cos(a) * 28, 50 + Math.sin(a) * 28, 10); }
    const a = pos(d.flapDeg); x.lineWidth = 4; ln(x, 50, 50, 50 + Math.cos(a) * 36, 50 + Math.sin(a) * 36); dot(x, 50, 50, 5, '#aab2bc');
    txt(x, 'FLAPS', 50, 82, 9, GREY);
  }
  function clockFace(x, d) {
    rect(x, 0, 0, 120, 60, '#0c0e11'); frame(x, 2, 2, 116, 56, '#3a434f');
    const t = Math.floor(d.clock);
    txt(x, `${String(Math.floor(t / 3600) % 24).padStart(2, '0')}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`, 60, 31, 18, AMBER);
  }
  function radioPanel(x, d) {
    rect(x, 0, 0, 256, 96, '#0c0e11'); frame(x, 2, 2, 252, 92, '#3a434f');
    txt(x, 'VHF1  ' + d.freq, 14, 30, 24, AMBER, 'left'); txt(x, 'XPDR  ' + d.squawk, 14, 68, 24, AMBER, 'left');
  }

  // ---------------- 自動駕駛面板（各機型按鈕配置不同） ----------------
  // 項目：['win', 寬, 標題, 值] 數字窗、['btn', 寬, 文字, 是否亮] 按鈕、['knob', 寬, 標題] 旋鈕、['gap', 寬]
  function mcpItems(d, kind) {
    const on = d.ap.on, lat = d.ap.lat, spd = d.tgtSpd ? String(d.tgtSpd) : '---', alt = String(d.altSel).padStart(5, '0');
    const vs = on && Math.abs(d.vs) > 200 ? (d.vs > 0 ? '+' : '−') + String(Math.round(Math.abs(d.vs) / 100) * 100).padStart(4, '0') : '-----';
    const hdg = h3(d.hdgSel), nav = on && lat === 'NAV', app = on && lat === 'APP', hsel = on && lat === 'HDG', level = on && d.modes.vert === 'ALT', climb = on && /FLCH|OP /.test(d.modes.vert);
    if (kind === 'a320' || kind === 'a330' || kind === 'a350') return [
      ['knob', 40, 'BARO'], ['win', 72, 'SPD', spd], ['win', 72, 'HDG', nav ? '---•' : hdg], ['btn', 40, 'LOC', app], ['btn', 40, 'AP1', on], ['btn', 40, 'AP2', false], ['btn', 46, 'A/THR', d.ap.athr],
      ...(kind === 'a320' ? [['btn', 46, 'EXPED', false]] : []), ['win', 92, 'ALT', alt], ['win', 84, 'V/S', climb ? '-----' : vs], ['btn', 46, 'APPR', app], ['knob', 40, 'BARO']
    ];
    if (kind === 'b737') return [
      ['win', 48, 'CRS', hdg], ['btn', 32, 'A/T', d.ap.athr], ['win', 64, 'IAS/MACH', spd], ['btn', 30, 'N1', false], ['btn', 38, 'SPEED', d.ap.athr && level], ['btn', 34, 'VNAV', false], ['btn', 42, 'LVL CHG', climb],
      ['win', 52, 'HEADING', hdg], ['btn', 34, 'HDG', hsel], ['btn', 34, 'LNAV', nav], ['btn', 38, 'VORLOC', app], ['btn', 30, 'APP', app], ['win', 70, 'ALTITUDE', alt], ['btn', 34, 'ALT HD', level], ['win', 62, 'V/S', vs], ['btn', 34, 'CMD A', on], ['btn', 34, 'CMD B', false], ['win', 48, 'CRS', hdg]
    ];
    if (kind === 'atr') return [
      ['win', 66, 'CRS', hdg], ['knob', 40, 'HDG'], ['btn', 46, 'HDG', hsel], ['btn', 46, 'NAV', nav], ['btn', 46, 'APP', app], ['btn', 46, 'BANK', false], ['btn', 44, 'AP', on], ['btn', 44, 'YD', on], ['btn', 46, 'IAS', false], ['btn', 46, 'VS', on && !level], ['btn', 46, 'VNAV', false], ['btn', 46, 'ALT', level], ['knob', 44, 'ALT SEL'], ['win', 74, 'ALT', alt]
    ];
    return [ // 777／787
      ['btn', 34, 'A/P', on], ['btn', 30, 'F/D', true], ['btn', 38, 'A/T', d.ap.athr], ['win', 70, 'IAS/MACH', spd], ['btn', 36, 'LNAV', nav], ['btn', 36, 'VNAV', false], ['btn', 36, 'FLCH', climb],
      ['win', 58, 'HDG', hdg], ['btn', 34, 'HOLD', hsel], ['win', 66, 'V/S FPA', climb ? '-----' : vs], ['win', 76, 'ALT', alt], ['btn', 34, 'ALT HD', level], ['btn', 32, 'LOC', app], ['btn', 32, 'APP', app], ['btn', 34, 'A/P', false]
    ];
  }
  function mcp(x, d, kind) {
    const airbus = kind[0] === 'a' && kind !== 'atr', base = { a320: '#3b4c5c', a330: '#3b4c5c', a350: '#1d252f', b737: '#4b4c48', b777: '#57524a', b787: '#22262c', atr: '#3f5568' }[kind];
    rect(x, 0, 0, 720, 72, base); frame(x, 1, 1, 718, 70, 'rgba(255,255,255,.25)');
    const items = mcpItems(d, kind), total = items.reduce((a, b) => a + b[1], 0), gap = Math.max(1, (708 - total) / items.length);
    let px = 6;
    for (const [type, w, label, value] of items) {
      if (type === 'win') { txt(x, label, px + w / 2, 11, 11, '#eef1f4'); rect(x, px, 20, w, 28, '#0a0b0d'); txt(x, value, px + w / 2, 35, w > 60 ? 20 : 15, airbus ? '#ffb743' : '#f2f4f7'); dot(x, px + w / 2, 60, 8, '#c9ccd0'); }
      else if (type === 'btn') { rect(x, px + 1, 24, w - 2, 36, airbus ? '#161c24' : '#2a2a27'); txt(x, label, px + w / 2, 36, Math.min(12, (w - 4) / label.length * 1.6), '#eef1f4'); rect(x, px + 6, 49, w - 12, 6, value === true ? GREEN : '#3a434f'); }
      else { txt(x, label, px + w / 2, 14, 10, '#eef1f4'); dot(x, px + w / 2, 44, 16, '#aeb4bb'); dot(x, px + w / 2, 44, 8, '#e3e6e9'); }
      px += w + gap;
    }
  }

  g.CkDraw = { pfd, nd, ewdAirbus, eng737, eicas, ewdAtr, system, fms, standby, aux, memoPanel, hudGlass, gearPanel, flapGauge, clockFace, radioPanel, mcp, sub, rect, txt };
})(window);
