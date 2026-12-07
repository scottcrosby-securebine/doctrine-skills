// node:test fast suite for hooks/dctr-seat.mjs, the seat marker hook, run in process with no child process, no fake host
// and no temp file. The hook exports nothing and runs when loaded (E20-R15), so this file tests the decisions the seat
// selftests tested, each imported from the module that owns it: dctr-naming.mjs (the names, the host read from the
// environment, the herdr argv builders, placement, the stop and sweep decisions, the codex job match, and placeSkipReason,
// the hook's own host guard), dctr-pool.mjs (the
// mutation runner's pure helpers, which dctr-seat.selftest.mjs pinned), dctr-codexhost.mjs (hostOf, seatTranscriptPath,
// the Codex /clear sweep, shellSessionId, and codexUnderClaude and UNDER_CLAUDE_WHY, the hook's stand-down for a Codex
// process under Claude Code), dctr-kickoff.mjs (restoreSkip) and dctr-state.mjs's wait constants. The
// tests port, in each old file's order, every clause of hooks/dctr-seat.selftest.mjs and hooks/dctr-seat.codex.selftest.mjs
// that ran in process and read no file, except clauses 3x and 3y and codex clauses 3b, 3c and 1ac0, which run in process
// and read no file but sit in hooks/dctr-seat.integration.test.mjs beside the runs whose fixtures or environment they
// check (codex clauses 3a, 3d, 1a, 1b, 2c and 1h are in both files, the integration copies over its own temp payloads,
// rollouts and cwd);
// every clause that spawns a process, reads a real file or writes a temp file is in hooks/dctr-seat.integration.test.mjs. No test reads or writes a file: the Codex payload fixtures name rollout paths
// under a directory of os.tmpdir() that is never created, since hostOf and seatTranscriptPath read only the path, and
// clause 3q takes the home directory from os.homedir(), as SEAT_HISTFILE does: HOME where it is set, else the account's home. mapPool's tests wait on timers of a few milliseconds. Every
// module-scope table, emptied, trips a test. A title that names "clause <id>" ports that clause of
// dctr-seat.selftest.mjs, and "codex clause <id>" that clause of dctr-seat.codex.selftest.mjs; a title naming no clause
// is a test the lane added, not a port of one clause. Titles name the inputs
// their test runs and the outcome it asserts for them, nothing beyond those inputs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import { SESSION_END_WAIT_MS, SWEEP_WAIT_MS, PLACEMENT_WAIT_MS } from './dctr-state.mjs'
import {
  agentName, tabLabel, slug, transcriptPath, isSeatEvent, notSeatReason, skipReason, nextIndex, stopAction,
  AGENT_NAME_RE, PREFIX, parseHerdr, shq, tabCreateArgs,
  seatPlacement, splitTarget, splitPaneArgs, isSideSeat, SIDE_CAP, SIDE_RATIO,
  seatEnvArgs, SEAT_HISTFILE, metadataTokenArgs, TOKEN_TTL_MS, staleSideSeats, paneToken,
  errorLabel, codexJobMatch, CODEX_ROLE, codexTerminal, GATE_ROLE, sweepAction, movedGateName, movedGateVerdict, termHost, herdrPane,
  placeSkipReason,
} from './dctr-naming.mjs'
import { anchorVerdict, shardOf, failLines, baselineReport, mapPool, elapsedLabel, poolShortfall, anchorCount, progressLine } from './dctr-pool.mjs'
import { hostOf, seatTranscriptPath, clearSweepSkip, clearSweepTargets, shellSessionId, codexUnderClaude, UNDER_CLAUDE_WHY } from './dctr-codexhost.mjs'
import { restoreSkip } from './dctr-kickoff.mjs'

/** A module-scope table's entries, failing when the table is emptied. */
const rows = (t) => { const r = Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
/** A module-scope list, failing when the list is emptied. */
const list = (a) => { assert.ok(a.length > 0, 'the fixture list is empty'); return a }

/** The herdr TUI's argv for the split the decision chose, as the host seam builds it (the selftest's own helper). */
const splitArgs = (liveSeats, sessionPaneId, layoutPanes, cwd) => {
  const { pane, direction } = splitTarget(liveSeats, sessionPaneId, layoutPanes)
  return splitPaneArgs(pane, direction, cwd)
}

// ================================================================ hooks/dctr-seat.selftest.mjs, in its order

const PARENT = '/home/u/.claude/projects/-proj/4a9392da-bd72-4f3f-9e18-76a56c437909.jsonl'
const AGENT_ID = 'ad1a7dbb0d453a08d'
const AUTHORITATIVE = '/home/u/.claude/projects/-proj/4a9392da-bd72-4f3f-9e18-76a56c437909/subagents/agent-ad1a7dbb0d453a08d.jsonl'
const seatEvent = { hook_event_name: 'SubagentStart', session_id: 's1', agent_id: AGENT_ID, agent_type: 'Explore', transcript_path: PARENT }
const parentEvent = { hook_event_name: 'PostToolUse', session_id: 's1', tool_name: 'Agent', transcript_path: PARENT }
const forkEvent = { hook_event_name: 'SubagentStop', session_id: 's1', agent_id: 'c1e0c2f6b7', agent_type: '', agent_transcript_path: '/x', transcript_path: PARENT }
const goodEnv = { HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w4W' }
const LONG_ROLE = 'a-very-long-agent-type-name-that-will-not-fit'

test('clause 2: in herdr pane env {HERDR_ENV 1, workspace w4W} skipReason is null, the Explore SubagentStart with agent_id ad1a7dbb0d453a08d is a seat, and its derived transcript path is the authoritative subagents/agent-ad1a7dbb0d453a08d.jsonl', () => {
  assert.equal(skipReason(goodEnv), null)
  assert.equal(isSeatEvent(seatEvent), true)
  assert.equal(transcriptPath(seatEvent.transcript_path, seatEvent.agent_id), AUTHORITATIVE)
})

test('clause 1a: transcriptPath of the parent 4a9392da-....jsonl and agent ad1a7dbb0d453a08d is the authoritative subagents path', () => {
  assert.equal(transcriptPath(PARENT, AGENT_ID), AUTHORITATIVE)
})

test("clause 1b: the parent's PostToolUse Agent event (no agent_id) is not a seat and the SubagentStart with an agent_id is", () => {
  assert.equal(isSeatEvent(parentEvent), false)
  assert.equal(isSeatEvent(seatEvent), true)
})

test('clause 1z: the forked SubagentStop with agent_id c1e0c2f6b7 and an empty agent_type is not a seat and its reason says agent_type is empty, the parent event\'s reason says no agent_id, and the seat event has no reason (null)', () => {
  assert.equal(isSeatEvent(forkEvent), false)
  assert.ok(/agent_type is empty/.test(notSeatReason(forkEvent)), String(notSeatReason(forkEvent)))
  assert.ok(/no agent_id/.test(notSeatReason(parentEvent)), String(notSeatReason(parentEvent)))
  assert.equal(notSeatReason(seatEvent), null)
})

test('clause 3p: without the functions, the fork fixture carries a non-empty string agent_id and an empty agent_type, and the parent fixture has no agent_id key', () => {
  assert.equal(typeof forkEvent.agent_id, 'string')
  assert.ok(forkEvent.agent_id.length > 0)
  assert.equal(forkEvent.agent_type, '')
  assert.ok(!('agent_id' in parentEvent))
})

test('clause 1c: skipReason of {HERDR_WORKSPACE_ID w4W} with no HERDR_ENV is a string', () => {
  assert.equal(typeof skipReason({ HERDR_WORKSPACE_ID: 'w4W' }), 'string')
})

test('clause 1d: skipReason of {HERDR_ENV 1} with no workspace id is a string', () => {
  assert.equal(typeof skipReason({ HERDR_ENV: '1' }), 'string')
})

const LEAKED = { HERDR_ENV: '1', HERDR_PANE_ID: 'w2Z:p1', HERDR_TAB_ID: 'w2Z:t1', HERDR_WORKSPACE_ID: 'w2Z', HERDR_SOCKET_PATH: '/u/.config/herdr/herdr.sock' }
const HOSTS = {
  tui: { TERM_PROGRAM: 'herdr', ...LEAKED },
  coreLeaked: { TERM_PROGRAM: 'ghostty', HC_TERMINAL_ID: 't17', ...LEAKED },
  coreBare: { TERM_PROGRAM: 'ghostty', HC_TERMINAL_ID: 't17' },
  nested: { TERM_PROGRAM: 'herdr', HC_TERMINAL_ID: 't17', ...LEAKED, HERDR_PANE_ID: 'w3A:p2', HERDR_WORKSPACE_ID: 'w3A' },
  tmux: { TERM_PROGRAM: 'tmux', ...LEAKED },
  neither: { TERM_PROGRAM: 'ghostty' },
}
const hostRow = (e) => ({ host: termHost(e), pane: herdrPane(e), skip: skipReason(e) })
/** The selftest's coreSkip, one conjunct per assert. */
const assertCoreSkip = (r, name) => {
  assert.equal(r.host, 'herdr-core', name)
  assert.equal(r.pane, null, name)
  assert.ok(/herdr-core/.test(r.skip), `${name}: ${r.skip}`)
  assert.ok(/HC_TERMINAL_ID/.test(r.skip), `${name}: ${r.skip}`)
}

test('clause 1hc1: herdr nested in herdr-core (TERM_PROGRAM herdr, HC_TERMINAL_ID t17, pane w3A:p2) reads host herdr, pane w3A:p2, skip null', () => {
  assert.deepStrictEqual(hostRow(HOSTS.nested), { host: 'herdr', pane: 'w3A:p2', skip: null })
})

test('clause 1hc2: herdr-core with the leaked HERDR_* and herdr-core bare each read host herdr-core, pane null, and a skip naming herdr-core and HC_TERMINAL_ID', () => {
  assertCoreSkip(hostRow(HOSTS.coreLeaked), 'coreLeaked')
  assertCoreSkip(hostRow(HOSTS.coreBare), 'coreBare')
})

test('clause 1hc3: tmux in a herdr pane (TERM_PROGRAM tmux, the leaked HERDR_*, no HC_TERMINAL_ID) reads host herdr, pane w2Z:p1, skip null', () => {
  assert.deepStrictEqual(hostRow(HOSTS.tmux), { host: 'herdr', pane: 'w2Z:p1', skip: null })
})

test('clause 2hc: the herdr TUI pane reads host herdr, pane w2Z:p1, skip null; tmux in one has skip null; neither host reads host null, pane null and the HERDR_ENV skip', () => {
  assert.deepStrictEqual(hostRow(HOSTS.tui), { host: 'herdr', pane: 'w2Z:p1', skip: null })
  assert.equal(skipReason(HOSTS.tmux), null)
  assert.deepStrictEqual(hostRow(HOSTS.neither), { host: null, pane: null, skip: 'not running inside a herdr pane (HERDR_ENV is not 1)' })
})

test('clause 3hc: without the functions, tui is TERM_PROGRAM herdr with the leaked HERDR_* and no HC_TERMINAL_ID, coreLeaked has HC_TERMINAL_ID, no herdr TERM_PROGRAM and the leaked set, coreBare has HC_TERMINAL_ID and no HERDR_ variable, nested has both, tmux is TERM_PROGRAM tmux with the leaked set, and neither has no HERDR_ENV and no HC_TERMINAL_ID', () => {
  rows(HOSTS)
  const leaks = (e) => Object.keys(LEAKED).every((k) => e[k]) && e.HERDR_ENV === '1'
  assert.equal(HOSTS.tui.TERM_PROGRAM, 'herdr')
  assert.ok(!('HC_TERMINAL_ID' in HOSTS.tui))
  assert.ok(leaks(HOSTS.tui))
  assert.ok(HOSTS.coreLeaked.HC_TERMINAL_ID)
  assert.notEqual(HOSTS.coreLeaked.TERM_PROGRAM, 'herdr')
  assert.ok(leaks(HOSTS.coreLeaked))
  assert.ok(HOSTS.coreBare.HC_TERMINAL_ID)
  assert.notEqual(HOSTS.coreBare.TERM_PROGRAM, 'herdr')
  assert.ok(!Object.keys(HOSTS.coreBare).some((k) => k.startsWith('HERDR_')))
  assert.equal(HOSTS.nested.TERM_PROGRAM, 'herdr')
  assert.ok(HOSTS.nested.HC_TERMINAL_ID)
  assert.ok(leaks(HOSTS.nested))
  assert.equal(HOSTS.tmux.TERM_PROGRAM, 'tmux')
  assert.ok(!('HC_TERMINAL_ID' in HOSTS.tmux))
  assert.ok(leaks(HOSTS.tmux))
  assert.ok(!('HERDR_ENV' in HOSTS.neither))
  assert.ok(!('HC_TERMINAL_ID' in HOSTS.neither))
})

test("clause 1e: agentName at index 7 for Explore, general-purpose, 'Red Team!!', the empty role and the long role each satisfies AGENT_NAME_RE", () => {
  for (const r of ['Explore', 'general-purpose', 'Red Team!!', '', LONG_ROLE]) assert.ok(AGENT_NAME_RE.test(agentName(r, 7)), `${JSON.stringify(r)} -> ${agentName(r, 7)}`)
})

test('clause 1f: agentName of the long role at index 12 ends -12 and is at most 32 characters', () => {
  assert.ok(agentName(LONG_ROLE, 12).endsWith('-12'), agentName(LONG_ROLE, 12))
  assert.ok(agentName(LONG_ROLE, 12).length <= 32, agentName(LONG_ROLE, 12))
})

test('clause 1g: nextIndex for Explore is 3 with dctr-explore-1 and dctr-explore-2 taken and 1 with none taken', () => {
  const taken = [agentName('Explore', 1), agentName('Explore', 2)]
  assert.equal(nextIndex('Explore', taken), 3)
  assert.equal(nextIndex('Explore', []), 1)
})

test('clause 1h: stopAction of tab w4W:t2 focused is relabel and unfocused is close', () => {
  assert.equal(stopAction({ tab_id: 'w4W:t2', focused: true }), 'relabel')
  assert.equal(stopAction({ tab_id: 'w4W:t2', focused: false }), 'close')
})

const FOREIGN_LIST = [{ tab_id: 'w4X:t2', focused: false }, { tab_id: 'w4X:t3', focused: true }]
const SEAT_TAB_ID = 'w4Z:t9'

// Clause 1ay and clause 3t read hooks/hooks.json, so they are in hooks/dctr-seat.integration.test.mjs.
test('clause 1bk: SWEEP_WAIT_MS is greater than PLACEMENT_WAIT_MS and greater than SESSION_END_WAIT_MS', () => {
  assert.ok(SWEEP_WAIT_MS > PLACEMENT_WAIT_MS, `sweep ${SWEEP_WAIT_MS}ms, placement ${PLACEMENT_WAIT_MS}ms`)
  assert.ok(SWEEP_WAIT_MS > SESSION_END_WAIT_MS, `sweep ${SWEEP_WAIT_MS}ms, inline ${SESSION_END_WAIT_MS}ms`)
})

test('clause 1aw: anchorVerdict is apply for 1, missing for 0, and ambiguous for 2 and for 7', () => {
  assert.equal(anchorVerdict(1), 'apply')
  assert.equal(anchorVerdict(0), 'missing')
  assert.equal(anchorVerdict(2), 'ambiguous')
  assert.equal(anchorVerdict(7), 'ambiguous')
})

const RED = 'PASS  clause 1a — ok\nFAIL  clause 2w — the control typed nothing\n        {"typed":[]}\nPASS  clause 3a — ok\n  FAIL  clause 9 — indented\n        detail nine\n'
const ADJ = 'FAIL  clause 4 — first\nPASS  clause 5 — next\nFAIL  clause 6 — second\nFAIL  clause 7 — third\n'
const GONE_RUN = { code: 'EAGAIN', out: '' }

test('clause 1bl1: failLines of RED is its two FAIL lines (one indented) each with its detail line, of output with no FAIL line is empty, and of ADJ is its three FAIL lines with no PASS or FAIL line taken as detail', () => {
  assert.deepStrictEqual(failLines(RED), ['FAIL  clause 2w — the control typed nothing', '{"typed":[]}', 'FAIL  clause 9 — indented', 'detail nine'])
  assert.deepStrictEqual(failLines('PASS  clause 1a — ok\nfailed to FAIL nothing\n'), [])
  assert.deepStrictEqual(failLines(ADJ), ['FAIL  clause 4 — first', 'FAIL  clause 6 — second', 'FAIL  clause 7 — third'])
})

test('clause 1bl2: baselineReport of red s.mjs whose rerun was green, red again, or never started (EAGAIN) is one FAIL line naming that outcome with every echoed clause line behind a dot, the flaky echo the four RED lines and the twice echo from line 5 their four "alone:" lines', () => {
  const ok = { code: 0, out: 'PASS  x\n' }, red = { code: 1, out: RED }
  const R = { flaky: baselineReport('s.mjs', red, ok), twice: baselineReport('s.mjs', red, red), unrun: baselineReport('s.mjs', red, GONE_RUN) }
  const shapes = (ls) => ls.filter((l) => /^ *(FAIL|ok|ERROR) /.test(l)).length
  for (const [name, ls] of Object.entries(R)) {
    assert.equal(shapes(ls), 1, name)
    assert.ok(ls[0].startsWith('  FAIL baseline s.mjs'), `${name}: ${ls[0]}`)
    assert.ok(ls.slice(1).every((l) => l.startsWith('      · ')), `${name}: ${JSON.stringify(ls)}`)
  }
  assert.ok(R.flaky[0].endsWith('; green alone:'), R.flaky[0])
  assert.ok(R.twice[0].endsWith('; red again alone:'), R.twice[0])
  assert.ok(R.unrun[0].endsWith('; not rerun alone (EAGAIN):'), R.unrun[0])
  assert.deepStrictEqual(R.flaky.slice(1), ['      · FAIL  clause 2w — the control typed nothing', '      · {"typed":[]}', '      · FAIL  clause 9 — indented', '      · detail nine'])
  assert.deepStrictEqual(R.twice.slice(5), ['      · alone: FAIL  clause 2w — the control typed nothing', '      · alone: {"typed":[]}', '      · alone: FAIL  clause 9 — indented', '      · alone: detail nine'])
})

test('clause 3bl: without the helpers, RED holds two FAIL lines each followed by a detail line, the never-run result has a non-numeric code, and ADJ puts a PASS line and a FAIL line straight after a FAIL line', () => {
  const raw = RED.split('\n'), at = raw.flatMap((l, i) => (/^ *FAIL /.test(l) ? [i] : []))
  const adjRaw = ADJ.split('\n'), adjNext = adjRaw.flatMap((l, i) => (/^FAIL /.test(l) ? [adjRaw[i + 1]] : []))
  assert.equal(at.length, 2)
  assert.ok(at.every((i) => raw[i + 1] && !/^ *(PASS|FAIL) /.test(raw[i + 1])), JSON.stringify(at))
  assert.notEqual(typeof GONE_RUN.code, 'number')
  assert.ok(adjNext.some((n) => /^PASS /.test(n)), JSON.stringify(adjNext))
  assert.ok(adjNext.some((n) => /^FAIL /.test(n)), JSON.stringify(adjNext))
})

const N_SHARD = 1417
/** Malformed DCTR_SHARD specs, and the list length each is applied to (N_SHARD unless named). */
const BAD_SHARDS = { 'n zero': '0/0', 'k equal to n': '3/3', 'a k past n beside a valid one': '0,7/6', 'a repeated k': '0,0/2', 'no slash': '2', 'a letter': 'a/2', 'two slashes': '0/2/3', 'a negative k': '-1/2', 'a fractional n': '0/1.5', 'an empty k': ',1/2', 'a space': '0 /2', 'a shard that selects nothing': '5/6' }
const SHARD_LEN = { 'a shard that selects nothing': 5 }, shardLen = (name) => SHARD_LEN[name] ?? N_SHARD

test('clause 1sh1: over 1417 indices the shards 0/6 to 5/6 cover each index exactly once with shard k holding exactly k, k+6, k+12 and so on, the union of 0,1,2/4 and 3/4, sorted, is every index exactly once, and an unset or empty DCTR_SHARD keeps all 1417 in order', () => {
  const N = N_SHARD, seen = new Array(N).fill(0)
  for (let k = 0; k < 6; k++) for (const i of shardOf(`${k}/6`, N)) seen[i] += 1
  const joined = [...shardOf('0,1,2/4', N), ...shardOf('3/4', N)].sort((a, b) => a - b)
  const whole = shardOf(undefined, N), empty = shardOf('', N)
  assert.ok(seen.every((c) => c === 1), `counts ${[...new Set(seen)]}`)
  assert.equal(joined.length, N)
  assert.ok(joined.every((v, i) => v === i))
  assert.equal(whole.length, N)
  assert.ok(whole.every((v, i) => v === i))
  assert.equal(empty.length, N)
  assert.ok(empty.every((v, i) => v === i))
  for (const k of [0, 1, 2, 3, 4, 5]) {
    const got = shardOf(`${k}/6`, N)
    assert.equal(got.length, Math.ceil((N - k) / 6), `shard ${k}`)
    assert.ok(got.every((v, j) => v === k + 6 * j), `shard ${k}`)
  }
})

test('clause 1sh2: shardOf throws on n zero, k equal to n, a k past n beside a valid one, a repeated k, no slash, a letter, two slashes, a negative k, a fractional n, an empty k, a space, and 5/6 over a list of 5', () => {
  for (const [name, s] of rows(BAD_SHARDS)) assert.throws(() => shardOf(s, shardLen(name)), undefined, name)
})

test('clause 3sh: without shardOf, each malformed spec breaks the k[,k...]/n shape, names a k at or past n, repeats a k, or selects no index of its list', () => {
  for (const [name, s] of rows(BAD_SHARDS)) {
    const parts = s.split('/'), ks = (parts[0] ?? '').split(','), n = Number(parts[1])
    let none = true
    for (let i = 0; i < shardLen(name); i++) if (ks.map(Number).includes(i % n)) none = false
    assert.ok(parts.length !== 2 || !/^[1-9]\d*$/.test(parts[1]) || ks.some((k) => !/^\d+$/.test(k) || Number(k) >= n) || new Set(ks).size !== ks.length || none, name)
  }
})

const SWEEP_GATE = { agent: 'dctr-gate-1', role: GATE_ROLE, paneId: 'w1:pG', file: '/o/g.out' }
const SWEEP_SEAT = { agent: 'dctr-explore-1', role: 'Explore', paneId: 'w1:pE', file: '/t/x.jsonl' }

test('clause 1bh: sweepAction is move for gate dctr-gate-1 with no result, close for it with a result, and close for seat dctr-explore-1 with no result, for {} and for null', () => {
  assert.equal(sweepAction(SWEEP_GATE, false), 'move')
  assert.equal(sweepAction(SWEEP_GATE, true), 'close')
  assert.equal(sweepAction(SWEEP_SEAT, false), 'close')
  assert.equal(sweepAction({}, false), 'close')
  assert.equal(sweepAction(null, false), 'close')
})

test('clause 3ca: the gate fixture has role gate and the seat fixture a role that is not gate', () => {
  assert.equal(SWEEP_GATE.role, 'gate')
  assert.equal(typeof SWEEP_SEAT.role, 'string')
  assert.notEqual(SWEEP_SEAT.role, 'gate')
})

test("clause 1bi: movedGateName of s1 and dctr-gate-1 is s1.dctr-gate-1.json, not s2's", () => {
  assert.equal(movedGateName('s1', 'dctr-gate-1'), 's1.dctr-gate-1.json')
  assert.notEqual(movedGateName('s1', 'dctr-gate-1'), movedGateName('s2', 'dctr-gate-1'))
})

test('clause 1bj: movedGateVerdict is drop for not_found and keep for failed, found and undefined', () => {
  assert.equal(movedGateVerdict('not_found'), 'drop')
  assert.equal(movedGateVerdict('failed'), 'keep')
  assert.equal(movedGateVerdict('found'), 'keep')
  assert.equal(movedGateVerdict(undefined), 'keep')
})

test('clause 1ax: anchorVerdict of 0 and of 2 differ', () => {
  assert.notEqual(anchorVerdict(0), anchorVerdict(2))
})

// Clauses 1bg, 2bg and 3bg run real child processes, so they are in hooks/dctr-seat.integration.test.mjs.

test('clause 1p: stopAction of the record found for w4Z:t9 in a list holding only w4X:t2 and w4X:t3 (undefined) is unknown', () => {
  assert.equal(stopAction(list(FOREIGN_LIST).find((t) => t.tab_id === SEAT_TAB_ID)), 'unknown')
})

test("clause 1p2: stopAction is unknown for tab w4Z:t9 with no focus key, with focused 'yes', and for null", () => {
  assert.equal(stopAction({ tab_id: SEAT_TAB_ID }), 'unknown')
  assert.equal(stopAction({ tab_id: SEAT_TAB_ID, focused: 'yes' }), 'unknown')
  assert.equal(stopAction(null), 'unknown')
})

test("clause 1p3: without stopAction, {tab_id w4Z:t9} has no focused key, 'yes' is not a boolean, and the foreign list lacks w4Z:t9", () => {
  assert.ok(!('focused' in { tab_id: SEAT_TAB_ID }))
  assert.notEqual(typeof 'yes', 'boolean')
  assert.ok(!list(FOREIGN_LIST).some((t) => t.tab_id === SEAT_TAB_ID))
})

const CREATE_ARGS = tabCreateArgs('w4Z', 'dctr · explore · 1')

test("clause 1q: tabCreateArgs('w4Z', 'dctr · explore · 1') puts w4Z after --workspace, carries --no-focus, and starts tab create", () => {
  assert.equal(CREATE_ARGS[CREATE_ARGS.indexOf('--workspace') + 1], 'w4Z')
  assert.ok(CREATE_ARGS.includes('--no-focus'))
  assert.equal(CREATE_ARGS[0], 'tab')
  assert.equal(CREATE_ARGS[1], 'create')
})

const ENV_PAIR = seatEnvArgs()
const envOf = (args) => args[args.indexOf('--env') + 1]

test('clause 1ad: the tab create args, the founding split beside w4Z:p1 and the stacking split under side seat w4Z:p7 each carry --env with seatEnvArgs\' HISTFILE= value', () => {
  for (const a of [CREATE_ARGS, splitArgs([], 'w4Z:p1'), splitArgs([{ agent: 'dctr-explore-1', paneId: 'w4Z:p7', tabId: null }], 'w4Z:p1')]) {
    assert.ok(a.includes('--env'), a.join(' '))
    assert.equal(envOf(a), ENV_PAIR[1])
    assert.ok(envOf(a).startsWith('HISTFILE='), a.join(' '))
  }
})

test('clause 1m: parseHerdr does not throw on the empty answer or on whitespace and returns null for each, and reads tab_id w4W:t3 from a tab answer', () => {
  let a, b, c
  assert.doesNotThrow(() => { a = parseHerdr('') })
  assert.equal(a, null)
  assert.doesNotThrow(() => { b = parseHerdr('   \n') })
  assert.equal(b, null)
  assert.doesNotThrow(() => { c = parseHerdr('{"result":{"tab":{"tab_id":"w4W:t3"}}}') })
  assert.equal(c?.result?.tab?.tab_id, 'w4W:t3')
})

const HOSTILE = "/tmp/$(touch /tmp/PWNED)/a'b/`x`/t.jsonl"

test("clause 1n: shq of a path holding $(touch /tmp/PWNED), `x` and a single quote is single-quoted, keeps both metacharacter runs verbatim, and escapes the quote once as '\\''", () => {
  const quoted = shq(HOSTILE)
  assert.ok(quoted.startsWith("'"), quoted)
  assert.ok(quoted.endsWith("'"), quoted)
  assert.ok(quoted.includes('$(touch /tmp/PWNED)'), quoted)
  assert.ok(quoted.includes('`x`'), quoted)
  assert.equal(quoted.split("'\\''").length, 2, quoted)
})

test('clause 1o: shq of an ordinary subagents path is that path in single quotes', () => {
  assert.equal(shq('/home/u/.claude/projects/-p/s/subagents/agent-a1.jsonl'), "'/home/u/.claude/projects/-p/s/subagents/agent-a1.jsonl'")
})

const SIDE_SEAT = (i) => ({ agent: `dctr-explore-${i}`, paneId: `w4Z:p${i + 1}`, tabId: null })
const TAB_SEAT = (i) => ({ agent: `dctr-review-${i}`, paneId: `w4Z:p${90 + i}`, tabId: `w4Z:t${i}` })
const RESERVATION = {}
const FULL_COLUMN = Array.from({ length: SIDE_CAP }, (_, i) => SIDE_SEAT(i + 1))
const SESSION_PANE = 'w4Z:p1'

test('clause 1r: seatPlacement beside w4Z:p1 is pane with no seats and with SIDE_CAP-1 side seats, and tab with SIDE_CAP side seats', () => {
  assert.equal(seatPlacement([], SESSION_PANE), 'pane')
  assert.equal(seatPlacement(list(FULL_COLUMN).slice(0, SIDE_CAP - 1), SESSION_PANE), 'pane')
  assert.equal(seatPlacement(FULL_COLUMN, SESSION_PANE), 'tab')
})

test('clause 1s: seatPlacement of SIDE_CAP-1 side seats plus a tab seat and a {} reservation is pane, and isSideSeat is false for the tab seat and the reservation and true for a side seat', () => {
  assert.equal(seatPlacement([...list(FULL_COLUMN).slice(0, SIDE_CAP - 1), TAB_SEAT(1), RESERVATION], SESSION_PANE), 'pane')
  assert.equal(isSideSeat(TAB_SEAT(1)), false)
  assert.equal(isSideSeat(RESERVATION), false)
  assert.equal(isSideSeat(SIDE_SEAT(1)), true)
})

test("clause 1t: seatPlacement with no seats is tab for session pane undefined and for ''", () => {
  assert.equal(seatPlacement([], undefined), 'tab')
  assert.equal(seatPlacement([], ''), 'tab')
})

const LAYOUT = [
  { pane_id: SESSION_PANE, rect: { height: 56 } },
  { pane_id: SIDE_SEAT(1).paneId, rect: { height: 28 } },
  { pane_id: SIDE_SEAT(2).paneId, rect: { height: 14 } },
]

test('clause 1u: the founding split names w4Z:p1, direction right, ratio SIDE_RATIO and --no-focus; the stacking split over side seats 1 and 2 and a tab seat names side seat 2\'s pane and not the tab seat\'s, direction down, and --no-focus', () => {
  const FOUNDING = splitArgs([], SESSION_PANE)
  const STACKING = splitArgs([SIDE_SEAT(1), TAB_SEAT(1), SIDE_SEAT(2)], SESSION_PANE)
  assert.ok(FOUNDING.includes(SESSION_PANE), FOUNDING.join(' '))
  assert.equal(FOUNDING[FOUNDING.indexOf('--direction') + 1], 'right')
  assert.equal(FOUNDING[FOUNDING.indexOf('--ratio') + 1], String(SIDE_RATIO))
  assert.ok(STACKING.includes(SIDE_SEAT(2).paneId), STACKING.join(' '))
  assert.ok(!STACKING.includes(TAB_SEAT(1).paneId), STACKING.join(' '))
  assert.equal(STACKING[STACKING.indexOf('--direction') + 1], 'down')
  assert.ok(FOUNDING.includes('--no-focus'))
  assert.ok(STACKING.includes('--no-focus'))
})

test('clause 1v: with the layout of w4Z:p1 (56 rows), side seat 1 (28) and side seat 2 (14), the split names side seat 1\'s pane, not the session\'s or side seat 2\'s, direction down', () => {
  const BALANCED = splitArgs([SIDE_SEAT(1), SIDE_SEAT(2)], SESSION_PANE, list(LAYOUT))
  assert.ok(BALANCED.includes(SIDE_SEAT(1).paneId), BALANCED.join(' '))
  assert.ok(!BALANCED.includes(SESSION_PANE), BALANCED.join(' '))
  assert.ok(!BALANCED.includes(SIDE_SEAT(2).paneId), BALANCED.join(' '))
  assert.equal(BALANCED[BALANCED.indexOf('--direction') + 1], 'down')
})

const TOKEN_ARGS = metadataTokenArgs(SESSION_PANE, 3, 1, 4)

test('clause 1x: metadataTokenArgs(w4Z:p1, 3, 1, 4) is exactly pane report-metadata w4Z:p1 --source custom:doctrine --token doctrine=r3·e1·v4 --ttl-ms TOKEN_TTL_MS', () => {
  assert.deepStrictEqual(TOKEN_ARGS, ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4', '--ttl-ms', String(TOKEN_TTL_MS)])
})

const TTL = String(TOKEN_TTL_MS)
/** [the dctr-token argv, the options metadataTokenArgs takes, the argv it builds]; the integration file drives dctr-token.mjs with a copy of these rows' argv columns. */
const TOKEN_OPTION_CASES = [
  [['3', '1', '4'], {},
    ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4', '--ttl-ms', TTL]],
  [['3', '1', '4', '--epic', 'E7'], { epic: 'E7' },
    ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4', '--token', 'epic=E7', '--ttl-ms', TTL]],
  [['3', '1', '4', '--phase', 'code-token'], { phase: 'code-token' },
    ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4', '--token', 'phase=code-token', '--ttl-ms', TTL]],
  [['3', '1', '4', '--owed'], { owed: true },
    ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4·owed', '--ttl-ms', TTL]],
  [['3', '1', '4', '--owed', '--phase', 'code-token', '--epic', 'Abbbbbbbbbbbbbbbbbbbbbbb'], { epic: 'Abbbbbbbbbbbbbbbbbbbbbbb', phase: 'code-token', owed: true },
    ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4·owed',
      '--token', 'epic=Abbbbbbbbbbbbbbbbbbbbbbb', '--token', 'phase=code-token', '--ttl-ms', TTL]],
]

test("clause 1bc: metadataTokenArgs(w4Z:p1, 3, 1, 4, opts) builds the exact argv for no options, epic E7, phase code-token, owed, and owed with phase and a 24-character epic, and with {} builds clause 1x's argv", () => {
  for (const [args, opts, want] of list(TOKEN_OPTION_CASES)) assert.deepStrictEqual(metadataTokenArgs(SESSION_PANE, 3, 1, 4, opts), want, args.join(' '))
  assert.deepStrictEqual(metadataTokenArgs(SESSION_PANE, 3, 1, 4, {}), TOKEN_ARGS)
})

// Clauses 1bd, 2 (T-token), 1be, 1bf and 1hc4 drive dctr-token.mjs, and clauses 3y and 3x check those runs' fixtures
// beside them, so all seven are in the integration file.

test('clause 1y: staleSideSeats over side seats 1, 2 and 3 and a tab seat against the layout holding seats 1 and 2 is side seat 3 alone; side seat 3 against a null and an empty layout, and the tab seat against the layout, are none', () => {
  assert.deepStrictEqual(staleSideSeats([SIDE_SEAT(1), SIDE_SEAT(2), SIDE_SEAT(3), TAB_SEAT(1)], LAYOUT), [SIDE_SEAT(3)])
  assert.deepStrictEqual(staleSideSeats([SIDE_SEAT(3)], null), [])
  assert.deepStrictEqual(staleSideSeats([SIDE_SEAT(3)], []), [])
  assert.deepStrictEqual(staleSideSeats([TAB_SEAT(1)], LAYOUT), [])
})

const PARTIAL_LAYOUT = [{ pane_id: SIDE_SEAT(1).paneId }, {}]

test('clause 1bb: against a layout holding side seat 1 and an entry with no pane_id, staleSideSeats is none for side seat 2 and none for side seats 1, 2 and 3', () => {
  assert.deepStrictEqual(staleSideSeats([SIDE_SEAT(2)], list(PARTIAL_LAYOUT)), [])
  assert.deepStrictEqual(staleSideSeats([SIDE_SEAT(1), SIDE_SEAT(2), SIDE_SEAT(3)], PARTIAL_LAYOUT), [])
})

test('clause 3a: without agentName, PREFIX-<long role>-12 is longer than 32 and the long role is longer than 32 minus PREFIX minus 4', () => {
  assert.ok(`${PREFIX}-${LONG_ROLE}-12`.length > 32)
  assert.ok(LONG_ROLE.length > 32 - PREFIX.length - 4)
})

test('clause 3b: the parent fixture has no agent_id, the seat fixture has one, and both share transcript_path and session_id', () => {
  assert.equal(parentEvent.agent_id, undefined)
  assert.notEqual(seatEvent.agent_id, undefined)
  assert.equal(parentEvent.transcript_path, seatEvent.transcript_path)
  assert.equal(parentEvent.session_id, seatEvent.session_id)
})

test('clause 3c: the authoritative path starts with the parent path less .jsonl plus /, holds the agent id, and the parent ends .jsonl with no subagents segment', () => {
  assert.ok(AUTHORITATIVE.startsWith(PARENT.replace(/\.jsonl$/, '') + '/'))
  assert.ok(AUTHORITATIVE.includes(AGENT_ID))
  assert.ok(PARENT.endsWith('.jsonl'))
  assert.ok(!PARENT.includes('subagents'))
})

test("clause 3f: tabLabel('Explore', 1) differs from agentName('Explore', 1), holds ' · ', fails AGENT_NAME_RE, and slug('Explore') is explore", () => {
  assert.notEqual(tabLabel('Explore', 1), agentName('Explore', 1))
  assert.ok(tabLabel('Explore', 1).includes(' · '))
  assert.ok(!AGENT_NAME_RE.test(tabLabel('Explore', 1)))
  assert.equal(slug('Explore'), 'explore')
})

test("clause 3g: the empty answer trims to nothing and JSON.parse('') throws", () => {
  assert.equal(''.trim().length, 0)
  assert.throws(() => JSON.parse(''))
})

test('clause 3h: the hostile path holds $(touch and `x` unescaped and a single quote, and JSON.stringify of it keeps $(touch /tmp/PWNED) and `x` inside a double-quoted string', () => {
  assert.ok(HOSTILE.includes('$(touch'))
  assert.ok(HOSTILE.includes('`x`'))
  assert.ok(!HOSTILE.includes('\\`'))
  assert.ok(HOSTILE.includes("'"))
  assert.ok(JSON.stringify(HOSTILE).includes('$(touch /tmp/PWNED)'))
  assert.ok(JSON.stringify(HOSTILE).includes('`x`'))
  assert.ok(JSON.stringify(HOSTILE).startsWith('"'))
})

const PRE_FIX_ARGS = ['tab', 'create', '--label', 'dctr · explore · 1', '--no-focus']
const PAIRED = ['--workspace', '--env']

test('clause 3i: the pre-fix tab create args lack --workspace, and the fixed args with the --workspace and --env pairs removed are exactly the pre-fix args', () => {
  assert.ok(!PRE_FIX_ARGS.includes('--workspace'))
  assert.deepStrictEqual(CREATE_ARGS.filter((a, i) => !PAIRED.includes(a) && !PAIRED.includes(CREATE_ARGS[i - 1])), PRE_FIX_ARGS)
})

test("clause 3q: the pre-fix args lack --env, and SEAT_HISTFILE() ends /.dctr_history, is not .bash_history under os.homedir() and starts with os.homedir()", () => {
  assert.ok(!PRE_FIX_ARGS.includes('--env'))
  assert.ok(SEAT_HISTFILE().endsWith('/.dctr_history'), SEAT_HISTFILE())
  assert.notEqual(SEAT_HISTFILE(), `${os.homedir()}/.bash_history`)
  assert.ok(SEAT_HISTFILE().startsWith(os.homedir()), SEAT_HISTFILE())
})

test('clause 3j: no entry of the foreign list is w4Z:t9, the list is not empty, and one entry is focused', () => {
  assert.ok(FOREIGN_LIST.every((t) => t.tab_id !== SEAT_TAB_ID))
  assert.ok(FOREIGN_LIST.length > 0)
  assert.ok(FOREIGN_LIST.some((t) => t.focused))
})

test("clause 3k: the full column holds SIDE_CAP side seats each with a pane and tabId null, the tab seat has a pane and a tab, the reservation has no keys, and JSON.parse('{}') has no paneId", () => {
  assert.equal(FULL_COLUMN.length, SIDE_CAP)
  assert.ok(FULL_COLUMN.every((s) => s.paneId && s.tabId === null))
  assert.ok(Boolean(TAB_SEAT(1).paneId && TAB_SEAT(1).tabId))
  assert.equal(Object.keys(RESERVATION).length, 0)
  assert.equal(JSON.parse('{}').paneId, undefined)
})

test('clause 3l: TOKEN_TTL_MS is 3600000', () => {
  assert.equal(TOKEN_TTL_MS, 3600000)
})

const HOSTILE_PANE = '../../etc/passwd'

test('clause 1aa: paneToken of w66:p18 is w66_p18, of ad1a7dbb0d453a08d is itself, and of ../../etc/passwd holds no /', () => {
  assert.equal(paneToken('w66:p18'), 'w66_p18')
  assert.equal(paneToken('ad1a7dbb0d453a08d'), 'ad1a7dbb0d453a08d')
  assert.ok(!paneToken(HOSTILE_PANE).includes('/'), paneToken(HOSTILE_PANE))
})

const CWD = '/home/u/proj'
const cwdOf = (args) => args[args.indexOf('--cwd') + 1]

test('clause 1ae: tab create, the founding split and the stacking split with the layout each carry --cwd /home/u/proj when handed it, and tab create and the founding split handed none carry no --cwd', () => {
  for (const a of [tabCreateArgs('w4Z', 'lbl', CWD), splitArgs([], 'w4Z:p1', null, CWD), splitArgs([SIDE_SEAT(1)], 'w4Z:p1', LAYOUT, CWD)]) assert.equal(cwdOf(a), CWD, a.join(' '))
  assert.ok(!tabCreateArgs('w4Z', 'lbl').includes('--cwd'))
  assert.ok(!splitArgs([], 'w4Z:p1').includes('--cwd'))
})

const spawnShaped = Object.assign(new Error('Command failed: herdr pane get'), { spawnargs: ['pane', 'get', 'w4Z:p9'], status: 1 })
// eslint-disable-next-line no-undef
const bug = (() => { try { return undefinedVariableInTheHook } catch (e) { return e } })()

test('clause 1af: errorLabel is herdr refused an action for an error carrying spawnargs, and hook error for a ReferenceError and for a TypeError', () => {
  assert.equal(errorLabel(spawnShaped), 'herdr refused an action')
  assert.equal(errorLabel(bug), 'hook error')
  assert.equal(errorLabel(new TypeError('x')), 'hook error')
})

const NOW = Date.parse('2026-09-07T04:35:31.369Z')
const JOB = (file, createdAt, workspaceRoot, status) => ({ file, createdAt, workspaceRoot, status })
const JOBS = [
  JOB('/j/old.json', '2026-09-07T03:00:00.000Z', CWD, 'completed'),
  JOB('/j/ack.json', '2026-09-07T04:35:30.000Z', CWD, 'completed'),
  JOB('/j/other.json', '2026-09-07T04:35:32.000Z', '/home/u/elsewhere', 'running'),
  JOB('/j/run.json', '2026-09-07T04:35:31.369Z', CWD, 'running'),
]

test('clause 1ai: codexJobMatch of the four jobs for /home/u/proj since a minute before NOW is /j/run.json; for /home/u/nowhere, over no jobs, and since after NOW it is null; and CODEX_ROLE is codex:codex-rescue', () => {
  const MATCH = codexJobMatch(list(JOBS), CWD, NOW - 60000)
  assert.ok(MATCH)
  assert.equal(MATCH.file, '/j/run.json')
  assert.deepStrictEqual(MATCH, JOBS[3])
  assert.equal(codexJobMatch(JOBS, '/home/u/nowhere', NOW - 60000), null)
  assert.equal(codexJobMatch([], CWD, 0), null)
  assert.equal(codexJobMatch(JOBS, CWD, NOW + 1), null)
  assert.equal(CODEX_ROLE, 'codex:codex-rescue')
})

test('clause 3r: without codexJobMatch, job 0 is older than the window, job 2 is another workspace and newer than job 3, two jobs of /home/u/proj fall in the window, and job 3 is newer than job 1', () => {
  assert.ok(Date.parse(JOBS[0].createdAt) < NOW - 60000)
  assert.notEqual(JOBS[2].workspaceRoot, CWD)
  assert.ok(Date.parse(JOBS[2].createdAt) > Date.parse(JOBS[3].createdAt))
  assert.equal(JOBS.filter((j) => j.workspaceRoot === CWD && Date.parse(j.createdAt) >= NOW - 60000).length, 2)
  assert.ok(Date.parse(JOBS[3].createdAt) > Date.parse(JOBS[1].createdAt))
})

test('clause 3s: the spawn-shaped fixture carries a spawnargs array, and the ReferenceError fixture is a ReferenceError with no spawnargs', () => {
  assert.ok(Array.isArray(spawnShaped.spawnargs))
  assert.ok(bug instanceof ReferenceError)
  assert.ok(!('spawnargs' in bug))
})

test("clause 3m: the layout holds side seats 1 and 2 and lacks side seat 3's pane and the tab seat's pane", () => {
  assert.ok(LAYOUT.some((p) => p.pane_id === SIDE_SEAT(1).paneId))
  assert.ok(LAYOUT.some((p) => p.pane_id === SIDE_SEAT(2).paneId))
  assert.ok(!LAYOUT.some((p) => p.pane_id === SIDE_SEAT(3).paneId))
  assert.ok(!LAYOUT.some((p) => p.pane_id === TAB_SEAT(1).paneId))
})

test('clause 3w: without staleSideSeats, the partial layout has two entries, the first side seat 1\'s pane and the second no pane_id, and the naive set of its pane ids lacks live side seat 2', () => {
  assert.equal(PARTIAL_LAYOUT.length, 2)
  assert.equal(PARTIAL_LAYOUT[0].pane_id, SIDE_SEAT(1).paneId)
  assert.equal(PARTIAL_LAYOUT[1].pane_id, undefined)
  assert.ok(!new Set(PARTIAL_LAYOUT.map((p) => p.pane_id)).has(SIDE_SEAT(2).paneId))
})

test('clause 3o: the hostile pane fixture holds ../ and w66:p18 holds neither . nor /', () => {
  assert.ok(HOSTILE_PANE.includes('../'))
  assert.ok(!'w66:p18'.includes('.'))
  assert.ok(!'w66:p18'.includes('/'))
})

// mapPool: the peaks 1ak and 3u read are kept here, since clause 3u reads both.
let poolPeak = 0, serialPeak = 0

test('clause 1aj: mapPool over 1 to 7 at limit 3, the later items finishing first, returns 10 to 70 in input order and visits indices 0 to 6 once each', async () => {
  const seen = []
  const order = await mapPool([1, 2, 3, 4, 5, 6, 7], 3, async (v, i) => { seen.push(i); await new Promise((r) => setTimeout(r, (7 - v) * 2)); return v * 10 })
  assert.deepStrictEqual(order, [10, 20, 30, 40, 50, 60, 70])
  assert.equal(seen.slice().sort((a, b) => a - b).join(','), '0,1,2,3,4,5,6')
  assert.equal(seen.length, 7)
})

test('clause 1ak: mapPool over 12 items at limit 4 never runs more than 4 at once and runs more than 1', async () => {
  let active = 0
  poolPeak = 0
  await mapPool(Array.from({ length: 12 }, (_, i) => i), 4, async () => {
    active += 1; poolPeak = Math.max(poolPeak, active)
    await new Promise((r) => setTimeout(r, 5))
    active -= 1
  })
  assert.ok(poolPeak <= 4, `peak ${poolPeak}`)
  assert.ok(poolPeak > 1, `peak ${poolPeak}`)
})

test('clause 3u: the same concurrency probe reads a peak of 1 over 6 items at limit 1, and clause 1ak\'s peak at limit 4 is more than 1', async () => {
  let serialActive = 0
  await mapPool(Array.from({ length: 6 }, (_, i) => i), 1, async () => {
    serialActive += 1; serialPeak = Math.max(serialPeak, serialActive)
    await new Promise((r) => setTimeout(r, 2))
    serialActive -= 1
  })
  assert.equal(serialPeak, 1)
  assert.ok(poolPeak > 1, `parallel peak ${poolPeak}`)
})

test('clause 1al: mapPool over an empty list at limit 4 returns an empty array and runs nothing', async () => {
  const empty = await mapPool([], 4, async () => { throw new Error('must not run') })
  assert.deepStrictEqual(empty, [])
})

test("clause 1ao: elapsedLabel('gate', ms) is 5s at 5000, 59s at 59999, 1m00s at 60000, 1m05s at 65000 and 61m11s at 3671000", () => {
  assert.equal(elapsedLabel('gate', 5000), 'gate · 5s elapsed')
  assert.equal(elapsedLabel('gate', 59999), 'gate · 59s elapsed')
  assert.equal(elapsedLabel('gate', 60000), 'gate · 1m00s elapsed')
  assert.equal(elapsedLabel('gate', 65000), 'gate · 1m05s elapsed')
  assert.equal(elapsedLabel('gate', 3671000), 'gate · 61m11s elapsed')
})

test("clause 1ap: elapsedLabel('gate', ms) is 0s at -1 and at 0", () => {
  assert.equal(elapsedLabel('gate', -1), 'gate · 0s elapsed')
  assert.equal(elapsedLabel('gate', 0), 'gate · 0s elapsed')
})

const PROGRESS_NOW = 1_000_000
const TWO = [{ label: '001', started: PROGRESS_NOW - 130000 }, { label: '007', started: PROGRESS_NOW - 5000 }]

test('clause 1at: progressLine(0, 252) with 001 started 130 s ago and 007 started 5 s ago is "  · 0/252 settled, 2 running, oldest 001 · 2m10s elapsed"', () => {
  assert.equal(progressLine(0, 252, list(TWO), PROGRESS_NOW), '  · 0/252 settled, 2 running, oldest 001 · 2m10s elapsed')
})

test('clause 1au: progressLine(47, 252) with nothing in flight is "  · 47/252 settled, none running"', () => {
  assert.equal(progressLine(47, 252, [], PROGRESS_NOW), '  · 47/252 settled, none running')
})

test('clause 1av: progressLine(1, 3) over x started 1 s ago, a null slot and y with no start is "  · 1/3 settled, 1 running, oldest x · 1s elapsed"', () => {
  assert.equal(progressLine(1, 3, [{ label: 'x', started: PROGRESS_NOW - 1000 }, null, { label: 'y' }], PROGRESS_NOW), '  · 1/3 settled, 1 running, oldest x · 1s elapsed')
})

test('clause 3z: without progressLine, the two-item fixture holds two items with different labels, the first started earlier', () => {
  const [first, second] = TWO
  assert.ok(first.started < second.started)
  assert.notEqual(first.label, second.label)
  assert.equal(TWO.length, 2)
})

test("clause 1as: anchorCount is 2 for a in 'a b a', 1 for b, 0 for z, and 1 for aa in 'aaa'", () => {
  assert.equal(anchorCount('a b a', 'a'), 2)
  assert.equal(anchorCount('a b a', 'b'), 1)
  assert.equal(anchorCount('a b a', 'z'), 0)
  assert.equal(anchorCount('aaa', 'aa'), 1)
})

test("clause 1aq: poolShortfall is 3 for [] of 3, 1 for [1, undefined, 3], 0 for [1, 2, 3], 5 for a 5-hole array of 5, and 0 for [0, false, '']", () => {
  assert.equal(poolShortfall([], 3), 3)
  assert.equal(poolShortfall([1, undefined, 3], 3), 1)
  assert.equal(poolShortfall([1, 2, 3], 3), 0)
  assert.equal(poolShortfall(new Array(5), 5), 5)
  assert.equal(poolShortfall([0, false, ''], 3), 0)
})

test('clause 1ar: mapPool over 1, 2, 3 at limit NaN runs all three and returns 1, 2, 3', async () => {
  let ran = 0
  const out = await mapPool([1, 2, 3], NaN, async (v) => { ran += 1; return v })
  assert.equal(ran, 3)
  assert.equal(out.join(','), '1,2,3')
})

test("clause 1an: codexTerminal is truthy for completed and failed, and falsy for running, queued, null, undefined and ''", () => {
  assert.ok(codexTerminal('completed'))
  assert.ok(codexTerminal('failed'))
  assert.ok(!codexTerminal('running'))
  assert.ok(!codexTerminal('queued'))
  assert.ok(!codexTerminal(null))
  assert.ok(!codexTerminal(undefined))
  assert.ok(!codexTerminal(''))
})

// ================================================================ hooks/dctr-seat.codex.selftest.mjs, its in-process clauses in order

// A directory under os.tmpdir() that is never created: the decisions below read only the paths.
const CODEX_TMP = path.join(os.tmpdir(), 'dctr-codex-fast')
const ROLLOUTS = path.join(CODEX_TMP, 'sessions/2026/09/28')
const SEAT_ROLLOUT = path.join(ROLLOUTS, 'rollout-2026-09-28T13-01-37-01a0e81b-4af7-7330-a113-bad47ba77c3e.jsonl')
const PARENT_ROLLOUT = path.join(ROLLOUTS, 'rollout-2026-09-28T13-01-29-01a0e81b-2a8b-7240-b94c-ad2ada7813da.jsonl')
const SESSION = '01a0e81b-2a8b-7240-b94c-ad2ada7813da'
const AGENT = '01a0e81b-4af7-7330-a113-bad47ba77c3e'
const START = { session_id: SESSION, turn_id: '01a0e81b-4b13-7e01-9757-144fce7e2bae', transcript_path: SEAT_ROLLOUT, cwd: CODEX_TMP, hook_event_name: 'SubagentStart', model: 'gpt-6-astra', permission_mode: 'bypassPermissions', agent_id: AGENT, agent_type: 'default' }
const STOP = { session_id: SESSION, turn_id: '01a0e81b-4b13-7e01-9757-144fce7e2bae', transcript_path: PARENT_ROLLOUT, agent_transcript_path: SEAT_ROLLOUT, cwd: CODEX_TMP, hook_event_name: 'SubagentStop', model: 'gpt-6-astra', permission_mode: 'bypassPermissions', stop_hook_active: false, agent_id: AGENT, agent_type: 'default', last_assistant_message: 'sub-ok' }
const OLD = '01a0e81f-1c1d-7422-9a0f-af38eabd85cc', NEW = '01a0e820-6ccd-75b2-a378-924782ef350d'
const STARTUP = { session_id: OLD, transcript_path: path.join(ROLLOUTS, `rollout-2026-09-28T13-05-48-${OLD}.jsonl`), cwd: CODEX_TMP, hook_event_name: 'SessionStart', model: 'gpt-6-astra', permission_mode: 'default', source: 'startup' }
const CLEAR = { session_id: NEW, transcript_path: path.join(ROLLOUTS, `rollout-2026-09-28T13-07-14-${NEW}.jsonl`), cwd: CODEX_TMP, hook_event_name: 'SessionStart', model: 'gpt-6-astra', permission_mode: 'default', source: 'clear' }
const CLAUDE_CLEAR = { session_id: 'c1a0de00-0000-4000-8000-000000000001', transcript_path: '/home/u/.claude/projects/-p/c1a0de00-0000-4000-8000-000000000001.jsonl', cwd: CODEX_TMP, hook_event_name: 'SessionStart', source: 'clear' }
const CLAUDE_START = { hook_event_name: 'SubagentStart', session_id: 's1', agent_id: 'ad1a7dbb0d453a08d', agent_type: 'Explore', transcript_path: '/home/u/.claude/projects/-proj/4a9392da-bd72-4f3f-9e18-76a56c437909.jsonl' }

test("codex clause 3a: the Codex SubagentStart names its own rollout and no agent_transcript_path, the SubagentStop names the parent's rollout and the seat's as agent_transcript_path, and the Claude SubagentStart's transcript is not a rollout", () => {
  assert.ok(path.basename(START.transcript_path).startsWith('rollout-'))
  assert.ok(!('agent_transcript_path' in START))
  assert.ok(path.basename(STOP.transcript_path).startsWith('rollout-'))
  assert.equal(STOP.agent_transcript_path, START.transcript_path)
  assert.ok(!path.basename(CLAUDE_START.transcript_path).startsWith('rollout-'))
})

test('codex clause 3d: the /clear fixture has source clear, the startup one source startup, their session ids differ, and the /clear fixture has no agent_id', () => {
  assert.equal(CLEAR.source, 'clear')
  assert.equal(STARTUP.source, 'startup')
  assert.notEqual(CLEAR.session_id, STARTUP.session_id)
  assert.ok(!('agent_id' in CLEAR))
})

test('codex clause 2a: the Claude Code SubagentStart reads as claude, its seat transcript is transcriptPath of its parent and agent id, the authoritative subagents/agent-ad1a7dbb0d453a08d.jsonl, and with agent_transcript_path /a.jsonl it is /a.jsonl', () => {
  assert.equal(hostOf(CLAUDE_START), 'claude')
  assert.equal(seatTranscriptPath(CLAUDE_START), transcriptPath(CLAUDE_START.transcript_path, CLAUDE_START.agent_id))
  assert.equal(seatTranscriptPath(CLAUDE_START), AUTHORITATIVE)
  assert.equal(seatTranscriptPath({ ...CLAUDE_START, agent_transcript_path: '/a.jsonl' }), '/a.jsonl')
})

test('codex clause 1a: the Codex SubagentStart reads as codex and its seat transcript is the seat rollout it names', () => {
  assert.equal(hostOf(START), 'codex')
  assert.equal(seatTranscriptPath(START), SEAT_ROLLOUT)
})

test("codex clause 1b: the Codex SubagentStop, whose transcript_path is the parent's rollout, reads as codex and its seat transcript is the seat rollout", () => {
  assert.equal(hostOf(STOP), 'codex')
  assert.equal(seatTranscriptPath(STOP), SEAT_ROLLOUT)
})

test('codex clause 2c: clearSweepSkip of the Codex SessionStart with source clear is null', () => {
  assert.equal(clearSweepSkip(CLEAR), null)
})

test("codex clause 1h: clearSweepSkip is a string for the Codex startup, for the /clear carrying a seat's agent_id, and names Claude Code for the Claude Code /clear, whose restoreSkip is null", () => {
  assert.equal(typeof clearSweepSkip(STARTUP), 'string')
  assert.equal(typeof clearSweepSkip({ ...CLEAR, agent_id: AGENT }), 'string')
  assert.ok(/Claude Code/.test(String(clearSweepSkip(CLAUDE_CLEAR))), String(clearSweepSkip(CLAUDE_CLEAR)))
  assert.equal(restoreSkip(CLAUDE_CLEAR), null)
})

/** Sessions with seat markers: OLD and NEW in pane w1:p1, another in w1:p9, one recording no pane. */
const SWEEP_SESSIONS = [
  { id: OLD, seats: [{ agent: 'dctr-default-1', sessionPane: 'w1:p1' }] },
  { id: 'another-pane', seats: [{ agent: 'dctr-default-1', sessionPane: 'w1:p9' }] },
  { id: NEW, seats: [{ agent: 'dctr-default-1', sessionPane: 'w1:p1' }] },
  { id: 'no-pane-recorded', seats: [{ agent: 'dctr-default-1' }] },
]

test('codex clause 1i: clearSweepTargets from NEW in pane w1:p1 is OLD alone, not the w1:p9 session, NEW or the one recording no pane', () => {
  assert.deepStrictEqual(clearSweepTargets(list(SWEEP_SESSIONS), NEW, 'w1:p1'), [OLD])
})

test("codex clause 1j: clearSweepTargets from NEW with pane undefined and with '' is empty", () => {
  assert.deepStrictEqual(clearSweepTargets(list(SWEEP_SESSIONS), NEW, undefined), [])
  assert.deepStrictEqual(clearSweepTargets(SWEEP_SESSIONS, NEW, ''), [])
})

test("codex clause 1k: shellSessionId is c with both ids, x with CODEX_SESSION_ID alone, x with an empty Claude id, and null with neither", () => {
  assert.equal(shellSessionId({ CLAUDE_CODE_SESSION_ID: 'c', CODEX_SESSION_ID: 'x' }), 'c')
  assert.equal(shellSessionId({ CODEX_SESSION_ID: 'x' }), 'x')
  assert.equal(shellSessionId({ CLAUDE_CODE_SESSION_ID: '', CODEX_SESSION_ID: 'x' }), 'x')
  assert.equal(shellSessionId({}), null)
})

// ================================================================ the hook's guards, tested here by the lane, called as hooks/dctr-seat.mjs calls them (codex clause 1ac0's port in the integration file also checks placeSkipReason)

/** placeSkipReason(process.env) as the hook calls it, for each env: [the env, its whole return]. */
const PLACE_SKIP = {
  'the herdr TUI pane': [HOSTS.tui, null],
  'herdr-core with the leaked HERDR_*': [HOSTS.coreLeaked, null],
  'contained in the herdr TUI pane (DCTR_VIEW_REQUEST_DIR /bridge)': [{ ...HOSTS.tui, DCTR_VIEW_REQUEST_DIR: '/bridge' }, null],
  'no host': [HOSTS.neither, 'not running inside a herdr pane (HERDR_ENV is not 1)'],
}

test('placeSkipReason is null for the herdr TUI pane, for herdr-core with the leaked HERDR_* (where skipReason is the herdr-core reason), and for the herdr TUI pane contained with DCTR_VIEW_REQUEST_DIR /bridge, and is the HERDR_ENV reason with no host', () => {
  for (const [name, [env, want]] of rows(PLACE_SKIP)) assert.deepStrictEqual(placeSkipReason(env), want, name)
  assert.equal(skipReason(HOSTS.coreLeaked), 'running in herdr-core (HC_TERMINAL_ID set, and not a herdr TUI pane: TERM_PROGRAM=herdr with HERDR_ENV=1), where any HERDR_* variables came from the herdr pane that started its core')
})

/** codexUnderClaude(process.env, hostOf(payload)) as the hook calls it: [the env, the payload, its whole return]. */
const UNDER_CLAUDE = {
  'the Codex SubagentStart under CLAUDE_CODE_SESSION_ID c1': [{ CLAUDE_CODE_SESSION_ID: 'c1' }, START, true],
  'the Codex SubagentStart with no CLAUDE_CODE_SESSION_ID': [{}, START, false],
  'the Claude Code SubagentStart under CLAUDE_CODE_SESSION_ID c1': [{ CLAUDE_CODE_SESSION_ID: 'c1' }, CLAUDE_START, false],
}

test('codexUnderClaude of hostOf(payload) is true for the Codex SubagentStart under CLAUDE_CODE_SESSION_ID c1, and false for it with no CLAUDE_CODE_SESSION_ID and for the Claude Code SubagentStart under c1', () => {
  for (const [name, [env, payload, want]] of rows(UNDER_CLAUDE)) assert.deepStrictEqual(codexUnderClaude(env, hostOf(payload)), want, name)
})

test('UNDER_CLAUDE_WHY is its literal stand-down reason', () => {
  assert.equal(UNDER_CLAUDE_WHY, 'a Codex process under a Claude Code session (CLAUDE_CODE_SESSION_ID set), whose own hooks own its pane and record')
})
