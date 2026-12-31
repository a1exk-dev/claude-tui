import type { ShellEnd } from '../types'
import { reachedTimeLimit, type TaskNotification } from './tasks'

// The output of a background shell, as its view shows it.

const KEPT_BYTES = 64 * 1024
// The longest escape sequence that ctui finds. A link can have a long URL.
const SEQUENCE_LENGTH = 4096
/** A read also takes the text before the kept text, which tells whether the limit cuts an escape sequence. */
export const READ_BYTES = KEPT_BYTES + SEQUENCE_LENGTH

/**
 * `ending` is the line that Claude Code adds at the end of a shell, and what it
 * says. A command can print the same line, so it is the end only of a file that
 * does not grow.
 */
export type ShellOutput = { text: string; isCut: boolean; ending?: { line: string; end: ShellEnd } }

// A sequence with a text, as a link, then one with numbers, as a color, then the short ones.
const SEQUENCES = new RegExp(
  ['\\u001B\\][^\\u0007\\u001B\\u009C]*(?:\\u0007|\\u001B\\\\|\\u009C)', '(?:\\u001B\\[|\\u009B)[0-?]*[ -/]*[@-~]', '\\u001B[ -/]*[0-~]'].join('|'),
  'g',
)
// Claude Code draws no control character but these two: a tab and a line break.
const CONTROLS = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g

export const plainText = (text: string) => text.replace(SEQUENCES, '').replace(/\r\n?/g, '\n').replace(CONTROLS, '')

// Where the last KEPT_BYTES of `text` start, at a whole character. The engine
// has no `Buffer`, so this counts the bytes of UTF-8.
function keptStart(text: string): number {
  let bytes = 0
  let start = text.length
  while (start > 0) {
    const code = text.charCodeAt(start - 1)
    const isPair = code >= 0xdc00 && code <= 0xdfff && start > 1
    bytes += isPair ? 4 : code < 0x80 ? 1 : code < 0x800 ? 2 : 3
    if (bytes > KEPT_BYTES) return start
    start -= isPair ? 2 : 1
  }
  return 0
}

// The end of the escape sequence that `index` cuts, or `index` when it cuts none.
function afterCutSequence(text: string, index: number): number {
  const from = Math.max(0, index - SEQUENCE_LENGTH)
  for (const match of text.slice(from, index + SEQUENCE_LENGTH).matchAll(SEQUENCES)) {
    const start = from + match.index
    const end = start + match[0].length
    if (start >= index) return index
    if (end > index) return end
  }
  return index
}

const ENDING = /(?:^|\n)\[(?:exited with code (\d+|unknown)|(killed))\]\n*$/

/** `raw` is the end of the output file, or all of it. `isTail`: the file has text before it. */
export function outputOf(raw: string, isTail: boolean): ShellOutput {
  const start = keptStart(raw)
  const text = plainText(start > 0 ? raw.slice(afterCutSequence(raw, start)) : raw)
  const isCut = isTail || start > 0
  const match = ENDING.exec(text)
  if (!match) return { text, isCut }
  const [line, code, killed] = match
  const end: ShellEnd = killed ? { state: 'killed' } : { state: 'exited', ...(code !== 'unknown' && { code: Number(code) }) }
  return { text: text.slice(0, match.index), isCut, ending: { line, end } }
}

/** The end that a notification tells. For a time limit, Claude Code also says `killed`: only the summary has the cause. */
export function endOfNote(note: TaskNotification): ShellEnd {
  const { status, exitCode } = note
  if (status === 'completed' || status === 'failed') return { state: 'exited', ...(exitCode !== undefined && { code: exitCode }) }
  return { state: reachedTimeLimit(note) ? 'timeout' : 'killed' }
}

/** The end of a shell from its notification and from its file. The notification wins, but it can lack the exit code. */
export const shellEnd = (told: ShellEnd | undefined, inFile: ShellEnd | undefined): ShellEnd | undefined =>
  told?.state === 'exited' && told.code === undefined && inFile?.state === 'exited' ? inFile : (told ?? inFile)

export function endText(end: ShellEnd | undefined): string {
  if (!end) return 'Running'
  if (end.state !== 'exited') return end.state === 'timeout' ? 'Timed out' : 'Killed'
  return end.code === undefined ? 'Exited' : `Exited · code ${end.code}`
}
