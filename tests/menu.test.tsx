import type { Chunk, ConfigRow, On, PaneOpenArgs, PluginOptions, RenderSurface, UiPane } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

import { type Change, failedText, moveId, takenBy } from '../hooks/menu-rows'
import { register } from '../hooks/register'
import type { Menu } from '../types'
import { answerStore } from './store'

// Scenario: the `/ctui` menu (#173) through `$.command.run` and its pane, with
// a store of this test's own standing in for the engine's.

const THEME_ROW: ConfigRow = {
  key: 'ctui.theme',
  label: 'Sidebar theme',
  kind: 'choice',
  value: 'inherit',
  options: ['inherit'],
  provider: { plugin: 'ctui', tier: 'user' },
  isLocked: false,
}

// The manifest's `theme` options and each Theme file's `name`, cut down.
const NAMES: Record<string, string> = { everforest: 'Everforest', 'tokyo-night': 'Tokyo Night', catppuccin: 'Catppuccin' }
const OPTIONS = ['inherit', 'catppuccin', 'everforest', 'tokyo-night']

type World = { rows?: ConfigRow[]; list?: string; saved?: Record<string, unknown>; deny?: string; register?: string; toasts?: string[]; focused?: 'sidebar'; sidebar?: { isPlaced: boolean }; surfaces?: RenderSurface[] }

// The world beneath the plugin: files, `/config` rows (none under `claude -p`),
// the store, the command registry, toasts, and the panes opened and closed.
function host(on: On, world: World = {}) {
  const seen = {
    store: {} as Record<string, unknown>, // `settings` is what the menu saved
    opens: [] as PaneOpenArgs[],
    closes: [] as string[],
    registered: [] as unknown[],
    panes: [] as string[], // each open and close, in order
    focuses: [] as string[], // the elements ctui moved the ring to
  }
  const open = new Set<string>(world.focused || world.sidebar ? ['sidebar'] : [])
  on('fs.read', (_, e) => {
    const slug = /\/themes\/([\w-]+)\.json$/.exec(e.path)?.[1]
    if (slug) return { value: JSON.stringify({ name: NAMES[slug], base: 'dark', overrides: {} }) }
    return { value: JSON.stringify({ userConfig: { theme: { options: OPTIONS } } }) }
  })
  on('session.surfaces', () => ({ value: world.surfaces ?? ['terminal'] }))
  on('config.list', () => (world.list === undefined ? { value: world.rows ?? [THEME_ROW] } : { deny: world.list }))
  if (world.saved) seen.store.settings = world.saved
  answerStore(on, { entries: seen.store, ...(world.deny !== undefined && { deny: world.deny }) })
  on('command.register', (_, e) => {
    seen.registered.push(e)
    return world.register === undefined ? { value: { command: e.name } } : { deny: world.register }
  })
  on('ui.open', (_, e) => {
    seen.opens.push(e)
    seen.panes.push(`open ${e.id}`)
    open.add(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.close', (_, e) => {
    seen.closes.push(e.id)
    seen.panes.push(`close ${e.id}`)
    open.delete(e.id)
    return { value: undefined }
  })
  on('ui.panes', () => ({ value: [...open].map((id): UiPane => ({ id, title: id, isShown: true, isFocused: id === world.focused, isPlaced: id !== 'sidebar' || (world.sidebar?.isPlaced ?? true) })) }))
  on('ui.toast', (_, e) => {
    world.toasts?.push(e.text)
    return { value: undefined }
  })
  // The kit's own `$.ui.focus` names ctui's element, which a hook with no `plugin` doesn't hear.
  on('ui.focus', { plugin: '*' }, (_, e) => {
    if (e.element && e.origin.kind === 'plugin') seen.focuses.push(e.element)
    return {}
  })
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('env.set', () => ({ value: {} }))
  return seen
}

const SIDEBAR = {
  plugin: 'ctui',
  surface: 'terminal',
  component: 'Pane',
  requestId: 'sidebar',
  props: { title: 'Sidebar', isFocused: false, bodyColumns: 42, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

const start = ($: Engine) => $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })

// The person types `/ctui <args>` in a fullscreen terminal.
const run = ($: Engine, args = '') =>
  $.command.run({ command: 'ctui', args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 150 } })

const menu = ($: Engine, placement: 'dock' | 'inline' | 'widget' = 'dock', bodyRows = 30, surface: 'terminal' = 'terminal') =>
  $.ui.mount({
    plugin: 'ctui',
    surface,
    component: 'Pane',
    requestId: 'ctui',
    props: {
      title: 'Settings',
      isFocused: true,
      bodyColumns: 42,
      placement,
      scroll: { offset: 0, bodyRows },
      view: {},
    },
  })

type Pane = Awaited<ReturnType<typeof menu>>
// Typed as the terminal's, for the helpers: `pointer` works only where the surface has a Client.
const menuOn = ($: Engine, surface: string) => menu($, 'dock', 30, surface as 'terminal')
// What the row `key` shows, its spaces cut to one.
const textAt = async (pane: Pane, key: string) =>
  (await pane.findAll({ type: 'Text', in: `item-${key}` })).map(({ text }) => text).join(' ').trim().replace(/\s+/g, ' ')

// The rows whose key starts with `prefix`, in order.
const rowsOf = async (pane: Pane, prefix = '') => {
  const keys = (await pane.findAll({ type: 'Client' })).flatMap(({ key }) => (key?.startsWith(`item-${prefix}`) ? [key.slice('item-'.length)] : []))
  return Promise.all(keys.map((key) => textAt(pane, key)))
}

const themesOf = async (pane: Pane) =>
  (await pane.findAll({ type: 'Button' })).flatMap(({ key }) => (key?.startsWith('theme-') ? [key.slice('theme-'.length)] : []))

// The selected row: the one that starts the ring.
const selectedOf = async (pane: Pane) =>
  [...(await pane.findAll({ type: 'Button' })), ...(await pane.findAll({ type: 'Input' }))].flatMap(({ key, props }) => (props.autoFocus ? [key] : []))

// The two rows of help, each under its blank row.
const helpOf = async (pane: Pane) => {
  const lines = (await pane.findAll({ type: 'Text' })).map(({ text }) => text)
  const rule = lines.findLastIndex((text) => /^─+$/.test(text))
  return lines.slice(rule - 2, rule).map((text) => text.trim())
}
const hintsOf = async (pane: Pane) => (await pane.findAll({ type: 'Text', text: /^(↑↓|type|enter|enter\/←→|x|k\/j|r|esc) \S+$/ })).map(({ text }) => text).filter((text) => text !== 'enter picks this Theme.').join('  ')

const CLICK = { type: 'down', y: 0, button: 'left' } as const
const clickText = async (pane: Pane, key: string, sign: string) => {
  const row = await pane.find({ type: 'Client', key: `item-${key}` })
  const { width, right } = row?.props.props as { width: number; right: { text: string }[] }
  const at = right.findIndex(({ text }) => text.includes(sign))
  const x = width - right.slice(at).reduce((sum, { text }) => sum + text.length, 0)
  await pane.pointer({ ...CLICK, x, in: `item-${key}` })
}

// The ring, as the engine moves it for the person.
const focus = ($: Engine, element: string) => $.ui.focus({ component: 'Pane', requestId: 'ctui', plugin: 'ctui', element, origin: { kind: 'person' } })

// ctui's own hook for `event` on the menu pane, called as the engine would,
// with a `$` holding the menu's state, the opens, the ring moves (each with the
// opens made before it) and a clock that runs every timer at once, soonest
// first. The test kit raises no `ui.close` for Esc
// and doesn't report the mod's own ring moves. The hook is the one on the pane
// `e` names, the menu's or the Sidebar's. With `refuse`, the first menu read,
// the one a gate decides on, rejects with it, as a read another mod refused does.
type MenuState = Menu
type Focus = { requestId: string; key: string; opensBefore: number }
type Recorders = { opens?: PaneOpenArgs[]; focuses?: Focus[]; refuse?: string }
async function callHook(event: 'ui.close', e: unknown, next: () => unknown, state: { menu?: MenuState }, { opens = [], focuses = [], refuse }: Recorders = {}) {
  const { id, requestId } = e as { id?: string; requestId?: string }
  let hook: ((...args: unknown[]) => unknown) | undefined
  const record = (name: string, matcher: { id?: string; requestId?: string }, run: (...args: unknown[]) => unknown) => {
    if (name === event && (matcher.id ?? matcher.requestId) === (id ?? requestId)) hook = run
  }
  register(record as unknown as On, {})
  let now = 0
  let refused = false
  const timers: { at: number; run: () => Promise<unknown> }[] = []
  const $ = {
    clock: { after: (ms: number, run: () => Promise<unknown>) => void timers.push({ at: now + ms, run }), now: async () => now, sleep: async () => undefined },
    state: {
      get: async ({ key }: { key: string }) => {
        if (refuse !== undefined && key === 'menu' && !refused) {
          refused = true
          throw new Error(refuse)
        }
        return { value: state.menu }
      },
      set: async (_: unknown, value: MenuState) => void (state.menu = value),
    },
    ui: {
      open: async (args: PaneOpenArgs) => void opens.push(args),
      focus: async (args: { requestId: string; key: string }) => void focuses.push({ ...args, opensBefore: opens.length }),
      toast: async () => undefined,
    },
  }
  const answer = await hook?.($, e, next)
  for (let timer; (timer = timers.sort((a, b) => a.at - b.at).shift()); ) {
    now = timer.at
    await timer.run()
  }
  return answer
}

// The person's Esc on the focused menu: `closeOnEscape` raises `ui.close`, origin `person`.
const esc = (state: { menu?: MenuState }, recorders: Recorders = {}) =>
  callHook('ui.close', { id: 'ctui', origin: { kind: 'person' } }, () => 'closed', state, recorders)

test('session start registers /ctui as an immediate command', async ($, on) => {
  const seen = host(on)
  await start($)
  expect(seen.registered).toEqual([{ name: 'ctui', description: expect.any(String), immediate: true }])
})

const OPEN = { id: 'ctui', title: 'Settings', focus: true, closeOnEscape: true, columns: 42, rows: 24 }

test('/ctui opens the focused menu at its top level, whatever follows it', { options: { theme: 'tokyo-night', todo_enable: false } }, async ($, on) => {
  const seen = host(on)
  mock.env(on, {}) // a Theme's glass checks for tmux
  expect(await run($, 'themes everforest')).toEqual({})
  expect(seen.opens).toEqual([OPEN])
  const pane = await menu($)
  expect(await pane.find({ type: 'Text', text: /^Settings/ })).toMatchObject({ text: 'Settings', props: { bold: true } })
  expect(await rowsOf(pane)).toEqual(['Sidebar plugins 6/7 ›', 'Sequence default ›', 'Themes Tokyo Night ›', 'Sidebar on', 'Reset all 0 changed'])
  expect(await selectedOf(pane)).toEqual(['row-plugins'])
  expect(await hintsOf(pane)).toBe('↑↓ select  enter/←→ open/change  r reset  esc close')
  expect(seen.store.settings).toBeUndefined()
})

// `/ctui opens the focused menu at its top level` above runs it at rest.
// Registered `immediate`, it runs mid-turn too: the menu opens while the step is
// still streaming and the chunks beneath keep coming.
test('/ctui opens while a reply streams, and the reply keeps streaming', async ($, on) => {
  const seen = host(on)
  // A generator pauses at each `yield`: the step is mid-stream between them.
  on('turn.step', async function* (_, e) {
    yield { kind: 'text' as const, index: 0, text: 'Hel' }
    yield { kind: 'text' as const, index: 0, text: 'lo' }
    return { turnId: e.turnId, index: e.index, answer: 'Hello', toolUses: [], stopReason: 'end_turn' as const, usage: null }
  })
  await start($)
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1 })
  const texts: string[] = []
  const push = (chunk: Chunk<'turn.step'>) => void (chunk.kind === 'text' && texts.push(chunk.text))
  const first = await stream.next()
  if (!first.done) push(first.value)
  expect(texts).toEqual(['Hel'])

  // The person types `/ctui` with the first piece of the reply on screen.
  expect(await run($)).toEqual({})
  expect(seen.opens).toEqual([OPEN])
  const pane = await menu($)
  expect(await textAt(pane, 'row-plugins')).toBe('Sidebar plugins 7/7 ›')

  const second = await stream.next()
  if (!second.done) push(second.value)
  const end = await stream.next()
  expect(texts).toEqual(['Hel', 'lo'])
  expect(end.done === true && end.value.answer).toBe('Hello')
})

// `widget` is a minimized pane in the desktop app; the engine says to draw any seat but `inline` as `dock`.
for (const placement of ['dock', 'widget'] as const) {
  test(`seated as ${placement}, the menu fills the body rows`, async ($, on) => {
    host(on)
    await run($)
    expect((await (await menu($, placement)).find({ type: 'Box' }))?.props).toMatchObject({ width: 42, height: 30 })
  })
}

test('inline, the menu fits its content', async ($, on) => {
  host(on)
  await run($)
  expect((await (await menu($, 'inline')).find({ type: 'Box' }))?.props).not.toHaveProperty('height')
})

test('with the menu read refused, the person still can’t close the Sidebar', async () => {
  const answer = await callHook('ui.close', { id: 'sidebar', origin: { kind: 'person' } }, () => 'closed', {}, { refuse: 'refused by another mod' })
  expect(answer).toEqual({ deny: expect.any(String) })
})

const NO_MENU = { text: "Can't open the ctui menu. Change ctui settings in /config in an interactive session." }

test('under claude -p /ctui prints the fixed line and opens nothing', async ($, on) => {
  const seen = host(on, { rows: [] })
  expect(await run($)).toEqual(NO_MENU)
  expect(seen.opens).toEqual([])
})

test('with the settings list refused, /ctui prints the same line and opens nothing', async ($, on) => {
  const seen = host(on, { list: 'another mod refused config.list' })
  expect(await run($)).toEqual(NO_MENU)
  expect(seen.opens).toEqual([])
})

test('a taken /ctui toasts once per session, and the Sidebar still draws', { options: { agents_toasts: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const toasts: string[] = []
  host(on, { register: '"/ctui" refused: the plugin acme registered it already', toasts })
  await start($)
  await start($) // a settings reload runs session.start again
  await clock.settle()
  expect(toasts).toEqual(['/ctui is taken by the acme plugin; change ctui settings in /config'])
  const sidebar = await $.ui.mount(SIDEBAR)
  expect(await sidebar.find({ type: 'Client', key: 'foldrow-context' })).toBeDefined()
})

// No tick registers `/ctui` again, only a settings reload. The kit keeps no
// command registry, so the refused register is the `/ctui` the session lacks.
test('a /ctui registration another mod refuses toasts once, naming /config', { options: { agents_toasts: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const toasts: string[] = []
  const seen = host(on, { register: 'blocked by acme', toasts })
  await start($)
  await start($) // a settings reload runs session.start again
  await clock.settle()
  expect(seen.registered).toHaveLength(2)
  expect(toasts).toEqual(["Can't register /ctui; change ctui settings in /config"])
})

test('a refused menu read at session start still starts the session, ticks and draws the Sidebar', async ($, on) => {
  const clock = mock.clock(on)
  host(on)
  mock.env(on, {})
  // What the boot reads beneath the plugin, so the hook runs to its end.
  on('session.cwd', () => ({ value: '/srv/x' }))
  on('session.version', () => ({ value: { version: '2.1.358' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))
  on('tool.list', () => ({ value: [] }))
  on('fs.exists', () => ({ value: false }))
  // Only the one-second tick lists the agents.
  let ticks = 0
  on('agent.list', () => {
    ticks++
    return { value: [] }
  })
  on('state.get', async ($, e, next) => (e.key === 'menu' ? { deny: 'refused by acme' } : next(e)))
  expect(await start($)).toEqual({ cwd: '/srv/x' })
  await clock.advance(2000)
  expect(ticks).toBe(2)
  const sidebar = await $.ui.mount(SIDEBAR)
  expect(await sidebar.find({ type: 'Client', key: 'foldrow-context' })).toBeDefined()
})

test('who holds /ctui, from the engine’s refusal', () => {
  expect(takenBy('"/ctui" refused: the plugin acme registered it already')).toBe('the acme plugin')
  expect(takenBy('"/ctui" refused: it is the user\'s /ctui')).toBe('your own /ctui')
})

// Opens the level of the top row `row`.
const openTop = async ($: Engine, row: 'plugins' | 'sequence' | 'themes', bodyRows?: number) => {
  await run($)
  const pane = await menu($, 'dock', bodyRows)
  await pane.press({ key: `row-${row}` })
  return pane
}
const openPlugin = async ($: Engine, id: string) => {
  const pane = await openTop($, 'plugins')
  await pane.press({ key: `plugin-${id}` })
  return pane
}

// Front position and the pointer.

// Below 144 columns Claude Code docks the Sidebar for a click on a menu row only
// after an open that answered the person, as each way to open the menu does.
for (const isPlaced of [true, false]) {
  test(`/ctui opens a Sidebar that is ${isPlaced ? 'docked' : 'waiting'} again before the menu`, async ($, on) => {
    const seen = host(on, { sidebar: { isPlaced } })
    await run($)
    expect(seen.panes).toEqual(['open sidebar', 'open ctui'])
  })
}

test('while the Sidebar has the keyboard, /ctui opens the menu in front of it', async ($, on) => {
  const seen = host(on, { focused: 'sidebar' })
  await run($)
  expect(seen.panes).toEqual(['close sidebar', 'open ctui', 'open sidebar'])
  expect(seen.opens.map(({ focus }) => focus)).toEqual([true, undefined])
})

test('the pointer selects a row, a click does what Enter does, and the click on esc closes the menu at a lower level', async ($, on) => {
  const seen = host(on)
  await run($)
  const pane = await menu($)
  await pane.pointer({ type: 'enter', x: 3, y: 0, in: 'item-row-sequence' })
  expect(await selectedOf(pane)).toEqual(['row-sequence'])
  expect(seen.focuses).toEqual(['row-sequence'])
  // The selected row has the row background, its Client too.
  expect((await pane.findAll({ type: 'Box' })).filter(({ props }) => props.backgroundColor === 'userMessageBackgroundHover')).not.toEqual([])
  await pane.pointer({ ...CLICK, x: 3, in: 'item-row-sequence' })
  expect((await pane.find({ type: 'Text', text: /^Settings/ }))?.text).toBe('Settings › Plugins')
  await pane.pointer({ ...CLICK, x: 0, in: 'menu-esc' })
  expect(seen.closes).toEqual(['ctui'])
})

test('in a low pane, the wheel scrolls the list and keeps the selection on a visible row', async ($, on) => {
  const clock = mock.clock(on)
  host(on)
  // 17 body rows leave 3 rows for the list.
  const pane = await openTop($, 'plugins', 17)
  await clock.settle()
  expect(await rowsOf(pane)).toHaveLength(3)
  await focus($, 'plugin-skills')
  expect((await rowsOf(pane)).map((row) => row.slice(2, 5))).toEqual(['Lim', 'Tod', 'Ski'])
  expect(await selectedOf(pane)).toEqual(['plugin-skills'])
  await $.ui.scroll({ component: 'Pane', requestId: 'ctui', offset: 0, by: -1, bodyRows: 17, contentRows: 17, origin: { kind: 'person' } })
  expect((await rowsOf(pane)).map((row) => row.slice(2, 5))).toEqual(['Spe', 'Lim', 'Tod'])
  expect(await selectedOf(pane)).toEqual(['plugin-todo'])
})

// Themes.

// The engine draws an Input's label in the terminal's color, so the menu draws a field's label as its own Text (#248).
test('Themes: a filter with the ring, then inherit and the Themes by name A–Z, the current one marked', { options: { theme: 'tokyo-night' } }, async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  mock.env(on, {}) // a Theme's glass checks for tmux
  const pane = await openTop($, 'themes')
  await clock.advance(100)
  // The ring keeps its index from the top level, so the open moves it (#239).
  expect(seen.focuses).toEqual(['menu-filter'])
  expect(await pane.find({ type: 'Text', text: /^Settings/ })).toMatchObject({ text: 'Settings › Themes' })
  const field = await pane.find({ type: 'Input', key: 'menu-filter' })
  expect(field?.props).toMatchObject({ autoFocus: true, placeholder: 'type to filter' })
  expect(field?.props.label).toBeUndefined()
  expect(await rowsOf(pane)).toEqual(['inherit', 'Catppuccin', 'Everforest', 'Tokyo Night ●'])
  expect(await hintsOf(pane)).toBe('type filter  ↑↓ select  enter pick  esc back')
  expect(await pane.find({ type: 'Text', text: /^filter $/ })).toMatchObject({ props: { color: 'suggestion', bold: true } })
  await focus($, 'theme-inherit')
  expect(await pane.find({ type: 'Text', text: /^filter $/ })).toMatchObject({ props: { color: 'text', bold: false } })
})

test('a low pane opens the Themes on the current one, ↑ more and ↓ more marking what is cut off', { options: { theme: 'tokyo-night' } }, async ($, on) => {
  host(on)
  mock.env(on, {}) // a Theme's glass checks for tmux
  const pane = await openTop($, 'themes', 17)
  expect(await themesOf(pane)).toEqual(['catppuccin', 'everforest', 'tokyo-night'])
  expect(await pane.find({ type: 'Text', text: '↑ more' })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: '↓ more' })).toBeUndefined()
  // The filter keeps the ring through a scroll.
  await $.ui.scroll({ component: 'Pane', requestId: 'ctui', offset: 0, by: -1, bodyRows: 17, contentRows: 17, origin: { kind: 'person' } })
  expect(await themesOf(pane)).toEqual(['inherit', 'catppuccin', 'everforest'])
  expect(await pane.find({ type: 'Text', text: '↓ more' })).toBeDefined()
  expect(await selectedOf(pane)).toEqual(['menu-filter'])
})

test('the filter narrows the Themes on each keystroke; nothing left reads no match', async ($, on) => {
  host(on)
  const pane = await openTop($, 'themes')
  await pane.input({ key: 'menu-filter', text: 'N', kind: 'change' })
  expect(await themesOf(pane)).toEqual(['inherit', 'catppuccin', 'tokyo-night'])
  await pane.input({ key: 'menu-filter', text: 'xyz', kind: 'change' })
  expect(await themesOf(pane)).toEqual([])
  expect(await pane.find({ type: 'Text', text: 'no match' })).toBeDefined()
})

test('a pick saves the theme; the menu marks it at once and stays on Themes with its filter', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {}) // a Theme's glass checks for tmux
  const seen = host(on)
  const pane = await openTop($, 'themes')
  await pane.input({ key: 'menu-filter', text: 'ever', kind: 'change' })
  await pane.press({ key: 'theme-everforest' })
  await clock.settle()
  expect(seen.store.settings).toEqual({ theme: 'everforest' })
  expect(seen.closes).toEqual([])
  expect((await pane.find({ type: 'Input', key: 'menu-filter' }))?.props.value).toBe('ever')
  expect(await rowsOf(pane)).toEqual(['Everforest ●'])
})

test('picking the current Theme writes nothing', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  await (await openTop($, 'themes')).press({ key: 'theme-inherit' })
  await clock.settle()
  expect(seen.store.settings).toBeUndefined()
})

test('a refused pick toasts the deny, even with agent toasts off', { options: { agents_toasts: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const toasts: string[] = []
  host(on, { deny: 'locked by policy', toasts })
  await (await openTop($, 'themes')).press({ key: 'theme-everforest' })
  await clock.settle()
  expect(toasts).toEqual(["Can't switch the Sidebar theme to everforest: locked by policy"])
})

// Esc.

const BACKS: { name: string; menu: MenuState; parent: Partial<MenuState> & { ring: string } }[] = [
  { name: 'themes', menu: { level: 'themes', filter: 'x', picks: { top: 'row-themes' } }, parent: { level: 'top', ring: 'row-themes' } },
  { name: 'plugins, opened from Sequence', menu: { level: 'plugins', filter: '', picks: { top: 'row-sequence' } }, parent: { level: 'top', ring: 'row-sequence' } },
  { name: 'one plugin', menu: { level: 'plugin', filter: '', picks: { top: 'row-plugins' }, focus: 'mcp', ring: 'setting-mcp_start_state' }, parent: { level: 'plugins', ring: 'plugin-mcp' } },
  { name: 'the question of Reset all', menu: { level: 'top', filter: '', picks: {}, ring: 'row-reset', asking: true }, parent: { level: 'top', ring: 'row-reset' } },
]
for (const { name, menu, parent } of BACKS) {
  test(`Esc in ${name} goes back to the row just left and takes the keys back`, async () => {
    const state: { menu?: MenuState } = { menu }
    const opens: PaneOpenArgs[] = []
    const focuses: Focus[] = []
    expect(await esc(state, { opens, focuses })).toEqual({ deny: expect.any(String) })
    expect(state.menu).toMatchObject({ ...parent, filter: '' })
    expect(state.menu?.asking).toBeUndefined()
    // The deny hands the keys to the prompt: the menu opens again to take them back,
    // then moves the ring, which keeps its index through the open (#238).
    expect(opens).toEqual([OPEN])
    expect(focuses).toEqual([{ requestId: 'ctui', key: parent.ring, opensBefore: 1 }])
  })
}

test('Esc at the top closes', async () => {
  expect(await esc({ menu: { level: 'top', filter: '', picks: {} } })).toBe('closed')
})

// The menu's level can't be read, so Esc can't step back: the menu closes
// rather than leave the person in a pane whose keys no longer work.
test('with the menu read refused, Esc in a submenu closes the menu', async () => {
  const state: { menu?: MenuState } = { menu: { level: 'plugins', filter: '', picks: { top: 'row-plugins' } } }
  const closes: string[] = []
  const close = () => (closes.push('ctui'), 'closed')
  expect(await callHook('ui.close', { id: 'ctui', origin: { kind: 'person' } }, close, state, { refuse: 'refused by another mod' })).toBe('closed')
  expect(closes).toEqual(['ctui'])
})

// Plugins.

const EYE = '\u{f06e}'
const EYE_SLASH = '\u{f070}'
const titlesOf = async (pane: Pane) => (await rowsOf(pane, 'plugin-')).map((row) => /^. (?<title>.*?)( ▲ ▼)?( •)? \w+ ›$/u.exec(row)?.groups?.title)

test('Plugins lists each section in the saved order: an eye, its title, its start state, and the move signs on the selected row', { options: { order: 'mcp', todo_enable: false, limits_folded: true } }, async ($, on) => {
  host(on)
  const pane = await openTop($, 'plugins')
  expect(await pane.find({ type: 'Text', text: /^Settings/ })).toMatchObject({ text: 'Settings › Plugins' })
  expect(await rowsOf(pane)).toEqual([
    `${EYE} MCP ▲ ▼ last ›`,
    `${EYE} Context last ›`,
    `${EYE} Speed last ›`,
    `${EYE} Limits folded ›`,
    `${EYE_SLASH} Todo last ›`,
    `${EYE} Skills last ›`,
    `${EYE} Agents & shells last ›`,
  ])
  expect(await hintsOf(pane)).toBe('↑↓ select  enter settings  x on/off  k/j move  esc back')
})

test('a click on the eye turns a plugin on or off at once', { options: { todo_enable: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  const pane = await openTop($, 'plugins')
  await pane.pointer({ ...CLICK, x: 1, in: 'item-plugin-todo' })
  await clock.settle()
  expect(seen.store.settings).toEqual({ todo_enable: true })
  expect(await textAt(pane, 'plugin-todo')).toStartWith(EYE)
  await pane.pointer({ ...CLICK, x: 1, in: 'item-plugin-todo' })
  await clock.settle()
  expect(seen.store.settings).toEqual({ todo_enable: false })
  expect(await textAt(pane, 'plugin-todo')).toStartWith(EYE_SLASH)
  expect(seen.closes).toEqual([])
})

test('a click on ▼ moves the row, saving each move, and keeps the ring on it', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  const pane = await openTop($, 'plugins')
  for (let i = 0; i < 2; i++) {
    await clickText(pane, 'plugin-context', '▼')
    await clock.advance(100)
  }
  expect(await titlesOf(pane)).toEqual(['Speed', 'Limits', 'Context', 'Todo', 'Skills', 'MCP', 'Agents & shells'])
  expect(await selectedOf(pane)).toEqual(['plugin-context'])
  expect(seen.focuses.at(-1)).toBe('plugin-context')
  expect(seen.store.settings).toEqual({ order: ['speed', 'limits', 'context', 'todo', 'skills', 'mcp', 'agents'] })
})

const CLICKS = [
  { name: 'the first cell of the drawn eye', x: 1, crumbs: 'Settings › Plugins', settings: { todo_enable: false } },
  { name: 'the second cell of the drawn eye', x: 2, crumbs: 'Settings › Plugins', settings: { todo_enable: false } },
  { name: 'the space between the eye and the title', x: 3, crumbs: 'Settings › Plugins › Todo', settings: undefined },
]
for (const { name, x, crumbs, settings } of CLICKS) {
  test(`a click on a section row: ${name}`, async ($, on) => {
    const clock = mock.clock(on)
    const seen = host(on)
    const pane = await openTop($, 'plugins')
    await pane.pointer({ ...CLICK, x, in: 'item-plugin-todo' })
    await clock.settle()
    await pane.redraw()
    expect((await pane.find({ type: 'Text', text: /^Settings/ }))?.text).toBe(crumbs)
    expect(seen.store.settings).toEqual(settings)
  })
}

test('the widest section row has two spaces after its eye and fits at 42 columns', async ($, on) => {
  host(on, { saved: { agents_start_state: 'expanded' } })
  await start($)
  const pane = await openTop($, 'plugins')
  await focus($, 'plugin-agents')
  await pane.redraw()
  const text = (await pane.findAll({ type: 'Text', in: 'item-plugin-agents' })).map((piece) => piece.text).join('')
  expect(text).toBe(` ${EYE}  Agents & shells▲ ▼  • expanded ›`)
  // One more cell always parts the title from the signs.
  expect(text.length + 1).toBeLessThanOrEqual(42 - 4 - 1)
})

test('a move keeps the saved ids ctui does not know, which have no row', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on, { saved: { order: ['context', 'acme.weather', 'speed', 'limits', 'todo', 'skills', 'mcp', 'agents'] } })
  await start($)
  const pane = await openTop($, 'sequence')
  expect(await titlesOf(pane)).toEqual(['Context', 'Speed', 'Limits', 'Todo', 'Skills', 'MCP', 'Agents & shells'])
  await focus($, 'plugin-limits')
  await pane.redraw()
  await clickText(pane, 'plugin-limits', '▲')
  await clock.advance(100)
  expect(seen.store.settings).toEqual({ order: ['context', 'acme.weather', 'limits', 'speed', 'todo', 'skills', 'mcp', 'agents'] })
})

// One plugin.

const LEVELS: { id: string; options: Record<string, boolean>; title: string; expected: string[] }[] = [
  { id: 'mcp', options: { mcp_enable: false }, title: 'MCP', expected: ['Start state ‹ last ›', 'Row limit 4'] },
  { id: 'skills', options: {}, title: 'Skills', expected: ['Start state ‹ last ›', 'Row limit 4'] },
  { id: 'todo', options: { todo_tools: false }, title: 'Todo', expected: ['Start state ‹ last ›', 'Task tools off'] },
  { id: 'agents', options: {}, title: 'Agents & shells', expected: ['Start state ‹ last ›', 'Row limit 4', 'Toasts on'] },
  { id: 'limits', options: {}, title: 'Limits', expected: ['Start state ‹ last ›', 'Cost off', 'Monthly cost'] },
  { id: 'context', options: {}, title: 'Context', expected: ['Start state ‹ last ›'] },
]
for (const { id, options, title, expected } of LEVELS) {
  test(`the settings of ${title}`, { options }, async ($, on) => {
    host(on)
    const pane = await openPlugin($, id)
    expect((await pane.find({ type: 'Text', text: /^Settings/ }))?.text).toBe(`Settings › Plugins › ${title}`)
    expect(await rowsOf(pane)).toEqual(expected)
    expect(await hintsOf(pane)).toBe('↑↓ select  enter/←→ change  r reset  esc back')
  })
}

// The person's `clicks` on MCP's fold arrow leave it as the new start state would not.
const STEPS = [
  { from: 'last', to: 'folded', shared: true, clicks: 1, before: '▼', after: '▶\uFE0E' },
  { from: 'folded', to: 'expanded', shared: false, clicks: 2, before: '▶\uFE0E', after: '▼' },
  { from: 'expanded', to: 'last', shared: false, clicks: 1, before: '▶\uFE0E', after: '▼' },
]
for (const { from, to, shared, clicks, before, after } of STEPS) {
  test(`Start state steps ${from} to ${to} and shows it at once, over an earlier click`, async ($, on) => {
    const clock = mock.clock(on)
    const seen = host(on, { saved: { mcp_start_state: from } })
    seen.store.folded = { mcp: shared }
    await start($)
    const sidebar = await $.ui.mount(SIDEBAR)
    const arrow = async () => (await sidebar.find({ in: 'fold-mcp' }))?.text
    for (let i = 0; i < clicks; i++) await sidebar.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'fold-mcp' })
    expect(await arrow()).toBe(before)
    await (await openPlugin($, 'mcp')).press({ key: 'setting-mcp_start_state' })
    await clock.settle()
    expect(seen.store.settings).toEqual({ mcp_start_state: to })
    await sidebar.redraw()
    expect(await arrow()).toBe(after)
  })
}

const VALUES: { name: string; id: string; option: string; saved: Record<string, unknown>; at: string; expected: unknown }[] = [
  { name: '‹ gives the previous value', id: 'skills', option: 'skills_row_limit', saved: { skills_row_limit: 8 }, at: '‹', expected: 7 },
  { name: '› gives the next value', id: 'skills', option: 'skills_row_limit', saved: { skills_row_limit: 20 }, at: '›', expected: 'all' },
  { name: 'the value does what Enter does', id: 'todo', option: 'todo_tools', saved: { todo_tools: true }, at: 'on', expected: false },
]
for (const { name, id, option, saved, at, expected } of VALUES) {
  test(`a click on ${name}`, async ($, on) => {
    const clock = mock.clock(on)
    const seen = host(on, { saved })
    await start($)
    const pane = await openPlugin($, id)
    await focus($, `setting-${option}`)
    await pane.redraw()
    await clickText(pane, `setting-${option}`, at)
    await clock.settle()
    expect(seen.store.settings).toEqual({ [option]: expected })
  })
}

// Resets.

const MARKS: { name: string; options: Record<string, string | boolean>; saved: Record<string, unknown>; option: string; row: string; note: string }[] = [
  { name: 'the default', options: {}, saved: { mcp_row_limit: 8 }, option: 'mcp_row_limit', row: 'Row limit • ‹ 8 ›', note: '• changed, reset: 4 (default)' },
  { name: 'the value of /config', options: { mcp_folded: true }, saved: { mcp_start_state: 'expanded' }, option: 'mcp_start_state', row: 'Start state • ‹ expanded ›', note: '• changed, reset: folded (/config)' },
  { name: 'nothing, with no saved value', options: { mcp_folded: true }, saved: {}, option: 'mcp_start_state', row: 'Start state ‹ folded ›', note: '' },
]
for (const { name, options, saved, option, row, note } of MARKS) {
  test(`the mark of a changed setting, and the help with ${name}`, { options }, async ($, on) => {
    mock.clock(on)
    host(on, { saved })
    await start($)
    const pane = await openPlugin($, 'mcp')
    await focus($, `setting-${option}`)
    expect(await textAt(pane, `setting-${option}`)).toBe(row)
    expect((await helpOf(pane))[1]).toBe(note)
  })
}

test('Reset all asks, then deletes the saved settings and keeps the saved fold state', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on, { saved: { mcp_enable: false, todo_tools: false, acme: 1 } })
  seen.store.folded = { mcp: true }
  await start($)
  await run($)
  const pane = await menu($)
  await focus($, 'row-reset')
  expect(await textAt(pane, 'row-reset')).toBe('Reset all 3 changed')
  await pane.press({ key: 'row-reset' })
  expect(await textAt(pane, 'row-reset')).toBe('Reset all enter: reset 3, esc: no')
  // A different row ends the question.
  await focus($, 'row-sidebar')
  await focus($, 'row-reset')
  expect(await textAt(pane, 'row-reset')).toBe('Reset all 3 changed')
  await pane.press({ key: 'row-reset' })
  await pane.press({ key: 'row-reset' })
  await clock.settle()
  expect(seen.store).toEqual({ settings: {}, folded: { mcp: true } })
  expect(await textAt(pane, 'row-reset')).toBe('Reset all 0 changed')
  expect(await textAt(pane, 'row-plugins')).toBe('Sidebar plugins 7/7 ›')
  // With nothing saved, Enter asks nothing.
  await pane.press({ key: 'row-reset' })
  expect(await textAt(pane, 'row-reset')).toBe('Reset all 0 changed')
})

// The row `Sidebar`.

test('Sidebar off closes the pane, /ctui still opens the menu, and on opens the pane again behind it', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on, { focused: 'sidebar' })
  await start($)
  await run($)
  const pane = await menu($)
  seen.panes.length = 0
  await pane.press({ key: 'row-sidebar' })
  await clock.settle()
  expect(seen.store.settings).toEqual({ sidebar: false })
  expect(seen.panes).toEqual(['close sidebar'])
  await run($)
  expect(seen.panes).toEqual(['close sidebar', 'open ctui'])
  await pane.press({ key: 'row-sidebar' })
  await clock.settle()
  expect(seen.store.settings).toEqual({ sidebar: true })
  expect(seen.panes).toEqual(['close sidebar', 'open ctui', 'open sidebar'])
})

// The width.

// Claude Code gives a docked pane the columns of the transcript, so the
// terminal's are those plus the pane's body and its rule.
test('the open menu follows the width of the terminal, stays in front of the Sidebar, and asks for no keys', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on, { sidebar: { isPlaced: true } })
  await run($)
  seen.opens.length = 0
  const draw = async (transcript: number, bodyColumns: number) => {
    const pane = await $.ui.mount({
      plugin: 'ctui',
      surface: 'terminal',
      component: 'Pane',
      requestId: 'ctui',
      props: { title: 'Settings', isFocused: true, bodyColumns, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
      viewport: { columns: transcript, rows: 40, isFullscreen: true },
    })
    await clock.settle()
    await pane.unmount()
  }
  await draw(127, 42) // widened to 170 columns
  await draw(116, 53) // drawn at the new width
  await draw(96, 53) // narrowed to 150
  const { focus: _, ...unfocused } = OPEN
  expect(seen.opens.filter(({ id }) => id === 'ctui')).toEqual([{ ...unfocused, columns: 53 }, { ...unfocused, columns: 42 }])
  expect(seen.opens.map(({ id, columns }) => [id, columns])).toEqual([['ctui', 53], ['sidebar', 53], ['ctui', 42], ['sidebar', 42]])
})

// Monthly cost.

test('Monthly cost is a field with the saved value, its label drawn like a row', async ($, on) => {
  host(on)
  const pane = await openPlugin($, 'limits')
  const field = await pane.find({ type: 'Input', key: 'menu-monthly-0' })
  expect(field?.props.value).toBe('100')
  expect(field?.props.label).toBeUndefined()
  await pane.pointer({ type: 'enter', x: 2, y: 0, in: 'item-menu-monthly-0' })
  expect(await selectedOf(pane)).toEqual(['menu-monthly-0'])
  expect(await helpOf(pane)).toEqual(['USD, enter saves. 0 is no limit.', ''])
})

test('Monthly cost saves a number on Enter, 0 (no limit) included; a blank one toasts', { options: { agents_toasts: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const toasts: string[] = []
  const seen = host(on, { toasts })
  const pane = await openPlugin($, 'limits')
  await pane.input({ key: 'menu-monthly-0', text: ' 250 ' })
  expect(seen.store.settings).toEqual({ limits_cost_monthly: 250 })
  await pane.input({ key: 'menu-monthly-0', text: '0' })
  expect(seen.store.settings).toEqual({ limits_cost_monthly: 0 })
  await pane.input({ key: 'menu-monthly-0', text: '  ' })
  await clock.settle()
  expect(seen.store.settings).toEqual({ limits_cost_monthly: 0 })
  expect(toasts).toEqual(['Can\'t set the monthly cost: "  " isn\'t a number of 0 or more'])
})

for (const text of ['100abc', '-5']) {
  test(`a Monthly cost of ${text} toasts and saves nothing; a new field shows the saved value`, { options: { agents_toasts: false } }, async ($, on) => {
    const clock = mock.clock(on)
    const toasts: string[] = []
    const seen = host(on, { toasts })
    const pane = await openPlugin($, 'limits')
    await clock.advance(100)
    seen.focuses.length = 0
    await pane.input({ key: 'menu-monthly-0', text })
    await clock.advance(200)
    expect(seen.store.settings).toBeUndefined()
    expect(toasts).toEqual([`Can't set the monthly cost: "${text}" isn't a number of 0 or more`])
    expect((await pane.find({ type: 'Input', key: 'menu-monthly-1' }))?.props.value).toBe('100')
    // The ring leaves the new field's index and comes back, so the cursor lands after the value.
    expect(seen.focuses).toEqual(['setting-limits_cost', 'menu-monthly-1'])
  })
}

// The keys. The test kit raises no `ui.key`, so ctui's own hooks run on a `$`
// that holds the store, the state, the panes and a clock, from a session that started.

type KeyWorld = { menu?: MenuState; saved?: Record<string, unknown>; options?: PluginOptions; panes?: string[]; focused?: string; deny?: string; refuse?: string; bodyRows?: number }
async function pressKeys(world: KeyWorld, keys: readonly string[], site: { component: 'Pane' | 'Prompt'; requestId: string } = { component: 'Pane', requestId: 'ctui' }) {
  const seen = { settings: world.saved ?? {}, menu: world.menu, panes: [] as string[], focuses: [] as string[], toasts: [] as string[], wentOn: [] as string[] }
  const open = new Set(world.panes ?? ['sidebar', 'ctui'])
  const hooks: { event: string; matcher: Record<string, unknown>; run: (...args: unknown[]) => unknown }[] = []
  const record = (event: string, matcher: unknown, run?: (...args: unknown[]) => unknown) =>
    hooks.push(run ? { event, matcher: matcher as Record<string, unknown>, run } : { event, matcher: {}, run: matcher as () => unknown })
  register(record as unknown as On, world.options ?? {})
  const timers: { at: number; run: () => unknown }[] = []
  let now = 0
  let refusal: string | undefined // of each read of the menu's state, while a key is handled
  const settle = async () => {
    // Work that ctui does not await ends in a few turns of the queue.
    for (let i = 0; i < 200; i++) await Promise.resolve()
  }
  const element = (type: string) => (props: object) => ({ type, props })
  const $ = {
    plugin: { root: '/ctui' },
    fs: {
      read: async (path: string) => {
        const slug = /\/themes\/([\w-]+)\.json$/.exec(path)?.[1]
        return JSON.stringify(slug ? { name: NAMES[slug], overrides: {} } : { userConfig: { theme: { options: OPTIONS } } })
      },
    },
    env: { get: async () => undefined, set: async () => ({}) },
    clock: {
      after: (ms: number, run: () => unknown) => void timers.push({ at: now + ms, run }),
      every: () => ({ cancel: () => undefined }),
      now: async () => now,
      sleep: async () => undefined,
    },
    state: {
      get: async ({ key }: { key: string }) => {
        if (key === 'menu' && refusal) throw new Error(refusal)
        return { value: key === 'menu' ? seen.menu : undefined }
      },
      set: async ({ key }: { key: string }, value: unknown) => void (key === 'menu' && (seen.menu = value as MenuState)),
    },
    store: {
      get: async (key: string, args?: object) => {
        const value = key === 'settings' ? seen.settings : undefined
        return args ? { value, version: 1 } : value
      },
      set: async (_: string, value: Record<string, unknown>) => {
        if (world.deny) throw new Error(world.deny)
        seen.settings = value
        return { isSet: true }
      },
    },
    command: { register: async () => ({}), list: async () => [] },
    session: { usage: async () => ({ context: { window: 200000 }, rateLimits: [] }), messages: async () => [] },
    ui: {
      resolve: () => ({ Box: element('Box'), Text: element('Text'), Button: element('Button'), Input: element('Input'), Client: element('Client') }),
      invalidate: () => undefined,
      panes: async () => [...open].map((id) => ({ id, isFocused: id === world.focused })),
      open: async ({ id }: PaneOpenArgs) => (seen.panes.push(`open ${id}`), open.add(id), { isPlaced: true }),
      close: async ({ id }: { id: string }) => (seen.panes.push(`close ${id}`), open.delete(id)),
      focus: async ({ key }: { key: string }) => void seen.focuses.push(key),
      toast: async (text: string) => void seen.toasts.push(text),
    },
  }
  const raise = async (event: string, e: Record<string, unknown>, next: (e: unknown) => unknown) => {
    const hook = hooks.find((held) => held.event === event && Object.entries(held.matcher).every(([key, value]) => (Array.isArray(value) ? value.includes(e[key]) : value === e[key])))
    await (hook ? hook.run($, e, next) : next(e))
    await settle()
  }
  await raise('session.start', {}, () => ({}))
  for (const key of keys) {
    // The engine draws the menu before each key.
    if (seen.menu) {
      const props = { placement: 'dock', bodyColumns: 42, scroll: { bodyRows: world.bodyRows ?? 30 } }
      await raise('ui.render', { component: 'Pane', requestId: 'ctui', surface: 'terminal', props }, () => ({}))
    }
    refusal = world.refuse
    await raise('ui.key', { ...site, key }, () => (seen.wentOn.push(key), {}))
    refusal = undefined
    for (let timer; (timer = timers.sort((a, b) => a.at - b.at).shift()); ) {
      now = timer.at
      await timer.run()
      await settle()
    }
  }
  return seen
}

const at = (level: MenuState['level'], ring: string, focus?: string): MenuState => ({ level, filter: '', picks: {}, ring, ...(focus && { focus }) })

test('ctrl+x then k opens the menu from the prompt, and closes it', async () => {
  const site = { component: 'Prompt', requestId: 'site:prompt' } as const
  const seen = await pressKeys({ panes: ['sidebar'] }, ['ctrl+x k', 'ctrl+x k'], site)
  expect(seen.panes).toEqual(['open sidebar', 'open ctui', 'close ctui'])
  expect(seen.wentOn).toEqual([])
})

test('while the Sidebar has the keyboard, ctrl+x then k opens the menu in front of it', async () => {
  const seen = await pressKeys({ panes: ['sidebar'], focused: 'sidebar' }, ['ctrl+x k'], { component: 'Pane', requestId: 'sidebar' })
  expect(seen.panes).toEqual(['close sidebar', 'open ctui', 'open sidebar'])
})

const SAVES: { name: string; menu: MenuState; keys: string[]; saved?: Record<string, unknown>; expected: Record<string, unknown> }[] = [
  { name: 'space gives the next value', menu: at('plugin', 'setting-limits_cost', 'limits'), keys: ['space'], saved: { limits_cost: 'on' }, expected: { limits_cost: 'off' } },
  { name: '→ goes around after the last value', menu: at('plugin', 'setting-mcp_row_limit', 'mcp'), keys: ['right'], saved: { mcp_row_limit: 'all' }, expected: { mcp_row_limit: 1 } },
  { name: '← goes around before the first value', menu: at('plugin', 'setting-agents_row_limit', 'agents'), keys: ['left'], saved: { agents_row_limit: 1 }, expected: { agents_row_limit: 'all' } },
  { name: '← turns a flag', menu: at('plugin', 'setting-agents_toasts', 'agents'), keys: ['left'], expected: { agents_toasts: false } },
  { name: '← steps the Cost back', menu: at('plugin', 'setting-limits_cost', 'limits'), keys: ['left', 'left'], expected: { limits_cost: 'auto' } },
  { name: 'x turns a plugin off', menu: at('plugins', 'plugin-todo'), keys: ['x'], expected: { todo_enable: false } },
  { name: 'j moves a plugin down at each press', menu: at('plugins', 'plugin-context'), keys: ['j', 'j'], expected: { order: ['speed', 'limits', 'context', 'todo', 'skills', 'mcp', 'agents'] } },
  { name: 'k at the top saves nothing', menu: at('plugins', 'plugin-context'), keys: ['k'], expected: {} },
  { name: 'r deletes one saved value', menu: at('plugin', 'setting-mcp_row_limit', 'mcp'), keys: ['r'], saved: { mcp_row_limit: 8, acme: 1 }, expected: { acme: 1 } },
  { name: 'r on a plugin resets only its on and off', menu: at('plugins', 'plugin-mcp'), keys: ['r'], saved: { mcp_enable: false, mcp_row_limit: 9 }, expected: { mcp_row_limit: 9 } },
  { name: 'r on Sequence resets the sequence', menu: at('top', 'row-sequence'), keys: ['r'], saved: { order: ['mcp'], theme: 'everforest' }, expected: { theme: 'everforest' } },
  { name: 'r on Themes resets the Theme', menu: at('top', 'row-themes'), keys: ['r'], saved: { order: ['mcp'], theme: 'everforest' }, expected: { order: ['mcp'] } },
  { name: 'r on Reset all does nothing', menu: at('top', 'row-reset'), keys: ['r'], saved: { acme: 1 }, expected: { acme: 1 } },
  { name: 'r in the Monthly cost field resets it', menu: at('plugin', 'menu-monthly-0', 'limits'), keys: ['r'], saved: { limits_cost_monthly: 250 }, expected: {} },
]
for (const { name, menu, keys, saved, expected } of SAVES) {
  test(name, async () => {
    const seen = await pressKeys({ menu, ...(saved && { saved }) }, keys)
    expect(seen.settings).toEqual(expected)
    expect(seen.wentOn).toEqual([])
  })
}

const FIELDS: { name: string; menu: MenuState; keys: string[] }[] = [
  { name: 'the Themes filter', menu: at('themes', 'menu-filter'), keys: ['x', 'k', 'j', 'r', 'space', 'left', 'right'] },
  { name: 'the Monthly cost field', menu: at('plugin', 'menu-monthly-0', 'limits'), keys: ['x', 'k', 'j', 'space', 'left', 'right'] },
]
for (const { name, menu, keys } of FIELDS) {
  test(`in ${name}, the keys of a text go on to the field`, async () => {
    const seen = await pressKeys({ menu, saved: { theme: 'everforest', limits_cost_monthly: 250 } }, keys)
    expect(seen.wentOn).toEqual(keys)
    expect(seen.settings).toEqual({ theme: 'everforest', limits_cost_monthly: 250 })
  })
}

for (const key of ['up', 'down', 'x', 'space', 'r']) {
  test(`with the state of the menu refused, ${key} goes on to the engine and changes nothing`, async () => {
    const seen = await pressKeys({ menu: at('plugins', 'plugin-context'), saved: { context_enable: false }, refuse: 'refused by another mod' }, [key])
    expect(seen.wentOn).toEqual([key])
    expect(seen.settings).toEqual({ context_enable: false })
    expect(seen.focuses).toEqual([])
  })
}

test('after a reset, a new Monthly cost field takes the ring by way of Cost', async () => {
  const seen = await pressKeys({ menu: at('plugin', 'menu-monthly-0', 'limits'), saved: { limits_cost_monthly: 250 } }, ['r'])
  expect(seen.focuses).toEqual(['setting-limits_cost', 'menu-monthly-1'])
})

const ARROWS: { name: string; menu: MenuState; key: string; bodyRows?: number; focuses: string[]; wentOn: string[] }[] = [
  { name: '↑ on the first row selects the last', menu: at('top', 'row-plugins'), key: 'up', focuses: ['row-reset'], wentOn: [] },
  { name: '↓ on the last row selects the first', menu: at('top', 'row-reset'), key: 'down', focuses: ['row-plugins'], wentOn: [] },
  { name: '↓ goes around between 2 rows', menu: at('plugin', 'setting-todo_tools', 'todo'), key: 'down', focuses: ['setting-todo_start_state'], wentOn: [] },
  { name: '↑ on the filter selects the last Theme', menu: at('themes', 'menu-filter'), key: 'up', focuses: ['theme-tokyo-night'], wentOn: [] },
  { name: 'between the ends, the engine moves the ring', menu: at('top', 'row-plugins'), key: 'down', focuses: [], wentOn: ['down'] },
  { name: 'ctui moves the ring to a row below the list window', menu: at('plugins', 'plugin-todo'), key: 'down', bodyRows: 17, focuses: ['plugin-skills'], wentOn: [] },
]
for (const { name, menu, key, bodyRows, focuses, wentOn } of ARROWS) {
  test(name, async () => {
    const seen = await pressKeys({ menu, ...(bodyRows && { bodyRows }) }, [key])
    expect(seen.focuses).toEqual(focuses)
    expect(seen.menu?.ring).toBe(focuses[0] ?? menu.ring)
    expect(seen.wentOn).toEqual(wentOn)
  })
}

test('a refused reset toasts and keeps the saved value', async () => {
  const seen = await pressKeys({ menu: at('plugin', 'setting-mcp_row_limit', 'mcp'), saved: { mcp_row_limit: 9 }, deny: 'locked' }, ['r'])
  expect(seen.toasts).toEqual(["Can't reset Row limit for mcp: locked"])
  expect(seen.settings).toEqual({ mcp_row_limit: 9 })
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`on ${surface}, the menu opens, goes a level down and saves a setting`, async ($, on) => {
    const clock = mock.clock(on)
    const seen = host(on, { surfaces: [surface] })
    await start($)
    await run($)
    expect(seen.opens.map(({ id }) => id)).toContain('ctui')
    const pane = await menuOn($, surface)
    const title = async () => (await pane.find({ type: 'Text', text: /^Settings/ }))?.text
    expect(await title()).toBe('Settings')
    await pane.press({ key: 'row-plugins' })
    expect(await title()).toBe('Settings › Plugins')
    await pane.press({ key: 'plugin-mcp' })
    expect(await title()).toBe('Settings › Plugins › MCP')
    await pane.press({ key: 'setting-mcp_row_limit' })
    await clock.settle()
    expect(seen.store.settings).toEqual({ mcp_row_limit: 5 })
  })
}

const CLI_ONLY = 'ctui works only in the Claude Code CLI. Open /ctui there.'
for (const surface of ['vscode', 'mobile'] as const) {
  test(`on ${surface}, /ctui names the CLI and opens nothing`, async ($, on) => {
    const seen = host(on, { surfaces: [surface] })
    expect(await run($)).toEqual({ text: CLI_ONLY })
    expect(seen.opens).toEqual([])
  })

  test(`on ${surface} beside a terminal, the menu shows only the text and the Sidebar is empty`, async ($, on) => {
    mock.clock(on)
    const seen = host(on, { surfaces: ['terminal', surface] })
    await start($)
    await run($)
    expect(seen.opens.map(({ id }) => id)).toContain('ctui')
    const pane = await menuOn($, surface)
    expect((await pane.findAll({ type: 'Text' })).map(({ text }) => text)).toEqual([CLI_ONLY])
    expect(await pane.findAll({ type: 'Button' })).toEqual([])
    const sidebar = await $.ui.mount({ ...SIDEBAR, surface: surface as 'terminal' })
    expect(await sidebar.findAll({ type: 'Text' })).toEqual([])
    expect(await sidebar.findAll({ type: 'Client' })).toEqual([])
  })
}

const FAILURES: { change: Change; expected: string }[] = [
  { change: { set: { key: 'mcp_enable', value: false } }, expected: "Can't disable mcp: locked" },
  { change: { set: { key: 'todo_enable', value: true } }, expected: "Can't enable todo: locked" },
  { change: { set: { key: 'order', value: ['mcp', 'context'] } }, expected: "Can't save the Sidebar order: locked" },
  { change: { set: { key: 'theme', value: 'tokyo' } }, expected: "Can't switch the Sidebar theme to tokyo: locked" },
  { change: { set: { key: 'limits_start_state', value: 'folded' } }, expected: "Can't change Start state for limits: locked" },
  { change: { set: { key: 'limits_cost', value: 'on' } }, expected: "Can't change Cost: locked" },
  { change: { reset: ['order'] }, expected: "Can't reset the sequence: locked" },
  { change: { reset: 'all' }, expected: "Can't reset the settings: locked" },
]
for (const { change, expected } of FAILURES) {
  test(`the toast of a failed save names the change: ${expected}`, () => {
    expect(failedText(change, 'locked')).toBe(expected)
  })
}

const MOVES = [
  { name: 'up at the top holds', id: 'a', by: -1, expected: ['a', 'x.y', 'b', 'c'] },
  { name: 'down passes the next shown id', id: 'a', by: 1, expected: ['x.y', 'b', 'a', 'c'] },
  { name: 'up passes the previous shown id', id: 'b', by: -1, expected: ['b', 'a', 'x.y', 'c'] },
  { name: 'down at the end holds', id: 'c', by: 1, expected: ['a', 'x.y', 'b', 'c'] },
] as const
for (const { name, id, by, expected } of MOVES) {
  test(`a move among the shown ids: ${name}`, () => {
    expect(moveId(['a', 'x.y', 'b', 'c'], id, by, ['a', 'b', 'c'])).toEqual([...expected])
  })
}
