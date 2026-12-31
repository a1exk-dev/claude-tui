import type { ModelUsage, TurnStepResult } from 'claude-code'

import type { ContextFill } from '../types'

/**
 * What a reply's token counts say fills the context window. The reply is in the
 * window of the next request.
 */
export const fillOf = (usage: ModelUsage): ContextFill => ({
  state: 'current',
  cache: usage.cache_read_input_tokens,
  input: usage.input_tokens + usage.cache_creation_input_tokens,
  reply: usage.output_tokens,
})

/**
 * The fill after a step of the main conversation. An interrupted reply has no
 * `stopReason`, and its counts are wrong: the last values stay, as old ones.
 */
export function fillAfter(held: ContextFill | undefined, { stopReason, usage }: Pick<TurnStepResult, 'stopReason' | 'usage'>): ContextFill | undefined {
  if (stopReason && usage) return fillOf(usage)
  return held?.state === 'current' ? { ...held, state: 'old' } : held
}
