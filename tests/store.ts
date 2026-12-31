import type { On } from 'claude-code'

/**
 * The engine's `$.store` for the plugin's calls: versioned reads and
 * compare-and-set writes over `entries`, as its types state them.
 */
export type StoreWorld = {
  entries: Record<string, unknown>
  deny?: string // refuses each write, as another mod does
  denyReads?: string
  beforeSet?: () => void // another session, between this session's read and its write
}
export function answerStore(on: On, world: StoreWorld) {
  const versions: Record<string, number> = {}
  const texts: Record<string, string> = {}
  // A key's version moves with each change of its value, the test's own writes included.
  const versionOf = (key: string) => {
    if (world.entries[key] === undefined) return 0
    const text = JSON.stringify(world.entries[key])
    if (texts[key] !== text) {
      texts[key] = text
      versions[key] = (versions[key] ?? 0) + 1
    }
    return versions[key]!
  }
  on('store.get', (_, e) => {
    if (world.denyReads !== undefined) return { deny: world.denyReads }
    return { value: world.entries[e.key], ...(e.isVersioned && { version: versionOf(e.key) }) }
  })
  on('store.keys', () => ({ value: Object.keys(world.entries) }))
  on('store.set', (_, e) => {
    if (world.deny !== undefined) return { deny: world.deny }
    world.beforeSet?.()
    if (e.ifVersion !== undefined && e.ifVersion !== versionOf(e.key)) return { value: { isSet: false, version: versionOf(e.key) } }
    world.entries[e.key] = e.value
    return { value: { isSet: true, version: versionOf(e.key) } }
  })
}
