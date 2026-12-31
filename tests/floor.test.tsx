import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { belowFloor, FLOOR } from '../hooks/floor'

// The support floor (CONTEXT.md "Support floor"): which engine versions are
// older than it, and the one toast an older engine gets per session.

test('the floor is 2.1.346', () => {
  expect(FLOOR).toBe('2.1.346')
})

for (const { version, isBelow } of [
  // The oldest engine that loads the hooks module.
  { version: '2.1.285', isBelow: true },
  { version: '2.1.345', isBelow: true },
  { version: '2.1.346', isBelow: false },
  { version: '2.1.358', isBelow: false },
  { version: '2.2.0', isBelow: false },
  { version: '3.0.0', isBelow: false },
  // A development build carries the release it is built from first.
  { version: '2.1.345-dev.20261001.t101500.sha1a2b3c4', isBelow: true },
  { version: '2.1.346-dev.20261001.t101500.sha1a2b3c4', isBelow: false },
]) {
  test(`${version} is below the floor: ${isBelow}`, () => {
    expect(belowFloor(version)).toBe(isBelow)
  })
}

// The world beneath the plugin: an engine of `version`, and every toast shown.
function host(on: On, version: string, toasts: string[]) {
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.version', () => ({ value: { version } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('fs.read', () => ({ value: '{}' }))
  on('env.set', () => ({ value: {} }))
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
}

test('an engine below the floor toasts once per session, even with agents_toasts off', { options: { agents_toasts: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const toasts: string[] = []
  host(on, '2.1.345', toasts)
  await $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })
  await $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true }) // a settings reload
  await clock.settle()
  expect(toasts).toEqual(['ctui needs Claude Code 2.1.346 or later; this is 2.1.345'])
})

for (const version of [FLOOR, '2.1.358']) {
  test(`${version} gets no toast`, async ($, on) => {
    const clock = mock.clock(on)
    const toasts: string[] = []
    host(on, version, toasts)
    await $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })
    await clock.settle()
    expect(toasts).toEqual([])
  })
}
