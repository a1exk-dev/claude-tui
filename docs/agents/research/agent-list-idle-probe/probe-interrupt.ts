let last = ''
let tick: any
const T0 = Date.now()
async function log($: any, kind: string, data: any) {
  let sid = ''
  try { sid = (await $.session.id()).slice(0, 8) } catch {}
  const file = await $.env.get('PROBE_LOG')
  const line = JSON.stringify({ ms: (await $.clock.now()) % 10000000, sid, kind, ...data })
  await $.process.run(['sh', '-c', 'cat >> "$0"', file], { stdin: line + '\n' })
}
const short = (v: any) => (v === undefined ? undefined : (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 220))
export const register = (on: any) => {
  on('session.start', async ($: any, e: any, next: any) => {
    await log($, 'session.start', {})
    last = ''
    tick?.cancel()
    tick = $.clock.every(500, () => {
      void (async () => {
        const list = (await $.agent.list()).map((a: any) => `${a.id.slice(0, 6)}:${a.status}`)
        const s = (await $.session.id()) + list.join()
        if (s !== last) { last = s; await log($, 'list', { list }) }
      })().catch(() => undefined)
    })
    return next(e)
  })
  on('session.end', async ($: any, e: any, next: any) => { await log($, 'session.end', { reason: e.reason }); return next(e) })
  on('agent.spawn', async ($: any, e: any, next: any) => {
    const done = await next(e)
    await log($, 'agent.spawn', { id: done.agentId, parent: e.parentAgentId })
    return done
  })
  on('tool.call', { tool: 'Agent' }, async ($: any, e: any, next: any) => {
    await log($, 'agent.call', { bg: e.run_in_background })
    try {
      const d = await next(e)
      void log($, 'agent.result', { isError: d?.isError, status: d?.result?.status, id: d?.result?.agentId, text: short(d?.text), aborted: next.signal.aborted }).catch(() => undefined)
      return d
    } catch (err) {
      void log($, 'agent.throw', { err: String(err), aborted: next.signal.aborted }).catch(() => undefined)
      throw err
    }
  })
  on('turn.complete', async ($: any, e: any, next: any) => { await log($, 'turn.complete', { agentId: e.agentId, reason: e.reason, isAborted: e.isAborted }); return next(e) })
  on('classic.StopFailure', async ($: any, e: any, next: any) => { await log($, 'StopFailure', { agentId: e.agent_id, error: e.error }); return next(e) })
  on('classic.SubagentStop', async ($: any, e: any, next: any) => { await log($, 'SubagentStop', { agentId: e.agent_id }); return next(e) })
  on('classic.PostToolUseFailure', async ($: any, e: any, next: any) => { await log($, 'PostToolUseFailure', { tool: e.tool_name, agentId: e.agent_id, is_interrupt: e.is_interrupt }); return next(e) })
  on('prompt.submit', async ($: any, e: any, next: any) => { await log($, 'prompt.submit', { origin: e.origin?.kind, text: short(e.text) }); return next(e) })
}
