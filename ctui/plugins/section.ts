import type * as contract from '../types/contract'
import type { CtuiColor, CtuiPercentage, CtuiRowLimit, CtuiText } from '../types/contract'

// The data a section of the Sidebar gives, which `hooks/section.tsx` draws: the
// contract for External Sidebar plugins (`types/contract.d.ts`) with the
// internal parts that only a section of ctui uses. An internal part has the note
// "Internal" here, and `hooks/external.ts` lets none in from outside. The
// registry holds a section's id and title, because the menu names a section
// that is off.

export type { CtuiColor, CtuiPercentage, CtuiRowLimit, CtuiText }

export type CtuiValue = CtuiText | CtuiPercentage

/** Internal. One part of a bar, in the unit of the bar's `limit`. */
export type BarPart = { glyph: string; color: CtuiColor; value: number }

/** Internal. */
export type CtuiColumn = { value: string; label: string }

/** Internal: `moves` is `in-progress` in another color. */
export type CtuiMark = contract.CtuiMark | { moves: true; color: CtuiColor }

/** One row of a list. The name is in main, and the details at the right are muted. */
export type CtuiRow = Omit<contract.CtuiRow, 'mark'> & {
  mark?: CtuiMark
  /** Internal. How deep the row stands below an earlier one, which `└` shows; none or 0 is the top. */
  level?: number
  /** Internal. A row below this one, under its name. The limit of the list does not count it. */
  under?: CtuiText
  /** Internal. A click on the row, or on the one under it, opens a view with the row's `id`. */
  opens?: true
  /**
   * Internal. A click shows this text below the row. One is open in a section
   * at a time, so rows of 2 lists with one id open together.
   */
  text?: string
  /**
   * Internal. A click shows these rows below the row, as a Long list with the
   * limit of the row's own list. More than one row can be open. `+` or `−` ends
   * the row; with no rows it ends with a blank and has no click.
   */
  rows?: CtuiRow[]
  detailGap?: number // Internal. The columns between two details, 2 by default.
}

/** One item of a folded title. A mark with a count of 0 does not show. */
export type CtuiTallyItem = CtuiText | { mark: CtuiMark; count?: number }

/** `short` takes the place of `items` in a title too narrow for them. */
export type CtuiTally = { type: 'tally'; items: CtuiTallyItem[]; short?: CtuiTallyItem[] }

/** Internal. One part of the strip of a plan. */
export type PlanPart = 'done' | 'in-progress' | 'waiting'

/**
 * Internal. One row of a plan. With `wraps`, the name has as many rows as it
 * needs; else it gets shorter.
 */
export type PlanRow = { mark: CtuiMark; name: CtuiText; wraps?: true }

export type CtuiBlock =
  | Extract<contract.CtuiBlock, { type: 'text' }>
  | { type: 'blank' } // internal, 1 row
  // The two lists of the contract, with the internal parts of their rows.
  | { type: 'list'; id?: string; rows: CtuiRow[]; limit?: CtuiRowLimit }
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
  /**
   * At the right of the title, expanded and folded: muted unless a text names
   * its color. More than one value, 2 spaces apart, is internal.
   */
  count?: CtuiValue | CtuiValue[]
  summary?: CtuiValue | CtuiValue[] | CtuiTally
  error?: string // takes the place of the body, the count and the summary
}
