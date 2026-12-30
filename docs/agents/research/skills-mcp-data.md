# Data that the `skills` and `mcp` Sidebar plugins can read

Research for [Which data can Skills and MCP read in Claude Code?](https://github.com/a1exk-dev/claude-tui/issues/505), read on 2026-12-30. The Support floor is Claude Code 2.1.292 and the pin is 2.1.300. No live session ran for this file.

## Result

- On the floor and on the pin, a mod can read almost all the wanted values. The two hard gaps are the live state of an MCP server and its full error text.
- Claude Code **2.1.333** adds a read-only list of all MCP servers with 5 states: `$.state.get({ plugin: 'engine', key: 'servers' })`. It is above the floor and the pin. It has no error text and no tool count.
- On the floor and the pin, a failed server and its error show only in text or data that Claude Code makes for the model. That needs tool search and a model request. In 2.1.300 the error has a limit of 200 characters for each part.
- Calls, failed calls, and the subagent of each call are complete for a live session, on the floor also.
- A failed skill load and a load in progress show on the `tool.call` of the `Skill` tool. A skill that the person types has no failure event with a type.
- A preloaded skill of a subagent has no event that names the subagent.

## Sources and labels

| Key | Source |
| --- | --- |
| P | `vendor/claude-code-types/claude-code/index.d.ts` (2.1.300). `P:194` is line 194. |
| F | `vendor/claude-code-types-floor/claude-code/index.d.ts` (2.1.292) |
| PT, FT | `claude-code-tools/index.d.ts` in the same two folders |
| N | [`claude-code.d.ts` at commit `e266afdac4`](https://github.com/anthropics/claude-code/blob/e266afdac4/mods/types/claude-code.d.ts), 2026-12-29, newer than the pin |
| B | The text of the 2.1.300 Linux binary from npm. It is **bundle-only**: Claude Code does not document it, and each version can change it. |
| Docs | Pages of `code.claude.com/docs/en`, linked in place |

**Inference** marks a conclusion that no source states. **Unverified** marks a point that only a live check can settle. "Live checks that remain" lists these points.

## Skills

| Value | Available | Event or call, and type | Floor 2.1.292 | Pin 2.1.300 |
| --- | --- | --- | --- | --- |
| Description | Yes | `$.command.list()` → `CommandInfo.description: string`. Also `skill.prompt` → `e.frontmatter.description` | Command list only (F:1722, F:3036) | Both (P:1765, P:3147, P:12406) |
| Available skills that the session did not use | Yes | `$.session.usage({ breakdown: 'summary' })` → `context.breakdown.skills.skillFrontmatter: ContextSkill[]`, less the used names | Yes (F:2227, F:2251, F:10848) | Yes (P:2270, P:2294, P:11326) |
| Load in progress | Yes, for the `Skill` tool | `tool.call` with `e.tool === 'Skill'`, open until `next(e)` settles | Yes (F:12584, FT:682) | Yes (P:13276, PT:691) |
| Failed load | Yes, for the `Skill` tool | The result of that `tool.call`: `isError: true` with `text`, or `deny`. Also `classic.PostToolUseFailure` → `error: string` | Yes (F:12620, F:7794) | Yes (P:13312, P:7997) |
| Subagent that used a skill | Yes for a `Skill` call. No for a preload | `tool.call` → `e.agentId`, then `$.agent.list()` → `AgentInfo.type`. Also classic tool events → `agent_id`, `agent_type` | Yes (F:194, F:125, F:838) | Yes (P:194, P:125, P:865) |

### Description: limits and substitute

- `$.command.list()` holds "the slash commands the person can run now" (P:3141). A skill with `user-invocable: false` is out of the `/` menu ([frontmatter reference](https://code.claude.com/docs/en/skills#frontmatter-reference)), so this list does not have it (inference).
- `CommandInfo` describes `description` as the one line that the typeahead shows (P:1770). The typings do not say if Claude Code shortens or decorates the line (unverified).
- `CommandSource` has only `builtin`, `plugin`, `user`, and `mcp` (P:1914). It does not separate a skill from a command, or a user skill from a project skill. Join it by name with `skillFrontmatter`.
- `skill.prompt` has `frontmatter`, `source`, `pluginName`, and `path` from 2.1.299 ([changelog, 2.1.299](https://code.claude.com/docs/en/changelog)). On the floor, the event has only `skill` and `text` (F:11809).
- `frontmatter` is `{}` for a built-in skill (P:12450). A file can have no `description`, because all fields are optional ([frontmatter reference](https://code.claude.com/docs/en/skills#frontmatter-reference)).
- `ContextSkill` has no description. It has `name`, `source`, `pluginName`, and `tokens` (P:2270).

Best sequence: `e.frontmatter.description` for a used skill on the pin, then `CommandInfo.description`, then the frontmatter of the `SKILL.md` file through `$.fs.read` (P:3308, F:3197). `e.path` gives the file on the pin. On the floor, the `Base directory for this skill:` line that ctui parses gives the folder. When no source answers, show no description.

### Available skills: limits and substitute

- The `summary` breakdown is local and sends no request (P:12205). Its `skills` field is absent when the session lists none (P:11323).
- `totalSkills` counts the skills of the session, and `includedSkills` counts those in the listing (P:2294). `skillFrontmatter` has one entry for each **listed** skill (P:2308).
- A skill with `disable-model-invocation: true` is not in the model's context ([who invokes a skill](https://code.claude.com/docs/en/skills#control-who-invokes-a-skill)). MEMORY.md records that `skillFrontmatter` does not have it. The command list has it, but cannot prove that it is a skill.
- A nested skill can appear later, when Claude works on files in its folder ([where skills live](https://code.claude.com/docs/en/skills#where-skills-live)). Read the list again during the session.
- A used skill can be missing from the list. Count used and listed names as one set, as opencode-status-sidebar does.

Substitute for the skills that are not listed: the command list, or a scan of the user and project skill folders with `$.fs.list`. The scan does not know `skillOverrides`, plugin state, or built-in skills.

### Load in progress: limits and substitute

- `tool.call` runs around the permission prompt and the tool (P:4044). "In progress" thus includes the time that a skill waits for approval.
- An inline load ends when the tool answers, with `status: 'inline'`. A forked skill holds the call open until its subagent ends, unless `background` is true. In that case the result comes later as a task notification (PT:5328, FT:5209).
- A `/name` that the person types is a `command.run` event, not a `Skill` call (P:4338, F:4210). The hook can hold it in the same way, but the event does not say that the command is a skill. `skill.prompt` comes at the moment of the expansion (P:12382), so it marks the end of the load and not its start (inference).
- `docs/adr/0002-skills-is-a-log.md` says that this section never moves, whatever Claude Code reports. A mark for a load in progress needs a change to that decision.

### Failed load: limits and substitute

- An injected command that fails stops the full skill invocation, and Claude never sees the skill text ([when an injected command fails](https://code.claude.com/docs/en/skills#when-an-injected-command-fails)). No `skill.prompt` then fires, because that event carries the computed text (inference). ctui adds rows only on `skill.prompt`, so it now shows nothing for such a load.
- `isError` covers an exception, an interruption, and an error answer (P:13376). `classic.PostToolUseFailure` has `is_interrupt` to separate an abort (P:8003).
- `classic.PostToolUseFailure` does not fire for an unknown tool, input that fails validation, or a permission denial ([PostToolUseFailure](https://code.claude.com/docs/en/hooks#posttoolusefailure)). The result of `tool.call` is thus the wider source.
- For a typed `/name`, `CommandRunResult` has only `text`, with no error flag (P:1870). Substitute: show no failure. Do not parse the error text, because it is display text.

### Subagent of a skill: limits and substitute

- `skill.prompt` has no `agentId` and no `tool_use_id`, on the floor, on the pin, or in N (F:11809, P:12389). Use the `Skill` `tool.call` for the agent.
- A workflow's agents have ids that `$.agent.list()` does not name (P:199). `agent_type` on the classic events gives the name directly (P:869).
- A skill in the `skills:` field of an agent loads at the start of the subagent, with no `Skill` call ([preload skills](https://code.claude.com/docs/en/sub-agents#preload-skills-into-subagents)). `AgentSpawnInput` and `AgentInfo` do not list these skills (P:261, P:125).
- Substitute for a preload: read `$.session.messages({ agentId })` (P:2824, F:2743) and find the skill text in the first rows (unverified). Without that, show the skill with its source and no agent.
- A forked skill gives the id of its own subagent in the tool result, `agentId` (PT:5328).

## MCP

| Value | Available | Event or call, and type | Floor 2.1.292 | Pin 2.1.300 |
| --- | --- | --- | --- | --- |
| Calls for each server and tool | Yes | `tool.call` → `e.tool`: `` `mcp__${string}__${string}` `` | Yes (F:5982, F:12584) | Yes (P:6139, P:13276) |
| Failed calls | Yes | Result of `tool.call`: `isError: true`, `text?: string`. Also `classic.PostToolUseFailure` → `error`, `is_interrupt?`, `mcp_server?` | Yes (F:12684, F:7794) | Yes (P:13376, P:7997) |
| Subagent that made a call | Yes | `tool.call` → `e.agentId`, then `$.agent.list()`. Also classic events → `agent_type` | Yes (F:194, F:842) | Yes (P:194, P:869) |
| Full error text of a server | No. Partial only | `ToolSearch` result → `failed_mcp_servers?: { name, errorCode?, error? }[]`. Also `prompt.attachment` → `e.text` | Partial (FT:5329, F:4168) | Partial (PT:5448, P:4304) |
| Tool count | Yes, for a server that has tools now | `$.tool.list()` → `ToolInfo[]` with `mcp: true` | Yes (F:2983, F:12926) | Yes (P:3094, P:13643) |
| All configured servers | Partial, from config names | `$.fs.read` and `$.settings.read` | Partial | Partial |
| Live state of all servers | No. From 2.1.333 only | `$.state.get({ plugin: 'engine', key: 'servers' })` → `{ name, scope, state }[] \| undefined` | No | No |

### Calls and failed calls: limits and substitute

- `tool.call` fires also for the calls of a subagent ([guard or change a tool call](https://code.claude.com/docs/en/plugins/mods/events#guard-or-change-a-tool-call)).
- It fires before the permission prompt (P:4044). A denied call is then in the count, unless ctui removes it when the result has `deny` or an error.
- The event has no server name, only the tool name. `classic.PreToolUse`, `PostToolUse`, and `PostToolUseFailure` have `mcp_server: { name, source }` (P:8120, P:8021, P:8008). `tool_use_id` joins the two events.
- `isError` includes an interrupted call. For a count of failures only, use `classic.PostToolUseFailure` without `is_interrupt`. That event does not fire when the person cancels a tool that runs ([input table](https://code.claude.com/docs/en/hooks#posttoolusefailure-input)).
- A call that runs for more than 2 minutes can move to a background task ([`CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS`](https://code.claude.com/docs/en/env-vars)). The `tool.call` then ends before the work ends, and a later failure does not change its result (inference).
- `$.mcp.call` from a different mod is an `mcp.call` event and not a `tool.call` (P:2749, P:6999).
- `ReadMcpResourceTool` and `ListMcpResourcesTool` use a server but have no `mcp__` name (PT:570, PT:364). The first has the server in its input.
- A tool that a mod registers also has an `mcp__<plugin>__<name>` name (P:3121). It can look like a server. In N, `ToolInfo.registeredBy` separates it. The floor and the pin do not have this field.
- Code Mode with a mod that hooks tool calls needs 2.1.327 ([Code Mode](https://code.claude.com/docs/en/code-mode)). Do not rely on counts for its scripts below that version.

To build the counts again after a reload or a resume, use `$.session.messages()`. Each `ToolUseSummary` has `tool`, `input`, `isError`, and `text`, and an Agent call has its `agentId` (P:13782, F:13025). Read each subagent with `$.session.messages({ agentId })`. The limit is the newest 4096 entries, and the call answers `{ deny }` for an agent that it cannot read (P:2802, P:11704). A workflow's agents give `{ deny }`. MEMORY.md records that a resumed transcript starts at the last compaction, so older calls are missing.

### Error text of a server: limits and substitute

- With tool search on, Claude Code tells Claude which server failed and its connection error. It gives the same data in a `ToolSearch` result with no match. Without tool search, it does not report the failure ([how Claude learns that a server failed](https://code.claude.com/docs/en/mcp#how-claude-learns-that-a-server-failed)).
- The typed path is the result of a `ToolSearch` `tool.call`. It exists only when Claude calls that tool and finds no match.
- The other path is `prompt.attachment` with `e.type === 'deferred_tools_delta'`. The typings give that name as an example and warn that builds add and remove names (P:15212, F:14354). `e.text` is prose. In B, the text has the lines `<name> (<code>): "<error>"` below "are configured but failed to connect". It also lists servers that need sign-in.
- In B, each error part has a limit of 200 characters, quotation marks and angle brackets become spaces, and the list has a limit of 30 servers. The text is thus not the full error.
- The attachment comes only with a model request. At the start of a session, before the first prompt, there is no error text (inference).
- The full detail is in `/mcp`, `claude mcp list`, and `claude mcp get` ([connection failures](https://code.claude.com/docs/en/mcp#connection-failures-and-unconfigured-servers)). The two commands connect to the servers, so the no-probe rule excludes them.

Substitute: use the state, with the hint to open `/mcp`. When a `ToolSearch` result gives `error`, show it as the last known error. Do not make the prose of the attachment a contract without a decision of the human. A failed **call** has its own error text, and that text is a different value from the server error.

### Tool count: limits and substitute

- The list has "the tools the model can call now" (P:3088). It is not the full list of the server: rules and the server's own visibility can remove tools ([MCP troubleshooting](https://code.claude.com/docs/en/mcp)).
- A failed, pending, disabled, or signed-out server has no count. A connected server with zero tools looks the same. Keep the last count of the session if a count must stay.
- Only `authenticate` and `complete_authentication` in the list means that the server needs sign-in, as `ctui/hooks/mcp.ts` tests.
- `context.breakdown.mcpTools` gives `serverName`, `tokens`, and `isLoaded` for each tool (P:2227, F:2184). It adds the token cost of a server, not a better count.

### All configured servers: limits and substitute

ctui reads these names now, but uses most of them only for the source label. It lists a server only after the session saw its tools or its disabled entry. It can list the other names with no new API.

| Origin | Where the names are | Limit |
| --- | --- | --- |
| User, local | `mcpServers` and `projects[<root>].mcpServers` in `.claude.json` ([scopes](https://code.claude.com/docs/en/mcp#mcp-installation-scopes)) | Read limit of 4 MiB (P:3303) |
| Project | `.mcp.json`, less the servers that wait for approval | Approval keys come from the settings |
| Managed | `managedMcpServers` in the policy settings, and `managed-mcp.json` ([managed MCP](https://code.claude.com/docs/en/managed-mcp)) | Not tested here |
| Plugin | `.mcp.json` or `plugin.json` of each enabled plugin ([plugin servers](https://code.claude.com/docs/en/mcp#plugin-provided-mcp-servers)). `installed_plugins.json` records each `installPath` ([plugin loading](https://code.claude.com/docs/en/plugins/loading)) | ctui does not read this now. It needs more file reads |
| claude.ai | No documented file | Seen only through tools, the disabled list, or the text for the model |
| `--mcp-config`, SDK | None | Seen only through tools |
| Inline in an agent file | The agent file ([scope servers to a subagent](https://code.claude.com/docs/en/sub-agents#scope-mcp-servers-to-a-subagent)) | Connected only while the subagent runs |

A configured name with no tools has an **unknown** state on the floor and the pin. It can be pending, failed, signed out, or connected with zero tools. The current rule, `connecting` for `MCP_TIMEOUT` and then `down`, is a guess for these servers. Policy lists and duplicate endpoints can also hide a configured server.

### Live state from 2.1.333

The [changelog](https://code.claude.com/docs/en/changelog) for 2.1.333 adds "read-only `$.state` values for mods under `plugin: "engine"`", with MCP servers in the list. The typings inside the 2.1.333 binary and N (N:7381) have the same type:

```ts
servers: {
  name: string
  scope: string
  state: 'connected' | 'pending' | 'failed' | 'needs-auth' | 'disabled'
}[] | undefined
```

- The value has no error text, no tool count, and no source file. Join the count by the normalized name.
- It is `undefined` when another machine keeps the list, or when the list is too large (N:7381).
- A `state.set` hook on `{ plugin: 'engine', key: 'servers' }` hears each change, so ctui does not need to poll.
- The read makes no network call and starts no process, so it obeys the no-probe rule.
- The floor and pin typings have no `engine` state. A key with no value reads `undefined` at version 0 (P:3470, F:3359). A mod can thus try the read and fall back to the current method (inference, unverified). The type check needs a declaration in ctui until the pin moves.

## MEMORY.md facts that are out of date

| Entry | Fact | Correction |
| --- | --- | --- |
| Engine-pinned expectations, `no-skill-for-a-call` | "`skill.prompt` carries `skill` and `text` only" | Wrong on the pin. It also has `frontmatter`, `frontmatterProblem`, `source`, `pluginName`, and `path` (P:12389). The conclusion stays correct: no event names the skill in force for a different call. |
| The `skills` Sidebar plugin | "2.1.300 on" for `source` and `pluginName` | The changelog gives 2.1.299. The entry also does not name `frontmatter` and `path`. With `path`, the parse of the `Base directory` line is necessary only on older versions and for a rebuild. |
| The `skills` Sidebar plugin | A skill used only in a subagent is missing after a resume, as an accepted gap | The API does not force this gap. `$.session.messages({ agentId })` is in the floor typings (F:2743). Preloads and unreadable agents stay a gap. |
| The `mcp` Sidebar plugin | "every scope's disable lands in that one list" | Not for a built-in server that is off by default, such as `computer-use`. That server uses the opt-in list `enabledMcpServers` ([disable a server](https://code.claude.com/docs/en/mcp#disable-a-server-without-removing-it)). |
| The `mcp` Sidebar plugin | The shape of the policy's `managedMcpServers` is unverified | The docs now give it: an object with the server name as key ([`managedMcpServers`](https://code.claude.com/docs/en/settings-reference#managedmcpservers)). ctui reads that shape. No policy test ran. |
| The `mcp` Sidebar plugin | The state comes only from tools, names, and a timeout | Correct on the floor and the pin. Out of date from 2.1.333. |

`docs/agents/research/claude-mcp-status-access.md` says that a mod cannot read live MCP status. This is also out of date from 2.1.333. Its claim that `$.mcp` has only `call` and `connect` agrees with the pin (P:2747).

These facts are still correct: `tool.call` has no provider, `skill.prompt` has no agent, and `CommandSource` has no word for a project.

## Live checks that remain

Each check needs a signed-in session, so none ran.

1. **Engine state.** On 2.1.333 or later, read `servers` with one healthy, one broken, one signed-out, and one disabled server. Record the names, the scopes, and the changes after `/mcp disable`. Then do the read on 2.1.292 and make sure that it gives `undefined` and that the mod loads.
2. **Error text.** On 2.1.292 and 2.1.300, start with a broken stdio server. Record each `prompt.attachment` type and text on the first prompt, and the result of a `ToolSearch` with no match.
3. **Failed MCP call.** Call a tool that answers `isError: true`, one that a rule denies, and one that the person interrupts. Compare the `tool.call` result with the classic events.
4. **Skill loads.** Run a skill with an injected command that exits with 1, through the `Skill` tool and as a typed `/name`. Record `tool.call`, `command.run`, `skill.prompt`, and the failure event.
5. **Preload.** Start a subagent with a `skills:` field. Read `$.session.messages({ agentId })`, and look for the skill text and name.
6. **Descriptions.** Compare `CommandInfo.description` with the `description` of a user, project, plugin, and built-in skill, one of them longer than 1,536 characters.
