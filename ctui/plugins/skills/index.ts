import { type ListedSkill, type ShownSkill, skillName } from '../../hooks/skills'
import type { SkillKind } from '../../types'
import { SKILL_ICONS } from '../marks'
import type { DataPlugin } from '../plugin'
import type { CtuiMark, CtuiRow, CtuiTallyItem, CtuiText } from '../section'

const KINDS = Object.keys(SKILL_ICONS) as SkillKind[]

const iconOf = (kind: SkillKind): CtuiMark => ({ glyph: SKILL_ICONS[kind].glyph, color: SKILL_ICONS[kind].role })

const MARKS: Record<Exclude<ShownSkill['state'], 'used'>, CtuiMark> = { loading: 'in-progress', failed: 'failed' }

const detailOf = ({ state, agent, source }: ShownSkill): CtuiText => {
  if (state === 'failed') return { text: 'failed', color: 'error' }
  return agent === undefined ? source : `@${agent}`
}

// A skill with a description shows it after a click.
const textOf = ({ description }: ListedSkill) => (description === undefined ? {} : { text: description })

const usedRow = (skill: ShownSkill): CtuiRow => ({
  id: skill.name,
  mark: skill.state === 'used' ? iconOf(skill.kind) : MARKS[skill.state],
  name: skillName(skill.name),
  detail: detailOf(skill),
  ...textOf(skill),
})

const availableRow = (skill: ListedSkill): CtuiRow => ({
  id: skill.name,
  mark: iconOf(skill.kind),
  name: { text: skillName(skill.name), color: 'muted' },
  detail: skill.source,
  ...textOf(skill),
})

// The skills the session loaded, then the ones it can load. A mark moves only
// while a skill loads: no event tells when the work with it ends (MEMORY.md "no-skill-for-a-call").
const plugin: DataPlugin = {
  id: 'skills',
  title: 'Skills',
  slot: 'section',
  needs: ['skills'],
  section: ({ skills }, { rowLimit }) => {
    const { used, available } = skills ?? { used: [] }
    const inState = (state: ShownSkill['state']) => used.filter((skill) => skill.state === state)
    // A skill that loads, or that failed, does not count for its source.
    const states: CtuiTallyItem[] = [
      { mark: MARKS.loading, count: inState('loading').length },
      { mark: MARKS.failed, count: inState('failed').length },
    ]
    const good = inState('used')
    const kinds = KINDS.map((kind) => ({ mark: iconOf(kind), count: good.filter((skill) => skill.kind === kind).length }))
    return {
      body: [
        used.length
          ? { type: 'list', id: 'used', rows: used.map(usedRow), ...(rowLimit !== undefined && { limit: rowLimit }) }
          : { type: 'text', text: 'no skills used yet' },
        {
          type: 'closed-list',
          id: 'available',
          text: `${available?.length ?? 0} more available`,
          rows: (available ?? []).map(availableRow),
          limit: 'all',
        },
      ],
      count: available ? `${used.length}/${used.length + available.length}` : `${used.length}`,
      summary: {
        type: 'tally',
        items: [...states, ...kinds],
        short: [...states, { mark: iconOf('other'), count: good.length }],
      },
    }
  },
}

export default plugin
