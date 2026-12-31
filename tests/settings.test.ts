import { expect, test } from 'claude-code/testing'

import { type Config, readConfig } from '../hooks/config'
import { saveEntry } from '../hooks/settings'

// The settings layer: for each setting, the first correct value of the store,
// `/config` and the default wins.

const THEMES = ['inherit', 'nord', 'white']

type Row = { name: string; saved: Record<string, unknown>; options: Record<string, string | number | boolean>; of: (config: Config) => unknown; expected: unknown }
const WINNERS: Row[] = [
  { name: 'no value: on', saved: {}, options: {}, of: (c) => c.mcp.enable, expected: true },
  { name: '/config off', saved: {}, options: { mcp_enable: false }, of: (c) => c.mcp.enable, expected: false },
  { name: 'saved on over /config off', saved: { mcp_enable: true }, options: { mcp_enable: false }, of: (c) => c.mcp.enable, expected: true },
  { name: 'an incorrect saved flag falls to /config', saved: { mcp_enable: 'yes' }, options: { mcp_enable: false }, of: (c) => c.mcp.enable, expected: false },
  { name: 'saved Task tools', saved: { todo_tools: false }, options: { todo_tools: true }, of: (c) => c.todo.tools, expected: false },
  { name: 'saved Toasts', saved: { agents_toasts: false }, options: {}, of: (c) => c.agents.toasts, expected: false },
  { name: 'saved Cost', saved: { limits_cost: 'auto' }, options: { limits_cost: 'on' }, of: (c) => c.limits.cost, expected: 'auto' },
  { name: 'an incorrect saved Cost falls to /config', saved: { limits_cost: 'maybe' }, options: { limits_cost: 'on' }, of: (c) => c.limits.cost, expected: 'on' },
  { name: 'no Cost: off', saved: {}, options: {}, of: (c) => c.limits.cost, expected: 'off' },
  { name: 'a saved Monthly cost of 0', saved: { limits_cost_monthly: 0 }, options: { limits_cost_monthly: 50 }, of: (c) => c.limits.monthly, expected: 0 },
  { name: 'a saved Monthly cost below 0 falls to /config', saved: { limits_cost_monthly: -5 }, options: { limits_cost_monthly: 50 }, of: (c) => c.limits.monthly, expected: 50 },
  { name: 'saved Theme', saved: { theme: 'nord' }, options: { theme: 'white' }, of: (c) => c.theme, expected: 'nord' },
  { name: 'a saved Theme ctui no longer has falls to /config', saved: { theme: 'gone' }, options: { theme: 'white' }, of: (c) => c.theme, expected: 'white' },
  { name: 'saved order', saved: { order: ['acme.weather', 'context'] }, options: { order: 'mcp' }, of: (c) => c.order.slice(0, 2), expected: ['acme.weather', 'context'] },
  { name: 'an incorrect saved order falls to /config', saved: { order: [1] }, options: { order: 'mcp,context' }, of: (c) => c.order.slice(0, 2), expected: ['mcp', 'agents'] },
  { name: '/config folded true', saved: {}, options: { context_folded: true }, of: (c) => c.context.startState, expected: 'folded' },
  { name: '/config folded false', saved: {}, options: { context_folded: false }, of: (c) => c.context.startState, expected: 'expanded' },
  { name: 'no start state: last', saved: {}, options: {}, of: (c) => c.context.startState, expected: 'last' },
  { name: 'saved last over /config folded', saved: { context_start_state: 'last' }, options: { context_folded: true }, of: (c) => c.context.startState, expected: 'last' },
  { name: 'an incorrect saved start state falls to /config', saved: { context_start_state: 'open' }, options: { context_folded: true }, of: (c) => c.context.startState, expected: 'folded' },
  { name: 'no row limit: 4', saved: {}, options: {}, of: (c) => [c.skills.rowLimit, c.mcp.rowLimit, c.agents.rowLimit], expected: [4, 4, 4] },
  { name: 'row limits 1, 20 and all', saved: { skills_row_limit: 1, mcp_row_limit: 20, agents_row_limit: 'all' }, options: {}, of: (c) => [c.skills.rowLimit, c.mcp.rowLimit, c.agents.rowLimit], expected: [1, 20, 'all'] },
  { name: 'row limits 0, 21 and 2.5 are incorrect', saved: { skills_row_limit: 0, mcp_row_limit: 21, agents_row_limit: 2.5 }, options: {}, of: (c) => [c.skills.rowLimit, c.mcp.rowLimit, c.agents.rowLimit], expected: [4, 4, 4] },
]
for (const { name, saved, options, of, expected } of WINNERS) {
  test(`the first correct value wins: ${name}`, () => {
    expect(of(readConfig(options, saved, THEMES))).toEqual(expected)
  })
}

// One store key as `$.store` keeps it, where another session writes `others`
// one by one, each between this session's read and its write.
function storeKey(value: unknown, others: unknown[] = []) {
  const held = { value, version: 1 }
  return {
    held,
    read: async () => ({ ...held }),
    write: async (next: unknown, ifVersion: number) => {
      if (others.length > 0) Object.assign(held, { value: others.shift(), version: held.version + 1 })
      if (ifVersion !== held.version) return { isSet: false }
      Object.assign(held, { value: next, version: held.version + 1 })
      return { isSet: true }
    },
  }
}

const SAVES = [
  { name: 'a first save', value: undefined, others: [], expected: { theme: 'nord' } },
  { name: 'a save keeps the other entries', value: { mcp_enable: false, 'acme.weather_unit': 'C' }, others: [], expected: { mcp_enable: false, 'acme.weather_unit': 'C', theme: 'nord' } },
  { name: 'after another session’s write, the save repeats over it', value: {}, others: [{ todo_tools: false }], expected: { todo_tools: false, theme: 'nord' } },
]
for (const { name, value, others, expected } of SAVES) {
  test(`${name}`, async () => {
    const key = storeKey(value, [...others])
    expect(await saveEntry(key, 'theme', 'nord')).toEqual({ saved: expected })
    expect(key.held.value).toEqual(expected)
  })
}

test('a second write of another session fails the save and keeps that session’s value', async () => {
  const key = storeKey({}, [{ theme: 'white' }, { theme: 'inherit' }, { theme: 'never read' }])
  expect(await saveEntry(key, 'theme', 'nord')).toEqual({ failure: expect.any(String) })
  expect(key.held.value).toEqual({ theme: 'inherit' })
})
