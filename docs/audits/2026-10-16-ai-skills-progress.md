# AI 与 Skills 实施记录

计划：[模型与科研 Skills](../superpowers/plans/2026-10-16-ai-controls-and-skills.md)。基线 `ead6ec6`，由主助手本人实施，不使用 subagent。

## 实施决定

- 用户已明确委托选择适合安装包的方案；在现有审计分支持续实施，分段提交，不另开并行工作树。
- 请求参数覆盖复用单一 `AIInferenceOptions`；设置默认值与任务选择分开，密钥/地址不进入请求覆盖。
- 代码检查发现 Memory“综合”目前只在本地排列已召回事实，不调用 AI。保留这条本地流程，不放置无实际作用的模型控件；真正调用模型的记忆提炼设置接入参数。若以后添加AI综合，应明确分开入口。
- Skills运行模式先复用已有无工具的AI适配器，第三方脚本不获得执行权限；科研来源需要由Knowex明确检索后作为材料传入。预置包必须适配这项边界。

## 阶段1：参数基础

新增回归先确认4项契约失败（`.cache/inference-contract-before.log`）；各协议/连接保存/请求覆盖再复现缺少字段，修正合成API根地址测试设置后3种协议均因缺失强度而失败（`.cache/inference-bodies-before.log`）。实现共享枚举、严格IPC参数、配置兼容、每请求连接快照及Responses/Chat/Anthropic/Codex/Claude映射。明确选择的CLI模型或强度若本地help不支持则报错，不静默忽略。

`vitest run src/main/ai src/main/agent src/shared/contracts/schemas/ai.test.ts`：38文件276项通过；`npm run typecheck`通过。日志`.cache/inference-core-after.log`、`.cache/inference-core-typecheck.log`。真实云端AI仍未调用；界面控件和明确模型/强度的真实Codex测试在下一阶段。
