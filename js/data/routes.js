// 現實中有定期班機的航線（城市對，去回程都可以飛）。只列航線，不放航空公司名稱與班號
(function (g) {
  const T = (from, list) => list.split(' ').map(to => [from, to]);
  const ROUTES = [
    ['台灣國內', [...T('RCSS', 'RCQC RCBS RCYU RCFN'), ...T('RCKH', 'RCQC RCBS RCYU'), ...T('RCMQ', 'RCQC RCBS')]],
    ['日本', [...T('RCTP', 'RJAA RJBB RJGG RJFF RJCC ROAH ROIG'), ...T('RCSS', 'RJTT'), ...T('RCKH', 'RJAA RJBB ROAH')]],
    ['日本國內', [...T('RJTT', 'RJCC RJFF ROAH RJOO RJBB ROIG'), ...T('RJOO', 'RJCC ROAH RJFF'), ...T('ROAH', 'ROIG RJFF RJBB')]],
    ['韓國・港澳・中國', [...T('RCTP', 'RKSI RKPK VHHH VMMC ZSPD ZBAA'), ...T('RCKH', 'RKSI VHHH VMMC'), ...T('RCSS', 'ZSPD'), ...T('RKSI', 'RJAA RJBB VHHH')]],
    ['東南亞', [...T('RCTP', 'RPLL VTBS WSSS WMKK VVTS VVNB WIII WADD PTRO'), ...T('RCKH', 'RPLL VTBS VVTS'), ...T('VHHH', 'RPLL VTBS WSSS'), ...T('WSSS', 'WMKK WIII VTBS')]],
    ['美洲', [...T('RCTP', 'KLAX KSFO KSEA CYVR KJFK KORD PGUM'), ...T('KJFK', 'KLAX EGLL LFPG'), ...T('RJAA', 'KLAX PANC')]],
    ['歐洲', [...T('RCTP', 'EDDF EHAM LOWW LFPG EDDM LIMC LKPR'), ...T('EGLL', 'EDDF LFPG EHAM LIMC'), ...T('OMDB', 'EGLL RCTP')]],
    ['大洋洲', [...T('RCTP', 'YSSY YBBN YMML NZAA'), ...T('YSSY', 'YMML NZAA YBBN')]]
  ];
  g.ROUTES = ROUTES;
  if (typeof module !== 'undefined') module.exports = ROUTES;
})(typeof window !== 'undefined' ? window : globalThis);
