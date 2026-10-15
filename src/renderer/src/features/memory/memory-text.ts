/** Localized Memory UI text kept beside Memory components until it is folded into global i18n keys. */
import type { AppLanguage } from '@shared/domain/models'

export const MEMORY_TEXT: Record<AppLanguage, Record<string, string>> = {
  'en-US': {
    saveCorrection: 'Save correction', confirmForget: 'Confirm forget', confirmPurge: 'Confirm purge', saved: 'Saved locally', savedPendingIndex: 'Saved locally. Search index needs reconciliation.', forgetHint: 'The record is retained but will no longer be recalled.', purgeHint: 'This permanently removes this fact from local Memory. This cannot be undone.',
    memory: 'Memory', center: 'Memory Center', overview: 'Overview', search: 'Search', entities: 'Entities', synthesize: 'Synthesize', backfill: 'Backfill', activity: 'Activity', diagnostics: 'Diagnostics', remember: 'Remember', close: 'Close',
    disabled: 'Disabled', ready: 'Ready', unavailable: 'Unavailable', degraded: 'Degraded', noFacts: 'No memory facts found.', query: 'Search memory', details: 'Details', source: 'Source', forget: 'Forget', purge: 'Purge', correct: 'Correct', notability: 'Notability',
    citations: 'Citations', contradictions: 'Contradictions', gaps: 'Gaps', preview: 'Preview', start: 'Start', pause: 'Pause', cancel: 'Cancel', rebuild: 'Rebuild', clear: 'Clear', retry: 'Retry',
    consent: 'Enable local Markdown Memory', inject: 'Use recalled Memory in AI requests', extraction: 'Background extraction', enableExtraction: 'Enable background extraction', provider: 'Extraction provider', annotations: 'Saved annotations', conversations: 'Completed chats', zotero: 'Zotero imports', paused: 'Paused',
    privacy: 'Memory is local Markdown. Extraction is opt-in and sends only persisted eligible content to the selected provider.', save: 'Save', claim: 'Claim', kind: 'Kind', scope: 'Scope', evidence: 'Evidence', confirmation: 'Type DELETE to confirm.',
    providerBlocked: 'Provider blocked or unavailable.', identityConflict: 'Workspace identity conflict must be repaired before cross-workspace recall.', exportDiagnostics: 'Export redacted diagnostics', loading: 'Loading', refresh: 'Refresh', status: 'Status', aiInjection: 'AI injection',
    on: 'On', off: 'Off', running: 'Running', queued: 'Queued', idle: 'Idle', previewed: 'Previewed', succeeded: 'Succeeded', failed: 'Failed', cancelled: 'Cancelled', completed: 'Completed', blocked: 'Blocked', dead: 'Dead', noActivity: 'No activity.', noEntities: 'No entities found.',
    factCount: '{count} facts', entity: 'Entity', includeCrossWorkspace: 'Include explicitly selected cross-workspace scope', selectFact: 'Select a fact to inspect trace and actions.', created: 'Created', high: 'High', medium: 'Medium', low: 'Low',
    correctClaim: 'Correct claim', forgetReason: 'Forget reason', manualCorrection: 'manual correction', manualForget: 'manual forget', typeDeleteToPurge: 'Type DELETE to purge', question: 'Question', answer: 'Answer', none: 'None',
    previewBackfillHint: 'Preview scans only Knowex workspace records and creates no jobs.', skipped: 'skipped', queuedLower: 'queued', loadingDiagnostics: 'Loading diagnostics...', diagnosticsRedacted: 'Diagnostics are redacted: {redacted}',
    purgeProfileTitle: 'Purge profile memory', purgeProfileBody: 'This permanently removes selected profile facts from canonical Markdown.', typeDeleteConfirm: 'Type DELETE to confirm', profile: 'Profile', workspace: 'Workspace', research: 'Research', fact: 'Fact', preference: 'Preference', commitment: 'Commitment', belief: 'Belief', event: 'Event',
    beliefsLowerPriority: 'Beliefs and inferences are recalled with lower priority than direct facts.', saveMemorySettings: 'Save Memory Settings', saving: 'Saving...', resumeExtraction: 'Resume extraction', pauseExtraction: 'Pause extraction', extractionRequiresProvider: 'Automatic extraction requires a configured provider.', selectConfiguredProvider: 'Select configured provider',
    localMarkdownConsent: 'Memory is disabled by default. Local Markdown storage, AI injection, and background extraction are separate choices.', active: 'Active', forgotten: 'Forgotten', superseded: 'Superseded', rememberThis: 'Remember this', useMemory: 'Use memory', memoryUsed: 'Memory used', workMode: 'Work mode', user_assertion: 'User assertion', direct_quote: 'Direct quote', grounded_synthesis: 'Grounded synthesis', inference: 'Inference'
  },
  'zh-CN': {
    saveCorrection: '保存修正', confirmForget: '确认忘记', confirmPurge: '确认永久删除', saved: '已保存到本机', savedPendingIndex: '已保存到本机，检索索引待协调。', forgetHint: '保留记录，但不再用于记忆召回。', purgeHint: '将从本地记忆中永久移除此事实，此操作无法撤销。',
    memory: '记忆', center: '记忆中心', overview: '概览', search: '搜索', entities: '实体', synthesize: '综合', backfill: '回填', activity: '活动', diagnostics: '诊断', remember: '记住', close: '关闭',
    disabled: '已停用', ready: '就绪', unavailable: '不可用', degraded: '降级', noFacts: '没有找到记忆事实。', query: '搜索记忆', details: '详情', source: '来源', forget: '忘记', purge: '永久删除', correct: '修正', notability: '重要性',
    citations: '引用', contradictions: '矛盾', gaps: '缺口', preview: '预览', start: '开始', pause: '暂停', cancel: '取消', rebuild: '重建', clear: '清空', retry: '重试',
    consent: '启用本地 Markdown 记忆', inject: '在 AI 请求中使用召回的记忆', extraction: '后台提取', enableExtraction: '启用后台提取', provider: '提取服务', annotations: '已保存批注', conversations: '已完成聊天', zotero: 'Zotero 导入', paused: '已暂停',
    privacy: '记忆保存在本地 Markdown 中。提取需要明确开启，只会把已持久化且符合条件的内容发送给选定服务。', save: '保存', claim: '事实表述', kind: '类型', scope: '范围', evidence: '证据', confirmation: '输入 DELETE 以确认。',
    providerBlocked: '服务被阻止或不可用。', identityConflict: '修复工作区身份冲突后才能跨工作区召回。', exportDiagnostics: '导出已脱敏诊断', loading: '正在加载', refresh: '刷新', status: '状态', aiInjection: 'AI 注入',
    on: '开启', off: '关闭', running: '运行中', queued: '排队中', idle: '空闲', previewed: '已预览', succeeded: '已成功', failed: '失败', cancelled: '已取消', completed: '已完成', blocked: '已阻塞', dead: '已终止', noActivity: '暂无活动。', noEntities: '没有找到实体。',
    factCount: '{count} 条事实', entity: '实体', includeCrossWorkspace: '包含明确选择的跨工作区范围', selectFact: '选择一条事实以查看溯源和操作。', created: '创建时间', high: '高', medium: '中', low: '低',
    correctClaim: '修正事实表述', forgetReason: '忘记原因', manualCorrection: '手动修正', manualForget: '手动忘记', typeDeleteToPurge: '输入 DELETE 以永久删除', question: '问题', answer: '回答', none: '无',
    previewBackfillHint: '预览只扫描 Knowex 工作区记录，不会创建任务。', skipped: '已跳过', queuedLower: '已排队', loadingDiagnostics: '正在加载诊断...', diagnosticsRedacted: '诊断已脱敏：{redacted}',
    purgeProfileTitle: '永久删除个人记忆', purgeProfileBody: '这会从 canonical Markdown 中永久移除选中的个人事实。', typeDeleteConfirm: '输入 DELETE 以确认', profile: '个人', workspace: '工作区', research: '研究', fact: '事实', preference: '偏好', commitment: '承诺', belief: '信念', event: '事件',
    beliefsLowerPriority: '信念和推断的召回优先级低于直接事实。', saveMemorySettings: '保存记忆设置', saving: '正在保存...', resumeExtraction: '继续提取', pauseExtraction: '暂停提取', extractionRequiresProvider: '自动提取需要选择已配置的服务。', selectConfiguredProvider: '选择已配置服务',
    localMarkdownConsent: '记忆默认关闭。本地 Markdown 存储、AI 注入和后台提取是相互独立的选择。', active: '有效', forgotten: '已忘记', superseded: '已替代', rememberThis: '记住这条', useMemory: '使用记忆', memoryUsed: '已使用记忆', workMode: '工作模式', user_assertion: '用户确认', direct_quote: '直接引文', grounded_synthesis: '有依据综合', inference: '推断'
  }
}
