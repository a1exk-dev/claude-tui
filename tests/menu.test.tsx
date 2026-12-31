import type { Chunk, ConfigRow, On, PaneOpenArgs } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

import { failedText, moveId, takenBy } from '../hooks/menu'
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

type World = { rows?: ConfigRow[]; list?: string; saved?: Record<string, unknown>; deny?: string; register?: string; toasts?: string[] }

// The world beneath the plugin: files, `/config` rows (none under `claude -p`),
// the store, the command registry, toasts, and the panes opened and closed.
function host(on: On, world: World = {}) {
  const seen = {
    store: {} as Record<string, unknown>, // `settings` is what the menu saved
    opens: [] as PaneOpenArgs[],
    closes: [] as string[],
    registered: [] as unknown[],
  }
  on('fs.read', (_, e) => {
    const slug = /\/themes\/([\w-]+)\.json$/.exec(e.path)?.[1]
    if (slug) return { value: JSON.stringify({ name: NAMES[slug], base: 'dark', overrides: {} }) }
    return { value: JSON.stringify({ userConfig: { theme: { options: OPTIONS } } }) }
  })
  on('config.list', () => (world.list === undefined ? { value: world.rows ?? [THEME_ROW] } : { deny: world.list }))
  if (world.saved) seen.store.settings = world.saved
  answerStore(on, { entries: seen.store, ...(world.deny !== undefined && { deny: world.deny }) })
  on('command.register', (_, e) => {
    seen.registered.push(e)
    return world.register === undefined ? { value: { command: e.name } } : { deny: world.register }
  })
  on('ui.open', (_, e) => {
    seen.opens.push(e)
    return { value: { isPlaced: true } }
  })
  on('ui.close', (_, e) => {
    seen.closes.push(e.id)
    return { value: undefined }
  })
  on('ui.toast', (_, e) => {
    world.toasts?.push(e.text)
    return { value: undefined }
  })
  // The kit's own `$.ui.focus` names ctui's element, which a hook with no `plugin` doesn't hear.
  on('ui.focus', { plugin: '*' }, () => ({}))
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

const menu = ($: Engine, placement: 'dock' | 'inline' | 'widget' = 'dock') =>
  $.ui.mount({
    plugin: 'ctui',
    surface: 'terminal',
    component: 'Pane',
    requestId: 'ctui',
    props: {
      title: 'Settings',
      isFocused: true,
      bodyColumns: 42,
      placement,
      scroll: { offset: 0, bodyRows: 30 },
      view: {},
    },
  })

type Pane = Awaited<ReturnType<typeof menu>>
type Node = { type?: string; key?: string; props?: Record<string, unknown>; children?: unknown[] }

// What each Text in `node` shows, outermost first: a row's lead, label and value.
const cellsOf = (node: Node): string[] =>
  node.type === 'Text'
    ? [(node.children ?? []).map((child) => (typeof child === 'string' ? child : cellsOf(child as Node).join(''))).join('')]
    : (node.children ?? []).flatMap((child) => (typeof child === 'string' ? [] : cellsOf(child as Node)))

// The menu's rows whose `›` Button's key starts with `prefix`, as their cells.
const rowsOf = async (pane: Pane, prefix: string) =>
  (await pane.findAll({ type: 'Box' }))
    .filter(({ children }) => {
      const [first] = children as Node[]
      return first?.type === 'Button' && String(first.key ?? first.props?.key).startsWith(prefix)
    })
    .map((row) => cellsOf(row as Node))

// The Theme rows' slugs, in order.
const themesOf = async (pane: Pane) =>
  (await pane.findAll({ type: 'Button' })).flatMap(({ key }) => (key?.startsWith('theme-') ? [key.slice('theme-'.length)] : []))

// The footer: the `key: label` pairs under the `─` rule.
const footerOf = async (pane: Pane) => (await pane.findAll({ type: 'Box', text: /^↑↓: move|^type: filter/ })).at(-1)?.text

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
async function callHook(event: 'ui.close' | 'ui.press' | 'ui.input' | 'ui.focus', e: unknown, next: () => unknown, state: { menu?: MenuState }, { opens = [], focuses = [], refuse }: Recorders = {}) {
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

// The person's Enter on the ringed `element` of the menu.
const enter = (state: { menu?: MenuState }, element: string, focuses: Focus[]) =>
  callHook('ui.press', { component: 'Pane', requestId: 'ctui', plugin: 'ctui', element }, () => ({}), state, { focuses })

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
  expect(await rowsOf(pane, 'row-')).toEqual([
    ['Plugins', '5/6 ›'],
    ['Themes', 'Tokyo Night ›'],
  ])
  // The ring starts on Plugins.
  expect((await pane.find({ type: 'Button', key: 'row-plugins' }))?.props.autoFocus).toBe(true)
  expect(await footerOf(pane)).toBe('↑↓: move · enter: open · esc: close')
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
  expect(await rowsOf(pane, 'row-')).toEqual([
    ['Plugins', '6/6 ›'],
    ['Themes', 'inherit ›'],
  ])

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

test('the ring never lands on the hidden hotkeys', async ($, on) => {
  host(on)
  await openPlugins($)
  for (const element of ['menu-toggle', 'menu-up', 'menu-down']) {
    expect(await $.ui.focus({ component: 'Pane', requestId: 'ctui', plugin: 'ctui', element, origin: { kind: 'person' } })).toEqual({ deny: expect.any(String) })
  }
})

// The ring gate and the Sidebar's close gate decide before any read, so
// a refused read changes neither.
test('with the menu read refused, the ring still never lands on the hidden hotkeys', async ($, on) => {
  let refused = false
  on('state.get', (_, e, next) => (refused && e.key === 'menu' ? { deny: 'refused by another mod' } : next(e)))
  host(on)
  await openPlugins($)
  refused = true
  for (const element of ['menu-toggle', 'menu-up', 'menu-down']) {
    expect(await $.ui.focus({ component: 'Pane', requestId: 'ctui', plugin: 'ctui', element, origin: { kind: 'person' } })).toEqual({ deny: expect.any(String) })
  }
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

// Another mod refusing ctui's menu read costs only a pending Plugins order.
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

const openThemes = async ($: Engine) => {
  await run($)
  const pane = await menu($)
  await pane.press({ key: 'row-themes' })
  return pane
}

// The engine draws an Input's label in the terminal's color, so the menu draws a field's label as its own Text (#248).
test('Themes: a filter labelled like a row, then inherit and the Themes by name A–Z, the current one marked', { options: { theme: 'tokyo-night' } }, async ($, on) => {
  host(on)
  mock.env(on, {}) // a Theme's glass checks for tmux
  const pane = await openThemes($)
  expect(await pane.find({ type: 'Text', text: /^Settings/ })).toMatchObject({ text: 'Settings › Themes' })
  const field = await pane.find({ type: 'Input', key: 'menu-filter' })
  expect(field?.props).toMatchObject({ autoFocus: true, placeholder: 'type to filter' })
  expect(field?.props.label).toBeUndefined()
  expect(await rowsOf(pane, 'theme-')).toEqual([['inherit'], ['Catppuccin'], ['Everforest'], ['Tokyo Night', '●']])
  expect((await pane.find({ type: 'Text', text: '●' }))?.props.color).toBe('suggestion')
  expect(await footerOf(pane)).toBe('type: filter · ↑↓: move · enter: pick · esc: back')
  await $.ui.focus({ component: 'Pane', requestId: 'ctui', plugin: 'ctui', element: 'menu-filter', origin: { kind: 'person' } })
  await pane.redraw()
  expect(await pane.find({ type: 'Text', text: /^filter $/ })).toMatchObject({ props: { color: 'suggestion', bold: true } })
  await $.ui.focus({ component: 'Pane', requestId: 'ctui', plugin: 'ctui', element: 'theme-inherit', origin: { kind: 'person' } })
  await pane.redraw()
  expect(await pane.find({ type: 'Text', text: /^filter $/ })).toMatchObject({ props: { color: 'text', bold: false } })
})

// The ring keeps its index from the top level, where Themes is the second row,
// and the filter's autoFocus doesn't move it: the pick moves it (#239).
test('Enter on Themes puts the ring on the filter', async () => {
  const state: { menu?: MenuState } = { menu: { level: 'top', filter: '', picks: {}, ring: 'row-themes' } }
  const focuses: Focus[] = []
  await enter(state, 'row-themes', focuses)
  expect(state.menu).toMatchObject({ level: 'themes' })
  expect(focuses).toEqual([{ requestId: 'ctui', key: 'menu-filter', opensBefore: 0 }])
})

test('the Theme rows scroll with the ring, ↑ more and ↓ more marking what is cut off', async ($, on) => {
  host(on)
  await (await openThemes($)).unmount()
  // 15 body rows leave 2 Theme rows under the frame, the field and the footer.
  const short = await $.ui.mount({
    plugin: 'ctui',
    surface: 'terminal',
    component: 'Pane',
    requestId: 'ctui',
    props: { title: 'Settings', isFocused: true, bodyColumns: 42, placement: 'dock', scroll: { offset: 0, bodyRows: 15 }, view: {} },
  })
  expect(await themesOf(short)).toEqual(['inherit', 'catppuccin'])
  expect(await short.find({ type: 'Text', text: '↓ more' })).toBeDefined()
  await $.ui.focus({ component: 'Pane', requestId: 'ctui', plugin: 'ctui', element: 'theme-tokyo-night', origin: { kind: 'person' } })
  await short.redraw()
  expect(await themesOf(short)).toEqual(['everforest', 'tokyo-night'])
  expect(await short.find({ type: 'Text', text: '↑ more' })).toBeDefined()
  expect(await short.find({ type: 'Text', text: '↓ more' })).toBeUndefined()
  // The ringed row keeps the ring through a redraw.
  expect((await short.find({ type: 'Button', key: 'theme-tokyo-night' }))?.props.autoFocus).toBe(true)
  expect((await short.find({ type: 'Input', key: 'menu-filter' }))?.props.autoFocus).toBeUndefined()
})

test('the Theme window follows the ring above the current Theme', { options: { theme: 'tokyo-night' } }, async ($, on) => {
  host(on)
  mock.env(on, {}) // a Theme's glass checks for tmux
  await (await openThemes($)).unmount()
  const short = await $.ui.mount({
    plugin: 'ctui',
    surface: 'terminal',
    component: 'Pane',
    requestId: 'ctui',
    props: { title: 'Settings', isFocused: true, bodyColumns: 42, placement: 'dock', scroll: { offset: 0, bodyRows: 15 }, view: {} },
  })
  // It opens on the current Theme, then moves up with the ring.
  expect(await themesOf(short)).toEqual(['everforest', 'tokyo-night'])
  await $.ui.focus({ component: 'Pane', requestId: 'ctui', plugin: 'ctui', element: 'theme-catppuccin', origin: { kind: 'person' } })
  await short.redraw()
  expect(await themesOf(short)).toEqual(['inherit', 'catppuccin'])
})

test('the filter narrows the Themes on each keystroke; nothing left reads no match', async ($, on) => {
  host(on)
  const pane = await openThemes($)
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
  const pane = await openThemes($)
  await pane.input({ key: 'menu-filter', text: 'ever', kind: 'change' })
  await pane.press({ key: 'theme-everforest' })
  await clock.settle()
  expect(seen.store.settings).toEqual({ theme: 'everforest' })
  expect(seen.closes).toEqual([])
  await pane.redraw()
  expect((await pane.find({ type: 'Input', key: 'menu-filter' }))?.props.value).toBe('ever')
  expect(await rowsOf(pane, 'theme-')).toEqual([['Everforest', '●']])
})

test('picking the current Theme writes nothing', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  await (await openThemes($)).press({ key: 'theme-inherit' })
  await clock.settle()
  expect(seen.store.settings).toBeUndefined()
})

test('a refused pick toasts the deny, even with agent toasts off', { options: { agents_toasts: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const toasts: string[] = []
  host(on, { deny: 'locked by policy', toasts })
  await (await openThemes($)).press({ key: 'theme-everforest' })
  await clock.settle()
  expect(toasts).toEqual(["Can't switch the Sidebar theme to everforest: locked by policy"])
})

for (const level of ['themes', 'plugins'] as const) {
  test(`Esc in ${level} goes back to the top and takes the keys back; Esc at the top closes`, async () => {
    const state: { menu?: MenuState } = { menu: { level, filter: '', picks: { top: level } } }
    const opens: PaneOpenArgs[] = []
    const focuses: Focus[] = []
    expect(await esc(state, { opens, focuses })).toEqual({ deny: expect.any(String) })
    // The ring goes back to the row just left.
    expect(state.menu).toEqual({ level: 'top', filter: '', picks: { top: level }, ring: `row-${level}` })
    // The deny hands the keys to the prompt: the menu opens again to take them back,
    // then moves the ring, which keeps its index through the open (#238).
    expect(opens).toEqual([OPEN])
    expect(focuses).toEqual([{ requestId: 'ctui', key: `row-${level}`, opensBefore: 1 }])
    expect(await esc(state, { opens })).toBe('closed')
  })
}

// The menu's level can't be read, so Esc can't step back: the menu closes
// rather than leave the person in a pane whose keys no longer work.
test('with the menu read refused, Esc in a submenu closes the menu', async () => {
  const state: { menu?: MenuState } = { menu: { level: 'plugins', filter: '', picks: { top: 'plugins' } } }
  const closes: string[] = []
  const close = () => (closes.push('ctui'), 'closed')
  expect(await callHook('ui.close', { id: 'ctui', origin: { kind: 'person' } }, close, state, { refuse: 'refused by another mod' })).toBe('closed')
  expect(closes).toEqual(['ctui'])
})

// The Plugins screen (#176).

const openPlugins = async ($: Engine) => {
  await run($)
  const pane = await menu($)
  await pane.press({ key: 'row-plugins' })
  return pane
}

// The ring on a plugin's row, as the arrows move it.
const focusRow = ($: Engine, id: string) =>
  $.ui.focus({ component: 'Pane', requestId: 'ctui', plugin: 'ctui', element: `plugin-${id}`, origin: { kind: 'person' } })

// The Plugins rows' titles, in order.
const titlesOf = async (pane: Pane) => (await rowsOf(pane, 'plugin-')).map(([, title]) => title)

const EYE = '\u{f06e}  '
const EYE_SLASH = '\u{f070}  '

test('Plugins lists each section in the saved order: an eye when shown, its title, its start state; then the keys', { options: { order: 'mcp', todo_enable: false, limits_folded: true } }, async ($, on) => {
  host(on)
  const pane = await openPlugins($)
  expect(await pane.find({ type: 'Text', text: /^Settings/ })).toMatchObject({ text: 'Settings › Plugins' })
  expect(await rowsOf(pane, 'plugin-')).toEqual([
    [EYE, 'MCP', 'last ›'],
    [EYE, 'Context', 'last ›'],
    [EYE, 'Limits', 'folded ›'],
    [EYE_SLASH, 'Todo', 'last ›'],
    [EYE, 'Skills', 'last ›'],
    [EYE, 'Agents & shells', 'last ›'],
  ])
  expect((await pane.find({ type: 'Text', text: EYE_SLASH }))?.props.color).toBe('inactive')
  expect(await footerOf(pane)).toBe('↑↓: move · enter: settings · x: show/hide · k/j: move row · esc: back')
  // `x`, `k` and `j` are hotkeys, drawn nowhere.
  expect((await pane.findAll({ type: 'Button' })).map((button) => button.props.hotkey).filter(Boolean)).toEqual(['x', 'k', 'j'])
  expect((await pane.find({ type: 'Box', text: /^show\/hide/ }))?.props.display).toBe('none')
})

test('x turns the focused plugin on or off at once', { options: { todo_enable: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  const pane = await openPlugins($)
  await focusRow($, 'todo')
  await pane.press({ key: 'menu-toggle' })
  await clock.settle()
  expect(seen.store.settings).toEqual({ todo_enable: true })
  expect((await rowsOf(pane, 'plugin-')).find(([, title]) => title === 'Todo')?.[0]).toBe(EYE)
  expect(seen.closes).toEqual([])
})

test('k/j move the focused row, saving each move, and keep the ring on it', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  const pane = await openPlugins($)
  await focusRow($, 'context')
  await pane.press({ key: 'menu-down' })
  await pane.press({ key: 'menu-down' })
  await clock.advance(100)
  await pane.redraw()
  expect(await titlesOf(pane)).toEqual(['Limits', 'Todo', 'Context', 'Skills', 'MCP', 'Agents & shells'])
  expect((await pane.find({ type: 'Button', key: 'plugin-context' }))?.props.autoFocus).toBe(true)
  expect(seen.store.settings).toEqual({ order: ['limits', 'todo', 'context', 'skills', 'mcp', 'agents'] })
})

test('a move keeps the saved ids ctui does not know, which have no row', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on, { saved: { order: ['context', 'acme.weather', 'limits', 'todo', 'skills', 'mcp', 'agents'] } })
  await start($)
  const pane = await openPlugins($)
  expect(await titlesOf(pane)).toEqual(['Context', 'Limits', 'Todo', 'Skills', 'MCP', 'Agents & shells'])
  await focusRow($, 'limits')
  await pane.press({ key: 'menu-up' })
  await clock.advance(100)
  expect(seen.store.settings).toEqual({ order: ['limits', 'context', 'acme.weather', 'todo', 'skills', 'mcp', 'agents'] })
})

test('Enter opens a plugin’s screen, even off; Esc returns to its row', { options: { mcp_enable: false } }, async ($, on) => {
  host(on)
  const pane = await openPlugins($)
  await pane.press({ key: 'plugin-mcp' })
  expect(await pane.find({ type: 'Text', text: /^Settings/ })).toMatchObject({ text: 'Settings › Plugins › MCP' })
  const state: { menu?: MenuState } = { menu: { level: 'plugin', filter: '', picks: { top: 'plugins' }, focus: 'mcp', ring: 'setting-mcp_start_state' } }
  const focuses: Focus[] = []
  expect(await esc(state, { focuses })).toEqual({ deny: expect.any(String) })
  expect(state.menu).toMatchObject({ level: 'plugins', focus: 'mcp', ring: 'plugin-mcp' })
  expect(focuses).toEqual([{ requestId: 'ctui', key: 'plugin-mcp', opensBefore: 1 }])
})

// Plugin settings screens (#177).

const openPlugin = async ($: Engine, id: string) => {
  const pane = await openPlugins($)
  await pane.press({ key: `plugin-${id}` })
  return pane
}

const settingsOf = async (pane: Pane) => (await rowsOf(pane, 'setting-')).map((cells) => cells.join('  '))

test('Limits: Start state, Cost and a Monthly cost field labelled like a row, holding the saved value; then the keys', async ($, on) => {
  host(on)
  const pane = await openPlugin($, 'limits')
  expect(await pane.find({ type: 'Text', text: /^Settings/ })).toMatchObject({ text: 'Settings › Plugins › Limits' })
  expect(await settingsOf(pane)).toEqual(['Start state  last', 'Cost  off'])
  expect((await pane.find({ type: 'Button', key: 'setting-limits_start_state' }))?.props.autoFocus).toBe(true)
  const field = await pane.find({ type: 'Input', key: 'menu-monthly-0' })
  expect(field?.props.value).toBe('100')
  expect(field?.props.label).toBeUndefined()
  // The engine drew `Monthly cost: ` 2 cells in, so the value keeps its column at 16.
  expect((await pane.findAll({ type: 'Box', text: /^Monthly cost/ })).at(-1)?.props.paddingLeft).toBe(2)
  expect(await pane.find({ type: 'Text', text: /^Monthly cost/ })).toMatchObject({ text: 'Monthly cost'.padEnd(14), props: { color: 'text', bold: false } })
  expect(await footerOf(pane)).toBe('↑↓: move · enter: change · esc: back')
  await $.ui.focus({ component: 'Pane', requestId: 'ctui', plugin: 'ctui', element: 'menu-monthly-0', origin: { kind: 'person' } })
  await pane.redraw()
  expect(await pane.find({ type: 'Text', text: /^Monthly cost/ })).toMatchObject({ props: { color: 'suggestion', bold: true } })
})

test('every plugin gets Start state; Todo adds Task tools, Agents & shells Toasts', { options: { todo_tools: false } }, async ($, on) => {
  host(on)
  const rowsFor = async (id: string) => {
    const pane = await openPlugin($, id)
    const rows = await settingsOf(pane)
    await pane.unmount()
    return rows
  }
  expect(await rowsFor('mcp')).toEqual(['Start state  last'])
  expect(await rowsFor('todo')).toEqual(['Start state  last', 'Task tools  off'])
  expect(await rowsFor('agents')).toEqual(['Start state  last', 'Toasts  on'])
})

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

test('Task tools and Toasts flip', { options: { agents_toasts: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  const todo = await openPlugin($, 'todo')
  await todo.press({ key: 'setting-todo_tools' })
  await todo.unmount()
  await (await openPlugin($, 'agents')).press({ key: 'setting-agents_toasts' })
  await clock.settle()
  expect(seen.store.settings).toEqual({ todo_tools: false, agents_toasts: true })
})

for (const [from, to] of [
  ['auto', 'on'],
  ['on', 'off'],
  ['off', 'auto'],
] as const) {
  test(`Cost steps ${from} to ${to}`, { options: { limits_cost: from } }, async ($, on) => {
    const clock = mock.clock(on)
    const seen = host(on)
    await (await openPlugin($, 'limits')).press({ key: 'setting-limits_cost' })
    await clock.settle()
    expect(seen.store.settings).toEqual({ limits_cost: to })
  })
}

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
  test(`a Monthly cost of ${text} toasts and saves nothing; the field keeps the saved value`, { options: { agents_toasts: false } }, async ($, on) => {
    const clock = mock.clock(on)
    const toasts: string[] = []
    const seen = host(on, { toasts })
    const pane = await openPlugin($, 'limits')
    await pane.input({ key: 'menu-monthly-0', text })
    await clock.settle()
    expect(seen.store.settings).toBeUndefined()
    expect(toasts).toEqual([`Can't set the monthly cost: "${text}" isn't a number of 0 or more`])
    // A new field, holding the saved value.
    expect((await pane.find({ type: 'Input', key: 'menu-monthly-1' }))?.props.value).toBe('100')
  })
}

// The ring leaves the new field's index and comes back, so the cursor lands after the value.
test('after a refused Monthly cost, the ring goes to Cost, then to the new field', async () => {
  const state: { menu?: MenuState } = { menu: { level: 'plugin', filter: '', picks: { top: 'plugins' }, focus: 'limits', ring: 'menu-monthly-0' } }
  const focuses: Focus[] = []
  const e = { component: 'Pane', requestId: 'ctui', plugin: 'ctui', element: 'menu-monthly-0', kind: 'submit', value: '-5' }
  await callHook('ui.input', e, () => ({}), state, { focuses })
  expect(focuses.map(({ key }) => key)).toEqual(['setting-limits_cost', 'menu-monthly-1'])
})

const FAILURES = [
  { set: { key: 'mcp_enable', value: false }, expected: "Can't disable mcp: locked" },
  { set: { key: 'todo_enable', value: true }, expected: "Can't enable todo: locked" },
  { set: { key: 'order', value: ['mcp', 'context'] }, expected: "Can't save the Sidebar order: locked" },
  { set: { key: 'theme', value: 'tokyo' }, expected: "Can't switch the Sidebar theme to tokyo: locked" },
  { set: { key: 'limits_start_state', value: 'folded' }, expected: "Can't change Start state for limits: locked" },
  { set: { key: 'limits_cost', value: 'on' }, expected: "Can't change Cost: locked" },
]
for (const { set, expected } of FAILURES) {
  test(`the toast of a failed save names the change: ${set.key}`, () => {
    expect(failedText(set, 'locked')).toBe(expected)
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
