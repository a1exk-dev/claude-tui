const BG = '#5a3f7a'
let chain = Promise.resolve()
let agents = []
let lastId
let last = 'none'
let ring = '-'
let sections = 'none'
let overlay = false
let tick
let asking = false

const say = async ($, line) => {
  last = line
  chain = chain.then(async () => {
    const path = await $.env.get('SPIKE_LOG')
    const old = await $.fs.read(path).catch(() => '')
    await $.fs.write(path, `${old}${line}\n`).catch(() => undefined)
  })
  await redraw($)
}
const redraw = async ($) => {
  const { value = 0 } = await $.state.get({ plugin: 'spike', key: 's' })
  await $.state.set({ plugin: 'spike', key: 's' }, value + 1)
}
const openMenu = async ($, from) => {
  const r = await $.ui.open({ id: 'menu', title: 'Menu', focus: true, closeOnEscape: true, columns: 42, rows: 12 })
  await say($, `open menu from ${from}: ${JSON.stringify(r)}`)
}
const openFull = async ($, from) => {
  const r = await $.ui.open({ id: 'full', title: 'Shell output', focus: true, closeOnEscape: true, placement: 'full' }).catch((x) => String(x))
  await say($, `open full from ${from}: ${JSON.stringify(r)}`)
}
const lateMenu = async ($) => {
  await $.state.get({ plugin: 'spike', key: 's' })
  await openMenu($, 'void late Button')
}
const viewNow = async ($, from) => {
  const agent = agents.at(-1)
  const r = await $.ui.view({ agentId: lastId }).catch((x) => String(x))
  await say($, `view ${from} id=${lastId} status=${agent?.status}: ${JSON.stringify(r)}`)
}
const view = async ($, from) => {
  agents = await $.agent.list()
  const id = agents.at(-1)?.id
  const r = await $.ui.view({ agentId: id }).catch((x) => String(x))
  await say($, `view from ${from} id=${id} status=${agents.at(-1)?.status}: ${JSON.stringify(r)}`)
}

export const register = (on, options) => {
  on('engine.create', async ($, e, next) => ({ ...(await next(e)), spike: { sections: async () => [] } }))

  on('session.start', async ($, e, next) => {
    void $.command.register({ name: 'spike', description: 'spike', immediate: true }).catch(() => undefined)
    void $.ui.open({ id: 'side', title: 'Side', columns: 42 })
    void say($, `loaded flag=${options.flag}`)
    tick?.cancel()
    tick = $.clock.every(1000, async () => {
      agents = await $.agent.list()
      if (agents.length) lastId = agents.at(-1).id
      await redraw($)
    if (asking) return
      asking = true
      try {
        const got = await $.spike.sections()
        const now = JSON.stringify(got.map((s) => s.text))
        if (now !== sections) {
          sections = now
          await say($, `${await $.clock.now()} sections ${now}`)
        }
      } catch (x) {
        if (sections !== 'error') { sections = 'error'; await say($, `sections error ${x}`) }
      } finally {
        asking = false
      }
    })
    return next(e)
  })

  on('command.run', { command: 'spike' }, async ($, e) => {
    const arg = e.args.trim()
    if (arg === 'overlay') { overlay = !overlay; $.ui.invalidate('ui.render') }
    else if (arg === 'flag') { const r = await $.config.set({ key: 'spike.flag', value: !options.flag }); await say($, `set ${JSON.stringify(r)}`) }
    else if (arg === 'full') await openFull($, 'command')
    else if (arg === 'main') { const r = await $.ui.view({}); await say($, `main ${JSON.stringify(r)}`) }
    else if (arg === 'side') { const r = await $.ui.open({ id: 'side', title: 'Side', columns: 42 }); await say($, `side ${JSON.stringify(r)}`) }
    else if (arg === 'view') await view($, 'command')
    else await openMenu($, 'command')
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: 'side' }, async ($, e) => {
    const { Box, Text, Button, Client } = $.ui.resolve(e)
    await $.state.get({ plugin: 'spike', key: 's' })
    return (
      <Box flexDirection="column" height={e.props.scroll.bodyRows} paddingX={2}>
        <Text>SIDE focus={String(e.props.isFocused)} {e.props.placement}</Text>
        <Box height={1}><Client key="title" module="./titlerow.tsx" width={38} props={{ title: 'Folded', bg: BG }} /></Box>
        <Box height={1}>
          <Client key="mark" module="./cell.tsx" width={3} props={{ moves: true, scope: 'row', bg: BG }} />
          <Client key="text" module="./cell.tsx" width={35} props={{ text: 'split row text', scope: 'row', bg: BG }} />
        </Box>
        <Box height={1}><Client key="gearC" module="./cell.tsx" width={10} props={{ text: 'gear-client', scope: 'gc', bg: BG }} /></Box>
        <Box height={1}><Button key="gearB" plain label="gear-button" onPress={() => void openMenu($, 'Button')} /></Box>
        <Box height={1}><Client key="viewC" module="./cell.tsx" width={11} props={{ text: 'view-client', scope: 'vc', bg: BG }} /></Box>
        <Box height={1}><Button key="viewB" plain label="view-button" onPress={() => void view($, 'Button')} /></Box>
        <Box height={1}><Client key="fullC" module="./cell.tsx" width={11} props={{ text: 'full-client', scope: 'fc', bg: BG }} /></Box>
        <Box height={1}><Button key="fullB" plain label="full-button" onPress={() => void openFull($, 'Button')} /></Box>
        <Box height={1}><Button key="viewS" plain label="view-sync" onPress={() => void viewNow($, 'sync')} /></Box>
        <Box height={1}><Button key="viewA" plain label="view-awaited" onPress={async () => { await $.state.get({ plugin: 'spike', key: 's' }); await viewNow($, 'awaited') }} /></Box>
        <Box height={1}><Button key="gearL" plain label="gear-late" onPress={async () => { await $.state.get({ plugin: 'spike', key: 's' }); await openMenu($, 'late Button') }} /></Box>
        <Box height={1}><Button key="gearV" plain label="gear-void-late" onPress={() => void lateMenu($)} /></Box>
        <Box height={1}><Button key="gearF" plain label="gear-focus" onPress={async () => { await openMenu($, 'gearF'); const r = await $.ui.focus({ requestId: 'menu', key: 'row-0' }); await say($, `gearF focus ${JSON.stringify(r)}`) }} /></Box>
        <Box height={1}><Button key="gearX" plain label="gear-close" onPress={async () => { await $.ui.close({ id: 'side' }); await openMenu($, 'gearX'); const r = await $.ui.open({ id: 'side', title: 'Side', columns: 42 }); await say($, `side again ${JSON.stringify(r)}`) }} /></Box>
        <Box key="brow" height={1} width={38} hover={{ backgroundColor: BG }}><Button key="rowB" plain onPress={async () => { await viewNow($, 'rowB') }}><Text color="text">row name</Text><Text color="inactive">{'                  '}explore  1m</Text></Button></Box>
        <Box height={1}><Button key="main" plain label="main-button" onPress={async () => { const r = await $.ui.view({}); await say($, `main by press ${JSON.stringify(r)}`) }} /></Box>
        <Box height={1}><Button key="subB" plain label="sub-pane" onPress={async () => { const { isFocused } = e.props; if (isFocused) await $.ui.close({ id: 'side' }); const r = await $.ui.open({ id: 'sub', title: 'Subagent', focus: true, closeOnEscape: true, placement: 'full' }); if (isFocused) await $.ui.open({ id: 'side', title: 'Side', columns: 42 }); await say($, `sub pane focused=${isFocused} ${JSON.stringify(r)}`) }} /></Box>
        <Text>SECT {sections}</Text>
        <Text>FLAG {String(options.flag)}</Text>
        <Text wrap="wrap">LAST {last}</Text>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: 'menu' }, async ($, e) => {
    const { Box, Text, Button, Client } = $.ui.resolve(e)
    await $.state.get({ plugin: 'spike', key: 's' })
    const row = (n) => (
      <Box height={1}>
        <Button key={`row-${n}`} plain label="›" onPress={() => void say($, `press row-${n}`)} />
        <Client key={`label-${n}`} module="./cell.tsx" width={30} props={{ text: ` menu item ${n}`, scope: `m${n}`, bg: BG, enter: true }} />
      </Box>
    )
    return (
      <Box flexDirection="column" paddingX={2}>
        <Text>MENU focus={String(e.props.isFocused)} {e.props.placement} ring={ring}</Text>
        {[0, 1, 2, 3].map(row)}
        <Text wrap="wrap">MLAST {last}</Text>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: 'full' }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        <Text>FULL focus={String(e.props.isFocused)} {e.props.placement} cols={e.props.bodyColumns} rows={e.props.scroll.bodyRows}</Text>
        {Array.from({ length: 80 }, (_, i) => <Text>output line {i}</Text>)}
        <Button key="end" plain label="end" onPress={() => undefined} />
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: 'sub' }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    await $.state.get({ plugin: 'spike', key: 's' })
    const messages = await $.session.messages({ agentId: lastId }).catch((x) => [{ role: 'error', text: String(x), toolUses: [] }])
    const status = agents.find((agent) => agent.id === lastId)?.status
    return (
      <Box flexDirection="column">
        <Text>SUB focus={String(e.props.isFocused)} {e.props.placement} status={String(status)} count={messages.length}</Text>
        {messages.map((m) => <Text wrap="truncate-end">{m.role}: {(m.text || JSON.stringify(m.toolUses)).slice(0, 100).replaceAll('\n', ' ')}</Text>)}
      </Box>
    )
  })

  on('ui.key', { key: 'ctrl+x k' }, async ($, e, next) => {
    if (e.requestId === 'menu') {
      await $.ui.close({ id: 'menu' })
      void say($, 'key closes menu')
      return {}
    }
    if (e.requestId === 'side') await $.ui.close({ id: 'side' })
    const r = await $.ui.open({ id: 'menu', title: 'Menu', focus: true, closeOnEscape: true, columns: 42 })
    if (e.requestId === 'side') await $.ui.open({ id: 'side', title: 'Side', columns: 42 })
    void say($, `key ${e.key} in ${e.component} ${e.requestId}: ${JSON.stringify(r)}`)
    return {}
  })

  on('ui.focus', { component: 'Pane', requestId: 'menu' }, async ($, e, next) => {
    const r = await next(e)
    ring = e.element ?? '-'
    await say($, `ring ${ring} by ${e.origin?.kind}`)
    return r
  })

  on('ui.message', { component: 'Pane' }, async ($, e) => {
    await say($, `msg ${e.element} ${JSON.stringify(e.data)}`)
    if (e.element === 'gearC') await openMenu($, 'Client')
    if (e.element === 'viewC') await view($, 'Client')
    if (e.element === 'fullC') await openFull($, 'Client')
    if (e.element === 'label-2' && e.data.t === 'click') {
      const r = await $.config.set({ key: 'spike.flag', value: !options.flag })
      await say($, `set by click ${JSON.stringify(r)}`)
    }
    if (e.element.startsWith('label-')) {
      const r = await $.ui.focus({ requestId: 'menu', key: e.element.replace('label', 'row') }).catch((x) => String(x))
      await say($, `focus after ${e.data.t}: ${JSON.stringify(r)}`)
    }
    return {}
  })

  on('ui.message', { component: 'UserMessage' }, async ($, e) => { await say($, `overlay msg ${JSON.stringify(e.data)}`); return {} })

  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    if (!overlay) return next(e)
    const { Box, Text, Client } = $.ui.resolve(e)
    return (
      <Box key="ov" flexDirection="column">
        <Text>prompt: {e.props.text}</Text>
        <Box position="absolute" top={1} left={4} width={50} height={8} borderStyle="round" flexDirection="column" backgroundColor={BG}>
          <Text>OVERLAY CARD</Text>
          <Client key="ovc" module="./cell.tsx" width={20} props={{ text: 'overlay click', scope: 'ov', bg: '#207020' }} />
        </Box>
      </Box>
    )
  })
}
