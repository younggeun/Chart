/* 5분·30분봉과, 1시간·4시간봉의 오늘 치. 보고 있는 종목만 worker/quote.js 서버로 받는다.
   지난 60거래일은 야후(15시 이후가 없어 그날 종가로 채운다), 최근 7거래일과 오늘은 네이버. 행은 [날짜시각, 시, 고, 저, 종, 거래량] */
(() => {
  const KEYS = ['t', 'o', 'h', 'l', 'c', 'v'];
  const cols = (rows) => Object.fromEntries(KEYS.map((k, i) => [k, rows.map((r) => r[i])]));
  const kst = (ms) => +new Date(ms + 324e5).toISOString().slice(0, 16).replace(/[-T:]/g, '');   // 202612231430
  const dayOf = (t) => Math.floor(t / 10000);
  const good = (r) => r.slice(1, 5).every((x) => x > 0);

  const naver = (j) => {
    if (!Array.isArray(j)) throw new Error('서버 코드가 예전 것');
    return j.map((x) => [+String(x.localDateTime).slice(0, 12), x.openPrice, x.highPrice, x.lowPrice, x.currentPrice, x.accumulatedTradingVolume || 0])
      .filter((r) => good(r) && r[0] % 10000 >= 900 && r[0] % 10000 <= 1530);   // 15:30은 종가 한 봉, 그 뒤는 시간외
  };
  // D: 일봉. 분할이 덜 반영된 날은 일봉 시가에 맞추고, 15시부터 마감까지는 한 봉으로 채운다
  const yahoo = (j, D) => {
    const r = j.chart && j.chart.result && j.chart.result[0], q = r && r.indicators.quote[0], days = new Map();
    if (!r) throw new Error('서버 코드가 예전 것');
    (r.timestamp || []).forEach((t, i) => {
      const x = [kst(t * 1000), q.open[i], q.high[i], q.low[i], q.close[i], q.volume[i] || 0], m = x[0] % 10000;
      if (!good(x) || m < 900 || m >= 1500 || m % 5) return;
      const k = dayOf(x[0]); if (!days.has(k)) days.set(k, []); days.get(k).push(x);
    });
    const today = dayOf(kst(Date.now())), at = new Map(D.t.map((t, i) => [t, i])), out = [];
    for (const [k, rows] of days) {
      const i = at.get(k); if (i == null) continue;
      let f = D.o[i] / rows[0][1]; if (Math.abs(f - 1) < 0.05) f = 1;
      const a = rows.map((x) => [x[0], x[1] * f, x[2] * f, x[3] * f, x[4] * f, x[5]]), o = a[a.length - 1][4], c = D.c[i];
      const sum = a.reduce((s, x) => s + x[5], 0);
      if (sum > D.v[i] && k < today) for (const x of a) x[5] = Math.floor(x[5] * D.v[i] / sum);   // 야후 거래량이 하루치보다 많을 때
      if (k < today) {
        const hi = Math.max(...a.map((x) => x[2])), lo = Math.min(...a.map((x) => x[3]));
        a.push([k * 10000 + 1500, o, Math.max(o, c, D.h[i] > hi ? D.h[i] : 0), Math.min(o, c, D.l[i] < lo ? D.l[i] : Infinity), c, Math.max(0, D.v[i] - a.reduce((s, x) => s + x[5], 0))]);
      }
      out.push(...a);
    }
    return out;
  };
  const group = (rows, key) => {
    const out = [];
    for (const r of rows) {
      const k = key(r[0]), g = out[out.length - 1];
      if (g && g[0] === k) { g[2] = Math.max(g[2], r[2]); g[3] = Math.min(g[3], r[3]); g[4] = r[4]; g[5] += r[5]; } else out.push([k, ...r.slice(1)]);
    }
    return out;
  };
  const half = (t) => { const m = t % 100; return Math.min(t - m + (m >= 30 ? 30 : 0), dayOf(t) * 10000 + 1500); };   // 15시부터 종가까지는 한 봉
  const hour = (t) => Math.floor(t / 100), four = (t) => dayOf(t) * 100 + (t % 10000 < 1300 ? 9 : 13);

  // 1시간·4시간봉 파일에서 다시 그려야 하는 첫 날. 장중에 받은 파일이면 그날부터
  const since = (d) => {
    const file = (d.h4file || d.h4).t; if (!file.length) return Infinity;   // 이어 붙인 것 말고 받은 파일 그대로
    const last = Math.floor(file[file.length - 1] / 100), got = +String(d.updated).replace(/\D/g, '');
    return got >= last * 10000 + 1540 ? last + 1 : last;
  };
  const build = (d) => {
    const nv = d.nv || [];
    if (d.old) {
      const first = nv.length ? dayOf(nv[0][0]) : Infinity, all = [...d.old.filter((r) => dayOf(r[0]) < first), ...nv];
      d.i5 = cols(all); d.i30 = cols(group(all, half));
    }
    const from = since(d), add = nv.filter((r) => dayOf(r[0]) >= from);
    for (const [k, key] of [['h1', hour], ['h4', four]]) {
      if (!d[k] || !add.length) continue;
      const base = d[k + 'file'] ??= d[k]; let n = base.t.length; while (n && Math.floor(base.t[n - 1] / 100) >= from) n--;
      const g = cols(group(add, key)); d[k] = Object.fromEntries(KEYS.map((x) => [x, [...base[x].slice(0, n), ...g[x]]]));
    }
  };
  // full: 5분·30분봉까지. 아니면 1시간·4시간봉에 없는 날만. 새로 그릴 게 있으면 true
  const load = async (d, full) => {
    const today = dayOf(kst(Date.now())), wide = full && !d.old;
    const from = wide ? dayOf(kst(Date.now() - 14 * 864e5)) : d.nv && d.nv.length ? Math.max(dayOf(d.nv[d.nv.length - 1][0]), 0) : since(d);
    if (from > today) return false;
    d.minAt = Date.now();
    const [n, y] = await Promise.allSettled([
      Quote.get(`code=${d.code}&min=now&from=${from}`).then(naver),
      wide ? Quote.get(`code=${d.code}&min=old&mk=${d.market === '코스닥' ? 'KQ' : 'KS'}`).then((j) => yahoo(j, d.d)) : null,
    ]);
    if (n.status === 'rejected' && (!wide || y.status === 'rejected')) throw n.reason;
    if (n.status === 'fulfilled') d.nv = [...(d.nv || []).filter((r) => dayOf(r[0]) < from), ...n.value];
    if (wide) { if (y.status === 'rejected') console.warn('지난 5분봉', y.reason.message); d.old = y.status === 'fulfilled' ? y.value : []; }
    build(d);
    return true;
  };
  // 다음 5분봉을 받기 전까지 현재가로 마지막 봉을 움직인다. 15:20부터는 동시호가라 두고 본다
  const tick = (d, q) => {
    if (!q.open || !d.nv || !/^\d\d:\d\d$/.test(q.at)) return false;
    const m = +q.at.replace(':', ''), t = q.t * 10000 + m - m % 5, r = d.nv[d.nv.length - 1];
    if (m < 900 || m >= 1520 || (r && r[0] > t)) return false;
    if (r && r[0] === t) { if (r[4] === q.c) return false; r[4] = q.c; r[2] = Math.max(r[2], q.c); r[3] = Math.min(r[3], q.c); } else d.nv.push([t, q.c, q.c, q.c, q.c, 0]);
    build(d);
    return true;
  };
  window.Minute = {load, tick, build, naver, yahoo, group, half, since};
})();
