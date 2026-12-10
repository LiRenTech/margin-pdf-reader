import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeTransfer,
  decodeTransfer,
  pack,
  unpack,
  denseEncode,
  denseDecode,
} from '../src/reader/transfer-codec.mjs';
import { quantizeAnnotation } from '../src/reader/transfer-precision.mjs';
import { prepareImport, mapItem } from '../src/reader/transfer-model.mjs';

const frame = [600, 800, 1, 0, 0, -1, 0, 800];
const common = { page: 1, frame: 0, color: 'red', createdAt: 1733000000123 };
function fixture() {
  return {
    pages: 1,
    frames: [frame],
    items: [
      {
        ...common,
        type: 'line',
        width: 0.001234,
        start: [54.36084905660376, 633.040683962264],
        end: [250.123456789, 633.040683962264],
      },
      {
        ...common,
        type: 'draw',
        width: 1.5,
        points: Array.from({ length: 1000 }, (_, i) => [i / 9, 400 + Math.sin(i / 10) * 30]),
      },
      {
        ...common,
        type: 'note',
        point: [-0.004, -10.98765],
        text: '笔记\n原样保留 👋',
        quote: '引用文字',
        updatedAt: common.createdAt + 123,
      },
      {
        ...common,
        type: 'highlight',
        quads: [
          [
            [1.11111, 2.22222],
            [3.33333, 2.22222],
            [3.33333, 4.44444],
            [1.11111, 4.44444],
          ],
        ],
      },
      { ...common, type: 'bookmark', name: '书签', x: 0.123456789, y: 0.987654321 },
    ],
  };
}
const pdf = {
  numPages: 1,
  getPage: async () => ({
    getViewport: () => ({ width: 600, height: 800, transform: frame.slice(2) }),
  }),
};

test('v2 rounds only geometry, preserves samples and text, and does not mutate the document', async () => {
  const source = fixture(),
    before = structuredClone(source);
  const expected = { ...source, items: source.items.map(quantizeAnnotation) };
  const encoded = await encodeTransfer(source);
  assert.ok(encoded.text.startsWith('阅2'));
  assert.deepEqual(unpack(pack(source)), expected);
  const decoded = await decodeTransfer(encoded.text);
  assert.deepEqual(decoded, expected);
  assert.deepEqual(decoded.items[0].start, [54.36, 633.04]);
  assert.equal(decoded.items[4].x, 0.123457);
  assert.equal(decoded.items[4].y, 0.987654);
  source.items[1].points.forEach((point, i) =>
    point.forEach((value, axis) => {
      assert.ok(Math.abs(decoded.items[1].points[i][axis] - value) <= 0.005000001);
    }),
  );
  assert.deepEqual(source, before);
  assert.equal((await encodeTransfer(decoded)).text, encoded.text);
});

test('v2 import detects original precision and legacy notes as duplicates', async () => {
  const source = fixture();
  const annotations = source.items
    .filter((n) => n.type !== 'bookmark')
    .map((n) => mapItem(n, frame, frame));
  const bookmarks = source.items
    .filter((n) => n.type === 'bookmark')
    .map((n) => mapItem(n, frame, frame));
  const decoded = await decodeTransfer((await encodeTransfer(source)).text);
  const result = await prepareImport(decoded, pdf, annotations, bookmarks);
  assert.equal(result.duplicates, source.items.length);
  assert.equal(result.annotations.length + result.bookmarks.length, 0);
  const imported = await prepareImport(decoded, pdf, [], []);
  const old = await decodeTransfer((await encodeTransfer(source, { version: 1 })).text);
  assert.equal(
    (await prepareImport(old, pdf, imported.annotations, imported.bookmarks)).duplicates,
    source.items.length,
  );
  const moved = structuredClone(decoded);
  moved.items[0].start[0] += 0.1;
  assert.equal((await prepareImport(moved, pdf, annotations, bookmarks)).annotations.length, 1);
});

test('a frozen nonempty v1 export remains readable at its original precision', async () => {
  const text =
    '阅1湥璨謮鱶你痁紉봽늴긻崉甅钠摲䱸䀰롭䛁먅뀯鴦瀚哲㩧뷃䕰뭠걙뢾㝡뒏僛兟职䎌䊆寃潹꼡撧撬核㐀呀';
  const result = await decodeTransfer(text);
  assert.deepEqual(result.items[0].start, [54.36084905660376, 633.040683962264]);
  assert.equal(result.items[0].width, 2);
});

test('fixed-point deltas reduce a 1000-point stroke substantially compared with v1', async () => {
  const source = fixture();
  source.items = [source.items[1]];
  const old = await encodeTransfer(source, { version: 1 });
  const next = await encodeTransfer(source);
  console.log(
    `1000-point stroke: v1 ${old.text.length} chars / ${old.rawBytes} raw bytes; v2 ${next.text.length} chars / ${next.rawBytes} raw bytes`,
  );
  assert.ok(next.text.length < old.text.length / 2);
  assert.ok(next.rawBytes < old.rawBytes / 2);
});

test('integer stroke deltas handle negative positions, large jumps, repeated points and reset per stroke', async () => {
  const source = fixture();
  source.items = [
    {
      ...common,
      type: 'draw',
      width: 2,
      points: [
        [-1e12, 1e12],
        [1e12, -1e12],
        [1e12, -1e12],
        [-0.004, 0.005],
      ],
    },
    { ...common, type: 'draw', width: 1, points: [[3.14159, -12.34567]] },
    { ...common, type: 'line', width: 1, start: [-1.2345, 9.8765], end: [5.6789, -0.003] },
    {
      ...common,
      type: 'highlight',
      quads: [
        [
          [1.1234, 2.5678],
          [3.1234, 4.5678],
          [5.1234, 6.5678],
          [7.1234, 8.5678],
        ],
      ],
    },
  ];
  assert.deepEqual(await decodeTransfer((await encodeTransfer(source)).text), {
    ...source,
    items: source.items.map(quantizeAnnotation),
  });
});

test('v2 rejects truncated, corrupted and mislabeled payloads', async () => {
  const { text } = await encodeTransfer(fixture());
  const bytes = denseDecode(text.slice(2));
  bytes[bytes.length - 2] ^= 1;
  for (const bad of [
    text.slice(0, -1),
    text + '一',
    '阅3' + text.slice(2),
    '阅1' + text.slice(2),
    '阅2' + denseEncode(bytes),
  ]) {
    await assert.rejects(() => decodeTransfer(bad));
  }
});
