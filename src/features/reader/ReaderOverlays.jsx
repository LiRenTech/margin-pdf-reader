import { memo } from 'react';
import Icon from '../../components/Icon.jsx';

// This stable host is mounted by React; the controller owns its interactive contents.
const ReaderOverlays = memo(function ReaderOverlays() {
  return (
    <div className="reader-overlays">
      <div className="selection-menu" id="selectionMenu" hidden>
        <button className="btn" data-variant="ghost" data-size="sm" id="selectionHighlight">
          <span>
            <Icon name="highlight" />
          </span>
          高亮
        </button>
        <span className="toolbar-divider"></span>
        <button className="btn" data-variant="ghost" data-size="sm" id="selectionNote">
          <span>
            <Icon name="comment" />
          </span>
          批注
        </button>
      </div>
      <div className="reader-toast" id="toast" role="status" aria-live="polite" hidden></div>
      <div id="dropOverlay" className="drop-overlay" hidden>
        <div>
          <span>
            <Icon name="folder" />
          </span>
          <h2>把 PDF 放在这里</h2>
          <p>文档只会在你的浏览器中打开</p>
        </div>
      </div>
    </div>
  );
});
export default ReaderOverlays;
