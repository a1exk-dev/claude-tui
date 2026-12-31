// Run by `node scripts/check.ts`, or alone: `node --test scripts/`.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { devNull, tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

// The person's own git settings, such as signed tags or a tag order, must not reach the scratch repos.
process.env.GIT_CONFIG_GLOBAL = devNull

const script = fileURLToPath(new URL('release.ts', import.meta.url))

// Stands in for GitHub: it makes the requested tag in the scratch repo, refuses a tag
// that exists, and logs each tag it made and the release's notes. The command in GH_FAILS fails.
const fakeGh = `#!/usr/bin/env node
const { execFileSync } = require('node:child_process')
const { appendFileSync, readFileSync } = require('node:fs')
const args = process.argv.slice(2)
const field = (name) => args.find((arg) => arg.startsWith(name + '='))?.slice(name.length + 1)
const release = args[0] === 'release' && args[1] === 'create'
if (args[0] === process.env.GH_FAILS) process.exit(1)
if (!release && !(args[0] === 'api' && args[1].endsWith('/git/refs'))) throw new Error('unexpected gh ' + args.join(' '))
const tag = release ? args[2] : field('ref').replace('refs/tags/', '')
execFileSync('git', ['tag', tag, release ? args[args.indexOf('--target') + 1] : field('sha')], { stdio: 'inherit' })
appendFileSync('made', tag + '\\n')
if (release) appendFileSync('notes', readFileSync(0, 'utf8'))
`

// A repo whose main has a merge commit of version 1.0.1 above v1.0.0, and a later commit.
function scratchRepo(t: { after: (fn: () => void) => void }) {
  const dir = mkdtempSync(join(tmpdir(), 'ctui-release-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: dir, encoding: 'utf8' }).trim()
  git('init', '--quiet')
  git('commit', '--quiet', '--allow-empty', '-m', 'old')
  git('tag', 'v1.0.0')
  git('commit', '--quiet', '--allow-empty', '-m', 'merge')
  const mergeSha = git('rev-parse', 'HEAD')
  git('commit', '--quiet', '--allow-empty', '-m', 'later')
  mkdirSync(join(dir, 'ctui/.claude-plugin'), { recursive: true })
  writeFileSync(join(dir, 'ctui/CHANGELOG.md'), '# Changelog\n\n## [1.0.1] - 2026-12-31\n\n### Fixed\n\n- New\n')
  writeFileSync(join(dir, 'ctui/.claude-plugin/plugin.json'), '{ "name": "ctui", "version": "1.0.1" }')
  mkdirSync(join(dir, 'bin'))
  writeFileSync(join(dir, 'bin/gh'), fakeGh, { mode: 0o755 })
  writeFileSync(join(dir, 'made'), '')
  const release = (headRef: string, ghFails = '') =>
    spawnSync(process.execPath, [script], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${join(dir, 'bin')}${delimiter}${process.env.PATH}`, HEAD_REF: headRef, MERGE_SHA: mergeSha, GITHUB_OUTPUT: join(dir, 'output'), GH_FAILS: ghFails },
    })
  const read = (file: string) => readFileSync(join(dir, file), 'utf8')
  return { git, mergeSha, release, read }
}

const branches = ['release/1.0.1', 'hotfix/footer']

describe('one version gives the two tags on the merge commit', () => {
  for (const branch of branches) {
    test(branch, (t) => {
      const { git, mergeSha, release, read } = scratchRepo(t)
      const { status, stdout, stderr } = release(branch)
      assert.equal(status, 0, stdout + stderr)
      assert.equal(git('tag', '--points-at', mergeSha), 'ctui--v1.0.1\nv1.0.1')
      assert.equal(read('notes'), '### Fixed\n\n- New')
      assert.equal(read('output'), 'version=1.0.1\n')
    })
  }
})

describe('a second run after a partial failure makes only the missing tag', () => {
  for (const branch of branches) {
    test(branch, (t) => {
      const { git, mergeSha, release, read } = scratchRepo(t)
      assert.equal(release(branch, 'api').status, 1)
      assert.equal(read('made'), 'v1.0.1\n')
      const { status, stdout, stderr } = release(branch)
      assert.equal(status, 0, stdout + stderr)
      assert.equal(read('made'), 'v1.0.1\nctui--v1.0.1\n')
      assert.equal(git('tag', '--points-at', mergeSha), 'ctui--v1.0.1\nv1.0.1')
      assert.equal(read('output'), 'version=1.0.1\nversion=1.0.1\n')
    })
  }
})
