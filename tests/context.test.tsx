import type { ModelUsage, On, TurnStepInput, TurnStepResult } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

// Scenarios of the `context` Sidebar plugin: how its values follow the replies
// and the session. `tests/usage.test.tsx` holds its look.

const SIDEBAR = {
  plugin: 'ctui',
  surface: 'terminal',
  component: 'Pane',
  requestId: 'sidebar',
  props: { title: 'Sidebar', isFocused: false, bodyColumns: 42, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} },
} as const

const usageOf = (cache: number, uncached: number, written: number, output: number): ModelUsage => ({
  cache_read_input_tokens: cache,
  input_tokens: uncached,
  cache_creation_input_tokens: written,
  output_tokens: output,
})
// 62k from the cache, 15.6k new and a reply of 4.4k: 82k.
const FULL = usageOf(62_000, 600, 15_000, 4400)

type Reply = Pick<TurnStepResult, 'stopReason'> & { usage: ModelUsage | null }
const ANSWERED: Reply = { stopReason: 'end_turn', usage: FULL }
// Esc during the text: no `stopReason`, and a wrong count of the output (#524).
const INTERRUPTED: Reply = { stopReason: null, usage: usageOf(77_000, 10, 500, 8) }

// Skills also asks for a breakdown.
// What Claude Code holds for the session, changed by a test as it goes.
type World = {
  session: string
  refusesId?: boolean // another mod refuses `$.session.id()`
  reply: Reply
  held?: Promise<void> // a step answers only after it
  lastUsage: ModelUsage | null // `apiUsage`
  asked: string[] // the session of each question for `apiUsage`
  emptied: boolean // `$.state.context` reads empty until ctui writes it again
  lasts: (string | undefined)[] // of each write of `$.state.context`
}

const ONLY_CONTEXT = { options: { skills_enable: false, mcp_enable: false, todo_enable: false, agents_enable: false, limits_enable: false } } as const

async function start($: Engine, on: On, given: Partial<World> = {}) {
  const world: World = { session: 's1', reply: ANSWERED, lastUsage: null, asked: [], emptied: false, lasts: [], ...given }
  const clock = mock.clock(on, { now: 0 })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => (world.refusesId ? { deny: 'refused by acme' } : { value: world.session }))
  on('session.cwd', () => ({ value: '/srv/x' }))
  on('session.version', () => ({ value: { version: '2.1.358' } }))
  on('session.usage', (_, e) => {
    if (e.breakdown) world.asked.push(world.session)
    // The rest of a breakdown is of no interest to ctui.
    const breakdown = { apiUsage: world.lastUsage } as never
    return { value: { startedAt: 0, context: { window: 200_000, ...(e.breakdown && { breakdown }) }, rateLimits: [] } }
  })
  on('env.get', () => ({ value: '/home/a' }))
  on('agent.list', () => ({ value: [] }))
  on('tool.list', () => ({ value: [] }))
  on('fs.exists', () => ({ value: false }))
  on('fs.read', () => ({ value: '{}' }))
  on('fs.stat', () => {
    throw new Error('ENOENT')
  })
  on('store.get', () => ({ value: undefined }))
  on('process.run', () => ({ value: { exitCode: 128, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('classic.PostCompact', () => ({}))
  on('turn.step', async function* (_, e) {
    const { stopReason, usage } = world.reply
    await world.held
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason, usage: usage && { ...usage, model: e.model } }
  })
  on('state.get', async (_, e, next) => {
    const read = await next(e)
    return world.emptied && e.key === 'context' ? { value: { ...(read as { value: { version: number } }).value, value: undefined } } : read
  })
  on('state.set', (_, e, next) => {
    if (e.key === 'context') {
      world.emptied = false
      world.lasts.push(e.lasts)
    }
    return next(e)
  })
  await $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })
  await clock.settle()
  const pane = await $.ui.mount(SIDEBAR)
  const title = async () => {
    await clock.settle()
    await pane.redraw()
    return (await pane.find({ type: 'Text', text: /200k|compacted/, in: 'foldrow-context' }))?.text
  }
  return { world, clock, title }
}

const step = async ($: Engine, fields: Partial<TurnStepInput> = {}) => {
  for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1, ...fields }));
}
const compact = ($: Engine, fields: { agent_id?: string } = {}) => $.classic.PostCompact({ trigger: 'manual', compact_summary: '', ...fields })

test('each main reply moves Context, and its values stay with the conversation', ONLY_CONTEXT, async ($, on) => {
  const { world, title } = await start($, on)
  expect(await title()).toBe('0 / 200k  0%')
  await step($)
  expect(await title()).toBe('82k / 200k  41%')
  world.reply = { stopReason: 'tool_use', usage: usageOf(100_000, 0, 0, 1000) }
  await step($, { index: 1 })
  expect(await title()).toBe('101k / 200k  51%')
  expect(world.lasts).toEqual(['transcript', 'transcript'])
})

test('a compaction goes on with the session id refused, and Context keeps its values until the next reply', ONLY_CONTEXT, async ($, on) => {
  const { world, title } = await start($, on)
  await step($)
  world.refusesId = true
  expect(await compact($)).toEqual({})
  world.refusesId = false
  expect(await title()).toBe('82k / 200k  41%')
  world.reply = { stopReason: 'end_turn', usage: usageOf(20_000, 0, 0, 0) }
  await step($)
  expect(await title()).toBe('20k / 200k  10%')
})

test('an interrupted reply keeps the last values with ~ until the next reply', ONLY_CONTEXT, async ($, on) => {
  const { world, title } = await start($, on)
  await step($)
  world.reply = INTERRUPTED
  await step($)
  expect(await title()).toBe('~82k / 200k  ~41%')
  world.reply = { stopReason: 'end_turn', usage: usageOf(80_000, 0, 0, 10_000) }
  await step($)
  expect(await title()).toBe('90k / 200k  45%')
})

test('a first reply that is interrupted gives no values', ONLY_CONTEXT, async ($, on) => {
  const { title } = await start($, on, { reply: INTERRUPTED })
  await step($)
  expect(await title()).toBe('0 / 200k  0%')
})

test('after a compaction Context reads compacted until the next complete reply', ONLY_CONTEXT, async ($, on) => {
  const { world, title } = await start($, on)
  await step($)
  await compact($)
  expect(await title()).toBe('compacted')
  world.reply = INTERRUPTED
  await step($)
  expect(await title()).toBe('compacted')
  world.reply = ANSWERED
  await step($)
  expect(await title()).toBe('82k / 200k  41%')
  expect(new Set(world.lasts)).toEqual(new Set(['transcript']))
})

test('a reply and a compaction of a subagent change nothing', ONLY_CONTEXT, async ($, on) => {
  const { world, title } = await start($, on)
  await step($)
  world.reply = { stopReason: 'end_turn', usage: usageOf(1000, 0, 0, 0) }
  await step($, { agentId: 'a1' })
  await compact($, { agent_id: 'a1' })
  expect(await title()).toBe('82k / 200k  41%')
})

test('a reply that ends after /clear does not reach the new session', ONLY_CONTEXT, async ($, on) => {
  let end = () => {}
  const { world, clock, title } = await start($, on, { held: new Promise((resolve) => (end = resolve)) })
  const late = step($)
  await clock.settle()
  world.session = 's2'
  world.emptied = true
  end()
  await late
  expect(await title()).toBe('0 / 200k  0%')
  expect(world.lasts).toEqual([])
  await step($)
  expect(await title()).toBe('82k / 200k  41%')
})

test('a resumed session with no kept value takes the counts of its last reply, asked one time', ONLY_CONTEXT, async ($, on) => {
  const { world, clock, title } = await start($, on, { lastUsage: FULL })
  expect(await title()).toBe('82k / 200k  41%')
  await clock.advance(3000)
  expect(world.asked).toEqual(['s1'])
  // `/resume` of a session from before ctui kept the values.
  world.session = 's2'
  world.emptied = true
  world.lastUsage = usageOf(20_000, 0, 0, 0)
  await clock.advance(1000)
  expect(await title()).toBe('20k / 200k  10%')
  // A new session has no reply: no tick asks again.
  world.session = 's3'
  world.emptied = true
  world.lastUsage = null
  await clock.advance(3000)
  expect(await title()).toBe('0 / 200k  0%')
  expect(world.asked).toEqual(['s1', 's2', 's3'])
})

test('a rewind to before the first kept value takes the counts of the reply that stays', ONLY_CONTEXT, async ($, on) => {
  const { world, clock, title } = await start($, on)
  await step($)
  await clock.advance(1000)
  world.emptied = true
  world.lastUsage = usageOf(30_000, 0, 0, 0)
  await clock.advance(1000)
  expect(await title()).toBe('30k / 200k  15%')
})
