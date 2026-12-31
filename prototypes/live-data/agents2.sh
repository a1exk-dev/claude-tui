#!/bin/bash
# agents2.sh <name-version> <seconds to wait after /clear>: reads an ended subagent before and after /clear and /resume.
. $HOME/.cache/ctui-live-524/env.sh; cd $P
L=$W/run/$1/log.jsonl; N=$(wc -l < $L)
A=$(grep -o '"agentId\\":\\"[a-z0-9]*' $L | head -1 | grep -o '[a-z0-9]*$'); S=$(grep -o '"session.start","sid":"[^"]*' $L | tail -1 | sed 's/.*"//')
printf "type /p msgs $A\nenter\nwait 2\ntype /clear\nenter\nwait 1\ntype /p msgs $A\nenter\nwait $2\ntype /p msgs $A\nenter\nwait 2\ntype /resume $S\nenter\nwait 4\ntype /p msgs $A\nenter\nwait 2\n" | ./s.sh $1 $((16+$2)) > /dev/null
./show.sh $1 $((N+1)) | grep ' msgs \|command.run \|informational' | cut -c1-600
