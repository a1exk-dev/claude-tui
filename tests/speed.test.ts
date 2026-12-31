import type { TurnStepChunk, TurnStepResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { chartRows } from '../hooks/chart'
import { addStep, counted, estimated, measured, meterOf, speedValues } from '../hooks/speed'
import type { Speed, SpeedStep } from '../types'

type Part = [at: number, chunk: TurnStepChunk]
const engine: TurnStepChunk = { kind: 'engine', ref: 0 }
const thinking = (text = ''): TurnStepChunk => ({ kind: 'thinking', index: 0, text, ref: 0 })
const written = (text: string): TurnStepChunk => ({ kind: 'text', index: 1, text, ref: 0 })
const tool: TurnStepChunk = { kind: 'tool', index: 0, id: 'u1', name: 'Bash', ref: 0 }

const usageOf = (input: number, written: number, cached: number, output: number): TurnStepResult['usage'] => ({
  input_tokens: input,
  cache_creation_input_tokens: written,
  cache_read_input_tokens: cached,
  output_tokens: output,
  model: 'claude-opus-5-5',
})
const result = (stopReason: TurnStepResult['stopReason'], usage: TurnStepResult['usage']): TurnStepResult => ({
  turnId: 't1',
  index: 0,
  answer: '',
  toolUses: [],
  stopReason,
  usage,
})

// Runs a step whose request goes out at 0 and whose stream ends at `end`.
async function run(parts: Part[], end: number, index = 0) {
  let now = 0
  const meter = meterOf({ turnId: 't1', index }, 0)
  async function* stream() {
    for (const [at, chunk] of parts) {
      now = at
      yield chunk
    }
    now = end
    return 'the result'
  }
  const seen: TurnStepChunk[] = []
  const watched = measured(stream(), meter, async () => now)
  let read = await watched.next()
  for (; !read.done; read = await watched.next()) seen.push(read.value)
  return { meter, seen, returned: read.value }
}

const valuesOf = (step: SpeedStep) => {
  const { ttft, pp, tg } = speedValues(addStep(undefined, step), null)
  return { ttft, pp: pp && Math.round(pp), tg: tg && Math.round(tg) }
}

// The turns that the probe of #524 measured: hidden thinking on Opus gave 2333
// tokens in 17.3 s, and Esc during the text gave no stop reason and 8 tokens.
const HIDDEN: Part[] = [[400, engine], [1200, engine], [1700, thinking()], [3000, thinking()], [18_000, engine], [18_100, written('One sentence.')]]
const ESC: Part[] = [[700, engine], [800, written('x'.repeat(1961))]]

const COUNTED = [
  {
    name: 'hidden thinking: the first token is the start of its block, and TG has the thinking tokens',
    parts: HIDDEN,
    end: 18_500,
    result: result('end_turn', usageOf(600, 11_400, 60_000, 2333)),
    expected: { ttft: 1200, pp: 10_000, tg: 135 },
  },
  {
    name: 'Esc during the text: no token counts',
    parts: ESC,
    end: 5000,
    result: result(null, usageOf(10, 500, 77_000, 8)),
    expected: { ttft: 700, pp: undefined, tg: undefined },
  },
  {
    name: 'a step that starts with a tool call',
    parts: [[500, engine], [500, tool]] satisfies Part[],
    end: 1500,
    result: result('tool_use', usageOf(1000, 0, 0, 40)),
    expected: { ttft: 500, pp: 2000, tg: 40 },
  },
  {
    name: 'a failed request: no value',
    parts: [[300, engine]] satisfies Part[],
    end: 400,
    result: undefined,
    expected: { ttft: undefined, pp: undefined, tg: undefined },
  },
]
for (const row of COUNTED) {
  test(`the values of a step: ${row.name}`, async () => {
    const { meter } = await run(row.parts, row.end)
    expect(valuesOf(counted(meter, row.result))).toEqual(row.expected)
  })
}

const ESTIMATED = [
  { name: 'none during hidden thinking', parts: HIDDEN.slice(0, 4), now: 9000, expected: undefined },
  // 1961 characters are 490 tokens, in 2 s.
  { name: 'a token for 4 characters of the text', parts: ESC, now: 2700, expected: 245 },
  { name: 'the shown thinking counts too', parts: [[500, engine], [500, thinking('x'.repeat(400))]] satisfies Part[], now: 1500, expected: 100 },
]
for (const { name, parts, now, expected } of ESTIMATED) {
  test(`the estimate of a running step: ${name}`, async () => {
    const meter = meterOf({ turnId: 't1', index: 0 }, 0)
    let at = 0
    async function* stream() {
      for (const [time, chunk] of parts) {
        at = time
        yield chunk
      }
    }
    const watched = measured(stream(), meter, async () => at)
    for (const _ of parts) await watched.next()
    expect(valuesOf(estimated(meter, now)).tg).toBe(expected)
  })
}

test('the stream passes on whole and in order', async () => {
  const { seen, returned } = await run(HIDDEN, 18_500)
  expect(seen).toEqual(HIDDEN.map(([, chunk]) => chunk))
  expect(returned).toBe('the result')
})

test('a stream that the reader closes closes the stream beneath it', async () => {
  let isClosed = false
  async function* stream() {
    try {
      yield engine
    } finally {
      isClosed = true
    }
  }
  const watched = measured(stream(), meterOf({ turnId: 't1', index: 0 }, 0), async () => 0)
  await watched.next()
  await watched.return(undefined)
  expect(isClosed).toBe(true)
})

test('a clock that refuses leaves the stream whole and gives no value', async () => {
  const meter = meterOf({ turnId: 't1', index: 0 }, 0)
  async function* stream() {
    yield* ESC.map(([, chunk]) => chunk)
  }
  const seen: TurnStepChunk[] = []
  for await (const chunk of measured(stream(), meter, async () => undefined)) seen.push(chunk)
  expect(seen).toHaveLength(2)
  expect(valuesOf(counted(meter, result('end_turn', usageOf(10, 0, 0, 100))))).toEqual({ ttft: undefined, pp: undefined, tg: undefined })
})

test('TTFT and PP come from the first step of a turn, and TG from all its steps with no tool time', () => {
  const steps: SpeedStep[] = [
    { turn: 't2', at: 20_000, ttft: 500, pp: 200, tokens: 30, ms: 1000 },
    { turn: 't2', at: 81_600, tokens: 60, ms: 1000 },
    { turn: 't2', at: 144_700, tokens: 150, ms: 2000 },
  ]
  const held = steps.reduce<Speed | undefined>(addStep, undefined)
  // 240 tokens in 4 s.
  expect(speedValues(held, null)).toMatchObject({ ttft: 500, pp: 200, tg: 60, isRunning: false })
})

test('the running step adds its estimate until its counts are there', () => {
  const held = addStep(undefined, { turn: 't1', at: 1, ttft: 500, pp: 200, tokens: 100, ms: 1000 })
  const live: SpeedStep = { turn: 't1', at: 2, tokens: 50, ms: 2000 }
  expect(speedValues(held, live)).toMatchObject({ ttft: 500, tg: 50, isRunning: true })
  // 300 tokens in 5 s, with the estimate still in the state.
  expect(speedValues(addStep(held, { ...live, tokens: 200, ms: 4000 }), live)).toMatchObject({ tg: 60, isRunning: true })
})

const turnsOf = (speeds: readonly number[]) =>
  speeds.reduce<Speed | undefined>((held, tokens, index) => addStep(held, { turn: `t${index}`, at: index, tokens, ms: tokens ? 1000 : 0 }), undefined)

const BARS = [
  { name: 'each turn has one', speeds: [10, 20], expected: { speeds: [10, 20], hasLastTurn: true } },
  { name: 'an older turn with no TG has none', speeds: [10, 0, 20], expected: { speeds: [10, 20], hasLastTurn: true } },
  { name: 'a last turn with no TG has none', speeds: [10, 20, 0], expected: { speeds: [10, 20], hasLastTurn: false } },
  { name: '30 of 32 turns stay', speeds: Array.from({ length: 32 }, (_, i) => i + 1), expected: { speeds: Array.from({ length: 30 }, (_, i) => i + 3), hasLastTurn: true } },
]
for (const { name, speeds, expected } of BARS) {
  test(`the bars: ${name}`, () => {
    expect(speedValues(turnsOf(speeds), null)).toMatchObject(expected)
  })
}

// The rows and numbers of the tests of opencode-status-sidebar 1.0.1.
const CHARTS = [
  {
    name: 'the example of its docs',
    speeds: [44, 51, 47, 62, 58, 39, 45, 52, 55, 41, 49, 53, 60, 46, 48],
    width: 35,
    expected: [
      { bars: '   █▄   ▁   ▆  ', scale: '62' },
      { bars: ' ▅▁██  ▆█ ▃▇█ ▂', scale: '' },
      { bars: '▆████▁▇██▃█████', scale: '39' },
    ],
  },
  { name: 'equal values have half the height', speeds: [48, 48, 48], width: 35, expected: [{ bars: '   ', scale: '48' }, { bars: '▄▄▄', scale: '' }, { bars: '███', scale: '48' }] },
  {
    name: 'a narrow body drops the oldest bars and scales to the rest',
    speeds: [90, 10, 30],
    width: 5,
    expected: [{ bars: ' █', scale: '30' }, { bars: ' █', scale: '' }, { bars: '▁█', scale: '10' }],
  },
  { name: 'no room for a bar', speeds: [10, 20], width: 3, expected: [] },
]
for (const { name, speeds, width, expected } of CHARTS) {
  test(`the chart: ${name}`, () => {
    expect(chartRows(speeds, width)).toEqual(expected)
  })
}
