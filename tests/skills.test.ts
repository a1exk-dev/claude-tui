import type { SessionMessage } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { replay } from '../hooks/replay'
import { addLoad, type Catalog, dirSource, fullName, type SkillHints, skillDirs, type SkillLoad, skillsFrom, sourceOf } from '../hooks/skills'

// The `skills` Sidebar plugin's data (#175): each skill's source, the merge of
// its loads, and the rebuild from a session's messages.

// `$.session.usage` `skillFrontmatter` and `$.command.list()` as 2.1.292 gave them (#159).
const CATALOG: Catalog = {
  listed: [
    { name: 'tdd', source: 'userSettings', tokens: 1 },
    { name: 'deploy', source: 'projectSettings', tokens: 1 },
    { name: 'kit:review', source: 'plugin', pluginName: 'kit', tokens: 1 },
    { name: 'plugin-authoring', source: 'built-in', tokens: 1 },
    { name: 'team-style', source: 'syncedSkills', tokens: 1 },
    { name: 'docs:refunds', source: 'mcp', tokens: 1 },
  ],
  commands: [
    { name: 'context', description: '', source: 'builtin' },
    { name: 'kit:notes', description: '', source: 'plugin', plugin: 'kit' },
    { name: 'standup', description: '', source: 'user' },
  ],
  configDir: '/home/a/.claude',
}

test('a skill’s source, from the skill listing, else the command list, else its prefix', () => {
  const source = (name: string) => {
    const { kind, source } = sourceOf(name, CATALOG)
    return `${kind} ${source}`
  }
  expect(['tdd', 'deploy', 'kit:review', 'plugin-authoring', 'team-style', 'docs:refunds'].map(source)).toEqual([
    'user user',
    'project project',
    'plugin kit',
    'built-in built-in',
    'synced synced',
    'mcp docs',
  ])
  // Markdown commands that reach the model.
  expect(['kit:notes', 'standup'].map(source)).toEqual(['plugin kit', 'user user'])
  expect(source('acme:lint')).toBe('plugin acme')
})

// #396: a skill with `disable-model-invocation: true` is in neither the skill
// listing nor, as a project skill, anywhere the command list can say so.
test('a skill the model can’t invoke takes its source from the event, else its folder', () => {
  // The command list calls every file-backed command `user`.
  const catalog = { ...CATALOG, commands: [...CATALOG.commands, { name: 'wayfinder', description: '', source: 'user' as const }] }
  const source = (name: string, hints?: SkillHints) => sourceOf(name, catalog, hints).source
  expect(source('wayfinder')).toBe('user')
  expect(source('wayfinder', { source: 'projectSettings' })).toBe('project')
  expect(source('wayfinder', { source: 'plugin', pluginName: 'kit' })).toBe('kit')
  expect(source('wayfinder', { source: 'policySettings' })).toBe('policySettings')
  expect(source('wayfinder', { dir: '/srv/x/.claude/skills/wayfinder' })).toBe('project')
  // An event that states no source reads `built-in`: the lookup decides.
  expect(source('tdd', { source: 'built-in' })).toBe('user')
  // The command list's plugin outranks a folder.
  expect(source('kit:notes', { dir: '/srv/x/.claude/skills/notes' })).toBe('kit')
})

test('a skill folder is user under the config dir, project in another .claude', () => {
  const config = '/home/a/.claude'
  const text = (dir: string) => `Base directory for this skill: ${dir}\n\nDo the thing.`
  const dirs = skillDirs([
    text('/srv/x/.claude/skills/wayfinder'),
    'no skill here',
    text('/home/a/.claude/skills/notes'),
    text('/home/a/.claude/plugins/cache/kit/skills/review'),
  ])
  expect([...dirs.keys()]).toEqual(['wayfinder', 'notes', 'review'])
  expect([...dirs.values()].map((dir) => dirSource(dir, config))).toEqual(['project', 'user', undefined])
  expect(dirSource('/srv/x/.claude/commands/deploy', config)).toBe('project')
  expect(dirSource(undefined, config)).toBeUndefined()
})

test('a call names a skill by its full name, or by its name alone when one skill has it', () => {
  const catalog: Catalog = { ...CATALOG, commands: [...CATALOG.commands, { name: 'lab:notes', description: '', source: 'plugin', plugin: 'lab' }] }
  const names = ['tdd', '/tdd', 'review', 'notes', 'no-such-skill']
  expect(names.map((name) => fullName(name, catalog))).toEqual(['tdd', 'tdd', 'kit:review', 'notes', 'no-such-skill'])
})

const load = (state: SkillLoad['state'], agent?: string): SkillLoad => ({ name: 'tdd', kind: 'user', source: 'user', at: 1, state, ...(agent && { agent }) })

for (const { name, loads, state, agent } of [
  { name: 'a good load after a failed one', loads: [load('failed'), load('used')], state: 'used', agent: undefined },
  { name: 'a failed load after a good one', loads: [load('used'), load('failed')], state: 'used', agent: undefined },
  { name: 'a load in progress over a good one', loads: [load('used'), load('loading')], state: 'loading', agent: undefined },
  { name: '2 subagents name the first', loads: [load('used', 'Explore'), load('used', 'Plan')], state: 'used', agent: 'Explore' },
  { name: 'the main conversation after a subagent', loads: [load('used', 'Explore'), load('used')], state: 'used', agent: undefined },
  { name: 'a subagent after the main conversation', loads: [load('used'), load('used', 'Explore')], state: 'used', agent: undefined },
  { name: 'a failed load of the main conversation keeps the agent', loads: [load('used', 'Explore'), load('failed')], state: 'used', agent: 'Explore' },
  { name: 'a good load of a subagent after a failed one', loads: [load('failed'), load('used', 'Explore')], state: 'used', agent: 'Explore' },
]) {
  test(`the loads of one skill are one row: ${name}`, () => {
    const rows = loads.reduce<readonly SkillLoad[]>(addLoad, [])
    expect(rows.map((row) => [row.state, row.agent])).toEqual([[state, agent]])
  })
}

const said = (text: string): SessionMessage => ({ role: 'user', text, toolUses: [] })
const used = (id: string, skill: string, isError?: true): SessionMessage => ({
  role: 'assistant',
  text: '',
  toolUses: [{ tool_use_id: id, tool: 'Skill', input: { skill }, text: 'answer', ...(isError && { isError }) }],
})
const spawned = (id: string, agentId: string, type: string): SessionMessage => ({
  role: 'assistant',
  text: '',
  toolUses: [{ tool_use_id: id, tool: 'Agent', input: { subagent_type: type }, text: 'done', agentId }],
})

test('a session’s messages give its Skill uses and typed skills, never built-ins or a use with no answer', async () => {
  const pending: SessionMessage = { role: 'assistant', text: '', toolUses: [{ tool_use_id: 'p', tool: 'Skill', input: { skill: 'deploy' } }] }
  const messages = [
    said('<command-message>tdd</command-message>\n<command-name>/tdd</command-name>'),
    said('<command-name>/context</command-name>'),
    used('a', 'kit:review'),
    used('b', 'no-such-skill', true),
    said('<command-name>/tdd</command-name>'),
    pending,
  ]
  const rows = skillsFrom(await replay(async () => messages), CATALOG)
  expect(rows.map(({ name, state }) => `${name} ${state}`)).toEqual(['tdd used', 'kit:review used', 'no-such-skill failed'])
})

test('the messages of a subagent, also of a nested one, come after the call that started it', async () => {
  const conversations: Record<string, SessionMessage[]> = {
    main: [used('a', 'tdd'), spawned('b', 'agent-1', 'Explore'), spawned('c', 'gone', 'Plan'), used('d', 'deploy')],
    'agent-1': [said('<command-name>/standup</command-name>'), used('e', 'kit:review'), spawned('f', 'agent-2', 'Plan')],
    'agent-2': [used('g', 'team-style'), used('h', 'tdd')],
  }
  const rows = skillsFrom(await replay(async (agentId = 'main') => conversations[agentId]), CATALOG)
  expect(rows.map(({ name, agent }) => [name, agent])).toEqual([
    ['tdd', undefined],
    ['kit:review', 'Explore'],
    ['team-style', 'Plan'],
    ['deploy', undefined],
  ])
})

test('each tool use counts one time when Claude Code gives the kept messages two times', async () => {
  const messages = [used('a', 'tdd'), spawned('b', 'agent-1', 'Explore')]
  const asked: (string | undefined)[] = []
  const replayed = await replay(async (agentId) => {
    asked.push(agentId)
    return agentId ? [used('c', 'kit:review')] : [...messages, ...messages]
  })
  expect(replayed.flatMap(({ message }) => message.toolUses.map((use) => use.tool_use_id))).toEqual(['a', 'b', 'c'])
  expect(asked).toEqual([undefined, 'agent-1'])
})
