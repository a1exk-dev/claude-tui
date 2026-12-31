import type { RenderNode } from 'claude-code'

import type { TallyTerm } from '../hooks/foldrow'
import type { Colors, Role } from './colors'
import type { SidebarUi } from './plugin'

// The Sidebar's shared circle vocabulary: one rounded Material Design mark per
// state, drawn from the person's JetBrains Mono Nerd Font
// (`docs/adr/0005-sidebar-marks-follow-opencode.md`). A mark carries its codepoint *and* its colour role together,
// so a mark two sections draw cannot take two colours. Each section maps its
// own states onto these marks; none of that mapping lives here.
export type Mark = { glyph: string; role: Role }

// Every static mark, by its `nf-md-` name.
export const MARKS = {
  checkbox_marked_circle: { glyph: '\u{f0133}', role: 'success' },
  checkbox_blank_circle_outline: { glyph: '\u{f0130}', role: 'faint' },
  check_circle_outline: { glyph: '\u{f05e1}', role: 'success' },
  alert_circle: { glyph: '\u{f0028}', role: 'warning' },
  radiobox_marked: { glyph: '\u{f043e}', role: 'warning' },
  close_circle: { glyph: '\u{f0159}', role: 'error' },
  minus_circle_outline: { glyph: '\u{f0377}', role: 'faint' },
} as const satisfies Record<string, Mark>

// Every icon: it tells what a row is, not its state, so each is `muted`. The
// skill icons are keyed by a skill's `SkillKind`.
export const SKILL_ICONS = {
  user: { glyph: '\u{f0013}', role: 'muted' },
  project: { glyph: '\u{f0256}', role: 'muted' },
  'built-in': { glyph: '\u{f01a7}', role: 'muted' },
  mcp: { glyph: '\u{f1425}', role: 'muted' },
  plugin: { glyph: '\u{f0a66}', role: 'muted' },
  synced: { glyph: '\u{f0163}', role: 'muted' },
  other: { glyph: '\u{f1a27}', role: 'muted' },
} as const satisfies Record<string, Mark>

// The icons of the groups in Agents & shells, by the kind of their work.
export const WORK_ICONS = {
  agent: { glyph: '\u{f06a9}', role: 'muted' },
  shell: { glyph: '\u{f018d}', role: 'muted' },
  workflow: { glyph: '\u{f04aa}', role: 'muted' },
} as const satisfies Record<string, Mark>

// The working row's sweep, nf-md-circle_slice_1 to 8 (a circle filling up),
// one frame every `ms`, and the `still` mark that replaces it with the
// reduced-motion setting: part-filled, the shape no other state uses, so it
// still reads as in progress. Motion is the one exception to "one glyph, one
// colour": the sweep takes its row's own role, so it carries none here.
export const SWEEP = {
  frames: Array.from({ length: 8 }, (_, i) => String.fromCodePoint(0xf0a9e + i)),
  still: '\u{f0aa3}',
  ms: 100,
}

// The role `todo` and `agents` sweep in: a Todo item in progress and a running
// task are not state machines with colours of their own, so both turn in
// `warning`. `mcp` hands `sweeping` its row's own connection role instead.
export const SWEEP_ROLE: Role = 'warning'

// Two spaces follow every row glyph: the engine counts the glyph as one cell,
// the terminal draws it two cells wide, so the first space takes the overflow
// and the second shows as the gap (MEMORY.md "A Nerd Font icon takes two
// spaces after it").
export const GAP = '  '

// A row's lead: its mark in the mark's role, then the gap. The caller's `Text`
// follows with the row's own text.
export const lead = (Text: SidebarUi['Text'], { glyph, role }: Mark, c: Colors): RenderNode[] => [
  <Text color={c[role]}>{glyph}</Text>,
  GAP,
]

// `lead`'s motion counterpart: a working row's sweep and the gap leading its
// label. The sweep turns on its own surface, outside the focus ring, so it
// stays a `Client` while the Pane is focused; it draws the glyph's cell, and
// the gap after it leads the text exactly as `lead` writes it. `key` is the
// row's own, so a row keeps its frame clock across redraws. `role` is the
// row's own: shape says in progress, colour keeps saying which state the row
// is in (`docs/adr/0005-sidebar-marks-follow-opencode.md`).
export const sweeping = (
  { Box, Text, sweep }: SidebarUi,
  key: string,
  label: string,
  c: Colors,
  role: Role,
): RenderNode[] => [
  <Box width={1} flexShrink={0}>
    {sweep(key, { ...SWEEP, color: c[role] })}
  </Box>,
  <Text color={c.main} wrap="truncate-end">
    {GAP}
    {label}
  </Text>,
]

// One term of a folded title's tally: a mark, or the sweep in the role it is
// given, and how many rows are in that state.
export type Term = { mark: Mark | { sweep: Role }; count: number }

// The work in progress of a folded title. It stands for all the section's rows,
// so it is `warning` in every section, whatever the rows' own roles.
export const IN_PROGRESS: Term['mark'] = { sweep: SWEEP_ROLE }

// A folded title's tally as plain data, which `foldrow.tsx` draws and moves:
// each term in its mark's own role, terms with no rows left out. Nothing to
// tally is undefined, and the section says what it says when empty.
export const tally = (terms: readonly Term[], c: Colors): TallyTerm[] | undefined => {
  const drawn = terms.filter((term) => term.count > 0)
  if (!drawn.length) return undefined
  return drawn.map(({ mark, count }) =>
    'sweep' in mark ? { ...SWEEP, color: c[mark.sweep], count } : { glyph: mark.glyph, color: c[mark.role], count },
  )
}
