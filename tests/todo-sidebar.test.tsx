import type { ConfigRow, On, ToolInfo } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

import { stripOf } from '../hooks/plan'
import { drawSection } from '../hooks/section'
import type { SidebarData } from '../plugins/plugin'
import todo from '../plugins/todo'
import type { Todo, TodoItem } from '../types'
import { clientsAsTrees, drawOf, titleRow } from './clients'
import { answerStore } from './store'

// The `todo` Sidebar plugin: its rows with sample lists, and scenarios through
// register.tsx's hooks: Task tool calls draw rows, no task tools draws a hint,
// `session.start` sets CLAUDE_CODE_ENABLE_TODO_TOOLS, and Task tools keeps the
// task tools and a task-list section in Claude's prompt.

const DONE = '\u{f0133}'
const WAITING = '\u{f0130}'
const MOVING = '\u{f0a9e}' // the first frame
const STILL = '\u{f0aa3}'

type Status = TodoItem['status']
const listOf = (...items: [Status, string][]): Todo => ({
  tools: 'task',
  items: items.map(([status, subject], index) => ({ id: `${index + 1}`, subject, status })),
})
const numbered = (status: Status, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index): [Status, string] => [status, `task ${from + index}`])

const LONG = 'Add the passkey button to the sign-in form and show its errors'
// The 2 rows of the long name after its mark: 33 columns stay for the name.
const LONG_ROWS = ['Add the passkey button to the', '   sign-in form and show its errors']

const PANE = {
  surface: 'terminal',
  component: 'Pane',
  props: {
    title: 'Sidebar',
    isFocused: false,
    bodyColumns: 42,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

// Draws the section of `data` in a test Pane: its title, then its body, each row
// with its text and what a Button on it opens.
async function draw($: Engine, on: On, data: SidebarData, { tools = true, open = [] as string[], folded = false } = {}) {
  let items: (string | undefined)[] = []
  on('ui.render', { component: 'Pane', requestId: 'unit' }, async ($, e) => {
    const ui = clientsAsTrees($.ui.resolve(e))
    const { right, body } = drawSection(todo.section(data, { enable: true, tools }), folded, drawOf(ui, 36, open))
    items = body.map(({ item }) => item)
    return (
      <ui.Box flexDirection="column">
        <ui.Box key="title">{titleRow(ui, right)}</ui.Box>
        {body.map(({ node }, index) => (
          <ui.Box key={`line-${index}`}>{node}</ui.Box>
        ))}
      </ui.Box>
    )
  })
  const pane = await $.ui.mount({ ...PANE, plugin: 'test', requestId: 'unit' })
  const rows = await Promise.all(items.map(async (_, index) => (await pane.find({ type: 'Box', key: `line-${index}` }))?.text ?? ''))
  const title = (await pane.find({ type: 'Box', key: 'title' }))!.text.replace(' T:', '')
  const colorOf = async (text: string) => (await pane.find({ type: 'Text', text: new RegExp(`^${text}$`, 'u') }))?.props.color
  return { rows, items, title, colorOf }
}

const PLAN = listOf(
  ...numbered('completed', 1, 4),
  ['in_progress', LONG],
  ['pending', 'Check the full flow'],
  ['pending', 'Write the docs'],
)
// The rows below the strip and its blank row.
for (const { name, todo: list, open, expected } of [
  { name: 'a long name in progress', todo: PLAN, expected: [`${DONE}  task 4`, `${MOVING}  ${LONG_ROWS[0]}`, LONG_ROWS[1], `${WAITING}  Check the full flow`, `${WAITING}  Write the docs`, '↓ more'] },
  {
    name: 'a name in progress of 80 columns in 40 wide characters',
    todo: listOf(['in_progress', '漢字'.repeat(20)]),
    expected: [`${MOVING}  ${'漢字'.repeat(8)}`, `   ${'漢字'.repeat(8)}`, `   ${'漢字'.repeat(4)}`],
  },
  {
    name: 'wide words in progress break between words, and an emoji stays whole',
    todo: listOf(['in_progress', `${'修復'.repeat(4)} ${'確認'.repeat(3)} 👩‍💻👩‍💻 ok`]),
    expected: [`${MOVING}  ${'修復'.repeat(4)} ${'確認'.repeat(3)}`, '   👩‍💻👩‍💻 ok'],
  },
  {
    name: '2 items in progress',
    todo: listOf(['completed', 'a'], ['in_progress', 'b'], ['in_progress', 'c'], ['pending', 'd'], ['pending', 'e'], ['pending', 'f']),
    expected: [`${DONE}  a`, `${MOVING}  b`, `${MOVING}  c`, `${WAITING}  d`, `${WAITING}  e`, '↓ more'],
  },
  {
    name: 'none in progress: the first waiting item has its full name',
    todo: listOf(...numbered('completed', 1, 2), ['pending', LONG], ['pending', LONG], ['pending', 'c']),
    expected: [`${DONE}  task 2`, `${WAITING}  ${LONG_ROWS[0]}`, LONG_ROWS[1], `${WAITING}  ${LONG}`, '↓ more'],
  },
  { name: 'all done', todo: listOf(...numbered('completed', 1, 3)), expected: [`${DONE}  all done`, '↓ more'] },
  { name: 'all done, with 1 item', todo: listOf(...numbered('completed', 1, 1)), expected: [`${DONE}  all done`] },
  {
    name: 'an item in progress after more than 8 items',
    todo: listOf(...numbered('completed', 1, 13), ['in_progress', 'now'], ...numbered('pending', 15, 24)),
    expected: [`${DONE}  task 13`, `${MOVING}  now`, `${WAITING}  task 15`, `${WAITING}  task 16`, '↓ more'],
  },
  { name: 'no item is hidden', todo: listOf(['in_progress', 'a'], ['pending', 'b'], ['pending', 'c']), expected: [`${MOVING}  a`, `${WAITING}  b`, `${WAITING}  c`] },
  {
    name: 'open: all items in list order, 1 row each',
    todo: PLAN,
    open: ['more:items'],
    expected: [...[1, 2, 3, 4].map((n) => `${DONE}  task ${n}`), `${MOVING}  ${LONG}`, `${WAITING}  Check the full flow`, `${WAITING}  Write the docs`, '↑ less'],
  },
]) {
  test(`the body of Todo: ${name}`, async ($, on) => {
    const { rows } = await draw($, on, { todo: list, mainTurn: true }, { ...(open && { open }) })
    expect(rows.slice(1)).toEqual([' ', ...expected])
  })
}

test('the marks and the names have their colors, and the strip those of its parts', async ($, on) => {
  const { rows, colorOf, title } = await draw($, on, { todo: listOf(['completed', 'a'], ['in_progress', 'b'], ['pending', 'c']), mainTurn: true })
  expect(rows[0]).toBe('━━━━━━━━━━━ ━━━━━━━━━━━ ────────────')
  const texts = [DONE, 'a', MOVING, 'b', WAITING, 'c', '─{12}']
  expect(await Promise.all(texts.map(colorOf))).toEqual(['success', 'inactive', 'warning', 'text', 'subtle', 'inactive', 'subtle'])
  expect(title).toBe('1/3')
})

// cspell:ignore ddddnww dndwddww
for (const { name, parts, width, expected } of [
  { name: 'uneven parts fill the row', parts: 'ddddnww', width: 36, expected: 'd4 d4 d4 d5 n4 w4 w5' },
  { name: '1 part', parts: 'n', width: 36, expected: 'n36' },
  { name: 'the last count with a gap', parts: 'dnw', width: 5, expected: 'd1 n1 w1' },
  { name: 'no room for a gap', parts: 'dnw', width: 4, expected: 'd1n1w2' },
  { name: 'items share a column: in progress, then waiting, then done', parts: 'dndwddww', width: 4, expected: 'n1w1d1w1' },
]) {
  test(`the strip has a part for each item: ${name}`, () => {
    const NAMES = { d: 'done', n: 'in-progress', w: 'waiting' } as const
    const strip = stripOf([...parts].map((letter) => NAMES[letter as keyof typeof NAMES]), width)
    // Each part as its first letter, or `w`, and its columns; then its gap.
    expect(strip.map(({ part, text }) => `${part === 'in-progress' ? 'n' : part[0]}${text.trimEnd().length}${text.endsWith(' ') ? ' ' : ''}`).join('')).toBe(expected)
    expect(strip.reduce((sum, { text }) => sum + text.length, 0)).toBe(width)
  })
}

for (const { name, todo: list, tools, expected } of [
  { name: 'before the first read', todo: undefined, tools: true, expected: [] },
  { name: 'an empty list', todo: listOf(), tools: true, expected: ['no tasks yet'] },
  { name: 'no task tools with Task tools on', todo: { tools: 'none' as const, items: [] }, tools: true, expected: ['no task tools in this session'] },
  { name: 'no task tools with Task tools off', todo: { tools: 'none' as const, items: [] }, tools: false, expected: ['no task tools on this model', 'turn on ctui Task tools in /ctui'] },
]) {
  test(`with no items, Todo has a text and no count: ${name}`, async ($, on) => {
    const { rows, title } = await draw($, on, { ...(list && { todo: list }) }, { tools })
    expect({ rows, title }).toEqual({ rows: expected, title: '' })
  })
}

for (const { name, data, expected } of [
  { name: 'in a turn', data: { todo: PLAN, mainTurn: true }, expected: `${MOVING}  1  ${DONE}  4  ${WAITING}  2` },
  { name: 'between turns', data: { todo: PLAN }, expected: `${STILL}  1  ${DONE}  4  ${WAITING}  2` },
  { name: 'a state with no items', data: { todo: listOf(['completed', 'a'], ['pending', 'b']) }, expected: `${DONE}  1  ${WAITING}  1` },
  { name: 'an empty list', data: { todo: listOf() }, expected: '' },
]) {
  test(`folded, the title counts in progress, done and waiting: ${name}`, async ($, on) => {
    expect((await draw($, on, data, { folded: true })).title).toBe(expected)
  })
}

// Scenario: the Sidebar through register.tsx's hooks.

type Task = { id: string; subject: string; status: 'pending' | 'in_progress' | 'completed' }

// The world beneath the plugin: a session outside any repo, the tool list,
// a Task store answering the Task tools, and an environment `$.env.set` writes.
// `world.callers` records whose call reached each Task tool: `ctui` for its own.
function host(
  on: On,
  world: {
    tools: string[]
    tasks: Task[]
    env: Record<string, string | undefined>
    callers?: string[]
    // The active user custom `/theme`'s file, when a test sets one.
    theme?: { path: string; file: string; mtimeMs: number }
  },
) {
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/srv/x' }))
  on('session.version', () => ({ value: { version: '2.1.358' } }))
  on('agent.list', () => ({ value: [] }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: { window: 200000 }, rateLimits: [], cost: { usd: 0 } },
  }))
  on('session.messages', () => ({ value: [] }))
  on('turn.step', async function* (_, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'tool_use' as const, usage: null }
  })
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('process.run', () => ({
    value: { exitCode: 128, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  on('fs.exists', () => ({ value: false }))
  on('fs.stat', (_, e) => {
    const theme = world.theme
    if (!theme || e.path !== theme.path) throw new Error('ENOENT')
    return { value: { kind: 'file' as const, size: theme.file.length, mtimeMs: theme.mtimeMs, isLink: false } }
  })
  on('fs.read', (_, e) => ({ value: e.path === world.theme?.path ? world.theme.file : '{}' }))
  on('env.get', (_, e) => ({ value: world.env[e.name] }))
  on('env.set', (_, e) => {
    world.env[e.name] = e.value
    return { value: {} }
  })
  on('tool.list', () => ({
    value: world.tools.map((name): ToolInfo => ({ name, description: '', mcp: false })),
  }))
  // Answers as core does, with the text the model reads.
  on('tool.call', { tool: 'TaskCreate' }, (_, e, next) => {
    world.callers?.push(next.origin.plugin)
    const task = { id: String(world.tasks.length + 1), subject: e.subject, status: 'pending' as const }
    world.tasks.push(task)
    return {
      result: { task: { id: task.id, subject: task.subject } },
      text: `Task #${task.id} created successfully: ${task.subject}`,
    }
  })
  on('tool.call', { tool: 'TaskUpdate' }, (_, e, next) => {
    world.callers?.push(next.origin.plugin)
    const task = world.tasks.find((t) => t.id === e.taskId)
    if (task && e.status && e.status !== 'deleted') task.status = e.status
    return {
      result: { success: true, taskId: e.taskId, updatedFields: ['status'] },
      text: `Updated task #${e.taskId} status`,
    }
  })
  on('tool.call', { tool: 'TaskList' }, () => {
    if (!world.tools.includes('TaskList')) throw new Error('no tool named "TaskList" in this session')
    return { result: { tasks: world.tasks.map((task) => ({ ...task, blockedBy: [] })) } }
  })
}

const start = ($: Engine) => $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })

// A step of the main turn, or of a subagent's; the turn then runs until `endTurn`.
async function step($: Engine, agentId?: string) {
  for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1, ...(agentId && { agentId }) }));
}
const endTurn = ($: Engine, reason: 'answer' | 'aborted' = 'answer', agentId?: string) =>
  $.turn.complete({ answer: '', durationMs: 1, isAborted: reason === 'aborted', turnId: 't1', reason, ...(agentId && { agentId }) })

// The Todo section: its count, and the rows below the strip.
async function sidebarOf($: Engine, props: { isFocused?: boolean; scroll?: { offset: number; bodyRows: number } } = {}) {
  const pane = await $.ui.mount({ ...PANE, plugin: 'ctui', requestId: 'sidebar', props: { ...PANE.props, ...props } })
  const keys = async () => (await pane.findAll({ type: 'Client' })).map(({ key }) => String(key)).filter((key) => key.startsWith('row-todo'))
  const lines = async () => Promise.all((await keys()).map(async (key) => (await pane.find({ type: 'Box', in: key }))?.text ?? ''))
  return {
    pane,
    keys,
    lines,
    rows: async () => (await lines()).slice(2),
    text: async (text: string | RegExp) => (await pane.find({ type: 'Text', text }))?.text,
    // The header's count or folded summary, drawn in its title row's Client.
    count: async () => (await pane.findAll({ type: 'Text', in: 'foldrow-todo' }))[1]?.text,
  }
}

test('TaskCreate and TaskUpdate draw rows with the names of the items, not their activeForm', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world = { tools: ['TaskCreate', 'TaskList', 'TaskUpdate'], tasks: [], env: {} }
  host(on, world)
  await start($)
  await clock.settle()
  const { pane, rows, count, text } = await sidebarOf($)
  expect(await rows()).toEqual([])
  expect(await text('no tasks yet')).toBe('no tasks yet')
  expect(await count()).toBeUndefined()

  await step($)
  await $.tool.call({ tool: 'TaskCreate', subject: 'alpha', description: 'a', activeForm: 'Doing alpha' })
  await $.tool.call({ tool: 'TaskCreate', subject: 'beta', description: 'b' })
  await $.tool.call({ tool: 'TaskUpdate', taskId: '1', status: 'in_progress' })
  await clock.settle()
  await pane.redraw()
  expect(await rows()).toEqual([`${MOVING}  alpha`, `${WAITING}  beta`])

  await $.tool.call({ tool: 'TaskUpdate', taskId: '1', status: 'completed' })
  await $.tool.call({ tool: 'TaskUpdate', taskId: '2', status: 'in_progress', activeForm: 'Doing beta' })
  await clock.settle()
  await pane.redraw()
  expect(await rows()).toEqual([`${DONE}  alpha`, `${MOVING}  beta`])
  expect(await count()).toBe('1/2')
  await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'fold-todo' })
  expect(await count()).toBe(`${MOVING}  1  ${DONE}  1`)
})

// 4 done items, one in progress with a name of 2 rows, and 2 that wait.
const PLAN_TASKS: Task[] = PLAN.items.map(({ id, subject, status }) => ({ id: id!, subject, status }))
const CLOSED = [`${DONE}  task 4`, `${STILL}  ${LONG_ROWS[0]}`, LONG_ROWS[1]!, `${WAITING}  Check the full flow`, `${WAITING}  Write the docs`, '↓ more']

async function plan($: Engine, on: On, tasks: Task[] = PLAN_TASKS, props?: Parameters<typeof sidebarOf>[1]) {
  const clock = mock.clock(on, { now: 0 })
  host(on, { tools: ['TaskList', 'TaskUpdate'], tasks, env: {} })
  await start($)
  await clock.settle()
  return { clock, ...(await sidebarOf($, props)) }
}

test('a click on each row of the body opens the list, and a click on each row of the open list closes it', async ($, on) => {
  const { pane, keys, rows } = await plan($, on)
  expect(await rows()).toEqual(CLOSED)
  const click = async (key: string) => {
    await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: key })
    await pane.redraw()
  }
  const closedKeys = await keys()
  expect(closedKeys).toHaveLength(8)
  await click(closedKeys[0]!)
  const openKeys = await keys()
  expect(await rows()).toEqual([...[1, 2, 3, 4].map((n) => `${DONE}  task ${n}`), `${STILL}  ${LONG}`, `${WAITING}  Check the full flow`, `${WAITING}  Write the docs`, '↑ less'])
  await click(openKeys[0]!)
  for (const key of closedKeys) {
    await click(key)
    expect((await rows()).at(-1), key).toBe('↑ less')
    await click(openKeys.at(-1)!)
    expect((await rows()).at(-1), key).toBe('↓ more')
  }
  for (const key of openKeys) {
    await click(closedKeys[0]!)
    await click(key)
    expect((await rows()).at(-1), key).toBe('↓ more')
  }
})

test('with no hidden item, a click changes nothing and no row lights', async ($, on) => {
  const { pane, keys, lines } = await plan($, on, PLAN_TASKS.slice(3, 6))
  const before = await lines()
  expect(before).toHaveLength(6)
  for (const key of await keys()) {
    await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: key })
    await pane.redraw()
    expect(await lines(), key).toEqual(before)
    expect((await pane.find({ type: 'Box', in: key }))?.props.hover, key).toBeUndefined()
  }
})

test('while the Sidebar has the keyboard, one Button on ↓ more opens the list', async ($, on) => {
  const { pane, rows } = await plan($, on, PLAN_TASKS, { isFocused: true })
  const buttons = (await pane.findAll({ type: 'Button' })).map(({ key }) => String(key)).filter((key) => key.startsWith('open-todo'))
  expect(buttons).toEqual(['open-todo/more:items'])
  await pane.press({ key: buttons[0]! })
  await pane.redraw()
  expect((await rows()).at(-1)).toBe('↑ less')
})

test('each line of a long name is one row for the scroll', { options: { order: 'todo,context' } }, async ($, on) => {
  // A window too low for the section.
  const { pane, lines } = await plan($, on, PLAN_TASKS, { scroll: { offset: 0, bodyRows: 14 } })
  const firstLines: (string | undefined)[] = []
  // The title is the first stop, then the strip and the blank row.
  for (let i = 0; i < 6; i++) {
    await $.ui.scroll({ component: 'Pane', requestId: 'sidebar', offset: 0, by: 1, bodyRows: 14, contentRows: 14, origin: { kind: 'person' } })
    await pane.redraw()
    firstLines.push((await lines())[0])
  }
  expect(firstLines.slice(2)).toEqual(CLOSED.slice(0, 4))
})

for (const { name, reason } of [
  { name: 'ends', reason: 'answer' as const },
  { name: 'is interrupted', reason: 'aborted' as const },
]) {
  test(`the mark moves only while the main turn runs, also folded: the turn ${name}`, async ($, on) => {
    const { clock, pane, rows, count } = await plan($, on, [{ id: '1', subject: 'alpha', status: 'in_progress' }])
    // The mark now and 2 frames later, then the same of the folded title.
    const marks = async () => {
      await clock.settle()
      await pane.redraw()
      const seen: string[] = []
      for (const read of [async () => (await rows())[0], count]) {
        for (let i = 0; i < 2; i++) {
          seen.push([...(await read())!][0]!)
          await pane.advance(200)
        }
        await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'foldrow-todo' })
      }
      return seen
    }
    const still = [STILL, STILL, STILL, STILL]
    expect(await marks()).toEqual(still)
    // A subagent that works, and one that ends, change nothing.
    await step($, 'a1')
    expect(await marks()).toEqual(still)
    await step($)
    await endTurn($, 'answer', 'a1')
    const moving = await marks()
    expect(moving[0]).not.toBe(moving[1])
    expect(moving[2]).not.toBe(moving[3])
    await endTurn($, reason)
    expect(await marks()).toEqual(still)
  })
}

const FRAMES = ['󰪞', '󰪟', '󰪠', '󰪡', '󰪢', '󰪣', '󰪤', '󰪥']

// The `/config` theme row, and Omarchy's generated `/theme` file, trimmed:
// `inverseText` is the background and `text` the foreground (tests/themes.test.tsx).
const THEME_ROW: ConfigRow = {
  key: 'theme',
  label: 'Theme',
  kind: 'choice',
  value: 'inherit',
  options: ['inherit'],
  provider: { plugin: 'ctui', tier: 'user' },
  isLocked: false,
}
const omarchy = (background: string, foreground: string) =>
  JSON.stringify({ name: 'Omarchy', base: 'dark', overrides: { text: foreground, inverseText: background } })

// The after-state of a `/theme` switch, which the live check
// `todo/spinner-focused` drives live. Under `inherit`
// the role is the `/theme`'s own, so after a switch the spinner turns in the new
// theme's `warning`.
test('after a /theme switch the spinner keeps turning in the new theme’s warning', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  // The active `/theme`, a user custom theme Claude Code keeps in its config dir.
  const theme = {
    slug: 'everforest',
    path: '/home/a/.claude/themes/everforest.json',
    file: omarchy('#2d353b', '#d3c6aa'),
    mtimeMs: 1,
  }
  host(on, { tools: ['TaskCreate', 'TaskList', 'TaskUpdate'], tasks: [], env: { HOME: '/home/a' }, theme })
  on('config.list', () => ({ value: [{ ...THEME_ROW, value: `custom:${theme.slug}` }] }))
  await start($)
  await clock.settle()
  const { pane, rows } = await sidebarOf($)
  await step($)
  await $.tool.call({ tool: 'TaskCreate', subject: 'alpha', description: 'a' })
  await $.tool.call({ tool: 'TaskUpdate', taskId: '1', status: 'in_progress' })
  await clock.settle()
  await pane.redraw()
  const mark = async () => (await pane.find({ type: 'Client', key: 'row-todo#2/more:items' }))?.props.props as { mark: unknown } | undefined
  const background = async () => ((await pane.drawn()) as { props: { backgroundColor?: string } }).props.backgroundColor
  expect((await mark())?.mark).toEqual({ frames: FRAMES, still: STILL, ms: 100, color: 'warning' })
  expect(await background()).toBe('#373e42')

  // `/theme`: Catppuccin Latte, whose glass ctui mixes to #e5e7ed.
  Object.assign(theme, {
    slug: 'latte',
    path: '/home/a/.claude/themes/latte.json',
    file: omarchy('#eff1f5', '#4c4f69'),
    mtimeMs: 2,
  })
  await clock.advance(1000)
  await pane.redraw()
  expect(await background()).toBe('#e5e7ed')
  // The mark still turns, its color the new theme's `warning`.
  expect((await mark())?.mark).toEqual({ frames: FRAMES, still: STILL, ms: 100, color: 'warning' })
  expect(await rows()).toEqual([`${FRAMES[0]}  alpha`])
})

// The title row turns its mark on its own surface clock, as the row's spinner
// does: `state.get` is what each Sidebar render reads its data with.
test('a folded title moves its mark while an item is in progress, with no Sidebar redraw', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const tasks: Task[] = [{ id: '1', subject: 'alpha', status: 'in_progress' }]
  host(on, { tools: ['TaskList', 'TaskUpdate'], tasks, env: {} })
  let reads = 0
  on('state.get', ($, e, next) => {
    reads++
    return next(e)
  })
  await start($)
  await step($)
  await clock.settle()
  const { pane, count } = await sidebarOf($)
  await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'foldrow-todo' })
  const drawn = [await count()]
  const before = reads
  for (let i = 0; i < 8; i++) {
    await pane.advance(100)
    drawn.push((await pane.findAll({ type: 'Text', in: 'foldrow-todo' }))[1]?.text)
  }
  expect(drawn).toEqual([...FRAMES, FRAMES[0]].map((frame) => `${frame}  1`))
  expect(reads).toBe(before)
  await pane.redraw()
  expect(reads).toBeGreaterThan(before)

  // A click on any cell of the row still folds, the moving mark's included.
  const arrow = async () => (await pane.find({ in: 'fold-todo' }))?.text
  for (let x = 0; x < 37; x++) {
    await pane.pointer({ type: 'down', x, y: 0, button: 'left', in: 'foldrow-todo' })
    expect(await arrow(), `cell ${x}`).toBe(x % 2 ? '▶\uFE0E' : '▼')
  }
  await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'foldrow-todo' })

  // The end of the work ends the motion.
  await $.tool.call({ tool: 'TaskUpdate', taskId: '1', status: 'completed' })
  await clock.settle()
  await pane.redraw()
  expect(await count()).toBe('󰄳  1')
  await pane.advance(300)
  expect(await count()).toBe('󰄳  1')
})

test('with reduced motion the marks stand still, folded and expanded, and move again without it', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  host(on, { tools: ['TaskList'], tasks: [{ id: '1', subject: 'alpha', status: 'in_progress' }], env: {} })
  await start($)
  await step($)
  await clock.settle()
  const { pane, rows } = await sidebarOf($)
  const row = async () => (await rows())[0]
  const title = async () => (await pane.findAll({ type: 'Text', in: 'foldrow-todo' }))[1]?.text
  const fold = () => pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'foldrow-todo' })
  const marks = async (read: () => Promise<string | undefined>) => {
    const seen: (string | undefined)[] = []
    for (let i = 0; i < 3; i++) {
      seen.push(await read())
      await pane.advance(100)
    }
    return seen
  }
  await pane.setMotionReduced(true)
  expect(await marks(row)).toEqual(['󰪣  alpha', '󰪣  alpha', '󰪣  alpha'])
  await fold()
  expect(await marks(title)).toEqual(['󰪣  1', '󰪣  1', '󰪣  1'])
  await pane.setMotionReduced(false)
  expect(await marks(title)).toEqual(['󰪞  1', '󰪟  1', '󰪠  1'])
  // The setting can also change while the mark moves.
  await pane.setMotionReduced(true)
  expect(await marks(title)).toEqual(['󰪣  1', '󰪣  1', '󰪣  1'])
})

test('a folded summary too wide for its row closes each gap to 1 space', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const tasks: Task[] = [
    { id: '1', subject: 'alpha', status: 'completed' },
    { id: '2', subject: 'beta', status: 'in_progress' },
    { id: '3', subject: 'gamma', status: 'pending' },
  ]
  host(on, { tools: ['TaskList'], tasks, env: {} })
  await start($)
  await clock.settle()
  const { pane } = await sidebarOf($)
  await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'foldrow-todo' })
  const title = async () => (await pane.findAll({ type: 'Text', in: 'foldrow-todo' }))[1]?.text
  // ` Todo:` and a column take 7, the three terms with their gaps 16.
  await pane.resize({ columns: 23, rows: 1, in: 'foldrow-todo' })
  expect(await title()).toBe('󰪣  1  󰄳  1  󰄰  1')
  await pane.resize({ columns: 22, rows: 1, in: 'foldrow-todo' })
  expect(await title()).toBe('󰪣 1 󰄳 1 󰄰 1')
})

test('a list held before session.start draws at once, as after --resume or a reload', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const tasks: Task[] = [
    { id: '1', subject: 'alpha', status: 'completed' },
    { id: '2', subject: 'beta', status: 'pending' },
  ]
  host(on, { tools: ['TaskList'], tasks, env: {} })
  await start($)
  await clock.settle()
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual(['󰄳  alpha', '󰄰  beta'])
})

test('/model to a model with the tools loads the list within a second', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world = { tools: [] as string[], tasks: [{ id: '1', subject: 'alpha', status: 'pending' as const }], env: {} }
  host(on, world)
  await start($)
  await clock.settle()
  const { pane, rows, text } = await sidebarOf($)
  expect(await text('no task tools in this session')).toBeDefined()
  world.tools = ['TaskList']
  await clock.advance(1000)
  await pane.redraw()
  expect(await rows()).toEqual(['󰄰  alpha'])
  expect(await text('no task tools in this session')).toBeUndefined()
})

test('no task tools with Task tools on: the session has none', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  host(on, { tools: ['Bash'], tasks: [], env: {} })
  await start($)
  await clock.settle()
  const { rows, text } = await sidebarOf($)
  expect(await rows()).toEqual([])
  expect(await text('no task tools in this session')).toBeDefined()
})

test('no task tools with Task tools off: turn them on in /config', { options: { todo_tools: false } }, async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  host(on, { tools: ['Bash'], tasks: [], env: {} })
  await start($)
  await clock.settle()
  const { text } = await sidebarOf($)
  expect(await text('no task tools on this model')).toBeDefined()
  expect(await text('turn on ctui Task tools in /ctui')).toBeDefined()
})

test('TodoWrite feeds the list when the Task tools are off', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  host(on, { tools: ['TodoWrite'], tasks: [], env: {} })
  on('tool.call', { tool: 'TodoWrite' }, (_, e) => ({ result: { oldTodos: [], newTodos: e.todos } }))
  await start($)
  await clock.settle()
  const { pane, rows } = await sidebarOf($)
  await $.tool.call({
    tool: 'TodoWrite',
    todos: [
      { content: 'alpha', status: 'completed', activeForm: 'Doing alpha' },
      { content: 'beta', status: 'in_progress', activeForm: 'Doing beta' },
    ],
  })
  await clock.settle()
  await pane.redraw()
  expect(await rows()).toEqual(['󰄳  alpha', `${STILL}  beta`])
})

// Hiding Claude Code's own list (MEMORY.md "While docked with Todo on, ctui runs
// Claude's task calls itself to hide Claude Code's list"): ctui's own call
// answers with `{ result }` alone, and core's `next(e)` with its text.

const CREATE = { tool: 'TaskCreate', subject: 'alpha', description: 'a', activeForm: 'Doing alpha' } as const
const UPDATE = { tool: 'TaskUpdate', taskId: '1', status: 'in_progress' } as const

// `beneath` registers more hooks beneath the plugin before the session starts.
async function taskWorld($: Engine, on: On, beneath?: () => void) {
  const clock = mock.clock(on, { now: 0 })
  const world = { tools: ['TaskCreate', 'TaskList', 'TaskUpdate'], tasks: [] as Task[], env: {}, callers: [] as string[] }
  beneath?.()
  host(on, world)
  await start($)
  await clock.settle()
  return { clock, world }
}

test('docked with Todo on, ctui runs TaskCreate and TaskUpdate itself and answers { result } alone', async ($, on) => {
  const { clock, world } = await taskWorld($, on)
  const { pane, rows } = await sidebarOf($)
  expect(await $.tool.call(CREATE)).toEqual({ result: { task: { id: '1', subject: 'alpha' } } })
  expect(await $.tool.call(UPDATE)).toEqual({ result: { success: true, taskId: '1', updatedFields: ['status'] } })
  expect(world.callers).toEqual(['ctui', 'ctui'])
  await clock.settle()
  await pane.redraw()
  expect(await rows()).toEqual([`${STILL}  alpha`])
})

test('docked, then seated inline, a task call goes on to core', async ($, on) => {
  const { clock, world } = await taskWorld($, on, () => on('ui.close', () => ({ value: undefined })))
  const { pane } = await sidebarOf($)
  await pane.unmount()
  await $.ui.mount({ ...PANE, plugin: 'ctui', requestId: 'sidebar', props: { ...PANE.props, placement: 'inline' } })
  expect((await $.tool.call(CREATE)).text).toBe('Task #1 created successfully: alpha')
  expect(world.callers).not.toContain('ctui')
  await clock.settle()
})

test('with Todo off, a task call goes on to core', { options: { todo_enable: false } }, async ($, on) => {
  const { world } = await taskWorld($, on)
  await sidebarOf($)
  await $.tool.call(CREATE)
  await $.tool.call(UPDATE)
  expect(world.callers).not.toContain('ctui')
})

test('after another session turns the Sidebar off, the pane closes and a task call goes on to core', async ($, on) => {
  const entries: Record<string, unknown> = {}
  const closes: string[] = []
  const { clock, world } = await taskWorld($, on, () => {
    answerStore(on, { entries })
    on('ui.panes', () => ({ value: [{ id: 'sidebar', title: 'Sidebar', isShown: true, isFocused: false, isPlaced: true }] }))
    on('ui.close', (_, e) => {
      closes.push(e.id)
      return { value: undefined }
    })
  })
  const { pane } = await sidebarOf($)
  await pane.unmount()
  entries.settings = { sidebar: false }
  await clock.advance(1000)
  expect(closes).toEqual(['sidebar'])
  await $.tool.call(CREATE)
  expect(world.callers).not.toContain('ctui')
})

test('a subagent’s task call goes on to core', async ($, on) => {
  const { clock, world } = await taskWorld($, on)
  await sidebarOf($)
  const subagent = { agentId: 'a1' }
  await $.tool.call({ ...CREATE, ...subagent })
  expect(world.callers).not.toContain('ctui')
  await clock.settle()
})

test('docked, a deny from ctui’s own call passes through unchanged', async ($, on) => {
  const { world } = await taskWorld($, on, () => on('tool.call', { tool: 'TaskCreate' }, () => ({ deny: 'no tasks here' })))
  await sidebarOf($)
  expect(await $.tool.call(CREATE)).toEqual({ deny: 'no tasks here' })
  expect(world.tasks).toEqual([])
})

test('after the Sidebar was docked and now waits unplaced, a task call goes on to core', async ($, on) => {
  const { clock, world } = await taskWorld($, on, () => {
    on('ui.render', { component: 'SessionMode' }, ($, e) => {
      const { Box } = $.ui.resolve(e)
      return <Box />
    })
    on('ui.panes', () => ({
      value: [{ id: 'sidebar', title: 'Sidebar', isShown: true, isFocused: false, isPlaced: false }],
    }))
  })
  // Drawn docked once, then undrawn as it waits.
  const { pane } = await sidebarOf($)
  await pane.unmount()
  const site = await $.ui.mount({
    plugin: 'ctui',
    surface: 'terminal',
    component: 'SessionMode',
    props: { modes: [] },
    viewport: { columns: 130, rows: 40, isFullscreen: true },
  })
  await site.unmount()
  await clock.settle()
  expect((await $.tool.call(CREATE)).text).toBe('Task #1 created successfully: alpha')
  expect(world.callers).not.toContain('ctui')
  await clock.settle()
})

// `todoEnvSet` beneath the plugin, as `$.state` holds it across a reload:
// `ours` is what an earlier load recorded.
function envState(on: On, ours?: boolean) {
  const box = { ours }
  on('state.get', async ($, e, next) =>
    e.key === 'todoEnvSet' ? { value: { value: box.ours, version: 0 } } : next(e),
  )
  on('state.set', async ($, e, next) => {
    if (e.key === 'todoEnvSet') box.ours = e.value as boolean
    return next(e)
  })
  return box
}

const env = (value?: string): Record<string, string | undefined> =>
  value === undefined ? {} : { CLAUDE_CODE_ENABLE_TODO_TOOLS: value }

test('session.start sets CLAUDE_CODE_ENABLE_TODO_TOOLS when it is unset', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world = { tools: [], tasks: [], env: env() }
  host(on, world)
  const state = envState(on)
  await start($)
  await clock.settle()
  expect(world.env.CLAUDE_CODE_ENABLE_TODO_TOOLS).toBe('1')
  expect(state.ours).toBe(true)
})

test('session.start keeps a value the person set', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world = { tools: [], tasks: [], env: env('0') }
  host(on, world)
  const state = envState(on)
  await start($)
  await clock.settle()
  expect(world.env.CLAUDE_CODE_ENABLE_TODO_TOOLS).toBe('0')
  expect(state.ours).toBeUndefined()
})

test('Task tools off keeps a value the person set', { options: { todo_tools: false } }, async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world = { tools: [], tasks: [], env: env('1') }
  host(on, world)
  envState(on)
  await start($)
  await clock.settle()
  expect(world.env.CLAUDE_CODE_ENABLE_TODO_TOOLS).toBe('1')
})

test('Task tools off after ctui set the variable unsets it', { options: { todo_tools: false } }, async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world = { tools: [], tasks: [], env: env('1') }
  host(on, world)
  const state = envState(on, true)
  await start($)
  await clock.settle()
  expect(world.env.CLAUDE_CODE_ENABLE_TODO_TOOLS).toBeUndefined()
  expect(state.ours).toBe(false)
})

// The pin (MEMORY.md "The `todo` Sidebar plugin turns the task tools on by
// default"): with Task tools on, TaskCreate, TaskUpdate and TodoWrite are kept
// in Claude's prompt, so their own text nudges Claude to keep a list.

// Each tool as core describes it on 2.1.292: every task tool deferred.
const DESCRIBED = ['TaskCreate', 'TaskUpdate', 'TodoWrite', 'TaskList', 'TaskGet', 'TaskStop'].map((tool) => ({
  tool,
  description: `${tool} text`,
  isDeferred: true as const,
  provider: { plugin: 'engine', tier: 'core' as const },
}))

// Starts a session with core answering `tool.describe` and `ui.invalidate`
// recorded, and returns what each tool comes back as, by name.
async function describeWorld($: Engine, on: On) {
  const invalidated: string[] = []
  on('ui.invalidate', (_, e) => {
    invalidated.push(e.event)
    return { value: undefined }
  })
  on('tool.describe', (_, e) => ({ description: e.description, ...(e.isDeferred && { isDeferred: true }) }))
  const clock = mock.clock(on, { now: 0 })
  host(on, { tools: ['TaskCreate', 'TaskList', 'TaskUpdate'], tasks: [], env: {} })
  await start($)
  await clock.settle()
  const answers = Object.fromEntries(await Promise.all(DESCRIBED.map(async (e) => [e.tool, await $.tool.describe(e)])))
  return { answers, invalidated }
}

test('Task tools on keeps TaskCreate, TaskUpdate and TodoWrite in the prompt', async ($, on) => {
  const { answers } = await describeWorld($, on)
  expect(answers.TaskUpdate).toEqual({ description: 'TaskUpdate text', isDeferred: false })
  // The tools that start a list also carry the 2+ outcomes rule after their own text.
  for (const tool of ['TaskCreate', 'TodoWrite']) {
    expect(answers[tool]).toEqual({
      description: `${tool} text\n\nUse this for any request with 2 or more outcomes the user named, even when one command or edit could do several of them; make the list before the first tool call. A request for one outcome gets no list.`,
      isDeferred: false,
    })
  }
  for (const tool of ['TaskList', 'TaskGet', 'TaskStop']) {
    expect(answers[tool]).toEqual({ description: `${tool} text`, isDeferred: true })
  }
})

test('Task tools off pins nothing', { options: { todo_tools: false } }, async ($, on) => {
  const { answers } = await describeWorld($, on)
  for (const { tool } of DESCRIBED) expect(answers[tool]).toEqual({ description: `${tool} text`, isDeferred: true })
})

// The test kit doesn't reload: `session.start` with the new options is the reload.
test('a reload invalidates tool.describe, so a Task tools change applies', { options: { todo_tools: false } }, async ($, on) => {
  const { invalidated } = await describeWorld($, on)
  expect(invalidated).toContain('tool.describe')
})

// The section: with Task tools on and a tool that starts a list in the
// request, ctui appends `ctui:todo` to the system prompt.

const TASK_SECTION = `# Task list
The user follows your progress in a task list shown beside the conversation. Count what the user asked for, not your own moves: reading, searching, editing and checking one change are not separate steps, so a request for one outcome — one file's edit, one command, one question answered — gets no list. A request for 2 or more outcomes the user named, even a short one (a rename, then a README, then a line count; several files or fixes; a delegated agent; a build and then its tests), gets one task per outcome as your first action, created with TaskCreate before reading files or delegating. Set each task in_progress with TaskUpdate when you start it and completed as soon as it is done.`

// Starts a session with core composing a one-section prompt, and returns the
// sections composed for a request offering `tools`.
async function composeWorld($: Engine, on: On, tools: string[]) {
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'You are Claude.', scope: 'shared' }] }))
  const clock = mock.clock(on, { now: 0 })
  host(on, { tools, tasks: [], env: {} })
  await start($)
  await clock.settle()
  const facts = { model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['terminal'] as const }
  return (await $.prompt.compose({ ...facts, tools, outputStyle: null, traits: [] })).sections
}

test('Task tools on with TaskCreate ends the prompt with the task list section', async ($, on) => {
  const sections = await composeWorld($, on, ['Read', 'TaskCreate', 'TaskList', 'TaskUpdate'])
  expect(sections.map((section) => section.id)).toEqual(['intro', 'ctui:todo'])
  expect(sections.at(-1)).toEqual({ id: 'ctui:todo', text: TASK_SECTION, scope: 'session' })
})

test('with TodoWrite the section names TodoWrite', async ($, on) => {
  const sections = await composeWorld($, on, ['Read', 'TodoWrite'])
  expect(sections.at(-1)?.text).toBe(
    TASK_SECTION.replace('with TaskCreate', 'with TodoWrite').replace('with TaskUpdate', 'with TodoWrite'),
  )
})

test('no section without TaskCreate or TodoWrite', async ($, on) => {
  const sections = await composeWorld($, on, ['Read', 'TaskList'])
  expect(sections.map((section) => section.id)).toEqual(['intro'])
})

test('Task tools off adds no section', { options: { todo_tools: false } }, async ($, on) => {
  const sections = await composeWorld($, on, ['Read', 'TaskCreate', 'TaskList', 'TaskUpdate'])
  expect(sections.map((section) => section.id)).toEqual(['intro'])
})
