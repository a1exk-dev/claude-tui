# Context and Speed: the data that a mod can read

This document tells which values of the Context and Speed sections of opencode-status-sidebar 1.0.1 a Claude Code mod can read. It answers [Which data can Context and Speed read in Claude Code?](https://github.com/a1exk-dev/claude-tui/issues/504). The research date is 2026-12-30.

## Result

Each value is available on the support floor (2.1.292) and on the pinned version (2.1.300), with two exceptions. A mod must measure TTFT itself, and Claude Code gives no speed data for turns that ran before ctui recorded them.

| Value | Available | Source |
|---|---|---|
| Context: cache, new input, last reply | Yes | `turn.step` result, or `breakdown.apiUsage` |
| Context: `compacted` | Yes, with one gap (`/rewind` summaries) | `session.compact`, and the absent `context.tokens` |
| Context: older values after an interruption | No flag, but a mod can derive it | `turn.step` without usage, `turn.complete` |
| Speed: TTFT | No field, but a mod can measure it | The first content chunk of `turn.step` |
| Speed: PP | A mod can calculate it | Input tokens of step 0, divided by TTFT |
| Speed: TG | A mod can calculate it | `output_tokens`, divided by the stream time |
| Speed: live TG | Yes, but too low while the thinking text is hidden | The `turn.step` chunks |
| Speed: older turns after `/resume` | No | ctui must save its own values in `$.store` |

The types in this document are the same on the floor and on the pin. The one exception is `turn.start`: on the floor it does not fire for a subagent.

## Sources

- **PIN**: `vendor/claude-code-types/claude-code/index.d.ts`, written by Claude Code 2.1.300.
- **FLOOR**: `vendor/claude-code-types-floor/claude-code/index.d.ts`, written by Claude Code 2.1.292.
- **ENGINE**: the program code in the npm package `@anthropic-ai/claude-code-linux-x64`, versions 2.1.300 and 2.1.292. This is a read of minified code, not a documented contract. A new version can change it.
- **DOCS**: pages below `https://code.claude.com/docs/en/`, read on 2026-12-30. They describe the current release, which is newer than the pin.
- **OC**: the source of [opencode-status-sidebar](https://github.com/a1exk-dev/opencode-status-sidebar), in `src/plugins/`.

## Context

### Cache, new input, and last reply

opencode-status-sidebar uses the last reply that has tokens (OC `context/usage.ts`). Its parts have these equals in Claude Code:

| Part in OC | Value in Claude Code |
|---|---|
| `cache`: `cache.read` | `cache_read_input_tokens` |
| `input`: `input + cache.write` | `input_tokens + cache_creation_input_tokens` |
| `reply`: `output + reasoning` | `output_tokens` |

The API bills thinking tokens as output tokens (DOCS `costs`, extended thinking). `ModelUsage` has only four counts, so a mod cannot show the thinking tokens separately (PIN L6550-6572).

| Property | From the event | From the call |
|---|---|---|
| Event or call | `turn.step`: the `usage` of the result or of the `stop` chunk | `$.session.usage({ breakdown: 'summary' })`, field `context.breakdown.apiUsage` |
| Type | `TurnUsage \| null` | `ModelUsage \| null` |
| Floor | FLOOR L13356-13397, L13439-13443, L13522-13527 | FLOOR L10863, L11657-11674 |
| Pin | PIN L14146-14187, L14229-14233, L14312-14317 | PIN L11341, L12199-12216 |
| Time of the value | After each model request | At each call |
| Subagents | Included. Ignore an event with `agentId` (PIN L14110-14119) | Main conversation only |
| After a reload or `/resume` | No past events | Works if the conversation holds a response. ENGINE: the call reads the last response with usage in the conversation |

- `summary` estimates the categories locally and sends no request. `full` sends token-count requests (PIN L12200-12207). ctui already calls `summary` for the skill list (`ctui/hooks/register.tsx`, `skillCatalog`).
- The plain `$.session.usage()` call has only the input side: `context.tokens` is uncached, cache-written, and cache-read input together (PIN L11352-11377). It has no reply and no separate parts.
- ctui now takes Context from `session.measure`. That event fires after each main turn, not after each request (PIN L4514-4525). With `turn.step`, Context can also change during a turn with tools.
- `turn.complete` also has `usage`, but that value is the sum of all requests of the turn (PIN L13947-13954). Do not use it for the context fill. It counts the same context one time for each request.
- For a response with a tool loop on the server, the engine's own `context_tokens` uses only the last iteration (PIN L7964). `TurnUsage` does not document this case, so its sum can be larger than the context fill.

**The limit.** `context.window` is the context window of the model (PIN L11358-11362). Do not use `context.percent` for the new layout, for two reasons:

- It leaves out the reply (PIN L11363-11367).
- The status line field behind it changed in 2.1.336. It is now a percentage of the auto-compact window when auto-compact is on (DOCS `statusline`, "Context window fields"). The pinned types say that `percent` is that field, so newer versions can give a percentage that does not agree with `window`.

Calculate the percentage from the three parts and `window`.

### The state `compacted`

| Property | Value |
|---|---|
| Available | Yes |
| Event | `session.compact`. The state starts when `next(e)` resolves without `skip` |
| Type | `SessionCompactInput` and `SessionCompactResult`, with `tokensBefore?` and `tokensAfter?` |
| Floor | FLOOR L10680-10757 |
| Pin | PIN L11158-11258 |
| End of the state | The next main `turn.step` with usage |
| Second signal | `context.tokens` is absent for "a fresh session, or one just compacted, until its next response" (PIN L11345-11351) |

Limits:

- Ignore `trigger: 'precompute'`, because it changes nothing in the conversation (PIN L11252-11258). Ignore an event with `agentId`, because it is the compaction of a subagent (PIN L11203-11212).
- An absent `context.tokens` alone does not separate `compacted` from `empty`. After a reload of the hooks module, a mod needs a saved flag. `$.state` survives a reload (PIN L3459-3467).
- `tokensAfter` gives a size directly after the compaction. OpenCode has no equal value.
- **Gap:** `/rewind` can summarize a part of the conversation (DOCS `checkpointing`). ENGINE 2.1.300: that path does not call the function that raises `session.compact`. It runs the `PreCompact` settings hooks with the trigger `manual`, so `classic.PreCompact` is a possible substitute. A live check must confirm this.

### The state "older values after an interruption"

opencode-status-sidebar marks the values with `~` when a later reply ended with no tokens (OC `context/usage.ts`, `hasFailedReply`).

| Property | Value |
|---|---|
| Available | No field gives the state. A mod can derive it |
| Start | A main `turn.step` started and gave no usage, and the turn ended. `turn.complete` then has `reason: 'aborted'` or `'error'` |
| End | The next main `turn.step` with usage |
| Types | `TurnStepResult.usage: TurnUsage \| null`, `TurnCompleteFields.isAborted: boolean`, `TurnCompleteReason` |
| Floor | FLOOR L13396, L13159, L13196 |
| Pin | PIN L14186, L13928, L13969 |

Limits:

- `reason: 'aborted'` alone is not sufficient. A person can interrupt a tool after the request ended, and then the values are current.
- The result of an interrupted stream rejects when the stream closes first (PIN L5321-5326). A hook must not depend on code after `yield* next(e)`. `turn.complete` arrives also for an aborted turn (PIN L13930-13938).
- `apiUsage` cannot show this state. ENGINE: it takes the last response that has usage. From that code, an interrupted response with one complete content block can give a real input and an incomplete `output_tokens`. No run confirmed this.
- After a `/resume`, no field tells that the last turn of the conversation was interrupted.
- The classic `Interrupt` event needs 2.1.335 (DOCS `hooks`, "Interrupt"), so the floor and the pin do not have it.

## Speed

`turn.step` is the only source for Speed. It fires one time for each model request, and its hook receives the response as a stream (PIN L4562-4569, L12721-12729). ctui already has a `turn.step` hook that passes the stream on with `yield* next(e)`. A hook that measures must read each chunk and yield it unchanged.

The chunk kinds are `text`, `thinking`, `tool`, `input`, `stop`, and `engine` (PIN L14059, FLOOR L13269). No chunk has a time. The mod reads the time with `$.clock.now()`, in milliseconds (PIN L3516, FLOOR L3405).

### TTFT

| Property | Value |
|---|---|
| Available | No field on an event or a call. A mod can measure it |
| Start | The `turn.step` hook of step 0 (`e.index === 0`), directly before `next(e)` |
| End | The first chunk of the kind `text`, `thinking`, or `tool` |
| Types | `TurnStepInput`, `TurnStepChunk` |
| Floor | FLOOR L13296-13330, L13269 |
| Pin | PIN L14086-14120, L14059 |

Limits:

- Do not end the time at the first chunk of any kind. ENGINE, floor and pin: the start of the message arrives as an `engine` chunk, before the first token.
- Do not wait for a chunk with text. Interactive sessions on the Anthropic API receive redacted thinking by default (DOCS `model-config`, extended thinking). ENGINE, floor and pin: a thinking delta without text still becomes a `thinking` chunk with `text: ''`.
- ENGINE 2.1.300 also says that the API can send only pings while the thinking is redacted. Then TTFT contains the thinking time. A live check must show which case occurs.
- The value contains retries, and the time of the hooks below ctui. A chunk of the kind `engine` can be a retry marker, but a mod cannot read it (PIN L14061-14075).
- When a stream fails, Claude Code can send the request again without streaming (DOCS `env-vars`, `CLAUDE_CODE_DISABLE_NONSTREAMING_FALLBACK`). TTFT is then the time of the full response.

OpenTelemetry has `ttft_ms` and `first_content_ms` (DOCS `monitoring-usage`). They are not a substitute, because the person must turn on telemetry and supply a collector. `ttft_ms` also ends at the first stream event, which "comes before the first token".

### PP

| Property | Value |
|---|---|
| Available | A mod can calculate it, with the same formula as OC `speed/stats.ts` |
| Formula | `(input_tokens + cache_creation_input_tokens) / TTFT in seconds`, from step 0 |
| Type, floor, pin | `TurnUsage`, as for Context |
| Time of the value | At the `stop` chunk of step 0, because no earlier chunk gives usage |

PP has the limits of TTFT. TTFT also contains the network time, the queue time, and the read of the cache. With a large cache and little new input, PP is low although the model is not slow.

### TG

| Property | Value |
|---|---|
| Available | A mod can calculate it |
| Formula | The sum of `output_tokens`, divided by the sum of the stream times, for all steps of the turn |
| Stream time | From the first content chunk of a step to its `stop` chunk |
| Type | `TurnStepStopChunk`: "the last chunk of one response" |
| Floor | FLOOR L13435-13443 |
| Pin | PIN L14225-14233 |

Limits:

- `output_tokens` includes thinking tokens and the arguments of tool calls. If the thinking time is not in the stream time, TG is too high. This case occurs when no `thinking` chunk arrives during the thinking.
- Do not use `turn.complete.durationMs` for the stream time. It is the wall-clock time of the turn (PIN L13921-13924), so it includes the tools.
- An interrupted step has no `stop` chunk, so it adds nothing to TG. OC does the same.
- A response without streaming has a stream time of almost 0. Show no TG for it.
- The Agent SDK page says that `output_tokens` on SDK assistant messages is a placeholder (DOCS `agent-sdk/cost-tracking`). That page is about SDK messages. The mods page says that `result.usage` holds "the token counts the Claude API reports" (DOCS `plugins/mods/events`, "Follow a turn").

### Live TG while a turn streams

| Property | Value |
|---|---|
| Available | Yes, as an estimate |
| Source | The length of the pieces: `text` of the `text` and `thinking` chunks, `json` of the `input` chunks |
| Types | `TurnStepTextChunk`, `TurnStepThinkingChunk`, `TurnStepInputChunk` |
| Floor | FLOOR L13452-13473, L13340-13347 |
| Pin | PIN L14242-14263, L14130-14137 |
| Formula | Length / 4 / seconds since the first content chunk, as OC does |

Limits:

- No chunk before `stop` has a token count.
- **Hidden thinking gives no length.** In 6 local sessions on 2.1.358, 90 of 102 thinking blocks had no text. ENGINE, floor and pin: the API can send an estimated token count with such a piece, but Claude Code does not put the count in the chunk. The best substitute is to show no estimate until text or tool arguments arrive. Count the time of the estimate from that chunk.
- With fine-grained tool streaming off, a large tool input arrives only after Claude generated all of it (DOCS `env-vars`, `CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING`).
- A retry can send text again. A mod cannot read the retry marker, so the estimate can then be too high until `stop`.
- The hook has a budget of 10 seconds of its own code for each response. The time in `next(e)` and in `$` calls does not count (PIN L5209-5230, FLOOR L5070-5079).
- An awaited `$` call for each chunk delays the text that the person sees. Keep the length in a module variable, and let the timer of the Sidebar write `$.state`.

The `Spinner` render site is not a substitute. Its props have no tokens and no elapsed time (PIN L10497-10499).

### Older turns after `/resume`

| Property | Value |
|---|---|
| Available | No |
| `$.session.messages()` | A row has `role`, `text`, `toolUses`, and `toolResults`. It has no time and no usage (PIN L11596-11622, FLOOR L11058-11084) |
| `{ as: 'api' }` | A message has only `role` and `content` (PIN L667-681, FLOOR L640-654) |
| `$.state` | The commands `/clear`, `/resume`, and `/branch` empty it (DOCS `plugins/mods/interface`, "Keep state") |
| Best substitute | ctui saves the values of each turn in `$.store`, below a key with the session id |

Limits of the substitute:

- Turns from before the installation, from another machine, or from a session without ctui have no values.
- `$.store` holds 4 MiB in total (PIN L3443-3448). Claude Code deletes a store that no session used for `cleanupPeriodDays` (DOCS `plugins/mods/interface`). Save only the chart values, and limit the number of sessions.
- A `get` and a `set` are not atomic together. Two sessions must use different keys (DOCS `plugins/mods/interface`, "Save from more than one session"). The month cost of ctui already uses one key for each session (`ctui/hooks/month.ts`).
- `/branch` and `--fork-session` give a new session id (DOCS `sessions`). The branch starts without values unless ctui copies them.
- No event tells about a **Restore conversation** in `/rewind`. The saved values then include turns that the conversation does not have.

The transcript files are not a good substitute. In the local sessions they had `usage` and one `timestamp` for each content block, but no time to first token. The docs call the format internal and say that it "changes between versions" (DOCS `sessions`). `MEMORY.md`, "The Limits cost row is opt-in and totals the month from transcripts", also names a directory policy that limits reads of the chat history.

## Points that only a live check can settle

This research started no paid session. One short session on the pin can settle these points. Use a test mod that writes the kind, the text length, and the time of each `turn.step` chunk to a file.

1. **Redacted thinking.** Send a prompt that needs much thinking, with the default settings. Examine whether `thinking` chunks with empty text arrive during the thinking, and when the first one arrives. This decides whether TTFT and TG are correct on a thinking model.
2. **Output tokens.** Compare `usage` of the `stop` chunk and of the result with `apiUsage` after the same response.
3. **Interruption.** Press Esc during the text, and a second time during a tool. Record how the stream ends, `turn.complete`, and `apiUsage`.
4. **Resume.** Leave the session, and resume it. Examine `apiUsage` before the first prompt.
5. **Summary from `/rewind`.** Select **Summarize from here**. Examine whether `session.compact`, `classic.PreCompact`, and `session.measure` fire, and whether `context.tokens` becomes absent.
