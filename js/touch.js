// 手機觸控：瀏覽器一律不自己捲動或縮放，清單的捲動由這裡做。
// 直拿手機時整個畫面是轉 90 度的，瀏覽器自己捲會捲錯方向，也會把整頁拖走。
(function () {
  if (typeof document === 'undefined') return;
  const app = () => document.getElementById('app');
  const local = t => app() && app().classList.contains('rot') ? { x: t.clientY, y: innerWidth - t.clientX } : { x: t.clientX, y: t.clientY };

  // 從手指下面往外找第一個「這個方向捲得動」的區塊
  function scroller(node, horizontal) {
    for (; node && node !== document.body && node.nodeType === 1; node = node.parentElement) {
      const s = getComputedStyle(node), flow = horizontal ? s.overflowX : s.overflowY;
      const more = horizontal ? node.scrollWidth - node.clientWidth : node.scrollHeight - node.clientHeight;
      if (/(auto|scroll)/.test(flow) && more > 1) return node;
    }
    return null;
  }

  let drag = null, frame = 0, quiet = 0;
  const stopGlide = () => { if (frame) cancelAnimationFrame(frame); frame = 0; };
  const key = axis => axis === 'x' ? 'scrollLeft' : 'scrollTop';
  const mine = e => drag && [...e.changedTouches].find(t => t.identifier === drag.id);

  function move(e) {
    if (e.cancelable) e.preventDefault();
    const t = mine(e); if (!t) return;
    const p = local(t);
    if (!drag.moved) {
      const dx = p.x - drag.start.x, dy = p.y - drag.start.y;
      if (Math.hypot(dx, dy) < 8) return;
      drag.moved = true; drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; drag.last = p; drag.time = e.timeStamp;
      drag.el = scroller(drag.target, drag.axis === 'x');
      return;
    }
    const d = p[drag.axis] - drag.last[drag.axis], dt = Math.max(8, e.timeStamp - drag.time);
    // 畫面重畫後原來的清單可能已經換掉
    if (drag.el && !drag.el.isConnected) drag.el = scroller(document.elementFromPoint(t.clientX, t.clientY), drag.axis === 'x');
    if (drag.el) drag.el[key(drag.axis)] -= d;
    drag.v = d / dt; drag.last = p; drag.time = e.timeStamp;
  }

  function end(e) {
    if (!mine(e)) return;
    const d = drag; drag = null; unhook(d);
    if (!d.moved) return;
    quiet = performance.now() + 350;
    if (!d.el || e.timeStamp - d.time > 90) return;
    let v = d.v * 16, pos = d.el[key(d.axis)];
    const glide = () => {
      v *= 0.94; pos -= v;
      if (Math.abs(v) < 0.4 || !d.el.isConnected) { frame = 0; return; }
      d.el[key(d.axis)] = pos;
      frame = requestAnimationFrame(glide);
    };
    frame = requestAnimationFrame(glide);
  }

  const hooks = [['touchmove', move], ['touchend', end], ['touchcancel', end]];
  function unhook(d) { for (const [name, fn] of hooks) d.target.removeEventListener(name, fn); }

  document.addEventListener('touchstart', e => {
    if (frame) quiet = performance.now() + 350; // 清單還在滑的時候按一下只是停下來，不算點按鈕
    stopGlide();
    if (drag && [...e.touches].some(t => t.identifier === drag.id)) return;
    if (drag) unhook(drag);
    const t = e.changedTouches[0], p = local(t);
    // 地圖與儀表的畫布自己處理拖曳
    drag = !t.target.tagName || t.target.tagName === 'CANVAS' ? null : { id: t.identifier, target: t.target, start: p, last: p, time: e.timeStamp, v: 0, moved: false };
    if (drag) for (const [name, fn] of hooks) t.target.addEventListener(name, fn, { passive: false });
  }, { passive: true, capture: true });
  // 其他地方的滑動一律不讓瀏覽器處理
  document.addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false, capture: true });

  // 剛滑完手指放開，不可以順便按到按鈕
  document.addEventListener('click', e => { if (performance.now() < quiet) { e.stopPropagation(); e.preventDefault(); } }, true);

  // iOS 的雙指縮放整頁，以及任何讓整頁或外框位移的情況
  for (const name of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(name, e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  addEventListener('scroll', () => { if (scrollX || scrollY) scrollTo(0, 0); }, { passive: true });
  document.addEventListener('scroll', e => { const n = e.target; if (n && (n === app() || n === document.body) && (n.scrollTop || n.scrollLeft)) n.scrollTop = n.scrollLeft = 0; }, true);
})();
