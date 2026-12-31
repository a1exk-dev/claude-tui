import type { ClientModule } from 'claude-code'

import { frameOf, glyphOf, type Motion } from './motion'

export type SpinnerProps = { frames: string[]; still: string; ms: number; color: string }

// A row's moving mark: `frames` in turn, one every `ms`, on the surface's own
// frame clock, so the Sidebar doesn't redraw. With the reduced-motion setting
// it is the `still` mark.
const Spinner: ClientModule<SpinnerProps, Motion> = (mark, surface) => {
  const frame = frameOf(surface, mark.ms)
  const { Text } = surface.elements
  return <Text color={mark.color}>{glyphOf(surface, mark, frame)}</Text>
}

export default Spinner
