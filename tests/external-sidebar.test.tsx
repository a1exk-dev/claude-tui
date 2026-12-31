import type { On } from 'claude-code'
import { type Engine, expect, mock, type Plugin, test } from 'claude-code/testing'

import { register } from '../examples/acme-weather/hooks/register'
import type { CtuiSection } from '../types/contract'
import { answerStore, type StoreWorld } from './store'

// Scenario: the plugins of other authors that give sections to ctui (CONTEXT.md
// "External Sidebar plugin"). An inline plugin closes over nothing of this file,
// so `acme` gets its sections, and tells what it received, through the environment.

const acme: Plugin = {
  name: 'acme',
  register(on) {
    on('ctui.sections', async ($, e, next) => {
      const below = await next(e)
      if (below.deny !== undefined) return below
      await $.env.set('ACME_SETTINGS', JSON.stringify(e.settings))
      return { value: [...below.value, ...JSON.parse((await $.env.get('ACME')) ?? '[]')] }
    })
    on('ctui.action', { section: 'acme.weather' }, async ($, e, next) => {
      await $.env.set('ACME_ACTION', e.action)
      return next(e)
    })
  },
}

const rain: Plugin = {
  name: 'rain',
  register(on) {
    on('ctui.sections', async (_, e, next) => {
      const below = await next(e)
      return below.deny === undefined ? { value: [...below.value, { version: 1, id: 'rain.radar', title: 'Radar', body: [] }] } : below
    })
    on('ctui.action', { section: 'rain.radar' }, async ($, e, next) => {
      await $.env.set('RAIN_ACTION', e.action)
      return next(e)
    })
  },
}

const broken: Plugin = {
  name: 'broken',
  register(on) {
    on('ctui.sections', async () => {
      throw new Error('no network')
    })
  },
}

// Answers one time, and then never again.
const slow: Plugin = {
  name: 'slow',
  register(on) {
    let calls = 0
    on('ctui.sections', async ($, e, next) => {
      calls += 1
      await $.env.set('SLOW_CALLS', `${calls}`)
      if (calls > 1) await new Promise(() => undefined)
      const below = await next(e)
      return below.deny === undefined ? { value: [...below.value, { version: 1, id: 'slow.build', title: 'Build', count: '1', body: [] }] } : below
    })
  },
}

const greedy: Plugin = {
  name: 'greedy',
  register(on) {
    on('ctui.sections', async () => ({ value: [{ version: 1, id: 'greedy.only', title: 'Only', body: [] }] }))
  },
}

type World = StoreWorld & { env: Record<string, string | undefined>; toasts: string[] }
const worldOf = (sections: unknown[] = [], entries: Record<string, unknown> = {}): World => ({ entries, env: { ACME: JSON.stringify(sections) }, toasts: [] })

function host(on: On, world: World) {
  answerStore(on, world)
  on('env.get', (_, e) => ({ value: world.env[e.name] }))
  on('env.set', (_, e) => {
    world.env[e.name] = e.value
    return { value: {} }
  })
  on('fs.read', (_, e) =>
    e.path.endsWith('/plugin.json') ? { value: JSON.stringify({ userConfig: { theme: { options: ['inherit'] } } }) } : { deny: `no file ${e.path}` },
  )
  on('fs.exists', () => ({ value: false }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: '/srv/x' }))
  on('session.version', () => ({ value: { version: '2.1.358' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))
  on('tool.list', () => ({ value: [] }))
  on('agent.list', () => ({ value: [] }))
  on('config.list', () => ({
    value: [{ key: 'ctui.theme', label: 'Sidebar theme', kind: 'choice', value: 'inherit', options: ['inherit'], provider: { plugin: 'ctui', tier: 'user' }, isLocked: false }],
  }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', (_, e) => {
    world.toasts.push(e.text)
    return { value: undefined }
  })
}

const paneOf = ($: Engine, requestId: 'sidebar' | 'ctui') =>
  $.ui.mount({
    plugin: 'ctui',
    surface: 'terminal',
    component: 'Pane',
    requestId,
    props: { title: requestId, isFocused: false, bodyColumns: 42, placement: 'dock', scroll: { offset: 0, bodyRows: 90 }, view: {} },
  })
type Pane = Awaited<ReturnType<typeof paneOf>>

// A session with its Sidebar, after the first tick asked the authors' plugins.
async function session($: Engine, on: On, world: World) {
  const clock = mock.clock(on)
  host(on, world)
  await $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })
  const pane = await paneOf($, 'sidebar')
  const tick = async (ms = 1000) => {
    await clock.advance(ms)
    await clock.settle()
    await pane.redraw()
  }
  await tick()
  return { pane, tick }
}

const OWN = ['Context', 'Speed', 'Limits', 'Todo', 'Skills', 'MCP', 'Agents & shells']
// The titles of the sections, in order.
const titlesOf = async (pane: Pane) => {
  const keys = (await pane.findAll({ type: 'Client' })).flatMap(({ key }) => (key?.startsWith('foldrow-') ? [key] : []))
  return Promise.all(keys.map(async (key) => (await pane.find({ type: 'Text', text: /:$/, in: key }))?.text.trim().slice(0, -1)))
}
const titleOf = async (pane: Pane, id: string) => (await pane.findAll({ type: 'Text', in: `foldrow-${id}` })).at(1)?.text
// The rows of a section's lists, as text.
const rowsOf = async (pane: Pane, id: string) => {
  const keys = (await pane.findAll({ type: 'Client' })).flatMap(({ key }) => (key?.startsWith(`row-${id}/`) ? [key] : []))
  return Promise.all(keys.map(async (key) => (await pane.find({ type: 'Box', key: 'row', in: key }))?.text))
}
const click = (pane: Pane, key: string) => pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: key })

const cities = (...names: string[]) => names.map((name) => ({ id: name, mark: 'done' as const, name }))
const weather: CtuiSection = {
  version: 1,
  id: 'acme.weather',
  title: 'Weather',
  count: '7',
  summary: { type: 'tally', items: [{ mark: 'done', count: 7 }] },
  body: [
    { type: 'text', text: 'Today' },
    { type: 'list', rows: cities('Oslo', 'Lima', 'Rome', 'Bonn', 'Kyiv') },
    { type: 'closed-list', id: 'old', text: '2 old', rows: cities('Riga', 'Cork') },
    { type: 'list', id: 'open/all', rows: [{ id: 'web', mark: 'waiting', name: 'Open the map', detail: 'web', action: 'open-map' }] },
  ],
}

test('a section of another plugin draws below the sections of ctui, and its lists and fold need no code of the author', { plugins: [acme] }, async ($, on) => {
  const { pane } = await session($, on, worldOf([weather]))
  expect(await titlesOf(pane)).toEqual([...OWN, 'Weather'])
  expect(await titleOf(pane, 'acme.weather')).toBe('7')
  expect(await pane.find({ type: 'Text', text: 'Today' })).toBeDefined()
  const done = (...names: string[]) => names.map((name) => `\u{f0133}  ${name}`)
  expect(await rowsOf(pane, 'acme.weather')).toEqual([...done('Oslo', 'Lima', 'Rome', 'Bonn'), '↓ more', '2 old+'])

  await click(pane, 'row-acme.weather/more:1')
  await click(pane, 'row-acme.weather/closed:old')
  await pane.redraw()
  expect(await rowsOf(pane, 'acme.weather')).toEqual([...done('Oslo', 'Lima', 'Rome', 'Bonn', 'Kyiv'), '↑ less', '2 old−', ...done('Riga', 'Cork')])

  await click(pane, 'foldrow-acme.weather')
  await pane.redraw()
  expect(await titleOf(pane, 'acme.weather')).toBe('\u{f0133}  7')
  expect(await pane.find({ type: 'Text', text: 'Today' })).toBeUndefined()
})

test('a click on a row with an action reaches only the author of the section', { plugins: [acme, rain] }, async ($, on) => {
  const world = worldOf([weather])
  const { pane } = await session($, on, world)
  await pane.press({ key: 'view-acme.weather/open%2Fall/web' })
  expect(world.env).toMatchObject({ ACME_ACTION: 'open-map' })
  expect(world.env.RAIN_ACTION).toBeUndefined()
})

for (const { name, plugins, titles, toasts } of [
  { name: 'gives incorrect data', plugins: [acme, rain], titles: ['Radar'], toasts: ['"acme.weather" has an incorrect "body".'] },
  { name: 'throws', plugins: [broken, rain], titles: ['Radar'], toasts: [] },
  { name: 'drops the sections below it', plugins: [greedy, rain], titles: ['Only'], toasts: ['"greedy.only" hides other sections. Update its plugin.'] },
]) {
  test(`a plugin that ${name} loses only its section, and a toast shows one time, also with Toasts off`, { plugins, options: { agents_toasts: false } }, async ($, on) => {
    const world = worldOf([{ ...weather, body: 'sun' }])
    const { pane, tick } = await session($, on, world)
    expect(await titlesOf(pane)).toEqual([...OWN, ...titles])
    for (let i = 0; i < 5; i++) await tick()
    expect(world.toasts).toEqual(toasts)
  })
}

test('a section that comes back with a different error gives a toast for the new cause', { plugins: [acme] }, async ($, on) => {
  const world = worldOf([{ ...weather, body: 'sun' }])
  const { tick } = await session($, on, world)
  world.env.ACME = JSON.stringify([{ ...weather, version: 2 }])
  for (let i = 0; i < 5; i++) await tick()
  expect(world.toasts).toEqual(['"acme.weather" has an incorrect "body".', '"acme.weather" needs a newer ctui. Update ctui.'])
})

test('a plugin that never answers keeps its last section, gets no second call, and stops no other section', { plugins: [slow] }, async ($, on) => {
  const world = worldOf()
  const { pane, tick } = await session($, on, world)
  await tick()
  expect(await titleOf(pane, 'slow.build')).toBe('1')
  world.entries.folded = { mcp: true }
  await tick()
  await tick()
  expect((await pane.find({ in: 'fold-mcp' }))?.text).toBe('▶\uFE0E')
  expect(await titlesOf(pane)).toEqual([...OWN, 'Build'])
  expect(world.env.SLOW_CALLS).toBe('2')
})

for (const { name, isFolded, right, body } of [
  { name: 'expanded', isFolded: false, right: undefined, body: 'Error: No answer' },
  { name: 'folded', isFolded: true, right: 'Error', body: undefined },
]) {
  test(`an error of the author shows in place of the section's data: ${name}`, { plugins: [acme] }, async ($, on) => {
    const { pane } = await session($, on, worldOf([{ ...weather, error: 'No answer' }], { folded: { 'acme.weather': isFolded } }))
    expect(await titleOf(pane, 'acme.weather')).toBe(right)
    expect((await pane.find({ type: 'Text', text: /^Error: / }))?.text).toBe(body)
    expect(await pane.find({ type: 'Text', text: 'Today' })).toBeUndefined()
  })
}

const SETTINGS: CtuiSection['settings'] = {
  wind: { type: 'toggle', label: 'Wind', help: 'Shows the wind.', default: false },
  unit: { type: 'choice', label: 'Unit', help: 'The unit.', values: ['C', 'F'], default: 'C' },
  cities: { type: 'row-limit' },
}

// The person opens the settings of the section and presses `keys` there.
async function pressSettings($: Engine, ...keys: string[]) {
  await $.command.run({ command: 'ctui', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 150 } })
  const menu = await paneOf($, 'ctui')
  for (const key of ['row-plugins', 'plugin-acme.weather', ...keys]) {
    await menu.press({ key })
    await menu.redraw()
  }
  const keysDrawn = (await menu.findAll({ type: 'Client' })).flatMap(({ key }) => (key?.startsWith('item-') ? [key] : []))
  const rows = await Promise.all(keysDrawn.map(async (key) => (await menu.findAll({ type: 'Text', in: key })).map(({ text }) => text).join(' ').trim().replace(/\s+/g, ' ')))
  await menu.unmount()
  return rows
}

test('the author gets the values of its settings, which the person changes in /ctui', { plugins: [acme] }, async ($, on) => {
  const world = worldOf([{ ...weather, settings: SETTINGS }], { settings: { 'acme.weather.unit': 'K' } })
  const { pane, tick } = await session($, on, world)
  // The first call comes before ctui knows the section.
  expect(JSON.parse(world.env.ACME_SETTINGS!)).toEqual({})
  await tick()
  expect(JSON.parse(world.env.ACME_SETTINGS!)).toEqual({ 'acme.weather': { wind: false, unit: 'C', cities: 4 } })

  const rows = await pressSettings($, 'setting-acme.weather.wind', 'setting-acme.weather.unit', 'setting-acme.weather.cities', 'setting-acme.weather_start_state')
  await tick()
  expect(rows).toEqual(['Start state • ‹ folded ›', 'Wind • on', 'Unit • F', 'Row limit • 5'])
  expect(world.entries.settings).toEqual({ 'acme.weather_start_state': 'folded', 'acme.weather.wind': true, 'acme.weather.unit': 'F', 'acme.weather.cities': 5 })
  expect(JSON.parse(world.env.ACME_SETTINGS!)).toEqual({ 'acme.weather': { wind: true, unit: 'F', cities: 5 } })
  expect(await titleOf(pane, 'acme.weather')).toBe('\u{f0133}  7')
})

test('new sections stand A–Z, and an absent plugin keeps its position, its fold and its settings', { plugins: [acme, rain] }, async ($, on) => {
  const other = { ...weather, id: 'acme.air', title: 'Air' }
  const world = worldOf([weather, other])
  const { pane, tick } = await session($, on, world)
  expect(await titlesOf(pane)).toEqual([...OWN, 'Air', 'Weather', 'Radar'])

  const order = ['acme.weather', 'context', 'speed', 'limits', 'todo', 'skills', 'mcp', 'agents', 'rain.radar', 'acme.air']
  const settings = { order, 'acme.weather_enable': true, 'acme.weather.unit': 'F' }
  Object.assign(world.entries, { settings, folded: { 'acme.weather': true } })
  world.env.ACME = '[]'
  await tick()
  expect(await titlesOf(pane)).toEqual([...OWN, 'Radar'])

  // The person hides Radar while Weather is away.
  await $.command.run({ command: 'ctui', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 150 } })
  const menu = await paneOf($, 'ctui')
  await menu.press({ key: 'row-plugins' })
  await menu.redraw()
  await menu.pointer({ type: 'down', x: 1, y: 0, button: 'left', in: 'item-plugin-rain.radar' })
  await tick()
  expect(await titlesOf(pane)).toEqual(OWN)
  expect(world.entries.settings).toEqual({ ...settings, 'rain.radar_enable': false })

  world.env.ACME = JSON.stringify([weather, other])
  await tick()
  expect(await titlesOf(pane)).toEqual(['Weather', ...OWN, 'Air'])
  expect(await titleOf(pane, 'acme.weather')).toBe('\u{f0133}  7')
})

test('a move of a section passes the sections of other plugins, and saves their ids', { plugins: [acme] }, async ($, on) => {
  const world = worldOf([weather], { settings: { order: ['gone.section', 'context'] } })
  const { pane, tick } = await session($, on, world)
  await $.command.run({ command: 'ctui', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 150 } })
  const menu = await paneOf($, 'ctui')
  await menu.press({ key: 'row-plugins' })
  await menu.pointer({ type: 'move', x: 3, y: 0, in: 'item-plugin-acme.weather' })
  await menu.redraw()
  // The toasts about a section name it by its id.
  expect(await menu.find({ type: 'Text', text: 'acme.weather. enter opens settings.' })).toBeDefined()
  const row = await menu.find({ type: 'Client', key: 'item-plugin-acme.weather' })
  const { width, right } = row?.props.props as { width: number; right: { text: string }[] }
  const x = width - right.reduce((sum, { text }) => sum + text.length, 0)
  await menu.pointer({ type: 'down', x, y: 0, button: 'left', in: 'item-plugin-acme.weather' })
  await tick()
  expect(world.entries.settings).toEqual({ order: ['gone.section', 'context', 'speed', 'limits', 'todo', 'skills', 'mcp', 'acme.weather', 'agents'] })
  expect(await titlesOf(pane)).toEqual([...OWN.slice(0, -1), 'Weather', 'Agents & shells'])
})

test('the sample plugin of the author guide draws its section, follows its settings and answers a click', { plugins: [{ name: 'acme-weather', register }] }, async ($, on) => {
  const world = worldOf()
  const { pane, tick } = await session($, on, world)
  expect(await titlesOf(pane)).toEqual([...OWN, 'Weather'])
  expect(await titleOf(pane, 'acme.weather')).toBe('5')
  const city = (...rows: string[]) => rows.map((row) => `\u{f0133}  ${row}`)
  expect(await rowsOf(pane, 'acme.weather')).toEqual([...city('Oslo3°C', 'Lima19°C', 'Rome14°C', 'Bonn8°C'), '↓ more'])

  await pane.press({ key: 'view-acme.weather/links/map' })
  expect(world.toasts).toEqual(['Clicked open-map'])

  world.entries.settings = { 'acme.weather.unit': 'F', 'acme.weather.cities': 'all' }
  await tick()
  await tick()
  expect(await rowsOf(pane, 'acme.weather')).toEqual(city('Oslo37°F', 'Lima66°F', 'Rome57°F', 'Bonn46°F', 'Kyiv28°F'))

  world.entries.folded = { 'acme.weather': true }
  await tick()
  await pane.redraw()
  expect(await titleOf(pane, 'acme.weather')).toBe('\u{f0133}  5')
})
