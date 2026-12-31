import type { McpServer, McpUse } from '../types'
import type { McpCall } from './mcp-calls'

// The `mcp` Sidebar plugin's data (MEMORY.md "The `mcp` Sidebar plugin joins
// Claude Code's server list with the session's calls"): pure, from what register.tsx reads.

// The `/mcp` names each config source holds (names only: an entry can hold
// secrets), and the source a tool run reported for a server, by segment.
export type McpSources = Record<(typeof SCOPES)[number], readonly string[]> & {
  observed: Readonly<Record<string, string>> // `classic.PostToolUse` `mcp_server.source`
}

// Claude Code's own lookup order for a name's scope.
const SCOPES = ['enterprise', 'managed', 'local', 'project', 'user'] as const

// A /mcp name as it shows in tool names: `claude.ai Claude Docs` → `claude_ai_Claude_Docs`.
export const segmentOf = (name: string) => name.replace(/[^A-Za-z0-9_-]/g, '_')

const prefixOf = (name: string) => `mcp__${segmentOf(name)}__`

// The server of a tool. A segment can hold `__`, so the longest name that fits
// wins. Two names with one segment give their tools the same names: the first wins.
const serverOf = (tool: string, names: readonly string[]) =>
  names.filter((name) => tool.startsWith(prefixOf(name))).toSorted((a, b) => b.length - a.length)[0]

// Where a server comes from: what a tool run reported, else `claude.ai` or the
// plugin from its name, else the first config source holding it, else
// `dynamic` (`--mcp-config`, which the mod can't read).
function sourceOf(name: string, sources: McpSources) {
  const plugin = /^plugin:([^:]+):/.exec(name)?.[1]
  const observed = sources.observed[segmentOf(name)]
  if (observed) return observed === 'claudeai' ? 'claude.ai' : observed === 'plugin' && plugin ? plugin : observed
  if (name.startsWith('claude.ai ')) return 'claude.ai'
  return plugin ?? SCOPES.find((scope) => sources[scope].includes(name)) ?? 'dynamic'
}

// The servers that Claude Code lists, each with its source and its number of tools.
export function mcpServers(
  listed: readonly Pick<McpServer, 'name' | 'state'>[],
  tools: readonly { name: string; mcp: boolean }[],
  sources: McpSources,
): McpServer[] {
  const names = listed.map(({ name }) => name)
  const owners = tools.filter(({ mcp }) => mcp).map((tool) => serverOf(tool.name, names))
  return listed.map(({ name, state }) => ({
    name,
    source: sourceOf(name, sources),
    state,
    toolCount: owners.filter((owner) => owner === name).length,
  }))
}

export type ShownTool = McpUse & { name: string; isRunning: boolean }
export type ShownServer = McpServer & {
  label: string // the name less its `claude.ai ` or `plugin:<plugin>:` prefix
  count: number // of its calls
  isRunning: boolean
  tools: readonly ShownTool[] // the newest call first
}

// `shown` are the servers with a call, a problem or a connection in progress.
export type McpList = { shown: readonly ShownServer[]; unused: readonly ShownServer[]; connected: number; total: number }

const isProblem = ({ state }: McpServer) => state === 'failed' || state === 'needs-auth'
const groupOf = (server: ShownServer) => (isProblem(server) ? 0 : server.isRunning ? 1 : 2)

const byLabel = (a: ShownServer, b: ShownServer) => a.label.localeCompare(b.label) || a.name.localeCompare(b.name)

// The called tools, the newest call first. `calls` adds the ones that the kept
// uses do not have yet.
function shownTools(uses: readonly McpUse[], calls: readonly McpCall[]): Omit<ShownTool, 'name'>[] {
  const early = calls.filter(({ isCounted }) => !isCounted).map(({ tool }) => tool)
  const tools = new Set([...early.toReversed(), ...uses.map(({ tool }) => tool)])
  return [...tools].map((tool) => {
    const use = uses.find((held) => held.tool === tool) ?? { tool, count: 0, failed: 0 }
    const own = calls.filter((call) => call.tool === tool)
    return { ...use, count: Math.max(use.count, own.length), isRunning: own.some(({ isRunning }) => isRunning) }
  })
}

// What the section shows, undefined while Claude Code gives no server list. A
// call to a server that is not in the list does not show.
export function mcpList(servers: readonly McpServer[] | undefined, uses: readonly McpUse[], calls: readonly McpCall[]): McpList | undefined {
  if (!servers) return undefined
  const names = servers.map(({ name }) => name)
  const used = shownTools(uses, calls).map((tool) => ({ ...tool, server: serverOf(tool.tool, names) }))
  const all = servers.map((server): ShownServer => {
    const tools = used
      .filter((tool) => tool.server === server.name)
      .map(({ server: _, ...tool }) => ({ ...tool, name: tool.tool.slice(prefixOf(server.name).length) }))
    return {
      ...server,
      label: server.name.replace(/^claude\.ai /, '').replace(/^plugin:[^:]+:/, ''),
      count: tools.reduce((sum, { count }) => sum + count, 0),
      isRunning: tools.some(({ isRunning }) => isRunning),
      tools,
    }
  })
  const isShown = (server: ShownServer) => server.tools.length > 0 || isProblem(server) || server.state === 'pending'
  return {
    shown: all.filter(isShown).toSorted((a, b) => groupOf(a) - groupOf(b) || byLabel(a, b)),
    unused: all.filter((server) => !isShown(server)).toSorted(byLabel),
    connected: all.filter(({ state }) => state === 'connected').length,
    total: all.length,
  }
}
