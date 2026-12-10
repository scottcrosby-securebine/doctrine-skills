// Seat, pane and herdr naming, placement and the launchers' argument lists.
// Moved out of dctr-lib.mjs by e20-split; e20-table deleted that file.
import os from 'node:os'

/** Prefix that marks everything doctrine owns. Scott's term; do not paraphrase it. */
export const PREFIX = 'dctr'

/** herdr requires `[a-z][a-z0-9_-]{0,31}`, unique among live agents. Anything else is rejected. */
export const AGENT_NAME_RE = /^[a-z][a-z0-9_-]{0,31}$/
/** doctrine-project's ID and phase-name pattern: short enough to publish as a sidebar token unchanged. */
export const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/

/** `Explore` -> `explore`, `general-purpose` -> `general-purpose`. Empty input becomes `seat`. */
export const slug = (role) =>
  (String(role || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'seat')

/**
 * `dctr-explore-1`. Truncates the role rather than the counter, because a colliding counter would
 * break uniqueness while a shortened role only reads worse.
 */
export function agentName(role, n) {
  const tail = `-${n}`
  const room = 32 - PREFIX.length - 1 - tail.length
  return `${PREFIX}-${slug(role).slice(0, Math.max(1, room))}${tail}`
}

/** `dctr · explore · 1`. Tabs are not name-constrained, so this one stays readable. */
export const tabLabel = (role, n) => `${PREFIX} · ${slug(role)} · ${n}`

/**
 * Where a subagent's own transcript lives, derived from the parent's.
 * Verified 2026-08-30: the value derived at SubagentStart matched SubagentStop's authoritative
 * `agent_transcript_path` exactly. Prefer the authoritative field wherever the payload carries it.
 */
export function transcriptPath(parentTranscript, agentId) {
  if (!parentTranscript || !agentId) return null
  const base = parentTranscript.replace(/\.jsonl$/, '')
  return `${base}/subagents/agent-${agentId}.jsonl`
}

/**
 * Whether this payload is a seat event doctrine should act on.
 *
 * `PostToolUse` fires twice per dispatch — once in the parent with `tool_name: "Agent"` and no
 * `agent_id`, once inside the subagent with one. Only the second is a seat. Nothing here subscribes
 * to PostToolUse, but the same test guards every event: no `agent_id` means the parent, not a seat.
 *
 * `agent_type` is required too, and that half fires far more often. Claude Code runs its own
 * forked queries after a turn — a prompt suggestion after most turns, memory extraction every so
 * often — and each one ends with a SubagentStop that carries an `agent_id` and an empty
 * `agent_type` (the emitter falls back to "" when the fork has no type). Read from the 2.1.261
 * bundle on 2026-09-05, after one session logged 62 of these against four real seats. They are
 * not seats, and a hooks.json matcher cannot exclude them: the dispatcher runs every matcher when
 * the match query is empty. So every one of them costs one process spawn that ends here.
 */
export const isSeatEvent = (p) => Boolean(p && p.agent_id && p.agent_type)

/** Why a payload failed `isSeatEvent`, for the stand-down log; null for a seat. */
export const notSeatReason = (p) => {
  if (isSeatEvent(p)) return null
  if (!p || !p.agent_id) return 'not a seat event: no agent_id, so this is the parent'
  return 'not a seat event: agent_type is empty, so this is one of Claude Code\'s own forked queries (prompt suggestion, memory extraction), not a dispatched seat'
}

/**
 * The session's innermost terminal host: 'herdr' (the TUI), 'herdr-core' (hc, behind Herdr.app) or null, from the
 * environment alone. A core first started from a herdr pane hands that pane's HERDR_* variables to every terminal it
 * runs while the TUI server still answers, so HERDR_ENV alone would send a herdr-core session's panes into the TUI.
 * TERM_PROGRAM is written by whichever host started the session last, which is why herdr's own value outranks
 * HC_TERMINAL_ID, and why HERDR_ENV still counts without it (tmux and the like rewrite it).
 */
export function termHost(env) {
  if (env.TERM_PROGRAM === 'herdr' && env.HERDR_ENV === '1') return 'herdr'
  if (env.HC_TERMINAL_ID) return 'herdr-core'
  if (env.HERDR_ENV === '1') return 'herdr'
  return null
}

/** The herdr pane id this session may act on, or null: never the stale one a herdr-core terminal inherited. */
export const herdrPane = (env) => (termHost(env) === 'herdr' && env.HERDR_PANE_ID) || null
/** The id a session's own per-pane files (the restore file, the gated marker) are keyed on (E20-R48): its herdr TUI pane,
 *  or its herdr-core terminal (HC_TERMINAL_ID), else null. */
export const sessionPane = (env) => herdrPane(env) || (termHost(env) === 'herdr-core' && env.HC_TERMINAL_ID) || null

/**
 * Guard for every hook. Returns a reason string when doctrine must stand down, else null.
 * A skip is always a reason, never silence: a watcher that failed and a run that dispatched nothing
 * print the same thing otherwise, and the user waits for a tab that was never coming.
 */
export function skipReason(env) {
  if (termHost(env) === 'herdr-core') return 'running in herdr-core (HC_TERMINAL_ID set, and not a herdr TUI pane: TERM_PROGRAM=herdr with HERDR_ENV=1), where any HERDR_* variables came from the herdr pane that started its core'
  if (env.HERDR_ENV !== '1') return 'not running inside a herdr pane (HERDR_ENV is not 1)'
  if (!env.HERDR_WORKSPACE_ID) return 'no HERDR_WORKSPACE_ID in the environment'
  return null
}

/** skipReason for the paths that run in both hosts (issue #111): the seat hook, which stands down with it outside both,
 *  and the gate and pane launchers, which place panes. herdr-core is a host for them, not a reason to stand down. Everything else keeps skipReason. */
export const placeSkipReason = (env) => (termHost(env) === 'herdr-core' ? null : skipReason(env))

/**
 * The first free counter for a role, given the seats already live. The caller still creates the
 * marker with O_EXCL and retries on collision — doctrine dispatches waves, so two seats of one role
 * can start in the same millisecond and a read-then-write allocation loses one of them.
 */
/** The highest index a seat name can carry. `nextIndex` stops here, and so must any caller that
 *  increments past its answer — one that did not spun past this bound forever. Stated once, and
 *  exported, so the bound and the loops that respect it cannot drift apart. */
export const MAX_SEAT_INDEX = 999

export function nextIndex(role, takenNames) {
  const taken = new Set(takenNames)
  for (let n = 1; n <= MAX_SEAT_INDEX; n++) if (!taken.has(agentName(role, n))) return n
  return null
}

/**
 * A herdr CLI response, or null where it returned nothing.
 *
 * Not every command answers. `pane run` and `pane report-agent` both exit 0 with **empty stdout**,
 * verified on 0.8.2, while `tab create` and `tab list` return JSON. Parsing unconditionally turns a
 * successful call into a thrown SyntaxError, which the hook then reports as herdr refusing the
 * action — it created the tab and stood down before reporting the seat, so the tab existed, the
 * sidebar stayed empty and the marker was left half-written. Nineteen passing fixtures did not see
 * this; the first live run did.
 */
export function parseHerdr(stdout) {
  const text = String(stdout ?? '').trim()
  if (!text) return null
  return JSON.parse(text)
}

/**
 * Shell-quotes one argument for a command string.
 *
 * `herdr pane run` types its argument into the pane's shell, so the string is shell-interpreted.
 * `JSON.stringify` is not sufficient: it produces double quotes, and a double-quoted shell string
 * still expands `$`, backticks and `${...}`. Single quotes suppress all three, and an embedded
 * single quote is closed, escaped and reopened. Both values interpolated into that command are
 * paths the harness supplies — a plugin install directory and a transcript path containing the
 * project directory — so neither is attacker-chosen in the ordinary case and both are outside this
 * code's control.
 */
export const shq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`

/**
 * What to do with a gate's pane or tab once its check has finished, given that pane or tab's own
 * record. THREE answers, not two: `relabel` for a definite focused, `close` for a definite
 * unfocused, and `unknown` for everything else — a lookup that failed, a reply carrying no record,
 * a record with no boolean `focused`.
 *
 * It returns `unknown` rather than collapsing to `close` because the pane a blind close destroys is
 * the focused one the user is watching, and because a pure function cannot see its caller's guard:
 * three separate call sites each believed the caller above it had already separated the unknown
 * case, and two of them had not. What `unknown` MEANS is the caller's to decide and differs by
 * site, which is exactly why this function must not decide it. An unlisted tab is still closed by
 * id where the list itself SUCCEEDED (herdr tab ids are global, and a skipped tab outlives its
 * marker — issue #20), but that is an absence the caller observed, not this function's guess.
 */
export const stopAction = (rec) => {
  if (typeof rec?.focused !== 'boolean') return 'unknown'
  return rec.focused ? 'relabel' : 'close'
}

/**
 * The full argument list for creating a tab beside the session (a gate's, a lane's, the orchestrator's or the lane
 * watcher's). `--workspace` is not optional: without it the
 * tab lands in whatever workspace the *user* has focused, which under several concurrent sessions
 * is usually somebody else's — four seats from two sessions landed in a third session's workspace
 * the first multi-session evening (issue #20). The id is the one `skipReason` already validated.
 */
export const tabCreateArgs = (workspaceId, label, cwd) =>
  ['tab', 'create', '--workspace', workspaceId, '--label', label, '--no-focus', ...seatEnvArgs(), ...cwdArgs(cwd)]

/** The pane shell starts in the herdr server's cwd, not the caller's, and with a fresh environment.
 *  A relative check path handed to the gate launcher therefore ran in one directory on the pane
 *  path and another on the detached path (field audit, 2026-09-07). Every creation call passes the
 *  cwd it was given; a caller that gives none gets the old call. */
export const cwdArgs = (cwd) => (cwd ? ['--cwd', cwd] : [])

/**
 * Every pane the launchers create in the herdr TUI runs an interactive shell, and `pane run` types a command into it
 * (herdr-core passes the command as argv at creation instead), so the TUI shell records that line and writes it to the user's `~/.bash_history` when the pane closes.
 * 1,388 of the 2,000 lines Scott's history held on 2026-09-05 were seat renderers, run in the seat
 * panes cut-list C2 removed, and his own commands had scrolled off the end. The pane shell gets its
 * own HISTFILE instead: the record is kept, and kept out of his. Both creation paths carry it.
 * Bash reads HISTFILE from the environment at start-up; a bashrc that sets it would win.
 */
export const SEAT_HISTFILE = () => `${os.homedir()}/.dctr_history`
export const seatEnvArgs = () => ['--env', `HISTFILE=${SEAT_HISTFILE()}`]

/** How many gate and interactive panes stack beside the session before the rest overflow to tabs. Scott's call,
 *  2026-08-31: six. On a 56-row terminal a full column leaves ~9 rows per pane; the seventh pane
 *  and beyond keep the tab behavior. */
export const SIDE_CAP = 6
/** Width of the side column: the session keeps 60% of the tab. */
export const SIDE_RATIO = 0.4

/**
 * A marker riding in a side pane rather than a tab: a gate's, or a seat's written before cut-list C2. A marker without a
 * tabId is a side seat —
 * no separate mode field, so the two can never disagree. The paneId requirement excludes another
 * seat's reservation ('{}', written with O_EXCL before the record): counting one would be harmless
 * for placement (it overflows to a tab early) but fatal for splitting (no paneId to split).
 */
export const isSideSeat = (s) => Boolean(s && s.paneId && !s.tabId)

/**
 * Where a new gate or interactive pane goes: a side pane while a slot is free and the session's own
 * pane is known, else a tab. No HERDR_PANE_ID means the launcher cannot know what to split beside,
 * and the tab path is the one that needs nothing it does not already have.
 */
export const seatPlacement = (liveSeats, sessionPaneId, cap = SIDE_CAP) =>
  sessionPaneId && liveSeats.filter(isSideSeat).length < cap ? 'pane' : 'tab'

/**
 * Markers naming a side pane (a gate's, or a seat's from before cut-list C2) whose pane the observed layout no longer
 * carries. The marker is advisory and
 * the layout authoritative: a pane closed by hand, or a stop whose cleanup never ran, leaves a
 * marker that still counts toward the cap and — worse — becomes the split target, so the split
 * fails on pane_not_found and every later seat in the session demotes to a tab (QuoteBine,
 * 2026-08-31: two markers from 08:56 sent the 15:25 seat to a tab). With no layout observed
 * nothing is known stale, so nothing is dropped; a tab seat is never judged here because its pane
 * lives in another tab the session-pane layout does not show.
 *
 * A PARTIALLY observed layout is not an observed one. An entry carrying no `pane_id` puts
 * `undefined` in the live set and every real pane then fails the `has`, so a reply with one
 * incomplete entry declares EVERY live side seat stale — and both callers unlink those markers with
 * no existence lookup, so the panes leak and the cap goes wrong. Emptiness was already read as "I
 * could not look"; this reads partiality the same way, which is the same distinction the herdr
 * readers make everywhere else in these files.
 */
export function staleSideSeats(liveSeats, layoutPanes) {
  if (!layoutPanes?.length) return []
  if (!layoutPanes.every((p) => p && typeof p.pane_id === 'string' && p.pane_id)) return []
  const live = new Set(layoutPanes.map((p) => p.pane_id))
  return liveSeats.filter((s) => isSideSeat(s) && !live.has(s.paneId))
}

/** How long a run's sidebar tokens live without a refresh (issue #19). Each per-round record write
 *  republishes them, so a live run never blinks out; a run that dies stops writing and its row
 *  clears itself within the hour instead of sitting stale forever. An hour rather than the ten
 *  minutes the issue's probe used, because a single wave can outlast ten minutes between writes. */
export const TOKEN_TTL_MS = 3600000

/**
 * The report-metadata call that publishes doctrine's round and gate counters as sidebar tokens
 * (issue #19). Invoked by the orchestrator at step 5's per-round record write via dctr-token.mjs,
 * never by a hook: counters move when a gate pass completes, which is not a hook event, so a
 * hook-written token would show round 3 while the run is at round 5 — the stale-display failure
 * #16's D9 rejected. Dark by default: rendering needs `$doctrine` in the sidebar's rows config.
 * `epic`, `phase` and `owed` (doctrine-project) add `$epic`, `$phase` and the `·owed` suffix to the
 * same call; with none given the argv is unchanged. dctr-token.mjs validates the values.
 */
export const metadataTokenArgs = (paneId, round, exitCount, valve, { epic, phase, owed } = {}) =>
  ['pane', 'report-metadata', paneId, '--source', 'custom:doctrine',
    '--token', `doctrine=r${round}·e${exitCount}·v${valve}${owed ? '·owed' : ''}`,
    ...(epic ? ['--token', `epic=${epic}`] : []),
    ...(phase ? ['--token', `phase=${phase}`] : []),
    '--ttl-ms', String(TOKEN_TTL_MS)]

/** Filename-safe token for an id: `w66:p18` -> `w66_p18`, an agent_id passes through unchanged.
 *  The mapping is deterministic, so a file named by it can be found again from the id. Every char outside
 *  `[A-Za-z0-9_-]` becomes `_`, so no traversal or separator survives into the filename. */
export const paneToken = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '_')

/**
 * The split that creates a gate's or interactive session's side pane. The first side pane splits
 * the session's pane right at SIDE_RATIO, founding the column; each later one splits the **tallest**
 * side pane down. Tallest, not newest: stacking under the newest halves the same pane every time
 * and a six-seat column comes out 28/14/7/4/2/1 rows (measured), while splitting the tallest keeps
 * the skew within a factor of two and re-balances by itself when a mid-column pane closes and
 * donates its rows to a neighbour.
 * `layoutPanes` is the observed layout (pane_id + rect); without it the newest side pane stands in.
 * `--no-focus` for the same reason as the tab path: a seat must never steal the user's cursor.
 *
 * The decision is `splitTarget`, shared by both hosts through the host seam (dctr-host.mjs); `splitPaneArgs` is
 * the herdr TUI's argv for it. herdr-core's layout carries no rects, so every height reads 0 there and the reduce
 * keeps the OLDEST side seat as the split target every time. Herdr.app equalizes the heights of a stacked column
 * itself (measured 2026-11-23), so that choice decides only the order, not the sizes.
 */
export function splitTarget(liveSeats, sessionPaneId, layoutPanes) {
  const side = liveSeats.filter(isSideSeat)
  if (!side.length) return { pane: sessionPaneId, direction: 'right' }
  let target = side[side.length - 1]
  if (layoutPanes?.length) {
    const height = new Map(layoutPanes.map((p) => [p.pane_id, p.rect?.height ?? 0]))
    target = side.reduce((a, b) => ((height.get(b.paneId) ?? 0) > (height.get(a.paneId) ?? 0) ? b : a))
  }
  return { pane: target.paneId, direction: 'down' }
}

/** The herdr TUI's argv for one split: right founds the column at SIDE_RATIO, down stacks under the target. */
export const splitPaneArgs = (pane, direction, cwd) => (direction === 'right'
  ? ['pane', 'split', pane, '--direction', 'right', '--ratio', String(SIDE_RATIO), '--no-focus', ...seatEnvArgs(), ...cwdArgs(cwd)]
  : ['pane', 'split', pane, '--direction', 'down', '--no-focus', ...seatEnvArgs(), ...cwdArgs(cwd)])

/** What the stand-down line calls a throw. execFileSync errors carry `spawnargs`; a ReferenceError
 *  or TypeError from this code does not, and calling one "herdr refused an action" sent a reader
 *  to the herdr log for a defect in the hook. */
export const errorLabel = (e) => (e && e.spawnargs ? 'herdr refused an action' : 'hook error')

/** The role the codex plugin's rescue subagent dispatches under. Its SubagentStop fires when the
 *  wrapper returns, about a minute in, while the codex job it started runs on for as long as an
 *  hour; the seat's marker follows the job rather than the wrapper. */
export const CODEX_ROLE = 'codex:codex-rescue'

/**
 * Is a codex job's status terminal? A record that cannot be read is NOT terminal, deliberately:
 * liveWork (dctr-state.mjs) keeps waiting on a job it cannot read rather than read a failed read as
 * finished.
 */
export const codexTerminal = (status) => Boolean(status) && status !== 'running' && status !== 'queued'

/**
 * The codex job a stopping seat started: the newest record for this workspace created at or after
 * `notBefore` (epoch ms), or null. Newest, because the plugin writes an acknowledgement record and
 * then the real one for a single dispatch; by workspace, because every session on the host writes
 * into one state directory; by time, because the directory keeps every job ever run there.
 */
export function codexJobMatch(records, cwd, notBefore) {
  const mine = records.filter((r) => r && r.workspaceRoot === cwd && Date.parse(r.createdAt) >= notBefore)
  if (!mine.length) return null
  return mine.reduce((a, b) => (Date.parse(b.createdAt) > Date.parse(a.createdAt) ? b : a))
}

/** The role a gate the launcher runs is registered under. Its marker sits beside the seat markers under the same
 *  lock, so liveWork reads a running gate as live work and its pane counts against the side-column cap. */
export const GATE_ROLE = 'gate'

/**
 * What SessionEnd does with one of the ending session's markers (E8-R13: the sweep skips running
 * gates). A gate whose `<file>.result` does not exist yet is still running, and closing its pane
 * would kill the check, so its marker MOVES to the unowned gate directory and its pane is left
 * alone. Everything else closes, a finished gate included. The caller reads the file; this decides.
 */
export const sweepAction = (seat, resultExists) => (seat?.detached ? 'leave' : seat?.role === GATE_ROLE && !resultExists ? 'move' : 'close')

/** The name a moved gate marker takes in the unowned directory. Gate names are allocated per session,
 *  so two sessions' `dctr-gate-1.json` moved under their bare names would overwrite each other (F4). */
export const movedGateName = (sessionId, name) => `${sessionId}.${name}.json`

/**
 * Whether a placement drops a moved gate marker, from a SERVER-WIDE lookup of its pane or tab:
 * `'found'`, `'not_found'` or `'failed'`. Only an observed absence drops it. A lookup that failed is
 * "I could not look", and a found pane is a gate still on screen somewhere, which a layout cannot
 * say: the moved marker may belong to a pane in another tab, and a tab gate's root pane is in no
 * layout at all (F3). Never judged from a layout.
 */
export const movedGateVerdict = (answer) => (answer === 'not_found' ? 'drop' : 'keep')

/**
 * The line typed into the gate's pane: this script in `--run` mode, which runs the check, tees its
 * output to `out`, writes the verdict to `<out>.result` (never into `out` itself, Scott's ruling
 * 2026-09-11), then relabels or closes the pane. It does NOT then drop the
 * marker, and said it did until 2026-09-08: a relabelled pane keeps its record because the user is
 * watching it, and a closed one keeps it because the close call kills this shell and a close that
 * failed must leave SessionEnd something to act on. An observed-absent pane drops it, and so does a
 * completion that was handed no pane and no tab at all, which is the detached path's own shape and
 * has no marker to drop. Every
 * argument goes through shq, one per argv element, so `bash -c "a; b"` reaches `--run` as the three
 * arguments the caller gave and not one flattened string (the first live use lost its quoting this
 * way). `paneId` is empty on the detached path, and `--run` then touches no pane.
 */
/** `tabId` and `workspace` are carried because the completion path runs INSIDE the pane, whose shell
 *  starts with a fresh environment: `HERDR_WORKSPACE_ID` is not there, and `tab list --workspace` is
 *  the only tab read this codebase has. Deriving the workspace from the tab id's prefix was rejected
 *  on evidence — the deleted dctr-seat.selftest.mjs ran workspace `w4W` with tab ids `w4Z:t9`, so the prefix is
 *  not the workspace id even here, and `workspaceOf` in dctr-host.mjs only ever compares two ids
 *  with it. For a side-column gate `tabId` is empty and the WORKSPACE IS NOT: the launcher passes
 *  HERDR_WORKSPACE_ID on both paths, and only the empty tab id is what sends the completion down the
 *  pane branch. */
/** What a herdr-core gate passes in the pane and tab slots: its command is fixed at creation, before either id exists,
 *  so `--run` reads its own pane (and, for a tab gate, its tab) from herdr-app ls when it completes. */
export const SELF_PANE = '@self'
export const gateRunCommand = (script, out, marker, paneId, tabId, workspace, label, command) =>
  `node ${shq(script)} --run ${shq(out)} ${shq(marker)} ${shq(paneId || '')} ${shq(tabId || '')} ${shq(workspace || '')} ${shq(label)} -- ${[].concat(command).map(shq).join(' ')}`

/** The one line the gate's RESULT file starts with, `<out>.result`, which the launcher alone writes
 *  and only at completion. Its existence is the orchestrator's completion signal and its first line
 *  the check's exit status. It is never written into the transcript: a check's own output printing
 *  `exit=0` ended the old in-transcript wait while the check was still running. */
export const exitLine = (code) => `exit=${code === null || code === undefined ? 'signal' : code}`
