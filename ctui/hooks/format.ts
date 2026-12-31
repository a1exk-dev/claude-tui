// Pure formatters for the Sidebar's rows.

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export type Level = 'success' | 'warning' | 'error'

// The role of a bar's fill.
export const level = (percent: number): Level => (percent < 50 ? 'success' : percent < 85 ? 'warning' : 'error')

// A count in short form: `940`, `18.4k`, `124k`, `1.2M`. From 999,500 `k` would read 1000.
export function shortNumber(count: number): string {
  if (count < 1000) return `${count}`
  const [value, unit] = count < 999_500 ? [count / 1000, 'k'] : [count / 1_000_000, 'M']
  return `${value < 100 ? Math.round(value * 10) / 10 : Math.round(value)}${unit}`
}

// `0.21$`: the sign after the digits, as everywhere in the Limits section.
export const formatUsd = (usd: number) => `${usd.toFixed(2)}$`

// `62$`, in whole dollars.
export const formatDollars = (usd: number) => `${Math.round(usd)}$`

// `resets in 2h 17m`; past a day, `resets in 3d 4h, Mon 09:00` in local 24-hour time.
export function formatReset(resetsAt: string, now: number): string {
  const at = new Date(resetsAt)
  const left = Math.max(at.getTime() - now, 0)
  if (left <= DAY) {
    const hours = Math.floor(left / HOUR)
    const minutes = Math.floor((left % HOUR) / MINUTE)
    return `resets in ${hours ? `${hours}h ` : ''}${minutes}m`
  }
  const pad = (n: number) => String(n).padStart(2, '0')
  const clock = `${WEEKDAYS[at.getDay()]} ${pad(at.getHours())}:${pad(at.getMinutes())}`
  return `resets in ${Math.floor(left / DAY)}d ${Math.floor((left % DAY) / HOUR)}h, ${clock}`
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)

// The cells of each part in a bar of `width` cells that stands for `limit`, or
// for all parts when they pass it. A part above 0 has at least 1 cell, and the
// largest part takes the rounding error.
export function barCells(parts: readonly number[], limit: number, width: number): number[] {
  const total = sum(parts)
  const scale = Math.max(limit, total)
  const cells = parts.map((value) => (value > 0 ? Math.max(1, Math.round((value / scale) * width)) : 0))
  const free = width - sum(cells)
  if (free >= 0 && total < limit) return cells
  const largest = parts.indexOf(Math.max(...parts))
  return cells.map((count, index) => (index === largest ? Math.max(0, count + free) : count))
}

// `21s`, `1m 15s`, `15m 03s`, `1h 02m`.
export function formatElapsed(ms: number): string {
  const seconds = Math.floor(Math.max(ms, 0) / 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${pad(seconds % 60)}s`
  return `${Math.floor(seconds / 3600)}h ${pad(Math.floor((seconds % 3600) / 60))}m`
}

// MEMORY.md "The turn footer": the mode as Claude Code's pill names it.
const MODES: Record<string, string> = {
  default: 'manual mode',
  acceptEdits: 'accept edits',
  plan: 'plan mode',
  bypassPermissions: 'bypass permissions',
  auto: 'auto mode',
  dontAsk: "don't ask",
}

export const modeLabel = (mode: string) => MODES[mode] ?? mode

// MEMORY.md "The line under the prompt": `claude-opus-5-5 · high effort`, or
// the model alone when it takes no effort (`null`) or none is known.
export const promptLabel = (model: string, effort: string | null | undefined) =>
  effort ? `${model} · ${effort} effort` : model

// The widest pill, `⏵⏵ bypass permissions on`.
const PILL = 24

// The label fits the line beside the pill and the hint, from `columns` wide.
export const fitsPromptLine = (hint: string, label: string, columns: number) =>
  2 + PILL + 1 + hint.length + 2 + label.length <= columns

type Settings = Readonly<Record<string, unknown>>

// `modelSettings[<model>].effortLevel`: the level `/effort` saved for the model.
export const modelEffort = (settings: Settings, model: string): unknown =>
  (settings.modelSettings as Record<string, { effortLevel?: unknown }> | undefined)?.[model]?.effortLevel

// The effort a model starts a session with: its own saved level, else the global one.
export function savedEffort(settings: Settings, model: string): string | undefined {
  const level = modelEffort(settings, model) ?? settings.effortLevel
  return typeof level === 'string' ? level : undefined
}

// `text` on one line, broken into rows of `width` between words, or inside a
// word longer than a row.
export const wrapped = (text: string, width: number): string[] =>
  text.replace(/\s+/g, ' ').trim().match(new RegExp(`\\S.{0,${width - 1}}(?=\\s|$)|\\S{1,${width}}`, 'gu')) ?? []
