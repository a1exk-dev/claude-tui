import type { PluginOptions } from 'claude-code'

import { plugins, sections } from '../plugins'
import type { SidebarId } from '../plugins/plugin'
import type { CtuiRowLimit, CtuiSection, CtuiSetting, CtuiSettingValue } from '../types/contract'
import { MONTHLY_DEFAULT } from './monthly-default'
import type { Saved } from './settings'

// The fold a section starts from: `last` is the fold state all sessions share.
export const START_STATES = ['last', 'folded', 'expanded'] as const
export type StartState = (typeof START_STATES)[number]

// How many rows of a long list show while it is closed.
export type RowLimit = CtuiRowLimit
export const ROW_LIMIT = 4
export const ROW_LIMIT_MAX = 20
export const LIMITED: readonly SidebarId[] = ['skills', 'mcp', 'agents']

// One Sidebar plugin's settings, less the ones only one plugin has.
export type SectionConfig = {
  enable: boolean
  startState?: StartState
  rowLimit?: RowLimit
  tools?: boolean
  cost?: CostChoice
  monthly?: number
}

// `auto` shows the Limits cost row off a plan; `on` and `off` override that.
export const COST_CHOICES = ['auto', 'on', 'off'] as const
export type CostChoice = (typeof COST_CHOICES)[number]

export type Config = Record<SidebarId, SectionConfig> & {
  agents: SectionConfig & { toasts: boolean }
  limits: SectionConfig & { cost: CostChoice; monthly: number }
  todo: SectionConfig & { tools: boolean }
  // Per section of an External Sidebar plugin, by its id, with the values of the author's settings.
  external: Record<string, SectionConfig & { settings: Record<string, CtuiSettingValue> }>
  sidebar: boolean
  theme: string
  order: string[] // every section's id once, and the saved ids ctui doesn't know
}

const isFlag = (value: unknown): value is boolean => typeof value === 'boolean'
const isText = (value: unknown): value is string => typeof value === 'string'
const isIds = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText)
const isCost = (value: unknown): value is CostChoice => COST_CHOICES.some((choice) => choice === value)
const isStartState = (value: unknown): value is StartState => START_STATES.some((state) => state === value)
export const isMonthly = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0
const isRowLimit = (value: unknown): value is RowLimit =>
  value === 'all' || (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= ROW_LIMIT_MAX)

// The key of an author's setting in the saved settings. The name has no dot, so
// no two settings have one key.
export const authorKey = (id: string, name: string) => `${id}.${name}`

// The value of an author's setting: the saved one while the setting permits it, else the default.
function authorValue(setting: CtuiSetting, value: unknown): CtuiSettingValue {
  if (setting.type === 'row-limit') return isRowLimit(value) ? value : ROW_LIMIT
  if (setting.type === 'toggle') return isFlag(value) ? value : setting.default
  return setting.values.find((held) => held === value) ?? setting.default
}

// The settings of a section of ctui or of an External Sidebar plugin.
export const sectionConfig = (config: Config, id: string): SectionConfig => config.external[id] ?? config[id as SidebarId]

// The sections' order from the listed ids: repeated ids and the fixed header
// and footer dropped, missing sections appended in registry order, then the new
// `external` ones A–Z. An unknown id stays, so an absent External Sidebar plugin
// keeps its position. Only `speed` joins below `context`: an order saved by 1.0.5
// has no `speed`, and the end is the wrong position for it.
function sectionOrder(listed: readonly string[], external: readonly string[]): string[] {
  const fixed = plugins.filter((plugin) => plugin.slot !== 'section').map((plugin): string => plugin.id)
  const ids = listed.map((id) => id.trim()).filter((id) => id && !fixed.includes(id))
  const withSpeed = ids.includes('speed') ? ids : ids.flatMap((id) => (id === 'context' ? [id, 'speed'] : [id]))
  return [...new Set([...withSpeed, ...sections.map((plugin) => plugin.id), ...[...external].sort()])]
}

// Regroups the settings: for each one, the first correct value of the store,
// `/config` (`options`, MEMORY.md "Plugin settings are flat `userConfig` keys")
// and the default wins. A saved Theme counts only while `themes` lists it.
// `external` holds the sections of External Sidebar plugins: `/config` has no key for them.
export function readConfig(options: PluginOptions, saved: Saved = {}, themes: readonly string[] = [], external: readonly CtuiSection[] = []): Config {
  // `/config` holds a start state as `<id>_folded`, which has no default.
  const startOf = (id: string): StartState => {
    const start = saved[`${id}_start_state`]
    if (isStartState(start)) return start
    const folded = options[`${id}_folded`]
    return isFlag(folded) ? (folded ? 'folded' : 'expanded') : 'last'
  }
  const flag = (key: string) => [saved[key], options[key]].find(isFlag) ?? true
  const rowsOf = (id: SidebarId): RowLimit => {
    const limit = saved[`${id}_row_limit`]
    return isRowLimit(limit) ? limit : ROW_LIMIT
  }
  const groups = {} as Record<SidebarId, SectionConfig>
  for (const { id, slot } of plugins) {
    groups[id] =
      slot === 'section'
        ? { enable: flag(`${id}_enable`), startState: startOf(id), ...(LIMITED.includes(id) && { rowLimit: rowsOf(id) }) }
        : { enable: true } // The git header and versions footer are always on.
  }
  return {
    ...groups,
    agents: { ...groups.agents, toasts: flag('agents_toasts') },
    limits: {
      ...groups.limits,
      // Unset, the cost row is off: showing it reads this month's transcripts.
      cost: [saved.limits_cost, options.limits_cost].find(isCost) ?? 'off',
      monthly: [saved.limits_cost_monthly, options.limits_cost_monthly].find(isMonthly) ?? MONTHLY_DEFAULT,
    },
    todo: { ...groups.todo, tools: flag('todo_tools') },
    external: Object.fromEntries(
      external.map(({ id, settings = {} }) => {
        const values = Object.entries(settings).map(([name, setting]) => [name, authorValue(setting, saved[authorKey(id, name)])])
        return [id, { enable: flag(`${id}_enable`), startState: startOf(id), settings: Object.fromEntries(values) }]
      }),
    ),
    sidebar: isFlag(saved.sidebar) ? saved.sidebar : true, // only the menu holds it
    theme: [saved.theme].filter(isText).find((theme) => themes.includes(theme)) ?? (isText(options.theme) ? options.theme : 'inherit'),
    order: sectionOrder(
      isIds(saved.order) ? saved.order : isText(options.order) ? options.order.split(',') : [],
      external.map(({ id }) => id),
    ),
  }
}
