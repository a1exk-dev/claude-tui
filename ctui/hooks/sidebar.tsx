import type { RenderElement, RenderNode } from 'claude-code'

import type { Colors } from '../plugins/colors'
import type { DrawnPlugin, SectionPlugin, SidebarData, SidebarUi } from '../plugins/plugin'
import { type Config, sectionConfig } from './config'
import { wrapped } from './cells'
import { type BodyRow, itemOfKey, type OpenItems, type SectionDraw } from './list'
import { type DrawnSection, drawSection } from './section'

// Space under an expanded section's title, and after an expanded section
// before the rule, in whole rows: Claude Code cuts layout down to whole
// cells (#120).
const GAP = 1
// A section's fold arrow, one cell wide. `\uFE0E` asks for the text
// presentation, so no font draws `▶` as an emoji.
const EXPANDED = '▼'
const FOLDED = '▶\uFE0E'
// The columns before a row of a section's body.
const INDENT = 2
const GEAR = '\uf013' // nf-fa-gear
const GEAR_KEY = 'gear'

export type SidebarInput = {
  ui: SidebarUi
  bodyRows: number // the Pane's `scroll.bodyRows`
  bodyColumns: number // the Pane's `bodyColumns`
  plugins: readonly (SectionPlugin | DrawnPlugin)[] // enabled, in their order
  data: SidebarData
  config: Config
  colors: Colors
  background?: string // a selected Theme's glass; none under `inherit`
  rowBackground: string // of a row with a click, below the pointer
  folded: Record<string, boolean> // per section; unset is expanded
  open: OpenItems // per section, what a click opened in it
  scroll: number
  focused: boolean // the Pane's `isFocused`
  onControl: (control: Control) => Promise<unknown> | void
  onOpen: (section: string, row: string) => Promise<unknown> // opens the view of a row
  onAction: (section: string, action: string) => Promise<unknown> // tells the author of the section about a click
  onGear: () => Promise<unknown> // opens the `/ctui` menu
}

// What a click in a section does: it folds the section, or opens and closes
// one of its items (`list.tsx`).
export type Control = { kind: 'fold'; id: string } | { kind: 'open'; id: string; item: string }

// The keys of a section's fold arrow and of its title row, which folds it too.
const foldKey = (id: string) => `fold-${id}`
const foldRowKey = (id: string) => `foldrow-${id}`
// The key of the Button that stands before a row with a click.
const openKey = (id: string, item: string) => `open-${id}/${item}`

// The control whose `Client` has `key`, among the sections `ids`.
export function controlOf(key: string, ids: readonly string[]): Control | undefined {
  const folded = ids.find((id) => key === foldKey(id) || key === foldRowKey(id))
  if (folded) return { kind: 'fold', id: folded }
  const row = itemOfKey(key)
  const id = ids.find((held) => held === row?.section)
  return row && id ? { kind: 'open', id, item: row.item } : undefined
}

// The Sidebar body (MEMORY.md "The Sidebar adapts to the dock's engine
// chrome"): git header, the sections window, flexible space, versions footer
// and gear on the last row. `maxScroll` is the window's last offset, 0 when it fits.
export function sidebar(input: SidebarInput): { tree: RenderElement; maxScroll: number } {
  const { ui, plugins, data, config, colors: c } = input
  // Padding takes 2 columns each side.
  const width = input.bodyColumns - 4
  const { Box, Text, Button } = ui
  // A fold arrow. At rest a muted `Client`, whose click `register.tsx` answers
  // at `ui.message`. A Client is outside the focus ring, so while the Pane
  // holds the focus it is a dim Button instead. Both light main with their
  // title row's hover `scope`.
  const arrow = (id: string, label: string) => {
    const row = { scope: foldRowKey(id), background: input.rowBackground }
    return input.focused ? (
      <Button
        key={foldKey(id)}
        plain
        dimColor
        label={label}
        hover={{ scope: row.scope, color: c.main, backgroundColor: row.background, dimColor: false }}
        onPress={() => input.onControl({ kind: 'fold', id })}
      />
    ) : (
      ui.press(foldKey(id), { label, color: c.muted, hover: c.main, row })
    )
  }
  const row = (node: RenderNode, indent = 0) => (
    <Box height={1} width={width} flexShrink={0} paddingLeft={indent}>
      {typeof node === 'string' ? (
        <Text color={c.main} wrap="truncate-end">
          {node}
        </Text>
      ) : (
        node
      )}
    </Box>
  )
  const line = (node: RenderNode, indent = 0): Stop<RenderElement> => ({ nodes: [row(node, indent)], height: 1 })
  // A row of a section's body. While the Pane holds the focus, a Button in the
  // indent of a row with a click takes the keyboard. The row stays one `Client`
  // under one key: a key swapped mid-click loses the click (#83).
  const bodyLine = (id: string, { node, item }: BodyRow): Stop<RenderElement> =>
    item === undefined || !input.focused
      ? line(node, INDENT)
      : line(
          <Box>
            <Box width={INDENT} flexShrink={0}>
              <Button key={openKey(id, item)} plain dimColor label="›" onPress={() => input.onControl({ kind: 'open', id, item })} />
            </Box>
            {node}
          </Box>,
        )
  // An empty Box: the root's paint covers it.
  const spacer = (height: number) => <Box height={height} flexShrink={0} />
  const rowsOf = (slot: 'header' | 'footer', columns: number) =>
    plugins.filter((p): p is DrawnPlugin => p.slot === slot).flatMap((p) => p.view(data, ui, config[p.id], columns, c))

  // A rule across the body: `─` between two sections, `═` under the header.
  const ruleOf = (glyph: string) => (
    <Box height={1} flexShrink={0}>
      <Text color={c.faint}>{glyph.repeat(width)}</Text>
    </Box>
  )
  const rule = ruleOf('─')

  // One scroll stop per section row. A title after the first carries the
  // space after an expanded section and the rule above it, and its own space
  // under it, so each scroll step moves one row (#130).
  const sections: Stop<RenderElement>[] = []
  let previous: 'none' | 'folded' | 'expanded' = 'none'
  for (const plugin of plugins.filter((p): p is SectionPlugin => p.slot === 'section')) {
    const cfg = sectionConfig(config, plugin.id)
    const folded = input.folded[plugin.id] ?? false
    // The sections draw here, so a section that throws stops only itself.
    const draw: SectionDraw = {
      ui,
      section: plugin.id,
      width: width - INDENT,
      colors: c,
      rowBackground: input.rowBackground,
      open: input.open[plugin.id] ?? [],
      onOpen: (row) => input.onOpen(plugin.id, row),
      onAction: (action) => input.onAction(plugin.id, action),
    }
    let drawn: DrawnSection
    let failure: string | undefined
    try {
      const section = plugin.section(data, cfg)
      if (section.error !== undefined) throw new Error(section.error)
      drawn = drawSection(section, folded, draw)
    } catch (error) {
      failure = `Error: ${error instanceof Error ? error.message : String(error)}`
      drawn = { right: folded ? [{ text: 'Error', color: c.muted }] : null, body: [] }
    }
    const { right, short, body } = drawn
    // The title and the count or summary are one Client, under the same key
    // in both focus modes; a click anywhere on it folds the section. Its
    // `width` leaves the arrow's cell: `flexGrow` alone laid the region out a
    // cell too wide, into the right padding (checked on 2.1.292).
    const key = foldRowKey(plugin.id)
    const title = (
      <Box height={1} flexShrink={0} hover={{ scope: key, backgroundColor: input.rowBackground }}>
        {arrow(plugin.id, folded ? FOLDED : EXPANDED)}
        {ui.foldRow(key, width - 1, {
          title: plugin.title,
          right,
          ...(short && { short }),
          main: c.main,
          background: input.rowBackground,
          scope: key,
        })}
      </Box>
    )
    // Each node with its height in rows.
    const gap: [RenderElement, number] = [spacer(GAP), GAP]
    const parts: [RenderElement, number][] = [
      ...(previous === 'expanded' ? [gap] : []),
      ...(previous === 'none' ? [] : [[rule, 1] satisfies [RenderElement, number]]),
      [title, 1],
      ...(folded ? [] : [gap]),
    ]
    sections.push({
      nodes: parts.map(([node]) => node),
      height: parts.reduce((sum, [, rows]) => sum + rows, 0),
    })
    previous = folded ? 'folded' : 'expanded'
    if (folded) continue
    if (failure !== undefined) {
      sections.push(
        ...wrapped(failure, width - INDENT).map((text) =>
          line(
            <Text color={c.muted} wrap="truncate-end">
              {text}
            </Text>,
            INDENT,
          ),
        ),
      )
      continue
    }
    sections.push(...body.map((held) => bodyLine(plugin.id, held)))
  }

  if (previous === 'expanded') sections.push({ nodes: [spacer(GAP)], height: GAP })

  const header = rowsOf('header', width).map((node) => row(node))
  // The versions leave 2 columns on each row for the gear: a space and the icon.
  // The space after the icon stands in the right padding, so the icon keeps the
  // right edge and the row below the pointer covers a wide icon of a Nerd Font.
  const versions = rowsOf('footer', width - 2)
  const footer = (versions.length ? versions : ['']).map((node, index, { length }) =>
    index < length - 1 ? (
      row(node)
    ) : (
      <Box height={1} width={width + 1} flexShrink={0}>
        <Box flexGrow={1}>{typeof node === 'string' ? <Text color={c.main}>{node}</Text> : node}</Box>
        <Box width={3} flexShrink={0} hover={{ scope: GEAR_KEY, backgroundColor: input.rowBackground }}>
          {/* A Button that returns its promise: below 144 columns, the menu docks only for that.
              `inverse` is off, because Claude Code inverts a Button below the pointer. */}
          <Button key={GEAR_KEY} plain hover={{ scope: GEAR_KEY, inverse: false }} onPress={() => input.onGear()}>
            <Text color={c.muted} hover={{ scope: GEAR_KEY, color: c.main }}>
              {` ${GEAR} `}
            </Text>
          </Button>
        </Box>
      </Box>
    ),
  )
  // A blank row, the `═` rule and a blank row part the header from the
  // sections, fixed with the header outside the window (#130).
  const underHeader: [RenderElement, number][] =
    header.length > 0 && sections.length > 0 ? [[spacer(GAP), GAP], [ruleOf('═'), 1], [spacer(GAP), GAP]] : []
  // Padding takes 2 rows; a blank row parts the footer from the sections.
  const free =
    input.bodyRows -
    2 -
    header.length -
    underHeader.reduce((sum, [, rows]) => sum + rows, 0) -
    footer.length -
    1
  const { rows, maxScroll, bar } = scrollWindow(sections, Math.max(free, 0), input.scroll)

  const tree = (
    // One flat color on the root covers every body cell, padding included.
    <Box
      flexDirection="column"
      height={input.bodyRows}
      paddingLeft={2}
      paddingY={1}
      {...(input.background && { backgroundColor: input.background })}
    >
      {header}
      {underHeader.map(([node]) => node)}
      <Box flexShrink={0} {...(bar && { height: bar.rows })}>
        <Box flexDirection="column" width={width} flexShrink={0}>
          {rows}
        </Box>
        {bar && (
          // The last column of the body, in the right padding.
          <Box flexDirection="column" width={2} flexShrink={0} paddingLeft={1}>
            {Array.from({ length: bar.rows }, (_, index) => {
              const isThumb = index >= bar.top && index < bar.top + bar.size
              return (
                <Box height={1} flexShrink={0}>
                  <Text color={isThumb ? c.muted : c.faint}>{isThumb ? '┃' : '│'}</Text>
                </Box>
              )
            })}
          </Box>
        )}
      </Box>
      <Box flexGrow={1} />
      {footer}
    </Box>
  )
  return { tree, maxScroll }
}

// A scroll stop of the sections window: its nodes, one for each row or spacer,
// and their height in rows.
export type Stop<T> = { nodes: readonly T[]; height: number }

// The scroll bar: its `rows`, and the first row and the size of its thumb.
export type Bar = { rows: number; top: number; size: number }

// Slices `stops` to `free` rows from stop `offset`, summing their heights.
// `bar` is there only when the stops don't fit.
export function scrollWindow<T>(
  stops: readonly Stop<T>[],
  free: number,
  offset: number,
): { rows: T[]; maxScroll: number; bar?: Bar } {
  const heightFrom = (start: number) => stops.slice(start).reduce((sum, stop) => sum + stop.height, 0)
  const total = heightFrom(0)
  if (total <= free) return { rows: stops.flatMap((stop) => stop.nodes), maxScroll: 0 }
  if (free === 0) return { rows: [], maxScroll: 0 }
  // The last offset: the first whose rest fits.
  let maxScroll = stops.length - 1
  while (maxScroll > 1 && heightFrom(maxScroll - 1) <= free) maxScroll--
  const start = Math.min(Math.max(offset, 0), maxScroll)
  const rows: T[] = []
  let used = 0
  for (const stop of stops.slice(start)) {
    if (used + stop.height > free) break
    used += stop.height
    rows.push(...stop.nodes)
  }
  // In a very low window a title's stop can be too high: it then loses its spacer and rule.
  if (!rows.length) rows.push(...stops[start]!.nodes.slice(-free))
  const size = Math.max(1, Math.round((free * free) / total))
  const top = maxScroll ? Math.round(((free - size) * start) / maxScroll) : 0
  return { rows, maxScroll, bar: { rows: free, top, size } }
}
