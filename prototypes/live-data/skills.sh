#!/bin/bash
# skills.sh <version>: good and failed skill loads, and the descriptions.
. $HOME/.cache/ctui-live-524/env.sh; cd $P
./setup.sh skills $1; printf 'key \\e\nwait 1\ntype /p cmds\nenter\nwait 2\ntype Load these skills with the Skill tool, one at a time, each once, and continue after an error: okskill, badskill, nosuchskill. Then reply ok.\nenter\nwait 20\ntype /okskill\nenter\nwait 9\ntype /badskill\nenter\nwait 6\nsetting prefersReducedMotion=true\nwait 3\ntype /p motion\nenter\nwait 1\ngrep MOTION\nsetting prefersReducedMotion=false\nwait 3\nquit\n' | ./s.sh skills-$1 62 | grep MOTION
