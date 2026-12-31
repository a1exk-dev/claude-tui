import type { On, SessionMessage, ToolInfo } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

import { register } from '../hooks/register'
import type { McpUse } from '../types'

// The `mcp` Sidebar plugin (#544) through register.tsx's hooks: the server list
// of Claude Code gives the states, and the calls of the session the counts.

// cspell:ignore authysign sentryfailed slowconnecting docsuser playwrightconnecting docsfailed
const CONNECTED = '\u{f05e1}'
const SIGN_IN = '\u{f0028}'
const CONNECTING = '\u{f043e}'
const FAILED = '\u{f0159}'
const OFF = '\u{f0377}'
const FRAMES = Array.from({ length: 8 }, (_, index) => String.fromCodePoint(0xf0a9e + index))
const MOVING = FRAMES[0]!

const MCP = {
  options: { context_enable: false, speed_enable: false, limits_enable: false, todo_enable: false, skills_enable: false, agents_enable: false },
} as const

const paneOf = (isFocused = false) =>
  ({
    plugin: 'ctui',
    surface: 'terminal',
    component: 'Pane',
    requestId: 'sidebar',
    props: { title: 'Sidebar', isFocused, bodyColumns: 42, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} },
  }) as const

type State = 'connected' | 'pending' | 'failed' | 'needs-auth' | 'disabled'
type Answer = { result?: unknown; isError?: true; deny?: string }
const GOOD: Answer = { result: 'ok' }
const ERROR: Answer = { result: 'the tool said no', isError: true }

// What Claude Code holds, changed by a test as it goes: a session in /srv/x/app
// inside the repo /srv/x. A kept value belongs to its session, as
// `lasts: 'transcript'` keeps it.
type World = {
  session: string
  cwd: string
  servers?: Record<string, State>
  tools: Record<string, number> // by server segment
  files: Record<string, unknown>
  stats: string[] // the paths whose time of change ctui read
  settings: Record<string, unknown> // the merged settings
  policy: Record<string, unknown> // the managed settings
  saved?: Record<string, number> // those saved in /ctui
  kept: Record<string, McpUse[] | undefined>
  lasts: (string | undefined)[]
  messages: SessionMessage[]
  agentMessages: SessionMessage[]
  answer: (tool: string) => Answer | Promise<Answer>
  programs: string[]
}

async function start($: Engine, on: On, given: Partial<World> = {}, env: Record<string, string> = {}) {
  const world: World = {
    session: 's1',
    cwd: '/srv/x/app',
    tools: {},
    files: {},
    stats: [],
    settings: {},
    policy: {},
    kept: {},
    lasts: [],
    messages: [],
    agentMessages: [],
    answer: () => GOOD,
    programs: [],
    ...given,
  }
  const clock = mock.clock(on, { now: 1000 })
  mock.env(on, { HOME: '/home/a', ...env })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('session.id', () => ({ value: world.session }))
  on('session.cwd', () => ({ value: world.cwd }))
  on('session.version', () => ({ value: { version: '2.1.358' } }))
  on('session.messages', (_, e) => ({ value: e.agentId === undefined ? world.messages : world.agentMessages }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000 }, rateLimits: [] } }))
  on('agent.list', () => ({ value: [{ id: 'a1', type: 'Explore', description: '', status: 'running' }] as never }))
  on('command.list', () => ({ value: [] }))
  on('env.set', () => ({ value: {} }))
  on('tool.list', () => ({
    value: Object.entries(world.tools).flatMap(([server, count]) =>
      Array.from({ length: count }, (_, i): ToolInfo => ({ name: `mcp__${server}__t${i}`, description: '', mcp: true })),
    ),
  }))
  on('fs.exists', (_, e) => ({ value: e.path === '/srv/x/.git' || e.path === '/srv/y/.git' }))
  on('fs.stat', (_, e) => {
    world.stats.push(e.path)
    if (!world.files[e.path]) throw new Error('ENOENT')
    return { value: { kind: 'file', size: 1, mtimeMs: 1, isLink: false } }
  })
  on('fs.read', (_, e) => {
    const file = world.files[e.path]
    if (!file && e.path.endsWith('mcp.json')) throw new Error('ENOENT')
    return { value: JSON.stringify(file ?? {}) }
  })
  on('settings.read', (_, e) => ({ value: e.source === 'policy' ? world.policy : world.settings }))
  on('store.get', (_, e) => ({ value: e.key === 'settings' ? world.saved : undefined }))
  on('process.run', (_, e) => {
    world.programs.push(e.argv[0] ?? '')
    return { value: { exitCode: 128, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('classic.PostToolUse', () => ({}))
  on('classic.CwdChanged', () => ({}))
  on('ui.invalidate', () => ({ value: undefined }))
  on('tool.call', async (_, e, next) => (e.tool.startsWith('mcp__') ? ((await world.answer(e.tool)) as never) : next(e)))
  let version = 1
  on('state.get', (_, e, next) => {
    const { plugin, key }: { plugin: string; key: string } = e
    if (plugin === 'engine' && key === 'servers') {
      const servers = world.servers && Object.entries(world.servers).map(([name, state]) => ({ name, scope: 'user', state }))
      return { value: { value: servers, version: 0 } } as never
    }
    return e.key === 'mcpUses' ? { value: { value: world.kept[world.session], version } } : next(e)
  })
  on('state.set', (_, e, next) => {
    if (e.key !== 'mcpUses') return next(e)
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    world.kept[world.session] = e.value as McpUse[]
    world.lasts.push(e.lasts)
    return { value: { isSet: true, version: ++version } }
  })
  const boot = async () => {
    await $.session.start({ cwd: world.cwd, surface: 'terminal', isInteractive: true })
    await clock.advance(1000)
  }
  await boot()
  const pane = await $.ui.mount(paneOf())
  const settle = async () => {
    await clock.settle()
    await pane.redraw()
  }
  // The rows of the lists as drawn: each row's `Client`, by its text.
  const rows = async () => {
    await settle()
    const clients = await pane.findAll({ type: 'Client' })
    const keys = clients.map(({ key }) => String(key)).filter((key) => key.startsWith('row-mcp/'))
    return Promise.all(keys.map(async (key) => (await pane.find({ type: 'Box', in: key }))?.text))
  }
  // The right side of the title row.
  const title = async () => {
    await settle()
    return (await pane.findAll({ type: 'Text', in: 'foldrow-mcp' }))[1]?.text
  }
  const click = async (item: string) => {
    await settle()
    await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: item })
    await settle()
  }
  const has = async (text: string) => {
    await settle()
    return (await pane.find({ type: 'Text', text })) !== undefined
  }
  const colorOf = async (row: string, text: RegExp) => (await pane.findAll({ type: 'Text', text, in: row })).at(-1)?.props.color
  const second = () => clock.advance(1000)
  return { world, clock, pane, boot, rows, title, click, has, colorOf, second }
}

let ids = 0
const call = ($: Engine, tool: string, agentId?: string, id = `toolu_${++ids}`) =>
  $.tool.call({ tool, tool_use_id: id, ...(agentId && { agentId }) } as never)

const leave = ($: Engine, reason: 'clear' | 'resume') => $.session.end({ reason, sessionId: 's1', resume: { id: 's1' } })

// An answer that a test gives when it wants to.
function held() {
  const answers: ((answer: Answer) => void)[] = []
  return { answers, answer: () => new Promise<Answer>((resolve) => answers.push(resolve)) }
}

const UNUSED = 'row-mcp/closed:unused'

test('each state of the server list has its mark, its text and its color', MCP, async ($, on) => {
  const { rows, title, click, colorOf } = await start($, on, {
    servers: { sentry: 'failed', authy: 'needs-auth', slow: 'pending', docs: 'connected', github: 'disabled', linear: 'connected' },
    tools: { docs: 2, linear: 1, authy: 2 },
    files: { '/home/a/.claude.json': { mcpServers: { docs: {}, github: {} } } },
  })
  expect(await title()).toBe('2/6')
  expect(await rows()).toEqual([`${SIGN_IN}  authysign in `, `${FAILED}  sentryfailed `, `${CONNECTING}  slowconnecting `, '3 not used+'])
  expect(await colorOf('row-mcp/at:servers/sentry', /^failed$/)).toBe('error')
  expect(await colorOf('row-mcp/at:servers/authy', /^sign in$/)).toBe('warning')
  await click(UNUSED)
  expect((await rows()).slice(3)).toEqual(['3 not used−', `${CONNECTED}  docsuser ·2 tools`, `${OFF}  githubuser ·off`, `${CONNECTED}  lineardynamic ·1 tool`])
  expect(await colorOf('row-mcp/at:unused/github', /^off$/)).toBe('subtle')
  expect(await colorOf('row-mcp/at:unused/docs', /^docs$/)).toBe('inactive')
})

for (const { name, servers, text } of [
  { name: 'no server', servers: {}, text: 'no MCP servers' },
  { name: 'no server list', servers: undefined, text: 'no calls yet' },
]) {
  test(`with ${name}, the body reads ${text} and the title has no numbers`, MCP, async ($, on) => {
    const { has, title } = await start($, on, { ...(servers && { servers }) })
    expect(await has(text)).toBe(true)
    expect(await title()).toBeUndefined()
  })
}

test('/mcp disable and enable follow within a second, labels as /mcp names them', MCP, async ($, on) => {
  const { world, rows, title, has, click, second } = await start($, on, {
    servers: { 'claude.ai Claude Docs': 'connected', playwright: 'connected' },
    tools: { claude_ai_Claude_Docs: 2, playwright: 22 },
  })
  expect(await has('no calls yet')).toBe(true)
  await click(UNUSED)
  expect((await rows()).slice(1)).toEqual([`${CONNECTED}  Claude Docsclaude.ai ·2 tools`, `${CONNECTED}  playwrightdynamic ·22 tools`])
  world.servers = { ...world.servers, playwright: 'disabled' }
  world.tools = { claude_ai_Claude_Docs: 2 }
  await second()
  expect((await rows())[2]).toBe(`${OFF}  playwrightdynamic ·off`)
  expect(await title()).toBe('1/2')
  world.servers = { ...world.servers, playwright: 'pending' }
  await second()
  expect(await rows()).toEqual([`${CONNECTING}  playwrightconnecting `, '1 not used−', `${CONNECTED}  Claude Docsclaude.ai ·2 tools`])
})

test('an open server shows each called tool, the newest call first, and stays open when it moves', MCP, async ($, on) => {
  const { world, rows, click, colorOf, second } = await start($, on, { servers: { alpha: 'connected', docs: 'connected' }, tools: { alpha: 1, docs: 3 } })
  await call($, 'mcp__alpha__t0')
  await call($, 'mcp__docs__read', 'a1')
  world.answer = () => ERROR
  await call($, 'mcp__docs__write')
  world.answer = () => GOOD
  await call($, 'mcp__docs__write')
  expect(await rows()).toEqual([`${CONNECTED}  alpha×1+`, `${CONNECTED}  docs×3+`])
  await click('row-mcp/rows:docs')
  const open = [`${CONNECTED}  docs×3−`, 'write1 failed×2', 'read@Explore×1']
  expect(await rows()).toEqual([`${CONNECTED}  alpha×1+`, ...open])
  expect(await colorOf('row-mcp/at:rows:docs/mcp__docs__write', /^1 failed$/)).toBe('error')
  expect(await colorOf('row-mcp/at:rows:docs/mcp__docs__write', /^write$/)).toBe('inactive')
  // Another open server closes none, and a problem moves a server to the front.
  await click('row-mcp/rows:alpha')
  world.servers = { alpha: 'connected', docs: 'failed' }
  await second()
  expect(await rows()).toEqual([`${FAILED}  docsfailed−`, ...open.slice(1), `${CONNECTED}  alpha×1−`, 't0×1'])
  // A fold closes them.
  await click('foldrow-mcp')
  await click('foldrow-mcp')
  expect(await rows()).toEqual([`${FAILED}  docsfailed+`, `${CONNECTED}  alpha×1+`])
})

test('the row limit cuts the servers and the tools of each server, never the list of the others', MCP, async ($, on) => {
  const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
  const { rows, click } = await start($, on, {
    servers: Object.fromEntries(names.map((name) => [name, 'connected' as const])),
    saved: { mcp_row_limit: 2 },
  })
  for (const tool of ['mcp__c__t', 'mcp__b__t', 'mcp__a__t1', 'mcp__a__t2', 'mcp__a__t3']) await call($, tool)
  const server = (name: string, count: number, sign: string) => `${CONNECTED}  ${name}×${count}${sign}`
  expect(await rows()).toEqual([server('a', 3, '+'), server('b', 1, '+'), '↓ more', '4 not used+'])
  await click(UNUSED)
  expect(await rows()).toHaveLength(8)
  await click(UNUSED)
  await click('row-mcp/rows:a')
  await click('row-mcp/more:rows:a')
  expect(await rows()).toEqual([server('a', 3, '−'), 't3×1', 't2×1', 't1×1', '↑ less', server('b', 1, '+'), '↓ more', '4 not used+'])
  // The full list of the tools closes with its server.
  await click('row-mcp/rows:a')
  await click('row-mcp/rows:a')
  expect((await rows()).slice(0, 4)).toEqual([server('a', 3, '−'), 't3×1', 't2×1', '↓ more'])
})

test('two overlapping calls leave the row busy until the second ends', MCP, async ($, on) => {
  const { answers, answer } = held()
  const { pane, rows, click, colorOf } = await start($, on, { servers: { sentry: 'connected' }, tools: { sentry: 1 }, answer })
  const first = call($, 'mcp__sentry__t0')
  const second = call($, 'mcp__sentry__t0')
  expect(await rows()).toEqual([`${MOVING}  sentry×2+`])
  await pane.advance(100)
  const mark = async () => (await pane.find({ type: 'Text', text: /^\S$/u, in: 'row-mcp/rows:sentry' }))?.text
  expect(await mark()).toBe(FRAMES[1])
  await click('row-mcp/rows:sentry')
  const tool = 'row-mcp/at:rows:sentry/mcp__sentry__t0'
  expect(await colorOf(tool, /^t0$/)).toBe('warning')
  answers[0]?.(GOOD)
  await first
  expect((await rows())[0]).toMatch(/^[󰪞-󰪥] {2}sentry×2−$/u)
  answers[1]?.(GOOD)
  await second
  // The mark stops at once, with no tick.
  expect((await rows())[0]).toBe(`${CONNECTED}  sentry×2−`)
  expect(await colorOf(tool, /^t0$/)).toBe('inactive')
})

test('a call that throws releases the count, so the row still settles', MCP, async ($, on) => {
  const { rows, click } = await start($, on, {
    servers: { sentry: 'connected' },
    answer: () => {
      throw new Error('the server hung up')
    },
  })
  await call($, 'mcp__sentry__t0').catch(() => undefined)
  await click('row-mcp/rows:sentry')
  expect(await rows()).toEqual([`${CONNECTED}  sentry×1−`, 't01 failed×1'])
})

test('a call to a failed server moves its mark in error, and its state text stays', MCP, async ($, on) => {
  const { answers, answer } = held()
  const { pane, rows, title } = await start($, on, { servers: { sentry: 'failed' }, answer })
  const running = call($, 'mcp__sentry__t0')
  expect(await rows()).toEqual([`${MOVING}  sentryfailed+`])
  expect((await pane.find({ type: 'Text', text: /^\S$/u, in: 'row-mcp/rows:sentry' }))?.props.color).toBe('error')
  expect(await title()).toBe('0/1')
  answers[0]?.(GOOD)
  await running
})

test('folded, each server counts one time, and all calls follow', MCP, async ($, on) => {
  const { answers, answer } = held()
  const { world, pane, title, click } = await start($, on, {
    servers: { docs: 'connected', sentry: 'failed', authy: 'needs-auth', slow: 'pending', github: 'disabled', down: 'failed' },
  })
  await call($, 'mcp__docs__t0')
  world.answer = answer
  const running = [call($, 'mcp__docs__t0'), call($, 'mcp__sentry__t0')]
  await click('foldrow-mcp')
  expect(await title()).toMatch(new RegExp(`^[󰪞-󰪥] {2}2 {2}${FAILED} {2}1 {2}${SIGN_IN} {2}1 {2}${CONNECTING} {2}1 {2}×3$`, 'u'))
  const terms = await pane.findAll({ type: 'Text', text: /^(\S {2}\d|×3)$/u, in: 'foldrow-mcp' })
  expect(terms.map((term) => term.props.color)).toEqual(['warning', 'error', 'warning', 'warning', 'inactive'])
  for (const end of answers) end(GOOD)
  await Promise.all(running)
  expect(await title()).toBe(`${FAILED}  2  ${SIGN_IN}  1  ${CONNECTING}  1  ×3`)
})

// The test kit cannot abort a call, so ctui's hook runs on a stub `$` here.
// `below` is what answers the call; it can call the hook again.
async function usesAfter(below: (hook: () => Promise<unknown>) => Promise<unknown>, isAborted = false) {
  let hook: ((...args: unknown[]) => Promise<unknown>) | undefined
  register(((event: string, ...rest: unknown[]) => {
    if (event === 'tool.call' && rest.length === 1) hook = rest[0] as typeof hook
  }) as unknown as On, {})
  let uses: unknown
  let version = 0
  const $ = {
    session: { id: async () => 's1', messages: async () => [] },
    clock: { after: (_: number, run: () => void) => run() },
    ui: { invalidate: () => {} },
    state: {
      get: async () => ({ value: uses, version }),
      set: async (_: unknown, value: unknown) => {
        uses = value
        version++
      },
    },
  }
  const run = (answer: () => Promise<unknown>) =>
    hook!($, { tool: 'mcp__docs__t0', tool_use_id: 'toolu_end' }, Object.assign(answer, { signal: { aborted: isAborted } }))
  await run(() => below(() => run(async () => GOOD)))
  // The hook does not wait for the count.
  for (let turn = 0; turn < 100; turn++) await Promise.resolve()
  return uses
}

// How a live session ends a call (#524): a plain "No" and Esc abort the signal.
for (const { name, answer, isAborted, failed } of [
  { name: 'an error', answer: ERROR, isAborted: false, failed: 1 },
  { name: 'a denial', answer: { deny: 'Not here' }, isAborted: false, failed: 1 },
  { name: 'a "No" with a comment', answer: { result: 'the user said: use b', isError: true as const }, isAborted: false, failed: 1 },
  { name: 'a plain "No"', answer: { result: 'STOP what you are doing', isError: true as const }, isAborted: true, failed: 0 },
  { name: 'Esc', answer: { result: '[Request interrupted by user for tool use]', isError: true as const }, isAborted: true, failed: 0 },
]) {
  test(`${name} counts as a call, with ${failed} failed`, async () => {
    expect(await usesAfter(async () => answer, isAborted)).toEqual([{ tool: 'mcp__docs__t0', count: 1, failed }])
  })
}

// ctui does this itself for the task tools of Claude.
test('a call that another mod makes again under its id counts one time', async () => {
  expect(await usesAfter((again) => again())).toEqual([{ tool: 'mcp__docs__t0', count: 1, failed: 0 }])
})

test('@<agent> shows while only subagents called the tool', MCP, async ($, on) => {
  const { rows, click } = await start($, on, { servers: { docs: 'connected' } })
  await call($, 'mcp__docs__t0', 'a1')
  await click('row-mcp/rows:docs')
  expect((await rows())[1]).toBe('t0@Explore×1')
  await call($, 'mcp__docs__t0')
  expect((await rows())[1]).toBe('t0×2')
})

const used = (id: string, tool: string): SessionMessage => ({
  role: 'assistant',
  text: '',
  toolUses: [{ tool_use_id: id, tool, input: {}, text: 'ok' }],
})

test('a reload, a compaction and a resume keep the calls; /clear empties them; a rewind takes its calls away', MCP, async ($, on) => {
  const { world, boot, rows, title, has, second } = await start($, on, { servers: { docs: 'connected' } })
  await call($, 'mcp__docs__t0')
  await rows()
  const before = world.kept.s1
  await call($, 'mcp__docs__t0')
  expect(await rows()).toEqual([`${CONNECTED}  docs×2+`])
  expect(new Set(world.lasts)).toEqual(new Set(['transcript']))
  await boot()
  world.messages = [{ role: 'user', text: 'Summary of the conversation', toolUses: [] }]
  await second()
  expect(await rows()).toEqual([`${CONNECTED}  docs×2+`])
  await leave($, 'clear')
  world.session = 's2'
  world.messages = []
  await second()
  expect(await has('no calls yet')).toBe(true)
  expect(await title()).toBe('1/1')
  await leave($, 'resume')
  world.session = 's1'
  await second()
  expect(await rows()).toEqual([`${CONNECTED}  docs×2+`])
  world.kept.s1 = before
  expect(await rows()).toEqual([`${CONNECTED}  docs×1+`])
})

test('a session from before ctui kept the calls takes them from its messages, each call one time', MCP, async ($, on) => {
  // After "Summarize from here", Claude Code gives the kept messages two times.
  const agent: SessionMessage = { role: 'assistant', text: '', toolUses: [{ tool_use_id: 'b', tool: 'Agent', input: { subagent_type: 'Explore' }, text: 'ok', agentId: 'a1' }] }
  const messages = [used('a', 'mcp__docs__read'), agent]
  const { rows, click } = await start($, on, {
    servers: { docs: 'connected' },
    messages: [...messages, ...messages],
    agentMessages: [used('c', 'mcp__docs__find')],
  })
  await click('row-mcp/rows:docs')
  expect(await rows()).toEqual([`${CONNECTED}  docs×2−`, 'find@Explore×1', 'read×1'])
})

test('a call right after a resume adds to the calls of the messages, which already hold it', MCP, async ($, on) => {
  const { world, rows } = await start($, on, { servers: { docs: 'connected' } })
  await leave($, 'resume')
  world.session = 's0'
  world.messages = [used('old', 'mcp__docs__t0'), used('new', 'mcp__docs__t0')]
  await call($, 'mcp__docs__t0', undefined, 'new')
  expect(await rows()).toEqual([`${CONNECTED}  docs×2+`])
})

test('a call that ends after /clear does not reach the new session, nor move there', MCP, async ($, on) => {
  const { answers, answer } = held()
  const { world, rows, has, second } = await start($, on, { servers: { docs: 'connected' }, answer })
  const running = call($, 'mcp__docs__t0')
  await rows()
  await leave($, 'clear')
  world.session = 's2'
  expect(await has('no calls yet')).toBe(true)
  answers[0]?.(ERROR)
  await running
  await second()
  expect(await has('no calls yet')).toBe(true)
  expect(world.kept.s2).toEqual([])
})

test('a call that runs during a resume of its session counts there, and does not move', MCP, async ($, on) => {
  const { answers, answer } = held()
  const { rows } = await start($, on, { servers: { docs: 'connected' }, answer })
  const running = call($, 'mcp__docs__t0')
  expect(await rows()).toEqual([`${MOVING}  docs×1+`])
  await leave($, 'resume')
  expect(await rows()).toEqual([`${CONNECTED}  docs×1+`])
  answers[0]?.(GOOD)
  await running
  expect(await rows()).toEqual([`${CONNECTED}  docs×1+`])
})

test('after /cd to another project, off rows follow that project', MCP, async ($, on) => {
  const { world, rows, click, second } = await start($, on, {
    servers: { github: 'disabled' },
    files: { '/srv/y/.mcp.json': { mcpServers: { sentry: {} } } },
    settings: { enableAllProjectMcpServers: true },
  })
  await click(UNUSED)
  expect((await rows())[1]).toBe(`${OFF}  githubdynamic ·off`)
  world.cwd = '/srv/y'
  world.servers = { sentry: 'disabled' }
  await $.classic.CwdChanged({ old_cwd: '/srv/x/app', new_cwd: '/srv/y' })
  await second()
  expect((await rows())[1]).toBe(`${OFF}  sentryproject ·off`)
})

test('the sources come from the config files in Claude Code’s order, which give server names alone', MCP, async ($, on) => {
  const names = ['cli', 'linear', 'pending', 'playwright', 'policy', 'sentry']
  const { world, rows, click } = await start($, on, {
    servers: Object.fromEntries(names.map((name) => [name, 'connected' as const])),
    files: {
      '/home/a/.claude.json': {
        mcpServers: { playwright: { env: { KEY: 'secret' } }, sentry: {} },
        projects: { '/srv/x': { mcpServers: { linear: { env: { KEY: 'secret' } } } } },
      },
      '/srv/x/app/.mcp.json': { mcpServers: { sentry: {} } },
      // Not approved in this project, so it reads as if no file held it.
      '/srv/.mcp.json': { mcpServers: { pending: {} } },
    },
    settings: { enabledMcpjsonServers: ['sentry'] },
    policy: { managedMcpServers: { policy: {} } },
  })
  await click(UNUSED)
  const source = ['dynamic', 'local', 'dynamic', 'user', 'managed', 'project']
  expect((await rows()).slice(1)).toEqual(names.map((name, index) => `${CONNECTED}  ${name}${source[index]} ·0 tools`))
  // The git header runs the only programs.
  expect(new Set(world.programs)).toEqual(new Set(['git']))
})

test('with CLAUDE_CONFIG_DIR set, the names come from the .claude.json there', MCP, async ($, on) => {
  const given = { servers: { docs: 'connected' as const }, files: { '/cfg/.claude.json': { mcpServers: { docs: {} } } } }
  const { rows, click } = await start($, on, given, { CLAUDE_CONFIG_DIR: '/cfg' })
  await click(UNUSED)
  expect((await rows())[1]).toBe(`${CONNECTED}  docsuser ·0 tools`)
})

test('the source that a run of a tool reports corrects the guess, also after /clear', MCP, async ($, on) => {
  const { world, rows, click, second } = await start($, on, {
    servers: { dup: 'connected' },
    files: { '/home/a/.claude.json': { mcpServers: { dup: {} } } },
  })
  await click(UNUSED)
  expect((await rows())[1]).toBe(`${CONNECTED}  dupuser ·0 tools`)
  // `--mcp-config` replaced the user server of that name.
  await $.classic.PostToolUse({
    tool_name: 'mcp__dup__t0',
    tool_input: {},
    tool_response: {},
    tool_use_id: 'toolu_1',
    mcp_server: { name: 'dup', source: 'dynamic' },
  })
  await second()
  expect((await rows())[1]).toBe(`${CONNECTED}  dupdynamic ·0 tools`)
  await leave($, 'clear')
  world.session = 's2'
  await second()
  expect((await rows())[1]).toBe(`${CONNECTED}  dupdynamic ·0 tools`)
})

test('while the Sidebar holds the focus, the keyboard opens a server', MCP, async ($, on) => {
  const { pane: first, rows } = await start($, on, { servers: { docs: 'connected', sentry: 'failed' } })
  await call($, 'mcp__docs__t0')
  await rows()
  await first.unmount()
  const pane = await $.ui.mount(paneOf(true))
  const buttons = (await pane.findAll({ type: 'Button' })).map(({ key }) => key)
  // A server with no call has nothing to open.
  expect(buttons).toEqual(['fold-mcp', 'open-mcp/rows:docs', 'gear'])
  await pane.press({ key: 'open-mcp/rows:docs' })
  expect((await pane.find({ type: 'Box', in: 'row-mcp/rows:docs' }))?.text).toBe(`${CONNECTED}  docs×1−`)
})
