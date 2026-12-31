// A stdio MCP server with one tool for each way a call can end.
import process from 'node:process'
const names = ['ok', 'tool_error', 'rpc_error', 'slow', 'denied']
const tools = names.map((name) => ({ name, description: `test tool ${name}`, inputSchema: { type: 'object', properties: {} } }))
const send = (m: unknown) => process.stdout.write(`${JSON.stringify(m)}\n`)
let pending = ''
process.stdin.on('data', (chunk) => {
  pending += chunk.toString()
  for (let at = pending.indexOf('\n'); at >= 0; at = pending.indexOf('\n')) {
    const line = pending.slice(0, at)
    pending = pending.slice(at + 1)
    if (!line.trim()) continue
    const m = JSON.parse(line)
    if (m.id === undefined) continue
    const reply = (result: unknown) => send({ jsonrpc: '2.0', id: m.id, result })
    if (m.method === 'initialize') reply({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'ends', version: '1.0.0' } })
    else if (m.method === 'tools/list') reply({ tools })
    else if (m.method === 'tools/call') {
      const name = m.params.name
      if (name === 'tool_error') reply({ isError: true, content: [{ type: 'text', text: 'the tool said no' }] })
      else if (name === 'rpc_error') send({ jsonrpc: '2.0', id: m.id, error: { code: -32000, message: 'the server said no' } })
      else setTimeout(() => reply({ content: [{ type: 'text', text: `${name} done` }] }), name === 'slow' ? 40000 : 200)
    } else reply({})
  }
})
