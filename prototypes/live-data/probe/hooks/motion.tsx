const Motion = (_props, surface) => {
  const now = surface.isMotionReduced
  if (surface.state !== now) { surface.setState(now); surface.post({ reduced: now }) }
  const { Text } = surface.elements
  return <Text>MOTION reduced={String(now)}</Text>
}
export default Motion
