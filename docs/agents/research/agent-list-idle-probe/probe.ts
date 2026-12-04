import type { EngineInterface, Register } from 'claude-code'

let file = ''
let last = ''
let tick: { cancel(): void } | undefined

async function log($: EngineInterface, kind: string, data: unknown) {
  const line = JSON.stringify({ t: new Date(await $.clock.now()).toISOString().slice(11, 19), sid: await $.session.id(), kind, data })
  if (!file) file = (await $.env.get('PROBE_LOG')) ?? '/tmp/claude-1000/s/489492524809/scratchpad/logs/probe.jsonl'
  await $.process.run(['sh', '-c', 'cat >> "$0"', file], { stdin: line + '\n' })
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await log($, 'session.start', { reason: (e as any).reason, source: (e as any).source })
    last = ''
    tick?.cancel()
    tick = $.clock.every(1000, () => {
      void (async () => {
        const list = (await $.agent.list()).map((a: any) => ({ id: a.id, status: a.status, name: a.name, type: a.type }))
        const s = (await $.session.id()) + JSON.stringify(list)
        if (s !== last) { last = s; await log($, 'list', list) }
      })().catch((err) => log($, 'error', String(err)))
    })
    return next(e)
  })
  on('session.end', async ($, e, next) => {
    await log($, 'session.end', { reason: (e as any).reason })
    return next(e)
  })
  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    const input = e as any
    await log($, 'agent.call', { name: input.name, bg: input.run_in_background, type: input.subagent_type })
    const done: any = await next(e)
    const r = done?.result ?? {}
    await log($, 'agent.result', { isError: done?.isError, status: r.status, agentId: r.agentId, canContinueAgent: r.canContinueAgent, err: done?.isError ? JSON.stringify(done?.text ?? r).slice(0, 300) : undefined })
    return done
  })
  on('prompt.submit', { origin: { kind: 'task-notification' } }, async ($, e, next) => {
    const text = String((e as any).text)
    const pick = (tag: string) => text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1]
    await log($, 'notification', { taskId: pick('task-id'), status: pick('status'), summary: pick('summary')?.slice(0, 120) })
    return next(e)
  })
  const txt = (c: any): string => typeof c === 'string' ? c : Array.isArray(c) ? c.map((b: any) => b?.text ?? '').join('') : ''
  const pickAll = (text: string) => { const g = (tag: string) => text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1]; return { taskId: g('task-id'), status: g('status'), summary: g('summary')?.slice(0, 100) } }
  on('session.append', { door: 'delivery', message: { name: 'queued_command' } }, async ($, e, next) => {
    const t = txt((e as any).message?.content); if (t.includes('task-notification') || t.includes('<status>')) await log($, 'delivery.queued', pickAll(t))
    return next(e)
  })
  on('session.append', { door: 'prompt', origin: { kind: 'task-notification' } }, async ($, e, next) => {
    await log($, 'append.prompt', { agentId: (e as any).agentId, ...pickAll(txt((e as any).message?.content)) })
    return next(e)
  })
  on('session.append', async ($, e, next) => {
    const m = (e as any).message ?? {}
    const t = txt(m.content) || JSON.stringify(m).slice(0, 4000)
    if (t.includes('<task-id>')) await log($, 'append.any', { door: (e as any).door, name: m.name, type: m.type, origin: (e as any).origin?.kind, agentId: (e as any).agentId, ...pickAll(t) })
    return next(e)
  })
}
