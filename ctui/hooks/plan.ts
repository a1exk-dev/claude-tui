import type { Role } from '../plugins/colors'
import type { CtuiBlock, PlanPart, PlanRow } from '../plugins/section'
import { wrapped } from './cells'
import { type BodyRow, itemKey, MARK_COLUMNS, markOf, moreRow, runOf, type SectionDraw } from './list'
import type { RowProps } from './row'

const STRIP: Record<PlanPart, { glyph: string; role: Role }> = {
  done: { glyph: '━', role: 'success' },
  'in-progress': { glyph: '━', role: 'warning' },
  waiting: { glyph: '─', role: 'faint' },
}
// Which part shows where parts share a column.
const FIRST: PlanPart[] = ['in-progress', 'waiting', 'done']

/**
 * The strip of a plan across `width` cells: each part with its text, which ends
 * with the gap. The gap goes away when a part has no room, and parts share a
 * column when there are more parts than columns.
 */
export function stripOf(parts: readonly PlanPart[], width: number): { part: PlanPart; text: string }[] {
  const count = parts.length
  if (count > width) {
    const startOf = (column: number) => Math.floor((column * count) / width)
    return Array.from({ length: width }, (_, column) => {
      const shared = parts.slice(startOf(column), startOf(column + 1))
      const part = FIRST.find((held) => shared.includes(held))!
      return { part, text: STRIP[part].glyph }
    })
  }
  const gap = 2 * count - 1 <= width ? 1 : 0
  const startOf = (index: number) => Math.floor((index * (width - gap * (count - 1))) / count)
  return parts.map((part, index) => ({
    part,
    text: STRIP[part].glyph.repeat(startOf(index + 1) - startOf(index)) + ' '.repeat(index < count - 1 ? gap : 0),
  }))
}

type Line = Pick<RowProps, 'mark' | 'name'>

/**
 * The rows of a plan. With `all`, a click on each of them opens or closes it,
 * and only the last one takes the keyboard for that.
 */
export function planRows(draw: SectionDraw, list: string, { parts, rows, all }: Extract<CtuiBlock, { type: 'plan' }>): BodyRow[] {
  const { ui, section, width, colors: c } = draw
  const item = `more:${list}`
  const isOpen = all !== undefined && draw.open.includes(item)

  // One line for each row of the Sidebar, because the scroll moves whole rows.
  const linesOf = ({ mark, name, wraps }: PlanRow): Line[] => {
    const run = runOf(name, 'main', c)
    if (!wraps) return [{ mark: markOf(mark, c), name: [run] }]
    return wrapped(run.text, width - MARK_COLUMNS).map((text, index) =>
      index ? { name: [{ ...run, text: ' '.repeat(MARK_COLUMNS) + text }] } : { mark: markOf(mark, c), name: [{ ...run, text }] },
    )
  }
  const lines: Line[] = [
    { name: stripOf(parts, width).map(({ part, text }) => ({ text, color: c[STRIP[part].role] })) },
    { name: [{ text: ' ', color: c.main }] }, // a row with no text has no height, and so no click
    ...(isOpen ? all : rows).flatMap(linesOf),
  ]
  return [
    ...lines.map((line, index) => ({
      node: ui.row(itemKey(section, item, index), width, { ...line, detail: [], ...(all && { background: draw.rowBackground }) }),
    })),
    ...(all ? [moreRow(draw, item, isOpen)] : []),
  ]
}
