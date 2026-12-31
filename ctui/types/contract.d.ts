// The contract between ctui and an External Sidebar plugin, version 1. It stays
// supported in each 2.x release: a minor release can add to it, and only a
// major release can remove a part. This file imports nothing, because an
// author's plugin and Claude Code read it alone.

/** A color role, which takes its color from the person's Theme. */
export type CtuiColor = 'main' | 'muted' | 'faint' | 'accent' | 'success' | 'warning' | 'error'

/** A text on one row. A plain string takes the color of its place, and a line break shows as a space. */
export type CtuiText = string | { text: string; color: CtuiColor }

/** A state, or an own glyph of one character. Only `in-progress` moves. */
export type CtuiMark =
  | 'done'
  | 'waiting'
  | 'failed'
  | 'off'
  | 'in-progress'
  | 'in-progress-still'
  | { glyph: string; color: CtuiColor }

/** How many rows a list shows before a click on `↓ more`: a whole number from 1, or `all`. */
export type CtuiRowLimit = number | 'all'

/** One row of a list. The name gets shorter in a narrow Sidebar, and the details at the right stay whole. */
export type CtuiRow = {
  /** Unique in its list. */
  id: string
  name: CtuiText
  mark?: CtuiMark
  detail?: CtuiText | CtuiText[]
  /** Makes the row a click row. ctui gives this name to `$.ctui.action`. */
  action?: string
}

export type CtuiBlock =
  /** A muted text that wraps. */
  | { type: 'text'; text: string }
  /** A list with `limit` rows, 4 by default. With no `id`, its position in the body is its id. */
  | { type: 'list'; id?: string; rows: CtuiRow[]; limit?: CtuiRowLimit }
  /** A row with `text`, whose click shows the list. With no rows it draws nothing. */
  | { type: 'closed-list'; id?: string; text: CtuiText | CtuiText[]; rows: CtuiRow[]; limit?: CtuiRowLimit }

/** A percent from 0, green below 50, yellow below 85, then red. */
export type CtuiPercentage = { type: 'percentage'; value: number; prefix?: string }

/** One item of a folded title. A mark with a count of 0 does not show. */
export type CtuiTallyItem = CtuiText | { mark: CtuiMark; count?: number }

/** `short` takes the place of `items` in a title that is too narrow for them. */
export type CtuiTally = { type: 'tally'; items: CtuiTallyItem[]; short?: CtuiTallyItem[] }

/** A setting that the person changes in `/ctui`. A `row-limit` starts at 4. */
export type CtuiSetting =
  | { type: 'toggle'; label: string; help: string; default: boolean }
  | { type: 'choice'; label: string; help: string; values: (string | number)[]; default: string | number }
  | { type: 'row-limit' }

/** One section of the Sidebar, as plain data. */
export type CtuiSection = {
  version: 1
  /** 2 or more parts with dots, in lowercase letters, digits and hyphens. The first part is not `ctui`. */
  id: string
  title: string
  body: CtuiBlock[]
  /** At the right of the title while the section is expanded. */
  count?: CtuiText | CtuiPercentage
  /** At the right of the title while the section is folded. */
  summary?: CtuiText | CtuiPercentage | CtuiTally
  /** By name: letters and digits, from a lowercase letter. `enabled` and `startState` are reserved. */
  settings?: Record<string, CtuiSetting>
  /** Takes the place of the data: `Error: <error>` in the body, or `Error` in the folded title. */
  error?: string
}

/** The value of a setting: a boolean for a `toggle`, one of the `values`, or a row limit. */
export type CtuiSettingValue = boolean | string | number

export type CtuiSectionsInput = {
  /** The values by section id, then by setting name. An id is absent until ctui knows its section. */
  settings: Record<string, Record<string, CtuiSettingValue> | undefined>
}

export type CtuiActionInput = {
  /** The id of the section with the row. */
  section: string
  /** The `action` of the row. */
  action: string
}

/** What ctui adds to `$`. ctui calls the two methods, and an author hooks them. */
export type Ctui = {
  /** Each hook gives the sections of `next(e)` and its own. */
  sections: (input: CtuiSectionsInput) => Promise<CtuiSection[]>
  /** A click on a row with an `action`. Hook it with the matcher `{ section: '<your id>' }`. */
  action: (input: CtuiActionInput) => Promise<void>
}

declare module 'claude-code' {
  interface EngineInterface {
    ctui: Ctui
  }
}
