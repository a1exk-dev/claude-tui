import type { ApiMessage, SessionMessage } from 'claude-code'

import type { Task, Work, WorkEnd } from '../types'
import type { Replayed } from './replay'
import { notificationReason, parseTaskNotifications, waitsOnItsWork } from './tasks'

// The subagents and Workflow runs that a conversation started, with their ends.
// Claude Code drops an ended subagent after about 30 seconds, so ctui keeps them.
// The kept list takes each one at its start, so a rewind drops those that the
// removed messages started and no others.

export type EndedWork = Work & { end: WorkEnd }

// Claude Code keeps no value over 100,000 characters: about 200 for one entry.
const KEPT_MAX = 300

const workOf = ({ id, type, label }: Task, kind: Work['kind']): Work => ({ id, kind, type, label })

/** `held` with the work among `tasks` that started, each as one that runs. */
export function addWork(held: readonly Work[], tasks: readonly Task[]): Work[] {
  const started = tasks.flatMap((task) => (task.kind === 'shell' ? [] : [workOf(task, task.kind)]))
  const ids = new Set(started.map(({ id }) => id))
  return [...held.filter(({ id }) => !ids.has(id)), ...started].slice(-KEPT_MAX)
}

function endOf({ status, startedAt, endedAt = startedAt, reason }: Task): WorkEnd {
  const isFailed = status === 'failed'
  return {
    status: isFailed || status === 'completed' ? status : 'stopped',
    at: endedAt,
    ms: endedAt - startedAt,
    ...(isFailed && reason && { reason }),
  }
}

/** `held` with the ends that `tasks` knows. Work that runs again has none. */
export const withEnds = (held: readonly Work[], tasks: Readonly<Record<string, Task>>): Work[] =>
  held.map((work) => {
    const task = tasks[work.id]
    if (!task) return work
    const { end: _, ...rest } = work
    return task.status === 'running' ? rest : { ...rest, end: endOf(task) }
  })

/** The newest end first. The ends with no time are last, the last one read first. */
export const endedWork = (work: readonly Work[]): EndedWork[] =>
  work
    .filter((held): held is EndedWork => held.end !== undefined)
    .toReversed()
    .toSorted((a, b) => b.end.at - a.end.at)

const textIn = (record: unknown, key: string): string | undefined => {
  const value = typeof record === 'object' && record !== null ? (record as Record<string, unknown>)[key] : undefined
  return typeof value === 'string' && value ? value : undefined
}

/**
 * The work that the messages of a session show, with each end that they tell:
 * the result of a foreground subagent, a notification, or a TaskStop. Claude
 * Code writes false `stopped` notifications on /resume, so those tell nothing.
 * It stores no agent id for a foreground subagent that an API error ended, so
 * the id of the call stands in. A call that started no subagent has no such error.
 */
export function workFrom(replayed: readonly Replayed[]): Work[] {
  let work: Work[] = []
  // The entry moves to the end, so that the list has the sequence of the ends.
  const put = (entry: Work) => {
    work = [...work.filter(({ id }) => id !== entry.id), entry]
  }
  const end = (id: string | undefined, ended: Omit<WorkEnd, 'at'>) => {
    const held = work.find((entry) => entry.id === id)
    if (held) put({ ...held, end: { ...ended, at: 0 } })
  }
  for (const { message } of replayed) {
    for (const { tool_use_id: callId, tool, agentId, input, result, text = '', isError, durationMs } of message.toolUses) {
      const reason = tool === 'Agent' && isError ? notificationReason({ summary: text }) : undefined
      const id = agentId ?? (reason && callId)
      if (id && textIn(result, 'status') !== 'teammate_spawned') {
        const type = textIn(input, 'subagent_type') ?? 'general-purpose'
        put({ id, kind: 'agent', type, label: textIn(input, 'description') ?? type })
        if (reason) end(id, { status: 'failed', reason })
        else if (!isError && durationMs !== undefined) end(id, { status: 'completed', ms: durationMs })
      }
      const taskId = tool === 'Workflow' && !isError ? textIn(result, 'taskId') : undefined
      if (taskId) put({ id: taskId, kind: 'workflow', type: 'workflow', label: textIn(result, 'workflowName') ?? 'workflow' })
      if (tool === 'TaskStop' && !isError) end(textIn(result, 'task_id'), { status: 'stopped' })
    }
    if (message.role !== 'user') continue
    for (const note of parseTaskNotifications(message.text)) {
      const ms = note.durationMs === undefined ? {} : { ms: note.durationMs }
      const reason = notificationReason(note)
      if (note.status === 'failed') end(note.id, { status: 'failed', ...ms, ...(reason && { reason }) })
      else if (note.status === 'killed') end(note.id, { status: 'stopped', ...ms })
      else if (note.status === 'completed' && !waitsOnItsWork(note)) end(note.id, { status: 'completed', ...ms })
    }
  }
  return work.slice(-KEPT_MAX)
}

/**
 * The end of a subagent that does not run and whose end nothing tells: it
 * completed when its last message is an answer, else something stopped it.
 * An API error also reads as an answer in `messages`. Claude Code leaves it out
 * of `sent`, the form for the Messages API, which then ends with the user.
 */
export function endFrom(messages: readonly SessionMessage[], sent: readonly ApiMessage[]): WorkEnd {
  const last = messages.at(-1)
  if (last?.role !== 'assistant' || last.text === '' || last.toolUses.length) return { status: 'stopped', at: 0 }
  if (sent.at(-1)?.role !== 'user') return { status: 'completed', at: 0 }
  const reason = notificationReason({ summary: `API error: ${last.text}` })
  return { status: 'failed', at: 0, ...(reason && { reason }) }
}
