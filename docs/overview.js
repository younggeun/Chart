/* 한눈에 비교: 여덟 종목의 채널 위치(σ)와 지난주·4주 전 대비 변화. 채널 계산은 index.html의 fit, wfit과 같은 식. */
(() => {
  const CURVE = 'CRYPTO:BTCUSD';
  const WEEK = 7 / 30.44;   // 한 주를 달로 환산
  const line = (x, y) => {
    const n = x.length, mx = d3.mean(x), my = d3.mean(y);
    const b = d3.sum(x, (v, i) => (v - mx) * (y[i] - my)) / d3.sum(x, (v) => (v - mx) ** 2), a = my - b * mx;
    const s = Math.sqrt(d3.sum(x, (v, i) => (y[i] - a - b * v) ** 2) / (n - 2));
    return (xv, price) => (Math.log(price) - a - b * xv) / s;
  };
  const position = (s, ch) => {
    const w = s.weekly;
    if (!w || w.close.length < 10) return null;
    const src = ch === 'tw' ? w : s.monthly;
    const rows = src.date.map((d, i) => ({d, c: src.close[i], m: i})).filter((r) => r.c > 0 && (ch !== 't11' || r.d >= '2011-01'));
    const curve = s.tv === CURVE && ch !== 'tw';
    const X = (r, back) => {
      if (ch === 'tw') return r.m - back;
      if (!curve) return r.m - back * WEEK;
      return Math.log((Number(r.d.slice(0, 4)) - 2009) * 12 + Number(r.d.slice(5, 7)) - back * WEEK);
    };
    const z = line(rows.map((r) => X(r, 0)), rows.map((r) => Math.log(r.c)));
    const last = rows[rows.length - 1], now = z(X(last, 0), last.c);
    const ago = (k) => now - z(X(last, k), w.close[w.close.length - 1 - k]);
    return {s, price: last.c, now, w1: ago(1), w4: ago(4)};
  };
  window.channelPosition = position;   // 확인용

  const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls || ''; if (text != null) e.textContent = text; return e; };
  const num = (v) => { const t = Math.abs(v).toFixed(1); return (t === '0.0' ? '' : v > 0 ? '+' : '-') + t; };
  const price = (v) => (v < 1000 ? d3.format(',.2f')(v) : d3.format(',')(Math.round(v)));
  window.__nqCh = 't11';

  dash.draw('overview', (box) => {
    const all = dash.all();
    if (!all) { box.replaceChildren(); return; }
    const ch = window.__nqCh, cur = dash.params().symbol;
    const rows = all.map((s) => position(s, ch)).filter(Boolean).sort((a, b) => b.now - a.now);
    const head = el('div', 'ov-row ov-head');
    head.append(el('span', '', '종목'), el('span', 'ov-scale'), el('span', 'ov-n', '위치'), el('span', 'ov-n', '1주'), el('span', 'ov-n', '4주'));
    for (const v of [-2, 0, 2]) { const t = el('i', '', v ? (v > 0 ? '+2σ' : '−2σ') : '추세'); t.style.left = (v + 3) / 6 * 100 + '%'; head.children[1].append(t); }
    box.style.setProperty('--ch', {t71: 'var(--s1)', t11: 'var(--s2)', tw: 'var(--s3)'}[ch]);
    box.replaceChildren(head, ...rows.map((r) => {
      const b = el('button', 'ov-row'), name = el('span', 'ov-name', r.s.short), g = el('span', 'ov-g'), dot = el('i', 'ov-dot');
      b.type = 'button';
      if (r.s.tv === cur) b.setAttribute('aria-current', 'true');
      b.setAttribute('aria-label', `${r.s.short} ${num(r.now)}σ, 지난주 대비 ${num(r.w1)}, 4주 전 대비 ${num(r.w4)}. 차트 보기`);
      name.append(el('small', '', price(r.price)));
      dot.style.left = (Math.max(-3, Math.min(3, r.now)) + 3) / 6 * 100 + '%';
      g.append(el('i', 'ov-b2'), el('i', 'ov-b1'), el('i', 'ov-mid'), dot);
      b.append(name, g, el('span', 'ov-n ov-z', num(r.now) + 'σ'), el('span', 'ov-n', num(r.w1)), el('span', 'ov-n', num(r.w4)));
      b.onclick = () => {
        const pill = document.querySelector(`.nq-sym[data-sym="${r.s.tv}"]`);
        if (pill) pill.click();
        document.getElementById('detail').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
      };
      return b;
    }));
  });
  addEventListener('DOMContentLoaded', () => {
    for (const b of document.querySelectorAll('.nq-ch')) b.addEventListener('click', () => {
      for (const o of document.querySelectorAll('.nq-ch')) o.setAttribute('aria-pressed', String(o === b));
      window.__nqCh = b.dataset.ch;
      for (const n of ['overview', 'chart', 'rank']) dash.draw(n);
    });
  });
  dash.onData(() => requestAnimationFrame(() => {
    const p = document.querySelector('.nq-sym[aria-pressed="true"]'), box = p && p.parentElement;
    if (box) box.scrollLeft += p.getBoundingClientRect().left - box.getBoundingClientRect().left - 60;
  }));
})();
