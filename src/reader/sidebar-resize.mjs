// Sidebar widths are preferences; constrain the visible layout to the viewport.
export function initSidebarResize({
  root: appRoot,
  scope,
  onStart = () => {},
  onEnd = () => {},
} = {}) {
  const root = document.documentElement;
  const workspace = appRoot.querySelector('.workspace');
  const key = 'margin:sidebar-widths';
  const sides = [
    {
      name: 'left',
      panel: 'pageSidebar',
      handle: 'resizePages',
      closed: 'pages-closed',
      min: 160,
      max: 480,
    },
    {
      name: 'right',
      panel: 'notesSidebar',
      handle: 'resizeNotes',
      closed: 'notes-closed',
      min: 240,
      max: 560,
    },
  ];
  for (const side of sides) {
    side.element = appRoot.querySelector(`#${side.panel}`);
    side.control = appRoot.querySelector(`#${side.handle}`);
  }
  let activeDrag = null;
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(key)) || {};
  } catch {}
  const desired = {};
  for (const side of sides) {
    const fallback = parseFloat(getComputedStyle(root).getPropertyValue(`--${side.name}`));
    desired[side.name] = Number.isFinite(saved[side.name]) ? saved[side.name] : fallback;
  }
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const visible = (side) => !document.body.classList.contains(side.closed);
  function sync() {
    const mobile = innerWidth <= 800;
    const widths = sides.map((side) =>
      clamp(desired[side.name], side.min, Math.min(side.max, mobile ? innerWidth - 40 : side.max)),
    );
    if (!mobile) {
      let excess =
        sides.reduce((sum, side, i) => sum + (visible(side) ? widths[i] : 0), 0) -
        (innerWidth - 320);
      for (let i = 1; i >= 0 && excess > 0; i--) {
        if (!visible(sides[i])) continue;
        const shrink = Math.min(excess, widths[i] - sides[i].min);
        widths[i] -= shrink;
        excess -= shrink;
      }
    }
    // Inherited root variables invalidate every PDF text span on each move.
    // Only the grid and the mobile drawers need the changing dimensions.
    const columns = mobile
      ? 'minmax(0, 1fr)'
      : `${visible(sides[0]) ? widths[0] : 0}px minmax(0, 1fr) ${visible(sides[1]) ? widths[1] : 0}px`;
    if (workspace.style.gridTemplateColumns !== columns)
      workspace.style.gridTemplateColumns = columns;
    sides.forEach((side, i) => {
      const width = mobile ? `${widths[i]}px` : '';
      if (side.element.style.width !== width) side.element.style.width = width;
      const handle = side.control;
      const other = sides[1 - i];
      const max = mobile
        ? Math.min(side.max, innerWidth - 40)
        : Math.min(side.max, innerWidth - 320 - (visible(other) ? widths[1 - i] : 0));
      for (const [name, value] of Object.entries({
        'aria-valuemin': side.min,
        'aria-valuemax': Math.max(side.min, max),
        'aria-valuenow': Math.round(widths[i]),
        'aria-valuetext': `${Math.round(widths[i])} 像素`,
      })) {
        if (handle.getAttribute(name) !== String(value)) handle.setAttribute(name, value);
      }
    });
  }
  const persist = () => {
    try {
      localStorage.setItem(key, JSON.stringify(desired));
    } catch {}
  };
  for (const side of sides) {
    const handle = side.control;
    let drag = null,
      frame = null,
      pendingWidth = null;
    const setWidth = (width) => {
      desired[side.name] = clamp(width, side.min, Number(handle.getAttribute('aria-valuemax')));
      sync();
    };
    const flush = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      if (pendingWidth !== null) {
        setWidth(pendingWidth);
        pendingWidth = null;
      }
    };
    const widthAt = (x) => drag.width + (x - drag.x) * (side.name === 'left' ? 1 : -1);
    scope.on(handle, 'pointerdown', (event) => {
      if (event.button !== 0 || activeDrag) return;
      event.preventDefault();
      drag = {
        id: event.pointerId,
        x: event.clientX,
        width: side.element.getBoundingClientRect().width,
      };
      activeDrag = drag;
      handle.setPointerCapture(event.pointerId);
      handle.focus({ preventScroll: true });
      document.body.classList.add('resizing-sidebar');
      onStart();
    });
    scope.on(handle, 'pointermove', (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      // A missing release must not turn a later hover into another resize.
      if (!(event.buttons & 1)) {
        finish(event);
        return;
      }
      pendingWidth = widthAt(event.clientX);
      if (frame === null) frame = scope.frame(flush);
    });
    const finish = (event) => {
      if (!drag || (event.type !== 'blur' && drag.id !== event.pointerId)) return;
      // The release may be the only event carrying the final drag position.
      if (event.type === 'pointerup') pendingWidth = widthAt(event.clientX);
      flush();
      const id = drag.id;
      drag = null;
      activeDrag = null;
      if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
      document.body.classList.remove('resizing-sidebar');
      persist();
      onEnd();
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      scope.on(handle, type, finish);
    scope.on(window, 'blur', finish);
    scope.add(() => {
      if (frame !== null) cancelAnimationFrame(frame);
      if (drag && handle.hasPointerCapture(drag.id)) handle.releasePointerCapture(drag.id);
    });
    scope.on(handle, 'keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const current = Number(handle.getAttribute('aria-valuenow'));
      const direction = (event.key === 'ArrowRight' ? 1 : -1) * (side.name === 'left' ? 1 : -1);
      setWidth(
        event.key === 'Home'
          ? side.min
          : event.key === 'End'
            ? Number(handle.getAttribute('aria-valuemax'))
            : current + direction * (event.shiftKey ? 32 : 8),
      );
      persist();
    });
  }
  scope.on(window, 'resize', sync);
  sync();
  return sync;
}
