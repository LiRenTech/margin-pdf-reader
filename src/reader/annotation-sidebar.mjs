import { icon } from './icons.mjs';
import { annotationColorFor, isInk, inkPoints, pathData, HIGHLIGHT_COLOR } from './core.mjs';
import { highlightPath } from './highlights.mjs';
import { annotationGroups } from './annotation-summary.mjs';

const panels = {
  ink: 'inkNotesList',
  highlight: 'highlightNotesList',
  note: 'notesList',
};
const tabs = {
  ink: 'inkNotesTab',
  highlight: 'highlightNotesTab',
  note: 'textNotesTab',
};
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function svgElement(tag, attributes) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

export function initAnnotationSidebar({
  root,
  scope,
  state,
  navigate,
  focusAnnotation,
  editAnnotation,
  removeText,
  setTool,
  notify,
  syncPanels,
}) {
  const $ = (id) => scope.element(root.querySelector(`#${id}`));
  let documentRef = null,
    active = 0,
    summary = { ink: [], highlight: [], note: [] };
  const queue = [],
    cache = new Map(),
    tasks = new Set();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.isIntersecting) {
          observer.unobserve(entry.target);
          enqueue(entry.target);
        }
    },
    { root: $('notesSidebar'), rootMargin: '160px 0px' },
  );

  scope.add(() => {
    observer.disconnect();
    tabObserver.disconnect();
    queue.length = 0;
    for (const task of tasks) task.cancel();
    cache.clear();
  });

  function currentType() {
    return (
      Object.keys(tabs).find((type) => $(tabs[type]).getAttribute('aria-selected') === 'true') ||
      'ink'
    );
  }
  function updateSummary() {
    const type = currentType(),
      count = summary[type].length;
    $('annotationCount').textContent = `${count} ${type === 'note' ? '条' : '页'}`;
  }
  const tabObserver = new MutationObserver(updateSummary);
  tabObserver.observe($('annotationTabs').querySelector('[role=tablist]'), {
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-selected'],
  });
  function selectAnnotation(note) {
    $(
      tabs[
        note.type === 'note' || note.text?.trim() ? 'note' : isInk(note.type) ? 'ink' : 'highlight'
      ],
    ).click();
  }
  function updateCurrentPage() {
    root.querySelectorAll('.annotation-page-item').forEach((button) => {
      const selected = Number(button.dataset.page) === state.page;
      button.classList.toggle('active', selected);
      if (selected) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }
  function enqueue(button) {
    if (!button.isConnected || button.dataset.loading === 'true' || button.dataset.ready === 'true')
      return;
    button.dataset.loading = 'true';
    queue.push(button);
    drain();
  }
  function drain() {
    while (active < 2 && queue.length) {
      const button = queue.shift();
      if (!button.isConnected || button._document !== state.pdf) continue;
      active++;
      paintThumbnail(button).finally(() => {
        active--;
        drain();
      });
    }
  }
  async function pageImage(doc, number) {
    if (cache.has(number)) return cache.get(number);
    const page = await doc.getPage(number);
    if (doc !== state.pdf) return null;
    const viewport = page.getViewport({
      scale: 560 / page.getViewport({ scale: 1 }).width,
    });
    const canvas = element('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const task = page.render({ canvas, viewport });
    tasks.add(task);
    try {
      await task.promise;
    } finally {
      tasks.delete(task);
    }
    if (doc !== state.pdf) return null;
    const result = { canvas, viewport };
    cache.set(number, result);
    if (cache.size > 24) cache.delete(cache.keys().next().value);
    return result;
  }
  async function paintThumbnail(button) {
    try {
      const image = await pageImage(button._document, Number(button.dataset.page));
      if (!image || !button.isConnected || button._document !== state.pdf) return;
      const { canvas: source, viewport } = image,
        paper = button.querySelector('.annotation-thumbnail-paper');
      const canvas = element('canvas');
      canvas.width = source.width;
      canvas.height = source.height;
      canvas.getContext('2d').drawImage(source, 0, 0);
      const overlay = svgElement('svg', {
        class: `annotation-thumbnail-overlay ${button.dataset.category}`,
        viewBox: `0 0 ${viewport.width} ${viewport.height}`,
        'aria-hidden': 'true',
      });
      if (button.dataset.category === 'highlight')
        overlay.append(
          svgElement('path', {
            d: highlightPath(
              button._annotations.flatMap((note) => note.quads),
              viewport,
            ),
            fill: HIGHLIGHT_COLOR.fill,
            opacity: '.4',
            'fill-rule': 'nonzero',
          }),
        );
      for (const note of button._annotations.filter((note) => isInk(note.type))) {
        const color = annotationColorFor(note);
        const stored = inkPoints(note),
          points = stored.length === 1 ? [stored[0], [stored[0][0] + 0.1, stored[0][1]]] : stored;
        overlay.append(
          svgElement('path', {
            d: pathData(points, viewport),
            fill: 'none',
            stroke: color.ink,
            'stroke-width': note.width * viewport.scale,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            opacity: '.9',
          }),
        );
      }
      paper.style.aspectRatio = `${viewport.width}/${viewport.height}`;
      paper.replaceChildren(canvas, overlay);
      button.dataset.ready = 'true';
      delete button.dataset.error;
    } catch (error) {
      if (
        !button.isConnected ||
        button._document !== state.pdf ||
        error?.name === 'RenderingCancelledException'
      )
        return;
      button.dataset.error = 'true';
      button
        .querySelector('.annotation-thumbnail-paper')
        .replaceChildren(
          element('span', 'annotation-thumbnail-placeholder', '预览加载失败，点击重试'),
        );
    } finally {
      delete button.dataset.loading;
    }
  }
  function empty(panel, type) {
    const titles = {
      ink: '还没有涂鸦',
      highlight: '还没有荧光笔标记',
      note: '还没有文字批注',
    };
    const hints = {
      ink: '用横线或自由画笔标记页面，便会在这里看到预览。',
      highlight: '用荧光笔选中文字，便会在这里看到预览。',
      note: '在页面上写下想法，批注会逐条出现在这里。',
    };
    const wrapper = element('div', 'annotation-empty');
    const glyph = element('span', 'annotation-empty-icon');
    glyph.innerHTML = icon(type === 'ink' ? 'pen' : type === 'highlight' ? 'highlight' : 'comment');
    wrapper.append(
      glyph,
      element('strong', '', state.pdf ? titles[type] : '打开 PDF，开始阅读'),
      element('p', '', state.pdf ? hints[type] : '这里将按类型整理你的标记和批注。'),
    );
    if (state.pdf) {
      const button = element(
        'button',
        'btn',
        type === 'ink' ? '使用画笔' : type === 'highlight' ? '使用荧光笔' : '添加文字批注',
      );
      button.dataset.variant = 'outline';
      button.dataset.size = 'sm';
      button.onclick = () => {
        setTool(type === 'ink' ? 'draw' : type === 'highlight' ? 'highlight' : 'note');
        if (innerWidth <= 800) {
          document.body.classList.add('notes-closed');
          syncPanels();
        }
      };
      wrapper.append(button);
    }
    panel.append(wrapper);
  }
  function renderPages(type, groups) {
    const panel = $(panels[type]),
      scrollTop = panel.scrollTop;
    panel.replaceChildren();
    if (!groups.length) {
      empty(panel, type);
      return;
    }
    for (const group of groups) {
      const button = element('button', 'annotation-page-item');
      button.type = 'button';
      button.dataset.page = group.page;
      button.dataset.category = type;
      button._document = state.pdf;
      button._annotations = group.annotations;
      const label = type === 'ink' ? '涂鸦' : '荧光笔';
      button.setAttribute(
        'aria-label',
        `跳到第 ${group.page} 页，${group.annotations.length} 处${label}`,
      );
      const paper = element('div', 'annotation-thumbnail-paper thumbnail-paper');
      paper.append(element('span', 'annotation-thumbnail-placeholder', `第 ${group.page} 页`));
      const caption = element('span', 'annotation-thumbnail-caption');
      caption.append(
        element('span', '', `第 ${group.page} 页`),
        element('span', '', `${group.annotations.length} 处${label}`),
      );
      button.append(paper, caption);
      button.onclick = () => {
        if (button.dataset.error) {
          enqueue(button);
          return;
        }
        navigate(group.page);
        if (innerWidth <= 800) {
          document.body.classList.add('notes-closed');
          syncPanels();
        }
      };
      panel.append(button);
      observer.observe(button);
    }
    panel.scrollTop = scrollTop;
  }
  function renderText(notes) {
    const list = $('notesList'),
      scrollTop = list.scrollTop;
    list.replaceChildren();
    if (!notes.length) {
      empty(list, 'note');
      return;
    }
    for (const note of notes) {
      const card = element(
        'article',
        'note-card card' + (note.id === state.selected ? ' selected' : ''),
      );
      card.dataset.id = note.id;
      card.style.setProperty('--note-color', annotationColorFor(note).fill);
      card.tabIndex = 0;
      card.setAttribute('aria-label', `第 ${note.page} 页的文字批注`);
      const top = element('div', 'card-top'),
        type = element('span', 'card-type');
      type.innerHTML = icon('comment');
      type.append(
        document.createTextNode(
          note.type === 'note' ? '文字批注' : note.type === 'highlight' ? '荧光笔批注' : '涂鸦批注',
        ),
      );
      top.append(type, element('span', 'card-page', `第 ${note.page} 页`));
      card.append(top);
      if (note.quote) card.append(element('blockquote', '', note.quote));
      card.append(element('p', 'card-text', note.text));
      const bottom = element('div', 'card-bottom'),
        time = element(
          'time',
          '',
          new Intl.DateTimeFormat('zh-CN', {
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }).format(new Date(note.createdAt)),
        );
      time.dateTime = new Date(note.createdAt).toISOString();
      bottom.append(time);
      const edit = element('button', 'btn', '');
      edit.dataset.variant = 'ghost';
      edit.dataset.size = 'sm';
      edit.innerHTML = icon('edit');
      edit.append(document.createTextNode('编辑'));
      edit.setAttribute('aria-label', `编辑第 ${note.page} 页的文字批注`);
      edit.onclick = (event) => {
        event.stopPropagation();
        editAnnotation(note);
      };
      const remove = element('button', 'btn delete-note');
      remove.dataset.variant = 'ghost';
      remove.dataset.size = 'icon-sm';
      remove.innerHTML = icon('trash');
      remove.title = '删除文字批注';
      remove.setAttribute('aria-label', `删除第 ${note.page} 页的文字批注`);
      remove.onclick = (event) => {
        event.stopPropagation();
        removeText(note);
        notify('文字批注已删除，可以撤销');
      };
      bottom.append(edit, remove);
      card.append(bottom);
      card.onclick = () => focusAnnotation(note.id);
      card.onkeydown = (event) => {
        if (event.target === card && event.key === 'Enter') focusAnnotation(note.id);
      };
      list.append(card);
    }
    list.scrollTop = scrollTop;
  }
  function render() {
    observer.disconnect();
    queue.length = 0;
    if (documentRef !== state.pdf) {
      documentRef = state.pdf;
      for (const task of tasks) task.cancel();
      cache.clear();
    }
    summary = annotationGroups(state.annotations);
    $('notesCount').textContent = state.annotations.length;
    renderPages('ink', summary.ink);
    renderPages('highlight', summary.highlight);
    renderText(summary.note);
    updateSummary();
    updateCurrentPage();
  }
  return { render, selectAnnotation, updateCurrentPage };
}
