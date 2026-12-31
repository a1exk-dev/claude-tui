import type { ClientSurface, ElementTable, JsonValue } from 'claude-code'

import FoldRow, { type FoldRowProps } from '../hooks/foldrow'
import Press from '../hooks/press'
import type { SidebarInput } from '../hooks/sidebar'
import Spinner from '../hooks/spinner'

// A test plugin loads no surface module, so each Sidebar `Client` draws as
// the tree its module draws at rest: `press.tsx`, `foldrow.tsx` or
// `spinner.tsx` on its first frame.
export function clientsAsTrees(table: ElementTable): SidebarInput['ui'] {
  if (!('Client' in table)) throw new Error('the Sidebar draws on the terminal')
  const { Client: _, ...ui } = table
  const surface = <S,>() =>
    ({
      elements: ui,
      state: undefined,
      setState: () => {},
      columns: 0,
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
    sweep: (_key, props) => Spinner(props, surface()),
  }
}

// A folded section's title row with `right` at its right, as `sidebar.tsx`
// draws a summary. Its second Text is the summary.
export const titleRow = (ui: SidebarInput['ui'], right: unknown) => {
  const props: FoldRowProps = { title: 'T', right: (right ?? null) as JsonValue, main: 'text', muted: 'inactive', background: 'userMessageBackgroundHover', scope: 't' }
  return ui.foldRow('t', 36, props)
}
