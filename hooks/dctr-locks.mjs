// The lock protocol the hooks and launchers share, moved whole out of dctr-state.mjs.
// dctr-state.mjs re-exports every name here but renewHeldLocks, which it did not export before, so its importers are
// unchanged. fs is imported as the default object dctr-state.mjs also uses, which hooks/dctr-pane.test.mjs counts the
// lock's renames on.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
/** How long a placement lock may sit before a provably dead holder loses it. */
export const PLACEMENT_STALE_MS = 10000

// Placement is a read-decide-split sequence, and doctrine dispatches waves: six SubagentStarts in
// one millisecond is the proven load. Unserialized, every one of them sees zero side seats and
// founds its own right-hand column. The lock makes marker state and pane geometry move together;
// a holder that died is stolen after 10s (60s when its pid cannot be judged: none published, or one
// from another pid namespace) so one crashed hook cannot blind every later seat.
// ONE LOCK PROTOCOL, used by both loops below and by dctr-pane.mjs. It was written twice, and the
// copies drifted until each carried defects the other did not, so the protocol lives here and the
// loops differ only in how they wait. A holder is identified by the pid it publishes AND the pid
// namespace that pid belongs to, and every step is expressed against that pair rather than against
// the pathname, which a competitor can take. The namespace is there because a pid means something
// only inside the namespace that issued it: Codex runs a model's commands in a sandbox with its own,
// where the launcher is pid 2, and on the host pid 2 is kthreadd and always alive. Two sandboxes can
// each hand out the same pid, so a pid alone cannot say whose lock it is either.

/** The fields of a `/proc/<pid>/stat` line from the state on (`[0]` is field 3, so field n is
 *  `[n - 3]`), split after the LAST `)`, because the command name before it may hold spaces and
 *  parentheses of its own. */
export const statFields = (text) => text.slice(text.lastIndexOf(')') + 2).split(' ')

/** This process's pid namespace, unique over time: the kernel's name for it (`pid:[4026531836]`) and
 *  the start time of the namespace's own pid 1 (field 22 of /proc/1/stat, clock ticks since boot),
 *  as `pid:[4026531836]@21`. The link alone is not unique: the kernel reuses a freed namespace's
 *  inode number, and every Codex sandbox runs its command as pid 2, so a later sandbox landing in a
 *  reused `pid:[N]` read a dead sandbox's lock as its own pid 2, alive forever.
 *  Where that start time cannot be read as this namespace's own (a /proc mounted for another
 *  namespace, whose `self` is not this pid, or a pid 1 it hides), the identity is the link and a
 *  random token, which no other process can match: every judge then takes the pid-less window, which
 *  renewal (renewHeldLocks) makes safe for a live holder. Never the link alone, which is the reuse
 *  defect. Null where there is no /proc at all, as on macOS, where every holder and judge agree on
 *  null and nothing changes. Read once: a process never leaves its pid namespace. */
let pidNs
export const ownPidNs = () => (pidNs === undefined ? (pidNs = readPidNs()) : pidNs)
function readPidNs() {
  let link
  try { link = fs.readlinkSync('/proc/self/ns/pid') } catch { return null }
  try {
    const start = fs.readlinkSync('/proc/self') === String(process.pid) ? statFields(fs.readFileSync('/proc/1/stat', 'utf8'))[19] : ''
    if (/^\d+$/.test(start)) return `${link}@${start}`
  } catch { /* not readable as this namespace's own */ }
  return `${link}@unknown:${crypto.randomUUID()}`
}

/** One published file of a lock: a string, `null` when there is provably no such file, and
 *  `undefined` when it is there and could not be read. Collapsing those two into one answer is what
 *  let a transient read error condemn a live holder — "I could not look" is not "nobody is there". */
const readLockFile = (lock, name) => {
  try { return fs.readFileSync(path.join(lock, name), 'utf8').trim() }
  catch (e) { return e.code === 'ENOENT' ? null : undefined }
}

/** The holder: `{ pid, ns }`, `null` when there is provably no pid file, and `undefined` when either
 *  file is there and could not be read. `ns` is null when no namespace was published: a holder on a
 *  platform with no /proc, or one running the previous revision of this file, which published a pid
 *  and nothing else. The namespace sits in its OWN file so that previous revision, still running in a
 *  consuming session that has not restarted, reads the pid file exactly as it always did. */
export const lockHolder = (lock) => {
  const pid = readLockFile(lock, 'pid')
  if (pid === null || pid === undefined) return pid
  const ns = readLockFile(lock, 'ns')
  return ns === undefined ? undefined : { pid, ns }
}

/** Whether two holder readings name the same holder: the pid and the namespace together. Two nulls
 *  (no pid file either time) are the same; an unreadable reading is never the same as anything. */
export const sameHolder = (a, b) => (a === null && b === null) || (!!a && !!b && a.pid === b.pid && a.ns === b.ns)

/** This process as a holder, in the shape lockHolder reads back. */
const selfHolder = () => ({ pid: String(process.pid), ns: ownPidNs() })

/** The locks this process holds, which renewHeldLocks keeps fresh. acquireLock and acquireRunLock add; releaseLock,
 *  releaseRunLock and ownsRunLock (on a lock no longer ours) remove. */
const heldLocks = new Set()

/** Renew every lock this process holds: set its mtime to now. A directory lock whose holder cannot be
 *  judged by its pid (another namespace, or none published) is broken on AGE, past the pid-less window,
 *  so a live one must never age that far; a run lock is never broken on age, and its renewal only feeds
 *  stop's freshness test. herdr() calls this before every call, and a herdr call is the only
 *  wait in any lock section that can approach the window. A holder that dies stops renewing, and its
 *  lock ages out as before. The renewal does not re-check that the lock is still ours: one stolen from
 *  us is renewed at most until our own section ends, which is already the stolen-lock residual
 *  breakStaleLock states. */
export function renewHeldLocks() {
  const now = new Date()
  for (const lock of heldLocks) { try { fs.utimesSync(lock, now, now) } catch { /* gone: releaseLock finds out */ } }
}

/** Take `lock` if it is free. Returns false if someone else holds it. **Throws** if the directory
 *  was taken but the pid could not be published: a holder no waiter can identify is indistinguish-
 *  able from an orphan, and entering the section anyway is exactly how a live holder gets stolen
 *  from. Publishing best-effort and continuing was the defect. */
/** Publish a pid EXCLUSIVELY. `wx` is what ties the write to the directory the caller created: a
 *  plain write lands in whatever now holds that name, so a holder that stalled between its mkdir and
 *  its write could publish into a REPLACEMENT holder's directory, read it back happily, and enter
 *  alongside it. Exported so a fixture can prove that property against a directory that already
 *  carries a pid, rather than asserting around it. */
export function publishPid(lock, pid) {
  fs.writeFileSync(path.join(lock, 'pid'), String(pid), { flag: 'wx' })
}

/** Publish the holder's pid namespace, exclusively, for the reason publishPid is. */
export function publishNs(lock, ns) {
  fs.writeFileSync(path.join(lock, 'ns'), ns, { flag: 'wx' })
}

export function acquireLock(lock) {
  try { fs.mkdirSync(lock, { recursive: false }) } catch { return false }
  const me = selfHolder()
  try {
    // `wx` is what ties the write to the directory we created. Writing by pathname does not: a
    // holder that stalls between the mkdir and the write can have its directory reaped and replaced,
    // then write its pid into the REPLACEMENT, read it back happily, and enter alongside the new
    // holder. O_EXCL makes exactly one of them win the publication and the other refuse.
    // The namespace goes FIRST. A holder killed between the two writes then leaves a namespace and no
    // pid, which is a pid-less lock and is broken on the pid-less window. The other order leaves a
    // pid with no namespace, which reads as the previous revision and is judged by that pid: from
    // the host, a sandboxed pid 2 that is alive forever, the defect the namespace exists to end.
    if (me.ns !== null) publishNs(lock, me.ns)
    publishPid(lock, me.pid)
    if (!sameHolder(lockHolder(lock), me)) throw new Error('pid readback did not match')
    heldLocks.add(lock)
  } catch (e) {
    // Hand it back safely. Simply deleting by pathname is the race a previous repair removed: the
    // empty directory can be reaped and re-acquired between the check and the delete, and a live
    // holder's lock goes with it. And simply LEAVING it was worse than the comment then claimed —
    // a directory we cannot read (a hostile umask, a mode we set ourselves) makes every later pid
    // read EACCES, which breakIfOrphaned correctly refuses to break, forever. So: restore a mode we
    // can read, then hand it to the same verified break every other caller uses, which renames it
    // aside and puts it back if anything has replaced it in the meantime.
    // BOTH, because the failure can be either. A hostile umask makes the directory unsearchable AND
    // the pid file unreadable; chmodding only the directory left the pid unreadable, so the break
    // below saw "I could not look", put the lock back, and nothing could ever acquire or reap it.
    // The namespace file is read beside the pid, so an unreadable one does exactly the same.
    try { fs.chmodSync(lock, 0o700) } catch { /* not ours to fix */ }
    try { fs.chmodSync(path.join(lock, 'pid'), 0o600) } catch { /* it may not exist at all */ }
    try { fs.chmodSync(path.join(lock, 'ns'), 0o600) } catch { /* nor this */ }
    const reaped = breakStaleLock(lock, null)
    throw new Error(`took ${path.basename(lock)} but could not publish a pid (${e.message}); not entering. ${reaped ? 'The empty lock was removed.' : 'Something else holds that name now; it was left alone.'}`)
  }
  return true
}

/** Release only what is still ours. A lock we were stolen from belongs to someone else now, and
 *  removing it by pathname would take their critical section with it. Returns whether we still
 *  held it, so a caller that cares can tell it was stolen mid-section. */
export function releaseLock(lock) {
  heldLocks.delete(lock)
  if (!sameHolder(lockHolder(lock), selfHolder())) return false
  try { fs.rmSync(lock, { recursive: true, force: true }) } catch { /* already released */ }
  return true
}

/** True only for a pid that reads back as a number and is running. EPERM means running under
 *  another user, which is still running. */
export function pidAlive(raw) {
  if (raw === null) return false
  const pid = Number(raw)
  if (!Number.isInteger(pid) || pid <= 0) return false
  try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' }
}

/** How long a break gate may sit before it is taken for a breaker that died inside its few steps. */
export const RUN_LOCK_GATE_MS = 60000

/** A run's single-instance lock (wake-all.lock, lanewatch.lock, lanewatch.start.lock) is one FILE, `pid <pid>\nns
 *  <ns or ->\ntoken <token>\n`, written whole under a name of its own and linked into place, so it appears complete or
 *  not at all: link fails on any name already there, file or directory, and no reader ever sees a holder half written
 *  (WB29: an empty pid file read as pid '' was judged dead). `{ pid, ns, token }`, `null` when there is no lock, and
 *  `undefined` when one is there and cannot be read as a holder, which is never broken. */
export function runLockHolder(lock) {
  let t
  try { t = fs.readFileSync(lock, 'utf8') } catch (e) { return e.code === 'ENOENT' ? null : undefined }
  const m = /^pid (\d+)\nns (.+)\ntoken (\S*)\n$/.exec(t)
  return m ? { pid: m[1], ns: m[2] === '-' ? null : m[2], token: m[3] } : undefined
}

/** Take the run lock if nothing holds that name: true when taken. `token` is written beside the pid. */
function acquireRunLock(lock, token) {
  const me = selfHolder(), part = `${lock}.new.${process.pid}`
  fs.writeFileSync(part, `pid ${me.pid}\nns ${me.ns ?? '-'}\ntoken ${token}\n`)
  try { fs.linkSync(part, lock) } catch (e) { if (e.code === 'EEXIST') return false; throw e } finally { fs.rmSync(part, { force: true }) }
  heldLocks.add(lock)
  return true
}

/** Whether a run lock may be broken: its holder, read whole, has exited, judged in this pid namespace. A lock that
 *  cannot be read, and a holder from another pid namespace (holderAlive null), are never broken. */
export function runLockDead(lock) {
  const h = runLockHolder(lock)
  return !!h && holderAlive(h, ownPidNs()) === false
}

/** Take a run's lock: true when taken, false while it is held. A take that throws is false.
 *
 *  A dead holder's lock is removed only under the gate `<lock>.break`, a directory one breaker at a time makes, and
 *  judged again inside it, so no put-back is needed. A gate older than RUN_LOCK_GATE_MS is removed and the take refused.
 *  A breaker stalled that long inside the gate can remove a lock taken meanwhile (WB30). The watcher re-reads its lock
 *  (ownsRunLock) before each poll and wake-all before each typing call, each stopping once it is not its own, which
 *  bounds that window to one poll or one typing call; start's lanewatch.start.lock is never re-read. */
export function takeRunLock(lock, token = '') {
  try {
    if (acquireRunLock(lock, token)) return true
    if (!runLockDead(lock)) return false
    const gate = `${lock}.break`
    try { fs.mkdirSync(gate) } catch {
      try { if (Date.now() - fs.statSync(gate).mtimeMs > RUN_LOCK_GATE_MS) fs.rmSync(gate, { recursive: true, force: true }) } catch { /* gone */ }
      return false
    }
    try { if (runLockDead(lock)) fs.rmSync(lock, { force: true }) } finally { fs.rmSync(gate, { recursive: true, force: true }) }
    return acquireRunLock(lock, token)
  } catch { return false }
}

/** Whether this process holds the run lock now; when it does, its time is renewed. */
export function ownsRunLock(lock) {
  const h = runLockHolder(lock)
  if (!h || !sameHolder(h, selfHolder())) { heldLocks.delete(lock); return false }
  try { const now = new Date(); fs.utimesSync(lock, now, now) } catch { /* gone: the next read says so */ }
  return true
}

/** Remove the run lock when this process holds it. */
export function releaseRunLock(lock) {
  heldLocks.delete(lock); if (sameHolder(runLockHolder(lock) ?? undefined, selfHolder())) fs.rmSync(lock, { force: true })
}

/** Whether `holder` is running, judged by a process whose pid namespace is `ownNs`: true or false
 *  when the holder's namespace is the judge's, and **null** when it is another one, because a pid
 *  issued in another namespace names some other process here or none. A holder that published no
 *  namespace (the previous revision, or a platform with no /proc) is judged by its pid, as it always
 *  was, which is also what makes both-absent count as the same namespace. */
export function holderAlive(holder, ownNs) {
  if (holder.ns !== null && holder.ns !== ownNs) return null
  return pidAlive(holder.pid)
}

/** The whole steal decision, in one place, for both waiting loops. The holder is read ONCE and the
 *  same reading is both judged and condemned, so the lock that is renamed away is the lock that was
 *  judged. Doing this twice, differently, is where two of the lock defects came from. */
/** How much longer a PID-LESS lock must sit before it is treated as an orphan.
 *
 *  A lock carrying a pid from the judge's own namespace can be judged directly: the pid is alive or
 *  it is not. A lock with none cannot be, and there are two ways to get one — a holder that died
 *  between its mkdir and its pid write, and a holder running an old revision of this file, which
 *  published no pid at all. Those are indistinguishable from the outside, and the second one is ALIVE
 *  and inside its section. A lock whose pid belongs to ANOTHER namespace cannot be judged either
 *  (holderAlive), so it takes this window too: it may be a live sandboxed holder or a dead one, and
 *  from here the two look the same.
 *
 *  withPlacementLock's own comment states the rule this branch was breaking: age alone never breaks
 *  a lock, because a holder waiting on a herdr call bounded at HERDR_TIMEOUT_MS can legitimately
 *  outlive any age the loop could pick. PLACEMENT_STALE_MS is 10s against a 30s herdr timeout, so
 *  the pid-less branch was condemning live holders at a third of the time one can honestly take.
 *
 *  What bounds a section against this window is RENEWAL, not the section's length: a holder
 *  refreshes its lock's mtime before every herdr call (renewHeldLocks), so the age a live holder can
 *  reach is the longest gap between two renewals, one herdr call of at most HERDR_TIMEOUT_MS plus the
 *  file work and sub-second settles around it. A section of many calls (a placement reads the layout
 *  and then one pane per marker) is unbounded in total and never ages. Six times the ordinary window
 *  (60s for placement, 180s for the tee lock) clears that 30s gap with room to spare;
 *  the deleted dctr-pane.selftest.mjs pinned the placement case, now dctr-pane.integration.test.mjs's
 *  renewal tests. The one holder that does not renew is one running
 *  a revision older than renewal, pid-less or foreign, and for it this window is the only bound: a
 *  section of several slow herdr calls can outlast it. The migration is what makes that reachable:
 *  these files ship to three consuming repos, and a session that has not restarted is still running
 *  the old protocol. */
export const PIDLESS_STALE_FACTOR = 6

export function breakIfOrphaned(lock, staleMs, pidlessMs = staleMs * PIDLESS_STALE_FACTOR) {
  const observedAt = Date.now()
  let age = null
  try { age = observedAt - fs.statSync(lock).mtimeMs } catch { return false }   // vanished: nothing to break
  const condemned = lockHolder(lock)
  if (condemned === undefined) return false          // could not look; never break on that
  // The window depends on what the lock told us about itself. Read the holder FIRST so the choice of
  // window is made on evidence rather than on a single figure that has to serve both cases. `alive`
  // is null for a lock that cannot be judged: no pid at all, or a pid from another namespace.
  const alive = condemned === null ? null : holderAlive(condemned, ownPidNs())
  if (age <= (alive === null ? pidlessMs : staleMs)) return false
  if (alive) return false
  // The lock can be re-taken between the age read and the holder read; the break re-checks the age.
  return breakStaleLock(lock, condemned, observedAt - (alive === null ? pidlessMs : staleMs))
}

/** Break a lock we have judged orphaned. The rename is atomic, but the judgement is not tied to it:
 *  between the check and the rename another waiter can break the lock and a third process acquire
 *  the freed name, and an unconditional rename then carries off that live holder's lock. So the
 *  holder that was condemned (`{ pid, ns }` as lockHolder read it, or null for a pid-less lock) is
 *  passed in and verified against whatever actually moved, pid and namespace both, and a mismatch is
 *  put straight back. Residual, stated rather than papered over: if the put-back loses a race for
 *  the name, the moved lock is dropped and its holder finds out at releaseLock. */
export function breakStaleLock(lock, condemned = null, staleBefore = null) {
  const aside = `${lock}.dead.${process.pid}.${Date.now()}`
  try { fs.renameSync(lock, aside) } catch { return false }
  // Compared in EVERY case, null included. Skipping the check when the condemned holder was null meant
  // breaking a genuinely pid-less orphan renamed away whatever had replaced it in the meantime —
  // which is a live holder's lock, taken by the one branch that did no verification at all.
  {
    const moved = lockHolder(aside)
    // `staleBefore`, where the caller judged on age: the moved lock must still be that old. A fresh
    // lock with the condemned identity is a replacement that renewed, or took the name, since the
    // judgement. An age it cannot read is put back, never destroyed.
    let stale = staleBefore === null
    if (!stale) { try { stale = fs.statSync(aside).mtimeMs <= staleBefore } catch { /* could not look */ } }
    if (!sameHolder(moved, condemned) || !stale) {
      try { fs.renameSync(aside, lock); return false } catch { /* the name was retaken; drop what we hold */ }
    }
  }
  try { fs.rmSync(aside, { recursive: true, force: true }) } catch { /* it is out of the way already */ }
  return true
}

/** A synchronous pause. The hook and the launcher have no event loop to yield to while they hold
 *  a lock or poll a file, so the wait blocks the thread. */
export const sleepMs = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

/** How long a caller waits for the placement lock. A placement gives up quickly because another wave
 *  is behind it. SessionEnd gives up quicker still, because Claude Code gives that hook 1.5s whatever
 *  hooks.json declares, and a wait past the lifetime of the process holding it is not a longer wait,
 *  it is a silent death: it was once 30000 against a hook SIGKILLed at 10s, killed mid-wait and
 *  logging nothing. The LAST chance is therefore the detached `--sweep` child SessionEnd hands the
 *  sweep to on a timeout, and SWEEP_WAIT_MS is the long wait. The inline wait sits well under 1.5s
 *  because node's start-up and the closes after the lock share that budget with it.
 *  `dctr-seat.test.mjs` clause 1bk pins that SWEEP_WAIT_MS is the longest wait, and
 *  `dctr-seat.integration.test.mjs` clause 1ay that SESSION_END_WAIT_MS fits the 1.5s budget. */
export const PLACEMENT_WAIT_MS = 5000
export const SESSION_END_WAIT_MS = 800
/** The detached `--sweep` child's wait, which SessionEnd hands the sweep to when the lock is not free
 *  inside its budget. It has no hook timeout over it, so it waits past a holder's longest herdr call. */
export const SWEEP_WAIT_MS = 60000
/** The code a lock wait that ran out throws with, so a caller can tell "busy" from every other failure. */
export const LOCK_TIMEOUT = 'ELOCKTIMEOUT'

/** The lock on one directory: the session's state directory for placement, and the unowned gate
 *  directory for moves into it and drops from it (B6). One protocol for both. */
export function withDirLock(dir, fn, waitMs = PLACEMENT_WAIT_MS) {
  const lock = path.join(dir, 'placement.lock')
  // The parent has to exist first. mkdir of a lock inside a directory that is not there yet fails
  // with ENOENT on every pass, so the wait runs to its deadline and blames a holder that never
  // existed. The tee lock carried this same defect and was repaired; this one was not.
  try { fs.mkdirSync(path.dirname(lock), { recursive: true }) } catch { /* acquireLock reports it */ }
  const deadline = Date.now() + waitMs
  for (;;) {
    if (acquireLock(lock)) break
    // Age alone never breaks a lock. A holder waiting on a herdr call bounded at HERDR_TIMEOUT_MS
    // can legitimately outlive any age this loop could pick, and stealing from a live holder puts
    // two placements on the same layout.
    breakIfOrphaned(lock, PLACEMENT_STALE_MS)
    // Checked on every path through the loop: a `continue` used to skip it, which is the recorded
    // spin-forever defect here.
    if (Date.now() > deadline) throw Object.assign(new Error(`lock on ${path.basename(dir)} timed out after ${waitMs}ms`), { code: LOCK_TIMEOUT })
    sleepMs(50)
  }
  // fn stands down by returning a reason, never by exiting: process.exit skips finally and the
  // leaked lock would cost every seat behind it the full staleness window.
  try { return fn() } finally { releaseLock(lock) }
}
