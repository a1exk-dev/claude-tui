import type { EngineInterface, PaneOpenArgs, PluginOptions, Register, RenderElement, RenderSurface, RenderViewport, TurnStepResult } from 'claude-code'

import { plugins } from '../plugins'
import { type ClientPlaceholder, clientPlaceholders, type MenuPlaceholder, placeholdersIn, withClients } from '../plugins/clients'
import { colors } from '../plugins/colors'
import type { DrawnPlugin, SectionPlugin, SidebarData, SidebarUi } from '../plugins/plugin'
import type { ContextFill, GitSnapshot, McpUse, Menu, ShellEnd, SkillUse, Speed, Task, Todo, TodoItem, Turn, Usage, View, Work } from '../types'
import type { CtuiSection } from '../types/contract'
import { build } from './build'
import { type Config, isMonthly, readConfig, sectionConfig } from './config'
import { fillAfter, fillOf } from './context'
import { belowFloor, floorToast } from './floor'
import { checkSections, END, type Problem } from './external'
import { fitsPromptLine, formatReset, modelEffort, promptLabel, savedEffort } from './format'
import { isWorktreeFile, parseGit, tildify } from './git'
import { keep, type KeptValue } from './kept'
import { mcpList, type McpSources, mcpServers, segmentOf } from './mcp'
import { addFailure, addUse, type McpCall, usesFrom } from './mcp-calls'
import {
  type Cached,
  COST_PREFIX,
  costKey,
  lastCosts,
  monthOf,
  monthStart,
  monthTotal,
  showsCost,
  staleTranscripts,
  type Transcript,
} from './month'
import { grey, inheritGlass, rowBackgroundOf, themeFile } from './glass'
import { closeItems, toggleItem } from './list'
import { replay } from './replay'
import { addLoad, type Catalog, fullName, type SkillHints, skillDirs, skillList, type SkillLoad, skillName, skillsFrom, sourceOf } from './skills'
import { ESC_KEY, keyOfItem, menuView, type MenuWindow } from './menu'
import { type Change, CLI_ONLY, failedText, FILTER, isMonthlyKey, levelRows, MENU_START, type MenuFacts, monthlyKey, NO_CONFIG, PARENT, type Part, rowKey, selectedOf, settingKey, stopsOf, takenBy, type ThemeName, topKey, windowFrom, withSelected } from './menu-rows'
import type { MenuRowPost } from './menurow'
import { inTurn, type Saved, savedOf, saveEntry, saveRecord, type StoreKey } from './settings'
import { type Control, controlOf, sidebar, type SidebarInput } from './sidebar'
import { END_BYTES, endOfNote, HELD_READ_BYTES, outputOf, READ_BYTES, shownStart } from './shell-output'
import { addStep, counted, estimated, measured, meterOf, type StepMeter } from './speed'
import { assistantMessage } from './skin/assistant'
import { promptLabelRow } from './skin/prompt'
import { hasToolRow, toolLine, toolRow } from './skin/tool'
import { turnOf, turnWord } from './skin/turn'
import { isOwnPrompt, userMessage } from './skin/user'
import {
  applyAgentList,
  applyNotification,
  endTask,
  enqueue,
  failureReason,
  isNotice,
  isStart,
  markTurn,
  mergeCarry,
  parseTaskNotification,
  takeNext,
  type Toast,
} from './tasks'
import { transcriptOf } from './transcript'
import { viewBody, type Viewed } from './view'
import { addWork, endedWork, endFrom, withEnds, workFrom } from './work'

const SIDEBAR = 'sidebar'
const FOLDED = { plugin: 'ctui', key: 'folded' } as const
const OPEN = { plugin: 'ctui', key: 'open' } as const
const SCROLL = { plugin: 'ctui', key: 'scroll' } as const
const GIT = { plugin: 'ctui', key: 'git' } as const
const VERSIONS = { plugin: 'ctui', key: 'versions' } as const
const USAGE = { plugin: 'ctui', key: 'usage' } as const
const CONTEXT = { plugin: 'ctui', key: 'context' } as const
const SPEED = { plugin: 'ctui', key: 'speed' } as const
const SPEED_LIVE = { plugin: 'ctui', key: 'speedLive' } as const
const NOW = { plugin: 'ctui', key: 'now' } as const
const MONTH = { plugin: 'ctui', key: 'month' } as const
const ENGINE_SERVERS = { plugin: 'engine', key: 'servers' } as const // Claude Code's own list
const MCP_SERVERS = { plugin: 'ctui', key: 'mcpServers' } as const
const MCP_USES = { plugin: 'ctui', key: 'mcpUses' } as const
const MCP_OBSERVED = { plugin: 'ctui', key: 'mcpObserved' } as const
const TODO = { plugin: 'ctui', key: 'todo' } as const
const USED_SKILLS = { plugin: 'ctui', key: 'usedSkills' } as const
const MAIN_TURN = { plugin: 'ctui', key: 'mainTurn' } as const
const TODO_ENV_SET = { plugin: 'ctui', key: 'todoEnvSet' } as const
const TASKS = { plugin: 'ctui', key: 'tasks' } as const
const WORK = { plugin: 'ctui', key: 'work' } as const
const MODEL = { plugin: 'ctui', key: 'model' } as const
const EFFORT = { plugin: 'ctui', key: 'effort' } as const
const TURNS = { plugin: 'ctui', key: 'turns' } as const
const GLASS = { plugin: 'ctui', key: 'glass' } as const
const ROW_BACKGROUND = { plugin: 'ctui', key: 'rowBackground' } as const

// The dock docks from 110 terminal columns; the Sidebar asks 42, or 53 from 160.
const DOCK_COLUMNS = 110
const GAP = 2 // columns between the transcript rows ctui draws and the docked Sidebar's rule
const widthFor = (terminalColumns: number) => (terminalColumns >= 160 ? 53 : 42)

// The `/ctui` menu's pane, its model, and whether this session already toasted a taken or refused `/ctui`.
const MENU_PANE = 'ctui'
const MENU = { plugin: 'ctui', key: 'menu' } as const
const MENU_REFUSED = { plugin: 'ctui', key: 'menuRefused' } as const

// The pane that shows a shell's output or a subagent's messages over the whole
// window, what it shows, and how often ctui reads while it is open.
const VIEW_PANE = 'view'
const VIEW = { plugin: 'ctui', key: 'view' } as const
const VIEW_MS = 1000

// Whether this session already toasted an engine below the support floor.
const FLOOR_TOASTED = { plugin: 'ctui', key: 'floorToasted' } as const
// The toasts about sections of External Sidebar plugins that this session already showed, by key.
const SECTION_TOASTS = { plugin: 'ctui', key: 'sectionToasts' } as const

// The enterprise MCP file on Linux and macOS.
const ENTERPRISE_MCP = ['/etc/claude-code/managed-mcp.json', '/Library/Application Support/ClaudeCode/managed-mcp.json']

const GIT_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'Bash'])

// What `/effort <args>` sets for the session.
const EFFORT_LEVELS = new Set(['low', 'medium', 'high', 'xhigh', 'max'])

// The month total rescans this often while the cost row shows.
const SCAN_MS = 60_000

// Toasts come at most this often: the engine drops one within 2 s of the last.
const TOAST_GAP_MS = 2100
// A start waits this long for the starts beside it, so that they merge.
const START_MERGE_MS = 500

// The estimate of the running step moves this often.
const ESTIMATE_MS = 500

// Module state: a reload starts a fresh environment.
// The settings in force, and what follows from them: only `use` writes them.
let options: PluginOptions = {} // `/config`'s values
let saved: Saved = {} // the store's
let config = readConfig(options)
let enabled: readonly (SectionPlugin | DrawnPlugin)[] = [] // in the saved order; the Sidebar places the header and footer by slot
let external: readonly CtuiSection[] = [] // the sections of External Sidebar plugins, as last answered
let externalRunning = false
let needs = new Set<keyof SidebarData>()
let inherit = true
let look: ReturnType<typeof themeLook> | undefined // read once per Theme
let tick: { cancel: () => void } | undefined
let gitRunning = false
let gitAgain = false // a refresh came while git ran: run once more after it
let checking = false // a viewport check is queued
let waiting = false // open but not placed: open again on the person's prompt
let requested: number | undefined // the columns last asked for
let isBeside = false // the menu or a view is open, so Claude Code draws a tab for the Sidebar
let maxScroll = 0 // the sections window's last offset, as last drawn
let isStoreRead = false // since the load: until then, `config` holds no value of the store
let menuWindow: MenuWindow = { from: 0, room: 0, keys: [] } // the menu's list, as last drawn
let isMenuDocked = false // the menu's place, as last drawn
let monthRunning = false
let contextAsked: string | undefined // the session whose last reply's counts were asked for
let runningStep: StepMeter | undefined // the running turn's last step
let estimates: { cancel: () => void } | undefined // the timer of its estimate
let speedSaved: Promise<unknown> = Promise.resolve() // the last step's write
let lastScan = -Infinity // when the month total last scanned
let mcpRunning = false
// `.claude.json`'s user and local MCP server names.
type ClaudeJson = { path: string; project: string; mtimeMs?: number; user: string[]; local: string[] }
let claudeJson: ClaudeJson | undefined
// The approved project, managed and enterprise MCP server names, read at start and on /cd.
let mcpFiles: Pick<McpSources, 'project' | 'managed' | 'enterprise'> = { project: [], managed: [], enterprise: [] }
// The sources tool runs reported, by segment, also kept in `$.state`: a reload
// resets this, `/clear` and `/resume` empty that, and the servers outlive both.
let mcpObserved: Record<string, string> = {}
// The calls of MCP tools that run, or whose end is not kept yet. Module state,
// never `$.state`: a call can start under one module and end under the one that
// a reload brings, which never sees its end. A reload thus drops the calls, and
// no mark moves for good.
let mcpCalls: McpUseCall[] = []
// The active custom /theme file, last read: undefined until the first read, and
// with no path for a /theme that has no file.
let themeSeen: { path?: string; mtimeMs?: number } | undefined
let themeNames: ThemeName[] | undefined // every Theme's slug and name, read once
let todoRunning = false
let todoAgain = false // a reload came while one ran: run once more after it
const NO_CATALOG: Catalog = { commands: [], configDir: '' }
let catalog: Catalog | undefined // the skills and commands, as last read
let skillsRunning = false
// The calls of the Skill tool that run. Module state, as `mcpCalls` is: a reload
// drops them, and no mark moves for a call whose end ctui does not see.
let skillCalls: SkillCall[] = []
let tasksChain: Promise<unknown> = Promise.resolve() // task updates, one at a time
let carry: Record<string, Task> | undefined // running tasks across /clear and /resume
let toasts: Toast[] = []
let toasting = false
let lastToast = -Infinity
let agentsRunning = false
// The tasks' toasts came on: an end that the next list read finds can be from before that.
let hasOldEnds = false
let endsRunning = false
const lostEnds = new Set<string>() // subagents of this session whose messages Claude Code refused
// The subagents whose messages ctui asked for, and whether Claude Code gave them.
// It can refuse them once its list no longer names the subagent, so ctui asks again then.
const readable = new Map<string, { isListed: boolean; isReadable: boolean }>()
let readableRunning = false
let viewed: Viewed | undefined // what ctui read for the open view
let viewTick: { cancel: () => void } | undefined // runs only while the view is open
let viewRunning = false
let themes: readonly string[] | undefined // the `theme` setting's options, read once
let hint = '' // PromptHint's text, as the engine last drew it
let dockColumns = 0 // the docked Sidebar's columns, its rule included; 0 while it isn't docked
let savedFolds: Saved = {} // the fold state all sessions share, as last read or saved
let unsaved: Record<string, boolean> = {} // the clicks on sections with the start state `last` that the store does not hold
let clicks: Record<string, boolean> = {} // `$.state`'s `folded`, which `/clear` and `/resume` empty
let savedLevel: { model: string; level: unknown } | undefined // modelSettings[model].effortLevel at the last poll
let effortCarry: string | null | undefined // the session's effort across /clear and /resume
let mode: string | undefined // the latest main-loop permission_mode
let stepModel: string | undefined // the last main-loop turn.step's model
let lastTurn: { turn: Turn; at: number } | undefined // the latest main-loop turn.complete's record
const drawnFooters = new Set<string>() // TurnDuration instances drawn since load

// The columns last asked for, else the Sidebar's at the narrowest dock.
const askedColumns = () => requested ?? widthFor(DOCK_COLUMNS)

// The values of several reads of `$.state`, each under its name in `reads`.
async function valuesOf<T extends Record<string, unknown>>(reads: { [Name in keyof T]: Promise<{ value: T[Name] }> }): Promise<T> {
  const entries = Object.entries(reads).map(async ([name, read]) => [name, (await read).value])
  return Object.fromEntries(await Promise.all(entries)) as T
}

const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b)

// A hook's answer from its own call: the result alone, so core maps it for this
// call's tool_use_id. A deny or error passes through unchanged.
async function ownCall<R extends { deny?: string; isError?: true; result?: unknown }>(call: Promise<R>): Promise<R> {
  const ran = await call
  return ran.deny !== undefined || ran.isError ? ran : ({ result: ran.result } as R)
}

// Whether the cwd is in a linked worktree, whose `.git` is a file that names it.
// Reading the folder of a main working tree throws.
async function isWorktree($: EngineInterface) {
  return isWorktreeFile(await $.fs.read(`${await projectOf($)}/.git`))
}

// A run still going takes this refresh as one more run after it ends.
async function refreshGit($: EngineInterface) {
  if (gitRunning) {
    gitAgain = true
    return
  }
  gitRunning = true
  try {
    // Each command is written whole, so the directory's scan reads it as fixed
    // text; `ctui/README.md` "What ctui watches" names all three.
    const git: GitSnapshot = { path: tildify(await $.session.cwd(), await $.env.get('HOME')) }
    const status = await $.process
      .run(['git', '--no-optional-locks', 'status', '--porcelain=v2', '--branch'])
      .catch(() => undefined)
    if (status?.exitCode === 0) {
      // On an unborn branch the numstat fails: it counts as 0.
      const [stash, numstat, worktree] = await Promise.all([
        $.process.run(['git', '--no-optional-locks', 'stash', 'list']).catch(() => undefined),
        $.process.run(['git', '--no-optional-locks', 'diff', '--numstat', 'HEAD']).catch(() => undefined),
        isWorktree($).catch(() => false),
      ])
      const out = (result: typeof stash) => (result?.exitCode === 0 ? result.stdout : '')
      git.repo = { ...parseGit(status.stdout, out(stash), out(numstat)), ...(worktree && { worktree }) }
    }
    const { value } = await $.state.get(GIT)
    if (differs(value, git)) await $.state.set(GIT, git)
  } finally {
    gitRunning = false
  }
  if (gitAgain) {
    gitAgain = false
    await refreshGit($)
  }
}

// `/clear` and `/resume` empty `$.state` with no `session.start`: the Sidebar's
// next draw and the tick refill it.
async function refillVersions($: EngineInterface, slug: string) {
  const { value } = await $.state.get(VERSIONS)
  if (!value) await loadVersions($, slug)
}

// `slug` is the `theme` setting; the footer shows the Theme file's `name`, as `/theme` lists it.
async function loadVersions($: EngineInterface, slug: string) {
  const name =
    slug === 'inherit' ? slug : String(JSON.parse(await $.fs.read(`${$.plugin.root}/themes/${slug}.json`)).name)
  const versions = { ctui: build($.plugin.root), claude: (await $.session.version()).version, theme: name }
  const { value } = await $.state.get(VERSIONS)
  if (differs(value, versions)) await $.state.set(VERSIONS, versions)
}

// The context and limits figures, from `$.session.usage()` or a `session.measure`.
async function setUsage($: EngineInterface, { context, rateLimits, cost }: Usage) {
  const usage: Usage = { context, rateLimits, ...(cost && { cost }) }
  const { value } = await $.state.get(USAGE)
  if (differs(value, usage)) await $.state.set(USAGE, usage)
}

async function loadUsage($: EngineInterface) {
  await setUsage($, await $.session.usage())
}

// `/clear` and `/resume` empty `$.state` with no `session.start`: the Sidebar's
// next draw and the tick refill it.
async function refillUsage($: EngineInterface) {
  const { value } = await $.state.get(USAGE)
  if (!value) await loadUsage($)
}

// What every kept value takes from `$`. Its key and `lasts` stay literals at the call.
const keptIn = ($: EngineInterface): Pick<KeptValue<unknown>, 'session' | 'later'> => ({
  session: () => $.session.id(),
  later: (run) => $.clock.after(0, run),
})

// With no kept value, writes what `rebuild` reads from the session: one from
// before ctui kept the value, or a rewind to before its first write.
async function refill<T>(kept: KeptValue<T>, rebuild: () => Promise<() => T>) {
  const [{ value }, session] = await Promise.all([kept.read(), kept.session()])
  if (value) return
  const rebuilt = await rebuild()
  await keep(kept, session, (held) => held ?? rebuilt())
}

function contextKey($: EngineInterface): KeptValue<ContextFill> {
  return {
    ...keptIn($),
    read: () => $.state.get(CONTEXT),
    write: (value, ifVersion) => $.state.set(CONTEXT, value, { ifVersion, lasts: 'transcript' }),
  }
}

// With no kept value, asks Claude Code one time for the last reply's counts: a
// session from before ctui kept them, or a rewind to before the first one.
async function refillContext($: EngineInterface) {
  const [{ value }, session] = await Promise.all([$.state.get(CONTEXT), $.session.id()])
  if (value) contextAsked = undefined
  if (value || contextAsked === session) return
  contextAsked = session
  // `summary` makes no request, `full` calls the token-count API.
  const { context } = await $.session.usage({ breakdown: 'summary' })
  const last = context.breakdown?.apiUsage
  if (last) await keep(contextKey($), session, (held) => held ?? fillOf(last))
}

function speedKey($: EngineInterface): KeptValue<Speed> {
  return {
    ...keptIn($),
    read: () => $.state.get(SPEED),
    write: (value, ifVersion) => $.state.set(SPEED, value, { ifVersion, lasts: 'transcript' }),
  }
}

// The time, or undefined when another mod refuses the clock.
const timeOf = ($: EngineInterface) => $.clock.now().catch(() => undefined)

// Shows a step of the main conversation as it runs: its values, then its
// estimate on each beat of the timer, which goes on between the turn's steps.
async function startEstimates($: EngineInterface, meter: StepMeter) {
  runningStep = meter
  estimates ??= $.clock.every(ESTIMATE_MS, () => {
    void writeEstimate($).catch(() => undefined)
  })
  await writeEstimate($)
}

async function writeEstimate($: EngineInterface) {
  const meter = runningStep
  if (!meter) return
  const step = estimated(meter, await $.clock.now())
  const { value } = await $.state.get(SPEED_LIVE)
  // The turn or the session can end during the reads: its estimate then stays away.
  if (meter === runningStep && differs(value, step)) await $.state.set(SPEED_LIVE, step)
}

function stopEstimates() {
  runningStep = undefined
  estimates?.cancel()
  estimates = undefined
}

// The estimate goes only once the last step's own values are there. The state
// can also hold one from before a reload of this module.
async function endEstimates($: EngineInterface) {
  stopEstimates()
  await speedSaved
  if (!runningStep) await $.state.set(SPEED_LIVE, null)
}

// The usage says whether the cost row shows: the month follows it.
async function refillUsageAndMonth($: EngineInterface, monthCost: boolean, choice: Config['limits']['cost']) {
  await refillUsage($)
  if (monthCost) await refreshMonth($, choice)
}

// The session's first usage, then the `now` and month rows that read it, neither awaited.
async function loadUsageAndMonth(
  $: EngineInterface,
  now: boolean,
  monthCost: boolean,
  choice: Config['limits']['cost'],
) {
  await loadUsage($)
  if (now) void setNow($).catch(() => undefined)
  if (monthCost) void refreshMonth($, choice).catch(() => undefined)
}

// `now` moves when a reset time shown would read differently.
async function setNow($: EngineInterface) {
  const usage = await $.state.get(USAGE)
  const resets = usage.value?.rateLimits.flatMap((limit) => (limit.resetsAt ? [limit.resetsAt] : [])) ?? []
  if (!resets.length) return
  const now = await $.clock.now()
  const { value } = await $.state.get(NOW)
  if (value === undefined || resets.some((at) => formatReset(at, now) !== formatReset(at, value))) {
    await $.state.set(NOW, now)
  }
}

// Claude Code's config dir: `CLAUDE_CONFIG_DIR`, else `~/.claude`.
const configDirOf = async ($: EngineInterface) =>
  (await $.env.get('CLAUDE_CONFIG_DIR')) || `${await $.env.get('HOME')}/.claude`

// The main transcripts written since `since`, the current session's left out:
// `<config dir>/projects/<project>/<session id>.jsonl`.
async function listTranscripts($: EngineInterface, since: number, current: string) {
  const dir = await configDirOf($)
  const projects = (await $.fs.list(`${dir}/projects`)).filter((entry) => entry.kind === 'dir')
  const lists = await Promise.all(
    projects.map(async ({ name }) => {
      const path = `${dir}/projects/${name}`
      return (await $.fs.list(path)).flatMap(({ name, kind, mtimeMs, size }): Transcript[] => {
        const session = name.endsWith('.jsonl') ? name.slice(0, -'.jsonl'.length) : ''
        return kind === 'file' && session && session !== current && mtimeMs >= since
          ? [{ session, path: `${path}/${name}`, mtimeMs, size }]
          : []
      })
    }),
  )
  return lists.flat()
}

// The ended sessions' cost this month (#147): each transcript's last
// `cost-state`, cached per session in `$.store` so unchanged transcripts aren't
// read again and totals outlive the 30-day transcript sweep. A failed scan
// keeps the cached totals; the next one retries. The total is set before the
// store writes, which take about 1 ms each (#562): a total not stored, after a
// failed write or an early exit, is read from its transcript again.
async function scanMonth($: EngineInterface) {
  if (monthRunning) return
  monthRunning = true
  try {
    const [now, current] = await Promise.all([$.clock.now(), $.session.id()])
    lastScan = now
    const month = monthOf(now)
    const prefix = costKey(month, '')
    const keys = await $.store.keys()
    const cached: Record<string, Cached> = {}
    const read: Record<string, Cached> = {}
    for (const key of keys) {
      if (key.startsWith(prefix)) cached[key.slice(prefix.length)] = (await $.store.get(key)) as Cached
      // Earlier months' totals go.
      else if (key.startsWith(COST_PREFIX)) await $.store.delete(key).catch(() => undefined)
    }
    try {
      const stale = staleTranscripts(await listTranscripts($, monthStart(now), current), cached)
      if (stale.length) {
        const grep = ['grep', '-h', '-F', '"type":"cost-state"', '--', ...stale.map((t) => t.path)]
        const { exitCode, stdout, isStdoutTruncated } = await $.process.run(grep)
        // 1 is no line found.
        if (exitCode > 1 || isStdoutTruncated) throw new Error(`grep exited ${exitCode}`)
        const costs = lastCosts(stdout)
        for (const { session, mtimeMs, size } of stale) read[session] = { usd: costs[session] ?? 0, mtimeMs, size }
      }
    } catch {
      // Failed: the cached totals stand until the next scan.
    }
    const total = { month, session: current, usd: monthTotal({ ...cached, ...read }, current) }
    const { value } = await $.state.get(MONTH)
    if (differs(value, total)) await $.state.set(MONTH, total)
    for (const [session, entry] of Object.entries(read)) await $.store.set(costKey(month, session), entry)
  } catch {
    // The store can't be read or written: the last total stands.
  } finally {
    monthRunning = false
  }
}

// Scans while the cost row shows: once the usage says it does, each SCAN_MS,
// at the local month's turn, and when `/clear` or `/resume` changed the
// session, a scan running across the switch included.
async function refreshMonth($: EngineInterface, choice: Config['limits']['cost']) {
  const [usage, total, now] = await Promise.all([$.state.get(USAGE), $.state.get(MONTH), $.clock.now()])
  if (!showsCost(usage.value, choice)) return
  const session = await $.session.id()
  const value = total.value
  if (!value || value.month !== monthOf(now) || value.session !== session || now - lastScan >= SCAN_MS) {
    await scanMonth($)
  }
}

// `.claude.json` keys a project by its git root, found by walking up from the cwd, else the cwd.
async function projectOf($: EngineInterface) {
  const cwd = await $.session.cwd()
  for (let dir = cwd; dir; dir = dir.slice(0, dir.lastIndexOf('/'))) {
    if (await $.fs.exists(`${dir}/.git`)) return dir
  }
  return cwd
}

// The user (`mcpServers`) and local (`projects[<project>].mcpServers`) server
// names, re-read when the file's mtime changes. Claude Code keeps the file in
// CLAUDE_CONFIG_DIR when that is set.
async function readClaudeJson($: EngineInterface) {
  const dir = (await $.env.get('CLAUDE_CONFIG_DIR')) || (await $.env.get('HOME'))
  claudeJson ??= { path: `${dir}/.claude.json`, project: await projectOf($), user: [], local: [] }
  const file = claudeJson
  const stat = await $.fs.stat(file.path).catch(() => undefined)
  if (stat?.mtimeMs !== file.mtimeMs) {
    try {
      const json = stat ? JSON.parse(await $.fs.read(file.path)) : {}
      file.user = Object.keys(json.mcpServers ?? {})
      file.local = Object.keys(json.projects?.[file.project]?.mcpServers ?? {})
      file.mtimeMs = stat?.mtimeMs
    } catch {
      // Caught mid-write: the next tick reads it again.
    }
  }
  return file
}

// The server names in an `{ mcpServers }` file, never their entries (they can hold secrets).
async function serverNames($: EngineInterface, path: string) {
  try {
    return Object.keys(JSON.parse(await $.fs.read(path)).mcpServers ?? {})
  } catch {
    return [] // No such file.
  }
}

// MEMORY.md "The `mcp` Sidebar plugin joins Claude Code's server list with the
// session's calls": the approved project servers in `.mcp.json` from the cwd
// up to (not including) `/`, the policy's `managedMcpServers`, and the
// enterprise `managed-mcp.json`.
async function readMcpFiles($: EngineInterface, cwd?: string) {
  const [dir0, settings, policy] = await Promise.all([
    cwd ?? $.session.cwd(),
    $.settings.read() as Promise<Record<string, unknown>>,
    $.settings.read({ source: 'policy' }) as Promise<Record<string, unknown>>,
  ])
  const dirs: string[] = []
  for (let dir = dir0; dir; dir = dir.slice(0, dir.lastIndexOf('/'))) dirs.push(dir)
  const listed = (key: string) => (Array.isArray(settings[key]) ? (settings[key] as string[]) : [])
  const approved = (name: string) =>
    !listed('disabledMcpjsonServers').includes(name) &&
    (settings.enableAllProjectMcpServers === true || listed('enabledMcpjsonServers').includes(name))
  const [project, enterprise] = await Promise.all([
    Promise.all(dirs.map((dir) => serverNames($, `${dir}/.mcp.json`))),
    Promise.all(ENTERPRISE_MCP.map((path) => serverNames($, path))),
  ])
  const managed = policy.managedMcpServers
  mcpFiles = {
    project: project.flat().filter(approved),
    managed: managed && typeof managed === 'object' && !Array.isArray(managed) ? Object.keys(managed) : [],
    enterprise: enterprise.flat(),
  }
}

// A glass as Claude Code can draw it: under tmux without
// `CLAUDE_CODE_TMUX_TRUECOLOR`, its 256-color test (MEMORY.md "Inside tmux,
// Claude Code draws 256 colors…"), snapped to a grey.
async function paintable($: EngineInterface, glass: string) {
  const palette = (await $.env.get('TMUX')) && !(await $.env.get('CLAUDE_CODE_TMUX_TRUECOLOR'))
  return palette ? grey(glass) : glass
}

// Under `inherit`, the glass of the active `/theme` when it's a user custom
// theme with no dock color (Omarchy's), re-read when the theme or its file's
// mtime changes: an Omarchy switch rewrites the file.
async function refreshGlass($: EngineInterface) {
  const row = (await $.config.list()).find((r) => r.key === 'theme')
  const dir = await configDirOf($)
  const path = themeFile(row?.value, dir)
  const stat = path ? await $.fs.stat(path).catch(() => undefined) : undefined
  // `/clear` and `/resume` empty `$.state` with no `session.start`: read again.
  const { value } = await $.state.get(GLASS)
  if (value !== undefined && themeSeen && path === themeSeen.path && stat?.mtimeMs === themeSeen.mtimeMs) return
  let glass: string | null
  let rowBackground: string | null
  try {
    const overrides = path && stat ? (JSON.parse(await $.fs.read(path)).overrides ?? {}) : {}
    glass = inheritGlass(overrides) ?? null
    rowBackground = rowBackgroundOf(overrides.composerSidebarBackground ?? glass, overrides.text) ?? null
  } catch {
    return // Caught mid-write: the next tick reads it again.
  }
  if (glass) glass = await paintable($, glass)
  if (rowBackground) rowBackground = await paintable($, rowBackground)
  themeSeen = { path, mtimeMs: stat?.mtimeMs }
  // The glass goes last: once it is there, no tick writes the row again.
  if ((await $.state.get(ROW_BACKGROUND)).value !== rowBackground) await $.state.set(ROW_BACKGROUND, rowBackground)
  // A state value is never undefined: null clears the paint.
  if (value !== glass) await $.state.set(GLASS, glass)
}

// MEMORY.md "The `mcp` Sidebar plugin joins Claude Code's server list with the
// session's calls": the tick's share.
async function refreshMcp($: EngineInterface) {
  if (mcpRunning) return
  mcpRunning = true
  try {
    const [{ value: listed }, tools, file, { value: observed = {} }, { value: held }] = await Promise.all([
      $.state.get(ENGINE_SERVERS),
      $.tool.list(),
      readClaudeJson($),
      $.state.get(MCP_OBSERVED),
      $.state.get(MCP_SERVERS),
    ])
    const sources = { ...mcpFiles, user: file.user, local: file.local, observed: { ...mcpObserved, ...observed } }
    const servers = listed ? mcpServers(listed, tools, sources) : null
    if (differs(servers, held ?? null)) await $.state.set(MCP_SERVERS, servers)
    await refillMcpUses($)
  } finally {
    mcpRunning = false
  }
}

function mcpUsesKey($: EngineInterface): KeptValue<McpUse[]> {
  return {
    ...keptIn($),
    read: () => $.state.get(MCP_USES),
    write: (value, ifVersion) => $.state.set(MCP_USES, value, { ifVersion, lasts: 'transcript' }),
  }
}

// The messages can already hold a call that ctui still adds itself.
const refillMcpUses = ($: EngineInterface) =>
  refill(mcpUsesKey($), async () => {
    const replayed = await replaySession($)
    return () => usesFrom(replayed, new Set(mcpCalls.filter(({ isCounted }) => !isCounted).map(({ id }) => id)))
  })

// A call with the session of its start, and the write of its count.
type McpUseCall = McpCall & { session?: string; counted?: Promise<unknown> }

function startMcpCall($: EngineInterface, { tool, tool_use_id: id, agentId }: { tool: string; tool_use_id: string; agentId?: string }): McpUseCall {
  const call: McpUseCall = { id, tool, isRunning: true, isCounted: false }
  mcpCalls = [...mcpCalls, call]
  $.ui.invalidate('ui.render')
  // A refusal costs the count of this call, never the call.
  call.counted = countMcpCall($, call, agentId).catch(() => undefined)
  return call
}

async function countMcpCall($: EngineInterface, call: McpUseCall, agentId: string | undefined) {
  const [session, agent] = await Promise.all([$.session.id(), agentTypeOf($, agentId)])
  call.session = session
  await refillMcpUses($)
  await keep(mcpUsesKey($), session, (held) => {
    if (!held) return undefined
    call.isCounted = true
    return addUse(held, { tool: call.tool, ...(agent !== undefined && { agent }) })
  })
}

// The mark stops at once. The call stands for its count until the kept uses have it.
async function endMcpCall($: EngineInterface, call: McpUseCall, hasFailed: boolean) {
  call.isRunning = false
  $.ui.invalidate('ui.render')
  try {
    await call.counted
    if (hasFailed) await keep(mcpUsesKey($), call.session, (held) => held && addFailure(held, call.tool))
  } finally {
    mcpCalls = mcpCalls.filter((held) => held !== call)
    $.ui.invalidate('ui.render')
  }
}

// The agent type of a subagent; none for the main conversation. Refused, or for
// an agent that the list lacks, it is `subagent`.
async function agentTypeOf($: EngineInterface, agentId: string | undefined) {
  if (!agentId) return undefined
  const agents = await $.agent.list().catch(() => [])
  return agents.find(({ id }) => id === agentId)?.type ?? 'subagent'
}

// MEMORY.md "The `todo` Sidebar plugin turns the task tools on by default":
// set the variable when it's unset, and unset it only when ctui set it.
async function setTodoEnv($: EngineInterface, tools: boolean) {
  const { value: ours } = await $.state.get(TODO_ENV_SET)
  if (tools && (await $.env.get('CLAUDE_CODE_ENABLE_TODO_TOOLS')) === undefined) {
    // An organization's settings can hold the write: the variable isn't ctui's then.
    const { deny } = await $.env.set('CLAUDE_CODE_ENABLE_TODO_TOOLS', '1')
    if (deny === undefined) await $.state.set(TODO_ENV_SET, true)
  } else if (!tools && ours) {
    const { deny } = await $.env.set('CLAUDE_CODE_ENABLE_TODO_TOOLS', undefined)
    if (deny === undefined) await $.state.set(TODO_ENV_SET, false)
  }
}

// The task tools `todo_tools` keeps out of ToolSearch; TaskList, TaskGet and TaskStop stay deferred.
const PINNED_TASK_TOOLS = new Set(['TaskCreate', 'TaskUpdate', 'TodoWrite'])

// The tools that start a list carry the 2+ outcomes rule in their own description, where
// Sonnet 5.5 decides whether to call one: the section alone left it listing 6 of 9.
const LIST_STARTERS = new Set(['TaskCreate', 'TodoWrite'])
const LIST_RULE = 'Use this for any request with 2 or more outcomes the user named, even when one command or edit could do several of them; make the list before the first tool call. A request for one outcome gets no list.'

// The `ctui:todo` section, as tested live in #220 and narrowed in #294, naming the
// tools the request offers. It counts outcomes the user named, not the model's own
// moves, because a weak model counted a one-line fix's read, edit and check as
// three steps and Sonnet 5.5 read a three-outcome job as one piece (#358).
const taskSection = (create: string, update: string) => `# Task list
The user follows your progress in a task list shown beside the conversation. Count what the user asked for, not your own moves: reading, searching, editing and checking one change are not separate steps, so a request for one outcome — one file's edit, one command, one question answered — gets no list. A request for 2 or more outcomes the user named, even a short one (a rename, then a README, then a line count; several files or fixes; a delegated agent; a build and then its tests), gets one task per outcome as your first action, created with ${create} before reading files or delegating. Set each task in_progress with ${update} when you start it and completed as soon as it is done.`

const TODO_STATUSES = new Set<string>(['pending', 'in_progress', 'completed'])

const todoToolsOf = (names: readonly string[]): Todo['tools'] =>
  names.includes('TaskList') ? 'task' : names.includes('TodoWrite') ? 'todowrite' : 'none'

async function setTodo($: EngineInterface, todo: Todo) {
  const { value } = await $.state.get(TODO)
  if (differs(value, todo)) await $.state.set(TODO, todo)
}

// The list as the session's task tools hold it (the map decision for #10).
// `TaskList` covers a reload, `--resume` and compaction. `TodoWrite` takes the
// last call's list from the transcript. A run still going takes this load as one more run.
async function loadTodo($: EngineInterface) {
  if (todoRunning) {
    todoAgain = true
    return
  }
  todoRunning = true
  try {
    const tools = todoToolsOf((await $.tool.list()).map((tool) => tool.name))
    let items: TodoItem[] = []
    if (tools === 'task') {
      // TaskList throws when the tool isn't listed, as after a `/model` switch.
      const listed = await $.tool.call({ tool: 'TaskList' }).catch(() => undefined)
      if (!listed?.result || listed.isError) return
      // Rows leave out `deleted`, which 2.1.288's TaskList type doesn't list.
      const shown = listed.result.tasks.filter(({ status }) => TODO_STATUSES.has(status))
      items = shown.map(({ id, subject, status }) => ({ id, subject, status }))
    } else if (tools === 'todowrite') {
      const uses = (await $.session.messages()).flatMap((message) => message.toolUses)
      const last = uses.findLast((use) => use.tool === 'TodoWrite' && !use.isError)
      items = todoWriteItems(last?.input.todos)
    }
    await setTodo($, { tools, items })
  } finally {
    todoRunning = false
  }
  if (todoAgain) {
    todoAgain = false
    await loadTodo($)
  }
}

// A TodoWrite list: its `todos` input, or its `newTodos` result.
function todoWriteItems(todos: unknown): TodoItem[] {
  if (!Array.isArray(todos)) return []
  return todos.map(({ content, status }) => ({ subject: content, status }))
}

// Reloads the list when the session's task tools change: a `/model` switch,
// or `/clear` and `/resume`, which empty `$.state`.
async function refreshTodo($: EngineInterface) {
  const [tools, { value }] = await Promise.all([$.tool.list(), $.state.get(TODO)])
  if (todoToolsOf(tools.map((tool) => tool.name)) !== value?.tools) await loadTodo($)
}

// Records that the main turn runs. A step of a turn finds it recorded from the second on.
async function startMainTurn($: EngineInterface) {
  if (!(await $.state.get(MAIN_TURN)).value) await $.state.set(MAIN_TURN, true)
}

// Applies `change` to the session's tasks, one change at a time. `change`
// edits the copy it gets and returns the toasts its edits raise. It runs again
// when the tasks were older than the last write.
function updateTasks(
  $: EngineInterface,
  change: (tasks: Record<string, Task>, now: number) => Toast[] | void | Promise<Toast[] | void>,
): Promise<Record<string, Task>> {
  const run = tasksChain.then(async () => {
    const [read, now] = await Promise.all([$.state.get(TASKS), $.clock.now()])
    let { value = {}, version } = read
    for (;;) {
      const tasks = { ...value }
      const raised = (await change(tasks, now)) ?? []
      if (!differs(tasks, value) || (await $.state.set(TASKS, tasks, { ifVersion: version })).isSet) {
        for (const toast of raised) showToast($, toast)
        return tasks
      }
      // A hook that waited for its call still reads the tasks from before it: a
      // row that ended since then would come back and run forever. A timer's read is new.
      const fresh = await new Promise<typeof read>((resolve) => $.clock.after(0, () => resolve($.state.get(TASKS))))
      ;({ value = {}, version } = fresh)
    }
  })
  tasksChain = run.catch(() => undefined)
  return run
}

function workKey($: EngineInterface): KeptValue<Work[]> {
  return {
    ...keptIn($),
    read: () => $.state.get(WORK),
    write: (value, ifVersion) => $.state.set(WORK, value, { ifVersion, lasts: 'transcript' }),
  }
}

const refillWork = ($: EngineInterface) =>
  refill(workKey($), async () => {
    const replayed = await replaySession($)
    return () => workFrom(replayed)
  })

// Adds work that started to the kept list. `startedIn` is the session's id from
// before the start.
async function keepWork($: EngineInterface, startedIn: string | undefined, tasks: readonly Task[]) {
  await refillWork($)
  await keep(workKey($), startedIn, (held) => held && addWork(held, tasks))
}

// Brings the kept list up to date with the tasks, also after a rewind to
// between a start and its end. Then it reads the end of each subagent that no
// task holds from its messages: one that ended with Claude Code, or in another
// session. `listed` are the subagents that the list names, which can still run.
async function refreshWork($: EngineInterface, session: string | undefined, tasks: Record<string, Task>, listed: ReadonlySet<string>) {
  if (endsRunning) return
  endsRunning = true
  try {
    await refillWork($)
    await keep(workKey($), session, (held) => held && withEnds(held, tasks))
    const { value: work = [] } = await $.state.get(WORK)
    for (const { id, kind, end } of work) {
      if (kind !== 'agent' || end || tasks[id] || carry?.[id] || listed.has(id) || lostEnds.has(id)) continue
      const [messages, sent] = await Promise.all([
        $.session.messages({ agentId: id }).catch(() => undefined),
        $.session.messages({ agentId: id, as: 'api', last: 1 }).catch(() => undefined),
      ])
      if (!messages || 'deny' in messages || !sent || 'deny' in sent) lostEnds.add(id)
      else await keep(workKey($), session, (held) => held?.map((entry) => (entry.id === id && !entry.end ? { ...entry, end: endFrom(messages, sent) } : entry)))
    }
  } finally {
    endsRunning = false
  }
}

// One toast at most every TOAST_GAP_MS, in the order of `takeNext`.
// `agents_toasts` gates the tasks' toasts, never a notice.
function showToast($: EngineInterface, toast: Toast) {
  if (!config.agents.toasts && !isNotice(toast)) return
  toasts = enqueue(toasts, toast)
  // A reload unloads the environment under a waiting toast: the new module starts its own queue.
  if (!toasting) void drainToasts($).catch(() => undefined)
}

async function drainToasts($: EngineInterface) {
  toasting = true
  try {
    while (toasts.length) {
      const gap = lastToast + TOAST_GAP_MS - (await $.clock.now())
      const wait = toasts.every(isStart) ? Math.max(gap, START_MERGE_MS) : gap
      if (wait > 0) await $.clock.sleep(wait)
      const taken = takeNext(toasts)
      if (!taken) break
      toasts = taken.rest
      lastToast = await $.clock.now()
      await $.ui.toast(taken.text)
    }
  } finally {
    toasting = false
  }
}

const holdsTasks = async ($: EngineInterface) => Object.keys((await $.state.get(TASKS)).value ?? {}).length > 0

// Agent status from the list, which has no change event. The first list read
// in a new session decides the rows carried into it, so the carry is taken
// before the read: a read the session changed under leaves it to the next
// tick, as a failed read does. With the section off, it reads only for work
// that ctui holds, so that each end has its time.
async function refreshAgents($: EngineInterface) {
  if (agentsRunning) return
  agentsRunning = true
  try {
    if (!needs.has('tasks') && !carry && !(await holdsTasks($))) {
      hasOldEnds = false
      return
    }
    const hadOldEnds = hasOldEnds
    const session = await $.session.id().catch(() => undefined)
    const readAt = await $.clock.now()
    const carried = carry
    const read = { agents: (await $.agent.list()).filter((agent) => agent.type !== 'teammate'), readAt }
    let merged: Task[] = []
    const tasks = await updateTasks($, (tasks, now) => {
      merged = carried && carried === carry ? mergeCarry(tasks, carried, read) : []
      const raised = applyAgentList(tasks, read, now)
      return hasOldEnds ? [] : raised
    })
    // Toasts that came on during this read leave the next one quiet too.
    if (hadOldEnds) hasOldEnds = false
    if (carried === carry) carry = undefined
    // Carried work ends in this session, so its list takes it.
    if (merged.length) void keepMerged($, merged).catch(() => undefined)
    // The time of each running row moves with `now`.
    if (needs.has('now') && Object.values(tasks).some(({ status }) => status === 'running')) await $.state.set(NOW, await $.clock.now())
    const named = new Set(read.agents.map(({ id }) => id))
    void refreshWork($, session, tasks, named).catch(() => undefined)
    if (needs.has('readable')) void refreshReadable($, tasks, named).catch(() => undefined)
  } finally {
    agentsRunning = false
  }
}

// Asks for the last message of each subagent with a visible row: only one whose
// messages Claude Code gives has a click. The read of an ended subagent opens
// its transcript file, so the ended ones wait until their list is open.
async function refreshReadable($: EngineInterface, tasks: Record<string, Task>, listed: ReadonlySet<string>) {
  if (readableRunning) return
  readableRunning = true
  try {
    const [{ value: open }, { value: work = [] }] = await Promise.all([$.state.get(OPEN), $.state.get(WORK)])
    const running = Object.values(tasks).filter(({ kind, status }) => kind === 'agent' && status === 'running')
    const ended = open?.agents?.includes('closed:ended') ? endedWork(withEnds(work, tasks)).filter(({ kind }) => kind === 'agent') : []
    for (const { id } of [...running, ...ended]) {
      const isListed = listed.has(id)
      const held = readable.get(id)
      if (held?.isListed === isListed) continue
      const messages = await $.session.messages({ agentId: id, last: 1 }).catch(() => undefined)
      const isReadable = messages !== undefined && !('deny' in messages)
      readable.set(id, { isListed, isReadable })
      if (isReadable !== (held?.isReadable ?? false)) $.ui.invalidate('ui.render')
    }
  } finally {
    readableRunning = false
  }
}

// The session's id from after the merge: before it, the id can still be the old one.
async function keepMerged($: EngineInterface, merged: readonly Task[]) {
  await keepWork($, await $.session.id(), merged)
}

// Applies a task's notification to its row. After /clear or /resume the row
// can still wait in `carry` for the first list read: it takes its end there.
async function onNotification($: EngineInterface, text: string, { completedOnly = false, isQueued = false } = {}) {
  const note = parseTaskNotification(text)
  // A session that resumes also queues false `stopped` ends. A true stop is `killed`.
  if (!note || (completedOnly && note.status !== 'completed') || (isQueued && note.status === 'stopped')) return
  void endViewed($, note.id, endOfNote(note)).catch(() => undefined)
  await updateTasks($, (tasks, now) => {
    const held = !tasks[note.id] && carry?.[note.id] ? carry : tasks
    // The agent list tells the end of a subagent.
    return isQueued && held[note.id]?.kind === 'agent' ? undefined : applyNotification(held, note, now)
  })
}

const textOf = (content: readonly { type: string; text?: string }[]) =>
  content.map((block) => (block.type === 'text' ? (block.text ?? '') : '')).join('\n')

// The two `$.store` keys (`settings.ts`): the settings changed in `/ctui`, by
// key, and the fold state all sessions share, by section id.
function settingsKey($: EngineInterface): StoreKey {
  return {
    read: () => $.store.get('settings', { isVersioned: true }),
    write: (value, ifVersion) => $.store.set('settings', value, { ifVersion }),
  }
}
function foldsKey($: EngineInterface): StoreKey {
  return {
    read: () => $.store.get('folded', { isVersioned: true }),
    write: (value, ifVersion) => $.store.set('folded', value, { ifVersion }),
  }
}

// Whether a section is folded. From the start state `last`, the fold that all
// sessions share, else the person's click until Claude Code stops.
function isFolded(id: string, clicked: Record<string, boolean> = {}) {
  const { startState } = sectionConfig(config, id)
  if (startState === 'last') return unsaved[id] ?? savedFolds[id] === true
  return clicked[id] ?? clicks[id] ?? startState === 'folded'
}

// Folds or unfolds a section, which closes what is open in it, or opens or
// closes one of its items. From the start state `last`, a fold is saved for
// every session; else it holds until Claude Code stops.
async function toggle($: EngineInterface, control: Control) {
  const { id } = control
  const { value: open = {} } = await $.state.get(OPEN)
  if (control.kind === 'fold') {
    if (open[id]?.length) await $.state.set(OPEN, closeItems(open, id))
    const { value = {} } = await $.state.get(FOLDED)
    const folded = !isFolded(id, value)
    if (sectionConfig(config, id).startState === 'last') return saveFold($, id, folded)
    clicks = { ...clicks, ...value, [id]: folded }
    await $.state.set(FOLDED, clicks)
  } else {
    await $.state.set(OPEN, toggleItem(open, id, control.item))
  }
}

// Saves a fold for every session. The click shows at once, and stays while the
// store does not take it.
async function saveFold($: EngineInterface, id: string, folded: boolean) {
  unsaved = { ...unsaved, [id]: folded }
  $.ui.invalidate('ui.render')
  const result = await inTurn(async () => {
    const result = await saveEntry(foldsKey($), id, folded)
    if ('saved' in result) {
      savedFolds = result.saved
      // A later click still waits for its own save.
      if (unsaved[id] === folded) dropUnsaved(id)
    }
    return result
  })
  if ('failure' in result) showToast($, { notice: `Can't save the fold of ${id}: ${result.failure}` })
}

function dropUnsaved(id: string) {
  const { [id]: _, ...rest } = unsaved
  unsaved = rest
}

// Drops a section's click, so it shows its start state.
async function dropClick($: EngineInterface, id: string) {
  dropUnsaved(id)
  const { [id]: _, ...rest } = { ...clicks, ...(await $.state.get(FOLDED)).value }
  clicks = rest
  await $.state.set(FOLDED, rest)
}

// The Sidebar's role colors and background: under `inherit` each role's theme
// key and no background, else the selected Theme's overrides and its glass,
// from `themes/<slug>.json`.
async function themeLook($: EngineInterface, theme: string): Promise<Pick<SidebarInput, 'colors' | 'background'> & { rowBackground?: string }> {
  if (theme === 'inherit') return { colors: colors() }
  const { overrides } = JSON.parse(await $.fs.read(`${$.plugin.root}/themes/${theme}.json`))
  const row = rowBackgroundOf(overrides.composerSidebarBackground, overrides.text)
  return {
    colors: colors(overrides),
    background: await paintable($, overrides.composerSidebarBackground),
    ...(row && { rowBackground: await paintable($, row) }),
  }
}

// The look in force of all that ctui draws. Under `inherit`, the background is
// the active custom `/theme`'s glass, when it has no dock color.
async function lookNow($: EngineInterface) {
  const [{ value: glass }, { value: rowBackground }] = await Promise.all([$.state.get(GLASS), $.state.get(ROW_BACKGROUND)])
  return {
    rowBackground: (inherit && rowBackground) || 'userMessageBackgroundHover',
    ...(await (look ??= themeLook($, config.theme))),
    ...(inherit && glass && { background: glass }),
  }
}

// The manifest's `theme` options: under `claude -p` no `/config` row lists them.
async function themesOf($: EngineInterface) {
  themes ??= JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)).userConfig.theme
    .options as string[]
  return themes
}

// `claude -p` and the SDK list no `ctui.theme` row, and draw no pane.
async function hasConfig($: EngineInterface) {
  // A refused list reads as no settings: the person loses the menu for this
  // `/ctui` and gets the fixed line that sends them to `/config`, not silence.
  const rows = await $.config.list().catch(() => [])
  return rows.some((row) => row.key === 'ctui.theme')
}

// MEMORY.md "`/ctui` is one instant menu; it saves in `$.store`".
// The name is global: a person's own `/ctui` or an earlier plugin's makes `register` throw.
async function registerMenu($: EngineInterface) {
  try {
    await $.command.register({ name: 'ctui', description: 'ctui: Sidebar plugins and themes', immediate: true })
  } catch (error) {
    // Taken, or refused by another mod, the session has no `/ctui` until a
    // reload registers it again: one toast sends the person to `/config`.
    const refusal = error instanceof Error ? error.message : String(error)
    if ((await $.state.get(MENU_REFUSED)).value) return
    await $.state.set(MENU_REFUSED, true)
    // A taken name reads `"/ctui" refused: …`, naming who holds it.
    const text = refusal.includes('"/ctui" refused')
      ? `/ctui is taken by ${takenBy(refusal)}; change ctui settings in /config`
      : "Can't register /ctui; change ctui settings in /config"
    showToast($, { notice: text })
  }
}

// CONTEXT.md "Support floor": one toast per session on an older engine. The
// module loads only on an engine that has `ui.key`, so this reaches 2.1.333 to 2.1.345.
async function checkFloor($: EngineInterface) {
  const { version } = await $.session.version()
  if (!belowFloor(version) || (await $.state.get(FLOOR_TOASTED)).value) return
  await $.state.set(FLOOR_TOASTED, true)
  showToast($, { notice: floorToast(version) })
}

// The menu's pane, with the keys. As wide as the Sidebar it docks over; inline
// ignores the width, and fits the menu's content up to `rows`.
const menuPane = (): PaneOpenArgs => ({
  id: MENU_PANE,
  title: 'Settings',
  focus: true,
  closeOnEscape: true,
  columns: askedColumns(),
  rows: 24,
})

// Opens a pane of ctui in front of the Sidebar. While the Sidebar has the
// keyboard, a new pane opens as a tab behind it, so the Sidebar closes first
// and opens again behind the pane. Else the Sidebar opens again before the
// pane, for the new name of its tab. The person asks for the pane, so that open
// also counts for the Sidebar: a click on the menu's row `Sidebar`, which
// Claude Code does not count, can then dock it below 144 columns. From a
// Button, `onPress` returns this promise: without it, no pane docks there.
async function openInFront($: EngineInterface, pane: PaneOpenArgs) {
  // A refused read costs only the front position and the name of the tab.
  const sidebar = (await $.ui.panes().catch(() => [])).find(({ id }) => id === SIDEBAR)
  isBeside = true
  // No viewport check sees the closed Sidebar: it would open it too early.
  checking = true
  try {
    if (sidebar?.isFocused) await $.ui.close({ id: SIDEBAR })
    // Refused, the tab keeps its old name, and below 144 columns that click docks nothing.
    else if (sidebar) await openSidebar($, askedColumns()).catch(() => undefined)
    await $.ui.open(pane)
  } finally {
    checking = false
    if (sidebar?.isFocused) await openSidebar($, askedColumns())
  }
}

// Gives the tab of the Sidebar its name for the panes that are open now. No
// event comes when Claude Code itself drops a pane, so each beat looks.
async function nameSidebar($: EngineInterface) {
  const panes = await $.ui.panes()
  // `openInFront` names the tab itself.
  if (checking) return
  isBeside = panes.some(({ id }) => id === MENU_PANE || id === VIEW_PANE)
  const sidebar = panes.find(({ id }) => id === SIDEBAR)
  if (sidebar?.isPlaced && sidebar.title !== sidebarTitle()) await openSidebar($, askedColumns())
}

// The pane of `view`, on the Sidebar's background and with its width where it docks.
async function viewPane($: EngineInterface, view: View): Promise<PaneOpenArgs> {
  const { background } = await lookNow($)
  return {
    id: VIEW_PANE,
    title: view.kind === 'shell' ? 'Shell output' : 'Subagent',
    focus: true,
    closeOnEscape: true,
    placement: 'full',
    columns: askedColumns(),
    rows: 24,
    ...(background && { backgroundColor: background }),
  }
}

// Opens the view of a row of Agents & shells. With text in the prompt, Claude
// Code docks the pane without the keyboard, and the prompt keeps its text.
async function openView($: EngineInterface, id: string) {
  const [{ value: tasks = {} }, { value: work = [] }] = await Promise.all([$.state.get(TASKS), $.state.get(WORK)])
  const task = tasks[id]
  const held = task ?? work.find((entry) => entry.id === id)
  // The shell ended between the last draw and the click.
  if (!held) return
  const { type, label } = held
  const view: View | undefined = task?.kind !== 'shell' ? { kind: 'agent', id, type, label } : task.outputPath ? { kind: 'shell', id, label, outputPath: task.outputPath } : undefined
  if (!view) return
  const pane = await viewPane($, view)
  stopView()
  await $.state.set(VIEW, view)
  await openInFront($, pane)
  startView($)
  void followEnd($).catch(() => undefined)
}

// The window stays at the last row as the body grows, until the person scrolls.
const followEnd = ($: EngineInterface) => $.ui.scroll({ in: VIEW_PANE, to: 'end' })

// Reads for the open view now and on each beat.
function startView($: EngineInterface) {
  viewTick ??= $.clock.every(VIEW_MS, () => {
    void refreshView($).catch(() => undefined)
  })
  void refreshView($).catch(() => undefined)
}

function stopView() {
  viewTick?.cancel()
  viewTick = undefined
  viewed = undefined
}

// One read for the open view. The pane tells whether the view is open: no event
// comes when Claude Code itself drops the pane.
async function refreshView($: EngineInterface) {
  if (viewRunning) return
  viewRunning = true
  const tick = viewTick
  try {
    const [{ value: view }, panes] = await Promise.all([$.state.get(VIEW), $.ui.panes()])
    // A click opened another view during the reads.
    if (tick !== viewTick) return
    if (!panes.some(({ id }) => id === VIEW_PANE)) return stopView()
    if (!view) {
      // `/clear` and `/resume` empty the state and leave the pane open.
      stopView()
      await $.ui.close({ id: VIEW_PANE })
      return
    }
    if (viewed?.id !== view.id) viewed = { id: view.id, isHeld: false }
    const held = viewed
    const { isHeld } = held
    const before = JSON.stringify([held.isFailed, held.isSteady])
    let isRead = false
    try {
      const read = await (view.kind === 'shell' ? readShell($, view.outputPath, held) : readAgent($, view.id, held))
      held.isFailed = false
      // After a scroll during the read, its text can have the wrong start. The next beat reads again.
      if (held.isHeld === isHeld) {
        Object.assign(held, read)
        isRead = read.isStale === false
      }
    } catch {
      held.isFailed = true
    }
    if (isRead || before !== JSON.stringify([held.isFailed, held.isSteady])) $.ui.invalidate('ui.render')
  } finally {
    viewRunning = false
  }
}

// Reads the output file when it changed: its end, or while the person reads
// older output, the text from the same start.
async function readShell($: EngineInterface, path: string, held: Viewed): Promise<Partial<Viewed>> {
  const { size } = await $.fs.stat(path)
  const isSteady = held.size === size
  if (isSteady && !held.isStale) return { isSteady }
  const read = { isSteady, isStale: false, size }
  const readEnd = async (length: number) => {
    const offset = Math.max(0, size - length)
    return { offset, raw: await $.fs.read(path, { offset, length }) }
  }
  if (held.isHeld && held.from) {
    const { offset, start } = held.from
    const output = outputOf(await $.fs.read(path, { offset, length: HELD_READ_BYTES }), offset > 0, start)
    // This end can be past the shown text, so its line is not in that text.
    const { ending } = outputOf((await readEnd(END_BYTES)).raw, true)
    return { ...read, output: { ...(ending && { ending: { ...ending, line: '' } }), ...output } }
  }
  const { offset, raw } = await readEnd(READ_BYTES)
  const start = shownStart(raw)
  return { ...read, from: { offset, start }, output: outputOf(raw, offset > 0, start) }
}

// Reads the messages of a subagent while it runs, and one time after its end.
async function readAgent($: EngineInterface, id: string, held: Viewed): Promise<Partial<Viewed>> {
  const { value: tasks } = await $.state.get(TASKS)
  const isRunning = tasks?.[id]?.status === 'running'
  if (!isRunning && held.isSteady && !held.isStale) return {}
  const [messages, cwd, home] = await Promise.all([$.session.messages({ agentId: id }), $.session.cwd(), $.env.get('HOME')])
  if ('deny' in messages) throw new Error(messages.deny)
  return { isSteady: !isRunning, isStale: false, transcript: transcriptOf(messages, { cwd, home }, held.isHeld ? held.transcript : undefined) }
}

// Keeps the end of the shell in the view, which `tasks` drops.
async function endViewed($: EngineInterface, id: string, end: ShellEnd) {
  const { value: view } = await $.state.get(VIEW)
  if (view?.kind === 'shell' && view.id === id && !view.end) await $.state.set(VIEW, { ...view, end })
}

// `/ctui`, its key, and the gear in the Sidebar's footer.
async function startMenu($: EngineInterface) {
  await setMenu($, MENU_START)
  await openInFront($, menuPane())
}

// What the menu shows, from the settings in force.
async function menuFacts($: EngineInterface): Promise<MenuFacts> {
  return { config, options, saved, external, themes: await themeNamesOf($) }
}

// The menu and the rows of its open level.
async function shownMenu($: EngineInterface) {
  const [menu, facts] = await Promise.all([menuOf($), menuFacts($)])
  return { menu, rows: levelRows(menu, facts) }
}

// Selects a row or a field: the ring follows once the redraw has drawn it.
async function select($: EngineInterface, menu: Menu, key: string, from = menuWindow.from) {
  await setMenu($, withSelected(menu, key, from))
  await $.ui.focus({ requestId: MENU_PANE, key }).catch(() => undefined)
}

// Does what `part` of the menu's row `key` stands for: opens its level, asks,
// or saves. The change is made from the settings in force when its turn comes,
// so two quick presses never save one stale value.
async function act($: EngineInterface, key: string, part: Part) {
  const menu = withSelected(await menuOf($), key, menuWindow.from)
  const facts = await menuFacts($)
  const actionNow = () => levelRows(menu, { ...facts, config, options, saved, external }).find((row) => row.key === key)?.act(part)
  const action = actionNow()
  if (!action) return
  if ('ask' in action) return setMenu($, { ...menu, asking: true })
  if ('open' in action) {
    const picks = menu.level === 'top' ? { ...menu.picks, top: key } : menu.picks
    const opened: Menu = { level: action.open, filter: '', picks, ...(action.plugin && { focus: action.plugin }) }
    await setMenu($, opened)
    // The ring keeps its place from the level above: start it on the first stop.
    const first = stopsOf(opened, levelRows(opened, facts))[0]
    if (first) focusLater($, first)
    return
  }
  const { asking: _, ...answered } = menu
  await setMenu($, answered)
  const isSaved = await save($, () => {
    const change = actionNow()
    return change && ('set' in change || 'reset' in change) ? change : undefined
  })
  // The ring keeps its place in the list while the row moves.
  if (part === 'up' || part === 'down') focusLater($, key)
  if (isMonthlyKey(key) && isSaved) await renewMonthly($)
}

// Ends the question of `Reset all`, or goes a level up with the row just left
// selected. False at the top, where the menu closes.
async function goBack($: EngineInterface, { asking, from: _, ...menu }: Menu) {
  const up = PARENT[menu.level]
  if (!up && !asking) return false
  const ring = !up ? topKey('reset') : up === 'top' ? menu.picks.top : menu.focus && rowKey(menu.focus)
  await setMenu($, { ...menu, level: up ?? menu.level, filter: '', ring })
  return true
}

// Draws a new Monthly cost field with the value in force. The ring leaves for
// Cost and comes back after it, at #240's probe timing, so the engine puts the
// cursor after the value, not where the old text ended.
async function renewMonthly($: EngineInterface) {
  const menu = await menuOf($)
  const entry = (menu.entry ?? 0) + 1
  await setMenu($, { ...menu, entry, ring: monthlyKey(entry) })
  focusLater($, settingKey('limits_cost'))
  focusLater($, monthlyKey(entry), 150)
}

async function menuOf($: EngineInterface): Promise<Menu> {
  return (await $.state.get(MENU)).value ?? MENU_START
}

async function setMenu($: EngineInterface, menu: Menu) {
  await $.state.set(MENU, menu)
}

// Puts the menu's ring on `key` once the redraw has drawn it, as #160's spike
// did: 50 ms on, or `ms` to follow another move.
function focusLater($: EngineInterface, key: string, ms = 50) {
  $.clock.after(ms, () => $.ui.focus({ requestId: MENU_PANE, key }).catch(() => undefined))
}

async function themeNamesOf($: EngineInterface) {
  const slugs = await themesOf($)
  themeNames ??= await Promise.all(
    slugs.map(async (slug) =>
      slug === 'inherit'
        ? { slug, name: slug }
        : { slug, name: String(JSON.parse(await $.fs.read(`${$.plugin.root}/themes/${slug}.json`)).name) },
    ),
  )
  return themeNames
}

// MEMORY.md "The `skills` Sidebar plugin shows the loads of each skill": the
// skill listing names each skill and its source, the command list gives the
// descriptions, and the config dir tells a user skill's folder from a project one's.
async function loadCatalog($: EngineInterface) {
  // `summary` makes no request.
  const [usage, commands, configDir] = await Promise.all([$.session.usage({ breakdown: 'summary' }), $.command.list(), configDirOf($)])
  const read: Catalog = { listed: usage.context.breakdown?.skills?.skillFrontmatter, commands, configDir }
  if (differs(read, catalog)) {
    catalog = read
    $.ui.invalidate('ui.render')
  }
  return read
}

function usedSkillsKey($: EngineInterface): KeptValue<SkillUse[]> {
  return {
    ...keptIn($),
    read: () => $.state.get(USED_SKILLS),
    write: (value, ifVersion) => $.state.set(USED_SKILLS, value, { ifVersion, lasts: 'transcript' }),
  }
}

// The messages of the session that Claude Code still has, for a rebuild. It
// refuses the messages of a subagent that it dropped.
const replaySession = ($: EngineInterface) =>
  replay(async (agentId) => {
    if (agentId === undefined) return $.session.messages()
    const messages = await $.session.messages({ agentId }).catch(() => undefined)
    return messages && 'deny' in messages ? undefined : messages
  })

const refillSkills = ($: EngineInterface) =>
  refill(usedSkillsKey($), async () => {
    const [read, replayed] = await Promise.all([loadCatalog($), replaySession($)])
    return () => skillsFrom(replayed, read)
  })

// The tick's share: one read at a time, and the skill listing until it is there.
async function refreshSkills($: EngineInterface) {
  if (skillsRunning) return
  skillsRunning = true
  try {
    if (!catalog?.listed) await loadCatalog($)
    await refillSkills($)
  } finally {
    skillsRunning = false
  }
}

// Adds a load that ended to the kept skills. `startedIn` is the session's id
// from its start.
async function keepLoad($: EngineInterface, startedIn: string | undefined, load: SkillUse) {
  await refillSkills($)
  // Nothing held here is a refused read: the next tick finds the load in the messages.
  await keep(usedSkillsKey($), startedIn, (held) => held && [...addLoad(held, load)])
}

// A call of the Skill tool. Its `skill.prompt` comes while the call runs.
type SkillCall = { name: string; session?: string; at: number; agent?: string; state: SkillLoad['state']; hints: SkillHints }

const loadOf = <State extends SkillLoad['state']>({ name, at, agent, hints }: SkillCall, state: State) => ({
  name,
  ...sourceOf(name, catalog ?? NO_CATALOG, hints),
  at,
  ...(agent !== undefined && { agent }),
  state,
})

async function startSkillCall($: EngineInterface, given: string, agentId: string | undefined): Promise<SkillCall> {
  // Refused, the load moves its mark, but the list does not keep it.
  const session = await $.session.id().catch(() => undefined)
  const at = await $.clock.now().catch(() => 0)
  const agent = await agentTypeOf($, agentId)
  const call: SkillCall = { name: fullName(given, catalog ?? NO_CATALOG), at, state: 'loading', hints: {}, ...(session && { session }), ...(agent && { agent }) }
  skillCalls = [...skillCalls, call]
  $.ui.invalidate('ui.render')
  return call
}

// The mark stops at once. The call stands for its load until the kept skills have it.
async function endSkillCall($: EngineInterface, call: SkillCall, state: SkillUse['state']) {
  call.state = state
  $.ui.invalidate('ui.render')
  try {
    await keepLoad($, call.session, loadOf(call, state))
  } finally {
    skillCalls = skillCalls.filter((held) => held !== call)
    $.ui.invalidate('ui.render')
  }
}

// A skill's text reached the model: for a call of the Skill tool it names the
// skill and its source, else it is the load itself.
async function noteSkillPrompt($: EngineInterface, name: string, hints: SkillHints) {
  const call = skillCalls.find((held) => held.state === 'loading' && (held.name === name || held.name === skillName(name)))
  if (call) {
    call.name = name
    call.hints = hints
    $.ui.invalidate('ui.render')
    return
  }
  const [session, at] = await Promise.all([$.session.id(), $.clock.now()])
  if (!catalog) await loadCatalog($)
  await keepLoad($, session, loadOf({ name, at, state: 'used', hints }, 'used'))
}

// MEMORY.md "The line under the prompt: `model · effort` is a `SessionMode`
// label". The model follows `/model` within a tick. An unset effort is a new
// session (or `/clear`, `/resume`): seed it. Later, a change in the current
// model's saved level is a `/effort` picker save.
async function refreshModel($: EngineInterface) {
  const [model, settings, stored, effort] = await Promise.all([
    $.session.model(),
    $.settings.read(),
    $.state.get(MODEL),
    $.state.get(EFFORT),
  ])
  const level = modelEffort(settings, model)
  const changed = savedLevel?.model === model && savedLevel.level !== level
  savedLevel = { model, level }
  if (effort.value === undefined) {
    await setEffort($, effortCarry !== undefined ? effortCarry : (savedEffort(settings, model) ?? null))
    effortCarry = undefined
  } else if (changed && typeof level === 'string') {
    await setEffort($, level)
  }
  if (stored.value !== model) await $.state.set(MODEL, model)
}

// A turn's footer draws within this long of its turn.complete.
const FOOTER_MS = 2000

async function addTurn($: EngineInterface, turn: Turn) {
  const { value = [] } = await $.state.get(TURNS)
  await $.state.set(TURNS, [...value, turn])
}

// The latest main-loop permission mode, for the turn footer.
function noteMode(input: { agent_id?: string; permission_mode?: string }) {
  if (input.agent_id === undefined && input.permission_mode) mode = input.permission_mode
}

// Redraws the line under the prompt on the next tick, never from a render.
function redrawLater($: EngineInterface) {
  $.clock.after(0, () => $.ui.invalidate('ui.render'))
}

async function setEffort($: EngineInterface, effort: string | null) {
  const { value } = await $.state.get(EFFORT)
  if (value !== effort) await $.state.set(EFFORT, effort)
}

// A change of the dock's columns redraws what fits around it.
function setDock($: EngineInterface, dock: number) {
  if (dock !== dockColumns) {
    dockColumns = dock
    redrawLater($)
  }
}

// The name of the Sidebar's tab. From a view over the whole window, this tab is
// the way back to the main session.
const sidebarTitle = () => (isBeside ? 'Main session' : 'Sidebar')

async function openSidebar($: EngineInterface, columns: number) {
  if (!config.sidebar) return
  requested = columns
  const opened = await $.ui.open({ id: SIDEBAR, title: sidebarTitle(), columns })
  waiting = !opened.isPlaced
  if (waiting) setDock($, 0)
}

// Opens the docked panes again when the terminal asks another width. Claude Code
// draws only the pane in front, so `inFront` gives the one over the Sidebar.
function followWidth(
  $: EngineInterface,
  { viewport, props }: { viewport?: RenderViewport; props: { bodyColumns: number; placement: string } },
  inFront?: () => PaneOpenArgs | Promise<PaneOpenArgs>,
) {
  if (!viewport || props.placement === 'inline' || props.placement === 'full') return
  // The viewport here is the transcript's width.
  const columns = widthFor(viewport.columns + props.bodyColumns + 1)
  if (columns === requested) return
  // A refused open keeps the dock at its old width for the session: the width
  // asked is already recorded, so no later draw asks again.
  requested = columns
  const reopen = async () => {
    if (inFront) {
      // An open with `focus` takes the keys from an empty prompt.
      const { focus: _, ...pane } = await inFront()
      await $.ui.open(pane)
    }
    await openSidebar($, askedColumns())
  }
  $.clock.after(0, () => void reopen().catch(() => undefined))
}

// Closes the Sidebar of a session whose `sidebar` setting is off. Claude Code's
// own task list shows again, since ctui hides it only beside the Sidebar.
async function closeSidebar($: EngineInterface) {
  waiting = false
  setDock($, 0)
  if ((await $.ui.panes()).some(({ id }) => id === SIDEBAR)) await $.ui.close({ id: SIDEBAR })
}

// The section of an External Sidebar plugin in the form of ctui's own. It needs no data of ctui.
const externalPlugin = (section: CtuiSection): SectionPlugin => ({ id: section.id, title: section.title, slot: 'section', needs: [], section: () => section })

// Asks the authors' plugins for their sections. A slow one costs only new data:
// no second call starts, and the Sidebar draws the last answer.
async function refreshExternal($: EngineInterface) {
  if (externalRunning) return
  externalRunning = true
  try {
    const settings = Object.fromEntries(Object.entries(config.external).map(([id, { settings }]) => [id, settings]))
    const { sections, problems } = checkSections(await $.ctui.sections({ settings }))
    if (differs(sections, external)) {
      external = sections
      await inTurn(() => useSaved($, saved))
      $.ui.invalidate('ui.render')
    }
    if (problems.length) await toastProblems($, problems)
  } finally {
    externalRunning = false
  }
}

async function toastProblems($: EngineInterface, problems: readonly Problem[]) {
  const { value: shown = [] } = await $.state.get(SECTION_TOASTS)
  const fresh = problems.filter(({ key }) => !shown.includes(key))
  if (!fresh.length) return
  await $.state.set(SECTION_TOASTS, [...shown, ...fresh.map(({ key }) => key)])
  for (const { text } of fresh) showToast($, { notice: text })
}

// Puts `values`, what the store holds, in force over `/config`'s, with no reload.
function use(values: Saved, themes?: readonly string[]) {
  const { theme, agents } = config
  saved = values
  config = readConfig(options, saved, themes, external)
  enabled = [...plugins, ...external.map(externalPlugin)]
    .filter((plugin) => sectionConfig(config, plugin.id).enable)
    .sort((a, b) => config.order.indexOf(a.id) - config.order.indexOf(b.id))
  needs = new Set(enabled.flatMap((plugin) => plugin.needs))
  if (config.agents.toasts && !agents.toasts) hasOldEnds = true
  // Turned off, the tasks' toasts that wait go too.
  if (!config.agents.toasts) toasts = toasts.filter(isNotice)
  inherit = config.theme === 'inherit'
  if (config.theme !== theme) look = undefined
}

async function useSaved($: EngineInterface, values: Saved) {
  use(values, await themesOf($).catch(() => []))
}

// At the session's start and after each change of the settings: loads the data
// they need and draws again.
async function load($: EngineInterface) {
  if (!config.sidebar) await closeSidebar($).catch(() => undefined)
  // A refusal costs Claude the Task tools, not the session its Sidebar.
  await setTodoEnv($, config.todo.tools).catch(() => undefined)
  // `tool.describe` answers are cached for the session: re-ask them, so the pin follows `todo_tools`.
  $.ui.invalidate('tool.describe')
  void refreshModel($).catch(() => undefined)
  if (needs.has('todo')) void loadTodo($).catch(() => undefined)
  if (needs.has('skills')) void refreshSkills($).catch(() => undefined)
  if (needs.has('git')) void refreshGit($).catch(() => undefined)
  if (needs.has('mcp')) void readMcpFiles($).catch(() => undefined)
  if (needs.has('versions')) void loadVersions($, config.theme).catch(() => undefined)
  if (needs.has('usage')) void loadUsageAndMonth($, needs.has('now'), needs.has('monthCost'), config.limits.cost).catch(() => undefined)
  if (needs.has('context')) void refillContext($).catch(() => undefined)
  if (inherit) void refreshGlass($).catch(() => undefined)
  $.ui.invalidate('ui.render')
}

// Reads the store and says whether the settings changed: at the session's
// start, and on each tick for what another session saved. A failed read keeps
// the values in force, `/config`'s at the start.
function readStore($: EngineInterface) {
  return inTurn(async () => {
    isStoreRead = true // or refused: `/config`'s values then stand
    const [settings, folds] = await Promise.all([$.store.get('settings'), $.store.get('folded')])
    if (differs(savedOf(folds), savedFolds)) {
      savedFolds = savedOf(folds)
      $.ui.invalidate('ui.render')
    }
    if (!differs(savedOf(settings), saved)) return false
    await useSaved($, savedOf(settings))
    return true
  })
}

async function followStore($: EngineInterface) {
  if (await readStore($)) await load($)
}

// Saves the change `pick` names from the settings in force, and applies it.
// A failed save toasts, even with `agents_toasts` off, and changes nothing.
function save($: EngineInterface, pick: () => Change | undefined) {
  return inTurn(async () => {
    const change = pick()
    if (!change) return true
    const before = saved
    const wasOn = config.sidebar
    const result = await saveRecord(settingsKey($), (held) => changed(held, change))
    if ('failure' in result) {
      showToast($, { notice: failedText(change, result.failure) })
      return false
    }
    // A section whose start state changed shows it, over an earlier click.
    for (const id of config.order) {
      const key = `${id}_start_state`
      if (differs(before[key], result.saved[key])) await dropClick($, id)
    }
    await useSaved($, result.saved)
    // Opened here, the Sidebar counts as asked by the person, so it docks at once.
    if (config.sidebar && !wasOn && isMenuDocked) await openSidebar($, askedColumns()).catch(() => undefined)
    await load($)
    return true
  })
}

// The saved settings after `change`.
function changed(held: Saved, change: Change): Saved {
  if ('set' in change) return { ...held, [change.set.key]: change.set.value }
  const { reset } = change
  return reset === 'all' ? {} : Object.fromEntries(Object.entries(held).filter(([key]) => !reset.includes(key)))
}

export const register: Register = (on, given) => {
  options = given
  use({})

  // `$.ctui`, which authors' plugins hook (`types/contract.d.ts`).
  on('engine.create', async (_, e, next) => ({
    ...(await next(e)),
    ctui: { sections: async () => [END], action: async () => undefined },
  }))

  on('session.start', async ($, e, next) => {
    void checkFloor($).catch(() => undefined)
    void registerMenu($).catch(() => undefined)
    // A reload keeps `$.state`'s clicks and resets this module's copy.
    clicks = { ...clicks, ...(await $.state.get(FOLDED).catch(() => undefined))?.value }
    await readStore($).catch(() => undefined)
    await load($)
    // `/config` turns the toasts on with a reload, which keeps the tasks and not this module's state.
    hasOldEnds = await holdsTasks($).catch(() => false)
    let ticks = 0
    tick?.cancel()
    tick = $.clock.every(1000, () => {
      ticks++
      void followStore($).catch(() => undefined)
      void nameSidebar($).catch(() => undefined)
      void refreshExternal($).catch(() => undefined)
      void refreshModel($).catch(() => undefined)
      if (ticks % 5 === 0 && needs.has('git')) void refreshGit($).catch(() => undefined)
      if (needs.has('usage')) void refillUsageAndMonth($, needs.has('monthCost'), config.limits.cost).catch(() => undefined)
      if (needs.has('context')) void refillContext($).catch(() => undefined)
      if (needs.has('versions')) void refillVersions($, config.theme).catch(() => undefined)
      if (needs.has('mcp')) void refreshMcp($).catch(() => undefined)
      if (needs.has('todo')) void refreshTodo($).catch(() => undefined)
      if (needs.has('skills')) void refreshSkills($).catch(() => undefined)
      if (needs.has('now')) void setNow($).catch(() => undefined)
      if (inherit) void refreshGlass($).catch(() => undefined)
      void refreshAgents($).catch(() => undefined)
    })
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    if (needs.has('usage')) await setUsage($, e)
    if (needs.has('now')) await setNow($)
    return next(e)
  })

  // With Task tools on, keeps the tools that start and move a list in the
  // prompt, so their own text nudges Claude to keep one.
  on('tool.describe', async ($, e, next) => {
    if (config.todo.tools && PINNED_TASK_TOOLS.has(e.tool)) {
      const described = { ...(await next(e)), isDeferred: false }
      return LIST_STARTERS.has(e.tool) ? { ...described, description: `${described.description}\n\n${LIST_RULE}` } : described
    }
    return next(e)
  })

  // With Task tools on, tells Claude the user follows a task list. Pure: it
  // also runs for /context's measuring render.
  on('prompt.compose', async ($, e, next) => {
    const answer = await next(e)
    if (!config.todo.tools) return answer
    const text = e.tools.includes('TaskCreate')
      ? taskSection('TaskCreate', 'TaskUpdate')
      : e.tools.includes('TodoWrite')
        ? taskSection('TodoWrite', 'TodoWrite')
        : undefined
    return text ? { sections: [...answer.sections, { id: 'ctui:todo', text, scope: 'session' }] } : answer
  })

  // After /cd the local and project servers are another project's: read their
  // names again. Observe only.
  on('classic.CwdChanged', ($, e, next) => {
    claudeJson = undefined
    // Another directory's servers of the same names may come from elsewhere.
    mcpObserved = {}
    if (needs.has('mcp')) {
      void $.state.set(MCP_OBSERVED, {}).catch(() => undefined)
      void readMcpFiles($, e.new_cwd).catch(() => undefined)
    }
    return next(e)
  })

  // A run of a server's tool names its source; it corrects the guess. Observe only.
  on('classic.PostToolUse', async ($, e, next) => {
    if (needs.has('mcp') && e.mcp_server) {
      const { name, source } = e.mcp_server
      const server = segmentOf(name)
      mcpObserved = { ...mcpObserved, [server]: source }
      const { value = {} } = await $.state.get(MCP_OBSERVED)
      if (value[server] !== source) await $.state.set(MCP_OBSERVED, { ...value, [server]: source })
    }
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    // A mod above can make its own call from this one, under the same id.
    const isMcp = e.tool.startsWith('mcp__') && !mcpCalls.some(({ id }) => id === e.tool_use_id)
    const call = isMcp ? startMcpCall($, e) : undefined
    let hasFailed = true
    try {
      const done = await next(e)
      hasFailed = done.deny !== undefined || done.isError === true
      return done
    } finally {
      // A plain "No" and Esc abort the call, and no such call failed.
      if (call) void endMcpCall($, call, hasFailed && !next.signal.aborted).catch(() => undefined)
      if (needs.has('git') && GIT_TOOLS.has(e.tool)) void refreshGit($).catch(() => undefined)
    }
  })

  // While the Sidebar is docked with Todo on, a main-loop task call runs as ctui's
  // own `$.tool.call`: the tool's `set_expanded_view` progress never reaches the
  // REPL, so Claude Code's own list stays closed. It runs here, not in a hook of
  // its own, since ctui's own call skips ctui's `tool.call` hooks.
  const hidesList = (agentId: string | undefined) => agentId === undefined && dockColumns > 0 && needs.has('todo')

  // A task tool's call reloads the list.
  on('tool.call', { tool: 'TaskCreate' }, async ($, e, next) => {
    const done = hidesList(e.agentId) ? await ownCall($.tool.call(e)) : await next(e)
    if (needs.has('todo') && done.result && !done.isError) {
      // Once ctui's own call has replaced `next`, nothing later may throw: the
      // engine would run the tool again.
      void loadTodo($).catch(() => undefined)
    }
    return done
  })

  on('tool.call', { tool: 'TaskUpdate' }, async ($, e, next) => {
    const done = hidesList(e.agentId) ? await ownCall($.tool.call(e)) : await next(e)
    if (needs.has('todo') && done.result && !done.isError) {
      // Once ctui's own call has replaced `next`, nothing later may throw: the
      // engine would run the tool again.
      void loadTodo($).catch(() => undefined)
    }
    return done
  })

  on('tool.call', { tool: 'TodoWrite' }, async ($, e, next) => {
    const done = await next(e)
    if (!needs.has('todo') || !done.result || done.isError) return done
    // Before the first load or after `/clear`, the tick's load replays the transcript.
    const { value } = await $.state.get(TODO)
    if (value?.tools === 'todowrite') {
      await setTodo($, { tools: 'todowrite', items: todoWriteItems(done.result.newTodos) })
    }
    return done
  })

  // MEMORY.md "Agent and shell events go to toasts, the live list goes to the
  // sidebar", "Task ends come from notifications and the agent list" and "A
  // Workflow run is one task row; teammates stay hidden". Every task hook observes only.
  on('agent.spawn', async ($, e, next) => {
    // Refused, the subagent runs and shows, but is absent from the ended list.
    const session = await $.session.id().catch(() => undefined)
    const done = await next(e)
    if (done.agentId && !e.isTeammate && !e.workflow) {
      const id = done.agentId
      const tasks = await updateTasks($, (tasks, now) => {
        const task: Task = {
          id,
          kind: 'agent',
          type: e.subagentType,
          label: e.description,
          ...(e.parentAgentId && { parent: e.parentAgentId }),
          status: 'running',
          listed: 'running',
          startedAt: now,
        }
        tasks[id] = task
        return [{ event: 'started', task }]
      })
      if (tasks[id]) void keepWork($, session, [tasks[id]]).catch(() => undefined)
    }
    return done
  })

  // An agent dead on an API error: StopFailure comes before the list says `failed`.
  on('classic.StopFailure', async ($, e, next) => {
    const id = e.agent_id
    if (id) {
      await updateTasks($, (tasks) => {
        const task = tasks[id]
        if (task?.kind === 'agent') tasks[id] = { ...task, reason: failureReason(e.error), isFailureQuiet: !config.agents.toasts }
      })
    }
    return next(e)
  })

  // A background shell: from the main loop, a held agent, or an agent of a
  // running Workflow run (with no toast, under the run whose transcripts hold it).
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const done = await next(e)
    const { backgroundTaskId: id, backgroundOutputPath: outputPath } = (done.isError ? undefined : done.result) ?? {}
    if (!id) return done
    const agentId = e.agentId
    await updateTasks($, async (tasks, now) => {
      const shell: Task = {
        id,
        kind: 'shell',
        type: 'shell',
        label: e.command.trim(),
        ...(outputPath && { outputPath }),
        status: 'running',
        startedAt: now,
      }
      const starter = agentId ? tasks[agentId] : undefined
      if (!agentId || starter) {
        tasks[id] = { ...shell, ...(starter && { parent: starter.id, owner: starter.type }) }
        return [{ event: 'started', task: shell }]
      }
      for (const run of Object.values(tasks)) {
        if (run.kind !== 'workflow' || run.status !== 'running' || !run.transcriptDir) continue
        const found = await $.fs.stat(`${run.transcriptDir}/agent-${agentId}.jsonl`).catch(() => undefined)
        if (found) {
          tasks[id] = { ...shell, parent: run.id, owner: run.type }
          return
        }
      }
    })
    return done
  })

  on('tool.call', { tool: 'Workflow' }, async ($, e, next) => {
    // Refused, the run goes on and shows, but is absent from the ended list.
    const session = await $.session.id().catch(() => undefined)
    const done = await next(e)
    const result = done.isError ? undefined : done.result
    if (result?.taskId) {
      const id = result.taskId
      const tasks = await updateTasks($, (tasks, now) => {
        const task: Task = {
          id,
          kind: 'workflow',
          type: 'workflow',
          label: result.workflowName ?? 'workflow',
          ...(result.transcriptDir && { transcriptDir: result.transcriptDir }),
          status: 'running',
          startedAt: now,
        }
        tasks[id] = task
        return [{ event: 'started', task }]
      })
      if (tasks[id]) void keepWork($, session, [tasks[id]]).catch(() => undefined)
    }
    return done
  })

  // The model's TaskStop sends no notification: its result is the kill.
  on('tool.call', { tool: 'TaskStop' }, async ($, e, next) => {
    const done = await next(e)
    const id = done.isError ? undefined : done.result?.task_id
    if (id) {
      void endViewed($, id, { state: 'killed' }).catch(() => undefined)
      await updateTasks($, (tasks, now) => {
        const task = tasks[id]
        return task?.status === 'running' ? endTask(tasks, task, 'killed', now) : undefined
      })
    }
    return done
  })

  on('prompt.submit', { origin: { kind: 'task-notification' } }, async ($, e, next) => {
    await onNotification($, e.text)
    return next(e)
  })

  // A /tasks kill's notification is delivered only as this row, with the next prompt.
  on('session.append', { door: 'delivery', message: { name: 'queued_command' } }, async ($, e, next) => {
    await onNotification($, textOf(e.message.content))
    return next(e)
  })

  // Ends that send no task-notification `prompt.submit`: a subagent's shell
  // reports into that subagent's loop, with its `agentId`, and an agent that
  // ends while the main turn runs reports into the main loop, with none. /resume
  // writes false ends through this door with no `agentId` too, so only
  // `completed` counts there. A main-loop shell always sends the `prompt.submit`.
  on('session.append', { door: 'prompt', origin: { kind: 'task-notification' } }, async ($, e, next) => {
    // Refused, the end is lost: a shell or a Workflow run then shows as running for good.
    await onNotification($, textOf(e.message.content), { completedOnly: !e.agentId }).catch(() => undefined)
    return next(e)
  })

  // Work that ends during a call of the main turn: Claude Code records the
  // notification at once, and delivers it only after the call.
  on('session.append', { door: 'queue', origin: { kind: 'engine' } }, async ($, e, next) => {
    // Refused, the row ends when the notification arrives.
    await onNotification($, textOf(e.message.content), { isQueued: true }).catch(() => undefined)
    return next(e)
  })

  // A skill loads from the start of its call to its end, the wait for an approval
  // included. Each error and each refusal is a failed load. Observe only.
  on('tool.call', { tool: 'Skill' }, async ($, e, next) => {
    const call = await startSkillCall($, e.skill, e.agentId)
    let state: SkillUse['state'] = 'failed'
    try {
      const done = await next(e)
      if (done.deny === undefined && !done.isError) state = 'used'
      return done
    } finally {
      void endSkillCall($, call, state).catch(() => undefined)
    }
  })

  // Every invocation, whoever made it: typed, the Skill tool (a subagent's
  // too), a fork, a preload, a markdown command. Observe only.
  on('skill.prompt', ($, e, next) => {
    const hints = { source: e.source, pluginName: e.pluginName, dir: skillDirs([e.text]).get(skillName(e.skill)) }
    void noteSkillPrompt($, e.skill, hints).catch(() => undefined)
    return next(e)
  })

  // /clear and /resume empty `$.state` while running work goes on: the tick
  // merges it into the new session, less the agents its first list read
  // doesn't name and their shells.
  // The tasks' toasts that wait belong to the session that ends.
  on('session.end', async ($, e, next) => {
    stopEstimates()
    toasts = toasts.filter(isNotice)
    lostEnds.clear()
    readable.clear()
    if (e.reason !== 'clear' && e.reason !== 'resume') return next(e)
    skillCalls = []
    mcpCalls = []
    effortCarry = (await $.state.get(EFFORT)).value
    const { value = {} } = await $.state.get(TASKS)
    // Rows no list read has decided yet carry on, less any a notification ended.
    const held = Object.entries({ ...carry, ...value })
    carry = Object.fromEntries(held.filter(([, task]) => task.status === 'running'))
    return next(e)
  })

  // MEMORY.md "The Sidebar shows only when docked": watch an always-drawn site
  // and open the pane once the terminal can dock it. The same hook adds the
  // `model · effort` label (MEMORY.md "The line under the prompt").
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const viewport = e.viewport
    if (viewport?.isFullscreen === true && viewport.columns >= DOCK_COLUMNS && !checking) {
      checking = true
      $.clock.after(0, async () => {
        try {
          // The first draw can come before `session.start`: read whether the Sidebar is on.
          if (!isStoreRead) await readStore($).catch(() => undefined)
          // The engine keeps the pane over a reload of this module, which resets
          // `waiting`, so `waiting` is read back from the pane.
          const pane = (await $.ui.panes()).find((pane) => pane.id === SIDEBAR)
          // Closed or waiting, it isn't docked, and its last docked columns go.
          if (!pane?.isPlaced) setDock($, 0)
          if (pane) waiting = !pane.isPlaced
          else await openSidebar($, widthFor(viewport.columns))
        } finally {
          checking = false
        }
      })
    }
    const [{ value: model }, { value: effort }] = await Promise.all([$.state.get(MODEL), $.state.get(EFFORT)])
    if (model === undefined) return next(e)
    const label = promptLabel(model, effort)
    // The line spans the terminal, while `viewport.columns` excludes the dock.
    if (!viewport || fitsPromptLine(hint, label, viewport.columns + dockColumns)) {
      return next({ ...e, props: { ...e.props, modes: [...e.props.modes, label] } })
    }
    return promptLabelRow($.ui.resolve(e), label)
  })

  // The hint's width decides where the label goes. Observe only.
  on('ui.render', { component: 'PromptHint' }, ($, e, next) => {
    if (e.props.hint !== hint) {
      hint = e.props.hint
      redrawLater($)
    }
    return next(e)
  })

  // An open from the person's prompt counts as asked: it docks from 110 columns.
  on('prompt.submit', ($, e, next) => {
    if (waiting && e.origin.kind === 'composer') void openSidebar($, askedColumns()).catch(() => undefined)
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: SIDEBAR }, async ($, e) => {
    if (e.surface !== 'terminal' && e.surface !== 'desktop') {
      const { Box } = $.ui.resolve(e)
      return <Box />
    }
    // The directory reads a `Client` only as an element of this hook's own
    // tree, from elements destructured by name, with a fixed `module` path.
    const { Box, Text, Button, Client } = $.ui.resolve(e)
    const ui: SidebarUi = { Box, Text, Button, ...clientPlaceholders }
    setDock($, e.props.placement === 'inline' ? 0 : e.props.bodyColumns + 1)
    if (e.props.placement === 'inline') {
      // A refused close costs nothing: the inline pane draws empty.
      $.clock.after(0, () => void $.ui.close({ id: SIDEBAR }).catch(() => undefined))
      return <Box />
    }
    waiting = false
    followWidth($, e)
    const { folded, open, scroll, month, mcpServers: listed, mcpUses, usedSkills, work, ...held } = await valuesOf({
      folded: $.state.get(FOLDED),
      open: $.state.get(OPEN),
      scroll: $.state.get(SCROLL),
      git: $.state.get(GIT),
      usage: $.state.get(USAGE),
      context: $.state.get(CONTEXT),
      speed: $.state.get(SPEED),
      speedLive: $.state.get(SPEED_LIVE),
      month: $.state.get(MONTH),
      now: $.state.get(NOW),
      mcpServers: $.state.get(MCP_SERVERS),
      mcpUses: $.state.get(MCP_USES),
      todo: $.state.get(TODO),
      mainTurn: $.state.get(MAIN_TURN),
      usedSkills: $.state.get(USED_SKILLS),
      versions: $.state.get(VERSIONS),
      tasks: $.state.get(TASKS),
      work: $.state.get(WORK),
    })
    // After `/clear` the engine redraws at once; the tick would refill up to 1 s later.
    if (needs.has('usage') && !held.usage) {
      $.clock.after(0, () => void refillUsageAndMonth($, needs.has('monthCost'), config.limits.cost).catch(() => undefined))
    }
    if (needs.has('versions') && !held.versions) $.clock.after(0, () => void refillVersions($, config.theme).catch(() => undefined))
    const drawn = sidebar({
      ui,
      bodyRows: e.props.scroll.bodyRows,
      bodyColumns: e.props.bodyColumns,
      plugins: enabled,
      data: {
        ...held,
        monthCost: month?.usd,
        mcp: mcpList(listed ?? undefined, mcpUses ?? [], mcpCalls),
        skills: skillList(usedSkills ?? [], skillCalls.map((call) => loadOf(call, call.state)), catalog),
        ended: endedWork(withEnds(work ?? [], held.tasks ?? {})),
        readable: new Set([...readable].flatMap(([id, { isReadable }]) => (isReadable ? [id] : []))),
      },
      config,
      ...(await lookNow($)),
      folded: Object.fromEntries(enabled.map(({ id }) => [id, isFolded(id, folded)])),
      open: open ?? {},
      scroll: scroll ?? 0,
      focused: e.props.isFocused,
      onControl: (control) => toggle($, control).catch(() => undefined),
      onOpen: (_, row) => openView($, row),
      onAction: (section, action) => $.ctui.action({ section, action }).catch(() => undefined),
      onGear: () => startMenu($),
    })
    maxScroll = drawn.maxScroll
    // Each Client placeholder the Sidebar left is built as its Client here, in
    // this hook's own body (MEMORY.md "Sidebar plugins are pure; only
    // `register.tsx` touches `$`").
    const ready = new Map<ClientPlaceholder, RenderElement>()
    for (const held of placeholdersIn(drawn.tree)) {
      if (held.client === 'press') ready.set(held, <Client key={held.key} module="./press.tsx" props={held.props} />)
      else if (held.client === 'foldRow') {
        ready.set(held, <Client key={held.key} module="./foldrow.tsx" width={held.width} flexGrow={1} props={held.props} />)
      } else if (held.client === 'row') ready.set(held, <Client key={held.key} module="./row.tsx" width={held.width} props={held.props} />)
      else if (held.client === 'sweep') ready.set(held, <Client key={held.key} module="./spinner.tsx" props={held.props} />)
      else {
        // A new ClientPlaceholder variant fails `tsc` here until it gets its branch.
        const unbuilt: never = held
        throw new Error(`no Client for ${JSON.stringify(unbuilt)}`)
      }
    }
    return withClients(drawn.tree, ready)
  })

  // A click on a fold arrow (`press.tsx`), a title row (`foldrow.tsx`) or a row
  // of a list (`row.tsx`), by its key.
  on('ui.message', { component: 'Pane', requestId: SIDEBAR }, async ($, e) => {
    const control = controlOf(e.element, enabled.map(({ id }) => id))
    if (control) await toggle($, control)
    return {}
  })

  // The person can't close the Sidebar; a plugin close passes.
  on('ui.close', { id: SIDEBAR }, ($, e, next) =>
    e.origin.kind === 'person' ? { deny: 'The ctui Sidebar stays open while it is docked' } : next(e),
  )

  // The mod scrolls the sections itself; the engine's window never moves.
  on('ui.scroll', { component: 'Pane', requestId: SIDEBAR }, async ($, e) => {
    const { value = 0 } = await $.state.get(SCROLL)
    const from = Math.min(value, maxScroll)
    const offset = Math.min(Math.max(from + e.by, 0), maxScroll)
    if (offset !== value) await $.state.set(SCROLL, offset)
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: VIEW_PANE }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const { value: view } = await $.state.get(VIEW)
    // A reload of this module stops the reads and keeps the pane.
    if (!viewTick) $.clock.after(0, () => startView($))
    if (!view) {
      const { Box } = ui
      return <Box />
    }
    followWidth($, e, () => viewPane($, view))
    const { colors } = await (look ??= themeLook($, config.theme))
    return viewBody({
      ui,
      view,
      ...(viewed?.id === view.id && { viewed }),
      colors,
      bodyColumns: e.props.bodyColumns,
      onClose: () => $.ui.close({ id: VIEW_PANE }),
    })
  })

  // At its last row, the window follows the new rows again. Above it, the text
  // keeps its start: Claude Code holds the offset of the window, not its rows.
  on('ui.scroll', { component: 'Pane', requestId: VIEW_PANE }, async ($, e, next) => {
    if (e.origin.kind !== 'person') return next(e)
    const isAtEnd = e.offset + e.bodyRows >= e.contentRows
    const held = viewed
    const isBack = isAtEnd && held?.isHeld
    if (held) held.isHeld = !isAtEnd
    if (isBack) held.isStale = true
    const moved = await next(e)
    if (isBack) void refreshView($).then(() => followEnd($)).catch(() => undefined)
    else if (isAtEnd) void followEnd($).catch(() => undefined)
    return moved
  })

  // Transcript rewrites. `ToolResult` stays the engine's.
  // While the Sidebar is docked, the rows ctui draws end `GAP` columns before its rule.
  const dockGap = () => (dockColumns ? GAP : 0)
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) =>
    assistantMessage($.ui.resolve(e), await next({ ...e, props: { ...e.props, isFirstOfReply: false } }), dockGap()),
  )

  on('ui.render', { component: 'UserMessage' }, ($, e, next) =>
    isOwnPrompt(e.props.origin) ? userMessage($.ui.resolve(e), e.props.text, dockGap(), e.viewport?.columns) : next(e),
  )

  // Each call of a group draws as its own `ToolUse` row.
  on('ui.render', { component: 'ToolGroup' }, ($, e, next) => next({ ...e, props: { ...e.props, isExpanded: true } }))

  // The cwd is read here: on `--continue` the transcript draws before `session.start`.
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (!hasToolRow(e.props.tool)) return next(e)
    const line = toolLine(e.props, { cwd: await $.session.cwd(), home: await $.env.get('HOME') })
    return line ? toolRow($.ui.resolve(e), line, dockGap()) : next(e)
  })

  // MEMORY.md "The line under the prompt": the latest effort source wins.
  // A main-loop step's effort is the one sent; absent, the model takes none.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) return yield* next(e)
    stepModel = e.model
    void startMainTurn($).catch(() => undefined)
    // A numeric budget has no level to show: the label keeps the last.
    if (typeof e.effort !== 'number') await setEffort($, e.effort ?? null)
    // Refused, the step's counts are lost, and Context keeps the last ones.
    const [session, startedAt] = await Promise.all([$.session.id().catch(() => undefined), timeOf($)])
    const meter = startedAt === undefined ? undefined : meterOf(e, startedAt)
    if (meter && needs.has('speed')) void startEstimates($, meter).catch(() => undefined)
    let step: TurnStepResult | undefined
    try {
      step = yield* meter ? measured(next(e), meter, () => timeOf($)) : next(e)
    } finally {
      // Also after a failed step, so that its turn doesn't show the values of the one before.
      if (meter) speedSaved = keep(speedKey($), session, (held) => addStep(held, counted(meter, step))).catch(() => undefined)
    }
    // Speed and Context keep their values also while off, so that they are
    // correct when the person turns them on.
    const { stopReason, usage } = step
    void keep(contextKey($), session, (held) => fillAfter(held, { stopReason, usage })).catch(() => undefined)
    return step
  })

  // Not `session.compact`: "Summarize from here" in /rewind raises only this event.
  on('classic.PostCompact', async ($, e, next) => {
    if (e.agent_id === undefined) {
      // Refused, Context keeps the values from before the compaction until the next reply.
      const session = await $.session.id().catch(() => undefined)
      void keep(contextKey($), session, (): ContextFill => ({ state: 'compacted' })).catch(() => undefined)
    }
    return next(e)
  })

  on('command.run', { command: 'effort' }, async ($, e, next) => {
    const level = e.args.trim()
    if (EFFORT_LEVELS.has(level)) await setEffort($, level)
    return next(e)
  })

  // MEMORY.md "The turn footer: prefix the turn's mode and model to Claude
  // Code's `word`". The mode comes from the main loop's classic events.
  on('classic.UserPromptSubmit', ($, e, next) => {
    noteMode(e)
    return next(e)
  })

  on('classic.Stop', ($, e, next) => {
    noteMode(e)
    return next(e)
  })

  // An aborted turn draws no footer. The next turn names its own model.
  // A held agent's turn marks its row, for the end when the list drops the agent.
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      // A skill that the person added in the session shows from the next turn.
      if (needs.has('skills')) void loadCatalog($).catch(() => undefined)
      void endEstimates($).catch(() => undefined)
      void $.state.set(MAIN_TURN, false).catch(() => undefined)
      const model = stepModel
      stepModel = undefined
      if (e.reason !== 'aborted' && mode && model) {
        const turn = { durationMs: e.durationMs, mode, model }
        lastTurn = { turn, at: await $.clock.now() }
        await addTurn($, turn)
      }
    } else {
      const id = e.agentId
      // Refused, the mark is lost: an interrupted or refused agent can then show as done.
      await updateTasks($, (tasks, now) => markTurn(tasks, id, e.reason, now)).catch(() => undefined)
    }
    return next(e)
  })

  // A footer from an earlier process has no record: Claude Code's plain line.
  on('ui.render', { component: 'TurnDuration' }, async ($, e, next) => {
    let turn = turnOf((await $.state.get(TURNS)).value, e.props.durationMs)
    const isFirstDraw = !drawnFooters.has(e.requestId)
    drawnFooters.add(e.requestId)
    // A turn a task notification opened can count from earlier: first drawn
    // right after its turn.complete, the footer is that turn's, kept under its own duration.
    if (!turn && isFirstDraw && lastTurn && (await $.clock.now()) - lastTurn.at < FOOTER_MS) {
      turn = { ...lastTurn.turn, durationMs: e.props.durationMs }
      const alias = turn
      $.clock.after(0, () => void addTurn($, alias).catch(() => undefined))
    }
    return next(turn ? { ...e, props: { ...e.props, word: turnWord(e.props.word, turn) } } : e)
  })

  // MEMORY.md "`/ctui` is one instant menu; it saves in `$.store`".
  // Text after `/ctui` is ignored: `/config` is the way to type a value.
  on('command.run', { command: 'ctui' }, async ($) => {
    // Refused, the menu opens, and VS Code and mobile show the text in its pane.
    const surfaces = await $.session.surfaces().catch((): readonly RenderSurface[] => [])
    if (surfaces.length > 0 && !surfaces.includes('terminal') && !surfaces.includes('desktop')) return { text: CLI_ONLY }
    if (!(await hasConfig($))) return { text: NO_CONFIG }
    await startMenu($)
    return {}
  })

  // `ctrl+x` then `k` opens the menu, and closes it.
  on('ui.key', { key: 'ctrl+x k' }, async ($) => {
    const panes = await $.ui.panes().catch(() => [])
    if (panes.some(({ id }) => id === MENU_PANE)) await $.ui.close({ id: MENU_PANE })
    else await startMenu($)
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: MENU_PANE }, async ($, e) => {
    if (e.surface !== 'terminal' && e.surface !== 'desktop') {
      const { Box, Text } = $.ui.resolve(e)
      return (
        <Box>
          <Text>{CLI_ONLY}</Text>
        </Box>
      )
    }
    const { Box, Text, Button, Input, Client } = $.ui.resolve(e)
    isMenuDocked = e.props.placement !== 'inline'
    followWidth($, e, menuPane)
    const drawn = menuView({
      ui: { Box, Text, Button, Input },
      ...(await lookNow($)),
      placement: e.props.placement,
      bodyRows: e.props.scroll.bodyRows,
      bodyColumns: e.props.bodyColumns,
      menu: await menuOf($),
      facts: await menuFacts($),
    })
    menuWindow = drawn.window
    // As in the Sidebar's hook: each Client is built in this hook's own body.
    const ready = new Map<MenuPlaceholder, RenderElement>()
    for (const held of placeholdersIn<MenuPlaceholder>(drawn.tree)) {
      if (held.client === 'press') ready.set(held, <Client key={held.key} module="./press.tsx" props={held.props} />)
      else ready.set(held, <Client key={held.key} module="./menurow.tsx" width={held.width} props={held.props} />)
    }
    return withClients(drawn.tree, ready)
  })

  // The person's moves of the ring select. ctui's own moves follow a selection
  // that is already set, so a late one never puts back an old row.
  on('ui.focus', { component: 'Pane', requestId: MENU_PANE }, async ($, e, next) => {
    // The element's handler runs before a write redraws it away.
    const result = await next(e)
    const menu = await menuOf($)
    if (e.element && e.origin.kind === 'person' && menu.ring !== e.element) {
      await setMenu($, withSelected(menu, e.element, menuWindow.from))
    }
    return result
  })

  // Enter on the ring, or a click on a row's `›`.
  on('ui.press', { component: 'Pane', requestId: MENU_PANE }, async ($, e, next) => {
    const result = await next(e)
    await act($, e.element, 'enter')
    return result
  })

  // The engine moves the ring between the rows it has drawn. ctui moves it around
  // at the ends, and to a row outside the list window.
  on('ui.key', { component: 'Pane', requestId: MENU_PANE, key: ['up', 'down'] }, async ($, e, next) => {
    // Refused, the key goes on to the engine, which moves the ring only between the drawn rows.
    const shown = await shownMenu($).catch(() => undefined)
    if (!shown) return next(e)
    const { menu, rows } = shown
    const stops = stopsOf(menu, rows)
    const to = stops.indexOf(selectedOf(menu, rows) ?? '') + (e.key === 'up' ? -1 : 1)
    const key = stops[(to + stops.length) % stops.length]
    const { from, room } = menuWindow
    const row = rows.findIndex((held) => held.key === key)
    const isDrawn = row < 0 || (row >= from && row < from + room)
    if (!key || (key === stops[to] && isDrawn)) return next(e)
    await setMenu($, withSelected(menu, key, from))
    focusLater($, key)
    return {}
  })

  const PARTS: Record<string, Part> = { space: 'enter', left: 'prev', right: 'next', x: 'toggle', k: 'up', j: 'down', r: 'reset' }
  on('ui.key', { component: 'Pane', requestId: MENU_PANE, key: Object.keys(PARTS) }, async ($, e, next) => {
    // Refused, the key goes on to the engine: the press is lost, and nothing changes.
    const shown = await shownMenu($).catch(() => undefined)
    if (!shown) return next(e)
    const key = selectedOf(shown.menu, shown.rows)
    const part = PARTS[e.key]
    if (!key || !part || e.ctrl || e.meta || key === FILTER) return next(e)
    // A cost has no letters, so `r` is free there; the field keeps its other keys.
    if (isMonthlyKey(key) && part !== 'reset') return next(e)
    const done = act($, key, part).catch(() => undefined)
    // A key not answered in 50 ms goes on to the engine, so no save holds it.
    // Only the Sidebar's own open waits, because the person must have asked for it.
    if (key === topKey('sidebar')) await done
    return {}
  })

  // The pointer selects a row, and a click acts on the part below it.
  on('ui.message', { component: 'Pane', requestId: MENU_PANE }, async ($, e) => {
    if (e.element === ESC_KEY) {
      await $.ui.close({ id: MENU_PANE })
      return {}
    }
    const key = keyOfItem(e.element)
    if (key === undefined) return {}
    const post = e.data as MenuRowPost
    await select($, await menuOf($), key)
    if ('click' in post) await act($, key, post.click)
    return {}
  })

  // The wheel moves the list window; the selection stays on a visible row.
  on('ui.scroll', { component: 'Pane', requestId: MENU_PANE }, async ($, e) => {
    const { from: was, room, keys, selected } = menuWindow
    const from = windowFrom(keys.length, room, was + e.by, -1)
    if (from === was) return {}
    const menu = await menuOf($)
    const at = keys.indexOf(menu.ring ?? selected ?? '')
    const key = keys[Math.min(Math.max(at, from), from + room - 1)]
    // The Themes' filter keeps the ring.
    if (at < 0 || !key) await setMenu($, { ...menu, from })
    else await select($, menu, key, from)
    return {}
  })

  // Limits' Monthly cost saves a number on Enter. Text that isn't one toasts.
  on('ui.input', { component: 'Pane', requestId: MENU_PANE }, async ($, e, next) => {
    const result = await next(e)
    if (!isMonthlyKey(e.element) || e.kind !== 'submit') return result
    const text = e.value.trim()
    const value = Number(text)
    const set = { key: 'limits_cost_monthly', value }
    let isSaved = false
    if (text === '' || !isMonthly(value)) {
      showToast($, { notice: failedText({ set }, `"${e.value}" isn't a number of 0 or more`) })
    } else if (value !== config.limits.monthly) {
      isSaved = await save($, () => ({ set }))
    }
    // A save draws the new value; otherwise a new field shows the saved one.
    if (!isSaved) await renewMonthly($)
    return result
  })

  on('ui.input', { plugin: 'ctui', element: FILTER }, async ($, e, next) => {
    const result = await next(e)
    if (e.kind === 'change') {
      const { from: _, ...menu } = await menuOf($)
      await setMenu($, { ...menu, filter: e.value })
    }
    return result
  })

  // Esc ends the question of `Reset all`, and goes back a level in a submenu:
  // the deny keeps the pane but hands the keys to the prompt, so the menu opens
  // again to take them. At the top it closes.
  on('ui.close', { id: MENU_PANE }, async ($, e, next) => {
    // A refused read reads as the start, whose level has no parent, so Esc
    // closes the menu: what a skipped hook did, now ctui's stated choice. The
    // person loses the step back to the screen above; refusing instead would
    // trap them in a pane whose state can't be read, and whose reopen would
    // fail too.
    const menu = await menuOf($).catch(() => MENU_START)
    if (e.origin.kind !== 'person' || !(await goBack($, menu))) return next(e)
    // Take the keys back. The ring keeps its index through the redraw and the
    // open, so move it too.
    $.clock.after(0, async () => {
      await $.ui.open(menuPane())
      const { ring } = await menuOf($)
      if (ring) focusLater($, ring)
    })
    return { deny: 'Back one level in the ctui menu' }
  })
}
