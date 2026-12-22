// Run by `node scripts/check.ts`, or alone: `node --test scripts/`.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { topEntry } from './changelog.ts'

const older = '## 1.0.3 (2026-10-24)\n\n### Bug Fixes\n\n- old\n'
const links = '\n[1.0.4]: https://github.com/a1exk-dev/claude-tui/releases/tag/v1.0.4\n'

describe('the top entry without its heading is the release body', () => {
  const rows = [
    { name: 'above an older entry', changelog: `# Changelog\n\n## [1.0.4] - 2026-12-22\n\n### Fixed\n\n- New\n\n${older}${links}` },
    { name: 'as the only entry, above its link definition', changelog: `# Changelog\n\n## [1.0.4] - 2026-12-22\n\n### Fixed\n\n- New\n${links}` },
  ]
  for (const { name, changelog } of rows) {
    test(name, () => assert.equal(topEntry(changelog, '1.0.4'), '### Fixed\n\n- New'))
  }
})

describe('a top entry that does not name the version fails the check', () => {
  const rows = [
    { name: 'another version', changelog: `# Changelog\n\n## [1.0.3] - 2026-10-24\n\n### Fixed\n\n- Old\n`, found: '"## [1.0.3] - 2026-10-24"' },
    { name: 'the heading form of the entries up to 1.0.3', changelog: `# Changelog\n\n${older}`, found: '"## 1.0.3 (2026-10-24)"' },
    { name: 'an Unreleased section still on top', changelog: `# Changelog\n\n## Unreleased\n\n### Fixed\n\n- New\n\n${older}`, found: '"## Unreleased"' },
    { name: 'no entry', changelog: '# Changelog\n', found: 'missing' },
  ]
  for (const { name, changelog, found } of rows) {
    test(name, () => {
      assert.throws(() => topEntry(changelog, '1.0.4'), {
        message: `The top entry of ctui/CHANGELOG.md is ${found}, not "## [1.0.4] - YYYY-MM-DD": write it with the common-changelog skill on the branch`,
      })
    })
  }
})
