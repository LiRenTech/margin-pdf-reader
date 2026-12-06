import { icon } from './icons.mjs';
import { initSidebarResize } from './sidebar-resize.mjs';
import * as pdfjs from './vendor/pdf.mjs';
import { PALETTE, colorFor, clone, clamp, rectangleToQuad, quadToPoints, pathData, hitAnnotation, History, LocalStore } from './core.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.mjs', import.meta.url).href;
const $ = id => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
const syncSidebarWidths = initSidebarResize();
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));
// The early theme script owns the preference; this module supplies its controls.
function syncThemeControls() {
  const {theme, themePreference} = document.documentElement.dataset;
  const label = {light:'浅色', dark:'深色', system:'跟随系统'}[themePreference];
  $('themeButton').innerHTML = icon(theme === 'dark' ? 'moon' : 'sun');
  $('themeButton').dataset.tooltip = `外观设置 · ${label}`;
  document.querySelectorAll('[data-theme-value]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.themeValue === themePreference)));
}
function positionThemeMenu() {
  const rect = $('themeButton').getBoundingClientRect(), menu = $('themePopover');
  menu.style.left = `${clamp(rect.right-menu.offsetWidth, 8, innerWidth-menu.offsetWidth-8)}px`;
  menu.style.top = `${rect.bottom+10}px`;
}
$('themePopover').addEventListener('toggle', event => {
  $('themeButton').setAttribute('aria-expanded', String(event.newState === 'open'));
  if (event.newState === 'open') positionThemeMenu();
});
$('themePopover').addEventListener('click', event => {
  const button = event.target.closest('[data-theme-value]');
  if (!button) return;
  document.dispatchEvent(new CustomEvent('reader:theme-select', {detail:button.dataset.themeValue}));
  $('themePopover').hidePopover();
  $('themeButton').focus();
});
window.addEventListener('resize', () => { if ($('themePopover').matches(':popover-open')) positionThemeMenu(); });
document.addEventListener('reader:themechange', syncThemeControls);
syncThemeControls();
function syncReadingSettings() {
  const root = document.documentElement;
  for (const [id, value] of [['darkBackground', root.dataset.pdfBackground], ['darkText', root.dataset.pdfText]]) {
    $(id).value = value;
    const percent = `${Math.round(Number(value)/255*100)}%`;
    $(id+'Value').textContent = percent;
    $(id).setAttribute('aria-valuetext', percent);
  }
  $('readingSettingsHint').textContent = root.dataset.theme === 'dark'
    ? '实时调整 PDF 页面与缩略图，设置自动保存'
    : '设置自动保存，切换到深色模式后生效';
}
function positionReadingSettings() {
  const rect = $('readingSettingsButton').getBoundingClientRect(), menu = $('readingSettings');
  menu.style.left = `${clamp(rect.right-menu.offsetWidth, 8, innerWidth-menu.offsetWidth-8)}px`;
  menu.style.top = `${clamp(rect.bottom+10, 8, innerHeight-menu.offsetHeight-8)}px`;
}
$('readingSettings').addEventListener('toggle', event => {
  $('readingSettingsButton').setAttribute('aria-expanded', String(event.newState === 'open'));
  if (event.newState === 'open') positionReadingSettings();
});
for (const id of ['darkBackground', 'darkText']) $(id).addEventListener('input', () => {
  document.dispatchEvent(new CustomEvent('reader:reading-select', {detail:{background:Number($('darkBackground').value), text:Number($('darkText').value)}}));
});
$('resetReadingSettings').onclick = () => document.dispatchEvent(new CustomEvent('reader:reading-select', {detail:{background:32, text:255}}));
document.addEventListener('reader:readingchange', syncReadingSettings);
document.addEventListener('reader:themechange', syncReadingSettings);
window.addEventListener('resize', () => { if ($('readingSettings').matches(':popover-open')) positionReadingSettings(); });
syncReadingSettings();
const storage = new LocalStore();
let storageOK = true;
storage.ready.catch(() => { storageOK = false; });
const state = { pdf:null, id:null, name:'', annotations:[], history:new History(), page:1, tool:'select', color:'yellow', width:2, rotation:0, zoom:'fit', views:[], selected:null, filter:'all', epoch:0, loading:false, demo:false };
let selectionData=null, draft=null, editingNote=null, toastTimer, observer, thumbObserver, saveSerial=0, framePending=false, resizeTimer, dragDepth=0, openSerial=0;
let renderActive=0;
const toolIcons={select:'cursor',highlight:'highlight',draw:'pen',note:'comment',erase:'eraser'};
const renderQueue = new Set();
function svgEl(name, attrs={}) { const el=document.createElementNS(SVG,name); Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v)); return el; }
function el(name, cls, text) { const node=document.createElement(name); if(cls)node.className=cls; if(text!==undefined)node.textContent=text; return node; }
function notify(message, duration=3000) { const mark=el('span');mark.innerHTML=icon('check');$('toast').replaceChildren(mark,el('span','',message)); $('toast').hidden=false; clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('toast').hidden=true,duration); }
function safeLocalGet(key) {try{return localStorage.getItem(key);}catch{return null;}}
function safeLocalSet(key,value) {try{localStorage.setItem(key,value);}catch{}}
async function persist() {
  if(!state.id)return;
  const serial=++saveSerial;
  const record={id:state.id,version:1,annotations:clone(state.annotations),updatedAt:Date.now()};
  try { await storage.put('notes',record); }
  catch { if(serial===saveSerial){notify('笔记未能保存：请检查浏览器存储空间。',5000);} }
}
function commit(change) { state.history.record(state.annotations); change(); state.selected=null; refreshAnnotations(); persist(); }
function undo() { const notes=state.history.undo(state.annotations); if(notes){state.annotations=notes;state.selected=null;refreshAnnotations();persist();} }
function redo() { const notes=state.history.redo(state.annotations); if(notes){state.annotations=notes;state.selected=null;refreshAnnotations();persist();} }
function addAnnotation(annotation) { commit(()=>state.annotations.push({id:crypto.randomUUID(),color:state.color,createdAt:Date.now(),...annotation})); }
function removeAnnotation(id) { commit(()=>state.annotations=state.annotations.filter(a=>a.id!==id)); }
function setTool(tool) {
  if(!toolIcons[tool])return;
  state.tool=tool; document.body.classList.remove(...Object.keys(toolIcons).map(t=>`tool-${t}`)); document.body.classList.add(`tool-${tool}`);
  document.querySelectorAll('[data-tool]').forEach(b=>{b.classList.toggle('active',b.dataset.tool===tool);b.setAttribute('aria-pressed',String(b.dataset.tool===tool));});
  $('penWidthWrap').hidden=tool!=='draw'; clearSelection();
}
function clearSelection() { selectionData=null; $('selectionMenu').hidden=true; window.getSelection()?.removeAllRanges(); }
function setColor(id) { state.color=id;$('currentColor').style.background=colorFor(id).fill;$('colorName').textContent=colorFor(id).label; document.querySelectorAll('.color-button').forEach(b=>{b.classList.toggle('active',b.dataset.color===id);b.setAttribute('aria-pressed',String(b.dataset.color===id));}); }
for(const color of PALETTE){const b=el('button','color-button');b.dataset.color=color.id;b.style.background=color.fill;b.innerHTML=icon('check');b.dataset.tooltip=color.label;b.setAttribute('aria-label',color.label);b.onclick=()=>setColor(color.id);$('colors').append(b);}setColor('yellow');

async function hashBytes(bytes) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join(''); }
async function openDocument(bytes,name,{demo=false}={}) {
  if(state.loading){notify('正在打开文档，请稍候');return;}
  state.loading=true; const request=++openSerial; $('loadingCover').hidden=false;$('loadingText').textContent='正在打开 PDF…';
  let loadingTask;
  try {
    const id=await hashBytes(bytes);
    loadingTask=pdfjs.getDocument({data:bytes.slice(),cMapUrl:new URL('./vendor/cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./vendor/standard_fonts/',import.meta.url).href,wasmUrl:new URL('./vendor/wasm/',import.meta.url).href,isEvalSupported:false});
    loadingTask.onPassword=(update,reason)=>{
      $('passwordHint').textContent=reason===pdfjs.PasswordResponses.INCORRECT_PASSWORD?'密码不正确，请重试。':'输入文档密码后继续阅读。';
      $('pdfPassword').value='';$('passwordDialog').showModal();
      $('passwordForm').onsubmit=e=>{e.preventDefault();$('passwordDialog').close();update($('pdfPassword').value);};
      const cancel=()=>{loadingTask.destroy();$('passwordDialog').close();};
      $('cancelPassword').onclick=cancel;$('passwordDialog').oncancel=cancel;
    };
    const pdf=await loadingTask.promise;
    const firstPage=await pdf.getPage(1);
    if(request!==openSerial){await loadingTask.destroy();return;}
    let saved;
    try {saved=await storage.get('notes',id);} catch { storageOK=false; }
    observer?.disconnect();thumbObserver?.disconnect();renderQueue.clear();
    for(const v of state.views){v.renderTask?.cancel();v.textTask?.cancel();}
    const old=state.pdf;
    Object.assign(state,{pdf,id,name,demo,annotations:saved?.annotations||[],history:new History(),page:1,rotation:0,zoom:'fit',views:[],epoch:state.epoch+1,selected:null});
    if(old)old.loadingTask.destroy().catch(()=>{});
    $('readerEmpty').hidden=true;$('pages').hidden=false;
    clearSelection();$('documentName').textContent=name;$('documentName').title=name;$('demoTag').hidden=!demo;
    $('pageCount').textContent=pdf.numPages;$('pageNumber').max=pdf.numPages;
    const base=firstPage.getViewport({scale:1});state.baseWidth=base.width;state.baseHeight=base.height;
    $('pages').replaceChildren();$('thumbnailList').replaceChildren();$('outlineList').replaceChildren();
    for(let i=1;i<=pdf.numPages;i++){
      const pageNode=el('section','pdf-page');pageNode.dataset.page=i;pageNode.setAttribute('aria-label',`第 ${i} 页`);
      const watermark=el('span','page-number-watermark',String(i));pageNode.append(watermark);
      const thumb=el('button','thumbnail-item');thumb.setAttribute('aria-label',`跳到第 ${i} 页`);thumb.dataset.page=i;
      const paper=el('div','thumbnail-paper'), canvas=el('canvas'), label=el('span','thumbnail-label',String(i));paper.append(canvas);thumb.append(paper,label);thumb.onclick=()=>goToPage(i);
      $('thumbnailList').append(thumb);$('pages').append(pageNode);
      const view={number:i,node:pageNode,thumb,thumbCanvas:canvas,page:i===1?firstPage:null,rendered:false,rendering:false,epoch:state.epoch,baseWidth:base.width,baseHeight:base.height};
      state.views.push(view);sizeView(view);
    }
    setupObservers();buildOutline(pdf,state.epoch);
    refreshAnnotations();updateControls();setTool('select');
    await renderPage(state.views[0]);
    const remembered=Number(safeLocalGet(`yuejian:page:${id}`))||1;
    goToPage(clamp(remembered,1,pdf.numPages),false);
    safeLocalSet('yuejian:last',id);
    if(storageOK){
      const cache={id,name,demo,updatedAt:Date.now(),blob:bytes.byteLength<=40*1024*1024?new Blob([bytes],{type:'application/pdf'}):null};
      try{await storage.put('documents',cache);}catch{notify('PDF 本地缓存失败，重新进入时需再次打开原文件。');}
    }else notify('浏览器存储不可用，批注可能无法保存。',5000);
    if(!demo)notify(saved?.annotations?.length?`已恢复 ${saved.annotations.length} 条批注`:'文档已打开，开始阅读吧');
  } catch(error) {
    console.error('Open PDF:',error);
    notify(error?.name==='PasswordException'?'无法打开这份加密 PDF。':'无法打开这份 PDF，请检查文件是否完整或密码是否正确。',5000);
  } finally {state.loading=false;$('loadingCover').hidden=true;}
}
async function openFile(file) { if(!file)return;if(!/\.pdf$/i.test(file.name)&&file.type!=='application/pdf'){notify('请选择 PDF 文件');return;}try{await openDocument(new Uint8Array(await file.arrayBuffer()),file.name);}catch{notify('无法读取这个文件，请重新选择');} }
function scaleFor(view) {if(state.zoom!=='fit')return state.zoom;const width=state.rotation%180?view.baseHeight:view.baseWidth;const padding=innerWidth<=590?20:innerWidth<=800?32:innerWidth<=1150?48:68;return clamp(($('readerScroll').clientWidth-padding)/width,.2,1.55);}
function sizeView(view) {
  const scale=scaleFor(view);const rotated=state.rotation%180;
  const viewport=view.page?.getViewport({scale,rotation:(view.page.rotate+state.rotation)%360});
  const width=viewport?.width||(rotated?view.baseHeight:view.baseWidth)*scale;
  const height=viewport?.height||(rotated?view.baseWidth:view.baseHeight)*scale;
  view.node.style.width=`${width}px`;view.node.style.height=`${height}px`;
  if(viewport)view.viewport=viewport;
  view.node.style.setProperty('--scale-factor',scale);view.node.style.setProperty('--total-scale-factor',scale);view.node.style.setProperty('--scale-round-x','1px');view.node.style.setProperty('--scale-round-y','1px');
}
function setupObservers() {
  observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting)queueRender(state.views[Number(e.target.dataset.page)-1]);},{root:$('readerScroll'),rootMargin:'450px 0px'});
  thumbObserver=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){const v=state.views[Number(e.target.dataset.page)-1];renderThumbnail(v);}}, {root:$('thumbnailList'),rootMargin:'150px'});
  state.views.forEach(v=>{observer.observe(v.node);thumbObserver.observe(v.thumb);});
}
function queueRender(view) {if(!view||view.rendered||view.rendering)return;renderQueue.add(view);drainRenders();}
function drainRenders(){while(renderActive<2&&renderQueue.size){const view=renderQueue.values().next().value;renderQueue.delete(view);if(!view.node.isConnected)continue;renderActive++;renderPage(view).finally(()=>{renderActive--;drainRenders();});}}
async function renderPage(view) {
  if(!view||view.rendered||view.rendering||!state.pdf)return;
  const epoch=state.epoch;view.rendering=true;view.epoch=epoch;const doc=state.pdf;
  try{
    view.page ||= await doc.getPage(view.number);
    if(epoch!==state.epoch)return;
    const native=view.page.getViewport({scale:1});view.baseWidth=native.width;view.baseHeight=native.height;sizeView(view);
    const viewport=view.viewport;const canvas=el('canvas','page-canvas');const dpr=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.floor(viewport.width*dpr);canvas.height=Math.floor(viewport.height*dpr);
    const text=el('div','textLayer');const svg=svgEl('svg',{'class':'annotation-layer','viewBox':`0 0 ${viewport.width} ${viewport.height}`});
    const markers=el('div','note-markers'), interaction=el('div','interaction-layer');
    view.node.replaceChildren(canvas,svg,text,markers,interaction);Object.assign(view,{svg,markers,interaction});
    view.renderTask=view.page.render({canvas,viewport,transform:dpr===1?null:[dpr,0,0,dpr,0,0]});
    await view.renderTask.promise;
    if(epoch!==state.epoch)return;
    const content=await view.page.getTextContent();
    if(epoch!==state.epoch)return;
    view.textTask=new pdfjs.TextLayer({textContentSource:content,container:text,viewport});
    await view.textTask.render();
    if(epoch!==state.epoch)return;
    view.rendered=true;view.node.classList.add('loaded');paintPage(view);bindPageInteraction(view);renderThumbnail(view);
  }catch(error){if(error?.name!=='RenderingCancelledException'&&error?.name!=='AbortException'&&epoch===state.epoch){console.error('Page render:',error);const errorBox=el('div','page-error');errorBox.append(el('span','',`第 ${view.number} 页加载失败`));const retry=el('button','','重新加载');retry.onclick=()=>{view.rendering=false;queueRender(view);};errorBox.append(retry);view.node.append(errorBox);}}
  finally {if(view.epoch===epoch)view.rendering=false;}
}
async function renderThumbnail(view){
  if(!view||view.thumbRendered||view.thumbRendering)return;view.thumbRendering=true;const doc=state.pdf;
  try{const page=view.page||await doc.getPage(view.number);if(doc!==state.pdf)return;const viewport=page.getViewport({scale:140/page.getViewport({scale:1}).width});const c=view.thumbCanvas;c.width=Math.floor(viewport.width);c.height=Math.floor(viewport.height);view.thumb.firstChild.style.aspectRatio=`${viewport.width}/${viewport.height}`;await page.render({canvas:c,viewport}).promise;view.thumbRendered=true;}catch{}finally{view.thumbRendering=false;}
}
async function buildOutline(doc,epoch){
  try{const items=await doc.getOutline();if(epoch!==state.epoch)return;
    if(!items?.length){$('outlineList').append(el('p','outline-empty','这份文档没有目录'));return;}
    const walk=(nodes,parent)=>{
      const list=el('ul','outline-children');
      for(const item of nodes){
        const row=el('li'), b=el('button','outline-entry',item.title);b.title=item.title;
        b.onclick=async()=>{try{const dest=typeof item.dest==='string'?await doc.getDestination(item.dest):item.dest;if(!dest)return;const index=typeof dest[0]==='number'?dest[0]:await doc.getPageIndex(dest[0]);goToPage(index+1);}catch{notify('这个目录位置暂时无法跳转');}};
        row.append(b);if(item.items?.length)walk(item.items,row);list.append(row);
      }
      parent.append(list);
    };walk(items,$('outlineList'));
  }catch{$('outlineList').append(el('p','outline-empty','目录暂时不可用'));}
}
function updateControls(){
  document.querySelectorAll('[data-tool], #colorControl, #pageNumber, #zoomIn, #zoomOut, #zoomLabel, #rotateButton').forEach(control=>{control.disabled=!state.pdf;});
  $('pageNumber').value=state.pdf?state.page:'';$('previousPage').disabled=state.page<=1;$('nextPage').disabled=!state.pdf||state.page>=state.pdf.numPages;
  $('undoButton').disabled=!state.history.past.length;$('redoButton').disabled=!state.history.future.length;
  $('zoomLabel').textContent=state.zoom==='fit'?'适宽':`${Math.round(state.zoom*100)}%`;
  state.views.forEach(v=>{v.thumb.classList.toggle('active',v.number===state.page);if(v.number===state.page)v.thumb.setAttribute('aria-current','page');else v.thumb.removeAttribute('aria-current');});
}
function goToPage(number,smooth=true){if(!state.pdf)return;number=clamp(Number(number)||1,1,state.pdf.numPages);state.page=number;const v=state.views[number-1];queueRender(v);$('readerScroll').scrollTo({top:v.node.offsetTop-($('pages').offsetTop||0)-20,behavior:smooth?'smooth':'instant'});updateControls();if(state.filter==='current')renderNotes();safeLocalSet(`yuejian:page:${state.id}`,String(number));if(innerWidth<=800){document.body.classList.add('pages-closed');syncPanels();}}
function onScroll(){
  $('selectionMenu').hidden=true;if(framePending)return;framePending=true;
  requestAnimationFrame(()=>{framePending=false;const root=$('readerScroll').getBoundingClientRect();let best=state.page,min=Infinity;
    for(const v of state.views){const r=v.node.getBoundingClientRect();if(r.bottom>root.top+35&&r.top<root.bottom){const distance=Math.abs(r.top-(root.top+40));if(distance<min){min=distance;best=v.number;}}if(r.bottom>root.top-450&&r.top<root.bottom+450)queueRender(v);}
    if(best!==state.page){state.page=best;updateControls();if(state.filter==='current')renderNotes();safeLocalSet(`yuejian:page:${state.id}`,String(best));}
  });
}
function relayout(){
  if(!state.pdf)return;clearSelection();const page=state.page;state.epoch++;renderQueue.clear();
  for(const v of state.views){v.renderTask?.cancel();v.textTask?.cancel();v.rendering=false;v.rendered=false;v.epoch=state.epoch;v.node.classList.remove('loaded');v.node.replaceChildren(el('span','page-number-watermark',String(v.number)));sizeView(v);}
  goToPage(page,false);onScroll();updateControls();
}
function setZoom(value){if(!state.pdf)return;state.zoom=value==='fit'?'fit':clamp(value,.35,2.5);relayout();}

function paintPage(view){
  if(!view.svg||!view.rendered)return;view.svg.replaceChildren();view.markers.replaceChildren();const notes=state.annotations.filter(a=>a.page===view.number);
  for(const note of notes){const c=colorFor(note.color);
    if(note.type==='highlight'){for(const q of note.quads)view.svg.append(svgEl('polygon',{points:quadToPoints(q,view.viewport),fill:c.fill,opacity:note.id===state.selected?.68:.4}));}
    if(note.type==='draw'){const points=note.points.length===1?[note.points[0],[note.points[0][0]+.1,note.points[0][1]]]:note.points;view.svg.append(svgEl('path',{d:pathData(points,view.viewport),fill:'none',stroke:c.ink,'stroke-width':note.width*view.viewport.scale,'stroke-linecap':'round','stroke-linejoin':'round',opacity:'.9'}));}
    if(note.type==='note'){
      if(note.quads)for(const q of note.quads)view.svg.append(svgEl('polygon',{points:quadToPoints(q,view.viewport),fill:c.fill,opacity:'.25'}));
      const [x,y]=view.viewport.convertToViewportPoint(...note.point);const marker=el('button','note-marker');marker.style.left=`${x}px`;marker.style.top=`${y}px`;marker.style.background=c.fill;marker.style.borderColor=c.ink+'55';marker.style.color=c.ink;marker.innerHTML=icon('comment');marker.title=note.text;marker.setAttribute('aria-label',`查看批注：${note.text.slice(0,40)}`);marker.onclick=()=>focusAnnotation(note.id);view.markers.append(marker);
    }
  }
}
function refreshAnnotations(){state.views.forEach(v=>{paintPage(v);const label=v.thumb.querySelector('.thumbnail-label');label?.querySelector('.thumbnail-badge')?.remove();if(state.annotations.some(a=>a.page===v.number))label?.append(el('span','thumbnail-badge'));});renderNotes();updateControls();}
function renderNotes(){
  $('notesCount').textContent=state.annotations.length;$('notesList').replaceChildren();
  const notes=state.annotations.filter(a=>state.filter==='all'||a.page===state.page).sort((a,b)=>a.page-b.page||a.createdAt-b.createdAt);
  $('filteredCount').textContent=notes.length?`${notes.length} 条`:'';
  if(!state.pdf){$('notesList').append(el('p','outline-empty','打开文档后，在这里查看批注'));return;}
  if(!notes.length){const empty=el('div','empty-notes');empty.innerHTML=`<div class="empty-illustration">${icon('notebook')}</div>`;empty.append(el('strong','',state.filter==='current'?'这一页，还留着空白':'让阅读留下痕迹'));const p=el('p');p.append(document.createTextNode('划下一句触动你的话，'),el('br'),document.createTextNode('或在页边写下一个新的想法。'));empty.append(p);const b=el('button','btn','试试文字高亮');b.dataset.variant='outline';b.dataset.size='sm';b.onclick=()=>{setTool('highlight');if(innerWidth<=800){document.body.classList.add('notes-closed');syncPanels();}};empty.append(b);$('notesList').append(empty);return;}
  for(const note of notes){
    const card=el('article','note-card card'+(note.id===state.selected?' selected':''));card.dataset.id=note.id;card.style.setProperty('--note-color',colorFor(note.color).fill);card.tabIndex=0;card.setAttribute('aria-label',`第 ${note.page} 页${note.type==='draw'?'涂鸦':note.type==='highlight'?'高亮':'批注'}`);
    const top=el('div','card-top'),type=el('span','card-type');type.innerHTML=icon(note.type==='draw'?'pen':note.type==='highlight'?'highlight':'comment');type.append(document.createTextNode(note.type==='draw'?'自由涂鸦':note.type==='highlight'?'文字高亮':'文字批注'));top.append(type,el('span','card-page',`第 ${note.page} 页`));card.append(top);
    if(note.quote)card.append(el('blockquote','',note.quote));
    if(note.text)card.append(el('p','card-text',note.text));
    if(note.type==='draw'){
      const xs=note.points.map(p=>p[0]),ys=note.points.map(p=>p[1]);const minX=Math.min(...xs),minY=Math.min(...ys),w=Math.max(...xs)-minX||1,h=Math.max(...ys)-minY||1;
      const svg=svgEl('svg',{class:'draw-preview',viewBox:`${minX-3} ${-minY-h-3} ${w+6} ${h+6}`,preserveAspectRatio:'xMinYMid meet'});const path=svgEl('polyline',{points:note.points.map(([x,y])=>`${x},${-y}`).join(' '),fill:'none',stroke:colorFor(note.color).ink,'stroke-width':note.width,'stroke-linecap':'round','stroke-linejoin':'round'});svg.append(path);card.append(svg);
    }
    const bottom=el('div','card-bottom');const time=el('time','',new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(note.createdAt)));time.dateTime=new Date(note.createdAt).toISOString();bottom.append(time);
    const edit=el('button','btn');edit.dataset.variant='ghost';edit.dataset.size='sm';edit.innerHTML=icon('edit');edit.append(document.createTextNode(note.type==='note'?'编辑':'写想法'));edit.setAttribute('aria-label',`${note.type==='note'?'编辑':'补充'}第 ${note.page} 页的${note.type==='draw'?'涂鸦':'批注'}`);edit.onclick=e=>{e.stopPropagation();editAnnotation(note);};
    const remove=el('button','btn delete-note');remove.dataset.variant='ghost';remove.dataset.size='icon-sm';remove.dataset.tooltip='删除';remove.innerHTML=icon('trash');remove.setAttribute('aria-label',`删除第 ${note.page} 页的标注`);remove.onclick=e=>{e.stopPropagation();removeAnnotation(note.id);notify('标注已删除，可以撤销');};bottom.append(edit,remove);card.append(bottom);card.onclick=()=>focusAnnotation(note.id);card.onkeydown=e=>{if(e.target===card&&e.key==='Enter')focusAnnotation(note.id);};$('notesList').append(card);
  }
}
async function focusAnnotation(id){
  const note=state.annotations.find(a=>a.id===id);if(!note)return;state.selected=id;document.body.classList.remove('notes-closed');syncPanels();
  const v=state.views[note.page-1];await renderPage(v);state.page=note.page;updateControls();state.views.forEach(paintPage);renderNotes();
  const point=note.point||note.points?.[0]||note.quads?.[0]?.[0];let y=0;if(point&&v.viewport)y=v.viewport.convertToViewportPoint(...point)[1];
  $('readerScroll').scrollTo({top:v.node.offsetTop+y-100,behavior:'smooth'});
  $('notesList').querySelector(`[data-id="${id}"]`)?.scrollIntoView({block:'nearest'});
}
function pointForEvent(event,view){const r=view.node.getBoundingClientRect();return view.viewport.convertToPdfPoint(clamp(event.clientX-r.left,0,r.width),clamp(event.clientY-r.top,0,r.height));}
function bindPageInteraction(view){
  view.interaction.onpointerdown=e=>{
    if(e.button!==0||!view.viewport)return;
    if(state.tool==='draw'){
      e.preventDefault();clearSelection();view.interaction.setPointerCapture(e.pointerId);const point=pointForEvent(e,view);const path=svgEl('path',{fill:'none',stroke:colorFor(state.color).ink,'stroke-width':state.width*view.viewport.scale,'stroke-linecap':'round','stroke-linejoin':'round'});view.svg.append(path);draft={pointerId:e.pointerId,page:view.number,points:[point],path,view,width:state.width,color:state.color};path.setAttribute('d',pathData([point,[point[0]+.1,point[1]]],view.viewport));
    }else if(state.tool==='note'){editAnnotation({type:'note',page:view.number,point:pointForEvent(e,view),text:'',color:state.color});}
    else if(state.tool==='erase'){const p=pointForEvent(e,view),note=[...state.annotations].reverse().find(a=>a.page===view.number&&hitAnnotation(a,p,7/view.viewport.scale));if(note)removeAnnotation(note.id);else notify('点击已有的高亮、笔迹或批注来删除',1500);}
  };
  view.interaction.onpointermove=e=>{if(!draft||draft.pointerId!==e.pointerId)return;for(const sample of e.getCoalescedEvents?.()||[e]){const p=pointForEvent(sample,view),last=draft.points.at(-1);if(Math.hypot(p[0]-last[0],p[1]-last[1])>.4)draft.points.push(p);}draft.path.setAttribute('d',pathData(draft.points,view.viewport));};
  const finish=e=>{if(!draft||draft.pointerId!==e.pointerId)return;const stroke=draft;draft=null;addAnnotation({type:'draw',page:stroke.page,points:stroke.points,width:stroke.width,color:stroke.color});};
  view.interaction.onpointerup=finish;view.interaction.onpointercancel=finish;
}
function captureSelection(){
  if(!['select','highlight'].includes(state.tool)||state.loading||$('noteDialog').open)return;
  const selection=window.getSelection();if(!selection||selection.isCollapsed||!selection.rangeCount){$('selectionMenu').hidden=true;return;}
  const range=selection.getRangeAt(0);const quote=selection.toString().trim();if(!quote)return;
  const rects=[...range.getClientRects()].filter(r=>r.width>1&&r.height>2);const groups=[];
  for(const view of state.views){if(!view.rendered)continue;const text=view.node.querySelector('.textLayer');if(!text||!range.intersectsNode(text))continue;const bounds=view.node.getBoundingClientRect();const valid=[];
    for(const r of rects){if(r.left>=bounds.left-1&&r.right<=bounds.right+1&&r.top>=bounds.top-1&&r.bottom<=bounds.bottom+1){if(!valid.some(v=>Math.abs(v.left-r.left)<1&&Math.abs(v.top-r.top)<1&&Math.abs(v.width-r.width)<1))valid.push(r);}}
    if(valid.length)groups.push({page:view.number,quads:valid.map(r=>rectangleToQuad(r,bounds,view.viewport))});
  }
  if(!groups.length)return;selectionData={groups,quote};
  if(state.tool==='highlight'){highlightSelection();return;}
  const last=rects.at(-1);const menu=$('selectionMenu');menu.hidden=false;menu.style.left=`${clamp(last.left+last.width/2-83,8,innerWidth-180)}px`;menu.style.top=`${clamp(last.bottom+9,75,innerHeight-105)}px`;
}
function highlightSelection(){if(!selectionData)return;const {groups,quote}=selectionData;commit(()=>{for(const g of groups)state.annotations.push({id:crypto.randomUUID(),type:'highlight',page:g.page,quads:g.quads,quote:groups.length===1?quote:`（跨页选区）${quote}`,color:state.color,createdAt:Date.now()});});clearSelection();}
function noteFromSelection(){if(!selectionData)return;const {groups,quote}=selectionData;const first=groups[0];editAnnotation({type:'note',page:first.page,point:first.quads[0][1],quads:first.quads,quote,text:'',color:state.color});clearSelection();}
function editAnnotation(note){editingNote=clone(note);$('noteDialogTitle').textContent=note.id?(note.type==='note'?'编辑批注':'为标注写下想法'):'写下你的想法';$('noteLocation').textContent=`第 ${note.page} 页 · ${state.name}`;$('noteQuote').textContent=note.quote||'';$('noteQuote').hidden=!note.quote;$('noteText').value=note.text||'';updateNoteCount();$('noteDialog').showModal();setTimeout(()=>$('noteText').focus(),30);}
$('noteForm').onsubmit=e=>{e.preventDefault();const text=$('noteText').value.trim();if(!text){$('noteText').focus();return;}const note=editingNote;if(!note)return;
  if(note.id)commit(()=>{const item=state.annotations.find(a=>a.id===note.id);if(item){item.text=text;item.updatedAt=Date.now();}});
  else addAnnotation({...note,text});
  $('noteDialog').close();editingNote=null;notify('批注已保存');
};
const closeNote=()=>{$('noteDialog').close();editingNote=null;};$('cancelNote').onclick=closeNote;$('cancelNoteX').onclick=closeNote;
function updateNoteCount(){$('noteCharCount').textContent=`${$('noteText').value.length.toLocaleString('en-US')} / 20,000`;}
$('noteText').oninput=updateNoteCount;
$('noteText').onkeydown=e=>{if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){$('noteForm').requestSubmit();}};

$('openButton').onclick=()=>$('fileInput').click();$('fileInput').onchange=e=>{openFile(e.target.files[0]);e.target.value='';};$('emptyOpenButton').onclick=()=>$('fileInput').click();
$('tools').onclick=e=>{const b=e.target.closest('[data-tool]');if(b)setTool(b.dataset.tool);};
$('undoButton').onclick=undo;$('redoButton').onclick=redo;
$('previousPage').onclick=()=>goToPage(state.page-1);$('nextPage').onclick=()=>goToPage(state.page+1);
$('pageNumber').onchange=e=>goToPage(e.target.value);$('pageNumber').onkeydown=e=>{if(e.key==='Enter'){goToPage(e.target.value);e.target.blur();}};
$('zoomIn').onclick=()=>{if(state.views.length)setZoom((state.zoom==='fit'?scaleFor(state.views[state.page-1]):state.zoom)+.15);};$('zoomOut').onclick=()=>{if(state.views.length)setZoom((state.zoom==='fit'?scaleFor(state.views[state.page-1]):state.zoom)-.15);};$('zoomLabel').onclick=()=>setZoom('fit');
$('rotateButton').onclick=()=>{state.rotation=(state.rotation+90)%360;relayout();};
$('penWidth').oninput=e=>{state.width=Number(e.target.value);$('penWidthLabel').textContent=state.width;};
$('readerScroll').addEventListener('scroll',onScroll,{passive:true});
function syncPanels(){
  syncSidebarWidths();
  $('togglePages').setAttribute('aria-expanded',String(!document.body.classList.contains('pages-closed')));
  $('toggleNotes').setAttribute('aria-expanded',String(!document.body.classList.contains('notes-closed')));
}
for(const [id,cls] of [['togglePages','pages-closed'],['closePages','pages-closed'],['toggleNotes','notes-closed'],['closeNotes','notes-closed']])$(id).onclick=()=>{if(id.startsWith('close'))document.body.classList.add(cls);else document.body.classList.toggle(cls);syncPanels();};
function positionPalette(){const r=$('colorControl').getBoundingClientRect(),p=$('colorPopover');p.style.left=`${clamp(r.left-12,8,innerWidth-p.offsetWidth-8)}px`;p.style.top=`${clamp(r.bottom+10,8,innerHeight-p.offsetHeight-8)}px`;}
$('colorPopover').addEventListener('toggle',e=>{$('colorControl').setAttribute('aria-expanded',String(e.newState==='open'));if(e.newState==='open')positionPalette();});
window.addEventListener('resize',()=>{if($('colorPopover').matches(':popover-open'))positionPalette();});
new ResizeObserver(()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(state.zoom==='fit')relayout();},160);}).observe($('readerScroll'));
function switchFilter(filter){state.filter=filter;$('allNotes').setAttribute('aria-pressed',String(filter==='all'));$('currentNotes').setAttribute('aria-pressed',String(filter==='current'));$('allNotes').classList.toggle('active',filter==='all');$('currentNotes').classList.toggle('active',filter==='current');renderNotes();}
$('allNotes').onclick=()=>switchFilter('all');$('currentNotes').onclick=()=>switchFilter('current');
$('selectionMenu').onpointerdown=e=>e.preventDefault();$('selectionHighlight').onclick=highlightSelection;$('selectionNote').onclick=noteFromSelection;
document.addEventListener('pointerup',()=>setTimeout(captureSelection,20));
document.addEventListener('keyup',e=>{if(e.shiftKey)captureSelection();});
document.addEventListener('selectionchange',()=>{if(window.getSelection()?.isCollapsed)$('selectionMenu').hidden=true;});
$('helpButton').onclick=()=>$('helpDialog').showModal();$('closeHelp').onclick=()=>$('helpDialog').close();$('helpDone').onclick=()=>$('helpDialog').close();
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||$('themePopover').matches(':popover-open')||e.target.closest('input,textarea,[contenteditable="true"],[role="tablist"]')||document.querySelector('dialog[open]'))return;
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();return;}
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo();return;}
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  const tools={v:'select',h:'highlight',d:'draw',n:'note',e:'erase'};if(tools[e.key.toLowerCase()]){setTool(tools[e.key.toLowerCase()]);return;}
  if(e.key==='Escape'){clearSelection();setTool('select');}
  if(e.key==='ArrowLeft'){e.preventDefault();goToPage(state.page-1);}if(e.key==='ArrowRight'){e.preventDefault();goToPage(state.page+1);}
});
document.addEventListener('dragenter',e=>{if([...e.dataTransfer.types].includes('Files')){e.preventDefault();dragDepth++;$('dropOverlay').hidden=false;}});
document.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files'))e.preventDefault();});
document.addEventListener('dragleave',()=>{if(--dragDepth<=0){dragDepth=0;$('dropOverlay').hidden=true;}});
document.addEventListener('drop',e=>{e.preventDefault();dragDepth=0;$('dropOverlay').hidden=true;openFile(e.dataTransfer.files[0]);});
const mobileLayout=matchMedia('(max-width:800px)');
if(mobileLayout.matches)document.body.classList.add('pages-closed','notes-closed');
mobileLayout.addEventListener('change',e=>{document.body.classList.toggle('pages-closed',e.matches);document.body.classList.toggle('notes-closed',e.matches);syncPanels();});
syncPanels();
setTool('select');

updateControls();
renderNotes();
