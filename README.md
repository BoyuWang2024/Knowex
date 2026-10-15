# Knowex

Knowex 是一款面向科研阅读的 Windows 优先、本地优先桌面应用。它可以阅读 PDF 和静态转换后的 PPT/PPTX，将页面中的关键证据保存为截图、文字批注、页面标签和 Markdown 笔记，并支持围绕当前证据进行可选的 AI 问答与 Exa 学术检索。

Knowex 聚焦一条明确的研究阅读流程：

> 阅读文献 → 标记页面证据 → 记录理解与问题 → 可选地询问 AI 或检索来源 → 保存为可迁移的本地记录

Knowex 不替代 Zotero，不自动上传整篇文档，也不构建云端知识库或 RAG 系统。可按需通过已配置的图像 API 识别截图文字。源文档不会因批注而被修改，工作区中的 Markdown 和 PNG 文件才是用户可直接管理、备份与迁移的阅读成果。

## 核心亮点

### 继续上次阅读

文献以多个标签打开，切换时分别恢复页码、缩放、工作区视图及选中笔记；下次启动恢复该工作区的标签列表和当前文献。自动适应宽度/高度或手动缩放模式也按文献分别保存。切换前会等待当前笔记草稿保存，未发送的问答草稿在本次应用会话中保留，系统截图附件按文献隔离。关闭标签保留文献及笔记，关闭全部标签后重启不会重新打开旧文献。标签上使用左右方向键或 Home/End 选择，Delete 关闭；Ctrl+Tab / Ctrl+Shift+Tab 切换，Ctrl+W 关闭当前标签，Ctrl+Shift+W 关闭窗口。记录损坏、文档已移除或无法打开时保留手动打开入口；损坏 PDF 显示可重试提示，重试会重新读取文件。

在资料库点击“添加文件夹”可同时选择多个本地目录，逐层浏览子目录里的 PDF/PPT/PPTX；重复添加不会产生重复入口，打开文件复用原文献和笔记。文件夹入口按工作区保存；移除入口不移动或删除任何文件。“刷新文件夹”重新读取目录。每层最多显示 1000 项，较深目录可直接作为根文件夹添加；不跟随目录树中的符号链接或联接点。PPT/PPTX 仍需要可用的 LibreOffice 转换环境。

这些是本机界面记录，不包含密钥或笔记正文，不随工作区目录迁移到其他电脑。当前恢复到页级位置；尚不恢复页内精确滚动位置、独立窗口、未发送的问题或视频会话。已保存笔记和对话仍使用原有工作区存储。

### 原文对照与可追溯问答

笔记首页用于检索和编辑笔记；问答首页显示当前文档的最近对话，可选择截图或批注进入问答。选定证据后直接显示对应聊天，返回时回到对话列表。问答历史仍保存在对应笔记中，打开页面不会自动请求 AI。

资料库固定在最左侧，可收起为图标栏；拖动右边缘调整宽度，聚焦边缘后可用左右方向键调整，双击或 Home 恢复默认宽度。本机记住展开状态与栏宽，收起不会清空列表或输入。顶部统一放置“文件、窗口、工具、帮助”四类菜单与阅读、笔记、问答和检索视图；不再重复显示系统菜单行。上一页/下一页在窗口菜单，原有 Alt+左右方向键保留；Exa 检索在工具菜单，Zotero 打开和笔记导出在文件菜单。笔记、问答及检索默认与原文同屏对照；选中笔记同步定位原文页。拖动中间边框调整栏宽，聚焦边框后使用左右方向键调整，双击或 Home 恢复默认比例；窄窗口自动上下排列。“专注研究”可临时收起原文。笔记、问答、检索可通过“独立窗口”打开，也可将对应标签拖出主窗口；合并窗口保留当前编辑草稿。当前支持一个研究子窗口，文档阅读留在主窗口。

用户消息和 AI 回答均在本地渲染 Markdown、表格和公式，兼容 `$...$`、`$$...$$`、`\(...\)` 与 `\[...\]`；代码示例保持原样。用户消息靠右，回答独立展开，引用使用可展开卡片；引用追问时输入区分开显示引用和新问题。“复制 Markdown”和摘录保存使用原始 Markdown，显示排版不改写原文。“更多”中可查看 Markdown 原文及分支操作。“AI 整理（额外调用）”由用户主动触发，另存阅读版，不覆盖原文；数字变化会拒绝采用整理结果，但这不等于自动核实所有事实。选文追问、编辑问题和重新生成可建立分支，旧轮次保留。每轮新问答记录当时的证据、批注快照、连接名称和历史消息 ID；旧记录没有的依据不会补造。笔记标题、内容和标签修改保留修订记录。

当前模型上下文最多使用所选分支最近 20 轮完整问答，失败或中断轮次不会进入模型上下文；保存记录的上限为每条批注或视频 1000 条消息。视频问答记录也会写入本地索引，并在重新打开视频后恢复。问答历史与分支以工作区 JSON 为权威，文档 Markdown 同步保留原始回答、阅读版和追溯元数据。未发送的输入草稿只在当前视图与拆窗/合并过程中保留，不承诺退出程序后恢复。

界面默认保留操作入口、必要状态和错误提示，省略重复说明及笔记内部编号；笔记卡片显示标题、页码和内容摘要。配置状态、保存记录和数据发送说明仍保留。

### 笔记检索、截图预览与标签建议

在笔记面板中搜索当前文档的笔记标题、批注、标签和原文选中文本；多个词同时匹配，推荐栏按已有标签的出现频率排序。截图保存后，页面保留小相机入口，不再用整块边框覆盖原文。点击入口或用 Tab 聚焦后按 Enter/空格，即可打开对应笔记。返回原文后可再次打开同一条笔记，无需先切换选中项。笔记中的截图证据可双击或点击“放大截图”查看，支持缩放、滚动、双击切换倍率及 Esc 关闭。

点击“AI 推荐标签”会将当前标题、批注和原文证据（截图记录包含截图）发送给当前 AI 连接。按钮显示生成中状态，完成后直接展示建议标签，失败时就近提示；建议以中文为主，参考论文结构及具体主题，仅在点击采纳后加入标签并沿用笔记自动保存。原有标签不会被替换。此功能需要已配置可用的 AI 连接，可能产生调用费用；不会后台自动生成，也不会加入问答历史。搜索和频率统计在本地进行，目前范围为当前文档。

### 页面证据与笔记绑定

每条记录都会保留文档、页码或幻灯片、页面位置和批注内容，减少笔记脱离上下文的问题。支持：

- 框选页面区域并保存原始 PNG；
- 选中文字后创建高亮或下划线；
- 在页面任意位置放置页面标签；
- 编辑标题、批注、颜色和标签；
- 将针对当前证据的 AI 对话写入同一份 Markdown 记录；
- 在启用 Memory 后，把当前批注明确保存为本地 Memory fact。

批注坐标采用页面归一化数据。改变缩放比例、渲染分辨率或阅读模式时，批注锚点仍能保持稳定。

尚未保存的截图选区也采用页面坐标：打开笔记栏、调整栏宽或改变缩放后，仍框住原来的内容。按 Esc 或取消清除草稿，下一次框选从空选区开始。保存/取消操作与证据快捷操作分行排列，避免互相遮挡。

### 本地优先、格式开放

- Markdown 笔记可直接阅读、编辑、版本管理或导入其他工具；
- 截图以独立 PNG 文件保存，并通过相对路径嵌入 Markdown；
- JSON 索引管理文档、批注和回收站状态；
- 工作区可以直接复制、备份和迁移；
- 索引和笔记采用临时文件加原子替换，降低写入中断造成损坏的风险。
- 当前整合分支已经包含 Memory 与 Video 的基础整合：Memory facts 以 Markdown 为权威来源，PGLite 只作为可删除、可重建的派生索引；AI 可选注入和后台提取后端已经接入。顶部工作模式可在文档与视频之间切换，Memory Center 作为跨模式入口提供检索、实体、综合、回填、活动和诊断能力。

记忆中心的“搜索”页可在详情中修正事实、调整重要性或忘记事实。忘记保留记录并停止召回；永久删除需要输入 `DELETE` 确认。操作使用应用内表单，错误就近显示，保存失败时保留输入。Markdown 已保存而派生索引失败时，会提示索引待协调；检索会按当前范围与关键词回退读取本地 Markdown，引用继续对应实际采用的事实。

设置与记忆中心支持 Tab 焦点循环和 Esc 关闭，关闭后焦点回到原入口。首次启动尚未选择工作区时，文档和视频列表均显示空状态。

深色界面使用配套的面板、输入框、状态文字和提示颜色；AI、Exa、Zotero、记忆与帮助设置不再保留固定白色卡片。阅读器页码控件、截图笔记编辑区和视频记录面板也跟随界面主题。PDF 原页的深浅由阅读外观独立控制，证据图片保留原始像素；文字高亮保留所选颜色并使用清晰文字色。

### AI 只处理用户明确提交的证据

文字问答可以发送选中文字、页码、个人批注、当前问题和当前批注的对话历史。截图问答还可以发送当前截图以及用户明确附加的 PNG 图片。

Knowex 不会自动发送整篇 PDF、其他工作区文件、Zotero 数据库或 API Key。模型列表读取、文本能力测试和图片能力测试彼此独立，不会在后台自动试探所有候选模型。

当前支持的 AI 连接包括：

- OpenAI Responses API；
- Anthropic Messages API；
- DeepSeek、Kimi、MiniMax、GLM/智谱等 OpenAI Chat Completions 兼容接口；
- 自定义 OpenAI-compatible 接口；
- 本地 Codex CLI；
- 本地 Claude Code CLI。

云端 API Key 由 Electron `safeStorage` 在主进程中加密保存。本地 CLI 的登录状态由对应工具自行管理，Knowex 不读取、复制或保存 CLI Token。

设置界面只显示连接名称、模型、已配置状态、配置更新时间和脱敏测试结果，不回显 API Key。时间与测试记录用于帮助用户确认配置是否真正留存，不包含密钥或完整服务商响应。

### Zotero 作为文献入口

Knowex 通过 Zotero Desktop Local API 读取已下载的 PDF 附件，并保留 Zotero 的集合层级。打开附件时可以选择：

- 导入 Zotero 中已有的笔记和 PDF 批注；
- 将 Knowex 批注导出为 Zotero 条目下的一个子笔记。

Local API 仅用于读取。导出是需要用户明确确认的独立写操作，通过 Zotero Web API 完成，并需要用户 ID 和具有个人库写权限的专用 API Key。Knowex 不直接访问 `zotero.sqlite`。

### 独立的 Exa 学术检索

Exa 是与 AI 连接注册表分离的网页检索模块，默认使用学术优先模式：

- 优先检索论文、预印本和学术出版物；
- 选中文字或框选区域后，可从证据快捷栏直接进入 Exa、AI、翻译或复制；
- 已有批注中的个人学习笔记、Exa 检索和 AI 问答按主区域视图切换；
- 已有批注可通过显式 **记住这条** 动作写入本地 Markdown Memory；
- Exa 支持起止年份、文献语言偏好和结果数量筛选；
- 返回 5、8 或 10 条结果，并把查询相关 highlights 独立显示为“原文引用”；
- 可以使用系统浏览器打开原文；
- 可以按需抓取适合阅读的 Markdown 正文。

Exa 只会在用户确认搜索、抓取正文或测试连接时发送请求，不会因右键、展开面板或输入文字而自动搜索。语言筛选是语义偏好而非严格过滤；检索结果和抓取正文只在当前窗口暂存，不写入工作区，也不会自动发送给 AI 总结。

### Video 模式

Video 模式支持 Bilibili、YouTube 和本地视频的局部证据记录，不提供实时翻译：

- 从资料库打开完整 Bilibili BV/av 视频链接或 YouTube 链接，Bilibili 分 P 独立保存；
- 使用“打开本地视频”选择 MP4、WebM、M4V、MOV、OGV 或 MKV 文件。文件留在原位置，通过只读媒体通道播放，支持进度定位；实际编码仍须 Chromium 支持，建议 MP4/H.264 或 WebM；
- 保存最近打开的视频、播放时间点和 ROI 区域；
- 读取当前时间点附近的字幕窗口；
- 显式截取当前画面作为 Video Ask 的可选图片证据；
- 将 Video Ask 的问题、回答、状态和用户理解投影到 `notes/videos/` 的 Markdown 中。

播放器只允许 YouTube 和 Bilibili 的官方嵌入地址；YouTube 消息同时校验来源域和窗口，并附带桌面应用标识。本地文件不上传，移动或删除后需重新选择。Bilibili 使用内嵌播放器控制播放，记录前手工填写秒数；平台未公开稳定的进度事件接口，因此不假报自动同步。在线播放取决于网络、账号、地区及视频本身的嵌入权限；可使用“源网站”打开原页面。

截图会先隐藏 ROI 与本地播放控件；画面绑定截取时的时间点，继续播放不会改变该图片的问答定位。截图仅在提问时明确附带或主动点击 OCR 识别时发送给所选 API。真实 Electron 测试已覆盖本地播放、定位、干净截图、重开位置及深色英文最小窗口；公开演示视频的 YouTube 和 Bilibili 实际播放均已验证，不保证所有视频、网络和账号环境都能播放。

### 图像文字识别（OCR）

在截图笔记中展开“识别图片文字（OCR）”，或在视频截帧后从问答进入“识别画面文字”。选择已保存、声明支持图像的 API，点击“识别文字”。结果可以编辑校对，再追加到已有笔记，或用作视频提问依据。追加会保留原笔记；视频问题、回答、已采用的 OCR 与显式附带图片一同写入视频记录和 Markdown。

OCR 使用现有 AI 连接配置、密钥、图像大小限制和停止/超时机制，不要求重新填写 API Key，也不会切换当前聊天连接。Codex CLI 等仅文本连接不出现在 OCR 列表。只发送当前选中的一张图片，不扫描整篇文档、不启用自动后台识别。文字识别可能有误，使用前应校对；目前没有本地离线识别引擎或整篇批量 OCR。测试使用真实 UI/IPC/HTTP 与合成响应验证流程和保存，不代表已验证任一云模型的识别准确率。

视频 Markdown 只更新 `KNOWEX:VIDEO` 区段，区段外的手写内容会保留。若回答与图片已保存、Markdown 因文件占用等原因同步失败，界面会提示；解除占用后重新打开视频可重试同步，不需重新请求 AI。视频问答绑定发起时的工作区，期间切换目录不会把回答写入另一个工作区。

## 基本功能

### 文档阅读

- 使用 PDF.js 阅读 PDF；
- 打开 PDF、PPT 和 PPTX；
- PPT/PPTX 通过本机 LibreOffice 转换为 PDF 后阅读；
- 分页阅读与连续滚动；
- `Ctrl + 鼠标滚轮` 或触控板捏合缩放；
- 实际大小、适应宽度、适应高度；
- 横向或纵向分栏阅读；
- 原色、米色和深色页面主题；
- 缩略图、PDF 目录、批注列表和全文模糊搜索；
- 当前页朗读或从选中文字开始朗读；
- 阅读器右键菜单及常用键盘操作。

### 批注与证据记录

- 框选截图，并在保存前确认或取消；
- 八种颜色的文字高亮和下划线；
- 支持连续标注的锁定工具模式；
- 页面任意位置的页面标签；
- 标题、正文批注、颜色和标签编辑；
- 切换批注或关闭编辑器时自动保存草稿；
- 删除后保留 30 天的批注回收站；
- 恢复、永久删除和到期自动清理；
- 批注变化后自动更新对应 Markdown；
- 可配置全局页面框选快捷键和退出时临时文件清理。

### 文献库与检索

- 本地最近文档列表；
- Zotero PDF 附件读取和集合树展示；
- Zotero 元数据、笔记和批注导入；
- 经确认后向 Zotero 写入一个可持续更新的子笔记；
- 证据快捷栏，以及批注对应的个人笔记、Exa 检索、AI 问答和显式 Memory 记录动作。

### 首次引导与界面

- 五步引导依次介绍本地阅读、选择工作区、文件夹与文献证据、可选服务和开始使用；支持键盘焦点循环与 Esc 关闭，保存失败时保留当前步骤并提示重试；
- Zotero、AI 和 Exa 等可选能力延后到用户第一次使用对应功能时配置；
- 可从 **帮助 → 新手使用指南** 再次打开引导；**帮助 → 用户指南** 包含双语操作、Codex CLI、OCR、视频、记忆范围与备份说明。“关于 Knowex”的菜单与设置入口使用同一份本地化说明；
- 顶部合并文件、窗口、工具、帮助与工作视图导航；框选区域在阅读视图显示，Zotero 打开及导出位于文件菜单，Exa 位于工具菜单；
- 阅读主题、分页/连续模式和横向/纵向分屏统一收纳在阅读外观菜单中，常用的缩放与批注工具保持直接可用；
- 选中文字或框选证据后，复制、Exa、AI 和翻译使用同一组快捷操作，并进入对应研究视图；
- 阅读器和批注记录提供适合对象的右键快捷操作，删除等关键动作仍保留可见入口；
- 设置按“通用、外观、AI 连接、Exa 搜索、记忆、Zotero”分类显示，保留原有配置和未提交草稿；
- API 凭据保存后会显示已配置状态和上次更新时间；AI 与 Exa 还会保留最近一次脱敏连接测试记录；
- **设置 → 外观** 可选择浅色或深色主题，分别设置界面字体和笔记/AI 正文字体。正文配色可跟随主题或自定义；旧版自定义颜色升级后保留。支持配色预设和局部预览，保存后应用并保留到下次启动；
- 内置 Noto Sans SC、Noto Serif SC 和 Inter，离线使用无需安装系统字体；主色与白色按钮文字、正文与背景均要求至少 4.5:1 对比度，PDF 原页和批注标记颜色不随外观设置改变；
- 支持中文和英文界面；
- 可调整栏宽的原文对照布局与按需打开、可合并的研究窗口；
- 可查看工作区、Markdown、临时目录和当前笔记的本地路径。

## 首次配置与启动

### 必需环境

- Windows 10 或更高版本；
- Node.js 22 或更高版本；
- npm；
- 首次安装依赖时可访问 npm 软件源的网络连接。

LibreOffice、Zotero、AI 和 Exa 都是可选功能，不需要在第一次启动前全部配置。

### 代码命令：首次配置

在项目根目录打开 PowerShell：

```powershell
npm run setup
npm run dev
```

`npm run setup` 会检查 Node.js，安装或增量更新依赖，检查并修复 Electron 运行时，然后报告 LibreOffice、Zotero、Codex CLI 和 Claude Code CLI 等可选集成的状态。

以后需要重新诊断环境时运行：

```powershell
npm run doctor
```

诊断结果中：

- `[OK]` 表示功能可用；
- `[--]` 表示可选功能尚未配置；
- `[!!]` 表示存在会阻止开发版启动的问题。

诊断命令不会安装外部软件、修改应用设置或发送真实 AI 请求。

### 应用内首次设置

1. 首次启动时点击 **选择工作区**，指定一个专门保存 Knowex 数据的文件夹；未完成该步骤前，界面不会引导用户执行必然失败的打开操作。
2. 完成五步引导；Zotero、AI、Exa 和记忆均可稍后配置，已有用户不会因文案更新被强制重新引导。
3. 使用 **打开文件** 打开一个普通 PDF。
4. 创建一条截图或文字批注。
5. 确认工作区中已经生成 Markdown，以及对应的 PNG 截图。
6. 根据实际需要再配置 LibreOffice、Zotero、AI 或 Exa。

不建议将源码目录、系统目录、Zotero 数据目录或临时下载目录设为工作区。源码依赖和用户数据具有不同的生命周期，应分开存放。

### 可选功能配置

| 功能 | 额外准备 | 未配置时的影响 |
| --- | --- | --- |
| PDF 阅读与本地批注 | 无 | 核心功能可正常使用 |
| PPT/PPTX | 安装 LibreOffice，并能在默认目录或 `PATH` 中找到 `soffice.exe` | 无法导入演示文稿 |
| Zotero 读取 | 运行 Zotero Desktop，并开启 Local API | 无法从 Zotero 选择附件 |
| Zotero 写回 | Zotero 用户 ID 和具有个人库写权限的 Web API Key | 仍可只读导入，但不能导出子笔记 |
| 云端 AI | 对应服务商的 API Key、可用模型和网络 | 无法进行 AI 问答，不影响本地阅读 |
| 本地 AI | 已安装并登录的 Codex CLI 或 Claude Code CLI，且可选择直接 `.exe` | 无法使用本地 CLI 问答 |
| Exa | Exa API Key 和可用额度 | 无法进行学术网页检索和正文抓取 |
| Memory | 在设置中显式启用本地 Markdown 记忆；后台提取还需要选择已配置 AI 连接 | 未启用时不会写入或注入 Memory facts |
| Video | Bilibili / YouTube 可嵌入视频或本地视频；Video Ask 需要已配置 AI 连接 | 可打开/记录视频，但无法进行 AI 提问 |

## 使用流程

1. 选择本地工作区，打开空文件夹或已有 Knowex 工作区。
2. 使用 **打开文件** 打开 PDF、PPT 或 PPTX；也可以从 **研究 → 从 Zotero 打开** 选择附件。
3. 使用 **框选区域** 保存页面截图，或选择 PDF 文字创建高亮和下划线。
4. 选中文字或完成框选后，可以直接选择 **复制、用 Exa 检索、询问 AI、翻译**；Knowex 会先保存证据，再打开右侧对应模块。
5. 在右侧批注中按需展开 **个人学习笔记、Exa 文献检索、AI 问答与翻译**，不需要在多个独立窗口之间重复搬运上下文。
6. 在个人学习笔记中填写标题、批注、颜色和标签；AI 对话会保存到同一条 Markdown 记录。启用 Memory 后，也可以对当前批注执行 **记住这条**，把该证据写入本地 Memory fact。
7. 可选：在 **设置 → Exa 搜索** 中保存 Exa Key，再从“研究”菜单或当前证据进入检索。
8. 可选：切换到 **视频** 模式，打开 Bilibili / YouTube 链接或本地视频，保存时间点、ROI、字幕上下文和显式截取的画面证据。
9. 可选：在 **设置 → 记忆** 中开启本地 Memory，再通过顶部记忆入口查看、搜索、综合、回填或诊断 Memory facts。

缩放时使用 `Ctrl + 鼠标滚轮` 或触控板捏合。普通滚轮和触控板滚动保留给连续阅读。

常用键盘操作包括：

- `H`：进入或退出高亮锁定模式；
- `U`：进入或退出下划线锁定模式；
- `Page Up` / `Page Down`：翻页；
- `Esc`：退出当前工具或停止朗读。

## 外部集成

### Zotero

1. 启动 Zotero Desktop 并保持运行。
2. 打开 **编辑 → 设置 → 高级**。
3. 开启 **允许本机其他应用程序与 Zotero 通信**。
4. 返回 Knowex，选择 **Zotero → 重新检测**。

Knowex 通过 `http://localhost:23119/api/` 检查 Zotero Local API。`403 Forbidden` 通常表示尚未开启本机通信。

开启自动刷新后，Knowex 在应用可见时每 20 秒检查一次 Local API。打开附件会把 PDF 副本放入 Knowex 工作区，并在对应的 Zotero 集合路径下生成 Markdown。该过程不会修改 Zotero Connector，也不会直接写入 Zotero 数据库。

### AI 连接

建议按照以下顺序配置：

1. 选择提供商、协议、区域、接口地址和模型。
2. 保存连接。
3. 执行文本能力测试。
4. 需要截图问答时，再执行独立的图片能力测试。
5. 在某条截图或文字批注中提问。

使用 Codex CLI 时，在“本机工具检测”中添加检测到的独立 CLI，或填写直接可运行的 `.exe` 路径；模型可留空以沿用 CLI 配置。先在终端完成 CLI 登录，再在 Knowex 中测试并保存连接，最后点击“设为当前”。Knowex 复用 CLI 自身的登录，不要求另填 API Key。文本和中文 JSON 回答均保留原始内容，可用于记忆提取；截图仍需要支持图片的连接。支持 `--ephemeral` 的 Codex 版本会采用临时会话模式，问答历史由 Knowex 保存。

设置窗口内切换分区会保留 AI、Exa 和记忆的未保存草稿；关闭窗口后，未保存内容会清除。可选的本机工具检测不会阻塞云端连接编辑。记忆提取的关闭和暂停不依赖服务可用性，原有来源选项会保留，恢复运行时再检查所选服务。

远程自定义接口必须使用 HTTPS；只有明确的本地兼容服务可以使用 localhost HTTP。不要把 API Key 写入 URL 查询参数，也不要将不可信的中转地址当作官方提供商地址。

### Exa 学术搜索

1. 在 Exa Dashboard 创建 API Key。
2. 打开 **设置 → Exa 搜索**。
3. 保存 API Key。
4. 可选：执行连接测试。该测试会进行一次真实搜索，可能消耗 Exa 用量。
5. 使用顶部 **研究 → Exa 学术检索**，或从当前文字/截图证据的快捷操作进入检索。

选中 PDF 文字后，浮动快捷栏和右键菜单都会提供 Exa、AI、翻译和复制。框选页面区域后也会出现同组快捷操作；选择 Exa、AI 或翻译时，Knowex 会先保存当前证据并打开右侧批注中的对应折叠区。已有批注可以直接展开“Exa 文献检索”，输入研究问题并按 Enter 搜索；年份、语言偏好和结果数量位于“详细筛选”。

详细说明见 [docs/EXA_SEARCH.zh-CN.md](docs/EXA_SEARCH.zh-CN.md)。

## 数据目录

### 数据结构：Knowex 工作区

```text
Workspace/
├─ assets/regions/YYYY-MM-DD/<asset-id>.png
├─ assets/video-captures/<video-id>/YYYY-MM-DD/<capture-id>.png
├─ memory/workspace.md
├─ notes/<document-id>.md
├─ notes/videos/<video-id>.md
├─ notes/Zotero/<collection path>/<document-id>.md
└─ .knowex/
   ├─ index.json
   ├─ imports/*.pdf
   └─ tmp/
```

- `notes/`：面向用户的 Markdown 笔记；
- `memory/workspace.md`：工作区级 Memory facts 的 canonical Markdown；文档级 facts 会写入对应文档 Markdown 的独立 managed fence；
- `assets/regions/`：截图证据；
- `assets/video-captures/`：Video Ask 显式截图证据，经过 `.knowex/tmp` 原子暂存后写入；
- `notes/videos/`：Video knowledge 的 Markdown 投影，使用独立 `KNOWEX:VIDEO` managed section；
- `.knowex/index.json`：可重建的本地索引、稳定 `workspaceId` 和回收站元数据；
- `.knowex/imports/`：从 Zotero 导入的 PDF 副本，以及演示文稿的转换结果；
- `.knowex/tmp/`：截图等临时文件的原子写入暂存区。

同一工作区的初始化、旧索引迁移与文档/批注/视频读写共用文件队列。并发打开或保存时保持一个稳定工作区身份，排队操作继续写回其开始时的工作区。

Exa Key 不保存在工作区中。它使用 `safeStorage` 加密后单独写入 Electron 应用配置目录下的 `exa.json`。

Memory 的全局 `brainId`、设置和派生 PGLite 索引保存在 Electron 应用配置目录下。PGLite 数据库不是可迁移事实来源，删除后应能从 Markdown facts 重建。

记忆列表、编辑、实体和 AI 召回只访问个人记忆与当前工作区；切换项目不会混入上一个工作区的事实。个人偏好可跨项目保留。同一句话在不同工作区、文档或证据区域分别保存，同一来源的重复请求在写入时去重。停用后不再新增事实，仍可查看、修正、忘记或删除已有记录。重启后直接提问也会发现 Markdown 记忆，无需先打开记忆中心；派生索引为空时使用 Markdown 回退召回。

后台 Memory 提取队列同样使用 Electron 应用配置目录下的派生 PGLite 数据库。队列只保存工作区、文档、批注、prompt 版本、状态和内容哈希等定位信息，不保存正文、AI prompt 或服务商返回内容。

后台提取使用“设置 → 记忆”指定的连接，与当前聊天连接独立；批注和已保存对话按各自内容提取。暂停会取消进行中的提取，迟到的结果不会继续写入；恢复时会处理当前工作区的排队任务。检索索引与任务队列共用受控数据库连接，删除检索索引会保留任务队列。旧版队列会自动补齐工作区隔离信息，保留状态与重试次数。

记忆中心的“活动”可查看任务状态和尝试次数。自动失败最多尝试三次；手动重试为失败、阻塞、终止或已取消的任务重置次数并唤醒队列，仍遵守当前工作区和提取暂停设置。运行中、排队中和已成功任务不能重复重试。“清空”只删除已结束的活动记录，不删除已保存的记忆。

“回填”先预览已保存的来源，再明确开始。预览绑定工作区、提取连接和来源开关；改变这些设置后需重新预览，预览后修改或删除的笔记不会按旧授权发送。已有相同任务会跳过，不重复调用服务。每批任务独立保存，暂停、继续和取消只控制本批任务，普通笔记提取不受影响；重新打开面板或应用可恢复批次状态。暂停/取消会中止正在处理的请求，保留已写入的事实；全局提取仍暂停时不能继续回填。活动里的手动重试作为独立任务重新执行，依然遵守全局设置。

自动候选按工作区、文献、批注和事实类型去重，保留不同证据来源；同一批注可以继续补充不同事实。同一次响应中的重复候选只保存一次，同一来源已忘记的相同事实不会被自动重新加入。没有值得记住的候选会正常结束，不触发失败重试。提取请求遵守连接的超时设置，并包含准备连接的时间；暂停、取消或超时后的迟到结果不会继续保存。

文献中的本地 CLI 问答支持在准备证据期间立即停止。请求从点击发送时开始计时，窗口关闭或应用退出会取消尚未完成的准备，迟到结果不会再启动本地工具。停止后保留本轮问题与依据，可继续发起下一轮问答。

永久删除记忆会同步清除对应的派生实体和证据片段；删除文件中的最后一条事实也会写入空索引。其他文献或同文件中的记录会保留，Markdown 仍是保存和恢复的依据。

“记忆 → 诊断 → 重建”按个人和当前工作区整体更新检索索引，清除已删除文件的过期检索记录；遇到损坏内容或冲突时保留原索引，显示原因，修复来源后可重试。重建不改写 Markdown，不清空提取任务，也不影响其他工作区。诊断读取失败可重试，底部刷新会重新读取报告；内容独立滚动，标题、导航和关闭入口始终可见。

删除已选提取连接会同时清除记忆中的服务引用并暂停后台提取，保留原有来源选择和已保存事实。各设置分区与 AI 连接、加密密钥的更新按同一配置文件排队写入，避免并发保存相互覆盖；首次读取也共用该队列，保持记忆身份一致。连接配置改变后，旧请求迟到的测试结果不会覆盖新配置的诊断状态。

已用本机 Codex CLI 实测合成中文对话的后台提取、Markdown 保存、召回与服务重开恢复；真实服务测试使用独立临时工作区，不读取已有个人笔记。

## 注意事项

### 数据与隐私

- Knowex 不修改源 PDF，也不会把批注写回 PDF 内嵌注释；
- 截图可能包含敏感研究内容，备份或同步工作区时应按同等敏感级别处理；
- API Key 虽由系统安全存储保护，但无法防御同一用户权限下的恶意进程；
- 自定义 AI 中转服务可以看到发送给它的 Key、批注、问题和图片；
- Exa 会收到用户主动提交的研究问题、当前文字证据、筛选条件或来源 URL；框选图片本身不会发送给 Exa；
- Exa 抓取内容当前只在窗口中暂存，不写入工作区，也不发送给 AI；
- Memory 默认关闭；启用后 facts 写入本地 Markdown，后台提取和 AI 注入仍需分别开启；
- Video 模式只接受经过校验的 Bilibili / YouTube 链接或文件选择器注册的本地视频；嵌入播放器消息受 origin/source 校验，截图只有在用户明确附带 Video Ask 时才会发给 AI；
- `.knowex/tmp/` 是临时目录，不应作为长期备份来源；
- 永久删除或 30 天到期清理会同时删除关联截图。

### 外部依赖

- PPT/PPTX 转换依赖 LibreOffice；
- Zotero 集成依赖 Zotero Desktop 正在运行并允许本机通信；
- 云端 AI 依赖账户权限、余额、区域、模型和服务商状态；
- AI 的“已配置”仅表示本地设置完整，不代表接口一定可用；
- 启用 Memory AI 注入后，相关 Memory facts 会作为独立、带边界的非可信上下文发送给当前 AI 连接；当前页面证据仍优先于 Memory；
- 后台 Memory 提取默认关闭，只有在 Memory、后台提取、具体来源开关均启用且选择了提取用 AI 连接时才会排队请求；
- Exa 搜索、连接测试和正文抓取都可能消耗 Exa 用量；
- Windows 本地 CLI 当前要求直接指向 `.exe`，`.cmd`、`.bat` 和 `.ps1` 启动脚本会被拒绝；
- 本地 CLI 当前按文本能力处理，不会自动接收截图图片。

### 当前产品边界

当前版本明确不包含：

- 本地离线 OCR 和整篇批量 OCR；
- 整篇文档自动上传；
- RAG、向量索引或云端知识库；
- 云端账号、协作或同步服务；
- 直接写入 Zotero 数据库；
- PDF 原生批注的完整导入、编辑和写回；
- Exa 结果持久化、自动 AI 总结、Deep Search、Agent、Monitors 或后台搜索；
- EPUB、网页存档、自由绘图、可编辑文本框等完整阅读器兼容能力。

## 开发与构建

### 代码命令：检查、构建和打包

```powershell
npm run typecheck
npm run test
npm run build
npm run test:e2e
npm run package:win
```

`npm run test:e2e` 需要先完成构建，在隔离的配置目录和临时工作区中启动真实 Electron，检查首次启动、设置键盘导航和记忆编辑等流程。测试使用合成内容，不读取个人资料；截图及结果保存在 `test-results/electron/`，均不提交到 Git。新增或调整界面流程时应补充对应端到端回归。

### 代码命令：Codex CLI 真实连通性检查（按需运行）

```powershell
npm run test:codex-live
npm run build
npm run test:e2e:live
```

这两项检查不会在普通测试中自动运行；它们使用电脑已有的 Codex CLI 登录，发送少量合成问题并消耗相应账户用量。第一项验证实际生产适配器返回中文 JSON 和后台记忆提取。第二项在隔离 Electron 配置中验证添加、测试、设为当前，以及阅读器文字批注问答、完成状态、回答摘录、取消追问、Markdown 保存与重开恢复；该套还包含 Bilibili / YouTube 的实际在线播放检查。仅检查阅读器 Codex 流程时可运行 `npm run test:e2e:live -- codex-document.live.mjs`。测试不会读取或保存 CLI Token，也不会修改个人 Knowex 设置。真实服务不可用时应如实记录失败，不能用离线模拟结果替代。

预加载脚本运行于 Electron 沙箱中；其使用的 Zod 校验代码必须随 preload 一起打包，不能作为运行时外部依赖加载。修改预加载构建配置后，请停止开发进程并重新执行 `npm run dev`。

Windows 安装包输出到 `release/`。当前技术栈包括 Electron、React、TypeScript、Vite、PDF.js、Zod 和 Vitest。

安装版暂不包含在线自动更新器。升级安装版时，需要下载新安装包并覆盖安装；应用设置和单独选择的工作区会继续保留。

源码更新后，仅当 `package.json` 或 `package-lock.json` 变化时才需要重新执行 `npm run setup` 或 `npm install`。仅代码变化时可以直接执行 `npm run dev`。

### 离线字体与可选安装

Windows 安装包附带三款原版 TTF 字体及各自的 SIL OFL 1.1 许可证，字体共约 41.7 MiB。Knowex 直接加载内置文件，不请求在线字体服务，也不自动修改系统字体。选择 Inter 时，中文回退到内置 Noto Sans SC。

如需在其他软件中使用这些字体，可在 Knowex 安装目录下打开 `resources/app.asar.unpacked/out/renderer/fonts/`，双击所需 TTF 文件并选择“安装”。固定来源版本、原始下载路径和校验值见 [离线字体说明](src/renderer/public/fonts/README.md)。

外观设置兼容已有配置：旧配置自动补齐外观默认值；旧版调用未提供外观字段时保留现有外观。保存外观不会替换 AI、Zotero、Memory 或工作区设置。“重置外观草稿”只改当前外观草稿，点击保存才会应用。

## 代码框架

### 代码依赖方向

```text
React 功能界面
  -> 应用级 hooks
  -> 类型化 window.knowex API
  -> context-isolated preload bridge
  -> 经过信任检查和 Schema 校验的 IPC handlers
  -> 主进程服务与外部适配器
  -> 本地文件 / LibreOffice / Zotero API / AI endpoint / Exa API

共享领域模型与 IPC 契约
  -> 可被各层导入
  -> 不得依赖 React、Electron 或 Node.js API
```

渲染进程不能直接访问文件系统、凭据、Zotero、LibreOffice 或子进程。所有高权限能力都通过窄化、类型化并经过校验的 IPC 交给主进程。

### 代码目录结构

```text
Knowex/
├─ src/
│  ├─ main/
│  │  ├─ ai/             # AI 连接、Prompt、端点策略、云端与 CLI 适配器
│  │  ├─ assets/         # 截图资产和批注应用服务
│  │  ├─ clipboard/      # 系统剪贴板图片监听
│  │  ├─ document/       # 文档导入和 LibreOffice 演示文稿转换
│  │  ├─ exa/            # Exa 检索、正文抓取和独立加密设置
│  │  ├─ ipc/            # 按领域拆分的可信 IPC handlers
│  │  ├─ menu/           # 原生菜单与渲染器命令
│  │  ├─ memory/         # Memory Markdown canonical store、AI context、后台 extraction jobs、PGLite 派生索引、scope routing、rebuild 和 reconcile
│  │  ├─ notes/          # Markdown 投影
│  │  ├─ shortcuts/      # 全局截图快捷键生命周期
│  │  ├─ storage/        # 配置、凭据、工作区索引和维护
│  │  ├─ video/          # 多来源视频、只读本地媒体通道、字幕、截图、Markdown 和 AI 后端
│  │  └─ zotero/         # Local API、数据映射、导入和 Web API 导出
│  ├─ preload/           # 最小化 contextBridge，不承载业务逻辑
│  ├─ renderer/src/
│  │  ├─ app/            # 界面组合和应用级 hooks
│  │  ├─ components/     # 可复用布局、动作菜单和右键菜单
│  │  ├─ features/       # 阅读器、批注、证据工作流、截图、聊天、Exa、Memory、Video、文献库和设置
│  │  ├─ i18n/           # 中英文类型化词典和语言状态
│  │  └─ styles/         # 基础、外壳、阅读器、批注和对话框样式
│  ├─ renderer/public/fonts/ # 离线字体、许可证、来源与 SHA-256 清单；构建时复制，打包时保留可安装文件
│  └─ shared/
│     ├─ contracts/      # IPC 通道、Zod Schema 和公开 API
│     └─ domain/         # 文档、批注、工作区、设置、Zotero 和 Exa 实体
├─ scripts/
│  ├─ setup.mjs                     # 首次配置编排
│  ├─ check-environment.mjs         # 只读环境诊断
│  ├─ environment-utils.mjs         # 统一路径、命令与 npm 检测规则
│  └─ ensure-electron-runtime.mjs   # Electron 安装和注册修复
├─ docs/                  # 架构、开发、能力、安全和审计文档
├─ tests/e2e/             # 隔离配置的真实 Electron 端到端测试
├─ resources/             # 打包资源和非私密测试资产
└─ package.json           # 开发、验证、构建和 Windows 打包命令
```

### 核心模块关系

- `src/main/app-services.ts` 负责创建长期服务；IPC 注册器只做信任检查、输入校验和委派。
- `src/renderer/src/app/App.tsx` 负责界面组合；文档流程、Zotero 状态和通知由应用级 hooks 管理。
- `src/shared/domain/appearance.ts` 统一外观类型、默认值和对比度规则；`features/settings/AppearanceSettingsPanel.tsx` 只编辑草稿，`appearance-tokens.ts` 将已校验设置映射为视觉 Token，`styles/appearance.css` 加载离线字体并限制正文样式作用域。
- `src/renderer/src/features/reader/` 负责 PDF 渲染、视口、导航、搜索和阅读工具。
- `src/renderer/src/features/research/` 只定义证据快捷操作与工作流意图；Exa、AI 和持久化仍由各自模块处理。
- `src/renderer/src/components/ResearchWorkspace.tsx` 管理主区域与稳定的跨窗口 DOM 容器，保持同一 React 状态；子窗口不加载独立的高权限 IPC bridge。
- `src/renderer/src/components/ResearchWorkspace.tsx` 编排原文与研究视图；`LibrarySidebar.tsx` 管理可折叠、可调宽且独立保存布局的左侧资料库；`EvidenceImage.tsx` 提供独立截图预览；`app/reading-resume.ts` 负责版本化的本机阅读恢复记录；`features/chat/message-markdown.ts` 统一处理显示公式与引用组装，`QuoteDraft.tsx` 提供引用预览；`features/chat/ConversationHome.tsx` 提供问答入口与最近对话，复用笔记中的对话记录。`src/renderer/src/features/annotations/note-discovery.ts` 集中维护检索、标签频率和建议解析规则，不改变存储格式。
- `src/renderer/src/features/annotations/` 将个人笔记、Exa 和 AI 组合为研究视图，三个功能保持独立状态和服务边界。
- `src/shared/domain/conversation.ts` 统一旧线性历史、分支路径与上下文裁剪规则；`features/chat/ReadingAnswer.tsx` 统一 Markdown/KaTeX 安全排版，`ConversationMessage.tsx` 展示原文、阅读版与依据。
- `src/main/assets/`、`src/main/notes/` 与 `src/main/storage/` 共同完成批注、PNG、Markdown 和索引持久化。
- `src/main/ai/` 通过 Provider Registry 和不同 connector 隔离云端协议与本地 CLI。
- `src/main/exa/` 是独立检索边界，不进入 AI Provider Registry；其他模块只使用经过映射的公开来源 DTO。
- `src/main/memory/` 在主进程内维护 Memory 后端；Markdown 是事实权威来源，PGLite 只做派生检索投影和后台 extraction job 队列，AI 注入通过独立 context assembler 接入，renderer 只通过最小化 `memory:*` IPC 管理设置、检索、回填、活动和诊断。
- `src/main/video/` 在主进程内维护 Video 后端；多平台 URL、注册的本地视频、截图 ROI、字幕窗口和 Video Ask 通过 shared schemas 校验，AI 调用复用现有 `AIService`，renderer 的 Video 模式只通过 `video:*` preload API 访问这些能力。
- `src/main/zotero/` 将 HTTP、纯数据映射、导入流程和显式写回拆分为独立职责。
- `scripts/environment-utils.mjs` 是维护脚本的统一环境规则来源，避免配置、诊断和 Electron 修复产生版本分叉。

### 兼容性约束

- 工作区路径使用相对路径，索引和 Markdown 修改采用原子替换；
- 已有 JSON、Markdown 和设置格式必须保持可读，结构变化需要版本化迁移；
- 不同提供商、平台和版本差异应放入适配器、能力检测或迁移层；
- 页面坐标始终保持归一化，缩放和 Canvas 分辨率不能改变批注锚点；
- Exa、AI 和 Zotero 各自保持独立凭据、协议和错误边界。

更详细的实现契约见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)，结构审计见 [docs/STRUCTURE_AUDIT.md](docs/STRUCTURE_AUDIT.md)。

## 相关文档

- [docs/GETTING_STARTED.md](docs/GETTING_STARTED.md)：首次使用指南；
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)：模块边界、依赖方向和数据契约；
- [docs/AI_CONNECTIONS.md](docs/AI_CONNECTIONS.md)：AI 连接、端点、密钥和 CLI 规则；
- [docs/EXA_SEARCH.zh-CN.md](docs/EXA_SEARCH.zh-CN.md)：Exa 配置、搜索建议、计费提示和限制；
- [docs/READER_CAPABILITIES.md](docs/READER_CAPABILITIES.md)：阅读器能力与兼容性边界；
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)：开发和调试；
- [docs/audits/2026-08-18-ui-ux-baseline.md](docs/audits/2026-08-18-ui-ux-baseline.md)：本轮界面与关键路径优化基线；
- [SECURITY.md](SECURITY.md)：安全要求；
- [CONTRIBUTING.md](CONTRIBUTING.md)：贡献规范。

## 项目状态

Knowex 当前源码版本为 **0.7.0**，仍处于早期内部测试阶段。PDF 阅读、页面证据捕捉、本地批注和 Markdown 持久化是主要路径。PPT 转换、Zotero、AI 和 Exa 分别依赖本机软件、外部服务或用户配置；不可用时应显示明确错误，而不影响不相关的核心功能。

欢迎在明确的 MVP 范围内提交问题和改进。涉及 OCR、RAG、云同步、协作、Exa 持久化或扩大 Zotero 写回范围的修改，请先提出产品方案。

## 许可证

[MIT](LICENSE)
