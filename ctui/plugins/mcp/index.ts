import type { ShownServer, ShownTool } from '../../hooks/mcp'
import type { McpServer } from '../../types'
import type { Role } from '../colors'
import { type Mark, MARKS } from '../marks'
import type { DataPlugin } from '../plugin'
import type { CtuiMark, CtuiRow } from '../section'

type State = McpServer['state']

// Each state's mark. A state in the folded title has its text; the others show their calls.
const STATES: Record<State, Mark> = {
  connected: MARKS.check_circle_outline,
  'needs-auth': MARKS.alert_circle,
  pending: MARKS.radiobox_marked,
  failed: MARKS.close_circle,
  disabled: MARKS.minus_circle_outline,
}
const TEXTS: Record<Exclude<State, 'connected'>, string> = {
  'needs-auth': 'sign in',
  pending: 'connecting',
  failed: 'failed',
  disabled: 'off',
}
// The states with a count in the folded title, in its sequence.
const COUNTED: State[] = ['failed', 'needs-auth', 'pending']

const markOf = (state: State): CtuiMark => ({ glyph: STATES[state].glyph, color: STATES[state].role })

const toolRow = ({ tool, name, count, failed, agent, isRunning }: ShownTool): CtuiRow => ({
  id: tool,
  name: { text: name, color: isRunning ? 'warning' : 'muted' },
  detail: [
    ...(agent === undefined || isRunning ? [] : [`@${agent}`]),
    ...(failed ? [{ text: `${failed} failed`, color: 'error' as const }] : []),
    `×${count}`,
  ],
})

// While a call runs, the mark moves in the role of the state, and the text stays.
const serverRow = ({ name, label, state, count, isRunning, tools }: ShownServer): CtuiRow => ({
  id: name,
  mark: isRunning ? { moves: true, color: STATES[state].role } : markOf(state),
  name: label,
  detail: state === 'connected' ? `×${count}` : { text: TEXTS[state], color: STATES[state].role },
  rows: tools.map(toolRow),
})

const unusedRow = ({ name, label, state, source, toolCount }: ShownServer): CtuiRow => ({
  id: name,
  mark: markOf(state),
  name: { text: label, color: 'muted' },
  detail: [`${source} ·`, state === 'disabled' ? { text: TEXTS.disabled, color: 'faint' } : `${toolCount} ${toolCount === 1 ? 'tool' : 'tools'}`],
  detailGap: 1,
})

// The MCP servers with a call, a problem or a connection in progress, then the ones that are not used.
const plugin: DataPlugin = {
  id: 'mcp',
  title: 'MCP',
  slot: 'section',
  needs: ['mcp'],
  section: ({ mcp }, { rowLimit }) => {
    const { shown = [], unused = [], connected, total } = mcp ?? {}
    const calls = shown.reduce((sum, { count }) => sum + count, 0)
    // A server with a call in progress does not count in its state.
    const quiet = shown.filter(({ isRunning }) => !isRunning)
    return {
      body: [
        shown.length
          ? { type: 'list', id: 'servers', rows: shown.map(serverRow), ...(rowLimit !== undefined && { limit: rowLimit }) }
          : { type: 'text', text: total === 0 ? 'no MCP servers' : 'no calls yet' },
        { type: 'closed-list', id: 'unused', text: `${unused.length} not used`, rows: unused.map(unusedRow), limit: 'all' },
      ],
      ...(total && { count: `${connected}/${total}` }),
      summary: {
        type: 'tally',
        items: [
          { mark: 'in-progress', count: shown.length - quiet.length },
          ...COUNTED.map((state) => ({ mark: markOf(state), count: quiet.filter((server) => server.state === state).length })),
          ...(calls ? [`×${calls}`] : []),
        ],
      },
    }
  },
}

export default plugin
