/* 테스트 주소의 전/후 단추. 전 = 지금 main(/before/), 후 = 이 브랜치. 주소와 저장된 설정이 같아 보던 종목·봉·지표 그대로 바뀐다.
   종목 목록을 펴 놓고 눌렀으면 목록도 다시 편다. 끌어서 옮길 수 있다. */
(() => {
  const old = location.pathname.startsWith('/before/'), KEY = 'preview.list', POS = 'preview.pos';
  const box = document.createElement('div'), css = document.createElement('style');
  css.textContent = '#pv{position:fixed;z-index:99;right:10px;top:calc(3px + env(safe-area-inset-top));display:flex;padding:3px;border-radius:19px;background:#5236c4;box-shadow:0 2px 10px #0005;touch-action:none;user-select:none;-webkit-user-select:none}body:has(#find.open) #pv{top:auto;bottom:calc(14px + env(safe-area-inset-bottom))}#pv button{min-width:46px;height:32px;padding:0 12px;border:0;border-radius:16px;background:none;color:#fff;font:600 14px/1 sans-serif}#pv button[aria-pressed=true]{background:#fff;color:#5236c4}';
  box.id = 'pv'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', '바꾸기 전과 후 비교');
  const place = (p) => { if (!p) return; const w = box.offsetWidth, h = box.offsetHeight; box.style.right = box.style.bottom = 'auto'; box.style.left = Math.max(0, Math.min(innerWidth - w, p.x)) + 'px'; box.style.top = Math.max(0, Math.min(innerHeight - h, p.y)) + 'px'; };
  let drag = null, moved = false;
  const go = (toOld) => {
    if (moved || toOld === old) return;
    const find = document.getElementById('find'); if (find && find.classList.contains('open')) sessionStorage.setItem(KEY, '1');
    const path = old ? location.pathname.slice(7) : location.pathname; location.href = (toOld ? '/before' : '') + path + location.hash;
  };
  for (const [name, v] of [['전', true], ['후', false]]) { const b = document.createElement('button'); b.textContent = name; b.setAttribute('aria-pressed', v === old); b.onclick = () => go(v); box.append(b); }
  box.addEventListener('pointerdown', (e) => { const r = box.getBoundingClientRect(); drag = {x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top}; moved = false; });
  addEventListener('pointermove', (e) => { if (!drag || (!moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8)) return; moved = true; const p = {x: e.clientX - drag.dx, y: e.clientY - drag.dy}; place(p); sessionStorage.setItem(POS, JSON.stringify(p)); });
  addEventListener('pointerup', () => { drag = null; }); addEventListener('pointercancel', () => { drag = null; });
  document.head.append(css); document.body.append(box);
  try { place(JSON.parse(sessionStorage.getItem(POS))); } catch (e) { sessionStorage.removeItem(POS); }
  if (sessionStorage.getItem(KEY)) { sessionStorage.removeItem(KEY); const n = document.getElementById('name'); if (n) n.click(); }
})();
