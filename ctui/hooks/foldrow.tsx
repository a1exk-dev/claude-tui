import type { ClientModule, JsonValue, RenderElement } from 'claude-code'

import type { SpinnerProps } from './spinner'

// One term at the right of a title, in `color`: a text, or a tally's mark, still
// or moving, and its count.
export type TallyTerm = { text: string; color: string } | (({ glyph: string; color: string } | SpinnerProps) & { count: number })

// `right` is the count or folded summary: a string, a `TallyTerm[]`, or a
// plugin's `RenderElement` tree, which crosses as plain data.
export type FoldRowProps = {
  title: string
  right: JsonValue
  main: string
  muted: string
  background: string // of the row below the pointer
  scope: string
}

// The moving mark's frame, and what stops its timer while one runs.
type Motion = { frame: number; stop?: () => void }

// A section's title row right of its fold arrow: the bold `<title>:`, then the
// count or folded summary at the right. A left click anywhere on it posts to
// the hooks module, which folds the section at `ui.message`. The row joins the
// arrow's hover `scope`, so the pointer anywhere on either draws `background`
// under both. It draws under one key at rest and under the focus: a key swapped
// mid-click loses the click (#83). A module's tree holds no nested `Client`, so
// the row turns a tally's moving mark on its own frame clock, and only while
// it has one.
const FoldRow: ClientModule<FoldRowProps, Motion> = ({ title, right, main, muted, background, scope }, surface) => {
  surface.onPointer((e) => {
    if (e.type === 'down' && e.button === 'left') surface.post(null)
  })
  const terms = Array.isArray(right) ? (right as TallyTerm[]) : undefined
  const moving = terms?.find((term) => 'frames' in term)
  const { frame, stop }: Motion = surface.state ?? { frame: 0 }
  if (moving && !surface.isMotionReduced && !stop) {
    const next = () => surface.setState({ ...surface.state, frame: (surface.state?.frame ?? 0) + 1 })
    surface.setState({ frame: 0, stop: surface.every(moving.ms, next) })
  } else if (stop && (!moving || surface.isMotionReduced)) {
    stop()
    surface.setState({ frame: 0 })
  }
  const glyphOf = (term: Exclude<TallyTerm, { text: string }>) =>
    'glyph' in term ? term.glyph : surface.isMotionReduced ? term.still : term.frames[frame % term.frames.length]
  const widthOf = (term: TallyTerm) => ('text' in term ? term.text.length : 3 + `${term.count}`.length)
  // ` <title>:`, a column, then the terms with gaps of 2. Too wide for the
  // row, each gap goes to 1. `columns` is 0 before the first layout.
  const wide = title.length + 3 + (terms ?? []).reduce((sum, term) => sum + 2 + widthOf(term), -2)
  const gap = surface.columns > 0 && wide > surface.columns ? ' ' : '  '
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
                {'text' in term ? term.text : [glyphOf(term), gap, `${term.count}`]}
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
