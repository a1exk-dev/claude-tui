import type { SessionMessage } from 'claude-code'

// The messages of a session from which ctui rebuilds what it did not keep: work
// from before ctui kept it, or from while ctui was off.

/**
 * `agent` is the agent type of the subagent whose message it is; none is the
 * main conversation's.
 */
export type Replayed = { message: SessionMessage; agent?: string }

/**
 * Every message that Claude Code still has, those of a subagent after the
 * message that started it, in the sequence of the main conversation. Each tool
 * use comes one time: after "Summarize from here" Claude Code gives the kept
 * messages two times. `read` gives the messages of the main conversation or of
 * one subagent, and nothing for a subagent that Claude Code no longer has.
 */
export async function replay(read: (agentId?: string) => Promise<readonly SessionMessage[] | undefined>): Promise<Replayed[]> {
  const seen = new Set<string>()
  const replayed: Replayed[] = []
  const add = async (messages: readonly SessionMessage[], agent?: string) => {
    for (const message of messages) {
      const toolUses = message.toolUses.filter(({ tool_use_id: id }) => !seen.has(id) && seen.add(id))
      replayed.push({ message: { ...message, toolUses }, ...(agent !== undefined && { agent }) })
      // One subagent after the other, so that a long session starts no burst of reads.
      for (const { agentId, input } of toolUses) {
        if (agentId === undefined) continue
        const type = typeof input.subagent_type === 'string' ? input.subagent_type : 'general-purpose'
        await add((await read(agentId)) ?? [], type)
      }
    }
  }
  await add((await read()) ?? [])
  return replayed
}
