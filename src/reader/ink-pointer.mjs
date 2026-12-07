// Track the gesture at window level: capture can be lost before a trackpad's
// release, and the release can occur outside the page's interaction element.
export function watchInkPointer(target, { pointerId, move, finish }) {
  const matches = (event) => pointerId() != null && event.pointerId === pointerId();
  const handlers = {
    pointerdown(event) {
      // A new press from the same pointer means the previous release was missed.
      if (event.button === 0 && matches(event)) finish();
    },
    pointermove(event) {
      if (!matches(event)) return;
      if (event.buttons & 1) move(event);
      // Do not extend the line to the unrelated hover position after release.
      else finish();
    },
    pointerup(event) {
      if (matches(event)) finish(event);
    },
    lostpointercapture(event) {
      // While still pressed, continue with window events instead of discarding.
      if (matches(event) && event.buttons === 0) finish();
    },
    pointercancel(event) {
      if (matches(event)) finish();
    },
    blur() {
      if (pointerId() != null) finish();
    },
  };
  for (const [type, handler] of Object.entries(handlers))
    target.addEventListener(type, handler, true);
  return () => {
    for (const [type, handler] of Object.entries(handlers))
      target.removeEventListener(type, handler, true);
  };
}
