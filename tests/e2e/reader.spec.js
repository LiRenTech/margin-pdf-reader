import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const pdf = fileURLToPath(new URL('../../public/assets/welcome.pdf', import.meta.url));
const zoomModifier = process.platform === 'darwin' ? 'Meta' : 'Control';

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

async function waitForZoom(page) {
  await expect(page.locator('#pages')).not.toHaveClass(/is-zooming/);
  await expect(page.locator('.pdf-page.loaded').first()).toBeVisible();
}

for (const platform of ['macOS', 'Windows', 'Linux']) {
  test(`${platform} wheel zoom uses only the platform modifier`, async ({ page }) => {
    await page.addInitScript((platform) => {
      Object.defineProperty(navigator, 'userAgentData', {
        value: { platform },
        configurable: true,
      });
      Object.defineProperty(navigator, 'platform', {
        value:
          platform === 'macOS' ? 'MacIntel' : platform === 'Windows' ? 'Win32' : 'Linux x86_64',
        configurable: true,
      });
    }, platform);
    await page.reload();
    await openPdf(page);
    const accepted = platform === 'macOS' ? 'metaKey' : 'ctrlKey';
    const ignored = platform === 'macOS' ? 'ctrlKey' : 'metaKey';
    const wheel = (modifier) =>
      page.locator('#readerScroll').evaluate((node, modifier) => {
        const rect = node.getBoundingClientRect();
        const event = new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          deltaY: -120,
          clientX: rect.left + 300,
          clientY: rect.top + 300,
          [modifier]: true,
        });
        node.dispatchEvent(event);
        return event.defaultPrevented;
      }, modifier);
    expect(await wheel(ignored)).toBe(false);
    await expect(page.locator('#zoomLabel')).toHaveText('适宽');
    expect(await wheel(accepted)).toBe(true);
    await expect(page.locator('#zoomLabel')).not.toHaveText('适宽');
    await waitForZoom(page);
  });
}

test('zoom buttons animate existing content and preserve the viewport center', async ({ page }) => {
  await openPdf(page);
  const result = await page.evaluate(async () => {
    const scroller = document.querySelector('#readerScroll');
    const sheet = document.querySelector('.pdf-page');
    scroller.scrollTop = 200;
    const centerY = scroller.getBoundingClientRect().top + scroller.clientHeight / 2;
    const before = sheet.getBoundingClientRect();
    const anchor = (centerY - before.top) / before.height;
    const canvas = sheet.querySelector('canvas');
    const widths = [];
    document.querySelector('#zoomIn').click();
    const immediateWidth = sheet.getBoundingClientRect().width;
    const start = performance.now();
    while (performance.now() - start < 120) {
      await new Promise(requestAnimationFrame);
      widths.push(sheet.getBoundingClientRect().width);
    }
    const retainedCanvas = canvas.isConnected;
    while (document.querySelector('#pages').classList.contains('is-zooming'))
      await new Promise(requestAnimationFrame);
    const after = sheet.getBoundingClientRect();
    return {
      before: before.width,
      immediateWidth,
      widths,
      retainedCanvas,
      after: after.width,
      drift: Math.abs(after.top + anchor * after.height - centerY),
    };
  });
  expect(result.immediateWidth).toBeCloseTo(result.before, 1);
  expect(result.retainedCanvas).toBe(true);
  expect(result.widths.some((width) => width > result.before && width < result.after)).toBe(true);
  expect(result.drift).toBeLessThan(2);
  await waitForZoom(page);
  await page.locator('#zoomLabel').click();
  await expect(page.locator('#zoomLabel')).toHaveText('适宽');
  await waitForZoom(page);
});

test('platform modifier wheel zooms around the pointer, clamps at 5–500%, and leaves ordinary scrolling intact', async ({
  page,
}) => {
  await openPdf(page);
  const bounds = await page.locator('#readerScroll').boundingBox();
  const pointer = { x: bounds.x + bounds.width * 0.65, y: bounds.y + 320 };
  const pointOnPage = () =>
    page
      .locator('.pdf-page')
      .first()
      .evaluate((sheet, point) => {
        const rect = sheet.getBoundingClientRect();
        return { x: (point.x - rect.left) / rect.width, y: (point.y - rect.top) / rect.height };
      }, pointer);
  const before = await pointOnPage();
  await page.mouse.move(pointer.x, pointer.y);
  await page.keyboard.down(zoomModifier);
  await page.mouse.wheel(0, -180);
  await expect(page.locator('#zoomLabel')).not.toHaveText('适宽');
  await waitForZoom(page);
  const after = await pointOnPage();
  expect(after.x).toBeCloseTo(before.x, 2);
  expect(after.y).toBeCloseTo(before.y, 2);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -600);
  await expect(page.locator('#zoomLabel')).toHaveText('500%');
  await waitForZoom(page);
  await page.mouse.wheel(0, -120);
  await expect(page.locator('#zoomLabel')).toHaveText('500%');
  const canvasSize = await page
    .locator('.pdf-page canvas')
    .first()
    .evaluate((canvas) => canvas.width * canvas.height);
  expect(canvasSize).toBeLessThanOrEqual(16_000_000);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 600);
  await expect(page.locator('#zoomLabel')).toHaveText('5%');
  await waitForZoom(page);
  await page.mouse.wheel(0, 120);
  await expect(page.locator('#zoomLabel')).toHaveText('5%');
  await page.keyboard.up(zoomModifier);
  await page.locator('#zoomLabel').click();
  await waitForZoom(page);
  await page.mouse.move(pointer.x, pointer.y);
  await page.locator('#readerScroll').evaluate((node) => {
    node.scrollTop = 0;
  });
  const scrollBefore = await page.locator('#readerScroll').evaluate((node) => node.scrollTop);
  await page.mouse.wheel(0, 250);
  await expect
    .poll(() => page.locator('#readerScroll').evaluate((node) => node.scrollTop))
    .toBeGreaterThan(scrollBefore);
  await expect(page.locator('#zoomLabel')).toHaveText('适宽');
});

test('middle drag pans both axes in annotation mode and releases cleanly', async ({ page }) => {
  await openPdf(page);
  const bounds = await page.locator('#readerScroll').boundingBox();
  await page.mouse.move(bounds.x + 300, bounds.y + 300);
  await page.keyboard.down(zoomModifier);
  await page.mouse.wheel(0, -450);
  await page.keyboard.up(zoomModifier);
  await waitForZoom(page);
  await page.locator('[data-tool="draw"]').click();
  const scroller = page.locator('#readerScroll');
  await scroller.evaluate((node) => {
    node.scrollLeft = 250;
    node.scrollTop = 350;
  });
  const position = () => scroller.evaluate((node) => ({ x: node.scrollLeft, y: node.scrollTop }));
  const before = await position();
  await page.mouse.move(bounds.x + 300, bounds.y + 300);
  await page.mouse.down({ button: 'middle' });
  await expect(scroller).toHaveClass(/is-panning/);
  await page.mouse.move(bounds.x + 180, bounds.y + 220, { steps: 6 });
  await page.mouse.up({ button: 'middle' });
  await expect(scroller).not.toHaveClass(/is-panning/);
  const after = await position();
  expect(after.x - before.x).toBeCloseTo(120, 0);
  expect(after.y - before.y).toBeCloseTo(80, 0);
  await page.mouse.move(bounds.x + 100, bounds.y + 140);
  expect(await position()).toEqual(after);
  await expect(page.locator('#notesCount')).toHaveText('0');
  // A lost window focus must end the gesture even without a pointerup.
  await page.mouse.down({ button: 'middle' });
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(scroller).not.toHaveClass(/is-panning/);
  await page.mouse.up({ button: 'middle' });
  await page.locator('#zoomLabel').click();
  await waitForZoom(page);
  await stroke(page);
  await expect(page.locator('#notesCount')).toHaveText('1');
});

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
  await expect(page.locator('#exportString')).toHaveValue(/^阅2/);
  const exported = await page.locator('#exportString').inputValue();
  await page.locator('#importTransferTab').click();
  await page.locator('#importString').fill(exported);
  await expect(page.getByRole('button', { name: '检查字符串' })).toHaveCount(0);
  await page.locator('#applyTransfer').click();
  await expect(page.locator('#transferPreviewText')).toContainText('已存在 1 项');
  await expect(page.locator('#notesCount')).toHaveText('1');
  await page.locator('#closeTransfer').click();
  await page.locator('#undoButton').click();
  await expect(page.locator('#notesCount')).toHaveText('0');
  await page.locator('#transferButton').click();
  await page.locator('#importTransferTab').click();
  await expect(page.locator('#applyTransfer')).toBeDisabled();
  await page.locator('#importString').fill('无效的批注字符串');
  await page.locator('#applyTransfer').click();
  await expect(page.locator('#transferStatus')).toContainText('不是受支持的批注字符串');
  await expect(page.locator('#transferDialog .modal-content')).toBeVisible();
  await expect(page.locator('#notesCount')).toHaveText('0');
  await page.locator('#importString').fill(exported);
  await page.locator('#transferOffset').fill('3');
  await page.locator('#applyTransfer').click();
  await expect(page.locator('#transferStatus')).toContainText('尚未导入');
  await expect(page.locator('#skipMissingRow')).toBeVisible();
  await expect(page.locator('#notesCount')).toHaveText('0');
  await page.locator('#transferOffset').fill('0');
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

test('AI export copies readable JSON and Prompt and downloads metadata', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openPdf(page);
  await page.locator('#transferButton').click();
  await page.locator('#aiTransferTab').click();
  await expect(page.locator('#copyAiExport')).toBeEnabled();
  expect(JSON.parse(await page.locator('#aiJson').inputValue()).summary).toEqual({
    annotationCount: 0,
    bookmarkCount: 0,
  });
  await page.locator('#closeTransfer').click();
  await stroke(page);
  await page.locator('#transferButton').click();
  await page.locator('#aiTransferTab').click();
  await expect(page.locator('#copyAiExport')).toBeEnabled();
  const json = await page.locator('#aiJson').inputValue();
  const prompt = await page.locator('#aiPrompt').inputValue();
  const data = JSON.parse(json);
  expect(data.document).toEqual({ fileName: 'welcome.pdf', pageCount: 3 });
  expect(data.annotations).toHaveLength(1);
  expect(data.annotations[0]).toMatchObject({ type: 'line', page: 1, frame: 0 });
  expect(prompt).toContain('不包含 PDF 全文');
  await page.locator('#copyAiJson').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(json);
  await page.locator('#copyAiExport').click();
  const combined = await page.evaluate(() => navigator.clipboard.readText());
  expect(combined).toContain(prompt);
  expect(combined.endsWith(json)).toBe(true);
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#downloadAiJson').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('welcome-批注元数据.json');
  expect(await readFile(await download.path(), 'utf8')).toBe(json);
  await page.screenshot({ path: 'test-results/reader-ai-export-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#copyAiExport').scrollIntoViewIfNeeded();
  const bounds = await page.locator('#copyAiExport').boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: 'test-results/reader-ai-export-mobile.png' });
  await page.locator('#exportTransferTab').click();
  await expect(page.locator('#exportString')).toHaveValue(/^阅2/);
  await page.locator('#aiTransferTab').click();
  await expect(page.locator('#aiJson')).toHaveValue(json);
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
