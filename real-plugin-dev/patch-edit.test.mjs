// Temporary test harness: exercise the profile-patch editing helpers against a
// realistic patch document. Deleted after use.
// The module now exports its own helpers (see index.js), so no extra export
// line is appended; importing the real file also exercises the catalog import.
const mod = await import(`file://${new URL('../index.js', import.meta.url).pathname.replace(/^\/(\w:)/u, '$1')}`)
const { editPresetRow } = mod
const removePresetRow = (text, id, m) => editPresetRow(text, id, m, { kind: 'remove' })
const setPresetRowEnabled = (text, id, m, enabled) => editPresetRow(text, id, m, { kind: 'enable', enabled })

const sample = [
  '# header comment',
  '- id: ui-chat',
  '  name: "@deepseek-ai/dsh-client-ui-chat"',
  '  config:',
  '    transcriptView: detailed',
  '',
  '- insert:',
  '    - id: preset-review',
  "      name: '@deepseek-ai/dsh-agent-preset'",
  '      config:',
  '        id: review',
  '        name: 评审模式',
  '        order: 10',
  '        plugins:',
  '          - id: persona',
  "            name: '@deepseek-ai/dsh-persona'",
  '            config:',
  '              prefix: You review diffs.',
  '          - id: tool-web',
  "            name: '@deepseek-ai/dsh-tool-web'",
  '          - id: delegation',
  '            name: cordis:group',
  '            group: true',
  '            config:',
  '              - id: tool-subagent',
  "                name: '@deepseek-ai/dsh-tool-subagent'",
  '',
  '- insert:',
  '    - id: magpie-mcp-x',
  '      name: "@deepseek-ai/dsh-mcp-client"',
  '      config:',
  '        serverName: "x"',
  '',
].join('\n')

const show = (text) => text.split('\n').map((line, i) => `${String(i + 1).padStart(2)}| ${line}`).join('\n')
const cases = [
  ['remove tool-web', () => removePresetRow(sample, 'review', '@deepseek-ai/dsh-tool-web')],
  ['remove persona (multi-line block)', () => removePresetRow(sample, 'review', '@deepseek-ai/dsh-persona')],
  ['disable tool-web', () => setPresetRowEnabled(sample, 'review', '@deepseek-ai/dsh-tool-web', false)],
  ['re-enable tool-web', () => setPresetRowEnabled(setPresetRowEnabled(sample, 'review', '@deepseek-ai/dsh-tool-web', false), 'review', '@deepseek-ai/dsh-tool-web', true)],
  ['group member must NOT match', () => removePresetRow(sample, 'review', '@deepseek-ai/dsh-tool-subagent')],
  ['unknown preset refused', () => removePresetRow(sample, 'nope', '@deepseek-ai/dsh-tool-web')],
  ['bundled preset id refused (no plugins line match)', () => removePresetRow(sample, 'standard', '@deepseek-ai/dsh-tool-web')],
]

for (const [title, run] of cases) {
  try {
    console.log(`== OK ${title}\n${show(run())}`)
  } catch (error) {
    console.log(`== ERR ${title} | ${error.message}`)
  }
}
