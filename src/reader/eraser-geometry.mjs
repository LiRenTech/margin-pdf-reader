import { inkPoints, pointSegmentDistance, pointInPolygon } from './core.mjs';
function segmentDistance(a, b, c, d) {
  const ux = b[0] - a[0],
    uy = b[1] - a[1],
    vx = d[0] - c[0],
    vy = d[1] - c[1],
    cross = ux * vy - uy * vx;
  if (Math.abs(cross) > 1e-10) {
    const dx = c[0] - a[0],
      dy = c[1] - a[1],
      t = (dx * vy - dy * vx) / cross,
      s = (dx * uy - dy * ux) / cross;
    if (t >= 0 && t <= 1 && s >= 0 && s <= 1) return 0;
  }
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    pointSegmentDistance(d, a, b),
  );
}
export function eraserHits(note, from, to, radius) {
  if (note.type === 'highlight')
    return note.quads.some(
      (quad) =>
        pointInPolygon(from, quad) ||
        pointInPolygon(to, quad) ||
        quad.some((p, i) => segmentDistance(from, to, p, quad[(i + 1) % quad.length]) <= radius),
    );
  if (note.type === 'note') return pointSegmentDistance(note.point, from, to) <= radius * 2;
  const points = inkPoints(note),
    limit = radius + note.width / 2;
  return points.some((p, i) => segmentDistance(from, to, i ? points[i - 1] : p, p) <= limit);
}
