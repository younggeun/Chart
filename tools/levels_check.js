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
// 지난 픽 (tools/levels_sample.json: 12/23 실제 데이터. 대한항공의 hold는 만든 값이고 HMM의 trend는 뺐다. 화면에서는 쓰지 않는다)
{
  const raw = () => JSON.parse(JSON.stringify(require('./levels_sample.json'))), p = V.parse(raw()), s = p.stocks, LG = '064400', SU = '236200', BI = '126340', KA = '003490', HMM = '011200';
  same('hold를 읽음', s[LG].hold, {state: '유지', pick: '2026-12-16', date: '2026-12-17', days: 5, entry: 92300, stop: 88654, t2: 99592, ret: 5.74, r: 1.45});
  same('진입 대기에는 진입일·수익률·2R이 없음', s[KA].hold, {state: '진입 대기', pick: '2026-12-23', date: '', days: null, entry: 31406, stop: 29054, t2: null, ret: null, r: null});
  ok('hold가 없으면 null', s[HMM].hold === null);
  const odd = (h) => { const j = raw(); j.stocks[LG].hold = h; return V.parse(j).stocks[LG].hold; }, h0 = raw().stocks[LG].hold;
  ok('모르는 state·망가진 hold는 없는 것으로', [null, 3, 'x', [], {}, {...h0, state: '청산'}, {...h0, entry: 'x'}, {...h0, stop: 0}, {...h0, stop: null}, {...h0, pick_date: '어제'}, {...h0, pick_date: undefined}].every((h) => odd(h) === null));
  same('빠진 칸은 빼고 보여 줌', V.holdHead({...p, stocks: {[LG]: {hold: odd({...h0, ret: null, days: 'x', t2: null, entry_date: 5})}}}, LG), {sell: '', text: '지난 픽 · 12/16 픽 · 유지', date: ''});
  // 머리 줄
  same('머리 줄: 유지', V.holdHead(p, LG), {sell: '', text: '지난 픽 · 12/16 픽 · 5일째 · +5.7% (+1.4R) · 유지', date: '12/23 종가 기준'});
  same('머리 줄: 손실 중', V.holdHead(p, SU).text, '지난 픽 · 12/22 픽 · 1일째 · -1.2% (-0.2R) · 유지');
  same('머리 줄: 내일 매도는 맨 앞에 따로', V.holdHead(p, BI), {sell: '다음 거래일 시가 매도', text: '12/16 픽 · 5일째 · -6.2% (-0.5R)', date: '12/23 종가'});
  same('머리 줄: 진입 대기', V.holdHead(p, KA), {sell: '', text: '지난 픽 · 12/23 픽 · 진입 대기', date: ''});
  same('머리 줄: 없음', [V.holdHead(p, HMM), V.holdHead(p, '999999'), V.holdHead(null, LG)], [null, null, null]);
  ok('0에 가까운 손익은 부호 없이', V.holdHead({...p, stocks: {[LG]: {hold: odd({...h0, ret: -0.04, r: 0.01})}}}, LG).text.includes('0.0% (0.0R)') && !/[-+]0\.0/.test(V.holdHead({...p, stocks: {[LG]: {hold: odd({...h0, ret: -0.04, r: 0.01})}}}, LG).text));
  // 가로선
  const on = {hold: 1, r2: 0}, both = {hold: 1, r2: 1}, L3 = (c, o) => V.holdLines(s[c].hold, o).map((x) => [x.label, x.price]);
  same('진입가와 내 손절, 2R은 기본으로 없음', L3(LG, on), [['진입', 92300], ['내 손절', 88654]]);
  same('진입 대기는 진입 예정', L3(KA, both), [['진입 예정', 31406], ['내 손절', 29054]]);
  same('켜면 참고 2R', L3(LG, both), [['진입', 92300], ['내 손절', 88654], ['참고 2R', 99592]]);
  same('끄면 없음, hold가 없어도 없음', [L3(LG, {}), L3(HMM, both)], [[], []]);
  const [en, st, r2] = V.holdLines(s[LG].hold, both), red = V.style({tf: 'D', kind: 'stop'}), others = ['pivot', 'stop', 'support', 'resistance'].map((k) => V.style({tf: 'D', kind: k}).color);
  ok('진입은 회색 실선, 진입 예정은 파선', en.dash.length === 0 && !en.fill && !others.includes(en.color) && V.holdLines(s[KA].hold, on)[0].dash.length === 2);
  ok('내 손절은 손절과 같은 빨강 채움', st.color === red.color && st.fill === true && st.dash.length === 0);
  ok('참고 2R은 가장 옅고 가는 점선, 채우지 않음', r2.dim && !r2.fill && !others.includes(r2.color) && r2.color !== en.color && r2.width < en.width && r2.dash[0] <= 2);
  ok('2R을 넘었다는 말은 어디에도 없음', [LG, SU, BI, KA].every((c) => !/(^|[^.\d])2R|목표|익절/.test(JSON.stringify([V.holdHead(p, c), V.holdLines(s[c].hold, on), V.mark(s[c]), V.holdMark(s[c].hold)]))));
  // 오늘 셋업의 손절
  const kinds = (c, h) => V.today(s[c].lines, h && s[c].hold).filter((x) => x.kind === 'stop' || x.kind === 'pivot').map((x) => x.kind);
  same('내 손절이 보이면 오늘 손절은 숨기고 피벗은 남김', [kinds(SU, 1), kinds(KA, 1)], [['pivot'], ['pivot']]);
  same('지난 픽을 끄거나 hold가 없으면 그대로', [kinds(SU, 0), kinds(HMM, 1)], [['pivot', 'stop'], ['pivot', 'stop']]);
  ok('파일에서 읽은 선은 바뀌지 않음', s[SU].lines.some((x) => x.kind === 'stop'));
  // 진입한 날 봉
  const at = (t, tf, h = s[LG].hold) => V.entryAt(t, tf, h);
  same('일봉', at([20261216, 20261217, 20261218], 'd'), 1);
  same('주봉은 그 주 월요일 봉', [at([20261207, 20261214, 20261221], 'w'), at([20261130, 20261207], 'w'), at([20261221], 'w')], [1, -1, -1]);
  same('월봉', at([202611, 202612], 'm'), 1);
  same('분봉·시간봉은 그날 첫 봉', [at([2026121613, 2026121709, 2026121713], 'h4'), at([202612161500, 202612170900, 202612170930], 'i30')], [1, 1]);
  same('그날 봉이 없거나 아직 안 샀으면 없음', [at([20261218, 20261221], 'd'), at([], 'd'), at([20261223], 'd', s[KA].hold), at([20261217], 'd', null)], [-1, -1, -1, -1]);
  // 종목 목록
  const g = V.groups(p);
  same('픽 다음에 hold가 있는 종목을 모두, 매도할 것부터', [g.map((x) => x[0]), g[1][1]], [['픽', '지난 픽', '관심', '기준미달', '다음 순위'], [BI, LG, SU, KA]]);
  ok('원래 등급에도 그대로 남음', g[0][1].includes(SU) && g[4][1].includes(LG));
  same('hold가 하나도 없으면 묶음도 없음', V.groups(V.parse(doc())).map((x) => x[0]), ['픽', '관심', '기준미달', '다음 순위']);
  same('목록 글자', [BI, LG, SU, KA].map((c) => V.holdMark(s[c].hold)), ['5일째 · 시가 매도', '5일째 · +5.7%', '1일째 · -1.2%', '진입 대기']);
  same('등급 표시', [BI, LG, SU, HMM].map((c) => V.badge(s[c])), ['지난 픽', '지난 픽', '픽', '기준미달']);
  ok('넘기는 순서에서 한 번씩만', V.order([], p, []).filter((c) => c === SU).length === 1 && V.order([], p, []).indexOf(LG) < V.order([], p, []).indexOf(HMM));
  // 등급 이름이 이어지는 픽 → 지난 픽으로 바뀜. 어느 이름으로 와도 화면은 지난 픽
  const two = ['이어지는 픽', '지난 픽'].map((t) => { const j = raw(); for (const c in j.stocks) if (['이어지는 픽', '지난 픽'].includes(j.stocks[c].tier)) j.stocks[c].tier = t; return V.parse(j); });
  same('옛 이름과 새 이름이 똑같이 나옴', two[0], two[1]); ok('화면에는 지난 픽만', two.every((q) => V.title(q, BI, []).main.startsWith('지난 픽') && !JSON.stringify([q, V.groups(q)]).includes('이어지는 픽')));
  const lone = raw(); for (const c in lone.stocks) delete lone.stocks[c].hold; lone.stocks[BI].tier = '지난 픽'; same('hold가 없어도 등급이 지난 픽이면 묶음에', V.groups(V.parse(lone))[1], ['지난 픽', [BI]]);
  // hold가 붙기 전과 같은지
  const bare = raw(); for (const c in bare.stocks) delete bare.stocks[c].hold;
  same('hold가 없는 종목은 줄과 제목이 그대로', [V.title(p, HMM, []), V.today(s[HMM].lines, s[HMM].hold)], [V.title(V.parse(bare), HMM, []), V.parse(bare).stocks[HMM].lines]);
  const src = ['levels.js', 'stock.js', 'index.html'].map((f) => require('fs').readFileSync(__dirname + '/../docs/stock/' + f, 'utf8')).join('');
  ok('화면은 시험용 데이터를 쓰지 않음', !/levels.sample|flow.sample|raw\.githubusercontent/.test(src));
}
// 이어지는 추세. 사라는 신호가 아니고 기준 저점은 손절가가 아니다
{
  const raw = () => JSON.parse(JSON.stringify(require('./levels_sample.json'))), p = V.parse(raw()), s = p.stocks, HL = '204320', LG = '064400', AN = '053800', SI = '036710', BI = '126340', KA = '003490', SU = '236200', HMM = '011200';
  same('trend를 읽음', [s[HL].trend, s[SI].trend.vol], [{state: '진행', date: '2026-12-21', days: 2, setup: '플래그', pivot: 43050, gain: 5.9, base: 29750, vol: ''}, '마름']);
  ok('trend가 없으면 null, hold와 따로', s[HMM].trend === null && s[HL].hold === null && s[BI].hold && s[BI].trend);
  const t0 = raw().stocks[HL].trend, odd = (t) => { const j = raw(); j.stocks[HL].trend = t; return V.parse(j); }, head = (t) => V.trendHead(odd(t), HL);
  ok('모르는 state·망가진 trend는 없는 것으로', [null, 3, 'x', [], {}, {...t0, state: '끝'}, {...t0, date: '어제'}, {...t0, date: undefined}, {...t0, pivot: 0}, {...t0, pivot: 'x'}].every((t) => odd(t).stocks[HL].trend === null && head(t) === null));
  same('빠진 칸은 빼고 보여 줌', head({...t0, setup: 3, days: null, gain: 'x', base: null, vol: '모름'}), '이어지는 추세 · 12/21 시작 · 진행');
  same('기준 저점이 없으면 선도 없음', V.trendLines(odd({...t0, base: -1}).stocks[HL].trend, {trend: 1}).map((x) => x.label), ['추세 시작']);
  // 머리 줄
  same('머리 줄', [HL, SI, BI, AN, LG].map((c) => V.trendHead(p, c)), ['이어지는 추세 · 12/21 플래그 돌파 · 2일째 · +5.9% · 진행', '이어지는 추세 · 11/11 EP 당일 · 30일째 · +49.9% · 진행 · 거래량 마름', '이어지는 추세 · 9/16 EP 당일 · 66일째 · +34.9% · 쉬는 중', '이어지는 추세 · 9/22 2단계 돌파 · 62일째 · +404.3% · 진행', '이어지는 추세 · 12/3 55일 신고가 돌파 · 14일째 · +18.2% · 진행']);
  ok('거래량 다시 붙음, 돌파가 이미 있으면 한 번만', head({...t0, vol: '다시 붙음', setup: 'VCP 돌파'}) === '이어지는 추세 · 12/21 VCP 돌파 · 2일째 · +5.9% · 진행 · 거래량 다시 붙음');
  same('머리 줄 없음', [V.trendHead(p, HMM), V.trendHead(p, '999999'), V.trendHead(null, HL)], [null, null, null]);
  // 선
  const on = {hold: 1, r2: 0, trend: 1}, [st, ba] = V.trendLines(s[HL].trend, on);
  same('시작 가격과 기준 저점', [[st.label, st.price], [ba.label, ba.price]], [['추세 시작', 43050], ['추세 기준 저점', 29750]]);
  same('끄면 없음, trend가 없어도 없음', [V.trendLines(s[HL].trend, {hold: 1}), V.trendLines(null, on)], [[], []]);
  const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), gray = (c) => Math.max(...rgb(c)) - Math.min(...rgb(c));
  ok('시작은 가는 실선, 기준 저점은 회색 점선에 흐린 글자', st.dash.length === 0 && st.width <= 1 && ba.dash.length === 2 && ba.dim === true && gray(ba.color) < 20);
  ok('빨강·초록·주황을 쓰지 않고 채우지 않음', [st, ba].every((x) => !x.fill && gray(x.color) < 60 && rgb(x.color)[0] <= rgb(x.color)[2] + 20));
  const all = JSON.stringify(Object.keys(s).map((c) => [V.trendHead(p, c), V.trendLines(s[c].trend, on)]));
  ok('매수·손절·목표라는 말이 없음', !/매수|매도|손절|목표|진입|사기|2R/.test(all));
  ok('추세를 켜도 오늘 손절은 그대로', V.today(s[SI].lines, s[SI].hold).some((x) => x.kind === 'stop'));
  // 구간: at = 시작한 봉(없으면 -1), from = 바탕이 시작하는 봉
  const sp = (t, tf, q = s[HL].trend) => { const r = V.trendSpan(t, tf, q); return [r.from, r.at]; };
  same('일봉', sp([20261218, 20261221, 20261222], 'd'), [1, 1]);
  same('시작한 날이 받은 봉보다 앞이면 처음부터, 표시는 없음', [sp([20261222, 20261223], 'd'), sp([202612221000, 202612221030], 'i30')], [[0, -1], [0, -1]]);
  same('거래가 없던 날이면 다음 봉부터', sp([20261218, 20261222], 'd'), [1, -1]);
  same('분봉·시간봉', sp([2026121813, 2026122109, 2026122113], 'h4'), [1, 1]);
  same('주봉·월봉', [sp([20261214, 20261221], 'w'), sp([202611, 202612], 'm'), sp([20260914, 20260921, 20260928], 'w', s[AN].trend)], [[1, 1], [1, 1], [1, 1]]);
  same('차트가 시작한 날보다 옛것이거나 trend가 없으면 없음', [sp([20261217, 20261218], 'd'), sp([], 'd'), sp([20261221], 'd', null)], [[-1, -1], [-1, -1], [-1, -1]]);
  // 종목 목록
  const g = V.groups(p);
  ok('이어지는 추세 묶음은 없음', !g.some((x) => x[0] === '이어지는 추세') && !g.some((x) => x[1].includes(HL)));   // 흐름과 겹쳐서 뺐다
  same('등급 표시', V.badge(s[HL]), '이어지는 추세');
  const bare = raw(); for (const c in bare.stocks) { delete bare.stocks[c].hold; delete bare.stocks[c].trend; } delete bare.stocks[HL]; delete bare.stocks[BI];
  same('칸도 새 등급도 없으면 묶음은 예전 그대로', V.groups(V.parse(bare)).map((x) => x[0]), ['픽', '관심', '기준미달', '다음 순위']);
}
// 흐름: 돌파선과 지지. 사라는 신호가 아니다
{
  const raw = () => JSON.parse(JSON.stringify(require('./flow_sample.json'))), p = V.parse(raw()), s = p.stocks, SH = '437730', LG = '064400', AN = '053800', HL = '204320', HY = '352820', HMM = '011200';
  same('flow를 읽음', [s[SH].flow, s[LG].flow], [{state: '지지 중', top: 91500, fresh: true, sup: 76900, src: '이전 고점', year: null}, {state: '오늘 돌파', top: 103000, fresh: false, sup: null, src: '', year: null}]);
  ok('flow가 없으면 null', s[HMM].flow === null);
  const f0 = raw().stocks[SH].flow, odd = (f) => { const j = raw(); j.stocks[SH].flow = f; return V.parse(j); };
  ok('모르는 state·망가진 flow는 없는 것으로', [null, 3, 'x', [], {}, {...f0, state: '끝'}, {...f0, state: undefined}, {...f0, top: 0}, {...f0, top: 'x'}].every((f) => { const d = odd(f); return d.stocks[SH].flow === null && V.flowHead(d, SH) === null && V.groups(d).flatMap((g) => g[0] === '흐름' ? g[1] : []).indexOf(SH) < 0; }));
  same('sup만 망가지면 지지 없는 것으로', V.flowHead(odd({...f0, sup: 'x', new: 'y'}), SH), '흐름 · 지지 중 · 가까운 지지 없음');
  // 머리 줄
  same('머리 줄', [SH, LG, AN, HL, HY].map((c) => V.flowHead(p, c)), ['흐름 · 지지 중 · 새로', '흐름 · 오늘 돌파', '흐름 · 지지 중 · 가까운 지지 없음', '흐름 · 뚫었다 밀림 · 새로', '흐름 · 지지 중']);
  same('머리 줄 없음', [V.flowHead(p, HMM), V.flowHead(p, '999999'), V.flowHead(null, SH)], [null, null, null]);
  same('등급이 흐름이면 레벨 줄에는 날짜만', V.title(p, HY, []), {main: '', date: '레벨 12/24'});
  // 선
  const on = {flow: 1}, names = (c, now) => V.flowLines(s[c].flow, on, now).map((x) => [x.label, x.price, x.tail]);
  same('돌파선과 지지', names(SH, 78200), [['돌파선', 91500, ' +17.0%'], ['지지', 76900, ' · 이전 고점']]);
  same('남은 거리는 지금 가격으로', [names(SH, 91500)[0][2], names(SH, 92000)[0][2]], [' 0.0%', ' -0.5%']);
  same('오늘 돌파면 뚫은 가격이 지지', names(LG, 104700), [['지지', 103000, '']]);
  same('지지가 없으면 돌파선만, 근거가 없으면 가격만', [names(AN, 358000).length, V.flowLines({...s[SH].flow, src: ''}, on, 78200)[1].tail], [1, '']);
  same('끄거나 flow가 없으면 없음', [V.flowLines(s[SH].flow, {}, 1), V.flowLines(null, on, 1)], [[], []]);
  const [top, sup] = V.flowLines(s[SH].flow, on, 78200), [brk] = V.flowLines(s[LG].flow, on, 1);
  ok('돌파선은 점선, 지지는 굵은 실선과 위아래 1.5% 띠, 돌파한 날은 지지 색', top.dash.length === 2 && !top.band && sup.band === 0.015 && sup.width === top.width && !sup.dash.length && brk.color === sup.color && brk.dash.length === 2);
  // 기존 선: 지지·저항만 흐리게, 1% 안이면 이름표 숨김
  const dim = V.behind([L('D', 'resistance', 91500, 'a'), L('D', 'support', 76131, 'b'), L('D', 'support', 76000, 'c'), L('D', 'pivot', 91500, 'd'), L('D', 'stop', 76900, 'e'), {label: '진입', price: 76900}], [top, sup]);
  same('기존 지지·저항만 흐리게', dim.map((x) => [!!x.faint, !!x.bare]), [[true, true], [true, true], [true, false], [false, false], [false, false], [false, false]]);
  const keep = s[HMM].lines; ok('흐름 선이 없으면 그대로', V.behind(keep, []) === keep);
  // 종목 목록
  const g = V.groups(p);
  same('관심 다음에 흐름, 돌파한 것부터', [g.map((x) => x[0]), g[2][1][0], g[2][1][4], g[2][1].length], [['픽', '관심', '흐름', '기준미달', '다음 순위'], LG, HL, 5]);
  const j = raw(); j.stocks[AN].flow.state = '뚫기 직전'; same('뚫기 직전은 두 번째', V.groups(V.parse(j))[2][1][1], AN);
  same('목록 글자', [LG, SH].map((c) => V.flowMark(s[c].flow)), ['', '새로']);   // 상태는 묶음 제목에 있다
  const k = raw(); k.stocks[HY].flow = {state: '새 상태', top: 1}; ok('등급만 흐름이고 flow를 못 읽어도 목록 끝에 남음', V.groups(V.parse(k))[2][1][4] === HY);
  ok('넘기는 순서에서 한 번씩만', new Set(V.order([], p, [])).size === 6 && V.order([], p, []).length === 6 && V.order([], p, [])[0] === LG);
  const bare = raw(); for (const c in bare.stocks) delete bare.stocks[c].flow; delete bare.stocks[HY];
  same('flow가 없으면 묶음은 예전 그대로', V.groups(V.parse(bare)).map((x) => x[0]), ['픽', '관심', '기준미달', '다음 순위']);
  same('flow 없는 종목은 줄과 제목이 그대로', [V.title(p, HMM, []), s[HMM].lines], [V.title(V.parse(bare), HMM, []), V.parse(bare).stocks[HMM].lines]);
  ok('매수·손절·목표라는 말이 없음', !/매수|매도|손절|목표|진입|유망/.test(JSON.stringify(Object.keys(s).map((c) => [V.flowHead(p, c), V.flowLines(s[c].flow, on, 1), s[c].flow && V.flowMark(s[c].flow)]))));
}
// 1년 최고가와 강한 종목. 목표가가 아니라 위에 남은 벽이다
{
  const raw = () => JSON.parse(JSON.stringify(require('./flow_sample_2.json'))), p = V.parse(raw()), s = p.stocks, DS = '129920', RF = '218410', GG = '340450', MI = '059090', SFA = '036540', HFR = '230240', on = {flow: 1};
  same('year를 읽음', [DS, RF, GG, MI, SFA, HFR].map((c) => s[c].flow.year), [15350, 126900, null, 29250, null, 39700]);
  const odd = (y) => { const j = raw(); j.stocks[DS].flow.year = y; return V.parse(j).stocks[DS].flow; };
  same('망가졌거나 돌파선보다 높지 않은 year는 없는 것으로', [0, 'x', null, -1, 14000, 13000].map((y) => [odd(y).year, odd(y).top]), Array(6).fill([null, 14000]));
  same('머리 줄', [DS, RF, GG, MI, SFA].map((c) => V.flowHead(p, c)), ['흐름 · 지지 중', '흐름 · 오늘 돌파', '흐름 · 지지 중 · 새로 · 가까운 지지 없음', '강한 종목', '강한 종목']);
  const names = (c, now) => V.flowLines(s[c].flow, on, now).map((x) => [x.label, x.price, x.tail]);
  same('돌파선·지지 뒤에 1년 최고가', names(DS, 12300), [['돌파선', 14000, ' +13.8%'], ['지지', 12140, ' · 이전 고점'], ['1년 최고가', 15350, ' +24.8%']]);
  same('오늘 돌파해도 위에 남음', names(RF, 89900), [['지지', 86600, ''], ['1년 최고가', 126900, ' +41.2%']]);
  same('강한 종목도 선은 같음', [names(MI, 22850).map((x) => x[0]), names(SFA, 9400).map((x) => x[0])], [['돌파선', '지지', '1년 최고가'], ['돌파선', '지지']]);
  const fl = V.flowLines(s[DS].flow, on, 12300), [top, , year] = fl;
  ok('돌파선보다 옅은 점선', year.year && year.width < top.width && year.dash.length === 2 && !year.fill && year.color !== top.color && !top.year);
  const dim = V.behind([L('D', 'resistance', 15350, 'a'), L('D', 'resistance', 15197, 'b'), L('D', 'resistance', 15190, 'c'), L('D', 'support', 15350, 'd'), L('D', 'resistance', 14100, 'e')], fl);
  same('1% 안에 겹치는 저항만 이름표를 숨김', dim.map((x) => x.bare), [true, true, false, false, true]);
  // 목록
  const g = V.groups(p), f = g.find((x) => x[0] === '흐름')[1];
  same('강한 종목은 맨 뒤, 상태별로 나눔', V.flowParts(p, f), [['오늘 돌파', [RF]], ['지지 중', [DS, GG]], ['뚫었다 밀림', [HFR]], ['강한 종목', [SFA, MI]]]);
  const j = raw(); j.stocks[RF].flow = {state: '새 상태', top: 1}; j.stocks[GG].tier = '새 등급'; const q = V.parse(j), h = V.groups(q).find((x) => x[0] === '흐름')[1];
  same('모르는 state는 그 밖으로, 모르는 tier여도 흐름에는 남음', V.flowParts(q, h), [['지지 중', [DS, GG]], ['뚫었다 밀림', [HFR]], ['강한 종목', [SFA, MI]], ['그 밖', [RF]]]);
  ok('매수·손절·목표라는 말이 없음', !/매수|매도|손절|목표|진입|유망/.test(JSON.stringify(Object.keys(s).map((c) => [V.flowHead(p, c), V.flowLines(s[c].flow, on, 1)]))));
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
