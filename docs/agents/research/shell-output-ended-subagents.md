# Shell output and ended subagents: what a mod can read (Claude Code 2.1.292 and 2.1.300)

Scope: the research ticket [Can ctui show shell output and ended subagents?](https://github.com/a1exk-dev/claude-tui/issues/506). The wanted behavior is that of opencode-status-sidebar 1.0.1: a dialog with the live output of a background shell, and a list of the ended subagents that opens each transcript.

## 1. Result

**Yes for both, with two limits.** No session ran for this research, so section 7 lists the live checks that stay open.

- **Shell output: available on the support floor and on the pin.** Claude Code writes the output to one file for each shell. A mod reads that file while the shell runs. No event sends the output, so the mod must poll.
- **Ended subagents: available, but ctui must keep them.** `$.agent.list()` drops an ended subagent after about 30 s. Type, parent, end state, reason and run time come from events that ctui already hooks.
- **Open a transcript in the main view: pin only.** `$.ui.view({ agentId })` came in 2.1.300. It refuses a subagent that Claude Code dropped, thus most ended subagents.
- **Read a transcript as data: floor and pin.** `$.session.messages({ agentId })` gives the messages of a running or an ended subagent of the current session. ctui can draw them in its own pane.
- **The present click path of the Sidebar cannot open a transcript.** A Sidebar row posts its click from a `Client` module, which arrives as `ui.message`. The pin accepts `$.ui.view` only below `ui.press`, `ui.input`, `ui.select`, or a prompt or command of the person.

## 2. Sources

- **DTS-300**, **TOOLS-300**: `vendor/claude-code-types/claude-code/index.d.ts` and `vendor/claude-code-types/claude-code-tools/index.d.ts`, the pin.
- **DTS-292**, **TOOLS-292**: the same files in `vendor/claude-code-types-floor/`, the support floor.
- **BIN-300**, **BIN-292**: the engine code in `@anthropic-ai/claude-code-linux-x64` at each version, read as text and not run. It is not an API: recheck it on a version bump. No code of a bundled mod was a source.
- **DOC:page**: `https://code.claude.com/docs/en/<page>`, read on 2026-12-30. The docs describe the newest version, not the pin.
- **LOCAL**: the names, sizes, field names and last-line patterns of files that existed on one Linux computer. Versions 2.1.336 to 2.1.358 wrote almost all of them, so they do not prove the pin.
- **MEM**: `MEMORY.md`, by entry title. **TASK**: [toasts-agents-shells.md](toasts-agents-shells.md). **LIST**: [agent-list-idle.md](https://github.com/a1exk-dev/claude-tui/blob/research/agent-list-idle/docs/agents/research/agent-list-idle.md), with live probes on 2.1.300 and 2.1.325.

Each claim is **typed** (in the typings), **documented**, **probed** (an earlier live run), **code** (read in the engine code), or **unverified**.

## 3. Background shells

| Value | Available | Event, call or file | Type | Floor 2.1.292 | Pin 2.1.300 | Limits | Best substitute |
|---|---|---|---|---|---|---|---|
| Shell id | Yes | `tool.call` Bash result, `backgroundTaskId` | `string?` | Yes, TOOLS-292 L4350 | Yes, TOOLS-300 L4459 | Absent for a shell in the foreground | None needed |
| Output path at the start | Yes, as text | `tool.call` Bash result, `text`: `Output is being written to: <path>` | `string?` (`text`, DTS-300 `ToolCallResult` L13312) | Yes, BIN-292 | Yes, BIN-300 | No typed field has the path on either version. The sentence is engine text | The `<output-file>` tag of the end notification, too late for live output |
| Live output | Yes, by poll | `$.fs.stat(path)` for `size`, then `$.fs.read(path)` | `FsStat`, `string` | Yes, DTS-292 L3214, L3293 | Yes, DTS-300 L3325, L3404 | `$.fs.read` rejects a file over 4 MiB and has no offset. No change event | `$.process.run(['tail', '-c', '65536', path])` for a large file |
| Command | Yes | `tool.call` Bash input, `command` | `string` | Yes | Yes | ctui keeps only the first line today | None needed |
| Start time | Yes, own clock | `$.clock.now()` at the Bash result | `number` | Yes | Yes | For a shell that moved to the background, this is the time of the move | Read the clock before `next(e)` to get the start of the command |
| End: completed or failed | Yes | Task notification, `<status>` | Text, not typed | Yes, BIN-292 | Yes, probed | The door is different for each case, see below | The last line of the output file |
| Exit code | Yes | Task notification, `<summary>`: `(exit code N)` or `failed with exit code N` | Text, not typed | Yes, BIN-292 | Yes, BIN-300 | A stopped shell has none. The status can be `completed` with a code that is not 0, for example `grep` with no match (LOCAL) | The last line of the output file |
| End: killed by Claude | Yes | `tool.call` TaskStop result, `task_id` | `string` | Yes, TOOLS-292 L5290 | Yes, TOOLS-300 L5409 | No notification comes | The last line of the output file |
| End: killed by the person in `/tasks` | Late | `session.append`, door `delivery`, `queued_command` | Text, not typed | Unverified | Probed on 2.1.288 | It comes only with the next prompt | The last line `[killed]` of the output file, at once |
| End: time limit or low memory | Yes | Task notification: `killed`, and `stopped after reaching its background time limit` or `stopped because the system is running low on memory` | Text, not typed | Yes, BIN-292 | Yes, BIN-300 | A local interactive session has no time limit | Show `Killed` |
| Subagent that started the shell | Yes | `tool.call` Bash input, `agentId` | `string?` | Yes, `AgentLoop` | Yes, DTS-300 `AgentLoop` | Absent on the main loop. Teammates and workflow agents have ids that ctui does not hold | None needed |

### Where the output file is

```text
<temp>/claude-<uid>/<cwd-slug>/<session-id>/tasks/<shell-id>.output
```

- `<temp>` is `/tmp` on Linux and `/private/tmp` on macOS, or `CLAUDE_CODE_TMPDIR` (DOC:claude-directory, DOC:env-vars). The docs say that the output goes to a file, but they do not give this layout (DOC:interactive-mode, "How backgrounding works"). The layout is **LOCAL** and **code** (BIN-292, BIN-300).
- **Do not build this path.** `<session-id>` is the session that was current when the process first needed the folder. Claude Code keeps that folder for the life of the process, also after `/clear` and `/resume` (**code**, BIN-292 and BIN-300, `outputDir`). LOCAL agrees: of 307 background shells, 286 wrote below a session id that is not the id of their transcript. Take the path from the Bash result text.
- The path in the text and the path in the notification are the same file. In a later version, the record has a typed-looking field `backgroundOutputPath` (**LOCAL**, 2.1.336 and later). It is in neither set of vendored typings, so ctui can read it only as an optional first choice.
- For a subagent, the folder has `<agent-id>.output`, a symbolic link to the transcript of the subagent (**LOCAL**). It is not shell output.
- A session that writes nothing to disk has no output file (**code**, BIN-300).

This regular expression finds the path in the four sentences that BIN-292 and BIN-300 write. They cover a command that Claude started in the background, Ctrl+B, a timeout, and a move for a waiting message:

```ts
/Output is being written to: (.+?\.output)/
```

### How to read the output while the shell runs

1. Poll only while the dialog is open. The OpenCode dialog reads each second.
2. Call `$.fs.stat(path)`. When `size` did not change, read nothing.
3. When `size` is 4 MiB or less, call `$.fs.read(path)` and keep the last 64 KiB.
4. When `size` is more than 4 MiB, run `tail -c 65536` through `$.process.run`. Windows has no `tail`. From 2.1.326, `$.fs.read(path, { offset, length })` reads a part (DOC:plugins/mods/reference, "Limits"). The floor and the pin do not have this option (DTS-292 L4946, DTS-300 L5097).
5. Remove the escape sequences before you draw the text. In LOCAL, 1 of 107 output files had them.

Claude Code stops a command when its output passes 5 GB (DOC:tools-reference). LOCAL had no output file over 4 MiB, thus the `tail` case is rare.

### The last line tells the end

Claude Code adds one line to the output file when the shell ends (**code**, BIN-292 and BIN-300):

```text
[exited with code 3]
[killed]
```

LOCAL agrees: 99 of 107 output files end with one of these lines. The other 8 had no such line, and a running shell or a stopped process can explain them. **unverified**

This line gives the state and the exit code to the dialog without a notification. It also shows a kill from `/tasks` immediately, which no event does. A command can print the same line itself, so treat it as an end only together with a file that no longer grows, and let a notification win.

### Which end signal comes

MEM, "Task ends come from notifications and the agent list", holds the full rules. In short:

- A shell of the main loop raises `prompt.submit` with origin kind `task-notification`.
- A shell of a subagent raises only `session.append`, door `prompt`, with `agentId`.
- ctui already hooks both. ctui has no state `Timed out`, because a notification gives `killed` for a time limit. The summary text tells the cause.

### Which states of the OpenCode dialog ctui can show

| OpenCode state | ctui |
|---|---|
| `Running` | Yes |
| `Exited · code 3` | Yes |
| `Exited`, no code | Yes: the last line reads `[exited with code unknown]` |
| `Timed out` | Only from the summary text, and only in a session with no person |
| `Killed` | Yes |

## 4. Subagents

| Value | Available | Event, call or file | Type | Floor 2.1.292 | Pin 2.1.300 | Limits | Best substitute |
|---|---|---|---|---|---|---|---|
| Id | Yes | `agent.spawn` result, `agentId` | `string?` | Yes, DTS-292 L401 | Yes, DTS-300 L422 | Same string in each later event | None needed |
| Agent type | Yes | `agent.spawn`, `subagentType`; `$.agent.list()`, `type` | `string` | Yes, DTS-292 L125 | Yes, DTS-300 L125 | None | None needed |
| Name of the task | Yes | `agent.spawn`, `description` | `string` | Yes | Yes | None | None needed |
| Parent | Yes | `agent.spawn`, `parentAgentId`; `$.agent.list()`, `parentId` | `string?` | Yes | Yes | Absent when the main loop started it | None needed |
| End state | Yes | `$.agent.list()` status, the task notification, or absence from the list | `AgentStatus` | Yes, DTS-292 L539 | Yes, DTS-300 L566 | `completed` is not final. A foreground subagent only leaves the list | The `reason` of `turn.complete` |
| Failure reason, short | Yes | `classic.StopFailure`, `error` | `SDKAssistantMessageError` | Yes, DTS-292 L12030 | Yes, DTS-300 L12668 | A fixed set of words | None needed |
| Failure reason, full | Yes | `classic.StopFailure`, `error_details` and `last_assistant_message`; notification `<summary>` | `string?` | Yes | Yes | Both fields are optional. Which one holds the text of the API error is **unverified** | The short reason |
| Refusal reason | Yes | `turn.complete`, `refusal.explanation` | `string` or `null` | Yes, DTS-292 L13196 | Yes, DTS-300 L13969 | No probe saw a refusal | `refused` |
| Run time of the last run | Yes | `turn.complete`, `durationMs`, with `agentId` | `number` | Yes, DTS-292 `TurnCompleteFields` L13142 | Yes, DTS-300 L13911 | One run only. A run that waits on its own shell gives more than one turn | ctui's own clock; `<duration_ms>` in the notification |
| Time since the start | Yes, own clock | `$.clock.now()` at `agent.spawn` | `number` | Yes | Yes | No API gives a start time (TASK, section 3.1) | None needed |
| A new run of an ended subagent | Partly | `agent.spawn` with `resume.agentId` | `{ agentId: string }?` | **No** | Yes, DTS-300 L387; from 2.1.299 | None on the pin | `$.agent.list()` that reads `running` again, or `turn.start` with `agentId` |
| Path of the transcript file | Yes | `classic.SubagentStop`, `agent_transcript_path` | `string` | Yes, DTS-292 L12164 | Yes, DTS-300 L12809 | It fires for no failed subagent (MEM) and no interrupted foreground subagent (LIST, section 11). For `web-fetch`, only managed hooks run (DOC:hooks) | Build it: `<transcript_path without .jsonl>/subagents/agent-<id>.jsonl` (DOC:sub-agents) |
| Transcript as data | Yes | `$.session.messages({ agentId })` | `SessionMessage[]` or `{ deny }` | Yes, DTS-292 L11129 | Yes, DTS-300 L11667 | The newest 4096 entries. No Workflow agent and no teammate in another process | `$.fs.read` of the transcript file |
| Transcript in the main view | Pin only | `$.ui.view({ agentId })` | `UiViewResult`: `{ deny?: string }` | **No**, the method is not in DTS-292 | Yes, DTS-300 L2636 | See below | A ctui pane that draws `$.session.messages({ agentId })` |

### How long Claude Code keeps an ended subagent

- `$.agent.list()` names an ended background subagent for about 30 s, then drops it (LIST, section 10, **probed** on 2.1.300 and 2.1.325). It drops a foreground subagent as its Agent call returns.
- ctui removes an ended row after 8 s (`ENDED_MS` in `ctui/hooks/tasks.ts`). The list of the ended subagents must thus live in the state of ctui. No call returns it.
- The transcript file stays until the retention sweep, 30 days by default (DOC:sub-agents, "Resume subagents").

### How to open a transcript

**On the pin, for a subagent that the list still names**, `$.ui.view({ agentId })` does what a click in the OpenCode sidebar does. `$.ui.view({})` goes back to the main conversation (DTS-300 L2616 to L2636). The Sidebar stays, because a site stays where it is on a switch (DTS-300 `SiteView`, L12335). OpenCode draws no sidebar there.

The call answers `{ deny }` in these cases (**code**, BIN-300):

| `deny` | When |
|---|---|
| `not person-initiated` | The call does not answer the input of the person |
| `no agent under that id` | Claude Code dropped the subagent, about 30 s after its end |
| `that agent is not one the tasks list shows` | An internal agent, or one that Claude Code already marked for removal |
| `that agent has ended`, `that agent's transcript is not in this session` | A teammate |
| `the view moved meanwhile`, `no main view here` | A different switch, or no terminal view |

**The click must be a `Button` press.** ctui draws its Sidebar controls as `Client` modules that post to `ui.message` (`ctui/hooks/press.tsx`, `ctui/hooks/foldrow.tsx`). BIN-300 counts only these events as input of the person: `ui.press`, `ui.input`, `ui.select`, and `prompt.submit`, `command.run` or `ui.scroll` from the person. From `ui.message`, the engine code gives `not person-initiated`. The typings say "a press, a pick, their prompt or command" (DTS-300 L2624), which agrees.

- From 2.1.295, a `Button` takes strings and `Text` elements as children, so a full row can be one button (DTS-300 `ButtonProps` L1093, DOC:plugins/mods/reference).
- On the floor, a `Button` takes one string (DTS-292 L1060). The floor has no `$.ui.view`, so this limit has no effect on this feature.
- A `Button` child cannot be a `Client`. The moving mark of a running row is a `Client`, so it must stay beside the button, not in it.

**On the floor, and for a dropped subagent on each version**, ctui draws its own pane:

1. Call `$.session.messages({ agentId })`. For an ended subagent, it reads the saved transcript of the current session (DTS-300 L2791 to L2824; **code**, BIN-292 and BIN-300).
2. Draw the text and the tool calls. The entries have `role`, `text`, `toolUses` and `toolResults`, and no times.
3. While the subagent runs, read the messages again on a timer or at each `turn.step` with that `agentId`.

`$.fs.read` of the transcript file is the weaker path. It rejects a file over 4 MiB, and 58 of 2,067 LOCAL transcripts were larger.

From 2.1.319, `/tasks` has the row `Earlier in this session`, which opens ended subagents (DOC:sub-agents, changelog). The floor and the pin do not have it. Whether `$.ui.view` in these versions also opens a dropped subagent is **unverified**.

## 5. After `/clear` and `/resume`

`$.state` is empty after each of the two commands (DOC:plugins/mods/interface). A module variable survives them, because the process and the mod continue.

| Value | After `/clear` | After `/resume` in the same process | After a restart with `--resume` |
|---|---|---|---|
| Running shell | Continues. ctui already carries the row (MEM) | Continues, same carry | Gone. Claude Code writes a note that it did not finish (DOC:sessions) |
| Output path and file | Valid: the folder does not change. Carry the path with the row | Valid, same carry | The file can still exist, but ctui must find its path in the old transcript. A restart of the computer can delete it (DOC:claude-directory) |
| Running background subagent | Continues, and the list still names it (LIST, section 10) | Same | Gone |
| Ended subagents that ctui holds | Lost, unless ctui copies them in `session.end` as it does for the running rows | Lost for the session that you leave. Rebuild those of the resumed session | Rebuild |
| Type, name, parent | In the copy | Main rows of `$.session.messages()`: Agent `toolUses` with `agentId` and `input` (DTS-300 L13782, DTS-292 L13025). Read `$.session.messages({ agentId })` for the nested ones | Same |
| End state and reason | In the copy | Partly: the task notification rows in the transcript. An end during a turn is an attachment, which is not a message, so it can be absent. `/resume` also adds false `stopped` rows (MEM) | Same |
| Run time | In the copy | Partly: `toolUses[].durationMs` for a foreground subagent, `<duration_ms>` in the notification for a background subagent | Same |
| `$.session.messages({ agentId })` | For a subagent of the old session: **unverified**. The engine code looks in the folder of the current session, so expect `{ deny }` after the 30 s | Works for the subagents of the resumed session (**code**, not run) | Same |
| `$.ui.view({ agentId })` | Works while the list names the subagent | Same | `no agent under that id` (**code**, not run) |

Two more facts apply to a rebuild:

- `$.session.messages()` gives the newest 4096 messages. MEM, "The `skills` Sidebar plugin lists every `skill.prompt`", records that a rebuild misses the rows before a compaction.
- Each transcript has a file `agent-<id>.meta.json` beside it. The docs name the file (DOC:sub-agents). LOCAL files have `agentType`, `description`, `parentAgentId`, `toolUseId` and `finished`. They have no end state, reason or time. Only versions 2.1.336 and later were seen to write `finished`, and the pin's fields are **unverified**.

## 6. What this means for the design

1. **The output dialog can work on the floor.** Build it as a ctui pane, not as a transcript view: `$.ui.view` shows subagents only.
2. **Add the output path to the shell row** at the Bash `tool.call` result, and carry the path across `/clear` and `/resume`. When the text has no path, draw the row with no click.
3. **Use the last line of the output file as an extra end signal.** It closes the gap for a kill from `/tasks` while the dialog is open.
4. **Keep the ended subagents in the state of ctui**, separate from the 8 s rows, with the fields of section 4.
5. **Choose how to open an ended subagent.** One path for all cases is a ctui pane with `$.session.messages({ agentId })`: floor, pin, running and ended. `$.ui.view` gives the real view, but only on the pin, only for about 30 s after the end, and only from a `Button`.
6. **A higher floor helps little.** 2.1.300 adds `$.ui.view` and `resume`. It does not remove the 30 s limit.
7. **Decide what `/clear` does to the ended list.** ctui can keep the rows, but their transcripts can then refuse to open.

## 7. Live checks that stay open

Each check needs a signed-in session. Use the live-check harness, a small probe mod that writes a log, and the lowest-cost model. Run each check on 2.1.300. Run checks 1, 3 and 5 also on 2.1.292.

1. **Output path and live read.** Start `for i in 1 2 3; do echo $i; sleep 2; done; exit 3` in the background. Log the `text` of the Bash result, then `$.fs.stat` and `$.fs.read` each 500 ms. Expect a path, a size that grows, and the last line `[exited with code 3]`. Repeat from a subagent.
2. **Kill from `/tasks`.** Start `sleep 60` in the background and stop it in `/tasks`. Expect `[killed]` in the file before the next prompt.
3. **Read an ended subagent.** Run one short background subagent. Call `$.session.messages({ agentId })` while it runs, 5 s after its end, and 60 s after its end. Expect messages each time.
4. **`$.ui.view` from the Sidebar.** Call it from a `Button` press and from a `Client` post, for a running subagent, then 5 s and 60 s after its end. Expect `{}` from the press for the first two, `no agent under that id` for the third, and `not person-initiated` from each post. Also check that the Sidebar stays docked.
5. **`/clear` and `/resume`.** Start a background shell and a background subagent, then run `/clear`. Start a second shell. Expect both output files in the same folder. Call `$.session.messages` with the old agent id at once and 60 s after its end. Then run `/resume` to the first session and call it again.
6. **Failure text.** Give a subagent a model id that does not exist, and log all fields of `classic.StopFailure` and the notification. This shows which field has the full reason.
