// node:test suite over cases of hooks/dctr-state.mjs's own exports, the lock protocol it re-exports from
// dctr-locks.mjs being tested in hooks/dctr-locks.test.mjs and the files that file's header names. Each export is
// called in process with the arguments its call sites in hooks/*.mjs pass: the placement lock (withPlacementLock), the
// codex job reader (codexStateDir, codexJobScan, codexJobRecords), the pane index (paneIndexDir, indexPaneSession,
// sessionsOfPane), the gate markers (movedGateNames, writeDetachedGate, sideColumnReason, dropGoneGates with an
// injected answer), and the auto-cycle files (recordLineCount, sessionStartFile, writeSessionStart, sessionStartLine,
// turnEndFile, writeTurnEnd, turnEndLine, appendPaused given a session or a missing record, and pauseMessageOnce and
// alertPaused given no pane and a pause tagged with a session). No process is spawned, git and herdr are never run:
// every test that writes state points TMPDIR and CLAUDE_CONFIG_DIR at a fresh dir under one temp root, removed at
// exit. The calls that always exec a binary (herdrText, hostExec, publishToken, waitReady, alertPaused given a pane,
// standDown's exit, treeHash) and the dropGoneGates lock wait, whose holder is a live child process, are in
// hooks/dctr-state.integration.test.mjs. "A live pid not ours" is this process's parent, proved alive without the
// unit. Every return is compared whole; a return whose order is readdir's is sorted first, and the title says so.
// Every loop and fixture proof over a table reads it through rows(), which fails on an empty table, and every fixture
// is proved as data without the unit. Titles name the inputs their test runs and the outcome asserted for them,
// nothing beyond those inputs.
//
// The cycle unit's tests, hooks/dctr-cycle.test.mjs and hooks/dctr-cycle.integration.test.mjs, also call
// writeSessionStart, sessionStartFile, turnEndFile, writeTurnEnd, appendPaused, claimHeld, alertPaused, pauseMessageOnce
// and treeHash, and carry these cases under the clause ids of the deleted hooks/dctr-cycle.selftest.mjs, which are
// named here and not copied: 1k (appendPaused on a record with no final newline, and its dedup), 1l (claimHeld),
// 1m, 1m2, 1n and 1o (treeHash), 1s and 1s2 (alertPaused and pauseMessageOnce behind a recorded session start), 1w
// (appendPaused behind a turn end) and 2c7 (pauseMessageOnce after a typer pause has been raised).
//
// The other exports of dctr-state.mjs are carried by landed test files (each line names the file, then the
// dctr-state.mjs names it imports that are not dctr-locks.mjs's):
//   dctr-pane.test.mjs: HERDR_TIMEOUT_MS, interactivePanes, isPaneNotFound, liveSeatsPartial, panesDir, reserveMarker,
//     seatsDir, sideOccupants, writeMarker
//   dctr-pane.integration.test.mjs: herdr, panesDir, stateDir
//   dctr-seat.integration.test.mjs: liveWork, sideOccupants
//   dctr-gate.test.mjs: movedGatePath
//   dctr-lane.test.mjs: isTabNotFound, modeFile
//   dctr-send.test.mjs: autoCycleDir, paneClaimHeld, writeMarker, restoreFile, restored, stateDir, handoffLanded,
//     appendRecordLine
//   dctr-lanewatch.integration.test.mjs: modeFile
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
  withPlacementLock, LOCK_TIMEOUT,
  codexStateDir, codexJobScan, codexJobRecords, paneIndexDir, indexPaneSession, sessionsOfPane, movedGateNames,
  writeDetachedGate, sideColumnReason, dropGoneGates, recordLineCount, sessionStartFile, writeSessionStart,
  sessionStartLine, turnEndFile, writeTurnEnd, turnEndLine, appendPaused, pauseMessageOnce, alertPaused,
  stateDir, seatsDir, gatesDir, panesDir,
} from './dctr-state.mjs'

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

const LIVE_OTHER = String(process.ppid)

// ---------------------------------------------------------------- withPlacementLock

// A lock already in place, as another holder leaves it: its pid file holding `pid` (none for null), aged `ageMs`.
const plantLock = (dir, pid, ageMs) => {
  const lock = path.join(dir, 'placement.lock')
  fs.mkdirSync(lock, { recursive: true })
  if (pid !== null) fs.writeFileSync(path.join(lock, 'pid'), pid)
  const t = new Date(Date.now() - ageMs)
  fs.utimesSync(lock, t, t)
  return lock
}
test('withPlacementLock(session, fn) runs fn holding <TMPDIR>/dctr-<session>/placement.lock and returns its value; with that lock held by a live pid not ours and 300ms it throws code LOCK_TIMEOUT naming dctr-<session>', () => {
  const dir = fresh()
  inState(dir, () => {
    let seen = null
    assert.equal(withPlacementLock('s1', () => { seen = fs.existsSync(path.join(dir, 'dctr-s1', 'placement.lock', 'pid')); return 'placed' }), 'placed')
    assert.equal(seen, true)
    plantLock(path.join(dir, 'dctr-s2'), LIVE_OTHER, 0)
    assert.throws(() => withPlacementLock('s2', () => 'never', 300), { code: LOCK_TIMEOUT, message: 'lock on dctr-s2 timed out after 300ms' })
  })
})
test('fixture proof: process.kill(<this process\'s parent pid>, 0) does not throw, and plantLock(<dir>/dctr-s2, that pid, 0) leaves <dir>/dctr-s2/placement.lock with a pid file holding it, read without withPlacementLock', () => {
  assert.doesNotThrow(() => process.kill(Number(LIVE_OTHER), 0))
  const dir = fresh(), lock = plantLock(path.join(dir, 'dctr-s2'), LIVE_OTHER, 0)
  assert.equal(lock, path.join(dir, 'dctr-s2', 'placement.lock'))
  assert.equal(fs.readFileSync(path.join(lock, 'pid'), 'utf8'), LIVE_OTHER)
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
  for (const [ws, jobs] of rows(JOBS)) {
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
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'dctr-by-pane')).sort(), rows(INDEX).map(([k]) => k).sort())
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
// A regular file at <gates>/placement.lock is what a lock taken there would wait on: withDirLock cannot make its
// directory, and dropGoneGates would log "moved gates not dropped (...)" once the wait ran out.
const lockInTheWay = () => write(path.join(gatesDir(), 'placement.lock'), 'not a lock')
test('dropGoneGates with every gate found, and a regular file at <gates>/placement.lock, logs nothing and leaves that file and the four markers; with no gates dir it asks nothing and logs nothing', () => {
  inState(fresh(), () => {
    plantGates(); lockInTheWay()
    const logs = []
    dropGoneGates((m) => logs.push(m), () => 'found')
    assert.deepStrictEqual(logs, [])
    assert.equal(fs.readFileSync(path.join(gatesDir(), 'placement.lock'), 'utf8'), 'not a lock')
    assert.equal(fs.readdirSync(gatesDir()).length, 5)
  })
  inState(fresh(), () => {
    const logs = [], asked = []
    dropGoneGates((m) => logs.push(m), (g) => { asked.push(g); return 'not_found' })
    assert.deepStrictEqual([logs, asked], [[], []])
  })
})
test('fixture proof: with lockInTheWay planted, mkdir of <gates>/placement.lock throws EEXIST and the file is regular, read without dropGoneGates or withDirLock', () => {
  inState(fresh(), () => {
    lockInTheWay()
    const lock = path.join(gatesDir(), 'placement.lock')
    assert.equal(fs.statSync(lock).isFile(), true)
    assert.throws(() => fs.mkdirSync(lock), { code: 'EEXIST' })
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
    assert.deepStrictEqual(fs.readdirSync(gatesDir()).sort(), rows(GATES).map(([k]) => k).sort())
    assert.deepStrictEqual(rows(GATES).map(([, [, a]]) => a).sort(), ['failed', 'found', 'not_found', 'not_found'])
    assert.equal(JSON.parse(fs.readFileSync(path.join(gatesDir(), 's2.dctr-gate-1.json'), 'utf8')).tabId, 'w1:t4')
  })
})

// ---------------------------------------------------------------- record line count, session start, turn end

const LINES = { 'a\\nb\\n': ['a\nb\n', 2], 'a\\nb': ['a\nb', 2], 'a\\n\\n': ['a\n\n', 2], '\\n': ['\n', 1], 'the empty string': ['', 1] }
test('recordLineCount is 2 for a\\nb\\n, a\\nb and a\\n\\n, and 1 for \\n and for the empty string', () => {
  const dir = fresh()
  for (const [i, [name, [text, n]]] of rows(LINES).entries()) {
    const f = path.join(dir, `${i}.md`)
    fs.writeFileSync(f, text)
    assert.equal(recordLineCount(f), n, name)
  }
})
test('recordLineCount throws ENOENT for a missing record', () => {
  assert.throws(() => recordLineCount(path.join(fresh(), 'none.md')), { code: 'ENOENT' })
})
test('fixture proof: each LINES row\'s name spells its text with \\n for each newline, and its count is the text\'s newline-separated pieces less a final empty one, read without recordLineCount', () => {
  assert.deepStrictEqual(rows(LINES).map(([name, [text, n]]) => [name === 'the empty string' ? text === '' : name === text.replaceAll('\n', '\\n'), text.split('\n').length - (text.endsWith('\n') ? 1 : 0) === n]),
    rows(LINES).map(() => [true, true]))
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
test('fixture proof: the STARTS rows are no file, the JSON string "3", the number 2.5, text JSON.parse refuses and JSON null, none an integer, read without sessionStartLine', () => {
  assert.deepStrictEqual(rows(STARTS).map(([name, text]) => [name, text === null ? 'no file' : text === '{' ? parseError(text) : JSON.parse(text)]),
    [['no file', 'no file'], ['a string "3"', '3'], ['2.5', 2.5], ['unparseable', parseError('{')], ['null', null]])
  assert.throws(() => JSON.parse('{'), SyntaxError)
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

test('fixture proof: of the TURN_ENDS rows for record /r/r.md, the one read 4 names /r/r.md at the integer line 4, and the rest name another record, line 2.5, the string "4", text JSON.parse refuses, or no file, read without turnEndLine', () => {
  const rec = '/r/r.md'
  assert.deepStrictEqual(rows(TURN_ENDS).map(([name, [text, want]]) => [name, text ? (name === 'unparseable' ? parseError(text(rec)) : JSON.parse(text(rec))) : 'no file', want]), [
    ['r.md at line 4', { record: rec, line: 4 }, 4],
    ['another record at line 4', { record: `${rec}.other`, line: 4 }, 0],
    ['r.md at line 2.5', { record: rec, line: 2.5 }, 0],
    ['r.md at line "4"', { record: rec, line: '4' }, 0],
    ['unparseable', parseError('{'), 0],
    ['no file', 'no file', 0],
  ])
})

// ---------------------------------------------------------------- appendPaused, pauseMessageOnce, alertPaused with no pane

const HEAD = '- State: Open\n- auto-cycle: on cap 10 tier 60%\n- auto-cycle: warned s 60%'
const R7R = 'waiting for your permission approval'
test('appendPaused given session s1 tags the R7 waiting for your permission approval with [session s1] and leaves the R10 could not cycle: handoff not written untagged', () => {
  const dir = fresh(), rec = path.join(dir, 'r.md')
  fs.writeFileSync(rec, `${HEAD}\n`)
  inState(dir, () => {
    assert.deepStrictEqual([appendPaused(rec, R7R, 's1'), appendPaused(rec, 'could not cycle: handoff not written', 's1')], [{ written: true }, { written: true }])
  })
  assert.equal(fs.readFileSync(rec, 'utf8'), `${HEAD}\n- auto-cycle paused: ${R7R} [session s1]\n- auto-cycle paused: could not cycle: handoff not written\n`)
})
test('appendPaused throws ENOENT for a missing record', () => {
  const dir = fresh()
  inState(dir, () => assert.throws(() => appendPaused(path.join(dir, 'none.md'), R7R), { code: 'ENOENT' }))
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
test('fixture proof: HEAD holds no paused line, read without the unit', () => {
  assert.equal(HEAD.includes('paused'), false)
})
