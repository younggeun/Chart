/* 장중 현재가. worker/quote.js를 올린 Cloudflare 주소에서 보고 있는 종목 하나만 받아 일·주·월의 마지막 봉에 붙인다.
   주소가 비었거나 서버가 답하지 않으면 장 마감 데이터 그대로 보인다. */
(() => {
  const URL_ = 'https://quote.screener-83c803.workers.dev/';
  const EVERY = 10000, REST = 60000;
  const monday = (t) => { const d = new Date(Date.UTC(Math.floor(t / 1e4), Math.floor(t / 100) % 100 - 1, t % 100)); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
  const month = (t) => Math.floor(t / 100);
  const put = (b, i, r) => { ['t', 'o', 'h', 'l', 'c', 'v'].forEach((k, n) => { b[k][i] = r[n]; }); };

  // d(종목 데이터)에 q를 붙인다. 바뀐 게 있으면 true
  const merge = (d, q) => {
    const D = d.d, n = D.t.length - 1, last = D.t[n];
    if (!q.open && q.at < '09:00') return false;   // 장 시작 전에는 어제 저녁 값이 올 수 있다
    if (!q.open && q.t === last && +String(d.updated || 0).replace(/\D/g, '') >= q.t * 10000 + 1600) return false;   // 마감 뒤에 받은 파일이 더 정확하다
    if (!(q.t >= last && q.o > 0 && q.c > 0 && q.v > 0 && q.h > 0 && q.l > 0)) return false;
    q = {...q, h: Math.max(q.h, q.o, q.c), l: Math.min(q.l, q.o, q.c)};   // 현재가가 고가·저가보다 먼저 올 때
    const same = D.o[n] === q.o && D.h[n] === q.h && D.l[n] === q.l && D.c[n] === q.c;
    if (q.t === last ? same && D.v[n] === q.v : same && !q.open) return false;   // 휴장일에 지난 값이 오늘 날짜로 올 때
    const prev = q.t === last ? D.c[n - 1] : D.c[n];
    if (prev && Math.abs(q.c / prev - 1) > 0.31) return false;   // 액면분할 날처럼 지난 봉과 기준이 다르면 마감 데이터를 기다린다
    put(D, q.t === last ? n : n + 1, [q.t, q.o, q.h, q.l, q.c, q.v]);
    for (const [b, key] of [[d.w, monday], [d.m, month]]) {   // 이번 주·이번 달 봉은 일봉으로 다시 묶는다
      const k = key(q.t), e = D.t.length - 1; let s = e; while (s > 0 && key(D.t[s - 1]) === k) s--;
      put(b, b.t[b.t.length - 1] === k ? b.t.length - 1 : b.t.length, [k, D.o[s], Math.max(...D.h.slice(s)), Math.min(...D.l.slice(s)), D.c[e], D.v.slice(s).reduce((x, y) => x + y, 0)]);
    }
    return true;
  };

  /* 네이버 현재가는 마감 뒤에 저녁 거래(넥스트레이드) 가격으로 바뀐다 → 5분봉에서 정규장(9:00~15:30)의 종가·고가·저가를 찾아 쓴다.
     거래량은 파일과 같은 네이버 하루치 그대로. 정규장 거래가 없었으면 붙이지 않는다(o: 0) */
  const evening = (q) => q.at > '15:30' && (!q.open || q.at > '16:40');   // 수능일처럼 늦게 끝나는 날은 열려 있는 동안 현재가를 쓴다
  const regular = (q, bars) => {
    const b = bars.filter((x) => { const t = String(x.localDateTime); return +t.slice(0, 8) === q.t && t.slice(8, 12) >= '0900' && t.slice(8, 12) <= '1530'; });
    if (!b.length) return {...q, open: false, o: 0};
    return {...q, open: false, at: '15:30', c: b[b.length - 1].currentPrice, h: Math.max(...b.map((x) => x.highPrice)), l: Math.min(...b.map((x) => x.lowPrice))};
  };

  // 평일 8:55~15:45(한국 시각)
  const hours = (now) => { const d = new Date(now + 324e5), w = d.getUTCDay(), m = d.getUTCHours() * 60 + d.getUTCMinutes(); return w > 0 && w < 6 && m >= 535 && m <= 945; };

  // got(code, q): 새 값, 끊기면 got(code, null). every: 장중에 묻는 간격
  const start = (got, every = EVERY) => {
    let code = '', timer = 0, run = 0, fails = 0;
    const ask = async () => {
      clearTimeout(timer); const me = ++run, c = code;
      if (!URL_ || !c || document.hidden) return;
      let wait = REST;
      try {
        const r = await fetch(`${URL_}?code=${c}`, {cache: 'no-store', signal: AbortSignal.timeout(9000)});
        if (!r.ok) throw new Error('HTTP ' + r.status);
        let q = await r.json(); if (me !== run) return;
        if (q.code !== c) throw new Error('다른 종목');
        if (evening(q)) { q = regular(q, await get(`code=${c}&min=now&from=${q.t}`)); if (me !== run) return; }
        fails = 0; if (q.open) wait = every;
        got(c, q);
      } catch (e) {
        if (me !== run) return;
        console.warn('현재가', e.message); wait = Math.min(REST, EVERY * 2 ** fails++); if (fails > 1) got(c, null);
      }
      if (wait === every || hours(Date.now()) || fails) timer = setTimeout(ask, wait);
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(timer); run++; } else ask(); });
    return (c) => { if (c !== code) { code = c; fails = 0; ask(); } };
  };
  const get = async (q) => {
    const r = await fetch(`${URL_}?${q}`, {cache: 'no-store', signal: AbortSignal.timeout(15000)});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  };
  /* 목록에 보이는 종목들의 [가격, 등락률]. 정규장 값만 돌려준다: 여는 동안의 현재가, 닫힌 직후에는 15:30 종가까지.
     서버가 아직 여러 종목을 모르는 옛것이면(400) null */
  const listed = (qs, now) => {
    const today = +new Date(now + 324e5).toISOString().slice(0, 10).replace(/-/g, '');
    return qs.filter((q) => q.t === today && q.c > 0 && Number.isFinite(q.r) && !evening(q) && (q.open || q.at >= '15:20'));
  };
  const many = async (codes) => {
    const r = await fetch(`${URL_}?codes=${codes.join(',')}`, {cache: 'no-store', signal: AbortSignal.timeout(12000)});
    if (r.status === 400) return null;
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return listed(await r.json(), Date.now());
  };
  window.Quote = {many, listed, start, merge, monday, hours, get, evening, regular};
})();
