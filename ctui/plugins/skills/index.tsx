import { skillName, sortedSkills } from '../../hooks/skills'
import type { SkillRow } from '../../types'
import { lead, SKILL_ICONS, tally } from '../marks'
import type { SidebarPlugin } from '../plugin'

type Source = keyof typeof SKILL_ICONS
const SOURCES = Object.keys(SKILL_ICONS) as Source[]

// The icon a row's source has. A plugin's skill names its plugin as the source,
// and is told by its `plugin:` prefix.
const sourceOf = ({ name, source }: SkillRow): Source =>
  SOURCES.find((known) => known === source) ?? (skillName(name) === name ? 'other' : 'plugin')

// The skills the chat has invoked, one row per skill: the icon of its source
// (`plugins/marks.tsx`), then its name in main, truncating, and its source
// muted at the right, never truncating.
//
// Skills draws no motion: it is a
// cumulative session log — a row is added on first use, one per name and
// source, and never leaves — so it has no present tense for motion to attach
// to. The engine's half of that, and why no later reader should add a sweep
// back, is MEMORY.md "no-skill-for-a-call".
const plugin: SidebarPlugin = {
  id: 'skills',
  title: 'Skills',
  slot: 'section',
  needs: ['skills'],
  list: true,
  view: ({ skills = [] }, { Box, Text }, _cfg, _width, c) =>
    skills.length
      ? sortedSkills(skills).map((row) => (
          <Box flexGrow={1} justifyContent="space-between" columnGap={1}>
            <Text color={c.main} wrap="truncate-end">
              {lead(Text, SKILL_ICONS[sourceOf(row)], c)}
              <Text color={c.main}>{skillName(row.name)}</Text>
            </Text>
            <Box flexShrink={0}>
              <Text color={c.muted}>{row.source}</Text>
            </Box>
          </Box>
        ))
      : [<Text color={c.faint}>no skills used yet</Text>],
  count: ({ skills = [] }) => String(skills.length),
  // Folded, the count for each source's icon. With no rows there is no term to
  // draw, and the count stands bare at 0.
  summary: ({ skills = [] }, _ui, _cfg, _width, c) =>
    tally(
      SOURCES.map((source) => ({ mark: SKILL_ICONS[source], count: skills.filter((row) => sourceOf(row) === source).length })),
      c,
    ) ?? String(skills.length),
}

export default plugin
