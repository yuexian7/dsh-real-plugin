// Offline gate for the Real Plugin host module: three list routes and every
// action, run against a scratch profile + scratch skill roots with a fake ctx.
// Deleted after use.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'

const HOME = join(process.env.TEMP ?? '/tmp', 'rp-home')
const PROFILE = join(process.env.TEMP ?? '/tmp', 'rp-profile')
const WORK = join(process.env.TEMP ?? '/tmp', 'rp-work')
for (const dir of [HOME, PROFILE, WORK]) { try { rmSync(dir, { recursive: true, force: true }) } catch { /* a junction left by a previous run */ } }
for (const dir of [HOME, PROFILE, WORK]) mkdirSync(dir, { recursive: true })
mkdirSync(join(HOME, 'skills', 'alpha-skill'), { recursive: true })
writeFileSync(join(HOME, 'skills', 'alpha-skill', 'SKILL.md'), `---\nname: alpha-skill\ndescription: The alpha skill\n---\nbody\n`)
mkdirSync(join(HOME, 'skills', 'beta-skill'), { recursive: true })
writeFileSync(join(HOME, 'skills', 'beta-skill', 'SKILL.md'), `---\nname: beta-skill\ndescription: The beta skill\n---\nbody\n`)
mkdirSync(join(PROFILE, 'node_modules', 'pkg-under-test', 'skills', 'gamma-skill'), { recursive: true })
writeFileSync(join(PROFILE, 'node_modules', 'pkg-under-test', 'skills', 'gamma-skill', 'SKILL.md'), `---\nname: gamma-skill\ndescription: plugin skill\n---\nbody\n`)

// Instruction files the prompt panel must find: one in the DSH home, two in
// the project, and a project marker so the chain starts here.
mkdirSync(join(HOME), { recursive: true })
writeFileSync(join(HOME, 'AGENTS.md'), '# global rules\n')
mkdirSync(join(WORK, '.git'), { recursive: true })
writeFileSync(join(WORK, 'AGENTS.md'), '# project rules\n')
writeFileSync(join(WORK, 'CLAUDE.md'), '# project notes\n')

process.env.DSH_HOME = HOME
// The reveal routes are tested for the folder they resolve, not for the window:
// a test run must not leave Explorer windows on the person's desktop.
process.env.RP_NO_REVEAL = '1'
process.env.DSH_PROFILE_DIR = PROFILE
process.chdir(WORK)

// Import through a scratch copy rather than a data URL: the module now imports
// its own catalog, and a data: base cannot resolve a relative specifier. The
// copy sits next to the real module so the import graph is the shipped one.
const realDir = new URL('../', import.meta.url)
const scratchDir = join(process.env.TEMP ?? '/tmp', 'rp-module')
rmSync(scratchDir, { recursive: true, force: true })
mkdirSync(scratchDir, { recursive: true })
for (const name of ['index.js', 'catalog.js', 'zh-descriptions.js']) {
  writeFileSync(join(scratchDir, name), readFileSync(new URL(name, realDir), 'utf8'))
}
writeFileSync(join(scratchDir, 'package.json'), '{"type":"module"}\n')
const mod = await import(`file://${join(scratchDir, 'index.js').replace(/\\/gu, '/')}`)

const PATCH = [
  '# my profile patch',
  '- insert:',
  '    - id: hand-mcp',
  '      name: "@deepseek-ai/dsh-mcp-client"',
  '      config:',
  '        serverName: "hand"',
  '        transport: "streamable-http"',
  '        url: "https://example.com/mcp"',
  '',
  '- insert:',
  '    - id: preset-mine',
  '      name: "@deepseek-ai/dsh-agent-preset"',
  '      config:',
  '        id: mine',
  '        name: 我的模式',
  '        plugins:',
  '          - id: tool-web',
  '            name: "@deepseek-ai/dsh-tool-web"',
  '          - id: grp',
  '            name: cordis:group',
  '            group: true',
  '            config:',
  '              - id: deep',
  '                name: "@deepseek-ai/dsh-tool-fs"',
  '',
  '# A row this person switched off by hand: DSH writes exactly this block.',
  '- id: hand-off',
  '  name: "@deepseek-ai/dsh-tool-skill"',
  '  disabled: true',
  '',
  '# A community plugin switching a shipped row off through its own patch: the',
  '# item names the row and says disabled, with no module of its own.',
  '- id: override-row',
  '  disabled: true',
  '',
  '# The same plugin carrying configuration for a row it does not declare.',
  '- id: both-row',
  '  config:',
  '    someSetting: 1',
].join('\n')
writeFileSync(join(PROFILE, 'cordis.patch.yml'), PATCH, 'utf8')

const rows = [
  { id: 'include', options: { id: 'include', name: 'cordis:include', config: { path: join(PROFILE, 'cordis.yml') } }, disabled: false, parent: { tree: { ctx: { baseUrl: `file:///${PROFILE.replace(/\\/gu, '/')}/cordis.yml` } } } },
  { id: 'include:hand-mcp', options: { id: 'hand-mcp', name: '@deepseek-ai/dsh-mcp-client', config: { serverName: 'hand', transport: 'streamable-http', url: 'https://example.com/mcp' } }, disabled: false, fiber: { state: 2, config: { serverName: 'hand', transport: 'streamable-http', url: 'https://example.com/mcp' } }, parent: { tree: { ctx: { baseUrl: `file:///${PROFILE.replace(/\\/gu, '/')}/cordis.yml` } } } },
  { id: 'include:pkg-mcp', options: { id: 'pkg-mcp', name: '@deepseek-ai/dsh-mcp-client', config: { serverName: 'frompkg', transport: 'stdio', command: 'node', args: ['server.js'], cwd: { __jsExpr: 'process.cwd()' } } }, disabled: true, fiber: undefined, parent: { tree: { ctx: { baseUrl: `file:///${PROFILE.replace(/\\/gu, '/')}/cordis.yml` } } } },
  { id: 'include:row-with-js-disabled', options: { id: 'dyn-mcp', name: '@deepseek-ai/dsh-mcp-client', config: { serverName: 'dyn', transport: 'stdio', command: 'x', disabled: { __jsExpr: "1 > 2" } } }, disabled: false, fiber: { state: 3, config: { serverName: 'dyn', transport: 'stdio', command: 'x' } }, parent: { tree: { ctx: { baseUrl: `file:///${PROFILE.replace(/\\/gu, '/')}/cordis.yml` } } } },
  { id: 'include:pkg', options: { id: 'pkg', name: 'pkg-under-test', config: {} }, disabled: false, fiber: { state: 2 }, parent: { tree: { ctx: { baseUrl: `file:///${PROFILE.replace(/\\/gu, '/')}/cordis.yml` } } } },
  { id: 'include:web', options: { id: 'web', name: '@deepseek-ai/dsh-web', config: {} }, disabled: false, fiber: { state: 2 }, parent: { tree: { ctx: { baseUrl: `file:///${PROFILE.replace(/\\/gu, '/')}/cordis.yml` } } } },
  // A shipped row another bundle switched off: the panel must name the bundle.
  { id: 'include:timer', options: { id: 'timer', name: '@deepseek-ai/cordis-plugin-timer', config: {} }, disabled: true, parent: { tree: { ctx: { baseUrl: `file:///${PROFILE.replace(/\\/gu, '/')}/cordis.yml` } } } },
  // The Web surface ships its agent rows off and mounts them from presets.
  { id: 'include:preset-owned', options: { id: 'preset-owned', name: '@deepseek-ai/dsh-tool-bash', config: {} }, disabled: true, parent: { tree: { ctx: { baseUrl: `file:///${PROFILE.replace(/\\/gu, '/')}/cordis.yml` } } } },
  // Switched off by the surface and by a community plugin: the person needs
  // the plugin's name, not the product's.
  { id: 'include:both-row', options: { id: 'both-row', name: '@deepseek-ai/dsh-tool-web', config: {} }, disabled: true, parent: { tree: { ctx: { baseUrl: `file:///${PROFILE.replace(/\\/gu, '/')}/cordis.yml` } } } },
  // Off because the person switched it off, not because any patch layer says so.
  { id: 'include:hand-off', options: { id: 'hand-off', name: '@deepseek-ai/dsh-tool-skill', config: {} }, disabled: true, parent: { tree: { ctx: { baseUrl: `file:///${PROFILE.replace(/\\/gu, '/')}/cordis.yml` } } } },
  // A shipped row that a community plugin's patch switched off: the row is in
  // the composition, is off, and the plugin that did it is not its inserter.
  { id: 'include:override-row', options: { id: 'override-row', name: '@deepseek-ai/dsh-tool-fs', config: {} }, disabled: true, parent: { tree: { ctx: { baseUrl: `file:///${PROFILE.replace(/\\/gu, '/')}/cordis.yml` } } } },
  // The two rows a community plugin's own patch layer touches: both are on, so
  // a takeover has to be reported without the row being switched off.
  { id: 'include:plugin-owned-config', options: { id: 'plugin-owned-config', name: '@deepseek-ai/dsh-attachment-local', config: {} }, disabled: false, parent: { tree: { ctx: { baseUrl: `file:///${PROFILE.replace(/\\/gu, '/')}/cordis.yml` } } } },
  { id: 'include:plugin-owned-swap', options: { id: 'plugin-owned-swap', name: '@deepseek-ai/dsh-client-modules', config: {} }, disabled: false, parent: { tree: { ctx: { baseUrl: `file:///${PROFILE.replace(/\\/gu, '/')}/cordis.yml` } } } },
]

// A stand-in for DSH's config-editor: rows with an inherited layer, an override
// written by hand (never owned by the panel) and one the panel will write.
const configRows = [
  { entry: { id: 'include:hand-config', options: { id: 'hand-config', name: '@deepseek-ai/dsh-hand' } }, inherited: { a: 1 }, override: { a: 2 } },
  { entry: { id: 'include:panel-config', options: { id: 'panel-config', name: '@deepseek-ai/dsh-panel' } }, inherited: { b: 1 }, override: {} },
  { entry: { id: 'include:system-prompt', options: { id: 'system-prompt', name: '@deepseek-ai/dsh-system-prompt' } }, inherited: { personaPrefix: 'You are a coding agent.', personaSuffix: '' }, override: {} },
]
const configEdits = []
// Bundles a test install adds, and what the panel asked the manager for.
const installedBundles = []
// How the fake manager refuses the next removal or install. The panel's repair
// paths are what these tests are about, so each one is scripted here.
let refuseMode = 'always'
let buildBlockMode = 'always'
const bundleEnableCalls = []
const installCalls = []
const removeCalls = []
// Plugins whose target install fails only AFTER the old version is gone — the
// real shape of the hazard: the removal succeeded, the install did not.
const failAfterRemove = new Set()
// DSH's own update path, and the plugins whose copies it accepts.
const updateCalls = []
const updateRefused = new Set()
// Plugins whose update reaches DSH's removal and then fails its target install
// AND its own restore — the case the panel has to rescue.
const updateFailsHard = new Set()
const vanishAfterInstall = new Set()
// Plugins whose update fails its target, and whose old version DSH's own
// restore puts back: nothing for the panel to do but confirm it.
const ownRestores = new Set()

/**
 * Whether a spec names a registry package (so DSH can read its dependency name
 * before pnpm runs), as opposed to a tarball URL or a git spec, which DSH
 * resolves only by matching the saved dependency value exactly.
 */
function isRegistrySpec(spec) {
  if (spec.startsWith('http://') || spec.startsWith('https://')) return false
  if (spec.startsWith('github:') || spec.startsWith('git+') || spec.startsWith('git@')) return false
  if (spec.startsWith('file:') || spec.startsWith('link:') || spec.startsWith('workspace:')) return false
  return /^(@[^/@]+\/)?[^@/]+(@\S*)?$/u.test(spec)
}

/** The version a spec installs, read from a `@1.2.3` tail or a `-1.2.3.tgz` file name. */
function guessVersion(spec) {
  return /@(\d+\.\d+\.\d+[^@/]*)$/u.exec(spec)?.[1]
    ?? /-(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)\.tgz$/u.exec(spec)?.[1]
    ?? '1.2.3'
}

/**
 * The dependency name a spec installs, the way DSH reads it: the package part
 * before a version, a range, or a git/tarball tail.
 */
function packageNameOfSpec(spec) {
  if (spec.startsWith('https://') || spec.startsWith('http://')) {
    const file = spec.split('/').pop() ?? spec
    return file.replace(/[-@]\d+\.\d+\.\d+[^/]*\.tgz$/u, '').replace(/\.tgz$/u, '')
  }
  if (spec.startsWith('github:') || spec.startsWith('git+') || spec.startsWith('git@')) {
    const tail = spec.replace(/^github:/u, '').replace(/^git\+/u, '').replace(/^git@[^:]+:/u, '')
    const repo = tail.split('#')[0].replace(/\.git$/u, '')
    return repo.split('/').pop() ?? repo
  }
  return spec.replace(/@[^@/]*$/u, '')
}

const ctx = {
  loader: { entries: () => rows },
  tools: {
    getAll: () => [
      { name: 'mcp__hand__ping', description: 'ping the hand server' },
      { name: 'mcp__frompkg__thing', description: 'plugin tool' },
      { name: 'web_search', description: 'native search' },
    ],
  },
  skills: { snapshot: async () => ({ skills: [], complete: true }) },
  pluginPackages: {
    packageOf: (spec, base) => spec === 'pkg-under-test' ? { name: 'pkg-under-test', dir: join(PROFILE, 'node_modules', 'pkg-under-test') } : undefined,
    metaOf: (spec) => spec === '@deepseek-ai/dsh-tool-web' ? { title: { en: 'Web tools', zh: '网页工具' } } : undefined,
  },
  agentPresets: {
    list: async () => [{ id: 'standard' }, { id: 'mine', name: '我的模式' }],
    compositionInventory: async () => [
      { id: 'standard', name: undefined, isDefault: true, rows: [{ entryId: 'tool-web', moduleName: '@deepseek-ai/dsh-tool-web', enabled: true, fiberState: 2 }] },
      { id: 'mine', name: '我的模式', isDefault: false, rows: [
        { entryId: 'tool-web', moduleName: '@deepseek-ai/dsh-tool-web', enabled: true, fiberState: 2 },
        { entryId: 'grp', moduleName: 'cordis:group', enabled: 'conditional', condition: 'x' },
      ] },
    ],
  },
  get: (key) => key === 'pluginPackages' ? ctx.pluginPackages : key === 'agentPresets' ? ctx.agentPresets : key === 'pluginManager' ? {
    listBundles: async () => [
      { name: 'pkg-under-test', rows: [{ rowId: 'pkg-mcp', moduleName: '@deepseek-ai/dsh-mcp-client' }] },
      // An installation bundle: only its rows belong on the system tab.
      { name: '@deepseek-ai/dsh-base', availability: 'installation', enabled: true, rows: [
        { rowId: 'timer', moduleName: '@deepseek-ai/cordis-plugin-timer' },
        { rowId: 'hmr', moduleName: '@deepseek-ai/dsh-hmr' },
        { rowId: 'mystery-row', moduleName: '@deepseek-ai/dsh-mystery' },
        { rowId: 'preset-owned', moduleName: '@deepseek-ai/dsh-tool-bash' },
        { rowId: 'both-row', moduleName: '@deepseek-ai/dsh-tool-web' },
        { rowId: 'hand-off', moduleName: '@deepseek-ai/dsh-tool-skill' },
        // A shipped row another plugin's patch switches off.
        { rowId: 'override-row', moduleName: '@deepseek-ai/dsh-tool-fs' },
        // Shipped rows a community plugin's OWN patch layer configures and
        // swaps — the case whose item lives in the plugin, not the profile.
        { rowId: 'plugin-owned-config', moduleName: '@deepseek-ai/dsh-attachment-local' },
        { rowId: 'plugin-owned-swap', moduleName: '@deepseek-ai/dsh-client-modules' },
      ] },
      // The installation's own surface patch: it switches shipped rows off by
      // design (the Web composition hands them to session presets).
      {
        name: '@deepseek-ai/dsh-web-app', availability: 'installation', enabled: true,
        meta: { title: { zh: 'Web 应用', en: 'Web app' } },
        overrides: ['preset-owned', 'both-row'],
        rows: [],
      },
      // Another launch mode, present on disk but not composed here.
      { name: '@deepseek-ai/dsh-sdk-app', availability: 'installation', enabled: false, rows: [
        { rowId: 'sdk-jsonrpc-server', moduleName: '@deepseek-ai/dsh-sdk-jsonrpc-server' },
      ] },
      // An on-demand official bundle: its rows are the official tab's business.
      { name: '@deepseek-ai/dsh-terminal-bundle', availability: 'installation', official: true, enabled: false, rows: [
        { rowId: 'optional-terminal', moduleName: '@deepseek-ai/dsh-terminal' },
      ] },
      // A composed community plugin that switched a shipped row off through its
      // patch override, and inserts one row of its own.
      {
        name: 'dsh-community-x', availability: 'profile', enabled: true,
        meta: { title: { zh: '社区插件 X', en: 'Community X' } },
        overrides: ['timer', 'override-row', 'both-row'],
        rows: [{ rowId: 'community-row', moduleName: 'dsh-community-x' }],
      },
      ...installedBundles,
    ],
    setPluginEnabled: async (entryId, enabled) => ({ application: 'applied', entryId, enabled }),
    // Switching a bundle off is what releases the fiber that holds its rows, so
    // the fake records it and lets the next remove succeed.
    setBundleEnabled: async (name, enabled) => {
      bundleEnableCalls.push({ name, enabled })
      const item = installedBundles.find(bundle => bundle.name === name)
      if (item !== undefined) item.enabled = enabled
      return { application: 'applied', changed: true }
    },
    // Refusals are scripted per plugin: 'always' refuses every attempt,
    // 'once' refuses the first and then succeeds, 'in-use' reports the live
    // fiber that only a restart releases. A successful removal takes the bundle
    // out of the inventory, because "is the plugin still installed" is the one
    // question every assertion below asks.
    removeBundle: async (name) => {
      removeCalls.push(name)
      const stillComposed = installedBundles.find(bundle => bundle.name === name)?.enabled === true
      // A live fiber that survives the switch-off: no retry can release it, only
      // a restart — the case the page has to name instead of looping on.
      if (name === 'dsh-stuck') return { application: 'failed', changed: false, error: { code: 'bundle-in-use' } }
      // A bundle whose module is still mounted refuses while it is composed;
      // switching it off releases the fiber, which is the repair performed.
      if ((name === 'dsh-busy' || name === 'dsh-flaky') && stillComposed) {
        return { application: 'failed', changed: false, error: { code: 'bundle-in-use' } }
      }
      // A bundle DSH refuses outright: nothing this panel can do changes it.
      if (name === 'dsh-unremovable') return { application: 'failed', changed: false, error: { code: 'not-removable' } }
      if (name === 'dsh-flaky' && refuseMode === 'always') {
        return { application: 'failed', changed: false, error: { code: 'bundle-in-use' } }
      }
      const index = installedBundles.findIndex(bundle => bundle.name === name)
      if (index >= 0) installedBundles.splice(index, 1)
      return { application: 'applied', changed: true }
    },
    // DSH's own update: it validates the target first (step 'check' — nothing
    // is removed), then removes, then installs, and restores on failure. The
    // scripted cases are the three that matter to the panel.
    updateBundle: async (name, version, options) => {
      updateCalls.push({ name, version, options })
      const refused = (code) => ({
        from: installedBundles.find(bundle => bundle.name === name)?.version ?? null, to: version, step: 'check',
        result: { changed: false, application: 'failed', stage: 'install', target: name, error: { code } },
      })
      if (updateRefused.has(name)) return refused('invalid-spec')
      const from = installedBundles.find(bundle => bundle.name === name)?.version ?? null
      const removed = await ctx.get('pluginManager').removeBundle(name)
      if (removed.application === 'failed') return { from, to: version, step: 'remove', result: removed }
      if (ownRestores.has(name)) {
        const back = await ctx.get('pluginManager').installBundle(name + '@' + from, { enabled: true })
        return {
          from, to: version, step: 'install',
          result: { changed: false, application: 'failed', stage: 'install', target: name, error: { code: 'not-bundle' } },
          restore: { ...back, application: back.application === 'failed' ? 'failed' : 'restart-required' },
        }
      }
      if (updateFailsHard.has(name)) {
        // The target install failed AND DSH's own restore was refused. The
        // plugin is gone until the panel puts it back.
        return {
          from, to: version, step: 'install',
          result: { changed: false, application: 'failed', stage: 'install', target: name, error: { code: 'not-bundle' } },
          restore: { changed: false, application: 'failed', stage: 'install', target: name, error: { code: 'already-installed' } },
        }
      }
      const target = await ctx.get('pluginManager').installBundle(name + '@' + version, { enabled: true })
      return { from, to: version, step: 'install', result: target }
    },
    // DSH's manager turns a refusal into a ChangeResult with changed:false and
    // restores the profile — the shape the panel used to read as success.
    installBundle: async (spec, options) => {
      installCalls.push({ spec, options })
      // HMR refuses to add a dependency name the manifest still carries: the
      // only refusal that makes an update remove anything.
      const dependencyName = packageNameOfSpec(spec)
      // DSH resolves a registry spec's dependency name before pnpm runs, and
      // refuses a name the manifest still carries under HMR. A tarball or git
      // spec it can only match against a saved dependency value — which the new
      // version's spec is not — so those never hit this refusal.
      const known = isRegistrySpec(spec)
        ? installedBundles.find(bundle => bundle.name === dependencyName)
        : installedBundles.find(bundle => bundle.source === spec)
      if (known !== undefined) {
        return { changed: false, application: 'failed', stage: 'install', target: spec, bundle: null, error: { code: 'already-installed' } }
      }
      if (failAfterRemove.has(dependencyName)) {
        failAfterRemove.delete(dependencyName)
        return { changed: false, application: 'failed', stage: 'install', target: spec, bundle: null, error: { code: 'not-bundle' } }
      }
      // An install that answers success but never appears in the inventory: the
      // manager said it wrote the profile, the profile disagrees.
      if (vanishAfterInstall.has(dependencyName)) {
        vanishAfterInstall.delete(dependencyName)
        return { changed: true, application: 'restart-required', stage: 'install', target: spec, bundle: dependencyName, version: guessVersion(spec) }
      }
      // A copy whose every reinstall is refused: the one case where the panel
      // cannot put the plugin back and must say so.
      if (spec === 'dsh-lost@1.0.0') {
        return { changed: false, application: 'failed', stage: 'install', target: spec, bundle: null, error: { code: 'not-bundle' } }
      }
      // A package whose build script the profile has not decided on: the manager
      // records the names and refuses, which is the one install failure the panel
      // can answer itself by approving exactly those names.
      if (spec.startsWith('dsh-needs-build') && !(options.approvedBuilds ?? []).includes('esbuild')) {
        return {
          changed: false, application: 'failed', stage: 'install', target: spec, bundle: null,
          error: { code: 'operation-error', diagnostic: 'blocked build scripts' },
          failedAt: 'build-blocked', pendingBuilds: ['esbuild'],
        }
      }
      if (spec === 'dsh-bad') {
        return { changed: false, application: 'failed', stage: 'install', target: spec, bundle: null, error: { code: 'not-bundle' } }
      }
      // A real install records the DEPENDENCY NAME (the spec minus its version)
      // at the version it installed, which is what the inventory answers with.
      const version = guessVersion(spec)
      const existing = installedBundles.findIndex(bundle => bundle.name === dependencyName)
      if (existing >= 0) installedBundles.splice(existing, 1)
      // The profile records the SPEC as the dependency value, which is what a
      // later update reads back as the copy's source.
      installedBundles.push({
        name: dependencyName, availability: 'profile', installed: true, enabled: true, version: guessVersion(spec), source: spec,
        rows: [{ rowId: `${dependencyName}-row`, moduleName: dependencyName }],
      })
      return { changed: true, application: 'restart-required', stage: 'install', target: spec, bundle: dependencyName, version }
    },
  } : key === 'configEditor' ? {
    configuration: () => configRows,
    edit: async (entry, change) => {
      const row = configRows.find(item => item.entry.options.id === entry.options.id)
      if (row === undefined) throw new Error('Configuration entry is no longer available')
      const next = change(row.override, row.inherited)
      const equal = JSON.stringify(next) === JSON.stringify(row.inherited)
      row.override = equal ? {} : next
      configEdits.push({ rowId: entry.options.id, next })
    },
  } : key === 'sessions' ? {
    list: () => [{ header: { cwd: WORK } }],
  } : key === 'systemPrompt' ? {
    assemble: async () => ({
      sections: [{ name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' }],
      contexts: [{ name: 'working-directory', text: WORK }],
    }),
  } : undefined,
};

const results = {}
const check = (label, condition, detail) => { results[label] = condition ? 'PASS' : `FAIL ${JSON.stringify(detail)}` }

// ── MCP list ────────────────────────────────────────────────────────────────
const mcp = await mod.buildMcp(ctx)
check('patchPath absolute (no leading backslash)', !mcp.patchPath.startsWith('\\'), mcp.patchPath)
const hand = mcp.servers.find(s => s.serverName === 'hand')
const frompkg = mcp.servers.find(s => s.serverName === 'frompkg')
const dyn = mcp.servers.find(s => s.serverName === 'dyn')
check('hand is manual+removable', hand?.origin === 'manual' && hand.removable === true && hand.editable === false, hand)
check('frompkg is plugin-owned, not removable', frompkg?.origin === 'plugin' && frompkg.removable === false && frompkg.ownerBundle === 'pkg-under-test', frompkg)
check('frompkg disabled row shows disabled', frompkg?.enabled === false, frompkg?.enabled)
check('dyn row flagged dynamic', dyn?.dynamic === true && dyn.editable === false, dyn?.dynamic)
check('tools listed with disabled flag', hand?.tools?.[0]?.disabled === false && hand.tools[0].rawName === 'ping', hand?.tools)

// ── add → managed block; the block is the only patch region touched ─────────
await mod.runAction(ctx, 'mcp.add', { serverName: 'probe', transport: 'streamable-http', url: 'http://127.0.0.1:3425/mcp/magpie/web-search' })
const afterAdd = readFileSync(join(PROFILE, 'cordis.patch.yml'), 'utf8')
check('managed block appended', afterAdd.includes('# >>> real-plugin:managed-mcp >>>') && afterAdd.includes('- id: real-plugin-mcp-probe'), afterAdd.slice(-300))
check('original rows intact', afterAdd.includes('- id: hand-mcp') && afterAdd.includes('- id: preset-mine'), null)
check('server saved to own file', mod.readOwnServers().length === 1, mod.readOwnServers())
const mcp2 = await mod.buildMcp(ctx)
const probe = mcp2.servers.find(s => s.serverName === 'probe')
check('added server reads as own/editable', probe?.origin === 'own' && probe.editable === true && probe.removable === true, probe)
check('added server shows missing (row not live)', probe?.missing === true, probe?.missing)

// update, toggle, remove
await mod.runAction(ctx, 'mcp.update', { rowId: 'real-plugin-mcp-probe', serverName: 'probe', transport: 'stdio', command: 'npx', args: ['-y', 'x'] })
check('update rewrote to stdio', readFileSync(join(PROFILE, 'cordis.patch.yml'), 'utf8').includes('command: "npx"'), null)
await mod.runAction(ctx, 'mcp.enable', { rowId: 'real-plugin-mcp-probe', enabled: false })
check('disable wrote disabled: true', readFileSync(join(PROFILE, 'cordis.patch.yml'), 'utf8').includes('disabled: true'), null)
await mod.runAction(ctx, 'mcp.remove', { rowId: 'real-plugin-mcp-probe' })
check('remove emptied the block and kept file valid', !readFileSync(join(PROFILE, 'cordis.patch.yml'), 'utf8').includes('real-plugin-mcp-probe') && mod.readOwnServers().length === 0, null)
// hand row removal: only its own block disappears
await mod.runAction(ctx, 'mcp.remove', { rowId: 'hand-mcp' })
const afterHand = readFileSync(join(PROFILE, 'cordis.patch.yml'), 'utf8')
check('hand row removed only', !afterHand.includes('hand-mcp') && afterHand.includes('preset-mine') && afterHand.includes('dsh-tool-fs'), afterHand)
// refuse when ambiguous
try {
  writeFileSync(join(PROFILE, 'cordis.patch.yml'), `${afterHand}- id: dup\n  disabled: true\n- id: dup\n  disabled: false\n`, 'utf8')
  await mod.runAction(ctx, 'mcp.remove', { rowId: 'dup' })
  check('ambiguous row refused', false, 'no throw')
} catch { check('ambiguous row refused', true) }

// ── per-tool mask ───────────────────────────────────────────────────────────
await mod.runAction(ctx, 'tool.enable', { name: 'mcp__hand__ping', enabled: false })
check('tool mask persisted', mod.readState().disabledTools.includes('mcp__hand__ping'), mod.readState())
const mcp3 = await mod.buildMcp(ctx)
// The 0.4 registry accepts inherited deny rules before any MCP tool is registered.
{
  let created, guard, denied, released = false
  const cleanup = []
  mod.apply({
    ...ctx,
    effect(fn) { const dispose = fn(); cleanup.push(dispose); return dispose },
    provide: () => () => {},
    webServer: { register: () => () => {} },
    on(event, handler) { if (event === 'agent/created') created = handler; return () => {} },
    tools: { getAll: () => [], guard(handler) { guard = handler; return () => {} } },
  })
  const agent = { id: 'late', ctx: { tools: { restrict(rule) { denied = rule.deny; return () => { released = true } } } } }
  created({ agent })
  check('new agents deny MCP tools before registration', denied?.includes('mcp__hand__ping'), denied)
  check('running agents retain the execution guard', typeof guard({ name: 'mcp__hand__ping' }) === 'string' && guard({ name: 'web_search' }) === undefined)
  for (const dispose of cleanup.reverse()) dispose()
  check('unloading releases the inherited restrictions', released)
  const { rowFacts } = await import('../catalog.js')
  const { ZH_DESCRIPTIONS } = await import('../zh-descriptions.js')
  for (const [id, group] of [['auxiliary-model', 'model'], ['session-environment', 'session'], ['tool-registry-ptc', 'tools'], ['ui-slots', 'ui']]) {
    const facts = rowFacts(id)
    check('0.4 component grouped with localized description: ' + id, facts.group === group && !!ZH_DESCRIPTIONS[id] && !facts.impact)
  }
}
// ── panel placement (this plugin's own setting) ─────────────────────────────
const uiDefault = await mod.runAction(ctx, 'ui.set', {})
check('panel placement defaults to the plugins page', uiDefault.ui.sidebarMcp === false && uiDefault.ui.sidebarSkills === false, uiDefault)
const uiOn = await mod.runAction(ctx, 'ui.set', { sidebarMcp: true })
check('one switch flips alone', uiOn.ui.sidebarMcp === true && uiOn.ui.sidebarSkills === false, uiOn)
check('placement persisted', mod.readState().ui.sidebarMcp === true, mod.readState())
await mod.runAction(ctx, 'tool.enable', { name: 'mcp__hand__ping', enabled: false })
check('a tool switch does not wipe the placement', mod.readState().ui.sidebarMcp === true, mod.readState())
await mod.runAction(ctx, 'tool.enable', { name: 'mcp__hand__ping', enabled: true })
const uiOff = await mod.runAction(ctx, 'ui.set', { sidebarMcp: false })
check('placement flips back off', uiOff.ui.sidebarMcp === false, uiOff)

check('tool mask visible in list', mcp3.servers.find(s => s.serverName === 'hand')?.tools[0]?.disabled === true, mcp3.servers[0]?.tools)

// ── skills ──────────────────────────────────────────────────────────────────
const skills = await mod.buildSkills(ctx)
const names = skills.skills.map(s => `${s.name}:${s.origin}`).sort()
check('user skills found', names.includes('alpha-skill:manual') && names.includes('beta-skill:manual'), names)
check('plugin skill found and plugin-owned', names.includes('gamma-skill:plugin'), names)
check('plugin skill not removable', skills.skills.find(s => s.name === 'gamma-skill')?.removable === false, null)
const alpha = skills.skills.find(s => s.name === 'alpha-skill')
check('alpha listed/linked flags', alpha?.listed === false && alpha?.linked === false, alpha)

// park + restore round trip
await mod.runAction(ctx, 'skill.enable', { name: 'alpha-skill', enabled: false })
check('alpha parked', existsSync(join(HOME, 'skills', '.disabled', 'alpha-skill', 'SKILL.md')) && !existsSync(join(HOME, 'skills', 'alpha-skill')), readdirSync(join(HOME, 'skills')))
const parked = await mod.buildSkills(ctx)
check('parked skill listed as disabled', parked.skills.find(s => s.name === 'alpha-skill')?.disabled === true, parked.skills.find(s => s.name === 'alpha-skill'))
check('parked skill out of catalog (not listed)', parked.skills.find(s => s.name === 'alpha-skill')?.listed === false, null)
await mod.runAction(ctx, 'skill.enable', { name: 'alpha-skill', enabled: true })
check('alpha restored', existsSync(join(HOME, 'skills', 'alpha-skill', 'SKILL.md')) && !existsSync(join(HOME, 'skills', '.disabled', 'alpha-skill')), null)
// plugin skill refused
try { await mod.runAction(ctx, 'skill.enable', { name: 'gamma-skill', enabled: false }); check('plugin skill refused', false, 'no throw') }
catch { check('plugin skill refused', true) }
// delete a user skill
await mod.runAction(ctx, 'skill.remove', { name: 'beta-skill' })
check('beta deleted', !existsSync(join(HOME, 'skills', 'beta-skill')), null)
try { await mod.runAction(ctx, 'skill.remove', { name: 'gamma-skill' }); check('plugin skill delete refused', false, 'no throw') }
catch { check('plugin skill delete refused', true) }

// ── presets ─────────────────────────────────────────────────────────────────
const presets = await mod.buildPresets(ctx)
const standard = presets.presets.find(p => p.id === 'standard')
const mine = presets.presets.find(p => p.id === 'mine')
check('standard built-in and read-only', standard?.builtIn === true && standard?.editable === false, standard)
check('mine custom and editable', mine?.builtIn === false && mine?.editable === true, mine)
check('preset row meta localized', JSON.stringify(mine.rows[0]?.meta ?? {}).includes('Web tools'), mine.rows[0])
check('conditional row flagged', mine.rows[1]?.conditional === true, mine.rows[1])
try { await mod.runAction(ctx, 'preset.row.remove', { presetId: 'standard', moduleName: '@deepseek-ai/dsh-tool-web' }); check('built-in preset edit refused', false, 'no throw') }
catch { check('built-in preset edit refused', true) }
// edit custom preset: flip then remove (real patch file)
const patchNow = () => readFileSync(join(PROFILE, 'cordis.patch.yml'), 'utf8')
await mod.runAction(ctx, 'preset.row.enable', { presetId: 'mine', moduleName: '@deepseek-ai/dsh-tool-web', enabled: false })
check('preset row disabled written', /tool-web[\s\S]{0,80}disabled: true/.test(patchNow()), patchNow().slice(-260))
await mod.runAction(ctx, 'preset.row.enable', { presetId: 'mine', moduleName: '@deepseek-ai/dsh-tool-web', enabled: true })
check('preset row re-enabled', /tool-web[\s\S]{0,80}disabled: false/.test(patchNow()), null)
try { await mod.runAction(ctx, 'preset.row.remove', { presetId: 'mine', moduleName: '@deepseek-ai/dsh-tool-fs' }); check('group member refused', false, 'no throw') }
catch { check('group member refused', true) }
await mod.runAction(ctx, 'preset.row.remove', { presetId: 'mine', moduleName: '@deepseek-ai/dsh-tool-web' })
check('preset row removed', !patchNow().includes('dsh-tool-web') && patchNow().includes('grp'), patchNow().slice(-200))

// ── preset row inline YAML configuration ────────────────────────────────────
const yamlSource = () => patchNow()
const beforeConfig = yamlSource()
const edited = mod.writePresetRowConfigFile(beforeConfig, 'mine', 'cordis:group', ['enabled: true', 'note: hello'].join('\n'))
check('inline config block written', /config:\n\s+enabled: true/u.test(edited), edited.slice(-320))
check('inline config keeps the rest of the file', edited.includes('cordis:group'), null)
const cleared = mod.writePresetRowConfigFile(edited, 'mine', 'cordis:group', '')
// The row's own `config:` is gone; the preset's outer `config:` (its declaration)
// is a different key one level up and must survive.
check('empty yaml removes the row config block', !/cordis:group\n\s+group: true\n\s+config:/u.test(cleared) && cleared.includes('cordis:group'), cleared.slice(-260))
try { mod.writePresetRowConfigFile(beforeConfig, 'nope', '@deepseek-ai/dsh-tool-fs', 'a: 1'); check('unknown preset refused', false, 'no throw') }
catch { check('unknown preset refused', true) }
try { mod.writePresetRowConfigFile(beforeConfig, 'mine', 'not-there', 'a: 1'); check('unknown row refused', false, 'no throw') }
catch { check('unknown row refused', true) }

// ── component inventory and pending list ────────────────────────────────────
const components = await mod.buildComponents(ctx)
// Five shipped rows, plus the two a community plugin's own patch layer touches.
check('components grouped', components.groups.length > 0 && components.total === 7, { groups: components.groups.length, total: components.total })
check('every component carries an impact or none', components.groups.every(g => g.rows.every(r => r.impact === null || typeof r.impact === 'string')), null)
check('groups have titles', components.groups.every(g => typeof g.title === 'string' && g.title !== ''), null)
check('a profile dependency never lands on the system tab', !JSON.stringify(components).includes('pkg-under-test'), null)
// Requirement: components that belong to the official or community tabs must
// never show up here, even though they ship with the installation.
check('an optional official bundle keeps its rows on its own tab', !JSON.stringify(components).includes('optional-terminal'), null)
check('a community plugin row never lands on the system tab', !JSON.stringify(components).includes('community-row'), null)
check('an installation bundle outside this composition keeps its rows out', !JSON.stringify(components).includes('sdk-jsonrpc-server'), null)
// Requirement: a row switched off by another bundle names that bundle.
const flatRows = components.groups.flatMap(group => group.rows)
const timerRow = flatRows.find(row => row.rowId === 'timer')
check('a row disabled by another bundle names it',
  timerRow?.disabledBy?.length === 1 && timerRow.disabledBy[0].name === 'dsh-community-x'
    && timerRow.disabledBy[0].title === '社区插件 X' && timerRow.disabledBy[0].category === 'community', timerRow)
check('a row nobody else disabled carries an empty list',
  flatRows.find(row => row.rowId === 'hmr')?.disabledBy?.length === 0, null)
// Requirement: a row the surface itself ships off is the product's default, not
// a plugin's doing — it is counted and left off rather than tagged "Web 应用".
check('a row the surface ships off is not listed',
  flatRows.find(row => row.rowId === 'preset-owned') === undefined && components.hiddenDefaults === 2,
  { total: components.total, hiddenDefaults: components.hiddenDefaults })
// The row was never on, so a plugin that also carries an override for it is not
// blamed for switching it off: the surface's default wins and the row stays out.
check('a plugin override on a surface-disabled row does not resurrect it',
  flatRows.find(row => row.rowId === 'both-row') === undefined && components.hiddenDefaults === 2, null)
// Requirement: a row that was on and that this person switched off says so,
// instead of blaming a plugin that never touched it.
const handOff = flatRows.find(row => row.rowId === 'hand-off')
check('a row switched off by hand is tagged as the person\'s choice',
  handOff?.disabledByUser === true && handOff.disabledBy.length === 0, handOff)
check('an untouched row is not tagged as switched off by hand',
  flatRows.find(row => row.rowId === 'hmr')?.disabledByUser === false
    && flatRows.find(row => row.rowId === 'timer')?.disabledByUser === false, null)

// ── requirement 4: who took a row over, and whether it can be switched ──────
// The profile patch is the only place the difference between "switched off",
// "configured elsewhere" and "module replaced" is written down, so the kinds
// are read from it rather than guessed from the override list.
const overrideRow = flatRows.find(row => row.rowId === 'override-row')
check('a disable override is reported as a disable',
  overrideRow?.takeover === 'disable', overrideRow)
// An override can also live in the plugin's own patch layer: a community
// plugin ships `cordis.patch.yml` and DSH merges it, so the row ids it reports
// point at a file the profile does not contain. Reading only the profile would
// answer "unknown" for the clearest case there is.
mkdirSync(join(PROFILE, 'node_modules', 'dsh-patch-owner'), { recursive: true })
writeFileSync(join(PROFILE, 'node_modules', 'dsh-patch-owner', 'cordis.patch.yml'), [
  '- id: plugin-owned-config',
  '  config:',
  '    maxImageBytes: 1024',
  '',
  '- id: plugin-owned-swap',
  "  name: '@deepseek-ai/dsh-something-else'",
  '',
].join('\n'), 'utf8')
installedBundles.push({
  name: 'dsh-patch-owner', availability: 'profile', enabled: true,
  overrides: ['plugin-owned-config', 'plugin-owned-swap'], rows: [],
})
const withPluginPatch = await mod.buildComponents(ctx)
const patchRows = withPluginPatch.groups.flatMap(group => group.rows)
check('a plugin-layer configuration override is a configuration takeover',
  patchRows.find(row => row.rowId === 'plugin-owned-config')?.takeover === 'config',
  patchRows.find(row => row.rowId === 'plugin-owned-config'))
check('a plugin-layer module swap is a module replacement',
  patchRows.find(row => row.rowId === 'plugin-owned-swap')?.takeover === 'replace',
  patchRows.find(row => row.rowId === 'plugin-owned-swap'))
check('a takeover names the plugin that did it, even while the row runs',
  patchRows.find(row => row.rowId === 'plugin-owned-config')?.overriddenBy?.[0]?.name === 'dsh-patch-owner', null)
check('a row nobody else touched reports no takeover',
  flatRows.find(row => row.rowId === 'hmr')?.takeover === null, flatRows.find(row => row.rowId === 'hmr'))
// A row DSH refuses to toggle carries the refusal, and offers no switch.
const lockedRow = flatRows.find(row => row.readOnlyReason !== null && row.readOnlyReason !== undefined)
check('a row DSH will not toggle carries its refusal',
  flatRows.every(row => row.readOnlyReason === null || typeof row.readOnlyReason === 'string'), flatRows.map(row => [row.rowId, row.readOnlyReason]))
// switchable is the single answer the page needs: impact text says the cost is
// known, and a DSH refusal says the write would be refused anyway.
check('switchable needs a live row, a known impact and no refusal',
  flatRows.every(row => row.switchable === (row.mounted === true && row.impact !== null && row.impact !== undefined && (row.readOnlyReason === null || row.readOnlyReason === undefined))),
  flatRows.map(row => [row.rowId, row.switchable, row.mounted, row.impact, row.readOnlyReason]))
check('a row that is not in the running composition says so',
  flatRows.filter(row => row.mounted !== true).every(row => row.switchable === false), flatRows.map(row => [row.rowId, row.mounted]))

// ── installing through the Host proves whether it landed ─────────────────────
// DSH reports a refusal as changed:false with the profile restored, so reading
// `changed` alone printed 安装成功 for installs that never happened.
const badInstall = await mod.runAction(ctx, 'plugin.install', { spec: 'dsh-bad', locale: 'zh' })
check('a refused install is reported as a refusal',
  badInstall.ok === false && badInstall.error?.code === 'not-bundle' && badInstall.listed === false, badInstall)
check('the install carries a request id the manager can follow',
  typeof installCalls.at(-1)?.options?.requestId === 'string' && installCalls.at(-1).options.enabled === true, installCalls.at(-1))
const goodInstall = await mod.runAction(ctx, 'plugin.install', { spec: 'dsh-good', locale: 'zh' })
check('a successful install is listed with its bundle card',
  goodInstall.ok === true && goodInstall.listed === true && goodInstall.bundleInfo?.name === 'dsh-good'
    && goodInstall.bundleInfo?.version === '1.2.3' && goodInstall.stage === 'install', goodInstall)

// ── restoring defaults must never touch a hand-written override ─────────────
// The first version of this action deleted every shipped row's override,
// including search/permission/appearance settings the user had written by hand.
// Ownership is recorded at write time now, and this pins that behaviour down.
const resetWithNothingOwned = await mod.runAction(ctx, 'components.resetDefaults', {})
check('reset with nothing owned writes nothing', resetWithNothingOwned.reset.length === 0 && configEdits.length === 0, resetWithNothingOwned)
check('reset reports the hand-written rows it left alone', resetWithNothingOwned.untouched >= 1, resetWithNothingOwned)
check('the hand-written override still holds its value', JSON.stringify(configRows[0].override) === '{"a":2}', configRows[0].override)

await mod.runAction(ctx, 'config.save', { rowId: 'panel-config', config: { b: 9 } })
check('a panel write is recorded as owned', mod.readState().ownConfigs.includes('panel-config'), mod.readState().ownConfigs)
const resetWithOwned = await mod.runAction(ctx, 'components.resetDefaults', {})
check('reset restores only the owned row', resetWithOwned.reset.join(',') === 'panel-config', resetWithOwned)
check('the owned row fell back to its inherited value', JSON.stringify(configRows[1].override) === '{}', configRows[1].override)
check('the hand-written row was untouched by that reset', JSON.stringify(configRows[0].override) === '{"a":2}', configRows[0].override)
check('ownership was released after restoring', mod.readState().ownConfigs.length === 0, mod.readState().ownConfigs)

// ── opening the skill folder ──────────────────────────────────────────────────
// Two wrong destinations were possible: an Explorer that dropped its argument
// and opened the 文档 known folder, and a plugin-shipped skill pointing into
// app.asar or a temp folder.
const revealOwn = await mod.runAction(ctx, 'skill.reveal', { path: join(HOME, 'skills', 'alpha-skill') })
check('reveal opens a user skill folder', revealOwn.ok === true && revealOwn.path.endsWith('alpha-skill'), revealOwn)
// A linked skill's files live at the target, so the target is what opens.
const linkRoot = join(HOME, 'skills')
const linkPath = join(linkRoot, 'linked-skill')
try { rmSync(linkPath, { force: true, recursive: true }) } catch {}
symlinkSync(join(HOME, 'skills', 'alpha-skill'), linkPath, 'junction')
const revealLinked = await mod.runAction(ctx, 'skill.reveal', { path: linkPath })
check('reveal follows a linked skill to its real folder', revealLinked.ok === true && revealLinked.path.endsWith('alpha-skill') && !revealLinked.path.includes('linked-skill'), revealLinked)
let revealError = ''
try {
  await mod.runAction(ctx, 'skill.reveal', { path: join(PROFILE, 'node_modules', 'pkg-under-test', 'skills', 'gamma-skill') })
} catch (error) { revealError = String(error?.message ?? error) }
check('reveal refuses a plugin-shipped skill', /插件自带/.test(revealError), revealError)
revealError = ''
try {
  await mod.runAction(ctx, 'skill.reveal', { path: join(HOME, 'skills', 'does-not-exist') })
} catch (error) { revealError = String(error?.message ?? error) }
check('reveal names the missing folder', /目录不存在/.test(revealError), revealError)
// Windows: explorer.exe is not a console program — it hands its whole command
// line to the shell, so the element must carry BOTH halves of the switch and
// let Node supply the quotes. Measured with a child that echoes its argv:
//   `/select,<folder>`   →  "/select,C:\...\skills"      ✔ what Explorer parses
//   `/select,"<folder>"` →  "/select,"C:\...\skills""    ✘ "找不到 '\' 文件"
//   ['/select,', folder] →  two switches; Explorer drops the folder
const revealSource = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
// Strip comments: the explanation names the shapes it warns about.
const revealCode = revealSource.split(/\r?\n/u).filter(line => !line.trim().startsWith('*') && !line.trim().startsWith('//')).join('\n')
check('windows reveal builds one unquoted argv element', /const argument = `\/select,\$\{target\}`/u.test(revealCode)
  && /spawn\('explorer\.exe', \[argument\]/u.test(revealCode), 'command shape')
check('windows reveal carries no hand-written quotes', !revealCode.includes('/select,"')
  && !revealCode.includes('windowsVerbatimArguments'), 'quoting')


// ── community update checks ─────────────────────────────────────────────────
// Pure parsing first: every spec shape a profile dependency can carry.
const src = mod.parseBundleSource
check('source: link is local', src('link:../dev').kind === 'local' && src('file:../dev').kind === 'local', null)
check('source: scoped npm', src('@scope/name@^1.0.0').kind === 'npm' && src('name@~2').kind === 'npm', null)
check('source: github shorthand', src('github:acme/tool#v1.0.0').kind === 'github' && src('github:acme/tool#v1.0.0').ref === 'v1.0.0', src('github:acme/tool#v1.0.0'))
check('source: github git url', src('git+https://github.com/acme/tool.git').kind === 'github' && src('git@github.com:acme/tool.git').kind === 'github', null)
check('source: release asset', src('https://github.com/acme/tool/releases/download/v0.1.0/tool-0.1.0.tgz').tarball === true && src('https://github.com/acme/tool/releases/download/v0.1.0/tool-0.1.0.tgz').ref === 'v0.1.0', null)
check('source: other git host', src('git+https://gitlab.com/acme/tool.git').kind === 'git', src('git+https://gitlab.com/acme/tool.git'))
check('source: plain tarball url', src('https://example.com/tool-1.0.0.tgz').kind === 'url', null)
check('compare orders numerically', mod.compareVersions('1.2.3', '1.2.10') < 0 && mod.compareVersions('2.0.0', '1.9.9') > 0, null)
check('compare ignores v and suffix', mod.compareVersions('v0.2.0', '0.2.0') === 0 && mod.compareVersions('1.0.0-beta', '1.0.0') === 0, null)
check('compare pads short versions', mod.compareVersions('1.2', '1.2.0') === 0 && mod.compareVersions('1.2', '1.2.1') < 0, null)
const tarballSpec = 'https://github.com/acme/tool/releases/download/v0.1.0/tool-0.1.0.tgz'
const tarballNext = mod.updateTargetSpec(mod.parseBundleSource(tarballSpec), 'v0.2.0', 'tool', tarballSpec)
check('tarball update rewrites tag and filename', tarballNext === 'https://github.com/acme/tool/releases/download/v0.2.0/tool-0.2.0.tgz', tarballNext)
check('github repo update pins the tag', mod.updateTargetSpec(mod.parseBundleSource('github:acme/tool'), 'v2.0.0', 'tool', 'github:acme/tool') === 'github:acme/tool#v2.0.0', null)
check('npm update targets the exact version', mod.updateTargetSpec({ kind: 'npm' }, '1.5.0', '@scope/tool', '@scope/tool@^1.0.0') === '@scope/tool@1.5.0', null)

// The live check, with a fake registry and a fake GitHub. Local development
// plugins must be skipped, unanswered sources must not break the rest.
installedBundles.push(
  { name: 'dsh-npm-old', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-npm-old@^1.0.0', update: 'registry', meta: { title: { zh: '旧 npm 插件' } } },
  { name: 'dsh-npm-new', availability: 'profile', installed: true, version: '2.0.0', source: 'dsh-npm-new@^2.0.0' },
  { name: 'dsh-gh-old', availability: 'profile', installed: true, enabled: true, version: '0.1.0', source: 'https://github.com/acme/dsh-gh-old/releases/download/v0.1.0/dsh-gh-old-0.1.0.tgz' },
  { name: 'dsh-local', availability: 'profile', installed: true, version: '0.0.1', source: 'link:../local' },
  { name: 'dsh-silent', availability: 'profile', installed: true, version: '1.0.0', source: 'https://example.com/dsh-silent-1.0.0.tgz' },
  { name: 'dsh-refuse', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-refuse@1.0.0', update: 'registry' },
  { name: 'dsh-stuck', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-stuck@1.0.0' },
  { name: 'dsh-busy', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-busy@^1.0.0' },
  { name: 'dsh-unremovable', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-unremovable@^1.0.0' },
  // A registry copy DSH's own update accepts, whose target install fails and
  // whose own restore is refused: the panel is the last line of defence.
  { name: 'dsh-npm-own', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-npm-own@^1.0.0', update: 'registry' },
  // A copy that can never be put back: the one case where a manual spec is the
  // honest answer.
  { name: 'dsh-lost', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-lost@1.0.0' },
  // An install that answers success and writes nothing.
  { name: 'dsh-ghost', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-ghost@^1.0.0' },
  // A registry copy DSH's own update fails on, and whose own restore works.
  { name: 'dsh-npm-heal', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-npm-heal@^1.0.0', update: 'registry' },
  // Copies DSH's own update will NOT take (it refuses them for reasons outside
  // the spec's form), so the direct path is the one that runs — and it must
  // still only remove after the target was refused as already-installed.
  { name: 'dsh-noupdate', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-noupdate@^1.0.0' },
  { name: 'dsh-noupdate-bad', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-noupdate-bad@^1.0.0' },
)
updateFailsHard.add('dsh-npm-own')
ownRestores.add('dsh-npm-heal')
failAfterRemove.add('dsh-lost')
const fakeFetch = async (url) => {
  const answers = {
    'https://registry.test/dsh-npm-old': { 'dist-tags': { latest: '1.5.0' } },
    'https://registry.test/dsh-npm-new': { 'dist-tags': { latest: '2.0.0' } },
    // Behind, but its removal always fails: the one plugin update-all has to
    // report as failed while still finishing the others.
    'https://registry.test/dsh-refuse': { 'dist-tags': { latest: '2.0.0' } },
    'https://registry.test/dsh-stuck': { 'dist-tags': { latest: '2.0.0' } },
    'https://registry.test/dsh-busy': { 'dist-tags': { latest: '2.0.0' } },
    'https://registry.test/dsh-unremovable': { 'dist-tags': { latest: '2.0.0' } },
    'https://api.github.com/repos/acme/dsh-gh-old/releases/latest': { tag_name: 'v0.2.0' },
  }
  const data = answers[url]
  return { ok: data !== undefined, json: async () => data }
}
const updates = await mod.checkUpdates(ctx, 'zh', { fetchImpl: fakeFetch, registries: ['https://registry.test'] })
const byName = Object.fromEntries(updates.results.map(item => [item.name, item]))
check('local development plugin is not checked', byName['dsh-local'] === undefined, updates.results.map(i => i.name))
check('npm update found with target', byName['dsh-npm-old']?.state === 'update' && byName['dsh-npm-old']?.targetSpec === 'dsh-npm-old@1.5.0' && byName['dsh-npm-old']?.latest === '1.5.0', byName['dsh-npm-old'])
check('npm current reported latest', byName['dsh-npm-new']?.state === 'latest', byName['dsh-npm-new'])
check('github update rewrites its own url', byName['dsh-gh-old']?.state === 'update' && byName['dsh-gh-old']?.targetSpec === 'https://github.com/acme/dsh-gh-old/releases/download/v0.2.0/dsh-gh-old-0.2.0.tgz', byName['dsh-gh-old'])
check('unanswerable source is unknown, not fatal', byName['dsh-silent']?.state === 'unknown', byName['dsh-silent'])
check('updates sort before the rest', updates.results[0].state === 'update' && updates.results[updates.results.length - 1].state === 'unknown', updates.results.map(i => i.state))
check('check carries a timestamp and title', typeof updates.checkedAt === 'string' && byName['dsh-npm-old']?.title === '旧 npm 插件', updates.checkedAt)
// A registry that never answers degrades to unknown instead of throwing.
const offline = await mod.checkUpdates(ctx, 'zh', { fetchImpl: async () => { throw new Error('offline') }, registries: ['https://registry.test'] })
check('offline check answers unknown', offline.results.every(item => item.state === 'unknown'), offline.results.map(i => i.state))


// The status route's counter: total is every candidate, checked advances as
// each source answers, running drops when the whole check settles.
let releaseGate
const gate = new Promise(resolve => { releaseGate = resolve })
const pendingCheck = mod.checkUpdates(ctx, 'zh', { fetchImpl: async () => { await gate; return { ok: false, json: async () => ({}) } }, registries: ['https://registry.test'] })
await new Promise(resolve => setTimeout(resolve, 20))
const mid = mod.updateCheckStatus()
check('check progress exposes a running total', mid.running === true && mid.total >= 9 && mid.checked < mid.total, mid)
releaseGate()
await pendingCheck
const afterCheck = mod.updateCheckStatus()
check('check progress completes every candidate', afterCheck.running === false && afterCheck.total === mid.total && afterCheck.checked === afterCheck.total, afterCheck)
// ── updates.apply: the plugin must survive every failure ───────────────────
// The rule these tests pin down: whatever an update does wrong, the plugin is
// still installed afterwards. The inventory (`installedBundles`) is the only
// witness, so every assertion below is about what it contains.

// (1) A copy DSH itself can update goes through DSH's update: it validates the
// target before removing anything, and restores the removed version itself.
const applied = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-npm-old', targetSpec: 'dsh-npm-old@1.5.0', requestId: 'rid-1', locale: 'zh' })
check('a registry copy is updated through DSH\'s own update',
  applied.ok === true && updateCalls.at(-1)?.name === 'dsh-npm-old' && updateCalls.at(-1)?.version === '1.5.0'
    && updateCalls.at(-1)?.options?.requestId === 'rid-1', { applied, updateCalls })
check('the update left the plugin installed at the new version',
  applied.listed === true && applied.bundleInfo?.version === '1.5.0'
    && installedBundles.find(bundle => bundle.name === 'dsh-npm-old')?.version === '1.5.0', applied)
check('update reports restart requirement', applied.ok === true && applied.updated === true && applied.application === 'restart-required', applied)
check('the chosen path is written down for the person',
  applied.repairs.some(step => step.step === 'dsh-update' && step.detail === '1.5.0'), applied.repairs)

// (2) DSH refusing the target before it removes anything is not a failure to
// report: the direct path covers exactly those copies, and nothing was lost.
updateRefused.add('dsh-refuse')
const fallThrough = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-refuse', targetSpec: 'dsh-refuse@2.0.0', requestId: 'rid-fall', locale: 'zh' })
check('a check-step refusal falls back to the direct path instead of failing',
  updateRefused.has('dsh-refuse') && fallThrough.ok === true
    && updateCalls.some(call => call.name === 'dsh-refuse')
    && installedBundles.find(bundle => bundle.name === 'dsh-refuse')?.version === '2.0.0'
    && !fallThrough.repairs.some(step => step.step === 'dsh-update'), { fallThrough, updateCalls: updateCalls.map(call => call.name) })
updateRefused.clear()

// (3) DSH's own update failed at the target AND its own restore was refused.
// The panel's restore is what puts the plugin back — no manual reinstall.
const rescued = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-npm-own', targetSpec: 'dsh-npm-own@2.0.0', requestId: 'rid-own', locale: 'zh' })
check('a failed DSH update is restored by the panel when DSH could not',
  rescued.ok === false && rescued.rolledBack === true && rescued.listed === true
    && rescued.keptVersion === '1.0.0' && rescued.repairs.some(step => step.step === 'rollback')
    && installedBundles.find(bundle => bundle.name === 'dsh-npm-own')?.version === '1.0.0', rescued)

// (3b) DSH's own restore worked: the panel must not reinstall a second time, and
// must still report the failure and the version the person actually has.
const healedByDsh = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-npm-heal', targetSpec: 'dsh-npm-heal@2.0.0', requestId: 'rid-heal-dsh', locale: 'zh' })
check('a DSH update whose own restore worked is not reinstalled again',
  healedByDsh.ok === false && healedByDsh.rolledBack === true && healedByDsh.listed === true
    && healedByDsh.keptVersion === '1.0.0'
    && healedByDsh.repairs.some(step => step.step === 'dsh-update')
    && !healedByDsh.repairs.some(step => step.step === 'rollback')
    && installedBundles.find(bundle => bundle.name === 'dsh-npm-heal')?.version === '1.0.0', healedByDsh)

// (4a) A tarball target needs no removal at all: DSH can only match a tarball
// spec against a saved dependency value, and the new version's URL is not one,
// so pnpm replaces the dependency in place. This is the shape of the plugins
// this complaint is about, and it never loses the window.
const removesBeforeTarball = removeCalls.length
const direct = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-gh-old', targetSpec: 'https://github.com/acme/dsh-gh-old/releases/download/v0.2.0/dsh-gh-old-0.2.0.tgz', requestId: 'rid-direct', locale: 'zh' })
const directCall = installCalls.at(-1)
check('a tarball update installs in place without removing anything',
  direct.ok === true && direct.listed === true
    && removeCalls.length === removesBeforeTarball
    && directCall.spec === 'https://github.com/acme/dsh-gh-old/releases/download/v0.2.0/dsh-gh-old-0.2.0.tgz'
    && !direct.repairs.some(step => step.step === 'remove-duplicate'), { direct, directCall, removeCalls: removeCalls.slice(removesBeforeTarball) })
check('that in-place install keeps the enabled state and the request id',
  directCall.options.enabled === true && directCall.options.requestId === 'rid-direct', directCall.options)

// (4b) A registry spec DSH's own update will not take is the one case the
// direct path removes for: the target is refused as already-installed, so the
// old spec goes — and only then. The removal is a consequence of that refusal,
// never the first thing an update does.
const installsBeforeDirect = installCalls.length
const removesBeforeDirect = removeCalls.length
const directRemoval = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-noupdate', targetSpec: 'dsh-noupdate@2.0.0', requestId: 'rid-dup', locale: 'zh' })
const dupCalls = installCalls.slice(installsBeforeDirect)
check('the removal happens only after the target was refused',
  dupCalls[0].spec === 'dsh-noupdate@2.0.0'
    && removeCalls.slice(removesBeforeDirect).join(',') === 'dsh-noupdate'
    && directRemoval.repairs.some(step => step.step === 'remove-duplicate')
    && dupCalls.length === 2 && dupCalls[1].spec === 'dsh-noupdate@2.0.0', { dupCalls, removeCalls })
check('the install after the removal continues the same operation',
  dupCalls[1].options.requestId === 'rid-dup' && dupCalls[1].options.enabled === true, dupCalls[1].options)
check('the direct path leaves the plugin installed at the new version',
  directRemoval.ok === true && directRemoval.listed === true
    && installedBundles.find(bundle => bundle.name === 'dsh-noupdate')?.version === '2.0.0', directRemoval)

// (5) The target installs and then fails AFTER the old version is gone — the
// shape that used to end with nothing installed. The old version comes back,
// pinned, and the reinstall cannot be cancelled with the update.
const beforeRestore = installCalls.length
failAfterRemove.add('dsh-noupdate-bad')
const rolled = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-noupdate-bad', targetSpec: 'dsh-noupdate-bad@2.0.0', requestId: 'rid-rb', locale: 'zh' })
const rbCalls = installCalls.slice(beforeRestore)
check('a failed update reinstalls the pinned old version',
  rolled.ok === false && rolled.rolledBack === true && rolled.listed === true
    && rolled.restoreSpec === 'dsh-noupdate-bad@1.0.0' && rolled.keptVersion === '1.0.0'
    && rbCalls.at(-1).spec === 'dsh-noupdate-bad@1.0.0'
    && installedBundles.find(bundle => bundle.name === 'dsh-noupdate-bad')?.version === '1.0.0', { rolled, rbCalls })
check('the restore cannot be cancelled with the update',
  rbCalls.at(-1).options.requestId === undefined, rbCalls.at(-1).options)

// (6) A target that fails on its own, before anything is removed, costs the
// plugin nothing at all — and the answer still proves it is installed.
const removesBeforeNoop = removeCalls.length
const untouched = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-npm-new', targetSpec: 'dsh-bad', requestId: 'rid-noop', locale: 'zh' })
check('a target refused before the removal leaves the plugin untouched',
  untouched.ok === false && untouched.listed === true && untouched.rolledBack === null
    && untouched.keptVersion === '2.0.0' && removeCalls.length === removesBeforeNoop
    && installedBundles.some(bundle => bundle.name === 'dsh-npm-new'), untouched)

// (6b) An install that answers success while the inventory says otherwise is
// not a success: it is a failure the person must see, and the old version is
// what they are left with.
const beforeGhost = installCalls.length
vanishAfterInstall.add('dsh-ghost')
const ghosted = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-ghost', targetSpec: 'dsh-ghost@2.0.0', requestId: 'rid-ghost', locale: 'zh' })
check('an install that never reached the inventory is reported as a failure',
  ghosted.ok === false && ghosted.listed === true && ghosted.rolledBack === true
    && ghosted.keptVersion === '1.0.0' && ghosted.error?.code === 'not-listed'
    && installedBundles.find(bundle => bundle.name === 'dsh-ghost')?.version === '1.0.0', ghosted)
check('that failure is not reported as a completed update',
  !String(ghosted.application ?? '').includes('applied'), { application: ghosted.application, calls: installCalls.slice(beforeGhost) })

// (7) A removal DSH refuses stops the run, and says the plugin is still there.
const refused = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-unremovable', targetSpec: 'dsh-unremovable@2.0.0', locale: 'zh' })
check('a refused removal leaves the plugin installed and says so',
  refused.ok === false && refused.stage === 'remove' && refused.listed === true
    && refused.keptVersion === '1.0.0'
    && installedBundles.some(bundle => bundle.name === 'dsh-unremovable'), refused)

// (8) Only a plugin that is provably gone may be handed back as a spec.
const beforeLost = installCalls.length
const lost = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-lost', targetSpec: 'dsh-lost@2.0.0', locale: 'zh' })
check('a plugin that cannot be restored is the only case that names a spec',
  lost.ok === false && lost.rolledBack === false && lost.listed === false
    && lost.restoreSpec === 'dsh-lost@1.0.0' && lost.rollbackError !== null
    && installCalls.length - beforeLost >= 2, lost)
check('an unrestorable plugin was retried before being given up on',
  installCalls.slice(beforeLost).filter(call => call.spec === 'dsh-lost@1.0.0').length >= 1, installCalls.slice(beforeLost))

let updateError = ''
try { await mod.runAction(ctx, 'updates.apply', { name: 'no-such-plugin', targetSpec: 'x@1.0.0' }) } catch (error) { updateError = String(error?.message ?? error) }
check('unknown plugin is refused', updateError.includes('no-such-plugin'), updateError)
let officialError = ''
try { await mod.runAction(ctx, 'updates.apply', { name: '@deepseek-ai/dsh-terminal-bundle', targetSpec: 'x@1.0.0' }) } catch (error) { officialError = String(error?.message ?? error) }
check('official bundles cannot update here', officialError.includes('社区插件'), officialError)

// ── requirement 1: every card can name its own repository ────────────────────
// The address is derived from the install spec, because that is what the profile
// actually recorded: a release tarball points at the tarball, a repo shorthand at
// the repo, and a registry dependency at the package's own manifest homepage.
const sourceUrlOf = mod.bundleSourceUrl
check('a github release tarball links to the tarball',
  sourceUrlOf({ name: 'x', source: 'https://github.com/acme/x/releases/download/v0.2.0/x-0.2.0.tgz' }, ctx) === 'https://github.com/acme/x/releases/download/v0.2.0/x-0.2.0.tgz', null)
check('a github repo shorthand links to the repo',
  sourceUrlOf({ name: 'x', source: 'github:acme/x#v1' }, ctx) === 'https://github.com/acme/x', null)
check('a git url is reduced to the page a browser opens',
  sourceUrlOf({ name: 'x', source: 'git+ssh://git@github.com/acme/x.git' }, ctx) === 'https://github.com/acme/x', null)
check('a scp-style git address is reduced too',
  sourceUrlOf({ name: 'x', source: 'git@github.com:acme/x.git' }, ctx) === 'https://github.com/acme/x', null)
check('a local development plugin has no address',
  sourceUrlOf({ name: 'x', source: 'link:../local' }, ctx) === null && sourceUrlOf({ name: 'x', source: 'file:../local' }, ctx) === null, null)
check('a registry dependency falls back to its npm page',
  sourceUrlOf({ name: 'dsh-nowhere', source: 'dsh-nowhere@^1.0.0' }, ctx) === 'https://www.npmjs.com/package/dsh-nowhere', null)
const sources = await mod.buildSources(ctx)
check('the sources route answers one address per bundle',
  sources.sources['dsh-npm-old'] === 'https://www.npmjs.com/package/dsh-npm-old'
    && sources.sources['dsh-gh-old'] === 'https://github.com/acme/dsh-gh-old/releases/download/v0.2.0/dsh-gh-old-0.2.0.tgz'
    && sources.sources['dsh-local'] === undefined, sources.sources)
check('an update row carries the same address as its card',
  byName['dsh-npm-old']?.sourceUrl === 'https://www.npmjs.com/package/dsh-npm-old'
    && byName['dsh-gh-old']?.sourceUrl === 'https://github.com/acme/dsh-gh-old/releases/download/v0.1.0/dsh-gh-old-0.1.0.tgz', byName)

// ── requirement 2 and 3: update everything, repairing what can be repaired ──
// A plugin whose module is still mounted cannot be uninstalled. The manager
// already switches it off, so the panel's job is one more attempt — and if the
// fiber survives that, a restart is the only answer and the page says so.
installedBundles.push(
  { name: 'dsh-flaky', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-flaky@^1.0.0' },
  { name: 'dsh-needs-build', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-needs-build@^1.0.0' },
)
const busyRemove = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-busy', targetSpec: 'dsh-busy@2.0.0', requestId: 'rid-busy', locale: 'zh' })
check('a bundle still in use is switched off before it is uninstalled',
  busyRemove.ok === true && busyRemove.repairs.some(step => step.step === 'disable-before-remove' && step.detail === 'dsh-busy')
    && bundleEnableCalls.some(call => call.name === 'dsh-busy' && call.enabled === false), { busyRemove, bundleEnableCalls })
const stuck = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-stuck', targetSpec: 'dsh-stuck@2.0.0', requestId: 'rid-stuck', locale: 'zh' })
check('a bundle whose fiber survives the switch-off asks for a restart',
  stuck.ok === false && stuck.needsRestart === true && stuck.rolledBack === null
    && stuck.repairs.some(step => step.step === 'disable-before-remove'), stuck)
// A transient refusal is retried and then succeeds: the person never sees it.
refuseMode = 'once'
removeCalls.length = 0
const healed = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-flaky', targetSpec: 'dsh-flaky@2.0.0', requestId: 'rid-heal', locale: 'zh' })
check('a transient refusal is retried until it succeeds',
  healed.ok === true && healed.repairs.some(step => step.step === 'disable-before-remove')
    && removeCalls.filter(call => call === 'dsh-flaky').length >= 2, { healed, removeCalls })
refuseMode = 'always'

// A build the profile has not decided on is approved and added again, exactly
// the path the install form's own prompt takes — without asking again.
buildBlockMode = 'once'
const built = await mod.runAction(ctx, 'updates.apply', { name: 'dsh-needs-build', targetSpec: 'dsh-needs-build@2.0.0', requestId: 'rid-build', locale: 'zh' })
check('a blocked build script is approved and the install retried',
  built.ok === true && built.repairs.some(step => step.step === 'approve-builds' && String(step.detail).includes('esbuild')), built)
check('the approved build is passed to the manager, not written by hand',
  installCalls.some(call => Array.isArray(call.options.approvedBuilds) && call.options.approvedBuilds.includes('esbuild')), installCalls.slice(-3))
buildBlockMode = 'always'

// Update-all: sequential, one request id per plugin, one failure does not stop
// the rest, and the answer says whether a restart is needed for the run.
// A fresh pair, one of which lands and one of which cannot: the earlier tests
// have already brought the older fixtures up to date.
installedBundles.push(
  { name: 'dsh-all-ok', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-all-ok@^1.0.0' },
  { name: 'dsh-all-bad', availability: 'profile', installed: true, enabled: true, version: '1.0.0', source: 'dsh-all-bad@^1.0.0' },
)
failAfterRemove.add('dsh-all-bad')
const all = await mod.applyAllUpdates(ctx, { locale: 'zh', requestId: 'rid-all' }, {
  fetchImpl: async (url) => {
    if (url === 'https://registry.test/dsh-all-ok') return { ok: true, json: async () => ({ 'dist-tags': { latest: '2.0.0' } }) }
    if (url === 'https://registry.test/dsh-all-bad') return { ok: true, json: async () => ({ 'dist-tags': { latest: '2.0.0' } }) }
    return fakeFetch(url)
  },
  registries: ['https://registry.test'],
})
check('update-all reports every plugin it found behind',
  all.total >= 1 && all.results.length === all.total, { total: all.total, results: all.results.map(item => item.name) })
check('update-all counts what landed and what did not',
  all.updated === all.results.filter(item => item.ok === true).length
    && all.failed === all.results.filter(item => item.ok !== true).length, all)
check('update-all keeps going after one plugin fails',
  all.results.some(item => item.name === 'dsh-all-ok' && item.ok === true)
    && all.results.some(item => item.name === 'dsh-all-bad' && item.ok === false), all.results.map(item => [item.name, item.ok]))
// Every failure in a batch leaves its plugin installed: that is the whole
// promise, and a batch is where it is easiest to lose track of.
check('every plugin in a batch is still installed afterwards',
  all.results.every(item => installedBundles.some(bundle => bundle.name === item.name)), {
    results: all.results.map(item => [item.name, item.ok]),
    installed: installedBundles.map(bundle => bundle.name),
  })
check('update-all asks for a restart once for the whole run',
  typeof all.restartRequired === 'boolean' && all.restartRequired === all.results.some(item => item.ok === true && item.needsRestart === true), all.restartRequired)
check('update-all names one request id per plugin',
  installCalls.filter(call => String(call.options.requestId).startsWith('rid-all:')).length >= 1, installCalls.slice(-3).map(call => call.options.requestId))
// A page whose list is minutes old must not make the Host remove and reinstall
// something that is already current.
const stale = await mod.applyAllUpdates(ctx, { names: ['dsh-npm-new'], locale: 'zh', requestId: 'rid-stale' }, { fetchImpl: fakeFetch, registries: ['https://registry.test'] })
check('update-all re-checks before touching a plugin that is current',
  stale.total === 0 && stale.results.length === 0, stale)

// ── DSH system prompt: the instruction files, their folders, the sections ──
const prompts = await mod.buildPrompts(ctx)
const docPaths = prompts.documents.map(doc => doc.path)
check('the global instruction file is found', docPaths.includes(join(HOME, 'AGENTS.md')), docPaths)
check('the project instruction files are found', docPaths.includes(join(WORK, 'AGENTS.md')) && docPaths.includes(join(WORK, 'CLAUDE.md')), docPaths)
check('the display path of a global file is short', prompts.documents.find(doc => doc.path === join(HOME, 'AGENTS.md'))?.displayPath === '$DSH_HOME/AGENTS.md', prompts.documents.map(doc => doc.displayPath))
check('the display path of a project file is relative', prompts.documents.find(doc => doc.path === join(WORK, 'CLAUDE.md'))?.displayPath === 'CLAUDE.md', prompts.documents.map(doc => doc.displayPath))
check('every document names the folder holding it', prompts.documents.every(doc => typeof doc.directory === 'string' && doc.directory !== ''), prompts.documents)
check('the folders list includes the DSH home', prompts.folders.some(folder => folder.path === HOME), prompts.folders)
check('the folders list includes the working directory', prompts.folders.some(folder => folder.path === WORK), prompts.folders)
check('the assembled sections come through', prompts.sections.some(section => section.name === 'harness:identity'), prompts.sections)
check('the persona prefix comes from the config row', prompts.persona.editable === true && prompts.persona.prefix === 'You are a coding agent.', prompts.persona)
check('the session decides the working directory', prompts.cwd === WORK, prompts.cwd)

// Reading a file the panel may touch.
const readBack = await mod.runAction(ctx, 'prompt.read', { path: join(WORK, 'AGENTS.md') })
check('reading an instruction file returns its text', readBack.content === '# project rules\n', readBack)
let outsideError = ''
try { await mod.runAction(ctx, 'prompt.read', { path: join(WORK, 'notes.txt') }) } catch (error) { outsideError = String(error?.message ?? error) }
check('a file outside the instruction set is refused', outsideError.includes('提示词文件'), outsideError)

// Saving one writes straight back to disk.
await mod.runAction(ctx, 'prompt.save', { path: join(WORK, 'AGENTS.md'), content: '# edited\n' })
check('saving an instruction file writes it', readFileSync(join(WORK, 'AGENTS.md'), 'utf8') === '# edited\n', readFileSync(join(WORK, 'AGENTS.md'), 'utf8'))
check('saving reports the byte count', (await mod.runAction(ctx, 'prompt.save', { path: join(WORK, 'AGENTS.md'), content: '# edited\n' })).bytes === 9, null)
let writeOutside = ''
try { await mod.runAction(ctx, 'prompt.save', { path: join(WORK, 'secret.txt'), content: 'x' }) } catch (error) { writeOutside = String(error?.message ?? error) }
check('writing outside the instruction set is refused', writeOutside.includes('提示词文件') && !existsSync(join(WORK, 'secret.txt')), writeOutside)

// The persona goes through the host's own config row.
await mod.runAction(ctx, 'prompt.persona', { prefix: 'You are DSH.', suffix: 'Be brief.' })
const promptRow = configRows.find(row => row.entry.options.id === 'system-prompt')
check('the persona prefix is written to the config row', promptRow.override.personaPrefix === 'You are DSH.', promptRow.override)
check('the persona suffix is written to the config row', promptRow.override.personaSuffix === 'Be brief.', promptRow.override)
check('the persona keeps the other inherited fields', promptRow.override.personaPrefix === 'You are DSH.' && JSON.stringify(Object.keys(promptRow.override).sort()) === '["personaPrefix","personaSuffix"]', promptRow.override)

// Opening a folder answers with the notice the panel shows.
const opened = await mod.runAction(ctx, 'prompt.reveal', { path: join(WORK, 'AGENTS.md') })
check('revealing answers with the folder it opened', opened.ok === true && opened.notice === 'folder-opened' && opened.path === WORK, opened)

let failed = 0
for (const [label, status] of Object.entries(results)) { if (status !== 'PASS') { failed += 1; console.log('✗', label, '→', status) } }
console.log(`${Object.keys(results).length - failed}/${Object.keys(results).length} checks passed`)
process.exit(failed === 0 ? 0 : 1)
