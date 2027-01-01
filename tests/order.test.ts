import { expect, test } from 'claude-code/testing'

import { readConfig } from '../hooks/config'

// The sections' order (#172): comma-separated ids typed in `/config`, or the ids
// the `/ctui` menu saved, cleaned up on every read.

const DEFAULT = ['context', 'speed', 'limits', 'todo', 'skills', 'mcp', 'agents']

test('no order, or an empty one, is the registry order', () => {
  expect(readConfig({}).order).toEqual(DEFAULT)
  expect(readConfig({ order: '' }).order).toEqual(DEFAULT)
})

const ORDERS = [
  { name: 'Speed joins the default sequence of 1.0.5 below Context', order: 'context,limits,todo,skills,mcp,agents', expected: DEFAULT },
  { name: 'Speed joins below a moved Context', order: 'mcp,limits,context,todo,skills,agents', expected: ['mcp', 'limits', 'context', 'speed', 'todo', 'skills', 'agents'] },
  { name: 'only Speed joins between listed ids', order: 'mcp,context,todo', expected: ['mcp', 'context', 'speed', 'todo', 'limits', 'skills', 'agents'] },
  { name: 'a listed Speed keeps its position', order: 'speed,mcp,context', expected: ['speed', 'mcp', 'context', 'limits', 'todo', 'skills', 'agents'] },
  { name: 'listed ids lead; missing ones follow in registry order', order: 'agents,mcp', expected: ['agents', 'mcp', 'context', 'speed', 'limits', 'todo', 'skills'] },
  { name: 'repeated, blank and fixed ids drop', order: ' mcp ,context,mcp,git,versions,', expected: ['mcp', 'context', 'speed', 'limits', 'todo', 'skills', 'agents'] },
  // An absent External Sidebar plugin, or a section of a newer ctui, keeps its position.
  { name: 'an id ctui does not know stays', order: 'acme.weather,mcp,nope', expected: ['acme.weather', 'mcp', 'nope', 'context', 'speed', 'limits', 'todo', 'skills', 'agents'] },
]
for (const { name, order, expected } of ORDERS) {
  test(name, () => {
    expect(readConfig({ order }).order).toEqual(expected)
  })
}

// A `git_enable` or `versions_enable` saved by an earlier ctui stays in settings.json.
test('the git header and versions footer are always on', () => {
  const config = readConfig({ git_enable: false, versions_enable: false })
  expect([config.git.enable, config.versions.enable]).toEqual([true, true])
})
