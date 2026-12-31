#!/bin/bash
# show.sh <name-version> <from line> [all]: prints the log in short form.
. $HOME/.cache/ctui-live-524/env.sh
tail -n +$2 $W/run/$1/log.jsonl | ALL=$3 node -e '
const rows=require("fs").readFileSync(0,"utf8").trim().split("\n").map(x=>JSON.parse(x));let t0=rows[0]?.t
let n='$2';for(const {t,kind,...d} of rows){const i=n++;delete d.servers;if(d.origin?.kind||d.origin?.tier)d.origin=d.origin.kind??d.origin.tier??d.origin.plugin
if(typeof d.e==="string")d.e=d.e.replace(/"(scratchpad_dir|prompt_id|permission_mode|effort|context_window|model|agent_transcript_path)":("[^"]*"|\{[^}]*\}),?/g,"")
if(!process.env.ALL){if(["stop","step.start","classic.Stop"].includes(kind))continue;if(d.tool==="TaskList"&&d.origin!=="model")continue;if(kind==="session.append"&&["attachment","response","tool-result","prompt"].includes(d.door))continue;if(kind==="step.chunks"){delete d.log}}
console.log(i,((t-t0)/1000).toFixed(1),kind,JSON.stringify(d).slice(0,700))}'
