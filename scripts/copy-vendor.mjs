import { cp, mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const source = resolve('node_modules/pdfjs-dist');
const target = resolve('dist/vendor');
await mkdir(target, { recursive: true });
// Both realms need PDF.js's compatibility polyfills (e.g. Map.getOrInsertComputed
// on iPad Safari). Keep the display library and worker on the same legacy build.
for (const file of ['pdf.mjs', 'pdf.worker.mjs']) await copyFile(`${source}/legacy/build/${file}`, `${target}/${file}`);
for (const folder of ['cmaps', 'standard_fonts', 'wasm']) await cp(`${source}/${folder}`, `${target}/${folder}`, { recursive: true });
await copyFile(`${source}/web/pdf_viewer.css`, `${target}/pdf_viewer.css`);
await copyFile(`${source}/LICENSE`, `${target}/PDFJS-LICENSE.txt`);
await mkdir(`${target}/basecoat`, { recursive: true });
await copyFile('node_modules/basecoat-css/dist/basecoat.cdn.min.css', `${target}/basecoat/basecoat.min.css`);
for (const file of ['basecoat.min.js', 'tabs.min.js']) await copyFile(`node_modules/basecoat-css/dist/js/${file}`, `${target}/basecoat/${file}`);
await copyFile('node_modules/basecoat-css/LICENSE.md', `${target}/basecoat/LICENSE.md`);

// Vendor only the Lucide modules used in this app. Native ES modules need no bundler.
const iconNames = ['book-open', 'folder-open', 'mouse-pointer-2', 'highlighter', 'pen-line', 'message-square-text', 'eraser', 'panel-left', 'panel-right', 'undo-2', 'redo-2', 'chevron-left', 'chevron-right', 'plus', 'minus', 'rotate-cw', 'shield-check', 'sparkles', 'circle-question-mark', 'x', 'file-text', 'check', 'chevron-down', 'maximize-2', 'minimize-2', 'arrow-up-right', 'trash', 'notebook-pen', 'keyboard', 'check-check', 'loader-circle', 'layout-grid', 'list-tree', 'pencil', 'sun', 'moon', 'monitor'];
iconNames.push('settings');
await mkdir(`${target}/lucide/icons`, { recursive: true });
for (const name of ['createElement', 'defaultAttributes', ...iconNames.map(n => `icons/${n}`)]) {
  const source = await readFile(`node_modules/lucide/dist/esm/${name}.mjs`, 'utf8');
  await writeFile(`${target}/lucide/${name}.mjs`, source.replace(/\/\/# sourceMappingURL=.*\n?/g, ''));
}
await copyFile('node_modules/lucide/LICENSE', `${target}/lucide/LICENSE`);
console.log('PDF.js, Basecoat UI and selected Lucide modules copied to dist/vendor.');
