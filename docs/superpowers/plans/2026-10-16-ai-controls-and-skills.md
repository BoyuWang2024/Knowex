# AI 参数与科研 Skills 实施计划

> 由主助手按 superpowers:executing-plans 逐项亲自实施；遵守用户禁止 subagent 的要求。

**Goal:** 在所有 AI 入口调节实际生效的模型/强度，提供可打包、可自行安装的科研 Skills。

**Architecture:** 共享领域参数与协议适配器，按请求快照传递；Skills 服务独立管理包与执行编排，渲染器只通过类型化 IPC 操作。沿用现有配置、凭据、工作区与取消边界。

**Tech Stack:** TypeScript、Electron、React、Zod、Vitest、Playwright；第三方解析依赖只有确有必要时新增。

**Spec:** [设计](../specs/2026-10-16-ai-controls-and-skills-design.md)

## 全局约束

亲自实施、不使用 subagent；不测试真实云端AI；保留现有设置与未提交草稿；中文优先与英文兼容；980×680与暗色；每个修改代码文件保留职责注释；每个交付段同步README、测试证据与Git提交。

## 重点检查

旧连接缺少强度字段仍可用；更换模型不会误用另一请求/连接参数；未知模型或CLI版本不静默忽略；同名技能与恶意ZIP不能覆盖文件；打包后资源路径和用户安装目录独立。

### 1. 参数领域、存储和传输

文件：`src/shared/domain/ai-inference.ts`、`settings.ts`；contracts schemas；`src/main/ai/inference-options.ts`、config与connection服务；AI连接器、agent类型/后端。

接口：`AIInferenceOptions`（connectionId/model/reasoningEffort），`applyInferenceOptions(connection, options)` 返回新连接快照；协议映射只保留一个实现。

- [x] 用失败测试覆盖旧配置默认、覆盖不变性、非法强度、各协议字段、CLI不支持flag。
- [x] 实现可选字段、默认值保存与公开状态、快照解析、协议/CLI映射。
- [x] 运行相关单元和typecheck：38文件276项通过；记录默认/请求级参数未污染配置。

### 2. 全部AI界面的共享控件

文件：`features/ai/AIModelControls.tsx`与hook；AnnotationChat、RegionPanel、VideoContextPanel、ImageOcrPanel、MemorySynthesisPanel、MemorySettingsPanel、AIConnectionEditor；对应session hooks/services。

接口：控件接受连接清单、参数值、onChange、disabled；hook管理当前任务的选择；各请求schema使用步骤1的options。

- [x] 桌面先复现现有入口缺少强度/不能切模型；用本地模拟服务捕获每种调用的值。
- [x] 接入文献/翻译/排版、标签、视频、OCR和记忆提炼设置，发送冻结参数；记忆综合保留本地事实汇总。
- [x] 验证中英、键盘、暗色/小窗、模型输入、并发、旧设置和未提交草稿；真实Codex验证一次明确模型与强度。同步README并提交。

### 3. Skills 包与安装管理

文件：`src/shared/domain/skills.ts`、schemas/channels/api/preload；`src/main/skills/`按解析、导入、存储、来源下载分文件；`resources/skills/`；Settings/Skills面板。

接口：list/detail、previewImport、install、remove、setEnabled，预览返回短期token及候选元数据，安装使用已预览内容快照。

- [x] 单元先覆盖标准SKILL、嵌套仓库、许可证、ZIP穿越/链接/超限、同名冲突、无网络失败不破坏旧包。
- [x] 实现用户目录安装与随包只读预置；核实上游固定版本/许可，适配科研工作流并保留出处。
- [x] 测试文件夹/ZIP/GitHub导入与预览、启停/卸载、重开；同步README和上游清单，提交。

### 4. Skills 运行与来源保存

文件：`src/main/skills/skill-run-service.ts`、科研来源适配；AIService共享请求执行；`features/skills/SkillsPanel.tsx`和菜单入口。

接口：run（skillId、问题、材料、inference、requestId）与明确的来源检索；返回带来源的结果，saveResult保存到当前工作区。

- [x] 测试只有启用且兼容的技能可运行、材料/指令隔离、预算、取消、来源可追溯、工作区切换不误写。
- [x] 接入步骤2参数控件、用户显式选择证据、运行状态、可编辑结果与保存。
- [x] 实际Codex执行合成翻译/精读，检索来源与保存重开桌面测试；同步README并提交。

### 5. 合并验收与封装

- [x] 完成当前PPT/PPTX实际转换、Codex取消复验并记录已有安装/Zotero结果。
- [x] 对最终代码运行完整单元、桌面回归及必要live测试；审阅差异与截图。
- [x] 重建安装包、打包资源/预置Skills与程序启动冒烟，确认用户安装技能不受更新影响。
- [ ] 同步用户指南/新手指南/README/验收矩阵，提交并正常推送审计分支，核验远端SHA。不移动既有回档标签。
