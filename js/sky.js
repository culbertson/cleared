// 日夜與天氣：天色、能見度、雲層、星空、雨、夜間燈光
(function (g) {
  const TOD = {
    dawn: { low: 0xeab59c, high: 0x40588c, exp: 0.82, hemi: [0xffe3d6, 0x4a4a52, 0.75], sun: [0xffb37a, 0.6, 1, 0.25, 0.2], cloud: 0xffd0bc },
    day: { low: 0x9cc4e8, high: 0x2b5590, exp: 1, hemi: [0xdfeeff, 0x55604a, 0.85], sun: [0xfff2dd, 0.55, 0.4, 1, 0.3], cloud: 0xffffff },
    dusk: { low: 0xd9805a, high: 0x283066, exp: 0.68, hemi: [0xffd2b0, 0x3c3a48, 0.7], sun: [0xff8a4a, 0.65, -1, 0.2, 0.1], cloud: 0xeaa080 },
    night: { low: 0x0e1829, high: 0x030712, exp: 0.34, hemi: [0x9fb6e8, 0x202430, 0.95], sun: [0x9fb4ff, 0.35, -0.3, 1, -0.5], cloud: 0x33415e }
  };
  // base/top: 雲層高度（公尺）；near/far: 雲下能見度
  const SKY = {
    clear: { grey: 0, base: 0, top: 0, near: 7000, far: 38000, sun: 1 },
    cloud: { grey: 0.45, base: 750, top: 1150, near: 5000, far: 26000, sun: 0.5 },
    rain: { grey: 0.72, base: 500, top: 1600, near: 500, far: 7000, sun: 0.25 },
    fog: { grey: 0.6, base: 0, top: 220, near: 60, far: 1600, sun: 0.6 }
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;

  function create(renderer, scene, hemi, sun, camera) {
    renderer.toneMapping = THREE.LinearToneMapping;
    scene.background = new THREE.Color();
    const low = new THREE.Color(), high = new THREE.Color(), grey = new THREE.Color(), white1 = new THREE.Color(0xffffff);

    // 雲層：雲底從下面看、雲頂從上面看
    const tex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const x = c.getContext('2d'); x.fillStyle = '#c3c9d1'; x.fillRect(0, 0, 256, 256);
      let seed = 11; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      for (let i = 0; i < 260; i++) {
        const px = r() * 256, py = r() * 256, rad = 10 + r() * 34, v = r() < 0.6 ? 255 : 135;
        for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) {
          const gr = x.createRadialGradient(px + dx, py + dy, 0, px + dx, py + dy, rad);
          gr.addColorStop(0, `rgba(${v},${v},${v},.8)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
          x.fillStyle = gr; x.fillRect(px + dx - rad, py + dy - rad, rad * 2, rad * 2);
        }
      }
      return c;
    })();
    const SIZE = 90000, TILE = 4200;
    const deck = down => {
      const map = new THREE.CanvasTexture(tex); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(SIZE / TILE, SIZE / TILE);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
      m.rotation.x = down ? Math.PI / 2 : -Math.PI / 2; m.renderOrder = -1; m.visible = false; scene.add(m); return m;
    };
    const under = deck(true), over = deck(false);

    // 星星
    const sp = [];
    for (let i = 0; i < 900; i++) { const a = Math.random() * 6.283, y = Math.random() * 0.95 + 0.05, r = Math.sqrt(1 - y * y); sp.push(Math.cos(a) * r * 300000, y * 300000, Math.sin(a) * r * 300000); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.3, sizeAttenuation: false, fog: false, toneMapped: false })); stars.frustumCulled = false; scene.add(stars);

    // 雨絲
    const N = 700, drops = new Float32Array(N * 3).map((_, i) => (Math.random() - 0.5) * (i % 3 === 1 ? 30 : 46)), lines = new Float32Array(N * 6);
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(lines, 3));
    const rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xb9cbe0, transparent: true, opacity: 0.45, fog: false })); rain.frustumCulled = false; rain.visible = false; scene.add(rain);

    // 落地燈照在地上的光斑
    const pc = document.createElement('canvas'); pc.width = pc.height = 128;
    { const x = pc.getContext('2d'), gr = x.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(255,244,214,.9)'); gr.addColorStop(1, 'rgba(255,244,214,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); }
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(pc), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.22 }));
    pool.rotation.order = 'YXZ'; pool.visible = false; scene.add(pool);

    // env: {tod, sky}；回傳這一刻的狀態
    function update(env, s, land, dt) {
      const T = TOD[env.tod] || TOD.day, K = SKY[env.sky] || SKY.clear, ch = camera.position.y;
      let near = 7000 + s.h * 6, far = 38000 + s.h * 22, g0 = 0, white = 0, sunK = 1;
      if (env.sky === 'fog') {
        const b = clamp((ch - 150) / 130, 0, 1);
        near = lerp(K.near, near, b); far = lerp(K.far, far, b); g0 = K.grey * (1 - b); sunK = lerp(K.sun, 1, b);
      } else if (K.top) {
        if (ch < K.base) { near = Math.min(K.near, near); far = Math.min(K.far, far); g0 = K.grey; sunK = K.sun; }
        else if (ch < K.top + 60) {
          white = clamp(Math.min((ch - K.base + 60) / 90, (K.top + 60 - ch) / 90), 0, 1);
          near = lerp(near, 20, white); far = lerp(far, 380, white); g0 = Math.max(K.grey, white); sunK = K.sun;
        }
      }
      const h = clamp(s.h / 9000, 0, 1);
      low.setHex(T.low); high.setHex(T.high);
      scene.background.copy(low).lerp(high, h);
      grey.setHex(0x9ba5b0).multiplyScalar(white > 0.3 ? Math.min(1.15, T.exp + 0.12) : T.exp * (env.sky === 'rain' ? 0.82 : 1));
      scene.background.lerp(grey, g0);
      scene.fog.color.copy(scene.background); if (!g0) scene.fog.color.lerp(low, 0.45 * h);
      scene.fog.near = near; scene.fog.far = far;
      renderer.toneMappingExposure = T.exp * (1 - g0 * 0.15);
      hemi.color.setHex(T.hemi[0]); hemi.groundColor.setHex(T.hemi[1]); hemi.intensity = T.hemi[2];
      sun.color.setHex(T.sun[0]); sun.intensity = T.sun[1] * sunK; sun.position.set(T.sun[2], T.sun[3], T.sun[4]);

      const night = env.tod === 'night', dim = env.tod !== 'day';
      stars.visible = night && white < 0.5 && (!K.top || ch > K.top);
      stars.position.copy(camera.position);

      const hasDeck = env.sky === 'cloud' || env.sky === 'rain';
      under.visible = hasDeck && ch < K.base - 20;
      over.visible = (hasDeck && ch > K.top + 40) || (env.sky === 'fog' && ch > K.top + 20);
      for (const m of [under, over]) {
        if (!m.visible) continue;
        m.position.set(s.e, m === under ? K.base : env.sky === 'fog' ? K.top - 40 : K.top, -s.n);
        m.material.map.offset.set(s.e / TILE, (m === under ? -s.n : s.n) / TILE);
        m.material.color.setHex(T.cloud); if (m === over && env.tod !== 'night') m.material.color.lerp(white1, 0.45);
        if (m === under) { m.material.color.multiplyScalar(env.sky === 'rain' ? 0.5 : 0.72); m.material.opacity = 0.96; }
        else m.material.opacity = env.sky === 'fog' ? 0.8 : 0.96;
        m.material.map.needsUpdate = false;
      }

      // 雨：相對飛機往後飛
      rain.visible = env.sky === 'rain' && ch < K.top;
      if (rain.visible) {
        const vx = -s.v.x, vy = -9 - s.v.z, vz = s.v.y, sp = Math.hypot(vx, vy, vz), len = Math.min(5, 0.3 + sp * 0.03) / sp;
        const step = Math.min(sp, 45) / sp * Math.min(dt, 0.05), box = [46, 30, 46], v = [vx, vy, vz];
        for (let i = 0; i < N; i++) {
          for (let a = 0; a < 3; a++) {
            const j = i * 3 + a; let p = drops[j] + v[a] * step;
            p = ((p + box[a] / 2) % box[a] + box[a]) % box[a] - box[a] / 2;
            drops[j] = p; lines[i * 6 + a] = p; lines[i * 6 + 3 + a] = p - v[a] * len;
          }
        }
        rg.attributes.position.needsUpdate = true;
        rain.position.copy(camera.position);
      }

      // 落地燈
      const agl = s.h - land.ground;
      pool.visible = dim && land.on && agl < 70;
      if (pool.visible) {
        const hd = Math.atan2(s.f.x, s.f.y), d = 55 + agl * 3;
        pool.position.set(s.e + Math.sin(hd) * d, land.ground + 0.35, -(s.n + Math.cos(hd) * d));
        pool.rotation.set(-Math.PI / 2, -hd, 0); pool.scale.set(34 + agl, 110 + agl * 3, 1);
        pool.material.opacity = (night ? 0.24 : 0.1) * clamp(1 - agl / 70, 0, 1);
      }
      return { night, dim, clouds: env.sky === 'clear', cloudColor: T.cloud };
    }
    return { update };
  }

  g.Sky = { create, TOD, SKY };
})(window);
