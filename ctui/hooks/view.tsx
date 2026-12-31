import type { ElementTable, RenderElement, RenderNode } from 'claude-code'

import type { Colors } from '../plugins/colors'
import type { View } from '../types'
import { wrapped } from './cells'
import { endText, shellEnd, type ShellOutput } from './shell-output'
import { toolRow } from './skin/tool'
import type { Transcript, TranscriptPart } from './transcript'

// The body of a view: the pane with the output of a shell or the transcript of a
// subagent. It only reads. Its keys are those of Claude Code: the arrows and
// the page keys scroll, and `esc` closes the pane.

/** What ctui read for the open view. Without `output` and `transcript`, the first read did not end. */
export type Viewed = {
  id: string
  output?: ShellOutput
  size?: number // of the output file, in bytes
  from?: { offset: number; start: number } // where `output` starts: the offset of its read, and the index in that read
  isHeld: boolean // the person reads older rows, so the first row stays the same
  isStale?: boolean // the person came back to the last row, and no read came after that
  isSteady?: boolean // the last read found nothing new, or the subagent ended
  transcript?: Transcript
  isFailed?: boolean // the last read failed
}

export type ViewInput = {
  ui: ElementTable
  view: View
  viewed?: Viewed
  colors: Colors // the Sidebar's roles
  bodyColumns: number
  onClose: () => Promise<unknown>
}

const PADDING = 3
const HEAD_ROWS = 3 // of the command

export function viewBody({ ui, view, viewed, colors: c, bodyColumns, onClose }: ViewInput): RenderElement {
  const { Box, Text, Button } = ui
  const { state, isCut, body, problem } = view.kind === 'shell' ? shellParts(ui, view, viewed, c) : agentParts(ui, viewed, c)
  const head = view.kind === 'shell' ? view.label : `${view.type} · ${view.label}`
  const width = bodyColumns - 2 * PADDING
  const note = (text: string, color = c.muted) => (
    <Box flexShrink={0} marginBottom={1}>
      <Text color={color}>{text}</Text>
    </Box>
  )
  return (
    <Box flexDirection="column" paddingX={PADDING} paddingY={1}>
      <Box flexShrink={0} marginBottom={1} columnGap={2}>
        <Box flexGrow={1}>
          <Text color={c.main} bold wrap="truncate-end">
            {view.kind === 'shell' ? 'Shell output' : 'Subagent'}
          </Text>
        </Box>
        {state && <Text color={c.muted}>{state}</Text>}
        <Button key="view-esc" plain onPress={onClose}>
          <Text color={c.muted}>esc</Text>
        </Button>
      </Box>
      <Box flexDirection="column" flexShrink={0} marginBottom={1}>
        {wrapped(head, width)
          .slice(0, HEAD_ROWS)
          .map((row) => (
            <Text color={c.muted}>{row}</Text>
          ))}
      </Box>
      {isCut && note(`Earlier ${view.kind === 'shell' ? 'output' : 'messages'} omitted · showing recent ${view.kind === 'shell' ? 'output' : 'messages'}`)}
      {/* The only part that scrolls. */}
      <Box flexDirection="column" overflowY="scroll">
        {body}
      </Box>
      {problem && (
        <Box flexShrink={0} marginTop={1}>
          <Text color={c.error}>{problem}</Text>
        </Box>
      )}
    </Box>
  )
}

type Parts = { state?: string; isCut?: boolean; body: RenderNode[]; problem?: string }

function shellParts({ Text }: ElementTable, view: Extract<View, { kind: 'shell' }>, viewed: Viewed | undefined, c: Colors): Parts {
  const output = viewed?.output
  const ending = output?.ending
  const end = shellEnd(view.end, viewed?.isSteady ? ending?.end : undefined)
  const text = output && output.text + (end ? '' : (ending?.line ?? ''))
  const shown = text === undefined ? 'Loading output…' : text.trim() ? text : 'No captured output.'
  return {
    state: endText(end),
    isCut: output?.isCut ?? false,
    body: text === undefined && viewed?.isFailed ? [] : [<Text color={c.main}>{shown}</Text>],
    ...(viewed?.isFailed && { problem: 'Unable to read shell output. Retrying…' }),
  }
}

function agentParts(ui: ElementTable, viewed: Viewed | undefined, c: Colors): Parts {
  const { Text } = ui
  if (viewed?.isFailed && !viewed.transcript) return { body: [], problem: 'The messages of this subagent are not available.' }
  const transcript = viewed?.transcript
  if (!transcript?.parts.length) return { body: [<Text color={c.main}>{transcript ? 'No messages yet.' : 'Loading messages…'}</Text>] }
  return { isCut: transcript.isCut, body: transcript.parts.map((part, index) => partView(ui, part, index > 0, c)) }
}

function partView(ui: ElementTable, part: TranscriptPart, isSpaced: boolean, c: Colors): RenderElement {
  const { Box, Text, Markdown, Code } = ui
  const marginTop = isSpaced ? 1 : 0
  if (part.type === 'answer') {
    return (
      <Box marginTop={marginTop} paddingLeft={2}>
        <Markdown text={part.text} />
      </Box>
    )
  }
  if (part.type === 'prompt') {
    return (
      <Box marginTop={marginTop} paddingX={2} paddingY={1} backgroundColor="userMessageBackground">
        <Text color={c.main}>{part.text}</Text>
      </Box>
    )
  }
  return (
    <Box flexDirection="column" marginTop={marginTop}>
      {toolRow(ui, part.line)}
      {part.code && (
        <Box paddingLeft={4}>
          <Code {...part.code} />
        </Box>
      )}
    </Box>
  )
}
