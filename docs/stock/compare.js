/* 비교: 고른 종목·ETF(3개까지)를 지금 종목과 함께 캔들 아래 칸에 선으로 그린다. 국내 주식만 쓴다(futures.html은 이 파일을 부르지 않는다).
   화면에 보이는 구간의 왼쪽 끝 종가가 0%이고, 밀거나 벌리면 그 구간으로 다시 맞춘다 */
(() => {
  const MAX = 3, KEY = 'stock.cmp', INDEX = ['069500', '229200'];   // 지수 대신 쓰는 ETF: KODEX 200, KODEX 코스닥150
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  // 자리(색)를 지키려고 뺀 자리는 null로 둔다. 하나를 빼도 남은 종목의 색은 그대로다
  const s0 = read(), P = {on: s0.on ? 1 : 0, codes: [0, 1, 2].map((i) => (s0.codes && /^[0-9A-Z]{6}$/.test(s0.codes[i]) ? s0.codes[i] : null))};
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* 저장이 막힌 브라우저 */ } };
  const codes = () => P.codes.filter(Boolean);
  const shows = (tf) => !!P.on && codes().length > 0 && tf[0] !== 'i';   // 5분·30분봉은 다른 종목 것을 받으려면 중계 한도를 더 써서 그리지 않는다
  const has = (c) => P.codes.includes(c);
  const remove = (c) => { P.codes = P.codes.map((x) => (x === c ? null : x)); if (!codes().length) P.on = 0; save(); };
  const add = (c) => { const i = P.codes.indexOf(null); if (i < 0 || has(c)) return false; P.codes[i] = c; P.on = 1; save(); return true; };
  const toggle = () => { P.on = P.on ? 0 : 1; save(); };
  const off = () => { P.on = 0; save(); };

  // 받은 데이터. 실패한 것은 다음에 종목을 바꾸거나 '다시'를 누를 때 또 받는다
  const data = new Map(), bad = new Set(), busy = new Set();
  const id = (c, tf) => (tf === 'h1' ? c + '.h1' : c);
  const load = (tf, me, grab, hour, done) => {
    if (!shows(tf)) return;
    for (const c of codes()) {
      const k = id(c, tf), d = data.get(c);
      if (c === me || busy.has(k) || (d && d[tf])) continue;
      busy.add(k); bad.delete(k);
      (async () => { const x = d || await grab(c); if (tf === 'h1' && !x.h1) x.h1 = await hour(c); data.set(c, x); })()
        .catch((e) => { console.warn('비교', c, e.message); bad.add(k); }).finally(() => { busy.delete(k); done(); });
    }
  };
  // 장중에는 고른 종목도 1분에 한 번 현재가를 받아 오늘 봉을 붙인다. 지금 보는 종목은 stock.js가 따로 받는다
  let redraw = () => {}; const live = [];
  const watch = (tf, me, done) => {
    redraw = done;
    P.codes.forEach((c, i) => {
      live[i] ??= window.Quote.start((k, q) => { const d = data.get(k); if (q && d && window.Quote.merge(d, q)) redraw(); }, 60000);
      live[i](shows(tf) && c && c !== me && data.has(c) ? c : '');
    });
  };
  const failed = (c, tf) => bad.has(id(c, tf));

  /* 지금 종목의 봉 시각(bt)마다 상대 종목의 종가. 거래정지 등으로 그 봉이 없으면 바로 앞 종가를 잇고,
     첫 봉보다 앞이거나 마지막 봉보다 뒤면 null */
  const align = (bt, pt, pc) => {
    const out = new Array(bt.length).fill(null), last = pt[pt.length - 1]; let j = -1;
    for (let i = 0; i < bt.length; i++) { while (j + 1 < pt.length && pt[j + 1] <= bt[i]) j++; if (j >= 0 && bt[i] <= last) out[i] = pc[j]; }
    return out;
  };

  const fmt = (v) => { const a = Math.abs(v), t = a >= 99.95 ? Math.round(a).toLocaleString('ko-KR') : a.toFixed(1); return (+t.replace(/,/g, '') === 0 ? '' : v > 0 ? '+' : '-') + t + '%'; };
  const MARKS = [0, 1, 2, 5, 10, 20, 30, 50, 100, 200, 300, 500, 1000, 2000, 3000, 5000, 10000, 20000, 50000, 100000];
  const TICKS = [...MARKS, ...MARKS.filter((v) => v && v < 100).map((v) => -v), -70, -90, -99];

  // q: {g, css, x, B, I, D, tf, log, from, to, cross, y0, h, W, pw, name(code), short(시각)}
  const paint = (q) => {
    const {g, css, x, B, I, from, to, y0, pw} = q; I.cmp ??= new Map();
    const rows = [{t: '이 종목', col: css.fg, c: B.c, w: 2}];
    P.codes.forEach((c, i) => {
      if (!c || c === q.D.code) return;   // 지금 보는 종목과 같으면 한 번만 그린다
      const d = data.get(c), b = d && d[q.tf], r = {t: q.name(c) || (d && d.name) || c, col: css['cmp' + (i + 1)], w: 1.6};
      if (!b) r.say = failed(c, q.tf) ? '못 받음' : '받는 중';
      else if (!b.t.length) r.say = '이 봉 없음';
      else {
        const a = I.cmp.get(c); r.c = a && a.b === b && a.n === b.t.length && a.end === b.c[b.c.length - 1] && a.v.length === B.t.length ? a.v : align(B.t, b.t, b.c);
        I.cmp.set(c, {b, n: b.t.length, end: b.c[b.c.length - 1], v: r.c});
        const hourly = q.tf[0] === 'h', of = (w) => { const t = w[hourly ? q.tf : 'd'].t, e = t[t.length - 1]; return hourly ? Math.floor(e / 100) : e; }, end = of(d);
        if (end < of(q.D)) r.end = end;   // 1시간·4시간봉의 오늘 치는 지금 보는 종목만 받으므로 상대는 어제까지다
      }
      rows.push(r);
    });
    let mn = 0, mx = 0;
    for (const r of rows) {
      if (!r.c) continue;
      let s = from; while (s <= to && r.c[s] == null) s++;
      if (s > to) { r.say = '이 구간에 없음'; r.c = null; continue; }
      let e = to; while (r.c[e] == null) e--;
      r.s = s; r.e = e; r.lo = r.hi = 0;
      for (let i = s; i <= e; i++) { const v = (r.c[i] / r.c[s] - 1) * 100; r.lo = Math.min(r.lo, v); r.hi = Math.max(r.hi, v); }
      mn = Math.min(mn, r.lo); mx = Math.max(mx, r.hi);
    }

    // 맨 위 글자. 숫자 자리는 이 구간에서 가장 긴 값만큼 잡아 두어 십자선을 옮겨도 줄이 흔들리지 않는다
    const wide = (t) => g.measureText(t).width, cut = (t, m) => { if (wide(t) <= m) return t; while (t && wide(t + '…') > m) t = t.slice(0, -1); return t.trimEnd() + '…'; };
    const room = q.W - 16, at = q.cross ? Math.max(from, Math.min(to, q.cross.i)) : to, half = (room - 12) / 2;
    g.font = '11px ' + css.font; g.textAlign = 'left';
    const items = rows.map((r) => {
      let v = r.say;
      if (r.c) { const i = q.cross ? at : r.e; v = i < r.s || r.c[i] == null ? '—' : fmt((r.c[i] / r.c[r.s] - 1) * 100); }
      const vw = Math.max(wide(v), r.c ? Math.max(wide(fmt(r.lo)), wide(fmt(r.hi)), wide('+88.8%')) : 0);
      const tail = !r.c ? '' : r.s > from ? ` ${q.short(B.t[r.s])}부터` : r.end && r.e < to || r.end && to === B.t.length - 1 ? ` ${q.short(r.end)}까지` : '';
      return {...r, v, vw, tail, tw: wide(tail)};
    });
    const place = (max) => {
      let px = 8, row = 0;
      for (const m of items) { m.n = cut(m.t, max - 17 - m.vw - m.tw); m.nw = wide(m.n); const w = 13 + m.nw + 4 + m.vw + m.tw; if (px > 8 && px + w > 8 + room) { px = 8; row++; } m.x = px; m.row = row; px += w + 12; }
      return {row, px};
    };
    let fit = place(Math.min(room, 260)); if (fit.row) fit = place(half);   // 한 줄에 안 들어가면 두 개씩
    const from0 = q.short(B.t[from], true) + ' 종가 = 0%', fw = wide(from0); let dr = fit.row, dx = fit.px;
    if (dx + fw > 8 + room) { dr++; dx = 8; }
    const t0 = y0 + 18 + dr * 15 + 6, b0 = y0 + q.h - 7;

    g.strokeStyle = css.line; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y0 + 0.5); g.lineTo(q.W, y0 + 0.5); g.stroke();
    const f = q.log ? (v) => Math.log(Math.max(1e-4, 1 + v / 100)) : (v) => v;   // 로그 눈금은 캔들과 같이 따른다
    if (mx - mn < 2) { mx += 1; mn -= 1; }
    const a = f(mn), z = f(mx), yy = (v) => b0 - (f(v) - a) / (z - a) * (b0 - t0);
    const used = []; g.fillStyle = css.mut;
    for (const v of [...TICKS].sort((p, r) => (p ? 1 : 0) - (r ? 1 : 0) || Math.abs(r) - Math.abs(p))) {
      const yv = yy(v); if (v < mn || v > mx || used.some((u) => Math.abs(u - yv) < 14)) continue; used.push(yv);
      const t = (v > 0 ? '+' : '') + v.toLocaleString('ko-KR') + '%'; g.font = '11px ' + css.font; const k = (q.W - pw - 8) / wide(t); if (k < 1) g.font = Math.max(8, 11 * k) + 'px ' + css.font;
      g.strokeStyle = v ? css.line : css.mut; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(0, Math.round(yv) + 0.5); g.lineTo(pw, Math.round(yv) + 0.5); g.stroke(); g.setLineDash([]);
      g.fillText(t, pw + 6, yv);
    }
    g.save(); g.beginPath(); g.rect(0, y0, pw, q.h); g.clip(); g.lineJoin = 'round';
    for (const r of [...items].reverse()) {   // 지금 종목이 맨 위
      if (!r.c) continue;
      const v = (i) => yy((r.c[i] / r.c[r.s] - 1) * 100), dot = (i) => { g.beginPath(); g.arc(x(i), v(i), 3.2, 0, 7); g.fillStyle = r.col; g.fill(); g.lineWidth = 1.5; g.strokeStyle = css.bg; g.stroke(); };
      g.strokeStyle = r.col; g.lineWidth = r.w; g.beginPath(); for (let i = r.s; i <= r.e; i++) if (i === r.s) g.moveTo(x(i), v(i)); else g.lineTo(x(i), v(i)); g.stroke();
      if (r.s > from) dot(r.s);
      if (q.cross ? at >= r.s && at <= r.e : true) dot(q.cross ? at : r.e);
    }
    g.restore();
    g.fillStyle = css.bg; g.fillRect(0, y0 + 2, q.W, 17 + dr * 15);   // 글자 줄에는 눈금선이 지나가지 않게
    g.font = '11px ' + css.font; g.textAlign = 'left';
    for (const m of items) {
      const ty = y0 + 12 + m.row * 15; g.strokeStyle = m.col; g.lineWidth = 3; g.beginPath(); g.moveTo(m.x, ty); g.lineTo(m.x + 9, ty); g.stroke();
      g.fillStyle = css.mut; g.fillText(m.n, m.x + 13, ty); g.fillStyle = m.say ? css.mut : css.fg; g.fillText(m.v, m.x + 17 + m.nw, ty);
      if (m.tail) { g.fillStyle = css.mut; g.fillText(m.tail, m.x + 17 + m.nw + m.vw, ty); }
    }
    g.fillStyle = css.mut; g.fillText(from0, dx, y0 + 12 + dr * 15);
  };
  const state = () => JSON.stringify([P, [...data.keys()], [...bad]]);
  window.Compare = {MAX, INDEX, P, codes, shows, has, add, remove, toggle, off, load, watch, failed, align, fmt, paint, state};
})();
