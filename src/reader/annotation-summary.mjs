import { isInk } from './core.mjs';

export function annotationGroups(annotations) {
  const ink = new Map(),
    highlight = new Map(),
    note = [];
  for (const annotation of annotations) {
    const group = isInk(annotation.type) ? ink : annotation.type === 'highlight' ? highlight : null;
    if (group) {
      if (!group.has(annotation.page)) group.set(annotation.page, []);
      group.get(annotation.page).push(annotation);
    }
    // Preserve thoughts previously attached to drawings and highlights.
    if (annotation.type === 'note' || annotation.text?.trim()) note.push(annotation);
  }
  const pages = (groups) =>
    [...groups].sort(([a], [b]) => a - b).map(([page, annotations]) => ({ page, annotations }));
  return {
    ink: pages(ink),
    highlight: pages(highlight),
    note: note.sort((a, b) => a.page - b.page || a.createdAt - b.createdAt),
  };
}
