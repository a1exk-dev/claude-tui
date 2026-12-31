import type { SessionMessage } from 'claude-code'

import type { McpUse } from '../types'
import type { Replayed } from './replay'

// The calls of MCP tools in a session (MEMORY.md "The `mcp` Sidebar plugin joins
// Claude Code's server list with the session's calls"): pure, from what register.tsx reads.

/** A call that ctui saw start. It stays until its end is in the kept uses. */
export type McpCall = {
  id: string // its `tool_use_id`
  tool: string // `mcp__<server>__<tool>`
  isRunning: boolean
  isCounted: boolean // the kept uses have it
}

/**
 * The uses, the newest call first, with one more call. The agent stays only
 * while no call came from the main conversation.
 */
export function addUse(uses: readonly McpUse[], { tool, agent }: { tool: string; agent?: string }): McpUse[] {
  const held = uses.find((use) => use.tool === tool)
  const caller = held && agent !== undefined ? held.agent : agent
  const use = { tool, count: (held?.count ?? 0) + 1, failed: held?.failed ?? 0, ...(caller !== undefined && { agent: caller }) }
  return [use, ...uses.filter((other) => other !== held)]
}

export const addFailure = (uses: readonly McpUse[], tool: string): McpUse[] =>
  uses.map((use) => (use.tool === tool ? { ...use, failed: use.failed + 1 } : use))

// The texts of a call that the person stopped with a plain "No" or Esc, on
// 2.1.358. The messages hold no other sign of it, and no such call failed.
const STOPPED = /STOP what you are doing and wait for the user|^\[Request interrupted by user/

const hasFailed = ({ isError, text = '' }: SessionMessage['toolUses'][number]) => isError === true && !STOPPED.test(text)

/**
 * The uses that the messages of a session show, less the calls in `except`. A
 * call with no answer was in progress when the session ended, and counts.
 */
export function usesFrom(replayed: readonly Replayed[], except: ReadonlySet<string>): McpUse[] {
  let uses: McpUse[] = []
  for (const { message, agent } of replayed) {
    for (const call of message.toolUses) {
      const { tool, tool_use_id: id } = call
      if (!tool.startsWith('mcp__') || except.has(id)) continue
      uses = addUse(uses, { tool, ...(agent !== undefined && { agent }) })
      if (hasFailed(call)) uses = addFailure(uses, tool)
    }
  }
  return uses
}
