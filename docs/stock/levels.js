/* 스크리너 레벨 가로선(피벗·손절·지지·저항). 규격은 docs/specs/levels.md, 검사는 node tools/levels_check.js
   일·주·월봉 레벨은 스크리너가 매일 만드는 파일에서 읽고, 4시간봉 레벨은 스크리너의 screener/levels.py와 같은 규칙으로 계산한다. */
(function (root) {
  const URL_ = 'https://screener-claude.pages.dev/levels/latest.json';
  const TF = ['H4', 'D', 'W', 'M'], KIND = ['pivot', 'stop', 'support', 'resistance'];   // TF는 작은 봉부터

  // ---------- 파일 ----------
  const text = (v) => (typeof v === 'string' ? v : '');
  const ymd = (v) => (/^\d{4}-\d\d-\d\d$/.test(v) ? v : ''), num = (v) => (Number.isFinite(v) ? v : null), won = (v) => (Number.isFinite(v) && v > 0 ? v : null);
  // 지난 픽: 앞서 픽한 종목 중 종가가 아직 손절 자리를 안 깬 것. 이름표만 보인다. 옛 파일에 남은 hold 칸은 읽지 않는다
  const HELD = '지난 픽', OLD = '이어지는 픽';   // OLD: 2026-12-26 전 파일의 이름
  // past: 등급과 상관없이 지난 픽이면 붙는 칸(2026-12-28 저녁부터). 고른 날이 이상해도 지난 픽으로는 본다
  const pasted = (q) => (q && typeof q === 'object' && !Array.isArray(q) ? {date: ymd(q.pick_date)} : null);
  // 이어지는 추세: 시작한 추세가 아직 안 깨진 종목. 사라는 신호가 아니고, base는 손절가가 아니라 추세가 끝나는 기준이다
  const TREND = '이어지는 추세';
  const trending = (q) => (!q || !['진행', '쉬는 중'].includes(q.state) || !ymd(q.date) || !won(q.pivot) ? null
    : {state: q.state, date: q.date, days: num(q.days), setup: text(q.setup), pivot: q.pivot, gain: num(q.gain), base: won(q.base), vol: ['마름', '다시 붙음'].includes(q.vol) ? q.vol : ''});
  // 흐름: 거래량이 붙으며 크게 올랐고 아직 버티는 종목. 사라는 신호가 아니다. top은 60거래일 최고가, sup가 없으면 가까운 지지가 없는 것
  // 강한 종목: 흐름에는 안 걸렸지만 시장보다 강하고 추세가 살아 있는 것. year(1년 최고가)는 목표가가 아니라 위에 남은 벽이고, 돌파선보다 높을 때만 있다
  const FLOW = '흐름', BROKE = '오늘 돌파', STRONG = '강한 종목', FSTATE = [BROKE, '뚫기 직전', '지지 중', '뚫었다 밀림', STRONG], ETC = '그 밖';   // 목록에 놓는 순서
  const flowing = (q) => (!q || !FSTATE.includes(q.state) || !won(q.top) ? null : {state: q.state, top: q.top, fresh: q.new === true, sup: won(q.sup), src: text(q.sup_src), year: won(q.year) > q.top ? q.year : null});
  // 못 쓰는 파일이면 null
  const parse = (j) => {
    if (!j || typeof j !== 'object' || !j.stocks || typeof j.stocks !== 'object') return null;
    if (j.version !== 1) { console.warn('레벨 파일 version이 1이 아님:', j.version); return null; }
    const stocks = Object.create(null);
    for (const [code, s] of Object.entries(j.stocks)) {
      if (!s || typeof s !== 'object') continue;
      const lines = (Array.isArray(s.lines) ? s.lines : []).filter((x) => x && ['D', 'W', 'M'].includes(x.tf) && KIND.includes(x.kind) && Number.isFinite(x.price) && x.price > 0);
      stocks[code] = {tier: s.tier === OLD ? HELD : text(s.tier), rank: s.rank, setup: text(s.setup), setup_name: text(s.setup_name), why: text(s.why), past: pasted(s.past), trend: trending(s.trend), flow: flowing(s.flow), lines: lines.map((x) => ({tf: x.tf, kind: x.kind, price: x.price, label: text(x.label), src: text(x.src)}))};
    }
    return {date: text(j.date), stocks};
  };
  // 페이지를 떠날 때까지 한 번만 받는다. 못 받으면 null
  let got = null;
  const load = () => (got ??= (async () => {
    try {
      const r = await fetch(URL_, {signal: AbortSignal.timeout(15000)});
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return parse(await r.json());
    } catch (e) { console.warn('레벨', e.message); return null; }
  })());

  // ---------- 고르기·모양 ----------
  // 보는 봉마다 처음에 켜 두는 선. P = 피벗·손절
  const defaults = (tf) => ({P: 1, H4: 0, D: 0, W: 0, M: 0, ...({d: {D: 1}, w: {W: 1}, m: {M: 1}}[tf] || {H4: 1, D: 1})});
  const pick = (lines, on) => lines.filter((x) => on[x.kind === 'pivot' || x.kind === 'stop' ? 'P' : x.tf]);
  // 손절은 픽·관심만, 피벗은 픽·관심이거나 흐름이 없을 때만 그린다(흐름이 있으면 돌파선이 그 역할)
  const MAIN = ['픽', '관심'];
  const shown = (s) => (s ? s.lines.filter((x) => MAIN.includes(s.tier) || (x.kind === 'stop' ? false : x.kind !== 'pivot' || !s.flow)) : []);
  const COLOR = {resistance: '#E24B4A', stop: '#E24B4A', pivot: '#BA7517', support: '#1D9E75'};
  const LOOK = {H4: [1, [2, 3]], D: [1.3, []], W: [1.3, [12, 5]], M: [2.2, [9, 5]]};
  const COLOR4 = {resistance: '#E0569B', support: '#1E9BD7'};   // 4시간봉은 일·주·월봉과 색으로도 구분한다
  const style = ({tf, kind, src}) => ({color: tf === 'H4' ? COLOR4[kind] : COLOR[kind], fill: kind === 'stop', width: LOOK[tf][0] + (src === 'both' ? 0.9 : 0), dash: LOOK[tf][1]});
  const WORD = {support: '지지', resistance: '저항'}, SHORT = {H4: '4H', D: '일', W: '주', M: '월'};
  const name = (x, tfs) => (WORD[x.kind] ? tfs.map((t) => SHORT[t]).join('·') + ' ' + WORD[x.kind] : x.label.replace(' · 손절폭 초과', ' 초과'));
  // 가격과 종류가 같은 선은 하나로: 모양은 큰 봉, 이름은 작은 봉부터. 봉을 덜 가리게 이름을 짧게 (예: 4H·일 저항)
  const combine = (lines) => {
    const by = new Map();
    for (const x of [...lines].sort((a, b) => TF.indexOf(a.tf) - TF.indexOf(b.tf))) {
      const k = x.kind + x.price, o = by.get(k);
      by.set(k, {...x, src: o && o.src === 'both' ? 'both' : x.src, tfs: [...(o ? o.tfs : []), x.tf]});
    }
    return [...by.values()].map(({tfs, ...x}) => ({...x, label: name(x, tfs)}));
  };
  // 라벨 자리: ys(작은 값부터)를 gap 이상 떨어지게 위아래로 고르게 밀고 lo~hi 안에 둔다
  const spread = (ys, gap, lo, hi) => {
    const n = ys.length; if (n > 1) gap = Math.min(gap, (hi - lo) / (n - 1));
    const g = [];   // 붙은 라벨끼리 한 덩어리로 묶어 평균 자리에 둔다
    ys.forEach((y, i) => {
      let q = {s: y - i * gap, n: 1};
      while (g.length && g[g.length - 1].s / g[g.length - 1].n > q.s / q.n) { const p = g.pop(); q = {s: p.s + q.s, n: p.n + q.n}; }
      g.push(q);
    });
    return g.flatMap((q) => Array(q.n).fill(Math.max(lo, Math.min(hi - (n - 1) * gap, q.s / q.n)))).map((v, i) => v + i * gap);
  };

  // ---------- 머리 줄 ----------
  const stale = (date, days) => { const t = +date.replace(/\D/g, ''); return days.filter((x) => x > t).length > 3; };
  const place = (s, tier) => (s.rank && tier !== HELD && tier !== FLOW ? `${s.rank}위` : '');   // 지난 픽·흐름의 순위는 뜻이 없다
  // days: 차트 일봉의 날짜들
  const title = (doc, code, days) => {
    const s = doc && doc.stocks[code];
    if (!s) return {main: '', date: '스크리너 레벨 없음'};
    const [, m, d] = doc.date.split('-');
    return {
      main: s.tier === FLOW ? '' : [[s.tier, place(s, s.tier)].filter(Boolean).join(' '), s.setup_name, s.why === s.setup_name ? '' : s.why].filter(Boolean).join(' · '),
      date: `레벨 ${+m}/${+d}` + (stale(doc.date, days) ? ' · 레벨 기준일 오래됨' : ''),
    };
  };

  // ---------- 날짜·숫자 ----------
  const md = (d) => d.split('-').slice(1).map(Number).join('/');
  const signed = (v) => { const s = Math.abs(v).toFixed(1); return (s === '0.0' ? '' : v > 0 ? '+' : '-') + s; };
  // 그날이 들어 있는 봉의 자리. 없으면 -1. 주봉 날짜는 그 주 월요일, 월봉은 연월
  const dayAt = (t, tf, date) => {
    const d = date.replace(/-/g, '');
    if (tf === 'w') { const m = new Date(date + 'T00:00:00Z'); m.setUTCDate(m.getUTCDate() - (m.getUTCDay() + 6) % 7); return t.indexOf(+m.toISOString().slice(0, 10).replace(/-/g, '')); }
    return t.findIndex((v) => String(v).slice(0, 8) === (tf === 'm' ? d.slice(0, 6) : d));
  };

  // ---------- 이어지는 추세 ----------
  const trendHead = (doc, code) => {
    const q = doc && doc.stocks[code] && doc.stocks[code].trend; if (!q) return null;
    const how = !q.setup ? '시작' : /(당일|돌파)$/.test(q.setup) ? q.setup : q.setup + ' 돌파';
    return [TREND, md(q.date) + ' ' + how, q.days === null ? '' : q.days + '일째', q.gain === null ? '' : signed(q.gain) + '%', q.state, q.vol && '거래량 ' + q.vol].filter(Boolean).join(' · ');
  };
  // 사고파는 색(빨강·초록·주황)을 쓰지 않고, 기준 저점은 손절처럼 보이지 않게 흐린 점선으로
  const trendLines = (q, on) => (q && on.trend ? [
    {label: '추세 시작', price: q.pivot, color: '#66789a', fill: false, width: 1, dash: []},
    q.base && {label: '추세 기준 저점', price: q.base, color: '#9a968c', fill: false, width: 1, dash: [2, 3], dim: true},
  ].filter(Boolean) : []);
  // at: 시작한 날이 들어 있는 봉(없으면 -1), from: 옅은 바탕이 시작하는 봉. 받은 봉보다 먼저 시작했으면 처음부터
  const trendSpan = (t, tf, q) => {
    if (!q) return {from: -1, at: -1};
    const at = dayAt(t, tf, q.date), d = q.date.replace(/-/g, '');
    return {from: at >= 0 ? at : t.findIndex((v) => String(v).slice(0, 8) >= d), at};
  };

  // ---------- 흐름 ----------
  // 오늘 돌파면 방금 뚫은 가격이 지지라서 '가까운 지지 없음'을 쓰지 않는다
  // days·vols: 일봉 날짜와 거래량 배수 글자. 상태는 레벨 기준일 것이라 배수도 그날 봉의 것을 쓴다
  const flowHead = (doc, code, days = [], vols = []) => {
    const q = doc && doc.stocks[code] && doc.stocks[code].flow; if (!q) return null;
    const vol = vols[days.indexOf(+doc.date.replace(/\D/g, ''))];
    return [q.state === STRONG ? '' : FLOW, q.state, q.fresh && '새로', !q.sup && q.state !== BROKE && '가까운 지지 없음', vol && '거래량 ' + vol].filter(Boolean).join(' · ');
  };
  // now: 지금 가격. band: 가격 위아래로 칠할 폭
  const FLOWC = {top: '#5a56d6', sup: '#1D7F5F'};
  const flowLines = (q, on, now) => (q && on.flow ? [
    {...(q.state === BROKE ? {label: '지지', tail: '', color: FLOWC.sup} : {label: '돌파선', tail: ` ${signed((q.top / now - 1) * 100)}%`, color: FLOWC.top}), price: q.top, fill: true, width: 2.4, dash: [8, 4], flow: true},
    q.sup && {label: '지지', tail: q.src && ' · ' + q.src, price: q.sup, color: FLOWC.sup, fill: true, width: 2.4, dash: [], band: 0.015, flow: true},
    q.year && {label: '1년 최고가', tail: ` ${signed((q.year / now - 1) * 100)}%`, price: q.year, color: '#8E8BD8', fill: false, width: 1.2, dash: [3, 5], flow: true, year: true},
  ].filter(Boolean) : []);
  // 흐름의 두 가격이 먼저 보이게 기존 지지·저항은 흐리게(faint), 1% 안에 겹치면 이름표도 숨긴다(bare). 1년 최고가와는 저항만 견준다
  const behind = (lines, flow) => (flow.length ? lines.map((x) => (WORD[x.kind] ? {...x, faint: true, bare: flow.some((f) => (!f.year || x.kind === 'resistance') && Math.abs(x.price - f.price) * 100 <= f.price)} : x)) : lines);
  const flowMark = (q) => (q.fresh ? '새로' : '');

  // ---------- 종목 목록 ----------
  const TIER = ['픽', '관심', '기준미달', '다음 순위'];
  // 흐름 묶음도 원래 등급과 별도로 모은다. 등급은 흐름인데 flow를 못 읽었으면 맨 뒤
  const flows = (doc) => {
    const s = doc.stocks, at = (c) => (s[c].flow ? FSTATE.indexOf(s[c].flow.state) : 9);
    const a = Object.keys(s).filter((c) => s[c].flow || s[c].tier === FLOW).sort((x, y) => at(x) - at(y) || (x < y ? -1 : 1)); return a.length ? [[FLOW, a]] : [];
  };
  // 흐름 묶음 안을 상태별로 나눈다. 빈 상태는 뺌
  const flowParts = (doc, codes) => [...FSTATE, ETC].map((t) => [t, codes.filter((c) => (doc.stocks[c].flow ? doc.stocks[c].flow.state : ETC) === t)]).filter((x) => x[1].length);
  // px: {코드: [마지막 가격, 등락률]}. 돌파선까지 몇 % 남았는지, 이미 지났으면 음수, 모르면 null
  const away = (doc, c, px) => { const s = doc && doc.stocks[c], q = s && s.flow, p = px && px[c]; return q && p && p[0] > 0 ? (q.top / p[0] - 1) * 100 : null; };
  // how: '' 기본순, pct 등락률순, gap 돌파선 가까운 순. 값을 모르는 종목은 원래 순서로 맨 뒤
  const arrange = (codes, how, doc, px) => {
    const val = {pct: (c) => (px && px[c] ? -px[c][1] : null), gap: (c) => { const v = away(doc, c, px); return v === null ? null : Math.abs(v); }}[how]; if (!val) return codes;
    return codes.map((c, i) => ({c, i, v: val(c) ?? Infinity})).sort((a, b) => (a.v === b.v ? a.i - b.i : a.v - b.v)).map((x) => x.c);
  };
  const groups = (doc, how, px) => {
    if (!doc) return [];
    const of = (t) => [t, Object.keys(doc.stocks).filter((c) => doc.stocks[c].tier === t).sort((a, b) => doc.stocks[a].rank - doc.stocks[b].rank)], [top, watch, ...rest] = TIER.map(of);
    // 지난 픽은 원래 등급과 별도로 한 번 더 모은다. 최근에 고른 것부터, 날짜를 모르면 뒤에
    const s = doc.stocks, day = (c) => (s[c].past ? s[c].past.date : ''), past = Object.keys(s).filter((c) => s[c].past || s[c].tier === HELD).sort((a, b) => (day(a) === day(b) ? (a < b ? -1 : 1) : day(a) > day(b) ? -1 : 1));
    return [top, ...(past.length ? [[HELD, past]] : []), watch, ...flows(doc), ...rest].map(([t, a]) => [t, t === FLOW ? flowParts(doc, arrange(a, how, doc, px)).flatMap((x) => x[1]) : arrange(a, how, doc, px)]);
  };
  // 이 기기에서 본 레벨 파일 두 개(prev 앞의 것, cur 지금 것)의 등급과 흐름 상태. 새 날짜가 오면 하나씩 밀린다
  const remember = (old, doc) => {
    const good = (q) => (q && typeof q.date === 'string' && q.s && typeof q.s === 'object' ? q : null), was = good(old && old.cur), prev = good(old && old.prev);
    const cur = {date: doc.date, s: Object.fromEntries(Object.entries(doc.stocks).map(([c, s]) => [c, [s.tier, s.flow ? s.flow.state : '']]))};
    return !was ? {prev: null, cur} : was.date > doc.date ? old : {prev: was.date === doc.date ? prev : was, cur};
  };
  // 그 묶음에서 앞의 파일과 달라진 점. 등급이 자주 오가는 기준미달·다음 순위에는 붙이지 않는다
  const moved = (old, doc, c, tier) => {
    if (!old || !(tier === FLOW || MAIN.includes(tier))) return '';
    const s = doc.stocks[c], now = tier === FLOW ? (s.flow ? s.flow.state : '') : s.tier, was = Array.isArray(old[c]) ? old[c][tier === FLOW ? 1 : 0] : '';
    return !now || now === was ? '' : was ? '전: ' + was : '새로';
  };
  const mark = (s, tier = s.tier) => [place(s, tier), s.setup === '셋업 없음' ? '' : s.setup].filter(Boolean).join(' · ');
  // 밀어서 넘기는 순서: 즐겨찾기 → 등급 묶음 → 시가총액 순. 두 군데 있는 종목은 앞의 자리만
  const order = (fav, doc, top, how, px) => [...new Set([...arrange(fav, how, doc, px), ...groups(doc, how, px).flatMap((g) => g[1]), ...top])];
  // loop: 끝에서 처음으로, 처음에서 끝으로 이어짐
  const step = (codes, cur, d, loop) => { const i = codes.indexOf(cur), n = codes.length; return (i < 0 ? codes[0] : codes[loop && n > 1 ? (i + d + n) % n : i + d]) || null; };

  // ---------- 4시간봉 계산 (screener/levels.py를 옮긴 것) ----------
  const K = 3, MERGE = 1, SWING = 240, VP = 120, BINS = 40, TOP = 6, MAX = 3;
  const round = (v) => { const f = Math.floor(v), r = v - f; return r > 0.5 || (r === 0.5 && f % 2) ? f + 1 : f; };   // 파이썬처럼 .5는 짝수로
  const swings = (b, k) => {
    const lows = [], highs = [];
    for (let i = k; i < b.l.length - k; i++) {
      if (b.l[i] === Math.min(...b.l.slice(i - k, i + k + 1))) lows.push(b.l[i]);
      if (b.h[i] === Math.max(...b.h.slice(i - k, i + k + 1))) highs.push(b.h[i]);
    }
    return [...lows, ...highs];
  };
  const nodes = (b) => {
    const lo = Math.min(...b.l), hi = Math.max(...b.h);
    if (hi <= lo) return [lo];
    const step = (hi - lo) / BINS, vol = Array(BINS).fill(0), at = (p) => Math.min(BINS - 1, Math.trunc((p - lo) / step));
    b.c.forEach((c, i) => { const x = at(b.l[i]), y = at(b.h[i]); for (let k = x; k <= y; k++) vol[k] += c * b.v[i] / (y - x + 1); });
    const mean = vol.reduce((s, v) => s + v, 0) / BINS;
    return vol.map((v, i) => i).filter((i) => vol[i] >= mean && vol[i] >= (vol[i - 1] || 0) && vol[i] >= (vol[i + 1] || 0))
      .sort((x, y) => vol[y] - vol[x]).slice(0, TOP).map((i) => lo + (i + 0.5) * step);
  };
  // [가격, swing|volume] 목록을 가격 순으로 놓고 묶음 첫 가격에서 pct% 안이면 한 선으로
  const merge = (cands, pct) => {
    const out = [];
    for (const [p, s] of [...cands].sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))) {
      const g = out[out.length - 1];
      if (g && (p / g[0][0] - 1) * 100 <= pct) g.push([p, s]); else out.push([[p, s]]);
    }
    return out.map((g) => [g.reduce((s, x) => s + x[0], 0) / g.length, g.every((x) => x[1] === g[0][1]) ? g[0][1] : 'both']);
  };
  const h4 = (B) => {
    if (!B || B.c.length < 2 * K + 1) return [];
    const last = (n) => Object.fromEntries(['h', 'l', 'c', 'v'].map((k) => [k, B[k].slice(-n)]));
    const all = merge([...swings(last(SWING), K).map((p) => [p, 'swing']), ...nodes(last(VP)).map((p) => [p, 'volume'])], MERGE), c = round(B.c[B.c.length - 1]);
    const side = (kind, word, xs) => xs.slice(0, MAX).map(([p, src], i) => ({tf: 'H4', kind, price: round(p), label: `4H ${word}${i + 1}`, src}));
    return [...side('support', '지지', all.filter((x) => round(x[0]) < c).reverse()), ...side('resistance', '저항', all.filter((x) => round(x[0]) > c))];
  };

  const api = {parse, load, md, defaults, pick, shown, style, combine, spread, stale, title, trendHead, trendLines, trendSpan, flowHead, flowLines, flowMark, flowParts, behind, away, arrange, groups, remember, moved, mark, order, step, swings, merge, h4};
  if (typeof module !== 'undefined') module.exports = api; else root.Levels = api;
})(this);
