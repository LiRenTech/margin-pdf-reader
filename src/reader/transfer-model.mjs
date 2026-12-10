import { validate } from './transfer-codec.mjs';
import { quantizeAnnotation } from './transfer-precision.mjs';
export const frameFor = (viewport) => [viewport.width, viewport.height, ...viewport.transform];
export async function collectTransfer(pdf, annotations, bookmarks) {
  const frames = [],
    indices = new Map(),
    byPage = new Map();
  const records = [...annotations, ...bookmarks.map((b) => ({ ...b, type: 'bookmark' }))];
  for (const page of new Set(records.map((n) => n.page))) {
    const frame = frameFor((await pdf.getPage(page)).getViewport({ scale: 1 })),
      key = JSON.stringify(frame);
    if (!indices.has(key)) {
      indices.set(key, frames.length);
      frames.push(frame);
    }
    byPage.set(page, indices.get(key));
  }
  const items = records.map(({ id, ...n }) => ({
    ...n,
    frame: byPage.get(n.page),
  }));
  const bundle = { pages: pdf.numPages, frames, items };
  validate(bundle);
  return bundle;
}
export function mapItem(item, source, target, offset = 0) {
  const { frame, ...note } = item;
  note.page += offset;
  if (note.type === 'bookmark') {
    delete note.type;
    delete note.color;
    return note;
  }
  if (source.every((v, i) => Object.is(v, target[i]))) return note;
  const [sw, sh, a, b, c, d, e, f] = source,
    [tw, th, A, B, C, D, E, F] = target,
    det = A * D - B * C;
  const point = ([x, y]) => {
    const X = ((a * x + c * y + e) / sw) * tw - E,
      Y = ((b * x + d * y + f) / sh) * th - F;
    return [(D * X - C * Y) / det, (-B * X + A * Y) / det];
  };
  if (note.point) note.point = point(note.point);
  if (note.points) note.points = note.points.map(point);
  if (note.start) {
    note.start = point(note.start);
    note.end = point(note.end);
  }
  if (note.quads) note.quads = note.quads.map((q) => q.map(point));
  if (note.width) note.width *= ((tw / sw) * Math.hypot(a, b)) / Math.hypot(A, B);
  return note;
}
// Ignore editor IDs and dates when spotting an already-present mark.
export function contentKey(n) {
  n = quantizeAnnotation(n);
  return JSON.stringify([
    n.type || 'bookmark',
    n.page,
    n.color || 'yellow',
    n.text || '',
    n.quote || '',
    n.name || '',
    n.point,
    n.points,
    n.start,
    n.end,
    n.quads,
    n.width,
    n.x,
    n.y,
  ]);
}
export async function prepareImport(bundle, pdf, annotations, bookmarks, offset = 0) {
  if (!Number.isInteger(offset) || Math.abs(offset) > 100000)
    throw new Error('页码偏移必须是 -100000 到 100000 之间的整数。');
  const frames = new Map(),
    seen = new Set([...annotations, ...bookmarks].map(contentKey)),
    result = {
      annotations: [],
      bookmarks: [],
      duplicates: 0,
      missing: 0,
      missingPages: [],
    };
  for (const item of bundle.items) {
    const page = item.page + offset;
    if (page < 1 || page > pdf.numPages) {
      result.missing++;
      if (!result.missingPages.includes(page)) result.missingPages.push(page);
      continue;
    }
    if (!frames.has(page))
      frames.set(page, frameFor((await pdf.getPage(page)).getViewport({ scale: 1 })));
    const n = mapItem(item, bundle.frames[item.frame], frames.get(page), offset);
    validate({
      pages: pdf.numPages,
      frames: [frames.get(page)],
      items: [{ ...n, type: item.type, frame: 0 }],
    });
    const key = contentKey(n);
    if (seen.has(key)) {
      result.duplicates++;
      continue;
    }
    seen.add(key);
    n.id = crypto.randomUUID();
    (item.type === 'bookmark' ? result.bookmarks : result.annotations).push(n);
  }
  return result;
}
