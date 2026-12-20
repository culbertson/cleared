// 3D 駕駛艙。每個機型有自己的儀表配置、自動駕駛面板、操作台、側桿或駕駛盤。
// 獨立場景，相機在機長眼睛位置；版面用 844×390 的畫面座標排（px），放到距眼睛 1 公尺的平面上，任何手機比例都對得準。
(function (g) {
  const R = Math.PI / 180, FOV = 58, REF_H = 390, OFFSET = 0.2; // OFFSET：畫面中心下移，讓地平線在上方三成
  const U = 2 * Math.tan(FOV / 2 * R) / REF_H;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const RANGES = [10, 20, 40, 80, 160, 320];
  const D = () => g.CkDraw;

  // ---- 各機型 ----
  // posts：風擋窗柱 [上端左, 上端右, 下端左, 下端右]；top：窗框上緣高度
  const AIRBUS = { fam: 'airbus', panel: 0x46596a, inner: 0x394854, frame: 0x1b1f25, ped: 0x4a5866, stick: 'side', table: true, top: 8, posts: [[30, 58, -30, 4], [690, 712, 750, 790]], pedX: 0.42 };
  const BOEING = { fam: 'boeing', panel: 0x6b675b, inner: 0x57544b, frame: 0x1e1f21, ped: 0x56534a, stick: 'yoke', table: false, top: 10, posts: [[30, 62, -32, 6], [694, 726, 756, 800]], pedX: 0.44 };
  const CFG = {
    A21N: { ...AIRBUS, mcp: 'a320', eng: 'n1', layout: 'airbus' },
    A339: { ...AIRBUS, panel: 0x566676, inner: 0x465462, mcp: 'a330', eng: 'thr', layout: 'airbus', top: 4, posts: [[10, 34, -54, -18], [716, 740, 794, 838]], pedX: 0.46 },
    A359: { ...AIRBUS, panel: 0x222a35, inner: 0x3c4652, ped: 0x252c35, mcp: 'a350', eng: 'thr', layout: 'a350', top: 2, posts: [[6, 40, -60, -14], [712, 748, 800, 856]], pedX: 0.48, mask: true },
    B738: { ...BOEING, panel: 0x6f7170, inner: 0x5e605f, ped: 0x55575a, mcp: 'b737', eng: 'b737', layout: 'b737', top: 30, posts: [[40, 86, -18, 34], [664, 710, 724, 780]], pedX: 0.4, trim: 'big' },
    B77W: { ...BOEING, mcp: 'b777', eng: 'eicas', layout: 'b777', pedX: 0.48 },
    B789: { ...BOEING, panel: 0x2b2f36, inner: 0x3b4048, ped: 0x2a2e35, mcp: 'b787', eng: 'eicas', layout: 'b787', top: -4, posts: [[16, 30, -44, -24], [728, 742, 804, 822]], pedX: 0.48, hud: true },
    A388: { ...AIRBUS, panel: 0x3a4756, inner: 0x333f4c, ped: 0x343d48, mcp: 'a350', eng: 'thr', layout: 'a380', top: 0, posts: [[4, 36, -64, -18], [716, 752, 806, 862]], pedX: 0.5, mask: true, quad: true },
    B748: { ...BOEING, panel: 0x60604f, mcp: 'b777', eng: 'eicas', layout: 'b747', pedX: 0.5, quad: true },
    AT76: { fam: 'atr', panel: 0x4c6272, inner: 0x42545f, frame: 0x25292f, ped: 0x3a4a57, stick: 'atr', table: false, top: 30, posts: [[62, 100, 10, 56], [656, 692, 712, 752]], pedX: 0.36, mcp: 'atr', eng: 'atr', layout: 'atr' },
    trainer: { fam: 'trainer', panel: 0x23272e, inner: 0x2c3036, frame: 0x22252a, ped: 0x1c1f24, stick: 'yoke', pedX: 0.3 }
  };

  for (const [id, base] of [['A20N', 'A21N'], ['B38M', 'B738'], ['A333', 'A339'], ['A35K', 'A359'], ['B78X', 'B789']]) CFG[id] = CFG[base];

  function screen(w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'), tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
    return { c, x, tex };
  }
  const canvasTex = (w, h, fn) => { const s = screen(w, h); fn(s.x); s.tex.needsUpdate = true; return s.tex; };

  // ---- 儀表板上的螢幕配置 ----
  function screensOf(C) {
    const K = D(), fam = C.fam;
    const pfd = x => K.pfd(x, C.d, fam), nd = x => K.nd(x, C.d, fam, C.range);
    const eng = x => C.eng === 'thr' || C.eng === 'n1' ? K.ewdAirbus(x, C.d, C.eng) : C.eng === 'b737' ? K.eng737(x, C.d) : C.eng === 'atr' ? K.ewdAtr(x, C.d) : K.eicas(x, C.d);
    const sys = x => K.system(x, C.d, fam), fms = x => K.fms(x, C.d, fam), stby = x => K.standby(x, C.d);
    const gear = x => K.gearPanel(x, C.d, fam), clock = x => K.clockFace(x, C.d);
    // 名稱、位置（px）、畫布大小、畫法；copy 是共用另一塊螢幕的貼圖（副駕駛側）
    const S = (n, x, y, w, h, cw, ch, draw, o = {}) => ({ n, x, y, w, h, cw, ch, draw, ...o });
    const copy = (of, x, y, w, h) => ({ copy: of, x, y, w, h });
    switch (C.layout) {
      case 'airbus': return [   // PFD、ND、備用儀表、E/WD 與 SD 上下疊、起落架面板
        S('pfd', 250, 212, 128, 128, 320, 320, pfd), S('nd', 382, 212, 128, 128, 320, 320, nd, { hit: 'nd' }),
        S('stby', 516, 213, 36, 36, 160, 160, stby), S('clock', 515, 254, 38, 19, 120, 60, clock, { slow: true }),
        S('eng', 558, 212, 106, 106, 320, 320, eng, { hit: 'eng' }), S('sys', 558, 322, 106, 106, 320, 320, sys, { slow: true }),
        S('gear', 670, 212, 38, 124, 80, 260, gear, { hit: 'sys' }),
        copy('nd', 714, 212, 128, 128), copy('pfd', 846, 212, 128, 128)];
      case 'a350': return [     // 六片大螢幕：機載資訊、PFD（下方備忘欄）、ND（下方垂直剖面）、ECAM、MFD
        S('ois', 112, 212, 128, 128, 320, 320, x => { K.rect(x, 0, 0, 320, 320, '#070b10'); K.sub(x, 80, 0, 1, () => K.aux(x, C.d, 'OIS')); }, { slow: true }),
        S('pfd', 244, 212, 124, 151, 320, 390, x => { K.pfd(x, C.d, fam); K.sub(x, 0, 320, 1, () => K.memoPanel(x, C.d)); }),
        S('nd', 372, 212, 124, 151, 320, 390, x => { K.nd(x, C.d, fam, C.range); K.sub(x, 0, 320, 1, () => vertical(x, C.d)); }, { hit: 'nd' }),
        S('stby', 500, 214, 30, 30, 160, 160, stby),
        S('eng', 534, 212, 112, 112, 320, 320, eng, { hit: 'eng' }), S('mfd', 534, 328, 112, 112, 320, 320, fms, { slow: true, hit: 'fms' }),
        S('gear', 650, 212, 36, 117, 80, 260, gear, { hit: 'sys' }),
        copy('nd', 690, 212, 124, 151), copy('pfd', 818, 212, 124, 151)];
      case 'a380': return [     // 八片直式螢幕：機載資訊、PFD、ND（含垂直剖面）、中央 E/WD 與下方 SD、兩側 MFD
        S('ois', 122, 214, 112, 120, 320, 320, x => { K.rect(x, 0, 0, 320, 320, '#070b10'); K.sub(x, 80, 0, 1, () => K.aux(x, C.d, 'OIS')); }, { slow: true }),
        S('pfd', 240, 208, 112, 156, 320, 430, x => { K.rect(x, 0, 0, 320, 430, '#05080c'); K.pfd(x, C.d, fam); K.sub(x, 0, 320, 1, () => K.memoPanel(x, C.d)); }),
        S('nd', 356, 208, 112, 156, 320, 430, x => { K.nd(x, C.d, fam, C.range); K.sub(x, 0, 320, 1, () => vertical(x, C.d)); }, { hit: 'nd' }),
        S('stby', 473, 214, 34, 34, 160, 160, stby), S('clock', 471, 256, 38, 19, 120, 60, clock, { slow: true }),
        S('eng', 512, 208, 112, 112, 320, 320, eng, { hit: 'eng' }), S('sys', 512, 324, 112, 112, 320, 320, sys, { slow: true }),
        S('mfd', 392, 368, 112, 100, 320, 320, fms, { slow: true, hit: 'fms' }),
        S('gear', 632, 212, 36, 117, 80, 260, gear, { hit: 'sys' }),
        copy('nd', 674, 208, 112, 156), copy('pfd', 790, 208, 112, 156)];
      case 'b747': return [     // PFD、ND、中央上下兩片 EICAS、獨立備用儀表列與襟翼表
        S('pfd', 240, 212, 124, 124, 320, 320, pfd), S('nd', 368, 212, 124, 124, 320, 320, nd, { hit: 'nd' }),
        S('stby', 501, 210, 44, 44, 160, 160, stby), S('clock', 503, 258, 40, 20, 120, 60, clock, { slow: true }),
        S('flap', 501, 282, 44, 44, 100, 100, x => K.flapGauge(x, C.d), { hit: 'sys' }),
        S('eng', 554, 212, 124, 124, 320, 320, eng, { hit: 'eng' }), S('sys', 554, 340, 124, 124, 320, 320, sys, { slow: true }),
        S('gear', 686, 212, 38, 124, 80, 260, gear, { hit: 'sys' }),
        copy('nd', 732, 212, 124, 124), copy('pfd', 860, 212, 124, 124)];
      case 'b737': return [     // PFD、ND、備用儀表＋指針式襟翼表、上下中央顯示器、起落架
        S('pfd', 250, 213, 124, 124, 320, 320, pfd), S('nd', 378, 213, 124, 124, 320, 320, nd, { hit: 'nd' }),
        S('stby', 507, 213, 43, 43, 160, 160, stby), S('flap', 507, 262, 43, 43, 100, 100, x => K.flapGauge(x, C.d), { hit: 'sys' }),
        S('eng', 555, 212, 114, 114, 320, 320, eng, { hit: 'eng' }), S('sys', 555, 330, 114, 114, 320, 320, sys, { slow: true }),
        S('gear', 674, 212, 38, 124, 80, 260, gear, { hit: 'sys' }),
        copy('nd', 716, 213, 124, 124), copy('pfd', 844, 213, 124, 124)];
      case 'b777': return [     // PFD、ND、ISFD、上中央 EICAS、下中央 MFD、起落架
        S('pfd', 248, 212, 128, 128, 320, 320, pfd), S('nd', 380, 212, 128, 128, 320, 320, nd, { hit: 'nd' }),
        S('stby', 513, 213, 38, 38, 160, 160, stby), S('clock', 512, 256, 40, 20, 120, 60, clock, { slow: true }),
        S('eng', 556, 212, 116, 116, 320, 320, eng, { hit: 'eng' }), S('sys', 556, 332, 116, 116, 320, 320, sys, { slow: true }),
        S('gear', 678, 212, 38, 124, 80, 260, gear, { hit: 'sys' }),
        copy('nd', 720, 212, 128, 128), copy('pfd', 852, 212, 128, 128)];
      case 'b787': return [     // 橫式大螢幕：[輔助｜PFD]、ND、[EICAS｜資訊]，下中央 MFD
        S('pfd', 189, 213, 189, 126, 480, 320, x => { K.aux(x, C.d, 'AUX'); K.sub(x, 160, 0, 1, () => K.pfd(x, C.d, fam)); }),
        S('nd', 382, 213, 189, 126, 480, 320, x => { K.rect(x, 0, 0, 480, 320, '#05070a'); K.sub(x, 80, 0, 1, () => K.nd(x, C.d, fam, C.range)); }, { hit: 'nd' }),
        S('stby', 577, 213, 32, 32, 160, 160, stby), S('gear', 578, 250, 30, 97, 80, 260, gear, { hit: 'sys' }),
        S('eng', 614, 213, 189, 126, 480, 320, x => { K.eicas(x, C.d); K.sub(x, 320, 0, 1, () => K.aux(x, C.d, 'INFO')); }, { hit: 'eng' }),
        S('mfd', 446, 346, 108, 108, 320, 320, fms, { slow: true, hit: 'fms' }),
        copy('pfd', 807, 213, 189, 126)];
      case 'atr': return [      // PFD、MFD、中央 EWD、MFD、PFD
        S('pfd', 238, 214, 124, 124, 320, 320, pfd), S('nd', 366, 214, 124, 124, 320, 320, nd, { hit: 'nd' }),
        S('eng', 496, 214, 124, 124, 320, 320, eng, { hit: 'eng' }),
        S('stby', 625, 214, 36, 36, 160, 160, stby), S('gear', 627, 254, 32, 104, 80, 260, gear, { hit: 'sys' }),
        copy('nd', 666, 214, 124, 124), copy('pfd', 794, 214, 124, 124)];
    }
    return [];
  }
  // A350 ND 下方的垂直剖面：目前高度、選定高度與升降趨勢
  function vertical(x, d) {
    const K = D();
    K.rect(x, 0, 0, 320, 70, '#05070a');
    const top = Math.max(4000, Math.ceil(Math.max(d.alt, d.tgtAlt || 0) / 5000) * 5000), y = a => 64 - clamp(a / top, 0, 1) * 54;
    x.strokeStyle = '#59636f'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, 1); x.lineTo(320, 1); x.stroke();
    x.strokeStyle = '#2bff6a'; x.lineWidth = 2; x.beginPath(); x.moveTo(60, y(d.alt)); x.lineTo(300, y(d.alt + d.vs * 4)); x.stroke();
    if (d.tgtAlt !== null) { x.strokeStyle = '#21d4ff'; x.setLineDash([6, 6]); x.beginPath(); x.moveTo(40, y(d.tgtAlt)); x.lineTo(316, y(d.tgtAlt)); x.stroke(); x.setLineDash([]); }
    K.rect(x, 54, y(d.alt) - 3, 12, 6, '#ffdc00');
    K.txt(x, Math.round(top / 100), 22, 12, 11, '#21d4ff'); K.txt(x, '0', 22, 62, 11, '#21d4ff');
  }

  // ---- 面板貼圖：頭頂、刻度牌、鍵盤 ----
  function overheadTex(C) {
    const K = D(), airbus = C.fam !== 'boeing', dark = C.layout === 'a350' || C.layout === 'a380' || C.layout === 'b787';
    return canvasTex(512, 512, x => {
      K.rect(x, 0, 0, 512, 512, dark ? '#2a3038' : C.fam === 'boeing' ? '#5c584e' : '#3f5263');
      let seed = 3; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      const names = C.fam === 'atr' ? ['ELEC', 'FUEL', 'AIR', 'HYD', 'ICE', 'PROP BRK', 'SIGNS', 'EXT LT', 'PRESS', 'FIRE', 'OXY', 'WIPER']
        : C.fam === 'boeing' ? ['FLT CONT', 'FUEL', 'ELEC', 'HYD', 'ANTI ICE', 'APU', 'AIR COND', 'BLEED', 'LIGHTS', 'IRS', 'WIPER', 'ENG START']
          : ['ADIRS', 'FIRE', 'HYD', 'FUEL', 'ELEC', 'AIR COND', 'ANTI ICE', 'SIGNS', 'APU', 'EXT LT', 'OXY', 'WIPER'];
      for (let c = 0; c < 3; c++) for (let r = 0; r < 4; r++) {
        const px = 12 + c * 166, py = 12 + r * 124;
        x.strokeStyle = 'rgba(255,255,255,.3)'; x.lineWidth = 2; x.strokeRect(px, py, 156, 114);
        K.txt(x, names[r * 3 + c], px + 78, py + 14, 14, '#eef1f4');
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
          const bx = px + 14 + i * 47, by = py + 32 + j * 40;
          if (airbus || dark) { K.rect(x, bx, by, 34, 30, '#151a21'); K.rect(x, bx + 6, by + 18, 22, 5, rnd() < 0.25 ? '#2bff6a' : '#475161'); K.rect(x, bx + 8, by + 7, 18, 3, '#8d97a5'); }
          else if (rnd() < 0.3) { x.fillStyle = '#101214'; x.beginPath(); x.arc(bx + 17, by + 15, 15, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(bx + 17, by + 15); x.lineTo(bx + 6 + rnd() * 22, by + 6); x.stroke(); }
          else { x.fillStyle = '#20221f'; x.beginPath(); x.arc(bx + 17, by + 20, 9, 0, 7); x.fill(); x.strokeStyle = '#d6dade'; x.lineWidth = 6; x.lineCap = 'round'; x.beginPath(); x.moveTo(bx + 17, by + 20); x.lineTo(bx + 17, by + (rnd() < 0.5 ? 4 : 10)); x.stroke(); x.lineCap = 'butt'; }
        }
      }
    });
  }
  function quadrantTex(C) {
    const K = D();
    return canvasTex(96, 256, x => {
      K.rect(x, 0, 0, 96, 256, '#15181d');
      const marks = C.fam === 'atr' ? [['PWR', 30], ['FI', 130], ['GI', 170], ['REV', 232]] : [['TOGA', 24], ['FLX MCT', 62], ['CL', 100], ['0', 178], ['REV', 232]];
      for (const [t, y] of marks) { K.rect(x, 0, y - 2, 18, 4, '#fff'); K.txt(x, t, 57, y, t.length > 4 ? 13 : 20, t === 'REV' ? '#ff6b5c' : '#fff'); }
    });
  }
  function keyboardTex() {
    const K = D();
    return canvasTex(256, 128, x => {
      K.rect(x, 0, 0, 256, 128, '#20262e');
      for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) K.rect(x, 8 + c * 24.4, 10 + r * 28, 19, 21, '#d7dbe0');
    });
  }

  function create() {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 2, 0.03, 30);
    camera.rotation.order = 'YXZ';
    let cdus = [], root = null, type = '', aspect = 0, C = null, screens = [], moving = {}, hits = {}, timer = 0, slow = 0, rangeAdj = 0, mats = [];

    const mat = (color, o) => { const m = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, ...o }); m.userData.base = m.color.clone(); mats.push(m); return m; };
    const lit = map => mat(0xffffff, { map });                // 會隨天色變暗的貼圖
    const tex = map => new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide });   // 螢幕：自己發光
    const add = (geo, m, x = 0, y = 0, z = 0, parent = root) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); parent.add(o); return o; };
    const box = (w, h, d, m, x, y, z, parent) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, parent);
    const cyl = (r1, r2, h, m, x, y, z, parent) => add(new THREE.CylinderGeometry(r1, r2, h, 16), m, x, y, z, parent);
    const group = (x, y, z, parent = root) => { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o; };
    let Wr = 844;
    // 畫面座標 → 深度 d 的平面上
    const P = (sx, sy, d = 1) => new THREE.Vector3((sx - Wr / 2) * U * d, (REF_H / 2 - sy - OFFSET * REF_H) * U * d, -d);
    function shape(pts, m, d = 1) {
      const sh = new THREE.Shape(); pts.forEach(([sx, sy], i) => { const p = P(sx, sy, d); if (i) sh.lineTo(p.x, p.y); else sh.moveTo(p.x, p.y); });
      return add(new THREE.ShapeGeometry(sh), m, 0, 0, -d);
    }
    function plate(sx, sy, w, h, m, d = 1) {
      const c = P(sx + w / 2, sy + h / 2, d);
      return add(new THREE.PlaneGeometry(w * U * d, h * U * d), m, c.x, c.y, c.z);
    }
    const quad3 = (p, m, uv) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([p[0], p[1], p[2], p[0], p[2], p[3]].flatMap(v => v), 3));
      if (uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
      return add(geo, m);
    };
    // 中央操作台頂面：前高後低
    const pedY = z => -0.62 + (z + 0.92) * -0.278;
    // 平貼在操作台上的矩形（貼圖上緣朝前）
    const onPed = (x, z, w, d, m, lift = 0.004) => quad3([[x - w / 2, pedY(z + d / 2) + lift, z + d / 2], [x + w / 2, pedY(z + d / 2) + lift, z + d / 2], [x + w / 2, pedY(z - d / 2) + lift, z - d / 2], [x - w / 2, pedY(z - d / 2) + lift, z - d / 2]], m, true);

    function clear() {
      if (!root) return;
      scene.remove(root);
      root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    }

    function windows(jet, cx, sill) {
      const frame = mat(C.frame), top = C.top === undefined ? 8 : C.top;
      shape([[-500, -500], [Wr + 500, -500], [Wr + 500, top - 2], [Wr * 0.7, top + 6], [Wr * 0.3, top + 6], [-500, top - 2]], frame, 1.02);
      if (!jet) {
        shape([[cx + 30, -20], [cx + 58, -20], [cx + 4, sill + 10], [cx - 30, sill + 10]], frame, 1.01);
        shape([[cx + 812, -20], [cx + 842, -20], [cx + 880, sill + 6], [cx + 846, sill + 6]], frame, 1.01);
        shape([[cx + 418, -20], [cx + 428, -20], [cx + 434, 40], [cx + 410, 40]], frame, 1.0);
        return frame;
      }
      for (const [a, b, c, d] of C.posts) shape([[cx + a, -20], [cx + b, -20], [cx + d, sill + 10], [cx + c, sill + 10]], frame, 1.01);
      // 副駕駛側的窗柱（轉頭看得到）
      shape([[cx + 1060, -20], [cx + 1084, -20], [cx + 1130, sill + 10], [cx + 1102, sill + 10]], frame, 1.01);
      // A350 風擋外緣的黑色框
      if (C.mask) for (const [a, b, c, d] of C.posts) { const black = mat(0x07080a); shape([[cx + a - 8, -20], [cx + a, -20], [cx + c, sill + 10], [cx + c - 8, sill + 10]], black, 1.009); shape([[cx + b, -20], [cx + b + 8, -20], [cx + d + 8, sill + 10], [cx + d, sill + 10]], black, 1.009); }
      // 備用磁羅盤
      const comp = C.fam === 'boeing' ? C.posts[1][0] + 4 : 596;
      shape([[cx + comp, top - 4], [cx + comp + 30, top - 4], [cx + comp + 30, top + 26], [cx + comp, top + 26]], mat(0x15181c), 1.0);
      shape([[cx + comp + 6, top + 10], [cx + comp + 24, top + 10], [cx + comp + 24, top + 20], [cx + comp + 6, top + 20]], mat(0xd9dde2), 0.999);
      return frame;
    }

    function build(newType, newAspect) {
      clear();
      root = new THREE.Group(); scene.add(root);
      const d = C && C.d;
      type = newType; aspect = newAspect; Wr = REF_H * aspect; screens = []; moving = {}; hits = {}; mats = []; cdus = [];
      C = { ...(CFG[type] || CFG.A21N), d, range: 40 };
      const jet = type !== 'trainer', cx = (Wr - 844) / 2, inner = mat(C.inner), edge = mat(0x3a414c);
      const sill = jet ? 165 : 215;
      const frame = windows(jet, cx, sill);
      // 遮光板
      const gl = !jet ? [[-500, 232], [cx + 130, 216], [cx + 420, 206], [cx + 710, 216], [Wr + 500, 232], [Wr + 500, 250], [-500, 250]]
        : C.fam === 'airbus' ? [[-500, 188], [cx + 180, 180], [cx + 300, 163], [cx + 700, 163], [cx + 800, 180], [Wr + 500, 188], [Wr + 500, 214], [-500, 214]]
          : [[-500, 186], [cx + 230, 176], [cx + 312, 164], [cx + 684, 164], [cx + 766, 176], [Wr + 500, 186], [Wr + 500, 214], [-500, 214]];
      shape(gl, mat(C.layout === 'a350' || C.layout === 'a380' ? 0x08090c : 0x101216), 0.97);
      const lip = gl.slice(0, jet ? 6 : 5);
      shape(lip.concat(lip.slice().reverse().map(([a, b]) => [a, b + 3])), edge, 0.969);
      // 主儀表板
      shape([[-600, jet ? 208 : 244], [Wr + 600, jet ? 208 : 244], [Wr + 600, 800], [-600, 800]], mat(C.panel), 0.98);

      if (jet) {
        const fcu = screen(720, 72);
        plate(cx + 320, 169, 356, 35.6, tex(fcu.tex), 0.94);
        screens.push({ n: 'fcu', s: fcu, draw: x => D().mcp(x, C.d, C.mcp) });
        hits.fcu = [cx + 320, 163, 356, 46];
        // A350、787 螢幕後面是一整條深色玻璃
        if (C.layout === 'a350' || C.layout === 'b787') plate(cx + 104, 208, 900, C.layout === 'a350' ? 160 : 136, mat(0x08090c), 0.965);
        const made = {};
        for (const S of screensOf(C)) {
          let s;
          if (S.copy) s = made[S.copy]; else { s = screen(S.cw, S.ch); made[S.n] = s; screens.push({ n: S.n, s, draw: S.draw, slow: S.slow }); }
          plate(cx + S.x - 3, S.y - 3, S.w + 6, S.h + 6, mat(0x0b0d10), 0.95);
          plate(cx + S.x, S.y, S.w, S.h, tex(s.tex), 0.94);
          if (S.hit && !hits[S.hit]) hits[S.hit] = [cx + S.x, S.y, S.w, S.h];
        }
        // 787 抬頭顯示器：機長正前方的透明玻璃
        if (C.hud) {
          const s = screen(320, 240);
          plate(cx + 355, 67, 134, 100, new THREE.MeshBasicMaterial({ map: s.tex, transparent: true, depthWrite: false }), 0.9);
          screens.push({ n: 'hud', s, draw: x => D().hudGlass(x, C.d) });
          const arm = mat(0x17191d);
          shape([[cx + 351, 63], [cx + 493, 63], [cx + 493, 68], [cx + 351, 68]], arm, 0.899);
          shape([[cx + 408, -30], [cx + 436, -30], [cx + 428, 65], [cx + 416, 65]], arm, 0.899);
        }
      } else {
        const six = screen(1008, 176); plate(cx + 194, 252, 552, 96.4, tex(six.tex), 0.94);
        const radio = screen(256, 96); plate(cx + 540, 214, 128, 30, tex(radio.tex), 0.94);
        screens.push({ n: 'six', s: six, draw: x => g.Hud.panel(x, 0, 0, 1008, 176, C.d) }, { n: 'radio', s: radio, slow: true, draw: x => D().radioPanel(x, C.d) });
      }

      // 側窗與艙壁（轉頭看得到）
      const top = (REF_H / 2 - 8 - OFFSET * REF_H) * U, low = (REF_H / 2 - sill - 12 - OFFSET * REF_H) * U;
      const xl = -(Wr / 2 + 80) * U, xr = (Wr / 2 + 420) * U;
      for (const [wx, k] of [[xl, -1], [xr, 1]]) {
        const front = -1.05, back = 0.75, q = (z0, y0, z1, y1, m, dx = 0) => quad3([[wx + dx, y0, z0], [wx + dx, y0, z1], [wx + dx, y1, z1], [wx + dx, y1, z0]], m);
        q(front, -1.3, back, low, inner);
        q(front, top, back, 1.2, inner);
        for (const z of [-0.42, 0.22]) q(z, low, z + 0.06, top, frame);
        q(0.5, low, back, top, inner);
        q(front, low - 0.035, back, low, edge, -k * 0.004);
      }
      quad3([[xl, -1.3, 0.75], [xr, -1.3, 0.75], [xr, 1.2, 0.75], [xl, 1.2, 0.75]], inner);
      quad3([[xl, -1.25, 0.75], [xr, -1.25, 0.75], [xr, -1.25, -1.05], [xl, -1.25, -1.05]], mat(0x171a1f));
      // 頭頂面板
      quad3([[xl, top, -1.02], [xr, top, -1.02], [xr, top + 0.34, -0.3], [xl, top + 0.34, -0.3]], inner);
      if (jet) {
        const w = C.layout === 'b737' || C.fam === 'atr' ? 0.62 : 0.75, mid = C.pedX * 0.6;
        quad3([[mid - w, top + 0.016, -0.96], [mid + w, top + 0.016, -0.96], [mid + w, top + 0.331, -0.3], [mid - w, top + 0.331, -0.3]], lit(overheadTex(C)), true);
      }
      quad3([[xl, top + 0.34, -0.3], [xr, top + 0.34, -0.3], [xr, top + 0.34, 0.75], [xl, top + 0.34, 0.75]], inner);

      pedestal(jet);
      controls(jet, xl);
      timer = 0; slow = 0;
    }

    // ---- 中央操作台 ----
    function pedestal(jet) {
      const px = C.pedX, black = mat(0x14161a), metal = mat(0xb9c0c9), white = mat(0xe4e7ea), grey = mat(0x6d747d), red = mat(0xb8362c);
      const wide = jet ? 0.5 : 0.24;
      quad3([[px - wide / 2, -0.62, -0.92], [px + wide / 2, -0.62, -0.92], [px + wide / 2, -0.82, -0.2], [px - wide / 2, -0.82, -0.2]], mat(C.ped));
      for (const k of [-1, 1]) quad3([[px + k * wide / 2, -0.62, -0.92], [px + k * wide / 2, -0.82, -0.2], [px + k * wide / 2, -1.25, -0.2], [px + k * wide / 2, -1.25, -0.92]], mat(0x1d2229));
      const lever = x => group(x, pedY(-0.52), -0.52);
      if (!jet) {
        const gp = lever(px); box(0.028, 0.2, 0.028, metal, 0, 0.1, 0, gp); box(0.075, 0.055, 0.07, black, 0, 0.21, 0, gp);
        moving.levers = [gp];
        return;
      }
      // 油門台
      if (C.fam === 'airbus') {
        // 兩支寬握把推力桿，旁邊是卡槽刻度牌
        moving.levers = (C.quad ? [-0.069, -0.023, 0.023, 0.069] : [-0.045, 0.045]).map(dx => {
          const gp = lever(px + dx), knob = mat(0x2a2f37);
          box(0.022, 0.15, 0.03, metal, 0, 0.075, 0, gp);
          box(C.quad ? 0.04 : 0.07, 0.05, 0.075, knob, 0, 0.165, 0, gp);
          cyl(0.02, 0.02, C.quad ? 0.04 : 0.07, knob, 0, 0.19, 0, gp).rotation.z = Math.PI / 2;
          box(0.016, 0.02, 0.02, red, dx > 0 ? 0.04 : -0.04, 0.165, 0, gp);      // 自動推力解除鈕
          return gp;
        });
        for (const k of [-1, 1]) onPed(px + k * 0.108, -0.52, 0.045, 0.17, lit(quadrantTex(C)), 0.006);
      } else if (C.fam === 'boeing') {
        moving.reversers = [];
        moving.levers = (C.quad ? [-0.069, -0.023, 0.023, 0.069] : [-0.045, 0.045]).map(dx => {
          const gp = lever(px + dx);
          box(0.018, 0.2, 0.022, metal, 0, 0.1, 0, gp);
          box(C.quad ? 0.038 : 0.062, 0.05, 0.05, white, 0, 0.215, 0.004, gp);
          box(0.012, 0.022, 0.016, black, dx > 0 ? 0.037 : -0.037, 0.215, 0.004, gp);
          // 反推桿：掛在推力桿前方，拉反推時往上翻起
          const rv = group(0, 0.2, -0.028, gp);
          box(0.014, 0.1, 0.012, grey, 0, -0.05, -0.008, rv); box(0.05, 0.02, 0.025, mat(0x50565e), 0, -0.1, -0.008, rv);
          moving.reversers.push(rv);
          return gp;
        });
      } else {
        // ATR：兩支功率桿、兩支狀況桿
        moving.levers = [-0.085, -0.03].map(dx => { const gp = lever(px + dx); box(0.016, 0.19, 0.02, metal, 0, 0.095, 0, gp); box(0.048, 0.045, 0.05, black, 0, 0.2, 0, gp); return gp; });
        for (const dx of [0.04, 0.085]) { const gp = lever(px + dx); box(0.012, 0.15, 0.016, metal, 0, 0.075, 0, gp); box(0.034, 0.05, 0.034, white, 0, 0.16, 0, gp); gp.rotation.x = -0.25; }
        onPed(px - 0.14, -0.52, 0.045, 0.17, lit(quadrantTex(C)), 0.006);
      }
      // 襟翼手柄（右）與擾流板手柄（左）
      moving.flap = group(px + 0.17, pedY(-0.44), -0.44);
      box(0.014, 0.1, 0.018, metal, 0, 0.05, 0, moving.flap);
      if (C.fam === 'airbus') cyl(0.028, 0.028, 0.03, white, 0, 0.11, 0, moving.flap).rotation.z = Math.PI / 2; else box(0.06, 0.02, 0.05, white, 0, 0.11, 0, moving.flap);
      if (C.fam !== 'atr') {
        moving.spoiler = group(px - 0.17, pedY(-0.5), -0.5);
        box(0.012, 0.13, 0.016, metal, 0, 0.065, 0, moving.spoiler); box(C.fam === 'boeing' ? 0.03 : 0.07, 0.022, 0.03, C.fam === 'boeing' ? white : black, 0, 0.135, 0, moving.spoiler);
      }
      // 配平輪
      if (C.fam === 'airbus' || C.trim === 'big') {
        const r = C.trim === 'big' ? 0.11 : 0.072, off = C.trim === 'big' ? 0.235 : 0.148;
        moving.wheels = [-1, 1].map(k => {
          const gp = group(px + k * off, pedY(-0.6) - r * 0.15, -0.6);
          cyl(r, r, 0.028, black, 0, 0, 0, gp).rotation.z = Math.PI / 2;
          // 輪面上的白色記號：轉動時看得出來
          for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.5; box(0.031, r * 0.4, 0.014, white, 0, Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, gp).rotation.x = a; }
          return gp;
        });
      }
      // 電腦鍵盤與畫面：空巴 MCDU、波音 CDU、ATR MCDU；A350 是鍵盤加軌跡球（MFD 在儀表板上）
      for (const k of [-1, 1]) {
        const x = px + k * 0.125;
        if (C.layout === 'a350' || C.layout === 'a380') { cdus.push(onPed(x, -0.8, 0.16, 0.09, lit(keyboardTex()))); add(new THREE.SphereGeometry(0.028, 14, 10), mat(0x2b3038), x, pedY(-0.71) + 0.012, -0.71); box(0.08, 0.02, 0.06, black, x, pedY(-0.67), -0.67); continue; }
        const s = screen(320, 320);
        cdus.push(onPed(x, -0.82, 0.17, 0.13, tex(s.tex), 0.012));
        screens.push({ n: 'cdu' + k, s, slow: true, draw: c => D().fms(c, C.d, C.fam) });
        cdus.push(onPed(x, -0.7, 0.17, 0.075, lit(keyboardTex()), 0.012));
      }
      // 引擎開關：空巴是旋鈕，波音是燃油控制開關
      onPed(px, -0.34, 0.2, 0.06, mat(0x20242b), 0.002);
      moving.masters = [-0.045, 0.045].map(dx => {
        const gp = group(px + dx, pedY(-0.34) + 0.008, -0.34);
        if (C.fam === 'airbus') { cyl(0.018, 0.022, 0.035, white, 0, 0.018, 0, gp); box(0.008, 0.008, 0.04, black, 0, 0.038, 0, gp); }
        else { box(0.012, 0.055, 0.012, metal, 0, 0.028, 0, gp); box(0.026, 0.022, 0.026, C.fam === 'atr' ? white : red, 0, 0.06, 0, gp); }
        return gp;
      });
      // 無線電與停機煞車
      const radio = screen(256, 96); onPed(px, -0.255, 0.2, 0.075, tex(radio.tex), 0.008);
      screens.push({ n: 'radio', s: radio, slow: true, draw: c => D().radioPanel(c, C.d) });
      moving.park = group(px + 0.19, pedY(-0.3), -0.3);
      box(0.012, 0.06, 0.012, metal, 0, 0.03, 0, moving.park); box(0.05, 0.022, 0.03, red, 0, 0.065, 0, moving.park);
    }

    // ---- 側桿、駕駛盤、折疊桌 ----
    function controls(jet, xl) {
      const black = mat(0x14161a), dark = mat(0x222831);
      const stick = group(0, 0, 0); moving.stick = stick; moving.yoke = C.stick !== 'side';
      if (C.stick === 'side') {
        stick.position.set(xl + 0.2, -0.72, -0.42);
        cyl(0.022, 0.03, 0.15, black, 0, 0.075, 0, stick);
        const grip = add(new THREE.SphereGeometry(0.042, 14, 10), mat(0x2b3038), 0, 0.17, 0, stick); grip.scale.set(0.85, 1.5, 1);
        box(0.014, 0.014, 0.014, mat(0xb8362c), 0.012, 0.225, 0.01, stick);
        box(0.2, 0.03, 0.24, dark, xl + 0.2, -0.74, -0.42);
        // 鼻輪轉向手輪
        cyl(0.05, 0.05, 0.02, black, xl + 0.16, -0.66, -0.64).rotation.x = 0.5;
      } else {
        const atr = C.stick === 'atr';
        stick.position.set(0, -0.62, -0.62);
        cyl(0.028, 0.042, 0.55, mat(0x2a2d32), 0, -0.28, 0, stick);
        box(atr ? 0.3 : 0.2, 0.04, 0.045, black, 0, 0, 0, stick);
        box(0.09, 0.07, 0.03, mat(0x33373e), 0, 0.01, 0.02, stick);
        for (const k of [-1, 1]) {
          if (atr) { box(0.04, 0.17, 0.045, black, k * 0.165, 0.075, 0, stick); box(0.07, 0.035, 0.045, black, k * 0.14, 0.155, 0, stick); }
          else {
            // 波音的 W 形盤面：兩側先斜向外再往上
            box(0.11, 0.04, 0.045, black, k * 0.14, 0.022, 0, stick).rotation.z = k * 0.5;
            box(0.042, 0.13, 0.048, black, k * 0.19, 0.1, 0, stick);
          }
        }
        if (jet) cyl(0.06, 0.06, 0.022, black, xl + 0.18, -0.66, -0.56).rotation.x = 0.45;   // 鼻輪轉向手輪
      }
      // 空巴機長前方的折疊桌（含鍵盤）
      if (C.table) {
        quad3([[-0.24, -0.66, -0.92], [0.22, -0.66, -0.92], [0.22, -0.7, -0.66], [-0.24, -0.7, -0.66]], mat(0x59636e));
        quad3([[-0.16, -0.684, -0.72], [0.14, -0.684, -0.72], [0.14, -0.663, -0.86], [-0.16, -0.663, -0.86]], lit(keyboardTex()), true);
      }
    }

    // 推力桿位置：-1（最大反推）～1（起飛推力）
    function leverPos(d) {
      if (d.reverse) return -d.rev;
      if (C.fam === 'airbus') {
        // 空巴的自動推力不會推動推力桿：空中接上時停在 CL 卡槽
        if (d.athr && !d.onGround) return 0.7;
        return d.throttle > 0.92 ? 0.7 + (d.throttle - 0.92) / 0.08 * 0.3 : d.throttle / 0.92 * 0.7;
      }
      return d.throttle;
    }

    function update(d, dt) {
      const a = Math.round(d.aspect * 100) / 100;
      if (!root || d.type !== type || a !== aspect) build(d.type, a);
      C.d = d;
      const pos = leverPos(d), ease = Math.min(1, dt * 8);
      for (const gp of moving.levers) gp.rotation.x += ((pos >= 0 ? 0.5 - pos * 0.95 : 0.5 - pos * 0.32) - gp.rotation.x) * ease;
      // 波音的反推桿
      for (const rv of moving.reversers || []) rv.rotation.x += ((d.reverse ? -1.1 - d.rev * 1.2 : 0) - rv.rotation.x) * ease;
      if (moving.flap) moving.flap.rotation.x += (-0.45 + (d.flapN > 1 ? d.flapIdx / (d.flapN - 1) : 0) * 0.95 - moving.flap.rotation.x) * ease;
      if (moving.spoiler) moving.spoiler.rotation.x += ((d.spoiler ? 0.55 : d.spoilArm ? -0.2 : -0.45) - moving.spoiler.rotation.x) * ease;
      for (const w of moving.wheels || []) w.rotation.x = -(d.trim || 0) * 1.3;
      (moving.masters || []).forEach((gp, i) => { if (C.fam === 'airbus') gp.rotation.y = d.eng[i] ? 0 : Math.PI / 2; else gp.rotation.x = d.eng[i] ? -0.45 : 0.45; });
      if (moving.park) moving.park.rotation.x = d.brake ? 0.6 : -0.3;
      if (moving.yoke) { moving.stick.rotation.z = -d.aileron * 0.6; moving.stick.position.z = -0.62 + d.elevator * 0.08; }
      else { moving.stick.rotation.z = -d.aileron * 0.3; moving.stick.rotation.x = d.elevator * 0.3; }
      // 天黑時艙內變暗，螢幕不變
      const light = d.light === undefined ? 1 : d.light;
      for (const m of mats) m.color.copy(m.userData.base).multiplyScalar(0.22 + 0.78 * light);

      timer -= dt; slow -= dt; if (timer > 0) return;
      timer = 1 / 15;
      const doSlow = slow <= 0; if (doSlow) slow = 0.3;
      if (type !== 'trainer') {
        const w = d.plan && d.plan[d.wp], nm = w ? Math.hypot(w.e - d.e, w.n - d.n) / 1852 : 20;
        const i = RANGES.findIndex(r => r >= nm * 1.15), auto = d.onGround ? 0 : i < 0 ? RANGES.length - 1 : i;
        C.range = RANGES[clamp(auto + rangeAdj, 0, RANGES.length - 1)];
      }
      for (const sc of screens) {
        if (sc.slow && !doSlow) continue;
        const x = sc.s.x;
        if (d.power || sc.n === 'gear' || sc.n === 'flap' || sc.n === 'six') sc.draw(x);
        else { x.clearRect(0, 0, sc.s.c.width, sc.s.c.height); if (sc.n !== 'hud') { x.fillStyle = '#000'; x.fillRect(0, 0, sc.s.c.width, sc.s.c.height); } }
        sc.s.tex.needsUpdate = true;
      }
    }

    // 點儀表：畫面座標（app 寬高）→ 哪一塊
    function hit(x, y, H, pedOnly) {
      const sx = x * REF_H / H, sy = y * REF_H / H;
      if (!pedOnly) for (const [name, [a, b, w, h]] of Object.entries(hits)) if (sx >= a && sx <= a + w && sy >= b && sy <= b + h) return name;
      // 中央操作台的電腦是立體的，投影到畫面上再比
      const v = new THREE.Vector3(), box = new THREE.Box3();
      camera.updateMatrixWorld();
      for (const m of cdus) {
        if (!m) continue;
        box.setFromObject(m); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, behind = false;
        for (let i = 0; i < 8; i++) {
          v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(camera.matrixWorldInverse);
          if (v.z > -0.05) behind = true;
          v.applyMatrix4(camera.projectionMatrix);
          const px = (v.x + 1) / 2 * Wr, py = (1 - v.y) / 2 * REF_H;
          x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
        }
        if (!behind && sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) return 'fms';
      }
      return null;
    }
    const cycleRange = () => { rangeAdj = rangeAdj >= 2 ? -2 : rangeAdj + 1; timer = 0; return rangeAdj; };

    return { scene, camera, update, hit, cycleRange };
  }

  g.Cockpit = { create, FOV, OFFSET };
})(window);
