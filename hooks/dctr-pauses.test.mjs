// node:test suite over hooks/dctr-pauses.mjs: each export tested at its own seam. Pure: values in, values out, no
// tmp dir, no process, no herdr, no file read. Each title of a test that calls an export names the input it hands the
// export and the answer it asserts; R17_WHY's title names its keys, its values written out in the test, and PAUSES'
// names its codes, each code's action written out in the test; each "table holds at least one case" title names the
// fixture table it checks. A table row's title names the case its fixture is, and the answer it states is that
// fixture's answer: the row holds every argument, and an argument the title does not name is the row's own (a session
// start or turn end not named is 0). A row of the cycleDecision, notifyDecision and seatLive tables names what it sets
// over its table's default facts (FACTS, NOTIFY_FACTS, LIVE_OPTS) and takes every other fact from them. Every return
// is compared whole. Record fixtures are record lines read through parseRecord, as the hooks read a record, and every
// test over one first asserts that each of its lines parses as a record form. Every call passes every argument and
// key its production caller passes: cycleDecision the facts hooks/dctr-cycle.mjs builds, its three lazy facts as
// functions whose calls the test records, notifyDecision and seatLive their callers' keys, promptGate the five fields
// hooks/dctr-promptgate.mjs passes (the payload's prompt and session_id, the pane, the session the restore file names,
// the raw payload text), pausedLine a session or null, pauseMessage and pauseToastArgs an action. pausedLine,
// pauseMessage and pauseToastArgs are also called without that last argument, to pin its default.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseRecord } from './dctr-record.mjs'
import { RESUME_MARK } from './dctr-promptgate.mjs'
import {
  lastOnOffEntry, STOP_FILE, READY_LINE, RESUME_COMMAND, RESUME_ARGS, RESUME_LINE, promptGate, LAUNCH_MESSAGE,
  AUTOCYCLE_SOURCE, AUTOCYCLE_TTL_MS, TOKEN_REASON_MAX, PAUSES, pauseReason, R17_WHY, READY_STATUSES, pauseCode,
  samePause, pauseAction, pausedLine, pauseMessage, pausedToken, onToken, autocycleTokenArgs, pauseToastArgs,
  latestAutoCycle, pauseResolved, unresolvedPausesAfter, standingPauses, EVENT_PAUSES, ownPauses, pauseStands,
  sessionWarned, pausedAfterWarned, pausedSinceClaim, pauseActionAt, autocycleToken, claimKey, repoOf, stopFileRepo,
  autoCycleActive, pausingStates, endsReady, backgroundLive, nonEmpty, seatLive, inFlightIds, treeExcludes,
  cycleProgress, cycleDecision, notifyDecision, unknownBackgroundReason,
} from './dctr-pauses.mjs'

// A table's rows inside a test, failing when the table is emptied.
const rows = (t) => { const r = Array.isArray(t) ? t : Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
// A module-scope case table: its own test fails when it is emptied, so an empty table trips a test, not the load.
const table = (name, t) => { test(`the ${name} table holds at least one case`, () => rows(t)); return t }
const show = (v) => JSON.stringify(v)

// Record lines and their entries. `rec` is the fixture proof: every line of a fixture parses as one record form.
const T = '2026-12-01T00:00:00Z'
const L = {
  open: '- State: Open',
  blocked: '- State: Blocked on q1',
  exited: '- State: Exited',
  on: '- auto-cycle: on cap 10 tier 60%',
  on20: '- auto-cycle: on cap 20 tier 60%',
  off: '- auto-cycle: off',
  warned: (s) => `- auto-cycle: warned ${s} 60%`,
  cycle: (n, hash) => `- auto-cycle: cycle ${n} tree ${hash}`,
  ready: '- auto-cycle: ready',
  paused: (reason, s) => `- auto-cycle paused: ${reason}${s ? ` [session ${s}]` : ''}`,
  ruling: `- ruling: r1 ${T} carry on`,
  alarm: (which) => `- alarm: ${which} fired ${T} count 4`,
  opened: (id) => `- question: ${id} opened ${T} which way?`,
  answered: (id) => `- question: ${id} answered ${T} left`,
  relay: `- relay: ${T} e20-unit-x to orchestrator inbox/1.md`,
  waveVia: `- wave: ${T} seat s9 handle none via doctrine-handoff`,
  wave: `- wave: ${T} seat s9 handle agent:a1`,
  round: `- round: 1 closed ${T} at abc1234 blockers 0 alarm 0`,
}
const R1 = 'stopped by .doctrine/auto-cycle.stop in /r'
const R2 = 'phase Blocked: State: Blocked on q1'
const R3 = 'round alarm fired, ruling needed'
const R4 = 'open question q1: which way?'
const R5 = 'cycle cap 10 reached'
const R8 = 'session idle, waiting for you'
const R9 = 'Claude API error: overloaded'
const QUESTION = 'question: which colour?'
const rec = (lines, extra = []) => {
  const { entries } = parseRecord(lines.join('\n'))
  assert.equal(entries.length, lines.length, 'every fixture line parses as a record form')
  return [...entries, ...extra]
}
const at = (es, line) => es.find((e) => e.line === line)
const turnEnd = (session, line) => ({ kind: 'turn-end', session, line })

// ---------------------------------------------------------------- constants

test('the constants: STOP_FILE is .doctrine/auto-cycle.stop, READY_LINE "auto-cycle: ready", RESUME_COMMAND /doctrine:doctrine-resume, RESUME_ARGS the prompt gate\'s RESUME_MARK, RESUME_LINE the command then the mark, LAUNCH_MESSAGE the Stop hook\'s message on launching the typer, AUTOCYCLE_SOURCE custom:autocycle, AUTOCYCLE_TTL_MS 24 hours, TOKEN_REASON_MAX 40, READY_STATUSES idle and done, EVENT_PAUSES R7, R8 and R9', () => {
  assert.deepEqual(
    { STOP_FILE, READY_LINE, RESUME_COMMAND, RESUME_ARGS, RESUME_LINE, LAUNCH_MESSAGE, AUTOCYCLE_SOURCE, AUTOCYCLE_TTL_MS, TOKEN_REASON_MAX, READY_STATUSES, EVENT_PAUSES },
    {
      STOP_FILE: '.doctrine/auto-cycle.stop',
      READY_LINE: 'auto-cycle: ready',
      RESUME_COMMAND: '/doctrine:doctrine-resume',
      RESUME_ARGS: RESUME_MARK,
      RESUME_LINE: '/doctrine:doctrine-resume (typed by doctrine auto-cycle, not a ruling)',
      LAUNCH_MESSAGE: 'doctrine auto-cycle: will type /clear and resume here once you move focus off this pane',
      AUTOCYCLE_SOURCE: 'custom:autocycle',
      AUTOCYCLE_TTL_MS: 86400000,
      TOKEN_REASON_MAX: 40,
      READY_STATUSES: ['idle', 'done'],
      EVENT_PAUSES: ['R7', 'R8', 'R9'],
    })
})

test('R17_WHY holds one fixed phrase per failure key, lookup, busy, send, transcript, session, composer, noPane, hash and error', () => {
  assert.deepEqual(R17_WHY, {
    lookup: 'herdr could not read the pane',
    busy: 'the session stayed busy',
    send: 'herdr could not send to the pane',
    transcript: 'the transcript could not be read',
    session: 'herdr did not report the new session within 30 s',
    composer: 'the pane showed no composer within 30 s',
    noPane: 'this session is not in a herdr pane',
    hash: 'the working tree could not be hashed',
    error: 'an unexpected error',
  })
})

test('PAUSES holds R1 to R18, each with its action from the D2 table', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(PAUSES).map(([c, p]) => [c, p.action])), {
    R1: 'delete it, then /clear and type resume',
    R2: 'answer in the pane',
    R3: 'rule in the pane',
    R4: 'answer in the pane',
    R5: 'add an on line with a higher cap, then /clear and type resume',
    R6: "read the record's last work, then /clear and type resume",
    R7: 'approve or deny in the pane',
    R8: 'reply in the pane',
    R9: 'retry in the pane',
    R10: 'run doctrine-handoff, then /clear and type resume',
    R11: '/clear and type resume by hand',
    R12: 'check the pane',
    R13: '/clear and type resume by hand',
    R14: 'type resume',
    R15: 'check the pane',
    R16: 'nothing, or /clear and type resume',
    R17: '/clear and type resume by hand',
    R18: 'clear your draft, then /clear and type resume',
  })
})

// ---------------------------------------------------------------- pauseReason

const PAUSE_REASON = [
  ['R1', '/r', undefined, R1],
  ['R2', 'State: Blocked on q1', undefined, R2],
  ['R3', 'round', undefined, R3],
  ['R3', 'time', undefined, 'time alarm fired, ruling needed'],
  ['R4', { id: 'q1', text: 'which way?' }, undefined, R4],
  ['R5', 10, undefined, R5],
  ['R6', undefined, undefined, 'no progress in 2 cycles'],
  ['R7', undefined, undefined, 'waiting for your permission approval'],
  ['R8', undefined, undefined, R8],
  ['R9', 'overloaded', 'claude', R9],
  ['R9', 'overloaded', 'codex', 'Codex API error: overloaded'],
  ['R9', '  rate limited \n', undefined, 'Claude API error: rate limited'],
  ['R9', ' \n\t ', 'claude', 'Claude API error: unknown'],
  ['R9', null, 'codex', 'Codex API error: unknown'],
  ['R10', undefined, undefined, 'could not cycle: handoff not written'],
  ['R11', undefined, undefined, 'could not cycle: another Stop hook kept the session running'],
  ['R12', undefined, 'claude', 'could not cycle: this pane now runs a different Claude session'],
  ['R12', undefined, 'codex', 'could not cycle: this pane now runs a different Codex session'],
  ['R13', undefined, undefined, 'could not cycle: contained session'],
  ['R14', undefined, undefined, 'cleared, but the new session did not start doctrine'],
  ['R15', undefined, undefined, 'resume typed twice, no reply from the new session'],
  ['R16', undefined, undefined, 'auto-cycle stopped: you typed in this pane'],
  ['R17', 'herdr could not read the pane', undefined, 'could not type into the pane: herdr could not read the pane'],
  ['R18', 'abc', undefined, '/clear did not take: session abc still running'],
]
for (const [code, arg, host, want] of table('PAUSE_REASON', PAUSE_REASON)) {
  test(`pauseReason: ${code} with argument ${show(arg)} on host ${host ?? 'none'} is ${show(want)}`, () => assert.equal(pauseReason(code, arg, host), want))
}

// ---------------------------------------------------------------- pauseCode, samePause, pauseAction

const UNKNOWN_BG = 'could not tell whether background work is still running: ps failed'
const PAUSE_CODE = [
  [R1, 'R1'], [R2, 'R2'], [R3, 'R3'], ['time alarm fired, ruling needed', 'R3'], [R4, 'R4'], [R5, 'R5'],
  ['no progress in 2 cycles', 'R6'], ['waiting for your permission approval', 'R7'], [R8, 'R8'], [R9, 'R9'],
  ['Codex API error: overloaded', 'R9'], ['could not cycle: handoff not written', 'R10'],
  ['could not cycle: another Stop hook kept the session running', 'R11'],
  ['could not cycle: this pane now runs a different Codex session', 'R12'], ['could not cycle: contained session', 'R13'],
  ['cleared, but the new session did not start doctrine', 'R14'], ['resume typed twice, no reply from the new session', 'R15'],
  ['auto-cycle stopped: you typed in this pane', 'R16'], ['could not type into the pane: the session stayed busy', 'R17'],
  ['/clear did not take: session abc still running', 'R18'],
  [QUESTION, null], [UNKNOWN_BG, null], ['cycle cap ten reached', null], ['', null],
]
for (const [reason, want] of table('PAUSE_CODE', PAUSE_CODE)) {
  test(`pauseCode: ${show(reason)} is ${show(want)}`, () => assert.equal(pauseCode(reason), want))
}

const SAME_PAUSE = [
  ['two API errors with different text', R9, 'Codex API error: timeout', true],
  ['two open questions with different ids', R4, 'open question q2: why?', true],
  ['the same unknown text', 'something else', 'something else', true],
  ['two different unknown texts', 'something else', 'another thing', false],
  ['an API error and a permission prompt', R9, 'waiting for your permission approval', false],
  ['an idle stop and its own text', R8, R8, true],
]
for (const [name, a, b, want] of table('SAME_PAUSE', SAME_PAUSE)) {
  test(`samePause: ${name} is ${want}`, () => assert.equal(samePause(a, b), want))
}

const PAUSE_ACTION = [
  ['R1', R1, 'delete it, then /clear and type resume'],
  ['R6, a reason with no argument', 'no progress in 2 cycles', "read the record's last work, then /clear and type resume"],
  ['R12 in Claude\'s words', 'could not cycle: this pane now runs a different Claude session', 'check the pane'],
  ['R12 in Codex\'s words', 'could not cycle: this pane now runs a different Codex session', 'check the pane, then /clear and type resume by hand'],
  ['unknown background work', UNKNOWN_BG, 'check the pane for work still running, then /clear and type resume by hand'],
  ['the skills\' question', QUESTION, 'answer in the pane'],
  ['a reason no table knows', 'something else', 'answer in the pane'],
]
for (const [name, reason, want] of table('PAUSE_ACTION', PAUSE_ACTION)) {
  test(`pauseAction: ${name} is ${show(want)}`, () => assert.equal(pauseAction(reason), want))
}

// ---------------------------------------------------------------- the paused line, the message, the token, the toast

const PAUSED_LINE = [
  ['the reason "x happened" and no session', ['x happened', null], '- auto-cycle paused: x happened', { reason: 'x happened', session: null }],
  ['R8\'s reason and session s1', [R8, 's1'], `- auto-cycle paused: ${R8} [session s1]`, { reason: R8, session: 's1' }],
  ['the reason "Claude API error: a", a newline, "  b" and session s1', ['Claude API error: a\n  b', 's1'], '- auto-cycle paused: Claude API error: a b [session s1]', { reason: 'Claude API error: a b', session: 's1' }],
  ['the reason "Claude API error: a", a carriage return, "b" and session s1', ['Claude API error: a\rb', 's1'], '- auto-cycle paused: Claude API error: a b [session s1]', { reason: 'Claude API error: a b', session: 's1' }],
  ['the reason "Claude API error: a", U+2028, "b" and session s1', ['Claude API error: a\u2028b', 's1'], '- auto-cycle paused: Claude API error: a b [session s1]', { reason: 'Claude API error: a b', session: 's1' }],
  ['the reason "Claude API error: a ", U+2029, " b" and no session', ['Claude API error: a \u2029 b', null], '- auto-cycle paused: Claude API error: a b', { reason: 'Claude API error: a b', session: null }],
  ['the reason "Claude API error: a", CRLF, "b" and session s1', ['Claude API error: a\r\nb', 's1'], '- auto-cycle paused: Claude API error: a b [session s1]', { reason: 'Claude API error: a b', session: 's1' }],
]
for (const [name, args, line, parsed] of table('PAUSED_LINE', PAUSED_LINE)) {
  test(`pausedLine: ${name} is ${show(line)}, one record line that parses back as reason ${show(parsed.reason)} and session ${show(parsed.session)}`, () => {
    const got = pausedLine(...args)
    assert.equal(got, line)
    assert.deepEqual(parseRecord(got).entries, [{ kind: 'auto-cycle', sub: 'paused', ...parsed, line: 1 }])
  })
}
test('pausedLine: R1 with the session null, and with no session argument, is the line with no tag', () => {
  assert.equal(pausedLine(R1, null), `- auto-cycle paused: ${R1}`)
  assert.equal(pausedLine(R1), `- auto-cycle paused: ${R1}`)
})

test('pauseMessage: R1 with no action given takes its own; R1, R8 and an unknown reason each with the action "do this" given are "doctrine auto-cycle paused: <reason>. do this"', () => {
  assert.equal(pauseMessage(R1), `doctrine auto-cycle paused: ${R1}. delete it, then /clear and type resume`)
  assert.equal(pauseMessage(R1, 'do this'), `doctrine auto-cycle paused: ${R1}. do this`)
  assert.equal(pauseMessage(R8, 'do this'), `doctrine auto-cycle paused: ${R8}. do this`)
  assert.equal(pauseMessage('something else', 'do this'), 'doctrine auto-cycle paused: something else. do this')
})

test('pausedToken: a reason of 45 ASCII characters is cut to its first 40; a short one is whole', () => {
  assert.equal(pausedToken('a'.repeat(40) + 'bcdef'), `auto-cycle paused·${'a'.repeat(40)}`)
  assert.equal(pausedToken(R8), `auto-cycle paused·${R8}`)
})

test('onToken: cycle 3 of cap 10 is "auto-cycle on·cycle 3 of 10"', () => assert.equal(onToken(3, 10), 'auto-cycle on·cycle 3 of 10'))

test('autocycleTokenArgs: pane p1 and value v is the report-metadata call under custom:autocycle with a 24-hour ttl', () => {
  assert.deepEqual(autocycleTokenArgs('p1', 'v'), ['pane', 'report-metadata', 'p1', '--source', 'custom:autocycle', '--token', 'autocycle=v', '--ttl-ms', '86400000'])
})

test('pauseToastArgs: repo, phase, R1 and its default action; a given action; and no phase as "unnamed phase", each with the request sound', () => {
  assert.deepEqual(pauseToastArgs('repo', 'e20-x', R1),
    ['notification', 'show', 'repo e20-x: doctrine auto-cycle paused', '--body', `${R1}. delete it, then /clear and type resume`, '--sound', 'request'])
  assert.deepEqual(pauseToastArgs('repo', 'e20-x', R1, 'do this'),
    ['notification', 'show', 'repo e20-x: doctrine auto-cycle paused', '--body', `${R1}. do this`, '--sound', 'request'])
  assert.deepEqual(pauseToastArgs('repo', null, R8, 'reply'),
    ['notification', 'show', 'repo unnamed phase: doctrine auto-cycle paused', '--body', `${R8}. reply`, '--sound', 'request'])
})

test('unknownBackgroundReason: "ps failed" is "could not tell whether background work is still running: ps failed"', () => {
  assert.equal(unknownBackgroundReason('ps failed'), UNKNOWN_BG)
})

// ---------------------------------------------------------------- lastOnOffEntry, latestAutoCycle

test('lastOnOffEntry: on, off, then ready returns the off entry at line 2; on then warned returns the on entry; no entries and null return null', () => {
  const es = rec([L.on, L.off, L.ready])
  assert.deepEqual(lastOnOffEntry(es), { kind: 'auto-cycle', sub: 'off', line: 2 })
  assert.deepEqual(lastOnOffEntry(rec([L.on, L.warned('s1')])), { kind: 'auto-cycle', sub: 'on', cap: 10, tier: '60%', line: 1 })
  assert.equal(lastOnOffEntry([]), null)
  assert.equal(lastOnOffEntry(null), null)
})

test('latestAutoCycle: on, ready, then a ruling returns the ready entry at line 2; a record with only a state line and null return null', () => {
  assert.deepEqual(latestAutoCycle(rec([L.on, L.ready, L.ruling])), { kind: 'auto-cycle', sub: 'ready', line: 2 })
  assert.equal(latestAutoCycle(rec([L.open])), null)
  assert.equal(latestAutoCycle(null), null)
})

// ---------------------------------------------------------------- promptGate

const MARKED = `/doctrine:doctrine-resume ${RESUME_MARK}`
const payload = (prompt, extra = {}) => JSON.stringify({ session_id: 's1', prompt, ...extra })
const BLOCK = (why) => ({ act: 'block', reason: `doctrine auto-cycle: not sent, ${why}` })
const PROMPT_GATE = [
  ['an unmarked prompt in an unmarked payload, no restore file', { prompt: 'hello', session: 's1', pane: 'p1', restored: null, raw: payload('hello') }, { act: 'pass', reason: 'not a line the auto-cycle typed' }],
  ['a marked string prompt in the session the restore file names', { prompt: MARKED, session: 's1', pane: 'p1', restored: 's1', raw: payload(MARKED) }, { act: 'pass', reason: "the session the auto-cycle's /clear started" }],
  ['a marked string prompt in session s1, the restore file naming s0', { prompt: MARKED, session: 's1', pane: 'p1', restored: 's0', raw: payload(MARKED) }, BLOCK("the auto-cycle's /clear started session s0 in this pane, not this one")],
  ['a marked string prompt with no pane', { prompt: MARKED, session: 's1', pane: null, restored: null, raw: payload(MARKED) }, BLOCK('this session has no herdr pane')],
  ['a marked string prompt in a pane, with no session id', { prompt: MARKED, session: undefined, pane: 'p1', restored: 's1', raw: JSON.stringify({ prompt: MARKED }) }, BLOCK('the prompt names no session')],
  ['a marked string prompt in a pane, with a session id and no restore file', { prompt: MARKED, session: 's1', pane: 'p1', restored: null, raw: payload(MARKED) }, BLOCK("no session was started in this pane by the auto-cycle's /clear")],
  ['an unmarked string prompt whose payload carries the mark in another field, in session s1, the restore file naming s0', { prompt: 'hi', session: 's1', pane: 'p1', restored: 's0', raw: payload('hi', { note: RESUME_MARK }) }, BLOCK("the auto-cycle's /clear started session s0 in this pane, not this one")],
  ['a marked prompt that is not a string, in the session the restore file names', { prompt: [{ type: 'text', text: MARKED }], session: 's1', pane: 'p1', restored: 's1', raw: payload([{ type: 'text', text: MARKED }]) }, BLOCK('the payload is marked but its prompt is not text the gate can read')],
  ['an unmarked prompt that is not a string, in an unmarked payload', { prompt: [{ type: 'text', text: 'hi' }], session: 's1', pane: 'p1', restored: 's1', raw: payload([{ type: 'text', text: 'hi' }]) }, { act: 'pass', reason: 'not a line the auto-cycle typed' }],
]
for (const [name, input, want] of table('PROMPT_GATE', PROMPT_GATE)) {
  test(`promptGate: ${name}: ${want.act}, ${show(want.reason)}`, () => assert.deepEqual(promptGate(input), want))
}

// ---------------------------------------------------------------- pauseResolved

// [case, record lines, the paused line's line number, extra entries, want]
const PAUSE_RESOLVED = [
  ['R2, a later Open state line', [L.blocked, L.paused(R2), L.open], 2, [], true],
  ['R2, a later Blocked state line only', [L.blocked, L.paused(R2), L.blocked], 2, [], false],
  ['R2, an Open state line before it only', [L.open, L.paused(R2)], 2, [], false],
  ['R3, a later ruling line', [L.alarm('round'), L.paused(R3), L.ruling], 2, [], true],
  ['R3, a ruling line before it only', [L.ruling, L.alarm('round'), L.paused(R3)], 3, [], false],
  ['R3, a later ruling and then another unruled alarm', [L.alarm('round'), L.paused(R3), L.ruling, L.alarm('time')], 2, [], true],
  ['R4 for q1, a later answer for q1', [L.opened('q1'), L.paused(R4), L.answered('q1')], 2, [], true],
  ['R4 for q1, a later answer for q2 only', [L.opened('q1'), L.paused(R4), L.answered('q2')], 2, [], false],
  ['R8 tagged s1, a turn end of s1 at its own line', [L.paused(R8, 's1')], 1, [turnEnd('s1', 1)], true],
  ['R8 tagged s1 at line 1, a turn end of s1 at line 2', [L.paused(R8, 's1')], 1, [turnEnd('s1', 2)], true],
  ['R8 tagged s1, a turn end of s2', [L.paused(R8, 's1')], 1, [turnEnd('s2', 3)], false],
  ['R8 tagged s1, a turn end of s1 before it', [L.open, L.paused(R8, 's1')], 2, [turnEnd('s1', 1)], false],
  ['R8 untagged, a turn end of s1 after it', [L.paused(R8)], 1, [turnEnd('s1', 2)], false],
  ['R1, an Open state, a ruling and an answer after it', [L.paused(R1), L.open, L.ruling, L.answered('q1')], 1, [], false],
  ['the skills\' question, an answer after it', [L.paused(QUESTION), L.answered('q1')], 1, [], false],
]
for (const [name, lines, line, extra, want] of table('PAUSE_RESOLVED', PAUSE_RESOLVED)) {
  test(`pauseResolved: ${name}: ${want}`, () => {
    const es = rec(lines, extra)
    assert.equal(pauseResolved(at(es, line), es), want)
  })
}

// ---------------------------------------------------------------- unresolvedPausesAfter, standingPauses

test('unresolvedPausesAfter: R1 at line 2, a resolved R2 at line 4 and R5 at line 6, after line 1, are the R1 and R5 entries; after line 3, the R5 entry; null entries after line 0, none', () => {
  const lines = [L.warned('s1'), L.paused(R1), L.blocked, L.paused(R2), L.open, L.paused(R5)], fresh = rec(lines)
  assert.deepEqual(unresolvedPausesAfter(rec(lines), 1), [at(fresh, 2), at(fresh, 6)])
  assert.deepEqual(unresolvedPausesAfter(rec(lines), 3), [at(fresh, 6)])
  assert.deepEqual(unresolvedPausesAfter(null, 0), [])
})

// [case, record lines, startLine, the line numbers of the standing pauses]
const STANDING = [
  ['a pause before the warned line and one after it', [L.on, L.paused(R1), L.warned('s1'), L.paused(R5)], 0, [4]],
  ['a pause before a cycle line and one after it', [L.on, L.paused(R1), L.cycle(2, 'ab12'), L.paused(R5)], 0, [4]],
  ['R5 then a new on line', [L.on, L.warned('s1'), L.paused(R5), L.on20], 0, []],
  ['a pause at line 2 and the session start at line 3', [L.ready, L.paused(R1), L.round], 3, []],
  ['a pause at line 2 and the session start at line 1, no other anchor', [L.ready, L.paused(R1), L.round], 1, [2]],
  ['no anchor, the latest auto-cycle line an unresolved pause', [L.open, L.paused(R1), L.ruling], 0, [2]],
  ['no anchor, the latest auto-cycle line an R2 pause a later Open line resolved', [L.blocked, L.paused(R2), L.open], 0, []],
  ['no anchor, a ready line after the pause', [L.paused(R1), L.ready], 0, []],
  ['a warned line, a pause, then a ready line', [L.warned('s1'), L.paused(R1), L.ready], 0, [2]],
  ['a warned line, then two pauses', [L.warned('s1'), L.paused(R1), L.paused(R9, 's2')], 0, [2, 3]],
]
for (const [name, lines, start, want] of table('STANDING', STANDING)) {
  test(`standingPauses: ${name}, session start ${start}: the pauses at lines ${show(want)}`, () => {
    const fresh = rec(lines)
    assert.deepEqual(standingPauses(rec(lines), start), want.map((l) => at(fresh, l)))
  })
}
test('standingPauses: null entries stand nothing', () => assert.deepEqual(standingPauses(null), []))

// ---------------------------------------------------------------- ownPauses

test('ownPauses: for session s1, R8 tagged s2 and R9 tagged s2 are dropped, R8 untagged, R8 tagged s1 and R1 tagged s2 kept; with no session all five are kept', () => {
  const es = rec([L.paused(R8, 's2'), L.paused(R9, 's2'), L.paused(R8), L.paused(R8, 's1'), L.paused(R1, 's2')])
  assert.deepEqual(ownPauses(es, 's1'), rec([L.paused(R8, 's2'), L.paused(R9, 's2'), L.paused(R8), L.paused(R8, 's1'), L.paused(R1, 's2')]).slice(2))
  assert.deepEqual(ownPauses(es, null), rec([L.paused(R8, 's2'), L.paused(R9, 's2'), L.paused(R8), L.paused(R8, 's1'), L.paused(R1, 's2')]))
})

// ---------------------------------------------------------------- pauseStands

// [case, record lines, startLine, reason, turnEnd, sessionId, want]
const PAUSE_STANDS = [
  ['R1 standing, a new R1', [L.warned('s1'), L.paused(R1)], 0, R1, 0, 's1', true],
  ['R1 standing and the latest line, a new R5', [L.warned('s1'), L.paused(R1)], 0, R5, 0, 's1', false],
  ['R1 standing behind a ready line, a new R1', [L.warned('s1'), L.paused(R1), L.ready], 0, R1, 0, 's1', true],
  ['R1 standing, a new R8', [L.warned('s1'), L.paused(R1)], 0, R8, 0, 's1', true],
  ['nothing standing, a new R8', [L.warned('s1'), L.ready], 0, R8, 0, 's1', false],
  ['R9 tagged s1 at line 2, session start 0, turn end at line 2, a new R9 for session s1', [L.warned('s1'), L.paused(R9, 's1')], 0, 'Claude API error: timeout', 2, 's1', false],
  ['R9 tagged s1 at line 2, session start 0, turn end at line 1, a new R9 for session s1', [L.warned('s1'), L.paused(R9, 's1')], 0, 'Claude API error: timeout', 1, 's1', true],
  ['R1 at line 2, turn end at line 2, a new R1', [L.warned('s1'), L.paused(R1)], 0, R1, 2, 's1', true],
  ['R2 resolved by an Open line, a new R2', [L.warned('s1'), L.paused(R2), L.open], 0, R2, 0, 's1', false],
  ['R9 tagged s2 standing, a new R9 for session s1', [L.warned('s1'), L.paused(R9, 's2')], 0, R9, 0, 's1', false],
  ['R9 tagged s2 standing, a new R9 with no session', [L.warned('s1'), L.paused(R9, 's2')], 0, R9, 0, null, true],
  ['R1 before the session start at line 3, a new R1', [L.ready, L.paused(R1), L.round], 3, R1, 0, 's1', false],
]
for (const [name, lines, start, reason, te, sid, want] of table('PAUSE_STANDS', PAUSE_STANDS)) {
  test(`pauseStands: ${name}: ${want}`, () => assert.equal(pauseStands(rec(lines), start, reason, te, sid), want))
}

// ---------------------------------------------------------------- sessionWarned, pausedAfterWarned, pausedSinceClaim

test('sessionWarned: warned s1, s2, s1 returns s1\'s line 3 entry for s1; only s2\'s warned line, and null entries, return null for s1', () => {
  const es = rec([L.warned('s1'), L.warned('s2'), L.warned('s1')])
  assert.deepEqual(sessionWarned(es, 's1'), { kind: 'auto-cycle', sub: 'warned', session: 's1', tier: '60%', line: 3 })
  assert.equal(sessionWarned(rec([L.warned('s2')]), 's1'), null)
  assert.equal(sessionWarned(null, 's1'), null)
})

// [case, record lines, sessionId, want]
const PAUSED_AFTER_WARNED = [
  ['s1 warned, then R1', [L.warned('s1'), L.paused(R1)], 's1', true],
  ['s1 warned, then R2 resolved by an Open line', [L.warned('s1'), L.paused(R2), L.open], 's1', false],
  ['s1 warned, then R8 tagged s2', [L.warned('s1'), L.paused(R8, 's2')], 's1', false],
  ['s1 warned, then R8 tagged s1', [L.warned('s1'), L.paused(R8, 's1')], 's1', true],
  ['R1, then s1 warned', [L.paused(R1), L.warned('s1')], 's1', false],
  ['s2 warned, then R1', [L.warned('s2'), L.paused(R1)], 's1', false],
  ['no warned line, R1', [L.on, L.paused(R1)], 's1', false],
]
for (const [name, lines, sid, want] of table('PAUSED_AFTER_WARNED', PAUSED_AFTER_WARNED)) {
  test(`pausedAfterWarned: ${name}, for session ${sid}: ${want}`, () => assert.equal(pausedAfterWarned(rec(lines), sid), want))
}
// The Stop's call (hooks/dctr-cycle.mjs) adds the session's prior turn end to the entries.
// [case, record lines, the turn end's session and line, want]
const PAUSED_AFTER_WARNED_TURN = [
  ['s1 warned, then R8 tagged s1 at line 2, s1\'s turn end at line 2', [L.warned('s1'), L.paused(R8, 's1')], ['s1', 2], false],
  ['s1 warned, then R8 tagged s1 at line 2, s1\'s turn end at line 1', [L.warned('s1'), L.paused(R8, 's1')], ['s1', 1], true],
  ['s1 warned, then R8 tagged s1 at line 2, s1\'s turn end at line 0 (no prior turn)', [L.warned('s1'), L.paused(R8, 's1')], ['s1', 0], true],
  ['s1 warned, then R1 at line 2, s1\'s turn end at line 2', [L.warned('s1'), L.paused(R1)], ['s1', 2], true],
]
for (const [name, lines, [ts, tl], want] of table('PAUSED_AFTER_WARNED_TURN', PAUSED_AFTER_WARNED_TURN)) {
  test(`pausedAfterWarned with the Stop's turn-end entry: ${name}, for session s1: ${want}`, () => assert.equal(pausedAfterWarned(rec(lines, [turnEnd(ts, tl)]), 's1'), want))
}

// [case, record lines, keyLine, sessions, want]
const PAUSED_SINCE_CLAIM = [
  ['R1 at line 2, key line 1', [L.ready, L.paused(R1)], 1, ['s1'], true],
  ['R1 at line 2, key line 2', [L.ready, L.paused(R1)], 2, ['s1'], false],
  ['R8 tagged s9 at line 2, key line 1, owning s1 and s2', [L.ready, L.paused(R8, 's9')], 1, ['s1', 's2'], false],
  ['R8 tagged s2 at line 2, key line 1, owning s1 and s2', [L.ready, L.paused(R8, 's2')], 1, ['s1', 's2'], true],
  ['a ready line at line 2, key line 1', [L.on, L.ready], 1, ['s1'], false],
]
for (const [name, lines, key, sessions, want] of table('PAUSED_SINCE_CLAIM', PAUSED_SINCE_CLAIM)) {
  test(`pausedSinceClaim: ${name}: ${want}`, () => assert.equal(pausedSinceClaim(rec(lines), key, sessions), want))
}

// ---------------------------------------------------------------- pauseActionAt

// [case, record lines, the paused line's number, startLine, want]
const PAUSE_ACTION_AT = [
  ['R1 after a warned line', [L.warned('s1'), L.paused(R1)], 2, 0, 'delete it, then /clear and type resume'],
  ['the skills\' question right after a warned line, session start 0', [L.warned('s1'), L.paused(QUESTION)], 2, 0, 'answer in the pane, then /clear and type resume'],
  ['the skills\' question after an on line and no warned line', [L.on, L.paused(QUESTION)], 2, 0, 'answer in the pane'],
  ['the skills\' question after a warned line at line 1, session start 2', [L.warned('s1'), L.ready, L.paused(QUESTION)], 3, 2, 'answer in the pane'],
  ['the skills\' question after a cycle line that follows a warned line', [L.warned('s1'), L.cycle(1, 'ab12'), L.paused(QUESTION)], 3, 0, 'answer in the pane'],
  ['Codex\'s API error right after a warned line, session start 0', [L.warned('s1'), L.paused('Codex API error: overloaded', 's1')], 2, 0, 'retry in the pane, then /clear and type resume'],
  ['Codex\'s API error with no anchor before it', [L.paused('Codex API error: overloaded', 's1')], 1, 0, 'retry in the pane'],
  ['Claude\'s API error after a warned line', [L.warned('s1'), L.paused(R9, 's1')], 2, 0, 'retry in the pane'],
]
for (const [name, lines, line, start, want] of table('PAUSE_ACTION_AT', PAUSE_ACTION_AT)) {
  test(`pauseActionAt: ${name}: ${show(want)}`, () => {
    const es = rec(lines)
    assert.equal(pauseActionAt(at(es, line), es, start), want)
  })
}

// ---------------------------------------------------------------- autocycleToken

// [case, record lines, startLine, sessionId, want]
const AUTOCYCLE_TOKEN = [
  ['R1 the only pause, standing', [L.on, L.warned('s1'), L.paused(R1)], 0, 's1', `auto-cycle paused·${R1.slice(0, 40)}`],
  ['R1 then R5 standing', [L.on, L.warned('s1'), L.paused(R1), L.paused(R5)], 0, 's1', `auto-cycle paused·${R5}`],
  ['cycle 3 under cap 10, nothing standing', [L.on, L.cycle(3, 'ab12'), L.ready], 0, 's1', 'auto-cycle on·cycle 3 of 10'],
  ['cycle 3 under a later cap 20', [L.on, L.cycle(3, 'ab12'), L.on20], 0, 's1', 'auto-cycle on·cycle 3 of 20'],
  ['a record holding only an Open state line', [L.open], 0, 's1', 'auto-cycle on·cycle 0 of 10'],
  ['only R8 tagged s2 standing, for session s1', [L.on, L.warned('s1'), L.paused(R8, 's2')], 0, 's1', 'auto-cycle on·cycle 0 of 10'],
  ['only R8 tagged s2 standing, no session', [L.on, L.warned('s1'), L.paused(R8, 's2')], 0, null, `auto-cycle paused·${R8}`],
]
for (const [name, lines, start, sid, want] of table('AUTOCYCLE_TOKEN', AUTOCYCLE_TOKEN)) {
  test(`autocycleToken: ${name}: ${show(want)}`, () => assert.equal(autocycleToken(rec(lines), start, sid), want))
}

// ---------------------------------------------------------------- claimKey

// [case, record lines, sessionId, want]
const CLAIM_KEY = [
  ['a ready line at 2, then an R2 pause at 3 that an Open line at 4 resolved', [L.on, L.ready, L.paused(R2), L.open], 's1', 3],
  ['a ready line at 2, then R8 tagged s2 at 3, for session s1', [L.on, L.ready, L.paused(R8, 's2')], 's1', 2],
  ['a ready line at 2, then R8 tagged s2 at 3, no session', [L.on, L.ready, L.paused(R8, 's2')], null, 3],
  ['a ready line at 2, then R8 tagged s1 at 3, for session s1', [L.on, L.ready, L.paused(R8, 's1')], 's1', 3],
  ['only a state line', [L.open], 's1', 0],
]
for (const [name, lines, sid, want] of table('CLAIM_KEY', CLAIM_KEY)) {
  test(`claimKey: ${name}: line ${want}`, () => assert.equal(claimKey(rec(lines), sid), want))
}

// ---------------------------------------------------------------- repoOf, stopFileRepo

const has = (...paths) => (p) => paths.includes(p)
const REPO_OF = [
  ['a file two folders under a .git', '/a/b/c/rec.md', ['/a/.git'], '/a'],
  ['a file beside a .git', '/a/b/rec.md', ['/a/b/.git', '/a/.git'], '/a/b'],
  ['a file with no .git above it', '/a/b/c/rec.md', [], '/a/b/c'],
  ['a path with .. in it that resolves to a file one folder under a .git', '/a/b/../c/rec.md', ['/a/.git'], '/a'],
]
for (const [name, file, paths, want] of table('REPO_OF', REPO_OF)) {
  test(`repoOf: ${name}: ${want}`, () => assert.equal(repoOf(file, has(...paths)), want))
}

const STOP_FILE_REPO = [
  ['the stop file in the second repo only', ['/p', '/r'], ['/r/.doctrine/auto-cycle.stop'], '/r'],
  ['the stop file in both repos', ['/p', '/r'], ['/p/.doctrine/auto-cycle.stop', '/r/.doctrine/auto-cycle.stop'], '/p'],
  ['a null first repo and the stop file in the second', [null, '/r'], ['/r/.doctrine/auto-cycle.stop'], '/r'],
  ['no stop file', ['/p', '/r'], [], null],
]
for (const [name, repos, paths, want] of table('STOP_FILE_REPO', STOP_FILE_REPO)) {
  test(`stopFileRepo: ${name}: ${want}`, () => assert.equal(stopFileRepo(repos, has(...paths)), want))
}

// ---------------------------------------------------------------- autoCycleActive, pausingStates

// [case, record lines, stopFilePresent, want]
const ACTIVE = [
  ['Open, on, no stop file', [L.open, L.on], false, true],
  ['Blocked, on, no stop file', [L.blocked, L.on], false, true],
  ['Open, on, a stop file', [L.open, L.on], true, false],
  ['Exited, on, no stop file', [L.exited, L.on], false, false],
  ['Open, on, then Exited', [L.open, L.on, L.exited], false, false],
  ['Open, on then off', [L.open, L.on, L.off], false, false],
  ['Open, no on line', [L.open, L.ready], false, false],
  ['on, no state line', [L.on], false, false],
]
for (const [name, lines, stop, want] of table('ACTIVE', ACTIVE)) {
  test(`autoCycleActive: ${name}: ${want}`, () => assert.equal(autoCycleActive(rec(lines), stop), want))
}

const NO_PAUSING = { blocked: null, alarm: null, question: null }
// [case, record lines, want]
const PAUSING = [
  ['an Open state line', [L.open], NO_PAUSING],
  ['the state line "State: Blocked on q1"', [L.blocked], { ...NO_PAUSING, blocked: 'State: Blocked on q1' }],
  ['Blocked then Open', [L.blocked, L.open], NO_PAUSING],
  ['a round alarm', [L.open, L.alarm('round')], { ...NO_PAUSING, alarm: 'round' }],
  ['a round alarm then a ruling', [L.alarm('round'), L.ruling], NO_PAUSING],
  ['a round alarm, a ruling, then a time alarm', [L.alarm('round'), L.ruling, L.alarm('time')], { ...NO_PAUSING, alarm: 'time' }],
  ['q1 opened', [L.opened('q1')], { ...NO_PAUSING, question: { id: 'q1', text: 'which way?' } }],
  ['q1 opened, q2 answered', [L.opened('q1'), L.answered('q2')], { ...NO_PAUSING, question: { id: 'q1', text: 'which way?' } }],
  ['q1 opened, q1 answered', [L.opened('q1'), L.answered('q1')], NO_PAUSING],
  ['q1 answered, then q1 opened', [L.answered('q1'), L.opened('q1')], { ...NO_PAUSING, question: { id: 'q1', text: 'which way?' } }],
]
for (const [name, lines, want] of table('PAUSING', PAUSING)) {
  test(`pausingStates: ${name}: ${show(want)}`, () => assert.deepEqual(pausingStates(rec(lines)), want))
}
test('pausingStates: null entries are none of the three', () => assert.deepEqual(pausingStates(null), NO_PAUSING))

// ---------------------------------------------------------------- endsReady, backgroundLive, nonEmpty, inFlightIds

const ENDS_READY = [
  ['the ready line last', 'Handoff written.\nauto-cycle: ready', true],
  ['the ready line last with trailing blank lines', 'Handoff written.\nauto-cycle: ready\n\n', true],
  ['the ready line as a list item in inline code', 'Done.\n- `auto-cycle: ready`', true],
  ['the ready line in bold', 'Done.\n**auto-cycle: ready**', true],
  ['the ready line with the line "more to say" after it', 'auto-cycle: ready\nmore to say', false],
  ['the ready line with words after it on its line', 'auto-cycle: ready now', false],
  ['no message', undefined, false],
]
for (const [name, message, want] of table('ENDS_READY', ENDS_READY)) {
  test(`endsReady: ${name}: ${want}`, () => assert.equal(endsReady(message), want))
}

const BACKGROUND_LIVE = [
  ['tasks completed, failed and killed', [{ id: 'a', status: 'completed' }, { id: 'b', status: 'failed' }, { id: 'c', status: 'killed' }], false],
  ['one running task', [{ id: 'a', status: 'running' }], true],
  ['a task with no status', [{ id: 'a' }], true],
  ['a task with an unknown status', [{ id: 'a', status: 'pending' }], true],
  ['a non-object entry', ['a'], true],
  ['an empty list', [], false],
  ['no value', undefined, false],
  ['an empty object', {}, false],
  ['an object with a key', { a: 1 }, true],
]
for (const [name, tasks, want] of table('BACKGROUND_LIVE', BACKGROUND_LIVE)) {
  test(`backgroundLive: ${name}: ${want}`, () => assert.equal(backgroundLive(tasks), want))
}

const NON_EMPTY = [
  ['undefined', undefined, false], ['null', null, false], ['an empty list', [], false], ['an empty object', {}, false],
  ['a list of one', ['x'], true], ['an object with a key', { a: 1 }, true], ['the string "x"', 'x', true], ['the empty string', '', false], ['zero', 0, false],
]
for (const [name, v, want] of table('NON_EMPTY', NON_EMPTY)) {
  test(`nonEmpty: ${name}: ${want}`, () => assert.equal(nonEmpty(v), want))
}

test('inFlightIds: tasks with ids "a" and 2, a null id, no id, a string and null are the set {"a", "2"}; an empty list is the empty set; an object and undefined are null', () => {
  assert.deepEqual(inFlightIds([{ id: 'a', status: 'running' }, { id: 2 }, { id: null }, { type: 't' }, 'x', null]), new Set(['a', '2']))
  assert.deepEqual(inFlightIds([]), new Set())
  assert.equal(inFlightIds({ a: 1 }), null)
  assert.equal(inFlightIds(undefined), null)
})

// ---------------------------------------------------------------- seatLive

const LIVE_OPTS = { resultExists: false, jobStatus: null, jobMissing: false, inFlight: null, foundJob: null }
const GP = { role: 'general-purpose', agent_id: 'a1' }
const CODEX = { role: 'codex:codex-rescue', agent_id: 'a1' }
// A job record as codexJobMatch in dctr-naming.mjs selects one from the scan in dctr-state.mjs.
const JOB = (status) => ({ status, workspaceRoot: '/w', createdAt: '2026-12-01T00:00:00.000Z', file: '/c/plugins/data/codex-openai-codex/state/w-0123456789abcdef/jobs/task-1.json' })
// [case, seat, options over LIVE_OPTS, want]
const SEAT_LIVE = [
  ['a gate with no result file', { role: 'gate', file: '/r/g.out' }, {}, true],
  ['a gate with its result file', { role: 'gate', file: '/r/g.out' }, { resultExists: true }, false],
  ['a seat its stop marked stopped, its marker naming a pane', { ...GP, paneId: 'p9', stopped: true }, {}, false],
  ['a seat with a codex job link, the job running', { ...CODEX, codexJob: '/j.json' }, { jobStatus: 'running' }, true],
  ['a seat with a codex job link, the job completed', { ...CODEX, codexJob: '/j.json' }, { jobStatus: 'completed' }, false],
  ['a seat with a codex job link, the job queued', { ...CODEX, codexJob: '/j.json' }, { jobStatus: 'queued' }, true],
  ['a seat with a codex job link, the status unreadable', { ...CODEX, codexJob: '/j.json' }, { jobStatus: null }, true],
  ['a seat with a codex job link, the job running, an empty in-flight list', { ...CODEX, codexJob: '/j.json' }, { jobStatus: 'running', inFlight: new Set() }, true],
  ['a seat with a codex job link, the job completed, an empty in-flight list', { ...CODEX, codexJob: '/j.json' }, { jobStatus: 'completed', inFlight: new Set() }, false],
  ['a seat with a codex job link, the job file gone', { ...CODEX, codexJob: '/j.json' }, { jobStatus: null, jobMissing: true }, false],
  ['a general-purpose seat, in-flight list unknown', GP, {}, true],
  ['a general-purpose seat the in-flight list names', GP, { inFlight: new Set(['a1']) }, true],
  ['a general-purpose seat the in-flight list does not name', GP, { inFlight: new Set(['b2']) }, false],
  ['an unlisted codex seat, its found job running', CODEX, { inFlight: new Set(), foundJob: JOB('running') }, true],
  ['an unlisted codex seat, the job scan unreadable (an empty record)', CODEX, { inFlight: new Set(), foundJob: {} }, true],
  ['an unlisted codex seat, its found job completed', CODEX, { inFlight: new Set(), foundJob: JOB('completed') }, false],
  ['an unlisted codex seat, no job found', CODEX, { inFlight: new Set(), foundJob: null }, false],
]
for (const [name, seat, opts, want] of table('SEAT_LIVE', SEAT_LIVE)) {
  test(`seatLive: ${name}: ${want}`, () => assert.equal(seatLive(seat, { ...LIVE_OPTS, ...opts }), want))
}

// ---------------------------------------------------------------- treeExcludes

test('treeExcludes: a record at /r/.doctrine/records/x.md in repo /r excludes the memory file, the handoffs, the auto-cycle files, the record and its run-state file; in repo /o, only the first three', () => {
  assert.deepEqual(treeExcludes('/r/.doctrine/records/x.md', '/r'),
    ['SESSION_MEMORY.md', 'docs/handoffs', ':(glob).doctrine/auto-cycle*', '.doctrine/records/x.md', ':(glob).doctrine/records/x-run-state*'])
  assert.deepEqual(treeExcludes('/r/.doctrine/records/x.md', '/o'), ['SESSION_MEMORY.md', 'docs/handoffs', ':(glob).doctrine/auto-cycle*'])
})

// ---------------------------------------------------------------- cycleProgress

// [case, record lines, hashNow, want]
const PROGRESS = [
  ['no cycle line, on cap 10', [L.on], 'ab12', { n: 1, cap: 10, pause: null }],
  ['cycle 2, no on line', [L.cycle(2, 'ab12')], 'cd34', { n: 3, cap: 10, pause: null }],
  ['cycle 4 under cap 10', [L.on, L.cycle(4, 'ab12')], 'cd34', { n: 5, cap: 10, pause: null }],
  ['cycle 9 under cap 10', [L.on, L.cycle(9, 'ab12')], 'cd34', { n: 10, cap: 10, pause: null }],
  ['cycle 10 under cap 10', [L.on, L.cycle(10, 'ab12')], 'cd34', { n: 11, cap: 10, pause: 'cap 10' }],
  ['cycle 10 under cap 10, then an on line with cap 20', [L.on, L.cycle(10, 'ab12'), L.on20], 'cd34', { n: 11, cap: 20, pause: null }],
  ['cycle 20 under cap 20', [L.on20, L.cycle(20, 'ab12')], 'cd34', { n: 21, cap: 20, pause: 'cap 20' }],
  ['two cycles, one tree, no work, the tree unchanged now', [L.on, L.cycle(1, 'ab12'), L.cycle(2, 'ab12')], 'ab12', { n: 3, cap: 10, pause: 'no progress' }],
  ['two cycles, one tree, no work, the tree changed now', [L.on, L.cycle(1, 'ab12'), L.cycle(2, 'ab12')], 'cd34', { n: 3, cap: 10, pause: null }],
  ['two cycles, the tree changed between them, unchanged since', [L.on, L.cycle(1, 'ab12'), L.cycle(2, 'cd34')], 'cd34', { n: 3, cap: 10, pause: null }],
  ['two cycles, a relay line between them', [L.on, L.cycle(1, 'ab12'), L.relay, L.cycle(2, 'ab12')], 'ab12', { n: 3, cap: 10, pause: null }],
  ['two cycles, a finding raised between them', [L.on, L.cycle(1, 'ab12'), `- finding: F1 raised ${T} blocking a defect`, L.cycle(2, 'ab12')], 'ab12', { n: 3, cap: 10, pause: null }],
  ['two cycles, a finding cleared between them', [L.on, L.cycle(1, 'ab12'), `- finding: F1 cleared ${T} the diff`, L.cycle(2, 'ab12')], 'ab12', { n: 3, cap: 10, pause: null }],
  ['two cycles, a ruling line between them', [L.on, L.cycle(1, 'ab12'), L.ruling, L.cycle(2, 'ab12')], 'ab12', { n: 3, cap: 10, pause: null }],
  ['cap 10, two cycles, one tree, a handoff\'s wave between them, the tree unchanged now', [L.on, L.cycle(1, 'ab12'), L.waveVia, L.cycle(2, 'ab12')], 'ab12', { n: 3, cap: 10, pause: 'no progress' }],
  ['two cycles, a seat\'s wave between them', [L.on, L.cycle(1, 'ab12'), L.wave, L.cycle(2, 'ab12')], 'ab12', { n: 3, cap: 10, pause: null }],
  ['two cycles, a round line after the second', [L.on, L.cycle(1, 'ab12'), L.cycle(2, 'ab12'), L.round], 'ab12', { n: 3, cap: 10, pause: null }],
]
for (const [name, lines, hash, want] of table('PROGRESS', PROGRESS)) {
  test(`cycleProgress: ${name}: ${show(want)}`, () => assert.deepEqual(cycleProgress(rec(lines), hash), want))
}

// ---------------------------------------------------------------- cycleDecision

// Every key hooks/dctr-cycle.mjs passes; handoffLanded, paneSession and progress are functions there, as here.
const FACTS = {
  sessionId: 's1', host: 'claude', stopRepo: null, blocked: null, alarm: null, question: null, warned: true,
  pausedAfterWarned: false, backgroundTasks: false, liveWork: null, sessionCrons: false, ready: true,
  landed: true, contained: false, stopHookActive: false, pane: 's1', progress: { n: 3, cap: 10, pause: null }, claimTaken: false,
}
const decide = (over) => {
  const { landed, pane, progress, ...f } = { ...FACTS, ...over }, calls = []
  const lazy = (name, value) => () => { calls.push(name); return value }
  const got = cycleDecision({ ...f, handoffLanded: lazy('handoffLanded', landed), paneSession: lazy('paneSession', pane), progress: lazy('progress', progress) })
  return { got, calls }
}
const pause = (code, reason) => ({ act: 'pause', code, reason })
const ALL = ['handoffLanded', 'paneSession', 'progress']
// [case, facts over FACTS, want, the lazy facts called]
const DECISION = [
  ['a ready Stop with every check clear', {}, { act: 'launch', n: 3, reason: 'cycle 3 of 10' }, ALL],
  ['the stop file in /r', { stopRepo: '/r' }, pause('R1', R1), []],
  ['the stop file and a Blocked phase', { stopRepo: '/r', blocked: 'State: Blocked on q1' }, pause('R1', R1), []],
  ['a Blocked phase', { blocked: 'State: Blocked on q1' }, pause('R2', R2), []],
  ['a round alarm with no ruling', { alarm: 'round' }, pause('R3', R3), []],
  ['an open question q1', { question: { id: 'q1', text: 'which way?' } }, pause('R4', R4), []],
  ['no warned line for this session', { warned: false }, { act: 'none', reason: 'no warned line for this session' }, []],
  ['a pause after this session\'s warned line', { pausedAfterWarned: true }, { act: 'none', reason: "an unresolved paused line follows this session's warned line" }, []],
  ['stop_hook_active with the claim taken and a message not ready', { stopHookActive: true, claimTaken: true, ready: false }, pause('R11', 'could not cycle: another Stop hook kept the session running'), []],
  ['running background tasks', { backgroundTasks: true }, { act: 'wait', reason: 'background tasks are running' }, []],
  ['a live seat', { liveWork: 'seat a1 is live' }, { act: 'wait', reason: 'seat a1 is live' }, []],
  ['scheduled session crons', { sessionCrons: true }, { act: 'wait', reason: 'session crons are scheduled' }, []],
  ['a message not ending with the ready line', { ready: false }, { act: 'wait', reason: 'the last assistant message does not end with the ready line' }, []],
  ['a handoff not landed', { landed: false }, pause('R10', 'could not cycle: handoff not written'), ['handoffLanded']],
  ['a contained session', { contained: true }, pause('R13', 'could not cycle: contained session'), ['handoffLanded']],
  ['stop_hook_active with the claim not taken', { stopHookActive: true }, pause('R11', 'could not cycle: another Stop hook kept the session running'), ['handoffLanded']],
  ['a pane lookup failing with lookup', { pane: { error: 'lookup' } }, pause('R17', 'could not type into the pane: herdr could not read the pane'), ['handoffLanded', 'paneSession']],
  ['a pane lookup failing with noPane', { pane: { error: 'noPane' } }, pause('R17', 'could not type into the pane: this session is not in a herdr pane'), ['handoffLanded', 'paneSession']],
  ['a pane lookup failing with a key R17_WHY lacks', { pane: { error: 'bogus' } }, pause('R17', 'could not type into the pane: an unexpected error'), ['handoffLanded', 'paneSession']],
  ['another Claude session in the pane', { pane: 's2' }, pause('R12', 'could not cycle: this pane now runs a different Claude session'), ['handoffLanded', 'paneSession']],
  ['another Codex session in the pane', { host: 'codex', pane: 's2' }, pause('R12', 'could not cycle: this pane now runs a different Codex session'), ['handoffLanded', 'paneSession']],
  ['a tree that could not be hashed', { progress: { error: 'hash' } }, pause('R17', 'could not type into the pane: the working tree could not be hashed'), ALL],
  ['a progress error with a key R17_WHY lacks', { progress: { error: 'bogus' } }, pause('R17', 'could not type into the pane: an unexpected error'), ALL],
  ['no progress in two cycles', { progress: { n: 5, cap: 10, pause: 'no progress' } }, pause('R6', 'no progress in 2 cycles'), ALL],
  ['the cycle cap reached', { progress: { n: 11, cap: 10, pause: 'cap 10' } }, pause('R5', R5), ALL],
  ['the claim for this ready line already taken', { claimTaken: true }, { act: 'none', reason: 'the claim for this ready line is already taken' }, ALL],
]
for (const [name, over, want, calls] of table('DECISION', DECISION)) {
  test(`cycleDecision: ${name}: ${show(want)}, calling ${calls.length ? calls.join(', ') : 'no lazy fact'}`, () => {
    assert.deepEqual(decide(over), { got: want, calls })
  })
}

// ---------------------------------------------------------------- notifyDecision

// Every key hooks/dctr-cycle.mjs passes; lastStop is the Stop facts file as it reads it back: what its Stop writes,
// null when none can be read, or, read defensively, a file missing a field, which the Stop never writes.
const IDLE_STOP = { backgroundEmpty: true, cronsEmpty: true, ready: false, inFlight: [] }
const NOTIFY_FACTS = { error: undefined, claimHeld: false, host: 'claude', why: undefined, liveWork: null, lastStop: IDLE_STOP }
// A Codex Stop writes no in-flight ids (hooks/dctr-cycle.mjs: inFlight null on Codex).
const CODEX_STOP = { ...IDLE_STOP, inFlight: null }
// [case, event, facts over NOTIFY_FACTS, want]
const NOTIFY = [
  ['a StopFailure with error overloaded on Claude', 'StopFailure', { error: 'overloaded' }, R9],
  ['a StopFailure with error overloaded on Codex, after a Codex Stop', 'StopFailure', { error: 'overloaded', host: 'codex', lastStop: CODEX_STOP }, 'Codex API error: overloaded'],
  ['a StopFailure with no error on Claude', 'StopFailure', {}, 'Claude API error: unknown'],
  ['a permission prompt', 'permission_prompt', {}, 'waiting for your permission approval'],
  ['unknown background work on Codex after a Codex Stop, why ps failed', 'background_unknown', { why: 'ps failed', host: 'codex', lastStop: CODEX_STOP }, UNKNOWN_BG],
  ['unknown background work on Codex after a Codex Stop, no why', 'background_unknown', { host: 'codex', lastStop: CODEX_STOP }, 'could not tell whether background work is still running: unknown'],
  ['another notification type', 'auth_success', {}, null],
  ['an idle prompt after an idle Stop', 'idle_prompt', {}, R8],
  ['an idle prompt while a claim is held', 'idle_prompt', { claimHeld: true }, null],
  ['an idle prompt while a seat is live', 'idle_prompt', { liveWork: 'seat a1 is live' }, null],
  ['an idle prompt after a Stop with live background tasks', 'idle_prompt', { lastStop: { ...IDLE_STOP, backgroundEmpty: false } }, null],
  ['an idle prompt after a Stop with session crons', 'idle_prompt', { lastStop: { ...IDLE_STOP, cronsEmpty: false } }, null],
  ['an idle prompt after a ready Stop', 'idle_prompt', { lastStop: { ...IDLE_STOP, ready: true } }, null],
  ['an idle prompt with no Stop facts', 'idle_prompt', { lastStop: null }, null],
  ['an idle prompt after Stop facts missing ready', 'idle_prompt', { lastStop: { backgroundEmpty: true, cronsEmpty: true, inFlight: [] } }, null],
]
for (const [name, event, over, want] of table('NOTIFY', NOTIFY)) {
  test(`notifyDecision: ${name}: ${show(want)}`, () => assert.equal(notifyDecision(event, { ...NOTIFY_FACTS, ...over }), want))
}
