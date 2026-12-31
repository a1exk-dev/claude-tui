import { expect, test } from 'claude-code/testing'

import { barCells, formatElapsed, formatReset, formatDollars, formatUsd, level, shortNumber } from '../hooks/format'

for (const { count, shown } of [
  { count: 0, shown: '0' },
  { count: 940, shown: '940' },
  { count: 1000, shown: '1k' },
  { count: 18_402, shown: '18.4k' },
  { count: 123_600, shown: '124k' },
  { count: 200_000, shown: '200k' },
  { count: 999_499, shown: '999k' },
  { count: 999_500, shown: '1M' },
  { count: 1_234_567, shown: '1.2M' },
]) {
  test(`the count ${count} reads ${shown}`, () => {
    expect(shortNumber(count)).toBe(shown)
  })
}

for (const { name, parts, cells } of [
  { name: 'no part', parts: [], cells: [] },
  { name: 'parts in proportion', parts: [50, 20, 10], cells: [10, 4, 2] },
  { name: 'a part too small for a cell gets one', parts: [50, 1, 0], cells: [10, 1, 0] },
  { name: 'small parts take their cells from the largest one', parts: [98, 0.5, 0.5], cells: [18, 1, 1] },
  { name: 'parts above the limit fill the bar', parts: [150, 50, 0], cells: [15, 5, 0] },
]) {
  test(`a bar of 20 cells for 100: ${name}`, () => {
    expect(barCells(parts, 100, 20)).toEqual(cells)
  })
}

test('cost reads in dollars and cents, or whole dollars, the sign after the digits', () => {
  expect(formatUsd(0.214)).toBe('0.21$')
  expect(formatUsd(12)).toBe('12.00$')
  expect(formatDollars(62.4)).toBe('62$')
  expect(formatDollars(133.5)).toBe('134$')
})

test('levels: below 50 success, below 85 warning, then error', () => {
  expect(level(0)).toBe('success')
  expect(level(49)).toBe('success')
  expect(level(50)).toBe('warning')
  expect(level(84)).toBe('warning')
  expect(level(85)).toBe('error')
  expect(level(112)).toBe('error')
})

test('resets within a day read hours and minutes', () => {
  const now = new Date(2026, 9, 6, 12, 0).getTime()
  expect(formatReset(new Date(2026, 9, 6, 14, 17, 30).toISOString(), now)).toBe('resets in 2h 17m')
  expect(formatReset(new Date(2026, 9, 6, 12, 42).toISOString(), now)).toBe('resets in 42m')
  expect(formatReset(new Date(2026, 9, 6, 12, 0, 20).toISOString(), now)).toBe('resets in 0m')
  expect(formatReset(new Date(2026, 9, 6, 11, 0).toISOString(), now)).toBe('resets in 0m')
  expect(formatReset(new Date(2026, 9, 7, 12, 0).toISOString(), now)).toBe('resets in 24h 0m')
})

test('resets past a day add the local weekday and time', () => {
  const now = new Date(2026, 9, 9, 5, 0).getTime() // Friday
  expect(formatReset(new Date(2026, 9, 12, 9, 0).toISOString(), now)).toBe('resets in 3d 4h, Mon 09:00')
})

test('elapsed times', () => {
  expect(formatElapsed(21_400)).toBe('21s')
  expect(formatElapsed(75_000)).toBe('1m 15s')
  expect(formatElapsed(903_000)).toBe('15m 03s')
  expect(formatElapsed(3_720_000)).toBe('1h 02m')
  expect(formatElapsed(-5)).toBe('0s')
})
