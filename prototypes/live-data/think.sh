#!/bin/bash
# think.sh <version> <model> <effort> <extra settings key:value or ''>
. $HOME/.cache/ctui-live-524/env.sh; cd $P
N=think-$2$4
CLAUDE_EFFORT=$3 ./setup.sh $N $1 "{\"model\":\"$2\",\"effortLevel\":\"$3\"${5:+,$5},\"permissions\":{\"defaultMode\":\"default\"}}"
printf 'key \\e\nwait 1\ntype Think hard before the answer, use no tools: how many integers n from 1 to 300 have the property that n squared plus n plus 41 is prime and the digit sum of n is divisible by 4? Check each one by hand. Reply with the number and one sentence.\nenter\nwait 100\ntype /p think\nenter\nwait 2\ndump\nquit\n' | ./s.sh $N-$1 109 | grep -v '^ *[0-9]* *│ *$' | sed -n '/\$ dump/,$p' | sed -n '5,20p'
ALL=1 ./show.sh $N-$1 1 all | grep 'step\.\| stop \|turn.complete\|usage.after' | cut -c1-1500
