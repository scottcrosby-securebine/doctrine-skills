// The Codex host seams: which host wrote a payload, rollout readers, the composer, background work and the watcher.
// Moved out of dctr-lib.mjs, which re-exports what it exported (e20-split).
import path from 'node:path'
import { transcriptPath } from './dctr-naming.mjs'
import { restoreSkip } from './dctr-kickoff.mjs'
import { READY_STATUSES, RESUME_ARGS, endsReady } from './dctr-pauses.mjs'

// ---------------------------------------------------------------- Codex host: seats, their markers, the /clear sweep (E10)
//
// One set of hook scripts serves both hosts (E10's ruling: never a Codex-only copy of a hook). What differs is read
// from the payload here. Facts about Codex CLI 0.156.1 below are from the E10 probes (doctrine-skills-project,
// .doctrine/records/e10-scope and e10-hookport/probes), each as the comment beside it says.

/** Which harness wrote this hook input: 'codex' when its transcript_path is a Codex rollout (`rollout-<ts>-<id>.jsonl`),
 *  else 'claude'. Codex hands every hook a rollout: SubagentStart the seat's own, SubagentStop the parent's. */
export const hostOf = (input) => (path.basename(String(input?.transcript_path ?? '')).startsWith('rollout-') ? 'codex' : 'claude')

/** The seat's own transcript. SubagentStop's `agent_transcript_path` on either host; without it, on Codex, SubagentStart's
 *  `transcript_path`, which IS the seat's rollout there, and on Claude Code the path derived from the parent's. */
export const seatTranscriptPath = (p) => p?.agent_transcript_path ||
  (hostOf(p) === 'codex' ? p?.transcript_path || null : transcriptPath(p?.transcript_path, p?.agent_id))

/** Why the Codex /clear sweep stands down, or null when it runs (E10-D22, E8-D6 through E10's table). On Codex a /clear
 *  ends no session: SessionEnd fires only when the process exits (probe-clear.txt), so the ending chat's gates, and any
 *  seat marker written before cut-list C2, would hold their panes and column slots through the whole new chat. The new chat's SessionStart with source clear,
 *  which Codex fires at its first prompt, sweeps them instead. Claude Code sweeps on SessionEnd and stands down here. */
export const clearSweepSkip = (p) => restoreSkip(p) ?? (hostOf(p) === 'codex' ? null : 'not a Codex session; Claude Code sweeps on SessionEnd')

/** The sessions the /clear sweep takes: every session other than the new one holding a marker whose `sessionPane`, the
 *  HERDR_PANE_ID of the session that placed it, is this pane. `sessions` is `[{ id, seats }]`. A session's markers all
 *  carry one pane, since every hook and launcher of a session inherits its process's environment. */
export const clearSweepTargets = (sessions, newSessionId, paneId) => (paneId
  ? (sessions || []).filter((s) => s && s.id !== newSessionId && (s.seats || []).some((m) => m?.sessionPane === paneId)).map((s) => s.id)
  : [])

/** The orchestrator's session id for a launcher run from its shell (dctr-gate.mjs): Claude Code's CLAUDE_CODE_SESSION_ID,
 *  else CODEX_SESSION_ID, which Codex 0.156.1 sets in every command its model runs (probed 2026-09-28) and which equals the
 *  session_id its hooks receive, so a gate joins its session's seats under one lock. Claude Code's first: a Claude Code
 *  run reads what it always read. */
export const shellSessionId = (env) => env.CLAUDE_CODE_SESSION_ID || env.CODEX_SESSION_ID || null

/** Whether a launcher runs from a Codex session's own shell: CODEX_SESSION_ID with no Claude Code session id. A Codex
 *  process under a Claude Code session is that session's, as shellSessionId and codexUnderClaude have it (N3). */
export const codexShell = (env) => !env.CLAUDE_CODE_SESSION_ID && Boolean(env.CODEX_SESSION_ID)

/** Whether a gate with no pane must run in the foreground rather than detached, from the command line of PID 1 in the
 *  launcher's PID namespace (`/proc/1/cmdline`, NUL-separated): true inside Codex's Linux sandbox, where PID 1 is
 *  `codex-linux-sandbox` (probed 2026-09-28) and every process in the namespace dies when the command returns. A
 *  detached gate launched there was killed before it opened its transcript (E10-D14, live run 2026-09-28). Waiting costs
 *  nothing there: Codex keeps a command that outlives its tool call as a background terminal until it exits (probe B5).
 *  Everywhere else, a Codex session run without the sandbox included, the gate detaches as it always has. */
export const gateWaits = (pid1Cmdline) => path.basename(String(pid1Cmdline ?? '').split('\0')[0]) === 'codex-linux-sandbox'

/** A Codex user message the harness wrote rather than the user typed, for a rollout that does not label its items: the
 *  environment context, an injected skill body, a Stop hook's prompt, a turn-aborted note, and the like, each a tagged
 *  block (probe rollouts). */
const CODEX_META = /^<[a-z_]+[\s>]/

/** Whether a Codex user message is one the harness wrote. Codex 0.156.1 labels each message's items in
 *  internal_chat_message_metadata_passthrough.content_item_kinds: typed text is `user.text`, and the AGENTS.md block
 *  (`agents_md.instructions`), the environment context, an injected skill and the like are not, so a message whose
 *  labels lack user.text was injected whatever its text starts with, and one carrying it was typed, a prompt that
 *  opens with a tag included (real rollouts under ~/.codex/sessions, E10H-B7). A message with no labels falls back to
 *  the tagged-block test. */
const codexInjected = (p, text) => {
  const kinds = p.internal_chat_message_metadata_passthrough?.content_item_kinds
  return Array.isArray(kinds) ? !kinds.includes('user.text') : CODEX_META.test(text.trimStart())
}

/** One rollout line as the entries the typer's readers take (seam S1): each user or assistant message item mapped to
 *  `{ type, timestamp, message: { content: [{ type: 'text', text }] }, isMeta }`; every other item maps to nothing.
 *  isMeta marks a user message nobody typed: what the harness injected, and the typer's own resume line, so
 *  userTyped reads a Codex entry as it reads a Claude Code one. */
export function codexEntry(e) {
  const p = e?.payload
  if (e?.type !== 'response_item' || p?.type !== 'message' || (p.role !== 'user' && p.role !== 'assistant')) return []
  const text = (Array.isArray(p.content) ? p.content : []).map((c) => (typeof c?.text === 'string' ? c.text : '')).join('')
  return [{ type: p.role, timestamp: e.timestamp, message: { content: [{ type: 'text', text }] }, isMeta: p.role === 'user' && (codexInjected(p, text) || text.trim() === CODEX_RESUME_LINE) }]
}

/**
 * readUsage for a Codex rollout (seam S1): the latest token_count event carrying info, read as used =
 * info.last_token_usage.input_tokens and window = info.model_context_window, its timestamp standing in for the entry
 * id. A token_count whose input is zero (the one a compaction writes) is skipped, as E8-D10 skips zero totals, and so
 * is a line that does not parse. `stale` when that token_count is the one the latch read at the previous batch: the
 * PostToolUse events after one token_count are one batch (E10 table), so the gauge reads it once. With no such event,
 * `unparseable` when a line did not parse, else `none`: no token_count yet, the first tool call of a session (probe A2).
 */
export function readCodexUsage(text, lastUuid) {
  const ls = String(text).split('\n')
  let bad = false
  for (let i = ls.length - 1; i >= 0; i--) {
    if (!ls[i].trim()) continue
    let e
    try { e = JSON.parse(ls[i]) } catch { bad = true; continue }
    const info = e?.type === 'event_msg' && e.payload?.type === 'token_count' ? e.payload.info : null
    const used = info?.last_token_usage?.input_tokens
    if (!Number.isFinite(used) || used <= 0) continue
    if (lastUuid && e.timestamp === lastUuid) return { unknown: 'stale' }
    const window = info.model_context_window
    return { used, uuid: e.timestamp, at: e.timestamp || null, window: Number.isFinite(window) && window > 0 ? window : null }
  }
  return { unknown: bad ? 'unparseable' : 'none' }
}

/** What the typer types on Codex after the /clear takes: the skill's exact registered name after `$`, the one form
 *  Codex itself injects as a skill (probe B1), with the not-a-ruling argument. Sent as one line, the TUI's skill popup
 *  never opens and one Enter submits it (seat III live run, III-evidence/popup-resume-line-rollout.jsonl). */
export const CODEX_RESUME_LINE = `$doctrine:doctrine-resume ${RESUME_ARGS}`

/** What the TUI shows in an empty composer: a new chat's placeholder, and a follow-up's (both in the 0.156.1 binary). */
const COMPOSER_PLACEHOLDERS = ['Ask Codex to do anything', 'Ask a follow-up question']

/** Whether the pane's composer, its last `›` line, is empty (E10H-R4-B1, E10 S1): the check before every Codex send.
 *  A submitted prompt sits above the composer, so the last `›` line is the composer. `'absent'` when the pane shows
 *  none, as a blank read or the new chat's splash right after a /clear does: not a draft, and not empty (E10-D28). A
 *  draft whose first line is blank shows a bare `›` with its text on the line below, and reads as a draft; an empty
 *  composer has a blank line under it. Null when the pane text was not read. */
export function composerIdle(text) {
  if (typeof text !== 'string') return null
  const composer = composerLine(text)
  if (composer === null) return 'absent'
  const lines = text.split('\n').map((l) => l.trim())
  if (composer === '' && lines[lines.findLastIndex((l) => l.startsWith('›')) + 1]) return false
  return ['', ...COMPOSER_PLACEHOLDERS].includes(composer)
}

/** The text in the pane's composer, its last `›` line, trimmed; null when the pane shows none or was not read. */
export function composerLine(text) {
  const line = String(text ?? '').split('\n').map((l) => l.trim()).findLast((l) => l.startsWith('›'))
  return line === undefined ? null : line.slice(1).trim()
}

/** Whether a rollout holds a turn_aborted event, the one mark Esc leaves on a turn (probe B6: no Stop fires, and
 *  herdr reads done). Null when the rollout was not read (E10H-R4-B1). */
export function codexAborted(text) {
  if (typeof text !== 'string') return null
  return text.split('\n').some((l) => { try { const e = JSON.parse(l); return e?.type === 'event_msg' && e.payload?.type === 'turn_aborted' } catch { return false } })
}

/** Whether a Codex process belongs to a Claude Code session: a Codex hook payload whose environment carries
 *  CLAUDE_CODE_SESSION_ID, as `codex app-server` does when codex:codex-rescue starts it from Claude Code's shell. Its
 *  hooks stand down, since the herdr pane, the project and the record are the Claude session's, and a gate it launches
 *  joins that session, as shellSessionId has it (N1, N3). */
export const codexUnderClaude = (env, host) => host === 'codex' && Boolean(env?.CLAUDE_CODE_SESSION_ID)
export const UNDER_CLAUDE_WHY = 'a Codex process under a Claude Code session (CLAUDE_CODE_SESSION_ID set), whose own hooks own its pane and record'

/**
 * The state of a rollout's last turn: a turn starts at task_started or at a user message the user typed, and ends at
 * task_complete (its error and last_agent_message kept) or turn_aborted. Background work is not read from here: a
 * rollout shows a background terminal only in text the model chose to print, which can read "running" forever (probe
 * B5 run 1) or show nothing of a loop that runs on (probe P-PROC's tty turn) (E10H-R3-B4); codexBackground reads the
 * process tree instead.
 */
export function codexTurnState(text) {
  let ended = false, error = null, lastMessage = null
  for (const l of String(text ?? '').split('\n')) {
    if (!l.trim()) continue
    let e
    try { e = JSON.parse(l) } catch { continue }
    const p = e?.payload
    if (!p || typeof p !== 'object') continue
    const started = (e.type === 'event_msg' && p.type === 'task_started') || codexEntry(e).some((x) => x.type === 'user' && !x.isMeta)
    if (started) { ended = false; error = null; lastMessage = null }
    if (e.type === 'event_msg' && (p.type === 'task_complete' || p.type === 'turn_aborted')) {
      ended = true
      lastMessage = typeof p.last_agent_message === 'string' ? p.last_agent_message : null
      error = p.error ? String(p.error.codex_error_info || p.error.message || 'unknown') : null
    }
  }
  return { ended, error, lastMessage }
}

/** The Codex process a hook runs under (E10H-R3-B4): in a processListing, the nearest ancestor of `pid` whose argv0's
 *  last path segment is `codex`, the native binary that runs every hook as its child (probe P-PROC, R3 repair notes:
 *  hook > codex > the npm launcher `node .../bin/codex`). Never the launcher (argv0 `node`), and never the sandbox's
 *  own process (argv0 `codex-linux-sandbox`). `{ pid, start }`, or null when no ancestor is one. */
export function codexAncestor(listing, pid) {
  const byPid = new Map((listing?.procs || []).map((p) => [p.pid, p]))
  const seen = new Set()
  for (let p = byPid.get(byPid.get(pid)?.ppid); p && !seen.has(p.pid); p = byPid.get(p.ppid)) {
    seen.add(p.pid)
    if (String(p.argv0 || '').split('/').at(-1) === 'codex') return { pid: p.pid, start: p.start ?? null }
  }
  return null
}

/**
 * Whether the session's background work is live (E8-D7's background_tasks on Codex, E10H-R3-B4, R3-B1, R3-B2), from
 * a processListing and the session's Codex process (codexAncestor's). The work is every live (not zombie) descendant
 * of that process whose environment carries CODEX_SESSION_ID: Codex sets it on every command it runs, and on the
 * sandbox's own processes for one, and never on a hook, on codex-code-mode-host or on anything else it keeps for the
 * whole session (probe P-PROC, both postures). A process that left the tree (a detached daemon) is no background
 * terminal of Codex's, and is not counted. `{ running, unknown, pids }`: `unknown` names why it cannot tell (no
 * listing, no Codex process, that process gone or its pid reused, a descendant whose environment cannot be read), and
 * then `running` is true, the direction E8-D7 takes. `own` is `{ inherited, session }`: the CODEX_SESSION_ID the
 * calling hook inherited, and the session's id. A Codex started with the variable already set passes it to its hooks
 * and helpers unchanged, and only the commands it runs get the session's own, so a value that differs from the
 * session's is no command's and counts as none (Standards R4-N2).
 */
export function codexBackground(listing, codex, own = {}) {
  const unknown = (why) => ({ running: true, unknown: why, pids: [] })
  if (!listing?.procs) return unknown(listing?.error || 'no process listing')
  if (!codex) return unknown('no Codex process above the hook')
  const kids = new Map()
  let root = null
  for (const p of listing.procs) {
    if (p.pid === codex.pid) root = p
    if (!kids.has(p.ppid)) kids.set(p.ppid, [])
    kids.get(p.ppid).push(p)
  }
  if (!root || (codex.start != null && root.start != null && root.start !== codex.start)) return unknown('the Codex process is gone')
  const live = []
  for (let queue = [...(kids.get(root.pid) || [])], seen = new Set([root.pid]); queue.length;) {
    const p = queue.shift()
    if (seen.has(p.pid)) continue
    seen.add(p.pid)
    if (p.state !== 'Z') live.push(p)
    queue.push(...(kids.get(p.pid) || []))
  }
  const foreign = own.inherited && own.inherited !== own.session ? own.inherited : null
  const work = live.filter((p) => p.session && p.session !== foreign)
  if (work.length) return { running: true, unknown: null, pids: work.map((p) => p.pid) }
  const blind = live.find((p) => p.session === null || p.session === undefined)
  return blind ? unknown(`the environment of process ${blind.pid} could not be read`) : { running: false, unknown: null, pids: [] }
}

/**
 * The observations Codex's hooks do not carry (seam S5), from the session's rollout, herdr's agent_status for its pane
 * (null when there is no pane, or none may be read) and `procs`, `{ listing, codex, inherited, session }` for
 * codexBackground (absent, it is unknown): `backgroundRunning`, the session's background work live or unknown (E8-D7's background_tasks), with
 * `backgroundUnknown` naming why it is unknown, else null; `apiError`, the error a task_complete carries after the
 * last user turn, as a 5xx ends a turn with no Stop (probe B6, E8-D18's StopFailure), else null; `idle`, the turn
 * ended with no error and no background work, its last assistant message not the ready line, and herdr reporting the
 * pane ready for input where it was read (E8-D18's idle_prompt).
 */
export function codexObservations(rolloutText, herdrStatus, procs) {
  const t = codexTurnState(rolloutText)
  const bg = codexBackground(procs?.listing, procs?.codex, procs)
  const apiError = t.ended && t.error ? t.error : null
  const ready = herdrStatus === null || herdrStatus === undefined || READY_STATUSES.includes(herdrStatus)
  return { backgroundRunning: bg.running, backgroundUnknown: bg.unknown, apiError, idle: t.ended && !apiError && !bg.running && !endsReady(t.lastMessage) && ready }
}

/** The watcher's turn, from the rollout text written since it started (at its UserPromptSubmit): `ended` once a
 *  task_complete or turn_aborted is there, and `newTurn` once a task_started follows that end. */
export function watchedTurn(text) {
  let ended = false, newTurn = false
  for (const l of String(text ?? '').split('\n')) {
    let e
    try { e = JSON.parse(l) } catch { continue }
    if (e?.type !== 'event_msg') continue
    if (!ended && (e.payload?.type === 'task_complete' || e.payload?.type === 'turn_aborted')) ended = true
    else if (ended && e.payload?.type === 'task_started') newTurn = true
  }
  return { ended, newTurn }
}

/** The watcher's timings in ms: poll, how long a turn end stays idle before the idle pause (Claude Code raises
 *  idle_prompt after about 60 s), the longest it watches one turn, and how long an unfinished turn's rollout may go
 *  without growing before the turn reads stalled (E10-R29). A turn whose provider stops answering never ends and
 *  writes nothing more (Codex retries "waiting for network"). A healthy turn also goes quiet: a wait on seats writes
 *  nothing until its timeout, which Codex sessions have set to 600 s, and a long answer or a compaction has run past
 *  5 minutes with no write. The stall time sits above all of those. */
export const WATCH_TIMES = { poll: 2000, idle: 60000, max: 12 * 3600 * 1000, stall: 15 * 60 * 1000 }

/**
 * The Codex watcher's next action (E10 table rows for idle_prompt, StopFailure and background_tasks): Codex fires no
 * hook for a turn ended by an API error, for a session left idle, or for a background terminal's exit (probes B5, B6),
 * so a detached watcher started at each UserPromptSubmit reads the rollout and herdr and hands the auto-cycle hook the
 * event Claude Code would have fired. `o.turn` is watchedTurn's, `o.obs` codexObservations', `o.held` whether this
 * turn's Stop decided to wait for live work, as that Stop itself persisted it (the Stop runs before Codex writes the
 * task_complete, so what the rollout shows at the turn's end is not what the Stop read: E10H-R2-B2), `o.liveWork`
 * liveWork's reason or null, `o.session` the watched session and `o.paneSession` the session herdr names in the pane
 * (null when unread), `o.ready` whether the turn's last message ends with the ready line, `o.idleFor` ms the
 * observation has read idle, `o.unknownFor` ms it has read the background work unknown, `o.stalledFor` ms the
 * rollout has not grown while the turn is unfinished, `o.age` ms watched. A turn
 * ended on the ready line with no terminal running and no Stop held leaves nothing to watch: its Stop decided, and an
 * idle pause never follows the ready line (E8-D18). A held Stop whose background work cannot be read stays held, E8-D7's
 * direction, but never silently: past the idle grace the watcher hands on the unknown (E10H-R3-B4).
 * Acts: `exit`, `wait`, `stopFailure` (an API error ended the turn), `stall` (the turn stalled: handed on as a
 * StopFailure whose `error` names the stall, E10-R29), `stop` (the work that held the Stop back is gone:
 * the background work finished and no seat or gate is live, so the Stop is decided again), `idle` and `unknown`.
 */
export function watchStep(o) {
  const t = o.times || WATCH_TIMES
  if (!o.active) return { act: 'exit', reason: 'auto-cycle is not active' }
  if (o.turn.newTurn) return { act: 'exit', reason: 'a new turn started, and its own watcher follows it' }
  if (o.paneSession && o.paneSession !== o.session) return { act: 'exit', reason: 'herdr names another session in the pane' }
  if (o.age >= t.max) return { act: 'exit', reason: 'the turn was watched for the longest time allowed' }
  if (!o.turn.ended) {
    return o.stalledFor >= t.stall
      ? { act: 'stall', error: `turn stalled, no rollout write for ${Math.round(t.stall / 1000)} s with the turn unfinished`, reason: 'the turn is unfinished and its rollout has not grown for the stall time' }
      : { act: 'wait', reason: 'the turn is running' }
  }
  if (o.obs.apiError) return { act: 'stopFailure', reason: `the turn ended with an API error (${o.obs.apiError})` }
  if (o.held && !o.liveWork && o.obs.backgroundUnknown) {
    return o.unknownFor >= t.idle ? { act: 'unknown', reason: `the background work could not be read (${o.obs.backgroundUnknown})` } : { act: 'wait', reason: 'the background work could not be read, inside the grace' }
  }
  if (o.held) return o.obs.backgroundRunning || o.liveWork ? { act: 'wait', reason: 'the Stop is held for live work' } : { act: 'stop', reason: 'the work that held the Stop back is gone' }
  if (o.ready && !o.obs.backgroundRunning) return { act: 'exit', reason: 'the turn ended on the ready line, so the Stop hook and the typer take it from here' }
  if (o.obs.idle && o.idleFor >= t.idle) return { act: 'idle', reason: 'the session has been idle, waiting for the user' }
  return { act: 'wait', reason: o.obs.idle ? 'idle, inside the grace' : 'nothing to report' }
}
