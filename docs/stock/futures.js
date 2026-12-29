/* 24시간 선물의 시세를 stock.js에 댄다. 받는 일은 hl.js, 그리기와 지표는 국내 주식과 같은 stock.js가 한다.
   봉은 실제 체결로만 만든다. 시각은 한국 시각이고, 일봉은 한국 시각 오전 9시에 바뀐다. */
(() => {
  const KEEP = 3000, FIRST = 2000, TF = {i1: 'm1', i5: 'm5', i30: 'm30', h1: 'h1', h4: 'h4', d: 'd', w: 'w', m: 'm'};
  const spec = (tf) => HL.TFS[TF[tf]], key = (tf) => HL.KEY[TF[tf]];
  const cut = {i1: 12, i5: 12, i30: 12, h1: 10, h4: 10, d: 8, w: 8, m: 6};
  const stamp = (ms, tf) => +new Date(ms + (cut[tf] > 8 ? 324e5 : 0)).toISOString().replace(/\D/g, '').slice(0, cut[tf]);
  const quotes = new Map();
  let cur = null, changed = () => {}, listed = () => {}, stream = null;

  // 받아 둔 봉에 새로 받은 구간을 끼운다. 받는 동안 체결로 붙은 더 새 봉은 남긴다
  const join = (old, add) => {
    if (!add.length) return old;
    const a = add[0].timestamp, z = add[add.length - 1].timestamp;
    return [...old.filter((b) => b.timestamp < a), ...add, ...old.filter((b) => b.timestamp > z)].slice(-KEEP);
  };
  const cols = (d, tf) => {
    const raw = d.raw[spec(tf).iv], b = key(tf) ? HL.group(raw, key(tf)) : raw;
    d[tf] = {t: b.map((x) => stamp(x.timestamp, tf)), o: b.map((x) => x.open), h: b.map((x) => x.high), l: b.map((x) => x.low), c: b.map((x) => x.close), v: b.map((x) => x.volume)};
  };
  const putCols = (d, tf, b) => {
    const out = d[tf], t = stamp(b.timestamp, tf), n = out.t.length, i = n && out.t[n - 1] === t ? n - 1 : n;
    [t, b.open, b.high, b.low, b.close, b.volume].forEach((v, k) => { out[['t', 'o', 'h', 'l', 'c', 'v'][k]][i] = v; });
  };
  const pull = async (d, iv) => {   // 처음이면 최근 2,000개, 아니면 마지막에서 두 번째 봉부터
    const old = d.raw[iv] || [], step = Object.values(HL.TFS).find((x) => x.iv === iv).step, from = old.length > 1 ? old[old.length - 2].timestamp : iv === '1d' ? 0 : Date.now() - FIRST * step;
    const a = await HL.candles(d.coin, iv, from);
    d.raw[iv] = join(d.raw[iv] || [], a); d.at[iv] = Date.now();
    if (!d.raw[iv].length) throw new Error('봉이 없음');
  };
  const load = async (d, tf) => {
    const iv = spec(tf).iv;
    if (!d.raw[iv] || Date.now() - d.at[iv] > 2000) await pull(d, iv);
    cols(d, tf);
  };
  const open = async (id, tf) => {
    const s = HL.SYMS.find((x) => x.id === id), d = {code: s.id, name: s.name, market: (s.coin.split(':').pop()) + ' 선물', coin: s.coin, dec: s.dec, raw: {}, at: {}};
    await Promise.all([...new Set(['1d', spec(tf).iv])].map((iv) => pull(d, iv)));
    for (const k of new Set(['d', 'w', 'm', tf])) cols(d, k);
    return d;
  };
  // 끊긴 동안의 봉을 다시 받는다. 실패하면(short) 다음 체결 때 다시. 아무리 잦아도 2초에 한 번
  const refill = async () => {
    const c = cur; if (!c || c.busy) return;
    c.short = true;
    if (Date.now() - (c.tried || 0) < 2000) return;
    c.busy = true; c.tried = Date.now();
    try { await pull(c.d, spec(c.tf).iv); c.short = false; if (cur === c) { cols(c.d, c.tf); changed(); } } catch (e) { console.warn('빈 봉', e.message); } finally { c.busy = false; }
  };
  const onBar = (b) => {
    const {iv, step} = spec(cur.tf), raw = cur.d.raw[iv], last = raw[raw.length - 1].timestamp;
    if (b.timestamp > last + step || cur.short) refill();
    if (b.timestamp > last + step) return;   // 사이가 빈 채로 붙이면 다시 받을 때 빈 곳을 모른다
    const got = HL.put(raw, b);
    if (got) {
      const capped = raw.length > KEEP;
      if (capped) raw.splice(0, raw.length - KEEP);
      // 화면에 쓰는 배열은 다음 그리기까지 유지한다. 체결이 몰려도 변환은 한 번만 한다.
      cur.full ||= got === 'late' || capped || (cur.pending && b.timestamp > last);
      cur.pending = true;
      changed(true);
    }
  };
  const flush = (d, tf) => {
    if (!cur || cur.d !== d || cur.tf !== tf || !cur.pending) return;
    const raw = d.raw[spec(tf).iv];
    if (cur.full) cols(d, tf);
    else putCols(d, tf, key(tf) ? HL.tail(raw, key(tf)) : raw[raw.length - 1]);
    cur.pending = cur.full = false;
  };
  const start = (onChange, onList) => {
    changed = onChange; listed = onList;
    stream = HL.stream({bar: (b) => { if (cur) onBar(b); }, ctx: (q) => { if (cur) { quotes.set(cur.d.coin, q); changed(false); } }, gap: refill});
    const box = document.querySelector('#find');
    const all = async () => {   // 목록이 보일 때만
      if (document.hidden || getComputedStyle(box).display === 'none') return;
      try { for (const [k, v] of await HL.quotes()) quotes.set(k, v); if (!box.contains(document.activeElement)) listed(); } catch (e) { console.warn('목록 시세', e.message); }
    };
    setInterval(all, 15000); all(); document.querySelector('#name').addEventListener('click', () => setTimeout(all, 0));
  };
  const watch = (d, tf) => { cur = {d, tf}; stream.set({coin: d.coin, iv: spec(tf).iv}); };
  // 목록 한 줄의 값
  const tag = (id, el) => {
    const s = HL.SYMS.find((x) => x.id === id), q = quotes.get(s.coin); if (!q || !(q.mid > 0)) return;
    const ch = (q.mid / q.prev - 1) * 100, b = document.createElement('b'), e = document.createElement('em');
    b.textContent = q.mid.toLocaleString('ko-KR', {minimumFractionDigits: s.dec, maximumFractionDigits: s.dec});
    e.textContent = (ch > 0 ? '+' : '') + ch.toFixed(2) + '%'; e.className = ch > 0 ? 'up' : ch < 0 ? 'dn' : ''; el.append(b, e);
  };
  window.Feed = {list: HL.SYMS, open, load, watch, start, flush, tag, live: () => !!stream && stream.live(), prev: (d) => (quotes.get(d.coin) || {}).prev, on: (d, tf) => !!cur && cur.d === d && cur.tf === tf, join, stamp};
})();
