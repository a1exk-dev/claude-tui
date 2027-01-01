import type { SessionMessage, ToolUseSummary } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { transcriptOf } from '../hooks/transcript'

const WHERE = { cwd: '/srv/x', home: '/home/me' }
const use = (tool: string, input: Record<string, unknown>, fields: Partial<ToolUseSummary> = {}): ToolUseSummary => ({ tool_use_id: 'toolu_1', tool, input, ...fields })
const said = (role: 'user' | 'assistant', text: string, toolUses: ToolUseSummary[] = []): SessionMessage => ({ role, text, toolUses })
const partsOf = (...messages: SessionMessage[]) => transcriptOf(messages, WHERE).parts
const bash = (output: string) => use('Bash', { command: 'ls' }, { text: output, result: { stdout: output, stderr: '' } })
const twelve = Array.from({ length: 12 }, (_, n) => `${n}`)

test('the prompt, the answers and the calls stand in the sequence of the messages', () => {
  const parts = partsOf(said('user', 'List.'), said('assistant', 'I look.', [bash('a\nb\n')]), said('user', ''), said('assistant', 'Two files.'))
  expect(parts).toEqual([
    { type: 'prompt', text: 'List.' },
    { type: 'answer', text: 'I look.' },
    { type: 'tool', line: { glyph: '$', tool: 'Bash', subject: 'ls', summary: '2 lines' }, code: { source: 'a\nb' } },
    { type: 'answer', text: 'Two files.' },
  ])
})

const PATCH = [{ oldStart: 3, oldLines: 2, newStart: 3, newLines: 2, lines: [' one', '-two', '+2'] }]
for (const { name, call, expected } of [
  { name: 'a long Bash output has 10 lines', call: bash(`\u001b[31m${twelve.join('\n')}\u001b[0m`), expected: { line: { summary: '12 lines' }, code: { source: [...twelve.slice(0, 10), '…'].join('\n') } } },
  {
    name: 'an edit has its diff',
    call: use('Edit', { file_path: '/srv/x/a.ts' }, { text: 'ok', result: { structuredPatch: PATCH } }),
    expected: { line: { tool: 'Edit', subject: 'a.ts', summary: '+1 -1' }, code: { source: '@@ -3,2 +3,2 @@\n one\n-two\n+2', format: 'diff', path: '/srv/x/a.ts' } },
  },
  { name: 'a call that runs', call: use('Read', { file_path: '/srv/x/a.ts' }), expected: { line: { subject: 'a.ts', summary: 'running' } } },
  { name: 'a failed call', call: use('Read', { file_path: '/srv/x/a.ts' }, { text: 'No such file.\nx', isError: true }), expected: { line: { summary: 'No such file.', tone: 'error' } } },
  { name: 'a tool with no row of its own', call: use('Grep', { pattern: 'a\nb' }, { text: 'x' }), expected: { line: { glyph: '⚙', tool: 'Grep', subject: 'a b' } } },
  { name: 'a failed call of such a tool', call: use('Grep', {}, { text: 'x', isError: true }), expected: { line: { tool: 'Grep', subject: '', summary: 'failed', tone: 'error' } } },
] satisfies { name: string; call: ToolUseSummary; expected: object }[]) {
  test(name, () => {
    expect(partsOf(said('assistant', '', [call]))).toMatchObject([{ type: 'tool', ...expected }])
  })
}

test('the blocks that Claude Code writes for the model do not show', () => {
  const notice = '<task-notification>\n<task-id>b1</task-id>\n</task-notification>'
  expect(partsOf(said('user', notice), said('user', `<system-reminder>x</system-reminder>\nGo on.`))).toEqual([{ type: 'prompt', text: 'Go on.' }])
})

test('a held transcript keeps its first part, and new parts come below it up to a limit', () => {
  const messages = Array.from({ length: 4 }, (_, n) => said('assistant', `${n}`.repeat(25_000)))
  const held = transcriptOf(messages, WHERE)
  const initials = ({ parts }: typeof held) => parts.map((part) => part.type === 'answer' && part.text[0])
  expect(initials(held)).toEqual(['2', '3'])
  messages.push(said('assistant', '4'.repeat(25_000)), said('assistant', '5'.repeat(25_000)))
  const grown = transcriptOf(messages, WHERE, held)
  expect(initials(grown)).toEqual(['2', '3', '4'])
  expect(grown.isCut).toBe(true)
  // A compaction removed the first part.
  expect(initials(transcriptOf(messages.slice(4), WHERE, held))).toEqual(['4', '5'])
})

test('a long transcript keeps its newest parts, below the 100,000 characters of one drawing', () => {
  const messages = Array.from({ length: 5 }, (_, n) => said('assistant', `${n}`.repeat(20_000)))
  const { parts, isCut } = transcriptOf(messages, WHERE)
  expect(isCut).toBe(true)
  expect(parts.map((part) => part.type === 'answer' && part.text[0])).toEqual(['3', '4'])
  const long = transcriptOf([said('assistant', 'x'.repeat(200_000))], WHERE)
  expect(long).toEqual({ parts: [{ type: 'answer', text: `${'x'.repeat(60_000)}…` }], isCut: true, start: { message: 0, part: 0 } })
  const short = transcriptOf(Array.from({ length: 2000 }, () => said('assistant', 'x')), WHERE)
  expect(short.parts).toHaveLength(594)
})
