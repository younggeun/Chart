/* 아티팩트의 dash 기능 중 이 페이지가 쓰는 것만 대신한다. 데이터는 data.json(tools/channel_data.py)에서 읽는다. */
(() => {
  const loaders = {}, calcs = {}, draws = {}, listeners = [], made = new WeakMap();
  const KEY = {ixic: 'monthly', weekly: 'weekly'};
  let store = null, status = 'loading', cache = {};
  let params = {symbol: 'NASDAQ:IXIC'};
  const current = () => store.symbols.find((s) => s.tv === params.symbol);

  const compute = (id) => {
    if (status !== 'ok') return {status, data: calcs[id] ? null : []};
    try {
      if (calcs[id]) {
        const inputs = calcs[id].inputs.map((x) => dash.data(x));
        const bad = inputs.find((x) => x.status !== 'ok');
        return bad ? {status: bad.status, data: null} : {status: 'ok', data: calcs[id].fn(...inputs.map((x) => x.data))};
      }
      const src = current()[KEY[id]];
      if (!src) return {status: 'error', data: []};
      const t = src.date.map((d) => Date.parse(d.length === 7 ? d + '-01' : d) / 1000);
      return {status: 'ok', data: loaders[id]({answer: {bars: {t, c: src.close}}}).rows};
    } catch (e) { console.error(id, e); return {status: 'error', data: calcs[id] ? null : []}; }
  };
  const drawOne = (name) => {
    const d = draws[name];
    if (!d) return;
    for (const el of document.querySelectorAll(`[data-draw="${name}"]`)) {
      if (typeof d === 'function') { d(el); continue; }
      if (!made.has(el)) { el.replaceChildren(); made.set(el, d.mount(el)); }
      d.update(el, made.get(el));
    }
  };
  const all = () => {
    listeners.forEach((f) => f());
    new Set([...document.querySelectorAll('[data-draw]')].map((e) => e.dataset.draw)).forEach(drawOne);
    if (status !== 'loading') document.querySelectorAll('.dash-skeleton').forEach((e) => e.classList.remove('dash-skeleton'));
    const foot = document.getElementById('foot');
    if (status === 'error') foot.textContent = '데이터를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.';
    else if (status === 'ok') foot.textContent = `받은 시각 ${(current().updated || store.generated).replace('T', ' ').slice(0, 16)} KST · 매수 추천 아님`;
  };

  window.dash = {
    colors: ['var(--s0)', 'var(--s1)', 'var(--s2)', 'var(--s3)'],
    loader: (id, o) => { loaders[id] = o.fn; },
    calc: (id, o) => { calcs[id] = o; },
    params: () => params,
    all: () => (status === 'ok' ? store.symbols : null),
    setParams: (p) => {
      params = {...params, ...p}; cache = {};
      if (store) history.replaceState(null, '', '#' + current().key);
      all();
    },
    onData: (f) => { listeners.push(f); f(); },
    data: (id) => (cache[id] = cache[id] || compute(id)),
    draw: (name, f) => { if (f === undefined) drawOne(name); else draws[name] = f; }
  };

  const fromHash = () => { const s = store.symbols.find((x) => x.key === location.hash.slice(1)); if (s) params = {symbol: s.tv}; };
  addEventListener('DOMContentLoaded', async () => {
    all();
    try {
      const r = await fetch('data.json', {cache: 'no-cache'});
      if (!r.ok) throw new Error('HTTP ' + r.status);
      store = await r.json(); fromHash(); status = 'ok';
    } catch (e) { console.error(e); status = 'error'; }
    cache = {}; all();
    let w = innerWidth, timer = null;
    addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { if (innerWidth !== w) { w = innerWidth; all(); } }, 120); });
    addEventListener('hashchange', () => { if (store) { fromHash(); cache = {}; all(); } });
  });
})();
