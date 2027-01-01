import { formatDollars, formatReset, formatUsd, level } from '../../hooks/format'
import type { CostChoice } from '../../hooks/config'
import { showsCost } from '../../hooks/month'
import { MONTHLY_DEFAULT } from '../../hooks/monthly-default'
import type { Usage } from '../../types'
import type { DataPlugin, SidebarData } from '../plugin'
import type { CtuiBlock, CtuiPercentage, CtuiValue } from '../section'

// The cost row opens the section: the cost against `limits_cost_monthly`, the
// way each rate-limit window after it shows its use. Each row is the label,
// the bar and the percent, then a muted line under them: the cost of the
// limit, or when the window resets.
const WINDOWS: Record<string, { label: string; short: string }> = {
  five_hour: { label: '5h', short: '5h' },
  seven_day: { label: 'week', short: 'wk' },
  spend_limit: { label: 'spend', short: 'spend' },
}
const order = (kind: string) => {
  const index = Object.keys(WINDOWS).indexOf(kind)
  return index < 0 ? Infinity : index
}
const sorted = (usage: Usage) => [...usage.rateLimits].sort((a, b) => order(a.kind) - order(b.kind))

// The month's cost the row shows: the ended sessions' total plus the live
// session's. Undefined, the row is hidden: until the first scan, and where
// `auto` hides it on a plan.
const cost = ({ usage, monthCost }: SidebarData, choice: CostChoice | undefined) =>
  monthCost !== undefined && showsCost(usage, choice) ? monthCost + (usage?.cost?.usd ?? 0) : undefined

// One limit: its bar and percent, then the row under them. With no `percent`,
// the bar stays empty and the percent column blank.
const meter = (label: string, percent: number | undefined, under: string | undefined): CtuiBlock => {
  // The bar and the percent take the level of the number shown.
  const value = Math.round(percent ?? 0)
  return {
    type: 'bar',
    label,
    parts: [{ glyph: '█', color: level(value), value: percent ?? 0 }],
    limit: 100,
    ...(percent !== undefined && { percentage: { type: 'percentage', value } }),
    ...(under && { under }),
  }
}

const plugin: DataPlugin = {
  id: 'limits',
  title: 'Limits',
  slot: 'section',
  needs: ['usage', 'now', 'monthCost'],
  section: (data, cfg) => {
    const { usage, now } = data
    if (!usage) return { body: [] }
    const usd = cost(data, cfg.cost)
    // Unreachable: readConfig always sets the limit.
    const limit = cfg.monthly ?? MONTHLY_DEFAULT
    const windows = sorted(usage)
    const rows = [
      ...(usd === undefined
        ? []
        : [limit > 0 ? meter('cost', (usd / limit) * 100, `${formatUsd(usd)} of ${limit}$`) : meter('cost', undefined, formatUsd(usd))]),
      ...windows.map(({ kind, percentUsed, resetsAt }) =>
        meter(WINDOWS[kind]?.label ?? kind, percentUsed, resetsAt && now !== undefined ? formatReset(resetsAt, now) : undefined),
      ),
    ]
    // Folded, the cost in whole dollars, then each window's percent.
    const summary: CtuiValue[] = [
      ...(usd === undefined ? [] : [formatDollars(usd)]),
      ...windows.map(({ kind, percentUsed }): CtuiPercentage => ({
        type: 'percentage',
        value: Math.round(percentUsed),
        prefix: `${WINDOWS[kind]?.short ?? kind} `,
      })),
    ]
    return { body: rows.length ? rows : [{ type: 'text', text: 'no limits reported' }], summary }
  },
}

export default plugin
