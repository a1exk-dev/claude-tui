// Tags and releases a merge into main. Run by the release job in release.yml. Safe to
// re-run after a partial failure: it makes only what the merge commit still lacks.
import { appendFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { checkedRelease, tagsOn, versionTagsBefore } from './release-version.ts'

if (import.meta.main) {
  const headRef = process.env.HEAD_REF ?? ''
  const mergeSha = process.env.MERGE_SHA ?? ''
  try {
    // The source-branch check passed this entry and plugin.json's version; check again so a mismatch tags nothing.
    const { version, notes } = checkedRelease(headRef, versionTagsBefore(mergeSha))
    // The back-merge job reads the version from this job output. Write it
    // first, so a failed write leaves no tag behind.
    appendFileSync(process.env.GITHUB_OUTPUT ?? '', `version=${version}\n`)
    const made = tagsOn(mergeSha)
    // This one call makes the v tag and its release.
    if (!made.includes(`v${version}`)) {
      execFileSync('gh', ['release', 'create', `v${version}`, '--target', mergeSha, '--notes-file', '-'], { input: notes, stdio: ['pipe', 'inherit', 'inherit'] })
    }
    // Claude Code looks for an earlier version that fits among the <plugin>--v<version> tags only.
    if (!made.includes(`ctui--v${version}`)) {
      execFileSync('gh', ['api', 'repos/{owner}/{repo}/git/refs', '-f', `ref=refs/tags/ctui--v${version}`, '-f', `sha=${mergeSha}`], { stdio: 'inherit' })
    }
  } catch (error) {
    console.log(`::error::${(error as Error).message}`)
    process.exitCode = 1
  }
}
