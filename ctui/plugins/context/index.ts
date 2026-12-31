import { shortNumber } from '../../hooks/format'
import type { CtuiBlock, CtuiValue } from '../section'
import type { DataPlugin } from '../plugin'

// What the last reply says fills the context window, in the bar's order.
const PARTS = [
  { key: 'cache', glyph: '█', color: 'accent', name: 'from the cache' },
  { key: 'input', glyph: '▓', color: 'warning', name: 'new input' },
  { key: 'reply', glyph: '▒', color: 'success', name: 'last reply' },
] as const
const NONE = { cache: 0, input: 0, reply: 0 }

const plugin: DataPlugin = {
  id: 'context',
  title: 'Context',
  slot: 'section',
  needs: ['usage', 'context'],
  section: ({ usage, context }) => {
    if (!usage) return { body: [] }
    const { window } = usage.context
    const reply = context && context.state !== 'compacted' ? context : undefined
    const tokens = reply ?? NONE
    const total = tokens.cache + tokens.input + tokens.reply
    const old = context?.state === 'old' ? '~' : ''
    const title: CtuiValue | CtuiValue[] =
      context?.state === 'compacted'
        ? 'compacted'
        : [
            `${old}${shortNumber(total)} / ${shortNumber(window)}`,
            { type: 'percentage', value: Math.round((total / window) * 100), prefix: old },
          ]
    const bar: CtuiBlock = {
      type: 'bar',
      parts: PARTS.map(({ key, glyph, color }) => ({ glyph, color, value: tokens[key] })),
      limit: window,
    }
    const rows = PARTS.map(({ key, glyph, color, name }): CtuiBlock => ({ type: 'value', glyph, color, name, value: shortNumber(tokens[key]) }))
    return { body: reply ? [bar, ...rows] : [bar], count: title, summary: title }
  },
}

export default plugin
