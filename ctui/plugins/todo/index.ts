import type { TodoItem } from '../../types'
import type { DataPlugin } from '../plugin'
import type { CtuiMark, PlanPart, PlanRow } from '../section'

const PARTS: Record<TodoItem['status'], PlanPart> = { completed: 'done', in_progress: 'in-progress', pending: 'waiting' }

const inStatus = (items: readonly TodoItem[], status: TodoItem['status']) => items.filter((item) => item.status === status)

const text = (value: string) => ({ type: 'text' as const, text: value })

// Claude's task list (MEMORY.md "The `todo` Sidebar plugin turns the task tools
// on by default"). With no task tools, a hint to turn them on.
const plugin: DataPlugin = {
  id: 'todo',
  title: 'Todo',
  slot: 'section',
  needs: ['todo', 'mainTurn'],
  section: ({ todo, mainTurn }, cfg) => {
    if (!todo) return { body: [] }
    if (todo.tools === 'none') {
      return {
        body: cfg.tools
          ? [text('no task tools in this session')]
          : [text('no task tools on this model'), text('turn on ctui Task tools in /ctui')],
      }
    }
    const { items } = todo
    if (!items.length) return { body: [text('no tasks yet')] }

    const marks: Record<TodoItem['status'], CtuiMark> = {
      completed: 'done',
      in_progress: mainTurn ? 'in-progress' : 'in-progress-still',
      pending: 'waiting',
    }
    const rowOf = ({ subject, status }: TodoItem): PlanRow => ({
      mark: marks[status],
      name: { text: subject, color: status === 'in_progress' ? 'main' : 'muted' },
    })
    const fullRowOf = (item: TodoItem): PlanRow => ({ mark: marks[item.status], name: item.subject, wraps: true })

    const [done, now, waiting] = [inStatus(items, 'completed'), inStatus(items, 'in_progress'), inStatus(items, 'pending')]
    const next = waiting.slice(0, 2)
    const last = done.slice(-1)
    // With no item in progress, the first waiting item takes its place.
    const current = now.length ? now : next.slice(0, 1)
    const closed = [...last.map(rowOf), ...current.map(fullRowOf), ...next.slice(now.length ? 0 : 1).map(rowOf)]
    return {
      body: [
        {
          type: 'plan',
          id: 'items',
          parts: items.map(({ status }) => PARTS[status]),
          rows: current.length ? closed : [{ mark: 'done', name: { text: 'all done', color: 'muted' } }],
          ...(closed.length < items.length && { all: items.map(rowOf) }),
        },
      ],
      count: `${done.length}/${items.length}`,
      summary: {
        type: 'tally',
        items: [
          { mark: marks.in_progress, count: now.length },
          { mark: marks.completed, count: done.length },
          { mark: marks.pending, count: waiting.length },
        ],
      },
    }
  },
}

export default plugin
