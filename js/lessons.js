// 五堂教學課：固定教官「陳教官」，一步一步帶
(function (g) {
  const Nav = g.Nav, Airport = g.Airport;
  const diff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const h3 = h => String((Math.round(h) % 360 + 360) % 360 || 360).padStart(3, '0');
  const flapIdx = s => s.type.flaps.indexOf(s.flaps);
  const toThr = c => { const r = Airport.rwy(c.atc.runway); return Math.hypot(c.s.e - r.entry.e, c.s.n - r.entry.n); };
  const trainer = o => Object.assign({ type: 'FT1', mode: 'pattern', level: 'easy', events: 0, wx: 'calm', tod: 'day', sky: 'clear' }, o);
  // 起飛、平飛這類課的通用提醒
  const flyWarn = c => c.r.onGround ? null : c.r.stall ? '失速了！推桿、油門推滿。' : c.r.ias < 55 && c.r.aglFt > 60 ? '速度太低，機頭壓下來一點。' : Math.abs(c.r.bank) > 35 ? '坡度太大，把翅膀放平。' : null;
  const AIR_HDG = Math.round(Airport.RWY_HDG);

  const LIST = [
    {
      id: 1, title: '認識飛機與滑行', sub: '藍鵲 FT-1・松山停機坪', atc: true,
      opt: trainer({ tstart: 'apron' }),
      steps: [
        { say: '你好，我是陳教官。左邊是油門，右下角是方向舵和煞車，右上角 COMMS 是無線電。先按 COMMS，跟地面管制請求滑行。', done: c => ['taxi', 'holdshort', 'lineup'].includes(c.atc.stage) },
        { say: '塔台給你滑行路線了，按黃色按鈕覆誦，然後放開煞車。', done: c => !c.s.brake && !c.atc.pending },
        { say: '油門往上推一點點，讓飛機開始滾。', done: c => c.r.gs > 4 },
        { say: '沿著紫色線走，用下面的方向舵轉彎。速度不要超過 20 節，停在跑道等待點前面。想省力可以按自動滑行。', done: c => ['holdshort', 'lineup'].includes(c.atc.stage) && c.r.gs < 2, warn: c => c.r.gs > 22 ? '滑太快了，收油門，點一下煞車。' : null }
      ],
      bye: '停得很好。滑行就是慢、穩、看指示牌。第一課完成。'
    },
    {
      id: 2, title: '起飛與爬升', sub: '藍鵲 FT-1・松山跑道頭', opt: trainer({ tstart: 'runway' }),
      steps: [
        { say: '第二課，起飛。塔台那邊我處理好了。放開煞車，油門推到底，用方向舵讓飛機保持在中線上。', done: c => c.r.gs > 25 && c.s.throttle > 0.9 },
        { say: '注意空速。到 55 節，把搖桿輕輕往下拉，讓機頭抬起來。', done: c => !c.r.onGround && c.r.aglFt > 25 },
        { say: '離地了！保持這個姿態爬升，空速維持在 70 到 80 節。', done: c => c.r.aglFt > 600 },
        { say: '高度到 1,500 呎改平：搖桿回中、稍微推一點，油門收到七成左右，讓升降率接近零。', done: c => Math.abs(c.r.altFt - 1500) < 200 && Math.abs(c.r.vs) < 250, hold: 5 }
      ],
      warn: flyWarn, bye: '漂亮的起飛。記住：速度比高度重要。第二課完成。'
    },
    {
      id: 3, title: '平飛、轉彎與慢速', sub: '藍鵲 FT-1・空中 2,000 呎', opt: trainer({ tstart: 'runway' }),
      setup: () => {
        const p = Airport.pos(-6000, -2500);
        const s = g.Flight.create({ e: p.e, n: p.n, h: 2000 / 3.28084, hdg: AIR_HDG, speed: 90 });
        s.throttle = 0.5; s.trim = 2; s.assist = true; return s;
      },
      steps: [
        { say: '第三課，我們已經在 2,000 呎。先練平飛：高度和機翼都保持住，撐 15 秒。', done: c => Math.abs(c.r.altFt - 2000) < 150 && Math.abs(c.r.bank) < 8, hold: 15 },
        { say: `向右轉到航向 ${h3(AIR_HDG + 90)}。搖桿往右，坡度大約 20 度，快到的時候提早改平。`, done: c => diff(c.r.hdg, AIR_HDG + 90) < 8 && Math.abs(c.r.bank) < 10, hold: 2 },
        { say: `很好。現在向左轉回航向 ${h3(AIR_HDG)}。轉彎會掉高度，記得帶一點桿，保持 2,000 呎。`, done: c => diff(c.r.hdg, AIR_HDG) < 8 && Math.abs(c.r.bank) < 10 && Math.abs(c.r.altFt - 2000) < 300, hold: 2 },
        { say: '慢速飛行：油門收到兩三成，保持高度，讓速度慢慢降到 62 節以下。', done: c => c.r.ias < 62 && Math.abs(c.r.altFt - 2000) < 350 },
        { say: '感覺到舵變軟了吧。現在改出：油門推滿、機頭稍微壓低，加速回 80 節。', done: c => c.r.ias > 80 }
      ],
      warn: c => c.r.stall ? '失速！推桿、油門推滿。' : c.r.altFt < 1200 ? '太低了，先爬回 2,000 呎。' : null, bye: '轉彎和失速改出都有模有樣。第三課完成。'
    },
    {
      id: 4, title: '進場與落地', sub: '藍鵲 FT-1・松山五邊', opt: trainer({ tstart: 'final' }), graded: true,
      steps: [
        { say: '第四課，落地。你現在在五邊。空速保持 65 節，瞄準跑道頭。看跑道旁的燈：兩紅兩白代表高度剛好。', done: c => toThr(c) < 1200 || c.r.onGround },
        { say: '速度穩住。過了跑道頭，油門慢慢收掉，搖桿輕輕往下拉，讓飛機貼著地面飄一下。', done: c => c.r.onGround },
        { say: '輪子著地了。機頭放下，踩煞車停下來。', done: c => c.r.onGround && c.r.gs < 4 }
      ],
      warn: c => c.r.onGround ? null : c.r.ias < 55 ? '速度太低，推一點、加油門。' : c.r.ias > 85 && c.r.aglFt < 200 ? '太快了，收油門。' : c.r.vs < -900 ? '下沉太快，拉一點、加油門。' : null,
      bye: '落地完成。第四課結束。'
    },
    {
      id: 5, title: 'A321neo 進場與 ILS', sub: '桃園 → 那霸・進場段', atc: true, graded: true,
      opt: { type: 'jet', plane: 'A21N', dep: 'RCTP', arr: 'ROAH', start: 'approach', level: 'easy', events: 0, wx: 'calm', tod: 'day', sky: 'clear', depRwy: '', arrRwy: '' },
      steps: [
        { say: '最後一課換 A321。自動駕駛和自動油門開著。注意聽管制員，聽到指令按黃色按鈕覆誦，直到他給你 ILS 進場許可。', done: c => !!c.s.ap.app },
        { say: '拿到許可了。現在減速：按 FLAPS 放襟翼 1。', done: c => flapIdx(c.s) >= 1 },
        { say: '繼續，速度低於 200 放襟翼 2。起落架先不要放：現在還在 3,000 呎，放太早只會多阻力、多耗油。', done: c => flapIdx(c.s) >= 2 },
        { say: '順著下滑道下降。高度降到約 2,000 呎（離跑道約 6 海里）時，按 GEAR 放起落架，再放襟翼 3。', done: c => c.s.gear && flapIdx(c.s) >= 3 },
        { say: '再放襟翼 FULL。按 SPOILERS 選 A，把擾流板預位（顯示 ARM）。', done: c => flapIdx(c.s) >= 4 },
        { say: '1,000 呎以下要穩定：速度、下滑道、跑道中心都對。可以讓自動駕駛落地，也可以用力推住搖桿約半秒（或按 A/P 鈕）解除、自己接手。', done: c => c.r.onGround },
        { say: '著地！油門收到底，踩煞車，減到 30 節以下。', done: c => c.r.onGround && c.r.gs < 30 }
      ],
      warn: c => !c.r.onGround && c.r.aglFt < 1000 && !c.s.gear ? '起落架還沒放！' : !c.r.onGround && c.s.gear && c.r.aglFt > 2600 ? '起落架放太早了。真實的進場大約在 2,000 呎、離跑道 6 海里才放，太早會多阻力和耗油。' : null,
      bye: '你已經會飛 ILS 了。五堂課到這裡，接下來就是累積時數。'
    }
  ];

  // 執行一堂課：回傳要顯示和要念的東西
  function run(def) {
    let i = 0, held = 0, warned = 0, announced = -1, over = false, warnings = 0;
    return {
      def,
      get step() { return i; }, get total() { return def.steps.length; }, get warnings() { return warnings; }, get over() { return over; },
      text: () => over ? def.bye : def.steps[i].say,
      tick(c, dt) {
        if (over) return null;
        if (announced !== i) { announced = i; return { say: def.steps[i].say }; }
        const step = def.steps[i];
        held = step.done(c) ? held + dt : 0;
        if (held > (step.hold || 0.2)) {
          i++; held = 0;
          if (i >= def.steps.length) { i = def.steps.length - 1; over = true; return { say: def.bye, done: true }; }
          return null;
        }
        warned -= dt;
        const w = warned <= 0 && ((step.warn && step.warn(c)) || (def.warn && def.warn(c)));
        if (w) { warned = 7; warnings++; return { warn: w }; }
        return null;
      },
      progress: () => def.steps[i].hold > 2 && held > 0 ? Math.min(1, held / def.steps[i].hold) : 0
    };
  }

  g.Lessons = { LIST, run };
})(window);
