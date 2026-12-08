// Keep the same document point under the cursor (or viewport center) as pages resize.
export function captureViewportAnchor(scroller, views, point) {
  const root = scroller.getBoundingClientRect();
  const x = point?.x ?? root.left + scroller.clientWidth / 2;
  const y = point?.y ?? root.top + scroller.clientHeight / 2;
  let closest,
    distance = Infinity;
  for (const view of views) {
    const bounds = view.node.getBoundingClientRect();
    const gap = Math.max(bounds.top - y, y - bounds.bottom, 0);
    if (gap < distance) {
      distance = gap;
      closest = { view, x: (x - bounds.left) / bounds.width, y: (y - bounds.top) / bounds.height };
    }
  }
  return closest && { ...closest, screenX: x - root.left, screenY: y - root.top };
}

export function restoreViewportAnchor(scroller, anchor) {
  if (!anchor?.view.node.isConnected) return;
  const root = scroller.getBoundingClientRect();
  const bounds = anchor.view.node.getBoundingClientRect();
  scroller.scrollTo({
    left: scroller.scrollLeft + bounds.left - root.left + anchor.x * bounds.width - anchor.screenX,
    top: scroller.scrollTop + bounds.top - root.top + anchor.y * bounds.height - anchor.screenY,
    behavior: 'instant',
  });
}

export function bindViewportControls({ scope, scroller, canInteract, zoomByWheel, onPanStart }) {
  const isMac = /^Mac/i.test(navigator.userAgentData?.platform || navigator.platform);
  let pan = null;
  function stopPan() {
    if (!pan) return;
    const { pointerId } = pan;
    pan = null;
    scroller.classList.remove('is-panning');
    if (scroller.hasPointerCapture(pointerId)) scroller.releasePointerCapture(pointerId);
  }
  scope.on(
    scroller,
    'wheel',
    (event) => {
      if (!(isMac ? event.metaKey : event.ctrlKey) || !canInteract()) return;
      event.preventDefault();
      if (pan) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? scroller.clientHeight : 1;
      const delta = Math.max(-600, Math.min(600, event.deltaY * unit));
      if (delta) zoomByWheel(Math.exp(-delta * 0.002), { x: event.clientX, y: event.clientY });
    },
    { passive: false },
  );
  scope.on(
    scroller,
    'pointerdown',
    (event) => {
      if (event.button !== 1 || !canInteract()) return;
      event.preventDefault();
      event.stopPropagation();
      stopPan();
      onPanStart();
      pan = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        left: scroller.scrollLeft,
        top: scroller.scrollTop,
      };
      scroller.setPointerCapture(event.pointerId);
      scroller.classList.add('is-panning');
    },
    true,
  );
  scope.on(
    window,
    'pointermove',
    (event) => {
      if (!pan || pan.pointerId !== event.pointerId) return;
      if (!(event.buttons & 4)) return stopPan();
      event.preventDefault();
      event.stopPropagation();
      scroller.scrollTo({
        left: pan.left + pan.x - event.clientX,
        top: pan.top + pan.y - event.clientY,
        behavior: 'instant',
      });
    },
    true,
  );
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    scope.on(
      window,
      type,
      (event) => {
        if (pan?.pointerId === event.pointerId) stopPan();
      },
      true,
    );
  scope.on(window, 'blur', stopPan);
  scope.on(document, 'visibilitychange', () => {
    if (document.hidden) stopPan();
  });
  scope.on(scroller, 'auxclick', (event) => {
    if (event.button === 1) event.preventDefault();
  });
  scope.add(stopPan);
  return stopPan;
}
