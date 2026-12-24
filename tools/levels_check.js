/* 스크리너 레벨 가로선 검사. node tools/levels_check.js (규격: docs/specs/levels.md) */
const V = require('../docs/stock/levels.js'), EXPECT = require('./levels_expect.json');
let bad = 0;
const ok = (name, v) => { if (!v) bad++; console.log(v ? '통과' : '실패', name); };
const same = (name, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); ok(name, x === y); if (x !== y) console.log('   나온 값', x, '\n   기대한 값', y); };
const warns = []; console.warn = (...a) => warns.push(a.join(' '));

const L = (tf, kind, price, label, src) => ({tf, kind, price, label, ...(src ? {src} : {})});
const doc = (more = {}) => ({version: 1, date: '2026-12-23', generated_at: 'x', stocks: {'036710': {name: '심텍홀딩스', market: 'KOSDAQ', tier: '픽', rank: 1, setup: '눌림', setup_name: '10일선 눌림 (EP 후)', close: 7560, why: '10일선 눌림 (EP 후)', lines: [
  L('D', 'pivot', 7560, '피벗'), L('D', 'stop', 7134, '손절 -5.6%'), L('D', 'support', 7286, '지지1', 'volume'), L('D', 'resistance', 8220, '저항1', 'swing'), L('W', 'resistance', 8220, '주봉 저항1', 'both'), L('M', 'support', 6157, '월봉 지지2', 'both')]}}, ...more});

// 1. 파싱
{
  const p = V.parse(doc()), s = p.stocks['036710'];
  ok('종목 있음', p.date === '2026-12-23' && s.tier === '픽' && s.lines.length === 6 && s.lines[2].src === 'volume');
  ok('종목 없음', p.stocks['999999'] === undefined && p.stocks.constructor === undefined);
  const d = doc({extra: 1}); d.stocks['036710'].more = {a: 1};
  d.stocks['036710'].lines.push({...L('D', 'support', 7000, '지지2', 'swing'), color: 'x'}, L('Y', 'support', 1, 'x'), L('D', 'target', 1, 'x'), L('D', 'support', 'abc', 'x'), L('D', 'support', 0, 'x'), null);
  ok('모르는 키·모르는 선·잘못된 가격은 무시', V.parse(d).stocks['036710'].lines.length === 7);
  d.stocks.bad = null; d.stocks.bad2 = {tier: '픽'};
  ok('망가진 종목이 있어도 나머지는 읽음', V.parse(d).stocks['036710'].lines.length === 7 && V.parse(d).stocks.bad2.lines.length === 0);
  warns.length = 0; ok('version이 다르면 없음 + 콘솔 경고', V.parse(doc({version: 2})) === null && warns.length === 1);
  ok('형식 오류는 없음', [null, [], 'x', {version: 1}, {version: 1, stocks: 3}].every((x) => V.parse(x) === null));
}
// 2. 봉별 기본 선
{
  const on = (tf) => Object.entries(V.defaults(tf)).filter((x) => x[1]).map((x) => x[0]).join();
  same('봉별 기본 선', ['i5', 'i30', 'h1', 'h4', 'd', 'w', 'm'].map(on), ['P,H4,D', 'P,H4,D', 'P,H4,D', 'P,H4,D', 'P,D', 'P,W', 'P,M']);
  const all = V.parse(doc()).stocks['036710'].lines, four = [L('H4', 'support', 7400, '4H 지지1', 'swing')];
  const pick = (o) => V.pick([...all, ...four], o).map((x) => x.label);
  same('피벗·손절은 D와 따로', pick({P: 1}), ['피벗', '손절 -5.6%']);
  same('D만', pick({D: 1}), ['지지1', '저항1']);
  same('4H·M', pick({H4: 1, M: 1}), ['월봉 지지2', '4H 지지1']);
}
// 3. 색·모양
{
  const s = (tf, kind, src) => V.style({tf, kind, src});
  same('색', ['resistance', 'stop', 'pivot', 'support'].map((k) => s('D', k).color), ['#E24B4A', '#E24B4A', '#BA7517', '#1D9E75']);
  ok('4H는 다른 색', new Set(['support', 'resistance'].flatMap((k) => [s('H4', k).color, s('D', k).color])).size === 4 && ['W', 'M'].every((t) => s(t, 'support').color === '#1D9E75' && s(t, 'resistance').color === '#E24B4A'));
  ok('손절만 꽉 채운 라벨', s('D', 'stop').fill && !s('D', 'resistance').fill && !s('D', 'pivot').fill);
  const h = s('H4', 'support', 'swing'), d = s('D', 'support', 'swing'), w = s('W', 'support', 'swing'), m = s('M', 'support', 'swing');
  ok('D만 실선', d.dash.length === 0 && [h, w, m].every((x) => x.dash.length === 2));
  ok('4H는 가는 점선, W는 긴 파선, M은 굵은 파선', h.width < d.width && h.dash[0] <= 2 && w.dash[0] >= 8 && m.width > w.width && m.dash[0] > h.dash[0]);
  ok('both는 한 단계 굵게', ['H4', 'D', 'W', 'M'].every((t) => s(t, 'support', 'both').width > s(t, 'support', 'swing').width && s(t, 'support', 'volume').width === s(t, 'support', 'swing').width));
}
// 4. 4시간봉 계산
{
  same('1% 안이면 합치고 섞이면 both', V.merge([[110, 'swing'], [100.5, 'volume'], [100, 'swing']], 1), [[100.25, 'both'], [110, 'swing']]);
  same('묶음 첫 가격에서 잰다', V.merge([[100, 'swing'], [100.9, 'swing'], [101.5, 'swing']], 1), [[100.45, 'swing'], [101.5, 'swing']]);
  const px = [100, 99, 98, 90, 97, 98, 99, 110, 101, 100, 99], b = {h: px, l: px, c: px, o: px, v: px.map(() => 1)};
  same('스윙은 좌우 3봉이 다 있어야', V.swings(b, 3), [90, 110]);
  const r = V.h4(EXPECT[0].bars), c = EXPECT[0].bars.c.at(-1), of = (k) => r.filter((x) => x.kind === k), sup = of('support'), res = of('resistance');
  ok('지지·저항 최대 3개', sup.length > 0 && sup.length <= 3 && res.length > 0 && res.length <= 3);
  ok('현재가 아래는 지지, 위는 저항, 가까운 순', sup.every((x, i) => x.price < c && (!i || x.price < sup[i - 1].price)) && res.every((x, i) => x.price > c && (!i || x.price > res[i - 1].price)));
  ok('라벨과 tf', sup.every((x, i) => x.label === `4H 지지${i + 1}` && x.tf === 'H4') && res.every((x, i) => x.label === `4H 저항${i + 1}`));
  same('봉이 없으면 빈 목록', [V.h4(null), V.h4({t: [], o: [], h: [], l: [], c: [], v: []})], [[], []]);
}
// 5. 스크리너 계산과 같은지
for (const e of EXPECT) same(`스크리너와 같음: ${e.name} (선 ${e.lines.length}개)`, V.h4(e.bars).map(({kind, price, label, src}) => ({kind, price, label, src})), e.lines);
ok('기댓값에 swing·volume·both가 다 있음', ['swing', 'volume', 'both'].every((s) => EXPECT.some((e) => e.lines.some((l) => l.src === s))));
// 6. 같은 가격 묶기, 라벨 밀기
{
  const a = V.combine(V.parse(doc()).stocks['036710'].lines), r = a.filter((x) => x.price === 8220);
  ok('같은 가격은 하나로, 모양은 큰 봉', r.length === 1 && r[0].tf === 'W' && r[0].src === 'both' && r[0].label === '일·주 저항' && a.length === 5);
  same('순서가 달라도 작은 봉 이름부터', V.combine([L('M', 'support', 5, '월봉 지지1', 'swing'), L('H4', 'support', 5, '4H 지지1', 'both')]).map((x) => [x.tf, x.src, x.label]), [['M', 'both', '4H·월 지지']]);
  same('짧은 이름', V.combine([L('D', 'pivot', 9, '피벗'), L('D', 'stop', 8, '손절 -5.6%'), L('D', 'stop', 7, '손절 -14.6% · 손절폭 초과'), L('D', 'support', 6, '지지1', 'swing'), L('H4', 'support', 5, '4H 지지1', 'swing'), L('W', 'resistance', 10, '주봉 저항2', 'swing')]).map((x) => x.label).sort(), ['4H 지지', '손절 -14.6% 초과', '손절 -5.6%', '일 지지', '주 저항', '피벗'].sort());
  ok('kind가 다르면 따로', V.combine([L('D', 'pivot', 5, '피벗'), L('D', 'resistance', 5, '저항1', 'swing')]).length === 2);
  const gap = (ys) => ys.every((y, i) => !i || y - ys[i - 1] >= 16 - 1e-9);
  same('안 겹치면 그대로', V.spread([50, 100, 200], 16, 8, 400), [50, 100, 200]);
  same('겹치면 위아래로 똑같이', V.spread([100, 100], 16, 8, 400), [92, 108]);
  for (const [n, ys] of [['몰림', [100, 101, 102, 103, 150]], ['위 끝', [8, 9, 10]], ['아래 끝', [398, 399, 400]], ['연쇄', [100, 116, 117, 130]]]) { const o = V.spread(ys, 16, 8, 400); ok('라벨 밀기 ' + n, o.length === ys.length && gap(o) && o[0] >= 8 && o.at(-1) <= 400); }
  const f = V.spread(Array(10).fill(50), 16, 8, 100); ok('자리가 모자라면 고르게 좁힘', f.length === 10 && f[0] >= 8 && f[9] <= 100 && f.every((y, i) => !i || y > f[i - 1]));
}
// 머리 줄
{
  const p = V.parse(doc()), s = p.stocks['036710'], T = [20261221, 20261222, 20261223];
  same('이유가 셋업과 같으면 한 번만', V.title(p, '036710', T), {main: '픽 1위 · 10일선 눌림 (EP 후)', date: '레벨 12/23'});
  s.why = '손절폭 14.6%'; s.tier = '기준미달'; same('셋업과 이유', V.title(p, '036710', T).main, '기준미달 1위 · 10일선 눌림 (EP 후) · 손절폭 14.6%');
  s.why = '오늘 셋업 없음'; s.tier = '다음 순위'; s.setup_name = ''; same('셋업 이름이 없으면 이유만', V.title(p, '036710', T).main, '다음 순위 1위 · 오늘 셋업 없음');
  same('종목 없음·파일 없음', [V.title(p, '999999', T), V.title(null, '036710', T)], [{main: '', date: '스크리너 레벨 없음'}, {main: '', date: '스크리너 레벨 없음'}]);
  ok('3거래일까지는 그대로', !V.stale('2026-12-23', [...T, 20261224, 20261228, 20261229]));
  ok('3거래일을 넘으면 오래됨', V.stale('2026-12-23', [...T, 20261224, 20261228, 20261229, 20261230]) && V.title(p, '036710', [...T, 20261224, 20261228, 20261229, 20261230]).date === '레벨 12/23 · 레벨 기준일 오래됨');
}
// 종목 목록의 등급별 묶음
{
  const d = doc(), s = (tier, rank, setup) => ({tier, rank, setup, lines: []}); d.stocks = {'000003': s('다음 순위', 1, '셋업 없음'), '000002': s('픽', 2, '돌파'), '000001': s('픽', 1, '눌림'), '000004': s('새 등급', 1, '')};
  same('등급 순서, 등급 안에서는 순위 순', V.groups(V.parse(d)), [['픽', ['000001', '000002']], ['관심', []], ['기준미달', []], ['다음 순위', ['000003']]]);
  same('파일이 없으면 묶음도 없음', V.groups(null), []);
  const p = V.parse(d).stocks; same('목록 글자', ['000001', '000003', '000004'].map((c) => V.mark(p[c])), ['1위 · 눌림', '1위', '1위']);
}
// 밀어서 넘기는 순서
{
  const d = doc(), s = (tier, rank) => ({tier, rank, lines: []}); d.stocks = {b: s('기준미달', 1), n: s('다음 순위', 1), p2: s('픽', 2), p1: s('픽', 1), w: s('관심', 1)};
  const o = V.order(['f', 'p2'], V.parse(d), ['x', 'b', 'y']);
  same('목록 순서대로, 겹치면 앞의 것만', o, ['f', 'p2', 'p1', 'w', 'b', 'n', 'x', 'y']);
  same('레벨 파일이 없으면 즐겨찾기 다음 시가총액', V.order(['f'], null, ['x', 'f']), ['f', 'x']);
  same('아래·위', [V.step(o, 'p2', 1), V.step(o, 'p2', -1)], ['p1', 'f']);
  same('양 끝에서는 멈춤', [V.step(o, 'f', -1), V.step(o, 'y', 1)], [null, null]);
  same('이어 돌기(24시간 선물): 끝 다음은 처음, 처음 앞은 끝', [V.step(o, 'y', 1, true), V.step(o, 'f', -1, true), V.step(o, 'p2', 1, true), V.step(['f'], 'f', 1, true)], ['f', 'y', 'p1', null]);
  same('목록에 없는 종목에서는 첫 종목으로', [V.step(o, 'z', 1), V.step(o, 'z', -1), V.step([], 'z', 1)], ['f', 'f', null]);
}
// 7. 받기: 페이지당 한 번, 실패해도 던지지 않음
(async () => {
  const fresh = () => { delete require.cache[require.resolve('../docs/stock/levels.js')]; return require('../docs/stock/levels.js'); };
  const run = async (reply) => { const v = fresh(); let n = 0; global.fetch = async (u) => { n++; if (u !== 'https://screener-claude.pages.dev/levels/latest.json') throw Error('다른 주소 ' + u); return reply(); }; const r = await Promise.all([v.load(), v.load()]); r.push(await v.load()); return {n, r}; };
  const good = await run(() => new Response(JSON.stringify(doc())));
  ok('요청은 한 번, 다음부터 재사용', good.n === 1 && good.r.every((x) => x && x === good.r[0]));
  for (const [name, f] of [['404', () => new Response('<!doctype html>', {status: 404})], ['HTML이 200으로 옴', () => new Response('<!doctype html>')], ['네트워크 끊김', () => { throw TypeError('Failed to fetch'); }]]) { const x = await run(f); ok(`${name}: 없음으로 끝나고 다시 묻지 않음`, x.n === 1 && x.r.every((q) => q === null)); }
  console.log('실패', bad); process.exit(bad ? 1 : 0);
})();
