import type { ElementTable, RenderElement } from 'claude-code'

import { clientPlaceholders, menuRow } from '../plugins/clients'
import type { Colors } from '../plugins/colors'
import type { Menu, MenuLevel } from '../types'
import { crumbsOf, FILTER, levelRows, type MenuFacts, type Part, type Row, selectedOf, type Tone, windowFrom } from './menu-rows'

// The `/ctui` menu's pane body (MEMORY.md "`/ctui` is one instant menu; it
// saves in `$.store`"). register.tsx handles its keys and clicks.

export type MenuInput = {
  ui: Pick<ElementTable<'terminal' | 'desktop'>, 'Box' | 'Text' | 'Button' | 'Input'>
  menu: Menu
  facts: MenuFacts
  colors: Colors // the Sidebar's roles
  background?: string // the Sidebar's
  rowBackground: string // the selected row's
  placement: 'dock' | 'inline' | 'widget' | 'full'
  bodyRows: number
  bodyColumns: number
  hasClient: boolean // VS Code and mobile draw no Client
}

// The list window as last drawn: its first row, its rows, the keys of all rows, and the selected one.
export type MenuWindow = { from: number; room: number; keys: readonly string[]; selected?: string }

export const ESC_KEY = 'menu-esc'
// A row's Client, beside its Button or field, which has the row's own key.
const ITEM = 'item-'
export const itemKey = (key: string) => ITEM + key
export const keyOfItem = (item: string) => (item.startsWith(ITEM) ? item.slice(ITEM.length) : undefined)

// The keys each level names at the bottom.
const SELECT = ['↑↓', 'select']
const BACK = ['esc', 'back']
const HINTS: Record<MenuLevel, readonly (readonly string[])[]> = {
  top: [SELECT, ['enter/←→', 'open/change'], ['r', 'reset'], ['esc', 'close']],
  plugins: [SELECT, ['enter', 'settings'], ['x', 'on/off'], ['k/j', 'move'], BACK],
  plugin: [SELECT, ['enter/←→', 'change'], ['r', 'reset'], BACK],
  themes: [['type', 'filter'], SELECT, ['enter', 'pick'], BACK],
}

const HINT_GAP = 2

// Without a Client, a surface also raises no `ui.key`: Buttons with these keys
// stand for the keys that act on the selected row.
const ACTS = 'menu-act-'
const ACTIONS: Partial<Record<MenuLevel, readonly { part: Part; label: string }[]>> = {
  top: [{ part: 'reset', label: 'reset' }],
  plugins: [
    { part: 'toggle', label: 'on/off' },
    { part: 'up', label: 'move up' },
    { part: 'down', label: 'move down' },
  ],
  plugin: [{ part: 'reset', label: 'reset' }],
}
export const partOfAction = (key: string) => (key.startsWith(ACTS) ? (key.slice(ACTS.length) as Part) : undefined)

// The lines the hints wrap to in `width`: each pair moves whole.
function hintLines(hints: readonly (readonly string[])[], width: number) {
  let lines = 1
  let used = 0
  for (const hint of hints) {
    const cells = hint.join(' ').length
    if (used > 0 && used + HINT_GAP + cells > width) {
      lines += 1
      used = 0
    }
    used += (used > 0 ? HINT_GAP : 0) + cells
  }
  return lines
}

const EYES = { on: '\u{f06e}', off: '\u{f070}' }
const MIN_LIST_ROWS = 3
// The rows that are not the list or the hints: the padding, the title and its
// rule, the 2 help rows, and the rule above the hints, each with its blank row.
const FIXED_ROWS = 2 + 4 + 3 + 3
const THEMES_ROWS = 4 // the filter, its blank row, `↑ more` and `↓ more`
const FIELD_COLUMNS = 16 // the Monthly cost label with its mark

export function menuView(input: MenuInput): { tree: RenderElement; window: MenuWindow } {
  const { ui, menu, facts, colors: c, background, rowBackground, bodyRows, bodyColumns, hasClient } = input
  const { Box, Text, Input, Button } = ui
  const width = bodyColumns - 4
  const isThemes = menu.level === 'themes'
  const rows = levelRows(menu, facts)
  const selected = selectedOf(menu, rows)
  const hints = HINTS[menu.level]
  const tones: Record<Tone, string> = { on: c.success, off: c.faint, main: c.main, muted: c.muted, accent: c.accent }

  const room = Math.max(bodyRows - FIXED_ROWS - (isThemes ? THEMES_ROWS : 0) - hintLines(hints, width), MIN_LIST_ROWS)
  const at = rows.findIndex(({ key }) => key === selected)
  // The Themes open on the current one.
  const current = isThemes ? rows.findIndex(({ value }) => value.text) : 0
  const from = windowFrom(rows.length, room, menu.from ?? current - Math.floor(room / 2), at)

  const pieces = (row: Row, isSelected: boolean) => {
    const piece = (part: Part, text: string, color: string) => ({ part, text, color })
    // The room of the step signs stays, so the value keeps its place.
    const sign = (text: string) => (isSelected ? text : ' '.repeat(text.length))
    return [
      ...(row.moves && isSelected ? [piece('up', '▲ ', c.main), piece('down', '▼ ', c.main), piece('enter', ' ', c.main)] : []),
      ...(row.changed ? [piece('enter', '• ', isSelected ? c.main : c.accent)] : []),
      ...(row.steps ? [piece('prev', sign('‹ '), c.muted)] : []),
      ...(row.field ? [] : [piece('enter', row.value.text, tones[row.value.tone])]),
      ...(row.steps ? [piece('next', sign(' ›'), c.muted)] : []),
    ]
  }

  // The full row as one text, for the surfaces with no Client.
  const flat = ({ label, eye, changed, value }: Row) => `› ${label}  ${changed ? '• ' : ''}${eye ? `${eye} · ` : ''}${value.text}`

  const rowView = (row: Row) => {
    const isSelected = row.key === selected
    const columns = row.field ? FIELD_COLUMNS : width - 1
    return (
      <Box height={1} width={width} flexShrink={0} {...(isSelected && { backgroundColor: rowBackground })}>
        {row.field ? (
          <Text color={isSelected ? c.main : c.faint}>{hasClient ? '›' : `› ${row.label} ${row.changed ? '• ' : ''}`}</Text>
        ) : (
          // register.tsx's `ui.press` hook acts on each row.
          <Button key={row.key} plain dimColor={!isSelected} label={hasClient ? '›' : flat(row)} {...(isSelected && { autoFocus: true })} onPress={() => undefined} />
        )}
        {hasClient && menuRow(itemKey(row.key), columns, {
          width: columns,
          label: row.label,
          color: c.main,
          selected: isSelected,
          ...(isSelected && { background: rowBackground }),
          ...(row.eye && { eye: { glyph: EYES[row.eye], color: tones[row.eye] } }),
          right: pieces(row, isSelected),
        })}
        {row.field && (
          // Its two handlers are required; register.tsx's `ui.input` hook saves on Enter.
          <Input key={row.key} value={row.value.text} {...(isSelected && { autoFocus: true })} onInput={() => undefined} onSubmit={() => undefined} />
        )}
      </Box>
    )
  }

  const blank = <Box height={1} flexShrink={0} />
  const line = (text: string, color: string) => (
    <Box height={1} flexShrink={0}>
      <Text color={color} wrap="truncate-end">
        {text}
      </Text>
    </Box>
  )
  const list = rows.slice(from, from + room).map(rowView)
  const row = rows[at]

  const tree = (
    <Box
      flexDirection="column"
      paddingX={2}
      paddingY={1}
      width={bodyColumns}
      {...(input.placement !== 'inline' && { height: bodyRows })}
      {...(background && { backgroundColor: background })}
    >
      <Box height={1} width={width} flexShrink={0} columnGap={1}>
        <Box flexGrow={1}>
          <Text color={c.main} bold wrap="truncate-end">
            Settings
            {crumbsOf(menu, facts).map((crumb) => (
              <Text>
                <Text color={c.muted}>{' › '}</Text>
                {crumb}
              </Text>
            ))}
          </Text>
        </Box>
        <Box flexShrink={0}>
          {hasClient ? (
            clientPlaceholders.press(ESC_KEY, { label: 'esc', color: c.muted, hover: c.main })
          ) : (
            <Button key={ESC_KEY} plain label={menu.level === 'top' ? 'close' : 'back'} onPress={() => undefined} />
          )}
        </Box>
      </Box>
      {blank}
      {line('═'.repeat(width), c.faint)}
      {blank}
      {isThemes && (
        <Box height={1} flexShrink={0}>
          {/* The engine's own label takes no color. */}
          <Text color={selected === FILTER ? c.accent : c.main} bold={selected === FILTER}>
            {'filter '}
          </Text>
          {/* Its two handlers are required; register.tsx's `ui.input` hook handles the typing. */}
          <Input key={FILTER} placeholder="type to filter" value={menu.filter} {...(selected === FILTER && { autoFocus: true })} onInput={() => undefined} onSubmit={() => undefined} />
        </Box>
      )}
      {isThemes && blank}
      {isThemes && rows.length > 0 && line(from > 0 ? '↑ more' : ' ', c.faint)}
      {list}
      {isThemes && rows.length > 0 && line(from + room < rows.length ? '↓ more' : ' ', c.faint)}
      {isThemes && rows.length === 0 && line('no match', c.faint)}
      {blank}
      {line(row?.help ?? ' ', c.muted)}
      {line(row?.changed ? `• changed, ${row.changed}` : ' ', c.accent)}
      {blank}
      {line('─'.repeat(width), c.faint)}
      {blank}
      <Box flexDirection="row" flexWrap="wrap" flexShrink={0} columnGap={HINT_GAP}>
        {!hasClient && ACTIONS[menu.level]?.map(({ part, label }) => <Button key={ACTS + part} label={label} onPress={() => undefined} />)}
        {hasClient && hints.map(([key, action]) => (
          <Text color={c.muted}>
            <Text color={c.main}>{key}</Text>
            {` ${action}`}
          </Text>
        ))}
      </Box>
    </Box>
  )
  return { tree, window: { from, room, keys: rows.map(({ key }) => key), ...(selected && { selected }) } }
}
