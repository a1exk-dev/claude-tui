import type { On, SessionMessage } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

import type { SkillUse } from '../types'

// The `skills` Sidebar plugin (#543) through register.tsx's hooks: the calls of
// the Skill tool, `skill.prompt` and a session's messages fill it, and clicks open it.

// Each source's icon and the 2 marks (`plugins/marks.ts`).
const USER = '\u{f0013}'
const PROJECT = '\u{f0256}'
const BUILT_IN = '\u{f01a7}'
const MCP = '\u{f1425}'
const PLUGIN = '\u{f0a66}'
const SYNCED = '\u{f0163}'
const OTHER = '\u{f1a27}'
const FAILED = '\u{f0159}'
const FRAMES = Array.from({ length: 8 }, (_, index) => String.fromCodePoint(0xf0a9e + index))
const LOADING = FRAMES[0]!

const ONLY_SKILLS = { context_enable: false, speed_enable: false, limits_enable: false, todo_enable: false, mcp_enable: false, agents_enable: false }
const SKILLS = { options: ONLY_SKILLS } as const

const paneOf = (isFocused = false) =>
  ({
    plugin: 'ctui',
    surface: 'terminal',
    component: 'Pane',
    requestId: 'sidebar',
    props: { title: 'Sidebar', isFocused, bodyColumns: 42, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} },
  }) as const

// Claude Code's skill listing and its commands.
const LISTED = [
  { name: 'tdd', source: 'userSettings', tokens: 1 },
  { name: 'kit:review', source: 'plugin', pluginName: 'kit', tokens: 1 },
  { name: 'deploy', source: 'projectSettings', tokens: 1 },
]
const COMMANDS = [
  { name: 'context', description: 'Show the context', source: 'builtin' as const },
  { name: 'tdd', description: 'Test-driven development, one test at a time.', source: 'user' as const },
  { name: 'kit:review', description: 'Reviews the changes.', source: 'plugin' as const, plugin: 'kit' },
  // Its description is empty, so its row has no click.
  { name: 'deploy', description: '', source: 'user' as const },
  // Model-hidden skills: out of the listing, and `user` to the command list.
  { name: 'wayfinder', description: '', source: 'user' as const },
  { name: 'notes', description: '', source: 'user' as const },
]

type Answer = { result?: unknown; isError?: true; deny?: string }
const GOOD: Answer = { result: { success: true, commandName: 'x' } }

// What Claude Code holds, changed by a test as it goes. A kept value belongs to
// its session, as `lasts: 'transcript'` keeps it: `/clear` is a new session, and a
// rewind puts an old value back.
type World = {
  session: string
  kept: Record<string, SkillUse[] | undefined>
  lasts: (string | undefined)[] // of each write of the kept skills
  messages: SessionMessage[]
  listed?: typeof LISTED
  answer: (skill: string) => Answer | Promise<Answer>
  agents: { id: string; type: string }[]
  settings?: Record<string, number> // those saved in /ctui
}

async function start($: Engine, on: On, given: Partial<World> = {}) {
  const world: World = {
    session: 's1',
    kept: {},
    lasts: [],
    messages: [],
    listed: LISTED,
    answer: () => GOOD,
    agents: [
      { id: 'a1', type: 'Explore' },
      { id: 'a2', type: 'Plan' },
    ],
    ...given,
  }
  const clock = mock.clock(on, { now: 1000 })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('session.id', () => ({ value: world.session }))
  on('session.cwd', () => ({ value: '/srv/x' }))
  on('session.version', () => ({ value: { version: '2.1.358' } }))
  on('session.messages', (_, e) => ({ value: e.agentId === undefined ? world.messages : [] }))
  on('session.usage', () => {
    // The rest of a breakdown is of no interest to ctui.
    const breakdown = { skills: world.listed && { skillFrontmatter: world.listed } } as never
    return { value: { startedAt: 0, context: { window: 200_000, breakdown }, rateLimits: [] } }
  })
  on('command.list', () => ({ value: COMMANDS }))
  on('agent.list', () => ({
    value: world.agents.map((agent) => ({ ...agent, description: '', status: 'running' as const })) as never,
  }))
  on('env.get', () => ({ value: '/home/a' }))
  on('tool.list', () => ({ value: [] }))
  on('fs.exists', () => ({ value: false }))
  on('fs.read', () => ({ value: '{}' }))
  on('fs.stat', () => {
    throw new Error('ENOENT')
  })
  on('settings.read', () => ({ value: {} }))
  on('store.get', (_, e) => ({ value: e.key === 'settings' ? world.settings : undefined }))
  on('process.run', () => ({ value: { exitCode: 128, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('skill.prompt', (_, e) => ({ text: e.text }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('tool.call', { tool: 'Skill' }, async (_, e) => (await world.answer(e.skill)) as never)
  let version = 1
  on('state.get', (_, e, next) => (e.key === 'usedSkills' ? { value: { value: world.kept[world.session], version } } : next(e)))
  on('state.set', (_, e, next) => {
    if (e.key !== 'usedSkills') return next(e)
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    world.kept[world.session] = e.value as SkillUse[]
    world.lasts.push(e.lasts)
    return { value: { isSet: true, version: ++version } }
  })
  const boot = async () => {
    await $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })
    await clock.settle()
  }
  await boot()
  const pane = await $.ui.mount(paneOf())
  const settle = async () => {
    await clock.settle()
    await pane.redraw()
  }
  // The rows of the list as drawn: each row's `Client`, by its text.
  const rows = async () => {
    await settle()
    const clients = await pane.findAll({ type: 'Client' })
    const keys = clients.map(({ key }) => String(key)).filter((key) => key.startsWith('row-skills/'))
    return Promise.all(keys.map(async (key) => (await pane.find({ type: 'Box', in: key }))?.text))
  }
  const title = async () => {
    await settle()
    return (await pane.findAll({ type: 'Text', in: 'foldrow-skills' }))[1]?.text
  }
  const click = async (item: string) => {
    await settle()
    await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: item })
    await settle()
  }
  const has = async (text: string | RegExp) => {
    await settle()
    return (await pane.find({ type: 'Text', text })) !== undefined
  }
  return { world, clock, pane, boot, rows, title, click, has }
}

let calls = 0
const load = ($: Engine, skill: string, agentId?: string) =>
  $.tool.call({ tool: 'Skill', skill, tool_use_id: `toolu_${++calls}`, ...(agentId && { agentId }) })

const leave = ($: Engine, reason: 'clear' | 'resume') => $.session.end({ reason, sessionId: 's1', resume: { id: 's1' } })

const AVAILABLE = 'row-skills/closed:available'

test('the newest first use is at the top, and a second use neither adds nor moves a row', SKILLS, async ($, on) => {
  const { world, clock, rows, title, has } = await start($, on)
  expect(await has('no skills used yet')).toBe(true)
  expect(await title()).toBe('0/3')
  await load($, 'tdd')
  await clock.advance(10)
  await $.skill.prompt({ skill: 'kit:review', text: 'Review.', source: 'plugin', pluginName: 'kit' })
  await clock.advance(10)
  await load($, 'tdd')
  expect(await rows()).toEqual([`${PLUGIN}  reviewkit`, `${USER}  tdduser`, '1 more available+'])
  expect(await title()).toBe('2/3')
  expect(new Set(world.lasts)).toEqual(new Set(['transcript']))
})

// cspell:ignore fpolicy esynced dkit contextbuilt deployproject notesproject refundsdocs
test('each source has its icon and its text', SKILLS, async ($, on) => {
  const { rows } = await start($, on, { listed: [] })
  for (const [skill, source, pluginName] of [
    ['a', 'userSettings'],
    ['b', 'projectSettings'],
    ['docs:c', 'mcp'],
    ['kit:d', 'plugin', 'kit'],
    ['e', 'syncedSkills'],
    ['f', 'policySettings'],
  ] as const) {
    await $.skill.prompt({ skill, text: '', source, ...(pluginName && { pluginName }) })
  }
  await $.skill.prompt({ skill: 'context', text: '', source: 'built-in' })
  expect(new Set(await rows())).toEqual(
    new Set([`${OTHER}  fpolicySettings`, `${SYNCED}  esynced`, `${PLUGIN}  dkit`, `${BUILT_IN}  contextbuilt-in`, '↓ more']),
  )
})

for (const { name, answer, mark, detail, folded, color } of [
  { name: 'ends', answer: GOOD, mark: USER, detail: 'user', folded: `${USER}  1`, color: undefined },
  { name: 'fails', answer: { result: 'Shell command failed for pattern', isError: true as const }, mark: FAILED, detail: 'failed', folded: `${FAILED}  1`, color: 'error' },
  { name: 'gets a denial', answer: { deny: 'Not here' }, mark: FAILED, detail: 'failed', folded: `${FAILED}  1`, color: 'error' },
]) {
  test(`a load that ${name} moves its mark until then`, SKILLS, async ($, on) => {
    let end = (_: Answer) => {}
    const { clock, pane, rows, click, title } = await start($, on, { answer: () => new Promise((resolve) => (end = resolve)) })
    const call = load($, 'tdd').catch(() => undefined)
    await clock.settle()
    expect((await rows())[0]).toBe(`${LOADING}  tdduser`)
    await pane.advance(100)
    const glyph = async () => (await pane.find({ type: 'Text', text: /^\S$/u, in: 'row-skills/text:tdd' }))?.text
    expect(await glyph()).toBe(FRAMES[1])
    await click('foldrow-skills')
    expect(await title()).toMatch(/^\S {2}1$/u)
    end(answer)
    await call
    expect(await title()).toBe(folded)
    await click('foldrow-skills')
    expect((await rows())[0]).toBe(`${mark}  tdd${detail}`)
    await pane.advance(300)
    expect(await glyph()).toBe(mark)
    expect((await pane.find({ type: 'Text', text: 'failed', in: 'row-skills/text:tdd' }))?.props.color).toBe(color)
  })
}

test('@<agent> replaces the source until the main conversation loads the skill', SKILLS, async ($, on) => {
  const { rows } = await start($, on, { answer: () => GOOD })
  await load($, 'tdd', 'a1')
  await load($, 'tdd', 'a2')
  expect((await rows())[0]).toBe(`${USER}  tdd@Explore`)
  await load($, 'tdd')
  expect((await rows())[0]).toBe(`${USER}  tdduser`)
})

test('the skill.prompt of a subagent’s call is that call, not a use of the main conversation', SKILLS, async ($, on) => {
  let prompt = async () => {}
  const { rows } = await start($, on, {
    answer: async () => {
      await prompt()
      return GOOD
    },
  })
  prompt = async () => void (await $.skill.prompt({ skill: 'kit:review', text: 'Review.', source: 'plugin', pluginName: 'kit' }))
  // Claude can leave the plugin's prefix out.
  await load($, 'review', 'a1')
  expect((await rows())[0]).toBe(`${PLUGIN}  review@Explore`)
})

test('a click shows the full description, one at a time, also across the 2 lists', SKILLS, async ($, on) => {
  const { pane, rows, click, has } = await start($, on)
  await load($, 'tdd')
  await click(AVAILABLE)
  // A–Z, muted; `deploy` has no description and no click.
  expect(await rows()).toEqual([`${USER}  tdduser`, '2 more available−', `${PROJECT}  deployproject`, `${PLUGIN}  reviewkit`])
  expect((await pane.find({ type: 'Text', text: /^review$/, in: 'row-skills/text:kit:review' }))?.props.color).toBe('inactive')
  expect(await pane.find({ type: 'Client', key: 'row-skills/text:deploy' })).toBeUndefined()
  await click('row-skills/text:tdd')
  expect(await has('Test-driven development, one test')).toBe(true)
  expect(await has('at a time.')).toBe(true)
  await click('row-skills/text:kit:review')
  expect(await has('Reviews the changes.')).toBe(true)
  expect(await has('at a time.')).toBe(false)
  await click('row-skills/text:kit:review')
  expect(await has('Reviews the changes.')).toBe(false)
})

test('a fold closes the open lists and descriptions', { options: { ...ONLY_SKILLS } }, async ($, on) => {
  const { rows, click, has } = await start($, on)
  for (const skill of ['a', 'b', 'c', 'd', 'tdd']) await $.skill.prompt({ skill, text: '' })
  await click('row-skills/more:used')
  await click(AVAILABLE)
  await click('row-skills/text:tdd')
  expect((await rows()).filter((text) => text === '↑ less')).toHaveLength(1)
  expect(await has('at a time.')).toBe(true)
  await click('foldrow-skills')
  await click('foldrow-skills')
  const texts = await rows()
  expect(texts.slice(-2)).toEqual(['↓ more', '2 more available+'])
  expect(texts).toHaveLength(6)
  expect(await has('at a time.')).toBe(false)
})

test('the row limit setting cuts the used skills, never the available ones', SKILLS, async ($, on) => {
  const listed = Array.from({ length: 25 }, (_, index) => ({ name: `s${String(index).padStart(2, '0')}`, source: 'userSettings', tokens: 1 }))
  const { rows, click } = await start($, on, { listed, settings: { skills_row_limit: 2 } })
  for (const skill of ['s00', 's01', 's02']) await $.skill.prompt({ skill, text: '' })
  expect((await rows()).slice(2)).toEqual(['↓ more', '22 more available+'])
  await click(AVAILABLE)
  const texts = await rows()
  expect(texts).toHaveLength(4 + 22)
  expect([texts[4], texts.at(-1)]).toEqual([`${USER}  s03user`, `${USER}  s24user`])
})

test('while the Sidebar holds the focus, the keyboard reaches each row with a click', SKILLS, async ($, on) => {
  const { pane: first, rows } = await start($, on)
  await load($, 'tdd')
  await rows()
  await first.unmount()
  const pane = await $.ui.mount(paneOf(true))
  const buttons = (await pane.findAll({ type: 'Button' })).map(({ key }) => key)
  expect(buttons).toEqual(['fold-skills', 'open-skills/text:tdd', 'open-skills/closed:available', 'gear'])
  await pane.press({ key: 'open-skills/closed:available' })
  expect((await pane.find({ type: 'Box', in: AVAILABLE }))?.text).toBe('2 more available−')
})

test('a row with a click takes the row background below the pointer', SKILLS, async ($, on) => {
  const { pane } = await start($, on)
  // The surface applies a `hover` while the pointer is on the row.
  const row = (await pane.drawn({ in: AVAILABLE })) as { hover?: unknown }
  expect(row.hover).toEqual({ backgroundColor: 'userMessageBackgroundHover' })
})

test('the title shows the used skills alone until Claude Code has its skill list', SKILLS, async ($, on) => {
  const { world, clock, rows, title } = await start($, on, { listed: undefined })
  await load($, 'tdd')
  expect(await title()).toBe('1')
  expect(await rows()).toEqual([`${USER}  tdduser`])
  world.listed = LISTED
  await clock.advance(1000)
  expect(await title()).toBe('1/3')
})

test('a skill that comes in the session shows from the next turn', SKILLS, async ($, on) => {
  const { world, title } = await start($, on)
  world.listed = [...LISTED, { name: 'new', source: 'userSettings', tokens: 1 }]
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, reason: 'answer', turnId: 't1' })
  expect(await title()).toBe('0/4')
})

const typed = (name: string): SessionMessage => ({ role: 'user', text: `<command-name>/${name}</command-name>`, toolUses: [] })
const usedBy = (id: string, skill: string): SessionMessage => ({
  role: 'assistant',
  text: '',
  toolUses: [{ tool_use_id: id, tool: 'Skill', input: { skill }, text: 'Launching skill' }],
})

// A resume brings the kept value back, and with it the skills from before a
// compaction, which the messages no longer hold.
test('a reload, a compaction and a resume keep the list; /clear empties it; a rewind takes its loads away', SKILLS, async ($, on) => {
  const { world, clock, boot, rows, title } = await start($, on)
  const used = async () => (await rows()).slice(0, -1)
  await load($, 'tdd')
  await clock.advance(10)
  const before = world.kept.s1
  await load($, 'kit:review')
  const both = [`${PLUGIN}  reviewkit`, `${USER}  tdduser`]
  expect(await used()).toEqual(both)
  await boot()
  world.messages = [{ role: 'user', text: 'Summary of the conversation', toolUses: [] }]
  await clock.advance(1000)
  expect(await used()).toEqual(both)
  // `/clear`: a new session, with no messages.
  await leave($, 'clear')
  world.session = 's2'
  world.messages = []
  await clock.advance(1000)
  expect(await title()).toBe('0/3')
  // `/resume` of the first one.
  await leave($, 'resume')
  world.session = 's1'
  await clock.advance(1000)
  expect(await used()).toEqual(both)
  world.kept.s1 = before
  expect(await used()).toEqual([`${USER}  tdduser`])
})

test('a session from before ctui kept the skills takes them from its messages, each call one time', SKILLS, async ($, on) => {
  // After "Summarize from here", Claude Code gives the kept messages two times.
  const messages = [typed('tdd'), typed('context'), usedBy('a', 'kit:review')]
  const { world, rows } = await start($, on, { messages: [...messages, ...messages] })
  expect(await rows()).toEqual([`${PLUGIN}  reviewkit`, `${USER}  tdduser`, '1 more available+'])
  expect(world.kept.s1?.map(({ name }) => name)).toEqual(['tdd', 'kit:review'])
})

test('a load right after a resume adds to the skills of the messages', SKILLS, async ($, on) => {
  const { world, rows } = await start($, on)
  await leave($, 'resume')
  world.session = 's0'
  world.messages = [typed('tdd')]
  await load($, 'kit:review')
  expect((await rows()).slice(0, 2)).toEqual([`${PLUGIN}  reviewkit`, `${USER}  tdduser`])
})

test('a load that ends after /clear does not reach the new session, nor move there', SKILLS, async ($, on) => {
  let end = (_: Answer) => {}
  const { world, clock, title, has } = await start($, on, { answer: () => new Promise((resolve) => (end = resolve)) })
  const call = load($, 'tdd')
  await clock.settle()
  await leave($, 'clear')
  world.session = 's2'
  expect(await has('no skills used yet')).toBe(true)
  end(GOOD)
  await call
  await clock.advance(1000)
  expect(await title()).toBe('0/3')
  expect(world.kept.s2).toEqual([])
})

// #396: `disable-model-invocation: true` keeps a skill out of the listing.
const loads = (dir: string) => `Base directory for this skill: ${dir}\n\nDo the thing.`

test('a skill the model can’t invoke shows the source its skill.prompt states, else that of its folder', SKILLS, async ($, on) => {
  // Every env var reads /home/a, so the config dir is /home/a.
  const { clock, rows } = await start($, on)
  await $.skill.prompt({ skill: 'wayfinder', text: 'Map it.', source: 'projectSettings' })
  await clock.advance(10)
  await $.skill.prompt({ skill: 'notes', text: loads('/srv/x/.claude/skills/notes') })
  expect((await rows()).slice(0, 2)).toEqual([`${PROJECT}  notesproject`, `${PROJECT}  wayfinderproject`])
})

test('a rebuild reads a model-hidden skill’s source off its folder in the messages', SKILLS, async ($, on) => {
  const said = (text: string): SessionMessage => ({ role: 'user', text, toolUses: [] })
  const { rows } = await start($, on, {
    messages: [typed('wayfinder'), said(loads('/srv/x/.claude/skills/wayfinder')), typed('notes'), said(loads('/home/a/skills/notes'))],
  })
  expect((await rows()).slice(0, 2)).toEqual([`${USER}  notesuser`, `${PROJECT}  wayfinderproject`])
})

test('an MCP server’s skill has the server’s name', SKILLS, async ($, on) => {
  const { rows } = await start($, on, { listed: [{ name: 'docs:refunds', source: 'mcp', tokens: 1 }] })
  await load($, 'docs:refunds')
  expect((await rows())[0]).toBe(`${MCP}  refundsdocs`)
})

test('skills_enable off draws no Skills section', { options: { ...ONLY_SKILLS, skills_enable: false } }, async ($, on) => {
  const { pane } = await start($, on)
  expect(await pane.find({ type: 'Client', key: 'foldrow-skills' })).toBeUndefined()
})

test('skills_folded starts the section folded, with no summary while no skill is used', { options: { ...ONLY_SKILLS, skills_folded: true } }, async ($, on) => {
  const { pane, title } = await start($, on)
  expect((await pane.find({ in: 'fold-skills' }))?.text).toBe('▶︎')
  expect(await title()).toBeUndefined()
})
