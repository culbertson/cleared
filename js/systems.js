// 飛機系統：電力、液壓、氣源、客艙加壓、積冰、油箱左右平衡、重心、超限後果、風切、機尾亂流、TCAS
(function (g) {
  const Nav = g.Nav || require('./nav.js').Nav;
  const FT = 3.28084, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function init() {
    return { batt: 1, cab: 0, ice: 0, imb: 0, xfeed: false, over: { flaps: 0, gear: 0, speed: 0 }, ws: null, wake: 0, tcas: null, said: {} };
  }
  // 三大系統的狀態（畫面和邏輯共用）
  function status(s, gpu) {
    const en = s.engine, airbus = !/^B/.test(s.type.id), f = s.fail || {};
    const gen = [en.eng1 && '引擎1發電機', en.eng2 && '引擎2發電機', en.apu && 'APU 發電機', gpu && '地面電源'].filter(Boolean);
    const ac = gen.length > 0 && en.master, rat = !en.eng1 && !en.eng2 && !s.onGround;
    const hydOk = !f.hyd;
    const names = airbus ? ['GREEN', 'YELLOW', 'BLUE'] : ['A', 'B', 'STBY'];
    const psi = [en.eng1 && hydOk ? 3000 : rat && !airbus ? 1500 : 0, en.eng2 && hydOk ? 3000 : 0, (ac || rat) && hydOk ? 3000 : 0];
    const bleed = [en.eng1 && '引擎1', en.eng2 && '引擎2', en.apu && s.h * FT < 20000 && 'APU'].filter(Boolean);
    return { ac, gen, names, psi, anyHyd: psi.some(p => p > 1000), bleed, packs: bleed.length > 0 && !f.decomp };
  }

  // 重心（%MAC）：貨多、乘客多會往後移一些，油少也會
  function cg(s, load) {
    if (!load) return 25;
    const cargo = load.stowed / Math.max(1, s.type.mtow), pax = load.boarded * 95 / s.type.mtow;
    return clamp(22 + cargo * 110 + pax * 40 - (s.fuel / s.type.fuelFull) * 4, 15, 40);
  }

  // env：{sky, oat(地面氣溫°C), antiIce, gpu, traffic, load, weather(風切是否可能), rnd}
  // 回傳這一步要告訴玩家的事件 [{id, text, sec}]
  function update(s, dt, env) {
    const q = s.sys || (s.sys = init()), out = [], rnd = env.rnd || Math.random;
    const say = (id, text, every = 20) => { q.said[id] = q.said[id] || 0; if (q.clock - q.said[id] >= every || !q.said[id]) { q.said[id] = q.clock || 0.001; out.push({ id, text }); } };
    q.clock = (q.clock || 0) + dt;
    const st = status(s, env.gpu), altFt = s.h * FT, ias = env.ias || 0;

    // 電力：沒有任何發電機時吃電瓶（約 30 分鐘）
    if (s.engine.master) q.batt = clamp(q.batt + (st.ac ? dt / 600 : -dt / 1800), 0, 1);
    if (q.batt <= 0 && !st.ac) { s.engine.master = s.engine.avionics = false; say('batt', '電瓶沒電了'); }

    // 客艙加壓
    const want = st.packs ? Math.min(8000, altFt * 8000 / 41000) : altFt;
    const rate = (st.packs ? 500 : (s.fail && s.fail.decomp ? 6000 : 1500)) / 60;
    q.cab += clamp(want - q.cab, -rate * dt, rate * dt);
    if (q.cab > 10000) say('cabin', '⚠ 客艙高度超過 10,000 呎：戴氧氣面罩，立刻下降到 10,000 呎');

    // 積冰：雲裡或雨中、氣溫 +2～-20°C
    const sat = (env.oat === undefined ? 25 : env.oat) - 1.98 * altFt / 1000;
    const moist = !s.onGround && env.sky !== 'clear' && s.h > 500 && s.h < 7500 && sat < 2 && sat > -20;
    q.ice = clamp(q.ice + (moist && !(env.antiIce && st.bleed.length) ? dt / 240 : env.antiIce && st.bleed.length ? -dt / 60 : sat > 5 ? -dt / 90 : 0), 0, 1);
    s.ice = q.ice;
    if (q.ice > 0.25 && !env.antiIce) say('ice', '⚠ 機翼結冰了：打開防冰（系統面板 ICE）', 45);

    // 油箱左右不平衡：單引擎時，沒開交輸就只用一邊的油
    const one = s.engine.eng1 !== s.engine.eng2 && !s.onGround;
    if (one && !q.xfeed) q.imb += (s.engine.eng1 ? -1 : 1) * dt * (s.type.burnNm || 8) * 0.06; // 公斤，正＝左邊比較重
    else if (q.xfeed && Math.abs(q.imb) > 1) q.imb -= Math.sign(q.imb) * Math.min(Math.abs(q.imb), 8 * dt);
    if (Math.abs(q.imb) > 1000) say('imb', `⚠ 油量左右差 ${Math.round(Math.abs(q.imb))} kg：打開 X-FEED`, 60);

    // 超過限速的後果
    if (!s.onGround && s.type.jet) {
      const fi = s.type.flaps.indexOf(s.flaps), over = (k, bad, limit, fn) => { q.over[k] = bad ? q.over[k] + dt : 0; if (q.over[k] > limit) { q.over[k] = 0; fn(); } };
      over('flaps', fi > 0 && ias > s.type.flapMax[fi] + 25, 4, () => { (s.fail = s.fail || {}).flaps = true; say('flapsbroke', '⚠ 超速太多，襟翼受損卡住'); });
      over('gear', s.gear && ias > s.type.vle + 30, 4, () => { (s.fail = s.fail || {}).gear = true; say('gearbroke', '⚠ 超速放輪，起落架受損'); });
      over('speed', ias > (s.type.vmo || 350) + 30, 8, () => { s.crashed = '嚴重超速，機體結構破壞'; });
    }

    // 風切：壞天氣時的五邊，先逆風增加、接著突然變順風
    const agl = (s.h - Nav.heightAt(s.e, s.n)) * FT;
    if (!q.ws && env.windshear && !s.onGround && agl < 1500 && agl > 400 && s.v.z < -1 && !q.wsDone && rnd() < dt / 60) { q.ws = { t: 0 }; q.wsDone = true; }
    if (q.ws) {
      q.ws.t += dt;
      s.shear = q.ws.t < 8 ? { head: 14 * q.ws.t / 8, down: 0 } : q.ws.t < 22 ? { head: -16, down: 3.5 } : null;
      if (q.ws.t > 6 && q.ws.t < 22) say('ws', '⚠ WINDSHEAR！推滿油門、拉起機頭、重飛', 30);
      if (q.ws.t >= 22) q.ws = null;
    } else s.shear = null;

    // 機尾亂流與 TCAS
    q.wake = Math.max(0, q.wake - dt); s.upset = 0; q.tcas = null;
    if (!s.onGround) {
      const hdg = Math.atan2(s.v.x, s.v.y), sp = Math.hypot(s.v.x, s.v.y) || 1;
      for (const a of env.traffic || []) {
        if (a.e === undefined) continue;
        const de = a.e - s.e, dn = a.n - s.n, dist = Math.hypot(de, dn), dz = (a.h - s.h) * FT;
        const ahead = de * Math.sin(hdg) + dn * Math.cos(hdg), side = Math.abs(de * Math.cos(hdg) - dn * Math.sin(hdg));
        if (a.h > 60 && ahead > 300 && ahead < 7400 && side < 120 && Math.abs(dz - 100) < 300) { if (!q.wake) say('wake', '機尾亂流！保持間隔', 30); q.wake = 4; }
        if (env.tcas && a.h > 150 && agl > 900) {
          const closing = ahead > 0 || dist < 900, tau = dist / sp;
          if (closing && dist < 2200 && Math.abs(dz) < 600) { q.tcas = { ra: dz > 0 ? 'descend' : 'climb', cs: a.cs }; say('ra', dz > 0 ? '⚠ TCAS RA：DESCEND（下降）' : '⚠ TCAS RA：CLIMB（爬升）', 25); }
          else if (closing && (dist < 5500 || tau < 40) && Math.abs(dz) < 850 && !q.tcas) { q.tcas = { ta: true, cs: a.cs }; say('ta', 'TCAS：TRAFFIC，注意附近的飛機', 30); }
        }
      }
    }
    if (q.wake > 0) s.upset = Math.sin(q.clock * 5) * 0.22 * Math.min(1, q.wake / 2);
    s.upset += clamp(q.imb / 8000, -1, 1) * 0.03;
    return out;
  }

  // 落地當下：超重落地要檢查
  function touchdown(s, td) {
    if (s.type.jet && s.mass > s.type.mlw + 500) {
      if (Math.abs(td.fpm) > 450) return { crash: '超重又重落地，起落架折斷' };
      return { text: `超重落地（超過 ${Math.round((s.mass - s.type.mlw) / 1000)} 噸）：停妥後需要做結構檢查` };
    }
    return null;
  }

  // 異常狀況檢查表
  function abnormal(s) {
    const f = s.fail || {}, q = s.sys || {}, out = [];
    const add = (title, ...items) => out.push({ title, items });
    if (s.fire) add(`引擎 ${s.fire} 火警`, '推力桿：怠速', '燃油開關 / MASTER：關', 'FIRE 手柄：拉下並噴滅火劑', '宣告 MAYDAY，就近降落');
    else if (f.eng1 || f.eng2) add('引擎失效', '方向舵：抵銷偏轉', '推力桿（故障側）：怠速', 'MASTER（故障側）：關', 'X-FEED：需要時打開', '宣告緊急，準備單引擎進場');
    if (f.hyd) add('液壓故障', '煞車效率降低：選最長的跑道', '放輪改用重力放下', '不要用反推以外的減速期待', '落地後停在跑道上等拖車');
    if (f.decomp || q.cab > 10000) add('客艙失壓', '氧氣面罩：戴上', '緊急下降到 10,000 呎（或最低安全高度）', 'MAYDAY、SQUAWK 7700', '安全帶燈：開');
    if (f.gear) add('起落架故障', '速度降到放輪限速以下', '重放一次起落架', '請低空通過讓塔台目視', '準備腹部著陸');
    if (f.flaps) add('襟翼故障', '不要超過目前位置的限速', '進場速度加快，跑道要更長', '性能頁重算落地距離');
    if (q.ice > 0.25) add('嚴重積冰', '防冰：開', '速度多加 10～20 節', '離開積冰高度');
    return out;
  }

  const Systems = { init, status, update, cg, touchdown, abnormal };
  g.Systems = Systems;
  if (typeof module !== 'undefined') module.exports = Systems;
})(typeof window !== 'undefined' ? window : globalThis);
