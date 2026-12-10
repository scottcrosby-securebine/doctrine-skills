// node:test suite driving hooks/dctr-lanewatch.mjs, the lane watcher (E15 The lane watcher, Recovery), as processes:
// start, stop, the watcher itself, a second watcher and containment, each spawned with a scrubbed environment; the run
// lock's own cases (dctr-state.mjs's takeRunLock, ownsRunLock and releaseRunLock, and the unit's watch and
// clearDeadLock) over live and exited pids; the run lock under every schedule of two and three contenders run in worker
// threads; and the launch file start writes, run by sh with stub programs. fixture() builds a run in a repository named
// fxrepo-<n> (marked by an empty .git directory), one worktree per role whose kickoff chain names its record, a lane.log
// naming each role's pane, and the state a `herdr` PATH shim plays: a node script that logs every call (its argv and
// DCTR_CALLER), plays each pane from a state file, answers tab create with tab w5:t5 and pane w5:p5 (no pane when its state sets noPane), refuses a typed line
// over 1024 bytes with herdr's pane_send_failed error, and runs a `pane run` line detached in a fresh environment holding
// only PATH=/usr/bin:/bin, HOME and its own directory, as a herdr pane does; it never reaches a herdr server. A call
// naming a pane id runs as in a herdr TUI pane (HERDR_ENV=1, TERM_PROGRAM=herdr) unless its environment overrides that.
// Each defect case sits beside its known-good twin. A title starting "clause 2<id>:" whose id
// hooks/dctr-lanewatch.selftest.mjs (deleted in 6dcd465) carried ports that clause, holding every conjunct of it as its
// own assertion in that clause's order; a title naming a clause id that file did not carry (2u3, 3u3), or naming 2u2,
// whose start now runs in herdr-core where that file's 2u2 refused it, is a new test and ports no clause. Every title names the case its fixture belongs to and the answer the test asserts for it, nothing
// beyond those inputs. A title with no clause id ports no clause: it is a test the mutant sweep added, or one added for
// a review finding, whose id ends the title in parentheses, as (r2-F1) does. Titles starting
// "clause 3" prove, without the watcher, that the fixtures and instruments carry what the clause 2 tests rest on;
// clause 3g is split, its claude stub half here and its held fixture half in hooks/dctr-lanewatch.test.mjs. Clause 2ap2
// runs this file's own contender `stop` and `gate` lines, read from this file's source, in a worker. A process this
// file spawns through proc is killed with SIGKILL past 20 s and resolves with its code null, which fails a test
// asserting code 0 or 1 and passes one asserting only a non-zero code. Every wait, sleep, kill timer and timeout in a
// ported clause is the old selftest's for the same wait; a spawnSync call the old selftest gave no timeout has none,
// except spawnSync('true'), which carries 10 s, as does every spawnSync call in a test that ports no clause, and 2ap's
// three pid lenders, which run sleep 3600 where the old selftest ran sleep 300, so they outlive a slow run. The tests share
// fixtures, TMPDIR and stub programs, and run in file order: some read what an earlier test left, and each of those
// first calls need(), which throws a plain Error, never an assertion, when that earlier test did not run or threw
// anything but an assertion, so a crash upstream makes the reader error instead of failing an assertion. Files go under a temp
// directory this file makes, sets as TMPDIR and removes, with CLAUDE_CONFIG_DIR under it. Every module-scope table,
// emptied, trips a test.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a test means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test as nodeTest, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-lanewatch-int-')))
const children = []
after(() => { for (const c of children) if (c.exitCode === null && c.signalCode === null) c.kill('SIGKILL'); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) })
const T = path.join(tmp, 'T'); fs.mkdirSync(T)
process.env.TMPDIR = T
// start names the pane's mode file under the config dir, which must never be the real one here; nothing makes it.
const CFG = path.join(tmp, 'config')
process.env.CLAUDE_CONFIG_DIR = CFG
for (const k of Object.keys(process.env)) if (/^(DCTR_|HERDR_)/.test(k)) delete process.env[k]
const write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t) }
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
/** A child this file starts, killed by the after hook if a test leaves it running. */
const own = (c) => { children.push(c); return c }
// Each test by its key, the title up to its first colon, once it starts, and once it throws anything but an assertion;
// the error is rethrown as it was thrown.
const started = new Set(), crashed = new Set()
const key = (title) => title.split(':')[0]
const test = (title, fn) => nodeTest(title, async () => {
  started.add(key(title))
  try { await fn() } catch (e) { if (!(e instanceof assert.AssertionError)) crashed.add(key(title)); throw e }
})
/** Throws a plain Error unless the test keyed `k` ran without throwing anything but an assertion. */
const need = (k, what) => { if (!started.has(k) || crashed.has(k)) throw new Error(`${k} did not complete: ${what}`) }

const bin = path.join(tmp, 'bin')
write(path.join(bin, 'herdr'), `#!${process.execPath}
const fs = require('fs'), path = require('path')
const dir = process.env.SHIM_DIR, a = process.argv.slice(2)
const s = JSON.parse(fs.readFileSync(path.join(dir, 'shim.json'), 'utf8'))
const log = (o) => fs.appendFileSync(path.join(dir, 'shim.log'), JSON.stringify({ argv: a, caller: process.env.DCTR_CALLER ?? null, ...o }) + '\\n')
if (a[0] === 'pane' && a[1] === 'get') {
  const p = s.panes[a[2]]
  if (!p || p.fail) { log({ failed: true }); process.stderr.write('{"error":{"code":"server_error"}}\\n'); process.exit(1) }
  log({})
  if (p.empty) { console.log('{}'); process.exit(0) }
  console.log(JSON.stringify({ result: { pane: { pane_id: a[2], agent_status: p.status || 'idle', ...(p.session !== null && p.session !== undefined ? { agent_session: { value: p.session } } : {}) } } }))
  process.exit(0)
}
if (a[0] === 'notification') { log({}); console.log('shown'); process.exit(0) }
if (a[0] === 'tab' && a[1] === 'create') { log({}); console.log(JSON.stringify({ result: { tab: { tab_id: 'w5:t5' }, ...(s.noPane ? {} : { root_pane: { pane_id: 'w5:p5' } }) } })); process.exit(0) }
// herdr's own limit: a typed line over 1024 bytes is refused while the terminal is in canonical mode.
const long = a.slice(3).flatMap((x) => x.split('\\n')).find((l) => Buffer.byteLength(l) > 1024)
if (a[0] === 'pane' && ['run', 'send-text'].includes(a[1]) && (long !== undefined || s.failRun)) {
  log({ typed: true, failed: true })
  process.stderr.write(JSON.stringify({ error: { code: 'pane_send_failed', message: \`input contains a \${long === undefined ? 0 : Buffer.byteLength(long)}-byte line but the terminal is in canonical mode with a 1024-byte limit\` } }) + '\\n')
  process.exit(1)
}
log({ typed: ['run', 'send-text', 'send-keys', 'prompt'].includes(a[1]) })
// A pane runs its command in a fresh environment, as a herdr pane does: only its PATH, HOME and the shim's directory.
if (a[0] === 'pane' && a[1] === 'run') require('child_process').spawn('/bin/sh', ['-c', a[3]], { detached: true, stdio: 'ignore', env: { PATH: '/usr/bin:/bin', HOME: dir, SHIM_DIR: dir } }).unref()
process.exit(0)
`)
fs.chmodSync(path.join(bin, 'herdr'), 0o755)
process.env.PATH = `${bin}:${process.env.PATH}`

const lanewatch = await import('./dctr-lanewatch.mjs')
const { createWatcher, POLL_MS } = lanewatch
const { laneOf, launchFlags } = await import('./dctr-run.mjs')
const { shq } = await import('./dctr-naming.mjs')
const { hcArgv } = await import('./dctr-host.mjs')
const STATE = path.join(import.meta.dirname, 'dctr-state.mjs')
const { modeFile, takeRunLock, releaseRunLock, ownsRunLock, RUN_LOCK_GATE_MS: GATE_MS } = await import(STATE)
const WATCH = path.join(import.meta.dirname, 'dctr-lanewatch.mjs')

const kickoff = (h) => `# memory\n\n## Next Session Kickoff\n\nhandoff: ${h} | state: open\n`
let n = 0
/** A run in a git repo named `fxrepo-<n>`, one worktree per role with a kickoff chain to its record, lane.log naming
 *  each role's pane, and the shim playing those panes. */
function fixture(roles) {
  const dir = path.join(tmp, `f${++n}`), repo = path.join(dir, `fxrepo-${n}`)
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
  const run = path.join(repo, '.doctrine/records/orchestrate'); fs.mkdirSync(run, { recursive: true })
  const fx = { dir, repo, run, record: {}, pane: {}, wt: {} }
  const panes = {}, lines = []
  let i = 0
  for (const [r, p] of Object.entries(roles)) {
    const wt = path.join(dir, `wt-${r}`), pane = p.pane || `w1:p${++i}`
    write(path.join(wt, 'SESSION_MEMORY.md'), kickoff('docs/handoffs/h.md'))
    write(path.join(wt, 'docs/handoffs/h.md'), `record: docs/records/${r}.md\n`)
    fx.record[r] = path.join(wt, 'docs/records', `${r}.md`); write(fx.record[r], p.record ?? '- State: Open\n')
    fx.pane[r] = pane; fx.wt[r] = wt
    panes[pane] = { session: p.session === undefined ? `S-${r}` : p.session, status: 'idle', ...p.shim }
    lines.push(`2026-11-09T09:00:00Z orchestrator create ${r} ${pane} ${wt} cd ${wt} && env DCTR_ROLE=${r} claude`)
  }
  write(path.join(run, 'lane.log'), lines.join('\n') + '\n')
  write(path.join(dir, 'shim.json'), JSON.stringify({ panes }))
  write(path.join(dir, 'shim.log'), '')
  return fx
}
/** A run lock as takeRunLock writes it, naming `pid`, and the pid one names, or null. */
const lockText = (pid, token = '') => `pid ${pid}\nns -\ntoken ${token}\n`
const lockPid = (f) => { try { return /^pid (\d+)\n/.exec(fs.readFileSync(f, 'utf8'))?.[1] ?? null } catch { return null } }
const setShimTop = (fx, patch) => { const f = path.join(fx.dir, 'shim.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), ...patch })) }
const shimLog = (fx) => fs.readFileSync(path.join(fx.dir, 'shim.log'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const polls = (fx, w, k = 1) => { process.env.SHIM_DIR = fx.dir; for (let j = 0; j < k; j++) w.poll() }
const watcher = (fx) => { process.env.SHIM_DIR = fx.dir; fx.out = ''; return createWatcher(fx.run, { plugin: '/plugin', out: (s) => { fx.out += s } }) }
// A row is what a terminal shows between newlines: the text after its last carriage return.
const paneRows = (out) => out.split('\n').map((p) => p.slice(p.lastIndexOf('\r') + 1)).filter(Boolean)
const readOr = (f, d = '') => { try { return fs.readFileSync(f, 'utf8') } catch { return d } }
const envOf = (f) => (fs.existsSync(f) ? Object.fromEntries(fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {})
const RESET = '2026-11-09T12:00:00Z'
const limLine = (i, r, kind, field) => `2026-11-09T04:00:0${i}.000Z ${r} ${kind} ${field}`

const SCRUBBED = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DCTR_|HERDR_|SHIM_|HC_|TERM_PROGRAM)/.test(k)))
// A call naming a pane runs in a herdr TUI pane, so start reads it (herdrPane), whatever terminal runs the suite.
const TUI = { HERDR_ENV: '1', TERM_PROGRAM: 'herdr' }
function proc(args, env, cwd = tmp) {
  return new Promise((resolve, reject) => {
    const c = own(spawn(process.execPath, [WATCH, ...args], { cwd, env: { ...SCRUBBED, ...(env.HERDR_PANE_ID ? TUI : {}), ...env }, stdio: ['ignore', 'pipe', 'pipe'] }))
    let o = '', e = ''
    c.stdout.on('data', (d) => { o += d }); c.stderr.on('data', (d) => { e += d })
    c.on('error', reject)
    const kill = setTimeout(() => c.kill('SIGKILL'), 20000)
    c.on('close', (code) => { clearTimeout(kill); resolve({ code, out: o, err: e.trim() }) })
  })
}

// ---------------------------------------------------------------- start, stop, single instance, containment

// E15-D244, D248, D162.
let st, rStart, T2, envLog, startPath
test('clause 2q: start in a herdr TUI pane w0:p0: exit 0, a create line laneOf reads as pane w0:p0, the checkout and caller orchestrator, and a launch file setting DCTR_ROLE orchestrator', async () => {
  st = fixture({})
  T2 = path.join(tmp, 'T2'); fs.mkdirSync(T2)
  const nodeShimDir = path.join(tmp, 'nodeshim'); envLog = path.join(tmp, 'node-env.log')
  write(path.join(nodeShimDir, 'node'), `#!/bin/sh\nenv > ${envLog}\nexec ${process.execPath} "$@"\n`); fs.chmodSync(path.join(nodeShimDir, 'node'), 0o755)
  startPath = `${nodeShimDir}:${bin}:/usr/bin:/bin`
  rStart = await proc(['start'], { DCTR_ROLE: 'orchestrator', DCTR_CALLER: 'orchestrator', DCTR_RUN: st.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: startPath, TMPDIR: T2, SHIM_DIR: st.dir }, st.repo)
  const orch = laneOf(fs.readFileSync(path.join(st.run, 'lane.log'), 'utf8'), 'orchestrator')
  const d = JSON.stringify([rStart, orch])
  assert.equal(rStart.code, 0, d)
  assert.equal(orch?.pane, 'w0:p0', d)
  assert.equal(orch?.worktree, st.repo, d)
  assert.equal(orch?.caller, 'orchestrator', d)
  assert.match(readOr(path.join(st.run, 'launch', 'orchestrator.sh')), /DCTR_ROLE='?orchestrator'? /, d)
})
test('clause 2r: that start: <run>/tmpdir holds its TMPDIR', () => {
  need('clause 2q', 'its start, st and T2')
  assert.ok(fs.existsSync(path.join(st.run, 'tmpdir')), JSON.stringify(rStart))
  assert.equal(fs.readFileSync(path.join(st.run, 'tmpdir'), 'utf8'), T2)
})
test('clause 2s: that start\'s pane command, run in a fresh environment: node gets DCTR_CALLER=watcher and the start call\'s DCTR_RUN, PATH and TMPDIR, and the watcher holds the lock; then stop', async () => {
  need('clause 2q', 'its start, st, envLog, startPath and T2')
  const paneCmd = shimLog(st).find((e) => e.argv[0] === 'pane' && e.argv[1] === 'run')?.argv[3]
  const nodeEnv = envOf(envLog)
  const stHolder = lockPid(path.join(st.run, 'lanewatch.lock'))
  const d = JSON.stringify([paneCmd, nodeEnv, stHolder])
  await proc(['stop'], { DCTR_RUN: st.run, PATH: startPath, TMPDIR: T2, SHIM_DIR: st.dir })
  assert.ok(Boolean(paneCmd), d)
  assert.equal(nodeEnv.DCTR_CALLER, 'watcher', d)
  assert.equal(nodeEnv.DCTR_RUN, st.run, d)
  assert.equal(nodeEnv.PATH, startPath, d)
  assert.equal(nodeEnv.TMPDIR, T2, d)
  assert.match(stHolder ?? '', /^\d+$/, d)
})

// r2-F1: a herdr-core reader finds a session under the config dir its launch line pinned, and the pane does not inherit it.
test('that start carries its CLAUDE_CONFIG_DIR: <run>/lanewatch.sh sets it, node in the pane\'s fresh environment gets it, and <run>/configdir holds it (r2-F1)', () => {
  need('clause 2q', 'its start, st and envLog')
  const d = JSON.stringify([rStart, readOr(path.join(st.run, 'lanewatch.sh'))])
  assert.ok(readOr(path.join(st.run, 'lanewatch.sh')).includes(` CLAUDE_CONFIG_DIR=${shq(CFG)} `), d)
  assert.equal(envOf(envLog).CLAUDE_CONFIG_DIR, CFG, d)
  assert.equal(readOr(path.join(st.run, 'configdir'), null), CFG, d)
})
// r3-P1: wake-all, run from any shell, builds the host the run's start ran in from <run>/host.
test('that start in a herdr TUI pane writes <run>/host holding herdr (r3-P1)', () => {
  need('clause 2q', 'its start and st')
  assert.equal(readOr(path.join(st.run, 'host'), null), 'herdr', JSON.stringify(rStart))
})
test('clause 3 for r2-F1, without start: that start ran with CLAUDE_CONFIG_DIR set to CFG, and the shim runs a pane line in an environment holding no CLAUDE_CONFIG_DIR', () => {
  assert.equal(SCRUBBED.CLAUDE_CONFIG_DIR, CFG)
  const dir = path.join(tmp, 'cfgproof'); write(path.join(dir, 'shim.json'), '{"panes":{}}'); write(path.join(dir, 'shim.log'), '')
  const out = path.join(dir, 'env.out')
  spawnSync(path.join(bin, 'herdr'), ['pane', 'run', 'w9:p9', `env > ${shq(out)}.t && mv ${shq(out)}.t ${shq(out)}`], { env: { ...process.env, SHIM_DIR: dir, CLAUDE_CONFIG_DIR: CFG }, timeout: 10000 })
  for (let t = 0; t < 100 && !fs.existsSync(out); t++) sleep(50)
  const env = envOf(out)
  assert.equal(env.SHIM_DIR, dir)
  assert.equal(env.CLAUDE_CONFIG_DIR, undefined)
})

// E15-D8: one watcher per run.
test('clause 2t: a watcher running, then a second watcher and a second start: each non-zero, the first still alive, stop exit 0 ending it, the lock gone, and no tab call', async () => {
  const single = fixture({ a: {} })
  const watchEnv = { DCTR_RUN: single.run, PATH: `${bin}:${process.env.PATH}`, TMPDIR: T, SHIM_DIR: single.dir }
  const first = own(spawn(process.execPath, [WATCH], { env: { ...SCRUBBED, ...watchEnv }, stdio: 'ignore' }))
  const lock = path.join(single.run, 'lanewatch.lock')
  for (let t = 0; t < 100 && !fs.existsSync(lock); t++) sleep(50)
  const rSecond = await proc([], watchEnv)
  const rStart2 = await proc(['start'], { ...watchEnv, DCTR_ROLE: 'orchestrator', HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0' }, single.repo)
  const firstAlive = first.exitCode === null
  const firstExit = new Promise((r) => first.on('exit', (code, sig) => r([code, sig])))
  const rStop = await proc(['stop'], watchEnv)
  const stopped = await Promise.race([firstExit, new Promise((r) => setTimeout(() => r('still running'), 5000))])
  if (first.exitCode === null) first.kill('SIGKILL')
  const d = JSON.stringify([rSecond, rStart2, firstAlive, rStop, stopped])
  assert.notEqual(rSecond.code, 0, d)
  assert.notEqual(rStart2.code, 0, d)
  assert.ok(firstAlive, d)
  assert.equal(rStop.code, 0, d)
  assert.ok(Array.isArray(stopped), d)
  assert.ok(!fs.existsSync(lock), d)
  assert.ok(!shimLog(single).some((e) => e.argv[0] === 'tab'), d)
})

// E15-D112: containment.
test('clause 2u: contained (DCTR_VIEW_REQUEST_DIR set): start and the watcher each non-zero, no shim call, no tmpdir', async () => {
  const cont = fixture({ a: {} })
  const contEnv = { DCTR_RUN: cont.run, PATH: `${bin}:${process.env.PATH}`, TMPDIR: T, SHIM_DIR: cont.dir, DCTR_VIEW_REQUEST_DIR: path.join(cont.dir, 'vr'), DCTR_ROLE: 'orchestrator', HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0' }
  const rc1 = await proc(['start'], contEnv, cont.repo), rc2 = await proc([], contEnv)
  const d = JSON.stringify([rc1, rc2, shimLog(cont)])
  assert.notEqual(rc1.code, 0, d)
  assert.notEqual(rc2.code, 0, d)
  assert.equal(shimLog(cont).length, 0, d)
  assert.ok(!fs.existsSync(path.join(cont.run, 'tmpdir')), d)
})

// herdr-core, measured 2026-11-21: a core first started from a herdr TUI pane hands that pane's HERDR_* to every terminal it runs.
const CORE = { HC_TERMINAL_ID: 't17', TERM_PROGRAM: 'ghostty', HERDR_ENV: '1', HERDR_PANE_ID: 'w2Z:p1', HERDR_WORKSPACE_ID: 'w2Z' }
// herdr-core's CLIs, herdr-app and hc, are hooks/dctr-host.fake.mjs, in a bin of their own; its model holds space S1 whose
// tab T1 holds the orchestrator's terminal t17, and runs each created tab's argv as Herdr.app would.
const coreBin = path.join(tmp, 'corebin')
for (const name of ['herdr-app', 'hc']) {
  write(path.join(coreBin, name), `#!/bin/sh\nexec ${shq(process.execPath)} ${shq(path.join(import.meta.dirname, 'dctr-host.fake.mjs'))} "$0" "$@"\n`)
  fs.chmodSync(path.join(coreBin, name), 0o755)
}
function coreFake(dir, exec = true) {
  const f = { state: path.join(dir, 'core.json'), calls: path.join(dir, 'core.calls') }
  write(f.state, JSON.stringify({ n: 1000, exec, splitFocuses: false, focus: { tab: 'T1', pane: 'P1' },
    spaces: [{ id: 'S1', name: 'proj', tabs: [{ id: 'T1', name: '1', panes: [{ pane: 'P1', terminal: 't17' }] }] }], terminals: { t17: 'live' } }))
  write(f.calls, '')
  f.env = { DCTR_FAKE_STATE: f.state, DCTR_FAKE_CALLS: f.calls, DCTR_FAKE_OWNER: String(process.pid) }
  f.log = () => fs.readFileSync(f.calls, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  return f
}
let core, coreFx, rCore, coreCalls
test('clause 2u2: start in herdr-core (terminal t17 in space S1) with the leaked HERDR_*: exit 0, one herdr-app tab.new in S1 named dctr · watcher whose argv runs sh <run>/lanewatch.sh, no hc send and no herdr tab or pane run call, the watcher holding the lock, tmpdir written and a create line naming t17', async () => {
  core = fixture({})
  coreFx = coreFake(core.dir)
  const env = { DCTR_ROLE: 'orchestrator', DCTR_CALLER: 'orchestrator', DCTR_RUN: core.run, PATH: `${coreBin}:${bin}:${process.env.PATH}`, TMPDIR: T, SHIM_DIR: core.dir, ...coreFx.env, ...CORE }
  rCore = await proc(['start'], env, core.repo)
  coreCalls = coreFx.log()
  const holder = lockPid(path.join(core.run, 'lanewatch.lock'))
  const orch = laneOf(readOr(path.join(core.run, 'lane.log')), 'orchestrator')
  const tabNew = coreCalls.filter((c) => c.bin === 'herdr-app' && c.args[1] === 'tab.new')
  const startShim = shimLog(core).filter((e) => e.argv[0] === 'tab' || e.argv[1] === 'run')
  await proc(['stop'], env)
  // The watcher's tab keeps the shell hcArgv ends in; closing the tab ends it.
  const made = JSON.parse(readOr(coreFx.state, '{"spaces":[]}')).spaces.flatMap((x) => x.tabs).find((t) => t.name === 'dctr · watcher')
  if (made) spawnSync(path.join(coreBin, 'herdr-app'), ['do', 'tab.close', '--id', made.id], { env: { ...process.env, ...coreFx.env }, timeout: 10000 })
  const d = JSON.stringify([rCore, coreCalls, startShim, holder, orch])
  assert.equal(rCore.code, 0, d)
  assert.deepStrictEqual(tabNew.map((c) => c.args), [['do', 'tab.new', '--space', 'S1', '--name', 'dctr · watcher', '--folder', core.repo, '--argv', JSON.stringify(hcArgv(core.repo, `sh ${shq(path.join(core.run, 'lanewatch.sh'))}`)), '--focus', 'false']], d)
  assert.ok(!coreCalls.some((c) => c.bin === 'hc' && c.args[0] === 'send'), d)
  assert.deepStrictEqual(startShim, [], d)
  assert.match(holder ?? '', /^\d+$/, d)
  assert.equal(fs.readFileSync(path.join(core.run, 'tmpdir'), 'utf8'), T, d)
  assert.equal(orch?.pane, 't17', d)
  assert.equal(orch?.worktree, core.repo, d)
  assert.equal(orch?.caller, 'orchestrator', d)
})
test('that herdr-core start writes <run>/host holding herdr-core (r3-P1)', () => {
  need('clause 2u2', 'its start and core')
  assert.equal(readOr(path.join(core.run, 'host'), null), 'herdr-core', JSON.stringify(rCore))
})
test('clause 2u3: a herdr-core start whose terminal herdr-app ls does not list (HC_TERMINAL_ID t99): non-zero naming the terminal, no tab.new, no tmpdir and no create line', async () => {
  const lost = fixture({}), fake = coreFake(lost.dir)
  const r = await proc(['start'], { DCTR_ROLE: 'orchestrator', DCTR_RUN: lost.run, PATH: `${coreBin}:${bin}:${process.env.PATH}`, TMPDIR: T, SHIM_DIR: lost.dir, ...fake.env, ...CORE, HC_TERMINAL_ID: 't99' }, lost.repo)
  const d = JSON.stringify([r, fake.log()])
  assert.notEqual(r.code, 0, d)
  assert.match(r.err, /HC_TERMINAL_ID t99/, d)
  assert.ok(!fake.log().some((c) => c.args[1] === 'tab.new'), d)
  assert.ok(!fs.existsSync(path.join(lost.run, 'tmpdir')), d)
  assert.ok(!laneOf(readOr(path.join(lost.run, 'lane.log')), 'orchestrator'), d)
})
test('clause 3u3: without start: the fake lists t17 under S1, and answers a tab.new in S1 with a tab and a terminal whose pane holds the argv given', () => {
  const dir = path.join(tmp, 'core-proof'); fs.mkdirSync(dir)
  const fake = coreFake(dir, false), env = { ...process.env, ...fake.env }
  const ls = spawnSync(path.join(coreBin, 'herdr-app'), ['ls'], { encoding: 'utf8', env, timeout: 10000 })
  const spaces = JSON.parse(ls.stdout).spaces
  assert.equal(spaces[0].id, 'S1')
  assert.ok(spaces[0].tabs.some((t) => t.terminals.some((x) => x.terminal === 't17')))
  const argv = hcArgv('/w', 'sh /r/lanewatch.sh')
  const made = JSON.parse(spawnSync(path.join(coreBin, 'herdr-app'), ['do', 'tab.new', '--space', 'S1', '--name', 'n', '--folder', '/w', '--argv', JSON.stringify(argv), '--focus', 'false'], { encoding: 'utf8', env, timeout: 10000 }).stdout)
  assert.equal(typeof made.terminal, 'string')
  const tab = JSON.parse(fs.readFileSync(fake.state, 'utf8')).spaces[0].tabs.find((t) => t.id === made.tab)
  assert.deepStrictEqual(tab?.panes[0]?.argv, argv)
})
test('clause 3u2: without start: the herdr-core env carries HC_TERMINAL_ID, TERM_PROGRAM ghostty and the leaked HERDR_ENV=1, pane and workspace, and overrides the TUI env proc adds for a pane', () => {
  assert.ok(Boolean(CORE.HC_TERMINAL_ID))
  assert.notEqual(CORE.TERM_PROGRAM, 'herdr')
  assert.equal(CORE.HERDR_ENV, '1')
  assert.ok(Boolean(CORE.HERDR_PANE_ID))
  assert.ok(Boolean(CORE.HERDR_WORKSPACE_ID))
  assert.equal(({ ...TUI, ...CORE }).TERM_PROGRAM, 'ghostty')
})

// ---------------------------------------------------------------- round-1 repairs

test('clause 2ad: two starts at once: one exits 0 and one non-zero, one create line and one tab call between them', async () => {
  const duo = fixture({})
  const duoEnv = { DCTR_ROLE: 'orchestrator', DCTR_RUN: duo.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: `${bin}:${path.dirname(process.execPath)}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: duo.dir }
  const duoR = await Promise.all([proc(['start'], duoEnv, duo.repo), proc(['start'], duoEnv, duo.repo)])
  const creates = fs.readFileSync(path.join(duo.run, 'lane.log'), 'utf8').split('\n').filter((l) => / create orchestrator /.test(l))
  const tabs = shimLog(duo).filter((e) => e.argv[0] === 'tab').length
  await proc(['stop'], duoEnv)
  const d = JSON.stringify([duoR, creates.length, tabs])
  assert.equal(duoR.filter((r) => r.code === 0).length, 1, d)
  assert.equal(creates.length, 1, d)
  assert.equal(tabs, 1, d)
})

test('clause 2ae: start from a checkout whose path holds a space, and one holding a tab: each non-zero, no tmpdir and no lane.log in the spaced run, and no shim call', async () => {
  const spaced = path.join(tmp, 'with space', 'repo'); fs.mkdirSync(path.join(spaced, '.git'), { recursive: true })
  const spacedRun = path.join(spaced, '.doctrine/records/orchestrate')
  write(path.join(tmp, 'spaced-shim', 'shim.json'), JSON.stringify({ panes: {} })); write(path.join(tmp, 'spaced-shim', 'shim.log'), '')
  const tabbed = path.join(tmp, 'with\ttab', 'repo'); fs.mkdirSync(path.join(tabbed, '.git'), { recursive: true })
  const rTabbed = await proc(['start'], { DCTR_ROLE: 'orchestrator', DCTR_RUN: path.join(tabbed, '.doctrine/records/orchestrate'), HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: path.join(tmp, 'spaced-shim') }, tabbed)
  const rSpaced = await proc(['start'], { DCTR_ROLE: 'orchestrator', DCTR_RUN: spacedRun, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: path.join(tmp, 'spaced-shim') }, spaced)
  const d = JSON.stringify([rSpaced, rTabbed])
  assert.notEqual(rSpaced.code, 0, d)
  assert.notEqual(rTabbed.code, 0, d)
  assert.ok(!fs.existsSync(path.join(spacedRun, 'tmpdir')), d)
  assert.ok(!fs.existsSync(path.join(spacedRun, 'lane.log')), d)
  assert.equal(fs.readFileSync(path.join(tmp, 'spaced-shim', 'shim.log'), 'utf8'), '', d)
})

// WN3: stop signals only a watcher.
let rImp, impAlive, imposter, sleeperPid
test('clause 2af2: stop on a fresh lock whose pid has exited: exit 0 and the lock removed', async () => {
  imposter = fixture({ a: {} })
  const sleeper = own(spawn('sleep', ['30'], { stdio: 'ignore' }))
  sleeperPid = sleeper.pid
  write(path.join(imposter.run, 'lanewatch.lock'), lockText(sleeper.pid))
  const oldAt = (Date.now() - 10 * POLL_MS) / 1000; fs.utimesSync(path.join(imposter.run, 'lanewatch.lock'), oldAt, oldAt)
  rImp = await proc(['stop'], { DCTR_RUN: imposter.run, PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: imposter.dir })
  sleep(200)
  impAlive = sleeper.exitCode === null && sleeper.signalCode === null
  sleeper.kill('SIGKILL')
  const deadHolder = fixture({ a: {} })
  write(path.join(deadHolder.run, 'lanewatch.lock'), lockText(spawnSync('true', { timeout: 10000 }).pid))
  const rDeadStop = await proc(['stop'], { DCTR_RUN: deadHolder.run, PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: deadHolder.dir })
  assert.equal(rDeadStop.code, 0, JSON.stringify(rDeadStop))
  assert.ok(!fs.existsSync(path.join(deadHolder.run, 'lanewatch.lock')), JSON.stringify(rDeadStop))
})
test('clause 2af: stop on a live pid whose lock was last renewed ten polls ago: that process lives on, stop non-zero, and the lock still names it', () => {
  need('clause 2af2', 'its stop on the imposter lock, rImp, impAlive and sleeperPid')
  const d = JSON.stringify([rImp, impAlive])
  assert.ok(impAlive, d)
  assert.notEqual(rImp.code, 0, d)
  assert.equal(lockPid(path.join(imposter.run, 'lanewatch.lock')), String(sleeperPid), d)
})

// ---------------------------------------------------------------- round-2 repairs

// WB15: herdr refuses a typed line over 1024 bytes, and the shim does too; a start whose PATH is longer still starts.
const LONG = `${bin}:${path.dirname(process.execPath)}:/usr/bin:/bin:${Array.from({ length: 12 }, (_, i) => `/nonexistent/${'x'.repeat(100)}${i}`).join(':')}`
test('clause 2aj: start with a PATH over 1024 bytes: exit 0, one pane run line, not refused, under 1024 bytes, and the watcher it ran holds the lock', async () => {
  const longPath = fixture({})
  const longEnv = { DCTR_ROLE: 'orchestrator', DCTR_RUN: longPath.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: LONG, TMPDIR: T, SHIM_DIR: longPath.dir }
  const rLong = await proc(['start'], longEnv, longPath.repo)
  const longRun = shimLog(longPath).filter((e) => e.argv[1] === 'run')
  const longHolder = lockPid(path.join(longPath.run, 'lanewatch.lock'))
  await proc(['stop'], longEnv)
  const d = JSON.stringify([rLong, longRun, longHolder])
  assert.ok(Buffer.byteLength(LONG) > 1024, d)
  assert.equal(rLong.code, 0, d)
  assert.equal(longRun.length, 1, d)
  assert.ok(!longRun[0].failed, d)
  assert.ok(Buffer.byteLength(longRun[0].argv[3]) < 1024, d)
  assert.match(longHolder ?? '', /^\d+$/, d)
})

test('clause 2ak: start whose pane run fails: exit 1, one stderr line naming pane_send_failed, the last call tab close w5:t5, no lock, start lock or tmpdir, and no create line', async () => {
  const failing = fixture({})
  setShimTop(failing, { failRun: true })
  const failEnv = { DCTR_ROLE: 'orchestrator', DCTR_RUN: failing.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: failing.dir }
  const rFail = await proc(['start'], failEnv, failing.repo)
  const failCalls = shimLog(failing).map((e) => e.argv.slice(0, 3).join(' '))
  const failLeft = ['lanewatch.lock', 'lanewatch.start.lock', 'tmpdir'].filter((f) => fs.existsSync(path.join(failing.run, f)))
  const d = JSON.stringify([rFail, failCalls, failLeft])
  assert.equal(rFail.code, 1, d)
  assert.equal(rFail.err.split('\n').length, 1, d)
  assert.match(rFail.err, /^dctr-lanewatch: .*pane_send_failed/, d)
  assert.equal(failCalls.at(-1), 'tab close w5:t5', d)
  assert.equal(failLeft.length, 0, d)
  assert.doesNotMatch(fs.readFileSync(path.join(failing.run, 'lane.log'), 'utf8'), / create orchestrator /, d)
})

test('clause 2aq: start whose watcher never takes the lock (no node on the pane\'s PATH): exit 1, one line saying it did not take, the last call tab close w5:t5, no lock, start lock or tmpdir, and no create line', async () => {
  const noNode = fixture({}), emptyDir = path.join(tmp, 'empty-path'); fs.mkdirSync(emptyDir)
  const noNodeEnv = { DCTR_ROLE: 'orchestrator', DCTR_RUN: noNode.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: `${bin}:${emptyDir}`, TMPDIR: T, SHIM_DIR: noNode.dir }
  const rNoNode = await proc(['start'], noNodeEnv, noNode.repo)
  const noNodeLeft = ['lanewatch.lock', 'lanewatch.start.lock', 'tmpdir'].filter((f) => fs.existsSync(path.join(noNode.run, f)))
  const d = JSON.stringify([rNoNode, noNodeLeft])
  assert.equal(rNoNode.code, 1, d)
  assert.equal(rNoNode.err.split('\n').length, 1, d)
  assert.match(rNoNode.err, /did not take/, d)
  assert.equal(shimLog(noNode).at(-1)?.argv.join(' '), 'tab close w5:t5', d)
  assert.equal(noNodeLeft.length, 0, d)
  assert.doesNotMatch(fs.readFileSync(path.join(noNode.run, 'lane.log'), 'utf8'), / create orchestrator /, d)
})

test('clause 2ar: stop on a holder that takes 1.5 s to release after its signal: exit 0, and the lock gone when it returns', async () => {
  const slowExit = fixture({})
  const slowLock = path.join(slowExit.run, 'lanewatch.lock')
  const slowHolder = own(spawn(process.execPath, ['-e', `const fs = require('fs'); fs.writeFileSync(${JSON.stringify(slowLock)}, 'pid ' + process.pid + '\\nns -\\ntoken \\n')
process.on('SIGTERM', () => setTimeout(() => { fs.rmSync(${JSON.stringify(slowLock)}); process.exit(0) }, 1500)); setInterval(() => {}, 1000)`], { stdio: 'ignore' }))
  for (let t = 0; t < 100 && !lockPid(slowLock); t++) sleep(50)
  const rSlow = await proc(['stop'], { DCTR_RUN: slowExit.run, PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: slowExit.dir })
  const slowGone = !fs.existsSync(slowLock)
  slowHolder.kill('SIGKILL')
  assert.equal(rSlow.code, 0, JSON.stringify([rSlow, slowGone]))
  assert.ok(slowGone, JSON.stringify([rSlow, slowGone]))
})

// ---------------------------------------------------------------- round-3 repairs: the run lock's own cases (WB37, M3, WB30)

const lockState = {}
test('clause 2av: a dead holder\'s lock taken and released, then a second dead holder\'s lock: both taken, the second owned, no .break gate left', async () => {
  const dir = path.join(tmp, 'runlock'); fs.mkdirSync(dir)
  const lk = path.join(dir, 'r.lock'), dead = () => String(spawnSync('true', { timeout: 10000 }).pid)
  Object.assign(lockState, { lk, dead })
  write(lk, lockText(dead())); const first = takeRunLock(lk); releaseRunLock(lk)
  write(lk, lockText(dead())); const second = takeRunLock(lk); const secondOwns = ownsRunLock(lk); releaseRunLock(lk)
  const d = JSON.stringify([first, second, secondOwns])
  assert.equal(first, true, d)
  assert.equal(second, true, d)
  assert.equal(secondOwns, true, d)
  assert.ok(!fs.existsSync(`${lk}.break`), d)
})
test('clause 2aw: a lock whose holder names another pid namespace, its pid dead here: not taken, and the lock still names that namespace', async () => {
  need('clause 2av', 'lockState.lk and lockState.dead')
  const { lk, dead } = lockState
  write(lk, `pid ${dead()}\nns pid:[elsewhere]@1\ntoken \n`)
  const foreign = takeRunLock(lk)
  const text = fs.readFileSync(lk, 'utf8')
  fs.rmSync(lk)
  assert.equal(foreign, false, text)
  assert.match(text, /elsewhere/)
})
test('clause 2bb: a dead holder\'s lock behind a .break gate older than its limit: the first take false, the second true', async () => {
  need('clause 2av', 'lockState.lk and lockState.dead')
  need('clause 2aw', 'its foreign lock removed')
  const { lk, dead } = lockState
  // WB30's bound: taken through takeRunLock, so it carries this process's pid namespace on any host (WB45).
  const tookOwn = takeRunLock(lk); const oldT = (Date.now() - 10 * POLL_MS) / 1000; fs.utimesSync(lk, oldT, oldT)
  const mine = ownsRunLock(lk), renewed = Date.now() - fs.statSync(lk).mtimeMs < 5000
  write(lk, lockText(own(spawn('sleep', ['5'])).pid))
  let polled = 0
  // Bounded: a holds() that never turns false fails the test after three polls instead of looping for ever.
  let asked = 0
  await lanewatch.watch({ poll: () => { polled += 1 } }, async () => {}, () => (++asked <= 3 && ownsRunLock(lk)))
  Object.assign(lockState, { tookOwn, mine, renewed, polled })
  // A gate older than its limit is a breaker that died: the take that finds it removes it and refuses, the next breaks.
  write(lk, lockText(dead())); fs.mkdirSync(`${lk}.break`); const oldG = (Date.now() - 2 * 60000) / 1000; fs.utimesSync(`${lk}.break`, oldG, oldG)
  const throughOld = [takeRunLock(lk), takeRunLock(lk)]; releaseRunLock(lk)
  assert.deepEqual(throughOld, [false, true])
})
test('clause 2ax: a lock this process took, aged ten polls: ownsRunLock true and renews it; once the lock names a live sleep, watch polls zero times', () => {
  need('clause 2bb', 'lockState.tookOwn, mine, renewed and polled')
  const { tookOwn, mine, renewed, polled } = lockState
  const d = JSON.stringify([tookOwn, mine, renewed, polled])
  assert.equal(tookOwn, true, d)
  assert.equal(mine, true, d)
  assert.equal(renewed, true, d)
  assert.equal(polled, 0, d)
})

// WB30: a running watcher whose lock comes to name another holder ends at its next poll.
const lost = {}
test('clause 2ba: a running watcher whose lock comes to name another live holder after its first status row: exit 0 within one poll, says it no longer names this watcher, and leaves that holder\'s lock', async () => {
  // stdout and stderr share one file, as they share the pane, so it holds what the pane shows in the order it shows it.
  const fx = fixture({ a: {} }), llock = path.join(fx.run, 'lanewatch.lock'), paneFile = path.join(fx.dir, 'pane.out')
  const paneFd = fs.openSync(paneFile, 'w')
  const w = own(spawn(process.execPath, [WATCH], { env: { ...SCRUBBED, DCTR_RUN: fx.run, PATH: `${bin}:${process.env.PATH}`, TMPDIR: T, SHIM_DIR: fx.dir }, stdio: ['ignore', paneFd, paneFd] }))
  fs.closeSync(paneFd)
  const paneText = () => readOr(paneFile)
  const ended = new Promise((r) => w.on('exit', (code) => r(code)))
  // The lock is taken away only once the watcher has written its first status row.
  for (let t = 0; t < 200 && !/last poll /.test(paneText()); t++) sleep(50)
  lost.statusFirst = /last poll /.test(paneText())
  const other = own(spawn('sleep', ['60']))
  write(llock, lockText(other.pid))
  const code = await Promise.race([ended, new Promise((r) => setTimeout(() => r('still running'), POLL_MS + 10000))])
  if (w.exitCode === null) w.kill('SIGKILL')
  const left = lockPid(llock)
  other.kill()
  lost.werr = paneText()
  const d = JSON.stringify([code, lost.werr, left])
  assert.equal(code, 0, d)
  assert.match(lost.werr, /no longer names this watcher/, d)
  assert.equal(left, String(other.pid), d)
})
test('clause 2ba2: that watcher\'s ending line, after a status row, starts a row of its own beginning `dctr-lanewatch: ` and holding no status text', () => {
  need('clause 2ba', 'lost.statusFirst and lost.werr')
  const endRow = paneRows(lost.werr).find((r) => /no longer names this watcher/.test(r))
  const d = JSON.stringify([lost.statusFirst, endRow, lost.werr])
  assert.ok(lost.statusFirst, d)
  assert.ok(endRow !== undefined, d)
  assert.ok(endRow.startsWith('dctr-lanewatch: '), d)
  assert.ok(!endRow.includes('last poll'), d)
})

test('clause 2ay: start whose own watcher never runs (no node on its PATH) while a watcher launched directly takes the lock during its wait: exit 1, says it did not take, and no create line', async () => {
  const twin = fixture({}), emptyDir2 = path.join(tmp, 'empty-path-2'); fs.mkdirSync(emptyDir2)
  const twinEnv = { DCTR_ROLE: 'orchestrator', DCTR_RUN: twin.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: `${bin}:${emptyDir2}`, TMPDIR: T, SHIM_DIR: twin.dir }
  const started = proc(['start'], twinEnv, twin.repo)
  sleep(1500)
  const direct = own(spawn(process.execPath, [WATCH], { env: { ...SCRUBBED, DCTR_RUN: twin.run, PATH: `${bin}:${process.env.PATH}`, TMPDIR: T, SHIM_DIR: twin.dir }, stdio: 'ignore' }))
  const rTwin = await started
  direct.kill('SIGKILL')
  assert.equal(rTwin.code, 1, JSON.stringify(rTwin))
  assert.match(rTwin.err, /did not take/, JSON.stringify(rTwin))
  assert.doesNotMatch(fs.readFileSync(path.join(twin.run, 'lane.log'), 'utf8'), / create orchestrator /)
})

test('clause 2az: stop on a dead holder\'s lock behind a fresh .break gate: exit 1, says the lock is left, says nothing removed, and the lock stays', async () => {
  const gated = fixture({})
  const glock = path.join(gated.run, 'lanewatch.lock')
  write(glock, lockText(spawnSync('true', { timeout: 10000 }).pid)); fs.mkdirSync(`${glock}.break`)
  const rGated = await proc(['stop'], { DCTR_RUN: gated.run, PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: gated.dir })
  const d = JSON.stringify(rGated)
  assert.equal(rGated.code, 1, d)
  assert.match(rGated.err, /left/, d)
  assert.doesNotMatch(rGated.out, /removed/, d)
  assert.ok(fs.existsSync(glock), d)
})

test('start whose tab create reply names no pane: exit 1, one stderr line saying no pane was made, the last call tab close w5:t5, no lock, start lock or tmpdir, and no create line; the shim, asked without start, answers that tab create with tab w5:t5 and no root_pane', async () => {
  const paneless = fixture({})
  setShimTop(paneless, { noPane: true })
  const env = { DCTR_ROLE: 'orchestrator', DCTR_RUN: paneless.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: `${bin}:/usr/bin:/bin`, TMPDIR: T, SHIM_DIR: paneless.dir }
  const r = await proc(['start'], env, paneless.repo)
  const calls = shimLog(paneless).map((e) => e.argv.slice(0, 3).join(' '))
  const left = ['lanewatch.lock', 'lanewatch.start.lock', 'tmpdir'].filter((f) => fs.existsSync(path.join(paneless.run, f)))
  const reply = spawnSync(path.join(bin, 'herdr'), ['tab', 'create'], { encoding: 'utf8', env: { ...SCRUBBED, SHIM_DIR: paneless.dir }, timeout: 10000 })
  const d = JSON.stringify([r, calls, left, reply.stdout])
  assert.equal(r.code, 1, d)
  assert.equal(r.err, 'dctr-lanewatch: no pane was made for the watcher', d)
  assert.equal(calls.at(-1), 'tab close w5:t5', d)
  assert.deepEqual(left, [], d)
  assert.doesNotMatch(fs.readFileSync(path.join(paneless.run, 'lane.log'), 'utf8'), / create orchestrator /, d)
  assert.deepEqual(JSON.parse(reply.stdout), { result: { tab: { tab_id: 'w5:t5' } } }, d)
})

test('clearDeadLock on a live sleep\'s lock: alive, the lock unchanged; on a dead holder\'s lock: removed, no lock; on a dead holder\'s lock behind a fresh .break gate: left, the lock unchanged', () => {
  const dir = path.join(tmp, 'cleardead'); fs.mkdirSync(dir)
  const lk = path.join(dir, 'r.lock'), sleeper = own(spawn('sleep', ['30'])), deadText = lockText(spawnSync('true', { timeout: 10000 }).pid)
  write(lk, lockText(sleeper.pid)); const live = lanewatch.clearDeadLock(lk); const liveText = readOr(lk)
  write(lk, deadText); const dead = lanewatch.clearDeadLock(lk); const deadGone = !fs.existsSync(lk)
  write(lk, deadText); fs.mkdirSync(`${lk}.break`); const gated = lanewatch.clearDeadLock(lk); const gatedText = readOr(lk)
  sleeper.kill('SIGKILL')
  const d = JSON.stringify([live, liveText, dead, deadGone, gated, gatedText])
  assert.equal(live, 'alive', d)
  assert.equal(liveText, lockText(sleeper.pid), d)
  assert.equal(dead, 'removed', d)
  assert.ok(deadGone, d)
  assert.equal(gated, 'left', d)
  assert.equal(gatedText, deadText, d)
})

// ---------------------------------------------------------------- round-4 repairs (WB44)

test('clause 2bf: an account event from a watcher whose plugin path and run path both hold spaces, its command run through sh -c: node gets <plugin>/hooks/dctr-send.mjs, wake-all and the run, whole', () => {
  const spacedRepo = path.join(tmp, 'acct space', 'repo'); fs.mkdirSync(path.join(spacedRepo, '.git'), { recursive: true })
  const sRun = path.join(spacedRepo, '.doctrine/records/orchestrate'); fs.mkdirSync(sRun, { recursive: true })
  write(path.join(sRun, 'limits.log'), limLine(1, 'a', 'account', RESET) + '\n'); write(path.join(sRun, 'lane.log'), '\n')
  const shimDir = path.join(tmp, 'acct-shim'); write(path.join(shimDir, 'shim.json'), JSON.stringify({ panes: {} })); write(path.join(shimDir, 'shim.log'), '')
  process.env.SHIM_DIR = shimDir
  createWatcher(sRun, { plugin: path.join(tmp, 'plug in'), out: () => {} }).poll()
  const line = fs.readFileSync(path.join(sRun, 'events.log'), 'utf8').split('\n').find((l) => / limit a account /.test(l)) ?? ''
  const cmd = line.split('roll, then run: ')[1] ?? ''
  const stubDir = path.join(tmp, 'argv-stub'), argvLog = path.join(tmp, 'argv.json')
  write(path.join(stubDir, 'node'), `#!${process.execPath}\nrequire('fs').writeFileSync(${JSON.stringify(argvLog)}, JSON.stringify(process.argv.slice(2)))\n`); fs.chmodSync(path.join(stubDir, 'node'), 0o755)
  spawnSync('/bin/sh', ['-c', cmd], { env: { PATH: `${stubDir}:/usr/bin:/bin` } })
  const got = fs.existsSync(argvLog) ? JSON.parse(fs.readFileSync(argvLog, 'utf8')) : null
  assert.deepEqual(got, [path.join(tmp, 'plug in', 'hooks/dctr-send.mjs'), 'wake-all', sRun], JSON.stringify([cmd, got]))
})

// ---------------------------------------------------------------- the run lock under every schedule (WB20, WB22-WB24, WB29, WB30)

// Contenders run takeRunLock, or stop's dead-holder path, in worker threads, each fs call on the lock a step the
// scheduler grants; a file write is two steps, its open and its write, so a reader can find it empty. A contender that
// entered then re-reads the lock (ownsRunLock), as a holder does before it acts. In the cases with a clock, one more step
// ages every file past the gate's limit, which is how a breaker stalls inside the gate. Every schedule is explored, those
// reaching the same state (the files, each contender's observations and whether the clock moved) once. Two contenders
// entering, or one entering and then re-reading the lock as lost, happens only in a schedule where the clock moved: that
// is the window ownsRunLock bounds. A contender that stalls throws an error that is not an assertion: unjudged.
// The contender: its `stop` and `gate` lines are the ones clause 2ap2 reads from this file's source and runs.
const CONTENDER = `import { workerData } from 'node:worker_threads'
import fs from 'node:fs'
const { sab, id, n, statePath, box, pid, kind, watchPath } = workerData
const turn = new Int32Array(sab, 0, n), phase = new Int32Array(sab, 4 * n, n), result = new Int32Array(sab, 8 * n, n), go = new Int32Array(sab, 12 * n, 2), seen = new Int32Array(sab, 16 * n, n)
Object.defineProperty(process, 'pid', { value: pid })
const state = await import(statePath)
const owns = state.ownsRunLock
const { clearDeadLock } = kind === 'stop' ? await import(watchPath) : {}
const note = (t) => { let h = Atomics.load(seen, id); for (const c of t) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; Atomics.store(seen, id, h) }
const stop = () => { if (Atomics.load(go, 1)) throw new Error('abandoned') }
const gate = () => { stop(); Atomics.store(phase, id, 1); Atomics.notify(phase, id); while (Atomics.exchange(turn, id, 0) === 0) Atomics.wait(turn, id, 0); stop(); Atomics.store(phase, id, 0) }
const orig = {}
for (const m of ['mkdirSync', 'writeFileSync', 'readFileSync', 'renameSync', 'rmSync', 'statSync', 'utimesSync', 'chmodSync', 'linkSync', 'openSync', 'writeSync', 'closeSync']) orig[m] = fs[m]
// A stat's result enters the observation by what the code can judge from it: older than the gate's limit or not.
const seenAs = (m, v) => (m === 'readFileSync' ? String(v) : m === 'statSync' ? (Date.now() - v.mtimeMs > ${GATE_MS} ? 'old' : 'new') : 'ok')
const step = (m, p, f) => { gate(); try { const v = f(); note(m + ':' + seenAs(m, v) + ';'); return v } catch (e) { note(m + ':' + e.code + ';'); throw e } }
// A contender's own part file (<lock>.new.<pid>) is seen by no other until it is linked, so only the link is a step.
const shared = (p) => String(p).startsWith(box) && !String(p).includes('.new.')
for (const m of ['mkdirSync', 'readFileSync', 'renameSync', 'rmSync', 'statSync', 'utimesSync', 'chmodSync']) {
  fs[m] = function (p, ...rest) { return shared(p) ? step(m, p, () => orig[m].call(fs, p, ...rest)) : orig[m].call(fs, p, ...rest) }
}
fs.linkSync = function (from, to) { return shared(to) ? step('linkSync', to, () => orig.linkSync.call(fs, from, to)) : orig.linkSync.call(fs, from, to) }
// A write is its open, which makes the file empty, and then its bytes.
fs.writeFileSync = function (p, data, o) {
  if (!shared(p)) return orig.writeFileSync.call(fs, p, data, o)
  const fd = step('open', p, () => orig.openSync.call(fs, p, (typeof o === 'object' && o?.flag) || 'w'))
  try { step('write', p, () => orig.writeSync.call(fs, fd, String(data))) } finally { orig.closeSync.call(fs, fd) }
}
let at = 0
for (;;) {
  Atomics.wait(go, 0, at); at = Atomics.load(go, 0)
  let r
  try {
    if (kind === 'stop') { clearDeadLock(box + '/run.lock'); r = 2 }
    else r = state.takeRunLock(box + '/run.lock') ? (owns(box + '/run.lock') ? 1 : 4) : 2
  } catch { r = 3 }
  if (Atomics.load(go, 1)) r = 0
  Atomics.store(result, id, r); Atomics.store(phase, id, 2); Atomics.notify(phase, id)
}
`
// Each exploration: contender count, the lock it starts from, the contenders run as stop, and whether a clock step exists.
const EXPLORATIONS = [[2, 'free'], [2, 'dead'], [3, 'free'], [3, 'torn'], [2, 'dead', { kinds: ['stop'] }], [3, 'dead', { kinds: ['stop'] }], [3, 'dead', { clock: true }]]
test('clause 2ap: the run lock under every schedule of two and three contenders, stop\'s dead-holder path among them, on a free, a dead holder\'s and a torn lock, and with a clock: no schedule gives two holders or a holder re-reading the lock as lost unless the clock passed the gate\'s limit, and each exploration has more than one schedule', async () => {
  const { Worker } = await import('node:worker_threads')
  const box = path.join(tmp, 'interleave'); fs.mkdirSync(box)
  const lockPath = path.join(box, 'run.lock')
  const workerFile = path.join(tmp, 'contender.mjs')
  write(workerFile, CONTENDER)
  // Each outlives any run of the test, which kills them at its end; the after hook kills any it leaves.
  const live = [own(spawn('sleep', ['3600'])), own(spawn('sleep', ['3600'])), own(spawn('sleep', ['3600']))]
  const deadPid = String(spawnSync('true', { timeout: 10000 }).pid)
  const files = () => {
    const out = []
    const walk = (d) => { for (const f of fs.readdirSync(d).sort()) { const p = path.join(d, f), rel = path.relative(box, p).replace(/\.dead\.(\d+)\.\d+/, '.dead.$1'); const s = fs.statSync(p), old = Date.now() - s.mtimeMs > GATE_MS ? '@old' : ''; if (s.isDirectory()) { out.push(rel + '/' + old); walk(p) } else out.push(`${rel}${old}=${fs.readFileSync(p, 'utf8')}`) } }
    walk(box); return out.join(',')
  }
  const plantDead = () => {
    // The lock's shape as takeRunLock writes it.
    fs.writeFileSync(lockPath, `pid ${deadPid}\nns -\ntoken \n`)
    const old = (Date.now() - 2 * GATE_MS) / 1000; fs.utimesSync(lockPath, old, old)
  }
  async function explore(N, initial, { kinds = [], clock = false } = {}) {
    const sab = new SharedArrayBuffer(4 * 5 * N)
    const turn = new Int32Array(sab, 0, N), phase = new Int32Array(sab, 4 * N, N), result = new Int32Array(sab, 8 * N, N), go = new Int32Array(sab, 12 * N, 2), seen = new Int32Array(sab, 16 * N, N)
    for (let i = 0; i < N; i++) Atomics.store(phase, i, 2)
    const workers = live.slice(0, N).map((p, id) => new Worker(workerFile, { workerData: { sab, id, n: N, statePath: STATE, box, pid: p.pid, kind: kinds[id] ?? 'take', watchPath: WATCH } }))
    await new Promise((r) => setTimeout(r, 500))
    const stalled = (t0) => { if (Date.now() - t0 > 30000) throw new Error('unjudged: a contender stalled in the interleaving test') }
    const settle = (id) => { const t0 = Date.now(); while (Atomics.load(phase, id) === 0) { stalled(t0); Atomics.wait(phase, id, 0, 50) } }
    const finished = (id) => { const t0 = Date.now(); while (Atomics.load(phase, id) !== 2) { stalled(t0); if (Atomics.load(phase, id) === 1) { Atomics.store(turn, id, 1); Atomics.notify(turn, id) } Atomics.wait(phase, id, Atomics.load(phase, id), 20) } }
    const age = () => { for (const f of fs.readdirSync(box)) { const old = (Date.now() - 600000) / 1000; fs.utimesSync(path.join(box, f), old, old) } }
    const visited = new Map(), bad = []
    let losses = 0
    try {
      const replay = (prefix) => {
        Atomics.store(go, 1, 1)
        for (let i = 0; i < N; i++) finished(i)
        fs.rmSync(box, { recursive: true, force: true }); fs.mkdirSync(box)
        if (initial === 'dead') plantDead()
        if (initial === 'torn') fs.writeFileSync(lockPath, '')
        for (let i = 0; i < N; i++) { Atomics.store(phase, i, 0); Atomics.store(result, i, 0); Atomics.store(turn, i, 0); Atomics.store(seen, i, 0) }
        Atomics.store(go, 1, 0); Atomics.add(go, 0, 1); Atomics.notify(go, 0)
        for (let i = 0; i < N; i++) settle(i)
        for (const id of prefix) {
          if (id === 'c') { age(); continue }
          Atomics.store(phase, id, 0); Atomics.store(turn, id, 1); Atomics.notify(turn, id); settle(id)
        }
      }
      const count = (prefix) => {
        if (bad.length) return 0   // one schedule that breaks the rule decides the test
        replay(prefix)
        const enabled = []
        for (let i = 0; i < N; i++) if (Atomics.load(phase, i) === 1) enabled.push(i)
        const moved = prefix.includes('c')
        if (clock && !moved && enabled.length) enabled.push('c')
        const key = `${files()}|${Array.from(seen).join(',')}|${Array.from(phase).join(',')}|${Array.from(result).join(',')}|${moved}`
        if (visited.has(key)) return visited.get(key)
        let total = 0
        if (!enabled.length) {
          // Two contenders that both entered, or one that entered and re-read the lock as lost: only past the clock.
          const res = Array.from(result), entered = res.filter((r) => r === 1 || r === 4).length, lostRead = res.includes(4)
          if (entered > 1 || lostRead) { if (moved) losses += 1; else bad.push(prefix.join('')) }
          total = 1
        } else for (const id of enabled) total += count([...prefix, id])
        visited.set(key, total)
        return total
      }
      const schedules = count([])
      return { k: N, initial, kinds, clock, schedules, states: visited.size, losses, bad: bad.slice(0, 3), badCount: bad.length }
    } finally {
      Atomics.store(go, 1, 1)
      try { for (let i = 0; i < N; i++) finished(i) } catch { /* reported by the caller */ }
      for (const w of workers) await w.terminate()
    }
  }
  const runs = []
  try {
    // Three on a dead holder's lock run with the clock, whose schedules include every one where it never moves.
    for (const [N, initial, o] of EXPLORATIONS) runs.push(await explore(N, initial, o))
  } finally { for (const p of live) p.kill() }
  assert.equal(runs.length, 7, JSON.stringify(runs))
  for (const r of runs) {
    assert.equal(r.badCount, 0, JSON.stringify(r))
    assert.ok(r.schedules > 1, JSON.stringify(r))
  }
})

// E15-D278: a contender's gate takes a step only on a grant it consumes. Its own stop and gate lines, read from this
// file, run in one worker: the grant for its first gate is stored before it arrives, a notify carrying no grant is
// delivered to its second gate's wait, as from a main thread paused between storing a grant and notifying, and then
// one real grant is sent.
test('clause 2ap2: this file\'s contender gate, given a notify with no grant pending at its second gate, takes no step (steps stays 1), and takes one on the real grant after it (2)', async () => {
  const { Worker } = await import('node:worker_threads')
  const src = fs.readFileSync(import.meta.filename, 'utf8')
  const stopLine = /^const stop = .*$/m.exec(src)?.[0], gateLine = /^const gate = .*$/m.exec(src)?.[0]
  const sab = new SharedArrayBuffer(32)
  const turn = new Int32Array(sab, 0, 1), phase = new Int32Array(sab, 4, 1), go = new Int32Array(sab, 8, 2), steps = new Int32Array(sab, 16, 1)
  const w = new Worker(`const { workerData: sab } = require('node:worker_threads')
const id = 0, turn = new Int32Array(sab, 0, 1), phase = new Int32Array(sab, 4, 1), go = new Int32Array(sab, 8, 2), steps = new Int32Array(sab, 16, 1)
// Each wait on turn is counted as it is entered and as it returns, so the main thread sees when a notify has been handled.
const A = globalThis.Atomics, waits = new Int32Array(sab, 20, 2)
const Atomics = { load: A.load, store: A.store, notify: A.notify, exchange: A.exchange, wait: (a, ...r) => { if (a === turn) A.add(waits, 0, 1); const v = A.wait(a, ...r); if (a === turn) A.add(waits, 1, 1); return v } }
${stopLine}
${gateLine}
Atomics.wait(go, 0, 0)
gate(); Atomics.store(steps, 0, 1)
gate(); Atomics.store(steps, 0, 2)`, { eval: true, workerData: sab })
  const until = (f, ms) => { const t = Date.now() + ms; while (!f()) { if (Date.now() > t) return false; sleep(5) } return true }
  Atomics.store(turn, 0, 1)
  Atomics.store(go, 0, 1); Atomics.notify(go, 0)
  const parked = until(() => Atomics.load(steps, 0) === 1 && Atomics.load(phase, 0) === 1, 5000)
  const waits = new Int32Array(sab, 20, 2), returned = Atomics.load(waits, 1)
  const woke = until(() => Atomics.notify(turn, 0) > 0, 5000)
  // Judged once the worker has handled that notify: its wait returned, and it then stepped or waits again.
  const handled = until(() => Atomics.load(waits, 1) > returned && (Atomics.load(steps, 0) === 2 || Atomics.load(waits, 0) > Atomics.load(waits, 1)), 5000)
  const afterLate = Atomics.load(steps, 0)
  Atomics.store(turn, 0, 1); Atomics.notify(turn, 0)
  until(() => Atomics.load(steps, 0) === 2, 2000)
  const afterGrant = Atomics.load(steps, 0)
  await w.terminate()
  const d = JSON.stringify({ parked, woke, handled, afterLate, afterGrant })
  assert.ok(Boolean(stopLine && gateLine), d)
  assert.ok(parked, d)
  assert.ok(woke, d)
  assert.ok(handled, d)
  assert.equal(afterLate, 1, d)
  assert.equal(afterGrant, 2, d)
})

// ---------------------------------------------------------------- the launch file (E15-D251)

const claudeStub = path.join(tmp, 'claude-stub'), claudeEnvLog = path.join(tmp, 'claude-env.log')
write(path.join(claudeStub, 'claude'), `#!/bin/sh\nenv > ${claudeEnvLog}\n`); fs.chmodSync(path.join(claudeStub, 'claude'), 0o755)
const stubText = fs.readFileSync(path.join(claudeStub, 'claude'), 'utf8')
const LO_PATH = `${claudeStub}:${LONG}`
let lo, rLo, loOrch, loEnv
test('clause 2bh: start with a PATH over 1024 bytes: exit 0, a launch line `sh <run>/launch/orchestrator.sh` of at most 1024 bytes, which sh -c in an empty environment runs to claude with role, caller and run the orchestrator\'s and the start call\'s PATH', async () => {
  lo = fixture({})
  write(path.join(lo.run, 'model', 'orchestrator'), 'claude-opus-5-5\n')
  loEnv = { DCTR_ROLE: 'orchestrator', DCTR_CALLER: 'orchestrator', DCTR_RUN: lo.run, HERDR_PANE_ID: 'w0:p0', HERDR_WORKSPACE_ID: 'w0', PATH: LO_PATH, TMPDIR: T, SHIM_DIR: lo.dir }
  rLo = await proc(['start'], loEnv, lo.repo)
  await proc(['stop'], loEnv)
  loOrch = laneOf(fs.readFileSync(path.join(lo.run, 'lane.log'), 'utf8'), 'orchestrator')
  if (loOrch) spawnSync('/bin/sh', ['-c', loOrch.launch], { env: {}, timeout: 20000 })
  const loStarted = envOf(claudeEnvLog)
  const d = JSON.stringify([rLo, loOrch, loStarted.DCTR_ROLE, loStarted.PATH === LO_PATH])
  assert.equal(rLo.code, 0, d)
  assert.equal(loOrch?.launch, `sh ${shq(path.join(lo.run, 'launch', 'orchestrator.sh'))}`, d)
  assert.ok(Buffer.byteLength(loOrch.launch) <= 1024, d)
  assert.equal(loStarted.DCTR_ROLE, 'orchestrator', d)
  assert.equal(loStarted.DCTR_CALLER, 'orchestrator', d)
  assert.equal(loStarted.DCTR_RUN, lo.run, d)
  assert.equal(loStarted.PATH, LO_PATH, d)
})

// R1-N3: the same launch line with a claude that appends a tail line to the launch file it was started from, as a
// rewrite of that file while sh still reads it would. The env-logging claude is put back after.
const tailTarget = path.join(tmp, 'tail-target')
const tailStub = `#!/bin/sh\nf=$(/bin/cat ${shq(tailTarget)})\nprintf '\\n/usr/bin/touch %s\\n' "$f.tail" >> "$f"\n`
const runTail = (file, line) => {
  fs.writeFileSync(path.join(claudeStub, 'claude'), tailStub); fs.writeFileSync(tailTarget, file); fs.rmSync(`${file}.tail`, { force: true })
  try { const r = spawnSync('/bin/sh', ['-c', line], { env: {}, timeout: 20000 }); return { code: r.status, tail: fs.existsSync(`${file}.tail`), grew: fs.readFileSync(file, 'utf8') } } finally { fs.writeFileSync(path.join(claudeStub, 'claude'), stubText) }
}
test('clause 2bh2: that launch file, appended to by the claude it starts: sh runs nothing after claude exits, and the appended touch line is there', () => {
  need('clause 2bh', 'its start, lo and loOrch')
  const loFile = path.join(lo.run, 'launch', 'orchestrator.sh'), loTail = loOrch ? runTail(loFile, loOrch.launch) : null
  const d = JSON.stringify([loOrch, loTail])
  assert.equal(loOrch?.launch, `sh ${shq(loFile)}`, d)
  assert.equal(loTail?.tail, false, d)
  assert.match(loTail.grew ?? '', /\/usr\/bin\/touch /, d)
})

// The orchestrator's launch file reads the mode file of the pane start runs in when it runs, never when it is written.
const pm = { pane: 'w0:pm' }
const argvLog = path.join(tmp, 'pm-argv.log')
const argvRun = (line) => {
  fs.writeFileSync(path.join(claudeStub, 'claude'), `#!/bin/sh\nprintf '%s\\n' "$@" > ${shq(argvLog)}\n`); fs.rmSync(argvLog, { force: true })
  try { spawnSync('/bin/sh', ['-c', line], { env: {}, timeout: 20000 }); return fs.existsSync(argvLog) ? fs.readFileSync(argvLog, 'utf8').split('\n').filter(Boolean) : null } finally { fs.writeFileSync(path.join(claudeStub, 'claude'), stubText) }
}
test('clause 2bi0: every start before this one, the 2bh start included, made no config dir', () => {
  need('clause 2bh', 'its start and rLo')
  // Every earlier test that runs start, so "every start before this one" holds only when each of them ran.
  for (const k of ['clause 2q', 'clause 2t', 'clause 2u', 'clause 2u2', 'clause 2u3', 'clause 2ad', 'clause 2ae', 'clause 2aj', 'clause 2ak', 'clause 2aq', 'clause 2ay', 'start whose tab create reply names no pane']) need(k, 'its start')
  pm.fx = fixture({})
  write(path.join(pm.fx.run, 'model', 'orchestrator'), 'claude-opus-5-5\n')
  assert.equal(rLo.code, 0)
  assert.ok(!fs.existsSync(CFG))
})
test('clause 2bi: start from pane w0:pm whose mode file reads bypassPermissions: exit 0, a launch file whose claude --model command ends with launchFlags of that mode file, then "$@"', async () => {
  need('clause 2bh', 'loEnv')
  need('clause 2bi0', 'pm.fx')
  const env = { ...loEnv, DCTR_RUN: pm.fx.run, SHIM_DIR: pm.fx.dir, HERDR_PANE_ID: pm.pane }
  write(modeFile(pm.pane), 'bypassPermissions\n')
  const r = await proc(['start'], env, pm.fx.repo)
  await proc(['stop'], env)
  const file = readOr(path.join(pm.fx.run, 'launch', 'orchestrator.sh'))
  const d = JSON.stringify([r, file])
  assert.equal(r.code, 0, d)
  assert.match(file, / claude --model /, d)
  assert.ok(file.trimEnd().endsWith(`${launchFlags(modeFile(pm.pane))} "$@"`), d)
})
test('clause 2bi3: that launch line with --resume S-1 after it: claude gets --model claude-opus-5-5 --resume S-1', () => {
  need('clause 2bi', 'its start from pane w0:pm')
  const line = laneOf(fs.readFileSync(path.join(pm.fx.run, 'lane.log'), 'utf8'), 'orchestrator')?.launch ?? 'false'
  pm.line = line
  pm.on = argvRun(line)
  write(modeFile(pm.pane), 'default\n')
  pm.off = argvRun(line)
  fs.rmSync(modeFile(pm.pane))
  pm.gone = argvRun(line)
  const resumed = argvRun(`${line} --resume S-1`)
  assert.deepEqual(resumed, ['--model', 'claude-opus-5-5', '--resume', 'S-1'], JSON.stringify([line, resumed]))
})
test('clause 2bi2: that launch line run unchanged: --permission-mode bypassPermissions while the mode file reads bypassPermissions, no permission flag once it reads default or is gone', () => {
  need('clause 2bi3', 'pm.line, pm.on, pm.off and pm.gone')
  const d = JSON.stringify([pm.line, pm.on, pm.off, pm.gone])
  assert.deepEqual(pm.on, ['--model', 'claude-opus-5-5', '--permission-mode', 'bypassPermissions'], d)
  assert.deepEqual(pm.off, ['--model', 'claude-opus-5-5'], d)
  assert.deepEqual(pm.gone, ['--model', 'claude-opus-5-5'], d)
})
test('clause 3bi: without the watcher: the 2bi pane\'s mode file is gone, and the argv stub logs a and "b c" as two arguments', () => {
  need('clause 2bi3', 'its removal of the 2bi pane\'s mode file')
  assert.ok(!fs.existsSync(modeFile(pm.pane)))
  assert.deepEqual(argvRun(`${shq(path.join(claudeStub, 'claude'))} a "b c"`), ['a', 'b c'])
})

// ---------------------------------------------------------------- what the watcher's own pane shows (E15-D272)

const upRows = (out) => paneRows(out).filter((l) => / up /.test(l) && !Number.isNaN(Date.parse(l.split(' ')[0]))).map((l) => l.split(' ').slice(1).join(' '))
/** The watcher run as start's pane runs it, its stdout read until its first status line, then ended by SIGTERM. */
function liveWatcher(fx) {
  return new Promise((resolve, reject) => {
    const c = own(spawn(process.execPath, [WATCH], { env: { ...SCRUBBED, DCTR_CALLER: 'watcher', DCTR_RUN: fx.run, PATH: `${bin}:${process.env.PATH}`, TMPDIR: T, SHIM_DIR: fx.dir }, stdio: ['ignore', 'pipe', 'pipe'] }))
    let o = ''
    c.stdout.on('data', (d) => { o += d; if (/last poll /.test(o)) c.kill('SIGTERM') })
    c.on('error', reject)
    const kill = setTimeout(() => c.kill('SIGKILL'), 20000)
    c.on('close', (code, sig) => { clearTimeout(kill); resolve({ code, sig, out: o }) })
  })
}
test('clause 2bj: a watcher process\'s first line names its run and 30 s; its up lines and an in-process watcher\'s: up a and up b at the first poll, none at the second, up a w1:p9 and up c w1:p8 when later create lines land, and the latest three from a watcher started anew', async () => {
  const up = fixture({ a: {}, b: {} })
  const live = await liveWatcher(up)
  const first = live.out.split('\n')[0]
  const wu = watcher(up)
  polls(up, wu)
  const once = upRows(up.out)
  polls(up, wu)
  const twice = upRows(up.out)
  fs.appendFileSync(path.join(up.run, 'lane.log'), `2026-11-09T09:10:00Z orchestrator create a w1:p9 ${up.wt.a} cd x\n2026-11-09T09:11:00Z orchestrator create c w1:p8 ${up.wt.a} cd x\n`)
  polls(up, wu)
  const later = upRows(up.out)
  const again = watcher(up); polls(up, again)
  const d = JSON.stringify([live, once, twice, later, up.out])
  assert.equal(first, `dctr-lanewatch: watching ${up.run}, polling every 30 s`, d)
  assert.equal(upRows(live.out).join('|'), `up a ${up.pane.a}|up b ${up.pane.b}`, d)
  assert.equal(once.join('|'), `up a ${up.pane.a}|up b ${up.pane.b}`, d)
  assert.equal(twice.join('|'), once.join('|'), d)
  assert.equal(later.join('|'), `${once.join('|')}|up a w1:p9|up c w1:p8`, d)
  assert.equal(upRows(up.out).join('|'), `up a w1:p9|up b ${up.pane.b}|up c w1:p8`, d)
})

// ---------------------------------------------------------------- clause 3: the fixtures and instruments carry it

test('clause 3g2: without the watcher: sh runs the line 2bh2\'s claude appends to a launch file whose command has no exec, and not to one whose command is exec\'d', () => {
  const dir = path.join(tmp, 'tail-proof'); fs.mkdirSync(dir)
  const plain = path.join(dir, 'plain.sh'), execd = path.join(dir, 'exec.sh')
  fs.writeFileSync(plain, `cd ${shq(dir)} && env PATH=${shq(LO_PATH)} claude\n`)
  fs.writeFileSync(execd, `cd ${shq(dir)} && exec env PATH=${shq(LO_PATH)} claude\n`)
  const p = runTail(plain, `sh ${shq(plain)}`), e = runTail(execd, `sh ${shq(execd)}`)
  const d = JSON.stringify([p, e])
  assert.equal(p.tail, true, d)
  assert.equal(e.tail, false, d)
  assert.match(e.grew ?? '', /\/usr\/bin\/touch /, d)
})

test('clause 3g (claude stub half): without the watcher: the claude stub exits 0 and logs the PATH it was started with, and PATH=<that PATH> alone is over 1024 bytes', () => {
  const stubLog = path.join(tmp, 'claude-env-proof.log')
  const proof = spawnSync('/bin/sh', ['-c', `${shq(path.join(claudeStub, 'claude'))}; cp ${shq(claudeEnvLog)} ${shq(stubLog)}`], { env: { PATH: LO_PATH } })
  assert.equal(proof.status, 0)
  assert.equal(envOf(stubLog).PATH, LO_PATH)
  assert.ok(Buffer.byteLength(`PATH=${shq(LO_PATH)}`) > 1024)
})

test('clause 3e: without the watcher: the shim refuses a pane run line of 1105 bytes with herdr\'s pane_send_failed error naming a 1105-byte line, and runs a short one', () => {
  const fx = fixture({})
  process.env.SHIM_DIR = fx.dir
  const runLine = (line) => spawnSync(path.join(bin, 'herdr'), ['pane', 'run', 'w9:p9', line], { encoding: 'utf8', env: { ...process.env, PATH: '/usr/bin:/bin' } })
  const over = runLine(`true ${'x'.repeat(1100)}`), under = runLine('true')
  const d = JSON.stringify([over.status, over.stderr, under.status])
  assert.equal(over.status, 1, d)
  assert.match(over.stderr, /pane_send_failed/, d)
  assert.match(over.stderr, /1105-byte line/, d)
  assert.equal(under.status, 0, d)
})

test('clause 3f: without the watcher: the empty directory 2aq puts on the pane\'s PATH is empty and holds no node', () => {
  need('clause 2aq', 'the empty directory it made')
  const e = path.join(tmp, 'empty-path')
  const found = spawnSync('/bin/sh', ['-c', 'command -v node'], { env: { PATH: e }, encoding: 'utf8' })
  assert.equal(fs.readdirSync(e).length, 0)
  assert.notEqual(found.status, 0, found.stdout)
})

test('clause 3i: without the watcher: a line written to stderr after a status row with no newline, on the descriptor stdout shares, lands on the status row', () => {
  // 2ba2's instrument: two writers on one file descriptor keep their order.
  const f = path.join(tmp, 'shared-fd.out'), fd = fs.openSync(f, 'w')
  spawnSync('/bin/sh', ['-c', "printf '\\rlast poll x · 1 roles'; printf 'dctr-lanewatch: it ends\\n' >&2"], { stdio: ['ignore', fd, fd] })
  fs.closeSync(fd)
  // Unfiltered, as the old selftest read it: an empty first row must fail shared[0].
  const shared = fs.readFileSync(f, 'utf8').split('\n').map((p) => p.slice(p.lastIndexOf('\r') + 1))
  assert.equal(shared[0], 'last poll x · 1 rolesdctr-lanewatch: it ends', JSON.stringify(shared))
})
