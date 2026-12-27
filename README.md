# Real Plugin

在 DSH 桌面端的「插件」页里追加六个标签：**系统插件 / 官方插件 / 会话插件 / 社区插件 / MCP 服务器 / 技能 Skill**，
并对外发布一个 Host 服务供其它插件复用同一套管理能力。
它只做**管理界面**：不改变任何扩展的安装、卸载或加载路径——所有变更都走 DSH 自己的通道。

```
已安装  发现  系统 官方 会话 社区  MCP 技能
```

DSH 把「已安装」硬编码在标签条第一位、「发现」用默认 order 0 紧随其后；本插件的
四个分类用 order 10–40 排在「发现」右侧，两个扩展面板（order 50/60）在最右。
插件无法把标签条拆成多段胶囊——原页面只暴露 `plugins.tab` 一个标签位，没有可挂第二条
的插槽（已核对页面渲染的全部 9 个子槽），所以采用连续排布、不加任何分隔符号。

## 安装

需要 DSH **0.4.0-rc.1**（桌面端）与 Node **20.3 或以上**。更低版本的 Host 会按
`engines.dsh` 拒绝加载，而不是带着半个页面运行。

DSH 的插件安装入口支持两种地址：

- **GitHub 仓库地址**（DSH 先执行 `git ls-remote` 探测，再用 pnpm 拉取）：
  `github:yuexian7/dsh-real-plugin`
  或 `https://github.com/yuexian7/dsh-real-plugin`
- **Release 资产 URL**（不做 Git 探测，直接下载 tarball）：
  `https://github.com/yuexian7/dsh-real-plugin/releases/download/v0.4.0/dsh-real-plugin-0.4.0.tgz`

也可以从 Release 的 **Assets** 下载 `dsh-real-plugin-0.4.0.tgz` 后，把它的绝对路径填进安装框。
同名 `.tgz.sha256` 是该资产的 SHA-256；PowerShell 核对：

```powershell
Get-FileHash -Algorithm SHA256 "$HOME\Downloads\dsh-real-plugin-0.4.0.tgz"
```

装好后刷新现有页面即可看到新标签；插件不会自行安装、也不会改动任何别的插件。

> 如果安装日志停在 `git -c credential.helper= ls-remote -- https://github.com/... HEAD`，
> 说明当前网络无法用 Git 访问 GitHub。这是网络问题，不是安装包问题：给 Git 配好代理，
> 或改用上面的 Release 资产 URL / 本地 tarball。

## 每个标签做什么

### 系统插件（组件视图）

不再按 bundle 罗列，而是把 DSH 自带的所有组件**混在一起、按功能分组**展开：
内核与服务骨架、模型与账号、Agent 运行、工具与执行、沙箱与权限、联网能力、会话与上下文、扩展与生态、界面与外观、存储与遥测。

每个组件一行：

- **说明文本**：标题下方一行 = 官方描述 + 关闭影响（"关闭后侧栏的品牌标志将变回默认样式。"）。
  `description` 是包作者写在 `package.json` 里的官方描述（运行时读取；中文环境用 `zh-descriptions.js` 的翻译）。
  **没有把握的组件不写影响、也不给开关**，右侧标"不可停用"。
- **排序**：每组内可停用的在最上，其次可配置的，最后只读。
- **开关**：有影响说明的组件才能停用；风险大的组在组标题下有一句提醒，组件行上不再单独挂标签。
- **配置**：声明了配置 schema 且可被 profile 寻址的组件带「配置」按钮，**就地弹出编辑器**
  （当前值 + schema 字段提示 + JSON 编辑），不跳页、不丢列表位置；保存前经 DSH 自己的 schema 校验，无效值不落盘。
- **恢复默认设置**（标题右侧，刷新按钮左边）：只恢复**本插件改过**的组件配置。归属在写入时记录于
  `state.json.ownConfigs`；profile 里手写的配置、以及所有组件的停用/启用状态都不会被动。
  完成后报告"已恢复 N 个；M 个你手写的配置未改动"。
- **只列正在生效的组合**：官方标签里的按需 bundle（`official: true`）、社区标签里的依赖、
  以及 headless / sdk / acp 这些没有组合进本 profile 的安装包，它们的组件都不出现在这里。
  一个组件属于哪个标签，就只在那一个标签里出现，开关也随之只在那张卡片上。
- **官方默认停用的不列**：DSH 自带的组合会在自己的 patch 里关掉一批组件——Web 界面把工具、
  计划模式、todo 这些行交给**会话预设**按需挂载，所以它们在这一层是关的。这是出厂默认，
  不是哪个插件干的：这些行不再逐条列出，标题下只留一句"另有 N 个组件是官方组合默认停用的"。
  别的插件恰好也改过这类行（通常是调配置）时同样不列——它们本来就没开过，列出来只会错误地归罪于那个插件。
- **被谁停用**：被**可选官方插件**或**社区插件**关掉的组件才保留在列表里，名称右侧标出
  "被 X 停用"；社区插件写成"社区插件 · 名称"，官方插件写成"官方插件 · 名称"，
  多个停用方用"、"连起来，悬停可看包名。官方组合本身永远不作为停用方出现：
  被它默认关掉的行已经隐藏，列表里剩下的停用方都是真的插件。
- **被用户停用**：出厂是开着的组件、你自己把它关掉后，名称旁标"被用户停用"——依据是 profile
  patch 里你自己那一层写的 `disabled: true`，不会再让人以为是某个插件在背后动手。
- **接管方式分三种**：`listBundles()` 的 `overrides` 只给出被改动的行 id，说不出改的是什么，
  所以 Host 直接读 profile 的 `cordis.patch.yml`，按那一项的写法归类：
  带 `disabled: true` 是**被停用**、只带 `config:` 是**被配置接管**、自己另写了 `name:` 是**被模块替换**。
  标签上直接写这三种之一，不再是一个笼统的"被接管"——停用要回开关，配置接管要去看那个插件的设置，
  模块替换则本来就不该动。读不出写法的才退回"被接管"。
- **标题吸顶**：每组标题栏 `position: sticky`；组说明在标题下方，收起时也显示。
- **一次只展开一组**：打开第二组时第一组自动收起（见下面「展开即手风琴」）。

#### 能不能停用，由三个条件各自决定

以前只看"有没有写影响说明"，把另外两种失败混在了一起。现在 Host 对每行算三个独立事实，
页面据此决定给不给开关、给不给理由：

| 字段 | 含义 | 页面表现 |
| --- | --- | --- |
| `mounted` | 这一行是否真的在**正在运行的组合**里（能解析到 Loader entry） | false 时无开关 |
| `impact` | 有没有写清关闭后的影响（`catalog.js` / 包的元数据） | null 时标"不可停用"，悬停说明"官方描述里没有写清关闭后的影响" |
| `readOnlyReason` | DSH 自己拒绝改动：`management-required`（受保护模块，或管理器自己那一行）、`unaddressable`（profile 里找不到唯一可写的那一行） | 有值时标"不可停用"，悬停给出是哪一种 |

`switchable` 是这三者的合取，页面只用它一个字段决定画不画开关：
**只有"在运行 + 影响已知 + DSH 不拒绝"三者同时成立才有开关**。
`readOnlyReason` 通过 `listPlugins()` 拿（entry 只有 `entryId`，行 id 要再用 `ctx.loader.entries()` 换回来），
所以"点下去永远失败"的开关不会再出现。

### 官方插件 / 社区插件

bundle 卡片：描述在名称下一行，启停开关、配置、安装（缺失的按需 bundle）、卸载（社区）排在最右。
展开组件清单时，**标题栏吸顶**——滚到多深都能直接点「收回」。行同样带"被谁停用"的标注。

**仓库地址就写在版本号下面**：`名称 · v版本` 那一行的下方是插件的真实来源，整条显示、可点、可复制，
悬停给出完整 URL。地址由 Host 的 `/sources` 从**安装规格**推出来（profile 里记的就是它）：

| 安装规格 | 显示的地址 |
| --- | --- |
| `https://github.com/o/r/releases/download/v1/r-1.tgz` | 同一个 tarball URL |
| `github:o/r#v1` | `https://github.com/o/r` |
| `git+ssh://git@host/o/r.git` / `git@host:o/r.git` | `https://host/o/r` |
| `name@^1.0.0`（registry 依赖） | 包的 `repository` / `homepage`，都没有就用 npm 页面 |
| `link:../x` / `file:../x`（本地开发） | 不显示 |

桌面端把页面放在沙箱里，`target=_blank` 会被丢掉，所以点击同时发 `link.open` 让 **Host** 用系统默认浏览器打开；
链接本身仍是真 `<a href>`，中键、复制链接、Ctrl+点击都照常。

**添加插件**走 Host 的 `plugin.install`，而不是直接把 DSH 的返回值当成功：

- DSH 把"拒绝"也报成 `changed: false`（失败时 profile 已被还原），只看这个字段会把回滚当成功。
  现在读的是 `application` 与 `error.code`，失败时表单**不关闭**，把原因留在原地：
  不是插件、已安装、版本不兼容、需要先停 profile、脚本需要放行……
- 安装后在 5 秒内回查 `listBundles`，确认这个 bundle **真的进了列表**才算成功，并顺手刷新列表；
  没查到就提示"已安装但不在列表里"。
- 需要放行安装脚本时，`pendingBuilds` 直接取自返回值（不再从报错文本里猜），点一次即可带白名单重试。

### 社区插件：检查更新

「检查更新」按钮在「刷新」旁边；每次重启 DSH 后第一次进社区插件页也会自动检查一次（之后切标签不重查，手动点按钮重查）。

- **覆盖的来源**：npm registry（含 scoped 包、profile .npmrc 里配的 registry）、GitHub（release 资产 URL、
  github:owner/repo、git URL、git@，查 releases/latest，无 release 回退到 tags）、其它 git 主机
  （git ls-remote --tags）。纯本地的 link:/file:/workspace: 依赖跳过不查。
- 检查中显示实时进度「正在检查更新…已检查 x/N 个插件」（Host 逐插件计数，页面每 0.6 秒轮询 /updates/status）。
- 完成后：有更新显示「有 N 个插件有更新」，没有则显示「所有插件都是最新版本」。
- 查不到最新版本（源不可达、tag 无法比较）只计入"暂时无法确认"计数，不影响其它插件的结果。
- 有更新时列出「名称 当前版本 → 最新版本」，每个插件一个「更新」按钮，下面同样带该插件的仓库地址。
- **有 2 个以上要更新时，多一个「全部更新」**：一次点击按顺序一个个更新完。
  顺序是必须的——每个更新都要动同一个 profile manifest、同一把 lock、同一个 pnpm 进程，两个交叉执行会互相抢。
  某个插件失败不会中断后面的（一个上游坏掉不该让你丢掉另外五个），结束后逐条列出结果：✓/✕、版本变化、
  自动做过哪些修复、要不要重启。整个批次只提示一次重启。
- **更新绝不先把插件卸掉、再赌新版本能装上。** 硬性要求：更新失败唯一可接受的结果是"插件还在，
  并且知道它现在是哪个版本"。为此分两条路：
  1. **DSH 自己能更新的，交给 DSH 的 updateBundle**（`listBundles` 里 `update === 'registry'`，
     且目标是纯 `name@x.y.z`）：它先在 registry 上校验目标，失败时自己把卸掉的旧版本装回来。
     面板不重造这套流程——重造就是给"空窗期"扩容。
  2. **其余来源（tarball URL、git tag、DSH 不认的版本）走直连路径，但先装新版本、后卸旧版本**：
     `installBundle` 先试目标版本；只有 manager 回 `already-installed`（HMR 下依赖名还在 manifest 里，
     不能原位覆盖）时，才为了这一步去 `removeBundle`。所以离线、目标不是插件、构建被拒这类失败
     根本不会触发卸载——插件一直躺在那里。
- 每一步之后都**回查 `listBundles` 认账**，而不是相信 ChangeResult：装完回查、恢复完也回查。
  只有列表里确实查不到，才算"插件不在了"，也才会给出手动装回的精确 spec。
- 卸载前先记录旧版本的恢复规格：npm 范围固定为当前安装的确切版本（否则"恢复"会装成最新版），
  tarball URL 本身就是精确版本；确定不了恢复来源就取消更新，什么都不卸。
- 恢复按"精确版本 → 保存的原始 spec"两个候选依次试，且**不带 requestId**（和 DSH 一样）：
  取消更新不能把恢复也一起取消、留下一个已卸载的包。
- 结果分三种，页面说清是哪种：`rolledBack: null` 什么都没卸（"插件仍在，当前版本 x"）；
  `rolledBack: true` 确实装回了旧版本（"已自动装回旧版本 {version}，插件没有丢失"）；
  只有 `listed: false`（真的装不回来）才给手动装回的精确 spec。
- 进度按 requestId 匹配 manager 的两组事件：走 DSH 自己的更新时看 plugin-manager/update-state
  （校验目标 → 卸载旧版本 → 安装新版本 → 需要时装回旧版本），走直连路径时看
  plugin-manager/install-state（下载并安装目标版本，带 registry 尝试序号 → 正在应用）。
- 结果按 manager 的 application 字段区分：restart-required 提示"更新完成，重启 DSH 后生效"，
  否则"更新完成"；失败把 error.message 留在面板上。
- 进度与结果提示是社区标签页的本地状态，切到其它界面即消失；检查结果本身留在缓存里。
- 页面刷新了但 Host 还没重启（没有 /updates 路由）时，显示"重启 DSH 后即可使用"，不会误报全部最新。
- 「全部更新」在动手前**自己再查一次**：页面上的列表可能已经放了几分钟，把一个其实是最新的插件
  删掉重装毫无意义。查完只处理仍然落后的那些。

#### 更新失败时自动做的修复

目标是"能自己解决的绝不丢给你"，只在真的需要重启时才停下来说话。每一步都记录在返回值的
`repairs[]` 里，页面逐条写出来——悄悄修好会被当成 bug。

| 失败 | 自动做什么 | 重试 |
| --- | --- | --- |
| `bundle-in-use`（模块还挂着，卸不掉） | 先 `setBundleEnabled(name, false)` 把它停用，再卸一次 | 是，1 次 |
| `stop-profile`（没有 HMR，进程内卸不掉） | 不动手，直接说明需要重启 | 否 |
| `already-installed`（HMR 下依赖名还在 manifest 里） | 这时才 `removeBundle` 卸掉旧 spec，然后重装目标版本（这是更新唯一会卸载的时刻） | 是，1 次 |
| `stale-approval`（待批准的构建列表变了） | 从这次的失败结果里重读待批准项，重新提交 | 是，1 次 |
| `failedAt: build-blocked`（pnpm 拒绝构建脚本） | 取返回值里的 `pendingBuilds` 作为 `approvedBuilds` 重装（和安装表单同一个路径） | 是，1 次 |
| `failedAt: network` / `timeout` | 停 800ms 再试一次 | 是，1 次 |

其它错误（版本不兼容、不是插件、磁盘满、权限、完整性校验、401/403/404）不做无意义的重复尝试——
这些重试一百次结果一样，直接把原因留在面板上。
重试上限 2 次：够覆盖"再卸一次""放行构建"这类真·瞬时问题，又不会在一个彻底坏掉的插件上反复磨。

一句话概括这条底线：**只有"列表里确实查不到这个插件"这一种情况，页面才会让你手动装回**；
在那之前的所有失败路径——目标离线、不是插件、构建被拒、DSH 自己的恢复被拒——插件都还在，
提示会直接告诉你它现在是什么版本。（离线回归测试覆盖了每一条路径，见 `real-plugin-dev/host.test.mjs`
的 "updates.apply: the plugin must survive every failure" 一节。）

### 会话插件

每个会话模式一张卡片 →「插件清单」进清单页，左上角返回。自定义模式每行可停用/移除/**编辑 YAML**
（该行 `config:` 的内联编辑器，缩进由 Host 处理）；DSH 自带四个模式只读。

### 展开即手风琴

同一个列表里，**展开一个就自动收起上一个**，页面永远只有一处展开的内容：

| 列表 | 展开的对象 |
| --- | --- |
| 系统插件 | 十组组件（内核 / 模型 / Agent / 工具 / 沙箱 / 联网 / 会话 / 扩展 / 界面 / 遥测） |
| 官方 / 社区插件 | bundle 卡片里的组件清单 |
| MCP 服务器 | 单个服务器（手动与插件自带两个分区共用同一把钥匙） |
| 会话插件 | 一张卡片进清单页（本来就是互斥的视图切换） |

实现上钥匙在**父组件**手里（`useOpenKey`），往下传给每一行（`useSharedOpen`）：
一行自己关不掉兄弟行，因为它渲染不到兄弟行，只有父组件改钥匙才能做到。
没有父级钥匙时退回本地 `useState`，所以逐列表改造不会互相牵连。
行里记的只是"当前钥匙是不是我"，点击时把钥匙设成自己或清空。

### MCP 服务器 / 技能 Skill

手动添加的在上、插件自带的在下（带锁，随宿主启停）。MCP 行可展开，列出工具并逐个开关；
技能标出链接/副本，可停用（移入 `.disabled`）、删除、打开目录。两个面板头部一致：
MCP「+ 添加 · 刷新」，技能「打开技能库文件夹 · 刷新」，不再显示扫描路径。

### DSH 系统提示词（在「技能 Skill」页内）

技能页底部是「DSH 系统提示词」板块，分四块：

- **提示词文档**：DSH 真正会读的那些指令文件。发现规则与运行时一致——
  两个全局根（`$DSH_HOME` 与 `$DSH_AGENTS_HOME`，默认 `~/.dsh` 与 `~/.agents`）各一个 `AGENTS.md`，
  再加上从项目根（有 `.git` 的那一层）到会话工作目录的整条目录链，每层认 `AGENTS.md`、`CLAUDE.md`
  以及它们的 `.local` 变体。每行显示文件名、所在文件夹的绝对路径、文件大小，
  点「编辑」在弹窗里改内容并直接写回该文件。
- **文件夹**：上面这些文件所在的目录（两个全局根 + 目录链上的每一层），
  每行有「打开文件夹」按钮，在系统文件管理器里直接打开。
- **提示词段落**：正在运行的 `systemPrompt` 服务装配出来的段落（只读）。
  `includeHarnessIdentity` / `includeRuntimeContext` 之类开关控制着它。
- **人设**：装配在最前和最后的 `personaPrefix` / `personaSuffix`，可改。
  走的是 DSH 自己的 `configEditor`（`system-prompt` 那一行），保存后立即对下个会话生效。

写入有白名单：只有上面发现到的路径能写（读不到的文件也允许新建），
其它路径一律拒绝，不会变成一个任意文件写入口。

## 刷新与缓存

四个标签、两个侧栏面板共用同一份读取：打开插件页只读一次，来回切标签、离开再回来都不再重读——
以前每个标签挂载都会把 bundles、plugins、presets、组件各读一遍，切三次就是三遍。缓存留在进程内，
下面三种情况才会回到 Host：

- **点刷新**：读一次，成功后按钮本身显示「已刷新」3 秒再变回「刷新」。提示落在刚按的控件上，
  而不是飘一条 toast——列表长得一样时，人需要看见"这一次真的读了"。
- **改过数据之后**（启停、配置、安装、卸载、恢复默认）：动作后面静默重读一次，并把其它面板一起失效，
  所以下一次切过去看到的是新数据，而不是旧缓存。
- **DSH 广播 `plugin-manager/changed`**（例如在 DSH 自己的插件页装了一个包）：同样静默重读。

静默重读共用同一个进行中的请求，连点不会叠出多个 RPC；没有数据或读取失败时按钮不会显示「已刷新」。

## 待生效横幅

改动了但**当前进程看不到**的操作，会在页面顶部中间显示一条横幅：
"N 个插件待重启后生效 · M 个设置待刷新页面后生效"。例如模块被替换（`restart-required`）
或预设重组（新会话才用新清单）都会如实计数；点「知道了」可收起，记录持久化在
`$DSH_HOME/real-plugin/pending.json`，重开页面仍在。

## 侧栏是可选的

MCP 与技能面板默认只出现在「插件」页。在本插件自己的配置页
（插件列表 → Real Plugin → 配置）有两个开关，可把它们各自再放一份到首页侧栏。

- **一个面板只有一个入口**：开关打开时，侧栏出现图标与面板，同时「插件」页上对应的标签注销；
  关闭时反之。不会同时出现两处。
- **排版与插件页同源**：侧栏版就是同一组件换了个座位，根容器沿用插件页的度量
  （`padding: 0 clamp(24px,4vw,48px) 48px`、子元素 `width:100%; max-width:960px`、页头 28px 上留白、
  标题 20/28、简介 13/20、分组标题 14/22 + 计数 12/18、行 `padding:12px 2px` + 0.5px 分隔线）。
  这些数值取自 DSH 自己插件页的样式表，所以两个座位看起来是同一套界面。
- **状态持久化**：开关存在 `state.json`，重启后保持。侧栏入口不依赖「插件」页是否打开过——
  早期版本让它等待标签位就绪，重启后不打开插件页就没有图标，已修正并加了回归测试。

## 对第三方插件开放（realPlugin 服务）

Host 侧通过 `ctx.provide('realPlugin', service)` 发布能力，任何插件 `inject: ['realPlugin']`
即可使用：

```js
// 在你的插件 Host 半部分
export const inject = ['realPlugin']
export function apply(ctx) {
  const rp = ctx.realPlugin            // 版本 1
  await rp.listComponents()            // 组件清单：分组、描述、impact、可开关、可配置
  await rp.readConfig('hmr')           // 某行的当前配置 + 默认值 + JSON schema
  await rp.writeConfig('hmr', { root: [] })   // 经 DSH configEditor 写回并应用
  await rp.setRowEnabled('tool-web', false)   // 停用/启用组件（自动记录待重启）
  await rp.pending()                   // 当前待重启/待刷新清单
  await rp.placement()                 // 两个面板的侧栏开关状态
  await rp.run('mcp.add', { ... })     // 本面板的任何动作，同一套校验
}
```

服务随本插件启停；版本字段 `version: 1`，后续扩容只加方法不改语义。

## 技术要点（为什么这样做）

- **标签而非顶替**：原「插件」页声明的 9 个 `plugins.*` 子插槽是全局独占的
  （`slot "x" is already declared`），第二个注册无法再声明它们。做成标签，
  「发现」与各插件配置页原样可用；本插件停用即恢复原状。
- **就地配置**：DSH 的 `openBundle` 会把标签强制切回「已安装」（源码 `setTab("installed")`），
  用户会丢失位置。本插件读 `plugins.bundle.config` 同源的 `configEditor` 服务，
  在自己的页面里完成同样的写入。
- **说明以官方为准**：组件描述从已安装包的 manifest 运行时读取（`pluginPackages.metaOf`），
  impact 由 `catalog.js` 维护、只写有把握的；两者都不造。
- **控件与度量**：用宿主 `@deepseek-ai/dsh-client-ui-primitives`（Button/Switch/Tag/Input/Modal/Tooltip/StateDot/Toast），
  间距字号抄自原插件页样式表；旧宿主缺导出时退回本地等价物（Switch 连 36×20、`transform .12s ease` 都一致）。
- **MCP 两种传输**：`@deepseek-ai/dsh-mcp-client` 的配置是封闭二分支联合
  （`stdio` / `streamable-http`），没有 SSE 分支；表单只提供这两种。

## 写的字节

| 路径 | 内容 | 卸载后 |
|---|---|---|
| `$DSH_HOME/real-plugin/state.json` | 停用的工具名 + 两个侧栏开关 | **保留** |
| `$DSH_HOME/real-plugin/mcp.json` | 手动添加的 MCP 服务器 | 保留 |
| `$DSH_HOME/real-plugin/pending.json` | 待重启/待刷新记录 | 保留 |
| `<profile>/cordis.patch.yml` | `# >>> real-plugin:managed-mcp >>>` 托管块 | 块保留，可手删 |
| `<技能根>/.disabled/<条目>` | 被停用的用户技能 | 保留 |
| `<提示词文档>` | 本板块里保存的指令文件（AGENTS.md 家族） | 保留（本来就是你自己的文件） |

改动一律走 DSH 自己的通道（`pluginManager`、`configEditor`、Loader watcher）；
本插件不复制任何真值，每次读取现算，外部改动下一次读取即生效。

## 开发

在项目根目录运行：

```sh
node real-plugin-dev/host.test.mjs        # 170 项：清单、动作、来源归属、仓库地址、接管判定、更新不丢插件、自动修复、全部更新、YAML 编辑、提示词文档
node real-plugin-dev/client-smoke.test.mjs # 36 项：注册、门控、渲染树、交互回路、手风琴互斥、Remote 实参、提示词面板
node real-plugin-dev/patch-edit.test.mjs   # 7 例：profile 补丁编辑 4 例 + 3 例拒绝
node scripts/verify-package.mjs            # 打包、离线安装、逐字节比对、加载两个半部
node real-plugin-dev/harvest.mjs           # 从已安装的 app 提取组件官方描述（写 catalog 时用）
node real-plugin-dev/compare-patch.mjs     # 对比 profile 补丁与备份，列出丢失/新增/改动的行
```

`client.js` 是手写 `window.__ModuleLoader__.load` 形态，无需构建。测试放在包外，不进发布产物。

## 兼容性

当前对齐 DSH 0.4.0-rc.1（桌面端），`package.json` 里以 `engines.dsh: "^0.4.0-rc.1"`
声明，低于该版本的 Host 会拒绝加载而不是带着半个页面运行。分类、可配置性全部由
DSH 上报的字段推导（`availability` / `official` / `optional` / configEditor /
runtime.Config），没有自己维护的包名清单；以后新增官方 bundle 或组件会自动落位，
没写 impact 的新组件安全地显示为只读。

### 0.4 的工具注册表与系统组件

MCP 服务器页通过 `ctx.tools.getAll()` 读取工具定义，只展示名称、说明与开关状态。新会话的停用规则
不依赖服务器启动顺序。系统页补充了 59 个组件的功能分组与中文说明；未核实停用影响的组件仍不提供开关。

### Remote 实参规则

0.3 起 Client 的 Remote 走 typert 客户端，调用前按声明逐个校验实参个数：
`pluginManager.listBundles` 声明了一个可选的 `{ names? }` 记录，所以连“列出全部”
也必须显式传这个记录。写成 `listBundles()` 时页面不会崩，三个标签页只是各显示一行
"读取失败：client api: pluginManager/listBundles expected 1 argument(s), got 0"。
本插件传 `{}`（等于列出全部），并在 `client-smoke.test.mjs` 的 Remote 替身里
加了同样的实参校验，避免以后退回去。
