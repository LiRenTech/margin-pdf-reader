# 阅间 · PDF 阅读与批注

一个纯前端 PDF 阅读器原型，用于先体验阅读、高亮、自由涂鸦和文字批注。使用原生 HTML、CSS、JavaScript、PDF.js、Basecoat UI 和 Lucide 图标，没有账户系统、后端数据库或云端上传。

## 本地运行

项目已经包含全部运行资源（PDF.js、Basecoat UI 和 Lucide），无需安装依赖或构建即可预览：

```sh
node scripts/serve.mjs
```

打开终端显示的地址，默认是 `http://127.0.0.1:4173`。需要其他端口时运行 `READER_PORT=4174 node scripts/serve.mjs`。本地 HTTP 服务仅负责提供静态文件，PDF 和批注都在浏览器内处理。

也可以使用 `npm run dev`。请通过 HTTP/HTTPS 打开，不要双击 HTML 使用 `file://`，因为浏览器会限制模块和 PDF Worker 的加载。

## 使用

- 点击“打开 PDF”，或将 PDF 拖进窗口。启动时显示空状态，不自动打开示例或上次阅读的 PDF；手动打开原文件后恢复该文件的批注和阅读位置。
- `V`：选择文字。选中后可通过浮动菜单高亮或添加引用批注。
- `H`：文字高亮，拖动选中文字后自动保存。
- `D`：画笔，支持四种颜色和粗细调整。扫描页可以直接用画笔标记。
- `N`：点击页面添加文字批注。
- `E`：点击已有标注删除。
- `⌘/Ctrl + Z`：撤销；`⌘/Ctrl + Shift + Z`：重做。
- 批注编辑框内 `⌘/Ctrl + Enter` 保存。
- 左侧支持缩略图和 PDF 目录，底部支持页码跳转、缩放和旋转。
- 拖动左右侧栏靠近阅读区的边框可调整宽度，刷新后保留；分隔边框也支持左右方向键微调。目录采用紧凑的层级缩进，长标题悬停可查看全文。
- 右侧可按当前页筛选批注，点击卡片定位到页面，支持编辑和删除。
- 点击工具栏色块选择颜色；画笔模式下还能调整线宽。
- 阅读工具合并在顶栏中间；可分别折叠左右侧栏以扩大阅读区。窄屏下工具可横向滚动，侧栏以抽屉显示。
- 页面 / 目录标签页支持方向键切换，图标按钮提供说明提示。
- 顶栏太阳 / 月亮图标可选择浅色、深色或跟随系统；默认跟随系统并记住手动选择。深色模式下，PDF 页面和缩略图使用深灰底色与柔和浅色文字，图片也会转为降低对比度的灰度反色，批注与文字选区同步适配。切回浅色恢复原始页面颜色，PDF 原文件不受影响。

## 当前数据行为

右上角“阅读设置”提供背景亮度和文字亮度两个滑条，实时调整深色 PDF 页面与缩略图。设置保存在当前浏览器，刷新后保留；“恢复默认”恢复深灰背景与白色文字。浅色模式下可预先调整，切换深色后生效。

PDF 原件不被改写。笔记独立保存在当前网站来源下的 IndexedDB，按原始 PDF 字节的 SHA-256 关联。文件重命名不会影响关联，修改或重新导出 PDF 会被视为另一份文件。

原件不超过 40 MB 时会缓存到当前浏览器，刷新可以继续阅读；更大的文件需要再次手动打开。笔记仍然可以单独保存。笔记与网站域名、浏览器配置关联，不会在不同浏览器、设备或部署地址间共享。

本版不包含笔记字符串的压缩、导入、导出或跨设备同步。清除网站数据、浏览器隐私模式结束或存储被回收都可能导致本地笔记丢失，请先以体验为主。文字高亮需要可选择的文字层，本版不含 OCR。

本版优先验证交互：文字高亮保存 PDF 页面坐标的四边形和引用文本；笔迹保存页面坐标点；批注保存锚点和文本。没有将当前格式绑定到未来的压缩协议，后续可以单独替换持久化和编码层。

## 部署到静态托管

`dist/` 是完整的静态网站，包含 HTML、CSS、原生 ES Modules、PDF.js Worker、字体资源、UI 库、Lucide 图标和示例 PDF。所有资源均使用相对路径，支持 GitHub Pages 的仓库子路径。

本仓库使用 `.github/workflows/pages.yml` 自动部署到 GitHub Pages：

1. 仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。
2. 推送到 `main` 分支会自动发布 `dist/`；也可以在 **Actions → Deploy reader to GitHub Pages → Run workflow** 手动发布。
3. 在 Actions 中查看发布结果，工作流的 `github-pages` 环境会显示实际网站地址。

默认访问地址：[Margin PDF Reader](https://lirentech.github.io/margin-pdf-reader/)。

工作流直接上传已经包含依赖资源的 `dist/`，无需安装 npm 依赖或构建。不需要 Node.js 后端、React、打包器或运行时 CDN。`.mjs` 是浏览器原生 JavaScript 模块文件；请保留整个 `dist/` 的文件结构。更新依赖资源后，应在本地运行 `npm ci && npm run vendor` 并提交生成的文件。

## 开发和验证

```sh
npm ci
npm run vendor  # 重新生成本地 PDF.js / Basecoat / Lucide 资源
npm test
```

- `dist/app.mjs`：阅读器、文本选区、绘图、侧栏与交互。
- `dist/core.mjs`：坐标转换、标注命中、历史记录与 IndexedDB。
- `dist/style.css`：Basecoat 主题、桌面三栏和窄屏抽屉布局。
- `dist/theme.js` / `dist/theme.css`：首次绘制前应用主题、记住偏好及深色界面配色。
- `dist/icons.mjs`：Lucide 图标映射，按需加载本地图标模块。
- `scripts/create-demo.py`：生成内置示例 PDF，需要 Python 的 ReportLab。
- `tests/core.test.mjs`：撤销/重做、旋转坐标映射、标注命中测试。

## UI 选型与许可证

- [Basecoat UI](https://basecoatui.com/installation/) `1.3.0`：采用已编译的 CSS 与原生标签页脚本，按钮、输入框、弹窗、卡片和提示统一使用其组件样式。无需在部署时运行 Tailwind 或引入 React。许可证在 `dist/vendor/basecoat/LICENSE.md`。
- [Lucide](https://lucide.dev/guide/packages/lucide) `1.84.0`：界面、批注标记与网站图标均使用 Lucide 图形。只保留使用到的原生 ES Modules，许可证在 `dist/vendor/lucide/LICENSE`。
- PDF.js `6.5.438`：主库和 Worker 均使用官方 `legacy` 构建，包含 `Map.getOrInsertComputed` 等 API 的兼容补丁，避免部分 iPad Safari 在渲染时因缺少这些 API 而白屏。许可证在 `dist/vendor/PDFJS-LICENSE.txt`。示例 PDF 为本项目原创内容。

0.2.0 调整了字体、间距、工具栏分组、颜色与线宽弹层、批注卡片、编辑弹窗和手机抽屉；新增专注阅读与批注字数提示。沿用原有 IndexedDB 数据格式。

请使用支持原生 ES Modules、Popover、Dialog 和 IndexedDB 的浏览器。PDF.js 使用自带兼容补丁的 `legacy` 构建；这不代表整个应用支持所有旧版浏览器。

已在浏览器实际验证：英文与中文 PDF 打开、文字高亮、选区引用批注、画笔、批注编辑、翻页筛选、刷新恢复、缩放和旋转后的标注对齐，以及 390px 窄屏布局。复杂 PDF、触控笔压感与超大文档仍需要更多真实样本验证。

本次 UI 回归验证通过：Basecoat 标签页方向键、专注模式、颜色与线宽弹层、文字高亮、画笔、批注快捷键保存、撤销、刷新恢复，以及 390 × 844 窄屏阅读与批注弹窗。已在本地模拟 `/yuejian-reader/` 仓库子路径，确认 PDF 与静态 UI 资源能够正常加载。
