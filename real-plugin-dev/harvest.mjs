/**
 * Harvest each shipped package's own description and README summary.
 *
 * The panel has to explain what turning a component off would cost. Guessing
 * that is exactly what the request forbids, so this reads the authors' own
 * `package.json` description and README summary out of the installed app and
 * writes them to a JSON file that the Host half embeds.
 */
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'

const tmp = [process.env.TEMP, '/tmp'].filter(Boolean).find(dir => fs.existsSync(`${dir}/base.yml`))
if (tmp === undefined) throw new Error('base.yml not found')
const asarPy = [process.env.TEMP, '/tmp'].filter(Boolean).map(dir => `${dir}/asar.py`).find(p => fs.existsSync(p))
if (asarPy === undefined) throw new Error('asar.py not found')

const yml = fs.readFileSync(`${tmp}/base.yml`, 'utf8').replace(/\r\n/gu, '\n')
const rows = [...yml.matchAll(/^    - id: ([a-z0-9-]+)\n      name: '([^']+)'/gm)]
  .map(match => ({ id: match[1], pkg: match[2] }))
console.log(`rows ${rows.length}`)

/** The package whose files actually exist: a row may name a subpath export. */
function basePackage(pkg) {
  const parts = pkg.split('/')
  return pkg.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}

function read(inner) {
  try {
    const buffer = execFileSync('python', [asarPy, 'cat', `dsh/node_modules/${inner}`], { maxBuffer: 1 << 26 })
    return buffer.toString('utf8')
  } catch { return '' }
}

const cache = new Map()
function packageInfo(pkg) {
  const base = basePackage(pkg)
  if (cache.has(base)) return cache.get(base)
  const manifest = read(`${base}/package.json`)
  let description = ''
  try { description = JSON.parse(manifest).description ?? '' } catch { description = '' }
  const readme = read(`${base}/README.zh.md`)
  const summary = (readme.replace(/\r\n/gu, '\n').split('\n')
    .find(line => line.trim() !== '' && !/^[#\-[|><`]|^description:|^kind:/u.test(line.trim())) ?? '').trim()
  const info = { description, summary: summary.slice(0, 240) }
  cache.set(base, info)
  return info
}

const out = {}
for (const row of rows) out[row.id] = { pkg: row.pkg, ...packageInfo(row.pkg) }
fs.writeFileSync(`${tmp}/row-desc.json`, JSON.stringify(out, null, 1))
const described = Object.values(out).filter(item => item.description !== '').length
const summarised = Object.values(out).filter(item => item.summary !== '').length
console.log(`written ${Object.keys(out).length}; description ${described}, summary ${summarised}`)
for (const [id, item] of Object.entries(out).slice(0, 8)) console.log(`${id} → ${item.description || item.summary}`)
