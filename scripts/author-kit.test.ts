// The kit for authors of External Sidebar plugins, as an author has it: a copy
// of the sample plugin, with `@a1exk-dev/ctui` as an installed package.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { claude, root } from './stage.ts'

const sample = mkdtempSync(join(tmpdir(), 'ctui-author-kit-'))
after(() => rmSync(sample, { recursive: true, force: true }))
cpSync(join(root, 'examples/acme-weather'), sample, { recursive: true })
// A copy, because the validation of Claude Code follows no link out of the plugin's folder.
for (const path of ['package.json', 'types']) cpSync(join(root, 'ctui', path), join(sample, 'node_modules/@a1exk-dev/ctui', path), { recursive: true })

test('the sample plugin passes the validation of Claude Code, which also checks its types', () => {
  const { status, stdout, stderr } = spawnSync(claude, ['plugin', 'validate', sample, '--strict'], { encoding: 'utf8' })
  assert.equal(status, 0, stdout + stderr)
})

test('the sample plugin and each code example of the author guide compile against the public types', () => {
  const guide = readFileSync(join(root, 'docs/author-guide.md'), 'utf8')
  const examples = [...guide.matchAll(/^```ts\n(.*?)^```$/gms)].map(([, code]) => code!)
  assert.ok(examples.length > 0, 'the guide has no code example')
  mkdirSync(join(sample, 'guide'))
  examples.forEach((code, index) => writeFileSync(join(sample, 'guide', `example-${index + 1}.ts`), code))
  // The options that Claude Code gives a hooks module, and its types from vendor/.
  const compilerOptions = {
    target: 'es2023',
    lib: ['es2023'],
    types: [],
    module: 'esnext',
    moduleResolution: 'bundler',
    strict: true,
    noUncheckedIndexedAccess: true,
    noEmit: true,
    skipLibCheck: true,
  }
  const include = ['guide', 'hooks', join(root, 'vendor/claude-code-types/claude-code')]
  writeFileSync(join(sample, 'tsconfig.json'), JSON.stringify({ compilerOptions, include }))
  const { status, stdout } = spawnSync(join(root, 'node_modules/.bin/tsc'), ['-p', sample], { encoding: 'utf8' })
  assert.equal(status, 0, stdout)
})
