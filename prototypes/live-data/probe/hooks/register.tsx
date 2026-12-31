// Throwaway probe for ticket 524: writes one JSON line for each fact to $PROBE_LOG.
let lines = []
let path
let writing = false
let lastSnap = ''
let turnNo = 0
const files = new Map()
let tick

const cut = (value, max = 900) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return text === undefined ? undefined : text.length > max ? `${text.slice(0, max)}…(${text.length})` : text
}
const say = (kind, data = {}) => { lines.push(JSON.stringify({ t: Date.now(), kind, ...data })) }
const flush = async ($) => {
  if (writing || lines.length === 0) return
  writing = true
  try {
    path ??= await $.env.get('PROBE_LOG')
    const now = lines
    lines = []
    const old = await $.fs.read(path).catch(() => '')
    await $.fs.write(path, `${typeof old === 'string' ? old : old.text ?? ''}${now.join('\n')}\n`)
  } catch (error) { lines.push(JSON.stringify({ kind: 'flush-error', error: String(error) })) } finally { writing = false }
}
const usageOf = async ($) => {
  const usage = await $.session.usage({ breakdown: 'summary' }).catch((x) => ({ error: String(x) }))
  return { tokens: usage.context?.tokens, percent: usage.context?.percent, api: usage.context?.breakdown?.apiUsage, error: usage.error }
}
const state = async ($) => {
  const turns = await $.state.get({ plugin: 'probe', key: 'turns' })
  const late = await $.state.get({ plugin: 'probe', key: 'late' })
  const plain = await $.state.get({ plugin: 'probe', key: 'plain' })
  return { turns: turns.value, late: late.value, plain: plain.value }
}
const rows = async ($) => {
  const m = await $.session.messages()
  return { rows: m.length, uuids: new Set(m.map((x) => x.uuid)).size, toolIds: m.flatMap((x) => x.toolUses.map((u) => (u.id ?? u.tool_use_id ?? "?").slice(-5))), msgs: m.map((x) => `${x.role}:${x.text.slice(0, 24)}`) }
}
const tasks = async ($) => {
  const has = (await $.tool.list()).some((t) => t.name === 'TaskList')
  if (!has) return 'no TaskList'
  return $.tool.call({ tool: 'TaskList' }).then((r) => r.result?.tasks?.map((t) => `${t.id}:${t.subject}:${t.status}`) ?? cut(r), String)
}
const shells = async ($) => {
  for (const [file, was] of files) {
    const got = await $.fs.read(file).catch((x) => `ERR ${x}`)
    const text = typeof got === 'string' ? got : got.text ?? JSON.stringify(got)
    if (text !== was) { files.set(file, text); say('shell.file', { file, chars: text.length, tail: text.slice(-60) }) }
  }
}
const snap = async ($) => {
  await shells($)
  const messages = await $.session.messages().catch(() => [])
  const usage = await $.session.usage().catch(() => ({}))
  const data = {
    sid: (await $.session.id()).slice(0, 8), ...(await state($)), msgs: messages.length, tokens: usage.context?.tokens ?? null,
    agents: (await $.agent.list()).map((a) => `${a.id}:${a.status}`), servers: (await $.state.get({ plugin: 'engine', key: 'servers' })).value,
  }
  const text = JSON.stringify(data)
  if (text !== lastSnap) { lastSnap = text; say('snap', data) }
}

export const register = (on) => {
  on('session.start', async ($, e, next) => {
    void $.command.register({ name: 'p', description: 'probe', immediate: true }).catch(() => undefined)
    say('session.start', { sid: await $.session.id(), state: await state($), usage: await usageOf($) })
    void $.ui.open({ id: 'side', title: 'Probe', columns: 42 }).catch(() => undefined)
    tick?.cancel()
    tick = $.clock.every(500, async () => { await snap($).catch((x) => say('snap-error', { x: String(x) })); await flush($) })
    return next(e)
  })
  on('session.end', async ($, e, next) => { say('session.end', e); await flush($); return next(e) })
  on('session.load', async ($, e, next) => {
    say('session.load', { id: e.id, messages: e.messages?.length })
    const r = await next(e); say('session.load.done', { r: cut(r, 300) }); return r
  })
  on('session.compact', async ($, e, next) => {
    say('session.compact', { trigger: e.trigger, agentId: e.agentId, messages: e.messages.length, instructions: e.instructions })
    const r = await next(e); say('session.compact.done', { r: cut(r, 400) }); return r
  })
  on('session.measure', async ($, e, next) => { say('session.measure', { context: e.context, changed: e.changed }); return next(e) })
  on('session.append', async ($, e, next) => {
    say('session.append', { door: e.door, origin: e.origin?.kind, type: e.message.type, name: e.message.name, agentId: e.agentId, content: cut(e.message.content, 260) })
    return next(e)
  })
  on('state.set', async ($, e, next) => { if (e.plugin === 'probe') say('state.set', { key: e.key, value: e.value, lasts: e.lasts, origin: next.origin }); return next(e) })
  on('turn.start', async ($, e, next) => {
    say('turn.start', { agentId: e.agentId, text: cut(e.text, 80) })
    if (!e.agentId) {
      const had = (await $.state.get({ plugin: 'probe', key: 'turns' })).value ?? []
      turnNo = had.length + 1
      await $.state.set({ plugin: 'probe', key: 'turns' }, [...had, `T${turnNo}`], { lasts: 'transcript' })
      await $.state.set({ plugin: 'probe', key: 'plain' }, turnNo)
    }
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    say('turn.complete', { agentId: e.agentId, reason: e.reason, isAborted: e.isAborted, durationMs: e.durationMs, usage: e.usage })
    const r = await next(e)
    if (!e.agentId) {
      const n = turnNo
      void $.clock.after(2000, async () => {
        const had = (await $.state.get({ plugin: 'probe', key: 'late' })).value ?? []
        await $.state.set({ plugin: 'probe', key: 'late' }, [...had, `L${n}`], { lasts: 'transcript' })
        say('usage.after', { n, ...(await usageOf($)) })
      })
    }
    return r
  })
  on('turn.step', async function* ($, e, next) {
    const t0 = Date.now()
    const seen = {}
    const log = []
    let done = false
    say('step.start', { index: e.index, model: e.model, effort: e.effort, agentId: e.agentId })
    try {
      const stream = next(e)
      let r = await stream.next()
      while (!r.done) {
        const c = r.value
        const at = Date.now() - t0
        const text = c.text ?? c.thinking ?? c.json ?? c.input ?? ''
        const s = (seen[c.kind] ??= { n: 0, empty: 0, chars: 0, first: at, last: at, maxGap: 0 })
        s.n++; if (!text.length) s.empty++; s.chars += text.length; s.maxGap = Math.max(s.maxGap, at - s.last); s.last = at
        if (log.length < 40) log.push(`${at}:${c.kind}:${text.length}:${Object.keys(c).join('+')}`)
        if (c.kind === 'stop') say('stop', { c: cut(c) })
        yield c
        r = await stream.next()
      }
      done = true
      say('step.end', { ms: Date.now() - t0, stop: r.value.stopReason, usage: r.value.usage, tools: r.value.toolUses.length, answer: r.value.answer.length })
      return r.value
    } catch (error) { say('step.error', { error: String(error) }); throw error } finally { say('step.chunks', { done, ms: Date.now() - t0, seen, log }) }
  })
  on('tool.call', async ($, e, next) => {
    const t0 = Date.now()
    const id = { tool: e.tool, agentId: e.agentId, origin: next.origin?.kind }
    if (e.tool === 'TaskList' && next.origin?.kind === 'plugin') return next(e)
    say('tool.call', { ...id, e: cut(e, 300) })
    try {
      const r = await next(e)
      say('tool.result', { ...id, ms: Date.now() - t0, aborted: next.signal?.aborted, keys: Object.keys(r), deny: r.deny, isError: r.isError, result: cut(r.result, 500), text: cut(r.text, 700) })
      const out = e.tool === 'Bash' && /(\/\S+\.output)/.exec(r.text ?? '')
      if (out) files.set(out[1], '')
      return r
    } catch (error) { say('tool.throw', { ...id, ms: Date.now() - t0, aborted: next.signal?.aborted, name: error?.name, error: String(error) }); throw error }
  })
  on('skill.prompt', async ($, e, next) => {
    say('skill.prompt', { skill: e.skill, source: e.source, text: cut(e.text, 200), description: e.frontmatter?.description?.length })
    try { const r = await next(e); say('skill.prompt.done', { skill: e.skill, r: cut(r, 200) }); return r } catch (x) { say('skill.prompt.throw', { x: String(x) }); throw x }
  })
  on('command.run', async ($, e, next) => {
    if (e.command !== 'p') {
      say('command.run', { command: e.command, args: e.args })
      try { const r = await next(e); say('command.run.done', { command: e.command, r: cut(r, 300) }); return r } catch (x) { say('command.run.throw', { command: e.command, x: String(x) }); throw x }
    }
    const [what, arg] = e.args.trim().split(/\s+/)
    if (what === 'msgs') {
      const r = await $.session.messages({ agentId: arg }).then((m) => Array.isArray(m) ? ({ n: m.length, last: cut(m.at(-1), 200), rows: m.map((x) => `${x.role}:${x.text.slice(0, 20)}:${x.toolUses.length}:${x.toolResults?.length ?? 0}`) }) : ({ notRows: m }), (x) => ({ error: String(x) }))
      say('msgs', { arg, r })
    } else if (what === 'cmds') {
      const list = await $.command.list()
      say('cmds', { list: list.filter((c) => /skill|commit|review|simplify/.test(c.name)).map((c) => ({ name: c.name, source: c.source, n: c.description.length, tail: c.description.slice(-60) })) })
      const u = await $.session.usage({ breakdown: 'summary' })
      say('skills', { s: cut(u.context.breakdown?.skills, 3000) })
    } else if (what === 'motion') {
      say('motion', { key: await $.settings.read({ key: 'prefersReducedMotion' }) ?? null })
    } else {
      say('mark', { label: e.args, ...(await state($)), ...(await usageOf($)), tasks: await tasks($), ...(await rows($)) })
    }
    await flush($)
    return {}
  })
  const classic = (name, e) => {
    const { transcript_path, cwd, session_id, ...rest } = e
    if (rest.tool_name !== 'TaskList') say(`classic.${name}`, { e: cut(rest, 700) })
  }
  on('classic.PostToolUse', async ($, e, next) => { classic('PostToolUse', e); return next(e) })
  on('classic.PostToolUseFailure', async ($, e, next) => { classic('PostToolUseFailure', e); return next(e) })
  on('classic.PermissionDenied', async ($, e, next) => { classic('PermissionDenied', e); return next(e) })
  on('classic.StopFailure', async ($, e, next) => { classic('StopFailure', e); return next(e) })
  on('classic.PreCompact', async ($, e, next) => { classic('PreCompact', e); return next(e) })
  on('classic.PostCompact', async ($, e, next) => { classic('PostCompact', e); return next(e) })
  on('classic.SessionStart', async ($, e, next) => { classic('SessionStart', e); return next(e) })
  on('classic.SubagentStop', async ($, e, next) => { classic('SubagentStop', e); return next(e) })
  on('classic.Stop', async ($, e, next) => { classic('Stop', e); return next(e) })

  on('ui.message', { requestId: 'side' }, async ($, e, next) => { say('client', { data: e.data ?? e.message ?? cut(e) }); return next(e) })
  on('ui.render', { component: 'Pane', requestId: 'side' }, async ($, e) => {
    const { Box, Client } = $.ui.resolve(e)
    return <Box flexDirection="column"><Client key="motion" module="./motion.tsx" width={38} props={{}} /></Box>
  })
}
