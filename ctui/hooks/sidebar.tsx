import type { JsonValue, RenderElement, RenderNode } from 'claude-code'

import type { Colors } from '../plugins/colors'
import type { SidebarData, SidebarId, SidebarPlugin, SidebarUi } from '../plugins/plugin'
import type { Config } from './config'

export const CAP = 4
// Space under an expanded section's title, and after an expanded section
// before the rule, in whole rows: Claude Code cuts layout down to whole
// cells (#120).
const GAP = 1
// A section's fold arrow, one cell wide. `\uFE0E` asks for the text
// presentation, so no font draws `▶` as an emoji.
const EXPANDED = '▼'
const FOLDED = '▶\uFE0E'
const GEAR = '\uf013' // nf-fa-gear
const GEAR_KEY = 'gear'

export type SidebarInput = {
  ui: SidebarUi
  bodyRows: number // the Pane's `scroll.bodyRows`
  bodyColumns: number // the Pane's `bodyColumns`
  plugins: readonly SidebarPlugin[] // enabled, in registry order
  data: SidebarData
  config: Config
  colors: Colors
  background?: string // a selected Theme's glass; none under `inherit`
  rowBackground: string // of a row with a click, below the pointer
  folded: Record<string, boolean> // per section; unset is expanded
  expanded: Record<string, boolean>
  scroll: number
  focused: boolean // the Pane's `isFocused`
  onControl: (control: Control) => void
  onGear: () => Promise<unknown> // opens the `/ctui` menu
}

// A Sidebar control's key: `fold-<id>` or `more-<id>`. A section's title
// row, `foldrow-<id>`, folds it as its `fold-<id>` arrow does.
export type Control = { kind: 'fold' | 'more'; id: SidebarId }
export const controlKey = ({ kind, id }: Control) => `${kind}-${id}`
export const foldRowKey = (id: SidebarId) => `foldrow-${id}`

// The Sidebar body (MEMORY.md "The Sidebar adapts to the dock's engine
// chrome"): git header, the sections window, flexible space, versions footer
// and gear on the last row. `maxScroll` is the window's last offset, 0 when it fits.
export function sidebar(input: SidebarInput): { tree: RenderElement; maxScroll: number } {
  const { ui, plugins, data, config, colors: c } = input
  // Padding takes 2 columns each side; section rows indent 2 more.
  const width = input.bodyColumns - 4
  const { Box, Text, Button } = ui
  // A fold arrow or a list toggle. At rest a muted `Client`, whose click
  // `register.tsx` answers at `ui.message`. A Client is outside the focus
  // ring, so while the Pane holds the focus it is a dim Button instead.
  // Both light main; a fold arrow does so with its title row's hover `scope`.
  const control = (key: Control, label: string) => {
    const row = key.kind === 'fold' ? { scope: foldRowKey(key.id), background: input.rowBackground } : undefined
    return input.focused ? (
      <Button
        key={controlKey(key)}
        plain
        dimColor
        label={label}
        {...(row && { hover: { scope: row.scope, color: c.main, backgroundColor: row.background, dimColor: false } })}
        onPress={() => input.onControl(key)}
      />
    ) : (
      ui.press(controlKey(key), { label, color: c.muted, hover: c.main, ...(row && { row }) })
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
  // An empty Box: the root's paint covers it.
  const spacer = (height: number) => <Box height={height} flexShrink={0} />
  const rowsOf = (slot: SidebarPlugin['slot'], columns: number) =>
    plugins.filter((p) => p.slot === slot).flatMap((p) => p.view(data, ui, config[p.id], columns, c))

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
  for (const plugin of plugins.filter((p) => p.slot === 'section')) {
    const cfg = config[plugin.id]
    const folded = input.folded[plugin.id] ?? false
    // The views draw here, so a section that throws stops only itself.
    let right: ReturnType<NonNullable<SidebarPlugin['summary']>> | null = null
    let body: readonly RenderNode[] = []
    let failure: string | undefined
    try {
      right = (folded ? plugin.summary : plugin.count)?.(data, ui, cfg, width, c) ?? null
      if (!folded) body = plugin.view(data, ui, cfg, width - 2, c)
    } catch (error) {
      failure = `Error: ${error instanceof Error ? error.message : String(error)}`
      right = folded ? 'Error' : null
    }
    // The title and the count or summary are one Client, under the same key
    // in both focus modes; a click anywhere on it folds the section. Its
    // `width` leaves the arrow's cell: `flexGrow` alone laid the region out a
    // cell too wide, into the right padding (checked on 2.1.292).
    const key = foldRowKey(plugin.id)
    const title = (
      <Box height={1} flexShrink={0} hover={{ scope: key, backgroundColor: input.rowBackground }}>
        {control({ kind: 'fold', id: plugin.id }, folded ? FOLDED : EXPANDED)}
        {ui.foldRow(key, width - 1, {
          title: plugin.title,
          // A plugin's tree or tally crosses to the surface module as plain data.
          right: right as JsonValue,
          main: c.main,
          muted: c.muted,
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
        ...wrapped(failure, width - 2).map((text) =>
          line(
            <Text color={c.muted} wrap="truncate-end">
              {text}
            </Text>,
            2,
          ),
        ),
      )
      continue
    }
    const expanded = input.expanded[plugin.id] ?? false
    const cap = plugin.cap ?? CAP
    const capped = plugin.list && body.length > cap
    sections.push(...(capped && !expanded ? body.slice(0, cap) : body).map((node) => line(node, 2)))
    if (capped) {
      const label = expanded ? '▾ show less' : `▸ ${body.length - cap} more`
      sections.push(line(control({ kind: 'more', id: plugin.id }, label), 2))
    }
  }

  if (previous === 'expanded') sections.push({ nodes: [spacer(GAP)], height: GAP })

  const header = rowsOf('header', width).map((node) => row(node))
  // The versions leave the gear's cell and a column before it on each row.
  const versions = rowsOf('footer', width - 2)
  const footer = (versions.length ? versions : ['']).map((node, index, { length }) =>
    index < length - 1 ? (
      row(node)
    ) : (
      <Box height={1} width={width} flexShrink={0} columnGap={1}>
        <Box flexGrow={1}>{typeof node === 'string' ? <Text color={c.main}>{node}</Text> : node}</Box>
        <Box width={1} flexShrink={0} hover={{ scope: GEAR_KEY, backgroundColor: input.rowBackground }}>
          {/* A Button that returns its promise: below 144 columns, the menu docks only for that. */}
          <Button key={GEAR_KEY} plain onPress={() => input.onGear()}>
            <Text color={c.muted} hover={{ scope: GEAR_KEY, color: c.main }}>
              {GEAR}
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

// `text` on one line, broken into rows of `width` between words, or inside a
// word longer than a row.
const wrapped = (text: string, width: number): string[] =>
  text.replace(/\s+/g, ' ').trim().match(new RegExp(`\\S.{0,${width - 1}}(?=\\s|$)|\\S{1,${width}}`, 'gu')) ?? []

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
