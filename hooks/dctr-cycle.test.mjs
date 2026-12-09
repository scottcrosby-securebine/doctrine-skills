// node:test port of the in-process clauses of hooks/dctr-cycle.selftest.mjs, the auto-cycle hook's old selftest: the
// pure decisions in dctr-pauses.mjs and dctr-run.mjs that the old selftest pinned (among them autoCycleActive, stopFileRepo,
// repoOf, the pause reasons and actions, pausingStates, cycleDecision, cycleProgress, endsReady, backgroundLive,
// nonEmpty, seatLive, inFlightIds, notifyDecision, treeExcludes, pauseResolved, standingPauses, pauseStands,
// pauseActionAt, pausedAfterWarned, pausedSinceClaim, autocycleToken, pausedLine, runRole and runRoot given DCTR_RUN),
// parseDoc from dctr-project.mjs on two header texts, the state helpers in dctr-state.mjs that work on files alone
// (appendPaused, alertPaused and pauseMessageOnce given no pane, writeTurnEnd, liveSeatsPartial), hooks.json's entries
// and description, and runHook from dctr-cycle.mjs called in this process over every hook-event sequence of up to 3
// steps (old clause 1x's walk and oracle, cut to 3 steps), with process.exit, process.stdout.write and
// process.stderr.write stubbed and a herdr tripwire on PATH that no test reaches. Old clause 1x itself, the same walk to
// 4 steps, takes about a minute of filesystem calls and runs in hooks/dctr-cycle.integration.test.mjs. No process is spawned: no hook, git or herdr process; the event-enumeration fixture is a project with an
// empty .git directory, which the hook's repo walk reads and which no git call is made on. Files go under one temp
// directory this file makes, sets as TMPDIR, and removes at exit; CLAUDE_CONFIG_DIR points inside it.
//
// Every title starts with the old clause id and names the case its fixture belongs to and that fixture's answer. Where
// the old clause compared a unit's whole return, so does its test (deepStrictEqual on the full value; a boolean, a string
// or null by strict equality), and where the old clause read a return's fields, a pattern or an oracle, its test reads
// the same, never less.
// Wherever the old clause left out an argument whose default could change the answer it checked, the test makes the
// call as the old clause made it, so that default stays pinned (1c, 1i, 1k, 1s, 1s2, and 1h3 and 1h6, whose rows run
// twice: with the old sparse options and with every option liveWork passes). cycleDecision gets host 'claude' where the
// old clauses passed none: they compared its act and code, which no host changes; no test here calls
// cycleDecision without a host, and the wording its codes print comes from pauseReason, whose host-less form 1c pins; notifyDecision outside 1i gets every key the hook passes on the idle and permission paths, which read no host.
// Calls that omit trailing
// arguments of pauseStands, standingPauses, autocycleToken, pausedLine, pauseMessage and pauseActionAt are the old
// clause's pins of those defaults and are kept. The two enumerations (clause 1r, the pause model, and 1x, the hook
// events) judge each case by their own oracle, as the old clauses did. The pause model enumeration (1r) and the reset
// time zone table (2y9) are pure too but take about 8 s and 5 s, so they run in hooks/dctr-cycle.integration.test.mjs to
// keep this file well under 10 s. "Without the hook" tests (old clause 3*) read their fixture without the code under
// test. No DCTR_*, HERDR_*, CLAUDE_* or CODEX_* variable of the caller reaches the in-process calls (deleted at load).
// Needs node only.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a test means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { parseRecord } from './dctr-record.mjs'
import { parseDoc } from './dctr-project.mjs'
import {
  pausedSinceClaim, pauseCode, autoCycleActive, pausingStates, cycleDecision, cycleProgress, notifyDecision, pauseReason, pauseAction,
  pauseMessage, pausedToken, PAUSES, stopFileRepo, repoOf, endsReady, nonEmpty, seatLive, treeExcludes, pauseResolved, standingPauses,
  pauseStands, unresolvedPausesAfter, pausedAfterWarned, autocycleToken, pauseActionAt, pausedLine, backgroundLive, inFlightIds,
} from './dctr-pauses.mjs'
import { CODEX_ROLE } from './dctr-naming.mjs'
import { runRole, runRoot } from './dctr-run.mjs'
import * as state from './dctr-state.mjs'
import { runHook } from './dctr-cycle.mjs'

// No variable of a live session or run reaches the in-process hook (a DCTR_RUN would send 1x's StopFailure to that
// run's limits.log).
for (const k of Object.keys(process.env)) if (/^(DCTR_|HERDR_|CLAUDE_|CODEX_)/.test(k)) delete process.env[k]
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-cycle-fast-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
process.env.TMPDIR = tmp
// The hook writes a pane's mode file under the config dir, which must never be the real one here.
process.env.CLAUDE_CONFIG_DIR = path.join(tmp, 'config')
const { appendPaused, stateDir, seatsDir, stopFactsFile, autoCycleDir } = state

const rec = (...ls) => parseRecord(ls.join('\n')).entries
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
// A table's rows inside a test, failing when the table is emptied.
const rows = (t) => { assert.ok(t.length > 0, 'the fixture table is empty'); return t }

// ---------------------------------------------------------------- clause 1: the pure decisions

test('1a: autoCycleActive is true for Open and for Blocked with the last on/off line on and no stop file, false with a stop file, an Exited state, an off line last, or no on line (B1, T1)', () => {
  assert.equal(autoCycleActive(rec('- State: Open', '- auto-cycle: on cap 10 tier 60%'), false), true)
  assert.equal(autoCycleActive(rec('- State: Blocked. Q1', '- auto-cycle: on cap 10 tier 60%', '- auto-cycle: warned s 60%', '- auto-cycle paused: x'), false), true)
  assert.equal(autoCycleActive(rec('- State: Open', '- auto-cycle: on cap 10 tier 60%'), true), false)
  assert.equal(autoCycleActive(rec('- State: Exited.', '- auto-cycle: on cap 10 tier 60%'), false), false)
  assert.equal(autoCycleActive(rec('- State: Open', '- auto-cycle: on cap 10 tier 60%', '- auto-cycle: off'), false), false)
  assert.equal(autoCycleActive(rec('- State: Open'), false), false)
})

const exists = (set) => (p) => set.includes(p)
test('1b: stopFileRepo finds the stop file in the second repo (/b) and gives null with none; repoOf finds /w/track by its .git (Q1)', () => {
  assert.equal(stopFileRepo(['/a', '/b'], exists(['/b/.doctrine/auto-cycle.stop'])), '/b')
  assert.equal(stopFileRepo(['/a', '/b'], exists([])), null)
  assert.equal(repoOf('/w/track/.doctrine/records/r.md', exists(['/w/track/.git'])), '/w/track')
})

const TABLE = [
  ['R1', '/w/p', 'stopped by .doctrine/auto-cycle.stop in /w/p', 'delete it, then /clear and type resume'],
  ['R2', 'State: Blocked. Q1 open', 'phase Blocked: State: Blocked. Q1 open', 'answer in the pane'],
  ['R3', 'round', 'round alarm fired, ruling needed', 'rule in the pane'],
  ['R3', 'time', 'time alarm fired, ruling needed', 'rule in the pane'],
  ['R4', { id: 'Q7', text: 'which way?' }, 'open question Q7: which way?', 'answer in the pane'],
  ['R5', 10, 'cycle cap 10 reached', 'add an on line with a higher cap, then /clear and type resume'],
  ['R6', null, 'no progress in 2 cycles', "read the record's last work, then /clear and type resume"],
  ['R7', null, 'waiting for your permission approval', 'approve or deny in the pane'],
  ['R8', null, 'session idle, waiting for you', 'reply in the pane'],
  ['R9', 'overloaded', 'Claude API error: overloaded', 'retry in the pane'],
  ['R10', null, 'could not cycle: handoff not written', 'run doctrine-handoff, then /clear and type resume'],
  ['R11', null, 'could not cycle: another Stop hook kept the session running', '/clear and type resume by hand'],
  ['R12', null, 'could not cycle: this pane now runs a different Claude session', 'check the pane'],
  ['R13', null, 'could not cycle: contained session', '/clear and type resume by hand'],
  ['R14', null, 'cleared, but the new session did not start doctrine', 'type resume'],
  ['R15', null, 'resume typed twice, no reply from the new session', 'check the pane'],
  ['R16', null, 'auto-cycle stopped: you typed in this pane', 'nothing, or /clear and type resume'],
  ['R17', 'boom', 'could not type into the pane: boom', '/clear and type resume by hand'],
  ['R18', '4a9392da-bd72', '/clear did not take: session 4a9392da-bd72 still running', 'clear your draft, then /clear and type resume'],
]
test('1c: every pause reason R1 to R18, given no host, reads verbatim as the D2 table has it (the Claude Code wording), each reason maps back to its action, and PAUSES holds 18 codes', () => {
  for (const [c, arg, reason, action] of rows(TABLE)) {
    assert.equal(pauseReason(c, arg), reason, c)
    assert.equal(pauseAction(reason), action, reason)
  }
  assert.equal(Object.keys(PAUSES).length, 18)
})
test("1d: no table reason or action says stall, typer, claim, blocked or dctr; the skills' question and first-action pauses ask for an answer in the pane; pauseMessage of the idle reason with no action and pausedToken of 60 x's have their written forms", () => {
  for (const [, , r, a] of rows(TABLE)) assert.doesNotMatch(`${r}. ${a}`, /\b(stall|typer|claim|blocked|dctr)\b/)
  assert.equal(pauseAction('question: which way?'), 'answer in the pane')
  assert.equal(pauseAction('first action ambiguous: two phases'), 'answer in the pane')
  assert.equal(pauseMessage('session idle, waiting for you'), 'doctrine auto-cycle paused: session idle, waiting for you. reply in the pane')
  assert.equal(pausedToken('x'.repeat(60)), `auto-cycle paused·${'x'.repeat(40)}`)
})

const ps = (...ls) => pausingStates(rec(...ls))
const alarm = '- alarm: round fired 2026-09-24T01:00:00Z count 4', ruling = '- ruling: R9 2026-09-24T02:00:00Z go on'
const qOpen = '- question: Q1 opened 2026-09-24T01:00:00Z which?'
const NO_STATES = { blocked: null, alarm: null, question: null }
test('1b2: pausingStates: an alarm with a later ruling is closed, one without (or with the ruling before it) is open; a question is answered only by an answer line with its id after it; the last state line decides Blocked', () => {
  assert.deepStrictEqual(ps(alarm), { ...NO_STATES, alarm: 'round' })
  assert.deepStrictEqual(ps(alarm, ruling), NO_STATES)
  assert.deepStrictEqual(ps(ruling, alarm), { ...NO_STATES, alarm: 'round' })
  assert.deepStrictEqual(ps(qOpen), { ...NO_STATES, question: { id: 'Q1', text: 'which?' } })
  assert.deepStrictEqual(ps(qOpen, '- question: Q1 answered 2026-09-24T02:00:00Z this'), NO_STATES)
  assert.deepStrictEqual(ps(qOpen, '- question: Q2 answered 2026-09-24T02:00:00Z that'), { ...NO_STATES, question: { id: 'Q1', text: 'which?' } })
  assert.deepStrictEqual(ps('- State: Blocked. waits', '- State: Open'), NO_STATES)
  assert.deepStrictEqual(ps('- State: Open', '- State: Blocked. waits'), { ...NO_STATES, blocked: 'State: Blocked. waits' })
})

// One fact set with every precondition true, as hooks/dctr-cycle.mjs builds it; each row below makes exactly one false.
const ALL = {
  sessionId: 's1', host: 'claude', stopRepo: null, blocked: null, alarm: null, question: null, warned: true, pausedAfterWarned: false, backgroundTasks: false,
  liveWork: null, sessionCrons: false, ready: true, handoffLanded: true, contained: false, stopHookActive: false, paneSession: 's1',
  progress: { n: 2, cap: 10, pause: null }, claimTaken: false,
}
const cd = (o) => cycleDecision({ ...ALL, ...o })
const R11_PAUSE = { act: 'pause', code: 'R11', reason: 'could not cycle: another Stop hook kept the session running' }
const DECIDE = [
  ['stop file', { stopRepo: '/w/p' }, { act: 'pause', code: 'R1', reason: 'stopped by .doctrine/auto-cycle.stop in /w/p' }],
  ['Blocked', { blocked: 'State: Blocked' }, { act: 'pause', code: 'R2', reason: 'phase Blocked: State: Blocked' }],
  ['alarm with no ruling', { alarm: 'round' }, { act: 'pause', code: 'R3', reason: 'round alarm fired, ruling needed' }],
  ['open question', { question: { id: 'Q1', text: 't' } }, { act: 'pause', code: 'R4', reason: 'open question Q1: t' }],
  ['no warned line', { warned: false }, { act: 'none', reason: 'no warned line for this session' }],
  ['paused after warned', { pausedAfterWarned: true }, { act: 'none', reason: "an unresolved paused line follows this session's warned line" }],
  ['background task', { backgroundTasks: true }, { act: 'wait', reason: 'background tasks are running' }],
  ['live seat', { liveWork: 'seat x is live' }, { act: 'wait', reason: 'seat x is live' }],
  ['session cron', { sessionCrons: true }, { act: 'wait', reason: 'session crons are scheduled' }],
  ['not ready', { ready: false }, { act: 'wait', reason: 'the last assistant message does not end with the ready line' }],
  ['handoff not landed', { handoffLanded: false }, { act: 'pause', code: 'R10', reason: 'could not cycle: handoff not written' }],
  ['contained', { contained: true }, { act: 'pause', code: 'R13', reason: 'could not cycle: contained session' }],
  ['stop_hook_active', { stopHookActive: true }, R11_PAUSE],
  ['another session', { paneSession: 's2' }, { act: 'pause', code: 'R12', reason: 'could not cycle: this pane now runs a different Claude session' }],
  ['lookup failed', { paneSession: { error: 'e' } }, { act: 'pause', code: 'R17', reason: 'could not type into the pane: an unexpected error' }],
  ['cap', { progress: { n: 11, cap: 10, pause: 'cap 10' } }, { act: 'pause', code: 'R5', reason: 'cycle cap 10 reached' }],
  ['no progress', { progress: { n: 3, cap: 10, pause: 'no progress' } }, { act: 'pause', code: 'R6', reason: 'no progress in 2 cycles' }],
  ['claim taken', { claimTaken: true }, { act: 'none', reason: 'the claim for this ready line is already taken' }],
]
test('1e: cycleDecision with all preconditions true launches cycle 2 of 10; each precondition alone false does not, giving its act and reason (E8-D7, T2)', () => {
  assert.deepStrictEqual(cd({}), { act: 'launch', n: 2, reason: 'cycle 2 of 10' })
  for (const [name, o, want] of rows(DECIDE)) assert.deepStrictEqual(cd(o), want, name)
})
// S2: another Stop hook blocked the Stop that launched the typer, so the session ran on, and its next Stop carries
// stop_hook_active with this record state's claim taken, whatever the continuation ended on.
const R11_AFTER = [['not ready', { ready: false }], ['background task', { backgroundTasks: true }], ['live seat', { liveWork: 'seat x is live' }],
  ['session cron', { sessionCrons: true }], ['handoff not landed', { handoffLanded: false }], ['ready', {}]]
test("1e2: cycleDecision with stop_hook_active and this record state's claim taken pauses with R11 before the live-work and ready steps; without the claim an unready message waits; a pausing state (Blocked) still wins with R2 (S2, E8-D15 K3)", () => {
  for (const [name, o] of rows(R11_AFTER)) assert.deepStrictEqual(cd({ ...o, stopHookActive: true, claimTaken: true }), R11_PAUSE, name)
  assert.deepStrictEqual(cd({ stopHookActive: true, ready: false }), { act: 'wait', reason: 'the last assistant message does not end with the ready line' })
  assert.deepStrictEqual(cd({ stopHookActive: true, claimTaken: true, blocked: 'b' }), { act: 'pause', code: 'R2', reason: 'phase Blocked: b' })
})
test('1f: cycleDecision calls the pane session function zero times for a contained, an unready and an unlanded case, and once on the way to a launch', () => {
  let called = 0
  const counted = () => { called += 1; return 's1' }
  cd({ contained: true, paneSession: counted }); cd({ ready: false, paneSession: counted }); cd({ handoffLanded: false, paneSession: counted })
  const beforeLaunch = called
  cd({ paneSession: counted })
  assert.deepStrictEqual([beforeLaunch, called], [0, 1])
})
test('1g: cycleDecision: the pausing states win over everything later, in their order: stop file R1 over Blocked, Blocked R2 over an alarm, the time alarm R3 over a question, a question R4 over a missing warned line (B2 step 1)', () => {
  assert.deepStrictEqual(cd({ stopRepo: '/p', blocked: 'b', warned: false }), { act: 'pause', code: 'R1', reason: 'stopped by .doctrine/auto-cycle.stop in /p' })
  assert.deepStrictEqual(cd({ blocked: 'b', alarm: 'round' }), { act: 'pause', code: 'R2', reason: 'phase Blocked: b' })
  assert.deepStrictEqual(cd({ alarm: 'time', question: { id: 'Q', text: 't' } }), { act: 'pause', code: 'R3', reason: 'time alarm fired, ruling needed' })
  assert.deepStrictEqual(cd({ question: { id: 'Q', text: 't' }, warned: false }), { act: 'pause', code: 'R4', reason: 'open question Q: t' })
})

// T3, over E8-D17's record fixtures.
const on = '- auto-cycle: on cap 10 tier 60%'
const cyc = (n, h) => `- auto-cycle: cycle ${n} tree ${h}`
const backupWave = '- wave: 2026-09-24T01:00:00Z seat r1 handle h1 via doctrine-backup'
const backupWaveProse = '- wave: 2026-10-03T01:00:14Z seat backup-review handle /root/backup_review via doctrine-backup; read-only correctness/completeness review of memory and handoff; deadline 5 minutes.'
const round = '- round: 2 closed 2026-09-24T01:00:00Z at abc blockers 0 alarm 0'
const relay = (i) => `- relay: 2026-11-07T13:0${i}:00Z lane-b to owner inbox/20261107T13000${i}Z-lane-b.md`
// Each row: name, the record, the tree hash now, and cycleProgress's whole answer.
const P = [
  ['cycle 10 with cap 10', rec(on, cyc(10, 'aa')), 'aa', { n: 11, cap: 10, pause: 'cap 10' }],
  ['cycle 9 with cap 10', rec(on, cyc(9, 'aa')), 'bb', { n: 10, cap: 10, pause: null }],
  ['bookkeeping only: backup waves', rec(on, cyc(1, 'aa'), backupWave, cyc(2, 'aa'), backupWave), 'aa', { n: 3, cap: 10, pause: 'no progress' }],
  // R2-B2: the backup wave a live Codex drive wrote on every cycle, a clause after its via.
  ['bookkeeping only: backup waves with prose after the via', rec(on, cyc(1, 'aa'), backupWaveProse, cyc(2, 'aa'), backupWaveProse), 'aa', { n: 3, cap: 10, pause: 'no progress' }],
  ['a leftover dirty file, unchanged', rec(on, cyc(1, 'dd'), cyc(2, 'dd')), 'dd', { n: 3, cap: 10, pause: 'no progress' }],
  ['a new uncommitted edit', rec(on, cyc(1, 'dd'), cyc(2, 'dd')), 'ee', { n: 3, cap: 10, pause: null }],
  ['only a new round line', rec(on, cyc(1, 'dd'), cyc(2, 'dd'), round), 'dd', { n: 3, cap: 10, pause: null }],
  ['progress only in the earlier interval', rec(on, cyc(1, 'aa'), round, cyc(2, 'aa')), 'aa', { n: 3, cap: 10, pause: null }],
  ['a counter across session ids', rec(on, '- auto-cycle: warned s1 60%', cyc(1, 'a1'), '- auto-cycle: warned s2 60%', cyc(2, 'a2'), '- auto-cycle: warned s3 60%'), 'a3', { n: 3, cap: 10, pause: null }],
  ['a raised cap on a new on line', rec(on, cyc(10, 'aa'), '- auto-cycle: on cap 20 tier 60%'), 'bb', { n: 11, cap: 20, pause: null }],
  ['a changed hash between the two cycles', rec(on, cyc(1, 'aa'), cyc(2, 'bb')), 'bb', { n: 3, cap: 10, pause: null }],
  // E15-D2: a relay line is work, between the two cycles or after the second.
  ['only relay lines between and after the two cycles', rec(on, cyc(1, 'aa'), relay(1), '- auto-cycle: warned s1 60%', cyc(2, 'aa'), relay(2)), 'aa', { n: 3, cap: 10, pause: null }],
  ['only a relay line after the second cycle', rec(on, cyc(1, 'aa'), backupWave, cyc(2, 'aa'), relay(3)), 'aa', { n: 3, cap: 10, pause: null }],
  ['only a relay line between the two cycles', rec(on, cyc(1, 'aa'), relay(4), cyc(2, 'aa'), backupWave), 'aa', { n: 3, cap: 10, pause: null }],
]
test('1h: cycleProgress: only the cap, the two bookkeeping-only and the leftover-dirty fixtures pause, a raised cap counts on, relay lines are progress, and the count continues across session ids (E8-D17, T3)', () => {
  for (const [name, es, h, want] of rows(P)) assert.deepStrictEqual(cycleProgress(es, h), want, name)
})
test('3h7: without cycleProgress: each relay fixture line parses as one relay entry, three fixtures name a relay, and they hold no other work line and one tree hash each', () => {
  for (const i of [1, 2, 3, 4]) { const es = parseRecord(relay(i)).entries; assert.equal(es.length, 1); assert.equal(es[0].kind, 'relay') }
  const relays = P.filter(([name]) => name.includes('relay'))
  assert.equal(relays.length, 3)
  for (const [name, es] of relays) {
    assert.ok(es.every((e) => !['round', 'finding-raised', 'finding-cleared', 'ruling'].includes(e.kind) && !(e.kind === 'wave' && !e.via)), name)
    assert.equal(new Set(es.filter((e) => e.sub === 'cycle').map((e) => e.hash)).size, 1, name)
  }
})

test('1h4: endsReady takes the ready line wrapped in inline code, bold or italics or behind a list marker as the whole last line, and never inside a sentence or half-wrapped (K4-RL)', () => {
  for (const m of ['Done.\n\n`auto-cycle: ready`', 'x\n**auto-cycle: ready**\n', 'x\n- auto-cycle: ready', 'x\n  *auto-cycle: ready*  ']) assert.equal(endsReady(m), true, m)
  for (const m of ['The next line says `auto-cycle: ready`', 'x\n`auto-cycle: ready` done', 'x\n`auto-cycle: ready*']) assert.equal(endsReady(m), false, m)
})
// E8-R33: background work is live unless its status says it ended.
test('1h5: backgroundLive: an empty list, no list, or only completed, failed or killed entries is not live; running, paused, missing status, a mixed list and a non-object entry are (E8-R33, K2-BG)', () => {
  assert.equal(typeof backgroundLive, 'function')
  assert.equal(backgroundLive([]), false)
  assert.equal(backgroundLive(undefined), false)
  assert.equal(backgroundLive([{ id: 'a', status: 'completed' }, { id: 'b', status: 'failed' }, { id: 'c', status: 'killed' }]), false)
  for (const t of [[{ id: 'a', status: 'running' }], [{ id: 'a', status: 'paused' }], [{ id: 'a' }], [{ status: 'completed' }, { status: 'running' }], ['x'], [null]]) assert.equal(backgroundLive(t), true, JSON.stringify(t))
})
test("1h2: endsReady reads the message's last line only and is false for no message; nonEmpty counts a listed task or cron and never an empty list or object, null or undefined", () => {
  assert.equal(endsReady('done\nauto-cycle: ready\n'), true)
  assert.equal(endsReady('auto-cycle: ready\nthen more'), false)
  assert.equal(endsReady(undefined), false)
  assert.equal(nonEmpty([{ id: 1 }]), true)
  assert.equal(nonEmpty({ a: 1 }), true)
  for (const v of [[], {}, null, undefined]) assert.equal(nonEmpty(v), false, JSON.stringify(v))
})
// seatLive's options as liveWork passes them, each defaulted to what liveWork passes when it has nothing to say.
const LIVE_OPTS = { resultExists: false, jobStatus: null, jobMissing: false, inFlight: null, foundJob: null }
const sl = (seat, o) => seatLive(seat, { ...LIVE_OPTS, ...o })
// Each row twice: with the old clause's sparse options, which pin seatLive's defaults, and with every option liveWork passes.
const both = (seat, o, want) => { assert.equal(seatLive(seat, o), want); assert.equal(sl(seat, o), want) }
test('1h3: seatLive: a gate is live until its result file, a codex seat until its job is terminal (unreadable is not, a missing job file is), any other seat while the in-flight list is unknown (R-A2)', () => {
  both({ role: 'gate' }, { resultExists: false }, true)
  both({ role: 'gate' }, { resultExists: true }, false)
  both({ codexJob: '/j' }, { jobStatus: 'running' }, true)
  both({ codexJob: '/j' }, { jobStatus: null }, true)
  both({ codexJob: '/j' }, { jobStatus: 'completed' }, false)
  both({ codexJob: '/j' }, { jobStatus: null, jobMissing: true }, false)
  both({ codexJob: '/j' }, { jobStatus: 'running', inFlight: new Set() }, true)
  both({ agent: 'x' }, { inFlight: null }, true)
  both({ agent: 'x' }, {}, true)
})
test('1h6: seatLive with a known in-flight list (R-A2): a listed seat is live, an unlisted one is not, and an unlisted codex seat with no job link is live only while its looked-up job is not terminal', () => {
  both({ agent_id: 'a' }, { inFlight: new Set(['a']) }, true)
  both({ agent_id: 'a' }, { inFlight: new Set() }, false)
  both({ agent: 'x' }, { inFlight: new Set(['a']) }, false)
  both({ agent_id: 'c', role: CODEX_ROLE }, { inFlight: new Set(), foundJob: { status: 'running' } }, true)
  both({ agent_id: 'c', role: CODEX_ROLE }, { inFlight: new Set(), foundJob: {} }, true)
  both({ agent_id: 'c', role: CODEX_ROLE }, { inFlight: new Set(), foundJob: { status: 'completed' } }, false)
  both({ agent_id: 'c', role: CODEX_ROLE }, { inFlight: new Set(), foundJob: null }, false)
  both({ agent_id: 'c', role: CODEX_ROLE }, { inFlight: new Set(['c']), foundJob: null }, true)
  both({ agent_id: 'o' }, { inFlight: new Set(), foundJob: { status: 'running' } }, false)
  both({ role: 'gate' }, { resultExists: false, inFlight: new Set() }, true)
})
test('1h7: inFlightIds: the ids a and b of a background_tasks list whatever their type or status, in list order, an empty set for an empty list, null for undefined, null, an object or a string (R-A2)', () => {
  assert.equal(typeof inFlightIds, 'function')
  assert.deepStrictEqual(inFlightIds([]), new Set())
  const ids = inFlightIds([{ id: 'a', type: 'subagent', status: 'running' }, { id: 'b', type: 'shell' }, null, 'x', {}])
  assert.deepStrictEqual(ids, new Set(['a', 'b']))
  assert.deepStrictEqual([...ids], ['a', 'b'])
  for (const v of [undefined, null, {}, 'a']) assert.equal(inFlightIds(v), null, JSON.stringify(v))
})

// notifyDecision's facts as hooks/dctr-cycle.mjs passes them.
const NOTIFY = { error: undefined, claimHeld: false, host: 'claude', why: undefined, liveWork: null, lastStop: null }
const idleOk = { ...NOTIFY, lastStop: { backgroundEmpty: true, cronsEmpty: true, ready: false } }
test('1i: notifyDecision: permission_prompt is R7, StopFailure R9 with its error rate_limit, an unexplained idle_prompt R8, auth_success null, both with the keys the hook passes and with the old clause\'s sparse facts and no host, whose StopFailure reads as Claude (E8-D18, T5)', () => {
  const oldIdle = { claimHeld: false, liveWork: null, lastStop: { backgroundEmpty: true, cronsEmpty: true, ready: false } }
  assert.equal(notifyDecision('permission_prompt', {}), 'waiting for your permission approval')
  assert.equal(notifyDecision('StopFailure', { error: 'rate_limit' }), 'Claude API error: rate_limit')
  assert.equal(notifyDecision('idle_prompt', oldIdle), 'session idle, waiting for you')
  assert.equal(notifyDecision('auth_success', oldIdle), null)
  assert.equal(notifyDecision('permission_prompt', NOTIFY), 'waiting for your permission approval')
  assert.equal(notifyDecision('StopFailure', { ...NOTIFY, error: 'rate_limit' }), 'Claude API error: rate_limit')
  assert.equal(notifyDecision('idle_prompt', idleOk), 'session idle, waiting for you')
  assert.equal(notifyDecision('auth_success', idleOk), null)
})
test("1j5: notifyDecision: idle_prompt is null when the last Stop's facts lack cronsEmpty or say crons were scheduled, and R8 when they say none (E8-D7, E8-R22, RB6-3)", () => {
  assert.equal(notifyDecision('idle_prompt', { ...idleOk, lastStop: { backgroundEmpty: true, ready: false } }), null)
  assert.equal(notifyDecision('idle_prompt', { ...idleOk, lastStop: { backgroundEmpty: true, cronsEmpty: false, ready: false } }), null)
  assert.equal(notifyDecision('idle_prompt', idleOk), 'session idle, waiting for you')
})
test('1j: notifyDecision: idle_prompt is null while a claim is held, work is live, the last Stop had background tasks, ended ready, or is unknown', () => {
  for (const o of rows([{ claimHeld: true }, { liveWork: 'gate x is live' }, { lastStop: { backgroundEmpty: false, cronsEmpty: true, ready: false } }, { lastStop: { backgroundEmpty: true, cronsEmpty: true, ready: true } }, { lastStop: null }])) {
    assert.equal(notifyDecision('idle_prompt', { ...idleOk, ...o }), null, JSON.stringify(o))
  }
})

// T6: the state helpers.
test('1k: appendPaused writes the first API error on a line of its own, refuses the second while the first stands as the same pause, and writes a different pause (E8-D18, E8-R27)', () => {
  const recFile = path.join(tmp, 't6', 'r.md')
  write(recFile, '- State: Open\n- auto-cycle: on cap 10 tier 60%\n- auto-cycle: warned s 60%')
  const w = [appendPaused(recFile, 'Claude API error: one'), appendPaused(recFile, 'Claude API error: two'), appendPaused(recFile, 'x two')]
  assert.deepStrictEqual(w, [{ written: true }, { written: false }, { written: true }])
  assert.equal(fs.readFileSync(recFile, 'utf8'), '- State: Open\n- auto-cycle: on cap 10 tier 60%\n- auto-cycle: warned s 60%\n- auto-cycle paused: Claude API error: one\n- auto-cycle paused: x two\n')
})

test('1l6: runRole gives DCTR_ROLE orchestrator, and null for none or an empty one; called with no arguments, runRoot and runRole read the process environment (DCTR_RUN rr-run, DCTR_ROLE lane-b) (E15-D94)', () => {
  const rrRun = path.join(tmp, 'rr-run')
  assert.equal(runRole({ DCTR_ROLE: 'orchestrator' }), 'orchestrator')
  assert.equal(runRole({}), null)
  assert.equal(runRole({ DCTR_ROLE: '' }), null)
  const saved = { run: process.env.DCTR_RUN, role: process.env.DCTR_ROLE }
  const setEnv = (k, v) => { if (v === undefined) delete process.env[k]; else process.env[k] = v }
  let got
  try { setEnv('DCTR_RUN', rrRun); setEnv('DCTR_ROLE', 'lane-b'); got = [runRoot(), runRole()] } finally { setEnv('DCTR_RUN', saved.run); setEnv('DCTR_ROLE', saved.role) }
  assert.deepStrictEqual(got, [rrRun, 'lane-b'])
})
// The two project-file headers clause 1l5's rr-empty and rr-hash repos carry (hooks/dctr-cycle.integration.test.mjs):
// an empty Records value above a plain line, and a Records line below a bare `## ` line.
const RR_EMPTY_DOC = '# P\nRecords:\nnotes\n## A\n', RR_HASH_DOC = '# P\n## \nRecords: r\n## A\n'
test('1l7: parseDoc reads the empty Records value as empty and the Records line below a bare ## line as r, as runRoot does (E15-D94)', () => {
  assert.deepStrictEqual([RR_EMPTY_DOC, RR_HASH_DOC].map((t) => parseDoc(t).headers.Records?.value), ['', 'r'])
})

test("1l2: treeExcludes: the memory file, the handoffs and the auto-cycle files in every repo; the record and its own run-state sibling only in the repo holding it (B7, SP4)", () => {
  assert.deepStrictEqual(treeExcludes('/w/p/.doctrine/records/r.md', '/w/p'), ['SESSION_MEMORY.md', 'docs/handoffs', ':(glob).doctrine/auto-cycle*', '.doctrine/records/r.md', ':(glob).doctrine/records/r-run-state*'])
  assert.deepStrictEqual(treeExcludes('/w/track/.doctrine/records/r.md', '/w/p'), ['SESSION_MEMORY.md', 'docs/handoffs', ':(glob).doctrine/auto-cycle*'])
})

// E8-R25: a resolved R2, R3 or R4 pause lets the same session cycle again.
const R2L = ['- State: Blocked. waits', '- auto-cycle paused: phase Blocked: State: Blocked. waits']
const R3L = ['- alarm: time fired 2026-09-24T01:00:00Z count 1', '- auto-cycle paused: time alarm fired, ruling needed']
const R4L = ['- question: Q5 opened 2026-09-24T01:00:00Z which?', '- auto-cycle paused: open question Q5: which?']
const pr = (...ls) => { const es = rec(...ls); return pauseResolved(es.filter((e) => e.sub === 'paused').at(-1), es) }
test("1p: pauseResolved, judged on the lines after the paused line: R2 on a later state line not Blocked, R3 on a later ruling, R4 on a later answer for its id; R5, R10 and the skills' question form never, nor any line before the pause (E8-R25)", () => {
  assert.equal(pr(...R2L), false)
  assert.equal(pr(...R2L, '- State: Open'), true)
  assert.equal(pr(...R3L), false)
  assert.equal(pr(...R3L, '- ruling: R9 2026-09-24T02:00:00Z go'), true)
  assert.equal(pr('- alarm: round fired 2026-09-24T01:00:00Z count 4', '- auto-cycle paused: round alarm fired, ruling needed', '- alarm: time fired 2026-09-24T01:30:00Z count 1'), false)
  assert.equal(pr(...R4L), false)
  assert.equal(pr(...R4L, '- question: Q5 answered 2026-09-24T02:00:00Z this'), true)
  assert.equal(pr(...R4L, '- question: Q6 answered 2026-09-24T02:00:00Z that'), false)
  assert.equal(pr('- State: Open', '- auto-cycle paused: cycle cap 10 reached'), false)
  assert.equal(pr('- auto-cycle paused: could not cycle: handoff not written'), false)
  assert.equal(pr('- question: Q5 answered 2026-09-24T02:00:00Z x', '- auto-cycle paused: question: which way?'), false)
  assert.equal(pr('- ruling: R8 2026-09-24T00:00:00Z earlier', ...R3L), false)
  assert.equal(pr(...R2L, '- State: Blocked. still'), false)
  assert.equal(pr('- State: Open', ...R2L), false)
  assert.equal(pr('- question: Q5 answered 2026-09-24T00:00:00Z earlier', ...R4L), false)
})
// RB2-1: an answered pause stays answered when a later alarm or Blocked of the same kind arrives.
test('1p2: a ruled R3 pause stays resolved after a second alarm of its kind, an unblocked R2 after a second Blocked, so neither stands again (RB2-1)', () => {
  const es21 = rec('- auto-cycle: warned s 60%', ...R3L, '- ruling: R9 2026-09-24T02:00:00Z go', '- alarm: time fired 2026-09-24T03:00:00Z count 2')
  const es21b = rec('- auto-cycle: warned s 60%', ...R2L, '- State: Open', '- State: Blocked. again')
  assert.equal(pauseResolved(es21.find((e) => e.sub === 'paused'), es21), true)
  assert.deepStrictEqual(standingPauses(es21), [])
  assert.equal(pauseStands(es21, 0, 'time alarm fired, ruling needed'), false)
  assert.equal(pauseResolved(es21b.find((e) => e.sub === 'paused'), es21b), true)
  assert.deepStrictEqual(standingPauses(es21b), [])
})
// E15-SK1: an R8 idle pause tagged S resolves once S's turn end is at or after its line, and holds step 3 until then.
// The turn end reaches pauseResolved as a `turn-end` entry the cycle hook adds from S's turn end file.
const SK1L = ['- auto-cycle: warned s 60%', pausedLine(pauseReason('R8'), 's')]
const turnAt = (session, line) => ({ kind: 'turn-end', session, line })
test("1p3: an R8 tagged S resolves on a turn end of S at line 2 or 5, and step 3 then lets S cycle; with no turn end, one at line 1, another session's, an R7 tagged S or an untagged R8, it stands and step 3 holds (E15-SK1)", () => {
  const sk1 = rec(...SK1L), sk1P = sk1.find((e) => e.sub === 'paused')
  const sk1R7 = rec('- auto-cycle: warned s 60%', pausedLine(pauseReason('R7'), 's')), sk1Un = rec('- auto-cycle: warned s 60%', pausedLine(pauseReason('R8')))
  assert.equal(pauseResolved(sk1P, [...sk1, turnAt('s', 2)]), true)
  assert.equal(pauseResolved(sk1P, [...sk1, turnAt('s', 5)]), true)
  assert.equal(pausedAfterWarned([...sk1, turnAt('s', 2)], 's'), false)
  assert.equal(pauseResolved(sk1P, sk1), false)
  assert.equal(pausedAfterWarned(sk1, 's'), true)
  assert.equal(pauseResolved(sk1P, [...sk1, turnAt('s', 1)]), false)
  assert.equal(pausedAfterWarned([...sk1, turnAt('s', 1)], 's'), true)
  assert.equal(pauseResolved(sk1P, [...sk1, turnAt('t', 9)]), false)
  assert.equal(pausedAfterWarned([...sk1, turnAt('t', 9)], 's'), true)
  assert.equal(pauseResolved(sk1R7.at(-1), [...sk1R7, turnAt('s', 9)]), false)
  assert.equal(pausedAfterWarned([...sk1R7, turnAt('s', 9)], 's'), true)
  assert.equal(pauseResolved(sk1Un.at(-1), [...sk1Un, turnAt('s', 9)]), false)
  assert.equal(pausedAfterWarned([...sk1Un, turnAt('s', 9)], 's'), true)
})
test("3p3: without pauseResolved: the SK1 fixture's line 1 is S's warned line and line 2 an R8 line tagged S; the R7 twin's line 2 is an R7 tagged S and the untagged twin's an R8 with no tag", () => {
  assert.equal(SK1L[0], '- auto-cycle: warned s 60%')
  assert.equal(SK1L[1], '- auto-cycle paused: session idle, waiting for you [session s]')
  assert.equal(pausedLine(pauseReason('R7'), 's'), '- auto-cycle paused: waiting for your permission approval [session s]')
  assert.equal(pausedLine(pauseReason('R8')), '- auto-cycle paused: session idle, waiting for you')
})

const RDY = '- auto-cycle: ready'
const R10R = 'could not cycle: handoff not written', R7R = 'waiting for your permission approval'
const R10P = '- auto-cycle paused: could not cycle: handoff not written'
const R5P = '- auto-cycle paused: cycle cap 10 reached'
test('1q: standingPauses: the unresolved pauses after the latest warned or cycle line, or with neither the latest line when an unresolved pause; a ready line after a pause hides nothing; pauseStands only for the same pause as one of them (E8-R25, RB2-3, E8-R27)', () => {
  const a = rec(...R2L)
  assert.deepStrictEqual(standingPauses(a), [a[1]])
  assert.deepStrictEqual(standingPauses(rec(...R2L, '- State: Open')), [])
  const b = rec('- auto-cycle: warned s 60%', R10P, RDY)
  assert.deepStrictEqual(standingPauses(b), [b[1]])
  assert.equal(pauseStands(rec('- auto-cycle: warned s 60%', R10P, RDY), 0, R10R), true)
  assert.equal(pauseStands(rec('- auto-cycle: warned s 60%', R10P), 0, R7R), false)
  assert.equal(pauseStands(rec('- auto-cycle: warned s 60%', R10P, RDY, '- auto-cycle: cycle 3 tree aa'), 0, R10R), false)
  assert.deepStrictEqual(standingPauses(rec(R5P, '- auto-cycle: cycle 2 tree aa')), [])
  assert.deepStrictEqual(standingPauses(rec('- auto-cycle: warned s 60%', R5P, '- auto-cycle: cycle 3 tree aa', RDY)), [])
  assert.deepStrictEqual(standingPauses(rec(R5P, RDY)), [])
  const c = rec('- auto-cycle: warned s 60%', ...R3L)
  assert.deepStrictEqual(unresolvedPausesAfter(c, 1), [c[2]])
  assert.deepStrictEqual(unresolvedPausesAfter(rec('- auto-cycle: warned s 60%', ...R3L, '- ruling: R9 2026-09-24T02:00:00Z go'), 1), [])
})
// RB3-2: an on line and a recorded session start are anchors too.
test('1q2: standingPauses anchors on the latest warned, cycle or on line, or on the recorded session start, whichever is later (RB3-2)', () => {
  assert.deepStrictEqual(standingPauses(rec('- auto-cycle: warned s 60%', R5P, '- auto-cycle: on cap 20 tier 60%')), [])
  assert.deepStrictEqual(standingPauses(rec('- auto-cycle: warned s 60%', R10P), 2), [])
  const a = rec('- auto-cycle: warned s 60%', R10P, '- auto-cycle paused: waiting for your permission approval')
  assert.deepStrictEqual(standingPauses(a, 2), [a[2]])
  assert.equal(a[2].line, 3)
  const b = rec('- auto-cycle: warned s 60%', R10P)
  assert.deepStrictEqual(standingPauses(b, 1), [b[1]])
  const c = rec(R10P)
  assert.deepStrictEqual(standingPauses(c), [c[0]])
  assert.equal(pauseStands(rec('- auto-cycle: warned s 60%', R10P), 2, R10R), false)
  assert.equal(pauseStands(rec('- auto-cycle: warned s 60%', R10P), 1, R10R), true)
})

// E8-R28 and F1: the alerts read the standing set with the recorded session start, so a pause from before a /clear is
// neither toasted nor shown again in the new session, and the new session's own pause is. No pane: no herdr call.
const f1 = path.join(tmp, 'f1', 'r.md')
const f1Run = (() => {
  let done = null
  return () => {
    if (done) return done
    write(f1, '- State: Open\n- auto-cycle: on cap 10 tier 60%\n- auto-cycle: warned s 60%\n- auto-cycle paused: could not cycle: handoff not written\n')
    state.writeSessionStart(f1)
    const alert = () => state.alertPaused({ recordPath: f1, repo: 'proj', phase: 'e8-fixture', paneId: null })
    const a1 = alert(), s1 = state.pauseMessageOnce(f1)
    fs.appendFileSync(f1, '- auto-cycle paused: waiting for your permission approval\n')
    const a2 = alert(), s2 = state.pauseMessageOnce(f1)
    done = { a1, s1, a2, s2 }
    return done
  }
})()
test("1s: alertPaused reads the recorded session start: a pause from before it raises nothing (false), the new session's own pause is raised (true) (F1)", () => {
  const { a1, a2 } = f1Run()
  assert.deepStrictEqual([a1, a2], [false, true])
})
test("1s2: pauseMessageOnce reads the recorded session start: a pause from before it is not shown (null), the new session's own permission pause is shown alone (F1)", () => {
  const { s1, s2 } = f1Run()
  assert.deepStrictEqual([s1, s2], [null, 'doctrine auto-cycle paused: waiting for your permission approval. approve or deny in the pane'])
})
// RB5-2, E8-R29: in the dedup, an R7, R8 or R9 line written before this session's latest Stop no longer counts.
const WR = '- auto-cycle: warned s 60%', R7P = '- auto-cycle paused: waiting for your permission approval', R8R = 'session idle, waiting for you'
test("1v: pauseStands with the latest Stop's line: a second R7 or R9 after a Stop is written, one with no Stop between is not, the idle pause behind an R7 from an earlier turn is written, behind an R3 from an earlier turn it is not, and with no Stop known every line counts (E8-R29, RB5-2)", () => {
  const es7 = rec(WR, R7P), es9 = rec(WR, '- auto-cycle paused: Claude API error: overloaded'), es3 = rec(WR, '- alarm: round fired 2026-09-24T01:00:00Z count 4', '- auto-cycle paused: round alarm fired, ruling needed')
  assert.equal(pauseStands(es7, 0, R7R, 2), false)
  assert.equal(pauseStands(es7, 0, R7R, 1), true)
  assert.equal(pauseStands(es7, 0, R7R, 0), true)
  assert.equal(pauseStands(es7, 0, R7R), true)
  assert.equal(pauseStands(es9, 0, 'Claude API error: rate_limit', 2), false)
  assert.equal(pauseStands(es9, 0, 'Claude API error: rate_limit', 1), true)
  assert.equal(pauseStands(es7, 0, R8R, 2), false)
  assert.equal(pauseStands(es7, 0, R8R, 0), true)
  assert.equal(pauseStands(es3, 0, R8R, 3), true)
  assert.equal(pauseStands(rec(WR, '- auto-cycle paused: phase Blocked: x'), 0, 'phase Blocked: y', 5), true)
  assert.deepStrictEqual(standingPauses(es7, 0), [es7[1]])
})
// RB5-1: the skills' question asks for a /clear only where it holds step 3, after this session's warned line.
const QP = '- auto-cycle paused: question: Memory is stale — resync it?'
const qAct = (start, ...ls) => { const es = rec(...ls); return pauseActionAt(es.filter((e) => e.sub === 'paused').at(-1), es, start) }
const CLR = 'answer in the pane, then /clear and type resume'
test('1t: pauseActionAt: a question after the warned line asks for the /clear; before any warning, after a cycle line or after a recorded session start it asks only for an answer; a table reason (R5) keeps its D2 action (RB5-1)', () => {
  assert.equal(qAct(0, '- auto-cycle: on cap 10 tier 60%', '- auto-cycle: warned s 60%', QP), CLR)
  assert.equal(qAct(0, '- auto-cycle: on cap 10 tier 60%', QP), 'answer in the pane')
  assert.equal(qAct(0, '- auto-cycle: warned s 60%', '- auto-cycle: cycle 1 tree aa', QP), 'answer in the pane')
  assert.equal(qAct(2, '- auto-cycle: on cap 10 tier 60%', '- auto-cycle: warned s 60%', QP), 'answer in the pane')
  assert.equal(qAct(0, '- auto-cycle: warned s 60%', '- auto-cycle paused: cycle cap 10 reached'), PAUSES.R5.action)
})
test("1u: step 3 reads this session's own warned line: behind another session's later warned line a pause still holds sA (true), and the later session sB is not held by it (false) (E8-D7, DS-1)", () => {
  assert.equal(pausedAfterWarned(rec('- auto-cycle: warned sA 60%', R10P, '- auto-cycle: warned sB 60%'), 'sA'), true)
  assert.equal(pausedAfterWarned(rec('- auto-cycle: warned sA 60%', R10P, '- auto-cycle: warned sB 60%'), 'sB'), false)
})
const tg = (r, id) => `- auto-cycle paused: ${r}${id ? ` [session ${id}]` : ''}`
const W_A = '- auto-cycle: warned sA 60%'
test("1u2: step 3, the dedup and the token skip an R7, R8 or R9 line tagged with another session, and only that: untagged or tagged with this session it counts, and another session's R10 counts", () => {
  assert.equal(pausedAfterWarned(rec(W_A, tg('waiting for your permission approval', 'sB')), 'sA'), false)
  assert.equal(pausedAfterWarned(rec(W_A, tg('session idle, waiting for you', 'sB')), 'sA'), false)
  assert.equal(pausedAfterWarned(rec(W_A, tg('Claude API error: overloaded', 'sB')), 'sA'), false)
  assert.equal(pausedAfterWarned(rec(W_A, tg('waiting for your permission approval')), 'sA'), true)
  assert.equal(pausedAfterWarned(rec(W_A, tg('waiting for your permission approval', 'sA')), 'sA'), true)
  assert.equal(pausedAfterWarned(rec(W_A, tg('could not cycle: handoff not written', 'sB')), 'sA'), true)
  assert.equal(pauseStands(rec(W_A, tg('waiting for your permission approval', 'sB')), 0, 'waiting for your permission approval', 0, 'sA'), false)
  assert.equal(pauseStands(rec(W_A, tg('waiting for your permission approval', 'sB')), 0, 'waiting for your permission approval', 0), true)
  assert.equal(pauseStands(rec(W_A, tg('waiting for your permission approval', 'sB')), 0, 'session idle, waiting for you', 0, 'sA'), false)
  assert.equal(pauseStands(rec(W_A, tg('waiting for your permission approval', 'sA')), 0, 'waiting for your permission approval', 0, 'sA'), true)
  assert.equal(autocycleToken(rec('- auto-cycle: on cap 8 tier 60%', tg('waiting for your permission approval', 'sB')), 0, 'sA'), 'auto-cycle on·cycle 0 of 8')
  assert.equal(autocycleToken(rec('- auto-cycle: on cap 8 tier 60%', tg('waiting for your permission approval', 'sB')), 0), pausedToken('waiting for your permission approval'))
  assert.equal(pausedLine('session idle, waiting for you', 'sA'), tg('session idle, waiting for you', 'sA'))
  assert.equal(pausedLine('x'), tg('x'))
})
// EP9-B1: an API error's message can hold a newline (Codex's error.message); its paused line is still one record line.
test("1u3: a Codex API error whose reason holds a newline is written as one record line ending with its tag sH, so another session's multiline error neither holds sA's Stop nor counts for its claim, and sA's own does hold its Stop", () => {
  const multi = pausedLine(pauseReason('R9', 'upstream unavailable\nretry later', 'codex'), 'sH')
  const es = rec(W_A, multi), paused = es.filter((e) => e.sub === 'paused')
  assert.equal(multi.includes('\n'), false)
  assert.equal(paused.length, 1)
  assert.equal(paused[0].session, 'sH')
  assert.match(paused[0].reason, /^Codex API error: upstream unavailable retry later$/)
  assert.equal(pausedAfterWarned(es, 'sA'), false)
  assert.equal(pausedSinceClaim(es, 0, ['sA']), false)
  assert.equal(pausedAfterWarned(rec(W_A, pausedLine(pauseReason('R9', 'upstream unavailable\nretry later', 'codex'), 'sA')), 'sA'), true)
})
// EP10-B2: a lone carriage return or a Unicode line or paragraph separator is a line break too.
test("1u3b: a Codex API error reason holding a lone carriage return, U+2028 or U+2029 is still one paused line the parser reads, tagged sA, so sA's own API error holds its Stop and its claim", () => {
  for (const sep of ['\r', ' ', ' ']) {
    const es = rec(W_A, pausedLine(pauseReason('R9', `upstream unavailable${sep}retry later`, 'codex'), 'sA'))
    assert.equal(es.filter((e) => e.sub === 'paused').length, 1, JSON.stringify(sep))
    assert.equal(es.find((e) => e.sub === 'paused').session, 'sA', JSON.stringify(sep))
    assert.equal(pausedAfterWarned(es, 'sA'), true, JSON.stringify(sep))
    assert.equal(pausedSinceClaim(es, 0, ['sA']), true, JSON.stringify(sep))
  }
})
// EP10-B1: an API error whose message is only whitespace keeps its R9 code.
test("1u4: a Codex API error whose message is only whitespace (a space, a newline, tab-space-CRLF) is still an R9 paused line, so another session's holds neither sA's Stop nor its claim and sA's own holds both", () => {
  const blank = (err, s) => rec(W_A, pausedLine(pauseReason('R9', err, 'codex'), s))
  for (const err of [' ', '\n', '\t \r\n']) {
    const f = blank(err, 'sH'), o = blank(err, 'sA'), p = f.find((e) => e.sub === 'paused')
    assert.ok(p, JSON.stringify(err))
    assert.equal(pauseCode(p.reason), 'R9', JSON.stringify(err))
    assert.equal(pausedAfterWarned(f, 'sA'), false, JSON.stringify(err))
    assert.equal(pausedSinceClaim(f, 0, ['sA']), false, JSON.stringify(err))
    assert.equal(pausedAfterWarned(o, 'sA'), true, JSON.stringify(err))
    assert.equal(pausedSinceClaim(o, 0, ['sA']), true, JSON.stringify(err))
  }
})
// RB6-2: a turn end recorded for another record never frees a line in this one.
test("1w: the dedup reads the turn end's line only for the record it names: a turn end for another record frees nothing ({ written: false }), one for this record frees its earlier R7 ({ written: true }) (E8-R29, E8-R31, RB6-2)", () => {
  const rbA = path.join(tmp, 'rb62', 'a.md'), rbB = path.join(tmp, 'rb62', 'b.md')
  write(rbB, `- State: Open\n- auto-cycle: on cap 10 tier 60%\n- auto-cycle: warned s 60%\n${R7P}\n`)
  fs.mkdirSync(autoCycleDir(), { recursive: true })
  fs.writeFileSync(state.turnEndFile('s-rb62'), JSON.stringify({ record: path.resolve(rbA), line: 99 }))
  const other = appendPaused(rbB, R7R, 's-rb62')
  state.writeTurnEnd('s-rb62', rbB)
  const same = appendPaused(rbB, R7R, 's-rb62')
  assert.deepStrictEqual([other, same], [{ written: false }, { written: true }])
})

// ---------------------------------------------------------------- clause 1x: hook-event sequences through runHook in process

// The event-enumeration project as the old clause's fixture() built it with warned false and latch false: the memory
// file names a handoff naming the record, the record carries State Open and an on line, the handoff was written at
// T0 + 5 s. Its .git is an empty directory, which the hook's repo walk finds; no git call is made, since with no gauge
// latch the handoff never reads landed and the hook reaches no tree hash.
const T0 = Date.parse('2026-09-24T01:00:00Z')
const ev = (() => {
  const dir = path.join(tmp, 'fx', 'event-enum'), proj = path.join(dir, 'proj')
  fs.mkdirSync(path.join(proj, '.git'), { recursive: true })
  write(path.join(proj, 'src.txt'), 'one\n'); write(path.join(proj, '.gitignore'), 'SESSION_MEMORY.md\ndocs/handoffs/\n')
  const record = path.join(proj, '.doctrine/records/r.md'), session = 's-event-enum'
  write(record, ['# e8-fixture record', 'Wrapper: doctrine-code', '', '- State: Open', '- auto-cycle: on cap 10 tier 60%', ''].join('\n'))
  const handoff = path.join(proj, 'docs/handoffs/h.md')
  write(path.join(proj, 'SESSION_MEMORY.md'), '# Session memory\n\n## Next Session Kickoff\nhandoff: docs/handoffs/h.md | state: open\n')
  write(handoff, 'supersedes: none\nphase: `e8-fixture`, state: Open\nrecord: `.doctrine/records/r.md`\nwrapper: doctrine-code\n\n# Handoff\n')
  fs.utimesSync(handoff, new Date(T0 + 5000), new Date(T0 + 5000))
  const transcript = path.join(dir, 't.jsonl'); write(transcript, '{"type":"assistant"}\n')
  return { dir, proj, record, session, transcript }
})()
const evPayload = (more = {}) => ({
  hook_event_name: 'Stop', session_id: ev.session, transcript_path: ev.transcript, cwd: ev.proj, stop_hook_active: false,
  last_assistant_message: 'Handoff written.\nauto-cycle: ready', background_tasks: [], session_crons: [], ...more,
})
const trip = path.join(tmp, 'ev-bin'), tripLog = path.join(tmp, 'ev-herdr.log')
fs.mkdirSync(trip); fs.writeFileSync(path.join(trip, 'herdr'), `#!/bin/sh\necho "$@" >> ${tripLog}\nexit 1\n`); fs.chmodSync(path.join(trip, 'herdr'), 0o755)
// Old clause 1x walks to 4 steps (hooks/dctr-cycle.integration.test.mjs); 3 here keeps this file to a few seconds.
const EV_LEN = 3
const EV_STEPS = [
  ['S', { last_assistant_message: 'working' }], ['Sb', { last_assistant_message: 'working', background_tasks: [{ id: 'b1' }] }],
  ['Sc', { last_assistant_message: 'working', session_crons: [{ id: 'c1' }] }], ['Sr', { last_assistant_message: 'Handoff written.\nauto-cycle: ready' }],
  ['F', { hook_event_name: 'StopFailure', error: 'overloaded' }], ['U', { hook_event_name: 'UserPromptSubmit', prompt: 'go on' }],
  ['P', { hook_event_name: 'Notification', notification_type: 'permission_prompt' }], ['I', { hook_event_name: 'Notification', notification_type: 'idle_prompt' }],
  ['W', null], ['A', null], ['R', null], ['Q', null],
]
const evQ = '- `auto-cycle paused: R7` means the hook saw a permission prompt; I approved it with `yes`'
// Clause 1x (TA2): every sequence of up to EV_LEN steps over EV_STEPS, from the record Open with auto-cycle on and no
// warned line; the record-side steps append a warned line, an alarm, a ruling and a prose line quoting a paused line in
// two code spans (DSP7-B1), which is no pause; walked depth first with the state files snapshotted and restored between
// siblings. An interrupt is a turn that ends with no event, so it is the empty step. The oracle reads the record's own
// lines and keeps its own turn end and Stop facts, per E8-D18 as amended by E8-R27 to E8-R31; it calls the code under
// test only to spell the expected token (pausedToken) and to read the token's seam (autocycleToken):
//   a. a permission_prompt or StopFailure writes its line unless one of the same event stands after the latest turn
//      end (Stop, StopFailure, UserPromptSubmit), a StopFailure's own turn end taken before its line;
//   b. an idle_prompt writes R8 only when the last Stop said ready false, no background task and no cron, and no
//      pause stands but an R7, R8 or R9 at or before the latest turn end;
//   c. each line an event writes is shown in that event's pane message and nowhere else, and alerted once;
//   d. the token names the last standing pause while any stands, else reads the cycle count;
//   e. a UserPromptSubmit writes nothing, alerts nothing and prints nothing.
// "Stands" here: a paused line after the latest on or warned line, an alarm pause not answered by a later ruling line.
test(`1x (to 3 steps): hook-event sequences of up to ${EV_LEN} steps over Stop (ready or not, with background tasks, with crons), StopFailure, UserPromptSubmit, the two prompts, and warned, alarm, ruling and quoting prose lines, through runHook in process: the oracle's writes, alerts, messages and token hold at every step, and herdr is never called (E8-D18, E8-R27 to E8-R31, TA2)`, () => {
  const evHash = crypto.createHash('sha1').update(path.resolve(ev.record)).digest('hex').slice(0, 16)
  const evMarkers = () => fs.readdirSync(autoCycleDir()).filter((n) => n.startsWith(`alerted-${evHash}-`) || n.startsWith(`shown-${evHash}-`))
  const evFiles = [stopFactsFile(ev.session), state.turnEndFile(ev.session)]
  fs.mkdirSync(autoCycleDir(), { recursive: true })
  const evSnap = () => ({ record: fs.readFileSync(ev.record, 'utf8'), files: evFiles.map((f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null)), markers: new Set(evMarkers()) })
  const evRestore = (s) => {
    fs.writeFileSync(ev.record, s.record)
    evFiles.forEach((f, i) => (s.files[i] === null ? fs.rmSync(f, { force: true }) : fs.writeFileSync(f, s.files[i])))
    for (const n of evMarkers()) if (!s.markers.has(n)) fs.rmSync(path.join(autoCycleDir(), n))
  }
  const EXIT = Symbol('exit')
  const saved = { exit: process.exit, out: process.stdout.write, err: process.stderr.write, env: { ...process.env } }
  const hookEvent = (more) => {
    let out = ''
    process.exit = () => { throw EXIT }
    process.stdout.write = (c) => { out += c; return true }
    process.stderr.write = () => true
    try { runHook(JSON.stringify(evPayload(more))) } catch (e) { if (e !== EXIT) throw e } finally {
      process.exit = saved.exit; process.stdout.write = saved.out; process.stderr.write = saved.err
    }
    let j = null
    try { j = out ? JSON.parse(out) : null } catch { /* reported below */ }
    return { out, shown: (j?.systemMessage || '').split('\n').filter((l) => l.startsWith('doctrine auto-cycle paused: ')) }
  }
  // The oracle's reading of the record: its own classification, never the code under test's.
  const evCode = (r) => (r === 'waiting for your permission approval' ? 'R7' : r === 'session idle, waiting for you' ? 'R8' : /^Claude API error: /.test(r) ? 'R9' : /alarm fired, ruling needed$/.test(r) ? 'R3' : 'other')
  const evRead = () => {
    const lines = fs.readFileSync(ev.record, 'utf8').replace(/\n$/, '').split('\n')
    const anchor = lines.reduce((a, l, i) => (/^- auto-cycle: (on|warned) /.test(l) ? i + 1 : a), 0)
    const pauses = lines.map((l, i) => ({ l, line: i + 1 })).filter(({ l }) => l.startsWith('- auto-cycle paused: ')).map(({ l, line }) => { const t = / \[session ([^\s\]]+)\]$/.exec(l), reason = l.slice(21, t ? -t[0].length : undefined); return { line, reason, tag: t?.[1] ?? null, code: evCode(reason) } })
    const ruled = (p) => lines.some((l, i) => i + 1 > p.line && l.startsWith('- ruling: '))
    return { count: lines.length, pauses, standing: pauses.filter((p) => p.line > anchor && !(p.code === 'R3' && ruled(p))) }
  }
  const evBad = { a: [], b: [], c: [], d: [], e: [] }
  let evCount = 0
  const evNote = (k, seq, what) => { if (evBad[k].length < 3) evBad[k].push(`[${seq.join(' ')}] ${what}`) }
  const walk = (seq, model) => {
    if (seq.length === EV_LEN) return
    const snap = evSnap()
    for (const [name, more] of EV_STEPS) {
      const s = [...seq, name], before = evRead(), m = { ...model }
      if (more === null) {
        fs.appendFileSync(ev.record, { W: `- auto-cycle: warned ${ev.session} 60%\n`, A: '- alarm: round fired 2026-09-24T01:00:00Z count 4\n', R: '- ruling: R9 2026-09-24T02:00:00Z go on\n', Q: `${evQ}\n` }[name])
      } else {
        const ends = name.startsWith('S') || name === 'F' || name === 'U'
        if (ends) m.turnEnd = before.count
        const markersBefore = new Set(evMarkers())
        const r = hookEvent(more)
        evCount++
        const afterRead = evRead(), wrote = afterRead.pauses.filter((p) => p.line > before.count)
        const standsSince = (code) => before.standing.some((p) => p.code === code && p.line > m.turnEnd)
        for (const p of wrote) if (['R7', 'R8', 'R9'].includes(p.code) !== (p.tag === ev.session)) evNote('a', s, `wrote ${p.reason} tagged ${p.tag}`)
        if (name === 'P' || name === 'F') {
          const code = name === 'P' ? 'R7' : 'R9', want = !standsSince(code)
          if ((wrote.length === 1 && wrote[0].code === code) !== want || wrote.length > 1) evNote('a', s, `wrote ${JSON.stringify(wrote.map((p) => p.reason))}, expected ${want ? code : 'nothing'}`)
        }
        if (name === 'I') {
          const f = m.facts, want = Boolean(f) && f.ready === false && f.bg === false && f.cron === false &&
            !before.standing.some((p) => !(['R7', 'R8', 'R9'].includes(p.code) && p.line <= m.turnEnd))
          if ((wrote.length === 1 && wrote[0].code === 'R8') !== want || wrote.length > 1) evNote('b', s, `wrote ${JSON.stringify(wrote.map((p) => p.reason))}, expected ${want ? 'R8' : 'nothing'}`)
        }
        if (name === 'U' && (wrote.length || r.out !== '' || evMarkers().length !== markersBefore.size)) evNote('e', s, `wrote ${wrote.length}, printed ${JSON.stringify(r.out)}`)
        if (name !== 'U') {
          const shownReasons = r.shown.map((l) => l.slice('doctrine auto-cycle paused: '.length))
          if (wrote.length > 1 || shownReasons.length !== wrote.length || !wrote.every((p) => shownReasons.some((x) => x.startsWith(`${p.reason}. `))))
            evNote('c', s, `wrote ${JSON.stringify(wrote.map((p) => p.reason))} shown ${JSON.stringify(shownReasons)}`)
          for (const p of wrote) if (!fs.existsSync(path.join(autoCycleDir(), `alerted-${evHash}-${p.line}`)) || !fs.existsSync(path.join(autoCycleDir(), `shown-${evHash}-${p.line}`))) evNote('c', s, `line ${p.line} not marked alerted and shown`)
        }
        if (name.startsWith('S')) m.facts = { ready: name === 'Sr', bg: name === 'Sb', cron: name === 'Sc' }
      }
      const now = evRead(), token = autocycleToken(parseRecord(fs.readFileSync(ev.record, 'utf8')).entries, 0)
      if (now.standing.length ? token !== pausedToken(now.standing.at(-1).reason) : !token.startsWith('auto-cycle on·')) evNote('d', s, `token ${token} with ${JSON.stringify(now.standing.map((p) => p.reason))}`)
      walk(s, m)
      evRestore(snap)
    }
  }
  for (const k of ['HERDR_PANE_ID', 'HERDR_ENV', 'HERDR_WORKSPACE_ID', 'DCTR_VIEW_REQUEST_DIR', 'CLAUDE_PROJECT_DIR']) delete process.env[k]
  process.env.PATH = `${trip}:${process.env.PATH}`
  try { walk([], { turnEnd: 0, facts: null }) } finally { process.env = saved.env }
  assert.ok(evCount > 0)
  assert.deepStrictEqual({ ...evBad, herdr: fs.existsSync(tripLog) }, { a: [], b: [], c: [], d: [], e: [], herdr: false })
})
test('3a16: without the hook: the event-enumeration record, as restored, holds State Open and an on line and no warned or paused line, its session has no gauge latch (so a ready Stop never launches), its quoting line is not a paused line by its own text and holds two code spans, and the herdr tripwire is executable', () => {
  const evHead = fs.readFileSync(ev.record, 'utf8').split('\n')
  assert.ok(evHead.includes('- State: Open'))
  assert.ok(evHead.some((l) => /^- auto-cycle: on /.test(l)))
  assert.ok(!evHead.some((l) => /^- auto-cycle: warned|^- auto-cycle paused: /.test(l)))
  assert.equal(fs.existsSync(path.join(stateDir(ev.session), 'gauge.json')), false)
  assert.equal(evQ.startsWith('- auto-cycle paused: '), false)
  assert.equal(evQ.split('`').length - 1, 4)
  assert.notEqual(fs.statSync(path.join(trip, 'herdr')).mode & 0o111, 0)
})

// ---------------------------------------------------------------- the marker reader and hooks.json

// R-A2 round 1, B2: the marker's time is read from the same open file as its contents.
test("1h9: a marker replaced between the read of its contents and the read of its time keeps the time of the file read (1e12 ms), not the replacement's (2e12), and the contents read (no codexJob) (R-A2 round 2, B5)", () => {
  const rpSeat = path.join(seatsDir('ra2-replace'), 'dctr-x-1.json')
  write(rpSeat, JSON.stringify({ agent: 'dctr-x-1', agent_id: 'r1' })); fs.utimesSync(rpSeat, new Date(1e12), new Date(1e12))
  const realRead = fs.readFileSync
  let replaced = false, rpRead = null
  fs.readFileSync = function (f, ...rest) {
    const out = realRead.call(this, f, ...rest)
    if (typeof f === 'number' && !replaced) {
      replaced = true
      state.writeMarker(rpSeat, { agent: 'dctr-x-1', agent_id: 'r1', codexJob: '/linked' }); fs.utimesSync(rpSeat, new Date(2e12), new Date(2e12))
    }
    return out
  }
  try { rpRead = state.liveSeatsPartial('ra2-replace') } finally { fs.readFileSync = realRead }
  assert.equal(replaced, true)
  assert.deepStrictEqual(rpRead, { seats: [{ agent: 'dctr-x-1', agent_id: 'r1' }], unreadable: [] })
  assert.equal(rpRead.seats[0].markerMtimeMs, 1e12)
  assert.equal(rpRead.seats[0].codexJob, undefined)
  assert.equal(fs.statSync(rpSeat).mtimeMs, 2e12)
})
test('1h8: liveSeatsPartial gives each seat the modification time of the file it read (1e12 ms), not enumerable, so a marker rewrite carries no copy of it (R-A2)', () => {
  const mtSeat = path.join(seatsDir('ra2-mtime'), 'dctr-x-1.json')
  write(mtSeat, JSON.stringify({ agent: 'dctr-x-1', agent_id: 'm1' })); fs.utimesSync(mtSeat, new Date(1e12), new Date(1e12))
  const read = state.liveSeatsPartial('ra2-mtime')
  assert.deepStrictEqual(read, { seats: [{ agent: 'dctr-x-1', agent_id: 'm1' }], unreadable: [] })
  const mtRead = read.seats[0]
  assert.equal(mtRead.markerMtimeMs, 1e12)
  assert.equal(Object.keys(mtRead).includes('markerMtimeMs'), false)
  assert.equal(JSON.stringify(mtRead), JSON.stringify({ agent: 'dctr-x-1', agent_id: 'm1' }))
})

const hooksJson = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'hooks.json'), 'utf8'))
const runsCycle = (entry) => entry?.hooks?.[0]?.command?.endsWith('/hooks/dctr-cycle.mjs"') && entry.hooks[0].timeout > 0
test('2r: hooks.json runs dctr-cycle.mjs on Stop with no matcher, on Notification with matcher permission_prompt|idle_prompt, on StopFailure and on UserPromptSubmit first with no matcher, the prompt gate beside it there (E8-D18, E8-R31, E10 S1)', () => {
  const hj = hooksJson.hooks
  assert.equal(hj.Stop?.length, 1)
  assert.ok(runsCycle(hj.Stop[0]))
  assert.ok(!hj.Stop[0].matcher)
  assert.equal(hj.Notification?.length, 1)
  assert.ok(runsCycle(hj.Notification[0]))
  assert.equal(hj.Notification[0].matcher, 'permission_prompt|idle_prompt')
  assert.equal(hj.StopFailure?.length, 1)
  assert.ok(runsCycle(hj.StopFailure[0]))
  assert.equal(hj.UserPromptSubmit?.length, 2)
  assert.ok(runsCycle(hj.UserPromptSubmit[0]))
  assert.ok(!hj.UserPromptSubmit[0].matcher)
})
// DR11, RB12-1: the description points at cycleDecision and notifyDecision for the order and conditions and restates
// none of them. FORBIDDEN is every D2 pause reason as PAUSES writes it, from PAUSES[code].reason(sample) with a
// representative argument for each code that takes one (R3 with both 'round' and 'time'), plus, for each code that
// takes one, the fixed text around its argument (from a sentinel argument, each piece of 8 characters or more), plus
// a hand list of stall and idle condition phrases. The guard itself must flag every D2 reason appended to the
// description, so a guard that lost its PAUSES half fails here too.
test("2r2: hooks.json's description names the four events, the stand-down unless auto-cycle is on for the kickoff's record, cycleDecision and notifyDecision, the permission mode file, UserPromptSubmit's turn end and the contained case, restates no pause reason or condition those functions own, and the guard flags every one of at least 18 D2 reasons (RB3, DS6-B1, DR11, RB12-1)", () => {
  const hjd = hooksJson.description
  const SAMPLE = { R1: ['/w/p'], R2: ['State: Blocked. waits'], R3: ['round', 'time'], R4: [{ id: 'Q5', text: 'which?' }], R5: [10], R9: ['overloaded'], R17: ['herdr could not read the pane'], R18: ['4a9392da-bd72'] }
  const SENTINEL = '\u0001'
  const D2_REASONS = Object.keys(PAUSES).flatMap((c) => (SAMPLE[c] || [undefined]).map((a) => PAUSES[c].reason(a)))
  const D2_FIXED = Object.keys(SAMPLE).flatMap((c) => PAUSES[c].reason(c === 'R4' ? { id: SENTINEL, text: SENTINEL } : SENTINEL).split(SENTINEL).map((t) => t.trim()).filter((t) => t.length >= 8))
  const FORBIDDEN = [...D2_REASONS, ...D2_FIXED,
    'Blocked phase', 'alarm without a ruling', 'open question', 'handoff is not written', 'cycle cap', 'no progress', 'another Stop hook',
    'cannot be hashed', 'no typer claim', 'ready line', 'not yet completed', 'no paused line stands']
  const restatedIn = (text) => FORBIDDEN.filter((t) => text.toLowerCase().includes(t.toLowerCase()))
  for (const s of [
    'Stop, Notification (matcher permission_prompt|idle_prompt), StopFailure and UserPromptSubmit run dctr-cycle.mjs',
    'unless that record is Open or Blocked and its last auto-cycle on/off line is on', 'cycleDecision in hooks/dctr-pauses.mjs', 'notifyDecision',
    'Past that, UserPromptSubmit only records where the session\'s turn ended.',
    'a Claude Code main session\'s event in a herdr TUI pane (herdrPane, never in herdr-core) that carries permission_mode writes that mode as the one line of the pane\'s mode file in the user\'s Claude config dir, whatever the record says',
    'With DCTR_VIEW_REQUEST_DIR set they call no herdr.',
  ]) assert.ok(hjd.includes(s), s)
  assert.doesNotMatch(hjd, /stands down unless auto-cycle is active/)
  assert.deepStrictEqual(restatedIn(hjd), [])
  assert.ok(D2_REASONS.length >= 18, String(D2_REASONS.length))
  assert.deepStrictEqual(D2_REASONS.filter((r) => restatedIn(`${hjd} ${r}`).length === 0), [])
})

// ---------------------------------------------------------------- clause 3: the fixtures carry it

// Clause 1r's fixture sequences (hooks/dctr-cycle.integration.test.mjs) carry the defects it names, read from the parsed
// lines alone: RB4-1's record `off` has an off line as its last on/off line; RB4-2's [warned, cycle, R14] with the
// session start before the cycle line has R14 as its latest auto-cycle line, after both; E8-R27's candidate R7 is not R14.
test("3a9: without the model: the enumeration's RB4-1 record ends switched off, and its RB4-2 record's latest line is an R14 pause at line 5 after the cycle line at 4 and the session start 3", () => {
  const head = ['- State: Open', '- auto-cycle: on cap 10 tier 60%']
  const e3 = rec(...head, '- auto-cycle: off'), e4 = rec(...head, '- auto-cycle: warned s1 60%', '- auto-cycle: cycle 1 tree aa', '- auto-cycle paused: cleared, but the new session did not start doctrine')
  assert.equal(e3.filter((e) => e.sub === 'on' || e.sub === 'off').at(-1).sub, 'off')
  assert.equal(e4.filter((e) => e.kind === 'auto-cycle').at(-1).reason, 'cleared, but the new session did not start doctrine')
  assert.equal(e4.at(-1).line, 5)
  assert.equal(e4.find((e) => e.sub === 'cycle').line, 4)
  assert.notEqual(e4.at(-1).reason, 'waiting for your permission approval')
})
test("3a10: without the helpers: the F1 record's R10 sits at or before its recorded session start and its R7 after it, both after the warned line", () => {
  f1Run()
  const f1Es = parseRecord(fs.readFileSync(f1, 'utf8')).entries, f1Start = JSON.parse(fs.readFileSync(state.sessionStartFile(f1), 'utf8'))
  assert.ok(f1Es.find((e) => e.reason === 'could not cycle: handoff not written').line <= f1Start)
  assert.ok(f1Es.find((e) => e.reason === 'waiting for your permission approval').line > f1Start)
  assert.ok(f1Es.find((e) => e.sub === 'warned').line < f1Es.find((e) => e.sub === 'paused').line)
})
