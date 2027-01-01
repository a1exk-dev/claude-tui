// The values ctui keeps with the conversation, through `$.state.set` with
// `lasts: 'transcript'`: a resume, a branch, a rewind and a compaction bring
// back what stood there, and `/clear` starts without them.

/**
 * One kept value of `$.state`. register.tsx builds it, since only that module
 * calls `$`, and Claude Code wants the key and `lasts` as literals at the call.
 */
export type KeptValue<T> = {
  session: () => Promise<string> // `$.session.id()`
  later: (run: () => void) => unknown // `$.clock.after(0, run)`
  read: () => Promise<{ value: T | undefined; version: number }>
  write: (value: T, ifVersion: number) => Promise<unknown>
}

let writes: Promise<unknown> = Promise.resolve()

/**
 * Writes what `change` makes of the value that stands, after every earlier
 * write. `startedIn` is the session's id from before the work whose result this
 * is: once `/clear` or `/resume` changed the session, the write is dropped,
 * because it would land in the new one. An undefined or equal value writes nothing.
 */
export function keep<T>(kept: KeptValue<T>, startedIn: string | undefined, change: (held: T | undefined) => T | undefined): Promise<void> {
  const write = writes.then(async () => {
    // Every read of one hook call sees the state of one moment, so a hook that
    // waited, as for a reply, reads an old value. A timer's read is new.
    const read = new Promise<Awaited<ReturnType<typeof kept.read>>>((resolve) => kept.later(() => resolve(kept.read())))
    // The read comes before the check: when a resume or a rewind changes the
    // value after the read, the version moves and the write misses.
    const { value: held, version } = await read
    const value = change(held)
    if (value === undefined || JSON.stringify(value) === JSON.stringify(held)) return
    if ((await kept.session()) === startedIn) await kept.write(value, version)
  })
  writes = write.catch(() => undefined)
  return write
}
