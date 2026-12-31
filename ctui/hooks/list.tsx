import type { RenderNode } from 'claude-code'

import type { Colors, Role } from '../plugins/colors'
import { MARKS, type Mark, SWEEP, SWEEP_ROLE } from '../plugins/marks'
import type { SidebarUi } from '../plugins/plugin'
import type { CtuiMark, CtuiRow, CtuiRowLimit, CtuiText } from '../plugins/section'
import { ROW_LIMIT } from './config'
import { wrapped } from './cells'
import { openRows } from './openrow'
import type { RowProps, TextRun } from './row'

// The lists of a section: Long lists, Closed lists, and rows that a click opens.
//
// An item is what a click opens or closes in a section: `more:<list>` is the
// rest of a Long list, `closed:<list>` a Closed list, `text:<row>` the text of a
// row, and `rows:<row>` the rows below a row. The list that a click shows has the
// name of its own item, as `more:closed:<list>`. `$.state` holds the open items
// of each section.

export type OpenItems = Record<string, readonly string[]>

/**
 * The open items after a click on `item`. One text is open in a section at a time,
 * and the rest of a Long list closes with the item that shows the list.
 */
export function toggleItem(open: OpenItems, section: string, item: string): OpenItems {
  const items = open[section] ?? []
  const isText = (held: string) => held.startsWith('text:')
  const rest = items.filter((held) => held !== item && held !== `more:${item}` && !(isText(held) && isText(item)))
  return { ...open, [section]: items.includes(item) ? rest : [...rest, item] }
}

/** The open items after a fold of `section`, which closes them all. */
export function closeItems(open: OpenItems, section: string): OpenItems {
  const { [section]: _, ...rest } = open
  return rest
}

/**
 * The key of a row's `Client`, whose click arrives with it at `ui.message`. The
 * id of a section holds no `/` and no `#`. `line` tells the rows of one item apart.
 */
export const itemKey = (section: string, item: string, line?: number) => `row-${section}${line === undefined ? '' : '#' + line}/${item}`
export function itemOfKey(key: string): { section: string; item: string } | undefined {
  const [, section, item] = /^row-([^/#]+)(?:#\d+)?\/(.+)$/s.exec(key) ?? []
  return section !== undefined && item !== undefined ? { section, item } : undefined
}

/**
 * One row of a section's body. `item` is there when the row takes the keyboard
 * for its click.
 */
export type BodyRow = { node: RenderNode; item?: string }

/** What a section's rows draw with. `width` is a body row's width in cells. */
export type SectionDraw = {
  ui: SidebarUi
  section: string
  width: number
  colors: Colors
  rowBackground: string
  open: readonly string[]
  onOpen: (row: string) => Promise<unknown> // opens the view of the row with this id
  onAction: (action: string) => Promise<unknown> // tells the author of the section about a click
}

/** The id of a list in a key, before a `/`. An author can put a `/` in the id. */
export const partOf = (list: string) => list.replace(/[%/]/g, encodeURIComponent)

/** The columns that a mark and its gap take: a text below a row starts under its name. */
export const MARK_COLUMNS = 3

const NAMED: Record<Exclude<CtuiMark, 'in-progress' | object>, Mark> = {
  done: MARKS.checkbox_marked_circle,
  waiting: MARKS.checkbox_blank_circle_outline,
  failed: MARKS.close_circle,
  off: MARKS.minus_circle_outline,
  'in-progress-still': { glyph: SWEEP.still, role: SWEEP_ROLE },
}

/** A mark as the surface modules draw it. */
export function markOf(mark: CtuiMark, c: Colors): NonNullable<RowProps['mark']> {
  if (mark === 'in-progress') return { ...SWEEP, color: c[SWEEP_ROLE] }
  if (typeof mark === 'object' && 'moves' in mark) return { ...SWEEP, color: c[mark.color] }
  if (typeof mark === 'object') return { glyph: mark.glyph, color: c[mark.color] }
  const { glyph, role } = NAMED[mark]
  return { glyph, color: c[role] }
}

/** A text in its color, `role` when it names none. A line break shows as a space. */
export const runOf = (value: CtuiText, role: Role, c: Colors): TextRun => {
  const { text, color } = typeof value === 'string' ? { text: value, color: role } : value
  return { text: text.replace(/\s*\n\s*/g, ' '), color: c[color] }
}

const runsOf = (value: CtuiText | readonly CtuiText[] | undefined, role: Role, c: Colors): TextRun[] =>
  (value === undefined ? [] : Array.isArray(value) ? (value as CtuiText[]) : [value as CtuiText])
    .map((text) => runOf(text, role, c))
    .filter(({ text }) => text !== '')

// A row that a click opens or closes.
const clickRow = ({ ui, section, width, rowBackground }: SectionDraw, item: string, props: Omit<RowProps, 'background'>): BodyRow => ({
  item,
  node: ui.row(itemKey(section, item), width, { ...props, background: rowBackground }),
})

/** The last row of a list that hides some of its rows. */
export function moreRow(draw: SectionDraw, item: string, isOpen: boolean): BodyRow {
  return clickRow(draw, item, { name: [], detail: [{ text: isOpen ? '↑ less' : '↓ more', color: draw.colors.muted }] })
}

/**
 * `entries` with a last row that opens and closes the rest when there are more
 * than `limit`. An entry is one item of the list with the rows below it.
 */
export function longList(draw: SectionDraw, list: string, entries: readonly (readonly BodyRow[])[], limit: CtuiRowLimit = ROW_LIMIT): BodyRow[] {
  if (limit === 'all' || entries.length <= limit) return entries.flat()
  const item = `more:${list}`
  const isOpen = draw.open.includes(item)
  return [...(isOpen ? entries : entries.slice(0, limit)).flat(), moreRow(draw, item, isOpen)]
}

/** A blank row, then a row with `text` and a sign, whose click shows `entries`. */
export function closedList(
  draw: SectionDraw,
  list: string,
  text: CtuiText | readonly CtuiText[],
  entries: readonly (readonly BodyRow[])[],
  limit?: CtuiRowLimit,
): BodyRow[] {
  if (!entries.length) return []
  const item = `closed:${list}`
  const isOpen = draw.open.includes(item)
  const sign = { text: isOpen ? '−' : '+', color: draw.colors.muted }
  return [
    { node: '' },
    clickRow(draw, item, { name: runsOf(text, 'muted', draw.colors), detail: [sign] }),
    ...(isOpen ? longList(draw, item, entries, limit) : []),
  ]
}

/**
 * The entry of one row of a list: the row, the one under it, and what a click
 * shows below them while that is open. `limit` is the one of the list, for the rows below the row.
 */
export function entryOf(draw: SectionDraw, list: string, row: CtuiRow, limit?: CtuiRowLimit): BodyRow[] {
  const { ui, section, width, colors: c } = draw
  const lead = row.level ? { text: `${'  '.repeat(row.level - 1)}└ `, color: c.faint } : undefined
  const { action } = row
  if (row.opens || action !== undefined) {
    return openRows(draw, list, row.id, {
      onPress: () => (action === undefined ? draw.onOpen(row.id) : draw.onAction(action)),
      ...(lead && { lead }),
      ...(row.mark && { mark: markOf(row.mark, c) }),
      name: runOf(row.name, 'main', c),
      detail: runsOf(row.detail, 'muted', c),
      ...(row.under !== undefined && { under: runOf(row.under, 'muted', c) }),
    })
  }
  const item = row.rows?.length ? `rows:${row.id}` : row.text ? `text:${row.id}` : undefined
  const isOpen = item !== undefined && draw.open.includes(item)
  const sign = { text: item === undefined ? ' ' : isOpen ? '−' : '+', color: c.muted }
  const props = {
    ...(lead && { lead }),
    ...(row.mark && { mark: markOf(row.mark, c) }),
    name: runsOf(row.name, 'main', c),
    detail: [...runsOf(row.detail, 'muted', c), ...(row.rows ? [sign] : [])],
    ...(row.detailGap !== undefined && { detailGap: row.detailGap }),
  }
  const under: BodyRow[] = row.under === undefined ? [] : [{ node: underRow(ui, runOf(row.under, 'muted', c)) }]
  if (item === undefined) return [{ node: ui.row(itemKey(section, `at:${partOf(list)}/${row.id}`), width, props) }, ...under]
  return [clickRow(draw, item, props), ...under, ...(isOpen ? belowRow(draw, item, row, limit) : [])]
}

const underRow = ({ Box, Text }: SidebarUi, { text, color }: TextRun) => (
  <Box paddingLeft={MARK_COLUMNS}>
    <Text color={color} wrap="truncate-end">
      {text}
    </Text>
  </Box>
)

// The rows or the text of an open row, below its name.
function belowRow(draw: SectionDraw, item: string, { rows, text = '' }: CtuiRow, limit?: CtuiRowLimit): BodyRow[] {
  const { ui, colors: c } = draw
  const inner = { ...draw, width: draw.width - MARK_COLUMNS }
  const below: BodyRow[] = rows?.length
    ? longList(inner, item, rows.map((row) => entryOf(inner, item, row, limit)), limit)
    : wrapped(text, inner.width).map((line) => ({ node: <ui.Text color={c.muted}>{line}</ui.Text> }))
  return below.map((held) => ({ ...held, node: <ui.Box paddingLeft={MARK_COLUMNS}>{held.node}</ui.Box> }))
}
