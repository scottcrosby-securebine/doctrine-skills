// node:test suite over hooks/dctr-naming.mjs: each export tested at its own seam. Pure: no tmp dir, no process, no
// herdr, no file read; SEAT_HISTFILE is compared against os.homedir(). Each title names the inputs its test hands the
// export and the answer it asserts, and nothing else.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import {
  PREFIX, AGENT_NAME_RE, ID_RE, slug, agentName, tabLabel, transcriptPath, isSeatEvent, notSeatReason, termHost,
  herdrPane, skipReason, placeSkipReason, MAX_SEAT_INDEX, nextIndex, parseHerdr, shq, stopAction, tabCreateArgs,
  cwdArgs, SEAT_HISTFILE, seatEnvArgs, SIDE_CAP, SIDE_RATIO, isSideSeat, seatPlacement, staleSideSeats, TOKEN_TTL_MS,
  metadataTokenArgs, paneToken, splitTarget, splitPaneArgs, errorLabel, CODEX_ROLE, codexTerminal, codexJobMatch,
  GATE_ROLE, sweepAction, movedGateName, movedGateVerdict, SELF_PANE, gateRunCommand, exitLine,
} from './dctr-naming.mjs'
import * as naming from './dctr-naming.mjs'

const HIST = ['--env', `HISTFILE=${os.homedir()}/.dctr_history`]
const side = (paneId) => ({ paneId, tabId: null })
const bare = (paneId) => ({ paneId })
const tabSeat = (paneId, tabId) => ({ paneId, tabId })
const job = (id, workspaceRoot, createdAt, extra = {}) => ({ id, workspaceRoot, createdAt, ...extra })
const ms = (iso) => Date.parse(iso)
const FULL_TUI = { TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p8', HERDR_WORKSPACE_ID: 'w1' }

test('the constants: PREFIX dctr, MAX_SEAT_INDEX 999, SIDE_CAP 6, SIDE_RATIO 0.4, TOKEN_TTL_MS 3600000, CODEX_ROLE codex:codex-rescue, GATE_ROLE gate, SELF_PANE @self', () => {
  assert.equal(PREFIX, 'dctr')
  assert.equal(MAX_SEAT_INDEX, 999)
  assert.equal(SIDE_CAP, 6)
  assert.equal(SIDE_RATIO, 0.4)
  assert.equal(TOKEN_TTL_MS, 3600000)
  assert.equal(CODEX_ROLE, 'codex:codex-rescue')
  assert.equal(GATE_ROLE, 'gate')
  assert.equal(SELF_PANE, '@self')
})

test('AGENT_NAME_RE takes dctr-explore-1, dctr_work and a 32-character name, and refuses Dctr-explore-1, DCTR-1, 1dctr and a 33-character name', () => {
  assert.ok(AGENT_NAME_RE.test('dctr-explore-1'))
  assert.ok(AGENT_NAME_RE.test('dctr_work'))
  assert.ok(AGENT_NAME_RE.test(`d${'a'.repeat(31)}`))
  assert.ok(!AGENT_NAME_RE.test('Dctr-explore-1'))
  assert.ok(!AGENT_NAME_RE.test('DCTR-1'))
  assert.ok(!AGENT_NAME_RE.test('1dctr'))
  assert.ok(!AGENT_NAME_RE.test(`d${'a'.repeat(32)}`))
})

test('ID_RE takes E20, 7x, e20-unit_naming and a 24-character id, and refuses a 25-character id, 25 digits, -E20 and E20.1', () => {
  assert.ok(ID_RE.test('E20'))
  assert.ok(ID_RE.test('7x'))
  assert.ok(ID_RE.test('e20-unit_naming'))
  assert.ok(ID_RE.test('a'.repeat(24)))
  assert.ok(!ID_RE.test('a'.repeat(25)))
  assert.ok(!ID_RE.test('1'.repeat(25)))
  assert.ok(!ID_RE.test('-E20'))
  assert.ok(!ID_RE.test('E20.1'))
})

test('slug gives explore for Explore and for Explore!, plan-agent for "Plan  Agent", codex-codex-rescue for codex:codex-rescue, a-b for "a*/b", and seat for empty, undefined, "::" and "***"', () => {
  assert.equal(slug('Explore'), 'explore')
  assert.equal(slug('Explore!'), 'explore')
  assert.equal(slug('Plan  Agent'), 'plan-agent')
  assert.equal(slug('codex:codex-rescue'), 'codex-codex-rescue')
  assert.equal(slug('a*/b'), 'a-b')
  assert.equal(slug(''), 'seat')
  assert.equal(slug(undefined), 'seat')
  assert.equal(slug('::'), 'seat')
  assert.equal(slug('***'), 'seat')
})

test('agentName gives dctr-explore-1 for Explore at 1 and dctr-plan-12 for Plan at 12, and for a role of 60 letters cycling a to z at counter 999 gives dctr- and the role\'s first 23 letters and -999, 32 characters', () => {
  assert.equal(agentName('Explore', 1), 'dctr-explore-1')
  assert.equal(agentName('Plan', 12), 'dctr-plan-12')
  const role = Array.from({ length: 60 }, (_, i) => String.fromCharCode(97 + (i % 26))).join('')
  assert.equal(agentName(role, 999), 'dctr-abcdefghijklmnopqrstuvw-999')
})

test('tabLabel gives "dctr · explore · 2" for Explore at 2 and "dctr · plan-agent · 7" for "Plan Agent" at 7', () => {
  assert.equal(tabLabel('Explore', 2), 'dctr · explore · 2')
  assert.equal(tabLabel('Plan Agent', 7), 'dctr · plan-agent · 7')
})

test('nextIndex for Explore gives 1 with nothing taken, 2 with only dctr-explore-1 taken, 2 with dctr-explore-1 and dctr-plan-2 taken, 1 with only dctr-plan-1 taken, and 3 with dctr-explore-2 and dctr-explore-1 taken; for Plan gives 2 with only dctr-plan-1 taken', () => {
  assert.equal(nextIndex('Plan', ['dctr-plan-1']), 2)
  assert.equal(nextIndex('Explore', []), 1)
  assert.equal(nextIndex('Explore', ['dctr-explore-1']), 2)
  assert.equal(nextIndex('Explore', ['dctr-explore-1', 'dctr-plan-2']), 2)
  assert.equal(nextIndex('Explore', ['dctr-plan-1']), 1)
  assert.equal(nextIndex('Explore', ['dctr-explore-2', 'dctr-explore-1']), 3)
})

test('nextIndex for Explore gives 999 with dctr-explore-1 to dctr-explore-998 taken, and null with dctr-explore-1 to dctr-explore-999 taken', () => {
  const names = (k) => Array.from({ length: k }, (_, i) => `dctr-explore-${i + 1}`)
  assert.equal(nextIndex('Explore', names(998)), 999)
  assert.equal(nextIndex('Explore', names(999)), null)
})

test('transcriptPath gives /c/p/s1/subagents/agent-a9.jsonl for /c/p/s1.jsonl and a9, and /d/q/s2/subagents/agent-b7.jsonl for /d/q/s2.jsonl and b7', () => {
  assert.equal(transcriptPath('/c/p/s1.jsonl', 'a9'), '/c/p/s1/subagents/agent-a9.jsonl')
  assert.equal(transcriptPath('/d/q/s2.jsonl', 'b7'), '/d/q/s2/subagents/agent-b7.jsonl')
})

test('transcriptPath gives null for an empty or undefined parent transcript and for an empty or undefined agent id', () => {
  assert.equal(transcriptPath('', 'a9'), null)
  assert.equal(transcriptPath(undefined, 'a9'), null)
  assert.equal(transcriptPath('/c/p/s1.jsonl', ''), null)
  assert.equal(transcriptPath('/c/p/s1.jsonl', undefined), null)
})

test('isSeatEvent is true for agent_id a1 with agent_type Explore and agent_id b2 with codex:codex-rescue, and notSeatReason gives null for both', () => {
  for (const p of [{ agent_id: 'a1', agent_type: 'Explore' }, { agent_id: 'b2', agent_type: 'codex:codex-rescue' }]) {
    assert.equal(isSeatEvent(p), true, JSON.stringify(p))
    assert.equal(notSeatReason(p), null, JSON.stringify(p))
  }
})

test('isSeatEvent is false for agent_type Explore with no agent_id, for {} and for null, and notSeatReason names the parent for all three', () => {
  const parent = 'not a seat event: no agent_id, so this is the parent'
  for (const p of [{ agent_type: 'Explore' }, {}, null]) {
    assert.equal(isSeatEvent(p), false, JSON.stringify(p))
    assert.equal(notSeatReason(p), parent, JSON.stringify(p))
  }
})

test('isSeatEvent is false for agent_id a1 with an empty agent_type, and notSeatReason names Claude Code\'s forked queries, not a dispatched seat', () => {
  assert.equal(isSeatEvent({ agent_id: 'a1', agent_type: '' }), false)
  assert.equal(notSeatReason({ agent_id: 'a1', agent_type: '' }),
    'not a seat event: agent_type is empty, so this is one of Claude Code\'s own forked queries (prompt suggestion, memory extraction), not a dispatched seat')
})

test('termHost reads TERM_PROGRAM=herdr with HERDR_ENV=1 as herdr with no pane id, with HC_TERMINAL_ID set and no pane id, and with a pane id, a workspace id and HC_TERMINAL_ID set', () => {
  assert.equal(termHost({ TERM_PROGRAM: 'herdr', HERDR_ENV: '1' }), 'herdr')
  assert.equal(termHost({ TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HC_TERMINAL_ID: 't1' }), 'herdr')
  assert.equal(termHost({ ...FULL_TUI, HC_TERMINAL_ID: 't1' }), 'herdr')
})

test('termHost reads HC_TERMINAL_ID t1 alone and t2 alone as herdr-core, and t1 with leaked HERDR_ENV=1 and pane and workspace ids and no TERM_PROGRAM, with TERM_PROGRAM=ghostty, and with TERM_PROGRAM=herdr but no HERDR_ENV', () => {
  assert.equal(termHost({ HC_TERMINAL_ID: 't1' }), 'herdr-core')
  assert.equal(termHost({ HC_TERMINAL_ID: 't2' }), 'herdr-core')
  assert.equal(termHost({ HC_TERMINAL_ID: 't1', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p1', HERDR_WORKSPACE_ID: 'w1' }), 'herdr-core')
  assert.equal(termHost({ HC_TERMINAL_ID: 't1', TERM_PROGRAM: 'ghostty' }), 'herdr-core')
  assert.equal(termHost({ TERM_PROGRAM: 'herdr', HC_TERMINAL_ID: 't1' }), 'herdr-core')
})

test('termHost reads HERDR_ENV=1 with TERM_PROGRAM=tmux, no pane id and no HC_TERMINAL_ID as herdr, and an empty environment and HERDR_ENV=0 alone as null', () => {
  assert.equal(termHost({ TERM_PROGRAM: 'tmux', HERDR_ENV: '1' }), 'herdr')
  assert.equal(termHost({}), null)
  assert.equal(termHost({ HERDR_ENV: '0' }), null)
})

test('herdrPane gives w1:p8 in a herdr TUI with that pane id and a workspace id and without a workspace id, w3:p2 for HERDR_ENV=1 with TERM_PROGRAM=tmux, pane id w3:p2 and no HC_TERMINAL_ID, and null in herdr-core with a leaked pane id, with only a pane id, with TERM_PROGRAM=ghostty alone and for an empty environment', () => {
  assert.equal(herdrPane(FULL_TUI), 'w1:p8')
  assert.equal(herdrPane({ TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p8' }), 'w1:p8')
  assert.equal(herdrPane({ TERM_PROGRAM: 'tmux', HERDR_ENV: '1', HERDR_PANE_ID: 'w3:p2' }), 'w3:p2')
  assert.equal(herdrPane({ HC_TERMINAL_ID: 't1', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p8' }), null)
  assert.equal(herdrPane({ HERDR_PANE_ID: 'w1:p8' }), null)
  assert.equal(herdrPane({ TERM_PROGRAM: 'ghostty' }), null)
  assert.equal(herdrPane({}), null)
})

test('sessionPane gives w1:p8 in a herdr TUI pane w1:p8, also with HC_TERMINAL_ID t1 nested; t1 in herdr-core with HC_TERMINAL_ID t1, also with a leaked HERDR_ENV=1 and pane id w1:p8; and null with only a pane id, with TERM_PROGRAM=herdr and HERDR_ENV=1 and no pane id, and for an empty environment', () => {
  const sessionPane = (env) => naming.sessionPane?.(env)
  assert.equal(sessionPane(FULL_TUI), 'w1:p8')
  assert.equal(sessionPane({ ...FULL_TUI, HC_TERMINAL_ID: 't1' }), 'w1:p8')
  assert.equal(sessionPane({ HC_TERMINAL_ID: 't1' }), 't1')
  assert.equal(sessionPane({ HC_TERMINAL_ID: 't1', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p8' }), 't1')
  assert.equal(sessionPane({ HERDR_PANE_ID: 'w1:p8' }), null)
  assert.equal(sessionPane({ TERM_PROGRAM: 'herdr', HERDR_ENV: '1' }), null)
  assert.equal(sessionPane({}), null)
})

const CORE_REASON = /^running in herdr-core \(HC_TERMINAL_ID set/
const NO_ENV = 'not running inside a herdr pane (HERDR_ENV is not 1)'
const NO_WS = 'no HERDR_WORKSPACE_ID in the environment'
test('skipReason names herdr-core for HC_TERMINAL_ID alone and with leaked HERDR_ENV, pane and workspace ids and no TERM_PROGRAM, and is null for a herdr TUI pane with pane and workspace ids nested in herdr-core', () => {
  assert.match(skipReason({ HC_TERMINAL_ID: 't1' }), CORE_REASON)
  assert.match(skipReason({ HC_TERMINAL_ID: 't1', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p1', HERDR_WORKSPACE_ID: 'w1' }), CORE_REASON)
  assert.equal(skipReason({ ...FULL_TUI, HC_TERMINAL_ID: 't1' }), null)
})

test('skipReason names HERDR_ENV for an empty environment and for HERDR_ENV=0 with a workspace id and no HC_TERMINAL_ID, names the workspace id for a herdr TUI pane with a pane id and no workspace id, and is null for one with a workspace id, with and without a pane id', () => {
  assert.equal(skipReason({}), NO_ENV)
  assert.equal(skipReason({ HERDR_ENV: '0', HERDR_WORKSPACE_ID: 'w1' }), NO_ENV)
  assert.equal(skipReason({ TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p1' }), NO_WS)
  assert.equal(skipReason({ TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1' }), null)
  assert.equal(skipReason(FULL_TUI), null)
})

test('placeSkipReason is null for HC_TERMINAL_ID alone, with leaked HERDR_ENV=1 and a pane id, with leaked HERDR_ENV=1 and pane and workspace ids, the leaks with no TERM_PROGRAM, and for a herdr TUI pane with pane and workspace ids, and names HERDR_ENV for no host and the workspace id for a herdr TUI pane with a pane id and no workspace id', () => {
  assert.equal(placeSkipReason({ HC_TERMINAL_ID: 't1' }), null)
  assert.equal(placeSkipReason({ HC_TERMINAL_ID: 't1', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p1' }), null)
  assert.equal(placeSkipReason({ HC_TERMINAL_ID: 't1', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p1', HERDR_WORKSPACE_ID: 'w1' }), null)
  assert.equal(placeSkipReason(FULL_TUI), null)
  assert.equal(placeSkipReason({}), NO_ENV)
  assert.equal(placeSkipReason({ TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p1' }), NO_WS)
})

test('parseHerdr gives null for empty, spaces-and-newline, tab-only and undefined stdout, {result: {tab_id: w1:t2}} for that JSON with a trailing newline, the array [{pane_id: p1}] for that JSON with a leading space, and throws SyntaxError on "not json" and on a truncated {"result":', () => {
  assert.equal(parseHerdr(''), null)
  assert.equal(parseHerdr('  \n'), null)
  assert.equal(parseHerdr('\t\t'), null)
  assert.equal(parseHerdr(undefined), null)
  assert.deepEqual(parseHerdr('{"result":{"tab_id":"w1:t2"}}\n'), { result: { tab_id: 'w1:t2' } })
  const arr = parseHerdr(' [{"pane_id":"p1"}]')
  assert.ok(Array.isArray(arr))
  assert.deepEqual(arr, [{ pane_id: 'p1' }])
  assert.throws(() => parseHerdr('not json'), SyntaxError)
  assert.throws(() => parseHerdr('{"result":'), SyntaxError)
})

test('shq gives \'/a b/c\' for /a b/c, keeps $HOME, backticks and ${x} inside single quotes, writes each of two embedded quotes as \'\\\'\', and gives \'7\' for the number 7', () => {
  assert.equal(shq('/a b/c'), `'/a b/c'`)
  assert.equal(shq('$HOME `id` ${x}'), `'$HOME \`id\` \${x}'`)
  assert.equal(shq("it's Bob's"), `'it'\\''s Bob'\\''s'`)
  assert.equal(shq(7), `'7'`)
})

test('stopAction gives relabel for focused true and close for focused false', () => {
  assert.equal(stopAction({ focused: true }), 'relabel')
  assert.equal(stopAction({ focused: false }), 'close')
})

test('stopAction gives unknown for an undefined record, a null record, no focused field, focused "false", focused 0 and focused null', () => {
  for (const rec of [undefined, null, {}, { focused: 'false' }, { focused: 0 }, { focused: null }]) {
    assert.equal(stopAction(rec), 'unknown', JSON.stringify(rec))
  }
})

test('cwdArgs gives --cwd /r for /r and --cwd /s/t for /s/t, and nothing for undefined and for an empty string', () => {
  assert.deepEqual(cwdArgs('/r'), ['--cwd', '/r'])
  assert.deepEqual(cwdArgs('/s/t'), ['--cwd', '/s/t'])
  assert.deepEqual(cwdArgs(undefined), [])
  assert.deepEqual(cwdArgs(''), [])
})

test('SEAT_HISTFILE is .dctr_history under the home directory, and seatEnvArgs gives --env HISTFILE= that path', () => {
  assert.equal(SEAT_HISTFILE(), `${os.homedir()}/.dctr_history`)
  assert.deepEqual(seatEnvArgs(), HIST)
})

test('tabCreateArgs for workspace w2 and label "dctr · gate · 1" gives tab create --workspace w2 --label, --no-focus, HISTFILE and --cwd /r with cwd /r, the same without --cwd /r with no cwd, --workspace w7 for w7, and --label "dctr · watcher" for that label', () => {
  const base = ['tab', 'create', '--workspace', 'w2', '--label', 'dctr · gate · 1', '--no-focus', ...HIST]
  assert.deepEqual(tabCreateArgs('w2', 'dctr · gate · 1', '/r'), [...base, '--cwd', '/r'])
  assert.deepEqual(tabCreateArgs('w2', 'dctr · gate · 1'), base)
  assert.deepEqual(tabCreateArgs('w7', 'dctr · gate · 1').slice(0, 4), ['tab', 'create', '--workspace', 'w7'])
  assert.deepEqual(tabCreateArgs('w2', 'dctr · watcher').slice(4, 6), ['--label', 'dctr · watcher'])
})

test('splitPaneArgs gives right on w1:p1 at ratio 0.4, down on w2:p5 and on w3:p6 with no ratio, each with --no-focus and HISTFILE, and the same with --cwd /r last for right on w1:p1, down on w2:p5 and down on w3:p6 given /r', () => {
  assert.deepEqual(splitPaneArgs('w1:p1', 'right'),
    ['pane', 'split', 'w1:p1', '--direction', 'right', '--ratio', '0.4', '--no-focus', ...HIST])
  assert.deepEqual(splitPaneArgs('w2:p5', 'down'), ['pane', 'split', 'w2:p5', '--direction', 'down', '--no-focus', ...HIST])
  assert.deepEqual(splitPaneArgs('w3:p6', 'down'), ['pane', 'split', 'w3:p6', '--direction', 'down', '--no-focus', ...HIST])
  assert.deepEqual(splitPaneArgs('w1:p1', 'right', '/r'),
    ['pane', 'split', 'w1:p1', '--direction', 'right', '--ratio', '0.4', '--no-focus', ...HIST, '--cwd', '/r'])
  assert.deepEqual(splitPaneArgs('w2:p5', 'down', '/r'),
    ['pane', 'split', 'w2:p5', '--direction', 'down', '--no-focus', ...HIST, '--cwd', '/r'])
  assert.deepEqual(splitPaneArgs('w3:p6', 'down', '/r'),
    ['pane', 'split', 'w3:p6', '--direction', 'down', '--no-focus', ...HIST, '--cwd', '/r'])
})

test('isSideSeat is true for a pane id with tabId null and with no tabId, and false for a tab seat, a reservation {} and null', () => {
  assert.equal(isSideSeat(side('w1:p2')), true)
  assert.equal(isSideSeat(bare('w1:p2')), true)
  assert.equal(isSideSeat(tabSeat('w1:p2', 'w1:t3')), false)
  assert.equal(isSideSeat({}), false)
  assert.equal(isSideSeat(null), false)
})

test('seatPlacement at the default cap gives pane for no seats with a session pane and for five side seats beside a tab seat and a reservation with a session pane, and tab for six side seats', () => {
  const five = ['a', 'b', 'c', 'd', 'e'].map(side)
  assert.equal(seatPlacement([], 'w1:p1'), 'pane')
  assert.equal(seatPlacement([...five, tabSeat('x', 't'), {}], 'w1:p1'), 'pane')
  assert.equal(seatPlacement([...five, side('f')], 'w1:p1'), 'tab')
})

test('seatPlacement gives tab with no session pane for no seats and for one side seat, and with a caller cap of 1 for one side seat', () => {
  assert.equal(seatPlacement([], undefined), 'tab')
  assert.equal(seatPlacement([side('a')], undefined), 'tab')
  assert.equal(seatPlacement([side('a')], 'w1:p1', 1), 'tab')
})

test('staleSideSeats names p2 for seats [p1, p2, tab], [tab, p1, p2] and [p2, p1, tab] against a layout holding only p1, never the tab seat', () => {
  const p1 = side('p1'), p2 = side('p2'), t = tabSeat('p9', 't9')
  assert.deepEqual(staleSideSeats([p1, p2, t], [{ pane_id: 'p1' }]), [p2])
  assert.deepEqual(staleSideSeats([t, p1, p2], [{ pane_id: 'p1' }]), [p2])
  assert.deepEqual(staleSideSeats([p2, p1, t], [{ pane_id: 'p1' }]), [p2])
})

test('staleSideSeats names p3 for side seats p1, p2 and p3 against a layout listing p2 then p1, and p2 and p3 against a layout holding only p1', () => {
  assert.deepEqual(staleSideSeats([side('p1'), side('p2'), side('p3')], [{ pane_id: 'p2' }, { pane_id: 'p1' }]), [side('p3')])
  assert.deepEqual(staleSideSeats([side('p1'), side('p2'), side('p3')], [{ pane_id: 'p1' }]), [side('p2'), side('p3')])
})

test('staleSideSeats names nothing for an empty layout, an undefined layout and a null layout', () => {
  const seats = [side('p1'), side('p2')]
  assert.deepEqual(staleSideSeats(seats, []), [])
  assert.deepEqual(staleSideSeats(seats, undefined), [])
  assert.deepEqual(staleSideSeats(seats, null), [])
})

test('staleSideSeats names nothing for side seats p1 and p2 against a layout holding {pane_id: p1} beside {rect}, {pane_id: ""}, {pane_id: 7}, null or 7, placed before it and after it', () => {
  const seats = [side('p1'), side('p2')]
  for (const bad of [{ rect: { height: 3 } }, { pane_id: '' }, { pane_id: 7 }, null, 7]) {
    assert.deepEqual(staleSideSeats(seats, [{ pane_id: 'p1' }, bad]), [], `after: ${JSON.stringify(bad)}`)
    assert.deepEqual(staleSideSeats(seats, [bad, { pane_id: 'p1' }]), [], `before: ${JSON.stringify(bad)}`)
  }
})

test('splitTarget splits session pane w1:p1 right with only a tab seat, and session pane w2:p8 right with no seats and a null layout', () => {
  assert.deepEqual(splitTarget([tabSeat('p9', 't9')], 'w1:p1'), { pane: 'w1:p1', direction: 'right' })
  assert.deepEqual(splitTarget([], 'w2:p8', null), { pane: 'w2:p8', direction: 'right' })
})

test('splitTarget splits p3 down for side seats p2, p3, p4 of heights 10, 20, 5, with the layout listed p2 p3 p4, p3 p2 p4 and p2 p4 p3, each beside session pane w1:p1 of height 40', () => {
  const seats = [side('p2'), side('p3'), side('p4')]
  const L = { p2: { pane_id: 'p2', rect: { height: 10 } }, p3: { pane_id: 'p3', rect: { height: 20 } }, p4: { pane_id: 'p4', rect: { height: 5 } }, s: { pane_id: 'w1:p1', rect: { height: 40 } } }
  for (const order of [['s', 'p2', 'p3', 'p4'], ['p3', 's', 'p2', 'p4'], ['p2', 'p4', 's', 'p3']]) {
    assert.deepEqual(splitTarget(seats, 'w1:p1', order.map((k) => L[k])), { pane: 'p3', direction: 'down' }, order.filter((k) => k !== 's').join(' '))
  }
})

test('splitTarget splits down the last side pane, p5 of side seats p2 to p5 followed by a tab seat, with no layout, an empty layout and a null layout', () => {
  const seats = [side('p2'), side('p3'), side('p4'), side('p5'), tabSeat('p9', 't9')]
  assert.deepEqual(splitTarget(seats, 'w1:p1'), { pane: 'p5', direction: 'down' })
  assert.deepEqual(splitTarget(seats, 'w1:p1', []), { pane: 'p5', direction: 'down' })
  assert.deepEqual(splitTarget(seats, 'w1:p1', null), { pane: 'p5', direction: 'down' })
})

test('splitTarget splits down the first side seat, p2 of p2, p3, p4, for a layout with no heights listed p4 p3 p2 (herdr-core)', () => {
  assert.deepEqual(splitTarget([side('p2'), side('p3'), side('p4')], 'w1:p1', [{ pane_id: 'p4' }, { pane_id: 'p3' }, { pane_id: 'p2' }]), { pane: 'p2', direction: 'down' })
})

const META = (pane, token) => ['pane', 'report-metadata', pane, '--source', 'custom:doctrine', '--token', token]
const TTL = ['--ttl-ms', '3600000']
test('metadataTokenArgs with no options gives report-metadata for pane w1:p1 at round 3, exit count 1, valve 2 with doctrine=r3·e1·v2 and for pane w2:p4 at 4, 0, 1 with doctrine=r4·e0·v1, each with --ttl-ms 3600000', () => {
  assert.deepEqual(metadataTokenArgs('w1:p1', 3, 1, 2), [...META('w1:p1', 'doctrine=r3·e1·v2'), ...TTL])
  assert.deepEqual(metadataTokenArgs('w2:p4', 4, 0, 1), [...META('w2:p4', 'doctrine=r4·e0·v1'), ...TTL])
})

test('metadataTokenArgs for pane w1:p1 at round 3, exit count 1, valve 2 with owed gives doctrine=r3·e1·v2·owed', () => {
  assert.deepEqual(metadataTokenArgs('w1:p1', 3, 1, 2, { owed: true }), [...META('w1:p1', 'doctrine=r3·e1·v2·owed'), ...TTL])
})

test('metadataTokenArgs for pane w1:p1 at round 3, exit count 1, valve 2 with only epic E20 adds --token epic=E20 and with only epic E9 adds --token epic=E9, after doctrine=r3·e1·v2', () => {
  assert.deepEqual(metadataTokenArgs('w1:p1', 3, 1, 2, { epic: 'E20' }), [...META('w1:p1', 'doctrine=r3·e1·v2'), '--token', 'epic=E20', ...TTL])
  assert.deepEqual(metadataTokenArgs('w1:p1', 3, 1, 2, { epic: 'E9' }), [...META('w1:p1', 'doctrine=r3·e1·v2'), '--token', 'epic=E9', ...TTL])
})

test('metadataTokenArgs for pane w1:p1 at round 3, exit count 1, valve 2 with phase e20-naming or x1 adds --token phase= that value, and with epic E20 and phase e20-naming, owed or not, adds epic then phase after doctrine=r3·e1·v2 or doctrine=r3·e1·v2·owed', () => {
  assert.deepEqual(metadataTokenArgs('w1:p1', 3, 1, 2, { phase: 'e20-naming' }), [...META('w1:p1', 'doctrine=r3·e1·v2'), '--token', 'phase=e20-naming', ...TTL])
  assert.deepEqual(metadataTokenArgs('w1:p1', 3, 1, 2, { phase: 'x1' }), [...META('w1:p1', 'doctrine=r3·e1·v2'), '--token', 'phase=x1', ...TTL])
  assert.deepEqual(metadataTokenArgs('w1:p1', 3, 1, 2, { epic: 'E20', phase: 'e20-naming' }),
    [...META('w1:p1', 'doctrine=r3·e1·v2'), '--token', 'epic=E20', '--token', 'phase=e20-naming', ...TTL])
  assert.deepEqual(metadataTokenArgs('w1:p1', 3, 1, 2, { epic: 'E20', phase: 'e20-naming', owed: true }),
    [...META('w1:p1', 'doctrine=r3·e1·v2·owed'), '--token', 'epic=E20', '--token', 'phase=e20-naming', ...TTL])
})

test('paneToken gives w66_p18 for w66:p18 and ___a_b for ../a/b, and passes a1b2-c_3 through', () => {
  assert.equal(paneToken('w66:p18'), 'w66_p18')
  assert.equal(paneToken('../a/b'), '___a_b')
  assert.equal(paneToken('a1b2-c_3'), 'a1b2-c_3')
})

test('errorLabel names herdr refusing for an Error with spawnargs [herdr, tab], an Error with [pane, get, w4Z:p9] and a RangeError with [herdr, tab], and a hook error for a TypeError and a plain object, neither carrying spawnargs, and for null', () => {
  assert.equal(errorLabel(Object.assign(new Error('x'), { spawnargs: ['herdr', 'tab'] })), 'herdr refused an action')
  assert.equal(errorLabel(Object.assign(new Error('x'), { spawnargs: ['pane', 'get', 'w4Z:p9'] })), 'herdr refused an action')
  assert.equal(errorLabel(Object.assign(new RangeError('x'), { spawnargs: ['herdr', 'tab'] })), 'herdr refused an action')
  assert.equal(errorLabel(new TypeError('x')), 'hook error')
  assert.equal(errorLabel({}), 'hook error')
  assert.equal(errorLabel(null), 'hook error')
})

test('codexTerminal is true for completed, failed and cancelled, and false for running, queued, and an unread status: undefined, null or empty', () => {
  for (const s of ['completed', 'failed', 'cancelled']) assert.equal(codexTerminal(s), true, s)
  for (const s of ['running', 'queued', undefined, null, '']) assert.equal(codexTerminal(s), false, String(s))
})

test('codexJobMatch at a 05:00 cutoff picks the 05:01 /w/a job over a 05:02 /w/b job for /w/a, the 05:02 /w/b job over a 05:03 /w/a job for /w/b, and gives null for /w/a when only /w/b and /w/a-other have jobs', () => {
  const a = job('in-a', '/w/a', '2026-12-05T05:01:00Z'), b = job('in-b', '/w/b', '2026-12-05T05:02:00Z')
  const T0 = ms('2026-12-05T05:00:00Z')
  assert.equal(codexJobMatch([a, b], '/w/a', T0).id, 'in-a')
  assert.equal(codexJobMatch([b, job('a-newer', '/w/a', '2026-12-05T05:03:00Z')], '/w/b', T0).id, 'in-b')
  assert.equal(codexJobMatch([b, job('other', '/w/a-other', '2026-12-05T05:04:00Z')], '/w/a', T0), null)
})

test('codexJobMatch for /w/a, with all its jobs in /w/a, takes the 05:30 job of a 05:30, a 04:59 and a previous-day 05:30 job at a 05:00 cutoff, gives null for those three at a 06:00 cutoff and for the 04:59 job alone and the previous-day job alone at 05:00, and takes a job created at the cutoff exactly', () => {
  const recs = [job('j0530', '/w/a', '2026-12-05T05:30:00Z'), job('j0459', '/w/a', '2026-12-05T04:59:00Z'), job('yday', '/w/a', '2026-12-04T05:30:00Z')]
  assert.equal(codexJobMatch(recs, '/w/a', ms('2026-12-05T05:00:00Z')).id, 'j0530')
  assert.equal(codexJobMatch(recs, '/w/a', ms('2026-12-05T06:00:00Z')), null)
  assert.equal(codexJobMatch([recs[1]], '/w/a', ms('2026-12-05T05:00:00Z')), null)
  assert.equal(codexJobMatch([recs[2]], '/w/a', ms('2026-12-05T05:00:00Z')), null)
  assert.equal(codexJobMatch([job('edge', '/w/a', '2026-12-05T05:00:00Z')], '/w/a', ms('2026-12-05T05:00:00Z')).id, 'edge')
})

test('codexJobMatch for /w/a at a 05:00 cutoff returns the later-created of two /w/a jobs, a completed 05:00:20 one over a running 05:00:10 one, in either order beside a null record, with file /s/late.json and status completed; a running 05:00:20 one over a completed 05:00:10 one; null for no records', () => {
  const T0 = ms('2026-12-05T05:00:00Z')
  const early = job('early', '/w/a', '2026-12-05T05:00:10Z', { file: '/s/early.json', status: 'running' })
  const late = job('late', '/w/a', '2026-12-05T05:00:20Z', { file: '/s/late.json', status: 'completed' })
  for (const recs of [[null, early, late], [late, null, early]]) {
    const got = codexJobMatch(recs, '/w/a', T0)
    assert.equal(got.id, 'late')
    assert.equal(got.file, '/s/late.json')
    assert.equal(got.status, 'completed')
  }
  const ack = job('ack', '/w/a', '2026-12-05T05:00:10Z', { status: 'completed' }), run = job('run', '/w/a', '2026-12-05T05:00:20Z', { status: 'running' })
  assert.equal(codexJobMatch([ack, run], '/w/a', T0).id, 'run')
  assert.equal(codexJobMatch([], '/w/a', T0), null)
})

test('sweepAction for markers without detached gives move for a gate with no result, and close for a gate with a result, an Explore seat with or without a result, a codex seat with no result, and an undefined marker with and without a result', () => {
  assert.equal(sweepAction({ role: 'gate' }, false), 'move')
  assert.equal(sweepAction({ role: 'gate' }, true), 'close')
  assert.equal(sweepAction({ role: 'Explore' }, false), 'close')
  assert.equal(sweepAction({ role: 'Explore' }, true), 'close')
  assert.equal(sweepAction({ role: 'codex:codex-rescue' }, false), 'close')
  assert.equal(sweepAction(undefined, false), 'close')
  assert.equal(sweepAction(undefined, true), 'close')
})

test('sweepAction gives leave for a detached gate and a detached Explore seat, each with and without a result', () => {
  for (const role of ['gate', 'Explore']) {
    for (const r of [false, true]) assert.equal(sweepAction({ role, detached: true }, r), 'leave', `${role} ${r}`)
  }
})

test('movedGateName gives s1.dctr-gate-1.json and s1.dctr-gate-2.json for session s1 with gates dctr-gate-1 and dctr-gate-2, and s2.dctr-gate-1.json for session s2 with gate dctr-gate-1', () => {
  assert.equal(movedGateName('s1', 'dctr-gate-1'), 's1.dctr-gate-1.json')
  assert.equal(movedGateName('s1', 'dctr-gate-2'), 's1.dctr-gate-2.json')
  assert.equal(movedGateName('s2', 'dctr-gate-1'), 's2.dctr-gate-1.json')
})

test('movedGateVerdict drops a moved gate on not_found and keeps it on found and on failed', () => {
  assert.equal(movedGateVerdict('not_found'), 'drop')
  assert.equal(movedGateVerdict('found'), 'keep')
  assert.equal(movedGateVerdict('failed'), 'keep')
})

test('gateRunCommand puts script /p/dctr-gate.mjs, out /r/o.out, marker /m/g.json, pane id w1:p7, tab id w4Z:t9, workspace w4W and label "gate 1" in --run, each single-quoted, and each word of [bash, -c, a; echo \'b\'] after --', () => {
  assert.equal(gateRunCommand('/p/dctr-gate.mjs', '/r/o.out', '/m/g.json', 'w1:p7', 'w4Z:t9', 'w4W', 'gate 1', ['bash', '-c', "a; echo 'b'"]),
    `node '/p/dctr-gate.mjs' --run '/r/o.out' '/m/g.json' 'w1:p7' 'w4Z:t9' 'w4W' 'gate 1' -- 'bash' '-c' 'a; echo '\\''b'\\'''`)
})

test('gateRunCommand gives the pane and tab slots w1:p7 and \'\' for a TUI side gate (w1:p7, null), @self and \'\' for a herdr-core side gate (@self, \'\'), w1:p9 and w1:t2 for a TUI tab gate (root pane w1:p9, tab w1:t2), \'\' and w1:t3 for (\'\', w1:t3), and @self and @self for a herdr-core tab gate, each with script /s, out /o, marker /m, workspace w1, label l and command [x]', () => {
  const run = (pane, tab) => gateRunCommand('/s', '/o', '/m', pane, tab, 'w1', 'l', ['x'])
  assert.equal(run('w1:p7', null), `node '/s' --run '/o' '/m' 'w1:p7' '' 'w1' 'l' -- 'x'`)
  assert.equal(run(SELF_PANE, ''), `node '/s' --run '/o' '/m' '@self' '' 'w1' 'l' -- 'x'`)
  assert.equal(run('w1:p9', 'w1:t2'), `node '/s' --run '/o' '/m' 'w1:p9' 'w1:t2' 'w1' 'l' -- 'x'`)
  assert.equal(run('', 'w1:t3'), `node '/s' --run '/o' '/m' '' 'w1:t3' 'w1' 'l' -- 'x'`)
  assert.equal(run(SELF_PANE, SELF_PANE), `node '/s' --run '/o' '/m' '@self' '@self' 'w1' 'l' -- 'x'`)
})

test('gateRunCommand for script /p/bob\'s/g.mjs, out /o, marker /m, empty pane and tab, workspace w1, label "owner\'s gate" and command [printf, %s, \'\'] quotes both apostrophes and keeps the empty command word as \'\'', () => {
  assert.equal(gateRunCommand("/p/bob's/g.mjs", '/o', '/m', '', '', 'w1', "owner's gate", ['printf', '%s', '']),
    `node '/p/bob'\\''s/g.mjs' --run '/o' '/m' '' '' 'w1' 'owner'\\''s gate' -- 'printf' '%s' ''`)
})

test('gateRunCommand for script /s, out /o, marker /m, label l, an undefined pane id, tab id and workspace and the string command "npm test" gives empty quoted slots and one command word', () => {
  assert.equal(gateRunCommand('/s', '/o', '/m', undefined, undefined, undefined, 'l', 'npm test'),
    `node '/s' --run '/o' '/m' '' '' '' 'l' -- 'npm test'`)
})

test('exitLine gives exit=0 and exit=3 for those codes, and exit=signal for null and undefined', () => {
  assert.equal(exitLine(0), 'exit=0')
  assert.equal(exitLine(3), 'exit=3')
  assert.equal(exitLine(null), 'exit=signal')
  assert.equal(exitLine(undefined), 'exit=signal')
})
