import { expect, test } from 'claude-code/testing'

import { endOfNote, endText, outputOf, shellEnd } from '../hooks/shell-output'

// The output of a shell as its view shows it. Claude Code ends the file with a
// line such as `[exited with code 3]`.

const KEPT = 64 * 1024
const RED = '\u001b[31m'

for (const { name, raw, isTail, start, expected } of [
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
  { name: 'from a given start, the text can be longer than 64 KiB', raw: `ab${'c'.repeat(90_000)}`, start: 1, expected: { text: `b${'c'.repeat(90_000)}`, isCut: true } },
  { name: 'the drawing limit cuts the end, with the end line', raw: `${'c'.repeat(120_000)}\n[killed]\n`, start: 0, expected: { text: 'c'.repeat(98_000), isCut: false } },
  { name: 'the same text inside a line is output', raw: 'it was [killed]\n', expected: { text: 'it was [killed]\n', isCut: false } },
]) {
  test(name, () => {
    expect(outputOf(raw, isTail ?? false, start)).toEqual(expected)
  })
}

const LIMITED = { status: 'killed', summary: 'Background command "x" stopped after reaching its background time limit' }
for (const { name, note, text } of [
  { name: 'a failure', note: { status: 'failed', summary: 'Background command "x" failed with exit code 3', exitCode: 3 }, text: 'Exited · code 3' },
  { name: 'an exit', note: { status: 'completed', summary: 'Background command "x" completed (exit code 0)', exitCode: 0 }, text: 'Exited · code 0' },
  { name: 'an exit with no code', note: { status: 'completed' }, text: 'Exited' },
  { name: 'a stop', note: { status: 'killed', summary: 'Background command "x" was stopped' }, text: 'Killed' },
  { name: 'a stop of a command that names a time limit', note: { status: 'killed', summary: 'Background command "grep time limit" was stopped' }, text: 'Killed' },
  { name: 'a time limit', note: LIMITED, text: 'Timed out' },
]) {
  test(`a notification gives the end: ${name}`, () => {
    expect(endText(endOfNote({ id: 'b1', ...note }))).toBe(text)
  })
}

test('a shell with no end runs', () => {
  expect(endText(undefined)).toBe('Running')
})

const IN_FILE = { state: 'exited', code: 7 } as const
for (const { name, told, inFile, expected } of [
  { name: 'the file gives the code that the notification lacks', told: endOfNote({ id: 'b1', status: 'completed' }), inFile: IN_FILE, expected: IN_FILE },
  { name: 'the notification gives the time limit that the file lacks', told: endOfNote({ id: 'b1', ...LIMITED }), inFile: { state: 'killed' } as const, expected: { state: 'timeout' } },
  { name: 'only the file has the end', told: undefined, inFile: IN_FILE, expected: IN_FILE },
  { name: 'nothing has the end', told: undefined, inFile: undefined, expected: undefined },
]) {
  test(`the end of a shell: ${name}`, () => {
    expect(shellEnd(told, inFile)).toEqual(expected)
  })
}
