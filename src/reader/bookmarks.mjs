import { icon } from './icons.mjs';
import { bookmarkColor, bookmarkPosition, compareBookmarks } from './bookmark-core.mjs';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Three nested silhouettes keep the colored ribbon legible on any background.
export function bookmarkSymbol(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 28');
  svg.setAttribute('class', 'bookmark-symbol');
  svg.setAttribute('aria-hidden', 'true');
  for (const [stroke, width, fill] of [
    ['#fff', 5, 'none'],
    ['#000', 2.5, bookmarkColor(name)],
  ]) {
    const path = document.createElementNS(svg.namespaceURI, 'path');
    for (const [key, value] of Object.entries({
      d: 'M5 4H19V24L12 19L5 24Z',
      fill,
      stroke,
      'stroke-width': width,
      'stroke-linejoin': 'round',
    }))
      path.setAttribute(key, value);
    svg.append(path);
  }
  return svg;
}

export function initBookmarks({
  root,
  scope,
  state,
  commit,
  notify,
  preparePlacement,
  navigate,
  syncPanels,
}) {
  const $ = (id) => scope.element(root.querySelector(`#${id}`));
  let placement = null,
    pointer = null,
    editor = null,
    selectedId = null;
  let navigationSerial = 0;
  scope.add(() => {
    ++navigationSerial;
    placement = null;
    pointer = null;
    editor = null;
  });

  function cancelPlacement() {
    placement = null;
    pointer = null;
    document.body.classList.remove('placing-bookmark');
    $('bookmarkPlacement').hidden = true;
  }
  function showList() {
    $('bookmarkTab').click();
    document.body.classList.remove('pages-closed');
    syncPanels();
  }
  function beginPlacement(data) {
    if (!state.pdf || state.loading) return;
    ++navigationSerial;
    preparePlacement();
    placement = { ...data, documentId: state.id };
    $('bookmarkPlacementText').textContent = data.id
      ? `移动「${data.name}」：点击页面上的新位置`
      : `添加「${data.name}」：点击页面上的位置`;
    $('bookmarkPlacement').hidden = false;
    document.body.classList.add('placing-bookmark');
    if (innerWidth <= 800) {
      document.body.classList.add('pages-closed', 'notes-closed');
      syncPanels();
    }
    $('readerScroll').focus({ preventScroll: true });
  }
  function refresh() {
    renderList();
    state.views.forEach(paintPage);
  }
  function save(change) {
    commit(change);
  }
  function editName(bookmark = null) {
    if (!state.pdf || state.loading) return;
    cancelPlacement();
    editor = { id: bookmark?.id, documentId: state.id };
    $('bookmarkDialogTitle').textContent = bookmark ? '重命名书签' : '添加书签';
    $('bookmarkName').value = bookmark?.name || `第 ${state.page} 页`;
    $('bookmarkName').setCustomValidity('');
    $('bookmarkSubmitLabel').textContent = bookmark ? '保存名称' : '下一步：选择位置';
    updateNamePreview();
    $('bookmarkDialog').showModal();
    $('bookmarkName').focus();
    $('bookmarkName').select();
  }
  function updateNamePreview() {
    $('bookmarkNamePreview').replaceChildren(bookmarkSymbol($('bookmarkName').value.trim()));
  }
  function closeEditor() {
    editor = null;
    $('bookmarkDialog').close();
  }
  function remove(bookmark) {
    if (placement?.id === bookmark.id) cancelPlacement();
    if (selectedId === bookmark.id) selectedId = null;
    save(() => {
      state.bookmarks = state.bookmarks.filter((item) => item.id !== bookmark.id);
    });
    notify('书签已删除');
    $('addBookmark').focus({ preventScroll: true });
  }
  async function jump(bookmark) {
    cancelPlacement();
    selectedId = bookmark.id;
    renderList();
    const serial = ++navigationSerial;
    try {
      await navigate(bookmark, () => serial === navigationSerial);
      if (serial !== navigationSerial) return;
      state.views.forEach(paintPage);
      const marker = state.views[bookmark.page - 1]?.bookmarkMarkers?.querySelector(
        `[data-bookmark-id="${bookmark.id}"]`,
      );
      marker?.animate(
        [
          { outlineColor: 'transparent' },
          { outlineColor: 'var(--foreground)' },
          { outlineColor: 'transparent' },
        ],
        { duration: 1200 },
      );
    } catch {
      notify('暂时无法跳到这个位置，请重试');
    }
  }
  function renderList() {
    const list = $('bookmarkList');
    list.replaceChildren();
    $('addBookmark').disabled = !state.pdf || state.loading;
    $('bookmarkCount').textContent = `${state.bookmarks.length} 个书签`;
    if (!state.bookmarks.length) {
      list.append(
        element(
          'p',
          'bookmark-empty',
          state.pdf ? '还没有书签。添加一个，记住想再读的位置。' : '打开 PDF 后，在这里添加书签。',
        ),
      );
      return;
    }
    for (const bookmark of [...state.bookmarks].sort(compareBookmarks)) {
      const row = element('div', 'bookmark-item' + (selectedId === bookmark.id ? ' selected' : ''));
      row.dataset.bookmarkId = bookmark.id;
      row.tabIndex = 0;
      row.setAttribute('role', 'link');
      row.setAttribute('aria-label', `跳到书签「${bookmark.name}」，第 ${bookmark.page} 页`);
      if (selectedId === bookmark.id) row.setAttribute('aria-current', 'location');
      const heading = element('div', 'bookmark-item-heading'),
        text = element('div', 'bookmark-item-text');
      const name = element('strong', 'bookmark-name', bookmark.name);
      name.title = bookmark.name;
      text.append(
        name,
        element(
          'span',
          'bookmark-location',
          `第 ${bookmark.page} 页 · ${Math.round(bookmark.y * 100)}%`,
        ),
      );
      heading.append(bookmarkSymbol(bookmark.name), text);
      const actions = element('div', 'bookmark-actions');
      for (const [action, label, glyph, handler] of [
        ['rename', '重命名', 'edit', () => editName(bookmark)],
        ['move', '移动到新位置', 'cursor', () => beginPlacement(bookmark)],
        ['delete', '删除', 'trash', () => remove(bookmark)],
      ]) {
        const button = element('button', 'btn');
        button.type = 'button';
        button.dataset.variant = 'ghost';
        button.dataset.action = action;
        button.setAttribute('aria-label', `${label}书签「${bookmark.name}」`);
        button.title = label;
        button.innerHTML = icon(glyph);
        button.onclick = (event) => {
          event.stopPropagation();
          handler();
        };
        actions.append(button);
      }
      row.append(heading, actions);
      row.onclick = () => jump(bookmark);
      row.onkeydown = (event) => {
        if (event.target === row && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          event.stopPropagation();
          jump(bookmark);
        }
      };
      list.append(row);
    }
  }
  function paintPage(view) {
    if (!view.bookmarkMarkers || !view.rendered) return;
    view.bookmarkMarkers.replaceChildren();
    for (const bookmark of state.bookmarks.filter((item) => item.page === view.number)) {
      const marker = element(
        'button',
        'bookmark-marker' + (selectedId === bookmark.id ? ' selected' : ''),
      );
      marker.type = 'button';
      marker.dataset.bookmarkId = bookmark.id;
      marker.style.left = `${bookmark.x * 100}%`;
      marker.style.top = `${bookmark.y * 100}%`;
      marker.title = bookmark.name;
      marker.setAttribute('aria-label', `书签：${bookmark.name}`);
      marker.append(bookmarkSymbol(bookmark.name));
      marker.onclick = () => {
        selectedId = bookmark.id;
        showList();
        refresh();
        $('bookmarkList')
          .querySelector(`[data-bookmark-id="${bookmark.id}"]`)
          ?.focus({ preventScroll: true });
      };
      view.bookmarkMarkers.append(marker);
    }
  }
  function pointerDown(event, view) {
    if (!placement || event.button !== 0 || pointer) return;
    pointer = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      view,
      moved: false,
      scrollTop: $('readerScroll').scrollTop,
      scrollLeft: $('readerScroll').scrollLeft,
    };
  }
  function pointerMove(event) {
    if (
      pointer?.id === event.pointerId &&
      Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 6
    )
      pointer.moved = true;
  }
  function pointerUp(event, view) {
    const start = pointer;
    pointer = null;
    if (
      !placement ||
      placement.documentId !== state.id ||
      !start ||
      start.id !== event.pointerId ||
      start.view !== view ||
      start.moved ||
      Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6 ||
      Math.abs($('readerScroll').scrollTop - start.scrollTop) > 2 ||
      Math.abs($('readerScroll').scrollLeft - start.scrollLeft) > 2
    )
      return;
    const position = {
      page: view.number,
      ...bookmarkPosition(event.clientX, event.clientY, view.node.getBoundingClientRect()),
    };
    const pending = placement;
    cancelPlacement();
    save(() => {
      if (pending.id) {
        const bookmark = state.bookmarks.find((item) => item.id === pending.id);
        if (!bookmark) return;
        Object.assign(bookmark, position, { updatedAt: Date.now() });
        selectedId = bookmark.id;
      } else {
        const bookmark = {
          id: crypto.randomUUID(),
          name: pending.name,
          ...position,
          createdAt: Date.now(),
        };
        state.bookmarks.push(bookmark);
        selectedId = bookmark.id;
      }
    });
    notify(pending.id ? '书签位置已更新，列表已重新排序' : '书签已添加');
  }
  function reset() {
    ++navigationSerial;
    cancelPlacement();
    closeEditor();
    selectedId = null;
    refresh();
  }
  $('addBookmark').onclick = () => editName();
  $('cancelBookmarkPlacement').onclick = cancelPlacement;
  $('cancelBookmark').onclick = closeEditor;
  scope.on($('bookmarkDialog'), 'cancel', () => {
    editor = null;
  });
  $('bookmarkName').oninput = () => {
    $('bookmarkName').setCustomValidity('');
    updateNamePreview();
  };
  $('bookmarkForm').onsubmit = (event) => {
    event.preventDefault();
    const name = $('bookmarkName').value.trim();
    if (!name) {
      $('bookmarkName').setCustomValidity('请输入书签名称');
      $('bookmarkName').reportValidity();
      return;
    }
    if (!editor || editor.documentId !== state.id) {
      closeEditor();
      return;
    }
    const id = editor.id;
    closeEditor();
    if (id) {
      const bookmark = state.bookmarks.find((item) => item.id === id);
      if (!bookmark) return;
      save(() => Object.assign(bookmark, { name, updatedAt: Date.now() }));
      $('bookmarkList')
        .querySelector(`[data-bookmark-id="${id}"] [data-action="rename"]`)
        ?.focus({ preventScroll: true });
    } else beginPlacement({ name });
  };
  return {
    refresh,
    paintPage,
    reset,
    cancelPlacement,
    isPlacing: () => !!placement,
    pointerDown,
    pointerMove,
    pointerUp,
    cancelPointer: () => {
      pointer = null;
    },
  };
}
