import type { ClientModule } from 'claude-code'

import { cellsOf } from './cells'
import type { Part } from './menu-rows'

/** `right` runs to the row's right edge; each piece has its own click. */
export type MenuRowProps = {
  width: number
  label: string
  color: string
  selected: boolean
  background?: string
  eye?: { glyph: string; color: string }
  right: { part: Part; text: string; color: string }[]
}

/** What a row posts: a click on one of its parts, or the pointer that came onto it. */
export type MenuRowPost = { click: Part } | { select: true }

const partAt = (x: number, { width, eye, right }: MenuRowProps): Part => {
  // The terminal draws the eye 2 cells wide.
  if (eye && (x === 1 || x === 2)) return 'toggle'
  let end = width
  for (const { part, text } of [...right].reverse()) {
    if (x < end && x >= end - cellsOf(text)) return part
    end -= cellsOf(text)
  }
  return 'enter'
}

// A row of the `/ctui` menu, right of its `›`: the eye, the label, then the
// signs, the mark and the value. The hooks module answers its posts at
// `ui.message`. A selected row posts no pointer, since each post costs a hook call.
const MenuRow: ClientModule<MenuRowProps> = (props, surface) => {
  const { label, color, selected, background, eye, right } = props
  surface.onPointer((e) => {
    const isClick = e.type === 'down' && e.button === 'left'
    if (isClick) surface.post({ click: partAt(e.x, props) } satisfies MenuRowPost)
    else if (!selected && (e.type === 'enter' || e.type === 'move')) surface.post({ select: true } satisfies MenuRowPost)
  })
  const { Box, Text } = surface.elements
  return (
    <Box width="100%" {...(background && { backgroundColor: background })}>
      <Text color={color}> </Text>
      {eye && <Text color={eye.color}>{`${eye.glyph}  `}</Text>}
      <Text color={color} bold={selected} wrap="truncate-end">
        {label}
      </Text>
      <Box flexGrow={1} flexShrink={0} justifyContent="flex-end" paddingLeft={1}>
        {right.map(({ text, color }) => (
          <Text color={color}>{text}</Text>
        ))}
      </Box>
    </Box>
  )
}

export default MenuRow
