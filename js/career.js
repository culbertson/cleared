// 生涯：執照、飛行時數、機型檢定、固定角色
// 執照規則照 ICAO Annex 1（PPL 40 小時、CPL 200 小時、ATPL 1,500 小時），但時數門檻縮短成約 1/5（遊戲玩家不可能飛那麼久）；
// 其餘規則照現實：收費載客要 CPL、當機長要 ATPL；每種機型還要自己的機型檢定（Type Rating）；體檢（Class 1）每 12 個月一次。
(function (g) {
  const TITLES = ['學員（無執照）', 'PPL 私人駕駛', 'CPL/IR 商用駕駛', 'ATPL 航空運輸駕駛', 'ATPL・教師機長'];
  const base = { level: 'easy', events: 1, wx: 'random', tod: 'day', sky: 'clear', depRwy: '', arrRwy: '' };
  const HLAB = { total: '總飛行時數', xc: '越野飛行', night: '夜航', inst: '儀器天氣飛行', lessons: '教學課' };
  // 第 i 個考試通過後升到 TITLES[i + 1]。need 的時數單位是小時（用你飛過的紀錄算，教學課、自由飛行、公司任務都算）
  const EXAMS = [
    {
      id: 'e1', title: '私人駕駛考試（PPL）', sub: '藍鵲 FT-1・松山起落航線一圈', need: { lessons: 5, total: 10 },
      opt: { ...base, type: 'FT1', mode: 'pattern', tstart: 'apron', events: 0, wx: 'calm' }, pass: { score: 70, viol: 1 },
      brief: '我是王考官。停機位出發，起飛繞一圈、落地、滑回來。塔台的話自己聽、自己覆誦，我只看不提醒。'
    },
    {
      id: 'e2', title: '商用駕駛與儀器檢定（CPL/IR）', sub: 'A321neo・高雄進場，多雲有風', need: { total: 40, xc: 6, night: 2, inst: 3 },
      opt: { ...base, type: 'jet', plane: 'A21N', dep: 'RCTP', arr: 'RCKH', start: 'approach', sky: 'cloud', wx: 'windy' }, pass: { score: 75, viol: 1 },
      brief: '今天考儀器進場。雲底不高，側風不小。跟著管制員做，落地要穩、要在中線上。'
    },
    {
      id: 'e3', title: '航空運輸駕駛考核（ATPL）', sub: 'A321neo・桃園到那霸全程，冷艙啟動', need: { total: 300, xc: 100, night: 20, inst: 15 },
      opt: { ...base, type: 'jet', plane: 'A21N', dep: 'RCTP', arr: 'ROAH', start: 'gate', level: 'real', sky: 'random', events: 1 }, pass: { score: 80, viol: 1 },
      brief: '全程考核，從冷艙開始。檢查表、放行許可、後推、設定自動駕駛，全部你自己來。我坐右座。'
    },
    {
      id: 'e4', title: '教師機長考核', sub: '777-300ER・成田夜間雨天進場', need: { total: 500 },
      opt: { ...base, type: 'jet', plane: 'B77W', dep: 'RCTP', arr: 'RJAA', start: 'approach', tod: 'night', sky: 'rain', wx: 'windy', events: 2 }, pass: { score: 85, viol: 0 },
      brief: '最後一關。重機、夜間、下雨、側風。教別人之前，先讓我看你自己飛得多乾淨。'
    }
  ];

  // 機型檢定：每一種機型各有一張（現實裡同家族有差異訓練，遊戲裡一型一張，各自考）
  const NAMES = { AT76: 'ATR 72-600', A20N: 'A320neo', A21N: 'A321neo', B38M: '737 MAX 8', B738: '737-800', A333: 'A330-300', A339: 'A330-900neo', A35K: 'A350-1000', A359: 'A350-900', B78X: '787-10', B789: '787-9', B77W: '777-300ER', B748: '747-8', A388: 'A380-800' };
  const GROUP = {}; for (const id in NAMES) GROUP[id] = id;
  const GROUPS = {}; for (const id in NAMES) GROUPS[id] = [NAMES[id], id];
  // 舊版存檔裡的檢定是「家族」編號，轉成這一族所有機型（不讓已經考過的人白考）
  const OLD_FAMILY = { AT7: ['AT76'], A320: ['A20N', 'A21N'], B737: ['B738', 'B38M'], A330: ['A333', 'A339'], A350: ['A35K', 'A359'], B787: ['B78X', 'B789'], B777: ['B77W'], B747: ['B748'], A380: ['A388'] };
  const migrateTypes = list => [...new Set((list || []).flatMap(t => OLD_FAMILY[t] || [t]))];
  const TYPE_EXAMS = Object.entries(GROUPS).map(([id, [name, plane]]) => ({
    id: 't-' + id, typeGroup: id, title: `${name} 機型檢定`, sub: `${name}・高雄進場，有風`, need: { lv: 2 },
    opt: { ...base, type: 'jet', plane, dep: 'RCTP', arr: 'RCKH', start: 'approach', sky: 'cloud', wx: 'windy' }, pass: { score: 75, viol: 1 },
    brief: `${name} 的機型檢定。我只看你這型飛機飛得穩不穩：進場速度、配平、襟翼時機，還有落地。`
  }));

  // 管制員：同一個單位永遠是同一個人
  const CREW = {
    tw: ['林', '黃', '張', '李', '吳', '蔡'], jp: ['佐藤', '鈴木', '高橋', '田中', '渡邊', '伊藤'],
    hk: ['陳', '何', '梁'], kr: ['金', '朴', '李']
  };
  function controller(who) {
    const s = String(who || '');
    const region = /Naha|Tokyo|Kobe|Fukuoka|Sapporo|Narita|Haneda|Kansai|Itami|Osaka|Chubu|Chitose|Ishigaki|那霸|東京|神戶|福岡|札幌|成田|羽田|關西|伊丹|中部|千歲|石垣|新千歲/i.test(s) ? 'jp'
      : /Hong Kong|香港/i.test(s) ? 'hk' : /Incheon|仁川/i.test(s) ? 'kr' : 'tw';
    let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 9973;
    return CREW[region][h % CREW[region].length] + '管制員';
  }

  // 時數紀錄：分鐘。c.hrs = { total, xc, night, inst }
  const emptyHrs = () => ({ total: 0, xc: 0, night: 0, inst: 0 });
  const hours = m => (m / 60);
  const hText = m => hours(m).toFixed(m >= 6000 ? 0 : 1);
  // 一趟落地的飛行記進時數。f = { mins, xc, night, inst }
  function addFlight(c, f) {
    const h = c.hrs || (c.hrs = emptyHrs());
    h.total += f.mins; if (f.xc) h.xc += f.mins; if (f.night) h.night += f.mins; if (f.inst) h.inst += f.mins;
  }
  // 能不能考下一張：回傳 { ready, frac, items, text }
  function status(c, lessonsDone) {
    const ex = EXAMS[c.lv];
    if (!ex) return { ready: false, frac: 1, items: [], text: '已是最高階' };
    const h = c.hrs || emptyHrs();
    const items = Object.entries(ex.need).map(([k, need]) => {
      const have = k === 'lessons' ? lessonsDone : hours(h[k] || 0);
      return { k, label: HLAB[k], have: Math.min(have, need), raw: have, need, ok: have >= need, unit: k === 'lessons' ? '堂' : '小時' };
    });
    const ready = items.every(i => i.ok), frac = items.reduce((s, i) => s + i.have / i.need, 0) / items.length;
    const lack = items.find(i => !i.ok);
    return { ready, frac, items, text: ready ? `可以參加${ex.title}！` : `${TITLES[c.lv + 1].split(' ')[0]} 還差：${lack.label} ${lack.k === 'lessons' ? Math.floor(lack.have) : lack.have.toFixed(1)}/${lack.need} ${lack.unit}` };
  }
  // 公司任務：你能不能親自開這型飛機。medOk＝體檢有沒有過期
  function airlineAccess(c, type, medOk) {
    const grp = GROUP[type], name = grp ? GROUPS[grp][0] : type;
    if (c.lv < 2) return { ok: false, why: `你還沒有商用駕駛執照（CPL/IR）。現實規則：收費載客一定要 CPL，你現在是「${TITLES[c.lv]}」。到「生涯」考照。` };
    if (!(c.types || []).includes(grp)) return { ok: false, why: `你沒有「${name}」的機型檢定（Type Rating），不能開這型飛機。到「生涯」考。` };
    if (medOk === false) return { ok: false, why: '你的 Class 1 體檢過期了，不能飛。到公司「總覽」頁續檢。' };
    return { ok: true, captain: c.lv < 3, why: c.lv < 3 ? `你持 CPL，在公司裡擔任副駕駛：每趟要外聘一位機長（機長薪水算在成本）。取得 ATPL 才能自己當機長。` : '' };
  }
  g.Career = { migrateTypes, TITLES, EXAMS, TYPE_EXAMS, GROUP, GROUPS, HLAB, controller, status, addFlight, airlineAccess, emptyHrs, hours, hText };
})(typeof window !== 'undefined' ? window : globalThis);
