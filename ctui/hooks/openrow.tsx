import type { RenderElement } from 'claude-code'

import type { BodyRow, SectionDraw } from './list'
import type { RowProps, TextRun } from './row'

// A row whose click opens a view. It is a Button, because Claude Code does not
// count a click on a `Client` as the person's: below 144 columns no pane opens
// then. A Button holds no `Client`, so a moving mark stands beside it.

const WIDE = /\p{Emoji_Presentation}|[\u1100-\u115F\u2E80-\u303E\u3041-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6\u{20000}-\u{3FFFF}]/u
const ZERO = /[\p{Mn}\p{Me}\u200B-\u200D\uFE00-\uFE0F]/u
const cellsOf = (char: string) => (ZERO.test(char) ? 0 : WIDE.test(char) ? 2 : 1)
const widthOf = (text: string) => [...text].reduce((sum, char) => sum + cellsOf(char), 0)

// `text` in `width` cells at most, cut with `…`.
function cutTo(text: string, width: number): string {
  if (widthOf(text) <= width) return text
  let used = 1
  let cut = ''
  for (const char of text) {
    used += cellsOf(char)
    if (used > width) break
    cut += char
  }
  return width > 0 ? `${cut.trimEnd()}…` : ''
}

const GAP = '  ' // after a mark, and between two details

type OpenRow = Pick<RowProps, 'lead' | 'mark'> & { name: TextRun; detail?: TextRun[]; under?: TextRun }

// The row, and the one under it, which opens the same view and lights up with it.
export function openRows(draw: SectionDraw, list: string, id: string, { lead, mark, name, detail = [], under }: OpenRow): BodyRow[] {
  const { ui, section, width, rowBackground } = draw
  const { Box, Text, Button } = ui
  const key = `view-${section}/${list}/${id}`
  const isMoving = mark !== undefined && 'frames' in mark
  const run = ({ text, color }: TextRun) => <Text color={color}>{text}</Text>
  const row = (buttonKey: string, before: RenderElement[], cells: number, runs: TextRun[]): BodyRow => ({
    node: (
      <Box width={width} height={1} hover={{ scope: key, backgroundColor: rowBackground }}>
        {before}
        <Box width={width - cells} height={1} flexShrink={0}>
          <Button key={buttonKey} plain onPress={() => draw.onOpen(id)}>
            {runs.map(run)}
          </Button>
        </Box>
      </Box>
    ),
  })
  const before = [
    ...(lead ? [run(lead)] : []),
    ...(isMoving ? [ui.sweep(`mark-${key}`, mark)] : []),
  ]
  const beforeCells = (lead ? widthOf(lead.text) : 0) + (isMoving ? 1 : 0)
  // The spaces fill the row, so that a click on each of its cells opens the view.
  const markRuns: TextRun[] = !mark ? [] : isMoving ? [{ text: GAP, color: name.color }] : [{ text: `${mark.glyph}${GAP}`, color: mark.color }]
  const right = detail.flatMap((held, index) => (index ? [{ text: GAP, color: held.color }, held] : [held]))
  const rightCells = right.reduce((sum, { text }) => sum + widthOf(text), 0)
  const free = width - beforeCells - (mark ? 1 + GAP.length - (isMoving ? 1 : 0) : 0)
  const shown = cutTo(name.text, free - (rightCells ? rightCells + 1 : 0))
  const fill = ' '.repeat(Math.max(0, free - rightCells - widthOf(shown)))
  const main = row(key, before, beforeCells, [...markRuns, { text: `${shown}${fill}`, color: name.color }, ...right])
  if (!under) return [main]
  const indent = mark ? 1 + GAP.length : 0
  const reason = cutTo(under.text, width - indent)
  return [main, row(`${key}/under`, [], 0, [{ text: ' '.repeat(indent) + reason + ' '.repeat(Math.max(0, width - indent - widthOf(reason))), color: under.color }])]
}
