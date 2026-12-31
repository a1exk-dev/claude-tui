import { formatElapsed } from '../../hooks/format'
import type { EndedWork } from '../../hooks/work'
import type { Task, WorkEnd } from '../../types'
import { WORK_ICONS } from '../marks'
import type { DataPlugin } from '../plugin'
import type { CtuiBlock, CtuiMark, CtuiRow, CtuiText } from '../section'

const ENDED: Record<WorkEnd['status'], CtuiMark> = { completed: 'done', failed: 'failed', stopped: 'off' }

const iconOf = (kind: Task['kind']): CtuiMark => ({ glyph: WORK_ICONS[kind].glyph, color: WORK_ICONS[kind].role })

// An agent name takes 10 columns at most.
const AGENT_COLUMNS = 10
const agentName = (type: string) => {
  const chars = [...type]
  return chars.length > AGENT_COLUMNS ? `${chars.slice(0, AGENT_COLUMNS - 1).join('')}…` : type
}

// The running tasks of `kind`, the oldest first. A subagent stands below the
// one that started it, while that one runs.
function running(tasks: Readonly<Record<string, Task>>, kind: Task['kind']): { task: Task; level: number }[] {
  const all = Object.values(tasks)
    .filter((task) => task.kind === kind && task.status === 'running')
    .sort((a, b) => a.startedAt - b.startedAt)
  const parentOf = ({ parent }: Task) => all.find(({ id }) => id === parent)?.id
  const under = (parent: string | undefined, level: number): { task: Task; level: number }[] =>
    all.filter((task) => parentOf(task) === parent).flatMap((task) => [{ task, level }, ...under(task.id, level + 1)])
  return under(undefined, 0)
}

const detailOf = ({ kind, type, owner, startedAt }: Task, now: number): string[] => {
  const time = formatElapsed(now - startedAt)
  if (kind === 'agent') return [agentName(type), time]
  return owner === undefined ? [time] : [`@${agentName(owner)}`, time]
}

const endedRow = ({ id, type, label, end }: EndedWork, opens: boolean): CtuiRow => ({
  id,
  ...(opens && { opens: true }),
  mark: ENDED[end.status],
  name: { text: label, color: 'muted' },
  detail: [agentName(type), ...(end.ms === undefined ? [] : [formatElapsed(end.ms)])].join(' · '),
  ...(end.reason && { under: { text: end.reason, color: 'error' as const } }),
})

const GROUPS = [
  { kind: 'agent', name: 'subagents' },
  { kind: 'shell', name: 'shells' },
  { kind: 'workflow', name: 'workflow runs' },
] as const

// The running work in a group for each kind, then the ended subagents and
// Workflow runs. The id of each row is that of its subagent, shell or run.
const plugin: DataPlugin = {
  id: 'agents',
  title: 'Agents & shells',
  slot: 'section',
  needs: ['tasks', 'ended', 'readable', 'now'],
  section: ({ tasks = {}, ended = [], readable, now }, { rowLimit }) => {
    const limit = rowLimit === undefined ? {} : { limit: rowLimit }
    const groups = GROUPS.map(({ kind, name }) => ({ kind, name, rows: running(tasks, kind) })).filter(({ rows }) => rows.length)
    const count = groups.reduce((sum, { rows }) => sum + rows.length, 0)
    const failed = ended.filter(({ end }) => end.status === 'failed').length
    const body = groups.flatMap(({ kind, name, rows }, index): CtuiBlock[] => [
      ...(index ? [{ type: 'blank' as const }] : []),
      { type: 'list', id: `${kind}-group`, rows: [{ id: name, mark: iconOf(kind), name: { text: name, color: 'muted' }, detail: `${rows.length}` }] },
      {
        type: 'list',
        id: kind,
        rows: rows.map(({ task, level }) => ({
          id: task.id,
          ...((task.outputPath || readable?.has(task.id)) && { opens: true }),
          level,
          mark: 'in-progress',
          name: task.label,
          detail: detailOf(task, now ?? task.startedAt),
        })),
        ...limit,
      },
    ])
    const text: CtuiText[] = [`${ended.length} ended`, ...(failed ? [{ text: ` · ${failed} failed`, color: 'error' as const }] : [])]
    return {
      body: [
        ...(count ? body : [{ type: 'text' as const, text: 'nothing running' }]),
        { type: 'closed-list', id: 'ended', text, rows: ended.map((held) => endedRow(held, readable?.has(held.id) ?? false)), ...limit },
      ],
      ...(count && { count: `${count} running` }),
      summary: {
        type: 'tally',
        items: [
          ...(count ? [{ mark: 'in-progress' as const }] : []),
          ...groups.map(({ kind, rows }) => ({ mark: iconOf(kind), count: rows.length })),
          { mark: 'failed', count: failed },
        ],
      },
    }
  },
}

export default plugin
