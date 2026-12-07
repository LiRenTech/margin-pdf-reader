import { memo } from 'react';
import Tabs from '../../components/Tabs.jsx';
import Icon from '../../components/Icon.jsx';

const navigationTabs = [
  {
    id: 'thumbTab',
    panel: 'thumbnailList',
    label: '页面',
    icon: 'grid',
    className: 'thumbnail-list',
  },
  {
    id: 'outlineTab',
    panel: 'outlineList',
    label: '目录',
    icon: 'outline',
    className: 'outline-list',
  },
  {
    id: 'bookmarkTab',
    panel: 'bookmarkPanel',
    label: '书签',
    icon: 'bookmark',
    className: 'bookmark-panel',
    children: (
      <>
        <div className="bookmark-panel-heading">
          <span id="bookmarkCount">0 个书签</span>
          <button id="addBookmark" className="btn" data-variant="outline" data-size="sm" disabled>
            <Icon name="plus" />
            添加书签
          </button>
        </div>
        <div id="bookmarkList" className="bookmark-list" aria-label="按位置排序的书签" />
      </>
    ),
  },
];
const annotationTabs = [
  {
    id: 'inkNotesTab',
    panel: 'inkNotesList',
    label: '涂鸦',
    icon: 'pen',
    className: 'annotation-page-list',
  },
  {
    id: 'highlightNotesTab',
    panel: 'highlightNotesList',
    label: '荧光笔',
    icon: 'highlight',
    className: 'annotation-page-list',
  },
  {
    id: 'textNotesTab',
    panel: 'notesList',
    label: '批注',
    icon: 'comment',
    className: 'notes-list',
  },
];

// This stable host is mounted by React; the controller owns its interactive contents.
const ReaderWorkspace = memo(function ReaderWorkspace() {
  return (
    <div className="workspace">
      <button
        className="btn sidebar-reopen sidebar-reopen-left"
        data-variant="outline"
        id="togglePages"
        data-tooltip="展开文档导航"
        data-side="right"
        aria-label="展开文档导航"
        aria-expanded="true"
        aria-controls="pageSidebar"
      >
        <Icon name="panel-left" />
      </button>
      <button
        className="btn sidebar-reopen sidebar-reopen-right"
        data-variant="outline"
        id="toggleNotes"
        data-tooltip="展开我的批注"
        data-side="left"
        aria-label="展开我的批注"
        aria-expanded="true"
        aria-controls="notesSidebar"
      >
        <Icon name="panel-right" />
      </button>
      <aside className="page-sidebar" id="pageSidebar" aria-label="页面导航">
        <div
          id="resizePages"
          className="sidebar-resizer sidebar-resizer-left"
          role="separator"
          aria-orientation="vertical"
          aria-label="调整页面导航宽度"
          aria-controls="pageSidebar"
          tabIndex="0"
        ></div>
        <div className="sidebar-heading">
          <span>文档导航</span>
          <button
            className="btn"
            data-variant="ghost"
            data-size="icon-sm"
            id="closePages"
            aria-label="关闭页面导航"
            data-tooltip="收起导航"
            data-side="right"
          >
            <Icon name="panel-left" />
          </button>
        </div>
        <Tabs id="navigationTabs" label="文档导航类型" tabs={navigationTabs} />
      </aside>
      <main className="reader-main">
        <div id="bookmarkPlacement" className="bookmark-placement" hidden>
          <span id="bookmarkPlacementText" role="status"></span>
          <button
            id="cancelBookmarkPlacement"
            className="btn"
            data-variant="outline"
            data-size="sm"
          >
            取消 <kbd>Esc</kbd>
          </button>
        </div>
        <div className="reader-scroll" id="readerScroll" tabIndex="0" aria-label="PDF 阅读区域">
          <div className="reader-empty" id="readerEmpty">
            <span>
              <Icon name="file" />
            </span>
            <h1>打开一份 PDF，开始阅读</h1>
            <p>将文件拖到这里，或选择本地文件</p>
            <button className="btn" id="emptyOpenButton">
              <span>
                <Icon name="folder" />
              </span>
              打开 PDF
            </button>
          </div>
          <div className="pages" id="pages" hidden></div>
          <div className="loading-cover" id="loadingCover" hidden>
            <span className="spinner">
              <Icon name="loading" />
            </span>
            <p id="loadingText">正在打开 PDF…</p>
          </div>
        </div>
      </main>
      <aside className="notes-sidebar" id="notesSidebar" aria-label="我的批注">
        <div
          id="resizeNotes"
          className="sidebar-resizer sidebar-resizer-right"
          role="separator"
          aria-orientation="vertical"
          aria-label="调整批注侧栏宽度"
          aria-controls="notesSidebar"
          tabIndex="0"
        ></div>
        <div className="notes-heading">
          <div className="notes-title">
            <span>
              <Icon name="notebook" />
            </span>
            <h1>我的批注</h1>
            <span id="notesCount" className="badge" data-variant="secondary">
              0
            </span>
          </div>
          <button
            className="btn"
            data-variant="ghost"
            data-size="icon-sm"
            id="closeNotes"
            aria-label="关闭批注面板"
            data-tooltip="收起批注"
            data-side="left"
          >
            <Icon name="panel-right" />
          </button>
        </div>
        <Tabs
          id="annotationTabs"
          label="标记类型"
          className="annotation-tabs"
          tabs={annotationTabs}
        >
          <div className="annotation-summary">
            <span id="annotationCount" />
          </div>
        </Tabs>
      </aside>
    </div>
  );
});
export default ReaderWorkspace;
