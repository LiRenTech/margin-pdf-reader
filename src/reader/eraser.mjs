import { inkPoints, pathData, quadToPoints } from './core.mjs';
import { eraserHits } from './eraser-geometry.mjs';
import { watchEraserPointer } from './eraser-pointer.mjs';
const RADIUS = 8;
function svg(tag, attributes) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}
export function initEraser({ scope, state, commit, onEnd }) {
  let gesture = null;
  function paint() {
    if (!gesture) return;
    for (const view of state.views) {
      if (!view.eraseSvg || !view.rendered) continue;
      view.eraseSvg.replaceChildren();
      for (const note of state.annotations.filter(
        (n) => n.page === view.number && gesture.hits.has(n.id),
      )) {
        if (note.type === 'highlight')
          for (const q of note.quads)
            view.eraseSvg.append(
              svg('polygon', {
                class: 'erase-target',
                points: quadToPoints(q, view.viewport),
                fill: '#fb923c',
                'fill-opacity': '.28',
                stroke: '#f97316',
                'stroke-width': 2,
              }),
            );
        else if (note.type === 'note') {
          const [cx, cy] = view.viewport.convertToViewportPoint(...note.point);
          view.eraseSvg.append(
            svg('circle', {
              class: 'erase-target',
              cx,
              cy,
              r: 15,
              fill: '#fb923c',
              'fill-opacity': '.3',
              stroke: '#f97316',
              'stroke-width': 2,
            }),
          );
        } else {
          const points = inkPoints(note),
            draw = points.length === 1 ? [points[0], [points[0][0] + 0.01, points[0][1]]] : points;
          view.eraseSvg.append(
            svg('path', {
              class: 'erase-target',
              d: pathData(draw, view.viewport),
              fill: 'none',
              stroke: '#f97316',
              'stroke-opacity': '.75',
              'stroke-width': note.width * view.viewport.scale + 5,
              'stroke-linecap': 'round',
              'stroke-linejoin': 'round',
            }),
          );
        }
      }
      const trail = gesture.trails.get(view);
      if (trail)
        view.eraseSvg.append(
          svg('path', {
            class: 'eraser-trail',
            d: trail,
            fill: 'none',
            stroke: '#94a3b8',
            'stroke-opacity': '.4',
            'stroke-width': RADIUS * 2,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
          }),
        );
      const bounds = view.node.getBoundingClientRect(),
        [x, y] = gesture.last;
      if (x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom) {
        view.eraseSvg.append(
          svg('circle', {
            class: 'eraser-cursor',
            cx: x - bounds.left,
            cy: y - bounds.top,
            r: RADIUS,
            fill: '#fff',
            'fill-opacity': '.45',
            stroke: '#111',
            'stroke-width': 1.5,
          }),
        );
      }
    }
  }
  function update(event) {
    if (!gesture) return;
    for (const sample of [...(event.getCoalescedEvents?.() || []), event]) {
      const next = [sample.clientX, sample.clientY],
        previous = gesture.last;
      for (const view of state.views) {
        if (!view.rendered || !view.eraseSvg) continue;
        const b = view.node.getBoundingClientRect();
        if (
          Math.max(previous[0], next[0]) < b.left - RADIUS ||
          Math.min(previous[0], next[0]) > b.right + RADIUS ||
          Math.max(previous[1], next[1]) < b.top - RADIUS ||
          Math.min(previous[1], next[1]) > b.bottom + RADIUS
        )
          continue;
        const a = [previous[0] - b.left, previous[1] - b.top],
          z = [next[0] - b.left, next[1] - b.top];
        const from = view.viewport.convertToPdfPoint(...a),
          to = view.viewport.convertToPdfPoint(...z);
        for (const note of state.annotations)
          if (
            note.page === view.number &&
            !gesture.hits.has(note.id) &&
            eraserHits(note, from, to, RADIUS / view.viewport.scale)
          )
            gesture.hits.add(note.id);
        const end = a[0] === z[0] && a[1] === z[1] ? [z[0] + 0.01, z[1]] : z;
        gesture.trails.set(
          view,
          (gesture.trails.get(view) || '') + `M${a.join(' ')}L${end.join(' ')} `,
        );
      }
      gesture.last = next;
    }
    paint();
  }
  function cancel() {
    pointerEvents.reset();
    if (!gesture) return;
    const previous = gesture;
    gesture = null;
    state.views.forEach((view) => view.eraseSvg?.replaceChildren());
    if (previous.element.hasPointerCapture(previous.pointerId))
      previous.element.releasePointerCapture(previous.pointerId);
    onEnd();
  }
  function start(event, view) {
    if (gesture) return;
    event.preventDefault();
    view.interaction.setPointerCapture(event.pointerId);
    gesture = {
      pointerId: event.pointerId,
      element: view.interaction,
      documentId: state.id,
      last: [event.clientX, event.clientY],
      hits: new Set(),
      trails: new Map(),
    };
    update(event);
  }
  function finish(event) {
    if (!gesture) return;
    if (event) update(event);
    const { hits, documentId } = gesture;
    cancel();
    if (hits.size && documentId === state.id)
      commit(() => {
        state.annotations = state.annotations.filter((note) => !hits.has(note.id));
      });
  }
  const pointerEvents = watchEraserPointer(window, {
    pointerId: () => gesture?.pointerId,
    move: update,
    finish,
    cancel,
  });
  scope.on(document, 'visibilitychange', () => {
    if (document.hidden) cancel();
  });
  scope.add(() => pointerEvents.dispose());
  return { start, cancel, isActive: () => !!gesture };
}
