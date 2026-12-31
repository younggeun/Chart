/* 내가 그은 선: 가로선(h), 추세선(t), 박스(b), 가격 범위(r). 저장과 계산만 하고, 그리기와 누르기는 stock.js가 한다.
   점은 {t, r, p}: t = 봉이 시작한 때(분까지 열두 자리), r = 그은 봉의 길이(분), p = 가격. 그래서 다른 봉에서도 같은 때를 찾는다 */
(() => {
  const MAX = 10, COLORS = 4, KINDS = ['h', 't', 'b', 'r'];
  const LEN = {i1: 1, i5: 5, i30: 30, h1: 60, h4: 240, d: 1440, w: 10080, m: 43200};
  const norm = (t) => { const s = String(t); return +(s.length === 6 ? s + '010000' : s.padEnd(12, '0')); };   // 202612 → 202612010000
  const ms = (t) => Date.UTC(Math.floor(t / 1e8), Math.floor(t / 1e6) % 100 - 1, Math.floor(t / 1e4) % 100, Math.floor(t / 100) % 100, t % 100);

  // 봉 목록 T에서 점의 자리. 받아 둔 것보다 앞이면 음수(봉 간격으로 어림)
  const index = (T, tf, q) => {
    const n = T.length; let lo = 0, hi = n;   // lo: q.t보다 늦게 시작한 첫 봉
    while (lo < hi) { const k = (lo + hi) >> 1; if (norm(T[k]) <= q.t) lo = k + 1; else hi = k; }
    if (!lo) {
      const first = norm(T[0]); if (q.r > LEN[tf] && ms(first) - ms(q.t) < q.r * 6e4) return 0;   // 긴 봉이 덮는 첫날
      const step = n > 1 ? (ms(norm(T[n - 1])) - ms(first)) / (n - 1) : LEN[tf] * 6e4;
      const back = (ms(first) - ms(q.t)) / step; return back < 1 ? 0 : -Math.round(back);
    }
    // 더 긴 봉에서 그은 점은 그 봉이 시작한 뒤의 첫 봉에 놓는다 (주봉의 월요일이 쉬는 날이어도)
    return q.r > LEN[tf] && norm(T[lo - 1]) < q.t ? Math.min(lo, n - 1) : lo - 1;
  };
  const point = (T, tf, i, p) => ({t: norm(T[i]), r: LEN[tf], p});

  // 국내 주식 호가 단위
  const tick = (p) => { const u = p < 2000 ? 1 : p < 5000 ? 5 : p < 20000 ? 10 : p < 50000 ? 50 : p < 200000 ? 100 : p < 500000 ? 500 : 1000; return Math.max(1, Math.round(p / u) * u); };

  /* 자석: 누른 자리 p에서 가장 끌리는 봉의 가격 {i, p, name, x, y, d}. d는 끌림을 셈한 거리라 작을수록 가깝다.
     양옆 세 봉보다 높거나 낮은 꼭짓점은 멀리서도 끌고, 그냥 고가·저가와 시가·종가는 봉이 넓게 벌어졌을 때만 가까이서 끈다.
     촘촘한 차트에서 아무 데나 달라붙지 않게 하려는 것 */
  const magnet = (B, bw, at, xOf, yOf, p) => {
    const n = B.h.length, wide = Math.max(1, Math.ceil(28 / bw)), out = [], top = (i) => { for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) if (B.h[k] > B.h[i]) return false; return true; }, low = (i) => { for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) if (B.l[k] < B.l[i]) return false; return true; };
    const add = (i, v, name, w) => { const px = xOf(i), py = yOf(v); out.push({i, p: v, name, x: px, y: py, d: Math.hypot((px - p.x) * 0.8, py - p.y) * w}); };
    for (let i = Math.max(0, at - wide); i <= Math.min(n - 1, at + wide); i++) {
      const t = top(i), b = low(i);
      if (t) add(i, B.h[i], '고점', 0.6); else if (bw >= 5) add(i, B.h[i], '고가', 1.1);
      if (b) add(i, B.l[i], '저점', 0.6); else if (bw >= 5) add(i, B.l[i], '저가', 1.1);
      if (bw >= 9) { add(i, B.o[i], '시가', 1.5); add(i, B.c[i], '종가', 1.5); }
    }
    return out.reduce((m, q) => (!m || q.d < m.d ? q : m), null);
  };
  /* 가로선의 자석: 가로선은 높이만 맞으면 되니 보이는 봉(from~to) 전부에서 고점·저점을 찾는다.
     양옆으로 더 많은 봉을 이긴 꼭짓점일수록 멀리서 끌고, 높이가 비슷하면 손가락에 가까운 쪽이 이긴다 */
  const level = (B, from, to, xOf, yOf, p, W) => {
    const n = B.h.length; let best = null;
    const rank = (a, i, s) => {   // 양옆에서 몇 봉까지 이기는지. 아직 오른쪽이 덜 찬 최근 봉은 약하게 친다
      let l = 0, r = 0; while (l < 20 && i - l > 0 && (a[i - l - 1] - a[i]) * s <= 0) l++; while (r < 20 && i + r < n - 1 && (a[i + r + 1] - a[i]) * s <= 0) r++;
      return Math.min(i - l === 0 ? Math.max(l, 8) : l, i + r === n - 1 ? Math.max(r, 8) : r);
    };
    for (let i = Math.max(0, from); i <= Math.min(n - 1, to); i++) for (const [a, s, name] of [[B.h, 1, '고점'], [B.l, -1, '저점']]) {
      const y = yOf(a[i]), x = xOf(i), dy = Math.abs(y - p.y); if (dy > 24 || x < 0 || x > W) continue;
      const k = rank(a, i, s); if (k < 6) continue;
      const d = dy * (2.4 - Math.min(20, k) * 0.07) + 4 * Math.abs(x - p.x) / W; if (!best || d < best.d) best = {i, p: a[i], name, x, y, d};
    }
    return best;
  };
  // 끄는 동안의 자석: 안쪽(core)에서는 붙고, 바깥쪽(reach)까지는 거리만큼 서서히 풀린다. 뛰지 않는다
  const pull = (p, m, reach) => { const core = reach * 0.45, k = m.d <= core ? 0 : Math.min(1, (m.d - core) / (reach - core)); return {x: m.x + (p.x - m.x) * k, y: m.y + (p.y - m.y) * k, held: !k}; };

  // 점과 선분 사이 거리
  const dist = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p.x - a.x - k * dx, p.y - a.y - k * dy); };
  // 추세선의 오른쪽 끝: 늦은 점에서 화면 끝까지 잇는다
  const ray = (a, b, right) => { const [s, e] = a.x <= b.x ? [a, b] : [b, a]; return e.x - s.x < 0.5 || e.x >= right ? [s, e] : [s, {x: right, y: e.y + (e.y - s.y) * (right - e.x) / (e.x - s.x)}]; };
  // 누른 곳에서 그림까지. g = {k, a, b}는 화면 좌표. 박스 안쪽은 선보다 뒤로 친다
  const away = (p, g, right) => {
    if (g.k === 'h') return Math.abs(p.y - g.a.y);
    if (g.k === 't') return dist(p, ...ray(g.a, g.b, right));
    const x0 = Math.min(g.a.x, g.b.x), x1 = Math.max(g.a.x, g.b.x), y0 = Math.min(g.a.y, g.b.y), y1 = Math.max(g.a.y, g.b.y);
    const c = [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}], edge = Math.min(...c.map((q, i) => dist(p, q, c[(i + 1) % 4])));
    return p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1 ? Math.min(edge, 11) : edge;
  };

  // 저장. 이상한 값은 버린다
  const okPoint = (q) => !!q && [q.t, q.r, q.p].every(Number.isFinite) && q.p > 0 && String(q.t).length === 12;
  const okShape = (q) => !!q && KINDS.includes(q.k) && okPoint(q.a) && (q.k === 'h' || okPoint(q.b));
  const store = (key) => {
    let all = {}, past = [], who = '';
    try { const j = JSON.parse(localStorage.getItem(key)); if (j && typeof j === 'object') for (const [c, v] of Object.entries(j)) { const a = Array.isArray(v) ? v.filter(okShape).slice(0, MAX) : []; if (a.length) all[c] = a; } } catch (e) { /* 망가졌거나 막힌 저장 */ }
    const of = (code) => all[code] || [];
    const put = (code, v) => { if (v.length) all[code] = v; else delete all[code]; try { localStorage.setItem(key, JSON.stringify(all)); return true; } catch (e) { return false; } };
    return {
      of,
      // 바꾸기 전 모습을 남겨 되돌릴 수 있게 한다. 종목을 바꾸면 되돌리기는 처음부터. 저장하지 못했으면 false
      set: (code, v) => { if (who !== code) { who = code; past = []; } past = [...past, of(code)].slice(-30); return put(code, v); },
      undo: (code) => { if (who !== code || !past.length) return false; put(code, past.pop()); return true; },
      can: (code) => who === code && past.length > 0,
    };
  };
  window.Draw = {MAX, COLORS, LEN, norm, index, point, tick, magnet, level, pull, dist, ray, away, store};
})();
