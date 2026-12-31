// A text in rows of `width` columns, one column for each code point.
const lengthOf = (text: string) => [...text].length
const headOf = (text: string, width: number) => [...text].slice(0, width).join('')
const tailOf = (text: string, width: number) => [...text].slice(Math.max(lengthOf(text) - width, 0)).join('')

const cutEnd = (text: string, width: number) =>
  lengthOf(text) > width ? `${headOf(text, width - 1).trimEnd()}…` : text
const cutStart = (text: string, width: number) => (lengthOf(text) > width ? `…${tailOf(text, width - 1)}` : text)

/** The 1 or 2 rows of a branch: it breaks at the last column, and the second row loses its end. */
export function breakName(name: string, width: number): string[] {
  const head = headOf(name, width)
  return head === name ? [name] : [head, cutEnd(name.slice(head.length), width)]
}

/**
 * The 1 or 2 rows of a path. It breaks after a slash, or at the last column in
 * a folder name longer than a row. The first row loses its start.
 */
export function breakPath(path: string, width: number): string[] {
  const fits = (text: string) => lengthOf(text) <= width
  if (fits(path)) return [path]
  // Where the folder name at `index` starts and ends.
  const folderAt = (index: number) => {
    const slash = path.indexOf('/', index)
    return { start: path.lastIndexOf('/', index - 1) + 1, end: slash === -1 ? path.length : slash }
  }
  const headEnd = headOf(path, width).length
  const last = folderAt(headEnd)
  const breaksLast = last.start === 0 || !fits(path.slice(last.start, last.end))
  const afterHead = breaksLast ? headEnd : last.start
  if (fits(path.slice(afterHead))) return [path.slice(0, afterHead), path.slice(afterHead)]

  // Too long for 2 rows: the second row takes the last folders that fit.
  const tailStart = path.length - tailOf(path, width).length
  const first = folderAt(tailStart)
  const breaksFirst = first.end === path.length || !fits(path.slice(first.start, first.end))
  // A slash at the start of the tail stays on the first row.
  const breaksHere = first.start === tailStart || (breaksFirst && first.end !== tailStart)
  const tail = breaksHere ? tailStart : first.end + 1
  return [cutStart(path.slice(0, tail), width), path.slice(tail)]
}
