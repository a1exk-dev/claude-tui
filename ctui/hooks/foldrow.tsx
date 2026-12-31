import type { ClientModule, JsonValue, RenderElement } from 'claude-code'

import { frameOf, glyphOf, type Motion } from './motion'
import type { SpinnerProps } from './spinner'

// One term at the right of a title, in `color`: a text, or a tally's mark, still
// or moving, and its count, if it has one.
export type TallyTerm = { text: string; color: string } | (({ glyph: string; color: string } | SpinnerProps) & { count?: number })

// `right` is the count or folded summary: a string, a `TallyTerm[]`, or a
// plugin's `RenderElement` tree, which crosses as plain data.
export type FoldRowProps = {
  title: string
  right: JsonValue
  short?: TallyTerm[] // in place of `right`'s terms where they don't fit
  main: string
  muted: string
  background: string // of the row below the pointer
  scope: string
}

// A section's title row right of its fold arrow: the bold `<title>:`, then the
// count or folded summary at the right. A left click anywhere on it posts to
// the hooks module, which folds the section at `ui.message`. The row joins the
// arrow's hover `scope`, so the pointer anywhere on either draws `background`
// under both. It draws under one key at rest and under the focus: a key swapped
// mid-click loses the click (#83). A module's tree holds no nested `Client`, so
// the row turns a tally's moving mark on its own frame clock, and only while
// it has one.
const FoldRow: ClientModule<FoldRowProps, Motion> = ({ title, right, short, main, muted, background, scope }, surface) => {
  surface.onPointer((e) => {
    if (e.type === 'down' && e.button === 'left') surface.post(null)
  })
  // ` <title>:`, a column, then the terms with gaps of `gap` cells.
  const widthOf = (terms: readonly TallyTerm[], gap: number) =>
    title.length +
    3 +
    terms.reduce((sum, term, index) => {
      const own = 'text' in term ? term.text.length : 1 + (term.count === undefined ? 0 : gap + `${term.count}`.length)
      return sum + own + (index ? gap : 0)
    }, 0)
  // `columns` is 0 before the first layout.
  const fits = (terms: readonly TallyTerm[], gap: number) => surface.columns === 0 || widthOf(terms, gap) <= surface.columns
  const full = Array.isArray(right) ? (right as TallyTerm[]) : undefined
  // Too wide for the row, each gap goes to 1, and then the short terms draw.
  const terms = full && short && !fits(full, 1) ? short : full
  const gap = terms && !fits(terms, 2) ? ' ' : '  '
  const frame = frameOf(surface, terms?.flatMap((term) => ('frames' in term ? [term.ms] : []))[0])
  const { Box, Text } = surface.elements
  return (
    // Fills the region, so the right side ends at the row's right edge.
    <Box width="100%" hover={{ scope, backgroundColor: background }}>
      <Text bold color={main} wrap="truncate-end">
        {' '}
        {title}:
      </Text>
      <Box flexGrow={1} justifyContent="flex-end" paddingLeft={1}>
        {terms ? (
          <Text color={main}>
            {terms.flatMap((term, index) => [
              ...(index ? [gap] : []),
              <Text color={term.color}>
                {'text' in term ? term.text : [glyphOf(surface, term, frame), ...(term.count === undefined ? [] : [gap, `${term.count}`])]}
              </Text>,
            ])}
          </Text>
        ) : typeof right === 'string' ? (
          <Text color={muted} wrap="truncate-end">
            {right}
          </Text>
        ) : (
          (right as RenderElement | null)
        )}
      </Box>
    </Box>
  )
}

export default FoldRow
