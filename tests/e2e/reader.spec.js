import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const pdf = fileURLToPath(new URL('../../public/assets/welcome.pdf', import.meta.url));

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  await page.goto('./');
  await expect(page.locator('#readerEmpty')).toBeVisible();
  page._readerErrors = errors;
});

test.afterEach(async ({ page }) => {
  expect(page._readerErrors).toEqual([]);
});

async function openPdf(page) {
  await page.locator('#fileInput').setInputFiles(pdf);
  await expect(page.locator('#pageCount')).toHaveText('3');
  await expect(page.locator('.pdf-page.loaded').first()).toBeVisible();
  await expect(page.locator('#loadingCover')).toBeHidden();
  await expect(page.locator('.textLayer span').first()).toBeVisible();
}

async function stroke(page, tool = 'line') {
  await page.locator(`[data-tool="${tool}"]`).click();
  const layer = page.locator('.pdf-page.loaded .interaction-layer').first();
  const bounds = await layer.boundingBox();
  await page.mouse.move(bounds.x + 70, bounds.y + 140);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 210, bounds.y + 150, { steps: 6 });
  await page.mouse.up();
}

test('subpath build opens PDF, draws once, undoes, exports, and restores stored notes', async ({
  page,
}) => {
  await openPdf(page);
  await stroke(page);
  await expect(page.locator('#notesCount')).toHaveText('1');
  await expect(page.locator('.pdf-page .ink-layer path')).toHaveCount(1);
  await page.locator('#undoButton').click();
  await expect(page.locator('#notesCount')).toHaveText('0');
  await page.locator('#redoButton').click();
  await expect(page.locator('#notesCount')).toHaveText('1');
  await page.locator('#transferButton').click();
  await expect(page.locator('#exportString')).toHaveValue(/^阅1/);
  const exported = await page.locator('#exportString').inputValue();
  await page.locator('#importTransferTab').click();
  await page.locator('#importString').fill(exported);
  await page.locator('#parseTransfer').click();
  await expect(page.locator('#transferPreviewText')).toContainText('已存在 1 项');
  await page.locator('#closeTransfer').click();
  await page.locator('#undoButton').click();
  await expect(page.locator('#notesCount')).toHaveText('0');
  await page.locator('#transferButton').click();
  await page.locator('#importTransferTab').click();
  await page.locator('#importString').fill(exported);
  await page.locator('#parseTransfer').click();
  await expect(page.locator('#applyTransfer')).toBeEnabled();
  await page.locator('#applyTransfer').click();
  await expect(page.locator('#notesCount')).toHaveText('1');
  await page.locator('#undoButton').click();
  await expect(page.locator('#notesCount')).toHaveText('0');
  await page.locator('#redoButton').click();
  await expect(page.locator('#notesCount')).toHaveText('1');
  await page.reload();
  await openPdf(page);
  await expect(page.locator('#notesCount')).toHaveText('1');
  await page.locator('#zoomIn').click();
  await expect(page.locator('.pdf-page.loaded .ink-layer').first()).toBeVisible();
  await page.screenshot({ path: 'test-results/reader-desktop.png' });
});

test('React tools, tabs, notes, bookmarks and appearance remain interactive', async ({ page }) => {
  await openPdf(page);
  await page.locator('[data-tool="note"]').click();
  await page
    .locator('.pdf-page.loaded .interaction-layer')
    .first()
    .click({ position: { x: 180, y: 160 } });
  await page.locator('#noteText').fill('重构后的批注');
  await page.locator('#noteForm button[type="submit"]').click();
  await expect(page.locator('#notesCount')).toHaveText('1');
  await page.locator('#textNotesTab').click();
  await expect(page.locator('#notesList')).toContainText('重构后的批注');
  await page.locator('#bookmarkTab').click();
  await page.locator('#addBookmark').click();
  await page.locator('#bookmarkName').fill('第一处书签');
  await page.locator('#bookmarkForm button[type="submit"]').click();
  await page
    .locator('.pdf-page.loaded .interaction-layer')
    .first()
    .click({ position: { x: 180, y: 220 } });
  await expect(page.locator('#bookmarkCount')).toHaveText('1 个书签');
  await page.locator('#thumbTab').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#outlineTab')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#outlineList')).toBeVisible();
  await page.locator('#themeButton').click();
  await page.locator('[data-theme-value="dark"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('#helpButton').click();
  await expect(page.locator('#helpDialog .modal-content')).toBeVisible();
  await page.locator('#helpDone').click();
  await expect(page.locator('#helpDialog .modal-content')).toBeHidden();
});

test('mobile layout opens a file and keeps toolbar and drawers usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPdf(page);
  await expect(page.locator('#pageSidebar')).toBeHidden();
  await page.locator('#togglePages').click();
  await expect(page.locator('#pageSidebar')).toBeVisible();
  await page.locator('#closePages').click();
  await page.locator('#toggleHeader').click();
  await expect(page.locator('#appHeader')).toBeHidden();
  await page.locator('#toggleHeader').click();
  await expect(page.locator('#appHeader')).toBeVisible();
  await page.screenshot({ path: 'test-results/reader-mobile.png' });
});

test('selection highlighting and erasing still use the PDF coordinate system', async ({
  page,
  request,
}) => {
  for (const asset of [
    'vendor/cmaps/UniGB-UCS2-H.bcmap',
    'vendor/standard_fonts/FoxitSerif.pfb',
    'vendor/wasm/openjpeg.wasm',
  ]) {
    const response = await request.get(asset);
    expect(response.ok()).toBeTruthy();
    expect((await response.body()).length).toBeGreaterThan(100);
  }
  await openPdf(page);
  await stroke(page, 'draw');
  await page.locator('[data-tool="erase"]').click();
  const bounds = await page.locator('.pdf-page.loaded .interaction-layer').first().boundingBox();
  await page.mouse.move(bounds.x + 130, bounds.y + 110);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 130, bounds.y + 170, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('#notesCount')).toHaveText('0');
  await page.locator('[data-tool="highlight"]').click();
  await page
    .locator('.pdf-page.loaded .textLayer span')
    .filter({ hasText: 'LESS SCROLLING' })
    .evaluate((span) => {
      const range = document.createRange();
      range.selectNodeContents(span);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    });
  await expect(page.locator('#notesCount')).toHaveText('1');
  await expect(page.locator('.pdf-page.loaded .highlight-layer path')).toHaveCount(1);
  await page.locator('#highlightNotesTab').click();
  await expect(page.locator('#highlightNotesList .annotation-page-item')).toHaveCount(1);
});
