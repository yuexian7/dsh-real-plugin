/**
 * System components: how they are grouped, what each one does, and what turning
 * it off would cost.
 *
 * Every `description` here is the package author's own `package.json`
 * description (or, where that is missing, their README summary), copied from
 * the installed app. `impact` is written from what the package registers — a
 * component that owns a service its consumers inject cannot simply be turned
 * off, and the impact line says which consumer loses what. Where the effect of
 * removal is not established by the package's own text or by its row's
 * `inject`/`disabled` handling in the shipped patch, `impact` stays undefined
 * and the panel shows no switch at all: an unexplained toggle is worse than a
 * missing one.
 *
 * `group` places the component in a functional section. The grouping follows
 * the comments the `dsh-base` patch itself uses and the seam/implementation
 * pairing its package names reveal (`X` abstract seam + `X-local` backend).
 */

/** Ordered functional sections. The order is the order the panel renders. */
export const GROUPS = [
  { id: 'core', title: '内核与服务骨架', description: '插件装载、会话存储、模型接入这些其它组件都要用的底座。' },
  { id: 'model', title: '模型与账号', description: '模型接入、账号授权和凭据。' },
  { id: 'agent', title: 'Agent 运行', description: 'Agent 主循环、系统提示、模式与上下文。' },
  { id: 'tools', title: '工具与执行', description: '模型可调用的工具、它们的执行管道与结果处理。' },
  { id: 'sandbox', title: '沙箱与权限', description: '命令与文件操作的边界、审批和权限预设。' },
  { id: 'web', title: '联网能力', description: '搜索与抓取。' },
  { id: 'session', title: '会话与上下文', description: '会话标题、压缩、项目规则与上下文装载。' },
  { id: 'extensions', title: '扩展与生态', description: '插件管理、技能、MCP、子 Agent、工作流。' },
  { id: 'ui', title: '界面与外观', description: 'Web/桌面界面的各个区块与设置页。' },
  { id: 'telemetry', title: '存储与遥测', description: '持久化、缓存与遥测。' },
]

/**
 * The Chinese face of each group. The English titles above are already short
 * nouns, so this table is what the zh locale actually shows; it exists as a
 * separate map so the group order stays defined by GROUPS alone.
 */
export const ZH_GROUPS = {
  core: { title: '内核与服务骨架', description: '插件装载、会话存储、模型接入这些其它组件都要用的底座。' },
  model: { title: '模型与账号', description: '模型接入、账号授权和凭据。' },
  agent: { title: 'Agent 运行', description: 'Agent 主循环、系统提示、模式与上下文。' },
  tools: { title: '工具与执行', description: '模型可调用的工具、它们的执行管道与结果处理。' },
  sandbox: { title: '沙箱与权限', description: '命令与文件操作的边界、审批和权限预设。' },
  web: { title: '联网能力', description: '搜索与抓取。' },
  session: { title: '会话与上下文', description: '会话标题、压缩、项目规则与上下文装载。' },
  extensions: { title: '扩展与生态', description: '插件管理、技能、MCP、子 Agent、工作流。' },
  ui: { title: '界面与外观', description: 'Web/桌面界面的各个区块与设置页。' },
  telemetry: { title: '存储与遥测', description: '持久化、缓存与遥测。' },
}

/**
 * Per-row facts the panel needs beyond the author description.
 *
 * `impact` explains what stops working when the row is disabled. `danger` marks
 * rows whose removal breaks the app shell rather than one feature, so the panel
 * can say so before the switch is used.
 */
export const ROWS = {
  // DSH 0.4: keep these rows read-only until their disable impact is verified.
  'auxiliary-model': { group: 'model' },
  'auxiliary-model-session-title': { group: 'model' },
  'auxiliary-model-timeline-report': { group: 'model' },
  'auxiliary-model-translation': { group: 'model' },
  'auxiliary-model-auto-review': { group: 'model' },
  'deepseek-auth': { group: 'model' },
  'session-data-persisted': { group: 'session' },
  'session-search-sqlite': { group: 'session' },
  'working-directory-context': { group: 'session' },
  'cli-account': { group: 'extensions' },
  'session-environment': { group: 'session' },
  'upstream-skills': { group: 'extensions' },
  'tool-registry-native': { group: 'tools' },
  'tool-registry-ptc': { group: 'tools' },
  'ui-file-actions': { group: 'ui' },
  'ui-context-menu': { group: 'ui' },
  'shared-texture': { group: 'ui' },
  'tool-session-control': { group: 'tools' },
  'ui-account-notifications': { group: 'ui' },
  'mcp-manager': { group: 'extensions' },
  'mcp-account': { group: 'extensions' },
  'script-realm': { group: 'ui' },
  'script-realm-iframe': { group: 'ui' },
  'authentication-token': { group: 'core' },
  'ui-responsive': { group: 'ui' },
  'ui-react': { group: 'ui' },
  'ui-slots': { group: 'ui' },
  'ui-primitives': { group: 'ui' },
  'ui-dockkit': { group: 'ui' },
  'ui-session-status': { group: 'ui' },
  'office-kit': { group: 'tools' },
  'ui-code-viewer': { group: 'ui' },
  'device-hub': { group: 'core' },
  'ui-device-info': { group: 'ui' },
  'remote-connection': { group: 'core' },
  'ui-connector-account': { group: 'ui' },
  'message-quotes': { group: 'ui' },
  'ui-file-drag': { group: 'ui' },
  'deliverable-file-references': { group: 'agent' },
  'action-cards': { group: 'ui' },
  'client-ui-action-cards': { group: 'ui' },
  'creation-recommendations': { group: 'extensions' },
  'client-ui-creation-recommendations': { group: 'ui' },
  'plugin-recommendations': { group: 'extensions' },
  'client-ui-plugin-recommendations': { group: 'ui' },
  'ui-directory-picker-browse': { group: 'ui' },
  'ui-directory-picker-native': { group: 'ui' },
  'input-trigger': { group: 'ui' },
  'client-commands': { group: 'ui' },
  'ui-session-panel': { group: 'ui' },
  'deepseek-chat-import': { group: 'session' },
  'ui-cua': { group: 'tools' },
  'cua-provider-registry': { group: 'tools' },
  'cua-macos': { group: 'tools' },
  'cua-windows': { group: 'tools' },
  'frame-forwarding': { group: 'ui' },
  'app-cast': { group: 'ui' },
  'cua-animations': { group: 'ui' },
  'preset-chat': { group: 'agent' },

  'tool-plugin-manager': {
    group: 'extensions',
    impact: '关闭后模型不再能用工具装卸插件与切换 bundle；Web 插件页仍可用。',
  },
  'plugin-manager': {
    group: 'extensions',
    impact: '关闭后「插件」页与插件管理能力整体消失，本插件依赖它读清单，届时本页也会报读取失败。',
    danger: true,
  },
  timer: {
    group: 'core',
    impact: '关闭后依赖 ctx.timer 的组件（超时、重试、去抖）全部拿不到定时能力，多数工具会直接失效。',
    danger: true,
  },
  hmr: {
    group: 'core',
    impact: '关闭后修改 profile 配置或插件代码不再热重载，需重启 DSH 才生效。',
  },
  llm: {
    group: 'model',
    impact: '关闭后没有任何模型可调用，Agent 无法运行。',
    danger: true,
  },
  'session': {
    group: 'core',
    impact: '关闭后会话无法读写，所有对话功能停止。',
    danger: true,
  },
  agent: {
    group: 'agent',
    impact: '关闭后 Agent 注册表与事件消失，所有对话停止。',
    danger: true,
  },
  'tools': {
    group: 'tools',
    impact: '关闭后工具注册表消失，模型看不到也调不动任何工具。',
    danger: true,
  },
  'system-prompt': {
    group: 'agent',
    impact: '关闭后系统提示无法组装，Agent 起不来。',
    danger: true,
  },
  'agent-loop': {
    group: 'agent',
    impact: '关闭后 Agent 主循环消失，无法开会话。',
    danger: true,
  },
  'llm-deepseek': {
    group: 'model',
    impact: '关闭后不能再用 DeepSeek API Key 登录与发现模型。',
  },
  'llm-deepseek-account': {
    group: 'model',
    impact: '关闭后不能用 DeepSeek 账号登录；用 API Key 的配置不受影响。',
  },
  'deepseek-account': {
    group: 'model',
    impact: '关闭后账号授权（浏览器 PKCE 登录）不可用。',
  },
  'credentials': {
    group: 'model',
    impact: '关闭后 $DSH_HOME/.env 里的凭据读不到，需要凭据的服务全部失效。',
    danger: true,
  },
  'web-search-deepseek': {
    group: 'web',
    impact: '关闭后内置的 DeepSeek 搜索后端不可用；若 web 行配的是 unified，其它后端仍会接手。',
  },
  'web-deepseek-api': {
    group: 'web',
    impact: '关闭后 DeepSeek 的搜索与抓取 API 后端都不可用。',
  },
  'web-fetch-http': {
    group: 'web',
    impact: '关闭后无法抓取网页内容，web_fetch 会失败。',
  },
  'tool-web': {
    group: 'web',
    impact: '关闭后模型没有 web_search / web_fetch 工具，联网搜索与抓取能力消失。',
  },
  web: {
    group: 'web',
    impact: '关闭后搜索与抓取的后端注册表消失，所有联网工具失效。',
    danger: true,
  },
  'tool-bash': {
    group: 'tools',
    impact: '关闭后模型没有 bash 工具，不能执行命令。',
  },
  'tool-pwsh': {
    group: 'tools',
    impact: '关闭后模型没有 pwsh 工具。',
  },
  'tool-jobs': {
    group: 'tools',
    impact: '关闭后后台任务的 job_output / job_list / job_kill 工具消失，已跑的任务仍在跑但无法取回结果。',
  },
  'tool-fs': {
    group: 'tools',
    impact: '关闭后模型不能读写文件（read / write / edit 消失）。',
  },
  'tool-fs-search': {
    group: 'tools',
    impact: '关闭后模型不能用 glob / grep 搜索文件。',
  },
  'fs-observation-policy': {
    group: 'tools',
    impact: '关闭后「改文件前必须先读」与版本守卫失效，编辑可能覆盖别处的改动。',
  },
  'fs-sandbox': {
    group: 'sandbox',
    impact: '关闭后文件读写不再受沙箱策略约束，写入可越出允许范围。',
    danger: true,
  },
  'tool-skill': {
    group: 'extensions',
    impact: '关闭后模型不能再按需加载技能。',
  },
  'skill': {
    group: 'extensions',
    impact: '关闭后技能注册表消失，技能面板读不到任何技能。',
  },
  'skill-filesystem': {
    group: 'extensions',
    impact: '关闭后磁盘上的技能不再被发现，技能面板会变空。',
  },
  'tool-todo': {
    group: 'tools',
    impact: '关闭后模型不能用 todo_write 记录任务清单。',
  },
  'tool-goal': {
    group: 'agent',
    impact: '关闭后模型不能读写目标（goal）。',
  },
  'goal': {
    group: 'agent',
    impact: '关闭后目标状态服务消失，进行中的目标无法推进。',
  },
  'plan-mode': {
    group: 'agent',
    impact: '关闭后没有计划模式，模型不会先出方案再动手。',
  },
  'token-meter': {
    group: 'session',
    impact: '关闭后无法统计 token 用量，自动压缩随之失效。',
  },
  'compaction-basic': {
    group: 'session',
    impact: '关闭后长对话不会被自动压缩，最终会超出模型上下文而失败。',
  },
  'tool-result-pruner': {
    group: 'session',
    impact: '关闭后超长的工具结果不再被裁剪，容易撑爆上下文。',
  },
  'spill-policy': {
    group: 'session',
    impact: '关闭后超长工具结果不会被转存成可回读的文件，只能被丢弃。',
  },
  'subagent': {
    group: 'extensions',
    impact: '关闭后不能派生子 Agent。',
  },
  'tool-subagent': {
    group: 'extensions',
    impact: '关闭后模型没有普通子 Agent 委派工具。',
  },
  'tool-subagent-fork': {
    group: 'extensions',
    impact: '关闭后模型不能派生继承当前上下文的子 Agent。',
  },
  'tool-workflow': {
    group: 'extensions',
    impact: '关闭后模型不能用 workflow 编排脚本批量调度子 Agent。',
  },
  'jobs': {
    group: 'core',
    impact: '关闭后后台任务注册表消失，长命令无法转后台。',
  },
  'approval': {
    group: 'sandbox',
    impact: '关闭后需要人工确认的操作拿不到审批通道，相关工具会直接拒绝执行。',
  },
  'permission': {
    group: 'sandbox',
    impact: '关闭后权限预设（只读/默认/完全访问）消失，界面上的权限选择项不再出现。',
  },
  'sandbox-policy': {
    group: 'sandbox',
    impact: '关闭后无法解析每次调用的沙箱策略，命令执行会被拒绝。',
  },
  'agent-instructions': {
    group: 'session',
    impact: '关闭后不再自动读取工作区的 AGENTS.md / CLAUDE.md，项目规则不会进入上下文。',
  },
  'session-title': {
    group: 'session',
    impact: '关闭后新会话没有自动标题，只能显示会话 ID。',
  },
  'commands': {
    group: 'extensions',
    impact: '关闭后插件注册的斜杠命令无法执行。',
  },
  mcp: {
    group: 'extensions',
    impact: '关闭后 MCP 服务器断连，其工具从模型视野消失；MCP 面板也会读不到连接状态。',
  },
  storage: {
    group: 'telemetry',
    impact: '关闭后所有基于 ctx.storage 的持久化失效，设置与缓存无法保存。',
    danger: true,
  },
  'storage-json': {
    group: 'telemetry',
    impact: '关闭后 JSON 存储后端消失，依赖它的域无法落盘。',
  },
  settings: {
    group: 'telemetry',
    impact: '关闭后设置读写通道消失，界面上的设置项不可用。',
  },
  'config-editor': {
    group: 'telemetry',
    impact: '关闭后本插件无法把配置写回 profile，配置按钮会失效。',
  },
  'session-persistence-jsonl': {
    group: 'telemetry',
    impact: '关闭后会话不再持久化到 JSONL，关掉 DSH 会话记录就丢了。',
    danger: true,
  },
  'session-query-sqlite': {
    group: 'telemetry',
    impact: '关闭后会话搜索与查询不可用。',
  },
  'session-projection-cache': {
    group: 'telemetry',
    impact: '关闭后投影缓存不落盘，重开会话需要重建，打开变慢。',
  },
  'session-projection': {
    group: 'telemetry',
    impact: '关闭后 UI 需要的会话投影表缺失，界面无法正确显示会话内容。',
    danger: true,
  },

  // ── web-app / desktop surface rows; official descriptions harvested from
  //    the installed app (see real-plugin-dev/harvest2.mjs). ──
  'ui-plugin-manager': {
    group: 'ui',
    impact: '关闭后「插件」页整个消失，本插件也无处安放。',
    danger: true,
  },
  'ui-plugin-market': {
    group: 'ui',
    impact: '关闭后「发现」标签消失，不能再从市场安装插件。',
  },
  'ui-chat': {
    group: 'ui',
    impact: '关闭后没有对话输入框和消息流，界面无法交流。',
    danger: true,
  },
  'ui-conversation': {
    group: 'ui',
    impact: '关闭后对话的渲染区块消失，消息无法展示。',
    danger: true,
  },
  'ui-session': {
    group: 'ui',
    impact: '关闭后会话列表与视图消失。',
  },
  'ui-sidebar': {
    group: 'ui',
    impact: '关闭后左侧边栏消失。',
    danger: true,
  },
  'ui-settings': {
    group: 'ui',
    impact: '关闭后「设置」页消失。',
  },
  'ui-theme': {
    group: 'ui',
    impact: '关闭后主题与颜色不再生效，界面回到默认外观。',
  },
  'ui-brand-official': {
    group: 'ui',
    impact: '关闭后侧栏的品牌标志将变回默认样式。',
  },
  'ui-shortcuts': {
    group: 'ui',
    impact: '关闭后快捷键设置页消失，已设快捷键不再生效。',
  },
  'ui-goal': {
    group: 'ui',
    impact: '关闭后目标（goal）显示与提醒消失。',
  },
  'ui-plan': {
    group: 'ui',
    impact: '关闭后计划模式的界面区块消失。',
  },
  'ui-jobs': {
    group: 'ui',
    impact: '关闭后后台任务面板消失，看不到运行中的任务。',
  },
  'ui-schedule': {
    group: 'ui',
    impact: '关闭后定时任务面板消失。',
  },
  'ui-subagent': {
    group: 'ui',
    impact: '关闭后子 Agent 运行视图消失。',
  },
  'ui-workflow-run': {
    group: 'ui',
    impact: '关闭后 workflow 运行视图消失。',
  },
  'ui-approval': {
    group: 'ui',
    impact: '关闭后审批对话框无法弹出，需要确认的操作会被卡住。',
  },
  'ui-attachment': {
    group: 'ui',
    impact: '关闭后附件上传与预览消失。',
  },
  'ui-renderer': {
    group: 'ui',
    impact: '关闭后 Markdown/代码块渲染失效，消息以纯文本显示。',
  },
  'ui-model-selection': {
    group: 'ui',
    impact: '关闭后不能选择模型。',
  },
  'ui-settings-models': {
    group: 'ui',
    impact: '关闭后模型设置页消失。',
  },
  'ui-settings-general': {
    group: 'ui',
    impact: '关闭后通用设置页消失。',
  },
  'ui-settings-account': {
    group: 'ui',
    impact: '关闭后账号设置页消失。',
  },
  'ui-settings-plugins': {
    group: 'ui',
    impact: '关闭后各插件的配置表单消失。',
  },
  'ui-settings-session-log': {
    group: 'ui',
    impact: '关闭后日志查看设置消失。',
  },
  'ui-settings-web-search': {
    group: 'ui',
    impact: '关闭后联网搜索设置页消失。',
  },
  'ui-open-in-app': {
    group: 'ui',
    impact: '关闭后「在应用中打开」入口消失。',
  },
  'ui-message-feedback': {
    group: 'ui',
    impact: '关闭后消息点赞/反馈按钮消失。',
  },
  'ui-sidebar-browser': {
    group: 'ui',
    impact: '关闭后侧栏浏览区块消失。',
  },
  'ui-sidebar-files': {
    group: 'ui',
    impact: '关闭后侧栏文件区消失。',
  },
  'ui-sidebar-terminal': {
    group: 'ui',
    impact: '关闭后侧栏终端区消失。',
  },
  'ui-sidebar-right': {
    group: 'ui',
    impact: '关闭后右侧栏消失。',
  },
  'ui-voice-input': {
    group: 'ui',
    impact: '关闭后语音输入按钮消失。',
  },
  'cot-translation': {
    group: 'ui',
    impact: '关闭后展开的推理不再提供机翻。',
  },
  'ui-agent-team': {
    group: 'ui',
    impact: '关闭后 Agent 团队视图消失。',
  },
  'speech-to-text': {
    group: 'ui',
    impact: '关闭后语音识别不可用。',
  },
  'speech-to-text-sensevoice': {
    group: 'ui',
    impact: '关闭后本地 SenseVoice 识别后端不可用。',
  },
  'api-speech-to-text': {
    group: 'ui',
    impact: '关闭后语音转文字的 API 通道不可用。',
  },
  translator: {
    group: 'ui',
    impact: '关闭后翻译功能不可用。',
  },

  // ── terminals ──
  pty: {
    group: 'tools',
    impact: '关闭后持久终端服务消失，终端面板与持久 shell 工具全部失效。',
    danger: true,
  },
  'terminal-bash': {
    group: 'tools',
    impact: '关闭后终端面板不能用 bash。',
  },
  'terminal-pwsh': {
    group: 'tools',
    impact: '关闭后终端面板不能用 PowerShell。',
  },
  'persistent-bash': {
    group: 'tools',
    impact: '关闭后模型没有持久 bash 会话工具。',
  },
  'persistent-pwsh': {
    group: 'tools',
    impact: '关闭后模型没有持久 PowerShell 会话工具。',
  },
  'tool-terminal': {
    group: 'tools',
    impact: '关闭后模型的终端操作工具消失。',
  },
  'tool-workspace-dependencies': {
    group: 'tools',
    impact: '关闭后模型查不到内置 Python/Node 路径，Office 处理会退化。',
  },
  'tool-session-query': {
    group: 'tools',
    impact: '关闭后模型不能搜索历史会话。',
  },
  'tool-ralph': {
    group: 'tools',
    impact: '关闭后 Ralph 循环工具消失。',
  },
  worktree: {
    group: 'tools',
    impact: '关闭后不能创建 Git 工作树副本。',
  },
  'tool-worktree': {
    group: 'tools',
    impact: '关闭后模型的 worktree 工具消失。',
  },

  // ── experimental extras, official descriptions harvested ──
  'agent-team': {
    group: 'extensions',
    impact: '关闭后 Agent 团队（多 Agent 协作）不可用。',
  },
  'tool-agent-team': {
    group: 'extensions',
    impact: '关闭后模型的团队协作工具消失。',
  },
  'auto-review': {
    group: 'sandbox',
    impact: '关闭后 Auto 权限模式失去逐工具复核，行为退回预设默认。',
  },
  'session-inspector': {
    group: 'session',
    impact: '关闭后事件检查器面板消失。',
  },
  'session-stats': {
    group: 'session',
    impact: '关闭后用量统计消失。',
  },
  'session-log-download': {
    group: 'session',
    impact: '关闭后不能导出会话日志。',
  },
  'skill-office': {
    group: 'extensions',
    impact: '关闭后 Office 文档技能不可用。',
  },
  'skill-badge': {
    group: 'extensions',
    impact: '关闭后徽章技能不可用。',
  },
  'office-to-pdf': {
    group: 'extensions',
    impact: '关闭后文档转 PDF 技能不可用。',
  },
  'harness-dev-context': {
    group: 'agent',
    impact: '关闭后 Agent 不再知道 DSH 安装位置与 GUI 地址。',
  },

  // ── the rest of the live roster: every row the probe reports that the
  //    catalog did not yet place. Groups follow the same functional seams as
  //    above; `danger` marks rows whose removal breaks the shell or a whole
  //    subsystem other rows inject. ──

  // ── core: 内核骨架与 Host Remote 载体 ──
  filesystem: {
    group: 'core',
    impact: '关闭后 ctx.fs 没有实现，读写工具、文件引用与附件全部拿不到文件系统。',
    danger: true,
  },
  subprocess: {
    group: 'core',
    impact: '关闭后没有任何子进程可用，命令执行、终端与沙箱执行器全部失效。',
    danger: true,
  },
  workspace: {
    group: 'core',
    impact: '关闭后工作区注册表消失，文件树、会话归属与文件读写接口都拿不到工作区根。',
    danger: true,
  },
  'workspace-controller': {
    group: 'core',
    impact: '关闭后界面列不出也打不开工作区（ctx.remote.workspace 命名空间消失）。',
    danger: true,
  },
  'workspace-files': {
    group: 'core',
    impact: '关闭后界面读不到工作区文件内容与目录列表，文件树与文档预览失效。',
  },
  modules: {
    group: 'core',
    impact: '关闭后客户端模块系统起不来，__DSH_BOOT__ 入口图无法装配，界面白屏。',
    danger: true,
  },
  connection: {
    group: 'core',
    impact: '关闭后浏览器与 Host 之间的 RPC 传输断开，界面拿不到任何数据。',
    danger: true,
  },
  webserver: {
    group: 'core',
    impact: '关闭后没有 HTTP 载体，浏览器打不开界面，/api 路由也不存在。',
    danger: true,
  },
  'web-runtime': {
    group: 'core',
    impact: '关闭后前端静态资源不再装配，浏览器拿不到界面 bundle。',
    danger: true,
  },
  'web-startup': {
    group: 'core',
    impact: '关闭后 webStartup 服务不存在，webserver、connection、web-runtime 注入失败，界面起不来。',
    danger: true,
  },
  'typert-gateway': {
    group: 'core',
    impact: '关闭后 Remote 调用没有宿主派发器，界面调不通任何 Host 方法。',
    danger: true,
  },
  typert: {
    group: 'core',
    impact: '关闭后 Remote 方法的 schema 注册表消失，网关与生成的客户端代码都拿不到方法定义。',
    danger: true,
  },
  'typert-loader': {
    group: 'core',
    impact: '关闭后生成的 Typert 包不再接入 Loader，Remote 方法找不到实现。',
  },
  'api-remotes': {
    group: 'core',
    impact: '关闭后客户端 Remote 服务注册层消失，会话、工作区、设置等控制器全部注册不上。',
    danger: true,
  },
  resources: {
    group: 'core',
    impact: '关闭后客户端统一资源模型消失，依赖 useResource 的界面区块都取不到数据。',
    danger: true,
  },
  'remote-access': {
    group: 'core',
    impact: '关闭后网关失去方法级访问控制，非属主 Peer 的 Remote 调用无法放行。',
  },
  'shell-env': {
    group: 'core',
    impact: '关闭后 DSH_WEB_URL 等管理式环境变量不再注入命令，工具里读不到这些变量。',
  },
  'directory-picker': {
    group: 'core',
    impact: '关闭后「选择目录」对话框不可用，新建工作区只能手填路径。',
  },
  'job-controller': {
    group: 'core',
    impact: '关闭后界面拿不到后台任务的观察流，任务面板没有数据。',
  },
  'settings-controller': {
    group: 'core',
    impact: '关闭后界面读写设置的 Remote 通道消失，设置页读不到也改不了。',
  },
  'session-controller': {
    group: 'core',
    impact: '关闭后会话无法打开或控制（ctx.remote 会话命名空间消失），对话界面直接不可用。',
    danger: true,
  },
  'client-hmr': {
    group: 'core',
    impact: '关闭后改 Web 客户端代码不会热重载，需要刷新页面或重启。',
  },
  schedule: {
    group: 'core',
    impact: '关闭后定时任务服务消失，已排定的任务不再触发，任务面板也变空。',
  },
  acp: {
    group: 'core',
    impact: '关闭后 ACP（Agent Client Protocol）模式不可用，外部编辑器无法通过 stdio 驱动 Agent。',
  },
  'acp-app-startup': {
    group: 'core',
    impact: '关闭后 ACP 模式进程的启动配置不再装配（stdio 与进程生命周期）。',
  },
  'headless-startup': {
    group: 'core',
    impact: '关闭后 headless 模式进程的启动配置不再装配，一次性执行入口起不来。',
  },
  'headless-runner': {
    group: 'core',
    impact: '关闭后 dsh 的一次性执行入口（无 Host、无 HTTP）不可用。',
  },
  'sdk-app-startup': {
    group: 'core',
    impact: '关闭后 SDK 模式进程的启动配置不再装配（stdio JSON-RPC 与生命周期）。',
  },
  'sdk-jsonrpc-server': {
    group: 'core',
    impact: '关闭后进程外的 SDK 客户端连不上 stdio JSON-RPC 服务。',
  },

  // ── model: 模型与账号 ──
  'llm-retry': {
    group: 'model',
    impact: '关闭后模型请求失败不再自动重试，网络抖动会直接报错。',
  },
  'agent-default-model': {
    group: 'model',
    impact: '关闭后各入口没有共享的默认模型，新建会话得每次手选。',
  },
  authorization: {
    group: 'model',
    impact: '关闭后插件发起的授权流程不可用，对话里索取到的账号凭据落不了盘。',
  },
  'account-controller': {
    group: 'model',
    impact: '关闭后账号设置页读不到登录状态，也不能登录或登出。',
  },
  'deepseek-llm-api-extensions': {
    group: 'model',
    impact: '关闭后官方 DeepSeek 适配器不再附加增量请求字段（会话日志、插件清单）。',
  },
  'llm-pi-ai': {
    group: 'model',
    impact: '关闭后基于 pi-ai 的 DeepSeek 适配器不可用。',
  },

  // ── agent: Agent 运行 ──
  'command-goal': {
    group: 'agent',
    impact: '关闭后 /goal 斜杠命令消失，不能在会话里设定或清除目标。',
  },
  'goal-round-driver': {
    group: 'agent',
    impact: '关闭后目标不会自动续行，目标流程停在原地。',
  },
  'user-questions': {
    group: 'agent',
    impact: '关闭后 Agent 运行中不能再向人提问（ask_user_question 通道消失）。',
  },
  'repeat-tool-reminder': {
    group: 'agent',
    impact: '关闭后 Agent 在同一个工具调用上打转时不再收到提醒。',
  },
  'agent-preset-registry': {
    group: 'agent',
    impact: '关闭后会话模式注册表消失，新建会话解析不到预设，开不了会话。',
    danger: true,
  },
  'preset-standard': {
    group: 'agent',
    impact: '关闭后没有「标准」会话模式，新会话选不到它。',
  },
  'preset-ptc': {
    group: 'agent',
    impact: '关闭后没有「PTC」会话模式，不能用程序化工具模式开会话。',
  },
  'preset-minimal': {
    group: 'agent',
    impact: '关闭后没有「极简」会话模式。',
  },
  'preset-cordis': {
    group: 'agent',
    impact: '关闭后没有「Cordis」会话模式，插件开发模式选不到。',
  },

  // ── tools: 工具与执行 ──
  'optional-terminal-registry': {
    group: 'tools',
    impact: '关闭后持久终端注册表消失，终端面板与持久 shell 工具失效。',
  },
  'optional-terminal-bash': {
    group: 'tools',
    impact: '关闭后终端面板与持久 shell 工具不能起 bash。',
  },
  'optional-terminal-pwsh': {
    group: 'tools',
    impact: '关闭后终端面板与持久 shell 工具不能起 PowerShell。',
  },
  'optional-tool-session-query': {
    group: 'tools',
    impact: '关闭后模型不能搜索历史会话的事件与记录。',
  },
  'optional-tool-terminal': {
    group: 'tools',
    impact: '关闭后模型没有六个持久 PTY 终端工具。',
  },
  'tool-working-directory': {
    group: 'tools',
    impact: '关闭后模型不能读取或切换当前会话的工作目录。',
  },
  'workspace-dependencies': {
    group: 'tools',
    impact: '关闭后模型查不到内置 Python/Node/pnpm 路径，脚本与 Office 处理会退化。',
  },
  'timeout-policy': {
    group: 'tools',
    impact: '关闭后工具调用没有单次期限，卡住的调用不会自动超时返回。',
  },
  'terminal-controller': {
    group: 'tools',
    impact: '关闭后终端面板列不出也建不了 PTY 会话。',
  },
  'ptc-runtime': {
    group: 'tools',
    impact: '关闭后 Node PTC 运行时不执行，ptc 模式下工具调用失败。',
  },

  // ── sandbox: 沙箱 ──
  sandbox: {
    group: 'sandbox',
    impact: '关闭后命令执行器拿不到沙箱，bash/PowerShell 与所有沙箱化执行直接不可用。',
    danger: true,
  },
  'bash-sandbox': {
    group: 'sandbox',
    impact: '关闭后没有经 ctx.sandbox 限制的 bash 执行器，沙箱化 bash 调用不可用。',
  },
  'pwsh-sandbox': {
    group: 'sandbox',
    impact: '关闭后没有经 ctx.sandbox 限制的 PowerShell 执行器，沙箱化 pwsh 调用不可用。',
  },

  // ── session: 会话与上下文 ──
  'working-directory': {
    group: 'session',
    impact: '关闭后会话工作目录不再持久化、也不进模型上下文，重开会话回到默认目录。',
  },
  'optional-session-title-all-prompts': {
    group: 'session',
    impact: '关闭后没有按全部用户消息命名会话的标题提供器，标题退回首条消息规则。',
  },
  'session-title-llm': {
    group: 'session',
    impact: '关闭后新会话不再用模型生成标题，退回按首条消息截取。',
  },
  'session-checkpoint-policy': {
    group: 'session',
    impact: '关闭后模型请求与工具副作用前不再写检查点，崩溃会丢掉这一段会话。',
  },
  'session-turn-outline': {
    group: 'session',
    impact: '关闭后对话轮次目录没有数据，轮次导航失效。',
  },
  'session-reference': {
    group: 'session',
    impact: '关闭后不能把其它会话作为引用带进当前对话。',
  },
  'workspace-changes': {
    group: 'session',
    impact: '关闭后会话里看不到改动摘要与文件差异对比。',
  },
  'image-offload': {
    group: 'session',
    impact: '关闭后超限的历史图片不会被换成占位符，图片多的会话会一直请求失败。',
  },
  'spill-local': {
    group: 'session',
    impact: '关闭后超长工具结果无法转存成本地文件，回读失败。',
  },
  'file-reference-local': {
    group: 'session',
    impact: '关闭后输入框的 @ 文件引用与模糊索引失效。',
  },
  'command-compact': {
    group: 'session',
    impact: '关闭后没有 /compact 命令，不能手动压缩上下文。',
  },

  // ── extensions: 扩展与生态 ──
  'plugin-market': {
    group: 'extensions',
    impact: '关闭后「发现」页与 plugin_market 工具失去市场索引，装不了市场插件。',
  },
  'plugin-inventory': {
    group: 'extensions',
    impact: '关闭后插件清单服务读不到活跃 Loader 条目，插件页会报读取失败。',
  },
  'plugin-package-inventory-deepseek': {
    group: 'extensions',
    impact: '关闭后官方 API 请求不再携带插件包清单。',
  },
  'cordis-inspect-providers': {
    group: 'extensions',
    impact: '关闭后模型不能只读地检查插件运行时 API（tool-cordis 拿不到 provider）。',
  },
  'cordis-host-runner': {
    group: 'extensions',
    impact: '关闭后动态插件在 Host 端无法运行，服务端插件卡片失效。',
  },
  'cordis-client-runner': {
    group: 'extensions',
    impact: '关闭后动态插件在浏览器端无法运行。',
  },
  'experimental-inspector': {
    group: 'extensions',
    impact: '关闭后模型不能检查 Harness 运行时的插件 API。',
  },
  'workflow-ptc': {
    group: 'extensions',
    impact: '关闭后 workflow 执行引擎消失，workflow 工具无法编排子 Agent。',
  },
  'optional-ralph-workflow': {
    group: 'extensions',
    impact: '关闭后 Ralph 循环的 workflow 编排不可用。',
  },
  'subagent-spawn-in-process': {
    group: 'extensions',
    impact: '关闭后不能新建独立子 Agent（spawn 后端消失）。',
  },
  'subagent-fork-in-process': {
    group: 'extensions',
    impact: '关闭后不能派生继承当前上下文的子 Agent。',
  },
  'tool-subagent-control': {
    group: 'extensions',
    impact: '关闭后模型没有 send_message / interrupt_agent / list_agents，不能续接或中断子 Agent。',
  },
  'tool-subagent-list-agents': {
    group: 'extensions',
    impact: '关闭后模型不能用 list_agents 列出子 Agent 树。',
  },
  'subagent-model-selection-settings': {
    group: 'extensions',
    impact: '关闭后委派工具读不到子 Agent 的模型选择，只能全用默认模型。',
  },
  'mcp-resources': {
    group: 'extensions',
    impact: '关闭后模型不能发现与读取 MCP 资源。',
  },
  'command-feedback': {
    group: 'extensions',
    impact: '关闭后 /feedback 斜杠命令与反馈事件消失。',
  },

  // ── telemetry: 存储与遥测 ──
  sessions: {
    group: 'telemetry',
    impact: '关闭后基于 JSONL 的会话持久化后端不可用，会话落不了盘。',
  },
  'attachment-local': {
    group: 'telemetry',
    impact: '关闭后附件存储不可用，上传图片与文件会失败。',
  },
  'storage-domain': {
    group: 'telemetry',
    impact: '关闭后带 schema 校验的域存储消失，插件的设置与缓存域写不了。',
  },
  'optional-session-query-sqlite': {
    group: 'telemetry',
    impact: '关闭后会话搜索没有实现，历史会话全文检索不可用。',
  },
  'session-telemetry-otel': {
    group: 'telemetry',
    impact: '关闭后经反馈授权的会话日志不再上传。',
  },
  'desktop-product-telemetry': {
    group: 'telemetry',
    impact: '关闭后桌面端产品事件不再上报。',
  },
  'product-analytics': {
    group: 'telemetry',
    impact: '关闭后客户端不再采集桌面使用统计事件。',
  },
  otel: {
    group: 'telemetry',
    impact: '关闭后 OTLP 上报通道消失，普通事件与会话日志都不再外发。',
  },
  'session-log-deepseek': {
    group: 'telemetry',
    impact: '关闭后会话日志不再随官方 DeepSeek 请求增量上传。',
  },

  // ── ui: 界面区块 ──
  'ui-layout': {
    group: 'ui',
    impact: '关闭后应用外壳布局消失，各界面区块无处挂载，界面无法使用。',
    danger: true,
  },
  'ui-tool': {
    group: 'ui',
    impact: '关闭后工具调用的卡片不再渲染，界面上看不到执行过程。',
  },
  'ui-workspace': {
    group: 'ui',
    impact: '关闭后工作区选择与切换界面消失。',
  },
  'ui-skill': {
    group: 'ui',
    impact: '关闭后技能引用与展示区块消失。',
  },
  'ui-commands': {
    group: 'ui',
    impact: '关闭后 / 斜杠命令的选择面板消失，命令只能盲打。',
  },
  'ui-cordis': {
    group: 'ui',
    impact: '关闭后动态插件运行卡片消失。',
  },
  'ui-deepseek-model-label-1017': {
    group: 'ui',
    impact: '关闭后模型选择里的 1017 官方临时徽标不再显示。',
  },
  'ui-settings-shell': {
    group: 'ui',
    impact: '关闭后界面外壳设置页消失。',
  },
  'ui-settings-plugin-inventory': {
    group: 'ui',
    impact: '关闭后内置插件清单设置页消失。',
  },
  'ui-settings-subagent': {
    group: 'ui',
    impact: '关闭后子 Agent 设置页消失。',
  },
  'ui-settings-agent-loop': {
    group: 'ui',
    impact: '关闭后 Agent 循环设置页消失。',
  },
  'ui-secret-mask': {
    group: 'ui',
    impact: '关闭后凭据在界面上不再遮罩，明文可见。',
  },
  'ui-permission': {
    group: 'ui',
    impact: '关闭后权限模式（只读/默认/完全访问）的选择界面消失。',
  },
  'ui-agent-preset': {
    group: 'ui',
    impact: '关闭后会话模式（预设）选择器消失。',
  },
  'ui-user-questions': {
    group: 'ui',
    impact: '关闭后向用户提问的问答卡片不再弹出。',
  },
  'ui-trajectory': {
    group: 'ui',
    impact: '关闭后运行轨迹视图消失。',
  },
  'ui-input-trigger': {
    group: 'ui',
    impact: '关闭后输入框的触发联想（@ 引用等）失效。',
  },
  'ui-sidebar-documentpreview': {
    group: 'ui',
    impact: '关闭后右侧栏的文档预览页签消失。',
  },
  'ui-deliverables': {
    group: 'ui',
    impact: '关闭后文件变更与交付物展示区块消失。',
  },
  'ui-reference': {
    group: 'ui',
    impact: '关闭后输入框里的文件与会话引用胶囊消失。',
  },
  'open-in-app': {
    group: 'ui',
    impact: '关闭后「在应用中打开」按钮点了没反应（Host 服务消失）。',
  },
  'message-feedback': {
    group: 'ui',
    impact: '关闭后消息反馈的记录与读取通道消失，点赞/反馈存不下来。',
  },
  'file-upload': {
    group: 'ui',
    impact: '关闭后拖拽与粘贴上传附件不可用。',
  },
  locale: {
    group: 'ui',
    impact: '关闭后界面语言词典与切换失效，文案退回键名或英文。',
  },
  shortcuts: {
    group: 'ui',
    impact: '关闭后键盘命令注册表消失，快捷键全部不响应。',
  },
  'entry-customization': {
    group: 'ui',
    impact: '关闭后不能自定义左栏、会话视图与右栏的插件入口，也不能从界面快捷创建插件。',
  },
}

/** Rows whose identity is worth showing even when they are not in ROWS. */
export function rowFacts(rowId) {
  return ROWS[rowId] ?? {}
}
