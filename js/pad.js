// 外接搖桿（藍牙手把）與震動。iPhone 的 Safari 支援手把，但不支援網頁震動
(function (g) {
  // 標準手把配置：0 A、1 B、2 X、3 Y、4 LB、5 RB、6 LT、7 RT、8 Back、9 Start、12~15 十字鍵
  const ACTIONS = { 0: 'brake', 1: 'spoiler', 2: 'gear', 3: 'view', 4: 'flapsUp', 5: 'flapsDown', 8: 'center', 9: 'pause', 12: 'trimDown', 13: 'trimUp' };
  const dead = v => Math.abs(v || 0) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88;

  function create(getPads) {
    let prev = [], used = false;
    function poll() {
      const list = getPads ? getPads() : (g.navigator && g.navigator.getGamepads ? g.navigator.getGamepads() : []);
      const p = list && [...list].find(x => x && x.connected !== false && x.buttons && x.axes);
      if (!p) { prev = []; return null; }
      const btn = i => p.buttons[i] ? p.buttons[i].value !== undefined ? p.buttons[i].value : +p.buttons[i].pressed : 0;
      const pressed = [];
      for (const [i, name] of Object.entries(ACTIONS)) { const now = btn(+i) > 0.5; if (now && !prev[i]) pressed.push(name); prev[i] = now; }
      // 左桿：滾轉、俯仰（往後拉抬頭）；右桿左右：方向舵；扳機：收、推油門
      const out = { x: dead(p.axes[0]), y: dead(p.axes[1]), rud: dead(p.axes[2]), throttle: btn(7) - btn(6), pressed, pad: p };
      if (out.x || out.y || out.rud || out.throttle || pressed.length) used = true;
      return out;
    }
    // 震動：手機（Android）和有馬達的手把；strength 0~1
    function buzz(ms, strength = 0.6) {
      try {
        if (g.navigator && g.navigator.vibrate) g.navigator.vibrate(ms);
        const list = getPads ? getPads() : (g.navigator && g.navigator.getGamepads ? g.navigator.getGamepads() : []);
        for (const p of list || []) if (p && p.vibrationActuator && p.vibrationActuator.playEffect) p.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 });
      } catch (e) { /* 不支援就算了 */ }
    }
    return { poll, buzz, get used() { return used; } };
  }

  g.Pad = { create, ACTIONS };
  if (typeof module !== 'undefined') module.exports = g.Pad;
})(typeof window !== 'undefined' ? window : globalThis);
