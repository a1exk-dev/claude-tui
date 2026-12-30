# Sidebar interactions and saved states

This document tells which interactions and saved states the ctui Sidebar and the `/ctui` menu can have. It answers [Which interactions and saved states can the Sidebar have?](https://github.com/a1exk-dev/claude-tui/issues/507). The research date is 2026-12-30.

## Result

| Interaction | Verdict | Engine feature | Main limit |
|---|---|---|---|
| Background on the row below the pointer | Feasible | `hover: { scope, backgroundColor }` | ctui has no color role for this background |
| Click on any row | Feasible | `Client`, `surface.post`, `ui.message` | A moving mark needs a second `Client` in the row |
| Gear in the footer | Needs a spike | `Client` or `Button`, then `$.ui.open` | An open from a `Client` click does not count as an open that the person asked for |
| Menu: click a row or a value | Needs a spike | `Client`, `ui.message`, `$.ui.focus` | A `Client` is outside the focus ring |
| Menu: select a row with the pointer | Needs a spike | `Client` `enter` and `move`, `$.ui.focus` | The menu must keep the keyboard |
| Menu: click `▲` or `▼` to move a section | Needs a spike | The same as a click on a value | A moved row gets a new position below the pointer |
| Dialog: pane in the dock | Feasible, in use | `$.ui.open` | It covers the Sidebar, not the transcript |
| Dialog: pane that floats over the transcript | Not available | None | A pane is only `dock` or `inline` |
| Dialog: absolute `Box` over the transcript | Needs a spike | `position: "absolute"` | No keyboard focus is documented for it |
| Fold state `last` | Feasible | `$.store` | All sessions share one store |
| Reset that removes a value from `settings.json` | Not available in `$.config` | None | `$.config` has only `list` and `set` |
| Reset that removes a value from `$.store` | Feasible | `$.store.delete` | `/config` does not show a value in `$.store` |
| Key that opens the menu, set by the person | Feasible | `command:ctui` in `keybindings.json` | ctui cannot add the key |
| Key that opens the menu, set by ctui | Not available on the floor or the pin | `ui.key`, from 2.1.333 | ctui must raise the support floor |

"Feasible" means that the typings or the documentation give the feature. It does not mean that a live session measured the look in ctui. This research started no live session.

These facts have the largest effect on the design:

1. Save the fold state in `$.store`. A write there does not reload ctui and adds no transcript row.
2. Do not send the gear click through a `Client` before a spike. Between 110 and 143 terminal columns, the menu can stay closed.
3. If the menu saves its settings in `$.store`, a reset is a real delete, and a change does not reload ctui. The cost is that `/config` can show a different value.
4. A person can bind a key to `/ctui` today. Only the documentation of ctui must change.

## Sources

- **PIN**: `vendor/claude-code-types/claude-code/index.d.ts`, written by Claude Code 2.1.300. `L` is a line.
- **FLOOR**: `vendor/claude-code-types-floor/claude-code/index.d.ts`, written by Claude Code 2.1.292.
- **DOCS**: pages below `https://code.claude.com/docs/en/`, read on 2026-12-30. They describe the current release, 2.1.358, which is newer than the pin.
- **ENGINE**: the program code in the npm package `@anthropic-ai/claude-code-linux-x64`, versions 2.1.292 and 2.1.300. This is a read of minified code, not a documented contract. A new version can change it.
- **MEM**: an entry of `MEMORY.md`, given by its title.
- **OC**: [opencode-status-sidebar](https://github.com/a1exk-dev/opencode-status-sidebar) 1.0.1, the reference for the behavior.

Unless an entry tells something else, the types that it names are the same on the floor and on the pin. I compared `BoxHoverProps`, `TextHoverProps`, `ClientPointerEvent`, `ClientProps`, `ClientSurface`, `PaneOpenArgs`, `UiMessageArgument`, `$.config` and `$.store` with a diff. Only `ButtonProps` and the spacing props of `BoxProps` changed.

## Row background and row click

### Background below the pointer

Verdict: feasible on the floor and on the pin.

OC gives a row the row background while the pointer is on it (OC `src/parts/click-item.tsx`, `src/sidebar/sidebar.tsx`).

- A `Box` can change its `backgroundColor` while the pointer is over it (PIN L889-918). The surface draws the change. No hook runs.
- A `scope` name connects elements in different places. All elements with the same `scope` light together (PIN L891-898).
- ctui already uses a `scope` for the fold arrow and the title. This hover changes the text color only (`ctui/hooks/foldrow.tsx`, `ctui/hooks/press.tsx`).

Limits:

- The background needs a color. No role of ctui is a row background (MEM "Sidebar colors inherit the Claude Code theme"). Each ctui Theme file already has the key `userMessageBackgroundHover`. That key is not in the `ThemeKey` list, but the typings tell that other keys of a theme also resolve (PIN L13194-13201).
- The mouse works only in fullscreen rendering (DOCS `fullscreen`, "Use the mouse"). The Sidebar exists only there, so this limit does not change the Sidebar. The setting `CLAUDE_CODE_DISABLE_MOUSE=1` stops each hover and click.
- The VS Code extension ignores `hover` (DOCS `plugins/mods/reference`, "Props the VS Code extension ignores"). ctui draws an empty Sidebar there.

Known problems that can come back:

- MEM "Engine-pinned expectations", `hover-underline`: 2.1.292 underlines the row below the pointer. 2.1.300 does not. A background on the floor can thus also show an underline.
- MEM "The Sidebar adapts to the dock's engine chrome": a row `Client` with only `flexGrow` was 1 cell too wide. The new background makes such an error visible.
- MEM "A Nerd Font icon takes two spaces after it": the engine counts a glyph as 1 cell, and the terminal draws 2 cells. Look at the background at the glyph.

Check live: the paint of the blank cells in the row, the paint below a sweep, and the color with `inherit` and with a Theme.

### Click on any row

Verdict: feasible on the floor and on the pin, for a skill, a server, a shell, a subagent, a todo and `↓ more`.

- A `Client` gets the pointer events `down`, `move`, `up`, `enter` and `leave` for its full region (PIN L1475-1526).
- `surface.post` sends data to the hook `ui.message`, and `e.element` is the key of the `Client` (PIN L1629-1637, L14681-14712).
- ctui does this for the title rows. A live check on 2.1.292 showed that a click works on the title, the blank middle and the count, and after a scroll ([Can a whole section title row fold its section?](https://github.com/a1exk-dev/claude-tui/issues/83)).
- OC runs an action when the button goes up on the same row (OC `src/parts/release-click.ts`). A `Client` can do the same. It gets the `up` event also outside its region, with a position outside the edges (PIN L1479-1482).

Limits:

- A `Client` cannot hold a different `Client` (PIN L1435-1442). A row with a sweep is thus 2 `Client`s side by side: the mark and the text. Both must post the click, and both must have the same `scope`. As an alternative, one row module can draw the sweep itself with `surface.every` (PIN L1611-1617).
- One `Client` sends a maximum of 1 post for each frame. A later post replaces an earlier one (PIN L1629-1637).
- A `Client` is not in the focus ring. `$.ui.focus` takes only a `Button`, an `Input` or a `Select` (PIN `UiFocusArgs`). Each new click row thus needs a `Button` for the keyboard, or it works only with the mouse.
- The directory accepts a `Client` only in the body of the render hook, with a fixed `module` path (MEM "Sidebar plugins are pure; only `register.tsx` touches `$`"). A new row module needs a new placeholder type in `ctui/plugins/clients.ts`.

Known problems that can come back:

- A key that changes during a click loses the click. The title row had this problem when the Pane had the focus (MEM "Sidebar colors inherit the Claude Code theme", #83). Keep one key for each row, with the focus and without it.
- A list changes while the person clicks. Make the key from the id of the item, not from its position. ctui has 2 sections that can leave the same key `spinner-1` (`ctui/plugins/clients.ts`).
- The fold line of a section must stay still (`no-nested-client` in MEM "Engine-pinned expectations").
- Each open row changes the height of a scroll stop. `scrollWindow()` must count that height (MEM "The Sidebar adapts to the dock's engine chrome").

## Gear in the footer

Verdict: needs a spike. The draw and the click are feasible. The open of the menu is the open point.

OC draws `U+F013` at the right edge of the versions footer. The gear has the row background below the pointer (OC `src/sidebar/versions.tsx`).

There are 2 ways to draw the gear:

| | `Client` with `press.tsx` | `Button` with `plain` |
|---|---|---|
| Color at rest | Each role | Only `dimColor`, which is the `inactive` color of `/theme` |
| Color below the pointer | Each role | `hover` colors, but the engine also inverts the button (PIN L1175-1184) |
| Event | `ui.message` | `ui.press` |
| Counts as an open that the person asked for | No (ENGINE) | Yes (PIN L7526-7530, ENGINE) |
| In the focus ring | No | Yes |

The open point has 2 parts:

1. **Place.** An open that answers a command, a prompt or a press gets a place at each width. A different open waits below 144 columns, or below 110 columns after the person asked for that pane before (PIN L7526-7530). The typings do not name `ui.message` as input of the person. In ENGINE 2.1.292 and 2.1.300, the list of these events has `ui.press`, `ui.input`, `ui.select`, and a command, prompt or scroll of the person. It does not have `ui.message`. When the person closes the menu, the engine forgets the earlier request (PIN L7528-7530). Thus a click on a `Client` gear at 110 to 143 columns can leave the menu closed.
2. **Keyboard.** The engine gives `focus: true` only while the prompt is empty and no pane has the focus (PIN L7549-7558; DOCS `plugins/mods/interface`, "How a pane gets keyboard focus"). ENGINE makes the same test in 2.1.292 and 2.1.300. When the click gives the focus to the Sidebar, the menu can open without the keyboard, or behind the Sidebar tab.

The spike must compare the 2 ways at 120 and at 160 columns. It must use an empty prompt and a prompt with text, and the Sidebar with and without the focus. A `Button` gear is the safer start for the place, because its press is an open that the person asked for. Its keyboard has the same open question, because a click can give the focus to the Sidebar.

Known problems that can come back:

- The gear needs the start steps of the command: test `$.config.list()`, save a waiting order, and set the start level (MEM "`/ctui` is one instant menu; it survives each settings reload"). Use one shared path. But write each `$.config.set` in the body of the hook, because the directory refuses a helper that writes.
- The footer has 1 row where the text fits, else 2 rows (`ctui/plugins/versions/index.tsx`). The gear takes width. A long Theme name can then change the footer to 2 rows and take 1 row from the sections.

## Mouse control in the menu

Verdict: needs a spike. The events exist on the floor and on the pin.

In OC, the pointer selects a row, a click does the same as `enter`, and a click on `‹`, `›`, the eye, `▲` or `▼` changes the row (OC `docs/users/settings.md`, "Keys and mouse").

What works today: a click on the `›` of a menu row, because `›` is a `Button`. The label and the value are text of ctui, and a click on them does nothing (`ctui/hooks/menu.tsx`).

There are 3 designs:

| Design | Gain | Problem |
|---|---|---|
| Keep the `›` `Button`, and draw the label, the value and the signs as `Client`s | Works with the types of the floor. The ring and the colors stay | The click can take the focus from the menu |
| One `Button` for each row, with `Text` children | A click anywhere presses the row, and it stays in the ring | Needs 2.1.295 (DOCS `plugins/mods/reference`, "Buttons with children"). The engine inverts the row below the pointer. The signs cannot have their own press |
| The full menu as one `Client` with `onPointer` and `onKey` | Full control | It gets keys only after a click, and Escape never arrives (PIN L1444-1447, L1624-1628). `autoFocus` for a `Client` needs 2.1.334 (DOCS `changelog`) |

The first design is the one to try. These are the parts:

- **Click a row or a value.** The `Client` posts the action, and `ui.message` changes the menu.
- **Select with the pointer.** The `Client` posts on `enter` or on the first `move`. The hook calls `$.ui.focus` with the key of the `›` `Button`. This call works only while the menu holds the keyboard (PIN L2574-2591).
- **Move a section.** `▲` and `▼` are 2 small `Client`s that post -1 or 1. They use the waiting order that `k` and `j` use.
- **Scroll.** `ui.scroll` gives the wheel and the cell below the pointer (PIN L14966-15015).

The spike must answer these questions:

- Does the ring stay in the menu after a click on a `Client`? In #83, a click on a changed row took the focus off the Pane.
- Does `$.ui.focus` from `ui.message` move the ring?
- Does a row keep the correct hover after it moves below a pointer that does not move? The typings tell that the surface applies a hover again when the drawing below the pointer changes (PIN L884-887).
- Does the second click work after the reload that the first click starts?

Known problems that can come back, all from MEM "`/ctui` is one instant menu; it survives each settings reload":

- A write of the menu state before `await next(e)` removes the element, and its handler throws. DOCS `changelog` 2.1.337 corrects a press that was lost when a mod redrew while a hook was running. The floor and the pin are older, so they can have that error.
- Each `$.config.set` reloads ctui and stops its timers. Fast clicks on `›` thus make one reload and one transcript row for each click. The waiting order prevents this only for a move.
- A `Client` click must write in its own hook, `ui.message`, with a fixed key and on the first parameter of that hook. The directory refuses a different form.
- The menu also opens above the prompt on the main screen. The mouse does not work there, so each action must also have a key.

## Dialog over the transcript, compared with a pane in the dock

| Way | Verdict | Facts |
|---|---|---|
| Pane in the dock, as the menu today | Feasible on the floor and on the pin | It is a tab over the Sidebar and as wide as the Sidebar. The transcript stays visible. Below 110 columns or outside fullscreen, it is above the prompt (PIN L10697-10732) |
| Wider pane in the dock | Feasible, with a limit | `columns` asks for a width of at most 45% of the terminal. A width that the person set wins (DOCS `plugins/mods/interface`, "Open a pane at the right time"). ctui has the same width for the Sidebar and the menu |
| Pane that floats over the transcript | Not available | `placement` is `dock` or `inline` (PIN L10725-10732). No page in DOCS gives a third place that floats |
| Pane that fills the terminal | Not available on the floor or the pin | `placement: "full"` came with 2.1.334 (DOCS `changelog`). It hides the transcript and the Sidebar until Escape |
| `$.ui.ask` | Feasible, but not for a menu | The engine draws its question dialog with 2 to 4 answers (PIN L2447-2463) |
| Absolute `Box` | Needs a spike | See below |

An absolute `Box` floats over its neighbors, and the engine cuts it at the region of its site: the viewport, the pane or the band (PIN L946-958). A `Box` in the Sidebar thus cannot leave the dock. A `Box` in a transcript row can float over other transcript rows, but it moves with that row. No source tells that such a `Box` can hold the keyboard. DOCS `changelog` 2.1.346 also corrects floating boxes of mods that covered warnings and messages in the queue. The floor and the pin are older, so they can have that error.

Differences between a dialog in OC and the menu pane:

- In OC, the person sees the change in the Sidebar behind the dialog. In ctui, the menu covers the Sidebar, and the person sees the change only after the menu closes.
- `holdToasts` lets the menu hold toasts while it shows (PIN L7569-7580). The Sidebar must not use it, because it stays open.

Known problems that can come back: a pane without `closeOnEscape` keeps the person without keys, and `{ deny }` on `ui.close` gives the keys to the prompt (MEM "`/ctui` is one instant menu; it survives each settings reload"). A second new pane, for example for a shell, needs the same Escape steps.

## Fold state that stays after a restart

Verdict: feasible on the floor and on the pin. Use `$.store`.

- `$.store` is a JSON store of the plugin that stays between sessions and reloads (PIN L3427-3459). It has `get`, `set`, `delete` and `keys`.
- A live check on 2.1.292 showed that a write to `$.store` does not reload ctui and does not redraw ([Where can ctui save a Sidebar plugin order the person sets?](https://github.com/a1exk-dev/claude-tui/issues/161)).
- Today, a click writes the fold state to `$.state`, which lasts for the session. A new session starts from `<id>_folded` (`toggle()` in `ctui/hooks/register.tsx`).

The build has 3 steps:

1. On a click, write `$.state` for the redraw. Then write `$.store` for the next session, when the start state is `last`.
2. On `session.start`, copy the saved values from `$.store` to `$.state`.
3. Copy them again after `/clear`, `/resume` and `/branch`. These commands empty `$.state` and do not fire `session.start`. DOCS `plugins/mods/interface`, "Load a saved value again after `/clear`", gives the event `classic.SessionStart` for this. The floor also has this event.

Limits:

- All local sessions share the store, and a `get` with a `set` is not atomic. Use one key for each section, for example `folded.todo`. Then 2 sessions do not replace the values of each other (DOCS `plugins/mods/interface`, "Save from more than one session"). Compare-and-set needs 2.1.333 (DOCS `changelog`).
- An open session does not see the click of a different session until it reads the store again. In OC, all sessions share one fold state at once.
- Claude Code deletes the store when no session uses it for `cleanupPeriodDays`, which is 30 days by default (DOCS `plugins/mods/interface`, "Keep state"; DOCS `settings-reference`).
- The store holds a maximum of 4 MiB (PIN L3441-3449).

Known problems that can come back:

- Do not change the type of `<id>_folded` from boolean to string. A saved value of the wrong type stops the hooks module from loading (#161; MEM "Plugin settings are flat `userConfig` keys"). Add a new key for `last`, `folded` and `expanded`, and read the old key when the new key has no value.
- `readConfig` gets each default as a normal value, so it cannot tell a saved `false` from the default. Read the saved keys as the section "Reset" tells you.
- Another mod can refuse `$.store.get`. The start of the session must then continue with a default (MEM "A refused engine call: three rules, one fixed handler"). OC shows a toast when a write fails.

## Reset

### Remove a value from `settings.json`

Verdict: not available in `$.config`, on the floor and on the pin.

- `$.config` has `list` and `set` only (PIN L3179-3206). The value of `set` is a boolean, a string, a number or a list (PIN L2067, L2122). There is no empty value and no `unset`.
- `claude plugin configure --values-stdin` keeps each option that the input does not name (DOCS `plugins/cli-reference`, "plugin configure"). It thus cannot remove an option.
- `$.fs.write` can write a file, and `settings.json` holds the values under `pluginConfigs`. Do not use this way without a spike and a decision of the human. The write is not atomic (DOCS `plugins/mods/reference`, "File writes"), and the file holds all settings of the person.

A write of the default value is feasible. The person sees the default again, but the value stays saved. A later change of the default in ctui then does not reach that person.

ctui can find which values are saved. `$.settings.read({ source: 'user' })` gives `settings.json` as plain data (PIN L3639-3661). A key below `pluginConfigs[<id>].options` is a saved value, because Claude Code never writes a default there (MEM "Plugin settings are flat `userConfig` keys"). This is sufficient for the mark `•` and the text "3 changed". The `<id>` is `<plugin>@<marketplace>`, and it is different for each way to install ctui.

### Remove a value from `$.store`

Verdict: feasible on the floor and on the pin, with `$.store.delete` (PIN L3450-3453).

This gives the model of OC: the saved value wins, then the option, then the default (OC `docs/users/settings.md`, "Which value wins"). In ctui, `$.store` is the saved value, and `/config` is the option.

| | Save in `/config` with `$.config.set` | Save in `$.store` |
|---|---|---|
| Reload for each change | Yes | No |
| Transcript row for each change | Yes, on the floor and the pin. From 2.1.347, Claude Code hides it (DOCS `changelog`) | No |
| Real reset | No | Yes |
| `/config` shows the active value | Yes | No, when the store has a value |
| Fixed-key rule of the directory | Applies (MEM, #407) | Unverified for `$.store` |
| Works in `claude -p` | No | Not applicable, no Sidebar there |
| Lost after `cleanupPeriodDays` without a session | No | Yes |

A change to `$.store` for all settings is a large change. ctui reads `config` one time for each load, so many hooks expect a reload after a change (`register()` in `ctui/hooks/register.tsx`). `$.store` alone also does not redraw. ctui must write `$.state` or call `$.ui.invalidate`.

Known problem that can come back: 2 places for one setting can disagree. ctui stopped the use of a store value for this reason, after a check showed that `$.config.set` works ([Can the mod write its own /config setting and see /config changes?](https://github.com/a1exk-dev/claude-tui/issues/6)). Decide one place for each setting.

## Key that opens the menu

### A key that the person binds

Verdict: feasible on the floor and on the pin.

`command:<name>` in the `Chat` context of `keybindings.json` runs a slash command (DOCS `keybindings`, "Chat actions"). ENGINE 2.1.292 and 2.1.300 have this action and run the command "as if typed". This example has the same keys as OC, `ctrl+x` and then `k`:

```json
{
  "bindings": [
    {
      "context": "Chat",
      "bindings": {
        "ctrl+x k": "command:ctui"
      }
    }
  ]
}
```

- No default binding uses `ctrl+x k`. The default `ctrl+x ctrl+k` stops the background subagents (DOCS `keybindings`).
- The binding works only in the `Chat` context. The same key thus does not close an open menu that has the keyboard. In OC, it does.
- When the prompt has text, the menu opens but does not get the keyboard, because the engine refuses `focus` then (PIN L7549-7558).
- `/ctui` has `immediate: true`, so it also runs while Claude works (MEM "`/ctui` is one instant menu; it survives each settings reload").
- I found no plugin component for key bindings in DOCS `plugins/manifest-reference`, so ctui cannot supply this file.

I did not press this key in a live session. One free check is sufficient: press the key at an empty prompt, then with text in the prompt.

An older note in `claude-cli-customization.md` tells that no key can run a command. That note is out of date.

### A key that ctui sets

- `Button` `hotkey`: feasible, but only while the Sidebar has the keyboard, after `ctrl+x tab` or a click (PIN L1113-1121). It takes 1 digit or 1 small letter. It does not work from the prompt.
- `Button` `action`: not applicable. It takes an action of the engine that exists, and it refuses an unknown name (PIN L1122-1130).
- `ui.key`: not available on the floor or the pin. It came with 2.1.333, and all hooks together have 50 ms for each key (DOCS `changelog`; DOCS `plugins/mods/reference`, "Limits"). It can take a key at the prompt, so it can open the menu from a default key. ctui must then raise the support floor from 2.1.292 to 2.1.333.

Known problem that can come back: a hidden hotkey `Button` stays in the focus ring. A `ui.focus` hook must keep the ring off it (MEM "`/ctui` is one instant menu; it survives each settings reload").

## Spikes to run

Each spike needs a live session, so the human decides on its cost first.

| Spike | Question | Decision that waits for it |
|---|---|---|
| Gear | Does a `Client` gear open the menu with the keyboard at 120 columns? Does a `Button` gear? | Look and event of the gear |
| Menu mouse | Does the menu keep the ring after a click on a `Client`? | Mouse control in the menu |
| Hover paint | Does the background fill the row, also at a sweep and a glyph? | Color role and row module |
| Floating `Box` | Can an absolute `Box` in a transcript row show a card and take a click? | Only if the human wants a dialog over the transcript |
