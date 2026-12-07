// node:test fast suite for hooks/dctr-gate.mjs, the gate launcher, run in process with no child process, no fake host
// and no temp file. The launcher exports nothing and runs when loaded (E20-R15), so this file tests the decisions it
// imports and calls, each called with the arguments the launcher passes it, at the shapes its call sites produce:
// placeSkipReason, nextIndex, agentName, tabLabel, seatPlacement, splitTarget, staleSideSeats, stopAction,
// gateRunCommand and exitLine from dctr-naming.mjs, elapsedLabel and ELAPSED_MS from dctr-pool.mjs, shellSessionId,
// codexShell and gateWaits from dctr-codexhost.mjs, movedGatePath from dctr-state.mjs, and hostFor's TUI self and
// gateAnswer from dctr-host.mjs. The POSTURE environments are ones hooks/dctr-gate.integration.test.mjs launches the
// launcher under, the PID1 command lines have the shapes it hands the launcher through DCTR_PID1_FILE plus the empty text an
// unreadable file leaves, and the moved gate is a literal written in the shape movedGates() in dctr-state.mjs produces, never
// read by it; every
// process the launcher spawns is tested in that file. Every module-scope table, emptied,
// trips a test. Titles name the inputs their test runs and the outcome it asserts for them, nothing beyond those
// inputs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  GATE_ROLE, agentName, tabLabel, placeSkipReason, nextIndex, stopAction, SELF_PANE,
  seatPlacement, splitTarget, staleSideSeats, gateRunCommand, exitLine,
} from './dctr-naming.mjs'
import { elapsedLabel, ELAPSED_MS } from './dctr-pool.mjs'
import { shellSessionId, gateWaits, codexShell } from './dctr-codexhost.mjs'
import { movedGatePath } from './dctr-state.mjs'
import { hostFor, gateAnswer } from './dctr-host.mjs'

/** A table's rows, failing when the table is emptied. */
const rows = (t) => { const r = Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }

const CODEX = '01a0e81b-2a8b-7240-b94c-ad2ada7813da'
const TUI = { TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1', HERDR_PANE_ID: 'w1:p1', CLAUDE_CODE_SESSION_ID: 'gate-test' }
const NO_HERDR = 'not running inside a herdr pane (HERDR_ENV is not 1)'
/** The TUI pane's environment with HERDR_WORKSPACE_ID left out, as the integration file deletes it: no key, not an undefined value. */
const { HERDR_WORKSPACE_ID: _workspace, ...TUI_NO_WORKSPACE } = TUI

// ---------------------------------------------------------------- the posture: placeSkipReason, shellSessionId, codexShell

/** Each launch environment, and [placeSkipReason, shellSessionId, codexShell] for it. */
const POSTURE = {
  'the herdr TUI pane w1:p1 of session gate-test': [TUI, [null, 'gate-test', false]],
  'no host and no session': [{}, [NO_HERDR, null, false]],
  'herdr variables and the session id all empty': [{ HERDR_ENV: '', HERDR_WORKSPACE_ID: '', HERDR_PANE_ID: '', CLAUDE_CODE_SESSION_ID: '' }, [NO_HERDR, null, false]],
  'the TUI pane with no workspace': [TUI_NO_WORKSPACE, ['no HERDR_WORKSPACE_ID in the environment', 'gate-test', false]],
  'a Codex shell in the TUI pane, Claude Code id empty': [{ ...TUI, CLAUDE_CODE_SESSION_ID: '', CODEX_SESSION_ID: CODEX, CODEX_THREAD_ID: CODEX }, [null, CODEX, true]],
  'a Codex shell with no host': [{ CODEX_SESSION_ID: CODEX, CODEX_THREAD_ID: CODEX }, [NO_HERDR, CODEX, true]],
  'a herdr-core terminal t1 of session gate-test': [{ TERM_PROGRAM: 'ghostty', HC_TERMINAL_ID: 't1', CLAUDE_CODE_SESSION_ID: 'gate-test' }, [null, 'gate-test', false]],
}

test('placeSkipReason, shellSessionId and codexShell: the TUI pane is null, gate-test, false; no host is the HERDR_ENV reason, null, false; empty variables the same; the TUI pane with no workspace is the workspace reason, gate-test, false; a Codex shell in the TUI pane is null, its id, true; a Codex shell with no host is the HERDR_ENV reason, its id, true; herdr-core terminal t1 is null, gate-test, false', () => {
  for (const [name, [env, want]] of rows(POSTURE)) assert.deepEqual([placeSkipReason(env), shellSessionId(env), codexShell(env)], want, name)
})

// ---------------------------------------------------------------- gateWaits on the PID 1 command line the launcher reads

/** PID 1's command line as the launcher reads it, and whether the gate then runs in the foreground. */
const PID1 = {
  '/sbin/init with splash': ['/sbin/init\0splash\0', false],
  'codex-linux-sandbox with its policy cwd': ['codex-linux-sandbox\0--sandbox-policy-cwd\0/tmp/x\0', true],
  'an unreadable file, read as empty': ['', false],
}

test('gateWaits is false for /sbin/init with splash, true for codex-linux-sandbox with its policy cwd, and false for the empty text an unreadable file leaves', () => {
  for (const [name, [cmdline, want]] of rows(PID1)) assert.equal(gateWaits(cmdline), want, name)
})

// ---------------------------------------------------------------- names: nextIndex, agentName, tabLabel

/** The names the placement takes, and [index, agent name, tab label] it allocates. */
const NAMES = {
  'none taken': [[], [1, 'dctr-gate-1', 'dctr · gate · 1']],
  'dctr-gate-1 taken, as a moved name of this session': [['dctr-gate-1'], [2, 'dctr-gate-2', 'dctr · gate · 2']],
  'six explore seats taken': [['dctr-explore-1', 'dctr-explore-2', 'dctr-explore-3', 'dctr-explore-4', 'dctr-explore-5', 'dctr-explore-6'], [1, 'dctr-gate-1', 'dctr · gate · 1']],
}

test('nextIndex, agentName and tabLabel for the gate role: none taken gives 1, dctr-gate-1, "dctr · gate · 1"; dctr-gate-1 taken gives 2, dctr-gate-2, "dctr · gate · 2"; six explore seats taken gives 1, dctr-gate-1, "dctr · gate · 1"', () => {
  for (const [name, [taken, want]] of rows(NAMES)) {
    const n = nextIndex(GATE_ROLE, taken)
    assert.deepEqual([n, agentName(GATE_ROLE, n), tabLabel(GATE_ROLE, n)], want, name)
  }
})

// ---------------------------------------------------------------- placement: staleSideSeats, seatPlacement, splitTarget

const LAYOUT = [{ pane_id: 'w1:p1', rect: { height: 56 } }]
const STALE = { agent: 'dctr-explore-1', role: 'explore', n: 1, agent_id: 'a1', tabId: null, paneId: 'w1:pGone' }
const TAB_SEAT = { agent: 'dctr-gate-2', role: 'gate', n: 2, tabId: 'w1:tT', paneId: 'w1:pT' }
const side = (i) => ({ agent: `dctr-explore-${i}`, role: 'explore', n: i, tabId: null, paneId: `P${10 + i}`, host: 'herdr-core' })

test('staleSideSeats against the layout holding w1:p1 names the side seat in w1:pGone, not the tab seat in w1:pT, and the per-seat filter keeps the tab seat alone; against a layout that could not be read (null) it names none and the filter keeps both', () => {
  const seats = [STALE, TAB_SEAT]
  const keep = (layout) => seats.filter((s) => !staleSideSeats([s], layout).length)
  assert.deepEqual(staleSideSeats(seats, LAYOUT), [STALE])
  assert.deepEqual(keep(LAYOUT), [{ agent: 'dctr-gate-2', role: 'gate', n: 2, tabId: 'w1:tT', paneId: 'w1:pT' }])
  assert.deepEqual(staleSideSeats(seats, null), [])
  assert.deepEqual(keep(null), seats)
})

test('seatPlacement beside session pane w1:p1 is pane with no occupants and with five herdr-core side seats, and tab with six', () => {
  const seats = [1, 2, 3, 4, 5, 6].map(side)
  assert.equal(seatPlacement([], 'w1:p1'), 'pane')
  assert.equal(seatPlacement(seats.slice(0, 5), 'w1:p1'), 'pane')
  assert.equal(seatPlacement(seats, 'w1:p1'), 'tab')
})

test('splitTarget beside session pane w1:p1 splits w1:p1 right with no occupants and the layout holding w1:p1, splits w1:p1 right on the retry with no occupants and a null layout, and splits the taller of side panes P11 (10 rows) and P12 (20 rows) down', () => {
  assert.deepEqual(splitTarget([], 'w1:p1', LAYOUT), { pane: 'w1:p1', direction: 'right' })
  assert.deepEqual(splitTarget([], 'w1:p1', null), { pane: 'w1:p1', direction: 'right' })
  const layout = [...LAYOUT, { pane_id: 'P11', rect: { height: 10 } }, { pane_id: 'P12', rect: { height: 20 } }]
  assert.deepEqual(splitTarget([side(1), side(2)], 'w1:p1', layout), { pane: 'P12', direction: 'down' })
})

// ---------------------------------------------------------------- the --run line: gateRunCommand

const SCRIPT = '/h/dctr-gate.mjs', OUT = '/t/g.out', MARKER = '/t/dctr-gate-test/seats/dctr-gate-1.json'
const HEAD = `node '/h/dctr-gate.mjs' --run '/t/g.out' '/t/dctr-gate-test/seats/dctr-gate-1.json'`
/** The pane and tab slots at each call site, the command, and the line typed or created. */
const RUN_LINES = {
  'a split, handed @self and an empty tab': [SELF_PANE, '', ['true'], `${HEAD} '@self' '' 'w1' 'pane gate' -- 'true'`],
  'a tab, handed @self twice': [SELF_PANE, SELF_PANE, ['true'], `${HEAD} '@self' '@self' 'w1' 'pane gate' -- 'true'`],
  'the TUI run after a split, pane w1:pS and tab null': ['w1:pS', null, ['true'], `${HEAD} 'w1:pS' '' 'w1' 'pane gate' -- 'true'`],
  "the TUI run after a tab, pane w1:pT and tab w1:tT, argv bash -c echo 'a'": ['w1:pT', 'w1:tT', ['bash', '-c', "echo 'a'"], `${HEAD} 'w1:pT' 'w1:tT' 'w1' 'pane gate' -- 'bash' '-c' 'echo '\\''a'\\'''`],
}

test("gateRunCommand for script /h/dctr-gate.mjs, out /t/g.out, the gate-test marker, workspace w1 and label \"pane gate\": a split gives slots '@self' '', a tab '@self' '@self', the TUI run after a split 'w1:pS' '' for tab null, and after a tab 'w1:pT' 'w1:tT' with bash -c echo 'a' quoted word by word", () => {
  for (const [name, [pane, tab, command, want]] of rows(RUN_LINES)) assert.equal(gateRunCommand(SCRIPT, OUT, MARKER, pane, tab, 'w1', 'pane gate', command), want, name)
})

// ---------------------------------------------------------------- completion: exitLine, stopAction, elapsedLabel

/** The close codes the --run completion passes, and the verdict line. */
const CODES = { 0: 'exit=0', 3: 'exit=3', 7: 'exit=7', 127: 'exit=127', null: 'exit=signal' }

test('exitLine gives exit=0, exit=3, exit=7 and exit=127 for those close codes, and exit=signal for the null code of a check killed by a signal', () => {
  for (const [code, want] of rows(CODES)) assert.equal(exitLine(code === 'null' ? null : Number(code)), want, code)
})

/** What the completion hands stopAction: a tab list entry, or the TUI paneInfo answer, or nothing for a lookup that threw. */
const FOCUS = {
  'tab w1:tG unfocused': [{ tab_id: 'w1:tG', focused: false, label: 'g' }, 'close'],
  'tab w1:tG focused': [{ tab_id: 'w1:tG', focused: true, label: 'g' }, 'relabel'],
  'tab w1:tG with no focus field': [{ tab_id: 'w1:tG', label: 'g' }, 'unknown'],
  'pane info unfocused': [{ exists: true, focused: false }, 'close'],
  'pane info focused': [{ exists: true, focused: true }, 'relabel'],
  'pane info with focus undefined': [{ exists: true, focused: undefined }, 'unknown'],
  'a lookup that threw (undefined)': [undefined, 'unknown'],
}

test('stopAction: tab w1:tG unfocused is close, focused relabel and with no focus field unknown; pane info unfocused is close, focused relabel and with focus undefined unknown; undefined from a lookup that threw is unknown', () => {
  for (const [name, [rec, want]] of rows(FOCUS)) assert.equal(stopAction(rec), want, name)
})

/** Milliseconds since the check started, and the name the ticker gives pane "ticking gate". */
const ELAPSED = { 0: 'ticking gate · 0s elapsed', 1500: 'ticking gate · 1s elapsed', 61000: 'ticking gate · 1m01s elapsed' }

test('elapsedLabel for "ticking gate" gives 0s at 0 ms, 1s at 1500 ms and 1m01s at 61000 ms, and the ticker interval ELAPSED_MS is 10000', () => {
  for (const [ms, want] of rows(ELAPSED)) assert.equal(elapsedLabel('ticking gate', Number(ms)), want, ms)
  assert.equal(ELAPSED_MS, 10000)
})

// ---------------------------------------------------------------- the moved marker: movedGatePath

/** A marker path the completion is handed, and where SessionEnd would have moved it. */
const MOVED = {
  'dctr-gate-1 of session S1 under /r/root-b4': ['/r/root-b4/dctr-S1/seats/dctr-gate-1.json', '/r/root-b4/dctr-gates/S1.dctr-gate-1.json'],
  'dctr-gate-3 of session gate-test under /t': ['/t/dctr-gate-test/seats/dctr-gate-3.json', '/t/dctr-gates/gate-test.dctr-gate-3.json'],
  'a marker outside any seats directory': ['/t/gate-marker.json', null],
}

test('movedGatePath gives /r/root-b4/dctr-gates/S1.dctr-gate-1.json for dctr-gate-1 of S1 under /r/root-b4, /t/dctr-gates/gate-test.dctr-gate-3.json for dctr-gate-3 of gate-test under /t, and null for /t/gate-marker.json', () => {
  for (const [name, [marker, want]] of rows(MOVED)) assert.equal(movedGatePath(marker), want, name)
})

// ---------------------------------------------------------------- the host seam: hostFor's TUI self, gateAnswer

test("hostFor's TUI self: the --run pane w1:pR with no workspace in its environment and space w1 carried is pane w1:pR, no tab, space w1; the launcher's TUI pane is pane w1:p1, no tab, space w1; and with no pane id its noSelf names HERDR_PANE_ID", () => {
  assert.deepEqual(hostFor({ TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:pR' }, { space: 'w1' }).self(), { pane: 'w1:pR', tab: undefined, space: 'w1' })
  assert.deepEqual(hostFor(TUI).self(), { pane: 'w1:p1', tab: undefined, space: 'w1' })
  assert.equal(hostFor({}).noSelf, 'no HERDR_PANE_ID in the environment')
})

/** Every method the TUI host exposes, each recording its name and arguments in `called`; paneInfo answers `info`, or
 *  throws when `info` is an Error, and every other method returns undefined. */
const stubHost = (info, called) => ({
  ...Object.fromEntries(Object.entries(hostFor(TUI)).filter(([, v]) => typeof v === 'function')
    .map(([k]) => [k, (...a) => { called.push([k, ...a]); return undefined }])),
  name: 'herdr',
  paneInfo: (...a) => { called.push(['paneInfo', ...a]); if (info instanceof Error) throw info; return info },
})
/** A literal in the shape movedGates() produces for S2.dctr-gate-4.json, not read by it. */
const GONE_GATE = { agent: 'dctr-gate-4', role: 'gate', paneId: 'w9:gOld', moved: 'S2.dctr-gate-4.json' }

test('gateAnswer on a TUI host stub whose every method records its call, for the literal moved gate dctr-gate-4 in pane w9:gOld (the shape movedGates gives S2.dctr-gate-4.json), is not_found when paneInfo says the pane does not exist, found when it exists, failed when it throws, and failed for the same gate recorded by herdr-core, the only calls being paneInfo of w9:gOld three times', () => {
  const called = []
  // The stub carries every method the TUI host does, tabInfo among them, so a call to any of them would be recorded.
  const methods = (h) => Object.keys(h).filter((k) => typeof h[k] === 'function').sort()
  assert.deepEqual(methods(stubHost({}, [])), methods(hostFor(TUI)))
  assert.ok(methods(hostFor(TUI)).includes('tabInfo'))
  assert.equal(gateAnswer(stubHost({ exists: false }, called), GONE_GATE), 'not_found')
  assert.equal(gateAnswer(stubHost({ exists: true, focused: false }, called), GONE_GATE), 'found')
  assert.equal(gateAnswer(stubHost(new Error('no route to server'), called), GONE_GATE), 'failed')
  assert.equal(gateAnswer(stubHost({ exists: false }, called), { ...GONE_GATE, host: 'herdr-core' }), 'failed')
  assert.deepEqual(called, [['paneInfo', 'w9:gOld'], ['paneInfo', 'w9:gOld'], ['paneInfo', 'w9:gOld']])
})
