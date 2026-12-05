// node:test fast suite for hooks/dctr-watch.mjs, the Codex turn watcher, run in process with no child process, no git
// and no fake host. The watcher exports nothing and exits when loaded (E20-R15), so this file tests the three decisions
// its poll loop imports from hooks/dctr-codexhost.mjs and acts on: watchedTurn (has the watched turn ended, has a new
// one started), codexObservations (an API error, the session idle, its background work running or unknown) and
// watchStep (exit, wait, stall, stopFailure, stop, idle or unknown). Every process the watcher spawns is tested in
// hooks/dctr-watch.integration.test.mjs. Rollouts are the real Codex captures in dctr-codex.fixtures.mjs; readyTurn is
// TUI_TURN with its final answer rewritten to the ready line, and unfinished is TUI_TURN without its task_complete.
// Titles name
// the inputs their test runs and the outcome it asserts for them, nothing beyond those inputs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as F from './dctr-codex.fixtures.mjs'
import { watchStep, watchedTurn, codexObservations, WATCH_TIMES } from './dctr-codexhost.mjs'

const jl = (lines) => lines.join('\n') + '\n'
const READY = 'Handoff written.\nauto-cycle: ready'
const readyTurn = F.TUI_TURN.map((l) => l.replace('"last_agent_message":"alpha"', `"last_agent_message":${JSON.stringify(READY)}`))
const unfinished = F.TUI_TURN.filter((l) => !l.includes('"task_complete"'))
// A process listing as processListing returns it: the Codex root 100 and, under it, whatever `kids` holds.
const listing = (kids = []) => ({ procs: [{ pid: 100, ppid: 1, state: 'S', start: 5, session: '' }, ...kids.map((k, i) => ({ pid: 200 + i, ppid: 100, state: 'S', start: 6, ...k }))] })
const procs = (kids, more = {}) => ({ listing: listing(kids), codex: { pid: 100, start: null }, session: 's1', ...more })

test('watchedTurn: TUI_TURN is ended with no new turn, TUI_TURN cut before its task_complete is not ended, TUI_TURN then TUI_COMPACT has a new turn, and empty text and lines that are not JSON are neither', () => {
  assert.deepEqual(watchedTurn(jl(F.TUI_TURN)), { ended: true, newTurn: false })
  assert.deepEqual(watchedTurn(jl(unfinished)), { ended: false, newTurn: false })
  assert.deepEqual(watchedTurn(jl([...F.TUI_TURN, ...F.TUI_COMPACT])), { ended: true, newTurn: true })
  assert.deepEqual(watchedTurn(''), { ended: false, newTurn: false })
  assert.deepEqual(watchedTurn('not json\n{"type":\n'), { ended: false, newTurn: false })
})

test('codexObservations on API_ERROR: apiError is internal_server_error and the session is not idle', () => {
  const o = codexObservations(jl(F.API_ERROR), 'done', procs([]))
  assert.equal(o.apiError, 'internal_server_error')
  assert.equal(o.idle, false)
})

test('codexObservations on TUI_TURN, ended on alpha with no child under the Codex root: idle with herdr reading done or idle, or no herdr reading; not idle with herdr reading working', () => {
  for (const status of ['done', 'idle', null]) assert.equal(codexObservations(jl(F.TUI_TURN), status, procs([])).idle, true, String(status))
  assert.equal(codexObservations(jl(F.TUI_TURN), 'working', procs([])).idle, false)
})

test('codexObservations on the TUI_TURN ended on the ready line and on TUI_TURN cut before its task_complete: not idle', () => {
  assert.equal(codexObservations(jl(readyTurn), 'done', procs([])).idle, false)
  assert.equal(codexObservations(jl(unfinished), 'done', procs([])).idle, false)
})

test('codexObservations background work: a child carrying CODEX_SESSION_ID work is running; a zombie child is not; a child carrying only the inherited outer-1 is not; a child whose environment is unreadable is unknown; no listing and a Codex root not in the listing are unknown', () => {
  assert.deepEqual(pick(codexObservations(jl(F.TUI_TURN), 'done', procs([{ session: 'work' }]))), { running: true, unknown: null, idle: false })
  assert.deepEqual(pick(codexObservations(jl(F.TUI_TURN), 'done', procs([{ session: 'work', state: 'Z' }]))), { running: false, unknown: null, idle: true })
  assert.deepEqual(pick(codexObservations(jl(F.TUI_TURN), 'done', procs([{ session: 'outer-1' }], { inherited: 'outer-1' }))), { running: false, unknown: null, idle: true })
  assert.deepEqual(pick(codexObservations(jl(F.TUI_TURN), 'done', procs([{ session: null }]))), { running: true, unknown: 'the environment of process 200 could not be read', idle: false })
  assert.deepEqual(pick(codexObservations(jl(F.TUI_TURN), 'done', undefined)), { running: true, unknown: 'no process listing', idle: false })
  assert.deepEqual(pick(codexObservations(jl(F.TUI_TURN), 'done', { ...procs([]), codex: { pid: 999, start: null } })), { running: true, unknown: 'the Codex process is gone', idle: false })
})
function pick(o) { return { running: o.backgroundRunning, unknown: o.backgroundUnknown, idle: o.idle } }

const T = { poll: 20, idle: 150, max: 5000, stall: 1000 }
const ended = { ended: true, newTurn: false }
const quiet = { backgroundRunning: false, backgroundUnknown: null, apiError: null, idle: false }
const base = { active: true, turn: ended, obs: quiet, held: false, liveWork: null, session: 's1', paneSession: null, ready: false, idleFor: 0, unknownFor: 0, stalledFor: 0, age: 0, times: T }
const act = (more) => watchStep({ ...base, ...more }).act

test('watchStep exits when auto-cycle is not active, when a new turn started, when herdr names session s2 in the pane of session s1, and when the age reaches max; herdr naming s1 itself does not exit', () => {
  assert.equal(act({ active: false, obs: { ...quiet, apiError: 'x' } }), 'exit')
  assert.equal(act({ turn: { ended: true, newTurn: true }, obs: { ...quiet, apiError: 'x' } }), 'exit')
  assert.equal(act({ paneSession: 's2', obs: { ...quiet, apiError: 'x' } }), 'exit')
  assert.equal(act({ age: 5000, obs: { ...quiet, apiError: 'x' } }), 'exit')
  assert.equal(act({ paneSession: 's1', obs: { ...quiet, apiError: 'x' } }), 'stopFailure')
})

test('watchStep on an unfinished turn: stall with the error "turn stalled, no rollout write for 1 s with the turn unfinished" once stalledFor reaches the 1 s stall time, wait below it', () => {
  const unf = { turn: { ended: false, newTurn: false } }
  assert.deepEqual(watchStep({ ...base, ...unf, stalledFor: 1000 }).error, 'turn stalled, no rollout write for 1 s with the turn unfinished')
  assert.equal(act({ ...unf, stalledFor: 1000 }), 'stall')
  assert.equal(act({ ...unf, stalledFor: 999 }), 'wait')
})

test('watchStep on an ended turn with an API error: stopFailure, even when a Stop is held for live work', () => {
  assert.equal(act({ obs: { ...quiet, apiError: 'internal_server_error' } }), 'stopFailure')
  assert.equal(act({ obs: { ...quiet, apiError: 'internal_server_error' }, held: true, liveWork: 'gate is live' }), 'stopFailure')
})

test('watchStep with a Stop held: wait while background work runs or work is live, stop once neither is; with the background unknown, wait inside the 150 ms grace and unknown at it, and wait when live work is also there', () => {
  assert.equal(act({ held: true, obs: { ...quiet, backgroundRunning: true } }), 'wait')
  assert.equal(act({ held: true, liveWork: 'gate dctr-gate-1 is live' }), 'wait')
  assert.equal(act({ held: true }), 'stop')
  const unk = { held: true, obs: { ...quiet, backgroundRunning: true, backgroundUnknown: 'the Codex process is gone' } }
  assert.equal(act({ ...unk, unknownFor: 149 }), 'wait')
  assert.equal(act({ ...unk, unknownFor: 150 }), 'unknown')
  assert.equal(act({ ...unk, unknownFor: 150, liveWork: 'gate is live' }), 'wait')
})

test('watchStep with no Stop held: exit on the ready line with nothing running, wait on the ready line with work running, idle once idle for the 150 ms grace, wait inside it', () => {
  assert.equal(act({ ready: true }), 'exit')
  assert.equal(act({ ready: true, obs: { ...quiet, backgroundRunning: true } }), 'wait')
  assert.equal(act({ obs: { ...quiet, idle: true }, idleFor: 150 }), 'idle')
  assert.equal(act({ obs: { ...quiet, idle: true }, idleFor: 149 }), 'wait')
})

test('watchStep with no times given uses WATCH_TIMES: an age below its max does not exit, and an unfinished turn stalled below its stall time waits', () => {
  const o = { ...base, times: undefined }
  assert.equal(watchStep({ ...o, age: WATCH_TIMES.max - 1, obs: { ...quiet, apiError: 'x' } }).act, 'stopFailure')
  assert.equal(watchStep({ ...o, turn: { ended: false, newTurn: false }, stalledFor: WATCH_TIMES.stall - 1 }).act, 'wait')
})

test('without the watcher: TUI_TURN ends in one task_complete on alpha, API_ERROR\'s task_complete carries an error, TUI_COMPACT opens with a task_started, and the ready turn\'s last message is the ready line', () => {
  const payloads = (ls) => ls.map((l) => JSON.parse(l)).filter((e) => e.type === 'event_msg').map((e) => e.payload)
  assert.deepEqual(payloads(F.TUI_TURN).filter((p) => p.type === 'task_complete').map((p) => p.last_agent_message), ['alpha'])
  assert.ok(payloads(F.API_ERROR).find((p) => p.type === 'task_complete')?.error)
  assert.equal(payloads(F.TUI_COMPACT)[0].type, 'task_started')
  assert.deepEqual(payloads(readyTurn).filter((p) => p.type === 'task_complete').map((p) => p.last_agent_message), [READY])
  assert.equal(READY.split('\n').at(-1), 'auto-cycle: ready')
})

test('without the watcher, the module-scope fixtures: unfinished is TUI_TURN less its task_complete; listing(kids) puts root 100 first and each kid under it; quiet reads nothing running, unknown, errored or idle; ended is an ended turn with no new one; base is active, not held, with zero counters and T; T polls every 20 ms with a 150 ms grace, a 5 s longest watch and a 1 s stall', () => {
  const payloads = (ls) => ls.map((l) => JSON.parse(l)).filter((e) => e.type === 'event_msg').map((e) => e.payload)
  assert.equal(unfinished.length, F.TUI_TURN.length - 1)
  assert.equal(payloads(unfinished)[0].type, 'task_started')
  assert.equal(payloads(unfinished).filter((p) => p.type === 'task_complete').length, 0)
  assert.deepEqual(listing([{ session: 'w' }]).procs.map((p) => [p.pid, p.ppid, p.session]), [[100, 1, ''], [200, 100, 'w']])
  assert.deepEqual(quiet, { backgroundRunning: false, backgroundUnknown: null, apiError: null, idle: false })
  assert.deepEqual(ended, { ended: true, newTurn: false })
  assert.deepEqual(base, { active: true, turn: ended, obs: quiet, held: false, liveWork: null, session: 's1', paneSession: null, ready: false, idleFor: 0, unknownFor: 0, stalledFor: 0, age: 0, times: T })
  assert.deepEqual(T, { poll: 20, idle: 150, max: 5000, stall: 1000 })
})
