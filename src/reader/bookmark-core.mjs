import { clamp } from './core.mjs';

// Stable across reloads and documents, with no stored or user-editable color.
export function bookmarkColor(name) {
  let hash = 2166136261;
  for (const character of name.normalize('NFC'))
    hash = Math.imul(hash ^ character.codePointAt(0), 16777619) >>> 0;
  return `hsl(${hash % 360} ${60 + ((hash >>> 9) % 21)}% ${45 + ((hash >>> 17) % 16)}%)`;
}

// Fractions of the displayed PDF page, measured from its top-left corner.
export function bookmarkPosition(clientX, clientY, bounds) {
  return {
    x: clamp((clientX - bounds.left) / bounds.width, 0, 1),
    y: clamp((clientY - bounds.top) / bounds.height, 0, 1),
  };
}

export function compareBookmarks(a, b) {
  return (
    a.page - b.page ||
    a.y - b.y ||
    a.x - b.x ||
    a.createdAt - b.createdAt ||
    a.id.localeCompare(b.id)
  );
}
