// doctrine — the auto-cycle typer (E8-D15).
//
// Spawned detached by dctr-cycle.mjs's Stop with one JSON argument: the pane, the session, the Stop's transcript path
// and byte length, the Stop's start time, the record, the tree hash, the session's repo, the cycle number, the phase
// and the claim key (claimKey at launch), and the host. It never reads the screen (E8-R12), except on Codex, where it reads
// the pane before each send for an empty composer (E10H-R4-B1), and for nothing else. On Codex it also reads the pane's
// gated marker, which the prompt gate writes when it blocks the resume line (E10 S1). It reserves the claim
// `<autocycle dir>/<session>.<key>.claim` and writes its pid into it, ending with nothing sent when the claim is
// already taken (one launch per record state, RB3-1). It sends no /clear, and waits with no time limit, while any
// other claim on its pane is held, a sender's or the lane watcher's (D148). Then it loops: each poll it gathers what typerStep in
// dctr-typerstep.mjs needs (the record, the stop file, herdr's pane reading, the restore file, the transcripts) and does what
// typerStep decides, which decides every step: wait, abort with nothing written, pause, send /clear, send the resume
// line (RESUME_LINE, the /doctrine:doctrine-resume command) or confirm the new session's first turn. The typer itself
// pauses with R17 when a send fails and on an unexpected error. It appends `auto-cycle: cycle <n> tree <hash>` once,
// when typerStep says the observation first shows the /clear took, never on the /clear send (LN12, E8-D28). Waits are counted in polls, never read off the wall
// clock (RB2-4). A pause appends one paused line and raises its toast and token; the next Stop, Notification or
// StopFailure prints its pane message (SP1). With DCTR_VIEW_REQUEST_DIR set it exits in its first lines and calls no
// herdr.

import fs from 'node:fs'
import path from 'node:path'
import { typerStep, typedAfter, userTyped, transcriptEntries, TYPER_TIMES } from './dctr-typerstep.mjs'
import {
  READY_STATUSES, RESUME_LINE, autoCycleActive, stopFileRepo, repoOf, pauseReason, R17_WHY, pausedSinceClaim as pausedSinceClaimOf,
} from './dctr-pauses.mjs'
import { CODEX_RESUME_LINE, composerIdle, codexAborted } from './dctr-codexhost.mjs'
import { parseRecord } from './dctr-record.mjs'
import {
  herdr, herdrText, claimFile, restoreFile, gatedFile, reserveMarker, writeMarker, appendRecordLine, appendPaused, alertPaused,
  hookLog, sleepMs, paneClaimHeld,
} from './dctr-state.mjs'

// Contained: never cycled, and not a stop of its own; the Stop hook already wrote R13 for this session.
if (process.env.DCTR_VIEW_REQUEST_DIR) process.exit(0)
let a = null
try { a = JSON.parse(process.argv[2]) } catch { /* not ours to run */ }
if (!a?.pane || !a.session || !a.record || !a.transcript || !Number.isFinite(a.length) || !Number.isFinite(a.stopAt) || !Number.isInteger(a.keyLine)) process.exit(0) // not a launch the Stop hook made: nothing began, nothing to record
const log = (m) => hookLog(a.session, `auto-cycle typer: ${m}`)
// Codex (E10): the rollout is read as Codex writes it, the resume line is the skill's $-mention, the pane is read for
// the composer every send checks, and the gated marker settles a resume line the prompt gate blocked.
const codex = a.host === 'codex'
let times = TYPER_TIMES
try { times = { ...TYPER_TIMES, ...JSON.parse(process.env.DCTR_TYPER_TIMES || '{}') } } catch { /* the defaults */ }

/** Entries appended to a transcript at or after byte `from`, as transcriptEntries reads them: `{ entries, partial }`.
 *  Null when the file could not be read, is now shorter than `from`, or holds a damaged line before its last: none
 *  says there are no new entries (RB2, RB6-1). */
function entriesFrom(file, from = 0) {
  let text = ''
  try {
    const fd = fs.openSync(file, 'r')
    try {
      const size = fs.fstatSync(fd).size
      if (size < from) { log(`the transcript ${file} is ${size} bytes, shorter than the ${from} recorded at the Stop`); return null }
      const buf = Buffer.alloc(Math.max(0, size - from))
      fs.readSync(fd, buf, 0, buf.length, from)
      text = buf.toString('utf8')
    } finally { fs.closeSync(fd) }
  } catch (e) { log(`the transcript ${file} could not be read (${e.code || e.message})`); return null }
  const read = transcriptEntries(text, codex ? 'codex' : 'claude')
  if (read === null) log(`the transcript ${file} holds a line that does not parse before its last line`)
  // Codex: whether the chat's rollout shows a turn interrupted, which transcriptEntries' messages cannot (E10H-R4-B1).
  return read && codex ? { ...read, aborted: codexAborted(text) } : read
}

function pausing(reason) {
  const { written } = appendPaused(a.record, reason)
  // The toast and token only: the pane message is printed by the next Stop, Notification or StopFailure hook (SP1).
  const alerted = alertPaused({ recordPath: a.record, repo: path.basename(path.resolve(a.project || '.')), phase: a.phase, paneId: a.pane, sessionId: a.session, log })
  log(`${written ? 'paused' : 'pause not written, the same pause already stands'}: ${reason}${alerted ? '; alerted' : ''}`)
  process.exit(0)
}

try {
  // Taken: another typer holds or has used this record state, and it records its own outcome.
  try { reserveMarker(claimFile(a.session, a.keyLine)) } catch { log('the claim is already taken; nothing sent'); process.exit(0) }
  writeMarker(claimFile(a.session, a.keyLine), { pid: process.pid, pane: a.pane })
  const repos = [a.project, repoOf(a.record, fs.existsSync)]

  const send = (text) => {
    try { herdr(['pane', 'run', a.pane, text]) } // herdr-lint: a failed send pauses with R17 and nothing follows it; nothing is closed
    catch (e) { log(`herdr pane run failed (${String(e.message).split('\n')[0]})`); pausing(pauseReason('R17', R17_WHY.send)) }
  }
  const readPane = () => {
    try {
      const reply = herdr(['pane', 'get', a.pane]) // herdr-lint: a failed read pauses with R17; nothing is sent or closed on it
      const p = reply?.result?.pane
      if (p !== undefined && p !== null) return { status: p.agent_status, focused: p.focused, session: p.agent_session?.value }
      log('herdr pane get carried no pane')
    } catch (e) { log(`herdr pane get failed (${String(e.message).split('\n')[0]})`) }
    return { error: true }
  }
  // A restore file that cannot be read or parsed, a half-written one included, is no restore yet: the typer waits for
  // it, never resumes on it, and past the wait pauses as typerStep decides from herdr's reading: R18 on the old
  // session, R14 on another, R17 on no reading.
  const readRestore = () => {
    try {
      const r = JSON.parse(fs.readFileSync(restoreFile(a.pane), 'utf8'))
      return r.session_id && r.session_id !== a.session ? { session: r.session_id, transcript: r.transcript_path } : null
    } catch { return null }
  }

  // The pane's recent text, or null when herdr could not read it: Codex only, for the composer before each send.
  const paneText = () => {
    try { return herdrText(['pane', 'read', a.pane, '--source', 'recent', '--lines', '80']) } // herdr-lint: a failed read is null, which never reads as an empty composer
    catch (e) { log(`herdr pane read failed (${String(e.message).split('\n')[0]})`); return null }
  }
  // The session the prompt gate blocked a marked line in, since the /clear: Codex only, read after the resume line. A
  // marker that cannot be read or parsed is none yet.
  const readGated = () => { try { return JSON.parse(fs.readFileSync(gatedFile(a.pane), 'utf8')).session_id || null } catch { return null } }

  // The typer's clock: poll intervals waited, not wall time (RB2-4).
  let now = 0, stage = 'clear', stageStart = 0, notIdleSince = null, restore = null, restoreSeen = null, resumes = 0, partialSince = null, cycled = false, absentSince = null
  for (;;) {
    const rec = parseRecord(fs.readFileSync(a.record, 'utf8'))
    const stopRepo = stopFileRepo(repos, fs.existsSync)
    // The record's own half of B1, without the stop file: an off or closed record aborts whether or not the stop file
    // exists too, and only an active one pauses on it (RB4-1).
    const active = autoCycleActive(rec.entries, false)
    // Claude Code writes the restore file before the resume is typed; Codex only once it is sent (its SessionStart
    // fires at the new chat's first prompt), so on Codex it is read while confirming.
    if ((stage === 'resume' || (codex && stage === 'confirm')) && !restore) { restore = readRestore(); if (restore) restoreSeen = now }
    // Since the claim means after the key line the Stop computed at launch (claimKey, its latest auto-cycle line after the session skip), never
    // after a fresh read, so a pause written between the Stop and this typer's start still stops it (RB8-1), after the
    // session skip (pausedSinceClaim in dctr-pauses.mjs).
    // Read after the restore file, so the poll that first finds the new session counts its pauses as that session's.
    const pausedSinceClaim = pausedSinceClaimOf(rec.entries, a.keyLine, [a.session, restore?.session].filter(Boolean))
    const pane = active && !stopRepo && !pausedSinceClaim ? readPane() : null
    notIdleSince = pane && !pane.error && pane.focused === false && !READY_STATUSES.includes(pane.status) ? (notIdleSince ?? now) : null
    // The old transcript before the /clear, the new session's after it, read once per poll: typing into either (K2-R16,
    // DP-1) and the first turn. A last line still being written holds the step until it completes (RB6-1).
    const old = stage === 'clear' ? entriesFrom(a.transcript, a.length) : null
    const fresh = stage !== 'clear' && restore ? entriesFrom(restore.transcript) : null
    partialSince = old?.partial || fresh?.partial ? (partialSince ?? now) : null
    // Codex: the pane read each poll the typer may send on, for the composer before every send (E10H-R4-B1).
    const text = codex && pane ? paneText() : undefined
    // Codex: how long the pane has read with no composer line, from the first such read (E10-D28).
    absentSince = composerIdle(text) === 'absent' ? (absentSince ?? now) : null
    // Before the /clear, a claim on this pane other than this typer's own holds it (D148): read after its own was taken.
    const otherClaim = stage === 'clear' && paneClaimHeld(a.pane, claimFile(a.session, a.keyLine))
    const step = typerStep({
      stage, active, stopRepo, pausedSinceClaim, pane, oldSession: a.session, restore, resumes, times, cycled, otherClaim,
      midWrite: partialSince === null ? null : now - partialSince,
      grew: stage === 'clear' ? (old === null ? null : old.entries.some((e) => typedAfter(e, a.stopAt))) : false,
      typedNew: fresh === null ? null : fresh.entries.some(userTyped),
      host: a.host, composer: composerIdle(text), gated: codex && stage === 'confirm' ? readGated() : null,
      aborted: stage === 'confirm' && fresh ? fresh.aborted : null,
      firstTurn: stage === 'confirm' && Boolean(fresh?.entries.some((e) => e?.type === 'assistant')),
      absentFor: absentSince === null ? 0 : now - absentSince,
      waited: now - stageStart, notIdle: notIdleSince === null ? 0 : now - notIdleSince, sessionWait: restoreSeen === null ? 0 : now - restoreSeen,
    })
    if (step.cycle) {
      appendRecordLine(a.record, `- auto-cycle: cycle ${a.n} tree ${a.hash}`)
      cycled = true
      log(`the /clear took, cycle ${a.n}`)
    }
    if (step.act === 'wait') { sleepMs(times.poll); now += times.poll; continue }
    // An abort writes nothing because its stop is already recorded: the user's own off line, a state line no longer
    // Open or Blocked (with or without a stop file), or a paused line written since the claim that the session skip
    // leaves (pausedSinceClaim in dctr-pauses.mjs). A confirm is success.
    // Every other stop is a pause: R1 for a stop file on a record still active, R14 to R18 for a failure (RN3-3, RB4-1).
    if (step.act === 'abort' || step.act === 'confirm') { log(`${step.act}: ${step.reason}`); process.exit(0) }
    if (step.act === 'pause') pausing(step.reason)
    if (step.act === 'clear') {
      // typerStep sends a Codex /clear only on pane text it read this poll (codexSendGuard). A restore file or gated
      // marker from an earlier cycle in this pane is removed first, so either one read after the /clear is this cycle's.
      fs.rmSync(restoreFile(a.pane), { force: true })
      fs.rmSync(gatedFile(a.pane), { force: true })
      send('/clear')
      log(`sent /clear, cycle ${a.n}`)
      stage = 'resume'; stageStart = now
    } else if (step.act === 'resume') {
      send(codex ? CODEX_RESUME_LINE : RESUME_LINE)
      resumes += 1
      log(`sent the resume line (${resumes})`)
      stage = 'confirm'; stageStart = now
    }
  }
} catch (e) {
  log(`typer error (${String(e?.message || e).split('\n')[0]})`)
  try { pausing(pauseReason('R17', R17_WHY.error)) } catch { process.exit(0) }
}
