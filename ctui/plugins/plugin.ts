import type { ElementTable, RenderElement, RenderNode } from 'claude-code'

import type { SectionConfig } from '../hooks/config'
import type { FoldRowProps, TallyTerm } from '../hooks/foldrow'
import type { PressProps } from '../hooks/press'
import type { RowProps } from '../hooks/row'
import type { McpList } from '../hooks/mcp'
import type { SkillList } from '../hooks/skills'
import type { EndedWork } from '../hooks/work'
import type { ContextFill, GitSnapshot, Speed, SpeedStep, Task, Todo, Usage, Versions } from '../types'
import type { Colors } from './colors'
import type { CtuiSection } from './section'
import type { SpinnerProps } from '../hooks/spinner'

export type SidebarId = 'git' | 'context' | 'speed' | 'limits' | 'todo' | 'skills' | 'mcp' | 'agents' | 'versions'

// What register.tsx loads for the enabled plugins' `needs`.
export type SidebarData = {
  git?: GitSnapshot
  usage?: Usage
  context?: ContextFill
  speed?: Speed
  speedLive?: SpeedStep | null
  monthCost?: number // the ended sessions' cost this month, without the live session's
  now?: number
  mcp?: McpList
  todo?: Todo
  skills?: SkillList
  tasks?: Record<string, Task> // what runs, and what ended since the last change of the session
  ended?: readonly EndedWork[] // the newest end first
  readable?: ReadonlySet<string> // the subagents whose messages Claude Code gives
  versions?: Versions
}

// The Sidebar's `Client`s, each under its `key`: a fold arrow (`press.tsx`), a
// section's title row (`foldrow.tsx`), a row of a list (`row.tsx`) and a working
// row's sweep (`spinner.tsx`). Each returns a Client placeholder (`clients.ts`)
// that the Sidebar's render hook in register.tsx draws as its `Client`, the only
// place one is written (MEMORY.md "Sidebar plugins are pure; only
// `register.tsx` touches `$`").
export type SidebarClients = {
  press: (key: string, props: PressProps) => RenderElement
  foldRow: (key: string, width: number, props: FoldRowProps) => RenderElement
  row: (key: string, width: number, props: RowProps) => RenderElement
  sweep: (key: string, props: SpinnerProps) => RenderElement
}

// The Sidebar's elements, from the surfaces that draw a Client, and its Clients.
export type SidebarUi = Pick<ElementTable<'terminal' | 'desktop'>, 'Box' | 'Text' | 'Button'> & SidebarClients

// `width` is the row's width in cells. `colors` holds each role's color.
type Draw<T> = (data: SidebarData, ui: SidebarUi, cfg: SectionConfig, width: number, colors: Colors) => T

type Plugin = { id: SidebarId; title: string; needs: readonly (keyof SidebarData)[] }

// A section that gives plain data, which `hooks/section.tsx` draws: it gets no
// elements, colors or width.
export type DataPlugin = Plugin & {
  slot: 'section'
  section: (data: SidebarData, cfg: SectionConfig) => CtuiSection
}

// A plugin that draws itself: the git header, the versions footer, and each
// section that did not move to `DataPlugin` yet (`hooks/adapter.ts`).
// Every color is a role from `colors`: a Text with no color draws in the
// terminal's foreground, not the theme's.
// `view` returns one node per row. A `section` gets a header row with a fold
// button: `count` shows at its right while expanded, `summary` while folded.
// A `summary` that counts states is a `tally` (`marks.tsx`), whose mark in progress moves.
// A `list` section is capped at `cap` rows, 4 unless it sets its own.
export type DrawnPlugin = Plugin & {
  slot: 'header' | 'section' | 'footer'
  list?: true
  cap?: number
  view: Draw<readonly RenderNode[]>
  count?: Draw<RenderNode | undefined>
  summary?: Draw<RenderNode | TallyTerm[] | undefined>
}

// A Sidebar plugin: pure, never receives `$`. register.tsx loads the data each
// plugin `needs`.
export type SidebarPlugin = DataPlugin | DrawnPlugin
