/* 종목 차트의 장중 현재가 서버 (Cloudflare Workers에 그대로 붙여 넣는다).
   ?code=005930                           네이버 현재가를 짧게 줄여서
   ?codes=005930,000660                   여러 종목의 현재가와 등락률 (목록용, 100개까지)
   ?code=005930&min=now&from=20261215     네이버 5분봉 (최근 7거래일까지)
   ?code=005930&min=old&mk=KS             야후 5분봉 (최근 60거래일, 20분 늦음. 코스닥은 KQ)
   저장하는 것도, 비밀 키도 없다. */
const SITES = ['https://younggeun.github.io'];   // 이 페이지와
const TEST = /^https:\/\/[a-z0-9-]+-chart\.screener-83c803\.workers\.dev$/;   // 브랜치 테스트 주소에서만 부를 수 있다
const KEEP = 5000, PER_MIN = 60;                 // 같은 종목은 5초 동안 다시 묻지 않고, 네이버에는 분당 60번까지만
const seen = new Map();
let minute = 0, used = 0;

const num = (s) => Number(String(s ?? '').replace(/,/g, '')) || 0;
const shorten = (x) => ({
  code: x.itemCode,
  t: Number(String(x.localTradedAt || '').slice(0, 10).replace(/-/g, '')) || 0,
  at: String(x.localTradedAt || '').slice(11, 16),
  open: x.marketStatus === 'OPEN',
  o: num(x.openPrice), h: num(x.highPrice), l: num(x.lowPrice), c: num(x.closePrice), v: num(x.accumulatedTradingVolume),
});

export default {
  async fetch(req) {
    const from = req.headers.get('origin'), ok = !from || SITES.includes(from) || TEST.test(from);
    const reply = (status, body) => new Response(JSON.stringify(body), {status, headers: {
      'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'Origin',
      ...(from && ok ? {'access-control-allow-origin': from} : {}),
    }});
    if (!ok) return reply(403, {error: '허용하지 않은 사이트'});
    if (req.method !== 'GET') return reply(405, {error: 'GET만 됨'});
    const ask = new URL(req.url).searchParams, code = ask.get('code') || '', min = ask.get('min'), many = [...new Set((ask.get('codes') || '').split(',').filter(Boolean))];
    if (many.length ? many.length > 100 || many.some((c) => !/^[0-9A-Z]{6}$/.test(c)) : !/^[0-9A-Z]{6}$/.test(code)) return reply(400, {error: '주소 뒤에 ?code=005930 처럼 종목 코드를 붙여 주세요'});

    const now = Date.now(), old = seen.get(code);
    if (!min && old && now - old.when < KEEP) return reply(200, old.q);
    if (Math.floor(now / 60000) !== minute) { minute = Math.floor(now / 60000); used = 0; }
    if (++used > PER_MIN) return reply(429, {error: '잠시 뒤 다시'});
    if (many.length) {
      try {
        const r = await fetch(`https://polling.finance.naver.com/api/realtime/domestic/stock/${many.join(',')}`, {headers: {'user-agent': 'Mozilla/5.0'}, signal: AbortSignal.timeout(8000)});
        if (!r.ok) return reply(502, {error: '네이버 HTTP ' + r.status});
        return reply(200, ((await r.json()).datas || []).map((x) => { const {code, t, at, open, c} = shorten(x); return {code, t, at, open, c, r: num(x.fluctuationsRatio)}; }));
      } catch (e) {
        return reply(502, {error: '네이버에 연결하지 못함'});
      }
    }
    if (min) {   // 분봉은 받은 그대로 흘려보낸다
      const mk = ask.get('mk'), day = ask.get('from') || '';
      let url, keep;
      if (min === 'old' && (mk === 'KS' || mk === 'KQ')) { url = `https://query1.finance.yahoo.com/v8/finance/chart/${code}.${mk}?interval=5m&range=60d`; keep = 600; }
      else if (min === 'now' && /^20\d{6}$/.test(day)) { url = `https://api.stock.naver.com/chart/domestic/item/${code}/minute5?startDateTime=${day}0000&endDateTime=${new Date(now + 324e5).toISOString().slice(0, 10).replace(/-/g, '')}2359`; keep = 10; }
      else return reply(400, {error: '분봉 주소가 맞지 않음'});
      try {
        const r = await fetch(url, {headers: {'user-agent': 'Mozilla/5.0'}, signal: AbortSignal.timeout(12000), cf: {cacheEverything: true, cacheTtlByStatus: {'200-299': keep, '300-599': 0}}});
        if (!r.ok) return reply(502, {error: '분봉 HTTP ' + r.status});
        return new Response(r.body, {headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'Origin', ...(from ? {'access-control-allow-origin': from} : {})}});
      } catch (e) {
        return reply(502, {error: '분봉 서버에 연결하지 못함'});
      }
    }
    try {
      const r = await fetch(`https://polling.finance.naver.com/api/realtime/domestic/stock/${code}`, {headers: {'user-agent': 'Mozilla/5.0'}, signal: AbortSignal.timeout(8000)});
      if (!r.ok) return reply(502, {error: '네이버 HTTP ' + r.status});
      const x = ((await r.json()).datas || []).find((d) => d.itemCode === code);
      if (!x) return reply(404, {error: '없는 종목'});
      const q = shorten(x);
      if (seen.size > 200) seen.clear();
      seen.set(code, {when: now, q});
      return reply(200, q);
    } catch (e) {
      return reply(502, {error: '네이버에 연결하지 못함'});
    }
  },
};
