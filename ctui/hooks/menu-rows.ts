import type { PluginOptions } from 'claude-code'

import { sections } from '../plugins'
import type { SidebarId } from '../plugins/plugin'
import type { CtuiSection, CtuiSetting } from '../types/contract'
import type { Menu, MenuLevel } from '../types'
import { cutTo } from './cells'
import { authorKey, type Config, COST_CHOICES, LIMITED, readConfig, ROW_LIMIT_MAX, sectionConfig, START_STATES } from './config'
import type { Saved } from './settings'

// The rows of the `/ctui` menu as plain data, and what each part of a row does
// (MEMORY.md "`/ctui` is one instant menu; it saves in `$.store`"). menu.tsx
// draws them, and register.tsx does the actions.

export const MENU_START: Menu = { level: 'top', filter: '', picks: {} }

/** Where Esc goes from each level; none at the top, where it closes the menu. */
export const PARENT: Record<MenuLevel, MenuLevel | undefined> = { top: undefined, plugins: 'top', plugin: 'plugins', themes: 'top' }

// A row's key is also the `element` of its `ui.press`, `ui.input` and
// `ui.focus`. Keys join with `+`, not a template: the directory reads a
// substituted template as a command assembled at run time.
export const FILTER = 'menu-filter'
const MONTHLY = 'menu-monthly-'
export const topKey = (id: string) => 'row-' + id
export const rowKey = (id: string) => 'plugin-' + id
export const themeKey = (slug: string) => 'theme-' + slug
export const settingKey = (option: string) => 'setting-' + option
/**
 * The Monthly cost field takes a new key to show a value again that ctui
 * changed or refused: a field keeps what was typed while its `value` stays the same.
 */
export const monthlyKey = (entry = 0) => MONTHLY + entry
export const isMonthlyKey = (key: string) => key.startsWith(MONTHLY)

/**
 * `order` with `id` moved past its neighbour in `shown`, up or down, held at
 * either end. The ids the menu doesn't show keep their places.
 */
export function moveId(order: readonly string[], id: string, by: -1 | 1, shown: readonly string[]): string[] {
  const listed = order.filter((held) => shown.includes(held))
  const neighbour = listed[listed.indexOf(id) + by]
  if (!listed.includes(id) || neighbour === undefined) return [...order]
  const moved = order.filter((held) => held !== id)
  moved.splice(moved.indexOf(neighbour) + (by > 0 ? 1 : 0), 0, id)
  return moved
}

/** A Theme: the `theme` setting's slug and its file's `name`, as `/theme` lists it. */
export type ThemeName = { slug: string; name: string }

/**
 * `inherit` first, then the Themes by name A–Z; the filter matches a name
 * anywhere, any case.
 */
export function themeRows(themes: readonly ThemeName[], filter: string): ThemeName[] {
  const named = [...themes].filter(({ slug }) => slug !== 'inherit').sort((a, b) => a.name.localeCompare(b.name))
  const needle = filter.trim().toLowerCase()
  return [{ slug: 'inherit', name: 'inherit' }, ...named].filter(({ name }) => name.toLowerCase().includes(needle))
}

/** The settings in force and where they come from, and the sections of External Sidebar plugins. */
export type MenuFacts = { config: Config; options: PluginOptions; saved: Saved; themes: readonly ThemeName[]; external: readonly CtuiSection[] }

type Value = string | number | boolean
/** One setting the menu saves. */
export type Setting = { key: string; value: Value | string[] }
/** What a save writes: one setting, or a reset that deletes saved ones. */
export type Change = { set: Setting } | { reset: readonly string[] | 'all' }
export type Action = Change | { open: Exclude<MenuLevel, 'top'>; plugin?: string } | { ask: true }

/** The part of a row a key or a click names. `enter` is the row itself. */
export type Part = 'enter' | 'prev' | 'next' | 'toggle' | 'up' | 'down' | 'reset'

export type Tone = 'on' | 'off' | 'main' | 'muted' | 'accent'
export type Row = {
  key: string
  label: string
  help: string
  value: { text: string; tone: Tone }
  eye?: 'on' | 'off'
  moves?: true
  steps?: true
  field?: true // the person types its value
  changed?: string // with a saved value: what a reset gives
  act: (part: Part) => Action | undefined
}

// A setting as its row shows it. `values` are in step order; a typed one has none.
type Spec = { key: string; label: string; help: string; values?: readonly Value[]; of: (config: Config) => Value }

const FLAG = [true, false]
const SIDEBAR: Spec = { key: 'sidebar', label: 'Sidebar', help: 'Off gives the transcript full width.', values: FLAG, of: (c) => c.sidebar }
const enableOf = (id: string): Spec => ({ key: `${id}_enable`, label: 'On', help: '', values: FLAG, of: (c) => sectionConfig(c, id).enable })
const COST: Spec = { key: 'limits_cost', label: 'Cost', help: "Reads this month's transcripts.", values: COST_CHOICES, of: (c) => c.limits.cost }
const MONTHLY_COST: Spec = { key: 'limits_cost_monthly', label: 'Monthly cost', help: 'USD, enter saves. 0 is no limit.', of: (c) => c.limits.monthly }
const TASK_TOOLS: Spec = { key: 'todo_tools', label: 'Task tools', help: 'Gives Claude a task list tool.', values: FLAG, of: (c) => c.todo.tools }
const TOASTS: Spec = { key: 'agents_toasts', label: 'Toasts', help: 'Starts, ends and failures.', values: FLAG, of: (c) => c.agents.toasts }

const ROW_LIMITS = [...Array.from({ length: ROW_LIMIT_MAX }, (_, index) => index + 1), 'all']
const rowLimitOf = (key: string, of: Spec['of']): Spec => ({ key, label: 'Row limit', help: 'The rows that show before ↓ more.', values: ROW_LIMITS, of })

// A setting that an author declares. `config` holds its value as long as the menu lists the section.
function authorSpec(id: string, name: string, setting: CtuiSetting): Spec {
  const key = authorKey(id, name)
  const of = (config: Config) => config.external[id]!.settings[name]!
  if (setting.type === 'row-limit') return rowLimitOf(key, of)
  return { key, label: setting.label, help: setting.help, values: setting.type === 'toggle' ? FLAG : setting.values, of }
}

// The settings of a section's own level. `settings` are those of an author.
function specsOf({ id, settings = {} }: Listed): Spec[] {
  return [
    { key: `${id}_start_state`, label: 'Start state', help: 'last keeps your last click.', values: START_STATES, of: (c) => sectionConfig(c, id).startState ?? 'last' },
    ...(LIMITED.some((limited) => limited === id) ? [rowLimitOf(`${id}_row_limit`, (c) => sectionConfig(c, id).rowLimit ?? 'all')] : []),
    ...(id === 'limits' ? [COST, MONTHLY_COST] : id === 'todo' ? [TASK_TOOLS] : id === 'agents' ? [TOASTS] : []),
    ...Object.entries(settings).map(([name, setting]) => authorSpec(id, name, setting)),
  ]
}

const DEFAULTS = readConfig({})
const textOf = (value: Value) => (value === true ? 'on' : value === false ? 'off' : String(value))
const toneOf = (text: string): Tone => (text === 'on' || text === 'off' ? text : 'main')

const isSaved = (key: string, { saved }: MenuFacts) => key in saved

// `/config` when its value is not the default: Claude Code fills the defaults
// into the options, so an equal value names no place.
function resetNote(spec: Spec, { options, saved, external }: MenuFacts, show: (value: Value) => string = textOf) {
  const { [spec.key]: _, ...rest } = saved
  const value = spec.of(readConfig(options, rest, [], external))
  return `reset: ${show(value)} (${value === spec.of(readConfig({}, {}, [], external)) ? 'default' : '/config'})`
}

const changedBy = (spec: Spec, facts: MenuFacts) => (isSaved(spec.key, facts) ? { changed: resetNote(spec, facts) } : {})

// The setting `by` steps on: it goes around at the ends.
function stepped({ key, values = [], of }: Spec, { config }: MenuFacts, by: 1 | -1): Action {
  const at = values.indexOf(of(config))
  return { set: { key, value: values[(at + by + values.length) % values.length]! } }
}

const reset = (key: string, facts: MenuFacts): Action | undefined => (isSaved(key, facts) ? { reset: [key] } : undefined)

// An author's value can be longer than its row.
const VALUE_COLUMNS = 16

function settingRow(key: string, spec: Spec, facts: MenuFacts): Row {
  const text = cutTo(textOf(spec.of(facts.config)), VALUE_COLUMNS)
  return {
    key,
    label: spec.label,
    help: spec.help,
    value: { text, tone: toneOf(text) },
    ...(spec.values ? { steps: true } : { field: true }),
    ...changedBy(spec, facts),
    act: (part) => {
      if (part === 'reset') return reset(spec.key, facts)
      if (!spec.values) return undefined
      return part === 'enter' || part === 'next' ? stepped(spec, facts, 1) : part === 'prev' ? stepped(spec, facts, -1) : undefined
    },
  }
}

// A section as the menu lists it.
type Listed = { id: string; title: string; settings?: Record<string, CtuiSetting> }
const allSections = ({ external }: MenuFacts): Listed[] => [...sections.map(({ id, title }) => ({ id, title })), ...external]

// The sections in the saved order, less the ids ctui doesn't know.
function listed(facts: MenuFacts): Listed[] {
  const known = allSections(facts)
  return facts.config.order.flatMap((id) => known.find((section) => section.id === id) ?? [])
}

const openRow = (key: string, label: string, help: string, text: string, open: Action): Row => ({
  key,
  label,
  help,
  value: { text: `${text} ›`, tone: 'muted' },
  act: (part) => (part === 'enter' ? open : undefined),
})

// `row` for the setting `key`, which `r` resets and `note` tells of.
const withReset = (row: Row, key: string, facts: MenuFacts, note: string): Row => ({
  ...row,
  ...(isSaved(key, facts) && { changed: note }),
  act: (part) => (part === 'reset' ? reset(key, facts) : row.act(part)),
})

function topRows(menu: Menu, facts: MenuFacts): Row[] {
  const { config, options, saved, themes } = facts
  const plugins = listed(facts)
  const nameOf = (slug: Value) => themes.find((theme) => theme.slug === slug)?.name ?? String(slug)
  const count = Object.keys(saved).length
  const asking = menu.asking && count > 0
  const place = readConfig(options).order.join() === DEFAULTS.order.join() ? 'default' : '/config'
  const theme: Spec = { key: 'theme', label: 'Themes', help: '', of: (c) => c.theme }
  return [
    openRow(topKey('plugins'), 'Sidebar plugins', 'On and off, and their settings.', `${plugins.filter(({ id }) => sectionConfig(config, id).enable).length}/${plugins.length}`, { open: 'plugins' }),
    withReset(
      openRow(topKey('sequence'), 'Sequence', 'k and j move a Sidebar plugin.', isSaved('order', facts) ? 'changed' : 'default', { open: 'plugins' }),
      'order',
      facts,
      `reset: the ${place} sequence`,
    ),
    withReset(openRow(topKey('themes'), 'Themes', 'The colors of the Sidebar.', nameOf(config.theme), { open: 'themes' }), 'theme', facts, resetNote(theme, facts, nameOf)),
    settingRow(topKey('sidebar'), SIDEBAR, facts),
    {
      key: topKey('reset'),
      label: 'Reset all',
      help: 'Deletes all saved settings.',
      value: asking ? { text: `enter: reset ${count}, esc: no`, tone: 'main' } : { text: `${count} changed`, tone: 'muted' },
      act: (part) => (part !== 'enter' || count === 0 ? undefined : asking ? { reset: 'all' } : { ask: true }),
    },
  ]
}

// The help of an External Sidebar plugin has its id, which the toasts name it by.
function pluginRow(section: Listed, facts: MenuFacts): Row {
  const { id, title } = section
  const { config, external } = facts
  const { enable: isOn, startState = 'last' } = sectionConfig(config, id)
  const enable = enableOf(id)
  const changed = isSaved(enable.key, facts)
    ? resetNote(enable, facts)
    : specsOf(section).some(({ key }) => isSaved(key, facts))
      ? 'enter shows the settings'
      : undefined
  return {
    ...openRow(rowKey(id), title, external.some((held) => held.id === id) ? `${id}. enter opens settings.` : 'enter opens its settings.', startState, { open: 'plugin', plugin: id }),
    eye: isOn ? 'on' : 'off',
    moves: true,
    ...(changed && { changed }),
    act: (part) => {
      if (part === 'enter') return { open: 'plugin', plugin: id }
      if (part === 'toggle') return stepped(enable, facts, 1)
      if (part === 'reset') return reset(enable.key, facts)
      if (part !== 'up' && part !== 'down') return undefined
      const moved = moveId(config.order, id, part === 'up' ? -1 : 1, listed(facts).map((held) => held.id))
      return moved.join() === config.order.join() ? undefined : { set: { key: 'order', value: moved } } // at an end
    },
  }
}

/** The rows of the open level. */
export function levelRows(menu: Menu, facts: MenuFacts): Row[] {
  if (menu.level === 'plugins') return listed(facts).map((section) => pluginRow(section, facts))
  if (menu.level === 'plugin') {
    const open = allSections(facts).find(({ id }) => id === menu.focus)
    return open ? specsOf(open).map((spec) => settingRow(spec.values ? settingKey(spec.key) : monthlyKey(menu.entry), spec, facts)) : []
  }
  if (menu.level === 'themes') {
    return themeRows(facts.themes, menu.filter).map(({ slug, name }) => {
      const current = slug === facts.config.theme
      return {
        key: themeKey(slug),
        label: name,
        help: 'enter picks this Theme.',
        value: { text: current ? '●' : '', tone: 'accent' },
        act: (part) => (part === 'enter' && !current ? { set: { key: 'theme', value: slug } } : undefined),
      }
    })
  }
  return topRows(menu, facts)
}

/** The names of the open levels, below `Settings`. */
export const crumbsOf = (menu: Menu, facts: MenuFacts) =>
  ({ top: [], plugins: ['Plugins'], plugin: ['Plugins', allSections(facts).find(({ id }) => id === menu.focus)?.title ?? ''], themes: ['Themes'] })[menu.level]

/** What the arrows go through: the rows, and the Themes' filter above them. */
export const stopsOf = (menu: Menu, rows: readonly Row[]) => [...(menu.level === 'themes' ? [FILTER] : []), ...rows.map(({ key }) => key)]

/** The selected stop: the one with the ring, else the first. */
export function selectedOf(menu: Menu, rows: readonly Row[]) {
  const stops = stopsOf(menu, rows)
  return stops.find((key) => key === menu.ring) ?? stops[0]
}

/** `menu` with `key` selected. A different row ends the question of `Reset all`. */
export function withSelected(menu: Menu, key: string, from = menu.from): Menu {
  const { asking, from: _, ...rest } = menu
  return { ...rest, ring: key, ...(from !== undefined && { from }), ...(asking && key === topKey('reset') && { asking }) }
}

/**
 * The first row of the list window of `room` rows: `from`, or the nearest one
 * that keeps the selected row inside. `selected` is -1 off the list.
 */
export function windowFrom(count: number, room: number, from: number, selected: number) {
  const near = selected < 0 ? from : Math.min(Math.max(from, selected - room + 1), selected)
  return Math.min(Math.max(near, 0), Math.max(count - room, 0))
}

export const NO_CONFIG = "Can't open the ctui menu. Change ctui settings in /config in an interactive session."
export const CLI_ONLY = 'ctui works only in the Claude Code CLI. Open /ctui there.'

// The settings by key, as their rows name them.
const LABELS: Record<string, string> = Object.fromEntries([COST, TASK_TOOLS, TOASTS, SIDEBAR, MONTHLY_COST].map(({ key, label }) => [key, label]))
Object.assign(LABELS, { order: 'the sequence', theme: 'the Theme' })

function labelOf(key: string) {
  const [, id, option] = /^(.+?)_(enable|start_state|row_limit)$/.exec(key) ?? []
  if (!id) return LABELS[key] ?? key
  return option === 'enable' ? id : `${option === 'start_state' ? 'Start state' : 'Row limit'} for ${id}`
}

/** The toast for a change ctui could not save. */
export function failedText(change: Change, reason: string) {
  if ('reset' in change) return `Can't reset ${change.reset === 'all' ? 'the settings' : change.reset.map(labelOf).join(', ')}: ${reason}`
  const { key, value } = change.set
  if (key.endsWith('_enable')) return `Can't ${value ? 'enable' : 'disable'} ${labelOf(key)}: ${reason}`
  if (key === 'theme') return `Can't switch the Sidebar theme to ${value}: ${reason}`
  if (key === 'order') return `Can't save the Sidebar order: ${reason}`
  if (key === 'limits_cost_monthly') return `Can't set the monthly cost: ${reason}`
  return `Can't change ${labelOf(key)}: ${reason}`
}

/** Who holds `/ctui`, from `$.command.register`'s refusal. */
export function takenBy(refusal: string) {
  const plugin = /the plugin (\S+) registered it/.exec(refusal)?.[1]
  if (plugin) return `the ${plugin} plugin`
  if (/it is the user's/.test(refusal)) return 'your own /ctui'
  return /refused: (.+)$/.exec(refusal)?.[1] ?? 'another command'
}
