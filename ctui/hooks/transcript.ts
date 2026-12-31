import type { SessionMessage, ToolUseSummary } from 'claude-code'

import { plainText } from './shell-output'
import { hasToolRow, type ToolLine, toolLine } from './skin/tool'

// The messages of a subagent as the parts that its view draws.

export type TranscriptPart =
  | { type: 'prompt'; text: string }
  | { type: 'answer'; text: string }
  // `code` stands below the row: the first lines of a Bash output, or the diff of an edit.
  | { type: 'tool'; line: ToolLine; code?: { source: string; format?: 'diff'; path?: string } }

/** The place of a part: the index of its message, and its index in that message. */
type Place = { message: number; part: number }

/** The newest parts, and whether older ones stay out. `start` is the place of the first part. */
export type Transcript = { parts: TranscriptPart[]; isCut: boolean; start: Place }

// Claude Code draws at most 100,000 characters in one drawing. Each part counts
// for some more than its text, so that many short parts also have a limit.
const MAX_CHARS = 60_000
const HELD_CHARS = 90_000 // while the person reads older messages, so that new ones have room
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

const cut = (part: TranscriptPart): TranscriptPart =>
  part.type !== 'tool' && sizeOf(part) > MAX_CHARS ? { ...part, text: `${part.text.slice(0, MAX_CHARS)}…` } : part

/** The newest parts, or with `held`, the parts from its first one on. */
export function transcriptOf(messages: readonly SessionMessage[], where: Where, held?: Transcript): Transcript {
  // A compaction can leave fewer messages.
  if (held && held.start.message < messages.length) return { ...held, parts: partsFrom(messages, where, held.start) }
  const parts: TranscriptPart[] = []
  let first = { message: 0, part: 0 }
  let left = MAX_CHARS
  for (let message = messages.length - 1; message >= 0; message--) {
    const own = partsOf(messages[message]!, where)
    for (let part = own.length - 1; part >= 0; part--) {
      left -= sizeOf(own[part]!)
      if (left < 0) {
        // One message can be longer than the limit: its start then shows.
        if (!parts.length && own[part]!.type !== 'tool') return { parts: [cut(own[part]!)], isCut: true, start: { message, part } }
        return { parts, isCut: true, start: first }
      }
      parts.unshift(own[part]!)
      first = { message, part }
    }
  }
  return { parts, isCut: false, start: first }
}

function partsFrom(messages: readonly SessionMessage[], where: Where, start: Place): TranscriptPart[] {
  const parts: TranscriptPart[] = []
  let left = HELD_CHARS
  for (const part of messages.slice(start.message).flatMap((message) => partsOf(message, where)).slice(start.part)) {
    const shown = cut(part)
    left -= sizeOf(shown)
    if (left < 0) break
    parts.push(shown)
  }
  return parts
}
