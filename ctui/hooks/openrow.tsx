import type { RenderElement } from 'claude-code'

import { cellsOf, cutTo } from './cells'
import { type BodyRow, partOf, type SectionDraw } from './list'
import type { RowProps, TextRun } from './row'

// A row whose click opens a view, or goes to the author of the section. It is a Button, because Claude Code does not
// count a click on a `Client` as the person's: below 144 columns no pane opens
// then. A Button holds no `Client`, so a moving mark stands beside it.

const GAP = '  ' // after a mark, and between two details

type OpenRow = Pick<RowProps, 'lead' | 'mark'> & { name: TextRun; detail?: TextRun[]; under?: TextRun; onPress: () => Promise<unknown> }

/** The row, and the one under it, which does the same and lights up with it. */
export function openRows(draw: SectionDraw, list: string, id: string, { lead, mark, name, detail = [], under, onPress }: OpenRow): BodyRow[] {
  const { ui, section, width, rowBackground } = draw
  const { Box, Text, Button } = ui
  const key = `view-${section}/${partOf(list)}/${id}`
  const isMoving = mark !== undefined && 'frames' in mark
  const run = ({ text, color }: TextRun) => <Text color={color}>{text}</Text>
  const row = (buttonKey: string, before: RenderElement[], cells: number, runs: TextRun[]): BodyRow => ({
    node: (
      <Box width={width} height={1} hover={{ scope: key, backgroundColor: rowBackground }}>
        {before}
        <Box width={width - cells} height={1} flexShrink={0}>
          {/* Claude Code inverts a Button below the pointer, and each run then has its own background. */}
          <Button key={buttonKey} plain hover={{ scope: key, inverse: false }} onPress={onPress}>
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
  const beforeCells = (lead ? cellsOf(lead.text) : 0) + (isMoving ? 1 : 0)
  // The spaces fill the row, so that a click on each of its cells opens the view.
  const markRuns: TextRun[] = !mark ? [] : isMoving ? [{ text: GAP, color: name.color }] : [{ text: `${mark.glyph}${GAP}`, color: mark.color }]
  const right = detail.flatMap((held, index) => (index ? [{ text: GAP, color: held.color }, held] : [held]))
  const rightCells = right.reduce((sum, { text }) => sum + cellsOf(text), 0)
  const free = width - beforeCells - cellsOf(markRuns.map(({ text }) => text).join(''))
  const shown = cutTo(name.text, free - (rightCells ? rightCells + 1 : 0))
  const fill = ' '.repeat(Math.max(0, free - rightCells - cellsOf(shown)))
  const main = row(key, before, beforeCells, [...markRuns, { text: `${shown}${fill}`, color: name.color }, ...right])
  if (!under) return [main]
  const indent = mark ? 1 + GAP.length : 0
  const reason = cutTo(under.text, width - indent)
  return [main, row(`${key}/under`, [], 0, [{ text: ' '.repeat(indent) + reason + ' '.repeat(Math.max(0, width - indent - cellsOf(reason))), color: under.color }])]
}
