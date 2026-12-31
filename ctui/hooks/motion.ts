import type { ClientSurface } from 'claude-code'

import type { SpinnerProps } from './spinner'

/**
 * What a surface module that can hold a moving mark keeps: the mark's frame,
 * and what stops its timer while one runs.
 */
export type Motion = { frame: number; stop?: () => void }

/**
 * The frame of the module's moving mark, which turns each `ms` on the surface's
 * own clock. With no `ms`, nothing moves and no timer runs.
 */
export function frameOf(surface: ClientSurface<Motion>, ms: number | undefined): number {
  const { frame, stop }: Motion = surface.state ?? { frame: 0 }
  const isMoving = ms !== undefined && !surface.isMotionReduced
  if (isMoving && !stop) {
    const next = () => surface.setState({ ...surface.state, frame: (surface.state?.frame ?? 0) + 1 })
    surface.setState({ frame: 0, stop: surface.every(ms, next) })
  } else if (!isMoving && stop) {
    stop()
    surface.setState({ frame: 0 })
  }
  return frame
}

/** A mark's glyph at `frame`: the `still` one with the reduced-motion setting. */
export const glyphOf = (surface: ClientSurface<Motion>, mark: { glyph: string } | SpinnerProps, frame: number): string => {
  if ('glyph' in mark) return mark.glyph
  return (surface.isMotionReduced ? undefined : mark.frames[frame % mark.frames.length]) ?? mark.still
}
