/* 내가 그은 선의 계산 검사: node tools/draw_check.js */
const mem = {k: JSON.stringify({A: [{k: 'h', a: {t: 202612210000, r: 1440, p: 100}, c: 1}, {k: 'x'}, {k: 't', a: {t: 202612210000, r: 1440, p: 100}}, {k: 'h', a: {t: 1, r: 1, p: 1}}, null], B: '<img>'})};
global.window = {}; global.localStorage = {getItem: (k) => mem[k] || null, setItem: (k, v) => { if (mem.full) throw new Error('꽉 참'); mem[k] = v; }};
require('../docs/stock/draw.js'); const D = window.Draw; let bad = 0;
const eq = (n, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { bad++; console.log('실패', n, x, '≠', y); } else console.log('통과', n); };
const d = [20261218, 20261221, 20261222, 20261223, 20261224, 20261228], w = [20261214, 20261221, 20261228], m = [202611, 202612], h4 = [2026122109, 2026122113, 2026122209, 2026122213], i5 = [202612220900, 202612220905];
eq('봉이 시작한 때', [202612, 20261221, 2026122109, 202612210905].map(D.norm), [202612010000, 202612210000, 202612210900, 202612210905]);
const at = (T, tf, i) => D.point(T, tf, i, 1);
eq('같은 봉', d.map((_, i) => D.index(d, 'd', at(d, 'd', i))), [0, 1, 2, 3, 4, 5]);
eq('일봉에서 그은 점: 주·월·4시간·5분', [D.index(w, 'w', at(d, 'd', 3)), D.index(m, 'm', at(d, 'd', 3)), D.index(h4, 'h4', at(d, 'd', 2)), D.index(i5, 'i5', at(d, 'd', 2))], [1, 1, 2, 0]);
eq('4시간봉에서 그은 점: 일봉', D.index(d, 'd', at(h4, 'h4', 3)), 2);
eq('주봉에서 그은 점: 일봉의 월요일', D.index(d, 'd', at(w, 'w', 1)), 1);
eq('월요일이 쉬는 날이면 그 주 첫날', D.index([20261218, 20261222, 20261223], 'd', at(w, 'w', 1)), 1);
eq('월봉에서 그은 점: 주봉', D.index([20261123, 20261130, 20261207], 'w', at(m, 'm', 1)), 2);
eq('받은 봉보다 앞', [D.index(d, 'd', {t: 202611180000, r: 1440, p: 1}) < -10, D.index(i5, 'i5', at(d, 'd', 0)) < -500], [true, true]);
eq('호가 단위', [1234.4, 3333, 12344, 33333, 104730, 234300, 1124300, 0.2].map(D.tick), [1234, 3335, 12340, 33350, 104700, 234500, 1124000, 1]);
// 자석: x는 봉마다 bw, y는 가격 그대로 아래로
const hi = [10, 12, 14, 30, 14, 12, 10, 11, 12], B = {h: hi, l: hi.map((v) => v - 8), o: hi.map((v) => v - 3), c: hi.map((v) => v - 5)}, mag = (bw, px, py) => { const m = D.magnet(B, bw, Math.max(0, Math.min(8, Math.round(px / bw))), (i) => i * bw, (v) => 100 - v, {x: px, y: py}); return m && [m.i, m.name, Math.round(m.d)]; };
eq('옆 봉을 눌러도 꼭짓점에', mag(4, 20, 72), [3, '고점', 4]);
eq('촘촘하면 꼭짓점만', D.magnet(B, 2, 5, (i) => i * 2, (v) => 100 - v, {x: 10, y: 88}).name, '고점');
eq('벌어지면 고가·저가도', mag(12, 24, 86), [2, '고가', 0]); eq('시가', mag(20, 40, 89), [2, '시가', 0]);
const lev = (px, py, from = 0, to = 8) => { const m = D.level(B, from, to, (i) => i * 20, (v) => 100 - v, {x: px, y: py}, 200); return m && [m.i, m.name]; };
eq('가로선은 멀리 있는 봉의 고점에', lev(160, 73), [3, '고점']); eq('안 보이는 봉에는 안 붙음', lev(160, 60, 5, 8), null); eq('높이가 멀면 안 붙음', lev(60, 40), null);
{ const h = Array.from({length: 60}, (_, i) => 10 + (i === 15 ? 20 : i === 40 ? 21 : 0) + (i % 2) * 0.1), T2 = {h, l: h.map(() => 1), o: h, c: h}, at2 = (px) => D.level(T2, 0, 59, (i) => i * 5, (v) => 100 - v, {x: px, y: 69.5}, 300).i; eq('높이가 비슷하면 가까운 쪽', [at2(60), at2(220)], [15, 40]); }
const path = Array.from({length: 61}, (_, i) => D.pull({x: 0, y: i / 2}, {x: 0, y: 0, d: i / 2}, 16).y), jump = Math.max(...path.slice(1).map((v, i) => v - path[i]));
eq('끌 때 뛰지 않고, 가까우면 붙고, 멀면 풀림', [jump < 1.7, path[10], path[60], path.every((v, i) => !i || v >= path[i - 1])], [true, 0, 30, true]);
const a = {x: 0, y: 0}, b = {x: 10, y: 10};
eq('추세선은 늦은 점에서 오른쪽 끝까지', [D.ray(a, b, 100), D.ray(b, a, 100)], [[a, {x: 100, y: 100}], [a, {x: 100, y: 100}]]);
eq('세로로 겹친 두 점', D.ray(a, {x: 0, y: 9}, 100), [a, {x: 0, y: 9}]);
eq('누른 곳까지', [D.away({x: 50, y: 53}, {k: 'h', a: {x: 0, y: 50}}, 100), Math.round(D.away({x: 50, y: 50}, {k: 't', a, b}, 100)), D.away({x: 50, y: 50}, {k: 'b', a, b: {x: 100, y: 100}}, 100), D.away({x: 50, y: 97}, {k: 'r', a, b: {x: 100, y: 100}}, 100), D.away({x: 50, y: 130}, {k: 'b', a, b: {x: 100, y: 100}}, 100)], [3, 0, 11, 3, 30]);
const s = D.store('k'), line = (p) => ({k: 'h', a: {t: 202612210000, r: 1440, p}, c: 0});
eq('망가진 저장은 버림', [s.of('A').length, s.of('B'), s.of('C')], [1, [], []]);
s.set('C', [line(1)]); s.set('C', [line(1), line(2)]); eq('저장', JSON.parse(mem.k).C.length, 2);
eq('되돌리기', [s.undo('C'), s.of('C').length, s.undo('C'), s.of('C').length, s.undo('C')], [true, 1, true, 0, false]);
s.set('C', [line(1)]); eq('다른 종목은 되돌리지 않음', [s.can('A'), s.undo('A'), s.of('A').length], [false, false, 1]);
s.set('A', []); eq('다 지우면 자리도 지움', Object.keys(JSON.parse(mem.k)), ['C']);
mem.full = 1; eq('저장이 막혀도 화면에는 남음', [s.set('C', [line(3)]), s.of('C')[0].a.p], [false, 3]);
console.log('실패', bad); process.exit(bad ? 1 : 0);
