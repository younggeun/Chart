/* 24시간 선물: 종목 목록과 하이퍼리퀴드 공개 API(키 없음)에서 봉 받기. 화면과 떨어져 있어 node에서도 시험할 수 있다. */
(function (root) {
  const API = 'https://api.hyperliquid.xyz/info', WS = 'wss://api.hyperliquid.xyz/ws';
  // id(주소 뒤 #), 하이퍼리퀴드 이름, 화면 이름, 소수 자리, 묶음
  const SYMS = [
    ['BTC', 'BTC', '비트코인', 0, '코인'], ['ETH', 'ETH', '이더리움', 1, '코인'],
    ['SMSN', 'xyz:SMSN', '삼성전자', 2, '국내'], ['SKHX', 'xyz:SKHX', 'SK하이닉스', 2, '국내'], ['HYUNDAI', 'xyz:HYUNDAI', '현대차', 2, '국내'], ['KR200', 'xyz:KR200', '코스피200', 2, '국내'],
    ['XYZ100', 'xyz:XYZ100', '나스닥100', 0, '지수'], ['SP500', 'xyz:SP500', 'S&P500', 1, '지수'],
    ['NVDA', 'xyz:NVDA', '엔비디아', 2, '해외 주식'], ['TSLA', 'xyz:TSLA', '테슬라', 2, '해외 주식'], ['AAPL', 'xyz:AAPL', '애플', 2, '해외 주식'],
    ['GOLD', 'xyz:GOLD', '금', 1, '원자재'], ['SILVER', 'xyz:SILVER', '은', 3, '원자재'], ['CL', 'xyz:CL', '원유(WTI)', 2, '원자재'],
  ].map(([id, coin, name, dec, part]) => ({id, coin, name, dec, part, long: part === '코인'}));   // long: 과거가 길어 주봉·월봉도 볼 만하다
  // 주봉은 하이퍼리퀴드가 목요일부터 세므로, 주·월은 일봉을 받아 직접 묶는다
  const TFS = {
    m1: {iv: '1m', step: 6e4, period: {type: 'minute', span: 1}}, m5: {iv: '5m', step: 3e5, period: {type: 'minute', span: 5}},
    m30: {iv: '30m', step: 18e5, period: {type: 'minute', span: 30}}, h1: {iv: '1h', step: 36e5, period: {type: 'hour', span: 1}},
    h4: {iv: '4h', step: 144e5, period: {type: 'hour', span: 4}}, d: {iv: '1d', step: 864e5, period: {type: 'day', span: 1}},
    w: {iv: '1d', step: 864e5, long: true, period: {type: 'week', span: 1}}, m: {iv: '1d', step: 864e5, long: true, period: {type: 'month', span: 1}},
  };
  const monday = (t) => { const d = Math.floor(t / 864e5); return (d - (d + 3) % 7) * 864e5; };   // 1970-01-01은 목요일
  const first = (t) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); };
  const KEY = {w: monday, m: first};

  const bar = (k) => ({timestamp: k.t, open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v});
  const group = (bars, key) => {
    const out = [];
    for (const b of bars) {
      const t = key(b.timestamp), g = out[out.length - 1];
      if (g && g.timestamp === t) { g.high = Math.max(g.high, b.high); g.low = Math.min(g.low, b.low); g.close = b.close; g.volume += b.volume; } else out.push({...b, timestamp: t});
    }
    return out;
  };
  // 시간순 배열에 새 봉을 덮거나 붙인다. 직전 봉의 마지막 체결은 새 봉보다 늦게 오기도 한다 → 고치고 'late'. 더 지난 봉이면 false
  const put = (bars, b) => {
    const e = bars.length - 1, last = e < 0 ? -1 : bars[e].timestamp;
    if (b.timestamp < last) { if (e < 1 || bars[e - 1].timestamp !== b.timestamp) return false; bars[e - 1] = b; return 'late'; }
    bars[b.timestamp === last ? e : e + 1] = b;
    return true;
  };
  // 마지막 봉이 속한 주·달만 다시 묶는다
  const tail = (bars, key) => {
    const k = key(bars[bars.length - 1].timestamp); let s = bars.length - 1;
    while (s > 0 && key(bars[s - 1].timestamp) === k) s--;
    return group(bars.slice(s), key)[0];
  };
  const ask = async (body, again = 2) => {
    const r = await fetch(API, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body), signal: AbortSignal.timeout(15000)});
    if (r.status === 429 && again) { await new Promise((ok) => setTimeout(ok, 3000)); return ask(body, again - 1); }   // 1분 한도에 걸리면 잠깐 쉬었다 다시
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  };
  // 한 번에 최근 5,000개까지 온다. 많이 받을수록 1분 한도를 빨리 쓴다
  const candles = async (coin, iv, from = 0) => {
    const j = await ask({type: 'candleSnapshot', req: {coin, interval: iv, startTime: from, endTime: Date.now()}});
    return j.map(bar).filter((b) => b.open > 0 && b.high > 0 && b.low > 0 && b.close > 0);
  };
  // 모든 종목의 지금 값: Map(coin → {mid, prev, vol})
  const ctx = (c) => ({mid: +(c.midPx || c.markPx), prev: +c.prevDayPx, vol: +c.dayNtlVlm});
  const quotes = async () => {
    const out = new Map();
    await Promise.all(['', 'xyz'].map(async (dex) => { const [m, c] = await ask({type: 'metaAndAssetCtxs', dex}); m.universe.forEach((u, i) => out.set(u.name, ctx(c[i]))); }));
    return out;
  };

  /* 보고 있는 종목 하나의 실시간. on: {bar(b), ctx(q), gap()} — gap은 끊겼다 이어졌으니 빈 곳을 채우라는 뜻 */
  const stream = (on) => {
    let ws = null, want = null, timer = 0, retry = 0, seen = 0, opened = false;
    const close = () => { clearTimeout(timer); if (ws) { ws.onopen = ws.onmessage = ws.onclose = null; ws.close(); ws = null; } };
    const connect = () => {
      close(); if (!want || document.hidden) return;
      const {coin, iv} = want;
      ws = new WebSocket(WS);
      ws.onopen = () => {
        seen = Date.now();
        for (const s of [{type: 'candle', coin, interval: iv}, {type: 'activeAssetCtx', coin}]) ws.send(JSON.stringify({method: 'subscribe', subscription: s}));
        if (opened) on.gap(); opened = true;
      };
      ws.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch (x) { return; }
        seen = Date.now(); retry = 0;
        if (m.channel === 'candle' && m.data.s === coin && m.data.i === iv) on.bar(bar(m.data));
        else if (m.channel === 'activeAssetCtx' && m.data.coin === coin) on.ctx(ctx(m.data.ctx));
      };
      ws.onclose = () => { ws = null; timer = setTimeout(connect, Math.min(30000, 1000 * 2 ** retry++)); };
    };
    setInterval(() => {
      if (!want || document.hidden) return;
      if (ws && ws.readyState === 1) ws.send('{"method":"ping"}');
      if (ws && seen && Date.now() - seen > 45000) { seen = Date.now(); connect(); }
    }, 15000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) close(); else connect(); });
    return {
      set: (w) => { want = w; opened = false; retry = 0; seen = 0; connect(); },
      live: () => !!ws && ws.readyState === 1 && Date.now() - seen < 30000,
    };
  };
  const api = {SYMS, TFS, KEY, bar, group, put, tail, candles, quotes, ctx, stream};
  if (typeof module !== 'undefined') module.exports = api; else root.HL = api;
})(this);
