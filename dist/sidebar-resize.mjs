// Sidebar widths are preferences; constrain the visible layout to the viewport.
export function initSidebarResize() {
  const root = document.documentElement;
  const key = 'margin:sidebar-widths';
  const sides = [
    {name:'left', panel:'pageSidebar', handle:'resizePages', closed:'pages-closed', min:160, max:480},
    {name:'right', panel:'notesSidebar', handle:'resizeNotes', closed:'notes-closed', min:240, max:560},
  ];
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  const desired = {};
  for (const side of sides) {
    const fallback = parseFloat(getComputedStyle(root).getPropertyValue(`--${side.name}`));
    desired[side.name] = Number.isFinite(saved[side.name]) ? saved[side.name] : fallback;
  }
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const visible = side => !document.body.classList.contains(side.closed);
  function sync() {
    const mobile = innerWidth <= 800;
    const widths = sides.map(side => clamp(desired[side.name], side.min, Math.min(side.max, mobile ? innerWidth-40 : side.max)));
    if (!mobile) {
      let excess = sides.reduce((sum, side, i) => sum + (visible(side) ? widths[i] : 0), 0) - (innerWidth-320);
      for (let i=1; i>=0 && excess>0; i--) {
        if (!visible(sides[i])) continue;
        const shrink = Math.min(excess, widths[i]-sides[i].min);
        widths[i] -= shrink; excess -= shrink;
      }
    }
    sides.forEach((side, i) => {
      root.style.setProperty(`--${side.name}`, `${widths[i]}px`);
      const handle = document.getElementById(side.handle);
      const other = sides[1-i];
      const max = mobile ? Math.min(side.max, innerWidth-40) : Math.min(side.max, innerWidth-320-(visible(other) ? widths[1-i] : 0));
      handle.setAttribute('aria-valuemin', side.min);
      handle.setAttribute('aria-valuemax', Math.max(side.min, max));
      handle.setAttribute('aria-valuenow', Math.round(widths[i]));
      handle.setAttribute('aria-valuetext', `${Math.round(widths[i])} 像素`);
    });
  }
  const persist = () => { try { localStorage.setItem(key, JSON.stringify(desired)); } catch {} };
  for (const side of sides) {
    const handle = document.getElementById(side.handle);
    let drag = null;
    const setWidth = width => {
      desired[side.name] = clamp(width, side.min, Number(handle.getAttribute('aria-valuemax')));
      sync();
    };
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || drag) return;
      event.preventDefault();
      drag = {id:event.pointerId, x:event.clientX, width:document.getElementById(side.panel).getBoundingClientRect().width};
      handle.setPointerCapture(event.pointerId);
      handle.focus();
      document.body.classList.add('resizing-sidebar');
    });
    handle.addEventListener('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return;
      setWidth(drag.width + (event.clientX-drag.x)*(side.name==='left' ? 1 : -1));
    });
    const finish = event => {
      if (!drag || drag.id !== event.pointerId) return;
      drag = null;
      if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
      document.body.classList.remove('resizing-sidebar');
      persist();
    };
    for (const type of ['pointerup','pointercancel','lostpointercapture']) handle.addEventListener(type, finish);
    handle.addEventListener('keydown', event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      const current = Number(handle.getAttribute('aria-valuenow'));
      const direction = (event.key==='ArrowRight' ? 1 : -1)*(side.name==='left' ? 1 : -1);
      setWidth(event.key==='Home' ? side.min : event.key==='End' ? Number(handle.getAttribute('aria-valuemax')) : current+direction*(event.shiftKey ? 32 : 8));
      persist();
    });
  }
  window.addEventListener('resize', sync);
  sync();
  return sync;
}
