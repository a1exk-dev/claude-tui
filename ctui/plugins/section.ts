import type { RowLimit } from '../hooks/config'
import type { Role } from './colors'

// The data a section of the Sidebar gives, which `hooks/section.tsx` draws. It
// is the internal form of the contract for External Sidebar plugins (#534, part
// 9), under the names of that contract. The parts marked internal stay out of
// the public contract. The registry holds a section's id and title, because the
// menu names a section that is off.

export type CtuiColor = Role

// A plain string takes the color of its place.
export type CtuiText = string | { text: string; color: CtuiColor }

// `value` is a whole number, whose level gives the color of the full text.
export type CtuiPercentage = { type: 'percentage'; value: number; prefix?: string }

export type CtuiValue = CtuiText | CtuiPercentage

// Internal. One part of a bar, in the unit of the bar's `limit`.
export type BarPart = { glyph: string; color: CtuiColor; value: number }

// Internal.
export type CtuiColumn = { value: string; label: string }

// `in-progress` moves; `in-progress-still` is the same mark at rest. Internal: `moves` is `in-progress` in another color.
export type CtuiMark =
  | 'done'
  | 'waiting'
  | 'failed'
  | 'off'
  | 'in-progress'
  | 'in-progress-still'
  | { glyph: string; color: CtuiColor }
  | { moves: true; color: CtuiColor }

export type CtuiRowLimit = RowLimit

// One row of a list. The name is in main and gets shorter in a narrow row; the
// details at the right are muted and stay whole.
export type CtuiRow = {
  id: string // unique in its list
  name: CtuiText
  mark?: CtuiMark
  detail?: CtuiText | CtuiText[]
  // Internal. How deep the row stands below an earlier one, which `└` shows; none or 0 is the top.
  level?: number
  // Internal. A row below this one, under its name. The limit of the list does not count it.
  under?: CtuiText
  // Internal. A click on the row, or on the one under it, opens a view with the row's `id`.
  opens?: true
  // Internal. A click shows this text below the row. One is open in a section
  // at a time, so rows of 2 lists with one id open together.
  text?: string
  // Internal. A click shows these rows below the row, as a Long list with the
  // limit of the row's own list. More than one row can be open. `+` or `−` ends
  // the row; with no rows it ends with a blank and has no click.
  rows?: CtuiRow[]
  detailGap?: number // Internal. The columns between two details, 2 by default.
}

// One item of a folded title. A mark with a count of 0 does not show.
export type CtuiTallyItem = CtuiText | { mark: CtuiMark; count?: number }

// `short` takes the place of `items` in a title too narrow for them.
export type CtuiTally = { type: 'tally'; items: CtuiTallyItem[]; short?: CtuiTallyItem[] }

// Internal. One part of the strip of a plan.
export type PlanPart = 'done' | 'in-progress' | 'waiting'

// Internal. One row of a plan. With `wraps`, the name has as many rows as it
// needs; else it gets shorter.
export type PlanRow = { mark: CtuiMark; name: CtuiText; wraps?: true }

export type CtuiBlock =
  | { type: 'text'; text: string } // muted, and wraps
  | { type: 'blank' } // internal, 1 row
  // A Long list: it shows `limit` rows, 4 by default, until a click on `↓ more`.
  // A list with no `id` has its position in the body as its id.
  | { type: 'list'; id?: string; rows: CtuiRow[]; limit?: CtuiRowLimit }
  // A Closed list: a muted text, and its rows after a click. With no rows it draws nothing.
  | { type: 'closed-list'; id?: string; text: CtuiText | CtuiText[]; rows: CtuiRow[]; limit?: CtuiRowLimit }
  // Internal. A strip with one part for each item, a blank row, then `rows`.
  // `all` is there when `rows` hides an item: a click on each row of the block
  // then shows `all` in place of `rows`.
  | { type: 'plan'; id?: string; parts: PlanPart[]; rows: PlanRow[]; all?: PlanRow[] }
  // Internal. With a `label`, the bar leaves columns for the label and the
  // percentage; with none, it takes the full row. `under` is a muted row below it.
  | { type: 'bar'; parts: BarPart[]; limit: number; label?: string; percentage?: CtuiPercentage; under?: string }
  // Internal. One row: a glyph, a muted name, and a value at the right.
  | { type: 'value'; glyph: string; color: CtuiColor; name: string; value: string }
  // Internal. 2 rows: the values, bold, with their labels below. The columns
  // stand at the left edge, in the center and at the right edge.
  | { type: 'columns'; columns: [CtuiColumn, CtuiColumn, CtuiColumn] }
  // Internal. A blank row, then 3 rows of bars, one for each value, with the
  // highest and the lowest value at the right. `accentLast` marks the last bar.
  | { type: 'chart'; values: number[]; accentLast: boolean }

export type CtuiSection = {
  body: CtuiBlock[]
  // At the right of the title, expanded and folded: muted unless a text names
  // its color. More than one value, 2 spaces apart, is internal.
  count?: CtuiValue | CtuiValue[]
  summary?: CtuiValue | CtuiValue[] | CtuiTally
}
