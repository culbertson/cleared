// 渦扇引擎啟動程序。空中巴士（含 ATR）：ENG MODE 轉 IGN 後開 MASTER，其餘自動；
// 波音：START 轉 GRD 帶轉，N2 到 25% 再把燃油開關扳到 RUN
(function (g) {
  const IDLE = 58, FUEL_MIN = 25;
  const boeing = T => /^B/.test(T.id);
  function state(s, k) {
    const all = s.start || (s.start = {});
    return all[k] || (all[k] = { n2: s.engine[k] ? IDLE : 0, phase: s.engine[k] ? 'run' : 'off' });
  }
  function blocked(s, k) {
    const en = s.engine, other = k === 'eng1' ? 'eng2' : 'eng1';
    if (s.fail && s.fail[k]) return '這具引擎故障，無法啟動';
    if (!en.master) return '先打開 BATTERY';
    if (!en.apu && !en[other]) return '沒有啟動氣源：先啟動 APU（或另一具引擎）';
    if (s.throttle > 0.15) return '推力桿收到怠速才能啟動';
    return null;
  }
  function shut(s, k) {
    if (!s.onGround) return '空中不要關引擎；故障時拉火警手柄';
    s.engine[k] = false; s.engine.running = s.engine.eng1 || s.engine.eng2;
    state(s, k).phase = 'off';
    return `引擎 ${k.slice(3)} 關車`;
  }
  // what：'master'（空巴）、'start' 或 'fuel'（波音）。回傳要顯示的訊息
  function press(s, k, what) {
    const q = state(s, k), n = k.slice(3);
    if (q.phase === 'run') return what === 'start' ? '引擎已經在運轉' : shut(s, k);
    if (what === 'fuel') {
      if (q.phase === 'light') { q.phase = 'off'; return `FUEL ${n} CUTOFF`; }
      if (q.phase !== 'crank') return `先把 START ${n} 轉到 GRD 讓引擎轉起來`;
      if (q.n2 < FUEL_MIN) { q.phase = 'off'; return `N2 只有 ${Math.round(q.n2)}% 就供油：熱啟動！已中止，等轉速下來再重來`; }
      q.phase = 'light'; return `FUEL ${n} RUN，點火`;
    }
    if (q.phase !== 'off') { q.phase = 'off'; return `引擎 ${n} 中止啟動`; }
    if (what === 'master' && !s.engine.ign) return '先把 ENG MODE 轉到 IGN/START';
    const why = blocked(s, k); if (why) return why;
    q.phase = what === 'start' ? 'crank' : 'auto';
    return what === 'start' ? `START ${n} GRD，N2 到 ${FUEL_MIN}% 後開燃油` : `MASTER ${n} ON，自動啟動中`;
  }
  // 每一步更新轉速；引擎剛穩定怠速時回傳它的編號
  function update(s, dt) {
    let done = null;
    for (const k of ['eng1', 'eng2']) {
      const q = state(s, k);
      if (s.engine[k] && q.phase !== 'run') { q.phase = 'run'; q.n2 = IDLE; }
      if (!s.engine[k] && q.phase === 'run') q.phase = 'off';
      if (q.phase === 'auto') q.n2 += (q.n2 < 22 ? 1.6 : 2.4) * dt;
      else if (q.phase === 'light') q.n2 += 2.6 * dt;
      else if (q.phase === 'crank') q.n2 = Math.min(28, q.n2 + 1.8 * dt);
      else if (q.phase === 'off') q.n2 = Math.max(0, q.n2 - 4 * dt);
      if ((q.phase === 'auto' || q.phase === 'light') && q.n2 >= IDLE) { q.n2 = IDLE; q.phase = 'run'; s.engine[k] = true; s.engine.running = true; done = k; }
    }
    return done;
  }
  const Engines = { boeing, state, press, update, FUEL_MIN, IDLE };
  g.Engines = Engines;
  if (typeof module !== 'undefined') module.exports = Engines;
})(typeof window !== 'undefined' ? window : globalThis);
