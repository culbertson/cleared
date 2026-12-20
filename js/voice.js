// 用講的回覆管制員：辨識出來的英文跟目前可以講的話比對
(function (g) {
  const WORDS = { zero: 0, one: 1, two: 2, three: 3, tree: 3, four: 4, five: 5, fife: 5, six: 6, seven: 7, eight: 8, nine: 9, niner: 9 };
  function tokens(text) {
    const out = []; let digits = '';
    const flush = () => { if (digits) { out.push(...digits.split('')); digits = ''; } };
    for (let w of String(text).toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').replace(/i l s/g, 'ils').replace(/[,.?!]/g, ' ').replace(/-/g, ' ').split(/\s+/).filter(Boolean)) {
      if (w in WORDS) w = String(WORDS[w]);
      if (/^\d+[lrc]?$/.test(w)) { digits += w.replace(/\D/g, ''); flush(); const side = w.replace(/\d/g, ''); if (side) out.push({ l: 'left', r: 'right', c: 'center' }[side]); continue; }
      if (w === 'thousand') { out.push('0', '0', '0'); continue; }
      if (w === 'hundred') { out.push('0', '0'); continue; }
      if (w === 'alpha') w = 'a';
      flush(); out.push(w);
    }
    return out;
  }
  // 兩句話有多像（0～1）：以該講的那句為準，數字比一般字重要
  function score(said, want) {
    // 呼號講不講都可以
    const strip = t => { const i = t.indexOf('bravo'); return i < 0 ? t : [...t.slice(0, i), ...t.slice(i + 4)]; };
    const have = strip(tokens(said)), need = strip(tokens(want));
    const pool = [...have]; let got = 0, total = 0;
    for (const w of need) {
      const weight = /^\d$/.test(w) ? 1.5 : 1; total += weight;
      const i = pool.indexOf(w); if (i >= 0) { got += weight; pool.splice(i, 1); }
    }
    if (!total) return 0;
    return got / total - Math.min(0.3, pool.length / Math.max(8, need.length) * 0.3);
  }
  function match(said, options) {
    let best = null, top = 0.45;
    for (const o of options) { if (!o.en) continue; const v = score(said, o.en); if (v > top) { top = v; best = o; } }
    return best;
  }
  const Recognition = () => g.SpeechRecognition || g.webkitSpeechRecognition;
  let live = null;
  function listen(done, fail) {
    const R = Recognition();
    if (!R) return fail('這支瀏覽器不支援語音辨識');
    if (live) { try { live.stop(); } catch (e) { /* 已經停了 */ } live = null; return; }
    try {
      const r = live = new R();
      r.lang = 'en-US'; r.interimResults = false; r.maxAlternatives = 3;
      r.onresult = e => done([...e.results[0]].map(a => a.transcript));
      r.onerror = e => fail(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? '麥克風沒有開放給這個網頁，請改用按鈕' : e.error === 'no-speech' ? '沒聽到聲音' : '語音辨識失敗（' + e.error + '）');
      r.onend = () => { live = null; };
      r.start();
    } catch (e) { live = null; fail('語音辨識無法啟動，請改用按鈕'); }
  }
  const Voice = { tokens, score, match, listen, supported: () => !!Recognition() };
  g.Voice = Voice;
  if (typeof module !== 'undefined') module.exports = Voice;
})(typeof window !== 'undefined' ? window : globalThis);
