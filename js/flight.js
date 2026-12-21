// 飛行模型：藍鵲 FT-1（教練機）與 A321neo（線傳飛控＋自動駕駛）
// 座標：x=東、y=北、z=上。姿態以機首 f、右翼 r、機背 u 三個單位向量表示
(function (g) {
  const Lib = g.Nav ? g : require('./nav.js');
  const Nav = Lib.Nav;
  const Aircraft = g.Aircraft || require('./aircraft.js');
  const Gv = 9.81, KT = 1.94384, FT = 3.28084;
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const diff = (a, b) => ((a - b + 540) % 360) - 180;

  const TYPES = {
    FT1: { id: 'FT1', name: '藍鵲 FT-1', jet: false, mass: 1050, S: 16.2, CL0: 0.3, CLa: 5.0, stall: 16, CD0: 0.031, K: 0.054,
      flaps: [0, 10, 20, 30], flapNames: ['0', '10', '20', '30'], dCL: [0, 0.2, 0.34, 0.45], dCD: [0, 0.008, 0.025, 0.06], vr: 55, vapp: 65 }
  };
  Object.assign(TYPES, Aircraft.AIRLINERS);

  // 重量＝空重加酬載＋油量；起飛與進場速度跟著重量變
  function weigh(s) {
    const T = s.type;
    if (!T.jet) { s.mass = T.mass; return; }
    s.mass = T.zfw + s.fuel;
    T.vr = Math.round(T.vrRef * Math.sqrt(s.mass / T.vrMass));
    // 算過這條跑道的平衡場長 V1 就用它
    T.v1 = s.v1bal ? Math.min(s.v1bal, T.vr) : T.vr - 5;
    T.vapp = Math.max(T.flapMin[T.flaps.length - 1] + 5, Math.round(T.vappRef * Math.sqrt(s.mass / T.mlw)));
  }

  // 引擎轉速（渦扇是 N1、渦槳是扭力）：低轉速時加速慢，跟真的一樣要等幾秒。回傳出力 0～1
  function spool(s, lever, dt) {
    const E = s.type.engine, k = E.kind === 'fan' ? 0.55 : 1;
    const want = lever === null ? 0 : E.idle + (100 - E.idle) * Math.pow(lever, k);
    const above = Math.max(0, s.rpm - E.idle);
    const up = E.kind === 'fan' ? (5 + 0.25 * above) * E.spool : 30, down = E.kind === 'fan' ? (7 + 0.3 * above) * E.spool : 40;
    s.rpm += clamp((want - s.rpm) * 2, -down, up) * dt;
    return Math.pow(clamp((s.rpm - E.idle) / (100 - E.idle), 0, 1), 1 / k);
  }

  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const add = (a, b, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
  const mul = (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k });
  const len = a => Math.hypot(a.x, a.y, a.z);
  const norm = a => mul(a, 1 / (len(a) || 1));
  const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

  // 地面效應：機翼離地面不到一個翼展時，誘導阻力變小（手冊第 5 章）
  function groundEffect(T, agl) {
    const r = 16 * ((T.height || 2.7) * 0.25 + Math.max(0, agl)) / (T.span || 11);
    return r * r / (1 + r * r);
  }

  function atmosphere(h) {
    const T = 288.15 - 0.0065 * clamp(h, 0, 11000);
    const rho = h <= 11000 ? 1.225 * Math.pow(T / 288.15, 4.2559) : 0.3639 * Math.exp(-(h - 11000) / 6341.6);
    return { rho, sound: Math.sqrt(401.87 * T) };
  }

  function basis(hdg, pitch = 0, bank = 0) {
    const h = rad(hdg), p = rad(pitch), b = rad(bank);
    const f = { x: Math.sin(h) * Math.cos(p), y: Math.cos(h) * Math.cos(p), z: Math.sin(p) };
    const r0 = { x: Math.cos(h), y: -Math.sin(h), z: 0 };
    const u0 = cross(r0, f);
    const r = add(mul(r0, Math.cos(b)), u0, -Math.sin(b));
    const u = cross(r, f);
    return { f, r, u };
  }

  function create(o = {}) {
    const type = { ...TYPES[o.type || 'FT1'] };
    const s = {
      type, e: 0, n: 0, h: 0, v: { x: 0, y: 0, z: 0 }, p: 0, q: 0, yr: 0,
      ...basis(o.hdg || 0, o.pitch || 0, 0),
      throttle: 0, elevator: 0, aileron: 0, rudder: 0, brake: false, abrake: 0, abRto: false, flaps: 0, trim: 4,
      gear: true, spoiler: 0, spoilArm: false, reverse: false, rev: 1, revPos: 0, fuel: type.fuelLoad || 120,
      engine: { master: true, avionics: true, pump: false, mags: true, running: true, beacon: true, apu: false, eng1: true, eng2: true },
      rpm: 700, onGround: true, crashed: null, alpha: 0, beta: 0, stall: false,
      touchdown: null, assist: true, gammaRef: 0, push: null, nav: null, air: 0, taxiIdx: 0,
      ap: { on: false, athr: false, lat: 'HDG', hdg: o.hdg || 0, alt: 5000, vs: null, spd: null, app: null, gs: false }
    };
    if (o.e !== undefined) { s.e = o.e; s.n = o.n; }
    s.h = o.h !== undefined ? o.h : Nav.heightAt(s.e, s.n);
    s.ff = [0, 0]; s.power = 0; weigh(s);
    if (o.speed) {
      const tas = o.speed / KT / Math.sqrt(atmosphere(s.h).rho / 1.225);
      s.v = mul(s.f, tas); s.onGround = false; s.air = 99;
    }
    return s;
  }

  // ---- 自動駕駛 ----
  function machLimitIas(h, mach) {
    const a = atmosphere(h);
    return mach * a.sound * Math.sqrt(a.rho / 1.225) * KT;
  }
  function managedSpeed(s) {
    const T = s.type;
    let v = s.h * FT < 10000 ? T.spdLow : T.spdHigh;
    if (s.nav && s.nav.plan.length) {
      const last = s.ap.app ? s.ap.app.thr : s.nav.plan[s.nav.plan.length - 1], d = Nav.dist(s, last) / Nav.NM;
      if (s.ap.app || s.nav.wp >= s.nav.plan.length - 3) {
        if (d < 25) v = Math.min(v, 220);
        if (d < 14) v = Math.min(v, T.prop ? 170 : 180);
        if (d < 9) v = s.type.vapp;
      }
    }
    return Math.max(v, s.type.flapMin[s.flaps] + 3);
  }
  // 沿飛行計畫到目的地跑道還有多遠（公尺）
  function remaining(s) {
    const p = s.nav.plan; let d = Nav.dist(s, p[s.nav.wp]);
    for (let i = s.nav.wp + 1; i < p.length; i++) d += Nav.dist(p[i - 1], p[i]);
    return d;
  }
  const T_up = s => s.type.prop ? 1500 : s.h < 6000 ? 2800 : 2300;
  function autopilot(s, dt, tas, ias) {
    const ap = s.ap, track = (deg(Math.atan2(s.v.x, s.v.y)) + 360) % 360;
    let want = ap.hdg, bankMax = 25, vsT = null;
    if (ap.lat === 'NAV' && s.nav && s.nav.plan[s.nav.wp]) {
      const b = s.nav.plan[s.nav.wp], a = s.nav.from || s.nav.plan[s.nav.wp - 1] || s;
      const course = Nav.brg(a, b), l = Math.hypot(b.e - a.e, b.n - a.n) || 1;
      const xte = ((s.e - a.e) * (b.n - a.n) - (s.n - a.n) * (b.e - a.e)) / l;
      // 直飛指令就朝航點飛；沿航路時才修正偏航距離
      want = s.nav.from || Math.abs(diff(Nav.brg(s, b), course)) > 60 ? Nav.brg(s, b) : course - clamp(deg(Math.atan(xte / (Math.max(tas, 70) * 45))), -35, 35);
    } else if (ap.lat === 'APP' && ap.app) {
      const r = ap.app, c = Nav.rwc(r, s), d = -c.along;
      want = r.hdg - (d > 4000 ? clamp(c.cross * 0.07, -30, 30) : clamp(c.cross * 0.16, -14, 14));
      bankMax = d > 4000 ? 25 : 12;
      const gsAlt = Math.max(0, d + 300) * Math.tan(rad(3)), gsp = Math.hypot(s.v.x, s.v.y);
      const lined = Math.abs(c.cross) < 900 && d < 30000 && d > 500 && Math.abs(diff(track, r.hdg)) < 45;
      // 從下方攔截下滑道；高出太多時先多降一點再接上
      if (!ap.gs && lined && s.h >= gsAlt - 25 && s.h <= gsAlt + 90) ap.gs = true;
      if (ap.gs) {
        vsT = clamp(-gsp * 0.0524 + (gsAlt - s.h) * 0.14, -11, 2);
        if (s.h < 14) vsT = -1.15 - s.h / 14 * 2;
      } else if (lined && s.h > gsAlt + 90) vsT = clamp(-gsp * 0.0524 - 3.5, -10, 0);
      // 飛過跑道了就放棄進場，改平飛
      if (d < -1500 && !s.onGround && s.h > 30) { ap.app = null; ap.gs = false; ap.lat = 'HDG'; ap.hdg = r.hdg; ap.alt = 3000; }
    }
    // 等待航線：右轉 180 度、直飛一分鐘、再右轉回來
    if (ap.on && ap.lat === 'HOLD') {
      const h = s.hold || (s.hold = { course: track, leg: 0, t: 0 });
      const goal = (h.course + (h.leg < 2 ? 180 : 0)) % 360;
      if (h.leg % 2 === 0) {
        const togo = (goal - track + 360) % 360;
        want = togo < 6 || togo > 350 ? goal : (track + Math.min(40, togo)) % 360;
        if (togo < 6 || togo > 355) { h.leg = (h.leg + 1) % 4; h.t = 0; }
      } else { want = goal; h.t += dt; if (h.t > 60) h.leg = (h.leg + 1) % 4; }
    } else s.hold = null;
    if (ap.on) {
      const bankCmd = clamp(diff(want, track) * 1.6, -bankMax, bankMax);
      ap.bankCmd = bankCmd;
      s.vnavWait = false; s.tod = null;
      if (vsT === null && ap.vnav && s.nav && s.nav.plan[s.nav.wp]) {
        const altFt = s.h * FT, togo = remaining(s) / Nav.NM, path = togo * 318;
        if (ap.alt < altFt - 300) {
          s.tod = Math.max(0, togo - altFt / 318);
          if (altFt < path - 200) { vsT = 0; s.vnavWait = true; }
          else vsT = clamp(-Math.hypot(s.v.x, s.v.y) * 0.0524 + (path - altFt) / FT * 0.03, -16, 0);
          vsT = Math.max(vsT, (ap.alt / FT - s.h) * 0.1);
        }
      }
      if (vsT === null) {
        const err = ap.alt / FT - s.h;
        const up = ap.vs ? Math.abs(ap.vs) : T_up(s), dn = ap.vs ? Math.abs(ap.vs) : 2200;
        vsT = clamp(err * 0.1, -dn / FT / 60, up / FT / 60);
        // 速度不夠時先不爬
        if (vsT > 0 && ias < s.type.flapMin[s.flaps] + 8) vsT *= 0.25;
        // 推力不夠時用爬升率換速度
        else if (vsT > 0 && ap.athr && ap.target && ias < ap.target - 10) vsT *= clamp(1 - (ap.target - 10 - ias) / 40, 0.3, 1);
      }
      s.gammaRef = Math.asin(clamp(vsT / Math.max(tas, 50), -0.13, 0.2));
    }
    if (ap.athr) {
      const target = Math.min(ap.spd || managedSpeed(s), machLimitIas(s.h, s.type.mach));
      ap.target = Math.round(target);
      const acc = s.accel || 0;
      s.throttle = clamp(s.throttle + clamp((target - ias) * 0.016 - acc * 0.22, -0.3, 0.3) * dt, 0, 1);
      // 離地 1,500 呎以上最多用爬升推力
      if (!s.onGround && s.h > 460) s.throttle = Math.min(s.throttle, 0.92);
      if (ap.on && ap.gs && s.h < (s.type.prop ? 3 : 7)) s.throttle = Math.max(0, s.throttle - dt * 0.35);
    }
  }
  function sequenceWaypoint(s) {
    const n = s.nav;
    if (!n || !n.plan[n.wp] || n.wp >= n.plan.length - 1 || s.onGround) return;
    const b = n.plan[n.wp], a = n.from || n.plan[n.wp - 1], gs = Math.hypot(s.v.x, s.v.y);
    const d = Nav.dist(s, b), next = n.plan[n.wp + 1];
    const turn = Math.abs(diff(Nav.brg(b, next), Nav.brg(a, b)));
    const lead = clamp(gs * gs / (Gv * Math.tan(rad(25))) * Math.tan(rad(Math.min(turn, 120) / 2)) + 200, 500, 12000);
    const passed = (b.e - s.e) * (b.e - a.e) + (b.n - s.n) * (b.n - a.n) < 0 && d < 15000;
    if (d < lead || passed) { n.wp++; n.from = null; }
  }

  // ---- 主要一步 ----
  function step(s, dt, wind) {
    if (s.crashed) return s;
    const T = s.type;
    weigh(s);
    if (s.push) return pushStep(s, dt);
    const wr = rad(wind.from + 180), wk = wind.kt / KT;
    const wf = s.onGround ? 0.6 : clamp(0.6 + (s.h / 150) * 0.4, 0.6, 1);
    const w = { x: Math.sin(wr) * wk * wf, y: Math.cos(wr) * wk * wf, z: 0 };
    // 風切：沿機頭方向的逆風／順風突變，加上下沉氣流
    if (s.shear) { const fl = Math.hypot(s.f.x, s.f.y) || 1; w.x -= s.f.x / fl * s.shear.head; w.y -= s.f.y / fl * s.shear.head; w.z = -s.shear.down; }
    const va = add(s.v, w, -1);
    const V = len(va), vhat = V > 0.5 ? mul(va, 1 / V) : s.f;
    // rhoK／thrK：今天的氣壓和氣溫讓空氣比標準大氣稀或密（空氣動力用前者，引擎用後者）
    const atm = atmosphere(s.h), rho = atm.rho * (s.rhoK || 1), mach = V / atm.sound, rhoThr = atm.rho * (s.thrK || 1);
    const qd = 0.5 * rho * V * V;
    const alpha = V > 3 ? Math.atan2(-dot(va, s.u), dot(va, s.f)) : 0;
    const beta = V > 3 ? Math.asin(clamp(dot(va, s.r) / V, -1, 1)) : 0;
    s.alpha = deg(alpha); s.beta = deg(beta);
    const ias = V * Math.sqrt(rho / 1.225) * KT;

    const fi = Math.max(0, T.flaps.indexOf(s.flaps));
    const stallA = rad(T.jet ? T.stall : T.stall - fi);
    let CL = T.CL0 + T.CLa * alpha;
    const clMax = (T.CL0 + T.CLa * stallA) * (1 - 0.25 * (s.ice || 0));
    if (alpha > stallA) CL = Math.max(0.6, clMax - (alpha - stallA) * 6);
    if (alpha < -stallA) CL = Math.max(-0.8, CL);
    CL += T.dCL[fi];
    s.stall = !s.onGround && alpha > stallA - rad(2);
    // 預位的擾流板：落地或中斷起飛時（高速、收油門）自動展開
    if (s.spoilArm && s.onGround && s.throttle < 0.1 && Math.hypot(s.v.x, s.v.y, s.v.z) > 37) { s.spoiler = 1; s.spoilArm = false; }
    const groundSpoil = s.onGround && T.jet && s.spoiler && s.throttle < 0.1;
    // 擾流板可以分段打開（0～1）
    const sp = clamp(+s.spoiler || 0, 0, 1);
    if (T.jet && !s.onGround) CL -= 0.22 * sp;
    let CD = T.CD0 + T.K * CL * CL * groundEffect(T, s.h - Nav.heightAt(s.e, s.n)) + T.dCD[fi] + Math.abs(beta) * 0.12 + (alpha > stallA ? (alpha - stallA) * 1.2 : 0);
    CD += 0.025 * (s.ice || 0);
    if (T.jet) CD += (s.gear ? 0.018 : 0) + sp * (s.onGround ? 0.08 : 0.04) + Math.max(0, mach - T.mdd) ** 2 * 4;
    if (groundSpoil) CL *= 0.25;

    const en = s.engine;
    let thrust;
    if (T.jet) {
      const n = (en.eng1 ? 1 : 0) + (en.eng2 ? 1 : 0), E = T.engine;
      en.running = n > 0;
      // 反推：推力桿拉到慢車以下才有。反推器要約 2 秒打開，打開後依拉桿深度增加推力
      if (s.reverse && s.throttle > 0.02) s.reverse = false;
      const reversing = s.reverse && s.onGround;
      s.revPos = clamp(s.revPos + (reversing ? dt : -dt) / 1.8, 0, 1);
      const power = spool(s, n ? (reversing ? (s.revPos > 0.9 ? 0.1 + 0.7 * s.rev : 0) : s.throttle) : null, dt);
      const idleAir = !s.onGround && s.throttle < 0.05;
      let each, ff;
      if (E.kind === 'fan') {
        const m = Math.min(mach, 0.9);
        const lapse = Math.pow(rhoThr / 1.225, 0.8) * (1 - 0.75 * m + 0.45 * m * m);
        each = E.thrust * lapse * (0.05 + 0.95 * power) * (idleAir ? 0.4 : 1) * (s.flexK && !reversing && s.h < 460 ? s.flexK : 1);
        ff = Math.max(E.idleFF, each * (E.sfc0 + (E.sfcCr - E.sfc0) * Math.min(1, mach / 0.8)) * 2.833e-5);
      } else {
        const P = E.power * Math.min(1, Math.pow(rhoThr / 1.225, 0.75) * 1.12) * (0.04 + 0.96 * power);
        each = Math.min(E.static * (0.06 + 0.94 * power), P * E.eff / Math.max(V, 20));
        // 空中慢車時螺旋槳像減速板
        if (idleAir) each = -900;
        ff = Math.max(E.idleFF, P * E.bsfc);
      }
      // 四發機：左右兩桿各代表一側的兩具引擎
      if (T.quad) { each *= 2; ff *= 2; }
      thrust = each * n;
      if (s.revPos > 0.9) thrust = -Math.abs(thrust) * (V > 30 ? (E.kind === 'fan' ? 0.33 : 0.45) : 0.15);
      else if (s.revPos > 0) thrust *= 0.2;
      s.power = n ? power : 0;
      s.ff = [en.eng1 ? ff : 0, en.eng2 ? ff : 0];
      s.fuel = Math.max(0, s.fuel - (s.ff[0] + s.ff[1]) * dt);
    } else {
      const want = en.running ? 700 + s.throttle * 1900 + Math.min(V * 2, 100) * s.throttle : 0;
      s.rpm += (want - s.rpm) * Math.min(1, dt * 2.5);
      thrust = en.running ? Math.min(2700, 0.8 * 120000 / Math.max(V, 1)) * (0.04 + 0.96 * s.throttle) * (rho / 1.225) - (s.throttle < 0.05 ? 90 : 0) : 0;
    }

    const liftDir = norm(cross(s.r, vhat));
    let F = mul(s.f, thrust);
    if (V > 0.5) {
      F = add(F, liftDir, qd * T.S * CL);
      F = add(F, vhat, -qd * T.S * CD);
      F = add(F, s.r, -qd * T.S * 0.6 * beta);
    }
    F.z -= s.mass * Gv;
    const a = mul(F, 1 / s.mass);
    s.accel = dot(a, vhat) * KT;

    if (T.jet) autopilot(s, dt, V, ias);
    const eff = clamp(qd / (T.jet ? 3500 : 1500), 0, 1.6);
    const att = attitude(s);

    if (!s.onGround) {
      s.air += dt;
      let pCmd, qCmd;
      const qPath = V > 8 ? dot(a, liftDir) / V : 0;
      if (T.jet) {
        const gamma = Math.asin(clamp(vhat.z, -1, 1));
        if (!s.ap.on) {
          s.gammaRef += s.elevator * rad(2.6) * dt;
          s.gammaRef = clamp(s.gammaRef, gamma - rad(4), gamma + rad(4));
          s.gammaRef = clamp(s.gammaRef, rad(-12), rad(22));
        }
        const gd = clamp((s.gammaRef - gamma) * 1.1, rad(-3), rad(3));
        const L = s.mass * (Gv * Math.cos(gamma) + V * gd) / clamp(Math.cos(rad(att.bank)), 0.5, 1);
        const alphaT = clamp((L / Math.max(qd * T.S, 1) + 0.22 * sp - T.CL0 - T.dCL[fi]) / T.CLa, rad(-10), stallA - rad(2.5));
        qCmd = qPath + 1.8 * (alphaT - alpha) * clamp(eff, 0.2, 1);
        if (V < 55) qCmd -= 0.12;
        if (s.ap.on) pCmd = clamp(rad(s.ap.bankCmd - att.bank) * 0.9, -rad(7), rad(7));
        else {
          pCmd = (s.aileron + (s.atrim || 0) * 0.04) * rad(16);
          const quiet = Math.abs(s.aileron) < 0.05;
          if (quiet && Math.abs(att.bank) > 33) pCmd = -Math.sign(att.bank) * rad(7);
          else if (quiet && Math.abs(att.bank) < 3) pCmd = -rad(att.bank) * 0.5;
          if (Math.abs(att.bank) > 60 && s.aileron * att.bank > 0) pCmd = 0;
        }
      } else {
        const alphaT = rad(s.trim + s.elevator * (s.elevator > 0 ? (s.assist ? 8 : 12) : 9)) - (s.assist && V > 20 ? clamp(qPath * 0.9, -0.07, 0.07) : 0);
        qCmd = qPath + 2.8 * (alphaT - alpha) * clamp(eff, 0.15, 1);
        if (V < 20) qCmd -= 0.25;
        pCmd = s.aileron * 1.0 * clamp(eff, 0.2, 1.2);
        // 輔助：放開搖桿時，小坡度（4° 內）自己回到水平；坡度保持（跟真飛機一樣，不會自己改平）；超過 45° 才輕輕往回帶，避免螺旋俯衝
        if (s.assist && Math.abs(s.aileron) < 0.05) {
          const ab = Math.abs(att.bank);
          if (ab < 4) pCmd -= rad(att.bank) * 0.6; else if (ab > 45) pCmd -= rad(att.bank - Math.sign(att.bank) * 45) * 0.6;
        }
        if (alpha > stallA && Math.abs(beta) > rad(3)) pCmd += -Math.sign(beta) * 0.5;
      }
      const rPath = V > 8 ? dot(a, s.r) / V : 0;
      const yCmd = rPath + 2.2 * beta * eff + s.rudder * (T.jet ? 0.08 : 0.3) * eff;
      s.p += (pCmd - s.p) * Math.min(1, dt * (T.jet ? 3.5 : 6));
      s.q += (qCmd - s.q) * Math.min(1, dt * (T.jet ? 5 : 8));
      s.yr += (yCmd - s.yr) * Math.min(1, dt * 6);
      rotate(s, (s.p + (s.upset || 0)) * dt, s.q * dt, s.yr * dt);
      s.v = add(s.v, a, dt);
    } else {
      s.air = 0;
      const gs = Math.hypot(s.v.x, s.v.y);
      let rate = T.jet
        ? s.rudder * Math.min(gs / 16, 0.3) * clamp(1.25 - gs / 60, 0.15, 1)
        : s.rudder * clamp(1.4 - gs / 30, 0.15, 1) * 0.55 * clamp(gs / 3, 0, 1);
      // 前輪轉向把手：低速時轉得急很多
      if (T.jet && s.tiller && gs < 12) rate = s.rudder * Math.min(gs / 9, 0.45);
      // 自動落地後沿中心線滑跑
      if (T.jet && s.ap.on && s.ap.app && gs > 20) {
        const c = Nav.rwc(s.ap.app, s);
        rate = clamp(rad(diff(s.ap.app.hdg - clamp(c.cross * 0.3, -6, 6), att.hdg)) * 0.8, -0.1, 0.1);
        s.throttle = 0;
      }
      const hdg = att.hdg + deg(rate) * dt;
      let lift;
      if (T.jet) lift = s.elevator > 0.05 ? s.elevator * 12 * clamp((V - 58) / 12, 0, 1) : 0;
      else lift = s.elevator > 0.05 ? s.elevator * 13 * clamp((V - 18) / 9, 0, 1) : 0;
      let pitch = att.pitch + clamp(lift - att.pitch, -(T.jet ? 2.5 : 8) * dt, (T.jet ? 3 : 7) * dt);
      pitch = clamp(pitch, 0, T.jet ? T.tail + 0.5 : 14);
      Object.assign(s, basis(hdg, pitch, 0));
      s.p = 0; s.q = 0; s.yr = 0; s.gammaRef = 0;

      const N = Math.max(0, -a.z) * s.mass;
      const fwd = norm({ x: s.f.x, y: s.f.y, z: 0 });
      let along = s.v.x * fwd.x + s.v.y * fwd.y;
      along += (a.x * fwd.x + a.y * fwd.y) * dt;
      const mu = s.brake ? (T.jet ? 0.32 : 0.4) * (s.wet ? 0.75 : 1) * (s.fail && s.fail.hyd ? 0.45 : 1) : (T.jet ? 0.018 : 0.025);
      // 自動煞車（照現實）：RTO＝放棄起飛才煞（起飛推力後收油門、速度超過 85 節），OFF，1／2／3／MAX＝落地後收油門自己煞到對應減速度（70 節以上約 1.2／1.9／2.8／4 m/s²，RTO 約 4.3）；踩煞車或推油門就解除
      if (s.throttle > 0.7 && gs > 15) s.abRto = true;
      if (gs > 40) s.abArm = true;
      const rto = s.abrake === -1, level = s.abrake > 0 ? s.abrake : 0;
      const auto = ((level && s.abArm) || (rto && s.abRto && gs > 44)) && s.throttle < 0.05 && !s.brake && gs > 1;
      if (s.brake || (s.throttle > 0.3 && gs < 30) || gs <= 1) s.abArm = false;
      if (gs <= 1) s.abRto = false;
      const autoMu = auto ? (rto ? 0.56 : [0, 0.15, 0.25, 0.37, 0.53][level]) * (s.wet ? 0.75 : 1) * (s.fail && s.fail.hyd ? 0.45 : 1) : 0;
      s.autobraking = !!auto;
      const fric = Math.max(mu, autoMu) * N / s.mass * dt;
      along = along > 0 ? Math.max(0, along - fric) : Math.min(0, along + fric);
      if (along < 0) along = 0;
      s.v = { x: fwd.x * along, y: fwd.y * along, z: Math.max(0, s.v.z + a.z * dt) };
    }

    s.e += s.v.x * dt; s.n += s.v.y * dt; s.h += s.v.z * dt;
    const ground = Nav.heightAt(s.e, s.n);
    if (s.onGround) {
      if (s.h > ground + 0.4 && s.v.z > 0.2) { s.onGround = false; s.abRto = false; s.gammaRef = rad(7); if (s.nav) sequenceWaypoint(s); }
      else if (s.v.z <= 0 || s.h < ground) s.h = ground;
      if (ground > 1) s.crashed = '撞上山坡';
    } else if (s.h <= ground) touch(s, ground, w);
    sequenceWaypoint(s);
    return s;
  }

  function touch(s, ground, w) {
    const att = attitude(s), fpm = s.v.z * FT * 60, T = s.type;
    s.h = ground;
    if (ground > 1) { s.crashed = '撞上山坡'; return; }
    const ap = Nav.nearestAirport(s), r = Nav.onAnyRunway(ap.icao, s, 4);
    if (fpm < -900) { s.crashed = '落地太重，起落架折斷'; return; }
    if (T.jet && !s.gear) { s.crashed = '起落架沒有放下'; return; }
    if (Math.abs(att.bank) > (T.jet ? 11 : 15)) { s.crashed = '翼尖擦地'; return; }
    if (att.pitch < -4) { s.crashed = '機首先著地'; return; }
    if (!r && Nav.dist(s, ap.center) > 2600) { s.crashed = '在機場外落地'; return; }
    // 依航向決定是哪一頭的跑道
    const rw = r ? ap.ends.filter(x => x.pair === r.pair).sort((a, b) => Math.abs(diff(att.hdg, a.hdg)) - Math.abs(diff(att.hdg, b.hdg)))[0] : null;
    const c = rw ? Nav.rwc(rw, s) : { along: 0, cross: 99 };
    const drift = Math.abs(diff(deg(Math.atan2(s.v.x, s.v.y)), att.hdg));
    s.touchdown = {
      fpm: Math.round(fpm), ias: Math.round(len(add(s.v, w, -1)) * KT), onRwy: !!rw, rwy: rw && rw.id, ap: ap.icao,
      offCentre: Math.round(Math.abs(c.cross)), along: c.along, drift: Math.round(drift), tail: T.jet && att.pitch > T.tail,
      t: (s.touchdown ? s.touchdown.t : 0) + 1
    };
    if (fpm < (T.jet ? -550 : -500)) s.v.z = -s.v.z * 0.2;
    else { s.v.z = 0; s.onGround = true; }
    if (s.v.z > 0) s.h += 0.05;
  }

  // ---- 後推 ----
  function pushback(s, stand, firstDir) {
    const p0 = { e: s.e, n: s.n }, p1 = stand.join, p2 = Nav.off(p1, (firstDir + 180) % 360, 40);
    const l = Nav.dist(p0, p1) + Nav.dist(p1, p2);
    s.push = { p0, p1, p2, t: 0, dur: clamp(l / 2.6, 18, 45) };
    s.brake = false;
  }
  function pushStep(s, dt) {
    const P = s.push;
    // 手動後推：拖車前後移動，方向舵控制轉向
    if (P.manual) {
      const v = (P.dir || 0) * 1.3, hdg = attitude(s).hdg + s.rudder * 9 * dt * (P.dir || 0);
      Object.assign(s, basis(hdg));
      s.e += s.f.x * v * dt; s.n += s.f.y * v * dt;
      s.v = { x: 0, y: 0, z: 0 };
      const E = s.type.engine, n = (s.engine.eng1 ? 1 : 0) + (s.engine.eng2 ? 1 : 0);
      s.rpm += ((n && E ? E.idle : 0) - s.rpm) * Math.min(1, dt);
      s.ff = E ? [s.engine.eng1 ? E.idleFF : 0, s.engine.eng2 ? E.idleFF : 0] : [0, 0];
      return s;
    }
    P.t += dt;
    const k = clamp(P.t / P.dur, 0, 1), u = k * k * (3 - 2 * k), v = 1 - u;
    s.e = v * v * P.p0.e + 2 * u * v * P.p1.e + u * u * P.p2.e;
    s.n = v * v * P.p0.n + 2 * u * v * P.p1.n + u * u * P.p2.n;
    const de = v * (P.p1.e - P.p0.e) + u * (P.p2.e - P.p1.e), dn = v * (P.p1.n - P.p0.n) + u * (P.p2.n - P.p1.n);
    Object.assign(s, basis((deg(Math.atan2(-de, -dn)) + 360) % 360));
    s.v = { x: 0, y: 0, z: 0 };
    const n = (s.engine.eng1 ? 1 : 0) + (s.engine.eng2 ? 1 : 0);
    s.rpm += ((n && s.type.engine ? s.type.engine.idle : 0) - s.rpm) * Math.min(1, dt);
    s.ff = s.type.engine ? [s.engine.eng1 ? s.type.engine.idleFF : 0, s.engine.eng2 ? s.type.engine.idleFF : 0] : [0, 0];
    if (k >= 1) { s.push = null; s.brake = true; }
    return s;
  }

  // ---- 自動滑行：沿核准路線走，到終點停下 ----
  function autoTaxi(s, route, dt) {
    const pts = route.pts;
    if (s.taxiRoute !== route) { s.taxiRoute = route; s.taxiIdx = 1; }
    const seg = i => {
      const a = pts[i - 1], b = pts[i], dx = b.e - a.e, dy = b.n - a.n, l = Math.hypot(dx, dy) || 0.01;
      const t = clamp(((s.e - a.e) * dx + (s.n - a.n) * dy) / (l * l), 0, 1);
      return { l, t, d: Math.hypot(s.e - a.e - dx * t, s.n - a.n - dy * t), hdg: (deg(Math.atan2(dx, dy)) + 360) % 360 };
    };
    // 前進到目前所在的線段
    for (let i = s.taxiIdx; i < Math.min(pts.length, s.taxiIdx + 6); i++) {
      const cur = seg(i);
      if (i > s.taxiIdx && cur.d < seg(s.taxiIdx).d + 1) s.taxiIdx = i;
    }
    while (s.taxiIdx < pts.length - 1 && seg(s.taxiIdx).t > 0.98) s.taxiIdx++;
    const gs = Math.hypot(s.v.x, s.v.y), here = seg(s.taxiIdx);
    // 前視點與剩餘距離
    let look = Math.max(s.type.jet ? 16 : 9, gs * 2.2), i = s.taxiIdx, start = here.t * here.l, target = pts[pts.length - 1];
    let remain = here.l - start;
    for (let j = i + 1; j < pts.length; j++) remain += Math.hypot(pts[j].e - pts[j - 1].e, pts[j].n - pts[j - 1].n);
    let along = start + look;
    for (; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], l = Math.hypot(b.e - a.e, b.n - a.n) || 0.01;
      if (along <= l) { const k = along / l; target = { e: a.e + (b.e - a.e) * k, n: a.n + (b.n - a.n) * k }; break; }
      along -= l;
    }
    const att = attitude(s);
    const err = diff((deg(Math.atan2(target.e - s.e, target.n - s.n)) + 360) % 360, att.hdg);
    s.rudder = clamp(err / (s.type.jet ? 18 : 25), -1, 1);
    // 前方彎道先減速
    let bend = Math.abs(err), d = here.l - start;
    for (let j = s.taxiIdx + 1; j < pts.length && d < 70; j++) { const x = seg(j); if (x.l > 6) bend = Math.max(bend, Math.abs(diff(x.hdg, att.hdg))); d += x.l; }
    let want = bend > 55 ? 3.5 : bend > 25 ? 5.5 : (s.type.jet ? 11 : 7);
    want = Math.min(want, Math.sqrt(Math.max(0, remain - 2) * 0.7));
    const end = Math.hypot(pts[pts.length - 1].e - s.e, pts[pts.length - 1].n - s.n);
    const arrived = remain < 6 || (end < 8 && remain < 30);
    if (arrived) want = 0;
    s.throttle = gs < want - 0.4 ? (s.type.jet ? (gs < 2 ? 0.2 : 0.11) : (gs < 2 ? 0.3 : 0.18)) : 0;
    s.brake = gs > want + 0.8 || want === 0;
    return { arrived: arrived && gs < 0.5, remain };
  }

  function rotate(s, roll, pitch, yaw) {
    let { f, r, u } = s, c, k, t;
    c = Math.cos(pitch); k = Math.sin(pitch);
    t = add(mul(f, c), u, k); u = add(mul(u, c), f, -k); f = t;
    c = Math.cos(roll); k = Math.sin(roll);
    t = add(mul(r, c), u, -k); u = add(mul(u, c), r, k); r = t;
    c = Math.cos(yaw); k = Math.sin(yaw);
    t = add(mul(f, c), r, k); r = add(mul(r, c), f, -k); f = t;
    f = norm(f); r = norm(add(r, f, -dot(r, f))); u = cross(r, f);
    s.f = f; s.r = r; s.u = u;
  }

  function attitude(s) {
    const hdg = (deg(Math.atan2(s.f.x, s.f.y)) + 360) % 360;
    const pitch = deg(Math.asin(clamp(s.f.z, -1, 1)));
    const bank = deg(Math.atan2(-s.r.z, s.u.z));
    return { hdg, pitch, bank };
  }

  // 給儀表和塔台用的讀數
  function read(s, wind) {
    const wr = rad(wind.from + 180), wk = wind.kt / KT;
    const va = { x: s.v.x - Math.sin(wr) * wk, y: s.v.y - Math.cos(wr) * wk, z: s.v.z };
    const gs = Math.hypot(s.v.x, s.v.y), atm = atmosphere(s.h), k = Math.sqrt(atm.rho / 1.225);
    return {
      e: s.e, n: s.n, ...attitude(s),
      ias: (s.onGround ? Math.max(0, va.x * s.f.x + va.y * s.f.y) : len(va)) * k * KT,
      tas: len(va) * KT, mach: len(va) / atm.sound,
      gs: gs * KT, altFt: s.h * FT, aglFt: (s.h - Nav.heightAt(s.e, s.n)) * FT,
      vs: s.v.z * FT * 60, track: gs > 1 ? (deg(Math.atan2(s.v.x, s.v.y)) + 360) % 360 : attitude(s).hdg,
      onGround: s.onGround, beta: s.beta, stall: s.stall, pushing: !!s.push, vnavWait: !!s.vnavWait,
      overspeed: s.type.jet && ((len(va) * k * KT > s.type.flapMax[Math.max(0, s.type.flaps.indexOf(s.flaps))] + 8) || (s.gear && !s.onGround && len(va) * k * KT > s.type.vle + 5))
    };
  }

  // 依航程加油：備用油＋每浬耗油
  const planFuel = (type, nm) => Math.min(type.fuelFull, Math.max(type.fuelLoad, Math.round((type.reserve + nm * type.burnNm) / 100) * 100));
  const Flight = { TYPES, planFuel, create, step, read, attitude, basis, pushback, autoTaxi, atmosphere, groundEffect, KT, FT };
  g.Flight = Flight;
  if (typeof module !== 'undefined') module.exports = Flight;
})(typeof window !== 'undefined' ? window : globalThis);
