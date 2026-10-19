/** Short, task-oriented onboarding copy. Full reference material stays in the
 * bundled guides; optional services never block local reading. */
export const ONBOARDING_COPY = {
  'zh-CN': {
    subtitle: '五步开始阅读与记录', skip: '关闭指南，稍后可从帮助重新打开',
    welcomeTitle: '把阅读变成可回看的笔记', welcomeBody: '打开论文或视频，把关键文字和画面留下来，写下自己的判断，再按需要向 AI 提问。', localFirst: '本地 PDF 阅读、截图和笔记不需要 AI 账号。原文不被批注修改。',
    workspaceTitle: '选择保存研究记录的位置', workspaceBody: '工作区保存笔记、截图和项目记忆，可与原始文献文件夹分开。选择一个固定目录，并把它纳入备份。', workspaceReady: '工作区已就绪',
    servicesTitle: '按需要配置 AI 和研究工具', servicesBody: '设置里可保存多个连接。先测试、保存，再把想用于问答的连接设为当前。其他功能可以稍后配置。',
    aiTitle: 'AI 与 OCR', aiBody: '可使用 API 或已有登录的 Codex CLI。截图问答与 OCR 需选择支持图片的模型；可在设置里单独测试图片能力。',
    exaTitle: '文献检索', exaBody: '选择 Exa 搜索网页和正文，或使用已有 API / 本机 CLI 配合 Crossref 查询文献题录。',
    zoteroTitle: 'Zotero 文献库', zoteroBody: '启动 Zotero 并允许本机通信，打开已下载的 PDF；导出笔记需要单独确认。',
    memoryTitle: '记忆', memoryBody: '保存偏好和研究事实。记忆注入与后台提取分别开关，提取可选择独立连接。',
    servicesOptional: '记忆默认关闭。主动问答、OCR 和已启用的后台提取会把相关内容发送给所选服务。',
    workflowTitle: '打开资料，留下第一条证据', workflowBody: '资料库可添加多个文件夹，文献在多个标签中打开并分别记住阅读位置。选择文字或框选图表，可临时翻译，也可主动保存为笔记。',
    workflowOpen: '打开文献 / 添加资料文件夹', workflowCapture: '选中文字 / 框选图表', workflowEvidence: '保存文字或截图证据', workflowNote: '填写笔记，按需继续研究', remember: '记住这条',
    readyTitle: '现在开始一次阅读', readyBody: '先打开文献，或选择视频。视频支持 Bilibili、YouTube 和本地文件；Bilibili 记笔记时需手动填写当前秒数。截图可用于 OCR、问答并保存为笔记。',
    openUserGuide: '打开用户指南', previous: '上一步', next: '下一步', finish: '开始使用',
    saveError: '无法保存引导状态，请确认本地配置目录可写后重试。当前步骤保留。'
  },
  'en-US': {
    subtitle: 'Five steps to read and record', skip: 'Close guide; reopen it from Help later',
    welcomeTitle: 'Turn reading into notes you can revisit', welcomeBody: 'Open a paper or video, keep important text and frames, record your interpretation, then ask AI when useful.', localFirst: 'Local PDF reading, captures and notes need no AI account. Annotations leave source PDFs unchanged.',
    workspaceTitle: 'Choose where your research records live', workspaceBody: 'A workspace holds notes, images and project Memory. It can be separate from source folders. Choose a stable location and include it in backups.', workspaceReady: 'Workspace ready',
    servicesTitle: 'Configure research tools when needed', servicesBody: 'Save multiple connections in Settings. Test and save one, then set it as current for questions. Other services can wait.',
    aiTitle: 'AI and OCR', aiBody: 'Use an API or a signed-in Codex CLI. Screenshot questions and OCR require an image-capable model; test images separately in settings.',
    exaTitle: 'Literature search', exaBody: 'Use Exa for webpages and content, or your API / local CLI with Crossref for publication records.',
    zoteroTitle: 'Zotero library', zoteroBody: 'Start Zotero and allow local communication to open downloaded PDFs. Exporting notes requires separate confirmation.',
    memoryTitle: 'Memory', memoryBody: 'Store preferences and research facts. Injection and background extraction have separate switches and extraction can use its own connection.',
    servicesOptional: 'Memory starts disabled. Questions, OCR and enabled background extraction send relevant content to the selected service.',
    workflowTitle: 'Open your sources and save evidence', workflowBody: 'Add multiple folders to the Library and open documents in tabs with separate reading positions. Select text or capture a figure, translate temporarily or explicitly save a note.',
    workflowOpen: 'Open a document / add source folders', workflowCapture: 'Select text / capture a figure', workflowEvidence: 'Save text or image evidence', workflowNote: 'Write a note and continue research', remember: 'Remember this',
    readyTitle: 'Start a reading session', readyBody: 'Open a document or switch to Video. Bilibili, YouTube and local files are supported. Enter seconds manually for Bilibili notes. Captures can be used for OCR, questions and saved notes.',
    openUserGuide: 'Open User Guide', previous: 'Previous', next: 'Next', finish: 'Start using Knowex',
    saveError: 'Could not save onboarding progress. Check that the local configuration directory is writable, then retry. This step is retained.'
  }
} as const
