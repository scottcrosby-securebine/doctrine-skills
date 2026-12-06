// node:test suite over hooks/dctr-codexhost.mjs: each export tested at its own seam. Pure: values in, values out, no
// tmp dir, no process, no herdr, no file read. Rollouts, payloads, pane reads and process listings are the Codex
// captures in hooks/dctr-codex.fixtures.mjs (a few of them, as their own comments say, captures with parts replaced
// or cut), or inputs built here, each saying what it is: a capture changed in a named way, or a payload, a pane text
// or a listing written by hand, some reduced to the fields a case reads and some malformed on purpose. Each title
// names the input its test hands the export and the answer it asserts; a table row's title is built from the row's
// case name and the answer the row expects. Every object an export returns is compared whole, a background reading's
// pids in pid order. The last section proves, without calling the unit, facts the tests rest on in the captures, at
// least one for each capture used.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as F from './dctr-codex.fixtures.mjs'
import {
  hostOf, seatTranscriptPath, clearSweepSkip, clearSweepTargets, shellSessionId, codexShell, gateWaits, codexEntry,
  readCodexUsage, CODEX_RESUME_LINE, composerIdle, composerLine, codexAborted, codexUnderClaude, UNDER_CLAUDE_WHY,
  codexTurnState, codexAncestor, codexBackground, codexObservations, watchedTurn, WATCH_TIMES, watchStep,
} from './dctr-codexhost.mjs'

// A table's rows inside a test, failing when the table is emptied.
const rows = (t) => { const r = Array.isArray(t) ? t : Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
// A module-scope case table: its own test fails when it is emptied, so an empty table trips a test, not the load.
const table = (name, t) => { test(`the ${name} table holds at least one case`, () => rows(t)); return t }
// A value as a title shows it; a key holding undefined is shown, since the assertion requires it.
const show = (v) => (typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v, (k, x) => (x === undefined && k ? '<undefined>' : x)) ?? String(v))
const text = (...ls) => ls.flat(Infinity).join('\n') + '\n'
const J = (l) => JSON.parse(l)

// ---------------------------------------------------------------- payloads

// Written by hand: a Codex seat's rollout path and the payloads naming it, shaped as Codex 0.156.1 hands them
// (dctr-seat.codex.selftest.mjs), and Claude Code payloads in the shape it hands them.
const SEAT_ROLLOUT = '/home/u/.codex/sessions/2026/09/28/rollout-2026-09-28T13-01-37-01a0e81b-4af7-7330-a113-bad47ba77c3e.jsonl'
const PARENT_ROLLOUT = '/home/u/.codex/sessions/2026/09/28/rollout-2026-09-28T13-00-02-01a0e81a-0000-7000-8000-000000000000.jsonl'
const AGENT = '01a0e81b-4af7-7330-a113-bad47ba77c3e'
const CODEX_START = { session_id: 's', transcript_path: SEAT_ROLLOUT, hook_event_name: 'SubagentStart', agent_id: AGENT, agent_type: 'default' }
const CODEX_STOP = { session_id: 's', transcript_path: PARENT_ROLLOUT, agent_transcript_path: SEAT_ROLLOUT, hook_event_name: 'SubagentStop', agent_id: AGENT, agent_type: 'default' }
const CLAUDE_T = '/home/u/.claude/projects/-proj/4a9392da-bd72-4f3f-9e18-76a56c437909.jsonl'
const CLAUDE_START = { hook_event_name: 'SubagentStart', session_id: 's1', agent_id: 'ad1a7dbb0d453a08d', agent_type: 'Explore', transcript_path: CLAUDE_T }
const CLAUDE_CLEAR = { session_id: 'c1a0de00-0000-4000-8000-000000000001', transcript_path: CLAUDE_T, hook_event_name: 'SessionStart', source: 'clear' }

const HOST_OF = [
  ['the Codex main-session PostToolUse capture', F.POST_MAIN, 'codex'],
  ['the Codex SessionStart clear capture', F.SS_CLEAR, 'codex'],
  ['a Codex SubagentStop naming the parent\'s rollout', CODEX_STOP, 'codex'],
  ['a Claude Code transcript path', CLAUDE_START, 'claude'],
  ['a path whose directory, not its file, starts rollout-', { transcript_path: '/x/rollout-1/t.jsonl' }, 'claude'],
  ['a payload with no transcript_path', {}, 'claude'],
  ['null', null, 'claude'],
]
for (const [name, p, want] of table('HOST_OF', HOST_OF)) {
  test(`hostOf: ${name} is ${want}`, () => assert.equal(hostOf(p), want))
}

const SEAT_PATH = [
  ['a Codex SubagentStart', CODEX_START, SEAT_ROLLOUT],
  ['a Codex SubagentStop, read from agent_transcript_path', CODEX_STOP, SEAT_ROLLOUT],
  ['a Claude Code SubagentStart, derived from the parent', CLAUDE_START, '/home/u/.claude/projects/-proj/4a9392da-bd72-4f3f-9e18-76a56c437909/subagents/agent-ad1a7dbb0d453a08d.jsonl'],
  ['a Claude Code SubagentStop with agent_transcript_path', { ...CLAUDE_START, hook_event_name: 'SubagentStop', agent_transcript_path: '/a.jsonl' }, '/a.jsonl'],
  ['a Claude Code payload with no agent_id', { transcript_path: CLAUDE_T }, null],
  ['null', null, null],
]
for (const [name, p, want] of table('SEAT_PATH', SEAT_PATH)) {
  test(`seatTranscriptPath: ${name} is ${show(want)}`, () => assert.equal(seatTranscriptPath(p), want))
}

const CLEAR_SKIP = [
  ['the Codex SessionStart clear capture', F.SS_CLEAR, null],
  ['the Codex SessionStart compact capture', F.SS_COMPACT, 'source is compact, not clear'],
  ['the Codex SessionStart startup capture', F.SS_STARTUP, 'source is startup, not clear'],
  ['a Codex clear carrying agent_id', { ...F.SS_CLEAR, agent_id: AGENT }, 'a subagent event'],
  ['the Codex PostToolUse capture', F.POST_MAIN, 'not a SessionStart event (PostToolUse)'],
  ['a Claude Code SessionStart clear', CLAUDE_CLEAR, 'not a Codex session; Claude Code sweeps on SessionEnd'],
]
for (const [name, p, want] of table('CLEAR_SKIP', CLEAR_SKIP)) {
  test(`clearSweepSkip: ${name} is ${show(want)}`, () => assert.equal(clearSweepSkip(p), want))
}

const OLD = '01a0e81f-1c1d-7422-9a0f-af38eabd85cc', NEW = '01a0e820-6ccd-75b2-a378-924782ef350d'
const SESSIONS = [
  { id: OLD, seats: [{ agent: 'dctr-default-1', sessionPane: 'w1:p1' }] },
  { id: 'another-pane', seats: [{ agent: 'dctr-default-1', sessionPane: 'w1:p9' }] },
  { id: 'two-markers', seats: [{ agent: 'dctr-gate-1' }, { agent: 'dctr-default-2', sessionPane: 'w1:p1' }] },
  { id: NEW, seats: [{ agent: 'dctr-default-1', sessionPane: 'w1:p1' }] },
  { id: 'no-pane-recorded', seats: [{ agent: 'dctr-default-1' }] },
  { id: 'no-seats' },
  null,
]
const SWEEP = [
  ['six sessions and a null entry, pane w1:p1, new session NEW', SESSIONS, NEW, 'w1:p1', [OLD, 'two-markers']],
  ['six sessions and a null entry, pane w1:p9, new session NEW', SESSIONS, NEW, 'w1:p9', ['another-pane']],
  ['six sessions and a null entry, pane w1:p1, new session OLD', SESSIONS, OLD, 'w1:p1', ['two-markers', NEW]],
  ['six sessions and a null entry, no pane', SESSIONS, NEW, undefined, []],
  ['six sessions and a null entry, an empty pane id', SESSIONS, NEW, '', []],
  ['no session list, pane w1:p1', undefined, NEW, 'w1:p1', []],
]
for (const [name, sessions, id, pane, want] of table('SWEEP', SWEEP)) {
  test(`clearSweepTargets, ${name}: ${show(want)}`, () => assert.deepEqual(clearSweepTargets(sessions, id, pane), want))
}

// ---------------------------------------------------------------- the shell's environment

const SHELL = [
  ['Claude Code\'s id beside Codex\'s', { CLAUDE_CODE_SESSION_ID: 'c', CODEX_SESSION_ID: 'x' }, 'c', false],
  ['Codex\'s id alone', { CODEX_SESSION_ID: 'x' }, 'x', true],
  ['an empty Claude Code id beside Codex\'s', { CLAUDE_CODE_SESSION_ID: '', CODEX_SESSION_ID: 'x' }, 'x', true],
  ['Claude Code\'s id alone', { CLAUDE_CODE_SESSION_ID: 'c' }, 'c', false],
  ['an empty Codex id', { CODEX_SESSION_ID: '' }, null, false],
  ['neither', {}, null, false],
]
for (const [name, env, id, shell] of table('SHELL', SHELL)) {
  test(`shellSessionId and codexShell: ${name} is ${show(id)} and ${shell}`, () => assert.deepEqual([shellSessionId(env), codexShell(env)], [id, shell]))
}

const UNDER = [
  ['a Codex payload with CLAUDE_CODE_SESSION_ID', { CLAUDE_CODE_SESSION_ID: 'c' }, 'codex', true],
  ['a Codex payload without it', {}, 'codex', false],
  ['a Codex payload with it empty', { CLAUDE_CODE_SESSION_ID: '' }, 'codex', false],
  ['a Claude Code payload with it', { CLAUDE_CODE_SESSION_ID: 'c' }, 'claude', false],
  ['no environment', undefined, 'codex', false],
]
for (const [name, env, host, want] of table('UNDER', UNDER)) {
  test(`codexUnderClaude: ${name} is ${want}`, () => assert.equal(codexUnderClaude(env, host), want))
}
test('UNDER_CLAUDE_WHY is the stand-down reason the hooks log', () =>
  assert.equal(UNDER_CLAUDE_WHY, 'a Codex process under a Claude Code session (CLAUDE_CODE_SESSION_ID set), whose own hooks own its pane and record'))

const GATE_WAITS = [
  ['the sandbox as PID 1 with its arguments', 'codex-linux-sandbox\0--sandbox-policy-cwd\0/w\0', true],
  ['the sandbox by its full path', '/usr/lib/codex/codex-linux-sandbox\0', true],
  ['an init', '/sbin/init\0splash\0', false],
  ['a codex CLI as PID 1', '/usr/bin/codex\0exec\0', false],
  ['the sandbox named only as an argument', 'bash\0-c\0codex-linux-sandbox --x\0', false],
  ['an empty read', '', false],
  ['no read', null, false],
]
for (const [name, cmdline, want] of table('GATE_WAITS', GATE_WAITS)) {
  test(`gateWaits: ${name} is ${want}`, () => assert.equal(gateWaits(cmdline), want))
}

// ---------------------------------------------------------------- codexEntry

const userItems = (lines) => lines.map(J).filter((e) => e.payload?.type === 'message' && e.payload.role === 'user')
// Derived: a user message item with its content_item_kinds labels removed, as a rollout that does not label items writes it.
const unlabelled = (e) => { const { internal_chat_message_metadata_passthrough: _m, ...payload } = e.payload; return { ...e, payload } }
const userText = (e) => e.payload.content.map((c) => c.text).join('')
// Derived: an item with its content replaced by one text part.
const withText = (e, t) => ({ ...e, payload: { ...e.payload, content: [{ type: 'input_text', text: t }] } })
const entryOf = (e, isMeta) => [{ type: e.payload.role, timestamp: e.timestamp, message: { content: [{ type: 'text', text: userText(e) }] }, isMeta }]
const [envCtx, prompt] = userItems(F.TUI_TURN), [agentsMd, asked] = userItems(F.AGENTS_MD_TURN), [task] = userItems(F.TASK_TYPED), [resume] = userItems(F.RESUME_ABORTED)
const ENTRY_META = [
  ['TUI_TURN\'s environment context (no user.text label)', envCtx, true],
  ['TUI_TURN\'s typed prompt', prompt, false],
  ['AGENTS_MD_TURN\'s AGENTS.md block, which opens with no tag', agentsMd, true],
  ['AGENTS_MD_TURN\'s typed question', asked, false],
  ['TASK_TYPED\'s typed prompt opening with a <task> tag', task, false],
  ['RESUME_ABORTED\'s typed resume line', resume, true],
  ['the environment context unlabelled, by its tag', unlabelled(envCtx), true],
  ['the typed prompt unlabelled', unlabelled(prompt), false],
  ['the <task> prompt unlabelled, by its tag', unlabelled(task), true],
  ['the AGENTS.md block unlabelled, which opens with no tag', unlabelled(agentsMd), false],
  ['the environment context unlabelled behind a newline, by its tag', withText(unlabelled(envCtx), `\n  ${userText(envCtx)}`), true],
  ['the typed resume line with a trailing newline', withText(resume, `${userText(resume)}\n`), true],
  ['the typed resume line with text after it', withText(resume, `${userText(resume)} now`), false],
]
for (const [name, e, meta] of table('ENTRY_META', ENTRY_META)) {
  test(`codexEntry: ${name} is one user entry with isMeta ${meta}`, () => assert.deepEqual(codexEntry(e), entryOf(e, meta)))
}
const assistantItem = F.TUI_TURN.map(J).findLast((e) => e.payload?.role === 'assistant')
test('codexEntry: TUI_TURN\'s last assistant message is one assistant entry reading alpha with isMeta false', () =>
  assert.deepEqual(codexEntry(assistantItem), [{ type: 'assistant', timestamp: assistantItem.timestamp, message: { content: [{ type: 'text', text: 'alpha' }] }, isMeta: false }]))
const NOT_ENTRIES = [
  ['API_ERROR\'s developer message', F.API_ERROR.map(J).find((e) => e.payload?.role === 'developer')],
  ['TUI_TURN\'s custom tool call', F.TUI_TURN.map(J).find((e) => e.payload?.type === 'custom_tool_call')],
  ['TUI_TURN\'s token_count event', F.TUI_TURN.map(J).find((e) => e.payload?.type === 'token_count')],
  ['TUI_TURN\'s task_complete event', F.TUI_TURN.map(J).find((e) => e.payload?.type === 'task_complete')],
  ['null', null],
]
for (const [name, e] of table('NOT_ENTRIES', NOT_ENTRIES)) {
  test(`codexEntry: ${name} is no entry`, () => assert.deepEqual(codexEntry(e), []))
}
test('codexEntry: TUI_TURN\'s typed prompt split into two text parts and an image part is one entry whose text joins the two with nothing between', () => {
  const t = userText(prompt), split = { ...prompt, payload: { ...prompt.payload, content: [{ type: 'input_text', text: t.slice(0, 9) }, { type: 'input_image', image_url: 'x' }, { type: 'input_text', text: t.slice(9) }] } }
  assert.deepEqual(codexEntry(split), entryOf(prompt, false))
})
test('codexEntry: a user message whose content is not an array is one entry with empty text, isMeta false', () =>
  assert.deepEqual(codexEntry({ type: 'response_item', timestamp: 't', payload: { type: 'message', role: 'user', content: 'x' } }),
    [{ type: 'user', timestamp: 't', message: { content: [{ type: 'text', text: '' }] }, isMeta: false }]))

// ---------------------------------------------------------------- readCodexUsage

const READING = { used: 17503, uuid: '2026-09-28T18:52:52.673Z', at: '2026-09-28T18:52:52.673Z', window: 258400 }
// RUN3 up to the first PostToolUse hook's marker: what that hook saw on disk, no token_count yet (probe A2).
const firstPost = F.RUN3.slice(0, F.RUN3.findIndex((l) => l.includes('POST-MARKER')))
// Derived: TUI_TURN's token_counts with model_context_window removed, then set to zero.
const noWindow = F.TUI_TURN.map((l) => l.replace(/,"model_context_window":258400/, ''))
const zeroWindow = F.TUI_TURN.map((l) => l.replace(/"model_context_window":258400/, '"model_context_window":0'))
// Derived: TUI_TURN's last token_count line alone, its timestamp removed.
const noStamp = [JSON.stringify((({ timestamp: _t, ...e }) => e)(J(F.TUI_TURN.findLast((l) => l.includes('"token_count"')))))]
const nextAt = J(F.TUI_NEXT.findLast((l) => l.includes('"token_count"'))).timestamp
const USAGE = [
  ['TUI_TURN', text(F.TUI_TURN), null, READING],
  ['TUI_TURN with the latch at its last token_count', text(F.TUI_TURN), READING.uuid, { unknown: 'stale' }],
  ['TUI_TURN with the latch at an earlier timestamp', text(F.TUI_TURN), '2026-09-28T18:52:50.867Z', READING],
  ['TUI_TURN then TUI_COMPACT\'s zero-input token_count', text(F.TUI_TURN, F.TUI_COMPACT[3]), null, READING],
  ['TUI_TURN, TUI_COMPACT and TUI_NEXT', text(F.TUI_TURN, F.TUI_COMPACT, F.TUI_NEXT), null, { used: 17501, uuid: nextAt, at: nextAt, window: 258400 }],
  ['RUN3 before its first token_count', text(firstPost), null, { unknown: 'none' }],
  ['TUI_TURN\'s first ten lines and a token_count cut mid-line', text(F.TUI_TURN.slice(0, 10), F.TUI_TURN[10].slice(0, 90)), null, { unknown: 'unparseable' }],
  ['TUI_TURN then a line that does not parse', text(F.TUI_TURN, '{"type":'), null, READING],
  ['TUI_TURN with no model_context_window', text(noWindow), null, { ...READING, window: null }],
  ['TUI_TURN with a model_context_window of zero', text(zeroWindow), null, { ...READING, window: null }],
  ['an empty rollout', '', null, { unknown: 'none' }],
  ['TUI_TURN\'s last token_count with no timestamp, no latch', text(noStamp), null, { used: 17503, uuid: undefined, at: null, window: 258400 }],
  ['TUI_TURN\'s last token_count with no timestamp, the latch undefined', text(noStamp), undefined, { used: 17503, uuid: undefined, at: null, window: 258400 }],
]
for (const [name, t, last, want] of table('USAGE', USAGE)) {
  test(`readCodexUsage: ${name} is ${show(want)}`, () => assert.deepEqual(readCodexUsage(t, last), want))
}

test('CODEX_RESUME_LINE is $doctrine:doctrine-resume with the not-a-ruling argument', () =>
  assert.equal(CODEX_RESUME_LINE, '$doctrine:doctrine-resume (typed by doctrine auto-cycle, not a ruling)'))

// ---------------------------------------------------------------- composerIdle and composerLine

// Derived from the 0.160.0 captures: a prompt answered above the composer; the composer holding a draft before the
// /clear; an interrupted resume above a composer holding `c`; the new chat's splash cut above its composer line.
const SUBMITTED = F.PANE_0160_CLEARED.replace('› Ask Codex to do anything', '› hello there\n\n• Hi.\n\n› Ask Codex to do anything')
const DRAFT_BEFORE = F.PANE_0160_BEFORE.replace('› Ask Codex to do anything', '› my own draft')
const RETRY_PANE = (c) => F.PANE_0160_CLEARED.replace('› Ask Codex to do anything', `› ${CODEX_RESUME_LINE}\n\n\n${F.INTERRUPTED_LINE}\n\n\n› ${c}`)
const SPLASH_0160 = F.PANE_0160_CLEARED.slice(0, F.PANE_0160_CLEARED.indexOf('› Ask Codex to do anything'))
const COMPOSER = [
  ['NARROW_BEFORE (0.156.1)', F.NARROW_BEFORE, true, 'Ask Codex to do anything'],
  ['NARROW_AFTER (0.156.1)', F.NARROW_AFTER, true, 'Ask Codex to do anything'],
  ['NARROW_R18 (0.156.1)', F.NARROW_R18, true, 'Ask Codex to do anything'],
  ['CLEAR_SCREEN (0.156.1)', F.CLEAR_SCREEN, true, 'Ask Codex to do anything'],
  ['PANE_0160_BEFORE', F.PANE_0160_BEFORE, true, 'Ask Codex to do anything'],
  ['PANE_0160_CLEARED', F.PANE_0160_CLEARED, true, 'Ask Codex to do anything'],
  ['a prompt answered above the placeholder', SUBMITTED, true, 'Ask Codex to do anything'],
  ['an interrupted resume above the follow-up placeholder', RETRY_PANE('Ask a follow-up question'), true, 'Ask a follow-up question'],
  ['an interrupted resume above a bare › and a blank line', RETRY_PANE(''), true, ''],
  ['PANE_0160_DRAFT', F.PANE_0160_DRAFT, false, 'draft text typed after clear, not'],
  ['a draft before the /clear', DRAFT_BEFORE, false, 'my own draft'],
  ['a draft under an interrupted resume', RETRY_PANE('my own draft'), false, 'my own draft'],
  ['PANE_0160_DRAFT_BLANKFIRST, a bare › with the draft below', F.PANE_0160_DRAFT_BLANKFIRST, false, ''],
  ['PANE_0160_BLANK, the read right after a /clear', F.PANE_0160_BLANK, 'absent', null],
  ['the splash before its composer is drawn', SPLASH_0160, 'absent', null],
  ['a working pane with no › line', '• working\n', 'absent', null],
  ['no read (null)', null, null, null],
  ['no read (undefined)', undefined, null, null],
]
for (const [name, pane, idle, line] of table('COMPOSER', COMPOSER)) {
  test(`composerIdle and composerLine: ${name} is ${show(idle)} and ${show(line)}`, () => assert.deepEqual([composerIdle(pane), composerLine(pane)], [idle, line]))
}

// ---------------------------------------------------------------- codexAborted, codexTurnState, watchedTurn

const ABORTED = [
  ['RESUME_ABORTED', text(F.RESUME_ABORTED), true],
  ['ESC_ABORTED', text(F.ESC_ABORTED), true],
  ['TUI_TURN', text(F.TUI_TURN), false],
  ['API_ERROR', text(F.API_ERROR), false],
  ['an empty rollout', '', false],
  ['no read', null, null],
]
for (const [name, t, want] of table('ABORTED', ABORTED)) {
  test(`codexAborted: ${name} is ${show(want)}`, () => assert.equal(codexAborted(t), want))
}

// Derived: TUI_TURN with its final answer ending in the ready line.
const readyTurn = F.TUI_TURN.map((l) => l.replace('"last_agent_message":"alpha"', '"last_agent_message":"handed off\\nauto-cycle: ready"'))
const TURN_STATE = [
  ['TUI_TURN', text(F.TUI_TURN), { ended: true, error: null, lastMessage: 'alpha' }],
  ['TUI_TURN cut before its end', text(F.TUI_TURN.slice(0, 12)), { ended: false, error: null, lastMessage: null }],
  ['API_ERROR', text(F.API_ERROR), { ended: true, error: 'internal_server_error', lastMessage: null }],
  ['API_ERROR then TUI_NEXT\'s whole turn', text(F.API_ERROR, F.TUI_NEXT), { ended: true, error: null, lastMessage: J(F.TUI_NEXT.at(-1)).payload.last_agent_message }],
  ['API_ERROR then TUI_NEXT cut after its prompt', text(F.API_ERROR, F.TUI_NEXT.slice(0, 4)), { ended: false, error: null, lastMessage: null }],
  ['RESUME_ABORTED', text(F.RESUME_ABORTED), { ended: true, error: null, lastMessage: null }],
  ['TUI_TURN with the ready line', text(readyTurn), { ended: true, error: null, lastMessage: 'handed off\nauto-cycle: ready' }],
  ['TUI_TURN then a line that does not parse', text(F.TUI_TURN, '{"type":'), { ended: true, error: null, lastMessage: 'alpha' }],
  ['TUI_TURN then its environment context again, a message nobody typed', text(F.TUI_TURN, F.TUI_TURN[1]), { ended: true, error: null, lastMessage: 'alpha' }],
  ['no read', null, { ended: false, error: null, lastMessage: null }],
]
for (const [name, t, want] of table('TURN_STATE', TURN_STATE)) {
  test(`codexTurnState: ${name} is ${show(want)}`, () => assert.deepEqual(codexTurnState(t), want))
}
// Derived: a task_complete whose error carries only a message, and one whose error is an empty object.
const errored = (err) => text(F.TUI_TURN.slice(0, -1), JSON.stringify({ ...J(F.TUI_TURN.at(-1)), payload: { ...J(F.TUI_TURN.at(-1)).payload, error: err } }))
const ERRORS = [
  ['codex_error_info beside a message', { codex_error_info: 'rate_limited', message: 'm' }, 'rate_limited'],
  ['a message alone', { message: 'upstream reset' }, 'upstream reset'],
  ['an empty object', {}, 'unknown'],
]
for (const [name, err, want] of table('ERRORS', ERRORS)) {
  test(`codexTurnState: TUI_TURN ending in a task_complete whose error is ${name} is ended, error ${show(want)}, last message alpha`, () =>
    assert.deepEqual(codexTurnState(errored(err)), { ended: true, error: want, lastMessage: 'alpha' }))
}

const WATCHED = [
  ['TUI_TURN without its first three lines', text(F.TUI_TURN.slice(3)), { ended: true, newTurn: false }],
  ['TUI_TURN lines 4 to 10, before its end', text(F.TUI_TURN.slice(3, 10)), { ended: false, newTurn: false }],
  ['TUI_TURN without its first three lines, then TUI_COMPACT\'s task_started alone', text(F.TUI_TURN.slice(3), F.TUI_COMPACT[0]), { ended: true, newTurn: true }],
  ['RESUME_ABORTED, ended by turn_aborted', text(F.RESUME_ABORTED), { ended: true, newTurn: false }],
  ['TUI_TURN whole, its task_started before the end', text(F.TUI_TURN), { ended: true, newTurn: false }],
  ['no read', null, { ended: false, newTurn: false }],
]
for (const [name, t, want] of table('WATCHED', WATCHED)) {
  test(`watchedTurn: ${name} is ${show(want)}`, () => assert.deepEqual(watchedTurn(t), want))
}

// ---------------------------------------------------------------- codexAncestor and codexBackground

// probe P-PROC's listings, one per Stop, in both postures: work runs under the TTY, PROC and CELL captures, none
// under IDLE and the _GONE captures taken after each exited.
const CAPS = [['BYPASS', F.PROC_BYPASS], ['WS', F.PROC_WS]].flatMap(([post, caps]) => Object.entries(caps).map(([k, c]) => [`PROC_${post}.${k}`, c]))
const codexOf = (c) => c.listing.procs.find((p) => /\/bin\/codex$/.test(p.argv0) && p.argv0.split('/').at(-1) === 'codex')
// The processes carrying a CODEX_SESSION_ID, in pid order; codexBackground's pids are compared in that order too.
const workOf = (c) => c.listing.procs.filter((p) => p.session).map((p) => p.pid).sort((a, b) => a - b)
// The return compared whole against `want`, its pids taken in pid order: the same keys and types as want, pids an array.
const bgEqual = (r, want) => {
  assert.ok(Array.isArray(r?.pids), 'pids is not an array')
  assert.deepEqual({ ...r, pids: [...r.pids].sort((a, b) => a - b) }, want)
  assert.deepEqual(r, { ...want, pids: [...r.pids] })
}
for (const [name, c] of table('CAPS', CAPS)) {
  const pid = codexOf(c).pid
  test(`codexAncestor: ${name} from the hook's pid is the native codex binary, pid ${pid}`, () => assert.deepEqual(codexAncestor(c.listing, c.self), { pid, start: null }))
  const running = /\.(TTY|PROC|CELL)$/.test(name)
  test(`codexBackground: ${name} reads ${running ? 'work running' : 'no work'}`, () =>
    bgEqual(codexBackground(c.listing, { pid, start: null }), { running, unknown: null, pids: running ? workOf(c) : [] }))
}

const L = F.PROC_BYPASS.TTY.listing, C = { pid: codexOf(F.PROC_BYPASS.TTY).pid, start: null }
const LOOP = workOf(F.PROC_BYPASS.TTY)
const edit = (lst, f) => ({ procs: lst.procs.map((p) => f(p) ?? p) })
// Derived from the workspace-write capture: a process under the sandbox's codex-linux-sandbox, whose Codex is above it.
const wsT = F.PROC_WS.TTY, inner = wsT.listing.procs.find((p) => p.argv0 === 'codex-linux-sandbox')
const underSandbox = { procs: [...wsT.listing.procs, { pid: 1e9, ppid: inner.pid, state: 'R', start: null, argv0: 'node', session: '' }] }
const ANCESTOR = [
  ['a process under the sandbox\'s codex-linux-sandbox', underSandbox, 1e9, { pid: codexOf(wsT).pid, start: null }],
  ['a hook under a node launcher under init, no codex', { procs: [{ pid: 6, ppid: 5, argv0: 'sh' }, { pid: 5, ppid: 1, argv0: 'node' }, { pid: 1, ppid: 0, argv0: '/sbin/init' }] }, 6, null],
  ['a pid not in the listing', L, 999999999, null],
  ['a codex parent carrying its start time', { procs: [{ pid: 9, ppid: 8, argv0: 'sh' }, { pid: 8, ppid: 1, argv0: '/opt/codex', start: 42 }] }, 9, { pid: 8, start: 42 }],
  ['a parent loop with no codex', { procs: [{ pid: 9, ppid: 8, argv0: 'sh' }, { pid: 8, ppid: 7, argv0: 'a' }, { pid: 7, ppid: 8, argv0: 'b' }] }, 9, null],
  ['no listing', undefined, 9, null],
  ['a pid that is itself codex, under a node launcher', { procs: [{ pid: 9, ppid: 8, argv0: '/opt/codex' }, { pid: 8, ppid: 1, argv0: 'node' }] }, 9, null],
]
for (const [name, listing, pid, want] of table('ANCESTOR', ANCESTOR)) {
  test(`codexAncestor: ${name} is ${show(want)}`, () => assert.deepEqual(codexAncestor(listing, pid), want))
}

// Derived from PROC_BYPASS.TTY: the Codex process's start set to 777, then to a later 778; the loop a zombie; the loop's environment
// unreadable, then only its second process's; the loop reparented to pid 1.
const started = edit(L, (p) => (p.pid === C.pid ? { ...p, start: 777 } : null))
const later = edit(L, (p) => (p.pid === C.pid ? { ...p, start: 778 } : null))
const zombie = edit(L, (p) => (LOOP.includes(p.pid) ? { ...p, state: 'Z' } : null))
const blind = edit(L, (p) => (LOOP.includes(p.pid) ? { ...p, session: null } : null))
const halfBlind = edit(L, (p) => (p.pid === LOOP[1] ? { ...p, session: null } : null))
const detached = edit(L, (p) => (LOOP.includes(p.pid) ? { ...p, ppid: 1 } : null))
const unknown = (why) => ({ running: true, unknown: why, pids: [] })
const BACKGROUND = [
  ['no listing, the TTY Codex', undefined, C, unknown('no process listing')],
  ['a listing that failed, the TTY Codex', { error: '/proc could not be read (ENOENT)' }, C, unknown('/proc could not be read (ENOENT)')],
  ['PROC_BYPASS.TTY, no Codex process', L, null, unknown('no Codex process above the hook')],
  ['PROC_BYPASS.TTY, a Codex pid not in the listing', L, { pid: 999999999, start: null }, unknown('the Codex process is gone')],
  ['PROC_BYPASS.TTY, the Codex process at the start it was found with', started, { ...C, start: 777 }, { running: true, unknown: null, pids: LOOP }],
  ['PROC_BYPASS.TTY, the Codex process found with no start, the listing knowing one', started, C, { running: true, unknown: null, pids: LOOP }],
  ['PROC_BYPASS.TTY, the Codex pid reused by a later process, found at start 777, listed at 778', later, { ...C, start: 777 }, unknown('the Codex process is gone')],
  ['PROC_BYPASS.TTY, a found start beside a listing with none', L, { ...C, start: 778 }, { running: true, unknown: null, pids: LOOP }],
  ['PROC_BYPASS.TTY, the loop a zombie', zombie, C, { running: false, unknown: null, pids: [] }],
  ['PROC_BYPASS.TTY, the loop\'s environment unreadable', blind, C, unknown(`the environment of process ${LOOP[0]} could not be read`)],
  ['PROC_BYPASS.TTY, one loop process readable beside one unreadable', halfBlind, C, { running: true, unknown: null, pids: [LOOP[0]] }],
  ['PROC_BYPASS.TTY, the loop reparented to pid 1', detached, C, { running: false, unknown: null, pids: [] }],
]
for (const [name, listing, codex, want] of table('BACKGROUND', BACKGROUND)) {
  test(`codexBackground, ${name}: ${show(want)}`, () => bgEqual(codexBackground(listing, codex), want))
}

// Standards R4-N2. Derived: a bypass capture with an inherited CODEX_SESSION_ID ('outer') on the hook, Codex and
// codex-code-mode-host, as a Codex launched with the variable set passes it on; the commands keep the session's own.
const ISID = '01a0ea6f-1c15-7372-a6fa-ded272b978f2' // the session id P-PROC's bypass captures carry on the commands Codex ran
const inherit = (c) => ({ procs: c.listing.procs.map((p) => (p.session === ISID ? p : p.pid === c.self || /codex(-code-mode-host)?$/.test(p.argv0) ? { ...p, session: 'outer' } : p)) })
const INHERITED = [
  ['PROC_BYPASS.IDLE, inherited outer', F.PROC_BYPASS.IDLE, inherit(F.PROC_BYPASS.IDLE), { inherited: 'outer', session: ISID }, { running: false, unknown: null, pids: [] }],
  ['PROC_BYPASS.TTY_GONE, inherited outer', F.PROC_BYPASS.TTY_GONE, inherit(F.PROC_BYPASS.TTY_GONE), { inherited: 'outer', session: ISID }, { running: false, unknown: null, pids: [] }],
  ['PROC_BYPASS.TTY, inherited outer', F.PROC_BYPASS.TTY, inherit(F.PROC_BYPASS.TTY), { inherited: 'outer', session: ISID }, { running: true, unknown: null, pids: LOOP }],
  ['PROC_BYPASS.TTY, inherited equal to the session\'s', F.PROC_BYPASS.TTY, F.PROC_BYPASS.TTY.listing, { inherited: ISID, session: ISID }, { running: true, unknown: null, pids: LOOP }],
  ['PROC_BYPASS.IDLE with outer, own not given', F.PROC_BYPASS.IDLE, inherit(F.PROC_BYPASS.IDLE), undefined, { running: true, unknown: null, pids: inherit(F.PROC_BYPASS.IDLE).procs.filter((p) => p.session === 'outer' && p.argv0.split('/').at(-1) !== 'codex').map((p) => p.pid).sort((a, b) => a - b) }],
]
for (const [name, c, listing, own, want] of table('INHERITED', INHERITED)) {
  test(`codexBackground: ${name}: ${show(want)}`, () => bgEqual(codexBackground(listing, { pid: codexOf(c).pid, start: null }, own), want))
}

// ---------------------------------------------------------------- codexObservations

// The procs argument as hooks/dctr-watch.mjs builds it: the listing, the session's Codex, the inherited id, the session.
const procsOf = (c) => ({ listing: c.listing, codex: { pid: codexOf(c).pid, start: null }, inherited: undefined, session: ISID })
const LIVE = procsOf(F.PROC_BYPASS.TTY), NOBG = procsOf(F.PROC_BYPASS.TTY_GONE)
const obsOf = (o) => ({ backgroundRunning: false, backgroundUnknown: null, apiError: null, idle: false, ...o })
const OBSERVATIONS = [
  ['TUI_TURN, herdr done, no work', F.TUI_TURN, 'done', NOBG, obsOf({ idle: true })],
  ['TUI_TURN, herdr idle, no work', F.TUI_TURN, 'idle', NOBG, obsOf({ idle: true })],
  ['TUI_TURN, no herdr reading, no work', F.TUI_TURN, null, NOBG, obsOf({ idle: true })],
  ['TUI_TURN, herdr status undefined, no work', F.TUI_TURN, undefined, NOBG, obsOf({ idle: true })],
  ['TUI_TURN, herdr working, no work', F.TUI_TURN, 'working', NOBG, obsOf()],
  ['TUI_TURN, herdr blocked, no work', F.TUI_TURN, 'blocked', NOBG, obsOf()],
  ['TUI_TURN, herdr status unknown (a failed pane lookup), no work', F.TUI_TURN, 'unknown', NOBG, obsOf()],
  ['TUI_TURN, herdr done, the tty loop running', F.TUI_TURN, 'done', LIVE, obsOf({ backgroundRunning: true })],
  ['TUI_TURN with the ready line, herdr done, no work', readyTurn, 'done', NOBG, obsOf()],
  ['TUI_TURN cut before its end, herdr done, no work', F.TUI_TURN.slice(0, 12), 'done', NOBG, obsOf()],
  ['API_ERROR, herdr idle, no work', F.API_ERROR, 'idle', NOBG, obsOf({ apiError: 'internal_server_error' })],
  ['API_ERROR then TUI_NEXT, herdr done, no work', [F.API_ERROR, F.TUI_NEXT], 'done', NOBG, obsOf({ idle: true })],
  ['B5 run 1\'s cell reporting running forever, herdr done, no work', [F.CELL_RUNNING, F.CELL_DONE], 'done', NOBG, obsOf({ idle: true })],
  ['B5 run 1\'s cell, herdr done, the tty loop running', [F.CELL_RUNNING, F.CELL_DONE], 'done', LIVE, obsOf({ backgroundRunning: true })],
  ['BG_RUNNING, herdr done, no work', F.BG_RUNNING, 'done', NOBG, obsOf({ idle: true })],
  ['TUI_TURN, herdr done, PROC_BYPASS.IDLE with the inherited id outer on the hook and Codex\'s helpers', F.TUI_TURN, 'done', { ...procsOf(F.PROC_BYPASS.IDLE), listing: inherit(F.PROC_BYPASS.IDLE), inherited: 'outer' }, obsOf({ idle: true })],
  ['TUI_TURN, herdr done, no procs', F.TUI_TURN, 'done', undefined, obsOf({ backgroundRunning: true, backgroundUnknown: 'no process listing' })],
]
for (const [name, t, status, procs, want] of table('OBSERVATIONS', OBSERVATIONS)) {
  test(`codexObservations: ${name}: ${show(want)}`, () => assert.deepEqual(codexObservations(text(t), status, procs), want))
}

// ---------------------------------------------------------------- WATCH_TIMES and watchStep

test('WATCH_TIMES is poll 2 s, idle 60 s, max 12 h and stall 15 min', () =>
  assert.deepEqual(WATCH_TIMES, { poll: 2000, idle: 60000, max: 12 * 3600 * 1000, stall: 15 * 60 * 1000 }))

// Every key hooks/dctr-watch.mjs passes, with times scaled down so each grace is crossed by a small number.
const W = { poll: 10, idle: 100, max: 10000, stall: 120000 }
const ENDED = { ended: true, newTurn: false }, RUNNING = { ended: false, newTurn: false }
const OBS = { backgroundRunning: false, backgroundUnknown: null, apiError: null, idle: false }
const step = (o) => watchStep({ active: true, turn: ENDED, obs: OBS, held: false, liveWork: null, session: 's1', paneSession: null, ready: false, idleFor: 0, unknownFor: 0, stalledFor: 0, age: 0, times: W, ...o, obs: { ...OBS, ...o.obs } })
const act = (a, reason, extra) => ({ act: a, ...extra, reason })
const GATE = 'gate dctr-gate-1 is live'
const STALL = act('stall', 'the turn is unfinished and its rollout has not grown for the stall time', { error: 'turn stalled, no rollout write for 120 s with the turn unfinished' })
const STEPS = [
  ['an inactive record', { active: false }, act('exit', 'auto-cycle is not active')],
  ['a new turn', { turn: { ended: true, newTurn: true } }, act('exit', 'a new turn started, and its own watcher follows it')],
  ['herdr naming another session, idle past the grace', { paneSession: 's2', obs: { idle: true }, idleFor: 150 }, act('exit', 'herdr names another session in the pane')],
  ['herdr naming another session, a held Stop', { paneSession: 's2', held: true }, act('exit', 'herdr names another session in the pane')],
  ['herdr naming its own session, idle past the grace', { paneSession: 's1', obs: { idle: true }, idleFor: 150 }, act('idle', 'the session has been idle, waiting for the user')],
  ['the longest watch reached on a running turn', { turn: RUNNING, age: 10000 }, act('exit', 'the turn was watched for the longest time allowed')],
  ['the longest watch reached on a stalled turn', { turn: RUNNING, stalledFor: 500000, age: 20000 }, act('exit', 'the turn was watched for the longest time allowed')],
  ['a running turn', { turn: RUNNING }, act('wait', 'the turn is running')],
  ['a running turn quiet just under the stall time', { turn: RUNNING, stalledFor: 119990 }, act('wait', 'the turn is running')],
  ['a running turn quiet for the stall time', { turn: RUNNING, stalledFor: 120000 }, STALL],
  ['an ended turn quiet past the stall time', { stalledFor: 500000 }, act('wait', 'nothing to report')],
  ['an API error, a held Stop', { obs: { apiError: 'internal_server_error' }, held: true }, act('stopFailure', 'the turn ended with an API error (internal_server_error)')],
  ['an API error, no held Stop', { obs: { apiError: 'internal_server_error' } }, act('stopFailure', 'the turn ended with an API error (internal_server_error)')],
  ['a held Stop, unknown work, inside the grace', { held: true, obs: { backgroundRunning: true, backgroundUnknown: 'no Codex process above the hook' }, unknownFor: 50 }, act('wait', 'the background work could not be read, inside the grace')],
  ['a held Stop, unknown work, past the grace', { held: true, obs: { backgroundRunning: true, backgroundUnknown: 'no Codex process above the hook' }, unknownFor: 150 }, act('unknown', 'the background work could not be read (no Codex process above the hook)')],
  ['a held Stop, unknown work, at the grace exactly', { held: true, obs: { backgroundRunning: true, backgroundUnknown: 'x' }, unknownFor: 100 }, act('unknown', 'the background work could not be read (x)')],
  ['a held Stop on the ready line, unknown work, past the grace', { held: true, ready: true, obs: { backgroundRunning: true, backgroundUnknown: 'x' }, unknownFor: 150 }, act('unknown', 'the background work could not be read (x)')],
  ['a held Stop for a live gate, unknown work, past the grace', { held: true, liveWork: GATE, obs: { backgroundRunning: true, backgroundUnknown: 'x' }, unknownFor: 150 }, act('wait', 'the Stop is held for live work')],
  ['a held Stop, known work running', { held: true, obs: { backgroundRunning: true }, unknownFor: 150 }, act('wait', 'the Stop is held for live work')],
  ['a held Stop for a live gate', { held: true, liveWork: GATE }, act('wait', 'the Stop is held for live work')],
  ['a held Stop for a live gate on the ready line', { held: true, ready: true, liveWork: GATE }, act('wait', 'the Stop is held for live work')],
  ['a held Stop, its work gone', { held: true }, act('stop', 'the work that held the Stop back is gone')],
  ['a held Stop on the ready line, its work gone', { held: true, ready: true }, act('stop', 'the work that held the Stop back is gone')],
  ['no held Stop, unknown work, past the grace', { obs: { backgroundRunning: true, backgroundUnknown: 'x' }, unknownFor: 150 }, act('wait', 'nothing to report')],
  ['the ready line, no work', { ready: true }, act('exit', 'the turn ended on the ready line, so the Stop hook and the typer take it from here')],
  ['the ready line, work running', { ready: true, obs: { backgroundRunning: true } }, act('wait', 'nothing to report')],
  ['idle past the grace', { obs: { idle: true }, idleFor: 150 }, act('idle', 'the session has been idle, waiting for the user')],
  ['idle at the grace exactly', { obs: { idle: true }, idleFor: 100 }, act('idle', 'the session has been idle, waiting for the user')],
  ['idle inside the grace', { obs: { idle: true }, idleFor: 50 }, act('wait', 'idle, inside the grace')],
  ['idle past the grace and past the stall time', { obs: { idle: true }, idleFor: 150, stalledFor: 500000 }, act('idle', 'the session has been idle, waiting for the user')],
  ['an ended turn, nothing else', {}, act('wait', 'nothing to report')],
]
for (const [name, o, want] of table('STEPS', STEPS)) {
  test(`watchStep: ${name} is ${show(want)}`, () => assert.deepEqual(step(o), want))
}
test('watchStep with no times given uses WATCH_TIMES: idle for 59,999 ms waits and 60,000 ms is idle', () => {
  const o = { active: true, turn: ENDED, obs: { ...OBS, idle: true }, held: false, liveWork: null, session: 's1', paneSession: null, ready: false, unknownFor: 0, stalledFor: 0, age: 0 }
  assert.deepEqual([watchStep({ ...o, idleFor: 59999 }), watchStep({ ...o, idleFor: 60000 })],
    [act('wait', 'idle, inside the grace'), act('idle', 'the session has been idle, waiting for the user')])
})

// ---------------------------------------------------------------- fixture proofs (no call into the unit)

const kinds = (e) => e.payload.internal_chat_message_metadata_passthrough?.content_item_kinds
test('fixture proof: TUI_TURN\'s first user item is labelled without user.text and its second with it', () =>
  assert.deepEqual([kinds(envCtx).includes('user.text'), kinds(prompt).includes('user.text'), userText(envCtx).startsWith('<environment_context>')], [false, true, true]))
test('fixture proof: AGENTS_MD_TURN\'s block opens with # and lacks user.text; TASK_TYPED opens with <task> and carries it', () =>
  assert.deepEqual([userText(agentsMd).startsWith('# AGENTS.md'), kinds(agentsMd).includes('user.text'), userText(task).startsWith('<task>'), kinds(task).includes('user.text')], [true, false, true, true]))
test('fixture proof: RESUME_ABORTED\'s user item is the resume line, labelled user.text, and the rollout ends in turn_aborted', () =>
  assert.deepEqual([userText(resume), kinds(resume).includes('user.text'), J(F.RESUME_ABORTED.at(-1)).payload.type],
    ['$doctrine:doctrine-resume (typed by doctrine auto-cycle, not a ruling)', true, 'turn_aborted']))
test('fixture proof: TUI_TURN\'s last token_count reads 17503 input tokens in a 258400 window at 18:52:52.673Z, and ends on task_complete alpha', () => {
  const tc = J(F.TUI_TURN.findLast((l) => l.includes('"token_count"')))
  assert.deepEqual([tc.timestamp, tc.payload.info.last_token_usage.input_tokens, tc.payload.info.model_context_window, J(F.TUI_TURN.at(-1)).payload],
    [READING.uuid, 17503, 258400, { ...J(F.TUI_TURN.at(-1)).payload, type: 'task_complete', last_agent_message: 'alpha' }])
})
test('fixture proof: TUI_COMPACT\'s token_count has zero input tokens and TUI_NEXT\'s has 17501', () =>
  assert.deepEqual([J(F.TUI_COMPACT.find((l) => l.includes('"token_count"'))).payload.info.last_token_usage.input_tokens,
    J(F.TUI_NEXT.findLast((l) => l.includes('"token_count"'))).payload.info.last_token_usage.input_tokens], [0, 17501]))
test('fixture proof: RUN3 before its first PostToolUse marker holds no token_count and every line parses', () =>
  assert.deepEqual([firstPost.length > 0, firstPost.some((l) => l.includes('"token_count"')), firstPost.every((l) => { try { JSON.parse(l); return true } catch { return false } })], [true, false, true]))
test('fixture proof: API_ERROR ends on a task_complete whose error is internal_server_error, after its one user item', () => {
  const end = J(F.API_ERROR.at(-1)).payload
  assert.deepEqual([end.type, end.error.codex_error_info ?? end.error.message, userItems(F.API_ERROR).length], ['task_complete', 'internal_server_error', 1])
})
test('fixture proof: ESC_ABORTED holds a turn_aborted event and TUI_TURN none', () =>
  assert.deepEqual([F.ESC_ABORTED.some((l) => J(l).payload?.type === 'turn_aborted'), F.TUI_TURN.some((l) => J(l).payload?.type === 'turn_aborted')], [true, false]))
test('fixture proof: each of the fourteen P-PROC captures holds one native codex binary, the hook\'s ancestor', () => {
  const ancestorOf = (c) => { const by = new Map(c.listing.procs.map((p) => [p.pid, p])); for (let p = by.get(by.get(c.self)?.ppid); p; p = by.get(p.ppid)) if (p.argv0.split('/').at(-1) === 'codex') return p.pid; return null }
  assert.deepEqual(CAPS.map(([k, c]) => [k, c.listing.procs.filter((p) => p.argv0.split('/').at(-1) === 'codex').length, ancestorOf(c) === codexOf(c).pid]), CAPS.map(([k]) => [k, 1, true]))
})
test('fixture proof: PROC_BYPASS.TTY holds two processes carrying the session id, 3765138 under 3765136 under the codex binary 3761004; IDLE and TTY_GONE hold none', () => {
  const by = new Map(F.PROC_BYPASS.TTY.listing.procs.map((p) => [p.pid, p]))
  assert.deepEqual([LOOP, by.get(3765138).ppid, by.get(3765136).ppid, by.get(3761004).argv0.split('/').at(-1), workOf(F.PROC_BYPASS.IDLE), workOf(F.PROC_BYPASS.TTY_GONE)],
    [[3765136, 3765138], 3765136, 3761004, 'codex', [], []])
})
test('fixture proof: PROC_WS.TTY holds a codex-linux-sandbox process', () => assert.equal(inner.argv0, 'codex-linux-sandbox'))
// The pane's last line opening with ›, read without the unit.
const lastPrompt = (t) => t.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('›')).at(-1) ?? null
test('fixture proof: the last › line is the placeholder in NARROW_BEFORE, NARROW_AFTER, NARROW_R18, CLEAR_SCREEN, PANE_0160_BEFORE and PANE_0160_CLEARED, and the draft in PANE_0160_DRAFT; PANE_0160_BLANK is empty and INTERRUPTED_LINE holds no ›', () =>
  assert.deepEqual([F.NARROW_BEFORE, F.NARROW_AFTER, F.NARROW_R18, F.CLEAR_SCREEN, F.PANE_0160_BEFORE, F.PANE_0160_CLEARED, F.PANE_0160_DRAFT].map(lastPrompt).concat([F.PANE_0160_BLANK, F.INTERRUPTED_LINE.includes('›')]),
    [...Array(6).fill('› Ask Codex to do anything'), '› draft text typed after clear, not', '', false]))
test('fixture proof: in PANE_0160_DRAFT_BLANKFIRST the last › line is a bare ›, and the line right after it is indented text', () => {
  const ls = F.PANE_0160_DRAFT_BLANKFIRST.split('\n'), i = ls.findLastIndex((l) => l.trim().startsWith('›'))
  assert.deepEqual([ls[i].trim(), /^\s+\S/.test(ls[i + 1])], ['›', true])
})
test('fixture proof: SS_CLEAR, SS_COMPACT and SS_STARTUP are main-session SessionStart payloads with sources clear, compact and startup, and they and POST_MAIN name rollout- files', () =>
  assert.deepEqual([F.SS_CLEAR, F.SS_COMPACT, F.SS_STARTUP, F.POST_MAIN].map((p) => [p.hook_event_name, p.source, 'agent_id' in p, p.transcript_path.split('/').at(-1).startsWith('rollout-')]),
    [['SessionStart', 'clear', false, true], ['SessionStart', 'compact', false, true], ['SessionStart', 'startup', false, true], ['PostToolUse', undefined, false, true]]))
// The last task_started, typed user message or turn end of a rollout, read without the unit.
const lastBoundary = (lines) => lines.map(J).filter((e) => ['task_started', 'task_complete', 'turn_aborted'].includes(e.payload?.type) || (e.payload?.role === 'user' && kinds(e)?.includes('user.text'))).at(-1)
test('fixture proof: CELL_RUNNING then CELL_DONE, BG_RUNNING and TUI_NEXT each end their last turn on a task_complete with no error whose last message is not the ready line', () => {
  const ends = [[...F.CELL_RUNNING, ...F.CELL_DONE], F.BG_RUNNING, F.TUI_NEXT].map(lastBoundary)
  assert.deepEqual(ends.map((e) => [e.payload.type, e.payload.error ?? null, /auto-cycle: ready\s*$/.test(e.payload.last_agent_message ?? '')]), Array(3).fill(['task_complete', null, false]))
})
test('fixture proof: CELL_RUNNING holds the cell output reporting Script running', () => assert.ok(F.CELL_RUNNING.some((l) => /Script running/.test(l))))
test('fixture proof: TUI_NEXT ends on task_complete beta', () => assert.equal(J(F.TUI_NEXT.at(-1)).payload.last_agent_message, 'beta'))
