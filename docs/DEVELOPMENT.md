# Knowex 开发与调试

## 启动开发版

在项目根目录运行：

```powershell
npm run setup
npm run dev
```

`npm run setup` 会安装依赖、检查并修复 Electron 运行时，同时报告 Node.js、LibreOffice、Zotero 和本地 AI CLI 的状态。也可以随时运行 `npm run doctor` 进行只读诊断；未配置的可选集成不会阻止 PDF 阅读开发。

依赖没有变化时不需要重复执行配置命令。`npm run dev` 会启动 Vite、Electron 主进程和渲染进程，并在代码修改后自动刷新界面。

## 推荐的问题记录方式

报告问题时同时提供：

1. 从启动命令到报错位置的终端输出；
2. Console 中第一条红色错误和展开后的调用栈；
3. 复现步骤，例如“连续模式 → 120% → 第 4 页框选”；
4. 当前版本、文档类型以及是否来自 Zotero；
5. 涉及显示问题时附上全窗口截图。

不要只截取最后一条连带错误。第一条错误通常最接近根因。

## 提交前检查

```powershell
npm run typecheck
npm test
npm run build
```

- `typecheck` 检查主进程、预加载脚本和 React 界面的类型契约；
- `test` 检查坐标、Markdown 和 Zotero 诊断等逻辑；
- `build` 验证生产环境打包入口。

界面修改后运行 `npm run test:e2e`，再手动检查目标操作。测试会关闭本次Electron并自动删除隔离配置、工作区和数据库；诊断截图及结果位于`test-results/`。临时设置`KNOWEX_KEEP_TEST_DATA=1`可保留原始测试数据用于调试，完成后自行清理对应`.cache/e2e/run-*`目录。

## 生成文件管理

停止开发、构建和测试进程后，可以删除`.cache/`、`out/`、`release/`及`test-results/`中的生成内容；需要保留的安装包先另存。`node_modules/`也可重新生成，删除后运行`npm ci`恢复锁文件指定的依赖。源码、测试代码、用户资源、许可证、锁文件和Git历史应保留。过往审计过程文档不继续堆积在源码目录，必要结论维护在[验证状态](VALIDATION.md)。

## AI/API检查

AI tests must use mocks or local fake servers. Do not use real API keys or paid provider requests in automated tests. Before release, also run:

```powershell
git diff --check
git ls-files out release node_modules dist coverage *.zip *.exe *.blockmap *.asar builder-debug.yml .env .env.* config.json *.log *.dmp
```

The second command should print no tracked source files. Keep installers and build outputs in GitHub Releases or CI artifacts.
