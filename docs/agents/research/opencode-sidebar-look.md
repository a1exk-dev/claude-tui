# The OpenCode sidebar, row by row, against the ctui Sidebar

This file answers [What does the OpenCode sidebar draw, row by row?](https://github.com/a1exk-dev/claude-tui/issues/503). It compares [opencode-status-sidebar](https://github.com/a1exk-dev/opencode-status-sidebar) 1.0.1 with ctui on `develop` at `8f3ba08`.

**Source keys**

- **O:** a path in opencode-status-sidebar at the tag [`v1.0.1`](https://github.com/a1exk-dev/opencode-status-sidebar/tree/v1.0.1). For example, `O:src/parts/mark.tsx:19` is line 19 of that file.
- **C:** a path in this repo at `8f3ba08`.
- All glyphs and codepoints come from source, not from an image.
- **Unverified** marks a statement that no source or run confirms. The comparison is from source and tests. No live run of either sidebar was made for it.

## 1. Main results

1. **The frame is almost the same.** The path, the git rows, the `═` and `─` rules, the arrows and the bold `<title>:` agree. The section bodies differ in Context, Todo, Skills, MCP and Agents & shells. ctui has no Speed.
2. **`↓ more` has two meanings.** OpenCode uses a right-aligned muted `↓ more` to open a list (`O:src/parts/more-row.tsx:9-13`). ctui draws the same text, alignment and color for hidden scroll rows (`C:ctui/hooks/sidebar.tsx:154-158`). With the OpenCode form, the two rows look the same.
3. **The title row carries more in OpenCode.** Context shows `82k / 200k  41%` in the title, folded and expanded. ctui shows no value in the expanded Context title.
4. **OpenCode folded rows move.** The work-in-progress mark turns in a folded title too. ctui freezes it.
5. **OpenCode marks a hovered row with a background, not with the accent color.** Release 1.0.1 made that change, because the accent was weak in 15 of the 25 themes that its author examined. ctui still uses the accent for a hovered title row and for the ringed menu row.
6. **Lists have a second level in OpenCode.** An MCP server opens to its error and tools, a skill opens to its description, and closed lists hold the unused skills, unused servers and ended subagents. ctui has no such level.

### Recorded ctui decisions that the OpenCode look contradicts

| ctui decision | OpenCode 1.0.1 |
|---|---|
| Each moving row has its own clock, with no shared phase (`C:docs/adr/0001-sweeping-rows-no-cap.md`). | One clock drives all marks, so all show the same frame (`O:src/parts/clock.ts:24-29`). |
| Skills never moves (`C:docs/adr/0002-skills-is-a-log.md`). | A skill that loads has the moving mark (`O:src/plugins/skills/skill-row.tsx:17-18`). |
| The MCP sweep takes the color of the server state (`C:docs/adr/0003-one-glyph-one-colour.md`). | The moving mark is always `warning` (`O:src/parts/mark.tsx:23-26`). |
| A folded title never animates (`C:ctui/plugins/marks.tsx:35-39`). | A folded title holds the clock and animates (`O:src/parts/tally.tsx:58`). |
| Each skill has the same ring, `U+F1A27` (`C:ctui/plugins/skills/index.tsx:25`). | `U+F1A27` means "source not known", and also the total in the short tally (`O:src/plugins/skills/source-glyphs.ts:13-14`, `O:src/plugins/skills/tally-items.ts:52`). |
| A killed or interrupted task has the `error` circle (`C:ctui/plugins/agents/index.tsx:10`). | A stopped subagent has `U+F0377` in `faint`. Only a failure is `error` (`O:src/plugins/agents/ended-list.tsx:18-22`). |
| Context has no tokens in its title and has a `━` bar (`C:ctui/plugins/context/index.tsx:11-27`). | See section 5. |

## 2. Shared rules

### Color roles

| Role in this file | OpenCode theme member | ctui role and theme key |
|---|---|---|
| base | `text.base` | main, `text` |
| muted | `text.muted` | muted, `inactive` |
| faint | `text.faint` | faint, `subtle` |
| success, warning, error | `text.feedback.*.base` | the same names and keys |
| accent | `hue.accent[400]`, under the public name `500` | accent, `suggestion` |
| line | `border.base` | none: ctui draws `─` in faint |
| row background | `background.raised.max` | none |

Sources: `O:src/theme.ts:6-19`, `O:src/readable-colors/readable-theme.ts:42-90`, `C:ctui/plugins/colors.ts:3-11`.

OpenCode corrects a color with too little contrast before it draws (`O:src/readable-colors/readable-theme.ts:7-41`). The APCA minimum is 30 for text, 20 for faint and 8 for lines. A corrected state color gets 40. With a background that is not opaque, no color changes. ctui makes no correction at run time (`C:ctui/plugins/colors.ts:19-20`). Its bundled Themes get their checks at build time (`C:MEMORY.md`, "Sidebar colors inherit the Claude Code theme").

### Marks

| State | OpenCode | ctui today |
|---|---|---|
| Done | `U+F0133` success (`O:src/parts/mark.tsx:19`) | Same (`C:ctui/plugins/marks.tsx:15`) |
| Waiting | `U+F0130` faint (`O:src/parts/mark.tsx:20`) | Same (`C:ctui/plugins/marks.tsx:16`) |
| Failed | `U+F0159` error (`O:src/parts/mark.tsx:21`) | Same (`C:ctui/plugins/marks.tsx:20`) |
| Off, cancelled, stopped | `U+F0377` faint (`O:src/parts/mark.tsx:22`) | Same glyph and role, only for an MCP server that is off (`C:ctui/plugins/marks.tsx:21`) |
| In progress, moving | `U+F0A9E` to `U+F0AA5`, warning, 10 frames a second, one clock (`O:src/parts/clock.ts:7-19`) | Same 8 frames at 100 ms, one clock for each row (`C:ctui/plugins/marks.tsx:28`, `C:ctui/hooks/spinner.tsx:7-14`) |
| In progress, still | `U+F0AA3` warning: the session does not run, or the animations are off (`O:src/parts/clock.ts:21-22,45`) | `U+F0AA3`, only in a folded title (`C:ctui/plugins/marks.tsx:39`) |
| Gap after a mark | 2 spaces (`O:src/parts/mark.tsx:38-42`) | Same (`C:ctui/plugins/marks.tsx:45`) |

### List row

| Property | OpenCode | ctui today |
|---|---|---|
| Form | Optional lead, mark, 2 spaces, name, then details at the right edge (`O:src/parts/list-row.tsx:40-70`) | Mark, 2 spaces, name, then one text at the right edge |
| Name | base, or a color from the section. The end is cut with `…`, with no space before it (`O:src/parts/list-row.tsx:62`, `O:src/parts/cut.ts:24-32`) | main, `wrap="truncate-end"` |
| Details | muted by default. They never shrink. The minimum gap to the name is 1 column (`O:src/parts/list-row.tsx:66`) | muted. They never shrink. The minimum gap is 1 column, for example `C:ctui/plugins/mcp/index.tsx:36-54` |
| Between details | 2 spaces, or 1 where a section asks for it (`O:src/parts/list-row.tsx:67`) | ` · ` |
| Empty detail | It takes no column (`O:src/parts/list-row.tsx:15-17`) | Not applicable: each right text has a value |
| Line break in a name | One space (`O:src/one-line.ts:2`) | A shell label is the first line of the command (`C:ctui/types/index.d.ts:61`) |

### Long list

| Property | OpenCode | ctui today |
|---|---|---|
| Closed length | 4, with a setting from 1 to 20 or `all` (`O:src/settings/row-limit.ts:6-15`) | 4, and 8 for Todo. No setting (`C:ctui/hooks/sidebar.tsx:7`, `C:ctui/plugins/todo/index.tsx:33`) |
| Open row | `↓ more`, muted, right-aligned, no count (`O:src/parts/more-row.tsx:9-13`) | `▸ N more`, muted, left-aligned with the body (`C:ctui/hooks/sidebar.tsx:135-136`) |
| Close row | `↑ less`, the same form | `▾ show less`, the same form |
| Pointer on the row | No change | The label turns main (`C:ctui/hooks/sidebar.tsx:59`) |
| Second closed list | A blank row, then a muted text at the left and `+` or `−` (`U+2212`) at the right edge (`O:src/parts/closed-list.tsx:25-35`, `O:src/parts/sign-row.tsx:9-32`) | None |
| Kept state | Not stored. A fold, a restart or a change of the session closes the list (`O:docs/users/sidebar-plugins.md:38`) | `expanded` in `$.state`. A fold keeps it. `/clear` and `/resume` empty it (`C:ctui/hooks/register.tsx:690-698`, `C:ctui/types/index.d.ts:1`) |

### Clickable rows

| Row | OpenCode | ctui today |
|---|---|---|
| Title row | Folds, on button down (`O:src/sidebar/sidebar.tsx:213-215`) | Folds, on button down (`C:ctui/hooks/foldrow.tsx:21-23`) |
| `↓ more`, `↑ less` | Opens or closes the list (`O:src/parts/long-list.tsx:60`) | `▸ N more`, `▾ show less` (`C:ctui/hooks/press.tsx:13-16`) |
| `+`, `−` rows | Opens or closes the closed list (`O:src/parts/sign-row.tsx:25`) | None |
| Todo body | The strip, each name and `↓ more` open the full list (`O:src/plugins/todo/todo.tsx:126`) | None |
| Skill | Shows the description. One description is open at a time (`O:src/plugins/skills/skills.tsx:64-71`) | None |
| MCP server | Opens the error and the tools. More than one can be open (`O:src/plugins/mcp/server-item.tsx:25-36`) | None |
| Subagent | Opens its session, on button up (`O:src/plugins/agents/subagent-row.tsx:33`) | None |
| Shell | Opens the output dialog, on button up (`O:src/plugins/agents/shell-row.tsx:24`) | None |
| Gear in the footer | Opens the settings view, on button up (`O:src/sidebar/versions.tsx:51-60`) | None |

Only the title rows, the subagent rows, the shell rows and the gear react to the pointer (`O:docs/users/sidebar-plugins.md:40`, `O:src/sidebar/versions.tsx:59-65`).

### Width

OpenCode gives the sections 37 columns at each terminal width that its author examined ([Show the speed stats in the Sidebar](https://github.com/a1exk-dev/opencode-status-sidebar/pull/117), "How verified"). The body indent is 2, so a body has 35 columns (`O:src/sidebar/sidebar.tsx:173`). ctui has 38 columns at a dock of 42, and 49 at a dock of 53. Its body has 36 or 47 (`C:ctui/hooks/sidebar.tsx:45,129`, `C:MEMORY.md`, "The Sidebar adapts to the dock's engine chrome"). Thus each OpenCode row fits the ctui body.

## 3. Header

| Row | OpenCode | ctui today |
|---|---|---|
| Session title | opencode draws it. The Plugin does not (`O:src/sidebar/sidebar.tsx:64-68` starts with the Header) | None |
| Path | Bold base. `~` for the home folder. **Up to 2 rows**, with a break after a slash. Past 2 rows, the first row loses its start after `…` (`O:src/header/break-text.ts:12-46`, `O:src/header/header.tsx:69-75`) | Bold main. `~`. **1 row**, cut at the start (`C:ctui/plugins/git/index.tsx:20-22`) |
| Blank row | Only with a git state (`O:src/header/header.tsx:76-83`) | Same (`C:ctui/plugins/git/index.tsx:25-29`) |
| Branch | `U+E725` muted, 1 space, name in base. **Up to 2 rows**, a break at the last column, then `…` at the end (`O:src/header/break-text.ts:5-10`) | `U+E725` muted, 1 space, name in main. **1 row**, cut at the end (`C:ctui/plugins/git/index.tsx:30-33`) |
| Linked worktree | `U+F0645` replaces `U+E725` (`O:src/header/header.tsx:14-15,102`) | No sign |
| Detached HEAD | The short SHA, and `detached` in warning at the right edge (`O:src/header/header.tsx:126-130`) | The short SHA only (`C:ctui/hooks/git.ts:23`) |
| Counts | `U+E702` muted, 1 space, then `↑n` `↓n` base, `+n` success, `!n` warning, `?n` muted, `≡n` accent. Gap 2, or **1 when 2 does not fit** (`O:src/header/header.tsx:23-44,111-113`) | Same glyphs, order and colors. The gap is always 2 (`C:ctui/plugins/git/index.tsx:35-50`) |
| Lines | `U+E728` muted, 1 space, `+n` success, `-n` error, `lines changed` muted, gap 1 (`O:src/header/header.tsx:46-53`) | Same (`C:ctui/plugins/git/index.tsx:52-59`) |
| Rule | Blank row, `═` faint across the width, blank row (`O:src/header/header.tsx:84-86`) | Same. ctui omits the 3 rows when no section shows (`C:ctui/hooks/sidebar.tsx:144-145`) |

| State | OpenCode | ctui today |
|---|---|---|
| No repo, or git fails | The path and the rule | The path and the rule |
| No path | Only the rule | No header rows until the first git read (`C:ctui/plugins/git/index.tsx:18`) |
| Clean repo with no upstream | Only the branch row | Same |
| `↑0`, `↓0` | They show when an upstream exists | Same |
| Counts wider than the row | Gap 1, then the box clips them (`O:src/header/header.tsx:68`) | No rule in the source. The live result is **unverified** |
| Refresh | At the start, each 5 s, and after 9 events. A git run ends after 5 s (`O:src/header/git-state.ts:22-31`, `O:src/header/read-git-state.ts:9`) | At the start, each 5 s, and after a call of a git-related tool (`C:ctui/hooks/register.tsx:945,955,1042`). The loader has no time limit (`C:ctui/hooks/register.tsx:158-189`) |

The Header has no folded form in either project.

## 4. Title row

| Part | OpenCode | ctui today |
|---|---|---|
| Rule above | `─` in the line color, above each section but the first (`O:src/sidebar/sidebar.tsx:75-77`) | `─` in faint, above each section but the first (`C:ctui/hooks/sidebar.tsx:85,117-122`) |
| Arrow | `▼` `U+25BC`, or `▶` `U+25B6 U+FE0E`, muted (`O:src/sidebar/sidebar.tsx:20-22,223-225`) | Same (`C:ctui/hooks/sidebar.tsx:14-15,103`) |
| Title | 1 space, then `<title>:` bold base (`O:src/sidebar/sidebar.tsx:117,226-228`) | Same (`C:ctui/hooks/foldrow.tsx:28-31`) |
| Title that does not fit | The title gives way, and the right side stays complete (`O:src/sidebar/sidebar.tsx:226-235`). OpenTUI cuts the middle (`O:src/parts/cut.ts:24`) | The title and a text at the right both cut their end (`C:ctui/hooks/foldrow.tsx:28,34`) |
| Right side | Right-aligned, minimum gap 1. A string is muted (`O:src/sidebar/sidebar.tsx:229-245`) | Same (`C:ctui/hooks/foldrow.tsx:32-39`) |
| Pointer on the row | The **row background**. The arrow turns base (`O:src/sidebar/sidebar.tsx:211,223`) | The arrow and the title turn **accent**. No background (`C:ctui/hooks/foldrow.tsx:27-28`, `C:ctui/hooks/sidebar.tsx:59`) |
| Expanded | Blank row, body with an indent of 2, blank row, also for the last section (`O:src/sidebar/sidebar.tsx:171-181`) | Blank row, body with an indent of 2. The blank row after the body belongs to the next section, so the last section has none (`C:ctui/hooks/sidebar.tsx:116-122`) |
| Folded | Only the title row | Same |
| Error, expanded | `Error: <message>` muted in the body. The other sections still draw (`O:src/sidebar/sidebar.tsx:141-145,187-191`) | No boundary for each section in `C:ctui/hooks/sidebar.tsx`. The result of a throw is **unverified** |
| Error, folded | `Error` muted at the right (`O:src/sidebar/sidebar.tsx:197-200`) | None |
| Fold memory | `last` keeps the state after a restart, for all sessions. `folded` and `expanded` start each session family from that value (`O:src/sidebar/fold-state.ts:25-39,64-86`) | `<id>_folded` gives the start state. A click lasts for the session (`C:ctui/hooks/sidebar.tsx:94`, `C:ctui/hooks/register.tsx:690-693`) |

**Folded tally**

| Property | OpenCode | ctui today |
|---|---|---|
| Item | Mark, 2 spaces, count, all in the color of the mark (`O:src/parts/tally.tsx:42-48`) | Same (`C:ctui/plugins/marks.tsx:84-99`) |
| Between items | 2 spaces | Same |
| Narrow | Each gap, also inside an item, goes to 1. After that, a section can give a shorter form (`O:src/parts/tally.tsx:51-60`) | No narrow form |
| Count 0 | The item does not show | Same |
| Sequence | Work in progress is always first (`O:src/parts/tally.tsx:26-30`) | The section decides. Todo puts done first (`C:ctui/plugins/todo/index.tsx:76-80`) |

Default sequence in OpenCode: Context, Speed, Todo, Skills, MCP, Agents & shells (`O:src/plugins/builtin-plugins.ts:21-28`). In ctui: Context, Limits, Todo, Skills, MCP, Agents & shells (`C:ctui/plugins/index.ts:16`).

## 5. Context

| Row | OpenCode | ctui today |
|---|---|---|
| Title, right side | `82k / 200k` muted, 2 spaces, `41%`. The percent is success, warning from 50, error from 85 (`O:src/plugins/context/context.tsx:75-96`, `O:src/parts/percentage.tsx:6-15`) | Expanded: nothing. ctui defines no `count` |
| Folded | The same as expanded (`O:src/plugins/context/context.tsx:53-54`) | `41%`, muted (`C:ctui/plugins/context/index.tsx:27`) |
| Bar | Full body width, 1 row. `█` `U+2588` accent for cache, `▓` `U+2593` warning for input, `▒` `U+2592` success for reply, `░` `U+2591` faint for the rest (`O:src/plugins/context/context.tsx:24-29,118-155`) | `━` `U+2501` in the level color, `─` `U+2500` faint, then the percent in main at the right (`C:ctui/plugins/context/index.tsx:14-21`, `C:ctui/hooks/format.ts:41-49`) |
| Tokens | None. The title has them | `18,402 / 200k tokens` muted, cut at the end (`C:ctui/plugins/context/index.tsx:22-24`) |
| Cache | `█` accent, 1 space, `from the cache` muted, count in base at the right | None |
| Input | `▓` warning, 1 space, `new input` muted, count in base. It holds the uncached input and the cache writes (`O:src/plugins/context/usage.ts:32-36`) | None |
| Reply | `▒` success, 1 space, `last reply` muted, count in base. It holds the output and the reasoning | None |

- **Bar cells:** a part with tokens has a minimum of 1 cell. The largest part takes the rounding error (`O:src/plugins/context/bar-cells.ts:4-23`).
- **Numbers:** `940`, `18.4k`, `124k`, `1.2M` (`O:src/plugins/short-number.ts:4-12`).

| State | OpenCode | ctui today |
|---|---|---|
| Before the first reply | `0 / 200k  0%`, an empty bar, no part rows (`O:src/plugins/context/usage.ts:75-77`) | `0%`, an empty bar, `0 / 200k tokens` |
| No limit known | The title has only the tokens. The body has `no limit known` in muted, not a bar. The part rows show after a reply (`O:src/plugins/context/context.tsx:82,103-112`) | Not applicable: the engine always gives `window` (`C:ctui/types/index.d.ts:25`) |
| After a compaction | `compacted` muted in the title, an empty bar (`O:src/plugins/context/context.tsx:63-66`) | No text for this state |
| An interrupted later reply | `~124k / 200k  ~62%`. The body is normal (`O:src/plugins/context/context.tsx:78-91`) | No mark for an old value |
| Above the limit | The percent goes above 100, and the bar is full | Same (`C:ctui/hooks/format.ts:40-49`) |
| No data | Not applicable | No body rows (`C:ctui/plugins/context/index.tsx:12`) |
| Narrow | The title cuts first. A part name cuts before its count | The token row cuts at the end |

## 6. Speed

ctui draws no part of this section.

| Row | OpenCode |
|---|---|
| Title, expanded | Nothing at the right: there is no `count` (`O:src/plugins/speed/speed.tsx:61-71`) |
| Title, folded | TG in muted, for example `42 t/s`, or `~42 t/s` while a turn runs (`O:src/plugins/speed/speed.tsx:32-33,69`) |
| Values | Bold base. TTFT at the left (`1.6s`), PP in the center (`164 t/s`), TG at the right (`O:src/plugins/speed/speed.tsx:79-85,126-150`) |
| Labels | `TTFT`, `PP` and `TG` in muted, with the same 3 alignments (`O:src/plugins/speed/speed.tsx:86`) |
| Blank row | Only with a chart |
| Chart, 3 rows | `▁▂▃▄▅▆▇█` `U+2581` to `U+2588`, 1 column for each turn, a maximum of 30. Older turns are muted, and the last turn is accent (`O:src/plugins/speed/chart.ts:17-22,60-77`, `O:src/plugins/speed/speed.tsx:102-107`) |
| Scale | Faint, right-aligned. The highest TG is on the top row, and the lowest is on the bottom row (`O:src/plugins/speed/chart.ts:79-84`) |

| State | OpenCode |
|---|---|
| No value | `–` `U+2013` in its place (`O:src/plugins/speed/speed.tsx:16-17`) |
| Fewer than 2 turns with a TG | No chart and no blank row (`O:src/plugins/speed/speed.tsx:23-24,87`) |
| A turn runs | `~` before TG. The text refreshes each 500 ms, and the last bar moves (`O:src/plugins/speed/speed.tsx:19-22,43-49`) |
| All bars equal | Half height (`O:src/plugins/speed/chart.ts:50-53`) |
| Lowest bar | Level 1 of 24, so a small change shows |
| Narrow | The oldest bars go first. With no space for 1 bar, no bars show (`O:src/plugins/speed/chart.ts:36-47`) |

The estimate is 1 token for 4 characters of streamed text (`O:src/plugins/speed/stats.ts:3-4`).

## 7. Todo

| Row | OpenCode | ctui today |
|---|---|---|
| Title, expanded | `4/7` muted: completed over all items that are not cancelled (`O:src/plugins/todo/todo.tsx:91-97`) | `4/7` muted: completed over all (`C:ctui/plugins/todo/index.tsx:20-23`) |
| Title, folded | In progress, done, waiting, cancelled (`O:src/plugins/todo/todo.tsx:61-62,98-108`) | Done, in progress, waiting. The in-progress mark is still (`C:ctui/plugins/todo/index.tsx:70-83`) |
| Strip | 1 part for each item, in list order, across the body. Done `━` `U+2501` success, in progress `━` warning, waiting and cancelled `─` `U+2500` faint. Gap 1 (`O:src/plugins/todo/strip.tsx:12-33`) | None |
| Blank row | After the strip (`O:src/plugins/todo/todo.tsx:128`) | None |
| Closed body | Each item in progress, else the first waiting item. The mark, 2 spaces, then the **full name in base, wrapped by word** beside the mark (`O:src/plugins/todo/current-items.tsx:15-36`) | The first 8 items, 1 row each |
| Open body | All items in list order, 1 row each, cut at the end. In progress is base, done and waiting are muted, cancelled is faint with a strikethrough (`O:src/plugins/todo/open-list.tsx:10-31`) | All items, 1 row each, cut at the end. In progress is main, done and waiting are muted (`C:ctui/plugins/todo/index.tsx:53-64`) |
| Last row | `↓ more` or `↑ less`, **always**, also with 1 item (`O:src/plugins/todo/todo.tsx:135`) | `▸ N more` only above 8 items |
| Text in progress | The item name | `activeForm`, else the subject (`C:ctui/plugins/todo/index.tsx:13`) |

| State | OpenCode | ctui today |
|---|---|---|
| Empty | `no tasks yet` muted. No count, no tally (`O:src/plugins/todo/todo.tsx:86,94,138`) | Same (`C:ctui/plugins/todo/index.tsx:47-52`) |
| The tool is off | `todowrite is off` muted (`O:src/plugins/todo/todo.tsx:76-86`) | `no task tools in this session`, or two hint rows (`C:ctui/plugins/todo/index.tsx:37-46`) |
| Not loaded | `no tasks yet` until the older list arrives | No body rows (`C:ctui/plugins/todo/index.tsx:36`) |
| Nothing open | `U+F0133` success, `all done` muted (`O:src/plugins/todo/current-items.tsx:38`) | The done items |
| Session idle | The in-progress mark stands still (`O:src/plugins/todo/todo.tsx:56-57`) | The mark continues to move |
| Narrow strip | Gap 0. With more items than columns, items share a column. The first of in progress, waiting, done, cancelled wins (`O:src/plugins/todo/strip-parts.ts:14-46`) | None |

ctui has no cancelled status (`C:ctui/types/index.d.ts:48`).

## 8. Skills

| Row | OpenCode | ctui today |
|---|---|---|
| Title, expanded | `8/24` muted: used over used and available. Only `8` before the skill list arrives (`O:src/plugins/skills/skills.tsx:41-48`) | `8` muted (`C:ctui/plugins/skills/index.tsx:34`) |
| Title, folded | Loading, failed, then the used count for each source, in muted (`O:src/plugins/skills/tally-items.ts:10-18,42-54`) | `U+F1A27` muted and the count (`C:ctui/plugins/skills/index.tsx:37-38`) |
| Used skill | Source icon muted, 2 spaces, name in base, source text muted at the right (`O:src/plugins/skills/skill-row.tsx:10-38`) | `U+F1A27` muted, 2 spaces, name in main, source text muted at the right (`C:ctui/plugins/skills/index.tsx:22-32`) |
| Used only by a subagent | `@<agent>` replaces the source text. The icon stays (`O:src/plugins/skills/skill-row.tsx:20-25`) | Not shown |
| Loading | The in-progress mark replaces the icon | Not shown |
| Failed load | `U+F0159` error, and `failed` in error at the right | Not shown |
| Description | A click opens the full text in muted, wrapped by word, with an indent of 3 (`O:src/plugins/skills/described-skill.tsx:25-33`) | None |
| Sequence | The newest first use at the top. A second use does not move the row (`O:src/plugins/skills/used-skills.ts:135-153`) | A to Z by name, then source (`C:ctui/hooks/skills.ts:72-78`) |
| Closed list | Blank row, `16 more available` muted, `+` or `−` muted at the right (`O:src/plugins/skills/skills.tsx:86-95`) | None |
| Available skill | Source icon, name and source, all muted, A to Z, no row limit (`O:src/plugins/skills/skill-row.tsx:40-50`) | None |

| Source | OpenCode icon (`O:src/plugins/skills/source-glyphs.ts:4-14`) | Text |
|---|---|---|
| User | `U+F0013` | `user` |
| Project | `U+F0256` | `project` |
| Built-in | `U+F01A7` | `built-in` |
| MCP server | `U+F1425` | The name of the server |
| Configured path | `U+F08BB` | `config` |
| URL | `U+F059F` | `url` |
| Not known | `U+F1A27` | None |

ctui also has the sources `<plugin>` and `synced`, which have no OpenCode icon (`C:ctui/hooks/skills.ts:9,17-18`).

| State | OpenCode | ctui today |
|---|---|---|
| Empty | `no skills used yet` **muted**, then the closed list (`O:src/plugins/skills/skills.tsx:84`) | `no skills used yet` **faint** (`C:ctui/plugins/skills/index.tsx:33`) |
| Empty, folded | No tally | `0` |
| No skill list | No closed list, and no total | Not applicable |
| Narrow, folded | Gaps of 1. Then `U+F1A27` and the total replace the sources (`O:src/plugins/skills/tally-items.ts:52-53`) | None |

## 9. MCP

| Row | OpenCode | ctui today |
|---|---|---|
| Title, expanded | `3/8` muted: connected over all. Nothing when the total is 0 or not known (`O:src/plugins/mcp/title-row.tsx:8-16`) | `3/8` muted: ok over listed. `0/0` with no server (`C:ctui/plugins/mcp/index.tsx:59`) |
| Title, folded | In progress, failed, sign in, connecting, then `×22` muted for all calls. Connected and off have no item (`O:src/plugins/mcp/tally-items.ts:22-42`, `O:src/plugins/mcp/server-states.ts:17-23`) | In progress, ok, auth, connecting, down, off (`C:ctui/plugins/mcp/index.tsx:66-74`) |
| Which servers have a row | A server with a call, a problem, or a connection in progress (`O:src/plugins/mcp/server-list.ts:62-63`) | Each server with tools this session, and each disabled server |
| Server | State mark, 2 spaces, name in base, state text, 2 spaces, `+` or `−` in muted (`O:src/plugins/mcp/server-row.tsx:20-26`) | State mark, 2 spaces, name in main, `<source> · <state text>` (`C:ctui/plugins/mcp/index.tsx:35-56`) |
| Server that cannot open | A space in the place of the sign, so the texts align (`O:src/plugins/mcp/server-row.tsx:8-9`) | None |
| Call in progress | The in-progress mark in warning. The state text stays | The sweep in the color of the state. The state text stays |
| Error text, open | Muted, wrapped by word, indent 3 (`O:src/plugins/mcp/server-item.tsx:38-45`) | None |
| Tool, open | No mark, indent 3. Name in muted, or warning while it runs. At the right: `@<agent>` muted, `1 failed` error, `×2` muted (`O:src/plugins/mcp/tool-row.tsx:12-27`) | None |
| Sequence | Problems, then calls in progress, then the others. Each group is A to Z (`O:src/plugins/mcp/server-list.ts:48-53,72`) | A to Z, off servers last (`C:ctui/hooks/mcp.ts:104-107`) |
| Closed list | Blank row, `3 not used` muted, `+` or `−` (`O:src/plugins/mcp/body.tsx:61-69`) | None |
| Unused server | State mark, name in muted, `project · 23 tools` muted, or `user · off` with `off` in faint. Gap 1 (`O:src/plugins/mcp/other-server-row.tsx:9-37`) | An off server: the same mark, name in main, `<source> · off` in muted |

| State | OpenCode mark, text and color (`O:src/plugins/mcp/server-states.ts:26-52`) | ctui today (`C:ctui/plugins/mcp/index.tsx:11-21`) |
|---|---|---|
| Connected | `U+F05E1` success, `×3` calls in muted | `U+F05E1` success, `7 tools` in muted |
| Needs sign-in | `U+F0028` warning, `sign in` in warning | `U+F0028` warning, `needs auth` in warning |
| Connecting | `U+F043E` warning, `connecting` in warning | Same |
| Failed | `U+F0159` error, `failed` in error | `U+F0159` error, `down` in error |
| Off | `U+F0377` faint, `off` in **faint** | `U+F0377` faint, `off` in **muted** |

| Other state | OpenCode | ctui today |
|---|---|---|
| No server in the config | `no MCP servers` muted (`O:src/plugins/mcp/body.tsx:57-59`) | An empty body |
| No server with a row | `no calls yet` muted, then the closed list | Not applicable |
| No server list | `no calls yet`, no numbers in the title | Not applicable |
| Narrow | The name cuts first | The name cuts first |

**A ctui mismatch to correct in the build:** folded, ctui counts a busy server two times, in the in-progress item and in its state item. The code and `C:tests/mcp-sidebar.test.tsx:181-186,627-657` agree on that. The comment at `C:ctui/plugins/mcp/index.tsx:64-65` and the `mcp` entry in `C:MEMORY.md` say the opposite. OpenCode counts such a server one time (`O:src/plugins/mcp/tally-items.ts:27-29`).

## 10. Agents & shells

| Row | OpenCode | ctui today |
|---|---|---|
| Title, expanded | `3 running` muted. Nothing when nothing runs (`O:src/plugins/agents/agents.tsx:93-100`) | `3 running` muted, also `0 running` (`C:ctui/plugins/agents/index.tsx:84`) |
| Title, folded | The moving mark with no count, `U+F06A9` and subagents in muted, `U+F018D` and shells in muted, `U+F0159` and failed in error (`O:src/plugins/agents/tally-items.ts:7-17`) | Running, completed, other ends, each with a count (`C:ctui/plugins/agents/index.tsx:88-102`) |
| Subagents heading | `U+F06A9`, `subagents` and the full count at the right, all muted (`O:src/plugins/agents/group.tsx:20-24`, `O:src/plugins/agents/icons.ts:2-3`) | None: one tree for all kinds |
| Running subagent | Mark, 2 spaces, name in base. At the right: agent name (maximum 10 columns), 2 spaces, time, all muted (`O:src/plugins/agents/subagent-row.tsx:34-43`, `O:src/plugins/agents/agent-name.ts:4-9`) | Mark, 2 spaces, name in main. At the right: `<type> · <time>` muted (`C:ctui/plugins/agents/index.tsx:69-80`) |
| Nested subagent | `└ ` faint, with 2 more columns for each level below the first (`O:src/plugins/agents/subagent-row.tsx:21-26`) | `└ ` **muted**, indent 2 for **each** level (`C:ctui/plugins/agents/index.tsx:70-72`) |
| Shells heading | Blank row above it when subagents show. `U+F018D`, `shells`, the count, all muted (`O:src/plugins/agents/body.tsx:49-68`) | None |
| Shell | Mark, 2 spaces, command in base, `@<agent>` when a subagent owns it, 2 spaces, time (`O:src/plugins/agents/shell-row.tsx:18-34`) | Mark, 2 spaces, command in main, `shell · <time>`. A held owner puts it below that agent |
| Ended row | Blank row, `5 ended` muted, ` · 1 failed` error, `+` or `−` (`O:src/plugins/agents/ended-list.tsx:32-47`) | None |
| Ended subagent | `U+F0133` success, `U+F0159` error or `U+F0377` faint. Name in muted, `general · 3m 11s` muted (`O:src/plugins/agents/ended-list.tsx:18-22,68-88`) | `U+F0133` or `U+F0159`. Name in main. The row goes after 8 s (`C:ctui/plugins/agents/index.tsx:10,57-62`, `C:ctui/hooks/tasks.ts:249-254`) |
| Failure reason | Its own row, indent 3, in error, cut at the end. It does not count for the row limit (`O:src/plugins/agents/ended-list.tsx:89-96`) | ` · <reason>` muted after the name, and it cuts first (`C:ctui/plugins/agents/index.tsx:61`) |
| Ended shell | No row (`O:docs/users/sidebar-plugins.md:316`) | A row for 8 s |

| Property | OpenCode | ctui today |
|---|---|---|
| Lists | One row limit each for subagents, shells and ended subagents | One cap of 4 for the full tree |
| Pointer on a subagent or a shell | The row background, and the name in base (`O:src/parts/click-item.tsx:19-23`) | No change |
| Sequence | Running: oldest first, with nested ones below. Ended: newest first (`O:src/plugins/agents/work-list.ts:29-74`) | Oldest first, with nested ones below |
| Time | `42s`, `1m 15s`, `1h 05m` (`O:src/duration.ts:5-14`) | Same form (`C:ctui/hooks/format.ts:52-58`) |
| Empty | `nothing running` muted, also above `5 ended` (`O:src/plugins/agents/body.tsx:27-29`) | `nothing running` muted. Folded, it shows this text at the right (`C:ctui/plugins/agents/index.tsx:43-48,99`) |
| Empty, folded | Nothing at the right, or the failed count | `nothing running` |
| No start time | No time shows (`O:src/plugins/agents/subagent-row.tsx:27-30`) | Not applicable |

A Workflow run is a ctui kind with no OpenCode equal (`C:ctui/types/index.d.ts:59-61`).

## 11. Footer

| Part | OpenCode | ctui today |
|---|---|---|
| 1 row, when it fits | `opencode: ` muted, version base, ` │ ` faint, `status-sidebar: ` muted, version base, then the gear (`O:src/sidebar/versions.tsx:31-48`) | `claude cli:` muted, version main, ` │ ` faint, `ctui:` muted, version and `, <theme>` in main (`C:ctui/plugins/versions/index.tsx:23-28`) |
| 2 rows, else | 1 row for each version. This is the usual form in opencode (`O:src/sidebar/versions.tsx:47`) | Same (`C:ctui/plugins/versions/index.tsx:13-21`) |
| Gear | `U+F013` muted at the right edge of the last row, minimum gap 1. Pointer: row background and base (`O:src/sidebar/versions.tsx:25-29,51-70`) | None |
| Theme name | None. 1.0.1 removed `inherit` | Always shows |
| Too long | The version clips with no `…`. The gear stays (`O:src/sidebar/versions.tsx:86`) | `truncate-end` |
| No versions | Not applicable | No footer rows |

## 12. Settings view

OpenCode draws a centered dialog with 56 columns for text (`O:src/settings-view/settings-view.tsx:42`, `O:src/settings-view/row.ts:14`). ctui draws a pane tab over the Sidebar, so it has 38 or 49 columns (`C:ctui/hooks/menu.tsx:161-168`, `C:ctui/hooks/register.tsx:756`).

### Frame

| Row | OpenCode | ctui today |
|---|---|---|
| Title | `Status sidebar settings › Plugins › MCP`: names bold base, ` › ` muted, `esc` muted at the right edge. `esc` closes with a click at each level (`O:src/settings-view/settings-dialog.tsx:33-50`) | `Settings › Plugins › MCP`: names bold main, ` › ` muted. No `esc` (`C:ctui/hooks/menu.tsx:303-311`) |
| Rule | Blank row, `═` faint, blank row | Same (`C:ctui/hooks/menu.tsx:312-314`) |
| List | It scrolls, with a minimum of 3 rows (`O:src/settings-view/level-view.tsx:47-51`) | A short list clips. Themes has its own window |
| Help | Blank row, then 2 fixed rows: the help in muted, and `• changed, reset: <value> (<place>)` in accent (`O:src/settings-view/level-view.tsx:105-108,135-138`) | None |
| Rule | Blank row, `─` faint, blank row (`O:src/settings-view/level-view.tsx:110,139`) | `─` faint, no blank rows (`C:ctui/hooks/menu.tsx:319`) |
| Keys | Key in base, 1 space, action in muted, gap 2. The row wraps (`O:src/settings-view/level-view.tsx:140-157`) | `key:` in main, 1 space, action in muted, ` · ` faint. The row wraps (`C:ctui/hooks/menu.tsx:320-328`) |

### List row

| Part, left to right | OpenCode (`O:src/settings-view/row-view.tsx:53-123`) | ctui today (`C:ctui/hooks/menu.tsx:173-191,205-217`) |
|---|---|---|
| Sign | `› ` faint, base when selected | `›` Button, dim, or normal with the ring |
| Eye, only in Plugins | `U+F06E` success or `U+F070` faint, then **1** space | `U+F06E` success or `U+F070` **muted**, then **2** spaces |
| Label | base, bold when selected | main, or bold **accent** with the ring |
| Move signs | `▲ ` `▼ ` base, only on the selected row | None |
| Changed mark | `• ` accent, base when selected | None |
| Step signs | `‹ ` and ` ›` muted, only when selected. Their space stays | None |
| Value | on is success, off is faint, other values are base, and a value that opens a level is muted with ` ›` | on is success, other values are muted, ` ›` for a level |
| Selected row | The **row background** across the row | No background |
| Pointer | It selects the row. Each part has its own click | Only the `›` Button takes a press |

### Levels

| Level | OpenCode | ctui today |
|---|---|---|
| Top | `Sidebar plugins` `5/6 ›`, `Sequence` `default ›` or `changed ›`, `Sidebar` on or off, `Sidebar mode`, `Reset all` `3 changed` (`O:src/settings-view/top-level.ts:10-85`) | `Plugins` `6/6 ›`, `Themes` `<name> ›` (`C:ctui/hooks/menu.tsx:284-291`) |
| Reset all, after the first `enter` | `enter: reset 3, esc: cancel` in base | None |
| Plugins | One row for each section, with the start state and ` ›` (`O:src/settings-view/plugin-levels.ts:32-59`) | One row for each section, `folded ›` or `expanded ›` |
| One section | `Start state` (last, folded, expanded). `Row limit` for Skills, MCP and Agents & shells. `Toasts` for Agents & shells (`O:src/settings/shared-settings.ts:29-34`, `O:src/plugins/agents/agents.tsx:65-73`) | `Start folded` on or off. `Task tools`, `Toasts`, `Cost`, `Monthly cost` (`C:ctui/hooks/menu.tsx:104-113,227-247`) |
| Themes | None | The filter, `●` accent at the current Theme, `↑ more` and `↓ more` faint, `no match` faint (`C:ctui/hooks/menu.tsx:249-282`) |

| Key | OpenCode (`O:src/settings-view/keys.ts:4-33`) | ctui today (`C:ctui/hooks/menu.tsx:136-141`) |
|---|---|---|
| `↑` `↓` | Selects. It goes around at the ends (`O:src/settings-view/level-view.tsx:58-62`) | Moves. In Plugins, `↓` stops on the last row (`C:MEMORY.md`, the `/ctui` entry) |
| `enter` | Opens, or gives the next value. `space` does the same | Opens, changes or picks |
| `←` `→` | The previous or the next value | None |
| `x`, `k`, `j` | On and off, move up, move down | The same keys |
| `r` | Resets the row | None |
| `esc` | One level back, or closes | The same |

The view opens with `/status-sidebar`, the command palette, `<leader>k` or the gear (`O:docs/users/settings.md:11-16`). The ctui menu opens with `/ctui`.

## 13. Bugs that opencode-status-sidebar fixed

No issue in that repo has a bug label. Its author found these bugs in reviews and live checks, and corrected them in the pull requests below. Each row names the correction commit.

### Header, title row, lists and colors

| Bug | Correction | What it means for ctui |
|---|---|---|
| An error in a count or a folded summary stopped all sections. Only the body had a boundary. | `5d04ed7` in [Add the M3 base plugin](https://github.com/a1exk-dev/opencode-status-sidebar/pull/56) | ctui has no boundary for each section. New counts and tallies increase the risk. |
| The last expanded section had no blank row after its body. | `99ebed5` in [the same pull request](https://github.com/a1exk-dev/opencode-status-sidebar/pull/56) | `C:ctui/hooks/sidebar.tsx:118` has the same form. The footer gap hides it. |
| Text with no color drew white on a light sidebar. Blank rows had the same bug. | `cf5b94c`, `69e9bca` for [Visible versions footer with theme colors](https://github.com/a1exk-dev/opencode-status-sidebar/issues/58), [pull request](https://github.com/a1exk-dev/opencode-status-sidebar/pull/60) | ctui has the rule already. Give each new Text a role. |
| An empty detail took a column from the name. | `d580014` for [Show state marks and colored content in a title row](https://github.com/a1exk-dev/opencode-status-sidebar/issues/98), [pull request](https://github.com/a1exk-dev/opencode-status-sidebar/pull/102) | It applies when the right text becomes optional, for example a skill with no known source. |
| The second row of a long path started with the slash. | `212ea85` for [Show the path and the git state in the Header](https://github.com/a1exk-dev/opencode-status-sidebar/issues/104), [pull request](https://github.com/a1exk-dev/opencode-status-sidebar/pull/106) | It applies to a path of 2 rows. |
| The accent was weak in 15 of 25 themes, so the hovered row and the selected row were hard to see. State colors were weak in 8. | `e9321a1` for [Correct colors with too little contrast](https://github.com/a1exk-dev/opencode-status-sidebar/issues/240) and [Show a background on the selected row](https://github.com/a1exk-dev/opencode-status-sidebar/issues/241), [pull request](https://github.com/a1exk-dev/opencode-status-sidebar/pull/243) | ctui uses the accent for these two rows. A row background needs a color that `inherit` can give. |

### Context and Speed

| Bug | Correction | What it means for ctui |
|---|---|---|
| Context asked for the limit of a different workspace and showed `no limit known`. | `4df7399` for [Spec: the context Sidebar plugin](https://github.com/a1exk-dev/opencode-status-sidebar/issues/107), [pull request](https://github.com/a1exk-dev/opencode-status-sidebar/pull/110) | No equal: the engine gives `window`. |
| A prompt that waits started a new turn, so the running reply lost its values, bar and timer. | `1eb8f66` for [Spec: the speed stats Sidebar plugin](https://github.com/a1exk-dev/opencode-status-sidebar/issues/111), [pull request](https://github.com/a1exk-dev/opencode-status-sidebar/pull/117) | Start a turn when the engine delivers the prompt, not when the person types it. |
| `~` went away between 2 steps, although the turn still ran. | `1eb8f66`, the same pull request | Take "running" from the turn, not from the last step. |
| A completed revert compared message ids, and removed correct turns. | `7ce5079`, the same pull request | Use the position in the transcript, not the order of ids. |

### Todo

| Bug | Correction | What it means for ctui |
|---|---|---|
| `todowrite is off` showed while a revert hid an existing list. | `9302bc1` for [Spec: the todo Sidebar plugin](https://github.com/a1exk-dev/opencode-status-sidebar/issues/118), [pull request](https://github.com/a1exk-dev/opencode-status-sidebar/pull/123) | Show the "off" text only when the session never had a list. |
| The open list of one session opened the list of the next session. | `6d1b0f3`, the same pull request | Keep open states for each session. `$.state` does that after `/clear` and `/resume`. |

### Skills

All of these are in [Show the used skills in the Sidebar](https://github.com/a1exk-dev/opencode-status-sidebar/pull/132), for [Spec: the skills Sidebar plugin](https://github.com/a1exk-dev/opencode-status-sidebar/issues/124).

| Bug | Correction | What it means for ctui |
|---|---|---|
| A call with the address of an MCP skill gave a second row for the same skill. | `9cdd32e` | Bring each name form to one id before you count. |
| A continued subagent kept the name of its first agent. | `7764df0` | Take the agent at the time of the load. |
| Skills went away when the host dropped old messages, or after a failed request. | `0d35bb3`, `ee1e754`, `f59bc1e` | Keep what the live events gave. Do not replace it with a shorter read. |
| A skill in an unfinished reply stayed absent or in progress. | `7a7fd9d` | Read again when the reply ends. |
| The skills of a subagent that continued out of sight stayed absent. | `ec25db2` | Count subagent work that arrives late. |
| A return to a session sent one request for each subagent at the same time. | `2bfcdae` | Load subagent histories one after the other. |

### MCP

| Bug | Correction | What it means for ctui |
|---|---|---|
| The full tool list of a server closed when the server moved below the row limit. | `5ef410f` for [Spec: the MCP Sidebar plugin](https://github.com/a1exk-dev/opencode-status-sidebar/issues/133), [pull request](https://github.com/a1exk-dev/opencode-status-sidebar/pull/141) | Keep the open state by server name, outside the row. |

### Agents & shells, and toasts

The first four are in [Show the agents and shells in the Sidebar](https://github.com/a1exk-dev/opencode-status-sidebar/pull/151), for [Spec: the agents and shells Sidebar plugin](https://github.com/a1exk-dev/opencode-status-sidebar/issues/142).

| Bug | Correction | What it means for ctui |
|---|---|---|
| The body and the two title forms kept separate lists of hidden subagents. A fold showed removed rows again. | `1c31d15` | Give the body, the count and the tally one source. |
| A shell whose owner was not loaded had no `@<agent>`. | `7a2512f` | Give a form for an unknown owner. |
| The toast of a shell that moved to the background had the wrong time. The toast of an older shell was absent. | `9f73c4e` | Select one start time for the toast and one for the row. |
| The output view showed the rest of a cut escape sequence, for example `31m`. | `cb435e4` | It applies if ctui shows shell output. |
| Each new toast replaced the previous one, so option warnings did not show. | `57e8ec1` for [Spec: M4 settings view](https://github.com/a1exk-dev/opencode-status-sidebar/issues/163), [pull request](https://github.com/a1exk-dev/opencode-status-sidebar/pull/174) | ctui has one toast queue. Send all new toasts through it. |

### Settings view

The first four are in [Add the settings view](https://github.com/a1exk-dev/opencode-status-sidebar/pull/175), for [Spec: M4 settings view](https://github.com/a1exk-dev/opencode-status-sidebar/issues/163).

| Bug | Correction | What it means for ctui |
|---|---|---|
| `Reset all` could ask for a reset of 0 settings. | `c4c95a4` | End the question when nothing is left to reset. |
| The wheel moved the selected row out of the list, and a key then changed a row that did not show. | `3c3eff9` | Keep the ring on a visible row. |
| One column after the move signs ignored a click. | `788181f` | Give each column of a clickable row an owner. |
| The Plugin did not start in the real host, because the test host was too permissive. | `6bfc8b6` | A mock is not proof. Run a live check for the menu. |
| A move and a move back deleted the saved position of an absent section. | `1689a77` for [Spec: M6 API for External Sidebar plugins](https://github.com/a1exk-dev/opencode-status-sidebar/issues/189), [pull request](https://github.com/a1exk-dev/opencode-status-sidebar/pull/191) | ctui drops unknown ids when it reads `order` (`C:ctui/hooks/config.ts:49-53`), so the next saved move loses them. |

### Limits that opencode-status-sidebar kept

- A second click on `▼` at the same position does not move the same row again, because the row moved away from the pointer (`O:docs/users/settings.md:50`).
- A shell that an external signal stops gives the toast `Shell done`, because opencode gives no exit code ([pull request](https://github.com/a1exk-dev/opencode-status-sidebar/pull/151), "Known limits").
- A corrected warning color can be close to the error color, for example in `matte-black` ([pull request](https://github.com/a1exk-dev/opencode-status-sidebar/pull/243), "Evidence").

## 14. Not verified

- No live run of either sidebar was made for this file.
- The ctui result when one section throws, and when the git counts are wider than the row.
- Whether Claude Code can draw a row background on hover, a click on a list row, a strikethrough or a wrapped name in the Sidebar. Other tickets of [the map](https://github.com/a1exk-dev/claude-tui/issues/502) own these questions.
