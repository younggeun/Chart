/* 24시간 선물의 봉 묶기와 시세 받기 검사. node tools/futures_check.js (--live를 붙이면 모든 종목을 실제로 받아 본다) */
const H = require('../docs/stock/hl.js');
let bad = 0;
const ok = (name, v) => { if (!v) bad++; console.log(v ? '통과' : '실패', name); };
const day = (s) => Date.parse(s + 'T00:00:00Z'), iso = (t) => new Date(t).toISOString().slice(0, 10);
const b = (s, o, h, l, c, v) => ({timestamp: day(s), open: o, high: h, low: l, close: c, volume: v});
const D = [b('2026-11-29', 10, 12, 9, 11, 1), b('2026-11-30', 11, 15, 10, 14, 2), b('2026-12-01', 14, 16, 8, 9, 3), b('2026-12-06', 9, 10, 7, 8, 4), b('2026-12-07', 8, 9, 6, 7, 5)];
const w = H.group(D, H.KEY.w), m = H.group(D, H.KEY.m);
ok('주봉은 월요일부터', w.map((x) => iso(x.timestamp)).join() === '2026-11-23,2026-11-30,2026-12-07');
ok('주봉 값', JSON.stringify(w[1]) === JSON.stringify(b('2026-11-30', 11, 16, 7, 8, 9)));
ok('월봉', m.map((x) => iso(x.timestamp)).join() === '2026-11-01,2026-12-01' && m[1].open === 14 && m[1].close === 7 && m[1].volume === 12);
ok('묶어도 원래 봉은 그대로', D[1].high === 15 && D.length === 5);
ok('마지막 묶음만 다시', JSON.stringify(H.tail(D, H.KEY.w)) === JSON.stringify(w[2]) && JSON.stringify(H.tail(D, H.KEY.m)) === JSON.stringify(m[1]));
const a = D.slice();
ok('같은 봉은 덮기', H.put(a, b('2026-12-07', 8, 9, 5, 5, 6)) && a.length === 5 && a[4].close === 5);
ok('새 봉은 붙이기', H.put(a, b('2026-12-08', 5, 6, 5, 6, 1)) && a.length === 6);
ok('늦게 온 직전 봉은 고치기', H.put(a, b('2026-12-07', 8, 9, 4, 4, 7)) === 'late' && a.length === 6 && a[4].close === 4 && a[5].close === 6);
ok('지난 봉은 버리기', !H.put(a, D[0]) && a.length === 6);
ok('종목 이름이 겹치지 않음', new Set(H.SYMS.map((s) => s.id)).size === H.SYMS.length);
(async () => {
  if (process.argv.includes('--live')) {
    const q = await H.quotes();
    const one = async (s) => {
      const k = await H.candles(s.coin, '5m'), x = q.get(s.coin), last = k[k.length - 1].close;
      const good = k.every((v, i) => v.high >= Math.max(v.open, v.close) && v.low <= Math.min(v.open, v.close) && (!i || v.timestamp > k[i - 1].timestamp));
      ok(`${s.name} 5분봉 ${k.length}개, ${last}, 호가 중간 ${x && x.mid}`, k.length > 1000 && good && x && Math.abs(last / x.mid - 1) < 0.02);
    };
    for (let i = 0; i < H.SYMS.length; i += 5) await Promise.all(H.SYMS.slice(i, i + 5).map((s) => one(s).catch((e) => ok(s.name + ' ' + e.message, false))));
  }
  console.log('실패', bad); process.exit(bad ? 1 : 0);
})();
