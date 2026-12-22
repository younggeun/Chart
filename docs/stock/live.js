/* 맨 위 실시간 줄. 하이퍼리퀴드 공개 API(키 없음)의 무기한 선물 가격을 받는다.
   등락은 마지막 장 마감 때의 선물 가격 대비. 국내 종목은 그 등락을 정규장 종가에 곱한 원화 추정가로 보여 준다. */
(() => {
  const API = 'https://api.hyperliquid.xyz/info', WS = 'wss://api.hyperliquid.xyz/ws', MIN = 60000;
  const ROWS = [
    {coin: 'xyz:XYZ100', name: '나스닥100'},
    {coin: 'xyz:SP500', name: 'S&P500'},
    {coin: 'xyz:SKHX', name: '하이닉스', code: '000660'},
    {coin: 'xyz:SMSN', name: '삼성전자', code: '005930'},
  ];
  // 뉴욕 16시(서머타임 반영) 가운데 now 이전의 마지막 평일
  const usClose = (now) => {
    for (let k = 0; k < 6; k++) {
      const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric'}).formatToParts(new Date(now - k * 864e5)).map((q) => [q.type, q.value]));
      if (p.weekday === 'Sat' || p.weekday === 'Sun') continue;
      for (const h of [20, 21]) {   // UTC 20시(여름) 또는 21시(겨울)
        const t = Date.UTC(+p.year, p.month - 1, +p.day, h);
        if (new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23'}).format(new Date(t)) === '16' && t <= now) return t;
      }
    }
    return 0;
  };
  // 20261222 → 그날 15:30 KST
  const krClose = (d) => Date.UTC(Math.floor(d / 1e4), Math.floor(d / 100) % 100 - 1, d % 100, 6, 30);
  const priceAt = async (coin, t) => {
    const r = await fetch(API, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({type: 'candleSnapshot', req: {coin, interval: '15m', startTime: t - 180 * MIN, endTime: t - 1}})});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const k = (await r.json()).filter((c) => c.t + 15 * MIN <= t);
    return k.length ? +k[k.length - 1].c : 0;
  };

  const start = (box, daily) => {
    let ws = null, on = false, retry = 0, timer = 0, beat = 0, seen = 0, based = 0;
    const st = ROWS.map((r) => ({...r, px: 0, base: 0, close: 0}));
    const dot = document.createElement('i'); box.replaceChildren(dot);
    for (const q of st) {
      q.el = document.createElement(q.code ? 'a' : 'span'); if (q.code) q.el.href = '#' + q.code;
      q.b = document.createElement('b'); q.e = document.createElement('em'); q.el.append(q.name, q.e, q.b); box.append(q.el);
    }
    const show = () => {
      const live = Date.now() - seen < 45000; box.classList.toggle('off', !live);
      dot.title = live ? '실시간' : '연결 끊김';
      for (const q of st) {
        const ch = q.px && q.base ? q.px / q.base - 1 : null;
        const v = q.code ? (ch === null || !q.close ? 0 : q.close * (1 + ch)) : q.px, step = q.code ? (v >= 5e5 ? 1000 : v >= 5e4 ? 100 : 10) : 1;
        q.el.hidden = !v; if (!v) continue;
        q.b.textContent = (q.code ? '약 ' : '') + (Math.round(v / step) * step).toLocaleString('ko-KR');
        const s = ch === null ? '' : (ch * 100).toFixed(1);
        q.e.textContent = s && (+s > 0 ? '+' : '') + (+s === 0 ? '0.0' : s) + '%'; q.e.className = +s > 0 ? 'up' : +s < 0 ? 'dn' : '';
      }
      box.hidden = !on || !st.some((q) => !q.el.hidden);
    };
    const bases = async () => {
      based = Date.now();
      await Promise.all(st.map(async (q) => {
        try {
          let t = usClose(Date.now()), close = 0;
          if (q.code) { const d = await daily(q.code); t = krClose(d.t); close = d.c; }
          const p = await priceAt(q.coin, t);
          if (p) { q.base = p; q.close = close; }
        } catch (e) { based = Date.now() - 9 * MIN; console.warn('실시간 기준가', q.name, e.message); }   // 1분 뒤 다시
      }));
      show();
    };
    const close = () => { clearTimeout(timer); if (ws) { ws.onclose = ws.onmessage = ws.onopen = null; ws.close(); ws = null; } };
    const connect = () => {
      close(); if (!on || document.hidden) return;
      ws = new WebSocket(WS);
      ws.onopen = () => { for (const q of st) ws.send(JSON.stringify({method: 'subscribe', subscription: {type: 'activeAssetCtx', coin: q.coin}})); };
      ws.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.channel === 'pong') { seen = Date.now(); return; }
        if (m.channel !== 'activeAssetCtx') return;
        const q = st.find((r) => r.coin === m.data.coin), p = +(m.data.ctx.midPx || m.data.ctx.markPx);
        if (q && p > 0) { q.px = p; seen = Date.now(); retry = 0; show(); }
      };
      ws.onclose = () => { ws = null; show(); timer = setTimeout(connect, Math.min(60000, 2000 * 2 ** retry++)); };
    };
    const tick = () => {
      if (!on || document.hidden) return;
      if (ws && ws.readyState === 1) ws.send('{"method":"ping"}');
      if (Date.now() - based > 10 * MIN) bases();
      if (ws && seen && Date.now() - seen > 60000) { seen = 0; connect(); }
      show();
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden) close(); else if (on) { connect(); tick(); } });
    return (v) => {
      if (v === on) return; on = v; clearInterval(beat);
      if (on) { bases(); connect(); beat = setInterval(tick, 20000); } else close();
      show();
    };
  };
  window.Live = {start, usClose, krClose};
})();
