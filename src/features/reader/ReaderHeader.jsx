import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { useReader, useReaderCommand } from '../../ReaderContext.jsx';
import { annotationColorFor, isInk } from '../../reader/core.mjs';
import { AppearanceButtons } from '../appearance/AppearanceControls.jsx';

const tools = [
  ['select', 'cursor', '选择', '选择文字 · V'],
  ['highlight', 'highlight', '高亮', '荧光黄高亮 · H'],
  ['line', 'minus', '横线', '横线批注 · L'],
  ['draw', 'pen', '画笔', '自由画笔 · D'],
  ['note', 'comment', '批注', '文字批注 · N'],
  ['erase', 'eraser', '', '拖动擦除 · E'],
];

function ToolButton({ icon, label, ...props }) {
  return (
    <button
      className="btn"
      data-variant="ghost"
      data-size="icon-sm"
      aria-label={label}
      data-tooltip={label}
      data-side="bottom"
      {...props}
    >
      <Icon name={icon} />
    </button>
  );
}

function PageControls() {
  const reader = useReader();
  const command = useReaderCommand();
  const [page, setPage] = useState('');
  useEffect(() => {
    setPage(reader.hasDocument ? String(reader.page) : '');
  }, [reader.page, reader.hasDocument]);
  function commit() {
    command('goToPage', page);
    setPage(String(Math.max(1, Math.min(Number(page) || 1, reader.pageCount))));
  }
  return (
    <div className="page-controls">
      <ToolButton
        id="previousPage"
        icon="chevron-left"
        label="上一页"
        disabled={!reader.hasDocument || reader.page <= 1}
        onClick={() => command('goToPage', reader.page - 1)}
      />
      <label>
        <input
          id="pageNumber"
          className="input"
          aria-label="页码"
          type="number"
          min="1"
          max={reader.pageCount || 1}
          disabled={!reader.hasDocument}
          value={page}
          onChange={(event) => setPage(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.target.blur();
          }}
        />
        <span>
          / <span id="pageCount">{reader.pageCount || '—'}</span>
        </span>
      </label>
      <ToolButton
        id="nextPage"
        icon="chevron-right"
        label="下一页"
        disabled={!reader.hasDocument || reader.page >= reader.pageCount}
        onClick={() => command('goToPage', reader.page + 1)}
      />
    </div>
  );
}

export default function ReaderHeader() {
  const reader = useReader();
  const command = useReaderCommand();
  const input = useRef(null);
  const color = annotationColorFor({
    type: reader.tool,
    color: isInk(reader.tool) ? reader.inkColor : reader.color,
  });
  const headerLabel = reader.headerClosed ? '展开顶部栏' : '收起顶部栏';
  return (
    <>
      <header className="app-header" id="appHeader" hidden={reader.headerClosed}>
        <div className="brand">
          <span className="brand-mark">
            <Icon name="book" />
          </span>
          <span>
            <strong>阅间</strong>
            <small>MARGIN</small>
          </span>
        </div>
        <div className="header-divider" />
        <div className="document-title">
          <span className="document-icon">
            <Icon name="file" />
          </span>
          <div>
            <span id="documentName" title={reader.name}>
              {reader.name || '尚未打开 PDF'}
            </span>
          </div>
          <span id="demoTag" hidden={!reader.demo} className="badge" data-variant="secondary">
            示例
          </span>
        </div>
        <div className="reader-toolbar">
          <div className="tool-group" id="tools" role="toolbar" aria-label="批注工具">
            {tools.map(([tool, icon, label, tooltip]) => (
              <button
                key={tool}
                className={`btn tool-button${reader.tool === tool ? ' active' : ''}`}
                data-variant="ghost"
                data-tool={tool}
                data-tooltip={tooltip}
                data-side="bottom"
                aria-label={tooltip.split(' · ')[0]}
                aria-pressed={reader.tool === tool}
                disabled={!reader.hasDocument}
                onClick={() => command('setTool', tool)}
              >
                <Icon name={icon} />
                {label && <span className="tool-label">{label}</span>}
              </button>
            ))}
          </div>
          <div className="toolbar-divider" role="separator" />
          <button
            id="colorControl"
            className="btn color-control"
            data-variant="ghost"
            popoverTarget="colorPopover"
            aria-label="标注颜色与画笔粗细"
            aria-controls="colorPopover"
            data-tooltip="颜色与笔触"
            data-side="bottom"
            hidden={!isInk(reader.tool) && reader.tool !== 'note'}
            disabled={!reader.hasDocument}
          >
            <span id="currentColor" className="current-color" style={{ background: color.fill }} />
            <Icon name="chevron-down" />
          </button>
          <div className="toolbar-spacer" />
          <PageControls />
          <div className="zoom-controls">
            <ToolButton
              id="zoomOut"
              icon="minus"
              label="缩小"
              disabled={!reader.hasDocument}
              onClick={() => command('zoomBy', -0.15)}
            />
            <button
              id="zoomLabel"
              className="btn zoom-value"
              data-variant="ghost"
              data-size="sm"
              data-side="bottom"
              data-tooltip="点击适合宽度"
              disabled={!reader.hasDocument}
              onClick={() => command('setZoom', 'fit')}
            >
              {reader.zoom === 'fit' ? '适宽' : `${Math.round(reader.zoom * 100)}%`}
            </button>
            <ToolButton
              id="zoomIn"
              icon="plus"
              label="放大"
              disabled={!reader.hasDocument}
              onClick={() => command('zoomBy', 0.15)}
            />
          </div>
          <div className="history-tools">
            <ToolButton
              id="undoButton"
              icon="undo"
              label="撤销"
              data-tooltip="撤销 · ⌘/Ctrl Z"
              disabled={!reader.canUndo}
              onClick={() => command('undo')}
            />
            <ToolButton
              id="redoButton"
              icon="redo"
              label="重做"
              data-tooltip="重做 · ⌘/Ctrl ⇧Z"
              disabled={!reader.canRedo}
              onClick={() => command('redo')}
            />
          </div>
        </div>
        <div className="header-actions">
          <AppearanceButtons />
          <ToolButton
            id="helpButton"
            className="btn help-button"
            icon="help"
            label="使用说明"
            data-tooltip="使用说明与快捷键"
            data-size="icon"
            onClick={() => document.getElementById('helpDialog').showModal()}
          />
          <a
            className="btn github-link"
            data-variant="ghost"
            href="https://github.com/LiRenTech/margin-pdf-reader"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="在新标签页打开 GitHub 仓库"
            data-tooltip="GitHub 仓库"
            data-side="bottom"
          >
            <img
              className="github-icon"
              src={`${import.meta.env.BASE_URL}assets/github-mark.png`}
              alt=""
              width="20"
              height="20"
            />
          </a>
          <button
            className="btn header-file-action"
            id="transferButton"
            aria-label="批注导入与导出"
            disabled={!reader.hasDocument}
            onClick={() => command('openTransfer')}
          >
            <Icon name="saved" />
            <span>批注导入 / 导出</span>
          </button>
          <button
            className="btn header-file-action"
            id="openButton"
            onClick={() => input.current.click()}
          >
            <Icon name="folder" />
            <span>打开 PDF</span>
          </button>
        </div>
        <input
          ref={input}
          id="fileInput"
          type="file"
          accept="application/pdf,.pdf"
          hidden
          onChange={(event) => {
            command('openFile', event.target.files[0]);
            event.target.value = '';
          }}
        />
      </header>
      <button
        className="btn header-toggle"
        data-variant="ghost"
        id="toggleHeader"
        aria-label={headerLabel}
        aria-expanded={!reader.headerClosed}
        aria-controls="appHeader"
        data-tooltip={headerLabel}
        data-side="bottom"
        onClick={() => command('toggleHeader')}
      >
        <Icon name="chevron-down" />
      </button>
    </>
  );
}
