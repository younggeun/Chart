/* 24시간 선물 화면. 차트는 KLineChart 10.1.1(Apache 2.0), 시세는 hl.js, 지표 계산은 종목 차트와 같은 calc.js.
   봉은 실제 체결로만 그린다. 호가 중간값은 약 1초마다 오지만 봉에 섞지 않고 위에 따로 적는다. */
(() => {
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const C = window.Calc, K = window.klinecharts, MAS = [5, 10, 20, 50, 200];
  const DEF = {id: 'BTC', tf: 'm5', ma: {5: 0, 10: 0, 20: 1, 50: 1, 200: 1}, subs: ['vol', 'rsi'], log: 0};
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장이 막힌 브라우저 */ } };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const S = {...clone(DEF), ...load('futures.set', {})};
  let fav = load('futures.fav', []);
  const find = (id) => HL.SYMS.find((s) => s.id === id);
  if (!find(S.id)) S.id = DEF.id;
  if (!HL.TFS[S.tf] || (HL.TFS[S.tf].long && !find(S.id).long)) S.tf = DEF.tf;

  const css = {};
  const readCss = () => { const s = getComputedStyle(document.documentElement); for (const k of ['bg', 'panel', 'fg', 'mut', 'line', 'grid', 'up', 'dn', 'ma5', 'ma10', 'ma20', 'ma50', 'ma200', 'sig', 'font']) css[k] = s.getPropertyValue('--' + k).trim(); };
  const num = (v, d = find(S.id).dec) => v.toLocaleString('ko-KR', {minimumFractionDigits: d, maximumFractionDigits: d});
  const pct = (v, d = 2) => (v > 0 ? '+' : '') + v.toFixed(d) + '%';
  const tone = (v) => (v > 0 ? 'up' : v < 0 ? 'dn' : '');
  const money = (v) => (v >= 1e8 ? (v / 1e8).toLocaleString('ko-KR', {maximumFractionDigits: 1}) + '억' : Math.round(v / 1e4).toLocaleString('ko-KR') + '만') + ' 달러';

  // ---------- 지표: 종목 차트와 같은 계산 ----------
  const closes = (a) => a.map((b) => b.close);
  const un = (v) => (v == null ? undefined : v);
  K.registerIndicator({name: 'F_MA', shortName: '이평선', series: 'price', calcParams: [20], figures: [],
    createTooltipDataSource: () => ({name: '', calcParamsText: '', legends: [], features: []}),   // 값은 차트 위 줄에 따로 적는다
    regenerateFigures: (p) => p.map((n) => ({key: 'ma' + n, title: n + ': ', type: 'line'})),
    calc: (a, ind) => { const c = closes(a), m = ind.calcParams.map((n) => ['ma' + n, C.sma(c, n)]); return a.map((_, i) => Object.fromEntries(m.map(([k, v]) => [k, un(v[i])]))); }});
  K.registerIndicator({name: 'F_VOL', shortName: '거래량', series: 'volume', shouldFormatBigNumber: true, minValue: 0,
    figures: [{key: 'v', title: ' ', type: 'bar', baseValue: 0, styles: ({data}) => { const c = (data.current && data.current.up ? css.up : css.dn) + '99'; return {style: 'fill', color: c, borderColor: c}; }}],
    calc: (a) => a.map((b) => ({v: b.volume, up: b.close >= b.open}))});
  K.registerIndicator({name: 'F_RSI', shortName: 'RSI', calcParams: [14], precision: 1, minValue: 0, maxValue: 100,
    figures: [{key: 'rsi', title: '', type: 'line'}, {key: 'hi', type: 'line'}, {key: 'lo', type: 'line'}],
    calc: (a, ind) => { const r = C.rsi(closes(a), ind.calcParams[0]); return a.map((_, i) => ({rsi: un(r[i]), hi: 70, lo: 30})); }});
  K.registerIndicator({name: 'F_MACD', shortName: 'MACD', calcParams: [12, 26, 9],
    figures: [{key: 'hist', type: 'bar', baseValue: 0, styles: ({data}) => { const c = data.current && data.current.hist < 0 ? css.dn : css.up; return {style: 'fill', color: c, borderColor: c}; }},
      {key: 'line', title: ' ', type: 'line'}, {key: 'signal', title: '시그널 ', type: 'line'}],
    calc: (a, ind) => { const m = C.macd(closes(a), ...ind.calcParams); return a.map((_, i) => ({line: un(m.line[i]), signal: un(m.signal[i]), hist: un(m.hist[i])})); }});

  const line = (color, size = 1, style = 'solid') => ({color, size, style, smooth: false, dashedValue: [3, 3]});
  const SUB = {
    vol: () => ({name: 'F_VOL'}),
    rsi: () => ({name: 'F_RSI', styles: {lines: [line(css.fg, 1.4), line(css.mut, 1, 'dashed'), line(css.mut, 1, 'dashed')]}}),
    macd: () => ({name: 'F_MACD', precision: find(S.id).dec + 1, styles: {lines: [line(css.fg, 1.3), line(css.sig, 1.3)]}}),
  };

  // ---------- 차트 ----------
  const chart = K.init($('#kc'), {timezone: 'Asia/Seoul', locale: 'en-US', thousandsSeparator: {sign: ','}, layout: {barSpaceLimit: {min: 1, max: 40}}});
  let ctx = null, cross = null, seq = 0, bars = [], pushBar = null, tail = 0, filling = null;
  const styles = () => {
    const text = {family: css.font, size: 11}, mark = {...text, color: css.bg, backgroundColor: css.fg, borderColor: css.fg};
    const tip = {title: {...text, color: css.mut}, legend: {...text, color: css.mut}};
    chart.setStyles({
      grid: {horizontal: {color: css.grid, style: 'solid'}, vertical: {show: false}},
      candle: {
        bar: {compareRule: 'current_open', upColor: css.up, downColor: css.dn, noChangeColor: css.mut, upBorderColor: css.up, downBorderColor: css.dn, noChangeBorderColor: css.mut, upWickColor: css.up, downWickColor: css.dn, noChangeWickColor: css.mut},
        priceMark: {high: {color: css.mut, textFamily: css.font}, low: {color: css.mut, textFamily: css.font}, last: {upColor: css.up, downColor: css.dn, noChangeColor: css.mut, text: {family: css.font, size: 11}}},
        tooltip: {showRule: 'none'},
      },
      indicator: {lastValueMark: {show: false}, tooltip: tip},
      xAxis: {axisLine: {color: css.line}, tickLine: {show: false}, tickText: {...text, color: css.mut}},
      yAxis: {axisLine: {color: css.line}, tickLine: {show: false}, tickText: {...text, color: css.mut}},
      separator: {color: css.line, activeBackgroundColor: css.line},
      crosshair: {horizontal: {line: {color: css.mut}, text: mark}, vertical: {line: {color: css.mut}, text: mark}},
    });
  };
  const drawInd = () => {
    chart.removeIndicator();
    const on = MAS.filter((n) => S.ma[n]);
    if (on.length) chart.createIndicator({name: 'F_MA', paneId: 'candle_pane', calcParams: on, styles: {lines: on.map((n) => line(css['ma' + n], 1.3))}}, true);
    const h = $('#stage').clientHeight, k = S.subs.length;
    for (const s of S.subs) { const id = 'sub_' + s; chart.createIndicator({...SUB[s](), paneId: id}); chart.setPaneOptions({id, height: Math.round(Math.max(46, Math.min(110, h * (k > 2 ? 0.15 : 0.19)))), minHeight: 40}); }
    chart.overrideYAxis({paneId: 'candle_pane', name: S.log ? 'logarithm' : 'normal'});
    later();
  };

  // ---------- 시세 ----------
  const say = (t, retry) => { $('#msg span').textContent = t; $('#again').hidden = !retry; $('#stage').classList.toggle('wait', !!t); };
  const key = () => HL.KEY[S.tf];
  const take = (b) => {   // 새 체결. 주·월봉은 마지막 묶음만 다시 만든다
    const r = pushBar && HL.put(bars, b); if (!r) return;
    if (r === 'late' && !key()) { const a = chart.getDataList(); a[a.length - 2] = {...b}; b = bars[bars.length - 1]; }
    pushBar(key() ? HL.tail(bars, key()) : {...b});
    head(); later();
  };
  const fill = () => (tail === seq && filling) || (filling = refill());   // 이미 받는 중이면 그것이 끝나기를 같이 기다린다
  const refill = async () => {   // 직전 봉부터 다시 받아 빈 곳을 채운다. 실패하면 2초 쉬고 false
    const me = seq, s = find(S.id), last = bars.length ? bars[Math.max(0, bars.length - 2)].timestamp : 0;
    if (!last || tail === me) return;
    tail = me;
    try { const a = await HL.candles(s.coin, HL.TFS[S.tf].iv, last); if (me === seq) a.forEach(take); return true; } catch (e) { console.warn('빈 봉', e.message); await new Promise((r) => setTimeout(r, 2000)); return false; } finally { if (tail === me) tail = 0; }
  };
  const live = HL.stream({
    bar: (b) => {
      const last = bars.length ? bars[bars.length - 1].timestamp : 0;
      if (!last || b.timestamp <= last + HL.TFS[S.tf].step) { take(b); return; }
      const me = seq; fill().then((ok) => { if (ok && me === seq) take(b); });   // 못 받았으면 붙이지 않고 다음 체결 때 다시 채운다. 그사이 종목·봉이 바뀌었으면 버린다
    },
    ctx: (q) => { ctx = q; head(); },
    gap: fill,
  });
  const loader = {
    getBars: async ({type, callback}) => {
      if (type !== 'init') { callback([], false); return; }
      const me = ++seq; pushBar = null; bars = []; ctx = null; cross = null; head(); legend(); say('불러오는 중이에요.');
      await null; if (me !== seq) return;   // 종목과 봉을 한꺼번에 바꾸면 마지막 것만 받는다
      const s = find(S.id), t = HL.TFS[S.tf];
      try {
        const a = await HL.candles(s.coin, t.iv);
        if (me !== seq) return;
        if (!a.length) throw new Error('봉이 없음');
        bars = a; say('');
        callback(key() ? HL.group(a, key()) : a.map((b) => ({...b})), false);
        $('#home').hidden = true; head(); later();
      } catch (e) { if (me === seq) { console.warn('봉', e.message); say('시세를 불러오지 못했어요.', true); } }
    },
    subscribeBar: ({callback}) => { pushBar = callback; live.set({coin: find(S.id).coin, iv: HL.TFS[S.tf].iv}); },
    unsubscribeBar: () => { pushBar = null; live.set(null); },
  };
  const show = (id, tf = S.tf) => {
    const s = find(id); if (!s) return;
    if (HL.TFS[tf].long && !s.long) tf = 'd';
    const other = tf !== S.tf || !chart.getPeriod(), fresh = id !== S.id || !chart.getSymbol();
    S.id = id; S.tf = tf; save('futures.set', S);
    if (location.hash.slice(1) !== id) history.replaceState(null, '', '#' + id);
    document.title = s.name + ' 24시간 선물';
    if (fresh) { chart.setSymbol({ticker: s.coin, pricePrecision: s.dec, volumePrecision: 2}); drawInd(); }
    if (other) chart.setPeriod(HL.TFS[tf].period);
    closeFind(); panel(); head(); list();
  };

  // ---------- 글자 ----------
  const head = () => {
    const s = find(S.id), p = bars.length ? bars[bars.length - 1].close : 0, q = ctx || quotes.get(s.coin), ch = p && q && q.prev ? p / q.prev - 1 : null;
    $('#nm').textContent = s.name; $('#code').textContent = s.coin.split(':').pop() + ' 선물';
    $('#last').textContent = p ? '$' + num(p) : '—';
    $('#chg').textContent = ch === null ? '' : `${ch > 0 ? '▲' : ch < 0 ? '▼' : ''} ${num(Math.abs(p - q.prev))} (${pct(ch * 100)})`;
    $('#chg').className = tone(ch);
    const on = live.live(); $('#now').textContent = bars.length ? (on ? '실시간' : '연결 중') : ''; $('#now').classList.toggle('off', !on);
    $('#sum').textContent = q ? `24시간 전 대비 · 호가 중간 ${num(q.mid)} · 거래대금 ${money(q.vol)}` : '';
    const f = fav.includes(S.id); $('#fav').textContent = f ? '★' : '☆'; $('#fav').setAttribute('aria-pressed', f);
  };
  const stamp = (t) => { const d = new Date(t + 324e5), a = `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}`; if (S.tf === 'm') return a; const b = `${a}.${d.getUTCDate()}`; return S.tf === 'd' || S.tf === 'w' ? b : `${b} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
  let soon = 0;
  const later = () => { clearTimeout(soon); soon = setTimeout(legend, 50); };   // 지표는 차트가 조금 뒤에 계산한다
  const legend = () => {
    const o = $('#ohlc'), m = $('#mas'); o.replaceChildren(); m.replaceChildren();
    const a = bars.length ? chart.getDataList() : [], i = cross !== null && a[cross] ? cross : a.length - 1; if (i < 0) return;
    const put = (box, t, col) => { const e = document.createElement('span'); e.textContent = t; if (col) e.style.color = col; box.append(e); };
    const b = a[i], ch = (b.close / (i ? a[i - 1].close : b.open) - 1) * 100;
    put(o, stamp(b.timestamp), css.fg); put(o, '시 ' + num(b.open)); put(o, '고 ' + num(b.high)); put(o, '저 ' + num(b.low)); put(o, '종 ' + num(b.close), css.fg); put(o, pct(ch), ch > 0 ? css.up : ch < 0 ? css.dn : '');
    const ma = chart.getIndicators({name: 'F_MA'})[0], r = ma && ma.result && ma.result[i];
    if (r) for (const n of ma.calcParams) if (r['ma' + n] !== undefined) put(m, `${n} ${num(r['ma' + n])}`, css['ma' + n]);
    for (const e of [o, m]) { e.style.fontSize = ''; const k = e.clientWidth / e.scrollWidth; if (k < 1) e.style.fontSize = Math.max(9, Math.floor(11.5 * k * 10) / 10) + 'px'; }
  };

  // ---------- 종목 목록 ----------
  let quotes = new Map();
  const list = () => {
    const box = $('#list'); box.replaceChildren();
    const item = (s) => {
      const b = document.createElement('button'), n = document.createElement('span'), p = document.createElement('small'), c = document.createElement('small'), q = quotes.get(s.coin);
      b.className = 'it'; n.textContent = s.name;
      if (q) { const ch = (q.mid / q.prev - 1) * 100; p.textContent = num(q.mid, s.dec); c.textContent = pct(ch); c.className = tone(ch); }
      b.append(n, p, c); if (s.id === S.id) b.setAttribute('aria-current', 'true');
      b.onclick = () => (s.id === S.id ? closeFind() : show(s.id)); box.append(b);
    };
    const part = (t, a) => { if (!a.length) return; const h = document.createElement('h4'); h.textContent = t; box.append(h); a.forEach(item); };
    part('즐겨찾기', fav.map(find).filter(Boolean));
    for (const p of new Set(HL.SYMS.map((s) => s.part))) part(p, HL.SYMS.filter((s) => s.part === p));
  };
  const refresh = async () => {   // 목록이 보일 때만 받는다
    if (document.hidden || !$('#find').offsetParent && getComputedStyle($('#find')).display === 'none') return;
    try { quotes = await HL.quotes(); if (!$('#list').contains(document.activeElement)) list(); head(); } catch (e) { console.warn('목록 시세', e.message); }
  };
  const closeFind = () => $('#find').classList.remove('open');
  $('#name').onclick = () => { sheet(false); $('#find').classList.add('open'); list(); refresh(); };
  $('#find-x').onclick = closeFind;
  $('#fav').onclick = () => { fav = fav.includes(S.id) ? fav.filter((x) => x !== S.id) : [...fav, S.id]; save('futures.fav', fav); head(); list(); };

  // ---------- 단추 ----------
  const press = (b, v) => b.setAttribute('aria-pressed', !!v);
  const panel = () => {
    $$('[data-tf]').forEach((b) => { press(b, b.dataset.tf === S.tf); b.hidden = !!HL.TFS[b.dataset.tf].long && !find(S.id).long; });
    $$('[data-ma]').forEach((b) => { press(b, S.ma[b.dataset.ma]); b.style.setProperty('--c', `var(--ma${b.dataset.ma})`); });
    $$('[data-sub]').forEach((b) => press(b, S.subs.includes(b.dataset.sub)));
    press($('[data-log]'), S.log);
  };
  const changed = () => { save('futures.set', S); panel(); drawInd(); };
  $$('[data-tf]').forEach((b) => { b.onclick = () => { if (b.dataset.tf !== S.tf) show(S.id, b.dataset.tf); }; });
  $$('[data-ma]').forEach((b) => { b.onclick = () => { S.ma[b.dataset.ma] = S.ma[b.dataset.ma] ? 0 : 1; changed(); }; });
  $$('[data-sub]').forEach((b) => { b.onclick = () => { const k = b.dataset.sub; S.subs = ['vol', 'rsi', 'macd'].filter((v) => (v === k ? !S.subs.includes(k) : S.subs.includes(v))); changed(); }; });
  $('[data-log]').onclick = () => { S.log = S.log ? 0 : 1; changed(); };
  $('#reset').onclick = () => { const {id, tf} = S; Object.assign(S, clone(DEF), {id, tf}); changed(); };
  const sheet = (on) => { $('#sheet').hidden = !on; $('#ind').setAttribute('aria-expanded', on); };
  $('#ind').onclick = () => sheet($('#sheet').hidden);
  $('#done').onclick = () => sheet(false);
  $('#again').onclick = () => chart.resetData();
  $('#zin').onclick = () => chart.zoomAtCoordinate(1.35);
  $('#zout').onclick = () => chart.zoomAtCoordinate(1 / 1.35);
  const BAR = 7, PAD = 40;
  $('#home').onclick = () => { chart.setBarSpace(BAR); chart.setOffsetRightDistance(PAD); chart.scrollToRealTime(); $('#home').hidden = true; };
  const moved = () => { $('#home').hidden = false; };

  const land = matchMedia('(orientation:landscape) and (max-height:500px)');
  let want = false, shut = false;
  const applyFull = () => { const on = want || (land.matches && !shut); document.body.classList.toggle('full', on); $('#full').setAttribute('aria-pressed', on); $('#full').setAttribute('aria-label', on ? '전체 화면 닫기' : '전체 화면'); };
  $('#full').onclick = () => {
    const on = !document.body.classList.contains('full'); want = on; shut = !on; applyFull();
    if (on && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) { want = false; applyFull(); } });
  land.addEventListener('change', () => { shut = false; if (!land.matches && !document.fullscreenElement) want = false; applyFull(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeFind(); sheet(false); if (want) $('#full').click(); } });

  const THEME = {light: '주', dark: '야', system: '시스템'};
  const theme = () => {
    const t = applyTheme(), b = $('#theme'); b.textContent = {light: '☀\uFE0E ', dark: '☾\uFE0E ', system: ''}[t] + THEME[t];
    b.setAttribute('aria-label', `화면 밝기: ${THEME[t]}. 누르면 주, 야, 시스템 순으로 바뀜`);
    readCss(); styles(); drawInd();
  };
  $('#theme').onclick = () => {
    const next = {light: 'dark', dark: 'system', system: 'light'}[applyTheme()];
    try { localStorage.setItem('stock.theme', next); } catch (e) { /* 저장이 막힌 브라우저 */ }
    theme();
  };
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', theme);
  addEventListener('hashchange', () => { const h = location.hash.slice(1); if (find(h) && h !== S.id) show(h); });

  // ---------- 시작 ----------
  const h = location.hash.slice(1); if (find(h)) S.id = h;
  theme(); applyFull();
  chart.setBarSpace(BAR); chart.setOffsetRightDistance(PAD);
  const point = (i) => { if (i !== cross) { cross = i; legend(); } };
  chart.subscribeAction('onCrosshairChange', (c) => {   // 화면 좌표만 온다. 벗어날 때는 알려 주지 않는다
    const q = c && c.x != null ? chart.convertFromPixel([{x: c.x}], {paneId: 'candle_pane'}) : null, i = q && q[0] ? q[0].dataIndex : null;
    point(i == null ? null : Math.max(0, Math.min(chart.getDataList().length - 1, i)));
  });
  $('#kc').addEventListener('mouseleave', () => point(null));
  $('#kc').addEventListener('touchstart', () => point(null), {passive: true, capture: true});
  chart.subscribeAction('onScroll', moved); chart.subscribeAction('onZoom', moved);
  show(S.id);
  chart.setDataLoader(loader);
  new ResizeObserver(() => { chart.resize(); $('#stage').style.setProperty('--axis', (chart.getSize('candle_pane', 'yAxis') || {width: 60}).width + 'px'); }).observe($('#stage'));
  setInterval(head, 5000); setInterval(refresh, 15000); refresh();
})();
