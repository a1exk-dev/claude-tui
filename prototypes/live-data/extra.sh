#!/bin/bash
# extra.sh <version>: a refusal with a comment, a rule that denies an MCP call, a running subagent across /clear.
. $HOME/.cache/ctui-live-524/env.sh; cd $P
./setup.sh extra $1
printf 'key \\e\nwait 1\ntype Call mcp__ends__denied one time. Then reply ok.\nenter\nwatch 40 Do you want to\nwait 1\nkey \\e[B\nkey \\e[B\nkey \\t\ntype use the ok tool\nwait 1\ndump\nenter\nwait 12\ntype Start one general-purpose Agent with run_in_background. Its prompt: run Bash "timeout 45 tail -f /dev/null; echo end" in the foreground with a timeout of 60000 ms, then reply ok. Then reply ok, do not wait.\nenter\nwait 11\n' | ./s.sh extra-$1 50 | grep -v '^ *[0-9]* *│ *$' | sed -n '/\$ dump/,$p' | sed -n '25,50p'
L=$W/run/extra-$1/log.jsonl; A=$(grep -o '"agentId\\":\\"[a-z0-9]*' $L | head -1 | grep -o '[a-z0-9]*$')
printf "type /clear\nenter\nwait 1\ntype /p msgs $A\nenter\nwait 75\ntype /p msgs $A\nenter\nwait 2\nquit\n" | ./s.sh extra-$1 90 >/dev/null
./boot.sh extra $1 --permission-mode dontAsk
printf 'type Call mcp__ends__denied one time. Then reply ok.\nenter\nwait 14\nquit\n' | ./s.sh extra-$1 18 >/dev/null
./show.sh extra-$1 1 | grep 'mcp__ends\| msgs \|command.run \|turn.complete\|snap\|Permission\|informational' | cut -c1-520
