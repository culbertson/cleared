// 地勤：人員、車輛、後推拖車、停靠導引牌。車輛都是自己畫的簡化造型。
(function (g) {
  const Nav = g.Nav, F = g.Airfield;
  const rad = d => d * Math.PI / 180;
  const v3 = (e, h, n) => new THREE.Vector3(e, h, -n);

  // 在某個位置與朝向上畫車：x 右、z 前、h 高
  function at(S, pose) {
    const P = (x, z, h = 0) => ({ ...Nav.off(Nav.off(pose, pose.hdg, z), pose.hdg + 90, x), h });
    return {
      P,
      box: (x, z, h, w, t, d, color) => S.box(P(x, z, h), pose.hdg, w, t, d, color),
      beam: (a, b, w, t, color) => S.beam(P(a[0], a[1], a[2]), P(b[0], b[1], b[2]), w, t, color),
      cyl: (x, z, h, r0, r1, t, color, n) => S.cyl(P(x, z, h), r0, r1, t, color, n),
      wheel: (x, z, r, w = 0.35) => S.drum(P(x, z, r), pose.hdg + 90, r, w, 0x17191d, 9),
      tank: (x, z, h, r, len, color) => S.drum(P(x, z, h), pose.hdg, r, len, color, 12)
    };
  }
  const WHITE = 0xeef0f2, DARK = 0x2b3038, GLASS = 0x223446, YEL = 0xf0b51e, ORG = 0xf07818, GRN = 0x1f8a5a, BLUE = 0x2f6aa8, BAG = [0x2d3f6b, 0x7a2f2f, 0x333333, 0x4d6b3c, 0x8a6a3a];

  const wheels = (V, w, zs, r, tw) => { for (const z of zs) for (const k of [-1, 1]) V.wheel(k * w / 2, z, r, tw); };
  const cab = (V, z, h, w, color) => { V.box(0, z, h, w, 0.8, 1.9, color); V.box(0, z, h + 0.8, w - 0.05, 0.75, 1.85, GLASS); V.box(0, z, h + 1.55, w, 0.15, 1.95, color); V.box(0, z, h + 1.72, 0.5, 0.18, 0.2, ORG); };

  const BUILD = {
    tug(S, pose) {
      const V = at(S, pose);
      V.box(0, 0, 0.5, 3.5, 0.75, 6.4, YEL); V.box(0, 0, 1.25, 3.2, 0.25, 6, DARK);
      V.box(0, -2.1, 1.5, 2.9, 0.55, 1.9, YEL); V.box(0, -2.1, 2.05, 2.75, 0.8, 1.75, GLASS); V.box(0, -2.1, 2.85, 2.9, 0.14, 1.95, YEL); V.box(0, -2.1, 3, 0.6, 0.2, 0.25, ORG);
      V.box(0, 3.1, 0.55, 3.55, 0.3, 0.25, DARK);
      wheels(V, 3.3, [-2, 2], 0.72, 0.6);
    },
    belt(S, pose) {
      const V = at(S, pose);
      V.box(0, -1, 0.45, 2.1, 0.5, 5.6, WHITE); V.box(-0.6, -2.6, 0.95, 0.9, 1.3, 1.4, WHITE); V.box(-0.6, -2.6, 1.55, 0.92, 0.6, 1.42, GLASS);
      V.beam([0.35, -4.2, 0.95], [0.35, 3.4, 2.7], 1.2, 0.2, DARK);
      for (const k of [-0.32, 1.02]) V.beam([k, -4.2, 1.15], [k, 3.4, 2.9], 0.08, 0.18, YEL);
      for (let i = 0; i < 3; i++) { const f = 0.18 + i * 0.28; V.box(0.35, -4.2 + 7.6 * f, 1.18 + 1.75 * f, 0.6, 0.38, 0.75, BAG[i]); }
      V.beam([0.35, 0.2, 0.9], [0.35, 1.4, 2.2], 0.2, 0.2, 0x8d939c);
      wheels(V, 2.1, [-3, 1], 0.45);
    },
    loader(S, pose) {
      const V = at(S, pose);
      V.box(0, 0, 0.5, 3.4, 0.6, 7.6, WHITE); V.box(1.35, -1.4, 1.1, 0.7, 1.5, 1.2, WHITE); V.box(1.35, -1.4, 1.8, 0.72, 0.65, 1.22, GLASS);
      for (const x of [-1.2, 1.2]) { V.beam([x, -0.2, 1.05], [x, 3.4, 2.75], 0.18, 0.18, 0x8d939c); V.beam([x, 3.4, 1.05], [x, -0.2, 2.75], 0.18, 0.18, 0x8d939c); }
      V.box(0, 1.8, 2.95, 3.3, 0.25, 4.2, DARK); V.box(0, 1.9, 3.2, 1.55, 1.6, 2, 0xb9bfc7); V.box(0, 1.9, 4.8, 1.6, 0.08, 2.05, BLUE);
      wheels(V, 3.2, [-2.6, 2.6], 0.5, 0.45);
    },
    carts(S, pose) {
      const V = at(S, pose);
      V.box(0, 4.6, 0.4, 1.4, 0.7, 2.4, GRN); V.box(0, 4.2, 1.1, 1.3, 0.9, 1.1, GLASS); V.box(0, 4.2, 2, 1.4, 0.1, 1.2, GRN);
      wheels(V, 1.5, [3.8, 5.4], 0.34, 0.25);
      for (let i = 0; i < 3; i++) {
        const z = 1.3 - i * 3.1;
        V.box(0, z, 0.55, 1.9, 0.14, 2.5, 0x8d939c); V.box(0, z + 1.4, 0.55, 0.12, 0.12, 0.6, DARK);
        for (let j = 0; j < 4; j++) V.box((j % 2 - 0.5) * 0.85, z + (j < 2 ? -0.55 : 0.55), 0.69, 0.75, 0.45 + (i + j) % 3 * 0.12, 0.9, BAG[(i + j) % 5]);
        for (const x of [-0.9, 0.9]) for (const dz of [-1.15, 1.15]) V.box(x, z + dz, 0.69, 0.07, 1.25, 0.07, 0x8d939c);
        V.box(0, z, 1.94, 2, 0.12, 2.6, BLUE);
        wheels(V, 1.8, [z - 0.8, z + 0.8], 0.3, 0.2);
      }
    },
    fuel(S, pose) {
      const V = at(S, pose);
      V.box(0, 0, 0.7, 2.3, 0.35, 8.4, DARK); cab(V, 3.4, 1.05, 2.5, WHITE);
      V.tank(0, -1.1, 2.2, 1.18, 5.8, WHITE); V.tank(0, -1.1, 2.2, 1.21, 0.7, GRN);
      V.box(1.15, -3.6, 1.05, 0.5, 0.9, 1.1, 0x8d939c); V.box(0, -4.15, 0.6, 2.4, 0.2, 0.15, 0xc8362c);
      wheels(V, 2.3, [-3, -1.7, 3.2], 0.55, 0.4);
    },
    gpu(S, pose) {
      const V = at(S, pose);
      V.box(0, 0, 0.35, 1.7, 1.25, 2.6, YEL); V.box(0, -0.4, 1.6, 1.4, 0.2, 1.2, DARK); V.box(0, 1.5, 0.55, 0.1, 0.1, 0.9, DARK);
      wheels(V, 1.6, [-0.8, 0.8], 0.32, 0.22);
    },
    catering(S, pose, sill) {
      const V = at(S, pose);
      V.box(0, -0.4, 0.65, 2.3, 0.35, 7.4, DARK); cab(V, 3.1, 1, 2.45, WHITE);
      const h = Math.max(1.7, sill - 0.15);
      for (const x of [-0.9, 0.9]) { V.beam([x, -3.2, 1], [x, 0.8, h], 0.16, 0.16, 0x8d939c); V.beam([x, 0.8, 1], [x, -3.2, h], 0.16, 0.16, 0x8d939c); }
      V.box(0, -1.1, h, 2.5, 2.3, 4.8, WHITE); V.box(0, -1.1, h + 0.8, 2.52, 0.45, 4.82, BLUE); V.box(0, 2, h, 1.6, 0.12, 1.5, 0x8d939c);
      wheels(V, 2.3, [-2.9, 2.6], 0.5, 0.4);
    },
    // 客梯車：車頭朝機身，梯子頂端在車頭前方
    stairs(S, pose, sill) {
      const V = at(S, pose), len = Math.max(2.2, sill * 1.45), z0 = 2.2 - len;
      V.box(0, z0 / 2 + 0.3, 0.45, 2, 0.45, len + 0.6, WHITE); V.box(-0.6, z0 + 0.4, 0.9, 0.8, 1.2, 1.1, WHITE); V.box(-0.6, z0 + 0.4, 1.5, 0.82, 0.5, 1.12, GLASS);
      const steps = Math.max(4, Math.round(sill / 0.28));
      for (let i = 0; i < steps; i++) V.box(0.3, z0 + len * (i + 0.5) / steps, sill * (i + 1) / steps - 0.12, 1.3, 0.12, len / steps + 0.08, 0x9aa1a9);
      V.box(0.3, 2.65, sill - 0.14, 1.5, 0.14, 0.9, 0x9aa1a9);
      for (const x of [-0.4, 1]) { V.beam([x, z0, 1.1], [x, 2.2, sill + 1.05], 0.07, 0.09, BLUE); V.beam([x, 2.2, sill + 1.05], [x, 3.05, sill + 1.05], 0.07, 0.09, BLUE); }
      wheels(V, 2, [z0 + 0.5, 1.2], 0.45);
    },
    bus(S, pose) {
      const V = at(S, pose);
      V.box(0, 0, 0.45, 3, 0.95, 13, WHITE); V.box(0, 0, 1.4, 2.96, 1.15, 12.8, GLASS); V.box(0, 0, 2.55, 3, 0.45, 13, WHITE); V.box(0, 0, 0.95, 3.04, 0.22, 13.04, BLUE);
      for (let z = -5.4; z <= 5.4; z += 2.7) V.box(0, z, 1.4, 3, 1.15, 0.18, WHITE);
      wheels(V, 2.8, [-4.4, 4.4], 0.5, 0.4);
    },
    // 空調車：黃色箱體＋一條接到機腹的風管
    acu(S, pose) {
      const V = at(S, pose);
      V.box(0, 0, 0.55, 2.1, 1.6, 3.4, 0xd9dde2); V.box(0, -0.6, 2.15, 1.7, 0.25, 1.4, DARK); cab(V, 2.6, 0.55, 2.1, WHITE);
      for (let i = 0; i < 6; i++) V.cyl(-1.4 - i * 0.55, -0.6, 0.1 + (i > 3 ? (i - 3) * 0.55 : 0), 0.22, 0.22, 0.42, YEL, 7);
      wheels(V, 2, [-1.1, 2.6], 0.45);
    },
    // 除冰車：長吊臂把人籃舉到機翼上方
    deice(S, pose) {
      const V = at(S, pose);
      V.box(0, 0, 0.7, 2.4, 0.5, 7.6, ORG); cab(V, 3, 1.2, 2.45, WHITE); V.tank(0, -1.4, 2.1, 0.95, 4, WHITE);
      V.beam([0, -1.6, 3], [0, 1.2, 7.4], 0.45, 0.45, 0xf0f2f4); V.beam([0, 1.2, 7.4], [0, 5.4, 8.2], 0.32, 0.32, 0xf0f2f4);
      V.box(0, 5.8, 7.6, 1.2, 0.9, 1, BLUE); V.box(0, 5.8, 8.5, 0.5, 0.6, 0.5, ORG);
      wheels(V, 2.4, [-2.8, 2.6], 0.55, 0.45);
    },
    followme(S, pose) {
      const V = at(S, pose);
      V.box(0, 0, 0.45, 2, 0.75, 4.6, YEL); V.box(0, -0.2, 1.2, 1.9, 0.62, 2.3, GLASS); V.box(0, -0.2, 1.82, 1.92, 0.12, 2.35, YEL);
      for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) V.box((i - 2) * 0.4, -2.32, 0.5 + j * 0.3, 0.4, 0.3, 0.05, (i + j) % 2 ? DARK : YEL);
      V.box(0, -0.6, 1.94, 1.7, 0.75, 0.14, DARK); V.box(0, -0.68, 2.05, 1.5, 0.5, 0.03, 0xfff2b0); V.box(0, 0.2, 1.94, 1.1, 0.18, 0.28, ORG);
      wheels(V, 1.85, [-1.45, 1.5], 0.38, 0.28);
    },
    ambulance(S, pose) {
      const V = at(S, pose);
      V.box(0, -0.6, 0.55, 2.2, 2, 4.2, WHITE); cab(V, 2.3, 0.55, 2.15, WHITE);
      V.box(0, -0.6, 1.35, 2.24, 0.3, 4.22, 0xc8362c); for (const x of [-1.12, 1.12]) { V.box(x, -0.6, 1.8, 0.03, 0.7, 0.24, 0xc8362c); V.box(x, -0.6, 2.03, 0.03, 0.24, 0.7, 0xc8362c); }
      V.box(0, -0.2, 2.58, 1.3, 0.2, 0.35, 0x2f6aff);
      wheels(V, 2.05, [-1.9, 1.9], 0.42, 0.3);
    },
    // 機場消防車：六輪、車頂水砲
    firetruck(S, pose) {
      const V = at(S, pose), RED = 0xc4261d;
      V.box(0, -0.6, 0.8, 3, 2.3, 8.2, RED); V.box(0, 4.1, 0.8, 3, 1, 1.9, RED); V.box(0, 4.1, 1.8, 2.95, 1.1, 1.85, GLASS); V.box(0, 4.1, 2.9, 3, 0.2, 1.95, RED);
      V.box(0, -0.6, 1.5, 3.04, 0.25, 8.22, WHITE); V.beam([0, 2.6, 3.4], [0, 5.3, 3.9], 0.28, 0.28, 0x8d939c); V.box(0, 2.4, 3.1, 0.7, 0.5, 0.7, DARK); V.box(0, 3.9, 3.12, 1.6, 0.22, 0.3, 0x2f6aff);
      wheels(V, 3.05, [-3.4, -1.6, 3], 0.75, 0.55);
    },
    cone(S, pose) { const V = at(S, pose); V.box(0, 0, 0, 0.45, 0.06, 0.45, DARK); V.cyl(0, 0, 0.06, 0.17, 0.11, 0.3, ORG, 8); V.cyl(0, 0, 0.36, 0.11, 0.08, 0.16, WHITE, 8); V.cyl(0, 0, 0.52, 0.08, 0.02, 0.22, ORG, 8); },
    chock(S, pose) { const V = at(S, pose); V.box(0, 0, 0, 0.7, 0.14, 0.34, YEL); V.box(0, 0, 0.14, 0.7, 0.12, 0.18, YEL); },
    // 站著的地勤（不動的）
    worker(S, pose, vest = ORG) {
      const V = at(S, pose);
      for (const x of [-0.13, 0.13]) V.box(x, 0, 0, 0.18, 0.86, 0.22, 0x1f2a44);
      V.box(0, 0, 0.86, 0.5, 0.64, 0.3, vest); V.box(0, 0, 1.08, 0.52, 0.09, 0.32, 0xe8f0f0);
      for (const x of [-0.33, 0.33]) V.box(x, 0, 0.84, 0.13, 0.64, 0.16, vest);
      V.box(0, 0, 1.53, 0.25, 0.26, 0.25, 0xd9a47a); V.cyl(0, 0, 1.76, 0.17, 0.09, 0.13, WHITE, 8);
    }
  };

  // 一架飛機停著時周圍要放什麼。回傳 [{kind, x 右, z 前, yaw, extra, fixed(不開走)}]
  function layout(type, hasBridge) {
    const G = F.geom(type), S = G.spec, list = [];
    const add = (kind, x, z, yaw = 0, extra, fixed) => list.push({ kind, x, z, yaw, extra, fixed });
    if (!S) {
      if (type === 'AT76' || type === 'ATR') {
        for (const x of [-2, 2]) { add('chock', x, -0.6, 0, null, true); add('chock', x, -2.2, 0, null, true); }
        for (const x of [-14, 14]) add('cone', x, -1.5, 0, null, true);
        add('cone', 0, -18, 0, null, true); add('gpu', -4.5, 9); add('stairs', -(G.R + 3.2), G.nose - 21, 90, G.sill); add('carts', -10, 9, 90); add('fuel', 11, -6); add('belt', -(G.R + 4.3), G.nose - 4, 90); add('worker', -6, 10, 130); add('worker', 7, -3, -90);
      } else {
        add('chock', -1.25, 0.1, 0, null, true); add('chock', 1.25, 0.1, 0, null, true); add('cone', -6.5, -0.3, 0, null, true); add('cone', 6.5, -0.3, 0, null, true); add('fuel', 11, 1, 0); add('worker', 5, 3.5, -130);
      }
      return list;
    }
    const nose = G.nose, ahead = d => nose - d, wide = G.R > 2.5, tip = (S.wing.rake || S.wing.tip), eng = S.eng, main = S.main;
    add('chock', 0, G.noseAhead + 0.75, 0, null, true); add('chock', 0, G.noseAhead - 0.75, 0, null, true);
    for (const k of [-1, 1]) {
      add('chock', k * main.x, -main.z + 1.3, 0, null, true); add('chock', k * main.x, -main.z - 1.3, 0, null, true);
      add('cone', k * (G.span / 2 + 0.8), ahead(tip[1] + 1), 0, null, true);
      add('cone', k * eng.x, ahead(eng.d - 1.8), 0, null, true);
    }
    add('cone', 0, ahead(G.len + 2), 0, null, true);
    add('gpu', -(G.R + 3.2), G.noseAhead - 0.5);
    const front = ahead(G.len * 0.24), rear = ahead(G.len * 0.7);
    add(wide ? 'loader' : 'belt', G.R + (wide ? 4.1 : 4.3), front, -90);
    add('belt', G.R + 4.3, rear, -90);
    add('carts', G.R + 11.5, front - 2);
    add('carts', G.R + 9.5, rear - 3);
    add('fuel', eng.x + 7, ahead(eng.d + eng.len + 2.5), -20);
    add('catering', G.R + 3.9, G.doors[0], -90, G.sill);
    if (!hasBridge) {
      add('stairs', -(G.R + 3.2), G.doors[0], 90, G.sill);
      add('stairs', -(G.R + 3.2), G.doors[G.doors.length - 1], 90, G.sill);
      add('bus', -(G.R + 13), G.doors[0] - 5, 0);
    }
    add('worker', G.R + 3, front + 3.5, -120); add('worker', G.R + 7.5, rear + 2.5, -90); add('worker', -(G.R + 4.6), G.noseAhead - 2.5, 60); add('worker', eng.x + 3.5, ahead(eng.d + eng.len + 1), 40, YEL);
    return list;
  }
  const place = (origin, hdg, it) => ({ ...Nav.off(Nav.off(origin, hdg, it.z), hdg + 90, it.x), hdg: (hdg + it.yaw + 360) % 360 });
  // 別家停著的飛機：地勤直接畫進機場的固定網格
  function parkedService(S, p, hasBridge) {
    for (const it of layout(p.type, hasBridge)) BUILD[it.kind](S, place(p.origin, p.hdg, it), it.extra);
  }

  // ---- 會動的部分（玩家的機位） ----
  function solo(kind, extra) {
    const S = F.Solid({ e: 0, n: 0 });
    BUILD[kind](S, { e: 0, n: 0, hdg: 0 }, extra);
    return S.mesh();
  }
  const put = (m, p, hdg) => { m.position.copy(v3(p.e, 0, p.n)); m.rotation.y = -rad(hdg); };

  // 可以揮手的地勤
  function person(vest, wands) {
    const gp = new THREE.Group();
    const S = F.Solid({ e: 0, n: 0 }), V = at(S, { e: 0, n: 0, hdg: 0 });
    for (const x of [-0.13, 0.13]) V.box(x, 0, 0, 0.18, 0.86, 0.22, 0x1f2a44);
    V.box(0, 0, 0.86, 0.5, 0.64, 0.3, vest); V.box(0, 0, 1.08, 0.52, 0.09, 0.32, 0xe8f0f0);
    V.box(0, 0, 1.53, 0.25, 0.26, 0.25, 0xd9a47a); V.cyl(0, 0, 1.76, 0.17, 0.09, 0.13, WHITE, 8); V.box(0, 0, 1.6, 0.34, 0.13, 0.13, DARK);
    gp.add(S.mesh());
    const arms = [-1, 1].map(k => {
      const arm = new THREE.Group(), A = F.Solid({ e: 0, n: 0 });
      A.box({ e: 0, n: 0, h: -0.62 }, 0, 0.13, 0.66, 0.16, vest);
      arm.add(A.mesh());
      if (wands) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 6), new THREE.MeshBasicMaterial({ color: 0xff7a1a, toneMapped: false })); w.position.y = -0.92; arm.add(w); }
      arm.position.set(k * 0.33, 1.45, 0); gp.add(arm);
      return { arm, k };
    });
    gp.userData.pose = (left, right, fwd = 0) => arms.forEach(a => { a.arm.rotation.z = a.k * rad(a.k < 0 ? left : right); a.arm.rotation.x = rad(fwd); });
    gp.userData.pose(8, 8);
    return gp;
  }

  // 停靠導引牌（VDGS）
  function vdgs() {
    const gp = new THREE.Group(), c = document.createElement('canvas'); c.width = 256; c.height = 192;
    const x = c.getContext('2d'), tex = new THREE.CanvasTexture(c);
    const S = F.Solid({ e: 0, n: 0 });
    S.cyl({ e: 0, n: 0, h: 0 }, 0.2, 0.2, 4.2, 0x7c838d, 8); S.box({ e: 0, n: 0, h: 4.2 }, 0, 2.6, 2, 0.45, 0x14181f);
    gp.add(S.mesh());
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 1.76), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    screen.position.set(0, 5.2, 0.25); gp.add(screen);   // 朝向滑進來的飛機
    let last = '';
    gp.userData.show = (a, b, c2, color) => {
      const key = a + b + c2; if (key === last) return; last = key;
      x.fillStyle = '#05080c'; x.fillRect(0, 0, 256, 192); x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = '#ffc61a'; x.font = 'bold 38px monospace'; x.fillText(a, 128, 32);
      x.fillStyle = color; x.font = 'bold 66px monospace'; x.fillText(b, 128, 100);
      x.font = 'bold 32px monospace'; x.fillText(c2, 128, 160);
      tex.needsUpdate = true;
    };
    return gp;
  }

  // 車輛分組：地勤面板的每一顆按鈕叫一組
  const GROUP = { gpu: 'gpu', stairs: 'pax', bus: 'pax', belt: 'cargo', loader: 'cargo', carts: 'cargo', catering: 'cat', fuel: 'fuel', acu: 'acu', deice: 'deice', ambulance: 'amb', firetruck: 'fire' };
  const KEYS = ['gpu', 'pax', 'cargo', 'cat', 'fuel', 'acu', 'deice', 'amb', 'fire', 'follow', 'evac'];
  // layout() 沒有的特種車：要叫才來
  function extras(type) {
    const G = F.geom(type), S = G.spec, wing = S ? G.nose - S.wing.tip[1] : 0, span = G.span / 2, list = [];
    const add = (kind, x, z, yaw = 0) => list.push({ kind, x, z, yaw });
    add('acu', -(G.R + 6.5), S ? G.nose - G.len * 0.42 : -6, 90);
    for (const k of [-1, 1]) add('deice', k * (span * 0.55), wing - 9, 0);
    add('ambulance', -(G.R + 9), G.noseAhead - 4, 150);
    add('firetruck', span + 7, G.noseAhead + 4, -135); add('firetruck', -(span + 7), wing - 6, 60);
    return list;
  }

  function create(scene) {
    let t = 0, set = null, dep = null, arr = null, car = null, spray = null, slides = null, note = null;
    const want = {}, root = new THREE.Group(); scene.add(root);
    const clear = () => { for (const k of KEYS) want[k] = false; };
    clear();

    // ---- 飛機旁的車 ----
    function makeSet(type, pose, bridged, instant) {
      const gp = new THREE.Group(); root.add(gp);
      const items = layout(type, bridged).concat(extras(type)).map(it => {
        const mesh = solo(it.kind, it.extra); mesh.visible = false; gp.add(mesh);
        const group = GROUP[it.kind];
        return { ...it, mesh, group, k: instant && (!group || want[group]) ? 0 : 1, far: it.kind === 'ambulance' || it.kind === 'firetruck' ? 70 : 26 };
      });
      return { gp, items, pose, type, bridged, leaving: false };
    }
    function runSet(dt) {
      if (!set) return;
      const any = KEYS.some(k => k !== 'follow' && want[k]);
      let gone = true;
      for (const it of set.items) {
        const fixed = it.fixed || it.kind === 'worker';
        const target = set.leaving ? 1 : (it.group ? want[it.group] : any) ? 0 : 1;
        it.k = target > it.k ? Math.min(target, it.k + dt / 6) : Math.max(target, it.k - dt / 6);
        const side = it.x >= 0 ? 1 : -1, p = place(set.pose, set.pose.hdg, it);
        put(it.mesh, Nav.off(p, set.pose.hdg + 90 * side, fixed ? 0 : it.k * it.far), p.hdg);
        it.mesh.visible = fixed ? it.k < 0.15 : it.k < 0.98;
        if (it.k < 0.98) gone = false;
      }
      if (set.leaving && gone) { root.remove(set.gp); set = null; }
    }
    const ready = group => set && set.items.filter(i => i.group === group).every(i => i.k < 0.02);

    // ---- 除冰噴霧 ----
    function runSpray(dt) {
      const on = want.deice && ready('deice');
      if (on && !spray) {
        const n = 500, geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3);
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xbfe8ff, size: 0.9, transparent: true, opacity: 0.7, depthWrite: false }));
        pts.frustumCulled = false; root.add(pts);
        spray = { pts, pos, age: Array.from({ length: n }, () => Math.random()), time: 0 };
      }
      if (!spray) return;
      if (!on) { root.remove(spray.pts); spray = null; return; }
      spray.time += dt;
      const heads = set.items.filter(i => i.kind === 'deice').map(i => { const p = place(set.pose, set.pose.hdg, i); return Nav.off(p, p.hdg, 6.2); });
      for (let i = 0; i < spray.age.length; i++) {
        spray.age[i] = (spray.age[i] + dt * 1.4) % 1;
        const a = spray.age[i], h = heads[i % heads.length], k = (i * 7919) % 100 / 100 - 0.5, m = (i * 6007) % 100 / 100 - 0.5;
        spray.pos.set([h.e + k * a * 7, 8.2 - a * a * 5, -(h.n + m * a * 7)], i * 3);
      }
      spray.pts.geometry.attributes.position.needsUpdate = true;
      if (spray.time > 25) { want.deice = false; note = '除冰完成，防冰液保持時間約 30 分鐘'; }
    }

    // ---- 緊急逃生滑梯 ----
    function runSlides(dt) {
      if (want.evac && !slides && set) {
        const G = F.geom(set.type), gp = new THREE.Group(); root.add(gp);
        const people = [];
        const doors = G.doors.length ? [G.doors[0], G.doors[G.doors.length - 1]] : [];
        for (const d of doors) for (const k of [-1, 1]) {
          const top = Nav.off(Nav.off(set.pose, set.pose.hdg, d), set.pose.hdg + 90 * k, G.R * 0.95);
          const end = Nav.off(top, set.pose.hdg + 90 * k, G.sill * 1.5);
          const S = F.Solid({ e: 0, n: 0 });
          S.beam({ ...top, h: G.sill }, { ...end, h: 0.25 }, 1.6, 0.25, YEL);
          gp.add(S.mesh());
          for (let i = 0; i < 4; i++) { const m = person(i % 2 ? 0x2f6aa8 : 0x7a2f2f, false); gp.add(m); people.push({ m, top, end, k, sill: G.sill, off: i * 2.2 + Math.random() }); }
        }
        slides = { gp, people, time: 0 };
      }
      if (!slides) return;
      if (!want.evac) { root.remove(slides.gp); slides = null; return; }
      slides.time += dt;
      for (const p of slides.people) {
        const u = slides.time - p.off;
        p.m.visible = u > 0;
        if (u <= 0) continue;
        if (u < 1.4) { const f = u / 1.4, q = { e: p.top.e + (p.end.e - p.top.e) * f, n: p.top.n + (p.end.n - p.top.n) * f }; p.m.position.copy(v3(q.e, (p.sill - 0.9) * (1 - f), q.n)); }
        else { const far = Nav.off(p.end, set.pose.hdg + 90 * p.k + (p.off % 3 - 1) * 25, Math.min(45, (u - 1.4) * 2.6)); put(p.m, far, set.pose.hdg + 90 * p.k); }
        p.m.userData.pose(u < 1.4 ? 60 : 8, u < 1.4 ? 60 : 8);
      }
    }

    // ---- 引導車：沿核准的滑行路線走在前面 ----
    function runFollow(s, ops, dt) {
      const route = ops.route;
      if (!want.follow || !s.onGround || !route || route.pts.length < 2) { if (car) car.visible = false; if (!s.onGround) want.follow = false; return; }
      if (!car) { car = solo('followme'); root.add(car); }
      const pts = route.pts;
      let best = 1e9, along = 0, run = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], dx = b.e - a.e, dy = b.n - a.n, l = Math.hypot(dx, dy) || 0.01;
        const k = Math.max(0, Math.min(1, ((s.e - a.e) * dx + (s.n - a.n) * dy) / (l * l))), d = Math.hypot(s.e - a.e - dx * k, s.n - a.n - dy * k);
        if (d < best) { best = d; along = run + k * l; }
        run += l;
      }
      const goal = Math.min(run, along + F.geom(ops.type).noseAhead + 38);
      if (!car.visible || car.userData.route !== route) { car.userData = { route, at: goal }; car.visible = true; }
      const u = car.userData;
      u.at += Math.max(-25 * dt, Math.min(14 * dt, goal - u.at));
      let left = u.at;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], l = Math.hypot(b.e - a.e, b.n - a.n) || 0.01;
        if (left <= l || i === pts.length - 1) { const k = Math.min(1, left / l); put(car, { e: a.e + (b.e - a.e) * k, n: a.n + (b.n - a.n) * k }, Nav.brg(a, b)); break; }
        left -= l;
      }
    }

    // ---- 後推 ----
    function dropPush() { if (!dep) return; for (const k of ['tug', 'bar', 'head', 'wing0', 'wing1']) if (dep[k]) root.remove(dep[k]); dep = null; }
    function runPush(s, hdg, ops) {
      const st = ops.stage, G = F.geom(ops.type), waiting = st === 'cold' || st === 'cleared';
      if (!dep) {
        if (!ops.jet || !ops.gateStart || !(waiting || st === 'pushing') || Nav.dist(s, ops.depStand) > 60) return;
        dep = { tug: solo('tug'), head: person(YEL, false), wing0: person(ORG, true), wing1: person(ORG, true), released: null };
        const S = F.Solid({ e: 0, n: 0 }); S.box({ e: 0, n: 0.5, h: 0.5 }, 0, 0.18, 0.18, 1, YEL); dep.bar = S.mesh();
        root.add(dep.tug, dep.bar, dep.head, dep.wing0, dep.wing1);
      }
      if (dep.done) return;
      const nose = G.noseAhead, here = { e: s.e, n: s.n };
      const rel = (x, z, h = hdg, from = here) => Nav.off(Nav.off(from, h, z), h + 90, x);
      const { tug, bar, head, wing0, wing1 } = dep;
      if (waiting || st === 'pushing') {
        const hooked = st !== 'cold';
        put(tug, hooked ? rel(0, nose + 7.2) : rel(-10, nose + 8), hooked ? hdg + 180 : hdg + 90);
        bar.visible = hooked; put(bar, rel(0, nose), hdg); bar.scale.set(1, 1, 4.2);
        put(head, rel(-5, nose + 1), hdg + 90); head.userData.pose(8, st === 'pushing' ? 40 : 8);
        for (const [w, k] of [[wing0, -1], [wing1, 1]]) { put(w, rel(k * (G.span / 2 + 3), -G.len * 0.12), hdg - 90 * k); w.userData.pose(8, st === 'pushing' ? 165 : 8); w.visible = true; }
        tug.visible = head.visible = true;
      } else {
        // 推完：拔掉拖把，拖車開走，耳機員到旁邊舉手示意
        if (!dep.released) dep.released = { e: s.e, n: s.n, hdg, t };
        const R = dep.released, k = t - R.t;
        bar.visible = false;
        put(tug, rel(Math.max(0, k - 1.5) * 4, nose + 7.2 + Math.min(1.5, k) * 2, R.hdg, R), k < 1.5 ? R.hdg + 180 : R.hdg + 90);
        tug.visible = k < 14;
        put(head, rel(-5 - Math.min(9, k * 2), nose - 3, R.hdg, R), k < 4.5 ? R.hdg - 90 : R.hdg + 90);
        head.userData.pose(8, k > 4.5 && k < 14 ? 170 : 8); head.visible = k < 22;
        wing0.visible = wing1.visible = k < 6;
        if (k > 24) dep.done = true;
      }
    }

    // ---- 進場：引導員與停靠導引牌 ----
    function dropArr() { if (!arr) return; root.remove(arr.marshal, arr.vdgs); arr = null; }
    function runArrival(s, hdg, gs, ops, dt) {
      if (ops.stage !== 'taxiin' && ops.stage !== 'done') return;
      const spot = ops.arrStand, type = ops.type, G = F.geom(type), d = Nav.dist(s, spot);
      if (arr && arr.ref !== spot.ref) dropArr();
      if (!arr) {
        if (d > 300) return;
        arr = { ref: spot.ref, parked: 0, served: false, marshal: person(YEL, true), vdgs: vdgs() };
        root.add(arr.marshal, arr.vdgs);
        put(arr.vdgs, Nav.off(spot, spot.hdg, 22), spot.hdg);
        put(arr.marshal, Nav.off(spot, spot.hdg, 14), spot.hdg + 180);
      }
      const ng = Nav.off(s, hdg, G.noseAhead), h = rad(spot.hdg);
      const along = (spot.e - ng.e) * Math.sin(h) + (spot.n - ng.n) * Math.cos(h);
      if (!arr.parked && gs < 0.4 && (ops.stage === 'done' || (along < 2.5 && Nav.dist(ng, spot) < 30))) arr.parked = t;
      const M = arr.marshal, since = arr.parked ? t - arr.parked : 0;
      if (!arr.parked) {
        M.visible = true;
        if (along > 8) { const a = 95 + 60 * Math.max(0, Math.sin(t * 5)); M.userData.pose(a, a, 0); }
        else if (along > 1) { const a = 100 + 50 * Math.max(0, Math.sin(t * 2.4)); M.userData.pose(a, a, 0); }
        else M.userData.pose(205, 205, 0);
        const dist = along > 1 ? along.toFixed(along < 10 ? 1 : 0) + ' m' : along > -3 ? 'STOP' : '過頭了';
        arr.vdgs.userData.show(`${spot.ref}  ${type}`, dist, along > 1 ? '▲ ▲ ▲' : '■ ■ ■', along > 1 ? '#3ddc5a' : '#ff3b30');
      } else {
        M.userData.pose(since < 4 ? 205 : 8, since < 4 ? 205 : 8);
        M.visible = since < 9;
        arr.vdgs.userData.show(`${spot.ref}  ${type}`, 'OK', since > 6 ? 'CHOCKS ON' : '', '#3ddc5a');
        // 停妥後自動把車叫過來，之後可以在地勤面板自己開關
        if (since > 3 && !arr.served) { arr.served = true; want.gpu = want.pax = want.cargo = true; }
      }
    }

    function update(s, hdg, ops, fieldOf, dt) {
      t += dt;
      const gs = Math.hypot(s.v.x, s.v.y), still = s.onGround && gs < 0.3;
      const depField = fieldOf(ops.dep), waiting = ops.stage === 'cold' || ops.stage === 'cleared';
      const bridgedAt = (field, ref) => F.geom(ops.type).doors.length > 0 && !!field && field.bridges.some(b => b.stand === ref);
      // 開局就停在門邊：車子、空橋已經就位
      let instant = false;
      if (!update.started) {
        update.started = true;
        if (ops.gateStart && waiting && Nav.dist(s, ops.depStand) < 60) { want.gpu = want.pax = want.cargo = want.cat = want.fuel = true; instant = true; }
      }
      // 後推或飛走時全部撤收
      if (ops.stage === 'pushing' || !s.onGround) for (const k of KEYS) if (k !== 'follow') want[k] = false;
      if (set && !set.leaving && (Nav.dist(s, set.pose) > 4 || !s.onGround)) { set.leaving = true; for (const k of KEYS) if (k !== 'follow') want[k] = false; }
      if (!set && still && ops.stage !== 'pushing' && KEYS.some(k => k !== 'follow' && want[k])) {
        const nearDep = Nav.dist(s, ops.depStand) < 60, field = nearDep ? depField : fieldOf(ops.arr);
        const ref = nearDep ? ops.depStand.ref : ops.arrStand.ref, atStand = nearDep || Nav.dist(s, ops.arrStand) < 60;
        set = makeSet(ops.type, { e: s.e, n: s.n, hdg }, atStand && bridgedAt(field, ref), instant);
        set.field = field; set.ref = atStand ? ref : null;
      }
      // 空橋跟著「客艙門」走
      if (depField && F.geom(ops.type).doors.length) {
        const dock = ops.gateStart && want.pax && set && set.ref === ops.depStand.ref && !set.leaving;
        if (bridgedAt(depField, ops.depStand.ref)) depField.dock(ops.depStand.ref, dock ? F.doorTargets(set.pose, set.pose.hdg, ops.type, 2) : null, instant, dt);
      }
      const arrField = fieldOf(ops.arr);
      if (arrField && ops.arrStand.ref !== (ops.dep === ops.arr ? ops.depStand.ref : null) && F.geom(ops.type).doors.length && bridgedAt(arrField, ops.arrStand.ref)) {
        const dock = want.pax && set && set.ref === ops.arrStand.ref && !set.leaving;
        arrField.dock(ops.arrStand.ref, dock ? F.doorTargets(set.pose, set.pose.hdg, ops.type, 2) : null, false, dt);
      }
      runSet(dt); runSpray(dt); runSlides(dt); runFollow(s, ops, dt);
      runPush(s, hdg, ops); runArrival(s, hdg, gs, ops, dt);
    }
    function reset() {
      if (set) root.remove(set.gp); set = null; dropPush(); dropArr();
      if (car) car.visible = false; if (spray) root.remove(spray.pts); spray = null; if (slides) root.remove(slides.gp); slides = null;
      clear(); update.started = false; note = null;
    }
    const toggle = k => (want[k] = !want[k]);
    const message = () => { const m = note; note = null; return m; };
    return { update, reset, toggle, want, message, ready };
  }

  g.Ground = { create, layout, parkedService, BUILD };
})(window);
