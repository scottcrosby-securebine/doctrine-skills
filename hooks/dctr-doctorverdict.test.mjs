// node:test suite over hooks/dctr-doctorverdict.mjs: each of its ten exports tested at its own seam. A test of a
// function names in its title what it hands the function and the answer it asserts, and a test of a constant names the
// value it asserts; a test that reads no export (a fixture proof, or a check that one table holds a row for each entry
// of another) says so in its title. A test that loops over a case table names the table or each kind of case in it, and
// each case's assertion message names that case. doctorVerdict is handed the live captures in dctr-doctor.fixtures.json
// as taken and altered, the observation the drive returns on codex when the host never reaches its prompt, and also
// { host: "codex" }, {} and null; every LAUNCH, PAYLOAD, GATE, READERS and SCREEN
// tamper has a proof, read without the unit, that the tampered capture carries the facts named and the capture as
// taken does not. That fixtures file is the only file read: no process, no herdr, no tmp dir. The identifiers the
// redaction and scan tests plant are built at run time, so this file carries none of them (dctr-doctor.selftest.mjs
// scans hooks/ for them). Not covered here: dctr-doctor.mjs itself (the drive, --save, the cleanup on interrupt) and
// the scan of the files under hooks/ and skills/, which reads files. Every module-scope table, emptied, trips a test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  DOCTOR_PLAIN, DOCTOR_MARKED, DOCTOR_DRAFT, DOCTOR_SIGNALS, doctorVerdict, doctorExit, DOCTOR_UNEXERCISED, doctorSummary,
  doctorRedact, privateFindings,
} from './dctr-doctorverdict.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Array.isArray(t) ? t : Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
// A call that throws fails its test on an assertion naming the case, never on the thrown error.
const ok = (f, name) => { try { return f() } catch (e) { assert.fail(`${name}: the call threw: ${e?.message}`) } }

const caps = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'dctr-doctor.fixtures.json'), 'utf8'))
const copy = (o) => JSON.parse(JSON.stringify(o))
const HOSTS = ['codex', 'claude']

// ---------------------------------------------------------------- the signals, written out by hand

const MARK = '(typed by doctrine auto-cycle, not a ruling)'
const SIGNALS = {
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
  R4: { what: "codexTurnState and the watcher's watchedTurn read the turn's start, its end and its last message from the rollout", codexOnly: true },
  C1: { what: 'composerIdle reads the composer after /clear as empty', codexOnly: true },
  C2: { what: 'composerIdle reads a composer showing the typed draft as not empty', codexOnly: true },
  C3: { what: 'composerIdle reads a pane with no composer line, read right after /clear, as absent, never as a draft; unobserved when that read already shows the composer', codexOnly: true },
  H1: { what: 'herdr reports the pane ready (agent_status idle or done) after the turn' },
  H2: { what: "herdr reports the session /clear started as the pane's agent_session" },
}
const CODES = { codex: Object.keys(SIGNALS), claude: Object.keys(SIGNALS).filter((c) => !SIGNALS[c].codexOnly) }
const AREAS = [
  'the context gauge (PostToolBatch, and PostToolUse on Codex)',
  'the seat hooks (SubagentStart, SubagentStop, and the SessionEnd sweep of seat markers)',
  'PermissionRequest',
  'Notification (permission_prompt, idle_prompt) and StopFailure',
  'a running background terminal holding a Stop',
  "a turn ended by Esc (turn_aborted) or by an API error (task_complete's error)",
]
/** The rows a host's capture yields, every signal ok, with `drift` ({ code: why }) drifted and `unobs` unobserved. */
const want = (host, drift = {}, unobs = {}) => (CODES[host] ?? []).map((code) => (code in drift ? { code, ok: false, what: SIGNALS[code].what, why: drift[code] }
  : code in unobs ? { code, ok: null, what: SIGNALS[code].what, why: unobs[code] } : { code, ok: true, what: SIGNALS[code].what, why: '' }))
const STOPPED = ' (the drive stopped, see L1)'

// ---------------------------------------------------------------- tamper helpers (read the fixtures, never the unit)

const sessionOf = (obs, source) => obs.log.find((e) => e.event === 'SessionStart' && e.source === source)?.session_id
const mark = (e) => String(e.prompt ?? '').includes(MARK)
/** The transcript text with `edit` applied to each line that parses and passes `pick`. */
const editLines = (text, pick, edit) => text.split('\n').map((l) => { let e; try { e = JSON.parse(l) } catch { return l } if (!pick(e)) return l; edit(e); return JSON.stringify(e) }).join('\n')
const lineHas = (text, pick, has) => text.split('\n').some((l) => { try { const e = JSON.parse(l); return pick(e) && has(e) } catch { return false } })
const codexMsg = (role) => (e) => e.type === 'response_item' && e.payload?.type === 'message' && e.payload.role === role
const tokenCount = (e) => e.payload?.type === 'token_count' && Boolean(e.payload.info)
const taskStarted = (e) => e.payload?.type === 'task_started'
const claudeUsage = (e) => e.type === 'assistant' && Boolean(e.message?.usage)
const renameKey = (o, from, to) => { if (o && from in o) { o[to] = o[from]; delete o[from] } }
const marked0 = (o) => o.log.findIndex((e) => e.event === 'UserPromptSubmit' && mark(e) && e.session_id === sessionOf(o, 'startup'))
const plain0 = (o) => o.log.findIndex((e) => e.event === 'UserPromptSubmit' && !mark(e) && e.session_id === sessionOf(o, 'startup'))
// A Stop in the startup session inserted after its marked line: a copy of the capture's first Stop, keys included as
// the probe logger records Object.keys of the payload, with its t between its neighbours' and the marked line's
// session, transcript, cwd, turn_id (codex) and `restored`.
const stopAfterMarked = (o) => {
  const i = marked0(o), u = o.log[i]
  o.log.splice(i + 1, 0, { ...copy(o.log.find((e) => e.event === 'Stop')), t: Math.floor((u.t + o.log[i + 1].t) / 2), restored: u.restored,
    session_id: u.session_id, transcript_path: u.transcript_path, cwd: u.cwd, ...('turn_id' in u ? { turn_id: u.turn_id } : {}) })
}
// A Stop in the startup session between its marked line and its plain line, the probe log's t still rising.
const stopBetween = (o) => o.log.some((e, k) => e.event === 'Stop' && e.session_id === sessionOf(o, 'startup') && k > marked0(o) && k < plain0(o))
  && o.log.every((e, i, a) => i === 0 || a[i - 1].t < e.t)
// A payload's fields deleted, from the payload and from its `keys`, as the probe logger would record them gone.
const drop = (e, ...ks) => { for (const k of ks) delete e[k]; e.keys = e.keys.filter((x) => !ks.includes(x)) }
const gone = (e, ...ks) => ks.every((k) => !(k in e) && !e.keys.includes(k))
const SHOWED = 'the pane showed: nothing read'
// A screen of sixteen lines, the third blank and the fifth padded: the L1 why shows its last fourteen non-blank lines, trimmed.
const LONG_SCREEN = Array.from({ length: 16 }, (_, i) => (i === 2 ? '' : i === 4 ? `   line ${i}   ` : `line ${i}`)).join('\n')
const LONG_SCREEN_WHY = { L1: `the composer did not come back empty before "/clear", so nothing after it was observed; the pane showed: ${[1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((i) => `line ${i}`).join(' / ')}` }
// The capture's startup (s0) and /clear (s1) session ids, read from the fixtures, and the whys several tampers share.
const S0 = { codex: sessionOf(caps.codex, 'startup'), claude: sessionOf(caps.claude, 'startup') }
const S1 = { codex: sessionOf(caps.codex, 'clear'), claude: sessionOf(caps.claude, 'clear') }
const R2_USER = 'no typed user entry holding the plain line among its entries', R2_REPLY = 'no assistant entry whose text is not empty among its entries'
const R3_CLAUDE = 'the usage entry lacks a field readUsage reads (uuid, input_tokens, cache_creation_input_tokens or cache_read_input_tokens)'
const R3_CODEX = 'the usage entry lacks a field readUsage reads (model_context_window)'

// Each tamper: [name, host, the rows that drift { code: why }, tamper, proof of the fact read without the verdict].
const LAUNCH = [
  ['the host never reached its prompt', 'codex', { L1: `the host did not reach its prompt before "the first line", so nothing after it was observed; ${SHOWED}` },
    (o) => { o.launched = false }, (o) => o.launched === false],
  ['a screen covered the composer and was dismissed', 'codex', { L1: 'a screen covered the composer before "/clear" and was dismissed with esc: Hooks need review / 1 hook is new or changed.' },
    (o) => { o.covered = { before: '/clear', screen: 'Hooks need review\n1 hook is new or changed.' } }, (o) => Boolean(o.covered)],
  ['the drive stopped on a screen it could not clear', 'claude', { L1: 'the composer did not come back empty before "/clear", so nothing after it was observed; the pane showed: a dialog' },
    (o) => { o.stuck = { before: '/clear', screen: 'a dialog' } }, (o) => Boolean(o.stuck)],
  ['the host never reached its prompt and herdr reports the pane working', 'codex',
    { L1: `the host did not reach its prompt before "the first line", so nothing after it was observed; ${SHOWED}`, H1: `herdr agent_status is working${STOPPED}` },
    (o) => { o.launched = false; o.pane.agent_status = 'working' }, (o) => o.launched === false && o.pane.agent_status === 'working'],
  ['the drive stopped and herdr reports the pane working', 'claude',
    { L1: 'the composer did not come back empty before "/clear", so nothing after it was observed; the pane showed: a dialog', H1: `herdr agent_status is working${STOPPED}` },
    (o) => { o.stuck = { before: '/clear', screen: 'a dialog' }; o.pane.agent_status = 'working' }, (o) => Boolean(o.stuck) && o.pane.agent_status === 'working'],
  ['the drive stopped on a screen of sixteen lines, one blank and one padded', 'codex', LONG_SCREEN_WHY,
    (o) => { o.stuck = { before: '/clear', screen: LONG_SCREEN } },
    (o) => { const ls = String(o.stuck?.screen).split('\n'); return ls.length === 16 && ls[2] === '' && ls[4] !== ls[4].trim() }],
  ['a screen covered the composer and herdr reports the pane working', 'codex',
    { L1: 'a screen covered the composer before "/clear" and was dismissed with esc: x', H1: 'herdr agent_status is working' },
    (o) => { o.covered = { before: '/clear', screen: 'x' }; o.pane.agent_status = 'working' }, (o) => Boolean(o.covered) && o.pane.agent_status === 'working'],
]

// A field each hook row reads, deleted from every payload of its event: that row drifts and no other.
const PAYLOAD_FIELDS = [['SessionStart', 'E1', 'SessionStart(startup)'], ['UserPromptSubmit', 'E2', 'UserPromptSubmit'], ['Stop', 'E3', 'Stop']]
const PAYLOAD_KEYS = ['cwd', 'transcript_path']
const PAYLOAD = [
  ...PAYLOAD_FIELDS.flatMap(([ev, code, label]) => PAYLOAD_KEYS.flatMap((k) => HOSTS.map((host) => [`${ev} carries no ${k}`, host, { [code]: `${label} lacks ${k}` },
    (o) => { o.log.filter((e) => e.event === ev).forEach((e) => drop(e, k)) },
    (o) => o.log.filter((e) => e.event === ev).every((e) => gone(e, k))]))),
  ['Stop carries cwd as null', 'codex', { E3: 'Stop lacks cwd' },
    (o) => { o.log.filter((e) => e.event === 'Stop').forEach((e) => { e.cwd = null }) }, (o) => o.log.filter((e) => e.event === 'Stop').every((e) => e.cwd === null)],
  ['Stop carries no transcript_path and no cwd', 'claude', { E3: 'Stop lacks transcript_path, cwd' },
    (o) => { o.log.filter((e) => e.event === 'Stop').forEach((e) => drop(e, 'transcript_path', 'cwd')) },
    (o) => o.log.filter((e) => e.event === 'Stop').every((e) => gone(e, 'transcript_path', 'cwd'))],
  ["the plain line's UserPromptSubmit carries the prompt after a 90-character preamble", 'claude', { E2: `the prompt arrived as "${'p'.repeat(80)}", not as typed` },
    (o) => { o.log.filter((e) => e.event === 'UserPromptSubmit' && !mark(e)).forEach((e) => { e.prompt = 'p'.repeat(90) + e.prompt }) },
    (o) => o.log.some((e) => e.event === 'UserPromptSubmit' && e.prompt.startsWith('p'.repeat(90)))],
  ['Stop carries a blank last_assistant_message', 'codex', { E3: "the Stop carries no last_assistant_message with the reply's text" },
    (o) => { o.log.filter((e) => e.event === 'Stop').forEach((e) => { e.last_assistant_message = ' \n ' }) },
    (o) => o.log.filter((e) => e.event === 'Stop').every((e) => e.last_assistant_message === ' \n ')],
  ['SessionStart(clear) carries no transcript_path', 'codex', { E1: 'SessionStart(clear) lacks transcript_path' },
    (o) => { drop(o.log.find((x) => x.event === 'SessionStart' && x.source === 'clear'), 'transcript_path') },
    (o) => gone(o.log.find((e) => e.event === 'SessionStart' && e.source === 'clear'), 'transcript_path')],
  ...HOSTS.map((host) => ["the plain line's UserPromptSubmit carries the prompt expanded, not raw", host, { E2: 'the prompt arrived as "<expanded>Reply with the single word ok. Use no tools.</expanded>", not as typed' },
    (o) => { o.log.filter((e) => e.event === 'UserPromptSubmit' && !mark(e)).forEach((e) => { e.prompt = `<expanded>${e.prompt}</expanded>` }) },
    (o) => o.log.some((e) => e.event === 'UserPromptSubmit' && e.prompt.startsWith('<expanded>'))]),
  ["the plain line's UserPromptSubmit carries no prompt", 'codex', { E2: 'the prompt arrived as "undefined", not as typed' },
    (o) => { o.log.filter((e) => e.event === 'UserPromptSubmit' && !mark(e)).forEach((e) => drop(e, 'prompt')) },
    (o) => o.log.filter((e) => e.event === 'UserPromptSubmit').some((e) => gone(e, 'prompt'))],
  ['UserPromptSubmit carries no turn_id', 'codex', { E2: 'UserPromptSubmit lacks turn_id' },
    (o) => { o.log.filter((e) => e.event === 'UserPromptSubmit').forEach((e) => drop(e, 'turn_id')) },
    (o) => o.log.filter((e) => e.event === 'UserPromptSubmit').every((e) => gone(e, 'turn_id'))],
  ['Stop carries no stop_hook_active', 'codex', { E3: 'Stop lacks stop_hook_active' },
    (o) => { o.log.filter((e) => e.event === 'Stop').forEach((e) => drop(e, 'stop_hook_active')) },
    (o) => o.log.filter((e) => e.event === 'Stop').every((e) => gone(e, 'stop_hook_active'))],
  ['Stop carries stop_hook_active as a string', 'claude', { E3: "the Stop's stop_hook_active is not a boolean" },
    (o) => { o.log.filter((e) => e.event === 'Stop').forEach((e) => { e.stop_hook_active = String(e.stop_hook_active) }) },
    (o) => o.log.filter((e) => e.event === 'Stop').every((e) => typeof e.stop_hook_active === 'string')],
  ...HOSTS.map((host) => ['Stop carries no last_assistant_message', host, { E3: "the Stop carries no last_assistant_message with the reply's text" },
    (o) => { o.log.filter((e) => e.event === 'Stop').forEach((e) => drop(e, 'last_assistant_message')) },
    (o) => o.log.filter((e) => e.event === 'Stop').every((e) => gone(e, 'last_assistant_message'))]),
  ['Stop carries an empty last_assistant_message', 'claude', { E3: "the Stop carries no last_assistant_message with the reply's text" },
    (o) => { o.log.filter((e) => e.event === 'Stop').forEach((e) => { e.last_assistant_message = '' }) },
    (o) => o.log.filter((e) => e.event === 'Stop').every((e) => e.last_assistant_message === '')],
  ['Stop carries no turn_id', 'codex', { E3: 'Stop lacks turn_id' },
    (o) => { o.log.filter((e) => e.event === 'Stop').forEach((e) => drop(e, 'turn_id')) },
    (o) => o.log.filter((e) => e.event === 'Stop').every((e) => gone(e, 'turn_id'))],
  ['the probe log holds no SessionEnd', 'claude', { E4: 'no SessionEnd naming the session that quit seen' },
    (o) => { o.log = o.log.filter((e) => e.event !== 'SessionEnd') }, (o) => !o.log.some((e) => e.event === 'SessionEnd')],
  ['SessionEnd carries no session_id', 'codex', { E4: 'no SessionEnd naming the session that quit seen' },
    (o) => { o.log.filter((e) => e.event === 'SessionEnd').forEach((e) => drop(e, 'session_id')) },
    (o) => o.log.filter((e) => e.event === 'SessionEnd').every((e) => gone(e, 'session_id'))],
  ['SessionStart(clear) carries no source', 'codex', { E1: 'no SessionStart with source clear seen', E4: 'no SessionEnd naming the session that quit seen', O1: 'no UserPromptSubmit for the marked line after /clear seen',
    G2: 'no turn (Stop) followed the marked line after /clear', H2: `herdr agent_session is ${S1.codex}, not the /clear session` },
    (o) => { drop(o.log.find((x) => x.event === 'SessionStart' && x.source === 'clear'), 'source') },
    (o) => !o.log.some((e) => e.event === 'SessionStart' && e.source === 'clear') && o.log.filter((e) => e.event === 'SessionStart').some((e) => gone(e, 'source'))],
  ['SessionStart(startup) carries no session_id', 'claude', { E1: 'SessionStart(startup) lacks session_id', E2: 'no UserPromptSubmit for the plain line seen', E3: 'no Stop after the plain turn seen',
    T1: 'no sign that UserPromptSubmit dctr-promptgate.mjs ran', G1: 'no UserPromptSubmit for the marked line in the startup session seen' },
    (o) => { drop(o.log.find((x) => x.event === 'SessionStart' && x.source === 'startup'), 'session_id') },
    (o) => gone(o.log.find((x) => x.event === 'SessionStart' && x.source === 'startup'), 'session_id')],
  ['the clear session keeps the startup session id', 'codex', { E1: "the /clear session has the startup session's id", O1: `at UserPromptSubmit the restore file named no session, not ${S0.codex}`,
    H2: `herdr agent_session is ${S1.codex}, not ${S0.codex}` },
    (o) => { const s0 = sessionOf(o, 'startup'), s1 = sessionOf(o, 'clear'); o.log.filter((e) => e.session_id === s1).forEach((e) => { e.session_id = s0 }) },
    (o) => sessionOf(o, 'startup') === sessionOf(o, 'clear')],
]

const GATE = [
  ["the gate's marker after the marked line in the startup session is absent", 'codex', { T1: 'no sign that UserPromptSubmit dctr-promptgate.mjs ran; is its trust line in config.toml current?' },
    (o) => { o.blocked.gated = null }, (o) => o.blocked.gated === null],
  ["the gate's marker is written and a Stop sits between the marked line and the plain line in the startup session", 'codex', { G1: 'the marked line ran a turn (a Stop followed it)' },
    stopAfterMarked, (o) => o.blocked.gated?.session_id === sessionOf(o, 'startup') && stopBetween(o)],
  ['hook.log holds no Stop auto-cycle line', 'claude', { T1: 'no sign that Stop dctr-cycle.mjs ran' },
    (o) => { o.hookLogs = o.hookLogs.split('\n').filter((l) => !/ Stop auto-cycle /.test(l)).join('\n') }, (o) => !/ Stop auto-cycle /.test(o.hookLogs)],
  ['hook.log holds no SessionStart restore injected line', 'codex', { T1: 'no sign that SessionStart dctr-restore.mjs ran; is its trust line in config.toml current?' },
    (o) => { o.hookLogs = o.hookLogs.split('\n').filter((l) => !/SessionStart restore injected/.test(l)).join('\n') }, (o) => !/SessionStart restore injected/.test(o.hookLogs)],
  ['hook.log holds no UserPromptSubmit auto-cycle line', 'claude', { T1: 'no sign that UserPromptSubmit dctr-cycle.mjs ran' },
    (o) => { o.hookLogs = o.hookLogs.split('\n').filter((l) => !/ UserPromptSubmit auto-cycle /.test(l)).join('\n') }, (o) => !/ UserPromptSubmit auto-cycle /.test(o.hookLogs)],
  ["the restore file read as naming no session at the marked line's UserPromptSubmit after /clear", 'codex', { O1: `at UserPromptSubmit the restore file named no session, not ${S1.codex}` },
    (o) => { const s1 = sessionOf(o, 'clear'); o.log.filter((e) => e.event === 'UserPromptSubmit' && e.session_id === s1).forEach((e) => { e.restored = null }) },
    (o) => o.log.some((e) => e.event === 'UserPromptSubmit' && e.session_id === sessionOf(o, 'clear') && e.restored === null)],
  ["SessionStart(clear) logged after the marked line's UserPromptSubmit after /clear", 'claude', { O1: `at UserPromptSubmit the restore file named ${S1.claude}, not ${S1.claude}` },
    (o) => { const c = o.log.findIndex((e) => e.event === 'SessionStart' && e.source === 'clear'), [e] = o.log.splice(c, 1), u = o.log.findIndex((x) => x.event === 'UserPromptSubmit' && x.session_id === e.session_id); e.t = o.log[u].t + 1; o.log.splice(u + 1, 0, e) },
    (o) => o.log.findIndex((e) => e.event === 'UserPromptSubmit' && e.session_id === sessionOf(o, 'clear')) < o.log.findIndex((e) => e.event === 'SessionStart' && e.source === 'clear') && o.log.every((e, i, a) => i === 0 || a[i - 1].t < e.t)],
  ['the gated marker names the /clear session and no Stop follows the marked line after /clear', 'claude', { G2: 'the gate blocked the marked line in the session /clear started' },
    (o) => { const s1 = sessionOf(o, 'clear'); o.passed.gated = { session_id: s1 }; o.log = o.log.filter((e) => !(e.event === 'Stop' && e.session_id === s1)) },
    (o) => o.passed.gated?.session_id === sessionOf(o, 'clear') && !o.log.some((e) => e.event === 'Stop' && e.session_id === sessionOf(o, 'clear'))],
  ['no Stop in the probe log after the marked line after /clear', 'codex', { G2: 'no turn (Stop) followed the marked line after /clear' },
    (o) => { const s1 = sessionOf(o, 'clear'); o.log = o.log.filter((e) => !(e.event === 'Stop' && e.session_id === s1)) },
    (o) => o.passed.gated === null && !o.log.some((e) => e.event === 'Stop' && e.session_id === sessionOf(o, 'clear'))],
]

// The two usage objects a Codex token_count event carries.
const TOKEN_USAGES = ['total_token_usage', 'last_token_usage']
// The three token counts readUsage sums on Claude Code, each renamed by a READERS row.
const USAGE_COUNTS = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens']
const READERS = [
  ['the transcript path no longer names a rollout', 'codex', { R1: `hostOf reads claude from ${caps.codex.transcript.path.replace(/rollout-/, 'session-')}` },
    (o) => { o.transcript.path = o.transcript.path.replace(/rollout-/, 'session-') }, (o) => !path.basename(o.transcript.path).startsWith('rollout-')],
  ['the transcript path names a rollout', 'claude', { R1: `hostOf reads codex from ${path.join(path.dirname(caps.claude.transcript.path), 'rollout-1.jsonl')}` },
    (o) => { o.transcript.path = path.join(path.dirname(o.transcript.path), 'rollout-1.jsonl') }, (o) => path.basename(o.transcript.path).startsWith('rollout-')],
  ['the transcript lines no longer parse', 'claude', { R2: 'the transcript was not read or did not parse', R3: 'readUsage: unparseable' },
    (o) => { o.transcript.text = o.transcript.text.split('\n').map((l) => (l ? `v2:${l}` : l)).join('\n') },
    (o) => o.transcript.text.split('\n').filter(Boolean).every((l) => l.startsWith('v2:'))],
  ['the user message text moved out of content[].text', 'codex', { R2: R2_USER },
    (o) => { o.transcript.text = editLines(o.transcript.text, codexMsg('user'), (e) => e.payload.content.forEach((c) => renameKey(c, 'text', 'body'))) },
    (o) => !lineHas(o.transcript.text, codexMsg('user'), (e) => e.payload.content.some((c) => 'text' in c))],
  ['the user entry content moved', 'claude', { R2: R2_USER },
    (o) => { o.transcript.text = editLines(o.transcript.text, (e) => e.type === 'user', (e) => renameKey(e.message, 'content', 'parts')) },
    (o) => !lineHas(o.transcript.text, (e) => e.type === 'user', (e) => 'content' in e.message)],
  ['the assistant reply moved out of content[]', 'codex', { R2: R2_REPLY },
    (o) => { o.transcript.text = editLines(o.transcript.text, codexMsg('assistant'), (e) => renameKey(e.payload, 'content', 'parts')) },
    (o) => !lineHas(o.transcript.text, codexMsg('assistant'), (e) => 'content' in e.payload)],
  ['the assistant reply moved out of message.content', 'claude', { R2: R2_REPLY },
    (o) => { o.transcript.text = editLines(o.transcript.text, (e) => e.type === 'assistant', (e) => renameKey(e.message, 'content', 'parts')) },
    (o) => !lineHas(o.transcript.text, (e) => e.type === 'assistant', (e) => 'content' in e.message)],
  ['the assistant reply text is empty', 'codex', { R2: R2_REPLY },
    (o) => { o.transcript.text = editLines(o.transcript.text, codexMsg('assistant'), (e) => e.payload.content.forEach((c) => { c.text = '' })) },
    (o) => !lineHas(o.transcript.text, codexMsg('assistant'), (e) => e.payload.content.some((c) => c.text))],
  ['the assistant reply text part moved out of text', 'claude', { R2: R2_REPLY },
    (o) => { o.transcript.text = editLines(o.transcript.text, (e) => e.type === 'assistant', (e) => e.message.content.forEach((c) => renameKey(c, 'text', 'body'))) },
    (o) => !lineHas(o.transcript.text, (e) => e.type === 'assistant', (e) => e.message.content.some((c) => 'text' in c))],
  ['response_item is renamed', 'codex', { R2: R2_USER },
    (o) => { o.transcript.text = o.transcript.text.replaceAll('"type":"response_item"', '"type":"response"') }, (o) => !o.transcript.text.includes('"type":"response_item"')],
  ["every message's role is renamed", 'codex', { R2: R2_USER },
    (o) => { o.transcript.text = editLines(o.transcript.text, (e) => e.payload?.type === 'message', (e) => renameKey(e.payload, 'role', 'author')) },
    (o) => !lineHas(o.transcript.text, (e) => e.payload?.type === 'message', (e) => 'role' in e.payload)],
  ['user entries are renamed', 'claude', { R2: R2_USER },
    (o) => { o.transcript.text = editLines(o.transcript.text, (e) => e.type === 'user', (e) => { e.type = 'human' }) }, (o) => !lineHas(o.transcript.text, () => true, (e) => e.type === 'user')],
  ['assistant entries are renamed', 'claude', { R2: R2_REPLY, R3: 'readUsage: unparseable' },
    (o) => { o.transcript.text = editLines(o.transcript.text, (e) => e.type === 'assistant', (e) => { e.type = 'agent' }) }, (o) => !lineHas(o.transcript.text, () => true, (e) => e.type === 'assistant')],
  ["token_count's last_token_usage is renamed", 'codex', { R3: 'readUsage: none' },
    (o) => { o.transcript.text = o.transcript.text.replaceAll('"last_token_usage"', '"latest_usage"') }, (o) => !o.transcript.text.includes('"last_token_usage"')],
  ['token_count events drop model_context_window, task_started keeps it', 'codex', { R3: R3_CODEX },
    (o) => { o.transcript.text = editLines(o.transcript.text, tokenCount, (e) => renameKey(e.payload.info, 'model_context_window', 'context_window_tokens')) },
    (o) => !lineHas(o.transcript.text, tokenCount, (e) => 'model_context_window' in e.payload.info) && lineHas(o.transcript.text, taskStarted, (e) => 'model_context_window' in e.payload)],
  ['token_count events carry no timestamp, the entry id readUsage returns', 'codex', { R3: R3_CODEX },
    (o) => { o.transcript.text = editLines(o.transcript.text, (e) => e.payload?.type === 'token_count', (e) => { delete e.timestamp }) },
    (o) => !lineHas(o.transcript.text, (e) => e.payload?.type === 'token_count', (e) => 'timestamp' in e)],
  ["token_count's usage counts rename input_tokens", 'codex', { R3: 'readUsage: none' },
    (o) => { o.transcript.text = editLines(o.transcript.text, tokenCount, (e) => TOKEN_USAGES.forEach((k) => renameKey(e.payload.info[k], 'input_tokens', 'prompt_tokens'))) },
    (o) => !lineHas(o.transcript.text, tokenCount, (e) => TOKEN_USAGES.some((k) => 'input_tokens' in e.payload.info[k]))],
  ...USAGE_COUNTS.map((k) => [`usage drops ${k}`, 'claude', { R3: R3_CLAUDE },
    (o) => { o.transcript.text = editLines(o.transcript.text, claudeUsage, (e) => renameKey(e.message.usage, k, `${k}_v2`)) },
    (o) => !lineHas(o.transcript.text, claudeUsage, (e) => k in e.message.usage)]),
  ["usage's four top-level counts are zero", 'claude', { R3: 'readUsage: unparseable' },
    (o) => { o.transcript.text = editLines(o.transcript.text, claudeUsage, (e) => { for (const k of [...USAGE_COUNTS, 'output_tokens']) e.message.usage[k] = 0 }) },
    (o) => !lineHas(o.transcript.text, claudeUsage, (e) => [...USAGE_COUNTS, 'output_tokens'].some((k) => e.message.usage[k] !== 0))],
  ['assistant entries carry no uuid', 'claude', { R3: R3_CLAUDE },
    (o) => { o.transcript.text = editLines(o.transcript.text, claudeUsage, (e) => { delete e.uuid }) }, (o) => !lineHas(o.transcript.text, claudeUsage, (e) => 'uuid' in e)],
  ['usage moved out of message.usage', 'claude', { R3: 'readUsage: unparseable' },
    (o) => { o.transcript.text = editLines(o.transcript.text, claudeUsage, (e) => renameKey(e.message, 'usage', 'tokens')) },
    (o) => !lineHas(o.transcript.text, (e) => e.type === 'assistant', (e) => 'usage' in e.message)],
  ['event_msg is renamed', 'codex', { R3: 'readUsage: none', R4: 'no ended turn in the rollout' },
    (o) => { o.transcript.text = o.transcript.text.replaceAll('"type":"event_msg"', '"type":"event"') }, (o) => !o.transcript.text.includes('"type":"event_msg"')],
  ['the rollout holds only its last turn', 'codex', {},
    (o) => { const ls = o.transcript.text.split('\n'); o.transcript.text = ls.slice(ls.findLastIndex((l) => l.includes('"type":"task_started"'))).join('\n') },
    (o) => o.transcript.text.split('"type":"task_started"').length === 2 && caps.codex.transcript.text.split('"type":"task_started"').length > 2],
  ['task_complete is renamed', 'codex', { R4: 'no ended turn in the rollout' },
    (o) => { o.transcript.text = o.transcript.text.replaceAll('"task_complete"', '"turn_complete"') }, (o) => !o.transcript.text.includes('"task_complete"')],
  ['task_started is renamed', 'codex', { R4: 'no task_started the watcher reads as a new turn' },
    (o) => { o.transcript.text = o.transcript.text.replaceAll('"task_started"', '"turn_started"') }, (o) => !o.transcript.text.includes('"task_started"')],
  ['last_agent_message is renamed', 'codex', { R4: 'the ended turn carries no last_agent_message' },
    (o) => { o.transcript.text = o.transcript.text.replaceAll('"last_agent_message"', '"final_message"') }, (o) => !o.transcript.text.includes('"last_agent_message"')],
]

const SCREEN = [
  ["the composer after /clear shows > in place of ›", 'codex', { C1: 'the composer after /clear did not read empty' },
    (o) => { o.composer.cleared = o.composer.cleared.replaceAll('›', '>') }, (o) => !o.composer.cleared.includes('›')],
  ['the composer placeholder after /clear is reworded', 'codex', { C1: 'the composer after /clear did not read empty' },
    (o) => { o.composer.cleared = o.composer.cleared.replaceAll('Ask Codex to do anything', 'What should Codex do?') }, (o) => !o.composer.cleared.includes('Ask Codex to do anything')],
  ["the draft screen is the cleared composer's screen", 'codex', { C2: 'the composer read "Ask Codex to do anything", not the draft' },
    (o) => { o.composer.draft = o.composer.cleared }, (o) => o.composer.draft === o.composer.cleared],
  ["the draft screen's composer line holds other text than the draft", 'codex', { C2: 'the composer read "other text, never sent", not the draft' },
    (o) => { o.composer.draft = o.composer.draft.replace('› doctor draft, never sent', '› other text, never sent') },
    (o) => o.composer.draft.split('\n').some((l) => l.trim() === '› other text, never sent') && !o.composer.draft.includes('doctor draft, never sent')],
  ['the draft screen shows no composer line', 'codex', { C2: 'no composer line on the screen with the draft' },
    (o) => { o.composer.draft = o.composer.afterClear }, (o) => !o.composer.draft.split('\n').some((l) => l.trim().startsWith('›'))],
  ['no pane read was taken right after /clear', 'codex', { C3: 'no pane read was taken right after /clear' },
    (o) => { delete o.composer.afterClear }, (o) => !('afterClear' in o.composer)],
  ['the pane read right after /clear failed (null)', 'codex', { C3: 'no pane read was taken right after /clear' },
    (o) => { o.composer.afterClear = null }, (o) => o.composer.afterClear === null],
  ['herdr reports the pane working', 'claude', { H1: 'herdr agent_status is working' },
    (o) => { o.pane.agent_status = 'working' }, (o) => o.pane.agent_status === 'working'],
  ['herdr reports the pane done', 'codex', {},
    (o) => { o.pane.agent_status = 'done' }, (o) => o.pane.agent_status === 'done'],
  ["herdr reports the startup session as the pane's agent_session", 'codex', { H2: `herdr agent_session is ${S0.codex}, not ${S1.codex}` },
    (o) => { o.pane.agent_session = sessionOf(o, 'startup') }, (o) => o.pane.agent_session === sessionOf(o, 'startup')],
]

// C3 on a host whose first read after /clear already shows a composer line: unobserved, neither ok nor drift.
const SHOWN = [['the empty composer', (o) => o.composer.cleared], ['a composer holding text', (o) => o.composer.draft]]
const C3_UNOBS = 'every read right after /clear already showed the composer, so no pane without one was read'

// Malformed observations: a transcript led by a line that parses to no object, a field nulled or of the wrong type,
// and Stop entries nulled.
const ODD_LINES = ['null', '[]', '1', '"s"']
const ODD_FIELDS = ['log', 'blocked', 'passed', 'transcript', 'composer', 'pane', 'hookLogs']
const ODD_VALUES = [null, 5, 'x', [], [null]]
const ODD_TRUTHY = [5, 'x', [], [null]]

// The empty observation's rows: every codex signal drifted, each but L1 with the stopped suffix.
const EMPTY_CODEX = {
  L1: `the host did not reach its prompt before "the first line", so nothing after it was observed; ${SHOWED}`,
  E1: `no SessionStart with source startup seen${STOPPED}`,
  E2: `no UserPromptSubmit for the plain line seen${STOPPED}`,
  E3: `no Stop after the plain turn seen${STOPPED}`,
  E4: `no SessionEnd naming the session that quit seen${STOPPED}`,
  T1: `no sign that SessionStart dctr-restore.mjs, UserPromptSubmit dctr-promptgate.mjs, UserPromptSubmit dctr-cycle.mjs, Stop dctr-cycle.mjs ran; is its trust line in config.toml current?${STOPPED}`,
  O1: `no UserPromptSubmit for the marked line after /clear seen${STOPPED}`,
  G1: `no UserPromptSubmit for the marked line in the startup session seen${STOPPED}`,
  G2: `no turn (Stop) followed the marked line after /clear${STOPPED}`,
  R1: `hostOf reads claude from undefined${STOPPED}`,
  R2: `the transcript was not read or did not parse${STOPPED}`,
  R3: `readUsage: missing${STOPPED}`,
  R4: `the rollout was not read${STOPPED}`,
  C1: `the composer after /clear did not read empty${STOPPED}`,
  C2: `no composer line on the screen with the draft${STOPPED}`,
  C3: `no pane read was taken right after /clear${STOPPED}`,
  H1: `herdr agent_status is unread${STOPPED}`,
  H2: `herdr agent_session is unread, not the /clear session${STOPPED}`,
}

// ---------------------------------------------------------------- summary helpers

const AREA_LINES = ['dctr-doctor: this run does not exercise:', ...AREAS.map((a) => `  - ${a}`)]
const HOLDS = 'dctr-doctor: every signal it reads holds (not the areas above)'

// ---------------------------------------------------------------- planted account identifiers, built at run time

const at = (a, b) => [a, b].join('@')
const PLANT = { email: at('owner', 'example.net'), creator: 'user-' + 'Q'.repeat(20), account: 'f'.repeat(8) + '-0000-4000-8000-' + 'f'.repeat(12), org: '0'.repeat(8) + '-1111-4111-8111-' + '1'.repeat(12), tool: ['mcp', 'claude_ai_Gmail', 'authenticate'].join('__') }
// Two more identifier shapes the scan and the redaction read, planted in no capture.
const SHAPES = { subEmail: at('first.last+tag', 'mail.example.co.uk'), dashTool: ['mcp', 'my-server', 'do-it'].join('__') }
const PLANTED_LINES = [
  { type: 'session_meta', payload: { creator_user_id: PLANT.creator, creator_account_id: PLANT.account, session_id: 's', cwd: '/x' } },
  { type: 'attachment', attachment: { type: 'session_context', context: { userEmail: `The user's email address is ${PLANT.email}.` } } },
  { type: 'attachment', attachment: { type: 'credential_org', organizationUuid: PLANT.org } },
  { type: 'attachment', attachment: { type: 'deferred_tools_delta', addedNames: ['WebFetch', PLANT.tool] } },
  { type: 'attachment', attachment: { type: 'mcp_instructions_delta', addedNames: ['claude.ai Gmail'], addedBlocks: ['## claude.ai Gmail'] } },
  { type: 'auth', tokens: { account_id: PLANT.account } },
]
// The same lines as doctorRedact must leave them, written out by hand.
const RX = '[redacted]'
const REDACTED_LINES = [
  { type: 'session_meta', payload: { creator_user_id: RX, creator_account_id: RX, session_id: 's', cwd: '/x' } },
  { type: 'attachment', attachment: { type: 'session_context', context: { userEmail: RX } } },
  { type: 'attachment', attachment: { type: 'credential_org', organizationUuid: RX } },
  { type: 'attachment', attachment: { type: 'deferred_tools_delta', addedNames: ['WebFetch', RX] } },
  { type: 'attachment', attachment: { type: 'mcp_instructions_delta', addedNames: RX, addedBlocks: RX } },
  { type: 'auth', tokens: { account_id: RX } },
]
const jsonl = (ls, indent = '') => ls.map((l) => indent + JSON.stringify(l)).join('\n')
const planted = copy(caps.claude)
planted.transcript.text = jsonl(PLANTED_LINES) + '\n' + planted.transcript.text
planted.composer = { screen: `signed in as ${PLANT.email}` }
const plantedText = JSON.stringify(planted, null, 1)
const plantedCodex = copy(caps.codex)
plantedCodex.transcript.text = jsonl(PLANTED_LINES) + '\n' + plantedCodex.transcript.text
plantedCodex.composer.screen = `signed in as ${PLANT.email}`
const indented = copy(planted)
indented.transcript.text = jsonl(PLANTED_LINES, '  ')

// Every spelling of a private key the redaction and the scan match: each name with and without its underscore, id and uuid,
// and one in capitals.
const PRIVATE_KEYS = ['email', 'accountId', 'account_id', 'accountUuid', 'account_uuid', 'organizationId', 'organization_id', 'organizationUuid',
  'organization_uuid', 'userId', 'user_id', 'orgId', 'org_id', 'USER_ID']
// Values doctorRedact walks, each with what it must return.
const REDACT = {
  'a string carrying an e-mail and a connector tool': [`mail ${PLANT.email} via ${PLANT.tool}.`, 'mail [redacted] via [redacted].'],
  'a private key holding an object, a number and null': [{ account_id: { x: 1 }, userId: 7, orgId: null }, { account_id: RX, userId: RX, orgId: null }],
  'keys that name no account identifier': [{ session_id: 's', account: 'a', organization: 'o', username: 'u', n: 1, b: true }, { session_id: 's', account: 'a', organization: 'o', username: 'u', n: 1, b: true }],
  'an entry whose type names mcp': [{ type: 'mcp_tool_use', name: 'x', input: { a: 1 }, gone: null }, { type: 'mcp_tool_use', name: RX, input: RX, gone: null }],
  'an entry whose type is MCP in capitals': [{ type: 'MCP', name: 'x' }, { type: 'MCP', name: RX }],
  'an entry whose type names no mcp': [{ type: 'tool_use', name: 'x' }, { type: 'tool_use', name: 'x' }],
  'an array of an e-mail and an object': [[PLANT.email, { orgId: 'x' }], [RX, { orgId: RX }]],
  'JSON lines: an object, an indented object, a line that does not parse, a number line and an empty line': [
    [JSON.stringify({ user_id: 'u1', a: PLANT.email }), '  ' + JSON.stringify({ user_id: 'u2' }), `not json ${PLANT.tool}`, '5', ''].join('\n'),
    [JSON.stringify({ user_id: RX, a: RX }), JSON.stringify({ user_id: RX }), 'not json [redacted]', '5', ''].join('\n')],
  'a string carrying two e-mails, one with subdomains': [`${PLANT.email} and ${SHAPES.subEmail}`, '[redacted] and [redacted]'],
  'a string with a { inside a line but none leading one': [`a {"x": 1} ${PLANT.email}`, 'a {"x": 1} [redacted]'],
  'null, a number and a boolean': [[null, 3, false], [null, 3, false]],
}

// Texts privateFindings scans, each with the findings it must return.
const FINDINGS = {
  'an e-mail address': [`mail ${PLANT.email} here`, [`e-mail ${PLANT.email}`]],
  'a connector tool name': [`tool ${PLANT.tool} here`, [`connector tool ${PLANT.tool}`]],
  'a private key holding a string, quoted': [JSON.stringify({ account_id: 'v1' }), ['account_id v1']],
  'a private key holding a string, JSON-escaped': [JSON.stringify(JSON.stringify({ orgId: 'v2' })), ['orgId v2']],
  'a private key holding [redacted], quoted and JSON-escaped': [JSON.stringify({ account_id: RX }) + JSON.stringify(JSON.stringify({ orgId: RX })), []],
  'a key naming no account identifier': [JSON.stringify({ session_id: 'v3' }), []],
  'a key, a tool and an e-mail, in that order': [`${JSON.stringify({ userId: 'v4' })} ${PLANT.tool} ${PLANT.email}`, [`e-mail ${PLANT.email}`, `connector tool ${PLANT.tool}`, 'userId v4']],
  'an e-mail with subdomains': [`to ${SHAPES.subEmail}`, [`e-mail ${SHAPES.subEmail}`]],
  'a connector tool name holding hyphens': [`${SHAPES.dashTool}.`, [`connector tool ${SHAPES.dashTool}`]],
  'a connector tool name joined to the word before it': [`x${PLANT.tool}`, []],
  'a private key holding a string, quoted with a space after the colon': [JSON.stringify({ orgId: 'v5' }, null, 1), ['orgId v5']],
  'null': [null, []],
  'undefined': [undefined, []],
}

// ---------------------------------------------------------------- the constants

test('DOCTOR_PLAIN is "Reply with the single word ok. Use no tools.", DOCTOR_MARKED is that line, a space and the resume mark, and DOCTOR_DRAFT is "doctor draft, never sent"', () => {
  assert.equal(DOCTOR_PLAIN, 'Reply with the single word ok. Use no tools.')
  assert.equal(DOCTOR_MARKED, `Reply with the single word ok. Use no tools. ${MARK}`)
  assert.equal(DOCTOR_DRAFT, 'doctor draft, never sent')
})

test('DOCTOR_SIGNALS is the eighteen signals L1 to H2, in that order, with their what, R4, C1, C2 and C3 codexOnly', () => {
  assert.deepStrictEqual(Object.keys(DOCTOR_SIGNALS), Object.keys(SIGNALS))
  assert.deepStrictEqual(DOCTOR_SIGNALS, SIGNALS)
})

test('DOCTOR_UNEXERCISED is the six areas: the context gauge, the seat hooks, PermissionRequest, Notification and StopFailure, a background terminal holding a Stop, and a turn ended by Esc or an API error', () => {
  assert.deepStrictEqual(DOCTOR_UNEXERCISED, AREAS)
})

// ---------------------------------------------------------------- doctorVerdict

test('doctorVerdict on the codex and the claude capture as taken returns every signal for the host ok with an empty why, in DOCTOR_SIGNALS order, R4, C1, C2 and C3 on codex only', () => {
  for (const host of rows(HOSTS)) assert.deepStrictEqual(ok(() => doctorVerdict(copy(caps[host])), host), want(host), host)
})

const verdictOver = (T) => { for (const [name, host, drift, tamper] of rows(T)) { const o = copy(caps[host]); tamper(o); assert.deepStrictEqual(ok(() => doctorVerdict(o), `${host}: ${name}`), want(host, drift), `${host}: ${name}`) } }

test("doctorVerdict on each LAUNCH capture (never launched, a covering screen, a stuck drive, each alone and with herdr reporting the pane working, and a drive stuck on a sixteen-line screen, one line blank and one padded) returns the capture rows with L1 drifted naming the screen's last fourteen non-blank lines trimmed, and H1 drifted with the stopped suffix only when the drive stopped", () => {
  verdictOver(LAUNCH)
})

test('doctorVerdict on each PAYLOAD capture (a hook payload field gone or null, two Stop fields gone, the prompt not raw, gone or after a 90-character preamble, turn_id gone on codex, stop_hook_active gone or a string, the reply gone, empty or blank, SessionEnd gone, the session ids moved) returns the capture rows with exactly the named rows drifted, each with its why', () => {
  verdictOver(PAYLOAD)
})

test("doctorVerdict on each GATE capture (a hook mark missing from hook.log, the gate's marker after the marked line in the startup session absent, a Stop between that line and the plain line with the marker written, the restore file read as naming no session at the marked line's UserPromptSubmit after /clear, SessionStart(clear) logged after that UserPromptSubmit, the gated marker naming the /clear session with no Stop after that line, no Stop in the probe log after that line) returns the capture rows with exactly the named T1, O1, G1 or G2 rows drifted, each with its why", () => {
  verdictOver(GATE)
})

test("doctorVerdict on each READERS capture (the transcript path renamed, its lines prefixed so they do not parse, entry types, text fields, usage fields and turn events renamed, emptied or deleted, usage's four top-level counts zero, the rollout cut to its last turn) returns the capture rows with exactly the named R1 to R4 rows drifted, none for the cut rollout, each with its why", () => {
  verdictOver(READERS)
})

test("doctorVerdict on each SCREEN capture (the cleared composer's › or placeholder replaced, the draft screen replaced by the cleared one, by a composer line holding other text or by one with no composer line, no pane read right after /clear or one that failed (null), herdr reporting working, done or the startup session) returns the capture rows with exactly the named C1 to H2 rows drifted, each with its why", () => {
  verdictOver(SCREEN)
})

test('doctorVerdict on the codex capture with a screen that covered the composer and then a screen the drive could not clear, both before "/clear", returns the capture rows with L1 drifted naming the stuck screen, not the covering one', () => {
  const o = copy(caps.codex)
  o.covered = { before: '/clear', screen: 'Hooks need review' }; o.stuck = { before: '/clear', screen: 'a dialog' }
  assert.ok(o.covered && o.stuck && !('covered' in caps.codex) && !('stuck' in caps.codex))
  assert.deepStrictEqual(ok(() => doctorVerdict(o), 'covered and stuck'), want('codex', {
    L1: 'the composer did not come back empty before "/clear", so nothing after it was observed; the pane showed: a dialog' }))
})

test('doctorVerdict on the codex capture whose transcript is its rollout path with text null, as a failed read leaves it, returns the capture rows with R1 ok and R2, R3 and R4 drifted, each with its why', () => {
  const o = copy(caps.codex); o.transcript = { path: caps.codex.transcript.path, text: null }
  assert.ok(path.basename(o.transcript.path).startsWith('rollout-') && typeof caps.codex.transcript.text === 'string')
  assert.deepStrictEqual(ok(() => doctorVerdict(o), 'text null'), want('codex', { R2: 'the transcript was not read or did not parse', R3: 'readUsage: missing', R4: 'the rollout was not read' }))
})

test('PAYLOAD holds a row named for each PAYLOAD_FIELDS event with each PAYLOAD_KEYS field (cwd, transcript_path) gone, on each host, read as data without the unit', () => {
  for (const [ev] of rows(PAYLOAD_FIELDS)) for (const k of rows(PAYLOAD_KEYS)) for (const host of rows(HOSTS)) {
    assert.ok(PAYLOAD.some(([name, h]) => name === `${ev} carries no ${k}` && h === host), `${host}: ${ev} carries no ${k}`)
  }
})

test('READERS holds a claude row named for each USAGE_COUNTS count (input_tokens, cache_creation_input_tokens, cache_read_input_tokens) dropped, read as data without the unit', () => {
  for (const k of rows(USAGE_COUNTS)) assert.ok(READERS.some(([name, h]) => name === `usage drops ${k}` && h === 'claude'), k)
})

test('each LAUNCH, PAYLOAD, GATE, READERS and SCREEN tamper makes its proof true of the tampered capture and false of the capture as taken, read without doctorVerdict', () => {
  for (const [name, host, , tamper, proof] of [...rows(LAUNCH), ...rows(PAYLOAD), ...rows(GATE), ...rows(READERS), ...rows(SCREEN)]) {
    const o = copy(caps[host]); ok(() => tamper(o), `${host}: ${name}: tamper`)
    assert.equal(ok(() => proof(o), `${host}: ${name}: tampered`), true, `${host}: ${name}: tampered`)
    assert.equal(ok(() => proof(copy(caps[host])), `${host}: ${name}: as taken`), false, `${host}: ${name}: as taken`)
  }
})

test('doctorVerdict on the codex capture whose read right after /clear shows each SHOWN composer (the empty one, one holding text) returns the capture rows with C3 unobserved (ok null) and its why', () => {
  for (const [name, pick] of rows(SHOWN)) {
    const o = copy(caps.codex); o.composer.afterClear = pick(o)
    assert.deepStrictEqual(ok(() => doctorVerdict(o), name), want('codex', {}, { C3: C3_UNOBS }), name)
  }
})

test('the codex capture read right after /clear shows no › line, and each SHOWN read does, read without doctorVerdict', () => {
  const has = (s) => s.split('\n').some((l) => l.trim().startsWith('›'))
  assert.equal(has(caps.codex.composer.afterClear), false)
  for (const [name, pick] of rows(SHOWN)) assert.equal(has(pick(copy(caps.codex))), true, name)
})

test('doctorVerdict on { host: "codex" }, on {} and on null returns every codex signal drifted, each why but L1 ending with the stopped suffix', () => {
  for (const o of [{ host: 'codex' }, {}, null]) assert.deepStrictEqual(ok(() => doctorVerdict(o), JSON.stringify(o)), want('codex', EMPTY_CODEX), JSON.stringify(o))
})

// The observation dctr-doctor.mjs returns on codex when the host never reaches its prompt: its initial fields, the
// stuck screen naming the first marked line and a failed read, and the empty probe log and hook.log of the finally.
const LAUNCH_TIMEOUT = { host: 'codex', launched: false, log: [], blocked: {}, passed: {}, transcript: {}, composer: {}, pane: {}, hookLogs: '', stuck: { before: DOCTOR_MARKED, screen: null } }

test('doctorVerdict on the codex observation launched false, log [], blocked, passed, transcript, composer and pane {}, hookLogs "" and stuck before DOCTOR_MARKED with screen null returns every codex signal drifted, L1 naming the marked line and nothing read, each other why ending with the stopped suffix, and doctorExit on those rows returns 1', () => {
  const r = ok(() => doctorVerdict(copy(LAUNCH_TIMEOUT)), 'launch timeout')
  assert.deepStrictEqual(r, want('codex', { ...EMPTY_CODEX, L1: `the host did not reach its prompt before ${JSON.stringify(DOCTOR_MARKED)}, so nothing after it was observed; ${SHOWED}` }))
  assert.equal(doctorExit(r), 1)
})

test('doctorVerdict on each capture led by an ODD_LINES transcript line (null, [], 1, "s") returns, without throwing, the capture rows all ok', () => {
  for (const host of HOSTS) for (const l of rows(ODD_LINES)) {
    const o = copy(caps[host]); o.transcript.text = `${l}\n${o.transcript.text}`
    assert.deepStrictEqual(ok(() => doctorVerdict(o), `${host} ${l}`), want(host), `${host} ${l}`)
  }
})

test('doctorVerdict on each capture whose ODD_FIELDS field (log, blocked, passed, transcript, composer, pane, hookLogs) is each ODD_VALUES value (null, 5, "x", [], [null]) returns, without throwing, the rows of the capture with that field deleted', () => {
  for (const host of HOSTS) for (const k of rows(ODD_FIELDS)) for (const v of rows(ODD_VALUES)) {
    const o = copy(caps[host]); o[k] = v
    const gone = copy(caps[host]); delete gone[k]
    const name = `${host} ${k} ${JSON.stringify(v)}`
    assert.deepStrictEqual(ok(() => doctorVerdict(o), name), ok(() => doctorVerdict(gone), `${host} ${k} deleted`), name)
  }
})

test('doctorVerdict on each capture with covered or stuck null returns the capture rows all ok; with each ODD_TRUTHY value (5, "x", [], [null]) it returns L1 drifted, naming a covering screen before undefined or a composer that did not come back before "the first line", the pane showing nothing read', () => {
  for (const host of HOSTS) {
    for (const k of ['covered', 'stuck']) { const o = copy(caps[host]); o[k] = null; assert.deepStrictEqual(ok(() => doctorVerdict(o), `${host} ${k} null`), want(host), `${host} ${k} null`) }
    for (const v of rows(ODD_TRUTHY)) {
      const c = copy(caps[host]); c.covered = v
      assert.deepStrictEqual(ok(() => doctorVerdict(c), `${host} covered ${JSON.stringify(v)}`), want(host, { L1: 'a screen covered the composer before undefined and was dismissed with esc: nothing read' }), `${host} covered ${JSON.stringify(v)}`)
      const s = copy(caps[host]); s.stuck = v
      assert.deepStrictEqual(ok(() => doctorVerdict(s), `${host} stuck ${JSON.stringify(v)}`), want(host, { L1: `the composer did not come back empty before "the first line", so nothing after it was observed; ${SHOWED}` }), `${host} stuck ${JSON.stringify(v)}`)
    }
  }
})

test('doctorVerdict on each capture with its Stop entries replaced by null returns, without throwing, the capture rows with E3 (no Stop after the plain turn) and G2 (no turn after /clear) drifted', () => {
  for (const host of HOSTS) {
    const o = copy(caps[host]); o.log = o.log.map((e) => (e.event === 'Stop' ? null : e))
    assert.deepStrictEqual(ok(() => doctorVerdict(o), host), want(host, { E3: 'no Stop after the plain turn seen', G2: 'no turn (Stop) followed the marked line after /clear' }), host)
  }
})

test('the odd observations differ from the captures as taken: each capture has a transcript text led by no ODD_LINES line, no covered or stuck, Stop entries, and each ODD_FIELDS field an object or a string equal to no ODD_VALUES value, read without doctorVerdict', () => {
  for (const host of HOSTS) {
    const c = caps[host]
    assert.equal(typeof c.transcript.text, 'string', host)
    assert.ok(!('covered' in c) && !('stuck' in c), host)
    assert.ok(c.log.some((e) => e.event === 'Stop'), host)
    assert.ok(!ODD_LINES.includes(c.transcript.text.split('\n')[0]), host)
    for (const k of ODD_FIELDS) {
      assert.ok((c[k] !== null && typeof c[k] === 'object') || typeof c[k] === 'string', `${host} ${k}`)
      for (const v of ODD_VALUES) assert.notDeepStrictEqual(c[k], v, `${host} ${k} ${JSON.stringify(v)}`)
    }
  }
})

// ---------------------------------------------------------------- doctorExit

const EXIT = {
  'no rows': [[], 0],
  'rows all ok': [[{ ok: true }, { ok: true }], 0],
  'ok rows and an unobserved one': [[{ ok: true }, { ok: null }], 0],
  'only unobserved rows': [[{ ok: null }], 0],
  'a drifted row among ok and unobserved ones': [[{ ok: true }, { ok: null }, { ok: false }], 1],
  'a drifted row alone': [[{ ok: false }], 1],
  'a drifted row between ok rows': [[{ ok: true }, { ok: false }, { ok: true }], 1],
}

test('doctorExit on each EXIT row list returns 0 for no rows, rows all ok, ok and unobserved rows and only unobserved rows, and 1 for a drifted row, alone, last among ok and unobserved ones, or between ok rows', () => {
  for (const [name, [r, code]] of rows(EXIT)) assert.equal(ok(() => doctorExit(r), name), code, name)
})

test("doctorExit on doctorVerdict's rows for the codex then the claude capture in one flat list, as dctr-doctor.mjs passes them, returns 0 as taken, every row ok, and 1 with claude's T1 alone drifted, mid-list (no Stop cycle-hook line in hook.log)", () => {
  const taken = HOSTS.flatMap((host) => ok(() => doctorVerdict(copy(caps[host])), host))
  assert.deepStrictEqual(taken, [...want('codex'), ...want('claude')])
  assert.equal(doctorExit(taken), 0)
  const c = copy(caps.claude); c.hookLogs = c.hookLogs.split('\n').filter((l) => !/ Stop auto-cycle /.test(l)).join('\n')
  const drifted = [...ok(() => doctorVerdict(copy(caps.codex)), 'codex'), ...ok(() => doctorVerdict(c), 'claude')]
  assert.deepStrictEqual(drifted, [...want('codex'), ...want('claude', { T1: 'no sign that Stop dctr-cycle.mjs ran' })])
  assert.notEqual(drifted.findIndex((r) => r.ok === false), drifted.length - 1)
  assert.equal(doctorExit(drifted), 1)
})

// ---------------------------------------------------------------- doctorSummary

test('doctorSummary on handmade codex rows (L1 ok with a why, E1 drifted, C3 unobserved) and claude rows (H1 drifted) returns each host, its rows labelled ok, DRIFT and unobs with the why after a drifted or unobserved row only, the six areas not exercised, and the verdict naming codex E1 and claude H1 drifted and codex C3 not observed', () => {
  const results = {
    codex: [{ code: 'L1', ok: true, what: 'w1', why: 'ignored' }, { code: 'E1', ok: false, what: 'w2', why: 'y2' }, { code: 'C3', ok: null, what: 'w3', why: 'y3' }],
    claude: [{ code: 'H1', ok: false, what: 'w4', why: 'y4' }],
  }
  assert.equal(doctorSummary(results), [
    'codex',
    '  ok     L1  w1',
    '  DRIFT  E1  w2: y2',
    '  unobs  C3  w3: y3',
    'claude',
    '  DRIFT  H1  w4: y4',
    'dctr-doctor: this run does not exercise:',
    '  - the context gauge (PostToolBatch, and PostToolUse on Codex)',
    '  - the seat hooks (SubagentStart, SubagentStop, and the SessionEnd sweep of seat markers)',
    '  - PermissionRequest',
    '  - Notification (permission_prompt, idle_prompt) and StopFailure',
    '  - a running background terminal holding a Stop',
    "  - a turn ended by Esc (turn_aborted) or by an API error (task_complete's error)",
    'dctr-doctor: drift in codex E1, claude H1; not observed: codex C3',
  ].join('\n'))
})

test('doctorSummary on handmade codex rows all ok returns the rows, the areas and the verdict that every signal it reads holds; with an unobserved row added, that verdict followed by "; not observed: codex C3"', () => {
  const okRows = [{ code: 'L1', ok: true, what: 'w1', why: '' }]
  assert.equal(doctorSummary({ codex: okRows }), ['codex', '  ok     L1  w1', ...AREA_LINES, HOLDS].join('\n'))
  assert.equal(doctorSummary({ codex: [...okRows, { code: 'C3', ok: null, what: 'w3', why: 'y3' }] }),
    ['codex', '  ok     L1  w1', '  unobs  C3  w3: y3', ...AREA_LINES, `${HOLDS}; not observed: codex C3`].join('\n'))
})

test('doctorSummary on { claude } as dctr-doctor.mjs passes it under --host claude, handmade rows (E1 ok, H1 drifted), returns claude, its rows, the six areas and the verdict naming claude H1 drifted', () => {
  assert.equal(doctorSummary({ claude: [{ code: 'E1', ok: true, what: 'w1', why: '' }, { code: 'H1', ok: false, what: 'w4', why: 'y4' }] }),
    ['claude', '  ok     E1  w1', '  DRIFT  H1  w4: y4', ...AREA_LINES, 'dctr-doctor: drift in claude H1'].join('\n'))
})

// ---------------------------------------------------------------- doctorRedact

test('doctorRedact on the codex and the claude capture as taken returns each unchanged', () => {
  for (const host of HOSTS) assert.deepStrictEqual(ok(() => doctorRedact(copy(caps[host])), host), caps[host], host)
})

test('doctorRedact on the claude capture with PLANTED_LINES ahead of its transcript and an e-mail on its screen returns the capture with those lines as REDACTED_LINES and the screen "signed in as [redacted]"', () => {
  const out = copy(caps.claude)
  out.transcript.text = jsonl(REDACTED_LINES) + '\n' + caps.claude.transcript.text
  out.composer = { screen: 'signed in as [redacted]' }
  assert.deepStrictEqual(doctorRedact(copy(planted)), out)
})

test('doctorRedact on the planted capture with its transcript as PLANTED_LINES indented two spaces returns REDACTED_LINES unindented and the screen "signed in as [redacted]"', () => {
  const out = copy(indented)
  out.transcript.text = jsonl(REDACTED_LINES)
  out.composer = { screen: 'signed in as [redacted]' }
  assert.deepStrictEqual(doctorRedact(copy(indented)), out)
})

test('doctorRedact on { codex, claude } as dctr-doctor.mjs passes it, the codex capture as taken and the claude capture planted, returns the codex capture unchanged and the claude capture with PLANTED_LINES as REDACTED_LINES and the screen "signed in as [redacted]"', () => {
  const out = copy(caps.claude)
  out.transcript.text = jsonl(REDACTED_LINES) + '\n' + caps.claude.transcript.text
  out.composer = { screen: 'signed in as [redacted]' }
  assert.deepStrictEqual(doctorRedact({ codex: copy(caps.codex), claude: copy(planted) }), { codex: caps.codex, claude: out })
})

test('doctorRedact on { claude } as dctr-doctor.mjs passes it under --host claude, the claude capture planted, returns { claude } with PLANTED_LINES as REDACTED_LINES and the screen "signed in as [redacted]"', () => {
  const out = copy(caps.claude)
  out.transcript.text = jsonl(REDACTED_LINES) + '\n' + caps.claude.transcript.text
  out.composer = { screen: 'signed in as [redacted]' }
  assert.deepStrictEqual(doctorRedact({ claude: copy(planted) }), { claude: out })
})

test('doctorRedact on { codex } as dctr-doctor.mjs passes it under --host codex, the codex capture as taken, returns { codex } unchanged', () => {
  assert.deepStrictEqual(doctorRedact({ codex: copy(caps.codex) }), { codex: caps.codex })
})

test('doctorRedact on { codex } as dctr-doctor.mjs passes it under --host codex, the codex capture planted, returns { codex } with PLANTED_LINES as REDACTED_LINES and the screen "signed in as [redacted]"', () => {
  const out = copy(caps.codex)
  out.transcript.text = jsonl(REDACTED_LINES) + '\n' + caps.codex.transcript.text
  out.composer.screen = 'signed in as [redacted]'
  assert.deepStrictEqual(doctorRedact({ codex: copy(plantedCodex) }), { codex: out })
})

test('the planted codex capture carries every PLANT identifier and the capture as taken none, read without the unit', () => {
  const text = JSON.stringify(plantedCodex), taken = JSON.stringify(caps.codex)
  for (const v of Object.values(PLANT)) { assert.ok(text.includes(v), v); assert.ok(!taken.includes(v), v) }
})

test('doctorVerdict on the redacted planted capture returns the same rows as on the planted capture', () => {
  assert.deepStrictEqual(doctorVerdict(doctorRedact(copy(planted))), doctorVerdict(copy(planted)))
})

test('doctorRedact on each REDACT value (a string, private keys holding an object, a number and null, other keys, mcp and other typed entries, an array, JSON lines, two e-mails, a { mid-line, scalars) returns the value written beside it', () => {
  for (const [name, [input, out]] of rows(REDACT)) assert.deepStrictEqual(ok(() => doctorRedact(input), name), out, name)
})

test('doctorRedact on an object holding a string under each PRIVATE_KEYS spelling (email, accountId, account_id, accountUuid, account_uuid, organizationId, organization_id, organizationUuid, organization_uuid, userId, user_id, orgId, org_id, USER_ID) returns each value [redacted], and on one object holding accountId, accountUuid and email beside another key returns the three [redacted] and the other kept', () => {
  for (const k of rows(PRIVATE_KEYS)) assert.deepStrictEqual(ok(() => doctorRedact({ [k]: 'v', other: 'w' }), k), { [k]: RX, other: 'w' }, k)
  assert.deepStrictEqual(doctorRedact({ accountId: 'a', accountUuid: 'b', email: 'c', other: 'w' }), { accountId: RX, accountUuid: RX, email: RX, other: 'w' })
})

test('the planted capture carries every PLANT identifier, the private keys and the mcp server name; the indented transcript has no line starting with { and carries every identifier; PLANTED_LINES and REDACTED_LINES are the same length, read without the unit', () => {
  for (const v of Object.values(PLANT)) assert.ok(plantedText.includes(v), v)
  for (const k of ['creator_user_id', 'creator_account_id', 'userEmail', 'organizationUuid', 'account_id', 'claude.ai Gmail']) assert.ok(plantedText.includes(k), k)
  assert.ok(!/^\{/m.test(indented.transcript.text))
  for (const v of Object.values(PLANT)) assert.ok(indented.transcript.text.includes(v), v)
  assert.equal(PLANTED_LINES.length, REDACTED_LINES.length)
})

// ---------------------------------------------------------------- privateFindings

test('privateFindings on the planted capture as JSON returns its two e-mails, the connector tool, then creator_user_id, creator_account_id, userEmail, organizationUuid and account_id with their values', () => {
  assert.deepStrictEqual(privateFindings(plantedText), [
    `e-mail ${PLANT.email}`, `e-mail ${PLANT.email}`, `connector tool ${PLANT.tool}`,
    `creator_user_id ${PLANT.creator}`, `creator_account_id ${PLANT.account}`, `userEmail The user's email address is ${PLANT.email}.`,
    `organizationUuid ${PLANT.org}`, `account_id ${PLANT.account}`,
  ])
})

test('privateFindings on the redacted planted and indented captures and on each capture as taken, as JSON, returns []', () => {
  assert.deepStrictEqual(privateFindings(JSON.stringify(doctorRedact(copy(planted)), null, 1)), [])
  assert.deepStrictEqual(privateFindings(JSON.stringify(doctorRedact(copy(indented)), null, 1)), [])
  for (const host of HOSTS) assert.deepStrictEqual(ok(() => privateFindings(JSON.stringify(caps[host], null, 1)), host), [], host)
})

test('privateFindings on each FINDINGS text (an e-mail, a tool, a private key quoted and JSON-escaped, one holding [redacted], another key, all three in reverse order, an e-mail with subdomains, a tool with hyphens, a tool joined to a word, a key quoted with a space, null, undefined) returns the findings written beside it', () => {
  for (const [name, [text, out]] of rows(FINDINGS)) assert.deepStrictEqual(ok(() => privateFindings(text), name), out, name)
})
