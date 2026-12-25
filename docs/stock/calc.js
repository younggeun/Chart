/* 지표 계산. 화면과 떨어져 있어 node에서도 시험할 수 있다. 값이 없는 자리는 null. */
(function (root) {
  const sma = (c, n) => {
    const out = new Array(c.length).fill(null);
    let s = 0;
    for (let i = 0; i < c.length; i++) { s += c[i]; if (i >= n) s -= c[i - n]; if (i >= n - 1) out[i] = s / n; }
    return out;
  };
  // 첫 값은 n개 평균, 그 뒤는 지수평균. 앞쪽 null은 건너뛴다
  const ema = (c, n) => {
    const out = new Array(c.length).fill(null), k = 2 / (n + 1);
    let s = 0, m = 0, e = null;
    for (let i = 0; i < c.length; i++) {
      if (c[i] == null) continue;
      if (e == null) { s += c[i]; if (++m === n) out[i] = e = s / n; } else out[i] = e = e + k * (c[i] - e);
    }
    return out;
  };
  const rsi = (c, n = 14) => {
    const out = new Array(c.length).fill(null);
    let u = 0, d = 0;
    for (let i = 1; i < c.length; i++) {
      const x = c[i] - c[i - 1], up = Math.max(x, 0), dn = Math.max(-x, 0);
      if (i <= n) { u += up / n; d += dn / n; } else { u = (u * (n - 1) + up) / n; d = (d * (n - 1) + dn) / n; }
      if (i >= n) out[i] = u + d === 0 ? 50 : Math.min(100, 100 * u / (u + d));
    }
    return out;
  };
  const macd = (c, a = 12, b = 26, s = 9) => {
    const x = ema(c, a), y = ema(c, b), line = c.map((_, i) => (x[i] == null || y[i] == null ? null : x[i] - y[i]));
    const signal = ema(line, s);
    return {line, signal, hist: line.map((v, i) => (v == null || signal[i] == null ? null : v - signal[i]))};
  };
  // MACD가 시그널을 넘은 봉. up: 위로 넘음
  const crosses = (m) => {
    const out = [];
    for (let i = 1; i < m.hist.length; i++) {
      const a = m.hist[i - 1], b = m.hist[i]; if (a == null) continue;
      if (a <= 0 && b > 0) out.push({i, up: true}); else if (a >= 0 && b < 0) out.push({i, up: false});
    }
    return out;
  };
  /* SQZMOM: 볼린저밴드(n, 표준편차 1.5배)가 켈트너채널(n, 하루 변동폭 평균의 1.5배) 안에 들어가면 변동이 눌린 것(on).
     막대 v는 종가가 최근 n봉의 가운데(최고·최저의 중간과 평균의 중간)에서 떨어진 거리를 n봉 직선으로 고른 끝값.
     트레이딩뷰 원본은 두 배수가 모두 1.5로 계산된다. run: 같은 상태가 이어진 봉 수 */
  const squeeze = (h, l, c, n = 20) => {
    const N = c.length, mid = sma(c, n), on = new Array(N).fill(null), run = new Array(N).fill(0), v = new Array(N).fill(null), d = new Array(N).fill(null);
    const tr = c.map((_, i) => (i ? Math.max(h[i], c[i - 1]) - Math.min(l[i], c[i - 1]) : 0));
    for (let i = n - 1; i < N; i++) {
      let hi = -Infinity, lo = Infinity, q = 0, r = 0;
      for (let j = i - n + 1; j <= i; j++) { hi = Math.max(hi, h[j]); lo = Math.min(lo, l[j]); q += (c[j] - mid[i]) ** 2; r += tr[j]; }
      d[i] = c[i] - ((hi + lo) / 2 + mid[i]) / 2;
      if (i >= n) { on[i] = Math.sqrt(q / n) < r / n; run[i] = on[i] === on[i - 1] ? run[i - 1] + 1 : 1; }   // 배수가 같아 약분된다
      if (i >= 2 * n - 2) {
        let sy = 0, sxy = 0; for (let k = 0; k < n; k++) { const y = d[i - n + 1 + k]; sy += y; sxy += k * y; }
        const mx = (n - 1) / 2, b = (sxy - mx * sy) / (n * (n * n - 1) / 12); v[i] = sy / n + b * (n - 1 - mx);
      }
    }
    return {on, run, v};
  };
  // 지그재그 점마다 앞의 같은 쪽 점과 견준 이름. 고점: HH(높아짐)·LH(낮아짐), 저점: HL·LL, 같으면 EQ
  const swings = (Z) => Z.map((q, k) => { const p = Z[k - 2]; return {...q, t: !p ? '' : q.p === p.p ? 'EQ' : (q.p > p.p ? 'H' : 'L') + (q.top ? 'H' : 'L')}; }).filter((q) => q.t);
  const drawdown = (h, c) => { let m = 0; return c.map((v, i) => { m = Math.max(m, h[i]); return (v / m - 1) * 100; }); };
  const atr = (h, l, c, n = 14) => {
    const out = [];
    let a = 0;
    for (let i = 0; i < c.length; i++) {
      const tr = i ? Math.max(h[i], c[i - 1]) - Math.min(l[i], c[i - 1]) : h[i] - l[i];
      a = i < n ? (a * i + tr) / (i + 1) : (a * (n - 1) + tr) / n;
      out.push(a);
    }
    return out;
  };
  /* 지그재그: 끝점에서 평소 변동폭(ATR%)의 mult배 이상 되돌리면 꺾인 것으로 확정.
     파동이 시작된 점을 도로 깨도 꺾인 것으로 본다.
     마지막 점은 아직 확정되지 않은 끝점(ok:false). */
  const zigzag = (h, l, c, mult) => {
    const n = c.length, A = atr(h, l, c), P = [];
    if (n < 5) return P;
    // 꺾인 뒤 확정될 때까지 사이의 진짜 끝점
    const far = (a, s, e, d) => { let k = e; for (let j = e; j >= s; j--) if ((a[j] - a[k]) * d > 0) k = j; return k; };
    let dir = 0, hi = 0, lo = 0;
    for (let i = 1; i < n; i++) {
      const th = Math.min(0.6, Math.max(0.03, mult * A[i] / c[i]));
      if (dir >= 0 && h[i] > h[hi]) { hi = i; if (dir > 0) continue; }
      if (dir <= 0 && l[i] < l[lo]) { lo = i; if (dir < 0) continue; }
      if (dir >= 0 && hi < i && (l[i] < h[hi] * (1 - th) || (P.length && l[i] < P[P.length - 1].p))) { P.push({i: hi, p: h[hi], top: true, ok: true}); dir = -1; lo = far(l, hi + 1, i, -1); }
      else if (dir <= 0 && lo < i && (h[i] > l[lo] / (1 - th) || (P.length && h[i] > P[P.length - 1].p))) { P.push({i: lo, p: l[lo], top: false, ok: true}); dir = 1; hi = far(h, lo + 1, i, 1); }
    }
    if (dir > 0) P.push({i: hi, p: h[hi], top: true, ok: false});
    if (dir < 0) P.push({i: lo, p: l[lo], top: false, ok: false});
    return P;
  };
  /* 피보나치 자동 기준: from~to 봉의 최고점과 최저점. 먼저 나온 쪽이 a(100%), 나중이 b(0%). */
  const rangeFib = (h, l, from, to) => {
    let x = from, n = from;
    for (let i = from; i <= to; i++) { if (h[i] >= h[x]) x = i; if (l[i] <= l[n]) n = i; }
    if (x === n) return null;
    const top = {i: x, p: h[x], top: true}, low = {i: n, p: l[n], top: false};
    return x < n ? {a: top, b: low} : {a: low, b: top};
  };
  const LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  /* FVG: 아직 메워지지 않은 구간만. 처음 폭이 ATR의 min배보다 작은 것은 뺀다. */
  const fvg = (h, l, c, min = 0.3) => {
    const A = atr(h, l, c);
    let open = [];
    for (let i = 2; i < c.length; i++) {
      for (const g of open) { if (g.up) g.hi = Math.min(g.hi, l[i]); else g.lo = Math.max(g.lo, h[i]); }
      open = open.filter((g) => g.hi > g.lo);
      if (l[i] - h[i - 2] > min * A[i]) open.push({i: i - 1, up: true, lo: h[i - 2], hi: l[i]});
      if (l[i - 2] - h[i] > min * A[i]) open.push({i: i - 1, up: false, lo: h[i], hi: l[i - 2]});
    }
    return open;
  };
  const nearFvg = (gaps, price, k = 3) => {
    const mid = (g) => (g.lo + g.hi) / 2, by = (a, b) => Math.abs(mid(a) - price) - Math.abs(mid(b) - price);
    return [...gaps.filter((g) => mid(g) >= price).sort(by).slice(0, k), ...gaps.filter((g) => mid(g) < price).sort(by).slice(0, k)];
  };
  /* 구조: 지그재그로 확정된 고점·저점을 종가가 처음 넘은 봉. 직전과 같은 방향이면 BOS, 반대로 처음 깨면 CHoCH.
     새 고점(저점)이 확정되면 앞의 것은 더 보지 않는다. */
  const structure = (c, Z) => {
    const ev = [];
    Z.forEach((q, j) => {
      if (!q.ok) return;
      const end = j + 2 < Z.length ? Z[j + 2].i : c.length - 1;
      for (let i = q.i + 1; i <= end; i++) if (q.top ? c[i] > q.p : c[i] < q.p) { ev.push({from: q.i, i, p: q.p, up: q.top}); break; }
    });
    ev.sort((a, b) => a.i - b.i);
    ev.forEach((e, k) => { e.turn = k > 0 && ev[k - 1].up !== e.up; });
    return ev;
  };
  /* 오더블록: 구조를 깬 움직임이 출발하기 직전의 마지막 반대색 캔들(고가~저가).
     깬 뒤 종가가 반대편으로 뚫고 나가면 없앤다. */
  const orderBlocks = (o, h, l, c, ev) => {
    const out = [], used = new Set();
    for (const e of ev) {
      let k = e.from + 1;
      for (let i = k; i <= e.i; i++) if (e.up ? l[i] <= l[k] : h[i] >= h[k]) k = i;
      while (k > e.from && !(e.up ? c[k] < o[k] : c[k] > o[k])) k--;
      if (k <= e.from || used.has(k)) continue;
      let live = true;
      for (let i = e.i + 1; i < c.length && live; i++) if (e.up ? c[i] < l[k] : c[i] > h[k]) live = false;
      if (live) { used.add(k); out.push({i: k, up: e.up, lo: l[k], hi: h[k], at: e.i}); }
    }
    return out;
  };
  /* 거래량이 평소의 몇 배인지: 앞선 n개 봉의 평균과 비교. 시간봉은 장 시작·마감에 늘 몰리므로 같은 시각끼리 비교한다. */
  const volRatio = (v, t, intra, n = 20) => {
    const past = {};
    return v.map((x, i) => {
      const q = (past[intra ? t[i] % intra : 0] ??= []), m = q.length >= n ? q.reduce((a, b) => a + b, 0) / n : 0;
      q.push(x); if (q.length > n) q.shift();
      return m > 0 ? x / m : null;
    });
  };
  // 거래량 글자. 판정(강함·약함)은 붙이지 않고 숫자만
  const times = (r) => (r == null ? '' : (r >= 9.95 ? Math.round(r) : r.toFixed(1)) + '배');
  const amount = (v) => {
    const n = (x, d) => x.toLocaleString('ko-KR', {maximumFractionDigits: d});
    return v >= 99995000 ? n(v / 1e8, v < 9.95e8 ? 1 : 0) + '억' : v >= 10000 ? n(v / 1e4, 0) + '만' : n(v, v < 100 ? 2 : 0);
  };
  // going: 아직 안 끝난 봉. 하루가 덜 지나 배수가 낮게 나온다
  const volWord = (v, r, going) => `거래량 ${amount(v)}` + (r == null ? '' : ` · ${going ? '지금까지 ' : ''}평소의 ${times(r)}`);
  // 막대 위에 숫자를 쓸 봉: 3배 이상, 큰 것부터 여섯 개
  const volPeaks = (vr, from, to) => vr.map((r, i) => i).filter((i) => i >= from && i <= to && vr[i] >= 3).sort((a, b) => vr[b] - vr[a]).slice(0, 6);
  /* 매물대: from~to 봉의 거래량을 고가~저가에 고르게 나눠 담은 추정치. 칸은 같은 비율(%) 간격이라 눈금 종류와 상관없다.
     poc=가장 두꺼운 칸, val~vah=poc에서 두꺼운 쪽으로 넓혀 거래량의 70%를 담은 구간 */
  const profile = (B, from, to, bins = 100, share = 0.7) => {
    let lo = Infinity, hi = 0, sum = 0;
    for (let i = from; i <= to; i++) { lo = Math.min(lo, B.l[i]); hi = Math.max(hi, B.h[i]); sum += B.v[i]; }
    if (!(hi > lo) || !(sum > 0)) return null;
    const st = Math.log(hi / lo) / bins, v = new Array(bins).fill(0), at = (k) => lo * Math.exp(k * st);
    for (let i = from; i <= to; i++) {
      const a = Math.log(B.l[i] / lo) / st, b = Math.log(B.h[i] / lo) / st;
      if (b - a < 1e-6) { v[Math.min(bins - 1, Math.floor(a))] += B.v[i]; continue; }
      for (let k = Math.floor(a); k < Math.min(bins, b); k++) v[k] += B.v[i] * Math.max(0, Math.min(b, k + 1) - Math.max(a, k)) / (b - a);
    }
    let p = 0; for (let k = 1; k < bins; k++) if (v[k] > v[p]) p = k;
    let l = p, h = p, got = v[p];
    while (got < sum * share && (l > 0 || h < bins - 1)) { if (h < bins - 1 && (l === 0 || v[h + 1] >= v[l - 1])) got += v[++h]; else got += v[--l]; }
    return {v, at, l, h, max: v[p], poc: at(p + 0.5), vah: at(h + 1), val: at(l)};
  };
  const api = {sma, ema, rsi, macd, crosses, squeeze, swings, drawdown, atr, zigzag, rangeFib, LEVELS, fvg, nearFvg, structure, orderBlocks, volRatio, times, amount, volWord, volPeaks, profile};
  if (typeof module !== 'undefined') module.exports = api; else root.Calc = api;
})(this);
