import { memo } from 'react';
import Icon from '../../components/Icon.jsx';

// This stable host is mounted by React; the controller owns its interactive contents.
const HelpDialog = memo(function HelpDialog() {
  return (
    <dialog id="helpDialog" className="dialog help-dialog" aria-labelledby="helpTitle">
      <div className="modal-content">
        <header>
          <div className="modal-icon">
            <Icon name="keyboard" />
          </div>
          <h2 id="helpTitle">自在阅读，随手记录</h2>
          <p>几个简单的操作，留下自己的理解。</p>
        </header>
        <section>
          <div className="help-items">
            <div>
              <span>
                <Icon name="plus" />
              </span>
              <p>
                <strong>缩放与移动</strong>
                <span>
                  Mac 使用 ⌘ Command + 滚轮，其他系统使用 Ctrl +
                  滚轮平滑缩放（5%–500%）。按住鼠标中键拖动视野；点击缩放比例恢复适宽。
                </span>
              </p>
            </div>
            <div>
              <span>
                <Icon name="cursor" />
              </span>
              <p>
                <strong>选择文字</strong>
                <span>选中文字，再通过浮动菜单高亮或批注。</span>
              </p>
              <kbd className="kbd">V</kbd>
            </div>
            <div>
              <span>
                <Icon name="highlight" />
              </span>
              <p>
                <strong>文字高亮</strong>
                <span>拖动选中文字，松开即可用荧光黄高亮。</span>
              </p>
              <kbd className="kbd">H</kbd>
            </div>
            <div>
              <span>
                <Icon name="pen" />
              </span>
              <p>
                <strong>自由画笔</strong>
                <span>自由书写、圈重点，支持四色和粗细调整。</span>
              </p>
              <kbd className="kbd">D</kbd>
            </div>
            <div>
              <span>
                <Icon name="minus" />
              </span>
              <p>
                <strong>横线批注</strong>
                <span>拖动绘制水平横线，支持四色和粗细调整。</span>
              </p>
              <kbd className="kbd">L</kbd>
            </div>
            <div>
              <span>
                <Icon name="comment" />
              </span>
              <p>
                <strong>文字批注</strong>
                <span>点击页面写下想法，右侧集中查看。</span>
              </p>
              <kbd className="kbd">N</kbd>
            </div>
            <div>
              <span>
                <Icon name="eraser" />
              </span>
              <p>
                <strong>删除标注</strong>
                <span>按住拖动预览将擦除的标记，松开后删除；Esc 取消，⌘ / Ctrl + Z 撤销。</span>
              </p>
              <kbd className="kbd">E</kbd>
            </div>
          </div>
          <div className="local-info">
            <span>
              <Icon name="lock" />
            </span>
            <p>
              笔记只保存在当前浏览器，PDF 原件不会改写。清除网站数据会删除笔记。可通过顶栏“批注导入
              / 导出”复制压缩字符串备份或迁移，也可导出 JSON 元数据与格式说明供 AI
              读取，不会自动云同步。
            </p>
          </div>
        </section>
        <footer>
          <button id="helpDone" className="btn">
            开始阅读
            <span>
              <Icon name="chevron-right" />
            </span>
          </button>
        </footer>
        <button
          id="closeHelp"
          className="btn"
          data-variant="ghost"
          data-size="icon-sm"
          aria-label="关闭使用说明"
        >
          <Icon name="close" />
        </button>
      </div>
    </dialog>
  );
});
export default HelpDialog;
