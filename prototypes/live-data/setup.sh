#!/bin/bash
# setup.sh <name> <version 358|346> [extra settings json]: seeds one session and starts it.
. $HOME/.cache/ctui-live-524/env.sh
N=$1-$2; S=$W/run/$N; rm -rf $S; mkdir -p $S; R=$W/repo-$N; rm -rf $R; mkdir -p $R/.claude/skills; (cd $R; git init -q; echo hi > a.txt)
mk() { mkdir -p $1/$2; printf -- "---\nname: $2\ndescription: $3\n---\n$4\n" > $1/$2/SKILL.md; }
LONG=$(printf 'word%04d ' $(seq 1 200))END
mk $R/.claude/skills okskill "Short project skill." "Reply with ok."
mk $R/.claude/skills badskill "A project skill that fails." 'Value: !`sh -c \"exit 1\"`\nReply with ok.'
mk $R/.claude/skills longskill "$LONG" "Reply with ok."
DEF='{"model":"haiku","enabledMcpjsonServers":["ends"],"permissions":{"defaultMode":"default","allow":["mcp__ends__ok","mcp__ends__slow","mcp__ends__tool_error","mcp__ends__rpc_error","Bash","Skill","Agent","TaskCreate","TaskUpdate","TaskList"],"deny":["Bash(rm *)"]},"env":{"CLAUDE_CODE_ENABLE_TODO_TOOLS":"1"}}'
CFG=$(node $H seed $N --trust $R --settings "${3:-$DEF}")
node -e 'const fs=require("fs");const [f,r,m]=process.argv.slice(1);const j=JSON.parse(fs.readFileSync(f));j.projects[r].mcpServers={ends:{type:"stdio",command:process.execPath,args:[m]}};fs.writeFileSync(f,JSON.stringify(j))' $CFG/.claude.json $R $P/mcp.ts
echo $CFG > $S/cfg; echo $R > $S/repo
$P/boot.sh $1 $2 ${CLAUDE_EFFORT:+--effort $CLAUDE_EFFORT}
