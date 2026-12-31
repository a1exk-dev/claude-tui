import type { ClientModule } from 'claude-code'

export type SpinnerProps = { frames: string[]; still: string; ms: number; color: string }

// A row's moving mark: `frames` in turn, one every `ms`, on the surface's own
// frame clock, so the Sidebar doesn't redraw. With the reduced-motion setting
// it is the `still` mark.
const Spinner: ClientModule<SpinnerProps, number> = ({ frames, still, ms, color }, surface) => {
  if (surface.state === undefined) {
    surface.every(ms, () => {
      if (!surface.isMotionReduced) surface.setState(((surface.state ?? 0) + 1) % frames.length)
    })
    surface.setState(0)
  }
  const { Text } = surface.elements
  return <Text color={color}>{surface.isMotionReduced ? still : frames[surface.state ?? 0]}</Text>
}

export default Spinner
