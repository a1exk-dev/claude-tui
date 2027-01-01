import type { AgentInfo, On, SessionMessage } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

import type { RowLimit } from '../hooks/config'
import { register } from '../hooks/register'
import { drawSection } from '../hooks/section'
import type { EndedWork } from '../hooks/work'
import agents from '../plugins/agents'
import type { Task, Work } from '../types'
import { clientsAsTrees, drawOf, titleRow } from './clients'
import { answerStore } from './store'

// The `agents` Sidebar plugin and the toasts: the section with sample tasks, and
// scenarios through register.tsx's hooks, from spawns and background shells
// to their ends, kills, /clear, rewinds and Workflow runs.

const PANE = {
  surface: 'terminal',
  component: 'Pane',
  props: {
    title: 'Sidebar',
    isFocused: false,
    bodyColumns: 42,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 60 },
    view: {},
  },
} as const

// The marks and icons as `agents` draws them (`plugins/marks.ts`): the sweep's
// first frame while a row runs, then done, failed and stopped.
const SWEEP = '\u{f0a9e}'
const DONE = '\u{f0133}'
const GONE = '\u{f0159}'
const STOPPED = '\u{f0377}'
const SUBAGENTS = '\u{f06a9}'
const SHELLS = '\u{f018d}'
const RUNS = '\u{f04aa}'

const task = (fields: Partial<Task> & Pick<Task, 'id'>): Task => ({
  kind: 'agent',
  type: 'Explore',
  label: 'list work dir',
  status: 'running',
  startedAt: 0,
  ...fields,
})
const shell = (fields: Partial<Task> & Pick<Task, 'id'>) => task({ kind: 'shell', type: 'shell', label: 'npm test', ...fields })
const run = (fields: Partial<Task> & Pick<Task, 'id'>) => task({ kind: 'workflow', type: 'workflow', label: 'review', ...fields })
const ended = (id: string, status: EndedWork['end']['status'], fields: Partial<EndedWork> = {}): EndedWork => ({
  id,
  kind: 'agent',
  type: 'general',
  label: id,
  end: { status, at: 1, ms: 21_000, ...(status === 'failed' && { reason: 'auth failed' }) },
  ...fields,
})

type Node = { type?: string; props?: Record<string, unknown>; children?: unknown[] }
type Run = { text: string; color?: unknown }
const childrenOf = (node: unknown) => ((node as Node | null)?.children ?? []).flat(9) as unknown[]
// Each text of a tree with its color.
function runsOf(node: unknown, color?: unknown): Run[] {
  if (typeof node === 'string') return node ? [{ text: node, color }] : []
  const own = (node as Node | null)?.props?.color ?? color
  return childrenOf(node).flatMap((child) => runsOf(child, own))
}
const textOf = (node: unknown) => runsOf(node).map(({ text }) => text).join('')
// A row of a list as `<name> | <detail> | <detail>`: its Box holds the two parts.
const rowText = (row: unknown) => {
  const [name, details] = childrenOf(row)
  return [textOf(name), ...childrenOf(details).map(textOf)].join(' | ')
}

type Data = { tasks?: Record<string, Task>; ended?: EndedWork[] }
const byId = (...tasks: Task[]) => Object.fromEntries(tasks.map((held) => [held.id, held]))

// The rows of the section at 100 s, each with its runs of text.
async function bodyOf($: Engine, on: On, { tasks = {}, ended = [] }: Data, open: string[] = [], rowLimit?: RowLimit) {
  let nodes: unknown[] = []
  on('ui.render', { component: 'Pane', requestId: 'unit' }, async ($, e) => {
    const ui = clientsAsTrees($.ui.resolve(e))
    const section = agents.section({ tasks, ended, now: 100_000 }, { enable: true, ...(rowLimit && { rowLimit }) })
    const rows = drawSection(section, false, drawOf(ui, 36, open)).body
    nodes = rows.map(({ node }) => node)
    return <ui.Box flexDirection="column">{rows.map(({ node }) => node)}</ui.Box>
  })
  const pane = await $.ui.mount({ ...PANE, plugin: 'test', requestId: 'unit' })
  await pane.unmount()
  return { texts: nodes.map((node) => ((node as Node).props?.key === 'row' ? rowText(node) : textOf(node))), runs: nodes.flatMap((node) => runsOf(node)) }
}

const OPEN = ['closed:ended']

test('each kind of running work has a group with its icon and count, the oldest first', async ($, on) => {
  const { texts, runs } = await bodyOf($, on, {
    tasks: byId(
      run({ id: 'w1', startedAt: 10_000 }),
      shell({ id: 'b1', owner: 'general-purpose', startedAt: 5000 }),
      shell({ id: 'b2', label: 'sleep 40\n&& true', startedAt: 2000 }),
      task({ id: 'a2', type: 'general-purpose', label: 'audit', startedAt: 25_000 }),
      task({ id: 'a3', type: '漢字'.repeat(3), label: 'wide', startedAt: 30_000 }),
      task({ id: 'a1' }),
    ),
  })
  expect(texts).toEqual([
    `${SUBAGENTS}  subagents | 3`,
    `${SWEEP}  list work dir | Explore | 1m 40s`,
    `${SWEEP}  audit | general-p… | 1m 15s`,
    `${SWEEP}  wide | 漢字漢字… | 1m 10s`,
    '',
    `${SHELLS}  shells | 2`,
    `${SWEEP}  sleep 40 && true | 1m 38s`,
    `${SWEEP}  npm test | @general-p… | 1m 35s`,
    '',
    `${RUNS}  workflow runs | 1`,
    `${SWEEP}  review | 1m 30s`,
  ])
  const colors = (text: string) => runs.filter((held) => held.text === text).map(({ color }) => color)
  expect([SUBAGENTS, 'subagents', 'audit', '1m 15s'].map((text) => colors(text)[0])).toEqual(['inactive', 'inactive', 'text', 'inactive'])
  expect(new Set(colors(SWEEP))).toEqual(new Set(['warning']))
})

test('a nested subagent stands below its parent, and at the top when the parent does not run', async ($, on) => {
  const { texts, runs } = await bodyOf($, on, {
    tasks: byId(
      task({ id: 'a1', label: 'one' }),
      task({ id: 'a2', label: 'two', startedAt: 1000 }),
      task({ id: 'a3', label: 'in one', parent: 'a1', startedAt: 2000 }),
      task({ id: 'a4', label: 'in that', parent: 'a3', startedAt: 3000 }),
      task({ id: 'a5', status: 'completed', endedAt: 4000 }),
      task({ id: 'a6', label: 'left', parent: 'a5', startedAt: 5000 }),
    ),
  }, [], 'all')
  expect(texts.slice(1).map((text) => text.split(' | ')[0])).toEqual([
    `${SWEEP}  one`,
    `└ ${SWEEP}  in one`,
    `  └ ${SWEEP}  in that`,
    `${SWEEP}  two`,
    `${SWEEP}  left`,
  ])
  expect(runs.find(({ text }) => text === '└ ')?.color).toBe('subtle')
})

const FIVE = [
  ended('Compare', 'completed'),
  ended('Check', 'failed'),
  ended('Rewrite', 'stopped'),
  ended('review', 'completed', { kind: 'workflow', type: 'workflow' }),
  // An end that ctui read from the messages can have no time.
  ended('Find', 'completed', { end: { status: 'completed', at: 0 } }),
]
for (const { name, ended: work, open, limit, expected, reasons } of [
  { name: 'closed', ended: FIVE, open: [], expected: ['', '5 ended · 1 failed | +'], reasons: [] },
  { name: 'with no failure', ended: FIVE.slice(0, 1), open: [], expected: ['', '1 ended | +'], reasons: [] },
  {
    name: 'open, a reason does not count for the row limit',
    ended: FIVE,
    open: OPEN,
    limit: 3,
    expected: ['', '5 ended · 1 failed | −', `${DONE}  Compare | general · 21s`, `${GONE}  Check | general · 21s`, 'auth failed', `${STOPPED}  Rewrite | general · 21s`, ' | ↓ more'],
    reasons: ['error'],
  },
  {
    name: 'with no row limit',
    ended: FIVE.slice(3),
    open: OPEN,
    limit: 'all' as const,
    expected: ['', '2 ended | −', `${DONE}  review | workflow · 21s`, `${DONE}  Find | general`],
    reasons: [],
  },
  { name: 'with nothing ended', ended: [], open: OPEN, expected: [], reasons: [] },
]) {
  test(`the ended work: ${name}`, async ($, on) => {
    const { texts, runs } = await bodyOf($, on, { ended: work }, open, limit)
    expect(texts).toEqual(['nothing running', ...expected])
    expect(runs.filter(({ text }) => text === 'auth failed').map(({ color }) => color)).toEqual(reasons)
  })
}

test('the row limit cuts each group on its own, and its count has all rows', async ($, on) => {
  const three = [0, 1, 2]
  const tasks = byId(...three.map((n) => task({ id: `a${n}`, label: `a${n}`, startedAt: n })), ...three.map((n) => shell({ id: `b${n}`, label: `b${n}`, startedAt: n })))
  const { texts } = await bodyOf($, on, { tasks }, ['more:shell'], 2)
  expect(texts.map((text) => text.split(' | ').filter((part) => !/\d+s$/.test(part)).join('|'))).toEqual([
    `${SUBAGENTS}  subagents|3`,
    `${SWEEP}  a0|Explore`,
    `${SWEEP}  a1|Explore`,
    '|↓ more',
    '',
    `${SHELLS}  shells|3`,
    `${SWEEP}  b0`,
    `${SWEEP}  b1`,
    `${SWEEP}  b2`,
    '|↑ less',
  ])
})

for (const { name, data, count, folded } of [
  {
    name: 'each kind of work and a failure',
    data: { tasks: byId(task({ id: 'a' }), task({ id: 'b' }), shell({ id: 'c' }), run({ id: 'd' })), ended: FIVE },
    count: '4 running',
    folded: `${SWEEP}  ${SUBAGENTS}  2  ${SHELLS}  1  ${RUNS}  1  ${GONE}  1`,
  },
  { name: 'one shell', data: { tasks: byId(shell({ id: 'c' })) }, count: '1 running', folded: `${SWEEP}  ${SHELLS}  1` },
  { name: 'a failure alone', data: { ended: FIVE }, count: undefined, folded: `${GONE}  1` },
  { name: 'nothing', data: {}, count: undefined, folded: undefined },
] satisfies { name: string; data: Data; count?: string; folded?: string }[]) {
  test(`the title: ${name}`, async ($, on) => {
    on('ui.render', { component: 'Pane', requestId: 'unit' }, async ($, e) => {
      const ui = clientsAsTrees($.ui.resolve(e))
      const title = (isFolded: boolean) => titleRow(ui, drawSection(agents.section(data, { enable: true }), isFolded, drawOf(ui, 36)).right)
      return (
        <ui.Box>
          <ui.Box key="count">{title(false)}</ui.Box>
          <ui.Box key="summary">{title(true)}</ui.Box>
        </ui.Box>
      )
    })
    const pane = await $.ui.mount({ ...PANE, plugin: 'test', requestId: 'unit' })
    const right = async (key: string) => (await pane.find({ type: 'Box', key }))?.text.replace(' T:', '') || undefined
    expect([await right('count'), await right('summary')]).toEqual([count, folded])
  })
}

// Scenario: the Sidebar and the toasts through register.tsx's hooks.

// An agent as `$.agent.list()` gives it, with fixed values in the fields ctui doesn't read.
const listed = (agent: Pick<AgentInfo, 'id' | 'description' | 'type'> & Partial<AgentInfo>): AgentInfo => ({
  status: 'running',
  kind: 'local_agent',
  taskStatus: 'running',
  label: agent.description,
  startTime: 0,
  cwd: '/srv/x',
  tokenCount: 0,
  tokenSamples: [],
  hasRow: true,
  ...agent,
})

// A value of `$.state` as the engine holds it.
type Held<T> = { value?: T; version: number }
// The world beneath the plugin: a session outside any repo, the agent list,
// spawns that answer with an id, and every toast shown. A session holds its
// tasks until it changes, and each one keeps its own `work`, as `lasts:
// 'transcript'` does: a rewind puts an old value back.
type World = {
  agents: AgentInfo[]
  toasts: string[]
  files?: string[]
  read?: () => Promise<AgentInfo[]>
  session?: string
  tasks?: Record<string, Task>
  stale?: { value: Record<string, Task>; version: number } // what the next read of a waiting hook gives
  work?: Record<string, Held<Work[]>>
  lasts?: Set<string | undefined>
  messages?: SessionMessage[]
  agentMessages?: Record<string, SessionMessage[]> // absent: Claude Code refuses them
  outputPath?: string
  refusesId?: boolean // another mod refuses `$.session.id()`
}
const API_ERRORS = ['API Error: 400 bad request. Try again', 'Prompt is too long']
function host(on: On, world: World) {
  let version = 1
  world.work ??= {}
  const sessionOf = () => world.session ?? 's1'
  on('session.id', () => (world.refusesId ? { deny: 'refused by acme' } : { value: sessionOf() }))
  on('session.messages', (_, e) => {
    const messages = e.agentId === undefined ? (world.messages ?? []) : world.agentMessages?.[e.agentId]
    if (!messages) return { value: { deny: 'no agent under that id' } as never }
    // The form for the Messages API leaves out the row of an API error, as measured on 2.1.346 and 2.1.358 (#558).
    if (e.as === 'api') return { value: messages.filter(({ text }) => !API_ERRORS.includes(text)).map(({ role }) => ({ role, content: [] })) as never }
    return { value: messages }
  })
  on('state.get', (_, e, next) => {
    if (e.key === 'work') return { value: (world.work![sessionOf()] ?? { version: 0 }) as never }
    if (e.key !== 'tasks') return next(e)
    const read = world.stale ?? { value: world.tasks, version }
    world.stale = undefined
    return { value: read as never }
  })
  on('state.set', (_, e, next) => {
    if (e.key === 'work') {
      const held = world.work![sessionOf()] ?? { version: 0 }
      if (e.ifVersion !== undefined && e.ifVersion !== held.version) return { value: { isSet: false, version: held.version } }
      world.lasts?.add(e.lasts)
      world.work![sessionOf()] = { value: e.value as Work[], version: held.version + 1 }
      return { value: { isSet: true, version: held.version + 1 } }
    }
    if (e.key !== 'tasks') return next(e)
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    world.tasks = e.value as Record<string, Task>
    return { value: { isSet: true, version: ++version } }
  })
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/srv/x' }))
  on('session.version', () => ({ value: { version: '2.1.358' } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: { window: 200000 }, rateLimits: [], cost: { usd: 0 } },
  }))
  on('process.run', () => ({
    value: { exitCode: 128, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  on('fs.exists', () => ({ value: false }))
  on('fs.stat', (_, e) => {
    if (!world.files?.includes(e.path)) throw new Error('ENOENT')
    return { value: { kind: 'file' as const, size: 1, mtimeMs: 1, isLink: false } }
  })
  on('fs.read', () => ({ value: '{}' }))
  on('env.get', () => ({ value: '1' }))
  on('tool.list', () => ({ value: [] }))
  on('agent.list', async () => ({ value: world.read ? await world.read() : world.agents }))
  // A workflow agent runs as `x9`, and no list names it.
  on('agent.spawn', (_, e) => {
    if (e.workflow) return { model: 'claude-haiku-4-5-20251001', agentId: 'x9' }
    const id = `a${world.agents.length + 1}`
    world.agents.push(listed({ id, description: e.description, type: e.subagentType }))
    return { model: 'claude-haiku-4-5-20251001', agentId: id }
  })
  // `sleep 30` runs as `b-30`.
  on('tool.call', { tool: 'Bash' }, (_, e) => {
    const backgroundTaskId = `b-${e.command.split(' ')[1]?.replace(/\W/g, '')}`
    return { result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId, ...(world.outputPath && { backgroundOutputPath: world.outputPath }) } }
  })
  on('tool.call', { tool: 'TaskStop' }, (_, e) => ({
    result: { message: 'Successfully stopped task', task_id: e.task_id ?? '', task_type: 'local_bash' },
  }))
  on('tool.call', { tool: 'Workflow' }, () => ({
    result: { status: 'async_launched', taskId: 'w1', workflowName: 'review', transcriptDir: '/tmp/wf/w1' },
  }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('classic.StopFailure', () => ({}))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('ui.toast', (_, e) => {
    world.toasts.push(e.text)
    return { value: undefined }
  })
}

const start = ($: Engine) => $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })

const spawn = (
  $: Engine,
  description: string,
  subagentType = 'Explore',
  extra: {
    parentAgentId?: string
    name?: string
    isTeammate?: true
    workflow?: { runId: string; agentIndex: number }
  } = {},
) =>
  $.agent.spawn({
    tool_use_id: `toolu_${description}`,
    prompt: description,
    description,
    subagentType,
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
    ...extra,
  })

const noticeOf = (id: string, status: string, summary: string) =>
  [
    '<task-notification>',
    `<task-id>${id}</task-id>`,
    `<status>${status}</status>`,
    `<summary>${summary}</summary>`,
    '</task-notification>',
  ].join('\n')

const notify = ($: Engine, id: string, status: string, summary: string) =>
  $.prompt.submit({
    text: noticeOf(id, status, summary),
    wait: false,
    origin: { kind: 'task-notification' },
  })

type NoticeRow = Pick<Parameters<Engine['session']['append']>[0], 'door' | 'origin'>
// The test kit can't keep a row (see the queued_command test).
const appendRow = ($: Engine, row: NoticeRow, id: string, status: string, summary: string, agentId?: string) =>
  $.session
    .append({
      message: { type: 'user', content: [{ type: 'text', text: noticeOf(id, status, summary) }] },
      ...row,
      uuid: `u-${id}`,
      ...(agentId && { agentId }),
    })
    .catch(() => undefined)
// The door-`prompt` row of a notification that sends no `prompt.submit`: into
// a subagent's loop with its `agentId`, else into the main loop mid-turn.
const appendNotice = ($: Engine, id: string, status: string, summary: string, agentId?: string) =>
  appendRow($, { door: 'prompt', origin: { kind: 'task-notification' } }, id, status, summary, agentId)
// The record of a notification that waits for the main turn's next step, as
// Claude Code writes it when the work ends.
const queueNotice = ($: Engine, id: string, status: string, summary: string) =>
  appendRow($, { door: 'queue', origin: { kind: 'engine' } }, id, status, summary)

// The end of a subagent's turn. A refusal's shape is the typings': no probe saw one.
const turnEnds = ($: Engine, agentId: string, reason: 'answer' | 'aborted' | 'refusal') => {
  const turn = { agentId, answer: '', durationMs: 1000, isAborted: reason === 'aborted', turnId: `t-${agentId}` }
  return $.turn.complete(
    reason === 'refusal' ? { ...turn, reason, refusal: { category: null, explanation: null } } : { ...turn, reason },
  )
}

const background = ($: Engine, command: string, agentId?: string) =>
  $.tool.call({ tool: 'Bash', command, run_in_background: true, ...(agentId && { agentId }) })

// The Agents & shells rows as the Sidebar draws them, with the ended ones open:
// `rows` has the mark and the name of each, with the reason of a failure after
// it, and `details` what stands at the right.
async function sidebarOf($: Engine) {
  const pane = await $.ui.mount({ ...PANE, plugin: 'ctui', requestId: 'sidebar' })
  const read = async () => {
    await pane.redraw()
    const keys = (await pane.findAll({ type: 'Client' })).map(({ key }) => String(key))
    const sign = 'row-agents/closed:ended'
    if (keys.includes(sign) && textOf(await pane.drawn({ in: sign })).endsWith('+')) {
      await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: sign })
      await pane.redraw()
    }
    const rows: string[] = []
    let mark = ''
    const visit = async (node: unknown): Promise<void> => {
      const { type, props } = (node ?? {}) as Node
      const key = String(props?.key)
      if (type === 'Client' && /^row-agents\/at:(agent|shell|workflow|ended)\//.test(key)) rows.push(rowText(await pane.drawn({ in: key })))
      // A row that opens a view is a Button beside its moving mark. Spaces fill its name.
      else if (type === 'Client' && key.startsWith('mark-view-agents/')) mark = textOf(await pane.drawn({ in: key }))
      else if (type === 'Button' && key.startsWith('view-agents/')) {
        const [gap, name, ...details] = childrenOf(node).map(textOf)
        rows.push([`${mark}${gap}${name!.trimEnd()}`, ...details.filter((text) => text.trim())].join(' | '))
        mark = ''
      }
      else if (type === 'Text' && props?.color === 'error' && rows.length) rows.push(rows.pop()!.replace(/( \||$)/, ` · ${textOf(node)}$1`))
      else for (const child of childrenOf(node)) await visit(child)
    }
    await visit(await pane.drawn())
    return rows
  }
  const part = (from: number, to?: number) => async () => (await read()).map((row) => row.split(' | ').slice(from, to).join(' · '))
  return { pane, rows: part(0, 1), details: part(1) }
}

test('agent.spawn gives a row and a start toast; the list turning completed gives done', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'list work dir')
  await clock.advance(500)
  const { pane, rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  list work dir`])
  expect(world.toasts).toEqual(['Explore started: list work dir'])
  // The row sweeps on its own surface clock, so the Sidebar does not redraw for it.
  await pane.advance(100)
  expect(await rows()).toEqual(['\u{f0a9f}  list work dir'])

  await clock.advance(2500)
  world.agents[0]!.status = 'completed'
  await clock.advance(1000)
  expect(await rows()).toEqual([`${DONE}  list work dir`])
  expect(world.toasts).toEqual(['Explore started: list work dir', 'Explore done: list work dir · 4s'])
})

test('a nested agent draws under its parent', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  host(on, { agents: [], toasts: [] })
  await start($)
  await spawn($, 'audit', 'general-purpose')
  await spawn($, 'scan', 'Explore', { parentAgentId: 'a1' })
  await clock.settle()
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  audit`, `└ ${SWEEP}  scan`])
})

test('classic.StopFailure gives the failure reason', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'FAIL probe', 'general-purpose')
  await $.classic.StopFailure({ agent_id: 'a1', error: 'model_not_found', last_assistant_message: 'There is an issue' })
  world.agents[0]!.status = 'failed'
  await clock.advance(1000)
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${GONE}  FAIL probe · model not found`])
  await clock.advance(2100)
  expect(world.toasts).toEqual(['General-purpose started: FAIL probe', 'General-purpose failed: FAIL probe · model not found'])
})

// #67, 2.1.288: during an API 529 the list kept `running` for minutes after
// the failure notice.
test('a failed notice ends an agent the list still calls running, until the list changes', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'List ctui folder files')
  // Both before the first poll, and before the start toast shows.
  await $.classic.StopFailure({ agent_id: 'a1', error: 'overloaded', last_assistant_message: '' })
  await notify(
    $,
    'a1',
    'failed',
    'Agent "List ctui folder files" failed: Agent terminated early due to an API error: API Error: 529 Overloaded. This is a server-side issue, usually temporary.',
  )
  await clock.advance(3000)
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${GONE}  List ctui folder files · API overloaded`])
  await clock.advance(2100)
  expect(world.toasts).toEqual(['Explore failed: List ctui folder files · API overloaded'])
  // A later `completed` doesn't make the failure a success.
  world.agents[0]!.status = 'completed'
  await clock.advance(1000)
  expect(await rows()).toEqual([`${GONE}  List ctui folder files · API overloaded`])
  // Woken again (SendMessage), the list says running and the row runs again.
  world.agents[0]!.status = 'running'
  await clock.advance(1000)
  expect(await rows()).toEqual([`${SWEEP}  List ctui folder files`])
})

// #474: an agent with a SendMessage name reads `idle` after its turn, never
// `completed`, so its notification is its end.
for (const word of ['idle', 'waiting']) {
  test(`a completed notice ends an agent once, and the list turning ${word} leaves it ended`, async ($, on) => {
    const clock = mock.clock(on, { now: 0 })
    const world: World = { agents: [], toasts: [] }
    host(on, world)
    await start($)
    await spawn($, 'list work dir', 'Explore', { name: 'lister' })
    await clock.advance(4000)
    await notify($, 'a1', 'completed', 'Agent "list work dir" finished')
    await clock.advance(1000)
    world.agents[0]!.status = word as AgentInfo['status']
    await clock.advance(3000)
    const { rows } = await sidebarOf($)
    expect(await rows()).toEqual([`${DONE}  list work dir`])
    expect(world.toasts).toEqual(['Explore started: list work dir', 'Explore done: list work dir · 4s'])
  })
}

// #474: the list stops naming a foreground agent as its Agent call returns,
// with no end word and no notification.
type End = { name: string; readMs: number; events: ($: Engine) => Promise<unknown>; row: string; toasts: string[] }
const ENDS: End[] = [
  {
    name: 'its answer',
    readMs: 3000,
    events: ($) => turnEnds($, 'a1', 'answer'),
    row: `${DONE}  read the docs`,
    toasts: ['Web-fetch done: read the docs · 4s'],
  },
  {
    name: 'an API error',
    readMs: 3000,
    events: ($) => $.classic.StopFailure({ agent_id: 'a1', error: 'overloaded', last_assistant_message: '' }),
    row: `${GONE}  read the docs · API overloaded`,
    toasts: ['Web-fetch failed: read the docs · API overloaded'],
  },
  {
    name: 'an interrupt',
    readMs: 3000,
    events: ($) => turnEnds($, 'a1', 'aborted'),
    row: `${STOPPED}  read the docs`,
    toasts: [],
  },
  {
    name: 'an interrupt before the first list read',
    readMs: 0,
    events: ($) => turnEnds($, 'a1', 'aborted'),
    row: `${STOPPED}  read the docs`,
    toasts: [],
  },
  {
    name: 'an interrupted turn, then an answered one',
    readMs: 3000,
    events: async ($) => {
      await turnEnds($, 'a1', 'aborted')
      await turnEnds($, 'a1', 'answer')
    },
    row: `${DONE}  read the docs`,
    toasts: ['Web-fetch done: read the docs · 4s'],
  },
  {
    name: 'a refusal',
    readMs: 3000,
    events: ($) => turnEnds($, 'a1', 'refusal'),
    row: `${GONE}  read the docs · refused`,
    toasts: ['Web-fetch failed: read the docs · refused'],
  },
  {
    name: 'a refused turn, then an answered one',
    readMs: 3000,
    events: async ($) => {
      await turnEnds($, 'a1', 'refusal')
      await turnEnds($, 'a1', 'answer')
    },
    row: `${DONE}  read the docs`,
    toasts: ['Web-fetch done: read the docs · 4s'],
  },
  {
    name: 'an API error, then an aborted turn and an answered one',
    readMs: 3000,
    events: async ($) => {
      await $.classic.StopFailure({ agent_id: 'a1', error: 'overloaded', last_assistant_message: '' })
      await turnEnds($, 'a1', 'aborted')
      await turnEnds($, 'a1', 'answer')
    },
    row: `${GONE}  read the docs · API overloaded`,
    toasts: ['Web-fetch failed: read the docs · API overloaded'],
  },
]
for (const { name, readMs, events, row, toasts } of ENDS) {
  test(`an agent the list stops naming ends, after ${name}`, async ($, on) => {
    const clock = mock.clock(on, { now: 0 })
    const world: World = { agents: [], toasts: [] }
    host(on, world)
    await start($)
    await spawn($, 'read the docs', 'web-fetch')
    await clock.advance(readMs)
    await clock.settle()
    await events($)
    world.agents = []
    await clock.advance(1000)
    const { rows } = await sidebarOf($)
    expect(await rows()).toEqual([row])
    await clock.advance(7000)
    expect(await rows()).toEqual([row])
    expect(world.toasts).toEqual(['Web-fetch started: read the docs', ...toasts])
  })
}

// #474, story 8: a refusal never looks like a success, whichever input ends the agent.
const COMPLETED: { name: string; end: ($: Engine, agent: AgentInfo) => unknown }[] = [
  { name: 'the list', end: (_, agent) => (agent.status = 'completed') },
  { name: 'a notification', end: ($) => notify($, 'a1', 'completed', 'Agent "list work dir" finished') },
]
for (const { name, end } of COMPLETED) {
  test(`a refused background agent that ${name} calls completed shows refused`, async ($, on) => {
    const clock = mock.clock(on, { now: 0 })
    const world: World = { agents: [], toasts: [] }
    host(on, world)
    await start($)
    await spawn($, 'list work dir')
    await clock.advance(3000)
    await turnEnds($, 'a1', 'refusal')
    await end($, world.agents[0]!)
    await clock.advance(1000)
    const { rows } = await sidebarOf($)
    expect(await rows()).toEqual([`${GONE}  list work dir · refused`])
    expect(world.toasts).toEqual(['Explore started: list work dir', 'Explore failed: list work dir · refused'])
  })
}

// A killed background agent's turn aborts just before its TaskStop result.
test('a TaskStop after the aborted turn still gives killed, with no toast', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'list work dir')
  await clock.advance(3000)
  await turnEnds($, 'a1', 'aborted')
  await $.tool.call({ tool: 'TaskStop', task_id: 'a1' })
  world.agents[0]!.status = 'killed'
  await clock.advance(3000)
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${STOPPED}  list work dir`])
  expect(world.toasts).toEqual(['Explore started: list work dir'])
})

test('an interrupted agent the list calls running again runs, and its next end is its own', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'read the docs', 'web-fetch')
  await clock.advance(3000)
  await turnEnds($, 'a1', 'aborted')
  const held = world.agents
  world.agents = []
  await clock.advance(1000)
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${STOPPED}  read the docs`])
  world.agents = held
  await clock.advance(1000)
  expect(await rows()).toEqual([`${SWEEP}  read the docs`])
  world.agents = []
  await clock.advance(1000)
  expect(await rows()).toEqual([`${DONE}  read the docs`])
  expect(world.toasts).toEqual(['Web-fetch started: read the docs', 'Web-fetch done: read the docs · 1s'])
})

// Only a `completed` notice waits for the work under an agent.
test('an agent the list stops naming ends over its own running shell', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'read the docs', 'web-fetch')
  await background($, 'sleep 25', 'a1')
  await clock.advance(3000)
  world.agents = []
  await clock.advance(1000)
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  sleep 25`, `${DONE}  read the docs`])
})

test('a background Bash gives a shell row with its command and output file, and its end removes the row', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [], outputPath: '/tmp/x/tasks/b-2.output' }
  host(on, world)
  await start($)
  await background($, 'sleep 2; exit 3\necho never')
  await clock.settle()
  expect(world.tasks?.['b-2']?.outputPath).toBe('/tmp/x/tasks/b-2.output')
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  sleep 2; exit 3 echo never`])
  await clock.advance(2000)
  await notify($, 'b-2', 'failed', 'Background command "sleep 2; exit 3" failed with exit code 3')
  await clock.advance(2100)
  expect(await rows()).toEqual([])
  expect(world.toasts).toEqual(['Shell started: sleep 2; exit 3 echo never', 'Shell failed: sleep 2; exit 3 echo never · exit code 3'])
})

const LIMIT = 'stopped after reaching its background time limit'
for (const { name, command, summary, toasts } of [
  { name: 'a time limit fails', command: 'sleep 30', summary: `Background command "sleep 30" ${LIMIT}`, toasts: ['Shell failed: sleep 30 · timeout'] },
  { name: 'a time limit with a note of the sandbox fails', command: 'sleep 30', summary: `Background command "sleep 30" ${LIMIT}; the sandbox blocked 2 sites`, toasts: ['Shell failed: sleep 30 · timeout'] },
  { name: 'a stop has no toast', command: 'sleep 30', summary: 'Background command "sleep 30" was stopped', toasts: [] },
  { name: 'a stop of a command that names the time limit has no toast', command: `echo ${LIMIT}`, summary: `Background command "echo ${LIMIT}" was stopped`, toasts: [] },
]) {
  test(`the end of a killed shell: ${name}`, async ($, on) => {
    const clock = mock.clock(on, { now: 0 })
    const world: World = { agents: [], toasts: [] }
    host(on, world)
    await start($)
    await background($, command)
    await clock.advance(3000)
    const started = world.toasts.length
    const [id] = Object.keys(world.tasks ?? {})
    await notify($, id!, 'killed', summary)
    await clock.advance(5000)
    const { rows } = await sidebarOf($)
    expect(await rows()).toEqual([])
    expect(world.toasts.slice(started)).toEqual(toasts)
  })
}

test('a queued_command kill and a TaskStop remove a shell with no toast', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await background($, 'sleep 300')
  await background($, 'sleep 60')
  await clock.advance(5000)
  const text = `<system-reminder>\n[SYSTEM NOTIFICATION - NOT USER INPUT]\n<task-notification>\n<task-id>b-300</task-id>\n<status>killed</status>\n<summary>Task "sleep 300" was stopped by the user</summary>\n</task-notification>\n</system-reminder>`
  // On 2.1.288 the test kit can't keep a row: nothing answers `session.append`
  // beneath the plugins, and a test's answer is skipped. ctui's hook reads the
  // row before `next(e)`, so the call's rejection comes after it.
  await $.session
    .append({
      message: { type: 'attachment', name: 'queued_command', content: [{ type: 'text', text }] },
      door: 'delivery',
      origin: { kind: 'engine' },
      uuid: 'u1',
    })
    .catch(() => undefined)
  await $.tool.call({ tool: 'TaskStop', task_id: 'b-60' })
  await clock.advance(2100)
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([])
  expect(world.toasts).toEqual([
    '2 shells started: sleep 300, …',
  ])
})

test('a shell and a Workflow run that end during a foreground call end at once, with one toast each', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'list work dir')
  await background($, 'sleep 30')
  await $.tool.call({ tool: 'Workflow', script: 'export const meta = {}' })
  await clock.advance(9000)
  const started = world.toasts.length
  // A session that resumes writes false `stopped` rows.
  await queueNotice($, 'b-30', 'stopped', "Background shell command didn't finish before the previous session ended")
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  list work dir`, `${SWEEP}  sleep 30`, `${SWEEP}  review`])
  const shellEnd = ['b-30', 'failed', 'Background command "sleep 30" failed with exit code 3'] as const
  await queueNotice($, ...shellEnd)
  await queueNotice($, 'w1', 'completed', 'Workflow "review" completed')
  // The list tells the end of an agent: a queued notification can be older than its next run.
  await queueNotice($, 'a1', 'completed', 'Agent "list work dir" completed')
  expect(await rows()).toEqual([`${SWEEP}  list work dir`, `${DONE}  review`])
  // The turn reaches its next step, and Claude Code delivers the notification.
  await clock.advance(9000)
  await notify($, ...shellEnd)
  await clock.advance(6300)
  expect(world.toasts.slice(started)).toEqual(['Shell failed: sleep 30 · exit code 3', 'Workflow done: review · 9s'])
})

test("a subagent's shell ends through the row delivered into that subagent's loop", async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'nested sleeper', 'general-purpose')
  await background($, 'sleep 5', 'a1')
  await clock.advance(5000)
  await appendNotice($, 'b-5', 'completed', 'Background command "sleep 5" completed (exit code 0)', 'a1')
  await clock.settle()
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  nested sleeper`])
  expect(world.toasts.at(-1)).toBe('Shell done: sleep 5 · 5s')
})

// #474: a task that ends while the main turn runs reports only as a
// door-`prompt` row with no `agentId`. /resume writes false `stopped` rows
// through the same door.
for (const [status, rowsAfter, toastsAfter] of [
  [
    'completed',
    [`${DONE}  review`, `${DONE}  list work dir`],
    ['Explore done: list work dir · 9s', 'Shell done: sleep 30 · 9s', 'Workflow done: review · 9s'],
  ],
  ['stopped', [`${SWEEP}  list work dir`, `${SWEEP}  sleep 30`, `${SWEEP}  review`], []],
  ['failed', [`${SWEEP}  list work dir`, `${SWEEP}  sleep 30`, `${SWEEP}  review`], []],
] as const) {
  test(`a mid-turn row that says ${status}, against a held agent, shell and Workflow run`, async ($, on) => {
    const clock = mock.clock(on, { now: 0 })
    const world: World = { agents: [], toasts: [] }
    host(on, world)
    await start($)
    await spawn($, 'list work dir')
    await background($, 'sleep 30')
    await $.tool.call({ tool: 'Workflow', script: 'export const meta = {}' })
    await clock.advance(9000)
    const started = world.toasts.length
    for (const id of ['a1', 'b-30', 'w1']) await appendNotice($, id, status, `Task ${status}`)
    await clock.advance(6300)
    const { rows } = await sidebarOf($)
    expect(await rows()).toEqual([...rowsAfter])
    expect(world.toasts.slice(started)).toEqual([...toastsAfter])
  })
}

// #246, 2.1.292: an agent that ends its turn to wait on its own background
// shell sends a `completed` notice and reads `waiting`, then `running` when
// the shell wakes it.
test('an agent waiting on its own shell keeps its row and the shell under it', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'bg waiter', 'general-purpose')
  await background($, 'sleep 25', 'a1')
  await clock.advance(6000)
  const toasts = [...world.toasts]
  await notify($, 'a1', 'completed', 'Agent "bg waiter" is waiting on its own background work')
  world.agents[0]!.status = 'waiting'
  await clock.advance(10_000)
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  bg waiter`, `${SWEEP}  sleep 25`])
  expect(world.toasts).toEqual(toasts)

  await appendNotice($, 'b-25', 'completed', 'Background command "sleep 25" completed (exit code 0)', 'a1')
  world.agents[0]!.status = 'running'
  await clock.advance(1000)
  await notify($, 'a1', 'completed', 'Agent "bg waiter" finished')
  world.agents[0]!.status = 'completed'
  await clock.advance(4200)
  expect((await rows())[0]).toBe(`${DONE}  bg waiter`)
  expect(world.toasts.slice(toasts.length)).toEqual([
    'Shell done: sleep 25 · 16s',
    'General-purpose done: bg waiter · 17s',
  ])
})

// The shell can end before that notice arrives: then no running row is under
// the agent, and the notice's own words say that the agent goes on.
test('an agent whose shell ends before its waiting notice arrives keeps running to its real end', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'bg waiter', 'general-purpose')
  await background($, 'sleep 25', 'a1')
  await clock.advance(6000)
  await appendNotice($, 'b-25', 'completed', 'Background command "sleep 25" completed (exit code 0)', 'a1')
  await notify($, 'a1', 'completed', 'Agent "bg waiter" is waiting on its own background work')
  await clock.advance(3000)
  const { rows } = await sidebarOf($)
  expect((await rows())[0]).toBe(`${SWEEP}  bg waiter`)
  await notify($, 'a1', 'completed', 'Agent "bg waiter" finished')
  await clock.advance(3000)
  expect((await rows())[0]).toBe(`${DONE}  bg waiter`)
  expect(world.toasts.slice(2)).toEqual([
    'Shell done: sleep 25 · 6s',
    'General-purpose done: bg waiter · 9s',
  ])
})

// #497: ctui 1.0.3 never ended a foreground agent's row, and /reload-plugins
// keeps the state, so the row comes back with no proof that the list held it.
const NINE_HOURS = 9 * 3_600_000
const leftRow = () => ({
  a1: task({ id: 'a1', type: 'web-fetch', label: 'read the docs', listed: 'running' }),
})

test('a row left by 1.0.3 goes on the first list read with the shell under it, and no toast', async ($, on) => {
  const clock = mock.clock(on, { now: NINE_HOURS })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  world.tasks = {
    ...leftRow(),
    'b-25': task({ id: 'b-25', kind: 'shell', type: 'shell', label: 'sleep 25', parent: 'a1' }),
    'b-30': task({ id: 'b-30', kind: 'shell', type: 'shell', label: 'sleep 30' }),
  }
  await start($)
  await clock.advance(1000)
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  sleep 30`])
  await clock.advance(3000)
  expect(world.toasts).toEqual([])
})

test('a row left by 1.0.3 whose agent still runs stays, and ends when the list stops naming it', async ($, on) => {
  const clock = mock.clock(on, { now: NINE_HOURS })
  const world: World = {
    agents: [listed({ id: 'a1', description: 'read the docs', type: 'web-fetch' })],
    toasts: [],
    // 1.0.5 kept no list of the work, so the messages give it.
    messages: [agentCall('a1', 'web-fetch', 'read the docs')],
  }
  host(on, world)
  world.tasks = leftRow()
  await start($)
  await clock.advance(3000)
  const { rows, details } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  read the docs`])
  expect(await details()).toEqual(['web-fetch · 9h 00m'])
  world.agents = []
  await clock.advance(1000)
  expect(await rows()).toEqual([`${DONE}  read the docs`])
  expect(world.toasts).toEqual(['Web-fetch done: read the docs · 9h 00m'])
})

test('a new agent the list does not name yet keeps its row', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [], read: async () => [] }
  host(on, world)
  await start($)
  await spawn($, 'list work dir')
  await clock.advance(3000)
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  list work dir`])
  world.read = undefined
  await clock.advance(3000)
  expect(await rows()).toEqual([`${SWEEP}  list work dir`])
  expect(world.toasts).toEqual(['Explore started: list work dir'])
})

// What the person does, then the session `to`, with no tasks.
async function changeSession($: Engine, world: World, reason: 'clear' | 'resume', to = 's2') {
  await $.session.end({ reason, sessionId: world.session ?? 's1', resume: { id: to } })
  world.session = to
  world.tasks = undefined
}

for (const reason of ['clear', 'resume'] as const) {
  test(`/${reason} carries running work, and drops an agent the list no longer names with its shell`, async ($, on) => {
    const clock = mock.clock(on, { now: 0 })
    const world: World = { agents: [], toasts: [] }
    host(on, world)
      await start($)
    await spawn($, 'list work dir')
    await spawn($, 'read the docs', 'web-fetch')
    await background($, 'sleep 25', 'a2')
    await background($, 'sleep 30')
    await $.tool.call({ tool: 'Workflow', script: 'export const meta = {}' })
    world.agents.push(listed({ id: 'old', description: 'gone', type: 'Explore', status: 'completed', taskStatus: 'completed' }))
    await clock.advance(20_000)
    const toasts = [...world.toasts]
    await changeSession($, world, reason)
    world.agents = world.agents.filter((agent) => agent.id !== 'a2')
    await clock.advance(1000)
    const { rows, details } = await sidebarOf($)
    expect(await rows()).toEqual([`${SWEEP}  list work dir`, `${SWEEP}  sleep 30`, `${SWEEP}  review`])
    expect(await details()).toEqual(['Explore · 21s', '21s', '21s'])
    await clock.advance(3000)
    expect(world.toasts).toEqual(toasts)

    await notify($, 'b-30', 'completed', 'Background command "sleep 30" completed (exit code 0)')
    await clock.settle()
    expect(world.toasts.at(-1)).toBe('Shell done: sleep 30 · 24s')

    // The carried agent is a held row like any other: it ends as one.
    world.agents = []
    await clock.advance(3000)
    expect(await rows()).toContain(`${DONE}  list work dir`)
    expect(world.toasts.at(-1)).toBe('Explore done: list work dir · 25s')
  })
}

test('a list read that started before /clear decides no carried row', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  let answer = (_: AgentInfo[]) => {}
  world.read = () => new Promise((resolve) => (answer = resolve))
  await clock.advance(1000)
  // The agent starts after the read did, so that read doesn't name it.
  await spawn($, 'list work dir')
  await changeSession($, world, 'clear')
  answer([])
  world.read = undefined
  await clock.settle()
  await clock.advance(1000)
  const { rows, details } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  list work dir`])
  expect(await details()).toEqual(['Explore · 1s'])
})

test('a failed list read leaves the carried rows to a later tick, over a second /clear too', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'list work dir')
  await background($, 'sleep 30')
  await background($, 'sleep 40')
  await clock.advance(1000)
  world.read = () => Promise.reject(new Error('refused'))
  await changeSession($, world, 'clear')
  await clock.advance(1000)
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([])

  // An end between the two takes its row out, as at any /clear.
  await notify($, 'b-40', 'completed', 'Background command "sleep 40" completed (exit code 0)')
  await changeSession($, world, 'clear')
  world.read = undefined
  await clock.advance(1000)
  expect(await rows()).toEqual([`${SWEEP}  list work dir`, `${SWEEP}  sleep 30`])
})

// #474: carried rows wait for the new session's first list read, and an end can
// arrive before it.
test('ends that arrive before the first list read after /clear end the carried rows, one toast each', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'bg waiter', 'general-purpose')
  await background($, 'sleep 25', 'a1')
  await background($, 'sleep 30')
  await $.tool.call({ tool: 'Workflow', script: 'export const meta = {}' })
  world.agents[0]!.status = 'waiting'
  await clock.advance(9000)
  const started = world.toasts.length
  world.read = () => Promise.reject(new Error('refused'))
  await changeSession($, world, 'clear')
  await notify($, 'a1', 'completed', 'Agent "bg waiter" is waiting on its own background work')
  await appendNotice($, 'b-25', 'completed', 'Background command "sleep 25" completed (exit code 0)', 'a1')
  await notify($, 'b-30', 'failed', 'Background command "sleep 30" failed with exit code 3')
  await notify($, 'w1', 'completed', 'Workflow "review" completed')
  await notify($, 'a1', 'completed', 'Agent "bg waiter" finished')
  await clock.advance(1000)
  world.agents[0]!.status = 'completed'
  world.read = undefined
  await clock.advance(1000)
  const { rows } = await sidebarOf($)
  const both = [`${DONE}  review`, `${DONE}  bg waiter`]
  expect(await rows()).toEqual(both)
  await clock.advance(9000)
  expect(await rows()).toEqual(both)
  expect(world.toasts.slice(started)).toEqual([
    'Shell done: sleep 25 · 9s',
    'Shell failed: sleep 30 · exit code 3',
    'Workflow done: review · 9s',
    'General-purpose done: bg waiter · 9s',
  ])
})

// Another mod can refuse ctui's task read or write. The mark or the end is
// lost, and the hook still answers. The test kit skips a hook that rejects, so
// it can't show the difference: call ctui's own hook, with a `$` that refuses.
const NOTICE = [{ type: 'text', text: noticeOf('b-30', 'completed', 'Background command "sleep 30" completed') }]
for (const { name, event, door, e } of [
  { name: "an agent's turn end", event: 'turn.complete', door: undefined, e: { agentId: 'a1', reason: 'aborted' } },
  { name: 'a mid-turn notification row', event: 'session.append', door: 'prompt', e: { message: { content: NOTICE } } },
]) {
  test(`with the tasks refused, the hook on ${name} still answers`, async () => {
    const hooks: ((...args: unknown[]) => unknown)[] = []
    const record = (at: string, ...rest: unknown[]) => {
      if (at === event && (rest[0] as { door?: string }).door === door) hooks.push(rest.at(-1) as (typeof hooks)[number])
    }
    register(record as unknown as On, {})
    const refuse = () => Promise.reject(new Error('refused by acme'))
    const $ = { state: { get: refuse, set: refuse }, clock: { now: async () => 0 } }
    expect(hooks).toHaveLength(1)
    expect(await hooks[0]!($, e, () => 'the answer')).toBe('the answer')
  })
}

// #245, 2.1.292: a workflow agent fires `agent.spawn` with `workflow` set, and
// no list names its id.
test('a Workflow run is one row of its own group; a shell of its agent names it and gives no toast', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world = { agents: [] as AgentInfo[], toasts: [] as string[], files: ['/tmp/wf/w1/agent-x9.jsonl'] }
  host(on, world)
  await start($)
  await $.tool.call({ tool: 'Workflow', script: 'export const meta = {}' })
  await spawn($, 'lint', 'workflow-subagent', { workflow: { runId: 'wf_1', agentIndex: 1 } })
  await background($, 'sleep 9', 'x9')
  await background($, 'sleep 7', 'teammate')
  await clock.advance(3000)
  const { rows, details } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  sleep 9`, `${SWEEP}  review`])
  expect(await details()).toEqual(['@workflow · 3s', '3s'])

  await notify($, 'w1', 'completed', 'Workflow "review" completed')
  await clock.advance(2100)
  expect(await rows()).toEqual([`${DONE}  review`])
  expect(world.toasts).toEqual(['Workflow started: review', 'Workflow done: review · 3s'])
})

// #244, 2.1.292: a teammate fires `agent.spawn`, and the list names it too. Its
// TaskStop names its task id (the probe's below), not the spawn's `agentId`.
test('a teammate, its shell and its TaskStop get no row and no toast', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  const { agentId } = await spawn($, 'reviewer', 'teammate', { name: 'reviewer', isTeammate: true })
  await background($, 'sleep 7', agentId)
  await clock.advance(1000)
  await $.tool.call({ tool: 'TaskStop', task_id: 'tin1b73zq' })
  await clock.advance(3000)
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([])
  expect(world.toasts).toEqual([])
})

test('toasts come 2100 ms apart, an end ahead of waiting starts', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'one')
  await clock.advance(500)
  expect(world.toasts).toEqual(['Explore started: one'])
  await background($, 'sleep 30')
  world.agents[0]!.status = 'completed'
  await clock.advance(2000)
  expect(world.toasts).toHaveLength(1)
  await clock.advance(100)
  expect(world.toasts).toEqual(['Explore started: one', 'Explore done: one · 1s'])
  await clock.advance(2000)
  expect(world.toasts).toHaveLength(2)
  await clock.advance(100)
  expect(world.toasts.slice(2)).toEqual(['Shell started: sleep 30'])
})

test('4 subagents that start together give one start toast', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  for (const name of ['Review the tests', 'Find the callers', 'Read the docs', 'Check the types']) {
    await spawn($, name)
    await clock.advance(100)
  }
  await clock.advance(6000)
  expect(world.toasts).toEqual(['4 subagents started: Review the tests, …'])
})

test('a new session drops the toasts that wait, and its own still show', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'one')
  await clock.advance(500)
  await background($, 'sleep 30')
  await changeSession($, world, 'clear')
  await clock.advance(5000)
  expect(world.toasts).toEqual(['Explore started: one'])
  await background($, 'sleep 40')
  await clock.advance(500)
  expect(world.toasts.slice(1)).toEqual(['Shell started: sleep 40'])
})

const NO_TOASTS = { options: { agents_toasts: false } }

test('agents_toasts off enqueues nothing, and the rows still draw', NO_TOASTS, async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'list work dir')
  await background($, 'sleep 5')
  await clock.advance(5000)
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  list work dir`, `${SWEEP}  sleep 5`])
  expect(world.toasts).toEqual([])
})

// Another session saves the settings, and this one takes them on its next tick.
const OFF = { agents_enable: false, agents_toasts: false }

test('with the section and the toasts off, the work is recorded, and the section shows it once on', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  const entries: Record<string, unknown> = { settings: OFF }
  let reads = 0
  world.read = async () => (reads++, world.agents)
  host(on, world)
  answerStore(on, { entries })
  await start($)
  await clock.advance(3000)
  // With no work, the section that is off reads and keeps nothing.
  expect([reads, world.work]).toEqual([0, {}])
  await spawn($, 'read the docs', 'web-fetch')
  await spawn($, 'list work dir')
  await background($, 'sleep 30')
  await background($, 'sleep 5')
  await $.tool.call({ tool: 'Workflow', script: 'export const meta = {}' })
  await clock.advance(4000)
  // The list drops a foreground subagent at its end, and nothing else tells it.
  world.agents = world.agents.filter(({ id }) => id !== 'a1')
  await notify($, 'b-5', 'completed', 'Background command "sleep 5" completed (exit code 0)')
  await notify($, 'w1', 'completed', 'Workflow "review" completed')
  await clock.advance(60_000)
  entries.settings = { agents_toasts: false }
  await clock.advance(2000)
  const { rows, details } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  list work dir`, `${SWEEP}  sleep 30`, `${DONE}  read the docs`, `${DONE}  review`])
  expect(await details()).toEqual(['Explore · 1m 06s', '1m 06s', 'web-fetch · 5s', 'workflow · 4s'])
  expect(world.toasts).toEqual([])
})

for (const { name, before, after } of [
  {
    name: 'an end that the list told while they were off',
    before: async (_: Engine, world: World) => void (world.agents[0]!.status = 'completed'),
    after: async () => undefined,
  },
  {
    name: 'an end just before they came on',
    before: async () => undefined,
    after: async (_: Engine, world: World) => void (world.agents[0]!.status = 'completed'),
  },
  {
    name: 'a failure whose notification arrives after they came on',
    before: ($: Engine) => $.classic.StopFailure({ agent_id: 'a1', error: 'overloaded' }),
    after: ($: Engine) => notify($, 'a1', 'failed', 'Agent "list work dir" failed: API error: overloaded. Try again'),
  },
]) {
  test(`toasts turned on tell nothing of ${name}, and tell the next end`, async ($, on) => {
    const clock = mock.clock(on, { now: 0 })
    const world: World = { agents: [], toasts: [] }
    const entries: Record<string, unknown> = { settings: OFF }
    host(on, world)
    answerStore(on, { entries })
    await start($)
    await spawn($, 'list work dir')
    await spawn($, 'read the docs')
    await clock.advance(2000)
    await before($, world)
    await clock.advance(2000)
    entries.settings = { agents_enable: false }
    // This tick puts the toasts on; the next one is the first full read with them.
    await clock.advance(1000)
    await after($, world)
    await clock.advance(5000)
    expect(world.toasts).toEqual([])
    world.agents[1]!.status = 'completed'
    await clock.advance(3000)
    expect(world.toasts).toEqual(['Explore done: read the docs · 11s'])
  })
}

// A change in `/config` reloads ctui, and only the tasks tell of the time before.
test('toasts that come on with a reload tell nothing of an end that the first list read finds', async ($, on) => {
  const clock = mock.clock(on, { now: 9000 })
  const world: World = {
    agents: [listed({ id: 'a1', description: 'list work dir', type: 'Explore', status: 'completed' })],
    toasts: [],
    tasks: { a1: { id: 'a1', kind: 'agent', type: 'Explore', label: 'list work dir', status: 'running', listed: 'running', startedAt: 0, provenAt: 1000 } },
  }
  host(on, world)
  await start($)
  await clock.advance(5000)
  expect(world.tasks!.a1!.status).toBe('completed')
  expect(world.toasts).toEqual([])
  await spawn($, 'read the docs')
  await clock.advance(5000)
  expect(world.toasts).toEqual(['Explore started: read the docs'])
})

// The messages as `$.session.messages()` gives them.
function agentCall(id: string, type: string, description: string, more: Partial<SessionMessage['toolUses'][number]> = {}): SessionMessage {
  return {
    role: 'assistant',
    text: '',
    toolUses: [{ tool_use_id: `toolu_${id}`, tool: 'Agent', input: { subagent_type: type, description }, agentId: id, ...more }],
  }
}
const said = (role: 'user' | 'assistant', text: string): SessionMessage => ({ role, text, toolUses: [] })

test('an ended subagent stays after Claude Code drops it, and leaves the list while it runs again', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [], lasts: new Set() }
  host(on, world)
  await start($)
  await spawn($, 'list work dir')
  await clock.advance(3000)
  const [agent] = world.agents
  agent!.status = 'completed'
  await clock.advance(1000)
  world.agents = []
  // Past the 1 minute after which ctui removes a row without proof. Each second
  // runs a full tick, so a much longer time passes the limit of a test in CI.
  await clock.advance(65_000)
  const { rows, details } = await sidebarOf($)
  expect(await rows()).toEqual([`${DONE}  list work dir`])
  expect(world.lasts).toEqual(new Set(['transcript']))
  world.agents = [{ ...agent!, status: 'running' }]
  await clock.advance(3000)
  expect(await rows()).toEqual([`${SWEEP}  list work dir`])
  // The time is that of the run.
  expect(await details()).toEqual(['Explore · 2s'])
  world.agents = [{ ...agent!, status: 'failed' }]
  await clock.advance(1000)
  expect(await rows()).toEqual([`${GONE}  list work dir`])
  expect(await details()).toEqual(['Explore · 3s'])
})

for (const { name, starts, answer, ends, running } of [
  {
    name: 'a subagent',
    starts: ($: Engine): Promise<unknown> => spawn($, 'list work dir'),
    answer: { agentId: 'a1' },
    ends: ($: Engine) => notify($, 'a1', 'completed', 'Agent "list work dir" finished'),
    running: `${SWEEP}  list work dir`,
  },
  {
    name: 'a Workflow run',
    starts: ($: Engine): Promise<unknown> => $.tool.call({ tool: 'Workflow', script: 'export const meta = {}' }),
    answer: { result: { taskId: 'w1' } },
    ends: ($: Engine) => notify($, 'w1', 'completed', 'Workflow "review" completed'),
    running: `${SWEEP}  review`,
  },
]) {
  test(`${name} starts and shows with the session id refused, and only its ended row is lost`, async ($, on) => {
    const clock = mock.clock(on, { now: 0 })
    const world: World = { agents: [], toasts: [], refusesId: true }
    host(on, world)
    await start($)
    expect(await starts($)).toMatchObject(answer)
    await clock.settle()
    world.refusesId = false
    const { rows } = await sidebarOf($)
    expect(await rows()).toEqual([running])
    await clock.advance(1000)
    await ends($)
    await clock.advance(1000)
    expect(await rows()).toEqual([])
  })
}

test('a rewind removes the subagents that the removed messages started, and keeps one that ended in them', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'one')
  await clock.advance(1000)
  const before = world.work!.s1!.value
  await spawn($, 'two')
  await clock.advance(1000)
  for (const agent of world.agents) agent.status = 'completed'
  await clock.advance(1000)
  const { rows } = await sidebarOf($)
  expect(new Set(await rows())).toEqual(new Set([`${DONE}  one`, `${DONE}  two`]))
  world.work!.s1 = { value: before, version: 99 }
  expect(await rows()).toEqual([`${DONE}  one`])
  await clock.advance(2000)
  expect(world.work!.s1!.value?.map(({ label, end }) => [label, end?.status])).toEqual([['one', 'completed']])
})

test('/clear empties the ended list, and /resume brings back that of the session', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [], agentMessages: { a2: [said('user', 'two'), said('assistant', 'ok')] } }
  host(on, world)
  await start($)
  await spawn($, 'one')
  await spawn($, 'two')
  await clock.advance(1000)
  world.agents[0]!.status = 'failed'
  await clock.advance(1000)
  await changeSession($, world, 'clear')
  await clock.advance(1000)
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  two`])
  // It ends in the new session, so both sessions have its end.
  world.agents = []
  await clock.advance(1000)
  expect(await rows()).toEqual([`${DONE}  two`])
  await changeSession($, world, 'resume', 's1')
  await clock.advance(2000)
  expect(await rows()).toEqual([`${GONE}  one`, `${DONE}  two`])
})

test('a start that is kept only after /clear does not reach the new session', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await spawn($, 'list work dir')
  await changeSession($, world, 'clear')
  world.agents = []
  await clock.advance(3000)
  expect(world.work!.s2?.value).toEqual([])
})

// Every read of a waiting hook sees the tasks from before its call.
test('a shell that ended while another call ran does not come back', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const world: World = { agents: [], toasts: [] }
  host(on, world)
  await start($)
  await background($, 'sleep 30')
  const old = { value: world.tasks!, version: 2 }
  await notify($, 'b-30', 'completed', 'Background command "sleep 30" completed (exit code 0)')
  world.stale = old
  const second = background($, 'sleep 40')
  await clock.settle()
  await second
  const { rows } = await sidebarOf($)
  expect(await rows()).toEqual([`${SWEEP}  sleep 40`])
})

const NOTE = (id: string, status: string, summary: string, more = '') => said('user', noticeOf(id, status, summary).replace('</summary>', `</summary>${more}`))
test('a session from before ctui kept the work takes it from its messages, each call one time', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const messages = [
    agentCall('f1', 'web-fetch', 'read the docs', { durationMs: 48_000, text: 'ok' }),
    agentCall('b1', 'Explore', 'waits'),
    agentCall('b2', 'Explore', 'killed one'),
    agentCall('b3', 'Plan', 'fails'),
    agentCall('m1', 'Explore', 'answered in a turn'),
    agentCall('m2', 'Explore', 'cut off'),
    agentCall('m3', 'Explore', 'unknown'),
    agentCall('r1', 'Explore', 'still runs'),
    agentCall('t1', 'teammate', 'a teammate', { result: { status: 'teammate_spawned' } }),
    {
      ...said('assistant', ''),
      toolUses: [
        { tool_use_id: 'w', tool: 'Workflow', input: {}, result: { status: 'async_launched', taskId: 'w1', workflowName: 'review' } },
        { tool_use_id: 's', tool: 'TaskStop', input: {}, result: { task_id: 'b2' } },
      ],
    },
    NOTE('b1', 'completed', 'Agent "waits" is waiting on its own background work'),
    // /resume writes false `stopped` rows.
    NOTE('m1', 'stopped', 'Agent "answered in a turn" did not finish'),
    NOTE('b3', 'failed', "Agent failed: Agent terminated early due to an API error: Rate limit exceeded. Retry."),
    NOTE('w1', 'completed', 'Workflow "review" completed', '<usage><duration_ms>5000</duration_ms></usage>'),
  ]
  const world: World = {
    agents: [listed({ id: 'r1', description: 'still runs', type: 'Explore' })],
    toasts: [],
    messages: [...messages, ...messages],
    agentMessages: {
      b1: [said('user', 'go'), said('assistant', 'done')],
      m1: [said('user', 'go'), said('assistant', 'done')],
      m2: [said('user', 'go'), { role: 'assistant', text: 'I look', toolUses: [{ tool_use_id: 'x', tool: 'Read', input: {} }] }],
      r1: [said('user', 'go')],
    },
  }
  host(on, world)
  await start($)
  await clock.advance(3000)
  const { rows, details } = await sidebarOf($)
  expect((await rows()).slice(0, 4)).toEqual([`${DONE}  review`, `${GONE}  fails · Rate limit exceeded`, `${STOPPED}  killed one`, `${STOPPED}  cut off`])
  expect((await details())[0]).toBe('workflow · 5s')
  expect(world.work!.s1!.value?.map(({ id, end }) => [id, end?.status])).toEqual([
    ['f1', 'completed'],
    ['b1', 'completed'],
    ['m1', 'completed'],
    ['m2', 'stopped'],
    ['m3', undefined],
    ['r1', undefined],
    ['b2', 'stopped'],
    ['b3', 'failed'],
    ['w1', 'completed'],
  ])
  // It ends with no task of ctui, as one from before ctui was installed.
  world.agents = []
  world.agentMessages!.r1!.push(said('assistant', 'done'))
  await clock.advance(1000)
  await clock.advance(1000)
  expect(world.work!.s1!.value?.find(({ id }) => id === 'r1')?.end?.status).toBe('completed')
})

// The messages after a resume, as a fake API that refuses the requests of the
// subagents gave them on 2.1.346 and 2.1.358 (#558).
const refused = (text: string) => ({ agentId: undefined, isError: true as const, text, result: `Error: ${text}` })
for (const { name, call, last, expected } of [
  { name: 'a background subagent that an API error ended', call: {}, last: API_ERRORS[0], expected: [`${GONE}  fails · API Error: 400 bad request`] },
  { name: 'an API error that does not name itself', call: {}, last: API_ERRORS[1], expected: [`${GONE}  fails · Prompt is too long`] },
  { name: 'an answer about an API error', call: {}, last: 'API Error: 400 is the cause', expected: [`${DONE}  fails`] },
  {
    name: 'a foreground subagent that an API error ended',
    call: refused('Agent terminated early due to an API error: API Error: 400 bad request. Try again (error type unknown, HTTP 400)'),
    last: undefined,
    expected: [`${GONE}  fails · API Error: 400 bad request`],
  },
  { name: 'a call that started no subagent', call: refused("Agent type 'nope' not found. Available agents: Explore"), last: undefined, expected: [] },
]) {
  test(`the list from the messages: ${name}`, async ($, on) => {
    const clock = mock.clock(on, { now: 0 })
    host(on, {
      agents: [],
      toasts: [],
      messages: [agentCall('a1', 'Explore', 'fails', call)],
      agentMessages: last === undefined ? {} : { a1: [said('user', 'go'), said('assistant', last)] },
    })
    await start($)
    await clock.advance(3000)
    const { rows } = await sidebarOf($)
    expect(await rows()).toEqual(expected)
  })
}
