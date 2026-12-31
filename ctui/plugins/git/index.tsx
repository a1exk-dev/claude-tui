import type { RenderNode } from 'claude-code'

import type { SidebarPlugin } from '../plugin'
import { breakName, breakPath } from './break-text'

// The Devicons glyphs leading the git rows (#132), from the person's Nerd Font.
const BRANCH = '\ue725' // dev-git_branch
const WORKTREE = '\u{f0645}' // nf-md-file_tree, in the branch's place in a linked worktree
const CHANGESET = '\ue702' // dev-git
const LINES = '\ue728' // dev-git_compare

// The Sidebar header: path; in a repo a blank row, then branch, ahead/behind
// and file-status counts, lines changed, each led by its glyph. The path and
// the branch take up to 2 rows each.
const plugin: SidebarPlugin = {
  id: 'git',
  title: 'Git',
  slot: 'header',
  needs: ['git'],
  view: ({ git }, { Box, Text }, _cfg, width, c) => {
    if (!git) return []
    const rows: RenderNode[] = breakPath(git.path, width).map((text) => (
      <Text bold color={c.main} wrap="truncate-end">
        {text}
      </Text>
    ))
    const repo = git.repo
    if (!repo) return rows
    // A glyph in muted and a space: glyphs in column 0, text in column 2.
    const lead = (glyph: string) => [<Text color={c.muted}>{glyph}</Text>, ' ']
    const branch = breakName(repo.branch, width - 2).map((text, index) => (
      <Text color={c.main} wrap="truncate-end">
        {index ? '  ' : lead(repo.worktree ? WORKTREE : BRANCH)}
        {text}
      </Text>
    ))
    rows.push('')
    if (repo.detached) {
      rows.push(
        <Box width={width} justifyContent="space-between">
          {branch}
          <Text color={c.warning}>detached</Text>
        </Box>,
      )
    } else rows.push(...branch)
    const counts = [
      ...(repo.ahead === undefined
        ? []
        : [
            { text: `↑${repo.ahead}`, color: c.main },
            { text: `↓${repo.behind}`, color: c.main },
          ]),
      ...(repo.staged ? [{ text: `+${repo.staged}`, color: c.success }] : []),
      ...(repo.modified ? [{ text: `!${repo.modified}`, color: c.warning }] : []),
      ...(repo.untracked ? [{ text: `?${repo.untracked}`, color: c.muted }] : []),
      ...(repo.stashes ? [{ text: `≡${repo.stashes}`, color: c.accent }] : []),
    ]
    if (counts.length) {
      const gap = 2 + counts.map(({ text }) => text).join('  ').length > width ? ' ' : '  '
      rows.push(
        <Text>
          {lead(CHANGESET)}
          {counts.flatMap(({ text, color }, i) => [...(i ? [gap] : []), <Text color={color}>{text}</Text>])}
        </Text>,
      )
    }
    if (repo.added || repo.removed) {
      rows.push(
        <Text>
          {lead(LINES)}
          <Text color={c.success}>+{repo.added}</Text> <Text color={c.error}>-{repo.removed}</Text>{' '}
          <Text color={c.muted}>lines changed</Text>
        </Text>,
      )
    }
    return rows
  },
}

export default plugin
