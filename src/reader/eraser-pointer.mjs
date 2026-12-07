// Trackpad releases can be reported by a buttonless move or capture loss before
// pointerup. Keep the preview briefly so pointerup can supply its final segment.
export function watchEraserPointer(
  target,
  {
    pointerId,
    move,
    finish,
    cancel,
    schedule = (callback) => setTimeout(callback, 32),
    unschedule = clearTimeout,
  },
) {
  let pending = null;
  const matches = (event) => pointerId() != null && event.pointerId === pointerId();
  function reset() {
    if (pending !== null) {
      unschedule(pending);
      pending = null;
    }
  }
  function complete(event) {
    reset();
    if (pointerId() != null) finish(event);
  }
  function abort() {
    reset();
    if (pointerId() != null) cancel();
  }
  function released() {
    if (pending !== null) return;
    const id = pointerId();
    pending = schedule(() => {
      pending = null;
      if (id != null && pointerId() === id) finish();
    });
  }
  const handlers = {
    pointerdown(event) {
      // A new press proves the preceding gesture ended, even if its up was lost.
      if (matches(event) && event.button === 0) complete();
    },
    pointermove(event) {
      if (!matches(event)) return;
      if (event.buttons & 1) {
        reset();
        move(event);
        return;
      }
      // Coalesced samples may contain the last pressed positions. Never sweep
      // from the last pressed point to the unrelated, buttonless hover point.
      for (const sample of event.getCoalescedEvents?.() || [])
        if (matches(sample) && sample.buttons & 1) move(sample);
      released();
    },
    pointerup(event) {
      if (matches(event) && !(event.buttons & 1)) complete(event);
    },
    lostpointercapture(event) {
      if (matches(event) && !(event.buttons & 1)) released();
    },
    pointercancel(event) {
      if (matches(event)) abort();
    },
    blur: abort,
  };
  for (const [type, handler] of Object.entries(handlers))
    target.addEventListener(type, handler, true);
  return {
    reset,
    dispose() {
      reset();
      for (const [type, handler] of Object.entries(handlers))
        target.removeEventListener(type, handler, true);
    },
  };
}
