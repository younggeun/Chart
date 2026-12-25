/* 화면 검사: 진짜 브라우저로 페이지를 열어 눌러 본다. node tools/screen_check.js [이름 일부]
   playwright가 필요하다 (npm i --no-save playwright). 이미 깔린 크롬을 쓰려면 CHROME=chrome.
   시세는 모두 지어낸 것이고 바깥으로는 아무 요청도 나가지 않는다. 그래서 받아 둔 종목 데이터가 없어도 돈다. */
const {chromium, devices} = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const DOCS = path.join(__dirname, '../docs'), FLOW = fs.readFileSync(path.join(__dirname, 'flow_sample.json'), 'utf8'), only = process.argv[2] || '';
const {defaultBrowserType, ...PHONE} = devices['iPhone 13'], SMALL = {...PHONE, viewport: {width: 320, height: 568}}, PC = {viewport: {width: 1280, height: 800}, colorScheme: 'dark'};

// ---------- 지어낸 국내 시세 ----------
const FLOW2 = fs.readFileSync(path.join(__dirname, 'flow_sample_2.json'), 'utf8');   // 1년 최고가와 강한 종목
const LAST = 20261224, STOCKS = {...JSON.parse(FLOW).stocks, ...JSON.parse(FLOW2).stocks}, BOOST = {'064400': 1.2};   // 마지막 날 거래량이 평소의 몇 배인지
const days = (n) => { const out = [], d = new Date(Date.UTC(2026, 11, 24)); while (out.length < n) { if (d.getUTCDay() % 6) out.unshift(+d.toISOString().slice(0, 10).replace(/-/g, '')); d.setUTCDate(d.getUTCDate() - 1); } return out; };
const bars = (t, close, boost = 1, top = 0) => {
  const n = t.length, f = (i) => Math.round(close * (0.55 + 0.45 * i / (n - 1) + 0.06 * Math.sin((n - 1 - i) / 9)));
  const b = {t, o: [], h: [], l: [], c: [], v: []};
  t.forEach((_, i) => { const o = f(Math.max(0, i - 1)), c = f(i); b.o.push(o); b.c.push(c); b.h.push(Math.round(Math.max(o, c) * 1.01)); b.l.push(Math.round(Math.min(o, c) * 0.99)); b.v.push(i === n - 1 ? 1e6 * boost : i === n - 25 ? 5e6 : 1e6); });
  if (top) b.h[n - 12] = top;   // 돌파선이 화면 안에 들어오게
  return b;
};
const stock = (code) => {
  const s = STOCKS[code], t = days(300), week = (d) => { const x = new Date(Date.UTC(d / 1e4 | 0, (d / 100 | 0) % 100 - 1, d % 100)); x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7); return +x.toISOString().slice(0, 10).replace(/-/g, ''); };
  return {code, name: s.name, market: '코스피', type: 'stock', updated: '2026-12-24 21:00', d: bars(t, s.close, BOOST[code], (s.flow || {}).top), w: bars([...new Set(t.map(week))], s.close), m: bars([...new Set(t.map((x) => x / 100 | 0))], s.close), h4: bars(t.flatMap((x) => [x * 100 + 9, x * 100 + 13]), s.close)};
};
const h1 = (code) => bars(days(60).flatMap((x) => [9, 10, 11, 12, 13, 14, 15].map((h) => x * 100 + h)), STOCKS[code].close);
const LIST = {updated: '2026-12-24 21:00', scope: '', items: Object.entries(STOCKS).map(([c, s]) => [c, s.name, s.market, 0])};
const TYPE = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json'};
const lost = new Set();   // 받기에 실패하게 할 종목
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]), m = p.match(/^\/stock\/data\/(.+?)(\.h1)?\.json(\.gz)?$/);
  if (m && lost.has(m[1])) { r.writeHead(500); return r.end(); }
  if (m) { const j = m[1] === 'list' ? LIST : STOCKS[m[1]] ? (m[2] ? h1(m[1]) : stock(m[1])) : null; r.writeHead(j ? 200 : 404); return r.end(j ? JSON.stringify(j) : ''); }
  const f = path.join(DOCS, p.endsWith('/') ? p + 'index.html' : p);
  if (!f.startsWith(DOCS) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, {'content-type': TYPE[path.extname(f)] || 'application/octet-stream'}); r.end(fs.readFileSync(f));
});

// ---------- 지어낸 선물 시세 ----------
const MIN = 6e4, STEP = {'1m': MIN, '5m': 5 * MIN, '30m': 30 * MIN, '1h': 60 * MIN, '4h': 240 * MIN, '1d': 1440 * MIN}, PRICE = {'xyz:XYZ100': 27000, 'xyz:NVDA': 136, BTC: 98000}, price = (c) => PRICE[c] || 100;
const candles = (coin, iv, from, end) => { const st = STEP[iv], o = []; for (let t = Math.max(Math.ceil(from / st), Math.floor(end / st) - 600) * st; t <= end; t += st) { const f = (x) => price(coin) * (1 + 0.08 * Math.sin(x / 60)), p = f(t / st - 1), q = f(t / st); o.push({t, o: '' + p, h: '' + Math.max(p, q) * 1.004, l: '' + Math.min(p, q) * 0.996, c: '' + q, v: '10000', i: iv}); } return o; };

let bad = 0, browser, base;
const run = async (name, dev, page, act, set = {}) => {
  if (!name.includes(only)) return;
  const fails = [], ctx = await browser.newContext(dev), p = await ctx.newPage(), st = {level: FLOW, quote: null, down: false, ...set}, cors = {'access-control-allow-origin': '*'};
  p.setDefaultTimeout(8000); p.on('pageerror', (e) => fails.push('오류 ' + e.message));
  await p.route((u) => u.origin !== base, async (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.endsWith('/levels/latest.json')) return st.level === null ? r.abort() : r.fulfill({headers: cors, body: st.level});
    if (u.hostname.startsWith('quote.') && u.searchParams.get('code') && !u.searchParams.get('tf') && (st.quote || (st.quotes || {})[u.searchParams.get('code')])) return r.fulfill({headers: cors, json: {code: u.searchParams.get('code'), ...(st.quote || st.quotes[u.searchParams.get('code')])}});
    if (u.hostname.startsWith('quote.') && u.searchParams.get('min') === 'now' && st.minutes) return r.fulfill({headers: cors, json: st.minutes});
    if (u.hostname === 'api.hyperliquid.xyz' && !st.down) {
      const q = JSON.parse(r.request().postData());
      if (q.type === 'candleSnapshot') return r.fulfill({headers: cors, json: candles(q.req.coin, q.req.interval, q.req.startTime, Date.now())});
      const list = q.dex ? ['xyz:XYZ100', 'xyz:NVDA'] : ['BTC'];
      return r.fulfill({headers: cors, json: [{universe: list.map((n) => ({name: n}))}, list.map((c) => ({midPx: '' + price(c), markPx: '' + price(c), prevDayPx: '' + price(c), dayNtlVlm: '1'}))]});
    }
    return r.abort();
  });
  await p.routeWebSocket(/^wss:/, () => {});
  await p.addInitScript(() => {   // 캔버스에 쓴 글자를 모아 둔다. 바탕을 새로 칠할 때마다 비워서 마지막 화면만 남긴다(옆 종목 미리보기도 같은 캔버스에 잠깐 그려진다)
    const P = CanvasRenderingContext2D.prototype, f = P.fillText, c = P.fillRect; window.__t = [];
    P.fillRect = function (x, y, w, h) { if (this.canvas.id === 'cv' && !x && !y && w >= this.canvas.clientWidth && h >= this.canvas.clientHeight) window.__t = []; return c.call(this, x, y, w, h); };
    P.fillText = function (t, ...a) { if (this.canvas.id === 'cv') { window.__t.push(String(t)); if (window.__t.length > 3000) window.__t.splice(0, 1500); } return f.call(this, t, ...a); };
  });
  const o = {
    p, st, ok: (n, v, x = '') => { if (!v) fails.push(n + (x === '' ? '' : ` (${typeof x === 'string' ? x : JSON.stringify(x)})`)); },
    text: (id) => p.evaluate((i) => { const e = document.getElementById(i); return !e || e.hidden ? null : e.innerText.replace(/\s+/g, ' ').trim(); }, id),
    drawn: async (f) => { await p.evaluate(() => { window.__t = []; }); await f(); await p.waitForTimeout(350); return p.evaluate(() => window.__t); },
    until: (f, a) => p.waitForFunction(f, a).then(() => true, () => false),
    tf: (k) => p.click(`[data-tf=${k}]`),
    sheet: async (...sel) => { await p.click('#ind'); for (const s of sel) { if (!await p.locator(s).isVisible()) await p.click('#unfold'); await p.click(s); } await p.click('#done'); await p.waitForTimeout(250); },
    pixels: () => p.evaluate(() => document.getElementById('cv').toDataURL()),
    touch: async (pts) => { const c = await ctx.newCDPSession(p), T = (type, a) => c.send('Input.dispatchTouchEvent', {type, touchPoints: a}); await T('touchStart', [pts[0]]); for (const q of pts.slice(1)) { await T('touchMove', [q]); await p.waitForTimeout(16); } await T('touchEnd', []); await p.waitForTimeout(700); },
  };
  o.slide = (x0, x1, y) => o.touch(Array.from({length: 9}, (_, i) => ({x: x0 + (x1 - x0) * i / 8, y})));
  o.pan = async () => { const b = await p.locator('#cv').boundingBox(); await o.slide(b.x + 100, b.x + 300, b.y + b.height * 0.4); };   // 지난 봉 쪽으로 민다. 피보나치 손잡이를 잡지 않게 지표를 끄고 쓴다
  try { await p.goto(base + page); o.ok('열림', await o.until(() => /\d/.test(document.getElementById('last').textContent) && !document.getElementById('msg').textContent)); await p.waitForTimeout(400); await act(o); } catch (e) { fails.push('멈춤 ' + e.message.split('\n')[0]); }
  if (fails.length && process.env.SHOT) await p.screenshot({path: path.join(process.env.SHOT, name.replace(/\W+/g, (s) => (/[가-힣]/.test(s) ? s.replace(/\s/g, '_') : '_')) + '.png')}).catch(() => {});
  await ctx.close(); if (fails.length) bad++;
  console.log(fails.length ? '실패' : '통과', name, fails.join(' / '));
};

const HOME = '/stock/#', FUT = '/stock/futures.html#';
// 네이버 5분봉 모양
const MINUTES = days(6).flatMap((d) => Array.from({length: 77}, (_, i) => { const m = 540 + i * 5, c = 320000 + 2000 * Math.round(3 * Math.sin(i / 9)); return {localDateTime: `${d}${String(m / 60 | 0).padStart(2, '0')}${String(m % 60).padStart(2, '0')}00`, openPrice: c, highPrice: c + 500, lowPrice: c - 500, currentPrice: c, accumulatedTradingVolume: 1000}; }));
const TESTS = [
  ['국내 봉 바꾸기', PHONE, HOME + '437730', async ({ok, text, tf, drawn}) => {
    ok('이름과 가격', await text('nm') === '삼현' && await text('last') === '78,200', await text('last'));
    for (const k of ['d', 'w', 'm', 'h4', 'h1']) { const t = await drawn(() => tf(k)); ok(k + ' 그림', t.length > 10 && t.some((v) => v.startsWith('거래량 ')), t.slice(0, 5)); }
  }],
  ['국내 밀기와 처음으로', PHONE, HOME + '437730', async ({p, ok, tf, sheet, pan}) => {
    await tf('d'); await sheet('#none'); await pan(); ok('지난 봉', await p.locator('#home').isVisible()); await p.click('#home'); await p.waitForTimeout(200); ok('처음으로', await p.locator('#home').isHidden());
  }],
  ['국내 지표 모두', PHONE, HOME + '437730', async ({p, ok, tf, sheet, drawn}) => {
    await tf('d'); for (const s of ['base', 'lv', 'fib', 'ict']) await sheet(`[data-set=${s}]`);
    const n = await p.evaluate(() => { document.querySelector('#none').click(); const b = [...document.querySelectorAll('[data-ma],[data-on],[data-sub],[data-lv]')]; b.forEach((e) => { if (e.getAttribute('aria-pressed') !== 'true') e.click(); }); return b.length; });
    ok('단추', n > 15, n); ok('다 켜도 그려짐', (await drawn(() => tf('w'))).length > 10);
  }],
  ['국내 찾기', PHONE, HOME + '437730', async ({p, ok, text, until}) => {
    await p.click('#name'); const list = await text('list'); ok('흐름 묶음', /흐름 5 오늘 돌파 1 LG씨엔에스 지지 중 3 뚫었다 밀림 1 (?!HL)/.test(list), list);
    for (const [q, name] of [['하이', '하이브'], ['ㅎㅇㅂ', '하이브'], ['0112', 'HMM']]) { await p.fill('#q', q); ok(q, (await text('list')).startsWith(name), await text('list')); }
    await p.fill('#q', '하이'); await p.click('.it'); ok('고르면 바뀜', await until(() => document.getElementById('nm').textContent === '하이브'));
  }],
  ['국내 넘기기', PHONE, HOME + '064400', async ({p, ok, text, tf, slide, until}) => {
    await tf('d'); await p.waitForTimeout(1200); await slide(320, 60, 180); ok('다음 종목', await until(() => document.getElementById('nm').textContent === '안랩'), await text('nm'));
    await p.waitForTimeout(800); await slide(60, 320, 180); ok('앞 종목', await until(() => document.getElementById('nm').textContent === 'LG씨엔에스'), await text('nm'));
  }],
  ['흐름 머리 줄과 선', PHONE, HOME + '437730', async ({p, ok, text, tf, drawn, sheet}) => {
    await sheet('[data-set=lv]'); let t = await drawn(() => tf('d'));
    ok('돌파선', t.includes('돌파선 91,500 +17.0%'), t.filter((v) => /돌파|지지/.test(v))); ok('지지', t.includes('지지 76,900 · 이전 고점')); ok('머리 줄', await text('flow') === '흐름 · 지지 중 · 새로 · 거래량 1.0배', await text('flow'));
    await sheet('[data-hold=flow]'); t = await drawn(() => tf('d')); ok('끄면 없음', !t.some((v) => v.startsWith('돌파선')));
    await p.reload(); await p.waitForTimeout(1000); t = await drawn(() => tf('d')); ok('꺼진 채로 남음', t.length > 0 && !t.some((v) => v.startsWith('돌파선')));
  }],
  ['흐름 오늘 돌파', PHONE, HOME + '064400', async ({ok, text, tf, drawn, sheet}) => {
    await sheet('[data-set=lv]'); const t = await drawn(() => tf('d')); ok('뚫은 가격이 지지', t.includes('지지 103,000') && !t.some((v) => v.startsWith('돌파선')), t.filter((v) => /돌파|지지/.test(v)));
    ok('머리 줄', await text('flow') === '흐름 · 오늘 돌파 · 거래량 1.2배', await text('flow'));
  }],
  ['흐름 없는 종목', PHONE, HOME + '011200', async ({p, ok, text}) => { ok('줄 없음', await text('flow') === null); await p.click('#ind'); ok('단추 없음', await p.locator('#flowrow').isHidden()); }],
  ['거래량 배수', PHONE, HOME + '064400', async ({ok, tf, drawn, sheet}) => {
    let t = await drawn(() => tf('d')); ok('마지막 봉', t.includes('거래량 120만 · 평소의 1.2배'), t.filter((v) => v.includes('배'))); ok('3배 넘은 봉에 숫자', t.includes('5.0배'), t.filter((v) => v.endsWith('배')));
    t = await drawn(() => tf('w')); ok('주봉은 지금까지', t.some((v) => /거래량 .*지금까지 평소의/.test(v)));
    await sheet('[data-on=vol]'); t = await drawn(() => tf('d')); ok('거래량을 끄면 없음', !t.some((v) => v.startsWith('거래량')));
  }],
  ['장중 현재가', PHONE, HOME + '064400', async ({ok, text, tf, drawn, until}) => {
    ok('값 바뀜', await until(() => document.getElementById('last').textContent === '106,000'), await text('last')); ok('장중', /장중 10:30/.test(await text('now')), await text('now'));
    const t = await drawn(() => tf('d')); ok('지금까지', t.includes('거래량 40만 · 지금까지 평소의 0.4배'), t.filter((v) => v.startsWith('거래량')));
  }, {quote: {t: 20261228, at: '10:30', open: true, o: 105000, h: 107000, l: 104000, c: 106000, v: 400000}}],
  ['고점·저점 이름과 MACD 교차, SQZMOM', PHONE, HOME + '437730', async ({p, ok, tf, drawn, sheet, pixels}) => {
    await tf('d'); await sheet('#none'); const a = await pixels(); await sheet('[data-on=mx]'); ok('교차 세모', a !== await pixels());
    await sheet('[data-on=sw]'); let t = await drawn(() => tf('d')); ok('이름', t.some((v) => /^(HH|HL|LH|LL)\??$/.test(v)), t.slice(-20));
    await sheet('[data-sub=sq]'); t = await drawn(() => tf('d')); ok('SQZMOM', t.some((v) => /^SQZMOM 20·1\.5 .*(눌림|풀림) \d+봉째$/.test(v)), t.slice(-20));
    await p.reload(); await p.waitForTimeout(900); t = await drawn(() => tf('d')); ok('새로 열어도 남음', t.some((v) => v.startsWith('SQZMOM')) && t.some((v) => /^(HH|HL|LH|LL)\??$/.test(v)));
    for (const k of ['w', 'm', 'h4', 'h1']) ok(k, (await drawn(() => tf(k))).some((v) => v.startsWith('SQZMOM')));
  }],
  ['1년 최고가', PHONE, HOME + '129920', async ({p, st, ok, text, tf, drawn, sheet}) => {
    await sheet('[data-set=lv]'); let t = await drawn(() => tf('w')); ok('화면 안이면 이름표', t.includes('1년 최고가 14,200 +15.4%') && !t.some((v) => v.startsWith('↑')), t.filter((v) => /1년|돌파/.test(v))); ok('돌파선도 그대로', t.includes('돌파선 14,000 +13.8%'));
    const far = async () => { await p.goto('about:blank'); await p.goto(base + HOME + '230240'); await p.waitForTimeout(900); return drawn(() => tf('d')); }, axis = (a) => a.filter((v) => /^[\d,]+$/.test(v)).join();
    t = await far(); ok('멀면 위쪽 글자만', t.includes('↑ 1년 최고가 39,700 +155.3%') && !t.includes('1년 최고가 39,700 +155.3%'), t.filter((v) => /1년/.test(v)));
    await sheet('[data-hold=flow]'); const u = await drawn(() => tf('d')); ok('끄면 없음', !u.some((v) => v.includes('1년 최고가'))); await sheet('[data-hold=flow]');
    const j = JSON.parse(FLOW2); delete j.stocks['230240'].flow.year; st.level = JSON.stringify(j); const w = await far(); ok('세로 범위가 그대로', axis(w).length > 5 && axis(w) === axis(t), [axis(t), axis(w)]); ok('year가 없으면 없음', !w.some((v) => v.includes('1년')));
  }, {level: FLOW2.replace('"year": 15350', '"year": 14200')}],   // 지어낸 봉에서 화면 안에 들어오는 값
  ['강한 종목과 흐름 목록', PHONE, HOME + '036540', async ({p, ok, text}) => {
    ok('머리 줄', /^강한 종목/.test(await text('flow')), await text('flow')); await p.click('#name');
    let l = await text('list'); ok('접힘', /흐름 6 오늘 돌파 1 RFHIC 지지 중 2 뚫었다 밀림 1 강한 종목 2 (?!SFA)/.test(l) && !l.includes('이어지는 추세'), l.slice(0, 200));
    await p.click('.fold:has-text("강한 종목")'); l = await text('list'); ok('펼침', /강한 종목 2 SFA반도체 미코/.test(l), l.slice(0, 200)); await p.click('.fold:has-text("흐름 6")'); l = await text('list'); ok('통째로 접힘', !l.includes('강한 종목'), l.slice(0, 200));
  }, {level: FLOW2}],
  ['지난 픽', PHONE, HOME + '036540', async ({p, ok, text, tf, drawn, sheet}) => {   // 이름표만. 옛 파일에 남은 hold는 무시한다
    ok('머리 줄', /^지난 픽 ·/.test(await text('lv')), await text('lv')); await sheet('[data-set=lv]'); const t = await drawn(() => tf('d')), w = /진입|내 손절|2R|시가 매도|내일 매도|이어지는 픽/; ok('선도 이름표도 없음', t.length > 10 && !t.some((v) => w.test(v)), t.filter((v) => w.test(v)));
    await p.click('#name'); const l = await text('list'); ok('목록', /지난 픽 1 SFA반도체/.test(l) && !/일째/.test(l), l.slice(0, 120)); ok('글자가 하나도 없음', !w.test(await p.evaluate(() => document.body.textContent)));
  }, {level: (() => { const j = JSON.parse(FLOW2); Object.assign(j.stocks['036540'], {tier: '이어지는 픽', hold: {state: '내일 매도', pick_date: '2026-12-16', entry_date: '2026-12-17', days: 6, entry: 9350, stop: 8806, t2: 10438, ret: 0.5, r: 0.1}}); return JSON.stringify(j); })()}],
  ['손절과 피벗 골라 그리기', PHONE, HOME + '036540', async ({p, st, ok, text, tf, drawn, sheet}) => {
    await sheet('[data-set=lv]'); const see = async (tier, flow, past) => {
      const j = JSON.parse(FLOW2), s = j.stocks['036540']; s.tier = tier; if (!flow) delete s.flow; if (past) s.past = {pick_date: '2026-12-16'}; s.lines.push({tf: 'D', kind: 'pivot', price: 9500, label: '피벗'}, {tf: 'D', kind: 'stop', price: 9200, label: '손절 -12.8% · 손절폭 초과'});
      st.level = JSON.stringify(j); await p.goto('about:blank'); await p.goto(base + HOME + '036540'); await p.waitForTimeout(700); const t = await drawn(() => tf('d')); return ['피벗', '손절'].filter((w) => t.some((v) => v.startsWith(w))).join();
    };
    for (const [tier, flow, want] of [['픽', 1, '피벗,손절'], ['기준미달', 1, ''], ['기준미달', 0, '피벗']]) { const got = await see(tier, flow); ok(`${tier} flow ${flow}`, got === want, got); }
    await see('기준미달', 1, 1); await p.click('#name'); const l = await text('list'); ok('past면 지난 픽에도', /지난 픽 1 SFA반도체 관심/.test(l), l.slice(0, 100));
  }, {level: FLOW2}],
  ['모르는 상태와 등급', PHONE, HOME + '036540', async ({ok, text, tf, drawn}) => { ok('차트는 그려짐', (await drawn(() => tf('d'))).length > 10); ok('흐름 줄 없음', await text('flow') === null); }, {level: FLOW2.replace(/"강한 종목"/g, '"새 상태"').replace(/"다음 순위"/g, '"새 등급"')}],
  ['비교 고르기', PHONE, HOME + '437730', async ({p, ok, text, tf, drawn, sheet, until}) => {
    await tf('d'); await p.click('#ind'); await p.click('#cmps button:has-text("비교 추가")');
    ok('보는 종목은 못 고름', await p.locator('.it:has-text("삼현")').first().isDisabled());
    await p.fill('#q', 'ㅎㅇㅂ'); await p.click('.it'); ok('하나 고름', /1\/3/.test(await text('pickbar')), await text('pickbar')); await p.click('#pick-x');
    let t = await drawn(() => tf('d')); ok('하나만도 그려짐', t.includes('이 종목') && t.includes('하이브') && t.some((v) => v.endsWith('종가 = 0%')) && t.filter((v) => /^[+-][\d.]+%$/.test(v)).length >= 2, t.slice(-12));
    await p.click('#ind'); await p.click('#cmps button:has-text("추가")'); for (const q of ['안랩', 'LG씨', '만도']) { await p.fill('#q', q); await p.click('.it'); } ok('셋까지', /3개까지/.test(await text('pickbar')), await text('pickbar')); await p.click('#pick-x');
    await p.reload(); await until(() => /\d/.test(document.getElementById('last').textContent)); await p.waitForTimeout(500); t = await drawn(() => tf('w')); ok('새로 열어도 남음', ['하이브', '안랩', 'LG씨엔에스'].every((n) => t.includes(n)), t.slice(-12));
    await p.evaluate(() => { location.hash = '352820'; }); await p.reload(); await p.waitForTimeout(900); t = await drawn(() => tf('d')); ok('보는 종목과 같으면 한 번만', !t.includes('하이브') && t.includes('안랩'), t.slice(-12));
    await p.click('#ind'); await p.click('[aria-label="안랩 비교에서 빼기"]'); await p.click('#cmps button:has-text("보기")'); await p.click('#done'); t = await drawn(() => tf('d')); ok('끄면 없음', !t.includes('이 종목'));
    await p.click('#ind'); await p.click('#cmps button:has-text("보기")'); await p.click('#done'); t = await drawn(() => tf('d')); ok('다시 켜면 나옴, 뺀 것은 없음', t.includes('LG씨엔에스') && !t.includes('안랩'), t.slice(-12));
    await tf('i5'); await p.waitForTimeout(500); t = await drawn(() => tf('i5')); ok('5분봉에서는 없음', t.length > 10 && await p.locator('[data-tf=i5]').getAttribute('aria-pressed') === 'true' && !t.includes('이 종목')); await p.click('#ind'); ok('안내', /안 보여요/.test(await text('cmps')), await text('cmps'));
  }, {minutes: MINUTES}],
  ['비교 받기 실패', PHONE, HOME + '437730', async ({p, ok, tf, drawn}) => {
    await p.evaluate(() => localStorage.setItem('stock.cmp', '{"on":1,"codes":["204320",null,null]}')); lost.add('204320'); await p.reload(); await p.waitForTimeout(900);
    ok('못 받음', (await drawn(() => tf('d'))).includes('못 받음')); lost.delete('204320'); await p.click('#ind'); await p.click('[aria-label="HL만도 다시 받기"]'); await p.waitForTimeout(400); await p.click('#done'); const t = await drawn(() => tf('d')); ok('다시 받으면 나옴', t.includes('HL만도') && !t.includes('못 받음'), t.slice(-12));
  }],
  ['비교 장중', PHONE, HOME + '064400', async ({p, ok, tf, drawn}) => {
    await p.evaluate(() => localStorage.setItem('stock.cmp', '{"on":1,"codes":["053800","352820",null]}')); await p.reload(); await p.waitForTimeout(1200);
    const t = await drawn(() => tf('d')); ok('못 받은 쪽만 날짜 표시', t.filter((v) => v.trim() === '12/24까지').length === 1, t.slice(-14));
  }, {quotes: {'064400': {t: 20261228, at: '10:30', open: true, o: 105000, h: 107000, l: 104000, c: 106000, v: 400000}, '053800': {t: 20261228, at: '10:30', open: true, o: 358000, h: 372000, l: 357000, c: 370000, v: 90000}}}],
  ['레벨 파일 없음', PHONE, HOME + '437730', async ({ok, text, tf, drawn}) => { ok('차트는 그려짐', (await drawn(() => tf('d'))).length > 10); ok('알림 줄', /스크리너 레벨 없음/.test(await text('lv')), await text('lv')); }, {level: null}],
  ['레벨 파일 망가짐', PHONE, HOME + '437730', async ({ok, tf, drawn}) => ok('차트는 그려짐', (await drawn(() => tf('d'))).length > 10), {level: '<html>'}],
  ['국내 좁은 폰', SMALL, HOME + '053800', async ({p, ok, tf}) => { await p.evaluate(() => localStorage.setItem('stock.cmp', '{"on":1,"codes":["064400","204320","437730"]}')); await p.reload(); await p.waitForTimeout(800); await tf('d'); ok('옆으로 안 넘침', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); }],
  ['국내 PC', PC, HOME + '437730', async ({p, ok, tf, drawn}) => { ok('그림', (await drawn(() => tf('d'))).length > 10); const r = await p.locator('#cv').boundingBox(), t = await drawn(() => p.mouse.move(r.x + 300, r.y + 200)); ok('짚은 봉의 거래량', t.some((v) => v.startsWith('거래량 '))); await p.click('#zin'); await p.click('#zout'); await p.click('#all'); }],
  // 종목을 바꿔도 앞 종목의 가격축이 남지 않아야 한다 (엔비디아가 나스닥 가격축으로 나온 적이 있다)
  ['선물 종목 바꾸면 가격축', PHONE, FUT + 'XYZ100', async ({p, ok, text, drawn, until, sheet, pan}) => {
    await p.click('[data-tf=h4]'); await sheet('#none'); await pan(); ok('밀림', await p.locator('#home').isVisible());
    await p.click('#name'); await p.click('.it:has-text("엔비디아")'); ok('바뀜', await until(() => /엔비디아/.test(document.getElementById('nm').textContent)), await text('nm')); await p.waitForTimeout(600);
    const t = await drawn(() => p.click('[data-tf=d]')), v = t.filter((x) => /^[\d,]+\.\d+$/.test(x)).map((x) => +x.replace(/,/g, '')); ok('100달러대 눈금만', v.length > 2 && v.every((x) => x > 40 && x < 400), v);
  }],
  ['선물 봉과 거래량', PC, FUT + 'BTC', async ({ok, tf, drawn, p}) => { for (const k of await p.$$eval('[data-tf]', (a) => a.map((e) => e.dataset.tf))) { await tf(k); await p.waitForTimeout(400); const t = await drawn(() => tf(k === 'h4' ? 'd' : 'h4')); ok(k, t.some((v) => /거래량 .*지금까지/.test(v)), t.slice(-4)); } }],
];
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch(process.env.CHROME ? {channel: process.env.CHROME} : {});
  const left = [...TESTS]; await Promise.all(Array.from({length: 4}, async () => { while (left.length) await run(...left.shift()); }));   // 네 개씩 동시에
  await browser.close(); server.close(); console.log('실패', bad); process.exit(bad ? 1 : 0);
})();
