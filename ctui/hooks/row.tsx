import type { ClientModule } from 'claude-code'

import { frameOf, glyphOf, type Motion } from './motion'
import type { SpinnerProps } from './spinner'

export type TextRun = { text: string; color: string }

/** `background` is that of the row below the pointer: only a row with a click has one. */
export type RowProps = {
  lead?: TextRun // before the mark, in front of a nested row
  mark?: { glyph: string; color: string } | SpinnerProps
  name: TextRun[]
  detail: TextRun[]
  detailGap?: number // the columns between two details, 2 by default
  background?: string
}

const GAP = '  ' // after a mark

// A row of a list: its lead, its mark, still or moving, its name, which gets shorter in a
// narrow row, and its details at the right. A left click on any cell of a row
// with a click posts to the hooks module, which answers it at `ui.message`.
const Row: ClientModule<RowProps, Motion> = ({ lead, mark, name, detail, detailGap = 2, background }, surface) => {
  surface.onPointer((e) => {
    if (background && e.type === 'down' && e.button === 'left') surface.post(null)
  })
  const frame = frameOf(surface, mark && 'frames' in mark ? mark.ms : undefined)
  const { Box, Text } = surface.elements
  const run = ({ text, color }: TextRun) => <Text color={color}>{text}</Text>
  return (
    <Box key="row" width="100%" columnGap={1} {...(background && { hover: { backgroundColor: background } })}>
      <Box flexGrow={1} flexShrink={1} minWidth={0}>
        <Text wrap="truncate-end">
          {lead && run(lead)}
          {mark && [run({ text: glyphOf(surface, mark, frame), color: mark.color }), GAP]}
          {name.map(run)}
        </Text>
      </Box>
      {detail.length > 0 && (
        <Box flexShrink={0} columnGap={detailGap}>
          {detail.map(run)}
        </Box>
      )}
    </Box>
  )
}

export default Row
