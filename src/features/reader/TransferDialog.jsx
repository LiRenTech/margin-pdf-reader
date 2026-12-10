import { memo } from 'react';
import Icon from '../../components/Icon.jsx';

// This stable host is mounted by React; the controller owns its interactive contents.
const TransferDialog = memo(function TransferDialog() {
  return (
    <dialog id="transferDialog" className="dialog transfer-dialog" aria-labelledby="transferTitle">
      <div className="modal-content">
        <header>
          <h2 id="transferTitle">批注导入 / 导出</h2>
          <p>备份与迁移批注，或导出元数据及格式说明供 AI 读取。</p>
        </header>
        <div className="transfer-tabs" role="group" aria-label="导入或导出">
          <button id="exportTransferTab" className="btn" data-variant="outline" aria-pressed="true">
            导出字符串
          </button>
          <button
            id="importTransferTab"
            className="btn"
            data-variant="outline"
            aria-pressed="false"
          >
            导入字符串
          </button>
          <button id="aiTransferTab" className="btn" data-variant="outline" aria-pressed="false">
            元数据与 Prompt
          </button>
        </div>
        <section id="exportSection">
          <p className="transfer-hint">
            保留完整文字与笔迹采样点，坐标精确到两位小数。不包含 PDF
            文件本身。生成后复制并妥善保存。
          </p>
          <textarea
            id="exportString"
            className="textarea transfer-string"
            aria-label="导出的批注字符串"
            readOnly
            spellCheck="false"
            placeholder="正在生成批注字符串…"
          ></textarea>
          <div className="transfer-actions">
            <button id="copyTransfer" className="btn" disabled>
              复制字符串
            </button>
          </div>
        </section>
        <section id="aiSection" hidden>
          <p className="transfer-hint">
            导出文件信息、批注、摘录、位置与书签。Prompt 说明各字段含义及解析方式，可与 JSON
            一起复制给其他 AI。 不包含 PDF 全文或页面图像。
          </p>
          <label className="transfer-field-label" htmlFor="aiJson">
            JSON 元数据
          </label>
          <textarea
            id="aiJson"
            className="textarea transfer-string transfer-json"
            readOnly
            spellCheck="false"
            placeholder="正在生成 JSON…"
          ></textarea>
          <label className="transfer-field-label" htmlFor="aiPrompt">
            给 AI 的 Prompt
          </label>
          <textarea
            id="aiPrompt"
            className="textarea transfer-string"
            readOnly
            spellCheck="false"
          ></textarea>
          <div className="transfer-actions">
            <button id="downloadAiJson" className="btn" data-variant="outline" disabled>
              下载 JSON
            </button>
            <button id="copyAiJson" className="btn" data-variant="outline" disabled>
              复制 JSON
            </button>
            <button id="copyAiExport" className="btn" disabled>
              复制 JSON + Prompt
            </button>
          </div>
        </section>
        <section id="importSection" hidden>
          <p className="transfer-hint">
            可以导入到不同的 PDF。按页码与页面相对位置放置，不会自动寻找相同文字。重复批注会跳过。
          </p>
          <textarea
            id="importString"
            className="textarea transfer-string"
            aria-label="粘贴批注字符串"
            spellCheck="false"
            autoComplete="off"
            placeholder="粘贴以“阅1”或“阅2”开头的完整字符串"
          ></textarea>
          <label className="transfer-offset" htmlFor="transferOffset">
            页码偏移{' '}
            <input
              id="transferOffset"
              className="input"
              type="number"
              defaultValue="0"
              min="-100000"
              max="100000"
              step="1"
            />
            <span>0 保持页码，1 将原第 1 页放到第 2 页</span>
          </label>
          <div id="transferPreview" className="transfer-preview" hidden>
            <p id="transferPreviewText"></p>
            <label id="skipMissingRow" hidden>
              <input id="skipMissing" type="checkbox" />
              跳过当前 PDF 没有的页面，仅导入可用项
            </label>
          </div>
          <div className="transfer-actions">
            <button id="applyTransfer" className="btn" disabled>
              合并导入
            </button>
          </div>
        </section>
        <p id="transferStatus" className="transfer-status" role="status" aria-live="polite"></p>
        <button
          id="closeTransfer"
          className="btn"
          data-variant="ghost"
          data-size="icon-sm"
          aria-label="关闭批注导入导出"
        >
          <Icon name="close" />
        </button>
      </div>
    </dialog>
  );
});
export default TransferDialog;
