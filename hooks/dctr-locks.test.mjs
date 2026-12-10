// node:test suite over the exports of hooks/dctr-locks.mjs that no landed test file imports, each imported from
// dctr-locks.mjs itself and called in process with the arguments its call sites in hooks/*.mjs pass: the holder
// readers (sameHolder, pidAlive, runLockHolder, runLockDead) and the directory lock (withDirLock, LOCK_TIMEOUT,
// renewHeldLocks, which dctr-state.mjs does not re-export). No process is spawned and herdr is never run: every lock
// is made under one temp root, removed at exit. pidAlive and runLockDead against a child that has exited are in
// hooks/dctr-state.integration.test.mjs, which reaches them through dctr-state.mjs's re-export, and so is withDirLock's
// wait against a holder that is a live child, reached through dropGoneGates. "A dead pid" here is 2147483646, above every platform's pid
// ceiling, proved dead without the unit; "a live pid not ours" is this process's parent. Every return is compared
// whole. Every loop and fixture proof over a table reads it through rows(), which fails on an empty table, and every
// fixture is proved as data without the unit. Titles name the inputs their test runs and the outcome asserted for
// them, nothing beyond those inputs.
//
// The other exports of dctr-locks.mjs are imported by landed test files through dctr-state.mjs's re-export (each line
// names the file, then the dctr-locks.mjs names it imports):
//   dctr-pane.test.mjs: acquireLock, breakIfOrphaned, breakStaleLock, holderAlive, lockHolder, ownPidNs,
//     PIDLESS_STALE_FACTOR, PLACEMENT_STALE_MS, publishNs, publishPid, releaseLock, statFields
//   dctr-pane.integration.test.mjs: acquireLock, breakIfOrphaned, ownPidNs, PIDLESS_STALE_FACTOR, releaseLock
//   dctr-seat.test.mjs: PLACEMENT_WAIT_MS, SESSION_END_WAIT_MS, SWEEP_WAIT_MS
//   dctr-seat.integration.test.mjs: SESSION_END_WAIT_MS, sleepMs, ownPidNs, PIDLESS_STALE_FACTOR, PLACEMENT_STALE_MS
//   dctr-lanewatch.integration.test.mjs: RUN_LOCK_GATE_MS, takeRunLock, releaseRunLock, ownsRunLock
//   dctr-lanewatch.test.mjs: takeRunLock, ownsRunLock, releaseRunLock
//   dctr-send.test.mjs: sleepMs, takeRunLock, releaseRunLock, ownsRunLock
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { sameHolder, pidAlive, runLockHolder, runLockDead, withDirLock, LOCK_TIMEOUT, renewHeldLocks, ownPidNs } from './dctr-locks.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-locks-fast-')))
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }))
let nDir = 0
// A fresh empty dir under the temp root.
const fresh = () => { const d = path.join(root, `t${++nDir}`); fs.mkdirSync(d); return d }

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
// process.kill(1, 0) succeeds for root or for pid 1's own user (a container whose pid 1 runs as this user) and
// throws EPERM for any other user; either says pid 1 is running, where ESRCH would say it is not.
test('fixture proof: process.kill(pid, 0) succeeds for this process and its parent, succeeds or throws EPERM for pid 1, throws ESRCH for the dead pid, and every other PIDS row is null or not a positive integer, read without pidAlive', () => {
  const answer = (pid) => { try { process.kill(pid, 0); return 'ok' } catch (e) { return e.code } }
  const pid1 = answer(1)
  assert.ok(pid1 === 'ok' || pid1 === 'EPERM', pid1)
  const read = ([n, [raw]]) => [n, raw === null ? 'null' : Number.isInteger(Number(raw)) && Number(raw) > 0 ? answer(Number(raw)) : 'not a positive integer']
  // '0' is an integer key, so Object.entries lists it first.
  assert.deepStrictEqual(rows(PIDS).map(read), [
    ['0', 'not a positive integer'], ['this process', 'ok'], ['this process\'s parent', 'ok'], ['pid 1, alive under any user', pid1], ['a dead pid', 'ESRCH'], ['null', 'null'],
    ['the empty string', 'not a positive integer'], ['-5', 'not a positive integer'], ['1.5', 'not a positive integer'], ['abc', 'not a positive integer'],
  ])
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
  for (const [i, [name, [text, holder, dead]]] of rows(RUN_LOCKS).entries()) {
    const lock = path.join(dir, `${i}.lock`)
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

// ---------------------------------------------------------------- withDirLock, LOCK_TIMEOUT, renewHeldLocks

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
