// doctrine — the seat hook's and the launchers' on-disk state and herdr call.
//
// The seat hook (dctr-seat.mjs) writes its markers, and the gate runner (dctr-gate.mjs) and pane launcher place
// panes beside one session, all under one lock over one marker directory: a gate that placed itself without the
// lock would found a second column the next one never sees. Everything here is I/O; the decisions
// stay pure in the decision modules beside it (dctr-naming.mjs and the others e20-split moved out of the deleted
// dctr-lib.mjs), so their tests run them with no herdr present.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { PREFIX, parseHerdr, movedGateName, movedGateVerdict, paneToken, GATE_ROLE, agentName, nextIndex, CODEX_ROLE, codexJobMatch } from './dctr-naming.mjs'
import {
  pausedLine, pauseCode, EVENT_PAUSES, standingPauses, ownPauses, pauseStands, pauseMessage, pauseActionAt, autocycleToken, autocycleTokenArgs,
  pauseToastArgs, seatLive, repoOf, READY_STATUSES,
} from './dctr-pauses.mjs'
import { followLinks } from './dctr-shell.mjs'
import { parseRecord } from './dctr-record.mjs'
import { renewHeldLocks, statFields, sleepMs, pidAlive, withDirLock, PLACEMENT_WAIT_MS } from './dctr-locks.mjs'
export {
  acquireLock, breakIfOrphaned, breakStaleLock, holderAlive, LOCK_TIMEOUT, lockHolder, ownPidNs, ownsRunLock, pidAlive, PIDLESS_STALE_FACTOR, PLACEMENT_STALE_MS, PLACEMENT_WAIT_MS, publishNs, publishPid, releaseLock, releaseRunLock, RUN_LOCK_GATE_MS, runLockDead, runLockHolder, sameHolder, SESSION_END_WAIT_MS, sleepMs, statFields, SWEEP_WAIT_MS, takeRunLock, withDirLock,
} from './dctr-locks.mjs'

const tmpRoot = () => process.env.TMPDIR || os.tmpdir()
export const stateDir = (sessionId) => path.join(tmpRoot(), `${PREFIX}-${sessionId}`)
export const seatsDir = (sessionId) => path.join(stateDir(sessionId), 'seats')

/** Best-effort append to the session's hook.log; never throws. Hook output goes to a stream nobody
 *  reads, so a stand-down or a fallback that fired left no trace the first time it mattered (F14,
 *  2026-08-31). The launcher writes here too, so a gate that stood down is found where a seat is. */
export function hookLog(sessionId, msg, create = true) {
  if (!sessionId) return
  try {
    // `create` false: a process that may outlive its session (the Codex watcher) never re-creates the state dir the
    // session's end removed (R4-N2); it appends only while the dir is there.
    if (create) fs.mkdirSync(stateDir(sessionId), { recursive: true })
    else if (!fs.existsSync(stateDir(sessionId))) return
    fs.appendFileSync(path.join(stateDir(sessionId), 'hook.log'), `${new Date().toISOString()} ${msg}\n`)
  } catch { /* logging must never be the failure */ }
}

/** A hook's stand-down: the reason to the session's hook.log and to stderr, then exit 0, so a skip and a silent
 *  success never look alike. `sessionId` is a function, read at the call, since a hook learns its session id
 *  only once its payload parses. */
export const standDown = (event, name, sessionId) => (why) => {
  hookLog(sessionId(), `${event} ${name} skipped — ${why}`)
  process.stderr.write(`${PREFIX}: ${name} skipped — ${why}\n`)
  process.exit(0)
}

// `timeout` is the Q14 bound made real: without it a stalled herdr holds an operation forever, and
// a caller holding a staleness-breakable lock then has that lock stolen out from under it while it
// is still running. execFileSync kills the child and throws at the bound, so the caller refuses.
export const HERDR_TIMEOUT_MS = 30000
// Every herdr call renews the locks this process holds first (renewHeldLocks), because a herdr call
// is the one wait inside a lock section that can run to HERDR_TIMEOUT_MS.
// `timeout` lowers that bound for one call, as a caller with its own deadline needs (the sender's wake).
export const herdr = (args, timeout = HERDR_TIMEOUT_MS) => { renewHeldLocks(); return parseHerdr(execFileSync('herdr', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout })) }
/** A herdr call whose answer is text, not JSON: `pane read` (the Codex typer's one screen read, Q6). Throws as herdr() does. */
export const herdrText = (args) => execFileSync('herdr', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: HERDR_TIMEOUT_MS })
/** herdr-core's two commands, `hc` and `herdr-app`, under the same bound and the same lock renewal as herdr(), and the
 *  python3 that types for it, whose `input` is its stdin; `timeout` lowers the bound for one call, as herdr()'s does.
 *  Only the host seam (dctr-host.mjs) calls it. Returns stdout; throws as herdr() does. */
export const hostExec = (bin, args, input, timeout = HERDR_TIMEOUT_MS) => { renewHeldLocks(); return execFileSync(bin, args, { encoding: 'utf8', input, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], timeout }) }

/** herdr answers a pane that does not exist with **exit 1 and a structured error code**, not with a
 *  null pane, so `execFileSync` throws and every caller that read a throw as "I could not look"
 *  could never conclude "it is gone". That made `alive = false` unreachable: after the user closed a
 *  pane — the documented lifecycle — its transcript could never be reopened, and the marker that
 *  said so was never swept either. This is the same distinction the file readers already make
 *  between ENOENT and every other errno: an answer is not a failed observation. */
function herdrErrorCode(e) {
  // Parse, do not grep. A substring hunt across three concatenated streams calls a TRANSPORT failure
  // an answer whenever the string appears anywhere in it — nested under another error's cause, or
  // echoed back inside the command line Node puts in the message. These predicates now delete and
  // truncate things at several sites, so this reads the TOP-LEVEL code or it says nothing.
  for (const stream of [e?.stderr, e?.stdout]) {
    const text = String(stream ?? '')
    for (const line of text.split('\n')) {
      const t = line.trim()
      if (!t.startsWith('{')) continue
      try { const code = JSON.parse(t)?.error?.code; if (code) return code } catch { /* not this line */ }
    }
  }
  return null
}

export const isPaneNotFound = (e) => herdrErrorCode(e) === 'pane_not_found'

/** The SAME distinction for tabs, and it needs its own predicate because herdr answers a missing tab
 *  with `tab_not_found`, a DIFFERENT code. Widening the pane predicate to cover both would make a
 *  transport failure on a pane look like an answer whenever the tab code appeared in it, and the
 *  whole point of reading the top-level code is that the two are not interchangeable. Confirmed by
 *  asking the tool: `herdr tab close <gone>` answers `{"error":{"code":"tab_not_found",...}}`. */
export const isTabNotFound = (e) => herdrErrorCode(e) === 'tab_not_found'

/** One marker, or a throw that NAMES IT. These directories are shared and never fully swept, and a
 *  single unparseable file stops every placement on the host — an `open` cannot even sweep it,
 *  because the sweep runs after the parse. The path is the whole of what makes that recoverable:
 *  without it the operator is told a refusal and given nothing to act on. */
function readMarker(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) }
  catch (e) { throw new Error(`${file}: ${e.message}`) }
}

/** Write a marker so that it can never be read half-written. An interrupted direct write leaves
 *  malformed JSON in a shared directory, and after the readers were made strict that one file
 *  refuses every placement in every session until a human removes it. Rename is atomic: a reader
 *  sees the old file or the new one, never a partial. */
export function writeMarker(file, record) {
  const tmp = `${file}.tmp.${process.pid}`
  fs.writeFileSync(tmp, JSON.stringify(record))
  fs.renameSync(tmp, file)
}

/** Reserve a marker name exclusively, without ever publishing an empty file. `wx` creates and then
 *  writes, and a hook killed between the two leaves a zero-byte marker that the strict readers
 *  reject exactly like a truncated one — which then stands down every later seat in the session.
 *  link(2) still fails EEXIST when the name is taken, so exclusivity is unchanged. */
export function reserveMarker(file) {
  const tmp = `${file}.tmp.${process.pid}`
  fs.writeFileSync(tmp, '{}')
  try { fs.linkSync(tmp, file) } finally { try { fs.rmSync(tmp, { force: true }) } catch { /* gone */ } }
}

/** The readable seats, and the markers that could not be read, kept apart. `liveSeats` throws for
 *  anything that COUNTS — an unknown count must never become a small one — but a cleanup path needs
 *  the opposite: one unreadable marker must not abandon every healthy seat's marker. Preserving the
 *  record that cannot be read does not require abandoning the ones that can. Callers that tear
 *  things down use this; callers that decide placement use liveSeats. */
export function liveSeatsPartial(sessionId) {
  let names
  try { names = fs.readdirSync(seatsDir(sessionId)) }
  catch (e) { if (e.code === 'ENOENT') return { seats: [], unreadable: [] } ; throw e }
  const seats = [], unreadable = []
  for (const f of names.filter((n) => n.endsWith('.json'))) {
    const file = path.join(seatsDir(sessionId), f)
    // A marker removed between the listing and this read is gone, not unreadable (R-A2). Its time comes from the file
    // the contents came from, so a rename-replace between the two cannot pair old contents with a new time (R-A2).
    let fd = null
    try {
      fd = fs.openSync(file, 'r')
      const seat = JSON.parse(fs.readFileSync(fd, 'utf8'))
      Object.defineProperty(seat, 'markerMtimeMs', { value: fs.fstatSync(fd).mtimeMs, enumerable: false })
      seats.push(seat)
    } catch (e) { if (e.code !== 'ENOENT') unreadable.push(file) } finally { if (fd !== null) fs.closeSync(fd) }
  }
  return { seats, unreadable }
}

/** Every seat this session has live, newest last. A directory that is not there yet really is no
 *  seats. A marker that cannot be read or parsed is **not** zero seats and not one fewer: it makes
 *  the count unknown, so it throws. Swallowing it turned one unreadable file into spare capacity in
 *  a cap, which is how a pane gets split onto a full column. Callers that must not fail — the stop
 *  and SessionEnd sweeps — catch it and say so. */
export function liveSeats(sessionId) {
  let names
  try { names = fs.readdirSync(seatsDir(sessionId)) }
  catch (e) { if (e.code === 'ENOENT') return []; throw e }
  return names.filter((f) => f.endsWith('.json'))
    .map((f) => readMarker(path.join(seatsDir(sessionId), f)))
}

/**
 * Interactive session panes opened by dctr-pane.mjs. Their markers live OUTSIDE the session state
 * directory on purpose, because those panes must survive SessionEnd, and the sweep there iterates
 * liveSeats() — so they are deliberately NOT returned by it and nothing in the stop or SessionEnd
 * path can reach them. They are read here for one reason: a pane the user is watching still
 * occupies a slot in the side column, so gate and pane PLACEMENT must count and stack around it.
 * Counting and destroying need different readers; sharing one reader is what would put these panes
 * back under the sweep they were moved out of.
 */
/** The one derivation of the interactive marker directory. The launcher writes here and reads here
 *  when it places, and so does the gate launcher, so a second expression for the same path is a fork that agrees only
 *  by accident: it used to be spelled out again as a literal in dctr-pane.mjs. */
export const panesDir = () => path.join(tmpRoot(), `${PREFIX}-panes`)

/**
 * The unowned gate directory. A gate still running when its session ends has its marker MOVED here
 * by SessionEnd (E8-R13), because its pane must outlive the session and still count against the cap
 * of whichever session is placing beside it now. Its own name, not panesDir: an interactive pane
 * marker and a moved gate marker are judged by different rules, and one directory would make every
 * reader of either tell them apart by shape. `root` exists for the gate's own completion, which runs
 * in a pane shell with a fresh environment and so derives the root from its marker path instead.
 */
export const gatesDir = (root = tmpRoot()) => path.join(root, `${PREFIX}-gates`)

/** Where SessionEnd moves the marker at `marker`, derived from that path alone: the gate's `--run`
 *  process runs in a pane whose TMPDIR need not match the session's, and the marker path is the one
 *  thing both share. Null for a path that is not `<root>/dctr-<session>/seats/<name>.json`. */
export function movedGatePath(marker) {
  const seats = path.dirname(marker), state = path.dirname(seats), base = path.basename(state)
  if (path.basename(seats) !== 'seats' || !base.startsWith(`${PREFIX}-`)) return null
  return path.join(gatesDir(path.dirname(state)), movedGateName(base.slice(PREFIX.length + 1), path.basename(marker, '.json')))
}

/**
 * A detached gate's marker (E10H-B4): the claude -p red team the Codex reference launches runs with no pane, and
 * nothing else shows the Stop hook it is running (liveWork reads markers). So it gets a gate marker with no pane,
 * `detached: true`, in the session's seats directory, under the next free gate name; seatLive keeps it live until
 * `<file>.result` exists, and the launcher's --run drops it when it writes that file. It holds no column slot
 * (sideOccupants) and is never closed or moved by a sweep (sweepAction). Returns the marker's path, or null when none
 * could be written, which leaves the gate running as it always has, unseen.
 */
export function writeDetachedGate(sessionId, file, label) {
  try {
    fs.mkdirSync(seatsDir(sessionId), { recursive: true })
    const taken = liveSeatsPartial(sessionId).seats.map((s) => s.agent).concat(movedGateNames(sessionId))
    for (let n = nextIndex(GATE_ROLE, taken); n; n = nextIndex(GATE_ROLE, taken)) {
      const agent = agentName(GATE_ROLE, n), marker = path.join(seatsDir(sessionId), `${agent}.json`)
      try { reserveMarker(marker) } catch (e) { if (e.code !== 'EEXIST') throw e; taken.push(agent); continue }
      writeMarker(marker, { agent, role: GATE_ROLE, n, tabId: '', paneId: '', file, label, detached: true })
      return marker
    }
  } catch { /* no marker: the gate still runs */ }
  return null
}

/** The gate names this session id holds in the unowned directory, readable or not: a name is taken
 *  by the file, whatever is in it. A directory not there yet holds none. */
export function movedGateNames(sessionId) {
  let names
  try { names = fs.readdirSync(gatesDir()) }
  catch (e) { if (e.code === 'ENOENT') return []; throw e }
  const prefix = `${sessionId}.`
  return names.filter((f) => f.startsWith(prefix) && f.endsWith('.json')).map((f) => f.slice(prefix.length, -'.json'.length))
}

/** Why sideOccupants could not observe the column, naming the file where a file is the cause.
 *  sideOccupants answers null and throws the reason away, and a log line naming no file is one the
 *  operator cannot act on. Read again only on the failure. */
export function sideColumnReason() {
  try { interactivePanes() } catch (e) { return e.message }
  try {
    const { unreadable } = movedGates()
    if (unreadable.length) return `moved gate marker(s) could not be read: ${unreadable.join(', ')}`
  } catch (e) { return `moved gates could not be listed (${e.message})` }
  return 'the layout could not be read'
}

/** The moved gate markers, each carrying its file name as `moved`, and the ones that could not be
 *  read, kept apart as liveSeatsPartial keeps them. A directory not there yet is none of either. */
export function movedGates() {
  let names
  try { names = fs.readdirSync(gatesDir()) }
  catch (e) { if (e.code === 'ENOENT') return { gates: [], unreadable: [] }; throw e }
  const gates = [], unreadable = []
  for (const f of names.filter((n) => n.endsWith('.json'))) {
    const file = path.join(gatesDir(), f)
    try { gates.push({ ...JSON.parse(fs.readFileSync(file, 'utf8')), moved: f }) } catch { unreadable.push(file) }
  }
  return { gates, unreadable }
}

/**
 * Drop every moved gate marker whose pane or tab a SERVER-WIDE lookup answers not-found (B3). Never
 * judged from a layout: the layout is the placing session's tab, and a moved gate can be alive in
 * another tab, or be a tab gate whose root pane no layout carries (F3). The lookups run outside the
 * directory lock, each bounded at HERDR_TIMEOUT_MS; the drops run inside it and only for a file that
 * still names the pane or tab that was judged, so a SessionEnd moving a marker in meanwhile cannot
 * have its record taken. Best effort: whatever this cannot do leaves the marker, which is the safe
 * direction, and it never throws into a placement.
 */
export function dropGoneGates(log, answerOf) {
  let found
  try { found = movedGates() } catch (e) { log(`moved gates could not be listed (${e.message}); dropping none`); return }
  // `answerOf` is the host seam's gateAnswer (dctr-host.mjs): 'found', 'not_found' or 'failed' for one gate.
  const gone = found.gates.filter((g) => movedGateVerdict(answerOf(g)) === 'drop')
  if (!gone.length) return
  try {
    withDirLock(gatesDir(), () => {
      for (const g of gone) {
        const file = path.join(gatesDir(), g.moved)
        let current = null
        try { current = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { continue }
        if (current.paneId !== g.paneId || current.tabId !== g.tabId) continue
        fs.rmSync(file, { force: true })
        log(`dropped moved gate ${g.moved}: ${g.tabId || g.paneId} is gone`)
      }
    })
  } catch (e) { log(`moved gates not dropped (${e.message}); they stay`) }
}

export function interactivePanes() {
  let names
  // A directory that does not exist yet really is zero panes. Any other failure is "I could not
  // look", and returning [] for it told placement the column was empty when six panes were in it.
  try { names = fs.readdirSync(panesDir()) }
  catch (e) { if (e.code === 'ENOENT') return []; throw e }
  // `<tee>.state.json` is a session record, not a pane marker. When a transcript sat in this
  // directory both were read and every pane counted twice, so three panes read as six and the
  // cap tripped at three. Transcripts have moved out; this keeps the reader correct anyway.
  // A marker that cannot be read or parsed throws for the same reason liveSeats does: dropping one
  // silently makes six panes count as five. A marker that parses but records no pane is not a pane.
  return names.filter((f) => f.endsWith('.json') && !f.endsWith('.state.json'))
    .map((f) => readMarker(path.join(panesDir(), f)))
    .filter((m) => m && typeof m.paneId === 'string')
}

/**
 * The occupants of this session's side column: its markers that name a side pane (gates, and seats from before
 * cut-list C2) plus any interactive panes, both narrowed
 * to what the layout actually carries. Returns **null** for "I could not look", which every caller
 * must treat as a full column rather than an empty one — an unreadable marker directory and a
 * failed layout read both used to count as zero and permit another split.
 */
export function sideOccupants(seats, layout) {
  if (!layout) return null
  let panes
  try { panes = interactivePanes() } catch { return null }
  // BOTH are narrowed, which is what this said and did not do: seats were concatenated whole, so a
  // seat marker the layout no longer carries still counted against the cap and could be handed to
  // splitTarget as a split target in another tab.
  //
  // A TAB seat is dropped here too, and that is correct but easy to misread: a tab seat records its
  // TAB'S ROOT paneId, which this layout never holds. It occupies no column slot, so no placement
  // decision changes. What this returns is THE COLUMN'S OCCUPANTS, not the seat roster, and no
  // caller may read it as one.
  // A gate moved here by another session's SessionEnd occupies this column when its pane is in this
  // layout (B2), exactly as an interactive pane does. One that cannot be read makes the count unknown.
  let moved
  try { moved = movedGates() } catch { return null }
  if (moved.unreadable.length) return null
  // A detached gate (writeDetachedGate) has no pane and holds no slot; a marker still being placed has none yet and does.
  const inLayout = (m) => !m.detached && (!m.paneId || layout.some((l) => l.pane_id === m.paneId))
  return seats.filter(inLayout).concat(panes.filter(inLayout), moved.gates.filter(inLayout))
}


export const withPlacementLock = (sessionId, fn, waitMs = PLACEMENT_WAIT_MS) => withDirLock(stateDir(sessionId), fn, waitMs)


/** Where the codex plugin keeps its job records: one directory per workspace, named by the
 *  workspace basename and a hash this reader does not compute, so every directory with the
 *  basename is read. A record another process is mid-write is skipped, not fatal: this is read for
 *  display and the plugin owns the file. Each record carries its own path as `file`. */
export const codexStateDir = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'plugins', 'data', 'codex-openai-codex', 'state')

export const codexJobRecords = (cwd) => codexJobScan(cwd).records

/** codexJobRecords with a count of what could not be read (R-A2): a directory or record that failed for any reason
 *  but ENOENT, which is gone. A caller deciding liveness reads that count as unknown, never as no job. */
export function codexJobScan(cwd) {
  const prefix = `${path.basename(cwd)}-`
  let dirs, unreadable = 0
  try { dirs = fs.readdirSync(codexStateDir()).filter((d) => d.startsWith(prefix)) } catch (e) { return { records: [], unreadable: e.code === 'ENOENT' ? 0 : 1 } }
  const records = []
  for (const d of dirs) {
    const jobs = path.join(codexStateDir(), d, 'jobs')
    let names
    try { names = fs.readdirSync(jobs).filter((f) => f.endsWith('.json')) } catch (e) { if (e.code !== 'ENOENT') unreadable++; continue }
    for (const f of names) {
      const file = path.join(jobs, f)
      try { records.push({ ...JSON.parse(fs.readFileSync(file, 'utf8')), file }) } catch (e) { if (e.code !== 'ENOENT') unreadable++ /* mid-write or not a record */ }
    }
  }
  return { records, unreadable }
}

/** The index the Codex /clear sweep finds a pane's sessions by: one empty file `<pane token>.<session id>` per Codex
 *  session that placed a pane from that pane, written at placement. The new chat's hook is not told the ending chat's
 *  id, and listing the temp root instead cost 330 ms warm on a host whose /tmp held 400,000 entries, which a live
 *  /clear pushed past the sweep's budget. Claude Code sessions write none: they sweep on SessionEnd. */
export const paneIndexDir = () => path.join(tmpRoot(), `${PREFIX}-by-pane`)
const paneIndexFile = (paneId, sessionId) => path.join(paneIndexDir(), `${paneToken(paneId)}.${sessionId}`)

/** Records that `sessionId` placed a pane from `paneId`. Best effort: a missing entry costs that session its /clear
 *  sweep, and SessionEnd still sweeps it when the process exits. */
export function indexPaneSession(paneId, sessionId) {
  if (!paneId || !sessionId) return
  try { fs.mkdirSync(paneIndexDir(), { recursive: true }); fs.writeFileSync(paneIndexFile(paneId, sessionId), '') } catch { /* see above */ }
}

/** The sessions the index names for `paneId`, each with its readable seat markers: `[{ id, seats }]`. An entry whose
 *  state directory is gone (swept by SessionEnd or by a detached sweep) is removed here and not returned. */
export function sessionsOfPane(paneId) {
  let names
  try { names = fs.readdirSync(paneIndexDir()) } catch { return [] }
  const prefix = `${paneToken(paneId)}.`
  const out = []
  for (const id of names.filter((n) => n.startsWith(prefix)).map((n) => n.slice(prefix.length))) {
    if (!fs.existsSync(stateDir(id))) { try { fs.rmSync(paneIndexFile(paneId, id), { force: true }) } catch { /* next time */ } continue }
    try { out.push({ id, seats: liveSeatsPartial(id).seats }) } catch { /* unreadable: not a target */ }
  }
  return out
}

// ---------------------------------------------------------------- auto-cycle (E8-D15, E8-D16, E8-D17, E8-D26)

/** Where auto-cycle's working files live (B0): beside dctr-panes and dctr-gates, never under dctr-<session>/,
 *  which SessionEnd empties (F8). The claims, the restore files, the alerted markers, the token values last
 *  published, the persisted Stop facts and each session's turn end all sit here. Created on first use, so no caller makes it. */
export const autoCycleDir = () => {
  const dir = path.join(tmpRoot(), `${PREFIX}-autocycle`)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}
/** The typer's claim, single use per record state (RB3-1): keyed by the session id and claimKey, the line number of
 *  the record's latest auto-cycle line at launch after the session skip, so a pause written after a claim that the
 *  skip keeps for this session gives the resolved session a new
 *  claim while the same record state never launches twice. */
export const claimFile = (sessionId, key) => path.join(autoCycleDir(), `${sessionId}.${key}.claim`)

/** A record path's short hash, which names its markers and its session start file. */
const recordHash = (recordPath) => crypto.createHash('sha1').update(path.resolve(recordPath)).digest('hex').slice(0, 16)

/** Where the restore hook records a session start (RB3-2): the record's line count when a session began after /clear. */
export const sessionStartFile = (recordPath) => path.join(autoCycleDir(), `start-${recordHash(recordPath)}`)

/** The record's line count, the number of its last line. */
export function recordLineCount(recordPath) {
  const text = fs.readFileSync(recordPath, 'utf8')
  return text.split('\n').length - (text.endsWith('\n') ? 1 : 0)
}

/** Record that a session starts now, as the record's current line count. */
export function writeSessionStart(recordPath) {
  writeMarker(sessionStartFile(recordPath), recordLineCount(recordPath))
}

/** Where the session's latest turn end is kept: the record's path and line count when it ended (E8-R29, E8-R31). */
export const turnEndFile = (sessionId) => path.join(autoCycleDir(), `turn-end-${sessionId}.json`)

/** Record that this session's turn ended now, at a Stop, a StopFailure, or the next submitted prompt (E8-R31): the
 *  record's path and line count, taken before the event writes any line. The one writer of the turn end. */
export function writeTurnEnd(sessionId, recordPath) {
  writeMarker(turnEndFile(sessionId), { record: path.resolve(recordPath), line: recordLineCount(recordPath) })
}

/** The record's line count at this session's latest turn end (E8-R29, E8-R31), or 0 when none is known: a missing or
 *  unreadable turn end, or one written for another record (a kickoff that switched records, RB6-2), never frees a
 *  line from the dedup. */
export function turnEndLine(sessionId, recordPath) {
  try {
    const f = JSON.parse(fs.readFileSync(turnEndFile(sessionId), 'utf8'))
    return f.record === path.resolve(recordPath) && Number.isInteger(f.line) ? f.line : 0
  } catch { return 0 }
}

/** The line count the last recorded session start saw, or 0 when none was recorded or it cannot be read. */
export function sessionStartLine(recordPath) {
  try { const n = JSON.parse(fs.readFileSync(sessionStartFile(recordPath), 'utf8')); return Number.isInteger(n) ? n : 0 } catch { return 0 }
}
export const restoreFile = (paneId) => path.join(autoCycleDir(), `pane-${paneToken(paneId)}.restored`)
/** Whether the pane's restore file names `session`; no session, or a file that cannot be read or parsed, does not. */
export function restored(pane, session) {
  try { return Boolean(session) && JSON.parse(fs.readFileSync(restoreFile(pane), 'utf8')).session_id === session } catch { return false }
}

/** Polls `pane get` every `times.poll` ms until the pane reads ready (L7), calling `fail` with why past `times.ready`
 *  ms or when herdr reports the pane gone; `fail` must not return. `fresh`: ready is a pane holding no agent session
 *  and reading agent_status unknown, as a new pane does before anything runs in it; else a status in READY_STATUSES.
 *  `resume`: also the pane's restore file naming the session herdr reports. A reply that fails or carries no pane is
 *  not ready. */
export function waitReady(pane, { fresh, resume, times, fail }) {
  for (let waited = 0; ; waited += times.poll) {
    let p = null
    try { p = herdr(['pane', 'get', pane])?.result?.pane ?? null } catch (e) { if (isPaneNotFound(e)) fail(`the pane ${pane} is gone`) }
    if (resume && p && !restored(pane, p.agent_session?.value)) p = null // not ready for RESUME_LINE until the restore file names its session
    if (p && (fresh ? !p.agent_session?.value && p.agent_status === 'unknown' : READY_STATUSES.includes(p.agent_status))) return
    if (waited >= times.ready) fail(`the pane ${pane} did not read ready ${fresh ? 'for the launch line' : resume ? 'after /clear, its restore file naming the session herdr reports there,' : 'after the launch line'} within ${times.ready}ms`)
    sleepMs(times.poll)
  }
}
/** Where the cycle hook records the permission mode of the main session in this pane, one line; launchFlags reads it.
 *  It sits in the user's own config dir, whose settings.json can already set the permission mode, so whoever can
 *  write it could already grant bypass; a shared temp directory would let another user plant it. Creates nothing. */
export const modeFile = (paneId) => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'doctrine', 'modes', `pane-${paneToken(paneId)}.mode`)
/** Where the prompt gate records that it blocked a line the auto-cycle typed in this pane: `{ session_id, at }`. The
 *  typer removes it before its /clear and reads it after the resume line (E10 S1). */
export const gatedFile = (paneId) => path.join(autoCycleDir(), `pane-${paneToken(paneId)}.gated`)
export const stopFactsFile = (sessionId) => path.join(autoCycleDir(), `stop-${sessionId}.json`)
/** A Codex Stop's own decision, per turn: whether it waited for live work (E10H-R2-B2). The watcher retries the Stop
 *  from this, never from the rollout, which Codex writes the turn's end into only after the Stop returns. */
export const stopHeldFile = (sessionId) => path.join(autoCycleDir(), `held-${sessionId}.json`)
const tokenFile = (paneId) => path.join(autoCycleDir(), `token-${paneToken(paneId)}.txt`)

/** A claim is held when its file exists and the pid written into it is alive (S3). A claim whose pid is not
 *  written yet, or whose writer died, is not held. */
export function claimHeld(file) {
  let c
  try { c = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return false }
  return pidAlive(String(c?.pid ?? ''))
}

/** Any held claim naming this pane, whatever session or script took it: the typer's claim is keyed by the old
 *  session id, and the Notification that asks comes from the new one (F9). `except` is the caller's own claim file,
 *  which never counts, so the typer and the sender each ask about the others' claims only. A directory that cannot
 *  be read, or a claim file that cannot be read or parsed, counts as held, so no caller types on a failed read; only
 *  a directory or claim file that is absent counts as no claim. */
export function paneClaimHeld(paneId, except = null) {
  let names
  try { names = fs.readdirSync(autoCycleDir()) } catch (e) { return e.code !== 'ENOENT' }
  return names.filter((f) => f.endsWith('.claim')).some((f) => {
    const file = path.join(autoCycleDir(), f)
    if (except && file === path.resolve(except)) return false
    let c
    try { c = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (e) { return e.code !== 'ENOENT' }
    return c?.pane === paneId && pidAlive(String(c?.pid ?? ''))
  })
}

/** Append one line to a record, starting it on a line of its own. */
export function appendRecordLine(recordPath, line) {
  const text = fs.readFileSync(recordPath, 'utf8')
  fs.appendFileSync(recordPath, (text === '' || text.endsWith('\n') ? '' : '\n') + line + '\n')
}

/** Append `auto-cycle paused: <reason>` to the record (E8-D16), an R7, R8 or R9 ending ` [session <id>]` given the
 *  hook's session (pausedLine), unless a standing pause names the same pause, or,
 *  for the idle pause, unless any pause stands (pauseStands, E8-D18, E8-R27, E8-R28). Given the hook's session, an
 *  R7, R8 or R9 line from before that session's latest turn end does not count (E8-R29, E8-R31), and the session skip
 *  (ownPauses in dctr-pauses.mjs) applies; the typer passes none, so its
 *  pauses keep the plain rule. Never a state line: the record's last state line is left as it was. `{ written }`. */
export function appendPaused(recordPath, reason, sessionId = null) {
  if (pauseStands(parseRecord(fs.readFileSync(recordPath, 'utf8')).entries, sessionStartLine(recordPath), reason, sessionId ? turnEndLine(sessionId, recordPath) : 0, sessionId)) return { written: false }
  // Only a permission prompt, an idle stop or an API error is about one session alone, so only those carry it.
  appendRecordLine(recordPath, pausedLine(reason, EVENT_PAUSES.includes(pauseCode(reason)) ? sessionId : null))
  return { written: true }
}

/** Publish the autocycle token only when its value differs from the one last published for this pane (LB2). A
 *  failed call is left unrecorded, so the next event tries again. Display only: nothing is decided from it. */
export function publishToken(paneId, value, log = () => {}) {
  if (!paneId) return false
  try { if (JSON.parse(fs.readFileSync(tokenFile(paneId), 'utf8')) === value) return false } catch { /* none published yet */ }
  try {
    herdr(autocycleTokenArgs(paneId, value)) // herdr-lint: display only; a failed publish is logged and retried at the next event
    writeMarker(tokenFile(paneId), value)
    return true
  } catch (e) { log(`autocycle token not published (${e.message.split('\n')[0]})`); return false }
}

/** A paused line's marker name in the auto-cycle dir: `<kind>-<hash of record path>-<line>`. */
const pauseMarker = (kind, recordPath, line) =>
  path.join(autoCycleDir(), `${kind}-${recordHash(recordPath)}-${line}`)

/**
 * Raise the toast once for each of the record's standing pauses (standingPauses in dctr-pauses.mjs, B3, E8-D26),
 * after the session skip (ownPauses in dctr-pauses.mjs), and publish the paused token naming the last of them. Each line's alerted marker is taken
 * first, exclusively, and outlives the session, so a later session, a concurrent hook or the typer never raises
 * that line again (F2). herdr is called only given a pane: the hook passes none in a contained session, which is the
 * one guard keeping herdr out of it. True when this call raised any.
 */
export function alertPaused({ recordPath, repo, phase, paneId, sessionId = null, log = () => {} }) {
  const entries = parseRecord(fs.readFileSync(recordPath, 'utf8')).entries, start = sessionStartLine(recordPath)
  const fresh = ownPauses(standingPauses(entries, start), sessionId).filter((p) => { try { reserveMarker(pauseMarker('alerted', recordPath, p.line)); return true } catch { return false } })
  if (!fresh.length) return false
  if (paneId) {
    publishToken(paneId, autocycleToken(entries, start, sessionId), log)
    for (const p of fresh) {
      try { herdr(pauseToastArgs(repo, phase, p.reason, pauseActionAt(p, entries, start))) } // herdr-lint: display only; the paused line and the pane message stand without it
      catch (e) { log(`auto-cycle toast not raised (${e.message.split('\n')[0]})`) }
    }
  }
  return true
}

/**
 * The pane message for each standing pause not yet shown (E8-R23), one line each: `doctrine auto-cycle paused:
 * <reason>. <what to do>`, which the Stop, Notification or StopFailure hook prints as a systemMessage, the first of
 * them to run after the line is written in a session the session skip (ownPauses in dctr-pauses.mjs) leaves it to. Its own marker, apart from the toast's: the detached typer raises the toast
 * and has no pane output of its own, so one marker for both left its pauses with no pane message (SP1). Null when
 * there is nothing to print.
 */
export function pauseMessageOnce(recordPath, sessionId = null) {
  const entries = parseRecord(fs.readFileSync(recordPath, 'utf8')).entries, start = sessionStartLine(recordPath)
  const fresh = ownPauses(standingPauses(entries, start), sessionId).filter((p) => { try { reserveMarker(pauseMarker('shown', recordPath, p.line)); return true } catch { return false } })
  return fresh.length ? fresh.map((p) => pauseMessage(p.reason, pauseActionAt(p, entries, start))).join('\n') : null
}

/** The first live work this session has, as a reason, or null (E8-D7, E8-R8, R-A2): what seatLive decides for each
 *  marker, given `inFlight` (inFlightIds of the Stop's background_tasks, null when unknown) and `cwd`, the workspace
 *  an unlisted codex seat with no job link has its job looked up in. Markers that cannot be read are live: an unknown
 *  count is never an empty one. */
export function liveWork(sessionId, inFlight = null, cwd = null) {
  let found
  try { found = liveSeatsPartial(sessionId) } catch (e) { return `the seat markers could not be read (${e.message})` }
  if (found.unreadable.length) return `a seat marker could not be read: ${found.unreadable[0]}`
  for (const s of found.seats) {
    let jobStatus = null, jobMissing = false, foundJob = null
    if (s.codexJob) { try { jobStatus = JSON.parse(fs.readFileSync(s.codexJob, 'utf8')).status ?? null } catch (e) { jobMissing = e.code === 'ENOENT' } }
    else if (inFlight && s.role === CODEX_ROLE && !inFlight.has(String(s.agent_id))) {
      // The stop path's own lookup (dctr-seat.mjs): the newest job since the seat started. No cwd to look in, or a job
      // record that could not be read, is unknown, and unknown holds.
      const scan = cwd ? codexJobScan(cwd) : null
      foundJob = !scan || scan.unreadable ? {} : codexJobMatch(scan.records, cwd, (s.markerMtimeMs ?? 0) - 60000)
    }
    if (seatLive(s, { resultExists: Boolean(s.file) && fs.existsSync(`${s.file}.result`), jobStatus, jobMissing, inFlight, foundJob })) return `${s.role === 'gate' ? 'gate' : 'seat'} ${s.agent || s.paneId || ''} is live`.trim()
  }
  return null
}

/**
 * Every process on the host as codexAncestor and codexBackground in dctr-codexhost.mjs read them (E10H-R3-B4): pid, ppid,
 * state and start time from /proc/<pid>/stat, argv0 from its cmdline, and `session`, the CODEX_SESSION_ID in its
 * environment: '' when it has none, null when the environment cannot be read. A process that exits mid-read is left
 * out, as it is gone. With no /proc on macOS it reads ps instead (psProcs); elsewhere without /proc, `{ error }`.
 */
export function processListing() {
  let pids
  try { pids = fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x)) } catch (e) {
    if (process.platform !== 'darwin') return { error: `/proc could not be read (${e.code || e.message})` }
    const ps = (flags) => execFileSync('ps', [flags, '-o', 'pid=,ppid=,stat=,lstart=,command='], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 })
    try { return { procs: psProcs(ps('-axww'), ps('-axwwE'), ps('-axww')) } } catch (e2) { return { error: `ps could not be read (${e2.message})` } }
  }
  const procs = []
  for (const id of pids) {
    let stat, cmd
    try { stat = fs.readFileSync(`/proc/${id}/stat`, 'utf8'); cmd = fs.readFileSync(`/proc/${id}/cmdline`, 'utf8') } catch { continue }
    const f = statFields(stat)
    let session = null
    try { session = /(?:^|\0)CODEX_SESSION_ID=([^\0]*)/.exec(fs.readFileSync(`/proc/${id}/environ`, 'utf8'))?.[1] ?? '' } catch { /* unreadable: null */ }
    procs.push({ pid: Number(id), ppid: Number(f[1]), state: f[0], start: Number(f[19]), argv0: cmd.split('\0')[0], session })
  }
  return { procs }
}

/**
 * processListing's procs on macOS, from three `ps -o pid=,ppid=,stat=,lstart=,command=` listings under LC_ALL=C taken
 * in turn: `before` (-axww), `withEnv` (-axwwE, which appends the environment to each command) and `after` (-axww).
 * The processes are those in both later listings, so one that exited during the reads is left out, and so is each ps's
 * own row; one born after the first listing is kept. Identity (ppid, state, start, argv0) comes from `after`, the latest
 * read, so a pid reused during the reads is described as the process now holding it. `start` is lstart in epoch
 * seconds, `state` the first letter of stat, argv0 the command's first word. The environment is what -E added past the
 * command, read only where the process was steady: in all three listings with the same start and command before and
 * after, and an -E row whose command opens with it, so a single exec in between cannot pass its new arguments off as
 * environment. Its session is '' with no CODEX_SESSION_ID in that text, the value with exactly one, and null, unknown,
 * where it was not steady, where -E added nothing (how ps shows an environment it may not read: another user's, or a
 * platform binary such as /bin/sleep), or where the name appears twice, since ps joins the entries with spaces and a
 * value can carry that text. A non-empty row no listing's pattern reads throws, naming its pid alone (ps prints a
 * newline in a value as \012, so every row is one line).
 * shortcut: two execs that return a platform binary to its first command, or a pid reused, inside one read pass the
 * steadiness check (ruled a recorded limit, mac-port ALARM4); a fix needs an atomic read of argv and environment.
 * shortcut: argv0 is cut at the first space, so an executable path holding a space is misread; no Codex path has one.
 * shortcut: a single CODEX_SESSION_ID=<x> inside another variable's value reads as the session <x>, since ps joins the
 * entries with spaces and one occurrence cannot be told from an entry (ruled a recorded limit, mac-port-merge Q2,
 * 2026-10-23); the Linux reader's NUL-separated environ has no such case, and no process of Codex's own carries it.
 */
export function psProcs(before, withEnv, after) {
  const row = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\w{3} \w{3}\s+\d+ \d\d:\d\d:\d\d \d{4}) (.*)$/
  const rows = (text) => new Map(String(text).split('\n').filter((l) => l.trim()).map((l) => {
    const m = row.exec(l)
    if (!m) throw new Error(`a ps row could not be read: ${l.trim().split(/\s+/)[0]}`)
    return [Number(m[1]), m]
  }))
  const befores = rows(before), envs = rows(withEnv), procs = []
  for (const [pid, a] of rows(after)) {
    const m = befores.get(pid), e = envs.get(pid)
    if (!e) continue
    const steady = Boolean(m) && a[4] === m[4] && a[5] === m[5] && e[5].startsWith(m[5])
    const rest = steady ? e[5].slice(m[5].length).trim() : ''
    const ids = [...rest.matchAll(/(?:^| )CODEX_SESSION_ID=(\S*)/g)]
    procs.push({ pid, ppid: Number(a[2]), state: a[3][0], start: Date.parse(a[4]) / 1000, argv0: a[5].trimStart().split(' ')[0], session: rest && ids.length < 2 ? ids[0]?.[1] ?? '' : null })
  }
  return procs
}

/**
 * B7's tree hash (E8-D17): for each repo, `git add -A` into a fresh temporary index, the excluded paths then removed
 * from it, then `git write-tree`. Fresh, not copied from the real index: a copy carries the real index's stat cache,
 * and an edit of the same size in the same second as that cache's entry is invisible to `git add` (RB4). One repo gives its tree id; two
 * give the sha1 of both ids, which is not a git object (F7). `excludes(repo)` returns that repo's pathspecs, each a
 * path relative to it or a `:(glob)` pattern. Throws when git cannot answer.
 */
export function treeHash(repos, excludes) {
  const ids = [...new Set(repos)].map((repo) => {
    const git = (args, env = {}) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    // ponytail: every file is read and hashed on each call; only a cycle's Stop reaches this, once per cycle.
    const tmp = path.join(autoCycleDir(), `index.${process.pid}.${Date.now()}`)
    try {
      const env = { GIT_INDEX_FILE: tmp }
      // Add everything, then take the excluded paths back out: an excluded path named in the add itself makes git
      // refuse when that path is ignored.
      git(['add', '-A', '--', '.'], env)
      const ex = excludes(repo)
      if (ex.length) git(['rm', '-r', '-q', '--cached', '--ignore-unmatch', '--', ...ex], env)
      return git(['write-tree'], env)
    } finally { fs.rmSync(tmp, { force: true }) }
  })
  return ids.length === 1 ? ids[0] : crypto.createHash('sha1').update(ids.join('\n')).digest('hex')
}

/**
 * Whether the handoff has landed since this session's warning (B2 step 5, E8-D7): the handoff file was written at
 * or after `warnedAt` (the gauge's latch records when it warned), and every repository holding either file's own real
 * path or a link met at any hop on the way to it reports that path landed there: the handoff's own file ignored by
 * that repository or tracked and committed at or after that second with no uncommitted change, and every other path
 * ignored there, or tracked (or, for the memory file, absent) with no uncommitted change. For the handoff's file and the
 * links on its way, no uncommitted change means an index entry with neither assume-unchanged nor skip-worktree set
 * and git's status reporting none; for the memory file's, that git's status reports none, so a memory file under
 * skip-worktree is landed whatever its edits.
 * Only the repository's own ignore rules count (its .gitignore files, info/exclude and local config), never the session's or
 * the user's, so a user-level rule can only ever require a commit. A path with no .git entry above it is landed by
 * the file alone; with one, git must answer from that repository's work tree, and any failure is not landed.
 * False when `warnedAt` is unknown or either file's paths cannot be resolved.
 */
export function handoffLanded({ handoffPath, memoryPath, warnedAt, timeoutMs = Infinity }) {
  if (!Number.isFinite(warnedAt)) return false
  let st
  try { st = fs.statSync(handoffPath) } catch { return false }
  if (st.mtimeMs < warnedAt) return false
  // Given `timeoutMs`, every git call shares that budget, and one that runs out of it means not landed.
  const end = Date.now() + timeoutMs, timedOut = new Error('git timed out')
  // Outside any repository is read from the filesystem, never from git's message. A .git that cannot be looked at
  // counts as present, so git then decides, and its failure is not landed.
  const dotGit = (p) => { try { fs.lstatSync(p); return true } catch (e) { return e.code !== 'ENOENT' && e.code !== 'ENOTDIR' } }
  // A link lives in two places: the link itself, tracked where its directory is, and the file it reaches, which may
  // itself be a link. So each path gives every link met at every hop of the kernel's walk to it (a link inside a
  // link's target and a directory link included), each as the entry its real directory tracks, and its own real path.
  // followLinks keeps a component it cannot read and stops following after `max` links, so any read failure but a
  // missing component, and a walk that met that many links, is not landed. A memory file not yet written is resolved
  // by its directory; one that exists and cannot be resolved is not landed, since the link alone would then read clean.
  const forms = (p) => {
    const links = []
    let bad = null
    const strict = (f) => (x) => { try { return f(x) } catch (e) { if (e.code !== 'ENOENT') bad = e; throw e } }
    const lstat = strict((x) => { const s = fs.lstatSync(x); if (s.isSymbolicLink()) links.push(x); return s })
    const max = 40
    followLinks(path.isAbsolute(p) ? p : `${process.cwd()}/${p}`, { lstat, readlink: strict(fs.readlinkSync), max })
    if (bad) throw bad
    if (links.length >= max) throw new Error('too many links')
    try { fs.lstatSync(p) } catch (e) { if (e.code === 'ENOENT') return { links, real: path.join(fs.realpathSync.native(path.dirname(p)), path.basename(p)) }; throw e }
    return { links, real: fs.realpathSync.native(p) }
  }
  // Any inherited GIT_ variable (GIT_DIR and its kin, a ceiling, a config entry naming an excludes file) can point
  // git away from that repository or its rules; a filesystem boundary under it would stop git short of the .git found.
  // The system and global config and the default $XDG_CONFIG_HOME/git/ignore are the user's rules, not the repository's.
  const env = { ...process.env }
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k]
  // A path given as a pathspec is a glob: an untracked h?.md would match a tracked h1.md beside it.
  Object.assign(env, { LC_ALL: 'C', GIT_DISCOVERY_ACROSS_FILESYSTEM: '1', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', XDG_CONFIG_HOME: '/dev/null', GIT_LITERAL_PATHSPECS: '1' })
  // Whether `file` is landed in the repository holding it, if any: ignored there, or tracked (a memory file may be
  // absent) with no uncommitted change, and with `handoff` committed at or after the warning. With `exact`, a tracked
  // path's index entry must also carry no bit that hides it from git's status.
  const landedIn = (file, handoff, exact) => {
    const top = repoOf(file, dotGit)
    if (!dotGit(path.join(top, '.git'))) return true
    const git = (args) => {
      const left = end - Date.now()
      if (left <= 0) throw timedOut
      try {
        // check-ignore refuses literal pathspec magic, and reads its path as a name, never a glob.
        return execFileSync('git', ['-C', top, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: args[0] === 'check-ignore' ? { ...env, GIT_LITERAL_PATHSPECS: '0' } : env, ...(left === Infinity ? {} : { timeout: left }) }).trim()
      } catch (e) { throw e.code === 'ETIMEDOUT' ? timedOut : e }
    }
    // git must answer from the work tree of the repository the walk found: a .git it rejects lets it look further up.
    if (git(['rev-parse', '--show-toplevel']) !== fs.realpathSync.native(top)) return false
    // Exit 0 is ignored, 1 is not ignored and needs its tracking; anything else is not landed.
    try { git(['check-ignore', '-q', file]); return true } catch (e) { if (e.status !== 1) throw e }
    // Tracked is asked, never read from a quiet status: the repository's own config can keep an untracked path out of one.
    let present = true
    try { fs.lstatSync(file) } catch (e) { if (e.code !== 'ENOENT') throw e; present = false }
    if (handoff || present) try { git(['ls-files', '--error-unmatch', '--', file]) } catch (e) { if (e.status === 1) return false; throw e }
    if (handoff) {
      const ct = Number(git(['log', '-1', '--format=%ct', '--', file]))
      if (!ct || ct < Math.floor(warnedAt / 1000)) return false
    }
    // status skips a path whose index entry is assume-unchanged or skip-worktree, and one core.ignoreStat has marked,
    // so the handoff's entry must be tagged H, which none of those is. Not the memory file: a lane's create sets
    // skip-worktree on it so the lane's memory edits stay out of git.
    if (exact) {
      const [entry, ...more] = git(['ls-files', '-v', '-z', '--', file]).split('\0').filter(Boolean)
      if (more.length || entry !== `H ${path.relative(top, file)}`) return false
    }
    // The repository's config can let status trust a core.fsmonitor or a coarse stat check that misses a modified file.
    return git(['-c', 'core.fsmonitor=false', '-c', 'core.checkStat=default', '-c', 'core.trustctime=true', 'status', '--porcelain', '--ignored=no', '--', file]) === ''
  }
  try {
    // A link must be unchanged where it lives, tracked or ignored there; only the handoff's own file needs its commit or an ignore.
    const h = forms(handoffPath), m = forms(memoryPath)
    return [...m.links, m.real].every((f) => landedIn(f, false, false)) && h.links.every((f) => landedIn(f, false, true)) && landedIn(h.real, true, true)
  } catch { return false }
}
