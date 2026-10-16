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

## 阶段2：全部 AI 入口的共享控件

文献问答/整理、标签、视频问答、OCR 接入任务级连接/模型/强度快照；设置保留连接默认值和记忆独立提炼参数。更换记忆服务清除上一服务的型号覆盖；请求不修改保存的密钥、型号与默认强度。文献/视频记录保存参数留痕。配置复制保留新增嵌套值。

先复现缺少界面控件（`.cache/inference-ui-before.log`）。后续测试的 textbox 和精确隐式 label 定位错误通过实际 DOM 快照区分为测试问题，改为正确的 combobox 角色查询；没有降低协议字段或持久化断言。文献、设置、视频、OCR 4项全通过（`.cache/inference-surfaces-recheck.json`），追加记忆切换回归2项通过（`.cache/inference-stage2-final.json`）。已有设置相关6项回归通过，保留未提交草稿。

亲自查看980×680英文暗色文献/OCR截图，内容可读、无横向越界，自动对比度至少4.5；英语键盘选择通过。各控件直接在任务中操作，无需反复打开设置。`.cache/inference-codex-live.json`：真实本地Codex明确选择`gpt-6.1-sol / low`，回答、完成状态、摘录、取消和重开1项全通过；只发送生成的测试资料，无开发委托。真实云端AI仍按用户要求不测试。

## 阶段3/4：Skills 包、界面与运行

安装库、原生选择器、ZIP路径/大小/链接限制、固定提交的GitHub子目录读取、许可证与来源、启停/卸载、纯指令运行、结果校对保存和重开均已实现。用户库独立于安装包；内置7项含6项K-Dense MIT固定版本适配和1项原创翻译。CLI技能模式以单次参数隔离用户工具/插件/MCP/脚本钩子和代理委托，不修改原登录或配置。旧CLI不支持隔离参数时明确报错。

真实桌面测试发现并修复：从独立启动脚本运行时资源目录错误、技能原文未进入Chat请求、启停勾选异步状态回弹。失败证据`.cache/skills-desktop.json`、`.cache/skills-desktop-recheck.json`；修复后2项全流程通过`.cache/skills-desktop-fixed.json`。已查看980×680英文暗色截图，模型和强度可键盘操作、无横向越界、对比度检查通过。原文从手工复制到AI再复制回笔记，缩减为在同一面板提交/校对/保存。

`.cache/skills-ai-unit.log`：43文件294项通过；追加检索/同名冲突后Skills专项7文件25项通过`.cache/skills-unit-final.log`。`.cache/skills-live.json`：本地Codex逐项运行7个预置流程并保存7份笔记通过，人工读取全部输出，翻译数字/限定语、摘要精读范围、缺失引文、非系统综述边界、置信区间、模拟审稿和无来源检索均符合测试材料；未使用subagent。首次Crossref实测406源于误用GitHub Accept头，已拆分为通用JSON下载器；复验已返回实际题录。GitHub及ZIP最终桌面回归和安装包验收仍在继续。

## 最终边界与依赖复核

GitHub真实导入首次遇到公共IP的匿名API限流（HTTP403、remaining=0），未改变已安装内容。新增可操作的ZIP替代提示并关闭失败响应流；限流恢复后固定提交子目录、许可证、工具依赖预览和安装完整通过（`.cache/skills-github-live-final.json`）。补充固定SHA下载、链接拒绝单元。关闭应用会取消所有Skills准备/运行中的请求，后续迟到读取不能启动CLI；先复现2项缺失行为，再验证30项相关测试通过（`.cache/skills-final-boundaries-red.log`、`-green.log`）。

依赖检查后升级Electron43.7.11、PDF.js6.4.299、electron-builder26.17.0和Vitest4.1.12，兼容更新间接依赖；公式插件统一使用应用已有KaTeX0.19.0，避免旧渲染器与新版CSS错配。运行依赖审计为0项（`.cache/final-runtime-audit.json`）；开发工具链仍有8项中等告警，来自electron-builder的旧@electron/get→global-agent→roarr→sprintf-js依赖链。没有采用审计建议的强制降级。最终构建已通过，升级后的完整桌面回归进行中。

首次全套单元154文件815项：814通过、1项失败，失败为旧设置源代码断言写死分区列表；改为要求原分区与Skills全部存在，保留凭据隔离断言，另增加“更换内置资源后用户库内容及停用状态不变”回归。最终完整批次另行记录，不将该失败归为产品缺陷。

完整单元复验：154文件816项全部通过，0失败0跳过（`.cache/final-skills-unit-fixed.json`）。升级用户库回归确认新的7项内置资源与原用户技能并存，用户文件逐字节不变。正式构建通过（`.cache/final-skills-build.log`）；GitHub目录导入真实界面截图已人工检查。全套桌面与最后安装包结果仍待追加。

窄窗参数控件补充设计：用户任务是在阅读旁栏直接核对并修改型号/强度；当前路径虽无需打开设置，但980×680截图显示两个字段各约100px，型号截断且英文标签换行。已有容器查询未声明查询容器，规则未生效。给共享控件声明容器，使小于260px的内宽自动上下排列，复用原控件与尺寸Token，不增加点击步骤；以真实窗口字段宽度、垂直位置和暗色截图确认。

完整Electron回归26文件81项全部通过，0失败0跳过（`.cache/final-skills-desktop.json`），包括文件夹/ZIP导入、设置草稿保留、所有Memory流程、框选显示和视频笔记；截图保留于`.cache/final-skills-desktop-artifacts`。之后仅修复窄栏控件容器声明：先实测型号框107.59px失败（`.cache/ai-controls-narrow-red.log`），最终6项参数/OCR/Skills回归全部通过（`.cache/ai-controls-narrow-final.json`），人工确认980×680英文暗色窗口型号完整可读、强度单列显示；宽Skills面板保持双列。最终构建通过（`.cache/final-narrow-build.log`）。两次桌面批次分别报告，不把6项复验计入81项新功能数量。

最终封装与运行时：`.cache/final-runtime-live.json`三项全部通过（真实Codex文献问答/取消/重开、PPT/PPTX实际转换、YouTube/Bilibili播放）。`.cache/final-skills-package.log`NSIS构建成功；`.cache/final-skills-installer.json`实际隔离安装/启动/卸载均退出0、个人配置哈希不变、注册项/快捷方式已清理。启动冒烟实际通过IPC读取7项可运行内置Skills。安装包无正式签名，仍使用默认图标。完整结论与哈希见[最终交付报告](2026-10-16-final-delivery.md)。
