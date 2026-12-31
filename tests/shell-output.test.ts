import { expect, test } from 'claude-code/testing'

import { endOfNote, endText, outputOf, shellEnd } from '../hooks/shell-output'

// The output of a shell as its view shows it. Claude Code ends the file with a
// line such as `[exited with code 3]`.

const KEPT = 64 * 1024
const RED = '\u001b[31m'

for (const { name, raw, isTail, expected } of [
  { name: 'a short output stays whole', raw: 'one\ntwo\n', expected: { text: 'one\ntwo\n', isCut: false } },
  { name: 'escape sequences and other control characters go away', raw: `${RED}one\u001b[0m\u0007\r\ntwo\rthree\tfour`, expected: { text: 'one\ntwo\nthree\tfour', isCut: false } },
  { name: 'only the last 64 KiB stay', raw: `a${'b'.repeat(KEPT)}`, expected: { text: 'b'.repeat(KEPT), isCut: true } },
  { name: 'the limit counts bytes and cuts no character', raw: `é${'é'.repeat(KEPT / 2 - 1)}x`, expected: { text: `${'é'.repeat(KEPT / 2 - 1)}x`, isCut: true } },
  { name: 'an emoji at the limit goes whole', raw: `😀${'b'.repeat(KEPT - 2)}`, expected: { text: 'b'.repeat(KEPT - 2), isCut: true } },
  { name: 'an escape sequence that the limit cuts does not show', raw: `x${RED}${'b'.repeat(KEPT - 2)}`, expected: { text: 'b'.repeat(KEPT - 2), isCut: true } },
  { name: 'a link that the limit cuts does not show', raw: `\u001b]8;;https://example.com/a\u0007${'b'.repeat(KEPT - 5)}`, expected: { text: 'b'.repeat(KEPT - 5), isCut: true } },
  { name: 'the end of a longer file is cut also when it is short', raw: 'two', isTail: true, expected: { text: 'two', isCut: true } },
  { name: 'the end line gives the exit code', raw: 'one\n[exited with code 3]\n', expected: { text: 'one', isCut: false, ending: { line: '\n[exited with code 3]\n', end: { state: 'exited', code: 3 } } } },
  { name: 'an end line with no code', raw: '[exited with code unknown]\n', expected: { text: '', isCut: false, ending: { line: '[exited with code unknown]\n', end: { state: 'exited' } } } },
  { name: 'the end line of a stop', raw: 'one\n\n[killed]\n', expected: { text: 'one\n', isCut: false, ending: { line: '\n[killed]\n', end: { state: 'killed' } } } },
  { name: 'the same text inside a line is output', raw: 'it was [killed]\n', expected: { text: 'it was [killed]\n', isCut: false } },
]) {
  test(name, () => {
    expect(outputOf(raw, isTail ?? false)).toEqual(expected)
  })
}

test('a notification gives the end, and the file gives the code that it lacks', () => {
  const ends = [
    { status: 'failed', summary: 'Background command "x" failed with exit code 3', exitCode: 3 },
    { status: 'completed', summary: 'Background command "x" completed (exit code 0)', exitCode: 0 },
    { status: 'completed' },
    { status: 'killed', summary: 'Background command "x" was stopped' },
    { status: 'killed', summary: 'Background command "grep time limit" was stopped' },
    { status: 'killed', summary: 'Background command "x" stopped after reaching its background time limit' },
  ].map((note) => endOfNote({ id: 'b1', ...note }))
  expect(ends.map((end) => endText(end))).toEqual(['Exited · code 3', 'Exited · code 0', 'Exited', 'Killed', 'Killed', 'Timed out'])
  expect(endText(undefined)).toBe('Running')
  const inFile = { state: 'exited', code: 7 } as const
  expect([shellEnd(ends[2], inFile), shellEnd(ends[5], { state: 'killed' }), shellEnd(undefined, inFile), shellEnd(undefined, undefined)]).toEqual([
    inFile,
    { state: 'timeout' },
    inFile,
    undefined,
  ])
})
