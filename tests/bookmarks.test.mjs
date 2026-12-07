import test from 'node:test';
import assert from 'node:assert/strict';
import { bookmarkColor, bookmarkPosition, compareBookmarks } from '../src/reader/bookmark-core.mjs';

test('bookmark positions are zoom-independent fractions from the displayed page top-left', () => {
  const original = bookmarkPosition(250, 460, { left:100, top:60, width:600, height:800 });
  const zoomed = bookmarkPosition(350, 700, { left:50, top:-100, width:1200, height:1600 });
  assert.deepEqual(original, { x:.25, y:.5 });
  assert.deepEqual(zoomed, original);
  assert.deepEqual(bookmarkPosition(-20, 900, { left:0, top:0, width:600, height:800 }), { x:0, y:1 });
});

test('bookmarks sort by page, vertical position, then horizontal position and reorder after moving', () => {
  const a = { id:'a', name:'末尾', page:1, x:.2, y:.8, createdAt:1 };
  const b = { id:'b', name:'开头', page:1, x:.6, y:.2, createdAt:2 };
  const c = { id:'c', name:'下一页', page:2, x:0, y:0, createdAt:3 };
  const d = { id:'d', name:'同一行左侧', page:1, x:.1, y:.2, createdAt:4 };
  const items = [c, a, b, d];
  assert.deepEqual([...items].sort(compareBookmarks).map(b => b.id), ['d','b','a','c']);
  Object.assign(c, { page:1, x:.5, y:.1 });
  assert.deepEqual([...items].sort(compareBookmarks).map(b => b.id), ['c','d','b','a']);
  a.name = '改名不改变位置';
  assert.deepEqual([...items].sort(compareBookmarks).map(b => b.id), ['c','d','b','a']);
  const tied = { ...a, id:'z' };
  assert.deepEqual([tied,a].sort(compareBookmarks).map(b => b.id), ['a','z']);
});

test('bookmark color depends only on the name and remains stable after persistence', () => {
  const names = ['第一章', '重要结论', '📖 重读', '<script>test</script>'];
  const colors = names.map(bookmarkColor);
  assert.equal(new Set(colors).size, names.length);
  const saved = JSON.parse(JSON.stringify(names.map(name => ({ name, page:1, x:.3, y:.5 }))));
  assert.deepEqual(saved.map(b => bookmarkColor(b.name)), colors);
  assert.equal(bookmarkColor('café'), bookmarkColor('cafe\u0301'));
  assert.notEqual(bookmarkColor('第一章'), bookmarkColor('第二章'));
  for (const color of colors) assert.match(color, /^hsl\(\d+ \d+% \d+%\)$/);
});
