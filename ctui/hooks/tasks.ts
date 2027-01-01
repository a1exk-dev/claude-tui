// Pure. The task model's text: task-notification parsing, failure reasons,
// toast texts and the toast queue's order (MEMORY.md "Agent and shell events
// go to toasts, the live list goes to the sidebar").

import type { Task } from '../types'
import { cutTo } from './cells'
import { formatElapsed } from './format'

export type TaskNotification = {
  id: string
  status: string // an open word: completed, failed, killed, ...
  summary?: string
  exitCode?: number
  durationMs?: number // a subagent's
}

const tag = (text: string, name: string) => new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(text)?.[1]?.trim()

// The `<task-notification>` block Claude Code writes when a background task
// ends, as checked on 2.1.288 (#13, #14, #15): engine text, not typed API, so
// recheck it on a version bump. Without a task id and a status it's not one.
export function parseTaskNotification(text: string): TaskNotification | undefined {
  const id = tag(text, 'task-id')
  const status = tag(text, 'status')
  if (!id || !status) return undefined
  const summary = tag(text, 'summary')
  const exitCode = summary && /exit code (\d+)/.exec(summary)?.[1]
  const durationMs = tag(text, 'duration_ms')
  return {
    id,
    status,
    ...(summary && { summary }),
    ...(exitCode && { exitCode: Number(exitCode) }),
    ...(durationMs && { durationMs: Number(durationMs) }),
  }
}

// Each notification in the text of a message.
export const parseTaskNotifications = (text: string): TaskNotification[] =>
  (text.match(/<task-notification>[\s\S]*?<\/task-notification>/g) ?? []).flatMap((block) => parseTaskNotification(block) ?? [])

const REASONS: Record<string, string> = {
  model_not_found: 'model not found',
  rate_limit: 'rate limited',
  overloaded: 'API overloaded',
  authentication_failed: 'auth failed',
  billing_error: 'billing',
  max_output_tokens: 'output limit',
}

// A `classic.StopFailure` error word as a short phrase (the map decision for #13).
export const failureReason = (error: string) => REASONS[error] ?? error.replaceAll('_', ' ')

// A failed notification's reason: an agent's API error cut at its first
// period, or a shell's exit code.
export function notificationReason(note: Pick<TaskNotification, 'summary' | 'exitCode'>): string | undefined {
  const api = note.summary && /API error: ([^.]+)/.exec(note.summary)?.[1]?.trim()
  return api || (note.exitCode !== undefined ? `exit code ${note.exitCode}` : undefined)
}

// One start or end of a task, or a notice of ctui itself. A stop shows nothing.
type TaskEvent = 'started' | 'done' | 'failed' | 'stopped'
type TaskToast = { event: TaskEvent; task: Task }
type Notice = { notice: string }
export type Toast = TaskToast | Notice

export const isNotice = (toast: Toast): toast is Notice => 'notice' in toast
const isTaskToast = (toast: Toast): toast is TaskToast => 'event' in toast
export const isStart = (toast: Toast) => isTaskToast(toast) && toast.event === 'started'

// One line: a toast draws `\n` as `�`.
const line = (text: string) => text.replace(/\s*\n\s*/g, ' ')

// The box draws 3 rows of 40 columns: a longer name would push out the time or the reason.
const NAME_COLUMNS = 60

const toastName = ({ label }: Task) => cutTo(line(label), NAME_COLUMNS)

const PLURAL = { agent: 'subagents', shell: 'shells', workflow: 'workflow runs' }

// The toast of `merged`, waiting toasts of one kind and one event, from the oldest.
function toastText(first: TaskToast, merged: readonly TaskToast[]) {
  const { event, task } = first
  if (merged.length > 1) return `${merged.length} ${PLURAL[task.kind]} ${event}: ${toastName(task)}, …`
  const title = `${task.type.charAt(0).toUpperCase()}${task.type.slice(1)} ${event}`
  const detail =
    event === 'done' ? formatElapsed((task.endedAt ?? task.startedAt) - task.startedAt) : event === 'failed' ? line(task.reason ?? '') : ''
  return `${title}: ${toastName(task)}${detail ? ` · ${detail}` : ''}`
}

// Adds a toast. An end or a stop drops its own task's waiting start, and a
// second equal event of one task replaces the first.
export function enqueue(queue: readonly Toast[], toast: Toast): Toast[] {
  if (isNotice(toast)) return [...queue, toast]
  const { event, task } = toast
  const rest = queue.filter(
    (waiting) => isNotice(waiting) || waiting.task.id !== task.id || (waiting.event !== event && waiting.event !== 'started'),
  )
  return event === 'stopped' ? rest : [...rest, toast]
}

// The next toast's text and what still waits: notices one by one, then
// failures, ends and starts, each merged with its equals.
export function takeNext(queue: readonly Toast[]): { text: string; rest: Toast[] } | undefined {
  const notice = queue.find(isNotice)
  if (notice) return { text: notice.notice, rest: queue.filter((toast) => toast !== notice) }
  const events = queue.filter(isTaskToast)
  for (const event of ['failed', 'done', 'started'] as const) {
    const first = events.find((toast) => toast.event === event)
    if (!first) continue
    const merged = events.filter((toast) => toast.event === event && toast.task.kind === first.task.kind)
    return { text: toastText(first, merged), rest: events.filter((toast) => !merged.includes(toast)) }
  }
  return undefined
}

// Ends a running task and returns its toast. Any end word but `completed` and
// `failed` is a stop (the person's, or Claude's TaskStop). An ended shell has no
// row, so it goes. A shell under a Workflow run raises no toast, nor does a
// failure from before the toasts came on. A run's end removes its shells.
export function endTask(
  tasks: Record<string, Task>,
  task: Task,
  status: string,
  now: number,
): Toast[] {
  const ended: Task = { ...task, status, endedAt: now }
  if (task.kind === 'shell') delete tasks[task.id]
  else tasks[task.id] = ended
  if (task.kind === 'workflow') {
    for (const child of Object.values(tasks)) if (child.parent === task.id) delete tasks[child.id]
  }
  const quiet = tasks[task.parent ?? '']?.kind === 'workflow'
  const event = status === 'completed' ? 'done' : status === 'failed' ? 'failed' : 'stopped'
  return quiet || (event === 'failed' && task.isFailureQuiet) ? [] : [{ event, task: ended }]
}

// One `$.agent.list()` read, less the teammates, and when it started: a slow
// one can predate what the rows already know.
export type AgentRead = { agents: readonly { id: string; status: string }[]; readAt: number }

const namedIn = (read: AgentRead) => new Set(read.agents.map((agent) => agent.id))

// Takes out the agents that are gone, with the shells under them and no toast.
function removeAgents(tasks: Record<string, Task>, gone: (agent: Task) => boolean) {
  const ids = new Set(Object.values(tasks).flatMap((task) => (task.kind === 'agent' && gone(task) ? [task.id] : [])))
  for (const task of Object.values(tasks)) {
    if (ids.has(task.id) || (task.kind === 'shell' && ids.has(task.parent ?? ''))) delete tasks[task.id]
  }
}

// Merges the rows carried across /clear or /resume. An agent the list doesn't
// name no longer exists: it stays out. Returns the rows it added.
export function mergeCarry(tasks: Record<string, Task>, carried: Record<string, Task>, read: AgentRead): Task[] {
  const named = namedIn(read)
  const kept = { ...carried }
  removeAgents(kept, (agent) => !named.has(agent.id))
  const added = Object.values(kept).filter(({ id }) => !tasks[id])
  for (const task of added) tasks[task.id] = task
  return added
}

// The list's words that end an agent. `running` starts an ended one again, and
// any other (`pending`, `waiting` on its own background work, `idle` after a
// named agent's turn, ...) changes no row (#246, #474).
const ENDED_STATUSES = new Set(['completed', 'failed', 'killed'])

const REFUSED = 'refused'

// An agent's end word: `completed` after a refused turn is a failure, so that a
// refusal never looks like a success (#474).
const endWord = (task: Task, status: string) => (status === 'completed' && task.reason === REFUSED ? 'failed' : status)

// The list names a new agent well within this: 48 to 414 ms after its spawn,
// as measured on 2.1.300 and 2.1.325 (#497).
const UNPROVEN_MS = 60_000

// Without proof that the list ever held it, a running row older than UNPROVEN_MS
// when the read started was left by ctui 1.0.3: how and when it ended is
// unknown, so it goes without an end (#497).
function removeUnprovenAgents(tasks: Record<string, Task>, read: AgentRead) {
  const named = namedIn(read)
  removeAgents(
    tasks,
    (agent) =>
      agent.status === 'running' &&
      agent.provenAt === undefined &&
      !named.has(agent.id) &&
      read.readAt - agent.startedAt > UNPROVEN_MS,
  )
}

// An agent the list stops naming has ended: a foreground one gets no other end
// (#474). That needs proof from before the read started that the list held it.
function endAbsentAgents(tasks: Record<string, Task>, read: AgentRead, now: number): Toast[] {
  const raised: Toast[] = []
  const named = namedIn(read)
  for (const held of Object.values(tasks)) {
    if (held.kind !== 'agent' || named.has(held.id) || held.provenAt === undefined || held.provenAt >= read.readAt) continue
    // With `listed` gone, a later `running` is a change and restarts the row.
    const { listed, ...task } = held
    tasks[task.id] = task
    if (task.status !== 'running') continue
    const status = task.aborted ? 'interrupted' : task.reason ? 'failed' : 'completed'
    raised.push(...endTask(tasks, task, status, now))
  }
  return raised
}

// Held agents take an end word or `running` when the list's status changes: a
// notice can end an agent the list still calls running (#67).
// `completed` isn't final: an agent can run again, but a failure doesn't turn
// into a success. A kill seen here is the person's own from /tasks: no toast.
// A read that started before the row ended says nothing of it, and its word
// isn't recorded: a later `running` is still a change and restarts the row.
export function applyAgentList(tasks: Record<string, Task>, read: AgentRead, now: number): Toast[] {
  removeUnprovenAgents(tasks, read)
  const raised = endAbsentAgents(tasks, read, now)
  for (const agent of read.agents) {
    const held = tasks[agent.id]
    if (held?.kind !== 'agent' || (held.listed === agent.status && held.provenAt !== undefined)) continue
    if (held.endedAt !== undefined && held.endedAt >= read.readAt) continue
    const task: Task = { ...held, listed: agent.status, provenAt: held.provenAt ?? now }
    tasks[agent.id] = task
    if (held.listed === agent.status || task.status === agent.status) continue
    if (agent.status === 'running') {
      const { endedAt, reason, aborted, ...rest } = task
      tasks[agent.id] = { ...rest, status: 'running', startedAt: now }
    } else if (!ENDED_STATUSES.has(agent.status)) {
      continue
    } else if (task.status === 'running') {
      raised.push(...endTask(tasks, task, endWord(task, agent.status), now))
    } else if (task.status !== 'failed') {
      tasks[agent.id] = { ...task, status: agent.status }
    }
  }
  return raised
}

// The end of a held agent's turn marks the row and never ends it: a killed
// background agent also reads `aborted`, just before the list says `killed`.
// Each mark is its last turn's alone; a `classic.StopFailure` reason stays.
export function markTurn(tasks: Record<string, Task>, id: string, reason: string, now: number) {
  const held = tasks[id]
  if (held?.kind !== 'agent') return
  const { aborted, reason: heldReason, ...task } = held
  const taskReason = reason === 'refusal' ? REFUSED : heldReason === REFUSED ? undefined : heldReason
  tasks[id] = {
    ...task,
    provenAt: held.provenAt ?? now,
    ...(reason === 'aborted' && { aborted: true }),
    ...(taskReason && { reason: taskReason }),
  }
}

// How a `completed` notification's summary ends when only the agent's turn did.
// Engine text, as checked on 2.1.300, 2.1.325 and 2.1.358 (#474): recheck it on a version bump.
const WAITING = '" is waiting on its own background work'
export const waitsOnItsWork = (note: TaskNotification) => note.summary?.endsWith(WAITING) ?? false

// How the summary of a shell that reached its time limit ends. Its status is
// `killed`, as for a stop. The text before it can hold a command of the person,
// so it counts only after the closing quote. Engine text, as read in the binary
// of 2.1.358: recheck it on a version bump.
const TIME_LIMIT = /" stopped after reaching its background time limit(?:; the sandbox blocked [^"]*)?$/
export const reachedTimeLimit = ({ summary = '' }: Pick<TaskNotification, 'summary'>) => TIME_LIMIT.test(summary)

// A notification ends a held shell or Workflow run, and a held agent that
// failed or completed. Claude Code also sends `completed` when an agent's turn
// ends with its own shell live, then wakes the agent (#474): a running row
// under the agent keeps it running, and so does the summary, since the shell
// can end before the notification arrives. A kill (the person's, from /tasks)
// raises no toast.
export function applyNotification(tasks: Record<string, Task>, note: TaskNotification, now: number): Toast[] {
  const task = tasks[note.id]
  if (!task) return []
  const reason = note.status === 'failed' ? notificationReason(note) : undefined
  if (task.kind === 'agent') {
    const reasoned = reason && !task.reason ? { ...task, reason } : task
    tasks[task.id] = reasoned
    const waits =
      waitsOnItsWork(note) ||
      Object.values(tasks).some((child) => child.parent === task.id && child.status === 'running')
    const ends = note.status === 'failed' || (note.status === 'completed' && !waits)
    return ends && task.status === 'running' ? endTask(tasks, reasoned, endWord(task, note.status), now) : []
  }
  if (task.status !== 'running') return []
  // Nobody stopped it, so the time limit is a failure.
  if (note.status === 'killed' && reachedTimeLimit(note)) return endTask(tasks, { ...task, reason: 'timeout' }, 'failed', now)
  return endTask(tasks, reason ? { ...task, reason } : task, note.status, now)
}
