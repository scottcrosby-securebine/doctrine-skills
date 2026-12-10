// doctrine — the sender (E15 Messages): the only way a message reaches a session of a run.
//
//   node hooks/dctr-send.mjs send <role> <text>     hold the text under <run>/held/<role>/, then nudge the role's pane
//                                                   (a send that types no nudge leaves <run>/pending/<role>/<held file>)
//   node hooks/dctr-send.mjs report <kind> <text>   write the text to <run>/inbox/, kind report, question or request
//   node hooks/dctr-send.mjs wake <role>            clear and resume a handed-off session, else nudge it
//   node hooks/dctr-send.mjs wake-all <run>         wake every session an account limit stopped, after the owner's roll
//
// The run and the caller's role come from this process's environment (runRoot, runRole). A role's pane and worktree
// come only from its latest create line in lane.log, through laneOf, and its record from the kickoff chain in that
// worktree. Every pane call carries DCTR_CALLER as `sender:` and the inherited value. A message file is written byte
// for byte, under its final name only once complete. Before it reads the pane, the sender takes a claim on it, a claim
// file in the auto-cycle directory of the kind the typer takes, and it removes the claim once it has typed or held.
// It types nothing while any other claim on the pane is held, a claim it cannot read counting as held, on a reading it cannot get or that comes back empty,
// or when the role or its record cannot be found: the message stays held, and the lane reads its held folder at each
// resume. `send` types the nudge only on a pane reading idle or done whose session no warned line in the role's
// record names, that record read after the pane. `wake` types /clear, RESUME_LINE and the nudge, each after a fresh
// reading shows the pane ready, only when a warned line names the pane's session, the handoff landed after it, no R16
// paused line follows it, and the session's transcript holds no turn start at or after the handoff's modification
// time, a transcript it cannot read counting as holding one; otherwise it types the nudge alone, and `wake`, though
// not wake-all, types nothing into a session a warned line names, read before its wait and again before the nudge,
// leaving its pending markers; on the clear-and-resume plan that re-read is of the session the /clear started, and a
// warned line there leaves the nudge untyped. Before each line it
// reads again: the pane must report the session the line is for (the one it decided on, and after /clear the new
// one the pane reports in its place, which the pane's restore file must also name before RESUME_LINE), and before
// /clear the record, latch, handoff and transcript must still clear
// that session; otherwise it stops typing. Each wait for a ready reading gives up WAKE_GIVE_UP_MS after it starts, the
// first at the wake's start: its pane reads and git calls are bounded by that wait's time left, none starts past it,
// and a wait that gives up types nothing more. A line already decided on a ready reading inside the window is typed
// with the default bound of `herdr(`. A send writes the marker <run>/pending/<role>/<its held file's name> before it
// reads the pane, never under held/<role>/; a typed nudge, a send's or the last line of a wake, removes the markers it
// listed before it read the pane and no other, so a marker a later send wrote meanwhile stands, a marker stands while
// its held message may have had no nudge after it, and the lane watcher raises `held <role> <name>` once the pane reads ready. Each send or wake the orchestrator
// makes appends one relay line to its own record. Contained (DCTR_VIEW_REQUEST_DIR set) it writes its files and
// makes no pane call. Every pane call goes through the host seam in dctr-host.mjs (hostFor, or for wake-all the run's
// host, below): a reading is laneReading's and a typed line runLine's, so a lane on a herdr TUI pane or on a herdr-core terminal is reached the same way. In
// herdr-core a reading's session is the one the terminal's session file or restore file names while hc reports an agent
// there (terminalSession in dctr-host.mjs), since hc get names no session.
//
// wake-all <run> (E15 Recovery) runs from any shell: it sets DCTR_RUN to <run>, takes TMPDIR from <run>/tmpdir,
// CLAUDE_CONFIG_DIR from <run>/configdir and its host from <run>/host (hostNamed in dctr-host.mjs), which the lane
// watcher's start writes (keeping the shell's config dir where a run has no configdir, and taking the shell's host,
// hostFor, where it has no host file), and tags every call `sender:watcher`; contained, with no <run>/tmpdir, or with
// a <run>/host naming neither herdr nor herdr-core, it refuses with no pane call. It holds <run>/wake-all.lock,
// takeRunLock's lock naming its pid, and refuses while a live pid, or one it cannot judge, holds it; before each typing call it re-reads the lock and, once it is not its own, types nothing
// more and ends. On start every
// `intent <role> <L>` in events.log with no later woken, retry, skip, unfinished or unwoken line for that role and <L>
// gets `unfinished <role> <L>`. It selects each role a lane.log create line names whose latest limits.log line <L> is
// `account` with no woken, unfinished, unwoken or no-agent skip line for it and <L>, and reads its pane itself, under its
// own claim: idle or done gets `intent`, then the wake steps (deliver), ending `woken` when every line it decided on was
// typed, `unfinished` when a typing call was made and not every line was, `retry` when none was; no agent gets
// `skip <role> <L> no-agent`; any other status, or a read that fails or comes back empty, `retry <role> <L> <reading>`.
// A retried role is tried again every DCTR_WAKEALL_RETRY_MS (30 s) until DCTR_WAKEALL_WINDOW_MS (10 min) after its
// first retry, then gets `unwoken`. Each role's wake has its own give-up. It prints one line per role it selected or
// reconciled with its last word, and exits 0 only when every one ended woken. Every events.log line starts with its time.
// Before the wake steps it restarts the session (L12), since a running process keeps the login it started with. It
// types nothing, and the try is `retry <role> <L> <why>`, for a session id that is not a plain token (session), a record
// it cannot read (record), or a restart line past herdr's 1,024-byte limit on a typed line (line), and `retry` for
// another claim on the pane. Otherwise it types /exit, waits up to WAKE_GIVE_UP_MS for a reading of agent_status
// unknown with no agent session, types the role's launch line from lane.log followed by `--resume <session>`, waits up
// to DCTR_WAKEALL_START_MS (60 s) for a reading ready on that same session, and then wakes that session, typing nothing
// into a pane that reports another. Every line counts toward `woken`; a restart cut short types nothing more and ends
// `unfinished`, or `retry` when its first typing call was never made.

import fs from 'node:fs'
import path from 'node:path'
import { hostFor, hostNamed } from './dctr-host.mjs'
import { autoCycleDir, paneClaimHeld, writeMarker, restoreFile, restored, stateDir, handoffLanded, appendRecordLine, sleepMs, takeRunLock, releaseRunLock, ownsRunLock } from './dctr-state.mjs'
import { laneOf, parseLimits, parseWakeLines, runRole, runRoot } from './dctr-run.mjs'
import { followKickoff } from './dctr-kickoff.mjs'
import { repoOf, sessionWarned, pauseCode, READY_STATUSES, RESUME_LINE } from './dctr-pauses.mjs'
import { transcriptEntries } from './dctr-typerstep.mjs'
import { paneToken } from './dctr-naming.mjs'

const WAKE_GIVE_UP_MS = 10000
const SESSION_ID = /^[A-Za-z0-9_-]+$/
const LINE_LIMIT = 1024 // herdr refuses a longer typed line
const POLL_MS = 250
const NUDGE = 'Read your brief and your held folder, then act on them.'
const KINDS = ['report', 'question', 'request']
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/

const say = (m) => process.stdout.write(`dctr-send: ${m}\n`)
const fail = (m) => { process.stderr.write(`dctr-send: ${m}\n`); process.exit(1) }
const readText = (file) => { try { return fs.readFileSync(file, 'utf8') } catch { return null } }
const stamp = () => new Date().toISOString().replace(/[-:.]/g, '')

/** Write `text` to `file` byte for byte, visible under its name only once complete; never over another file. */
function writeNew(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const part = path.join(path.dirname(file), `.${path.basename(file)}.part`)
  fs.writeFileSync(part, text)
  try { fs.linkSync(part, file) } finally { fs.rmSync(part, { force: true }) }
}

/** The kickoff chain from `dir`'s repo to its record: `{ recordPath, record, handoffPath, memoryPath }`, or `{ why }`. */
function recordOf(dir) {
  const projectDir = repoOf(path.join(dir, '.git'), fs.existsSync)
  const k = followKickoff({ projectDir, read: (f) => fs.readFileSync(f, 'utf8'), exists: fs.existsSync })
  return k.why ? k : { ...k, memoryPath: path.join(projectDir, 'SESSION_MEMORY.md') }
}

/** The orchestrator's relay line for a send or wake it makes, `ref` relative to the run. */
function relay(role, ref) {
  if (runRole() !== 'orchestrator') return
  const own = recordOf(process.cwd())
  if (own.why) { process.exitCode = 1; process.stderr.write(`dctr-send: no relay line written: ${own.why}\n`); return }
  appendRecordLine(own.recordPath, `- relay: ${new Date().toISOString()} orchestrator to ${role} ${ref}`)
}

/** The pane's reading, `{ status, session }`, or null when it cannot be got, carries no pane or names no session. */
function readPane(pane) {
  let failed = null
  const r = host.laneReading(pane, bound(), (kind, e) => { if (kind === 'failed') failed = String(e.message).split('\n')[0] })
  if (failed !== null || r?.exists === false) { say(`the pane ${pane} could not be read (${failed ?? 'not found'})`); return null }
  if (!r || typeof r.session !== 'string') { say(`the reading of ${pane} carried no pane or no session`); return null }
  return { status: r.status, session: r.session }
}

/** The current wake's count: the lines it decided on, the typing calls made, and those that returned success. */
const typing = { planned: 0, calls: 0, ok: 0 }
/** Type one fixed line; false when the call failed. A line already decided keeps the default bound of `herdr(`: the
 *  window bounds the waiting, never a typing call that may deliver and then fail. A call is counted before it is made. */
/** Whether a typing call may be made now: wake-all sets it to re-read its lock, and once that lock is not its own it types
 *  nothing more. */
let mayType = () => true
function type(pane, line) {
  if (!mayType()) { say(`wake-all.lock no longer names this wake-all: nothing more typed into ${pane}`); return false }
  typing.calls += 1
  try { host.runLine(pane, line); typing.ok += 1; return true } catch (e) { say(`could not type into ${pane} (${String(e.message).split('\n')[0]})`); return false }
}

/** Whether the session's transcript, as the pane's restore file names it, starts a turn at or after `since`: a `user`
 *  entry that is not meta and carries no tool result. True when the transcript cannot be found or read. */
function turnSince(pane, session, since) {
  let r
  try { r = JSON.parse(fs.readFileSync(restoreFile(pane), 'utf8')) } catch { return true }
  if (r?.session_id !== session || !r.transcript_path) return true
  const text = readText(r.transcript_path)
  const read = text === null ? null : transcriptEntries(text)
  // A warned session's transcript is never empty, so an empty one is lost evidence and counts as a turn.
  if (!read || read.partial || read.entries.length === 0) return true
  return read.entries.some((e) => {
    if (e?.type !== 'user' || e.isMeta) return false
    const c = e.message?.content
    if (Array.isArray(c) && c.some((x) => x?.type === 'tool_result')) return false
    return !(Date.parse(e.timestamp) < since)
  })
}

/** Whether a wake may clear the session: warned in the record, handoff landed after, no R16 after, no turn since. */
function handedOff(rec, pane, session) {
  const warned = sessionWarned(rec.record.entries, session)
  if (!warned) return false
  let latch = null
  try { latch = JSON.parse(fs.readFileSync(path.join(stateDir(session), 'gauge.json'), 'utf8')) } catch { /* no latch: not landed */ }
  if (!handoffLanded({ handoffPath: rec.handoffPath, memoryPath: rec.memoryPath, warnedAt: latch?.session_id === session ? latch.warnedAt : null, timeoutMs: left() })) return false
  if (rec.record.entries.some((e) => e.line > warned.line && e.kind === 'auto-cycle' && e.sub === 'paused' && pauseCode(e.reason) === 'R16')) return false
  let since
  try { since = fs.statSync(rec.handoffPath).mtimeMs } catch { return false }
  return !turnSince(pane, session, since)
}

const [sub, ...args] = process.argv.slice(2)
let runHost
if (sub === 'wake-all') {
  if (args.length !== 1 || !args[0]) fail('usage: wake-all <run>')
  if (process.env.DCTR_VIEW_REQUEST_DIR) fail('contained: wake-all makes no pane call')
  const runDir = path.resolve(args[0])
  // Never os.tmpdir(): the claims a lane's typer takes live under the TMPDIR its launch line set, which start recorded.
  const tmp = readText(path.join(runDir, 'tmpdir'))?.replace(/\n$/, '')
  if (!tmp) fail(`no ${path.join(runDir, 'tmpdir')}: the lane watcher's start writes it, and wake-all never guesses the temp directory`)
  Object.assign(process.env, { DCTR_RUN: runDir, TMPDIR: tmp })
  // The config dir the run's launch lines pinned, where a herdr-core session file sits; a run started before start wrote it keeps the shell's.
  const cfg = readText(path.join(runDir, 'configdir'))?.replace(/\n$/, '')
  if (cfg) process.env.CLAUDE_CONFIG_DIR = cfg
  // The host the run's start ran in, not this shell's; a run started before start wrote it takes the shell's.
  runHost = readText(path.join(runDir, 'host'))?.replace(/\n$/, '')
  if (runHost != null && !hostNamed(runHost)) fail(`${path.join(runDir, 'host')} names ${JSON.stringify(runHost)}, neither herdr nor herdr-core`)
}
const host = runHost == null ? hostFor(process.env) : hostNamed(runHost, process.env)
process.env.DCTR_CALLER = sub === 'wake-all' ? 'sender:watcher' : `sender:${process.env.DCTR_CALLER ?? ''}`
let deadline = Date.now() + WAKE_GIVE_UP_MS
/** A wake's time left in its current wait; a send has no give-up, so its calls keep the default bound of `herdr(`. */
const left = () => (sub !== 'send' ? deadline - Date.now() : Infinity)
const bound = () => (sub !== 'send' ? Math.max(1, left()) : undefined)
const run = runRoot()
if (sub === 'wake-all') wakeAll()
if (sub === 'report') {
  const [kind, text] = args, role = runRole()
  if (args.length !== 2 || !KINDS.includes(kind)) fail(`usage: report <${KINDS.join('|')}> <text>`)
  if (!role || !NAME.test(role)) fail('no role: DCTR_ROLE is unset or not a name')
  if (!run) fail('no run: DCTR_RUN is unset and this is not the orchestrator\'s repo')
  const file = path.join(run, 'inbox', `${stamp()}.${process.pid}-${role}-${kind}.md`)
  writeNew(file, text)
  say(`wrote ${file}`)
  process.exit(0)
}
if (!((sub === 'send' && args.length === 2) || (sub === 'wake' && args.length === 1)) || !NAME.test(args[0])) fail('usage: send <role> <text> | report <kind> <text> | wake <role>')
if (!run) fail('no run: DCTR_RUN is unset and this is not the orchestrator\'s repo')
const [role, text] = args
const heldDir = path.join(run, 'held', role)
if (sub === 'send') {
  const name = `${stamp()}.${process.pid}.md`
  writeNew(path.join(heldDir, name), text)
  say(`held ${path.join(heldDir, name)}`)
  fs.mkdirSync(pendingDir(role), { recursive: true })
  fs.writeFileSync(path.join(pendingDir(role), name), '')
  relay(role, `held/${role}/${name}`)
} else relay(role, `held/${role}/`)
if (process.env.DCTR_VIEW_REQUEST_DIR) { say('contained: no pane call'); process.exit() }

const lane = laneOf(readText(path.join(run, 'lane.log')), role)
if (!lane) { say(`no create line for ${role} in lane.log: nothing typed`); process.exit() }
const claim = path.join(autoCycleDir(), `sender-${process.pid}.${paneToken(lane.pane)}.claim`)
writeMarker(claim, { pid: process.pid, pane: lane.pane })
try { deliver(lane.pane, lane, claim, role) } finally { fs.rmSync(claim, { force: true }) }

/** Where a send leaves one marker per held message, named as that message: <run>/pending/<role>/, outside held/<role>/. */
function pendingDir(role) { return path.join(run, 'pending', role) }

/** Everything after the claim is taken; the caller removes the claim whatever this returns. A send types the nudge;
 *  a wake, and each of wake-all's, the wake steps, recording in `typing` how many lines it decided on. */
function deliver(pane, lane, claim, role, expect = null) {
  // A nudge removes only the markers listed here: one a later send writes meanwhile names a message this nudge may predate.
  let markers = []
  try { markers = fs.readdirSync(pendingDir(role)) } catch { /* none */ }
  const delivered = () => { for (const m of markers) fs.rmSync(path.join(pendingDir(role), m), { force: true }) }
  if (paneClaimHeld(pane, claim)) return say(`another claim on ${pane} is held: nothing typed`)
  const first = readPane(pane)
  if (!first) return
  // After wake-all's restart the wake is for the session it restarted, and for no other the pane may report since.
  if (expect && first.session !== expect) return say(`${pane} reports ${first.session}, not ${expect}: nothing typed`)
  const rec = recordOf(lane.worktree)
  if (rec.why) return say(`the record cannot be read (${rec.why}): nothing typed`)
  if (sub === 'send') {
    if (!READY_STATUSES.includes(first.status)) return say(`${pane} reads ${first.status}: nothing typed`)
    if (sessionWarned(rec.record.entries, first.session)) return say(`a warned line names ${first.session}: nothing typed`)
    if (type(pane, NUDGE)) { delivered(); say(`nudged ${pane}`) }
    return
  }
  // wake: each line typed only after a fresh reading shows the pane ready on the session that line is for, within
  // the give-up of that line's wait.
  const lines = handedOff(rec, pane, first.session) ? ['/clear', RESUME_LINE, NUDGE] : [NUDGE]
  // A warned session that has not handed off is the cycle's to wake; wake-all still nudges it.
  if (sub === 'wake' && lines.length === 1 && sessionWarned(rec.record.entries, first.session)) return say(`a warned line names ${first.session}: nothing typed`)
  typing.planned += lines.length
  let session = first.session
  for (const [i, line] of lines.entries()) {
    // The first wait opened at the wake's start, so its window also bounds the first reading and handoff test.
    if (i > 0) deadline = Date.now() + WAKE_GIVE_UP_MS
    let r
    for (;;) {
      if (left() <= 0) return say(`${pane} never read ready: gave up before ${line}`)
      r = readPane(pane)
      if (!r) return
      // After /clear the pane is ready for the resume line once it reports a session other than the cleared one, and
      // its restore file names that session, which the restore hook writes only for the session a /clear started.
      if (READY_STATUSES.includes(r.status) && (line !== RESUME_LINE || (r.session !== session && restored(pane, r.session)))) break
      sleepMs(Math.min(POLL_MS, Math.max(0, left())))
    }
    if (line === RESUME_LINE) session = r.session
    else if (r.session !== session) return say(`${pane} reports ${r.session}, not ${session}: ${line} not typed`)
    if (line === '/clear') {
      const now = recordOf(lane.worktree)
      if (now.why || !handedOff(now, pane, session)) return say(`${session} is no longer cleared for a wake: /clear not typed`)
    }
    // A warned line may land while the pane works, the resumed session's turn included, so wake's nudge reads the
    // record again, as send reads it after the pane.
    if (sub === 'wake' && line === NUDGE) {
      const now = recordOf(lane.worktree), held = i === 0 ? 'nothing typed' : `${line} not typed`
      if (now.why) return say(`the record cannot be read (${now.why}): ${held}`)
      if (sessionWarned(now.record.entries, session)) return say(`a warned line names ${session}: ${held}`)
    }
    if (left() <= 0) return say(`${pane} read ready past the give-up: ${line} not typed`)
    if (!type(pane, line)) return
  }
  delivered()
  say(`woke ${pane}: ${lines.length === 1 ? 'nudged' : 'cleared, resumed and nudged'}`)
}

/** wake-all (E15 Recovery): never returns. */
function wakeAll() {
  const lock = path.join(run, 'wake-all.lock')
  if (!takeRunLock(lock)) fail(`another wake-all holds ${lock}: nothing read or typed`)
  process.on('exit', () => releaseRunLock(lock))
  let lost = false
  mayType = () => ownsRunLock(lock) || ((lost = true), false)
  const retryMs = Number(process.env.DCTR_WAKEALL_RETRY_MS) || 30000, windowMs = Number(process.env.DCTR_WAKEALL_WINDOW_MS) || 600000
  const eventsFile = path.join(run, 'events.log')
  const events = () => parseWakeLines(readText(eventsFile))
  const log = (word, role, limit, rest = '') => fs.appendFileSync(eventsFile, `${new Date().toISOString()} ${word} ${role} ${limit}${rest ? ` ${rest}` : ''}\n`)
  const last = new Map()
  const closed = (e, x) => x.index > e.index && x.role === e.role && x.limit === e.limit && x.word !== 'intent'
  // events() is read again for each intent, so the unfinished line written for one closes any earlier twin of it.
  for (const e of events()) {
    if (e.word !== 'intent' || events().some((x) => closed(e, x))) continue
    log('unfinished', e.role, e.limit)
    last.set(e.role, 'unfinished')
  }
  // A role reconciled above is reported, and never typed to in this run (Design step 3), whatever its newer limit says.
  const reconciled = new Set(last.keys())
  const settled = (role, limit) => events().some((e) => e.role === role && e.limit === limit &&
    (['woken', 'unfinished', 'unwoken'].includes(e.word) || (e.word === 'skip' && e.rest === 'no-agent')))
  // The candidates are the roles limits.log names; a role is selected only where laneOf finds its create line.
  const limits = parseLimits(readText(path.join(run, 'limits.log')))
  let pending = []
  for (const role of [...new Set(limits.map((l) => l.role))]) {
    const latest = limits.filter((l) => l.role === role).at(-1)
    if (latest.kind !== 'account' || settled(role, latest.time) || reconciled.has(role)) continue
    const lane = laneOf(readText(path.join(run, 'lane.log')), role)
    if (lane) pending.push({ role, limit: latest.time, lane })
  }
  const firstRetry = new Map()
  while (pending.length) {
    const again = []
    for (const r of pending) {
      if (firstRetry.has(r.role) && Date.now() - firstRetry.get(r.role) >= windowMs) { log('unwoken', r.role, r.limit); last.set(r.role, 'unwoken'); continue }
      const [word, reading] = wakeOne(r, log)
      log(word, r.role, r.limit, reading)
      last.set(r.role, word)
      if (word === 'retry') { if (!firstRetry.has(r.role)) firstRetry.set(r.role, Date.now()); again.push(r) }
      // A lost lock ends the run; a selected role whose wake was never tried is reported retry, and stays selectable.
      if (lost) { for (const x of pending) if (!last.has(x.role)) last.set(x.role, 'retry'); break }
    }
    if (lost) break
    pending = again
    if (pending.length) sleepMs(retryMs)
  }
  for (const [role, word] of last) say(`wake-all ${role} ${word}`)
  process.exit([...last.values()].every((w) => w === 'woken') ? 0 : 1)
}

/** wake-all's restart (L12): /exit, then the role's launch line with `--resume <session>`, so the new process reads the
 *  login the owner rolled to. True once a reading shows the pane ready on that same session; false, saying why, once a
 *  line was not typed or a wait gave up, a reading with another session ending either wait at once. */
function restart(pane, line, session) {
  typing.planned += 2
  // herdr-lint: a failed read is no reading and only means look again until the wait gives up; nothing is closed on it.
  const reading = () => { const r = host.laneReading(pane, bound()); return r?.exists ? r : null }
  const sessionOf = (r) => (typeof r?.session === 'string' ? r.session : '')
  if (!type(pane, '/exit')) return false
  for (deadline = Date.now() + WAKE_GIVE_UP_MS; ; sleepMs(Math.min(POLL_MS, Math.max(0, left())))) {
    if (left() <= 0) return say(`${pane} still runs ${session} after /exit: gave up`), false
    const p = reading()
    if (!p) continue
    // Exited only as a fresh shell reads (waitReady's fresh test): any other reading with no string session proves nothing.
    if (!p.session && p.status === 'unknown') break
    if (sessionOf(p) === '') continue
    if (sessionOf(p) !== session) return say(`${pane} reports ${sessionOf(p)}, not ${session}: nothing more typed`), false
  }
  if (!type(pane, line)) return false
  for (deadline = Date.now() + (Number(process.env.DCTR_WAKEALL_START_MS) || 60000); ; sleepMs(Math.min(POLL_MS, Math.max(0, left())))) {
    if (left() <= 0) return say(`${pane} never read ready on ${session} after its restart: gave up`), false
    const p = reading(), now = sessionOf(p)
    if (now === session && READY_STATUSES.includes(p.status)) return true
    if (now !== '' && now !== session) return say(`${pane} reports ${now}, not ${session}: nothing more typed`), false
  }
}

/** One try at one selected role, under its own claim and give-up: `[word, reading]`. The pane is classified here from
 *  its own reading: no agent session is no agent, a status not ready or a failed or empty read is a retry. */
function wakeOne(r, log) {
  deadline = Date.now() + WAKE_GIVE_UP_MS
  const pane = r.lane.pane, claim = path.join(autoCycleDir(), `sender-${process.pid}.${paneToken(pane)}.claim`)
  writeMarker(claim, { pid: process.pid, pane })
  try {
    // The record is read before the pane, so the session /exit acts on is never older than the record lookup.
    const rec = recordOf(r.lane.worktree)
    if (rec.why) { say(`the record cannot be read (${rec.why}): nothing typed`); return ['retry', 'record'] }
    let empty = false
    const p = host.laneReading(pane, bound(), (kind) => { empty = kind === 'empty' })
    if (!p?.exists) return ['retry', empty ? 'empty' : 'failed']
    if (typeof p.session !== 'string') return ['skip', 'no-agent']
    if (!READY_STATUSES.includes(p.status)) return ['retry', String(p.status ?? 'unknown').replace(/\s+/g, '_')]
    // The id is typed into a shell, and another claim's holder may be typing: neither is a restart this try may start.
    const session = p.session, line = `${r.lane.launch} --resume ${session}`
    if (!SESSION_ID.test(session)) return ['retry', 'session']
    if (paneClaimHeld(pane, claim)) { say(`another claim on ${pane} is held: nothing typed`); return ['retry'] }
    // The record and the restart line's length are checked before /exit ends the session; the wake re-checks the rest after the restart.
    if (Buffer.byteLength(line) > LINE_LIMIT) { say(`${pane}'s restart line passes ${LINE_LIMIT} bytes: nothing typed`); return ['retry', 'line'] }
    log('intent', r.role, r.limit)
    Object.assign(typing, { planned: 0, calls: 0, ok: 0 })
    // A restart cut short, or one with no line planned after it, left the session unwoken: one line counts as not typed.
    if (!restart(pane, line, session)) typing.planned += 1
    else {
      const planned = typing.planned
      deadline = Date.now() + WAKE_GIVE_UP_MS
      deliver(pane, r.lane, claim, r.role, session)
      if (typing.planned === planned) typing.planned += 1
    }
    if (typing.planned > 0 && typing.ok === typing.planned) return ['woken']
    return [typing.calls > 0 ? 'unfinished' : 'retry']
  } finally { fs.rmSync(claim, { force: true }) }
}
