import type { RenderNode } from 'claude-code'

import type { Colors } from '../plugins/colors'
import type { SidebarUi } from '../plugins/plugin'
import type { CtuiBlock, CtuiPercentage, CtuiSection, CtuiTally, CtuiTallyItem, CtuiValue } from '../plugins/section'
import { chartRows } from './chart'
import type { FoldRowProps, TallyTerm } from './foldrow'
import { wrapped } from './cells'
import { barCells, level } from './format'
import { type BodyRow, closedList, entryOf, longList, markOf, runOf, type SectionDraw } from './list'
import { planRows } from './plan'

/** The right side of a section's title, and the rows of its body. */
export type DrawnSection = Pick<FoldRowProps, 'right' | 'short'> & { body: readonly BodyRow[] }

// The columns of a labelled bar: `spend` and a space, and ` 100%`.
const LABEL = 6
const PERCENT = 5
const EMPTY = '░'

/** The one renderer of a section's data. */
export function drawSection(section: CtuiSection, folded: boolean, draw: SectionDraw): DrawnSection {
  return {
    ...titleOf(folded ? section.summary : section.count, draw.colors),
    body: folded ? [] : section.body.flatMap((block, index) => rowsOf(block, `${index}`, draw)),
  }
}

function titleOf(right: CtuiSection['summary'], c: Colors): Pick<DrawnSection, 'right' | 'short'> {
  if (right === undefined) return { right: null }
  if (isTally(right)) {
    const items = tallyTerms(right.items, c)
    return { right: items.length ? items : null, ...(right.short && { short: tallyTerms(right.short, c) }) }
  }
  const values = Array.isArray(right) ? right : [right]
  return { right: values.length ? values.map((value) => termOf(value, c)) : null }
}

const isTally = (right: NonNullable<CtuiSection['summary']>): right is CtuiTally =>
  typeof right === 'object' && 'type' in right && right.type === 'tally'

const tallyTerms = (items: readonly CtuiTallyItem[], c: Colors): TallyTerm[] =>
  items.flatMap((item): TallyTerm[] => {
    if (typeof item === 'string' || 'text' in item) return [termOf(item, c)]
    const { mark, count } = item
    return count === 0 ? [] : [{ ...markOf(mark, c), ...(count !== undefined && { count }) }]
  })

const percentText = ({ value, prefix = '' }: CtuiPercentage) => `${prefix}${value}%`

function termOf(value: CtuiValue, c: Colors): TallyTerm {
  if (typeof value === 'object' && 'type' in value) return { text: percentText(value), color: c[level(value.value)] }
  return runOf(value, 'muted', c)
}

// `position` is the block's place in the body: the id of a list that names none.
function rowsOf(block: CtuiBlock, position: string, draw: SectionDraw): BodyRow[] {
  if (block.type === 'list' || block.type === 'closed-list') {
    const list = block.id ?? position
    const entries = block.rows.map((row) => entryOf(draw, list, row, block.limit))
    return block.type === 'list' ? longList(draw, list, entries, block.limit) : closedList(draw, list, block.text, entries, block.limit)
  }
  if (block.type === 'plan') return planRows(draw, block.id ?? position, block)
  return nodesOf(block, draw).map((node) => ({ node }))
}

function nodesOf(block: Exclude<CtuiBlock, { type: 'list' | 'closed-list' | 'plan' }>, { ui, width, colors: c }: SectionDraw): RenderNode[] {
  const { Box, Text } = ui
  switch (block.type) {
    case 'text':
      return wrapped(block.text, width).map((text) => <Text color={c.muted}>{text}</Text>)
    case 'blank':
      return [<Box />]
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
