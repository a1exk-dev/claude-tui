// ctui's $.state contract. It survives a reload; /clear and /resume empty
// it, and a value kept with the conversation comes back on /resume.

// The git header's rows from a repo; `ahead` and `behind` only with an upstream.
export type GitRepo = {
  branch: string // the branch, or the short sha when detached
  detached?: true
  worktree?: true // a linked worktree
  ahead?: number
  behind?: number
  staged: number
  modified: number // conflicts count here
  untracked: number
  stashes: number
  added: number
  removed: number
}

// `repo` is absent outside a repo.
export type GitSnapshot = { path: string; repo?: GitRepo }

// `theme` is the selected Theme file's `name`, or `inherit`.
export type Versions = { ctui: string; claude: string; theme: string }

// `$.session.usage()`'s figures, as `session.measure` pushes them. The
// contract is self-contained, so the engine's types are restated here.
export type Usage = {
  context: { tokens?: number; window: number; percent?: number } // tokens and percent absent before the first response
  rateLimits: { kind: string; percentUsed: number; resetsAt?: string }[] // empty off a subscription
  cost?: { usd: number }
}

// What fills the context window, in tokens, from the main conversation's last
// reply: read from the cache, new input with the cache writes, and the reply.
// `old`: a later reply gave no counts. `compacted`: no reply since a compaction.
export type ContextFill =
  | { state: 'current' | 'old'; cache: number; input: number; reply: number }
  | { state: 'compacted' }

// A step of the main conversation for Speed, or the sum of a turn's steps.
export type SpeedStep = {
  turn: string // the turn's id
  at: number // when the (last) step's request went out, which names the step
  ttft?: number // ms, from the turn's first step, as `pp`
  pp?: number // tokens per second
  tokens: number // the output, 0 when it has no counts
  ms: number // from the first token to the end of the stream
}

// The last turn, and the TG of each turn before it that has one, from the oldest.
export type Speed = { older: number[]; last: SpeedStep }

// An MCP server of the session, by its `/mcp` name, in the state that Claude Code gives it.
export type McpServer = {
  name: string
  source: string // `user`, `project`, `local`, `claude.ai`, a plugin's name, `managed`, `enterprise`, `dynamic`
  state: 'connected' | 'pending' | 'failed' | 'needs-auth' | 'disabled'
  toolCount: number
}

// The calls of one MCP tool in the session.
export type McpUse = {
  tool: string // `mcp__<server>__<tool>`
  count: number
  failed: number
  agent?: string // the agent type of the first subagent, while only subagents called it
}

// Which icon a skill's source has; `other` is a source that ctui does not name.
export type SkillKind = 'user' | 'project' | 'built-in' | 'mcp' | 'plugin' | 'synced' | 'other'

// A skill that the session loaded: its name as `/skills` lists it
// (`kit:review`), its source and that source as a text.
export type SkillUse = {
  name: string
  kind: SkillKind
  source: string // `user`, a plugin's or an MCP server's name, …
  state: 'used' | 'failed' // failed: no load was good
  at: number // $.clock.now() of the first load; 0 when read from the messages
  agent?: string // the agent type of the first subagent, while only subagents loaded it
}

// One todo row: a Task tool task (`id` set) or a `TodoWrite` todo.
export type TodoItem = {
  id?: string
  subject: string
  status: 'pending' | 'in_progress' | 'completed'
}

// The list and which tools feed it: `none` when the session has no task tools.
export type Todo = { tools: 'task' | 'todowrite' | 'none'; items: TodoItem[] }

// A subagent, background shell or Workflow run the `agents` Sidebar plugin
// draws and the toasts report.
export type Task = {
  id: string // agentId, backgroundTaskId or Workflow taskId
  kind: 'agent' | 'shell' | 'workflow'
  type: string // subagentType, 'shell' or 'workflow'
  label: string // description, the command, or workflowName
  parent?: string // parent agent id or Workflow taskId
  owner?: string // shell only: the agent type of the subagent that started it, or `workflow`
  outputPath?: string // shell only: the file with its output, when Claude Code gives it
  transcriptDir?: string // workflow only
  status: string // running | completed | failed | killed | interrupted | other engine words
  startedAt: number // $.clock.now()
  endedAt?: number
  reason?: string // short failure reason
  listed?: string // agent only: the status $.agent.list() last gave, absent once it stops naming the agent
  provenAt?: number // agent only: when a list read or a turn.complete first proved the list held it
  aborted?: boolean // agent only: its last turn was aborted
  isFailureQuiet?: boolean // agent only: `reason` came while the toasts were off
}

// A subagent or a Workflow run that the conversation started. `end` is unset
// while it runs, and when ctui does not know how it ended.
export type Work = {
  id: string // agentId or Workflow taskId
  kind: 'agent' | 'workflow'
  type: string // subagentType or 'workflow'
  label: string
  end?: WorkEnd
}
// The end of the last run. `at` is 0 for an end that ctui read from the messages, which have no times.
export type WorkEnd = { status: 'completed' | 'failed' | 'stopped'; at: number; ms?: number; reason?: string }

// How a background shell ended. `code` is unset when Claude Code gives none, as after a signal.
export type ShellEnd = { state: 'exited'; code?: number } | { state: 'timeout' | 'killed' }

// What the full-screen view shows. A shell has its own copy, because an ended one leaves `tasks`.
export type View =
  | { kind: 'shell'; id: string; label: string; outputPath: string; end?: ShellEnd }
  | { kind: 'agent'; id: string; type: string; label: string }

// The `/ctui` menu's level, its Theme filter, and the top level's last pick.
// `plugin` is the level of one section, which `focus` names. `ring` is the
// element holding the ring: the selected row.
export type MenuLevel = 'top' | 'plugins' | 'plugin' | 'themes'
export type Menu = {
  level: MenuLevel
  filter: string
  picks: Partial<Record<MenuLevel, string>>
  focus?: string
  ring?: string
  entry?: number // bumped on a refused or reset Monthly cost: a new field shows the value in force
  from?: number // the first row of the list window
  asking?: true // `Reset all` waits for its second Enter
}

// A finished main-loop turn, matched to its footer by `durationMs`.
export type Turn = { durationMs: number; mode: string; model: string }

declare module 'claude-code' {
  interface PluginState {
    ctui: {
      folded: Record<string, boolean> // the person's clicks in this session, per section with the start state `folded` or `expanded`
      open: Record<string, readonly string[]> // per section, the lists and rows a click opened (`hooks/list.tsx`)
      scroll: number // Sidebar section offset, in rows
      now?: number // written by the tick while a timer shows
      git?: GitSnapshot
      usage?: Usage
      context?: ContextFill // kept with the conversation (`hooks/kept.ts`); unset before the first reply
      speed?: Speed // kept with the conversation, as `context`; unset before the first reply
      speedLive?: SpeedStep | null // the running turn's last step, with TG as an estimate; null or unset while no turn runs
      month?: { month: string; session: string; usd: number } // the ended sessions' cost in the local month `2026-10`, the current session left out
      mcpServers?: McpServer[] | null // unset until read, null while Claude Code gives no list. 1.0.5 kept another shape as `mcp`
      mcpUses?: McpUse[] // the newest call first, kept with the conversation; unset until read
      mcpObserved: Record<string, string> // tool segment → the source a run of its tool reported
      todo?: Todo
      mainTurn?: boolean // the main turn runs; false or unset while it does not
      usedSkills?: SkillUse[] // first load first, kept with the conversation; unset until read. 1.0.5 kept another shape as `skills`
      todoEnvSet?: boolean // ctui set CLAUDE_CODE_ENABLE_TODO_TOOLS
      versions?: Versions
      tasks: Record<string, Task> // what runs, and the subagents and Workflow runs that ended since the last change of the session
      work?: Work[] // kept with the conversation; unset until read
      model?: string // $.session.model(), from the tick
      effort?: string | null // the session's effort; null when the model takes none
      turns: Turn[] // every finished turn of the session: old footers redraw on scroll
      glass?: string | null // under `inherit`, the active custom /theme's glass; null or unset paints nothing
      rowBackground?: string | null // under `inherit`, that theme's background for the row below the pointer; null or unset is the theme key
      view?: View // the last opened view: it outlives a reload
      menu?: Menu // the open `/ctui` menu: it outlives a reload
      menuRefused?: boolean // this session toasted that `/ctui` couldn't register
      floorToasted?: boolean // this session toasted an engine below the support floor
      sectionToasts?: string[] // the toasts about External Sidebar plugins that this session showed, by key
    }
  }
}
