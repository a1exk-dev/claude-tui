import type { On, SessionMeasureInput, SessionUsage } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

import { readConfig, type SectionConfig } from '../hooks/config'
import { drawSection } from '../hooks/section'
import { MONTHLY_DEFAULT } from '../hooks/monthly-default'
import { colors } from '../plugins/colors'
import context from '../plugins/context'
import limits from '../plugins/limits'
import type { DataPlugin, SidebarData } from '../plugins/plugin'
import type { ContextFill, Usage } from '../types'
import { clientsAsTrees, drawOf, titleRow } from './clients'

// The `context` and `limits` Sidebar plugins: unit views with sample usage,
// and a scenario where `session.measure` moves the Sidebar's rows.

const NOW = new Date(2026, 9, 9, 5, 0).getTime() // a Friday, local time
const at = (days: number, hours: number, minutes = 0) =>
  new Date(NOW + ((days * 24 + hours) * 60 + minutes) * 60_000).toISOString()

const FRESH: Usage = { context: { window: 200000 }, rateLimits: [], cost: { usd: 0 } }
const MEASURED: Usage = {
  context: { tokens: 18402, window: 200000, percent: 9 },
  rateLimits: [
    { kind: 'seven_day', percentUsed: 81, resetsAt: at(3, 4) },
    { kind: 'five_hour', percentUsed: 34.4, resetsAt: at(0, 2, 17) },
  ],
  cost: { usd: 0.214 },
}

// A section row is 36 cells wide at the Sidebar's 42 columns.
const WIDTH = 36

// The `limits` settings as `readConfig` regroups them: `limits_cost` auto,
// on and off, with the default limit of 100.
const AUTO: SectionConfig = { enable: true, cost: 'auto', monthly: 100 }
const ON: SectionConfig = { ...AUTO, cost: 'on' }
const OFF: SectionConfig = { ...AUTO, cost: 'off' }

// Draws one section's data in a test Pane, as the Sidebar does: its title row,
// then its body rows. `folded` gives the folded title alone.
async function draw(
  $: Engine,
  on: On,
  plugin: DataPlugin,
  data: SidebarData,
  { cfg = AUTO, width = WIDTH, folded = false }: { cfg?: SectionConfig; width?: number; folded?: boolean } = {},
) {
  on('ui.render', { component: 'Pane', requestId: 'unit' }, async ($, e) => {
    const ui = clientsAsTrees($.ui.resolve(e))
    const { right, body } = drawSection(plugin.section(data, cfg), folded, drawOf(ui, width))
    return (
      <ui.Box flexDirection="column">
        {titleRow(ui, right)}
        {body.map(({ node }) => node)}
      </ui.Box>
    )
  })
  return $.ui.mount({
    plugin: 'test',
    surface: 'terminal',
    component: 'Pane',
    requestId: 'unit',
    props: {
      title: 'Sidebar',
      isFocused: false,
      bodyColumns: 42,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 30 },
      view: {},
    },
  })
}

type Pane = Awaited<ReturnType<typeof draw>>

// The colored runs of the row that `text` finds: a run of one bar glyph as
// `█ 9`, any other text trimmed, each with its color.
async function runsOf(pane: Pane, text: RegExp) {
  const row = await pane.find({ type: 'Text', text })
  const runs = (row?.children ?? []).filter((child) => typeof child !== 'string') as { props: { color?: string }; children: string[] }[]
  return runs.map(({ props, children }) => {
    const shown = children.join('')
    return [/^[█▓▒░]+$/.test(shown) ? `${shown[0]} ${shown.length}` : shown.trim(), props.color]
  })
}
const BAR = /^[█▓▒░]+$/

const FILL: ContextFill = { state: 'current', cache: 62_000, input: 15_600, reply: 4400 }

test('context draws the parts of the window in its title, its bar and its rows', async ($, on) => {
  const pane = await draw($, on, context, { usage: MEASURED, context: FILL })
  expect(await runsOf(pane, /^82k/)).toEqual([
    ['82k / 200k', 'inactive'],
    ['41%', 'success'],
  ])
  expect(await runsOf(pane, BAR)).toEqual([
    ['█ 11', 'suggestion'],
    ['▓ 3', 'warning'],
    ['▒ 1', 'success'],
    ['░ 21', 'subtle'],
  ])
  const body = ((await pane.drawn()) as { children: unknown[] }).children.slice(2)
  const text = (node: unknown): string => (typeof node === 'string' ? node : ((node as { children?: unknown[] }).children ?? []).map(text).join('|'))
  expect(body.map(text)).toEqual(['█| |from the cache||62k', '▓| |new input||15.6k', '▒| |last reply||4.4k'])
  expect(await pane.find({ text: /\$/ })).toBeUndefined()
})

for (const { name, fill, title, bar, hasRows } of [
  { name: 'before the first reply', fill: undefined, title: '0 / 200k  0%', bar: [['░ 36', 'subtle']], hasRows: false },
  { name: 'after a compaction', fill: { state: 'compacted' }, title: 'compacted', bar: [['░ 36', 'subtle']], hasRows: false },
  {
    name: 'after an interrupted reply',
    fill: { ...FILL, state: 'old' },
    title: '~82k / 200k  ~41%',
    bar: [['█ 11', 'suggestion'], ['▓ 3', 'warning'], ['▒ 1', 'success'], ['░ 21', 'subtle']],
    hasRows: true,
  },
  {
    name: 'above the window',
    fill: { state: 'current', cache: 210_000, input: 0, reply: 10_000 },
    title: '220k / 200k  110%',
    bar: [['█ 34', 'suggestion'], ['▒ 2', 'success']],
    hasRows: true,
  },
] satisfies { name: string; fill?: ContextFill; title: string; bar: string[][]; hasRows: boolean }[]) {
  for (const drawn of [
    { state: 'expanded', folded: false, bar, hasRows },
    { state: 'folded', folded: true, bar: [], hasRows: false },
  ]) {
    test(`${name} context reads ${title}, ${drawn.state}`, async ($, on) => {
      const pane = await draw($, on, context, { usage: FRESH, context: fill }, { folded: drawn.folded })
      expect(await pane.find({ type: 'Text', text: title })).toBeDefined()
      expect(await runsOf(pane, BAR)).toEqual(drawn.bar)
      expect((await pane.find({ type: 'Text', text: 'last reply' })) !== undefined).toBe(drawn.hasRows)
    })
  }
}

for (const [percent, color] of [
  [49, 'success'],
  [50, 'warning'],
  [84, 'warning'],
  [85, 'error'],
] as const) {
  test(`at ${percent}% the context title takes ${color}`, async ($, on) => {
    const pane = await draw($, on, context, { usage: FRESH, context: { state: 'current', cache: percent * 2000, input: 0, reply: 0 } })
    expect((await runsOf(pane, / 200k/)).at(-1)).toEqual([`${percent}%`, color])
  })

  test(`at ${percent}% a limits row draws its bar and its percent in ${color}`, async ($, on) => {
    const usage: Usage = { context: FRESH.context, rateLimits: [{ kind: 'five_hour', percentUsed: percent }] }
    const pane = await draw($, on, limits, { usage, now: NOW })
    const runs = await runsOf(pane, /^5h/)
    expect([runs[0]?.[1], runs.at(-1)]).toEqual([color, [`${percent}%`, color]])
  })
}

test('limits draw each window in order with its reset', async ($, on) => {
  const pane = await draw($, on, limits, { usage: MEASURED, now: NOW, monthCost: 0 })
  const rows = await pane.findAll({ type: 'Text', text: /^(5h|week|spend|\s+resets)/ })
  expect(rows.map((row) => row.text.trim().replace(/█*░+/, ' █ ').replace(/\s+/g, ' '))).toEqual([
    '5h █ 34%',
    'resets in 2h 17m',
    'week █ 81%',
    'resets in 3d 4h, Mon 09:00',
  ])
  // The label column takes 6 cells; the bar the rest less the percent's 5.
  expect(await runsOf(pane, /^5h/)).toEqual([['█ 9', 'success'], ['░ 16', 'subtle'], ['34%', 'success']])
  expect(await runsOf(pane, /^week/)).toEqual([['█ 20', 'warning'], ['░ 5', 'subtle'], ['81%', 'warning']])
  expect(rows[0]?.props.color).toBe('text')
  expect(rows[1]?.props.color).toBe('inactive')
  expect(rows[1]?.text).toMatch(/^ {6}resets/)
})

test('a spend limit past 100 draws a full bar in error; no reset time, no reset row', async ($, on) => {
  const usage: Usage = { context: FRESH.context, rateLimits: [{ kind: 'spend_limit', percentUsed: 112 }] }
  const pane = await draw($, on, limits, { usage, now: NOW, monthCost: 0 })
  expect(await runsOf(pane, /112%$/)).toEqual([['█ 25', 'error'], ['112%', 'error']])
  expect(await pane.find({ text: /resets/ })).toBeUndefined()
})

// The cost row: `cost`, a bar and its percent, then a muted line under them.
async function costRows(pane: Pane) {
  const rows = await pane.findAll({ type: 'Text', text: /^(5h|week|spend|cost| {6}\S)/ })
  const at = rows.findIndex((row) => row.text.startsWith('cost'))
  return { at, row: rows[at], under: rows[at + 1], count: rows.length }
}

for (const [columns, width, filled, empty] of [
  [42, 36, 16, 9],
  [53, 47, 22, 14],
] as const) {
  test(`at ${columns} columns the cost row opens limits, its percent under the others`, async ($, on) => {
    const usage = { ...MEASURED, cost: { usd: 62 } }
    const pane = await draw($, on, limits, { usage, now: NOW, monthCost: 0 }, { cfg: ON, width })
    const { at, row, under } = await costRows(pane)
    expect(at).toBe(0)
    expect(row?.text).toHaveLength(width)
    expect(row?.text).toMatch(/^cost {2}█+░+ +62%$/)
    expect(await runsOf(pane, /^cost/)).toEqual([[`█ ${filled}`, 'warning'], [`░ ${empty}`, 'subtle'], ['62%', 'warning']])
    expect(under?.text).toBe(`${' '.repeat(6)}62.00$ of 100$`)
    expect(under?.props.color).toBe('inactive')
  })
}

test('over the limit the cost row fills in error and reads the real percent', async ($, on) => {
  const pane = await draw($, on, limits, { usage: { ...FRESH, cost: { usd: 134 } }, now: NOW, monthCost: 0 })
  expect(await runsOf(pane, /^cost/)).toEqual([['█ 25', 'error'], ['134%', 'error']])
  expect((await costRows(pane)).row?.text).toMatch(/ 134%$/)
  expect((await costRows(pane)).under?.text.trim()).toBe('134.00$ of 100$')
})

test('a percent wider than its column shortens the bar, one space before it', async ($, on) => {
  const pane = await draw($, on, limits, { usage: { ...FRESH, cost: { usd: 1132.58 } }, now: NOW, monthCost: 0 })
  const { row } = await costRows(pane)
  expect(row?.text).toHaveLength(WIDTH)
  expect(row?.text).toMatch(/█ 1133%$/)
  expect(await runsOf(pane, /^cost/)).toEqual([['█ 24', 'error'], ['1133%', 'error']])
})

test('a limit with cents reads as given', async ($, on) => {
  const pane = await draw($, on, limits, { usage: { ...FRESH, cost: { usd: 25 } }, now: NOW, monthCost: 0 }, { cfg: { ...AUTO, monthly: 50.5 } })
  expect((await costRows(pane)).under?.text.trim()).toBe('25.00$ of 50.5$')
})

test('with no limit the cost row keeps an empty bar, no percent, and the total under it', async ($, on) => {
  const pane = await draw($, on, limits, { usage: { ...FRESH, cost: { usd: 62 } }, now: NOW, monthCost: 0 }, { cfg: { ...AUTO, monthly: 0 } })
  const { row, under } = await costRows(pane)
  expect(row?.text).toBe(`cost  ${'░'.repeat(25)}`)
  expect(row?.text).not.toMatch(/%/)
  expect(under?.text.trim()).toBe('62.00$')
  expect(under?.props.color).toBe('inactive')
})

test('the cost row adds the ended sessions this month to the live cost', async ($, on) => {
  const data = { usage: { ...FRESH, cost: { usd: 2.5 } }, now: NOW, monthCost: 59.5 }
  const pane = await draw($, on, limits, data)
  expect((await costRows(pane)).row?.text).toMatch(/ 62%$/)
  expect((await costRows(pane)).under?.text.trim()).toBe('62.00$ of 100$')
  expect(limits.section(data, AUTO).summary).toEqual(['62$'])
})

test('before the month total is known the cost row is hidden', async ($, on) => {
  const pane = await draw($, on, limits, { usage: FRESH, now: NOW }, { cfg: ON })
  expect((await costRows(pane)).at).toBe(-1)
  expect(limits.section({ usage: FRESH }, ON).summary).toEqual([])
})

const SPEND: Usage = { ...FRESH, rateLimits: [{ kind: 'spend_limit', percentUsed: 41 }], cost: { usd: 62 } }

for (const [name, usage, cfg, shown] of [
  ['auto on a plan', MEASURED, AUTO, false],
  ['auto with no windows', FRESH, AUTO, true],
  ['auto behind a gateway', SPEND, AUTO, true],
  ['on on a plan', MEASURED, ON, true],
  ['on with no windows', FRESH, ON, true],
  ['on behind a gateway', SPEND, ON, true],
  ['off on a plan', MEASURED, OFF, false],
  ['off with no windows', FRESH, OFF, false],
  ['off behind a gateway', SPEND, OFF, false],
] as const) {
  test(`limits_cost ${name} ${shown ? 'shows' : 'hides'} the cost row`, async ($, on) => {
    const pane = await draw($, on, limits, { usage, now: NOW, monthCost: 0 }, { cfg })
    expect((await costRows(pane)).at).toBe(shown ? 0 : -1)
  })
}

test('behind a gateway the cost row sits above spend, each with its own line', async ($, on) => {
  const pane = await draw($, on, limits, { usage: SPEND, now: NOW, monthCost: 0 })
  const rows = await pane.findAll({ type: 'Text', text: /^(spend|cost| {6}\S)/ })
  expect(rows.map((row) => row.text.replace(/█*░+/, ' █ ').replace(/\s+/g, ' ').trim())).toEqual([
    'cost █ 62%',
    '62.00$ of 100$',
    'spend █ 41%',
  ])
})

for (const [name, usage, cfg] of [
  ['no cost reported', { ...FRESH, cost: undefined }, AUTO],
  ['limits_cost off', FRESH, OFF],
] as const) {
  test(`with no windows and ${name} limits says so`, async ($, on) => {
    const pane = await draw($, on, limits, { usage, now: NOW, monthCost: 0 }, { cfg })
    const row = await pane.find({ type: 'Text', text: 'no limits reported' })
    expect(row?.props.color).toBe('inactive')
    expect(await pane.find({ text: /^cost/ })).toBeUndefined()
  })
}

for (const { name, usage, cfg = AUTO, summary } of [
  { name: 'a plan with the cost row hidden', usage: MEASURED, summary: [['5h 34%', 'success'], ['wk 81%', 'warning']] },
  { name: 'a plan with the cost row', usage: { ...MEASURED, cost: { usd: 62.4 } }, cfg: ON, summary: [['62$', 'inactive'], ['5h 34%', 'success'], ['wk 81%', 'warning']] },
  { name: 'a gateway', usage: SPEND, summary: [['62$', 'inactive'], ['spend 41%', 'success']] },
  { name: 'a cost with no window', usage: { ...FRESH, cost: { usd: 12.3 } }, summary: [['12$', 'inactive']] },
  { name: 'a cost with no limit', usage: { ...FRESH, cost: { usd: 62 } }, cfg: { ...AUTO, monthly: 0 }, summary: [['62$', 'inactive']] },
  { name: 'no cost and no window', usage: FRESH, cfg: OFF, summary: [] },
] satisfies { name: string; usage: Usage; cfg?: SectionConfig; summary: string[][] }[]) {
  test(`limits folded with ${name} read ${summary.map(([text]) => text).join('  ') || 'nothing'}`, async ($, on) => {
    const pane = await draw($, on, limits, { usage, monthCost: 0 }, { cfg, folded: true })
    expect(await runsOf(pane, /^(\d+\$|5h|spend)/)).toEqual(summary)
    expect(await pane.find({ type: 'Text', text: summary.map(([text]) => text).join('  ') })).toBeDefined()
  })
}

test('readConfig reads limits_cost as auto, on or off, and the limit as a number', () => {
  expect(readConfig({}).limits).toMatchObject({ cost: 'off', monthly: MONTHLY_DEFAULT })
  expect(readConfig({ limits_cost: 'auto' }).limits.cost).toBe('auto')
  expect(readConfig({ limits_cost: 'on', limits_cost_monthly: 0 }).limits).toMatchObject({ cost: 'on', monthly: 0 })
  expect(readConfig({ limits_cost: 'off', limits_cost_monthly: 250 }).limits).toMatchObject({ cost: 'off', monthly: 250 })
  // A hand-edited empty limit reads as the default.
  expect(readConfig({ limits_cost_monthly: '' }).limits.monthly).toBe(MONTHLY_DEFAULT)
})

// Scenario: the Sidebar through register.tsx's hooks.

// The cost row is opt-in: these scenarios turn it on as `auto`.
const COST_AUTO = { options: { limits_cost: 'auto' } } as const

const SIDEBAR = {
  plugin: 'ctui',
  surface: 'terminal',
  component: 'Pane',
  requestId: 'sidebar',
  props: {
    title: 'Sidebar',
    isFocused: false,
    bodyColumns: 42,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

// What the month total reads, changed by a test as it goes: the main
// transcripts under `/home/a/.claude/projects/` by `<project>/<file>`, each
// grep's paths, the plugin's store, the session id, a failing grep, a store key
// whose write fails, and the gates the transcript listing and the store writes
// wait on.
type World = {
  transcripts: Record<string, { mtimeMs: number; lines: string[] }>
  greps: string[][]
  store?: Record<string, unknown>
  session?: string
  grepFails?: boolean
  unwritable?: string
  listed?: Promise<void>
  written?: Promise<void>
  // Each folder under `projects` the month total listed.
  lists?: string[]
}

// Answers `$.session.usage()` and the other loaders beneath the plugin, and
// the transcripts the month total reads.
function host(on: On, usage: SessionUsage, world: World = { transcripts: {}, greps: [] }) {
  const projects = '/home/a/.claude/projects'
  const { transcripts } = world
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: usage }))
  on('session.cwd', () => ({ value: '/srv/x' }))
  on('session.id', () => ({ value: world.session ?? 'current' }))
  // Every variable set, so the todo tools need no `env.set`; no config dir.
  on('env.get', (_, e) => ({ value: e.name === 'CLAUDE_CONFIG_DIR' ? undefined : '/home/a' }))
  on('fs.list', async (_, e) => {
    await world.listed
    if (e.path.startsWith(projects)) (world.lists ??= []).push(e.path)
    const entry = (name: string, kind: 'file' | 'dir', mtimeMs = 0, size = 0) => ({ name, kind, mtimeMs, size, isLink: false })
    if (e.path === projects) {
      const dirs = new Set(Object.keys(transcripts).map((path) => path.split('/')[0] ?? ''))
      return { value: [...dirs].map((dir) => entry(dir, 'dir')) }
    }
    const files = Object.entries(transcripts).filter(([path]) => `${projects}/${path.split('/')[0]}` === e.path)
    return {
      value: files.map(([path, file]) => entry(path.split('/')[1] ?? '', 'file', file.mtimeMs, file.lines.join('\n').length)),
    }
  })
  const store = (world.store ??= {})
  on('store.get', (_, e) => ({ value: store[e.key] }))
  on('store.set', async (_, e) => {
    await world.written
    if (e.key === world.unwritable) throw new Error('ENOSPC')
    store[e.key] = e.value
    return { value: undefined }
  })
  on('store.delete', (_, e) => {
    delete store[e.key]
    return { value: undefined }
  })
  on('store.keys', () => ({ value: Object.keys(store) }))
  on('session.version', () => ({ value: { version: '2.1.358' } }))
  on('agent.list', () => ({ value: [] }))
  // The manifest, and one Theme as `themes/<slug>.json` holds it, trimmed.
  on('fs.read', (_, e) => ({
    value: e.path.endsWith('/themes/tokyo-night.json')
      ? JSON.stringify({ name: 'Tokyo Night', base: 'dark', overrides: {} })
      : '{}',
  }))
  on('fs.exists', () => ({ value: false }))
  on('fs.stat', () => {
    throw new Error('ENOENT')
  })
  on('tool.list', () => ({ value: [] }))
  on('process.run', (_, e) => {
    const result = { exitCode: 128, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
    if (e.argv[0] !== 'grep') return { value: result }
    const paths = e.argv.slice(e.argv.indexOf('--') + 1)
    world.greps.push(paths.map((path) => path.slice(projects.length + 1)))
    if (world.grepFails) return { value: { ...result, exitCode: 2, stderr: 'grep: No such file or directory' } }
    const lines = paths.flatMap((path) => transcripts[path.slice(projects.length + 1)]?.lines ?? [])
    const found = lines.filter((line) => line.includes('"type":"cost-state"'))
    return { value: { ...result, exitCode: found.length ? 0 : 1, stdout: found.map((line) => `${line}\n`).join('') } }
  })
}

test('session.measure moves the context window and the limits rows', COST_AUTO, async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  host(on, { startedAt: NOW, ...FRESH })
  on('session.measure', ($, e) => ({ changed: e.changed }))
  await $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })
  await clock.settle()

  const pane = await $.ui.mount(SIDEBAR)
  expect(await pane.find({ text: '0 / 200k  0%', in: 'foldrow-context' })).toBeDefined()
  // No windows yet: `auto` shows the cost row.
  expect(await pane.find({ text: /^cost +░+ +0%$/ })).toBeDefined()
  expect(await pane.find({ text: /^ +0\.00\$ of 100\$$/ })).toBeDefined()
  expect(await pane.find({ text: 'no limits reported' })).toBeUndefined()

  const measured: SessionMeasureInput = { ...MEASURED, context: { window: 1_000_000 }, changed: ['context', 'rateLimits', 'cost'] }
  await $.session.measure(measured)
  await pane.redraw()
  expect(await pane.find({ text: '0 / 1M  0%', in: 'foldrow-context' })).toBeDefined()
  expect(await pane.find({ text: /^5h +█+░+ +34%$/ })).toBeDefined()
  expect(await pane.find({ text: /resets in 2h 17m$/ })).toBeDefined()
  // The plan's windows arrive: `auto` hides the cost row.
  expect(await pane.find({ text: /^cost/ })).toBeUndefined()

  // The reset times count down with the tick, to the second.
  await clock.advance(30_000)
  await pane.redraw()
  expect(await pane.find({ text: /resets in 2h 16m$/ })).toBeDefined()
  await clock.advance(60_000)
  await pane.redraw()
  expect(await pane.find({ text: /resets in 2h 15m$/ })).toBeDefined()

  // Folded, each section reads its summary.
  await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'fold-context' })
  await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'fold-limits' })
  expect(await pane.find({ text: '0 / 1M  0%', in: 'foldrow-context' })).toBeDefined()
  expect(await pane.find({ text: '5h 34%  wk 81%', in: 'foldrow-limits' })).toBeDefined()
  expect(await pane.find({ text: /\$/ })).toBeUndefined()
})

test('with Limits cost off in /config, Limits draws no cost row', { options: { limits_cost: 'off' } }, async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  host(on, { startedAt: NOW, ...FRESH })
  await $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })
  await clock.settle()
  const pane = await $.ui.mount(SIDEBAR)
  expect(await pane.find({ text: 'no limits reported' })).toBeDefined()
  expect(await pane.find({ text: /^cost|\$/ })).toBeUndefined()
})

test(
  'with Limits cost on and a 50 limit in /config, a plan shows the cost row first, folded too',
  { options: { limits_cost: 'on', limits_cost_monthly: 50 } },
  async ($, on) => {
    const clock = mock.clock(on, { now: NOW })
    host(on, { startedAt: NOW, ...MEASURED, cost: { usd: 31 } })
    await $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })
    await clock.settle()
    const pane = await $.ui.mount(SIDEBAR)
    const rows = await pane.findAll({ type: 'Text', text: /^(cost|5h|week)/ })
    expect(rows.map((row) => row.text.split(' ')[0])).toEqual(['cost', '5h', 'week'])
    expect(rows[0]?.text).toMatch(/ 62%$/)
    expect(await pane.find({ text: /^ +31\.00\$ of 50\$$/ })).toBeDefined()
    await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'fold-limits' })
    expect(await pane.find({ text: '31$  5h 34%  wk 81%', in: 'foldrow-limits' })).toBeDefined()
  },
)

// `/clear` empties `$.state` with no `session.start`; the test empties the
// `usage` and `versions` keys beneath the plugin until the plugin writes them again.
test('after /clear empties $.state, the next redraw reloads the usage and the versions', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  host(on, { startedAt: NOW, ...MEASURED })
  const cleared = new Set<string>()
  on('state.get', async ($, e, next) => (cleared.has(e.key) ? { value: { value: undefined, version: 0 } } : next(e)))
  on('state.set', async ($, e, next) => {
    cleared.delete(e.key)
    return next(e)
  })
  await $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })
  await clock.settle()
  const pane = await $.ui.mount(SIDEBAR)
  expect(await pane.find({ text: '0 / 200k  0%', in: 'foldrow-context' })).toBeDefined()
  expect(await pane.find({ text: 'claude cli: 2.1.358' })).toBeDefined()

  cleared.add('usage').add('versions')
  await pane.redraw()
  expect(await pane.find({ text: /200k/ })).toBeUndefined()
  expect(await pane.find({ text: /claude cli/ })).toBeUndefined()
  await clock.settle()
  await pane.redraw()
  expect(await pane.find({ text: 'claude cli: 2.1.358' })).toBeDefined()
  expect(await pane.find({ text: '0 / 200k  0%', in: 'foldrow-context' })).toBeDefined()
})

// The footer names the selected Theme by its file's `name`, as `/theme` lists it.
test('with a Theme selected the footer names it', { options: { theme: 'tokyo-night' } }, async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  host(on, { startedAt: NOW, ...FRESH })
  await $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })
  await clock.settle()
  const pane = await $.ui.mount(SIDEBAR)
  expect(await pane.find({ text: 'ctui: local, Tokyo Night' })).toBeDefined()
})

// Scenarios: the cost row's month total, from the transcripts' `cost-state` lines.

const cost = (sessionId: string, totalCostUSD: number) =>
  JSON.stringify({ type: 'cost-state', sessionId, totalCostUSD, startTime: 0, modelUsage: {} })
const OCTOBER = new Date(2026, 9, 3, 12, 0).getTime()
const SEPTEMBER = new Date(2026, 8, 20, 12, 0).getTime()

// This month: `a` ended twice, `b` once, `running` has no line yet, and the
// current session's own line is left for its live cost. `old` is September's.
const transcripts = (): World['transcripts'] => ({
  'p1/a.jsonl': { mtimeMs: OCTOBER, lines: ['{"type":"user"}', cost('a', 1), cost('a', 3)] },
  'p1/current.jsonl': { mtimeMs: OCTOBER, lines: [cost('current', 40)] },
  'p1/running.jsonl': { mtimeMs: OCTOBER, lines: ['{"type":"user"}'] },
  'p2/b.jsonl': { mtimeMs: OCTOBER, lines: [cost('b', 2.25)] },
  'p2/old.jsonl': { mtimeMs: SEPTEMBER, lines: [cost('old', 50)] },
})

const LIVE = { startedAt: NOW, ...FRESH, cost: { usd: 0.5 } }

async function start($: Engine, on: On, world: World, usage: SessionUsage = LIVE, now = NOW) {
  const clock = mock.clock(on, { now })
  host(on, usage, world)
  await $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })
  await clock.settle()
  return { clock, pane: await $.ui.mount(SIDEBAR) }
}

const costLine = async (pane: Pane) => (await pane.find({ type: 'Text', text: /^ +[\d.]+\$( of 100\$)?$/ }))?.text.trim()

test('the cost row adds every session ended this month to the live cost, the current one once', COST_AUTO, async ($, on) => {
  const world: World = { transcripts: transcripts(), greps: [] }
  const { pane } = await start($, on, world)
  // 3 + 2.25 + 0 ended, plus 0.5 live.
  expect(await costLine(pane)).toBe('5.75$ of 100$')
  expect(await pane.find({ text: /^cost +█+░+ +6%$/ })).toBeDefined()
  expect(world.greps).toEqual([['p1/a.jsonl', 'p1/running.jsonl', 'p2/b.jsonl']])
  expect(world.store?.['cost:2026-10:a']).toEqual({ usd: 3, mtimeMs: OCTOBER, size: expect.any(Number) })
  expect(world.store?.['cost:2026-10:running']).toMatchObject({ usd: 0 })
  expect(world.store?.['cost:2026-10:current']).toBeUndefined()
})

test('every 60 s it rescans, reading only the transcripts that changed', COST_AUTO, async ($, on) => {
  const world: World = { transcripts: transcripts(), greps: [] }
  const { clock, pane } = await start($, on, world)
  world.transcripts['p2/b.jsonl'] = { mtimeMs: OCTOBER + 1, lines: [cost('b', 2.25), cost('b', 4)] }
  await clock.advance(59_000)
  expect(world.greps).toHaveLength(1)
  await clock.advance(1000)
  await pane.redraw()
  expect(world.greps).toEqual([['p1/a.jsonl', 'p1/running.jsonl', 'p2/b.jsonl'], ['p2/b.jsonl']])
  expect(await costLine(pane)).toBe('7.50$ of 100$')
  // Nothing changed: no grep.
  await clock.advance(60_000)
  expect(world.greps).toHaveLength(2)
})

test('cached totals outlive the transcript sweep; earlier months go from the store', COST_AUTO, async ($, on) => {
  const store = {
    'cost:2026-10:swept': { usd: 10, mtimeMs: OCTOBER, size: 1 },
    'cost:2026-09:old': { usd: 50, mtimeMs: SEPTEMBER, size: 1 },
  }
  const { pane } = await start($, on, { transcripts: {}, greps: [], store })
  expect(await costLine(pane)).toBe('10.50$ of 100$')
  expect(Object.keys(store)).toEqual(['cost:2026-10:swept'])
})

test('a failed scan shows the cached totals plus the live cost, and the next scan retries', COST_AUTO, async ($, on) => {
  const store = { 'cost:2026-10:swept': { usd: 10, mtimeMs: OCTOBER, size: 1 } }
  const world: World = { transcripts: transcripts(), greps: [], store, grepFails: true }
  const { clock, pane } = await start($, on, world)
  expect(await costLine(pane)).toBe('10.50$ of 100$')
  world.grepFails = false
  await clock.advance(60_000)
  await pane.redraw()
  expect(await costLine(pane)).toBe('15.75$ of 100$')
})

test('the month rolls over at local midnight on the 1st', COST_AUTO, async ($, on) => {
  const evening = new Date(2026, 9, 31, 23, 59, 30).getTime()
  const world: World = { transcripts: { 'p/a.jsonl': { mtimeMs: evening - 60_000, lines: [cost('a', 5)] } }, greps: [] }
  const { clock, pane } = await start($, on, world, LIVE, evening)
  expect(await costLine(pane)).toBe('5.50$ of 100$')
  await clock.advance(30_000)
  await pane.redraw()
  expect(await costLine(pane)).toBe('0.50$ of 100$')
  expect(world.store).toEqual({})
})

test('the cost row waits for the first scan', COST_AUTO, async ($, on) => {
  let list = () => {}
  const world: World = { transcripts: transcripts(), greps: [], listed: new Promise((resolve) => (list = resolve)) }
  const { clock, pane } = await start($, on, world)
  expect(await pane.find({ text: /^cost/ })).toBeUndefined()
  list()
  await clock.settle()
  await pane.redraw()
  expect(await costLine(pane)).toBe('5.75$ of 100$')
})

test('the cost row does not wait for the store writes', COST_AUTO, async ($, on) => {
  let write = () => {}
  const world: World = { transcripts: transcripts(), greps: [], written: new Promise((resolve) => (write = resolve)) }
  const { clock, pane } = await start($, on, world)
  expect(await costLine(pane)).toBe('5.75$ of 100$')
  expect(world.store).toEqual({})
  write()
  await clock.settle()
  expect(Object.keys(world.store ?? {})).toEqual(['cost:2026-10:a', 'cost:2026-10:running', 'cost:2026-10:b'])
})

test('a failed store write leaves the total whole, and the next scan reads that transcript again', COST_AUTO, async ($, on) => {
  const world: World = { transcripts: transcripts(), greps: [], unwritable: 'cost:2026-10:b' }
  const { clock, pane } = await start($, on, world)
  expect(await costLine(pane)).toBe('5.75$ of 100$')
  world.unwritable = undefined
  await clock.advance(60_000)
  await pane.redraw()
  expect(world.greps).toEqual([['p1/a.jsonl', 'p1/running.jsonl', 'p2/b.jsonl'], ['p2/b.jsonl']])
  expect(await costLine(pane)).toBe('5.75$ of 100$')
  expect(world.store?.['cost:2026-10:b']).toMatchObject({ usd: 2.25 })
})

for (const [name, usage, options] of [
  ['on a fresh install, with Limits cost unset', LIVE, {}],
  ['on a plan with Limits cost auto', { ...LIVE, ...MEASURED }, { limits_cost: 'auto' }],
  ['with Limits cost off', LIVE, { limits_cost: 'off' }],
] as const) {
  test(`nothing scans ${name}`, { options }, async ($, on) => {
    const world: World = { transcripts: transcripts(), greps: [] }
    const { clock, pane } = await start($, on, world, usage)
    await clock.advance(120_000)
    expect(world.lists).toBeUndefined()
    expect(world.greps).toEqual([])
    expect(world.store).toEqual({})
    expect(await pane.find({ text: /^cost/ })).toBeUndefined()
  })
}

// `/clear` writes the old session's line, gives a new id and empties `$.state`.
test('after /clear the old session counts by its line and the new one by its live cost', COST_AUTO, async ($, on) => {
  const usage = { ...LIVE }
  const world: World = { transcripts: transcripts(), greps: [] }
  const cleared = new Set<string>()
  on('state.get', async ($, e, next) => (cleared.has(e.key) ? { value: { value: undefined, version: 0 } } : next(e)))
  on('state.set', async ($, e, next) => {
    cleared.delete(e.key)
    return next(e)
  })
  const { clock, pane } = await start($, on, world, usage)
  expect(await costLine(pane)).toBe('5.75$ of 100$')

  world.transcripts['p1/current.jsonl'] = { mtimeMs: OCTOBER + 1, lines: [cost('current', 40), cost('current', 41)] }
  world.session = 'next'
  usage.cost = { usd: 0 }
  cleared.add('usage').add('month')
  await clock.advance(1000)
  await pane.redraw()
  expect(await costLine(pane)).toBe('46.25$ of 100$')
})

// The engine swaps the session id and the live cost in one step (MEMORY.md,
// "Engine-pinned expectations hold only on the pinned Claude Code version",
// `clear-swaps-id-and-cost`), so the total reads as it did before `/clear` once
// the old session's own line holds the cost it had live — counted by its line,
// never twice.
test('the total after /clear reads as before it, the old session counted once', COST_AUTO, async ($, on) => {
  const usage = { ...LIVE }
  const world: World = { transcripts: transcripts(), greps: [] }
  const cleared = new Set<string>()
  on('state.get', async ($, e, next) => (cleared.has(e.key) ? { value: { value: undefined, version: 0 } } : next(e)))
  on('state.set', async ($, e, next) => {
    cleared.delete(e.key)
    return next(e)
  })
  const { clock, pane } = await start($, on, world, usage)
  // 3 for `a` and 2.25 for `b` ended, plus the current session's 0.5 live.
  expect(await costLine(pane)).toBe('5.75$ of 100$')

  // `/clear` writes the old session's line at the cost it had live, gives a new
  // id and empties `$.state`; both switch in one step.
  world.transcripts['p1/current.jsonl'] = { mtimeMs: OCTOBER + 1, lines: [cost('current', 0.5)] }
  world.session = 'next'
  usage.cost = { usd: 0 }
  cleared.add('usage').add('month')
  await clock.advance(1000)
  await pane.redraw()
  expect(await costLine(pane)).toBe('5.75$ of 100$')
})

// `/resume` switches to an ended session and restores its cost as the live one.
test('after /resume the resumed session counts by its live cost, not its line too', COST_AUTO, async ($, on) => {
  const usage = { ...LIVE }
  const world: World = { transcripts: transcripts(), greps: [] }
  on('session.measure', ($, e) => ({ changed: e.changed }))
  const { clock, pane } = await start($, on, world, usage)
  world.transcripts['p1/current.jsonl'] = { mtimeMs: OCTOBER + 1, lines: [cost('current', 41)] }
  world.session = 'a'
  usage.cost = { usd: 3 }
  await $.session.measure({ ...usage, changed: ['cost'] })
  await clock.advance(1000)
  await pane.redraw()
  // 2.25 for `b` and 41 for the old session ended, plus `a`'s 3 live.
  expect(await costLine(pane)).toBe('46.25$ of 100$')
})
