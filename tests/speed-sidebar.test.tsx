import type { ModelUsage, On, TurnStepChunk, TurnStepInput, TurnStepResult } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

// Scenarios of the `speed` Sidebar plugin: how its values follow the reply
// stream and the session. `tests/speed.test.ts` holds its numbers.

const SIDEBAR = {
  plugin: 'ctui',
  surface: 'terminal',
  component: 'Pane',
  requestId: 'sidebar',
  props: { title: 'Sidebar', isFocused: false, bodyColumns: 42, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} },
} as const

const OTHERS = { context_enable: false, limits_enable: false, todo_enable: false, skills_enable: false, mcp_enable: false, agents_enable: false }
const ONLY_SPEED = { options: OTHERS }

// The kit refuses an `engine` chunk of a test, so here the first token comes with the first output.
const thinking: TurnStepChunk = { kind: 'thinking', index: 0, text: '', ref: 0 }
const text = (length: number): TurnStepChunk => ({ kind: 'text', index: 0, text: 'x'.repeat(length), ref: 0 })

type End = Pick<TurnStepResult, 'stopReason'> & { usage: ModelUsage | null }
const answered = (output: number): End => ({
  stopReason: 'end_turn',
  usage: { input_tokens: 400, cache_creation_input_tokens: 600, cache_read_input_tokens: 9000, output_tokens: output },
})
// Esc during the text: no `stopReason`, and a wrong count of the output (#524).
const ESC: End = { stopReason: null, usage: { input_tokens: 10, cache_creation_input_tokens: 500, cache_read_input_tokens: 77_000, output_tokens: 8 } }

// What `$.state` keeps with each conversation, as `lasts: 'transcript'` does.
type Kept = { value: unknown; version: number }

async function start($: Engine, on: On) {
  const clock = mock.clock(on, { now: 1000 })
  const world = { session: 's1', kept: {} as Record<string, Kept>, live: undefined as unknown, lasts: new Set<string | undefined>() }
  let feed: ((part: TurnStepChunk | End) => void) | undefined
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('session.id', () => ({ value: world.session }))
  on('session.cwd', () => ({ value: '/srv/x' }))
  on('session.version', () => ({ value: { version: '2.1.358' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000 }, rateLimits: [] } }))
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
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('turn.step', async function* (_, e) {
    for (;;) {
      const part = await new Promise<TurnStepChunk | End>((resolve) => (feed = resolve))
      if ('kind' in part) yield part
      else return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: part.stopReason, usage: part.usage && { ...part.usage, model: e.model } }
    }
  })
  on('state.get', (_, e, next) => {
    if (e.key === 'speed') return { value: (world.kept[world.session] ?? { value: undefined, version: 0 }) as never }
    return e.key === 'speedLive' ? { value: { value: world.live, version: 0 } as never } : next(e)
  })
  on('state.set', (_, e, next) => {
    if (e.key === 'speedLive') {
      world.live = e.value
      return { value: { isSet: true, version: 0 } } as never
    }
    if (e.key !== 'speed') return next(e)
    world.lasts.add(e.lasts)
    const version = (world.kept[world.session]?.version ?? 0) + 1
    world.kept[world.session] = { value: e.value, version }
    return { value: { isSet: true, version } } as never
  })
  await $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })
  await clock.settle()
  const pane = await $.ui.mount(SIDEBAR)

  // The request of a step goes out; `after` gives it a part of its stream, `ms` later.
  const request = (fields: Partial<TurnStepInput> = {}) => {
    const read = (async () => {
      for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1, ...fields }));
    })()
    return { read }
  }
  const after = async (ms: number, part: TurnStepChunk | End) => {
    await clock.advance(ms)
    feed?.(part)
    await clock.settle()
  }
  const complete = async (turnId = 't1', reason: 'answer' | 'aborted' = 'answer', agentId?: string) => {
    await $.turn.complete({ answer: '', durationMs: 1, isAborted: reason === 'aborted', turnId, reason, ...(agentId && { agentId }) })
    await clock.settle()
  }
  // A whole turn: the first token after 1 s, then `speed` tokens in 1 s.
  const turn = async (turnId: string, speed: number) => {
    const { read } = request({ turnId })
    await clock.settle()
    await after(1000, text(4))
    await after(1000, answered(speed))
    await read
    await complete(turnId)
  }
  const endSession = async (reason: 'clear' | 'resume', session: string) => {
    await $.session.end({ reason, sessionId: world.session, resume: { id: session } })
    world.session = session
    world.live = undefined
    await clock.settle()
  }
  const values = async () => {
    await clock.settle()
    await pane.redraw()
    return (await pane.find({ type: 'Text', text: /^\S+( t\/s)? +\S+( t\/s)? +\S+( t\/s)?$/ }))?.text.split(/ {2,}/)
  }
  // The bottom row of the chart, whose lowest value is at its right.
  const chart = async () => {
    await clock.settle()
    await pane.redraw()
    return (await pane.findAll({ type: 'Text', text: /^[▁▂▃▄▅▆▇█ ]*[▁▂▃▄▅▆▇█][▁▂▃▄▅▆▇█ ]* +\d+$/ })).at(-1)?.text.trim().split(/ +/)
  }
  return { world, clock, pane, request, after, complete, turn, endSession, values, chart }
}

const NONE = ['–', '–', '–']

test('a turn shows its values, and the chart shows from the second turn', ONLY_SPEED, async ($, on) => {
  const { world, turn, values, chart } = await start($, on)
  expect(await values()).toEqual(NONE)
  await turn('t1', 40)
  expect(await values()).toEqual(['1.0s', '1k t/s', '40 t/s'])
  expect(await chart()).toBeUndefined()
  await turn('t2', 20)
  expect(await values()).toEqual(['1.0s', '1k t/s', '20 t/s'])
  expect(await chart()).toEqual(['█▁', '20'])
  expect(world.lasts).toEqual(new Set(['transcript']))
})

test('the folded title shows TG, with ~ while the turn runs', { options: { ...OTHERS, speed_folded: true } }, async ($, on) => {
  const { clock, pane, request, after, complete } = await start($, on)
  const title = async () => {
    await clock.settle()
    await pane.redraw()
    return (await pane.find({ type: 'Text', text: /–|t\/s/, in: 'foldrow-speed' }))?.text
  }
  expect(await title()).toBe('–')
  const { read } = request()
  await clock.settle()
  await after(1000, text(200))
  await clock.advance(1000)
  expect(await title()).toBe('~50 t/s')
  await after(0, answered(80))
  await read
  await complete()
  expect(await title()).toBe('80 t/s')
})

test('hidden thinking shows no estimate; the text gives one each 500 ms, and the counts replace it', ONLY_SPEED, async ($, on) => {
  const { clock, request, after, complete, values } = await start($, on)
  const { read } = request()
  await clock.settle()
  await after(800, thinking)
  await clock.advance(2200)
  expect(await values()).toEqual(['0.8s', '–', '–'])
  // At 4000 ms after the request, 3200 ms after the first token.
  await after(1000, text(1600))
  await clock.advance(500)
  expect(await values()).toEqual(['0.8s', '–', '~108 t/s'])
  await clock.advance(500)
  expect(await values()).toEqual(['0.8s', '–', '~95 t/s'])
  // 5000 ms after the request.
  await after(0, answered(2100))
  await read
  await complete()
  expect(await values()).toEqual(['0.8s', '1.3k t/s', '500 t/s'])
})

test('Esc during the text gives no PP, no TG and no bar', ONLY_SPEED, async ($, on) => {
  const { clock, request, after, complete, turn, values, chart } = await start($, on)
  await turn('t1', 40)
  await turn('t2', 20)
  const { read } = request({ turnId: 't3' })
  await clock.settle()
  await after(700, text(1961))
  await clock.advance(1000)
  expect((await values())?.[2]).toStartWith('~')
  await after(0, ESC)
  await read
  await complete('t3', 'aborted')
  expect(await values()).toEqual(['0.7s', '–', '–'])
  expect(await chart()).toEqual(['█▁', '20'])
  // No timer brings the estimate back.
  await clock.advance(2000)
  expect(await values()).toEqual(['0.7s', '–', '–'])
})

test('a prompt that waits starts no new turn, and ~ stays between two steps', ONLY_SPEED, async ($, on) => {
  const { clock, request, after, complete, turn, values, chart } = await start($, on)
  await turn('t1', 40)
  const first = request({ turnId: 't2' })
  await clock.settle()
  await after(500, text(4))
  await after(1000, answered(30))
  await first.read
  await $.prompt.submit({ text: 'and the tests', wait: true, origin: { kind: 'composer' } })
  await clock.advance(60_000) // the tools of the step
  expect(await values()).toEqual(['0.5s', '2k t/s', '~30 t/s'])
  expect(await chart()).toEqual(['█▁', '30'])
  const second = request({ turnId: 't2', index: 1 })
  await clock.settle()
  await after(2000, text(4))
  await after(1000, answered(10))
  await second.read
  await complete('t2')
  // 40 tokens in 2 s.
  expect(await values()).toEqual(['0.5s', '2k t/s', '20 t/s'])
  expect(await chart()).toEqual(['█▁', '20'])
})

test('a step and a turn of a subagent change nothing', ONLY_SPEED, async ($, on) => {
  const { clock, request, after, complete, turn, values, chart } = await start($, on)
  await turn('t1', 40)
  const agent = request({ turnId: 'a1', agentId: 'agent' })
  await clock.settle()
  await after(100, text(4000))
  await clock.advance(1000)
  expect(await values()).toEqual(['1.0s', '1k t/s', '40 t/s'])
  await after(0, answered(9000))
  await agent.read
  await complete('a1', 'answer', 'agent')
  expect(await values()).toEqual(['1.0s', '1k t/s', '40 t/s'])
  expect(await chart()).toBeUndefined()
})

test('/clear empties Speed, and /resume brings the values and the bars back', ONLY_SPEED, async ($, on) => {
  const { turn, endSession, values, chart } = await start($, on)
  await turn('t1', 40)
  await turn('t2', 20)
  await endSession('clear', 's2')
  expect(await values()).toEqual(NONE)
  expect(await chart()).toBeUndefined()
  await endSession('resume', 's1')
  expect(await values()).toEqual(['1.0s', '1k t/s', '20 t/s'])
  expect(await chart()).toEqual(['█▁', '20'])
})

test('a reply that ends after /clear does not reach the new session', ONLY_SPEED, async ($, on) => {
  const { clock, world, request, after, endSession, values } = await start($, on)
  const { read } = request()
  await clock.settle()
  await after(1000, text(400))
  await endSession('clear', 's2')
  await after(1000, answered(40))
  await read
  await clock.advance(1000)
  expect(world.kept).toEqual({})
  expect(await values()).toEqual(NONE)
})

test('a rewind removes the bars of the removed turns', ONLY_SPEED, async ($, on) => {
  const { world, turn, values, chart } = await start($, on)
  await turn('t1', 40)
  await turn('t2', 20)
  const before = world.kept.s1!
  await turn('t3', 90)
  expect(await chart()).toEqual(['█▁█', '20'])
  world.kept.s1 = { value: before.value, version: 9 }
  expect(await values()).toEqual(['1.0s', '1k t/s', '20 t/s'])
  expect(await chart()).toEqual(['█▁', '20'])
  await turn('t4', 10)
  expect(await chart()).toEqual(['██▁', '10'])
})

test('an estimate from before a reload of ctui goes when its turn ends', ONLY_SPEED, async ($, on) => {
  const { world, turn, complete, values } = await start($, on)
  await turn('t1', 40)
  world.live = { turn: 't2', at: 9000, tokens: 50, ms: 1000 }
  expect(await values()).toEqual(['–', '–', '~50 t/s'])
  await complete('t2')
  expect(await values()).toEqual(['1.0s', '1k t/s', '40 t/s'])
})

test('with Speed off no estimate runs, and the values are there when it is on again', { options: { ...OTHERS, speed_enable: false } }, async ($, on) => {
  const { world, pane, turn } = await start($, on)
  await turn('t1', 40)
  expect(await pane.find({ type: 'Client', key: 'foldrow-speed' })).toBeUndefined()
  expect(world.kept.s1?.value).toMatchObject({ last: { turn: 't1', tokens: 40, ms: 1000 } })
})
