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

export type CtuiBlock =
  | { type: 'text'; text: string } // muted, and wraps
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
  summary?: CtuiValue | CtuiValue[]
}
