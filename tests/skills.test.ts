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

for (const { name, expected } of [
  { name: 'tdd', expected: 'user user' },
  { name: 'deploy', expected: 'project project' },
  { name: 'kit:review', expected: 'plugin kit' },
  { name: 'plugin-authoring', expected: 'built-in built-in' },
  { name: 'team-style', expected: 'synced synced' },
  { name: 'docs:refunds', expected: 'mcp docs' },
  // Markdown commands that reach the model.
  { name: 'kit:notes', expected: 'plugin kit' },
  { name: 'standup', expected: 'user user' },
  { name: 'acme:lint', expected: 'plugin acme' },
]) {
  test(`the source of ${name}, from the skill listing, else the command list, else its prefix`, () => {
    const { kind, source } = sourceOf(name, CATALOG)
    expect(`${kind} ${source}`).toBe(expected)
  })
}

// #396: a skill with `disable-model-invocation: true` is in neither the skill
// listing nor, as a project skill, anywhere the command list can say so.
const HINTED: { name: string; skill: string; hints?: SkillHints; expected: string }[] = [
  // The command list calls every file-backed command `user`.
  { name: 'no hint', skill: 'wayfinder', expected: 'user' },
  { name: 'the source of the event', skill: 'wayfinder', hints: { source: 'projectSettings' }, expected: 'project' },
  { name: 'the plugin of the event', skill: 'wayfinder', hints: { source: 'plugin', pluginName: 'kit' }, expected: 'kit' },
  { name: 'a source that ctui does not know', skill: 'wayfinder', hints: { source: 'policySettings' }, expected: 'policySettings' },
  { name: 'its folder', skill: 'wayfinder', hints: { dir: '/srv/x/.claude/skills/wayfinder' }, expected: 'project' },
  { name: 'an event that states no source reads `built-in`: the lookup decides', skill: 'tdd', hints: { source: 'built-in' }, expected: 'user' },
  { name: 'the plugin of the command list outranks a folder', skill: 'kit:notes', hints: { dir: '/srv/x/.claude/skills/notes' }, expected: 'kit' },
]
for (const { name, skill, hints, expected } of HINTED) {
  test(`a skill the model can’t invoke takes its source from the event, else its folder: ${name}`, () => {
    const catalog = { ...CATALOG, commands: [...CATALOG.commands, { name: 'wayfinder', description: '', source: 'user' as const }] }
    expect(sourceOf(skill, catalog, hints).source).toBe(expected)
  })
}

test('the texts of the loaded skills give their folders', () => {
  const text = (dir: string) => `Base directory for this skill: ${dir}\n\nDo the thing.`
  const dirs = skillDirs([
    text('/srv/x/.claude/skills/wayfinder'),
    'no skill here',
    text('/home/a/.claude/skills/notes'),
    text('/home/a/.claude/plugins/cache/kit/skills/review'),
  ])
  expect([...dirs]).toEqual([
    ['wayfinder', '/srv/x/.claude/skills/wayfinder'],
    ['notes', '/home/a/.claude/skills/notes'],
    ['review', '/home/a/.claude/plugins/cache/kit/skills/review'],
  ])
})

for (const { name, dir, expected } of [
  { name: 'another .claude', dir: '/srv/x/.claude/skills/wayfinder', expected: 'project' },
  { name: 'the config dir', dir: '/home/a/.claude/skills/notes', expected: 'user' },
  { name: 'the folder of a plugin', dir: '/home/a/.claude/plugins/cache/kit/skills/review', expected: undefined },
  { name: 'a command in another .claude', dir: '/srv/x/.claude/commands/deploy', expected: 'project' },
  { name: 'no folder', dir: undefined, expected: undefined },
]) {
  test(`a skill folder is user under the config dir, project in another .claude: ${name}`, () => {
    expect(dirSource(dir, '/home/a/.claude')).toBe(expected)
  })
}

for (const { call, expected } of [
  { call: 'tdd', expected: 'tdd' },
  { call: '/tdd', expected: 'tdd' },
  { call: 'review', expected: 'kit:review' },
  // 2 plugins have it.
  { call: 'notes', expected: 'notes' },
  { call: 'no-such-skill', expected: 'no-such-skill' },
]) {
  test(`a call names a skill by its full name, or by its name alone when one skill has it: ${call}`, () => {
    const catalog: Catalog = { ...CATALOG, commands: [...CATALOG.commands, { name: 'lab:notes', description: '', source: 'plugin', plugin: 'lab' }] }
    expect(fullName(call, catalog)).toBe(expected)
  })
}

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
