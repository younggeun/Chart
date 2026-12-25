/* 거래량 배수 글자 검사. node tools/volume_check.js */
const C = require('../docs/stock/calc.js'), V = require('../docs/stock/levels.js');
let bad = 0;
const same = (name, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) bad++; console.log(x === y ? '통과' : '실패', name, x === y ? '' : `나온 값 ${x} 기대한 값 ${y}`); };
// 배수: 앞선 20봉 평균과 비교. 봉이 모자라거나 평소 거래가 없으면 없음
const v = [...Array(20).fill(100), 550, 100];
same('앞선 20봉 평균의 몇 배', C.volRatio(v, v.map((_, i) => i), 0).slice(19).map((r) => r && +r.toFixed(3)), [null, 5.5, +(100 / 122.5).toFixed(3)]);
same('평소 거래가 없으면 없음', C.volRatio([...Array(20).fill(0), 5], Array(21).fill(0), 0)[20], null);
same('배수 글자', [5.53, 1.16, 0.44, 0.02, 9.96, 10.4, 123.4, null].map(C.times), ['5.5배', '1.2배', '0.4배', '0.0배', '10배', '10배', '123배', '']);
same('거래량 글자', [0, 850, 9999, 10000, 90238, 477726, 2715000, 99999999, 123456789, 12345678901].map(C.amount), ['0', '850', '9,999', '1만', '9만', '48만', '272만', '1억', '1.2억', '123억']);
same('선물의 소수 거래량', [0.1234, 12.345, 123.4].map(C.amount), ['0.12', '12.35', '123']);
// 차트 왼쪽 글자
same('끝난 봉', C.volWord(2715000, 1.16, false), '거래량 272만 · 평소의 1.2배');
same('아직 안 끝난 봉', C.volWord(120000, 0.4, true), '거래량 12만 · 지금까지 평소의 0.4배');
same('비교할 봉이 모자라면 거래량만', C.volWord(850, null, true), '거래량 850');
// 막대 위 숫자: 3배 넘은 봉에만, 많으면 큰 것부터 여섯 개
same('3배 이상만 큰 것부터', C.volPeaks([null, 2.99, 3, 5.5, 1], 0, 4), [3, 2]);
same('보이는 봉만', C.volPeaks([9, 3, 5.5, 9], 1, 2), [2, 1]);
same('여섯 개까지', C.volPeaks([3, 4, 5, 6, 7, 8, 9, 10], 0, 7), [7, 6, 5, 4, 3, 2]);
// 흐름 머리 줄: 상태를 정한 날(레벨 기준일) 봉의 배수
const s = V.parse(require('./flow_sample.json')), D = {t: [...Array(20).fill(0).map((_, i) => 20261101 + i), 20261224, 20261228], v: [...Array(20).fill(100), 120, 900]};
const r = C.volRatio(D.v, D.t, 0);
same('오늘 봉이 아니라 기준일 봉', V.flowHead(s, '064400', D.t, r.map(C.times)), '흐름 · 오늘 돌파 · 거래량 1.2배');
same('새로·지지 없음과 함께', [V.flowHead(s, '437730', D.t, r.map(C.times)), V.flowHead(s, '053800', D.t, r.map(C.times))], ['흐름 · 지지 중 · 새로 · 거래량 1.2배', '흐름 · 지지 중 · 가까운 지지 없음 · 거래량 1.2배']);
same('기준일 봉이 없거나 배수가 없으면 뺌', [V.flowHead(s, '064400', [20261223], ['2배']), V.flowHead(s, '064400', [20261224], ['']), V.flowHead(s, '064400')], Array(3).fill('흐름 · 오늘 돌파'));
console.log('실패', bad); process.exit(bad ? 1 : 0);
