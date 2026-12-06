// node:test suite over what hooks/dctr-pane.mjs decides and the shared state it places under, run in this process with
// no child process, no herdr and no fake host: recorderLine's two script(1) shapes, the cap count an interactive pane
// takes (seatPlacement, isSideSeat, interactivePanes, sideOccupants), the lock protocol and its pid-namespace judgement
// (dctr-state.mjs's acquireLock, releaseLock, breakIfOrphaned, breakStaleLock, lockHolder, holderAlive, publishPid,
// publishNs, ownPidNs, statFields), the marker directories, every cell of openDecision, the marker writers and
// liveSeatsPartial, and isPaneNotFound. The launcher run as a process, the tripwire herdr, the bwrap namespaces and the
// fake host are in hooks/dctr-pane.integration.test.mjs. A title names the case its fixture belongs to and that
// fixture's answer; arguments a title does not name are the test's own. A return of an export named above that a test
// asserts on is compared whole (this file's own helpers, such as judgeCountingMoves, are not exports),
// but one: interactivePanes under the TMPDIR this process started with is asserted only to be an array, as the old
// clause did, since that directory's markers are not this file's to know. A directory export a test calls only to place
// its fixture (seatsDir and panesDir, where they say where to plant markers) is an input to that test, not its subject,
// and its return is not compared there. The markerMtimeMs liveSeatsPartial puts on each seat, which deepStrictEqual does not see because it is not
// enumerable, is compared to its marker file's mtimeMs; ownPidNs's random token, where its /proc is not its own, is matched as a UUID. Where the old selftest's clauses made
// successive observations on one state, they run in one test in the old order; a fixture proof may be a test of its own. Fixture proofs read the fixture without the code under test. The skip conditions (root, ownPidNs null, which it is
// where /proc/self/ns/pid cannot be read, and ownPidNs null or carrying no '@') are the old selftest's. Files go under a temp directory this file makes and removes in `after`; a test that
// moves TMPDIR or the umask puts it back in a finally. Every module-scope table, emptied, trips a test.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a test means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { seatPlacement, SIDE_CAP, isSideSeat } from './dctr-naming.mjs'
import {
  acquireLock, breakIfOrphaned, breakStaleLock, HERDR_TIMEOUT_MS, holderAlive, interactivePanes, isPaneNotFound,
  liveSeatsPartial, lockHolder, ownPidNs, panesDir, PIDLESS_STALE_FACTOR, PLACEMENT_STALE_MS, publishNs, publishPid,
  releaseLock, reserveMarker, seatsDir, sideOccupants, statFields, writeMarker,
} from './dctr-state.mjs'
import { recorderLine, defaultTeeDir, markerDir, openDecision } from './dctr-pane.mjs'

// What the launcher's tee directory was bound to at import: nothing in this file has moved TMPDIR yet.
const IMPORT_TEES = path.join(process.env.TMPDIR || os.tmpdir(), 'dctr-pane-logs')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-pane-test-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const isRoot = typeof process.getuid === 'function' && process.getuid() === 0
const ROOT_FILES = isRoot && 'running as root, which ignores file modes'
const noDead = () => !fs.readdirSync(tmp).some((f) => f.includes('.dead.'))
// Run fn with TMPDIR at tmp, and put TMPDIR back however fn ends.
const underTmp = (fn) => {
  const old = process.env.TMPDIR
  process.env.TMPDIR = tmp
  try { return fn() } finally { if (old === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = old }
}

// The break re-checks the moved lock's age and puts a fresh one back, so a lock the window check should have left alone
// survives even when that check is gone: "not broken" cannot pin the window. What can is that the lock was never moved
// at all. fs is the one module object this file and dctr-state share, so counting its renames of the lock sees the call.
function judgeCountingMoves(lock, stale) {
  const realRename = fs.renameSync
  let moves = 0
  fs.renameSync = (from, ...rest) => { if (from === lock) moves++; return realRename(from, ...rest) }
  try { return { broken: breakIfOrphaned(lock, stale), moves } } finally { fs.renameSync = realRename }
}
// The three conjuncts of "left alone": not broken, never moved, still there.
const assertUnmoved = (lock, stale) => {
  const j = judgeCountingMoves(lock, stale)
  assert.equal(j.broken, false)
  assert.equal(j.moves, 0)
  assert.ok(fs.existsSync(lock))
}

// ---------------------------------------------------------------- recorderLine

const DEGENERATE_DARWIN = "script -q -F '/t/x.log' "
const DARWIN_SHAPE = /^script -q -F '\/t\/x\.log' bash -c '.+'$/

test("recorderLine('/t/x.log', 'ssh h', 'linux'): script -q -f -c 'ssh h' '/t/x.log', -c with the file last", () => {
  const lin = recorderLine('/t/x.log', 'ssh h', 'linux')
  assert.match(lin, /^script -q -f -c '.*' '\/t\/x\.log'$/)
  assert.equal(lin, "script -q -f -c 'ssh h' '/t/x.log'")
})

test("recorderLine('/t/x.log', 'ssh h', 'darwin'): script -q -F '/t/x.log' bash -c 'ssh h', the file first, no -c of script's own, the command carried", () => {
  const mac = recorderLine('/t/x.log', 'ssh h', 'darwin')
  assert.match(mac, DARWIN_SHAPE)
  assert.ok(!mac.slice(0, mac.indexOf("'/t/x.log'")).includes('-c'), mac)
  assert.ok(mac.endsWith("'ssh h'"), mac)
  assert.equal(mac, "script -q -F '/t/x.log' bash -c 'ssh h'")
})

test("the darwin shape rejects the command-less script -q -F '/t/x.log' , proved without recorderLine", () => {
  assert.doesNotMatch(DEGENERATE_DARWIN, DARWIN_SHAPE)
})

test('recorderLine on linux and darwin: neither line carries -k, -I or -B (input logging)', () => {
  const lin = recorderLine('/t/x.log', 'ssh h', 'linux')
  const mac = recorderLine('/t/x.log', 'ssh h', 'darwin')
  assert.doesNotMatch(lin + mac, / -k| -I| -B/)
  assert.equal(lin, "script -q -f -c 'ssh h' '/t/x.log'")
  assert.equal(mac, "script -q -F '/t/x.log' bash -c 'ssh h'")
})

// ---------------------------------------------------------------- cap counting

const tee = path.join(tmp, 'session.log')
const sideSeats = () => Array.from({ length: SIDE_CAP - 1 }, (_, i) => ({ agent: `dctr-x-${i}`, paneId: `w1:s${i}` }))
const interactive = { paneId: 'w1:pX', tee, label: 'router' }

test('isSideSeat on an interactive pane marker { paneId, tee, label }: true', () => {
  assert.equal(isSideSeat(interactive), true)
})

test(`seatPlacement on one array of ${SIDE_CAP - 1} side seat markers, session pane w1:p1: pane; on that array plus one interactive pane: tab`, () => {
  const seats = sideSeats()
  assert.equal(seatPlacement(seats, 'w1:p1'), 'pane')
  assert.equal(seatPlacement(seats.concat(interactive), 'w1:p1'), 'tab')
})

// The old observation, under the TMPDIR the suite started with and whatever markers are there. By its contract the reader
// throws on a marker there that does not parse, and this test then fails on that throw.
test('interactivePanes under the TMPDIR this process started with, its markers as they are: an array; a marker there that does not parse throws instead', () => {
  assert.ok(Array.isArray(interactivePanes()))
})

// ---------------------------------------------------------------- the cap and the lock steal

test(`seatPlacement on one array of ${SIDE_CAP} interactive pane markers, session pane w1:p1: tab; on that array less its first: pane`, () => {
  const full = Array.from({ length: SIDE_CAP }, (_, i) => ({ paneId: `w1:i${i}` }))
  assert.equal(seatPlacement(full, 'w1:p1'), 'tab')
  assert.equal(seatPlacement(full.slice(1), 'w1:p1'), 'pane')
})

test("isSideSeat on a tab session's marker { paneId w9:root, tabId tab1, tee }: false", () => {
  assert.equal(isSideSeat({ paneId: 'w9:root', tabId: 'tab1', tee: '/t/x.log' }), false)
})

const STALE = 1000
const DEAD = '2147483646'
const LIVE = String(process.pid)
const probeLock = path.join(tmp, 'lock-probe.lock')
const ageBy = (lock, ms) => { const t = new Date(Date.now() - ms); fs.utimesSync(lock, t, t) }
// A lock directory with a pid file holding pid, or none for null.
const freshLock = (pid) => {
  fs.rmSync(probeLock, { recursive: true, force: true }); fs.mkdirSync(probeLock)
  if (pid !== null) fs.writeFileSync(path.join(probeLock, 'pid'), pid)
}

test('breakIfOrphaned on a pid-less lock inside its window (age 0), stale 1000: not broken, never moved, still there', () => {
  freshLock(null)
  assertUnmoved(probeLock, STALE)
})

test("breakIfOrphaned on a lock aged 10000 whose pid is this process's, stale 1000: false, and it is still there", () => {
  freshLock(LIVE); ageBy(probeLock, STALE * 10)
  assert.equal(breakIfOrphaned(probeLock, STALE), false)
  assert.ok(fs.existsSync(probeLock))
})

test('breakIfOrphaned on a lock aged 10000 whose pid 2147483646 is not running, stale 1000: true, and it is gone', () => {
  freshLock(DEAD); ageBy(probeLock, STALE * 10)
  assert.equal(breakIfOrphaned(probeLock, STALE), true)
  assert.ok(!fs.existsSync(probeLock))
})

test('the move counter on a lock aged 10000 whose pid 2147483646 is not running: broken, moved at least once, gone', () => {
  freshLock(DEAD); ageBy(probeLock, STALE * 10)
  const j = judgeCountingMoves(probeLock, STALE)
  assert.equal(j.broken, true)
  assert.ok(j.moves > 0, JSON.stringify(j))
  assert.ok(!fs.existsSync(probeLock))
})

test('breakIfOrphaned on a pid-less lock aged 10000, stale 1000: true, and it is gone', () => {
  freshLock(null); ageBy(probeLock, STALE * 10)
  assert.equal(breakIfOrphaned(probeLock, STALE), true)
  assert.ok(!fs.existsSync(probeLock))
})

test('breakIfOrphaned at one age 3000 (past the ordinary window, inside the pid-less one): a pid-less lock not broken, never moved, still there; a lock whose pid 2147483646 is not running true, and it is gone', () => {
  const mid = new Date(Date.now() - STALE * 3)
  freshLock(null); fs.utimesSync(probeLock, mid, mid)
  assertUnmoved(probeLock, STALE)
  freshLock(DEAD); fs.utimesSync(probeLock, mid, mid)
  assert.equal(breakIfOrphaned(probeLock, STALE), true)
  assert.ok(!fs.existsSync(probeLock))
})

test('breakIfOrphaned on a lock aged 10000 whose pid file (2147483646) has mode 000: false, the lock and its pid file still there; the fixture pid file really cannot be read (EACCES)', { skip: ROOT_FILES }, () => {
  const pidFile = path.join(probeLock, 'pid')
  freshLock(DEAD); fs.chmodSync(pidFile, 0o000); ageBy(probeLock, STALE * 10)
  try {
    assert.equal(breakIfOrphaned(probeLock, STALE), false)
    assert.ok(fs.existsSync(probeLock))
    assert.ok(fs.existsSync(pidFile))
    assert.throws(() => fs.readFileSync(pidFile, 'utf8'), { code: 'EACCES' })
  } finally {
    // Only a pid file the break carried off is not restored, so a broken lock fails above as the assertion it is.
    if (fs.existsSync(pidFile)) fs.chmodSync(pidFile, 0o600)
    fs.rmSync(probeLock, { recursive: true, force: true })
  }
})

test('publishPid 456 into a lock that already carries pid 123: throws, and the pid file still reads 123', () => {
  const pub = path.join(tmp, 'publish.lock')
  fs.rmSync(pub, { recursive: true, force: true }); fs.mkdirSync(pub)
  publishPid(pub, '123')
  assert.throws(() => publishPid(pub, '456'))
  assert.equal(fs.readFileSync(path.join(pub, 'pid'), 'utf8'), '123')
  fs.rmSync(pub, { recursive: true, force: true })
})

test('breakStaleLock twice on one pid-less lock, no condemned holder: the first true, the second false, the lock gone, no .dead leftovers', () => {
  const race = path.join(tmp, 'race.lock')
  fs.mkdirSync(race)
  assert.equal(breakStaleLock(race), true)
  assert.equal(breakStaleLock(race), false)
  assert.ok(!fs.existsSync(race))
  assert.ok(noDead())
})

// ---------------------------------------------------------------- the marker directory

test("markerDir and panesDir under the TMPDIR the launcher was imported under: the same directory", () => {
  assert.equal(markerDir(), panesDir())
})

test('defaultTeeDir and markerDir: dctr-pane-logs and panesDir under the TMPDIR the launcher was imported under, the tee directory not inside the marker directory', () => {
  const tees = defaultTeeDir(), marks = markerDir()
  assert.equal(tees, IMPORT_TEES)
  assert.equal(marks, panesDir())
  assert.ok(!tees.startsWith(marks), `${tees} vs ${marks}`)
})

// The marker directory under tmp holding one pane marker and one transcript's state file.
const doubleCountFixture = () => {
  const md = panesDir()
  fs.rmSync(md, { recursive: true, force: true }); fs.mkdirSync(md, { recursive: true })
  fs.writeFileSync(path.join(md, 'w1_p1.json'), JSON.stringify({ paneId: 'w1:p1', pid: 1 }))
  fs.writeFileSync(path.join(md, 'router.log.state.json'), JSON.stringify({ paneId: 'w1:p1', owner: 'user', cursor: 0 }))
  return md
}

test('interactivePanes on w1_p1.json beside router.log.state.json: the one marker [{ paneId w1:p1, pid 1 }]; the directory it read really holds two .json files after the call, counted without it', () => underTmp(() => {
  const md = doubleCountFixture()
  assert.deepStrictEqual(interactivePanes(), [{ paneId: 'w1:p1', pid: 1 }])
  assert.equal(fs.readdirSync(md).filter((f) => f.endsWith('.json')).length, 2)
}))

test('interactivePanes with no marker directory: []', () => underTmp(() => {
  fs.rmSync(panesDir(), { recursive: true, force: true })
  assert.deepStrictEqual(interactivePanes(), [])
}))

test('interactivePanes where the marker directory is a file: throws', () => underTmp(() => {
  const md = panesDir()
  fs.rmSync(md, { recursive: true, force: true }); fs.writeFileSync(md, 'not a directory')
  try { assert.throws(() => interactivePanes()) } finally { fs.rmSync(md, { force: true }) }
}))

// ---------------------------------------------------------------- pid namespaces

const PIDLESS = STALE * PIDLESS_STALE_FACTOR
const MID = STALE * 3        // past the ordinary window, inside the pid-less one
const OLD = PIDLESS * 2      // past both
const OWN = ownPidNs()
const FOREIGN = 'pid:[1]'
const nsLock = path.join(tmp, 'ns-probe.lock')
// A lock with a pid file (null: none) and an ns file (null: none), aged ageMs.
const make = (pid, ns, ageMs) => {
  fs.rmSync(nsLock, { recursive: true, force: true }); fs.mkdirSync(nsLock)
  if (ns !== null) fs.writeFileSync(path.join(nsLock, 'ns'), ns)
  if (pid !== null) fs.writeFileSync(path.join(nsLock, 'pid'), pid)
  const t = new Date(Date.now() - ageMs); fs.utimesSync(nsLock, t, t)
}

test("the foreign-namespace fixture's pid (this process's) answers a signal on this host", () => {
  assert.doesNotThrow(() => process.kill(Number(LIVE), 0))
})

test("ownPidNs: the kernel's /proc/self/ns/pid link and its init's start time, the link, @unknown: and a UUID, or null where that link cannot be read, read here without the lock code", () => {
  let procNs = null, initStart = null, procIsOurs = false
  try { procNs = fs.readlinkSync('/proc/self/ns/pid') } catch { /* no /proc */ }
  try { procIsOurs = fs.readlinkSync('/proc/self') === String(process.pid) } catch { /* not ours */ }
  try { const s = fs.readFileSync('/proc/1/stat', 'utf8'); initStart = s.slice(s.lastIndexOf(')') + 2).split(' ')[19] } catch { /* hidden */ }
  const expectNs = procNs === null ? null : procIsOurs && /^\d+$/.test(initStart ?? '') ? `${procNs}@${initStart}` : `${procNs}@unknown:`
  if (expectNs === null) assert.equal(OWN, null)
  else if (expectNs.endsWith(':')) {
    assert.ok(OWN.startsWith(expectNs), `${OWN} vs ${expectNs}`)
    assert.ok(OWN.length > expectNs.length)
    assert.match(OWN, new RegExp(`^${expectNs.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`))
  }
  else assert.equal(OWN, expectNs)
})

test('ownPidNs asked again: the same answer', () => {
  assert.equal(ownPidNs(), OWN)
})

test("the foreign fixture's namespace pid:[1]: not this process's", () => {
  assert.notEqual(FOREIGN, OWN)
})

test("the dead-holder fixture's pid 2147483646: not running (ESRCH)", () => {
  assert.throws(() => process.kill(Number(DEAD), 0), { code: 'ESRCH' })
})

test('lockHolder on a lock with this pid and ns pid:[1]: { pid, ns pid:[1] }', () => {
  make(LIVE, FOREIGN, 0)
  assert.deepStrictEqual(lockHolder(nsLock), { pid: LIVE, ns: FOREIGN })
})

test('lockHolder on a lock with this pid and no ns file: { pid, ns null }', () => {
  make(LIVE, null, 0)
  assert.deepStrictEqual(lockHolder(nsLock), { pid: LIVE, ns: null })
})

test('lockHolder on a lock with ns pid:[1] and no pid file: null', () => {
  make(null, FOREIGN, 0)
  assert.equal(lockHolder(nsLock), null)
})

test('a lock aged past both windows, pid 2147483646, ns pid:[1] with mode 000: lockHolder undefined, breakIfOrphaned false, still there; the fixture ns file really cannot be read (EACCES)', { skip: ROOT_FILES }, () => {
  make(DEAD, FOREIGN, OLD); fs.chmodSync(path.join(nsLock, 'ns'), 0o000)
  try {
    assert.equal(lockHolder(nsLock), undefined)
    assert.equal(breakIfOrphaned(nsLock, STALE), false)
    assert.ok(fs.existsSync(nsLock))
    assert.throws(() => fs.readFileSync(path.join(nsLock, 'ns'), 'utf8'), { code: 'EACCES' })
  } finally { if (fs.existsSync(path.join(nsLock, 'ns'))) fs.chmodSync(path.join(nsLock, 'ns'), 0o600) }
})

test("holderAlive on this pid in this namespace, judged from this namespace: true", () => {
  assert.equal(holderAlive({ pid: LIVE, ns: OWN }, OWN), true)
})

test('holderAlive on pid 2147483646 in this namespace, judged from this namespace: false', () => {
  assert.equal(holderAlive({ pid: DEAD, ns: OWN }, OWN), false)
})

test('holderAlive on this pid in namespace pid:[1], judged from this namespace: null', () => {
  assert.equal(holderAlive({ pid: LIVE, ns: FOREIGN }, OWN), null)
})

test('holderAlive on this pid in namespace pid:[1], judged with no namespace: null', () => {
  assert.equal(holderAlive({ pid: LIVE, ns: FOREIGN }, null), null)
})

test('holderAlive with no namespace on either side: this pid true, pid 2147483646 false', () => {
  assert.equal(holderAlive({ pid: LIVE, ns: null }, null), true)
  assert.equal(holderAlive({ pid: DEAD, ns: null }, null), false)
})

test('holderAlive on a holder with no namespace, judged from this namespace: this pid true, pid 2147483646 false', () => {
  assert.equal(holderAlive({ pid: LIVE, ns: null }, OWN), true)
  assert.equal(holderAlive({ pid: DEAD, ns: null }, OWN), false)
})

test('breakIfOrphaned on this pid in ns pid:[1], aged 3000 (inside the pid-less window): not broken, never moved, still there', () => {
  make(LIVE, FOREIGN, MID)
  assertUnmoved(nsLock, STALE)
})

test('breakIfOrphaned on this pid in ns pid:[1], aged past the pid-less window: true, and it is gone', () => {
  make(LIVE, FOREIGN, OLD)
  assert.equal(breakIfOrphaned(nsLock, STALE), true)
  assert.ok(!fs.existsSync(nsLock))
})

test("breakIfOrphaned on this pid in this process's namespace, aged past both windows: false, and it is still there", () => {
  make(LIVE, OWN, OLD)
  assert.equal(breakIfOrphaned(nsLock, STALE), false)
  assert.ok(fs.existsSync(nsLock))
})

test("breakIfOrphaned on pid 2147483646 in this process's namespace, aged 3000: true, and it is gone", () => {
  make(DEAD, OWN, MID)
  assert.equal(breakIfOrphaned(nsLock, STALE), true)
  assert.ok(!fs.existsSync(nsLock))
})

test('breakIfOrphaned on this pid with no ns file, aged past both windows: false, and it is still there', () => {
  make(LIVE, null, OLD)
  assert.equal(breakIfOrphaned(nsLock, STALE), false)
  assert.ok(fs.existsSync(nsLock))
})

test('breakIfOrphaned on pid 2147483646 with no ns file, aged 3000: true, and it is gone', () => {
  make(DEAD, null, MID)
  assert.equal(breakIfOrphaned(nsLock, STALE), true)
  assert.ok(!fs.existsSync(nsLock))
})

test('releaseLock on a lock of this pid in ns pid:[1]: false, and it is still there', () => {
  make(LIVE, FOREIGN, 0)
  assert.equal(releaseLock(nsLock), false)
  assert.ok(fs.existsSync(nsLock))
})

test("releaseLock on a lock of this pid in this process's namespace: true, and it is gone", () => {
  make(LIVE, OWN, 0)
  assert.equal(releaseLock(nsLock), true)
  assert.ok(!fs.existsSync(nsLock))
})

test("breakStaleLock on a lock of this pid in ns pid:[1]: condemned as this pid in this process's namespace, false and put back; then condemned as this pid in pid:[1], true and gone", () => {
  make(LIVE, FOREIGN, 0)
  assert.equal(breakStaleLock(nsLock, { pid: LIVE, ns: OWN }), false)
  assert.ok(fs.existsSync(nsLock))
  assert.equal(breakStaleLock(nsLock, { pid: LIVE, ns: FOREIGN }), true)
  assert.ok(!fs.existsSync(nsLock))
})

test('breakStaleLock condemning this pid in ns pid:[1] with one cutoff, one pid-less window back: on a fresh such lock, newer than the cutoff, false and put back; then on one aged past the pid-less window, true and gone', () => {
  make(LIVE, FOREIGN, 0)
  const cutoff = Date.now() - PIDLESS
  assert.ok(fs.statSync(nsLock).mtimeMs > cutoff)
  assert.equal(breakStaleLock(nsLock, { pid: LIVE, ns: FOREIGN }, cutoff), false)
  assert.ok(fs.existsSync(nsLock))
  make(LIVE, FOREIGN, OLD)
  assert.equal(breakStaleLock(nsLock, { pid: LIVE, ns: FOREIGN }, cutoff), true)
  assert.ok(!fs.existsSync(nsLock))
})

test('breakIfOrphaned on a dead holder in ns pid:[1] aged past both windows, re-taken fresh by this pid in pid:[1] right after its age read: false and still there; the re-taken fixture really is fresh', () => {
  make(DEAD, FOREIGN, OLD)
  const realStat = fs.statSync
  let swapped = false
  fs.statSync = (p, ...rest) => {
    const st = realStat(p, ...rest)
    if (!swapped && p === nsLock) { swapped = true; make(LIVE, FOREIGN, 0) }
    return st
  }
  let raced
  try { raced = breakIfOrphaned(nsLock, STALE) } finally { fs.statSync = realStat }
  let retakenAge = null
  try { retakenAge = Date.now() - realStat(nsLock).mtimeMs } catch (e) { if (e.code !== 'ENOENT') throw e }
  assert.equal(swapped, true)
  assert.equal(raced, false)
  assert.ok(fs.existsSync(nsLock))
  assert.ok(retakenAge === null || retakenAge < STALE, String(retakenAge))
})

test("acquireLock on a free lock: true, its ns file holds this process's namespace (none where /proc/self/ns/pid cannot be read); lockHolder, read twice, reads { this pid, that namespace }; releaseLock true and gone", () => {
  fs.rmSync(nsLock, { recursive: true, force: true })
  assert.equal(acquireLock(nsLock), true)
  let nsFile = null
  try { nsFile = fs.readFileSync(path.join(nsLock, 'ns'), 'utf8') } catch (e) { if (e.code !== 'ENOENT') throw e }
  assert.equal(nsFile, OWN)
  // Two reads, as the old clause made: the first for the pid, the second, the lock still held, for the namespace.
  assert.deepStrictEqual(lockHolder(nsLock), { pid: LIVE, ns: OWN })
  assert.deepStrictEqual(lockHolder(nsLock), { pid: LIVE, ns: OWN })
  assert.equal(releaseLock(nsLock), true)
  assert.ok(!fs.existsSync(nsLock))
})

test('publishNs pid:[2] into a lock already carrying ns pid:[1]: throws, and the ns file still reads pid:[1]', () => {
  fs.rmSync(nsLock, { recursive: true, force: true }); fs.mkdirSync(nsLock)
  publishNs(nsLock, FOREIGN)
  assert.throws(() => publishNs(nsLock, 'pid:[2]'))
  assert.equal(fs.readFileSync(path.join(nsLock, 'ns'), 'utf8'), FOREIGN)
  fs.rmSync(nsLock, { recursive: true, force: true })
})

test("acquireLock under umask 0477: throws, and the lock is left judgeable as { this pid, this namespace }; the fixture umask really leaves a file nobody can read (EACCES)", {
  skip: ROOT_FILES || (OWN === null && 'ownPidNs is null (/proc/self/ns/pid cannot be read), so no namespace file is published'),
}, () => {
  const um = path.join(tmp, 'unreadable-ns.lock')
  const probe = path.join(tmp, 'unreadable-probe')
  fs.rmSync(um, { recursive: true, force: true })
  const oldUmask = process.umask(0o477)
  try {
    assert.throws(() => acquireLock(um))
    process.umask(oldUmask)
    const left = lockHolder(um)
    assert.notEqual(left, undefined)
    assert.equal(left?.ns, OWN)
    assert.deepStrictEqual(left, { pid: LIVE, ns: OWN })
    process.umask(0o477)
    fs.mkdirSync(probe); fs.writeFileSync(path.join(probe, 'ns'), 'x')
    process.umask(oldUmask)
    assert.throws(() => fs.readFileSync(path.join(probe, 'ns')), { code: 'EACCES' })
  } finally {
    process.umask(oldUmask)
    for (const d of [um, probe]) { if (fs.existsSync(d)) fs.chmodSync(d, 0o700); fs.rmSync(d, { recursive: true, force: true }) }
  }
})

test('after the namespace tests: no .dead leftovers in the temp directory', () => {
  assert.ok(noDead())
})

// ---------------------------------------------------------------- lock liveness, the parts that need no process

test('HERDR_TIMEOUT_MS: below PLACEMENT_STALE_MS times PIDLESS_STALE_FACTOR, so one herdr call fits inside the pid-less window', () => {
  assert.ok(HERDR_TIMEOUT_MS < PLACEMENT_STALE_MS * PIDLESS_STALE_FACTOR, `${HERDR_TIMEOUT_MS} vs ${PLACEMENT_STALE_MS * PIDLESS_STALE_FACTOR}`)
})

const STAT_LINE = `7 (a) (b c) S 1 ${Array.from({ length: 17 }, (_, i) => i + 5).join(' ')} 424242 99`

test("statFields on a stat line whose command name is 'a) (b c': split after the last ')', field 3 'S' at [0] of one call and field 22 '424242' at [19] of a second", () => {
  // Two calls, as the old clause made: the first read at [0], the second at [19]; each compared whole.
  const f = statFields(STAT_LINE)
  assert.equal(f[0], 'S')
  const g = statFields(STAT_LINE)
  assert.equal(g[19], '424242')
  for (const r of [f, g]) assert.deepStrictEqual(r, ['S', '1', ...Array.from({ length: 17 }, (_, i) => String(i + 5)), '424242', '99'])
})

test("the stat fixture really has a ') ' inside its command name", () => {
  assert.ok(STAT_LINE.indexOf(') ') < STAT_LINE.lastIndexOf(') '))
})

test("holderAlive on this pid naming this process's namespace inode with '@1' after it (or '@2' where its own reads '@1'): null; that identity string really differs from this process's", {
  skip: !(OWN !== null && OWN.includes('@')) && "ownPidNs is null (/proc/self/ns/pid cannot be read) or carries no '@'",
}, () => {
  const at = OWN.indexOf('@')
  const reused = `${OWN.slice(0, at)}@${OWN.slice(at + 1) === '1' ? '2' : '1'}`
  assert.notEqual(reused, OWN)
  assert.equal(holderAlive({ pid: LIVE, ns: reused }, OWN), null)
})

// ---------------------------------------------------------------- the lock protocol

test('acquireLock under umask 0777: throws; the fixture umask really makes the pid write fail', { skip: isRoot && 'running as root, which ignores directory modes' }, () => {
  const noWrite = path.join(tmp, 'unpublishable.lock')
  const probe = path.join(tmp, 'probe.lock')
  fs.rmSync(noWrite, { recursive: true, force: true }); fs.rmSync(probe, { recursive: true, force: true })
  const oldUmask = process.umask(0o777)
  try {
    assert.throws(() => acquireLock(noWrite))
    fs.mkdirSync(probe)
    process.umask(oldUmask)
    assert.throws(() => fs.writeFileSync(path.join(probe, 'pid'), '1'))
  } finally {
    process.umask(oldUmask)
    for (const d of [noWrite, probe]) { if (fs.existsSync(d)) fs.chmodSync(d, 0o700); fs.rmSync(d, { recursive: true, force: true }) }
  }
})

test('acquireLock on a free lock: true; again: false; its pid file reads this pid; releaseLock: true and gone; then on that path re-made with pid 2147483646, releaseLock: false, and it is still there', () => {
  const own = path.join(tmp, 'own.lock')
  fs.rmSync(own, { recursive: true, force: true })
  assert.equal(acquireLock(own), true)
  assert.equal(acquireLock(own), false)
  assert.equal(fs.readFileSync(path.join(own, 'pid'), 'utf8').trim(), LIVE)
  assert.equal(releaseLock(own), true)
  assert.ok(!fs.existsSync(own))
  fs.mkdirSync(own, { recursive: true })
  fs.writeFileSync(path.join(own, 'pid'), DEAD)
  try {
    assert.equal(releaseLock(own), false)
    assert.ok(fs.existsSync(own))
  } finally { fs.rmSync(own, { recursive: true, force: true }) }
})

test('breakStaleLock on a lock with pid 999999: condemned as 111111 false; condemned as pid-less false and still there; condemned as 999999 true and gone; no .dead leftovers', () => {
  const rep = path.join(tmp, 'replacement.lock')
  fs.mkdirSync(rep, { recursive: true })
  fs.writeFileSync(path.join(rep, 'pid'), '999999')
  assert.equal(breakStaleLock(rep, { pid: '111111', ns: null }), false)
  assert.equal(breakStaleLock(rep, null), false)
  assert.ok(fs.existsSync(rep))
  assert.equal(breakStaleLock(rep, { pid: '999999', ns: null }), true)
  assert.ok(!fs.existsSync(rep))
  assert.ok(noDead())
})

// ---------------------------------------------------------------- sideOccupants

const LAYOUT = [{ pane_id: 'w1:p1' }, { pane_id: 'w1:pIN' }, { pane_id: 'w1:sIN' }]
// The tab marker carries a paneId, because that is what dctr-gate.mjs writes and dctr-seat.mjs wrote before cut-list C2.
const SEATS = [{ agent: 'a', paneId: 'w1:sIN' }, { agent: 'b', paneId: 'w1:sGONE' }, { agent: 'c', tabId: 't1', paneId: 'w9:root' }]
const OCCUPANTS = [{ agent: 'a', paneId: 'w1:sIN' }, { paneId: 'w1:pIN' }]
// The marker directory under tmp holding markers for w1:pIN (in LAYOUT) and w1:pOUT (not), and no moved gates.
const occupantFixture = () => {
  const md = panesDir()
  fs.rmSync(md, { recursive: true, force: true }); fs.mkdirSync(md, { recursive: true })
  fs.writeFileSync(path.join(md, 'w1_pIN.json'), JSON.stringify({ paneId: 'w1:pIN' }))
  fs.writeFileSync(path.join(md, 'w1_pOUT.json'), JSON.stringify({ paneId: 'w1:pOUT' }))
  return md
}

test('the sideOccupants fixture tables hold their cases', () => {
  assert.equal(LAYOUT.length, 3)
  assert.equal(SEATS.length, 3)
  assert.equal(OCCUPANTS.length, 2)
})

test('sideOccupants over one marker directory holding pIN and pOUT, in the old order: no layout (null) gives null; seats sIN, sGONE and tab t1 with layout p1, pIN, sIN give [seat sIN, marker pIN], so marker pIN and seat sIN are counted and marker pOUT, stale seat sGONE and tab seat t1 are not; a seat with no paneId { agent reserved } gives [reserved, marker pIN]; with an unparseable w1_pBAD.json added, null, and that fixture really does not parse', () => underTmp(() => {
  const md = occupantFixture()
  try {
    assert.equal(sideOccupants([], null), null)
    const occ = sideOccupants(SEATS, LAYOUT)
    assert.deepStrictEqual(occ, OCCUPANTS)
    assert.ok(occ.some((o) => o.paneId === 'w1:pIN'))
    assert.ok(!occ.some((o) => o.paneId === 'w1:pOUT'))
    assert.ok(occ.some((o) => o.paneId === 'w1:sIN'))
    assert.ok(!occ.some((o) => o.paneId === 'w1:sGONE'))
    assert.ok(!occ.some((o) => o.tabId === 't1'))
    const reserved = sideOccupants([{ agent: 'reserved' }], LAYOUT)
    assert.deepStrictEqual(reserved, [{ agent: 'reserved' }, { paneId: 'w1:pIN' }])
    assert.ok(reserved.some((o) => o.agent === 'reserved'))
    fs.writeFileSync(path.join(md, 'w1_pBAD.json'), 'not json at all')
    assert.equal(sideOccupants([], LAYOUT), null)
    assert.throws(() => JSON.parse(fs.readFileSync(path.join(md, 'w1_pBAD.json'), 'utf8')))
  } finally { fs.rmSync(md, { recursive: true, force: true }) }
}))

// ---------------------------------------------------------------- openDecision, every cell

const ask = (m) => (id) => m[id] ?? 'unknowable'
const LIVE_WHY = (id) => `is already recorded by live pane ${id}; close that pane or choose another tee path`
const UNKNOWN_WHY = (id) => `records pane ${id} and that pane could not be looked up; not replacing a transcript that may still be live`
const PARKED_WHY = (id) => `records pane ${id}, which is gone while its program is still running: no pane shows it, or a new one does; that session is not over, so end its program or choose another tee path`
// [title, input, the whole decision]
const CELLS = [
  ['a state file recording live pane P: refuse',
    { stateRecord: { paneId: 'P' }, markerPanes: [], teeBytes: 10, ask: ask({ P: 'live' }) }, { proceed: false, why: LIVE_WHY('P'), stale: [] }],
  ['a state file recording gone pane P: proceed, stale [P]',
    { stateRecord: { paneId: 'P' }, markerPanes: [], teeBytes: 10, ask: ask({ P: 'gone' }) }, { proceed: true, why: null, stale: ['P'] }],
  ['a state file recording unknowable pane P: refuse',
    { stateRecord: { paneId: 'P' }, markerPanes: [], teeBytes: 10, ask: ask({ P: 'unknowable' }) }, { proceed: false, why: UNKNOWN_WHY('P'), stale: [] }],
  ["an invalid state file ('invalid'): refuse",
    { stateRecord: 'invalid', markerPanes: [], teeBytes: 0, ask: ask({}) }, { proceed: false, why: 'has a state file that records no pane; move it aside yourself if that session is really over', stale: [] }],
  ['a marker naming live pane M: refuse',
    { stateRecord: null, markerPanes: ['M'], teeBytes: 10, ask: ask({ M: 'live' }) }, { proceed: false, why: LIVE_WHY('M'), stale: [] }],
  ['a marker naming unknowable pane M: refuse',
    { stateRecord: null, markerPanes: ['M'], teeBytes: 10, ask: ask({ M: 'unknowable' }) }, { proceed: false, why: UNKNOWN_WHY('M'), stale: [] }],
  ['nothing naming a pane, transcript 1 byte: refuse',
    { stateRecord: null, markerPanes: [], teeBytes: 1, ask: ask({}) }, { proceed: false, why: 'already holds a transcript and nothing records which pane wrote it, so nothing here can check whether that session is over; move it aside yourself', stale: [] }],
  ['a marker naming gone pane M, transcript 10 bytes: proceed, stale [M]',
    { stateRecord: null, markerPanes: ['M'], teeBytes: 10, ask: ask({ M: 'gone' }) }, { proceed: true, why: null, stale: ['M'] }],
  ['a state file recording parked pane P: refuse',
    { stateRecord: { paneId: 'P' }, markerPanes: [], teeBytes: 10, ask: ask({ P: 'parked' }) }, { proceed: false, why: PARKED_WHY('P'), stale: [] }],
  ['markers M1 gone and M2 live: refuse',
    { stateRecord: null, markerPanes: ['M1', 'M2'], teeBytes: 10, ask: ask({ M1: 'gone', M2: 'live' }) }, { proceed: false, why: LIVE_WHY('M2'), stale: [] }],
  ['a state file recording gone P and a marker naming live M: refuse',
    { stateRecord: { paneId: 'P' }, markerPanes: ['M'], teeBytes: 10, ask: ask({ P: 'gone', M: 'live' }) }, { proceed: false, why: LIVE_WHY('M'), stale: [] }],
  ['nothing naming a pane, transcript 10 bytes: refuse',
    { stateRecord: null, markerPanes: [], teeBytes: 10, ask: ask({}) }, { proceed: false, why: 'already holds a transcript and nothing records which pane wrote it, so nothing here can check whether that session is over; move it aside yourself', stale: [] }],
  ['nothing naming a pane, transcript 0 bytes: proceed, stale []',
    { stateRecord: null, markerPanes: [], teeBytes: 0, ask: ask({}) }, { proceed: true, why: null, stale: [] }],
]

test('the openDecision cell table holds its thirteen cells', () => {
  assert.equal(CELLS.length, 13)
})

for (const [title, input, want] of CELLS) {
  test(`openDecision on ${title}`, () => {
    const got = openDecision(input)
    assert.equal(got.proceed, want.proceed)
    assert.deepStrictEqual(got, want)
  })
}

test("openDecision's source: its parameters are exactly ({ stateRecord, markerPanes, teeBytes, ask }), no path", () => {
  const src = openDecision.toString()
  assert.equal(src.slice(src.indexOf('('), src.indexOf(')') + 1), '({ stateRecord, markerPanes, teeBytes, ask })')
})

test("openDecision's source: no fs call, no read, write, exists, rm or mkdir call, no statePath", () => {
  assert.equal(openDecision.toString().match(/\bfs\.\w+|readFileSync|writeFileSync|existsSync|rmSync|mkdirSync|statePath/g), null)
})

// ---------------------------------------------------------------- the shared marker writers

test("one seat directory, in the old order: writeMarker good.json { agent good, paneId w1:g } leaves that record and no .tmp. sibling; reserveMarker held.json leaves '{}' and a second reservation of it throws; with broken.json ('not json') added, liveSeatsPartial gives seats [good, {}], each carrying its marker file's mtimeMs, and unreadable [broken.json], held.json still '{}' and good.json intact; the fixture broken.json really does not parse", () => underTmp(() => {
  const dir = seatsDir('unit-session')
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true })
  try {
    writeMarker(path.join(dir, 'good.json'), { agent: 'good', paneId: 'w1:g' })
    const rec = JSON.parse(fs.readFileSync(path.join(dir, 'good.json'), 'utf8'))
    assert.equal(rec.paneId, 'w1:g')
    assert.deepStrictEqual(rec, { agent: 'good', paneId: 'w1:g' })
    assert.ok(!fs.readdirSync(dir).some((f) => f.includes('.tmp.')))
    reserveMarker(path.join(dir, 'held.json'))
    assert.ok(fs.existsSync(path.join(dir, 'held.json')))
    assert.equal(fs.readFileSync(path.join(dir, 'held.json'), 'utf8'), '{}')
    assert.throws(() => reserveMarker(path.join(dir, 'held.json')))
    fs.writeFileSync(path.join(dir, 'broken.json'), 'not json')
    const partial = liveSeatsPartial('unit-session')
    assert.equal(partial.seats.length, 2)
    assert.equal(partial.unreadable.length, 1)
    assert.ok(partial.unreadable[0].endsWith('broken.json'))
    assert.deepStrictEqual(partial, { seats: [{ agent: 'good', paneId: 'w1:g' }, {}], unreadable: [path.join(dir, 'broken.json')] })
    assert.equal(partial.seats[0].markerMtimeMs, fs.statSync(path.join(dir, 'good.json')).mtimeMs)
    assert.equal(partial.seats[1].markerMtimeMs, fs.statSync(path.join(dir, 'held.json')).mtimeMs)
    assert.equal(fs.readFileSync(path.join(dir, 'held.json'), 'utf8'), '{}')
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'good.json'), 'utf8')), { agent: 'good', paneId: 'w1:g' })
    assert.throws(() => JSON.parse(fs.readFileSync(path.join(dir, 'broken.json'), 'utf8')))
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}))

// ---------------------------------------------------------------- isPaneNotFound

test("isPaneNotFound on herdr's reply on stderr, code pane_not_found: true", () => {
  assert.equal(isPaneNotFound({ stderr: '{"error":{"code":"pane_not_found","message":"x"},"id":"cli:pane:get"}' }), true)
})

test('isPaneNotFound on a transport_error with pane_not_found nested as its cause: false', () => {
  assert.equal(isPaneNotFound({ stderr: '{"error":{"code":"transport_error","cause":{"code":"pane_not_found"}}}' }), false)
})

test('isPaneNotFound on a message echoing pane_not_found in a command line: false', () => {
  assert.equal(isPaneNotFound({ message: 'Command failed: herdr pane get pane_not_found' }), false)
})

test('isPaneNotFound on an empty failure {}: false', () => {
  assert.equal(isPaneNotFound({}), false)
})
