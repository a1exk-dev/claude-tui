import { expect, test } from 'claude-code/testing'

import { type McpSources, mcpList, mcpServers } from '../hooks/mcp'
import { addFailure, addUse, type McpCall, usesFrom } from '../hooks/mcp-calls'
import type { Replayed } from '../hooks/replay'
import type { McpServer, McpUse } from '../types'

const NO_SOURCES: McpSources = { enterprise: [], managed: [], local: [], project: [], user: [], observed: {} }
const listed = (...names: string[]) => names.map((name) => ({ name, state: 'connected' as const }))
const tools = (segment: string, ...names: string[]) => names.map((name) => ({ name: `mcp__${segment}__${name}`, mcp: true }))
const server = (name: string, over: Partial<McpServer> = {}): McpServer => ({ name, source: 'user', state: 'connected', toolCount: 1, ...over })
const use = (tool: string, over: Partial<McpUse> = {}): McpUse => ({ tool, count: 1, failed: 0, ...over })
const running = (tool: string, over: Partial<McpCall> = {}): McpCall => ({ id: tool, tool, isRunning: true, isCounted: true, ...over })

// The label drops the prefix that `/mcp` gives a name.
for (const { name, label } of [
  { name: 'playwright', label: 'playwright' },
  { name: 'claude.ai Claude Docs', label: 'Claude Docs' },
  { name: 'plugin:my_kit:linear', label: 'linear' },
]) {
  test(`the label of ${name}`, () => {
    expect(mcpList([server(name, { state: 'failed' })], [], [])?.shown.map((shown) => shown.label)).toEqual([label])
  })
}

// Claude Code's precedence, else `dynamic` (`--mcp-config`, which the mod can't read).
const SOURCES: McpSources = {
  enterprise: ['e'],
  managed: ['e', 'm'],
  local: ['m', 'l'],
  project: ['l', 'p', 'my.server'],
  user: ['p', 'u', 'dup'],
  observed: { dup: 'dynamic', claude_ai_Gmail: 'claudeai', plugin_kit_b: 'plugin' },
}
for (const { name, source } of [
  { name: 'e', source: 'enterprise' },
  { name: 'm', source: 'managed' },
  { name: 'l', source: 'local' },
  { name: 'p', source: 'project' },
  { name: 'my.server', source: 'project' },
  { name: 'u', source: 'user' },
  { name: 'x', source: 'dynamic' },
  { name: 'claude.ai Claude Docs', source: 'claude.ai' },
  { name: 'plugin:my_kit:linear', source: 'my_kit' },
  // What the run of a tool reported wins over the config files.
  { name: 'dup', source: 'dynamic' },
  { name: 'claude.ai Gmail', source: 'claude.ai' },
  { name: 'plugin:kit:b', source: 'kit' },
]) {
  test(`the source of ${name} is ${source}`, () => {
    expect(mcpServers(listed(name), [], SOURCES)[0]?.source).toBe(source)
  })
}

test('each tool counts for the server with the longest name that fits, and of 2 equal ones for the first', () => {
  const offered = [{ name: 'Bash', mcp: false }, ...tools('my_docs', 'read', 'write'), ...tools('a', 'x'), ...tools('a__b', 'y', 'z__z')]
  const servers = mcpServers(listed('my docs', 'my.docs', 'a', 'a__b', 'none'), offered, NO_SOURCES)
  expect(servers.map(({ name, toolCount }) => [name, toolCount])).toEqual([['my docs', 2], ['my.docs', 0], ['a', 1], ['a__b', 2], ['none', 0]])
})

test('the state comes from the list of Claude Code, also for a server with tools', () => {
  const servers = mcpServers([{ name: 'authy', state: 'needs-auth' }, { name: 'github', state: 'disabled' }], tools('authy', 'authenticate'), NO_SOURCES)
  expect(servers.map(({ state }) => state)).toEqual(['needs-auth', 'disabled'])
})

test('problems are first, then calls in progress, then the others, each A to Z; the rest are not used', () => {
  const servers = [
    server('zed', { state: 'failed' }),
    server('used'),
    server('off-used', { state: 'disabled' }),
    server('busy'),
    server('claude.ai Alpha', { state: 'needs-auth' }),
    server('slow', { state: 'pending' }),
    server('idle'),
    server('gone', { state: 'disabled' }),
  ]
  const list = mcpList(servers, [use('mcp__used__t'), use('mcp__off-used__t'), use('mcp__busy__t'), use('mcp__removed__t')], [running('mcp__busy__t')])
  expect(list?.shown.map(({ label }) => label)).toEqual(['Alpha', 'zed', 'busy', 'off-used', 'slow', 'used'])
  expect(list?.unused.map(({ label }) => label)).toEqual(['gone', 'idle'])
  expect([list?.connected, list?.total]).toEqual([3, 8])
})

test('with no server list there is no list, whatever ran', () => {
  expect(mcpList(undefined, [use('mcp__a__t')], [])).toBeUndefined()
})

// A call shows from its start, before ctui kept its count.
test('a call that is not counted yet shows one time, and its tool is first', () => {
  const uses = [use('mcp__a__old', { count: 3 })]
  const [shown] = mcpList([server('a')], uses, [running('mcp__a__new', { isCounted: false }), running('mcp__a__old')])?.shown ?? []
  expect(shown?.tools.map(({ name, count, isRunning }) => [name, count, isRunning])).toEqual([['new', 1, true], ['old', 3, true]])
  expect(shown?.count).toBe(4)
})

test('a use moves its tool to the front, and the agent stays while only subagents call it', () => {
  let uses = addUse([], { tool: 'a', agent: 'Explore' })
  uses = addUse(uses, { tool: 'b' })
  uses = addFailure(addUse(uses, { tool: 'a', agent: 'Plan' }), 'a')
  expect(uses).toEqual([{ tool: 'a', count: 2, failed: 1, agent: 'Explore' }, { tool: 'b', count: 1, failed: 0 }])
  expect(addUse(uses, { tool: 'a' })[0]).toEqual({ tool: 'a', count: 3, failed: 1 })
  expect(addUse(uses, { tool: 'b', agent: 'Plan' })[0]).toEqual({ tool: 'b', count: 2, failed: 0 })
})

// The texts that Claude Code 2.1.358 writes for a call that did not run or did not end.
const REJECTED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file)."
for (const { name, answer, failed } of [
  { name: 'a good end', answer: { text: 'ok' }, failed: 0 },
  { name: 'an error', answer: { text: 'the tool said no', isError: true as const }, failed: 1 },
  { name: 'a "No" with a comment', answer: { text: `${REJECTED} To tell you how to proceed, the user said:\nuse b`, isError: true as const }, failed: 1 },
  { name: 'a plain "No"', answer: { text: `${REJECTED} STOP what you are doing and wait for the user to tell you how to proceed.`, isError: true as const }, failed: 0 },
  { name: 'esc', answer: { text: '[Request interrupted by user for tool use]', isError: true as const }, failed: 0 },
  { name: 'no answer', answer: {}, failed: 0 },
]) {
  test(`from the messages, a call with ${name} counts, with ${failed} failed`, () => {
    const replayed: Replayed[] = [{ message: { role: 'assistant', text: '', toolUses: [{ tool_use_id: 'x', tool: 'mcp__a__t', input: {}, ...answer }] } }]
    expect(usesFrom(replayed, new Set())).toEqual([use('mcp__a__t', { failed })])
  })
}

test('the messages give the calls of MCP tools alone, with their agent, less the calls that ctui still counts', () => {
  const said = (id: string, tool: string, agent?: string): Replayed => ({
    message: { role: 'assistant', text: '', toolUses: [{ tool_use_id: id, tool, input: {}, text: 'ok' }] },
    ...(agent && { agent }),
  })
  const replayed = [said('1', 'mcp__a__t'), said('2', 'Bash'), said('3', 'mcp__a__u', 'Explore'), said('4', 'mcp__a__t')]
  expect(usesFrom(replayed, new Set(['4']))).toEqual([use('mcp__a__u', { agent: 'Explore' }), use('mcp__a__t')])
})
