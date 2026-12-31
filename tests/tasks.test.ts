import { expect, test } from 'claude-code/testing'

import {
  applyAgentList,
  enqueue,
  failureReason,
  notificationReason,
  parseTaskNotification,
  takeNext,
  type Toast,
} from '../hooks/tasks'
import type { Task } from '../types'

// The task model's pure parts: the task-notification parser on strings
// captured on 2.1.288 (#13, #14, #15), failure reasons, toast texts and the
// toast queue's order.

// #15 run 1: a background shell that exits 3, as `prompt.submit` hands it.
const SHELL_FAILED = `<task-notification>
<task-id>b0f4ymn46</task-id>
<tool-use-id>toolu_01HkQ9mZ3xVb7gTq2LwYc8Rd</tool-use-id>
<output-file>/tmp/claude-1000/-srv-x/tasks/b0f4ymn46.output</output-file>
<status>failed</status>
<summary>Background command "Exit with code 3 after 2 seconds" failed with exit code 3</summary>
</task-notification>`

// #15 run 2: a background shell that completes.
const SHELL_COMPLETED = `<task-notification>
<task-id>b2ks3xm35</task-id>
<tool-use-id>toolu_01AbCdEfGhIjKlMnOpQrStUv</tool-use-id>
<output-file>/tmp/claude-1000/-srv-x/tasks/b2ks3xm35.output</output-file>
<status>completed</status>
<summary>Background command "sleep 3; echo hi" completed (exit code 0)</summary>
</task-notification>`

// #13 R1: an agent that finished, with its usage.
const AGENT_COMPLETED = `<task-notification>
<task-id>ab89930ac3538a164</task-id>
<tool-use-id>toolu_01ZyXwVuTsRqPoNmLkJiHgFe</tool-use-id>
<status>completed</status>
<summary>Agent "ok probe" finished</summary>
<result>ok</result>
<usage><total_tokens>1520</total_tokens><tool_uses>0</tool_uses><duration_ms>971</duration_ms></usage>
</task-notification>`

// #13 R1: an agent dead on an API error.
const AGENT_FAILED = `<task-notification>
<task-id>a97362df45f1fc231</task-id>
<tool-use-id>toolu_01QwErTyUiOpAsDfGhJkLzXc</tool-use-id>
<status>failed</status>
<summary>Agent "FAIL probe" failed: Agent terminated early due to an API error: There's an issue with the selected model (claude-haiku-9-9-20990101). It may not exist or you may not have access to it. Run --model to pick a different model. (error type model_not_found, HTTP 404, request id req_011CXYZ, model sent to the API: claude-haiku-9-9-20990101)</summary>
</task-notification>`

// #14: a shell killed from /tasks, as the `queued_command` row's text block.
const SHELL_KILLED = `<system-reminder>
[SYSTEM NOTIFICATION - NOT USER INPUT] A background task you started has an update.
<task-notification>
<task-id>bq7c1x2pe</task-id>
<tool-use-id>toolu_01MnBvCxZaSdFgHjKlPoIuYt</tool-use-id>
<output-file>/tmp/claude-1000/-srv-x/tasks/bq7c1x2pe.output</output-file>
<status>killed</status>
<summary>Task "sleep 300" was stopped by the user</summary>
</task-notification>
</system-reminder>`

test('parseTaskNotification reads a shell failure with its exit code', () => {
  expect(parseTaskNotification(SHELL_FAILED)).toEqual({
    id: 'b0f4ymn46',
    status: 'failed',
    summary: 'Background command "Exit with code 3 after 2 seconds" failed with exit code 3',
    exitCode: 3,
  })
})

test('parseTaskNotification reads a completed shell and agent', () => {
  expect(parseTaskNotification(SHELL_COMPLETED)).toMatchObject({ id: 'b2ks3xm35', status: 'completed', exitCode: 0 })
  expect(parseTaskNotification(AGENT_COMPLETED)).toEqual({
    id: 'ab89930ac3538a164',
    status: 'completed',
    summary: 'Agent "ok probe" finished',
    durationMs: 971,
  })
})

test('parseTaskNotification reads a failed agent and a kill inside a system reminder', () => {
  expect(parseTaskNotification(AGENT_FAILED)).toMatchObject({ id: 'a97362df45f1fc231', status: 'failed' })
  expect(parseTaskNotification(SHELL_KILLED)).toMatchObject({ id: 'bq7c1x2pe', status: 'killed' })
})

test('parseTaskNotification needs a task id and a status', () => {
  expect(parseTaskNotification('hello')).toBeUndefined()
  expect(parseTaskNotification('<task-notification><status>failed</status></task-notification>')).toBeUndefined()
  expect(parseTaskNotification('<task-notification><task-id>b1</task-id></task-notification>')).toBeUndefined()
})

test('failure reasons: StopFailure words map to short phrases', () => {
  expect(failureReason('model_not_found')).toBe('model not found')
  expect(failureReason('rate_limit')).toBe('rate limited')
  expect(failureReason('overloaded')).toBe('API overloaded')
  expect(failureReason('authentication_failed')).toBe('auth failed')
  expect(failureReason('billing_error')).toBe('billing')
  expect(failureReason('max_output_tokens')).toBe('output limit')
  expect(failureReason('server_error')).toBe('server error')
})

test('failure reasons from a notification: the API error to its first period, or the exit code', () => {
  const reason = (text: string) => notificationReason(parseTaskNotification(text)!)
  expect(reason(AGENT_FAILED)).toBe("There's an issue with the selected model (claude-haiku-9-9-20990101)")
  expect(reason(SHELL_FAILED)).toBe('exit code 3')
  expect(notificationReason({})).toBeUndefined()
})

const task = (fields: Partial<Task>): Task => ({
  id: 'a1',
  kind: 'agent',
  type: 'Explore',
  label: 'list work dir',
  status: 'running',
  startedAt: 0,
  ...fields,
})

// The texts the queue shows for `toasts` that all wait together.
function drained(toasts: readonly Toast[]) {
  let queue = toasts.reduce<Toast[]>(enqueue, [])
  const texts: string[] = []
  for (let next = takeNext(queue); next; next = takeNext(queue)) {
    texts.push(next.text)
    queue = next.rest
  }
  return texts
}

const shellTask = (fields: Partial<Task>): Task => task({ kind: 'shell', type: 'shell', label: 'npm test', ...fields })
const runTask = (fields: Partial<Task>): Task => task({ kind: 'workflow', type: 'workflow', label: 'review', ...fields })
const WIDE = 'x'.repeat(60)

for (const { name, tasks, event, text } of [
  { name: 'a subagent starts', tasks: [task({ type: 'general', label: 'Review the API' })], event: 'started', text: 'General started: Review the API' },
  { name: 'a subagent ends', tasks: [task({ type: 'general', label: 'Review the API', endedAt: 42_000 })], event: 'done', text: 'General done: Review the API · 42s' },
  { name: 'a subagent fails with a reason', tasks: [task({ type: 'general', label: 'Review the API', reason: 'auth failed' })], event: 'failed', text: 'General failed: Review the API · auth failed' },
  { name: 'a subagent fails with no reason', tasks: [task({})], event: 'failed', text: 'Explore failed: list work dir' },
  { name: 'a shell starts', tasks: [shellTask({})], event: 'started', text: 'Shell started: npm test' },
  { name: 'a shell ends', tasks: [shellTask({ endedAt: 75_000 })], event: 'done', text: 'Shell done: npm test · 1m 15s' },
  { name: 'a shell fails', tasks: [shellTask({ reason: 'exit code 3' })], event: 'failed', text: 'Shell failed: npm test · exit code 3' },
  { name: 'a Workflow run starts', tasks: [runTask({})], event: 'started', text: 'Workflow started: review' },
  { name: 'a line break in a name', tasks: [task({ label: 'two\nlines' })], event: 'started', text: 'Explore started: two lines' },
  { name: 'a name of 60 columns', tasks: [shellTask({ label: WIDE })], event: 'started', text: `Shell started: ${WIDE}` },
  { name: 'a longer name keeps its detail', tasks: [shellTask({ label: `${WIDE}x`, reason: 'exit code 3' })], event: 'failed', text: `Shell failed: ${'x'.repeat(59)}… · exit code 3` },
  { name: 'a name of 60 columns in wide characters', tasks: [shellTask({ label: '漢'.repeat(30) })], event: 'started', text: `Shell started: ${'漢'.repeat(30)}` },
  { name: 'a longer name in wide characters', tasks: [shellTask({ label: '漢'.repeat(31), reason: 'exit code 3' })], event: 'failed', text: `Shell failed: ${'漢'.repeat(29)}… · exit code 3` },
  { name: 'merged subagents', tasks: [task({ label: 'Review the tests' }), task({ id: 'a2' }), task({ id: 'a3' }), task({ id: 'a4' })], event: 'started', text: '4 subagents started: Review the tests, …' },
  { name: 'merged shells', tasks: [shellTask({ reason: 'exit code 3' }), shellTask({ id: 'b2' })], event: 'failed', text: '2 shells failed: npm test, …' },
  { name: 'merged Workflow runs', tasks: [runTask({ endedAt: 4000 }), runTask({ id: 'w2' })], event: 'done', text: '2 workflow runs done: review, …' },
] as const) {
  test(`toast texts, one line each: ${name}`, () => {
    expect(drained(tasks.map((task) => ({ event, task })))).toEqual([text])
  })
}

test('the agent list acts on a change of its own status only', () => {
  const tasks = { a1: task({ id: 'a1', status: 'failed', endedAt: 1, listed: 'running' }) }
  expect(applyAgentList(tasks, { agents: [{ id: 'a1', status: 'running' }], readAt: 4000 }, 4000)).toEqual([])
  expect(tasks.a1.status).toBe('failed')
  applyAgentList(tasks, { agents: [{ id: 'a1', status: 'failed' }], readAt: 5000 }, 5000)
  expect([tasks.a1.status, tasks.a1.endedAt]).toEqual(['failed', 1])
})

// Each word the list gives, against a running row and an ended one (#246, #474).
const LIVE: Partial<Task> = { status: 'running', listed: 'running' }
const ENDED: Partial<Task> = { status: 'completed', listed: 'completed', provenAt: 1, endedAt: 1 }
const DONE = 'Explore done: list work dir · 4s'
const FAILED = 'Explore failed: list work dir'
for (const [row, held, word, status, endedAt, toasts] of [
  ['a running row', LIVE, 'running', 'running', undefined, []],
  ['a running row', LIVE, 'idle', 'running', undefined, []],
  ['a running row', LIVE, 'waiting', 'running', undefined, []],
  ['a running row', LIVE, 'pending', 'running', undefined, []],
  ['a running row', LIVE, 'a word no version has', 'running', undefined, []],
  ['a running row', LIVE, 'completed', 'completed', 4000, [DONE]],
  ['a running row', LIVE, 'failed', 'failed', 4000, [FAILED]],
  ['a running row', LIVE, 'killed', 'killed', 4000, []],
  ['an ended row', ENDED, 'running', 'running', undefined, []],
  ['an ended row', ENDED, 'idle', 'completed', 1, []],
  ['an ended row', ENDED, 'waiting', 'completed', 1, []],
  ['an ended row', ENDED, 'pending', 'completed', 1, []],
  ['an ended row', ENDED, 'a word no version has', 'completed', 1, []],
  ['an ended row', ENDED, 'completed', 'completed', 1, []],
  ['an ended row', ENDED, 'failed', 'failed', 1, []],
  ['an ended row', ENDED, 'killed', 'killed', 1, []],
] as const) {
  test(`the agent list: ${word} against ${row}`, () => {
    const tasks = { a1: task(held) }
    const raised = applyAgentList(tasks, { agents: [{ id: 'a1', status: word }], readAt: 4000 }, 4000)
    expect([tasks.a1.status, tasks.a1.endedAt]).toEqual([status, endedAt])
    expect(drained(raised)).toEqual([...toasts])
  })
}

// The list doesn't name the agent, on a read that started at 100 s and is
// applied at 101 s. `after` is each row left, as its status and its end.
const NAMED: Partial<Task> = { listed: 'running', provenAt: 99_000 }
const ABSENT_DONE = 'Explore done: list work dir · 1m 41s'
for (const { name, held, after, toasts } of [
  { name: 'no proof, started under 1 minute before the read', held: { startedAt: 40_001 }, after: [['running', undefined]], toasts: [] },
  { name: 'no proof, started exactly 1 minute before the read', held: { startedAt: 40_000 }, after: [['running', undefined]], toasts: [] },
  { name: 'no proof, started over 1 minute before the read', held: { startedAt: 39_999 }, after: [], toasts: [] },
  { name: 'no proof and an end already shown', held: { status: 'failed', endedAt: 1 }, after: [['failed', 1]], toasts: [] },
  { name: 'proof newer than the read', held: { ...NAMED, provenAt: 100_500 }, after: [['running', undefined]], toasts: [] },
  { name: 'proof older than the read', held: NAMED, after: [['completed', 101_000]], toasts: [ABSENT_DONE] },
  { name: 'proof and an end already shown', held: { ...NAMED, status: 'failed', endedAt: 1 }, after: [['failed', 1]], toasts: [] },
]) {
  test(`the agent list does not name an agent with ${name}`, () => {
    const tasks: Record<string, Task> = { a1: task(held) }
    const raised = applyAgentList(tasks, { agents: [], readAt: 100_000 }, 101_000)
    expect(Object.values(tasks).map((left) => [left.status, left.endedAt])).toEqual(after)
    expect(drained(raised)).toEqual(toasts)
  })
}

// #474: a slow read can say `running` from before the row ended.
test('a list read that started before the row ended leaves it ended; a later running restarts it', () => {
  const tasks = { a1: task({ status: 'completed', listed: 'waiting', provenAt: 1000, endedAt: 3000 }) }
  const running = [{ id: 'a1', status: 'running' }]
  expect(applyAgentList(tasks, { agents: running, readAt: 2000 }, 4000)).toEqual([])
  expect([tasks.a1.status, tasks.a1.endedAt]).toEqual(['completed', 3000])
  applyAgentList(tasks, { agents: running, readAt: 5000 }, 5000)
  expect([tasks.a1.status, tasks.a1.endedAt]).toEqual(['running', undefined])
})

const start = (id: string): Toast => ({ event: 'started', task: task({ id, label: id }) })
const end = (id: string): Toast => ({ event: 'done', task: task({ id, label: id, endedAt: 1000 }) })
const fail = (id: string): Toast => ({ event: 'failed', task: task({ id, label: id }) })
const stop = (id: string): Toast => ({ event: 'stopped', task: task({ id, label: id }) })
const shellOf = (event: 'started' | 'done', id: string): Toast => ({ event, task: shellTask({ id, label: id, endedAt: 1000 }) })
const runOf = (event: 'started' | 'done', id: string): Toast => ({ event, task: runTask({ id, label: id, endedAt: 1000 }) })

for (const { name, toasts, texts } of [
  {
    name: 'the queue takes failures, then ends, then starts, and merges equal events',
    toasts: [start('a'), start('b'), end('c'), end('d'), start('e'), fail('f')],
    texts: ['Explore failed: f', '2 subagents done: c, …', '3 subagents started: a, …'],
  },
  {
    name: 'kinds do not merge with each other, in arrival order',
    toasts: [shellOf('done', 'b1'), end('a'), runOf('done', 'w1'), shellOf('done', 'b2')],
    texts: ['2 shells done: b1, …', 'Explore done: a · 1s', 'Workflow done: w1 · 1s'],
  },
  { name: 'an end drops its own waiting start', toasts: [start('a'), start('b'), end('a')], texts: ['Explore done: a · 1s', 'Explore started: b'] },
  { name: 'a stop drops its own waiting start and shows nothing', toasts: [start('a'), start('b'), stop('a')], texts: ['Explore started: b'] },
  { name: 'a second end of one agent replaces the first', toasts: [end('a'), end('a')], texts: ['Explore done: a · 1s'] },
  { name: 'a notice shows first and merges with nothing', toasts: [fail('a'), { notice: 'one' }, { notice: 'two' }], texts: ['one', 'two', 'Explore failed: a'] },
] satisfies { name: string; toasts: Toast[]; texts: string[] }[]) {
  test(name, () => {
    expect(drained(toasts)).toEqual(texts)
  })
}
