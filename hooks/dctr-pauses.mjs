// Auto-cycle: the pause model, its lines and tokens, live work, and the Stop, cycle and notification decisions.
// Moved out of dctr-lib.mjs, which re-exports what it exported (e20-split).
import path from 'node:path'
import { unwrapLine, restoreState } from './dctr-record.mjs'
import { RESUME_MARK, carriesMark } from './dctr-promptgate.mjs'
import { CODEX_ROLE, GATE_ROLE, codexTerminal } from './dctr-naming.mjs'

/** The record's last `auto-cycle` on or off entry, or null (E8-R10: auto-cycle is on only while that entry is on). */
export const lastOnOffEntry = (entries) =>
  (entries || []).filter((e) => e.kind === 'auto-cycle' && (e.sub === 'on' || e.sub === 'off')).at(-1) || null

// ---------------------------------------------------------------- auto-cycle (E8-D7, E8-D15, E8-D16, E8-D17, E8-D18, E8-D26)

/** The file that stops auto-cycle, looked for in the session's repo and in the record's repo; either stops (Q1). */
export const STOP_FILE = '.doctrine/auto-cycle.stop'
/** The last line of the assistant message that says the handoff is done and the session may be cleared. */
export const READY_LINE = 'auto-cycle: ready'
export const RESUME_COMMAND = '/doctrine:doctrine-resume'
export const RESUME_ARGS = RESUME_MARK
/** What the typer types after /clear (E8-R24, E8-R32): the doctrine-resume skill's slash command, so the new session
 *  runs doctrine-resume, with an argument saying it is not a ruling. */
export const RESUME_LINE = `${RESUME_COMMAND} ${RESUME_ARGS}`
/**
 * The prompt gate's decision (E10 S1, dctr-promptgate.mjs) over one UserPromptSubmit: `prompt` and `session` from the
 * payload, `pane` the HERDR_PANE_ID, `restored` the session id this pane's restore file names, or null, `raw` the
 * payload's text. A line is marked when `prompt` carries RESUME_MARK or `raw` does (carriesMark: in its text or any
 * string once decoded); an unmarked one passes, and a marked one
 * whose `prompt` is not a string is blocked. A marked one passes only when the restore file names this session, which
 * is the session the auto-cycle's /clear started; it is blocked with no pane, no session id, no restore file, or one
 * naming another session. Returns `{ act: 'pass' | 'block', reason }`.
 */
export function promptGate({ prompt, session, pane, restored, raw }) {
  const block = (why) => ({ act: 'block', reason: `doctrine auto-cycle: not sent, ${why}` })
  const marked = (typeof prompt === 'string' && prompt.includes(RESUME_MARK)) || carriesMark(raw)
  if (!marked) return { act: 'pass', reason: 'not a line the auto-cycle typed' }
  if (typeof prompt !== 'string') return block('the payload is marked but its prompt is not text the gate can read')
  if (!pane) return block('this session has no herdr pane')
  if (!session) return block('the prompt names no session')
  if (!restored) return block('no session was started in this pane by the auto-cycle\'s /clear')
  if (restored !== session) return block(`the auto-cycle's /clear started session ${restored} in this pane, not this one`)
  return { act: 'pass', reason: 'the session the auto-cycle\'s /clear started' }
}
/** What the Stop hook prints in the pane when it launches the typer (E8-R23). */
export const LAUNCH_MESSAGE = 'doctrine auto-cycle: will type /clear and resume here once you move focus off this pane'
/** The sidebar token's source and lifetime (E8-R23): its own source, apart from the orchestrator's custom:doctrine. */
export const AUTOCYCLE_SOURCE = 'custom:autocycle'
export const AUTOCYCLE_TTL_MS = 24 * 3600 * 1000
/** How much of a pause reason the sidebar token carries. */
export const TOKEN_REASON_MAX = 40

/**
 * The pause reasons and what to do about each, verbatim from the D2 table (Scott). Each paused line is
 * `auto-cycle paused: <reason>`; the pane message and the toast add the action. A reason already written is
 * recognised by `match` where the reason carries an argument, and by equality where it carries none, so an alert
 * raised for a line another process wrote still names its action.
 */
export const PAUSES = {
  R1: { reason: (repo) => `stopped by .doctrine/auto-cycle.stop in ${repo}`, action: 'delete it, then /clear and type resume', match: /^stopped by \.doctrine\/auto-cycle\.stop in / },
  R2: { reason: (line) => `phase Blocked: ${line}`, action: 'answer in the pane', match: /^phase Blocked: / },
  R3: { reason: (which) => `${which} alarm fired, ruling needed`, action: 'rule in the pane', match: /^(round|time) alarm fired, ruling needed$/ },
  R4: { reason: (q) => `open question ${q.id}: ${q.text}`, action: 'answer in the pane', match: /^open question / },
  R5: { reason: (cap) => `cycle cap ${cap} reached`, action: 'add an on line with a higher cap, then /clear and type resume', match: /^cycle cap \d+ reached$/ },
  R6: { reason: () => 'no progress in 2 cycles', action: "read the record's last work, then /clear and type resume" },
  R7: { reason: () => 'waiting for your permission approval', action: 'approve or deny in the pane' },
  R8: { reason: () => 'session idle, waiting for you', action: 'reply in the pane' },
  R9: { reason: (error, host) => `${hostName(host)} API error: ${String(error ?? '').trim() || 'unknown'}`, action: 'retry in the pane', match: /^(Claude|Codex) API error: / },
  R10: { reason: () => 'could not cycle: handoff not written', action: 'run doctrine-handoff, then /clear and type resume' },
  R11: { reason: () => 'could not cycle: another Stop hook kept the session running', action: '/clear and type resume by hand' },
  R12: { reason: (_, host) => `could not cycle: this pane now runs a different ${hostName(host)} session`, action: 'check the pane', match: /^could not cycle: this pane now runs a different (Claude|Codex) session$/ },
  R13: { reason: () => 'could not cycle: contained session', action: '/clear and type resume by hand' },
  R14: { reason: () => 'cleared, but the new session did not start doctrine', action: 'type resume' },
  R15: { reason: () => 'resume typed twice, no reply from the new session', action: 'check the pane' },
  R16: { reason: () => 'auto-cycle stopped: you typed in this pane', action: 'nothing, or /clear and type resume' },
  R17: { reason: (why) => `could not type into the pane: ${why}`, action: '/clear and type resume by hand', match: /^could not type into the pane: / },
  R18: { reason: (id) => `/clear did not take: session ${id} still running`, action: 'clear your draft, then /clear and type resume', match: /^\/clear did not take: session \S+ still running$/ },
}
export const pauseReason = (code, arg, host) => PAUSES[code].reason(arg, host)
/** R17's `<reason>`, one fixed phrase per failure (SP7): never a raw herdr status or error message, which go to
 *  hook.log. No phrase says stall, typer, claim or blocked (D2). */
export const R17_WHY = {
  lookup: 'herdr could not read the pane',
  busy: 'the session stayed busy',
  send: 'herdr could not send to the pane',
  transcript: 'the transcript could not be read',
  session: 'herdr did not report the new session within 30 s',
  composer: 'the pane showed no composer within 30 s',
  noPane: 'this session is not in a herdr pane',
  hash: 'the working tree could not be hashed',
  error: 'an unexpected error',
}
/** herdr's agent_status values that mean ready for input (herdr 0.9.1: `idle` and `done` both do; `done` is an
 *  unseen finish, which an unattended, unfocused pane reports after its turn). */
export const READY_STATUSES = ['idle', 'done']
/** The PAUSES code a reason as written matches, by `match` where the reason carries an argument and by equality
 *  where it carries none, or null for a reason the table does not know. */
export const pauseCode = (reason) => Object.keys(PAUSES).find((c) => (PAUSES[c].match ? PAUSES[c].match.test(reason) : PAUSES[c].reason() === reason)) || null
/** Whether two reasons name the same pause (E8-R27): the same PAUSES code, so two R9 lines with different error text
 *  are one pause, or, for a reason no code matches, the same text. */
export const samePause = (a, b) => (pauseCode(a) ?? `text:${a}`) === (pauseCode(b) ?? `text:${b}`)
/** The skills' `question: <text>` pause (doctrine-backup), which carries no id and so never resolves (pauseResolved). */
const SKILL_QUESTION = /^question: /
/** The action for a reason as written: the D2 table's for a reason it knows, else an answer in the pane. The skills'
 *  question can need more, which only its place in the record decides (pauseActionAt). */
export const pauseAction = (reason) => CODEX_ACTIONS.find((c) => c.match.test(reason))?.action || PAUSES[pauseCode(reason)]?.action || 'answer in the pane'
/** The actions for the pauses only Codex writes, or writes in its own words, where the D2 table's would not clear
 *  them (E10H-R4-B2). Each is written only after the session's warned line, where it holds every later Stop of that
 *  session (pausedAfterWarned) until a /clear and a typed resume start a new one, so its action names those. R9 in
 *  Codex's words can come before the warned line too, and pauseActionAt decides it by where it sits. */
const CODEX_ACTIONS = [
  { match: /^could not tell whether background work is still running: /, action: 'check the pane for work still running, then /clear and type resume by hand' },
  { match: /^could not cycle: this pane now runs a different Codex session$/, action: 'check the pane, then /clear and type resume by hand' },
]
const CODEX_R9 = /^Codex API error: /
/** The paused line, always one record line (a line break in the reason, \n, \r, U+2028 or U+2029, as an API error's
 *  message can hold, becomes a space, so the tag stays on the line the parser reads); given a session, the one an R7, R8 or R9 is about
 *  (appendPaused), it ends with ` [session <id>]`. */
export const pausedLine = (reason, session = null) => `- auto-cycle paused: ${String(reason).replace(/\s*[\r\n\u2028\u2029]\s*/g, ' ')}${session ? ` [session ${session}]` : ''}`
/** The pane message and the toast body for a paused line (E8-R23): the reason, then what to do. */
export const pauseMessage = (reason, action = pauseAction(reason)) => `doctrine auto-cycle paused: ${reason}. ${action}`
export const pausedToken = (reason) => `auto-cycle paused·${String(reason).slice(0, TOKEN_REASON_MAX)}`
export const onToken = (n, cap) => `auto-cycle on·cycle ${n} of ${cap}`
/** The report-metadata call for the autocycle token (E8-D26, E8-R23). Never dctr-token: its own source. */
export const autocycleTokenArgs = (paneId, value) =>
  ['pane', 'report-metadata', paneId, '--source', AUTOCYCLE_SOURCE, '--token', `autocycle=${value}`, '--ttl-ms', String(AUTOCYCLE_TTL_MS)]
/** The toast (E8-R24): `<repo> <phase>: doctrine auto-cycle paused`, the body the reason and the action. */
export const pauseToastArgs = (repo, phase, reason, action = pauseAction(reason)) =>
  ['notification', 'show', `${repo} ${phase || 'unnamed phase'}: doctrine auto-cycle paused`, '--body', `${reason}. ${action}`, '--sound', 'request']

/** The last auto-cycle entry of any sub-form, or null. The claim key reads it, and standingPauses where the record
 *  has no anchor. */
export const latestAutoCycle = (entries) => (entries || []).filter((e) => e.kind === 'auto-cycle').at(-1) || null

/**
 * THE PAUSE MODEL (E8-R25), stated once; step 3, the dedup, the sidebar token and the alerts all read it.
 *
 * An R2, R3 or R4 paused line P, whoever wrote it, is resolved when a line AFTER P answers
 * it: a state line not reading Blocked (R2), a ruling line (R3), a `question: <id> answered` line for its id (R4).
 * It is judged against the lines after P and never the whole record, so a later alarm or Blocked of the same kind
 * never makes an old, answered pause stand again. An R8 tagged session S resolves once S has taken a turn after it
 * (E15-SK1): `entries` holds a `{ kind: 'turn-end', session: S, line }` entry, the record's line count at S's turn
 * end, at or after P's line. No record line has that form: only a caller holding S's turn end adds one (the cycle
 * hook's step 3). Every other paused line never resolves, the skills' `question: <text>` form included, which carries
 * no id.
 */
export function pauseResolved(paused, entries) {
  const after = (entries || []).filter((e) => e.line > paused.line), reason = paused?.reason || ''
  if (PAUSES.R2.match.test(reason)) return after.some((e) => e.kind === 'state' && !/^Blocked\b/i.test(e.value || ''))
  if (PAUSES.R3.match.test(reason)) return after.some((e) => e.kind === 'ruling')
  if (pauseCode(reason) === 'R8') return Boolean(paused.session) && (entries || []).some((e) => e.kind === 'turn-end' && e.session === paused.session && e.line >= paused.line)
  const q = /^open question (\S+): /.exec(reason)
  if (q) return after.some((e) => e.kind === 'question-answered' && e.id === q[1])
  return false
}

/** The unresolved paused lines after line `after` (E8-R25). */
export const unresolvedPausesAfter = (entries, after) =>
  (entries || []).filter((e) => e.kind === 'auto-cycle' && e.sub === 'paused' && e.line > after && !pauseResolved(e, entries))

/** The latest `warned`, `cycle` or `auto-cycle: on` line before line `before`, or null: the record's own anchors. */
const latestMark = (entries, before = Infinity) =>
  (entries || []).filter((e) => e.kind === 'auto-cycle' && ['warned', 'cycle', 'on'].includes(e.sub) && e.line < before).at(-1) || null

/**
 * The standing pauses, in record order: the unresolved paused lines after the latest anchor, which is the later of
 * the record's latest `warned`, `cycle` or `auto-cycle: on` line and `startLine`, the record's line count when the
 * restore hook saw this session start after a /clear (RB3-2; 0 when none was recorded). An on line is an anchor
 * because R5's action appends one; a session start is, because a /clear and a resume start a new session, which must
 * not inherit the old one's pauses, whoever typed them: many pause actions ask the user for them, and the typer types
 * them itself. With no anchor at all, the latest auto-cycle line when it is an unresolved paused line. A ready line after a pause hides
 * nothing. The dedup (pauseStands), the token (autocycleToken, paused while any stands, naming the last), the
 * alerts and pane message (each line once) and the lane watcher read this one set after the session skip (below);
 * step 3 (pausedAfterWarned) refuses on every one the skip leaves after this session's warned line.
 */
export function standingPauses(entries, startLine = 0) {
  const es = entries || []
  const anchor = Math.max(latestMark(es)?.line ?? 0, startLine)
  if (anchor > 0) return unresolvedPausesAfter(es, anchor)
  const latest = latestAutoCycle(es)
  return latest?.sub === 'paused' && !pauseResolved(latest, es) ? [latest] : []
}

/** The event pauses (E8-D18): a permission prompt, an idle stop and an API error, each answered by the session going on. */
export const EVENT_PAUSES = ['R7', 'R8', 'R9']

/**
 * THE SESSION SKIP (EP-R1), stated once: every reader of paused lines that names a session applies it, and points
 * here as "the session skip".
 *
 * A permission prompt, an idle stop or an API error (R7, R8, R9) is about the session that raised it alone, so the
 * hook writing one ends it with ` [session <id>]` (appendPaused). A reader owning the sessions in `sessions` treats a
 * tagged R7, R8 or R9 naming a session outside them as foreign: it never holds that reader's Stop or typer, counts
 * in its dedup, or shows in its alerts, pane message, token or lane watcher event; that session's own hook raises it.
 * An untagged line, and every other pause, is never foreign. ownPauses owns one session and, given none, skips
 * nothing; the typer's claim check owns two, the session it clears and, once known, the one its /clear started; the
 * lane watcher, having read no session for a role, passes one no tag names, so every tagged event pause is foreign.
 */
const foreignEvent = (p, sessions) => Boolean(p.session) && EVENT_PAUSES.includes(pauseCode(p.reason)) && !sessions.includes(p.session)
export const ownPauses = (ps, sessionId) => (sessionId ? ps.filter((p) => !foreignEvent(p, [sessionId])) : ps)

/** The dedup (E8-D18, E8-R27, E8-R28, E8-R29): no new paused line for `reason` while a standing pause names the same
 *  pause (samePause), and no idle pause (R8) while any pause stands, since a session waiting on any pause is idle for
 *  that reason; any other pause that differs from every standing one is written. `turnEnd` is the record's line count
 *  at this session's latest turn end (a Stop, a StopFailure or the next submitted prompt, E8-R31), 0 when none is
 *  known: an R7, R8 or R9 line at or before it was answered by the turn that ended there, so it counts for neither
 *  rule (E8-R29, E8-R30), and a second prompt, idle stop or error is written. Given `sessionId`, the session skip
 *  applies first. Every other pause counts whatever the Stop. */
export const pauseStands = (entries, startLine, reason, turnEnd = 0, sessionId = null) => {
  const standing = ownPauses(standingPauses(entries, startLine), sessionId).filter((p) => !(EVENT_PAUSES.includes(pauseCode(p.reason)) && p.line <= turnEnd))
  return pauseCode(reason) === 'R8' ? standing.length > 0 : standing.some((p) => samePause(p.reason, reason))
}

/** This session's latest warned line, or null: B2 step 2's warning and step 3's anchor both read it. */
export const sessionWarned = (entries, sessionId) =>
  (entries || []).filter((e) => e.kind === 'auto-cycle' && e.sub === 'warned' && e.session === sessionId).at(-1) || null

/** B2 step 3 (E8-R25): an unresolved paused line the session skip leaves follows this session's latest warned line,
 *  whatever anchor follows it, since only an R2, R3, R4 or R8 pause that resolves lets the same session cycle again. False
 *  with no such line. Every pause standingPauses returns after that warned line and the skip leaves is one of these. */
export function pausedAfterWarned(entries, sessionId) {
  const mine = sessionWarned(entries, sessionId)
  return Boolean(mine) && ownPauses(unresolvedPausesAfter(entries, mine.line), sessionId).length > 0
}

/** The typer's claim check (RB8-1): a paused line after the claim's key line that the session skip leaves, owning
 *  `sessions` (the session it clears and, once known, the one its /clear started). */
export const pausedSinceClaim = (entries, keyLine, sessions) =>
  (entries || []).some((e) => e.kind === 'auto-cycle' && e.sub === 'paused' && e.line > keyLine && !foreignEvent(e, sessions))

/** The action for paused line `p` of `entries` (RB5-1). The D2 table's for a reason it knows. The skills' question
 *  never resolves, so where the latest anchor before it is a warned line of the session still running (no session
 *  start after that line), step 3 holds that session and the question asks, once answered, for a /clear and a typed
 *  resume; before the warning the next warned line moves the anchor past it, so it asks only for an answer. */
export function pauseActionAt(p, entries, startLine = 0) {
  const question = SKILL_QUESTION.test(p.reason)
  // Codex's API error likewise: after the warned line the retry alone leaves step 3 holding the session (E10H-R4-B2).
  if (!question && !CODEX_R9.test(p.reason)) return pauseAction(p.reason)
  const mark = latestMark(entries, p.line)
  const first = question ? 'answer in the pane' : PAUSES.R9.action
  return mark?.sub === 'warned' && mark.line > startLine ? `${first}, then /clear and type resume` : first
}

/** The autocycle token's value (E8-D26, LB2): the last standing pause the session skip leaves while any stands, else
 *  the latest cycle line's count (0 with none) of the last on line's cap. */
export function autocycleToken(entries, startLine = 0, sessionId = null) {
  const es = entries || [], standing = ownPauses(standingPauses(es, startLine), sessionId)
  if (standing.length) return pausedToken(standing.at(-1).reason)
  return onToken(es.filter((e) => e.kind === 'auto-cycle' && e.sub === 'cycle').at(-1)?.n ?? 0, lastOnOffEntry(es)?.cap ?? 10)
}

/** The typer's claim key (RB3-1): the line number of the record's latest auto-cycle line of any kind at launch after
 *  the session skip for `sessionId`, 0 with none. Any such line written after a claim, a pause included, makes a new
 *  key, so a session whose pause resolved can launch again, while the same record state launches once. Another
 *  session's tagged event pause makes none: it never holds this session, and a new key would launch a second typer. */
export const claimKey = (entries, sessionId) =>
  latestAutoCycle((entries || []).filter((e) => !(e.kind === 'auto-cycle' && e.sub === 'paused' && sessionId && foreignEvent(e, [sessionId]))))?.line ?? 0

/** The directory holding `.git` at or above `file`'s directory, or that directory when none does. `exists` is
 *  injected so this stays pure. The record's repo is found this way, with no git process. */
export function repoOf(file, exists) {
  const start = path.dirname(path.resolve(file))
  for (let d = start; ; d = path.dirname(d)) {
    if (exists(path.join(d, '.git'))) return d
    if (path.dirname(d) === d) return start
  }
}

/** The first of `repos` holding the stop file, or null (Q1: either repo stops). */
export const stopFileRepo = (repos, exists) => [...new Set(repos.filter(Boolean))].find((r) => exists(path.join(r, STOP_FILE))) || null

/**
 * B1, the one definition of "auto-cycle is active" (U4): the record's last state line is Open or Blocked, its
 * last auto-cycle on/off line is on, and no stop file exists. The gauge and the Stop, Notification and StopFailure
 * hook ask this with `stopFilePresent`, the caller's look in both repos. The typer asks it with false, the record's
 * own half, and tests the stop file after it, so an off or closed record never gets an R1 line (RB4-1).
 */
export function autoCycleActive(entries, stopFilePresent) {
  const state = (entries || []).filter((e) => e.kind === 'state').at(-1)
  return Boolean(restoreState(state?.value)) && lastOnOffEntry(entries)?.sub === 'on' && !stopFilePresent
}

/**
 * The record's pausing states (B2 step 1), each null when absent: `blocked`, the last state line without its list
 * marker when it reads Blocked; `alarm`, which alarm fired with no ruling line after it; `question`, the last
 * question opened with no answer line for its id after it.
 */
export function pausingStates(entries) {
  const es = entries || []
  const state = es.filter((e) => e.kind === 'state').at(-1)
  const blocked = /^Blocked\b/i.test(state?.value || '') ? state.raw.replace(/^-\s+/, '') : null
  const alarm = es.filter((e) => e.kind === 'alarm' && !es.some((r) => r.kind === 'ruling' && r.line > e.line)).at(-1)?.which || null
  const question = es.filter((e) => e.kind === 'question-opened' &&
    !es.some((a) => a.kind === 'question-answered' && a.id === e.id && a.line > e.line)).at(-1) || null
  return { blocked, alarm, question: question && { id: question.id, text: question.text } }
}

/** The last line of an assistant message is the ready line, bare or as an agent may wrap it (unwrapLine: a list
 *  marker, inline code, bold or italics around the whole line), with nothing else on that line (K4-RL). */
export const endsReady = (message) => unwrapLine(String(message ?? '').trimEnd().split('\n').at(-1)) === READY_LINE

/** A Stop payload field that lists live work (`session_crons`): non-empty as an array, an object with keys, or any
 *  other present value. Absent, null, [] and {} are empty. */
/** The statuses a background task has once it has ended (E8-R33). */
const BACKGROUND_ENDED = ['completed', 'failed', 'killed']
/** Whether a Stop's `background_tasks` holds live work (E8-D7, E8-R33): an entry whose status is not completed,
 *  failed or killed, a missing or unknown status and a non-object entry included. A list of only ended tasks, an
 *  empty one and an absent one are not live; a present value that is not a list is live when nonEmpty. */
export const backgroundLive = (tasks) => (Array.isArray(tasks)
  ? tasks.some((t) => !(t && typeof t === 'object' && BACKGROUND_ENDED.includes(t.status))) : nonEmpty(tasks))
export const nonEmpty = (v) => (v === undefined || v === null ? false : Array.isArray(v) ? v.length > 0 : typeof v === 'object' ? Object.keys(v).length > 0 : Boolean(v))

/**
 * Whether one seat marker is live work (E8-D7, E8-R8, R-A2): a gate while its result file is missing; never a seat its
 * stop marked `stopped` (a marker from before cut-list C2, kept for SessionEnd to close its pane); a seat with a
 * codex job link while the job's status is not terminal (an unreadable status is not terminal, a job file that no
 * longer exists is: the codex plugin deletes only its oldest records); any other seat while `inFlight`, the ids the
 * Stop lists as background work, is unknown (null) or lists it; and an unlisted codex seat with no link while the
 * job looked up for it (`foundJob`, its record, null when none) has a status that is not terminal. A marker can outlive its seat (a focused
 * pane, a failed close, an interrupted seat), and a foreground seat cannot run after the main turn has ended.
 */
export function seatLive(seat, { resultExists = false, jobStatus = null, jobMissing = false, inFlight = null, foundJob = null } = {}) {
  if (seat?.role === GATE_ROLE) return !resultExists
  if (seat?.stopped) return false
  if (seat?.codexJob) return !jobMissing && !codexTerminal(jobStatus)
  if (!inFlight || inFlight.has(String(seat?.agent_id))) return true
  return seat?.role === CODEX_ROLE && Boolean(foundJob) && !codexTerminal(foundJob.status)
}

/** The ids a Stop's `background_tasks` lists, whatever each entry's type or status, or null when the value is not a
 *  list (Codex, an older Claude Code), which keeps seatLive's old rule (R-A2). */
export const inFlightIds = (tasks) => (Array.isArray(tasks)
  ? new Set(tasks.filter((t) => t && typeof t === 'object' && t.id != null).map((t) => String(t.id))) : null)

/** A record line that counts as progress (B7, E8-R9, E15-D2): a wave, round, finding raised, finding cleared, ruling
 *  or relay line, a wave the continuity skills dispatched excepted. */
const isWork = (e) => ['wave', 'round', 'finding-raised', 'finding-cleared', 'ruling', 'relay'].includes(e.kind) && !(e.kind === 'wave' && e.via)

/**
 * The paths B7's tree hash leaves out of one repo (E8-D17), as pathspecs relative to it: the memory file, the
 * handoffs, the auto-cycle files, and, in the repo holding the record, the record and its run-state file. No skill
 * names a record's run-state file, so it is the record's sibling named by its basename with `-run-state` (SP4); a
 * file named run-state anywhere else is work like any other.
 */
export function treeExcludes(recordPath, repo) {
  const rel = path.relative(repo, recordPath)
  const inRepo = rel && !rel.startsWith('..') && !path.isAbsolute(rel)
  return ['SESSION_MEMORY.md', 'docs/handoffs', ':(glob).doctrine/auto-cycle*',
    ...(inRepo ? [rel, `:(glob)${rel.replace(/\.md$/, '')}-run-state*`] : [])]
}

/**
 * B7's count and pause (E8-D17): `n` is the next cycle's number, the last cycle line's plus one wherever it sits,
 * so the count continues across session ids and across on lines; `cap` is the last on line's. It pauses with
 * `cap <cap>` when `n` would exceed the cap, and `no progress` when the last two cycle intervals, cycle to cycle
 * and cycle to now, each show neither a work line nor a changed tree hash. With fewer than two cycle lines there
 * is no second interval to judge.
 */
export function cycleProgress(entries, hashNow) {
  const es = entries || []
  const cap = lastOnOffEntry(es)?.cap ?? 10
  const cycles = es.filter((e) => e.kind === 'auto-cycle' && e.sub === 'cycle')
  const n = (cycles.at(-1)?.n ?? 0) + 1
  if (n > cap) return { n, cap, pause: `cap ${cap}` }
  if (cycles.length >= 2) {
    const [a, b] = cycles.slice(-2)
    const workIn = (lo, hi) => es.some((e) => e.line > lo && e.line < hi && isWork(e))
    if (!workIn(a.line, b.line) && a.hash === b.hash && !workIn(b.line, Infinity) && hashNow === b.hash) return { n, cap, pause: 'no progress' }
  }
  return { n, cap, pause: null }
}

/**
 * B2's ordered steps over plain facts; the first that applies decides. Returns `{ act, code?, reason }`, act one of
 * `none`, `wait`, `pause` or `launch`. `handoffLanded`, `paneSession` and `progress` may be functions, called
 * only when their step is reached, so a case decided earlier costs no git and no herdr read: `paneSession()`
 * returns the session id herdr reports for the pane, or `{ error }`; `progress()` returns cycleProgress's value,
 * or `{ error }` when the tree could not be hashed. Each `error` is an R17_WHY key.
 */
export function cycleDecision(f) {
  const v = (x) => (typeof x === 'function' ? x() : x)
  const pause = (code, arg) => ({ act: 'pause', code, reason: pauseReason(code, arg, f.host) })
  // 1. Pausing states.
  if (f.stopRepo) return pause('R1', f.stopRepo)
  if (f.blocked) return pause('R2', f.blocked)
  if (f.alarm) return pause('R3', f.alarm)
  if (f.question) return pause('R4', f.question)
  // 2, 3. An ordinary turn, or an unresolved pause the session skip leaves after this session's warning (E8-R25).
  if (!f.warned) return { act: 'none', reason: 'no warned line for this session' }
  if (f.pausedAfterWarned) return { act: 'none', reason: "an unresolved paused line follows this session's warned line" }
  // A Stop after this record state's typer launched, carrying stop_hook_active: another Stop hook blocked the Stop that
  // launched it and the session ran on, whatever the continuation ended on. Written here, the line stops that typer.
  if (f.stopHookActive && f.claimTaken) return pause('R11')
  // 4. Live work: wait for the next Stop.
  if (f.backgroundTasks) return { act: 'wait', reason: 'background tasks are running' }
  if (f.liveWork) return { act: 'wait', reason: f.liveWork }
  if (f.sessionCrons) return { act: 'wait', reason: 'session crons are scheduled' }
  if (!f.ready) return { act: 'wait', reason: 'the last assistant message does not end with the ready line' }
  // 5. A stall: idle_prompt is suppressed here (E8-D18), so nothing else would ever alert.
  if (!v(f.handoffLanded)) return pause('R10')
  if (f.contained) return pause('R13')
  if (f.stopHookActive) return pause('R11')
  const session = v(f.paneSession)
  if (session?.error) return pause('R17', R17_WHY[session.error] || R17_WHY.error)
  if (session !== f.sessionId) return pause('R12')
  // 6. Cap and no progress.
  const p = v(f.progress)
  if (p?.error) return pause('R17', R17_WHY[p.error] || R17_WHY.error)
  if (p.pause === 'no progress') return pause('R6')
  if (p.pause) return pause('R5', p.cap)
  if (f.claimTaken) return { act: 'none', reason: "the claim for this ready line is already taken" }
  return { act: 'launch', n: p.n, reason: `cycle ${p.n} of ${p.cap}` }
}

/**
 * B6's reason for a Notification or StopFailure event while auto-cycle is active (E8-D18), or null. `event` is
 * `StopFailure` or the notification type. idle_prompt pauses only when no live claim is held for this pane,
 * nothing is live, and the last Stop's persisted facts say none of its background tasks was live (backgroundLive: each
 * one completed, failed or killed, E8-R33), its session crons were empty (E8-D7's live-work test, E8-R22) and its
 * message did not end with the ready line; a missing record of the last
 * Stop, or one missing a field, is not a known-empty one (RB6-3). Its R8 line is then written only while no paused
 * line stands but a permission prompt, idle stop or API error the session has ended a turn since, after the session
 * skip, which the dedup decides (pauseStands, E8-R28, E8-R30).
 */
export function notifyDecision(event, f = {}) {
  if (event === 'StopFailure') return pauseReason('R9', f.error || 'unknown', f.host)
  if (event === 'permission_prompt') return pauseReason('R7')
  // Codex only: the watcher's held Stop whose background work stayed unknown past the idle grace (E10H-R3-B4).
  if (event === 'background_unknown') return unknownBackgroundReason(f.why || 'unknown')
  if (event !== 'idle_prompt') return null
  if (f.claimHeld || f.liveWork || f.lastStop?.backgroundEmpty !== true || f.lastStop?.cronsEmpty !== true || f.lastStop?.ready !== false) return null
  return pauseReason('R8')
}

// ---------------------------------------------------------------- Codex host: transcripts, the gauge, auto-cycle and the typer (E10)
// The fixtures in dctr-codex.fixtures.mjs are cut from the probes' rollouts and payloads.

const hostName = (host) => (host === 'codex' ? 'Codex' : 'Claude')

/** The paused line for background work the watcher could not read past its idle grace (E10H-R3-B4, E8-D16): E8-D7's
 *  direction holds the Stop, and this makes the hold visible, so E8-D26 alerts. Not a D2 table code: its reason is its
 *  text, and its action CODEX_ACTIONS' (E10H-R4-B2). */
export const unknownBackgroundReason = (why) => `could not tell whether background work is still running: ${why}`
