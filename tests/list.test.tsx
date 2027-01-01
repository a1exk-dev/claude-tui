import type { On } from 'claude-code'
import { type Engine, expect, test } from 'claude-code/testing'

import { closeItems, toggleItem } from '../hooks/list'
import { drawSection } from '../hooks/section'
import type { CtuiBlock, CtuiRow, CtuiTally } from '../plugins/section'
import { clientsAsTrees, drawOf, titleRow } from './clients'

// The lists of a section's data: Long lists, Closed lists, rows with a text,
// and the tally of a folded title.

const WIDTH = 36
const PANE = {
  plugin: 'test',
  surface: 'terminal',
  component: 'Pane',
  requestId: 'unit',
  props: { title: 'Sidebar', isFocused: false, bodyColumns: 42, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

type Item = { text: string; item?: string }

// Each row that `body` draws: its text and what a click on it toggles.
async function rowsOf($: Engine, on: On, body: CtuiBlock[], open: string[] = []): Promise<Item[]> {
  let items: (string | undefined)[] = []
  on('ui.render', { component: 'Pane', requestId: 'unit' }, async ($, e) => {
    const ui = clientsAsTrees($.ui.resolve(e))
    const rows = drawSection({ body }, false, drawOf(ui, WIDTH, open)).body
    items = rows.map(({ item }) => item)
    return (
      <ui.Box flexDirection="column">
        {rows.map(({ node }, index) => (
          <ui.Box key={`line-${index}`}>{typeof node === 'string' ? <ui.Text>{node}</ui.Text> : node}</ui.Box>
        ))}
      </ui.Box>
    )
  })
  const pane = await $.ui.mount(PANE)
  const texts = await Promise.all(items.map(async (_, index) => (await pane.find({ type: 'Box', key: `line-${index}` }))?.text ?? ''))
  await pane.unmount()
  return items.map((item, index) => ({ text: texts[index]!, ...(item !== undefined && { item }) }))
}

const named = (...names: string[]): CtuiRow[] => names.map((name) => ({ id: name, name }))
const FIVE = named('a', 'b', 'c', 'd', 'e')
const plain = (...texts: string[]): Item[] => texts.map((text) => ({ text }))

const MORE = { text: '↓ more', item: 'more:0' }
const LESS = { text: '↑ less', item: 'more:0' }
for (const { name, rows, limit, open, expected } of [
  { name: 'as many rows as the limit', rows: named('a', 'b', 'c', 'd'), expected: plain('a', 'b', 'c', 'd') },
  { name: 'one row more', rows: FIVE, expected: [...plain('a', 'b', 'c', 'd'), MORE] },
  { name: 'open', rows: FIVE, open: ['more:0'], expected: [...plain('a', 'b', 'c', 'd', 'e'), LESS] },
  { name: 'a limit of 2', rows: FIVE, limit: 2, expected: [...plain('a', 'b'), MORE] },
  { name: 'no limit', rows: FIVE, limit: 'all' as const, expected: plain('a', 'b', 'c', 'd', 'e') },
]) {
  test(`a Long list: ${name}`, async ($, on) => {
    expect(await rowsOf($, on, [{ type: 'list', rows, ...(limit && { limit }) }], open)).toEqual(expected)
  })
}

const sign = (text: string) => ({ text: `5 ended${text}`, item: 'closed:ended' })
for (const { name, rows, open, expected } of [
  { name: 'closed', rows: FIVE, expected: [...plain(''), sign('+')] },
  { name: 'open, it is a Long list', rows: FIVE, open: ['closed:ended'], expected: [...plain(''), sign('−'), ...plain('a', 'b', 'c', 'd'), { ...MORE, item: 'more:closed:ended' }] },
  { name: 'with no rows', rows: [], expected: [] },
]) {
  test(`a Closed list: ${name}`, async ($, on) => {
    expect(await rowsOf($, on, [{ type: 'closed-list', id: 'ended', text: '5 ended', rows }], open)).toEqual(expected)
  })
}

// Claude Code inverts a Button below the pointer, also the one of the other row in its group.
for (const { name, row, keys } of [
  { name: 'a moving mark', row: { mark: 'in-progress', opens: true }, keys: ['view-test/0/x'] },
  { name: 'a still mark and an action', row: { mark: 'done', action: 'open-map' }, keys: ['view-test/0/x'] },
  { name: 'a reason below it', row: { mark: 'failed', opens: true, under: 'model not found' }, keys: ['view-test/0/x', 'view-test/0/x/under'] },
] satisfies { name: string; row: Partial<CtuiRow>; keys: string[] }[]) {
  test(`a row that a click opens keeps its colors below the pointer: ${name}`, async ($, on) => {
    on('ui.render', { component: 'Pane', requestId: 'unit' }, async ($, e) => {
      const ui = clientsAsTrees($.ui.resolve(e))
      const { body } = drawSection({ body: [{ type: 'list', rows: [{ id: 'x', name: 'a', ...row }] }] }, false, drawOf(ui, WIDTH))
      return <ui.Box flexDirection="column">{body.map(({ node }) => node)}</ui.Box>
    })
    const { children: rows } = (await (await $.ui.mount(PANE)).drawn()) as { children: { hover?: unknown; children: { children: unknown[] }[] }[] }
    const scope = 'view-test/0/x'
    expect(rows.map(({ hover }) => hover)).toEqual(keys.map(() => ({ scope, backgroundColor: 'userMessageBackgroundHover' })))
    // The Button is in the last Box of its row.
    expect(rows.map((drawn) => drawn.children.at(-1)!.children[0])).toMatchObject(keys.map((key) => ({ type: 'Button', props: { key }, hover: { scope, inverse: false } })))
  })
}

for (const { name, open, below } of [
  { name: 'closed', open: [], below: [] },
  // 33 columns: the 3 of the mark and its gap stay free.
  { name: 'open', open: ['text:x'], below: ['Reviews the changes since a fixed', 'point. Use it often.'] },
]) {
  test(`a row with a text shows it below its name, and the limit counts the row alone: ${name}`, async ($, on) => {
    const rows: CtuiRow[] = [{ id: 'x', mark: 'done', name: 'a\nb', detail: 'user', text: 'Reviews the changes since a fixed point.\nUse it often.' }, ...named('c')]
    expect(await rowsOf($, on, [{ type: 'list', rows, limit: 2 }], open)).toEqual([{ text: '󰄳  a buser', item: 'text:x' }, ...plain(...below, 'c')])
  })
}

test('one text is open in a section at a time; its lists stay open, and a fold closes all', () => {
  let open = toggleItem({ mcp: ['more:0'] }, 'skills', 'closed:available')
  open = toggleItem(open, 'skills', 'text:tdd')
  open = toggleItem(open, 'skills', 'text:review')
  expect(open).toEqual({ mcp: ['more:0'], skills: ['closed:available', 'text:review'] })
  expect(toggleItem(open, 'skills', 'text:review')).toEqual({ mcp: ['more:0'], skills: ['closed:available'] })
  expect(closeItems(open, 'skills')).toEqual({ mcp: ['more:0'] })
})

test('a Closed list closes with its rest, so it opens again with its first rows', () => {
  const open = toggleItem(toggleItem({ agents: ['text:x'] }, 'agents', 'closed:ended'), 'agents', 'more:closed:ended')
  expect(open).toEqual({ agents: ['text:x', 'closed:ended', 'more:closed:ended'] })
  expect(toggleItem(open, 'agents', 'closed:ended')).toEqual({ agents: ['text:x'] })
})

// cspell:ignore tooluser
const TOOLS: CtuiRow[] = [{ id: 'x', name: 'x', detail: ['1 tool', 'user'], rows: named('a', 'b', 'c') }, { id: 'y', name: 'y', rows: [] }, ...named('z')]
for (const { name, open, below } of [
  { name: 'closed', open: [], below: [{ text: 'x1 tooluser+', item: 'rows:x' }] },
  { name: 'open', open: ['rows:x'], below: [{ text: 'x1 tooluser−', item: 'rows:x' }, ...plain('a', 'b'), { text: '↓ more', item: 'more:rows:x' }] },
  { name: 'open in full', open: ['rows:x', 'more:rows:x'], below: [{ text: 'x1 tooluser−', item: 'rows:x' }, ...plain('a', 'b', 'c'), { text: '↑ less', item: 'more:rows:x' }] },
]) {
  test(`a row with rows shows them as a Long list with the same limit: ${name}`, async ($, on) => {
    expect(await rowsOf($, on, [{ type: 'list', rows: TOOLS, limit: 2 }], open)).toEqual([...below, ...plain('y '), MORE])
  })
}

test('rows open side by side, and the rest of a Long list closes with its row', () => {
  const open = toggleItem(toggleItem({ mcp: ['rows:x', 'more:0'] }, 'mcp', 'rows:y'), 'mcp', 'more:rows:x')
  expect(open).toEqual({ mcp: ['rows:x', 'more:0', 'rows:y', 'more:rows:x'] })
  expect(toggleItem(open, 'mcp', 'rows:x')).toEqual({ mcp: ['more:0', 'rows:y'] })
})

const TALLY: CtuiTally = {
  type: 'tally',
  items: [{ mark: 'in-progress', count: 1 }, { mark: 'failed', count: 0 }, { mark: 'off' }, { text: '×22', color: 'muted' }],
  short: ['×22'],
}
for (const { name, columns, items = TALLY.items, expected } of [
  { name: 'a wide title', columns: 36, expected: '󰪞  1  󰍷  ×22' },
  { name: 'only counts of 0', columns: 36, items: [{ mark: 'failed' as const, count: 0 }], expected: undefined },
  // ` T:` and the column after it take 4, the items 13 with gaps of 2 and 9 with gaps of 1.
  { name: 'one column too narrow', columns: 15, expected: '󰪞 1 󰍷 ×22' },
  { name: 'too narrow for gaps of 1', columns: 12, expected: '×22' },
]) {
  test(`a folded tally leaves out a count of 0 and gets shorter: ${name}`, async ($, on) => {
    on('ui.render', { component: 'Pane', requestId: 'unit' }, async ($, e) => {
      const ui = clientsAsTrees($.ui.resolve(e), columns)
      const { right, short } = drawSection({ body: [], summary: { ...TALLY, items } }, true, drawOf(ui, WIDTH))
      return <ui.Box>{titleRow(ui, right, short)}</ui.Box>
    })
    const pane = await $.ui.mount(PANE)
    expect((await pane.findAll({ type: 'Text' }))[1]?.text).toBe(expected)
  })
}
