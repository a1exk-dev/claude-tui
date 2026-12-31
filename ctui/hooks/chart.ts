import { shortNumber } from './format'

const LEVELS = '▁▂▃▄▅▆▇█'
const ROWS = 3
const TOP_LEVEL = ROWS * LEVELS.length

export type ChartRow = { bars: string; scale: string }

const scaleText = (value: number) => shortNumber(Math.round(value))

/**
 * A chart of `width` cells, from its top row: one bar for each value, then a
 * space and the scale. The oldest values go when they don't fit, and the scale
 * is that of the rest. With no room for a bar, there are no rows.
 */
export function chartRows(values: readonly number[], width: number): ChartRow[] {
  for (let from = 0; from < values.length; from++) {
    const shown = values.slice(from)
    const lowest = Math.min(...shown)
    const highest = Math.max(...shown)
    const scales = [scaleText(highest), '', scaleText(lowest)]
    if (shown.length + 1 + Math.max(...scales.map((text) => text.length)) > width) continue
    // The lowest value has level 1 and not 0, so that a small change shows.
    const levels = shown.map((value) =>
      highest === lowest ? TOP_LEVEL / 2 : 1 + Math.round(((value - lowest) / (highest - lowest)) * (TOP_LEVEL - 1)),
    )
    return scales.map((scale, row) => {
      const below = (ROWS - 1 - row) * LEVELS.length
      return { bars: levels.map((level) => ` ${LEVELS}`[Math.min(Math.max(level - below, 0), LEVELS.length)]).join(''), scale }
    })
  }
  return []
}
