/**
 * Real Plugin — Host half.
 *
 * Serves what DSH does not already expose to a browser, computed live from the
 * running composition on every request:
 *
 *   GET  /dsh-real-plugin/presets   agent presets with their flattened rows
 *   GET  /dsh-real-plugin/mcp       every MCP row: profile, bundle, or ours
 *   GET  /dsh-real-plugin/skills    every skill with owner, path, link state
 *   GET  /dsh-real-plugin/prompts   the instruction files DSH reads, the
 *                                    folders holding them, and the prompt
 *                                    sections the running service assembles
 *   GET  /dsh-real-plugin/user-disabled  rows the profile patch switches off by hand
 *   GET  /dsh-real-plugin/updates   which community plugins are behind their source
 *   GET  /dsh-real-plugin/updates/status   live {running,checked,total} of that check
 *   POST /dsh-real-plugin/action    the actions those lists offer (updates.apply included)
 *
 * Plugin and bundle listing, toggling, installation and removal stay on DSH's
 * own `pluginManager` remote, which the browser half calls directly: Real
 * Plugin adds no second installation path and changes no install/uninstall
 * behaviour.
 *
 * Bytes this plugin writes, and nothing else:
 *   $DSH_HOME/real-plugin/state.json    switched-off tool names (kept on
 *                                       purpose after uninstall, so a reinstall
 *                                       comes back to the same state)
 *   $DSH_HOME/real-plugin/mcp.json      servers the user added through it
 *   <profile>/cordis.patch.yml          a managed block for those servers, and
 *                                       removal of a hand-added MCP row
 *   <skill root>/.disabled/<entry>      a user skill parked out of discovery
 *   <prompt document>                 an instruction file the user edits
 *                                       here (AGENTS.md and friends)
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve as resolvePath, sep } from 'node:path'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { ROWS, GROUPS, rowFacts, ZH_GROUPS } from './catalog.js'
import { ZH_DESCRIPTIONS } from './zh-descriptions.js'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'real-plugin'

/** Services this plugin needs before it activates. */
// `pluginManager` and `configEditor` are optional on purpose: the panel degrades
// (no toggles, no configuration) instead of failing to load on a host that does
// not compose them. Everything here is read through `ctx.get` at use time.
export const inject = ['webServer', 'loader', 'tools', 'skills']

// The internal helpers are exported for the offline suite: the panel has no
// other way to exercise them without a live host, and a test that cannot reach
// the real functions would test nothing.
export { buildMcp, buildSkills, buildPrompts, discoverPromptDocuments, readPromptDocument, writePromptDocument, buildPresets, buildComponents, buildPending, buildSources, runAction, readState, readOwnServers, syncManagedBlock, editPresetRow, discoverSkills, readUserDisabledRows, checkUpdates, applyUpdate, applyAllUpdates, bundleSourceUrl, parseBundleSource, compareVersions, updateTargetSpec, updateCheckStatus }

const API = '/dsh-real-plugin'
const MCP_MODULE = '@deepseek-ai/dsh-mcp-client'
const PRESET_MODULE = '@deepseek-ai/dsh-agent-preset'
const SERVER_NAME_RE = /^[A-Za-z0-9_-]{1,32}$/
/** Where a parked user skill lives, one level below its root. */
const HIDDEN_DIR = '.disabled'
/** The managed block inside the profile patch. */
const BEGIN = '# >>> real-plugin:managed-mcp >>>'
const END = '# <<< real-plugin:managed-mcp <<<'

// ─── paths ────────────────────────────────────────────────────────────────────

function dshHome() {
  const fromEnv = process.env.DSH_HOME
  return typeof fromEnv === 'string' && fromEnv.trim() !== '' ? fromEnv : join(homedir(), '.dsh')
}

function ownDir() {
  return join(dshHome(), 'real-plugin')
}

function statePath() {
  return join(ownDir(), 'state.json')
}

function mcpStorePath() {
  return join(ownDir(), 'mcp.json')
}

/** Items waiting for a restart or a page reload, so the banner survives a reopen. */
function pendingPath() {
  return join(ownDir(), 'pending.json')
}

/** The profile's bundles, or none when the manager cannot answer. */
async function listBundles(ctx) {
  const manager = ctx.get('pluginManager')
  if (typeof manager?.listBundles !== 'function') return []
  try { return (await manager.listBundles()) ?? [] } catch { return [] }
}

/** The profile's live Loader rows, or none when the manager cannot answer. */
async function listPlugins(ctx) {
  const manager = ctx.get('pluginManager')
  if (typeof manager?.listPlugins !== 'function') return []
  try { return (await manager.listPlugins()) ?? [] } catch { return [] }
}

/** Roots a user or a project owns. Everything else belongs to DSH or a plugin. */
function userSkillRoots() {
  return [
    join(dshHome(), 'skills'),
    join(process.env.DSH_AGENTS_HOME ?? join(homedir(), '.agents'), 'skills'),
    join(process.cwd(), '.dsh', 'skills'),
    join(process.cwd(), '.agents', 'skills'),
  ]
}

/**
 * A loader config path is a file URL or a plain path. `fileURLToPath` handles
 * both absolute forms; the fallback also has to drop the leading slash a
 * stripped `file:///C:/…` leaves behind, or every derived Windows path would
 * start with `\` and resolve outside the profile.
 */
function toLocalPath(value) {
  if (!value.startsWith('file://')) return value
  try { return fileURLToPath(value) } catch {
    const stripped = value.replace(/^file:\/\/\/?/u, '')
    return /^[A-Za-z]:[\\/]/u.test(stripped) ? stripped : `/${stripped}`
  }
}

function profileDir(ctx) {
  const fromEnv = process.env.DSH_PROFILE_DIR
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return fromEnv
  for (const entry of ctx.loader.entries()) {
    const options = entry?.options
    if (options?.name !== 'cordis:include') continue
    const path = options?.config?.path
    if (typeof path !== 'string' || !path.includes('cordis.yml')) continue
    const bare = toLocalPath(path)
    if (!isAbsolute(bare)) continue
    return dirname(bare)
  }
  return null
}

function profilePatchPath(ctx) {
  const dir = profileDir(ctx)
  return dir === null ? null : join(dir, 'cordis.patch.yml')
}

/**
 * The rows the person switched off by hand.
 *
 * A disable written into the profile patch is the person's own decision: DSH's
 * plugin manager writes or flips such a block every time somebody moves a
 * switch in a plugin list. Naming it lets a row say 被用户停用 instead of leaving
 * a bare 已停用 that points at nothing. Only a top-level item's own `disabled:`
 * field counts — one nested under an MCP server or a preset's plugin list
 * belongs to something else and is ignored.
 */
function readUserDisabledRows(ctx) {
  const off = new Set()
  const file = profilePatchPath(ctx)
  if (file === null) return off
  let text
  try { text = readFileSync(file, 'utf8') } catch { return off }
  let item = null
  for (const line of text.split(/\r?\n/u)) {
    const head = /^-\s+id:\s*['"]?([^'"\s#]+)/u.exec(line)
    if (head !== null) { item = head[1]; continue }
    if (line.trim() !== '' && /^\S/u.test(line)) { item = null; continue }
    if (item !== null && /^ {2}disabled:\s*(?:true|yes|on)\s*(?:#.*)?$/iu.test(line)) off.add(item)
  }
  return off
}

// ─── community plugin updates ─────────────────────────────────────────────────

/**
 * Where a community bundle came from, parsed out of the spec the profile
 * recorded for it (`bundle.source`). The shapes DSH itself writes:
 * `name@range` for the registry, `link:`/`file:` for local development, a
 * `github:` shorthand, a git URL, or a plain tarball URL — GitHub release
 * assets included. `local` is never checked: a plugin under development has
 * no "latest" to be behind.
 */
function parseBundleSource(spec) {
  const value = String(spec ?? '').trim()
  if (value === '') return { kind: 'unknown' }
  if (/^(?:link|file|workspace):/u.test(value)) return { kind: 'local' }
  const github = parseGithubSpec(value)
  if (github !== null) return github
  if (/^git@[^:]+:/u.test(value) || /^(?:git\+)?ssh:\/\//u.test(value) || /^(?:git\+)?https?:\/\/\S+?\.git(?:#.*)?$/u.test(value)) {
    return { kind: 'git', url: value }
  }
  if (/^https?:\/\//u.test(value)) return { kind: 'url', url: value }
  return { kind: 'npm' }
}

/** GitHub in every spec shape pnpm accepts, plus release-asset tarballs. */
function parseGithubSpec(value) {
  const patterns = [
    /^github:([^/\s#]+\/[^/\s#]+?)(?:\.git)?(?:#(.+))?$/u,
    /^(?:git\+)?https?:\/\/github\.com\/([^/\s#]+\/[^/\s#]+?)(?:\.git)?(?:#(.+))?$/u,
    /^(?:git\+)?ssh:\/\/git@github\.com\/([^/\s#]+\/[^/\s#]+?)(?:\.git)?(?:#(.+))?$/u,
    /^git@github\.com:([^/\s#]+\/[^/\s#]+?)(?:\.git)?(?:#(.+))?$/u,
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(value)
    if (match !== null) {
      const [owner, repo] = match[1].split('/')
      return { kind: 'github', owner, repo, ref: match[2] ?? null, tarball: false }
    }
  }
  const asset = /^https?:\/\/github\.com\/([^/\s#]+)\/([^/\s#]+)\/releases\/download\/([^/\s#]+)\//u.exec(value)
  if (asset !== null) return { kind: 'github', owner: asset[1], repo: asset[2], ref: asset[3], tarball: true }
  const codeload = /^https?:\/\/codeload\.github\.com\/([^/\s#]+)\/([^/\s#]+)\/(?:tar\.gz|zip)\/([^/\s#]+)$/u.exec(value)
  if (codeload !== null) return { kind: 'github', owner: codeload[1], repo: codeload[2], ref: codeload[3], tarball: true }
  return null
}

/**
 * The browsable address of a bundle's own source.
 *
 * The profile records exactly what pnpm was asked for, which is the most honest
 * answer available: a GitHub release tarball keeps its own download URL (that is
 * the address the person installed from), a repository spec becomes the
 * repository page, and a registry package is looked up in its installed
 * manifest — the `repository` field, then `homepage`, then the npm page. A
 * local `link:`/`file:` development plugin has no upstream, so it answers null
 * and the panel shows no link rather than a wrong one.
 */
function bundleSourceUrl(bundle, ctx) {
  const spec = typeof bundle?.source === 'string' && bundle.source !== ''
    ? bundle.source
    : bundle?.installTarget?.spec ?? ''
  const parsed = parseBundleSource(spec)
  if (parsed.kind === 'local') return null
  if (parsed.kind === 'github') {
    // A release asset is its own address: keep the URL the profile recorded.
    if (parsed.tarball === true && /^https?:\/\//u.test(spec)) return spec.replace(/#.*$/u, '')
    return 'https://github.com/' + parsed.owner + '/' + parsed.repo
  }
  if (parsed.kind === 'git' || parsed.kind === 'url') {
    return httpUrlOf(parsed.url ?? spec)
  }
  const name = String(bundle?.name ?? '')
  if (name === '') return null
  return packageRepository(ctx, name) ?? 'https://www.npmjs.com/package/' + name
}

/**
 * Every bundle's own address, in one answer.
 *
 * The plugin cards and the update rows both need it, and both render from
 * payloads that already exist, so it is a route of its own rather than a field
 * threaded through two lists: one read, and a card whose address cannot be
 * resolved simply shows no link.
 */
async function buildSources(ctx) {
  const sources = {}
  for (const bundle of await listBundles(ctx)) {
    const name = String(bundle?.name ?? '')
    const url = bundleSourceUrl(bundle, ctx)
    if (name !== '' && url !== null) sources[name] = url
  }
  return { sources }
}

/**
 * Open a URL in the person's own browser.
 *
 * The desktop shell serves this page from a sandboxed origin, so an anchor with
 * target=_blank is dropped rather than followed. The Host is not sandboxed and
 * already opens folders for the skill panel, so the same mechanism opens a
 * link: the platform's own handler, detached, with nothing to wait on.
 */
function openInBrowser(url) {
  // Same rule as the folder reveal: a test run must not open windows on the
  // person's desktop. The answer the page reads is unaffected.
  if (process.env.RP_NO_REVEAL === '1') return
  const [command, args] = process.platform === 'win32'
    ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin'
      ? ['open', [url]]
      : ['xdg-open', [url]]
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' })
    child.unref()
  } catch { /* no browser handler: the URL is still shown on the card */ }
}

/** Turn any git address into the page a browser can open, or null. */
function httpUrlOf(value) {
  const text = String(value ?? '').trim().replace(/^git\+/u, '').replace(/#.*$/u, '')
  if (/^https?:\/\//u.test(text)) return text
  // ssh://git@host/owner/repo and git@host:owner/repo both name a web page.
  const ssh = /^(?:ssh:\/\/)?(?:[^@/]+@)?([^:/]+)[:/](.+)$/u.exec(text)
  if (ssh === null) return null
  const path = ssh[2].replace(/\.git$/u, '').replace(/^\/+|\/+$/gu, '')
  return path === '' ? null : 'https://' + ssh[1] + '/' + path
}

/**
 * A registry package's own repository page, read from the manifest pnpm
 * installed. A pnpm profile links every dependency into `node_modules`, so one
 * read covers it; anything unreadable answers null instead of guessing.
 */
function packageRepository(ctx, name) {
  const dir = profileDir(ctx)
  if (dir === null) return null
  let manifest
  try {
    manifest = JSON.parse(readFileSync(join(dir, 'node_modules', name, 'package.json'), 'utf8'))
  } catch { return null }
  const field = manifest?.repository
  const raw = typeof field === 'string' ? field : field?.url
  const page = httpUrlOf(raw)
  if (page !== null) return page
  const home = typeof manifest?.homepage === 'string' ? httpUrlOf(manifest.homepage) : null
  return home
}

/** Numeric semver-ish compare: v-prefixes and pre-release suffixes ignored. */
function compareVersions(a, b) {
  const parse = (value) => String(value ?? '').trim().replace(/^v/iu, '').split('-')[0]
    .split('.').map(part => Number.parseInt(part, 10) || 0)
  const left = parse(a)
  const right = parse(b)
  const length = Math.max(left.length, right.length)
  for (let index = 0; index < length; index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0)
    if (diff !== 0) return diff < 0 ? -1 : 1
  }
  return 0
}

/**
 * The spec an update installs. Registry packages take `name@latest`; a pinned
 * release asset rewrites its own URL so the downloaded file moves with the
 * tag; any other GitHub or git source pins the repository at the newest tag.
 */
function updateTargetSpec(source, latest, name, originalSpec) {
  const tag = String(latest ?? '').trim()
  if (tag === '') return null
  if (source.kind === 'npm') return name + '@' + tag
  if (source.kind === 'github') {
    if (source.tarball === true && typeof source.ref === 'string' && String(originalSpec).includes(source.ref)) {
      let next = String(originalSpec).split(source.ref).join(tag)
      const bareOld = source.ref.replace(/^v/iu, '')
      const bareNew = tag.replace(/^v/iu, '')
      if (bareOld !== bareNew) next = next.split(bareOld).join(bareNew)
      return next
    }
    return 'github:' + source.owner + '/' + source.repo + '#' + tag
  }
  if (source.kind === 'git') return String(source.url).replace(/#.*$/u, '') + '#' + tag
  return null
}

function timeoutSignal(ms) {
  return typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(ms) : undefined
}

/** The registries an update check asks, profile `.npmrc` first. */
function profileRegistries(dir) {
  const found = []
  if (dir !== null) {
    let text = null
    try { text = readFileSync(join(dir, '.npmrc'), 'utf8') } catch { /* none */ }
    for (const line of String(text ?? '').split(/\r?\n/u)) {
      const match = /^registry\s*=\s*(\S+)\s*$/u.exec(line.trim())
      if (match !== null) found.push(match[1])
    }
  }
  found.push('https://registry.npmjs.org')
  return [...new Set(found)]
}

async function npmLatestVersion(name, registries, fetchImpl) {
  const encoded = name.startsWith('@') ? '@' + name.slice(1).replace('/', '%2f') : name
  for (const registry of registries) {
    try {
      const answer = await fetchImpl(String(registry).replace(/\/+$/u, '') + '/' + encoded, { signal: timeoutSignal(8000) })
      if (answer?.ok !== true) continue
      const data = await answer.json()
      const latest = data?.['dist-tags']?.latest
      if (typeof latest === 'string' && latest !== '') return latest
    } catch { /* try the next registry */ }
  }
  return null
}

async function githubLatestVersion(source, fetchImpl) {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'dsh-real-plugin' }
  const base = 'https://api.github.com/repos/' + source.owner + '/' + source.repo
  try {
    const release = await fetchImpl(base + '/releases/latest', { headers, signal: timeoutSignal(8000) })
    if (release?.ok === true) {
      const data = await release.json()
      if (typeof data?.tag_name === 'string' && data.tag_name !== '') return data.tag_name
    }
  } catch { /* fall through to tags */ }
  try {
    const tags = await fetchImpl(base + '/tags', { headers, signal: timeoutSignal(8000) })
    if (tags?.ok === true) {
      const data = await tags.json()
      const first = Array.isArray(data) ? data.find(item => typeof item?.name === 'string' && item.name !== '') : undefined
      if (first !== undefined) return first.name
    }
  } catch { /* no reachable answer */ }
  return null
}

/** The newest tag a generic git remote advertises, or null when git cannot say. */
async function gitLsRemoteLatest(url) {
  return await new Promise((resolve) => {
    let child
    try { child = spawn('git', ['ls-remote', '--tags', '--sort=-v:refname', url], { windowsHide: true }) } catch { resolve(null); return }
    let out = ''
    const timer = setTimeout(() => { try { child.kill() } catch { /* already gone */ } }, 10000)
    child.stdout.on('data', chunk => { out += chunk })
    child.on('error', () => { clearTimeout(timer); resolve(null) })
    child.on('close', () => {
      clearTimeout(timer)
      const line = out.split(/\r?\n/u).find(item => item.includes('refs/tags/') && item.endsWith('^{}') === false)
      resolve(line === undefined ? null : line.slice(line.indexOf('refs/tags/') + 'refs/tags/'.length).trim())
    })
  })
}

/**
 * Which community plugins are behind their source. One request checks every
 * installed profile dependency: registry packages against the registry (the
 * profile's own `.npmrc` first, npmjs as fallback), GitHub ones against the
 * releases/tags API, other git hosts through `git ls-remote`. Local `link:`
 * development plugins are skipped outright — there is no upstream to compare
 * with. A source that cannot be answered reports `unknown` instead of
 * breaking the whole check.
 */
/**
 * Live counter for the check in flight. GET /updates/status reads it so the
 * page can say 已检查 x/N while registry/git answers arrive; a newer check
 * simply restarts the count.
 */
const updateCheckProgress = { running: false, checked: 0, total: 0 }
const updateCheckStatus = () => ({ ...updateCheckProgress })

async function checkUpdates(ctx, locale, options) {
  const fetchImpl = options?.fetchImpl ?? globalThis.fetch
  const runGit = options?.gitLsRemote ?? gitLsRemoteLatest
  const zh = locale === 'en' ? false : true
  const bundles = await listBundles(ctx)
  const registries = options?.registries ?? profileRegistries(profileDir(ctx))
  const candidates = bundles.filter(bundle => bundle?.availability === 'profile' && bundle.installed === true && bundle.official !== true)
  updateCheckProgress.running = true
  updateCheckProgress.checked = 0
  updateCheckProgress.total = candidates.length
  try {
    const results = await Promise.all(candidates.map(async (bundle) => {
      try {
        const spec = typeof bundle.source === 'string' && bundle.source !== '' ? bundle.source : bundle.installTarget?.spec ?? ''
        const source = parseBundleSource(spec)
        if (source.kind === 'local') return null
        const base = {
          name: bundle.name,
          title: bundleDisplayTitle(bundle, zh),
          version: bundle.version ?? null,
          source: source.kind,
          // The address the card links to: the same one the installed card
          // shows, so an update row and its plugin card point at one place.
          sourceUrl: bundleSourceUrl(bundle, ctx),
        }
        if (typeof fetchImpl !== 'function' && source.kind !== 'git') return { ...base, state: 'unknown' }
        let latest = null
        if (source.kind === 'npm') latest = await npmLatestVersion(bundle.name, registries, fetchImpl)
        else if (source.kind === 'github') latest = await githubLatestVersion(source, fetchImpl)
        else if (source.kind === 'git') latest = await runGit(source.url)
        if (latest === null) return { ...base, state: 'unknown' }
        if (compareVersions(bundle.version, latest) >= 0) return { ...base, state: 'latest', latest }
        const targetSpec = updateTargetSpec(source, latest, bundle.name, spec)
        return targetSpec === null ? { ...base, state: 'unknown', latest } : { ...base, state: 'update', latest, targetSpec }
      } finally {
        updateCheckProgress.checked += 1
      }
    }))
    const rank = { update: 0, latest: 1, unknown: 2 }
    const list = results.filter(item => item !== null)
    list.sort((a, b) => (rank[a.state] ?? 3) - (rank[b.state] ?? 3) || a.title.localeCompare(b.title))
    return { checkedAt: new Date().toISOString(), results: list }
  } finally {
    updateCheckProgress.running = false
  }
}

/**
 * What a manager refusal means for the update, and what to do about it.
 *
 * Every code here comes from DSH's own manager, so the mapping is a reading of
 * its contract rather than a guess: `bundle-in-use` means a live fiber still
 * owns the bundle's rows after it was switched off (a plugin whose own module
 * keeps it mounted), `stop-profile` means no HMR is available to unmount it in
 * this process, and the pnpm kinds come from the run's own log. `retry` is
 * tried automatically; everything else is only reported, because nothing this
 * panel can do would change the answer.
 */
const REPAIR_PLAN = {
  // A live fiber still owns the bundle's rows after the switch-off. Switching
  // it off again is pointless; only a restart releases the module.
  'bundle-in-use': { retry: false, needsRestart: true },
  // No HMR: the running process cannot unmount the bundle at all.
  'stop-profile': { retry: false, needsRestart: true },
  // Under HMR the manager refuses a duplicate add; one more remove clears it.
  'already-installed': { retry: true },
  // A build the profile has not decided on: approve it and add again.
  'stale-approval': { retry: true },
}

/**
 * How many times one leg is retried. Two is enough for the cases that are
 * genuinely transient (a second remove, an approved build) and small enough
 * that a permanently broken plugin fails fast instead of grinding.
 */
const REPAIR_ATTEMPTS = 2

/** The kind a failed run reported, from the manager's own classification. */
function failureKindOf(change) {
  const code = change?.error?.code
  if (typeof code === 'string' && code !== '') return code
  return 'unknown'
}

/** The package names a failed run left awaiting a build decision. */
function pendingBuildNames(change) {
  return Array.isArray(change?.pendingBuilds)
    ? change.pendingBuilds.filter(item => typeof item === 'string' && item !== '')
    : []
}

/**
 * How long an install gets to appear in the inventory.
 *
 * The manager writes the profile first and reloads second, so an install that
 * answered `applied` can still be missing from the very next read. Waiting is
 * about the one thing an update must never do: cost the person their plugin.
 */
const LIST_WAIT_MS = 5000

/** One bundle from the inventory, or undefined when it is not listed. */
async function findBundle(ctx, name) {
  return (await listBundles(ctx)).find(item => item?.name === name)
}

/**
 * Wait for a bundle to appear in the inventory.
 *
 * The manager writes the profile first and reloads second, so an install that
 * answered `applied` can still be missing from the very next read. This is the
 * read that decides whether the plugin is installed — a ChangeResult cannot.
 */
async function awaitBundle(ctx, name, timeoutMs) {
  const deadline = Date.now() + Math.max(0, timeoutMs)
  for (;;) {
    const found = await findBundle(ctx, name)
    if (found !== undefined || Date.now() >= deadline) return found
    await new Promise(resolve => setTimeout(resolve, 150))
  }
}

/**
 * The exact registry version an update installs, when DSH's own update path can
 * take it: a copy installed from the registry under its own name, replaced by a
 * plain `name@version`. A range carrying a protocol (an `npm:` alias names
 * another package), a tarball URL and a git tag are not expressible to
 * `updateBundle`, so those keep the direct remove-then-install path.
 */
function registryTargetOf(name, sourceSpec, targetSpec) {
  const source = String(sourceSpec ?? '').trim()
  const target = String(targetSpec ?? '').trim()
  if (source === '' || target === '') return null
  if (parseBundleSource(source).kind !== 'npm') return null
  const prefix = name + '@'
  if (!source.startsWith(prefix) || !target.startsWith(prefix)) return null
  // A protocol in the saved range installs a different package than the
  // dependency name, which DSH refuses to update for that reason.
  if (source.slice(prefix.length).includes(':')) return null
  const version = target.slice(prefix.length)
  return /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/u.test(version) ? version : null
}

/**
 * Make sure the plugin is installed, and prove it.
 *
 * This is the invariant the whole action rests on: an update that fails must
 * never leave the plugin uninstalled. The inventory is the only witness, so it
 * is read first (the plugin may never have left), read again after every
 * reinstall, and answered "gone" only once the bundle is provably absent. One
 * reinstall is not proof either — the manager can refuse it for the same
 * reasons it refused the update.
 *
 * The reinstall carries no request id on purpose, exactly as DSH's own update
 * does it: cancelling the update must not be able to leave the package removed.
 * The saved spec is the fallback when the pinned one no longer resolves (an
 * unpublished version, a deleted release asset): a range still installs
 * something, and something is better than nothing.
 */
async function ensureInstalled(ctx, manager, options) {
  const { name, restoreSpec, fallbackSpec, wasEnabled, repairs, bundle } = options
  const present = await findBundle(ctx, name)
  // Nothing was uninstalled, so there is nothing to restore and nothing to say.
  if (present !== undefined) return { ok: true, listed: present, restored: false }
  const candidates = fallbackSpec === null || fallbackSpec === undefined || fallbackSpec === restoreSpec
    ? [restoreSpec]
    : [restoreSpec, fallbackSpec]
  let error = null
  for (const [index, spec] of candidates.entries()) {
    const installed = await installLeg(ctx, manager, {
      name, targetSpec: spec, wasEnabled, requestId: null, repairs, bundle,
    })
    // A reinstall that answered success gets the manager's write-then-reload
    // time; one that answered failure is read once — a failed install can still
    // have left the dependency behind (the target that installs but will not
    // start), so the read is never skipped, only unwaited.
    const listed = await awaitBundle(ctx, name, installed.ok === true ? LIST_WAIT_MS : 0)
    if (listed !== undefined) {
      repairs.push({ step: 'rollback', ok: true, detail: spec })
      if (index > 0) repairs.push({ step: 'fallback-restore', ok: true, detail: spec })
      return { ok: true, listed, restored: true }
    }
    error = installed.change?.error ?? outputTail(installed.change?.packageResult?.output) ?? { code: 'not-listed', diagnostic: spec }
  }
  return { ok: false, listed: undefined, restored: true, error }
}

/**
 * Update through DSH's own `updateBundle`, and hold it to the same standard as
 * the direct path: after it answers, the plugin must be listed.
 *
 * Its own restore is good but not proof — a reinstallation can be refused for
 * the reasons `installLeg` exists to clear (a build script pnpm will not run
 * without approval, a dependency name the target left behind). So when DSH
 * reports a failed target, this panel asks the inventory, and when the plugin
 * is not there it restores it exactly as the direct path would. The person
 * loses nothing either way; only the audit trail differs.
 */
async function managerUpdate(ctx, manager, options) {
  const { name, version, bundle, oldSpec, restoreSpec, wasEnabled, repairs, requestId, zh } = options
  // The page's own request id, so its progress events land on the same notice
  // and its 取消 button can actually stop this install.
  const request = requestId
  let answer
  try {
    answer = await manager.updateBundle(name, version, { requestId: request })
  } catch (cause) {
    answer = {
      from: bundle?.version ?? null, to: version, step: 'install',
      result: { application: 'failed', changed: false, stage: 'install', target: name, error: { code: 'operation-error', diagnostic: String(cause?.message ?? cause) } },
    }
  }
  const change = answer?.result ?? null
  const failed = change === null || change.application === 'failed' || change.application === 'cancelled'
  // DSH refuses before removing anything when it will not take the plugin (not
  // installed from the registry, not a newer version, unreachable host). That
  // refusal is worth falling back for, not reporting: the direct path handles
  // exactly these copies. A failure that reached the removal did not.
  if (failed === true && answer?.step === 'check') return null
  // Recorded only once DSH accepted the target: a check-step refusal is not a
  // thing this panel did, it is a reason to take the other path.
  repairs.push({ step: 'dsh-update', ok: true, detail: version })
  // Whether the plugin is still installed is the only question that decides
  // the outcome, so it is asked of the inventory rather than inferred from the
  // answer. DSH reinstalls the removed version itself; when that reinstall was
  // refused, the same repairs the direct path makes are made here.
  const guarded = await ensureInstalled(ctx, manager, {
    name, restoreSpec, fallbackSpec: oldSpec, wasEnabled, repairs, bundle,
  })
  let listed = guarded.listed
  let rolledBack = null
  let rollbackError = null
  let keptVersion = null
  if (guarded.ok === true) {
    keptVersion = listed?.version ?? null
    // "Put back" is claimed only when a reinstall actually ran: the panel's own
    // (`guarded.restored`), or DSH's reported restore. A failure that removed
    // nothing says 插件仍在 instead — the true, less alarming sentence.
    const ownRestore = answer?.restore ?? null
    const dshRestored = ownRestore !== null
      && ownRestore.application !== 'failed' && ownRestore.application !== 'cancelled'
    if (guarded.restored === true || dshRestored === true) rolledBack = true
  } else {
    rolledBack = false
    rollbackError = guarded.error
  }
  if (failed !== true && rolledBack !== null) {
    // The update reported success yet the plugin went missing, and it is back
    // now: that is a failure the person can see, not a silent recovery.
    return {
      ok: false, updated: false, stage: 'install',
      application: change?.application ?? null,
      error: change?.error ?? { code: 'not-listed', diagnostic: name },
      needsRestart: false,
      repairs,
      rolledBack, rollbackError, restoreSpec, keptVersion,
      failedAt: change?.failedAt ?? null,
      pendingBuilds: Array.isArray(change?.pendingBuilds) ? change.pendingBuilds : null,
      output: outputTail(change?.packageResult?.output),
      listed: listed !== undefined,
      bundleInfo: listed === undefined ? null : {
        name: listed.name,
        title: bundleDisplayTitle(listed, zh),
        version: listed.version ?? null,
      },
    }
  }
  return {
    ok: failed !== true,
    updated: failed !== true,
    stage: failed === true ? answer?.step ?? 'install' : 'install',
    application: change?.application ?? null,
    bundle: typeof change?.bundle === 'string' ? change.bundle : name,
    version: change?.version ?? null,
    error: change?.error ?? null,
    repairs,
    needsRestart: failed !== true && change?.application === 'restart-required',
    rolledBack, rollbackError, restoreSpec, keptVersion,
    failedAt: change?.failedAt ?? null,
    pendingBuilds: Array.isArray(change?.pendingBuilds) ? change.pendingBuilds : null,
    output: outputTail(change?.packageResult?.output),
    listed: listed !== undefined,
    bundleInfo: listed === undefined ? null : {
      name: listed.name,
      title: bundleDisplayTitle(listed, zh),
      version: listed.version ?? null,
    },
  }
}

/**
 * Remove the installed bundle, clearing the refusal that is this panel's
 * business rather than the person's.
 *
 * A plugin whose module is still mounted cannot be uninstalled, and DSH says so
 * with `bundle-in-use`. The manager already switches the bundle off as part of
 * its own remove, so the retry is one more remove once the bundle is known to be
 * off; when a live fiber still holds it, no amount of retrying helps and the
 * answer asks for the restart that would.
 */
async function removeLeg(ctx, manager, name, bundle, repairs) {
  let last = null
  for (let attempt = 1; attempt <= REPAIR_ATTEMPTS; attempt += 1) {
    let answer
    try {
      answer = await manager.removeBundle(name)
    } catch (cause) {
      // The manager reports refusals as a ChangeResult, but a transport-level
      // throw must not escape and strand the whole update.
      answer = { application: 'failed', changed: false, error: { code: 'operation-error', diagnostic: String(cause?.message ?? cause) } }
    }
    if (answer?.application !== 'failed' && answer?.application !== 'cancelled') return { ok: true }
    last = answer
    const kind = failureKindOf(answer)
    if (attempt >= REPAIR_ATTEMPTS) break
    if (kind === 'bundle-in-use') {
      // The bundle is composed and its fiber survived. Re-read it: when it is
      // still composed, switch it off explicitly and try once more; when it is
      // already off, the fiber is the obstacle and a restart is the answer.
      let live = null
      try { live = (await listBundles(ctx)).find(item => item.name === name) } catch { live = null }
      if (live?.enabled !== true) break
      if (typeof manager.setBundleEnabled === 'function') {
        try {
          await manager.setBundleEnabled(name, false)
          repairs.push({ step: 'disable-before-remove', ok: true, detail: name })
        } catch { /* the remove below reports whatever is left */ }
      }
      continue
    }
    if (REPAIR_PLAN[kind]?.retry === true) {
      repairs.push({ step: 'retry-remove', ok: true, detail: kind })
      continue
    }
    break
  }
  const kind = failureKindOf(last)
  return {
    ok: false,
    application: last?.application ?? null,
    error: last?.error ?? null,
    kind,
    needsRestart: REPAIR_PLAN[kind]?.needsRestart === true,
  }
}

/**
 * Install the new spec, clearing the refusals that have an automatic answer.
 *
 * Three cases are worth retrying and nothing else is:
 *   already-installed  the dependency name is still in the manifest, so one
 *                      more remove clears it;
 *   build-blocked      pnpm refused a package's build script; the manager
 *                      reports the exact names it recorded, and approving
 *                      those and adding again is the same path the install
 *                      form's own prompt takes;
 *   stale-approval     the pending list moved between the report and the
 *                      approval, so it is re-read from the failure itself.
 * A network failure or a timeout is retried once after a short pause: those
 * are the two a second attempt genuinely fixes.
 */
async function installLeg(ctx, manager, options) {
  const { name, targetSpec, wasEnabled, requestId, repairs } = options
  // A restore passes no request id at all, so a cancellation of the update it
  // belongs to cannot stop the reinstall and leave the package removed.
  const requestOf = (repair) => requestId === null || requestId === undefined
    ? undefined
    : repair === 0 ? requestId : requestId + ':retry' + repair
  let last = null
  let approved = null
  // What the removal leg answered, when this install needed one. `null` is the
  // important value: it means nothing was uninstalled for this attempt.
  let removed = null
  let repairsLeft = REPAIR_ATTEMPTS
  // Only a repair changes the request id: the install that follows a removal is
  // the same operation continuing, and the page follows it by that id.
  let repairCount = 0
  for (;;) {
    const request = requestOf(repairCount)
    let change
    try {
      change = await manager.installBundle(targetSpec, {
        enabled: wasEnabled,
        ...request === undefined ? {} : { requestId: request },
        ...approved === null ? {} : { approvedBuilds: approved },
      })
    } catch (cause) {
      change = { application: 'failed', changed: false, error: { code: 'operation-error', diagnostic: String(cause?.message ?? cause) } }
    }
    if (change?.application !== 'failed' && change?.application !== 'cancelled') return { ok: true, change, removed }
    last = change
    if (repairsLeft <= 0) break
    const kind = failureKindOf(change)
    // The pnpm kinds arrive as `failedAt`, not as a refusal code: read the
    // run's own classification instead.
    const pnpmKind = typeof change?.failedAt === 'string' ? change.failedAt : null
    const builds = pendingBuildNames(change)
    if (kind === 'already-installed' && removed === null) {
      // This is the only reason an update removes anything. DSH says the
      // dependency name is still in the manifest — under HMR it will not
      // replace it in place — so the old spec goes, and only now. The removal
      // gets the same repairs a first-class one would, and if it is refused the
      // plugin is still installed: that is a failure, not a loss.
      const leg = await removeLeg(ctx, manager, name, options.bundle, repairs)
      removed = leg
      if (leg.ok !== true) return { ok: false, change: last, removed }
      repairs.push({ step: 'remove-duplicate', ok: true, detail: name })
      repairsLeft -= 1
      // Not a retry: the install continues the same operation, so the page
      // keeps following it by the same request id.
      continue
    }
    if (kind === 'stale-approval') {
      repairs.push({ step: 'retry-approval', ok: true, detail: kind })
      repairsLeft -= 1
      repairCount += 1
      continue
    }
    if (pnpmKind === 'build-blocked' && builds.length > 0) {
      approved = builds
      repairs.push({ step: 'approve-builds', ok: true, detail: builds.join(', ') })
      repairsLeft -= 1
      repairCount += 1
      continue
    }
    if (pnpmKind === 'network' || pnpmKind === 'timeout') {
      repairs.push({ step: 'retry-network', ok: true, detail: pnpmKind })
      repairsLeft -= 1
      repairCount += 1
      await new Promise(resolve => setTimeout(resolve, 800))
      continue
    }
    break
  }
  return { ok: false, change: last, removed }
}

/**
 * Update one community plugin, preferring the path that cannot lose it.
 *
 * The hazard is the order. Removing the old dependency and then installing the
 * new one leaves a window in which the plugin is not installed at all, and any
 * failure inside that window — a registry that goes away, a build script pnpm
 * refuses, a target that installs but will not start — used to end with the
 * person holding nothing. Two rules now make that impossible:
 *
 *  1. When DSH's own `updateBundle` can take this plugin, it is asked first.
 *     It validates the target on the registry before touching anything, and
 *     when the target fails it reinstalls the removed version itself. The panel
 *     does not need to reproduce that, and reproducing it is how the window
 *     gets widened.
 *  2. When the direct remove-then-install path is unavoidable (a tarball URL, a
 *     git tag, a version DSH will not treat as an update), the answer is never
 *     "the old version is gone". The restore is attempted more than once, from
 *     the exact removed spec and then from the saved spec, and each attempt is
 *     checked against the inventory. Only a bundle that is provably absent is
 *     reported absent.
 *
 * Every step DSH can refuse for a reason this panel can fix is fixed here rather
 * than handed back to the person. `repairs` is the audit trail of what was done
 * on their behalf — the page states each entry, so an automatic recovery is
 * never silent.
 */
async function applyUpdate(ctx, payload, deps) {
  const manager = ctx.get('pluginManager')
  if (typeof manager?.removeBundle !== 'function' || typeof manager?.installBundle !== 'function') throw new Error('插件管理服务不可用。')
  const name = String(payload?.name ?? '').trim()
  if (name === '') throw new Error('缺少要更新的插件。')
  const zh = payload?.locale === 'en' ? false : true
  const bundle = (await listBundles(ctx)).find(item => item.name === name)
  if (bundle === undefined) throw new Error('列表里没有插件 "' + name + '"。')
  if (bundle.availability !== 'profile' || bundle.installed !== true || bundle.official === true) throw new Error('只有已安装的社区插件可以在这里更新。')
  let targetSpec = typeof payload?.targetSpec === 'string' && payload.targetSpec.trim() !== '' ? payload.targetSpec.trim() : null
  if (targetSpec === null) {
    const found = (await checkUpdates(ctx, zh ? 'zh' : 'en', deps)).results.find(item => item.name === name && item.state === 'update')
    targetSpec = found?.targetSpec ?? null
  }
  if (targetSpec === null) throw new Error('没有发现这个插件的可用更新。')
  const wasEnabled = bundle.enabled === true
  const oldSpec = typeof bundle.source === 'string' && bundle.source !== '' ? bundle.source : bundle.installTarget?.spec ?? null
  // Backup before uninstall: exactly what to reinstall if the update fails.
  // A registry range is pinned to the installed version — restoring the
  // range itself would install the newest version, not the one removed.
  const restoreSpec = oldSpec === null ? null
    : parseBundleSource(oldSpec).kind === 'npm' && typeof bundle.version === 'string' && bundle.version !== ''
      ? name + '@' + bundle.version
      : oldSpec
  if (restoreSpec === null) throw new Error('无法确定旧版本的恢复来源，已取消更新（未卸载任何东西）。')
  const requestId = typeof payload?.requestId === 'string' && payload.requestId !== '' ? payload.requestId : randomUUID()
  // Everything done on the person's behalf, in order. The page states each
  // entry: an automatic recovery that stays invisible reads as a bug.
  const repairs = []
  const base = { name, wasEnabled, restoreSpec, repairs, requestId }

  // 1. DSH's own update, whenever it accepts this plugin. It checks the target
  // before removing anything and restores the removed version itself, so the
  // window in which the plugin is not installed is DSH's to close — and its
  // close is the one the whole product is built around.
  const version = registryTargetOf(name, oldSpec, targetSpec)
  // `bundle.update` is DSH's own verdict on the same question: it lists a
  // bundle as updatable exactly when its update path accepts the copy.
  if (bundle.update === 'registry' && version !== null && typeof manager.updateBundle === 'function') {
    const own = await managerUpdate(ctx, manager, { ...base, version, bundle, oldSpec, zh })
    // `null` means DSH refused the target at its check step, before removing
    // anything: that is precisely the copy the direct path below is for.
    if (own !== null) return own
  }

  // 2. The direct path, for the copies DSH's own update refuses: a tarball URL,
  // a git tag, a version DSH will not call newer. The install is attempted
  // FIRST — DSH replaces the dependency in place without HMR, and under HMR it
  // refuses with `already-installed` before touching anything. Only that
  // refusal makes the removal necessary, so a target that fails on its own
  // (offline, a build script, an incompatible version) costs nothing.
  const installed = await installLeg(ctx, manager, { ...base, targetSpec, bundle })
  const change = installed.change
  const failed = change?.application === 'failed' || change?.application === 'cancelled'
  if (installed.removed !== null && installed.removed.ok !== true) {
    // The old version had to go and DSH would not let it: nothing was
    // uninstalled, so there is nothing to restore.
    return {
      ok: false, updated: false, stage: 'remove',
      application: installed.removed.application ?? null,
      error: installed.removed.error ?? null,
      needsRestart: installed.removed.needsRestart === true,
      repairs,
      restoreSpec,
      rolledBack: null,
      rollbackError: null,
      listed: true,
      keptVersion: bundle.version ?? null,
      bundleInfo: null,
    }
  }
  // Whatever happened, the plugin must be installed. `ensureInstalled` reads the
  // inventory first — most failures never uninstalled anything — and only
  // reinstalls when the plugin is actually gone.
  //
  // rolledBack=null  nothing was uninstalled, so nothing needed putting back
  // rolledBack=true  the old version was reinstalled and is listed again
  // rolledBack=false it is provably absent; the page must name the exact spec
  let rolledBack = null
  let rollbackError = null
  let keptVersion = null
  const guarded = await ensureInstalled(ctx, manager, {
    name, restoreSpec, fallbackSpec: oldSpec, wasEnabled, repairs, bundle,
  })
  if (guarded.ok === true) {
    keptVersion = guarded.listed?.version ?? null
    if (guarded.restored === true) rolledBack = true
  } else {
    rolledBack = false
    rollbackError = guarded.error
  }
  const listed = guarded.listed ?? await awaitBundle(ctx, name, 0)
  const bundleInfo = listed === undefined ? null : {
    name: listed.name,
    title: bundleDisplayTitle(listed, zh),
    version: listed.version ?? null,
  }
  if (failed !== true && rolledBack === true) {
    // The install answered success, yet the plugin had gone missing from the
    // inventory and the old version had to come back. Reporting 更新完成 here
    // would be a lie the person only discovers on the next start.
    return {
      ok: false, updated: false, stage: 'install',
      application: change?.application ?? null,
      error: change?.error ?? { code: 'not-listed', diagnostic: name },
      needsRestart: false,
      repairs, rolledBack, rollbackError, restoreSpec, keptVersion,
      failedAt: change?.failedAt ?? null,
      pendingBuilds: Array.isArray(change?.pendingBuilds) ? change.pendingBuilds : null,
      output: outputTail(change?.packageResult?.output),
      listed: listed !== undefined,
      bundleInfo,
    }
  }
  return {
    ok: failed !== true,
    updated: failed !== true,
    stage: 'install',
    application: change?.application ?? null,
    bundle: typeof change?.bundle === 'string' ? change.bundle : name,
    version: change?.version ?? null,
    error: change?.error ?? null,
    repairs,
    // What the page still has to do, if anything: a restart DSH cannot avoid.
    needsRestart: failed !== true && change?.application === 'restart-required',
    rolledBack,
    rollbackError,
    restoreSpec,
    keptVersion,
    failedAt: change?.failedAt ?? null,
    pendingBuilds: Array.isArray(change?.pendingBuilds) ? change.pendingBuilds : null,
    output: outputTail(change?.packageResult?.output),
    listed: listed !== undefined,
    bundleInfo,
  }
}

/**
 * Update every community plugin that is behind, one at a time.
 *
 * Sequential on purpose: each update removes a dependency and then installs
 * one, and two of those interleaved would race on the same profile manifest,
 * the same lock file and the same pnpm run. A failure stops nothing — the
 * remaining plugins are still tried, because one broken upstream should not
 * cost the person the other five updates — and every result is reported.
 */
async function applyAllUpdates(ctx, payload, deps) {
  const zh = payload?.locale === 'en' ? false : true
  const only = Array.isArray(payload?.names) ? payload.names.filter(item => typeof item === 'string' && item !== '') : null
  // Re-check here rather than trusting the page: the list it shows may be
  // minutes old, and updating something that is no longer behind would remove
  // and reinstall a working plugin for nothing.
  const found = await checkUpdates(ctx, zh ? 'zh' : 'en', deps)
  const wanted = found.results.filter(item => item.state === 'update' && (only === null || only.includes(item.name)))
  const results = []
  const base = typeof payload?.requestId === 'string' && payload.requestId !== '' ? payload.requestId : 'all-' + Date.now()
  for (const item of wanted) {
    // One request id per plugin: the page's install-state subscription shows
    // the phase of the plugin being updated right now.
    const requestId = base + ':' + item.name
    try {
      const one = await applyUpdate(ctx, { name: item.name, targetSpec: item.targetSpec, locale: payload?.locale, requestId }, deps)
      results.push({
        name: item.name,
        title: item.title,
        ok: one.ok === true,
        from: item.version ?? null,
        to: one.version ?? item.latest ?? null,
        stage: one.stage ?? null,
        application: one.application ?? null,
        needsRestart: one.needsRestart === true,
        repairs: one.repairs ?? [],
        rolledBack: one.rolledBack ?? null,
        error: one.error ?? null,
      })
    } catch (cause) {
      results.push({
        name: item.name, title: item.title, ok: false, from: item.version ?? null, to: item.latest ?? null,
        stage: null, application: null, needsRestart: false, repairs: [], rolledBack: null,
        error: { code: 'operation-error', diagnostic: String(cause?.message ?? cause) },
      })
    }
  }
  const updated = results.filter(item => item.ok === true).length
  return {
    ok: results.length > 0 && updated === results.length,
    checkedAt: found.checkedAt,
    total: results.length,
    updated,
    failed: results.length - updated,
    // True when at least one update landed but DSH needs a restart to compose
    // it: the page states that once for the whole run instead of per item.
    restartRequired: results.some(item => item.ok === true && item.needsRestart === true),
    results,
  }
}

// ─── own JSON, cached by mtime (the tool guard reads it per call) ──────────────

let jsonCache = { file: '', stamp: -1, value: {} }

function readJson(file) {
  let stamp
  try {
    if (!existsSync(file)) return {}
    stamp = statSync(file).mtimeMs
  } catch { return {} }
  if (jsonCache.file === file && jsonCache.stamp === stamp) return jsonCache.value
  let value = {}
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) value = parsed
  } catch { /* unreadable or half-written: the empty default is the safe one */ }
  jsonCache = { file, stamp, value }
  return value
}

function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  try { jsonCache = { file, stamp: statSync(file).mtimeMs, value } } catch { jsonCache = { file: '', stamp: -1, value } }
}

/**
 * Where the two extension panels live. DSH's own page is the default home; the
 * home sidebar is an opt-in, so a fresh install adds no sidebar buttons. Each
 * missing field below defaults to false for exactly that reason.
 */
function readState() {
  const raw = readJson(statePath())
  const ui = raw.ui !== null && typeof raw.ui === 'object' ? raw.ui : {}
  return {
    disabledTools: Array.isArray(raw.disabledTools) ? raw.disabledTools.filter(x => typeof x === 'string') : [],
    ui: {
      sidebarMcp: ui.sidebarMcp === true,
      sidebarSkills: ui.sidebarSkills === true,
    },
    // Rows whose configuration THIS panel wrote. Restoring defaults may only
    // touch these: a hand-written profile override is the user's own work and
    // looks identical on disk, so ownership is recorded at write time instead of
    // being guessed at reset time.
    ownConfigs: Array.isArray(raw.ownConfigs) ? raw.ownConfigs.filter(x => typeof x === 'string') : [],
  }
}

function writeState(state) {
  writeJson(statePath(), { version: 1, ...state })
}

/** Remember that this panel wrote one row's configuration. */
function rememberOwnConfig(rowId) {
  const state = readState()
  if (state.ownConfigs.includes(rowId)) return
  writeState({ ...state, ownConfigs: [...state.ownConfigs, rowId] })
}

/** Forget a row: it no longer holds an override this panel is responsible for. */
function forgetOwnConfig(rowId) {
  const state = readState()
  if (!state.ownConfigs.includes(rowId)) return
  writeState({ ...state, ownConfigs: state.ownConfigs.filter(id => id !== rowId) })
}

function readOwnServers() {
  const raw = readJson(mcpStorePath())
  return Array.isArray(raw.servers) ? raw.servers.filter(x => x && typeof x === 'object') : []
}

function writeOwnServers(servers) {
  writeJson(mcpStorePath(), { version: 1, servers })
}

// ─── shared helpers ───────────────────────────────────────────────────────────

function insideDirectory(child, parent) {
  if (typeof child !== 'string' || typeof parent !== 'string' || parent === '') return false
  const a = resolvePath(child).toLowerCase()
  const b = resolvePath(parent).toLowerCase()
  return a === b || a.startsWith(b.endsWith(sep) ? b : b + sep)
}

function shortModuleName(moduleName) {
  if (typeof moduleName !== 'string' || moduleName === '') return undefined
  const parts = moduleName.split('/')
  return moduleName.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}

/** Loader FiberState → the phase names DSH's own inventory publishes. */
function fiberPhaseOf(entry) {
  switch (entry?.fiber?.state) {
    case 0: return 'pending'
    case 1: return 'loading'
    case 2: return 'active'
    case 3: return 'failed'
    case 5: return 'unloading'
    default: return null
  }
}

function rowIdOf(entryId) {
  return typeof entryId === 'string' ? entryId.replace(/^include:/u, '') : ''
}

function yamlQuote(value) {
  return `"${String(value).replace(/\\/gu, '\\\\').replace(/"/gu, '\\"')}"`
}

function serverKey(server) {
  return String(server?.serverName ?? 'mcp').toLowerCase().replace(/[^a-z0-9_-]+/gu, '-').slice(0, 28) || 'mcp'
}

function ownRowId(server) {
  return `real-plugin-mcp-${serverKey(server)}`
}

// ─── live composition reads ───────────────────────────────────────────────────

/** Every loaded plugin package's directory, longest first: who owns a path. */
function pluginPackageRoots(ctx) {
  const packages = ctx.get('pluginPackages')
  if (typeof packages?.packageOf !== 'function') return []
  const roots = []
  const seen = new Set()
  for (const entry of ctx.loader.entries()) {
    const options = entry?.options
    if (options?.group === true || typeof options?.name !== 'string') continue
    let baseUrl
    try { baseUrl = entry.parent?.tree?.ctx?.baseUrl } catch { baseUrl = undefined }
    if (typeof baseUrl !== 'string') continue
    let info
    try { info = packages.packageOf(options.name, baseUrl) } catch { info = undefined }
    if (typeof info?.dir !== 'string' || seen.has(info.dir)) continue
    seen.add(info.dir)
    roots.push({ dir: info.dir, packageName: info.name ?? options.name, entryId: entry.id, disabled: entry.disabled === true })
  }
  return roots.sort((a, b) => b.dir.length - a.dir.length)
}

function ownerOf(roots, directory) {
  if (typeof directory !== 'string' || directory === '') return undefined
  return roots.find(root => insideDirectory(directory, root.dir))
}

/** Display metadata of one module, tried against every live resolution base. */
function metaFor(ctx, moduleName) {
  const packages = ctx.get('pluginPackages')
  if (typeof packages?.metaOf !== 'function') return undefined
  const bases = new Set()
  for (const entry of ctx.loader.entries()) {
    let baseUrl
    try { baseUrl = entry?.parent?.tree?.ctx?.baseUrl } catch { baseUrl = undefined }
    if (typeof baseUrl === 'string' && baseUrl !== '') bases.add(baseUrl)
  }
  const dir = profileDir(ctx)
  if (dir !== null) bases.add(pathToFileURL(join(dir, 'cordis.yml')).href)
  for (const base of bases) {
    try {
      const meta = packages.metaOf(moduleName, base)
      if (meta !== undefined && meta !== null) return meta
    } catch { /* a package without readable metadata is not an error */ }
  }
  return undefined
}

// ─── MCP ──────────────────────────────────────────────────────────────────────

function mcpRows(ctx) {
  const rows = []
  const hidden = new Set(readState().disabledTools)
  // 0.4 exposes tool definitions, not pre-projected schemas. Do not serialize
  // definitions: they include executable handlers and internal metadata.
  let definitions = []
  try { definitions = ctx.tools.getAll() } catch { /* registry busy: no tools listed */ }
  for (const entry of ctx.loader.entries()) {
    const options = entry?.options
    if (options?.name !== MCP_MODULE) continue
    // The fiber carries resolved values; the raw row keeps any `!!js` node
    // unevaluated, which is what makes a row ours to show but not to rewrite.
    const raw = options.config ?? {}
    const config = entry.fiber?.config ?? raw
    const serverName = typeof config.serverName === 'string' ? config.serverName : rowIdOf(entry.id)
    const prefix = `mcp__${serverName}__`
    rows.push({
      entryId: entry.id,
      rowId: rowIdOf(entry.id),
      serverName,
      transport: config.transport ?? 'stdio',
      command: config.command,
      args: Array.isArray(config.args) ? config.args : [],
      url: config.url,
      cwd: config.cwd,
      headers: config.headers ?? {},
      env: config.env ?? {},
      enabled: entry.disabled !== true,
      fiberPhase: fiberPhaseOf(entry),
      dynamic: JSON.stringify(raw).includes('__jsExpr'),
      tools: definitions
        .filter(schema => typeof schema?.name === 'string' && schema.name.startsWith(prefix))
        .map(schema => ({
          name: schema.name,
          rawName: schema.name.slice(prefix.length),
          description: schema.description,
          disabled: hidden.has(schema.name),
        })),
    })
  }
  return rows
}

/** row id → declaring bundle, from the manager's own live report. */
async function bundleOwners(ctx) {
  const owners = new Map()
  const manager = ctx.get('pluginManager')
  if (manager === undefined) return owners
  let bundles = []
  try { bundles = await manager.listBundles() } catch { return owners }
  if (!Array.isArray(bundles)) return owners
  for (const bundle of bundles) {
    for (const row of bundle?.rows ?? []) {
      if (row?.moduleName === MCP_MODULE && typeof row.rowId === 'string') owners.set(row.rowId, bundle.name)
    }
  }
  return owners
}

async function buildMcp(ctx) {
  const own = readOwnServers()
  const ownRows = new Set(own.map(ownRowId))
  const owners = await bundleOwners(ctx)
  const rows = (await mcpRows(ctx)).map(row => {
    const owner = owners.get(row.rowId)
    const origin = ownRows.has(row.rowId) ? 'own' : owner === undefined ? 'manual' : 'plugin'
    return {
      ...row,
      origin,
      ownerBundle: owner ?? null,
      // Only a row Real Plugin wrote is rewritten by Real Plugin; a row the
      // user or another tool added is left alone apart from an explicit
      // removal, which edits just that block of the profile patch.
      editable: origin === 'own' && row.dynamic !== true,
      removable: origin !== 'plugin',
      toolCount: row.tools.length,
    }
  })
  // A saved server whose row never loaded (bad command, host restart pending).
  const live = new Set(rows.map(row => row.rowId))
  for (const server of own) {
    const rowId = ownRowId(server)
    if (live.has(rowId)) continue
    rows.unshift({
      entryId: null, rowId, serverName: server.serverName,
      transport: server.transport === 'streamable-http' ? 'streamable-http' : 'stdio',
      command: server.command, args: Array.isArray(server.args) ? server.args : [],
      url: server.url, cwd: server.cwd, headers: server.headers ?? {}, env: server.env ?? {},
      enabled: server.enabled !== false, fiberPhase: null, dynamic: false, tools: [],
      origin: 'own', ownerBundle: null, editable: true, removable: true, missing: true, toolCount: 0,
    })
  }
  return { servers: rows, storePath: mcpStorePath(), patchPath: profilePatchPath(ctx) }
}

function renderServerRow(server) {
  const lines = [
    `    - id: ${server.rowId ?? ownRowId(server)}`,
    `      name: "${MCP_MODULE}"`,
    '      config:',
    `        serverName: ${yamlQuote(server.serverName)}`,
    `        transport: ${yamlQuote(server.transport === 'streamable-http' ? 'streamable-http' : 'stdio')}`,
  ]
  if (server.transport === 'streamable-http') {
    lines.push(`        url: ${yamlQuote(server.url ?? '')}`)
    const headers = server.headers ?? {}
    if (Object.keys(headers).length > 0) {
      lines.push('        headers:')
      for (const [key, value] of Object.entries(headers)) lines.push(`          ${key}: ${yamlQuote(value)}`)
    }
  } else {
    lines.push(`        command: ${yamlQuote(server.command ?? '')}`)
    const args = Array.isArray(server.args) ? server.args.filter(x => typeof x === 'string') : []
    if (args.length === 0) lines.push('        args: []')
    else {
      lines.push('        args:')
      for (const arg of args) lines.push(`          - ${yamlQuote(arg)}`)
    }
    if (typeof server.cwd === 'string' && server.cwd !== '') lines.push(`        cwd: ${yamlQuote(server.cwd)}`)
    const env = server.env ?? {}
    if (Object.keys(env).length > 0) {
      lines.push('        env:')
      for (const [key, value] of Object.entries(env)) lines.push(`          ${key}: ${yamlQuote(value)}`)
    }
  }
  if (server.enabled === false) lines.push('      disabled: true')
  return lines.join('\n')
}

/** Rewrite (or append) the managed block; an empty server list erases it. */
function syncManagedBlock(ctx, servers) {
  const file = profilePatchPath(ctx)
  if (file === null) throw new Error('找不到当前的 DSH profile 目录（DSH_PROFILE_DIR 未设置）。')
  let text = ''
  try { text = readFileSync(file, 'utf8') } catch { text = '' }
  const begin = text.indexOf(BEGIN)
  const end = text.indexOf(END)
  if (begin !== -1 && end > begin) {
    if (servers.length === 0) {
      // Nothing owned any more: leave the user's file as it was before the
      // first server was ever added, including its trailing newline.
      const before = text.slice(0, begin).replace(/\s*$/u, '')
      const after = text.slice(end + END.length).replace(/^\s*\n/u, '')
      const body = `${before}${before === '' || after === '' ? '' : '\n\n'}${after}`
      writeFileSync(file, `${body}${body === '' || text.endsWith('\n') ? '\n' : ''}`, 'utf8')
      return
    }
    const block = `${BEGIN}\n- insert:\n${servers.map(renderServerRow).join('\n')}\n${END}`
    writeFileSync(file, text.slice(0, begin) + block + text.slice(end + END.length), 'utf8')
    return
  }
  if (servers.length === 0) return
  writeFileSync(file, `${text.replace(/\s*$/u, '')}${text.trim() === '' ? '' : '\n\n'}${BEGIN}\n- insert:\n${servers.map(renderServerRow).join('\n')}\n${END}\n`, 'utf8')
}

/**
 * Remove one top-level `- id: <rowId>` block from the profile patch. Refuses an
 * ambiguous match, so a hand-written file is never half-deleted.
 */
function removePatchRow(ctx, rowId) {
  if (!/^[A-Za-z0-9_.-]+$/u.test(rowId)) throw new Error('row 名称不安全，已拒绝。')
  const file = profilePatchPath(ctx)
  if (file === null) throw new Error('找不到当前的 DSH profile 目录。')
  let text = null
  try { text = readFileSync(file, 'utf8') } catch { /* missing patch is handled below */ }
  if (text === null) throw new Error(`读不到 profile 配置：${file}`)
  const lines = text.split(/\r?\n/u)
  const pattern = new RegExp(`^\\s*- id:\\s*['"]?${rowId.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}['"]?\\s*$`, 'u')
  const hits = lines.reduce((acc, line, index) => (pattern.test(line) ? [...acc, index] : acc), [])
  if (hits.length === 0) throw new Error(`profile 配置里找不到 row "${rowId}"。`)
  if (hits.length > 1) throw new Error(`row "${rowId}" 在 profile 配置里出现 ${hits.length} 次，无法安全删除。`)
  const start = hits[0]
  const indent = (lines[start].match(/^\s*/u)?.[0] ?? '').length
  let end = start + 1
  while (end < lines.length) {
    const line = lines[end]
    if (line.trim() === '') { end += 1; continue }
    const lineIndent = (line.match(/^\s*/u)?.[0] ?? '').length
    if (lineIndent < indent) break
    if (lineIndent === indent && /^\s*-\s/u.test(line)) break
    end += 1
  }
  lines.splice(start, end - start)
  // An `- insert:` header left with no rows under it would be an orphan.
  for (let index = start - 1; index >= 0; index -= 1) {
    if (lines[index].trim() === '') continue
    if (/^\s*- insert:\s*$/u.test(lines[index])) {
      const next = lines.slice(index + 1).find(line => line.trim() !== '')
      if (next === undefined || !/^\s{4,}-\s/u.test(next)) lines.splice(index, 1)
    }
    break
  }
  writeFileSync(file, lines.join('\n'), 'utf8')
}

// ─── skills ───────────────────────────────────────────────────────────────────

/** Plugin package roots that carry skills, with their live enablement. */
function packageSkillRoots(ctx) {
  const roots = []
  for (const root of pluginPackageRoots(ctx)) {
    for (const candidate of [join(root.dir, 'skills'), join(root.dir, 'assets', 'skills')]) {
      if (existsSync(candidate)) roots.push({ dir: candidate, packageName: root.packageName, disabled: root.disabled })
    }
  }
  const bundled = process.env.DSH_BUNDLED_SKILL_DIR
  if (typeof bundled === 'string' && bundled.trim() !== '' && existsSync(bundled)) {
    roots.push({ dir: bundled, packageName: '(dsh installation)', disabled: false })
  }
  return roots
}

/** Minimal frontmatter read for display only; DSH's registry stays the truth. */
function readSkillHead(file) {
  let text
  try { text = readFileSync(file, 'utf8') } catch { return null }
  const match = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(text)
  if (match === null) return null
  const out = {}
  for (const line of match[1].split(/\r?\n/u)) {
    const pair = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/u.exec(line.trim())
    if (pair === null) continue
    const key = pair[1]
    if (key !== 'name' && key !== 'description' && key !== 'whenToUse') continue
    out[key] = pair[2].replace(/^['"]|['"]$/gu, '').trim()
  }
  return out
}

/**
 * Filesystem truth: depth-1 `SKILL.md` bundles and flat `<name>.md` files under
 * every root DSH scans. `ctx.skills` at the root only answers for the providers
 * mounted at the root — DSH mounts its filesystem provider per preset — so
 * preset-visible and plugin-carried skills come from this scan.
 *
 * Each item keeps the discovered path (`located`, what a move must use), the
 * real path (`path`, what a preview opens), and its owning root (`home`), so a
 * switch can park it under `<home>/.disabled/<entry>` and restore it exactly.
 */
function discoverSkills(ctx) {
  const found = []
  const scan = (directory, info) => {
    let entries
    try { entries = readdirSync(directory, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const located = join(directory, entry.name)
      // Classify through the target: a skill may be a symlink or junction (a
      // link's dirent type is not a directory's), and DSH's own provider
      // follows links too.
      const isDirectory = entry.isDirectory() || (entry.isSymbolicLink() && followsToDirectory(located))
      if (isDirectory) {
        if (!existsSync(join(located, 'SKILL.md'))) continue
        found.push({
          ...info, entry: entry.name, kind: 'directory',
          name: entry.name, located, directory: located, path: toReal(join(located, 'SKILL.md')),
          home: directory, linked: toReal(located) !== resolvePath(located),
        })
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        found.push({
          ...info, entry: entry.name, kind: 'file',
          name: entry.name.slice(0, -3), located, directory: located, path: toReal(located),
          home: directory, linked: false,
        })
      }
    }
  }
  for (const root of userSkillRoots()) {
    if (!existsSync(root)) continue
    scan(root, { origin: 'manual', ownerPackage: null, hidden: false })
    // A parked skill sits one level deeper: out of reach of DSH's own scan.
    scan(join(root, HIDDEN_DIR), { origin: 'manual', ownerPackage: null, hidden: true })
  }
  for (const root of packageSkillRoots(ctx)) {
    scan(root.dir, { origin: 'plugin', ownerPackage: root.packageName, hidden: false, rootDisabled: root.disabled })
  }
  for (const item of found) {
    const head = readSkillHead(item.path)
    // A directory bundle's catalog name comes from its frontmatter; a flat file
    // is named by its filename, and its entry name must stay put.
    if (item.kind === 'directory' && typeof head?.name === 'string' && head.name !== '') item.name = head.name
    item.description = head?.description ?? ''
    item.whenToUse = head?.whenToUse
  }
  return found
}

function toReal(path) {
  try { return realpathSync(path) } catch { return path }
}

/** Whether a path leads to a directory, following a link to its target. */
function followsToDirectory(path) {
  try { return statSync(path).isDirectory() } catch { return false }
}

/** The user-owned root a path sits under, if any. */
function nearestUserRoot(path) {
  return userSkillRoots().find(root => insideDirectory(path, root))
}

async function buildSkills(ctx) {
  const catalog = new Map()
  let complete = true
  const seen = new Set()
  for (const cwd of [process.cwd(), dshHome()]) {
    const key = resolvePath(cwd).toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    try {
      const snapshot = await ctx.skills.snapshot({ cwd })
      if (snapshot.complete === false) complete = false
      for (const summary of snapshot.skills ?? []) if (!catalog.has(summary.name)) catalog.set(summary.name, summary)
    } catch { complete = false }
  }
  const roots = pluginPackageRoots(ctx)
  const skills = new Map()

  for (const item of discoverSkills(ctx)) {
    const known = catalog.get(item.name)
    const owner = ownerOf(roots, item.located)
    skills.set(item.name, {
      name: item.name,
      description: item.description || known?.description || '',
      whenToUse: item.whenToUse ?? known?.whenToUse,
      provider: known?.provider ?? null,
      source: known?.source ?? (item.origin === 'manual' ? 'filesystem' : 'bundled'),
      path: item.path,
      directory: item.kind === 'directory' ? item.located : dirname(item.located),
      located: item.located,
      entry: item.entry,
      home: item.home,
      kind: item.kind,
      modelInvocable: known === undefined ? true : known.invocation?.modelInvocable !== false,
      userInvocable: known === undefined ? true : known.invocation?.userInvocable !== false,
      origin: item.origin,
      ownerPackage: item.ownerPackage ?? owner?.packageName ?? null,
      parked: item.hidden === true,
      linked: item.linked,
      // A user skill can be deleted; a plugin's or the installation's cannot —
      // it leaves when its plugin does.
      removable: item.origin === 'manual',
      disabled: item.hidden === true || item.rootDisabled === true,
      listed: known !== undefined,
    })
  }

  // A catalog entry with no file behind it: a plugin registered it in memory.
  // It follows that plugin alone, so it is shown without any control.
  for (const [name, summary] of catalog) {
    if (skills.has(name)) continue
    const directory = summary.resourceBase?.kind === 'directory' ? summary.resourceBase.path : undefined
    const owner = ownerOf(roots, directory)
    skills.set(name, {
      name,
      description: summary.description,
      whenToUse: summary.whenToUse,
      provider: summary.provider,
      source: summary.source,
      path: summary.path,
      directory,
      located: directory ?? summary.path,
      entry: null,
      home: null,
      kind: 'inline',
      modelInvocable: summary.invocation?.modelInvocable !== false,
      userInvocable: summary.invocation?.userInvocable !== false,
      origin: 'plugin',
      ownerPackage: owner?.packageName ?? (summary.provider === 'runtime' ? '(in-process)' : summary.provider),
      parked: false,
      linked: false,
      removable: false,
      disabled: false,
      listed: true,
    })
  }

  const list = [...skills.values()].sort((a, b) => a.name.localeCompare(b.name))
  return {
    available: list.length > 0 || complete,
    complete,
    skills: list,
    roots: [...userSkillRoots(), ...packageSkillRoots(ctx).map(root => root.dir)],
  }
}

// ─── prompts ──────────────────────────────────────────────────────────────────

const PROMPT_USER_FILE = 'AGENTS.md'
const PROMPT_CANDIDATES = ['AGENTS.md', 'CLAUDE.md']
const PROMPT_LOCAL_CANDIDATES = ['AGENTS.local.md', 'CLAUDE.local.md']
const PROJECT_ROOT_MARKERS = ['.git']

/** Where DSH keeps its own home directory, and how to show it to a person. */
function dshHomeDisplay() {
  return process.env.DSH_HOME?.trim() ? '$DSH_HOME' : '~/.dsh'
}

/** The shared agents directory, if the user redirected it. */
function agentsHome() {
  const configured = process.env.DSH_AGENTS_HOME?.trim()
  if (configured) return configured
  return join(homedir(), '.agents')
}

function agentsHomeDisplay() {
  return process.env.DSH_AGENTS_HOME?.trim() ? '$DSH_AGENTS_HOME' : '~/.agents'
}

/** Compare two paths the way the platform does. */
function samePath(left, right) {
  return normalizePath(left) === normalizePath(right)
}

function normalizePath(path) {
  const resolved = resolvePath(path)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function fileSize(path) {
  try { return statSync(path).size } catch { return 0 }
}

/** The project root: the closest ancestor that carries a project marker. */
function findProjectRoot(cwd) {
  const start = resolvePath(cwd)
  let current = start
  while (true) {
    for (const marker of PROJECT_ROOT_MARKERS) {
      if (existsSync(join(current, marker))) return current
    }
    const parent = dirname(current)
    if (parent === current) return start
    current = parent
  }
}

/** Every folder from the project root down to the working directory. */
function ancestorChain(root, cwd) {
  const chain = []
  let current = resolvePath(cwd)
  const stop = resolvePath(root)
  while (true) {
    chain.push(current)
    if (samePath(current, stop)) break
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }
  return chain.reverse()
}

/** The folder the running session works in; the host's own cwd is the fallback. */
function resolvePromptCwd(ctx) {
  try {
    const sessions = ctx.get('sessions')
    const list = typeof sessions?.list === 'function' ? sessions.list() : []
    let found = undefined
    for (const session of list ?? []) {
      const cwd = session?.header?.cwd
      if (typeof cwd === 'string' && cwd !== '' && isAbsolute(cwd)) found = cwd
    }
    if (found !== undefined) return resolvePath(found)
  } catch { /* the session store is optional on this host */ }
  return process.cwd()
}

function promptDocumentRoots() {
  return [
    { scope: 'user-global', home: dshHome(), display: dshHomeDisplay() },
    { scope: 'agents-global', home: agentsHome(), display: agentsHomeDisplay() },
  ]
}

/**
 * The instruction files DSH reads, the folders that hold them, and where the
 * project chain starts.
 *
 * The discovery mirrors what the agent-instructions plugin does at runtime:
 * two user-global roots (the DSH home and the shared agents home) each with a
 * single AGENTS.md, plus every folder from the project root down to the
 * working directory, where AGENTS.md, CLAUDE.md and their local variants are
 * picked up.
 */
function discoverPromptDocuments(ctx, cwd) {
  const work = resolvePath(cwd ?? resolvePromptCwd(ctx))
  const projectRoot = findProjectRoot(work)
  const chain = ancestorChain(projectRoot, work)
  const documents = []
  const folders = []
  const seen = new Set()
  const addFolder = (path, display, kind) => {
    const key = normalizePath(path)
    if (seen.has(key)) return
    seen.add(key)
    folders.push({ path: resolvePath(path), display, kind })
  }
  for (const root of promptDocumentRoots()) {
    addFolder(root.home, root.display, 'root')
    const file = join(root.home, PROMPT_USER_FILE)
    if (!existsSync(file)) continue
    documents.push({
      path: file,
      displayPath: root.display + '/' + PROMPT_USER_FILE,
      directory: root.home,
      directoryDisplay: root.display,
      scope: root.scope,
      size: fileSize(file),
    })
  }
  for (const dir of chain) {
    const label = relative(projectRoot, dir)
    const dirDisplay = label === '' ? '.' : label
    addFolder(dir, dirDisplay, 'project')
    for (const candidate of [...PROMPT_CANDIDATES, ...PROMPT_LOCAL_CANDIDATES]) {
      const file = join(dir, candidate)
      if (!existsSync(file)) continue
      documents.push({
        path: file,
        displayPath: relative(projectRoot, file),
        directory: dir,
        directoryDisplay: dirDisplay,
        scope: 'project',
        size: fileSize(file),
      })
    }
  }
  return { documents, folders, projectRoot, cwd: work, chain }
}

/**
 * Every path this panel may write to: the files DSH reads today plus the ones
 * it would read once they exist, so a new AGENTS.md can be created in place.
 */
function allowedPromptPaths(ctx, cwd) {
  const found = discoverPromptDocuments(ctx, cwd)
  const allowed = new Set()
  for (const doc of found.documents) allowed.add(normalizePath(doc.path))
  for (const root of promptDocumentRoots()) allowed.add(normalizePath(join(root.home, PROMPT_USER_FILE)))
  for (const dir of found.chain) {
    for (const candidate of [...PROMPT_CANDIDATES, ...PROMPT_LOCAL_CANDIDATES]) {
      allowed.add(normalizePath(join(dir, candidate)))
    }
  }
  return allowed
}

/** The prompt sections the running system-prompt service assembles. */
async function systemPromptSections(ctx) {
  const service = ctx.get('systemPrompt')
  if (service === undefined) return { sections: [], contexts: [], available: false }
  try {
    if (typeof service.assemble === 'function') {
      const assembly = await service.assemble({})
      const sections = (assembly?.sections ?? []).map(entry => ({
        name: String(entry?.name ?? ''),
        text: typeof entry?.text === 'function' ? '' : String(entry?.text ?? ''),
      }))
      const contexts = (assembly?.contexts ?? []).map(entry => ({
        name: String(entry?.name ?? ''),
        text: typeof entry?.text === 'function' ? '' : String(entry?.text ?? ''),
      }))
      return { sections, contexts, available: true }
    }
  } catch { /* fall back to the layer view below */ }
  try {
    const entries = service.layers?.global?.sections?.entries?.() ?? []
    const sections = [...entries].map(pair => ({
      name: String(pair?.[0] ?? ''),
      text: typeof pair?.[1]?.text === 'function' ? '' : String(pair?.[1]?.text ?? ''),
    }))
    return { sections, contexts: [], available: true }
  } catch { return { sections: [], contexts: [], available: false } }
}

/** The persona prefix and suffix, read from the system-prompt row's config. */
function readPersona(ctx) {
  try {
    const found = readConfigById(ctx, 'system-prompt')
    const merged = { ...(found.inherited ?? {}), ...(found.config ?? {}) }
    return {
      prefix: String(merged.personaPrefix ?? ''),
      suffix: String(merged.personaSuffix ?? ''),
      editable: true,
      moduleName: found.moduleName,
    }
  } catch {
    return { prefix: '', suffix: '', editable: false, moduleName: '' }
  }
}

/** Everything the prompt panel shows, computed from the running host. */
async function buildPrompts(ctx) {
  const cwd = resolvePromptCwd(ctx)
  const found = discoverPromptDocuments(ctx, cwd)
  const prompt = await systemPromptSections(ctx)
  return {
    cwd: found.cwd,
    projectRoot: found.projectRoot,
    folders: found.folders,
    documents: found.documents,
    sections: prompt.sections,
    contexts: prompt.contexts,
    available: prompt.available,
    persona: readPersona(ctx),
  }
}

/** Read one instruction file the panel is allowed to touch. */
async function readPromptDocument(ctx, payload) {
  const path = String(payload?.path ?? '')
  if (path === '') throw new Error('缺少提示词文件路径。')
  const allowed = allowedPromptPaths(ctx, resolvePromptCwd(ctx))
  if (!allowed.has(normalizePath(path))) throw new Error('这个路径不在 DSH 读取的提示词文件里。')
  if (!existsSync(path)) throw new Error('文件不存在：' + path)
  const found = discoverPromptDocuments(ctx, resolvePromptCwd(ctx))
  const doc = found.documents.find(item => samePath(item.path, path))
  return {
    path: resolvePath(path),
    displayPath: doc?.displayPath ?? resolvePath(path),
    content: readFileSync(path, 'utf8'),
  }
}

/** Write one instruction file the panel is allowed to touch. */
async function writePromptDocument(ctx, payload) {
  const path = String(payload?.path ?? '')
  const content = String(payload?.content ?? '')
  if (path === '') throw new Error('缺少提示词文件路径。')
  const allowed = allowedPromptPaths(ctx, resolvePromptCwd(ctx))
  if (!allowed.has(normalizePath(path))) throw new Error('这个路径不在 DSH 读取的提示词文件里。')
  const target = resolvePath(path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content, 'utf8')
  return { ok: true, path: target, bytes: Buffer.byteLength(content, 'utf8') }
}

/** Open a folder in the system file manager, without selecting a file. */
function openFolder(path) {
  const target = resolvePath(path)
  // Same rule as the other two openers: an offline run must not leave windows
  // on the person's desktop. The answer the page reads is unchanged.
  if (process.env.RP_NO_REVEAL === '1') return
  const [command, args] = process.platform === 'darwin'
    ? ['open', [target]]
    : process.platform === 'win32'
      ? ['explorer.exe', [target]]
      : ['xdg-open', [target]]
  const child = spawn(command, args, { detached: true, stdio: 'ignore' })
  child.unref()
}

/** Open the folder that holds one instruction file. */
function revealPromptFolder(ctx, payload) {
  const path = String(payload?.path ?? '')
  if (path === '') throw new Error('缺少提示词文件路径。')
  const target = resolvePath(path)
  let folder = dirname(target)
  try { if (existsSync(target) && statSync(target).isDirectory()) folder = target } catch { /* keep the parent */ }
  openFolder(folder)
  return { ok: true, notice: 'folder-opened', path: folder }
}
// ─── presets ──────────────────────────────────────────────────────────────────

async function buildPresets(ctx) {
  const registry = ctx.get('agentPresets')
  const file = profilePatchPath(ctx)
  const empty = { available: false, presets: [], patchPath: file }
  if (registry === undefined) return empty
  let inventory = []
  try { inventory = await registry.compositionInventory() } catch { return { ...empty, error: '读取会话模式清单失败。' } }
  const definitions = new Map()
  try { for (const preset of await registry.list()) definitions.set(preset.id, preset) } catch { /* roster unreadable */ }
  let patchText = null
  if (file !== null) { try { patchText = readFileSync(file, 'utf8') } catch { patchText = null } }
  return {
    available: true,
    patchPath: file,
    presets: inventory.map(preset => {
      const definition = definitions.get(preset.id)
      // Only a declaration the user's own patch carries is editable; a preset a
      // bundle inserted is that bundle's business, and DSH's four are read-only.
      const editable = preset.name !== undefined && preset.name !== null
        && typeof patchText === 'string' && patchText.includes(`id: ${preset.id}`)
      return {
        id: preset.id,
        name: preset.name ?? null,
        description: preset.description ?? definition?.description ?? null,
        isDefault: preset.isDefault === true,
        broken: preset.broken ?? definition?.broken ?? null,
        builtIn: preset.name === undefined || preset.name === null,
        editable,
        rows: (preset.rows ?? []).map(row => {
          // The live Loader entry for this row, when one exists: its resolved
          // config is what the inline YAML editor starts from.
          const entry = row.entryId === undefined
            ? undefined
            : [...ctx.loader.entries()].find(item => item.id === row.entryId)
          const config = entry?.options?.config ?? row.config ?? null
          return {
            entryId: row.entryId,
            moduleName: row.moduleName,
            title: shortModuleName(row.moduleName) ?? row.moduleName,
            meta: metaFor(ctx, row.moduleName),
            enabled: row.enabled === true,
            conditional: row.enabled === 'conditional',
            condition: row.condition ?? null,
            fiberPhase: row.fiberState === undefined ? null : fiberPhaseOf({ fiber: { state: row.fiberState } }),
            // The config the row runs with, as it would sit under `config:`;
            // null when the row declares none.
            configYaml: config === null || config === undefined
              ? ''
              : Object.entries(config)
                .map(([key, value]) => typeof value === 'string' ? `${key}: ${JSON.stringify(value)}` : `${key}: ${JSON.stringify(value)}`)
                .join('\n'),
          }
        }),
      }
    }),
  }
}

/**
 * Remove or flip one row of a custom preset's `plugins:` list, keeping every
 * other byte of the profile patch. Ambiguity is refused, never guessed.
 */
function editPresetRow(text, presetId, moduleName, change) {
  if (moduleName === '') throw new Error('缺少插件模块名。')
  const lines = text.split(/\r?\n/u)
  const presetStart = findPresetRow(lines, presetId)
  if (presetStart === -1) throw new Error(`profile 配置里找不到自定义会话模式 "${presetId}" 的声明。`)
  const pluginsLine = findKeyWithin(lines, presetStart, 'plugins:')
  if (pluginsLine === -1) throw new Error('这个会话模式的声明里没有 plugins 列表。')
  const keyIndent = (lines[pluginsLine].match(/^\s*/u)?.[0] ?? '').length
  const itemIndent = keyIndent + 2
  const start = findItemBlock(lines, pluginsLine + 1, listEndFrom(lines, pluginsLine + 1, itemIndent), itemIndent, moduleName)
  if (start === -1) throw new Error(`这个会话模式里没有 "${moduleName}"。`)
  const end = blockEndFrom(lines, start, itemIndent)
  if (change.kind === 'remove') {
    lines.splice(start, end - start)
    return lines.join('\n')
  }
  const value = `${' '.repeat(itemIndent + 2)}disabled: ${change.enabled ? 'false' : 'true'}`
  for (let index = start; index < end; index += 1) {
    if (/^\s+disabled:\s/u.test(lines[index])) {
      lines[index] = value
      return lines.join('\n')
    }
  }
  lines.splice(end, 0, value)
  return lines.join('\n')
}

/**
 * An item block whose own `name:` field matches the module. Items look like
 *   - id: persona
 *     name: '@deepseek-ai/dsh-persona'
 * so only fields one indent deeper are compared: a name nested inside a group
 * row is deliberately not matched, because editing it there would remove or
 * gate the whole group instead of one member.
 */
function findItemBlock(lines, from, until, itemIndent, moduleName) {
  const escaped = moduleName.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const namePattern = new RegExp(`^\\s*name:\\s*['"]?${escaped}['"]?\\s*$`, 'u')
  const fieldIndent = itemIndent + 2
  let found = -1
  for (let index = from; index < until; index += 1) {
    const line = lines[index]
    if (line.trim() === '') continue
    const indent = (line.match(/^\s*/u)?.[0] ?? '').length
    if (indent !== itemIndent || !/^\s*-\s/u.test(line)) continue
    const ownFields = lines
      .slice(index + 1, blockEndFrom(lines, index, itemIndent))
      .filter(candidate => (candidate.match(/^\s*/u)?.[0] ?? '').length === fieldIndent)
    if (ownFields.some(candidate => namePattern.test(candidate))) {
      if (found !== -1) throw new Error(`"${moduleName}" 在这个会话模式里出现多次，无法安全修改。`)
      found = index
    }
  }
  return found
}

function findPresetRow(lines, presetId) {
  const escaped = presetId.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const headerPattern = /^\s*- id:\s*[A-Za-z0-9_.-]+\s*$/u
  const modulePattern = new RegExp(`^\\s+name:\\s*['"]?${PRESET_MODULE.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}['"]?\\s*$`, 'mu')
  const idPattern = new RegExp(`^\\s+id:\\s*['"]?${escaped}['"]?\\s*$`, 'mu')
  for (let index = 0; index < lines.length; index += 1) {
    if (!headerPattern.test(lines[index])) continue
    const indent = (lines[index].match(/^\s*/u)?.[0] ?? '').length
    const block = lines.slice(index, blockEndFrom(lines, index, indent)).join('\n')
    if (modulePattern.test(block) && idPattern.test(block)) return index
  }
  return -1
}

function findKeyWithin(lines, from, key) {
  const header = (lines[from].match(/^\s*/u)?.[0] ?? '').length
  const pattern = new RegExp(`^\\s+${key.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}\\s*$`, 'u')
  for (let index = from + 1; index < lines.length; index += 1) {
    const line = lines[index]
    if (line.trim() === '') continue
    const indent = (line.match(/^\s*/u)?.[0] ?? '').length
    if (indent <= header) return -1
    if (pattern.test(line)) return index
  }
  return -1
}

function listEndFrom(lines, from, indent) {
  let index = from
  while (index < lines.length) {
    const line = lines[index]
    if (line.trim() === '') { index += 1; continue }
    if ((line.match(/^\s*/u)?.[0] ?? '').length < indent) break
    index += 1
  }
  return index
}

function blockEndFrom(lines, start, indent) {
  let index = start + 1
  while (index < lines.length) {
    const line = lines[index]
    if (line.trim() === '') { index += 1; continue }
    const lineIndent = (line.match(/^\s*/u)?.[0] ?? '').length
    if (lineIndent < indent) break
    if (lineIndent === indent && /^\s*-\s/u.test(line)) break
    index += 1
  }
  return index
}

// ─── actions ──────────────────────────────────────────────────────────────────

/**
 * Replace one preset row's inline `config:` block with edited YAML.
 *
 * A preset row carries its configuration in the composition that declares it,
 * so this rewrites that block in place and leaves every other byte alone. The
 * text is validated before the file is touched: an unparseable block would make
 * DSH refuse the whole composition, which is a much worse failure than a refused
 * save.
 */
export function writePresetRowConfigFile(text, presetId, moduleName, yamlText) {
  const lines = text.split('\n')
  const header = findPresetRow(lines, presetId)
  if (header === -1) throw new Error(`在 profile 配置里找不到会话模式 "${presetId}"。`)
  const headerIndent = (lines[header].match(/^\s*/u)?.[0] ?? '').length
  const end = blockEndFrom(lines, header, headerIndent)
  const block = lines.slice(header, end)
  // The rows list holds one `- name: <module>` item per plugin; its item indent
  // is one level deeper than the `plugins:` key.
  const pluginsKey = block.findIndex(line => /^\s*plugins:\s*$/u.test(line))
  if (pluginsKey === -1) throw new Error(`会话模式 "${presetId}" 没有 plugins 清单。`)
  const listIndent = (block[pluginsKey].match(/^\s*/u)?.[0] ?? '').length + 2
  const itemIndex = findItemBlock(block, pluginsKey, block.length, listIndent, moduleName)
  if (itemIndex === -1) throw new Error(`在会话模式 "${presetId}" 里找不到插件 "${moduleName}"。`)
  const itemIndent = (block[itemIndex].match(/^\s*/u)?.[0] ?? '').length
  const itemEnd = blockEndFrom(block, itemIndex, itemIndent)

  const body = String(yamlText ?? '').replace(/\r\n/gu, '\n').replace(/\s+$/u, '')
  let rendered = []
  if (body !== '') {
    // Everything the person wrote is nested one level under `config:`, so an
    // indentation mistake cannot silently become a sibling key of the row.
    const fieldIndent = ' '.repeat(itemIndent + 2)
    const nested = body.split('\n').map(line => line.trim() === '' ? '' : `${fieldIndent}  ${line}`)
    rendered = [`${fieldIndent}config:`, ...nested]
  }

  const keyIndex = block.findIndex((line, index) => index > itemIndex && index < itemEnd && /^\s*config:\s*$/u.test(line))
  let nextBlock
  if (keyIndex === -1) {
    nextBlock = [...block.slice(0, itemEnd), ...rendered, ...block.slice(itemEnd)]
  } else {
    const keyIndent = (block[keyIndex].match(/^\s*/u)?.[0] ?? '').length
    const keyEnd = blockEndFrom(block, keyIndex, keyIndent)
    nextBlock = [...block.slice(0, keyIndex), ...rendered, ...block.slice(keyEnd)]
  }
  return [...lines.slice(0, header), ...nextBlock, ...lines.slice(end)].join('\n')
}

function writePresetRowConfig(ctx, presetId, moduleName, yamlText) {
  if (presetId === '' || moduleName === '') throw new Error('缺少会话模式或插件。')
  const file = profilePatchPath(ctx)
  if (file === null) throw new Error('找不到当前的 DSH profile 目录。')
  let text
  try { text = readFileSync(file, 'utf8') } catch { throw new Error(`读不到 profile 配置：${file}`) }
  const next = writePresetRowConfigFile(text, presetId, moduleName, yamlText)
  writeFileSync(file, next, 'utf8')
  // A composition change applies to sessions composed afterwards.
  markPending(`preset:${presetId}:${moduleName}`, PENDING_KINDS.reload, `会话模式 ${presetId}`)
  return { ok: true, presetId }
}

function normalizeServer(input) {
  const serverName = String(input?.serverName ?? '').trim()
  if (!SERVER_NAME_RE.test(serverName)) throw new Error('名称只能使用字母、数字、下划线和短横线，长度 1–32。')
  const transport = input?.transport === 'streamable-http' ? 'streamable-http' : 'stdio'
  const server = { serverName, transport, enabled: input?.enabled !== false }
  if (transport === 'stdio') {
    const command = String(input?.command ?? '').trim()
    if (command === '') throw new Error('stdio 方式必须填写命令。')
    server.command = command
    server.args = Array.isArray(input?.args)
      ? input.args.filter(x => typeof x === 'string')
      : String(input?.args ?? '').split(/\r?\n/u).map(part => part.trim()).filter(Boolean)
    if (typeof input?.cwd === 'string' && input.cwd.trim() !== '') server.cwd = input.cwd.trim()
    const env = input?.env
    if (env !== null && typeof env === 'object' && !Array.isArray(env)) {
      server.env = Object.fromEntries(Object.entries(env).filter(([, value]) => typeof value === 'string'))
    }
  } else {
    const url = String(input?.url ?? '').trim()
    if (!/^https?:\/\//u.test(url)) throw new Error('URL 必须以 http:// 或 https:// 开头。')
    server.url = url
    const headers = input?.headers
    if (headers !== null && typeof headers === 'object' && !Array.isArray(headers)) {
      server.headers = Object.fromEntries(Object.entries(headers).filter(([, value]) => typeof value === 'string'))
    }
  }
  return server
}

/** The last few lines of a package manager's output, ANSI stripped. */
function outputTail(output, lines = 20) {
  const text = typeof output === 'string' ? output : ''
  if (text === '') return null
  const plain = text.replace(/\u001b\[[0-9;]*m/gu, '').replace(/\r/gu, '')
  const kept = plain.split('\n').map(line => line.trimEnd()).filter(line => line !== '').slice(-lines)
  const joined = kept.join('\n')
  return joined.length > 4000 ? joined.slice(-4000) : joined
}

/**
 * Install a plugin through DSH's own manager, then prove it is listed.
 *
 * DSH answers an install with a ChangeResult whose `changed` is false when it
 * refused and restored the profile, so a caller that reads `changed` alone
 * calls a failure a success. This action keeps the reason, asks the manager
 * again for the bundle it named, and hands the browser one answer it can state
 * plainly: installed and listed, installed but not listed, or refused.
 */
async function installPlugin(ctx, payload) {
  const manager = ctx.get('pluginManager')
  if (typeof manager?.installBundle !== 'function') throw new Error('插件管理服务不可用。')
  const spec = String(payload?.spec ?? '').trim()
  if (spec === '') throw new Error('请填写要安装的插件。')
  if (spec.startsWith('-')) throw new Error('插件名不能以 - 开头。')
  const registry = typeof payload?.registry === 'string' && payload.registry.trim() !== '' ? payload.registry.trim() : undefined
  const approvedBuilds = Array.isArray(payload?.approvedBuilds)
    ? payload.approvedBuilds.filter(item => typeof item === 'string' && item.trim() !== '')
    : undefined
  const zh = payload?.locale === 'en' ? false : true
  const change = await manager.installBundle(spec, { enabled: true, requestId: randomUUID(), registry, approvedBuilds })
  const name = typeof change?.bundle === 'string' ? change.bundle : ''
  let bundle
  if (name !== '') {
    // The manager writes the profile first and reloads second, so its own
    // listing is read after that settles; a short poll covers the gap.
    const deadline = Date.now() + 5000
    for (;;) {
      bundle = (await listBundles(ctx)).find(item => item.name === name)
      if (bundle !== undefined || Date.now() >= deadline) break
      await new Promise(resolve => setTimeout(resolve, 150))
    }
  }
  const failed = change?.application === 'failed' || change?.application === 'cancelled'
  return {
    ok: failed !== true,
    changed: change?.changed === true,
    application: change?.application ?? null,
    stage: change?.stage ?? null,
    bundle: name === '' ? null : name,
    version: change?.version ?? null,
    target: change?.target ?? null,
    error: change?.error ?? null,
    pendingBuilds: Array.isArray(change?.pendingBuilds) ? change.pendingBuilds : null,
    failedAt: change?.failedAt ?? null,
    registries: Array.isArray(change?.registries) ? change.registries : null,
    output: outputTail(change?.packageResult?.output),
    listed: bundle !== undefined,
    bundleInfo: bundle === undefined ? null : {
      name: bundle.name,
      title: bundleDisplayTitle(bundle, zh),
      version: bundle.version ?? null,
      enabled: bundle.enabled === true,
      availability: bundle.availability ?? null,
      official: bundle.official === true,
      rows: (bundle.rows ?? []).map(row => ({
        rowId: row.rowId,
        moduleName: row.moduleName,
        entryId: row.entryId ?? null,
      })),
    },
  }
}

async function runAction(ctx, action, payload) {
  switch (action) {
    // Which surface hosts the MCP and skill panels: DSH's own plugin page
    // (default) or the home sidebar. Stored next to the other preferences so a
    // reinstall restores the user's choice.
    case 'ui.set': {
      const state = readState()
      const ui = { ...state.ui }
      const patch = payload !== null && typeof payload === 'object' ? payload : {}
      if (typeof patch.sidebarMcp === 'boolean') ui.sidebarMcp = patch.sidebarMcp
      if (typeof patch.sidebarSkills === 'boolean') ui.sidebarSkills = patch.sidebarSkills
      writeState({ ...state, ui })
      return { ok: true, ui }
    }

    case 'mcp.add': {
      const server = normalizeServer(payload)
      const next = [...readOwnServers().filter(x => serverKey(x) !== serverKey(server)), server]
      writeOwnServers(next)
      syncManagedBlock(ctx, next)
      return { ok: true, serverName: server.serverName }
    }

    case 'mcp.update': {
      const rowId = String(payload?.rowId ?? '')
      const servers = readOwnServers()
      const index = servers.findIndex(server => ownRowId(server) === rowId)
      if (index === -1) throw new Error('只能编辑 Real Plugin 添加的 MCP 服务器；其它行请在 profile 配置里改。')
      const server = { ...normalizeServer(payload), rowId }
      const next = [...servers]
      next[index] = server
      writeOwnServers(next)
      syncManagedBlock(ctx, next)
      return { ok: true, serverName: server.serverName }
    }

    case 'mcp.remove': {
      const rowId = String(payload?.rowId ?? '')
      if (rowId.startsWith('real-plugin-mcp-')) {
        const next = readOwnServers().filter(server => ownRowId(server) !== rowId)
        writeOwnServers(next)
        syncManagedBlock(ctx, next)
        return { ok: true }
      }
      // Someone else's row: touch just that block of the user's own patch.
      const entry = [...ctx.loader.entries()].find(item => item.options?.name === MCP_MODULE && item.options?.id === rowId)
      if (entry === undefined) throw new Error(`找不到 MCP row "${rowId}"。`)
      if (JSON.stringify(entry.options?.config ?? {}).includes('__jsExpr')) {
        throw new Error('这个 MCP row 带有动态配置（!!js），请手动在 profile 配置里删除。')
      }
      removePatchRow(ctx, rowId)
      return { ok: true }
    }

    case 'mcp.enable': {
      const rowId = String(payload?.rowId ?? '')
      const enabled = payload?.enabled === true
      const servers = readOwnServers()
      const index = servers.findIndex(server => ownRowId(server) === rowId)
      if (index !== -1) {
        servers[index] = { ...servers[index], enabled }
        writeOwnServers(servers)
        syncManagedBlock(ctx, servers)
        return { ok: true }
      }
      const manager = ctx.get('pluginManager')
      if (manager === undefined) throw new Error('插件管理服务不可用。')
      let entryId = null
      for (const entry of ctx.loader.entries()) {
        if (entry.options?.name === MCP_MODULE && entry.options?.id === rowId) entryId = entry.id
      }
      if (entryId === null) throw new Error(`找不到 MCP row "${rowId}"。`)
      return { ok: true, result: await manager.setPluginEnabled(entryId, enabled) }
    }

    case 'tool.enable': {
      const toolName = String(payload?.name ?? '')
      if (toolName === '') throw new Error('缺少工具名。')
      const state = readState()
      const set = new Set(state.disabledTools)
      if (payload?.enabled === true) set.delete(toolName)
      else set.add(toolName)
      writeState({ ...state, disabledTools: [...set] })
      return { ok: true }
    }

    case 'skill.enable': {
      const skillName = String(payload?.name ?? '')
      if (skillName === '') throw new Error('缺少技能名。')
      const info = (await buildSkills(ctx)).skills.find(skill => skill.name === skillName)
      if (info === undefined) throw new Error(`找不到技能 "${skillName}"。`)
      if (info.origin !== 'manual') throw new Error('插件自带的技能跟随其插件启停，这里不单独控制。')
      if (info.entry === null || nearestUserRoot(info.located) === undefined) {
        throw new Error('这个技能不在用户技能目录里，无法移动停用。')
      }
      const enabled = payload?.enabled === true
      const home = nearestUserRoot(info.located)
      // Both directions restore the same name the item was discovered under:
      // a directory bundle's folder name, or a flat file's own filename.
      const entryName = basename(info.located)
      if (enabled) {
        if (!info.parked) return { ok: true }
        moveWithin(info.located, join(home, entryName), home)
      } else {
        moveWithin(info.located, join(home, HIDDEN_DIR, entryName), home)
      }
      return { ok: true }
    }

    case 'skill.remove': {
      const skillName = String(payload?.name ?? '')
      const info = (await buildSkills(ctx)).skills.find(skill => skill.name === skillName)
      if (info === undefined) throw new Error(`找不到技能 "${skillName}"。`)
      if (info.origin !== 'manual' || info.removable !== true) {
        throw new Error('只允许删除用户或项目技能目录里的技能。')
      }
      // A linked skill's folder lives elsewhere (a library, a repo checkout):
      // deleting the directory would reach through the link to it, so a link
      // is unlinked instead — and only that.
      const home = nearestUserRoot(info.located)
      if (home === undefined) throw new Error('技能不在可删除的用户目录里。')
      if (info.linked) {
        try { rmSync(info.located, { force: true }) } catch {
          throw new Error(`这是一个链接技能，请手动删除链接：${info.located}`)
        }
        return { ok: true, unlinked: true }
      }
      rmSync(info.located, { recursive: true, force: true })
      // A parked twin left behind by a prior switch, if any.
      const parked = join(home, HIDDEN_DIR, info.entry)
      if (existsSync(parked)) rmSync(parked, { recursive: true, force: true })
      return { ok: true }
    }

    case 'skill.reveal': {
      // No path argument: the panel offers one button that opens the skill
      // library itself, so the Host decides which folder that is.
      const root = userSkillRoots()[0]
      const path = String(payload?.path ?? root ?? '')
      if (path === '') throw new Error('技能目录还不存在，先添加一个技能。')
      // A plugin-shipped skill lives wherever its package was installed — inside
      // app.asar, or in a temp folder the plugin extracts on demand. Neither is
      // a folder the user owns, and opening it opens the wrong place (or the
      // Documents known folder when the path is unreadable), so refuse instead.
      const home = nearestUserRoot(path)
      if (home === undefined) throw new Error(`插件自带的技能不在用户技能目录里，请到它的宿主插件处查看。`)
      if (!existsSync(path)) throw new Error(`目录不存在：${path}`)
      // A linked skill's real files live at the link's target, so that is the
      // folder to open: opening the link itself shows the user's own skills root
      // rather than the place the skill actually lives.
      const real = toReal(path)
      revealInFileManager(real)
      return { ok: true, path: real }
    }

    case 'config.save': {
      return await writeConfig(ctx, payload)
    }

    case 'prompt.read': {
      return await readPromptDocument(ctx, payload)
    }

    case 'prompt.save': {
      return await writePromptDocument(ctx, payload)
    }

    case 'prompt.reveal': {
      return revealPromptFolder(ctx, payload)
    }

    case 'prompt.persona': {
      const found = readConfigById(ctx, 'system-prompt')
      const merged = { ...(found.inherited ?? {}), ...(found.config ?? {}) }
      const prefix = payload?.prefix === undefined ? merged.personaPrefix : String(payload.prefix)
      const suffix = payload?.suffix === undefined ? merged.personaSuffix : String(payload.suffix)
      const next = { ...merged, personaPrefix: prefix, personaSuffix: suffix }
      await writeConfig(ctx, { rowId: 'system-prompt', config: next })
      return { ok: true, prefix, suffix }
    }

    case 'components.resetDefaults': {
      return await resetComponentDefaults(ctx)
    }

    // The system tab's row switch: same channel DSH's own page uses, plus the
    // pending record the banner counts.
    case 'row.enable': {
      const rowId = String(payload?.rowId ?? '')
      const enabled = payload?.enabled === true
      if (rowId === '') throw new Error('缺少组件行 id。')
      const manager = ctx.get('pluginManager')
      if (typeof manager?.setPluginEnabled !== 'function') throw new Error('插件管理服务不可用。')
      const entry = [...ctx.loader.entries()].find(item => item.options?.id === rowId)
      if (entry === undefined) throw new Error(`找不到组件 "${rowId}"。`)
      const result = await manager.setPluginEnabled(entry.id, enabled)
      if (result?.ok === false) throw new Error(String(result?.error?.message ?? '切换失败。'))
      const change = result?.value ?? result
      if (change?.application === 'restart-required') markPending(`row:${rowId}`, PENDING_KINDS.restart, rowId)
      else clearPending(`row:${rowId}`)
      return { ok: true, application: change?.application }
    }

    // DSH's own install path, wrapped so the panel can tell an installation
    // that landed from one the manager rolled back: a refused install answers
    // `changed: false` and `application: 'failed'`, which is indistinguishable
    // from "nothing to do" to a caller that reads the change flag alone.
    case 'plugin.install': {
      return await installPlugin(ctx, payload)
    }

    // Community update: uninstall the old spec, install the new one. The
    // manager's install-state events carry the download/apply progress.
    case 'updates.apply': {
      return await applyUpdate(ctx, payload)
    }

    // Every plugin that is behind, one after another. Sequential by contract:
    // two updates at once would race on the profile manifest, the lock file and
    // the same pnpm runs.
    case 'updates.applyAll': {
      return await applyAllUpdates(ctx, payload)
    }

    // Open a plugin's own page in the system browser. The desktop shell
    // sandboxes the page, so a plain anchor cannot leave it; the Host can.
    case 'link.open': {
      const url = String(payload?.url ?? '').trim()
      if (!/^https?:\/\//iu.test(url)) throw new Error('只能打开 http 或 https 链接。')
      openInBrowser(url)
      return { ok: true, url }
    }

    case 'pending.clear': {
      const key = String(payload?.key ?? '')
      if (key === '') writePending([])
      else clearPending(key)
      return { ok: true }
    }

    // A preset row's configuration is declared inline in its composition, so the
    // panel edits that YAML block directly and lets DSH's own loader validate it
    // on the next compose.
    case 'preset.row.config': {
      const presetId = String(payload?.presetId ?? '')
      const moduleName = String(payload?.moduleName ?? '')
      const text = String(payload?.yaml ?? '')
      return writePresetRowConfig(ctx, presetId, moduleName, text)
    }

    case 'preset.row.remove':
    case 'preset.row.enable': {
      const presetId = String(payload?.presetId ?? '')
      const moduleName = String(payload?.moduleName ?? '')
      if (presetId === '' || moduleName === '') throw new Error('缺少会话模式或插件。')
      const registry = ctx.get('agentPresets')
      if (registry === undefined) throw new Error('会话模式服务不可用。')
      const preset = (await registry.list()).find(item => item.id === presetId)
      if (preset === undefined) throw new Error(`找不到会话模式 "${presetId}"。`)
      if (preset.name === undefined) throw new Error('DSH 自带的会话模式只读；要改它请在自己的 bundle 或 profile 配置里声明覆盖。')
      const file = profilePatchPath(ctx)
      if (file === null) throw new Error('找不到当前的 DSH profile 目录。')
      let text = null
      try { text = readFileSync(file, 'utf8') } catch { /* handled below */ }
      if (text === null) throw new Error(`读不到 profile 配置：${file}`)
      const change = action === 'preset.row.remove'
        ? { kind: 'remove' }
        : { kind: 'enable', enabled: payload?.enabled === true }
      const next = editPresetRow(text, presetId, moduleName, change)
      // A failed write leaves the file untouched; a successful one recomposes
      // through DSH's own watcher, and new sessions pick up the new revision.
      writeFileSync(file, next, 'utf8')
      // Sessions already composed keep the revision they mounted, so this is
      // visible in new sessions only — say so rather than claiming it is live.
      markPending(`preset:${presetId}:${moduleName}`, PENDING_KINDS.reload, `会话模式 ${presetId}`)
      return { ok: true, presetId }
    }

    default:
      throw new Error(`未知操作：${String(action)}`)
  }
}

/** One rename, refusing to overwrite, kept inside its own root. */
function moveWithin(from, to, home) {
  if (from === to) return
  if (existsSync(to)) throw new Error(`目标已存在：${to}`)
  if (home !== undefined && !insideDirectory(to, home)) throw new Error('移动目标越出了技能目录，已放弃。')
  mkdirSync(dirname(to), { recursive: true })
  renameSync(from, to)
}

/**
 * Open or reveal a folder in the user's file manager.
 *
 * Windows, and the exact shape Explorer needs: `explorer.exe` is not a console
 * program — it hands its whole command line to the shell. So the element must
 * contain BOTH halves of the switch (`/select,` and the folder) as one string,
 * and the quotes around the folder must come from Node's own quoting, not from
 * the element itself. Measured with a child that echoes its argv:
 *
 *   ['/select,' + folder]  →  "/select,C:\Users\10975\.dsh\skills"   ✔ works
 *   ['/select,"' + folder + '"'] → "/select,"C:\...\skills""         ✘ Explorer
 *                               cannot parse the doubled quotes and reports
 *                               "Windows 找不到 '\' 文件"
 *   ['/select,', folder]   →  two switches; Explorer drops the folder
 */
function revealInFileManager(path) {
  const target = resolvePath(path)
  // The offline tests exercise this route for its answer — which folder it
  // resolved and whether it refused — not for the window. Spawning a real
  // Explorer from a test run leaves windows on the person's desktop that
  // nobody asked for, so a run that says it is offline opens nothing. The
  // answer is unchanged, which is what the tests assert.
  if (process.env.RP_NO_REVEAL === '1') return
  if (process.platform === 'win32') {
    // One element, no hand-written quotes: Node supplies them.
    const argument = `/select,${target}`
    try {
      const child = spawn('explorer.exe', [argument], { detached: true, stdio: 'ignore' })
      child.unref()
    } catch { /* no file manager available: the path itself is still shown */ }
    return
  }
  const [command, args] = process.platform === 'darwin'
    ? ['open', [target]]
    : ['xdg-open', [target]]
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' })
    child.unref()
  } catch { /* no file manager available: the path itself is still shown */ }
}

// ─── HTTP surface ─────────────────────────────────────────────────────────────

function sendJson(response, status, payload) {
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
  })
  response.end(JSON.stringify(payload))
}

async function readJsonBody(request, maxBytes = 256 * 1024) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > maxBytes) throw new Error('请求体过大。')
    chunks.push(buffer)
  }
  if (size === 0) return {}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

/**
 * These paths sit outside DSH's `/api` fence and can change configuration, so
 * they apply the same rules the fence applies.
 *
 * `Origin === Host` alone would not stop a rebinding page: it can serve from
 * its own domain, resolve it to 127.0.0.1, and send a matching pair. `Host` is
 * the one header that attack cannot forge, so a non-loopback authority has to
 * be one the deployment declared — decided by the host's own gate when it
 * publishes one. An absent `Host` names no authority at all: every browser
 * sends it, so such a request came from outside a page (the Desktop shell's own
 * proxy strips these headers and authenticates with a cookie the host signs),
 * and refusing it would only lock the real UI out.
 */
function loopbackAuthority(host) {
  const lower = host.toLowerCase()
  const name = lower.startsWith('[') ? lower.slice(0, lower.indexOf(']') + 1) : lower.split(':')[0]
  return name === '127.0.0.1' || name === 'localhost' || name === '[::1]'
}

function refused(ctx, request) {
  const host = request.headers.host
  if (host !== undefined && !loopbackAuthority(host)) {
    const connection = ctx.get('connection')
    if (typeof connection?.requestRejection !== 'function') return 403
    let status
    try { status = connection.requestRejection(request) } catch { status = 403 }
    if (status !== undefined) return status
  }
  if (request.headers['sec-fetch-site'] === 'cross-site') return 403
  const origin = request.headers.origin
  if (origin === undefined) return undefined
  try {
    return new URL(origin).host === host ? undefined : 403
  } catch {
    // A present-but-unparseable Origin (a sandboxed frame, a `data:` page) is
    // a statement about the client, so it is refused rather than treated as
    // absent.
    return 403
  }
}

/**
 * Whether DSH can persist a configuration change for this entry, and whether
 * the plugin declares a schema those changes are validated against.
 *
 * `configEditor.entries()` is the authoritative addressable set: only entries
 * the profile patch owns can be written back. A row without a `Config` schema
 * would accept any object and ignore it, so it is not offered as configurable —
 * a form that changes nothing is worse than no form.
 */
function configCapability(ctx) {
  const editor = ctx.get('configEditor')
  const byEntryId = new Map()
  if (typeof editor?.entries !== 'function') return byEntryId
  let rows
  try { rows = editor.entries() } catch { return byEntryId }
  for (const entry of rows) {
    const fiber = entry?.fiber
    const hasSchema = fiber?.runtime?.Config !== undefined || fiber?.ctx?.runtime?.Config !== undefined
    byEntryId.set(entry.id, {
      entryId: entry.id,
      rowId: String(entry.options?.id ?? ''),
      moduleName: String(entry.options?.name ?? ''),
      configurable: true,
      hasSchema,
    })
  }
  return byEntryId
}

/**
 * What is waiting for a restart, recorded when an action could not take effect
 * in the running process.
 *
 * DSH's own manager reports `restart-required` in its ChangeResult, and a plugin
 * whose module was replaced keeps serving the old code until the next start. The
 * panel shows one banner for the whole session, so the record is keyed by the
 * thing that changed and clears when that thing is touched again.
 */
const PENDING_KINDS = { restart: 'restart', reload: 'reload' }

function readPending() {
  const raw = readJson(pendingPath())
  const list = Array.isArray(raw.items) ? raw.items : []
  return list.filter(item => item !== null && typeof item === 'object'
    && typeof item.key === 'string'
    && (item.kind === PENDING_KINDS.restart || item.kind === PENDING_KINDS.reload))
}

function writePending(items) {
  writeJson(pendingPath(), { version: 1, items })
}

/** Record one item awaiting a restart or a reload; last write for a key wins. */
function markPending(key, kind, label) {
  const items = readPending().filter(item => item.key !== key)
  items.push({ key, kind, label: String(label ?? key), at: Date.now() })
  writePending(items)
}

function clearPending(key) {
  const items = readPending()
  const kept = items.filter(item => item.key !== key)
  if (kept.length !== items.length) writePending(kept)
}

function buildPending() {
  const items = readPending()
  return {
    restart: items.filter(item => item.kind === PENDING_KINDS.restart),
    reload: items.filter(item => item.kind === PENDING_KINDS.reload),
  }
}

/**
 * Whether a bundle is part of what DSH itself installed, rather than something
 * this profile added.
 *
 * Three things keep a bundle's rows off this list. `official` marks the optional
 * and on-demand bundles DSH can install on request: they come with the
 * installation but their rows are the official tab's business. A profile
 * dependency is a community plugin, listed on its own tab. And an installation
 * bundle that is not composed — headless, sdk, acp — contributes no live rows:
 * its entries are not in this profile, so they would render as dead weight.
 * What is left is the running composition, whose rows are the ones this tab can
 * actually switch one at a time.
 */
function isShippedBundle(bundle) {
  return bundle?.availability === 'installation' && bundle?.official !== true && bundle?.enabled !== false
}

/** Which tab a bundle is listed under, mirroring the browser's classification. */
function bundleCategory(bundle) {
  if (bundle?.official === true) return 'official'
  if (bundle?.availability === 'installation') return 'system'
  return 'community'
}

/** A bundle's display title in the requested language, falling back to its name. */
function bundleDisplayTitle(bundle, zh) {
  const pick = (value) => {
    if (typeof value === 'string') return value
    if (value === null || typeof value !== 'object') return undefined
    return (zh ? value.zh : value.en) ?? value.zh ?? value.en ?? Object.values(value).find(item => typeof item === 'string')
  }
  return pick(bundle?.meta?.title) ?? shortModuleName(String(bundle?.name ?? '')) ?? String(bundle?.name ?? '')
}

/**
 * What the profile patch's own overrides actually do to a row.
 *
 * `overrides` from DSH lists only row ids, so a plugin that turns a shipped row
 * off and one that merely hands it a different configuration look identical
 * there. They are not the same thing to a reader deciding what to do: a
 * disable needs a switch turned back on, a config override needs the other
 * plugin's settings looked at, and a module replacement needs the other
 * plugin's row kept. The profile's patch file is the only place the difference
 * is written down, so it is read here.
 *
 * A patch item is a *replacement* when it carries its own `name`: that is how
 * a profile swaps the module behind an existing row id. It is a *disable* when
 * it says so and nothing else. Everything else that names the row only to
 * carry `config` is a configuration takeover.
 */
/**
 * Parse one patch document into row id -> what the item does to that row.
 *
 * Shared by the profile's own patch and every enabled plugin's patch layer,
 * because an override can come from either: a community plugin ships its own
 * `cordis.patch.yml` and DSH merges it, so the row ids it reports in
 * `overrides` point at items in a file the profile does not contain.
 */
function parsePatchKinds(text, kinds) {
  let item = null
  // The kind is decided when the item ends, not when it starts: the fields
  // that decide it appear on the lines after the `- id:` that opened it.
  const settle = (done) => {
    if (done === null) return
    // Order matters: a patch item that names a module AND disables it is a
    // disable (the row is declared, then switched off). Only an item that is
    // left running while naming a different module replaces one.
    kinds.set(done.id, done.disabled === true ? 'disable'
      : done.config === true ? 'config'
      : done.name === true ? 'replace'
      : 'unknown')
  }
  for (const line of String(text ?? '').split(/\r?\n/u)) {
    const head = /^-\s+id:\s*['"]?([^'"\s#]+)/u.exec(line)
    if (head !== null) { settle(item); item = { id: head[1], name: false, disabled: false, config: false }; continue }
    if (line.trim() !== '' && /^\S/u.test(line)) { settle(item); item = null; continue }
    if (item === null) continue
    if (/^ {2}name:/u.test(line)) item.name = true
    else if (/^ {2}disabled:\s*(?:true|yes|on)\s*(?:#.*)?$/iu.test(line)) item.disabled = true
    else if (/^ {2}config:/u.test(line)) item.config = true
  }
  settle(item)
  return kinds
}

/**
 * What each overridden row's patch item actually does to it.
 *
 * Two files can carry it, and which one depends on who wrote the override: the
 * profile's own `cordis.patch.yml` for anything this person or the manager
 * wrote, and a plugin's own patch layer for anything that plugin ships. A
 * community plugin that configures `attachment-local` reports that row id in
 * its `overrides`, but the item lives in the plugin's package — reading only
 * the profile would answer "unknown" for the clearest case there is.
 *
 * The profile wins when both name a row: it is the layer DSH applies last.
 */
async function readOverrideKinds(ctx) {
  const kinds = new Map()
  const file = profilePatchPath(ctx)
  if (file !== null) {
    try { parsePatchKinds(readFileSync(file, 'utf8'), kinds) } catch { /* no profile patch */ }
  }
  // Every enabled bundle that ships a patch: its own items are the other half
  // of what `overrides` can point at. A missing or unreadable layer is skipped
  // rather than failing the whole inventory.
  let bundles = []
  try { bundles = await listBundles(ctx) } catch { bundles = [] }
  const dir = profileDir(ctx)
  if (dir === null) return kinds
  for (const bundle of bundles) {
    if (bundle?.enabled !== true || typeof bundle.name !== 'string') continue
    let text = null
    try { text = readFileSync(join(dir, 'node_modules', bundle.name, 'cordis.patch.yml'), 'utf8') } catch { continue }
    // The profile's answer for a row it already classified is kept: it is the
    // layer DSH applies last.
    const own = new Map()
    parsePatchKinds(text, own)
    for (const [id, kind] of own) if (!kinds.has(id)) kinds.set(id, kind)
  }
  return kinds
}

/**
 * Which rows DSH will not let this panel toggle, and why.
 *
 * `setPluginEnabled` refuses two cases and says so with `readOnlyReason`:
 * `management-required` (the module is protected, or it is the manager's own
 * row) and `unaddressable` (no single profile row matches the entry, so there is
 * nothing to write). Offering a switch for either produces a control that
 * always fails, which is worse than saying up front that it cannot move.
 */
async function readLockedRows(ctx) {
  const locked = new Map()
  const entries = [...ctx.loader.entries()]
  for (const item of await listPlugins(ctx)) {
    if (typeof item?.readOnlyReason !== 'string' || item.readOnlyReason === '') continue
    // The manager answers with the Loader entry id, not the patch row id; the
    // row is what this page keys everything by, so it is resolved here.
    const entry = entries.find(row => row.id === item.entryId)
    const rowId = String(entry?.options?.id ?? item.patchId ?? '')
    if (rowId === '') continue
    locked.set(rowId, item.readOnlyReason)
  }
  return locked
}

/**
 * The rows another bundle switched off, and which bundle did it.
 *
 * A bundle's patch can address rows it does not insert — `overrides` is exactly
 * that list, and a `disabled: true` there is how a plugin turns a shipped row
 * off without touching the row's own bundle. Only a composed bundle can do it,
 * so a bundle that is itself switched off is not a suspect; neither is the
 * bundle that inserts the row (that would be its own declaration).
 *
 * Each suspect carries `vendor`: true when the switching-off bundle is part of
 * the installation's own composition rather than something a person added. That
 * distinction is the difference between "the Web surface ships this row off and
 * its preset mounts the capability per session" and "a plugin I installed
 * turned this off": the first is a factory default nobody can attribute away,
 * the second is exactly what a row's tag is for.
 */
function disablersByRow(bundles, zh) {
  const byRow = new Map()
  for (const bundle of bundles) {
    if (bundle?.enabled !== true) continue
    const own = new Set((bundle.rows ?? []).map(row => row.rowId))
    for (const override of bundle.overrides ?? []) {
      const rowId = typeof override === 'string' ? override : override?.rowId ?? override?.id
      if (typeof rowId !== 'string' || rowId === '' || own.has(rowId)) continue
      const list = byRow.get(rowId) ?? []
      if (list.some(item => item.name === bundle.name)) continue
      list.push({
        name: String(bundle.name),
        title: bundleDisplayTitle(bundle, zh),
        category: bundleCategory(bundle),
        vendor: isShippedBundle(bundle),
      })
      byRow.set(rowId, list)
    }
  }
  return byRow
}

/**
 * The system components, grouped for reading rather than by bundle.
 *
 * A profile's core is one flat set of rows, but "everything dsh-base inserts" is
 * not a useful view of it: a person looking for what to switch off thinks in
 * features. Each row therefore carries the group from the catalog, its author
 * description (from the installed package), and the impact of turning it off.
 * A row the catalog has no impact text for is reported as `impact: null` and
 * the panel renders no switch for it.
 */
async function buildComponents(ctx, locale = 'zh') {
  const zh = locale.startsWith('zh') === true
  const capability = configCapability(ctx)
  // One read for the whole answer: the same bundles decide what is shipped,
  // where each row comes from, and who switched it off.
  const bundles = await listBundles(ctx)
  // Only rows the installation itself ships belong here: this tab is about
  // DSH's own composition. An optional official bundle and a profile dependency
  // keep their rows on their own tabs, where the bundle is one card with its
  // own switches.
  const shipped = new Map()
  for (const bundle of bundles) {
    if (!isShippedBundle(bundle)) continue
    for (const row of bundle.rows ?? []) if (!shipped.has(row.rowId)) shipped.set(row.rowId, bundle)
  }
  const disablers = disablersByRow(bundles, zh)
  const userOff = readUserDisabledRows(ctx)
  // What the profile patch does to each overridden row, and which rows DSH
  // refuses to toggle at all: both decide what this page may offer.
  const overrideKinds = await readOverrideKinds(ctx)
  const locked = await readLockedRows(ctx)
  const entries = [...ctx.loader.entries()]
  const seen = new Set()
  const rows = []
  // Rows this surface's own composition ships off (see `overrides` below).
  // Counted rather than listed so the page can say they exist.
  let hiddenDefaults = 0
  const push = (row) => {
    const rowId = String(row.rowId ?? '')
    if (rowId === '' || seen.has(rowId) || !shipped.has(rowId)) return
    const entry = entries.find(item => item.options?.id === rowId)
    // A disabled row an installation bundle addresses was switched off by the
    // surface itself: the Web composition hands its agent rows to per-session
    // presets, so tool-bash and friends are off here by design, not by anyone's
    // choice. Listing them would offer a switch that must not be flipped and a
    // tag that answers "who?" with the product. Another plugin may also carry an
    // override for such a row (a config tweak, usually), but the row was never
    // on to begin with, so it stays out rather than blaming that plugin.
    const offBy = entry?.disabled === true
      ? (disablers.get(rowId) ?? []).filter(item => item.name !== shipped.get(rowId)?.name)
      : []
    if (offBy.some(item => item.vendor === true)) {
      seen.add(rowId)
      hiddenDefaults += 1
      return
    }
    seen.add(rowId)
    const facts = rowFacts(rowId)
    const cap = [...capability.values()].find(item => item.rowId === rowId)
    rows.push({
      rowId,
      moduleName: String(row.moduleName ?? entry?.options?.name ?? ''),
      title: row.title ?? textOfMeta(ctx, entry?.options?.name)?.title ?? shortModuleName(row.moduleName) ?? rowId,
      // The zh table carries the panel's translation of the author's English
      // description; a package that publishes its own localized text wins, and
      // the English original is the last resort so a missing translation never
      // hides a row.
      description: (zh ? ZH_DESCRIPTIONS[rowId] : undefined)
        ?? localizedMeta(ctx, entry?.options?.name ?? row.moduleName, zh)?.description
        ?? textOfMeta(ctx, row.moduleName)?.description
        ?? null,
      // An author description is what the package says it does; the impact line
      // is what stops working without it. Both are shown, in that order.
      impact: facts.impact ?? null,
      group: facts.group ?? 'core',
      danger: facts.danger === true,
      enabled: entry === undefined ? null : entry.disabled !== true,
      // Who else's patch touches this row, whatever it does to it. A bundle other
      // than the one that inserts the row can switch it off, configure it or
      // replace its module, and naming that bundle turns an unexplained row into
      // a lead. The vendor's own composition never appears here: those rows are
      // counted in `hiddenDefaults` instead of being listed as question marks.
      // Computed whether or not the row is on, because a configuration takeover
      // leaves the row running and is still somebody else's decision.
      overriddenBy: (disablers.get(rowId) ?? [])
        .filter(item => item.name !== shipped.get(rowId)?.name && item.vendor !== true),
      // The same list, but only meaningful for a row that is actually off.
      disabledBy: entry?.disabled === true
        ? (disablers.get(rowId) ?? []).filter(item => item.name !== shipped.get(rowId)?.name && item.vendor !== true)
        : [],
      // Switched off by hand rather than by a patch layer: the profile patch is
      // the person's own file, so the tag can name the only actor it can be.
      disabledByUser: entry?.disabled === true && userOff.has(rowId),
      fiberPhase: fiberPhaseOf(entry),
      // A row that the profile patch addresses and that declares a schema can be
      // edited in place; anything else is read out of its bundle's own layer.
      configurable: cap?.configurable === true && cap?.hasSchema === true,
      // What another plugin's override does to this row, so the page can say
      // 停用 / 配置接管 / 模块替换 instead of one vague 被接管. Computed from the
      // same list the tag renders — a vendor override or the inserting bundle's
      // own declaration is not a takeover, and reporting one here would put a
      // kind next to an empty tag.
      takeover: (disablers.get(rowId) ?? [])
        .filter(item => item.name !== shipped.get(rowId)?.name && item.vendor !== true).length === 0
        ? null
        : overrideKinds.get(rowId) ?? 'unknown',
      // DSH's own refusal, when it has one. A row it will not toggle gets no
      // switch here either: a control that always fails is worse than a lock
      // with the reason next to it.
      readOnlyReason: locked.get(rowId) ?? null,
      // Three separate reasons a switch cannot work, kept apart so the page can
      // say which one applies: the row is not in the running composition at all,
      // nobody wrote down what switching it off costs, or DSH itself refuses the
      // write. A switch that always fails is worse than a lock with a reason.
      mounted: entry !== undefined,
      switchable: entry !== undefined
        && facts.impact !== undefined && facts.impact !== null
        && locked.has(rowId) !== true,
      entryId: entry?.id ?? null,
      patchId: entry?.options?.id ?? null,
    })
  }
  for (const bundle of bundles) {
    for (const row of bundle.rows ?? []) push(row)
  }
  const order = new Map(GROUPS.map((group, index) => [group.id, index]))
  rows.sort((a, b) => (order.get(a.group) ?? 99) - (order.get(b.group) ?? 99) || a.title.localeCompare(b.title))
  return {
    groups: GROUPS.map(group => ({
      ...group,
      titleZh: ZH_GROUPS[group.id]?.title,
      descriptionZh: ZH_GROUPS[group.id]?.description,
      rows: rows.filter(row => row.group === group.id),
    })).filter(group => group.rows.length > 0),
    total: rows.length,
    configurable: rows.filter(row => row.configurable).length,
    // How many otherwise-listed rows this surface ships switched off: the panel
    // states the count so nobody hunts for tool-bash among the switches.
    hiddenDefaults,
    // The hand-written disables, for the bundle cards that toggle the same rows.
    userDisabled: [...userOff].sort(),
  }
}

/**
 * A package's own localized description, when it publishes one.
 *
 * A meta object may carry `description` as a `{ zh, en }` map; the requested
 * language is read straight out of it. Most packages publish English only, in
 * which case this returns undefined and the caller falls through to the zh
 * table or the English original.
 */
function localizedMeta(ctx, moduleName, zh) {
  const meta = metaFor(ctx, moduleName)
  const value = meta?.description
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined
  const text = zh ? value.zh : value.en
  return typeof text === 'string' ? { description: text } : undefined
}

/** Display text a package publishes for itself, if it does. */
function textOfMeta(ctx, moduleName) {
  if (typeof moduleName !== 'string' || moduleName === '') return undefined
  const meta = metaFor(ctx, moduleName)
  if (meta === undefined) return undefined
  const pick = (value) => {
    if (typeof value === 'string') return value
    if (value !== null && typeof value === 'object') return value.zh ?? value.en ?? Object.values(value).find(x => typeof x === 'string')
    return undefined
  }
  const title = pick(meta.title)
  const description = pick(meta.description)
  if (title === undefined && description === undefined) return undefined
  return { title, description }
}

/**
 * One row's current configuration, its defaults, and the JSON schema its plugin
 * validates against.
 *
 * The panel edits a row in place rather than sending the user to DSH's own page:
 * that page forces its tab back to 已安装, which loses the place the user was in.
 * Reading the schema lets the form show the real fields instead of a raw blob.
 */
/**
 * One row's current configuration, looked up by id.
 *
 * `readConfig` reads the id out of a request URL; the prompt panel names the
 * row itself, so the lookup is shared instead of written twice.
 */
function readConfigById(ctx, rowId) {
  const editor = ctx.get('configEditor')
  if (typeof editor?.configuration !== 'function') throw new Error('config-editor 不可用，无法就地编辑配置。')
  const found = editor.configuration().find(item => item.entry?.options?.id === rowId)
  if (found === undefined) throw new Error(`找不到可配置的组件 "${rowId}".`)
  const fiber = found.entry?.fiber
  const runtime = fiber?.runtime ?? fiber?.ctx?.runtime
  let schema = null
  try {
    const standard = runtime?.Config?.['~standard']
    schema = standard?.jsonSchema ?? null
  } catch { schema = null }
  return {
    rowId,
    moduleName: String(found.entry?.options?.name ?? ''),
    config: found.entry?.options?.config ?? {},
    inherited: found.inherited ?? {},
    override: found.override ?? {},
    hasSchema: runtime?.Config !== undefined,
    schema,
  }
}
function readConfig(ctx, url) {
  const rowId = String(url.searchParams.get('rowId') ?? '')
  if (rowId === '') throw new Error('缺少 rowId。')
  const editor = ctx.get('configEditor')
  if (typeof editor?.configuration !== 'function') throw new Error('config-editor 不可用，无法就地编辑配置。')
  const configs = editor.configuration()
  const found = configs.find(item => item.entry?.options?.id === rowId)
  if (found === undefined) throw new Error(`找不到可配置的组件 "${rowId}"。`)
  const fiber = found.entry?.fiber
  const runtime = fiber?.runtime ?? fiber?.ctx?.runtime
  let schema = null
  try {
    const standard = runtime?.Config?.['~standard']
    // `~standard.jsonSchema` is the same projection the settings forms use.
    schema = standard?.jsonSchema ?? null
  } catch { schema = null }
  return {
    rowId,
    moduleName: String(found.entry?.options?.name ?? ''),
    config: found.entry?.options?.config ?? {},
    inherited: found.inherited ?? {},
    override: found.override ?? {},
    hasSchema: runtime?.Config !== undefined,
    schema,
  }
}

/** Persist one row's next configuration through DSH's own editor. */
async function writeConfig(ctx, payload) {
  const rowId = String(payload?.rowId ?? '')
  const next = payload?.config
  if (rowId === '') throw new Error('缺少 rowId。')
  if (next === null || typeof next !== 'object' || Array.isArray(next)) throw new Error('config 必须是一个对象。')
  const editor = ctx.get('configEditor')
  if (typeof editor?.configuration !== 'function' || typeof editor?.edit !== 'function') {
    throw new Error('config-editor 不可用，无法保存配置。')
  }
  const found = editor.configuration().find(item => item.entry?.options?.id === rowId)
  if (found === undefined) throw new Error(`找不到可配置的组件 "${rowId}"。`)
  await editor.edit(found.entry, () => next)
  // The row now carries a value this panel wrote, so "restore defaults" may
  // take it back. A value equal to the layer beneath removes the override, and
  // then there is nothing left to own.
  const inherited = found.inherited ?? {}
  if (JSON.stringify(next) === JSON.stringify(inherited)) forgetOwnConfig(rowId)
  else rememberOwnConfig(rowId)
  // A config write reaches the running Loader, so nothing waits for a restart.
  clearPending(`config:${rowId}`)
  return { ok: true, rowId }
}

/**
 * Put back the defaults of the components this panel configured.
 *
 * Only rows recorded in `ownConfigs` are touched. A profile override the user
 * wrote by hand looks exactly the same on disk, and an earlier version of this
 * action deleted those too — including hand-written search, permission and
 * appearance settings. Ownership is therefore recorded when this panel writes,
 * and restoration can never reach beyond it.
 */
async function resetComponentDefaults(ctx) {
  const editor = ctx.get('configEditor')
  if (typeof editor?.configuration !== 'function' || typeof editor?.edit !== 'function') {
    throw new Error('config-editor 不可用，无法恢复默认设置。')
  }
  const own = new Set(readState().ownConfigs)
  const configured = editor.configuration()
  // How many overrides belong to the user rather than to this panel: reported
  // back so "nothing happened" is distinguishable from "nothing was mine".
  const untouched = configured.filter(item => !own.has(String(item.entry?.options?.id ?? ''))
    && item.override !== null && typeof item.override === 'object'
    && Object.keys(item.override).length > 0).length
  if (own.size === 0) return { ok: true, reset: [], skipped: [], failed: [], untouched }
  const reset = []
  const skipped = []
  const failed = []
  for (const rowId of [...own]) {
    const item = configured.find(candidate => candidate.entry?.options?.id === rowId)
    if (item === undefined) {
      // The row is gone or no longer configurable: drop the claim, nothing to do.
      forgetOwnConfig(rowId)
      skipped.push(rowId)
      continue
    }
    try {
      await editor.edit(item.entry, (_current, inherited) => inherited)
      clearPending(`config:${rowId}`)
      forgetOwnConfig(rowId)
      reset.push(rowId)
    } catch (error) {
      failed.push({ rowId, error: String(error?.message ?? error) })
    }
  }
  return { ok: true, reset, skipped, failed, untouched }
}

function readRoute(ctx, produce) {
  return async (request, response) => {
    const rejection = refused(ctx, request)
    if (rejection !== undefined) return sendJson(response, rejection, { ok: false, error: 'untrusted origin' })
    try {
      const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`)
      sendJson(response, 200, { ok: true, value: await produce({ locale: url.searchParams.get('locale') ?? 'zh', url }) })
    } catch (error) {
      sendJson(response, 200, { ok: false, error: String(error?.message ?? error) })
    }
  }
}

function actionRoute(ctx) {
  return async (request, response) => {
    const rejection = refused(ctx, request)
    if (rejection !== undefined) return sendJson(response, rejection, { ok: false, error: 'untrusted origin' })
    try {
      if (request.method !== 'POST') return sendJson(response, 405, { ok: false, error: 'POST only' })
      const body = await readJsonBody(request)
      const value = await runAction(ctx, String(body?.action ?? ''), body?.payload ?? {})
      sendJson(response, 200, { ok: true, value })
    } catch (error) {
      // An action failure is a normal answer: the browser shows its message.
      sendJson(response, 200, { ok: false, error: String(error?.message ?? error) })
    }
  }
}

export function apply(ctx) {
  ctx.effect(() => {
    // A published service, so another plugin can drive the same operations this
    // panel offers instead of reaching into its files. Everything it exposes is
    // one of the actions above, with the same validation and the same refusals.
    const service = {
      version: 1,
      /** Components with their group, description, impact and switchability. */
      listComponents: () => buildComponents(ctx),
      /** One row's live configuration, defaults and JSON schema. */
      readConfig: (rowId) => readConfig(ctx, new URLSearchParams({ rowId: String(rowId) })),
      /** Persist a row's configuration through DSH's own editor. */
      writeConfig: (rowId, config) => writeConfig(ctx, { rowId, config }),
      /** The instruction files DSH reads, and the prompt sections it assembles. */
      prompts: () => buildPrompts(ctx),
      /** Where each installed bundle came from, as a browsable address. */
      sources: () => buildSources(ctx),
      /** Enable or disable a Loader row by its profile patch id. */
      setRowEnabled: async (rowId, enabled) => {
        const manager = ctx.get('pluginManager')
        if (typeof manager?.setPluginEnabled !== 'function') throw new Error('插件管理服务不可用。')
        const entry = ctx.loader.entries().find(item => item.options?.id === rowId)
        if (entry === undefined) throw new Error(`找不到组件 "${rowId}"。`)
        const result = await manager.setPluginEnabled(entry.id, enabled === true)
        if (result?.application === 'restart-required') {
          markPending(`row:${rowId}`, PENDING_KINDS.restart, rowId)
        } else {
          clearPending(`row:${rowId}`)
        }
        return result
      },
      /** What is waiting for a restart or a reload. */
      pending: () => buildPending(),
      /** Which surface hosts the MCP and skill panels. */
      placement: () => readState().ui,
      /** Run any action this panel runs, by name. */
      run: (action, payload) => runAction(ctx, String(action), payload ?? {}),
    }
    const dispose = ctx.provide('realPlugin', service)
    return () => { if (typeof dispose === 'function') dispose() }
  }, 'real-plugin:service')

  ctx.effect(() => {
    const disposers = [
      ctx.webServer.register({ kind: 'exact', path: `${API}/presets`, handler: readRoute(ctx, () => buildPresets(ctx)) }),
      ctx.webServer.register({ kind: 'exact', path: `${API}/mcp`, handler: readRoute(ctx, () => buildMcp(ctx)) }),
      ctx.webServer.register({ kind: 'exact', path: `${API}/skills`, handler: readRoute(ctx, () => buildSkills(ctx)) }),
      ctx.webServer.register({ kind: 'exact', path: `${API}/prompts`, handler: readRoute(ctx, () => buildPrompts(ctx)) }),
      ctx.webServer.register({ kind: 'exact', path: `${API}/ui`, handler: readRoute(ctx, () => readState().ui) }),
      ctx.webServer.register({ kind: 'exact', path: `${API}/components`, handler: readRoute(ctx, ({ locale }) => buildComponents(ctx, locale)) }),
      ctx.webServer.register({ kind: 'exact', path: `${API}/user-disabled`, handler: readRoute(ctx, () => ({ ids: [...readUserDisabledRows(ctx)].sort() })) }),
      ctx.webServer.register({ kind: 'exact', path: `${API}/updates`, handler: readRoute(ctx, async ({ locale }) => checkUpdates(ctx, locale)) }),
      ctx.webServer.register({ kind: 'exact', path: `${API}/updates/status`, handler: readRoute(ctx, () => updateCheckStatus()) }),
      // Where each bundle came from, as an address a browser can open. The
      // plugin lists DSH already returns carry the install spec but not a
      // page to visit, and turning a spec into a URL needs the installed
      // manifest — which only the Host can read.
      ctx.webServer.register({ kind: 'exact', path: `${API}/sources`, handler: readRoute(ctx, () => buildSources(ctx)) }),
      ctx.webServer.register({ kind: 'exact', path: `${API}/pending`, handler: readRoute(ctx, () => buildPending()) }),
      ctx.webServer.register({ kind: 'exact', path: `${API}/config`, handler: readRoute(ctx, async ({ url }) => readConfig(ctx, url)) }),
      ctx.webServer.register({ kind: 'exact', path: `${API}/action`, handler: actionRoute(ctx) }),
    ]

    // Per-tool switches. DSH has no per-tool registry of its own, so the mask
    // lives here: the guard denies execution for agents already running, and a
    // per-agent restriction removes the tool from each new agent's model view.
    // Both hang off this fiber, so unloading the plugin lifts every mask.
    const restricts = new Map()
    disposers.push(ctx.effect(() => ctx.tools.guard(execution => {
      const denied = readState().disabledTools
      if (denied.length === 0) return undefined
      return denied.includes(execution?.name) ? `Real Plugin 已停用工具 ${execution.name}。` : undefined
    }), 'real-plugin.tool-guard'))
    disposers.push(ctx.effect(() => ctx.on('agent/created', (payload) => {
      const agent = payload?.agent
      if (agent?.ctx?.tools === undefined) return
      const denied = readState().disabledTools
      if (denied.length === 0) return
      // A deny rule may precede registration (e.g. an MCP server still starting).
      // run_code is a reserved entry, not an inherited tool.
      const target = denied.filter(name => name !== 'run_code')
      if (target.length === 0) return
      try {
        restricts.set(agent.id, agent.ctx.tools.restrict({ deny: target }))
      } catch { /* the agent is already gone */ }
    }), 'real-plugin.tool-restrict'))

    return () => {
      for (const dispose of disposers) {
        try { dispose() } catch { /* one failure must not strand the rest */ }
      }
      for (const dispose of restricts.values()) {
        try { dispose() } catch { /* already disposed with its agent */ }
      }
      restricts.clear()
    }
  }, 'real-plugin.routes')
}


