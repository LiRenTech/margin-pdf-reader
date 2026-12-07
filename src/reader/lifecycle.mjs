// All long-lived browser resources belong to one mounted reader instance.
export function createScope() {
  const cleanups = [];
  const timers = new Set();
  const frames = new Set();
  const elements = new WeakSet();
  let disposed = false;
  return {
    get disposed() {
      return disposed;
    },
    add(cleanup) {
      cleanups.push(cleanup);
      return cleanup;
    },
    element(element) {
      if (!disposed && element && !elements.has(element)) {
        elements.add(element);
        // Restore property listeners owned by legacy DOM hosts on unmount.
        // React's delegated listeners and original properties are preserved.
        const properties = ['onclick', 'onchange', 'oninput', 'onkeydown', 'onsubmit', 'oncancel'];
        const previous = properties.map((name) => element[name]);
        cleanups.push(() =>
          properties.forEach((name, index) => {
            element[name] = previous[index];
          }),
        );
      }
      return element;
    },
    on(target, type, handler, options) {
      target.addEventListener(type, handler, options);
      cleanups.push(() => target.removeEventListener(type, handler, options));
    },
    timeout(callback, delay) {
      const id = setTimeout(() => {
        timers.delete(id);
        if (!disposed) callback();
      }, delay);
      timers.add(id);
      return id;
    },
    frame(callback) {
      const id = requestAnimationFrame((time) => {
        frames.delete(id);
        if (!disposed) callback(time);
      });
      frames.add(id);
      return id;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const id of timers) clearTimeout(id);
      for (const id of frames) cancelAnimationFrame(id);
      for (const cleanup of cleanups.reverse()) cleanup();
      timers.clear();
      frames.clear();
      cleanups.length = 0;
    },
  };
}
