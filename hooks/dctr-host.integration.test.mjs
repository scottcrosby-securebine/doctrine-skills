// node:test suite over hooks/dctr-host.mjs where it reaches a process. A title starting `clause <id>` whose id the old
// dctr-host.selftest.mjs carried ports that clause; every other title is a new test and ports no clause. A fake host, dctr-host.fake.mjs, is linked first on PATH as `herdr`, `herdr-app` and `hc`,
// so one model of spaces, tabs and panes answers whichever CLI a host calls, in that CLI's measured reply shapes, and
// logs every call; python3 is the real one behind a wrapper that writes down its arguments.
//
// Part A, the seam: self, layout, paneInfo, tabs, tabInfo, the splits, newTab, closePane, closeTab, recorderAlive,
// typeText, pressEnter, cannotType and gateAnswer, each in each host against the fake (renamePane, renameTab, relabelOwn
// and run are reached only through the gate launcher in part B; mine, sameHost and the no-ops call no CLI and are
// tested in hooks/dctr-host.test.mjs), clause 1 a not-found answer or a failed call and what
// the method makes of it, clause 2 the known-good answer, clause 3 the fixture's own reply read straight from the fake
// with no seam. Part B, the table: placement, the cap, overflow, focus and close for the seat hook and the gate
// launcher, every row run once per host. Across the table, a row's assertions read some of: the model the fake keeps,
// its call log, the launcher's status and output, result and count files, markers, the state directory and what a
// pane printed; and every row asserts each host called only its own CLIs.
// Part A2, the lane methods laneTab, runLine, laneReading, waitLaneReady and closeTab, one table over both hosts: a title starting
// `lane <host>:` names the case, the call the fake logs or the model it keeps, and the answer asserted.
// Then the clause-3 proofs of the fixtures part B stands on, with the fake alone.
//
// Tests run serially in file order: the fake's model is shared state, and each ported test starts from the model the
// old clause started from, which an earlier test may have set, so a test selected alone by name is not a run of this
// file. A unit call whose answer, against a throw, is the behaviour under test is captured as a value before it is
// asserted on; any other unit call is made directly, so its throw fails the test as an error. Every
// child this file spawns directly runs under a timeout that kills it with SIGKILL; the programs the fake runs in panes
// die once this process is gone (DCTR_FAKE_OWNER). Files go under a temp dir this file makes and removes. Every
// module-scope table, emptied, trips a test. Titles name the case each test's fixture belongs to and that fixture's
// answer (the outcome asserted).

// The suite forces each host itself, so it inherits neither a herdr-core terminal's id nor a TUI pane's variables.
for (const k of Object.keys(process.env)) if (k.startsWith('HERDR_') || k === 'HC_TERMINAL_ID' || k === 'TERM_PROGRAM') delete process.env[k]
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { SIDE_CAP, shq, tabCreateArgs } from './dctr-naming.mjs'

const LIMIT = { timeout: 30000, killSignal: 'SIGKILL' }
const HERE = import.meta.dirname
// The fake's bin goes first on PATH, which a ':' would split so the installed herdr, herdr-app or hc answered instead;
// and clause 1o2 looks for the typed text's cat_x in every argument, which a path holding it would carry innocently.
// Absolute and real, so the bin a hook's own cwd resolves is the one this file made. Checked before anything is made.
const tmpRoot = fs.realpathSync(path.resolve(os.tmpdir()))
if (tmpRoot.includes(':')) throw new Error(`the temp directory ${JSON.stringify(tmpRoot)} holds a ':', which would split the fake's PATH entry and put the installed host CLIs on PATH`)
if (/cat_x/.test(tmpRoot) || /cat_x/.test(HERE)) throw new Error(`the temp directory ${JSON.stringify(tmpRoot)} or the checkout ${JSON.stringify(HERE)} holds cat_x, which clause 1o2 would find in an argument on correct code`)
const tmp = fs.mkdtempSync(path.join(tmpRoot, 'dctr-host-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
// The session files herdr-core's laneReading reads in this process sit under the config dir, which must never be the real one here.
process.env.CLAUDE_CONFIG_DIR = path.join(tmp, 'cfg')
const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
for (const name of ['herdr', 'herdr-app', 'hc']) {
  fs.writeFileSync(path.join(bin, name), `#!/bin/sh\nexec node ${shq(path.join(HERE, 'dctr-host.fake.mjs'))} "$0" "$@"\n`)
  fs.chmodSync(path.join(bin, name), 0o755)
}
// The real python3 behind a wrapper that writes down its arguments, so a clause can say what they carried.
const PY_ARGS = path.join(tmp, 'python-args')
const realPython = spawnSync('sh', ['-c', 'command -v python3'], { encoding: 'utf8', ...LIMIT })
if (realPython.error || realPython.status !== 0) throw new Error(`python3 could not be found: ${realPython.error?.message ?? realPython.stderr}`)
fs.writeFileSync(path.join(bin, 'python3'), `#!/bin/sh\nprintf '%s\\n' "$@" >> ${shq(PY_ARGS)}\nexec ${shq(realPython.stdout.trim())} "$@"\n`, { mode: 0o755 })
// The fake reads its CLI name from the wrapper's own path, "$0".
const STATE = path.join(tmp, 'state.json')
process.env.PATH = `${bin}:${process.env.PATH}`
process.env.DCTR_FAKE_STATE = STATE
// Every program the fake runs in a pane dies once this pid is gone, however this suite ends (dctr-host.fake.mjs).
process.env.DCTR_FAKE_OWNER = String(process.pid)
// A new calls file for every fresh model: a detached `hc rm` from one run logs into that run's file, never the next.
let runs = 0

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Array.isArray(t) ? t : Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }

/** A fresh model: one space S1 whose tab T1 holds the session pane P1 (terminal t1), and a second tab T2 holding P2. */
/** A change to the fake's model made under the fake's own lock (dctr-host.fake.mjs), read and written whole, so a
 *  detached `hc rm` from an earlier test can neither save its model over this one nor lose its write to it. */
const FAKE_LOCK = `${STATE}.lock`
const editModel = (fn) => {
  const until = Date.now() + 15000
  for (;;) {
    try { fs.mkdirSync(FAKE_LOCK); break } catch { /* held */ }
    // A holder dead for 5s is stolen, as the fake's own lock() steals it.
    try { if (Date.now() - fs.statSync(FAKE_LOCK).mtimeMs > 5000) fs.rmSync(FAKE_LOCK, { recursive: true, force: true }) } catch { /* gone */ }
    if (Date.now() > until) throw new Error('the fake host lock was held too long')
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10)
  }
  // Written whole and renamed into place, as the fake writes, so its unlocked readers (hc wait) never see half a file.
  try {
    const m = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : null
    fs.writeFileSync(`${STATE}.edit`, JSON.stringify(fn(m) ?? m)); fs.renameSync(`${STATE}.edit`, STATE)
  } finally { fs.rmdirSync(FAKE_LOCK) }
}
const fresh = (extra = {}) => {
  // Ids never repeat across fresh models: a remover still waiting from an earlier run must not find this run's terminal.
  editModel(() => ({ n: 1000 * (runs + 1), exec: false, splitFocuses: false, focus: { tab: 'T1', pane: 'P1' },
    spaces: [{ id: 'S1', name: 'proj', tabs: [{ id: 'T1', name: '1', panes: [{ pane: 'P1', terminal: 't1' }] }, { id: 'T2', name: 'two', panes: [{ pane: 'P2', terminal: 't2' }] }] }],
    terminals: { t1: 'live', t2: 'live' }, ...extra }))
  process.env.DCTR_FAKE_CALLS = path.join(tmp, `calls-${++runs}`)
  fs.writeFileSync(process.env.DCTR_FAKE_CALLS, '')
}
const model = () => JSON.parse(fs.readFileSync(STATE, 'utf8'))
const calls = () => fs.readFileSync(process.env.DCTR_FAKE_CALLS, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const waitFor = (fn, ms = 8000) => { const until = Date.now() + ms; while (Date.now() < until) { if (fn()) return true; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50) } return fn() }
const panesOf = (m, tab) => m.spaces.flatMap((s) => s.tabs).find((t) => t.id === tab)?.panes ?? []
const allTabs = (m) => m.spaces.flatMap((s) => s.tabs)
const hasPane = (m, p) => allTabs(m).some((t) => t.panes.some((x) => x.pane === p))
const withFail = (fail, fn) => { process.env.DCTR_FAKE_FAIL = JSON.stringify(fail); try { return fn() } finally { delete process.env.DCTR_FAKE_FAIL } }
const throws = (fn) => { try { fn(); return false } catch { return true } }
/** A unit call whose throw is the behaviour under test, as the value 'threw', as the old selftest's tryClose took it. */
const threwOr = (fn) => { try { return fn() } catch { return 'threw' } }
/** A unit call whose answer, against a throw, is the behaviour under test (a read that failed or found nothing, an
 *  absent id, a partial listing, gateAnswer): what it returned, or { threw } with its message. A call whose throw is
 *  not the subject is made directly, as the old selftest made it. */
const v = (fn) => { try { return fn() } catch (e) { return { threw: e.message } } }
/** The fake called directly, no seam: clause 3's witness. */
const direct = (name, args, fail = {}) => spawnSync(path.join(bin, name), args, { encoding: 'utf8', env: { ...process.env, DCTR_FAKE_FAIL: JSON.stringify(fail) }, ...LIMIT })

const { herdrHost, hcHost, gateAnswer, hcArgv, sessionFileOf } = await import('./dctr-host.mjs')
const { restoreFile } = await import('./dctr-state.mjs')
const HOST_ENV = {
  herdr: { TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'S1', HERDR_PANE_ID: 'P1', HERDR_TAB_ID: 'T1' },
  // The measured herdr-core case: a core first started from a TUI pane leaks that pane's HERDR_* into every terminal.
  hc: { TERM_PROGRAM: 'ghostty', HC_TERMINAL_ID: 't1', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w2Z', HERDR_PANE_ID: 'w2Z:p1', HERDR_TAB_ID: 'w2Z:t1' },
}
const HOSTS = { herdr: herdrHost(HOST_ENV.herdr), hc: hcHost(HOST_ENV.hc) }
// Per host, which call a failure is injected into for each read, and the CLI that answers it.
const READ = { herdr: { pane: 'herdr pane get', tabs: 'herdr tab list', tab: 'herdr tab get', layout: 'herdr pane layout' },
  hc: { pane: 'herdr-app ls', tabs: 'herdr-app ls', tab: 'herdr-app ls', layout: 'herdr-app ls' } }
const CLOSE = { herdr: { pane: 'herdr pane close', tab: 'herdr tab close' }, hc: { pane: 'herdr-app do pane.close', tab: 'herdr-app do tab.close' } }
const CREATE = { herdr: { split: 'herdr pane split', tab: 'herdr tab create' }, hc: { split: 'herdr-app do pane.split', tab: 'herdr-app do tab.new' } }

test('HOST_ENV, READ, CLOSE and CREATE each hold a herdr row and an hc row', () => {
  for (const t of [HOST_ENV, READ, CLOSE, CREATE]) assert.deepStrictEqual(rows(t).map(([k]) => k), ['herdr', 'hc'])
  assert.deepStrictEqual(Object.keys(HOSTS), ['herdr', 'hc'])
})

// ------------------------------------------------------------------ part A: the seam, method by method, both hosts
for (const [h, host] of Object.entries(HOSTS)) {
  let me, layout
  test(`clause 2a ${h}: self names pane P1, tab T1 and space S1`, () => {
    fresh()
    me = host.self()
    assert.equal(me?.pane, 'P1')
    assert.equal(me?.tab, 'T1')
    assert.equal(me?.space, 'S1')
  })
  if (h === 'hc') {
    test('clause 1a hc: a terminal ls does not list (t99, leaked HERDR_PANE_ID P2) and a failed ls are each a null self', () => {
      // The leaked TUI variables must not be read: the pane comes from herdr-app ls, by HC_TERMINAL_ID.
      // The leaked HERDR_PANE_ID names a pane ls DOES list, so a self that read it would find one.
      const lost = v(() => hcHost({ ...HOST_ENV.hc, HC_TERMINAL_ID: 't99', HERDR_PANE_ID: 'P2' }).self())
      const failed = withFail({ 'herdr-app ls': 'transport' }, () => v(() => host.self()))
      assert.equal(lost, null)
      assert.equal(failed, null)
    })
    test('clause 3a1 hc: the fixture lists pane P2 and lists no terminal t99, read from the fake with no seam', () => {
      const listed = JSON.parse(direct('herdr-app', ['ls']).stdout).spaces.flatMap((sp) => sp.tabs).flatMap((t) => t.terminals)
      assert.ok(listed.some((x) => x.pane === 'P2'))
      assert.ok(!listed.some((x) => x.terminal === 't99'))
    })
  }
  test(`clause 2b ${h}: layout lists the session tab's panes as [P1], by pane_id`, () => {
    layout = host.layout(me)
    assert.deepStrictEqual(layout?.map((p) => p.pane_id), ['P1'])
  })
  test(`clause 1b ${h}: a layout read that failed and one answered empty are each null`, () => {
    const blind = withFail({ [READ[h].layout]: 'transport' }, () => v(() => host.layout(me)))
    const empty = withFail({ [READ[h].layout]: 'empty' }, () => v(() => host.layout(me)))
    assert.equal(blind, null)
    assert.equal(empty, null)
  })

  let gone
  test(`clause 2c ${h}: paneInfo of the focused pane P1 exists and is focused, of P2 exists and is not focused`, () => {
    fresh({ focus: { tab: 'T1', pane: 'P1' } })
    const info = host.paneInfo('P1'), other = host.paneInfo('P2')
    gone = v(() => host.paneInfo('P404'))
    assert.equal(info.exists, true)
    assert.equal(info.focused, true)
    assert.equal(other.exists, true)
    assert.equal(other.focused, false)
  })
  test(`clause 1c ${h}: paneInfo of P404, which the host does not have, is { exists: false } with no focused key`, () => {
    assert.equal(gone.exists, false)
    assert.ok(!('focused' in gone))
  })
  if (h === 'hc') {
    // A parked pane is in no listing and its program still runs.
    const park = (extra = {}) => { fresh(extra); const x = host.splitRight('P1', '/', 'true', 'l'); const p = direct('herdr-app', ['do', 'terminal.park', '--terminal', x.terminal]); return { ...x, parked: p.status } }
    const look = (x, terminal = x.terminal) => threwOr(() => host.paneInfo(x.paneId, terminal))
    test('clause 2c5/1c5 hc: paneInfo of a parked pane with its live terminal exists and is parked; with no terminal, a not-found terminal or a finished one it is gone; a failed, empty or starting hc get throws; the live, unrecorded and unknown-terminal lookups ask hc get twice; listed P2 with t2 exists, unparked, asking hc nothing', () => {
      const a = park(), live = look(a), none = threwOr(() => host.paneInfo(a.paneId)), lost = look(a, 't404')
      const gets = calls().filter((c) => c.bin === 'hc' && c.args[0] === 'get').length
      const failed = withFail({ 'hc get': 'transport' }, () => look(a)), empty = withFail({ 'hc get': 'empty' }, () => look(a))
      const odd = look(park({ hcGet: { state: 'starting' } }))
      const done = (() => { const x = park(); editModel((m) => { m.terminals[x.terminal] = 'finished' }); return look(x) })()
      fresh(); const there = host.paneInfo('P2', 't2'), asked = calls().some((c) => c.bin === 'hc')
      assert.equal(live.exists, true)
      assert.equal(live.parked, true)
      assert.equal(lost.exists, false)
      assert.equal(done.exists, false)
      assert.equal(none.exists, false)
      for (const x of [failed, empty, odd]) assert.equal(x, 'threw')
      assert.equal(gets, 2)
      assert.equal(there.exists, true)
      assert.ok(!there.parked)
      assert.ok(!asked)
    })
    test('clause 3c5 hc: terminal.park exits 0, leaves the pane in no listing and its terminal live, read from the fake with no seam', () => {
      const b = park()
      assert.equal(b.parked, 0)
      assert.ok(!hasPane(model(), b.paneId))
      assert.equal(JSON.parse(direct('hc', ['get', b.terminal]).stdout).state, 'live')
      fresh({ focus: { tab: 'T1', pane: 'P1' } })
    })
  }
  test(`clause 1c2 ${h}: paneInfo of P1 throws on a failed lookup and is not { exists: false } on an empty one`, () => {
    assert.ok(withFail({ [READ[h].pane]: 'transport' }, () => throws(() => host.paneInfo('P1'))))
    assert.ok(withFail({ [READ[h].pane]: 'empty' }, () => { const r = threwOr(() => host.paneInfo('P1')); return r === 'threw' || r.exists !== false }))
  })

  test(`clause 2d ${h}: tabs lists T1 focused, T2 not focused and labelled two`, () => {
    const tabs = host.tabs()
    assert.equal(tabs.find?.((t) => t.tab_id === 'T1')?.focused, true)
    assert.equal(tabs.find?.((t) => t.tab_id === 'T2')?.focused, false)
    assert.equal(tabs.find?.((t) => t.tab_id === 'T2')?.label, 'two')
  })
  test(`clause 1d ${h}: tabs throws on a failed list and on an empty reply`, () => {
    assert.ok(withFail({ [READ[h].tabs]: 'transport' }, () => throws(() => host.tabs())))
    assert.ok(withFail({ [READ[h].tabs]: 'empty' }, () => throws(() => host.tabs())))
  })
  if (h === 'hc') {
    // A status that names no focus is an unknown focus, never "not focused": that is the one a blind close destroys.
    test('clause 1c3 hc: a status reply of {} leaves paneInfo of P1 existing with focus undefined, and every tab\'s focus undefined', () => {
      const blindPane = withFail({ 'herdr-app status': 'empty' }, () => v(() => host.paneInfo('P1')))
      const blindTabs = withFail({ 'herdr-app status': 'empty' }, () => v(() => host.tabs()))
      assert.equal(blindPane.exists, true)
      assert.equal(blindPane.focused, undefined)
      assert.ok(Array.isArray(blindTabs))
      for (const t of blindTabs) assert.equal(t.focused, undefined)
    })
    test('clause 3c3 hc: the empty status fixture answers {} on exit 0, read from the fake with no seam', () => {
      const st = direct('herdr-app', ['status'], { 'herdr-app status': 'empty' })
      assert.equal(st.status, 0)
      assert.equal(st.stdout.trim(), '{}')
    })
    // B2: an empty string names no pane or tab either. Read as an id, it made every listed pane and tab unfocused.
    test('clause 1c4 hc: a status reply naming the focus as empty strings leaves paneInfo of P1 existing with focus undefined, and every tab\'s focus undefined', () => {
      const blankPane = withFail({ 'herdr-app status': 'blank' }, () => v(() => host.paneInfo('P1')))
      const blankTabs = withFail({ 'herdr-app status': 'blank' }, () => v(() => host.tabs()))
      assert.equal(blankPane.exists, true)
      assert.equal(blankPane.focused, undefined)
      assert.ok(Array.isArray(blankTabs))
      for (const t of blankTabs) assert.equal(t.focused, undefined)
    })
    test('clause 3c4 hc: the blank status fixture names its focused pane and tab as empty strings on exit 0, read from the fake with no seam', () => {
      const sb = direct('herdr-app', ['status'], { 'herdr-app status': 'blank' })
      assert.equal(sb.status, 0)
      assert.equal(JSON.parse(sb.stdout).focused_pane, '')
      assert.equal(JSON.parse(sb.stdout).tab, '')
    })
  }
  test(`clause 2e/1e ${h}: tabInfo of T2 exists, of T404 does not, and throws on a failed lookup`, () => {
    assert.equal(host.tabInfo('T2').exists, true)
    assert.equal(v(() => host.tabInfo('T404')).exists, false)
    assert.ok(withFail({ [READ[h].tab]: 'transport' }, () => throws(() => host.tabInfo('T2'))))
  })

  // Creation: the right split founds the column, down stacks under its target, a tab is not focused.
  let m, r, d, t, tab
  test(`clause 2f ${h}: splitRight then splitDown add two panes after P1 in T1, newTab adds tab lbl in S1 holding its pane, and focus stays on P1`, () => {
    fresh()
    r = host.splitRight('P1', '/w d', 'echo hi', 'lbl')
    d = host.splitDown(r.paneId, '/w d', 'echo hi', 'lbl')
    t = host.newTab(me, '/w d', 'echo hi', 'lbl')
    m = model()
    tab = allTabs(m).find((x) => x.id === t.tabId)
    assert.deepStrictEqual(panesOf(m, 'T1').map((x) => [x.pane, x.split ?? null]), [['P1', null], [r.paneId, 'right'], [d.paneId, 'down']])
    assert.ok(m.spaces[0].tabs.some((x) => x.id === t.tabId))
    assert.equal(tab?.name, 'lbl')
    assert.equal(tab?.panes[0]?.pane, t.paneId)
    assert.equal(m.focus.pane, 'P1')
    // Each creation's return whole: herdr-core's carries its terminal and the line it launched, the TUI's no terminal.
    const pane = (id) => allTabs(m).flatMap((x) => x.panes).find((x) => x.pane === id)
    if (h === 'hc') {
      const recorder = hcArgv('/w d', 'echo hi')[2]
      assert.deepStrictEqual(r, { paneId: r.paneId, terminal: pane(r.paneId)?.terminal, recorder })
      assert.deepStrictEqual(d, { paneId: d.paneId, terminal: pane(d.paneId)?.terminal, recorder })
      assert.deepStrictEqual(t, { tabId: tab?.id, paneId: tab?.panes[0]?.pane, terminal: tab?.panes[0]?.terminal, recorder })
      for (const x of [r, d, t]) assert.equal(typeof x.terminal, 'string')
    } else {
      assert.deepStrictEqual(r, { paneId: r.paneId, terminal: null })
      assert.deepStrictEqual(d, { paneId: d.paneId, terminal: null })
      assert.deepStrictEqual(t, { tabId: tab?.id, paneId: tab?.panes[0]?.pane, terminal: null })
    }
  })
  if (h === 'hc') {
    test('clause 2f hc: the split pane and the tab are created with hcArgv(\'/w d\', \'echo hi\'), hcArgv(\'/\', \'pwd\') prints / under sh, and the tab is made with --focus false', () => {
      const argvs = [panesOf(m, 'T1')[1]?.argv, tab?.panes[0]?.argv]
      for (const a of argvs) assert.deepStrictEqual(a, hcArgv('/w d', 'echo hi'))
      assert.equal(spawnSync('sh', hcArgv('/', 'pwd').slice(1), { encoding: 'utf8', env: { ...process.env, SHELL: '/bin/sh' }, ...LIMIT }).stdout.split('\n')[0], '/')
      assert.equal(tab?.focusArg, 'false')
    })
    test('clause 1f hc: a split that takes the window\'s focus hands it back to P1, and the new pane is not P1', () => {
      fresh({ splitFocuses: true })
      const stolen = host.splitRight('P1', '/', 'true', 'lbl')
      assert.equal(model().focus.pane, 'P1')
      assert.notEqual(stolen.paneId, 'P1')
    })
  } else {
    test('clause 2f herdr: the three creations are sent with --no-focus, --cwd and a HISTFILE=, and only the right split with --ratio', () => {
      const cs = calls().filter((c) => c.args[1] === 'split' || c.args[1] === 'create')
      assert.equal(cs.length, 3)
      for (const c of cs) {
        assert.ok(c.args.includes('--no-focus'))
        assert.ok(c.args.includes('--cwd'))
        assert.ok(c.args.some((a) => a.startsWith('HISTFILE=')))
      }
      assert.ok(cs[0].args.includes('--ratio'))
      assert.ok(!cs[1].args.includes('--ratio'))
    })
  }

  // Close: closed, gone, or a throw for anything else; on herdr-core the finished terminal is removed.
  // Each close is a value even when it throws, so a mutation that breaks one fails an assertion instead of the suite.
  const tryClose = (f) => { try { return f() } catch { return 'threw' } }
  test(`clause 2g/1g ${h}: closePane of P2 is closed, again gone, a failed close of P1 throws, and P1 stays while P2 is gone`, () => {
    fresh()
    const closed = tryClose(() => host.closePane('P2'))
    const again = tryClose(() => host.closePane('P2'))
    const failedClose = withFail({ [CLOSE[h].pane]: 'transport' }, () => threwOr(() => host.closePane('P1')))
    assert.equal(closed, 'closed')
    assert.equal(again, 'gone')
    assert.equal(failedClose, 'threw')
    assert.ok(hasPane(model(), 'P1'))
    assert.ok(!hasPane(model(), 'P2'))
    // The close's detached hc rm of t2 lands before the next test's fresh model, so clause 2i sees only closeTab's.
    if (h === 'hc') assert.ok(waitFor(() => model().terminals?.t2 === 'removed'), 't2 removed before the next test')
  })
  test(`clause 2h/1h ${h}: closeTab of T2 is closed, again gone, and a failed close of T1 throws`, () => {
    fresh()
    const tclosed = tryClose(() => host.closeTab('T2')), tagain = tryClose(() => host.closeTab('T2'))
    const tfailed = withFail({ [CLOSE[h].tab]: 'transport' }, () => threwOr(() => host.closeTab('T1')))
    assert.equal(tclosed, 'closed')
    assert.equal(tagain, 'gone')
    assert.equal(tfailed, 'threw')
  })
  if (h === 'hc') {
    test('clause 2i hc: closing tab T2 leaves its terminal t2 removed in hc, by a detached child', () => {
      assert.ok(waitFor(() => model().terminals?.t2 === 'removed'))
    })
    // RT3: only the measured {"ok":true} is a close. An empty reply closed nothing anyone saw, and must not drop a record.
    test('clause 1g2 hc: a pane close and a tab close answered {} each throw', () => {
      fresh()
      const emptyPane = withFail({ 'herdr-app do pane.close': 'empty' }, () => threwOr(() => host.closePane('P2')))
      const emptyTab = withFail({ 'herdr-app do tab.close': 'empty' }, () => threwOr(() => host.closeTab('T2')))
      assert.equal(emptyPane, 'threw')
      assert.equal(emptyTab, 'threw')
    })
    test('clause 3g2 hc: the empty close fixture answers {} on exit 0 and P2 stays in the model, read from the fake with no seam', () => {
      const ek = direct('herdr-app', ['do', 'pane.close', '--pane', 'P2'], { 'herdr-app do pane.close': 'empty' })
      assert.equal(ek.status, 0)
      assert.equal(ek.stdout.trim(), '{}')
      assert.ok(hasPane(model(), 'P2'))
    })
    // RT2: a listing with an incomplete entry is partial, and an id absent from it is unknown, never gone.
    test('clause 1l hc: with a terminal listed with no pane, layout is null, paneInfo of P404 throws and of P2 exists; with a tab with no id, layout is null and paneInfo of P404, tabInfo of T404 and tabs each throw', () => {
      fresh({ lsJunk: [{ tab: 'T1' }] })
      const pl = v(() => host.layout({ pane: 'P1', tab: 'T1' }))
      const pAbsent = threwOr(() => host.paneInfo('P404'))
      const pPresent = v(() => host.paneInfo('P2'))
      fresh({ lsJunk: [{ tab: null }] })
      const plTab = v(() => host.layout({ pane: 'P1', tab: 'T1' }))
      const pAbsentTab = threwOr(() => host.paneInfo('P404'))
      const tAbsent = threwOr(() => host.tabInfo('T404'))
      const tList = threwOr(() => host.tabs())
      assert.equal(pl, null)
      assert.equal(plTab, null)
      assert.equal(pAbsent, 'threw')
      assert.equal(pAbsentTab, 'threw')
      assert.equal(pPresent.exists, true)
      assert.equal(tAbsent, 'threw')
      assert.equal(tList, 'threw')
    })
    test('clause 3l hc: that listing carries a terminal with no pane key and a tab with no id key, read from the fake with no seam', () => {
      fresh({ lsJunk: [{ tab: 'T1' }, { tab: null }] })
      const junkLs = JSON.parse(direct('herdr-app', ['ls']).stdout)
      assert.ok(junkLs.spaces[0].tabs[0].terminals.some((x) => !('pane' in x)))
      assert.ok(junkLs.spaces[0].tabs.some((t) => !('id' in t)))
    })
    // RT5: the fake holds the terminal lifecycle the clauses read. rm refuses a live terminal and takes a finished one.
    // A terminal of its own: a remover still waiting from an earlier clause may name t2, and would race this one.
    test('clause 3i hc: hc rm of a live terminal exits non-zero, a pane close leaves its terminal finished, and rm then exits 0 and leaves it removed, read from the fake with no seam', () => {
      fresh()
      const own = JSON.parse(direct('herdr-app', ['do', 'pane.split', '--pane', 'P1', '--direction', 'down', '--argv', '["true"]']).stdout)
      const rmLive = direct('hc', ['rm', own.terminal]).status
      direct('herdr-app', ['do', 'pane.close', '--pane', own.pane])
      const afterClose = model().terminals[own.terminal]
      const rmDone = direct('hc', ['rm', own.terminal]).status
      assert.notEqual(rmLive, 0)
      assert.equal(afterClose, 'finished')
      assert.equal(rmDone, 0)
      assert.equal(model().terminals[own.terminal], 'removed')
    })
  }

  // Issue #111, phase B: the three calls the pane launcher makes into a session's terminal.
  {
    const tried = (f) => { try { return f() } catch (e) { return { threw: e.message, nothingTyped: Boolean(e.nothingTyped) } } }
    const READ_REC = { herdr: 'herdr pane process-info', hc: 'hc get' }, TYPE = { herdr: 'herdr pane send-text', hc: 'hc attach' }, ENTER = { herdr: 'herdr pane send-keys', hc: 'hc attach' }
    const typedOf = (t) => { try { return fs.readFileSync(`${STATE}.${t}.typed`, 'utf8') } catch { return null } }
    const text = 'echo "$HOME" | cat_x:(~+) &* \u00e9'
    // The transcript the caller settled on, and its size then.
    const SEEN = { tee: path.join(tmp, 'seen.log'), size: 7 }
    let s
    test(`READ_REC, TYPE and ENTER ${h} each hold a herdr row and an hc row`, () => {
      for (const x of [READ_REC, TYPE, ENTER]) assert.deepStrictEqual(rows(x).map(([k]) => k), ['herdr', 'hc'])
    })
    test(`clause 2m/1m ${h}: recorderAlive of a split whose foreground program is the recorder is true, false once a shell is in the foreground, and throws on a failed and on an empty lookup`, () => {
      fs.writeFileSync(SEEN.tee, 'banner\n'); process.env.DCTR_FAKE_TEE = SEEN.tee
      fresh()
      s = host.splitRight('P1', '/w d', 'script x', 'lbl')
      const alive = tried(() => host.recorderAlive(s.paneId, s.terminal, s.recorder))
      const readFail = withFail({ [READ_REC[h]]: 'transport' }, () => tried(() => host.recorderAlive(s.paneId, s.terminal, s.recorder)))
      const readEmpty = withFail({ [READ_REC[h]]: 'empty' }, () => tried(() => host.recorderAlive(s.paneId, s.terminal, s.recorder)))
      { editModel((m) => { m.recorderGone = true }) }
      const shell = tried(() => host.recorderAlive(s.paneId, s.terminal, s.recorder))
      assert.equal(alive, true)
      assert.equal(shell, false)
      assert.ok(readFail?.threw)
      assert.ok(readEmpty?.threw)
    })
    test(`clause 1o ${h}: a typeText and a pressEnter whose call failed each throw, ${h === 'hc' ? 'saying nothing was typed or sent (the attach never happened)' : 'neither saying nothing was typed or sent'}`, () => {
      const typeFail = withFail({ [TYPE[h]]: 'transport' }, () => tried(() => host.typeText(s.paneId, s.terminal, text, SEEN)))
      const enterFail = withFail({ [ENTER[h]]: 'transport' }, () => tried(() => host.pressEnter(s.paneId, s.terminal, SEEN)))
      assert.ok(typeFail?.threw)
      assert.equal(typeFail.nothingTyped, h === 'hc')
      assert.ok(enterFail?.threw)
      assert.equal(enterFail.nothingTyped, h === 'hc')
    })
    let s2, typed, sent, gotText, entered, afterCalls
    const typeThenEnter = () => {
      fresh()
      s2 = host.splitRight('P1', '/w d', 'script x', 'lbl')
      typed = tried(() => host.typeText(s2.paneId, s2.terminal, text, SEEN))
      sent = calls()
      gotText = typedOf(s2.terminal)
      entered = tried(() => host.pressEnter(s2.paneId, s2.terminal, SEEN))
      afterCalls = calls().slice(sent.length)
    }
    if (h === 'herdr') {
      test('clause 2o herdr: typeText sends exactly [pane send-text, P, text], pressEnter exactly [pane send-keys, P, enter], and cannotType is null', () => {
        typeThenEnter()
        assert.equal(typed, undefined)
        assert.equal(entered, undefined)
        assert.equal(JSON.stringify(sent.slice(1)), JSON.stringify([{ bin: 'herdr', args: ['pane', 'send-text', s2.paneId, text] }]))
        assert.equal(JSON.stringify(afterCalls), JSON.stringify([{ bin: 'herdr', args: ['pane', 'send-keys', s2.paneId, 'enter'] }]))
        assert.equal(host.cannotType(), null)
      })
    } else {
      test('clause 2o hc: typeText returns, the terminal reads exactly the text, nothing arrived early, the attach was 132x43; pressEnter returns, adds exactly one CR, through exactly hc get then hc attach; cannotType is null', () => {
        typeThenEnter()
        const own = (name) => { try { return fs.readFileSync(`${STATE}.${s2.terminal}.${name}`, 'utf8') } catch { return null } }
        assert.equal(typed, undefined)
        assert.equal(gotText, text)
        assert.equal(own('early'), null)
        assert.equal(own('size'), '132x43')
        assert.equal(entered, undefined)
        assert.equal(typedOf(s2.terminal), `${text}\r`)
        assert.equal(JSON.stringify(afterCalls), JSON.stringify([{ bin: 'hc', args: ['get', s2.terminal] }, { bin: 'hc', args: ['attach', s2.terminal] }]))
        assert.equal(host.cannotType(), null)
      })
      test('clause 1o2 hc: no hc call\'s argument carries the text, an attach was made, and python3\'s arguments name dctr-attach.py and not the text', () => {
        assert.ok(!sent.some((c) => c.args.some((a) => a.includes('cat_x'))))
        assert.ok(sent.some((c) => c.args[0] === 'attach'))
        assert.ok(fs.readFileSync(PY_ARGS, 'utf8').includes('dctr-attach.py'))
        assert.ok(!fs.readFileSync(PY_ARGS, 'utf8').includes('cat_x'))
      })
      const fault = (f, extra = {}, write = (x) => host.typeText(x.paneId, x.terminal, text, SEEN)) => {
        fresh(extra)
        const x = host.splitRight('P1', '/', 'script x', 'lbl')
        const r = withFail(f ? { 'hc attach': f } : {}, () => tried(() => write(x)))
        const pid = (() => { try { return Number(fs.readFileSync(`${STATE}.${x.terminal}.pid`, 'utf8')) } catch { return null } })()
        const running = (() => { if (!pid) return false; try { process.kill(pid, 0); return true } catch { return false } })()
        return { r, pid, running, typed: typedOf(x.terminal), attaches: calls().filter((c) => c.args[0] === 'attach').length }
      }
      let died, stuck, hung, changed
      test('clause 1o3 hc: an attach that died after reading the text, and one that would not detach, each throw without nothingTyped, are attached once, and the stuck attach is killed', () => {
        died = fault('after'); stuck = fault('nodetach'); hung = fault('hang')
        assert.ok(died.r?.threw)
        assert.ok(!died.r.nothingTyped)
        assert.equal(died.typed, text)
        assert.equal(died.attaches, 1)
        assert.ok(stuck.r?.threw)
        assert.ok(!stuck.r.nothingTyped)
        assert.equal(stuck.attaches, 1)
        assert.ok(stuck.pid)
        assert.ok(!stuck.running)
      })
      test('clause 1o4 hc: an attach that never reports itself attached throws nothingTyped true, types nothing, is killed and attached once', () => {
        assert.equal(hung.r?.nothingTyped, true)
        assert.equal(hung.typed, null)
        assert.ok(hung.pid)
        assert.ok(!hung.running)
        assert.equal(hung.attaches, 1)
      })
      test('clause 2o8 hc: the fake attach leaves the 7-byte transcript at 7 bytes and the died attach typed the text (the fake\'s contract, not the real hc\'s)', () => {
        assert.equal(fs.statSync(SEEN.tee).size, 7)
        assert.equal(died.typed, text)
      })
      // What the transcript does while the attach is under way. Each fault's own effect is read back, with no seam.
      test('clause 1o8 hc: a transcript that grew, shrank or vanished while attaching throws nothingTyped, saying while attaching and `read`, types nothing, attaches once and leaves no attach running', () => {
        changed = ['output', 'shrink', 'vanish'].map((f) => {
          const r = fault(f), now = (() => { try { return fs.statSync(SEEN.tee).size } catch { return null } })()
          fs.writeFileSync(SEEN.tee, 'banner\n')
          return { ...r, now }
        })
        for (const x of changed) {
          assert.ok(x.r?.nothingTyped)
          assert.match(x.r.threw, /while attaching/)
          assert.match(x.r.threw, /`read`/)
          assert.equal(x.typed, null)
          assert.equal(x.attaches, 1)
          assert.ok(!x.running)
        }
      })
      test('clause 3o8 hc: those faults left the transcript at 19 bytes, 0 bytes and gone, read without the seam\'s answer', () => {
        assert.deepStrictEqual(changed.map((x) => x.now), [19, 0, null])
      })
      // The same, for Enter.
      let eChanged
      test('clause 1o10 hc: an Enter whose attach died after reading it, or would not detach, throws without nothingTyped, is attached once, the stuck one left not running; a size of 0 cols throws nothingTyped with no attach', () => {
        const enter = (x) => host.pressEnter(x.paneId, x.terminal, SEEN)
        const eDied = fault('after', {}, enter), eStuck = fault('nodetach', {}, enter), eSize = fault(null, { hcGet: { cols: 0 } }, enter)
        eChanged = ['output', 'shrink', 'vanish'].map((f) => { const r = fault(f, {}, enter); fs.writeFileSync(SEEN.tee, 'banner\n'); return r })
        assert.ok(eDied.r?.threw)
        assert.ok(!eDied.r.nothingTyped)
        assert.equal(eDied.typed, '\r')
        assert.equal(eDied.attaches, 1)
        assert.ok(eStuck.r?.threw)
        assert.ok(!eStuck.r.nothingTyped)
        assert.equal(eStuck.attaches, 1)
        assert.ok(!eStuck.running)
        assert.ok(eSize.r?.nothingTyped)
        assert.equal(eSize.attaches, 0)
      })
      test('clause 1o11 hc: an Enter into a transcript that grew, shrank or vanished throws nothingTyped saying `read` and then `enter` again, sends nothing, attaches once, leaves none running; the typing faults said then `type` again', () => {
        for (const x of eChanged) {
          assert.ok(x.r?.nothingTyped)
          assert.match(x.r.threw, /`read`/)
          assert.match(x.r.threw, /then `enter` again/)
          assert.equal(x.typed, null)
          assert.equal(x.attaches, 1)
          assert.ok(!x.running)
        }
        for (const x of changed) assert.match(x.r.threw, /then `type` again/)
      })
      // An attach that keeps writing and will not leave: what it has drawn stays unread at the kill.
      const floodBin = path.join(tmp, 'floodbin')
      test('clause 1o9 hc: dctr-attach.py over an hc that floods and will not leave exits 4 within 20 s and hung the stand-in up', () => {
        fs.mkdirSync(floodBin)
        fs.writeFileSync(path.join(floodBin, 'hc'), `#!/bin/sh\ntrap ${shq(`echo hup > ${shq(path.join(floodBin, 'hup'))}; exit 1`)} HUP\ntrap '' QUIT\nprintf '\\033[?1004h'\nwhile :; do echo flood flood flood flood flood flood; done\n`, { mode: 0o755 })
        const t1 = Date.now()
        const flood = spawnSync('python3', ['-I', path.join(HERE, 'dctr-attach.py'), 't', '80', '24', SEEN.tee, '7'], { input: 'x', encoding: 'utf8', timeout: 25000, killSignal: 'SIGKILL', env: { ...process.env, PATH: `${floodBin}:${process.env.PATH}` } })
        const ms = Date.now() - t1
        assert.equal(flood.status, 4)
        assert.ok(ms < 20000, `${ms} ms`)
        assert.ok(fs.existsSync(path.join(floodBin, 'hup')))
      })
      test('clause 3o9 hc: the flood stand-in announces ESC[?1004h, writes over 10000 bytes and is still running at 1 s, run with no helper', () => {
        const floods = spawnSync(path.join(floodBin, 'hc'), [], { encoding: 'utf8', timeout: 1000, killSignal: 'SIGKILL', maxBuffer: 1e9 })
        assert.equal(floods.error?.code, 'ETIMEDOUT')
        assert.ok(floods.stdout.startsWith('\x1b[?1004h'))
        assert.ok(floods.stdout.length > 10000)
      })
      test('clause 1o5 hc: hc get sizes of 0 cols, null rows, \'132\' cols and 43.5 rows, and a failed hc get, each throw nothingTyped with no attach', () => {
        const sizes = [{ cols: 0 }, { rows: null }, { cols: '132' }, { rows: 43.5 }].map((hcGet) => fault(null, { hcGet }))
        const noSize = withFail({ 'hc get': 'transport' }, () => tried(() => host.typeText('P1', 't1', text, SEEN)))
        for (const x of sizes) {
          assert.ok(x.r?.nothingTyped)
          assert.equal(x.attaches, 0)
        }
        assert.equal(noSize?.nothingTyped, true)
      })
      test('clause 1o6 hc: 1000 bytes are typed whole; 1001 ASCII bytes and 501 é each throw nothingTyped naming 1000 bytes and shorter pieces, with no host call', () => {
        fresh()
        const at = (n, ch = 'a') => tried(() => host.typeText('P2', 't2', ch.repeat(n), SEEN))
        const ok1000 = at(1000), typed1000 = typedOf('t2')?.length
        const before = calls().length
        const no1001 = at(1001), bytes = at(501, '\u00e9')
        assert.equal(ok1000, undefined)
        assert.equal(typed1000, 1000)
        for (const x of [no1001, bytes]) {
          assert.ok(x?.nothingTyped)
          assert.match(x.threw, /1000 bytes/)
          assert.match(x.threw, /shorter pieces/)
        }
        assert.equal(calls().length, before)
      })
      // A PATH with the fake's CLIs and no python3 of any kind.
      const bare = path.join(tmp, 'bare')
      test('clause 1o7 hc: with no python3 on PATH, cannotType names python3, and typeText and pressEnter throw nothingTyped naming python3 with no host call', () => {
        fs.mkdirSync(bare, { recursive: true })
        for (const [n, f] of [['node', process.execPath], ['sh', '/bin/sh'], ...['herdr-app', 'hc'].map((x) => [x, path.join(bin, x)])]) if (!fs.existsSync(path.join(bare, n))) fs.symlinkSync(f, path.join(bare, n))
        const oldPath = process.env.PATH
        process.env.PATH = bare
        const no = calls().length
        let why, refusal, noEnter
        try { why = host.cannotType(); refusal = tried(() => host.typeText('P2', 't2', 'x', SEEN)); noEnter = tried(() => host.pressEnter('P2', 't2', SEEN)) } finally { process.env.PATH = oldPath }
        assert.match(typeof why === 'string' ? why : '', /python3/)
        assert.ok(refusal?.nothingTyped)
        assert.match(refusal.threw, /python3/)
        assert.ok(noEnter?.nothingTyped)
        assert.match(noEnter.threw, /python3/)
        assert.equal(calls().length, no)
      })
      test('clause 3o7 hc: python3 -V on that PATH fails to spawn with ENOENT, run with no seam', () => {
        assert.equal(spawnSync('python3', ['-V'], { env: { ...process.env, PATH: bare }, ...LIMIT }).error?.code, 'ENOENT')
      })
      // A python3 that runs but cannot import what an attach needs (fcntl, pty or termios), as on a host without a pty.
      const noPty = path.join(tmp, 'nopty')
      fs.mkdirSync(noPty, { recursive: true })
      fs.writeFileSync(path.join(noPty, 'python3'), `#!/bin/sh\ncase "$*" in *fcntl*|*pty*|*termios*) echo 'ModuleNotFoundError' >&2; exit 1;; esac\nexec ${shq(realPython.stdout.trim())} "$@"\n`, { mode: 0o755 })
      test('clause 1o12 hc: with a python3 that cannot import fcntl, pty or termios first on PATH, cannotType names python3', () => {
        const oldPath = process.env.PATH
        process.env.PATH = `${noPty}:${oldPath}`
        let why
        try { why = host.cannotType() } finally { process.env.PATH = oldPath }
        assert.match(typeof why === 'string' ? why : '', /python3/)
      })
      test('clause 3o12 hc: that python3 exits 1 on import fcntl, on import pty and on import termios, and 0 on import sys, run with no seam', () => {
        const run = (mod) => spawnSync('python3', ['-I', '-c', `import ${mod}`], { env: { ...process.env, PATH: `${noPty}:${process.env.PATH}` }, ...LIMIT }).status
        assert.deepStrictEqual(['fcntl', 'pty', 'termios', 'sys'].map(run), [1, 1, 1, 0])
      })
      let endedGet
      test('clause 1m2 hc: recorderAlive of a finished terminal, of a terminal hc does not know and of one running another command is false; of a reply naming no foreground program it throws', () => {
        // A terminal of its own: a remover still waiting from an earlier clause may name t1, and would remove it once finished.
        fresh()
        const over = host.splitRight('P1', '/', 'script x', 'lbl')
        { editModel((m) => { m.terminals[over.terminal] = 'finished' }) }
        const ended = tried(() => host.recorderAlive(over.paneId, over.terminal, over.recorder)); endedGet = JSON.parse(direct('hc', ['get', over.terminal]).stdout)
        fresh()
        const goneT = tried(() => host.recorderAlive('P1', 't99', 'x'))
        fresh({ hcGet: { foreground: {} } })
        const noArgv = tried(() => host.recorderAlive('P1', 't1', 'x'))
        fresh({ hcGet: { foreground: { argv: ['sh', '-c', 'script y'] } } })
        const other = tried(() => host.recorderAlive('P1', 't1', 'script x'))
        assert.equal(ended, false)
        assert.equal(goneT, false)
        assert.equal(other, false)
        assert.ok(noArgv?.threw)
      })
      test('clause 3m hc: the fake answers a finished terminal with no foreground, live t1 with 132 cols and a foreground argv, t99 with exit 3, and an attach with no terminal on stdin with exit 1, read with no seam', () => {
        fresh()
        const g = direct('hc', ['get', 't1'])
        assert.equal(endedGet.state, 'finished')
        assert.ok(!('foreground' in endedGet))
        assert.equal(JSON.parse(g.stdout).cols, 132)
        assert.ok(Array.isArray(JSON.parse(g.stdout).foreground.argv))
        assert.equal(direct('hc', ['get', 't99']).status, 3)
        assert.equal(direct('hc', ['attach', 't1']).status, 1)
      })
    }
  }

  // gateAnswer: found, not_found, failed, and another host's gate is never judged.
  test(`clause 2j/1j ${h}: gateAnswer of pane P2 is found, of P404 not_found, of tab T404 with pane P2 not_found, of P2 under a failed lookup failed, and of the other host's gate failed`, () => {
    fresh()
    const ans = (g, fail = {}) => withFail(fail, () => v(() => gateAnswer(host, g)))
    const tag = h === 'hc' ? { host: 'herdr-core' } : {}
    const foreign = h === 'hc' ? {} : { host: 'herdr-core' }
    assert.equal(ans({ paneId: 'P2', ...tag }), 'found')
    assert.equal(ans({ paneId: 'P404', ...tag }), 'not_found')
    assert.equal(ans({ tabId: 'T404', paneId: 'P2', ...tag }), 'not_found')
    assert.equal(ans({ paneId: 'P2', ...tag }, { [READ[h].pane]: 'transport' }), 'failed')
    assert.equal(ans({ paneId: 'P404', ...foreign }), 'failed')
  })
}

// ------------------------------------------------------------------ part A2: the lane methods (S1), one table, both hosts
// Per host: the CLI call laneTab makes and the one runLine makes, as the fake logs them (bin and argv), and the
// laneReading fault key.
const LANE = {
  herdr: { tab: (space, label, cwd) => ({ bin: 'herdr', args: tabCreateArgs(space, label, cwd) }), run: (id, line) => ({ bin: 'herdr', args: ['pane', 'run', id, line] }), read: 'herdr pane get', create: 'herdr tab create' },
  hc: { tab: (space, label, cwd, launch) => ({ bin: 'herdr-app', args: ['do', 'tab.new', '--space', space, '--name', label, '--folder', cwd, '--argv', JSON.stringify(hcArgv(cwd, launch)), '--focus', 'false'] }), run: (id, line) => ({ bin: 'hc', args: ['send', id, line] }), read: 'hc get', create: 'herdr-app do tab.new' },
}
test('LANE holds a herdr row and an hc row', () => assert.deepStrictEqual(rows(LANE).map(([k]) => k), ['herdr', 'hc']))
for (const [h, host] of Object.entries(HOSTS)) {
  const L = LANE[h]
  let made
  test(`lane ${h}: laneTab makes tab lbl in S1 with one call, the argv S1 names, and answers { id: its pane (TUI) or terminal (herdr-core), tabId }; no line is typed`, () => {
    fresh()
    made = host.laneTab('S1', 'dctr · a', '/w d', 'sh /r/a.sh')
    const tab = allTabs(model()).find((x) => x.id === made.tabId)
    assert.equal(tab?.name, 'dctr · a')
    assert.deepStrictEqual(made, { id: h === 'hc' ? tab?.panes[0]?.terminal : tab?.panes[0]?.pane, tabId: tab?.id })
    assert.equal(typeof made.id, 'string')
    assert.deepStrictEqual(calls(), [L.tab('S1', 'dctr · a', '/w d', 'sh /r/a.sh')])
    if (h === 'hc') assert.deepStrictEqual(tab?.panes[0]?.argv, hcArgv('/w d', 'sh /r/a.sh'))
  })
  test(`lane ${h}: runLine types its line with one call, the argv S1 names`, () => {
    fresh()
    made = host.laneTab('S1', 'dctr · a', '/w', 'sh /r/a.sh')
    host.runLine(made.id, 'sh /r/a.sh')
    assert.deepStrictEqual(calls().slice(1), [L.run(made.id, 'sh /r/a.sh')])
  })
  test(`lane ${h}: laneTab whose create answers empty throws noId with no tab id; one whose create failed throws without noId`, () => {
    fresh()
    const empty = withFail({ [L.create]: 'empty' }, () => { try { host.laneTab('S1', 'l', '/w', 'x'); return null } catch (e) { return [e.noId, e.tabId] } })
    const failed = withFail({ [L.create]: 'transport' }, () => { try { host.laneTab('S1', 'l', '/w', 'x'); return null } catch (e) { return [e.noId ?? null, e.tabId ?? null] } })
    assert.deepStrictEqual(empty, [true, null])
    assert.deepStrictEqual(failed, [null, null])
  })
  test(`lane ${h}: laneReading of a lane tab is a reading with session null, of an id the host does not have { exists: false }, and under a failed read null`, () => {
    fresh(h === 'hc' ? { hcGet: { status: { app: 'claude-code', state: 'idle' } } } : {})
    made = host.laneTab('S1', 'l', '/w', 'x')
    const read = v(() => host.laneReading(made.id))
    // The fake's TUI pane get carries no agent_status; its hc get carries the status this model merges in.
    assert.deepStrictEqual(read, h === 'hc' ? { exists: true, status: 'idle', session: null } : { exists: true, status: undefined, session: null })
    assert.deepStrictEqual(v(() => host.laneReading(h === 'hc' ? 't404' : 'P404')), { exists: false })
    assert.equal(withFail({ [L.read]: 'transport' }, () => v(() => host.laneReading(made.id))), null)
  })
  if (h === 'hc') {
    test('lane hc: laneReading of a terminal whose hc get carries status null reads unknown', () => {
      fresh({ hcGet: { status: null } })
      made = host.laneTab('S1', 'l', '/w', 'x')
      assert.deepStrictEqual(v(() => host.laneReading(made.id)), { exists: true, status: 'unknown', session: null })
    })
    test('lane hc: a lane terminal whose hc get reads idle, with no restore file, reads session null with no session file and S-live once its session file names S-live, as the cycle hook writes it for a session never cleared (E20-R51)', () => {
      fresh({ hcGet: { status: { app: 'claude-code', state: 'idle' } } })
      made = host.laneTab('S1', 'l', '/w', 'x')
      const was = process.env.TMPDIR
      process.env.TMPDIR = fs.mkdtempSync(path.join(tmp, 'sf-'))
      try {
        assert.ok(!fs.existsSync(restoreFile(made.id)))
        assert.deepStrictEqual(v(() => host.laneReading(made.id)), { exists: true, status: 'idle', session: null })
        fs.mkdirSync(path.dirname(sessionFileOf(made.id)), { recursive: true })
        fs.writeFileSync(sessionFileOf(made.id), 'S-live\n')
        assert.deepStrictEqual(v(() => host.laneReading(made.id)), { exists: true, status: 'idle', session: 'S-live' })
      } finally { if (was === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = was; fs.rmSync(sessionFileOf(made.id), { force: true }) }
    })
  }
  test(`lane ${h}: waitLaneReady of an id the host does not have (P404, t404) calls fail with the pane <id> is gone after one read, in each of fresh, after the launch line and for RESUME_LINE`, () => {
    fresh()
    const id = h === 'hc' ? 't404' : 'P404'
    for (const opts of [{ fresh: true }, {}, { resume: true }]) {
      const n0 = calls().length, said = []
      const r = v(() => host.waitLaneReady(id, { ...opts, times: { poll: 1, ready: 5000 }, fail: (m) => { said.push(m); throw new Error('stop') } }))
      assert.deepStrictEqual([r, said], [{ threw: 'stop' }, [`the pane ${id} is gone`]], JSON.stringify(opts))
      assert.equal(calls().length - n0, 1, JSON.stringify(opts))
    }
  })
  if (h === 'hc') {
    test('lane hc: a lane terminal whose hc get reads idle is ready after the launch line at once; for RESUME_LINE it waits for its restore file (TMPDIR under this file\'s temp dir), calling fail naming the restore file with none, and is ready once the file names S-new, which laneReading then reports', () => {
      fresh({ hcGet: { status: { app: 'claude-code', state: 'idle' } } })
      made = host.laneTab('S1', 'l', '/w', 'x')
      const was = process.env.TMPDIR
      process.env.TMPDIR = fs.mkdtempSync(path.join(tmp, 'rf-'))
      try {
        const wait = (opts) => v(() => host.waitLaneReady(made.id, { ...opts, times: { poll: 1, ready: 30 }, fail: (m) => { throw new Error(m) } }))
        assert.equal(wait({}), undefined)
        assert.deepStrictEqual(wait({ resume: true }), { threw: `the pane ${made.id} did not read ready after /clear, its restore file naming the session herdr reports there, within 30ms` })
        fs.writeFileSync(restoreFile(made.id), JSON.stringify({ session_id: 'S-new', transcript_path: null }))
        assert.equal(wait({ resume: true }), undefined)
        assert.deepStrictEqual(v(() => host.laneReading(made.id)), { exists: true, status: 'idle', session: 'S-new' })
      } finally { if (was === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = was }
    })
  }
  test(`lane ${h}: closeTab of the lane tab is closed, again gone, and the tab is out of the model`, () => {
    fresh()
    made = host.laneTab('S1', 'l', '/w', 'x')
    assert.equal(threwOr(() => host.closeTab(made.tabId)), 'closed')
    assert.equal(threwOr(() => host.closeTab(made.tabId)), 'gone')
    assert.ok(!allTabs(model()).some((x) => x.id === made.tabId))
  })
}

// The not-found shapes, read from the fake with no seam: what clauses 1c, 1g and 1h stand on.
test('clause 3a: herdr-app answers `no pane "P404"` and `no tab "T404"` on exit 1, herdr pane_not_found on exit 1, and a transport failure in either is exit 1 with no not-found, read with no seam', () => {
  const nfPane = direct('herdr-app', ['do', 'pane.close', '--pane', 'P404']), nfTab = direct('herdr-app', ['do', 'tab.close', '--id', 'T404'])
  const tr = direct('herdr-app', ['ls'], { 'herdr-app ls': 'transport' })
  const hnf = direct('herdr', ['pane', 'close', 'P404']), htr = direct('herdr', ['pane', 'get', 'P1'], { 'herdr pane get': 'transport' })
  assert.equal(nfPane.status, 1)
  assert.equal(JSON.parse(nfPane.stdout).error, 'no pane "P404"')
  assert.equal(nfTab.status, 1)
  assert.equal(JSON.parse(nfTab.stdout).error, 'no tab "T404"')
  assert.equal(tr.status, 1)
  assert.doesNotMatch(tr.stdout + tr.stderr, /no (pane|tab)/)
  assert.equal(hnf.status, 1)
  assert.match(hnf.stderr, /pane_not_found/)
  assert.equal(htr.status, 1)
  assert.doesNotMatch(htr.stderr, /not_found/)
})

// ------------------------------------------------------------------ part B: the seat hook's SessionEnd sweep and the gate launcher, one table, both hosts
const SEAT = path.join(HERE, 'dctr-seat.mjs'), GATE = path.join(HERE, 'dctr-gate.mjs')
const SESSION = 'host-session'
// A PID 1 that is no sandbox, so a gate with no pane runs detached wherever this file runs (dctr-gate.mjs reads it).
const PID1 = path.join(tmp, 'pid1'); fs.writeFileSync(PID1, 'init\0')
const hookEnv = (h, extra = {}) => ({ ...process.env, ...HOST_ENV[h], TMPDIR: tmp, DCTR_PID1_FILE: PID1, DCTR_VIEW_REQUEST_DIR: '', CLAUDE_CONFIG_DIR: path.join(tmp, 'cfg'), CLAUDE_CODE_SESSION_ID: SESSION, ...extra })
const seatHook = (h, payload, extra) => spawnSync('node', [SEAT], { input: JSON.stringify({ session_id: SESSION, transcript_path: path.join(tmp, 'parent.jsonl'), cwd: tmp, ...payload }), encoding: 'utf8', env: hookEnv(h, extra), ...LIMIT })
/** The gate launcher run to its return, as a value: { status, said }. The old suite ran it with execFileSync, which
 *  threw on a non-zero exit; each row asserts status 0 where that throw stood. */
const gate = (h, args, extra) => { const r = spawnSync('node', [GATE, ...args], { env: hookEnv(h, extra), encoding: 'utf8', cwd: tmp, ...LIMIT }); return { status: r.status, said: r.stdout } }
const seatsDir = path.join(tmp, `dctr-${SESSION}`, 'seats')
/** A side pane in the session's tab, put in the model directly, and a marker naming it, as a seat's was before cut-list
 *  C2 and a gate's is now: what SessionEnd closes and what a gate placement counts. Its pane id is returned. */
const sidePane = (h, i) => {
  const pane = `F${i}`, terminal = `tf${i}`
  editModel((m) => { m.spaces[0].tabs[0].panes.push({ pane, terminal }); m.terminals[terminal] = 'live' })
  fs.mkdirSync(seatsDir, { recursive: true })
  fs.writeFileSync(path.join(seatsDir, `dctr-explore-${i}.json`), JSON.stringify({ agent: `dctr-explore-${i}`, agent_id: `a${i}`, role: 'Explore', n: i, tabId: null, paneId: pane, file: path.join(tmp, `a${i}.jsonl`), ...(h === 'hc' ? { host: 'herdr-core', terminal } : {}) }))
  return pane
}
/** The side column filled to its cap with marked panes, so a gate placement takes a tab. */
const fillColumn = (h) => { for (let i = 1; i <= SIDE_CAP; i++) sidePane(h, i) }
const markers = () => { try { return fs.readdirSync(seatsDir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(seatsDir, f), 'utf8'))) } catch { return [] } }
const markerOf = (i) => markers().find((m) => m.agent_id === `a${i}`)
const resetSession = () => fs.rmSync(path.join(tmp, `dctr-${SESSION}`), { recursive: true, force: true })
/** What a pane shows: the TUI's pane name, or what a herdr-core pane's program printed (no rename exists there). */
const shows = (h, pane, text) => (h === 'hc'
  ? (() => { try { return fs.readFileSync(`${STATE}.${pane}.out`, 'utf8').includes(text) } catch { return false } })()
  : allTabs(model()).some((t) => t.panes.some((x) => x.pane === pane && x.name?.includes(text))))
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const setExec = () => { editModel((m) => { m.exec = true }) }
const focusPane = (p) => { editModel((m) => { m.focus = { tab: allTabs(m).find((t) => t.panes.some((x) => x.pane === p))?.id, pane: p } }) }

/** How many split or tab calls (`kind`) this run's model was sent in host `h`, each its own create attempt. */
const createCalls = (h, kind) => calls().filter((c) => `${c.bin} ${c.args.slice(0, 2).join(' ')}` === CREATE[h][kind]).length
/** Whether this session's hook.log says a herdr-core create call failed, as B1's stand-downs must. */
const loggedCreate = () => { try { return fs.readFileSync(path.join(tmp, `dctr-${SESSION}`, 'hook.log'), 'utf8').includes('herdr-core create call failed') } catch { return false } }
/** A gate check that appends a line to `count` each time it runs: its result, then how many times it ran, read once any
 *  second copy has had time to run too. */
const ranOnce = (out, count) => {
  const done = waitFor(() => fs.existsSync(`${out}.result`))
  sleep(1500)
  return { done, runs: fs.existsSync(count) ? fs.readFileSync(count, 'utf8').split('\n').filter(Boolean).length : 0 }
}
/** A gate whose check appends to a count file, launched with `extra` in its environment: what it printed, and ranOnce. */
const countedGate = (h, tag, extra = {}) => {
  const out = path.join(tmp, `${tag}-${h}.out`), count = path.join(tmp, `${tag}-${h}.count`)
  const g = gate(h, ['g', out, '--', `echo run >> ${shq(count)}`], extra)
  return { status: g.status, said: g.said, out, ...ranOnce(out, count) }
}
/** Sets `lsJunk` on the model. */
const junk = (j) => { editModel((m) => { m.lsJunk = j }) }
/** herdr-core's create answering an empty id (`kind` split or tab); the TUI half runs the same row with no fault. */
const noid = (h, kind) => ({ DCTR_FAKE_FAIL: JSON.stringify(h === 'hc' ? { [CREATE.hc[kind]]: 'noid' } : {}) })
/** A gate launched with `extra` in its environment, its check `exit 0`; returns once its result is written.
 *  The gate runs in a split (the column has room) and nobody is looking at it. */
const gateWith = (h, extra) => {
  setExec()
  const out = path.join(tmp, `gatewith-${h}-${runs}.out`)
  const g = gate(h, ['g', out, '--', 'exit 0'], extra)
  const pane = markers().find((x) => x.role === 'gate')?.paneId
  const done = waitFor(() => fs.existsSync(`${out}.result`))
  sleep(1000)   // long enough for a close the completion made to land
  return { status: g.status, done, pane }
}

/** One table: every row runs in both hosts against a fresh model and session. Across the table, a row's assertions read
 *  some of the fake's model and call log, the launcher's status and output, result and count files, markers, the state
 *  directory and what a pane printed. `check`
 *  asserts each conjunct of the old row's `ok`, in its order. */
const TABLE = [
  { row: 'SessionEnd closes the panes of the two markers and removes the state directory',
    run(h) { sidePane(h, 1); sidePane(h, 2); const ps = markers().map((x) => x.paneId); seatHook(h, { hook_event_name: 'SessionEnd' }); return { ps } },
    check({ ps }) {
      assert.equal(ps.length, 2)
      for (const p of ps) assert.ok(!hasPane(model(), p), p)
      assert.ok(!fs.existsSync(path.join(tmp, `dctr-${SESSION}`)))
    } },
  { row: 'a gate in a split beside the session writes exit=3 and its bytes, closes its own unfocused pane, and its marker carries host herdr-core in herdr-core (its terminal removed) and no host key in the TUI',
    run(h) {
      editModel((m) => { m.exec = true })
      const out = path.join(tmp, `gate-${h}.out`)
      // The check waits on a go file, so its pane is still listed when the terminal is read from it: the gate writes its
      // result before it closes its pane, and a listing read after the result may no longer hold it.
      const go = path.join(tmp, `gatego-${h}`)
      const g = gate(h, ['g', out, '--', `until [ -f ${shq(go)} ]; do sleep 0.05; done; echo gated; exit 3`])
      waitFor(() => markers().some((x) => x.role === 'gate'))
      const placed = markers().find((x) => x.role === 'gate'), pane = placed?.paneId
      const listed = waitFor(() => pane && hasPane(model(), pane))
      const terminal = model().spaces.flatMap((s) => s.tabs).flatMap((t) => t.panes).find((x) => x.pane === pane)?.terminal
      fs.writeFileSync(go, '')
      const done = waitFor(() => fs.existsSync(`${out}.result`))
      // The marker as it stands once the result exists, read again as the old clause read it.
      const marker = markers().find((x) => x.role === 'gate')
      waitFor(() => pane && !hasPane(model(), pane))
      const removed = h === 'hc' && waitFor(() => model().terminals?.[terminal] === 'removed')
      return { status: g.status, done, out, pane, placed, listed, marker, terminal, removed }
    },
    check({ status, done, out, pane, placed, listed, marker, terminal, removed }, h) {
      assert.equal(status, 0)
      assert.ok(listed)
      assert.ok(done)
      assert.equal(marker?.paneId, pane)
      assert.ok(fs.readFileSync(`${out}.result`, 'utf8').startsWith('exit=3'))
      assert.equal(fs.readFileSync(out, 'utf8'), 'gated\n')
      assert.ok(Boolean(pane))
      assert.ok(!hasPane(model(), pane))
      // A herdr-core marker says so, a TUI marker carries no host field, as every TUI marker always has; and herdr-core's
      // closed terminal is removed by a child that outlived the gate the close hung up.
      if (h === 'hc') {
        assert.equal(marker?.host, 'herdr-core')
        assert.equal(placed?.terminal, terminal)
        assert.equal(marker?.terminal, terminal)
        assert.ok(removed)
      } else {
        assert.ok(marker)
        assert.ok(!('host' in marker))
      }
    } },
  { row: 'with the column full, a gate takes a tab and closes that tab at completion',
    run(h) {
      fillColumn(h)
      editModel((m) => { m.exec = true })
      const out = path.join(tmp, `gatetab-${h}.out`)
      const g = gate(h, ['g', out, '--', 'true'])
      const tab = markers().find((x) => x.role === 'gate')?.tabId
      const done = waitFor(() => fs.existsSync(`${out}.result`)) && waitFor(() => tab && !allTabs(model()).some((t) => t.id === tab))
      return { status: g.status, done, tab }
    },
    check({ status, done, tab }) {
      assert.equal(status, 0)
      assert.ok(done)
      assert.ok(Boolean(tab))
      assert.ok(!allTabs(model()).some((t) => t.id === tab))
    } },
  // F1 (live run, 2026-11-23): a herdr-core pane closes when its program exits, so a pane spared because the user is
  // looking at it vanished with its result. In the TUI it is a shell and stays; herdr-core must match.
  { row: 'a gate pane the user is looking at when it finishes stays open, shows g · exit=4, and keeps its record',
    run(h) {
      setExec()
      const out = path.join(tmp, `gatestay-${h}.out`), go = path.join(tmp, `stay-${h}`)
      const g = gate(h, ['g', out, '--', `until [ -f ${shq(go)} ]; do sleep 0.05; done; exit 4`])
      const pane = markers().find((x) => x.role === 'gate')?.paneId
      waitFor(() => pane && hasPane(model(), pane)); focusPane(pane)
      fs.writeFileSync(go, '')
      const done = waitFor(() => fs.existsSync(`${out}.result`)) && waitFor(() => shows(h, pane, 'g · exit=4'))
      sleep(1000)   // long enough for a pane whose program ended to have been taken out
      return { status: g.status, done, pane }
    },
    check({ status, done, pane }, h) {
      assert.equal(status, 0)
      assert.ok(done)
      assert.ok(hasPane(model(), pane))
      assert.ok(shows(h, pane, 'g · exit=4'))
      assert.ok(Boolean(markers().find((x) => x.role === 'gate')))
    } },
  { row: 'a SessionEnd whose close fails keeps the pane and its marker',
    run(h) { sidePane(h, 1); const p = markerOf(1).paneId; seatHook(h, { hook_event_name: 'SessionEnd' }, { DCTR_FAKE_FAIL: JSON.stringify({ [CLOSE[h].pane]: 'transport' }) }); return { p } },
    check({ p }) {
      assert.ok(hasPane(model(), p))
      assert.ok(Boolean(markerOf(1)))
    } },
  { row: 'a gate whose own close fails at completion keeps its pane and its record',
    run(h) { return gateWith(h, { DCTR_FAKE_FAIL_IN_PANE: JSON.stringify({ [CLOSE[h].pane]: 'transport' }) }) },
    check({ status, done, pane }) {
      assert.equal(status, 0)
      assert.ok(done)
      assert.ok(hasPane(model(), pane))
      assert.ok(Boolean(markers().find((x) => x.role === 'gate')))
    } },
  { row: 'a gate whose pane lookup fails at completion (herdr pane get in the TUI; in herdr-core herdr-app ls, which fails its own-pane lookup before any focus read) keeps its pane and its record',
    run(h) { return gateWith(h, { DCTR_FAKE_FAIL_IN_PANE: JSON.stringify({ [READ[h].pane]: 'transport' }) }) },
    check({ status, done, pane }) {
      assert.equal(status, 0)
      assert.ok(done)
      assert.ok(hasPane(model(), pane))
      assert.ok(Boolean(markers().find((x) => x.role === 'gate')))
    } },
  // RT4: a check that may already be running is never launched a second time, whatever fails after its pane exists.
  { row: 'a gate whose marker cannot be written once its pane exists runs its check exactly once',
    run(h) {
      setExec()
      fs.mkdirSync(seatsDir, { recursive: true })
      editModel((m) => { m.chmodAfterCreate = seatsDir })
      const out = path.join(tmp, `gateonce-${h}.out`), count = path.join(tmp, `gateonce-${h}.count`)
      const g = gate(h, ['g', out, '--', `echo run >> ${shq(count)}`])
      const r = ranOnce(out, count)
      fs.chmodSync(seatsDir, 0o700)
      return { status: g.status, ...r }
    },
    check({ status, done, runs }) {
      assert.equal(status, 0)
      assert.ok(done)
      assert.equal(runs, 1)
    } },
  // P1-3: an empty id names no pane or tab. A herdr-core split answering one already runs its program, so reading it as
  // no pane took the tab path and ran a second copy. And a self whose space or tab has no id cannot place anything.
  { row: 'a gate whose split answers an empty pane id in herdr-core (the TUI runs the row with no fault) runs its check exactly once, and in herdr-core makes no tab call, keeps no gate marker and logs the failed create',
    run(h) { setExec(); return countedGate(h, 'gatenoidsplit', noid(h, 'split')) },
    check(r, h) {
      assert.equal(r.status, 0)
      assert.ok(r.done)
      assert.equal(r.runs, 1)
      if (h === 'hc') {
        assert.equal(createCalls(h, 'tab'), 0)
        assert.ok(!markers().some((x) => x.role === 'gate'))
        assert.ok(loggedCreate())
      }
    } },
  { row: 'a gate whose tab answers an empty tab id in herdr-core (the TUI runs the row with no fault) runs its check exactly once, and in herdr-core keeps no gate marker and logs the failed create',
    run(h) { fillColumn(h); setExec(); return countedGate(h, 'gatenoidtab', noid(h, 'tab')) },
    check(r, h) {
      assert.equal(r.status, 0)
      assert.ok(r.done)
      assert.equal(r.runs, 1)
      if (h === 'hc') {
        assert.ok(!markers().some((x) => x.role === 'gate'))
        assert.ok(loggedCreate())
      }
    } },
  { row: 'a gate whose herdr-app listing names its space, then its tab, with no id (the TUI reads its ids from its environment, not that listing) runs its check exactly once each, and in herdr-core says it runs detached',
    run(h) {
      setExec()
      junk([{ noid: 'S1' }]); const space = countedGate(h, 'gatenoidspace')
      junk([{ noid: 'T1' }]); const tab = countedGate(h, 'gatenoidself')
      return { space, tab }
    },
    check({ space, tab }, h) {
      for (const r of [space, tab]) {
        assert.equal(r.status, 0)
        assert.ok(r.done)
        assert.equal(r.runs, 1)
        if (h === 'hc') assert.ok(r.said.includes('running detached'))
      }
    } },
  // B1: on herdr-core a create call can fail after its pane exists and its program started (a timeout, a reply with no
  // pane), so a retry or a fallback would run a second copy. The TUI starts nothing at creation and keeps its retries.
  { row: 'a gate whose split call fails after its pane exists runs its check exactly once and prints its result path; herdr-core makes one split, no tab call, no gate marker and logs the failed create, the TUI retries the split once and then takes one tab',
    run(h) {
      setExec()
      const fail = { [CREATE[h].split]: 'after' }
      const out = path.join(tmp, `gatesplit-${h}.out`), count = path.join(tmp, `gatesplit-${h}.count`)
      const g = gate(h, ['g', out, '--', `echo run >> ${shq(count)}`], { DCTR_FAKE_FAIL: JSON.stringify(fail) })
      return { status: g.status, said: g.said, out, ...ranOnce(out, count) }
    },
    check(r, h) {
      assert.equal(r.status, 0)
      assert.ok(r.done)
      assert.equal(r.runs, 1)
      assert.ok(r.said.includes(`${r.out}.result`))
      assert.equal(createCalls(h, 'split'), h === 'hc' ? 1 : 2)
      assert.equal(createCalls(h, 'tab'), h === 'hc' ? 0 : 1)
      if (h === 'hc') {
        assert.ok(!markers().some((x) => x.role === 'gate'))
        assert.ok(loggedCreate())
      }
    } },
  { row: 'a gate whose tab call fails after its tab exists runs its check exactly once, prints its result path, makes one tab call and keeps no gate marker, and in herdr-core logs the failed create',
    run(h) {
      fillColumn(h)
      setExec()
      const out = path.join(tmp, `gatenewtab-${h}.out`), count = path.join(tmp, `gatenewtab-${h}.count`)
      const g = gate(h, ['g', out, '--', `echo run >> ${shq(count)}`], { DCTR_FAKE_FAIL: JSON.stringify({ [CREATE[h].tab]: 'after' }) })
      return { status: g.status, said: g.said, out, ...ranOnce(out, count) }
    },
    check(r, h) {
      assert.equal(r.status, 0)
      assert.ok(r.done)
      assert.equal(r.runs, 1)
      assert.ok(r.said.includes(`${r.out}.result`))
      assert.equal(createCalls(h, 'tab'), 1)
      assert.ok(!markers().some((x) => x.role === 'gate'))
      if (h === 'hc') assert.ok(loggedCreate())
    } },
  { row: 'a marked pane that went away by itself: SessionEnd removes the state directory, and in herdr-core removes the terminal its marker named; a TUI marker names no terminal',
    run(h) {
      sidePane(h, 1)
      const { paneId: p, terminal } = markerOf(1)
      // The pane went with its program: its terminal is finished, and only the marker's record can name it now.
      editModel((m) => {
        m.spaces[0].tabs[0].panes = m.spaces[0].tabs[0].panes.filter((x) => x.pane !== p)
        if (h === 'hc') m.terminals[terminal] = 'finished'
      })
      seatHook(h, { hook_event_name: 'SessionEnd' })
      const removed = h !== 'hc' || waitFor(() => model().terminals?.[terminal] === 'removed')
      return { removed, terminal }
    },
    check({ removed, terminal }, h) {
      assert.ok(removed)
      assert.ok(!fs.existsSync(path.join(tmp, `dctr-${SESSION}`)))
      if (h === 'hc') assert.ok(Boolean(terminal))
      else assert.equal(terminal, undefined)
    } },
  { row: 'a tab gate the user is looking at when it finishes is renamed to end in · exit=4, and stays',
    run(h) {
      fillColumn(h)
      editModel((m) => { m.exec = true })
      const out = path.join(tmp, `gatefocus-${h}.out`), go = path.join(tmp, `go-${h}`)
      const g = gate(h, ['g', out, '--', `until [ -f ${shq(go)} ]; do sleep 0.05; done; exit 4`])
      const tab = markers().find((x) => x.role === 'gate')?.tabId
      editModel((m2) => { m2.focus = { tab, pane: panesOf(m2, tab)[0]?.pane } })
      fs.writeFileSync(go, '')
      const done = waitFor(() => fs.existsSync(`${out}.result`)) && waitFor(() => allTabs(model()).find((t) => t.id === tab)?.name.endsWith('exit=4'))
      return { status: g.status, done, tab }
    },
    check({ status, done, tab }) {
      assert.equal(status, 0)
      assert.ok(done)
      assert.ok(allTabs(model()).some((t) => t.id === tab && t.name.endsWith('· exit=4')))
    } },
]
test('TABLE holds its 15 rows', () => assert.equal(rows(TABLE).length, 15))
for (const t of TABLE) {
  test(`clause 2t: ${t.row}: in the herdr TUI and in herdr-core alike, each calling only its own host's CLIs`, () => {
    for (const h of ['herdr', 'hc']) {
      fresh(); resetSession()
      const r = t.run(h)
      t.check(r, h)
      // Each host uses its own CLIs only: herdr-core never calls herdr, the TUI never calls herdr-app or hc.
      const bins = new Set(calls().map((c) => c.bin))
      if (h === 'hc') assert.ok(!bins.has('herdr'), `${h} called ${[...bins]}`)
      else {
        assert.ok(!bins.has('herdr-app'), `${h} called ${[...bins]}`)
        assert.ok(!bins.has('hc'), `${h} called ${[...bins]}`)
      }
      resetSession()
    }
  })
}

// Clause 3 for the table: the fake's model really is what the rows read, shown without either hook.
test('clause 3t: a TUI right split and a herdr-app down split each land in T1 in the model, and a herdr-app close of the down split exits 0 and takes it out, with no hook', () => {
  fresh()
  direct('herdr', ['pane', 'split', 'P1', '--direction', 'right'])
  direct('herdr-app', ['do', 'pane.split', '--pane', 'P1', '--direction', 'down', '--argv', '["true"]'])
  const m3 = model()
  assert.equal(panesOf(m3, 'T1').length, 3)
  assert.equal(panesOf(m3, 'T1')[2].split, 'right')
  assert.equal(panesOf(m3, 'T1')[1].split, 'down')
  assert.equal(direct('herdr-app', ['do', 'pane.close', '--pane', panesOf(m3, 'T1')[1].pane]).status, 0)
  assert.equal(panesOf(model(), 'T1').length, 2)
})

// The fixture F1 needed: in the fake, a herdr-core pane really goes when its program exits and a TUI pane really does
// not, and a program ending in hcArgv's shell really keeps its pane. Proved with the fake alone.
test('clause 3f1: the fake closes a herdr-core pane whose program exited, keeps one ending in hcArgv\'s shell showing kept, and keeps a TUI pane whose typed line ended, with no hook', () => {
  fresh({ exec: true })
  // One at a time: the fake rewrites its model whole, so a supervisor's write racing another call's would be lost.
  const hcEnd = JSON.parse(direct('herdr-app', ['do', 'pane.split', '--pane', 'P1', '--direction', 'down', '--argv', JSON.stringify(['sh', '-c', 'echo bye'])]).stdout).pane
  waitFor(() => !hasPane(model(), hcEnd))
  const hcKept = JSON.parse(direct('herdr-app', ['do', 'pane.split', '--pane', 'P1', '--direction', 'down', '--argv', JSON.stringify(hcArgv('/', 'echo kept'))]).stdout).pane
  direct('herdr', ['pane', 'split', 'P1', '--direction', 'right'])
  const tuiPane = panesOf(model(), 'T1').find((x) => x.split === 'right').pane
  direct('herdr', ['pane', 'run', tuiPane, 'echo bye'])
  sleep(500)
  assert.ok(!hasPane(model(), hcEnd))
  assert.ok(hasPane(model(), hcKept))
  assert.ok(shows('hc', hcKept, 'kept'))
  assert.ok(hasPane(model(), tuiPane))
  direct('herdr-app', ['do', 'pane.close', '--pane', hcKept])
})

// The round-1 knobs, proved with the fake alone: a fault meant for what runs IN a pane reaches it and not the caller,
// a marker directory made unwritable at creation really refuses a write, and the TUI layout really carries the
// incomplete entry the partial-listing row stands on.
test('clause 3k: the in-pane fault makes ls exit 1 in the pane\'s program and 0 for the caller, the creation-time chmod refuses a write, and the TUI layout carries an entry with no pane_id, with no hook', () => {
  const probe = path.join(tmp, 'probe-exit'), lockd = path.join(tmp, 'lockd'); fs.mkdirSync(lockd)
  fresh({ exec: true, chmodAfterCreate: lockd, lsJunk: [{ tab: 'T1' }] })
  const env = { ...process.env, DCTR_FAKE_FAIL_IN_PANE: JSON.stringify({ 'herdr-app ls': 'transport' }) }
  spawnSync(path.join(bin, 'herdr-app'), ['do', 'pane.split', '--pane', 'P1', '--direction', 'down', '--argv', JSON.stringify(['sh', '-c', `herdr-app ls >/dev/null 2>&1; echo $? > ${shq(probe)}`])], { env, ...LIMIT })
  waitFor(() => fs.existsSync(probe))
  const callerLs = spawnSync(path.join(bin, 'herdr-app'), ['ls'], { env, encoding: 'utf8', ...LIMIT }).status
  let refused = false; try { fs.writeFileSync(path.join(lockd, 'x'), '') } catch { refused = true }
  fs.chmodSync(lockd, 0o700)
  const lay = JSON.parse(direct('herdr', ['pane', 'layout', '--pane', 'P1']).stdout).result.layout.panes
  assert.equal(fs.readFileSync(probe, 'utf8').trim(), '1')
  assert.equal(callerLs, 0)
  assert.ok(refused)
  assert.ok(lay.some((x) => !('pane_id' in x)))
})

// B2's listings, proved with the fake alone: a pane filed under a tab with no id is missing from its own tab, a pane
// listed with no pane id leaves a bare terminal row, and the TUI's focus reply really carries an empty string.
test('clause 3l2 hc: the listing files P2 under a tab with no id and nothing under T2, lists t1 with no pane, and the blank TUI pane get answers focused \'\', with no seam', () => {
  fresh({ lsJunk: [{ tab: null, panes: ['P2'] }, { nopane: 'P1' }] })
  const ls = JSON.parse(direct('herdr-app', ['ls']).stdout).spaces[0].tabs
  const pg = JSON.parse(direct('herdr', ['pane', 'get', 'P1'], { 'herdr pane get': 'blank' }).stdout).result.pane
  assert.equal(ls.find((t) => t.id === 'T2').terminals.length, 0)
  assert.ok(ls.find((t) => !('id' in t))?.terminals.some((x) => x.pane === 'P2'))
  assert.ok(ls.find((t) => t.id === 'T1').terminals.some((x) => x.terminal === 't1' && !('pane' in x)))
  assert.equal(pg.focused, '')
})

// P1-3's fixtures, proved with the fake alone: a create under `noid` exits 0 with an empty id while its pane is in the
// model and its program runs, and a listing can name a space or a tab with no id.
test('clause 3n: under `noid` a herdr-app split and tab.new exit 0 with an empty id while the pane and tab are in the model and their programs run, and the listing names S1 and T1 with no id and T2 with its id, with no hook', () => {
  fresh({ exec: true })
  const ran = (n) => path.join(tmp, `noid-${n}`)
  const fail = { 'herdr-app do pane.split': 'noid', 'herdr-app do tab.new': 'noid' }
  const sp = direct('herdr-app', ['do', 'pane.split', '--pane', 'P1', '--direction', 'down', '--argv', JSON.stringify(['sh', '-c', `touch ${shq(ran('split'))}; sleep 30`])], fail)
  const tb = direct('herdr-app', ['do', 'tab.new', '--space', 'S1', '--name', 'x', '--folder', tmp, '--argv', JSON.stringify(['sh', '-c', `touch ${shq(ran('tab'))}; sleep 30`]), '--focus', 'false'], fail)
  const started = waitFor(() => fs.existsSync(ran('split')) && fs.existsSync(ran('tab')))
  const m = model()
  junk([{ noid: 'S1' }, { noid: 'T1' }])
  const ls = JSON.parse(direct('herdr-app', ['ls']).stdout).spaces
  try {
    assert.equal(sp.status, 0)
    assert.equal(JSON.parse(sp.stdout).pane, '')
    assert.equal(tb.status, 0)
    assert.equal(JSON.parse(tb.stdout).tab, '')
    assert.ok(started)
    assert.equal(panesOf(m, 'T1').length, 2)
    assert.equal(allTabs(m).length, 3)
    assert.ok(!('id' in ls[0]))
    assert.ok(!('id' in ls[0].tabs[0]))
    assert.equal(ls[0].tabs[1].id, 'T2')
  } finally {
    for (const x of allTabs(m).flatMap((t) => t.panes)) if (x.pid) try { process.kill(-x.pid, 'SIGKILL') } catch { /* gone */ }
  }
})

// B1's fault, proved with the fake alone: a create under `after` exits non-zero with no reply, yet its pane or tab is in
// the model and, on herdr-core, its program is already running.
test('clause 3b1: under `after` a split and a tab create in both CLIs exit 1 with no reply, while the model holds 3 panes in T1 and 4 tabs and herdr-core\'s programs run, with no hook', () => {
  fresh({ exec: true })
  const ran = (n) => path.join(tmp, `after-${n}`)
  const fail = Object.fromEntries(Object.values(CREATE).flatMap((c) => [[c.split, 'after'], [c.tab, 'after']]))
  const sp = direct('herdr-app', ['do', 'pane.split', '--pane', 'P1', '--direction', 'down', '--argv', JSON.stringify(['sh', '-c', `touch ${shq(ran('split'))}; sleep 30`])], fail)
  const tb = direct('herdr-app', ['do', 'tab.new', '--space', 'S1', '--name', 'x', '--folder', tmp, '--argv', JSON.stringify(['sh', '-c', `touch ${shq(ran('tab'))}; sleep 30`]), '--focus', 'false'], fail)
  const hs = direct('herdr', ['pane', 'split', 'P1', '--direction', 'right'], fail)
  const ht = direct('herdr', ['tab', 'create', '--workspace', 'S1', '--label', 'y'], fail)
  const started = waitFor(() => fs.existsSync(ran('split')) && fs.existsSync(ran('tab')))
  const m = model()
  try {
    for (const r of [sp, tb, hs, ht]) {
      assert.equal(r.status, 1)
      assert.equal(r.stdout, '')
    }
    assert.ok(started)
    assert.equal(panesOf(m, 'T1').length, 3)
    assert.equal(allTabs(m).length, 4)
  } finally {
    for (const x of allTabs(m).flatMap((t) => t.panes)) if (x.pid) try { process.kill(-x.pid, 'SIGKILL') } catch { /* gone */ }
  }
})
