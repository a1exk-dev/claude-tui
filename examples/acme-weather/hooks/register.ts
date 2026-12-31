import type { CtuiSection, CtuiSettingValue } from '@a1exk-dev/ctui/types/contract'
import type { Register } from 'claude-code'

export const register: Register = (on) => {
  // Fixed data keeps the sample short. The author guide shows how to load data.
  const cities = [
    { name: 'Oslo', celsius: 3 },
    { name: 'Lima', celsius: 19 },
    { name: 'Rome', celsius: 14 },
    { name: 'Bonn', celsius: 8 },
    { name: 'Kyiv', celsius: -2 },
  ]
  const degrees = (celsius: number, unit: CtuiSettingValue) => (unit === 'F' ? `${Math.round(celsius * 1.8 + 32)}°F` : `${celsius}°C`)

  // `settings` is absent until ctui knows the section, so each value has its default here too.
  const weather = ({ unit = 'C', cities: limit = 4 }: Record<string, CtuiSettingValue> = {}): CtuiSection => ({
    version: 1,
    id: 'acme.weather',
    title: 'Weather',
    count: `${cities.length}`,
    summary: { type: 'tally', items: [{ mark: 'done', count: cities.length }] },
    body: [
      {
        type: 'list',
        id: 'cities',
        limit: limit === 'all' ? 'all' : Number(limit),
        rows: cities.map(({ name, celsius }) => ({ id: name, mark: 'done', name, detail: degrees(celsius, unit) })),
      },
      { type: 'list', id: 'links', rows: [{ id: 'map', mark: 'waiting', name: 'Open the map', action: 'open-map' }] },
    ],
    settings: {
      unit: { type: 'choice', label: 'Unit', help: 'The unit of the temperatures.', values: ['C', 'F'], default: 'C' },
      cities: { type: 'row-limit' },
    },
  })

  on('ctui.sections', async (_, e, next) => {
    const below = await next(e)
    if (below.deny !== undefined) return below
    return { value: [...below.value, weather(e.settings['acme.weather'])] }
  })

  on('ctui.action', { section: 'acme.weather' }, async ($, e, next) => {
    await $.ui.toast(`Clicked ${e.action}`)
    return next(e)
  })
}
