import type { TurnStepChunk, TurnStepInput, TurnStepResult } from 'claude-code'

import type { Speed, SpeedStep } from '../types'

// The token counts arrive only at the end of a step: until then, this text
// length stands for one token.
const CHARS_PER_TOKEN = 4
const MAX_TURNS = 30

/** What a running step of the main conversation measured until now, in `$.clock.now()`'s ms. */
export type StepMeter = {
  turn: string
  isFirst: boolean // of its turn
  startedAt: number // when its request went out
  blockAt?: number // the last `engine` chunk before the output
  firstTokenAt?: number
  endedAt?: number
  chars: number // of the streamed text and thinking
}

export const meterOf = ({ turnId, index }: Pick<TurnStepInput, 'turnId' | 'index'>, startedAt: number): StepMeter => ({
  turn: turnId,
  isFirst: index === 0,
  startedAt,
  chars: 0,
})

/**
 * Passes `stream` on unchanged and measures it. `now` answers undefined when
 * the clock refuses, so that no failure of a measurement stops the reply.
 */
export async function* measured<R>(
  stream: AsyncGenerator<TurnStepChunk, R>,
  meter: StepMeter,
  now: () => Promise<number | undefined>,
): AsyncGenerator<TurnStepChunk, R> {
  let isWhole = false
  try {
    for (;;) {
      const read = await stream.next()
      if (read.done) {
        isWhole = true
        return read.value
      }
      const chunk = read.value
      if (meter.firstTokenAt === undefined) {
        // MEMORY.md "Live session values": hidden thinking sends its first chunk
        // late, so the first token is the `engine` chunk that starts its block.
        if (chunk.kind === 'engine') meter.blockAt = await now()
        else if (chunk.kind === 'thinking' || chunk.kind === 'text' || chunk.kind === 'tool') meter.firstTokenAt = meter.blockAt ?? (await now())
      }
      if (chunk.kind === 'thinking' || chunk.kind === 'text') meter.chars += chunk.text.length
      yield chunk
    }
  } finally {
    meter.endedAt = await now()
    // Closed by its reader, this stream closes the one beneath, as `yield*` does.
    if (!isWhole) await stream.return(undefined as R)
  }
}

const perSecond = (tokens: number, ms: number) => (ms > 0 ? tokens / (ms / 1000) : undefined)

function stepOf({ turn, isFirst, startedAt, firstTokenAt }: StepMeter, output?: { tokens: number; ms: number }, prompt?: number): SpeedStep {
  const ttft = isFirst && firstTokenAt !== undefined ? firstTokenAt - startedAt : undefined
  const pp = ttft !== undefined && prompt !== undefined ? perSecond(prompt, ttft) : undefined
  return {
    turn,
    at: startedAt,
    ...(ttft !== undefined && { ttft }),
    ...(pp !== undefined && { pp }),
    ...(output ?? { tokens: 0, ms: 0 }),
  }
}

/** The step at `now`, with TG as an estimate. No text, as during hidden thinking, gives none. */
export function estimated(meter: StepMeter, now: number): SpeedStep {
  const { firstTokenAt, endedAt = now, chars } = meter
  return stepOf(meter, firstTokenAt === undefined || !chars ? undefined : { tokens: chars / CHARS_PER_TOKEN, ms: endedAt - firstTokenAt })
}

/**
 * The step after its end. With no `stopReason` its token counts are wrong, so
 * it gives only its TTFT.
 */
export function counted(meter: StepMeter, result: Pick<TurnStepResult, 'stopReason' | 'usage'> | undefined): SpeedStep {
  const { firstTokenAt, endedAt } = meter
  if (!result?.stopReason || !result.usage) return stepOf(meter)
  const { input_tokens, cache_creation_input_tokens, output_tokens } = result.usage
  const output = firstTokenAt === undefined || endedAt === undefined ? undefined : { tokens: output_tokens, ms: endedAt - firstTokenAt }
  return stepOf(meter, output, input_tokens + cache_creation_input_tokens)
}

const tgOf = ({ tokens, ms }: SpeedStep) => perSecond(tokens, ms)
const barsOf = (step: SpeedStep) => {
  const tg = tgOf(step)
  return tg === undefined ? [] : [Math.round(tg * 10) / 10]
}

/**
 * `held` with `step` in its turn. The first step of a new turn makes the last
 * turn an older one, of which only the bar stays.
 */
export function addStep(held: Speed | undefined, step: SpeedStep): Speed {
  if (!held) return { older: [], last: step }
  const { older, last } = held
  if (last.turn === step.turn) return { older, last: { ...last, ...step, tokens: last.tokens + step.tokens, ms: last.ms + step.ms } }
  return { older: [...older, ...barsOf(last)].slice(1 - MAX_TURNS), last: step }
}

export type SpeedValues = {
  ttft?: number // ms
  pp?: number // tokens per second, as `tg`
  tg?: number // an estimate while the turn runs
  isRunning: boolean
  speeds: number[] // the TG of each turn that has one, from the oldest
  hasLastTurn: boolean // the last of `speeds` is the last turn's
}

/**
 * `live` is the step in progress, or the last one while its turn runs. Its
 * estimate counts only until `held` has the step itself.
 */
export function speedValues(held: Speed | undefined, live: SpeedStep | null | undefined): SpeedValues {
  const speed = live && held?.last.at !== live.at ? addStep(held, live) : held
  const isRunning = !!live
  if (!speed) return { isRunning, speeds: [], hasLastTurn: false }
  const { older, last } = speed
  const bars = barsOf(last)
  return { ttft: last.ttft, pp: last.pp, tg: tgOf(last), isRunning, speeds: [...older, ...bars], hasLastTurn: bars.length > 0 }
}
