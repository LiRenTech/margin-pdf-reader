import { initTransfer } from './transfer-ui.mjs';
import { icon } from './icons.mjs';
import { mergeHighlight, highlightPath } from './highlights.mjs';
import { initEraser } from './eraser.mjs';
import { watchInkPointer } from './ink-pointer.mjs';
import { initAnnotationSidebar } from './annotation-sidebar.mjs';
import { initBookmarks } from './bookmarks.mjs';
import { initSidebarResize } from './sidebar-resize.mjs';
import {
  bindViewportControls,
  captureViewportAnchor,
  restoreViewportAnchor,
} from './viewport-controls.mjs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.mjs?url';
import { createScope } from './lifecycle.mjs';
import {
  HIGHLIGHT_COLOR,
  colorFor,
  inkColorFor,
  annotationColorFor,
  isInk,
  inkPoints,
  horizontalLineEnd,
  clone,
  clamp,
  rectangleToQuad,
  quadToPoints,
  pathData,
  History,
  LocalStore,
} from './core.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
const pdfAssetUrl = (path) => `${import.meta.env.BASE_URL}vendor/${path}/`;

// React owns application chrome; this controller owns PDF.js and the stable
// page/list/dialog hosts supplied by the reader feature components.
export function createReader(root, store) {
  const scope = createScope();
  const $ = (id) => scope.element(root.querySelector(`#${id}`));
  const SVG = 'http://www.w3.org/2000/svg';
  let activeLoadingTask = null;
  const storage = new LocalStore();
  let storageOK = true;
  storage.ready.catch(() => {
    storageOK = false;
  });
  const state = {
    pdf: null,
    id: null,
    name: '',
    annotations: [],
    bookmarks: [],
    history: new History(),
    page: 1,
    tool: 'select',
    color: 'yellow',
    inkColor: 'red',
    width: 2,
    zoom: 'fit',
    views: [],
    selected: null,
    epoch: 0,
    loading: false,
    demo: false,
  };
  let selectionData = null,
    draft = null,
    editingNote = null,
    toastTimer,
    observer,
    thumbObserver,
    saveSerial = 0,
    framePending = false,
    resizeTimer,
    dragDepth = 0,
    openSerial = 0;
  let renderActive = 0,
    pendingRelayout = false;
  let zoomMotion = null;
  const syncSidebarWidths = initSidebarResize({
    root,
    scope,
    onStart: () => clearTimeout(resizeTimer),
    onEnd: scheduleResizeRelayout,
  });
  const toolIcons = {
    select: 'cursor',
    highlight: 'highlight',
    draw: 'pen',
    line: 'minus',
    note: 'comment',
    erase: 'eraser',
  };
  const renderQueue = new Set();
  const eraser = initEraser({ scope, state, commit, onEnd: flushRelayout });
  const bookmarks = initBookmarks({
    root,
    scope,
    state,
    commit,
    notify,
    preparePlacement: () => setTool('select'),
    navigate: navigateBookmark,
    syncPanels,
  });
  const annotationSidebar = initAnnotationSidebar({
    root,
    scope,
    state,
    navigate: goToPage,
    focusAnnotation,
    editAnnotation,
    removeText: removeTextAnnotation,
    setTool,
    notify,
    syncPanels,
  });
  function svgEl(name, attrs = {}) {
    const el = document.createElementNS(SVG, name);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    return el;
  }
  function el(name, cls, text) {
    const node = document.createElement(name);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function notify(message, duration = 3000) {
    if (scope.disposed) return;
    const mark = el('span');
    mark.innerHTML = icon('check');
    $('toast').replaceChildren(mark, el('span', '', message));
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = scope.timeout(() => ($('toast').hidden = true), duration);
  }
  function safeLocalGet(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  function safeLocalSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {}
  }
  async function persist() {
    if (!state.id) return;
    const serial = ++saveSerial;
    const record = {
      id: state.id,
      version: 2,
      annotations: clone(state.annotations),
      bookmarks: clone(state.bookmarks),
      updatedAt: Date.now(),
    };
    try {
      await storage.put('notes', record);
    } catch {
      if (serial === saveSerial) {
        notify('笔记未能保存：请检查浏览器存储空间。', 5000);
      }
    }
  }
  function historySnapshot() {
    return { annotations: state.annotations, bookmarks: state.bookmarks };
  }
  function commit(change) {
    state.history.record(historySnapshot());
    change();
    state.selected = null;
    refreshAnnotations();
    bookmarks.refresh();
    persist();
  }
  function undo() {
    eraser.cancel();
    bookmarks.cancelPlacement();
    const notes = state.history.undo(historySnapshot());
    if (notes) {
      Object.assign(state, notes);
      state.selected = null;
      refreshAnnotations();
      bookmarks.refresh();
      persist();
    }
  }
  function redo() {
    eraser.cancel();
    bookmarks.cancelPlacement();
    const notes = state.history.redo(historySnapshot());
    if (notes) {
      Object.assign(state, notes);
      state.selected = null;
      refreshAnnotations();
      bookmarks.refresh();
      persist();
    }
  }
  function addAnnotation(annotation) {
    commit(() =>
      state.annotations.push({
        id: crypto.randomUUID(),
        color: state.color,
        createdAt: Date.now(),
        ...annotation,
      }),
    );
  }
  function removeAnnotation(id) {
    commit(() => (state.annotations = state.annotations.filter((a) => a.id !== id)));
  }
  function removeTextAnnotation(note) {
    if (note.type === 'note') {
      removeAnnotation(note.id);
      return;
    }
    commit(() => {
      const item = state.annotations.find((a) => a.id === note.id);
      if (item) {
        delete item.text;
        item.updatedAt = Date.now();
      }
    });
  }
  function setTool(tool) {
    if (!toolIcons[tool]) return;
    cancelDraft();
    eraser.cancel();
    bookmarks.cancelPlacement();
    state.tool = tool;
    document.body.classList.remove(...Object.keys(toolIcons).map((t) => `tool-${t}`));
    document.body.classList.add(`tool-${tool}`);
    clearSelection();
    publish();
  }

  function clearSelection() {
    selectionData = null;
    $('selectionMenu').hidden = true;
    window.getSelection()?.removeAllRanges();
  }
  function setColor(id) {
    const ink = isInk(state.tool),
      color = ink ? inkColorFor(id) : colorFor(id);
    state[ink ? 'inkColor' : 'color'] = color.id;
    publish();
  }
  function publish() {
    if (scope.disposed) return;
    store.update({
      hasDocument: !!state.pdf,
      name: state.name,
      demo: state.demo,
      page: state.page,
      pageCount: state.pdf?.numPages || 0,
      tool: state.tool,
      color: state.color,
      inkColor: state.inkColor,
      width: state.width,
      zoom: state.zoom,
      canUndo: !!state.history.past.length,
      canRedo: !!state.history.future.length,
      headerClosed: document.body.classList.contains('header-closed'),
    });
  }

  async function hashBytes(bytes) {
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('');
  }
  async function openDocument(bytes, name, { demo = false } = {}) {
    if (scope.disposed) return;
    if (state.loading) {
      notify('正在打开文档，请稍候');
      return;
    }
    bookmarks.cancelPlacement();
    eraser.cancel();
    state.loading = true;
    const request = ++openSerial;
    $('loadingCover').hidden = false;
    $('loadingText').textContent = '正在打开 PDF…';
    let loadingTask;
    try {
      const id = await hashBytes(bytes);
      if (scope.disposed) return;
      activeLoadingTask = loadingTask = pdfjs.getDocument({
        data: bytes.slice(),
        cMapUrl: pdfAssetUrl('cmaps'),
        cMapPacked: true,
        standardFontDataUrl: pdfAssetUrl('standard_fonts'),
        wasmUrl: pdfAssetUrl('wasm'),
        isEvalSupported: false,
      });
      loadingTask.onPassword = (update, reason) => {
        $('passwordHint').textContent =
          reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD
            ? '密码不正确，请重试。'
            : '输入文档密码后继续阅读。';
        $('pdfPassword').value = '';
        $('passwordDialog').showModal();
        $('passwordForm').onsubmit = (e) => {
          e.preventDefault();
          $('passwordDialog').close();
          update($('pdfPassword').value);
        };
        const cancel = () => {
          loadingTask.destroy();
          $('passwordDialog').close();
        };
        $('cancelPassword').onclick = cancel;
        $('passwordDialog').oncancel = cancel;
      };
      const pdf = await loadingTask.promise;
      if (scope.disposed) {
        await loadingTask.destroy();
        return;
      }
      const firstPage = await pdf.getPage(1);
      if (scope.disposed || request !== openSerial) {
        await loadingTask.destroy();
        return;
      }
      let saved;
      try {
        saved = await storage.get('notes', id);
      } catch {
        storageOK = false;
      }
      if (scope.disposed || request !== openSerial) {
        await loadingTask.destroy();
        return;
      }
      stopZoomAnimation();
      stopPan();
      observer?.disconnect();
      thumbObserver?.disconnect();
      renderQueue.clear();
      for (const v of state.views) {
        v.renderTask?.cancel();
        v.textTask?.cancel();
      }
      const old = state.pdf;
      Object.assign(state, {
        pdf,
        id,
        name,
        demo,
        annotations: saved?.annotations || [],
        bookmarks: saved?.bookmarks || [],
        history: new History(),
        page: 1,
        zoom: 'fit',
        views: [],
        epoch: state.epoch + 1,
        selected: null,
      });
      if (old) old.loadingTask.destroy().catch(() => {});
      $('readerEmpty').hidden = true;
      $('pages').hidden = false;
      clearSelection();
      publish();
      const base = firstPage.getViewport({ scale: 1 });
      state.baseWidth = base.width;
      state.baseHeight = base.height;
      $('pages').replaceChildren();
      $('thumbnailList').replaceChildren();
      $('outlineList').replaceChildren();
      for (let i = 1; i <= pdf.numPages; i++) {
        const pageNode = el('section', 'pdf-page');
        pageNode.dataset.page = i;
        pageNode.setAttribute('aria-label', `第 ${i} 页`);
        const watermark = el('span', 'page-number-watermark', String(i));
        pageNode.append(watermark);
        const thumb = el('button', 'thumbnail-item');
        thumb.setAttribute('aria-label', `跳到第 ${i} 页`);
        thumb.dataset.page = i;
        const paper = el('div', 'thumbnail-paper'),
          canvas = el('canvas'),
          label = el('span', 'thumbnail-label', String(i));
        paper.append(canvas);
        thumb.append(paper, label);
        thumb.onclick = () => goToPage(i);
        $('thumbnailList').append(thumb);
        $('pages').append(pageNode);
        const view = {
          number: i,
          node: pageNode,
          thumb,
          thumbCanvas: canvas,
          page: i === 1 ? firstPage : null,
          rendered: false,
          rendering: false,
          epoch: state.epoch,
          baseWidth: base.width,
          baseHeight: base.height,
        };
        state.views.push(view);
        sizeView(view);
      }
      bookmarks.reset();
      setupObservers();
      buildOutline(pdf, state.epoch);
      refreshAnnotations();
      updateControls();
      setTool('select');
      await renderPage(state.views[0]);
      if (scope.disposed) return;
      const remembered = Number(safeLocalGet(`yuejian:page:${id}`)) || 1;
      goToPage(clamp(remembered, 1, pdf.numPages), false);
      safeLocalSet('yuejian:last', id);
      if (storageOK) {
        const cache = {
          id,
          name,
          demo,
          updatedAt: Date.now(),
          blob:
            bytes.byteLength <= 40 * 1024 * 1024
              ? new Blob([bytes], { type: 'application/pdf' })
              : null,
        };
        try {
          await storage.put('documents', cache);
        } catch {
          notify('PDF 本地缓存失败，重新进入时需再次打开原文件。');
        }
      } else notify('浏览器存储不可用，批注可能无法保存。', 5000);
      if (!demo)
        notify(
          saved?.annotations?.length
            ? `已恢复 ${saved.annotations.length} 条批注`
            : '文档已打开，开始阅读吧',
        );
    } catch (error) {
      if (scope.disposed) return;
      console.error('Open PDF:', error);
      notify(
        error?.name === 'PasswordException'
          ? '无法打开这份加密 PDF。'
          : '无法打开这份 PDF，请检查文件是否完整或密码是否正确。',
        5000,
      );
    } finally {
      activeLoadingTask = null;
      if (!scope.disposed) {
        state.loading = false;
        $('loadingCover').hidden = true;
        bookmarks.refresh();
      }
    }
  }
  async function openFile(file) {
    if (scope.disposed || !file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      notify('请选择 PDF 文件');
      return;
    }
    try {
      await openDocument(new Uint8Array(await file.arrayBuffer()), file.name);
    } catch {
      notify('无法读取这个文件，请重新选择');
    }
  }
  function scaleFor(view, availableWidth) {
    if (state.zoom !== 'fit') return state.zoom;
    const width = view.baseWidth;
    const padding = innerWidth <= 590 ? 20 : innerWidth <= 800 ? 32 : innerWidth <= 1150 ? 48 : 68;
    return clamp(((availableWidth ?? $('readerScroll').clientWidth) - padding) / width, 0.2, 1.55);
  }
  function sizeView(view, availableWidth, scale = scaleFor(view, availableWidth)) {
    const viewport = view.page?.getViewport({ scale });
    const width = viewport?.width || view.baseWidth * scale;
    const height = viewport?.height || view.baseHeight * scale;
    view.node.style.width = `${width}px`;
    view.node.style.height = `${height}px`;
    view.displayScale = scale;
    if (view.content) view.content.style.transform = `scale(${scale / view.contentScale})`;
    if (viewport) view.viewport = viewport;
    view.node.style.setProperty('--scale-factor', scale);
    view.node.style.setProperty('--total-scale-factor', scale);
    view.node.style.setProperty('--scale-round-x', '1px');
    view.node.style.setProperty('--scale-round-y', '1px');
  }
  function setupObservers() {
    observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) queueRender(state.views[Number(e.target.dataset.page) - 1]);
      },
      { root: $('readerScroll'), rootMargin: '450px 0px' },
    );
    thumbObserver = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            const v = state.views[Number(e.target.dataset.page) - 1];
            renderThumbnail(v);
          }
      },
      { root: $('thumbnailList'), rootMargin: '150px' },
    );
    state.views.forEach((v) => {
      observer.observe(v.node);
      thumbObserver.observe(v.thumb);
    });
  }
  function queueRender(view) {
    if (zoomMotion || !view || view.rendered || view.rendering) return;
    renderQueue.add(view);
    drainRenders();
  }
  function drainRenders() {
    if (zoomMotion) return;
    while (renderActive < 2 && renderQueue.size) {
      const view = renderQueue.values().next().value;
      renderQueue.delete(view);
      if (!view.node.isConnected) continue;
      renderActive++;
      renderPage(view).finally(() => {
        renderActive--;
        drainRenders();
      });
    }
  }
  async function renderPage(view) {
    if (zoomMotion || !view || view.rendered || view.rendering || !state.pdf) return;
    const epoch = state.epoch;
    view.rendering = true;
    view.epoch = epoch;
    const doc = state.pdf;
    try {
      view.page ||= await doc.getPage(view.number);
      if (epoch !== state.epoch) return;
      const native = view.page.getViewport({ scale: 1 });
      view.baseWidth = native.width;
      view.baseHeight = native.height;
      sizeView(view);
      const viewport = view.viewport;
      const canvas = el('canvas', 'page-canvas');
      // Keep 500% zoom usable on Retina displays and large PDF sheets.
      const dpr = Math.min(
        devicePixelRatio || 1,
        2,
        Math.sqrt(16_000_000 / (viewport.width * viewport.height)),
        8192 / Math.max(viewport.width, viewport.height),
      );
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      const text = el('div', 'textLayer');
      const svg = svgEl('svg', {
        class: 'annotation-layer',
        viewBox: `0 0 ${viewport.width} ${viewport.height}`,
      });
      const highlightSvg = svgEl('svg', {
        class: 'annotation-layer highlight-layer',
        viewBox: `0 0 ${viewport.width} ${viewport.height}`,
      });
      const inkSvg = svgEl('svg', {
        class: 'annotation-layer ink-layer',
        viewBox: `0 0 ${viewport.width} ${viewport.height}`,
      });
      const eraseSvg = svgEl('svg', {
        class: 'eraser-layer',
        viewBox: `0 0 ${viewport.width} ${viewport.height}`,
      });
      const markers = el('div', 'note-markers'),
        bookmarkMarkers = el('div', 'bookmark-markers'),
        interaction = el('div', 'interaction-layer');
      const contentLayer = el('div', 'page-content');
      contentLayer.style.width = `${viewport.width}px`;
      contentLayer.style.height = `${viewport.height}px`;
      contentLayer.style.setProperty('--scale-factor', viewport.scale);
      contentLayer.style.setProperty('--total-scale-factor', viewport.scale);
      contentLayer.append(
        canvas,
        svg,
        highlightSvg,
        inkSvg,
        text,
        markers,
        bookmarkMarkers,
        eraseSvg,
        interaction,
      );
      view.renderTask = view.page.render({
        canvas,
        viewport,
        transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0],
      });
      await view.renderTask.promise;
      if (epoch !== state.epoch) return;
      const content = await view.page.getTextContent();
      if (epoch !== state.epoch) return;
      view.textTask = new pdfjs.TextLayer({
        textContentSource: content,
        container: text,
        viewport,
      });
      await view.textTask.render();
      if (epoch !== state.epoch) return;
      // Swap only once canvas and text are ready; the previous frame stays visible.
      view.node.replaceChildren(contentLayer);
      Object.assign(view, {
        content: contentLayer,
        contentScale: viewport.scale,
        svg,
        highlightSvg,
        inkSvg,
        eraseSvg,
        markers,
        bookmarkMarkers,
        interaction,
      });
      view.rendered = true;
      view.node.classList.add('loaded');
      paintPage(view);
      bookmarks.paintPage(view);
      bindPageInteraction(view);
      renderThumbnail(view);
    } catch (error) {
      if (
        error?.name !== 'RenderingCancelledException' &&
        error?.name !== 'AbortException' &&
        epoch === state.epoch
      ) {
        console.error('Page render:', error);
        const errorBox = el('div', 'page-error');
        errorBox.append(el('span', '', `第 ${view.number} 页加载失败`));
        const retry = el('button', '', '重新加载');
        retry.onclick = () => {
          view.rendering = false;
          queueRender(view);
        };
        errorBox.append(retry);
        view.node.append(errorBox);
      }
    } finally {
      if (view.epoch === epoch) view.rendering = false;
    }
  }
  async function renderThumbnail(view) {
    if (!view || view.thumbRendered || view.thumbRendering) return;
    view.thumbRendering = true;
    const doc = state.pdf;
    try {
      const page = view.page || (await doc.getPage(view.number));
      if (doc !== state.pdf) return;
      const viewport = page.getViewport({
        scale: 140 / page.getViewport({ scale: 1 }).width,
      });
      const c = view.thumbCanvas;
      c.width = Math.floor(viewport.width);
      c.height = Math.floor(viewport.height);
      view.thumb.firstChild.style.aspectRatio = `${viewport.width}/${viewport.height}`;
      await page.render({ canvas: c, viewport }).promise;
      view.thumbRendered = true;
    } catch {
    } finally {
      view.thumbRendering = false;
    }
  }
  async function buildOutline(doc, epoch) {
    try {
      const items = await doc.getOutline();
      if (epoch !== state.epoch) return;
      if (!items?.length) {
        $('outlineList').append(el('p', 'outline-empty', '这份文档没有目录'));
        return;
      }
      const walk = (nodes, parent) => {
        const list = el('ul', 'outline-children');
        for (const item of nodes) {
          const row = el('li'),
            b = el('button', 'outline-entry', item.title);
          b.title = item.title;
          b.onclick = async () => {
            try {
              const dest =
                typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
              if (!dest) return;
              const index = typeof dest[0] === 'number' ? dest[0] : await doc.getPageIndex(dest[0]);
              goToPage(index + 1);
            } catch {
              notify('这个目录位置暂时无法跳转');
            }
          };
          row.append(b);
          if (item.items?.length) walk(item.items, row);
          list.append(row);
        }
        parent.append(list);
      };
      walk(items, $('outlineList'));
    } catch {
      if (scope.disposed) return;
      $('outlineList').append(el('p', 'outline-empty', '目录暂时不可用'));
    }
  }
  function updateControls() {
    annotationSidebar.updateCurrentPage();
    publish();
    state.views.forEach((v) => {
      v.thumb.classList.toggle('active', v.number === state.page);
      if (v.number === state.page) v.thumb.setAttribute('aria-current', 'page');
      else v.thumb.removeAttribute('aria-current');
    });
  }
  function goToPage(number, smooth = true) {
    if (!state.pdf) return;
    number = clamp(Number(number) || 1, 1, state.pdf.numPages);
    state.page = number;
    const v = state.views[number - 1];
    queueRender(v);
    $('readerScroll').scrollTo({
      top: v.node.offsetTop - ($('pages').offsetTop || 0) - 20,
      behavior: smooth ? 'smooth' : 'instant',
    });
    updateControls();
    safeLocalSet(`yuejian:page:${state.id}`, String(number));
    if (innerWidth <= 800) {
      document.body.classList.add('pages-closed');
      syncPanels();
    }
  }
  async function navigateBookmark(bookmark, isCurrent) {
    const documentId = state.id,
      view = state.views[bookmark.page - 1];
    if (!view || state.loading) return;
    if (innerWidth <= 800) {
      document.body.classList.add('pages-closed', 'notes-closed');
      syncPanels();
    }
    const page = view.page || (await state.pdf.getPage(bookmark.page));
    if (scope.disposed || state.id !== documentId || !isCurrent()) return;
    view.page = page;
    const native = page.getViewport({ scale: 1 });
    view.baseWidth = native.width;
    view.baseHeight = native.height;
    sizeView(view);
    queueRender(view);
    const scroller = $('readerScroll'),
      root = scroller.getBoundingClientRect(),
      bounds = view.node.getBoundingClientRect();
    scroller.scrollTo({
      top:
        scroller.scrollTop +
        bounds.top -
        root.top +
        bookmark.y * bounds.height -
        scroller.clientHeight * 0.28,
      left:
        scroller.scrollLeft +
        bounds.left -
        root.left +
        bookmark.x * bounds.width -
        scroller.clientWidth * 0.5,
      behavior: 'instant',
    });
    state.page = bookmark.page;
    updateControls();
    safeLocalSet(`yuejian:page:${state.id}`, String(bookmark.page));
  }
  function onScroll() {
    $('selectionMenu').hidden = true;
    if (framePending) return;
    framePending = true;
    scope.frame(() => {
      framePending = false;
      const root = $('readerScroll').getBoundingClientRect();
      let best = state.page,
        min = Infinity;
      for (const v of state.views) {
        const r = v.node.getBoundingClientRect();
        if (r.bottom > root.top + 35 && r.top < root.bottom) {
          const distance = Math.abs(r.top - (root.top + 40));
          if (distance < min) {
            min = distance;
            best = v.number;
          }
        }
        if (r.bottom > root.top - 450 && r.top < root.bottom + 450) queueRender(v);
      }
      if (best !== state.page) {
        state.page = best;
        updateControls();
        safeLocalSet(`yuejian:page:${state.id}`, String(best));
      }
    });
  }
  function invalidatePages() {
    state.epoch++;
    renderQueue.clear();
    for (const v of state.views) {
      v.renderTask?.cancel();
      v.textTask?.cancel();
      v.rendering = false;
      v.rendered = false;
      v.epoch = state.epoch;
      v.node.classList.remove('loaded');
    }
  }
  function relayout() {
    if (!state.pdf) return;
    if (zoomMotion) {
      pendingRelayout = true;
      return;
    }
    if (draft || eraser.isActive() || document.body.classList.contains('resizing-sidebar')) {
      pendingRelayout = true;
      return;
    }
    pendingRelayout = false;
    bookmarks.cancelPointer();
    clearSelection();
    const anchor = captureViewportAnchor($('readerScroll'), state.views);
    invalidatePages();
    const availableWidth = $('readerScroll').clientWidth;
    for (const v of state.views) {
      sizeView(v, availableWidth);
    }
    restoreViewportAnchor($('readerScroll'), anchor);
    onScroll();
    updateControls();
  }
  function stopZoomAnimation() {
    zoomMotion = null;
    $('pages').classList.remove('is-zooming');
  }
  function finishZoom() {
    stopZoomAnimation();
    pendingRelayout = false;
    onScroll();
    updateControls();
  }
  function setZoom(value, point) {
    if (!state.pdf || state.loading || (value !== 'fit' && !Number.isFinite(value))) return;
    const target = value === 'fit' ? 'fit' : clamp(value, 0.05, 5);
    if (target === state.zoom && target !== 'fit') return;
    cancelDraft();
    eraser.cancel();
    bookmarks.cancelPointer();
    clearSelection();
    const scroller = $('readerScroll');
    const anchor = captureViewportAnchor(scroller, state.views, point);
    const starts = state.views.map((view) => view.displayScale);
    stopZoomAnimation();
    invalidatePages();
    state.zoom = target;
    publish();
    const width = scroller.clientWidth;
    const targets = state.views.map((view) => scaleFor(view, width));
    const motion = { start: performance.now() };
    zoomMotion = motion;
    $('pages').classList.add('is-zooming');
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180;
    function step(now) {
      if (zoomMotion !== motion) return;
      const progress = duration ? Math.min(1, (now - motion.start) / duration) : 1;
      const eased = 1 - (1 - progress) ** 3;
      state.views.forEach((view, index) =>
        sizeView(view, width, starts[index] + (targets[index] - starts[index]) * eased),
      );
      restoreViewportAnchor(scroller, anchor);
      if (progress < 1) scope.frame(step);
      else {
        const needsRelayout = pendingRelayout;
        finishZoom();
        if (needsRelayout) relayout();
      }
    }
    scope.frame(step);
  }
  const stopPan = bindViewportControls({
    scope,
    scroller: $('readerScroll'),
    canInteract: () => Boolean(state.pdf && !state.loading),
    zoomByWheel: (factor, point) => setZoom(scaleFor(state.views[state.page - 1]) * factor, point),
    onPanStart() {
      if (zoomMotion) {
        state.zoom = state.views[state.page - 1].displayScale;
        finishZoom();
      }
      cancelDraft();
      eraser.cancel();
      bookmarks.cancelPointer();
      clearSelection();
    },
  });

  function paintPage(view) {
    if (!view.svg || !view.rendered) return;
    view.svg.replaceChildren();
    view.highlightSvg.replaceChildren();
    view.inkSvg.replaceChildren();
    view.markers.replaceChildren();
    const notes = state.annotations.filter((a) => a.page === view.number);
    const highlightQuads = notes
      .filter((note) => note.type === 'highlight')
      .flatMap((note) => note.quads);
    if (highlightQuads.length)
      view.highlightSvg.append(
        svgEl('path', {
          d: highlightPath(highlightQuads, view.viewport),
          fill: HIGHLIGHT_COLOR.fill,
          opacity: '.4',
          'fill-rule': 'nonzero',
        }),
      );
    for (const note of notes) {
      const c = annotationColorFor(note);
      if (isInk(note.type)) {
        const stored = inkPoints(note),
          points = stored.length === 1 ? [stored[0], [stored[0][0] + 0.1, stored[0][1]]] : stored;
        view.inkSvg.append(
          svgEl('path', {
            d: pathData(points, view.viewport),
            fill: 'none',
            stroke: c.ink,
            'stroke-width': note.width * view.viewport.scale,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            opacity: '.9',
          }),
        );
      }
      if (note.type === 'note') {
        if (note.quads)
          for (const q of note.quads)
            view.svg.append(
              svgEl('polygon', {
                points: quadToPoints(q, view.viewport),
                fill: c.fill,
                opacity: '.25',
              }),
            );
        const [x, y] = view.viewport.convertToViewportPoint(...note.point);
        const marker = el('button', 'note-marker');
        marker.style.left = `${x}px`;
        marker.style.top = `${y}px`;
        marker.style.background = c.fill;
        marker.style.borderColor = c.ink + '55';
        marker.style.color = c.ink;
        marker.innerHTML = icon('comment');
        marker.title = note.text;
        marker.setAttribute('aria-label', `查看批注：${note.text.slice(0, 40)}`);
        marker.onclick = () => focusAnnotation(note.id);
        view.markers.append(marker);
      }
    }
  }
  function refreshAnnotations() {
    state.views.forEach((v) => {
      paintPage(v);
      const label = v.thumb.querySelector('.thumbnail-label');
      label?.querySelector('.thumbnail-badge')?.remove();
      if (state.annotations.some((a) => a.page === v.number))
        label?.append(el('span', 'thumbnail-badge'));
    });
    renderNotes();
    updateControls();
  }
  function renderNotes() {
    annotationSidebar.render();
  }
  async function focusAnnotation(id) {
    const note = state.annotations.find((a) => a.id === id);
    if (!note) return;
    state.selected = id;
    annotationSidebar.selectAnnotation(note);
    document.body.classList.remove('notes-closed');
    syncPanels();
    const v = state.views[note.page - 1];
    await renderPage(v);
    if (scope.disposed) return;
    state.page = note.page;
    updateControls();
    state.views.forEach(paintPage);
    renderNotes();
    const point = note.point || note.start || note.points?.[0] || note.quads?.[0]?.[0];
    let y = 0;
    if (point && v.viewport) y = v.viewport.convertToViewportPoint(...point)[1];
    $('readerScroll').scrollTo({
      top: v.node.offsetTop + y - 100,
      behavior: 'smooth',
    });
    $('notesList').querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' });
  }
  function pointForEvent(event, view) {
    const r = view.node.getBoundingClientRect();
    return view.viewport.convertToPdfPoint(
      clamp(event.clientX - r.left, 0, r.width),
      clamp(event.clientY - r.top, 0, r.height),
    );
  }
  function flushRelayout() {
    if (pendingRelayout)
      scope.frame(() => {
        if (pendingRelayout) relayout();
      });
  }
  function cancelDraft() {
    if (!draft) return;
    const stroke = draft;
    draft = null;
    stroke.path.remove();
    if (stroke.view.interaction.hasPointerCapture(stroke.pointerId))
      stroke.view.interaction.releasePointerCapture(stroke.pointerId);
    flushRelayout();
  }
  function updateDraft(event) {
    const stroke = draft,
      view = stroke.view;
    if (stroke.type === 'line')
      stroke.end = horizontalLineEnd(stroke.start, pointForEvent(event, view), view.viewport);
    else {
      const coalesced = event.getCoalescedEvents?.();
      for (const sample of [...(coalesced || []), event]) {
        const p = pointForEvent(sample, view),
          last = stroke.points.at(-1);
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.4) stroke.points.push(p);
      }
    }
    const points = inkPoints(stroke);
    stroke.path.setAttribute(
      'd',
      pathData(
        points.length === 1 ? [points[0], [points[0][0] + 0.1, points[0][1]]] : points,
        view.viewport,
      ),
    );
  }
  function finishDraft(event) {
    if (!draft) return;
    if (event) updateDraft(event);
    const stroke = draft;
    draft = null;
    stroke.path.remove();
    if (stroke.view.interaction.hasPointerCapture(stroke.pointerId))
      stroke.view.interaction.releasePointerCapture(stroke.pointerId);
    flushRelayout();
    if (
      stroke.type === 'line' &&
      Math.hypot(stroke.end[0] - stroke.start[0], stroke.end[1] - stroke.start[1]) < 0.4
    )
      return;
    // An interrupted press without movement is not a deliberate freehand dot.
    if (!event && stroke.type === 'draw' && stroke.points.length === 1) return;
    const geometry =
      stroke.type === 'line' ? { start: stroke.start, end: stroke.end } : { points: stroke.points };
    addAnnotation({
      type: stroke.type,
      page: stroke.page,
      ...geometry,
      width: stroke.width,
      color: stroke.color,
    });
  }
  scope.add(
    watchInkPointer(window, {
      pointerId: () => draft?.pointerId,
      move: updateDraft,
      finish: finishDraft,
    }),
  );
  scope.on(document, 'visibilitychange', () => {
    if (document.hidden) finishDraft();
  });
  function bindPageInteraction(view) {
    view.interaction.onpointerdown = (e) => {
      if (bookmarks.isPlacing()) {
        bookmarks.pointerDown(e, view);
        return;
      }
      if (e.button !== 0 || !view.viewport || draft) return;
      if (isInk(state.tool)) {
        e.preventDefault();
        clearSelection();
        view.interaction.setPointerCapture(e.pointerId);
        const point = pointForEvent(e, view),
          path = svgEl('path', {
            fill: 'none',
            stroke: inkColorFor(state.inkColor).ink,
            'stroke-width': state.width * view.viewport.scale,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            opacity: '.9',
          });
        view.inkSvg.append(path);
        draft = {
          pointerId: e.pointerId,
          type: state.tool,
          page: view.number,
          path,
          view,
          width: state.width,
          color: state.inkColor,
          ...(state.tool === 'line' ? { start: point, end: point } : { points: [point] }),
        };
        updateDraft(e);
      } else if (state.tool === 'note') {
        editAnnotation({
          type: 'note',
          page: view.number,
          point: pointForEvent(e, view),
          text: '',
          color: state.color,
        });
      } else if (state.tool === 'erase') {
        clearSelection();
        eraser.start(e, view);
      }
    };
    view.interaction.onpointermove = (e) => {
      if (bookmarks.isPlacing()) bookmarks.pointerMove(e);
    };
    view.interaction.onpointerup = (e) => {
      if (bookmarks.isPlacing()) bookmarks.pointerUp(e, view);
    };
    view.interaction.onpointercancel = () => bookmarks.cancelPointer();
    view.interaction.onlostpointercapture = () => bookmarks.cancelPointer();
  }

  function captureSelection() {
    if (
      bookmarks.isPlacing() ||
      !['select', 'highlight'].includes(state.tool) ||
      state.loading ||
      $('noteDialog').open
    )
      return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) {
      $('selectionMenu').hidden = true;
      return;
    }
    const range = selection.getRangeAt(0);
    const quote = selection.toString().trim();
    if (!quote) return;
    const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 2);
    const groups = [];
    for (const view of state.views) {
      if (!view.rendered) continue;
      const text = view.node.querySelector('.textLayer');
      if (!text || !range.intersectsNode(text)) continue;
      const bounds = view.node.getBoundingClientRect();
      const valid = [];
      for (const r of rects) {
        if (
          r.left >= bounds.left - 1 &&
          r.right <= bounds.right + 1 &&
          r.top >= bounds.top - 1 &&
          r.bottom <= bounds.bottom + 1
        ) {
          if (
            !valid.some(
              (v) =>
                Math.abs(v.left - r.left) < 1 &&
                Math.abs(v.top - r.top) < 1 &&
                Math.abs(v.width - r.width) < 1,
            )
          )
            valid.push(r);
        }
      }
      if (valid.length)
        groups.push({
          page: view.number,
          quads: valid.map((r) => rectangleToQuad(r, bounds, view.viewport)),
        });
    }
    if (!groups.length) return;
    selectionData = { groups, quote };
    if (state.tool === 'highlight') {
      highlightSelection();
      return;
    }
    const last = rects.at(-1);
    const menu = $('selectionMenu');
    menu.hidden = false;
    menu.style.left = `${clamp(last.left + last.width / 2 - 83, 8, innerWidth - 180)}px`;
    menu.style.top = `${clamp(last.bottom + 9, 75, innerHeight - 105)}px`;
  }
  function highlightSelection() {
    if (!selectionData) return;
    const { groups, quote } = selectionData;
    let annotations = state.annotations;
    for (const group of groups)
      annotations = mergeHighlight(annotations, {
        id: crypto.randomUUID(),
        type: 'highlight',
        page: group.page,
        quads: group.quads,
        quote: groups.length === 1 ? quote : `（跨页选区）${quote}`,
        color: HIGHLIGHT_COLOR.id,
        createdAt: Date.now(),
      });
    if (annotations !== state.annotations)
      commit(() => {
        state.annotations = annotations;
      });
    clearSelection();
  }
  function noteFromSelection() {
    if (!selectionData) return;
    const { groups, quote } = selectionData;
    const first = groups[0];
    editAnnotation({
      type: 'note',
      page: first.page,
      point: first.quads[0][1],
      quads: first.quads,
      quote,
      text: '',
      color: state.color,
    });
    clearSelection();
  }
  function editAnnotation(note) {
    editingNote = { ...clone(note), documentId: state.id };
    store.update({ noteEditor: editingNote });
  }
  function closeNote() {
    editingNote = null;
    store.update({ noteEditor: null });
  }
  function saveNote(text) {
    text = text.trim();
    const note = editingNote;
    if (!text || !note || note.documentId !== state.id) return;
    if (note.id) {
      commit(() => {
        const item = state.annotations.find((item) => item.id === note.id);
        if (item) {
          item.text = text;
          item.updatedAt = Date.now();
        }
      });
    } else {
      const { documentId, ...annotation } = note;
      addAnnotation({ ...annotation, text });
    }
    closeNote();
    notify('批注已保存');
  }

  const transfer = initTransfer({
    root,
    scope,
    state,
    commit,
    prepare: () => setTool('select'),
    notify,
  });

  $('emptyOpenButton').onclick = () => $('fileInput').click();
  scope.on($('readerScroll'), 'scroll', onScroll, { passive: true });
  function syncPanels() {
    syncSidebarWidths();
    $('togglePages').setAttribute(
      'aria-expanded',
      String(!document.body.classList.contains('pages-closed')),
    );
    $('toggleNotes').setAttribute(
      'aria-expanded',
      String(!document.body.classList.contains('notes-closed')),
    );
  }
  for (const [openId, closeId, cls] of [
    ['togglePages', 'closePages', 'pages-closed'],
    ['toggleNotes', 'closeNotes', 'notes-closed'],
  ]) {
    $(openId).onclick = () => {
      document.body.classList.remove(cls);
      syncPanels();
      $(closeId).focus({ preventScroll: true });
    };
    $(closeId).onclick = () => {
      document.body.classList.add(cls);
      syncPanels();
      $(openId).focus({ preventScroll: true });
    };
  }
  function toggleHeader() {
    const closed = document.body.classList.toggle('header-closed');
    if (closed)
      for (const id of ['themePopover', 'readingSettings', 'colorPopover']) {
        const popover = $(id);
        if (popover.matches(':popover-open')) popover.hidePopover();
      }
    publish();
  }
  function scheduleResizeRelayout() {
    clearTimeout(resizeTimer);
    if (document.body.classList.contains('resizing-sidebar')) return;
    resizeTimer = scope.timeout(() => {
      if (state.zoom === 'fit' || pendingRelayout) relayout();
    }, 160);
  }
  let observedReaderWidth;
  const resizeObserver = new ResizeObserver((entries) => {
    const width = entries[0].contentRect.width;
    if (width === observedReaderWidth) return;
    observedReaderWidth = width;
    scheduleResizeRelayout();
  });
  resizeObserver.observe($('readerScroll'));
  scope.add(() => resizeObserver.disconnect());
  $('selectionMenu').onpointerdown = (e) => e.preventDefault();
  $('selectionHighlight').onclick = highlightSelection;
  $('selectionNote').onclick = noteFromSelection;
  scope.on(document, 'pointerup', () => scope.timeout(captureSelection, 20));
  scope.on(document, 'keyup', (e) => {
    if (e.shiftKey) captureSelection();
  });
  scope.on(document, 'selectionchange', () => {
    if (window.getSelection()?.isCollapsed) $('selectionMenu').hidden = true;
  });
  $('closeHelp').onclick = () => $('helpDialog').close();
  $('helpDone').onclick = () => $('helpDialog').close();
  scope.on(document, 'keydown', (e) => {
    if (
      e.defaultPrevented ||
      $('themePopover').matches(':popover-open') ||
      e.target.closest('input,textarea,[contenteditable="true"],[role="tablist"]') ||
      document.querySelector('dialog[open]')
    )
      return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tools = {
      v: 'select',
      h: 'highlight',
      d: 'draw',
      l: 'line',
      n: 'note',
      e: 'erase',
    };
    if (tools[e.key.toLowerCase()]) {
      setTool(tools[e.key.toLowerCase()]);
      return;
    }
    if (e.key === 'Escape') {
      clearSelection();
      setTool('select');
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goToPage(state.page - 1);
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goToPage(state.page + 1);
    }
  });
  scope.on(document, 'dragenter', (e) => {
    if ([...e.dataTransfer.types].includes('Files')) {
      e.preventDefault();
      dragDepth++;
      $('dropOverlay').hidden = false;
    }
  });
  scope.on(document, 'dragover', (e) => {
    if ([...e.dataTransfer.types].includes('Files')) e.preventDefault();
  });
  scope.on(document, 'dragleave', () => {
    if (--dragDepth <= 0) {
      dragDepth = 0;
      $('dropOverlay').hidden = true;
    }
  });
  scope.on(document, 'drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    $('dropOverlay').hidden = true;
    openFile(e.dataTransfer.files[0]);
  });
  const mobileLayout = matchMedia('(max-width:800px)');
  if (mobileLayout.matches) document.body.classList.add('pages-closed', 'notes-closed');
  scope.on(mobileLayout, 'change', (e) => {
    document.body.classList.toggle('pages-closed', e.matches);
    document.body.classList.toggle('notes-closed', e.matches);
    syncPanels();
  });
  syncPanels();
  setTool('select');

  store.update({ noteEditor: null });
  updateControls();
  renderNotes();
  bookmarks.refresh();

  store.bind({
    openFile,
    saveNote,
    closeNote,
    setTool,
    setColor,
    goToPage,
    setZoom,
    undo,
    redo,
    toggleHeader,
    setWidth(value) {
      state.width = value;
      publish();
    },
    zoomBy(delta) {
      if (state.views.length)
        setZoom(
          (state.zoom === 'fit' ? scaleFor(state.views[state.page - 1]) : state.zoom) + delta,
        );
    },
    openTransfer: transfer.open,
  });
  return {
    dispose() {
      if (scope.disposed) return;
      ++openSerial;
      stopZoomAnimation();
      stopPan();
      state.epoch++;
      pendingRelayout = false;
      cancelDraft();
      eraser.cancel();
      bookmarks.cancelPlacement();
      observer?.disconnect();
      thumbObserver?.disconnect();
      renderQueue.clear();
      for (const view of state.views) {
        view.renderTask?.cancel();
        view.textTask?.cancel();
      }
      const pdf = state.pdf;
      state.pdf = null;
      activeLoadingTask?.destroy().catch(() => {});
      if (pdf && pdf.loadingTask !== activeLoadingTask) pdf.loadingTask.destroy().catch(() => {});
      store.bind({});
      scope.dispose();
      storage.ready.then((db) => db.close()).catch(() => {});
      root.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
      root.querySelectorAll('[popover]').forEach((popover) => {
        if (popover.matches(':popover-open')) popover.hidePopover();
      });
      // These hosts contain no React children: clearing them also releases canvases.
      for (const id of [
        'pages',
        'thumbnailList',
        'outlineList',
        'bookmarkList',
        'inkNotesList',
        'highlightNotesList',
        'notesList',
      ])
        $(id).replaceChildren();
      $('pages').hidden = true;
      $('readerEmpty').hidden = false;
      $('loadingCover').hidden = true;
      $('toast').hidden = true;
      $('dropOverlay').hidden = true;
      $('selectionMenu').hidden = true;
      document.body.classList.remove(
        'pages-closed',
        'notes-closed',
        'header-closed',
        'resizing-sidebar',
        'placing-bookmark',
        ...Object.keys(toolIcons).map((tool) => `tool-${tool}`),
      );
    },
  };
}
