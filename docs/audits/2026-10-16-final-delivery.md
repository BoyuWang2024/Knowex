# Knowex 最终交付与复验

本轮由主助手本人完成，未使用 subagent。源码位于 `D:\课程作业及相关资料\codex\Knowex`，分支为 `audit/full-functional-review`。安装包对应产品提交 `cd0342d`；其后提交仅整理验收文档。

## 最终产品行为

- 正常阅读时隐藏已保存截图的定位框；只在笔记视图选中该条笔记时显示。高亮/下划线内容保留。
- 文献问答、翻译/整理、标签、视频问答、OCR、Skills 和后台记忆提炼提供实际生效的型号与推理强度选择。默认配置与任务覆盖分开，原设置、密钥状态和未提交草稿兼容；Memory本地事实综合不调用AI，不显示无效模型控件。
- 随包提供文献检索、翻译、精读、引文核对、综述、写作与模拟审稿7个Skills。6项依据K-Dense高星MIT项目固定版本适配，1项原创。用户库独立于安装目录，支持文件夹/ZIP/公开GitHub导入、来源/许可/依赖预览、启停和卸载，升级不覆盖用户内容。
- Skills通过已有AI连接或本地CLI运行，用户校对后保存Markdown及来源/参数；Crossref题录检索由用户单独触发。依赖脚本/工具的第三方技能需适配，不因导入自动执行。
- 修复Zotero实际批注漏导、损坏PPTX覆盖缓存、暗色和窄窗控件问题；保留三种视频来源、多文献/文件夹、画面笔记及已有API OCR。未增加视频实时翻译。

## 最终测试证据

| 检查 | 结果 | 本地证据（Git忽略） |
| --- | --- | --- |
| 完整单元 | 154文件816项通过，0失败0跳过 | `.cache/final-skills-unit-fixed.json` |
| 完整Electron桌面 | 26文件81项通过，0失败0跳过 | `.cache/final-skills-desktop.json` |
| 最后窄窗CSS修复 | 先复现型号框仅107.59px；6项参数/OCR/Skills回归通过，截图复核 | `.cache/ai-controls-narrow-red.log`、`.cache/ai-controls-narrow-final.json` |
| 最终类型检查/构建 | 通过；类型与正式配置未放宽 | `.cache/final-narrow-build.log` |
| 最新运行时真实集成 | Codex文献问答/保存/取消/重开、LibreOffice PPT/PPTX、YouTube/Bilibili播放3项通过 | `.cache/final-runtime-live.json` |
| 7个预置Skills | 本地Codex `gpt-6.1-sol / low`逐项运行并保存7份笔记；人工逐条核对数字、限定语和证据不足状态 | `.cache/skills-live.json`中的Codex用例通过；同批旧Crossref请求头失败另行修复 |
| Crossref/GitHub | Crossref题录复验通过；GitHub限流恢复后固定提交、许可与依赖预览/导入通过 | `.cache/skills-network-live.json`中的Crossref用例；`.cache/skills-github-live-final.json` |
| 用户Skills升级 | 替换内置资源后用户技能正文、停用状态与库文件逐字节不变 | 完整单元中的`skill-library.test.ts` |
| Zotero真实读取 | 181附件列表、37集合、3个样例附件批注/父笔记导入、去重和重开；源PDF哈希与条目不变 | `.cache/zotero-cli-live-desktop.json` |
| Codex后端/Memory | 真实生产适配器和后台提取→Markdown→召回→重开2项通过 | `.cache/zotero-codex-backend.json` |
| 最终NSIS构建 | 成功，包含7个可运行内置Skills、来源和许可 | `.cache/final-skills-package.log` |
| 实际安装/启动/卸载 | 三项退出码均为0，启动实际读取7项Skills；个人配置哈希不变，测试注册项/快捷方式已清理 | `.cache/final-skills-installer.json`、`.cache/final-skills-installed-smoke.log` |

81项完整桌面与最后6项CSS定向复验是不同批次，不相加成新功能数。历史失败、根因和修复过程见[实施记录](2026-10-16-ai-skills-progress.md)与[逐功能矩阵](2026-10-16-acceptance-matrix.md)。本次正常配置读取、保存重开、密钥不回显、无关字段/未提交草稿保留均通过现有桌面与单元回归。

## 安装包

文件：`release/Knowex Setup 0.7.0.exe`，Windows x64 NSIS，163,460,321字节。

SHA-256：`93AADE804D6D942E4E2F72DFB770F0FC014720C786D044DA3D101E128BAF4796`。

安装到测试专用`.cache/installed-skills-final`后已卸载，没有覆盖个人安装。安装包尚未配置正式代码签名和自定义图标；源码及构建配置可继续用于封装。安装包不进入Git源代码历史。

## 验证边界

- 按用户要求不实际调用云端AI/OCR；这些协议、截图和保存流程用本机HTTP合成服务验证。本地CLI使用已有登录，可能调用账号对应的在线模型。
- Claude未安装，Exa和Zotero Web写回没有专用测试配置；仅完成协议/异常/持久化回归，不宣称线上效果通过。Zotero本地真实读取不写回私人库。
- 在线视频样例实际推进；YouTube非媒体请求的连接关闭/字幕请求取消已保留，不保证所有视频都允许嵌入。Bilibili时间点仍需手动填写。
- 运行依赖审计0项；完整依赖树仍有8项中等告警，来自开发打包链的`@electron/get → global-agent → roarr → sprintf-js`。未为清零数字强制降级打包器。
- GitHub公共接口限流会提示重试或ZIP导入。Skills导入只支持指令文档；原仓库脚本和自动代理工作流并未直接搬入软件。

README、双语用户指南、新手指南和Skills指南已同步本轮行为与边界。既有回档标签不移动，分阶段提交保留。
