import type { AgentInfo, On, PaneOpenArgs, SessionMessage, ToolUseSummary, UiPane, UiScrollArgs } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

import { register } from '../hooks/register'

// The views of a shell and of a subagent, from the click on a row of Agents &
// shells to the end of the reads, through register.tsx's hooks.

const OUTPUT = '/tmp/claude-1000/x/tasks/b1.output'

// The world beneath the plugin. `focused` is the pane with the keyboard, `calls`
// what ctui did with the panes, and `reads` the paths that it read.
type World = {
  file?: string // the output of the shell; undefined when the file is gone
  outputPath?: string
  messages?: Record<string, SessionMessage[]> // absent: Claude Code refuses them
  agents?: AgentInfo[]
  focused?: string
  panes: Map<string, string | undefined> // the title of each open pane
  calls: string[]
  opens: PaneOpenArgs[]
  reads: string[]
  duringRead?: () => Promise<unknown> // runs one time, in the middle of a read of the output
}
const worldOf = (fields: Partial<World> = {}): World => ({ outputPath: OUTPUT, file: '', panes: new Map([['sidebar', 'Sidebar']]), calls: [], opens: [], reads: [], ...fields })

const bytesOf = (text: string) => new TextEncoder().encode(text)

function host(on: On, world: World) {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: '/srv/x' }))
  on('session.version', () => ({ value: { version: '2.1.358' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))
  on('session.messages', (_, e) => {
    if (e.agentId === undefined) return { value: [] }
    if (e.last === undefined) world.reads.push(e.agentId)
    const messages = world.messages?.[e.agentId]
    return { value: messages ?? ({ deny: 'no agent under that id' } as never) }
  })
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('process.run', () => ({ value: { exitCode: 128, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('env.get', () => ({ value: '/home/me' }))
  on('tool.list', () => ({ value: [] }))
  on('agent.list', () => ({ value: world.agents ?? [] }))
  on('fs.exists', () => ({ value: false }))
  on('fs.stat', (_, e) => {
    if (e.path !== OUTPUT || world.file === undefined) throw new Error('ENOENT')
    return { value: { kind: 'file' as const, size: bytesOf(world.file).length, mtimeMs: 1, isLink: false } }
  })
  on('fs.read', async (_, e) => {
    if (e.path !== OUTPUT) return { value: '{}' }
    world.reads.push(e.path)
    const run = world.duringRead
    delete world.duringRead
    await run?.()
    const { offset = 0, length = Infinity } = e as { offset?: number; length?: number }
    return { value: new TextDecoder().decode(bytesOf(world.file ?? '').slice(offset, offset + length)) }
  })
  on('tool.call', { tool: 'Bash' }, () => ({
    result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b1', ...(world.outputPath && { backgroundOutputPath: world.outputPath }) },
  }))
  on('tool.call', { tool: 'TaskStop' }, (_, e) => ({ result: { message: '', task_id: e.task_id ?? '', task_type: 'local_bash' } }))
  on('agent.spawn', (_, e) => {
    world.agents = [
      ...(world.agents ?? []),
      { id: 'a1', description: e.description, type: e.subagentType, status: 'running', kind: 'local_agent', taskStatus: 'running', label: e.description, startTime: 0, cwd: '/srv/x', tokenCount: 0, tokenSamples: [], hasRow: true },
    ]
    return { model: 'claude-haiku-4-5-20251001', agentId: 'a1' }
  })
  on('classic.StopFailure', () => ({}))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('ui.panes', () => ({ value: [...world.panes].map(([id, title = id]): UiPane => ({ id, title, isShown: true, isFocused: id === world.focused, isPlaced: true })) }))
  on('ui.open', (_, e) => {
    world.calls.push(`open ${e.id}`)
    world.opens.push(e)
    world.panes.set(e.id, e.title)
    return { value: { isPlaced: true } }
  })
  on('ui.close', (_, e) => {
    world.calls.push(`close ${e.id}`)
    world.panes.delete(e.id)
    return { value: undefined }
  })
}

const start = ($: Engine) => $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })
const background = ($: Engine, command = 'npm test') => $.tool.call({ tool: 'Bash', command, run_in_background: true })
const spawn = ($: Engine, description = 'list work dir') =>
  $.agent.spawn({
    tool_use_id: 'toolu_1',
    prompt: description,
    description,
    subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
  })
const notify = ($: Engine, id: string, status: string, summary: string) =>
  $.prompt.submit({
    text: `<task-notification>\n<task-id>${id}</task-id>\n<status>${status}</status>\n<summary>${summary}</summary>\n</task-notification>`,
    wait: false,
    origin: { kind: 'task-notification' },
  })

const paneOf = ($: Engine, requestId: 'sidebar' | 'view', props: { bodyColumns?: number; isFocused?: boolean } = {}) =>
  $.ui.mount({
    plugin: 'ctui',
    surface: 'terminal',
    component: 'Pane',
    requestId,
    props: { title: requestId, isFocused: false, bodyColumns: 42, placement: requestId === 'view' ? 'full' : 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {}, ...props },
  })
type Pane = Awaited<ReturnType<typeof paneOf>>

// The Buttons of the Sidebar that open a view, each with its text.
const openers = async (pane: Pane) => {
  await pane.redraw()
  return (await pane.findAll({ type: 'Button' })).filter(({ key }) => key?.startsWith('view-')).map(({ key, text }) => [key, text])
}
// Each text of the view, in its order on the screen.
const textsOf = async (pane: Pane) => {
  await pane.redraw()
  const texts = async (type: string) => (await pane.findAll({ type })).map(({ text }) => text)
  return [...(await texts('Text')), ...(await texts('Markdown')), ...(await texts('Code'))]
}

const SHELL_KEY = 'view-agents/shell/b1'
const AGENT_KEY = 'view-agents/agent/a1'

// Opens the view of the one shell and draws it.
async function shellView($: Engine, on: On, world: World, command?: string) {
  const clock = mock.clock(on, { now: 0 })
  host(on, world)
  await start($)
  await background($, command)
  const sidebar = await paneOf($, 'sidebar')
  await sidebar.press({ key: SHELL_KEY })
  await clock.settle()
  return { clock, sidebar, view: await paneOf($, 'view', { bodyColumns: 100 }) }
}

test('a click on a shell opens its command, its state and its live output', async ($, on) => {
  const world = worldOf({ file: 'PASS one\n' })
  const { clock, view } = await shellView($, on, world, 'npm test \\\n  --watch')
  expect(world.opens.at(-1)).toMatchObject({ id: 'view', title: 'Shell output', focus: true, closeOnEscape: true, placement: 'full' })
  expect(await textsOf(view)).toEqual(['Shell output', 'Running', 'esc', 'npm test \\ --watch', 'PASS one\n'])
  world.file += 'PASS two\n'
  await clock.advance(1000)
  expect((await textsOf(view)).at(-1)).toBe('PASS one\nPASS two\n')
})

test('the view follows the width of the terminal while it is docked, and asks for none over the whole window', async ($, on) => {
  const world = worldOf({ file: 'PASS one\n' })
  const { clock, view: first } = await shellView($, on, world)
  await first.unmount()
  world.opens.length = 0
  const draw = async (placement: 'full' | 'dock', bodyColumns: number, columns: number) => {
    const view = await $.ui.mount({
      plugin: 'ctui',
      surface: 'terminal',
      component: 'Pane',
      requestId: 'view',
      props: { title: 'Shell output', isFocused: false, bodyColumns, placement, scroll: { offset: 0, bodyRows: 60 }, view: {} },
      viewport: { columns, rows: 40, isFullscreen: true },
    })
    await clock.settle()
    await view.unmount()
  }
  await draw('full', 170, 170)
  expect(world.opens).toEqual([])
  await draw('dock', 42, 127) // docked beside a prompt with text, widened to 170 columns
  expect(world.opens.map(({ id, columns, focus }) => [id, columns, focus])).toEqual([['view', 53, undefined], ['sidebar', 53, undefined]])
})

test('the view of a shell stays open after the end, with its last output and its state', async ($, on) => {
  const world = worldOf({ file: 'one\n' })
  const { clock, view, sidebar } = await shellView($, on, world)
  world.file = 'one\ntwo\n[exited with code 3]\n'
  await clock.advance(1000)
  // A command can print this line itself, so the file must first stop growing.
  expect(await textsOf(view)).toEqual(['Shell output', 'Running', 'esc', 'npm test', 'one\ntwo\n[exited with code 3]\n'])
  await clock.advance(1000)
  const ended = ['Shell output', 'Exited · code 3', 'esc', 'npm test', 'one\ntwo']
  expect(await textsOf(view)).toEqual(ended)
  await notify($, 'b1', 'failed', 'Background command "npm test" failed with exit code 3')
  await clock.advance(5000)
  expect(await textsOf(view)).toEqual(ended)
  expect(await openers(sidebar)).toEqual([])
  expect(world.calls).toEqual(['open sidebar', 'open view'])
})

for (const { name, end, expected } of [
  { name: 'an end with no exit code', end: ($: Engine) => notify($, 'b1', 'completed', 'Background command "npm test" completed'), expected: 'Exited' },
  { name: 'a time limit', end: ($: Engine) => notify($, 'b1', 'killed', 'Background command "npm test" stopped after reaching its background time limit'), expected: 'Timed out' },
  { name: 'a stop by Claude', end: ($: Engine) => $.tool.call({ tool: 'TaskStop', task_id: 'b1' }), expected: 'Killed' },
]) {
  test(`the state of a shell after ${name}`, async ($, on) => {
    const { clock, view } = await shellView($, on, worldOf({ file: 'one\n' }))
    await end($)
    await clock.settle()
    expect((await textsOf(view))[1]).toBe(expected)
  })
}

test('a long output shows its last 64 KiB, from a read of the end of the file', async ($, on) => {
  const world = worldOf({ file: `${'a'.repeat(200_000)}\n${'b'.repeat(64 * 1024)}` })
  const { view } = await shellView($, on, world)
  expect((await textsOf(view)).slice(-2)).toEqual(['Earlier output omitted · showing recent output', 'b'.repeat(64 * 1024)])
})

const lines = (from: number, to: number) => Array.from({ length: to - from }, (_, n) => `line ${from + n} ${'x'.repeat(90)}\n`).join('')
const personScrolls = ($: Engine, offset: number, by: number) =>
  $.ui.scroll({ component: 'Pane', requestId: 'view', offset, by, bodyRows: 40, contentRows: 100, origin: { kind: 'person' } })

test('while the person reads older output, the text keeps its first line and grows below, until the last row', async ($, on) => {
  const world = worldOf({ file: lines(0, 1000) })
  on('ui.scroll', () => ({}))
  const { clock, view } = await shellView($, on, world)
  const before = (await textsOf(view)).at(-1)!
  await personScrolls($, 57, -3)
  world.file += lines(1000, 1100)
  await clock.advance(1000)
  expect((await textsOf(view)).at(-1)).toBe(before + lines(1000, 1100))
  // More than 64 KiB: the text stops at the limit, and the end of the shell still shows.
  world.file += `${lines(1100, 2000)}[exited with code 3]\n`
  await clock.advance(2000)
  const texts = await textsOf(view)
  expect(texts.at(-1)).toBe((before + lines(1000, 2000)).slice(0, 98_000))
  expect(texts[1]).toBe('Exited · code 3')
  await personScrolls($, 60, 3)
  await clock.settle()
  const last = await textsOf(view)
  expect(last[1]).toBe('Exited · code 3')
  expect(last.at(-1)).toMatch(/line 1999 x+$/)
  expect(last.at(-1)!.length).toBeLessThanOrEqual(64 * 1024)
})

test('a scroll up during a read keeps the first line of the text', async ($, on) => {
  const world = worldOf({ file: lines(0, 1000) })
  on('ui.scroll', () => ({}))
  const { clock, view } = await shellView($, on, world)
  const before = (await textsOf(view)).at(-1)!
  world.file += lines(1000, 1100)
  world.duringRead = () => personScrolls($, 57, -3)
  await clock.advance(1000)
  expect((await textsOf(view)).at(-1)).toBe(before)
  await clock.advance(1000)
  expect((await textsOf(view)).at(-1)).toBe(before + lines(1000, 1100))
})

test('ctui reads the output only when it changed, and only while the view is open', async ($, on) => {
  const world = worldOf({ file: 'one\n' })
  const { clock, view } = await shellView($, on, world)
  await clock.advance(3000)
  expect(world.reads).toEqual([OUTPUT])
  world.file += 'two\n'
  await clock.advance(1000)
  expect(world.reads).toEqual([OUTPUT, OUTPUT])
  await view.press({ key: 'view-esc' })
  await view.unmount()
  expect(world.calls.at(-1)).toBe('close view')
  world.file += 'three\n'
  await clock.advance(5000)
  expect(world.reads).toHaveLength(2)
})

test('an output file that ctui cannot read shows the problem until it is back', async ($, on) => {
  const world = worldOf()
  world.file = undefined
  const { clock, view } = await shellView($, on, world)
  expect((await textsOf(view)).slice(3)).toEqual(['npm test', 'Unable to read shell output. Retrying…'])
  world.file = ''
  await clock.advance(1000)
  expect((await textsOf(view)).slice(3)).toEqual(['npm test', 'No captured output.'])
})

test('after /clear the view closes, because its session is gone', async ($, on) => {
  const world = worldOf()
  let isCleared = false
  on('state.get', (_, e, next) => (isCleared && e.key === 'view' ? { value: { version: 0 } as never } : next(e)))
  const { clock } = await shellView($, on, world)
  isCleared = true
  await clock.advance(1000)
  expect(world.calls).toEqual(['open sidebar', 'open view', 'close view'])
})

for (const { name, focused, calls } of [
  { name: 'at rest, the Sidebar opens again for the name of its tab, and then the view opens in front', focused: undefined, calls: ['open sidebar', 'open view'] },
  { name: 'with the keyboard in the Sidebar, the Sidebar closes and opens again behind the view', focused: 'sidebar', calls: ['close sidebar', 'open view', 'open sidebar'] },
]) {
  test(name, async ($, on) => {
    const world = worldOf({ ...(focused && { focused }) })
    await shellView($, on, world)
    expect(world.calls).toEqual(calls)
    expect(world.panes.get('sidebar')).toBe('Main session')
  })
}

test('the tab of the Sidebar has the name Main session only while the view is open', async ($, on) => {
  const world = worldOf()
  const { clock, view } = await shellView($, on, world)
  world.calls.length = 0
  await clock.advance(2000)
  expect(world.calls).toEqual([])
  expect(world.panes.get('sidebar')).toBe('Main session')
  await view.press({ key: 'view-esc' })
  await clock.advance(2000)
  expect(world.calls).toEqual(['close view', 'open sidebar'])
  expect(world.panes.get('sidebar')).toBe('Sidebar')
})

test('when another mod refuses the new name of the tab, the view still opens', async ($, on) => {
  const world = worldOf()
  on('ui.open', { id: 'sidebar' }, () => ({ deny: 'refused by acme' }))
  await shellView($, on, world)
  expect(world.calls).toEqual(['open view'])
})

test('a long command gets shorter by its cells, so its row keeps the time and one line', async ($, on) => {
  const { sidebar } = await shellView($, on, worldOf(), `echo ${'漢字'.repeat(20)}`)
  // The moving mark takes the first of the 36 columns. A wide character takes 2.
  expect(await openers(sidebar)).toEqual([[SHELL_KEY, `  echo ${'漢字'.repeat(6)}… 0s`]])
})

test('a shell with no output path has a row with no click', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  host(on, worldOf({ outputPath: undefined }))
  await start($)
  await background($)
  await clock.advance(2000)
  const sidebar = await paneOf($, 'sidebar')
  expect(await openers(sidebar)).toEqual([])
  expect((await sidebar.findAll({ type: 'Client' })).map(({ key }) => key)).toContain('row-agents/at:shell/b1')
})

const use = (fields: Partial<ToolUseSummary>): ToolUseSummary => ({ tool_use_id: 'toolu_x', tool: 'Bash', input: {}, ...fields })
const said = (role: 'user' | 'assistant', text: string, toolUses: ToolUseSummary[] = []): SessionMessage => ({ role, text, toolUses })

test('a click on a subagent opens its messages, which follow the subagent until its end', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world = worldOf({ messages: { a1: [said('user', 'List the folder.'), said('assistant', 'I **look**.')] } })
  host(on, world)
  await start($)
  await spawn($)
  await clock.advance(1000)
  const sidebar = await paneOf($, 'sidebar')
  expect((await openers(sidebar)).map(([key]) => key)).toEqual([AGENT_KEY])
  await sidebar.press({ key: AGENT_KEY })
  await clock.settle()
  expect(world.opens.at(-1)).toMatchObject({ id: 'view', title: 'Subagent', focus: true, closeOnEscape: true, placement: 'full' })
  const view = await paneOf($, 'view', { bodyColumns: 100 })
  expect(await textsOf(view)).toEqual(['Subagent', 'esc', 'Explore · list work dir', 'List the folder.', 'I **look**.'])

  world.messages!.a1!.push(said('assistant', 'Two files.'))
  world.agents![0]!.status = 'completed'
  await clock.advance(2000)
  expect((await textsOf(view)).at(-1)).toBe('Two files.')
  // The subagent ended, so no message can come.
  const reads = world.reads.length
  await clock.advance(5000)
  expect(world.reads).toHaveLength(reads)
  expect(world.calls).toEqual(['open sidebar', 'open view'])
})

test('a subagent whose messages Claude Code refuses has a row with no click', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world = worldOf({ messages: { a1: [] } })
  host(on, world)
  await start($)
  await spawn($)
  await clock.advance(1000)
  const sidebar = await paneOf($, 'sidebar')
  expect(await openers(sidebar)).toHaveLength(1)
  // Claude Code drops the ended subagent and has no saved messages of it.
  world.messages = {}
  world.agents = []
  await sidebar.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'row-agents/closed:ended' }).catch(() => undefined)
  await clock.advance(1000)
  await sidebar.redraw()
  await sidebar.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'row-agents/closed:ended' })
  await clock.advance(1000)
  expect(await openers(sidebar)).toEqual([])
  expect((await sidebar.findAll({ type: 'Client' })).map(({ key }) => key)).toContain('row-agents/at:ended/a1')
})

test('a failed subagent opens from its row and from its reason', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world = worldOf({ messages: { a1: [said('user', 'List.'), said('assistant', 'API Error: 401 Invalid key')] } })
  host(on, world)
  await start($)
  await spawn($)
  await $.classic.StopFailure({ agent_id: 'a1', error: 'authentication_failed', last_assistant_message: '' })
  world.agents![0]!.status = 'failed'
  await clock.advance(1000)
  const sidebar = await paneOf($, 'sidebar')
  await sidebar.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'row-agents/closed:ended' })
  await clock.advance(1000)
  const row = 'view-agents/ended/a1'
  // Each fills the 36 columns of the section, so that a click on each cell works.
  expect(await openers(sidebar)).toEqual([
    [row, '\u{f0159}  list work dir        Explore · 1s'],
    [`${row}/under`, '   auth failed'.padEnd(36)],
  ])
  for (const key of [row, `${row}/under`]) {
    await sidebar.press({ key })
    await clock.settle()
    const view = await paneOf($, 'view', { bodyColumns: 100 })
    expect((await textsOf(view)).at(-1)).toBe('API Error: 401 Invalid key')
    await view.press({ key: 'view-esc' })
    await view.unmount()
  }
})

// The test kit gives no hook of a test the `$.ui.scroll` of a mod, so a stub `$` records it.
const TO_END: UiScrollArgs = { in: 'view', to: 'end' }
for (const { name, offset, by, kind, expected } of [
  { name: 'a scroll to the last row follows the output again', offset: 60, by: 3, kind: 'person', expected: [TO_END] },
  { name: 'a scroll up stays there', offset: 57, by: -3, kind: 'person', expected: [] },
  { name: 'a scroll down to an earlier row stays there', offset: 30, by: 3, kind: 'person', expected: [] },
  { name: 'the scroll of ctui itself starts no other', offset: 60, by: 3, kind: 'plugin', expected: [] },
]) {
  test(name, async () => {
    const scrolls: UiScrollArgs[] = []
    const hooks: ((...args: unknown[]) => Promise<unknown>)[] = []
    const record = (event: string, matcher: { requestId?: string }, hook: (typeof hooks)[number]) => {
      if (event === 'ui.scroll' && matcher.requestId === 'view') hooks.push(hook)
    }
    register(record as unknown as On, {})
    const $ = { ui: { scroll: async (args: UiScrollArgs) => (scrolls.push(args), {}) } }
    const e = { component: 'Pane', requestId: 'view', offset, by, bodyRows: 40, contentRows: 100, origin: { kind } }
    expect(await hooks[0]?.($, e, async () => 'moved')).toBe('moved')
    expect(scrolls).toEqual(expected)
  })
}
