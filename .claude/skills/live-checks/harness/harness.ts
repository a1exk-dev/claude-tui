// Drives Claude Code in a bare pty and reads the screen back. HARNESS.md is the operator's page.
//
//   node harness.ts seed  <scenario> [--settings JSON] [--claude-json JSON] [--trust DIR] [--mcp]
//   node harness.ts once  <configDir> <cols> <rows> <steps-file> [options] [-- <claude args>]
//   node harness.ts serve <configDir> <cols> <rows> <fifo> <out>  [options] [-- <claude args>]
//   node harness.ts send  <fifo> <out> <settle-seconds>            (steps on stdin)
//   node harness.ts teardown <scenario dir> [--keep]
//
// Options: --cwd DIR.
import { Buffer } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import { appendFileSync, closeSync, constants, existsSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import headless from '@xterm/headless'
import { spawn } from 'node-pty'
import { removeConfigDir, repoRoot, seedConfigDir } from './config.ts'
import { runStep, type Session } from './steps.ts'

interface LaunchOptions {
  configDir: string
  cols: number
  rows: number
  cwd: string
  claudeArgs: string[]
}

/** The parent's own session must not leak in: a CLAUDE_* or TMUX_* variable would point the child elsewhere. */
const childEnv = (options: LaunchOptions): Record<string, string> => {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined || key.startsWith('CLAUDE') || key.startsWith('TMUX')) continue
    env[key] = value
  }
  return {
    ...env,
    CLAUDE_CONFIG_DIR: options.configDir,
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    LINES: String(options.rows),
    COLUMNS: String(options.cols),
  }
}

/** One engine boot: the pty, the screen it paints, and the steps' view of both. */
const launch = (options: LaunchOptions): Session => {
  const term = new headless.Terminal({ cols: options.cols, rows: options.rows, allowProposedApi: true })
  const pty = spawn(process.env.SPIKE_BIN ?? join(repoRoot, 'node_modules', '.bin', 'claude'), [...(process.env.SPIKE_DIRS ?? join(repoRoot, 'ctui')).split(':').flatMap((dir) => ['--plugin-dir', dir]), ...options.claudeArgs], {
    name: 'xterm-256color',
    cols: options.cols,
    rows: options.rows,
    cwd: options.cwd,
    env: childEnv(options),
  })
  // The screen is only as current as the last parsed write, so every step settles on it before it reads.
  let parsed: Promise<void> = Promise.resolve()
  pty.onData((data) => {
    parsed = new Promise<void>((resolve) => term.write(data, resolve))
  })
  return {
    term,
    configDir: options.configDir,
    write: (data) => pty.write(data),
    resize: (cols, rows) => {
      term.resize(cols, rows)
      pty.resize(cols, rows)
    },
    pump: async (seconds) => {
      await delay(seconds * 1000)
      await parsed
    },
    quit: () => pty.kill(),
  }
}

const steps = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))

/** Every step's own echo, then its lines: the operator reads one stream, whichever driver produced it. */
const report = async (session: Session, line: string, write: (text: string) => void) => {
  write(`\n$ ${line}\n`)
  try {
    for (const out of await runStep(session, line)) write(`${out}\n`)
  } catch (error) {
    write(`!! ${error instanceof Error ? error.message : String(error)}\n`)
  }
  write('--- ok\n')
}

const once = async (options: LaunchOptions, stepsFile: string) => {
  const session = launch(options)
  for (const line of steps(readFileSync(stepsFile, 'utf8'))) {
    await report(session, line, (text) => process.stdout.write(text))
    if (line === 'quit') return
  }
  session.quit()
}

/**
 * Interactive: steps arrive on a fifo, output lands in a file. Non-blocking reads keep the loop pumping the
 * child's output between steps, so the screen is current when a step the operator just chose arrives.
 */
const serve = async (options: LaunchOptions, fifo: string, out: string) => {
  if (!existsSync(fifo)) spawnSync('mkfifo', [fifo])
  const session = launch(options)
  const write = (text: string) => appendFileSync(out, text)
  const fd = openSync(fifo, constants.O_RDONLY | constants.O_NONBLOCK)
  let pending = ''
  for (;;) {
    await session.pump(0.3)
    const chunk = Buffer.alloc(4096)
    let read = 0
    try {
      read = readSync(fd, chunk, 0, chunk.length, null)
    } catch {
      read = 0
    }
    pending += chunk.subarray(0, read).toString()
    let newline = pending.indexOf('\n')
    for (; newline >= 0; newline = pending.indexOf('\n')) {
      const line = pending.slice(0, newline).trim()
      pending = pending.slice(newline + 1)
      if (!line) continue
      await report(session, line, write)
      if (line === 'quit') {
        closeSync(fd)
        return
      }
    }
  }
}

/** The operator's half of a fifo session: steps on stdin, and the output the session appended in reply. */
const send = async (fifo: string, out: string, settle: number) => {
  const before = existsSync(out) ? statSync(out).size : 0
  appendFileSync(fifo, readFileSync(0, 'utf8'))
  await delay(settle * 1000)
  const handle = openSync(out, 'r')
  const size = statSync(out).size
  const chunk = Buffer.alloc(Math.max(size - before, 0))
  readSync(handle, chunk, 0, chunk.length, before)
  closeSync(handle)
  process.stdout.write(chunk.toString())
}

/** A process's command line, or '' once it is gone. */
const commandOf = (pid: number): string => spawnSync('ps', ['-ww', '-o', 'args=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim()

/**
 * Ends a scenario: stops its `serve` if one still runs, then deletes its config dir. Reads both from the
 * `pid` and `cfg` files in the scenario dir, so the call holds no `rm` of a substitution, which no grant covers.
 */
const teardown = async (dir: string, keep: boolean) => {
  const configDir = readFileSync(join(dir, 'cfg'), 'utf8').trim()
  const pidFile = join(dir, 'pid')
  const pid = existsSync(pidFile) ? Number(readFileSync(pidFile, 'utf8')) : 0
  // The config dir in the command line proves the pid is still this scenario's serve, not a reused number.
  const running = () => pid > 0 && commandOf(pid).includes(`serve ${configDir} `)
  if (running()) {
    process.kill(pid)
    for (let tries = 0; running(); tries++) {
      if (tries === 50) throw new Error(`serve ${pid} did not stop`)
      await delay(100)
    }
    process.stdout.write(`stopped ${pid}\n`)
  }
  if (keep) {
    process.stdout.write(`kept ${configDir}\n`)
    return
  }
  removeConfigDir(configDir)
  process.stdout.write(`removed ${configDir}\n`)
}

const usage = (): never => {
  process.stderr.write(
    [
      'node harness.ts seed  <scenario> [--settings JSON] [--claude-json JSON] [--trust DIR] [--mcp]',
      'node harness.ts once  <configDir> <cols> <rows> <steps-file> [options] [-- <claude args>]',
      'node harness.ts serve <configDir> <cols> <rows> <fifo> <out>  [options] [-- <claude args>]',
      'node harness.ts send  <fifo> <out> <settle-seconds>            (steps on stdin)',
      'node harness.ts teardown <scenario dir> [--keep]',
      'options: --cwd DIR',
      '',
    ].join('\n'),
  )
  return process.exit(2)
}

const main = async () => {
  const argv = process.argv.slice(2)
  const command = argv.shift()
  const claudeArgs = argv.includes('--') ? argv.splice(argv.indexOf('--')).slice(1) : []
  /** Takes every `<name> <value>` pair out of `argv`, so what is left is the positional arguments. */
  const takeFlag = (name: string): string[] => {
    const values: string[] = []
    for (let at = argv.indexOf(name); at >= 0; at = argv.indexOf(name)) values.push(...argv.splice(at, 2).slice(1))
    return values
  }
  /** Takes a valueless flag out of `argv` and says whether it was there. */
  const takeSwitch = (name: string): boolean => {
    const at = argv.indexOf(name)
    if (at < 0) return false
    argv.splice(at, 1)
    return true
  }
  const cwd = takeFlag('--cwd').at(-1) ?? repoRoot
  const settingsFlag = takeFlag('--settings').at(-1)
  const claudeJsonFlag = takeFlag('--claude-json').at(-1)
  const trust = takeFlag('--trust')
  const mcp = takeSwitch('--mcp')
  const keep = takeSwitch('--keep')

  if (command === 'seed') {
    const [scenario] = argv
    if (!scenario) return usage()
    process.stdout.write(
      `${seedConfigDir({
        scenario,
        settings: settingsFlag ? (JSON.parse(settingsFlag) as Record<string, unknown>) : undefined,
        claudeJson: claudeJsonFlag ? (JSON.parse(claudeJsonFlag) as Record<string, unknown>) : undefined,
        trust,
        mcp,
      })}\n`,
    )
    return
  }
  if (command === 'send') {
    const [fifo, out, settle] = argv
    if (!fifo || !out) return usage()
    await send(fifo, out, Number(settle ?? 4))
    return
  }
  if (command === 'teardown') {
    const [dir] = argv
    if (!dir) return usage()
    await teardown(dir, keep)
    return
  }
  // What `once` and `serve` share: the dir to boot in and the screen size. `rest` is each one's own tail.
  const [configDir, cols, rows, ...rest] = argv
  if (!configDir || !cols || !rows) return usage()
  const options: LaunchOptions = { configDir, cols: Number(cols), rows: Number(rows), cwd, claudeArgs }
  if (command === 'once') {
    const [stepsFile] = rest
    if (!stepsFile) return usage()
    await once(options, stepsFile)
    return
  }
  if (command === 'serve') {
    const [fifo, out] = rest
    if (!fifo || !out) return usage()
    await serve(options, fifo, out)
    return
  }
  return usage()
}

await main()
