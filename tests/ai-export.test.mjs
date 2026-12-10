import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiExport } from '../src/reader/ai-export.mjs';

test('AI JSON rounds coordinates while preserving text, bookmarks and frame references', () => {
  const bundle = {
    pages: 8,
    frames: [[600, 800, 1, 0, 0, -1, 0, 800]],
    items: [
      {
        type: 'highlight',
        page: 2,
        frame: 0,
        quote: '原文\n“引用”',
        text: '我的想法 👋',
        quads: [
          [
            [1, 2],
            [3, 2],
            [3, 4],
            [1, 4],
          ],
        ],
      },
      {
        type: 'note',
        page: 2,
        frame: 0,
        text: '再读这一段',
        point: [12.3456789, 20],
        createdAt: 1733000000123,
      },
      { type: 'line', page: 3, frame: 0, start: [1, 2], end: [30, 2], width: 2 },
      {
        type: 'draw',
        page: 3,
        frame: 0,
        points: [
          [1.23456789, 2],
          [3, 4],
        ],
        width: 1.5,
      },
      { type: 'bookmark', page: 8, frame: 0, name: '回看结论', x: 0.2, y: 0.7 },
    ],
  };
  const before = structuredClone(bundle);
  const result = createAiExport(bundle, '阅读材料.pdf', '2026-12-10T00:00:00.000Z');
  const data = JSON.parse(result.json);
  assert.deepEqual(data.document, { fileName: '阅读材料.pdf', pageCount: 8 });
  assert.deepEqual(data.summary, { annotationCount: 4, bookmarkCount: 1 });
  const expected = structuredClone(bundle.items.slice(0, 4));
  expected[1].point = [12.35, 20];
  expected[3].points[0] = [1.23, 2];
  assert.deepEqual(data.annotations, expected);
  assert.deepEqual(data.bookmarks, bundle.items.slice(4));
  assert.deepEqual(data.pageFrames, [
    { width: 600, height: 800, transform: [1, 0, 0, -1, 0, 800] },
  ]);
  assert.equal(data.exportedAt, '2026-12-10T00:00:00.000Z');
  assert.equal(data.content.includesFullPdfText, false);
  assert.ok(result.combined.startsWith(result.prompt));
  assert.ok(result.combined.endsWith(result.json));
  assert.deepEqual(bundle, before);
});

test('AI export handles a PDF with no annotations or bookmarks', () => {
  const result = createAiExport({ pages: 3, frames: [], items: [] }, 'empty.pdf');
  const data = JSON.parse(result.json);
  assert.deepEqual(data.summary, { annotationCount: 0, bookmarkCount: 0 });
  assert.deepEqual(data.annotations, []);
  assert.deepEqual(data.bookmarks, []);
  assert.deepEqual(data.pageFrames, []);
  assert.ok(Number.isFinite(Date.parse(data.exportedAt)));
});
