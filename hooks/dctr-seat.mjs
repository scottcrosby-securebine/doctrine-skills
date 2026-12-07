// doctrine — seat marker hook (issue #17; panes cut by cut-list C2, e20-c2).
//
// One entry point for three events; the plugin's hooks.json points all three here and this file
// dispatches on `hook_event_name`. A seat gets no pane: the hook keeps the seat markers auto-cycle's
// liveWork (dctr-state.mjs) reads, and calls no herdr, hc or herdr-app for a seat.
//
//   SubagentStart  write the seat's marker under the session's state directory
//   SubagentStop   remove it. A codex rescue seat is the exception: its wrapper returns in about a minute
//                  while the job it started runs on, so its marker stays, naming the job record, until
//                  SessionEnd. A marker written before cut-list C2 that names a pane or tab also stays,
//                  rewritten as stopped so liveWork no longer counts it, for SessionEnd to close that pane
//   SessionEnd     unlink every seat marker that names no pane, and close the pane or tab any other marker
//                  names (a finished gate's, or a pre-cut seat's), except a gate still running, whose marker
//                  moves to the unowned gate directory and whose pane stays (E8-R13).
//                  A lock it cannot take inside the 1.5s budget hands the sweep to a detached `--sweep` child
//   SessionStart   Codex only, source clear: the same sweep, over the sessions whose markers name this
//                  pane, since Codex ends no session on /clear (E10-D22). The Claude Code hooks.json does
//                  not subscribe it; the Codex install does
//
// The same file serves Codex CLI: hostOf() in dctr-codexhost.mjs reads which harness sent the payload.
//
// It always exits 0. A hook that fails must never fail the run it is watching: this is not a gate,
// it cannot block a phase, it cannot reset a counter and it cannot produce a finding. Every reason
// it stood down is printed to stderr so that a skip and a silent success are never the same signal.
//
// It never writes into another tool's data directory. It reads the transcript path the harness
// hands it and writes only under its own session-scoped state directory. In the contained posture
// (DCTR_VIEW_REQUEST_DIR set) it writes no marker and makes no host call.

import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import {
  PREFIX, agentName, isSeatEvent, notSeatReason, placeSkipReason, nextIndex,
  errorLabel, codexJobMatch, CODEX_ROLE, sweepAction, movedGateName } from './dctr-naming.mjs'
import { hostOf, seatTranscriptPath, clearSweepSkip, clearSweepTargets, codexUnderClaude, UNDER_CLAUDE_WHY } from './dctr-codexhost.mjs'
import { SESSION_END_WAIT_MS, SWEEP_WAIT_MS, LOCK_TIMEOUT, gatesDir, withDirLock, stateDir, seatsDir, hookLog, liveSeats as readSeats, liveSeatsPartial, reserveMarker, writeMarker, withPlacementLock as placementLock, codexJobRecords, sessionsOfPane, sleepMs } from './dctr-state.mjs'
import { hostFor } from './dctr-host.mjs'

/**
 * SessionEnd's sweep, run inline by the hook under SESSION_END_WAIT_MS and by the detached `--sweep`
 * child under SWEEP_WAIT_MS. A gate that never closed its own pane or tab leaves it behind, and
 * nothing else will clear it, as does a seat marker written before cut-list C2; any other seat leaves
 * only its marker, which is unlinked. Returns 'busy' when a lock was not taken inside `waitMs`, having
 * changed nothing; every other outcome is logged here.
 */
function sweepSession(host, sessionId, waitMs, log) {
  // Enumerate, close and remove ALL INSIDE the placement lock. Reading the seats outside it let a
  // placement finish while this waited, and its brand-new marker was then deleted without its
  // pane being closed — an untracked pane nothing can ever find.
  const deadline = Date.now() + waitMs
  try {
    let removable = false
    placementLock(sessionId, () => {
      const { seats, unreadable } = liveSeatsPartial(sessionId)
      let failed = 0
      // A gate whose verdict is not written yet is still running (E8-R13): closing its pane kills
      // the check. Its marker MOVES instead, under the unowned directory's own lock (B6), and FIRST,
      // so a lock that is busy there hands the whole sweep off before anything has been closed and
      // the retry starts from the state this one found. The name carries the session id because
      // gate names are per session (F4). Its pane is left alone, and a placement in any session
      // later drops the marker only when a server-wide lookup says the pane is gone.
      const moving = seats.filter((seat) => sweepAction(seat, Boolean(seat?.file) && fs.existsSync(`${seat.file}.result`)) === 'move')
      if (moving.length) {
        fs.mkdirSync(gatesDir(), { recursive: true })
        withDirLock(gatesDir(), () => {
          for (const seat of moving) {
            try {
              // NEVER over an existing record. `claude --resume` keeps the session id and gate names
              // restart in an emptied seats directory, so this name can already hold a gate from this
              // id's earlier SessionEnd whose pane is still live; replacing it leaves that pane counted
              // by nothing. Checked under this directory's lock, which every move takes, so nothing can
              // appear between the check and the rename. An occupied name is a failed move.
              const dest = path.join(gatesDir(), movedGateName(sessionId, seat.agent))
              if (fs.existsSync(dest)) throw new Error(`${dest} already holds a moved gate`)
              fs.renameSync(path.join(seatsDir(sessionId), `${seat.agent}.json`), dest)
              log(`SessionEnd: gate ${seat.agent} is still running; its marker moved to ${gatesDir()} and its ${seat.tabId ? 'tab' : 'pane'} stays`)
            } catch (e) { failed += 1; log(`SessionEnd: could not move running gate ${seat.agent} (${String(e.message).split('\n')[0]}); keeping its record`) }
          }
        }, Math.max(0, deadline - Date.now()))
      }
      // Close every seat we can read. A close that FAILS is not "already gone" — a timeout or a
      // transport error leaves the pane alive — so it is counted, and anything uncounted keeps
      // the records that say how to tear it down.
      for (const seat of seats) {
        if (moving.includes(seat)) continue
        // A detached gate has no pane to close; its record goes with the directory, and its check runs on.
        if (sweepAction(seat, false) === 'leave') continue
        // A seat's marker names no pane (cut-list C2, D2): nothing is on screen to close, so it is unlinked
        // and counts as nothing failed. A gate's marker names no agent_id.
        if (seat?.agent_id && seat.agent && !seat.tabId && !seat.paneId) {
          try { fs.rmSync(path.join(seatsDir(sessionId), `${seat.agent}.json`), { force: true }) }
          catch (e) { failed += 1; log(`SessionEnd: could not remove seat marker ${seat.agent} (${String(e.message).split('\n')[0]}); keeping the state directory`) }
          continue
        }
        // A record that NAMES nothing cannot be closed. `reserveMarker` publishes `{}` and it
        // survives whenever a rollback's republish also failed, so this shape reaches disk; asking
        // herdr to close `undefined` turned a useless record into a failed close, which is a
        // different thing from a pane that would not die. Counted rather than ignored, so the
        // directory is kept with the evidence still in it.
        if (!seat || (!seat.tabId && !seat.paneId)) {
          failed += 1
          log('SessionEnd: a seat record names neither a pane nor a tab; there is nothing to close, keeping it')
          continue
        }
        // "Not found" is an answer, and the thing we were about to close is already
        // gone, which is the outcome we wanted. The seam returns 'gone' for that answer alone and throws for the rest.
        // herdr-lint: a close that throws is counted failed and keeps its record and the state directory; only the seam's 'gone' is an absence.
        try { if ((seat.tabId ? host.closeTab(seat.tabId, seat.terminal) : host.closePane(seat.paneId, seat.terminal)) === 'gone') log(`SessionEnd: ${seat.tabId || seat.paneId} was already gone`) }
        catch (e) { failed += 1; log(`SessionEnd: could not close ${seat.tabId || seat.paneId} (${String(e.message).split('\n')[0]}); keeping its record`) }
      }
      if (unreadable.length) log(`SessionEnd: ${unreadable.length} marker(s) could not be read; keeping the state directory`)
      if (failed || unreadable.length) return
      // Remove the CONTENTS while still holding the lock, and leave the lock itself: it lives
      // inside this directory, and a recursive removal deletes it part-way through, which lets a
      // waiting launcher place a seat into the very directory still being deleted.
      for (const name of fs.readdirSync(stateDir(sessionId))) {
        if (name === 'placement.lock') continue
        try { fs.rmSync(path.join(stateDir(sessionId), name), { recursive: true, force: true }) } catch { /* best effort */ }
      }
      removable = true
    }, waitMs)
    // The lock is released by now, so the directory can go. If anything above kept a record, this
    // does not run and the directory stays for a human to look at.
    // rmdir, NOT a recursive remove. The lock was released a line ago, and a waiting placement can
    // have taken it and published a marker by now; a recursive remove would carry both off, which
    // is the race moved outside the critical section rather than removed. rmdir fails ENOTEMPTY
    // against exactly that, and failing is the correct outcome.
    if (removable) try { fs.rmdirSync(stateDir(sessionId)) } catch { /* someone got in first, or it is already gone */ }
  } catch (e) {
    // A lock that stayed busy changed nothing, and the caller decides what that means.
    if (e.code === LOCK_TIMEOUT) return 'busy'
    // NOTHING is removed on this path, deliberately, and the two ways to get here are why. A read
    // that failed must not authorize a deletion: one truncated marker would otherwise destroy the
    // records of every healthy seat. And a lock that could not be taken must not be deleted out
    // from under whoever holds it. The cost of leaving it is a stale directory under the temp
    // directory that no later session reads; the cost of the alternatives is a live lock or the
    // only record of how to tear down a pane.
    log(`SessionEnd: swept nothing (${e.message}); state directory left in place for a human to remove`)
  }
  return null
}

if (process.argv[2] === '--sweep') {
  // The detached sweep SessionEnd hands off to when a lock is busy past its budget. Its stdin is not a
  // hook payload, so it runs before the payload read.
  const sid = process.argv[3]
  if (!sid) { console.error('usage: node dctr-seat.mjs --sweep <session-id>'); process.exit(1) }
  const log = (msg) => hookLog(sid, msg)
  if (sweepSession(hostFor(process.env), sid, SWEEP_WAIT_MS, log) === 'busy') log(`SessionEnd sweep: a lock was still busy after ${SWEEP_WAIT_MS}ms; swept nothing, state directory left in place for a human to remove`)
  process.exit(0)
} else {

let logSession = null
const log = (msg) => hookLog(logSession, msg)

// A marker reserved but not yet completed. A failure between the two would otherwise leak a
// half-written file that permanently consumes that seat name, so every exit path clears it.
let reserved = null
const releaseReserved = () => { if (reserved) { try { fs.rmSync(reserved, { force: true }) } catch { /* nothing to undo */ } reserved = null } }
const stand_down = (why) => { releaseReserved(); log(`${payload.hook_event_name || 'event'} skipped — ${why}`); process.stderr.write(`${PREFIX}: skipped — ${why}\n`); process.exit(0) }

let payload = {}
try {
  payload = JSON.parse(fs.readFileSync(0, 'utf8') || '{}')
} catch { stand_down('hook payload was not readable JSON') }

const event = payload.hook_event_name
const sessionId = payload.session_id
if (!sessionId) stand_down('no session_id in the payload')
logSession = sessionId
if (codexUnderClaude(process.env, hostOf(payload))) stand_down(UNDER_CLAUDE_WHY)

// Contained posture. DCTR_VIEW_REQUEST_DIR is an allowed mount (sbsforge: /bridge); its presence means this
// session runs inside a container that must reach nothing on the host. A seat has no pane to request, so the
// hook has nothing to do there, and it writes no marker, as it never has in this posture.
if (process.env.DCTR_VIEW_REQUEST_DIR) stand_down('contained (DCTR_VIEW_REQUEST_DIR set): a seat gets no pane and no view request')

const why = placeSkipReason(process.env)
if (why) stand_down(why)
// The host seam (dctr-host.mjs): herdr or herdr-core. Only the gate sweep and the Codex /clear sweep below call it.
const host = hostFor(process.env)

const liveSeats = () => readSeats(sessionId)
const withPlacementLock = (fn) => placementLock(sessionId, fn)
// The session cwd: the workspace a codex job record names. It is in the payload; process.cwd() stands in when it is not.
const cwd = payload.cwd || process.cwd()

// herdr-lint: its catch stands the hook down, which closes nothing and drops no marker.
try {
  if (event === 'SubagentStart') {
    if (!isSeatEvent(payload)) stand_down(notSeatReason(payload))
    fs.mkdirSync(seatsDir(sessionId), { recursive: true })

    const file = seatTranscriptPath(payload)
    if (!file) stand_down('could not resolve the seat transcript path')
    const why = withPlacementLock(() => {
      // Allocate the counter by creating the marker with O_EXCL and retrying on collision. The
      // lock covers this today, but the loop stays collision-safe on its own merits: a read-then-
      // write allocation loses one of two same-millisecond seats the moment the lock ever widens.
      // An unreadable marker makes the taken names unknown, so the seat stands down rather than guess.
      let seats
      try { seats = liveSeats() } catch (e) { return `could not read this session's seat markers (${e.message})` }

      const taken = seats.map((s) => s.agent)
      let n = nextIndex(payload.agent_type, taken)
      let marker = null, name = null, fatal = null
      // EEXIST is the name being taken, and it is the ONLY reason to try the next one. Every other
      // errno — EACCES on a seats directory we cannot write, ENOSPC on a full disk — will hit the
      // next name identically, so treating them all as collisions spun this loop forever WHILE
      // HOLDING THE PLACEMENT LOCK: measured at 1000 reservation attempts with no exit and no
      // deadline, blocking every seat behind it.
      //
      // No index bound here on purpose. One was added and removed in the same round: with the errno
      // split above, a real failure leaves through `fatal`, and unbounded EEXIST would need another
      // process to steal each freshly-chosen name in turn. `nextIndex` carries the only bound that fires.
      while (n && !marker && !fatal) {
        name = agentName(payload.agent_type, n)
        try {
          marker = path.join(seatsDir(sessionId), `${name}.json`)
          reserveMarker(marker)
          reserved = marker
        } catch (e) {
          if (e.code !== 'EEXIST') { fatal = e; marker = null; break }
          marker = null; n += 1
        }
      }
      if (fatal) return `could not reserve a seat marker (${fatal.message})`
      if (!marker) return 'could not allocate a seat name'

      // The record names the seat and nothing on screen: no pane, tab, label or session pane (D1).
      writeMarker(marker, { agent: name, agent_id: payload.agent_id, role: payload.agent_type, n, file })
      reserved = null   // complete: the marker is now a record rather than a reservation
      return null
    })
    if (why) stand_down(why)
  }

  if (event === 'SubagentStop') {
    if (!isSeatEvent(payload)) stand_down(notSeatReason(payload))
    // The readable seats are enough to remove THIS one. One truncated marker must not stand every
    // other seat down: preserving a record we cannot read must not abandon the ones we can.
    const { seats: readable, unreadable } = liveSeatsPartial(sessionId)
    if (unreadable.length) log(`markers that could not be read, left in place: ${unreadable.join(', ')}`)
    const seat = readable.find((s) => s.agent_id === payload.agent_id)
    if (!seat) stand_down(`no live seat recorded for ${payload.agent_id}`)

    if (seat.role === CODEX_ROLE) {
      // The wrapper has returned; the job has not. Its record is the newest one for this workspace
      // written since the seat started, allowing a minute for the plugin's own clock. The plugin
      // writes it after the wrapper is dispatched, so the record is polled for up to five seconds
      // inside the hook's ten. No record means the job never started, and the seat stops as any.
      let notBefore = 0
      try { notBefore = fs.statSync(path.join(seatsDir(sessionId), `${seat.agent}.json`)).mtimeMs - 60000 } catch { /* the epoch, then */ }
      const deadline = Date.now() + 5000
      let job
      do {
        sleepMs(500)
        job = codexJobMatch(codexJobRecords(cwd), cwd, notBefore)
      } while (!job && Date.now() < deadline)
      if (job) {
        // Record WHICH job this seat started, so liveWork reports it live while the job runs and not after (D3).
        // Under the placement lock and matched on identity: between this seat's read and this write the name can be
        // freed and reused by a NEW seat, and a write that trusted the name would replace that seat's record.
        // Under the lock, and NEVER without it: an unlocked fallback can rename over a replacement seat's record.
        // A marker whose job path could not be written still stays, and liveWork looks the job up for it.
        const recordJob = () => {
          const file = path.join(seatsDir(sessionId), `${seat.agent}.json`)
          let current = null
          try { current = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { /* gone or unreadable */ }
          // Absent counts as "not mine" too: recreating a marker someone removed publishes a seat that is gone.
          if (!current || current.agent_id !== seat.agent_id) { log(`stop ${seat.agent}: that marker is no longer this seat's; not recording the job path`); return }
          writeMarker(file, { ...seat, codexJob: job.file })
        }
        try { placementLock(sessionId, recordJob) }
        catch (e) { log(`stop ${seat.agent}: could not record the job path (${String(e.message).split('\n')[0]}); its marker stays until SessionEnd`) }
        log(`stop ${seat.agent}: codex job ${job.id || job.file} is ${job.status}; the marker stays until SessionEnd`)
        process.exit(0)
      }
      log(`stop ${seat.agent}: no codex job record for ${cwd} since the seat started; removing its marker as any seat's`)
    }

    // Remove by IDENTITY, under the same lock SubagentStart allocates names in. Removing by NAME,
    // outside the lock, could delete a REPLACEMENT's marker: the name can be freed and reused for a
    // new agent between the read above and this unlink. The read matched on agent_id; so does the write.
    placementLock(sessionId, () => {
      const file = path.join(seatsDir(sessionId), `${seat.agent}.json`)
      let current = null, unreadable = false
      try { current = JSON.parse(fs.readFileSync(file, 'utf8')) }
      catch (e) { if (e.code !== 'ENOENT') unreadable = true }
      if (unreadable) {
        // A record we cannot read is not an answer, here as everywhere else in this file.
        log(`stop ${seat.agent}: marker could not be read; leaving it for SessionEnd`)
      } else if (current && current.agent_id !== seat.agent_id) {
        log(`stop ${seat.agent}: that name now belongs to ${current.agent_id}; leaving its marker alone`)
      } else if (current && (current.paneId || current.tabId)) {
        // A marker written before cut-list C2 names its seat's pane or tab. Nothing here closes it now, so the record
        // stays for SessionEnd's sweep, the one path that does, marked stopped so liveWork no longer counts it.
        writeMarker(file, { ...current, stopped: true })
        log(`stop ${seat.agent}: its marker names ${current.tabId ? `tab ${current.tabId}` : `pane ${current.paneId}`}; marked stopped and left for SessionEnd to close`)
      } else {
        fs.rmSync(file, { force: true })
        log(`stop ${seat.agent}: marker removed`)
      }
    })
  }

  if (event === 'SessionStart') {
    // Codex's /clear (E10-D22, E8-D6 through E10's table). Codex ends no session on /clear, so SessionEnd never
    // sweeps the ending chat until the process exits; the new chat's SessionStart with source clear sweeps every other
    // session whose markers name this pane, by the same sweepSession SessionEnd runs, under the same 1.5 s budget and
    // the same hand-off to a detached `--sweep` child for a lock that stays busy. Claude Code keeps its SessionEnd sweep.
    const why = clearSweepSkip(payload)
    if (why) stand_down(why)
    const pane = host.self()?.pane
    if (!pane) stand_down(`${host.noSelf}, so no pane whose ending chat could be swept`)
    const deadline = Date.now() + SESSION_END_WAIT_MS
    for (const old of clearSweepTargets(sessionsOfPane(pane), sessionId, pane)) {
      log(`SessionStart clear: sweeping session ${old}, whose markers name this pane ${pane}`)
      const left = deadline - Date.now()
      if (left > 0 && sweepSession(host, old, left, log) !== 'busy') continue
      try {
        const child = spawn(process.execPath, [import.meta.filename, '--sweep', old], { detached: true, stdio: 'ignore' })
        child.unref()
        log(`SessionStart clear: a lock was busy past the budget; handed the sweep of ${old} to detached pid ${child.pid}`)
      } catch (e) { log(`SessionStart clear: the detached sweep of ${old} could not start (${e.message}); its state directory is left in place`) }
    }
  }

  if (event === 'SessionEnd') {
    // Inline under the 1.5s budget. A lock that is busy past SESSION_END_WAIT_MS is not a sweep that
    // failed, it is one that has not happened yet, so it goes to a detached child with its own longer
    // wait rather than being dropped: nothing after this hook would ever reclaim those panes.
    if (sweepSession(host, sessionId, SESSION_END_WAIT_MS, log) === 'busy') {
      try {
        const child = spawn(process.execPath, [import.meta.filename, '--sweep', sessionId], { detached: true, stdio: 'ignore' })
        child.unref()
        log(`SessionEnd: a lock was busy past ${SESSION_END_WAIT_MS}ms; handed the sweep to detached pid ${child.pid}`)
      } catch (e) { log(`SessionEnd: a lock was busy and the detached sweep could not start (${e.message}); state directory left in place`) }
    }
  }
  if (!['SubagentStart', 'SubagentStop', 'SessionEnd', 'SessionStart'].includes(event)) {
    stand_down(`no handler for ${event || 'an unnamed event'}; hooks.json subscribes to three, and a Codex install adds SessionStart`)
  }
} catch (e) {
  // herdr is pre-1.0 and its own notes say upgrades can require restarting the server. Every
  // non-zero exit from it is a skip with a reason, never something to diagnose from in here. A
  // throw that did not come from a spawn is this file's own defect, and is labelled as one.
  stand_down(`${errorLabel(e)}: ${String(e.message).split('\n')[0]}`)
}
process.exit(0)
}
