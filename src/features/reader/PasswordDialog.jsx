import { memo } from 'react';
import Icon from '../../components/Icon.jsx';

// This stable host is mounted by React; the controller owns its interactive contents.
const PasswordDialog = memo(function PasswordDialog() {
  return (
    <dialog id="passwordDialog" className="dialog password-dialog" aria-labelledby="passwordTitle">
      <div className="modal-content">
        <header>
          <div className="modal-icon">
            <Icon name="lock" />
          </div>
          <h2 id="passwordTitle">这份 PDF 需要密码</h2>
          <p id="passwordHint">输入文档密码后继续阅读。</p>
        </header>
        <form id="passwordForm">
          <section>
            <label className="label" htmlFor="pdfPassword">
              文档密码
            </label>
            <input
              className="input"
              id="pdfPassword"
              type="password"
              autoComplete="off"
              placeholder="输入密码"
              aria-label="PDF 文档密码"
              required
            />
          </section>
          <footer>
            <button id="cancelPassword" className="btn" data-variant="outline" type="button">
              取消
            </button>
            <button className="btn" type="submit">
              打开文档
            </button>
          </footer>
        </form>
      </div>
    </dialog>
  );
});
export default PasswordDialog;
