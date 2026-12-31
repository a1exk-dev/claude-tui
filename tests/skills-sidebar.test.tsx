import type { On } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

import { colors } from '../plugins/colors'
import skills from '../plugins/skills'
import type { SkillRow } from '../types'
import { clientsAsTrees, titleRow } from './clients'

// The `skills` Sidebar plugin (#175): its view with sample rows, and
// scenarios where `skill.prompt` and a resumed transcript fill it through
// register.tsx's hooks.

// Each source's icon (`plugins/marks.tsx`).
const USER = '\u{f0013}'
const PROJECT = '\u{f0256}'
const BUILT_IN = '\u{f01a7}'
const MCP = '\u{f1425}'
const PLUGIN = '\u{f0a66}'
const SYNCED = '\u{f0163}'
const OTHER = '\u{f1a27}'
const ICONS = new RegExp(`^[${USER}${PROJECT}${BUILT_IN}${MCP}${PLUGIN}${SYNCED}${OTHER}]`, 'u')

const ROWS: SkillRow[] = [
  { name: 'tdd', source: 'user' },
  { name: 'pr:review', source: 'pr' },
  { name: 'code:review', source: 'code' },
  { name: 'anthropic-skills:artifact-capabilities', source: 'anthropic-skills' },
  { name: 'git-guardrails-claude-code', source: 'user' },
]

const PANE = {
  surface: 'terminal',
  component: 'Pane',
  props: {
    title: 'Sidebar',
    isFocused: false,
    bodyColumns: 42,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

// Draws the view's rows in a test Pane, `width` cells wide as a section row is.
async function draw($: Engine, on: On, rows: SkillRow[], width = 36) {
  on('ui.render', { component: 'Pane', requestId: 'unit' }, async ($, e) => {
    const ui = clientsAsTrees($.ui.resolve(e))
    return <ui.Box flexDirection="column" width={width}>{skills.view({ skills: rows }, ui, { enable: true }, width, colors())}</ui.Box>
  })
  return $.ui.mount({ ...PANE, plugin: 'test', requestId: 'unit' })
}

// Each skill row's icon, name and source: a Box spreading the two halves.
async function rowsOf(pane: Awaited<ReturnType<typeof draw>>) {
  const boxes = await pane.findAll({ type: 'Box' })
  return Promise.all(
    boxes
      .filter((box) => box.props.justifyContent === 'space-between')
      .map(async (box) => box.text.replace(/\s+/g, ' ')),
  )
}

test('rows: the source’s icon, the name without its prefix, the source at the right; A–Z, then by source', async ($, on) => {
  const pane = await draw($, on, ROWS)
  expect(await rowsOf(pane)).toEqual([
    `${PLUGIN} artifact-capabilitiesanthropic-skills`,
    `${USER} git-guardrails-claude-codeuser`,
    `${PLUGIN} reviewcode`,
    `${PLUGIN} reviewpr`,
    `${USER} tdduser`,
  ])
  // The icon is muted, two spaces lead the name, and the left half truncates
  // while the source's Box holds its room.
  const icon = await pane.find({ type: 'Text', text: new RegExp(`^${USER}$`, 'u') })
  const left = await pane.find({ type: 'Text', text: new RegExp(`^${USER} {2}tdd$`, 'u') })
  const name = await pane.find({ type: 'Text', text: /^tdd$/ })
  const source = await pane.find({ type: 'Text', text: /^anthropic-skills$/ })
  expect([icon?.props.color, left?.props.wrap, name?.props.color, source?.props.color]).toEqual([
    'inactive',
    'truncate-end',
    'text',
    'inactive',
  ])
})

test('a long name truncates; the source stays whole', async ($, on) => {
  const pane = await draw($, on, [{ name: 'anthropic-skills:a-very-long-skill-name-that-does-not-fit', source: 'anthropic-skills' }], 30)
  const source = await pane.find({ type: 'Text', text: /^anthropic-skills$/ })
  expect(source).toBeDefined()
  // The icon leads even here: the glyph and its two spaces take the row's
  // first three columns, and the name gives way instead.
  expect((await rowsOf(pane))[0]).toBe(`${PLUGIN} a-very-long-skill-name-that-does-not-fitanthropic-skills`)
  // The source sits in a Box that never shrinks; only the name's Text truncates.
  const boxes = await pane.findAll({ type: 'Box' })
  expect(boxes.some((box) => box.props.flexShrink === 0 && box.text === 'anthropic-skills')).toBe(true)
})

test('the header counts the rows; an empty chat reads 0 and no skills used yet', async ($, on) => {
  const ui = {} as never
  expect(skills.count?.({ skills: ROWS }, ui, { enable: true }, 36, colors())).toBe('5')
  expect(skills.count?.({ skills: [] }, ui, { enable: true }, 36, colors())).toBe('0')
  const pane = await draw($, on, [])
  const empty = await pane.find({ type: 'Text', text: 'no skills used yet' })
  expect(empty?.props.color).toBe('subtle')
})

test('each source has its icon, and a source ctui doesn’t name the last one', async ($, on) => {
  const pane = await draw($, on, [
    { name: 'a', source: 'user' },
    { name: 'b', source: 'project' },
    { name: 'c', source: 'built-in' },
    { name: 'd', source: 'mcp' },
    { name: 'kit:e', source: 'kit' },
    { name: 'f', source: 'synced' },
    { name: 'g', source: 'policySettings' },
  ])
  expect((await rowsOf(pane)).map((row) => row.split(' ')[0])).toEqual([USER, PROJECT, BUILT_IN, MCP, PLUGIN, SYNCED, OTHER])
})

test('folded, a count for each source’s icon; empty stays a bare 0', async ($, on) => {
  let rows: SkillRow[] = ROWS
  on('ui.render', { component: 'Pane', requestId: 'unit' }, async ($, e) => {
    const ui = clientsAsTrees($.ui.resolve(e))
    return <ui.Box>{titleRow(ui, skills.summary?.({ skills: rows }, ui, { enable: true }, 36, colors()))}</ui.Box>
  })
  const pane = await $.ui.mount({ ...PANE, plugin: 'test', requestId: 'unit' })
  const summary = async (next: SkillRow[]) => {
    rows = next
    await pane.redraw()
    return (await pane.findAll({ type: 'Text' }))[1]?.text
  }
  expect(await summary(ROWS)).toBe(`${USER}  2  ${PLUGIN}  3`)
  const terms = await pane.findAll({ type: 'Text', text: /^\S {2}\d$/u })
  expect(terms.map((term) => term.props.color)).toEqual(['inactive', 'inactive'])
  expect(await summary([])).toBe('0')
})

// Scenario: the Sidebar through register.tsx's hooks.

type World = {
  messages?: { role: 'user' | 'assistant'; text: string; toolUses: { tool_use_id: string; tool: string; input: Record<string, unknown> }[] }[]
}

// The world beneath the plugin: the skill listing, the commands, the transcript.
function host(on: On, world: World = {}) {
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/srv/x' }))
  on('session.version', () => ({ value: { version: '2.1.358' } }))
  on('env.get', () => ({ value: '/home/a' }))
  on('env.set', () => ({ value: {} }))
  on('agent.list', () => ({ value: [] }))
  on('fs.read', () => ({ value: '{}' }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: {
        window: 200000,
        // A /context breakdown, trimmed to the skill listing.
        breakdown: {
          categories: [],
          totalTokens: 0,
          maxTokens: 200000,
          rawMaxTokens: 200000,
          autocompactSource: 'model-default',
          percentage: 0,
          gridRows: [],
          model: 'claude-opus-5-5',
          memoryFiles: [],
          mcpTools: [],
          agents: [],
          isAutoCompactEnabled: true,
          apiUsage: null,
          skills: {
            totalSkills: 2,
            includedSkills: 2,
            tokens: 2,
            skillFrontmatter: [
              { name: 'tdd', source: 'userSettings', tokens: 1 },
              { name: 'kit:review', source: 'plugin', pluginName: 'kit', tokens: 1 },
            ],
          },
        },
      },
      rateLimits: [],
    },
  }))
  on('command.list', () => ({
    value: [
      { name: 'context', description: '', source: 'builtin' },
      // Model-hidden skills: out of the listing, and `user` to the command list.
      { name: 'wayfinder', description: '', source: 'user' },
      { name: 'notes', description: '', source: 'user' },
    ],
  }))
  on('session.messages', () => ({ value: world.messages ?? [] }))
  on('skill.prompt', (_, e) => ({ text: e.text }))
  // The other sections' loaders, empty.
  on('tool.list', () => ({ value: [] }))
  on('fs.exists', () => ({ value: false }))
  on('fs.stat', () => {
    throw new Error('ENOENT')
  })
  on('settings.read', () => ({ value: {} }))
  on('process.run', () => ({
    value: { exitCode: 128, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
}

const start = ($: Engine) => $.session.start({ cwd: '/srv/x', surface: 'terminal', isInteractive: true })
const sidebar = ($: Engine) => $.ui.mount({ ...PANE, plugin: 'ctui', requestId: 'sidebar' })

// The section's rows: the Text runs inside each skill row's spread Box, less
// the lead ring, which every row carries and which the view's own test pins.
// The ring also tells a skill row from another section's row.
async function sectionRows(pane: Awaited<ReturnType<typeof sidebar>>) {
  const boxes = await pane.findAll({ type: 'Box' })
  return boxes
    .filter((box) => box.props.justifyContent === 'space-between' && ICONS.test(box.text))
    .map((box) => box.text.replace(ICONS, '').replace(/\s+/g, ' ').trim())
}

test('each skill.prompt adds its skill once, with its source', async ($, on) => {
  const clock = mock.clock(on)
  host(on)
  await start($)
  await clock.settle()
  const pane = await sidebar($)
  expect(await pane.find({ type: 'Text', text: 'no skills used yet' })).toBeDefined()
  await $.skill.prompt({ skill: 'tdd', text: 'Test first.' })
  await $.skill.prompt({ skill: 'kit:review', text: 'Review.' })
  await $.skill.prompt({ skill: 'tdd', text: 'Skill /tdd is already loaded above; instructions unchanged' })
  await clock.settle()
  await pane.redraw()
  expect(await sectionRows(pane)).toEqual(['reviewkit', 'tdduser'])
  expect(await pane.find({ type: 'Text', text: '2', in: 'foldrow-skills' })).toBeDefined()
})

// A `/config` reload, then `/compact`, which replaces the transcript with its
// summary — the list is `$.state`'s, not the transcript's, so the rows stay.
// No live check drives `/compact`.
test('a reload and /compact keep the list; /clear empties it', async ($, on) => {
  const clock = mock.clock(on)
  const world: World = {}
  host(on, world)
  on('session.compact', () => ({ messages: [{ role: 'user' as const, text: 'Summary of the conversation', toolUses: [] }] }))
  let cleared = false
  on('state.get', async ($, e, next) => (cleared && e.key === 'skills' ? { value: { value: undefined, version: 0 } } : next(e)))
  on('state.set', async ($, e, next) => {
    if (e.key === 'skills') cleared = false
    return next(e)
  })
  await start($)
  await $.skill.prompt({ skill: 'tdd', text: '' })
  await clock.settle()
  await start($) // a settings reload runs session.start again
  await clock.settle()
  const pane = await sidebar($)
  expect(await sectionRows(pane)).toEqual(['tdduser'])
  // `/compact`: the typed skill's row is gone from the transcript.
  world.messages = [{ role: 'user', text: 'Summary of the conversation', toolUses: [] }]
  await $.session.compact({ trigger: 'manual', messages: [] })
  await clock.advance(1000)
  await pane.redraw()
  expect(await sectionRows(pane)).toEqual(['tdduser'])
  // `/clear`: a new chat with an empty transcript, $.state emptied.
  cleared = true
  await clock.advance(1000)
  await pane.redraw()
  expect(await pane.find({ type: 'Text', text: 'no skills used yet' })).toBeDefined()
})

test('a resume rebuilds the list from the transcript’s Skill uses and typed skills', async ($, on) => {
  const clock = mock.clock(on)
  host(on, {
    messages: [
      { role: 'user', text: '<command-name>/tdd</command-name>', toolUses: [] },
      { role: 'user', text: '<command-name>/context</command-name>', toolUses: [] },
      { role: 'assistant', text: '', toolUses: [{ tool_use_id: 'a', tool: 'Skill', input: { skill: 'kit:review' } }] },
    ],
  })
  await start($) // `claude --resume`: a new process, $.state empty
  await clock.settle()
  const pane = await sidebar($)
  expect(await sectionRows(pane)).toEqual(['reviewkit', 'tdduser'])
})

test('an in-process /resume rebuilds the list from the resumed transcript', async ($, on) => {
  const clock = mock.clock(on)
  const world: World = {}
  host(on, world)
  let cleared = false
  on('state.get', async ($, e, next) => (cleared && e.key === 'skills' ? { value: { value: undefined, version: 0 } } : next(e)))
  on('state.set', async ($, e, next) => {
    if (e.key === 'skills') cleared = false
    return next(e)
  })
  await start($)
  await $.skill.prompt({ skill: 'kit:review', text: '' })
  await clock.settle()
  // `/resume <id>`: no `session.start`, $.state emptied, the resumed transcript's rows.
  world.messages = [{ role: 'user', text: '<command-name>/tdd</command-name>', toolUses: [] }]
  cleared = true
  await clock.advance(1000)
  const pane = await sidebar($)
  expect(await sectionRows(pane)).toEqual(['tdduser'])
})

// #396: `disable-model-invocation: true` keeps a skill out of the listing.
const loads = (dir: string) => `Base directory for this skill: ${dir}\n\nDo the thing.`

test('a skill the model can’t invoke shows the source its skill.prompt states', async ($, on) => {
  const clock = mock.clock(on)
  host(on)
  await start($)
  await $.skill.prompt({ skill: 'wayfinder', text: 'Map it.', source: 'projectSettings' })
  await $.skill.prompt({ skill: 'notes', text: 'Note it.', source: 'userSettings' })
  await clock.settle()
  const pane = await sidebar($)
  expect(await sectionRows(pane)).toEqual(['notesuser', 'wayfinderproject'])
})

test('with no stated source, a model-hidden skill’s folder tells project from user', async ($, on) => {
  const clock = mock.clock(on)
  host(on) // every env var reads /home/a, so the config dir is /home/a
  await start($)
  await $.skill.prompt({ skill: 'wayfinder', text: loads('/srv/x/.claude/skills/wayfinder') })
  await $.skill.prompt({ skill: 'notes', text: loads('/home/a/skills/notes') })
  await clock.settle()
  const pane = await sidebar($)
  expect(await sectionRows(pane)).toEqual(['notesuser', 'wayfinderproject'])
})

test('a resume reads a model-hidden skill’s source off its folder in the transcript', async ($, on) => {
  const clock = mock.clock(on)
  host(on, {
    messages: [
      { role: 'user', text: '<command-name>/wayfinder</command-name>', toolUses: [] },
      { role: 'user', text: loads('/srv/x/.claude/skills/wayfinder'), toolUses: [] },
      { role: 'user', text: '<command-name>/notes</command-name>', toolUses: [] },
      { role: 'user', text: loads('/home/a/skills/notes'), toolUses: [] },
    ],
  })
  await start($) // `claude --resume`: a new process, $.state empty
  await clock.settle()
  const pane = await sidebar($)
  expect(await sectionRows(pane)).toEqual(['notesuser', 'wayfinderproject'])
})

test('more than 4 skills cap at 4 rows and ▸ N more', async ($, on) => {
  const clock = mock.clock(on)
  host(on)
  await start($)
  for (const skill of ['a', 'b', 'c', 'd', 'e', 'f']) await $.skill.prompt({ skill, text: '' })
  await clock.settle()
  const pane = await sidebar($)
  expect(await sectionRows(pane)).toEqual(['auser', 'buser', 'cuser', 'duser'])
  expect((await pane.find({ in: 'more-skills' }))?.text).toBe('▸ 2 more')
  expect(await pane.find({ type: 'Text', text: '6', in: 'foldrow-skills' })).toBeDefined()
})

test('skills_enable off draws no Skills section', { options: { skills_enable: false } }, async ($, on) => {
  const clock = mock.clock(on)
  host(on)
  await start($)
  await clock.settle()
  const pane = await sidebar($)
  expect(await pane.find({ type: 'Client', key: 'foldrow-skills' })).toBeUndefined()
})

test('skills_folded starts the section folded', { options: { skills_folded: true } }, async ($, on) => {
  host(on)
  const pane = await sidebar($)
  expect((await pane.find({ in: 'fold-skills' }))?.text).toBe('▶︎')
})
