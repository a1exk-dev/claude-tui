// Writes this release's version into ctui/.claude-plugin/plugin.json. Run on the
// release/X.Y.Z or hotfix/<name> branch: `node scripts/prepare-release.ts`.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CHANGELOG } from './changelog.ts'
import { MANIFEST, withVersion } from './plugin-version.ts'
import { nextVersion, versionTags } from './release-version.ts'

if (import.meta.main) {
  process.chdir(join(dirname(fileURLToPath(import.meta.url)), '..'))
  try {
    const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' }).trim()
    const version = nextVersion(branch, versionTags())
    writeFileSync(MANIFEST, withVersion(readFileSync(MANIFEST, 'utf8'), version))
    console.log(`Wrote ${version} to ${MANIFEST}; now write its entry in ${CHANGELOG} with the common-changelog skill`)
  } catch (error) {
    console.error(`error: ${(error as Error).message}`)
    process.exitCode = 1
  }
}
