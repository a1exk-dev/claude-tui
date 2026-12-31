import type { ElementTable, On, RenderElement } from 'claude-code'
import { type Engine, expect, test } from 'claude-code/testing'

import { readConfig } from '../hooks/config'
import { scrollWindow, sidebar, type SidebarInput } from '../hooks/sidebar'
import { plugins } from '../plugins'
import { colors } from '../plugins/colors'
import type { SidebarData, SidebarPlugin } from '../plugins/plugin'
import { clientsAsTrees } from './clients'

// The branch row's Devicons glyph, `dev-git_branch` (#136).
const BRANCH = '\ue725'
// The gear at the end of the last row.
const GEAR = '\uf013'
const header: SidebarPlugin = {
  id: 'git',
  title: 'Git',
  slot: 'header',
  needs: [],
  view: () => ['~/x', `${BRANCH} main`],
}
const footer: SidebarPlugin = {
  id: 'versions',
  title: 'Versions',
  slot: 'footer',
  needs: [],
  view: () => ['ctui local', 'claude-cli 2.1.288'],
}
const list = (id: 'mcp' | 'todo', items: number): SidebarPlugin => ({
  id,
  title: id,
  slot: 'section',
  needs: [],
  list: true,
  view: () => Array.from({ length: items }, (_, i) => `${id} ${i + 1}`),
  count: () => `${items}`,
  summary: () => `sum ${items}`,
})

type Row = { text: string; props: Record<string, unknown> }

type Drawn = { props: { height?: number }; children?: (Drawn | string | null)[] }

// The rows of the Sidebar's root Box, those of the sections window in its place
// (the flexible space included), and the glyphs of the scroll bar beside it.
function rowsAndBar(tree: RenderElement) {
  const children = (node: Drawn) => (node.children ?? []).filter((child) => child !== null) as Drawn[]
  const root = children(tree as unknown as Drawn)
  const space = root.findIndex(({ props }) => 'flexGrow' in props)
  const [column, bar] = children(root[space - 1]!)
  return { all: [...root.slice(0, space - 1), ...children(column!), ...root.slice(space)], bar: bar ? children(bar) : [] }
}

const barOf = (tree: RenderElement) =>
  rowsAndBar(tree).bar.map((cell) => ((cell.children![0] as Drawn).children as string[]).join('')).join('')

// Each row as text.
function rows(tree: RenderElement): Row[] {
  const text = (node: unknown): string => {
    if (typeof node === 'string') return node
    const el = node as { props?: { label?: string }; children?: unknown[] }
    return el.props?.label ?? (el.children ?? []).map(text).join('')
  }
  return rowsAndBar(tree).all.map((child) => ({ text: text(child), props: child.props }))
}

// The rows as text, with each spacer (an empty Box with a height) as its height:
// 1 row under an expanded title and 1 after an expanded section, before the
// rule under which the next title sits (#134).
const B = 1
// The `─` rule between two sections, the body width at 42 columns.
const R = '─'.repeat(38)
// The `═` double rule under the git header, with a blank row on each side (#135).
const D = '═'.repeat(38)
function layout(tree: RenderElement): (string | number)[] {
  const { all } = rowsAndBar(tree)
  return rows(tree).map((row, i) => {
    const { props, children } = all[i]!
    return !children?.length && props.height !== undefined ? props.height : row.text
  })
}
// Their total height in rows.
const height = (sizes: (string | number)[]) =>
  sizes.reduce<number>((sum, size) => sum + (typeof size === 'number' ? size : 1), 0)

// Draws `sidebar()` in a test Pane on the terminal surface and returns its root.
async function draw(
  $: Engine,
  on: On,
  input: Partial<Omit<SidebarInput, 'ui'>>,
) {
  let maxScroll = -1
  on('ui.render', { component: 'Pane', requestId: 'unit' }, async ($, e) => {
    const drawn = sidebar({
      ui: clientsAsTrees($.ui.resolve(e)),
      bodyRows: 30,
      bodyColumns: 42,
      plugins: [header, list('mcp', 3), footer],
      data: {},
      config: readConfig({}),
      colors: colors(),
      folded: {},
      expanded: {},
      scroll: 0,
      focused: false,
      rowBackground: 'userMessageBackgroundHover',
      onControl: () => {},
      onGear: async () => {},
      ...input,
    })
    maxScroll = drawn.maxScroll
    return drawn.tree
  })
  const pane = await $.ui.mount({
    plugin: 'test',
    surface: 'terminal',
    component: 'Pane',
    requestId: 'unit',
    props: {
      title: 'Sidebar',
      isFocused: false,
      bodyColumns: 42,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: input.bodyRows ?? 30 },
      view: {},
    },
  })
  return { tree: await pane.drawn(), maxScroll }
}

test('header, sections and the footer on the last row', async ($, on) => {
  const { tree, maxScroll } = await draw($, on, {})
  expect(tree).toMatchObject({ type: 'Box', props: { height: 30, paddingLeft: 2, paddingY: 1 } })
  expect(layout(tree)).toEqual([
    '~/x',
    `${BRANCH} main`,
    B,
    D,
    B,
    '▼ mcp:3',
    B,
    'mcp 1',
    'mcp 2',
    'mcp 3',
    B,
    '',
    'ctui local',
    `claude-cli 2.1.288${GEAR}`,
  ])
  // The flexible space before the footer pushes it to the last row.
  expect(rows(tree)[11]?.props).toEqual({ flexGrow: 1 })
  expect(maxScroll).toBe(0)
})

test('a folded section shows its summary; folded sections sit together', async ($, on) => {
  const { tree } = await draw($, on, {
    plugins: [list('mcp', 3), list('todo', 2)],
    folded: { mcp: true },
  })
  expect(layout(tree)).toEqual(['▶\uFE0E mcp:sum 3', R, '▼ todo:2', B, 'todo 1', 'todo 2', B, '', GEAR])
})

// #134: a rule between every two sections, 1 row under an expanded title and
// 1 row after an expanded section before the rule.
const three = [list('mcp', 2), list('todo', 1), { ...list('mcp', 1), id: 'agents' as const, title: 'agents' }]

test('expanded sections space 1 row under the title and 1 row before the rule', async ($, on) => {
  const { tree } = await draw($, on, { plugins: three })
  expect(layout(tree)).toEqual(['▼ mcp:2', B, 'mcp 1', 'mcp 2', B, R, '▼ todo:1', B, 'todo 1', B, R, '▼ agents:1', B, 'mcp 1', B, '', GEAR])
})

test('a folded title is followed by the rule; an expanded one keeps its row before a folded one', async ($, on) => {
  const { tree } = await draw($, on, { plugins: three, folded: { mcp: true, agents: true } })
  expect(layout(tree)).toEqual(['▶\uFE0E mcp:sum 2', R, '▼ todo:1', B, 'todo 1', B, R, '▶\uFE0E agents:sum 1', '', GEAR])
})

test('folded titles are parted by one rule each and no blank rows', async ($, on) => {
  const { tree } = await draw($, on, { plugins: three, folded: { mcp: true, todo: true, agents: true } })
  expect(layout(tree)).toEqual(['▶\uFE0E mcp:sum 2', R, '▶\uFE0E todo:sum 1', R, '▶\uFE0E agents:sum 1', '', GEAR])
})

test('one section, expanded, has no rule', async ($, on) => {
  const { tree } = await draw($, on, {})
  expect(layout(tree).filter((size) => typeof size === 'string' && size.startsWith('─'))).toEqual([])
})

test('one section, folded, has no rule above or below it', async ($, on) => {
  const { tree } = await draw($, on, { folded: { mcp: true } })
  expect(layout(tree)).toEqual(['~/x', `${BRANCH} main`, B, D, B, '▶\uFE0E mcp:sum 3', '', 'ctui local', `claude-cli 2.1.288${GEAR}`])
})

// #135: the double rule shows only when the header and a section both show.
test('no double rule without a header', async ($, on) => {
  const { tree } = await draw($, on, { plugins: [list('mcp', 1), footer] })
  expect(layout(tree)).toEqual(['▼ mcp:1', B, 'mcp 1', B, '', 'ctui local', `claude-cli 2.1.288${GEAR}`])
})

test('no double rule without sections', async ($, on) => {
  const { tree } = await draw($, on, { plugins: [header, footer] })
  expect(layout(tree)).toEqual(['~/x', `${BRANCH} main`, '', 'ctui local', `claude-cli 2.1.288${GEAR}`])
})

// #136: the real git header parts the path from the git rows by 1 blank row.
const git = plugins.find((plugin) => plugin.id === 'git')!
const REPO = { branch: 'main', staged: 0, modified: 0, untracked: 0, stashes: 0, added: 0, removed: 0 }

test('in a repo, 1 blank row parts the path from the git rows', async ($, on) => {
  const { tree } = await draw($, on, { plugins: [git, list('mcp', 1)], data: { git: { path: '~/x', repo: REPO } } })
  expect(layout(tree).slice(0, 4)).toEqual(['~/x', '', `${BRANCH} main`, B])
})

test('outside a repo the header is the path alone, with no blank row', async ($, on) => {
  const { tree } = await draw($, on, { plugins: [git, list('mcp', 1)], data: { git: { path: '~/x' } } })
  expect(layout(tree).slice(0, 3)).toEqual(['~/x', B, D])
})

for (const [columns, cells] of [
  [42, 38],
  [53, 49],
] as const) {
  test(`a rule is the body width, ${cells} cells at ${columns} columns`, async ($, on) => {
    const { tree } = await draw($, on, { plugins: three, folded: { mcp: true }, bodyColumns: columns })
    expect(layout(tree)[1]).toBe('─'.repeat(cells))
  })

  test(`the double rule is the body width, ${cells} cells at ${columns} columns`, async ($, on) => {
    const { tree } = await draw($, on, { bodyColumns: columns })
    expect(layout(tree)[3]).toBe('═'.repeat(cells))
  })
}

test('under a selected Theme the root paint covers the spacers', async ($, on) => {
  const { tree } = await draw($, on, { plugins: [list('mcp', 1), list('todo', 1)], background: '#2d353b' })
  expect(tree).toMatchObject({ props: { backgroundColor: '#2d353b' } })
  // Spacers are the empty Boxes with a height; the flexible space has none.
  const spacers = rowsAndBar(tree).all.filter(
    (child) => child?.props.height !== undefined && !(child as { children?: unknown[] }).children?.length,
  )
  expect(spacers.map((spacer) => spacer?.props)).toEqual([
    { height: B, flexShrink: 0 },
    { height: B, flexShrink: 0 },
    { height: B, flexShrink: 0 },
    { height: B, flexShrink: 0 },
  ])
})

test('a long list caps at 4 rows', async ($, on) => {
  const capped = await draw($, on, { plugins: [list('mcp', 6)] })
  expect(layout(capped.tree)).toEqual(['▼ mcp:6', B, 'mcp 1', 'mcp 2', 'mcp 3', 'mcp 4', '▸ 2 more', B, '', GEAR])
})

// 9 Todo tasks and 5 MCP servers, both expanded.
const CAPS: SidebarData = {
  todo: { tools: 'task', items: Array.from({ length: 9 }, (_, i) => ({ id: `${i}`, subject: `task ${i}`, status: 'pending' as const })) },
  mcp: Array.from({ length: 5 }, (_, i) => ({ server: `s${i}`, label: `server ${i}`, source: 'user', state: 'ok' as const, tools: 3 })),
}
const capsPlugins = ['git', 'todo', 'mcp', 'versions'].map((id) => plugins.find((plugin) => plugin.id === id)!)
const tasksOf = (sizes: (string | number)[]) => sizes.filter((size) => typeof size === 'string' && size.startsWith('󰄰  '))

test('Todo caps at its own 8 rows; another list section keeps 4', async ($, on) => {
  const sizes = layout((await draw($, on, { plugins: capsPlugins, data: CAPS, bodyRows: 60 })).tree)
  const tasks = tasksOf(sizes)
  expect(tasks).toEqual(Array.from({ length: 8 }, (_, i) => `󰄰  task ${i}`))
  expect(sizes[sizes.indexOf(tasks[7]!) + 1]).toBe('▸ 1 more')
  const servers = sizes.filter((size) => typeof size === 'string' && size.startsWith('󰗡  server'))
  expect(servers).toHaveLength(4)
  expect(sizes[sizes.indexOf(servers[3]!) + 1]).toBe('▸ 1 more')
})

test('an expanded Todo shows every task and show less', async ($, on) => {
  const sizes = layout((await draw($, on, { plugins: capsPlugins, data: CAPS, bodyRows: 60, expanded: { todo: true } })).tree)
  const tasks = tasksOf(sizes)
  expect(tasks).toHaveLength(9)
  expect(sizes[sizes.indexOf(tasks[8]!) + 1]).toBe('▾ show less')
})

test('an expanded list shows every row and show less', async ($, on) => {
  const open = await draw($, on, { plugins: [list('mcp', 6)], expanded: { mcp: true } })
  expect(rows(open.tree).map((row) => row.text).slice(-5)).toEqual(['mcp 6', '▾ show less', '', '', GEAR])
})

test('a list of 4 has no toggle', async ($, on) => {
  const four = await draw($, on, { plugins: [list('mcp', 4)] })
  expect(layout(four.tree)).toEqual(['▼ mcp:4', B, 'mcp 1', 'mcp 2', 'mcp 3', 'mcp 4', B, '', GEAR])
})

test('sections taller than the free rows scroll in a window, with a bar beside it', async ($, on) => {
  // 14 body rows: 2 padding, 2 header, 3 under it, 1 gap, 2 footer leave 4 for 7 section rows.
  const plugins = [header, list('mcp', 4), footer]
  const top = await draw($, on, { plugins, bodyRows: 14 })
  // From `mcp 2` (stop 2) the rest, 3 rows and the blank row, fits.
  expect(top.maxScroll).toBe(2)
  expect(windowOf(layout(top.tree))).toEqual(['▼ mcp:4', B, 'mcp 1', 'mcp 2'])
  expect(barOf(top.tree)).toBe('┃┃││')
  // The footer stays on the last row: the rows fill the body, the flexible
  // space taking the footer's gap.
  expect(rows(top.tree).at(-1)?.text).toBe(`claude-cli 2.1.288${GEAR}`)
  expect(height(layout(top.tree))).toBe(14 - 2)
})

test('scrolled to the end, the last row, its blank row and the end of the bar show', async ($, on) => {
  const plugins = [header, list('mcp', 4), footer]
  const end = await draw($, on, { plugins, bodyRows: 14, scroll: 99 })
  expect(windowOf(layout(end.tree))).toEqual(['mcp 2', 'mcp 3', 'mcp 4', B])
  expect(barOf(end.tree)).toBe('││┃┃')
})

test('sections that fit have no scroll bar', async ($, on) => {
  // 7 section rows in 7 free rows.
  const { tree, maxScroll } = await draw($, on, { plugins: [header, list('mcp', 4), footer], bodyRows: 17 })
  expect(barOf(tree)).toBe('')
  expect(maxScroll).toBe(0)
})

for (const scroll of [1, 99]) {
  test(`scrolled to ${scroll}, the header, its double rule and blank rows stay put`, async ($, on) => {
    const { tree } = await draw($, on, { plugins: [header, list('mcp', 4), footer], bodyRows: 14, scroll })
    expect(layout(tree).slice(0, 6)).toEqual(['~/x', `${BRANCH} main`, B, D, B, `mcp ${Math.min(scroll, 2)}`])
  })
}

// #130: a title's stop holds the blank row and the rule above it.
const two = [header, list('mcp', 2), list('todo', 2), footer]

test('a title at the top keeps its blank row and rule', async ($, on) => {
  // 16 body rows: 2 padding, 2 header, 3 under it, 1 gap, 2 footer leave 6 for 11 section rows.
  const { tree, maxScroll } = await draw($, on, { plugins: two, bodyRows: 16, scroll: 3 })
  expect(maxScroll).toBe(4)
  expect(windowOf(layout(tree))).toEqual([B, R, '▼ todo:2', B, 'todo 1', 'todo 2'])
})

test('the window never ends on a rule or the blank row before it', async ($, on) => {
  // 6 free rows hold mcp (4 rows) but not todo's 4.
  const { tree } = await draw($, on, { plugins: two, bodyRows: 16 })
  expect(windowOf(layout(tree))).toEqual(['▼ mcp:2', B, 'mcp 1', 'mcp 2'])
})

test('in 3 free rows a later title still shows', async ($, on) => {
  const { tree } = await draw($, on, { plugins: two, bodyRows: 13, scroll: 3 })
  expect(windowOf(layout(tree))).toEqual([R, '▼ todo:2', B])
})

// A Sidebar plugin whose data has a shape its draws don't expect.
const broken = (message: string): SidebarPlugin => {
  const fail = () => {
    throw new Error(message)
  }
  return { id: 'limits', title: 'limits', slot: 'section', needs: [], view: fail, count: fail, summary: fail }
}

for (const { name, message, folded, expected } of [
  { name: 'expanded', message: 'no windows', folded: false, expected: ['▼ limits:', B, 'Error: no windows', B] },
  {
    name: 'expanded, with a message longer than a row',
    message: "Cannot read properties of undefined (reading 'percentUsed')",
    folded: false,
    expected: ['▼ limits:', B, 'Error: Cannot read properties of', "undefined (reading 'percentUsed')", B],
  },
  { name: 'folded', message: 'no windows', folded: true, expected: ['▶\uFE0E limits:Error'] },
]) {
  test(`a section that throws shows its error and the others stay: ${name}`, async ($, on) => {
    const { tree } = await draw($, on, { plugins: [list('mcp', 1), broken(message), list('todo', 1)], folded: { limits: folded } })
    expect(layout(tree)).toEqual(['▼ mcp:1', B, 'mcp 1', B, R, ...expected, R, '▼ todo:1', B, 'todo 1', B, '', GEAR])
  })
}

// cspell:ignore anch
const LONG_REPO = { ...REPO, branch: 'feature/sidebar-frame-with-a-long-branch-name' }

for (const { name, data, expected } of [
  {
    name: 'a long path and branch take 2 rows each',
    data: { path: '~/Projects/claude-tui-worktrees/feature/sidebar', repo: LONG_REPO },
    expected: ['~/Projects/claude-tui-worktrees/', 'feature/sidebar', '', `${BRANCH} feature/sidebar-frame-with-a-long-br`, '  anch-name'],
  },
  {
    name: 'a linked worktree has its own sign',
    data: { path: '~/x', repo: { ...REPO, worktree: true as const } },
    expected: ['~/x', '', '\u{f0645} main'],
  },
  {
    name: 'counts too wide for the row take gaps of 1',
    data: { path: '~/x', repo: { ...REPO, ahead: 1234, behind: 1234, staged: 1234, modified: 1234, untracked: 1234, stashes: 123 } },
    expected: ['~/x', '', `${BRANCH} main`, '\ue702 ↑1234 ↓1234 +1234 !1234 ?1234 ≡123'],
  },
]) {
  test(`the git header: ${name}`, async ($, on) => {
    const { tree } = await draw($, on, { plugins: [git, list('mcp', 1)], data: { git: data } })
    expect(layout(tree).slice(0, expected.length + 2)).toEqual([...expected, B, D])
  })
}

// #85's busy data: every section expanded, 7 MCP servers, 8 todos, 2 agents.
const BUSY: SidebarData = {
  git: { path: '~/Projects/claude-tui', repo: { branch: 'develop', ahead: 0, behind: 0, staged: 0, modified: 0, untracked: 0, stashes: 0, added: 0, removed: 0 } },
  usage: {
    context: { tokens: 18402, window: 200000, percent: 9 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 34, resetsAt: new Date(3_600_000).toISOString() },
      { kind: 'seven_day', percentUsed: 12, resetsAt: new Date(86_400_000).toISOString() },
      { kind: 'spend_limit', percentUsed: 5 },
    ],
  },
  context: { state: 'current', cache: 62_000, input: 15_600, reply: 4400 },
  now: 0,
  mcp: Array.from({ length: 7 }, (_, i) => ({ server: `s${i}`, label: `server ${i}`, source: 'user', state: 'ok' as const, tools: 3 })),
  todo: { tools: 'task', items: Array.from({ length: 8 }, (_, i) => ({ id: `${i}`, subject: `task ${i}`, status: 'pending' as const })) },
  tasks: {
    a: { id: 'a', kind: 'agent', type: 'Explore', label: 'map', status: 'running', startedAt: 0 },
    b: { id: 'b', kind: 'agent', type: 'Plan', label: 'plan', status: 'running', startedAt: 1 },
  },
  versions: { ctui: '1.0.1', claude: '2.1.292', theme: 'inherit' },
}

// The sections window: from after the double rule's blank row to the flexible space before the footer.
const windowOf = (sizes: (string | number)[]) => sizes.slice(sizes.indexOf(D) + 2, sizes.lastIndexOf(''))
// #85's section order: MCP before Todo.
const BUSY_ORDER = ['git', 'context', 'limits', 'mcp', 'todo', 'agents', 'versions']
const busyPlugins = BUSY_ORDER.map((id) => plugins.find((plugin) => plugin.id === id)!)
const busy = ($: Engine, on: On, scroll: number) => draw($, on, { plugins: busyPlugins, data: BUSY, bodyRows: 34, scroll })

test("#85's busy data at 34 body rows: 43 section rows overflow 22 free rows", async ($, on) => {
  const top = await busy($, on, 0)
  const window = windowOf(layout(top.tree))
  // A 4-row header (path, blank row, branch, counts) and the 2-row footer
  // leave 22 free rows, which hold Context and Limits whole, and 3 MCP rows.
  expect(window.slice(-3)).toEqual(['󰗡  server 0user · 3 tools', '󰗡  server 1user · 3 tools', '󰗡  server 2user · 3 tools'])
  expect(height(window)).toBe(22)
  expect(window.filter((size) => size === B)).toHaveLength(5)
  expect(window.filter((size) => size === R)).toHaveLength(2)
  // One stop per row: from MCP's third row (stop 14) the rest, 21 rows (Todo's
  // 8 whole) and the last blank row, fills the 22.
  expect(top.maxScroll).toBe(14)
})

test("#85's busy data scrolled to the end", async ($, on) => {
  const window = windowOf(layout((await busy($, on, 99)).tree))
  expect(window[0]).toBe('󰗡  server 2user · 3 tools')
  expect(window.slice(-2)).toEqual(['󰪞  planPlan · 0s', B])
  expect(height(window)).toBe(22)
})

const NAMES = ['a', 'b', 'c', 'd', 'e', 'f']
for (const { name, free, offset, expected } of [
  { name: 'all fit', free: 6, offset: 3, expected: { rows: NAMES, maxScroll: 0 } },
  { name: 'at the start', free: 4, offset: 0, expected: { rows: ['a', 'b', 'c', 'd'], maxScroll: 2, bar: { rows: 4, top: 0, size: 3 } } },
  { name: 'in the middle', free: 2, offset: 2, expected: { rows: ['c', 'd'], maxScroll: 4, bar: { rows: 2, top: 1, size: 1 } } },
  { name: 'past the end', free: 4, offset: 9, expected: { rows: ['c', 'd', 'e', 'f'], maxScroll: 2, bar: { rows: 4, top: 1, size: 3 } } },
  { name: 'one free row', free: 1, offset: 5, expected: { rows: ['f'], maxScroll: 5, bar: { rows: 1, top: 0, size: 1 } } },
  { name: 'no free row', free: 0, offset: 0, expected: { rows: [], maxScroll: 0 } },
]) {
  test(`scrollWindow shows the rows from the offset and a bar only when they don't fit: ${name}`, () => {
    expect(scrollWindow(NAMES.map((node) => ({ nodes: [node], height: 1 })), free, offset)).toEqual(expected)
  })
}

// A, its spacer, a; then the blank row, the rule, B, its spacer, b: 8 rows in 4 stops.
const STOPS = [
  { nodes: ['A', 't'], height: 1 + B },
  { nodes: ['a'], height: 1 },
  { nodes: ['g', '─', 'B', 't'], height: B + 1 + 1 + B },
  { nodes: ['b'], height: 1 },
]
for (const { name, free, offset, rows, maxScroll } of [
  { name: 'all fit', free: 8, offset: 0, rows: ['A', 't', 'a', 'g', '─', 'B', 't', 'b'], maxScroll: 0 },
  // 6 free rows hold A and a (3 rows) but not B's 4 more.
  { name: 'a stop that does not fit stays out whole', free: 6, offset: 0, rows: ['A', 't', 'a'], maxScroll: 1 },
  { name: 'the rest fills the window exactly', free: 6, offset: 1, rows: ['a', 'g', '─', 'B', 't', 'b'], maxScroll: 1 },
]) {
  test(`scrollWindow counts whole rows; a title stop carries its spacers: ${name}`, () => {
    expect(scrollWindow(STOPS, free, offset)).toMatchObject({ rows, maxScroll })
  })
}
