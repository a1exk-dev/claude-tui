import type { CommandInfo, ContextSkill } from 'claude-code'

import type { SkillKind, SkillUse } from '../types'
import type { Replayed } from './replay'

// The `skills` Sidebar plugin's data (MEMORY.md "The `skills` Sidebar plugin
// shows the loads of each skill"): pure, from what register.tsx reads.

export type SkillSource = Pick<SkillUse, 'kind' | 'source'>

// The skill listing's engine words, as the row shows them.
const SOURCES: Record<string, SkillSource> = {
  userSettings: { kind: 'user', source: 'user' },
  projectSettings: { kind: 'project', source: 'project' },
  syncedSkills: { kind: 'synced', source: 'synced' },
  'built-in': { kind: 'built-in', source: 'built-in' },
}

// A skill's name as `/skills` lists it, less its `plugin:` prefix.
export const skillName = (name: string) => name.replace(/^[^:]+:/, '')

const prefixOf = (name: string) => /^([^:]+):/.exec(name)?.[1]

const pluginSource = (name: string, plugin?: string): SkillSource => ({ kind: 'plugin', source: plugin ?? prefixOf(name) ?? 'plugin' })

// A source in the engine's words, as the row shows it.
function shownSource(name: string, source: string, pluginName?: string): SkillSource {
  if (source === 'plugin') return pluginSource(name, pluginName)
  if (source === 'mcp') return { kind: 'mcp', source: prefixOf(name) ?? 'mcp' }
  return SOURCES[source] ?? { kind: 'other', source }
}

// What Claude Code says about the skills: the skill listing of
// `$.session.usage` (`skillFrontmatter`), absent before Claude Code has it, the
// commands of `$.command.list()`, and the config dir.
export type Catalog = { listed?: readonly ContextSkill[]; commands: readonly CommandInfo[]; configDir: string }

// What else tells a skill's source: the `skill.prompt` that ran it states
// `source` and `pluginName`, and `dir` is the folder the skill's text says it
// was loaded from.
export type SkillHints = { source?: string; pluginName?: string; dir?: string }

// Where a skill comes from: the `skill.prompt`'s word, else the skill listing,
// else (a markdown command, or a skill the model can't invoke) the command
// list's plugin or built-in, else its folder, else its `plugin:` prefix, else
// `user`. An event's `built-in` is passed over: it is also what a call that
// states no source reads.
export function sourceOf(name: string, { listed = [], commands, configDir }: Catalog, hints: SkillHints = {}): SkillSource {
  if (hints.source && hints.source !== 'built-in') return shownSource(name, hints.source, hints.pluginName)
  const skill = listed.find((entry) => entry.name === name)
  if (skill) return shownSource(name, skill.source, skill.pluginName)
  const command = commands.find((entry) => entry.name === name)
  if (command?.source === 'plugin') return pluginSource(name, command.plugin)
  if (command?.source === 'builtin') return shownSource(name, 'built-in')
  const place = dirSource(hints.dir, configDir)
  if (place) return { kind: place, source: place }
  return prefixOf(name) ? pluginSource(name) : shownSource(name, 'userSettings')
}

// Each skill's folder, by its name less any `plugin:` prefix, from the texts
// that load it: the engine opens a skill's text with
// `Base directory for this skill: <folder>`.
export function skillDirs(texts: readonly string[]): Map<string, string> {
  const dirs = new Map<string, string>()
  for (const text of texts) {
    for (const [, dir = ''] of text.matchAll(/^Base directory for this skill: (.+)$/gm)) dirs.set(dir.split('/').pop() ?? '', dir)
  }
  return dirs
}

// A skill folder's source by where it sits: the config dir's `skills/` or
// `commands/` is `user`, any other `.claude/skills/` or `.claude/commands/`
// `project`; elsewhere (a plugin's cache) it tells nothing.
export function dirSource(dir: string | undefined, configDir: string): 'user' | 'project' | undefined {
  if (!dir) return undefined
  if (dir.startsWith(`${configDir}/skills/`) || dir.startsWith(`${configDir}/commands/`)) return 'user'
  return /\/\.claude\/(skills|commands)\//.test(dir) ? 'project' : undefined
}

// The skills and commands that a load can name; a built-in command is no skill.
const namesIn = ({ listed = [], commands }: Catalog) => [
  ...listed.map(({ name }) => name),
  ...commands.filter(({ source }) => source !== 'builtin').map(({ name }) => name),
]

// The full name of a skill that Claude called by `given`: `/review` and
// `review` are `kit:review` when only that skill has the name.
export function fullName(given: string, catalog: Catalog): string {
  const name = given.trim().replace(/^\//, '')
  const names = [...new Set(namesIn(catalog))]
  if (names.includes(name)) return name
  const [only, ...others] = names.filter((known) => known.endsWith(`:${name}`))
  return only !== undefined && !others.length ? only : name
}

// A load as the list takes it: `loading` until its call ends.
export type SkillLoad = Omit<SkillUse, 'state'> & { state: SkillUse['state'] | 'loading' }

// The list with `load`. A second load of a skill neither adds nor moves a row. A
// load in progress shows first, then a good load, then a failed one. The agent
// stays only while no load that did not fail came from the main conversation.
export function addLoad<Load extends SkillLoad>(rows: readonly Load[], load: Load): readonly Load[] {
  const held = rows.find(({ name }) => name === load.name)
  if (!held) return [...rows, load]
  if (load.state === 'failed') return rows
  const { agent: heldAgent, ...rest } = held.state === 'failed' ? { ...load, at: held.at } : held
  const agent = held.state === 'failed' || load.agent !== undefined ? heldAgent : undefined
  const row = { ...rest, state: load.state, ...(agent !== undefined && { agent }) } as Load
  return rows.map((other) => (other === held ? row : other))
}

// The skills that the messages of a session show, first load first: each
// answered use of the Skill tool, and each typed `<command-name>` of the main
// conversation that names a skill (a built-in like `/context` leaves the same row).
export function skillsFrom(replayed: readonly Replayed[], catalog: Catalog): SkillUse[] {
  const typed = new Set(namesIn(catalog))
  const dirs = skillDirs(replayed.map(({ message }) => message.text))
  let rows: readonly SkillUse[] = []
  const add = (name: string, state: SkillUse['state'], agent?: string) => {
    const source = sourceOf(name, catalog, { dir: dirs.get(skillName(name)) })
    rows = addLoad(rows, { name, ...source, state, at: 0, ...(agent !== undefined && { agent }) })
  }
  for (const { message, agent } of replayed) {
    for (const { tool, input, text, result, isError } of message.toolUses) {
      // A use with no answer was in progress when the session ended.
      if (tool !== 'Skill' || typeof input.skill !== 'string' || (text ?? result) === undefined) continue
      add(fullName(input.skill, catalog), isError ? 'failed' : 'used', agent)
    }
    if (agent !== undefined) continue
    for (const [, name = ''] of message.text.matchAll(/<command-name>\/?([^<]+)<\/command-name>/g)) {
      if (typed.has(name)) add(name, 'used')
    }
  }
  return [...rows]
}

export type ListedSkill = SkillSource & { name: string; description?: string }
export type ShownSkill = ListedSkill & Pick<SkillLoad, 'state' | 'agent'>

// What the section shows: the used skills, the newest first load first, and the
// other skills A–Z, absent before Claude Code has its skill listing.
export type SkillList = { used: readonly ShownSkill[]; available?: readonly ListedSkill[] }

export function skillList(uses: readonly SkillUse[], loads: readonly SkillLoad[], catalog: Catalog | undefined): SkillList {
  const descriptions = new Map(catalog?.commands.map(({ name, description }) => [name, description.trim()]))
  const described = <Skill extends ListedSkill>(skill: Skill): Skill => {
    const description = descriptions.get(skill.name)
    return description ? { ...skill, description } : skill
  }
  const used = loads
    .reduce<readonly SkillLoad[]>(addLoad, uses)
    .toSorted((a, b) => a.at - b.at)
    .toReversed()
    .map(({ at: _, ...skill }) => described(skill))
  if (!catalog?.listed) return { used }
  const names = new Set(used.map(({ name }) => name))
  const available = catalog.listed
    .filter(({ name }) => !names.has(name))
    .map(({ name }) => described({ name, ...sourceOf(name, catalog) }))
    .toSorted(
      (a, b) => skillName(a.name).localeCompare(skillName(b.name), undefined, { sensitivity: 'base' }) || a.source.localeCompare(b.source),
    )
  return { used, available }
}
