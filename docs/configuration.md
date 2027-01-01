# Configuring ctui

You change ctui's settings in two places. For each setting, the first correct value of this list wins:

1. The value from `/ctui`. ctui saves it in its own store, a JSON file under Claude Code's configuration directory. A change applies at once, and other open sessions follow within a second.
2. The value in `/config`, under ctui. `/plugin install` also lists these settings on its "Configure ctui" screen. Claude Code saves them in your user `settings.json`, under `pluginConfigs["ctui@claude-tui"].options`, and reloads ctui at each change.
3. The default.

So a change in `/config` has no effect on a setting that you changed in `/ctui`. Claude Code deletes ctui's store after 30 days without a session, and your `/config` values then apply again.

ctui works only in the Claude Code CLI. In VS Code and the mobile apps, `/ctui` opens no menu, and the Sidebar stays empty.

The Sidebar docks only in fullscreen (the `"tui": "fullscreen"` setting or `CLAUDE_CODE_NO_FLICKER=1`) in a terminal 110 or more columns wide. Otherwise ctui draws no Sidebar. The toasts, the transcript rows and the line under the prompt work on the main screen too.

## Sidebar plugins

The Sidebar shows the `git` header at the top, the `versions` footer at the bottom, and the sections between them, in this order unless `order` sets another. The header and footer are always on. Each section has an `<id>_enable` setting, on by default. In `/ctui` › Sidebar plugins, `x` turns the selected section on or off and `k`/`j` move it, and Enter opens the section's own settings (`Start state` and the options below). The sections, between the header and the footer, fold and unfold when you click anywhere on their title row: the `▼` or `▶`, the title and its `:`, the space between, or the count or folded summary at the right.

`Start state` sets the fold a section starts from:

- `last`, the default: the fold you left it in, also after a restart. All sessions share this one fold state. A section you never folded is expanded.
- `folded` or `expanded`: a click then holds only until Claude Code stops.

`Row limit` sets how many items a list of Skills, MCP or Agents & shells shows before you click `↓ more`: 1 to 20, or `all`. The default is 4. The lists of available skills and of unused MCP servers always show all their items.

`Row limit` and the row `Sidebar`, which turns the whole Sidebar off, are only in `/ctui`. In the menu, `•` marks a setting that you changed there. `r` deletes that value, and the value of `/config` or the default applies again. `Reset all` deletes all of them, but not the fold state that `last` keeps.

A section from another plugin, such as `acme.weather`, is in the same list in `/ctui`. The [author guide](author-guide.md) tells how to write such a plugin. New ones stand below the sections of ctui, in the order of their ids. You turn them on and off, move and fold them in the same way, and Enter opens `Start state` and the settings that the plugin declares: an on/off value, a choice or a `Row limit`. They are only in `/ctui`, not in `/config`. When the plugin is off or absent, ctui keeps the section's position, fold and settings.

In `/config`, `<id>_folded` is the same setting as `Start state`: `true` is `folded`, `false` is `expanded`, and no value is `last`.

| Id | Shows | Settings (`/config` title) |
|---|---|---|
| `git` | Header: the path, the branch, ahead and behind, staged, modified, untracked and stashed counts, and lines changed. Always on. | |
| `context` | What fills the context window after Claude's last reply. The title reads the tokens, the window and the percent, folded and expanded: `82k / 200k  41%`. The body is a bar and 3 rows: `from the cache`, `new input` and `last reply`. After a compaction, the title reads `compacted` until the next reply. After an interrupted reply, `~` marks the values of the reply before it. | `context_enable` (Context section), `context_folded` (Context folded) |
| `speed` | How fast the model answers in the main conversation. `TTFT` is the time to the first token, `PP` the speed at which the model reads the prompt, and `TG` the speed at which it writes, both in tokens per second. The values are those of the last turn. While a turn runs, `TG` is an estimate with `~`, for example `~45 t/s`. `–` shows for a value that ctui cannot measure, for example `PP` and `TG` after an interrupted reply. From 2 turns with a `TG`, a chart has 1 bar for each turn, for a maximum of 30 turns, with the highest and the lowest `TG` at the right. Folded, the title reads `TG`. | `speed_enable` (Speed section), `speed_folded` (Speed folded) |
| `limits` | First a `cost` row: this month's cost against your monthly limit, as a bar and its percent with `62.00$ of 100$` under them. Then the 5-hour and weekly usage limits (or a gateway's `spend` limit), each with a bar, its percent and when it resets. The cost row shows only once you turn on `limits_cost`, and on a Claude plan only when it is `on`. With neither, it reads `no limits reported`. Folded, it reads the cost in whole dollars, then each limit's percent: `62$  5h 34%  wk 81%`. | `limits_enable` (Limits section), `limits_folded` (Limits folded), `limits_cost` (Limits cost), `limits_cost_monthly` (Limits monthly cost) |
| `todo` | Claude's task list. The title reads the done tasks and all tasks: `4/7`. The body is a strip with one part for each task, then the last done task, each task in progress and the next 2. A click on the body shows all tasks. The mark of a task in progress moves only while the main conversation runs. Folded, the title counts the tasks in progress, done and waiting. | `todo_enable` (Todo section), `todo_folded` (Todo folded), `todo_tools` (Task tools) |
| `skills` | The skills this chat loaded, the newest first use at the top. The title reads the used skills and all skills: `8/24`. Each row has the icon and the name of its source at the right: `user`, `project`, `built-in`, `synced`, a plugin's or an MCP server's name. `@Explore` in its place means that only that subagent loaded the skill. The mark moves while a skill loads, and `failed` means that no load worked. A click on a skill shows its description. `16 more available` opens the list of the other skills, A–Z. `/clear` starts empty. `/resume`, `/branch` and a rewind bring back the skills of that conversation. In a session from before ctui 2.0.0, a skill used before a compaction is missing. | `skills_enable` (Skills section), `skills_folded` (Skills folded) |
| `mcp` | The MCP servers with a call in this chat, a problem or a connection in progress: servers with a problem first, then those with a call in progress, then the others, each A–Z. The title reads the connected servers and all servers: `3/8`. The text at the right is the number of calls (`×3`), `sign in`, `connecting`, `failed` or `off`. The mark moves while a call runs. A click on a server with `+` shows each tool that it ran, the newest call first: `1 failed` counts the failed calls, and `@Explore` means that only that subagent called the tool. A call that you stop is not a failed call. `3 not used` opens the list of the other servers, A–Z, with their source and their number of tools, or `off`. This number counts the tools that Claude receives. `/mcp` can show a higher number, because it also counts the tools that a server keeps for an app. The source is `user`, `project`, `local`, `claude.ai`, a plugin's name, `managed` or `enterprise`, read from the config files without contacting any server; a server none of them holds reads `dynamic` (as `--mcp-config` adds), and running one of its tools corrects the source. `/clear` starts empty. `/resume`, `/branch` and a rewind bring back the calls of that conversation. | `mcp_enable` (MCP section), `mcp_folded` (MCP folded) |
| `agents` | "Agents & shells": running subagents, background shells and Workflow runs, in a group for each kind, with their elapsed time. A subagent that another one started stands below it. `5 ended · 1 failed` opens the list of the ended subagents and Workflow runs, the newest first, with the reason of each failure. A click on a shell opens its live output, and a click on a subagent opens its messages. | `agents_enable` (Agents & shells section), `agents_folded` (Agents & shells folded), `agents_toasts` (Agent and shell toasts) |
| `versions` | Footer: the Claude Code version, ctui's installed version (or `local` when loaded by `--plugin-dir`) and the Theme's name (`inherit` with none), on one row where it fits, else two. Always on. | |

## Other settings

| Setting (`/config` title) | Default | What it does |
|---|---|---|
| `order` (Sidebar order) | empty | The sections' order, as comma-separated ids, such as `mcp, todo, context`. Ids it leaves out follow in the default order above, but `speed` goes directly after `context`. For example, `mcp, context, todo` shows `mcp, context, speed, todo, limits, skills, agents`. Repeated ids are ignored, and so are `git` and `versions`, which never move. The id of a section from another plugin, such as `acme.weather`, can stand here too. An id ctui doesn't know shows nothing and keeps its place. Empty means the default order. |
| `limits_cost` (Limits cost) | `off` | Opens the Limits section with a `cost` row: this month's cost (see [The month's cost](#the-months-cost)) against `limits_cost_monthly`. Showing it reads this month's transcripts, so it is off until you turn it on. `auto` hides it on a Claude plan (when Claude Code reports a 5-hour or weekly limit) and shows it everywhere else, behind a gateway too; `on` always shows it, `off` never does. When Claude Code reports no cost, there is no cost row. |
| `limits_cost_monthly` (Limits monthly cost) | 100 | The limit, in USD, the cost row measures against. Over it, the bar fills in the error color and the percent passes 100: `134%`, `134.00$ of 100$`. `0` means no limit: the bar stays empty, there is no percent, and the line under it reads the cost alone, `62.00$`. |
| `todo_tools` (Task tools) | on | Claude Code gives Claude the Task tools (TaskCreate, TaskList, TaskUpdate) by default only on some models; Opus 5.x and Sonnet 5.x don't get them. With this on, ctui sets `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` for each session, and subagents and anything the session starts inherit it. ctui leaves the variable alone when you set it yourself, for example in the `env` block of `settings.json`. With it off, the Todo section reads `no task tools on this model` on such models. It is independent of `todo_enable`. |
| `agents_toasts` (Agent and shell toasts) | on | A one-line toast when a subagent, a background shell or a Workflow run starts, finishes or fails, such as `Explore done: List the folder · 42s`. One that you or Claude stops gives none, and a shell that reaches its time limit counts as failed. In fullscreen it shows at the top right; on the main screen Claude Code shows it as `ctui: <text>` at the right of the line under the prompt. Toasts come at most one every 2 s: failures first, then finishes, then starts. Waiting toasts of the same event merge, such as `4 subagents started: Review the tests, …`, and a new session drops them. ctui's own notices show with this off too. The Sidebar rows show either way. |
| `theme` (Sidebar theme) | `inherit` | `inherit` colors the Sidebar from your current Claude Code theme. When that theme is a custom one that sets no Sidebar background (such as Omarchy's), ctui paints the Sidebar body with the theme's background tinted 6% toward its text, and follows the theme file as it changes; Claude Code's frame around the Sidebar keeps its default color. The other options are the 22 bundled Themes, one per built-in Omarchy theme: `catppuccin`, `catppuccin-latte`, `ethereal`, `everforest`, `flexoki-light`, `gruvbox`, `hackerman`, `kanagawa`, `last-horizon`, `lumon`, `lupine`, `matte-black`, `miasma`, `nord`, `osaka-jade`, `retro-82`, `ristretto`, `rose-pine`, `solitude`, `tokyo-night`, `vantablack`, `white`. A Theme recolors the Sidebar's text and paints its body with the Theme's `composerSidebarBackground`; the rest of Claude Code keeps your `/theme`. Claude Code still draws the Sidebar's frame (the `│` rule, the `✕` row and the row below the body) in your `/theme`'s dock color, so a frame shows around the tint. Pick it in `/ctui` › Themes, which lists the Themes by name with a filter field. To change all of Claude Code's colors, pick the same Theme in `/theme` too, which also makes the frame match the body. Or use a CLI theme as below. |

## The month's cost

The Limits `cost` row adds up every Claude Code session on this computer since the 1st of the month at 00:00 local time, including sessions where ctui didn't run. Each session that has ended counts with the total Claude Code wrote into its transcript (`projects/*/*.jsonl` in `CLAUDE_CONFIG_DIR`, or `~/.claude`), and the session you're in counts with its live cost, as `/cost` shows it. A session counts whole in the month its transcript was last written, so one that runs past midnight on the 1st counts in the new month.

ctui reads the transcripts when a session starts, after `/clear` or `/resume`, and every minute, and only while the row shows. It keeps each session's total in its own store, so a total stays counted after Claude Code deletes old transcripts (after 30 days by default), and it drops last month's totals when the month turns. There's no price table and no network call. The row appears once the first read is done; when a read fails, it shows the totals already kept plus the live cost and tries again a minute later.

The total misses:

- sessions that were killed or crashed, which never write their total;
- `claude -p` and SDK runs, which never write one either;
- other sessions still running: each counts once it ends, runs `/clear` or switches with `/resume`.

## Colors: an example CLI theme

ctui draws with Claude Code's theme colors, so it follows the theme you pick in `/theme`. To give it the colors of the ctui renders, save this as `~/.claude/themes/ctui-dark.json` and pick **ctui dark** in `/theme`, or set `"theme": "custom:ctui-dark"` in `settings.json`. It changes these colors for all of Claude Code, not only for ctui.

```json
{
  "name": "ctui dark",
  "base": "dark",
  "overrides": {
    "text": "#eeeeee",
    "success": "#7fd88f",
    "warning": "#f5a742",
    "error": "#e06c75",
    "suggestion": "#9d7cd8",
    "inactive": "#808080",
    "subtle": "#484848",
    "promptBorder": "#7fd88f",
    "userMessageBackground": "#141414",
    "composerSidebarBackground": "#141414"
  }
}
```

| Key | Where ctui uses it |
|---|---|
| `text` | The Sidebar's main text: the path, the branch, `↑N ↓N`, section titles, the fold arrow and the gear below the pointer, the Limits labels, the Context counts, the Speed values, MCP names, skill names, the task in progress, agent names, the versions. |
| `success` | Git `+staged` and `+added` lines, a Limits bar and each percent below 50%, the last reply in the Context bar, the done parts of the Todo strip and a done task `󰄳`, MCP `󰗡`, a finished agent `󰄳`. |
| `warning` | Git `!modified` and `detached`, a Limits bar and each percent from 50% to 85%, the new input in the Context bar, MCP `󰀨` `sign in` and `󰐾` `connecting`, an MCP tool with a call in progress, the in-progress part of the Todo strip, the in-progress task's `󰪞…󰪥`, which rests as `󰪣`, the `󰪞…󰪥` of a running agent or shell, of a skill that loads and of a folded title (an MCP server's `󰪞…󰪥` has the color of its state), an interrupted tool row. |
| `error` | Git `-removed` lines, a Limits bar and each percent from 85%, MCP `󰅙` `failed` and `1 failed`, a failed agent or skill load `󰅙`, a failed tool row. |
| `suggestion` | Git `≡stashes`, the cached part of the Context bar, the last turn's bar in the Speed chart. |
| `inactive` | The Git glyphs leading the branch, changeset and lines-changed rows, Git `?untracked` and "lines changed", the fold arrows, section counts and folded summaries, tokens, cost and reset times, the Speed labels and the bars of older turns, MCP `×3`, called tools, `@Explore`, unused servers with their sources and `N tools`, `no calls yet`, skill sources and their icons, the available skills and an open description, `no skills used yet`, done tasks and pending task text, the icons and names of the agent and shell groups, agent details and elapsed times, `↓ more`, `↑ less`, `+` and `−`, the thumb of the scroll bar, the versions labels and the gear. |
| `subtle` | The `─` rules between Sidebar sections and the `═` rule under the git header, the empty `░` part of each bar, the scale of the Speed chart, MCP `󰍷` `off`, a stopped agent `󰍷`, the `└` of a nested agent, the pending task `󰄰` and its part of the Todo strip, the `│` in the versions footer, the track of the scroll bar. |
| `promptBorder` | The `┃` bar beside your prompts in the transcript. Claude Code also colors the prompt's `─` rules with it. |
| `userMessageBackground` | The panel behind your prompts in the transcript. |
| `userMessageBackgroundHover` | The background of a Sidebar title row, of a list row with a click and of the gear below the pointer, when ctui does not know the hex of both the Sidebar's background and `text`, for example with a built-in theme. With both, ctui mixes 12% of `text` into the background. |
| `composerSidebarBackground` | The Sidebar's background. Claude Code paints the dock with it, and only a theme picked in `/theme` sets it. |

`base` supplies every key the file leaves out. Keys outside this list (`claude`, `diffAdded`, ...) color the rest of Claude Code; add them to the same `overrides` if you want.

## Main background

Claude Code draws the transcript on your terminal's own background, and no theme key changes it. To match the renders, set your terminal's background to `#0a0a0a`.

With a ctui Theme, set the terminal to that Theme's background instead, for the glass look: the Sidebar's background is the Theme's background tinted slightly toward its text color, so it stands just off the transcript.

<!-- Generated by `node scripts/themes.ts`. -->

| Theme | Mode | Terminal background |
|---|---|---|
| `catppuccin` | dark | `#1e1e2e` |
| `catppuccin-latte` | light | `#eff1f5` |
| `ethereal` | dark | `#060b1e` |
| `everforest` | dark | `#2d353b` |
| `flexoki-light` | light | `#fffcf0` |
| `gruvbox` | dark | `#282828` |
| `hackerman` | dark | `#0b0c16` |
| `kanagawa` | dark | `#1f1f28` |
| `last-horizon` | dark | `#0c0b0c` |
| `lumon` | dark | `#16242d` |
| `lupine` | light | `#fafafa` |
| `matte-black` | dark | `#121212` |
| `miasma` | dark | `#222222` |
| `nord` | dark | `#2e3440` |
| `osaka-jade` | dark | `#111c18` |
| `retro-82` | dark | `#05182e` |
| `ristretto` | dark | `#2c2525` |
| `rose-pine` | light | `#faf4ed` |
| `solitude` | dark | `#101315` |
| `tokyo-night` | dark | `#1a1b26` |
| `vantablack` | dark | `#000000` |
| `white` | light | `#ffffff` |

<!-- End of generated table. -->

The snippets below use `#0a0a0a`; put the Theme's background in its place.

**Ghostty**, `~/.config/ghostty/config`:

```ini
background = #0a0a0a
```

**Kitty**, `~/.config/kitty/kitty.conf`:

```ini
background #0a0a0a
```

**Alacritty**, `~/.config/alacritty/alacritty.toml`:

```toml
[colors.primary]
background = "#0a0a0a"
```

**WezTerm**, `~/.wezterm.lua`:

```lua
config.colors = { background = '#0a0a0a' }
```

**foot**, `~/.config/foot/foot.ini` (`[colors]` before foot 1.24):

```ini
[colors-dark]
background=0a0a0a
```

**iTerm2**: Settings → Profiles → Colors, click **Background** and enter `0a0a0a`.

**Windows Terminal**, `settings.json`, for every profile:

```json
{
  "profiles": {
    "defaults": {
      "background": "#0a0a0a"
    }
  }
}
```

## Known differences from the renders

Claude Code draws these, or the mods API can't reach them.

| Render | ctui | Source |
|---|---|---|
| Borderless Sidebar, full height | Claude Code's `│` rule, the `✕` row above the body and the row below it. The dock stops above the prompt. | #8 |
| Sidebar panel `#141414` | The dock's color is the `/theme` theme's `composerSidebarBackground` (`#262626` on the built-in dark). A ctui Theme paints the body, but Claude Code's frame keeps the `/theme` color until you pick the same theme there. | #8, #12, #77 |
| Sidebar always shown | Shown only in fullscreen at 110+ columns. Below 144 columns, a first session docks it only at the first prompt, or when the `/ctui` menu opens. | #9 |
| Round prompt box with "Ask anything" | Claude Code's `─` rules and `❯`. | #20 |
| Main background `#0a0a0a` | The terminal's background. [Main background](#main-background) shows how to set it. | #20 |
| `claude-opus-5-5 · high effort` on the left, `⏵⏵ accept edits` on the right | Claude Code's mode pill and hint on the left, and ctui's `model · effort` on the right (or on its own row when it doesn't fit). With a status line, the label sits on the status-line row. Effort is stale after a session-only `/effort` pick or `--effort` until the next request. | #35 |
| `┃` bar in the permission mode's color | `┃` in `promptBorder`. | #43 |
| `* Grep "parseFlags" · 3 matches` | No row: Claude Code has no Grep tool, so searches show as `$ Bash`. | #34 |
| `$ Bash … · 14 passed` | `N lines`. | #34 |
| Edit diff indented, without a header | Claude Code's `ToolResult`, with its `⎿ Added N lines, removed M lines` line, at full width. | #34 |
| Tools other than Read, Edit, Write, Bash | Claude Code's `● Name(args)` rows. | #34 |
| `▣ accept edits · claude-opus-5-5 · 12.3s` | `✻ accept edits · claude-opus-5-5 · Baked for 12s · done 8:57 PM`. Lines from an earlier process stay plain. | #36 |
| Pinned prompt at the top while scrolling (fullscreen) | Claude Code's own sticky header, without the `┃` bar. | #19 |
