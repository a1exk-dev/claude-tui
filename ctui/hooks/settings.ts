// The values ctui saves in `$.store`: the settings the `/ctui` menu changes
// and the fold state all sessions share. Each is one store key that holds one
// record, so entries this ctui doesn't know stay.

export type Saved = Record<string, unknown>

/**
 * One `$.store` key, read with its version and written only while it still
 * stands at that version.
 */
export type StoreKey = {
  read: () => Promise<{ value: unknown; version: number }>
  write: (value: Saved, ifVersion: number) => Promise<{ isSet: boolean }>
}

/** A store value as a record: an unset or incorrect one is empty. */
export const savedOf = (value: unknown): Saved =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? { ...value } : {}

/**
 * Writes what `change` makes of the key's record. Another session can write
 * between the read and the write: the save then reads again and repeats one time.
 */
export async function saveRecord(key: StoreKey, change: (held: Saved) => Saved): Promise<{ saved: Saved } | { failure: string }> {
  let failure = ''
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const held = await key.read()
      const saved = change(savedOf(held.value))
      if ((await key.write(saved, held.version)).isSet) return { saved }
      failure = 'another session saved at the same time'
    } catch (error) {
      // The engine names the call before a refusal's own reason.
      failure = (error instanceof Error ? error.message : String(error)).replace(/^ctui: \$\.store\.\w+: /, '')
    }
  }
  return { failure }
}

/** Sets one entry of the key's record. */
export const saveEntry = (key: StoreKey, entry: string, value: unknown) => saveRecord(key, (held) => ({ ...held, [entry]: value }))

let turns: Promise<unknown> = Promise.resolve()

/**
 * Runs `use` after every earlier use of the store: two quick changes of one
 * session never race, and a read never puts back what a save just replaced.
 */
export function inTurn<T>(use: () => Promise<T>): Promise<T> {
  const run = turns.then(use)
  turns = run.catch(() => undefined)
  return run
}
