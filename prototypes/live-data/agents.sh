#!/bin/bash
# agents.sh <version>: the output file of a shell, and an ended subagent.
. $HOME/.cache/ctui-live-524/env.sh; cd $P
./setup.sh agents $1; printf 'key \\e\nwait 1\ntype Do two things, both in the background, and do not wait: (1) Bash with run_in_background: for i in 1 2 3; do echo line$i; sleep 2; done; exit 3 (2) a general-purpose Agent with run_in_background that replies only ok. Then reply ok.\nenter\nwait 45\n' | ./s.sh agents-$1 50 >/dev/null
./agents2.sh agents-$1 5; printf 'quit\n' | ./s.sh agents-$1 2 >/dev/null
