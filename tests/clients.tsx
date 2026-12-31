import type { ClientSurface, ElementTable, JsonValue } from 'claude-code'

import FoldRow, { type FoldRowProps } from '../hooks/foldrow'
import type { SectionDraw } from '../hooks/list'
import Press from '../hooks/press'
import Row from '../hooks/row'
import type { SidebarInput } from '../hooks/sidebar'
import Spinner from '../hooks/spinner'
import { colors } from '../plugins/colors'

// A test plugin loads no surface module, so each Sidebar `Client` draws as
// the tree its module draws at rest: `press.tsx`, `foldrow.tsx`,
// `row.tsx` or `spinner.tsx` on its first frame. `columns` is the
// width a module measures: 0, as before the first layout.
export function clientsAsTrees(table: ElementTable, columns = 0): SidebarInput['ui'] {
  if (!('Client' in table)) throw new Error('the Sidebar draws on the terminal')
  const { Client: _, ...ui } = table
  const surface = <S,>() =>
    ({
      elements: ui,
      state: undefined,
      setState: () => {},
      columns,
      rows: 0,
      every: () => () => {},
      onPointer: () => () => {},
      onKey: () => () => {},
      post: () => {},
    }) as unknown as ClientSurface<S>
  return {
    ...ui,
    press: (_key, props) => Press(props, surface()),
    foldRow: (_key, _width, props) => FoldRow(props, surface()),
    row: (_key, _width, props) => Row(props, surface()),
    sweep: (_key, props) => Spinner(props, surface()),
  }
}

// What `drawSection` draws a section's rows with, `width` cells wide.
export const drawOf = (ui: SidebarInput['ui'], width: number, open: readonly string[] = []): SectionDraw => ({
  ui,
  section: 'test',
  width,
  colors: colors(),
  rowBackground: 'userMessageBackgroundHover',
  open,
  onOpen: async () => undefined,
})

// A folded section's title row with `right` at its right, as `sidebar.tsx`
// draws a summary. Its second Text is the summary.
export const titleRow = (ui: SidebarInput['ui'], right: unknown, short?: FoldRowProps['short']) => {
  const props: FoldRowProps = { title: 'T', right: (right ?? null) as JsonValue, ...(short && { short }), main: 'text', muted: 'inactive', background: 'userMessageBackgroundHover', scope: 't' }
  return ui.foldRow('t', 36, props)
}
