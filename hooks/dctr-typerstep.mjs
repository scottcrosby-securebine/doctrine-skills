// The auto-cycle typer's step and the transcript entries it reads.
// Moved out of dctr-lib.mjs, which re-exports what it exported (e20-split).
import { R17_WHY, READY_STATUSES, RESUME_ARGS, RESUME_COMMAND, pauseReason } from './dctr-pauses.mjs'
import { codexEntry } from './dctr-codexhost.mjs'

/**
 * Whether an old-transcript entry is the user's own turn after the Stop (E8-D15, K2-R16): a user or assistant entry
 * whose timestamp is not before `stopAt`, the moment the Stop hook started. Judged by the entry's own time, never by
 * where it sits in the file: Claude Code writes the transcript asynchronously, so the turn's final assistant entry
 * can land past the byte length the Stop read, and it carries a time before the Stop. An entry with no readable
 * time counts as new, the direction that pauses rather than clears. System entries never count.
 */
export const typedAfter = (e, stopAt) =>
  (e?.type === 'user' || e?.type === 'assistant') && !(Date.parse(e.timestamp) < stopAt)

/**
 * Whether a new-session transcript entry is the user's own typing (E8-D15, DP-1): a `user` entry that is not meta,
 * carries no tool result, and is neither the entry /clear itself writes (`<command-name>/clear</command-name>`) nor
 * the entry the typer's own resume command leaves (E8-R32): a `user` entry holding exactly its `<command-message>`,
 * `<command-name>` and `<command-args>` tags, as Claude Code writes a typed slash command, the skill's loaded text
 * following as meta. /clear also writes a meta `user` entry and a `system` entry, and no assistant entry. Any other
 * slash command, or that one with other arguments, is typing.
 */
export function userTyped(e) {
  if (e?.type !== 'user' || e.isMeta) return false
  if (contentParts(e).some((x) => x?.type === 'tool_result')) return false
  const text = entryText(e).trim()
  return !text.startsWith('<command-name>/clear</command-name>') && !ownResume(text)
}
const contentParts = (e) => { const c = e?.message?.content; return typeof c === 'string' ? [c] : Array.isArray(c) ? c : [] }
/** A transcript entry's text: its string content, or its text parts joined. */
export const entryText = (e) => contentParts(e).map((x) => (typeof x === 'string' ? x : x?.type === 'text' ? x.text : '')).join('')

/** The typer's own resume command as Claude Code records it: the three command tags and nothing else. */
const ownResume = (text) => {
  const tag = (t) => new RegExp(`<${t}>([^<]*)</${t}>`).exec(text)?.[1]
  return tag('command-name') === RESUME_COMMAND && tag('command-message') === RESUME_COMMAND.slice(1) &&
    tag('command-args')?.trim() === RESUME_ARGS && !text.replace(/<(command-message|command-name|command-args)>[^<]*<\/\1>/g, '').trim()
}

/**
 * The entries of a transcript's text (RB6-1), for the typer's reads. An unparseable line is never absence: one before
 * the last line makes the read unreadable (null), which never authorizes a send (RB2); a last line with no newline
 * that does not parse yet is a write in progress, `partial`, neither typing nor nothing. Blank lines are skipped.
 */
export function transcriptEntries(text, host = 'claude') {
  const read = readEntries(text)
  return host === 'codex' && read ? { entries: read.entries.flatMap(codexEntry), partial: read.partial } : read
}
function readEntries(text) {
  const lines = String(text).split('\n'), last = lines.pop(), entries = []
  for (const l of lines) {
    if (!l.trim()) continue
    try { entries.push(JSON.parse(l)) } catch { return null }
  }
  if (!last.trim()) return { entries, partial: false }
  try { entries.push(JSON.parse(last)); return { entries, partial: false } } catch { return { entries, partial: true } }
}

/** The typer's timings in ms (E8-D15): poll, how long a pane may read not idle once unfocused, how long to wait
 *  for the restore file, for herdr to report the new session (30 s), and for the first turn (2 min). */
export const TYPER_TIMES = { poll: 1000, idle: 10000, restore: 60000, session: 30000, firstTurn: 120000 }

/**
 * B4's next action from one observation (E8-D15). The typer is a loop around it. `o.stage` is `clear` before the
 * /clear, `resume` after it and before the first resume, `confirm` after a resume. `o.pane` is herdr's reading,
 * `{ error }` when the lookup failed. `o.grew` is whether the old transcript holds a user or assistant entry the
 * user typed after the Stop (typedAfter), and null when it could not be read, is shorter than the Stop's length, or
 * holds a damaged line before its last.
 * `o.stopRepo` is the repo holding the stop file, or null. `o.waited` is ms in this stage, `o.notIdle` ms unfocused and not idle,
 * `o.sessionWait` ms since the restore file was seen. `o.midWrite` is how long the transcript being read has ended in
 * a line still being written (transcriptEntries' `partial`), null when it does not: the step waits a poll while it
 * does, and pauses with R17 once that outlasts the idle grace, so neither a partial entry nor a damaged one ever
 * reads as nothing typed (RB6-1). `o.typedNew`, after the /clear, is whether the new session's
 * transcript holds an entry the user typed (userTyped), and null when it could not be read: before the resume and
 * before a first turn counts, typing pauses with R16, and an unreadable transcript never reads as nothing typed, so
 * it sends nothing (DP-1, RB2). Returns `{ act, code?, reason }`, act one of `wait`,
 * `clear`, `resume`, `confirm` (the first turn is there: done), `abort` and `pause`. `o.active` is the record's
 * own half of B1, its last on/off line on and its last state line Open or Blocked, without the stop file. An abort
 * writes nothing, and each is a stop someone else already recorded: the record switched off or no longer Open or
 * Blocked, whether or not a stop file exists too, or a paused line written since the claim that the session skip
 * leaves (pausedSinceClaim). Only on a record still
 * active does a stop file pause with R1 (RN3-3, E8-D16, RB4-1). Ready means an agent_status in READY_STATUSES.
 *
 * After the /clear, with `o.cycled` false, any step but an abort also carries `cycle: true` when this observation is
 * the first to show the /clear took: a restore file (`o.restore`, whose session is never the old one) or herdr
 * naming a session other than the old one. The typer appends the cycle line before acting on that step, and never
 * otherwise, so a /clear nobody saw take counts no cycle (E8-D17, E8-D28).
 */
export function typerStep(o) {
  const step = o.host === 'codex' ? codexTyperAct(o) : typerAct(o)
  const s = paneSession(o.pane)
  const took = Boolean(o.restore) || (s !== null && s !== o.oldSession)
  return o.stage !== 'clear' && !o.cycled && step.act !== 'abort' && took ? { ...step, cycle: true } : step
}

/** The session herdr reported, or null when the reading failed, is missing or names none: a session is a non-empty
 *  string, and an empty one is no answer (RT2-B1). */
const paneSession = (pane) => (pane && !pane.error && typeof pane.session === 'string' && pane.session !== '' ? pane.session : null)

/** The checks every typer observation passes first, on both hosts: auto-cycle still active, no stop file, no pause
 *  since the claim that the session skip leaves (pausedSinceClaim, owning the session it clears and the one its
 *  /clear started), no transcript line mid-write. A step, or null to go on. */
function typerGuard(o, t, pause) {
  if (!o.active) return { act: 'abort', reason: 'auto-cycle is no longer active' }
  if (o.stopRepo) return pause('R1', o.stopRepo)
  if (o.pausedSinceClaim) return { act: 'abort', reason: 'a paused line was written since the claim' }
  if (o.midWrite !== null && o.midWrite !== undefined) {
    return o.midWrite < t.idle ? { act: 'wait', reason: 'the transcript ends in a line still being written' } : pause('R17', R17_WHY.transcript)
  }
  return null
}

/** The pane checks before any send, on both hosts: herdr names a session, the pane is unfocused and ready for input.
 *  A step, or null when the typer may type. */
function typerReady(o, t, pause) {
  // A reply with no Claude session is a failed lookup, never a changed session (ST2).
  if (paneSession(o.pane) === null) return pause('R17', R17_WHY.lookup)
  if (o.pane.focused !== false) return { act: 'wait', reason: 'the pane is focused' }
  if (!READY_STATUSES.includes(o.pane.status)) {
    // New entries since the Stop: the session ran on (a prompt, or another Stop hook that blocked), and the turn
    // running ends in a Stop, which pauses with R11 for the second. herdr reads it ready only once that Stop's hooks
    // have returned, so the typer waits for it rather than pausing on the busy grace.
    if (o.stage === 'clear' && o.grew === true) return { act: 'wait', reason: 'the session ran on after the Stop' }
    return o.notIdle < t.idle ? { act: 'wait', reason: 'the session is not ready for input' } : pause('R17', R17_WHY.busy)
  }
  return null
}

function typerAct(o) {
  const t = o.times || TYPER_TIMES
  const pause = (code, arg) => ({ act: 'pause', code, reason: pauseReason(code, arg) })
  const guard = typerGuard(o, t, pause)
  if (guard) return guard
  if (o.stage === 'confirm') {
    if (o.typedNew) return pause('R16')
    if (o.firstTurn) return { act: 'confirm', reason: 'the new session took its first turn' }
    if (o.waited < t.firstTurn) return { act: 'wait', reason: 'waiting for the first turn' }
    if (o.typedNew === null) return pause('R17', R17_WHY.transcript)
    if (o.resumes >= 2) return pause('R15')
  }
  if (o.stage === 'resume' && !o.restore) {
    if (o.waited < t.restore) return { act: 'wait', reason: 'waiting for the restore file' }
    const s = paneSession(o.pane)
    // No reading names either session, so neither R14 nor R18 can be claimed (E8-D28).
    if (s === null) return pause('R17', R17_WHY.lookup)
    // herdr still on the old session: a draft in the pane merged with the /clear, which never ran (E8-D28).
    return s === o.oldSession ? pause('R18', o.oldSession) : pause('R14')
  }
  // Another claim on the pane, a sender's or the lane watcher's, holds the /clear with no time limit (D148, SS-1).
  if (o.stage === 'clear' && o.otherClaim) return { act: 'wait', reason: 'another claim on the pane is held' }
  const ready = typerReady(o, t, pause)
  if (ready) return ready
  if (o.stage === 'clear') {
    // A transcript that could not be read, or is now shorter than at the Stop, says nothing about new entries (RB2).
    if (o.grew === null) return pause('R17', R17_WHY.transcript)
    if (o.pane.session !== o.oldSession || o.grew) return pause('R16')
    return { act: 'clear', reason: 'idle, unfocused, the same session, no new entries' }
  }
  if (o.pane.session === o.restore?.session) {
    if (o.typedNew) return pause('R16')
    if (o.typedNew === null) return o.sessionWait < t.session ? { act: 'wait', reason: 'the new transcript could not be read yet' } : pause('R17', R17_WHY.transcript)
    return { act: 'resume', reason: 'herdr reports the new session, and nothing was typed into it' }
  }
  if (o.pane.session !== o.oldSession) return pause('R16')
  return o.sessionWait < t.session ? { act: 'wait', reason: 'herdr still reports the old session' } : pause('R17', R17_WHY.session)
}

/**
 * typerAct on Codex (E10 table rows for the typer, E10 S1). Before the /clear it is typerAct itself. After it the
 * typer waits one poll, then sends the resume line once herdr reads the pane ready and unfocused and the composer read
 * finds it empty; it never reads the screen for a sign that the /clear took. The prompt gate (dctr-promptgate.mjs)
 * blocks the resume line in any session but the one this pane's restore file names, and its gated marker (`o.gated`,
 * the session it blocked) settles the /clear: the old session means it did not take, R18, nothing more sent; another
 * session means the new chat started without doctrine, R14. Otherwise the restore file and the first turn confirm,
 * as on Claude Code.
 *
 * A new session before the resume line (a restore file, or herdr naming a session other than the old one) is one the
 * user started by typing in the new chat, as codex-cli 0.160.0 starts it at the first prompt, or one a host started at
 * the /clear itself, as Claude Code does. Only the new chat's rollout tells them apart, so after one poll beside the
 * restore file the step is typerAct's: typing pauses R16, nothing typed sends the resume line.
 */
function codexTyperAct(o) {
  const t = o.times || TYPER_TIMES
  const pause = (code, arg) => ({ act: 'pause', code, reason: pauseReason(code, arg, 'codex') })
  if (o.stage === 'clear') {
    const step = typerAct(o)
    return step.act === 'clear' ? codexSendGuard(o, t, pause) || step : step
  }
  const guard = typerGuard(o, t, pause)
  if (guard) return guard
  if (o.stage === 'resume') {
    if (o.waited < t.poll) return { act: 'wait', reason: 'one poll after the /clear before the next send' }
    const s = paneSession(o.pane)
    if (o.restore || (s !== null && s !== o.oldSession)) {
      if (o.restore && o.sessionWait < t.poll) return { act: 'wait', reason: 'one poll beside the restore file, for the new chat\'s rollout' }
      const step = typerAct(o)
      return step.act === 'resume' ? codexSendGuard(o, t, pause) || step : step
    }
    return codexSendGuard(o, t, pause) || { act: 'resume', reason: 'the pane is ready, unfocused and its composer empty after the /clear' }
  }
  if (o.gated) return o.gated === o.oldSession ? pause('R18', o.oldSession) : pause('R14')
  if (!o.restore) return o.waited < t.restore ? { act: 'wait', reason: 'waiting for the restore file' } : pause('R14')
  const s = paneSession(o.pane)
  if (s !== o.restore.session) {
    if (s !== null && s !== o.oldSession) return pause('R16')
    return o.sessionWait < t.session ? { act: 'wait', reason: 'herdr does not report the new session yet' } : pause('R17', s === null ? R17_WHY.lookup : R17_WHY.session)
  }
  if (o.typedNew) return pause('R16')
  if (o.firstTurn) return { act: 'confirm', reason: 'the new session took its first turn' }
  // Esc on the resume turn before its first answer: turn_aborted, no Stop, herdr done (probe B6). The user holds the
  // pane, so nothing is sent again (E10H-R4-B1).
  if (o.aborted) return pause('R16')
  if (o.waited < t.firstTurn) return { act: 'wait', reason: 'waiting for the first turn' }
  if (o.typedNew === null) return pause('R17', R17_WHY.transcript)
  if (o.resumes >= 2) return pause('R15')
  return codexSendGuard(o, t, pause) || { act: 'resume', reason: 'no first turn yet, so the resume line once more' }
}

/**
 * The checks before every Codex send, the /clear, the first resume line and a second one alike (E10H-R4-B1): a
 * composer that is not empty (`o.composer`, composerIdle's) is typing,
 * R16 whether or not the pane is focused; then typerReady (a session named, unfocused, ready); then a pane showing no
 * composer line is not ready: it waits while the absent reads have lasted (`o.absentFor`, ms since the first of them)
 * under the session wait, then pauses with R17 naming the composer (E10-D28); then a composer nobody read (null)
 * pauses with R17, since only a read pane says it is empty. A step, or null when the typer may send. What the new
 * chat's rollout shows (typing, an interrupted resume turn) is checked before the retry reaches this.
 */
function codexSendGuard(o, t, pause) {
  if (o.composer === false) return pause('R16')
  if (o.composer === 'absent') return typerReady(o, t, pause) || (o.absentFor < t.session ? { act: 'wait', reason: 'the pane shows no composer yet' } : pause('R17', R17_WHY.composer))
  return typerReady(o, t, pause) || (o.composer === true ? null : pause('R17', R17_WHY.lookup))
}
