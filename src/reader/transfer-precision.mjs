export const COORDINATE_SCALE = 100;
export const BOOKMARK_SCALE = 1000000;

const rounded = (value, scale) => {
  const result = Math.round(value * scale) / scale;
  return Object.is(result, -0) ? 0 : result;
};

// Round an export/comparison copy, leaving the editable document untouched.
export function quantizeAnnotation(annotation) {
  const result = { ...annotation };
  const point = (p) => p.map((value) => rounded(value, COORDINATE_SCALE));
  for (const field of ['point', 'start', 'end'])
    if (result[field]) result[field] = point(result[field]);
  if (result.points) result.points = result.points.map(point);
  if (result.quads) result.quads = result.quads.map((quad) => quad.map(point));
  for (const field of ['x', 'y'])
    if (result[field] !== undefined) result[field] = rounded(result[field], BOOKMARK_SCALE);
  return result;
}
