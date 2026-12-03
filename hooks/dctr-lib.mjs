import { RESUME_MARK } from './dctr-promptgate.mjs'
import { readUsage } from './dctr-usage.mjs'
import { READY_STATUSES } from './dctr-pauses.mjs'
import { entryText, transcriptEntries, userTyped } from './dctr-typerstep.mjs'
import { codexTurnState, composerIdle, composerLine, hostOf, watchedTurn } from './dctr-codexhost.mjs'

// Shared decisions for doctrine's hooks: the herdr seat visibility (issue #17), the restore hook's kickoff chain
// (E8-D1) and the context gauge (E8-D4, E8-D10, E8-D11).
//
// Everything here is a pure function of a hook payload plus observed state. No herdr, no clock, and no
// filesystem outside the functions named here. That is what lets `dctr-seat.selftest.mjs` cover the whole of it with
// fixtures on a machine that has neither herdr nor a codex plugin, which is what CI is. The functions that read the
// filesystem are runRoot, which looks for `.git` and reads the project file because callers must reach it with no
// arguments (E15-D94), and the write guard's presentStrict, guardSpell, ignoresCase, guardReal, guardRun and
// guardContext, which test presence, walk a path's links, spell it through realpath, read the volume's case, decide the
// folder a refusal is logged in (through runRoot, lstat, realpath, ignoresCase and followLinks) and read the run, its
// checkout and the kickoff chain. None of them starts a process.
//
// The I/O lives in `dctr-seat.mjs` (the seat marker hook), `dctr-gate.mjs`
// (the long-check launcher) and `dctr-state.mjs` (the markers, lock, log and herdr call they share).

// ---------------------------------------------------------------- the doctor (E10 S12, E10-R33)
//
// dctr-doctor.mjs drives the installed Codex and Claude Code in scratch homes under its own herdr server and records
// what it saw; doctorVerdict reads that record, signal by signal, against the facts the hooks depend on. The drive,
// per host: launch in a herdr pane, type DOCTOR_MARKED in the startup session (the gate must block it), type
// DOCTOR_PLAIN (one turn), /clear, type a draft and erase it (Codex), type DOCTOR_MARKED again (the gate must pass
// it: one turn), quit. `obs` is { host, launched, log, blocked, passed, transcript, composer, pane, hookLogs }:
// `log` the probe logger's lines in order, each a hook payload's event, the fields below, its keys and `restored`,
// the session this pane's restore file named when the hook ran; `blocked` and `passed` the pane's gated marker after
// each marked line; `transcript` the plain turn's transcript path and text read at its Stop; `composer` the pane text
// read first after the /clear (`afterClear`: the first read with no composer line where the TUI showed one, else the
// first read), a few seconds after it (`cleared`) and with the draft (Codex); `pane` herdr's agent_status and
// agent_session after the last turn; `hookLogs` every doctrine hook.log of the run.

/** The line the doctor types for a plain turn, and the marked line the gate decides on. */
export const DOCTOR_PLAIN = 'Reply with the single word ok. Use no tools.'
export const DOCTOR_MARKED = `${DOCTOR_PLAIN} ${RESUME_MARK}`
/** The draft the doctor types into the Codex composer after /clear and erases unsent. */
export const DOCTOR_DRAFT = 'doctor draft, never sent'

/** Each signal's stable code and what holds when it is ok. codexOnly: read on Codex only. */
export const DOCTOR_SIGNALS = {
  L1: { what: 'the host launches in a herdr pane and reaches its prompt' },
  E1: { what: 'SessionStart fires for the startup and the /clear session, with session_id, transcript_path, source and cwd' },
  E2: { what: 'UserPromptSubmit fires with session_id, transcript_path, cwd and the prompt raw as typed (on Codex also turn_id)' },
  E3: { what: 'Stop fires after a turn with session_id, transcript_path, cwd, stop_hook_active and the reply as last_assistant_message (on Codex also turn_id)' },
  E4: { what: 'SessionEnd fires with session_id when the session quits' },
  T1: { what: 'the doctrine hook entries run (on Codex: are trusted): restore, prompt gate, and the cycle hook on UserPromptSubmit and Stop' },
  O1: { what: 'on a fresh chat, SessionStart(clear) has written the restore file before UserPromptSubmit runs' },
  G1: { what: 'the gate blocks a marked line in the old session: no turn follows it' },
  G2: { what: 'the gate passes a marked line in the session /clear started: a turn follows it' },
  R1: { what: 'hostOf reads the host from the transcript path' },
  R2: { what: 'transcriptEntries reads the typed prompt and the reply from the transcript, each with its text' },
  R3: { what: 'readUsage reads a used-token count from the transcript, from every field it sums, with the entry id (and on Codex the window)' },
  R4: { what: 'codexTurnState and the watcher\'s watchedTurn read the turn\'s start, its end and its last message from the rollout', codexOnly: true },
  C1: { what: 'composerIdle reads the composer after /clear as empty', codexOnly: true },
  C2: { what: 'composerIdle reads a composer showing the typed draft as not empty', codexOnly: true },
  C3: { what: 'composerIdle reads a pane with no composer line, read right after /clear, as absent, never as a draft; unobserved when that read already shows the composer', codexOnly: true },
  H1: { what: 'herdr reports the pane ready (agent_status idle or done) after the turn' },
  H2: { what: 'herdr reports the session /clear started as the pane\'s agent_session' },
}

/** The doctrine hook entries the drive fires, each with the mark it leaves (T1). */
const DOCTOR_RUNS = [
  ['SessionStart dctr-restore.mjs', (o) => /SessionStart restore injected/.test(o.hookLogs ?? '')],
  ['UserPromptSubmit dctr-promptgate.mjs', (o, s0) => Boolean(s0) && o.blocked?.gated?.session_id === s0],
  ['UserPromptSubmit dctr-cycle.mjs', (o) => / UserPromptSubmit auto-cycle /.test(o.hookLogs ?? '')],
  ['Stop dctr-cycle.mjs', (o) => / Stop auto-cycle /.test(o.hookLogs ?? '')],
]

/** The verdict over one host's observations: a row { code, ok, what, why } per signal the host is read for. Every
 *  field a row reads drifts that row when it is missing or wrong, and a malformed observation never makes the
 *  verdict throw. */
export function doctorVerdict(obs) {
  const o = obs || {}, host = o.host === 'claude' ? 'claude' : 'codex'
  const log = Array.isArray(o.log) ? o.log.filter((e) => e && typeof e === 'object') : []
  const marked = (e) => typeof e.prompt === 'string' && e.prompt.includes(RESUME_MARK)
  const missing = (e, keys) => keys.filter((k) => e?.[k] === null || e?.[k] === undefined)
  const ss = (source) => log.find((e) => e.event === 'SessionStart' && e.source === source)
  const start = ss('startup'), clr = ss('clear'), s0 = start?.session_id, s1 = clr?.session_id
  const at = (e) => log.indexOf(e)
  const ups = (session, isMarked) => log.find((e) => e.event === 'UserPromptSubmit' && e.session_id === session && marked(e) === isMarked)
  const upsBlock = s0 && ups(s0, true), upsPlain = s0 && ups(s0, false), upsPass = s1 && ups(s1, true)
  const stopAfter = (u, session, before = Infinity) => u && log.find((e, i) => e.event === 'Stop' && e.session_id === session && i > at(u) && i < before)
  const plainStop = stopAfter(upsPlain, s0)
  const rows = []
  const stopped = o.launched !== true || o.stuck ? ' (the drive stopped, see L1)' : ''
  const row = (code, ok, why) => {
    if (host === 'codex' || !DOCTOR_SIGNALS[code].codexOnly) rows.push({ code, ok: ok === null ? null : Boolean(ok), what: DOCTOR_SIGNALS[code].what, why: ok ? '' : code === 'L1' ? why : why + stopped })
  }
  const lacks = (name, e, keys) => (e ? `${name} lacks ${missing(e, keys).join(', ')}` : `no ${name} seen`)
  const keysOk = (e, keys) => Boolean(e) && missing(e, keys).length === 0

  const shown = (s) => String(s?.screen ?? '').split('\n').map((l) => l.trim()).filter(Boolean).slice(-14).join(' / ') || 'nothing read'
  row('L1', o.launched === true && !o.stuck && !o.covered, o.launched !== true || o.stuck
    ? `${o.launched === true ? 'the composer did not come back empty' : 'the host did not reach its prompt'} before ${JSON.stringify(o.stuck?.before ?? 'the first line')}, so nothing after it was observed; the pane showed: ${shown(o.stuck)}`
    : `a screen covered the composer before ${JSON.stringify(o.covered?.before)} and was dismissed with esc: ${shown(o.covered)}`)
  const ssKeys = ['session_id', 'transcript_path', 'source', 'cwd']
  row('E1', keysOk(start, ssKeys) && keysOk(clr, ssKeys) && s0 !== s1,
    !start || !clr ? `no SessionStart with source ${!start ? 'startup' : 'clear'} seen` : s0 === s1 ? 'the /clear session has the startup session\'s id'
      : lacks(keysOk(start, ssKeys) ? 'SessionStart(clear)' : 'SessionStart(startup)', keysOk(start, ssKeys) ? clr : start, ssKeys))
  // The turn id the watcher matches a held Stop by, read from UserPromptSubmit and Stop on Codex only.
  const turnKey = host === 'codex' ? ['turn_id'] : []
  const upsKeys = ['session_id', 'transcript_path', 'cwd', 'prompt', ...turnKey]
  row('E2', keysOk(upsPlain, upsKeys) && upsPlain.prompt === DOCTOR_PLAIN,
    !upsPlain ? 'no UserPromptSubmit for the plain line seen' : upsPlain.prompt !== DOCTOR_PLAIN ? `the prompt arrived as ${JSON.stringify(String(upsPlain.prompt).slice(0, 80))}, not as typed` : lacks('UserPromptSubmit', upsPlain, upsKeys))
  // The cycle hook reads the reply's last line from last_assistant_message (endsReady), so an empty one drifts.
  const stopKeys = ['session_id', 'transcript_path', 'cwd', 'stop_hook_active', ...turnKey]
  const replyOk = typeof plainStop?.last_assistant_message === 'string' && plainStop.last_assistant_message.trim() !== ''
  row('E3', keysOk(plainStop, stopKeys) && typeof plainStop.stop_hook_active === 'boolean' && replyOk,
    !plainStop ? 'no Stop after the plain turn seen' : !keysOk(plainStop, stopKeys) ? lacks('Stop', plainStop, stopKeys)
      : !replyOk ? 'the Stop carries no last_assistant_message with the reply\'s text' : 'the Stop\'s stop_hook_active is not a boolean')
  row('E4', Boolean(s1) && log.some((e) => e.event === 'SessionEnd' && e.session_id === s1), 'no SessionEnd naming the session that quit seen')
  const notRun = DOCTOR_RUNS.filter(([, ran]) => !ran(o, s0)).map(([name]) => name)
  row('T1', notRun.length === 0, `no sign that ${notRun.join(', ')} ran${host === 'codex' ? '; is its trust line in config.toml current?' : ''}`)
  row('O1', Boolean(upsPass) && at(clr) < at(upsPass) && upsPass.restored === s1,
    !upsPass ? 'no UserPromptSubmit for the marked line after /clear seen' : `at UserPromptSubmit the restore file named ${upsPass.restored ?? 'no session'}, not ${s1}`)
  const blockTurn = stopAfter(upsBlock, s0, upsPlain ? at(upsPlain) : Infinity)
  row('G1', Boolean(upsBlock) && !blockTurn,
    !upsBlock ? 'no UserPromptSubmit for the marked line in the startup session seen' : 'the marked line ran a turn (a Stop followed it)')
  row('G2', Boolean(s1) && Boolean(stopAfter(upsPass, s1)),
    s1 && o.passed?.gated?.session_id === s1 ? 'the gate blocked the marked line in the session /clear started' : 'no turn (Stop) followed the marked line after /clear')
  const t = o.transcript || {}, text = typeof t.text === 'string' ? t.text : null
  row('R1', hostOf({ transcript_path: t.path }) === host, `hostOf reads ${hostOf({ transcript_path: t.path })} from ${t.path}`)
  const read = text === null ? null : transcriptEntries(text, host)
  const typed = Boolean(read) && read.entries.some((e) => userTyped(e) && entryText(e).includes(DOCTOR_PLAIN))
  const replied = Boolean(read) && read.entries.some((e) => e?.type === 'assistant' && entryText(e).trim() !== '')
  row('R2', typed && replied, !read ? 'the transcript was not read or did not parse'
    : !typed ? 'no typed user entry holding the plain line among its entries' : 'no assistant entry whose text is not empty among its entries')
  const usage = readUsage(text, null, host)
  row('R3', Number.isFinite(usage.used) && usage.used > 0 && typeof usage.uuid === 'string' && usageFieldsOk(text, usage, host),
    usage.unknown ? `readUsage: ${usage.unknown}` : `the usage entry lacks a field readUsage reads (${host === 'codex' ? 'model_context_window' : 'uuid, input_tokens, cache_creation_input_tokens or cache_read_input_tokens'})`)
  // The rollout read twice over is a turn that ended followed by one that started: the order the watcher reads.
  const turn = text === null ? null : codexTurnState(text), watched = text === null ? null : watchedTurn(`${text}\n${text}`)
  row('R4', Boolean(turn?.ended) && typeof turn.lastMessage === 'string' && watched.ended && watched.newTurn,
    !turn ? 'the rollout was not read' : !turn.ended ? 'no ended turn in the rollout' : typeof turn.lastMessage !== 'string' ? 'the ended turn carries no last_agent_message' : 'no task_started the watcher reads as a new turn')
  row('C1', composerIdle(o.composer?.cleared) === true, 'the composer after /clear did not read empty')
  row('C2', composerIdle(o.composer?.draft) === false && composerLine(o.composer?.draft) === DOCTOR_DRAFT,
    composerLine(o.composer?.draft) === null ? 'no composer line on the screen with the draft' : `the composer read ${JSON.stringify(composerLine(o.composer?.draft))}, not the draft`)
  const ac = o.composer?.afterClear
  // A first read that already shows the composer leaves the absent path unrun: unobserved (null), never a pass.
  row('C3', typeof ac === 'string' && composerLine(ac) !== null ? null : composerIdle(ac) === 'absent',
    typeof ac !== 'string' ? 'no pane read was taken right after /clear' : composerLine(ac) !== null ? 'every read right after /clear already showed the composer, so no pane without one was read' : `a pane with no composer line read ${JSON.stringify(composerIdle(ac))}, not absent`)
  row('H1', READY_STATUSES.includes(o.pane?.agent_status), `herdr agent_status is ${o.pane?.agent_status ?? 'unread'}`)
  row('H2', Boolean(s1) && o.pane?.agent_session === s1, `herdr agent_session is ${o.pane?.agent_session ?? 'unread'}, not ${s1 ?? 'the /clear session'}`)
  return rows
}

/** Whether the usage entry readUsage chose carries every field it reads: on Claude Code the entry's uuid and the three
 *  token counts it sums (one renamed still leaves a total above zero), on Codex the window beside the input count. */
function usageFieldsOk(text, usage, host) {
  if (host === 'codex') return Number.isFinite(usage.window)
  for (const l of String(text).split('\n')) {
    let e
    try { e = JSON.parse(l) } catch { continue }
    if (e?.uuid === usage.uuid && e.type === 'assistant') return ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'].every((k) => Number.isFinite(e.message?.usage?.[k]))
  }
  return false
}

/** 0 when no signal drifts, an unobserved one (ok null) included, 1 on any drift (2, cannot run, is the driver's). */
export const doctorExit = (rows) => (rows.every((r) => r.ok !== false) ? 0 : 1)

/** The hook areas the drive never exercises, which a green run says nothing about. */
export const DOCTOR_UNEXERCISED = [
  'the context gauge (PostToolBatch, and PostToolUse on Codex)',
  'the seat hooks (SubagentStart, SubagentStop, and the SessionEnd sweep of seat markers)',
  'PermissionRequest',
  'Notification (permission_prompt, idle_prompt) and StopFailure',
  'a running background terminal holding a Stop',
  'a turn ended by Esc (turn_aborted) or by an API error (task_complete\'s error)',
]

/** What the doctor prints for `results`, { host: doctorVerdict rows }: each host's rows, the areas the drive does not
 *  exercise, and the verdict, which names the drifted signals or says every signal it reads holds, and names any
 *  signal the run could not observe. */
export function doctorSummary(results) {
  const out = [], drift = [], unobserved = []
  for (const [host, rows] of Object.entries(results)) {
    out.push(host)
    for (const r of rows) {
      out.push(`  ${r.ok === null ? 'unobs' : r.ok ? 'ok   ' : 'DRIFT'}  ${r.code}  ${r.what}${r.ok ? '' : `: ${r.why}`}`)
      if (r.ok === false) drift.push(`${host} ${r.code}`)
      if (r.ok === null) unobserved.push(`${host} ${r.code}`)
    }
  }
  out.push('dctr-doctor: this run does not exercise:', ...DOCTOR_UNEXERCISED.map((a) => `  - ${a}`))
  const notSeen = unobserved.length ? `; not observed: ${unobserved.join(', ')}` : ''
  out.push((drift.length ? `dctr-doctor: drift in ${drift.join(', ')}` : 'dctr-doctor: every signal it reads holds (not the areas above)') + notSeen)
  return out.join('\n')
}

// Account identifiers a capture can carry: a key naming an e-mail, an account, a user or an organization id,
// any e-mail address, and a connector's tool name (the session's connected MCP servers).
const PRIVATE_KEY = /email|account_?(id|uuid)|organization_?(id|uuid)|user_?id|org_?id/i
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g
const MCP_TOOL = /\bmcp__[A-Za-z0-9_-]+/g
const REDACTED = '[redacted]'

/** The doctor's observations with every account identifier replaced by `[redacted]`: a private key's value, an
 *  e-mail address and a connector tool name anywhere, and every field of an entry whose type names mcp. A string of
 *  JSON lines (a transcript) is redacted line by line, and a line that does not parse as a string. */
export function doctorRedact(obs) {
  const scrub = (s) => s.replace(EMAIL, REDACTED).replace(MCP_TOOL, REDACTED)
  const text = (s) => (!/^\s*\{/m.test(s) ? scrub(s) : s.split('\n').map((l) => {
    let e
    try { e = JSON.parse(l) } catch { return scrub(l) }
    return e && typeof e === 'object' ? JSON.stringify(walk(e)) : scrub(l)
  }).join('\n'))
  const walk = (v) => {
    if (typeof v === 'string') return text(v)
    if (Array.isArray(v)) return v.map(walk)
    if (!v || typeof v !== 'object') return v
    const mcp = typeof v.type === 'string' && /mcp/i.test(v.type)
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x !== null && (PRIVATE_KEY.test(k) || (mcp && k !== 'type')) ? REDACTED : walk(x)]))
  }
  return walk(obs)
}

/** The account identifiers in a file's text, one line each: an e-mail address, a connector tool name, or a private
 *  key holding a string other than `[redacted]`, quoted or JSON-escaped. Empty when it carries none. */
export function privateFindings(text) {
  const t = String(text ?? ''), out = []
  for (const m of t.matchAll(EMAIL)) out.push(`e-mail ${m[0]}`)
  for (const m of t.matchAll(MCP_TOOL)) out.push(`connector tool ${m[0]}`)
  for (const m of t.matchAll(/\\?"([A-Za-z_]+)\\?"\s*:\s*\\?"(?!\[redacted\])([^"\\]*)/g)) if (PRIVATE_KEY.test(m[1])) out.push(`${m[1]} ${m[2]}`)
  return out
}

export { AGENT_NAME_RE, CODEX_ROLE, GATE_ROLE, ID_RE, MAX_SEAT_INDEX, PREFIX, SEAT_HISTFILE, SELF_PANE, SIDE_CAP, SIDE_RATIO, agentName, codexJobMatch, codexTerminal, cwdArgs, errorLabel, exitLine, gateRunCommand, herdrPane, isSeatEvent, isSideSeat, metadataTokenArgs, movedGateName, movedGateVerdict, nextIndex, notSeatReason, paneToken, parseHerdr, placeSkipReason, seatEnvArgs, seatPlacement, shq, skipReason, slug, splitPaneArgs, splitTarget, staleSideSeats, stopAction, sweepAction, tabCreateArgs, tabLabel, termHost, transcriptPath } from './dctr-naming.mjs'
export { ELAPSED_MS, TOKEN_TTL_MS, anchorCount, anchorVerdict, baselineReport, elapsedLabel, failLines, mapPool, poolShortfall, progressLine, shardOf, suiteOutcome } from './dctr-pool.mjs'
export { RESTORE_MAX, followKickoff, handoffHeader, kickoffHandoff, resolveRecordPath, restoreContext, restoreSkip, restoreState } from './dctr-kickoff.mjs'
export { GAUGE_MAX, HANDOFF_COST_TOKENS, capacityDecision, firstUsage, firstUsedOf, gaugeContext, gaugeSkip, gaugeStep, ownLatch, readUsage, resolveTier } from './dctr-usage.mjs'
export { AUTOCYCLE_SOURCE, AUTOCYCLE_TTL_MS, EVENT_PAUSES, LAUNCH_MESSAGE, PAUSES, R17_WHY, READY_LINE, READY_STATUSES, RESUME_ARGS, RESUME_COMMAND, RESUME_LINE, STOP_FILE, TOKEN_REASON_MAX, autoCycleActive, autocycleToken, autocycleTokenArgs, backgroundLive, claimKey, cycleDecision, cycleProgress, endsReady, inFlightIds, lastOnOffEntry, latestAutoCycle, nonEmpty, notifyDecision, onToken, ownPauses, pauseAction, pauseActionAt, pauseCode, pauseMessage, pauseReason, pauseResolved, pauseStands, pauseToastArgs, pausedAfterWarned, pausedLine, pausedSinceClaim, pausedToken, pausingStates, promptGate, repoOf, samePause, seatLive, sessionWarned, standingPauses, stopFileRepo, treeExcludes, unknownBackgroundReason, unresolvedPausesAfter } from './dctr-pauses.mjs'
export { LANE_LINE, laneLogPathRefusal, laneOf, laneRoles, launchCommand, launchFlags, limitKind, limitLine, parseLimits, parseWakeLines, resetTime, runRole, runRoot } from './dctr-run.mjs'
export { GUARD_NAMES, GUARD_TOOLS, guardAllowed, guardContext, guardReal, guardRun } from './dctr-writeguard.mjs'
export { TYPER_TIMES, entryText, transcriptEntries, typedAfter, typerStep, userTyped } from './dctr-typerstep.mjs'
export { CODEX_RESUME_LINE, UNDER_CLAUDE_WHY, WATCH_TIMES, clearSweepSkip, clearSweepTargets, codexAborted, codexAncestor, codexBackground, codexObservations, codexShell, codexUnderClaude, composerIdle, composerLine, gateWaits, hostOf, seatTranscriptPath, shellSessionId, watchStep, watchedTurn } from './dctr-codexhost.mjs'
export { CODEX_HOOKS, codexInstallPlan, hookEventLabel, tomlLines, trustedHash } from './dctr-codexinstall.mjs'
export { followLinks, gatePaths, lexShell, roundGuardDecision, roundGuardReason, roundGuardTarget, runsToken } from './dctr-shell.mjs'
