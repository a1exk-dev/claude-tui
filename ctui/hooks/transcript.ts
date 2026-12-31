import type { SessionMessage, ToolUseSummary } from 'claude-code'

import { plainText } from './shell-output'
import { hasToolRow, type ToolLine, toolLine } from './skin/tool'

// The messages of a subagent as the parts that its view draws.

export type TranscriptPart =
  | { type: 'prompt'; text: string }
  | { type: 'answer'; text: string }
  // `code` stands below the row: the first lines of a Bash output, or the diff of an edit.
  | { type: 'tool'; line: ToolLine; code?: { source: string; format?: 'diff'; path?: string } }

/** The newest parts, and whether older ones stay out. */
export type Transcript = { parts: TranscriptPart[]; isCut: boolean }

// Claude Code draws at most 100,000 characters in one drawing. Each part counts
// for some more than its text, so that many short parts also have a limit.
const MAX_CHARS = 60_000
const PART_CHARS = 100

const CODE_LINES = 10

// Blocks that Claude Code writes into the messages of a subagent for the model alone.
const ENGINE_BLOCKS = /<(task-notification|system-reminder)>[\s\S]*?<\/\1>/g

const GLYPH = '⚙' // of a tool that has no row of its own in the transcript

type Where = Parameters<typeof toolLine>[1]

function lineOf({ tool, input, result, text, isError }: ToolUseSummary, where: Where): ToolLine {
  const isRunning = result === undefined && text === undefined
  const call = { tool, input, isRunning, isErrored: isError === true, isInterrupted: false, output: isError ? (text ?? result) : result }
  if (hasToolRow(tool)) return toolLine(call, where)!
  const named = ['description', 'pattern', 'query', 'url', 'skill'].map((key) => input[key]).find((value) => typeof value === 'string')
  const failed = isError ? { summary: 'failed', tone: 'error' as const } : isRunning ? { summary: 'running' } : {}
  return { glyph: GLYPH, tool, subject: typeof named === 'string' ? named : '', ...failed }
}

type Hunk = { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }

function codeOf({ tool, input, result, text = '', isError }: ToolUseSummary): Extract<TranscriptPart, { type: 'tool' }>['code'] {
  if (tool === 'Bash') {
    const lines = plainText(text).trimEnd().split('\n')
    const source = lines.length > CODE_LINES ? [...lines.slice(0, CODE_LINES), '…'].join('\n') : lines.join('\n')
    return source ? { source } : undefined
  }
  const patch = (result as { structuredPatch?: Hunk[] } | undefined)?.structuredPatch
  if (isError || !Array.isArray(patch) || !patch.length) return undefined
  const source = patch
    .map(({ oldStart, oldLines, newStart, newLines, lines }) => [`@@ -${oldStart},${oldLines} +${newStart},${newLines} @@`, ...lines].join('\n'))
    .join('\n')
  return { source: plainText(source), format: 'diff', ...(typeof input.file_path === 'string' && { path: input.file_path }) }
}

const oneLine = (text: string) => plainText(text).replace(/\s*\n\s*/g, ' ')

function partsOf({ role, text, toolUses }: SessionMessage, where: Where): TranscriptPart[] {
  const shown = plainText(role === 'user' ? text.replace(ENGINE_BLOCKS, '') : text).trim()
  return [
    ...(shown ? [{ type: role === 'user' ? 'prompt' : 'answer', text: shown } as const] : []),
    ...toolUses.map((use): TranscriptPart => {
      const code = codeOf(use)
      const { summary, ...line } = lineOf(use, where)
      return {
        type: 'tool',
        line: { ...line, subject: oneLine(line.subject), ...(summary !== undefined && { summary: oneLine(summary) }) },
        ...(code && { code }),
      }
    }),
  ]
}

const sizeOf = (part: TranscriptPart) => PART_CHARS + (part.type === 'tool' ? part.line.subject.length + (part.code?.source.length ?? 0) : part.text.length)

export function transcriptOf(messages: readonly SessionMessage[], where: Where): Transcript {
  const parts: TranscriptPart[] = []
  let left = MAX_CHARS
  for (const message of messages.toReversed()) {
    for (const part of partsOf(message, where).toReversed()) {
      left -= sizeOf(part)
      if (left >= 0) parts.unshift(part)
      else {
        // One message can be longer than the limit: its start then shows.
        if (!parts.length && part.type !== 'tool') parts.push({ ...part, text: `${part.text.slice(0, MAX_CHARS)}…` })
        return { parts, isCut: true }
      }
    }
  }
  return { parts, isCut: false }
}
