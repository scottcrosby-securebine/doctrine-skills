// node:test suite over hooks/dctr-host.mjs where it runs no process: the not-found readers on built error objects,
// hcArgv's argv, sameHost, hostFor, hostNamed and each host object's static fields, the TUI's self and both hosts' mine, the
// herdr-core no-ops and relabelOwn, typeText's byte limit with attachWrite replaced in process, handoffPath and
// dropHandoff, gateAnswer over host objects whose lookups are stubbed, the lane methods (laneTab, runLine, laneReading,
// and herdr-core's waitLaneReady) of each host with its transport property (`herdr` on the TUI host, `herdrApp`, `hcGet`
// and `hc` on herdr-core) replaced by a stub that records each argv and answers a built reply or throws a built error,
// laneSpace and laneCaller on built environments and stub hosts, and sessionFileOf's path. No test here spawns a child or puts a fake on PATH; the TUI's
// waitLaneReady, the same loop over its own laneReading, is driven against the fake in the integration file. dropHandoff's files, and
// the restore files herdr-core's laneReading reads (TMPDIR pointed under it for those tests), and the session files it
// reads (CLAUDE_CONFIG_DIR under it for the whole file), go under a temp dir this file makes and removes. What reaches a process, the fake host and
// the hooks, is hooks/dctr-host.integration.test.mjs. Every module-scope table, emptied, trips a test. Titles name the
// case each test's fixture belongs to and that fixture's answer (the outcome asserted).
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  herdrHost, hcHost, hostFor, hostNamed, sameHost, gateAnswer, isAppNotFound, isHcNotFound, hcArgv, handoffPath, dropHandoff, laneCaller, sessionFileOf,
} from './dctr-host.mjs'
import { tabCreateArgs } from './dctr-naming.mjs'
import * as state from './dctr-state.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
// A call whose throw is the behaviour under test, as a value, as the old selftest's `tried` captured it.
const tried = (f) => { try { return f() } catch (e) { return { threw: e.message, nothingTyped: Boolean(e.nothingTyped) } } }

const HOST_ENV = {
  herdr: { TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'S1', HERDR_PANE_ID: 'S1:p1', HERDR_TAB_ID: 'S1:t1' },
  // The measured herdr-core case: a core first started from a TUI pane leaks that pane's HERDR_* into every terminal.
  hc: { TERM_PROGRAM: 'ghostty', HC_TERMINAL_ID: 't1', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w2Z', HERDR_PANE_ID: 'w2Z:p1', HERDR_TAB_ID: 'w2Z:t1' },
}

test('HOST_ENV holds the herdr TUI row and the herdr-core row with leaked HERDR_*', () => {
  assert.deepStrictEqual(rows(HOST_ENV).map(([k, e]) => [k, e.HC_TERMINAL_ID ?? null, e.HERDR_ENV]), [['herdr', null, '1'], ['hc', 't1', '1']])
})

// ---------------------------------------------------------------- isAppNotFound, isHcNotFound

test('clause 1k: isAppNotFound is true for `no pane` asked as pane and `no tab` asked as tab, false for `no pane` asked as tab, a transport error and `no pane` outside JSON', () => {
  assert.equal(isAppNotFound({ stdout: '{"error":"no pane \\"P1\\""}' }, 'pane'), true)
  assert.equal(isAppNotFound({ stdout: '{"error":"no pane \\"P1\\""}' }, 'tab'), false)
  assert.equal(isAppNotFound({ stderr: '{"error":"the window is not answering"}' }, 'pane'), false)
  assert.equal(isAppNotFound({ stderr: 'no pane "x" mentioned in passing' }, 'pane'), false)
  assert.equal(isAppNotFound({ stderr: '{"error":"no tab \\"T1\\""}' }, 'tab'), true)
})

test('isHcNotFound is true for hc\'s {"error":{"kind":"not_found"}} on stdout, false for another kind, a herdr-app string error and no streams', () => {
  assert.equal(isHcNotFound({ stdout: '{"error":{"kind":"not_found","message":"no terminal t9"}}' }), true)
  assert.equal(isHcNotFound({ stderr: '{"error":{"kind":"transport"}}' }), false)
  assert.equal(isHcNotFound({ stdout: '{"error":"no pane \\"P1\\""}' }), false)
  assert.equal(isHcNotFound({}), false)
})

// ---------------------------------------------------------------- hcArgv

test('hcArgv: a cwd with a space is cd\'d into quoted before the command, no cwd runs the command alone, each then exec\'s the login shell', () => {
  assert.deepStrictEqual(hcArgv('/w d', 'echo hi'), ['sh', '-c', `cd '/w d' && echo hi; exec "\${SHELL:-/bin/sh}" -l`])
  assert.deepStrictEqual(hcArgv('', 'true'), ['sh', '-c', `true; exec "\${SHELL:-/bin/sh}" -l`])
})

// ---------------------------------------------------------------- hostFor, sameHost, the hosts' static fields

test('clause 2s: hostFor picks herdr-core for the HC_TERMINAL_ID terminal with leaked HERDR_*, the herdr TUI for a TUI pane and for an empty environment', () => {
  assert.equal(hostFor(HOST_ENV.hc).name, 'herdr-core')
  assert.equal(hostFor(HOST_ENV.herdr).name, 'herdr')
  assert.equal(hostFor({ TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'S1', HERDR_PANE_ID: 'P1', HERDR_TAB_ID: 'T1' }).name, 'herdr')
  assert.equal(hostFor({}).name, 'herdr')
})

test('hostNamed builds herdr-core for herdr-core and the herdr TUI for herdr whatever the environment says, and null for any other name (r3-P1)', () => {
  assert.equal(hostNamed('herdr-core', {}).name, 'herdr-core')
  assert.equal(hostNamed('herdr-core', HOST_ENV.herdr).name, 'herdr-core')
  assert.equal(hostNamed('herdr', HOST_ENV.hc).name, 'herdr')
  for (const name of ['', 'Herdr', 'herdr-core\n', 'tmux']) assert.equal(hostNamed(name, HOST_ENV.hc), null, JSON.stringify(name))
})

test('the herdr host: name herdr, startsAtCreation false, tag {}, noSelf naming HERDR_PANE_ID; the herdr-core host: name herdr-core, startsAtCreation true, tag {host: herdr-core}, noSelf naming the terminal id or unset', () => {
  const t = herdrHost(HOST_ENV.herdr), c = hcHost(HOST_ENV.hc)
  assert.deepStrictEqual([t.name, t.startsAtCreation, t.tag, t.noSelf], ['herdr', false, {}, 'no HERDR_PANE_ID in the environment'])
  assert.deepStrictEqual([c.name, c.startsAtCreation, c.tag, c.noSelf], ['herdr-core', true, { host: 'herdr-core' }, 'herdr-app ls could not place this terminal (HC_TERMINAL_ID t1) in a pane'])
  assert.equal(hcHost({}).noSelf, 'herdr-app ls could not place this terminal (HC_TERMINAL_ID unset) in a pane')
})

test('sameHost: a record with no host is the TUI\'s, one with host herdr-core is herdr-core\'s, and neither is the other\'s', () => {
  const t = herdrHost(HOST_ENV.herdr), c = hcHost(HOST_ENV.hc)
  assert.deepStrictEqual([sameHost(t, {}), sameHost(c, {}), sameHost(t, { host: 'herdr-core' }), sameHost(c, { host: 'herdr-core' })], [true, false, false, true])
})

// ---------------------------------------------------------------- self, mine, the no-ops

test('herdrHost self: the pane and tab from the environment and the space from HERDR_WORKSPACE_ID, or from the space option over it', () => {
  assert.deepStrictEqual(herdrHost(HOST_ENV.herdr).self(), { pane: 'S1:p1', tab: 'S1:t1', space: 'S1' })
  assert.deepStrictEqual(herdrHost(HOST_ENV.herdr, { space: 'W9' }).self(), { pane: 'S1:p1', tab: 'S1:t1', space: 'W9' })
})

test('herdrHost mine: a TUI marker in the session\'s workspace is mine; one in another workspace and a herdr-core marker in the same workspace are not', () => {
  const t = herdrHost(HOST_ENV.herdr), me = t.self()
  assert.equal(t.mine({ paneId: 'S1:p7' }, me), true)
  assert.equal(t.mine({ paneId: 'W2:p7' }, me), false)
  assert.equal(t.mine({ paneId: 'S1:p7', host: 'herdr-core' }, me), false)
})

test('hcHost mine: a herdr-core marker is mine whatever its pane id; a TUI marker (no host) is not', () => {
  const c = hcHost(HOST_ENV.hc)
  assert.equal(c.mine({ paneId: 'P7', host: 'herdr-core' }, { pane: 'P1' }), true)
  assert.equal(c.mine({ paneId: 'P1' }, { pane: 'P1' }), false)
})

test('herdrHost cannotType is null; hcHost run and renamePane return undefined; hcHost relabelOwn writes the label and a newline to stdout', () => {
  assert.equal(herdrHost(HOST_ENV.herdr).cannotType(), null)
  const c = hcHost(HOST_ENV.hc)
  assert.equal(c.run('P1', 'echo hi'), undefined)
  assert.equal(c.renamePane('P1', 'lbl'), undefined)
  const out = [], write = process.stdout.write
  process.stdout.write = (s) => { out.push(String(s)); return true }
  try { c.relabelOwn('P1', 'g · exit=4') } finally { process.stdout.write = write }
  assert.deepStrictEqual(out, ['g · exit=4\n'])
})

// ---------------------------------------------------------------- typeText's byte limit, attachWrite replaced in process

test('hcHost typeText: 1000 bytes go to attachWrite whole; 1001 ASCII bytes and 501 é (1002 bytes) throw nothingTyped naming the 1000-byte limit and shorter pieces, with no write', () => {
  const c = hcHost(HOST_ENV.hc), writes = [], SEEN = { tee: '/nowhere/seen.log', size: 7 }
  c.attachWrite = (terminal, text, seen) => { writes.push([terminal, text, seen]) }
  const ok = 'a'.repeat(1000)
  assert.equal(tried(() => c.typeText('P2', 't2', ok, SEEN)), undefined)
  assert.deepStrictEqual(writes, [['t2', ok, SEEN]])
  const refusal = (n) => ({ threw: `the text is ${n} bytes and herdr-core takes at most 1000 bytes in one \`type\`; send it in shorter pieces: type one, \`read\`, then type the next`, nothingTyped: true })
  assert.deepStrictEqual(tried(() => c.typeText('P2', 't2', 'a'.repeat(1001), SEEN)), refusal(1001))
  assert.deepStrictEqual(tried(() => c.typeText('P2', 't2', 'é'.repeat(501), SEEN)), refusal(1002))
  assert.equal(writes.length, 1)
})

// ---------------------------------------------------------------- handoffPath, dropHandoff

test('clause 1p: handoffPath gives agents a1 and a2 under one marker two files, each starting with the marker name and a dot', () => {
  assert.notEqual(handoffPath('/s/dctr-explore-1.json', 'a1'), handoffPath('/s/dctr-explore-1.json', 'a2'))
  assert.ok(handoffPath('/s/dctr-explore-1.json', 'a1').startsWith('/s/dctr-explore-1.json.'))
  assert.equal(handoffPath('/s/dctr-explore-1.json', 'a:1'), '/s/dctr-explore-1.json.a_1.handoff')
})

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-host-test-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
// The session files herdr-core's laneReading reads sit under the config dir, which must never be the real one here.
process.env.CLAUDE_CONFIG_DIR = path.join(tmp, 'config')

test('dropHandoff: agent a1\'s hand-off file and its .partial are removed, agent a2\'s under the same marker stays, and no agent id removes nothing', () => {
  const marker = path.join(tmp, 'dctr-explore-1.json')
  const files = [handoffPath(marker, 'a1'), `${handoffPath(marker, 'a1')}.partial`, handoffPath(marker, 'a2')]
  for (const f of files) fs.writeFileSync(f, 'x')
  dropHandoff(marker, undefined)
  assert.deepStrictEqual(files.map((f) => fs.existsSync(f)), [true, true, true])
  dropHandoff(marker, 'a1')
  assert.deepStrictEqual(files.map((f) => fs.existsSync(f)), [false, false, true])
})

// ---------------------------------------------------------------- gateAnswer over stubbed lookups

/** A real host object with its two lookups replaced: each records what it was asked and answers `ans`, or throws. */
const stubbed = (host, ans) => {
  const asked = []
  const look = (kind) => (id) => { asked.push([kind, id]); if (ans === 'throw') throw new Error('lookup failed'); return { exists: ans } }
  return { host: { ...host, paneInfo: look('pane'), tabInfo: look('tab') }, asked }
}
const STUB_HOSTS = { herdr: [herdrHost(HOST_ENV.herdr), {}, { host: 'herdr-core' }], hc: [hcHost(HOST_ENV.hc), { host: 'herdr-core' }, {}] }

test('STUB_HOSTS holds the herdr TUI and herdr-core, each with its own tag and the other\'s', () => {
  assert.deepStrictEqual(rows(STUB_HOSTS).map(([h, [host, tag, foreign]]) => [h, host.name, tag, foreign]),
    [['herdr', 'herdr', {}, { host: 'herdr-core' }], ['hc', 'herdr-core', { host: 'herdr-core' }, {}]])
})

test('gateAnswer, each host: a pane gate is found or not_found by paneInfo of its pane; a tab gate by tabInfo of its tab alone; a throwing lookup is failed; another host\'s gate is failed with no lookup', () => {
  for (const [h, [host, tag, foreign]] of rows(STUB_HOSTS)) {
    let s = stubbed(host, true)
    assert.equal(gateAnswer(s.host, { paneId: 'P2', ...tag }), 'found', h)
    assert.deepStrictEqual(s.asked, [['pane', 'P2']], h)
    s = stubbed(host, false)
    assert.equal(gateAnswer(s.host, { paneId: 'P404', ...tag }), 'not_found', h)
    assert.deepStrictEqual(s.asked, [['pane', 'P404']], h)
    s = stubbed(host, false)
    assert.equal(gateAnswer(s.host, { tabId: 'T404', paneId: 'P2', ...tag }), 'not_found', h)
    assert.deepStrictEqual(s.asked, [['tab', 'T404']], h)
    s = stubbed(host, true)
    assert.equal(gateAnswer(s.host, { tabId: 'T2', paneId: 'P404', ...tag }), 'found', h)
    assert.deepStrictEqual(s.asked, [['tab', 'T2']], h)
    s = stubbed(host, 'throw')
    assert.equal(gateAnswer(s.host, { paneId: 'P2', ...tag }), 'failed', h)
    assert.equal(gateAnswer(s.host, { tabId: 'T2', paneId: 'P2', ...tag }), 'failed', h)
    s = stubbed(host, true)
    assert.equal(gateAnswer(s.host, { paneId: 'P2', ...foreign }), 'failed', h)
    assert.deepStrictEqual(s.asked, [], h)
  }
})

// ---------------------------------------------------------------- the lane methods (S1) over a stubbed transport

/** A host with transport property `prop` replaced: each call's arguments are recorded, and the answer is the next of
 *  `answers`, thrown when it is an Error. */
const wired = (host, prop, ...answers) => {
  const seen = []
  host[prop] = (...a) => { seen.push(a); const r = answers.shift(); if (r instanceof Error) throw r; return r }
  return { host, seen }
}
const err = (stream, text) => Object.assign(new Error('failed'), { [stream]: text })
const HERDR_GONE = () => err('stderr', '{"error":{"code":"pane_not_found","message":"pane w1:p9 not found"}}')
const HERDR_DOWN = () => err('stderr', '{"error":{"code":"transport_error","message":"no route to server"}}')
const HC_GONE = () => err('stderr', '{"error":{"kind":"not_found","message":"not_found: t9"}}')
const HC_DOWN = () => err('stderr', '{"error":{"kind":"transport","message":"core not running"}}')

test('herdrHost laneTab: one call, tabCreateArgs(space, label, cwd) exactly, answering { id: the root pane, tabId }; the launch is not typed', () => {
  const { host, seen } = wired(herdrHost(HOST_ENV.herdr), 'herdr', { result: { tab: { tab_id: 'w5:t5' }, root_pane: { pane_id: 'w5:p5' } } })
  assert.deepStrictEqual(host.laneTab('S1', 'dctr · a', '/w/a', 'sh /r/launch/a.sh'), { id: 'w5:p5', tabId: 'w5:t5' })
  assert.deepStrictEqual(seen, [[tabCreateArgs('S1', 'dctr · a', '/w/a')]])
})

test('herdrHost laneTab: a reply with a tab and no root pane throws noId carrying the tab id; a failed create throws its own error, with no tab id', () => {
  let { host } = wired(herdrHost(HOST_ENV.herdr), 'herdr', { result: { tab: { tab_id: 'w5:t5' } } })
  let e = null
  try { host.laneTab('S1', 'l', '/w', 'x') } catch (x) { e = x }
  assert.deepStrictEqual([e?.noId, e?.tabId], [true, 'w5:t5'])
  ;({ host } = wired(herdrHost(HOST_ENV.herdr), 'herdr', HERDR_DOWN()))
  e = null
  try { host.laneTab('S1', 'l', '/w', 'x') } catch (x) { e = x }
  assert.deepStrictEqual([e?.message, e?.noId, e?.tabId], ['failed', undefined, undefined])
})

test('hcHost laneTab: one herdr-app call, do tab.new with --space, --name, --folder, --argv hcArgv(cwd, launch) and --focus false, answering { id: the terminal, tabId: the tab }', () => {
  const { host, seen } = wired(hcHost(HOST_ENV.hc), 'herdrApp', { space: 'S1', tab: 'T7', terminal: 't7' })
  assert.deepStrictEqual(host.laneTab('S1', 'dctr · a', '/w/a', 'sh /r/launch/a.sh'), { id: 't7', tabId: 'T7' })
  assert.deepStrictEqual(seen, [[['do', 'tab.new', '--space', 'S1', '--name', 'dctr · a', '--folder', '/w/a', '--argv', JSON.stringify(hcArgv('/w/a', 'sh /r/launch/a.sh')), '--focus', 'false']]])
})

test('hcHost laneTab: a reply with a tab and no terminal throws noId carrying the tab id', () => {
  const { host } = wired(hcHost(HOST_ENV.hc), 'herdrApp', { space: 'S1', tab: 'T7' })
  let e = null
  try { host.laneTab('S1', 'l', '/w', 'x') } catch (x) { e = x }
  assert.deepStrictEqual([e?.noId, e?.tabId], [true, 'T7'])
})

test('runLine: the TUI sends herdr pane run <id> <line>; herdr-core sends hc send <id> <line>', () => {
  const t = wired(herdrHost(HOST_ENV.herdr), 'herdr', { result: {} })
  t.host.runLine('w5:p5', 'sh /r/x.sh')
  assert.deepStrictEqual(t.seen, [[['pane', 'run', 'w5:p5', 'sh /r/x.sh']]])
  const c = wired(hcHost(HOST_ENV.hc), 'hc', '{"ok":true}')
  c.host.runLine('t7', '/clear')
  assert.deepStrictEqual(c.seen, [[['send', 't7', '/clear']]])
})

test('herdrHost laneReading: herdr pane get <id> with the timeout given; a pane with status and session is read, one with no session reads session null, a reply with no pane and a failed call are null, pane_not_found is { exists: false }', () => {
  const pane = (p) => ({ result: { pane: { pane_id: 'w5:p5', ...p } } })
  const { host, seen } = wired(herdrHost(HOST_ENV.herdr), 'herdr',
    pane({ agent_status: 'idle', agent_session: { value: 'S-a' } }), pane({ agent_status: 'unknown' }), pane({ agent_status: 'idle', agent_session: { value: '' } }), { result: {} }, HERDR_DOWN(), HERDR_GONE())
  assert.deepStrictEqual(host.laneReading('w5:p5', 1234), { exists: true, status: 'idle', session: 'S-a' })
  assert.deepStrictEqual(host.laneReading('w5:p5'), { exists: true, status: 'unknown', session: null })
  assert.deepStrictEqual(host.laneReading('w5:p5'), { exists: true, status: 'idle', session: null })
  assert.equal(host.laneReading('w5:p5'), null)
  assert.equal(host.laneReading('w5:p5'), null)
  assert.deepStrictEqual(host.laneReading('w5:p5'), { exists: false })
  assert.deepStrictEqual(seen.map((a) => a[0]), Array(6).fill(['pane', 'get', 'w5:p5']))
  assert.deepStrictEqual(seen.map((a) => a[1]), [1234, undefined, undefined, undefined, undefined, undefined])
})

test('herdrHost laneReading: a session value that is not a string (42) is passed on as herdr gave it, as waitReady and the sender\'s restart read it, so a caller needing an id tests it is a string', () => {
  const { host } = wired(herdrHost(HOST_ENV.herdr), 'herdr', { result: { pane: { pane_id: 'w5:p5', agent_status: 'unknown', agent_session: { value: 42 } } } })
  assert.deepStrictEqual(host.laneReading('w5:p5'), { exists: true, status: 'unknown', session: 42 })
})

test('laneReading\'s note, in each host: called once with empty for a reply that carries no pane (TUI) or no state (herdr-core), with failed and the error for a failed call, and not at all for a reading or a not-found', () => {
  const pane = { result: { pane: { pane_id: 'w5:p5', agent_status: 'idle' } } }
  for (const [host, prop, ok, empty, down, gone] of [[herdrHost(HOST_ENV.herdr), 'herdr', pane, { result: {} }, HERDR_DOWN(), HERDR_GONE()], [hcHost(HOST_ENV.hc), 'hcGet', { state: 'live', status: null }, {}, HC_DOWN(), HC_GONE()]]) {
    const { host: h } = wired(host, prop, ok, empty, down, gone)
    const notes = []
    const note = (kind, e) => notes.push([kind, e?.message ?? null])
    for (let i = 0; i < 4; i++) h.laneReading('x1', undefined, note)
    assert.deepStrictEqual(notes, [['empty', null], ['failed', 'failed']], prop)
  }
})

/** Runs `fn` with TMPDIR at a fresh directory under this file's temp dir, where restoreFile and its kin then resolve. */
let tmpN = 0
const inTmp = (fn) => {
  const was = process.env.TMPDIR
  process.env.TMPDIR = fs.mkdtempSync(path.join(tmp, `t${++tmpN}-`))
  try { return fn() } finally { if (was === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = was }
}
const restore = (id, value) => fs.writeFileSync(state.restoreFile(id), typeof value === 'string' ? value : JSON.stringify(value))

test('hcHost laneReading: hc get <id>; a Claude Code status reads its state and the session the terminal\'s restore file names (S-r, E20-R48); status null reads unknown with session null though the restore file names S-r; idle with no restore file, one that is not JSON and one naming an empty session read session null; a reply with no state or a status with no state is null, a failed call null, not_found { exists: false }; the bound a caller gives reaches hc get, and none is passed where it gives none (r8-F1)', () => inTmp(() => {
  const { host, seen } = wired(hcHost(HOST_ENV.hc), 'hcGet',
    { state: 'live', status: { app: 'claude-code', state: 'working' } }, { state: 'live', status: null },
    { state: 'live', status: { app: 'claude-code', state: 'idle' } }, { state: 'live', status: { app: 'claude-code', state: 'idle' } }, { state: 'live', status: { app: 'claude-code', state: 'idle' } },
    {}, { state: 'live', status: {} }, HC_DOWN(), HC_GONE())
  restore('t7', { session_id: 'S-r', transcript_path: '/t.jsonl' })
  assert.deepStrictEqual(host.laneReading('t7', 4321), { exists: true, status: 'working', session: 'S-r' })
  assert.deepStrictEqual(host.laneReading('t7'), { exists: true, status: 'unknown', session: null })
  fs.rmSync(state.restoreFile('t7'))
  assert.deepStrictEqual(host.laneReading('t7'), { exists: true, status: 'idle', session: null })
  restore('t7', '{not json')
  assert.deepStrictEqual(host.laneReading('t7'), { exists: true, status: 'idle', session: null })
  restore('t7', { session_id: '' })
  assert.deepStrictEqual(host.laneReading('t7'), { exists: true, status: 'idle', session: null })
  assert.equal(host.laneReading('t7'), null)
  assert.equal(host.laneReading('t7'), null)
  assert.equal(host.laneReading('t7'), null)
  assert.deepStrictEqual(host.laneReading('t7'), { exists: false })
  assert.deepStrictEqual(seen, [['t7', 4321], ...Array(8).fill(['t7', undefined])])
}))

/** Writes `id`'s session file, as the cycle hook does (E20-R51), or `value` as given when it is not a session id; `at` sets its mtime in ms. */
const sessionFile = (id, value, at) => {
  const f = sessionFileOf(id)
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, value)
  if (at !== undefined) fs.utimesSync(f, at / 1000, at / 1000)
}
const stamp = (f, at) => fs.utimesSync(f, at / 1000, at / 1000)

test('hcHost laneReading, the session file (E20-R51): a live claude-code terminal t8 reading idle with a session file naming S-f and no restore file reads session S-f; with neither file it reads session null; status null reads session null though the session file names S-f; a session file holding an empty line reads null', () => inTmp(() => {
  const idle = { state: 'live', status: { app: 'claude-code', state: 'idle' } }
  const { host } = wired(hcHost(HOST_ENV.hc), 'hcGet', idle, idle, { state: 'live', status: null }, idle)
  assert.deepStrictEqual(host.laneReading('t8'), { exists: true, status: 'idle', session: null })
  sessionFile('t8', 'S-f\n')
  assert.deepStrictEqual(host.laneReading('t8'), { exists: true, status: 'idle', session: 'S-f' })
  assert.deepStrictEqual(host.laneReading('t8'), { exists: true, status: 'unknown', session: null })
  sessionFile('t8', '\n')
  assert.deepStrictEqual(host.laneReading('t8'), { exists: true, status: 'idle', session: null })
}))

test('hcHost laneReading, both files: the newer one names the session: a restore file naming S-new written after the session file naming S-old (a /clear, before the new session\'s first hook event) reads S-new; a session file naming S-next written after it reads S-next; the same mtime reads the session file', () => inTmp(() => {
  const idle = { state: 'live', status: { app: 'claude-code', state: 'idle' } }
  const { host } = wired(hcHost(HOST_ENV.hc), 'hcGet', idle, idle, idle)
  const t0 = Date.parse('2026-12-10T00:00:00Z')
  sessionFile('t9', 'S-old\n', t0)
  restore('t9', { session_id: 'S-new', transcript_path: null }); stamp(state.restoreFile('t9'), t0 + 1000)
  assert.deepStrictEqual(host.laneReading('t9'), { exists: true, status: 'idle', session: 'S-new' })
  sessionFile('t9', 'S-next\n', t0 + 2000)
  assert.deepStrictEqual(host.laneReading('t9'), { exists: true, status: 'idle', session: 'S-next' })
  stamp(state.restoreFile('t9'), t0 + 2000)
  assert.deepStrictEqual(host.laneReading('t9'), { exists: true, status: 'idle', session: 'S-next' })
}))

test('sessionFileOf, without laneReading: t8\'s session file under CLAUDE_CONFIG_DIR is its mode file\'s path with .mode replaced by .session, and the files the two tests above write sit there', () => {
  assert.equal(sessionFileOf('t8'), path.join(process.env.CLAUDE_CONFIG_DIR, 'doctrine', 'modes', 'pane-t8.session'))
  assert.equal(sessionFileOf('w1:p3'), state.modeFile('w1:p3').replace(/\.mode$/, '.session'))
})

// ---------------------------------------------------------------- herdr-core's waitLaneReady, waitReady's rules over laneReading

const T = { poll: 1, ready: 40 }
const cc = (st) => ({ state: 'live', status: { app: 'claude-code', state: st } })
/** waitLaneReady on a herdr-core host whose hc get answers `answers` in turn (the last one repeated): 'ready', or the
 *  message `fail` was called with, and how many hc get calls were made. */
const waitOn = (opts, ...answers) => {
  const host = hcHost(HOST_ENV.hc)
  assert.equal(typeof host.waitLaneReady, 'function', 'hcHost has a waitLaneReady')
  let n = 0
  host.hcGet = () => { const r = answers[Math.min(n++, answers.length - 1)]; if (r instanceof Error) throw r; return typeof r === 'function' ? r() : r }
  const failed = Symbol('failed')
  let why = null
  try { host.waitLaneReady('t7', { ...opts, times: T, fail: (m) => { why = m; throw failed } }) } catch (e) { if (e !== failed) throw e }
  return [why ?? 'ready', n]
}

test('hcHost waitLaneReady fresh: status null (unknown) with no restore file is ready on the first read; idle, or unknown while the restore file names S-r (no agent: session null, so ready), reads as idle never fresh: idle fails naming the launch line after the ready window', () => inTmp(() => {
  assert.deepStrictEqual(waitOn({ fresh: true }, { state: 'live', status: null }), ['ready', 1])
  const [why, n] = waitOn({ fresh: true }, cc('idle'))
  assert.equal(why, 'the pane t7 did not read ready for the launch line within 40ms')
  assert.ok(n > 1, String(n))
  restore('t7', { session_id: 'S-r' })
  assert.deepStrictEqual(waitOn({ fresh: true }, { state: 'live', status: null }), ['ready', 1])
}))

test('hcHost waitLaneReady after the launch line: working, a failed read and an empty reply are not ready, then idle is, on the fourth read; done is ready at once; blocked fails naming the launch line', () => inTmp(() => {
  assert.deepStrictEqual(waitOn({}, cc('working'), HC_DOWN(), {}, cc('idle')), ['ready', 4])
  assert.deepStrictEqual(waitOn({}, cc('done')), ['ready', 1])
  assert.equal(waitOn({}, cc('blocked'))[0], 'the pane t7 did not read ready after the launch line within 40ms')
}))

test('hcHost waitLaneReady for RESUME_LINE: idle with no restore file is not ready and fails naming the restore file; idle once the restore file names S-new (written at the third read) is ready on that read', () => inTmp(() => {
  assert.equal(waitOn({ resume: true }, cc('idle'))[0], 'the pane t7 did not read ready after /clear, its restore file naming the session herdr reports there, within 40ms')
  let k = 0
  const late = () => { if (++k === 3) restore('t7', { session_id: 'S-new' }); return cc('idle') }
  assert.deepStrictEqual(waitOn({ resume: true }, late), ['ready', 3])
}))

test('hcHost waitLaneReady: hc get not_found fails at once with the pane t7 is gone, in each mode', () => inTmp(() => {
  for (const opts of [{ fresh: true }, {}, { resume: true }]) assert.deepStrictEqual(waitOn(opts, HC_GONE()), ['the pane t7 is gone', 1])
}))

test('clause 3: the built errors are what the readers take them for: HERDR_GONE and HC_GONE not-found, HERDR_DOWN and HC_DOWN not', async () => {
  const { isPaneNotFound } = await import('./dctr-state.mjs')
  assert.deepStrictEqual([isPaneNotFound(HERDR_GONE()), isPaneNotFound(HERDR_DOWN()), isHcNotFound(HC_GONE()), isHcNotFound(HC_DOWN())], [true, false, true, false])
})

// ---------------------------------------------------------------- laneCaller (S2)

/** A herdr-core host whose self() answers `me`, counting its calls. */
const selfStub = (me) => { const h = hcHost(HOST_ENV.hc); h.calls = 0; h.self = () => { h.calls += 1; return me }; return h }

test('laneSpace, the space a lane\'s tab goes in: the TUI\'s HERDR_WORKSPACE_ID (S1), null without it, noSpace naming it; herdr-core\'s self() space (S9), null when self() is null, and null with no self() call when HC_TERMINAL_ID is unset, noSpace the host\'s noSelf', () => {
  assert.equal(herdrHost(HOST_ENV.herdr).laneSpace?.(), 'S1')
  const { HERDR_WORKSPACE_ID, ...noSpace } = HOST_ENV.herdr
  assert.equal(herdrHost(noSpace).laneSpace?.(), null)
  assert.equal(herdrHost(noSpace).noSpace, 'no HERDR_WORKSPACE_ID, so there is no herdr workspace to make the pane in')
  let h = selfStub({ pane: 'P1', tab: 'T1', space: 'S9' })
  assert.equal(h.laneSpace?.(), 'S9')
  h = selfStub(null)
  assert.equal(h.laneSpace?.(), null)
  const { HC_TERMINAL_ID, ...noTerm } = HOST_ENV.hc
  const u = hcHost(noTerm); u.calls = 0; u.self = () => { u.calls += 1; return { space: 'S9' } }
  assert.deepStrictEqual([u.laneSpace?.(), u.calls], [null, 0])
  assert.equal(hcHost(HOST_ENV.hc).noSpace, hcHost(HOST_ENV.hc).noSelf)
})

test('laneCaller in a herdr TUI pane: { id: HERDR_PANE_ID, space: HERDR_WORKSPACE_ID }; with no workspace, no pane, or an empty environment, a refusal naming both', () => {
  const refusal = { refusal: 'no herdr pane (HERDR_PANE_ID in a herdr TUI session) or no HERDR_WORKSPACE_ID' }
  assert.deepStrictEqual(laneCaller(HOST_ENV.herdr), { id: 'S1:p1', space: 'S1' })
  const { HERDR_WORKSPACE_ID, ...noSpace } = HOST_ENV.herdr
  const { HERDR_PANE_ID, ...noPane } = HOST_ENV.herdr
  assert.deepStrictEqual(laneCaller(noSpace), refusal)
  assert.deepStrictEqual(laneCaller(noPane), refusal)
  assert.deepStrictEqual(laneCaller({}), refusal)
})

test('laneCaller in herdr-core: { id: HC_TERMINAL_ID, space: self()\'s space }; a null self refuses with the host\'s noSelf', () => {
  let h = selfStub({ pane: 'P1', tab: 'T1', space: 'S9' })
  assert.deepStrictEqual(laneCaller(HOST_ENV.hc, h), { id: 't1', space: 'S9' })
  assert.equal(h.calls, 1)
  h = selfStub(null)
  assert.deepStrictEqual(laneCaller(HOST_ENV.hc, h), { refusal: 'herdr-app ls could not place this terminal (HC_TERMINAL_ID t1) in a pane' })
})
