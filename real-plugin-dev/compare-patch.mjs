/**
 * Compare the profile patch against the last good backup before restoring it.
 *
 * The reset action deleted rows the user had written by hand, so a wholesale
 * copy-back could also drop rows added after the backup. This prints exactly
 * which rows differ in both directions, so the restore can be a merge instead
 * of a blind overwrite.
 */
import fs from 'node:fs'
import { join } from 'node:path'

const tmp = process.env.TEMP
const backupPath = join(tmp, 'rp-final-bak.yml')
const currentPath = join(process.env.DSH_PROFILE_DIR, 'cordis.patch.yml')

const read = (path) => fs.readFileSync(path, 'utf8').replace(/\r\n/gu, '\n')
const idsOf = (text) => [...text.matchAll(/^- id: ([A-Za-z0-9_.:/-]+)/gmu)].map(match => match[1])

const backup = read(backupPath)
const current = read(currentPath)
const backupIds = idsOf(backup)
const currentIds = idsOf(current)

const lost = backupIds.filter(id => !currentIds.includes(id))
const added = currentIds.filter(id => !backupIds.includes(id))
console.log(`backup rows: ${backupIds.length}`)
console.log(`current rows: ${currentIds.length}`)
console.log(`\nlost by the reset (${lost.length}): ${lost.join(', ') || '(none)'}`)
console.log(`\nadded after the backup (${added.length}): ${added.join(', ') || '(none)'}`)

// Per-row config diffs for rows present in both: a value the user changed shows
// up here as their value being replaced by a bundle default.
function blockOf(text, id) {
  const lines = text.split('\n')
  const start = lines.findIndex(line => line === `- id: ${id}` || line.startsWith(`- id: ${id} `) || line.startsWith(`- id: ${id}\t`))
  if (start === -1) return null
  let end = start + 1
  while (end < lines.length && !/^- id: /u.test(lines[end])) end += 1
  return lines.slice(start, end).join('\n')
}

const changed = []
for (const id of backupIds.filter(id => currentIds.includes(id))) {
  const before = blockOf(backup, id)
  const after = blockOf(current, id)
  if (before !== after) changed.push(id)
}
console.log(`\nrows whose content differs (${changed.length}): ${changed.join(', ') || '(none)'}`)
