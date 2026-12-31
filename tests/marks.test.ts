import { expect, test } from 'claude-code/testing'

import { type Mark, MARKS, SKILL_ICONS, SWEEP } from '../plugins/marks'

// The Sidebar's shared circle vocabulary: each mark's codepoint and its one
// colour role, and the sweep's frames.

// The marks, as codepoints, so a changed glyph shows as a number.
test('every mark carries its codepoint and its one role', () => {
  const table = (marks: Record<string, Mark>) =>
    Object.fromEntries(Object.entries(marks).map(([name, { glyph, role }]) => [name, [glyph.codePointAt(0)?.toString(16), role]]))
  expect(table(MARKS)).toEqual({
    checkbox_marked_circle: ['f0133', 'success'],
    checkbox_blank_circle_outline: ['f0130', 'faint'],
    check_circle_outline: ['f05e1', 'success'],
    alert_circle: ['f0028', 'warning'],
    radiobox_marked: ['f043e', 'warning'],
    close_circle: ['f0159', 'error'],
    minus_circle_outline: ['f0377', 'faint'],
  })
  expect(table(SKILL_ICONS)).toEqual({
    user: ['f0013', 'muted'],
    project: ['f0256', 'muted'],
    'built-in': ['f01a7', 'muted'],
    mcp: ['f1425', 'muted'],
    plugin: ['f0a66', 'muted'],
    synced: ['f0163', 'muted'],
    other: ['f1a27', 'muted'],
  })
})

test('the sweep runs circle_slice_1 to 8, one frame every 100 ms', () => {
  expect(SWEEP.frames.map((frame) => frame.codePointAt(0)?.toString(16))).toEqual([
    'f0a9e',
    'f0a9f',
    'f0aa0',
    'f0aa1',
    'f0aa2',
    'f0aa3',
    'f0aa4',
    'f0aa5',
  ])
  expect(SWEEP.ms).toBe(100)
  expect(SWEEP.still.codePointAt(0)?.toString(16)).toBe('f0aa3')
})
