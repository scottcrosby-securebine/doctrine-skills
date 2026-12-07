// node:test suite for the doctor's decisions, which hooks/dctr-doctor.mjs imports from hooks/dctr-doctorverdict.mjs
// and calls on what its drive observed (doctorVerdict, doctorExit, doctorSummary, doctorRedact), with privateFindings,
// the scan that names what doctorRedact must remove.
// The doctor exports nothing, so, as ruling E20-R15 gives for such a unit, this file tests in process the module that
// holds its decisions; hooks/dctr-doctor.integration.test.mjs runs the doctor itself. Ported from the in-process
// clauses of the old dctr-doctor.selftest.mjs, in their order.
//
// The observations are the live captures in dctr-doctor.fixtures.json (written by `dctr-doctor.mjs --save`), as taken
// and edited the way one host update would move them (most edits change one fact; a few make the two edits one change
// implies, such as a gate that never runs and the turn that then follows). A test title names the capture (codex or
// claude), the edit made to it or the input built from it (or, for the file scan and { host: "codex" }, the input that
// stands in for a capture), and the answer the test asserts for that input; a title
// starting "fixture proof" names a fixture and the fact the test reads from it without calling any unit. The account
// identifiers planted for the scan and redaction tests are built at run time, so this file carries none of them. The
// files read beside the captures are every file under hooks/ and the skills plugin's skills/, for the identifier scan.
// The module is imported as a namespace, so doctorSummary, privateFindings or doctorRedact, the three the old selftest
// reached through a typeof guard, gone or not a function fails each test calling it on an assertion.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import * as V from './dctr-doctorverdict.mjs'

const { doctorVerdict, doctorExit, DOCTOR_SIGNALS } = V
// The three exports the old selftest reached through a typeof guard: each test calling one asserts it is a function first.
const fn = (name) => { assert.equal(typeof V[name], 'function', `${name} is not an exported function`); return V[name] }
const caps = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'dctr-doctor.fixtures.json'), 'utf8'))
const copy = (o) => JSON.parse(JSON.stringify(o))
const drifted = (obs) => doctorVerdict(obs).filter((r) => r.ok === false).map((r) => r.code).sort()
const sessionOf = (obs, source) => obs.log.find((e) => e.event === 'SessionStart' && e.source === source)?.session_id
const mark = (e) => String(e.prompt ?? '').includes('(typed by doctrine auto-cycle, not a ruling)')
/** The transcript text with `edit` applied to each line that parses and passes `pick`. */
const editLines = (text, pick, edit) => text.split('\n').map((l) => { let e; try { e = JSON.parse(l) } catch { return l } if (!pick(e)) return l; edit(e); return JSON.stringify(e) }).join('\n')
const lineHas = (text, pick, test) => text.split('\n').some((l) => { try { const e = JSON.parse(l); return pick(e) && test(e) } catch { return false } })
const codexMsg = (role) => (e) => e.type === 'response_item' && e.payload?.type === 'message' && e.payload.role === role
const claudeUsage = (e) => e.type === 'assistant' && Boolean(e.message?.usage)
const renameKey = (o, from, to) => { if (o && from in o) { o[to] = o[from]; delete o[from] } }
// Payload fields each hook row reads: deleting one from every payload of the event drifts that row and no other.
const PAYLOAD_TAMPERS = [['SessionStart', 'E1'], ['UserPromptSubmit', 'E2'], ['Stop', 'E3']].flatMap(([ev, code]) => ['cwd', 'transcript_path'].flatMap((k) =>
  ['codex', 'claude'].map((host) => [`${ev} carries no ${k}`, host, [code], (o) => { o.log.filter((e) => e.event === ev).forEach((e) => { delete e[k]; e.keys = e.keys.filter((x) => x !== k) }) },
    (o) => o.log.filter((e) => e.event === ev).every((e) => !(k in e))])))

/** A Stop for the turn of the marked prompt at log index `i` in session `s0`, shaped as the logger writes one: a captured
 *  Stop's fields and keys, with that prompt's session, transcript, cwd, restored reading and turn_id, a moment after it. */
const stopAfter = (o, i, s0) => ({ ...copy(o.log.find((e) => e.event === 'Stop')), t: o.log[i].t + 1, restored: o.log[i].restored, session_id: s0, transcript_path: o.log[i].transcript_path, cwd: o.log[i].cwd, stop_hook_active: false, turn_id: o.log[i].turn_id })
/** The entry right after the startup session's marked prompt is a Stop of that prompt's turn. */
const turnFollowsMarked = (o) => { const s0 = sessionOf(o, 'startup'), i = o.log.findIndex((e) => e.event === 'UserPromptSubmit' && mark(e) && e.session_id === s0); return i >= 0 && o.log[i + 1]?.event === 'Stop' && o.log[i + 1].session_id === s0 && o.log[i + 1].turn_id === o.log[i].turn_id }
// [name, host, codes that must drift, tamper, proof of the defect read without the verdict, and, where the proof asks more
//  than the old selftest's did, the old proof, which the capture as taken must fail on its own]
const TAMPERS = [
  ['the host never reached its prompt', 'codex', ['L1'], (o) => { o.launched = false }, (o) => o.launched === false],
  ['SessionStart(clear) carries no transcript_path', 'codex', ['E1'], (o) => { const e = o.log.find((x) => x.event === 'SessionStart' && x.source === 'clear'); delete e.transcript_path; e.keys = e.keys.filter((k) => k !== 'transcript_path') },
    (o) => !('transcript_path' in o.log.find((e) => e.event === 'SessionStart' && e.source === 'clear'))],
  ['a screen covered the composer and was dismissed', 'codex', ['L1'], (o) => { o.covered = { before: '/clear', screen: 'Hooks need review\n1 hook is new or changed.' } }, (o) => Boolean(o.covered)],
  ['UserPromptSubmit carries the prompt expanded, not raw', 'claude', ['E2'], (o) => { o.log.filter((e) => e.event === 'UserPromptSubmit' && !mark(e)).forEach((e) => { e.prompt = `<expanded>${e.prompt}</expanded>` }) },
    (o) => o.log.some((e) => e.event === 'UserPromptSubmit' && e.prompt.startsWith('<expanded>'))],
  ['Stop carries no stop_hook_active', 'codex', ['E3'], (o) => { o.log.filter((e) => e.event === 'Stop').forEach((e) => { delete e.stop_hook_active; e.keys = e.keys.filter((k) => k !== 'stop_hook_active') }) },
    (o) => o.log.filter((e) => e.event === 'Stop').every((e) => !('stop_hook_active' in e))],
  ['SessionEnd never fires for the session at quit', 'claude', ['E4'], (o) => { o.log = o.log.filter((e) => e.event !== 'SessionEnd') },
    (o) => !o.log.some((e) => e.event === 'SessionEnd')],
  ['the prompt gate is not trusted, so it never runs', 'codex', ['G1', 'T1'], (o) => {
    const s0 = sessionOf(o, 'startup'), i = o.log.findIndex((e) => e.event === 'UserPromptSubmit' && mark(e) && e.session_id === s0)
    o.blocked.gated = null
    o.log.splice(i + 1, 0, stopAfter(o, i, s0))
  }, (o) => o.blocked.gated === null && o.log.filter((e) => e.event === 'Stop').length === 3 && turnFollowsMarked(o), (o) => o.blocked.gated === null],
  ['the host ignores the gate\'s block: a turn follows the marked line', 'codex', ['G1'], (o) => {
    const s0 = sessionOf(o, 'startup'), i = o.log.findIndex((e) => e.event === 'UserPromptSubmit' && mark(e) && e.session_id === s0)
    o.log.splice(i + 1, 0, stopAfter(o, i, s0))
  }, (o) => o.log.filter((e) => e.event === 'Stop').length === 3 && turnFollowsMarked(o), (o) => o.log.filter((e) => e.event === 'Stop').length === 3],
  // The old selftest's form of the two cases above: the Stop it inserts carries only session_id, transcript_path, cwd and
  // stop_hook_active, no turn_id, as a payload that omits it would be logged.
  ['the prompt gate is not trusted, so it never runs, and the Stop after the marked line carries no turn_id', 'codex', ['G1', 'T1'], (o) => {
    const s0 = sessionOf(o, 'startup'), i = o.log.findIndex((e) => e.event === 'UserPromptSubmit' && mark(e) && e.session_id === s0)
    o.blocked.gated = null
    o.log.splice(i + 1, 0, { event: 'Stop', session_id: s0, transcript_path: o.log[i].transcript_path, cwd: o.log[i].cwd, stop_hook_active: false, keys: ['session_id', 'transcript_path', 'cwd', 'stop_hook_active'] })
  }, (o) => o.blocked.gated === null],
  ['the host ignores the gate\'s block: a turn follows the marked line, its Stop carrying no turn_id', 'codex', ['G1'], (o) => {
    const s0 = sessionOf(o, 'startup'), i = o.log.findIndex((e) => e.event === 'UserPromptSubmit' && mark(e) && e.session_id === s0)
    o.log.splice(i + 1, 0, { event: 'Stop', session_id: s0, transcript_path: o.log[i].transcript_path, cwd: o.log[i].cwd, stop_hook_active: false, keys: ['session_id', 'transcript_path', 'cwd', 'stop_hook_active'] })
  }, (o) => o.log.filter((e) => e.event === 'Stop').length === 3],
  ['the cycle hook leaves no sign it ran on Stop', 'claude', ['T1'], (o) => { o.hookLogs = o.hookLogs.split('\n').filter((l) => !/ Stop auto-cycle /.test(l)).join('\n') },
    (o) => !/ Stop auto-cycle /.test(o.hookLogs)],
  ['UserPromptSubmit runs before SessionStart(clear) wrote the restore file', 'codex', ['O1'], (o) => {
    const s1 = sessionOf(o, 'clear'); o.log.filter((e) => e.event === 'UserPromptSubmit' && e.session_id === s1).forEach((e) => { e.restored = null })
  }, (o) => o.log.some((e) => e.event === 'UserPromptSubmit' && e.session_id === sessionOf(o, 'clear') && e.restored === null)],
  ['the marked line after /clear is blocked', 'claude', ['G2'], (o) => {
    const s1 = sessionOf(o, 'clear'); o.passed.gated = { session_id: s1 }; o.log = o.log.filter((e) => !(e.event === 'Stop' && e.session_id === s1))
  }, (o) => !o.log.some((e) => e.event === 'Stop' && e.session_id === sessionOf(o, 'clear'))],
  ['the transcript path no longer names a rollout', 'codex', ['R1'], (o) => { o.transcript.path = o.transcript.path.replace(/rollout-/, 'session-') },
    (o) => !path.basename(o.transcript.path).startsWith('rollout-')],
  ['the transcript lines no longer parse', 'claude', ['R2', 'R3'], (o) => { o.transcript.text = o.transcript.text.split('\n').map((l) => (l ? `v2:${l}` : l)).join('\n') },
    (o) => o.transcript.text.split('\n').filter(Boolean).every((l) => l.startsWith('v2:'))],
  ['token_count events moved their usage', 'codex', ['R3'], (o) => { o.transcript.text = o.transcript.text.replaceAll('"last_token_usage"', '"latest_usage"') },
    (o) => !o.transcript.text.includes('"last_token_usage"')],
  ['task_complete is renamed', 'codex', ['R4'], (o) => { o.transcript.text = o.transcript.text.replaceAll('"task_complete"', '"turn_complete"') },
    (o) => !o.transcript.text.includes('"task_complete"')],
  ['the composer after /clear no longer reads empty', 'codex', ['C1'], (o) => { o.composer.cleared = o.composer.cleared.replaceAll('›', '>') },
    (o) => !o.composer.cleared.includes('›')],
  ['a draft reads as an empty composer', 'codex', ['C2'], (o) => { o.composer.draft = o.composer.cleared },
    (o) => o.composer.draft === o.composer.cleared],
  // C3 reads composer.afterClear, the first pane read after the /clear, which in the capture shows no composer line;
  // one showing a composer line is unobserved, below.
  ['no pane read was taken right after /clear', 'codex', ['C3'], (o) => { delete o.composer.afterClear }, (o) => !('afterClear' in o.composer)],
  ['herdr reports the pane working', 'claude', ['H1'], (o) => { o.pane.agent_status = 'working' }, (o) => o.pane.agent_status === 'working'],
  ['herdr keeps the old session for the pane', 'codex', ['H2'], (o) => { o.pane.agent_session = sessionOf(o, 'startup') },
    (o) => o.pane.agent_session === sessionOf(o, 'startup')],
  ['SessionEnd carries no session_id', 'codex', ['E4'], (o) => { o.log.filter((e) => e.event === 'SessionEnd').forEach((e) => { delete e.session_id; e.keys = e.keys.filter((x) => x !== 'session_id') }) },
    (o) => o.log.filter((e) => e.event === 'SessionEnd').every((e) => !('session_id' in e))],
  // The watcher's reads (watchedTurn and codexTurnState, in dctr-codexhost.mjs): each event and field name it keys on.
  ['task_started is renamed', 'codex', ['R4'], (o) => { o.transcript.text = o.transcript.text.replaceAll('"task_started"', '"turn_started"') },
    (o) => !o.transcript.text.includes('"task_started"')],
  ['last_agent_message is renamed', 'codex', ['R4'], (o) => { o.transcript.text = o.transcript.text.replaceAll('"last_agent_message"', '"final_message"') },
    (o) => !o.transcript.text.includes('"last_agent_message"')],
  ['the composer placeholder after /clear is reworded', 'codex', ['C1'], (o) => { o.composer.cleared = o.composer.cleared.replaceAll('Ask Codex to do anything', 'What should Codex do?') },
    (o) => !o.composer.cleared.includes('Ask Codex to do anything')],
  ['the draft screen\'s composer line holds other text than the draft', 'codex', ['C2'], (o) => { o.composer.draft = o.composer.draft.replace('› doctor draft, never sent', '› other text, never sent') },
    (o) => o.composer.draft.split('\n').some((l) => l.trim() === '› other text, never sent') && !o.composer.draft.includes('doctor draft, never sent')],
  ['the user message text moved out of content[].text', 'codex', ['R2'], (o) => { o.transcript.text = editLines(o.transcript.text, codexMsg('user'), (e) => e.payload.content.forEach((c) => renameKey(c, 'text', 'body'))) },
    (o) => !lineHas(o.transcript.text, codexMsg('user'), (e) => e.payload.content.some((c) => 'text' in c))],
  ['token_count drops model_context_window', 'codex', ['R3'], (o) => { o.transcript.text = o.transcript.text.replaceAll('"model_context_window"', '"context_window_tokens"') },
    (o) => !o.transcript.text.includes('"model_context_window"')],
  ['the user entry content moved', 'claude', ['R2'], (o) => { o.transcript.text = editLines(o.transcript.text, (e) => e.type === 'user', (e) => renameKey(e.message, 'content', 'parts')) },
    (o) => !lineHas(o.transcript.text, (e) => e.type === 'user', (e) => 'content' in e.message)],
  ...['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'].map((k) => [`usage drops ${k}`, 'claude', ['R3'],
    (o) => { o.transcript.text = editLines(o.transcript.text, claudeUsage, (e) => renameKey(e.message.usage, k, `${k}_v2`)) },
    (o) => !lineHas(o.transcript.text, claudeUsage, (e) => k in e.message.usage)]),
  ['assistant entries carry no uuid', 'claude', ['R3'], (o) => { o.transcript.text = editLines(o.transcript.text, claudeUsage, (e) => { delete e.uuid }) },
    (o) => !lineHas(o.transcript.text, claudeUsage, (e) => 'uuid' in e)],
  ...PAYLOAD_TAMPERS,
  // R2-B3: every field each row's reader reads, one tamper each where none pinned it.
  ['the assistant reply moved out of content[]', 'codex', ['R2'], (o) => { o.transcript.text = editLines(o.transcript.text, codexMsg('assistant'), (e) => renameKey(e.payload, 'content', 'parts')) },
    (o) => !lineHas(o.transcript.text, codexMsg('assistant'), (e) => 'content' in e.payload)],
  ['the assistant reply moved out of message.content', 'claude', ['R2'], (o) => { o.transcript.text = editLines(o.transcript.text, (e) => e.type === 'assistant', (e) => renameKey(e.message, 'content', 'parts')) },
    (o) => !lineHas(o.transcript.text, (e) => e.type === 'assistant', (e) => 'content' in e.message)],
  ['the assistant reply text is empty', 'codex', ['R2'], (o) => { o.transcript.text = editLines(o.transcript.text, codexMsg('assistant'), (e) => e.payload.content.forEach((c) => { c.text = '' })) },
    (o) => !lineHas(o.transcript.text, codexMsg('assistant'), (e) => e.payload.content.some((c) => c.text))],
  ['the assistant reply text part moved out of text', 'claude', ['R2'], (o) => { o.transcript.text = editLines(o.transcript.text, (e) => e.type === 'assistant', (e) => e.message.content.forEach((c) => renameKey(c, 'text', 'body'))) },
    (o) => !lineHas(o.transcript.text, (e) => e.type === 'assistant', (e) => e.message.content.some((c) => 'text' in c))],
  ['the drive stopped on a screen it could not clear', 'claude', ['L1'], (o) => { o.stuck = { before: '/clear', screen: 'a dialog' } }, (o) => Boolean(o.stuck)],
  ['SessionStart(clear) carries no source', 'codex', ['E1', 'E4', 'G2', 'H2', 'O1'], (o) => { const e = o.log.find((x) => x.event === 'SessionStart' && x.source === 'clear'); delete e.source; e.keys = e.keys.filter((k) => k !== 'source') },
    (o) => !o.log.some((e) => e.event === 'SessionStart' && e.source === 'clear')],
  ['SessionStart(startup) carries no session_id', 'claude', ['E1', 'E2', 'E3', 'G1', 'T1'], (o) => { const e = o.log.find((x) => x.event === 'SessionStart' && x.source === 'startup'); delete e.session_id; e.keys = e.keys.filter((k) => k !== 'session_id') },
    (o) => !('session_id' in o.log.find((x) => x.event === 'SessionStart' && x.source === 'startup'))],
  ['the clear session keeps the startup session id', 'codex', ['E1', 'H2', 'O1'], (o) => {
    const s0 = sessionOf(o, 'startup'), s1 = sessionOf(o, 'clear'); o.log.filter((e) => e.session_id === s1).forEach((e) => { e.session_id = s0 }) },
    (o) => sessionOf(o, 'startup') === sessionOf(o, 'clear')],
  ['UserPromptSubmit carries no prompt', 'codex', ['E2'], (o) => { o.log.filter((e) => e.event === 'UserPromptSubmit' && !mark(e)).forEach((e) => { delete e.prompt; e.keys = e.keys.filter((k) => k !== 'prompt') }) },
    (o) => o.log.filter((e) => e.event === 'UserPromptSubmit').some((e) => !('prompt' in e))],
  ['UserPromptSubmit carries the prompt expanded, not raw', 'codex', ['E2'], (o) => { o.log.filter((e) => e.event === 'UserPromptSubmit' && !mark(e)).forEach((e) => { e.prompt = `<expanded>${e.prompt}</expanded>` }) },
    (o) => o.log.some((e) => e.event === 'UserPromptSubmit' && e.prompt.startsWith('<expanded>'))],
  ['Stop carries stop_hook_active as a string', 'claude', ['E3'], (o) => { o.log.filter((e) => e.event === 'Stop').forEach((e) => { e.stop_hook_active = String(e.stop_hook_active) }) },
    (o) => o.log.filter((e) => e.event === 'Stop').every((e) => typeof e.stop_hook_active === 'string')],
  ['the restore hook leaves no sign it injected', 'codex', ['T1'], (o) => { o.hookLogs = o.hookLogs.split('\n').filter((l) => !/SessionStart restore injected/.test(l)).join('\n') },
    (o) => !/SessionStart restore injected/.test(o.hookLogs)],
  ['the cycle hook leaves no sign it ran on UserPromptSubmit', 'claude', ['T1'], (o) => { o.hookLogs = o.hookLogs.split('\n').filter((l) => !/ UserPromptSubmit auto-cycle /.test(l)).join('\n') },
    (o) => !/ UserPromptSubmit auto-cycle /.test(o.hookLogs)],
  // The entry and event names, and the fields beside them, that the transcript readers key on.
  ['token_count events carry no timestamp, the entry id readUsage returns', 'codex', ['R3'], (o) => { o.transcript.text = editLines(o.transcript.text, (e) => e.payload?.type === 'token_count', (e) => { delete e.timestamp }) },
    (o) => !lineHas(o.transcript.text, (e) => e.payload?.type === 'token_count', (e) => 'timestamp' in e)],
  ['token_count renames input_tokens', 'codex', ['R3'], (o) => { o.transcript.text = o.transcript.text.replaceAll('"input_tokens"', '"prompt_tokens"') }, (o) => !o.transcript.text.includes('"input_tokens"')],
  ['response_item is renamed', 'codex', ['R2'], (o) => { o.transcript.text = o.transcript.text.replaceAll('"type":"response_item"', '"type":"response"') }, (o) => !o.transcript.text.includes('"type":"response_item"')],
  ['a message\'s role is renamed', 'codex', ['R2'], (o) => { o.transcript.text = editLines(o.transcript.text, (e) => e.payload?.type === 'message', (e) => renameKey(e.payload, 'role', 'author')) },
    (o) => !lineHas(o.transcript.text, (e) => e.payload?.type === 'message', (e) => 'role' in e.payload)],
  ['event_msg is renamed', 'codex', ['R3', 'R4'], (o) => { o.transcript.text = o.transcript.text.replaceAll('"type":"event_msg"', '"type":"event"') }, (o) => !o.transcript.text.includes('"type":"event_msg"')],
  ['assistant entries are renamed', 'claude', ['R2', 'R3'], (o) => { o.transcript.text = editLines(o.transcript.text, (e) => e.type === 'assistant', (e) => { e.type = 'agent' }) },
    (o) => !lineHas(o.transcript.text, () => true, (e) => e.type === 'assistant')],
  ['user entries are renamed', 'claude', ['R2'], (o) => { o.transcript.text = editLines(o.transcript.text, (e) => e.type === 'user', (e) => { e.type = 'human' }) },
    (o) => !lineHas(o.transcript.text, () => true, (e) => e.type === 'user')],
  ['usage moved out of message.usage', 'claude', ['R3'], (o) => { o.transcript.text = editLines(o.transcript.text, claudeUsage, (e) => renameKey(e.message, 'usage', 'tokens')) },
    (o) => !lineHas(o.transcript.text, (e) => e.type === 'assistant', (e) => 'usage' in e.message)],
  ['the transcript path names a rollout', 'claude', ['R1'], (o) => { o.transcript.path = path.join(path.dirname(o.transcript.path), 'rollout-1.jsonl') }, (o) => path.basename(o.transcript.path).startsWith('rollout-')],
  ...['codex', 'claude'].map((host) => ['Stop carries no last_assistant_message', host, ['E3'], (o) => { o.log.filter((e) => e.event === 'Stop').forEach((e) => { delete e.last_assistant_message; e.keys = e.keys.filter((x) => x !== 'last_assistant_message') }) },
    (o) => o.log.filter((e) => e.event === 'Stop').every((e) => !('last_assistant_message' in e))]),
  ['the Stop\'s last_assistant_message is empty', 'claude', ['E3'], (o) => { o.log.filter((e) => e.event === 'Stop').forEach((e) => { e.last_assistant_message = '' }) },
    (o) => o.log.filter((e) => e.event === 'Stop').every((e) => e.last_assistant_message === '')],
  ['UserPromptSubmit carries no turn_id', 'codex', ['E2'], (o) => { o.log.filter((e) => e.event === 'UserPromptSubmit').forEach((e) => { delete e.turn_id; e.keys = e.keys.filter((x) => x !== 'turn_id') }) },
    (o) => o.log.filter((e) => e.event === 'UserPromptSubmit').every((e) => !('turn_id' in e))],
  ['Stop carries no turn_id', 'codex', ['E3'], (o) => { o.log.filter((e) => e.event === 'Stop').forEach((e) => { delete e.turn_id; e.keys = e.keys.filter((x) => x !== 'turn_id') }) },
    (o) => o.log.filter((e) => e.event === 'Stop').every((e) => !('turn_id' in e))],
  ['the marked line after /clear is submitted before SessionStart(clear)', 'claude', ['O1'], (o) => {
    const c = o.log.findIndex((e) => e.event === 'SessionStart' && e.source === 'clear'), [e] = o.log.splice(c, 1)
    const u = o.log.findIndex((x) => x.event === 'UserPromptSubmit' && x.session_id === e.session_id); e.t = o.log[u].t + 1
    o.log.splice(u + 1, 0, e) },
    (o) => { const u = o.log.find((e) => e.event === 'UserPromptSubmit' && e.session_id === sessionOf(o, 'clear')), c = o.log.find((e) => e.event === 'SessionStart' && e.source === 'clear')
      return o.log.indexOf(u) < o.log.indexOf(c) && u.t < c.t },
    (o) => o.log.findIndex((e) => e.event === 'UserPromptSubmit' && e.session_id === sessionOf(o, 'clear')) < o.log.findIndex((e) => e.event === 'SessionStart' && e.source === 'clear')],
  // The old selftest's form of the same case: the entries change places in the log and keep the times they were logged at.
  ['the marked line after /clear is logged before SessionStart(clear), both entries keeping their logged times', 'claude', ['O1'], (o) => {
    const c = o.log.findIndex((e) => e.event === 'SessionStart' && e.source === 'clear'), [e] = o.log.splice(c, 1)
    o.log.splice(o.log.findIndex((x) => x.event === 'UserPromptSubmit' && x.session_id === e.session_id) + 1, 0, e) },
    (o) => o.log.findIndex((e) => e.event === 'UserPromptSubmit' && e.session_id === sessionOf(o, 'clear')) < o.log.findIndex((e) => e.event === 'SessionStart' && e.source === 'clear')],
]

for (const [name, host, want, tamper, proof, asTaken = proof] of TAMPERS) {
  test(`doctorVerdict on the ${host} capture where ${name}: exactly ${want.join(', ')} drift, doctorExit of its rows is 1, and the edit is still in the capture after both calls`, () => {
    const o = copy(caps[host]); tamper(o)
    assert.deepEqual(drifted(o), want)
    assert.equal(doctorExit(doctorVerdict(o)), 1)
    assert.equal(proof(o), true)
  })
  test(`fixture proof: the ${host} capture edited so ${name} carries that fact, and the capture as taken does not`, () => {
    const o = copy(caps[host]); tamper(o)
    assert.equal(proof(o), true)
    assert.equal(asTaken(copy(caps[host])), false)
  })
}

// The codex capture's composer.afterClear is codex-cli 0.160.0's first pane read after a /clear, taken under herdr
// 0.9.3 outside the doctor (the doctor's own capture predates C3): it shows no composer line.
test('fixture proof: the codex capture\'s composer.afterClear is a string with no line starting ›', () => {
  assert.equal(typeof caps.codex.composer.afterClear, 'string')
  assert.equal(caps.codex.composer.afterClear.split('\n').some((l) => l.trim().startsWith('›')), false)
})

for (const host of ['codex', 'claude']) {
  test(`doctorVerdict on the ${host} capture as taken: every row ok, doctorExit of its rows is 0, and those same rows hold one row for each DOCTOR_SIGNALS code${host === 'claude' ? ' not marked codexOnly' : ''}`, () => {
    const rows = doctorVerdict(caps[host])
    const want = Object.keys(DOCTOR_SIGNALS).filter((c) => host === 'codex' || !DOCTOR_SIGNALS[c].codexOnly)
    assert.deepEqual(rows.filter((r) => r.ok !== true), [])
    assert.equal(doctorExit(rows), 0)
    assert.ok(want.length > 0)
    assert.deepEqual(rows.map((r) => r.code).sort(), want.sort())
  })
}

// The summary the doctor prints: its rows, then the hook areas the drive does not exercise, then the verdict, so a
// green run never reads as covering them.
const AREAS = ['PostToolUse', 'SubagentStart', 'SubagentStop', 'SessionEnd sweep', 'PermissionRequest', 'Notification', 'background terminal']
// One summary of both captures, made once and read by every test below, as the old file read one string.
let greenText
const green = () => (greenText ??= fn('doctorSummary')({ codex: doctorVerdict(caps.codex), claude: doctorVerdict(caps.claude) }))

test('doctorSummary on both captures as taken: an H2 row, a "does not exercise" line after the first H2 row, each of AREAS after it, and a last line saying every signal it reads holds', () => {
  const lines = green().split('\n')
  const notEx = lines.findIndex((l) => /does not exercise/.test(l))
  assert.ok(lines.findIndex((l) => /H2/.test(l)) >= 0, green())
  assert.ok(notEx > lines.findIndex((l) => /H2/.test(l)), green())
  for (const a of AREAS) assert.ok(lines.slice(notEx).join('\n').includes(a), a)
  assert.match(lines.at(-1), /every signal it reads holds/)
})

const drift1 = () => { const o = copy(caps.codex); o.pane.agent_status = 'working'; return o }
test('doctorSummary on the codex capture with herdr reporting the pane working, called twice: the first names "drift in codex H1", the second holds "does not exercise", and the capture still reads working after the calls', () => {
  const o = drift1(), summary = fn('doctorSummary')
  assert.match(summary({ codex: doctorVerdict(o) }), /drift in codex H1/)
  assert.match(summary({ codex: doctorVerdict(o) }), /does not exercise/)
  assert.equal(o.pane.agent_status, 'working')
})
test('fixture proof: the codex capture edited to report the pane working reads agent_status working, and the capture as taken does not', () => {
  assert.equal(drift1().pane.agent_status, 'working')
  assert.notEqual(caps.codex.pane.agent_status, 'working')
})

// C3 on a host whose first read after /clear already shows a composer line: the absent path never ran, so the row is
// unobserved (ok null), neither a pass nor a drift: the exit stays 0 when nothing drifts, and the summary marks the row
// and names it in the verdict, so a green run never reads as covering it.
const SHOWN = [['the empty composer', (o) => o.composer.cleared], ['a composer holding text', (o) => o.composer.draft]]
for (const [name, pick] of SHOWN) {
  const shown = () => { const o = copy(caps.codex); o.composer.afterClear = pick(o); return o }
  test(`doctorVerdict on the codex capture whose read right after /clear shows ${name}: C3 ok null, nothing drifts, doctorExit 0, and doctorSummary marks C3 unobs and its last line names "not observed: codex C3", and the read still has a line starting › after the calls`, () => {
    const o = shown(), rows = doctorVerdict(o), c3 = rows.find((r) => r.code === 'C3'), text = fn('doctorSummary')({ codex: rows })
    assert.equal(c3?.ok, null)
    assert.deepEqual(drifted(o), [])
    assert.equal(doctorExit(rows), 0)
    assert.match(text, /^ {2}unobs {2}C3 /m)
    assert.match(text.split('\n').at(-1), /not observed: codex C3/)
    assert.equal(o.composer.afterClear.split('\n').some((l) => l.trim().startsWith('›')), true)
  })
  test(`fixture proof: the codex capture edited so the read right after /clear shows ${name} has a line starting ›, and the capture as taken has none`, () => {
    assert.equal(shown().composer.afterClear.split('\n').some((l) => l.trim().startsWith('›')), true)
    assert.equal(caps.codex.composer.afterClear.split('\n').some((l) => l.trim().startsWith('›')), false)
  })
}
test('doctorSummary on both captures as taken: no row marked unobs and no "not observed:"', () => {
  assert.doesNotMatch(green(), /^ {2}unobs /m)
  assert.doesNotMatch(green(), /not observed:/)
})

// Account identifiers never ship: every file under hooks/ and skills/ is scanned. The planted identifiers are
// built at run time, so this file carries none of them.
const at = (a, b) => [a, b].join('@')
const PLANT = { email: at('owner', 'example.net'), creator: 'user-' + 'Q'.repeat(20), account: 'f'.repeat(8) + '-0000-4000-8000-' + 'f'.repeat(12), org: '0'.repeat(8) + '-1111-4111-8111-' + '1'.repeat(12), tool: ['mcp', 'claude_ai_Gmail', 'authenticate'].join('__') }
const plantedLines = [
  { type: 'session_meta', payload: { creator_user_id: PLANT.creator, creator_account_id: PLANT.account, session_id: 's', cwd: '/x' } },
  { type: 'attachment', attachment: { type: 'session_context', context: { userEmail: `The user's email address is ${PLANT.email}.` } } },
  { type: 'attachment', attachment: { type: 'credential_org', organizationUuid: PLANT.org } },
  { type: 'attachment', attachment: { type: 'deferred_tools_delta', addedNames: ['WebFetch', PLANT.tool] } },
  { type: 'attachment', attachment: { type: 'mcp_instructions_delta', addedNames: ['claude.ai Gmail'], addedBlocks: ['## claude.ai Gmail'] } },
  { type: 'auth', tokens: { account_id: PLANT.account } },
]
const planted = copy(caps.claude)
planted.transcript.text = plantedLines.map((l) => JSON.stringify(l)).join('\n') + '\n' + planted.transcript.text
planted.composer = { screen: `signed in as ${PLANT.email}` }
const plantedText = JSON.stringify(planted, null, 1)
const Q = Object.values(PLANT)
const KEYS = ['creator_user_id', 'creator_account_id', 'userEmail', 'organizationUuid', 'account_id']

test('privateFindings on the claude capture planted with PLANT\'s five identifiers, called once for each value and each of KEYS: each is in a finding, and on its screen the e-mail is', () => {
  const privateFindings = fn('privateFindings')
  for (const v of Q) assert.ok(privateFindings(plantedText).some((x) => x.includes(v)), v)
  for (const k of KEYS) assert.ok(privateFindings(plantedText).some((x) => x.includes(k)), k)
  assert.ok(privateFindings(planted.composer.screen).some((x) => x.includes(PLANT.email)))
})
test('fixture proof: the planted claude capture as JSON holds each PLANT value, "claude.ai Gmail" and each of KEYS', () => {
  assert.equal(Q.length, 5)
  for (const v of Q) assert.ok(plantedText.includes(v), v)
  assert.ok(plantedText.includes('claude.ai Gmail'))
  for (const k of KEYS) assert.ok(plantedText.includes(k), k)
})

// This file's own directory is hooks/ in the repo and the flat copy the mutation gate runs from, which links the
// skills plugin's skills beside it; a missing skills folder fails, so the scan never passes on hooks/ alone.
test('privateFindings on every file under hooks/ and the skills plugin\'s skills/: more than 20 files read, none unreadable but one gone since the listing, no finding', () => {
  const privateFindings = fn('privateFindings')
  const skillsDir = path.join(import.meta.dirname, '..', 'plugins', 'doctrine', 'skills')
  assert.ok(fs.existsSync(skillsDir) && fs.statSync(skillsDir).isDirectory(), `no skills folder at ${skillsDir}`)
  const shipped = [], unread = []
  for (const [top, base] of [['hooks', import.meta.dirname], ['skills', skillsDir]]) {
    for (const f of fs.readdirSync(base, { recursive: true })) {
      const full = path.join(base, String(f))
      try { if (fs.statSync(full).isFile()) shipped.push([`${top}/${f}`, fs.readFileSync(full, 'utf8')]) } catch (e) { if (e.code !== 'ENOENT') unread.push(`${top}/${f}: ${e.code}`) }
    }
  }
  assert.deepEqual(unread, [])
  assert.ok(shipped.length > 20, `${shipped.length} files`)
  assert.deepEqual(shipped.flatMap(([f, t]) => privateFindings(t).map((x) => `${f}: ${x}`)), [])
})

test('doctorRedact on the planted claude capture: privateFindings finds nothing, "claude.ai Gmail" is gone, and doctorVerdict reads it as it reads the planted capture; on each capture as taken doctorVerdict reads it as the capture', () => {
  const doctorRedact = fn('doctorRedact'), privateFindings = fn('privateFindings'), redacted = doctorRedact(planted)
  assert.deepEqual(privateFindings(JSON.stringify(redacted, null, 1)), [])
  assert.equal(JSON.stringify(redacted).includes('claude.ai Gmail'), false)
  assert.equal(JSON.stringify(doctorVerdict(redacted)), JSON.stringify(doctorVerdict(planted)))
  for (const h of ['codex', 'claude']) assert.equal(JSON.stringify(doctorVerdict(doctorRedact(caps[h]))), JSON.stringify(doctorVerdict(caps[h])), h)
})

// A transcript whose JSON lines are indented (a pretty-printed record) is redacted like one whose lines are not.
const indented = copy(planted)
indented.transcript.text = plantedLines.map((l) => '  ' + JSON.stringify(l)).join('\n')
test('doctorRedact on the planted capture whose transcript is plantedLines indented two spaces: the result is not empty and privateFindings finds nothing in it', () => {
  const out = JSON.stringify(fn('doctorRedact')(indented), null, 1)
  assert.equal(typeof out, 'string')
  assert.notEqual(out, '')
  assert.deepEqual(fn('privateFindings')(out), [])
})
test('fixture proof: the indented transcript has no line starting {, and holds each PLANT value', () => {
  assert.doesNotMatch(indented.transcript.text, /^\{/m)
  for (const v of Q) assert.ok(indented.transcript.text.includes(v), v)
})

// A record the drive never writes (a null transcript line, a field of the wrong type) never makes the verdict throw, which
// the doctor would report as cannot-run.
const odd = []
for (const h of ['codex', 'claude']) {
  for (const line of ['null', '[]', '1', '"s"']) { const o = copy(caps[h]); o.transcript.text = `${line}\n${o.transcript.text}`; odd.push([`${h} transcript line ${line}`, o]) }
  for (const k of ['log', 'blocked', 'passed', 'transcript', 'composer', 'pane', 'hookLogs', 'covered', 'stuck']) for (const v of [null, 5, 'x', [], [null]]) { const o = copy(caps[h]); o[k] = v; odd.push([`${h} ${k} ${JSON.stringify(v)}`, o]) }
  const o = copy(caps[h]); o.log = o.log.map((e) => (e.event === 'Stop' ? null : e)); odd.push([`${h} null log entries`, o])
}
test('doctorVerdict on each odd observation (a transcript line null, [], 1 or "s"; each of log, blocked, passed, transcript, composer, pane, hookLogs, covered and stuck null, 5, "x", [] or [null]; Stop log entries null), on both captures: none throws', () => {
  const threw = odd.filter(([, o]) => { try { doctorVerdict(o); return false } catch { return true } }).map(([n]) => n)
  assert.deepEqual(threw, [])
})
test('fixture proof: the odd observations number over 80 and hold a transcript starting "null\\n" and a log of null', () => {
  assert.ok(odd.some(([, o]) => o.transcript?.text?.startsWith?.('null\n')))
  assert.ok(odd.some(([, o]) => o.log === null))
  assert.ok(odd.length > 80)
})

test('fixture proof: TAMPERS, PAYLOAD_TAMPERS, AREAS, SHOWN, PLANT, plantedLines, KEYS and the odd observations are not empty', () => {
  for (const [name, t] of Object.entries({ TAMPERS, PAYLOAD_TAMPERS, AREAS, SHOWN, PLANT: Object.keys(PLANT), plantedLines, KEYS, odd })) assert.ok(t.length > 0, name)
})

test('doctorVerdict on { host: "codex" }: does not throw, and returns one row for each DOCTOR_SIGNALS code, every one ok false', () => {
  // Every read of the return sits inside the guarded call, as the old clause's try held it, so a malformed return fails here.
  let isArray, codes, allFalse
  assert.doesNotThrow(() => { const rows = doctorVerdict({ host: 'codex' }); isArray = Array.isArray(rows); codes = rows.map((r) => r.code).sort(); allFalse = rows.every((r) => r.ok === false) })
  assert.equal(isArray, true)
  assert.deepEqual(codes, Object.keys(DOCTOR_SIGNALS).sort())
  assert.equal(allFalse, true)
})
