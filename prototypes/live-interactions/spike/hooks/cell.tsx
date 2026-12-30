// One region of a row: text, or a moving mark. Posts clicks and, on request, enter.
const FRAMES = ['󰪞', '󰪟', '󰪠', '󰪡', '󰪢', '󰪣', '󰪤', '󰪥']
const Cell = ({ text, scope, bg, moves, enter, onUp }, surface) => {
  if (moves && surface.state === undefined) {
    surface.every(100, () => surface.setState(((surface.state ?? 0) + 1) % FRAMES.length))
    surface.setState(0)
  }
  surface.onPointer((e) => {
    if (e.type === (onUp ? 'up' : 'down') && e.button === 'left') surface.post({ t: 'click', x: e.x })
    else if (enter && e.type === 'enter') surface.post({ t: 'enter' })
  })
  const { Box, Text } = surface.elements
  return (
    <Box width="100%" hover={{ scope, backgroundColor: bg }}>
      <Text wrap="truncate-end" color={moves ? 'warning' : 'text'}>
        {moves ? `${FRAMES[surface.state ?? 0]}  ` : text}
      </Text>
    </Box>
  )
}
export default Cell
