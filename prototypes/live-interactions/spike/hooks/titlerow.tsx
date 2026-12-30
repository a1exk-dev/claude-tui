// A folded title row that runs its own frame timer.
const FRAMES = ['󰪞', '󰪟', '󰪠', '󰪡', '󰪢', '󰪣', '󰪤', '󰪥']
const TitleRow = ({ title, bg }, surface) => {
  const s = surface.state
  if (s === undefined) {
    surface.every(100, () => surface.setState(((surface.state ?? 0) + 1) % FRAMES.length))
    surface.setState(0)
  }
  surface.onPointer((e) => {
    if (e.type === 'down' && e.button === 'left') surface.post({ x: e.x })
  })
  const { Box, Text } = surface.elements
  return (
    <Box width="100%" hover={{ scope: 'title', backgroundColor: bg }}>
      <Text bold> {title}:</Text>
      <Box flexGrow={1} justifyContent="flex-end">
        <Text color="warning">{FRAMES[s ?? 0]}  2</Text>
      </Box>
    </Box>
  )
}
export default TitleRow
