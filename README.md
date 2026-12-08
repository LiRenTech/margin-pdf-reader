# 阅间 · PDF 阅读与批注

一个纯前端 PDF 阅读器原型，用于先体验阅读、高亮、自由涂鸦和文字批注。使用 React、Vite、PDF.js、Basecoat CSS 和 Lucide 图标，没有账户系统、后端数据库或云端上传。

## 本地运行

需要 Node.js 22.13+（建议使用 Node.js 22 LTS）。首次运行：

```sh
npm ci
npm run dev
```

打开终端显示的地址，默认是 `http://127.0.0.1:4173/margin-pdf-reader/`。需要其他端口时运行 `npm run dev -- --port 4174`。

开发服务器支持 React 热更新。`predev` 自动准备 PDF.js 的 CMap、标准字体、WASM 和许可证，不需要手工复制依赖。PDF 和批注仍然只在浏览器内处理，本地 Node.js 仅用于开发和构建，部署后不需要后端。

预览生产构建：

```sh
npm run build
npm run preview
```

请通过 HTTP/HTTPS 打开，不要双击 HTML 使用 `file://`，因为浏览器会限制模块和 PDF Worker 的加载。

## 使用

- 点击“打开 PDF”，或将 PDF 拖进窗口。启动时显示空状态，不自动打开示例或上次阅读的 PDF；手动打开原文件后恢复该文件的批注和阅读位置。
- `V`：选择文字。选中后可通过浮动菜单高亮或添加引用批注。
- `H`：文字高亮，固定为荧光黄，拖动选中文字后自动保存，无需选色。选区浮动菜单中的“高亮”也使用同一种黄色。重复选择已高亮区域不会新增记录或加深颜色；交叉选区扩展已有高亮范围。
- `D`：自由画笔批注，按手势轨迹自由书写、圈画。
- `L`：横线批注，拖动时保持屏幕水平方向。两种绘图工具均支持红、绿、蓝、黄四色和粗细调整，扫描页也可使用。
- `N`：点击页面添加文字批注。
- `E`：按住拖动显示橡皮轨迹，相交标记会高亮预览，松开后一次性删除。`Esc` 或切换工具可取消，撤销会恢复本次擦除的全部标记。
- `⌘/Ctrl + Z`：撤销；`⌘/Ctrl + Shift + Z`：重做。
- 批注编辑框内 `⌘/Ctrl + Enter` 保存。
- 左侧支持缩略图和 PDF 目录，工具栏支持页码跳转和缩放。
- 拖动左右侧栏靠近阅读区的边框可调整宽度，刷新后保留；分隔边框也支持左右方向键微调。目录采用紧凑的层级缩进，长标题悬停可查看全文。
- 左侧“书签”页签可添加多个书签：输入名称后点击页面选择位置。点击书签项精确跳转；每项提供重命名、移动和删除三个按钮。移动时再次点击页面选择新位置，按 `Esc` 或“取消”退出点选。
- 书签按页码、页内从上到下、从左到右排序，移动后立即重排。名称哈希决定图标颜色，重命名会同步换色；图标带黑色边缘和白色外轮廓。
- 右侧分为“涂鸦 / 荧光笔 / 批注”三个页签：涂鸦（自由画笔与横线）和荧光笔按页展示带对应标记的 PDF 缩略图，只显示有该类标记的页面，按页码排序，点击跳转。文字批注逐条列出，支持编辑、删除；此前附在涂鸦或高亮上的文字想法也保留在这里。
- 三个页签始终展示整本文档的对应内容，并支持方向键切换。缩略图随标记新增、橡皮擦删除、撤销和重做更新。删除附加的文字想法会保留原涂鸦或高亮。
- 自由画笔、横线和文字批注模式可点击工具栏色块选择颜色；自由画笔和横线模式下还能调整线宽。
- 阅读工具合并在顶栏中间；可分别折叠左右侧栏以扩大阅读区。窄屏下工具可横向滚动，侧栏以抽屉显示。
- 页面 / 目录 / 书签标签页支持方向键切换，图标按钮提供说明提示。
- 顶栏太阳 / 月亮图标可选择浅色、深色或跟随系统；默认跟随系统并记住手动选择。深色模式下，PDF 页面和缩略图使用深灰底色与柔和浅色文字，图片也会转为降低对比度的灰度反色，批注与文字选区同步适配。切回浅色恢复原始页面颜色，PDF 原文件不受影响。

## 当前数据行为

阅读区支持鼠标滚轮缩放：Mac 使用 ⌘ Command + 滚轮，Windows / Linux 使用 Ctrl + 滚轮，范围为 5%–500%；滚轮以鼠标位置为中心，工具栏按钮以视野中心缩放，均有短暂过渡动画。点击缩放比例恢复适宽，按住鼠标中键可上下左右拖动视野。系统开启“减少动态效果”时直接完成缩放。

右上角“阅读设置”提供背景亮度和文字亮度两个滑条，实时调整深色 PDF 页面与缩略图。设置保存在当前浏览器，刷新后保留；“恢复默认”恢复深灰背景与白色文字。浅色模式下可预先调整，切换深色后生效。

PDF 原件不被改写。笔记独立保存在当前网站来源下的 IndexedDB，按原始 PDF 字节的 SHA-256 关联。文件重命名不会影响关联，修改或重新导出 PDF 会被视为另一份文件。

原件不超过 40 MB 时会缓存到当前浏览器。启动仍显示空状态，刷新后手动打开原文件会恢复批注与阅读位置；更大的文件不缓存原件。笔记仍然可以单独保存。笔记与网站域名、浏览器配置关联，不会在不同浏览器、设备或部署地址间共享。

书签与批注一起按 PDF 文件保存；书签位置使用页码与相对页面左上角的 `x` / `y` 比例（0–1），缩放不会改变锚点。旧记录没有书签字段时按空列表读取。

顶栏「批注导入 / 导出」可把本书的全部涂鸦、高亮、文字批注和书签导出为以「阅1」开头的压缩字符串，打开弹窗后自动生成，点击复制即可备份。导入时粘贴字符串，点击「检查字符串」查看数量，再「合并导入」。现有内容保留，重复项跳过，整次导入可以撤销。可以导入到不同 PDF：按同页码的相对位置映射，可设置页码偏移；缺失页面需调整偏移或明确勾选跳过。不会自动匹配文字，也不会上传 PDF 或自动云同步。清除网站数据前，请先保存导出的字符串。文字高亮需要可选择的文字层，本版不含 OCR。

本版优先验证交互：文字高亮保存 PDF 页面坐标的四边形和引用文本；自由画笔（`draw`）保存页面坐标点数组，数据量随轨迹长度增长；横线（`line`）仅保存起点 `start` 和终点 `end`，几何数据固定为四个坐标数值，不记录拖动轨迹；批注保存锚点和文本。已有自由画笔记录仍可读取，旧粉色 ID 映射为红色。导出使用独立的专用二进制协议、无损 Float64 字节平面压缩和 15 位可见字符编码，不经过 JSON 或 Base64。文字和笔迹点完整保留，仅本地对象 ID 会在导入时重新生成。协议与字符集、精度和大小限制详见 [批注字符串协议 v1](docs/annotation-transfer-v1.md)。

## 部署到 GitHub Pages

日常只修改 `src/`、`public/` 与工程配置。`dist/` 是 `npm run build` 生成的完整静态网站，已加入 `.gitignore`，不要手工编辑或提交它。

本仓库的 `.github/workflows/pages.yml` 会安装依赖、运行单元测试、构建、运行浏览器回归测试，然后将 `dist/` 发布到 GitHub Pages。拉取请求只验证，不部署。

1. 仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。
2. 推送到 `main` 分支会自动构建并发布；也可以在 **Actions → Deploy reader to GitHub Pages → Run workflow** 手动发布。
3. 在 Actions 中查看发布结果，工作流的 `github-pages` 环境会显示实际网站地址。

默认访问地址：[Margin PDF Reader](https://lirentech.github.io/margin-pdf-reader/)。

`vite.config.js` 的 `base` 默认是 `/margin-pdf-reader/`。Worker 使用 Vite 的资源导入，字体、CMap、WASM 和图片使用这个基础路径，支持仓库子目录部署。更换仓库名时同时更新 `base` 和浏览器测试的基础 URL。部署到自定义域名根目录时可运行 `npm run build -- --base=/`。上传整个 `dist/` 即可，线上不需要 Node.js 服务或运行时 CDN。

## 工程结构

```text
src/
  main.jsx                     # React 入口和样式导入
  App.jsx                      # 界面组合与阅读器生命周期
  ReaderContext.jsx            # React 与阅读器的状态/命令接口
  components/                  # Icon、键盘可访问的 Tabs
  features/
    reader/                    # 工具栏、颜色面板、工作区与弹窗
    appearance/                # 主题与深色阅读设置
  reader/                      # PDF 渲染、手势、存储与批注业务逻辑
    controller.mjs             # 阅读器实例，显式创建与销毁
    view-store.mjs             # React 订阅的界面状态快照
    lifecycle.mjs              # 监听器、定时器、观察器的清理
    core.mjs                   # 坐标、历史记录、IndexedDB
    transfer-*.mjs             # 批注协议、映射、Worker 与交互
  styles/                      # 阅读器布局和主题样式
public/
  assets/                      # 图标与示例 PDF
  theme.js                     # 首次绘制前应用主题
  vendor/                      # 自动生成的 PDF 资源，Git 忽略
scripts/prepare-assets.mjs      # 从锁定的 npm 依赖准备运行资源
scripts/create-demo.py          # 生成示例 PDF（需要 ReportLab）
tests/                         # 业务逻辑测试与 e2e 浏览器回归
index.html                     # Vite HTML 入口
vite.config.js                 # 开发、构建和部署子路径
```

React 管理工具栏状态、颜色面板、主题设置、标签页和文字批注编辑器。PDF.js 页面、文字层、实时笔迹，以及现有缩略图/书签/批注列表仍由独立控制器在稳定的 DOM 容器内管理；书签、密码和导入导出弹窗目前保留原有控制器交互。不要让 React 和控制器同时改写同一个容器的子节点。后续 UI 修改优先放在 `features/`，计算和数据操作放在 `reader/`，通过 `ReaderContext` 的状态和命令连接。

阅读器实例在 React 卸载时清理事件、观察器、定时器、Worker、PDF 任务和数据库连接，支持开发模式 StrictMode 的重复挂载。主题引导脚本则与整个页面同寿命，保留首次绘制前应用主题的行为。

IndexedDB 仍使用 `yuejian-reader` 数据库、原有版本与记录格式，PDF 文件仍按原始字节的 SHA-256 关联。保持同一站点来源部署时，无需迁移已有批注；导出协议 v1 也保持兼容。

## 开发和验证

```sh
npm ci
npm test                       # 坐标、撤销、擦除、书签、编解码和 PDF.js 兼容性
npm run build                  # 自动准备静态资源并构建 dist/
npx playwright install chromium
npm run test:e2e                # 在仓库子路径预览生产构建并测试浏览器交互
```

浏览器测试覆盖打开 PDF、绘图、高亮、擦除、撤销/重做、导出与合并导入/重复导入检查、刷新恢复、缩放、文字批注、书签、标签页键盘操作、主题和窄屏布局，并检查控制台错误及资源加载失败。

用 `E2E_DEV=1 npm run test:e2e` 可针对开发服务器测试 React StrictMode。已安装 Chrome 时，可用 `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` 替代下载 Chromium。`npm run format` 统一格式；`npm run prepare:assets` 可单独重新生成静态资源。

## UI 选型与许可证

- React / React DOM：声明式界面与状态订阅，许可证随构建发布在 `vendor/react-LICENSE.txt` 与 `vendor/react-dom-LICENSE.txt`。
- [Basecoat UI](https://basecoatui.com/installation/) `1.3.0`：保留现有已编译 CSS，按钮、输入框、弹窗与提示延续原来的视觉样式；标签页交互由 React 实现，不再加载全局 Basecoat 脚本。许可证随构建发布在 `vendor/basecoat-css-LICENSE.txt`。
- [Lucide](https://lucide.dev/guide/packages/lucide) `1.84.0`：从 npm 包导入并按需打包，React 界面与 PDF 标记共用图标定义。许可证随构建发布在 `vendor/lucide-LICENSE.txt`。
- PDF.js `6.5.438`：主库和 Worker 均使用官方 `legacy` 构建，保留 `Map.getOrInsertComputed` 等 API 的兼容补丁。许可证随构建发布在 `vendor/PDFJS-LICENSE.txt`。示例 PDF 为本项目原创内容。

请使用支持原生 ES Modules、Popover、Dialog 和 IndexedDB 的浏览器。PDF.js 的 `legacy` 构建不代表整个应用支持所有旧版浏览器。复杂 PDF、触控笔压感与超大文档仍需要更多真实样本验证。
