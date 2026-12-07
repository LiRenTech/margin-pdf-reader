// Preserve stored color IDs so existing annotations keep their palette association.
export const PALETTE = [
  { id: 'yellow', label: '浅灰', fill: '#cccccc', ink: '#737373' },
  { id: 'green', label: '银灰', fill: '#aaaaaa', ink: '#525252' },
  { id: 'pink', label: '石墨灰', fill: '#888888', ink: '#404040' },
  { id: 'blue', label: '炭灰', fill: '#666666', ink: '#262626' },
];
export const colorFor = (id) => PALETTE.find((c) => c.id === id) || PALETTE[0];
export const INK_PALETTE = [
  { id: 'red', label: '红色', fill: '#ef4444', ink: '#ef4444' },
  { id: 'green', label: '绿色', fill: '#22c55e', ink: '#22c55e' },
  { id: 'blue', label: '蓝色', fill: '#3b82f6', ink: '#3b82f6' },
  { id: 'yellow', label: '黄色', fill: '#facc15', ink: '#facc15' },
];
export const isInk = (type) => type === 'draw' || type === 'line';
// Map the former pink ink ID to red without rewriting stored annotations.
export const inkColorFor = (id) =>
  INK_PALETTE.find((c) => c.id === (id === 'pink' ? 'red' : id)) || INK_PALETTE[0];
export const HIGHLIGHT_COLOR = Object.freeze({
  id: 'yellow',
  label: '荧光黄',
  fill: '#fff200',
  ink: '#a68b00',
});
export const annotationColorFor = (note) =>
  note.type === 'highlight'
    ? HIGHLIGHT_COLOR
    : isInk(note.type)
      ? inkColorFor(note.color)
      : colorFor(note.color);
export const inkPoints = (note) => (note.type === 'line' ? [note.start, note.end] : note.points);

// Constrain in viewport space, then store in PDF space to respect the PDF’s native page orientation and zoom.
export function horizontalLineEnd(start, point, viewport) {
  const [, y] = viewport.convertToViewportPoint(...start);
  const [x] = viewport.convertToViewportPoint(...point);
  return viewport.convertToPdfPoint(x, y);
}
export const clone = (value) => structuredClone(value);
export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

// PDF coordinates are independent of browser size, DPR, zoom and rotation.
export function rectangleToQuad(rect, bounds, viewport) {
  return [
    [rect.left, rect.top],
    [rect.right, rect.top],
    [rect.right, rect.bottom],
    [rect.left, rect.bottom],
  ].map(([x, y]) => viewport.convertToPdfPoint(x - bounds.left, y - bounds.top));
}
export function quadToPoints(quad, viewport) {
  return quad.map(([x, y]) => viewport.convertToViewportPoint(x, y).join(',')).join(' ');
}
export function pathData(points, viewport) {
  return points
    .map((p, i) => `${i ? 'L' : 'M'}${viewport.convertToViewportPoint(p[0], p[1]).join(' ')}`)
    .join(' ');
}
export function pointSegmentDistance(point, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const t =
    dx || dy
      ? clamp(((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy), 0, 1)
      : 0;
  return Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy);
}
export function pointInPolygon(p, vertices) {
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const [xi, yi] = vertices[i],
      [xj, yj] = vertices[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}
export function hitAnnotation(note, point, tolerance = 6) {
  if (note.type === 'highlight') return note.quads.some((q) => pointInPolygon(point, q));
  if (note.type === 'note')
    return Math.hypot(point[0] - note.point[0], point[1] - note.point[1]) < tolerance * 2;
  const points = inkPoints(note);
  return points.some((p, i) =>
    i
      ? pointSegmentDistance(point, points[i - 1], p) <= tolerance + note.width / 2
      : Math.hypot(point[0] - p[0], point[1] - p[1]) <= tolerance,
  );
}
export class History {
  constructor() {
    this.past = [];
    this.future = [];
  }
  record(previous) {
    this.past.push(clone(previous));
    if (this.past.length > 80) this.past.shift();
    this.future = [];
  }
  undo(current) {
    if (!this.past.length) return null;
    this.future.push(clone(current));
    return this.past.pop();
  }
  redo(current) {
    if (!this.future.length) return null;
    this.past.push(clone(current));
    return this.future.pop();
  }
}
export class LocalStore {
  constructor() {
    this.ready = new Promise((resolve, reject) => {
      const request = indexedDB.open('yuejian-reader', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('documents', { keyPath: 'id' });
        db.createObjectStore('notes', { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async get(store, id) {
    const db = await this.ready;
    return new Promise((resolve, reject) => {
      const req = db.transaction(store).objectStore(store).get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async put(store, value) {
    const db = await this.ready;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }
}
