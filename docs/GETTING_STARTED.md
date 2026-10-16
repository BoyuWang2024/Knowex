# Knowex 新手指南 / Getting Started

## 先完成一条本地笔记

1. 启动应用，选择一个固定的本地工作区。Knowex 在这里保存笔记、证据图片和项目记忆；原始文献可以放在别处。
2. 使用“打开文件”打开 PDF，或在资料库“添加文件夹”中选择多个资料目录。PPT/PPTX 需要 LibreOffice 转换；没有该环境时先使用 PDF。
3. 选中文字建立高亮，或点击“框选区域”保存图表。进行中的选区随页面保持位置，Esc 可取消。保存后正常阅读不显示定位框；在“笔记”中选中对应记录时才显示，返回列表或阅读视图即隐藏。
4. 在“笔记”中填写批注、标题和标签。切换文献前等待当前草稿保存；不同文献标签分别恢复页码、缩放和选中笔记。
5. 关闭标签只关闭阅读入口，不删除笔记。重新打开后核对内容，再开始整理更多资料。

本地阅读和笔记不需要 AI。顶部“帮助 → 新手使用指南”可随时重新打开五步引导；“帮助 → 用户指南”是完整操作参考。

## 根据需要连接服务

| 想完成的任务 | 准备方式 |
| --- | --- |
| 使用 API 问答 | 在“设置 → AI 连接”添加、测试并保存连接，再“设为当前”。图片能力需单独测试。 |
| 使用已登录的 Codex CLI | 在本机工具检测中添加独立 CLI，复用其登录，先测试文本。无需为该连接另填 API Key。 |
| 识别截图文字 | 使用支持图片的 API，在截图或视频上下文中选择 OCR 连接，识别后校对再追加。 |
| 阅读 Zotero 附件 | 运行 Zotero，允许本机应用通信，下载附件后从 Knowex 打开。 |
| 导出笔记到 Zotero | 单独配置 Web API 用户 ID 和有写权限的 Key，再从文件菜单发起并确认。 |
| 搜索外部研究资料 | 单独配置 Exa，通过检索视图或工具菜单发起。 |
| 保存长期偏好和研究知识 | 启用记忆；注入与后台提取分别配置。后台提取使用单独选定的连接。 |
| 文献翻译、精读、引文核对等 | 从“工具 → 科研 Skills”选择流程、模型与强度，提供材料后运行；检查结果再保存为笔记。 |
| 安装自己的 Skills | 在“设置 → Skills”导入目录、ZIP 或公开 GitHub 子目录，先查看来源和依赖再安装；升级保留用户技能。 |

记忆默认关闭。开启后台提取会把所选来源的已保存内容发送给指定服务，和主动问答是两条流程；暂停/停用后停止后续自动处理。

## 记录视频画面

视频模式支持 Bilibili、YouTube 和本地文件。暂停后截取画面，可进行 OCR、图片问答并保存为带时间点的笔记。Bilibili 的时间点需手动填写当前秒数；本地视频保留在原位置。没有视频实时翻译。

## 保存与排查

通过“工具 → 本地文件路径”查看 Markdown 和图片。备份完整工作区及原始文件；个人记忆和连接配置位于应用的本地配置目录，迁移时需另行处理。不要通过删除整个目录修复索引。

遇到问题时先检查当前工作区、文件路径和服务测试结果。PDF 损坏或不可用会显示提示，修复后可以重试。文本连接测试通过不代表图片能力已通过。

完整参考：[中文用户指南](../resources/user-guide/zh-CN.md) · [English User Guide](../resources/user-guide/en-US.md)

## English quick start

1. Choose a stable local workspace for Knowex records. Keep source files and backups separately as needed.
2. Open a PDF, or add multiple source folders in the Library. PPT/PPTX requires LibreOffice.
3. Select text or capture a figure, save the evidence and write a note.
4. Switch document tabs to restore individual reading positions. Closing a tab retains its notes.
5. Configure optional API or Codex CLI connections only when needed. Image questions and OCR require an image-capable API; an existing Codex CLI login supports text questions and Memory extraction.

Use Tools → Research Skills for seven bundled research workflows. Choose a model and reasoning effort, provide evidence, review the result and save it as a note. Install compatible instruction packages under Settings → Skills; user packages survive app upgrades.

Video supports Bilibili, YouTube and local files; enter Bilibili timestamps manually. Memory is off by default, and injection and background extraction have independent switches. Enabled extraction can send selected saved content automatically to its configured service.

Open Help → Getting Started for the in-app introduction, or Help → User Guide for the complete reference. Back up the full workspace and original media, and handle profile Memory and connection settings separately when moving computers.
