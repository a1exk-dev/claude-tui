# How `$.agent.list()` reports a finished agent, Claude Code 2.1.300 to 2.1.325

Scope: the research ticket "How agent.list reports a finished agent, 2.1.300 to 2.1.325", under the map "Map: end finished agent rows that read idle", for the bug "Agents & shells keeps a finished foreground agent row running". Each fact is marked **confirmed** (read in a source) or **inferred** (follows from code read, not seen running). No live session was started.

## Source keys

- **DTS-300**: `vendor/claude-code-types/claude-code/index.d.ts` (header "Written by Claude Code 2.1.300"). **TOOLS-300**: `vendor/claude-code-types/claude-code-tools/index.d.ts`.
- **DTS-292**, **TOOLS-292**: the same files under `vendor/claude-code-types-floor/` (2.1.292, the support floor).
- **BIN-300**, **BIN-325**: the engine code. `@anthropic-ai/claude-code` is a native-binary wrapper from 2.1.300 on: its tarball holds `bin/claude.exe`, `install.cjs`, `cli-wrapper.cjs` and `sdk-tools.d.ts`, and lists the binary per platform as `optionalDependencies`. The JavaScript is embedded, minified, in the Bun-compiled executable `claude` of `@anthropic-ai/claude-code-linux-x64@2.1.300` and `@2.1.325` (each chunk starts `// @bun @bytecode` and `// Version: 2.1.325`). Both were packed with `npm pack` and read with a byte search, never run. Minified names differ per build; each quote names the build it is from.

## 1. Summary

| Question | Answer | Status |
|---|---|---|
| Foreground agent once its Agent call returns | It is never set to `completed` in the task registry. The list reads `running` until the call returns, then the engine **removes** the task, and `$.agent.list()` stops naming it. It reads neither `idle` nor `completed`. | confirmed (code); list effect inferred |
| Background agent once its turn ends | `completed` when unnamed with no keepalive; `idle` when it has a SendMessage name; `waiting` while it holds a keepalive other than the idle window; `running` while `finalizing`. | confirmed (code) |
| Same in 2.1.300? | Yes. The mapping, the foreground removal, the auto-name gate, the 30 s windows and the `/clear` filter are the same code in both builds. | confirmed |
| `idle` later | A message resumes it under the same id (`running`). A named agent never turns `completed` by itself: it reads `idle` until the task is evicted, about 30 s after it ends, and then the list stops naming it. | resume confirmed; eviction inferred |
| Background notification while the list reads `idle` | Yes. The `<status>completed</status>` notification is enqueued by the run itself, after the registry update, whatever the list maps. Exception: a turn that ends while it waits on its own subagent defers its notification until it resumes. | confirmed (code) |
| Agent `tool.call` result | Foreground: `status: "completed"`, `agentId`, `content`, … , `canContinueAgent`. Background: `status: "async_launched"`, `agentId`, `outputFile`, … , `canContinueAgent`. `canContinueAgent` is about the **caller's** tools, and is absent from the 2.1.292 typings. | confirmed |
| After `/clear` and `/resume` | `/clear` keeps every background task in the app state and its name; it aborts and drops foreground ones. `/resume` keeps the tasks as they are. `$.agent.list()` reads that app state, so it should still name a background agent from the old session. This contradicts MEMORY.md. | engine code confirmed; list effect inferred, open |

The bug's root cause names the wrong mechanism for the foreground case. Its row stays running because the list stops naming the agent, not because the list reads `idle`. The fix it suggests, ending the row from the Agent `tool.call` result, still holds.

## 2. The `$.agent.list()` handler

BIN-325, the handler and its status mapper (`Soo`; `Fsn` in BIN-300, otherwise character for character the same apart from minified names):

```js
function Soo(e,n){let r=e.type==="in_process_teammate";switch(e.status){
 case"running":{let s=(r?e.awaitingPlanApproval:e.isIdle)===!0,h=e.isIdle===!0;return s?"waiting":h?"idle":"running"}
 case"completed":{let s=r?[]:[...e.keepaliveReasons??[]],h=!r&&e.finalizing===!0,y=s.some((v)=>v!==sB),k=!r&&(n||s.length>0);
   return h?"running":y?"waiting":k?"idle":"completed"}
 case"paused":return"idle";default:return e.status}}
async function OFs(e){let n=p_(e,"$.agent.list").toolContext(new AbortController),{agentNameRegistry:r}=cEt(n).namedAgents(),s=new Map;
 for(let[q,Y]of r)s.set(Y,q); ... let v=Object.values(n.taskRegistry.all()),H=await woo(v,n.storageV5);
 for(let q of v){ ... let ne=q.type==="local_agent"||q.type==="in_process_teammate" ...
   Fe=Y.name??s.get(ke),Ne=H.has(ke)?"idle":Soo(q,Fe!==void 0),Xe=Ne==="idle"&&Ret(Gr(ke),n.taskRegistry);
   y.set(ke,{id:ke, ... status:Xe?"waiting":Ne, ... ...Fe!==void 0&&{name:Fe}})}return[...y.values()]}
```

What each input means (confirmed unless marked):

- **`r`**: the task is an `in_process_teammate` (a team member). A completed teammate skips keepalives, `finalizing` and the name, and reads `completed`. `H` also maps a teammate whose team file marks it inactive to `idle`.
- **`n`**: the agent has a SendMessage name: its own `name`, or an entry in `agentNameRegistry` that points to its id.
- **`keepaliveReasons`**: a `Set` of strings on a `local_agent` task naming work that keeps the agent addressable after its turn ends. Prefixes found in BIN-325: `agent:<id>` (a subagent it launched that has not reported yet), `bash:`, `monitor:`, `workflow:`. Any reason other than the sentinel `sB = "flag:idle-window"` (`CF` in BIN-300, same string) gives `waiting`.
- **`flag:idle-window`**: added on completion only to a **backgrounded** agent, and only when the server flag `tengu_zinc_harbor` is on (default `false`). It is removed 30 s later (`N1t=30000`; `Rat=30000` in BIN-300). While it stands, an unnamed agent reads `idle`. BIN-325:
  `if($$())q=ke.isBackgrounded&&!ge();let Ce=q?new Set(xA(ke)).add(sB):ke.keepaliveReasons` with `function $$(){return Jt("tengu_zinc_harbor",!1)}`, and the timer `function Eci(e,n){...Dx(e,sB,n);...}`.
- **`finalizing`**: set `true` when a background run records its result (`Mks(...,{finalizing:!0,finalizingPass:j})`) while it still runs its review and worktree steps. It is cleared afterwards (`b4i`: `{...h,finalizing:!1}`). In that window the list reads `running`.
- **List overrides**: `idle` turns into `waiting` when the agent owns a running backgrounded shell or monitor (`Ret`). This is the 2.1.292 `waiting` behaviour MEMORY.md already records.

Only the background runner sets `status: "completed"`. The completion function (`Mks` in BIN-325, `aoo` in BIN-300) has two call sites, both in the async runner. Nothing in the foreground path calls it.

## 3. Who has a name

- An explicit `Agent({ name })` registers it, foreground or background. BIN-325: `if(j&&j!==__)e.agentLifecycle.registerName(j,Gr(Ee))`. **confirmed**
- An unnamed **background** agent gets an engine name only under `tengu_zinc_harbor`, and never when its type is `Explore` or `Plan`. BIN-325: `if($$()&&!ge()&&(!j||j===__)&&!Mmn.has(w.agentType)){let G=e.agentLifecycle.allocateName(w.agentType);e.agentLifecycle.registerName(G,Gr(h)),Tt=G}` with `Mmn=new Set(["Explore","Plan"])`. BIN-300 has the same branch (`DO()`, `EDt`). DTS-300 documents `name` as "`Agent({ name })`, or the engine's own for a background agent". **confirmed**
- An unnamed foreground agent, such as the bug's `web-fetch`, has no name. **confirmed**

Which way `tengu_zinc_harbor` is set for a given account cannot be read from the bundle. **open**

## 4. A foreground agent's end

The foreground task is registered with `status:"running"` and `isBackgrounded:!1` (BIN-325 `Lks`, BIN-300 `coo`). When the Agent call returns, the `finally` block runs, in BIN-325:

```js
function w4i(e,n){Ln().agentBackgroundSignalResolvers.delete(e);let r=n.get(e);
 if(!En(r)||r.isBackgrounded||Oxe(e,n))return;n.remove(e),EOo(e)}
function Oxe(e,n){if(!e)return!1;let r=n.get(e);return En(r)&&wOo(r)}
function wOo(e){return[...xA(e)].some((n)=>n.startsWith("agent:"))}
```

BIN-300 is the same (`Uds`, `Sbe`). The registry's `remove` deletes the task from the app state, and its `all()` is that app state, which the list handler iterates (BIN-325: `remove(s){Ln().taskEvicted.emit(s),n((u)=>{... let{[s]:l,...h}=u.tasks ... return{...u,tasks:h, ...}})}`, `all(){return e().tasks}`). **confirmed**

So, for a foreground agent:

- While it runs, the list reads `running`. Once the call returns, the task is gone and the list no longer names the id. `applyAgentList` reads only the ids in the list, so the row stays running. **inferred** (the chain is in code; not watched live)
- A foreground agent that still holds an `agent:` keepalive, because it launched a background subagent that has not reported, is not removed. Its registry status stays `running`, since no `completed` write happens on this path, so the list keeps reading `running`. **inferred**
- A foreground run that gets moved to the background mid-run answers `async_launched` and follows section 5. **confirmed** (the backgrounded branch returns `status:"async_launched"`)
- After removal, a SendMessage to it re-registers a placeholder (`S4i`: `status:"completed"`, `isBackgrounded:!0`, description `"(resumed agent)"` when none is stored) and resumes it as a background run under the same id. **confirmed** (registration); its list and notification then follow section 5 (**inferred**)

## 5. A background agent's end

After its last turn, in order (BIN-325 async runner; BIN-300 the same):

1. The completion function sets `status:"completed"`, `finalizing:true`, keeps the keepalives and adds `flag:idle-window` when the flag is on. The list reads `running`.
2. The review and worktree steps run. Then `enqueueAgentNotification` (`hrn`) is called with `status:"completed"`. **confirmed**
3. `finalizing` is cleared. The list now reads, by section 2: `waiting` with a real keepalive, else `idle` when named or inside the idle window, else `completed`.
4. With no keepalive and no engagement, `evictAfter` is set to now + 30 s (`Pze`: `return Date.now()+P0`, `P0=30000`). The UI's sweep evicts it then (`So.evictTerminal(xn.id)`), and the list stops naming it. An agent the person has opened in chat (`chatEngaged`) is not evicted. **inferred** (the sweep runs in the interactive UI; not watched)

So `idle` never turns into `completed` for a named agent. The row reads `idle` until eviction and then leaves the list. An unnamed agent inside the idle window does turn `completed` when the window ends (`Eci` removes the sentinel), unless it was evicted first. **inferred**

A message resumes an `idle` or `completed` agent under the same id. The resume marks the task `resuming` and runs it, so the list reads `running` again. BIN-325: `R.update(e,(k)=>{if(k.status==="running"||k.resuming)return k; ... return n=!0, ... {...k,resuming:!0}})`. DTS-300: "a message may yet resume one, under the same id". **confirmed**

## 6. The background task notification

`hrn` is called by the run itself after the registry update. It is claimed once through the task's `notified` flag (`ade`). It does not consult the list mapping, so the notification arrives while the list reads `idle`. **confirmed**

- Its summary reads `is waiting on its own background work` when the agent still holds a keepalive (`Ct=s==="completed"&&PAr(st)`). The `<status>` is still `completed`. **confirmed**
- A turn that ends while it holds an `agent:` keepalive (it launched a background subagent still running) is **parked**: `[AsyncAgent ${e}] parked on keepalive — deferring owner notification until resume`. No notification comes until a later turn ends. The list reads `waiting` meanwhile. Present in both builds. **confirmed**
- Before calling `hrn`, the runner checks `me()`. When it is false the run returns without notifying, and the catch rethrows in the same case. The check looks like "this process still owns the run". **inferred**, not identified

## 7. The Agent `tool.call` result

| | Foreground | Background |
|---|---|---|
| `status` | `"completed"` | `"async_launched"` (also `"remote_launched"`, `"teammate_spawned"`) |
| `agentId` | yes, from the agent result | yes |
| other | `content`, `totalTokens`, `totalToolUseCount`, `usage`, `prompt`, `worktreePath?` | `description`, `prompt`, `outputFile`, `canReadOutputFile?`, `isAsync: true` |
| `canContinueAgent` | yes (2.1.300+) | yes (2.1.300+) |

- BIN-325 foreground: `return{data:{status:"completed",prompt:X,...$r,...Vn!==void 0&&{taskCalls:Vn},...Yt,canContinueAgent:eE(e.options.tools)}}`. BIN-300: `return{data:{status:"completed",prompt:H,...U,...se,canContinueAgent:hv(e.options.tools)}}`. **confirmed**
- BIN-325 background: `{data:{isAsync:!0,status:"async_launched",agentId:R.agentId,description:V,resolvedModel:Ae,prompt:X,outputFile:...,canReadOutputFile:te,canContinueAgent:eE(e.options.tools),...}}`. **confirmed**
- TOOLS-300 types `Agent` with `agentId: string` and documents `canContinueAgent` as "False when the calling agent cannot continue this agent with a follow-up message (it holds no messaging tool); absent means it can". It describes the caller's tools, not whether the agent is finished. TOOLS-292 has no `canContinueAgent` on either branch. A fix must key on `status`, not on `canContinueAgent`. **confirmed**

## 8. `/clear` and `/resume`

`/clear` (`clearConversation`, chunk export `Nps as clearConversation`, BIN-325) rebuilds `tasks` from the old one. It drops a task only when `C(...)` holds:

```js
function D(o){return"isBackgrounded"in o&&o.isBackgrounded===!1}
function C(o,s,f){ /* a shell or subagent under a dropped foreground parent */ ... return D(o)||f.has(o.id)}
... for(let[v,S]of Object.entries(e.tasks)){if(!C(S,e.tasks,p)){r[v]=...S;continue}l.push(v);
   try{if(S.status==="running"){ ... S.abortController?.abort()}}catch(Me){a(Me)} ... }
... tasks:r, ... agentNameRegistry:pbr(e.agentNameRegistry,r)
```

- Foreground tasks, and work nested under them, are aborted and dropped. Background tasks are kept, and so are their names. `p` adds settled, unengaged, parked background agents when an isolation latch is set. BIN-300 has the same code (`P(o)`, `bCn(e.agentNameRegistry,s)`). **confirmed**
- `/resume` within the same process keeps `tasks` and only filters names to them: `agentNameRegistry:pbr(Eo.agentNameRegistry,Eo.tasks)` (BIN-300 `bCn(oo.agentNameRegistry,oo.tasks)`). **confirmed**
- The list iterates `taskRegistry.all()`, which is that app state. So after `/clear` or `/resume`, `$.agent.list()` should still name a background agent from the old session, and the agent's later status and its notification reach the new session. **inferred**. This contradicts MEMORY.md "Task ends come from notifications…", which says `/clear` and `/resume` empty `$.agent.list()`. The bug body repeats that claim.
- A foreground agent cannot carry: it is either already removed (section 4) or dropped by `/clear`.

## 9. Open, with the probe that settles each

Each probe is a live session: a mod with a `$.clock.every(1000)` tick that logs `JSON.stringify($.agent.list())` and each Agent `tool.call` result to a file, on 2.1.300 and on 2.1.325.

1. **Foreground disappearance.** Ask for one foreground `web-fetch` Agent call. Expect `running` on every tick, then the id absent from the first tick after the `tool.call` result. Repeat with `name: "probe"` and expect the same.
2. **Background mapping.** Ask for one background `general-purpose` agent, unnamed, then another with `name`. Expect `running` → `completed` (unnamed) or `idle` (named) → absent about 30 s later. Log the `task-notification` `prompt.submit` and expect it while the named one reads `idle`.
3. **`tengu_zinc_harbor`.** In probe 2, an unnamed background agent that reads `idle` for about 30 s before `completed`, or that the list gives a `name`, shows the flag is on for the account.
4. **`/clear` carry.** Start a background agent with a 60 s `sleep`, run `/clear` while it runs, and log the list in the new session. Expect its id still listed, then its end and notification in the new session. Repeat with `/resume` back to the same session.
5. **`me()` gate.** No probe planned. Its effect, a background run that ends with no notification, would only show in a process that hands the run over, which ctui does not drive.

## 10. Live probe results (2026-12-04)

Settles the open rows of section 1 and the probes of section 9, for the task "Probe agent.list live across /clear on 2.1.300 and 2.1.325". Each run booted the real engine in the live-check pty harness on a seeded config dir, `--model sonnet`, subagents on Haiku, once on 2.1.300 (the pin) and once on 2.1.325. A probe mod logged `$.agent.list()` on every change (1 s tick), every Agent `tool.call` and its result, and the task notifications. The mod and the raw logs are in [`agent-list-idle-probe/`](agent-list-idle-probe/):

- `run1-*`: background, `/clear` and `/resume`. This run hooked only `prompt.submit` for notifications.
- `f*`: the same background pair again, with every `session.append` row that carries a `<task-id>` logged too.
- `g*`: foreground, with `CLAUDE_CODE_FORK_SUBAGENT=false`.

Both versions gave the same sequence in every probe. Timings differ by a second at most.

### Foreground, and when a call is foreground at all

- With the fork-subagent gate on (the default when `CLAUDE_CODE_FORK_SUBAGENT` is unset), **every** Agent call returned `status: "async_launched"`, even with `run_in_background: false` stated explicitly. BIN-325: `forceAsync = Dwe() && EFt() && …`, and `shouldRunAsync = r===true || agent.background===true || !BE(agent) && (… || forceAsync || …)`. `BE` is the built-in `web-fetch` agent, so under the default gate, `web-fetch` is the one agent type that still runs in the foreground. That matches the bug's row. The seeded config dir has no `web-fetch` agent ("Agent type 'web-fetch' not found"), so the foreground probe used `general-purpose` with the gate off. **confirmed (live + code)**
- Foreground, unnamed and named `probe`, gate off: the list reads `running` from the tick after the call, then stops naming the id on the same tick that the Agent result returns `status: "completed"`. No `idle`, no `completed` in the list, and no task notification on any path. **confirmed**

### Background

- Unnamed: `running`, then `completed` about 2 s later, then absent about 30 s after that. Named (`bgnamed`, `probe`): `running`, then `idle`, then absent about 30 s later. No unnamed agent read `idle` or got a `name`, so `tengu_zinc_harbor` is **off** for this account on both versions. **confirmed**
- A completed notification came for every background agent, named or not, while the list read `idle` or `completed`. **confirmed**
- **How it arrives depends on whether the main loop is mid-turn.** When the agent ended while the main turn was still running (every short agent here), there was **no `prompt.submit`**. Instead, `session.append` gave these rows (`f*` logs):
  - door `queue`, origin `engine`, at the moment of the end;
  - door `prompt`, origin kind `task-notification`, **no `agentId`**, about 1 s later;
  - sometimes also a door `delivery` `queued_command` attachment.
  
  `prompt.submit` with origin kind `task-notification` came only when the main loop was idle (the 60 s sleepers in `run1-*`). ctui today reads door `prompt` rows only when `agentId` is set, and reads door `delivery` only for `queued_command`. So it misses every mid-turn agent notification that has no `queued_command` row, for example the named `probe` agent's in `f300` and `f325`. **confirmed**
- A background agent whose own Bash moved to the background (the `sleep 60`, auto-backgrounded) ended its turn with a `completed` notification whose summary reads "is waiting on its own background work", and the list read `waiting`. When the shell finished, the list read `running`, then `completed`, then absent about 30 s later. On 2.1.325 one such agent sent a second "waiting on its own background work" notification after its wake-up turn and then read `completed` with no further notification seen. That run hooked only `prompt.submit`, so a `session.append`-only notification would not show in that log. **confirmed** (list); notification after the last wake **open**

### `/clear` and `/resume`

- `/clear` while a background agent ran (list `waiting`): the new session's first tick still named the same id with the same status, with no gap. Its later `running`, `completed` and eviction all showed in the new session's list, on both versions. **confirmed**
- `/resume` back to the first session while a background agent from the second ran (`waiting` on 2.1.325, `completed` on 2.1.300): the resumed session's list named it at once. On 2.1.325 it then ran, its `completed` notification arrived through `prompt.submit` in the resumed session (summary `Agent "(resumed)" finished`), and the list read `completed`, then absent about 30 s later. **confirmed**
- So `$.agent.list()` is **not** emptied by `/clear` or `/resume`. It keeps every background agent from the old session, under the same id, until eviction. MEMORY.md "Task ends come from notifications…" is wrong on this point for agents. (Its claim about `$.state` was not probed.) **confirmed**
- On a normal quit, the tick after `session.end` (reason `other`) rejected `$.agent.list` with "no session is bound in this process". Harmless to the probe; a mod's tick should catch it. **confirmed**

## 11. Live interrupt results (2026-12-22)

These results settle the live check of the ticket "How an interrupted foreground agent row ends". One boot each on 2.1.300 and 2.1.325, `--model sonnet`, subagents on Haiku, `CLAUDE_CODE_FORK_SUBAGENT=false`. The mod is [`probe-interrupt.ts`](agent-list-idle-probe/probe-interrupt.ts) and the raw logs are `i300.jsonl` and `i325.jsonl`. The logs cut long prompt and result text. The list tick was 500 ms. Each fact was seen on both versions, except where a line names one.

- **Esc on a foreground agent.** The list reads `running`, then stops naming the id. It never reads `killed`, so the list alone cannot tell an interrupt from a normal end. **confirmed**
- **The signal.** `turn.complete` fires with the agent's `agentId` and `reason: "aborted"`, about 0.4 s before the first tick without the id. A normal foreground end gives `reason: "answer"` there. `classic.StopFailure` and `classic.SubagentStop` do not fire. **confirmed**
- **The Agent `tool.call` result** has `isError: true` and the text `[Request interrupted by user for tool use]`. It has no `agentId`, so it does not name the row. **confirmed**
- **A typed `/clear` or `/resume` during the turn.** Claude Code queues the command until the turn ends. The foreground agent has then ended. **confirmed**
- **The same command sent now (ctrl+enter).** Claude Code moves the foreground agent to the background: its Agent call returns `async_launched`, its own turn does not abort, and the new session's first list names it `running`. It then ends as a background agent. **confirmed** for `/clear` on both versions, and for `/resume` on both versions
- **A background agent killed with ctrl+x ctrl+k.** `turn.complete` also gives `aborted` for its id, and the next tick reads `killed`. So `aborted` alone does not mean a foreground interrupt. **confirmed**
- **`reason: "refusal"`** is in the typings, and `SDKAssistantMessageError` has no word for a refusal. No refusal was provoked. **open**

In both logs, the auto mode classifier of the probe session denied some repeated Agent calls (step 2 on both versions, step 6 on 2.1.300). Step 2 therefore did not test a parallel pair. Steps 6 and 7 ran again on 2.1.300 as `6b` and `7b`.
