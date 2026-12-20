// 抬頭顯示（綠色 HUD）、駕駛艙窗框、教練機六儀表
(function (g) {
  const R = Math.PI / 180;
  const G = '#35e84a', M = '#ff38e0', FONT = 'Roboto, -apple-system, sans-serif';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const h3 = h => String(Math.round(h) % 360 || 360).padStart(3, '0');

  function ln(x, a, b, c, d) { x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); }
  function txt(x, t, px, py, size = 11, align = 'center', color = G) {
    x.font = `500 ${size}px ${FONT}`; x.textAlign = align; x.textBaseline = 'middle';
    x.fillStyle = color; x.fillText(t, px, py);
  }
  function box(x, px, py, w, h) { x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(px, py, w, h); x.strokeRect(px, py, w, h); }

  function tape(x, cx, cy, hh, value, step, label, pxPerUnit, side) {
    x.save(); x.beginPath(); x.rect(cx - 34, cy - hh, 68, hh * 2); x.clip();
    const lo = Math.floor((value - hh / pxPerUnit) / step) * step;
    for (let v = lo; v <= value + hh / pxPerUnit + step; v += step) {
      if (v < 0) continue;
      const y = cy - (v - value) * pxPerUnit;
      ln(x, cx + side * 20, y, cx + side * 28, y);
      if (label(v) !== null) txt(x, label(v), cx + side * 16, y, 10, side > 0 ? 'right' : 'left');
    }
    x.restore();
    ln(x, cx + side * 28, cy - hh, cx + side * 28, cy + hh);
  }

  // d: 飛行讀數與指定值；area: 可用區域（避開兩側按鈕）
  function draw(x, W, H, d, area) {
    x.clearRect(0, 0, W, H);
    if (d.view === 'cockpit') frame(x, W, H, d.jet);
    x.save();
    x.strokeStyle = G; x.lineWidth = 1.4; x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = 2;
    const cx = (area.l + area.r) / 2, cy = H * 0.44;
    const half = Math.min((area.r - area.l) / 2 - 36, 190), hh = Math.min(H * 0.21, 84);

    // 空速帶（後面墊一塊淡底）
    const sx = cx - half;
    x.fillStyle = 'rgba(0,0,0,.16)'; x.fillRect(sx - 30, cy - hh - 18, 62, hh * 2 + 36); x.fillRect(cx + half - 32, cy - hh - 18, 66, hh * 2 + 36);
    tape(x, sx, cy, hh, d.ias, 10, v => v % 20 === 0 ? v : null, 1.5, 1);
    box(x, sx - 26, cy - 11, 46, 22); txt(x, Math.round(d.ias), sx - 3, cy, 15);
    if (d.tgtSpd) { const y = clamp(cy - (d.tgtSpd - d.ias) * 1.5, cy - hh, cy + hh); x.fillStyle = M; x.beginPath(); x.moveTo(sx + 28, y); x.lineTo(sx + 36, y - 5); x.lineTo(sx + 36, y + 5); x.fill(); txt(x, d.tgtSpd, sx, cy - hh - 10, 11, 'center', M); }
    if (d.vr && d.onGround && d.ias > 30) { const y = cy - (d.vr - d.ias) * 1.5; if (y > cy - hh && y < cy + hh) { ln(x, sx + 28, y, sx + 40, y); txt(x, 'VR', sx + 50, y, 10); } }
    if (d.mach > 0.4) txt(x, 'M ' + d.mach.toFixed(2).slice(1), sx, cy + hh + 12);
    if (!d.dials) txt(x, `GS ${Math.round(d.gs)}`, sx, cy + hh + 26, 10);

    // 高度帶與升降率
    const ax = cx + half;
    tape(x, ax, cy, hh, d.alt, 100, v => v % 200 === 0 ? v : null, 0.16, -1);
    box(x, ax - 20, cy - 11, 56, 22); txt(x, Math.round(d.alt / 10) * 10, ax + 8, cy, 14);
    if (d.tgtAlt) { const y = clamp(cy - (d.tgtAlt - d.alt) * 0.16, cy - hh, cy + hh); x.fillStyle = M; x.beginPath(); x.moveTo(ax - 28, y); x.lineTo(ax - 36, y - 5); x.lineTo(ax - 36, y + 5); x.fill(); txt(x, d.tgtAlt, ax, cy - hh - 10, 11, 'center', M); }
    const vy = clamp(d.vs / 3000, -1, 1) * hh;
    x.lineWidth = 4; ln(x, ax + 42, cy, ax + 42, cy - vy); x.lineWidth = 1.4; ln(x, ax + 38, cy, ax + 46, cy);
    if (Math.abs(d.vs) > 100) txt(x, Math.round(d.vs / 100) * 100, ax + 8, cy + hh + 12);
    if (d.agl < 2500 && !d.onGround && !d.dials) txt(x, `RA ${Math.round(d.agl)}`, ax + 8, cy + hh + 26, 12);

    // 俯仰梯與水平線（在地面看外部視角時不畫，免得蓋住飛機）
    if (!d.onGround || d.view === 'cockpit') {
    x.save(); x.beginPath(); x.rect(cx - half + 52, cy - hh - 6, half * 2 - 104, hh * 2 + 12); x.clip();
    x.translate(cx, cy); x.rotate(-d.bank * R);
    const k = hh / 18;
    for (let p = -30; p <= 30; p += 5) {
      const y = (d.pitch - p) * k;
      if (Math.abs(y) > hh * 1.3) continue;
      const wd = p === 0 ? half * 0.55 : p % 10 === 0 ? 34 : 16;
      x.setLineDash(p < 0 ? [5, 4] : []);
      ln(x, -wd, y, -14, y); ln(x, 14, y, wd, y); x.setLineDash([]);
      if (p && p % 10 === 0) { txt(x, Math.abs(p), -wd - 10, y, 9); txt(x, Math.abs(p), wd + 10, y, 9); }
    }
    x.restore();
    }
    x.lineWidth = 2.2; x.beginPath(); x.moveTo(cx - 26, cy); x.lineTo(cx - 9, cy); x.lineTo(cx - 4, cy + 6); x.lineTo(cx, cy); x.lineTo(cx + 4, cy + 6); x.lineTo(cx + 9, cy); x.lineTo(cx + 26, cy); x.stroke(); x.lineWidth = 1.4;
    // 坡度刻度
    const br = hh + 14;
    for (const a of [-45, -30, -20, -10, 0, 10, 20, 30, 45]) ln(x, cx + Math.sin(a * R) * br, cy - Math.cos(a * R) * br, cx + Math.sin(a * R) * (br + (a % 30 ? 4 : 7)), cy - Math.cos(a * R) * (br + (a % 30 ? 4 : 7)));
    const ba = clamp(d.bank, -50, 50) * R;
    x.fillStyle = G; x.beginPath(); x.moveTo(cx + Math.sin(ba) * br, cy - Math.cos(ba) * br); x.lineTo(cx + Math.sin(ba - 0.05) * (br - 9), cy - Math.cos(ba - 0.05) * (br - 9)); x.lineTo(cx + Math.sin(ba + 0.05) * (br - 9), cy - Math.cos(ba + 0.05) * (br - 9)); x.fill();

    // 航向
    txt(x, 'H ' + h3(d.hdg), cx, cy - br + 17, 14);

    // 下方羅盤弧
    const rad = Math.min(150, half * 0.85), oy = H - area.b + rad - 40;
    if (!d.onGround && !d.dials) {
    x.save(); x.beginPath(); x.rect(cx - rad - 10, oy - rad - 16, rad * 2 + 20, 56); x.clip();
    x.beginPath(); x.arc(cx, oy, rad, -Math.PI, 0); x.stroke();
    for (let a = 0; a < 360; a += 10) {
      const rel = ((a - d.hdg + 540) % 360) - 180;
      if (Math.abs(rel) > 60) continue;
      const s = Math.sin(rel * R), c = -Math.cos(rel * R);
      ln(x, cx + s * rad, oy + c * rad, cx + s * (rad - (a % 30 ? 4 : 8)), oy + c * (rad - (a % 30 ? 4 : 8)));
      if (a % 30 === 0) txt(x, a === 0 ? 'N' : a === 90 ? 'E' : a === 180 ? 'S' : a === 270 ? 'W' : a / 10, cx + s * (rad - 17), oy + c * (rad - 17), 10);
    }
    const mark = (a, color) => { const rel = clamp(((a - d.hdg + 540) % 360) - 180, -48, 48) * R; x.fillStyle = color; const s = Math.sin(rel), c = -Math.cos(rel); x.beginPath(); x.moveTo(cx + s * rad, oy + c * rad); x.lineTo(cx + s * (rad + 10) + c * 5, oy + c * (rad + 10) - s * 5); x.lineTo(cx + s * (rad + 10) - c * 5, oy + c * (rad + 10) + s * 5); x.fill(); };
    if (d.track !== undefined && !d.onGround) mark(d.track, G);
    if (d.bug !== undefined && d.bug !== null) mark(d.bug, M);
    x.restore();
    ln(x, cx, oy - rad - 8, cx, oy - rad + 6);
    }
    if (!d.dials) {
    // 風
    const wx = cx - rad - 26, wy = H - area.b - 26, wa = (d.wind.from + 180 - d.hdg) * R;
    x.beginPath(); x.moveTo(wx - Math.sin(wa) * 11, wy + Math.cos(wa) * 11); x.lineTo(wx + Math.sin(wa) * 11, wy - Math.cos(wa) * 11); x.lineTo(wx + Math.sin(wa - 0.5) * 5, wy - Math.cos(wa - 0.5) * 5); x.stroke();
    txt(x, `${h3(d.wind.from)}/${Math.round(d.wind.kt)}kt`, wx, wy + 19, 10);
    if (d.wp) { const px = cx + rad + 34; txt(x, d.wp.name, px, wy, 11, 'center', M); txt(x, d.wp.nm < 10 ? d.wp.nm.toFixed(1) + ' nm' : Math.round(d.wp.nm) + ' nm', px, wy + 14, 10, 'center', M); }
    }

    // ILS 偏差
    if (d.ils) {
      const iy = cy + hh + 18, ix = ax - 46;
      for (const i of [-2, -1, 1, 2]) { x.beginPath(); x.arc(cx + i * 22, iy, 2.5, 0, 7); x.stroke(); x.beginPath(); x.arc(ix, cy + i * 22, 2.5, 0, 7); x.stroke(); }
      const dia = (px, py) => { x.fillStyle = M; x.beginPath(); x.moveTo(px, py - 6); x.lineTo(px + 6, py); x.lineTo(px, py + 6); x.lineTo(px - 6, py); x.fill(); };
      dia(cx + clamp(d.ils.loc, -2, 2) * 22, iy); dia(ix, cy + clamp(d.ils.gs, -2, 2) * 22);
      txt(x, 'ILS ' + d.ils.rwy, cx, iy + 13, 10);
    }
    if (d.modes) txt(x, d.modes, cx, cy - br + 33, 10);
    const warn = d.stall ? 'STALL 失速' : d.overspeed ? 'OVERSPEED 超速' : null;
    if (warn) { x.strokeStyle = '#ff5348'; box(x, cx - 70, cy - hh - 34, 140, 20); txt(x, warn, cx, cy - hh - 24, 13, 'center', '#ff5348'); }
    x.restore();
  }

  // 駕駛艙窗框與遮光板
  function frame(x, W, H, jet) {
    x.save();
    x.fillStyle = '#171b21';
    const top = H * 0.04, low = H * (jet ? 0.8 : 0.66);
    x.fillRect(0, 0, W, top);
    for (const [a, b, c, d] of [[0, 0.09, 0.035, 0], [1, 0.91, 0.965, 1]]) { x.beginPath(); x.moveTo(W * a, 0); x.lineTo(W * b, 0); x.lineTo(W * c, low); x.lineTo(W * d, low); x.fill(); }
    if (jet) { x.fillRect(W * 0.5 - 5, 0, 10, H * 0.1); }
    x.beginPath(); x.moveTo(0, low - 18); x.quadraticCurveTo(W / 2, low + 18, W, low - 18); x.lineTo(W, H); x.lineTo(0, H); x.fill();
    x.fillStyle = '#262c35'; x.fillRect(0, low + 14, W, H);
    x.restore();
  }

  // ---- 教練機六儀表 ----
  function dial(x, cx, cy, r, title) {
    x.fillStyle = '#0d0f12'; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
    x.strokeStyle = '#555d68'; x.lineWidth = 2; x.stroke();
    x.fillStyle = '#8d97a5'; x.font = `${r * 0.17}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(title, cx, cy + r * 0.42);
  }
  function needle(x, cx, cy, ang, l, w, color = '#fff') {
    x.strokeStyle = color; x.lineWidth = w; x.lineCap = 'round';
    ln(x, cx, cy, cx + Math.sin(ang * R) * l, cy - Math.cos(ang * R) * l);
  }
  function ticks(x, cx, cy, r, n, a0, a1, labels) {
    x.strokeStyle = '#cfd5dd'; x.fillStyle = '#e8ecf1'; x.lineWidth = 1; x.font = `${r * 0.19}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let i = 0; i <= n; i++) {
      const a = (a0 + (a1 - a0) * i / n) * R, s = Math.sin(a), c = -Math.cos(a);
      ln(x, cx + s * r * 0.86, cy + c * r * 0.86, cx + s * r * 0.95, cy + c * r * 0.95);
      if (labels && labels[i] !== undefined && labels[i] !== '') x.fillText(labels[i], cx + s * r * 0.68, cy + c * r * 0.68);
    }
  }
  const arc = (x, cx, cy, r, a0, a1, color) => { x.strokeStyle = color; x.lineWidth = r * 0.07; x.beginPath(); x.arc(cx, cy, r * 0.91, (a0 - 90) * R, (a1 - 90) * R); x.stroke(); };

  function panel(x, x0, y0, W, H, d) {
    x.save(); x.translate(x0, y0);
    const r = Math.min(W / 12 - 3, H / 2 - 3);
    const at = i => ({ cx: W / 6 * (i + 0.5), cy: H / 2 });
    let { cx, cy } = at(0);
    dial(x, cx, cy, r, 'IAS kt');
    const sa = v => clamp(v, 0, 180) * 1.8;
    arc(x, cx, cy, r, sa(48), sa(85), '#fff'); arc(x, cx, cy, r, sa(53), sa(129), '#35b24a'); arc(x, cx, cy, r, sa(129), sa(163), '#e2b323');
    ticks(x, cx, cy, r, 8, 0, sa(160), [0, '', 40, '', 80, '', 120, '', 160]);
    needle(x, cx, cy, sa(d.ias), r * 0.8, 2.5);
    ({ cx, cy } = at(1));
    x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip(); x.translate(cx, cy); x.rotate(-d.bank * R);
    const py = d.pitch * r / 30;
    x.fillStyle = '#3f86d0'; x.fillRect(-r * 2, -r * 3 + py, r * 4, r * 3);
    x.fillStyle = '#8a5a2b'; x.fillRect(-r * 2, py, r * 4, r * 3);
    x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(-r, py); x.lineTo(r, py);
    for (const p of [-20, -10, 10, 20]) { const y = py - p * r / 30, w = Math.abs(p) === 20 ? 0.3 : 0.2; x.moveTo(-r * w, y); x.lineTo(r * w, y); }
    x.stroke(); x.restore();
    x.strokeStyle = '#ffb000'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(cx - r * 0.6, cy); x.lineTo(cx - r * 0.2, cy); x.lineTo(cx, cy + r * 0.12); x.lineTo(cx + r * 0.2, cy); x.lineTo(cx + r * 0.6, cy); x.stroke();
    ({ cx, cy } = at(2));
    dial(x, cx, cy, r, `QNH ${d.qnh}`);
    ticks(x, cx, cy, r, 10, 0, 360, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, '']);
    needle(x, cx, cy, (d.alt % 10000) / 10000 * 360, r * 0.5, 4);
    needle(x, cx, cy, (d.alt % 1000) / 1000 * 360, r * 0.82, 2);
    ({ cx, cy } = at(3));
    dial(x, cx, cy, r, '');
    x.save(); x.translate(cx, cy); x.rotate(clamp(d.turnRate * 20 / 3, -35, 35) * R);
    x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.moveTo(-r * 0.65, 0); x.lineTo(r * 0.65, 0); x.moveTo(0, 0); x.lineTo(0, -r * 0.22); x.stroke(); x.restore();
    x.fillStyle = '#222933'; x.fillRect(cx - r * 0.5, cy + r * 0.48, r, r * 0.24);
    x.fillStyle = '#fff'; x.beginPath(); x.arc(cx + clamp(-d.beta / 8, -1, 1) * r * 0.38, cy + r * 0.6, r * 0.1, 0, 7); x.fill();
    ({ cx, cy } = at(4));
    dial(x, cx, cy, r, '');
    x.save(); x.translate(cx, cy); x.rotate(-d.hdg * R);
    const lab = []; for (let i = 0; i <= 12; i++) lab.push(i % 12 === 0 ? 'N' : i === 3 ? 'E' : i === 6 ? 'S' : i === 9 ? 'W' : i * 3);
    ticks(x, 0, 0, r, 12, 0, 360, lab);
    if (d.bug !== undefined && d.bug !== null) { x.rotate(d.bug * R); x.fillStyle = M; x.beginPath(); x.moveTo(0, -r * 0.82); x.lineTo(-6, -r); x.lineTo(6, -r); x.fill(); }
    x.restore();
    x.fillStyle = '#ffb000'; x.beginPath(); x.moveTo(cx, cy - r * 0.45); x.lineTo(cx - 6, cy + r * 0.2); x.lineTo(cx + 6, cy + r * 0.2); x.fill();
    ({ cx, cy } = at(5));
    dial(x, cx, cy, r, `RPM ${Math.round(d.rpm / 10) * 10}`);
    ticks(x, cx, cy, r, 8, 90, 450, ['2', '1.5', '1', '.5', '0', '.5', '1', '1.5', '']);
    needle(x, cx, cy, 270 + clamp(d.vs, -2000, 2000) * 0.09, r * 0.8, 2.5);
    if (!d.power) { x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(0, 0, W, H); }
    x.restore();
  }

  g.Hud = { draw, panel };
})(window);
