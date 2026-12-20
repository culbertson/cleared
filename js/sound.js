// 引擎、風切、滾行、系統與警告音，全部即時合成（不用音檔）
(function (g) {
  let ac = null, N = null, prev = null, alertT = 0, shakeT = 0, rollM = 0, altState = 'far', altFor = null;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function noiseBuffer(brown) {
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }
  const gain = (to, v = 0) => { const n = ac.createGain(); n.gain.value = v; n.connect(to); return n; };
  function filter(to, type, freq, q = 0.7) { const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; f.connect(to); return f; }
  function osc(to, type, freq) { const o = ac.createOscillator(); o.type = type; o.frequency.value = freq; o.connect(to); o.start(); return o; }
  function noise(to, buf) { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(0, Math.random()); return s; }

  function init() {
    try {
      ac = ac || new (g.AudioContext || g.webkitAudioContext)();
      ac.resume();
      if (N) return;
      const comp = ac.createDynamicsCompressor(); comp.connect(ac.destination);
      const out = gain(comp, 1), white = noiseBuffer(false), brown = noiseBuffer(true);
      // 引擎匯流排：在艙內聽會悶一點
      const cabin = filter(out, 'lowpass', 5000);
      const eng = gain(cabin, 0);
      N = { out, white, brown, cabin, eng };

      // 噴射引擎：風扇嘯聲、核心低鳴、高速氣流
      N.fan = gain(eng); N.fan1 = osc(N.fan, 'sawtooth', 200); N.fan2 = osc(N.fan, 'triangle', 207);
      N.fanHi = gain(eng); N.fan3 = osc(N.fanHi, 'sine', 900);
      N.core = gain(eng); N.coreF = filter(N.core, 'lowpass', 200); noise(N.coreF, brown);
      N.hiss = gain(eng); noise(filter(N.hiss, 'bandpass', 2600, 0.8), white);
      // 活塞引擎：點火頻率、半頻、螺旋槳拍打
      N.pist = gain(eng); const pl = filter(N.pist, 'lowpass', 650); N.p1 = osc(pl, 'sawtooth', 70); N.p2 = osc(pl, 'square', 35);
      const chop = ac.createGain(); chop.gain.value = 0; N.lfo = ac.createOscillator(); N.lfo.frequency.value = 38; N.lfo.connect(chop); chop.connect(N.pist.gain); N.lfo.start(); N.chop = chop;
      N.prop = gain(eng); noise(filter(N.prop, 'bandpass', 180, 1), brown);

      N.wind = gain(out); N.windF = filter(N.wind, 'lowpass', 600); noise(N.windF, white);
      N.roll = gain(out); N.rollF = filter(N.roll, 'lowpass', 120); noise(N.rollF, brown);
      N.rain = gain(out); noise(filter(N.rain, 'highpass', 1400, 0.5), white);
      N.buffet = gain(out); noise(filter(N.buffet, 'lowpass', 260), brown);
      N.radio = gain(out); noise(filter(N.radio, 'bandpass', 1900, 0.6), white);
    } catch (e) { ac = null; N = null; }
  }

  const set = (param, v, tc = 0.12) => param.setTargetAtTime(v, ac.currentTime, tc);

  // 一個短音：頻率、長度、音量、延後幾秒
  function beep(freq, dur, vol = 0.1, at = 0, type = 'sine', freqEnd) {
    const t = ac.currentTime + at, o = ac.createOscillator(), a = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.015, dur / 3)); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(a).connect(N.out); o.start(t); o.stop(t + dur + 0.05);
  }
  // 一陣噪音
  function burst(type, freq, q, dur, vol, at = 0, brown = false, attack = 0.02) {
    const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), a = ac.createGain();
    s.buffer = brown ? N.brown : N.white; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q;
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(vol, t + attack); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(a).connect(N.out); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  const FX = {
    click: () => burst('highpass', 3200, 0.7, 0.03, 0.12, 0, false, 0.003),
    apOff: () => { for (let k = 0; k < 3; k++) [720, 960, 1200].forEach((f, i) => beep(f, 0.09, 0.09, k * 0.34 + i * 0.075, 'square')); },
    altitude: () => [523, 659, 784].forEach(f => beep(f, 0.9, 0.05)),
    cabin: () => { beep(659, 0.8, 0.09); beep(523, 1.1, 0.09, 0.55); },
    gear: () => { burst('lowpass', 420, 1, 6, 0.09, 0, false, 0.4); beep(92, 5.8, 0.025, 0, 'sawtooth', 84); burst('lowpass', 130, 1, 0.35, 0.6, 6, true); },
    flaps: () => { beep(310, 2.6, 0.022, 0, 'triangle', 296); beep(622, 2.6, 0.01, 0, 'sine', 600); burst('bandpass', 900, 2, 2.6, 0.02, 0, false, 0.2); },
    spoiler: () => { burst('lowpass', 500, 0.8, 0.7, 0.16, 0, true, 0.1); },
    touchdown: hard => {
      const k = clamp(hard / 500, 0.25, 1.6);
      burst('lowpass', 110, 0.8, 0.45, 0.7 * k, 0, true, 0.008); beep(70, 0.35, 0.22 * k, 0, 'sine', 34);
      burst('bandpass', 1900, 5, 0.3, 0.12 * k, 0.02); burst('bandpass', 2300, 6, 0.25, 0.09 * k, 0.14);
    }
  };
  const play = (name, arg) => { if (N && on) try { FX[name](arg); } catch (e) { /* 播不出來就算了 */ } };
  let on = true;

  // s: 目前狀態；每個畫格呼叫一次
  function update(s, dt) {
    if (!N) return;
    on = s.enabled;
    const live = on && !s.paused;
    set(N.out.gain, live ? 1 : 0, 0.05);
    if (!live) { prev = null; return; }
    const jet = s.jet, run = s.running;
    set(N.cabin.frequency, s.inside ? (jet ? 1100 : 1800) : 6000, 0.2);
    set(N.eng.gain, run ? (s.inside ? 0.85 : 1) : 0, 0.4);
    if (jet && s.prop) {
      // 渦槳：六葉螺旋槳的低頻嗡鳴（約 100 Hz）加上渦輪的尖聲
      const tq = clamp(s.rpm, 0, 105) / 100, f = 84 + tq * 18;
      set(N.p1.frequency, f); set(N.p2.frequency, f * 2); set(N.lfo.frequency, 17);
      set(N.pist.gain, run ? 0.03 + tq * 0.06 : 0); set(N.chop.gain, run ? 0.015 + tq * 0.02 : 0); set(N.prop.gain, run ? 0.1 + tq * 0.22 + (s.reverse ? 0.15 : 0) : 0);
      set(N.fan1.frequency, 900 + tq * 500); set(N.fan2.frequency, 912 + tq * 510); set(N.fan3.frequency, 2400 + tq * 900);
      set(N.fan.gain, run ? 0.004 + tq * 0.006 : 0); set(N.fanHi.gain, run ? (s.inside ? 0.001 : 0.004) : 0); set(N.core.gain, run ? 0.03 : 0); set(N.hiss.gain, run ? tq * 0.02 : 0);
    } else if (jet) {
      const n = clamp(s.rpm, 0, 105) / 100;
      set(N.fan1.frequency, 70 + n * 560); set(N.fan2.frequency, 73 + n * 571); set(N.fan3.frequency, 400 + n * 2100);
      set(N.fan.gain, run ? 0.004 + n * n * 0.02 : 0);
      set(N.fanHi.gain, run ? n * (s.inside ? 0.002 : 0.009) : 0);
      set(N.coreF.frequency, 90 + n * 420 + (s.reverse ? 500 : 0)); set(N.core.gain, run ? 0.07 + n * n * 0.3 + (s.reverse ? 0.3 : 0) : 0, 0.25);
      set(N.hiss.gain, run ? n * n * n * 0.07 + (s.reverse ? 0.08 : 0) : 0, 0.25);
      set(N.pist.gain, 0); set(N.chop.gain, 0); set(N.prop.gain, 0);
    } else {
      const rpm = run ? clamp(s.rpm, 500, 2800) : 0, f = Math.max(10, rpm / 30);
      set(N.p1.frequency, f); set(N.p2.frequency, f / 2); set(N.lfo.frequency, f / 2);
      const lvl = run ? 0.035 + s.throttle * 0.05 : 0;
      set(N.pist.gain, lvl); set(N.chop.gain, lvl * 0.45); set(N.prop.gain, run ? 0.06 + s.throttle * 0.22 : 0);
      set(N.fan.gain, 0); set(N.fanHi.gain, 0); set(N.core.gain, 0); set(N.hiss.gain, 0);
    }
    const q = clamp(s.ias / (jet ? 340 : 140), 0, 1.3);
    set(N.windF.frequency, 300 + q * (s.inside ? 1500 : 2600)); set(N.wind.gain, q * q * (jet ? 0.11 : 0.09));
    set(N.rollF.frequency, 70 + s.gs * 1.6); set(N.roll.gain, s.onGround ? clamp(s.gs / 130, 0, 1) * 0.55 : 0, 0.1);
    set(N.buffet.gain, s.onGround ? 0 : q * ((s.spoiler ? 0.35 : 0) + (jet && s.gear ? 0.18 : 0)), 0.5);
    set(N.radio.gain, s.radio ? 0.012 : 0, 0.05);
    set(N.rain.gain, s.rain ? (s.inside ? 0.035 + q * 0.05 : 0.02) : 0, 0.4);
    // 地面接縫的喀噠聲
    if (s.onGround && s.gs > 6) { rollM += s.gs * 0.514 * dt; if (rollM > 22) { rollM = 0; burst('lowpass', 180, 1, 0.1, clamp(s.gs / 90, 0.1, 0.4), 0, true, 0.005); burst('lowpass', 180, 1, 0.1, clamp(s.gs / 110, 0.08, 0.3), 0.09, true, 0.005); } }

    // 狀態改變時的聲音
    const p = prev;
    if (p) {
      if (jet && s.gear !== p.gear) play('gear');
      if (s.flaps !== p.flaps) play('flaps');
      if (!!s.spoiler !== !!p.spoiler) play('spoiler');
      if (s.onGround && !p.onGround) play('touchdown', Math.abs(p.vs));
      if (jet && p.ap && !s.ap && !s.onGround) play('apOff');
      if (jet && ((p.alt < 10000 && s.alt >= 10000) || (p.alt > 10000 && s.alt <= 10000))) play('cabin');
    }
    // 接近指定高度、偏離指定高度
    if (s.tgtAlt !== altFor) { altFor = s.tgtAlt; altState = altFor && Math.abs(s.alt - altFor) < 900 ? 'near' : 'far'; }
    if (jet && altFor && !s.onGround) {
      const d = Math.abs(s.alt - altFor);
      if (altState === 'far' && d < 900) { altState = 'near'; play('altitude'); }
      else if (altState === 'near' && d < 150) altState = 'on';
      else if (altState === 'on' && d > 300) { altState = 'far2'; play('altitude'); }
      else if (altState === 'far2' && d < 150) altState = 'on';
    }
    prev = { gear: s.gear, flaps: s.flaps, spoiler: s.spoiler, onGround: s.onGround, vs: s.vs, ap: s.ap, alt: s.alt };

    // 失速與超速警告
    alertT -= dt;
    if ((s.stall || s.overspeed) && alertT <= 0 && !s.onGround) {
      if (!jet) { beep(420, 0.45, 0.14, 0, 'square'); alertT = 0.42; }
      else if (s.stall && s.boeing) { for (let i = 0; i < 9; i++) burst('lowpass', 240, 1, 0.035, 0.6, i * 0.05, true, 0.004); alertT = 0.45; }
      else if (s.stall) { for (let i = 0; i < 6; i++) beep(2900, 0.025, 0.06, i * 0.045, 'square'); alertT = 0.7; }
      else if (s.boeing) { for (let i = 0; i < 4; i++) burst('bandpass', 1500, 3, 0.04, 0.4, i * 0.11, false, 0.003); alertT = 0.44; }
      else { [880, 1320].forEach(f => beep(f, 0.3, 0.07)); alertT = 0.5; }
    }
  }
  // 塔台放開發話鍵的雜音
  function squelch() { if (N && on) burst('bandpass', 1900, 0.6, 0.14, 0.09, 0, false, 0.005); }
  function reset() { prev = null; altFor = null; altState = 'far'; alertT = 0; rollM = 0; if (N) set(N.out.gain, 0, 0.05); }

  g.Sound = { init, update, squelch, reset, play };
})(window);
