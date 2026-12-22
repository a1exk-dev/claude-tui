// ctui/CHANGELOG.md: one entry per release, newest first, written on the release
// branch with the common-changelog skill and used as the GitHub Release body by release.ts.

export const CHANGELOG = 'ctui/CHANGELOG.md'

// The top entry's body, after checking its heading names the version the merge into main gets.
// The heading stays out: GitHub shows the version and date, and its link definition is at the file's end.
export function topEntry(changelog: string, version: string): string {
  const [heading, ...body] = (changelog.split(/^(?=## )/m)[1] ?? '').split('\n')
  const named = /^## \[(\S+)\] - \d{4}-\d{2}-\d{2}$/.exec(heading!)?.[1]
  if (named !== version) {
    const found = heading ? `"${heading}"` : 'missing'
    throw new Error(`The top entry of ${CHANGELOG} is ${found}, not "## [${version}] - YYYY-MM-DD": write it with the common-changelog skill on the branch`)
  }
  return body.filter((line) => !/^\[\S+\]: /.test(line)).join('\n').trim()
}
