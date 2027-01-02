/* 종목 차트 화면. 국내 주식(index.html)과 24시간 선물(futures.html)이 같이 쓴다. 선물은 futures.js의 Feed가 시세를 준다 */
(() => {
  const F = window.Feed || null, KEY = F ? 'fut' : 'stock';
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const LV = F ? null : window.Levels || null;   // 스크리너 레벨 가로선은 국내 주식만
  const CMP = F ? null : window.Compare || null;   // 다른 종목과 비교도 국내 주식만
  const C = window.Calc, MAS = [5, 10, 20, 50, 200], ZZ = {l: 9, m: 5.5, s: 3}, HOT = 1.5, FVG_LEN = 20;  // 거래량이 평소의 1.5배 이상이면 캔들을 강조, FVG는 생긴 곳부터 20봉 길이로만
  const DEF = {tf: F ? 'h4' : 'w', ma: {5: 1, 10: 1, 20: 1, 50: 1, 200: 1}, on: {fib: 1, zz: 1, fvg: 0, bos: 0, ob: 0, vol: 1, vc: 1, vp: 0, sw: 0, mx: 0}, subs: ['rsi', 'macd'], zz: 'm', lv: {}, trend: 1, flow: 1, log: {i1: 0, i5: 0, i30: 0, h1: 0, h4: 0, d: 0, w: 1, m: 1}};
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장이 막힌 브라우저 */ } };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const S = {...clone(DEF), ...load(KEY + '.set', {})};
  S.on = {...DEF.on, ...S.on};   // 새로 생긴 지표는 기본값으로
  const lvOn = () => ({...LV.defaults(S.tf), ...S.lv[S.tf]});   // 켜고 끈 것은 보는 봉마다 따로 둔다
  const trendOf = (code) => ((levels && levels.stocks[code]) || {}).trend || null;   // 이어지는 추세
  const flowOf = (code) => ((levels && levels.stocks[code]) || {}).flow || null;   // 흐름
  let levels;   // 레벨 파일. 받는 중이면 undefined, 못 받았으면 null
  let fav = load(KEY + '.fav', []), recent = load(KEY + '.recent', []), manual = load(KEY + '.fib', {});
  let warm = () => {};   // 넘길 종목 미리 받기. 밀어서 넘기기에서 정한다
  let quote = () => {}, now = null;   // 장중 현재가
  let list = [], scope = '', D = null, B = null, I = null, view = null, cross = null, drag = null, asked = '', wantTf = '';   // wantTf: 마지막으로 고른 봉. 그 봉이 없는 종목에서 일봉을 보여 줘도 다음 종목은 이 봉으로 연다
  const cache = new Map();
  const intra = (tf) => /^[hi]/.test(tf), mins = (tf) => tf[0] === 'i';   // i5·i30 = 5분·30분봉

  const rnd = (v) => (F ? v : Math.round(v));   // 원화는 1원 단위, 선물은 종목마다 소수 자리가 다르다
  const comma = (v) => {
    if (F) return v.toLocaleString('ko-KR', {minimumFractionDigits: D ? D.dec : 2, maximumFractionDigits: D ? D.dec : 2});
    return v.toLocaleString('ko-KR', {maximumFractionDigits: Math.abs(v) < 100 ? 2 : 0});
  };
  const pct = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '-' : '') + Math.abs(v).toFixed(d) + '%';
  const css = {};
  const readCss = () => { const s = getComputedStyle(document.documentElement); for (const k of ['bg', 'panel', 'fg', 'mut', 'line', 'grid', 'up', 'dn', 'zz', 'uph', 'dnh', 'obu', 'obd', 'f0', 'f236', 'f382', 'f5', 'f618', 'f786', 'f1', 'vp', 'ma5', 'ma10', 'ma20', 'ma50', 'ma200', 'sig', 'cmp1', 'cmp2', 'cmp3', 'p1', 'p2', 'p3', 'p4', 'font']) css[k] = s.getPropertyValue('--' + k).trim(); };

  // ---------- 데이터 ----------
  const fetchJson = async (url) => {
    const r = await fetch(url, {cache: 'no-cache'});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf[0] !== 0x1f || buf[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(buf));
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  };
  const note = (t) => { $('#msg').textContent = t; setTimeout(() => { if ($('#msg').textContent === t) $('#msg').textContent = ''; }, 2500); };
  // 종목 데이터 받기. 같은 것을 동시에 두 번 받지 않는다
  const going = new Map();
  const grab = (code) => {
    if (cache.has(code)) return Promise.resolve(cache.get(code));
    if (!going.has(code)) going.set(code, (F ? F.open(code, wantTf || S.tf) : fetchJson(`data/${code}.json.gz`)).then((d) => { cache.set(code, d); return d; }).finally(() => going.delete(code)));
    return going.get(code);
  };
  const open = async (code) => {
    asked = code;
    closeFind();
    $('#msg').textContent = D ? '' : '불러오는 중이에요.';
    const slow = setTimeout(() => { if (F && D && asked === code) $('#msg').textContent = '불러오는 중이에요.'; }, 700);
    try {
      const d = await grab(code);
      clearTimeout(slow);
      while (cache.size > 12) cache.delete(cache.keys().next().value);
      if (asked !== code) return;
      D = d; now = null;
      recent = [code, ...recent.filter((x) => x !== code)].slice(0, 8); save(KEY + '.recent', recent);
      if (location.hash.slice(1) !== code) history.replaceState(null, '', '#' + code);
      document.title = d.name + ' 차트';
      $('#msg').textContent = '';
      await setTf(wantTf || S.tf);
      if (!F) quote(code);
    } catch (e) {
      clearTimeout(slow);
      if (asked !== code) return;
      console.error(e);
      if (D) note('그 종목을 불러오지 못했어요.'); else $('#msg').textContent = '차트를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.';
    }
  };
  const compute = () => {
    const {h, l, c} = B;
    // 처음 쓰는 지표만 계산하고 이번 데이터가 유지되는 동안 결과를 재사용한다.
    // 미리보기는 I를 잠시 바꾸므로 getter는 전역 I 대신 자기 객체를 참조한다.
    const b = B, d = D, tf = S.tf, zz = S.zz, v = {ma: {}, code: d.code};
    const lazy = (obj, k, fn) => Object.defineProperty(obj, k, {configurable: true, get() {
      const value = fn(); Object.defineProperty(obj, k, {value, configurable: true, writable: true}); return value;
    }});
    lazy(v, 'rsi', () => C.rsi(c)); lazy(v, 'macd', () => C.macd(c));
    lazy(v, 'sq', () => C.squeeze(h, l, c)); lazy(v, 'dd', () => C.drawdown(h, c));
    lazy(v, 'z', () => C.zigzag(h, l, c, ZZ[zz])); lazy(v, 'zs', () => zz === 's' ? v.z : C.zigzag(h, l, c, ZZ.s));
    lazy(v, 'ev', () => C.structure(c, v.zs));
    lazy(v, 'fvg', () => C.nearFvg(C.fvg(h, l, c), c[c.length - 1], 2));
    lazy(v, 'ob', () => C.nearFvg(C.orderBlocks(b.o, h, l, c, v.ev), c[c.length - 1], 1));
    lazy(v, 'vr', () => C.volRatio(b.v, b.t, F ? 0 : mins(tf) ? 10000 : intra(tf) ? 100 : 0));
    lazy(v, 'h4', () => LV ? LV.h4(d.h4) : []);
    lazy(v, 'crosses', () => C.crosses(v.macd)); lazy(v, 'swings', () => C.swings(v.zs).reverse());
    for (const n of MAS) lazy(v.ma, n, () => C.sma(c, n));
    I = v;
    setFib();
  };
  // 손으로 옮기지 않았으면 화면에 보이는 구간의 최고·최저에 맞춘다
  const fitFib = () => {
    if (!view || !L || (I.fib && I.fib.manual) || (drag && drag.k)) return false;
    const old = I.fib, from = Math.max(0, Math.ceil(iRaw(0))), to = Math.min(B.c.length - 1, Math.floor(iRaw(L.pw)));
    const f = to - from >= 4 ? C.rangeFib(B.h, B.l, from, to) : null;
    if (f) I.fib = f;
    return !!f && !(old && old.a.i === f.a.i && old.b.i === f.b.i);
  };
  const fibKey = () => D.code + ':' + S.tf;
  const setFib = () => {
    const m = manual[fibKey()], at = (q) => { const i = B.t.indexOf(q.t); return i < 0 ? null : {i, top: q.top, p: q.top ? B.h[i] : B.l[i]}; };
    const a = m && at(m.a), b = m && at(m.b);
    I.fib = a && b && a.p !== b.p ? {a, b, manual: true} : null;
    fitFib();
    $('#refib').hidden = !(I.fib && I.fib.manual && S.on.fib);
  };
  const setTf = async (tf) => {
    const d = D;
    wantTf = tf;
    if (D && $('#msg').textContent.startsWith('이 종목은')) $('#msg').textContent = '';
    if (F) {
      try { await F.load(d, tf); } catch (e) {
        console.warn('봉', e.message); if (D !== d || wantTf !== tf) return;
        if (!d[tf]) {   // 전에 받아 둔 것도 없을 때. 종목을 막 바꾼 참이면 일봉이라도 그린다
          note('이 종목은 지금 그 봉을 받을 수 없어요.');
          if (B === d[S.tf]) { wantTf = S.tf; return; }
          tf = wantTf = 'd';
        }
      }
      if (D !== d || wantTf !== tf) return;
    }
    if (tf === 'h1' && !d.h1) {   // 1시간봉은 파일이 따로라 처음 누를 때 받는다
      try { d.h1 = await fetchJson(`data/${d.code}.h1.json.gz`); } catch (e) { console.warn(e); d.h1 = {t: []}; }
      if (D !== d || wantTf !== tf) return;
    }
    if (!F && intra(tf)) {   // 5분·30분봉은 서버에서 받고, 1시간·4시간봉은 파일에 없는 오늘 치만 받는다
      const wait = mins(tf) && !d.i5;
      if (wait) $('#msg').textContent = '분봉을 불러오는 중이에요.';
      const got = Minute.load(d, mins(tf)).catch((e) => { console.warn('분봉', e.message); });
      if (wait) await got; else got.then((ok) => { if (ok && D === d && S.tf === tf) reload(); });
      if (D !== d || wantTf !== tf) return;
      if (wait) $('#msg').textContent = '';
      if (mins(tf) && !(d.i5 && d.i5.t.length)) { note('이 종목은 지금 분봉을 받을 수 없어요.'); tf = 'd'; }
    }
    if (!D[tf].t.length) { $('#msg').textContent = ''; tf = 'd'; }
    S.tf = tf; save(KEY + '.set', S);
    B = D[tf]; cross = null; compute(); if (pen.code !== D.code) Object.assign(pen, {code: D.code, tool: '', first: null, sel: -1, live: null, hook: null}); penUI(); home(); panel(); head(); renderList();
    if (F) F.watch(d, tf);
    cmpLoad();
    warm();
  };

  // 장중에 봉이 바뀌었을 때: 지난 구간을 보는 중이면 화면이 밀리지 않게 늘어난 만큼 옮긴다
  const reload = () => {
    if (F) F.flush(D, S.tf);
    B = D[S.tf];
    const end = B.t[B.t.length - 1];
    if (end !== view.end && view.off > 0.5) {
      const i = B.t.lastIndexOf(view.end);
      if (i >= 0) view.off += B.t.length - 1 - i;
    }
    view.end = end;
    compute(); draw();
  };

  // ---------- 글자 ----------
  const day = (t) => { const s = String(t), y = s.slice(0, 4), m = +s.slice(4, 6), d = +s.slice(6, 8), hh = s.slice(8); return `${y}.${m}${d ? '.' + d : ''}${hh.length > 2 ? ` ${hh.slice(0, 2)}:${hh.slice(2)}` : hh ? ` ${+hh}시` : ''}`; };
  /* 종목 메모: 종목마다 한 줄, 이 기기에만(KEY.memo = {코드: 글}). 저장할 때마다 다시 읽어 다른 탭에서 쓴 것을 덮지 않는다 */
  const memoRead = () => { const j = load(KEY + '.memo', null), o = {}; if (j && typeof j === 'object') for (const [c, v] of Object.entries(j)) if (typeof v === 'string' && v.trim()) o[c] = v.slice(0, 60); return o; };
  let memos = memoRead(), memoFor = '';   // memoFor: 지금 쓰고 있는 종목
  const memoLine = (h, code) => { const t = memos[code] || ''; h.querySelector('#memo').hidden = !t; h.querySelector('#memo button').textContent = t; h.querySelector('#memobtn').setAttribute('aria-pressed', !!t); };
  const memoOpen = () => {
    if (!D) return; memoFor = D.code; const e = $('#memoin'); e.value = memos[D.code] || ''; $('#memodel').hidden = !e.value;
    document.body.classList.add('memoing'); e.focus({preventScroll: true}); e.setSelectionRange(e.value.length, e.value.length);
  };
  const memoEnd = (text) => {   // null이면 고치지 않고 닫는다
    const code = memoFor; if (!code) return; memoFor = ''; document.body.classList.remove('memoing'); $('#memoin').blur();
    const t = text === null ? null : text.replace(/\s+/g, ' ').trim();
    if (t !== null && t !== (memos[code] || '')) {
      memos = memoRead(); if (t) memos[code] = t; else delete memos[code];
      try { localStorage.setItem(KEY + '.memo', JSON.stringify(memos)); } catch (e) { note('저장이 막힌 브라우저라 새로고침하면 사라져요.'); }
    }
    if (D) { memoLine($('header'), D.code); renderList(); }
  };
  $('#memobtn').onclick = () => (memoFor ? memoEnd($('#memoin').value) : memoOpen());
  $('#memo button').onclick = memoOpen;
  $('#memoedit').onsubmit = (e) => { e.preventDefault(); memoEnd($('#memoin').value); };
  $('#memodel').onclick = () => memoEnd('');
  for (const b of [$('#memobtn'), $('#memodel'), $('#memook')]) b.addEventListener('mousedown', (e) => e.preventDefault());   // 단추를 눌러도 칸의 초점을 잃지 않게
  $('#memoin').onblur = () => memoEnd($('#memoin').value);
  $('#memoin').onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); memoEnd(null); } };
  addEventListener('storage', (e) => { if (e.key === KEY + '.memo') { memos = memoRead(); if (D) { memoLine($('header'), D.code); renderList(); } } });
  const head = () => {
    const d = D.d, n = d.c.length - 1, p = nowPx(), q = F ? F.prev(D) || p : n ? d.c[n - 1] : p, up = p - q;
    $('#nm').textContent = D.name; $('#code').textContent = F ? D.market : `${D.code} ${D.market}`;
    $('#last').textContent = (F ? '$' : '') + comma(p);
    $('#chg').textContent = `${up > 0 ? '▲' : up < 0 ? '▼' : ''} ${comma(Math.abs(up))} (${pct((p / q - 1) * 100, 2)})`;
    $('#chg').className = up > 0 ? 'up' : up < 0 ? 'dn' : '';
    $('#now').textContent = F ? '24시간 · ' + (F.live() ? '실시간' : '연결 중') : now && now.open ? '장중 ' + now.at : ''; $('#now').classList.toggle('off', !!F && !F.live());
    memoLine($('header'), D.code);
    const isFav = fav.includes(D.code);
    $('#fav').textContent = isFav ? '★' : '☆'; $('#fav').setAttribute('aria-pressed', isFav);
    if (LV && levels !== undefined) { const t = LV.title(levels, D.code, d.t); $('#lv span').textContent = t.main; $('#lv small').textContent = t.date;
      const fl = LV.flowHead(levels, D.code, d.t, flowOf(D.code) ? C.volRatio(d.v, d.t, 0).map(C.times) : []); $('#flow').hidden = $('#flowrow').hidden = !fl; $('#flow').textContent = fl || '';
      const w = LV.trendHead(levels, D.code), e = $('#trend'); e.hidden = $('#trendrow').hidden = !w;
      if (w) { e.textContent = w; e.style.fontSize = ''; const k = e.clientWidth / e.scrollWidth; if (k < 1) e.style.fontSize = Math.max(9, Math.floor(12 * k * 10) / 10) + 'px'; }   // 긴 줄은 글자를 줄여 한 줄에
    }
    summary();
  };
  // 마지막 봉이 아직 안 끝났는지. 장중에 받아 둔 데이터면 현재가가 없어도 안 끝난 것
  const partial = () => {
    if (F || S.tf === 'w' || S.tf === 'm') return true;
    if (now) return now.open;
    const u = D.updated || '', t = D.d.t[D.d.t.length - 1];
    return +u.slice(0, 10).replace(/-/g, '') === t && u.slice(11) < '15:40';
  };
  const nowPx = () => (F ? B : D.d).c[(F ? B : D.d).c.length - 1];
  const summary = () => {
    const p = nowPx(), top = Math.max(p, ...D.m.h), box = $('#sum');
    box.replaceChildren();
    const add = (t, b) => { const e = document.createElement(b ? 'b' : 'span'); e.textContent = t; box.append(e); };
    if (I.fib) {
      const {a, b} = I.fib, r = (b.p - p) / (b.p - a.p) * 100, rise = b.p > a.p;
      if (r < 0) add(rise ? '피보나치 고점 위 · ' : '피보나치 저점 아래 · ');
      else if (r > 100) add(rise ? '상승분을 모두 되돌림 · ' : '하락분을 모두 회복 · ');
      else { add(rise ? '상승분의 ' : '하락분의 '); add(r.toFixed(0) + '%', 1); add(rise ? ' 되돌림 · ' : ' 반등 · '); }
    }
    add('최고가 대비 '); add(pct((p / top - 1) * 100), 1);
    $('#cv').setAttribute('aria-label', `${D.name} 캔들 차트. ${box.textContent}`);
  };
  let legendState = null, fonts = 0;
  const legend = () => {
    const i = cross ? cross.i : B.c.length - 1, prev = i ? B.c[i - 1] : B.o[i], ch = (B.c[i] / prev - 1) * 100;
    const key = [i, W, H, maOn().join(','), css.fg, css.font].join('|');
    if (legendState && legendState.i === I && legendState.key === key) return;
    legendState = {i: I, key};
    const o = $('#ohlc'), m = $('#mas'), used = new Map([[o, 0], [m, 0]]);
    const put = (box, t, col = '') => { const k = used.get(box), e = box.children[k] || box.appendChild(document.createElement('span')); if (e.textContent !== t) e.textContent = t; e.style.color = col; used.set(box, k + 1); };
    put(o, mins(S.tf) ? day(B.t[i]).slice(5) : day(B.t[i]), css.fg); put(o, '시 ' + comma(B.o[i])); put(o, '고 ' + comma(B.h[i])); put(o, '저 ' + comma(B.l[i])); put(o, '종 ' + comma(B.c[i]), css.fg);
    put(o, pct(ch), ch > 0 ? css.up : ch < 0 ? css.dn : '');
    for (const n of maOn()) if (I.ma[n][i] != null) put(m, `${n} ${comma(rnd(I.ma[n][i]))}`, css['ma' + n]);
    // 백만 원대 주가도 한 줄에 들어가게 글자를 줄임
    for (const e of [o, m]) { while (e.children.length > used.get(e)) e.lastChild.remove(); e.style.fontSize = ''; }
    // DOM 갱신을 모두 끝내고 폭을 읽는다.
    const ratios = [o, m].map((e) => e.clientWidth / e.scrollWidth);
    [o, m].forEach((e, i) => { if (ratios[i] < 1) e.style.fontSize = Math.max(9, Math.floor(11.5 * ratios[i] * 10) / 10) + 'px'; });
  };
  const maOn = () => MAS.filter((n) => S.ma[n] && (n !== 5 || S.tf === 'd'));

  // ---------- 비교 ----------
  const cmpOn = () => !!CMP && CMP.shows(S.tf);
  const subsNow = () => (cmpOn() ? S.subs.slice(-1) : S.subs);   // 아래 칸은 둘까지. 비교가 켜지면 보조지표는 마지막에 고른 하나만 보이고, 끄면 돌아온다
  const panes = () => (cmpOn() && H < 360 ? [] : subsNow());   // 좁은 폰이나 눕힌 폰은 보조지표 칸을 비워 캔들을 살린다
  const nameOf = (code) => (list.find((v) => v[0] === code) || [])[1];
  const cmpLoad = () => {
    if (!CMP || !D) return;
    const watch = () => CMP.watch(S.tf, D.code, () => { if (B && view) draw(); });
    CMP.load(S.tf, D.code, grab, (c) => fetchJson(`data/${c}.h1.json.gz`), () => { cmpRow(); draw(); watch(); }); watch();
  };
  const cmpDay = (t, year) => { const p = day(t); return !year && S.tf !== 'm' && p.slice(0, 4) === String(B.t[B.t.length - 1]).slice(0, 4) ? p.slice(5).replace('.', '/') : p.slice(2).replace('.', '/').replace('.', '/'); };

  // ---------- 내 선 ----------
  // 그은 선은 그 기기에만 남는다. pen: 긋는 중의 상태. code가 다른 종목(옆 종목 미리보기)에는 고른 표시를 그리지 않는다
  const PEN = window.Draw, mine = PEN.store(KEY + '.draw'), pen = {on: false, code: '', tool: '', first: null, sel: -1, live: null, hook: null, c: +load(KEY + '.pencol', '0') || 0, magnet: load(KEY + '.magnet', 'on') === 'on'};
  const own = (code) => mine.of(code).map((q, i) => (pen.live && pen.code === code && i === pen.sel ? pen.live : q));
  const spot = (q) => ({x: x(PEN.index(B.t, S.tf, q)), y: Y.y(q.p)}), shape = (q) => ({k: q.k, a: spot(q.a), b: q.b && spot(q.b)});
  const span2 = (q) => {   // 가격 범위의 글자
    const d = q.b.p - q.a.p, n = Math.abs(PEN.index(B.t, S.tf, q.b) - PEN.index(B.t, S.tf, q.a));
    return `${d > 0 ? '+' : d < 0 ? '-' : ''}${comma(Math.abs(d))} (${pct(d / q.a.p * 100)}) · ${n}봉`;
  };

  // ---------- 화면 좌표 ----------
  const cv = $('#cv'), g = cv.getContext('2d');
  let W = 0, H = 0, L = null;
  // 캔버스를 자리 크기에 맞춘다. 바뀌었으면 true
  const size = () => {
    const r = $('#stage').getBoundingClientRect(); if (!r.width || !r.height || (r.width === W && r.height === H && cv.width === Math.round(W * devicePixelRatio))) return false;
    W = r.width; H = r.height; cv.width = Math.round(W * devicePixelRatio); cv.height = Math.round(H * devicePixelRatio); return true;
  };
  const layout = () => {
    g.font = '11px ' + css.font;
    const axis = Math.ceil(g.measureText(comma(Math.max(...B.h.slice(-260)) * 1.05)).width) + 12;
    const time = 20, subs = panes().length + (cmpOn() ? 1 : 0), sh = subs ? Math.max(48, Math.min(120, Math.round((H - time) * (subs === 1 ? 0.22 : 0.18)))) : 0;
    const ch = cmpOn() ? Math.max(sh, Math.min(210, Math.round((H - time) * 0.31) + (W < 480 ? 12 * (CMP.codes().length - 1) : 0))) : 0;   // 비교 칸은 선이 넷까지라 더 높게
    L = {pw: W - axis, axis, mh: H - time - sh * panes().length - ch, sh, ch, time};
    levelLines();
    $('#stage').style.setProperty('--axis', axis + 'px');
  };
  let PAD = 48, lines = [];  // 오른쪽 빈 칸: 피보나치 % 글자 자리. 레벨 라벨이 있으면 그만큼 넓힌다
  const LVFONT = '600 10.5px ';
  const levelLines = () => {
    const s = levels && levels.stocks[I.code];   // D는 종목을 바꾸는 동안 먼저 바뀐다
    const fl = LV ? LV.flowLines(flowOf(I.code), S, I.code === D.code ? nowPx() : B.c[B.c.length - 1]) : [];
    lines = LV ? [...LV.behind([...LV.combine(LV.pick([...LV.shown(s), ...I.h4], lvOn())).map((q) => ({...q, ...LV.style(q)})), ...LV.trendLines(trendOf(I.code), S)], fl), ...fl].map((q) => ({...q, t: `${q.label} ${comma(q.price)}${q.tail || ''}`})) : [];
    g.font = LVFONT + css.font; for (const q of lines) q.w = Math.ceil(g.measureText(q.t).width) + 10;
    PAD = Math.max(48, Math.min(L.pw * (fl.length ? 0.38 : 0.3), Math.max(0, ...lines.filter((q) => !q.bare && !q.year).map((q) => q.w)) + 8));
  };
  const minBw = () => Math.min(2, (L.pw - PAD) / B.c.length);
  const home = () => { layout(); const n = B.c.length, bw = Math.min(9, Math.max(3.1, L.pw / 150)); view = {bw: Math.max(bw, Math.min(9, (L.pw - PAD) / n)), off: 0, ys: 1, yo: 0, end: B.t[n - 1]}; view.home = view.bw; fitFib(); draw(); };
  const x = (i) => L.pw - PAD - (B.c.length - 1 - i - view.off) * view.bw - view.bw / 2;
  const iRaw = (px) => (px - L.pw + PAD + view.bw / 2) / view.bw + B.c.length - 1 - view.off;
  const iAt = (px) => Math.max(0, Math.min(B.c.length - 1, Math.round(iRaw(px))));
  const clamp = () => {
    view.bw = Math.max(minBw(), Math.min(40, view.bw));
    const show = (L.pw - PAD) / view.bw;
    view.off = Math.max(-show * 0.5, Math.min(Math.max(0, B.c.length - Math.min(show, 20)), view.off));
  };
  const zoom = (k, px) => { const i = (px - L.pw + PAD) / view.bw + B.c.length - 1 - view.off; view.bw *= k; clamp(); view.off = (px - L.pw + PAD) / view.bw + B.c.length - 1 - i; clamp(); draw(); };

  // ---------- 그리기 ----------
  // 1시간·4시간봉은 오늘 치를 못 받았어도 현재가 선은 옮긴다
  const lastPx = () => (now && intra(S.tf) ? D.d.c[D.d.c.length - 1] : B.c[B.c.length - 1]);
  let queued = false, dirty = true, details = null;
  const backdrop = document.createElement('canvas'), bg = backdrop.getContext('2d');
  const draw = (overlay = false) => { dirty ||= !overlay; if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; if (B && view) { const full = dirty; dirty = false; paint(full); } }); } };
  let Y = null;
  const fcol = (r) => css['f' + String(r).replace('0.', '')];
  const paint = (full = true) => {
    if (!full && details && backdrop.width === cv.width && backdrop.height === cv.height) {
      g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(backdrop, 0, 0);
      g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); details(); return;
    }
    layout();
    if (fitFib()) summary();
    const {pw, mh, sh} = L, N = B.c.length, log = !!S.log[S.tf];
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    g.fillStyle = css.bg; g.fillRect(0, 0, W, H);
    g.font = '11px ' + css.font; g.textBaseline = 'middle';
    const from = Math.max(0, iAt(-view.bw)), to = iAt(pw + view.bw);
    let lo = Infinity, hi = 0;
    for (let i = from; i <= to; i++) { lo = Math.min(lo, B.l[i]); hi = Math.max(hi, B.h[i]); }
    const last = lastPx(); if (to === B.c.length - 1) { lo = Math.min(lo, last); hi = Math.max(hi, last); }
    if (hi === lo) { hi *= 1.05; lo *= 0.95; }
    const f = log ? Math.log : (v) => v, inv = log ? Math.exp : (v) => v;
    const top = 60, bot = mh - (S.on.vol ? mh * 0.14 : 14), a = f(lo), b = f(hi);
    // 가격축을 끌면 ys배로 늘리고, 늘리거나 줄인 동안은 차트를 위아래로도 옮긴다(yo)
    const mid = (top + bot) / 2, lim = (bot - top) / 2 * Math.max(1, view.ys);
    view.yo = view.ys === 1 ? 0 : Math.max(-lim, Math.min(lim, view.yo));
    const y = (p) => mid + (bot - (f(p) - a) / (b - a) * (bot - top) - mid) * view.ys + view.yo;
    Y = {y, p: (py) => inv(a + (bot - ((py - view.yo - mid) / view.ys + mid)) / (bot - top) * (b - a))};
    const vlo = Y.p(mh), vhi = Y.p(0);
    const line = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
    const clip = (y0, h) => { g.save(); g.beginPath(); g.rect(0, y0, pw, h); g.clip(); };

    // 눈금
    const ticks = [];
    if (log && vhi / Math.max(vlo, 1e-9) > 5) { for (let e = Math.floor(Math.log10(Math.max(vlo, 1e-6))); e <= Math.log10(vhi); e++) for (const m of [1, 2, 5]) ticks.push(m * 10 ** e); }
    else { const raw = (vhi - Math.max(vlo, 0)) / Math.max(3, mh / 62), e = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 5, 10].find((m) => m * e >= raw) * e; for (let v = Math.max(st, Math.ceil(vlo / st) * st); v < vhi; v += st) ticks.push(v); }
    g.strokeStyle = css.grid; g.lineWidth = 1;
    for (const v of ticks) { const yy = Math.round(y(v)) + 0.5; if (yy > 4 && yy < mh - 4) line(0, yy, pw, yy); }

    // 날짜
    const key = (i) => { const s = String(B.t[i]), p = i ? String(B.t[i - 1]) : ''; return s.slice(0, 4) !== p.slice(0, 4) ? 3 : s.slice(4, 6) !== p.slice(4, 6) ? 2 : s.slice(6, 8) !== p.slice(6, 8) ? 1 : 0; };
    const used = [], base = H - L.time / 2;
    g.textAlign = 'center';
    for (const lv of [3, 2, 1]) {
      if (lv === 1 && (S.tf === 'm' || (view.bw < 6 && !intra(S.tf)))) continue;
      for (let i = Math.max(1, from); i <= to; i++) {
        const px = x(i);
        if (key(i) !== lv || px < 16 || px > pw - 16 || used.some((u) => Math.abs(u - px) < 44)) continue;
        used.push(px);
        const s = String(B.t[i]);
        g.strokeStyle = css.grid; line(Math.round(px) + 0.5, 0, Math.round(px) + 0.5, H - L.time);
        g.fillStyle = css.mut; g.fillText(lv === 3 ? s.slice(0, 4) : lv === 2 ? +s.slice(4, 6) + '월' : +s.slice(6, 8) + '일', px, base);
      }
    }
    if (mins(S.tf)) {   // 넓게 벌리면 시각도
      const gap = view.bw * {i1: 60, i5: 12, i30: 2}[S.tf], st = (F ? [1, 2, 3, 6, 12] : [1, 2, 3]).find((n) => gap * n >= 50), h0 = F ? 0 : 9;
      for (let i = Math.max(1, from); st && i <= to; i++) {
        const m = B.t[i] % 10000, h = m / 100, px = x(i);
        if (m % 100 || h <= h0 || (h - h0) % st || px < 16 || px > pw - 16 || used.some((u) => Math.abs(u - px) < 40)) continue;
        used.push(px); g.fillStyle = css.mut; g.globalAlpha = 0.7; g.fillText(h + '시', px, base); g.globalAlpha = 1;
      }
    }

    clip(0, mh);
    const tags = [], vps = [];
    // 매물대
    const V = S.on.vp && C.profile(B, from, to);
    if (V) {
      g.fillStyle = css.vp;
      V.v.forEach((v, k) => { const w = v / V.max * pw * 0.28, y1 = y(V.at(k + 1)); g.globalAlpha = k >= V.l && k <= V.h ? 0.24 : 0.09; g.fillRect(pw - w, y1, w, y(V.at(k)) - y1); });
      g.globalAlpha = 1; g.strokeStyle = css.vp;
      for (const [name, v] of [['VAH', V.vah], ['POC', V.poc], ['VAL', V.val]]) { const yy = Math.round(y(v)) + 0.5, poc = name === 'POC'; g.lineWidth = poc ? 1.8 : 1.2; g.setLineDash(poc ? [] : [6, 4]); line(0, yy, pw, yy); vps.push({name, v, y: yy}); }
      g.setLineDash([]); g.lineWidth = 1;
    }
    // FVG와 오더블록: 테두리와 이름은 캔들 위에 다시 그린다
    const zones = [];
    const zone = (name, x0, y1, y2, col, a, dash, x1 = pw) => {
      if (x1 <= 0) return;
      const h = Math.max(3, y2 - y1);
      g.globalAlpha = a; g.fillStyle = col; g.fillRect(x0, y1, x1 - x0, h); g.globalAlpha = 1;
      zones.push({name, x0, x1, y1, h, col, dash});
    };
    if (S.on.ob) for (const q of I.ob) {
      const col = q.up ? css.obu : css.obd;
      zone('OB', Math.max(0, x(q.i) - view.bw / 2), y(q.hi), y(q.lo), col, 0.16, [5, 3]);
      tags.push({y: y(q.up ? q.hi : q.lo), t: comma(q.up ? q.hi : q.lo), col, w: 2});
    }
    // FVG
    if (S.on.fvg) for (const q of I.fvg) {
      const x0 = Math.max(0, x(q.i)), y1 = y(q.hi), y2 = y(q.lo), col = q.up ? css.up : css.dn;
      zone('FVG', x0, y1, y2, col, 0.24, [], Math.min(pw, x(q.i) + Math.max(44, FVG_LEN * view.bw)));
      tags.push({y: y(q.up ? q.hi : q.lo), t: comma(q.up ? q.hi : q.lo), col, w: 1});   // 현재가에서 가까운 쪽 끝
    }
    // 거래량
    const bodyW = Math.max(1, Math.min(view.bw * 0.72, view.bw - 1)), thin = view.bw < 2.4;
    const hot = (i) => S.on.vc && I.vr[i] >= HOT;
    let volTop = 0;
    if (S.on.vol) {
      let mv = 0; for (let i = from; i <= to; i++) mv = Math.max(mv, B.v[i]);
      volTop = mv;
      g.globalAlpha = 0.3;
      if (mv) for (let i = from; i <= to; i++) { const h = B.v[i] / mv * mh * 0.12; g.fillStyle = B.c[i] >= B.o[i] ? css.up : css.dn; g.globalAlpha = hot(i) ? 0.65 : 0.3; g.fillRect(x(i) - bodyW / 2, mh - h, bodyW, h); }
      g.globalAlpha = 1;
    }
    // 피보나치
    const fb = S.on.fib && I.fib, fibs = [], fk = lines.some((q) => q.flow) ? 0.4 : 1;   // 흐름이 있으면 돌파선·지지가 먼저 보이게 흐리게
    if (fb) {
      const x0 = Math.min(x(fb.a.i), x(fb.b.i)), P = (r) => fb.b.p + (fb.a.p - fb.b.p) * r;
      // 단계 사이를 옅게 칠한다. 50~61.8%만 조금 진하게. FVG·오더블록을 켜면 색이 섞이므로 절반만
      const weak = S.on.fvg || S.on.ob ? 0.45 : 1;
      C.LEVELS.slice(1).forEach((r, k) => {
        const s = C.LEVELS[k]; if (P(r) <= 0 || P(s) <= 0) return;
        const y1 = y(P(r)), y2 = y(P(s)); g.fillStyle = fcol(r); g.globalAlpha = (r === 0.618 ? 0.17 : 0.06) * weak * fk; g.fillRect(x0, Math.min(y1, y2), pw - x0, Math.abs(y1 - y2));
      });
      for (const r of C.LEVELS) {
        const v = P(r); if (v <= 0) continue;
        const major = r > 0.3 && r < 0.7, yy = y(v);
        g.strokeStyle = fcol(r); g.globalAlpha = (major ? 1 : 0.8) * fk; g.setLineDash(major ? [] : [4, 3]); g.lineWidth = major ? 1.4 : 1;
        line(x0, Math.round(yy) + 0.5, pw, Math.round(yy) + 0.5);
        if (x0 > 0) { g.globalAlpha = 0.3 * fk; line(0, Math.round(yy) + 0.5, x0, Math.round(yy) + 0.5); }  // 왼쪽 글자까지 이어 주는 옅은 선
        fibs.push({y: yy, r, major, v});
      }
      g.setLineDash([]); g.globalAlpha = 1;
    }
    // 이어지는 추세: 시작한 날부터 오늘까지 옅은 바탕
    const span = LV && S.trend ? LV.trendSpan(B.t, S.tf, trendOf(I.code)) : {from: -1, at: -1};
    if (span.from >= 0) { const a = Math.max(0, x(span.from) - view.bw / 2), b = Math.min(pw, x(N - 1) + view.bw / 2); if (b > a) { g.fillStyle = '#66789a'; g.globalAlpha = 0.1; g.fillRect(a, 0, b - a, mh); g.globalAlpha = 1; } }
    // 스크리너 레벨
    const drawn = lines.map((q) => ({...q, y: y(q.price)})).filter((q) => q.y >= 0 && q.y <= mh).sort((p, q) => p.y - q.y);
    const lx = Math.max(0, pw * 0.7 - PAD);   // 피보나치 글자와 지난 봉을 덜 가리게 오른쪽에만 긋는다
    for (const q of drawn) if (q.band) { const y1 = y(q.price * (1 + q.band)), y2 = y(q.price * (1 - q.band)); g.fillStyle = q.color; g.globalAlpha = 0.2; g.fillRect(0, y1, pw, y2 - y1); }
    for (const q of drawn) if (q.width) { g.globalAlpha = q.faint ? 0.35 : 1; g.strokeStyle = q.color; g.lineWidth = q.width; g.setLineDash(q.dash); line(q.flow ? 0 : lx, Math.round(q.y) + 0.5, pw, Math.round(q.y) + 0.5); }
    g.setLineDash([]); g.lineWidth = g.globalAlpha = 1;
    const wall = lines.find((q) => q.year && y(q.price) < 0);   // 1년 최고가가 화면 위로 벗어났으면 범위를 늘리지 않고 글자만
    const lvs = drawn.filter((q) => !q.bare);   // 여기부터는 이름표가 있는 것만
    // 캔들
    const hollow = document.documentElement.dataset.theme === 'light';
    for (let i = from; i <= to; i++) {
      const px = x(i), up = B.c[i] > B.o[i] || (B.c[i] === B.o[i] && (!i || B.c[i] >= B.c[i - 1]));
      const col = up ? css.up : css.dn, big = hot(i), lit = up ? css.uph : css.dnh;
      g.fillStyle = thin && big && !hollow ? lit : col;
      g.fillRect(thin ? px - Math.max(0.5, view.bw * 0.35) : Math.round(px) - 0.5, y(B.h[i]), thin ? Math.max(1, view.bw * 0.7) : 1, Math.max(1, y(B.l[i]) - y(B.h[i])));
      if (!thin) { const y1 = y(Math.max(B.o[i], B.c[i])), y2 = y(Math.min(B.o[i], B.c[i])); const h = Math.max(1, y2 - y1);
        const w = big ? Math.max(bodyW, 3) : bodyW, e = w < 5 ? 0.7 : 1.2;   // 강조 봉: 테두리는 원래 색, 안은 야간엔 밝게 주간엔 비움
        g.fillRect(px - w / 2, y1, w, h);
        if (big && h > 2.5) { g.fillStyle = lit; g.fillRect(px - w / 2 + e, y1 + e, w - 2 * e, h - 2 * e); }
      }
    }
    // 이평선
    const path = (arr, yy) => { g.beginPath(); let on = false; for (let i = Math.max(0, from - 1); i <= to; i++) { if (arr[i] == null) { on = false; continue; } if (on) g.lineTo(x(i), yy(arr[i])); else { g.moveTo(x(i), yy(arr[i])); on = true; } } g.stroke(); };
    g.lineJoin = 'round';
    for (const n of maOn()) { g.strokeStyle = css['ma' + n]; g.lineWidth = n === 200 ? 2.2 : n === 50 ? 1.6 : 1.2; g.globalAlpha = n < 20 ? 0.85 : 1; path(I.ma[n], (v) => (v > 0 ? y(v) : mh)); }
    g.globalAlpha = 1;
    // 추세가 시작한 날은 빈 동그라미(매수 표시처럼 보이지 않게). 이평선에 가리지 않게 나중에 그린다
    if (span.at >= from && span.at <= to) { g.beginPath(); g.arc(x(span.at), Math.min(y(B.l[span.at]) + 10, mh - 5), 3.5, 0, 7); g.fillStyle = css.bg; g.fill(); g.strokeStyle = '#66789a'; g.lineWidth = 1.8; g.stroke(); g.lineWidth = 1; }
    // 지그재그
    if (S.on.zz && I.z.length > 1) {
      const Z = I.z, n = Z.length;
      for (const [col, w] of [[css.bg, 5.5], [css.zz, 2.6]]) {   // 바탕색 테를 먼저 둘러 캔들 위에서도 보이게
        g.strokeStyle = col; g.lineWidth = w; g.globalAlpha = col === css.bg ? 0.75 : 1;
        g.beginPath(); Z.slice(0, n - 1).forEach((q, k) => (k ? g.lineTo(x(q.i), y(q.p)) : g.moveTo(x(q.i), y(q.p)))); g.stroke();
        g.setLineDash([7, 4]); line(x(Z[n - 2].i), y(Z[n - 2].p), x(Z[n - 1].i), y(Z[n - 1].p)); g.setLineDash([]);
      }
      g.fillStyle = css.zz; for (const q of Z) { g.beginPath(); g.arc(x(q.i), y(q.p), 3.2, 0, 7); g.fill(); }
      g.lineWidth = 1;
    }
    // 내 선
    const drawnBy = own(I.code).map((q, i) => ({...shape(q), q, col: css['p' + ((q.c | 0) % PEN.COLORS + 1)], on: pen.on && pen.code === I.code && pen.sel === i})), said = [];
    for (const s of drawnBy) {
      const {k, a, b} = s; if (k === 'r') s.col = s.q.b.p >= s.q.a.p ? css.up : css.dn;
      g.strokeStyle = g.fillStyle = s.col; g.lineWidth = s.on ? 2.6 : 1.8;
      if (k === 'h') line(0, Math.round(a.y) + 0.5, pw, Math.round(a.y) + 0.5);
      else if (k === 't') { const [m, n] = PEN.ray(a, b, pw); line(m.x, m.y, n.x, n.y); }
      else {
        const x0 = Math.min(a.x, b.x), w = Math.max(view.bw, Math.abs(a.x - b.x)), y0 = Math.min(a.y, b.y), h = Math.abs(a.y - b.y);
        g.globalAlpha = 0.13; g.fillRect(x0, y0, w, h); g.globalAlpha = 1;
        if (k === 'b') { g.lineWidth = s.on ? 2.2 : 1.4; g.strokeRect(x0, y0, w, h); }
        else {
          g.lineWidth = s.on ? 2.2 : 1.4; line(x0, y0, x0 + w, y0); line(x0, y0 + h, x0 + w, y0 + h);
          const mx = x0 + w / 2, d = b.y < a.y ? 1 : -1; if (h > 8) { line(mx, a.y, mx, b.y); g.beginPath(); g.moveTo(mx - 4, b.y + d * 5); g.lineTo(mx, b.y); g.lineTo(mx + 4, b.y + d * 5); g.stroke(); }
          g.font = '600 11px ' + css.font; const t = span2(s.q), tw = g.measureText(t).width; if (x0 + w > 0 && x0 < pw) said.push({t, w: tw, col: s.col, x: Math.max(tw / 2 + 6, Math.min(pw - tw / 2 - 6, mx)), ys: [b.y - d * 11, b.y + d * 11, (a.y + b.y) / 2, a.y - d * 11, a.y + d * 11].map((v) => Math.max(10, Math.min(mh - 10, v)))});
        }
      }
    }
    g.lineWidth = 1;
    g.textAlign = 'right'; g.font = '700 10px ' + css.font;
    const names = [], fibw = 118, put = LV ? LV.spread(lvs.map((q) => q.y), 16, 52, mh - 9) : [];   // put: 레벨 라벨 자리
    // 가격 범위의 글자는 레벨 이름표를 덮지 않는 자리로. 위아래에 없으면 이름표 왼쪽으로
    for (const q of said) {
      const over = (px, v) => lvs.map((r, k) => ({x: pw - r.w - 5, y: put[k]})).filter((r) => px + q.w / 2 + 6 > r.x && Math.abs(v - r.y) < 17), yy = q.ys.find((v) => !over(q.x, v).length);
      q.y = yy ?? q.ys[0]; if (yy === undefined) q.x = Math.max(q.w / 2 + 6, Math.min(...over(q.x, q.y).map((r) => r.x)) - q.w / 2 - 6);
    }
    // 이름이 비켜야 하는 곳: 위쪽 단추, 레벨 라벨, 피보나치 글자, 먼저 쓴 이름. 구간 안에서 자리를 찾고 없으면 테두리만 남긴다
    const taken = [{x0: pw - 14 - (zones.length ? $('.tools').offsetWidth : 0), x1: pw, y0: 0, y1: 48}, ...lvs.map((q, k) => ({x0: pw - q.w - 5, x1: pw, y0: put[k] - 8, y1: put[k] + 8})), ...fibs.map((q) => ({x0: 0, x1: fibw, y0: q.y - 7, y1: q.y + 7})), ...said.map((q) => ({x0: q.x - q.w / 2 - 5, x1: q.x + q.w / 2 + 5, y0: q.y - 8, y1: q.y + 8}))];
    // FVG·오더블록 테두리와 이름
    const word = (t, px, py, col) => { const w = g.measureText(t).width; g.fillStyle = css.bg; g.globalAlpha = 0.85; g.fillRect(px - w - 3, py - 6, w + 6, 12); g.globalAlpha = 1; g.fillStyle = col; g.fillText(t, px, py + 0.5); };
    // MACD가 시그널을 넘은 봉: 위로는 봉 아래 ▲, 아래로는 봉 위 ▼. 사고팔라는 표시가 아니라 교차한 자리다. 안 끝난 봉은 바뀔 수 있어 흐리게
    if (S.on.mx) for (const q of I.crosses) {
      if (q.i < from || q.i > to) continue;
      const s = q.up ? 1 : -1, px = x(q.i), py = y(q.up ? B.l[q.i] : B.h[q.i]) + s * 4, z = Math.max(3.5, Math.min(5, view.bw * 0.7)); if (py < 0 || py > mh) continue;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px - z, py + s * z * 1.7); g.lineTo(px + z, py + s * z * 1.7); g.closePath();
      g.globalAlpha = q.i === N - 1 && partial() ? 0.45 : 1; g.lineJoin = 'round'; g.lineWidth = 3.5; g.strokeStyle = css.bg; g.stroke(); g.fillStyle = q.up ? css.up : css.dn; g.fill(); g.globalAlpha = 1;
      taken.push({x0: px - z - 1, x1: px + z + 1, y0: Math.min(py, py + s * z * 1.7), y1: Math.max(py, py + s * z * 1.7)});
    }
    // 고점·저점 이름. BOS·CHoCH와 같은 작은 파동으로 본다. 마지막 점은 아직 확정 전이라 물음표를 붙인다
    if (S.on.sw) for (const q of I.swings) {
      if (q.i < from || q.i > to) continue;
      const t = q.t + (q.ok ? '' : '?'), w = g.measureText(t).width, px = Math.max(w / 2 + 3, Math.min(pw - w / 2 - 3, x(q.i))), s = q.top ? -1 : 1;
      const yy = [13, 24, 35].map((v) => y(q.p) + s * v).find((v) => v > 7 && v < mh - 7 && !taken.some((m) => px - w / 2 - 3 < m.x1 && px + w / 2 + 3 > m.x0 && v - 6 < m.y1 && v + 6 > m.y0));
      if (yy === undefined) continue;
      taken.push({x0: px - w / 2 - 3, x1: px + w / 2 + 3, y0: yy - 6, y1: yy + 6}); word(t, px + w / 2, yy, q.t === 'EQ' ? css.mut : q.t[0] === 'H' ? css.up : css.dn);
    }
    for (const q of zones) {
      if (q.y1 > mh || q.y1 + q.h < 0) continue;
      g.strokeStyle = q.col; g.lineWidth = 1.2; g.globalAlpha = 0.9; g.setLineDash(q.dash);
      line(q.x0, q.y1, q.x1, q.y1); line(q.x0, q.y1 + q.h, q.x1, q.y1 + q.h); g.setLineDash([]); g.globalAlpha = 1;
      if (q.x1 < 34) continue;
      const w = g.measureText(q.name).width, y0 = Math.max(0, q.y1), y9 = Math.min(mh, q.y1 + q.h), ys = [(y0 + y9) / 2, y0 + 7, y9 - 7, y0 - 8, y9 + 8].filter((v) => v > 7 && v < mh - 7);
      if (names.some((m) => m.n === q.name && Math.abs(m.y - ys[0]) < 14 && Math.abs(m.x - q.x1) < 32)) continue;   // 붙은 구간은 이름을 한 번만
      const xs = [q.x1 - 6, ...taken.map((t) => t.x0 - 6).filter((v) => v < q.x1 - 6 && v - w > q.x0).sort((m, n) => n - m)];
      let at = null;
      for (const px of xs) { const yy = ys.find((v) => !taken.some((t) => px - w - 3 < t.x1 && px + 3 > t.x0 && v - 6 < t.y1 && v + 6 > t.y0)); if (yy !== undefined) { at = [px, yy]; break; } }
      if (!at) continue;
      names.push({n: q.name, x: q.x1, y: at[1]}); taken.push({x0: at[0] - w - 3, x1: at[0] + 3, y0: at[1] - 6, y1: at[1] + 6}); word(q.name, ...at, q.col);
    }
    // BOS·CHoCH: 깨진 고점·저점에서 깬 봉까지
    if (S.on.bos) {
      g.textAlign = 'right';
      for (const e of [...I.ev].reverse()) {
        const x1 = x(e.from), x2 = x(e.i), yy = Math.round(y(e.p)) + 0.5, col = e.up ? css.up : css.dn;
        if (x2 < 0 || x1 > pw || yy < 0 || yy > mh) continue;
        g.strokeStyle = col; g.lineWidth = e.turn ? 2 : 1.3; g.setLineDash(e.turn ? [] : [4, 3]); line(x1, yy, x2, yy); g.setLineDash([]);
        const t = e.turn ? 'CHoCH' : 'BOS', w = g.measureText(t).width, c = Math.min(pw - 4, Math.max(w + 4, (x1 + x2 + w) / 2)), ty = yy + (e.up ? -9 : 9);
        if (taken.some((m) => m.y0 - 6 < ty && ty < m.y1 + 6 && m.x0 - 3 < c && c - w - 3 < m.x1)) continue;
        taken.push({x0: c - w - 3, x1: c + 3, y0: ty - 6, y1: ty + 6}); word(t, c, ty, col);
      }
    }
    g.lineWidth = 1; g.font = '11px ' + css.font;
    // 피보나치 손잡이, 왼쪽에 %와 가격
    if (fb) {
      g.textAlign = 'left'; const done = [];
      for (const q of [...fibs].sort((p, r) => r.major - p.major)) {
        if (q.y < 8 || q.y > mh - 6 || done.some((d) => Math.abs(d - q.y) < 13)) continue;
        done.push(q.y); g.font = (q.major ? '600 ' : '') + '10.5px ' + css.font;
        const t = `${(q.r * 100).toFixed(1).replace('.0', '')}%  ${comma(rnd(q.v))}`;
        const tw = g.measureText(t).width;
        let tx = 7;      // 손잡이가 글자를 가리면 손잡이 오른쪽으로 비킨다
        for (const z of [fb.a, fb.b].sort((p, r) => p.i - r.i)) { const hx = x(z.i); if (Math.abs(y(z.p) - q.y) < 13 && hx > tx - 10 && hx < tx + tw + 10) tx = hx + 11; }
        g.fillStyle = css.bg; g.globalAlpha = 0.85; g.fillRect(tx - 4, q.y - 7, tw + 8, 14); g.globalAlpha = 1;
        g.fillStyle = fcol(q.r); g.fillText(t, tx, q.y + 0.5);
      }
      for (const q of [fb.a, fb.b]) { g.beginPath(); g.arc(x(q.i), y(q.p), drag && drag.h === q ? 9 : 5.5, 0, 7); g.fillStyle = css.panel; g.fill(); g.lineWidth = 2; g.strokeStyle = css.fg; g.stroke(); }
      g.font = '11px ' + css.font;
    }
    // POC·VAH·VAL 이름은 오른쪽 빈 칸에, 붙으면 아래로 민다
    let vy = 0; g.textAlign = 'right'; g.font = '600 10.5px ' + css.font;
    for (const q of vps) { const yy = Math.max(q.y - 7, vy + 12); vy = yy; const w = g.measureText(q.name).width; g.fillStyle = css.bg; g.globalAlpha = 0.8; g.fillRect(pw - w - 7, yy - 6, w + 5, 12); g.globalAlpha = 1; g.fillStyle = css.vp; g.fillText(q.name, pw - 4, yy); }
    // 레벨 라벨: 선 오른쪽 끝. 겹치면 위아래로 밀고 제자리와 선으로 잇는다. 위쪽 단추 자리는 비운다
    g.font = LVFONT + css.font; g.textAlign = 'left'; g.lineWidth = 1;
    lvs.forEach((q, k) => { const x0 = pw - q.w - 3; g.strokeStyle = q.color; if (Math.abs(put[k] - q.y) > 1) line(x0 - 10, q.y, x0, put[k]); });
    lvs.forEach((q, k) => {
      g.globalAlpha = q.faint ? 0.5 : 1;
      const yy = put[k], x0 = pw - q.w - 3;
      g.strokeStyle = q.color;
      g.fillStyle = q.fill ? q.color : css.panel; g.fillRect(x0, yy - 7.5, q.w, 15);
      g.strokeRect(Math.round(x0) + 0.5, Math.round(yy - 7.5) + 0.5, q.w - 1, 14);
      g.fillStyle = q.fill ? '#fff' : q.dim ? css.mut : css.fg; g.fillText(q.t, x0 + 5, yy + 0.5);
    });
    g.globalAlpha = 1;
    if (wall) { const t = '↑ ' + wall.t; g.font = LVFONT + css.font; g.textAlign = 'left'; const w = g.measureText(t).width; g.fillStyle = css.bg; g.globalAlpha = 0.85; g.fillRect(4, 6, w + 8, 15); g.globalAlpha = 1; g.fillStyle = wall.color; g.fillText(t, 8, 14); }
    // 가격 범위의 글자와 고른 선의 손잡이
    g.font = '600 11px ' + css.font; g.textAlign = 'center';
    for (const q of said) { g.fillStyle = q.col; g.fillRect(q.x - q.w / 2 - 5, q.y - 8, q.w + 10, 16); g.fillStyle = '#fff'; g.fillText(q.t, q.x, q.y + 0.5); }
    for (const s of drawnBy) if (s.on) for (const q of s.k === 'h' ? [s.a.x >= 0 && s.a.x <= pw ? s.a : {x: pw / 2, y: s.a.y}] : [s.a, s.b]) { g.beginPath(); g.arc(q.x, q.y, 6.5, 0, 7); g.fillStyle = css.panel; g.fill(); g.lineWidth = 2.4; g.strokeStyle = s.col; g.stroke(); }
    if (pen.on && pen.hook && pen.code === I.code) {   // 자석이 붙은 자리
      const q = spot(pen.hook.t), up = /고|시/.test(pen.hook.name), w = g.measureText(pen.hook.name).width + 10, hx = Math.max(w / 2 + 2, Math.min(pw - w / 2 - 2, q.x)), hy = Math.max(10, Math.min(mh - 10, q.y + (up ? -20 : 20)));
      g.strokeStyle = css.fg; g.lineWidth = 1.6; g.beginPath(); g.arc(q.x, q.y, 9.5, 0, 7); g.stroke(); g.fillStyle = css.fg; g.fillRect(hx - w / 2, hy - 8, w, 16); g.fillStyle = css.bg; g.fillText(pen.hook.name, hx, hy + 0.5);
    }
    g.lineWidth = 1; g.textAlign = 'left';
    // 캔들·선·라벨까지 보관한다. 십자선은 아래의 변하는 부분만 다시 그린다.
    if (backdrop.width !== cv.width || backdrop.height !== cv.height) { backdrop.width = cv.width; backdrop.height = cv.height; }
    bg.clearRect(0, 0, backdrop.width, backdrop.height); bg.drawImage(cv, 0, 0);
    const fixedTaken = taken.slice(), volPeaks = S.on.vol ? C.volPeaks(I.vr, from, to) : [];
    details = () => {
      const taken = fixedTaken.slice();
      g.font = '11px ' + css.font; g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineWidth = 1; g.globalAlpha = 1;
      clip(0, mh);
      // 거래량: 짚은 봉(없으면 마지막 봉)이 평소의 몇 배인지, 3배 넘은 봉에는 막대 위에 숫자. 글자 줄은 가장 높은 막대의 숫자보다 위에 둔다
      if (S.on.vol && volTop > 0) {
        if (fb) for (const q of [fb.a, fb.b]) { const hx = x(q.i), hy = y(q.p); taken.push({x0: hx - 8, x1: hx + 8, y0: hy - 8, y1: hy + 8}); }   // 피보나치 손잡이를 가리지 않게
        const i = cross ? cross.i : N - 1, t = C.volWord(B.v[i], I.vr[i], i === N - 1 && partial()), free = (r) => !taken.some((q) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0);
        g.font = '11px ' + css.font; g.textAlign = 'left';
        const base = mh - mh * 0.12 - 19, short = t.replace(/ \S+ · /, ' '), fit = (t) => {   // 자리가 없으면 한 줄씩 위로, 그래도 없으면 짧게
          const w = g.measureText(t).width, spots = [7, fibw + 6, ...taken.map((q) => q.x1 + 5).sort((m, n) => m - n)].filter((v) => v >= 7 && v + w < pw - 4);
          const p = [0, 13, 26, 39].flatMap((d) => spots.map((v) => [v, base - d])).find(([v, h]) => free({x0: v - 3, x1: v + w + 3, y0: h - 6, y1: h + 6})); return p && [t, w, ...p];
        };
        const [say, w, at, yy] = fit(t) || fit(short) || [t, g.measureText(t).width, 7, base];
        g.fillStyle = css.bg; g.globalAlpha = 0.85; g.fillRect(at - 3, yy - 6, w + 6, 12); g.globalAlpha = 1; g.fillStyle = css.mut; g.fillText(say, at, yy + 0.5); taken.push({x0: at - 3, x1: at + w + 3, y0: yy - 6, y1: yy + 6});
        g.font = '600 10px ' + css.font; g.textAlign = 'center';
        for (const k of volPeaks) {
          const s = C.times(I.vr[k]), hw = g.measureText(s).width / 2, px = Math.max(hw + 2, x(k)), r = {x0: px - hw - 2, x1: px + hw + 2, y0: 0, y1: 0}; r.y1 = mh - B.v[k] / volTop * mh * 0.12 - 1; r.y0 = r.y1 - 11;
          if (r.x1 > pw || !free(r)) continue;
          taken.push(r); g.fillStyle = css.bg; g.globalAlpha = 0.8; g.fillRect(r.x0, r.y0, r.x1 - r.x0, 11); g.globalAlpha = 1; g.fillStyle = B.c[k] >= B.o[k] ? css.up : css.dn; g.fillText(s, px, r.y0 + 6);
        }
        g.textAlign = 'left';
      }
      g.font = '11px ' + css.font;
      if (pen.first && pen.code === I.code) {   // 첫 점을 찍은 뒤. 마우스면 둘째 점까지 미리 이어 본다
        const a = spot(pen.first); g.strokeStyle = g.fillStyle = css['p' + (pen.c + 1)];
        if (cross && cross.y < mh) { g.setLineDash([4, 3]); g.lineWidth = 1.5; if (pen.tool === 't') line(a.x, a.y, x(cross.i), cross.y); else g.strokeRect(a.x, a.y, x(cross.i) - a.x, cross.y - a.y); g.setLineDash([]); g.lineWidth = 1; }
        g.beginPath(); g.arc(a.x, a.y, 5, 0, 7); g.fill();
      }
      g.restore();

      // 오른쪽 가격: 현재가 > 이평선·매물대 > FVG > 눈금 순으로 자리 차지
      const ly = y(last), lab = [];
      const free = (yy) => yy > 7 && yy < mh - 5 && lab.every((v) => Math.abs(v - yy) >= 13);
      g.strokeStyle = css.line; line(pw + 0.5, 0, pw + 0.5, H); g.textAlign = 'left';
      const dn = D.d.c.length, upDay = now && intra(S.tf) ? dn < 2 || last >= D.d.c[dn - 2] : N < 2 || last >= B.c[N - 2];
      if (ly > 0 && ly < mh) {
        g.strokeStyle = upDay ? css.up : css.dn; g.globalAlpha = 0.6; g.setLineDash([2, 3]); line(0, Math.round(ly) + 0.5, pw, Math.round(ly) + 0.5); g.setLineDash([]); g.globalAlpha = 1;
        g.fillStyle = upDay ? css.up : css.dn; g.fillRect(pw + 1, ly - 9, L.axis, 18); g.fillStyle = '#fff'; g.font = '600 11px ' + css.font; g.fillText(comma(last), pw + 6, ly); g.font = '11px ' + css.font; lab.push(ly);
      }
      // 이평선과 POC·VAH·VAL 값: 선과 같은 색. 서로 붙으면 위아래로 밀고 제자리와 짧은 선으로 잇는다
      const ml = [...maOn().map((n) => ({col: css['ma' + n], v: I.ma[n][N - 1]})), ...vps.map((q) => ({col: css.vp, v: q.v})), ...drawnBy.filter((s) => s.k === 'h').map((s) => ({col: s.col, v: s.q.a.p}))].filter((q) => q.v > 0 && y(q.v) > 4 && y(q.v) < mh - 4).map((q) => ({...q, y0: y(q.v), y: y(q.v)})).sort((p, q) => p.y - q.y);
      const seen = lab.length > 0, hiSide = seen ? ml.filter((q) => q.y0 <= ly).reverse() : [], loSide = seen ? ml.filter((q) => q.y0 > ly) : ml;
      let edge = ly - 16; for (const q of hiSide) { q.y = Math.min(q.y, edge); edge = q.y - 13; }
      edge = seen ? ly + 16 : 8; for (const q of loSide) { q.y = Math.max(q.y, edge); edge = q.y + 13; }
      for (const q of ml) {
        if (q.y < 6 || q.y > mh - 5) continue;
        lab.push(q.y); g.strokeStyle = g.fillStyle = q.col; g.lineWidth = 1.5; line(pw + 1, q.y0, pw + 5, q.y);
        g.font = '600 11px ' + css.font; g.fillText(comma(rnd(q.v)), pw + 6, q.y);
      }
      g.lineWidth = 1;
      for (const q of tags.sort((p, r) => r.w - p.w)) if (free(q.y)) { lab.push(q.y); g.fillStyle = q.col; g.font = (q.w === 3 ? '600 ' : '') + '11px ' + css.font; g.fillText(q.t, pw + 6, q.y); }
      g.font = '11px ' + css.font; g.fillStyle = css.mut; g.globalAlpha = 0.65;
      for (const v of ticks) { const yy = y(v); if (free(yy) && g.measureText(comma(v)).width < L.axis - 5) { lab.push(yy); g.fillText(comma(v), pw + 6, yy); } }
      g.globalAlpha = 1;

      // 아래 칸
      const ci = cross ? cross.i : N - 1;
      if (L.ch) CMP.paint({g, css, x, B, I, D, tf: S.tf, log, from: Math.min(N - 1, Math.max(0, Math.ceil(iRaw(0)))), to: Math.max(0, Math.min(N - 1, Math.floor(iRaw(pw)))), cross, y0: mh, h: L.ch, W, pw, name: nameOf, short: cmpDay});
      panes().forEach((k, s) => {
        const y0 = mh + L.ch + s * sh, t0 = y0 + 18, b0 = y0 + sh - 5;
        g.strokeStyle = css.line; g.lineWidth = 1; line(0, y0 + 0.5, W, y0 + 0.5);
        let mn, mx, marks = [], name;
        if (k === 'rsi') { mn = 10; mx = 90; marks = [30, 50, 70]; name = `RSI 14   ${I.rsi[ci] == null ? '—' : I.rsi[ci].toFixed(1)}`; }
        else if (k === 'dd') { mx = 0; mn = -5; for (let i = from; i <= to; i++) mn = Math.min(mn, I.dd[i]); marks = [0, Math.round(mn / 2 / 5) * 5, Math.round(mn / 5) * 5]; name = `고점 대비   ${pct(I.dd[ci])}`; }
        else if (k === 'sq') { mx = 1e-9; for (let i = from; i <= to; i++) if (I.sq.v[i] != null) mx = Math.max(mx, Math.abs(I.sq.v[i])); mn = -mx; marks = [0]; const v = I.sq.v[ci]; name = `SQZMOM 20·1.5   ${v == null ? '—' : comma(rnd(v))}` + (I.sq.on[ci] == null ? '' : `   ${I.sq.on[ci] ? '눌림' : '풀림'} ${I.sq.run[ci]}봉째`); }
        else { mx = 1e-9; for (let i = from; i <= to; i++) for (const a of [I.macd.line, I.macd.signal, I.macd.hist]) if (a[i] != null) mx = Math.max(mx, Math.abs(a[i])); mn = -mx; marks = [0]; const v = I.macd.line[ci], q = I.macd.signal[ci]; name = `MACD 12·26·9   ${v == null ? '—' : comma(rnd(v))}   시그널 ${q == null ? '—' : comma(rnd(q))}`; }
        const yy = (v) => b0 - (v - mn) / (mx - mn) * (b0 - t0);
        if (k === 'rsi') { g.fillStyle = css.grid; g.fillRect(0, yy(70), pw, yy(30) - yy(70)); }
        g.strokeStyle = css.line; g.fillStyle = css.mut; g.textAlign = 'left';
        let py = -99;
        for (const v of [...new Set(marks)]) { g.setLineDash([2, 3]); line(0, Math.round(yy(v)) + 0.5, pw, Math.round(yy(v)) + 0.5); g.setLineDash([]); if (Math.abs(yy(v) - py) > 12) { g.fillText(k === 'dd' ? v + '%' : String(v), pw + 6, yy(v)); py = yy(v); } }
        clip(y0, sh);
        if (k === 'rsi') { g.strokeStyle = css.ma50; g.lineWidth = 1.5; path(I.rsi, yy); }
        if (k === 'dd') { g.beginPath(); g.moveTo(x(from), yy(0)); for (let i = from; i <= to; i++) g.lineTo(x(i), yy(I.dd[i])); g.lineTo(x(to), yy(0)); g.fillStyle = css.dn; g.globalAlpha = 0.18; g.fill(); g.globalAlpha = 1; g.strokeStyle = css.dn; g.lineWidth = 1.3; path(I.dd, yy); }
        if (k === 'macd') {
          g.globalAlpha = 0.5;
          for (let i = from; i <= to; i++) { const v = I.macd.hist[i]; if (v == null) continue; g.fillStyle = v >= 0 ? css.up : css.dn; g.fillRect(x(i) - bodyW / 2, Math.min(yy(0), yy(v)), bodyW, Math.abs(yy(v) - yy(0))); }
          g.globalAlpha = 1; g.lineWidth = 1.5; g.strokeStyle = css.fg; path(I.macd.line, yy); g.strokeStyle = css.sig; path(I.macd.signal, yy);
        }
        if (k === 'sq') {   // 막대: 커지는 중이면 진하게, 줄어드는 중이면 흐리게. 0선의 점: 눌림은 진한 점, 풀림은 빈 점
          for (let i = from; i <= to; i++) { const v = I.sq.v[i]; if (v == null) continue; g.fillStyle = v > 0 ? css.up : css.dn; g.globalAlpha = Math.abs(v) >= Math.abs(I.sq.v[i - 1] ?? 0) ? 0.85 : 0.35; g.fillRect(x(i) - bodyW / 2, Math.min(yy(0), yy(v)), bodyW, Math.max(1, Math.abs(yy(v) - yy(0)))); }
          g.globalAlpha = 1; const r = Math.max(1, Math.min(2.6, view.bw * 0.36));
          for (let i = from; i <= to; i++) { if (I.sq.on[i] == null) continue; g.beginPath(); g.arc(x(i), yy(0), r, 0, 7); g.fillStyle = I.sq.on[i] ? css.fg : css.bg; g.fill(); if (!I.sq.on[i]) { g.strokeStyle = css.mut; g.lineWidth = 0.8; g.stroke(); } }
        }
        g.restore();
        const w = g.measureText(name).width; g.fillStyle = css.bg; g.globalAlpha = 0.8; g.fillRect(6, y0 + 3, w + 8, 15); g.globalAlpha = 1;
        g.fillStyle = css.mut; g.textAlign = 'left'; g.fillText(name, 10, y0 + 11);
      });

      // 십자선
      if (cross) {
        const px = Math.round(x(cross.i)) + 0.5; g.strokeStyle = css.mut; g.lineWidth = 1; g.setLineDash([3, 3]);
        line(px, 0, px, H - L.time);
        if (cross.y < mh) { line(0, cross.y, pw, cross.y); }
        g.setLineDash([]);
        const box = (t, bx, by, w) => { g.fillStyle = css.fg; g.fillRect(bx, by - 9, w, 18); g.fillStyle = css.bg; g.fillText(t, bx + 5, by); };
        g.textAlign = 'left';
        if (cross.y < mh) box(comma(Math.max(0, Math.round(Y.p(cross.y)))), pw + 1, cross.y, L.axis);
        const t = day(B.t[cross.i]), w = g.measureText(t).width + 10; box(t, Math.max(0, Math.min(pw - w, px - w / 2)), H - L.time / 2, w);
      }
      legend();
      $('#home').hidden = Math.abs(view.off) < 0.5 && Math.abs(view.bw / view.home - 1) < 0.02 && view.ys === 1;
    };
    // clip(0, mh)는 본문 시작에서 열었다. 보관한 배경은 클립 없이 복사한다.
    g.restore(); details();
  };

  // ---------- 조작 ----------
  const pts = new Map();
  let hold = 0, pinch = null, moved = false;
  const at = (e) => { const r = cv.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; };
  const handle = (p, touch) => {
    if (pen.on || !(S.on.fib && I && I.fib && Y) || p.x > L.pw || p.y > L.mh) return null;
    const d = (q) => Math.hypot(x(q.i) - p.x, Y.y(q.p) - p.y), q = d(I.fib.a) < d(I.fib.b) ? I.fib.a : I.fib.b;
    return d(q) < (touch ? 22 : 12) ? q : null;
  };
  let axisTap = 0;
  const onAxis = (p) => p.x >= L.pw && p.y < L.mh;
  const scaleY = (ys, from = view.ys, yo = view.yo) => { ys = Math.max(0.2, Math.min(20, ys)); if (Math.abs(ys - 1) < 0.03) ys = 1; view.yo = yo * ys / from; view.ys = ys; draw(); };
  const setCross = (p) => { cross = {i: iAt(p.x), y: Math.max(1, Math.min(H - L.time, p.y))}; draw(true); };
  const moveFib = (p) => {
    let best = null, bd = 30;
    for (const q of I.z) { const d = Math.hypot(x(q.i) - p.x, Y.y(q.p) - p.y); if (d < bd) { bd = d; best = {i: q.i, p: q.p, top: q.top}; } }
    if (!best) { const i = iAt(p.x), top = Math.abs(Y.y(B.h[i]) - p.y) < Math.abs(Y.y(B.l[i]) - p.y); best = {i, top, p: top ? B.h[i] : B.l[i]}; }
    const other = I.fib[drag.k === 'a' ? 'b' : 'a'];
    if (best.p === other.p) return;
    I.fib = {...I.fib, [drag.k]: best, manual: true}; drag.h = best; draw(); summary();
  };
  // 선 긋기: 도구를 고르고 톡 누르면 점이 찍힌다. 끌면 평소처럼 차트가 움직이고, 고른 선을 끌면 선이 움직인다
  const money = (p) => (F ? Math.max(10 ** -D.dec, +p.toFixed(D.dec)) : PEN.tick(p));
  // 누른 자리의 봉과 가격. 톡 눌렀을 때는 붙거나 안 붙거나, 끄는 동안(soft)에는 서서히 끌린다. 붙은 곳은 pen.hook에 남겨 보여 준다
  // 가로선(flat)은 높이가 맞는 고점·저점이면 멀리 있는 봉이라도 기준점을 그 봉으로 옮긴다
  const snap = (p, touch, soft, flat) => {
    const q = {x: p.x, y: Math.max(0, Math.min(L.mh, p.y))}, free = (z) => PEN.point(B.t, S.tf, iAt(z.x), money(Y.p(z.y))), reach = touch ? 16 : 10;
    const near = pen.magnet && PEN.magnet(B, view.bw, iAt(q.x), x, Y.y, q), far = pen.magnet && flat && PEN.level(B, iAt(0), iAt(L.pw), x, Y.y, q, L.pw), m = far && !(near && Math.abs(near.y - q.y) < Math.abs(far.y - q.y)) ? far : near; pen.hook = null;
    if (!m || m.d >= reach) return free(q);
    const z = PEN.pull(q, m, reach); if (soft && !z.held) return free(flat ? {x: q.x, y: z.y} : z);
    pen.hook = {t: PEN.point(B.t, S.tf, m.i, m.p), name: m.name}; return PEN.point(B.t, S.tf, m.i, m.p);
  };
  let hookOff = 0;
  const showHook = (h) => { clearTimeout(hookOff); pen.hook = h; if (h) { draw(); hookOff = setTimeout(() => { pen.hook = null; if (B && view) draw(); }, 1200); } };
  const penUI = () => {
    const all = D ? mine.of(D.code) : [], q = all[pen.sel];
    document.body.classList.toggle('pen', pen.on); $('#pen').setAttribute('aria-pressed', pen.on); $('#penbar').hidden = !pen.on; $('#pentools').hidden = !!q; $('#penedit').hidden = !q;
    for (const b of $$('[data-pen]')) b.setAttribute('aria-pressed', pen.tool === b.dataset.pen);
    $('#magnet').setAttribute('aria-pressed', pen.magnet); $('#penundo').disabled = !(D && (pen.first || mine.can(D.code)));
    $('#pencol').style.visibility = q && q.k === 'r' ? 'hidden' : ''; if (q) for (const b of $$('[data-col]')) b.setAttribute('aria-pressed', +b.dataset.col === (q.c | 0));
    $('#penall').hidden = !pen.on || !all.length;
    const h = $('#penhint'); h.hidden = !pen.on;
    h.textContent = q ? (q.k === 'r' ? '끌어서 옮기세요' : '끌어서 옮기거나 색을 바꾸세요') : !pen.tool ? (all.length ? '도구를 고르거나, 그은 선을 누르세요' : '아래에서 도구를 고르세요') : pen.tool === 'h' ? '선을 그을 가격을 누르세요' : pen.first ? '둘째 점을 누르세요' : '첫 점을 누르세요';
  };
  const penSet = (o) => { Object.assign(pen, {code: D ? D.code : '', first: null, live: null, hook: null}, o); penUI(); if (B && view) draw(); };
  const penSave = (v, sel) => { const ok = mine.set(D.code, v); penSet({tool: '', sel}); if (!ok) note('저장이 막힌 브라우저라 새로고침하면 사라져요.'); };
  const penAdd = (q) => { const all = mine.of(D.code); penSave([...all, {...q, c: pen.c}], all.length); };
  const penTap = (p, touch) => {
    if (p.x > L.pw || p.y > L.mh) return;
    if (pen.tool) {
      const q = snap(p, touch, false, pen.tool === 'h'), k = pen.tool, hook = pen.hook; if (k === 'h') penAdd({k, a: q}); else if (!pen.first) penSet({first: q}); else if (q.t !== pen.first.t || q.p !== pen.first.p) penAdd({k, a: pen.first, b: q}); showHook(hook); return;
    }
    let best = -1, bd = 18; mine.of(D.code).forEach((q, i) => { const d = PEN.away(p, shape(q), L.pw); if (d < bd) { bd = d; best = i; } }); penSet({sel: best});
  };
  const penGrab = (p, touch) => {   // 고른 선만 끌 수 있다
    const q = pen.sel >= 0 && mine.of(D.code)[pen.sel]; if (!q) return null;
    const s = shape(q), d = (z) => Math.hypot(z.x - p.x, z.y - p.y), tol = touch ? 24 : 12;
    const part = q.k === 'h' ? 'a' : ['a', 'b'].sort((m, n) => d(s[m]) - d(s[n]))[0];
    return q.k !== 'h' && d(s[part]) < tol ? {own: part, q, s, p, touch} : PEN.away(p, s, L.pw) < tol ? {own: q.k === 'h' ? 'a' : 'all', q, s, p, touch} : null;
  };
  const penMove = (p) => {
    const {own: part, q, s, p: p0} = drag, dx = p.x - p0.x, dy = p.y - p0.y;
    if (!moved && Math.hypot(dx, dy) < 5) return; moved = true;
    if (part !== 'all') pen.live = {...q, [part]: snap({x: q.k === 'h' ? p.x : s[part].x + dx, y: s[part].y + dy}, drag.touch, true, q.k === 'h')};
    else {
      const ia = PEN.index(B.t, S.tf, q.a), ib = PEN.index(B.t, S.tf, q.b), lo = Math.min(ia, ib), hi = Math.max(ia, ib);
      const di = lo < 0 ? 0 : Math.max(-lo, Math.min(B.t.length - 1 - hi, Math.round(dx / view.bw)));   // 받아 둔 봉보다 앞에 걸친 선은 위아래로만
      const put = (o, i, y0) => ({...(di ? PEN.point(B.t, S.tf, i + di, 0) : o), p: money(Y.p(y0 + dy))});
      pen.live = {...q, a: put(q.a, ia, s.a.y), b: put(q.b, ib, s.b.y)};
    }
    draw();
  };
  $('#pen').onclick = () => { if (!B) return; sheet(false); cross = null; penSet({on: !pen.on, tool: '', sel: -1}); };
  $('#penoff').onclick = () => penSet({on: false, tool: '', sel: -1});
  $('#penback').onclick = () => penSet({sel: -1});
  $$('[data-pen]').forEach((b) => { b.onclick = () => { if (mine.of(D.code).length >= PEN.MAX) { note(`종목마다 ${PEN.MAX}개까지예요. 안 쓰는 선을 지워 주세요.`); return; } penSet({tool: pen.tool === b.dataset.pen ? '' : b.dataset.pen, sel: -1}); }; });
  $$('[data-col]').forEach((b) => { b.onclick = () => { pen.c = +b.dataset.col; save(KEY + '.pencol', String(pen.c)); penSave(mine.of(D.code).map((q, i) => (i === pen.sel ? {...q, c: pen.c} : q)), pen.sel); }; });
  $('#magnet').onclick = () => { pen.magnet = !pen.magnet; save(KEY + '.magnet', pen.magnet ? 'on' : 'off'); penUI(); };
  $('#pendel').onclick = () => penSave(mine.of(D.code).filter((q, i) => i !== pen.sel), -1);
  $('#penall').onclick = () => { const n = mine.of(D.code).length; penSave([], -1); note(`${n}개를 지웠어요. 되돌리기로 살릴 수 있어요.`); };
  $('#penundo').onclick = () => { if (!pen.first) mine.undo(D.code); penSet({sel: -1}); };
  cv.addEventListener('pointerdown', (e) => {
    if (!B) return;
    const p = at(e); pts.set(e.pointerId, p); cv.setPointerCapture(e.pointerId); clearTimeout(hold); moved = false;
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = {d: Math.hypot(a.x - b.x, a.y - b.y), m: (a.x + b.x) / 2}; drag = null; cross = null; if (pen.live) { pen.live = pen.hook = null; draw(); } return; }
    if (pts.size > 2) return;
    if (onAxis(p)) {   // 가격축: 위로 끌면 확대, 아래로 끌면 축소, 두 번 누르면 원래대로
      const now = Date.now(); cross = null;
      if (now - axisTap < 350) { view.ys = 1; view.yo = 0; axisTap = 0; } else axisTap = now;
      drag = {axis: true, y: p.y, ys: view.ys, yo: view.yo}; draw(); return;
    }
    const mineHit = pen.on && penGrab(p, e.pointerType !== 'mouse'); if (mineHit) { cross = null; drag = mineHit; return; }
    const h = handle(p, e.pointerType !== 'mouse');
    if (h) { cross = null; drag = {k: h === I.fib.a ? 'a' : 'b', h}; draw(); return; }
    drag = {pan: true, x: p.x, y: p.y, off: view.off, yo: view.yo, had: !!cross};
    if (e.pointerType !== 'mouse' && !pen.on) hold = setTimeout(() => { if (drag && drag.pan && !moved) { drag = {cross: true}; setCross(p); } }, 320);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!B) return;
    const p = at(e);
    if (!pts.has(e.pointerId)) { if (e.pointerType === 'mouse') { cv.style.cursor = onAxis(p) ? 'ns-resize' : handle(p) ? 'grab' : 'crosshair'; if (p.x < L.pw) setCross(p); else if (cross) { cross = null; draw(true); } } return; }
    pts.set(e.pointerId, p);
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = (a.x + b.x) / 2;
      view.off += (m - pinch.m) / view.bw; zoom(Math.max(0.5, Math.min(2, d / Math.max(10, pinch.d))), m); pinch = {d, m}; return;
    }
    if (!drag) return;
    if (drag.axis) { if (Math.abs(p.y - drag.y) > 4) { axisTap = 0; scaleY(drag.ys * Math.exp((drag.y - p.y) / 130), drag.ys, drag.yo); } return; }
    if (drag.own) { penMove(p); return; }
    if (drag.k) { moveFib(p); return; }
    if (drag.cross) { setCross(p); return; }
    if (!moved && Math.hypot(p.x - drag.x, p.y - drag.y) > 6) { moved = true; clearTimeout(hold); cross = null; }
    if (moved) { view.off = drag.off + (p.x - drag.x) / view.bw; if (view.ys !== 1) view.yo = drag.yo + p.y - drag.y; clamp(); draw(); }
  });
  const up = (e) => {
    if (!pts.delete(e.pointerId)) return;
    clearTimeout(hold);
    if (pinch) { if (pts.size < 2) pinch = null; drag = null; const r = [...pts.values()][0]; if (r) { drag = {pan: true, x: r.x, y: r.y, off: view.off, yo: view.yo}; moved = true; } return; }
    if (drag && drag.own) {
      if (pen.live && e.type === 'pointerup') { const hook = pen.hook; penSave(own(D.code), pen.sel); showHook(hook); } else { pen.live = null; pen.hook = null; }
    } else if (pen.on && drag && drag.pan && !moved && e.type === 'pointerup') { cross = null; penTap(at(e), e.pointerType !== 'mouse'); }
    else if (drag && drag.k) {
      if (I.fib.manual) { manual[fibKey()] = {a: {t: B.t[I.fib.a.i], top: I.fib.a.top}, b: {t: B.t[I.fib.b.i], top: I.fib.b.top}}; save(KEY + '.fib', manual); setFib(); }
    } else if (drag && drag.pan && !moved && e.type === 'pointerup' && e.pointerType !== 'mouse') cross = null;
    drag = null; draw();
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pts.size && cross) { cross = null; draw(true); } });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  cv.addEventListener('wheel', (e) => {
    if (!B) return;
    e.preventDefault();
    if (onAxis(at(e))) { scaleY(view.ys * Math.exp(-e.deltaY * 0.0016)); return; }
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { view.off -= e.deltaX / view.bw; clamp(); draw(); } else zoom(Math.exp(-e.deltaY * 0.0016), Math.min(at(e).x, L.pw));
  }, {passive: false});
  const mid = () => L.pw - PAD;
  cv.addEventListener('keydown', (e) => {
    const k = {ArrowLeft: () => { view.off += 5; clamp(); draw(); }, ArrowRight: () => { view.off -= 5; clamp(); draw(); }, '+': () => zoom(1.25, mid()), '=': () => zoom(1.25, mid()), '-': () => zoom(0.8, mid())}[e.key];
    if (k && B) { e.preventDefault(); k(); }
  });
  $('#zin').onclick = () => B && zoom(1.35, mid());
  $('#zout').onclick = () => B && zoom(1 / 1.35, mid());
  $('#all').onclick = () => { if (B) { view.bw = Math.min(9, (L.pw - PAD) / B.c.length); view.off = 0; view.ys = 1; view.yo = 0; clamp(); draw(); } };
  $('#home').onclick = () => { cross = null; home(); };
  $('#refib').onclick = () => { delete manual[fibKey()]; save(KEY + '.fib', manual); setFib(); summary(); draw(); };

  // ---------- 전체 화면 ----------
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

  // ---------- 장중 현재가 ----------
  if (F) {
    let soon = 0, barsChanged = false;
    F.start((bars = true) => {   // 체결이 몰려 와도 0.4초에 한 번만 다시 그린다
      barsChanged ||= bars;
      if (!soon) soon = setTimeout(() => { soon = 0; if (D && B && D[S.tf] && F.on(D, S.tf) && !(drag && drag.k)) { const re = barsChanged; barsChanged = false; if (re) reload(); head(); } }, 400);   // 손잡이를 옮기는 중이면 표시를 남겨 두고 다음에 그린다
    }, () => { if (!$('#q').value) renderList(); });
    setInterval(() => { if (D && B) head(); }, 5000);
  } else quote = Quote.start((code, q) => {
    if (!D || D.code !== code || !B || (drag && drag.k)) return;
    if (!q) { if (now) { now = {...now, open: false}; head(); } return; }
    const d = D, fresh = Quote.merge(D, q), e = D.d.t.length - 1;
    now = D.d.t[e] === q.t && D.d.c[e] === q.c ? q : null;
    const tick = now && intra(S.tf) && Minute.tick(d, q);
    if (fresh || tick) reload();
    head();
    if (now && intra(S.tf) && Date.now() - (d.minAt || 0) > 30000) Minute.load(d, mins(S.tf)).then((ok) => { if (ok && D === d && intra(S.tf) && !(drag && drag.k)) reload(); }).catch((x) => console.warn('분봉', x.message));
  });

  // ---------- 지표 창 ----------
  const press = (b, v) => b.setAttribute('aria-pressed', !!v);
  /* 지표 묶음. 한 번 누르면 지표만 바뀌고 봉·파동 크기·눈금은 그대로다.
     직접 고른 조합은 '내 설정에 저장'을 눌러 남긴다. 묶음이 생기기 전에 쓰던 조합은 처음 한 번 저절로 남긴다 */
  const OFF = Object.fromEntries(Object.keys(DEF.on).map((k) => [k, 0])), LVOFF = Object.fromEntries([...$$('[data-tf]')].map((b) => [b.dataset.tf, {P: 0, H4: 0, D: 0, W: 0, M: 0}]));
  const BASE = {...OFF, vc: 1};   // 이평선과 거래량 캔들은 어느 묶음에서나 기본
  const SETS = {
    base: {ma: DEF.ma, on: {...BASE, vol: 1}, subs: ['rsi'], lv: LVOFF},
    lv: {ma: DEF.ma, on: {...BASE, vol: 1}, subs: [], lv: {}},
    fib: {ma: DEF.ma, on: {...BASE, fib: 1, zz: 1, vol: 1}, subs: [], lv: LVOFF},
    ict: {ma: DEF.ma, on: {...BASE, bos: 1, ob: 1, fvg: 1}, subs: [], lv: LVOFF},
  };
  const combo = () => clone({ma: S.ma, on: S.on, subs: S.subs, lv: S.lv});
  // 같은 조합인지는 켜진 것끼리 견준다. 레벨은 봉마다 기본으로 켜지는 것까지 따진다
  const sign = (q) => JSON.stringify([MAS.map((n) => !!q.ma[n]), Object.keys(OFF).map((k) => !!q.on[k]), [...q.subs].sort(), LV ? Object.keys(LVOFF).map((tf) => { const v = {...LV.defaults(tf), ...q.lv[tf]}; return ['P', 'H4', 'D', 'W', 'M'].map((k) => !!v[k]); }) : 0]);
  const setNow = () => { const k = sign(S); return Object.keys(SETS).find((n) => $(`[data-set=${n}]`) && sign(SETS[n]) === k) || (S.mine && sign(S.mine) === k ? 'mine' : ''); };
  if (!S.mine && !setNow()) { S.mine = combo(); save(KEY + '.set', S); }
  const panel = () => {
    $$('[data-tf]').forEach((b) => { press(b, b.dataset.tf === S.tf); const x = D && D[b.dataset.tf]; b.disabled = !!x && !x.t.length; });
    $$('[data-ma]').forEach((b) => { press(b, S.ma[b.dataset.ma]); b.style.setProperty('--c', `var(--ma${b.dataset.ma})`); b.hidden = b.dataset.ma === '5' && S.tf !== 'd'; });   // 5일선은 일봉에만 그린다
    $$('[data-on]').forEach((b) => press(b, S.on[b.dataset.on]));
    $$('[data-zz]').forEach((b) => press(b, S.zz === b.dataset.zz));
    $$('[data-sub]').forEach((b) => press(b, subsNow().includes(b.dataset.sub)));
    $$('[data-lv]').forEach((b) => press(b, lvOn()[b.dataset.lv]));
    $$('[data-hold]').forEach((b) => press(b, S[b.dataset.hold]));
    press($('[data-log]'), S.log[S.tf]);
    cmpRow();
    const on = setNow(); $$('[data-set]').forEach((b) => { press(b, b.dataset.set === on); b.disabled = b.dataset.set === 'mine' && !S.mine; });
    $('#keep').hidden = !!on || !(MAS.some((n) => S.ma[n]) || Object.values(S.on).some(Boolean) || S.subs.length || (LV && Object.values(lvOn()).some(Boolean)));
  };
  const cmpRow = () => {   // 지표 창의 비교 줄: 켜고 끄기, 고른 종목, 추가
    if (!CMP) return;
    const box = $('#cmps'), a = CMP.codes(); box.replaceChildren();
    const btn = (t, f, label) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; if (label) b.setAttribute('aria-label', label); return b; };
    if (a.length) { const b = btn('보기', () => { CMP.toggle(); cmpDo(); }); press(b, CMP.P.on); box.append(b); }
    CMP.P.codes.forEach((c, i) => {
      if (!c) return;
      const w = document.createElement('span'), n = document.createElement('span'), nm = nameOf(c) || c, bad = CMP.failed(c, S.tf); w.className = 'pick'; w.style.setProperty('--c', `var(--cmp${i + 1})`);
      n.textContent = nm; w.append(n);
      if (D && D.code === c) { const e = document.createElement('small'); e.textContent = '보는 중'; w.append(e); }
      else if (bad) w.append(btn('다시', cmpDo, nm + ' 다시 받기'));
      w.append(btn('✕', () => { CMP.remove(c); cmpDo(); }, nm + ' 비교에서 빼기')); box.append(w);
    });
    box.append(btn(a.length ? '+ 추가' : '+ 비교 추가', () => { sheet(false); picking = true; $('#find').classList.add('open'); $('#q').value = ''; renderList(); $('#q').focus(); }));
    if (mins(S.tf) && a.length) { const e = document.createElement('small'); e.textContent = '5분·30분봉에서는 안 보여요'; box.append(e); }
  };
  const cmpDo = () => { cmpLoad(); panel(); if (B && view) draw(); };
  const changed = (re) => { save(KEY + '.set', S); panel(); if (B) { if (re) { compute(); summary(); } $('#refib').hidden = !(I.fib && I.fib.manual && S.on.fib); draw(); } };
  $$('[data-tf]').forEach((b) => { b.onclick = () => { if (D) setTf(b.dataset.tf); }; });
  $$('[data-ma]').forEach((b) => { b.onclick = () => { S.ma[b.dataset.ma] = S.ma[b.dataset.ma] ? 0 : 1; changed(); }; });
  $$('[data-on]').forEach((b) => { b.onclick = () => { S.on[b.dataset.on] = S.on[b.dataset.on] ? 0 : 1; changed(); }; });
  $$('[data-zz]').forEach((b) => { b.onclick = () => { S.zz = b.dataset.zz; changed(true); }; });
  $$('[data-sub]').forEach((b) => { b.onclick = () => { const k = b.dataset.sub; const a = subsNow(); S.subs = a.includes(k) ? a.filter((v) => v !== k) : [...S.subs, k].slice(-2); changed(); }; });
  $$('[data-lv]').forEach((b) => { b.onclick = () => { const k = b.dataset.lv; S.lv[S.tf] = {...S.lv[S.tf], [k]: lvOn()[k] ? 0 : 1}; changed(); }; });
  $$('[data-hold]').forEach((b) => { b.onclick = () => { const k = b.dataset.hold; S[k] = S[k] ? 0 : 1; changed(); }; });   // 지표 묶음과 따로 둔다
  $('[data-log]').onclick = () => { S.log[S.tf] = S.log[S.tf] ? 0 : 1; changed(); };
  $$('[data-set]').forEach((b) => { b.onclick = () => { const q = b.dataset.set === 'mine' ? S.mine : SETS[b.dataset.set]; if (q) { Object.assign(S, clone(q)); changed(true); } }; });
  $('#none').onclick = () => { for (const n of MAS) S.ma[n] = 0; for (const k in S.on) S.on[k] = 0; for (const b of $$('[data-tf]')) S.lv[b.dataset.tf] = {P: 0, H4: 0, D: 0, W: 0, M: 0}; S.subs = []; S.trend = S.flow = 0; if (CMP) CMP.off(); changed(); };
  $('#keep').onclick = () => { S.mine = combo(); save(KEY + '.set', S); panel(); };
  $('#reset').onclick = () => { const tf = S.tf; Object.assign(S, clone(DEF), {tf}); changed(true); };
  const more = (on) => { $('#more').hidden = $('#reset').hidden = !on; $('#unfold').textContent = on ? '접기' : '더 보기'; $('#unfold').setAttribute('aria-expanded', on); $('#sheet').scrollTop = 0; };
  const sheet = (on) => { if (on && $('#sheet').hidden) more(false); $('#sheet').hidden = !on; $('#sheet').style.transform = ''; $('#ind').setAttribute('aria-expanded', on); };
  $('#ind').onclick = () => sheet($('#sheet').hidden);
  $('#done').onclick = () => sheet(false);
  $('#unfold').onclick = () => more($('#more').hidden);
  {   // 차트를 톡 누르거나 창을 아래로 밀면 닫힌다. 차트를 끌어 옮기는 동안에는 열어 둔다
    let tap = null, pull = null, slid = 0; const box = $('#sheet');
    $('#stage').addEventListener('pointerdown', (e) => { tap = !box.hidden && e.isPrimary && !e.target.closest('button') ? {x: e.clientX, y: e.clientY, t: e.timeStamp} : null; });
    $('#stage').addEventListener('pointerup', (e) => { if (tap && e.isPrimary && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8 && e.timeStamp - tap.t < 300) sheet(false); tap = null; });
    box.addEventListener('pointerdown', (e) => { pull = e.isPrimary && e.pointerType !== 'mouse' && ($('#more').hidden || e.target.closest('.grab,.sets')) ? {y: e.clientY, x: e.clientX, t: e.timeStamp, on: false} : null; });
    box.addEventListener('pointermove', (e) => {
      if (!pull || !e.isPrimary) return; const dy = e.clientY - pull.y;
      if (!pull.on) { if (dy < 8 || dy < Math.abs(e.clientX - pull.x)) return; pull.on = true; box.setPointerCapture(e.pointerId); }
      box.style.transform = `translateY(${Math.max(0, dy)}px)`;
    });
    const end = (e) => {
      const q = pull; if (!q || !e.isPrimary) return; pull = null; if (!q.on) return; slid = e.timeStamp;
      const dy = e.clientY - q.y; if (e.type === 'pointerup' && (dy > 70 || (dy > 25 && dy / (e.timeStamp - q.t) > 0.4))) sheet(false); else box.style.transform = '';
    };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    box.addEventListener('click', (e) => { if (slid && e.timeStamp - slid < 350) { e.stopPropagation(); e.preventDefault(); } slid = 0; }, true);   // 밀다가 버튼이 눌리지 않게
  }

  // ---------- 종목 찾기 ----------
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const cho = (s) => [...s].map((ch) => { const k = ch.charCodeAt(0) - 0xac00; return k >= 0 && k < 11172 ? CHO[Math.floor(k / 588)] : ch; }).join('');
  const unfold = new Set(['픽', '지난 픽', '관심', '흐름', '흐름/오늘 돌파', '흐름/뚫기 직전']);   // 펼쳐 둔 등급. 수가 많은 기준미달·다음 순위와 나머지 흐름은 접어 둔다
  let picking = false;   // 비교할 종목을 고르는 중. 같은 찾기 화면을 쓴다
  // 국내 목록: 이름 아래 작은 글자, 오른쪽에 마지막으로 받은 가격과 등락률
  let px = null, sort = load(KEY + '.sort', ''), seen = null;
  const prices = () => px;   // 넘기기 안에서는 px가 화면 위치라 이것으로 읽는다
  const sorts = () => {
    if (F) return;
    $('#sort').hidden = picking || !!$('#q').value.trim() || !px;
    for (const b of $$('#sort [data-sort]')) { press(b, b.dataset.sort === sort); b.disabled = b.dataset.sort === 'gap' && !levels; }
    $('#sort small').textContent = seen && levels ? `● ${LV.md(seen.date)} 뒤로 바뀜` : '';
  };
  const price = (code) => {
    const q = px && px[code], e = document.createElement('i'); e.className = 'num'; e.dataset.code = code; if (!q) return e;
    const b = document.createElement('b'), c = document.createElement('em'); b.textContent = comma(q[0]); c.textContent = pct(q[1], 2); c.className = q[1] > 0 ? 'up' : q[1] < 0 ? 'dn' : ''; e.append(b, c); return e;
  };
  const dot = () => { const d = document.createElement('i'); d.className = 'dot'; d.setAttribute('aria-label', '바뀜'); return d; }, newer = (c, tier) => LV.moved(seen && seen.s, levels, c, tier);
  /* 장중에는 목록에 보이는 종목의 가격을 30초마다 새로 받는다(한 번에 100종목까지). 숫자만 바꾸고 순서는 그대로 둔다:
     누르려는 순간 자리가 바뀌지 않게. 목록을 막 열었을 때만 새 가격으로 한 번 다시 줄을 세운다 */
  const LIVE = 30000, asked1 = new Map(); let liveOn = !F, liveSoon = 0, liveFirst = true, base = '', liveAt = '';
  const foot = (at, on) => { if (!F) $('#updated').textContent = at ? `오늘 ${at} 가격${on ? ' · 30초마다' : ''}` : base; };
  const live = (wait = 0) => {
    clearTimeout(liveSoon); if (!liveOn) return;
    liveSoon = setTimeout(async () => {
      const open1 = px && !picking && !document.hidden && $('#find').getClientRects().length > 0;
      if (!open1) { liveFirst = true; return; }   // 다시 열면 renderList가 부른다
      if (!Quote.hours(Date.now())) { foot(liveAt); liveSoon = setTimeout(live, 60000); return; }
      const now1 = Date.now(), codes = [...new Set($$('#list .num').map((e) => e.dataset.code))].filter((c) => now1 - (asked1.get(c) || 0) > LIVE - 2000).slice(0, 100);
      if (codes.length) try {
        codes.forEach((c) => asked1.set(c, now1)); const got = await Quote.many(codes); if (!got) { liveOn = false; return; }
        for (const q of got) px[q.code] = [q.c, q.r];
        if (got.length) {
          liveAt = got.map((q) => q.at).sort().pop(); foot(liveAt, true);
          if (liveFirst && sort && !$('#list').scrollTop) renderList(); else for (const e of $$('#list .num')) e.replaceWith(price(e.dataset.code));
        }
        liveFirst = false;
      } catch (e) { console.warn('목록 가격', e.message); }
      live(LIVE);
    }, wait);
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) live(); });
  const renderList = () => {
    if (memoFor && D && D.code !== memoFor) memoEnd($('#memoin').value);   // 쓰는 중에 다른 종목으로 가면 쓰던 종목에 남긴다
    sorts(); if (px) live(500);
    if (CMP) { $('#pickbar').hidden = !picking; $('#find').classList.toggle('picking', picking); $('#pickbar span').textContent = `비교할 종목·ETF ${CMP.codes().length}/${CMP.MAX}`; $('#q').placeholder = picking ? '비교할 종목명, 코드, 초성' : '종목명, 코드, 초성'; }
    const box = $('#list'), q = $('#q').value.trim().toLowerCase().replace(/\s/g, ''); box.replaceChildren();
    const by = new Map(list.map((v) => [v[0], v]));
    const item = (v, tier) => { const b = document.createElement('button'), n = document.createElement('span'), c = document.createElement('small'); b.className = 'it'; n.textContent = v[1]; if (F) F.tag(v[0], c); else c.textContent = `${v[3] ? 'ETF · ' : ''}${v[0]}`; b.append(n);
      const s = levels && levels.stocks[v[0]];   // 등급 묶음 안에서는 순위·셋업, 다른 곳에서는 등급 표시
      if (s && tier) c.textContent = tier === '흐름' && s.flow ? LV.flowMark(s.flow) : LV.mark(s, tier); else if (s && s.tier) { const e = document.createElement('em'); e.textContent = s.tier; e.className = ['픽', '관심', '지난 픽'].includes(s.tier) ? 'tier hot' : 'tier'; b.append(e); }
      if (picking) {
        const me = D && D.code === v[0], on = CMP.has(v[0]); if (me || on) c.textContent = me ? '지금 보는 종목' : '✓ 비교 중'; b.append(c); press(b, on); b.disabled = me && !on;
        b.onclick = () => { if (on) CMP.remove(v[0]); else if (!CMP.add(v[0])) { $('#pickbar span').textContent = '3개까지예요. 하나를 빼 주세요.'; return; } $('#q').value = ''; cmpDo(); renderList(); box.scrollTop = 0; };
        box.append(b); return;
      }
      let memo = null; if (memos[v[0]]) { memo = document.createElement('small'); memo.className = 'memo'; memo.textContent = memos[v[0]]; }
      if (!F) {   // 두 줄로: 이름(등급) / 바뀐 점, 순위·셋업, 돌파선까지
        const w = document.createElement('div'), t = document.createElement('div'), ch = s && tier ? newer(v[0], tier) : '', far = sort === 'gap' && s ? LV.away(levels, v[0], px) : null;
        if (ch && c.textContent === '새로') c.textContent = '';
        const say = [ch, c.textContent, far === null ? '' : `돌파선 ${pct(far)}`].filter(Boolean).join(' · ');
        c.textContent = say; if (ch) n.prepend(dot());
        t.append(...b.children); w.className = 'two'; w.append(t); if (say) w.append(c); if (memo) w.append(memo); b.append(w, price(v[0]));
      } else if (memo) { const w = document.createElement('div'), t = document.createElement('div'); w.className = 'two'; t.append(n); w.append(t, memo); b.append(w, c); } else b.append(c);
      if (D && D.code === v[0]) b.setAttribute('aria-current', 'true'); b.onclick = () => { $('#q').value = ''; open(v[0]); renderList(); }; box.append(b); };
    const part = (t, a) => { if (!a.length) return; const h = document.createElement('h4'); h.textContent = t; box.append(h); a.forEach((v) => item(v)); };
    const fold = (name, k, n, small, hot) => {   // 누르면 접고 펴는 제목. 펼쳐져 있으면 true
      const on = unfold.has(k), h = document.createElement('h4'), b = document.createElement('button');
      if (small) h.className = 'small'; b.className = 'fold'; b.textContent = name; b.disabled = !n; b.setAttribute('aria-expanded', on && n > 0); if (hot && !on) b.append(dot());
      b.onclick = () => { const y = box.scrollTop; if (on) unfold.delete(k); else unfold.add(k); renderList(); box.scrollTop = y; };
      h.append(b); box.append(h); return on;
    };
    const tiers = () => LV.groups(levels, sort, px).forEach(([t, codes], i) => {
      const a = codes.filter((c) => by.has(c)), hot = (z) => z.some((c) => newer(c, t)), show = (z) => z.forEach((c) => item(by.get(c), t));
      if (!fold(`${t} ${a.length}${i ? '' : ' · ' + levels.date.slice(5).split('-').map(Number).join('/')}`, t, a.length, false, hot(a))) return;
      if (t !== '흐름') show(a); else for (const [st, z] of LV.flowParts(levels, a)) if (fold(`${st} ${z.length}`, '흐름/' + st, z.length, true, hot(z))) show(z);
    });
    if (!q && picking) { const top = new Set([...CMP.codes(), ...CMP.INDEX]), get = (a) => a.map((c) => by.get(c)).filter(Boolean); part('비교 중', get(CMP.codes())); part('지수를 따라가는 ETF', get(CMP.INDEX.filter((c) => !CMP.has(c)))); part('즐겨찾기', get(fav.filter((c) => !top.has(c)))); part('최근 본 종목', get(recent.filter((c) => !top.has(c) && !fav.includes(c)))); part('시가총액 순', list.filter((v) => !v[3] && !top.has(v[0])).slice(0, 30)); return; }
    if (!q) { part('즐겨찾기', (F ? fav : LV.arrange(fav, sort, levels, px)).map((c) => by.get(c)).filter(Boolean)); if (F) { for (const k of new Set(list.map((v) => v[6]))) part(k, list.filter((v) => v[6] === k)); return; } if (LV && list.length) tiers(); part('최근 본 종목', recent.filter((c) => !fav.includes(c)).map((c) => by.get(c)).filter(Boolean)); part('시가총액 순', list.filter((v) => !v[3]).slice(0, 30)); return; }
    const isCho = /^[ㄱ-ㅎ]+$/.test(q);
    const hit = list.map((v, i) => { const s = (isCho ? v[4] : v[5]), k = s.indexOf(q); return {v, k: v[0].toLowerCase().startsWith(q) ? -1 : k < 0 ? (!isCho && !picking && (memos[v[0]] || '').toLowerCase().replace(/\s/g, '').includes(q) ? 2 : 99) : k ? 1 : s.length === q.length ? -1 : 0, i}; }).filter((r) => r.k < 99).sort((a, b) => a.k - b.k || a.v[3] - b.v[3] || a.i - b.i).slice(0, 50);
    hit.forEach((r) => item(r.v));
    if (!hit.length) { const p = document.createElement('p'); p.className = 'none'; p.textContent = '맞는 종목이 없어요.' + (scope ? ` 지금은 ${scope} 종목만 있어요.` : ''); box.append(p); }
  };
  if (!F) for (const b of $$('#sort [data-sort]')) b.onclick = () => { sort = b.dataset.sort; save(KEY + '.sort', sort); renderList(); $('#list').scrollTop = 0; warm(); };
  const closeFind = () => { $('#find').classList.remove('open'); $('#q').blur(); if (picking) { picking = false; $('#q').value = ''; renderList(); } };
  $('#name').onclick = () => { sheet(false); $('#find').classList.add('open'); renderList(); if (!F) $('#q').focus(); };
  $('#find-x').onclick = closeFind;
  if (CMP) $('#pick-x').onclick = closeFind;
  $('#q').oninput = renderList;
  $('#q').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { const b = $('#list .it'); if (b) b.click(); } };
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (pen.on && !$('#find').classList.contains('open')) { if (pen.tool || pen.sel >= 0) penSet({tool: '', sel: -1}); else $('#penoff').click(); return; } closeFind(); sheet(false); if (want) $('#full').click(); } if ((e.key === 'Delete' || e.key === 'Backspace') && pen.on && pen.sel >= 0 && !e.target.closest('input')) $('#pendel').click(); });
  $('#fav').onclick = () => { if (!D) return; fav = fav.includes(D.code) ? fav.filter((c) => c !== D.code) : [...fav, D.code]; save(KEY + '.fav', fav); head(); renderList(); };

  // ---------- 밀어서 넘기기 ----------
  /* 차트를 밀면 지난 봉을 보므로, 종목은 차트 위쪽(이름·가격·시고저종)이나 맨 아래 봉 버튼 줄을 밀어 넘긴다. 왼쪽으로 밀면 목록의 아래, 오른쪽으로 밀면 위 종목.
     미는 동안 옆에 다음 종목이 흐리게 붙어 따라온다. 받아 둔 종목이면 진짜 화면, 아니면 이름만 바꾼 더 흐린 화면이고, 놓으면 자리 잡으며 또렷해진다 */
  {
    const parts = [$('header'), $('.legend'), $('#stage')], main = $('main'), calm = matchMedia('(prefers-reduced-motion:reduce)');
    const rest = (ms) => new Promise((ok) => setTimeout(ok, ms)), move = (x) => `translate3d(${x}px,0,0)`;
    let run = 0, goal = '';   // goal: 넘어가는 중인 종목. 빠르게 여러 번 밀면 여기서 이어 센다
    let stay = null, side = [], px = 0, moving = [];   // stay: 진짜 화면 대신 가운데 놓인 미리보기, side: 옆에 붙은 미리보기들
    const spots = (x) => [...(stay ? stay.els : parts).map((e) => [e, x]), ...side.flatMap((p) => p.els.map((e) => [e, x + p.d * main.clientWidth]))];
    const place = (x) => { moving.forEach((m) => m.cancel()); moving = []; px = x; for (const [e, v] of spots(x)) e.style.transform = v ? move(v) : ''; };
    const glide = async (x, ms) => {
      const from = spots(px); place(x); if (calm.matches) return;
      moving = spots(x).map(([e, v], i) => e.animate([{transform: move(from[i][1])}, {transform: move(v)}], {duration: ms, easing: 'cubic-bezier(.2,.8,.2,1)'}));
      await Promise.race([Promise.allSettled(moving.map((m) => m.finished)), rest(ms + 80)]);
    };
    const drop = (p) => { for (const e of p.els) { const c = e.querySelector('canvas'); if (c) c.width = 0; e.remove(); } };
    const clear = () => { side.forEach(drop); side = []; };
    const back = async () => { const old = side; await glide(0, 260); if (side === old && !px && !(s && s.on)) clear(); };

    // 지금 화면을 그대로 본뜬다
    const copy = (p) => {
      p.els.forEach(drop1); p.els = parts.map((e) => {
        const r = e.getBoundingClientRect(), o = main.getBoundingClientRect(), k = e.cloneNode(true);
        k.classList.add('peek'); k.inert = true; k.setAttribute('aria-hidden', 'true');
        Object.assign(k.style, {left: r.left - o.left - new DOMMatrix(getComputedStyle(e).transform).e + 'px', top: r.top - o.top + 'px', width: r.width + 'px', height: r.height + 'px', transform: '', visibility: ''});
        const c = k.querySelector('canvas'), m = k.querySelector('#msg'); if (m) m.textContent = '';
        if (c) { c.removeAttribute('tabindex'); c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(cv, 0, 0); }
        return k;
      });
    };
    const drop1 = (e) => drop({els: [e]});
    // 받아 둔 종목이면 잠깐 그 종목으로 그려서 본뜨고 되돌린다. 한 번에 끝나므로 화면에는 보이지 않는다
    const real = (p) => {
      const d = cache.get(p.code); let tf = wantTf || S.tf;
      if (!d || !d[tf] || !B || !view) return false;
      if (!d[tf].t.length) tf = 'd';
      const k = {D, B, I, view, cross, now, tf: S.tf}, fib = $('#refib').hidden; let ok = false;
      try {
        D = d; B = d[tf]; S.tf = tf; cross = now = null; compute(); head(); size(); home(); head(); paint();
        if (F && !F.prev(D)) $('#chg').textContent = '';
        copy(p); ok = true;
      } catch (e) { console.warn('미리보기', e.message); }
      ({D, B, I, view, cross, now} = k); S.tf = k.tf; $('#refib').hidden = fib; head(); size(); paint();
      return ok;
    };
    // 머무는 동안 양옆 화면을 미리 그려 둔다. 설정·크기·밝기가 바뀌었거나 1분이 지났으면 다시 그린다
    const kept = new Map();
    const mark = (code) => JSON.stringify([code, fonts, wantTf || S.tf, S, W, H, document.documentElement.dataset.theme, document.body.className, !!levels, fav.includes(code), manual[code + ':' + (wantTf || S.tf)], CMP && CMP.state(), mine.of(code), memos[code]]);
    const fresh = (code) => { const k = kept.get(code); return !!k && k.key === mark(code) && Date.now() - k.at < 60000; };
    const forget = (code) => { const k = kept.get(code); if (k) { kept.delete(code); drop(k); } };
    const keep = (code) => { if (fresh(code)) return; forget(code); const k = {code, els: [], key: mark(code), at: Date.now()}; if (real(k)) kept.set(code, k); };
    const fill = (p) => {
      if (fresh(p.code)) { p.els.forEach(drop1); p.els = kept.get(p.code).els; kept.delete(p.code); p.real = true; } else { forget(p.code); p.real = real(p); }
      if (!p.real) {
        copy(p); const v = list.find((q) => q[0] === p.code), h = p.els[0];
        h.querySelector('#nm').textContent = v ? v[1] : p.code; h.querySelector('#code').textContent = F ? '' : p.code; h.querySelector('#now').textContent = ''; memoLine(h, p.code); if (LV) h.querySelector('#trend').style.visibility = 'hidden';
        for (const q of ['#last', '#chg']) h.querySelector(q).textContent = h.querySelector(q).textContent.replace(/\d/g, '0');
      }
      for (const e of p.els) { e.classList.toggle('fake', !p.real); main.append(e); }
    };
    const peek = (code, d) => {
      let p = side.find((q) => q.d === d);
      if (p && p.code === code) return;
      if (p) { drop(p); side = side.filter((q) => q !== p); }
      p = {code, d, els: [], real: false}; side = [...side, p]; fill(p);
      if (!p.real && !F) grab(code).then(() => { if (side.includes(p) && !p.gone && cache.has(code)) { fill(p); place(px); } }).catch(() => {});
    };
    // 옆에 있던 미리보기를 가운데 화면으로 삼는다
    const promote = (p) => {
      const w = main.clientWidth, x = px + p.d * w; if (stay) drop(stay); else parts.forEach((e) => { e.style.transform = move(-p.d * w); e.style.visibility = 'hidden'; });
      side.filter((q) => q !== p).forEach(drop); side = []; stay = p; px = x;
    };
    // 진짜 화면이 준비되면 미리보기와 바꾼다. 가짜였으면 서서히
    const settle = () => {
      const p = stay; stay = null; parts.forEach((e) => { e.style.visibility = ''; }); place(px); if (!p) return;
      if (p.real || calm.matches) { drop(p); return; }
      p.els.forEach((e) => { e.style.transform = move(px); e.animate([{opacity: 1}, {opacity: 0}], {duration: 180, fill: 'forwards'}); }); setTimeout(() => drop(p), 180);
    };

    const order = () => {
      if (F) return Levels.order(fav, null, list.map((v) => v[0]));
      const has = new Set(list.map((v) => v[0])); return Levels.order(fav, levels, list.filter((v) => !v[3]).slice(0, 30).map((v) => v[0]), sort, prices()).filter((c) => has.has(c));
    };
    const next = () => { const o = order(); return [-1, 1].map((d) => Levels.step(o, goal || asked, d, !!F)); };
    // 보던 봉까지 미리 받는다. 못 받으면 open이 안내한다
    const ready = async (code, live) => {
      const tf = wantTf || S.tf;
      if (F || mins(tf)) { await rest(180); if (!live()) return; }   // 빠르게 지나치는 종목은 받지 않는다(1분 요청 한도)
      const d = await grab(code);
      if (F) await F.load(d, tf);
      else if (tf === 'h1' && !d.h1) d.h1 = await fetchJson(`data/${code}.h1.json.gz`);
      else if (mins(tf) && !d.i5) await Minute.load(d, true);
    };
    // 한 종목에 머물면 양옆 종목을 받아 둔다. 선물은 요청 한도가 있어 1분에 여섯 종목까지, 분봉은 넘길 때 받는다
    let timer = 0, spent = [];
    warm = () => {
      clearTimeout(timer); if (!navigator.maxTouchPoints || calm.matches || (navigator.connection && navigator.connection.saveData)) return;
      timer = setTimeout(async () => {
        const at0 = asked, tf = wantTf || S.tf, both = next().reverse(), busy = () => asked !== at0 || goal || document.hidden || s || drag || cross || px || side.length;
        for (const code of [...kept.keys()]) if (!both.includes(code)) forget(code);
        const draw1 = async (code) => { await rest(60); if (!busy()) keep(code); };   // 한 번에 하나씩 그려 화면이 멈추지 않게
        for (const code of both) {
          if (!code || busy()) continue;
          const d = cache.get(code); if (d && (d[tf] || (!F && mins(tf)))) { await draw1(code); continue; }
          if (F) { spent = spent.filter((t) => Date.now() - t < 60000); if (spent.length >= 6) return; spent.push(Date.now()); }
          try {
            const q = await grab(code);
            if (F && !q[tf]) await F.load(q, tf); else if (tf === 'h1' && !q.h1) q.h1 = await fetchJson(`data/${code}.h1.json.gz`);
            await draw1(code);
          } catch (e) { console.warn('미리 받기', e.message); }
        }
      }, F ? 1200 : 600);
    };

    const go = async (to, dir) => {
      const me = ++run, live = () => me === run; goal = to;
      const got = ready(to, live).catch((e) => console.warn('미리 받기', e.message)), slow = setTimeout(() => { if (live()) main.classList.add('wait'); }, 450);
      const p = side.find((q) => q.d === dir);
      if (p) {
        p.gone = true; if (p.real) p.els.forEach((e) => e.classList.add('clear'));
        await glide(-dir * main.clientWidth, 280); if (side.includes(p)) { promote(p); place(px); }
      } else { clear(); place(0); }
      await got; clearTimeout(slow); if (!live()) return;
      await open(to); if (!live()) return;
      await Promise.race([new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))), rest(120)]);   // 새 차트가 그려진 다음에
      if (!live()) return;
      main.classList.remove('wait'); goal = ''; settle(); warm();
    };
    // 넘어가는 동안 이름·가격은 옆으로 나가 있으므로, 움직이지 않는 main에서 받아 자리(세로)로 가린다
    const box = (i) => (stay ? stay.els : parts)[i].getBoundingClientRect();
    const grip = (e) => !e.target.closest('#memoedit') && ((!!e.target.closest('#bar') && !pen.on) || !e.target.closest('#bar') && !e.target.closest('#menu') && e.clientY >= box(0).top && e.clientY < box(2).top);
    let s = null;
    main.addEventListener('pointerdown', (e) => { if (e.isPrimary) s = e.pointerType === 'mouse' || !D || !list.length || !grip(e) ? null : {x: e.clientX, y: e.clientY, on: false, last: [[e.timeStamp, e.clientX]]}; });
    main.addEventListener('pointermove', (e) => {
      if (!s || !e.isPrimary) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (!s.on) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { s = null; return; }
        if (Math.abs(dx) < 8 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
        if (memoFor) memoEnd($('#memoin').value);
        s.on = true; main.setPointerCapture(e.pointerId); s.to = next();
        const p = side.find((q) => q.gone); if (p) promote(p); else clear();   // 넘어가는 중에 또 밀면 들어오던 화면에서 이어 간다
      }
      s.last = [...s.last.filter((q) => e.timeStamp - q[0] < 100), [e.timeStamp, e.clientX]];
      const d = dx < 0 ? 1 : -1, to = s.to[d > 0 ? 1 : 0];
      if (calm.matches) { if (!F && to) grab(to).catch(() => {}); return; }
      if (to) peek(to, d);
      place(to ? dx : dx * 0.25);   // 국내는 양 끝에서 뻑뻑하게, 선물은 끝과 처음이 이어짐
    });
    const end = (e) => {
      const q = s; if (!q || !e.isPrimary) return; s = null; if (!q.on) return;
      const dx = e.clientX - q.x, dir = dx < 0 ? 1 : -1, to = q.to[dir > 0 ? 1 : 0], v = (e.clientX - q.last[0][1]) / Math.max(1, e.timeStamp - q.last[0][0]);
      const far = Math.abs(dx) > main.clientWidth * 0.3, quick = Math.abs(dx) > 35 && -v * dir > 0.3;   // 멀리 밀었거나 빠르게 튕겼을 때만
      if (e.type === 'pointerup' && to && (far || quick)) { go(to, dir); return; }
      if (e.type === 'pointerup' && !to && Math.abs(dx) > 50) note(dir > 0 ? '목록의 마지막 종목이에요.' : '목록의 첫 종목이에요.');
      back(); warm();
    };
    main.addEventListener('pointerup', end); main.addEventListener('pointercancel', end);
  }

  // ---------- 시작 ----------
  new ResizeObserver(() => {
    const wasHome = view && $('#home').hidden;
    if (size() && B) { if (wasHome) home(); else { layout(); clamp(); } if (view) paint(); }   // 캔버스가 비워졌으니 바로 다시 그린다
  }).observe($('#stage'));
  const THEME = {light: '주', dark: '야', system: '시스템'};
  const theme = () => {
    const t = applyTheme(), b = $('#theme'); b.textContent = {light: '☀\uFE0E ', dark: '☾\uFE0E ', system: ''}[t] + THEME[t];
    b.setAttribute('aria-label', `화면 밝기: ${THEME[t]}. 누르면 주, 야, 시스템 순으로 바뀜`);
    readCss(); draw();
  };
  $('#theme').onclick = () => {
    const next = {light: 'dark', dark: 'system', system: 'light'}[applyTheme()];
    try { localStorage.setItem('stock.theme', next); } catch (e) { /* 저장이 막힌 브라우저 */ }
    theme();
  };
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', theme);
  addEventListener('hashchange', () => { const c = location.hash.slice(1); if (c && (!D || c !== D.code) && (!F || list.some((v) => v[0] === c))) open(c); });
  theme(); applyFull(); panel();
  // 글꼴은 쓰는 글자만 나중에 온다. 캔버스는 저절로 안 바뀌니 도착하면 다시 그린다
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => { fonts++; legendState = null; if (D && B && view) { if ($('#home').hidden) home(); else draw(); } });
  if (LV) LV.load().then((x) => { levels = x; if (x) { const m = LV.remember(load(KEY + '.seen', null), x); save(KEY + '.seen', m); seen = m.prev; } renderList(); if (D && B) { head(); draw(); warm(); } });   // 차트는 기다리지 않고 먼저 그린다
  (async () => {
    const h = location.hash.slice(1), known = !F && (/^[0-9A-Z]{6}$/.test(h) ? h : recent[0] || fav[0]);
    // 이미 열 종목을 알면 목록 다운로드와 동시에 차트를 받는다.
    if (known) open(known);
    if (F) list = F.list.map((v) => [v.id, v.name, '', 0, cho(v.name).replace(/\s/g, ''), v.name.toLowerCase().replace(/\s/g, ''), v.part]);
    else try { const j = await fetchJson('data/list.json'); scope = j.scope || ''; px = j.px || null; list = j.items.map((v) => [...v, cho(v[1]).replace(/\s/g, ''), v[1].toLowerCase().replace(/\s/g, '')]); base = `${j.updated} 받음${px ? ' · 목록 가격도 이때 기준' : ''}`; foot(''); } catch (e) { console.error(e); }
    renderList();
    if (F) open([h, recent[0], fav[0], 'BTC'].find((c) => list.some((v) => v[0] === c)));
    else if (!asked) open((list.find((v) => v[0] === '000660') || list[0] || ['000660'])[0]);
    else if (D && B) { panel(); warm(); }   // 목록보다 먼저 그렸으면 지표 창의 비교 종목이 코드로 적혀 있다
  })();
})();
