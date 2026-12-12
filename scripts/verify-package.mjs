/**
 * Prove the published package installs and loads from its own tarball.
 *
 * The browser half is hand-written (no build), so the only thing a release can
 * get wrong is packaging: a file index.js imports that `files` forgot, a locale
 * entry that never reaches the profile, or a tarball whose copy differs from the
 * checkout. This packs the directory exactly as npm would, installs that tarball
 * into a throwaway project, compares every shipped byte with the source, then
 * loads both halves the way DSH does.
 *
 * Run: node scripts/verify-package.mjs [--release]
 * With --release the verified tarball, its SHA-256 and verification.json are left
 * in dist/<version>/ and an existing asset is never overwritten.
 */
import { mkdtemp, mkdir, writeFile, readFile, copyFile, constants, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, sep } from 'node:path'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

// The DSH runtime's Node ships without npm, so also look beside every npm on
// PATH: node_modules/npm/bin is the Windows layout, ../lib/... the POSIX one.
const npmCli = [
  join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  join(dirname(process.execPath), 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ...(process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':').filter(Boolean).flatMap(directory => [
    join(directory, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(directory, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ]),
].find(candidate => existsSync(candidate))
if (npmCli === undefined) throw new Error('npm-cli.js not found beside the running node; run with the Node that ships npm')

const run = (args, cwd) => {
  const result = spawnSync(process.execPath, [npmCli, ...args], { cwd, encoding: 'utf8' })
  if (result.status !== 0) throw new Error('npm ' + args.join(' ') + ' failed: ' + (result.stderr || result.stdout || result.error?.message))
  return result.stdout
}

const root = resolve('.')
const source = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const staging = await mkdtemp(join(tmpdir(), 'rp-pack-'))
const packed = JSON.parse(run(['pack', '--json', '--ignore-scripts', '--pack-destination', staging], root))
const files = packed[0].files.map(entry => entry.path)
const tarball = join(staging, packed[0].filename)

// Every relative import in index.js has to be in the tarball, or the Host half
// cannot start inside the profile.
const shipped = new Set(files)
for (const required of ['index.js', 'client.js', 'catalog.js', 'zh-descriptions.js', 'cordis.patch.yml', 'README.md', 'locale/zh.json', 'locale/en.json', 'icon.svg', 'package.json']) {
  if (!shipped.has(required)) throw new Error('tarball is missing ' + required)
}
for (const name of files) {
  if (name.endsWith('.test.mjs') || name.startsWith('node_modules/') || name.startsWith('dist/') || name.startsWith('real-plugin-dev/') || name.startsWith('.dsh-ref/') || name.startsWith('scripts/')) {
    throw new Error('tarball contains development artifact: ' + name)
  }
}

const project = await mkdtemp(join(tmpdir(), 'rp-install-'))
await writeFile(join(project, 'package.json'), JSON.stringify({ name: 'rp-install-check', private: true, type: 'module' }))
run(['install', '--offline', '--no-audit', '--no-fund', '--ignore-scripts', '--legacy-peer-deps', tarball], project)

const installed = join(project, 'node_modules', source.name)
const manifest = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'))
if (manifest.version !== source.version) throw new Error('installed version ' + manifest.version + ' differs from ' + source.version)
if (manifest.dsh?.bundle?.patch !== undefined && !shipped.has(manifest.dsh.bundle.patch.replace(/^\.\//u, ''))) {
  throw new Error('dsh.bundle.patch names a file the tarball does not carry: ' + manifest.dsh.bundle.patch)
}
for (const path of files) {
  const [a, b] = await Promise.all([
    readFile(join(installed, path)),
    readFile(join(root, path)),
  ])
  if (!a.equals(b)) throw new Error('installed payload differs from the checkout: ' + path)
}

const host = await import(pathToFileURL(join(installed, 'index.js')).href)
if (host.name !== 'real-plugin') throw new Error('installed host export name is ' + JSON.stringify(host.name))
if (typeof host.apply !== 'function') throw new Error('installed host module has no apply()')
if (!Array.isArray(host.inject)) throw new Error('installed host module has no inject list')

let clientDefinition
runInNewContext(await readFile(join(installed, 'client.js'), 'utf8'), {
  window: { __ModuleLoader__: { load: value => { clientDefinition = value } } },
  console, URL, fetch: () => { throw new Error('offline') }, setTimeout, clearTimeout, setInterval, clearInterval,
})
if (clientDefinition?.id !== 'dsh-real-plugin') throw new Error('installed client module id is ' + JSON.stringify(clientDefinition?.id))
if (typeof clientDefinition.factory !== 'function') throw new Error('installed client module has no factory')

const sha256 = createHash('sha256').update(await readFile(tarball)).digest('hex')
const report = {
  ok: true,
  package: source.name,
  version: source.version,
  tarball: packed[0].filename,
  sha256,
  bytes: packed[0].size,
  files: files.length,
  offlineInstall: true,
  payloadMatchesSource: true,
  hostModule: true,
  clientModule: true,
  engines: source.engines ?? {},
}
if (process.argv.includes('--release')) {
  const selected = process.argv.find(arg => arg.startsWith('--release-dir='))?.slice('--release-dir='.length) ?? 'dist/' + source.version
  const output = resolve(root, selected)
  if (output !== join(root, 'dist') && !output.startsWith(join(root, 'dist') + sep)) throw new Error('release output must stay inside project dist')
  await mkdir(output, { recursive: true })
  const asset = join(output, packed[0].filename)
  // A release asset is immutable: never silently overwrite a prior build.
  await copyFile(tarball, asset, constants.COPYFILE_EXCL)
  await writeFile(asset + '.sha256', sha256 + '  ' + packed[0].filename + '\n', { flag: 'wx' })
  await writeFile(join(output, 'verification.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
  report.asset = asset
  report.sha256File = asset + '.sha256'
} else {
  await rm(staging, { recursive: true, force: true })
}
console.log(JSON.stringify(report, null, 2))
