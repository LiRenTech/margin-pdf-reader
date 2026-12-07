import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

test('PDF.js renders a PDF without native Map upsert APIs', async () => {
  // This test file runs in its own process. Remove native implementations before
  // importing PDF.js to reproduce the missing APIs on older iPad Safari.
  for (const prototype of [Map.prototype, WeakMap.prototype]) {
    delete prototype.getOrInsert;
    delete prototype.getOrInsertComputed;
  }
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(import.meta.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')).href;
  const data = new Uint8Array(await readFile(new URL('../public/assets/welcome.pdf', import.meta.url)));
  const task = pdfjs.getDocument({
    data,
    standardFontDataUrl: new URL('../node_modules/pdfjs-dist/standard_fonts/', import.meta.url).pathname,
    cMapUrl: new URL('../node_modules/pdfjs-dist/cmaps/', import.meta.url).pathname,
    cMapPacked: true,
    isEvalSupported: false,
  });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    // The reported crash originates in this call, also used by page.render().
    assert.ok(await pdf.getOptionalContentConfig());
    const viewport = page.getViewport({ scale: 0.5 });
    const target = pdf.canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
    try {
      await page.render({ canvasContext: target.context, viewport }).promise;
      const { data: pixels } = target.context.getImageData(0, 0, target.canvas.width, target.canvas.height);
      assert.ok(pixels.some((value, index) => index % 4 !== 3 && value < 200), 'page contains visible content');
      const text = await page.getTextContent();
      assert.ok(text.items.some(item => item.str?.trim()), 'text remains available for selection');
    } finally {
      pdf.canvasFactory.destroy(target);
    }
  } finally {
    await task.destroy();
  }
});

test('PDF worker installs compatibility APIs in its own realm', () => {
  // A browser Worker cannot inherit polyfills installed by the display library.
  const workerUrl = new URL(import.meta.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')).href;
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    delete Map.prototype.getOrInsertComputed;
    await import(${JSON.stringify(workerUrl)});
    const map = new Map();
    assert.equal(map.getOrInsertComputed('key', () => 42), 42);
    assert.equal(map.getOrInsertComputed('key', () => { throw new Error('cached value lost'); }), 42);
  `]);
});
