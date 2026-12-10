import { collectTransfer, prepareImport } from './transfer-model.mjs';
import { createAiExport } from './ai-export.mjs';
export function initTransfer({ root, scope, state, commit, prepare, notify }) {
  const $ = (id) => scope.element(root.querySelector(`#${id}`));
  let owner = null,
    serial = 0,
    worker = null,
    aiExport = null,
    exportFileName = '',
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
    $('applyTransfer').disabled = !$('importString').value.trim();
    $('transferPreview').hidden = true;
    $('skipMissing').checked = false;
    status.textContent = '';
  }
  function mode(name) {
    invalidate();
    $('exportSection').hidden = name !== 'export';
    $('importSection').hidden = name !== 'import';
    $('aiSection').hidden = name !== 'ai';
    for (const id of ['export', 'import', 'ai'])
      $(id + 'TransferTab').setAttribute('aria-pressed', String(id === name));
  }
  function open() {
    if (!state.pdf || state.loading) return;
    prepare();
    owner = state.pdf;
    exportSummary = '';
    aiExport = null;
    exportFileName = state.name;
    $('aiJson').value = '';
    $('aiPrompt').value = '';
    setAiActionsDisabled(true);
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
  $('aiTransferTab').onclick = () => {
    mode('ai');
    generateAiExport();
  };
  function setAiActionsDisabled(disabled) {
    for (const id of ['copyAiJson', 'copyAiExport', 'downloadAiJson']) $(id).disabled = disabled;
  }
  async function generateAiExport() {
    if (aiExport) {
      status.textContent = '可复制 JSON，或连同 Prompt 一起复制给 AI。';
      return;
    }
    stop();
    const token = serial;
    setAiActionsDisabled(true);
    status.textContent = '正在整理批注元数据…';
    try {
      const bundle = await collectTransfer(
        owner,
        structuredClone(state.annotations),
        structuredClone(state.bookmarks),
      );
      if (!current(token)) return;
      aiExport = createAiExport(bundle, exportFileName);
      $('aiJson').value = aiExport.json;
      $('aiPrompt').value = aiExport.prompt;
      setAiActionsDisabled(false);
      status.textContent = '可复制 JSON，或连同 Prompt 一起复制给 AI。';
    } catch (error) {
      if (current(token)) status.textContent = error.message;
    }
  }
  async function copyAiExport(combined) {
    if (!aiExport) return;
    try {
      await navigator.clipboard.writeText(combined ? aiExport.combined : aiExport.json);
      notify(combined ? 'JSON 与 Prompt 已复制，可粘贴给 AI' : 'JSON 元数据已复制');
    } catch {
      $('aiJson').focus();
      $('aiJson').select();
      status.textContent = combined
        ? '无法访问剪贴板，请分别选中上方 JSON 和 Prompt 手动复制。'
        : '已选中 JSON，请按 ⌘ / Ctrl + C 复制。';
    }
  }
  $('copyAiJson').onclick = () => copyAiExport(false);
  $('copyAiExport').onclick = () => copyAiExport(true);
  $('downloadAiJson').onclick = () => {
    if (!aiExport) return;
    const url = URL.createObjectURL(new Blob([aiExport.json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${exportFileName.replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]/g, '_') || '阅读笔记'}-批注元数据.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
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
  $('applyTransfer').onclick = async () => {
    if (owner !== state.pdf || state.loading || $('applyTransfer').disabled) return;
    stop();
    const token = serial;
    const skipMissing = $('skipMissing').checked;
    const offset = Number($('transferOffset').value);
    $('applyTransfer').disabled = true;
    $('transferPreview').hidden = true;
    status.textContent = '正在读取并检查批注…';
    try {
      const bundle = await codec('decode', $('importString').value);
      if (!current(token)) return;
      const result = await prepareImport(bundle, owner, state.annotations, state.bookmarks, offset);
      if (!current(token)) return;
      $('transferPreview').hidden = false;
      $('transferPreviewText').textContent =
        `可导入 ${result.annotations.length} 条批注、${result.bookmarks.length} 个书签；已存在 ${result.duplicates} 项。${result.missing ? `有 ${result.missing} 项对应的页码超出当前 PDF（${owner.numPages} 页），请调整页码偏移或选择跳过。` : ''}`;
      $('skipMissingRow').hidden = !result.missing;
      if (result.missing && !skipMissing) {
        status.textContent = '尚未导入：存在超出当前 PDF 的页码，请调整页码偏移或勾选跳过后重试。';
        return;
      }
      if (!result.annotations.length && !result.bookmarks.length) {
        status.textContent = '没有可导入的新批注或书签。';
        return;
      }
      if (state.loading) return;
      commit(() => {
        state.annotations = state.annotations.concat(result.annotations);
        state.bookmarks = state.bookmarks.concat(result.bookmarks);
      });
      dialog.close();
      notify(
        `已导入 ${result.annotations.length} 条批注、${result.bookmarks.length} 个书签，可撤销`,
      );
    } catch (error) {
      if (current(token)) {
        status.textContent = error.message;
      }
    } finally {
      if (current(token)) $('applyTransfer').disabled = !$('importString').value.trim();
    }
  };
  return { open };
}
