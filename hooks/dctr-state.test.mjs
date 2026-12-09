// node:test suite over the exports of hooks/dctr-state.mjs and hooks/dctr-locks.mjs that no other landed test file
// names, each called in process with the arguments its call sites in hooks/*.mjs pass: the run lock readers
// (sameHolder, pidAlive, runLockHolder, runLockDead), the directory lock (withDirLock, withPlacementLock, LOCK_TIMEOUT,
// renewHeldLocks), the codex job reader (codexStateDir, codexJobScan, codexJobRecords), the pane index (paneIndexDir,
// indexPaneSession, sessionsOfPane), the gate markers (movedGateNames, writeDetachedGate, sideColumnReason,
// dropGoneGates with an injected answer), and the auto-cycle files (recordLineCount, sessionStartFile,
// writeSessionStart, sessionStartLine, turnEndFile, writeTurnEnd, turnEndLine, claimHeld, appendPaused,
// pauseMessageOnce, and alertPaused given no pane). Cases carried from hooks/dctr-cycle.selftest.mjs name the old
// clause in their title. No process is spawned, git and herdr are never run: every test that writes state points
// TMPDIR and CLAUDE_CONFIG_DIR at a fresh dir under one temp root, removed at exit. The calls that always exec a binary
// (herdrText, hostExec, publishToken, waitReady, alertPaused given a pane, standDown's exit, treeHash) and the
// dropGoneGates lock wait, whose holder is a live child process, are in hooks/dctr-state.integration.test.mjs.
// "A dead pid" here is 2147483646, above every platform's pid ceiling, proved dead without the unit; "a live pid not
// ours" is this process's parent. Every return is compared whole; a return whose order is readdir's is sorted first,
// and the title says so. Every table is read through rows(), which fails on an empty table, and every fixture is
// proved as data without the unit. Titles name the inputs their test runs and the outcome asserted for them, nothing
// beyond those inputs.
//
// The other exports of the two files are carried by landed test files (each line names the file, then what it imports):
//   dctr-pane.test.mjs: acquireLock, breakIfOrphaned, breakStaleLock, HERDR_TIMEOUT_MS, holderAlive, interactivePanes,
//     isPaneNotFound, liveSeatsPartial, lockHolder, ownPidNs, panesDir, PIDLESS_STALE_FACTOR, PLACEMENT_STALE_MS,
//     publishNs, publishPid, releaseLock, reserveMarker, seatsDir, sideOccupants, statFields, writeMarker
//   dctr-pane.integration.test.mjs: herdr, acquireLock, breakIfOrphaned, ownPidNs, panesDir, releaseLock, stateDir
//   dctr-seat.test.mjs: PLACEMENT_WAIT_MS, SESSION_END_WAIT_MS, SWEEP_WAIT_MS
//   dctr-seat.integration.test.mjs: liveWork, sideOccupants, sleepMs, ownPidNs, PLACEMENT_STALE_MS
//   dctr-gate.test.mjs: movedGatePath
//   dctr-lane.test.mjs: isTabNotFound, modeFile
//   dctr-send.test.mjs: autoCycleDir, paneClaimHeld, writeMarker, restoreFile, restored, stateDir, handoffLanded,
//     appendRecordLine, sleepMs, takeRunLock, releaseRunLock, ownsRunLock
//   dctr-lanewatch.integration.test.mjs: RUN_LOCK_GATE_MS, takeRunLock, releaseRunLock, ownsRunLock, modeFile
//   dctr-typer.integration.test.mjs: claimFile, reserveMarker, autoCycleDir, paneClaimHeld, gatedFile, restoreFile
//   dctr-promptgate.test.mjs: gatedFile, restoreFile
//   dctr-codex.hooks.integration.test.mjs: stateDir, seatsDir, restoreFile, stopFactsFile, stopHeldFile,
//     processListing, psProcs
//   dctr-watch.integration.test.mjs: stopHeldFile, processListing
//   dctr-bridge.test.mjs: stateDir
// hookLog, liveSeats and movedGates are imported by no landed test file, and gatesDir by none but this suite, which
// calls it only to place fixtures; the landed suites reach them through the hooks they spawn.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import {
  sameHolder, pidAlive, runLockHolder, runLockDead, withDirLock, withPlacementLock, LOCK_TIMEOUT,
  codexStateDir, codexJobScan, codexJobRecords, paneIndexDir, indexPaneSession, sessionsOfPane, movedGateNames,
  writeDetachedGate, sideColumnReason, dropGoneGates, recordLineCount, sessionStartFile, writeSessionStart,
  sessionStartLine, turnEndFile, writeTurnEnd, turnEndLine, claimHeld, appendPaused, pauseMessageOnce, alertPaused,
  ownPidNs, stateDir, seatsDir, gatesDir, panesDir,
} from './dctr-state.mjs'
// dctr-state.mjs imports renewHeldLocks from dctr-locks.mjs and does not re-export it.
import { renewHeldLocks } from './dctr-locks.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
// Runs fn with process.env holding `vars` (undefined deletes a key), then puts every key back as it was.
const withEnv = (vars, fn) => {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]))
  const set = (o) => { for (const [k, v] of Object.entries(o)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } }
  set(vars)
  try { return fn() } finally { set(saved) }
}
const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-state-fast-')))
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }))
let nDir = 0
// A fresh empty dir under the temp root.
const fresh = () => { const d = path.join(root, `t${++nDir}`); fs.mkdirSync(d); return d }
// Runs fn with TMPDIR at `dir` and CLAUDE_CONFIG_DIR at `dir`/config, so no state reaches the real ones.
const inState = (dir, fn) => withEnv({ TMPDIR: dir, CLAUDE_CONFIG_DIR: path.join(dir, 'config') }, fn)
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
// The message JSON.parse throws for `text`, so a test never hard-codes one Node version's wording.
const parseError = (text) => { try { JSON.parse(text) } catch (e) { return e.message } throw new Error('parsed') }
// The message fs.readdirSync throws for `dir`.
const readdirError = (dir) => { try { fs.readdirSync(dir) } catch (e) { return e.message } throw new Error('listed') }

const DEAD_PID = '2147483646'
const LIVE_OTHER = String(process.ppid)
test('fixture proof: process.kill(2147483646, 0) throws ESRCH and process.kill(<this process\'s parent pid>, 0) does not throw, run without pidAlive', () => {
  assert.throws(() => process.kill(Number(DEAD_PID), 0), { code: 'ESRCH' })
  assert.doesNotThrow(() => process.kill(Number(LIVE_OTHER), 0))
})

// ---------------------------------------------------------------- sameHolder, pidAlive

// Pairs of holder readings, as lockHolder and runLockHolder return them, with sameHolder's answer.
const SAME = {
  'null and null': [null, null, true],
  'null and a holder': [null, { pid: '5', ns: null }, false],
  'undefined and undefined': [undefined, undefined, false],
  'undefined and a holder': [undefined, { pid: '5', ns: null }, false],
  'one pid, both namespaces null': [{ pid: '5', ns: null }, { pid: '5', ns: null }, true],
  'one pid, one namespace': [{ pid: '5', ns: 'pid:[1]@2' }, { pid: '5', ns: 'pid:[1]@2' }, true],
  'one pid, two namespaces': [{ pid: '5', ns: 'pid:[1]@2' }, { pid: '5', ns: 'pid:[1]@3' }, false],
  'one pid, a namespace and null': [{ pid: '5', ns: 'pid:[1]@2' }, { pid: '5', ns: null }, false],
  'two pids, one namespace': [{ pid: '5', ns: null }, { pid: '6', ns: null }, false],
  'run lock readings with two tokens, one pid and namespace': [{ pid: '5', ns: null, token: 'a' }, { pid: '5', ns: null, token: 'b' }, true],
}
test('sameHolder: true for two nulls and for readings with one pid and one namespace whatever their tokens, false for undefined, for null against a holder, and for a pid or namespace that differs', () => {
  for (const [name, [a, b, want]] of rows(SAME)) assert.equal(sameHolder(a, b), want, name)
})
test('fixture proof: the SAME rows expect true for 4 pairs, two nulls and the 3 whose pids and namespaces agree, and false for the other 6, read without sameHolder', () => {
  assert.deepStrictEqual(rows(SAME).filter(([, [, , w]]) => w).map(([n]) => n), ['null and null', 'one pid, both namespaces null', 'one pid, one namespace', 'run lock readings with two tokens, one pid and namespace'])
  assert.equal(rows(SAME).length, 10)
  assert.deepStrictEqual(rows(SAME).filter(([, [a, b]]) => a && b && a.pid === b.pid && a.ns === b.ns).map(([n]) => n),
    ['one pid, both namespaces null', 'one pid, one namespace', 'run lock readings with two tokens, one pid and namespace'])
})

// Raw pid readings, as lockHolder, runLockHolder and claimHeld (String(c?.pid ?? '')) pass them, with pidAlive's answer.
const PIDS = {
  'this process': [String(process.pid), true],
  'this process\'s parent': [LIVE_OTHER, true],
  'pid 1, alive under any user': ['1', true],
  'a dead pid': [DEAD_PID, false],
  null: [null, false],
  'the empty string': ['', false],
  '0': ['0', false],
  '-5': ['-5', false],
  '1.5': ['1.5', false],
  'abc': ['abc', false],
}
test('pidAlive: true for this process, its parent and pid 1, false for a dead pid, null, the empty string, 0, -5, 1.5 and abc', () => {
  for (const [name, [raw, want]] of rows(PIDS)) assert.equal(pidAlive(raw), want, name)
})

// ---------------------------------------------------------------- runLockHolder, runLockDead

const NS = ownPidNs()
// Run lock files, each with what runLockHolder reads from it and what runLockDead decides.
const RUN_LOCKS = {
  'a dead pid, ns -': [`pid ${DEAD_PID}\nns -\ntoken t1\n`, { pid: DEAD_PID, ns: null, token: 't1' }, true],
  'a dead pid in this process\'s namespace': [`pid ${DEAD_PID}\nns ${NS ?? '-'}\ntoken \n`, { pid: DEAD_PID, ns: NS, token: '' }, true],
  'a dead pid in another namespace': [`pid ${DEAD_PID}\nns pid:[1]@other\ntoken t\n`, { pid: DEAD_PID, ns: 'pid:[1]@other', token: 't' }, false],
  'this process, ns -': [`pid ${process.pid}\nns -\ntoken t\n`, { pid: String(process.pid), ns: null, token: 't' }, false],
  'a pid line alone': [`pid ${DEAD_PID}\n`, undefined, false],
  'an empty file': ['', undefined, false],
  'no final newline': [`pid ${DEAD_PID}\nns -\ntoken t`, undefined, false],
}
test('runLockHolder reads { pid, ns, token } from a whole lock file, ns - as null, and undefined from a pid line alone, an empty file and one with no final newline; runLockDead is true only for a dead pid read as ns - or this process\'s namespace', () => {
  const dir = fresh()
  for (const [name, [text, holder, dead]] of rows(RUN_LOCKS)) {
    const lock = path.join(dir, `${Object.keys(RUN_LOCKS).indexOf(name)}.lock`)
    fs.writeFileSync(lock, text)
    assert.deepStrictEqual(runLockHolder(lock), holder, name)
    assert.equal(runLockDead(lock), dead, name)
  }
})
test('runLockHolder is null and runLockDead false for a missing lock; runLockHolder is undefined and runLockDead false for a directory at the lock path', () => {
  const dir = fresh()
  assert.equal(runLockHolder(path.join(dir, 'none.lock')), null)
  assert.equal(runLockDead(path.join(dir, 'none.lock')), false)
  fs.mkdirSync(path.join(dir, 'dir.lock'))
  assert.equal(runLockHolder(path.join(dir, 'dir.lock')), undefined)
  assert.equal(runLockDead(path.join(dir, 'dir.lock')), false)
})
test('fixture proof: each RUN_LOCKS text that reads a holder has the pid, ns and token lines and a final newline, and each that reads undefined lacks one of them, read without runLockHolder', () => {
  const whole = /^pid \d+\nns .+\ntoken \S*\n$/
  for (const [name, [text, holder]] of rows(RUN_LOCKS)) assert.equal(whole.test(text), holder !== undefined, name)
})

// ---------------------------------------------------------------- withDirLock, withPlacementLock, LOCK_TIMEOUT, renewHeldLocks

test('LOCK_TIMEOUT is ELOCKTIMEOUT', () => assert.equal(LOCK_TIMEOUT, 'ELOCKTIMEOUT'))

test('withDirLock on a directory not yet made creates it, runs fn holding <dir>/placement.lock with this process\'s pid, returns fn\'s value, and removes the lock', () => {
  const dir = path.join(fresh(), 'not-yet')
  let inside = null
  const got = withDirLock(dir, () => { inside = fs.readFileSync(path.join(dir, 'placement.lock', 'pid'), 'utf8'); return { placed: 'w1:p2' } })
  assert.deepStrictEqual(got, { placed: 'w1:p2' })
  assert.equal(inside, String(process.pid))
  assert.equal(fs.existsSync(path.join(dir, 'placement.lock')), false)
})
test('withDirLock whose fn throws rethrows that same error and removes the lock', () => {
  const dir = fresh(), boom = new Error('fn failed')
  assert.throws(() => withDirLock(dir, () => { throw boom }), (e) => e === boom)
  assert.equal(fs.existsSync(path.join(dir, 'placement.lock')), false)
})

// Locks already in place, as another holder leaves them: the pid file's contents (none for a pid-less lock) and the
// lock's age in ms, with whether withDirLock, waiting `wait` ms, breaks it.
const HELD = {
  'a live pid not ours, 20s old': [LIVE_OTHER, 20000, false],
  'a dead pid, 20s old': [DEAD_PID, 20000, true],
  'a dead pid, just made': [DEAD_PID, 0, false],
  'no pid file, 20s old': [null, 20000, false],
}
const plantLock = (dir, pid, ageMs) => {
  const lock = path.join(dir, 'placement.lock')
  fs.mkdirSync(lock, { recursive: true })
  if (pid !== null) fs.writeFileSync(path.join(lock, 'pid'), pid)
  const t = new Date(Date.now() - ageMs)
  fs.utimesSync(lock, t, t)
  return lock
}
test('withDirLock waiting 300ms breaks a lock held by a dead pid 20s old and returns fn\'s value; for a live pid not ours 20s old, a dead pid just made and a pid-less lock 20s old it throws code LOCK_TIMEOUT naming the directory and 300ms, never runs fn, and leaves the lock', () => {
  for (const [name, [pid, age, breaks]] of rows(HELD)) {
    const dir = fresh(), lock = plantLock(dir, pid, age)
    let ran = 0
    if (breaks) {
      assert.equal(withDirLock(dir, () => ++ran, 300), 1, name)
      assert.equal(fs.existsSync(lock), false, name)
    } else {
      assert.throws(() => withDirLock(dir, () => ++ran, 300), { code: LOCK_TIMEOUT, message: `lock on ${path.basename(dir)} timed out after 300ms` }, name)
      assert.equal(ran, 0, name)
      assert.equal(pid === null ? fs.existsSync(lock) : fs.readFileSync(path.join(lock, 'pid'), 'utf8'), pid ?? true, name)
    }
  }
})
test('fixture proof: plantLock leaves each HELD lock with its pid file or none, mtime at least its age old, read without withDirLock', () => {
  for (const [name, [pid, age]] of rows(HELD)) {
    const lock = plantLock(fresh(), pid, age)
    assert.equal(fs.existsSync(path.join(lock, 'pid')) ? fs.readFileSync(path.join(lock, 'pid'), 'utf8') : null, pid, name)
    assert.ok(Date.now() - fs.statSync(lock).mtimeMs >= age, name)
  }
})

test('withPlacementLock(session, fn) runs fn holding <TMPDIR>/dctr-<session>/placement.lock and returns its value; with that lock held by a live pid not ours and 300ms it throws code LOCK_TIMEOUT naming dctr-<session>', () => {
  const dir = fresh()
  inState(dir, () => {
    let seen = null
    assert.equal(withPlacementLock('s1', () => { seen = fs.existsSync(path.join(dir, 'dctr-s1', 'placement.lock', 'pid')); return 'placed' }), 'placed')
    assert.equal(seen, true)
    assert.equal(stateDir('s1'), path.join(dir, 'dctr-s1'))
    plantLock(path.join(dir, 'dctr-s2'), LIVE_OTHER, 0)
    assert.throws(() => withPlacementLock('s2', () => 'never', 300), { code: LOCK_TIMEOUT, message: 'lock on dctr-s2 timed out after 300ms' })
  })
})

test('renewHeldLocks inside withDirLock sets the held lock\'s mtime, aged an hour, to now, and leaves an hour-old lock this process does not hold as it was', () => {
  const dir = fresh(), other = plantLock(path.join(dir, 'other'), LIVE_OTHER, 3600000)
  const otherBefore = fs.statSync(other).mtimeMs
  let aged = null, renewed = null, t0 = null
  withDirLock(dir, () => {
    const lock = path.join(dir, 'placement.lock'), old = new Date(Date.now() - 3600000)
    fs.utimesSync(lock, old, old)
    aged = fs.statSync(lock).mtimeMs
    t0 = Date.now()
    renewHeldLocks()
    renewed = fs.statSync(lock).mtimeMs
  })
  assert.ok(aged < t0 - 3500000, `aged ${aged}`)
  assert.ok(renewed >= t0 - 2000, `renewed ${renewed} at ${t0}`)
  assert.equal(fs.statSync(other).mtimeMs, otherBefore)
})
test('renewHeldLocks after withDirLock has released its lock does not throw and does not recreate the lock', () => {
  const dir = fresh()
  withDirLock(dir, () => null)
  renewHeldLocks()
  assert.equal(fs.existsSync(path.join(dir, 'placement.lock')), false)
})

// ---------------------------------------------------------------- codexStateDir, codexJobScan, codexJobRecords

test('codexStateDir is <CLAUDE_CONFIG_DIR>/plugins/data/codex-openai-codex/state, and <HOME>/.claude/... with no CLAUDE_CONFIG_DIR', () => {
  assert.equal(withEnv({ CLAUDE_CONFIG_DIR: '/cfg' }, () => codexStateDir()), '/cfg/plugins/data/codex-openai-codex/state')
  assert.equal(withEnv({ CLAUDE_CONFIG_DIR: undefined, HOME: '/home/t' }, () => codexStateDir()), '/home/t/.claude/plugins/data/codex-openai-codex/state')
})

// The codex state tree under a config dir: workspace dirs and what each holds. `jobs` a string is a file at that name.
const JOBS = {
  'ws-abc123': { 'j1.json': '{"id":"j1","status":"running","workspaceRoot":"/w/ws"}', 'j2.json': '{"id":"j2","status":"completed"}', 'j3.json': '{"id":', 'notes.txt': 'x' },
  'ws-def456': null,
  'ws-ghi789': 'not a directory',
  'other-abc': { 'j9.json': '{"id":"j9"}' },
  'wsx-1': { 'j8.json': '{"id":"j8"}' },
}
const plantJobs = (cfg) => {
  const state = path.join(cfg, 'plugins/data/codex-openai-codex/state')
  for (const [ws, jobs] of Object.entries(JOBS)) {
    fs.mkdirSync(path.join(state, ws), { recursive: true })
    if (typeof jobs === 'string') fs.writeFileSync(path.join(state, ws, 'jobs'), jobs)
    else if (jobs) for (const [f, t] of Object.entries(jobs)) write(path.join(state, ws, 'jobs', f), t)
  }
  return state
}
test('codexJobScan(/w/ws) over JOBS reads j1 and j2 from ws-abc123 each with its file, and counts 2 unreadable (j3\'s partial JSON and ws-ghi789\'s jobs file), skipping ws-def456 with no jobs dir, other-abc and wsx-1; records sorted by file; codexJobRecords gives the same records', () => {
  const dir = fresh()
  inState(dir, () => {
    const state = plantJobs(path.join(dir, 'config')), jobs = path.join(state, 'ws-abc123/jobs')
    const want = [
      { id: 'j1', status: 'running', workspaceRoot: '/w/ws', file: path.join(jobs, 'j1.json') },
      { id: 'j2', status: 'completed', file: path.join(jobs, 'j2.json') },
    ]
    const scan = codexJobScan('/w/ws')
    assert.deepStrictEqual({ ...scan, records: [...scan.records].sort((a, b) => a.file.localeCompare(b.file)) }, { records: want, unreadable: 2 })
    assert.deepStrictEqual([...codexJobRecords('/w/ws')].sort((a, b) => a.file.localeCompare(b.file)), want)
  })
})
test('codexJobScan is { records: [], unreadable: 0 } with no state dir and { records: [], unreadable: 1 } with a file at the state dir\'s path; codexJobRecords is [] for both', () => {
  const dir = fresh()
  inState(dir, () => {
    assert.deepStrictEqual(codexJobScan('/w/ws'), { records: [], unreadable: 0 })
    assert.deepStrictEqual(codexJobRecords('/w/ws'), [])
    write(codexStateDir(), 'a file')
    assert.deepStrictEqual(codexJobScan('/w/ws'), { records: [], unreadable: 1 })
    assert.deepStrictEqual(codexJobRecords('/w/ws'), [])
  })
})
test('fixture proof: plantJobs makes ws-abc123/jobs with 3 .json files of which j3 does not parse, ws-ghi789/jobs a file, and no jobs in ws-def456, read without codexJobScan', () => {
  const state = plantJobs(path.join(fresh(), 'config'))
  assert.deepStrictEqual(fs.readdirSync(path.join(state, 'ws-abc123/jobs')).filter((f) => f.endsWith('.json')).sort(), ['j1.json', 'j2.json', 'j3.json'])
  assert.throws(() => JSON.parse(fs.readFileSync(path.join(state, 'ws-abc123/jobs/j3.json'), 'utf8')), SyntaxError)
  assert.equal(fs.statSync(path.join(state, 'ws-ghi789/jobs')).isFile(), true)
  assert.equal(fs.existsSync(path.join(state, 'ws-def456/jobs')), false)
  assert.deepStrictEqual(fs.readdirSync(state).filter((d) => d.startsWith('ws-')).sort(), ['ws-abc123', 'ws-def456', 'ws-ghi789'])
})

// ---------------------------------------------------------------- paneIndexDir, indexPaneSession, sessionsOfPane

test('paneIndexDir is <TMPDIR>/dctr-by-pane; indexPaneSession(w1:p1, s1) writes the empty file w1_p1.s1 there, and with an empty pane or session writes nothing', () => {
  const dir = fresh()
  inState(dir, () => {
    assert.equal(paneIndexDir(), path.join(dir, 'dctr-by-pane'))
    indexPaneSession('', 's1'); indexPaneSession('w1:p1', '')
    assert.equal(fs.existsSync(paneIndexDir()), false)
    indexPaneSession('w1:p1', 's1')
    assert.deepStrictEqual(fs.readdirSync(paneIndexDir()), ['w1_p1.s1'])
    assert.equal(fs.readFileSync(path.join(paneIndexDir(), 'w1_p1.s1'), 'utf8'), '')
  })
})
test('indexPaneSession with a file at <TMPDIR>/dctr-by-pane does not throw and leaves that file as it was', () => {
  const dir = fresh()
  inState(dir, () => {
    fs.writeFileSync(path.join(dir, 'dctr-by-pane'), 'x')
    indexPaneSession('w1:p1', 's1')
    assert.equal(fs.readFileSync(path.join(dir, 'dctr-by-pane'), 'utf8'), 'x')
  })
})

const SEAT = { agent: 'dctr-explore-1', sessionPane: 'w1:p1' }
// Index entries for pane w1:p1 (and one for w2:p1), each with the state its session has.
const INDEX = {
  'w1_p1.s1': 'a seat marker',
  'w1_p1.s2': 'no state dir',
  'w1_p1.s3': 'a state dir with no seats dir',
  'w1_p1.s5': 'an unparseable seat marker',
  'w1_p1.s6': 'a file at its seats dir',
  'w2_p1.s4': 'a seat marker',
}
const plantIndex = (dir) => inState(dir, () => {
  for (const [entry, kind] of rows(INDEX)) {
    write(path.join(paneIndexDir(), entry), '')
    const id = entry.split('.')[1]
    if (kind === 'a seat marker') write(path.join(seatsDir(id), 'dctr-explore-1.json'), JSON.stringify(SEAT))
    if (kind === 'a state dir with no seats dir') fs.mkdirSync(stateDir(id), { recursive: true })
    if (kind === 'an unparseable seat marker') write(path.join(seatsDir(id), 'bad.json'), '{')
    if (kind === 'a file at its seats dir') write(seatsDir(id), 'x')
  }
})
test('sessionsOfPane(w1:p1) over INDEX returns s1 with its seat, s3 and s5 with none, sorted by id; it leaves out s2, whose index entry it removes, s6, whose seats cannot be listed, and w2:p1\'s s4', () => {
  const dir = fresh()
  plantIndex(dir)
  inState(dir, () => {
    assert.deepStrictEqual([...sessionsOfPane('w1:p1')].sort((a, b) => a.id.localeCompare(b.id)), [{ id: 's1', seats: [SEAT] }, { id: 's3', seats: [] }, { id: 's5', seats: [] }])
    assert.deepStrictEqual(fs.readdirSync(paneIndexDir()).sort(), ['w1_p1.s1', 'w1_p1.s3', 'w1_p1.s5', 'w1_p1.s6', 'w2_p1.s4'])
  })
})
test('sessionsOfPane is [] with no index dir', () => {
  inState(fresh(), () => assert.deepStrictEqual(sessionsOfPane('w1:p1'), []))
})
test('fixture proof: plantIndex leaves 6 index entries, state dirs for every session but s2, s6\'s seats a file and s5\'s marker unparseable, read without sessionsOfPane', () => {
  const dir = fresh()
  plantIndex(dir)
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'dctr-by-pane')).sort(), Object.keys(INDEX).sort())
  assert.deepStrictEqual(['s1', 's2', 's3', 's4', 's5', 's6'].filter((s) => fs.existsSync(path.join(dir, `dctr-${s}`))), ['s1', 's3', 's4', 's5', 's6'])
  assert.equal(fs.statSync(path.join(dir, 'dctr-s6/seats')).isFile(), true)
  assert.throws(() => JSON.parse(fs.readFileSync(path.join(dir, 'dctr-s5/seats/bad.json'), 'utf8')), SyntaxError)
})

// ---------------------------------------------------------------- movedGateNames, writeDetachedGate

test('movedGateNames(s1) is [] with no gates dir; over s1.dctr-gate-1.json (parseable), s1.dctr-gate-2.json (not), s10.dctr-gate-3.json and s1.notes.txt it is dctr-gate-1 and dctr-gate-2, sorted', () => {
  inState(fresh(), () => {
    assert.deepStrictEqual(movedGateNames('s1'), [])
    write(path.join(gatesDir(), 's1.dctr-gate-1.json'), '{}'); write(path.join(gatesDir(), 's1.dctr-gate-2.json'), '{')
    write(path.join(gatesDir(), 's10.dctr-gate-3.json'), '{}'); write(path.join(gatesDir(), 's1.notes.txt'), '')
    assert.deepStrictEqual([...movedGateNames('s1')].sort(), ['dctr-gate-1', 'dctr-gate-2'])
  })
})
test('movedGateNames throws ENOTDIR with a file at the gates dir', () => {
  inState(fresh(), () => {
    write(gatesDir(), 'x')
    assert.throws(() => movedGateNames('s1'), { code: 'ENOTDIR' })
  })
})

test('writeDetachedGate(s1, /o/out, red-team) in a new session returns <seats>/dctr-gate-1.json and writes there the detached gate marker with no tab or pane', () => {
  inState(fresh(), () => {
    const marker = writeDetachedGate('s1', '/o/out', 'red-team')
    assert.equal(marker, path.join(seatsDir('s1'), 'dctr-gate-1.json'))
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(marker, 'utf8')), { agent: 'dctr-gate-1', role: 'gate', n: 1, tabId: '', paneId: '', file: '/o/out', label: 'red-team', detached: true })
    assert.deepStrictEqual(fs.readdirSync(seatsDir('s1')), ['dctr-gate-1.json'])
  })
})
test('writeDetachedGate(s1) with seat dctr-gate-1 live, moved gate s1.dctr-gate-2 and a file dctr-gate-3.json whose agent is dctr-explore-1 returns dctr-gate-4.json, leaving dctr-gate-3.json as it was', () => {
  inState(fresh(), () => {
    write(path.join(seatsDir('s1'), 'dctr-gate-1.json'), JSON.stringify({ agent: 'dctr-gate-1', role: 'gate' }))
    write(path.join(seatsDir('s1'), 'dctr-gate-3.json'), JSON.stringify({ agent: 'dctr-explore-1' }))
    write(path.join(gatesDir(), 's1.dctr-gate-2.json'), '{}')
    const marker = writeDetachedGate('s1', '/o/out', 'red-team')
    assert.equal(marker, path.join(seatsDir('s1'), 'dctr-gate-4.json'))
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(marker, 'utf8')), { agent: 'dctr-gate-4', role: 'gate', n: 4, tabId: '', paneId: '', file: '/o/out', label: 'red-team', detached: true })
    assert.equal(fs.readFileSync(path.join(seatsDir('s1'), 'dctr-gate-3.json'), 'utf8'), JSON.stringify({ agent: 'dctr-explore-1' }))
  })
})
test('writeDetachedGate returns null with a file at the session\'s seats dir, and with a file at the gates dir', () => {
  inState(fresh(), () => {
    write(seatsDir('s1'), 'x')
    assert.equal(writeDetachedGate('s1', '/o/out', 'red-team'), null)
    write(gatesDir(), 'x')
    assert.equal(writeDetachedGate('s2', '/o/out', 'red-team'), null)
  })
})

// ---------------------------------------------------------------- sideColumnReason

test('sideColumnReason with no panes or gates dir is "the layout could not be read"', () => {
  inState(fresh(), () => assert.equal(sideColumnReason(), 'the layout could not be read'))
})
test('sideColumnReason names an unparseable interactive pane marker with its parse error, and a panes dir that is a file with its listing error', () => {
  inState(fresh(), () => {
    const bad = path.join(panesDir(), 'p.json')
    write(bad, '{')
    assert.equal(sideColumnReason(), `${bad}: ${parseError('{')}`)
  })
  inState(fresh(), () => {
    write(panesDir(), 'x')
    assert.equal(sideColumnReason(), readdirError(panesDir()))
  })
})
test('sideColumnReason names an unparseable moved gate marker, and a gates dir that is a file as "moved gates could not be listed (<error>)"', () => {
  inState(fresh(), () => {
    const bad = path.join(gatesDir(), 's1.dctr-gate-1.json')
    write(bad, '{')
    assert.equal(sideColumnReason(), `moved gate marker(s) could not be read: ${bad}`)
  })
  inState(fresh(), () => {
    write(gatesDir(), 'x')
    assert.equal(sideColumnReason(), `moved gates could not be listed (${readdirError(gatesDir())})`)
  })
})

// ---------------------------------------------------------------- dropGoneGates, answers injected as dctr-host's gateAnswer gives them

// Moved gate markers, each with the answer the injected answerOf gives for it.
const GATES = {
  's1.dctr-gate-1.json': [{ agent: 'dctr-gate-1', tabId: '', paneId: 'w1:p1' }, 'not_found'],
  's1.dctr-gate-2.json': [{ agent: 'dctr-gate-2', tabId: '', paneId: 'w1:p2' }, 'found'],
  's1.dctr-gate-3.json': [{ agent: 'dctr-gate-3', tabId: '', paneId: 'w1:p3' }, 'failed'],
  's2.dctr-gate-1.json': [{ agent: 'dctr-gate-1', tabId: 'w1:t4', paneId: 'w1:p9' }, 'not_found'],
}
const plantGates = () => { for (const [f, [m]] of rows(GATES)) write(path.join(gatesDir(), f), JSON.stringify(m)) }
test('dropGoneGates over GATES and an unparseable bad.json removes the two answered not_found, logs one dropped line each naming the tab or else the pane, keeps found, failed and bad.json, and asks answerOf once per parseable marker with its moved name; logs and calls sorted', () => {
  inState(fresh(), () => {
    plantGates()
    write(path.join(gatesDir(), 'bad.json'), '{')
    const logs = [], asked = []
    dropGoneGates((m) => logs.push(m), (g) => { asked.push(g); return GATES[g.moved][1] })
    assert.deepStrictEqual(logs.sort(), ['dropped moved gate s1.dctr-gate-1.json: w1:p1 is gone', 'dropped moved gate s2.dctr-gate-1.json: w1:t4 is gone'])
    assert.deepStrictEqual(asked.sort((a, b) => a.moved.localeCompare(b.moved)), rows(GATES).map(([f, [m]]) => ({ ...m, moved: f })))
    assert.deepStrictEqual(fs.readdirSync(gatesDir()).sort(), ['bad.json', 's1.dctr-gate-2.json', 's1.dctr-gate-3.json'])
  })
})
test('dropGoneGates keeps a gate answered not_found whose file the answer rewrote to another pane, and logs nothing for one whose file the answer removed', () => {
  inState(fresh(), () => {
    write(path.join(gatesDir(), 's1.dctr-gate-1.json'), JSON.stringify({ tabId: '', paneId: 'w1:p1' }))
    write(path.join(gatesDir(), 's1.dctr-gate-2.json'), JSON.stringify({ tabId: '', paneId: 'w1:p2' }))
    const logs = []
    dropGoneGates((m) => logs.push(m), (g) => {
      const file = path.join(gatesDir(), g.moved)
      if (g.paneId === 'w1:p1') fs.writeFileSync(file, JSON.stringify({ tabId: '', paneId: 'w1:pNew' }))
      else fs.rmSync(file)
      return 'not_found'
    })
    assert.deepStrictEqual(logs, [])
    assert.deepStrictEqual(fs.readdirSync(gatesDir()), ['s1.dctr-gate-1.json'])
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(gatesDir(), 's1.dctr-gate-1.json'), 'utf8')), { tabId: '', paneId: 'w1:pNew' })
  })
})
test('dropGoneGates with every gate found takes no lock and logs nothing; with no gates dir it asks nothing and logs nothing', () => {
  inState(fresh(), () => {
    plantGates()
    const logs = []
    dropGoneGates((m) => logs.push(m), () => 'found')
    assert.deepStrictEqual(logs, [])
    assert.equal(fs.existsSync(path.join(gatesDir(), 'placement.lock')), false)
    assert.equal(fs.readdirSync(gatesDir()).length, 4)
  })
  inState(fresh(), () => {
    const logs = [], asked = []
    dropGoneGates((m) => logs.push(m), (g) => { asked.push(g); return 'not_found' })
    assert.deepStrictEqual([logs, asked], [[], []])
  })
})
test('dropGoneGates with a file at the gates dir logs "moved gates could not be listed (<error>); dropping none" and asks nothing', () => {
  inState(fresh(), () => {
    write(gatesDir(), 'x')
    const logs = [], asked = []
    dropGoneGates((m) => logs.push(m), (g) => { asked.push(g); return 'not_found' })
    assert.deepStrictEqual([logs, asked], [[`moved gates could not be listed (${readdirError(gatesDir())}); dropping none`], []])
  })
})
test('fixture proof: plantGates writes 4 markers whose answers are 2 not_found, 1 found and 1 failed, the tab gate s2.dctr-gate-1 naming tab w1:t4, read without dropGoneGates', () => {
  inState(fresh(), () => {
    plantGates()
    assert.deepStrictEqual(fs.readdirSync(gatesDir()).sort(), Object.keys(GATES).sort())
    assert.deepStrictEqual(rows(GATES).map(([, [, a]]) => a).sort(), ['failed', 'found', 'not_found', 'not_found'])
    assert.equal(JSON.parse(fs.readFileSync(path.join(gatesDir(), 's2.dctr-gate-1.json'), 'utf8')).tabId, 'w1:t4')
  })
})

// ---------------------------------------------------------------- record line count, session start, turn end

const LINES = { 'a\\nb\\n': ['a\nb\n', 2], 'a\\nb': ['a\nb', 2], 'a\\n\\n': ['a\n\n', 2], '\\n': ['\n', 1], 'the empty string': ['', 1] }
test('recordLineCount is 2 for a\\nb\\n, a\\nb and a\\n\\n, and 1 for \\n and for the empty string', () => {
  const dir = fresh()
  for (const [name, [text, n]] of rows(LINES)) {
    const f = path.join(dir, `${Object.keys(LINES).indexOf(name)}.md`)
    fs.writeFileSync(f, text)
    assert.equal(recordLineCount(f), n, name)
  }
})
test('recordLineCount throws ENOENT for a missing record', () => {
  assert.throws(() => recordLineCount(path.join(fresh(), 'none.md')), { code: 'ENOENT' })
})

test('sessionStartFile(record) is <TMPDIR>/dctr-autocycle/start-<first 16 hex of sha1 of the resolved path>, the same for the path given relative to the cwd', () => {
  const dir = fresh(), rec = path.join(dir, 'r.md')
  inState(dir, () => {
    const want = path.join(dir, 'dctr-autocycle', `start-${crypto.createHash('sha1').update(rec).digest('hex').slice(0, 16)}`)
    assert.equal(sessionStartFile(rec), want)
    assert.equal(sessionStartFile(path.relative(process.cwd(), rec)), want)
  })
})
test('writeSessionStart over a 3-line record writes 3 to sessionStartFile, which sessionStartLine reads back as 3', () => {
  const dir = fresh(), rec = path.join(dir, 'r.md')
  fs.writeFileSync(rec, '- State: Open\n- a\n- b\n')
  inState(dir, () => {
    writeSessionStart(rec)
    assert.equal(fs.readFileSync(sessionStartFile(rec), 'utf8'), '3')
    assert.equal(sessionStartLine(rec), 3)
  })
})
// Session start file contents, each read by sessionStartLine as 0.
const STARTS = { 'no file': null, 'a string "3"': '"3"', '2.5': '2.5', 'unparseable': '{', 'null': 'null' }
test('sessionStartLine is 0 for no file, a string "3", 2.5, unparseable text and null', () => {
  for (const [name, text] of rows(STARTS)) {
    const dir = fresh(), rec = path.join(dir, 'r.md')
    inState(dir, () => {
      if (text !== null) write(sessionStartFile(rec), text)
      assert.equal(sessionStartLine(rec), 0, name)
    })
  }
})
test('writeSessionStart for a missing record throws ENOENT and writes no start file', () => {
  const dir = fresh(), rec = path.join(dir, 'none.md')
  inState(dir, () => {
    assert.throws(() => writeSessionStart(rec), { code: 'ENOENT' })
    assert.equal(fs.existsSync(sessionStartFile(rec)), false)
  })
})

test('turnEndFile(s1) is <TMPDIR>/dctr-autocycle/turn-end-s1.json; writeTurnEnd(s1, a relative path to a 2-line record) writes { record: its resolved path, line: 2 }', () => {
  const dir = fresh(), rec = path.join(dir, 'r.md')
  fs.writeFileSync(rec, 'a\nb\n')
  inState(dir, () => {
    assert.equal(turnEndFile('s1'), path.join(dir, 'dctr-autocycle', 'turn-end-s1.json'))
    writeTurnEnd('s1', path.relative(process.cwd(), rec))
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(turnEndFile('s1'), 'utf8')), { record: rec, line: 2 })
  })
})
// Turn end file contents for session s1 and record r.md, with turnEndLine(s1, r.md)'s answer.
const TURN_ENDS = {
  'r.md at line 4': [(rec) => JSON.stringify({ record: rec, line: 4 }), 4],
  'another record at line 4': [(rec) => JSON.stringify({ record: `${rec}.other`, line: 4 }), 0],
  'r.md at line 2.5': [(rec) => JSON.stringify({ record: rec, line: 2.5 }), 0],
  'r.md at line "4"': [(rec) => JSON.stringify({ record: rec, line: '4' }), 0],
  'unparseable': [() => '{', 0],
  'no file': [null, 0],
}
test('turnEndLine(s1, r.md) is 4 for a turn end naming r.md at line 4, and 0 for one naming another record, line 2.5, line "4", unparseable text and no file', () => {
  for (const [name, [text, want]] of rows(TURN_ENDS)) {
    const dir = fresh(), rec = path.join(dir, 'r.md')
    inState(dir, () => {
      if (text) write(turnEndFile('s1'), text(rec))
      assert.equal(turnEndLine('s1', rec), want, name)
    })
  }
})

// ---------------------------------------------------------------- claimHeld (cycle selftest clause 1l)

// Claim files, each with whether claimHeld reads it as held.
const CLAIMS = {
  'this process\'s pid': [JSON.stringify({ pid: process.pid, pane: 'w1:p1' }), true],
  'a dead pid': [JSON.stringify({ pid: Number(DEAD_PID) }), false],
  'no pid': ['{}', false],
  'unparseable': ['{', false],
  'no claim file': [null, false],
}
test('claimHeld (cycle selftest clause 1l): held for a claim naming this process\'s pid, not for a dead pid, no pid, unparseable text or no claim file', () => {
  const dir = fresh()
  for (const [name, [text, want]] of rows(CLAIMS)) {
    const f = path.join(dir, `${Object.keys(CLAIMS).indexOf(name)}.claim`)
    if (text !== null) fs.writeFileSync(f, text)
    assert.equal(claimHeld(f), want, name)
  }
})

// ---------------------------------------------------------------- appendPaused, pauseMessageOnce, alertPaused with no pane

const HEAD = '- State: Open\n- auto-cycle: on cap 10 tier 60%\n- auto-cycle: warned s 60%'
const R7R = 'waiting for your permission approval'
test('appendPaused (cycle selftest clause 1k) on a record not ending in a newline: Claude API error: one is written on a line of its own, Claude API error: two is not, x two is', () => {
  const dir = fresh(), rec = path.join(dir, 'r.md')
  fs.writeFileSync(rec, HEAD)
  inState(dir, () => {
    assert.deepStrictEqual([appendPaused(rec, 'Claude API error: one'), appendPaused(rec, 'Claude API error: two'), appendPaused(rec, 'x two')], [{ written: true }, { written: false }, { written: true }])
  })
  assert.equal(fs.readFileSync(rec, 'utf8'), `${HEAD}\n- auto-cycle paused: Claude API error: one\n- auto-cycle paused: x two\n`)
})
test('appendPaused given session s1 tags the R7 waiting for your permission approval with [session s1] and leaves the R10 could not cycle: handoff not written untagged', () => {
  const dir = fresh(), rec = path.join(dir, 'r.md')
  fs.writeFileSync(rec, `${HEAD}\n`)
  inState(dir, () => {
    assert.deepStrictEqual([appendPaused(rec, R7R, 's1'), appendPaused(rec, 'could not cycle: handoff not written', 's1')], [{ written: true }, { written: true }])
  })
  assert.equal(fs.readFileSync(rec, 'utf8'), `${HEAD}\n- auto-cycle paused: ${R7R} [session s1]\n- auto-cycle paused: could not cycle: handoff not written\n`)
})
test('appendPaused (cycle selftest clause 1w) for session s-rb62 behind a standing R7: a turn end naming another record at line 99 writes nothing, one written by writeTurnEnd for this record writes the R7', () => {
  const dir = fresh(), rec = path.join(dir, 'b.md')
  fs.writeFileSync(rec, `${HEAD}\n- auto-cycle paused: ${R7R}\n`)
  inState(dir, () => {
    write(turnEndFile('s-rb62'), JSON.stringify({ record: path.join(dir, 'a.md'), line: 99 }))
    const other = appendPaused(rec, R7R, 's-rb62')
    writeTurnEnd('s-rb62', rec)
    const same = appendPaused(rec, R7R, 's-rb62')
    assert.deepStrictEqual([other, same], [{ written: false }, { written: true }])
  })
  assert.equal(fs.readFileSync(rec, 'utf8'), `${HEAD}\n- auto-cycle paused: ${R7R}\n- auto-cycle paused: ${R7R} [session s-rb62]\n`)
})
test('appendPaused throws ENOENT for a missing record', () => {
  const dir = fresh()
  inState(dir, () => assert.throws(() => appendPaused(path.join(dir, 'none.md'), R7R), { code: 'ENOENT' }))
})

const F1 = `${HEAD}\n- auto-cycle paused: could not cycle: handoff not written\n`
test('alertPaused with no pane and pauseMessageOnce (cycle selftest clauses 1s and 1s2): behind a session start written after the R10 line, both give nothing; after an R7 line is appended, alertPaused is true and the message is the R7 alone; called again, false and null', () => {
  const dir = fresh(), rec = path.join(dir, 'r.md')
  fs.writeFileSync(rec, F1)
  inState(dir, () => {
    writeSessionStart(rec)
    const first = [alertPaused({ recordPath: rec, repo: 'proj', phase: 'e8-fixture', paneId: null }), pauseMessageOnce(rec)]
    fs.appendFileSync(rec, `- auto-cycle paused: ${R7R}\n`)
    const second = [alertPaused({ recordPath: rec, repo: 'proj', phase: 'e8-fixture', paneId: null }), pauseMessageOnce(rec)]
    const third = [alertPaused({ recordPath: rec, repo: 'proj', phase: 'e8-fixture', paneId: null }), pauseMessageOnce(rec)]
    assert.deepStrictEqual([first, second, third], [[false, null], [true, `doctrine auto-cycle paused: ${R7R}. approve or deny in the pane`], [false, null]])
  })
})
test('pauseMessageOnce (cycle selftest clause 2c7) after alertPaused with no pane has raised the typer\'s pause still shows its message, once', () => {
  const dir = fresh(), rec = path.join(dir, 'r.md')
  fs.writeFileSync(rec, `${HEAD}\n- auto-cycle paused: resume typed twice, no reply from the new session\n`)
  inState(dir, () => {
    assert.deepStrictEqual([alertPaused({ recordPath: rec, repo: 'proj', phase: 'e8-fixture', paneId: null }), pauseMessageOnce(rec), pauseMessageOnce(rec)],
      [true, 'doctrine auto-cycle paused: resume typed twice, no reply from the new session. check the pane', null])
  })
})
test('pauseMessageOnce and alertPaused with no pane, given session s1, skip an R7 tagged [session s2]; given s2 they show and raise it', () => {
  const dir = fresh(), rec = path.join(dir, 'r.md')
  fs.writeFileSync(rec, `${HEAD}\n- auto-cycle paused: ${R7R} [session s2]\n`)
  inState(dir, () => {
    const s1 = [alertPaused({ recordPath: rec, repo: 'proj', phase: 'p', paneId: null, sessionId: 's1' }), pauseMessageOnce(rec, 's1')]
    const s2 = [alertPaused({ recordPath: rec, repo: 'proj', phase: 'p', paneId: null, sessionId: 's2' }), pauseMessageOnce(rec, 's2')]
    assert.deepStrictEqual([s1, s2], [[false, null], [true, `doctrine auto-cycle paused: ${R7R}. approve or deny in the pane`]])
  })
})
test('fixture proof: F1 ends in the R10 paused line, its 4 lines counted without recordLineCount, and HEAD holds no paused line, read without the unit', () => {
  assert.deepStrictEqual(F1.split('\n').filter(Boolean).length, 4)
  assert.equal(F1.split('\n').filter(Boolean).at(-1), '- auto-cycle paused: could not cycle: handoff not written')
  assert.equal(HEAD.includes('paused'), false)
})
