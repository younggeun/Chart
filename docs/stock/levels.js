/* 스크리너 레벨 가로선(피벗·손절·지지·저항). 규격은 docs/specs/levels.md, 검사는 node tools/levels_check.js
   일·주·월봉 레벨은 스크리너가 매일 만드는 파일에서 읽고, 4시간봉 레벨은 스크리너의 screener/levels.py와 같은 규칙으로 계산한다. */
(function (root) {
  const URL_ = 'https://screener-claude.pages.dev/levels/latest.json';
  const TF = ['H4', 'D', 'W', 'M'], KIND = ['pivot', 'stop', 'support', 'resistance'];   // TF는 작은 봉부터

  // ---------- 파일 ----------
  const text = (v) => (typeof v === 'string' ? v : '');
  // 못 쓰는 파일이면 null
  const parse = (j) => {
    if (!j || typeof j !== 'object' || !j.stocks || typeof j.stocks !== 'object') return null;
    if (j.version !== 1) { console.warn('레벨 파일 version이 1이 아님:', j.version); return null; }
    const stocks = Object.create(null);
    for (const [code, s] of Object.entries(j.stocks)) {
      if (!s || typeof s !== 'object') continue;
      const lines = (Array.isArray(s.lines) ? s.lines : []).filter((x) => x && ['D', 'W', 'M'].includes(x.tf) && KIND.includes(x.kind) && Number.isFinite(x.price) && x.price > 0);
      stocks[code] = {tier: text(s.tier), rank: s.rank, setup: text(s.setup), setup_name: text(s.setup_name), why: text(s.why), lines: lines.map((x) => ({tf: x.tf, kind: x.kind, price: x.price, label: text(x.label), src: text(x.src)}))};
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
  // days: 차트 일봉의 날짜들
  const title = (doc, code, days) => {
    const s = doc && doc.stocks[code];
    if (!s) return {main: '', date: '스크리너 레벨 없음'};
    const [, m, d] = doc.date.split('-');
    return {
      main: [s.tier + (s.rank ? ` ${s.rank}위` : ''), s.setup_name, s.why === s.setup_name ? '' : s.why].filter(Boolean).join(' · '),
      date: `레벨 ${+m}/${+d}` + (stale(doc.date, days) ? ' · 레벨 기준일 오래됨' : ''),
    };
  };

  // ---------- 종목 목록 ----------
  const TIER = ['픽', '관심', '기준미달', '다음 순위'];
  const groups = (doc) => (doc ? TIER.map((t) => [t, Object.keys(doc.stocks).filter((c) => doc.stocks[c].tier === t).sort((a, b) => doc.stocks[a].rank - doc.stocks[b].rank)]) : []);
  const mark = (s) => [s.rank ? `${s.rank}위` : '', s.setup === '셋업 없음' ? '' : s.setup].filter(Boolean).join(' · ');
  // 밀어서 넘기는 순서: 즐겨찾기 → 등급 묶음 → 시가총액 순. 두 군데 있는 종목은 앞의 자리만
  const order = (fav, doc, top) => [...new Set([...fav, ...groups(doc).flatMap((g) => g[1]), ...top])];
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

  const api = {parse, load, defaults, pick, style, combine, spread, stale, title, groups, mark, order, step, swings, merge, h4};
  if (typeof module !== 'undefined') module.exports = api; else root.Levels = api;
})(this);
