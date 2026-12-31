import type { ElementTable, RenderElement, RenderNode } from 'claude-code'

import type { SectionConfig } from '../hooks/config'
import type { FoldRowProps } from '../hooks/foldrow'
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
  mainTurn?: boolean // the main turn runs
  skills?: SkillList
  tasks?: Record<string, Task> // what runs, and what ended since the last change of the session
  ended?: readonly EndedWork[] // the newest end first
  readable?: ReadonlySet<string> // the subagents whose messages Claude Code gives
  versions?: Versions
}

// The Sidebar's `Client`s, each under its `key`: a fold arrow (`press.tsx`), a
// section's title row (`foldrow.tsx`), a row of a list (`row.tsx`) and the
// moving mark of a row in progress (`spinner.tsx`). Each returns a Client
// placeholder (`clients.ts`) that the Sidebar's render hook in register.tsx
// draws as its `Client`, the only place one is written (MEMORY.md "Sidebar
// plugins are pure; only `register.tsx` touches `$`").
export type SidebarClients = {
  press: (key: string, props: PressProps) => RenderElement
  foldRow: (key: string, width: number, props: FoldRowProps) => RenderElement
  row: (key: string, width: number, props: RowProps) => RenderElement
  sweep: (key: string, props: SpinnerProps) => RenderElement
}

// The Sidebar's elements, from the surfaces that draw a Client, and its Clients.
export type SidebarUi = Pick<ElementTable<'terminal' | 'desktop'>, 'Box' | 'Text' | 'Button'> & SidebarClients

type Plugin<Id extends string = SidebarId> = { id: Id; title: string; needs: readonly (keyof SidebarData)[] }

// A section that gives plain data, which `hooks/section.tsx` draws: it gets no
// elements, colors or width. The section of an External Sidebar plugin takes
// this form too, with an id of its own.
export type SectionPlugin<Id extends string = string> = Plugin<Id> & {
  slot: 'section'
  section: (data: SidebarData, cfg: SectionConfig) => CtuiSection
}
export type DataPlugin = SectionPlugin<SidebarId>

// A plugin that draws itself, one node for each row: the git header and the
// versions footer. `width` is a row's width in cells. Every color is a role from
// `colors`: a Text with no color draws in the terminal's foreground, not the theme's.
export type DrawnPlugin = Plugin & {
  slot: 'header' | 'footer'
  view: (data: SidebarData, ui: SidebarUi, cfg: SectionConfig, width: number, colors: Colors) => readonly RenderNode[]
}

// A Sidebar plugin: pure, never receives `$`. register.tsx loads the data each
// plugin `needs`.
export type SidebarPlugin = DataPlugin | DrawnPlugin
