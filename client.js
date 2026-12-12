/**
 * Real Plugin — browser half.
 *
 * Seats (all of them inside DSH's own 插件 page by default):
 *   1. `plugins.tab` entries — 系统插件 / 官方插件 / 会话插件 / 社区插件, plus
 *      MCP 服务器 and 技能 Skill. DSH's 已安装 tab is hard-coded first, so every
 *      contributed tab lands to its right, and 发现 (order omitted = 0) follows.
 *   2. `sidebar.panellist` + `main` — the same two extension panels in the home
 *      sidebar, but only when the user switches them on in this plugin's own
 *      configuration page (`plugins.bundle.config`). Default is off, so a fresh
 *      install adds no sidebar buttons.
 *   3. `plugins.bundle.config` — the configuration card holding those switches.
 *
 * Why tabs rather than replacing the shipped page: its nine `plugins.*` child
 * slots are declared by that single `main/plugins` registration, and slot
 * declarations are globally exclusive — a second registration cannot
 * re-declare them, so a replacement would silently lose 发现 and every plugin's
 * own configuration page. Riding beside it keeps those working, and switching
 * this plugin off restores the original page exactly.
 *
 * Look: the host's own `dsh-client-ui-primitives` (Button, Switch, Tag, Input,
 * Modal, Tooltip, Menu, StateDot, SegmentedTabs, Toast) with the metrics from
 * the shipped plugin page's stylesheet, so spacing, hover and animation are the
 * same controls the page itself uses. Each primitive falls back to an
 * equivalent local element when an older host does not export it.
 *
 * Data:
 *   - plugins and bundles come from DSH's own `pluginManager` remote, the same
 *     channel the shipped page uses. Install, toggle and uninstall stay DSH's
 *     own — this plugin adds no second installation machinery.
 *   - preset compositions, MCP servers, skills, per-tool switches and panel
 *     placement come from this plugin's Host routes, which re-read the live
 *     Loader on every request, so a change made by any other tool shows up on
 *     the next read.
 */

window.__ModuleLoader__.load({
  id: 'dsh-real-plugin',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useRef, useMemo } = React

    // Host-injected: external at build time, so on an older host the module
    // resolves but a newer named export is simply undefined.
    let hostUi = {}
    try { hostUi = require('@deepseek-ai/dsh-client-ui-primitives') ?? {} } catch { hostUi = {} }

    const NS = 'real-plugin'
    const API = '/dsh-real-plugin'
    const PANEL_MCP = 'real-plugin-mcp'
    const PANEL_SKILLS = 'real-plugin-skills'

    // ─── dictionaries ──────────────────────────────────────────────────────

    const zh = {
      tabSystem: '系统插件',
      tabOfficial: '官方插件',
      tabPreset: '会话插件',
      tabCommunity: '社区插件',
      tabMcp: 'MCP 服务器',
      tabSkills: '技能 Skill',
      navMcp: 'MCP 服务器',
      navSkills: '技能 Skill',
      loading: '读取中…',
      refresh: '刷新',
      failed: '读取失败',
      empty: '这里还没有内容。',
      resetDefaults: '恢复默认设置',
      resetDefaultsDone: '已恢复 {reset} 个组件的默认配置；{untouched} 个你手写的配置未改动。',
      resetDefaultsFailed: '已恢复 {reset} 个；{failed} 个恢复失败，详情见弹窗提示。',
      resetDefaultsConfirm: '只把本插件改过的组件配置恢复为默认值。你在 profile 里手写的配置、以及所有组件的停用/启用状态都不会被动。',
      systemHint: 'DSH 自带的内核组件，按功能分组。多数可以关闭，但请谨慎停用：界面、存储、模型这类底层组件会直接影响整个应用。',
      systemHintCount: '共 {total} 个组件，其中 {configurable} 个可以在这里直接配置。',
      hiddenDefaults: '另有 {count} 个组件是官方组合默认停用的，未列出。',
      checkUpdates: '检查更新',
      checkedUpdates: '已检查',
      checkingUpdates: '正在检查更新…',
      updateCheckProgress: '正在检查更新…已检查 {checked}/{total} 个插件',
      updateCheckFailed: '检查更新失败',
      updateNone: '所有插件都是最新版本。',
      updateAvailableTitle: '有 {count} 个插件有更新：',
      updateUnknown: '另有 {count} 个插件暂时无法确认是否有更新（源不可达或无法比较版本）。',
      updateButton: '更新',
      updateChecking: '正在校验目标版本…',
      updateRemoving: '正在卸载旧版本…',
      updateInstalling: '正在下载并安装新版本…',
      updateRestoring: '正在装回旧版本…',
      updateApplying: '正在应用更新…',
      updateDone: '更新完成。',
      updateDoneRestart: '更新完成，重启 DSH 后生效。',
      updateFailed: '更新失败',
      updateRolledBack: '更新没有成功，已自动装回旧版本，插件没有丢失。',
      updateRolledBackVersion: '更新没有成功，已自动装回旧版本 {version}，插件没有丢失。',
      updateRollbackFailed: '更新失败，而且自动装回旧版本也没成功。请用「添加插件」手动装回：{spec}',
      updateKept: '插件仍在，当前版本 {version}。',
      updateUnsupported: '当前运行的宿主还没有更新检查功能，重启 DSH 后即可使用。',
      updateAll: '全部更新',
      updateAllRunning: '正在按顺序更新 {done}/{total}…',
      updateAllDone: '全部更新完成：{updated}/{total} 个插件已更新。',
      updateAllPartial: '全部更新结束：{updated}/{total} 个成功，{failed} 个失败。',
      updateAllRestart: '重启 DSH 后生效。',
      updateAllFailed: '全部更新失败',
      updateAllNone: '没有需要更新的插件。',
      updateAllRunningItem: '正在更新 {title}（第 {index}/{total} 个）…',
      updateRepairs: '已自动处理：{steps}',
      repairDisableBeforeRemove: '先停用再卸载',
      repairRetryRemove: '重试卸载（{kind}）',
      repairRemoveDuplicate: '清掉重复依赖后重装',
      repairApproveBuilds: '允许构建脚本：{names}',
      repairRetryNetwork: '网络失败后重试',
      repairRetryApproval: '重新读取待批准的构建',
      repairRollback: '已恢复旧版本',
      repairFallbackRestore: '用原始安装规格装回（{spec}）',
      repairDshUpdate: '改用 DSH 自己的更新流程（先校验目标，失败自动装回）',
      updateNeedsRestart: '需要重启 DSH 才能完成卸载：插件模块仍在运行。重启后再点一次更新即可。',
      takeoverDisabled: '被停用',
      takeoverConfig: '被配置接管',
      takeoverReplace: '被模块替换',
      takeoverUnknown: '被接管',
      takeoverBy: '接管者',
      lockedManagement: 'DSH 管理，不可停用',
      lockedUnaddressable: '没有可写的配置行，不可停用',
      dangerGroupNote: '本组里有停用后会波及整个应用的组件，停用前请确认影响。',
      noSwitch: '不可停用',
      noImpactText: '官方描述里没有写清关闭后的影响，因此这里不提供开关。',
      officialHint: 'DSH 自带的插件（含实验性与按需安装），可以停用和配置；随安装携带，不可卸载。',
      communityHint: '从社区安装或自己开发的插件，可以停用、配置和卸载。',
      presetHint: '会话模式卡片。点“插件清单”进入该模式的清单页，左上角返回。',
      presetBuiltIn: 'DSH 自带',
      presetCustom: '自定义',
      presetDefault: '默认',
      presetBroken: '加载失败',
      presetPlugins: '插件清单',
      back: '返回',
      presetReadOnly: 'DSH 自带的会话模式只读：清单如实展示，不加停用与删除按钮；要改请到对应插件处。',
      presetRowHelp: '自定义模式的清单存在 profile 配置里：这里的开关与移除只影响该模式，对新会话生效，不影响全局同名插件。',
      presetRemoveRow: '从本模式移除',
      configure: '配置',
      configureHint: '在 DSH 原插件页中打开这个包的配置。',
      uninstall: '卸载',
      install: '安装',
      installing: '处理中…',
      confirmUninstall: '确定卸载这个插件？文件会被移除；Real Plugin 自己的状态文件会保留，下次装回还在。',
      confirmRemoveSkill: '确定删除这个技能目录？文件会被永久删除，无法恢复。',
      add: '添加',
      addPlugin: '添加插件',
      addPluginHint: 'npm 包名、Git 地址、或本地目录（link:…）',
      approveBuilds: '允许脚本并重试',
      pendingBuilds: '依赖需要允许运行安装脚本：',
      rowCount: '组件',
      tools: '工具',
      noTools: '没有可见工具（可能未连接成功）。',
      mcpHint: '手动添加的排在前面；插件自带的 MCP 跟随其插件启停，不能在这里单独卸载。',
      mcpManual: '手动添加',
      mcpOwn: 'Real Plugin 添加',
      mcpFromPlugin: '插件自带',
      mcpAdd: '添加 MCP 服务器',
      mcpEdit: '编辑',
      mcpSave: '保存',
      mcpName: '名称',
      mcpNameHint: '字母、数字、下划线、短横线，1–32 字符',
      mcpTransport: '运行方式',
      mcpTransportHint: 'DSH 的 MCP 客户端只支持这两种：本地命令（stdio）与 Streamable HTTP。',
      mcpCommand: '命令',
      mcpArgs: '参数（每行一个）',
      mcpUrl: 'URL',
      mcpHeaders: '请求头（每行 KEY=VALUE）',
      mcpEnv: '环境变量（每行 KEY=VALUE）',
      mcpCwd: '工作目录（可选）',
      mcpEnabled: '启用',
      locked: '只读',
      mcpPluginOwned: '这个 MCP 服务器由插件声明，请停用或卸载它的宿主插件。',
      mcpDynamicRow: '这个 MCP row 带有动态配置（!!js），请直接在 profile 配置里编辑。',
      mcpNeedName: '请填写名称。',
      mcpNeedCommand: '请填写命令。',
      mcpNeedUrl: '请填写 http(s) URL。',
      mcpInvalidName: '名称只能使用字母、数字、下划线、短横线，1–32 字符。',
      skillsHint: '手动添加的排在前面；插件自带的技能跟随其插件启停。技能不做编辑：请直接打开技能目录改文件。',
      skillManual: '手动添加',
      skillFromPlugin: '插件自带',
      skillLinked: '链接',
      skillCopy: '副本',
      skillRemove: '删除',
      skillOpen: '打开目录',
      skillUserOnly: '仅人工可用',
      skillModelOnly: '仅模型可用',
      skillToggleHint: '停用后，模型和斜杠命令都不会再看到它。',
      promptTitle: 'DSH 系统提示词',
      promptDocsTitle: '提示词文档',
      promptFoldersTitle: '所在文件夹',
      promptSectionsTitle: '系统提示词段落',
      promptPersonaTitle: '人设前缀与后缀',
      promptDocsHint: 'DSH 会把这些文件拼进系统提示词，改完保存立即生效。',
      promptFoldersHint: '每个提示词文档所在的位置，点右侧按钮直接在文件管理器里打开。',
      promptSectionsHint: '运行时由各插件注册的系统提示词段落，这里只读。',
      promptPersonaHint: '人设前缀与后缀会包住系统提示词的两端。',
      promptOpenFolder: '打开文件夹',
      promptEdit: '编辑',
      promptScopeGlobal: '全局',
      promptScopeProject: '项目',
      promptNoDocuments: '没有找到提示词文档。',
      promptNoSections: '这个宿主没有装配提示词段落。',
      promptNoPersona: '这个宿主没有提供人设配置。',
      promptFolderOpened: '已打开文件夹。',
      promptPrefixLabel: '人设前缀',
      promptSuffixLabel: '人设后缀',
      settingsTitle: 'Real Plugin',
      settingsLead: 'MCP 服务器与技能面板默认只在「插件」页里；这里可以把它们额外放到首页侧栏。',
      sidebarMcpLabel: '把 MCP 服务器面板放到侧栏',
      sidebarMcpHint: '开启后首页侧栏多一个图标，进入独立的 MCP 管理页。',
      sidebarSkillsLabel: '把技能 Skill 面板放到侧栏',
      sidebarSkillsHint: '开启后首页侧栏多一个图标，进入独立的技能管理页。',
      settingsSaved: '已保存侧栏设置。',
      applied: '已生效',
      restart: '已保存；需要重启 DSH 才能完全生效',
      applyFailed: '操作未生效',
      saved: '已完成',
      expand: '展开',
      collapse: '收回',
      dismiss: '知道了',
      pendingRestart: '{count} 个插件待重启后生效',
      pendingReload: '{count} 个设置待刷新页面后生效',
      save: '保存',
      saving: '保存中…',
      reset: '还原',
      invalidJson: 'JSON 格式不正确',
      configMustBeObject: '配置必须是一个 JSON 对象。',
      noSchemaHint: '这个组件没有声明配置 schema，写入的值会被忽略；这里只用于查看当前值。',
      skillLibrary: '打开技能库文件夹',
      rowEditYaml: '编辑 YAML',
      rowYamlHint: '这一行的配置就写在它的会话模式声明里。注意缩进：每行都会自动缩进到 config: 之下。',
      close: '关闭',
      statusStopped: '已停用',
      statusFailed: '异常',
      statusRunning: '运行中',
      statusNotLoaded: '未加载',
      notRemovable: '随安装携带',
      refreshed: '已刷新',
      disabledBy: '被 {name} 停用',
      disabledByUser: '被用户停用',
      installed: '已安装并启用 {name}。',
      installRestart: '已安装 {name}；需要重启 DSH 才能完全生效。',
      installNotListed: 'DSH 报告已安装 {name}，但列表里没有它。请点「刷新」确认；仍然没有就说明安装被回滚了。',
      installNoAnswer: '安装没有返回任何结果。',
      installCancelled: '安装已取消。',
      errInvalidSpec: '插件名不能为空，也不能以 - 开头。',
      errAlreadyInstalled: '这个插件已经装过了（在依赖里），只是没启用——回到列表把它的开关打开就行。',
      errNotBundle: '这个包不是 DSH 插件（缺少 dsh.bundle 声明），安装已回滚。',
      errAmbiguousInstall: '这次改动涉及不止一个包，无法确定装的是哪一个；请一个一个安装。',
      errIncompatibleVersion: '当前 DSH 版本不接受这个插件要求的版本。',
      errStopProfile: '请先停止这个 profile 再安装。',
      errBundleInUse: '有正在运行的会话使用这个插件；请先结束它们。',
      errStaleApproval: '需要放行的安装脚本清单已过期，请重新提交安装。',
      errUnknownPlugin: '找不到这个插件行。',
      errNotRemovable: '随安装携带的插件不能卸载。',
      errManagementRequired: '这一项只能由 DSH 自己的管理入口改动。',
      errOperation: '安装失败。',
    }

    const en = {
      tabSystem: 'System',
      tabOfficial: 'Official',
      tabPreset: 'Presets',
      tabCommunity: 'Community',
      tabMcp: 'MCP servers',
      tabSkills: 'Skills',
      navMcp: 'MCP servers',
      navSkills: 'Skills',
      loading: 'Loading…',
      refresh: 'Refresh',
      failed: 'Failed to load',
      empty: 'Nothing here yet.',
      resetDefaults: 'Restore defaults',
      resetDefaultsDone: 'Restored {reset} component(s); {untouched} hand-written setting(s) left alone.',
      resetDefaultsFailed: 'Restored {reset}; {failed} failed to restore.',
      resetDefaultsConfirm: 'Restore the defaults only for components this panel configured. Hand-written profile settings and every enabled/disabled state stay as they are.',
      systemHint: 'Core components that ship with DSH, grouped by what they do. Most can be switched off, but do so with care: the shell, storage and model components affect the whole app.',
      systemHintCount: '{total} components, {configurable} of them configurable right here.',
      hiddenDefaults: 'Another {count} components are switched off by the official composition itself, so they are not listed.',
      checkUpdates: 'Check for updates',
      checkedUpdates: 'Checked',
      checkingUpdates: 'Checking for updates…',
      updateCheckProgress: 'Checking for updates… {checked}/{total} plugins checked',
      updateCheckFailed: 'Update check failed',
      updateNone: 'All plugins are up to date.',
      updateAvailableTitle: '{count} plugins have updates:',
      updateUnknown: '{count} more plugins could not be checked (source unreachable or versions not comparable).',
      updateButton: 'Update',
      updateChecking: 'Checking the target version…',
      updateRemoving: 'Removing the old version…',
      updateInstalling: 'Downloading and installing the new version…',
      updateRestoring: 'Putting the old version back…',
      updateApplying: 'Applying the update…',
      updateDone: 'Update complete.',
      updateDoneRestart: 'Update complete. Restart DSH for it to take effect.',
      updateFailed: 'Update failed',
      updateRolledBack: 'The update did not succeed; the old version is back and nothing was lost.',
      updateRolledBackVersion: 'The update did not succeed; version {version} is back and nothing was lost.',
      updateRollbackFailed: 'The update failed and restoring the old version did not work. Reinstall it manually via Add plugin: {spec}',
      updateKept: 'The plugin is still installed, at version {version}.',
      updateUnsupported: 'The running host has no update check yet. Restart DSH to enable it.',
      updateAll: 'Update all',
      updateAllRunning: 'Updating in order: {done}/{total}…',
      updateAllDone: 'All updates finished: {updated}/{total} plugins updated.',
      updateAllPartial: 'Finished: {updated}/{total} succeeded, {failed} failed.',
      updateAllRestart: 'Restart DSH for the changes to take effect.',
      updateAllFailed: 'Update all failed',
      updateAllNone: 'Nothing to update.',
      updateAllRunningItem: 'Updating {title} ({index}/{total})…',
      updateRepairs: 'Handled automatically: {steps}',
      repairDisableBeforeRemove: 'disabled it before uninstalling',
      repairRetryRemove: 'retried the uninstall ({kind})',
      repairRemoveDuplicate: 'cleared the duplicate dependency and reinstalled',
      repairApproveBuilds: 'allowed build scripts: {names}',
      repairRetryNetwork: 'retried after a network failure',
      repairRetryApproval: 're-read the builds awaiting approval',
      repairRollback: 'restored the old version',
      repairFallbackRestore: 'reinstalled from the original spec ({spec})',
      repairDshUpdate: "switched to DSH's own update (validates the target first, restores on failure)",
      updateNeedsRestart: 'A restart is required to finish uninstalling: the plugin module is still running. Restart DSH, then press Update again.',
      takeoverDisabled: 'Disabled',
      takeoverConfig: 'Config overridden',
      takeoverReplace: 'Module replaced',
      takeoverUnknown: 'Taken over',
      takeoverBy: 'by',
      lockedManagement: 'Managed by DSH; cannot be switched off',
      lockedUnaddressable: 'No writable configuration row; cannot be switched off',
      noSwitch: 'Not switchable',
      dangerGroupNote: 'This group contains components whose removal affects the whole app; check the impact before switching any off.',
      noImpactText: 'The package does not say what breaks without it, so no switch is offered here.',
      officialHint: 'Shipped with DSH (optional and on-demand). Switch off and configure; not uninstallable.',
      communityHint: 'Installed from the community or built locally: switch off, configure, uninstall.',
      presetHint: 'Agent preset cards. “Plugin list” opens that mode’s list; Back returns here.',
      presetBuiltIn: 'Built in',
      presetCustom: 'Custom',
      presetDefault: 'Default',
      presetBroken: 'Failed to load',
      presetPlugins: 'Plugin list',
      back: 'Back',
      presetReadOnly: 'Built-in presets are read-only: the list is shown as-is, without switches or remove.',
      presetRowHelp: 'A custom preset’s list lives in the profile patch. Changes here affect only that mode, for sessions composed afterwards.',
      presetRemoveRow: 'Remove from this mode',
      configure: 'Configure',
      configureHint: 'Opens this package’s configuration in DSH’s own Plugins page.',
      uninstall: 'Uninstall',
      install: 'Install',
      installing: 'Working…',
      confirmUninstall: 'Uninstall this plugin? Its files are removed; Real Plugin keeps its own state file.',
      confirmRemoveSkill: 'Delete this skill directory? The files are gone for good.',
      add: 'Add',
      addPlugin: 'Add plugin',
      addPluginHint: 'npm package, git address, or local directory (link:…)',
      approveBuilds: 'Allow scripts and retry',
      pendingBuilds: 'Dependencies need permission to run install scripts:',
      rowCount: 'components',
      tools: 'tools',
      noTools: 'No visible tools (not connected?).',
      mcpHint: 'Manually added servers come first. Plugin-provided servers follow their plugin.',
      mcpManual: 'Added manually',
      mcpOwn: 'Added by Real Plugin',
      mcpFromPlugin: 'From a plugin',
      mcpAdd: 'Add MCP server',
      mcpEdit: 'Edit',
      mcpSave: 'Save',
      mcpName: 'Name',
      mcpNameHint: 'letters, digits, underscore, dash; 1–32',
      mcpTransport: 'Transport',
      mcpTransportHint: 'DSH’s MCP client supports exactly two: a local command (stdio) and Streamable HTTP.',
      mcpCommand: 'Command',
      mcpArgs: 'Arguments (one per line)',
      mcpUrl: 'URL',
      mcpHeaders: 'Headers (KEY=VALUE per line)',
      mcpEnv: 'Environment (KEY=VALUE per line)',
      mcpCwd: 'Working directory (optional)',
      mcpEnabled: 'Enabled',
      mcpPluginOwned: 'A plugin declares this server. Disable or uninstall that plugin instead.',
      mcpDynamicRow: 'This row carries a dynamic (!!js) config; edit it in the profile patch.',
      mcpNeedName: 'Enter a name.',
      mcpNeedCommand: 'Enter a command.',
      mcpNeedUrl: 'Enter an http(s) URL.',
      mcpInvalidName: 'Name may only use letters, digits, underscore and dash (1–32).',
      skillsHint: 'Manual skills come first. Plugin-provided skills follow their plugin. No editor: open the folder and edit files.',
      skillManual: 'Added manually',
      skillFromPlugin: 'From a plugin',
      skillLinked: 'Linked',
      skillCopy: 'Copy',
      skillRemove: 'Delete',
      skillOpen: 'Open folder',
      skillUserOnly: 'user only',
      skillModelOnly: 'model only',
      skillToggleHint: 'While off, neither the model nor the slash menu sees it.',
      promptTitle: 'DSH system prompt',
      promptDocsTitle: 'Prompt documents',
      promptFoldersTitle: 'Folders',
      promptSectionsTitle: 'Prompt sections',
      promptPersonaTitle: 'Persona prefix and suffix',
      promptDocsHint: 'DSH folds these files into the system prompt. A save takes effect at once.',
      promptFoldersHint: 'Where each prompt document lives. The button opens the folder in your file manager.',
      promptSectionsHint: 'The system prompt sections the running host assembles. Read only.',
      promptPersonaHint: 'The persona prefix and suffix wrap the two ends of the system prompt.',
      promptOpenFolder: 'Open folder',
      promptEdit: 'Edit',
      promptScopeGlobal: 'global',
      promptScopeProject: 'project',
      promptNoDocuments: 'No prompt document found.',
      promptNoSections: 'This host assembles no prompt section.',
      promptNoPersona: 'This host offers no persona configuration.',
      promptFolderOpened: 'Opened the folder.',
      promptPrefixLabel: 'Persona prefix',
      promptSuffixLabel: 'Persona suffix',
      settingsTitle: 'Real Plugin',
      settingsLead: 'The MCP and skill panels live on the Plugins page. Here you can also put them in the home sidebar.',
      sidebarMcpLabel: 'Put the MCP servers panel in the sidebar',
      sidebarMcpHint: 'Adds an icon to the home sidebar with its own MCP page.',
      sidebarSkillsLabel: 'Put the skills panel in the sidebar',
      sidebarSkillsHint: 'Adds an icon to the home sidebar with its own skills page.',
      settingsSaved: 'Sidebar setting saved.',
      applied: 'Applied',
      restart: 'Saved. Restart DSH to apply fully.',
      applyFailed: 'The change did not apply',
      saved: 'Done',
      expand: 'Expand',
      collapse: 'Collapse',
      dismiss: 'Got it',
      pendingRestart: '{count} plugin(s) take effect after a restart',
      pendingReload: '{count} change(s) take effect after a page reload',
      save: 'Save',
      saving: 'Saving…',
      reset: 'Reset',
      invalidJson: 'Invalid JSON',
      configMustBeObject: 'Configuration must be a JSON object.',
      noSchemaHint: 'This component declares no config schema, so written values are ignored; this view is read-only.',
      skillLibrary: 'Open skill library folder',
      rowEditYaml: 'Edit YAML',
      rowYamlHint: 'This row is configured inline in its preset declaration. Indentation is applied for you.',
      close: 'Close',
      locked: 'Read-only',
      statusStopped: 'Off',
      statusFailed: 'Failed',
      statusRunning: 'Running',
      statusNotLoaded: 'Not loaded',
      notRemovable: 'Shipped',
      refreshed: 'Refreshed',
      disabledBy: 'Switched off by {name}',
      disabledByUser: 'Switched off by you',
      installed: 'Installed and enabled {name}.',
      installRestart: 'Installed {name}; restart DSH to apply it fully.',
      installNotListed: 'DSH reported {name} as installed, but it is not in the list. Press Refresh; if it still does not appear, the install was rolled back.',
      installNoAnswer: 'The install returned nothing.',
      installCancelled: 'Installation cancelled.',
      errInvalidSpec: 'A plugin spec cannot be empty or start with a dash.',
      errAlreadyInstalled: 'That plugin is already installed as a dependency, just not switched on — turn it on in the list.',
      errNotBundle: 'That package is not a DSH plugin (no dsh.bundle), so the install was rolled back.',
      errAmbiguousInstall: 'The change touched more than one package, so the installed one is unclear; install one at a time.',
      errIncompatibleVersion: 'This DSH version does not accept the version the plugin requires.',
      errStopProfile: 'Stop this profile before installing.',
      errBundleInUse: 'A running session still uses this plugin; end those first.',
      errStaleApproval: 'The list of scripts to allow is stale; submit the install again.',
      errUnknownPlugin: 'That plugin row cannot be found.',
      errNotRemovable: 'A plugin shipped with the installation cannot be uninstalled.',
      errManagementRequired: 'Only DSH’s own management surface may change this.',
      errOperation: 'The installation failed.',
    }

    // ─── controls: host primitives, with a local stand-in for older hosts ──

    const has = (name) => typeof hostUi?.[name] === 'function' || typeof hostUi?.[name] === 'object'

    /**
     * The top padding the shipped Plugins page gives its header.
     *
     * Its stylesheet says `padding-top: 28px`, and a second rule adds the frame
     * clearance only under `[data-platform=darwin]`. Following that literally is
     * what keeps the sidebar title at the same height as the page's on every
     * platform: on Windows the clearance variable is 48px, and applying it here
     * would push the title 48px down.
     */
    function headTopPadding() {
      const platform = typeof document !== 'undefined' ? document.documentElement?.dataset?.platform : undefined
      return platform === 'darwin' ? 'calc(28px + var(--dsh-frame-top-clearance, 0px))' : '28px'
    }

    const css = {
      // Metrics copied from the shipped plugin page's stylesheet.
      page: { boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 32, padding: '0 clamp(24px, 4vw, 48px) 48px', color: 'var(--dsw-alias-label-primary)' },
      // The shipped page adds the frame clearance ONLY on macOS
      // (`[data-platform=darwin] .pageHead`); everywhere else its title sits at
      // exactly 28px. Adding the variable unconditionally put the sidebar title
      // 48px lower than the Plugins page on Windows.
      pageHead: { boxSizing: 'border-box', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, padding: `${headTopPadding()} 0 0` },
      pageTitle: { margin: 0, fontSize: 20, fontWeight: 500, lineHeight: '28px' },
      pageIntro: { color: 'var(--dsw-alias-label-secondary)', margin: '4px 0 0', fontSize: 13, lineHeight: '20px' },
      tabHead: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' },
      toolbar: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, flex: 'none', whiteSpace: 'nowrap' },
      tabPanel: { display: 'flex', flexDirection: 'column', gap: 24, width: '100%', maxWidth: 980 },
      cardHead: { display: 'flex', alignItems: 'center', gap: 14, padding: 8 },
      cardMain: { display: 'flex', flexDirection: 'column', flex: 1, gap: 4, minWidth: 0 },
      cardEnd: { display: 'inline-flex', alignItems: 'center', gap: 8, flex: 'none', zIndex: 1, position: 'relative' },
      titleRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, minWidth: 0 },
      cardTitle: { fontSize: 14, fontWeight: 500, lineHeight: '20px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      cardDesc: { color: 'var(--dsw-alias-label-tertiary)', fontSize: 13, lineHeight: '18px', overflow: 'hidden', overflowWrap: 'anywhere' },
      rowModule: { fontFamily: 'var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)', color: 'var(--dsw-alias-label-tertiary)', fontSize: 11.5, lineHeight: '16px', overflowWrap: 'anywhere' },
      card: { borderRadius: 'var(--dsw-radius-xl)', minWidth: 0, margin: '0 -8px' },
      cards: { display: 'flex', flexDirection: 'column', gap: 2, margin: 0, padding: 0, listStyle: 'none' },
      group: { display: 'flex', flexDirection: 'column', gap: 8 },
      groupHead: { display: 'flex', alignItems: 'center', gap: 8 },
      // No `flex: 1`: the shipped rule lets the heading absorb the whole row,
      // which pushes the count to the far right edge. The count belongs beside
      // the name; a spacer element provides the slack where one is needed.
      groupTitle: { margin: 0, fontSize: 14, fontWeight: 500, lineHeight: '22px' },
      sectionCount: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, lineHeight: '18px' },
      rows: { display: 'flex', flexDirection: 'column', margin: 0, padding: 0, listStyle: 'none' },
      row: { borderBottom: '.5px solid var(--dsw-alias-border-l2)', padding: '12px 2px' },
      rowLine: { display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 },
      rowMain: { display: 'flex', flexDirection: 'column', flex: 1, gap: 2, minWidth: 0 },
      rowId: { color: 'var(--dsw-alias-label-primary)', overflowWrap: 'anywhere', fontSize: 13.5, fontWeight: 500, lineHeight: '20px' },
      cardIcon: { width: 48, height: 48, borderRadius: 'var(--dsw-radius-lg)', border: '.5px solid var(--dsw-alias-border-l3)', color: 'var(--dsw-alias-label-secondary)', flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
      status: { display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--dsw-alias-label-secondary)', fontSize: 12, lineHeight: '18px' },
      empty: { color: 'var(--dsw-alias-label-tertiary)', margin: 0, fontSize: 13, lineHeight: '20px' },
      hint: { color: 'var(--dsw-alias-label-secondary)', margin: 0, fontSize: 13, lineHeight: '20px' },
      grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 },
      field: { display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 },
      label: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, lineHeight: '18px' },
      err: { color: 'var(--dsw-alias-state-error-primary)', fontSize: 12, marginTop: 8, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
      input: { width: '100%', boxSizing: 'border-box', minHeight: 34, padding: '6px 12px', fontSize: 13, lineHeight: 1.5, borderRadius: 'var(--dsw-radius-md)', border: '.5px solid var(--dsw-alias-border-l4)', background: 'var(--dsw-alias-bg-layer-3)', color: 'var(--dsw-alias-label-primary)', outline: 'none', fontFamily: 'inherit' },
      back: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer', color: 'var(--dsw-alias-label-secondary)', background: 'none', border: 'none', padding: 0 },
      promptText: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: 'var(--dsw-alias-label-tertiary)', fontSize: 12, lineHeight: '18px', fontFamily: 'var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)' },
      details: { marginTop: 10, paddingTop: 10, borderTop: '.5px dashed var(--dsw-alias-border-l2)', display: 'flex', flexDirection: 'column', gap: 8 },
    }

    function UiButton(props) {
      const { variant, size, icon, disabled, onClick, title, ariaLabel, children } = props
      if (has('Button')) return h(hostUi.Button, { variant, size, icon, disabled, onClick, title, 'aria-label': ariaLabel }, children)
      // Same box as the host's own button: 28px tall when small, 4px gap,
      // 10px side padding, radius-md, and the same three fills.
      const fill = variant === 'primary'
        ? { background: 'var(--dsw-alias-button-primary-fill)', color: 'var(--dsw-alias-label-primary-foreground)' }
        : variant === 'outline'
          ? { border: '.5px solid var(--dsw-alias-border-l3)' }
          : variant === 'ghost' ? { color: 'var(--dsw-alias-label-secondary)' } : {}
      return h('button', {
        type: 'button', disabled, onClick, title, 'aria-label': ariaLabel,
        style: {
          boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4,
          border: 'none', borderRadius: size === 'sm' ? 'var(--dsw-radius-sm)' : 'var(--dsw-radius-md)',
          cursor: disabled === true ? 'default' : 'pointer', opacity: disabled === true ? 0.5 : 1,
          fontSize: size === 'sm' ? 12 : 14, lineHeight: size === 'sm' ? '18px' : '22px',
          height: size === 'sm' ? 28 : 36, padding: size === 'sm' ? '0 10px' : '0 14px',
          color: 'var(--dsw-alias-label-primary)', background: 'transparent', whiteSpace: 'nowrap',
          ...fill,
        },
      }, icon === undefined ? null : h('span', { 'aria-hidden': true, style: { display: 'inline-flex' } }, icon), children)
    }

    function UiSwitch(props) {
      if (has('Switch')) return h(hostUi.Switch, props)
      // Same metrics and motion as the host's own switch: 36×20, 2px padding,
      // a 16px thumb that slides by transform, thumb colour from the foreground
      // token so it stays legible in both themes.
      const { checked, disabled, label, title, onChange } = props
      return h('button', {
        type: 'button', role: 'switch', 'aria-checked': checked === true, 'aria-label': label, title,
        disabled: disabled === true,
        onClick: () => { if (disabled !== true && typeof onChange === 'function') onChange(!checked) },
        style: {
          boxSizing: 'border-box', position: 'relative', flex: '0 0 auto',
          width: 36, height: 20, padding: 2, border: 0, borderRadius: 999,
          background: checked === true ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l3)',
          cursor: disabled === true ? 'default' : 'pointer', opacity: disabled === true ? 0.5 : 1,
        },
      }, h('span', {
        style: {
          display: 'block', width: 16, height: 16, borderRadius: '50%',
          background: 'var(--dsw-alias-label-primary-foreground)',
          transform: checked === true ? 'translateX(16px)' : 'translateX(0)',
          transition: 'transform .12s ease',
        },
      }))
    }

    function UiTag(props) {
      if (has('Tag')) return h(hostUi.Tag, props)
      return h('span', { style: { fontSize: 10, padding: '2px 7px', borderRadius: 999, border: '.5px solid var(--dsw-alias-border-l2)', color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'nowrap' }, title: props.title }, props.children)
    }

    function UiInput(props) {
      const { as, ...rest } = props
      if (has('Input') && as !== 'textarea' && as !== 'select') return h(hostUi.Input, rest)
      const tag = as === 'textarea' ? 'textarea' : as === 'select' ? 'select' : 'input'
      return h(tag, { ...rest, style: { ...css.input, ...(as === 'textarea' ? { resize: 'vertical' } : null) } })
    }

    /** The host's Modal owns focus trapping, Escape and the backdrop; ours is simpler. */
    function UiModal(props) {
      if (has('Modal')) return h(hostUi.Modal, {
        open: true, onClose: props.onClose, title: props.title, closeLabel: props.closeLabel ?? undefined,
        footer: props.footer, children: props.children,
      })
      const { onClose } = props
      useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])
      return h('div', {
        style: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.42)', zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 },
        onMouseDown: (event) => { if (event.target === event.currentTarget) onClose() },
      }, h('div', { role: 'dialog', 'aria-modal': true, style: { width: 'min(560px, 100%)', maxHeight: '86vh', overflowY: 'auto', borderRadius: 'var(--dsw-radius-panel)', padding: 20, border: 0, boxShadow: 'var(--dsw-elevation-prominent)', background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)' } },
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 } },
          h('div', { style: { fontSize: 15, fontWeight: 600 } }, props.title),
          h('button', { type: 'button', style: css.back, onClick: onClose }, '×')),
        props.children,
        props.footer === undefined ? null : h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 } }, props.footer)))
    }

    function UiTooltip(props) {
      if (has('Tooltip')) return h(hostUi.Tooltip, { ...props, portal: true, side: props.side ?? 'bottom', delayMs: 500, focusDelayMs: 500 })
      return h('span', { title: props.label }, props.children)
    }

    function UiDot(props) {
      if (has('StateDot')) return h(hostUi.StateDot, { state: props.state })
      const tone = props.state === 'done' ? 'var(--dsw-alias-state-success-primary)'
        : props.state === 'error' ? 'var(--dsw-alias-state-error-primary)'
          : props.state === 'ongoing' ? 'var(--dsw-alias-state-warn-primary)' : 'var(--dsw-alias-state-idle-primary)'
      return h('span', { 'aria-hidden': true, style: { width: 6, height: 6, borderRadius: 999, flex: 'none', background: tone } })
    }

    function Artwork(props) {
      const size = props.size ?? 48
      const icon = props.icon
      if (typeof icon !== 'string' || !icon.startsWith('data:')) {
        return h('span', { 'aria-hidden': true, style: { ...css.cardIcon, width: size, height: size, background: 'var(--dsw-alias-bg-layer-2)', fontSize: 12 } }, '⌘')
      }
      return h('img', { src: icon, alt: '', width: size, height: size, style: { width: size, height: size, objectFit: 'contain', display: 'block' } })
    }

    // ─── locale-aware text and status helpers ──────────────────────────────

    function activeLocale() {
      const value = typeof navigator !== 'undefined' ? String(navigator.language ?? '') : ''
      return value.startsWith('zh') ? 'zh' : 'en'
    }

    function textOf(object, field) {
      const value = object?.[field]
      if (typeof value === 'string') return value
      if (value !== null && typeof value === 'object') {
        const locale = activeLocale()
        return value[locale] ?? value.zh ?? value.en ?? Object.values(value).find(x => typeof x === 'string')
      }
      return undefined
    }

    function titleOf(object) {
      return textOf(object?.meta, 'title') ?? object?.moduleName ?? object?.name ?? ''
    }

    function descriptionOf(object) {
      return textOf(object?.meta, 'description') ?? object?.description
    }

    function statusLine(props) {
      const { phase, enabled, missing, t, extra } = props
      if (enabled === 'conditional') return h('span', { style: css.status, title: extra ?? '' }, h(UiDot, { state: 'idle' }), extra ?? 'conditional')
      if (enabled === false) return h('span', { style: css.status }, h(UiDot, { state: 'idle' }), t('statusStopped'))
      if (missing === true) return h('span', { style: css.status }, h(UiDot, { state: 'idle' }), t('statusNotLoaded'))
      if (phase === 'failed') return h('span', { style: css.status }, h(UiDot, { state: 'error' }), t('statusFailed'))
      if (phase === 'active') return h('span', { style: css.status }, h(UiDot, { state: 'done' }), t('statusRunning'))
      if (phase === 'loading' || phase === 'pending' || phase === 'unloading') return h('span', { style: css.status }, h(UiDot, { state: 'ongoing' }), t('loading'))
      return null
    }

    /**
     * Why this reads 已停用 when nothing on this page switched it off.
     *
     * A bundle's patch can change a row it does not declare, so a core tool can be
     * off because of another bundle — most often a community plugin the person
     * installed and forgot. “Disabled” without a name is a dead end: you cannot fix
     * what you cannot find, so the row carries who did it, and the hover carries
     * the package name to search for.
     */
    function DisabledByTag(props) {
      const { items, t, kind } = props
      const list = items ?? []
      if (list.length === 0) return null
      const label = (item) => item.category === 'community' || item.category === 'official'
        ? `${t(item.category === 'official' ? 'tabOfficial' : 'tabCommunity')} · ${item.title}`
        : item.title
      const joiner = activeLocale().startsWith('zh') ? '、' : ', '
      // What the override does decides what the person should do about it: a
      // disable wants the switch back on, a config override wants the other
      // plugin's settings looked at, a module replacement wants it left alone.
      const action = kind === 'config' ? t('takeoverConfig')
        : kind === 'replace' ? t('takeoverReplace')
        : kind === 'disable' ? t('takeoverDisabled')
        : t('takeoverUnknown')
      return h(UiTooltip, { label: `${action} · ${list.map(item => item.name).join(joiner)}` },
        h(UiTag, { tone: kind === 'disable' ? 'info' : 'neutral' },
          `${action} · ${list.map(label).join(joiner)}`))
    }

    /**
     * A row the person switched off themselves.
     *
     * No plugin owns this decision, so the label names none: it says the row is
     * off on purpose, which is the difference between "I turned this off" and
     * "something else did and I cannot find it".
     */
    function DisabledByUserTag(props) {
      const { on, t } = props
      if (on !== true) return null
      return h(UiTag, { tone: 'neutral' }, t('disabledByUser'))
    }

    // ─── transport ─────────────────────────────────────────────────────────

    async function fetchJson(url, init) {
      const response = await fetch(url, init)
      let body = null
      try { body = await response.json() } catch { body = null }
      if (body?.ok !== true) throw new Error(String(body?.error ?? `HTTP ${response.status}`))
      return body.value
    }

    function postAction(action, payload) {
      return fetchJson(`${API}/action`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, payload: payload ?? {} }),
      })
    }

    /** A Remote call answers `RemoteResult`; await it first, then unwrap. */
    async function unwrap(call) {
      const result = await call
      if (result !== null && typeof result === 'object' && 'ok' in result) {
        if (result.ok !== true) throw new Error(String(result?.error?.message ?? 'remote call failed'))
        return result.value
      }
      return result
    }

    // Panels that should refetch when something changed elsewhere.
    const invalidators = new Set()
    function invalidateAll() { for (const fn of [...invalidators]) { try { fn() } catch { /* gone */ } } }

    // ─── one shared read, refreshed on demand ───────────────────────────────

    /** How long a refresh button keeps saying “Refreshed”. */
    const REFRESH_NOTICE_MS = 3000

    /**
     * A read shared by every panel that asks for the same thing.
     *
     * Each tab used to fetch on mount: open the page, walk the four tabs, and the
     * same bundles, plugins, presets and components were read and recomputed once
     * per tab — then all of it again when you came back. The store keeps the last
     * answer, hands it to a mount immediately, and goes back to the host only when
     * the person presses Refresh, an action changed something, or DSH reports the
     * manager moved. `refreshedAt` is what lets the button say 已刷新 for three
     * seconds and then fall back to 刷新.
     */
    const caches = new Map()

    function cacheFor(key) {
      let cache = caches.get(key)
      if (cache === undefined) {
        cache = {
          key,
          read: null,
          data: null,
          error: null,
          busy: false,
          loaded: false,
          refreshedAt: 0,
          inflight: null,
          notice: null,
          listeners: new Set(),
        }
        caches.set(key, cache)
        invalidators.add(() => runCache(cache, false))
      }
      return cache
    }

    function publishCache(cache) {
      for (const listener of [...cache.listeners]) { try { listener() } catch { /* gone */ } }
    }

    /**
     * Re-read what has already been read, and only that.
     *
     * DSH reports a manager change no matter who made it. A tab that is not
     * mounted cannot hear about it, and a tab opened afterwards would then show
     * the list as it was before — so the event invalidates the caches itself. A
     * cache nobody has read yet stays cold: opening the page later still reads
     * once, not twice.
     */
    function invalidateLoaded() {
      for (const cache of caches.values()) if (cache.loaded === true) runCache(cache, false)
    }

    function runCache(cache, manual) {
      if (cache.read === null) return Promise.resolve(cache.data)
      if (cache.inflight !== null) return cache.inflight
      cache.busy = true
      publishCache(cache)
      cache.inflight = (async () => {
        try {
          cache.data = await cache.read()
          cache.error = null
          cache.loaded = true
          if (manual === true) {
            cache.refreshedAt = Date.now()
            if (cache.notice !== null) clearTimeout(cache.notice)
            cache.notice = setTimeout(() => {
              cache.notice = null
              cache.refreshedAt = 0
              publishCache(cache)
            }, REFRESH_NOTICE_MS)
          }
        } catch (cause) {
          cache.error = String(cause?.message ?? cause)
        } finally {
          cache.busy = false
          cache.inflight = null
        }
        publishCache(cache)
        return cache.data
      })()
      return cache.inflight
    }

    /** Subscribe to a shared read. Mounting never fetches by itself. */
    function useCachedRead(key, read) {
      const cache = useMemo(() => cacheFor(key), [key])
      const [, tick] = useState(0)
      // An inactive mount passes null: it must neither clobber the read a sibling
      // tab registered for the same key nor start one of its own.
      if (read !== null && read !== undefined) cache.read = read
      useEffect(() => {
        const listener = () => tick(value => value + 1)
        cache.listeners.add(listener)
        if (cache.loaded === false && cache.read !== null) runCache(cache, false)
        return () => { cache.listeners.delete(listener) }
      }, [cache])
      return {
        data: cache.data,
        error: cache.error,
        busy: cache.busy,
        refreshedAt: cache.refreshedAt,
        refresh: () => runCache(cache, true),
        reload: () => runCache(cache, false),
      }
    }

    /**
     * Refresh, with the proof that it worked. The button the person just pressed
     * keeps reading 已刷新 for three seconds, then goes back to 刷新 — a notice on
     * the control, not a toast that expires while the list still looks the same.
     * A mount only shows it for a refresh that happened after it appeared, so a
     * tab opened later does not inherit somebody else's “Refreshed”.
     */
    function RefreshButton(props) {
      const { t, busy, refreshedAt, onClick, label, doneLabel } = props
      const mountedAt = useRef(Date.now())
      const [, tick] = useState(0)
      const fresh = refreshedAt > 0
        && refreshedAt > mountedAt.current
        && Date.now() - refreshedAt < REFRESH_NOTICE_MS
      useEffect(() => {
        if (fresh === false) return undefined
        const timer = setTimeout(() => tick(value => value + 1), REFRESH_NOTICE_MS - (Date.now() - refreshedAt) + 20)
        return () => clearTimeout(timer)
      }, [fresh, refreshedAt])
      return h(UiButton, { variant: 'outline', size: 'sm', disabled: busy === true, onClick }, fresh ? (doneLabel ?? t('refreshed')) : (label ?? t('refresh')))
    }

    // ─── panel placement (this plugin's own setting) ───────────────────────

    function usePanelPlacement() {
      const [placement, setPlacement] = useState({ sidebarMcp: false, sidebarSkills: false })
      const load = useCallback(async () => {
        try {
          const value = await fetchJson(`${API}/ui`)
          setPlacement({ sidebarMcp: value?.sidebarMcp === true, sidebarSkills: value?.sidebarSkills === true })
        } catch { /* keep the default: panels on the plugins page only */ }
      }, [])
      useEffect(() => { load() }, [load])
      return { placement, load }
    }

    // ─── plugin / preset data (DSH's own remotes) ──────────────────────────

    /**
     * The host face the tabs share: plain bound functions, never a Context
     * object, so a slot prop stays a value the page can hand to React.
     */
    function createFace(ctx) {
      const manager = () => ctx.remote.pluginManager
      return {
        async listExtensions() {
          const [bundles, plugins, presets, userDisabled, sources] = await Promise.all([
            // DSH 0.3 validates the declared argument count of every Remote
            // method: `listBundles` declares one optional options record, so a
            // call without it fails with “expected 1 argument(s), got 0”. The
            // empty record is what “every bundle” means on both sides.
            unwrap(manager().listBundles({})),
            unwrap(manager().listPlugins()),
            fetchJson(`${API}/presets`).catch(() => ({ presets: [] })),
            // Which rows the person switched off by hand. A Host from before this
            // route answers 404, which just means no row is tagged — never a page
            // that fails to load.
            fetchJson(`${API}/user-disabled`).catch(() => ({ ids: [] })),
            // Where each bundle came from, as a browsable address. A Host from
            // before this route answers 404: no link, never a broken page.
            fetchJson(`${API}/sources`).catch(() => ({ sources: {} })),
          ])
          return {
            bundles: bundles ?? [],
            plugins: plugins ?? [],
            presets: presets ?? { presets: [] },
            userDisabled: Array.isArray(userDisabled?.ids) ? userDisabled.ids : [],
            sources: sources?.sources ?? {},
          }
        },
        setBundleEnabled: (name, enabled) => unwrap(manager().setBundleEnabled(name, enabled)),
        setPluginEnabled: (entryId, enabled) => unwrap(manager().setPluginEnabled(entryId, enabled)),
        removeBundle: (name) => unwrap(manager().removeBundle(name)),
        installBundle: (spec, options) => unwrap(manager().installBundle(spec, options)),
        /** DSH's own bundle page — where a plugin's configuration form lives. */
        openBundlePage(name) {
          const navigation = typeof ctx.get === 'function' ? ctx.get('pluginNavigation') : undefined
          if (typeof navigation?.openBundle === 'function') {
            try { navigation.openBundle(name); return true } catch { /* fall through */ }
          }
          return false
        },
        onChanged(listener) {
          if (typeof ctx.remote?.$on !== 'function') return () => {}
          const off = ctx.remote.$on('plugin-manager/changed', listener)
          return typeof off === 'function' ? off : () => {}
        },
        /** Download/apply phases of an install the panel started. */
        onInstallState(listener) {
          if (typeof ctx.remote?.$on !== 'function') return () => {}
          const off = ctx.remote.$on('plugin-manager/install-state', listener)
          return typeof off === 'function' ? off : () => {}
        },
        /** The coarser steps of DSH's own update: checking, removing, installing, restoring. */
        onUpdateState(listener) {
          if (typeof ctx.remote?.$on !== 'function') return () => {}
          const off = ctx.remote.$on('plugin-manager/update-state', listener)
          return typeof off === 'function' ? off : () => {}
        },
      }
    }

    function useExtensions(face, active) {
      const read = useCallback(async () => {
        const raw = await face.listExtensions()
        return project(raw.bundles, raw.plugins, raw.presets, new Set(raw.userDisabled ?? []), raw.sources ?? {})
      }, [face])
      const cache = useCachedRead('extensions', active === false ? null : read)
      const reloadRef = useRef(cache.reload)
      reloadRef.current = cache.reload
      useEffect(() => {
        const off = face.onChanged(() => { reloadRef.current() })
        return () => { try { off() } catch { /* gone */ } }
      }, [face])
      return { ...cache, reload: cache.reload, refresh: cache.refresh }
    }


    /**
     * Community update checks. The shared cache means the first visit after a
     * restart checks once, switching tabs never re-checks, and the toolbar
     * button is what forces a fresh look. Local development plugins never
     * appear: the Host skips link:/file: sources.
     */
    function useUpdates(active) {
      const read = useCallback(async () => {
        try {
          const value = await fetchJson(`${API}/updates?locale=${activeLocale()}`)
          return value ?? { results: [] }
        } catch (cause) {
          const message = String(cause?.message ?? cause)
          // A page refreshed against a Host that predates the route: say the
          // check needs the restarted Host, never claim everything is latest.
          if (/HTTP 404|unknown route|not found/iu.test(message)) return { results: [], unsupported: true }
          throw cause
        }
      }, [])
      return useCachedRead('updates', active === true ? read : null)
    }
    /**
     * Classification, derived only from what DSH reports — no name list of our
     * own, so a future official or on-demand bundle lands in the right tab:
     *   official  a bundle DSH marks official: shipped optional ones and the
     *             on-demand catalog entries (whose files may be missing)
     *   system    ships with this installation and is not one of those: the
     *             core of the running profile
     *   community a dependency installed into this profile
     * Bundles that ship with the installation, are switched off and carry no
     * optional/official mark belong to another launch mode (headless, sdk, acp)
     * rather than to this composition, so they stay out: their rows are not
     * live here and would render as dead weight.
     */
    function shortModuleName(name) {
      const value = String(name ?? '')
      const at = value.lastIndexOf('/')
      return at === -1 ? value : value.slice(at + 1)
    }

    /**
     * Which tab a bundle belongs to, from what DSH reports alone: official (the
     * shipped optional bundles and the on-demand catalog), system (ships with this
     * installation and is not one of those), or community (the profile's own).
     */
    function categoryOf(bundle) {
      return bundle.official === true
        ? 'official'
        : bundle.availability === 'installation' ? 'system' : 'community'
    }

    /**
     * Who switched a row off from the outside.
     *
     * DSH reports `overrides`: the ids an enabled bundle's patch changes without
     * declaring them as its own. A core tool turned off by `dsh-web-app`, or by a
     * community plugin, otherwise reads as a plain 已停用 with no explanation — so
     * every row keeps the list of bundles that disable it, and the row shows it.
     */
    function disablersOf(bundles) {
      const byRow = new Map()
      for (const bundle of bundles ?? []) {
        if (bundle?.enabled !== true) continue
        const own = new Set((bundle.rows ?? []).map(row => row.rowId))
        for (const override of bundle.overrides ?? []) {
          const rowId = typeof override === 'string' ? override : override?.rowId ?? override?.id ?? null
          if (typeof rowId !== 'string' || rowId === '' || own.has(rowId)) continue
          const list = byRow.get(rowId) ?? []
          const item = {
            name: String(bundle.name),
            title: textOf(bundle.meta, 'title') ?? shortModuleName(bundle.name),
            category: categoryOf(bundle),
            // The installation's own composition is not a plugin somebody
            // added: what it switches off is this surface's factory default.
            vendor: categoryOf(bundle) === 'system',
          }
          if (!list.some(existing => existing.name === item.name)) list.push(item)
          byRow.set(rowId, list)
        }
      }
      return byRow
    }

    function project(bundles, plugins, presets, userOff = new Set(), sources = {}) {
      const byEntry = new Map(plugins.map(info => [info.entryId, info]))
      const disablers = disablersOf(bundles)
      const composed = bundles.filter(bundle => !(categoryOf(bundle) === 'system' && bundle.enabled !== true))
      const claimed = new Set()
      // Rows the surface ships off are the product's default, not a plugin's
      // decision — even when a plugin also carries an override for one. The Host
      // already leaves them off the system list, and a bundle card keeps the same
      // rule so both views agree.
      const othersFor = (rowId, bundleName) => (disablers.get(rowId) ?? []).filter(item => item.name !== bundleName)
      const vendorDefault = (list) => list.some(item => item.vendor === true)
      const view = (bundle) => {
        for (const row of bundle.rows ?? []) if (row.entryId !== undefined) claimed.add(row.entryId)
        return {
          name: bundle.name,
          category: categoryOf(bundle),
          title: textOf(bundle.meta, 'title') ?? bundle.name,
          description: descriptionOf(bundle) ?? textOf(bundle.meta, 'description'),
          icon: typeof bundle.meta?.icon === 'string' ? bundle.meta.icon : undefined,
          version: bundle.version,
          enabled: bundle.enabled === true,
          installed: bundle.installed === true,
          optional: bundle.optional === true,
          official: bundle.official === true,
          removable: bundle.removable === true,
          availability: bundle.availability,
          installTarget: bundle.installTarget,
          source: bundle.source,
          // The plugin's own page, resolved by the Host from the install spec
          // and the installed manifest. null means there is none to show.
          sourceUrl: sources[bundle.name] ?? null,
          readOnlyReason: bundle.readOnlyReason,
          error: bundle.error,
          rows: (bundle.rows ?? [])
            .filter(row => byEntry.get(row.entryId)?.enabled !== false
              || vendorDefault(othersFor(row.rowId, bundle.name)) !== true)
            .map(row => ({
              rowId: row.rowId,
              moduleName: row.moduleName,
              entryId: row.entryId ?? null,
              meta: row.meta ?? byEntry.get(row.entryId)?.meta,
              enabled: byEntry.has(row.entryId) ? byEntry.get(row.entryId).enabled !== false : null,
              fiberPhase: byEntry.get(row.entryId)?.fiberPhase ?? null,
              actionable: byEntry.get(row.entryId)?.patchId !== undefined,
              readOnlyReason: byEntry.get(row.entryId)?.readOnlyReason,
              disabledBy: byEntry.get(row.entryId)?.enabled === false
                ? othersFor(row.rowId, bundle.name).filter(item => item.vendor !== true)
                : [],
              disabledByUser: byEntry.get(row.entryId)?.enabled === false && userOff.has(row.rowId),
            })),
        }
      }
      const listed = composed.map(view)
      return {
        system: listed.filter(bundle => bundle.category === 'system'),
        official: listed.filter(bundle => bundle.category === 'official'),
        // A deselected profile dependency stays visible so its uninstall and
        // re-enable entry point is not lost by switching the bundle off.
        community: listed.filter(bundle => bundle.category === 'community'),
        // Rows no bundle declares (hand-written profile inserts). MCP rows and
        // preset declarations have their own places, so listing them again here
        // would be noise.
        orphanRows: plugins
          .filter(info => !claimed.has(info.entryId))
          .filter(info => !String(info.moduleName).startsWith('@deepseek-ai/dsh-mcp-client'))
          .filter(info => info.moduleName !== '@deepseek-ai/dsh-agent-preset')
          .filter(info => info.enabled !== false || vendorDefault(disablers.get(String(info.entryId ?? '').replace(/^include:/u, '')) ?? []) !== true)
          .map(info => ({
            rowId: String(info.entryId ?? '').replace(/^include:/u, ''),
            moduleName: info.moduleName,
            entryId: info.entryId,
            meta: info.meta,
            enabled: info.enabled,
            fiberPhase: info.fiberPhase,
            actionable: info.patchId !== undefined,
            readOnlyReason: info.readOnlyReason,
            disabledBy: info.enabled === false
              ? (disablers.get(String(info.entryId ?? '').replace(/^include:/u, '')) ?? []).filter(item => item.vendor !== true)
              : [],
            disabledByUser: info.enabled === false
              && userOff.has(String(info.entryId ?? '').replace(/^include:/u, '')),
          })),
        presets: (presets.presets ?? []).map(preset => ({
          id: preset.id,
          name: preset.name ?? null,
          description: preset.description ?? null,
          isDefault: preset.isDefault === true,
          broken: preset.broken ?? null,
          builtIn: preset.builtIn === true,
          editable: preset.editable === true,
          rows: (preset.rows ?? []).map(row => ({
            entryId: row.entryId,
            moduleName: row.moduleName,
            meta: row.meta,
            title: row.title ?? row.moduleName,
            enabled: row.enabled === true,
            conditional: row.conditional === true,
            condition: row.condition ?? null,
            fiberPhase: row.fiberPhase ?? null,
          })),
        })),
      }
    }

    // ─── toast ─────────────────────────────────────────────────────────────

    function useToast() {
      const [toast, setToast] = useState(null)
      const timer = useRef(null)
      const counter = useRef(0)
      const show = useCallback((kind, text) => {
        setToast({ kind, text, id: ++counter.current })
        if (timer.current !== null) clearTimeout(timer.current)
        timer.current = setTimeout(() => setToast(null), 6000)
      }, [])
      useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current) }, [])
      return [toast, show]
    }

    function Notice(props) {
      const { toast } = props
      if (toast === null || toast?.text === undefined) return null
      if (has('Toast')) return h(hostUi.Toast, {
        key: toast.id, text: toast.text,
        icon: toast.kind === 'error' ? (has('IconWarningOutlineRegular') ? h(hostUi.IconWarningOutlineRegular, {}) : undefined) : undefined,
        onDone: () => {},
      })
      const tone = toast.kind === 'error' ? 'var(--dsw-alias-state-error-primary)' : toast.kind === 'warn' ? 'var(--dsw-alias-state-warn-primary)' : 'var(--dsw-alias-state-success-primary)'
      return h('div', { role: 'status', style: { position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 80, padding: '8px 14px', borderRadius: 'var(--dsw-radius-md)', background: 'var(--dsw-alias-bg-overlay)', border: '.5px solid var(--dsw-alias-border-l2)', boxShadow: '0 8px 24px rgba(0,0,0,0.28)', fontSize: 13, color: tone, maxWidth: '80vw' } }, toast.text)
    }

    /**
     * A refusal, in the reader's language.
     *
     * DSH never throws for an expected refusal: it answers `application: 'failed'`
     * with a code, and because a failed change restores the profile files, the same
     * answer carries `changed: false`. Reading that as “saved” is how an install
     * that did nothing at all gets reported as a success.
     */
    const REFUSAL_KEYS = {
      'invalid-spec': 'errInvalidSpec',
      'already-installed': 'errAlreadyInstalled',
      'not-bundle': 'errNotBundle',
      'ambiguous-install': 'errAmbiguousInstall',
      'incompatible-version': 'errIncompatibleVersion',
      'stop-profile': 'errStopProfile',
      'bundle-in-use': 'errBundleInUse',
      'stale-approval': 'errStaleApproval',
      'unknown-plugin': 'errUnknownPlugin',
      'not-removable': 'errNotRemovable',
      'management-required': 'errManagementRequired',
      'operation-error': 'errOperation',
    }

    /**
     * The end of a build log, on one line.
     *
     * pnpm's failure text is its whole transcript, and the line that matters is
     * among the last few; a toast holds one sentence, so keep the tail rather
     * than the first hundred lines of noise.
     */
    function tailLines(text, lines, limit) {
      const kept = text.split(/\r?\n/).map(line => line.trim()).filter(line => line !== '').slice(-lines)
      const joined = kept.join(' · ')
      return joined.length > limit ? `…${joined.slice(-limit)}` : joined
    }

    function failureText(error, t) {
      const code = typeof error?.code === 'string' ? error.code : ''
      const key = REFUSAL_KEYS[code]
      const base = key === undefined
        ? `${t('applyFailed')}${code === '' ? '' : `: ${code}`}`
        : t(key)
      const parts = [base]
      const incompatible = Array.isArray(error?.incompatible) ? error.incompatible : []
      if (incompatible.length > 0) {
        parts.push(incompatible.map(item => `${item?.name ?? ''} ${item?.version ?? ''}`.trim()).filter(Boolean).join(', '))
      }
      if (typeof error?.diagnostic === 'string' && error.diagnostic !== '') {
        const detail = tailLines(error.diagnostic, 4, 320)
        if (detail !== '') parts.push(detail)
      }
      return parts.join(' ');
    }

    /** DSH's ChangeResult → a sentence; the codes are documented on the remote. */
    function outcomeOf(value, t) {
      if (value === null || typeof value !== 'object') return { kind: 'ok', text: t('saved') }
      if (value.notice === 'folder-opened') return { kind: 'ok', text: t('promptFolderOpened') }
      if (value.application === 'failed') return { kind: 'error', text: failureText(value.error, t) }
      if (value.application === 'cancelled') return { kind: 'warn', text: failureText({ code: 'cancelled' }, t) }
      if (value.changed === false) return { kind: 'ok', text: t('saved') }
      if (value.application === 'applied') return { kind: 'ok', text: t('applied') }
      if (value.application === 'restart-required') return { kind: 'warn', text: t('restart') }
      return { kind: 'ok', text: t('saved') }
    }

    /**
     * The install summary the host builds (see `plugin.install`) → a sentence, and
     * whether the dialog may close. `listed` is the host re-reading DSH's own list
     * after the install: an install that reports success but does not appear there
     * is exactly the fake success being complained about, so it stays open as a
     * warning instead of pretending the plugin is there.
     */
    function installOutcome(value, t) {
      if (value === null || typeof value !== 'object') return { kind: 'error', text: t('installNoAnswer'), close: false }
      if (value.application === 'cancelled') return { kind: 'warn', text: t('installCancelled'), close: false }
      if (value.ok === false || value.application === 'failed') {
        return { kind: 'error', text: failureText(value.error, t), close: false }
      }
      const name = value.bundleInfo?.title ?? value.bundle ?? ''
      const version = value.version ?? value.bundleInfo?.version
      const what = `${name}${version ? ` ${version}` : ''}`
      if (value.listed !== true) return { kind: 'warn', text: t('installNotListed', { name: what }), close: false }
      if (value.application === 'restart-required') return { kind: 'warn', text: t('installRestart', { name: what }), close: true }
      return { kind: 'ok', text: t('installed', { name: what }), close: true }
    }

    // ─── rows and cards ────────────────────────────────────────────────────

    // ─── shared row furniture ──────────────────────────────────────────────

    /**
     * A disclosure control big enough to notice.
     *
     * The shipped page draws a bare chevron; on a long list it is easy to miss,
     * so this one carries the word as well. The arrow flips and the label
     * changes with the state, and the whole pill is one button.
     */
    /**
     * One expanded thing at a time, per list.
     *
     * Ten component groups and a hundred bundle cards can all be opened, and
     * opening one after another used to leave a page of half-read expansions
     * that had to be closed by hand. Every expandable list therefore shares one
     * key: opening a row closes whatever was open before it, so the page always
     * shows exactly the one thing the person is looking at.
     *
     * The state is a ref rather than a hook value because the row that closes
     * is not the row that opens: a shared mutable key plus a re-render is what
     * makes the accordion hold across siblings. `useAccordion` returns the
     * current key, a setter, and a stable identity for the list.
     */
    /**
     * The plugin's own page, on the line that names its version.
     *
     * A version number says what is installed but not where it came from, and a
     * community plugin is only trustworthy when its source can be read. The
     * address is shown in full rather than behind a label, so it can be compared
     * before it is clicked, and it is a real anchor with a real href: a
     * middle-click or a copy-link works even where the desktop shell refuses to
     * follow it. The click also asks the Host to open it, because the shell
     * sandboxes the page and drops `target=_blank` on its own.
     */
    function SourceLink(props) {
      const { url, style } = props
      if (typeof url !== 'string' || url === '') return null
      const open = (event) => {
        // Modified clicks keep the browser's own behaviour: the person asked
        // for a new tab or a download, not for the Host's handler.
        if (event?.metaKey === true || event?.ctrlKey === true || event?.shiftKey === true || event?.button === 1) return
        if (typeof event?.preventDefault === 'function') event.preventDefault()
        postAction('link.open', { url }).catch(() => { /* the href is still there */ })
      }
      return h('a', {
        href: url, target: '_blank', rel: 'noreferrer noopener',
        title: url, onClick: open,
        style: {
          color: 'var(--dsw-alias-brand-primary, #4d6bfe)',
          textDecoration: 'none', minWidth: 0,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          ...style,
        },
      }, url)
    }

    /**
     * One expanded thing at a time, per list.
     *
     * The parent owns the key and hands it down, because a row cannot close its
     * siblings — it does not render them. Opening one row is what closes the
     * other, so the page always shows exactly the one thing being looked at.
     * A row rendered without a shared key keeps its own local state, which is
     * what makes this safe to adopt one list at a time.
     */
    function useSharedOpen(props) {
      // Called unconditionally: a hook behind a condition changes the slot
      // layout between passes and corrupts every value after it.
      const local = useState(false)
      const shared = props?.openState
      if (shared === undefined) return local
      const key = props?.openKey ?? null
      return [shared.key === key, (next) => shared.set(next ? key : null)]
    }

    /** The state a list's accordion needs, plus the setter its rows call. */
    function useOpenKey() {
      const [key, setKey] = useState(null)
      return { key, set: setKey }
    }

    function ExpandButton(props) {
      const { open, t, onClick } = props
      return h('button', {
        type: 'button', onClick,
        'aria-expanded': open === true,
        style: {
          display: 'inline-flex', alignItems: 'center', gap: 6, flex: 'none', cursor: 'pointer',
          height: 28, padding: '0 10px', borderRadius: 'var(--dsw-radius-sm)',
          border: '.5px solid var(--dsw-alias-border-l3)', background: 'transparent',
          color: 'var(--dsw-alias-label-secondary)', fontSize: 12, lineHeight: '18px',
          transition: 'color .12s ease, border-color .12s ease',
        },
      },
      h('span', {
        'aria-hidden': true,
        style: { display: 'inline-block', fontSize: 14, lineHeight: 1, transform: open === true ? 'rotate(180deg)' : 'none', transition: 'transform .16s ease' },
      }, '▾'),
      h('span', null, open === true ? t('collapse') : t('expand')))
    }

    /**
     * The question mark that explains what a component does and what turning it
     * off would cost.
     *
     * A native `title` is used rather than a floating panel: it needs no
     * positioning, cannot be clipped by the scroll container, and reads the same
     * way the rest of the desktop app's tooltips do.
     */
    function HelpMark(props) {
      const { text, impact } = props
      if (text === null || text === undefined) return null
      const body = impact === null || impact === undefined ? text : `${text}\n\n${impact}`
      return h('span', {
        role: 'img', 'aria-label': body, tabIndex: 0,
        // A native title tooltip: no positioning, never clipped by the scroll
        // container, and it behaves the way every other tooltip in the app does.
        title: body,
        style: {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none',
          width: 16, height: 16, borderRadius: 999, cursor: 'help',
          border: '.5px solid var(--dsw-alias-border-l3)',
          color: 'var(--dsw-alias-label-tertiary)', fontSize: 10, lineHeight: 1, fontWeight: 600,
        },
      }, '?')
    }

    /**
     * A section head that stays put while its rows scroll.
     *
     * Expanding a bundle with a hundred components means scrolling far from the
     * header that closes it again, so each expanded block opens with its own
     * sticky bar carrying the collapse control.
     */
    function StickyBar(props) {
      const { children } = props
      return h('div', {
        style: {
          position: 'sticky', top: 0, zIndex: 2,
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '6px 8px', margin: '0 -8px',
          background: 'var(--dsw-alias-bg-base)',
          borderBottom: '.5px solid var(--dsw-alias-border-l2)',
        },
      }, children)
    }

    // ─── pending-change banner ─────────────────────────────────────────────

    /**
     * What still needs a restart or a reload, stated once at the top of the page.
     *
     * DSH applies most changes to the running process, but a replaced module or a
     * recomposed preset keeps serving the old code until the next start or the
     * next session. Saying that on the page is the difference between "the toggle
     * did nothing" and "the toggle worked, and this is why you cannot see it yet".
     */
    function PendingBanner(props) {
      const { t, pending, onDismiss } = props
      if (pending === null || pending === undefined) return null
      const restart = (pending.restart ?? []).length
      const reload = (pending.reload ?? []).length
      if (restart === 0 && reload === 0) return null
      const parts = []
      if (restart > 0) parts.push(t('pendingRestart', { count: restart }))
      if (reload > 0) parts.push(t('pendingReload', { count: reload }))
      return h('div', {
        role: 'status',
        style: {
          position: 'sticky', top: 0, zIndex: 3,
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
          padding: '8px 12px', margin: '0 -8px 4px',
          borderRadius: 'var(--dsw-radius-md)',
          background: 'color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent)',
          color: 'var(--dsw-alias-state-warn-primary)',
          fontSize: 13, lineHeight: '20px',
        },
      },
      h('span', null, parts.join(' · ')),
      h('button', {
        type: 'button', onClick: onDismiss,
        style: { border: 'none', background: 'transparent', cursor: 'pointer', color: 'inherit', fontSize: 12, textDecoration: 'underline' },
      }, t('dismiss')))
    }

    function usePending() {
      // Same store, same rule: the banner is read once, not once per tab.
      const store = useCachedRead('pending', async () => {
        try { return await fetchJson(`${API}/pending`) } catch { return null }
      })
      const dismiss = useCallback(async () => {
        try { await postAction('pending.clear', {}); await store.reload() } catch { /* leave it */ }
      }, [store])
      return { pending: store.data, reload: store.reload, dismiss }
    }

    // ─── system components, grouped by what they do ────────────────────────

    /**
     * One component inside a functional group.
     *
     * Everything shown here comes from the Host: the package's own description,
     * the impact of switching it off, and whether DSH can persist a configuration
     * for it. A row with no impact text gets no switch — an unexplained toggle is
     * how people break their app.
     */
    function ComponentRow(props) {
      const { row, t, busy, onToggle, onConfigure } = props
      // The impact sentence is part of the description line, not a hover: it is
      // what a person needs before touching the switch, so it is always visible.
      const desc = row.impact === null || row.impact === undefined
        ? (row.description ?? '')
        : `${row.description ?? ''}${row.description ? ' ' : ''}${row.impact}`
      return h('li', { style: css.row },
        h('div', { style: css.rowLine },
          h('div', { style: css.rowMain },
            h('div', { style: css.titleRow },
              h('span', { style: css.rowId }, row.title),
              statusLine({ phase: row.fiberPhase, enabled: row.enabled, t }),
              // A row that is still running can still be somebody else's: a
              // configuration takeover leaves it on while deciding how it
              // behaves, so the tag follows overriddenBy, not disabledBy.
              h(DisabledByTag, { items: row.overriddenBy ?? row.disabledBy, t, kind: row.takeover }),
              h(DisabledByUserTag, { on: row.disabledByUser, t })),
            h('div', { style: css.cardDesc }, desc),
            h('div', { style: css.rowModule }, row.moduleName)),
          h('div', { style: css.cardEnd },
            row.configurable === true
              ? h(UiButton, { variant: 'outline', size: 'sm', disabled: busy, onClick: () => onConfigure(row) }, t('configure'))
              : null,
            // No impact text means nobody can say what breaking this costs, and
            // a row DSH refuses to toggle has no switch to offer. Both are
            // stated with the reason rather than as a control that always fails.
            row.switchable === false && row.impact !== null && row.impact !== undefined
              ? h(UiTooltip, { label: row.readOnlyReason === 'management-required' ? t('lockedManagement') : t('lockedUnaddressable') },
                  h(UiTag, { tone: 'neutral' }, t('noSwitch')))
              : row.impact === null || row.impact === undefined
                ? h(UiTooltip, { label: t('noImpactText') }, h(UiTag, { tone: 'neutral' }, t('noSwitch')))
                : h(UiSwitch, {
                    checked: row.enabled === true, disabled: busy, label: row.title,
                    title: row.impact,
                    onChange: (next) => onToggle(row, next),
                  }))))
    }

    function ComponentGroup(props) {
      const { group, t, busy, onToggle, onConfigure, dshLocale } = props
      // Collapsed by default, and one at a time: ten groups × a hundred rows
      // open at once is a wall, and the count already says how much is inside.
      const [open, setOpen] = useSharedOpen(props)
      const toggle = (event) => {
        // The whole header is one click target and the pill inside is a button
        // of its own; without stopping the event one press fires both and the
        // group appears to do nothing.
        event.stopPropagation()
        setOpen(open !== true)
      }
      const dangerous = group.rows.some(row => row.danger === true)
      const zh = (dshLocale?.() ?? 'zh').startsWith('zh')
      const title = zh && group.titleZh ? group.titleZh : group.title
      const note = zh && group.descriptionZh ? group.descriptionZh : group.description
      // The rows a person can act on come first: switchable ones, then the
      // configurable-but-locked ones, then everything read-only.
      const rank = (row) => row.impact !== null && row.impact !== undefined ? 0 : row.configurable === true ? 1 : 2
      const sorted = [...group.rows].sort((a, b) => rank(a) - rank(b) || String(a.title).localeCompare(String(b.title)))
      // The head is sticky: scrolling a hundred rows never strands the reader
      // away from the control that closes them again.
      return h('section', { style: css.group },
        h('div', {
          style: {
            ...css.groupHead, cursor: 'pointer',
            position: 'sticky', top: 0, zIndex: 2,
            background: 'var(--dsw-alias-bg-base)',
            borderBottom: '.5px solid var(--dsw-alias-border-l2)',
            margin: '0 -8px', padding: '6px 8px',
            flexDirection: 'column', alignItems: 'stretch', gap: 2,
          },
          onClick: toggle,
        },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
            h('h3', { style: css.groupTitle }, title),
            h('span', { style: css.sectionCount }, String(group.rows.length)),
            h('div', { style: { flex: '1 1 auto' } }),
            h(ExpandButton, { open, t, onClick: toggle })),
          // The group note sits under the title and shows while collapsed, so
          // a reader knows what a group holds before opening it.
          note || dangerous
            ? h('div', { style: { ...css.hint, marginTop: 0 } },
                `${note ?? ''}${dangerous ? `${note ? ' ' : ''}${t('dangerGroupNote')}` : ''}`)
            : null),
        open
          ? h('ul', { style: css.rows }, sorted.map(row => h(ComponentRow, {
              key: row.rowId, row, t, busy, onToggle, onConfigure,
            })))
          : null)
    }

    /** The system tab: every core component, grouped by function. */
    function ComponentsTab(props) {
      const { t, dshLocale } = props
      const [editing, setEditing] = useState(null)
      const [toast, showToast] = useToast()
      const pending = usePending()
      // The tab owns the accordion key: opening a group closes the last one.
      const openState = useOpenKey()
      const locale = dshLocale?.() ?? 'zh'
      // The locale rides along so the Host answers with the right language table;
      // DSH's own preference decides, not the browser's. Opening the page used to
      // re-derive all 232 rows; now that happens once, and the Refresh button is
      // what goes back to the Host.
      const store = useCachedRead(`components:${locale}`,
        () => fetchJson(`${API}/components?locale=${encodeURIComponent(locale)}`))
      const { data: state, error, busy, refreshedAt, refresh, reload } = store

      const act = useCallback(async (fn) => {
        try {
          const result = await fn()
          const info = outcomeOf(result, t)
          showToast(info.kind, info.text)
          await reload()
          await pending.reload()
          invalidateAll()
        } catch (cause) { showToast('error', String(cause?.message ?? cause)) }
      }, [pending, reload, showToast, t])

      const toggle = useCallback((row, enabled) => {
        act(async () => {
          const result = await postAction('row.enable', { rowId: row.rowId, enabled })
          return result
        })
      }, [act])

      const groups = state?.groups ?? []
      return h('div', { style: css.tabPanel, 'aria-busy': busy },
        h(PendingBanner, { t, pending: pending.pending, onDismiss: pending.dismiss }),
        h('div', { style: css.tabHead },
          h('div', { style: { minWidth: 0 } },
            h('p', { style: css.pageIntro }, state === null ? t('loading') : t('systemHintCount', { total: state.total, configurable: state.configurable })),
            state !== null && state.hiddenDefaults > 0
              ? h('p', { style: css.hint }, t('hiddenDefaults', { count: state.hiddenDefaults }))
              : null),
          h('div', { style: css.toolbar },
            h(UiButton, {
              variant: 'outline', size: 'sm', disabled: busy,
              onClick: async () => {
                if (!window.confirm(t('resetDefaultsConfirm'))) return
                try {
                  const result = await postAction('components.resetDefaults', {})
                  const value = result?.value ?? result ?? {}
                  const reset = value.reset?.length ?? 0
                  const untouched = value.untouched ?? 0
                  const failed = value.failed?.length ?? 0
                  showToast(failed > 0 ? 'warn' : 'ok', failed > 0
                    ? t('resetDefaultsFailed', { reset: String(reset), failed: String(failed) })
                    : t('resetDefaultsDone', { reset: String(reset), untouched: String(untouched) }))
                  await reload()
                  await pending.reload()
                  invalidateAll()
                } catch (cause) { showToast('error', String(cause?.message ?? cause)) }
              },
            }, t('resetDefaults')),
            h(RefreshButton, { t, busy, refreshedAt, onClick: refresh }))),
        error ? h('div', { style: css.err }, `${t('failed')}: ${error}`) : null,
        state === null && error === null ? h('div', { style: css.empty }, t('loading')) : null,
        groups.map(group => h(ComponentGroup, {
          key: group.id, group, t, busy, dshLocale, onToggle: toggle, onConfigure: setEditing,
          // One group open at a time across the whole tab.
          openState, openKey: group.id,
        })),
        editing === null ? null : h(ConfigModal, {
          t, busy, row: editing,
          onClose: () => setEditing(null),
          onSave: async (config) => {
            await act(() => postAction('config.save', { rowId: editing.rowId, config }))
            setEditing(null)
          },
        }),
        h(Notice, { toast }))
    }

    // ─── in-place configuration ────────────────────────────────────────────

    /**
     * Edit one row's configuration without leaving the page.
     *
     * DSH's own bundle page is reached through `openBundle`, which forces the tab
     * back to 已安装 — the user loses the list they were reading. Reading the
     * plugin's JSON schema lets the same form be drawn here.
     */
    function ConfigModal(props) {
      const { t, busy, row, onClose, onSave } = props
      const [state, setState] = useState(null)
      const [text, setText] = useState('')
      const [error, setError] = useState(null)
      const [loading, setLoading] = useState(true)

      useEffect(() => {
        let live = true
        fetchJson(`${API}/config?rowId=${encodeURIComponent(row.rowId)}`)
          .then((value) => {
            if (!live) return
            setState(value)
            setText(JSON.stringify(value.config ?? {}, null, 2))
            setLoading(false)
          })
          .catch((cause) => { if (live) { setError(String(cause?.message ?? cause)); setLoading(false) } })
        return () => { live = false }
      }, [row.rowId])

      const fields = state?.schema?.properties
      const submit = () => {
        let parsed
        try { parsed = JSON.parse(text) } catch (cause) { setError(`${t('invalidJson')}: ${String(cause?.message ?? cause)}`); return }
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) { setError(t('configMustBeObject')); return }
        setError(null)
        onSave(parsed)
      }

      return h(UiModal, {
        title: `${t('configure')} · ${row.title}`, onClose,
        footer: h(React.Fragment, null,
          h(UiButton, { variant: 'outline', onClick: onClose }, t('close')),
          h(UiButton, { variant: 'outline', disabled: busy || state === null, onClick: () => setText(JSON.stringify(state.config ?? {}, null, 2)) }, t('reset')),
          h(UiButton, { variant: 'primary', disabled: busy || loading, onClick: submit }, busy ? t('saving') : t('save'))),
      },
        loading ? h('div', { style: css.empty }, t('loading')) : null,
        state !== null && state.hasSchema !== true
          ? h('div', { style: css.hint }, t('noSchemaHint'))
          : null,
        state !== null && fields !== undefined
          ? h('div', { style: { ...css.hint, display: 'flex', flexWrap: 'wrap', gap: 6 } },
              Object.keys(fields).map(name => h(UiTag, { key: name, tone: 'neutral' }, name)))
          : null,
        state !== null
          ? h(UiInput, { as: 'textarea', rows: 14, value: text, onChange: (event) => setText(event.target.value) })
          : null,
        error ? h('div', { style: css.err }, error) : null)
    }

    function RowRow(props) {
      const { row, t, busy, onToggle } = props
      return h('div', { style: css.row },
        h('div', { style: css.rowLine },
          h('div', { style: css.rowMain },
            h('div', { style: css.titleRow },
              h('span', { style: css.rowId }, titleOf(row)),
              h(DisabledByTag, { items: row.disabledBy, t }),
              h(DisabledByUserTag, { on: row.disabledByUser, t })),
            h('div', { style: css.rowModule }, `${row.moduleName} · ${row.rowId}`),
            statusLine({ phase: row.fiberPhase, enabled: row.enabled === null ? true : row.enabled, t })),
          h('div', { style: css.cardEnd },
            row.actionable === true && row.entryId !== null && row.entryId !== undefined
              ? h(UiSwitch, {
                  checked: row.enabled !== false, disabled: busy, label: titleOf(row),
                  onChange: (next) => onToggle(row, next),
                })
              : h(UiTooltip, { label: row.readOnlyReason ?? t('locked') },
                  h(UiTag, { tone: 'neutral' }, '🔒')))))
    }

    function BundleRow(props) {
      const { bundle, t, busy, actions, onRefresh } = props
      // One card open at a time: expanding a second bundle closes the first.
      const [open, setOpen] = useSharedOpen(props)
      const system = bundle.category === 'system'
      const title = bundle.title
      return h('li', { style: css.card },
        h('div', { style: css.cardHead },
          h('span', { style: css.cardIcon, 'aria-hidden': true }, h(Artwork, { icon: bundle.icon, size: 48 })),
          h('div', { style: css.cardMain },
            h('div', { style: css.titleRow },
              h('span', { style: css.cardTitle }, title),
              bundle.official === true ? h(UiTag, { tone: 'info' }, 'official') : null,
              bundle.optional === true ? h(UiTag, { tone: 'neutral' }, 'optional') : null,
              bundle.availability === 'missing' ? h(UiTag, { tone: 'neutral' }, t('statusNotLoaded')) : null,
              bundle.enabled !== true ? h(UiTag, { tone: 'neutral' }, t('statusStopped')) : null,
              bundle.error ? h(UiTag, { tone: 'danger', title: bundle.error.diagnostic ?? '' }, bundle.error.code ?? 'error') : null),
            h('div', { style: css.cardDesc }, bundle.description ?? ''),
            // The repository sits after the version so a card answers "what is
            // this, and where does it come from" in one line.
            h('div', { style: css.rowModule },
              [bundle.name, bundle.version ? `v${bundle.version}` : ''].filter(Boolean).join(' · ')),
            bundle.sourceUrl === null || bundle.sourceUrl === undefined
              ? null
              : h('div', { style: { ...css.rowModule, display: 'flex', gap: 6, minWidth: 0 } },
                  h(SourceLink, { url: bundle.sourceUrl })),
            statusLine({ phase: null, enabled: bundle.enabled, missing: bundle.availability === 'missing', t })),
          h('div', { style: css.cardEnd },
            (bundle.rows ?? []).length > 0
              ? h(ExpandButton, { open, t, onClick: () => setOpen(open !== true) })
              : null,
            bundle.availability === 'missing' && bundle.installTarget !== undefined
              ? h(UiButton, { variant: 'primary', size: 'sm', disabled: busy, onClick: () => actions.installTarget(bundle.installTarget) }, t('install'))
              : null,
            system || bundle.readOnlyReason !== undefined ? null : h(UiSwitch, {
              checked: bundle.enabled === true, disabled: busy, label: title,
              onChange: (next) => actions.bundle(bundle, next),
            }),
            system || bundle.availability === 'missing' ? null : h(UiButton, {
              variant: 'outline', size: 'sm', disabled: busy, title: t('configureHint'),
              onClick: () => actions.configure(bundle),
            }, t('configure')),
            bundle.category === 'community'
              ? h(UiButton, {
                  variant: 'outline', size: 'sm', disabled: busy || bundle.removable !== true,
                  title: bundle.removable === true ? t('uninstall') : t('notRemovable'),
                  onClick: () => { if (window.confirm(t('confirmUninstall'))) actions.uninstall(bundle) },
                }, t('uninstall'))
              : null)),
        open && (bundle.rows ?? []).length > 0
          ? h('div', { style: { ...css.details, padding: '0 8px 8px' } },
              // Sticky, so scrolling a hundred components never strands the user
              // away from the control that closes them again.
              h(StickyBar, null,
                h('span', { style: { ...css.sectionCount, flex: '1 1 auto' } },
                  `${(bundle.rows ?? []).length} ${t('rowCount')}`),
                h(ExpandButton, { open: true, t, onClick: () => setOpen(false) })),
              h('ul', { style: css.rows }, bundle.rows.map(row => h(RowRow, {
                key: `${bundle.name}#${row.rowId}`, row, t, busy,
                onToggle: (target, next) => actions.row(target, next).then(onRefresh),
              }))))
          : null)
    }

    // ─── presets ───────────────────────────────────────────────────────────

    function PresetCard(props) {
      const { preset, t, onOpen } = props
      const rows = preset.rows ?? []
      return h('div', { style: { ...css.card, margin: 0, padding: 12, gap: 8, display: 'flex', flexDirection: 'column' } },
        h('div', { style: css.titleRow },
          h('span', { style: css.cardTitle }, preset.name ?? preset.id),
          preset.isDefault === true ? h(UiTag, { tone: 'info' }, t('presetDefault')) : null,
          preset.builtIn === true ? h(UiTag, { tone: 'neutral' }, t('presetBuiltIn')) : h(UiTag, { tone: 'info' }, t('presetCustom')),
          preset.broken ? h(UiTag, { tone: 'danger', title: preset.broken }, t('presetBroken')) : null),
        h('div', { style: { ...css.cardDesc, flex: '1 1 auto' } }, preset.description ?? ''),
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
          h('span', { style: css.sectionCount }, `${rows.length} ${t('rowCount')}`),
          h(UiButton, { variant: 'outline', size: 'sm', onClick: () => onOpen(preset) }, t('presetPlugins'))))
    }

    function PresetRowLine(props) {
      const { preset, row, t, busy, act, onEditYaml } = props
      const editable = preset.builtIn !== true && row.conditional !== true
      return h('div', { style: css.row },
        h('div', { style: css.rowLine },
          h('div', { style: css.rowMain },
            h('div', { style: css.titleRow }, h('span', { style: css.rowId }, titleOf(row))),
            h('div', { style: css.rowModule }, row.moduleName, row.condition ? ` · ${row.condition}` : ''),
            statusLine({ phase: row.fiberPhase, enabled: row.conditional === true ? 'conditional' : row.enabled, extra: row.condition, t })),
          h('div', { style: css.cardEnd },
            editable ? h(UiSwitch, {
              checked: row.enabled !== false, disabled: busy, label: titleOf(row),
              onChange: (next) => act(() => postAction('preset.row.enable', { presetId: preset.id, moduleName: row.moduleName, enabled: next })),
            }) : null,
            // The row's configuration is declared inline in the preset, so its
            // editor is a YAML block rather than a generated form.
            editable ? h(UiButton, {
              variant: 'outline', size: 'sm', disabled: busy,
              onClick: () => onEditYaml(row),
            }, t('rowEditYaml')) : null,
            editable ? h(UiButton, {
              variant: 'outline', size: 'sm', disabled: busy,
              onClick: () => act(() => postAction('preset.row.remove', { presetId: preset.id, moduleName: row.moduleName })),
            }, t('presetRemoveRow')) : null)))
    }

    /**
     * Inline YAML editor for one preset row's `config:`.
     *
     * What the person types is the content under `config:`; indentation is added
     * by the Host, so the textarea holds the block at its own base indent and a
     * wrong guess cannot scramble the surrounding declaration.
     */
    function PresetRowYamlModal(props) {
      const { t, busy, preset, row, current, onClose, onSubmit } = props
      const [text, setText] = useState(current)
      const [error, setError] = useState(null)
      const submit = () => {
        if (/^\s*(config|plugins|name|id)\s*:/mu.test(text)) {
          setError(t('rowYamlHint'))
          return
        }
        setError(null)
        onSubmit(text)
      }
      return h(UiModal, {
        title: `${t('rowEditYaml')} · ${titleOf(row)}`, onClose,
        footer: h(React.Fragment, null,
          h(UiButton, { variant: 'outline', onClick: onClose }, t('close')),
          h(UiButton, { variant: 'primary', disabled: busy, onClick: submit }, busy ? t('saving') : t('save'))),
      },
        h('div', { style: { ...css.hint, marginBottom: 8 } }, t('rowYamlHint')),
        h(UiInput, { as: 'textarea', rows: 12, value: text, onChange: (event) => setText(event.target.value), placeholder: 'enabled: true' }),
        error ? h('div', { style: css.err }, error) : null)
    }

    function PresetDetail(props) {
      const { preset, t, busy, onBack, act } = props
      const editable = preset.builtIn !== true
      const [editing, setEditing] = useState(null)
      return h('div', { style: css.tabPanel },
        h('button', { type: 'button', style: css.back, onClick: onBack }, `← ${t('back')}`),
        h('div', { style: css.titleRow },
          h('h2', { style: { margin: 0, fontSize: 20, fontWeight: 500, lineHeight: '28px' } }, preset.name ?? preset.id),
          h(UiTag, { tone: 'neutral' }, editable ? t('presetCustom') : t('presetBuiltIn'))),
        h('div', { style: css.hint }, editable ? t('presetRowHelp') : t('presetReadOnly')),
        preset.broken ? h('div', { style: css.err }, preset.broken) : null,
        h('ul', { style: css.rows }, (preset.rows ?? []).map(row => h(PresetRowLine, {
          key: `${row.moduleName}:${row.entryId ?? ''}`, preset, row, t, busy, act, onEditYaml: setEditing,
        }))),
        editing === null ? null : h(PresetRowYamlModal, {
          t, busy, preset, row: editing, current: editing.configYaml ?? '',
          onClose: () => setEditing(null),
          onSubmit: async (yaml) => {
            await act(() => postAction('preset.row.config', { presetId: preset.id, moduleName: editing.moduleName, yaml }))
            setEditing(null)
          },
        }))
    }

    function PresetList(props) {
      const { t, presets, onOpen } = props
      const list = presets ?? []
      const builtIn = list.filter(preset => preset.builtIn === true)
      const custom = list.filter(preset => preset.builtIn !== true)
      const section = (title, items) => items.length === 0 ? null : h('div', { style: css.group },
        h('div', { style: css.groupHead },
          h('h3', { style: css.groupTitle }, title),
          h('span', { style: css.sectionCount }, String(items.length))),
        h('div', { style: css.grid }, items.map(preset => h(PresetCard, { key: preset.id, preset, t, onOpen }))))
      return h('div', { style: css.tabPanel },
        h('div', { style: css.hint }, t('presetHint')),
        section(t('presetBuiltIn'), builtIn),
        section(t('presetCustom'), custom))
    }

    // ─── the category tabs ─────────────────────────────────────────────────

    /**
     * One category tab. DSH renders a tab's body in place of its own list, so
     * each of these is a complete view: title, intro, its own actions.
     */
    /**
     * The community tab's update strip: what the last check found, and the
     * live progress of an update in flight. The job notice is local state of
     * the tab, so leaving the tab drops it; the check itself is cached.
     */
    function UpdatesPanel(props) {
      const { t, cache, job, onUpdate, onUpdateAll, busy } = props
      // Live 已检查 x/N while the check runs: the Host counts each answered
      // plugin, this polls its status route. A Host without the route just
      // keeps the generic line; leaving the tab stops the polling.
      const [progress, setProgress] = useState(null)
      useEffect(() => {
        if (cache.busy !== true) { setProgress(null); return undefined }
        let stopped = false
        const pull = async () => {
          try {
            const value = await fetchJson(`${API}/updates/status`)
            if (stopped !== true && value?.running === true) setProgress({ checked: value.checked ?? 0, total: value.total ?? 0 })
          } catch { /* no progress route on this Host */ }
        }
        pull()
        const timer = setInterval(pull, 600)
        return () => { stopped = true; clearInterval(timer) }
      }, [cache.busy])
      const unsupported = cache.data?.unsupported === true
      const results = unsupported ? null : cache.data?.results ?? null
      const available = results === null ? [] : results.filter(item => item.state === 'update')
      const unknown = results === null ? 0 : results.filter(item => item.state === 'unknown').length
      const running = job !== null && job.done !== true
      const attempt = job?.attempt
      const suffix = attempt?.total ? ` (${attempt.index}/${attempt.total})` : ''
      // A run of several updates reports its own position: the per-item phase
      // would otherwise look identical for every plugin in the queue.
      const batch = job?.batch ?? null
      const jobText = job === null ? null
        : job.phase === 'checking' ? t('updateChecking')
        : job.phase === 'remove' ? t('updateRemoving')
        : job.phase === 'restoring' ? t('updateRestoring')
        : job.phase === 'installing' ? t('updateInstalling') + suffix
        : job.phase === 'cancelling' ? t('updateApplying')
        : job.phase === 'applying' ? t('updateApplying')
        : job.phase === 'failed' ? `${t('updateFailed')}: ${job.error ?? ''}`
        : job.restart === true ? t('updateDoneRestart') : t('updateDone')
      const repairsOf = (item) => {
        const list = item?.repairs ?? []
        if (list.length === 0) return null
        return list.map(step => {
          if (step.step === 'disable-before-remove') return t('repairDisableBeforeRemove')
          if (step.step === 'retry-remove') return t('repairRetryRemove', { kind: step.detail ?? '' })
          if (step.step === 'remove-duplicate') return t('repairRemoveDuplicate')
          if (step.step === 'approve-builds') return t('repairApproveBuilds', { names: step.detail ?? '' })
          if (step.step === 'retry-network') return t('repairRetryNetwork')
          if (step.step === 'retry-approval') return t('repairRetryApproval')
          if (step.step === 'rollback') return t('repairRollback')
          if (step.step === 'fallback-restore') return t('repairFallbackRestore', { spec: step.detail ?? '' })
          if (step.step === 'dsh-update') return t('repairDshUpdate')
          return step.step
        }).join('、')
      }
      const results_of_batch = batch?.results ?? []
      return h('div', { style: css.group },
        unsupported ? h('p', { style: css.hint }, t('updateUnsupported')) : null,
        cache.busy === true && results === null && unsupported === false
          ? h('p', { style: css.hint }, progress !== null && progress.total > 0 ? t('updateCheckProgress', progress) : t('checkingUpdates')) : null,
        cache.error ? h('div', { style: css.err }, `${t('updateCheckFailed')}: ${cache.error}`) : null,
        results !== null && available.length === 0 && cache.busy !== true && cache.error === null
          ? h('p', { style: css.hint }, t('updateNone')) : null,
        available.length === 0 ? null : h('div', null,
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
            h('p', { style: { ...css.hint, flex: '1 1 auto' } }, t('updateAvailableTitle', { count: available.length })),
            // One button for the whole list: the Host runs them in order, so a
            // person with five updates presses once instead of five times.
            available.length < 2 ? null : h(UiButton, {
              variant: 'primary', size: 'sm',
              disabled: busy === true || running,
              onClick: () => onUpdateAll(available),
            }, t('updateAll'))),
          available.map(item => h('div', {
            key: item.name,
            style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '4px 0' },
          },
            h('div', { style: { minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 } },
              h('span', null, `${item.title}  ${item.version ?? '?'} → ${item.latest}`),
              // The same repository link the plugin card shows, so an update
              // can be checked against its source before it is applied.
              item.sourceUrl ? h(SourceLink, { url: item.sourceUrl, style: { fontSize: 12 } }) : null),
            h(UiButton, {
              variant: 'outline', size: 'sm', disabled: busy === true || running,
              onClick: () => onUpdate(item),
            }, t('updateButton'))))),
        unknown > 0 ? h('p', { style: css.hint }, t('updateUnknown', { count: unknown })) : null,
        job === null ? null : h('p', { style: job.phase === 'failed' ? css.err : css.hint }, `${job.title} — ${jobText}`),
        // What the run did on the person's behalf, item by item. Silent
        // recovery reads as a bug, so every step is named.
        results_of_batch.length === 0 ? null : h('ul', { style: css.rows }, results_of_batch.map(item => h('li', {
          key: item.name, style: { ...css.row, flexDirection: 'column', alignItems: 'stretch', gap: 2 },
        },
          h('div', { style: css.rowModule },
            `${item.ok === true ? '✓' : '✕'} ${item.title} ${item.from ?? '?'} → ${item.to ?? '?'}`),
          repairsOf(item) === null ? null : h('div', { style: css.hint }, t('updateRepairs', { steps: repairsOf(item) })),
          item.ok !== true && item.error ? h('div', { style: css.err }, item.error.message ?? item.error.code ?? JSON.stringify(item.error)) : null,
          item.ok === true && item.needsRestart === true ? h('div', { style: css.hint }, t('updateDoneRestart')) : null))))
    }
    function CategoryView(props) {
      const { face, t, kind, title, hint, install: openInstall, openPackage } = props
      const extensions = useExtensions(face, true)
      const updates = useUpdates(kind === 'community')
      const [updateJob, setUpdateJob] = useState(null)
      const [busy, setBusy] = useState(false)
      // One bundle card open at a time on this tab.
      const bundleOpen = useOpenKey()
      const [presetId, setPresetId] = useState(null)
      const [install, setInstall] = useState(null)
      const [toast, showToast] = useToast()

      const run = useCallback(async (fn) => {
        setBusy(true)
        try {
          const result = await fn()
          const info = outcomeOf(result, t)
          showToast(info.kind, info.text)
          await extensions.reload()
          invalidateAll()
          return result
        } catch (cause) {
          showToast('error', String(cause?.message ?? cause))
          throw cause
        } finally { setBusy(false) }
      }, [extensions, showToast, t])

      /**
       * Install through the Host, then prove it landed.
       *
       * DSH reports a refusal the same way it reports a no-op — changed: false —
       * and it restores the profile when an install fails, which is why every
       * failed install here used to say 安装成功 and show nothing. The Host action
       * hands back the refusal code and whether the bundle actually reached
       * listBundles, so the form keeps the reason visible instead of closing on
       * a success that never happened.
       */
      const installPlugin = useCallback(async (spec, registry, approvedBuilds) => {
        setBusy(true)
        try {
          let value
          try {
            value = await postAction('plugin.install', {
              spec, registry, approvedBuilds, locale: activeLocale(),
            })
          } catch (cause) {
            const message = String(cause?.message ?? cause)
            // A page refreshed against a Host that predates this action: DSH's own
            // call still works, so run the same two checks here — read the refusal
            // code instead of `changed`, and look for the bundle afterwards.
            if (/未知操作|unknown action/i.test(message) === false) throw cause
            const result = await face.installBundle(spec, { enabled: true, registry, approvedBuilds })
            const listed = await face.listExtensions()
              .then(data => (data?.bundles ?? []).some(item => item.name === result?.bundle))
              .catch(() => false)
            value = { ...result, listed }
          }
          const info = installOutcome(value, t)
          showToast(info.kind, info.text)
          // Silent: the toast already says what happened, and “已刷新” belongs to
          // the Refresh control, not to an install the person did not ask twice for.
          await extensions.reload()
          invalidateAll()
          if (info.close === true) setInstall(null)
          return {
            ok: info.kind !== 'error',
            message: info.kind === 'error' ? info.text : null,
            pendingBuilds: Array.isArray(value?.pendingBuilds) ? value.pendingBuilds : null,
          }
        } catch (cause) {
          const message = String(cause?.message ?? cause)
          showToast('error', message)
          return { ok: false, message, pendingBuilds: null }
        } finally { setBusy(false) }
      }, [face, extensions, showToast, t])


      // Download/apply phases of the update this tab started, matched by the
      // request id the Host handed to the manager. A job from another surface
      // (or an older job) never overwrites the current notice.
      useEffect(() => {
        if (kind !== 'community') return undefined
        return face.onInstallState((event) => {
          setUpdateJob(prev => prev === null || prev.done === true || event?.requestId !== prev.requestId
            ? prev
            : { ...prev, phase: String(event?.phase ?? prev.phase), attempt: event?.attempt ?? null })
        })
      }, [face, kind])

      // DSH's own update reports coarser steps than an install does — checking
      // the target, removing the old copy, installing, restoring. They are what
      // the panel shows while that path is taken.
      useEffect(() => {
        if (kind !== 'community') return undefined
        return face.onUpdateState((event) => {
          const step = String(event?.step ?? '')
          const phase = step === 'checking' ? 'checking'
            : step === 'removing' ? 'remove'
            : step === 'installing' ? 'installing'
            : step === 'restoring' ? 'restoring'
            : null
          if (phase === null) return
          setUpdateJob(prev => prev === null || prev.done === true || event?.requestId !== prev.requestId
            ? prev
            : { ...prev, phase })
        })
      }, [face, kind])

      /**
       * Update one community plugin. The Host removes the old spec and
       * reinstalls the new one through DSH's manager; the phases above are the
       * progress, and the outcome decides between 更新完成 and 重启后生效. The
       * notice stays in this tab's state, so switching tabs clears it.
       */
      const updatePlugin = useCallback(async (item) => {
        const requestId = `rp-update-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        setUpdateJob({ name: item.name, title: item.title, latest: item.latest, requestId, phase: 'installing', attempt: null, done: false })
        try {
          const value = await postAction('updates.apply', {
            name: item.name, targetSpec: item.targetSpec, requestId, locale: activeLocale(),
          })
          const failed = value?.ok !== true
          const reason = value?.error?.message ?? value?.error?.code ?? (value?.error ? JSON.stringify(value.error) : null)
          // The Host keeps the plugin installed on every path. Only a plugin the
          // Host proved absent (`listed: false`) may be offered a manual spec —
          // never one that merely reported an error. When it is still there, say
          // so: an update that failed without uninstalling anything did no harm.
          const gone = value?.listed === false
          const kept = value?.keptVersion ?? null
          const rollbackNote = gone === true
            ? ` ${t('updateRollbackFailed', { spec: value?.restoreSpec ?? item.name })}${value?.rollbackError ? ` (${JSON.stringify(value.rollbackError)})` : ''}`
            : value?.rolledBack === true
              ? ` ${kept === null ? t('updateRolledBack') : t('updateRolledBackVersion', { version: kept })}`
              : value?.listed === true
                ? ` ${t('updateKept', { version: kept ?? item.version ?? '' })}`
                : ''
          setUpdateJob(prev => prev?.requestId !== requestId ? prev : {
            ...prev,
            done: true,
            phase: failed ? 'failed' : 'done',
            restart: value?.application === 'restart-required',
            error: failed ? `${reason ?? value?.application ?? 'unknown'}${value?.output ? ` — ${value.output}` : ''}${rollbackNote}` : null,
          })
          await extensions.reload()
          await updates.refresh()
          invalidateAll()
        } catch (cause) {
          const message = String(cause?.message ?? cause)
          setUpdateJob(prev => prev?.requestId !== requestId ? prev : { ...prev, done: true, phase: 'failed', error: message })
        }
      }, [extensions, updates])
      /**
       * Update every plugin that is behind, in one run.
       *
       * The Host does the ordering and the repair work; this only reports. It
       * is one action rather than a loop here because two updates at once would
       * race on the same profile manifest and lock file, and because a Host that
       * is mid-run must not be asked for a second one.
       */
      const updateAll = useCallback(async (items) => {
        const requestId = `rp-update-all-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        setUpdateJob({
          name: null, title: t('updateAll'), latest: null, requestId,
          phase: 'installing', attempt: null, done: false,
          batch: { total: items.length, done: 0, results: [] },
        })
        try {
          const value = await postAction('updates.applyAll', {
            names: items.map(item => item.name), requestId, locale: activeLocale(),
          })
          const results = Array.isArray(value?.results) ? value.results : []
          const failed = results.filter(item => item.ok !== true)
          setUpdateJob(prev => prev?.requestId !== requestId ? prev : {
            ...prev,
            done: true,
            phase: failed.length > 0 ? 'failed' : 'done',
            restart: value?.restartRequired === true,
            batch: { total: results.length, done: results.length, results },
            error: failed.length === 0 ? null
              : t('updateAllPartial', { updated: String(value?.updated ?? 0), total: String(value?.total ?? results.length), failed: String(failed.length) }),
          })
          showToast(failed.length > 0 ? 'warn' : 'ok',
            failed.length === 0
              ? t('updateAllDone', { updated: String(value?.updated ?? 0), total: String(value?.total ?? results.length) })
              : t('updateAllPartial', { updated: String(value?.updated ?? 0), total: String(value?.total ?? results.length), failed: String(failed.length) }))
          await extensions.reload()
          await updates.refresh()
          invalidateAll()
        } catch (cause) {
          const message = String(cause?.message ?? cause)
          setUpdateJob(prev => prev?.requestId !== requestId ? prev : { ...prev, done: true, phase: 'failed', error: message })
          showToast('error', message)
        }
      }, [extensions, updates, showToast, t])

      const actions = useMemo(() => ({
        bundle: (bundle, enabled) => run(() => face.setBundleEnabled(bundle.name, enabled)),
        row: (row, enabled) => face.setPluginEnabled(row.entryId, enabled),
        uninstall: (bundle) => run(() => face.removeBundle(bundle.name)),
        // An on-demand official bundle carries a real spec: hand it to DSH's own
        // install dialog, whose checks and progress screens we must not fake.
        installTarget: (target) => {
          if (typeof openInstall === 'function' && target?.spec) {
            openInstall({ spec: target.spec, version: target.version ?? '', title: target.title ?? target.spec })
          } else setInstall(target ?? {})
        },
        // DSH's own bundle page is where a plugin's configuration lives.
        configure: (bundle) => {
          if (typeof openPackage === 'function') { openPackage(bundle.name); return }
          if (face.openBundlePage(bundle.name)) return
          showToast('warn', t('configureHint'))
        },
      }), [run, face, openInstall, openPackage, showToast, t])

      const pendingState = usePending()
      const data = extensions.data
      const presets = data?.presets ?? []
      const openPreset = presetId === null ? null : presets.find(preset => preset.id === presetId) ?? null

      let body
      if (openPreset !== null) {
        body = h(PresetDetail, { preset: openPreset, t, busy, onBack: () => setPresetId(null), act: run })
      } else if (kind === 'preset') {
        body = h(PresetList, { t, presets, onOpen: (preset) => setPresetId(preset.id) })
      } else {
        const items = data === null ? [] : kind === 'system' ? data.system : kind === 'official' ? data.official : data.community
        const orphans = kind === 'community' && data !== null ? data.orphanRows : []
        // No second heading line here: the header above already carries the tab
        // name and its intro, and the shipped page prints the tab name once too.
        body = h('div', { style: css.tabPanel },
          kind === 'community'
            ? h(UpdatesPanel, { t, cache: updates, job: updateJob, onUpdate: updatePlugin, onUpdateAll: updateAll, busy })
            : null,
          data === null
            ? h('div', { style: css.empty }, t('loading'))
            : items.length === 0
              ? h('div', { style: css.empty }, t('empty'))
              : h('ul', { style: css.cards }, items.map(bundle => h(BundleRow, {
                  key: bundle.name, bundle, t, busy, actions, onRefresh: extensions.reload,
                  openState: bundleOpen, openKey: bundle.name,
                }))),
          orphans.length === 0 ? null : h('div', { style: css.group },
            h('div', { style: css.groupHead },
              h('h3', { style: css.groupTitle }, t('rowCount')),
              h('span', { style: css.sectionCount }, String(orphans.length))),
            h('ul', { style: css.rows }, orphans.map(row => h(RowRow, {
              key: row.entryId, row, t, busy,
              onToggle: (target, next) => run(() => face.setPluginEnabled(target.entryId, next)),
            })))),
          extensions.error ? h('div', { style: css.err }, `${t('failed')}: ${extensions.error}`) : null)
      }

      return h('div', { style: css.tabPanel, 'aria-busy': extensions.busy },
        h(PendingBanner, { t, pending: pendingState.pending, onDismiss: pendingState.dismiss }),
        h('div', { style: css.tabHead },
          h('div', { style: { minWidth: 0 } },
            // The strip already carries this tab's name and the page carries its
            // own title, so the body opens with the intro only — the same rule
            // PanelFrame follows in the tab seat.
            h('p', { style: css.pageIntro }, data === null ? t('loading') : hint)),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flex: 'none' } },
            kind === 'community'
              ? h(UiButton, { variant: 'primary', size: 'sm', onClick: () => actions.installTarget({}) }, `+ ${t('addPlugin')}`)
              : null,
            kind === 'community'
              ? h(RefreshButton, {
                t, busy: updates.busy, refreshedAt: updates.refreshedAt,
                onClick: updates.refresh, label: t('checkUpdates'), doneLabel: t('checkedUpdates'),
              })
              : null,
            h(RefreshButton, {
              t, busy: extensions.busy, refreshedAt: extensions.refreshedAt,
              onClick: extensions.refresh,
            }))),
        body,
        install !== null ? h(InstallModal, {
          t, busy, target: install,
          onClose: () => setInstall(null),
          onSubmit: installPlugin,
        }) : null,
        h(Notice, { toast: toast === null ? null : toast }))
    }

    function SystemTab(props) {
      return h(ComponentsTab, { t: props.t, dshLocale: props.dshLocale })
    }
    function OfficialTab(props) {
      return h(CategoryView, { ...props, kind: 'official', title: props.t('tabOfficial'), hint: props.t('officialHint') })
    }
    function PresetTab(props) {
      return h(CategoryView, { ...props, kind: 'preset', title: props.t('tabPreset') })
    }
    function CommunityTab(props) {
      return h(CategoryView, { ...props, kind: 'community', title: props.t('tabCommunity'), hint: props.t('communityHint') })
    }

    // ─── install ───────────────────────────────────────────────────────────

    function InstallModal(props) {
      const { t, busy, target, onClose, onSubmit } = props
      const [spec, setSpec] = useState(target?.spec ?? '')
      const [registry, setRegistry] = useState('')
      const [error, setError] = useState(null)
      const [pending, setPending] = useState(null)
      const submit = async (approvedBuilds) => {
        setError(null)
        setPending(null)
        const result = await onSubmit(spec.trim(), registry.trim() === '' ? undefined : registry.trim(), approvedBuilds)
        // The parent closes the modal when the plugin really landed. Anything else
        // leaves the reason on the form, where it can actually be read.
        if (result?.ok !== true) setError(result?.message ?? t('errOperation'))
        if (Array.isArray(result?.pendingBuilds) && result.pendingBuilds.length > 0) setPending(result.pendingBuilds)
      }
      const field = (label, node, hint) => h('div', { style: css.field },
        h('label', { style: css.label }, label), node,
        hint ? h('div', { style: css.label }, hint) : null)
      return h(UiModal, {
        title: target?.title ?? t('addPlugin'), onClose,
        footer: h(React.Fragment, null,
          h(UiButton, { variant: 'outline', onClick: onClose }, t('close')),
          h(UiButton, { variant: 'primary', disabled: busy || spec.trim() === '', onClick: () => submit(undefined) }, busy ? t('installing') : t('install'))),
      },
        target?.spec ? h('div', { style: css.rowModule }, target.spec) : null,
        field(t('addPlugin'),
          h(UiInput, { value: spec, onChange: (event) => setSpec(event.target.value), placeholder: 'dsh-notify-me' }),
          t('addPluginHint')),
        field('Registry',
          h(UiInput, { value: registry, onChange: (event) => setRegistry(event.target.value), placeholder: 'https://registry.npmjs.org/' })),
        error ? h('div', { style: css.err }, error) : null,
        pending
          ? h('div', { style: { marginTop: 12 } },
              h('div', { style: css.label }, t('pendingBuilds')),
              h('div', { style: css.rowModule }, pending.join(', ')),
              h(UiButton, { variant: 'primary', size: 'sm', disabled: busy, onClick: () => submit(pending) }, t('approveBuilds')))
          : null)
    }

    // ─── MCP panel ─────────────────────────────────────────────────────────

    function pairList(text) {
      const out = {}
      for (const line of String(text ?? '').split(/\r?\n/u)) {
        const trimmed = line.trim()
        if (trimmed === '') continue
        const index = trimmed.indexOf('=')
        if (index <= 0) continue
        out[trimmed.slice(0, index).trim()] = trimmed.slice(index + 1).trim()
      }
      return out
    }

    function pairText(map) {
      return Object.entries(map ?? {}).map(([key, value]) => `${key}=${value}`).join('\n')
    }

    const TRANSPORTS = ['stdio', 'streamable-http']

    function McpForm(props) {
      const { t, busy, initial, onClose, onSubmit } = props
      const [form, setForm] = useState(() => ({
        serverName: initial?.serverName ?? '',
        transport: TRANSPORTS.includes(initial?.transport) ? initial.transport : 'stdio',
        command: initial?.command ?? '',
        args: (initial?.args ?? []).join('\n'),
        url: initial?.url ?? '',
        headers: pairText(initial?.headers),
        env: pairText(initial?.env),
        cwd: initial?.cwd ?? '',
        enabled: initial?.enabled !== false,
      }))
      const [error, setError] = useState(null)
      const set = (key) => (event) => setForm(prev => ({ ...prev, [key]: event.target.value }))
      const field = (label, node, hint) => h('div', { style: css.field },
        h('label', { style: css.label }, label), node,
        hint ? h('div', { style: css.label }, hint) : null)
      const submit = () => {
        const name = form.serverName.trim()
        if (name === '') return setError(t('mcpNeedName'))
        if (!/^[A-Za-z0-9_-]{1,32}$/u.test(name)) return setError(t('mcpInvalidName'))
        const payload = { serverName: name, transport: form.transport, enabled: form.enabled, rowId: initial?.rowId }
        if (form.transport === 'stdio') {
          if (form.command.trim() === '') return setError(t('mcpNeedCommand'))
          payload.command = form.command.trim()
          payload.args = form.args.split(/\r?\n/u).map(line => line.trim()).filter(Boolean)
          payload.env = pairList(form.env)
          if (form.cwd.trim() !== '') payload.cwd = form.cwd.trim()
        } else {
          if (!/^https?:\/\//u.test(form.url.trim())) return setError(t('mcpNeedUrl'))
          payload.url = form.url.trim()
          payload.headers = pairList(form.headers)
        }
        setError(null)
        onSubmit(payload)
      }
      return h(UiModal, {
        title: initial === undefined ? t('mcpAdd') : `${t('mcpEdit')} · ${form.serverName}`, onClose,
        footer: h(React.Fragment, null,
          h(UiButton, { variant: 'outline', onClick: onClose }, t('close')),
          h(UiButton, { variant: 'primary', disabled: busy, onClick: submit }, busy ? t('installing') : (initial === undefined ? t('add') : t('mcpSave')))),
      },
        field(t('mcpName'),
          h(UiInput, { value: form.serverName, onChange: set('serverName'), disabled: initial !== undefined, placeholder: 'my-server' }),
          t('mcpNameHint')),
        field(t('mcpTransport'),
          h('select', { style: css.input, value: form.transport, onChange: set('transport') },
            TRANSPORTS.map(id => h('option', { key: id, value: id }, id))),
          t('mcpTransportHint')),
        form.transport === 'stdio'
          ? h(React.Fragment, null,
              field(t('mcpCommand'), h(UiInput, { value: form.command, onChange: set('command'), placeholder: 'npx' })),
              field(t('mcpArgs'), h(UiInput, { as: 'textarea', rows: 3, value: form.args, onChange: set('args'), placeholder: '-y\n@modelcontextprotocol/server-github' })),
              field(t('mcpEnv'), h(UiInput, { as: 'textarea', rows: 2, value: form.env, onChange: set('env'), placeholder: 'GITHUB_TOKEN=ghp_…' })),
              field(t('mcpCwd'), h(UiInput, { value: form.cwd, onChange: set('cwd') })))
          : h(React.Fragment, null,
              field(t('mcpUrl'), h(UiInput, { value: form.url, onChange: set('url'), placeholder: 'https://example.com/mcp' })),
              field(t('mcpHeaders'), h(UiInput, { as: 'textarea', rows: 2, value: form.headers, onChange: set('headers'), placeholder: 'Authorization=Bearer …' }))),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
          h(UiSwitch, { checked: form.enabled, label: t('mcpEnabled'), onChange: (next) => setForm(prev => ({ ...prev, enabled: next })) }),
          h('span', { style: css.label }, t('mcpEnabled'))),
        error ? h('div', { style: css.err }, error) : null)
    }

    function ToolRow(props) {
      const { tool, t, busy, act } = props
      return h('li', { style: css.row },
        h('div', { style: css.rowLine },
          h('div', { style: css.rowMain },
            h('div', { style: css.rowModule }, tool.rawName ?? tool.name),
            tool.description ? h('div', { style: css.cardDesc }, tool.description) : null),
          h('div', { style: css.cardEnd },
            h(UiSwitch, {
              checked: tool.disabled !== true, disabled: busy, label: tool.name, title: tool.name,
              onChange: (next) => act(() => postAction('tool.enable', { name: tool.name, enabled: next })),
            }))))
    }

    function McpRow(props) {
      const { server, t, busy, act, onEdit } = props
      // One server open at a time across both sections of this panel.
      const [open, setOpen] = useSharedOpen(props)
      const pluginOwned = server.origin === 'plugin'
      const tools = server.tools ?? []
      const target = server.transport === 'stdio'
        ? [server.command, ...(server.args ?? [])].filter(Boolean).join(' ')
        : server.url
      return h('li', { style: css.row },
        h('div', { style: css.rowLine },
          h('div', { style: css.rowMain },
            h('div', { style: css.titleRow },
              h('span', { style: css.rowId }, server.serverName),
              h(UiTag, { tone: 'neutral' }, server.transport),
              server.origin === 'own' ? h(UiTag, { tone: 'info' }, t('mcpOwn')) : null,
              pluginOwned ? h(UiTag, { tone: 'neutral' }, t('mcpFromPlugin')) : null),
            h('div', { style: css.rowModule }, target),
            h('div', { style: css.cardDesc },
              `${tools.length} ${t('tools')}`,
              server.ownerBundle ? ` · ${server.ownerBundle}` : ''),
            statusLine({ phase: server.fiberPhase, enabled: server.enabled, missing: server.missing === true, t })),
          h('div', { style: css.cardEnd },
            tools.length === 0 && server.dynamic !== true ? null : h(ExpandButton, { open, t, onClick: () => setOpen(open !== true) }),
            pluginOwned
              ? h(UiTooltip, { label: t('mcpPluginOwned') }, h(UiTag, { tone: 'neutral' }, '🔒'))
              : h(UiSwitch, {
                  checked: server.enabled === true, disabled: busy, label: server.serverName,
                  onChange: (next) => act(() => postAction('mcp.enable', { rowId: server.rowId, enabled: next })),
                }),
            server.editable === true && server.dynamic !== true
              ? h(UiButton, { variant: 'outline', size: 'sm', disabled: busy, onClick: () => onEdit(server) }, t('mcpEdit'))
              : null,
            server.removable === true
              ? h(UiButton, { variant: 'outline', size: 'sm', disabled: busy, onClick: () => act(() => postAction('mcp.remove', { rowId: server.rowId })) }, t('uninstall'))
              : null)),
        server.dynamic === true && open
          ? h('div', { style: css.details }, h('div', { style: css.cardDesc }, t('mcpDynamicRow')))
          : null,
        open
          ? h('div', { style: css.details },
              tools.length === 0
                ? h('div', { style: css.empty }, t('noTools'))
                : h('ul', { style: css.rows }, tools.map(tool => h(ToolRow, { key: tool.name, tool, t, busy, act }))))
          : null)
    }

    /**
     * The read + action loop both extension panels share: one route, one busy
     * flag, one notice. The route is read once per session — the frame's Refresh
     * button and an action that changes something are what re-read it.
     */
    function useExtensionData(loadUrl, t) {
      const store = useCachedRead(`ext:${loadUrl}`, () => fetchJson(loadUrl))
      const [toast, showToast] = useToast()

      const act = useCallback(async (fn) => {
        try {
          const result = await fn()
          const info = outcomeOf(result, t)
          showToast(info.kind, info.text)
          await store.reload()
          invalidateAll()
        } catch (cause) { showToast('error', String(cause?.message ?? cause)) }
      }, [store, showToast, t])

      return {
        state: store.data, error: store.error, busy: store.busy,
        refreshedAt: store.refreshedAt, load: store.reload, refresh: store.refresh,
        act, notice: toast,
      }
    }

    /** One titled group of rows, in DSH's own group-heading metrics. */
    function PanelSection(props) {
      return h('div', { style: css.group },
        h('div', { style: css.groupHead },
          h('h3', { style: css.groupTitle }, props.title),
          h('span', { style: css.sectionCount }, String(props.count))),
        props.children)
    }

    /**
     * The frame both extension panels draw, borrowed leaf for leaf from the
     * Plugins page so the sidebar version and the tab version read as the same
     * screen:
     *
     *   root      flex column, centered children, gap 32, pad `0 clamp(24px,4vw,48px) 48px`
     *   children  width 100%, max-width 960  (`.page > *` in the shipped sheet —
     *             without this a column flex parent leaves every child at its
     *             content width, which is what squeezed the old panel into the middle)
     *   head      padding-top 28, space-between, gap 16
     *   title     20/28 weight 500; intro 13/20 secondary, 4px under the title
     */
    function PanelFrame(props) {
      const { t, title, hint, data, shell, action, secondary } = props
      const page = shell === 'page'
      // The sidebar is its own page, so it carries the page-head top clearance;
      // inside the tab seat the shipped page already printed that header above
      // the strip, and repeating its padding would open a second gap.
      const head = h('div', {
        style: { ...css.pageHead, width: '100%', maxWidth: 960, ...(page ? null : { paddingTop: 0 }) },
      }, 
        h('div', { style: { minWidth: 0 } },
          // Sidebar seat: it is its own page, so it carries the page title,
          // exactly like the Plugins page does. Tab seat: the shipped page has
          // already printed "插件" above the strip, and the tab's own name is in
          // the strip, so a third heading would be noise — only the intro shows.
          page ? h('h1', { style: css.pageTitle }, title) : null,
          h('p', { style: css.pageIntro }, hint)),
        h('div', { style: css.toolbar },
          secondary === undefined ? null : secondary,
          action === undefined ? null : action,
          h(RefreshButton, { t, busy: data.busy, refreshedAt: data.refreshedAt, onClick: data.refresh })))

      const body = h(React.Fragment, null,
        head,
        data.error ? h('div', { style: { ...css.err, width: '100%', maxWidth: 960 } }, `${t('failed')}: ${data.error}`) : null,
        data.state === null && data.error === null
          ? h('div', { style: { ...css.empty, width: '100%', maxWidth: 960 } }, t('loading'))
          : null,
        // The content column carries the same width cap as the header, so rows
        // line up under the title instead of drifting to the centre.
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: 32, width: '100%', maxWidth: 960 } }, props.children),
        h(Notice, { toast: data.notice }))

      // Both seats draw the same root. A tab adds nothing: the shipped page
      // already supplies the scroll container and the page padding around it.
      return shell === 'page'
        ? h('section', { style: { ...css.page, height: '100%', overflowY: 'auto' }, 'aria-busy': data.busy }, body)
        : h('div', { style: { ...css.page, gap: 24, padding: 0 }, 'aria-busy': data.busy }, body)
    }

    function McpPanel(props) {
      const { t, shell } = props
      const [adding, setAdding] = useState(false)
      const [editing, setEditing] = useState(null)
      // One MCP server expanded at a time across both sections.
      const serverOpen = useOpenKey()
      const data = useExtensionData(`${API}/mcp`, t)
      const servers = data.state?.servers ?? []
      const manual = servers.filter(server => server.origin !== 'plugin')
      const owned = servers.filter(server => server.origin === 'plugin')
      const list = (items) => items.length === 0
        ? h('div', { style: css.empty }, t('empty'))
        : h('ul', { style: css.rows }, items.map(server => h(McpRow, {
            key: server.rowId, server, t, busy: data.busy, act: data.act, onEdit: setEditing,
            openState: serverOpen, openKey: server.rowId,
          })))
      return h(PanelFrame, {
        t, shell, title: t('tabMcp'), hint: t('mcpHint'), data,
        action: h(UiButton, { variant: 'primary', size: 'sm', disabled: data.busy, onClick: () => setAdding(true) }, `+ ${t('add')}`),
      },
        h(PanelSection, { title: t('mcpManual'), count: manual.length }, list(manual)),
        owned.length === 0 ? null : h(PanelSection, { title: t('mcpFromPlugin'), count: owned.length }, list(owned)),
        adding ? h(McpForm, {
          t, busy: data.busy,
          onClose: () => setAdding(false),
          onSubmit: async (payload) => { await data.act(() => postAction('mcp.add', payload)); setAdding(false) },
        }) : null,
        editing ? h(McpForm, {
          t, busy: data.busy, initial: editing,
          onClose: () => setEditing(null),
          onSubmit: async (payload) => { await data.act(() => postAction('mcp.update', payload)); setEditing(null) },
        }) : null)
    }

    // ─── skills panel ──────────────────────────────────────────────────────

    function SkillRow(props) {
      const { skill, t, busy, act } = props
      const pluginOwned = skill.origin === 'plugin'
      const path = skill.directory ?? skill.path ?? ''
      return h('li', { style: css.row },
        h('div', { style: css.rowLine },
          h('div', { style: css.rowMain },
            h('div', { style: css.titleRow },
              h('span', { style: css.rowId }, skill.name),
              pluginOwned ? h(UiTag, { tone: 'neutral' }, t('skillFromPlugin')) : h(UiTag, { tone: 'info' }, t('skillManual')),
              h(UiTag, { tone: 'neutral', title: skill.linked === true ? 'symlink / junction' : 'real directory' }, skill.linked === true ? t('skillLinked') : t('skillCopy')),
              skill.modelInvocable !== true ? h(UiTag, { tone: 'neutral' }, t('skillUserOnly')) : null,
              skill.userInvocable !== true ? h(UiTag, { tone: 'neutral' }, t('skillModelOnly')) : null),
            h('div', { style: css.cardDesc }, skill.description ?? ''),
            h('div', { style: css.rowModule }, skill.ownerPackage ? `${skill.ownerPackage} · ` : '', path),
            statusLine({ phase: null, enabled: skill.disabled !== true, t })),
          h('div', { style: css.cardEnd },
            pluginOwned
              ? h(UiTooltip, { label: t('mcpPluginOwned') }, h(UiTag, { tone: 'neutral' }, '🔒'))
              : h(UiSwitch, {
                  checked: skill.disabled !== true, disabled: busy, label: skill.name, title: t('skillToggleHint'),
                  onChange: (next) => act(() => postAction('skill.enable', { name: skill.name, enabled: next })),
                }),
            // Only a skill the user owns gets an open-folder button: a
            // plugin-shipped one lives inside its package (app.asar, or a temp
            // folder extracted on demand), and that is not a place the user can
            // act on — the lock tag above already says the plugin owns it.
            pluginOwned ? null : h(UiButton, {
              variant: 'outline', size: 'sm', disabled: busy,
              onClick: () => act(() => postAction('skill.reveal', { path })),
            }, t('skillOpen')),
            skill.removable === true ? h(UiButton, {
              variant: 'outline', size: 'sm', disabled: busy,
              onClick: () => { if (window.confirm(t('confirmRemoveSkill'))) act(() => postAction('skill.remove', { name: skill.name })) },
            }, t('skillRemove')) : null)))
    }

    function SkillsPanel(props) {
      const { t, shell } = props
      const data = useExtensionData(`${API}/skills`, t)
      const skills = data.state?.skills ?? []
      const manual = skills.filter(skill => skill.origin !== 'plugin')
      const owned = skills.filter(skill => skill.origin === 'plugin')
      const list = (items) => items.length === 0
        ? h('div', { style: css.empty }, t('empty'))
        : h('ul', { style: css.rows }, items.map(skill => h(SkillRow, {
            key: skill.name, skill, t, busy: data.busy, act: data.act,
          })))
      return h(PanelFrame, {
        t, shell, title: t('tabSkills'), hint: t('skillsHint'), data,
        // Same toolbar as the MCP panel, in the same order: the library action
        // first, then refresh. Skills have no "add" because a skill is a folder,
        // so the button that matters is the one that opens where they live.
        secondary: h(UiButton, {
          variant: 'outline', size: 'sm', disabled: data.busy,
          onClick: () => data.act(() => postAction('skill.reveal', {})),
        }, t('skillLibrary')),
      },
        h(PanelSection, { title: t('skillManual'), count: manual.length }, list(manual)),
        owned.length === 0 ? null : h(PanelSection, { title: t('skillFromPlugin'), count: owned.length }, list(owned)),
        h(PromptPanel, { t }))
    }

    /**
     * The DSH system prompt, in four parts:
     *
     *   documents  the instruction files DSH reads (AGENTS.md and friends),
     *               editable here and saved straight back to disk;
     *   folders    where those files live, openable in the file manager;
     *   sections   the prompt sections the running host assembles (read only);
     *   persona    the prefix and suffix that wrap the assembled prompt.
     *
     * It sits inside the Skills page because both are things the host reads
     * rather than things it runs.
     */
    function PromptPanel(props) {
      const { t } = props
      const data = useExtensionData(`${API}/prompts`, t)
      const [editing, setEditing] = useState(null)
      const state = data.state
      const documents = state?.documents ?? []
      const folders = state?.folders ?? []
      const sections = state?.sections ?? []
      const persona = state?.persona ?? null

      const docList = documents.length === 0
        ? h('div', { style: css.empty }, t('promptNoDocuments'))
        : h('ul', { style: css.rows }, documents.map(doc => h(PromptDocumentRow, {
            key: doc.path, doc, t, busy: data.busy, act: data.act, onEdit: setEditing,
          })))
      const folderList = folders.length === 0
        ? h('div', { style: css.empty }, t('empty'))
        : h('ul', { style: css.rows }, folders.map(folder => h(PromptFolderRow, {
            key: folder.path, folder, t, busy: data.busy, act: data.act,
          })))
      const sectionList = sections.length === 0
        ? h('div', { style: css.empty }, t('promptNoSections'))
        : h('ul', { style: css.rows }, sections.map(section => h('li', { key: section.name, style: css.row },
            h('div', { style: css.rowMain },
              h('div', { style: css.rowId }, section.name),
              h('pre', { style: { ...css.promptText, maxHeight: 240, overflow: 'auto', margin: 0 } }, section.text)))))

      return h(React.Fragment, null,
        h('div', { style: css.group },
          h('div', { style: css.groupHead },
            h('h3', { style: css.groupTitle }, t('promptTitle')),
            h(RefreshButton, { t, busy: data.busy, refreshedAt: data.refreshedAt, onClick: data.refresh }))),
        h(PanelSection, { title: t('promptDocsTitle'), count: documents.length },
          h('p', { style: css.hint }, t('promptDocsHint')),
          docList),
        h(PanelSection, { title: t('promptFoldersTitle'), count: folders.length },
          h('p', { style: css.hint }, t('promptFoldersHint')),
          folderList),
        h(PanelSection, { title: t('promptSectionsTitle'), count: sections.length },
          h('p', { style: css.hint }, t('promptSectionsHint')),
          sectionList),
        h(PanelSection, { title: t('promptPersonaTitle'), count: 2 },
          h('p', { style: css.hint }, t('promptPersonaHint')),
          h(PersonaEditor, { t, persona, busy: data.busy, act: data.act })),
        editing === null ? null : h(PromptDocumentModal, {
          t, doc: editing, busy: data.busy,
          onClose: () => setEditing(null),
          onSave: async (content) => {
            await data.act(() => postAction('prompt.save', { path: editing.path, content }))
            setEditing(null)
          },
        }),
        h(Notice, { toast: data.notice }))
    }

    /** One instruction file: its path, its folder, and the two ways to use it. */
    function PromptDocumentRow(props) {
      const { doc, t, busy, act, onEdit } = props
      const scope = doc.scope === 'project' ? 'promptScopeProject' : 'promptScopeGlobal'
      return h('li', { style: css.row },
        h('div', { style: css.rowLine },
          h('div', { style: css.rowMain },
            h('div', { style: css.titleRow },
              h('span', { style: css.rowId }, doc.displayPath),
              h(UiTag, { tone: 'neutral' }, t(scope)),
              h(UiTag, { tone: 'neutral' }, String(doc.size) + ' B')),
            h('div', { style: css.rowModule }, doc.directory)),
          h('div', { style: css.cardEnd },
            h(UiButton, { variant: 'outline', size: 'sm', disabled: busy, onClick: () => onEdit(doc) }, t('promptEdit')),
            h(UiButton, { variant: 'outline', size: 'sm', disabled: busy, onClick: () => act(() => postAction('prompt.reveal', { path: doc.path })) }, t('promptOpenFolder')))))
    }

    /** One folder that holds instruction files, with the button that opens it. */
    function PromptFolderRow(props) {
      const { folder, t, busy, act } = props
      const scope = folder.kind === 'project' ? 'promptScopeProject' : 'promptScopeGlobal'
      return h('li', { style: css.row },
        h('div', { style: css.rowLine },
          h('div', { style: css.rowMain },
            h('div', { style: css.titleRow },
              h('span', { style: css.rowId }, folder.display),
              h(UiTag, { tone: 'neutral' }, t(scope))),
            h('div', { style: css.rowModule }, folder.path)),
          h('div', { style: css.cardEnd },
            h(UiButton, { variant: 'outline', size: 'sm', disabled: busy, onClick: () => act(() => postAction('prompt.reveal', { path: folder.path })) }, t('promptOpenFolder')))))
    }

    /** The persona prefix and suffix, saved through the host's own config row. */
    function PersonaEditor(props) {
      const { t, persona, busy, act } = props
      const [prefix, setPrefix] = useState(String(persona?.prefix ?? ''))
      const [suffix, setSuffix] = useState(String(persona?.suffix ?? ''))
      useEffect(() => {
        setPrefix(String(persona?.prefix ?? ''))
        setSuffix(String(persona?.suffix ?? ''))
      }, [persona?.prefix, persona?.suffix])
      if (persona === null || persona?.editable !== true) {
        return h('div', { style: css.empty }, t('promptNoPersona'))
      }
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 12 } },
        h('div', { style: css.field },
          h('label', { style: css.label }, t('promptPrefixLabel')),
          h(UiInput, { as: 'textarea', rows: 4, value: prefix, onChange: (event) => setPrefix(event.target.value) })),
        h('div', { style: css.field },
          h('label', { style: css.label }, t('promptSuffixLabel')),
          h(UiInput, { as: 'textarea', rows: 4, value: suffix, onChange: (event) => setSuffix(event.target.value) })),
        h('div', null,
          h(UiButton, { variant: 'primary', size: 'sm', disabled: busy, onClick: () => act(() => postAction('prompt.persona', { prefix, suffix })) }, busy ? t('saving') : t('save'))))
    }

    /** Edit one instruction file without leaving the page. */
    function PromptDocumentModal(props) {
      const { t, doc, busy, onClose, onSave } = props
      const [text, setText] = useState('')
      const [error, setError] = useState(null)
      const [loading, setLoading] = useState(true)

      useEffect(() => {
        let live = true
        postAction('prompt.read', { path: doc.path })
          .then((value) => {
            if (!live) return
            setText(String(value?.content ?? ''))
            setLoading(false)
          })
          .catch((cause) => {
            if (!live) return
            setError(String(cause?.message ?? cause))
            setLoading(false)
          })
        return () => { live = false }
      }, [doc.path])

      return h(UiModal, {
        title: t('promptEdit') + ' · ' + doc.displayPath, onClose,
        footer: h(React.Fragment, null,
          h(UiButton, { variant: 'outline', onClick: onClose }, t('close')),
          h(UiButton, { variant: 'primary', disabled: busy || loading, onClick: () => onSave(text) }, busy ? t('saving') : t('save'))),
      },
        loading ? h('div', { style: css.empty }, t('loading')) : null,
        h(UiInput, { as: 'textarea', rows: 18, value: text, onChange: (event) => setText(event.target.value) }),
        error ? h('div', { style: css.err }, error) : null)
    }
    // ─── this plugin's own configuration card ──────────────────────────────

    function SettingsCard(props) {
      const { t } = props
      const { placement, load } = usePanelPlacement()
      const [busy, setBusy] = useState(false)
      const [toast, showToast] = useToast()

      const set = async (key, value) => {
        setBusy(true)
        try {
          const next = await postAction('ui.set', { [key]: value })
          setBusy(false)
          showToast('ok', t('settingsSaved'))
          invalidateAll()
          return next
        } catch (cause) { setBusy(false); showToast('error', String(cause?.message ?? cause)) }
      }

      const item = (key, label, hint, checked) => h('div', { style: { ...css.rowLine, padding: '10px 0' } },
        h('div', { style: css.rowMain },
          h('div', { style: css.rowId }, label),
          h('div', { style: css.cardDesc }, hint)),
        h('div', { style: css.cardEnd },
          h(UiSwitch, { checked, disabled: busy, label, onChange: (next) => set(key, next) })))

      return h('div', { style: css.group, 'data-plugin-config': true },
        h('h3', { style: { ...css.groupTitle, fontSize: 15 } }, t('settingsTitle')),
        h('div', { style: css.hint }, t('settingsLead')),
        item('sidebarMcp', t('sidebarMcpLabel'), t('sidebarMcpHint'), placement.sidebarMcp),
        item('sidebarSkills', t('sidebarSkillsLabel'), t('sidebarSkillsHint'), placement.sidebarSkills),
        h(Notice, { toast }),
        // Reload the placement if another window changed it.
        h(ReloadOnInvalidate, { onReload: load }))
    }

    function ReloadOnInvalidate(props) {
      useEffect(() => {
        invalidators.add(props.onReload)
        return () => { invalidators.delete(props.onReload) }
      }, [props.onReload])
      return null
    }

    // ─── icons ─────────────────────────────────────────────────────────────

    const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round', strokeLinecap: 'round' }

    function makeIcon(children) {
      return function Icon(props) {
        const size = props?.size ?? 16
        return h('svg', {
          viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': true,
          style: { display: 'block', color: 'inherit', opacity: props?.active === true ? 1 : 0.78 },
        }, ...children)
      }
    }

    const McpIcon = makeIcon([
      h('circle', { key: 'a', cx: 6, cy: 12, r: 2.4, ...stroke }),
      h('circle', { key: 'b', cx: 18, cy: 6.5, r: 2.4, ...stroke }),
      h('circle', { key: 'c', cx: 18, cy: 17.5, r: 2.4, ...stroke }),
      h('path', { key: 'd', d: 'M8.2 11 15.8 7M8.2 13l7.6 4', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4 }),
    ])

    const SkillIcon = makeIcon([
      h('path', { key: 'a', d: 'M12 3.2 14.2 9l5.8.3-4.5 3.7 1.5 5.6L12 15.4 7 18.6l1.5-5.6L4 9.3 9.8 9z', ...stroke }),
    ])

    // ─── registration ──────────────────────────────────────────────────────

    const inject = ['slots', 'locale', 'remote', 'remote.pluginManager']

    /**
     * Register an entry only while it should be visible, and dispose it when it
     * should not: DSH's slot registration returns its own disposer. The default
     * is the opinion-free one — a sidebar button is an opt-in the user makes.
     */
    function createGate(register, initiallyVisible = false) {
      let ready = false
      let wanted = initiallyVisible
      let dispose = null
      const flush = () => {
        if (!ready) return
        if (wanted && dispose === null) { dispose = register(); return }
        if (!wanted && dispose !== null) { const stop = dispose; dispose = null; stop() }
      }
      return {
        available: () => { ready = true; flush() },
        setVisible: (visible) => { wanted = visible === true; flush() },
      }
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'real-plugin:dictionaries')
      const t = ctx.locale.bind(NS)
      // DSH's own language preference, not the browser's: the components list
      // is answered by the Host, which picks its zh table by this value.
      const dshLocale = () => {
        try {
          const snapshot = ctx.locale.getSnapshot?.()
          const id = typeof snapshot === 'string' ? snapshot : snapshot?.id ?? snapshot?.locale
          return typeof id === 'string' && id !== '' ? id : 'zh'
        } catch { return 'zh' }
      }
      const face = createFace(ctx)

      // Six tabs in one strip. The two extension tabs are gated: while their
      // sidebar switch is on, the panel lives in the sidebar and the tab hides,
      // so each surface has exactly one entrance.
      const categoryTabs = [
        ['system', 'tabSystem', 10, SystemTab],
        ['official', 'tabOfficial', 20, OfficialTab],
        ['preset', 'tabPreset', 30, PresetTab],
        ['community', 'tabCommunity', 40, CommunityTab],
      ]
      const registerTab = ([id, labelKey, order, Component]) => ctx.slots.register({
        name: 'plugins.tab',
        id: `real-plugin-${id}`,
        order,
        label: () => t(labelKey),
        locale: NS,
        inject: () => ({ face, dshLocale }),
      }, Component)
      ctx.slots.inject('plugins.tab', () => categoryTabs.map(registerTab))

      // This plugin's own switches, on its configuration page. The shipped page
      // asks the same key for two shapes: a one-line summary and the full page.
      // The summary has no room for switches, so returning nothing there keeps
      // the page form the single place to change them.
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register(
        { name: 'plugins.bundle.config', key: 'dsh-real-plugin', locale: NS },
        (props) => props.view === 'summary' ? null : h(SettingsCard, { t: props.t })))

      // Sidebar seats, gated by those switches: the registrations are created
      // when the switch goes on and disposed when it goes off, so a disabled
      // switch leaves neither an icon nor a panel behind. A panel needs both
      // seats to exist — `sidebar.panellist` for its icon, `main` for the body.
      const seats = { icons: false, main: false, pluginsTab: false }
      const sidebarGate = (kind, labelKey, Icon, Panel, order) => createGate(() => {
        const offs = [
          ctx.slots.register({ name: 'main', key: kind, locale: NS }, (props) => h(Panel, { ...props, shell: 'page' })),
          ctx.slots.register({ name: 'sidebar.panellist', id: kind, order, label: () => t(labelKey), locale: NS }, Icon),
        ]
        return () => {
          for (const off of offs) {
            try { if (typeof off === 'function') off() } catch { /* already gone */ }
          }
        }
      })
      // The inverse gate: while the sidebar seat exists, the same panel's tab
      // on the Plugins page is disposed, and it comes back when the switch goes
      // off again.
      const tabGate = (kind, labelKey, order, Panel) => createGate(() => {
        const off = ctx.slots.register({
          name: 'plugins.tab',
          id: `real-plugin-${kind}`,
          order,
          label: () => t(labelKey),
          locale: NS,
          inject: () => ({ face, dshLocale }),
        }, Panel)
        return () => { try { off() } catch { /* already gone */ } }
      }, true)
      const gates = {
        [PANEL_MCP]: sidebarGate(PANEL_MCP, 'navMcp', McpIcon, McpPanel, 2),
        [PANEL_SKILLS]: sidebarGate(PANEL_SKILLS, 'navSkills', SkillIcon, SkillsPanel, 3),
      }
      // A tab gate opens when its sidebar gate is closed, and vice versa.
      const tabGates = {
        [PANEL_MCP]: tabGate('mcp', 'tabMcp', 50, McpPanel),
        [PANEL_SKILLS]: tabGate('skills', 'tabSkills', 60, SkillsPanel),
      }
      // A panel's two entrances depend on DIFFERENT seats, and each must open on
      // its own: the sidebar one needs `main` + `sidebar.panellist` (both exist
      // from boot), while the tab one needs the Plugins page to have rendered.
      // Gating both on all three seats is what made a restarted app lose the
      // sidebar entries: the Plugins page had never been opened, so its tab seat
      // never appeared and the sidebar gate never opened.
      const seatsReady = () => {
        if (seats.main && seats.icons) {
          for (const gate of Object.values(gates)) gate.available()
        }
        if (seats.pluginsTab) {
          for (const gate of Object.values(tabGates)) gate.available()
        }
      }
      ctx.slots.inject('main', () => { seats.main = true; seatsReady() })
      ctx.slots.inject('sidebar.panellist', () => { seats.icons = true; seatsReady() })
      ctx.slots.inject('plugins.tab', () => { seats.pluginsTab = true; seatsReady() })

      // The seats exist; now read the placement and let the switches drive them.
      // `setVisible` remembers the answer even before a seat is ready, and
      // `available()` applies it later, so the order of these events no longer
      // matters.
      const poll = async () => {
        try {
          const value = await fetchJson(`${API}/ui`)
          const mcp = value?.sidebarMcp === true
          const skills = value?.sidebarSkills === true
          gates[PANEL_MCP].setVisible(mcp)
          gates[PANEL_SKILLS].setVisible(skills)
          // Exactly one entrance per panel: the tab exists only when the
          // sidebar seat does not.
          tabGates[PANEL_MCP].setVisible(!mcp)
          tabGates[PANEL_SKILLS].setVisible(!skills)
        } catch { /* host half not up yet: try again on the next invalidation */ }
      }
      ctx.effect(() => {
        poll()
        invalidators.add(poll)
        const off = face.onChanged(() => { poll(); invalidateLoaded() })
        return () => {
          invalidators.delete(poll)
          try { off() } catch { /* gone */ }
        }
      }, 'real-plugin:placement')
    }

    return { name: 'dsh-real-plugin', inject, apply }
  },
})
