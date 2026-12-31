import type { Chunk, ConfigRow, ConfigSetInput, On, PaneOpenArgs } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

import { deniedText, moveId, takenBy } from '../hooks/menu'
import { register } from '../hooks/register'
import type { Menu } from '../types'

// Scenario: the `/ctui` menu (#173) through `$.command.run` and its pane, with
// this test's own `config.set` hook standing in for the engine's writer. A
// write reloads the mod; the test kit doesn't, so a test that needs the new
// option sets it with `options`, and `$.state` carries the menu as a reload does.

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

type World = { rows?: ConfigRow[]; list?: string; deny?: string; register?: string; toasts?: string[] }

// The world beneath the plugin: files, `/config` rows (none under `claude -p`),
// the writer, the command registry, toasts, and the panes opened and closed.
function host(on: On, world: World = {}) {
  const seen = {
    sets: [] as Pick<ConfigSetInput, 'key' | 'value'>[],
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
  on('config.set', (_, e) => {
    seen.sets.push({ key: e.key, value: e.value })
    return world.deny === undefined ? { value: e.value } : { deny: world.deny }
  })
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
// with a `$` holding the menu's state, the opens, the writes (each denied with
// `deny`, when given), the ring moves (each with the opens made before it) and
// a clock that runs every timer at once, soonest first; `inHook` gets the
// writes made before any timer ran. The test kit raises no `ui.close` for Esc
// and doesn't report the mod's own ring moves. The hook is the one on the pane
// `e` names, the menu's or the Sidebar's. With `refuse`, the first menu read,
// the one a gate decides on, rejects with it, as a read another mod refused does.
type MenuState = Menu
type Focus = { requestId: string; key: string; opensBefore: number }
type Recorders = { opens?: PaneOpenArgs[]; sets?: unknown[]; focuses?: Focus[]; inHook?: unknown[]; deny?: string; refuse?: string }
async function callHook(event: 'ui.close' | 'ui.press' | 'ui.input' | 'ui.focus', e: unknown, next: () => unknown, state: { menu?: MenuState }, { opens = [], sets = [], focuses = [], inHook = [], deny, refuse }: Recorders = {}) {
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
    config: {
      set: async (args: { key: string; value: unknown }) => {
        sets.push(args)
        return deny === undefined ? { value: args.value } : { deny }
      },
    },
  }
  const answer = await hook?.($, e, next)
  inHook.push(...sets)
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
  expect(seen.sets).toEqual([])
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
  const sidebar = await $.ui.mount({
    plugin: 'ctui',
    surface: 'terminal',
    component: 'Pane',
    requestId: 'sidebar',
    props: { title: 'Sidebar', isFocused: false, bodyColumns: 42, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  })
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
  const sidebar = await $.ui.mount({
    plugin: 'ctui',
    surface: 'terminal',
    component: 'Pane',
    requestId: 'sidebar',
    props: { title: 'Sidebar', isFocused: false, bodyColumns: 42, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  })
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

test('a pick writes the theme once; the menu stays on Themes with its filter', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  const pane = await openThemes($)
  await pane.input({ key: 'menu-filter', text: 'ever', kind: 'change' })
  await pane.press({ key: 'theme-everforest' })
  await clock.settle()
  expect(seen.sets).toEqual([{ key: 'ctui.theme', value: 'everforest' }])
  expect(seen.closes).toEqual([])
  // The reload's redraw reads the menu back from $.state.
  await pane.redraw()
  expect((await pane.find({ type: 'Input', key: 'menu-filter' }))?.props.value).toBe('ever')
  expect(await themesOf(pane)).toEqual(['everforest'])
})

test('picking the current Theme writes nothing', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  await (await openThemes($)).press({ key: 'theme-inherit' })
  await clock.settle()
  expect(seen.sets).toEqual([])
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

test('Plugins lists each section in the saved order: an eye when shown, its title, expanded or folded; then the keys', { options: { order: 'mcp', todo_enable: false, limits_folded: true } }, async ($, on) => {
  host(on)
  const pane = await openPlugins($)
  expect(await pane.find({ type: 'Text', text: /^Settings/ })).toMatchObject({ text: 'Settings › Plugins' })
  expect(await rowsOf(pane, 'plugin-')).toEqual([
    [EYE, 'MCP', 'expanded ›'],
    [EYE, 'Context', 'expanded ›'],
    [EYE, 'Limits', 'folded ›'],
    [EYE_SLASH, 'Todo', 'expanded ›'],
    [EYE, 'Skills', 'expanded ›'],
    [EYE, 'Agents & shells', 'expanded ›'],
  ])
  expect((await pane.find({ type: 'Text', text: EYE_SLASH }))?.props.color).toBe('inactive')
  expect(await footerOf(pane)).toBe('↑↓: move · enter: settings · x: show/hide · k/j: move row · esc: back')
  // `x`, `k` and `j` are hotkeys, drawn nowhere.
  expect((await pane.findAll({ type: 'Button' })).map((button) => button.props.hotkey).filter(Boolean)).toEqual(['x', 'k', 'j'])
  expect((await pane.find({ type: 'Box', text: /^show\/hide/ }))?.props.display).toBe('none')
})

test('x turns the focused plugin on or off, saving once', { options: { todo_enable: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  const pane = await openPlugins($)
  await focusRow($, 'todo')
  await pane.press({ key: 'menu-toggle' })
  await clock.settle()
  expect(seen.sets).toEqual([{ key: 'ctui.todo_enable', value: true }])
  expect(seen.closes).toEqual([])
})

test('k/j move the focused row at once and keep the ring on it; the order waits, and the session’s end saves it once', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  const pane = await openPlugins($)
  await focusRow($, 'context')
  await pane.press({ key: 'menu-down' })
  await clock.advance(500)
  await pane.press({ key: 'menu-down' })
  await clock.advance(100)
  expect(await titlesOf(pane)).toEqual(['Limits', 'Todo', 'Context', 'Skills', 'MCP', 'Agents & shells'])
  // The moved row keeps the ring: the redraw focuses it.
  expect((await pane.find({ type: 'Button', key: 'plugin-context' }))?.props.autoFocus).toBe(true)
  // No timer writes it.
  await clock.advance(5000)
  expect(seen.sets).toEqual([])
  // The session ends with the menu open: its own hook writes it.
  await $.session.end({ reason: 'prompt_input_exit', sessionId: 's1', resume: { id: 's1' } })
  expect(seen.sets).toEqual([{ key: 'ctui.order', value: 'limits,todo,context,skills,mcp,agents' }])
})

// A write reloads the mod, which would lose what /clear and /resume carry into the new session.
for (const reason of ['clear', 'resume'] as const) {
  test(`a /${reason} leaves a waiting order to the menu’s next write`, async ($, on) => {
    const clock = mock.clock(on)
    const seen = host(on)
    on('session.end', (_, e) => ({ sessionId: e.sessionId }))
    const pane = await openPlugins($)
    await focusRow($, 'context')
    await pane.press({ key: 'menu-down' })
    await clock.settle()
    await $.session.end({ reason, sessionId: 's1', resume: { id: 's1' } })
    expect(seen.sets).toEqual([])
  })
}

// /ctui starts the menu over: a moved order is saved first, in /ctui's own hook.
test('/ctui with an order waiting saves it before starting over', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  const pane = await openPlugins($)
  await focusRow($, 'context')
  await pane.press({ key: 'menu-down' })
  await clock.settle()
  expect(await run($)).toEqual({})
  expect(seen.sets).toEqual([{ key: 'ctui.order', value: 'limits,context,todo,skills,mcp,agents' }])
})

for (const origin of ['person', 'plugin'] as const) {
  test(`closing the menu (${origin}) saves a waiting order in the close’s own hook`, async () => {
    const state: { menu?: MenuState } = { menu: { level: 'top', filter: '', picks: { top: 'plugins' }, pending: ['mcp', 'context'] } }
    const inHook: unknown[] = []
    expect(await callHook('ui.close', { id: 'ctui', origin: { kind: origin } }, () => 'closed', state, { inHook })).toBe('closed')
    expect(inHook).toEqual([{ key: 'ctui.order', value: 'mcp,context' }])
    expect(state.menu?.pending).toBeUndefined()
  })
}

test('x with an order waiting writes the order first', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  const pane = await openPlugins($)
  await focusRow($, 'mcp')
  await pane.press({ key: 'menu-up' })
  await pane.press({ key: 'menu-toggle' })
  await clock.settle()
  expect(seen.sets).toEqual([
    { key: 'ctui.order', value: 'context,limits,todo,mcp,skills,agents' },
    { key: 'ctui.mcp_enable', value: false },
  ])
  // Nothing waits to be written later.
  await clock.advance(2000)
  expect(seen.sets).toHaveLength(2)
})

test('Esc on Plugins with an order waiting goes back, takes the keys back, and the ring’s landing saves the order', async () => {
  const state: { menu?: MenuState } = { menu: { level: 'plugins', filter: '', picks: { top: 'plugins' }, pending: ['mcp', 'context'], focus: 'mcp' } }
  const opens: PaneOpenArgs[] = []
  const sets: unknown[] = []
  const focuses: Focus[] = []
  expect(await esc(state, { opens, sets, focuses })).toEqual({ deny: expect.any(String) })
  // Nothing is written before the menu has the keys again.
  expect(sets).toEqual([])
  expect(opens).toEqual([OPEN])
  expect(focuses).toEqual([{ requestId: 'ctui', key: 'row-plugins', opensBefore: 1 }])
  // The engine reports the ring landing on Plugins: that hook writes the order.
  const inHook: unknown[] = []
  const e = { component: 'Pane', requestId: 'ctui', plugin: 'ctui', element: 'row-plugins', origin: { kind: 'plugin' } }
  await callHook('ui.focus', e, () => ({}), state, { inHook })
  expect(inHook).toEqual([{ key: 'ctui.order', value: 'mcp,context' }])
  expect(state.menu).toMatchObject({ level: 'top', ring: 'row-plugins' })
  expect(state.menu?.pending).toBeUndefined()
})

test('on the Plugins screen the ring’s moves leave a waiting order unsaved', async () => {
  const state: { menu?: MenuState } = { menu: { level: 'plugins', filter: '', picks: { top: 'plugins' }, pending: ['mcp', 'context'], focus: 'mcp' } }
  const sets: unknown[] = []
  const e = { component: 'Pane', requestId: 'ctui', plugin: 'ctui', element: 'plugin-context', origin: { kind: 'person' } }
  await callHook('ui.focus', e, () => ({}), state, { sets })
  expect(sets).toEqual([])
  expect(state.menu?.pending).toEqual(['mcp', 'context'])
})

test('Enter opens a plugin’s screen, even off; Esc returns to its row', { options: { mcp_enable: false } }, async ($, on) => {
  host(on)
  const pane = await openPlugins($)
  await pane.press({ key: 'plugin-mcp' })
  expect(await pane.find({ type: 'Text', text: /^Settings/ })).toMatchObject({ text: 'Settings › Plugins › MCP' })
  const state: { menu?: MenuState } = { menu: { level: 'plugin', filter: '', picks: { top: 'plugins' }, focus: 'mcp', ring: 'setting-mcp_folded' } }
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

test('Limits: Start folded, Cost and a Monthly cost field labelled like a row, holding the saved value; then the keys', async ($, on) => {
  host(on)
  const pane = await openPlugin($, 'limits')
  expect(await pane.find({ type: 'Text', text: /^Settings/ })).toMatchObject({ text: 'Settings › Plugins › Limits' })
  expect(await settingsOf(pane)).toEqual(['Start folded  off', 'Cost  off'])
  expect((await pane.find({ type: 'Button', key: 'setting-limits_folded' }))?.props.autoFocus).toBe(true)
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

test('every plugin gets Start folded; Todo adds Task tools, Agents & shells Toasts', { options: { todo_tools: false } }, async ($, on) => {
  host(on)
  const rowsFor = async (id: string) => {
    const pane = await openPlugin($, id)
    const rows = await settingsOf(pane)
    await pane.unmount()
    return rows
  }
  expect(await rowsFor('mcp')).toEqual(['Start folded  off'])
  expect(await rowsFor('todo')).toEqual(['Start folded  off', 'Task tools  off'])
  expect(await rowsFor('agents')).toEqual(['Start folded  off', 'Toasts  on'])
})

test('Start folded saves the flip, pinning the section’s current fold first', async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  const folds: unknown[] = []
  on('state.set', async ($, e, next) => {
    if (e.key === 'folded') folds.push(e.value)
    return next(e)
  })
  const pane = await openPlugin($, 'mcp')
  await pane.press({ key: 'setting-mcp_folded' })
  await clock.settle()
  expect(folds).toEqual([{ mcp: false }])
  expect(seen.sets).toEqual([{ key: 'ctui.mcp_folded', value: true }])
})

test('Task tools and Toasts flip', { options: { agents_toasts: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const seen = host(on)
  const todo = await openPlugin($, 'todo')
  await todo.press({ key: 'setting-todo_tools' })
  await todo.unmount()
  await (await openPlugin($, 'agents')).press({ key: 'setting-agents_toasts' })
  await clock.settle()
  expect(seen.sets).toEqual([
    { key: 'ctui.todo_tools', value: false },
    { key: 'ctui.agents_toasts', value: true },
  ])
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
    expect(seen.sets).toEqual([{ key: 'ctui.limits_cost', value: to }])
  })
}

test('Monthly cost saves a number on Enter, 0 (no limit) included; a blank one toasts', { options: { agents_toasts: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const toasts: string[] = []
  const seen = host(on, { toasts })
  const pane = await openPlugin($, 'limits')
  await pane.input({ key: 'menu-monthly-0', text: ' 250 ' })
  await pane.input({ key: 'menu-monthly-0', text: '0' })
  await pane.input({ key: 'menu-monthly-0', text: '  ' })
  await clock.settle()
  expect(seen.sets).toEqual([
    { key: 'ctui.limits_cost_monthly', value: 250 },
    { key: 'ctui.limits_cost_monthly', value: 0 },
  ])
  expect(toasts).toEqual(['Can\'t set the monthly cost: "  " isn\'t a number'])
})

test('Monthly cost text that isn’t a number toasts and writes nothing; the field keeps the saved value', { options: { agents_toasts: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const toasts: string[] = []
  const seen = host(on, { toasts })
  const pane = await openPlugin($, 'limits')
  await pane.input({ key: 'menu-monthly-0', text: '100abc' })
  await clock.settle()
  expect(seen.sets).toEqual([])
  expect(toasts).toEqual(['Can\'t set the monthly cost: "100abc" isn\'t a number'])
  // A new field, holding the saved value.
  expect((await pane.find({ type: 'Input', key: 'menu-monthly-1' }))?.props.value).toBe('100')
})

const NEGATIVE = 'ctui limits_cost_monthly doesn\'t accept "-5". It takes a number between 0 and ∞.'

test('a Monthly cost the engine denies toasts its reason', { options: { agents_toasts: false } }, async ($, on) => {
  const clock = mock.clock(on)
  const toasts: string[] = []
  host(on, { toasts, deny: NEGATIVE })
  await (await openPlugin($, 'limits')).input({ key: 'menu-monthly-0', text: '-5' })
  await clock.settle()
  expect(toasts).toEqual([`Can't set the monthly cost: ${NEGATIVE}`])
})

// The ring leaves the new field's index and comes back, so the cursor lands after the value.
for (const [text, deny] of [
  ['-5', NEGATIVE],
  ['100abc', undefined],
] as const) {
  test(`after a refused Monthly cost of ${text}, the ring goes to Cost, then to the new field`, async () => {
    const state: { menu?: MenuState } = { menu: { level: 'plugin', filter: '', picks: { top: 'plugins' }, focus: 'limits', ring: 'menu-monthly-0' } }
    const focuses: Focus[] = []
    const e = { component: 'Pane', requestId: 'ctui', plugin: 'ctui', element: 'menu-monthly-0', kind: 'submit', value: text }
    await callHook('ui.input', e, () => ({}), state, { focuses, deny })
    expect(focuses.map(({ key }) => key)).toEqual(['setting-limits_cost', 'menu-monthly-1'])
  })
}

test('a deny’s toast names the change', () => {
  expect(deniedText({ key: 'ctui.mcp_enable', value: false }, 'locked')).toBe("Can't disable mcp: locked")
  expect(deniedText({ key: 'ctui.todo_enable', value: true }, 'locked')).toBe("Can't enable todo: locked")
  expect(deniedText({ key: 'ctui.order', value: 'mcp,context' }, 'locked')).toBe("Can't save the Sidebar order: locked")
  expect(deniedText({ key: 'ctui.theme', value: 'tokyo' }, 'locked')).toBe("Can't switch the Sidebar theme to tokyo: locked")
  expect(deniedText({ key: 'ctui.limits_folded', value: true }, 'locked')).toBe("Can't change Start folded for limits: locked")
  expect(deniedText({ key: 'ctui.limits_cost', value: 'on' }, 'locked')).toBe("Can't change Cost: locked")
})

test('a move holds at either end', () => {
  expect(moveId(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c'])
  expect(moveId(['a', 'b', 'c'], 'a', 1)).toEqual(['b', 'a', 'c'])
  expect(moveId(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c'])
})
