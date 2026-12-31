import type { RenderNode } from 'claude-code'

import type { Colors } from '../plugins/colors'
import type { SidebarUi } from '../plugins/plugin'
import type { CtuiBlock, CtuiPercentage, CtuiSection, CtuiValue } from '../plugins/section'
import { chartRows } from './chart'
import type { FoldRowProps, TallyTerm } from './foldrow'
import { barCells, level } from './format'

// The right side of a section's title, and its body with one node for each row.
export type DrawnSection = { right: FoldRowProps['right']; body: readonly RenderNode[] }

// The columns of a labelled bar: `spend` and a space, and ` 100%`.
const LABEL = 6
const PERCENT = 5
const EMPTY = '░'

// The one renderer of a section's data. `width` is a body row's width in cells.
export function drawSection(section: CtuiSection, folded: boolean, ui: SidebarUi, width: number, c: Colors): DrawnSection {
  const right = folded ? section.summary : section.count
  const values = right === undefined ? [] : Array.isArray(right) ? right : [right]
  return {
    right: values.length ? values.map((value) => termOf(value, c)) : null,
    body: folded ? [] : section.body.flatMap((block) => rowsOf(block, ui, width, c)),
  }
}

const percentText = ({ value, prefix = '' }: CtuiPercentage) => `${prefix}${value}%`

function termOf(value: CtuiValue, c: Colors): TallyTerm {
  if (typeof value === 'string') return { text: value, color: c.muted }
  if ('type' in value) return { text: percentText(value), color: c[level(value.value)] }
  return { text: value.text, color: c[value.color] }
}

function rowsOf(block: CtuiBlock, ui: SidebarUi, width: number, c: Colors): RenderNode[] {
  const { Box, Text } = ui
  switch (block.type) {
    case 'text':
      return wrapped(block.text, width).map((text) => <Text color={c.muted}>{text}</Text>)
    case 'bar':
      return barRows(block, ui, width, c)
    case 'value':
      return [
        <Box width={width} columnGap={1}>
          <Text color={c.muted} wrap="truncate-end">
            <Text color={c[block.color]}>{block.glyph}</Text> {block.name}
          </Text>
          <Box flexGrow={1} />
          <Box flexShrink={0}>
            <Text color={c.main}>{block.value}</Text>
          </Box>
        </Box>,
      ]
    case 'columns':
      return [
        <Text color={c.main} bold wrap="truncate-end">
          {columnsText(block.columns.map(({ value }) => value), width)}
        </Text>,
        <Text color={c.muted} wrap="truncate-end">
          {columnsText(block.columns.map(({ label }) => label), width)}
        </Text>,
      ]
    case 'chart': {
      const rows = chartRows(block.values, width).map(({ bars, scale }) => {
        const older = block.accentLast ? bars.slice(0, -1) : bars
        const segments = [
          { text: older, color: c.muted },
          { text: bars.slice(older.length), color: c.accent },
          { text: scale.padStart(width - bars.length), color: c.faint },
        ]
        return <Text color={c.muted}>{segments.filter(({ text }) => text).map(({ text, color }) => <Text color={color}>{text}</Text>)}</Text>
      })
      return rows.length ? [<Box />, ...rows] : []
    }
  }
}

// 3 texts in `width` cells: at the left edge, in the center and at the right edge.
function columnsText([left = '', center = '', right = '']: readonly string[], width: number) {
  const start = Math.max(left.length + 1, Math.floor((width - center.length) / 2))
  return `${left.padEnd(start)}${center}${right.padStart(Math.max(right.length + 1, width - start - center.length))}`
}

function barRows(block: Extract<CtuiBlock, { type: 'bar' }>, { Text }: SidebarUi, width: number, c: Colors): RenderNode[] {
  const { label, parts, limit, percentage, under } = block
  const isLabelled = label !== undefined
  // At least one space parts the percent from the bar, which gives up the cells.
  const percent = percentage ? ` ${percentText(percentage)}`.padStart(PERCENT) : ''
  const size = Math.max(0, isLabelled ? width - LABEL - Math.max(PERCENT, percent.length) : width - percent.length)
  const cells = barCells(
    parts.map(({ value }) => value),
    limit,
    size,
  )
  const segments = [
    ...parts.map(({ glyph, color }, index) => ({ text: glyph.repeat(cells[index] ?? 0), color: c[color] })),
    { text: EMPTY.repeat(Math.max(0, size - cells.reduce((sum, count) => sum + count, 0))), color: c.faint },
    { text: percent, color: c[level(percentage?.value ?? 0)] },
  ]
  return [
    <Text color={c.main}>
      {isLabelled && label.padEnd(LABEL)}
      {segments.filter(({ text }) => text).map(({ text, color }) => <Text color={color}>{text}</Text>)}
    </Text>,
    ...(under
      ? [
          <Text color={c.muted} wrap="truncate-end">
            {' '.repeat(isLabelled ? LABEL : 0)}
            {under}
          </Text>,
        ]
      : []),
  ]
}

// `text` on one line, broken into rows of `width` between words, or inside a
// word longer than a row.
export const wrapped = (text: string, width: number): string[] =>
  text.replace(/\s+/g, ' ').trim().match(new RegExp(`\\S.{0,${width - 1}}(?=\\s|$)|\\S{1,${width}}`, 'gu')) ?? []
