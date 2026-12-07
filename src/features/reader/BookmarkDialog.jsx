import { memo } from 'react';
import Icon from '../../components/Icon.jsx';

// This stable host is mounted by React; the controller owns its interactive contents.
const BookmarkDialog = memo(function BookmarkDialog() {
  return (
    <dialog
      id="bookmarkDialog"
      className="dialog bookmark-dialog"
      aria-labelledby="bookmarkDialogTitle"
    >
      <div className="modal-content">
        <header>
          <h2 id="bookmarkDialogTitle">添加书签</h2>
          <p>为想再读的位置取一个名字。</p>
        </header>
        <form id="bookmarkForm">
          <section>
            <label className="label" htmlFor="bookmarkName">
              书签名称
            </label>
            <div className="bookmark-name-input">
              <span id="bookmarkNamePreview"></span>
              <input
                id="bookmarkName"
                className="input"
                maxLength="120"
                required
                autoComplete="off"
                placeholder="例如：值得重读的一段"
              />
            </div>
          </section>
          <footer>
            <button id="cancelBookmark" type="button" className="btn" data-variant="outline">
              取消
            </button>
            <button type="submit" className="btn">
              <span id="bookmarkSubmitLabel">下一步：选择位置</span>
            </button>
          </footer>
        </form>
      </div>
    </dialog>
  );
});
export default BookmarkDialog;
