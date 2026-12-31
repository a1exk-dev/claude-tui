import type { On } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

import { answerStore, type StoreWorld } from './store'

// Scenario: the saved settings and the shared fold state through a session.
// The test kit doesn't restart ctui: a store that holds a value before
// `session.start` is what an earlier session left.

const THEMES = ['inherit', 'nord']
const NORD = { name: 'Nord', base: 'dark', overrides: { text: '#d8dee9', composerSidebarBackground: '#3a4150' } }

type World = StoreWorld & { env?: Record<string, string | undefined>; toasts?: string[]; holdsEnv?: boolean }

// The world beneath the plugin, on an API key, so Limits reports a cost.
function host(on: On, world: World) {
  const env = (world.env ??= {})
  answerStore(on, world)
  on('env.get', (_, e) => ({ value: env[e.name] }))
  on('env.set', (_, e) => {
    if (world.holdsEnv) return { value: { deny: 'held by your organization' } }
    env[e.name] = e.value
    return { value: {} }
  })
  on('fs.read', (_, e) => {
    if (e.path.endsWith('/plugin.json')) return { value: JSON.stringify({ userConfig: { theme: { options: THEMES } } }) }
    if (e.path.endsWith('/nord.json')) return { value: JSON.stringify(NORD) }
    return { deny: `no file ${e.path}` }
  })
  on('fs.exists', () => ({ value: false }))
  on('fs.list', () => ({ value: [] }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: '/srv/x' }))
  on('session.version', () => ({ value: { version: '2.1.358' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [], cost: { usd: 62 } } }))
  on('tool.list', () => ({ value: [] }))
  on('agent.list', () => ({ value: [] }))
  on('config.list', () => ({
    value: [{ key: 'ctui.theme', label: 'Sidebar theme', kind: 'choice', value: 'inherit', options: ['inherit'], provider: { plugin: 'ctui', tier: 'user' }, isLocked: false }],
  }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', (_, e) => {
    world.toasts?.push(e.text)
    return { value: undefined }
  })
}

const start = ($: Engine) => $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })

const paneOf = ($: Engine, requestId: 'sidebar' | 'ctui') =>
  $.ui.mount({
    plugin: 'ctui',
    surface: 'terminal',
    component: 'Pane',
    requestId,
    props: { title: requestId, isFocused: false, bodyColumns: 42, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  })
type Pane = Awaited<ReturnType<typeof paneOf>>

const isFolded = async (pane: Pane, id: string) => (await pane.find({ in: `fold-${id}` }))?.text === '▶\uFE0E'
// The kit draws again on a write of `$.state`, not on `$.ui.invalidate`.
const click = async (pane: Pane, id: string) => {
  await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: `fold-${id}` })
  await pane.redraw()
}
const titleColor = async (pane: Pane) => (await pane.find({ type: 'Text', text: /Context:$/, in: 'foldrow-context' }))?.props.color

test('a fold is saved for every session, beside the folds of the other sections', async ($, on) => {
  mock.clock(on)
  const world: World = { entries: { folded: { skills: true, 'acme.weather': true } } }
  host(on, world)
  await start($)
  const pane = await paneOf($, 'sidebar')
  expect(await isFolded(pane, 'skills')).toBe(true)
  await click(pane, 'mcp')
  expect(await isFolded(pane, 'mcp')).toBe(true)
  expect(world.entries.folded).toEqual({ skills: true, 'acme.weather': true, mcp: true })
})

const STARTS = [
  { name: 'last with no saved fold is expanded', entries: {}, folded: false },
  { name: 'last with a saved fold is folded', entries: { folded: { mcp: true } }, folded: true },
  { name: 'expanded over a saved fold', entries: { folded: { mcp: true }, settings: { mcp_start_state: 'expanded' } }, folded: false },
  { name: 'folded over a saved unfold', entries: { folded: { mcp: false }, settings: { mcp_start_state: 'folded' } }, folded: true },
]
for (const { name, entries, folded } of STARTS) {
  test(`a session starts a section from its start state: ${name}`, async ($, on) => {
    mock.clock(on)
    host(on, { entries })
    await start($)
    expect(await isFolded(await paneOf($, 'sidebar'), 'mcp')).toBe(folded)
  })
}

// 1.0.5 saved `<id>_folded` through `/config`, and its open session holds clicks in `$.state`.
test('from the start state folded, a click stays in this session, /clear included, and is not saved', { options: { mcp_folded: true } }, async ($, on) => {
  mock.clock(on)
  const world: World = { entries: {} }
  host(on, world)
  let isCleared = false
  on('state.get', async (_, e, next) => (isCleared && e.key === 'folded' ? { value: { value: undefined, version: 0 } } : next(e)))
  await start($)
  const pane = await paneOf($, 'sidebar')
  await click(pane, 'mcp')
  expect(await isFolded(pane, 'mcp')).toBe(false)
  isCleared = true
  await pane.redraw()
  expect(await isFolded(pane, 'mcp')).toBe(false)
  expect(world.entries).toEqual({})
})

test('with the store refused, the session starts with the /config values, and a click still folds', { options: { mcp_folded: true, todo_enable: false, agents_toasts: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const toasts: string[] = []
  host(on, { entries: { settings: { todo_enable: true } }, denyReads: 'refused by acme', deny: 'refused by acme', toasts })
  expect(await start($)).toEqual({ cwd: '/srv/x' })
  const pane = await paneOf($, 'sidebar')
  expect(await isFolded(pane, 'mcp')).toBe(true)
  expect(await pane.find({ type: 'Client', key: 'foldrow-todo' })).toBeUndefined()
  await click(pane, 'skills')
  await clock.settle()
  expect(await isFolded(pane, 'skills')).toBe(true)
  expect(toasts).toEqual(["Can't save the fold of skills: refused by acme"])
})

// The menu, opened and moved with a press on each of `keys`.
async function pressMenu($: Engine, ...keys: string[]) {
  await $.command.run({ command: 'ctui', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 150 } })
  const pane = await paneOf($, 'ctui')
  for (const key of keys) {
    await pane.press({ key })
    await pane.redraw()
  }
  await pane.unmount()
}

test('a Theme, Task tools, Cost and a hidden section apply at once', async ($, on) => {
  const clock = mock.clock(on)
  const world: World = { entries: {} }
  host(on, world)
  await start($)
  await clock.settle()
  const sidebar = await paneOf($, 'sidebar')
  expect(world.env?.CLAUDE_CODE_ENABLE_TODO_TOOLS).toBe('1')
  expect(await titleColor(sidebar)).toBe('text')
  expect(await sidebar.find({ text: /62\.00\$/ })).toBeUndefined()

  await pressMenu($, 'row-themes', 'theme-nord')
  await pressMenu($, 'row-plugins', 'plugin-todo', 'setting-todo_tools')
  await pressMenu($, 'row-plugins', 'plugin-limits', 'setting-limits_cost')
  await pressMenu($, 'row-plugins')
  const menu = await paneOf($, 'ctui')
  await menu.pointer({ type: 'down', x: 1, y: 0, button: 'left', in: 'item-plugin-context' })
  await clock.settle()
  await sidebar.redraw()
  expect(world.entries.settings).toEqual({ theme: 'nord', todo_tools: false, limits_cost: 'auto', context_enable: false })
  expect((await sidebar.find({ type: 'Text', text: /MCP:$/, in: 'foldrow-mcp' }))?.props.color).toBe('#d8dee9')
  expect(await sidebar.find({ text: 'ctui: local, Nord' })).toBeDefined()
  expect(world.env?.CLAUDE_CODE_ENABLE_TODO_TOOLS).toBeUndefined()
  expect(await sidebar.find({ text: /62\.00\$/ })).toBeDefined()
  expect(await sidebar.find({ type: 'Client', key: 'foldrow-context' })).toBeUndefined()
})

test('a change another session saves shows within a tick', async ($, on) => {
  const clock = mock.clock(on)
  const world: World = { entries: {} }
  host(on, world)
  await start($)
  const pane = await paneOf($, 'sidebar')
  expect(await titleColor(pane)).toBe('text')
  world.entries.settings = { theme: 'nord' }
  world.entries.folded = { mcp: true }
  await clock.advance(1000)
  await pane.redraw()
  expect(await titleColor(pane)).toBe('#d8dee9')
  expect(await isFolded(pane, 'mcp')).toBe(true)
})

// Another session writes between this session's read and its write, `times` times.
const contested = (times: number): World => {
  const world: World = {
    entries: { settings: { mcp_enable: true } },
    toasts: [],
    beforeSet: () => {
      if (times-- > 0) world.entries.settings = { mcp_enable: false, limits_cost_monthly: times }
    },
  }
  return world
}

test('a fold that another session saves shows also after a click here', async ($, on) => {
  const clock = mock.clock(on)
  const world: World = { entries: {} }
  host(on, world)
  await start($)
  const pane = await paneOf($, 'sidebar')
  await click(pane, 'mcp')
  expect(await isFolded(pane, 'mcp')).toBe(true)
  world.entries.folded = { mcp: false }
  await clock.advance(1000)
  await pane.redraw()
  expect(await isFolded(pane, 'mcp')).toBe(false)
})

test('a fold that ctui could not save stays, until a later click is saved', async ($, on) => {
  const clock = mock.clock(on)
  const world: World = { entries: {}, deny: 'refused by acme' }
  host(on, world)
  await start($)
  const pane = await paneOf($, 'sidebar')
  await click(pane, 'mcp')
  await clock.advance(2000)
  await pane.redraw()
  expect(await isFolded(pane, 'mcp')).toBe(true)
  delete world.deny
  await click(pane, 'mcp')
  expect(world.entries.folded).toEqual({ mcp: false })
  world.entries.folded = { mcp: true }
  await clock.advance(1000)
  await pane.redraw()
  expect(await isFolded(pane, 'mcp')).toBe(true)
})

test('a save repeats over another session’s write', async ($, on) => {
  const clock = mock.clock(on)
  const world = contested(1)
  host(on, world)
  await start($)
  await pressMenu($, 'row-themes', 'theme-nord')
  await clock.settle()
  expect(world.entries.settings).toEqual({ mcp_enable: false, limits_cost_monthly: 0, theme: 'nord' })
  expect(world.toasts).toEqual([])
})

test('after a second write of another session, one toast tells that the change is not saved', async ($, on) => {
  const clock = mock.clock(on)
  const world = contested(2)
  host(on, world)
  await start($)
  await pressMenu($, 'row-themes', 'theme-nord')
  await clock.settle()
  expect(world.entries.settings).toEqual({ mcp_enable: false, limits_cost_monthly: 0 })
  expect(world.toasts).toEqual(["Can't switch the Sidebar theme to nord: another session saved at the same time"])
  expect(await titleColor(await paneOf($, 'sidebar'))).toBe('text')
})

// An organization's settings answer `{ deny }` with no throw. Once the person's own
// settings set the variable, Task tools off must leave it.
test('a variable the organization holds is not one for ctui to unset', async ($, on) => {
  const clock = mock.clock(on)
  const world: World = { entries: {}, holdsEnv: true }
  host(on, world)
  await start($)
  Object.assign(world, { holdsEnv: false, env: Object.assign(world.env!, { CLAUDE_CODE_ENABLE_TODO_TOOLS: '1' }) })
  await pressMenu($, 'row-plugins', 'plugin-todo', 'setting-todo_tools')
  await clock.settle()
  expect(world.entries.settings).toEqual({ todo_tools: false })
  expect(world.env?.CLAUDE_CODE_ENABLE_TODO_TOOLS).toBe('1')
})

test('Toasts turned off drops the task toasts that wait', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { entries: {}, toasts: [] }
  host(on, world)
  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: 'a1' }))
  await start($)
  await $.agent.spawn({
    tool_use_id: 'toolu_1',
    subagentType: 'general-purpose',
    description: 'Review',
    prompt: 'Review',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
  })
  await pressMenu($, 'row-plugins', 'plugin-agents', 'setting-agents_toasts')
  await clock.advance(5000)
  expect(world.toasts).toEqual([])
})
