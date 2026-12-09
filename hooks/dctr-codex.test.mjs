// node:test fast suite for hooks/dctr-codex.mjs, the Codex hook installer, run in process with no child process and no
// file written. The installer exports nothing and runs when loaded (E20-R15), so this file tests the importable modules
// that hold the Codex decisions:
//   - first, a port of hooks/dctr-codex.seams.selftest.mjs, clause by clause in its order (each test names the old
//     clause it carries): the Codex host's pure seams in dctr-codexhost.mjs and the watcher, typer, gauge and pause
//     decisions built on them, on the real Codex captures in dctr-codex.fixtures.mjs (0.156.1, or 0.160.0 where the
//     constant says so). A fixture a test needs in another shape is derived here, and its comment says so. The
//     clause 3 tests prove, without calling any function under test, what the old clause 3 proved of each fixture;
//     3t and 3u, which the old file did not have, do the same for this file's derived captures and hand-built inputs.
//     3q's derived pane texts and 3s's are read by no other test here, the clauses that ran on them being carried
//     elsewhere. Old clauses carried whole by landed tests, on the same inputs and every conjunct, are not ported:
//     1b by hooks/dctr-typerstep.test.mjs "transcriptEntries on the TUI_TURN rollout with host codex: its four user
//     and assistant message items as entries, the environment context meta, partial false"; 1b2 by the same file's
//     "transcriptEntries on the TUI_TURN rollout cut 40 characters short with host codex: the four entries, partial
//     true" and "transcriptEntries on a rollout with a damaged line before the last, host codex: null"; and, in
//     hooks/dctr-codexhost.test.mjs, 1n3 by "composerIdle and composerLine: <row> is ..." for the rows NARROW_BEFORE
//     (0.156.1), NARROW_AFTER (0.156.1), NARROW_R18 (0.156.1), CLEAR_SCREEN (0.156.1), PANE_0160_BEFORE,
//     PANE_0160_CLEARED, a prompt answered above the placeholder, an interrupted resume above the follow-up placeholder,
//     an interrupted resume above a bare › and a blank line, PANE_0160_DRAFT, a draft before the /clear, a draft under
//     an interrupted resume and no read (null); 1n4 by the same title for the rows PANE_0160_BLANK, the read right
//     after a /clear; the splash before its composer is drawn; a working pane with no › line; no read (null); and no
//     read (undefined); 1n5 by it for PANE_0160_DRAFT_BLANKFIRST, a bare › with the draft below, and an interrupted
//     resume above a bare › and a blank line; 1o by "codexUnderClaude: a Codex payload with CLAUDE_CODE_SESSION_ID is
//     true", "codexUnderClaude: a Codex payload without it is false", "codexUnderClaude: a Codex payload with it
//     empty is false" and "codexUnderClaude: a Claude Code payload with it is false"; 1f6 by "codexObservations:
//     API_ERROR then TUI_NEXT, herdr done, no work: {"backgroundRunning":false,"backgroundUnknown":null,
//     "apiError":null,"idle":true}", whose procs differ from 1f6's in nothing apiError reads, since apiError is read
//     from the rollout's turn state alone;
//   - last, codexInstallPlan from dctr-codexinstall.mjs, called with the argument shape dctr-codex.mjs passes it.
// No decision tested here reads the environment. Titles name the cases each test runs and the outcome it asserts for
// them, nothing beyond those cases.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import * as F from './dctr-codex.fixtures.mjs'
import {
  hostOf, codexObservations, watchedTurn, watchStep, WATCH_TIMES, CODEX_RESUME_LINE, codexAncestor, codexBackground,
  codexAborted,
} from './dctr-codexhost.mjs'
import { readUsage, gaugeSkip } from './dctr-usage.mjs'
import { transcriptEntries, typerStep, userTyped } from './dctr-typerstep.mjs'
import {
  pauseReason, pauseCode, samePause, RESUME_LINE, notifyDecision, cycleDecision, PAUSES, pauseActionAt, pausedAfterWarned,
  unknownBackgroundReason,
} from './dctr-pauses.mjs'
import { parseRecord } from './dctr-record.mjs'
import { codexInstallPlan, trustedHash } from './dctr-codexinstall.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
const text = (...ls) => ls.flat(Infinity).join('\n') + '\n'
const J = (l) => JSON.parse(l)
const CLAUDE_T = { ...F.POST_MAIN, hook_event_name: 'PostToolUse', transcript_path: '/home/u/.claude/projects/p/5f1c2e.jsonl' }

// ---------------------------------------------------------------- clause 1: the decisions on the real captures

test('1a hostOf: POST_MAIN and SS_CLEAR are codex; a payload naming a Claude Code transcript, {} and null are claude', () => {
  assert.equal(hostOf(F.POST_MAIN), 'codex')
  assert.equal(hostOf(F.SS_CLEAR), 'codex')
  assert.equal(hostOf(CLAUDE_T), 'claude')
  assert.equal(hostOf({}), 'claude')
  assert.equal(hostOf(null), 'claude')
})

const te = transcriptEntries(text(F.TUI_TURN), 'codex')
const users = te.entries.filter((e) => e.type === 'user'), assts = te.entries.filter((e) => e.type === 'assistant')
const ru = (t, last = null) => readUsage(t, last, 'codex')
const r1 = ru(text(F.TUI_TURN))
test('1c readUsage(codex) on TUI_TURN: used 17503, window 258400, uuid 2026-09-28T18:52:52.673Z and at equal to uuid', () => {
  assert.equal(r1.used, 17503)
  assert.equal(r1.window, 258400)
  assert.equal(r1.uuid, '2026-09-28T18:52:52.673Z')
  assert.equal(r1.at, r1.uuid)
})

test('1c2 readUsage(codex) on TUI_TURN: last read 18:52:52.673Z is unknown stale; last read 18:52:50.867Z reads used 17503', () => {
  assert.equal(ru(text(F.TUI_TURN), '2026-09-28T18:52:52.673Z').unknown, 'stale')
  assert.equal(ru(text(F.TUI_TURN), '2026-09-28T18:52:50.867Z').used, 17503)
})

test('1c3 readUsage(codex): TUI_TURN then TUI_COMPACT reads used 17503; then TUI_NEXT reads used 17501', () => {
  assert.equal(ru(text(F.TUI_TURN, F.TUI_COMPACT)).used, 17503)
  assert.equal(ru(text(F.TUI_TURN, F.TUI_COMPACT, F.TUI_NEXT)).used, 17501)
})

// RUN3 up to the first PostToolUse hook's marker: what that hook saw on disk, no token_count yet (probe A2).
const firstPost = F.RUN3.slice(0, F.RUN3.findIndex((l) => l.includes('POST-MARKER')))
test('1c4 readUsage(codex): RUN3 before its first PostToolUse marker is unknown none with no used key; null is unknown missing; TUI_TURN lines 0 to 9 and line 10 cut to 90 characters is unknown unparseable', () => {
  assert.equal(ru(text(firstPost)).unknown, 'none')
  assert.equal(ru(null).unknown, 'missing')
  assert.equal(ru(text(F.TUI_TURN.slice(0, 10), F.TUI_TURN[10].slice(0, 90))).unknown, 'unparseable')
  assert.equal('used' in ru(text(firstPost)), false)
})

// Derived: TUI_TURN with model_context_window removed from its two token_counts and its task_started, the E10 table's no-bridge-file case.
const noWindow = F.TUI_TURN.map((l) => l.replace(/,"model_context_window":258400/, ''))
test('1c5 readUsage(codex) on TUI_TURN without model_context_window: used 17503, window null', () => {
  assert.equal(ru(text(noWindow)).used, 17503)
  assert.equal(ru(text(noWindow)).window, null)
})

test('1c6 readUsage with no host on TUI_TURN: unknown unparseable', () => {
  assert.equal(readUsage(text(F.TUI_TURN), null).unknown, 'unparseable')
})

test('1d gaugeSkip: POST_MAIN null; POST_SEAT "a seat batch (agent_id present)"; a Claude Code PostToolUse a reason matching "not a PostToolBatch"; SS_CLEAR not null', () => {
  assert.equal(gaugeSkip(F.POST_MAIN), null)
  assert.equal(gaugeSkip(F.POST_SEAT), 'a seat batch (agent_id present)')
  assert.match(gaugeSkip(CLAUDE_T), /not a PostToolBatch/)
  assert.notEqual(gaugeSkip(F.SS_CLEAR), null)
})

// E10H-R3-B4: the background work is read from the process tree, never the rollout. PROC_BYPASS and PROC_WS are the
// probe P-PROC listings, one per Stop, in each posture; `procs` hands one to codexObservations as the hook does.
const procs = (cap) => ({ listing: cap.listing, codex: codexAncestor(cap.listing, cap.self) })
const NOBG = procs(F.PROC_BYPASS.TTY_GONE), LIVE = procs(F.PROC_BYPASS.TTY)
const obs = (t, st = 'done', p = NOBG) => codexObservations(text(t), st, p)
const CAPS = [['BYPASS', F.PROC_BYPASS], ['WS', F.PROC_WS]].flatMap(([post, caps]) => Object.entries(caps).map(([k, c]) => [`${post}.${k}`, c]))
// 1f, 1f2 and 3p loop over CAPS, so each first checks it holds the 14 captures by name and each name carries its own
// capture object: a capture dropped from either posture, or one posture's capture under the other's name, fails rather
// than passing on other inputs.
const capRows = () => {
  assert.deepStrictEqual(CAPS.map(([k]) => k), ['BYPASS.IDLE', 'BYPASS.TTY', 'BYPASS.TTY_GONE', 'BYPASS.PROC', 'BYPASS.PROC_GONE', 'BYPASS.CELL', 'BYPASS.CELL_GONE',
    'WS.IDLE', 'WS.TTY', 'WS.TTY_GONE', 'WS.PROC', 'WS.PROC_GONE', 'WS.CELL', 'WS.CELL_GONE'])
  const want = [F.PROC_BYPASS.IDLE, F.PROC_BYPASS.TTY, F.PROC_BYPASS.TTY_GONE, F.PROC_BYPASS.PROC, F.PROC_BYPASS.PROC_GONE, F.PROC_BYPASS.CELL, F.PROC_BYPASS.CELL_GONE,
    F.PROC_WS.IDLE, F.PROC_WS.TTY, F.PROC_WS.TTY_GONE, F.PROC_WS.PROC, F.PROC_WS.PROC_GONE, F.PROC_WS.CELL, F.PROC_WS.CELL_GONE]
  CAPS.forEach(([k, c], i) => assert.equal(c, want[i], `${k} is not its own capture object`))
  return CAPS
}
const bgOf = (c) => codexBackground(c.listing, codexAncestor(c.listing, c.self))
test('1f codexBackground on the 14 P-PROC captures of both postures: running exactly on those named TTY, PROC or CELL, unknown null on each', () => {
  for (const [k, c] of capRows()) {
    assert.equal(bgOf(c).running, /\.(TTY|PROC|CELL)$/.test(k), k)
    assert.equal(bgOf(c).unknown, null, k)
  }
})

// Derived from the workspace-write capture: a process under the sandbox's inner codex-linux-sandbox (whose exe is the
// codex binary) looks up its Codex, which is the one above the sandbox.
const wsT = F.PROC_WS.TTY, inner = wsT.listing.procs.find((p) => p.argv0 === 'codex-linux-sandbox')
const underSandbox = { procs: [...wsT.listing.procs, { pid: 1e9, ppid: inner.pid, state: 'R', start: null, argv0: 'node', session: '' }] }
test('1f2 codexAncestor: on each of the 14 captures a process whose argv0 ends /vendor/x86_64-unknown-linux-musl/bin/codex; a node under WS.TTY\'s codex-linux-sandbox gets the hook\'s Codex pid; node under /sbin/init and pid 999999999 get null', () => {
  for (const [k, c] of capRows()) {
    assert.match(c.listing.procs.find((p) => p.pid === codexAncestor(c.listing, c.self)?.pid)?.argv0 ?? '', /\/vendor\/x86_64-unknown-linux-musl\/bin\/codex$/, k)
  }
  assert.equal(codexAncestor(underSandbox, 1e9)?.pid, codexAncestor(wsT.listing, wsT.self).pid)
  assert.equal(codexAncestor({ procs: [{ pid: 5, ppid: 1, argv0: 'node' }, { pid: 1, ppid: 0, argv0: '/sbin/init' }] }, 5), null)
  assert.equal(codexAncestor(F.PROC_BYPASS.TTY.listing, 999999999), null)
})

// The B5 run 1 capture (CELL_RUNNING, then CELL_DONE: its cell reports running and no output of it ever ends it, P3-B1)
// and every other real rollout read beside the listing of work running, then of work gone: the rollout says nothing.
const ROLLOUTS = { B5_RUN1: [F.CELL_RUNNING, F.CELL_DONE], BG_RUNNING: F.BG_RUNNING, POLLED_CELL: F.POLLED_CELL, MULTI_CELL: F.MULTI_CELL, ESC_ABORTED: F.ESC_ABORTED,
  RACE_EXITED: F.RACE_EXITED, TUI_TURN: F.TUI_TURN, N11: [...F.TUI_TURN.slice(0, -1), F.N11_OUTPUT[0], F.TUI_TURN.at(-1)],
  // Derived, the round 3 red team's two shapes: R3-B1, a progress output on the cell's own call after "Script running";
  // R3-B2, a command result printed inside an array, `text(await Promise.all([...]))`, on TUI_TURN's exec output.
  R3_B1: [...F.CELL_RUNNING.slice(0, -1), F.CELL_RUNNING.find((l) => /cell ID 6/.test(l)).replace(/Script running with cell ID 6[^"]*/, 'progress 1 of 12'), F.CELL_RUNNING.at(-1)],
  R3_B2: F.TUI_TURN.map((l) => (JSON.parse(l).payload?.type === 'custom_tool_call_output' ? JSON.stringify({ ...JSON.parse(l), payload: { ...JSON.parse(l).payload, output: [{ type: 'input_text', text: 'Script completed' }, { type: 'input_text', text: '[{"chunk_id":"a1","wall_time_seconds":1.0,"session_id":4242,"original_token_count":0,"output":""}]' }] } }) : l)) }
test('1f3 codexObservations on the ten ROLLOUTS rows: backgroundRunning true beside BYPASS.TTY and false beside BYPASS.TTY_GONE; B5_RUN1 idle beside TTY_GONE and not idle beside TTY', () => {
  assert.deepEqual(Object.keys(ROLLOUTS), ['B5_RUN1', 'BG_RUNNING', 'POLLED_CELL', 'MULTI_CELL', 'ESC_ABORTED', 'RACE_EXITED', 'TUI_TURN', 'N11', 'R3_B1', 'R3_B2'])
  // Each row that is a capture, or a pair of them, is that capture object, so a capture under another row's name trips.
  for (const k of ['BG_RUNNING', 'POLLED_CELL', 'MULTI_CELL', 'ESC_ABORTED', 'RACE_EXITED', 'TUI_TURN']) assert.equal(ROLLOUTS[k], F[k], k)
  assert.equal(ROLLOUTS.B5_RUN1[0], F.CELL_RUNNING)
  assert.equal(ROLLOUTS.B5_RUN1[1], F.CELL_DONE)
  for (const [k, r] of rows(ROLLOUTS)) {
    assert.equal(obs(r, 'done', LIVE).backgroundRunning, true, k)
    assert.equal(obs(r, 'done', NOBG).backgroundRunning, false, k)
  }
  assert.equal(obs(ROLLOUTS.B5_RUN1, 'done', NOBG).idle, true)
  assert.equal(obs(ROLLOUTS.B5_RUN1, 'done', LIVE).idle, false)
})

// Derived from the captures: the listing with the Codex process's start time set, then another start (the pid reused);
// a zombie of the loop; the loop's environment unreadable, alone and beside a readable one; a detached copy of the loop
// reparented to pid 1.
const L = F.PROC_BYPASS.TTY.listing, C = codexAncestor(L, F.PROC_BYPASS.TTY.self), loop = codexBackground(L, C).pids
const edit = (lst, f) => ({ procs: lst.procs.map((p) => f(p) ?? p) })
const started = edit(L, (p) => (p.pid === C.pid ? { ...p, start: 777 } : null))
const zombie = edit(L, (p) => (loop.includes(p.pid) ? { ...p, state: 'Z' } : null))
const blind = edit(L, (p) => (loop.includes(p.pid) ? { ...p, session: null } : null))
const halfBlind = edit(L, (p) => (p.pid === loop[1] ? { ...p, session: null } : null))
const detached = edit(L, (p) => (loop.includes(p.pid) ? { ...p, ppid: 1 } : null))
test('1f7 codexBackground on BYPASS.TTY: no listing, an error listing, no Codex and a gone pid each unknown with its reason; start 777 running, start 778 gone; no listing, an error listing and no Codex running; the loop as zombies not running; the loop unreadable unknown and running; one of it unreadable unknown null and running; the loop under pid 1 not running; codexObservations of TUI_TURN with no listing unknown and not idle, beside TTY_GONE unknown null', () => {
  assert.equal(codexBackground(undefined, C).unknown, 'no process listing')
  assert.equal(codexBackground({ error: '/proc could not be read (ENOENT)' }, C).unknown, '/proc could not be read (ENOENT)')
  assert.equal(codexBackground(L, null).unknown, 'no Codex process above the hook')
  assert.equal(codexBackground(L, { pid: 999999999, start: null }).unknown, 'the Codex process is gone')
  assert.equal(codexBackground(started, { ...C, start: 777 }).running, true)
  assert.equal(codexBackground(started, { ...C, start: 778 }).unknown, 'the Codex process is gone')
  for (const l of [undefined, { error: 'x' }]) assert.equal(codexBackground(l, C).running, true, JSON.stringify(l))
  assert.equal(codexBackground(L, null).running, true)
  assert.equal(codexBackground(zombie, C).running, false)
  assert.match(codexBackground(blind, C).unknown, /could not be read$/)
  assert.equal(codexBackground(blind, C).running, true)
  assert.equal(codexBackground(halfBlind, C).unknown, null)
  assert.equal(codexBackground(halfBlind, C).running, true)
  assert.equal(codexBackground(detached, C).running, false)
  assert.equal(codexObservations(text(F.TUI_TURN), 'done').backgroundUnknown, 'no process listing')
  assert.equal(codexObservations(text(F.TUI_TURN), 'done').idle, false)
  assert.equal(obs(F.TUI_TURN).backgroundUnknown, null)
})

// Standards R4-N2. Derived: P-PROC's bypass listings with an inherited CODEX_SESSION_ID ('outer') on everything Codex
// did not start a command in: the hook, codex-code-mode-host and Codex itself, as a Codex launched with the variable
// set passes it on. The commands keep the session's own id.
const ISID = '01a0ea6f-1c15-7372-a6fa-ded272b978f2'
const inherit = (c) => ({ procs: c.listing.procs.map((p) => (p.session === ISID ? p : p.pid === c.self || /codex(-code-mode-host)?$/.test(p.argv0) ? { ...p, session: 'outer' } : p)) })
const inhBg = (c, own) => codexBackground(inherit(c), codexAncestor(inherit(c), c.self), own)
test('1f8 codexBackground, inherited outer and session ISID, on the BYPASS listings with the hook, codex-code-mode-host and Codex set to outer: IDLE and TTY_GONE not running, TTY the pids carrying ISID; inherited equal to ISID on TTY unedited two pids; the edit leaves three processes on outer', () => {
  assert.equal(inhBg(F.PROC_BYPASS.IDLE, { inherited: 'outer', session: ISID }).running, false)
  assert.equal(inhBg(F.PROC_BYPASS.TTY_GONE, { inherited: 'outer', session: ISID }).running, false)
  assert.equal(JSON.stringify(inhBg(F.PROC_BYPASS.TTY, { inherited: 'outer', session: ISID }).pids), JSON.stringify(F.PROC_BYPASS.TTY.listing.procs.filter((p) => p.session === ISID).map((p) => p.pid)))
  assert.equal(codexBackground(F.PROC_BYPASS.TTY.listing, codexAncestor(F.PROC_BYPASS.TTY.listing, F.PROC_BYPASS.TTY.self), { inherited: ISID, session: ISID }).pids.length, 2)
  assert.equal(inherit(F.PROC_BYPASS.TTY).procs.filter((p) => p.session === 'outer').length, 3)
})

test('1f4 codexObservations on API_ERROR with herdr idle: apiError internal_server_error, idle false', () => {
  assert.equal(obs(F.API_ERROR, 'idle').apiError, 'internal_server_error')
  assert.equal(obs(F.API_ERROR, 'idle').idle, false)
})

// Derived: TUI_TURN with its task_complete's last_agent_message ending in the ready line (its other lines unchanged),
// and TUI_TURN cut before its end.
const readyTurn = F.TUI_TURN.map((l) => l.replace('"last_agent_message":"alpha"', '"last_agent_message":"handed off\\nauto-cycle: ready"'))
test('1f5 codexObservations idle: TUI_TURN with herdr done, idle or null true; with working or blocked false; readyTurn and TUI_TURN\'s first 12 lines false', () => {
  assert.equal(obs(F.TUI_TURN, 'done').idle, true)
  assert.equal(obs(F.TUI_TURN, 'idle').idle, true)
  assert.equal(obs(F.TUI_TURN, null).idle, true)
  assert.equal(obs(F.TUI_TURN, 'working').idle, false)
  assert.equal(obs(F.TUI_TURN, 'blocked').idle, false)
  assert.equal(obs(readyTurn).idle, false)
  assert.equal(obs(F.TUI_TURN.slice(0, 12)).idle, false)
})

const W = { poll: 10, idle: 100, max: 10000, stall: 120000 }
const ws = (o) => watchStep({ active: true, turn: { ended: true, newTurn: false }, obs: { backgroundRunning: false, apiError: null, idle: false }, held: false, liveWork: null, session: 's1', paneSession: null, idleFor: 0, age: 0, times: W, ...o })
test('1g watchedTurn: TUI_TURN from line 3 ended with no new turn; its lines 3 to 9 not ended; from line 3 then TUI_COMPACT a new turn', () => {
  assert.equal(watchedTurn(text(F.TUI_TURN.slice(3))).ended, true)
  assert.equal(watchedTurn(text(F.TUI_TURN.slice(3))).newTurn, false)
  assert.equal(watchedTurn(text(F.TUI_TURN.slice(3, 10))).ended, false)
  assert.equal(watchedTurn(text(F.TUI_TURN.slice(3), F.TUI_COMPACT)).newTurn, true)
})

test('1g2 watchStep: inactive, a new turn and age 20000 on an unfinished turn exit; an unfinished turn waits; an API error stopFailure; held stop, held with work running wait; idle for 150 idle, for 50 wait; WATCH_TIMES.idle 60000; ready exit, ready and held stop, ready with work running wait', () => {
  assert.equal(ws({ active: false }).act, 'exit')
  assert.equal(ws({ turn: { ended: true, newTurn: true } }).act, 'exit')
  assert.equal(ws({ turn: { ended: false, newTurn: false } }).act, 'wait')
  assert.equal(ws({ obs: { apiError: 'internal_server_error' } }).act, 'stopFailure')
  assert.equal(ws({ held: true }).act, 'stop')
  assert.equal(ws({ held: true, obs: { backgroundRunning: true } }).act, 'wait')
  assert.equal(ws({ obs: { idle: true }, idleFor: 150 }).act, 'idle')
  assert.equal(ws({ obs: { idle: true }, idleFor: 50 }).act, 'wait')
  assert.equal(ws({ age: 20000, turn: { ended: false } }).act, 'exit')
  assert.equal(WATCH_TIMES.idle, 60000)
  assert.equal(ws({ ready: true }).act, 'exit')
  assert.equal(ws({ ready: true, held: true }).act, 'stop')
  assert.equal(ws({ ready: true, obs: { backgroundRunning: true } }).act, 'wait')
})

test('1g4 watchStep held with a live gate waits, with and without the ready line; held on the ready line with no live work stops', () => {
  assert.equal(ws({ ready: true, held: true, liveWork: 'gate dctr-gate-1 is live' }).act, 'wait')
  assert.equal(ws({ held: true, liveWork: 'gate dctr-gate-1 is live' }).act, 'wait')
  assert.equal(ws({ ready: true, held: true, liveWork: null }).act, 'stop')
})

test('1g5 watchStep with pane session s2 exits when idle past the grace and when held; with s1 idle past the grace idle; with none read and held stop', () => {
  assert.equal(ws({ paneSession: 's2', obs: { idle: true }, idleFor: 150 }).act, 'exit')
  assert.equal(ws({ paneSession: 's2', held: true }).act, 'exit')
  assert.equal(ws({ paneSession: 's1', obs: { idle: true }, idleFor: 150 }).act, 'idle')
  assert.equal(ws({ paneSession: null, held: true }).act, 'stop')
})

test('1g6 watchStep, background unknown: held for 50 waits, held for 150 unknown, held and ready for 150 unknown; held with a live gate, known work running, and not held each wait; held with nothing running stops', () => {
  assert.equal(ws({ held: true, obs: { backgroundRunning: true, backgroundUnknown: 'no Codex process above the hook' }, unknownFor: 50 }).act, 'wait')
  assert.equal(ws({ held: true, obs: { backgroundRunning: true, backgroundUnknown: 'no Codex process above the hook' }, unknownFor: 150 }).act, 'unknown')
  assert.equal(ws({ held: true, ready: true, obs: { backgroundRunning: true, backgroundUnknown: 'x' }, unknownFor: 150 }).act, 'unknown')
  assert.equal(ws({ held: true, liveWork: 'gate dctr-gate-1 is live', obs: { backgroundRunning: true, backgroundUnknown: 'x' }, unknownFor: 150 }).act, 'wait')
  assert.equal(ws({ held: true, obs: { backgroundRunning: true, backgroundUnknown: null }, unknownFor: 150 }).act, 'wait')
  assert.equal(ws({ held: false, obs: { backgroundRunning: true, backgroundUnknown: 'x' }, unknownFor: 150 }).act, 'wait')
  assert.equal(ws({ held: true, obs: { backgroundRunning: false, backgroundUnknown: null }, unknownFor: 150 }).act, 'stop')
})

test('1g7 notifyDecision: background_unknown on codex names its why; idle_prompt with an empty last Stop says session idle; other is null', () => {
  assert.equal(notifyDecision('background_unknown', { why: 'the Codex process is gone', host: 'codex' }), 'could not tell whether background work is still running: the Codex process is gone')
  assert.equal(notifyDecision('idle_prompt', { lastStop: { backgroundEmpty: true, cronsEmpty: true, ready: false } }), 'session idle, waiting for you')
  assert.equal(notifyDecision('other', {}), null)
})

const unfinished = { turn: { ended: false, newTurn: false } }
const STALL_MS = 15 * 60 * 1000
const STALL_REASON = 'Codex API error: turn stalled, no rollout write for 120 s with the turn unfinished'
test('1g8 watchStep: an unfinished turn stalled 120000 is stall, its error a Codex API error pause in notifyDecision; stalled 119990 or not at all waits; an ended turn stalled 500000 is not stall and idle past the grace is idle; stalled 500000 at age 20000 exits; WATCH_TIMES.stall 15 minutes', () => {
  assert.equal(ws({ ...unfinished, stalledFor: 120000 }).act, 'stall')
  assert.equal(notifyDecision('StopFailure', { error: ws({ ...unfinished, stalledFor: 120000 }).error, host: 'codex' }), STALL_REASON)
  assert.equal(ws({ ...unfinished, stalledFor: 119990 }).act, 'wait')
  assert.equal(ws({ ...unfinished }).act, 'wait')
  assert.notEqual(ws({ stalledFor: 500000 }).act, 'stall')
  assert.equal(ws({ obs: { idle: true }, idleFor: 150, stalledFor: 500000 }).act, 'idle')
  assert.equal(ws({ ...unfinished, stalledFor: 500000, age: 20000 }).act, 'exit')
  assert.equal(WATCH_TIMES.stall, STALL_MS)
})

test('1h pauseReason, pauseCode, samePause and notifyDecision: R9 and R12 read Codex on codex and Claude otherwise, each wording coded the same; a Codex and a Claude API error are the same pause', () => {
  assert.equal(pauseReason('R9', 'internal_server_error', 'codex'), 'Codex API error: internal_server_error')
  assert.equal(pauseReason('R9', 'x'), 'Claude API error: x')
  assert.equal(pauseCode('Codex API error: y'), 'R9')
  assert.equal(pauseCode('Claude API error: y'), 'R9')
  assert.equal(samePause('Codex API error: a', 'Claude API error: b'), true)
  assert.equal(pauseReason('R12', undefined, 'codex'), 'could not cycle: this pane now runs a different Codex session')
  assert.equal(pauseReason('R12'), 'could not cycle: this pane now runs a different Claude session')
  assert.equal(pauseCode(pauseReason('R12', undefined, 'codex')), 'R12')
  assert.equal(pauseCode(pauseReason('R12')), 'R12')
  assert.equal(notifyDecision('StopFailure', { error: 'internal_server_error', host: 'codex' }), 'Codex API error: internal_server_error')
  assert.equal(notifyDecision('StopFailure', { error: 'rate_limit' }), 'Claude API error: rate_limit')
})

test('1h2 cycleDecision with pane session other: on codex the reason names a different Codex session, with no host a different Claude session', () => {
  const cd = (host) => cycleDecision({ sessionId: 's', warned: true, ready: true, handoffLanded: true, paneSession: 'other', host })
  assert.equal(cd('codex').reason, 'could not cycle: this pane now runs a different Codex session')
  assert.equal(cd(undefined).reason, 'could not cycle: this pane now runs a different Claude session')
})

// E10H-R4-B2: every pause the Codex paths write names, in its action, the remedy that clears it. A paused line after
// the session's warned line refuses every later Stop of that session (pausedAfterWarned) until a /clear and a typed
// resume start a new one, so there its action must name those; before the warned line the session's next turn goes
// on. The Codex kinds: the unknown background work, and every D2 reason Codex words differently (R9 and R12 today).
const codexWorded = Object.keys(PAUSES).filter((c) => PAUSES[c].reason('x', 'codex') !== PAUSES[c].reason('x'))
const codexKinds = [unknownBackgroundReason('the Codex process is gone'), unknownBackgroundReason('the environment of process 4242 could not be read'),
  ...codexWorded.map((c) => pauseReason(c, 'internal_server_error', 'codex'))]
const recOf = (...ls) => parseRecord(['# r', '- State: Open', '- auto-cycle: on cap 10 tier 10000', ...ls, ''].join('\n')).entries
const actionAfter = (r) => { const es = recOf('- auto-cycle: warned s1 10000', `- auto-cycle paused: ${r}`); return { held: pausedAfterWarned(es, 's1'), action: pauseActionAt(es.at(-1), es) } }
const actionBefore = (r) => { const es = recOf(`- auto-cycle paused: ${r}`); return { held: pausedAfterWarned(es, 's1'), action: pauseActionAt(es.at(-1), es) } }
test('1h3 pause actions: the reasons Codex words differently are R9 and R12; after the warned line the two unknown background kinds and Codex R9 and R12 hold and name /clear and type resume, the first naming the pane first; Codex R9 before the warned line, and Claude R9 after it, retry in the pane; Claude R12 after it checks the pane', () => {
  assert.equal(codexWorded.join(), 'R9,R12')
  // The loop below reads codexKinds, so its four rows are checked whole first: a row dropped fails rather than passing on fewer.
  assert.deepStrictEqual(codexKinds, [
    'could not tell whether background work is still running: the Codex process is gone',
    'could not tell whether background work is still running: the environment of process 4242 could not be read',
    'Codex API error: internal_server_error',
    'could not cycle: this pane now runs a different Codex session',
  ])
  for (const r of codexKinds) {
    const a = actionAfter(r)
    assert.equal(a.held, true, r)
    assert.ok(a.action.includes('/clear and type resume'), `${r}: ${a.action}`)
  }
  assert.equal(actionAfter(codexKinds[0]).action, 'check the pane for work still running, then /clear and type resume by hand')
  assert.equal(actionBefore(pauseReason('R9', 'internal_server_error', 'codex')).action, 'retry in the pane')
  assert.equal(actionAfter(pauseReason('R9', 'x')).action, 'retry in the pane')
  assert.equal(actionAfter(pauseReason('R12')).action, 'check the pane')
})

// Derived: TUI_TURN's prompt line with its text replaced by the resume line, as the typer's send records it.
const resumeLine = F.TUI_TURN[2].replace("Run the shell command 'echo tui-one', then reply with the word alpha.", CODEX_RESUME_LINE)
const resumeUser = transcriptEntries(text(resumeLine), 'codex').entries[0]
test('1i CODEX_RESUME_LINE is the $doctrine:doctrine-resume mention with the not-a-ruling argument; read off a rollout it is meta and userTyped false; TUI_TURN\'s meta user and first assistant entry false, its prompt true; RESUME_LINE starts /doctrine:', () => {
  assert.equal(CODEX_RESUME_LINE, '$doctrine:doctrine-resume (typed by doctrine auto-cycle, not a ruling)')
  assert.equal(resumeUser?.isMeta, true)
  assert.equal(userTyped(resumeUser), false)
  assert.equal(userTyped(users[0]), false)
  assert.equal(userTyped(users[1]), true)
  assert.equal(userTyped(assts[0]), false)
  assert.equal(RESUME_LINE.startsWith('/doctrine:'), true)
})

const T = { poll: 20, idle: 150, restore: 400, session: 400, firstTurn: 300 }
const idle = { status: 'done', focused: false, session: 'old' }
const NEW = { session: 'new', transcript: '/n.jsonl' }
const base = { host: 'codex', stage: 'clear', active: true, pausedSinceClaim: false, pane: idle, oldSession: 'old', grew: false, restore: null, waited: 0, notIdle: 0, sessionWait: 0, resumes: 0, firstTurn: false, composer: true, aborted: false, times: T }
const ts = (o) => typerStep({ ...base, ...o })
test('1j Codex typerStep at clear: idle, unfocused and nothing new clears with no cycle flag; focused waits; grown is R16', () => {
  assert.equal(ts({}).act, 'clear')
  assert.equal(ts({ pane: { ...idle, focused: true } }).act, 'wait')
  assert.equal(ts({ grew: true }).code, 'R16')
  assert.ok(!ts({}).cycle)
})

test('1j2 Codex typerStep at resume: waited 0 waits; waited 20 resumes with no cycle flag; waited 5000 resumes', () => {
  assert.equal(ts({ stage: 'resume', waited: 0 }).act, 'wait')
  assert.equal(ts({ stage: 'resume', waited: 20 }).act, 'resume')
  assert.ok(!ts({ stage: 'resume', waited: 20 }).cycle)
  assert.equal(ts({ stage: 'resume', waited: 5000 }).act, 'resume')
})

test('1j3 Codex typerStep at resume, waited 20: composer null pauses could not read the pane; a draft R16; focused waits; working for 100 waits, for 200 stayed busy; waited 0, 20, 500 and 5000 never R18', () => {
  assert.equal(ts({ stage: 'resume', waited: 20, composer: null }).reason, 'could not type into the pane: herdr could not read the pane')
  assert.equal(ts({ stage: 'resume', waited: 20, composer: false }).code, 'R16')
  assert.equal(ts({ stage: 'resume', waited: 20, pane: { ...idle, focused: true } }).act, 'wait')
  assert.equal(ts({ stage: 'resume', waited: 20, pane: { ...idle, status: 'working' }, notIdle: 100 }).act, 'wait')
  assert.equal(ts({ stage: 'resume', waited: 20, pane: { ...idle, status: 'working' }, notIdle: 200 }).reason, 'could not type into the pane: the session stayed busy')
  for (const waited of [0, 20, 500, 5000]) assert.notEqual(ts({ stage: 'resume', waited }).code, 'R18', String(waited))
})

test('1j8 Codex typerStep at confirm, waited 20: gated old is R18 naming session old with no cycle flag; gated new on a new pane is R14; no gated waits', () => {
  assert.equal(ts({ stage: 'confirm', resumes: 1, gated: 'old', waited: 20 }).code, 'R18')
  assert.equal(ts({ stage: 'confirm', resumes: 1, gated: 'old', waited: 20 }).reason, '/clear did not take: session old still running')
  assert.ok(!ts({ stage: 'confirm', resumes: 1, gated: 'old', waited: 20 }).cycle)
  assert.equal(ts({ stage: 'confirm', resumes: 1, gated: 'new', waited: 20, pane: { ...idle, session: 'new' } }).code, 'R14')
  assert.equal(ts({ stage: 'confirm', resumes: 1, gated: null, waited: 20 }).act, 'wait')
})

test('1j9 Codex typerStep at resume on a new pane session: with the restore file, session wait 0 waits; then typed R16, typed unread waits, nothing typed resumes, a draft R16; with no restore file, waited 100 waits and 500 R14', () => {
  assert.equal(ts({ stage: 'resume', waited: 20, restore: NEW, pane: { ...idle, session: 'new' }, sessionWait: 0, typedNew: false }).act, 'wait')
  assert.equal(ts({ stage: 'resume', waited: 20, restore: NEW, pane: { ...idle, session: 'new' }, sessionWait: 20, typedNew: true }).code, 'R16')
  assert.equal(ts({ stage: 'resume', waited: 20, restore: NEW, pane: { ...idle, session: 'new' }, sessionWait: 20, typedNew: null }).act, 'wait')
  assert.equal(ts({ stage: 'resume', waited: 20, restore: NEW, pane: { ...idle, session: 'new' }, sessionWait: 20, typedNew: false }).act, 'resume')
  assert.equal(ts({ stage: 'resume', waited: 20, restore: NEW, pane: { ...idle, session: 'new' }, sessionWait: 20, typedNew: false, composer: false }).code, 'R16')
  assert.equal(ts({ stage: 'resume', waited: 100, pane: { ...idle, session: 'new' } }).act, 'wait')
  assert.equal(ts({ stage: 'resume', waited: 500, pane: { ...idle, session: 'new' } }).code, 'R14')
})

test('1j4 Codex typerStep at confirm: cycled with no restore file waits at 100 and is R14 at 500; with the restore file on the old pane session waits at 100, at 500 did not report the new session, unread at 500 could not read the pane; a third session R16', () => {
  assert.equal(ts({ stage: 'confirm', resumes: 1, cycled: true, waited: 100 }).act, 'wait')
  assert.equal(ts({ stage: 'confirm', resumes: 1, cycled: true, waited: 500 }).code, 'R14')
  assert.equal(ts({ stage: 'confirm', resumes: 1, restore: NEW, sessionWait: 100 }).act, 'wait')
  assert.equal(ts({ stage: 'confirm', resumes: 1, restore: NEW, sessionWait: 500 }).reason, 'could not type into the pane: herdr did not report the new session within 30 s')
  assert.equal(ts({ stage: 'confirm', resumes: 1, restore: NEW, sessionWait: 500, pane: { ...idle, session: null } }).reason, 'could not type into the pane: herdr could not read the pane')
  assert.equal(ts({ stage: 'confirm', resumes: 1, restore: NEW, pane: { ...idle, session: 'third' } }).code, 'R16')
})

const NP = { ...idle, session: 'new' }
test('1j5 Codex typerStep confirming the new session: typed R16; a first turn confirms; waited 100 waits; waited 400 resumes after one resume and is R15 after two', () => {
  assert.equal(ts({ stage: 'confirm', resumes: 1, restore: NEW, pane: NP, typedNew: true }).code, 'R16')
  assert.equal(ts({ stage: 'confirm', resumes: 1, restore: NEW, pane: NP, firstTurn: true, typedNew: false }).act, 'confirm')
  assert.equal(ts({ stage: 'confirm', resumes: 1, restore: NEW, pane: NP, waited: 100, typedNew: false }).act, 'wait')
  assert.equal(ts({ stage: 'confirm', resumes: 1, restore: NEW, pane: NP, waited: 400, typedNew: false }).act, 'resume')
  assert.equal(ts({ stage: 'confirm', resumes: 2, restore: NEW, pane: NP, waited: 400, typedNew: false }).code, 'R15')
})

// ---------------------------------------------------------------- clause 1, gate round 1 repair: real rollouts from ~/.codex/sessions

// E10H-B7: Codex labels each user message's items; the AGENTS.md block and the environment context are injected, typed
// text is user.text, whatever the text starts with.
const am = transcriptEntries(text(F.AGENTS_MD_TURN), 'codex').entries.filter((e) => e.type === 'user')
const tk = transcriptEntries(text(F.TASK_TYPED), 'codex').entries[0]
test('1k transcriptEntries(codex) and userTyped: AGENTS_MD_TURN has two user entries, the AGENTS.md block meta and not typed, the prompt not meta and typed; TASK_TYPED\'s first entry not meta and typed', () => {
  assert.equal(am.length, 2)
  assert.equal(am[0].isMeta, true)
  assert.equal(userTyped(am[0]), false)
  assert.equal(am[1].isMeta, false)
  assert.equal(userTyped(am[1]), true)
  assert.equal(tk?.isMeta, false)
  assert.equal(userTyped(tk), true)
})

test('2i codexObservations on AGENTS_MD_TURN beside TTY_GONE: backgroundRunning false, idle with herdr done', () => {
  assert.equal(obs(F.AGENTS_MD_TURN).backgroundRunning, false)
  assert.equal(obs(F.AGENTS_MD_TURN, 'done').idle, true)
})

// E10H-R4-B1: every Codex send (the /clear, the first resume and the retry) checks the same guards: focus, ready, an
// empty composer read from the pane, and, once the resume is sent, no turn_aborted or typed turn in the new chat.
// Derived pane texts: PANE_0160_BEFORE with a draft in its composer; PANE_0160_CLEARED after the resume line was
// submitted and interrupted (INTERRUPTED_LINE, B6's pane), above a composer holding `c`.
const DRAFT_BEFORE = F.PANE_0160_BEFORE.replace('› Ask Codex to do anything', '› my own draft')
const RETRY_PANE = (c) => F.PANE_0160_CLEARED.replace('› Ask Codex to do anything', `› ${CODEX_RESUME_LINE}\n\n\n${F.INTERRUPTED_LINE}\n\n\n› ${c}`)
const abortedNew = transcriptEntries(text(F.RESUME_ABORTED), 'codex')
const RETRY = { stage: 'confirm', resumes: 1, restore: NEW, pane: NP, typedNew: false }
test('1j6 codexAborted RESUME_ABORTED true, TUI_TURN false, null null; RESUME_ABORTED holds no typed and no assistant entry; Codex typerStep confirming an aborted resume at waited 100 and 400 is R16 with and without a draft; an aborted resume with a first turn confirms', () => {
  assert.equal(codexAborted(text(F.RESUME_ABORTED)), true)
  assert.equal(codexAborted(text(F.TUI_TURN)), false)
  assert.equal(codexAborted(null), null)
  assert.equal(abortedNew.entries.some(userTyped), false)
  assert.equal(abortedNew.entries.some((e) => e.type === 'assistant'), false)
  for (const waited of [100, 400]) {
    assert.equal(ts({ ...RETRY, waited, aborted: true, composer: false }).code, 'R16', String(waited))
    assert.equal(ts({ ...RETRY, waited, aborted: true }).code, 'R16', String(waited))
  }
  assert.equal(ts({ ...RETRY, aborted: true, firstTurn: true }).act, 'confirm')
})

test('1j7 Codex typerStep: the retry at waited 400 on a draft R16, unread could not read the pane, empty resumes; the clear on a draft R16, unread could not read the pane, empty clears; the retry on a focused draft R16; the clear on a focused draft waits', () => {
  assert.equal(ts({ ...RETRY, waited: 400, composer: false }).code, 'R16')
  assert.equal(ts({ ...RETRY, waited: 400, composer: null }).reason, 'could not type into the pane: herdr could not read the pane')
  assert.equal(ts({ ...RETRY, waited: 400 }).act, 'resume')
  assert.equal(ts({ composer: false }).code, 'R16')
  assert.equal(ts({ composer: null }).reason, 'could not type into the pane: herdr could not read the pane')
  assert.equal(ts({}).act, 'clear')
  assert.equal(ts({ ...RETRY, waited: 400, composer: false, pane: { ...NP, focused: true } }).code, 'R16')
  assert.equal(ts({ composer: false, pane: { ...idle, focused: true } }).act, 'wait')
})

// The pane texts old clauses 1n3 and 1n4 ran composerIdle on, which 3q and 3s prove: a prompt answered above the
// placeholder, and the new chat's splash CONSTRUCTED from PANE_0160_CLEARED cut above its composer line, since the live
// captures after a /clear caught the pane blank or fully drawn and never the splash without its composer.
const SUBMITTED = F.PANE_0160_CLEARED.replace('› Ask Codex to do anything', '› hello there\n\n• Hi.\n\n› Ask Codex to do anything')
const SPLASH_0160 = F.PANE_0160_CLEARED.slice(0, F.PANE_0160_CLEARED.indexOf('› Ask Codex to do anything'))
// ---------------------------------------------------------------- clause 2: known-good captures stay quiet

test('2a codexObservations beside TTY_GONE: TUI_TURN and RUN3 no background work, TUI_TURN and TUI_TURN then TUI_COMPACT apiError null', () => {
  assert.equal(obs(F.TUI_TURN).backgroundRunning, false)
  assert.equal(obs(F.TUI_TURN).apiError, null)
  assert.equal(obs(F.RUN3).backgroundRunning, false)
  assert.equal(obs([F.TUI_TURN, F.TUI_COMPACT]).apiError, null)
})

test('2b transcriptEntries with no host on TUI_TURN gives one raw entry per line, the first an event_msg; userTyped on a Claude user message holding the Codex resume line is true', () => {
  assert.equal(transcriptEntries(text(F.TUI_TURN)).entries.length, F.TUI_TURN.length)
  assert.equal(transcriptEntries(text(F.TUI_TURN)).entries[0].type, 'event_msg')
  assert.equal(userTyped({ type: 'user', message: { content: CODEX_RESUME_LINE } }), true)
})

test('2c typerStep with no host at resume, waited 100 and no restore file: waiting for the restore file', () => {
  assert.equal(typerStep({ ...base, host: undefined, stage: 'resume', waited: 100 }).reason, 'waiting for the restore file')
})

// ---------------------------------------------------------------- clause 3: the fixtures carry the defect, no function under test called

test('3b CELL_RUNNING has a "Script running with cell ID 6" output and no CommandExecution from it on; CELL_DONE\'s first line has its turn_id (read as data)', () => {
  assert.equal(F.CELL_RUNNING.some((l) => /Script running with cell ID 6/.test(l)), true)
  assert.equal(F.CELL_RUNNING.slice(F.CELL_RUNNING.findIndex((l) => /cell ID 6/.test(l))).some((l) => /"CommandExecution"/.test(l)), false)
  assert.equal(J(F.CELL_DONE[0]).payload.turn_id, J(F.CELL_RUNNING.find((l) => /cell ID 6/.test(l))).payload.internal_chat_message_metadata_passthrough.turn_id)
})

test('3c API_ERROR ends in a task_complete with error internal_server_error and last_agent_message null, and holds the user prompt "Reply with the single word: again." (read as data)', () => {
  assert.equal(J(F.API_ERROR.at(-1)).payload.type, 'task_complete')
  assert.equal(J(F.API_ERROR.at(-1)).payload.error.codex_error_info, 'internal_server_error')
  assert.equal(J(F.API_ERROR.at(-1)).payload.last_agent_message, null)
  assert.equal(F.API_ERROR.some((l) => l.includes('"role":"user"') && l.includes('Reply with the single word: again.')), true)
})

const tc = F.TUI_TURN.filter((l) => J(l).payload?.type === 'token_count').map((l) => J(l).payload.info)
test('3e TUI_TURN\'s last token_count is input 17503 of 258400; TUI_COMPACT\'s is input 0; RUN3 holds a token_count, none before its first marker (read as data)', () => {
  assert.equal(tc.at(-1).last_token_usage.input_tokens, 17503)
  assert.equal(tc.at(-1).model_context_window, 258400)
  assert.equal(F.TUI_COMPACT.map(J).find((e) => e.payload?.type === 'token_count').payload.info.last_token_usage.input_tokens, 0)
  assert.equal(firstPost.some((l) => l.includes('"token_count"')), false)
  assert.equal(F.RUN3.some((l) => l.includes('"token_count"')), true)
})

test('3f POST_SEAT carries agent_id and POST_MAIN does not, both name rollout- transcripts; STOP_BG has no background_tasks and last_assistant_message started (read as data)', () => {
  assert.equal('agent_id' in F.POST_SEAT, true)
  assert.equal('agent_id' in F.POST_MAIN, false)
  assert.match(F.POST_MAIN.transcript_path, /\/rollout-[^/]*$/)
  assert.match(F.POST_SEAT.transcript_path, /\/rollout-[^/]*$/)
  assert.equal('background_tasks' in F.STOP_BG, false)
  assert.equal(F.STOP_BG.last_assistant_message, 'started')
})

const kinds = (l) => J(l).payload.internal_chat_message_metadata_passthrough?.content_item_kinds
test('3g AGENTS_MD_TURN line 1 opens "# AGENTS.md instructions for" labelled agents_md.instructions without user.text, line 2 labelled user.text; TASK_TYPED line 0 opens <task> labelled user.text (read as data)', () => {
  assert.equal(J(F.AGENTS_MD_TURN[1]).payload.content[0].text.startsWith('# AGENTS.md instructions for'), true)
  assert.equal(kinds(F.AGENTS_MD_TURN[1]).includes('user.text'), false)
  assert.equal(kinds(F.AGENTS_MD_TURN[1]).includes('agents_md.instructions'), true)
  assert.equal(kinds(F.AGENTS_MD_TURN[2]).includes('user.text'), true)
  assert.equal(J(F.TASK_TYPED[0]).payload.content[0].text.startsWith('<task>'), true)
  assert.equal(kinds(F.TASK_TYPED[0]).includes('user.text'), true)
})

const kidsOf = (c, pid) => c.listing.procs.filter((p) => p.ppid === pid)
const under = (c, pid) => kidsOf(c, pid).flatMap((p) => [p, ...under(c, p.pid)])
const codexPid = (c) => c.listing.procs.find((p) => p.pid === c.self).ppid
const sandbox = under(F.PROC_WS.TTY, codexPid(F.PROC_WS.TTY)).filter((p) => /codex-linux-sandbox$|^bwrap$/.test(p.argv0.split('/').at(-1)))
test('3p in each of the 14 captures the hook has an empty session under a parent whose argv0 ends bin/codex; the descendants of that parent carry a session exactly on those named TTY, PROC or CELL; codex-code-mode-host never does; WS.TTY has three sandbox processes, each with a session; four or more captures hold a sleep under pid 1 (read as data)', () => {
  for (const [k, c] of capRows()) {
    const d = under(c, codexPid(c)), withSession = d.filter((p) => p.session)
    const self = c.listing.procs.find((p) => p.pid === c.self), launcher = c.listing.procs.find((p) => p.pid === codexPid(c))
    assert.equal(self.session, '', k)
    assert.match(launcher.argv0, /bin\/codex$/, k)
    assert.equal(d.some((p) => p.pid === c.self), true, k)
    if (/\.(TTY|PROC|CELL)$/.test(k)) assert.ok(withSession.length > 0, k)
    else assert.equal(withSession.length, 0, k)
    for (const p of d.filter((p) => /codex-code-mode-host$/.test(p.argv0))) assert.equal(p.session, '', `${k} ${p.pid}`)
  }
  assert.equal(sandbox.length, 3)
  for (const p of sandbox) assert.ok(p.session, String(p.pid))
  assert.ok(CAPS.filter(([, c]) => c.listing.procs.some((p) => p.argv0 === 'sleep' && p.ppid === 1)).length >= 4)
})

const lastPrompt = (t) => t.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('›')).at(-1)
test('3q RESUME_ABORTED is task_started, the resume line labelled user.text, a developer <turn_aborted> note, turn_aborted interrupted, no assistant line; RETRY_PANE ends on its draft after the resume line and INTERRUPTED_LINE; the last › line of DRAFT_BEFORE is the draft, of PANE_0160_BEFORE and SUBMITTED the placeholder, of PANE_0160_DRAFT its draft; SUBMITTED holds hello there (read as data)', () => {
  assert.equal(J(F.RESUME_ABORTED[0]).payload.type, 'task_started')
  assert.equal(J(F.RESUME_ABORTED[1]).payload.content[0].text, CODEX_RESUME_LINE)
  assert.equal(J(F.RESUME_ABORTED[1]).payload.internal_chat_message_metadata_passthrough.content_item_kinds.includes('user.text'), true)
  assert.equal(J(F.RESUME_ABORTED[2]).payload.role, 'developer')
  assert.equal(J(F.RESUME_ABORTED[2]).payload.content[0].text.startsWith('<turn_aborted>'), true)
  assert.equal(J(F.RESUME_ABORTED[3]).payload.type, 'turn_aborted')
  assert.equal(J(F.RESUME_ABORTED[3]).payload.reason, 'interrupted')
  for (const l of F.RESUME_ABORTED) assert.notEqual(J(l).payload.role, 'assistant')
  assert.equal(lastPrompt(RETRY_PANE('my own draft')), '› my own draft')
  assert.equal(RETRY_PANE('x').includes(`› ${CODEX_RESUME_LINE}`), true)
  assert.equal(RETRY_PANE('x').includes(F.INTERRUPTED_LINE), true)
  assert.equal(lastPrompt(DRAFT_BEFORE), '› my own draft')
  assert.equal(lastPrompt(F.PANE_0160_BEFORE), '› Ask Codex to do anything')
  assert.equal(lastPrompt(F.PANE_0160_DRAFT), '› draft text typed after clear, not')
  assert.equal(lastPrompt(SUBMITTED), '› Ask Codex to do anything')
  assert.equal(SUBMITTED.includes('› hello there'), true)
})

const blankFirst = F.PANE_0160_DRAFT_BLANKFIRST.split('\n').map((l) => l.trim()), bare = blankFirst.findLastIndex((l) => l.startsWith('›'))
test('3s PANE_0160_BLANK is empty; SPLASH_0160 has no › and keeps the greeting and ⣿ art; PANE_0160_DRAFT_BLANKFIRST\'s last › line is bare, the draft under it, then a blank line (read as data)', () => {
  assert.equal(F.PANE_0160_BLANK, '')
  assert.equal(SPLASH_0160.includes('›'), false)
  assert.equal(SPLASH_0160.includes('Hello, you. Got an idea?'), true)
  assert.equal(SPLASH_0160.includes('⣿'), true)
  assert.equal(blankFirst[bare], '›')
  assert.equal(blankFirst[bare + 1], 'second line draft, never sent')
  assert.equal(blankFirst[bare + 2], '')
})

const stalledTypes = F.STALLED_TURN.map((l) => JSON.parse(l).payload?.type), stalledTimes = F.STALLED_TURN.map((l) => Date.parse(JSON.parse(l).timestamp))
test('3r STALLED_TURN holds a task_started and no task_complete or turn_aborted, its lines within one second (read as data)', () => {
  assert.equal(stalledTypes.includes('task_started'), true)
  assert.equal(stalledTypes.includes('task_complete'), false)
  assert.equal(stalledTypes.includes('turn_aborted'), false)
  assert.ok(Math.max(...stalledTimes) - Math.min(...stalledTimes) < 1000)
})

test('3t the derived captures: CLAUDE_T a PostToolUse naming a .jsonl transcript under .claude/projects; firstPost RUN3\'s 13 lines before its POST-MARKER; noWindow TUI_TURN with its three lines carrying model_context_window (two token_count events and the task_started line) losing it; readyTurn TUI_TURN with only its task_complete changed, ending on the ready line; resumeLine a user prompt holding the resume line; two BYPASS.TTY processes carry ISID; stalledTimes one finite time per STALLED_TURN line, at least two (read as data)', () => {
  assert.equal(CLAUDE_T.hook_event_name, 'PostToolUse')
  assert.match(CLAUDE_T.transcript_path, /\/\.claude\/projects\/[^/]+\/[^/]+\.jsonl$/)
  assert.equal(firstPost.length, 13)
  assert.deepEqual(firstPost, F.RUN3.slice(0, 13))
  assert.ok(F.RUN3[13].includes('POST-MARKER'))
  assert.equal(noWindow.length, F.TUI_TURN.length)
  const windowed = F.TUI_TURN.filter((l) => l.includes('"model_context_window":258400')).map((l) => J(l).payload.type)
  assert.equal(windowed.length, 3)
  assert.equal(windowed.filter((t) => t === 'token_count').length, 2)
  assert.equal(windowed.filter((t) => t === 'task_started').length, 1)
  assert.equal(noWindow.filter((l) => l.includes('model_context_window')).length, 0)
  assert.equal(readyTurn.length, F.TUI_TURN.length)
  const changed = readyTurn.filter((l, i) => l !== F.TUI_TURN[i])
  assert.equal(changed.length, 1)
  assert.equal(J(changed[0]).payload.type, 'task_complete')
  assert.match(J(changed[0]).payload.last_agent_message, /\nauto-cycle: ready$/)
  assert.equal(J(resumeLine).payload.content[0].text, CODEX_RESUME_LINE)
  assert.equal(F.PROC_BYPASS.TTY.listing.procs.filter((p) => p.session === ISID).length, 2)
  assert.equal(stalledTimes.length, F.STALLED_TURN.length)
  assert.ok(stalledTimes.length >= 2)
  assert.ok(stalledTimes.every(Number.isFinite))
})

test('3u the hand-built observations: W polls 10, idle 100, max 10000, stall 120000; unfinished a turn not ended; T the typer times; idle a done, unfocused pane on session old; NEW and NP the new session; base the codex typer at clear on that pane; RETRY a confirm after one resume (read as data)', () => {
  assert.deepEqual(W, { poll: 10, idle: 100, max: 10000, stall: 120000 })
  assert.deepEqual(unfinished, { turn: { ended: false, newTurn: false } })
  assert.deepEqual(T, { poll: 20, idle: 150, restore: 400, session: 400, firstTurn: 300 })
  assert.deepEqual(idle, { status: 'done', focused: false, session: 'old' })
  assert.deepEqual(NEW, { session: 'new', transcript: '/n.jsonl' })
  assert.deepEqual(NP, { ...idle, session: 'new' })
  assert.equal(base.host, 'codex')
  assert.equal(base.stage, 'clear')
  assert.equal(base.pane, idle)
  assert.equal(base.oldSession, 'old')
  assert.equal(base.times, T)
  assert.deepEqual(RETRY, { stage: 'confirm', resumes: 1, restore: NEW, pane: NP, typedNew: false })
})

// ---------------------------------------------------------------- codexInstallPlan, called as dctr-codex.mjs calls it

// The argument shape dctr-codex.mjs builds from its resolved CODEX_HOME. The expected hashes come from trustedHash, which
// hooks/dctr-codexinstall.test.mjs pins to hashes Codex wrote.
const planFor = (home, hooksJson, configToml) => codexInstallPlan({ hooksJson, configToml, hookDir: path.join(home, 'doctrine', 'hooks'), hooksJsonPath: path.join(home, 'hooks.json') })
// The ten groups a fresh install writes, as [event, trust label, script, timeout, matcher].
const FRESH = [
  ['SessionStart', 'session_start', 'dctr-restore.mjs', 5, 'clear'],
  ['SessionStart', 'session_start', 'dctr-seat.mjs', 10, 'clear'],
  ['SubagentStart', 'subagent_start', 'dctr-seat.mjs', 10],
  ['SubagentStop', 'subagent_stop', 'dctr-seat.mjs', 10],
  ['SessionEnd', 'session_end', 'dctr-seat.mjs', 3],
  ['PostToolUse', 'post_tool_use', 'dctr-gauge.mjs', 5],
  ['Stop', 'stop', 'dctr-cycle.mjs', 60],
  ['UserPromptSubmit', 'user_prompt_submit', 'dctr-cycle.mjs', 5],
  ['UserPromptSubmit', 'user_prompt_submit', 'dctr-promptgate.mjs', 30],
  ['PermissionRequest', 'permission_request', 'dctr-cycle.mjs', 30],
]
// The whole return of a fresh install into `home`, the commands quoted as `quoted` spells the hook dir.
const freshPlan = (home, quoted) => {
  const hooks = {}, tables = []
  for (const [, [ev, label, script, timeout, matcher]] of rows(FRESH)) {
    const g = { ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command: `node ${quoted}/${script}'`, timeout }] }
    tables.push(`[hooks.state."${path.join(home, 'hooks.json')}:${label}:${(hooks[ev] ||= []).length}:0"]\ntrusted_hash = "${trustedHash(ev, g)}"\n`)
    hooks[ev].push(g)
  }
  return {
    hooksJson: JSON.stringify({ hooks }, null, 2) + '\n',
    configToml: tables.join('\n') + '\n[sandbox_workspace_write]\nnetwork_access = true\n\n[agents]\nmax_concurrent_threads_per_session = 8\n',
    messages: [
      `hooks.json: 10 doctrine entries (SessionStart, SubagentStart, SubagentStop, SessionEnd, PostToolUse, Stop, UserPromptSubmit, PermissionRequest) run the hooks in ${path.join(home, 'doctrine', 'hooks')}`,
      'config.toml: 10 doctrine hook trust lines written',
      'config.toml: set sandbox_workspace_write.network_access = true, so a command Codex runs in its workspace-write sandbox can reach herdr (and the network)',
      'config.toml: set agents.max_concurrent_threads_per_session = 8, so Codex runs up to 8 seats at once',
    ],
  }
}
const CURRENT = [
  'hooks.json: no change, the doctrine entries are current', 'config.toml: the doctrine trust lines are current',
  'config.toml: sandbox_workspace_write.network_access = true was already set', 'config.toml: agents.max_concurrent_threads_per_session = 8 was already set',
]
const HOMES = {
  'a plain home': ['/Users/fake/.codex', "'/Users/fake/.codex/doctrine/hooks"],
  'a home holding a space and a single quote': ["/Users/o'k dir/.codex", "'/Users/o'\\''k dir/.codex/doctrine/hooks"],
}

test('codexInstallPlan into /Users/fake/.codex and into /Users/o\'k dir/.codex with no hooks.json and no config.toml returns the ten groups with each command single-quoted, their ten trust tables, the network and seat tables, and the four set messages', () => {
  for (const [k, [home, quoted]] of rows(HOMES)) assert.deepStrictEqual(planFor(home, null, null), freshPlan(home, quoted), k)
})

test('codexInstallPlan rerun on its fresh output for /Users/fake/.codex and /Users/o\'k dir/.codex returns both texts unchanged and the four already-current messages', () => {
  for (const [k, [home]] of rows(HOMES)) {
    const first = planFor(home, null, null)
    assert.deepStrictEqual(planFor(home, first.hooksJson, first.configToml), { hooksJson: first.hooksJson, configToml: first.configToml, messages: CURRENT }, k)
  }
})

test('FRESH holds ten groups whose events run SessionStart, SubagentStart, SubagentStop, SessionEnd, PostToolUse, Stop, UserPromptSubmit, PermissionRequest, and HOMES the plain and the quoted home, read as data', () => {
  assert.equal(FRESH.length, 10)
  assert.deepEqual([...new Set(FRESH.map(([ev]) => ev))], ['SessionStart', 'SubagentStart', 'SubagentStop', 'SessionEnd', 'PostToolUse', 'Stop', 'UserPromptSubmit', 'PermissionRequest'])
  assert.deepEqual(Object.keys(HOMES), ['a plain home', 'a home holding a space and a single quote'])
  assert.equal(HOMES['a home holding a space and a single quote'][0].includes("'"), true)
  assert.equal(HOMES['a home holding a space and a single quote'][0].includes(' '), true)
})
