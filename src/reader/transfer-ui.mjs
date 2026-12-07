import { collectTransfer, prepareImport } from './transfer-model.mjs';
export function initTransfer({ root, scope, state, commit, prepare, notify }) {
  const $ = (id) => scope.element(root.querySelector(`#${id}`));
  let owner = null,
    serial = 0,
    worker = null,
    bundle = null,
    preview = null,
    exportSummary = '';
  const dialog = $('transferDialog'),
    status = $('transferStatus');
  function stop() {
    serial++;
    worker?.terminate();
    worker = null;
  }
  function codec(action, value) {
    return new Promise((resolve, reject) => {
      const active = (worker = new Worker(new URL('./transfer-worker.mjs', import.meta.url), {
        type: 'module',
      }));
      active.onmessage = ({ data }) => {
        active.terminate();
        if (worker === active) worker = null;
        data.error ? reject(new Error(data.error)) : resolve(data.result);
      };
      active.onerror = () => {
        active.terminate();
        if (worker === active) worker = null;
        reject(new Error('无法处理批注字符串，请重试。'));
      };
      active.postMessage({ action, value });
    });
  }
  scope.add(stop);
  const current = (token) =>
    !scope.disposed && token === serial && owner === state.pdf && dialog.open;
  function invalidate() {
    stop();
    bundle = null;
    preview = null;
    $('applyTransfer').disabled = true;
    $('transferPreview').hidden = true;
    status.textContent = '';
  }
  function mode(name) {
    invalidate();
    $('exportSection').hidden = name !== 'export';
    $('importSection').hidden = name !== 'import';
    for (const id of ['export', 'import'])
      $(id + 'TransferTab').setAttribute('aria-pressed', String(id === name));
  }
  function open() {
    if (!state.pdf || state.loading) return;
    prepare();
    owner = state.pdf;
    exportSummary = '';
    $('exportString').value = '';
    $('importString').value = '';
    $('transferOffset').value = '0';
    $('skipMissing').checked = false;
    $('copyTransfer').disabled = true;
    mode('export');
    dialog.showModal();
    generateExport();
  }
  $('closeTransfer').onclick = () => dialog.close();
  scope.on(dialog, 'close', invalidate);
  $('exportTransferTab').onclick = () => {
    mode('export');
    generateExport();
  };
  $('importTransferTab').onclick = () => mode('import');
  async function generateExport() {
    if ($('exportString').value) {
      status.textContent = exportSummary;
      $('copyTransfer').disabled = false;
      return;
    }
    stop();
    const token = serial;
    status.textContent = '正在压缩批注…';
    $('copyTransfer').disabled = true;
    try {
      const data = await collectTransfer(
        owner,
        structuredClone(state.annotations),
        structuredClone(state.bookmarks),
      );
      if (!current(token)) return;
      const result = await codec('encode', data);
      if (!current(token)) return;
      $('exportString').value = result.text;
      $('copyTransfer').disabled = false;
      exportSummary = `${state.annotations.length} 条批注、${state.bookmarks.length} 个书签 · ${result.text.length.toLocaleString()} 个字符`;
      status.textContent = exportSummary;
    } catch (error) {
      if (current(token)) status.textContent = error.message;
    }
  }
  $('copyTransfer').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('exportString').value);
      notify('批注字符串已复制');
    } catch {
      $('exportString').focus();
      $('exportString').select();
      status.textContent = '已选中全部字符串，请按 ⌘ / Ctrl + C 复制。';
    }
  };
  $('exportString').onclick = () => $('exportString').select();
  $('importString').oninput = invalidate;
  $('transferOffset').oninput = invalidate;
  $('skipMissing').onchange = () => {
    $('applyTransfer').disabled =
      !preview ||
      (!preview.annotations.length && !preview.bookmarks.length) ||
      (preview.missing > 0 && !$('skipMissing').checked);
  };
  $('parseTransfer').onclick = async () => {
    invalidate();
    const token = serial;
    status.textContent = '正在读取并检查批注…';
    try {
      bundle = await codec('decode', $('importString').value);
      if (!current(token)) return;
      const result = await prepareImport(
        bundle,
        owner,
        state.annotations,
        state.bookmarks,
        Number($('transferOffset').value),
      );
      if (!current(token)) return;
      preview = result;
      $('transferPreview').hidden = false;
      $('transferPreviewText').textContent =
        `可导入 ${result.annotations.length} 条批注、${result.bookmarks.length} 个书签；已存在 ${result.duplicates} 项。${result.missing ? `有 ${result.missing} 项对应的页码超出当前 PDF（${owner.numPages} 页），请调整页码偏移或选择跳过。` : ''}`;
      $('skipMissingRow').hidden = !result.missing;
      $('skipMissing').onchange();
      status.textContent = '检查完成。导入将合并到当前 PDF，现有批注会保留。';
    } catch (error) {
      if (current(token)) {
        status.textContent = error.message;
        preview = null;
      }
    }
  };
  $('applyTransfer').onclick = () => {
    if (!preview || owner !== state.pdf || state.loading || $('applyTransfer').disabled) return;
    const result = preview;
    commit(() => {
      state.annotations = state.annotations.concat(result.annotations);
      state.bookmarks = state.bookmarks.concat(result.bookmarks);
    });
    dialog.close();
    notify(`已导入 ${result.annotations.length} 条批注、${result.bookmarks.length} 个书签，可撤销`);
  };
  return { open };
}
