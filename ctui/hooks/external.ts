import type {
  CtuiBlock,
  CtuiColor,
  CtuiMark,
  CtuiPercentage,
  CtuiRow,
  CtuiRowLimit,
  CtuiSection,
  CtuiSetting,
  CtuiTally,
  CtuiTallyItem,
  CtuiText,
} from '../types/contract'
import { graphemesOf } from './cells'

// The check of the sections that authors' plugins give (CONTEXT.md "External
// Sidebar plugin"). It copies the fields of the contract and no others, so an
// internal part of `plugins/section.ts` never reaches the renderer from outside.

const VERSION = 1 // the contract version that ctui draws

/**
 * The innermost answer of `$.ctui.sections`. It is absent when an author's hook
 * drops what stands below it. It has the form of a section, so that an author
 * can read each item of the answer, and its id is one that no author can have.
 */
export const END: CtuiSection = { version: VERSION, id: 'ctui', title: '', body: [] }

/** A toast for one section. It shows one time in a session for each `key`. */
export type Problem = { key: string; text: string }

type Fields = Record<string, unknown>
const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === 'string'

// Ends the check of the field that is read now.
function must(isCorrect: boolean): asserts isCorrect {
  if (!isCorrect) throw new Error('incorrect')
}

function fieldsOf(value: unknown): Fields {
  must(isFields(value))
  return value
}

function listOf<T>(value: unknown, itemOf: (item: unknown, index: number) => T): T[] {
  must(Array.isArray(value))
  return value.map(itemOf)
}

const oneOrMore = <T>(value: unknown, itemOf: (item: unknown) => T): T | T[] => (Array.isArray(value) ? value.map(itemOf) : itemOf(value))

// `{ [name]: … }` for a field that is there, else nothing.
const optional = <Name extends string, T>(from: Fields, name: Name, of: (value: unknown) => T) =>
  (from[name] === undefined ? {} : { [name]: of(from[name]) }) as { [K in Name]?: T }

// A control character shows as a space: a line break takes no second row, and
// no escape sequence reaches the terminal.
const lineOf = (value: unknown): string => {
  must(isText(value))
  return value.replace(/\p{Cc}+/gu, ' ')
}

const filledOf = (value: unknown): string => {
  const text = lineOf(value)
  must(text.trim() !== '')
  return text
}

const COLORS: Record<CtuiColor, true> = { main: true, muted: true, faint: true, accent: true, success: true, warning: true, error: true }
const colorOf = (value: unknown): CtuiColor => {
  must(isText(value) && Object.hasOwn(COLORS, value))
  return value as CtuiColor
}

const textOf = (value: unknown): CtuiText => {
  if (isText(value)) return lineOf(value)
  const { text, color } = fieldsOf(value)
  return { text: lineOf(text), color: colorOf(color) }
}

const STATES: Record<Extract<CtuiMark, string>, true> = { done: true, waiting: true, failed: true, off: true, 'in-progress': true, 'in-progress-still': true }
const markOf = (value: unknown): CtuiMark => {
  if (isText(value)) {
    must(Object.hasOwn(STATES, value))
    return value as CtuiMark
  }
  const { glyph: given, color } = fieldsOf(value)
  const glyph = filledOf(given)
  must(graphemesOf(glyph).length === 1)
  return { glyph, color: colorOf(color) }
}

const limitOf = (value: unknown): CtuiRowLimit => {
  must(value === 'all' || (Number.isInteger(value) && (value as number) >= 1))
  return value as CtuiRowLimit
}

function rowsOf(value: unknown): CtuiRow[] {
  const rows = listOf(value, (item): CtuiRow => {
    const row = fieldsOf(item)
    return {
      id: idTextOf(row.id),
      name: textOf(row.name),
      ...optional(row, 'mark', markOf),
      ...optional(row, 'detail', (detail) => oneOrMore(detail, textOf)),
      ...optional(row, 'action', idTextOf),
    }
  })
  must(new Set(rows.map(({ id }) => id)).size === rows.length)
  return rows
}

// The id of a row or a list, or an action: only the author reads it, so it stays as it is.
const idTextOf = (value: unknown): string => {
  must(isText(value) && value !== '')
  return value
}

function blockOf(value: unknown): CtuiBlock {
  const block = fieldsOf(value)
  if (block.type === 'text') return { type: 'text', text: lineOf(block.text) }
  must(block.type === 'list' || block.type === 'closed-list')
  const list = { ...optional(block, 'id', idTextOf), rows: rowsOf(block.rows), ...optional(block, 'limit', limitOf) }
  return block.type === 'list' ? { type: 'list', ...list } : { type: 'closed-list', text: oneOrMore(block.text, textOf), ...list }
}

function bodyOf(value: unknown): CtuiBlock[] {
  const body = listOf(value, blockOf)
  const ids = body.flatMap((block, index) => (block.type === 'text' ? [] : [block.id ?? `${index}`]))
  must(new Set(ids).size === ids.length)
  return body
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

const countOf = (value: unknown): CtuiText | CtuiPercentage => {
  if (!isFields(value) || value.type !== 'percentage') return textOf(value)
  must(isNumber(value.value))
  return { type: 'percentage', value: Math.round(value.value), ...optional(value, 'prefix', lineOf) }
}

const itemsOf = (value: unknown) =>
  listOf(value, (item): CtuiTallyItem => {
    if (!isFields(item) || item.mark === undefined) return textOf(item)
    return {
      mark: markOf(item.mark),
      ...optional(item, 'count', (count) => {
        must(isNumber(count) && count >= 0)
        return count
      }),
    }
  })

const summaryOf = (value: unknown): CtuiText | CtuiPercentage | CtuiTally =>
  isFields(value) && value.type === 'tally' ? { type: 'tally', items: itemsOf(value.items), ...optional(value, 'short', itemsOf) } : countOf(value)

function settingOf(value: unknown): CtuiSetting {
  const setting = fieldsOf(value)
  if (setting.type === 'row-limit') return { type: 'row-limit' }
  const texts = () => ({ label: filledOf(setting.label), help: lineOf(setting.help) })
  if (setting.type === 'toggle') {
    must(typeof setting.default === 'boolean')
    return { type: 'toggle', ...texts(), default: setting.default }
  }
  must(setting.type === 'choice')
  const values = listOf(setting.values, (item) => {
    // The author gets a value back as it is, so it stays as it is.
    must(isNumber(item) || lineOf(item) === item)
    return item
  })
  const initial = values.find((item) => item === setting.default)
  must(initial !== undefined && new Set(values).size === values.length)
  return { type: 'choice', ...texts(), values, default: initial }
}

const ID = /^(?!ctui\.)[a-z0-9-]+(\.[a-z0-9-]+)+$/
const idOf = (value: unknown): string => {
  must(isText(value) && ID.test(value))
  return value
}

// A name has no dot, so the key of a saved value names one setting of one section.
const SETTING = /^[a-z][a-zA-Z0-9]*$/
const RESERVED = ['enabled', 'startState'] // each section has them

function checkSection(given: Fields): { section: CtuiSection } | { incorrect: string } {
  let field = '' // that is read now
  const read = <Name extends string, T>(name: Name, of: (value: unknown) => T) => {
    field = name
    return optional(given, name, of)
  }
  const required = <T>(name: string, of: (value: unknown) => T): T => {
    field = name
    return of(given[name])
  }
  const settingsOf = (value: unknown) =>
    Object.fromEntries(
      Object.entries(fieldsOf(value)).map(([name, setting]) => {
        field = `settings.${name}`
        must(SETTING.test(name) && !RESERVED.includes(name))
        return [name, settingOf(setting)]
      }),
    )
  try {
    const section: CtuiSection = {
      version: VERSION,
      id: required('id', idOf),
      title: required('title', filledOf),
      body: required('body', bodyOf),
      ...read('count', countOf),
      ...read('summary', summaryOf),
      ...read('settings', settingsOf),
      ...read('error', lineOf),
    }
    return { section }
  } catch {
    return { incorrect: field }
  }
}

// The name of a section in a toast, also with an incorrect id.
const nameOf = (item: unknown): string => {
  const { id, title } = isFields(item) ? item : {}
  return lineOf([id, title].find(isText) ?? 'unknown id')
}

const incorrect = (name: string, field: string): Problem => ({ key: `${name} ${field}`, text: `"${name}" has an incorrect "${lineOf(field)}".` })

/** The sections of an answer of `$.ctui.sections` that ctui can draw, and what the person must know. */
export function checkSections(answer: unknown): { sections: CtuiSection[]; problems: Problem[] } {
  const items: unknown[] = Array.isArray(answer) ? answer : []
  const given = items.filter((item) => !(isFields(item) && item.id === END.id))
  const sections: CtuiSection[] = []
  const problems: Problem[] = []
  if (given.length > 0 && given.length === items.length) {
    const name = nameOf(given[0])
    problems.push({ key: `${name} hides others`, text: `"${name}" hides other sections. Update its plugin.` })
  }
  for (const item of given) {
    const name = nameOf(item)
    const fields = isFields(item) ? item : {}
    // The fields of a different version can have a different form, so the version is first.
    if (isNumber(fields.version) && fields.version > VERSION) {
      problems.push({ key: `${name} too new`, text: `"${name}" needs a newer ctui. Update ctui.` })
    } else if (isNumber(fields.version) && fields.version < VERSION) {
      problems.push({ key: `${name} too old`, text: `"${name}" is too old for this ctui. Update its plugin.` })
    } else {
      const result = checkSection(fields)
      if ('incorrect' in result) problems.push(incorrect(name, result.incorrect))
      else if (fields.version !== VERSION) problems.push(incorrect(name, 'version'))
      else sections.push(result.section)
    }
  }
  const first = sections.filter(({ id }, index) => sections.findIndex((held) => held.id === id) === index)
  for (const { id } of first) {
    const same = sections.filter((held) => held.id === id).length
    if (same > 1) problems.push({ key: `${id} same id`, text: `${same} sections have the id "${id}". The first one shows.` })
  }
  return { sections: first, problems }
}
