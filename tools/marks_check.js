/* SQZMOM, 고점·저점 이름, MACD 교차 계산 검사: node tools/marks_check.js. SQZMOM은 정의대로 따로 계산해 맞춰 본다 */
const C = require('../docs/stock/calc.js'); let bad = 0;
const eq = (n, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { bad++; console.log('실패', n, x, '≠', y); } else console.log('통과', n); };
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, c = [100], h = [101], l = [99];
for (let i = 1; i < 400; i++) { const w = 0.3 + 2 * Math.abs(Math.sin(i / 25)); c.push(c[i - 1] + (rnd() - 0.5) * w * 2); h.push(Math.max(c[i], c[i - 1]) + rnd() * w); l.push(Math.min(c[i], c[i - 1]) - rnd() * w); }
const N = 20, win = (a, k) => a.slice(k - N + 1, k + 1), av = (a) => a.reduce((x, y) => x + y, 0) / a.length, sd = (a) => { const m = av(a); return Math.sqrt(av(a.map((x) => (x - m) ** 2))); };
const s = C.squeeze(h, l, c); let on = 0, v = 0;
for (let i = 40; i < 400; i++) {
  const tr = win(c, i).map((_, k) => { const j = i - N + 1 + k; return Math.max(h[j] - l[j], Math.abs(h[j] - c[j - 1]), Math.abs(l[j] - c[j - 1])); }), m = av(win(c, i)), bb = 1.5 * sd(win(c, i)), kc = 1.5 * av(tr);
  if ((m - bb > m - kc && m + bb < m + kc) === s.on[i]) on++;
  const Y = win(c, i).map((x, k) => { const j = i - N + 1 + k; return x - ((Math.max(...win(h, j)) + Math.min(...win(l, j))) / 2 + av(win(c, j))) / 2; }), X = Y.map((_, k) => k), mx = av(X), my = av(Y);
  const b = X.reduce((t, x, k) => t + (x - mx) * (Y[k] - my), 0) / X.reduce((t, x) => t + (x - mx) ** 2, 0); if (Math.abs(my + b * (19 - mx) - s.v[i]) < 1e-9) v++;
}
eq('눌림 판정', on, 360); eq('막대 값', v, 360); eq('두 상태가 다 나옴', [s.on.includes(true), s.on.includes(false)], [true, true]);
eq('앞쪽은 빈칸', [s.on[19], s.on[20] !== null, s.v[37], s.v[38] !== null], [null, true, null, true]);
eq('지난 값은 안 바뀜', (() => { const a = C.squeeze(h.slice(0, 300), l.slice(0, 300), c.slice(0, 300)); return JSON.stringify(a.v) === JSON.stringify(s.v.slice(0, 300)) && JSON.stringify(a.run) === JSON.stringify(s.run.slice(0, 300)); })(), true);
eq('짧은 종목', C.squeeze([1, 2], [1, 2], [1, 2]).v, [null, null]);
const Z = [[10, 1], [5, 0], [12, 1], [6, 0], [11, 1], [4, 0], [11, 1]].map(([p, top], i) => ({i, p, top: !!top, ok: i < 6}));
eq('이름', C.swings(Z).map((q) => q.t), ['HH', 'HL', 'LH', 'LL', 'EQ']);
eq('교차', C.crosses({hist: [null, -1, 1, 2, 0, -1, 0, 1, null]}), [{i: 2, up: true}, {i: 5, up: false}, {i: 7, up: true}]);
console.log('실패', bad); process.exit(bad ? 1 : 0);
