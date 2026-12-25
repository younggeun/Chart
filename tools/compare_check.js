/* 종목 비교 계산 검사: node tools/compare_check.js */
global.window = {}; global.localStorage = {getItem: () => '{"on":1,"codes":["005930","<img>",null]}', setItem: () => {}};
require('../docs/stock/compare.js'); const C = window.Compare; let bad = 0;
const eq = (n, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { bad++; console.log('실패', n, x, '≠', y); } else console.log('통과', n); };
eq('이상한 저장값은 버림', C.P.codes, ['005930', null, null]);
eq('같은 날짜', C.align([1, 2, 3], [1, 2, 3], [10, 20, 30]), [10, 20, 30]);
eq('빠진 날은 앞 종가', C.align([1, 2, 3], [1, 3], [10, 30]), [10, 10, 30]);
eq('늦게 상장', C.align([1, 2, 3], [2, 3], [20, 30]), [null, 20, 30]);
eq('하루 늦은 파일', C.align([1, 2, 3], [1, 2], [10, 20]), [10, 20, null]);
eq('상대만 있는 날은 건너뜀', C.align([1, 4], [1, 2, 3, 4], [10, 20, 30, 40]), [10, 40]);
eq('퍼센트', [0, 0.04, -0.04, 12.34, -21.4, 99.96, 1234.5].map(C.fmt), ['0.0%', '0.0%', '0.0%', '+12.3%', '-21.4%', '+100%', '+1,235%']);
eq('셋까지, 뺀 자리에 다시', [C.add('000660'), C.add('0193T0'), C.add('035420'), C.remove('005930'), C.add('035420'), C.P.codes], [true, true, false, null, true, ['035420', '000660', '0193T0']].map((v) => v));
eq('5분봉은 안 그림', [C.shows('d'), C.shows('h1'), C.shows('i5'), C.shows('i30')], [true, true, false, false]);
console.log('실패', bad); process.exit(bad ? 1 : 0);
