import { BOOKMARK_SCALE, COORDINATE_SCALE, quantizeAnnotation } from './transfer-precision.mjs';

// v2 uses signed fixed-point varints and per-stroke integer deltas for geometry.
// Frames and stroke widths retain exact IEEE754 values. Both versions use DEFLATE + CRC32.
export const PREFIX = '阅2';
const LEGACY_PREFIX = '阅1';
export const MAX_BYTES = 16 * 1024 * 1024;
const TYPES = ['highlight', 'draw', 'line', 'note', 'bookmark'];
const COLORS = ['yellow', 'red', 'green', 'blue', 'pink'];
const fail = () => {
  throw new Error('批注字符串不完整、已损坏或格式不受支持。');
};
function check(ok) {
  if (!ok) fail();
}
class Writer {
  data = [];
  byte(n) {
    check(this.data.length < MAX_BYTES + 32);
    this.data.push(n);
  }
  uint(n) {
    check(Number.isSafeInteger(n) && n >= 0);
    do {
      const b = n % 128;
      n = Math.floor(n / 128);
      this.byte(b + (n ? 128 : 0));
    } while (n);
  }
  bytes(a) {
    for (const n of a) this.byte(n);
  }
}
class Reader {
  constructor(a) {
    this.a = a;
    this.p = 0;
  }
  byte() {
    check(this.p < this.a.length);
    return this.a[this.p++];
  }
  uint(max = Number.MAX_SAFE_INTEGER) {
    let n = 0,
      m = 1;
    for (let i = 0; i < 8; i++) {
      const b = this.byte();
      n += (b & 127) * m;
      check(Number.isSafeInteger(n) && n <= max);
      if (!(b & 128)) return n;
      m *= 128;
    }
    fail();
  }
  bytes(n) {
    check(n >= 0 && n <= this.a.length - this.p);
    const a = this.a.subarray(this.p, this.p + n);
    this.p += n;
    return a;
  }
  end() {
    check(this.p === this.a.length);
  }
}
export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let j = 0; j < 8; j++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function character(n) {
  return String.fromCharCode(
    n < 6592 ? 0x3400 + n : n < 27584 ? 0x4e00 + n - 6592 : 0xac00 + n - 27584,
  );
}
function value(code) {
  if (code >= 0x3400 && code <= 0x4dbf) return code - 0x3400;
  if (code >= 0x4e00 && code <= 0x9fff) return code - 0x4e00 + 6592;
  if (code >= 0xac00 && code <= 0xc03f) return code - 0xac00 + 27584;
  fail();
}
export function denseEncode(bytes) {
  let buffer = 0,
    bits = 0;
  const out = [];
  for (const b of bytes) {
    buffer = (buffer << 8) | b;
    bits += 8;
    if (bits >= 15) {
      bits -= 15;
      out.push(character((buffer >>> bits) & 32767));
      buffer &= (1 << bits) - 1;
    }
  }
  if (bits) out.push(character(buffer << (15 - bits)));
  return out.join('');
}
export function denseDecode(text) {
  check(text.length <= Math.ceil(((MAX_BYTES + 32) * 8) / 15));
  const bytes = new Uint8Array(Math.floor((text.length * 15) / 8));
  let buffer = 0,
    bits = 0,
    p = 0;
  for (let i = 0; i < text.length; i++) {
    buffer = (buffer << 15) | value(text.charCodeAt(i));
    bits += 15;
    while (bits >= 8) {
      bits -= 8;
      bytes[p++] = (buffer >>> bits) & 255;
    }
    buffer &= (1 << bits) - 1;
  }
  check(buffer === 0);
  return bytes;
}

// No random object IDs are exported: they are local editing handles, not annotation content.
export function pack(bundle, version = 2) {
  check(version === 1 || version === 2);
  validate(bundle);
  if (version === 2) bundle = { ...bundle, items: bundle.items.map(quantizeAnnotation) };
  const w = new Writer(),
    numbers = [],
    strings = [],
    indices = new Map();
  const str = (s) => {
    s = s ?? '';
    if (!indices.has(s)) {
      indices.set(s, strings.length);
      strings.push(s);
    }
    w.uint(indices.get(s));
  };
  const num = (n) => numbers.push(n);
  const signed = (n) => w.uint(n >= 0 ? n * 2 : -n * 2 - 1);
  const coordinate = (n, scale = COORDINATE_SCALE) =>
    version === 1 ? num(n) : signed(Math.round(n * scale));
  const point = (p) => {
    coordinate(p[0]);
    coordinate(p[1]);
  };
  w.uint(bundle.pages);
  w.uint(bundle.frames.length);
  for (const f of bundle.frames) f.forEach(num);
  w.uint(bundle.items.length);
  const base = bundle.items[0]?.createdAt ?? 0; // exact shared timestamp origin
  w.uint(base);
  let previousPage = 0;
  for (const n of bundle.items) {
    const delta = n.page - previousPage;
    w.uint(delta >= 0 ? delta * 2 : -delta * 2 - 1);
    previousPage = n.page;
    w.uint(n.frame);
    w.byte(
      TYPES.indexOf(n.type) |
        (COLORS.indexOf(n.color ?? 'yellow') << 3) |
        (n.updatedAt !== undefined ? 64 : 0),
    );
    const time = n.createdAt - base;
    w.uint(time >= 0 ? time * 2 : -time * 2 - 1);
    if (n.updatedAt !== undefined) {
      const d = n.updatedAt - n.createdAt;
      w.uint(d >= 0 ? d * 2 : -d * 2 - 1);
    }
    str(n.text);
    str(n.quote);
    if (n.type === 'bookmark') {
      str(n.name);
      coordinate(n.x, BOOKMARK_SCALE);
      coordinate(n.y, BOOKMARK_SCALE);
      continue;
    }
    if (n.type === 'draw' || n.type === 'line') num(n.width);
    if (n.type === 'draw') {
      w.uint(n.points.length);
      if (version === 1) n.points.forEach(point);
      else {
        let previousX = 0,
          previousY = 0;
        for (const [x, y] of n.points) {
          const X = Math.round(x * COORDINATE_SCALE),
            Y = Math.round(y * COORDINATE_SCALE);
          signed(X - previousX);
          signed(Y - previousY);
          previousX = X;
          previousY = Y;
        }
      }
    }
    if (n.type === 'line') {
      // Most horizontal lines need only three distinct coordinates.
      w.byte(Object.is(n.start[1], n.end[1]) ? 1 : 0);
      point(n.start);
      coordinate(n.end[0]);
      if (!Object.is(n.start[1], n.end[1])) coordinate(n.end[1]);
    }
    if (n.type === 'note') point(n.point);
    if (n.type === 'highlight' || n.type === 'note') {
      w.uint(n.quads?.length || 0);
      for (const q of n.quads || []) {
        const rectangular =
          Object.is(q[0][0], q[3][0]) &&
          Object.is(q[1][0], q[2][0]) &&
          Object.is(q[0][1], q[1][1]) &&
          Object.is(q[2][1], q[3][1]);
        w.byte(rectangular ? 1 : 0);
        if (rectangular) {
          point(q[0]);
          point(q[2]);
        } else q.forEach(point);
      }
    }
  }
  const out = new Writer(),
    encoder = new TextEncoder();
  out.uint(strings.length);
  for (const s of strings) {
    const bytes = encoder.encode(s);
    out.uint(bytes.length);
    out.bytes(bytes);
  }
  out.uint(w.data.length);
  out.bytes(w.data);
  out.uint(numbers.length);
  check(out.data.length + numbers.length * 8 <= MAX_BYTES);
  const floats = new DataView(new ArrayBuffer(numbers.length * 8));
  numbers.forEach((n, i) => floats.setFloat64(i * 8, n, true));
  // Byte-shuffle the remaining exact floats (all geometry in v1; frames and widths in v2).
  for (let lane = 0; lane < 8; lane++)
    for (let i = 0; i < numbers.length; i++) out.byte(floats.getUint8(i * 8 + lane));
  return Uint8Array.from(out.data);
}
export function unpack(bytes, version = 2) {
  check(version === 1 || version === 2);
  check(bytes.length <= MAX_BYTES);
  const r = new Reader(bytes),
    decoder = new TextDecoder('utf-8', { fatal: true }),
    strings = [];
  const count = r.uint(200000);
  for (let i = 0; i < count; i++) strings.push(decoder.decode(r.bytes(r.uint(MAX_BYTES))));
  const m = new Reader(r.bytes(r.uint(MAX_BYTES))),
    length = r.uint(MAX_BYTES / 8),
    lanes = r.bytes(length * 8);
  r.end();
  const floats = new DataView(new ArrayBuffer(length * 8));
  for (let lane = 0; lane < 8; lane++)
    for (let i = 0; i < length; i++) floats.setUint8(i * 8 + lane, lanes[lane * length + i]);
  let cursor = 0;
  const num = () => {
    check(cursor < length);
    return floats.getFloat64(cursor++ * 8, true);
  };
  const coordinate = (scale = COORDINATE_SCALE) => (version === 1 ? num() : signed() / scale);
  const point = () => [coordinate(), coordinate()];
  const str = () => {
    const i = m.uint(strings.length);
    check(i < strings.length);
    return strings[i];
  };
  const signed = () => {
    const n = m.uint();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  };
  const bundle = { pages: m.uint(100000), frames: [], items: [] },
    frames = m.uint(100000);
  for (let i = 0; i < frames; i++) bundle.frames.push(Array.from({ length: 8 }, num));
  const total = m.uint(100000),
    base = m.uint(8640000000000000);
  let page = 0;
  for (let i = 0; i < total; i++) {
    page += signed();
    const frame = m.uint(frames),
      flags = m.byte();
    check(!(flags & 128));
    const n = {
      page,
      frame,
      type: TYPES[flags & 7],
      color: COLORS[(flags >>> 3) & 7],
      createdAt: base + signed(),
    };
    check(n.type && n.color);
    if (flags & 64) n.updatedAt = n.createdAt + signed();
    const text = str(),
      quote = str();
    if (text) n.text = text;
    if (quote) n.quote = quote;
    if (n.type === 'bookmark') {
      n.name = str();
      n.x = coordinate(BOOKMARK_SCALE);
      n.y = coordinate(BOOKMARK_SCALE);
    }
    if (n.type === 'draw' || n.type === 'line') n.width = num();
    if (n.type === 'draw') {
      const count = m.uint(1000000);
      check(count * 2 <= (version === 1 ? length - cursor : m.a.length - m.p));
      if (version === 1) n.points = Array.from({ length: count }, point);
      else {
        let x = 0,
          y = 0;
        n.points = Array.from({ length: count }, () => {
          x += signed();
          y += signed();
          check(Number.isSafeInteger(x) && Number.isSafeInteger(y));
          check(Math.abs(x) <= 1e12 * COORDINATE_SCALE && Math.abs(y) <= 1e12 * COORDINATE_SCALE);
          return [x / COORDINATE_SCALE, y / COORDINATE_SCALE];
        });
      }
    }
    if (n.type === 'line') {
      const mode = m.byte();
      check(mode <= 1);
      n.start = point();
      n.end = [coordinate(), mode ? n.start[1] : coordinate()];
    }
    if (n.type === 'note') {
      n.point = point();
      n.text = text;
    }
    if (n.type === 'highlight' || n.type === 'note') {
      const count = m.uint(100000);
      if (count) n.quads = [];
      for (let j = 0; j < count; j++) {
        const mode = m.byte();
        check(mode <= 1);
        if (mode) {
          const a = point(),
            c = point();
          n.quads.push([a, [c[0], a[1]], c, [a[0], c[1]]]);
        } else n.quads.push(Array.from({ length: 4 }, point));
      }
    }
    bundle.items.push(n);
  }
  m.end();
  check(cursor === length);
  validate(bundle);
  return bundle;
}
export function validate(b) {
  const finite = (n) => Number.isFinite(n) && Math.abs(n) <= 1e12;
  const point = (p) => Array.isArray(p) && p.length === 2 && p.every(finite);
  const date = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 8640000000000000 / 4;
  check(
    Number.isInteger(b.pages) &&
      b.pages >= 1 &&
      b.pages <= 100000 &&
      Array.isArray(b.frames) &&
      b.frames.length <= 100000 &&
      Array.isArray(b.items) &&
      b.items.length <= 100000,
  );
  for (const f of b.frames)
    check(
      Array.isArray(f) &&
        f.length === 8 &&
        f.every(finite) &&
        f[0] > 0 &&
        f[1] > 0 &&
        Math.abs(f[2] * f[5] - f[3] * f[4]) > 1e-12,
    );
  let points = 0;
  for (const n of b.items) {
    check(
      TYPES.includes(n.type) &&
        COLORS.includes(n.color ?? 'yellow') &&
        Number.isInteger(n.page) &&
        n.page > 0 &&
        n.page <= b.pages &&
        Number.isInteger(n.frame) &&
        n.frame >= 0 &&
        n.frame < b.frames.length &&
        date(n.createdAt) &&
        (n.updatedAt === undefined || date(n.updatedAt)),
    );
    for (const key of ['text', 'quote'])
      check(
        n[key] === undefined ||
          (typeof n[key] === 'string' && n[key].length <= (key === 'text' ? 20000 : 1000000)),
      );
    if (n.type === 'bookmark')
      check(
        typeof n.name === 'string' &&
          n.name.trim().length > 0 &&
          n.name.length <= 120 &&
          point([n.x, n.y]) &&
          n.x >= 0 &&
          n.x <= 1 &&
          n.y >= 0 &&
          n.y <= 1,
      );
    if (n.type === 'draw' || n.type === 'line')
      check(finite(n.width) && n.width > 0 && n.width <= 1000000);
    if (n.type === 'draw') {
      check(Array.isArray(n.points) && n.points.length > 0 && n.points.every(point));
      points += n.points.length;
    }
    if (n.type === 'line') check(point(n.start) && point(n.end));
    if (n.type === 'note') check(point(n.point) && typeof n.text === 'string');
    if (n.type === 'highlight') check(Array.isArray(n.quads) && n.quads.length > 0);
    if (n.quads !== undefined) {
      check(
        Array.isArray(n.quads) &&
          n.quads.every((q) => Array.isArray(q) && q.length === 4 && q.every(point)),
      );
      points += n.quads.length * 4;
    }
  }
  check(points <= 1000000);
}
async function transform(bytes, decompress = false, limit = MAX_BYTES) {
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(
      decompress ? new DecompressionStream('deflate-raw') : new CompressionStream('deflate-raw'),
    );
  const reader = stream.getReader(),
    chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        fail();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(size);
  let p = 0;
  for (const a of chunks) {
    out.set(a, p);
    p += a.length;
  }
  return out;
}
export async function encodeTransfer(bundle, { version = 2 } = {}) {
  const raw = pack(bundle, version);
  let compressed;
  try {
    compressed = await transform(raw);
  } catch {
    compressed = raw;
  }
  const use = compressed.length < raw.length,
    body = use ? compressed : raw,
    w = new Writer();
  w.uint(raw.length);
  w.uint(body.length);
  w.byte(use ? 1 : 0);
  const crc = crc32(raw);
  for (let i = 0; i < 4; i++) w.byte((crc >>> (8 * i)) & 255);
  w.bytes(body);
  return {
    text: (version === 1 ? LEGACY_PREFIX : PREFIX) + denseEncode(Uint8Array.from(w.data)),
    rawBytes: raw.length,
    compressedBytes: body.length,
  };
}
export async function decodeTransfer(input) {
  check(typeof input === 'string' && input.length < MAX_BYTES);
  const text = input.replace(/\s/g, '').normalize('NFC');
  const version = text.startsWith(PREFIX) ? 2 : text.startsWith(LEGACY_PREFIX) ? 1 : 0;
  if (!version) throw new Error('不是受支持的批注字符串，请粘贴以“阅1”或“阅2”开头的完整内容。');
  const bytes = denseDecode(text.slice(PREFIX.length)),
    r = new Reader(bytes),
    rawLength = r.uint(MAX_BYTES),
    stored = r.uint(MAX_BYTES),
    mode = r.byte();
  check(mode <= 1);
  let crc = 0;
  for (let i = 0; i < 4; i++) crc |= r.byte() << (8 * i);
  const body = r.bytes(stored),
    end = r.p;
  check(denseEncode(bytes.subarray(0, end)) === text.slice(PREFIX.length));
  const raw = mode ? await transform(body, true, rawLength) : body;
  check(raw.length === rawLength && crc32(raw) === crc >>> 0);
  return unpack(raw, version);
}
