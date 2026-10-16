# Knowex 逐功能验收矩阵

最终结论见[交付与复验报告](2026-10-16-final-delivery.md)：816项单元、81项完整桌面全部通过；随后6项窄窗参数/OCR/Skills定向复验及3项真实CLI/PPT/在线视频复验通过。最终安装包实际安装、启动（含7项Skills加载）和卸载成功，原配置哈希不变。下方保留历次批次与具体边界。

目录：`D:\课程作业及相关资料\codex\Knowex`；分支：`audit/full-functional-review`；基线：`55319b5`；首轮产品检查点：`a9a0214`。全部检查、修改、截图复核和测试由主助手亲自执行，没有使用 subagent。首轮报告提交 `3a4a1ab` 和两个回档标签已按用户要求上传 GitHub，远端 SHA 已核验。用户已授权受限环境外构建和测试，此前的权限阻碍已解除。

## Zotero 打开后的追加检查

用户已启动真实 Zotero，并明确本轮不测试云端 AI，优先使用本地 CLI。Zotero 10.0.6 的 Local API 返回 200、API v3、schema 44。真实库包含 181 个 PDF 附件、37 个集合和 88 个批注；只读查询，原文、私人笔记和截图仅保留在 Git 忽略的本地测试目录。

- 发现并复现真实漏导：默认附件 `/children` 返回空列表，`?itemType=annotation` 返回已有批注。单元回归先失败（期望103条、实得1条），真实 Electron 回归也先失败（批注键缺失），证据 `.cache/zotero-annotation-before.log`、`.cache/zotero-live-before.log`。增加显式类型查询，保留旧查询以兼容笔记/旧客户端，合并按键去重。
- 修复后37项相关单元通过、正式构建通过；真实 Electron 用例通过，覆盖全部181个PDF列表、集合路径、源文件复制哈希、1条PDF批注和1条父条目笔记、Markdown集合目录、重导入0新增、重开和源条目不变。截图已亲自查看。证据 `.cache/zotero-live-after.json`、`.cache/zotero-build.log`。
- 首轮完整773项单元有1项视频取消测试失败：等待真实PNG准备仅用 `vi.waitFor` 默认1秒，失败后后台仍写临时目录。该文件不改代码独立3项通过；改为等待受控提供商的实际启动事件，并在finally取消/释放/等待请求，保留所有功能断言。完整复验144文件773项通过、0失败0跳过（`.cache/zotero-full-unit-fixed.json`）；原失败保留于 `.cache/zotero-full-unit.json`。
- 首次真实复验另纠正了新测试对笔记位置的假设：Zotero笔记按集合分目录，改由公开路径接口读取实际文件。未改变产品存储规则，原失败日志未记为产品缺陷。

下方首轮统计保留为历史。追加结果：

- 框选显示修改前，完整桌面24文件76项通过，0失败0跳过（`.cache/zotero-full-desktop.json`）；之后相关12项通过，最终新增功能完成后仍需跑最终全套。
- 真实Zotero扩大到3个附件，覆盖37条高亮、5条高亮/下划线及首个批注与父笔记样例，导入/去重/重开/源条目不变均通过（`.cache/zotero-cli-live-desktop.json`）。实际库内容未进入仓库。
- 本地Codex后端2项通过；桌面设置与视频问答通过。文献问答整批曾在正确回答后记录cancelled，失败时界面处于阅读视图；未改产品代码的独立复验通过完成、摘录、取消与重开（`.cache/codex-document-recheck.json`）。尚无证据确认那次视图变化的触发原因，不能宣称修复了此问题；保留失败证据并在最终套件复查。
- NSIS构建、打包程序启动、实际隔离目录静默安装→启动→卸载均成功（`.cache/zotero-package.log`、`.cache/packaged-smoke.log`、`.cache/installer-acceptance.json`）。启动/卸载期间已有个人配置哈希不变，测试注册项/快捷方式已移除；安装包基于框选修改前版本，交付前须重建。
- 官方LibreOffice26.8.1 MSI的SHA256与官方清单一致，Authenticode为The Document Foundation且有效；仅行政解包到`.cache/libreoffice`，测试配置独立，未全局安装。真实PPT/PPTX发现损坏PPTX会被当作纯文本转换并覆盖缓存（`.cache/presentation-live-after.json`），增加输入签名校验后5项转换单元及实际桌面转换通过（`.cache/presentation-live-fixed.json`），覆盖2页/中文、同名隔离、笔记保留、损坏输入与重开。首次用例错误地检查连续阅读中的第一页，已改为第二页选择器；此项测试修正未算作产品缺陷。

### 阅读框选显示调整：修改前设计

用户任务是保存截图后继续无干扰阅读，再从笔记选中某条记录查看其原始位置。当前保存截图始终留下可点击相机标记，文字选区的定位边框也不区分阅读/笔记视图；与用户要求的“正常阅读隐藏，查看所选笔记才显示框”不一致。按用户明确指定的交互调整：阅读、问答和检索视图隐藏定位框；笔记视图只展示当前选中记录的定位框，关闭编辑器或切换阅读立即隐藏。高亮/下划线的批注颜色、截图文件和归一化坐标保留；进行中的截图草稿仍能在打开笔记侧栏后继续保存。复用既有定位框样式，避免引入新颜色/尺寸；无需手动清理标记。以真实PDF鼠标、键盘、中英文、暗色最小窗口及重开回归验证。

详细复现、修复和历次失败保留于 [持续检查记录](2026-10-15-full-functional-review.md)。本表区分实际 Electron 界面与文件操作、合成外部服务响应、真实外部服务调用；不将合成响应视为第三方服务或模型效果通过。

显示调整已验证：新增真实桌面用例先在正常阅读中发现残留定位框而失败（`.cache/selected-outline-before.log`），修改后正式构建及12项相关桌面回归通过（`.cache/selected-outline-after.json`）。覆盖保存、正常阅读、重开、笔记列表取消选择、键盘选择、中英文、暗色980×680窗口；亲自查看中英文截图，选中笔记显示正确位置，正常阅读没有覆盖框。既有高亮/下划线内容与保存数据保持兼容。README和新手指南已同步新的定位规则。

## 首轮运行结果（历史批次）

| 项目 | 结果 | 证据 |
| --- | --- | --- |
| SSH 下载 | 完成，D 盘独立目录，沿用已有 SSH | GitHub SSH 443 端口，未关闭主机密钥校验 |
| Git 保存 | 已有64个分阶段本地检查点，最终交付另保存报告提交 | git log --oneline 55319b5..HEAD |
| 正式类型检查与生产构建 | **最新产品通过** | .cache/final-reader-build.log；正式配置未放宽 |
| 完整单元测试 | **最新产品144文件、772项全通过，0失败、0跳过** | .cache/final-unit-results.json |
| Memory/视频定向桌面回归 | **11 项全通过** | .cache/feedback-video-after.log；新反馈用例修复前 2 项确定失败 |
| 最后整批桌面回归（PDF最后修复前） | **23文件、75项：74通过，1启动点击超时，0跳过** | .cache/final-desktop-regression.json；失败在首次引导关闭，尚未进入Memory操作 |
| 单项复验 | **上述用例不改代码连续3次通过** | .cache/backfill-startup-repeat.log；75项流程均有当前版本通过记录，但整批不能记为零失败 |
| 最终PDF修复相关回归 | **11项全部通过**，含新增迟到错误、当前错误/重试与原阅读器、多文献流程 | .cache/final-reader-regression.log；当前清单24文件76项，未把分批结果写成一次76项全绿 |
| 真实 Codex 适配器及 Memory | **2 项全通过** | .cache/authorized-codex-live.json |
| 当前真实 Codex 桌面及在线播放 | **最终产品4项全通过，0失败、0跳过** | .cache/verified-live-final.json、.cache/verified-live-final.log；文献流程额外断言PDF仍可读 |
| 环境诊断 | 必需环境和 Codex 正常 | .cache/authorized-doctor.log；可选依赖见末表 |

正常权限复验使此前 72 项路径/本机 HTTP 失败全部通过。桌面回归另找到了重复弹窗身份和后台刷新竞争等实际产品问题，均有复现、修复及定向回归；也纠正了 AI 配置初始化和视频导入等待的测试准备时序，没有削弱断言。

## 用户提出的 11 项问题

| 编号 | 修改与检查结果 | 证据与边界 |
| --- | --- | --- |
| 1 | 打开笔记侧栏后，截图选区按文档坐标保持 | reader.e2e.mjs：真实 PDF、侧栏前后坐标与保存的 PNG |
| 2 | 保存截图后正常阅读隐藏定位框；仅在笔记视图选中对应笔记时显示，取消选择即隐藏 | 真实阅读器覆盖保存、重开、阅读/笔记切换、键盘选择和暗色小窗 |
| 3 | 暗色表单、文字、错误提示统一语义颜色；修正对比度、滚动、焦点 | 中英文、980×680 最小窗口、键盘、截图亲自复核；PDF 原页颜色保留 |
| 4 | 支持 Bilibili、YouTube、本地视频，实际播放均通过 | 最终YouTube推进至1.139秒、Bilibili至0.830秒，均readyState=4；本地播放/定位/截图已验。Bilibili时间点需手填，在线仍受平台/网络限制 |
| 5 | 未增加视频实时翻译 | 源码、README、双语指南一致；保留原文字翻译 |
| 6 | 截帧/区域截图→附带画面问 AI→保存笔记，包含画面、时间、字幕、回答 | ocr/video-cloud/video-records 实际 UI/IPC/文件；图片 API 使用合成 HTTP 服务 |
| 7 | OCR 复用已有图像 API，允许校对后追加笔记 | 文档和视频端到端流程；文本 CLI 不作为 OCR 连接；云模型识别准确率未实测 |
| 8 | 删除“如何使用开发者工具”教学 | 帮助/菜单检查；原生调试入口保留 |
| 9 | 重写中英文用户指南、五步新手引导及关于说明 | guides：键盘、失败重试、两个关于入口；原生关于参数已验，非系统窗口像素验收 |
| 10 | 多文献标签、多文件夹、独立阅读状态、切换前保存、跨工作区隔离 | library 四项真实文件流程，缺失/损坏文件恢复；PPT 边界见下表 |
| 11 | 仅保留文件/窗口/工具/帮助，与文档/视频模式合并顶栏 | navigation 三项：双语窄窗、菜单 IPC、有效快捷键 |

## 完整功能范围

按 [公开 API](../../src/shared/contracts/api.ts) 和用户流程核对；内部接口归入所属模块。原有功能已纳入最新完整816项单元回归；分批外部集成证据与最终完整桌面结果分别记录，不混算。

| 功能/入口 | 已检查与完善 | 验证方式与边界 |
| --- | --- | --- |
| 启动、引导、退出/重开 | 空状态、引导持久化、失败重试、焦点、退出停止任务 | shell/guides Electron；agent/Memory 生命周期单元 |
| 工作区与路径查看 | 初始化/迁移串行、原目录归属、坏格式不覆盖；路径旧请求失效与重试 | workspace/config 单元；library/utility-dialogs Electron |
| 文件夹 | 多目录、稳定身份、遍历限制、防目录联接越界；移除不删源文件 | local-folders 单元＋真实目录桌面流程 |
| PDF、最近、多文献标签 | 独立位置/缩放/草稿，关闭不删笔记，缺失/损坏可重试；销毁任务的迟到错误不能污染新PDF | document-import/tabs/resume 单元＋library/reader-reopen Electron；当前页错误与重试仍保留 |
| PPT/PPTX | id 隔离同名缓存、输入签名与临时输出验证、失败保留旧 PDF/元数据 | LibreOffice26.8.1真实PPT/PPTX转换、同名隔离、损坏输入与重开通过 |
| 目录、缩略图、搜索、翻页 | 数字/引用目标、坏链接隔离、取消旧搜索、失败重试、方向键 | PDF.js 三页文档单元＋reader-navigation Electron |
| 缩放、适应、分屏/拆窗 | 独立缩放与锚点、取消旧滚轮任务、合并保留笔记 | reader Electron，含适应与等待中缩放竞争 |
| 文本、高亮、下划线、截图/放大 | 归一化坐标、覆盖层清理、原证据与键盘入口 | 坐标/重叠单元＋真实 PDF/PNG 桌面流程 |
| 笔记、标签、修订、自动保存、Markdown | 索引事务合并、原工作区归属、排队后读最新投影、保留用户 Markdown | region/assets/Markdown 单元＋reader/annotation-trash |
| 删除、恢复、回收站、到期清理 | 先存草稿、取消不丢、投影重试、持久化待清理状态、缺图恢复 | 真实文件单元＋annotation-trash/trash Electron |
| AI 连接、旧配置、密钥 | 原子合并、地址与凭据绑定、清 Key 撤销验证、忙状态、删除连接暂停提取 | config/credentials/connection 单元＋ai-settings/capabilities |
| 模型列表、文本/图片验证 | 不自动付费试探模型、草稿版本归属、推荐模型不继承验证、重复门禁 | 模型/图片单元＋4 项 ai-capabilities 桌面流程 |
| 三种云端 AI 协议 | Chat Completions、Responses、Anthropic 正文/图片/错误、端点/重定向边界 | 合成 HTTP＋连接器单元；无专用凭据，未逐厂商实调 |
| Codex/Claude CLI | exe/参数/stdin 分离、代理继承、UTF-8、EOF/EPIPE、取消/权限提示 | 真实 Node 子进程单元；Codex 见下表，Claude 未安装 |
| 文档/视频问答、历史、流式、停止 | 证据准备纳入取消/总期限、窗口归属、快速完成保存、摘录/分支/Markdown | AIService/会话单元＋agent-preparation/video-cloud；Codex 另验 |
| AI Memory 注入 | 来源/引用、筛选、冷启动、预算打包、个人/项目范围 | recall/context/token/ranking/app-services 真实数据库与临时文件 |
| Memory 开关/连接/来源 | 授权统一、事务验证、启用后暂停顺序、保存时保留继续编辑的草稿 | settings/config 单元＋ai-settings Electron |
| 显式记忆、详情、修正、忘记/删除 | Markdown 权威、坏行保护、防修正回流/忘记复活、清投影/实体 | store/protocol/dedup/数据库单元＋memory/memory-jobs |
| 检索、来源、实体、综合 | 当前范围隔离、同源去重、引用详情、无文献可综合、本地摘编 | recall/entity/synthesis/source 单元＋8 项 memory Electron |
| 提取、队列、重试、活动 | 事务领取、来源去重、暂停取消、超时/空候选、耗尽后重试、清活动不删事实 | job/runner/processor 单元＋memory-jobs；真实 Codex 提取通过 |
| 回填、暂停、继续/取消 | 预览绑定授权、批次隔离、阻塞恢复、重开继续、只读刷新不锁操作 | backfill/eligibility 单元＋memory-jobs/feedback |
| 重建、协调、诊断/删除派生索引 | 范围事务替换、失败保留旧索引/Markdown、共享生命周期、保留队列 | pglite/index/rebuild/reconciler 单元＋memory Electron |
| Memory 事件/刷新 | 提交后无正文通知、可信窗口、部分成功/草稿保留、迟到响应失效 | event/state-reader 单元＋5 项 refresh/2 项 feedback；修复弹窗 key 冲突 |
| 视频来源、播放、时间、字幕 | 三源规范化、本地范围请求、旧 id、工作区归属、并发进度合并 | VideoService/media 单元＋video Electron；在线单独 live |
| 视频截图/OCR/笔记保存 | 去覆盖层、固定证据、主进程保存答案、草稿保留、乱序回执隔离 | ocr/video-cloud/video-records UI/IPC/真实文件＋合成云服务 |
| Zotero 本地/集合/附件/批注 | 原目录归属、显式查询批注、复制附件、事务去重含回收站、投影重试 | Zotero10.0.6真实列表与3个附件导入/去重/重开；源PDF与条目保持不变 |
| Zotero Web 配置/导出 | 同文献串行、版本冲突、回执存原目录、同会话防重复 POST | web/export 单元及官方协议核对；未真实写库；未知结果/重启不承诺幂等 |
| Zotero 同步→设置→返回 | 保留选择、同步层暂隐、窄窗底部操作固定、焦点 | utility-dialogs 实际鼠标/键盘/暗色英文；不写远端 |
| Exa Key/搜索/正文 | 回执归属、草稿保护、旧查询失效、输入法、重试/焦点 | exa 单元＋4 项 settings/search Electron；无真实服务效果声明 |
| 设置/主题/语言/指南/菜单 | 原字段保留、Token、双语小窗、焦点、隐藏区不接收 Tab | shell/appearance/guides/navigation/utility-dialogs 与截图复核 |

基线已无朗读实现（历史 5a737ba 删除），本轮只移除过期文档，没有将不存在的功能列为测试通过。

## Codex CLI 重点验收

| 检查 | 证据 | 结论 |
| --- | --- | --- |
| 安装与登录 | codex-cli 0.162.0-alpha.17.2；OpenAI/Codex/bin 内已有 exe，ChatGPT 登录 | 无需重新登录；未读取或复制 Token |
| 生产适配器 | 真实请求返回合成中文 JSON，约9秒 | 当前正常权限环境可用 |
| Memory | 保存对话→指定 Codex→队列→Markdown→召回→服务重开，约15秒 | 当前真实后端链路通过 |
| 设置、文献、视频 | 最终真实Electron三条Codex流程通过；含检测/添加/测试/保存/当前连接/重开、问答/摘录/Markdown、取消/历史恢复 | 可实际使用；文献PDF在回答后和重开后均可读 |
| 错误恢复 | UTF-8、EOF/EPIPE、真实退出诊断、权限分类、代理、超时/取消 | 单元及真实 Node 子进程通过 |

后端报告：.cache/authorized-codex-live.json。请求只使用合成资料，并明确不调用工具、不访问文件、不委派开发工作。CLI 当前按文本能力接入，截图/OCR 需图像 API。

最后实际媒体检查中，YouTube有2条非媒体请求失败，日志保留；视频媒体仍实际推进，故播放断言通过。该结果只证明本次网络下两个样例可播放，不保证全部公开视频均允许嵌入。

## 外部条件与未验证范围

| 项目 | 缺少的条件 | 已完成部分 |
| --- | --- | --- |
| PPT/PPTX 部署依赖 | 最终使用者仍需安装LibreOffice | 已用官方隔离解包的LibreOffice完成真实转换，未向本机全局安装 |
| Zotero Web 写回 | 没有指定测试库和写入凭据 | 本地客户端读取/导入已实测；Web仅协议、合成接口和冲突处理回归 |
| Claude CLI | 未安装/登录 | 共享运行器与适配器单元 |
| 云端 AI/OCR、Exa | 用户明确不测真实云端AI/OCR；Exa无专用测试凭据 | 真实 HTTP/IPC 配合合成响应；本地Codex实测，不宣称云模型准确率或Exa线上效果 |
| 桌面整批稳定性 | 一次首次引导关闭点击超时原因尚未确定 | 未改代码三次独立复验通过；失败截图/日志保留，不能声称彻底消除波动 |
| Windows 安装包 | 正式分发签名和自定义图标尚未配置 | 已执行隔离NSIS安装/启动/卸载；最终Skills版本另行重建并记录 |

这些边界仍保留，不能表述为“所有外部集成全部实测完成”。源码、指南、测试与 Git 历史均保留在本地；README 已同步产品行为、配置入口和真实验证范围。回档标签为 `audit-baseline-55319b5`（原始基线）与 `audit-checkpoint-2026-10-16`（本次交付）；后者包含本报告提交。
