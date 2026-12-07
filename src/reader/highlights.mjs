// Text selections are viewport rectangles mapped to PDF space (quarter turns).
const rectFor = (quad) => ({
  x0: Math.min(...quad.map((p) => p[0])),
  y0: Math.min(...quad.map((p) => p[1])),
  x1: Math.max(...quad.map((p) => p[0])),
  y1: Math.max(...quad.map((p) => p[1])),
});
const quadFor = (r) => [
  [r.x0, r.y0],
  [r.x1, r.y0],
  [r.x1, r.y1],
  [r.x0, r.y1],
];
function intervals(rects, y) {
  const result = [];
  for (const r of rects.filter((r) => r.y0 < y && r.y1 > y).sort((a, b) => a.x0 - b.x0)) {
    const last = result.at(-1);
    if (last && r.x0 <= last[1]) last[1] = Math.max(last[1], r.x1);
    else result.push([r.x0, r.x1]);
  }
  return result;
}
// Exact rectangle union/difference by horizontal bands; never fills the gaps
// between lines of text or the empty corner of two partially overlapping areas.
export function highlightUnion(quads, excluded = []) {
  const rects = quads.map(rectFor),
    cuts = excluded.map(rectFor);
  const ys = [...new Set([...rects, ...cuts].flatMap((r) => [r.y0, r.y1]))].sort((a, b) => a - b);
  const output = [];
  let previous = new Map();
  for (let i = 1; i < ys.length; i++) {
    const y0 = ys[i - 1],
      y1 = ys[i],
      middle = (y0 + y1) / 2,
      current = new Map();
    let bands = intervals(rects, middle);
    for (const [a, b] of intervals(cuts, middle))
      bands = bands.flatMap(([x0, x1]) =>
        b <= x0 || a >= x1
          ? [[x0, x1]]
          : [
              [x0, Math.min(a, x1)],
              [Math.max(b, x0), x1],
            ].filter(([l, r]) => r > l),
      );
    for (const [x0, x1] of bands) {
      const key = `${x0},${x1}`,
        last = previous.get(key);
      if (last && last.y1 === y0) {
        last.y1 = y1;
        current.set(key, last);
      } else {
        const rect = { x0, x1, y0, y1 };
        output.push(rect);
        current.set(key, rect);
      }
    }
    previous = current;
  }
  return output.map(quadFor);
}
const overlaps = (a, b) =>
  a.x0 <= b.x1 + 0.25 && a.x1 >= b.x0 - 0.25 && a.y0 <= b.y1 + 0.25 && a.y1 >= b.y0 - 0.25;
function joinQuotes(a = '', b = '') {
  if (a.includes(b)) return a;
  if (b.includes(a)) return b;
  for (let n = Math.min(a.length, b.length); n > 0; n--) {
    if (a.endsWith(b.slice(0, n))) return a + b.slice(n);
    if (b.endsWith(a.slice(0, n))) return b + a.slice(n);
  }
  return [a, b].filter(Boolean).join('\n');
}
export function mergeHighlight(annotations, incoming) {
  const existing = annotations.filter((n) => n.type === 'highlight' && n.page === incoming.page);
  // Ignore subpixel selection-rectangle differences after zooming.
  const covered = existing
    .flatMap((n) => n.quads)
    .map((q) => {
      const r = rectFor(q);
      return quadFor({
        x0: r.x0 - 0.25,
        y0: r.y0 - 0.25,
        x1: r.x1 + 0.25,
        y1: r.y1 + 0.25,
      });
    });
  if (!highlightUnion(incoming.quads, covered).length) return annotations;
  const members = [],
    rects = incoming.quads.map(rectFor);
  let candidates = [...existing],
    changed = true;
  while (changed) {
    changed = false;
    candidates = candidates.filter((note) => {
      if (!note.quads.some((q) => rects.some((r) => overlaps(rectFor(q), r)))) return true;
      members.push(note);
      rects.push(...note.quads.map(rectFor));
      changed = true;
      return false;
    });
  }
  const primary = members.find((n) => n.text?.trim()) || members[0];
  const merged = {
    ...(primary || incoming),
    color: 'yellow',
    quads: highlightUnion([...members.flatMap((n) => n.quads), ...incoming.quads]),
    quote: members.reduce((quote, n) => joinQuotes(quote, n.quote), incoming.quote),
    updatedAt: incoming.createdAt,
  };
  // Keep independently written thoughts as independently editable records.
  // Rendering applies opacity once to the union, even for these legacy records.
  const removed = new Set(members.filter((n) => n === primary || !n.text?.trim()).map((n) => n.id));
  return [...annotations.filter((n) => !removed.has(n.id)), merged];
}
export function highlightPath(quads, viewport) {
  return quads
    .map((quad) => {
      let points = quad.map((p) => viewport.convertToViewportPoint(...p));
      const area = points.reduce((sum, p, i) => {
        const next = points[(i + 1) % points.length];
        return sum + p[0] * next[1] - next[0] * p[1];
      }, 0);
      if (area < 0) points = points.reverse();
      return points.map((p, i) => `${i ? 'L' : 'M'}${p.join(' ')}`).join(' ') + 'Z';
    })
    .join(' ');
}
