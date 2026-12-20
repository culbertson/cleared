// 生涯：階級、考照、固定角色
(function (g) {
  const TITLES = ['學員', '副駕駛', '資深副駕駛', '機長', '教師機長'];
  const base = { level: 'easy', events: 1, wx: 'random', tod: 'day', sky: 'clear', depRwy: '', arrRwy: '' };
  // 第 i 個考試通過後升到 TITLES[i + 1]
  const EXAMS = [
    {
      id: 'e1', title: '私人駕駛考試', sub: '藍鵲 FT-1・松山起落航線一圈', need: { lessons: 5 },
      opt: { ...base, type: 'FT1', mode: 'pattern', tstart: 'apron', events: 0, wx: 'calm' }, pass: { score: 70, viol: 1 },
      brief: '我是王考官。停機位出發，起飛繞一圈、落地、滑回來。塔台的話自己聽、自己覆誦，我只看不提醒。'
    },
    {
      id: 'e2', title: '副駕駛升等考核', sub: 'A321neo・高雄進場，多雲有風', need: { flights: 5 },
      opt: { ...base, type: 'jet', plane: 'A21N', dep: 'RCTP', arr: 'RCKH', start: 'approach', sky: 'cloud', wx: 'windy' }, pass: { score: 75, viol: 1 },
      brief: '今天考進場。雲底不高，側風不小。跟著管制員做，落地要穩、要在中線上。'
    },
    {
      id: 'e3', title: '機長航路考核', sub: 'A321neo・桃園到那霸全程，冷艙啟動', need: { flights: 12 },
      opt: { ...base, type: 'jet', plane: 'A21N', dep: 'RCTP', arr: 'ROAH', start: 'gate', level: 'real', sky: 'random', events: 1 }, pass: { score: 80, viol: 1 },
      brief: '全程考核，從冷艙開始。檢查表、放行許可、後推、設定自動駕駛，全部你自己來。我坐右座。'
    },
    {
      id: 'e4', title: '教師機長考核', sub: '777-300ER・成田夜間雨天進場', need: { flights: 25 },
      opt: { ...base, type: 'jet', plane: 'B77W', dep: 'RCTP', arr: 'RJAA', start: 'approach', tod: 'night', sky: 'rain', wx: 'windy', events: 2 }, pass: { score: 85, viol: 0 },
      brief: '最後一關。重機、夜間、下雨、側風。教別人之前，先讓我看你自己飛得多乾淨。'
    }
  ];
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
  // 能不能考：回傳 {ready, have, need, text}
  function status(lv, lessonsDone, flights) {
    const ex = EXAMS[lv];
    if (!ex) return { ready: false, have: 1, need: 1, text: '已是最高階' };
    const [kind, need] = Object.entries(ex.need)[0], have = kind === 'lessons' ? lessonsDone : flights;
    return { ready: have >= need, have: Math.min(have, need), need, text: have >= need ? `可以參加${ex.title}！` : kind === 'lessons' ? `完成教學課 ${have}/${need} 可考照` : `成功飛行 ${have}/${need} 趟可考照` };
  }
  g.Career = { TITLES, EXAMS, controller, status };
})(window);
