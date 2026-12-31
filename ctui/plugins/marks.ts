import type { Role } from './colors'

/**
 * The Sidebar's shared circle vocabulary: one rounded Material Design mark per
 * state, drawn from the person's JetBrains Mono Nerd Font
 * (`docs/adr/0005-sidebar-marks-follow-opencode.md`). A mark carries its codepoint *and* its colour role together,
 * so a mark two sections draw cannot take two colours. Each section maps its
 * own states onto these marks; none of that mapping lives here.
 */
export type Mark = { glyph: string; role: Role }

/** Every static mark, by its `nf-md-` name. */
export const MARKS = {
  checkbox_marked_circle: { glyph: '\u{f0133}', role: 'success' },
  checkbox_blank_circle_outline: { glyph: '\u{f0130}', role: 'faint' },
  check_circle_outline: { glyph: '\u{f05e1}', role: 'success' },
  alert_circle: { glyph: '\u{f0028}', role: 'warning' },
  radiobox_marked: { glyph: '\u{f043e}', role: 'warning' },
  close_circle: { glyph: '\u{f0159}', role: 'error' },
  minus_circle_outline: { glyph: '\u{f0377}', role: 'faint' },
} as const satisfies Record<string, Mark>

/**
 * Every icon: it tells what a row is, not its state, so each is `muted`. The
 * skill icons are keyed by a skill's `SkillKind`.
 */
export const SKILL_ICONS = {
  user: { glyph: '\u{f0013}', role: 'muted' },
  project: { glyph: '\u{f0256}', role: 'muted' },
  'built-in': { glyph: '\u{f01a7}', role: 'muted' },
  mcp: { glyph: '\u{f1425}', role: 'muted' },
  plugin: { glyph: '\u{f0a66}', role: 'muted' },
  synced: { glyph: '\u{f0163}', role: 'muted' },
  other: { glyph: '\u{f1a27}', role: 'muted' },
} as const satisfies Record<string, Mark>

/** The icons of the groups in Agents & shells, by the kind of their work. */
export const WORK_ICONS = {
  agent: { glyph: '\u{f06a9}', role: 'muted' },
  shell: { glyph: '\u{f018d}', role: 'muted' },
  workflow: { glyph: '\u{f04aa}', role: 'muted' },
} as const satisfies Record<string, Mark>

/**
 * The sweep of a row in progress, nf-md-circle_slice_1 to 8 (a circle filling up),
 * one frame every `ms`, and the `still` mark that replaces it with the
 * reduced-motion setting: part-filled, the shape no other state uses, so it
 * still reads as in progress. Motion is the one exception to "one glyph, one
 * colour": the sweep takes its row's own role, so it carries none here.
 */
export const SWEEP = {
  frames: Array.from({ length: 8 }, (_, i) => String.fromCodePoint(0xf0a9e + i)),
  still: '\u{f0aa3}',
  ms: 100,
}

/**
 * The role of each sweep that names none. A row of `mcp` names the role of its
 * server's state, so its color still tells that state.
 */
export const SWEEP_ROLE: Role = 'warning'
