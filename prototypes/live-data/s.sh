#!/bin/bash
# s.sh <name-version> <settle seconds>: sends the steps on stdin.
. $HOME/.cache/ctui-live-524/env.sh
node $H send $W/run/$1/fifo $W/run/$1/out $2
