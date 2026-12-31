#!/bin/bash
# boot.sh <name> <version> [claude args]: starts a session in an existing config dir.
. $HOME/.cache/ctui-live-524/env.sh
N=$1-$2; S=$W/run/$N; b=B$2; shift 2; rm -f $S/fifo $S/out
export PROBE_LOG=$S/log.jsonl SPIKE_BIN=${!b}
nohup node $H serve $(cat $S/cfg) 150 45 $S/fifo $S/out --cwd $(cat $S/repo) -- "$@" > $S/serve.err 2>&1 &
echo $! > $S/pid; sleep 12
