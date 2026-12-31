#!/bin/bash
# main.sh <version>: kept values, the task list and the token counts through each session event.
. $HOME/.cache/ctui-live-524/env.sh; cd $P; X=main-$1; L=$W/run/$X/log.jsonl
./setup.sh main $1
mark() { printf "type /p $1\nenter\nwait 2\n"; }
ask() { printf "type $1\nenter\nwait ${2:-9}\n"; }
go() { ./s.sh $X $1 >> $W/run/$X/steps.txt; }
{ printf 'key \\e\nwait 1\n'; ask 'Reply with only ok.'; ask 'Use TaskCreate two times: subjects alpha and beta. Then reply ok.' 16; ask 'Mark task 1 as completed with TaskUpdate. Then reply ok.' 14; mark three; } | go 52
# rewind to before the third prompt
{ printf 'type /rewind\nenter\nwait 2\nkey \\e[A\nwait 1\nkey \\r\nwait 2\ndump\nkey \\r\nwait 4\nkey \\x15\nwait 1\n'; mark rewound; ask 'Reply with only three.'; } | go 32
S=$(grep -o '"session.start","sid":"[^"]*' $L | head -1 | sed 's/.*"//')
{ printf 'type /branch side\nenter\nwait 5\n'; mark branched; printf 'type /clear\nenter\nwait 4\n'; mark cleared; ask 'Reply with only new.'; printf "type /resume $S\nenter\nwait 5\n"; mark resumed; ask 'Reply with only four.'; } | go 52
# "Summarize from here" at the prompt before the last one
{ printf 'type /rewind\nenter\nwait 2\nkey \\e[A\nkey \\e[A\nkey \\r\nwait 1\nkey \\e[B\nkey \\r\nwait 2\ndump\nkey \\r\nwait 15\nkey \\x15\nwait 1\n'; mark summarized; printf 'type /compact\nenter\nwait 18\n'; mark compacted; ask 'Reply with only five.'; mark five; printf 'quit\n'; } | go 66
./boot.sh main $1 --continue
{ mark restarted; ask 'Write a 600 word story about a lighthouse. Use no tools.' 4; printf 'key \\e\nwait 5\nkey \\x15\nwait 1\n'; mark esc-text; ask 'Call these MCP tools of the server ends one at a time, each exactly once, and continue after an error: ok, tool_error, rpc_error, denied. Then reply ok.' 14; printf 'key 3\nwait 6\n'; ask 'Call mcp__ends__slow of the server ends one time.' 8; printf 'key \\e\nwait 4\n'; mark mcp; printf 'quit\n'; } | go 62
