import { cp, mkdir, copyFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const source = new URL('node_modules/pdfjs-dist/', root);
const target = new URL('public/vendor/', root);
// This directory is generated, ignored by Git, and safe to regenerate.
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
for (const folder of ['cmaps', 'standard_fonts', 'wasm']) {
  await cp(new URL(folder, source), new URL(folder, target), {
    recursive: true,
  });
}
await copyFile(new URL('LICENSE', source), new URL('PDFJS-LICENSE.txt', target));
for (const name of ['basecoat-css', 'lucide', 'react', 'react-dom']) {
  const license = name === 'basecoat-css' ? 'LICENSE.md' : 'LICENSE';
  await copyFile(
    new URL(`node_modules/${name}/${license}`, root),
    new URL(`${name}-LICENSE.txt`, target),
  );
}
console.log(`Prepared PDF resources and licenses in ${fileURLToPath(target)}`);
