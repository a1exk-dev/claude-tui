import type { ConfigRow, On, ToolInfo } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

import { colors } from '../plugins/colors'
import todo from '../plugins/todo'
import type { Todo } from '../types'
import { clientsAsTrees, titleRow } from './clients'
import { answerStore } from './store'

// The `todo` Sidebar plugin: its view with sample lists, and scenarios through
// register.tsx's hooks: Task tool calls draw rows, no task tools draws a hint,
// `session.start` sets CLAUDE_CODE_ENABLE_TODO_TOOLS, and Task tools keeps the
// task tools and a task-list section in Claude's prompt.

const LIST: Todo = {
  tools: 'task',
  items: [
    { id: '1', subject: 'Write the parser', status: 'completed' },
    { id: '2', subject: 'Run the tests', status: 'in_progress', activeForm: 'Running the tests' },
    { id: '3', subject: 'Open the PR', status: 'pending' },
  ],
}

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

// Draws the view's rows in a test Pane, the spinner's Client as its first frame.
async function draw($: Engine, on: On, list: Todo, tools = true) {
  on('ui.render', { component: 'Pane', requestId: 'unit' }, async ($, e) => {
    const ui = clientsAsTrees($.ui.resolve(e))
    return <ui.Box flexDirection="column">{todo.view({ todo: list }, ui, { enable: true, tools }, 36, colors())}</ui.Box>
  })
  return $.ui.mount({ ...PANE, plugin: 'test', requestId: 'unit' })
}

// The text of each todo row: a done or waiting row's glyph and the two spaces
// after it, and the text after the spinner, which draws in its own Client.
async function rowsOf(pane: Awaited<ReturnType<typeof draw>>) {
  const texts = await pane.findAll({ type: 'Text', text: /^[\u{f0133}\u{f0130}]? {2}\S/u })
  return texts.map((text) => text.text)
}

test('rows in list order: 󰄳 success, the spinner with its activeForm, 󰄰 faint with muted text', async ($, on) => {
  const pane = await draw($, on, LIST)
  expect(await rowsOf(pane)).toEqual(['󰄳  Write the parser', '  Running the tests', '󰄰  Open the PR'])
  const glyph = async (text: string) => (await pane.find({ type: 'Text', text: new RegExp(`^${text}$`) }))?.props
  expect((await Promise.all(['󰄳', '󰪞', '󰄰'].map(glyph))).map((props) => props?.color)).toEqual([
    'success',
    'warning',
    'subtle',
  ])
  // A completed task's tick turns green while its text stays muted.
  expect((await glyph('Write the parser'))?.color).toBe('inactive')
  expect((await glyph('  Running the tests'))?.color).toBe('text')
  expect((await glyph('Open the PR'))?.color).toBe('inactive')
  // The spinner and its text share one row.
  expect((await pane.findAll({ type: 'Box', text: /^󰪞  Running the tests$/ })).length).toBeGreaterThan(0)
})

test('an in-progress item without an activeForm shows its subject', async ($, on) => {
  const pane = await draw($, on, { tools: 'todowrite', items: [{ subject: 'Fix it', status: 'in_progress' }] })
  expect(await rowsOf(pane)).toEqual(['  Fix it'])
})

test('the header counts completed over total', () => {
  const ui = {} as never
  const cfg = { enable: true, tools: true }
  expect(todo.count?.({ todo: LIST }, ui, cfg, 36, colors())).toBe('1/3')
  expect(todo.count?.({ todo: { tools: 'none', items: [] } }, ui, cfg, 36, colors())).toBeUndefined()
  expect(todo.summary?.({ todo: { tools: 'none', items: [] } }, ui, cfg, 36, colors())).toBeUndefined()
})

test('folded, the tally counts in progress, completed and pending', async ($, on) => {
  let list: Todo = LIST
  on('ui.render', { component: 'Pane', requestId: 'unit' }, async ($, e) => {
    const ui = clientsAsTrees($.ui.resolve(e))
    const right = todo.summary?.({ todo: list }, ui, { enable: true, tools: true }, 36, colors())
    return <ui.Box>{titleRow(ui, right)}</ui.Box>
  })
  const pane = await $.ui.mount({ ...PANE, plugin: 'test', requestId: 'unit' })
  const summary = async (next: Todo) => {
    list = next
    await pane.redraw()
    return (await pane.findAll({ type: 'Text' }))[1]?.text
  }
  expect(await summary(LIST)).toBe('󰪞  1  󰄳  1  󰄰  1')
  // No term for a state with no rows, so the terms sum to the task count.
  expect(await summary({ tools: 'task', items: LIST.items.filter((item) => item.status !== 'in_progress') })).toBe(
    '󰄳  1  󰄰  1',
  )
  expect(await summary({ tools: 'task', items: [] })).toBeUndefined()
  expect(await summary({ tools: 'none', items: [] })).toBeUndefined()
})

test('an empty list draws a bare title and no tasks yet in muted', async ($, on) => {
  const empty: Todo = { tools: 'task', items: [] }
  const ui = {} as never
  const cfg = { enable: true, tools: true }
  expect(todo.count?.({ todo: empty }, ui, cfg, 36, colors())).toBeUndefined()
  expect(todo.summary?.({ todo: empty }, ui, cfg, 36, colors())).toBeUndefined()
  const pane = await draw($, on, empty)
  expect((await pane.find({ type: 'Text', text: 'no tasks yet' }))?.props.color).toBe('inactive')
})

test('before the first read of the list the view is empty', () => {
  expect(todo.view({}, {} as never, { enable: true, tools: true }, 36, colors())).toEqual([])
})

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

// The Todo section's rows: its count and every row under it.
async function sidebarOf($: Engine) {
  const pane = await $.ui.mount({ ...PANE, plugin: 'ctui', requestId: 'sidebar' })
  return {
    pane,
    rows: async () => rowsOf(pane),
    text: async (text: string | RegExp) => (await pane.find({ type: 'Text', text }))?.text,
    // The header's count or folded summary, drawn in its title row's Client.
    count: async () => (await pane.findAll({ type: 'Text', in: 'foldrow-todo' }))[1]?.text,
  }
}

test('TaskCreate and TaskUpdate draw rows, with activeForm from the inputs', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world = { tools: ['TaskCreate', 'TaskList', 'TaskUpdate'], tasks: [], env: {} }
  host(on, world)
  await start($)
  await clock.settle()
  const { pane, rows, count, text } = await sidebarOf($)
  expect(await rows()).toEqual([])
  expect(await text('no tasks yet')).toBe('no tasks yet')
  expect(await count()).toBeUndefined()

  await $.tool.call({ tool: 'TaskCreate', subject: 'alpha', description: 'a', activeForm: 'Doing alpha' })
  await $.tool.call({ tool: 'TaskCreate', subject: 'beta', description: 'b' })
  await $.tool.call({ tool: 'TaskUpdate', taskId: '1', status: 'in_progress' })
  await clock.settle()
  await pane.redraw()
  expect(await rows()).toEqual(['  Doing alpha', '󰄰  beta'])
  // The spinner turns on its own frame clock, keyed by the task's id.
  const spinner = await pane.find({ type: 'Client', key: 'spinner-1' })
  expect(spinner?.props.module).toBe('hooks/spinner.tsx')
  expect(spinner?.props.props).toEqual({ frames: ['󰪞', '󰪟', '󰪠', '󰪡', '󰪢', '󰪣', '󰪤', '󰪥'], still: '󰪣', ms: 100, color: 'warning' })
  expect((await pane.find({ type: 'Text', in: 'spinner-1' }))?.text).toBe('󰪞')

  await $.tool.call({ tool: 'TaskUpdate', taskId: '1', status: 'completed' })
  await $.tool.call({ tool: 'TaskUpdate', taskId: '2', status: 'in_progress', activeForm: 'Doing beta' })
  await clock.settle()
  await pane.redraw()
  expect(await rows()).toEqual(['󰄳  alpha', '  Doing beta'])
  expect(await count()).toBe('1/2')

  // Folded, the tally replaces the count, and the activeForm goes.
  await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'fold-todo' })
  expect(await count()).toBe('󰪞  1  󰄳  1')
})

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
// `todo/spinner-focused` drives live. `TaskCreate and TaskUpdate draw rows`
// above reads the spinner's frames, `ms` and `warning` at rest; under `inherit`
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
  const { pane } = await sidebarOf($)
  await $.tool.call({ tool: 'TaskCreate', subject: 'alpha', description: 'a', activeForm: 'Doing alpha' })
  await $.tool.call({ tool: 'TaskUpdate', taskId: '1', status: 'in_progress' })
  await clock.settle()
  await pane.redraw()
  const spinner = () => pane.find({ type: 'Client', key: 'spinner-1' })
  const background = async () => ((await pane.drawn()) as { props: { backgroundColor?: string } }).props.backgroundColor
  expect((await spinner())?.props.props).toEqual({ frames: FRAMES, still: '󰪣', ms: 100, color: 'warning' })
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
  // The same spinner Client, still turning, its color the new theme's `warning`.
  expect((await spinner())?.props.props).toEqual({ frames: FRAMES, still: '󰪣', ms: 100, color: 'warning' })
  expect((await pane.find({ type: 'Text', in: 'spinner-1' }))?.text).toBe(FRAMES[0])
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
  await clock.settle()
  const { pane } = await sidebarOf($)
  const row = async () => (await pane.find({ type: 'Text', in: 'spinner-1' }))?.text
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
  expect(await marks(row)).toEqual(['󰪣', '󰪣', '󰪣'])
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
  expect(await title()).toBe('󰪞  1  󰄳  1  󰄰  1')
  await pane.resize({ columns: 22, rows: 1, in: 'foldrow-todo' })
  expect(await title()).toBe('󰪞 1 󰄳 1 󰄰 1')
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
  expect(await rows()).toEqual(['󰄳  alpha', '  Doing beta'])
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
  expect(await rows()).toEqual(['  Doing alpha'])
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

// Another mod refusing the activeForm write costs only that label: the tool
// still ran once, as ctui's own call, and its answer stands.
const refuseForms = (on: On) => () =>
  on('state.set', ($, e, next) => (e.key === 'activeForms' ? { deny: 'refused by acme' } : next(e)))

test('docked, a refused activeForm write still runs TaskCreate once and answers its result', async ($, on) => {
  const { clock, world } = await taskWorld($, on, refuseForms(on))
  const { pane, rows } = await sidebarOf($)
  expect(await $.tool.call(CREATE)).toEqual({ result: { task: { id: '1', subject: 'alpha' } } })
  expect(world.callers).toEqual(['ctui'])
  await clock.settle()
  await pane.redraw()
  expect(await rows()).toEqual(['󰄰  alpha'])
})

test('docked, a refused activeForm write still runs TaskUpdate once and answers its result', async ($, on) => {
  const { clock, world } = await taskWorld($, on, refuseForms(on))
  const { pane, rows } = await sidebarOf($)
  await $.tool.call(CREATE)
  expect(await $.tool.call({ ...UPDATE, activeForm: 'Doing alpha' })).toEqual({
    result: { success: true, taskId: '1', updatedFields: ['status'] },
  })
  expect(world.callers).toEqual(['ctui', 'ctui'])
  await clock.settle()
  await pane.redraw()
  expect(await rows()).toEqual(['  alpha'])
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
