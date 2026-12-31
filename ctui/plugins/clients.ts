import type { RenderElement, RenderNode } from 'claude-code'

import type { FoldRowProps } from '../hooks/foldrow'
import type { MenuRowProps } from '../hooks/menurow'
import type { PressProps } from '../hooks/press'
import type { RowProps } from '../hooks/row'
import type { SidebarClients } from './plugin'
import type { SpinnerProps } from '../hooks/spinner'

// A Client placeholder: where a Sidebar `Client` goes, as plain data: which of
// the four, its key, its width and its props. A Sidebar plugin leaves one in
// its tree, and the Sidebar's render hook in register.tsx draws each as its
// `Client`, the only place one is written (MEMORY.md "Sidebar plugins are
// pure; only `register.tsx` touches `$`").
export type ClientPlaceholder =
  | { client: 'press'; key: string; props: PressProps }
  | { client: 'foldRow'; key: string; width: number; props: FoldRowProps }
  | { client: 'row'; key: string; width: number; props: RowProps }
  | { client: 'sweep'; key: string; props: SpinnerProps }

// The two of the `/ctui` menu's tree: its `esc` sign and its rows.
export type MenuPlaceholder =
  | Extract<ClientPlaceholder, { client: 'press' }>
  | { client: 'menuRow'; key: string; width: number; props: MenuRowProps }

type AnyPlaceholder = ClientPlaceholder | MenuPlaceholder

// A placeholder in a tree: an empty Box that holds it until the hook draws its Client.
type Holder = RenderElement & { clientPlaceholder: AnyPlaceholder }

const holderOf = (clientPlaceholder: AnyPlaceholder): RenderElement => {
  const holder: Holder = { type: 'Box', clientPlaceholder }
  return holder
}

// The Sidebar's four Client draws, each returning its placeholder.
export const clientPlaceholders: SidebarClients = {
  press: (key, props) => holderOf({ client: 'press', key, props }),
  foldRow: (key, width, props) => holderOf({ client: 'foldRow', key, width, props }),
  row: (key, width, props) => holderOf({ client: 'row', key, width, props }),
  sweep: (key, props) => holderOf({ client: 'sweep', key, props }),
}

// A menu row's Client.
export const menuRow = (key: string, width: number, props: MenuRowProps) => holderOf({ client: 'menuRow', key, width, props })

// The placeholder `node` holds, if it holds one.
export const placeholderOf = (node: RenderNode): AnyPlaceholder | undefined =>
  typeof node === 'object' && 'clientPlaceholder' in node ? (node as Holder).clientPlaceholder : undefined

// Every Client placeholder in `node`'s tree, at any depth, for the render hook
// to build each one's `Client` in its own body. `P` names those its pane draws.
export const placeholdersIn = <P extends AnyPlaceholder = ClientPlaceholder>(node: RenderElement): P[] => {
  const held = placeholderOf(node)
  if (held) return [held as P]
  if (!('children' in node) || !node.children) return []
  return node.children.flatMap((child) => (typeof child === 'string' ? [] : placeholdersIn<P>(child)))
}

// `node`'s tree with each placeholder swapped for the element the render hook
// built for it. Keyed by the placeholder itself: two sections can leave the
// same key (`spinner-1` from Todo and from MCP).
export const withClients = (node: RenderElement, ready: ReadonlyMap<AnyPlaceholder, RenderElement>): RenderElement => {
  const held = placeholderOf(node)
  if (held) return ready.get(held) ?? node
  if (!('children' in node) || !node.children) return node
  const children = node.children.map((child) => (typeof child === 'string' ? child : withClients(child, ready)))
  return { ...node, children } as RenderElement
}
