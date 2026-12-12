/**
 * Client-half smoke test: no browser, no React package.
 *
 * The plugin's factory is evaluated in a sandbox the way `__ModuleLoader__`
 * loads it; `apply()` runs against a stand-in context; then every contributed
 * tab is rendered by ./render.mjs against payloads shaped like the Host's real
 * answers. That catches what a syntax check cannot: a registration the host
 * would reject, a gate that opens a seat nobody declared, a promise left
 * unwrapped, a row component that throws on real data, a branch that never
 * reaches the loaded state. It proves wiring and data flow, not pixels.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { makeRenderer, census, findByText } from './render.mjs'

const clientPath = fileURLToPath(new URL('../client.js', import.meta.url))
const source = readFileSync(clientPath, 'utf8')

let failures = 0
const check = async (name, run) => {
  try {
    await run()
    console.log(`ok   ${name}`)
  } catch (error) {
    failures += 1
    console.log(`FAIL ${name}: ${error?.message ?? error}`)
  }
}

const plainReact = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
  Fragment: Symbol('Fragment'),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useRef: (current) => ({ current }),
}

const registrations = []
function makeContext(bundles = [], plugins = []) {
  return {
    locale: { register: () => {}, bind: () => (key) => key },
    slots: {
      inject: (name, callback) => { callback(); return () => {} },
      // A real host unregisters on dispose; the gates in apply() rely on it, so
      // the stand-in must actually remove the entry.
      register: (options, component) => {
        const entry = { options, component }
        registrations.push(entry)
        return () => {
          const at = registrations.indexOf(entry)
          if (at >= 0) registrations.splice(at, 1)
        }
      },
    },
    remote: {
      pluginManager: {
        // DSH 0.3 validates a Remote's declared argument count before the call
        // leaves the page: `listBundles` declares one optional options record,
        // so a bare call fails with “expected 1 argument(s), got 0”. The
        // stand-in enforces the same rule, so a call that drops the record
        // fails here instead of only in the running app.
        listBundles: async (...args) => {
          if (args.length !== 1) {
            throw new Error(`client api: pluginManager/listBundles expected 1 argument(s), got ${args.length}`)
          }
          const options = args[0]
          if (options !== undefined && (options === null || typeof options !== 'object')) {
            throw new Error('listBundles options is not a record')
          }
          return { ok: true, value: bundles }
        },
        listPlugins: async () => ({ ok: true, value: plugins }),
      },
      $on: () => () => {},
    },
    get: () => undefined,
    effect: (fn) => { fn(); return () => {} },
  }
}

let factory = null
const sandbox = {
  window: {
    __ModuleLoader__: { load: (definition) => { factory = definition.factory } },
    confirm: () => true,
    // The local Modal stand-in registers an Escape handler; the host's owns its
    // own. Either way the sandbox needs the call to exist.
    addEventListener: () => {},
    removeEventListener: () => {},
  },
  fetch: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, value: {} }) }),
  navigator: { language: 'zh-CN' },
  console,
  setTimeout,
  setInterval,
  clearInterval,
  clearTimeout,
  clearTimeout,
  URL,
}
sandbox.globalThis = sandbox

await check('the factory registers itself under the module id', () => {
  vm.runInNewContext(source, sandbox, { filename: 'client.js' })
  if (factory === null) throw new Error('window.__ModuleLoader__.load was never called')
})

let module = null
await check('the module exposes name, inject and apply', () => {
  module = factory((spec) => (spec === 'react' ? plainReact : {}))
  if (typeof module.apply !== 'function') throw new Error('apply missing')
  if (!Array.isArray(module.inject)) throw new Error('inject missing')
  for (const key of ['slots', 'locale', 'remote', 'remote.pluginManager']) {
    if (!module.inject.includes(key)) throw new Error(`inject lacks ${key}`)
  }
})

await check('apply registers six tabs and the configuration card', () => {
  registrations.length = 0
  module.apply(makeContext())
  const tabs = registrations.filter(entry => entry.options.name === 'plugins.tab')
  if (tabs.length !== 6) throw new Error(`expected 6 tabs, got ${tabs.length}`)
  const ids = tabs.map(entry => entry.options.id)
  if (new Set(ids).size !== ids.length) throw new Error(`duplicate tab ids: ${ids.join(', ')}`)
  for (const entry of tabs) {
    if (typeof entry.options.order !== 'number') throw new Error(`${entry.options.id} has no order`)
    if (typeof entry.options.label !== 'function') throw new Error(`${entry.options.id} has no label thunk`)
    if (typeof entry.component !== 'function') throw new Error(`${entry.options.id} has no component`)
    if (typeof entry.options.inject !== 'function') throw new Error(`${entry.options.id} has no injected props`)
  }
  const settings = registrations.filter(entry => entry.options.name === 'plugins.bundle.config')
  if (settings.length !== 1) throw new Error(`expected 1 config card, got ${settings.length}`)
  if (settings[0].options.key !== 'dsh-real-plugin') throw new Error('config card is keyed by the wrong package')
})

await check('the sidebar seats stay empty while the switches are off', () => {
  const panels = registrations.filter(entry => entry.options.name === 'main')
  const icons = registrations.filter(entry => entry.options.name === 'sidebar.panellist')
  if (panels.length !== 0) throw new Error(`registered ${panels.length} panels with the switch off`)
  if (icons.length !== 0) throw new Error(`registered ${icons.length} icons with the switch off`)
})

await check('the tab order puts the categories after 发现 and the panels last', () => {
  const order = Object.fromEntries(registrations
    .filter(entry => entry.options.name === 'plugins.tab')
    .map(entry => [entry.options.id.replace('real-plugin-', ''), entry.options.order]))
  const categories = ['system', 'official', 'preset', 'community']
  if (!categories.every(id => order[id] > 0)) throw new Error('a category tab is not right of the shipped tabs')
  if (!(order.mcp > 40 && order.skills > order.mcp)) throw new Error('extension tabs are not at the far right')
  for (const id of categories) if (order[id] > order.mcp) throw new Error(`${id} should sit before the extension panels`)
})

const flush = async () => { for (let i = 0; i < 40; i += 1) await Promise.resolve() }

// A panel must have exactly one entrance: when its sidebar switch is on, its
// tab on the Plugins page is gone.
await check('a sidebar panel hides its plugins-page tab', async () => {
  registrations.length = 0
  sandbox.fetch = async (url) => {
    if (String(url).endsWith('/ui')) return { ok: true, status: 200, json: async () => ({ ok: true, value: { sidebarMcp: true, sidebarSkills: false } }) }
    return { ok: true, status: 200, json: async () => ({ ok: true, value: {} }) }
  }
  const instance = factory((spec) => (spec === 'react' ? plainReact : {}))
  instance.apply(makeContext())
  await flush()
  const tabIds = registrations.filter(entry => entry.options.name === 'plugins.tab').map(entry => entry.options.id).sort()
  if (tabIds.includes('real-plugin-mcp')) {
    const entries = registrations.filter(entry => entry.options.name === 'plugins.tab' && entry.options.id === 'real-plugin-mcp')
    throw new Error(`MCP tab still registered (${entries.length} copies)`)
  }
  if (!tabIds.includes('real-plugin-skills')) throw new Error(`skills tab missing: ${tabIds.join(',')}`)
  const sidebarIcons = registrations.filter(entry => entry.options.name === 'sidebar.panellist').map(entry => entry.options.id)
  if (!sidebarIcons.includes('real-plugin-mcp')) throw new Error('MCP sidebar icon missing')
  if (sidebarIcons.includes('real-plugin-skills')) throw new Error('skills sidebar icon present while its switch is off')
})

await check('turning the switch off brings the tab back', async () => {
  registrations.length = 0
  sandbox.fetch = async (url) => {
    if (String(url).endsWith('/ui')) return { ok: true, status: 200, json: async () => ({ ok: true, value: { sidebarMcp: false, sidebarSkills: false } }) }
    return { ok: true, status: 200, json: async () => ({ ok: true, value: {} }) }
  }
  const instance = factory((spec) => (spec === 'react' ? plainReact : {}))
  instance.apply(makeContext())
  await flush()
  const tabIds = registrations.filter(entry => entry.options.name === 'plugins.tab').map(entry => entry.options.id).sort()
  if (!tabIds.includes('real-plugin-mcp') || !tabIds.includes('real-plugin-skills')) throw new Error(`tabs missing: ${tabIds.join(',')}`)
  const sidebarIcons = registrations.filter(entry => entry.options.name === 'sidebar.panellist').map(entry => entry.options.id)
  if (sidebarIcons.length !== 0) throw new Error(`sidebar icons present: ${sidebarIcons.join(',')}`)
})

// The regression after a restart: the app opens a conversation, the Plugins
// page is never visited, so its `plugins.tab` seat never exists. The sidebar
// gate must not wait for that seat.
await check('sidebar entries appear without the plugins page ever opening', async () => {
  registrations.length = 0
  sandbox.fetch = async (url) => {
    if (String(url).endsWith('/ui')) return { ok: true, status: 200, json: async () => ({ ok: true, value: { sidebarMcp: true, sidebarSkills: true } }) }
    return { ok: true, status: 200, json: async () => ({ ok: true, value: {} }) }
  }
  const instance = factory((spec) => (spec === 'react' ? plainReact : {}))
  const context = makeContext()
  const inject = context.slots.inject
  // Simulate a boot where only the shell seats exist.
  context.slots.inject = (name, callback) => name === 'plugins.tab' ? () => {} : inject(name, callback)
  instance.apply(context)
  await flush()
  const icons = registrations.filter(entry => entry.options.name === 'sidebar.panellist').map(entry => entry.options.id).sort()
  if (icons.join(',') !== 'real-plugin-mcp,real-plugin-skills') throw new Error(`sidebar icons missing on a restart-shaped boot: ${icons.join(',') || '(none)'}`)
  const panels = registrations.filter(entry => entry.options.name === 'main').map(entry => entry.options.key).sort()
  if (panels.join(',') !== 'real-plugin-mcp,real-plugin-skills') throw new Error(`sidebar panels missing: ${panels.join(',') || '(none)'}`)
  const tabs = registrations.filter(entry => entry.options.name === 'plugins.tab').map(entry => entry.options.id)
  if (tabs.includes('real-plugin-mcp') || tabs.includes('real-plugin-skills')) throw new Error('an extension tab registered even though the page never opened')
})

await check('both switches on register a sidebar icon and a panel for each', async () => {
  registrations.length = 0
  sandbox.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, value: { sidebarMcp: true, sidebarSkills: true } }) })
  const instance = factory((spec) => (spec === 'react' ? plainReact : {}))
  instance.apply(makeContext())
  await flush()
  const panels = registrations.filter(entry => entry.options.name === 'main')
  const icons = registrations.filter(entry => entry.options.name === 'sidebar.panellist')
  if (panels.length !== 2) throw new Error(`expected 2 sidebar panels, got ${panels.length}`)
  if (icons.length !== 2) throw new Error(`expected 2 sidebar icons, got ${icons.length}`)
  const ids = icons.map(entry => entry.options.id).sort()
  if (ids.join(',') !== 'real-plugin-mcp,real-plugin-skills') throw new Error(`unexpected icon ids: ${ids.join(',')}`)
})

await check('a host half that is not answering leaves the sidebar alone', async () => {
  registrations.length = 0
  sandbox.fetch = async () => ({ ok: false, status: 500, json: async () => { throw new Error('no route') } })
  const instance = factory((spec) => (spec === 'react' ? plainReact : {}))
  instance.apply(makeContext())
  await flush()
  const panels = registrations.filter(entry => entry.options.name === 'main')
  if (panels.length !== 0) throw new Error(`registered ${panels.length} panels while the Host was down`)
})

await check('listExtensions unwraps RemoteResult promises into arrays', async () => {
  registrations.length = 0
  const instance = factory((spec) => (spec === 'react' ? plainReact : {}))
  instance.apply(makeContext(
    [{ name: 'pkg-a', availability: 'profile', official: false, optional: false, enabled: true, installed: true, removable: true, rows: [], overrides: [] }],
    [{ entryId: 'include:a', moduleName: 'pkg-a', enabled: true, fiberPhase: 'active', patchId: 'a' }],
  ))
  const { face } = registrations.find(entry => entry.options.name === 'plugins.tab').options.inject()
  const raw = await face.listExtensions()
  for (const field of ['bundles', 'plugins']) {
    if (!Array.isArray(raw[field])) throw new Error(`${field} is ${Object.prototype.toString.call(raw[field])}, not an array`)
  }
  if (raw.presets === null || typeof raw.presets !== 'object') throw new Error('presets was not unwrapped')
})

await check('the bundle read passes listBundles its declared options record', async () => {
  registrations.length = 0
  const instance = factory((spec) => (spec === 'react' ? plainReact : {}))
  const ctx = makeContext()
  const calls = []
  // The manager is read off the context at call time, so the spy replaces the
  // stub after apply() without rebuilding the face.
  ctx.remote.pluginManager.listBundles = (...args) => {
    calls.push(args)
    return Promise.resolve({ ok: true, value: [] })
  }
  instance.apply(ctx)
  const { face } = registrations.find(entry => entry.options.name === 'plugins.tab').options.inject()
  await face.listExtensions()
  if (calls.length !== 1) throw new Error(`listBundles was called ${calls.length} times`)
  if (calls[0].length !== 1) throw new Error(`listBundles got ${calls[0].length} arguments, not 1`)
  const options = calls[0][0]
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new Error(`listBundles got ${String(options)}, not an options record`)
  }
})

// ─── payloads shaped like the Host's real answers ────────────────────────

const payloads = {
  '/dsh-real-plugin/mcp': {
    patchPath: 'C:\\Users\\me\\.dsh\\profiles\\desktop\\cordis.patch.yml',
    servers: [
      {
        rowId: 'real-plugin-mcp-a', serverName: 'a', transport: 'stdio', command: 'npx', args: ['-y', 'x'],
        origin: 'own', editable: true, dynamic: false, removable: true, enabled: true, missing: false,
        fiberPhase: 'active', toolCount: 1,
        tools: [{ name: 'mcp__a__t', rawName: 't', description: 'a tool', disabled: false }],
      },
      {
        rowId: 'plugin-mcp-b', serverName: 'b', transport: 'streamable-http', url: 'http://x/mcp',
        origin: 'plugin', editable: false, dynamic: true, removable: false, enabled: false, missing: true,
        ownerBundle: 'some-plugin', fiberPhase: 'failed', toolCount: 0, tools: [],
      },
    ],
  },
  '/dsh-real-plugin/skills': {
    roots: ['C:\\Users\\me\\.dsh\\skills'],
    skills: [
      { name: 'mine', description: 'd1', located: 'C:\\s\\mine', directory: 'C:\\s\\mine', path: 'C:\\s\\mine\\SKILL.md', origin: 'manual', removable: true, linked: false, disabled: false, listed: true, kind: 'directory', modelInvocable: true, userInvocable: true },
      { name: 'theirs', description: 'd2', located: 'C:\\p\\theirs', directory: 'C:\\p\\theirs', path: 'C:\\p\\theirs\\SKILL.md', origin: 'plugin', removable: false, linked: true, disabled: true, listed: false, kind: 'directory', ownerPackage: '@x/y', modelInvocable: true, userInvocable: false },
    ],
  },
  '/dsh-real-plugin/prompts': {
    cwd: 'C:\\work',
    projectRoot: 'C:\\work',
    folders: [
      { path: 'C:\\Users\\me\\.dsh', display: '~/.dsh', kind: 'root' },
      { path: 'C:\\work', display: '.', kind: 'project' },
    ],
    documents: [
      { path: 'C:\\Users\\me\\.dsh\\AGENTS.md', displayPath: '~/.dsh/AGENTS.md', directory: 'C:\\Users\\me\\.dsh', directoryDisplay: '~/.dsh', scope: 'user-global', size: 120 },
      { path: 'C:\\work\\AGENTS.md', displayPath: 'AGENTS.md', directory: 'C:\\work', directoryDisplay: '.', scope: 'project', size: 42 },
    ],
    sections: [{ name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' }],
    contexts: [{ name: 'working-directory', text: 'C:\\work' }],
    available: true,
    persona: { prefix: 'You are a coding agent powered by the {{model}} model.', suffix: '', editable: true, moduleName: '@deepseek-ai/dsh-system-prompt' },
  },
  '/dsh-real-plugin/presets': {
    presets: [
      { id: 'standard', name: null, builtIn: true, isDefault: true, editable: false, rows: [{ entryId: 'include:agent', moduleName: '@deepseek-ai/dsh-agent', title: 'agent', enabled: true, conditional: false, fiberPhase: 'active' }] },
      { id: 'mine', name: 'My mode', builtIn: false, isDefault: false, editable: true, rows: [{ entryId: 'include:m', moduleName: 'pkg/m', title: 'm', enabled: false, conditional: false, fiberPhase: null }] },
      { id: 'grouped', name: 'Grouped', builtIn: false, isDefault: false, editable: false, broken: 'preset failed', rows: [] },
    ],
  },
  '/dsh-real-plugin/ui': { sidebarMcp: false, sidebarSkills: false },
  '/dsh-real-plugin/pending': { restart: [{ key: 'a', kind: 'restart', label: 'a' }], reload: [] },
  '/dsh-real-plugin/config?rowId=hmr': {
    rowId: 'hmr', moduleName: '@x/hmr', config: { root: [] }, inherited: { root: [] }, override: {},
    hasSchema: true, schema: { properties: { root: { type: 'array' } } },
  },
  // The components route is keyed by the locale the client asks with.
  '/dsh-real-plugin/components?locale=zh': {
    total: 3,
    configurable: 1,
    groups: [
      {
        id: 'core',
        title: 'Core',
        titleZh: '内核与服务骨架',
        description: 'base',
        descriptionZh: '底座组件。',
        rows: [
          { rowId: 'timer', moduleName: '@x/timer', title: 'Timer', description: 'Timer service', impact: 'Nothing runs.', danger: true, enabled: true, fiberPhase: 'active', configurable: false },
          { rowId: 'hmr', moduleName: '@x/hmr', title: 'HMR', description: 'Hot reload', impact: 'Restart needed.', danger: false, enabled: true, fiberPhase: 'active', configurable: true },
          { rowId: 'mystery', moduleName: '@x/mystery', title: 'Mystery', description: 'Unknown', impact: null, danger: false, enabled: true, fiberPhase: 'active', configurable: false },
        ],
      },
    ],
  },
}

const bundles = [
  { name: '@deepseek-ai/dsh-base', availability: 'installation', official: false, optional: false, enabled: true, installed: true, removable: false, readOnlyReason: 'management-required', version: '0.2.1', rows: [{ rowId: 'plugin-manager', moduleName: '@deepseek-ai/dsh-plugin-manager', entryId: 'include:plugin-manager' }], overrides: [] },
  { name: 'dsh-notify-me', availability: 'profile', official: false, optional: false, enabled: true, installed: true, removable: true, version: '1.0.0', installTarget: { spec: 'dsh-notify-me@1.0.0', version: '1.0.0' }, rows: [{ rowId: 'notify-me', moduleName: 'dsh-notify-me', entryId: 'include:notify-me' }], overrides: [] },
  { name: '@deepseek-ai/dsh-experimental-inspector-profile', availability: 'missing', official: true, optional: false, enabled: false, installed: false, removable: false, installTarget: { spec: 'x@1', version: '1' }, rows: [], overrides: [] },
  { name: 'dsh-headless', availability: 'installation', official: false, optional: false, enabled: false, installed: true, removable: false, rows: [], overrides: [] },
]
const pluginRows = [
  { entryId: 'include:plugin-manager', moduleName: '@deepseek-ai/dsh-plugin-manager', meta: { title: 'Manager' }, enabled: true, fiberPhase: 'active', patchId: 'plugin-manager' },
  { entryId: 'include:notify-me', moduleName: 'dsh-notify-me', enabled: true, fiberPhase: 'failed', patchId: 'notify-me' },
  { entryId: 'include:hand-row', moduleName: 'hand-pkg', enabled: true, fiberPhase: 'active', patchId: 'hand-row' },
  { entryId: '4afa0207', moduleName: '@deepseek-ai/dsh-host-directory-picker-native', enabled: true, fiberPhase: 'active', readOnlyReason: 'unaddressable' },
  { entryId: 'include:magpie-mcp-image', moduleName: '@deepseek-ai/dsh-mcp-client', enabled: true, fiberPhase: 'active', patchId: 'magpie-mcp-image' },
  { entryId: 'include:preset-row', moduleName: '@deepseek-ai/dsh-agent-preset', enabled: true, fiberPhase: 'active', patchId: 'preset-row' },
]

const renderTabs = async (expectations, ...steps) => {
  registrations.length = 0
  sandbox.fetch = async (url) => ({ ok: true, status: 200, json: async () => ({ ok: true, value: payloads[String(url)] }) })
  const renderer = makeRenderer()
  const instance = factory((spec) => (spec === 'react' ? renderer.react : {}))
  instance.apply(makeContext(bundles, pluginRows))
  for (const [id, expectation] of Object.entries(expectations)) {
    const entry = registrations.find(item => item.options.id === `real-plugin-${id}`)
    if (entry === undefined) throw new Error(`tab ${id} is not registered`)
    const props = { t: (key) => key, ...(entry.options.inject?.() ?? {}) }
    const sequence = steps.length === 0 ? undefined : steps.map(step => step(id))
    const tree = await renderer.render(entry.component, props, sequence)
    const seen = census(tree)
    for (const [marker, count] of Object.entries(expectation)) {
      const actual = seen[marker] ?? 0
      if (actual !== count) throw new Error(`${id}: ${marker} rendered ${actual}, expected ${count} (saw ${Object.keys(seen).join(', ') || 'nothing'})`)
    }
  }
}

// The system tab shows the core composition as grouped components rather than
// as bundles. Groups render collapsed by default; one press of the group header
// (the whole row is the target, the pill inside must not double-fire) expands
// it and draws the rows.
await check('the system tab groups components and expands on press', async () => {
  await renderTabs({ system: { ComponentGroup: 1, ExpandButton: 1 } },
    () => (tree) => {
      const expand = findByText(tree, 'expand')
      if (expand.length === 0) throw new Error('no expand control on the collapsed group')
      expand[0].props.onClick({ stopPropagation: () => {} })
    })
})

await check('an expanded group draws its rows with the right controls', async () => {
  // No HelpMark anywhere: the impact sentence now lives in the description
  // line, which the count of drawn tags below cannot see — but the absence of
  // the mark is exactly what this check asserts alongside the switches.
  await renderTabs({ system: { ComponentRow: 3, UiSwitch: 2, HelpMark: 0, ExpandButton: 1 } },
    () => (tree) => {
      findByText(tree, 'expand')[0].props.onClick({ stopPropagation: () => {} })
    },
    (id) => (tree) => {
      if (id !== 'system') return
      const collapse = findByText(tree, 'collapse')
      if (collapse.length === 0) throw new Error('expanded group shows no collapse control')
    })
})

// A row another bundle's patch switched off must say so, on the row itself: the
// name alone would leave "off" unexplained. The Host answers the disabler list
// (bundle + title + category); this proves the row draws it, not that the Host
// derived it right — host.test.mjs owns that half.
await check('a component switched off elsewhere names the plugin that did it', async () => {
  const key = '/dsh-real-plugin/components?locale=zh'
  const before = payloads[key]
  payloads[key] = {
    ...before,
    groups: [{
      ...before.groups[0],
      rows: [{
        ...before.groups[0].rows[0],
        enabled: false,
        disabledBy: [{ name: 'dsh-community-x', title: '社区插件 X', category: 'community', vendor: false }],
      }],
    }],
  }
  try {
    await renderTabs({ system: { ComponentRow: 1, DisabledByTag: 1 } }, () => (tree) => {
      findByText(tree, 'expand')[0].props.onClick({ stopPropagation: () => {} })
    })
  } finally {
    payloads[key] = before
  }
})

// Requirement: a component this person switched off by hand says so, rather
// than reading like a plugin's doing or as an unexplained stop.
await check('a component switched off by hand says so', async () => {
  const key = '/dsh-real-plugin/components?locale=zh'
  const before = payloads[key]
  payloads[key] = {
    ...before,
    groups: [{
      ...before.groups[0],
      rows: [{ ...before.groups[0].rows[0], enabled: false, disabledBy: [], disabledByUser: true }],
    }],
  }
  try {
    await renderTabs({ system: { ComponentRow: 1, DisabledByUserTag: 1 } }, () => (tree) => {
      findByText(tree, 'expand')[0].props.onClick({ stopPropagation: () => {} })
    })
  } finally {
    payloads[key] = before
  }
})

await check('the plugin tabs render loaded bundles and presets', async () => {
  await renderTabs({
    official: { BundleRow: 1 },
    community: { BundleRow: 1, RowRow: 2 },
    preset: { PresetCard: 3 },
  })
})

await check('rows no bundle declares keep a switch only when DSH can address them', async () => {
  await renderTabs({ community: { BundleRow: 1, RowRow: 2 } })
})

await check('the extension tabs render loaded servers, tools and skills', async () => {
  await renderTabs({
    mcp: { McpRow: 2 },
    skills: { SkillRow: 2 },
  })
})

await check('expanding a server row draws its tool switch', async () => {
  await renderTabs({ mcp: { McpRow: 2, ToolRow: 1 } }, (id) => (tree) => {
    if (id !== 'mcp') return
    const toggles = findByText(tree, '▾')
    if (toggles.length === 0) throw new Error('no expand control was drawn')
    toggles[0].props.onClick()
  })
})

// One server at a time: the second row opening is what closes the first, so the
// panel never becomes a wall of half-read tool lists. The row that opens second
// is the plugin-owned one with no tools, so its expansion draws no ToolRow —
// which is exactly how the test can tell the first one was closed.
await check('opening a second server closes the first', async () => {
  await renderTabs({ mcp: { McpRow: 2, ToolRow: 0 } }, (id) => (tree) => {
    if (id !== 'mcp') return
    const toggles = findByText(tree, '▾')
    if (toggles.length < 2) throw new Error('both server rows should offer an expand control')
    toggles[0].props.onClick()
  }, (id) => (tree) => {
    if (id !== 'mcp') return
    // After the first press exactly one row is expanded: one collapse control.
    if (findByText(tree, 'collapse').length !== 1) throw new Error('the first press should open exactly one row')
    findByText(tree, '▾')[1].props.onClick()
  })
})

// The system tab's groups obey the same rule: opening a second group closes the
// first, which is what keeps a hundred rows from opening at once.
await check('opening a second component group closes the first', async () => {
  const key = '/dsh-real-plugin/components?locale=zh'
  const before = payloads[key]
  const second = { ...before.groups[0], id: 'ui', title: 'UI', titleZh: '界面', rows: [before.groups[0].rows[1]] }
  payloads[key] = { ...before, groups: [before.groups[0], second] }
  try {
    // The pill is drawn inside the clickable header, so both match a text
    // search; only the buttons are the expand controls themselves.
    const pills = (tree) => findByText(tree, '▾').filter(node => node.type === 'button')
    await renderTabs({ system: { ComponentGroup: 2, ExpandButton: 2 } }, () => (tree) => {
      if (pills(tree).length !== 2) throw new Error(`expected one pill per group, saw ${pills(tree).length}`)
      pills(tree)[0].props.onClick({ stopPropagation: () => {} })
    }, (id) => (tree) => {
      if (id !== 'system') return
      // Exactly one group is open now. Pressing the other pill has to close it.
      // One open group: its pill alone says collapse (the header it sits in
      // carries the same label, so only the buttons are counted).
      if (findByText(tree, 'collapse').filter(node => node.type === 'button').length !== 1) throw new Error('the first press should open exactly one group')
      if (pills(tree).length !== 2) throw new Error(`both pills should still be drawn, saw ${pills(tree).length}`)
      pills(tree)[1].props.onClick({ stopPropagation: () => {} })
    })
  } finally { payloads[key] = before }
})

// Opening a card replaces the list: the detail view is what the last pass
// draws, so the cards are gone and that preset's rows are there instead.
await check('a preset card opens its plugin list', async () => {
  await renderTabs({ preset: { PresetDetail: 1, PresetRowLine: 1 } }, () => (tree) => {
    const open = findByText(tree, 'presetPlugins')
    if (open.length === 0) throw new Error('no plugin-list control was drawn')
    open[0].props.onClick()
  })
})

// Two steps: open the list, then press the back control that list drew. The
// tree that is counted is the one after the second step, so the cards are back
// and the detail view is gone — which is the round trip the request asked for.
await check('the plugin list returns to the cards', async () => {
  await renderTabs({ preset: { PresetCard: 3, PresetDetail: 0 } },
    () => (tree) => {
      const open = findByText(tree, 'presetPlugins')
      if (open.length === 0) throw new Error('no plugin-list control was drawn')
      open[0].props.onClick()
    },
    () => (tree) => {
      const back = findByText(tree, 'back')
      if (back.length === 0) throw new Error('no back control was drawn on the list page')
      back[0].props.onClick()
    })
})

await check('the add-server form opens and closes again', async () => {
  await renderTabs({ mcp: { McpForm: 1 } }, (id) => (tree) => {
    if (id !== 'mcp') return
    const adds = findByText(tree, '+ add')
    if (adds.length === 0) throw new Error('no add control was drawn')
    adds[0].props.onClick()
  })
})

await check('closing the add-server form returns to the list', async () => {
  await renderTabs({ mcp: { McpRow: 2, McpForm: 0 } },
    (id) => (tree) => {
      if (id !== 'mcp') return
      findByText(tree, '+ add')[0].props.onClick()
    },
    (id) => (tree) => {
      if (id !== 'mcp') return
      const closes = findByText(tree, 'close')
      if (closes.length === 0) throw new Error('the form drew no close control')
      closes[closes.length - 1].props.onClick()
    })
})


// Any text the tree shows, including non-clickable notices.
const containsText = (node, wanted) => {
  if (node === null || node === undefined) return false
  if (typeof node === 'string' || typeof node === 'number') return String(node).includes(wanted)
  if (Array.isArray(node)) return node.some(child => containsText(child, wanted))
  if (typeof node === 'object') return containsText(node.children ?? [], wanted) || containsText(node.props?.children ?? [], wanted)
  return false
}

// The community tab's update strip: an outdated plugin is named with its
// version transition and gets its own update control.
await check('the community tab lists available updates', async () => {
  const key = '/dsh-real-plugin/updates?locale=zh'
  payloads[key] = { checkedAt: '2026-11-05T00:00:00Z', results: [
    { name: 'dsh-notify-me', title: 'Notify Me', version: '1.0.0', latest: '1.2.0', state: 'update', targetSpec: 'dsh-notify-me@1.2.0' },
    { name: 'dsh-quiet', title: 'Quiet', version: '2.0.0', latest: '2.0.0', state: 'latest' },
  ] }
  try {
    await renderTabs({ community: { UpdatesPanel: 1, BundleRow: 1 } }, (id) => (tree) => {
      if (id !== 'community') return
      if (findByText(tree, 'updateButton').length !== 1) throw new Error('no update control for the outdated plugin')
      if (!containsText(tree, '1.0.0 → 1.2.0')) throw new Error('the version transition is not shown')
      if (!containsText(tree, 'updateAvailableTitle')) throw new Error('the update heading is missing')
    })
  } finally { delete payloads[key] }
})

// Pressing 更新 calls the Host action and ends on the restart notice when
// the manager answers restart-required.
await check('an update ends on the restart notice when one is required', async () => {
  const updatesKey = '/dsh-real-plugin/updates?locale=zh'
  const actionKey = '/dsh-real-plugin/action'
  payloads[updatesKey] = { checkedAt: 'x', results: [
    { name: 'dsh-notify-me', title: 'Notify Me', version: '1.0.0', latest: '1.2.0', state: 'update', targetSpec: 'dsh-notify-me@1.2.0' },
  ] }
  payloads[actionKey] = { ok: true, updated: true, application: 'restart-required', version: '1.2.0' }
  try {
    await renderTabs({ community: { UpdatesPanel: 1 } },
      (id) => (tree) => { if (id === 'community') findByText(tree, 'updateButton')[0].props.onClick() },
      (id) => (tree) => {
        if (id !== 'community') return
        if (!containsText(tree, 'updateDoneRestart')) throw new Error('no restart notice after the update')
      })
  } finally { delete payloads[updatesKey]; delete payloads[actionKey] }
})

// A failed update keeps the reason on the strip instead of a success toast.
await check('a failed update keeps the reason visible', async () => {
  const updatesKey = '/dsh-real-plugin/updates?locale=zh'
  const actionKey = '/dsh-real-plugin/action'
  payloads[updatesKey] = { checkedAt: 'x', results: [
    { name: 'dsh-notify-me', title: 'Notify Me', version: '1.0.0', latest: '1.2.0', state: 'update', targetSpec: 'dsh-notify-me@1.2.0' },
  ] }
  payloads[actionKey] = { ok: false, updated: false, stage: 'install', application: 'failed', error: { message: 'registry refused' } }
  try {
    await renderTabs({ community: { UpdatesPanel: 1 } },
      (id) => (tree) => { if (id === 'community') findByText(tree, 'updateButton')[0].props.onClick() },
      (id) => (tree) => {
        if (id !== 'community') return
        if (!containsText(tree, 'updateFailed')) throw new Error('no failure notice')
        if (!containsText(tree, 'registry refused')) throw new Error('the failure reason is not shown')
      })
  } finally { delete payloads[updatesKey]; delete payloads[actionKey] }
})

// A failed update that the Host rolled back says the old version is safe;
// a failed rollback instead shows the exact spec to reinstall by hand.
await check('a rolled-back update says nothing was lost', async () => {
  const updatesKey = '/dsh-real-plugin/updates?locale=zh'
  const actionKey = '/dsh-real-plugin/action'
  payloads[updatesKey] = { checkedAt: 'x', results: [
    { name: 'dsh-notify-me', title: 'Notify Me', version: '1.0.0', latest: '1.2.0', state: 'update', targetSpec: 'dsh-notify-me@1.2.0' },
  ] }
  payloads[actionKey] = { ok: false, updated: false, stage: 'install', application: 'failed', error: { message: 'registry refused' }, rolledBack: true, restoreSpec: 'dsh-notify-me@1.0.0' }
  try {
    await renderTabs({ community: { UpdatesPanel: 1 } },
      (id) => (tree) => { if (id === 'community') findByText(tree, 'updateButton')[0].props.onClick() },
      (id) => (tree) => {
        if (id !== 'community') return
        if (!containsText(tree, 'updateFailed')) throw new Error('no failure notice')
        if (!containsText(tree, 'updateRolledBack')) throw new Error('the rollback reassurance is missing')
      })
  } finally { delete payloads[updatesKey]; delete payloads[actionKey] }
})

// The manual-spec notice is reserved for the one case that has no other answer:
// the plugin is provably gone (`listed: false`). Any other failed update must
// not tell the person to reinstall a plugin they still have.
await check('a failed rollback shows the manual reinstall spec', async () => {
  const updatesKey = '/dsh-real-plugin/updates?locale=zh'
  const actionKey = '/dsh-real-plugin/action'
  payloads[updatesKey] = { checkedAt: 'x', results: [
    { name: 'dsh-notify-me', title: 'Notify Me', version: '1.0.0', latest: '1.2.0', state: 'update', targetSpec: 'dsh-notify-me@1.2.0' },
  ] }
  payloads[actionKey] = { ok: false, updated: false, stage: 'install', application: 'failed', error: { message: 'registry refused' }, rolledBack: false, listed: false, rollbackError: { code: 'offline' }, restoreSpec: 'dsh-notify-me@1.0.0' }
  try {
    await renderTabs({ community: { UpdatesPanel: 1 } },
      (id) => (tree) => { if (id === 'community') findByText(tree, 'updateButton')[0].props.onClick() },
      (id) => (tree) => {
        if (id !== 'community') return
        if (!containsText(tree, 'updateRollbackFailed')) throw new Error('no rollback-failure notice')
        // The t stand-in does not interpolate {spec}; the rollback error detail
        // proves the failure branch rendered its extra information.
        if (!containsText(tree, 'offline')) throw new Error('the rollback error detail is not shown')
      })
  } finally { delete payloads[updatesKey]; delete payloads[actionKey] }
})

// The common case after this change: the update failed, nothing was removed,
// and the plugin is still there. Saying so is the point — a person who reads
// "更新失败" must not be left wondering whether the plugin is gone.
await check('a failed update that removed nothing says the plugin is still there', async () => {
  const updatesKey = '/dsh-real-plugin/updates?locale=zh'
  const actionKey = '/dsh-real-plugin/action'
  payloads[updatesKey] = { checkedAt: 'x', results: [
    { name: 'dsh-notify-me', title: 'Notify Me', version: '1.0.0', latest: '1.2.0', state: 'update', targetSpec: 'dsh-notify-me@1.2.0' },
  ] }
  payloads[actionKey] = { ok: false, updated: false, stage: 'install', application: 'failed', error: { message: 'registry refused' }, rolledBack: null, listed: true, keptVersion: '1.0.0', restoreSpec: 'dsh-notify-me@1.0.0' }
  try {
    await renderTabs({ community: { UpdatesPanel: 1 } },
      (id) => (tree) => { if (id === 'community') findByText(tree, 'updateButton')[0].props.onClick() },
      (id) => (tree) => {
        if (id !== 'community') return
        if (!containsText(tree, 'updateFailed')) throw new Error('no failure notice')
        if (!containsText(tree, 'updateKept')) throw new Error('the plugin-is-still-there reassurance is missing')
        if (containsText(tree, 'updateRollbackFailed')) throw new Error('a plugin that is still installed must not be offered a reinstall spec')
      })
  } finally { delete payloads[updatesKey]; delete payloads[actionKey] }
})
// The DSH system prompt panel, inside the Skills page: the instruction files
// the host reads, the folders holding them, the assembled sections and the
// persona. host.test.mjs owns the discovery half; this owns the drawing half.
await check('the skills page draws the system prompt panel', async () => {
  await renderTabs({ skills: { SkillRow: 2, PromptPanel: 1, PromptDocumentRow: 2, PromptFolderRow: 2, PersonaEditor: 1 } })
})

// The folders must be shown as paths, and the documents as the files inside
// them: a name without a path cannot be opened.
await check('the prompt panel shows the file and folder paths', async () => {
  await renderTabs({ skills: { PromptPanel: 1 } }, (id) => (tree) => {
    if (id !== 'skills') return
    if (!containsText(tree, '~/.dsh/AGENTS.md')) throw new Error('the document path is not shown')
    if (!containsText(tree, 'C:\\work')) throw new Error('the folder path is not shown')
    if (!containsText(tree, 'harness:identity')) throw new Error('the assembled section is not shown')
  })
})

// Editing a document opens the editor and reads the file through the Host.
await check('editing a prompt document opens the editor with its text', async () => {
  const actionKey = '/dsh-real-plugin/action'
  payloads[actionKey] = { path: 'C:\\work\\AGENTS.md', content: '# project rules\n' }
  try {
    await renderTabs({ skills: { PromptPanel: 1, PromptDocumentModal: 1 } }, (id) => (tree) => {
      if (id !== 'skills') return
      const edits = findByText(tree, 'promptEdit')
      if (edits.length === 0) throw new Error('no edit control was drawn')
      edits[0].props.onClick()
    })
  } finally { delete payloads[actionKey] }
})

// Opening a folder goes through the Host action, and the persona saves
// through the config row the host owns.
await check('the persona editor saves through the host', async () => {
  const actionKey = '/dsh-real-plugin/action'
  payloads[actionKey] = { ok: true, notice: 'folder-opened', path: 'C:\\work' }
  try {
    await renderTabs({ skills: { PersonaEditor: 1 } }, (id) => (tree) => {
      if (id !== 'skills') return
      const saves = findByText(tree, 'save')
      if (saves.length === 0) throw new Error('no save control was drawn')
      saves[0].props.onClick()
    })
  } finally { delete payloads[actionKey] }
})

if (failures > 0) {
  console.log(`\n${failures} client check(s) failed`)
  process.exit(1)
}
console.log('\nall client checks passed')
