# Knowex 用户指南

## 1. 欢迎使用 Knowex

Knowex 是一个本地优先的科研阅读工作台。你可以阅读论文和视频、保存 Evidence、写 Markdown 笔记，并在需要时使用 AI、Exa、Zotero 和 Memory。

即使不配置任何云端服务，你也可以用 Knowex 阅读本地 PDF、保存证据和写本地笔记。

## 2. 5 分钟快速开始

1. 选择 Workspace。它是 Knowex 保存笔记、Evidence 图片、Memory 文件和本地索引的文件夹。
2. 打开内容。本地文件可打开 PDF、PPT、PPTX；也可以从 Zotero Desktop 选择已下载的 PDF 附件。
3. 创建 Evidence。选中文字、高亮、下划线、框选页面区域，或添加页面标签。
4. 添加笔记。在右侧面板给这条 Evidence 写标题、批注、标签或学习笔记。
5. 继续研究。围绕当前 Evidence 询问 AI、用 Exa 搜索外部资料，或在 Memory 启用后保存长期知识。

核心工作流是：

```text
打开内容
-> 获取 Evidence
-> 添加笔记
-> Ask AI / Search Exa / Remember
```

## 3. Workspace 与本地数据

Workspace 是你自己选择和控制的本地文件夹。Knowex 不会修改源 PDF，而是在 Workspace 中保存自己的研究数据。

常见目录包括：

- `notes/`：由文档批注和视频记录生成的 Markdown 笔记。
- `assets/`：保存的 Evidence 图片，包括页面框选截图和视频截图。
- `memory/`：启用 Memory 后的工作区级 Memory Markdown。
- `.knowex/`：本地索引、临时截图、工作区身份和回收站元数据。

Markdown 和图片是可长期阅读的记录。本地索引是辅助数据，可以由应用重建。

## 4. 阅读文档

Knowex 支持本地 PDF。PPT 和 PPTX 会先转换为可阅读内容，再进入文档阅读器。

阅读器能力包括：

- 分页阅读和连续滚动；
- 放大、缩小、实际大小、适合宽度、适合高度；
- 横向或纵向分屏；
- 页面缩略图和可用的文档目录；
- 支持近似匹配的文档搜索；
- 当前页或选中文本朗读；
- 原始、护眼和深色页面主题。

源文档保持不变。Knowex 的批注和笔记保存在 Workspace 中。

## 5. Evidence 与批注

Evidence 是 Knowex 工作流的中心。它可以来自选中文本、高亮、下划线、页面区域截图或页面标签。

每条 Evidence 可以包含：

- 标题；
- 批注或学习笔记；
- 颜色；
- 标签；
- 选中文字或图片附件；
- 页面位置；
- 相关 AI 问答、Exa 搜索上下文或 Memory 操作。

删除批注会先移入回收站。保留期内可以恢复，具体剩余时间会在应用中显示。

Knowex 会把已保存批注投影到 Markdown 笔记中，让研究记录离开应用后仍然可读。

## 6. Markdown 笔记

Knowex 会在 `notes/` 下写入文档笔记。Zotero 文献会尽量保留原有 collection 层级。视频记录会写入 `notes/videos/`。

应用会在 Markdown 文件中维护带标记的生成区域，用来同步 Evidence 记录。你可以把这些文件作为本地研究笔记使用，但不要随意修改 managed markers，除非你明确知道后果。

## 7. Ask AI

AI 是可选功能。只有当你希望围绕 Evidence 提问时，才需要在 Settings 中配置 AI 连接。

文本提问可能会发送当前 Evidence 的选中文字、你的批注、页码、当前问题和相关批注聊天历史。

图片提问只会在包含当前 Evidence 图片或你显式附加的系统截图时发送图片。Knowex 提供单独的图片能力检查，因为能回答文本的模型不一定能理解图片。

Knowex 不会自动上传整篇 PDF、整个 Workspace、Zotero 数据或 API Key。

自定义 endpoint 和 relay 会接收你发送给它们的内容。远程自定义 endpoint 必须使用 HTTPS；本机兼容服务使用明确的 localhost 路径。

## 8. Exa Search

Exa 不是 AI 聊天。它是独立的论文、预印本和研究网页搜索与正文抓取服务。

你可以从这些位置启动 Exa：

- 顶栏“工具 → Exa 文献检索”；
- 选中文字；
- 已保存 Evidence；
- 批注面板中的 Exa 区域。

搜索选项包括学术优先或全网范围、年份、语言偏好和结果数量。Exa highlights 是 Exa 返回的来源片段，不是 AI 总结。

抓取可读 Markdown 正文会产生第二次 Exa 请求。当前版本中，Exa 结果和抓取正文只在当前窗口暂存，除非未来版本增加显式保存能力。

Exa 结果不会自动发送给 AI。

## 9. Zotero

Knowex 可以通过 Zotero Desktop 的本地连接读取已下载的 PDF 附件。使用前需要启动 Zotero Desktop，并在 Zotero 设置中允许本机其他应用通信。

在你选择对应选项时，Knowex 可以把 Zotero metadata、notes 和 annotations 导入 Workspace。Zotero 文件会尽量按 collection 层级显示。

Zotero 本地连接是只读的。Knowex 不会直接修改 `zotero.sqlite`。

可选的 Zotero Web API 回写是另一套能力。它需要 Zotero 用户 ID 和具备写权限的专用 Web API Key。只有你明确选择导出并确认后，Knowex 才会写回。

## 10. Memory

Memory 是可选能力，默认关闭。它用于长期保存你希望 Knowex 跨文档召回的事实和偏好。

启用后，你可以对 Evidence 使用 Remember 保存重要知识。Memory Center 可以查看、搜索、纠正、忘记、永久删除、重建派生索引和检查活动记录。

Memory facts 保存在本地 Markdown 中。搜索索引是辅助数据，可以从 Markdown 重建。

AI Memory injection 是独立设置。启用后，被召回的 Memory 可能作为有边界的上下文加入 AI 请求。当前 Evidence 仍然是最重要的上下文。

后台 Memory 提取也是独立设置，并且默认关闭。如果你启用它，符合条件的已保存内容只会发送给你选择的提取用 AI 连接。

## 11. Video

Video 模式支持 Bilibili、YouTube 和本地视频。可以保存时间点、ROI、截图及问答笔记。Bilibili 使用官方播放器，记笔记前请填写当前秒数；本地文件从“打开本地视频”选择，留在原位置。不会实时翻译。

截图笔记和视频上下文中的“识别图片文字（OCR）”可选择已有的图像 API。识别后校对文字，再追加到笔记或用作视频提问依据；原笔记和当前聊天连接保持不变。只有主动识别或在提问中明确附带时，当前图片才发送到所选 API。

## 12. 隐私与安全

Knowex 是本地优先的：

- 本地阅读和笔记不需要云服务；
- 源 PDF 不会被修改；
- API 凭据通过应用的安全凭据流程保存，不会回显到渲染界面；
- AI、Exa、Zotero 凭据互相独立；
- Memory 默认关闭；
- 后台 Memory 提取默认关闭；
- 不会自动上传整篇文档。

云端服务只会收到你明确发起的请求：AI 问答、Exa 搜索或正文抓取、以及确认后的 Zotero Web API 回写。

## 13. 当前限制

当前版本仍有限制：

- 不会自动把整篇文档上传给 AI；
- 没有自动云端知识库或多人协作同步；
- 没有面向所有 PDF 页面的一般 OCR 工作流；
- 不支持 EPUB 阅读；
- 尚未完整支持原生 PDF 批注写回；
- 不直接写入 Zotero 数据库；
- Exa 结果不会持久保存，也不会自动由 AI 总结；
- 图片理解取决于当前 AI 模型是否通过图片能力检查。

## 14. 常见问题

如果 AI 不能看图片，请对当前连接运行图片能力检查，并确认模型支持图片输入。

如果 Exa 没有结果，请检查 API Key、放宽筛选条件、尝试英文术语，或从学术优先切换到全网范围。

如果 Zotero 没有文献，请启动 Zotero Desktop、允许本机应用访问，并确认 PDF 附件已经下载。

如果 Memory 没有召回预期内容，请确认 Memory 已启用，打开 Memory Center 检查事实，并在需要时重建派生索引。

如需查看本地数据位置，请从应用工具中打开本地文件路径。

如需重新打开新手引导，请使用 Settings -> Help -> Show Getting Started，或 Help -> Getting Started。

## 15. Tips 与快捷键

- 打开文件：`Ctrl+O`
- 从 Zotero 打开：`Ctrl+Shift+O`
- 显示或隐藏文献面板：`Ctrl+Shift+L`
- 显示或隐藏批注面板：`Ctrl+Shift+R`
- 框选区域：`Ctrl+Shift+S`
- 文字高亮：`Ctrl+Shift+H`
- 添加页面标签：`Ctrl+Shift+N`
- Memory Center：`Ctrl+Shift+M`
- Settings：`Ctrl+,`
- 上一页 / 下一页：`Alt+Left` / `Alt+Right`

把 Evidence 当作工作单位。先保存最小但有用的观点、图表、段落或时间点，再决定它需要笔记、AI 解释、Exa 搜索还是 Memory。
