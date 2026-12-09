// node:test fast suite for hooks/dctr-send.mjs, the sender, run in process with no child process, no git and no herdr.
// The sender exports nothing and runs when loaded (E20-R15), so this file tests the decisions it imports and calls,
// each called with the argument shapes the sender passes them: from dctr-state.mjs paneClaimHeld (the pane id and the
// sender's own claim file, sender-<pid>.<paneToken>.claim under autoCycleDir), writeMarker, restoreFile, restored,
// stateDir, handoffLanded (only where it answers without git: no warning time, a handoff older than the warning, a
// handoff that does not exist, and a lane with no .git above it), appendRecordLine, takeRunLock, ownsRunLock,
// releaseRunLock and sleepMs; from dctr-run.mjs laneOf, parseLimits, parseWakeLines, runRole and runRoot (called with
// no argument, as the sender calls them, under the environment and cwd the test sets); followKickoff from
// dctr-kickoff.mjs given repoOf's answer, as the sender's recordOf builds the call; repoOf, sessionWarned, pauseCode,
// READY_STATUSES and RESUME_LINE from dctr-pauses.mjs; transcriptEntries from dctr-typerstep.mjs; paneToken from
// dctr-naming.mjs; hostFor from dctr-host.mjs, whose laneReading (with the note the sender passes) and runLine it calls,
// here on a herdr-core host whose hc get is replaced in process (the seam's own tests are in hooks/dctr-host.test.mjs). It also holds the fixture proofs of hooks/dctr-send.selftest.mjs that need no process (clause 3i,
// beside clause 2s, which it proves). Everything the sender does as a process, and every proof that needs a process,
// git or the herdr shim, is in hooks/dctr-send.integration.test.mjs. Files go under a temp directory this file makes,
// sets as TMPDIR and removes. Every module-scope table, emptied, trips a test. A title names the case its fixture
// belongs to and the answer the test asserts for that fixture, nothing beyond those inputs; a title starting with an
// old clause id ("clause 2s:") ports that clause of hooks/dctr-send.selftest.mjs.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID; deleted as every send suite does.
delete process.env.HC_TERMINAL_ID
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  autoCycleDir, paneClaimHeld, writeMarker, restoreFile, restored, stateDir, handoffLanded, appendRecordLine, sleepMs,
  takeRunLock, releaseRunLock, ownsRunLock,
} from './dctr-state.mjs'
import { laneOf, parseLimits, parseWakeLines, runRole, runRoot } from './dctr-run.mjs'
import { followKickoff } from './dctr-kickoff.mjs'
import { hostFor } from './dctr-host.mjs'
import { repoOf, sessionWarned, pauseCode, pausedLine, pauseReason, READY_STATUSES, RESUME_LINE } from './dctr-pauses.mjs'
import { transcriptEntries } from './dctr-typerstep.mjs'
import { paneToken, PREFIX } from './dctr-naming.mjs'
import { parseRecord } from './dctr-record.mjs'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-send-unit-')))
process.env.TMPDIR = tmp
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t) }
// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Array.isArray(t) ? t : Object.entries(t); assert.ok(r.length > 0, 'the table is empty'); return r }
// No .git entry on the path from f's directory up, checked by its own walk.
const noGitAbove = (f) => { for (let d = path.dirname(f); ; d = path.dirname(d)) { try { fs.lstatSync(path.join(d, '.git')); return false } catch {} if (path.dirname(d) === d) return true } }

const PANE = 'w1:p1'
const NUDGE = 'Read your brief and your held folder, then act on them.'
// The sender's own claim, named as it names it.
const ownClaim = () => path.join(autoCycleDir(), `sender-${process.pid}.${paneToken(PANE)}.claim`)
// A pid no process holds: above every pid the kernel issues, so process.kill answers ESRCH (proved below).
const DEAD = 2147483646
const H = Date.parse('2026-11-08T09:00:00.000Z')
let n = 0
/** A fresh autocycle directory: TMPDIR moved to a new folder for the length of fn. */
const fresh = (fn) => { const was = process.env.TMPDIR, d = path.join(tmp, `t${++n}`); fs.mkdirSync(d); process.env.TMPDIR = d; try { return fn(d) } finally { process.env.TMPDIR = was } }

// ---------------------------------------------------------------- paneToken, writeMarker, paneClaimHeld

const TOKENS = { 'w1:p1': 'w1_p1', 'w9:p9': 'w9_p9', 'w0:p0': 'w0_p0' }
test('paneToken: w1:p1 is w1_p1, w9:p9 is w9_p9 and w0:p0 is w0_p0', () => {
  for (const [pane, want] of rows(TOKENS)) assert.equal(paneToken(pane), want)
})

test('writeMarker on the sender\'s claim with { pid, pane: w1:p1 }: the file reads back as that record, nothing else is left in the directory, and paneClaimHeld(w1:p1) with that claim as except is false while with no except it is true', () => fresh(() => {
  const claim = ownClaim()
  writeMarker(claim, { pid: process.pid, pane: PANE })
  assert.deepEqual(JSON.parse(fs.readFileSync(claim, 'utf8')), { pid: process.pid, pane: PANE })
  assert.deepEqual(fs.readdirSync(autoCycleDir()), [path.basename(claim)])
  assert.equal(paneClaimHeld(PANE, claim), false)
  assert.equal(paneClaimHeld(PANE), true)
}))

test('paneClaimHeld(w1:p1, the sender\'s claim) beside another claim on w1:p1: held when its pid is live, not held when its pid is one no process holds, not held when the live claim names w2:p2', () => {
  assert.throws(() => process.kill(DEAD, 0), { code: 'ESRCH' })
  const cases = [[{ pid: process.pid, pane: PANE }, true], [{ pid: DEAD, pane: PANE }, false], [{ pid: process.pid, pane: 'w2:p2' }, false]]
  for (const [other, want] of rows(cases)) fresh(() => {
    writeMarker(ownClaim(), { pid: process.pid, pane: PANE })
    write(path.join(autoCycleDir(), 'other.claim'), JSON.stringify(other))
    assert.equal(paneClaimHeld(PANE, ownClaim()), want, JSON.stringify(other))
  })
})

test('paneClaimHeld(w1:p1, the sender\'s claim) with a torn claim file, and with the claim directory set write-only: each held; with neither, not held', () => {
  fresh(() => { write(path.join(autoCycleDir(), 'torn.claim'), '{"pid": '); assert.equal(paneClaimHeld(PANE, ownClaim()), true) })
  fresh(() => {
    const dir = autoCycleDir(), claim = ownClaim()
    fs.chmodSync(dir, 0o300)
    try { assert.throws(() => fs.readdirSync(dir), { code: 'EACCES' }); assert.equal(paneClaimHeld(PANE, claim), true) } finally { fs.chmodSync(dir, 0o700) }
  })
  fresh(() => { writeMarker(ownClaim(), { pid: process.pid, pane: PANE }); assert.equal(paneClaimHeld(PANE, ownClaim()), false) })
})

// A claim on the pane with a live pid, readable once: every later read of the file fails with EIO.
function failLaterReads(file) {
  const real = fs.readFileSync, count = { reads: 0 }
  fs.readFileSync = function (f, ...r) {
    if (String(f) === file && ++count.reads > 1) throw Object.assign(new Error('EIO: i/o error, read'), { code: 'EIO' })
    return real.call(this, f, ...r)
  }
  return [count, () => { fs.readFileSync = real }]
}

// The claim file paneClaimHeld reads in clause 2s, found by listing the claim directory; clause 3i reads it again after it.
let twiceFile
test('clause 2s: a live claim on w1:p1 whose file reads cleanly once and fails on any later read: paneClaimHeld counts it held, reading it once', () => fresh(() => {
  const file = twiceFile = path.join(autoCycleDir(), 'other.claim')
  write(file, JSON.stringify({ pid: process.pid, pane: PANE }))
  const [count, undo] = failLaterReads(file)
  let held
  try { held = paneClaimHeld(PANE) } finally { undo() }
  assert.equal(held, true)
  assert.equal(count.reads, 1)
}))

test('clause 3i: without paneClaimHeld, the claim file clause 2s read parses on its first read and fails with EIO on its second', () => {
  const file = twiceFile
  const [, undo] = failLaterReads(file)
  try {
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).pid, process.pid)
    assert.throws(() => fs.readFileSync(file, 'utf8'), { code: 'EIO' })
  } finally { undo() }
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).pid, process.pid)
})

// ---------------------------------------------------------------- restoreFile, restored, stateDir

test('restoreFile(w1:p1) is pane-w1_p1.restored in the autocycle directory; restored(w1:p1, S-next) is true when that file names S-next, false for S, for an empty session, with no file and with a file that does not parse', () => fresh((d) => {
  const rf = restoreFile(PANE)
  assert.equal(rf, path.join(d, `${PREFIX}-autocycle`, 'pane-w1_p1.restored'))
  assert.equal(restored(PANE, 'S-next'), false)
  write(rf, JSON.stringify({ session_id: 'S-next', transcript_path: '/x' }))
  assert.equal(restored(PANE, 'S-next'), true)
  assert.equal(restored(PANE, 'S'), false)
  assert.equal(restored(PANE, ''), false)
  write(rf, '{"session_id":')
  assert.equal(restored(PANE, 'S-next'), false)
}))

test('stateDir(S) is dctr-S under TMPDIR, where the sender reads the gauge latch gauge.json', () => fresh((d) => {
  assert.equal(stateDir('S'), path.join(d, `${PREFIX}-S`))
  assert.equal(path.join(stateDir('S'), 'gauge.json'), path.join(d, 'dctr-S', 'gauge.json'))
}))

// ---------------------------------------------------------------- handoffLanded where it needs no git

/** A lane with no .git: its memory file and a handoff whose mtime is H. */
function lane() {
  const dir = path.join(tmp, `lane${++n}`), handoff = path.join(dir, 'docs/handoffs/h.md'), memory = path.join(dir, 'SESSION_MEMORY.md')
  write(memory, '# memory\n'); write(handoff, 'record: docs/records/a.md\n'); fs.utimesSync(handoff, H / 1000, H / 1000)
  return { dir, handoff, memory }
}
test('handoffLanded on a lane with no .git above it, given timeoutMs 10000: landed with the warning before the handoff; not landed with no warning time (no latch), with the warning after the handoff, or with no handoff file', () => {
  const l = lane()
  assert.equal(noGitAbove(l.handoff), true)
  assert.equal(handoffLanded({ handoffPath: l.handoff, memoryPath: l.memory, warnedAt: H - 60000, timeoutMs: 10000 }), true)
  assert.equal(handoffLanded({ handoffPath: l.handoff, memoryPath: l.memory, warnedAt: null, timeoutMs: 10000 }), false)
  assert.equal(handoffLanded({ handoffPath: l.handoff, memoryPath: l.memory, warnedAt: H + 60000, timeoutMs: 10000 }), false)
  assert.equal(handoffLanded({ handoffPath: path.join(l.dir, 'docs/handoffs/none.md'), memoryPath: l.memory, warnedAt: H - 60000, timeoutMs: 10000 }), false)
})

// ---------------------------------------------------------------- recordOf's calls: repoOf and followKickoff

const kickoff = (h) => `# memory\n\n## Next Session Kickoff\n\nhandoff: ${h} | state: open\n`
function kicked(record = '- State: Open\n- auto-cycle: warned S 20%\n') {
  const dir = path.join(tmp, `kick${++n}`)
  fs.mkdirSync(path.join(dir, '.git'), { recursive: true })
  write(path.join(dir, 'SESSION_MEMORY.md'), kickoff('docs/handoffs/h.md'))
  write(path.join(dir, 'docs/handoffs/h.md'), 'record: docs/records/a.md\n')
  if (record !== null) write(path.join(dir, 'docs/records/a.md'), record)
  return dir
}
const recordOf = (dir) => followKickoff({ projectDir: repoOf(path.join(dir, '.git'), fs.existsSync), read: (f) => fs.readFileSync(f, 'utf8'), exists: fs.existsSync })

test('repoOf(<lane>/.git, fs.existsSync) is the lane holding .git, also from a subdirectory\'s .git path', () => {
  const dir = kicked()
  assert.equal(repoOf(path.join(dir, '.git'), fs.existsSync), dir)
  assert.equal(repoOf(path.join(dir, 'docs', '.git'), fs.existsSync), dir)
})

test('followKickoff from repoOf as the sender\'s recordOf calls it: a lane whose kickoff names a handoff naming an Open record returns the handoff, its header, the record path, the parsed record and Open', () => {
  const dir = kicked(), recordPath = path.join(dir, 'docs/records/a.md')
  assert.deepEqual(recordOf(dir), {
    handoffPath: path.join(dir, 'docs/handoffs/h.md'), header: { phase: null, record: 'docs/records/a.md', wrapper: null }, recordPath,
    record: parseRecord('- State: Open\n- auto-cycle: warned S 20%\n'), state: 'Open',
  })
})

test('followKickoff from repoOf: a lane with no memory file and a lane whose record is gone each return only why', () => {
  const noMem = kicked(); fs.rmSync(path.join(noMem, 'SESSION_MEMORY.md'))
  assert.deepEqual(recordOf(noMem), { why: `could not read the memory file ${path.join(noMem, 'SESSION_MEMORY.md')} (ENOENT)` })
  const noRec = kicked(null)
  assert.deepEqual(recordOf(noRec), { why: `the record docs/records/a.md named by ${path.join(noRec, 'docs/handoffs/h.md')} was not found` })
})

// ---------------------------------------------------------------- the record readers: sessionWarned and pauseCode

const R16 = pausedLine(pauseReason('R16')), R17 = pausedLine(pauseReason('R17', 'herdr could not read the pane'))
test('sessionWarned on a record warning S1 then S: S gives its warned entry, S1 its own, S2 null; on an empty list null', () => {
  const entries = parseRecord('- State: Open\n- auto-cycle: warned S1 20%\n- auto-cycle: warned S 20%\n').entries
  assert.deepEqual(sessionWarned(entries, 'S'), { kind: 'auto-cycle', sub: 'warned', session: 'S', tier: '20%', line: 3 })
  assert.deepEqual(sessionWarned(entries, 'S1'), { kind: 'auto-cycle', sub: 'warned', session: 'S1', tier: '20%', line: 2 })
  assert.equal(sessionWarned(entries, 'S2'), null)
  assert.equal(sessionWarned([], 'S'), null)
})

test('pauseCode on the reason of a parsed R16 paused line is R16, of an R17 line R17, and of unrelated text null', () => {
  const paused = parseRecord(`- auto-cycle: warned S 20%\n${R16}\n${R17}\n`).entries.filter((e) => e.sub === 'paused')
  assert.deepEqual(paused.map((e) => pauseCode(e.reason)), ['R16', 'R17'])
  assert.equal(pauseCode('nothing of the kind'), null)
})

test('READY_STATUSES is idle and done; RESUME_LINE is the resume command the typer types, marked as typed by auto-cycle', () => {
  assert.deepEqual(READY_STATUSES, ['idle', 'done'])
  assert.equal(RESUME_LINE, '/doctrine:doctrine-resume (typed by doctrine auto-cycle, not a ruling)')
})

// ---------------------------------------------------------------- transcriptEntries as turnSince reads it

const ts = (ms) => new Date(ms).toISOString()
const asst = { type: 'assistant', timestamp: ts(H - 120000), message: { role: 'assistant', content: [{ type: 'text', text: 'working' }] } }
const toolResult = { type: 'user', timestamp: ts(H + 1000), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } }
const turn = { type: 'user', timestamp: ts(H + 1000), message: { role: 'user', content: NUDGE } }
const TRANSCRIPTS = {
  'a clean transcript': [[asst, toolResult].map((e) => JSON.stringify(e)).join('\n') + '\n', { entries: [asst, toolResult], partial: false }],
  'a transcript with a turn': [[asst, turn].map((e) => JSON.stringify(e)).join('\n') + '\n', { entries: [asst, turn], partial: false }],
  'a damaged line before the last': [[JSON.stringify(asst), '{"type":"assistant","timest', JSON.stringify(toolResult)].join('\n') + '\n', null],
  'a last line still being written': [`${JSON.stringify(asst)}\n{"type":"user","times`, { entries: [asst], partial: true }],
  'an empty transcript': ['', { entries: [], partial: false }],
}
test('transcriptEntries: a clean transcript and one with a turn read whole, a damaged line before the last reads null, a last line still being written reads partial, and an empty transcript reads no entries', () => {
  for (const [label, [text, want]] of rows(TRANSCRIPTS)) assert.deepEqual(transcriptEntries(text), want, label)
})

// ---------------------------------------------------------------- the run's readers: laneOf, parseLimits, parseWakeLines, runRole, runRoot

const LANE_LOG = '2026-11-08T08:00:00Z orchestrator create a w9:p9 /l cd /l && claude\n2026-11-08T09:00:00Z orchestrator create a w1:p1 /l cd /l && env DCTR_ROLE=a claude\n2026-11-08T09:05:00Z orchestrator reset a HEAD\n'
test('laneOf on a lane.log creating a at w9:p9, then at w1:p1, then resetting it: a is its latest create line whole; b, an empty text and no text give null', () => {
  assert.deepEqual(laneOf(LANE_LOG, 'a'), { time: '2026-11-08T09:00:00Z', caller: 'orchestrator', role: 'a', pane: 'w1:p1', worktree: '/l', launch: 'cd /l && env DCTR_ROLE=a claude' })
  assert.equal(laneOf(LANE_LOG, 'b'), null)
  assert.equal(laneOf('', 'a'), null)
  assert.equal(laneOf(null, 'a'), null)
})

const LIMITS = ['2026-11-09T04:00:03.000Z c account 2026-11-09T12:00:00Z', '2026-11-09T04:00:04.000Z c model -', '2026-11-09T04:00:09.000Z g other server_error', 'not a line']
test('parseLimits on an account, a model and an other line and a line outside the grammar: the three lines whole, in order; no text gives none', () => {
  assert.deepEqual(parseLimits(rows(LIMITS).join('\n') + '\n'), [
    { time: '2026-11-09T04:00:03.000Z', role: 'c', kind: 'account', field: '2026-11-09T12:00:00Z' },
    { time: '2026-11-09T04:00:04.000Z', role: 'c', kind: 'model', field: '-' },
    { time: '2026-11-09T04:00:09.000Z', role: 'g', kind: 'other', field: 'server_error' },
  ])
  assert.deepEqual(parseLimits(null), [])
})

const EVENTS = ['2026-11-09T05:00:00.000Z woken b 2026-11-09T04:00:02.000Z', '2026-11-09T05:00:01.000Z held a x.md', '2026-11-09T05:00:02.000Z skip x 2026-11-09T04:00:01.000Z no-agent', '2026-11-09T05:00:03.000Z retry y 2026-11-09T04:00:02.000Z working']
test('parseWakeLines on a woken, a held, a skip and a retry line: the three wake-all lines whole with their line index, the held line skipped; undefined, and the null readText gives for a missing events.log, give none', () => {
  assert.deepEqual(parseWakeLines(rows(EVENTS).join('\n') + '\n'), [
    { at: '2026-11-09T05:00:00.000Z', word: 'woken', role: 'b', limit: '2026-11-09T04:00:02.000Z', rest: '', index: 0 },
    { at: '2026-11-09T05:00:02.000Z', word: 'skip', role: 'x', limit: '2026-11-09T04:00:01.000Z', rest: 'no-agent', index: 2 },
    { at: '2026-11-09T05:00:03.000Z', word: 'retry', role: 'y', limit: '2026-11-09T04:00:02.000Z', rest: 'working', index: 3 },
  ])
  assert.deepEqual(parseWakeLines(undefined), [])
  assert.deepEqual(parseWakeLines(null), [])
})

/** Run fn with the given variables set (undefined unsets) and cwd, as the sender's own process has them. */
function underEnv(vars, cwd, fn) {
  const was = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]])), wasCwd = process.cwd()
  for (const [k, v] of Object.entries(vars)) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
  process.chdir(cwd)
  try { return fn() } finally {
    process.chdir(wasCwd)
    for (const [k, v] of Object.entries(was)) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
  }
}
test('runRole() and runRoot() with no argument: DCTR_ROLE orchestrator is the orchestrator; DCTR_RUN set is that run; with no DCTR_RUN the orchestrator in its repo gets <Records>/orchestrate, from a subdirectory too, and a lane role or no role gets null', () => {
  const own = path.join(tmp, 'own'); fs.mkdirSync(path.join(own, '.git'), { recursive: true }); fs.mkdirSync(path.join(own, 'sub'))
  write(path.join(own, 'docs/PROJECT.md'), '# Project: fx\nState: Ruled\nRecords: .doctrine/records\n')
  const run = path.join(own, '.doctrine/records/orchestrate')
  assert.equal(underEnv({ DCTR_ROLE: 'orchestrator', DCTR_RUN: undefined }, own, () => runRole()), 'orchestrator')
  assert.equal(underEnv({ DCTR_ROLE: undefined }, own, () => runRole()), null)
  assert.equal(underEnv({ DCTR_ROLE: 'a', DCTR_RUN: '/elsewhere/run' }, own, () => runRoot()), '/elsewhere/run')
  assert.equal(underEnv({ DCTR_ROLE: 'orchestrator', DCTR_RUN: undefined }, own, () => runRoot()), run)
  assert.equal(underEnv({ DCTR_ROLE: 'orchestrator', DCTR_RUN: undefined }, path.join(own, 'sub'), () => runRoot()), run)
  assert.equal(underEnv({ DCTR_ROLE: 'a', DCTR_RUN: undefined }, own, () => runRoot()), null)
  assert.equal(underEnv({ DCTR_ROLE: undefined, DCTR_RUN: undefined }, own, () => runRoot()), null)
})

// ---------------------------------------------------------------- appendRecordLine, the relay line

test('appendRecordLine of a relay line onto a record that ends with and without a newline: each record parses to its state and the one relay entry, the relay naming orchestrator, a and held/a/', () => {
  const line = '- relay: 2026-11-08T09:00:00.000Z orchestrator to a held/a/'
  for (const start of ['- State: Open\n', '- State: Open']) {
    const f = path.join(tmp, `rec${++n}.md`); write(f, start)
    appendRecordLine(f, line)
    assert.equal(fs.readFileSync(f, 'utf8'), `- State: Open\n${line}\n`)
    assert.deepEqual(parseRecord(fs.readFileSync(f, 'utf8')).entries, [
      { kind: 'state', line: 1, raw: '- State: Open', value: 'Open' },
      { kind: 'relay', time: '2026-11-08T09:00:00.000Z', from: 'orchestrator', to: 'a', ref: 'held/a/', line: 2 },
    ])
  }
})

// ---------------------------------------------------------------- the run lock wake-all holds

test('takeRunLock on <run>/wake-all.lock: taken once and refused a second time; ownsRunLock true until a line is written onto the lock, then false; releaseRunLock leaves that lock, and leaves a whole lock naming another live pid', () => {
  const lock = path.join(tmp, `run${++n}`, 'wake-all.lock'); fs.mkdirSync(path.dirname(lock))
  assert.equal(takeRunLock(lock), true)
  assert.equal(takeRunLock(lock), false)
  assert.equal(ownsRunLock(lock), true)
  fs.appendFileSync(lock, 'taken\n')
  assert.equal(ownsRunLock(lock), false)
  releaseRunLock(lock)
  assert.equal(fs.existsSync(lock), true)
  const other = `pid ${process.ppid}\nns -\ntoken \n`
  fs.writeFileSync(lock, other)
  releaseRunLock(lock)
  assert.equal(fs.readFileSync(lock, 'utf8'), other)
})

test('takeRunLock on a wake-all.lock naming a pid no process holds: replaced and owned, and releaseRunLock removes it; on an empty wake-all.lock: refused, the lock left as it was', () => {
  const dead = path.join(tmp, `run${++n}`, 'wake-all.lock'); write(dead, `pid ${DEAD}\nns -\ntoken \n`)
  assert.equal(takeRunLock(dead), true)
  assert.equal(ownsRunLock(dead), true)
  releaseRunLock(dead)
  assert.equal(fs.existsSync(dead), false)
  const torn = path.join(tmp, `run${++n}`, 'wake-all.lock'); write(torn, '')
  assert.equal(takeRunLock(torn), false)
  assert.equal(fs.readFileSync(torn, 'utf8'), '')
})

test('sleepMs(120) blocks for at least 120 ms', () => {
  const t0 = Date.now()
  sleepMs(120)
  assert.ok(Date.now() - t0 >= 120)
})

test('hostFor in herdr-core terminal t1, as the sender calls it, reading the lane\'s terminal t5: herdr-core; idle with t5\'s restore file naming S reads { status idle, session S }, the sender\'s session; an hc get that fails is null and notes failed; one answering {} is null and notes empty', () => fresh(() => {
  const host = hostFor({ HC_TERMINAL_ID: 't1', TERM_PROGRAM: 'ghostty' })
  assert.equal(host.name, 'herdr-core')
  writeMarker(restoreFile('t5'), { session_id: 'S', transcript_path: null })
  const answers = [{ state: 'live', status: { app: 'claude-code', state: 'idle' } }, Object.assign(new Error('down'), { stderr: '{"error":{"kind":"transport"}}' }), {}]
  host.hcGet = () => { const r = answers.shift(); if (r instanceof Error) throw r; return r }
  const notes = [], note = (k) => notes.push(k)
  assert.deepStrictEqual(host.laneReading('t5', 1000, note), { exists: true, status: 'idle', session: 'S' })
  assert.equal(host.laneReading('t5', 1000, note), null)
  assert.equal(host.laneReading('t5', 1000, note), null)
  assert.deepStrictEqual(notes, ['failed', 'empty'])
}))
