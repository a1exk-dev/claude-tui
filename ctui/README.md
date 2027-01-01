# ctui

ctui is a [mod](https://code.claude.com/docs/en/plugins/mods/overview) for Claude Code: a plugin that changes how Claude Code looks and behaves. It docks a sidebar beside the transcript with git, context, speed, limits, todo, skills, MCP, and agents-and-shells sections, and it restyles the lines under the prompt input. It also raises short toasts when a subagent or a background shell starts, finishes, or fails.

Needs Claude Code 2.1.346 or later. Tested with 2.1.358.

![The sidebar with every section folded](https://raw.githubusercontent.com/a1exk-dev/claude-tui/main/docs/design/sidebar-1-all-folded.png)

![The sidebar with every section expanded](https://raw.githubusercontent.com/a1exk-dev/claude-tui/main/docs/design/sidebar-3-all-expanded.png)

## Install

```text
/plugin marketplace add a1exk-dev/claude-tui
/plugin install ctui@claude-tui
```

ctui works only in the Claude Code CLI. It does not support VS Code, the desktop app or the mobile apps.

The sidebar docks only in fullscreen: set `"tui": "fullscreen"` in `settings.json` or start Claude Code with `CLAUDE_CODE_NO_FLICKER=1`, in a terminal 110 or more columns wide. Below that, or on the main screen, ctui draws no sidebar; the toasts and the restyled rows still show.

## Examples

**Follow a multi-step job in the todo section.** Ask for several things at once, such as "rename a.txt to notes.txt, then create a README.md, then tell me how many lines each file has". With **Task tools** on (the default), Claude makes one task per outcome first, and the todo section shows them: a strip with one part for each task, then the last one done, each one in progress and the next two. Click any of these rows to see all tasks.

**Watch background work.** Ask Claude to run something in the background, such as "run `npm test` in the background", or to start a background subagent. A toast says it started (`Shell started: npm test`), a row under Agents & shells shows it running with its elapsed time, and a second toast says when it is done or failed. An ended subagent moves to a list below, such as `5 ended · 1 failed`: click it to see how each one ended, and why one failed. Click a shell to follow its output, or a subagent to read its messages, over the whole window. Esc goes back, and the shell or the subagent continues to run. Several that start together share one toast, such as `4 subagents started: Review the tests, …`, and one that you or Claude stops gives none.

**Switch the sidebar's theme.** Type `/ctui`, choose **Themes**, type part of a name to narrow the list, and press Enter on a theme. The sidebar takes its colors at once, and every new session keeps it.

## Terminal setup

**tmux.** Inside tmux, Claude Code draws with the 256-color palette even when your terminal supports true color, so sidebar backgrounds and theme colors turn into the nearest grey. Turn true color back on in the `env` block of your user `settings.json`, then restart Claude Code:

```json
{
  "env": {
    "CLAUDE_CODE_TMUX_TRUECOLOR": "1"
  }
}
```

**Ghostty with a transparent background.** With `background-opacity` below 1, Ghostty draws cells that have their own background color fully opaque, so the sidebar looks like a solid, lighter panel beside the see-through transcript. Add this to `~/.config/ghostty/config` and reload Ghostty, so colored cells take the same opacity:

```ini
background-opacity-cells = true
```

## Configuration

Every setting, the sidebar sections and their options, an example Claude Code theme with the colors ctui uses, and how to set the main background in your terminal are in [the configuration docs](https://github.com/a1exk-dev/claude-tui/blob/main/docs/configuration.md).

## Settings

`/ctui` opens ctui's settings menu at once, even while Claude is replying. `ctrl+x` then `k`, or a click on the gear in the sidebar's footer, opens it too, and the same key closes it. To use a different key, bind it to `command:ctui` in Claude Code's `keybindings.json`.

![The Plugins screen of the /ctui menu](https://raw.githubusercontent.com/a1exk-dev/claude-tui/main/docs/design/menu-2-plugins.png)

![The Themes screen of the /ctui menu](https://raw.githubusercontent.com/a1exk-dev/claude-tui/main/docs/design/menu-4-themes.png)

- **Sidebar plugins** lists the sections in their order, with an eye for on and off. Enter opens the settings of one section. **Start state** there says how a section starts: `last` (the default) keeps the fold you left it in, after a restart too, and all sessions share it; with `folded` or `expanded`, a click holds only until Claude Code stops. **Row limit** says how many items a list of Skills, MCP or Agents & shells shows before you click `↓ more`.
- **Sequence** opens the same list, to move the sections.
- **Themes** lists `inherit` (the default, which follows your Claude Code theme) and every bundled theme by name, with a filter field: type to narrow the list, pick to switch.
- **Sidebar** off closes the sidebar, so the transcript gets the full width. The menu and the toasts continue to work, and Claude Code shows its own task list again.
- **Settings of other plugins.** A section that [another plugin adds](#sections-from-other-plugins) is in the same list, with its own settings below **Start state**.
- **Reset all** deletes all settings you changed in the menu. It asks first, and you can't undo it. The folds you left stay.

| Key | What it does |
|---|---|
| `↑` `↓` | Selects a row; after the last row comes the first |
| Enter, space | Opens a level, or gives the next value |
| `←` `→` | Gives the previous or the next value |
| `x` | Turns the selected section on or off |
| `k` `j` | Moves the selected section up or down |
| `r` | Resets the selected setting |
| Esc | Goes back one level, and closes the menu at the top |

The mouse works too: the pointer selects a row, and a click does what Enter does. The eye, `▲` `▼`, `‹` `›` and `esc` each have their own click. A `•` marks a setting you changed, and the help below the list says what a reset gives.

If another command already holds `/ctui`, ctui says so in a toast once per session; change its settings in `/config` instead.

Each change applies at once, and other open sessions follow within a second. `/ctui` saves in ctui's own store, for all your projects. Most settings also have a row in `/config`, saved in your user `settings.json`. For each setting, the value from `/ctui` wins, then the value in `/config`, then the default. So a change in `/config` has no effect on a setting that you changed in `/ctui`.

Claude Code deletes ctui's store after 30 days without a session. Your `/config` values then apply again.

## Sections from other plugins

Another plugin can add its own section to the sidebar. It hooks `$.ctui.sections` to give the section as plain data, and `$.ctui.action` to receive the clicks on its own rows. ctui checks the data, then draws the lists, marks and counts. To write such a plugin, read [the author guide](https://github.com/a1exk-dev/claude-tui/blob/main/docs/author-guide.md), which starts from a sample plugin that works. The npm package `@a1exk-dev/ctui` gives the types, and each 2.x release of ctui supports them.

A new section is on, expanded and below ctui's own sections. You fold it, move it, turn it off and change its settings as you do for the other sections. When its plugin is off or absent, the section goes away, but its position, its fold and its settings stay for its return.

A section that ctui cannot draw shows nothing, and the other sections stay. One toast per session tells the cause, such as `"acme.weather" has an incorrect "body".`, also with **Toasts** off.

## Task tools

The todo section shows Claude's task list. Claude Code gives Claude the Task tools (TaskCreate, TaskList, TaskUpdate) by default only on some models; Opus 5.x and Sonnet 5.x don't get them. So ctui turns them on for each session by setting `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`, and subagents and anything the session starts inherit it. To turn this off, set **Task tools** to off in `/ctui` › **Sidebar plugins** › **Todo**. ctui leaves the variable alone when you set it yourself, for example in the `env` block of `settings.json`.

**Task tools** also keeps TaskCreate and TaskUpdate (or TodoWrite) in Claude's prompt rather than deferred, adds a line to TaskCreate's or TodoWrite's description, and adds a short task-list section to Claude's prompt asking for one task per outcome, so Claude keeps a list for multi-step work on its own. That costs about 1.2k cached tokens per request. Turning **Task tools** off stops both, even when you set the variable yourself. A change fully reaches Claude from the next `/clear` or new session: Claude Code keeps the prompt a conversation started with.

While the sidebar is docked with **Todo** on, ctui runs Claude's own TaskCreate and TaskUpdate calls itself, so the list shows once, in the sidebar, and Claude Code's own list stays hidden.

## Privacy and data

ctui makes no network calls, and nothing it reads leaves your machine. [What ctui watches](#what-ctui-watches) writes out every program it starts.

What ctui stores, and for how long:

- **Cost totals**, only while **Limits cost** is on: for each session that ended this month, its dollar total and its transcript's size and modification time, in ctui's own store, a JSON file under Claude Code's configuration directory. The first scan in a new month deletes the earlier months' totals.
- **Settings** you change in `/ctui` and the **fold state** of the sections: in the same store, under the keys `settings` and `folded`, those of sections from other plugins included, until you change or reset them. Claude Code deletes the store after 30 days without a session.
- **Sidebar and menu state**: the folds and lists you click in a session, scroll, what each other section lists, the turn footers' mode and model, where you are in the `/ctui` menu, which toasts about sections from other plugins you saw, whether a turn of the main conversation runs, and which shell or subagent you opened last, with its command or description and the path of the shell's output file. Claude Code holds these for the session only, ctui writes none of them to disk, and `/clear` empties them.
- **The last reply's token counts**, for the context section: how many tokens came from the cache, how many were new and how many the reply had, or that a compaction came after it. ctui keeps them with the conversation, also while the section is off, so that `/resume`, `/branch` and a rewind bring them back. Claude Code writes them into the session's transcript file under `~/.claude/projects` (or `$CLAUDE_CONFIG_DIR/projects`), where Claude can read them with its tools, and deletes them with that file. A session after `/clear` starts without them.
- **The skills the session loaded**, for the skills section: each skill's name and source, the time of its first load, whether it failed, and the type of the subagent that loaded it. ctui keeps them with the conversation in the same way, in the session's transcript file, also while the section is off. A session after `/clear` starts without them.
- **The subagents and Workflow runs the session started**, for the agents-and-shells section: each one's id, type and description, how and when it ended, how long it ran, and the short reason of a failure. ctui keeps the last 300 with the conversation in the same way, in the session's transcript file, also while the section and its toasts are off. A session after `/clear` starts with only those that still run.
- **The calls of MCP tools**, for the MCP section: each called tool's name, how many calls it had, how many failed, and the type of the subagent that called it. ctui keeps them with the conversation in the same way, in the session's transcript file, also while the section is off. A session after `/clear` starts without them.
- **The speed of the last 30 turns**, for the speed section: for the last turn its id, the time of its last request, the time to its first token, how fast the model read the prompt, and how many tokens it wrote in how much time; for each turn before it, one number, its tokens per second. ctui keeps them with the conversation in the same way and in the same file as the token counts, also while the section is off. While a turn runs, ctui also holds an estimate for the session only.

What ctui reads:

- `~/.claude.json` (or `$CLAUDE_CONFIG_DIR/.claude.json`), for the MCP section. That file also holds your sign-in and account data; ctui keeps only the names of your MCP servers (your own and this project's), never a server's config, which can hold secrets.
- The `.mcp.json` files from the working directory up, and the managed `managed-mcp.json`: server names only.
- Your Claude Code settings, for which project MCP servers you approved and the model's effort, and the managed settings, for the names of managed MCP servers.
- With the `inherit` theme and a custom Claude Code theme, that theme's file from `~/.claude/themes/`, to tint the sidebar and its row below the pointer.
- In a git repository, the `.git` file of the working tree, which says whether it is a linked worktree. ctui looks for it from the working directory up.
- Claude Code's own list of MCP servers, with their states, and its list of tools, for the MCP section. ctui starts no server and contacts none.
- The session's messages: to fill the skills and MCP sections of a session for which ctui kept no skills or calls, with the messages of its subagents, to fill the list of ended subagents and Workflow runs in the same case, and, on a model with TodoWrite instead of the Task tools, to fill the todo section. For a subagent whose end ctui did not see, ctui reads its messages to find whether it answered. ctui keeps only the data named above for the subagents and Workflow runs, the names of the skills and commands used, whether a load failed, the names of the MCP tools called and whether a call failed, the type of the subagent that loaded a skill or called a tool, whether each skill's folder is yours or the project's, and the last TodoWrite call's list.
- The output file of a background shell, only while you have its output open: the last 68 KiB, each second that the file changed. ctui shows the last 64 KiB. While you are scrolled up, it reads up to 512 KiB from the start of the shown text, and the last 4 KiB. It then shows up to 98,000 characters. ctui holds the output in memory only, and drops it when you close the view.
- The messages of a subagent, while you have it open: each second until it ends. ctui holds them in memory only. For each subagent with a visible row, ctui also asks for the last message, and keeps only whether Claude Code gives it, because a row without messages has no click.
- Claude Code's list of skills and commands, with their sources and descriptions, for the skills section, again after each turn. ctui holds it in memory only.
- The sections that other plugins give to ctui, each second. ctui holds the last answer in memory only, and gives each of these plugins the settings that you chose for all such sections.
- This month's transcripts' cost lines, only while **Limits cost** is on, through the `grep` under [What ctui watches](#what-ctui-watches).

## What ctui watches

ctui runs as a mod in every Claude Code session where the plugin is enabled. It watches Bash tool calls and subagent events to show background shells and agents, Claude's task tool calls for the todo section, and which skills and commands the chat invokes, with Claude Code's skill and command lists, for the skills section. Once you turn on **Cost** in `/ctui`, or **Limits cost** in `/config` (it is off by default), and while the Limits cost row shows, it also searches this month's Claude Code transcripts under `~/.claude/projects` (or `$CLAUDE_CONFIG_DIR/projects`) for their cost lines, reads only those lines, and keeps each session's dollar total to add up the month. Set **Limits cost** back to off to stop it. [Privacy and data](#privacy-and-data) lists every file and message ctui reads, what it keeps from each, and for how long.

Some of its hooks run in every session. A submitted prompt and a finished turn give the hook only their permission mode, for the turn footer, and the end of a turn also ends the estimate of the speed section and stops the moving mark of the todo section; a finished tool call gives it only the server the call came from (`mcp_server`), while the `mcp` section is on; and `tool.call` gives it the tool name, to refresh `git`, and for an MCP tool also the call's id, which subagent made the call and whether it failed, to count the calls. Each of these events passes on unchanged, and ctui keeps nothing else from them.

The programs ctui runs are these four, and nothing else:

- `git --no-optional-locks status --porcelain=v2 --branch`
- `git --no-optional-locks stash list`
- `git --no-optional-locks diff --numstat HEAD`
- `grep -h -F '"type":"cost-state"' -- <transcripts>`, where `<transcripts>` are this month's transcript files whose cost ctui hasn't read yet, while the Limits cost row shows

The three `git` commands, run in the working directory for the sidebar header, only read the repository, and take no lock on it. Every argument is fixed text or a file path, never your conversation or a file's text, and the output of all four stays inside ctui, on your machine.

ctui calls Claude Code's tools itself in two cases only: `TaskList`, to read the session's task list for the todo section, and, while the sidebar is docked with **Todo** on, the main conversation's `TaskCreate` and `TaskUpdate` calls, which it runs for Claude so Claude Code's own list stays hidden. A subagent's task calls pass on to Claude Code unchanged.

ctui never writes a settings file. It changes one variable, `CLAUDE_CODE_ENABLE_TODO_TOOLS`, which it sets for the session while **Task tools** is on. Every second it reads its own store, for a setting or a fold that another session saved.

With **Task tools** on, ctui's `tool.describe` hook changes what Claude reads about its tools in two ways: it keeps the tools that start and update a task list (`TaskCreate` and `TaskUpdate`, or `TodoWrite`) in the prompt rather than deferred, and adds one line to `TaskCreate`'s or `TodoWrite`'s description asking Claude to make a list for a request with two or more outcomes. Its `prompt.compose` hook then also adds a short section to Claude's prompt asking for one task per outcome a request names.

ctui adds `$.ctui` for other plugins (`engine.create`), with two calls. Every second it calls `$.ctui.sections` to ask them for their sections, and a click on a row of such a section calls `$.ctui.action` with the section's id and the row's action. Any plugin that hooks these calls sees them. ctui does not control what the other plugin does with a click.

These hooks change what Claude Code draws or does:

- **Closing the sidebar.** You can't close the sidebar yourself (`ui.close`); only ctui's own close passes.
- **Scrolling the sidebar.** ctui takes the sidebar's scroll (`ui.scroll`) and moves its sections itself, below a header that stays; Claude Code's own scroll never runs.
- **The gear** in the sidebar's footer opens the `/ctui` menu.
- **The `/ctui` menu.** `ctrl+x` then `k` opens and closes it, at the prompt too. While the menu has the keyboard, ctui also takes `↑`, `↓`, `←`, `→`, space, `x`, `k`, `j` and `r` (`ui.key`). ctui gets no other key press. It reads where the keyboard is in the menu (`ui.focus`), and takes the menu's scroll (`ui.scroll`) and clicks (`ui.message`). Esc in a submenu goes back a level instead of closing the menu (`ui.close`); at the top, Esc closes it. `/ctui` first asks Claude Code where the session draws. When that is only VS Code or a mobile app, it opens no menu and tells you to use the CLI. Enter on a row (`ui.press`) and text in the Monthly cost field or the Themes filter (`ui.input`) pass on to Claude Code first; ctui then opens the level, saves or resets the setting in its own store, or filters the Themes.
- **The sidebar's place.** While the sidebar has the keyboard, ctui closes it, opens the menu or a view, and opens it again behind that.
- **The view of a shell or a subagent** takes the whole window. While your prompt has text, it opens beside the transcript without the keyboard, and the prompt keeps its text. It scrolls with Claude Code's own keys; ctui reads only whether a scroll (`ui.scroll`) reached the last row, to follow new rows again. While you are scrolled up, the rows on the screen stay in place and new output comes below them. The view shows the last 64 KiB of a shell's output. While you are scrolled up, it adds new output until the text has 98,000 characters, near the limit of Claude Code for one drawing. Scroll to the end to see the newest output. The view can't stop the shell or the subagent.
- **Tool groups** are drawn expanded, so each call shows as its own row.
- **Transcript rows** are restyled: Claude's replies, your own prompts, the Read, Edit, Write and Bash rows, the line under the prompt (`model · effort` added) and each turn's footer (its mode and model added).
- **Task calls.** While the sidebar is docked with **Todo** on, the main conversation's `TaskCreate` and `TaskUpdate` calls run as ctui's, as above; a subagent's pass on.
- **`/ctui`** is answered by ctui.

These hooks read their event and pass it on unchanged:

- A background Bash call's result: its command, which shows in its toasts and under Agents & shells, and the path of its output file. ctui reads that file only while you have the shell's output open.
- A Workflow call's result: the run's id, name and `transcriptDir`, where ctui checks which run a background shell's agent belongs to. It looks only for that agent's transcript file, and reads none.
- Task notifications (`prompt.submit` and `session.append`): their text is parsed for the task's id, status, summary and run time, to end its row and raise its toast, which names the task and its time or its failure reason. Only tasks ctui already shows are matched, and the shell whose output is open, for its state.
- A subagent's start and failure (`agent.spawn`, `StopFailure`): its type, description and error word. A `TaskStop` or `TodoWrite` result: the task's id, or the list.
- A call of the Skill tool: the skill's name, which subagent made the call, and whether it failed. ctui then looks up the type of that subagent.
- An invoked skill or command: its name, its source, and the folder line its text opens with.
- Each model step and `/effort`: the model and effort level, for the line under the prompt. A step of the main conversation also tells that a turn runs, for the moving mark of the todo section, and gives its token counts and whether it ended normally, for the context and speed sections. For the speed section, ctui also takes the time of the first and the last piece of the reply as it streams, and counts the characters of its text and thinking. It passes each piece on unchanged, and keeps none of the text.
- A compaction (`PostCompact`): only that it happened, for the context section. ctui does not read its summary.
- A `/cd`: the new working directory.
- A prompt you type: it reopens the sidebar when an earlier open waited for room.

## Troubleshooting

**No sidebar.** The sidebar docks only in fullscreen (`"tui": "fullscreen"` in `settings.json`, or `CLAUDE_CODE_NO_FLICKER=1`) and in a terminal at least 110 columns wide; narrower, or on the main screen, ctui draws none. Claude Code docks a pane ctui opens on its own only from 144 columns: between 110 and 143, the sidebar opens with your first prompt or when you open the `/ctui` menu, and from then on it docks from 110.

**`/ctui` opens something else.** Another plugin's command already holds `/ctui`, and ctui says so in a toast once per session. Change ctui's settings under ctui in `/config` instead.

**The todo section says `no task tools on this model`.** **Task tools** is off: turn it on in `/ctui` › **Sidebar plugins** › **Todo**.

**Some parts don't work under an organization's management.** Where an organization manages Claude Code, Claude Code skips some of ctui's hooks; see **Managed Claude Code** below for what that turns off.

**A section from another plugin does not show.** A toast names the section and the cause: update that plugin, or ctui, as the toast says. With no toast, look in `/ctui` › **Sidebar plugins** for its eye, and check that its plugin is on. A plugin whose hook throws an error loses its section with no toast.

## Known differences

Some parts of the design renders are Claude Code's own and stay as Claude Code draws them: the sidebar's frame and close button, the prompt box, the permission-mode pill, the main background, and the rows of tools other than Read, Edit, Write and Bash. See [the full list](https://github.com/a1exk-dev/claude-tui/blob/main/docs/configuration.md#known-differences-from-the-renders).

**Managed Claude Code.** Where an organization manages Claude Code (managed settings, or a Team or Enterprise sign-in), Claude Code skips 8 of ctui's hooks. Then the skills section misses the skills that you type as `/name`, Claude gets no task-list instruction, the turn footer drops its mode, MCP sources don't update after `/cd` or a finished call, a failed agent shows no reason, and the context section keeps its old numbers after a compaction until the next reply. `claude plugin validate` lists the skipped hooks.

## Support

For help and bug reports, open an issue in [GitHub Issues](https://github.com/a1exk-dev/claude-tui/issues). Report a security problem privately through [GitHub private vulnerability reporting](https://github.com/a1exk-dev/claude-tui/security/advisories/new), not in a public issue.

## License

MIT. The Themes in `themes/` are generated from the built-in theme palettes of [Omarchy](https://github.com/basecamp/omarchy) 4.0.4, also MIT-licensed; both notices are in [LICENSE](LICENSE).
