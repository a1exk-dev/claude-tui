# The Sidebar marks follow OpenCode, with two exceptions

Status: decided on 2026-12-30, built in part. Not built yet: the Todo mark that stands still between turns, the motion and the failure of a skill load (the code still follows ADR 0002), and the icons of subagents, shells and Workflow runs.

The Sidebar takes its marks and its motion from [opencode-status-sidebar](https://github.com/a1exk-dev/opencode-status-sidebar) 1.0.1, so that a person who uses both tools learns one set of signs. Motion means that work runs now, and red means a failure. The human kept two ctui choices: each moving row has its own clock, and a moving MCP row has the color of its server state.

## Motion

- The moving mark keeps its 8 frames at 100 ms. There is no cap on moving rows, and no two rows share a clock (ADR 0001).
- The mark also moves in a folded title. The title row is one `Client`, and it can run its own frame timer. A live check must confirm the motion and the click first. If the check fails, the folded mark stays still.
- A Todo mark moves only while the main turn runs. A subagent in the background does not count, because ctui cannot know which item it works on. When the main turn does not run, the item has the still mark, `U+F0AA3` in `warning`.
- A skill moves while it loads. The mark says that the skill loads, not that Claude works with it, because Claude Code does not tell when the work with a skill ends. A skill that a person types as `/name` appears only after its load.
- With the reduced-motion setting of Claude Code, each moving mark becomes the still mark. A live check confirmed that a `Client` reads the setting, also after a change during the session.

## Marks

| State | Mark | Role |
|---|---|---|
| Done | `U+F0133` | `success` |
| Waiting | `U+F0130` | `faint` |
| Failed: a task, a server or a skill load | `U+F0159` | `error` |
| Stopped: a killed or interrupted task, a server that is off | `U+F0377` | `faint` |
| Server connected | `U+F05E1` | `success` |
| Server needs sign-in | `U+F0028` | `warning` |
| Server connecting | `U+F043E` | `warning` |
| In progress, moving | `U+F0A9E` to `U+F0AA5` | `warning`. An MCP row uses the role of its server state |
| In progress, still | `U+F0AA3` | The role of the moving mark |

The mark in a folded MCP title is always `warning`, because it stands for all servers.

## Icons

An icon tells what an item is, not its state. Each icon is `muted`, so it does not compete with a mark.

| Item | Icon |
|---|---|
| Skill of the user | `U+F0013` |
| Skill of the project | `U+F0256` |
| Built-in skill | `U+F01A7` |
| Skill of an MCP server | `U+F1425` |
| Skill of a plugin | `U+F0A66` |
| Synced skill | `U+F0163` |
| Skill with a different source | `U+F1A27` |
| Subagents | `U+F06A9` |
| Shells | `U+F018D` |
| Workflow runs | `U+F04AA` |

OpenCode has no icon for a plugin, a synced skill or a Workflow run, so ctui selects these three.

## Considered options

- One clock for all marks, as in OpenCode. The human saw moving rows live in ctui, and rows in lockstep read as a machine.
- `warning` for each moving MCP mark, as in OpenCode. The row then loses the color of its server state while a call runs.
- Skills as a log that never moves (ADR 0002). We did this, and dropped it: a load has a start and an end that ctui can read, and a failed load showed nothing.
- A still mark in a folded title. We did this because one `Client` cannot hold a second one. The timer of the title row makes the second one unnecessary.
- The `error` circle for each end that is not a success. A shell that the person stopped then looked like a failure.
