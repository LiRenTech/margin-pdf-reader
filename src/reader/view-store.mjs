// Only UI snapshots cross into React. PDF proxies, canvases and pointer samples
// stay in the controller, so drawing never rerenders the application tree.
export function createReaderStore() {
  let snapshot = {
    noteEditor: null,
    hasDocument: false,
    name: '',
    demo: false,
    page: 1,
    pageCount: 0,
    tool: 'select',
    color: 'yellow',
    inkColor: 'red',
    width: 2,
    zoom: 'fit',
    canUndo: false,
    canRedo: false,
    headerClosed: false,
  };
  let actions = {};
  const listeners = new Set();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update(patch) {
      if (Object.keys(patch).every((key) => Object.is(snapshot[key], patch[key]))) return;
      snapshot = { ...snapshot, ...patch };
      for (const listener of listeners) listener();
    },
    bind(next) {
      actions = next;
    },
    dispatch(name, ...args) {
      return actions[name]?.(...args);
    },
  };
}
