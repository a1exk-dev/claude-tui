#!/bin/bash
# clicks.sh <name>: click each cell of the title row and of the split row, then hover each
S=/tmp/claude-1000/s/576253001522/scratchpad; R=$S/run/$1
A=$(wc -l < $R/log)
sleep 0
{ for r in 2 3; do for c in $(seq 130 167); do echo "tap $c $r"; done; done; echo 'move 145 2'; echo 'wait 0.3'; echo dumpbg; echo 'anim 3 0.25 Folded'; } | $S/s.sh $1 22 | grep -E '^ +[23] |Folded' | cut -c1-10,125-190
tail -n +$((A+1)) $R/log | grep -c 'msg title'; tail -n +$((A+1)) $R/log | grep -c 'msg mark'; tail -n +$((A+1)) $R/log | grep -c 'msg text'
tail -n +$((A+1)) $R/log | grep 'msg title' | grep -o 'x":[0-9]*' | sort -u | wc -l
