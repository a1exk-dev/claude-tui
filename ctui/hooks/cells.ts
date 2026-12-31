// Text measured in the cells of the terminal. A person's text can hold wide
// characters, so its `length` does not tell whether it fits a row.

const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

const EMOJI = /\p{Emoji_Presentation}|\p{Emoji}\uFE0F/u
const WIDE =
  /[\u1100-\u115F\u2329\u232A\u2630-\u2637\u268A-\u268F\u2E80-\u303E\u3041-\u3247\u3250-\uA4CF\uA960-\uA97C\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6\u{16FE0}-\u{18DFF}\u{1AFF0}-\u{1B2FF}\u{1D300}-\u{1D376}\u{1F200}-\u{1F265}\u{20000}-\u{3FFFF}]/u
// Marks, format characters, and the vowels and finals that join a Hangul syllable.
const ZERO = /[\p{M}\p{Cf}\u1160-\u11FF\uD7B0-\uD7FB]/u

// An emoji of many code points, as a family or a flag, takes 2 cells.
function graphemeCells(grapheme: string): number {
  if (EMOJI.test(grapheme)) return 2
  let cells = 0
  for (const char of grapheme) cells += ZERO.test(char) ? 0 : WIDE.test(char) ? 2 : 1
  return cells
}

export const graphemesOf = (text: string) => Array.from(GRAPHEMES.segment(text), ({ segment }) => segment)

export const cellsOf = (text: string) => graphemesOf(text).reduce((sum, grapheme) => sum + graphemeCells(grapheme), 0)

/** The longest start of `text` in `width` cells. It has 1 cell less when a wide character does not fit. */
export function headOf(text: string, width: number): string {
  let used = 0
  // Lazy, because a text can be much longer than a row.
  for (const { segment, index } of GRAPHEMES.segment(text)) {
    used += graphemeCells(segment)
    if (used > width) return text.slice(0, index)
  }
  return text
}

/** The longest end of `text` in `width` cells. */
export function tailOf(text: string, width: number): string {
  let used = 0
  let start = text.length
  for (const grapheme of graphemesOf(text).reverse()) {
    used += graphemeCells(grapheme)
    if (used > width) break
    start -= grapheme.length
  }
  return text.slice(start)
}

/** `text` in `width` cells at most, its end cut with `…`. */
export function cutTo(text: string, width: number): string {
  if (headOf(text, width) === text) return text
  return width > 0 ? `${headOf(text, width - 1).trimEnd()}…` : ''
}

/** `text` on one line, broken into rows of `width` cells between words, or inside a word longer than a row. */
export function wrapped(text: string, width: number): string[] {
  const rows: string[] = []
  let left = text.replace(/\s+/g, ' ').trim()
  while (left) {
    // A row takes one character at least, also when the row is too narrow for it.
    let row = headOf(left, width) || String.fromCodePoint(left.codePointAt(0)!)
    if (row !== left && left[row.length] !== ' ' && row.includes(' ')) row = row.slice(0, row.lastIndexOf(' '))
    rows.push(row.trimEnd())
    left = left.slice(row.length).trimStart()
  }
  return rows
}
