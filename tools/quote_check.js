// 장중 현재가 점검: node tools/quote_check.js  (REAL=1이면 네이버에 실제로 물어본다)
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
global.window = {}; global.document = {addEventListener() {}};
for (const f of ['quote', 'minute']) eval(fs.readFileSync(path.join(root, `docs/stock/${f}.js`), 'utf8'));
const Q = window.Quote; let bad = 0;
const is = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) bad++; console.log(ok ? '통과' : '틀림', n, ok ? '' : JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); };
const col = (r) => Object.fromEntries(['t', 'o', 'h', 'l', 'c', 'v'].map((k, i) => [k, r.map((x) => x[i])])), row = (b, i = b.t.length - 1) => ['t', 'o', 'h', 'l', 'c', 'v'].map((k) => b[k][i]);
const data = () => ({d: col([[20261130, 90, 95, 85, 92, 5], [20261221, 100, 110, 95, 105, 10], [20261222, 105, 108, 90, 100, 20]]), w: col([[20261130, 90, 95, 85, 92, 5], [20261221, 100, 110, 90, 100, 30]]), m: col([[202611, 90, 95, 85, 92, 5], [202612, 100, 110, 90, 100, 30]])});
const q = (x) => ({code: '000000', t: 20261223, open: true, o: 101, h: 115, l: 99, c: 112, v: 7, ...x});
(async () => {
  let d = data();
  is('새 날', Q.merge(d, q()), true); is('일', row(d.d), [20261223, 101, 115, 99, 112, 7]); is('주', row(d.w), [20261221, 100, 115, 90, 112, 37]); is('월', row(d.m), [202612, 100, 115, 90, 112, 37]); is('봉 수', [d.d.t.length, d.w.t.length, d.m.t.length], [4, 2, 2]);
  is('같은 값', Q.merge(d, q()), false); is('두 번째', Q.merge(d, q({c: 98, l: 97, v: 9})), true); is('거래량이 겹치지 않음', row(d.w), [20261221, 100, 115, 90, 98, 39]); is('일봉 안 늘어남', d.d.t.length, 4);
  is('새 주·새 달', Q.merge(d, q({t: 20270104, o: 98, h: 99, l: 95, c: 96, v: 3})), true); is('주', row(d.w), [20270104, 98, 99, 95, 96, 3]); is('월', row(d.m), [202701, 98, 99, 95, 96, 3]);
  d = data(); is('시작 전(0)', Q.merge(d, q({o: 0, h: 0, l: 0, v: 0})), false); is('지난 날', Q.merge(d, q({t: 20261221})), false); is('휴장일 되풀이', Q.merge(d, q({open: false, o: 105, h: 108, l: 90, c: 100, v: 20})), false); is('액면분할', Q.merge(d, q({o: 20, h: 21, l: 19, c: 20})), false); is('그대로', d, data());
  d = data(); Q.merge(d, q({c: 120})); is('고가보다 높은 현재가', row(d.d), [20261223, 101, 120, 99, 120, 7]);
  const file = (updated) => ({...data(), updated}), eve = q({t: 20261222, open: false, at: '20:00', o: 105, h: 120, l: 88, c: 119, v: 25});
  is('마감 뒤 받은 파일은 그대로', [Q.merge(file('2026-12-22 16:20'), eve), Q.merge(file('2026-12-23 07:30'), eve), Q.merge(file('2026-12-22 11:24'), eve)], [false, false, true]);
  is('다음 날은 붙임', Q.merge(file('2026-12-22 16:20'), q({at: '09:01'})), true); is('장 시작 전 어제 값', Q.merge(file('2026-12-22 16:20'), q({open: false, at: '08:10'})), false);
  is('저녁인지', [['15:30', false], ['15:31', false], ['20:00', false], ['16:20', true], ['18:00', true], ['14:00', true]].map(([at, open]) => Q.evening({at, open})), [false, true, true, false, true, false]);
  const mb = (t, h, l, c) => ({localDateTime: t + '00', openPrice: c, highPrice: h, lowPrice: l, currentPrice: c, accumulatedTradingVolume: 1});
  is('정규장 값', Q.regular(eve, [mb('202612211530', 999, 1, 50), mb('202612220855', 130, 80, 90), mb('202612220900', 108, 95, 101), mb('202612221515', 104, 90, 99), mb('202612221530', 100, 100, 100), mb('202612221800', 120, 88, 119)]), {...eve, at: '15:30', h: 108, l: 90, c: 100});
  is('정규장 거래 없음', Q.merge(file('2026-12-22 11:24'), Q.regular(eve, [mb('202612221800', 120, 88, 119)])), false);
  is('월요일', [20261223, 20261227, 20270101].map(Q.monday), [20261221, 20261221, 20261228]);
  is('시간', ['2026-12-23T08:54+09:00', '2026-12-23T08:55+09:00', '2026-12-23T15:46+09:00', '2026-12-26T10:00+09:00'].map((t) => Q.hours(Date.parse(t))), [false, true, false, false]);
  const M = window.Minute, bar = (t, c, v = 1) => ({localDateTime: t + '00', openPrice: c, highPrice: c + 1, lowPrice: c - 1, currentPrice: c, accumulatedTradingVolume: v});
  const sec = (s) => Date.parse(s + '+09:00') / 1000, yh = (rows) => ({chart: {result: [{timestamp: rows.map((r) => sec(r[0])), indicators: {quote: [{open: rows.map((r) => r[1]), high: rows.map((r) => r[2]), low: rows.map((r) => r[3]), close: rows.map((r) => r[4]), volume: rows.map((r) => r[5])}]}}]}});
  is('네이버: 시간외 버림', M.naver([bar('202612220855', 5), bar('202612220900', 5), bar('202612221530', 6), bar('202612221540', 7)]).map((r) => r[0]), [202612220900, 202612221530]);
  const yr = M.yahoo(yh([['2020-12-22T09:00', 52, 53, 51, 52, 4], ['2020-12-22T14:55', 52, 53, 50, 51, 5], ['2020-12-22T14:56', 1, 1, 1, 1, 1], ['2020-12-22T14:50', null, null, null, null, null]]), {t: [20201222], o: [104], h: [110], l: [100], c: [103], v: [20]});
  is('야후: 분할 맞춤과 15시 봉', yr, [[202012220900, 104, 106, 102, 104, 4], [202012221455, 104, 106, 100, 102, 5], [202012221500, 102, 110, 102, 103, 11]]);
  is('30분 묶기', M.group([[202612221455, 1, 2, 1, 2, 1], [202612221500, 2, 3, 2, 3, 1], [202612221515, 3, 4, 3, 4, 1], [202612221530, 5, 5, 5, 5, 9]], M.half), [[202612221430, 1, 2, 1, 2, 1], [202612221500, 2, 5, 2, 5, 11]]);
  const h4 = col([[2026122109, 1, 1, 1, 1, 1], [2026122113, 2, 2, 2, 2, 2], [2026122209, 3, 3, 3, 3, 3], [2026122213, 4, 4, 4, 4, 4]]);
  is('파일에 없는 첫 날', [M.since({h4, updated: '2026-12-22 16:20'}), M.since({h4, updated: '2026-12-22 11:24'})], [20261223, 20261222]);
  const f = {h4, updated: '2026-12-22 11:24', nv: [[202612220900, 5, 6, 4, 5, 1], [202612221255, 5, 9, 5, 8, 1], [202612221300, 8, 8, 7, 7, 1], [202612230900, 7, 7, 7, 7, 2]]}; M.build(f); M.build(f);
  is('4시간봉에 이어 붙임', [f.h4.t, f.h4.h, f.h4.v], [[2026122109, 2026122113, 2026122209, 2026122213, 2026122309], [1, 2, 9, 8, 7], [1, 2, 2, 1, 2]]);
  const tq = {t: 20261223, open: true, at: '09:03', c: 9}; M.tick(f, tq); is('마지막 봉 움직임', f.nv.at(-1), [202612230900, 7, 9, 7, 9, 2]); M.tick(f, {...tq, at: '09:06', c: 8}); is('새 봉', f.nv.at(-1), [202612230905, 8, 8, 8, 8, 0]); is('동시호가', M.tick(f, {...tq, at: '15:25', c: 3}), false);
  const w = (await import('data:text/javascript;base64,' + fs.readFileSync(path.join(root, 'worker/quote.js')).toString('base64'))).default, site = 'https://younggeun.github.io';
  const call = async (u, origin, method = 'GET') => { const r = await w.fetch(new Request('https://x.dev/' + u, {method, headers: origin ? {origin} : {}})); return {s: r.status, a: r.headers.get('access-control-allow-origin'), j: await r.json()}; };
  if (process.env.REAL) {
    for (const c of ['000660', '005930', '069500', '0193T0', '999999']) { const r = await call('?code=' + c, site); console.log(c, r.s, JSON.stringify(r.j)); if (c !== '999999' && !(r.j.c > 0 && r.j.t > 20261222)) bad++; }
  } else {
    let hit = 0; global.fetch = async () => { hit++; return new Response(JSON.stringify({datas: [{itemCode: '005930', closePrice: '185,400', openPrice: '180,600', highPrice: '185,700', lowPrice: '179,900', accumulatedTradingVolume: '3,710,683', localTradedAt: '2026-12-23T09:30:35.8+09:00', marketStatus: 'OPEN'}]})); };
    let r = await call('?code=005930', site); is('서버', [r.s, r.a, r.j], [200, site, {code: '005930', t: 20261223, at: '09:30', open: true, o: 180600, h: 185700, l: 179900, c: 185400, v: 3710683}]);
    await call('?code=005930', site); is('5초 안에는 한 번만', hit, 1);
    is('다른 사이트', (await call('?code=005930', 'https://a.com')).s, 403); is('이상한 코드', (await call('?code=../a')).s, 400); is('POST', (await call('?code=005930', site, 'POST')).s, 405);
    is('여러 종목', (await call('?codes=005930,005930,000660', site)).j, [{code: '005930', t: 20261223, at: '09:30', open: true, c: 185400, r: 0}]);
    is('테스트 주소', [(await call('?code=005930', 'https://some-branch-chart.screener-83c803.workers.dev')).s, (await call('?code=005930', 'https://x-chart.other.workers.dev')).s, (await call('?code=005930', 'https://a.com/-chart.screener-83c803.workers.dev')).s], [200, 403, 403]);
    is('여러 종목의 이상한 코드', [(await call('?codes=005930,../a', site)).s, (await call('?codes=' + Array.from({length: 101}, (_, i) => 100000 + i), site)).s], [400, 400]);
    const L = (x) => ({code: 'A', t: 20261223, at: '10:00', open: true, c: 10, r: 1, ...x}), seen = [L(), L({t: 20261222}), L({c: 0}), L({open: false, at: '15:30'}), L({open: false, at: '16:10'}), L({open: false, at: '08:20'}), L({r: null})];
    is('목록에 쓸 값만', Q.listed(seen, Date.parse('2026-12-23T10:00+09:00')).map((q) => seen.indexOf(q)), [0, 3]);
    for (let i = 0; i < 70; i++) r = await call('?code=' + String(100000 + i), site); is('분당 한도', [r.s, hit <= 60], [429, true]);
    const real = Date.now; Date.now = () => real() + 61000; is('분봉 주소', [(await call('?code=005930&min=old&mk=XX', site)).s, (await call('?code=005930&min=now&from=1', site)).s], [400, 400]);
    global.fetch = async () => { throw new Error('x'); };
  }
  console.log('실패', bad); process.exit(bad ? 1 : 0);
})();
