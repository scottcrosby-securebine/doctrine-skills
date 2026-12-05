// node:test suite driving hooks/dctr-orchestrate.mjs as the command it is: capacity on the fixture transcripts, rollouts
// and bridge files of hooks/dctr-orchestrate.fixtures.mjs, each run under the TMPDIR holding the bridge files its test
// names (E15-D256), then the fixture tree checked unchanged by those runs; launch-flags in a herdr TUI pane, with no
// pane and in herdr-core; and start under a herdr shim and a claude stub on PATH: the launch, its refusals and the
// permission flag (E15-D269, E15-D270, E15-D280), then the shim, the stub, the PATH and the fixture repos proved
// without start. Every child this file spawns runs under a timeout that kills it with SIGKILL, and a child that times
// out or fails to spawn throws its error rather than failing an assertion; the shim's own child is not bounded. Files go
// under a temp directory this file makes and removes. Every module-scope table, emptied, trips a test. Titles name the
// cases each test runs and the outcome it asserts.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a test means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { launchFlags } from './dctr-run.mjs'
import { shq, PREFIX } from './dctr-naming.mjs'
import { modeFile } from './dctr-state.mjs'
import { capacityFixtures, EXPIRY_MS } from './dctr-orchestrate.fixtures.mjs'

// The shim's bin goes first on a PATH, which a ':' would split, and command -v prints one path per line; checked before
// anything is made, so a refusal leaves nothing behind.
const tmpRoot = fs.realpathSync(path.resolve(os.tmpdir()))
if (/[:\n]/.test(tmpRoot)) throw new Error(`the temp directory ${JSON.stringify(tmpRoot)} holds a ':' or a newline, which would split the shim's PATH entry or command -v's output`)
// Every line this file types must stay within herdr's 1,024-byte limit: start's sh '<launch file>' under the start
// TMPDIR and under 4q's relative one, and the shim proofs' echo into <start>/ran, each with mkdtemp's six-character
// suffixes.
const typedLines = ((d) => [`sh ${shq(path.join(d, 'start', 'tmp', `${PREFIX}-orchestrator-XXXXXX`, 'launch.sh'))}`,
  `sh ${shq(path.join(d, 'start', 'proj', 'docs', 'reltmp', `${PREFIX}-orchestrator-XXXXXX`, 'launch.sh'))}`,
  `echo ok > ${shq(path.join(d, 'start', 'ran'))}`])(path.join(tmpRoot, 'dctr-orchestrate-int-XXXXXX'))
const longest = Math.max(...typedLines.map((l) => Buffer.byteLength(l)))
test('the typed-line guard table holds the three lines start and the shim proofs type', () => assert.equal(typedLines.length, 3))
if (longest > 1024) throw new Error(`under the temp directory ${JSON.stringify(tmpRoot)} a typed line would be ${longest} bytes, past herdr's 1,024-byte limit`)
// Absolute and real, so a relative TMPDIR still gives paths start resolves from any cwd.
const tmp = fs.mkdtempSync(path.join(tmpRoot, 'dctr-orchestrate-int-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const cli = path.join(import.meta.dirname, 'dctr-orchestrate.mjs')
const LIMIT = { timeout: 30000, killSignal: 'SIGKILL' }
// spawnSync under LIMIT; a timeout or a failed spawn throws, so it is never read as an assertion's failure.
const sp = (cmd, args, opts = {}) => { const r = spawnSync(cmd, args, { ...opts, ...LIMIT }); if (r.error) throw r.error; return r }
const X = capacityFixtures(tmp)
// Every file under tmp but start's own folder (made at load, below) with its bytes and mtime, as capacityFixtures left them.
const snapshot = () => fs.readdirSync(tmp, { recursive: true }).map(String).filter((f) => f !== 'start' && !f.startsWith(`start${path.sep}`)).sort().map((f) => {
  const p = path.join(tmp, f), st = fs.statSync(p); return [f, st.isFile() ? fs.readFileSync(p, 'base64') : 'dir', st.isFile() ? st.mtimeMs : 0] })
const BEFORE = snapshot()

// A table's rows, failing when the table is emptied.
const rows = (t) => { assert.ok(t.length > 0, 'the table is empty'); return t }
// modeFile as the command computes it under the config dir cfg, computed in this process and the env put back.
const modeFileUnder = (cfg, pane) => {
  const was = process.env.CLAUDE_CONFIG_DIR
  process.env.CLAUDE_CONFIG_DIR = cfg
  try { return modeFile(pane) } finally { if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = was }
}

// ---------------------------------------------------------------- capacity, the command

const runIn = (tmpdir, ...args) => {
  const r = sp(process.execPath, [cli, ...args], { encoding: 'utf8', env: { ...process.env, TMPDIR: tmpdir } })
  return { code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim(), rawOut: r.stdout, rawErr: r.stderr }
}
const run = (...args) => runIn(X.arith, ...args)
// A refusal with the window unknown that names no window.
const assertUnknownWindow = (r) => {
  assert.equal(r.code, 1, JSON.stringify(r))
  assert.match(r.out, /^refuse window unknown: /)
  assert.doesNotMatch(r.out, /window \d|\d{4}/)
}

test('capacity 220000 on orch.jsonl (first reading 47600) with its bridge file at 1000000: exit 0, accept window 1000000 from bridge load 47600 tier 220000', () => {
  const r = run('capacity', '220000', X.orch)
  assert.equal(r.code, 0, JSON.stringify(r))
  assert.match(r.out, /^accept window 1000000 from bridge load 47600 tier 220000\b/)
})

test('capacity 220000 on orch.jsonl under a TMPDIR with no bridge file: exit 1, refuse window unknown, naming no window', () => {
  assertUnknownWindow(runIn(X.emptyTmp, 'capacity', '220000', X.orch))
})

test('capacity 220000 on the million rollout (model_context_window 1000000, first token_count 17401): exit 0, accept window 1000000 from rollout load 17401 tier 220000', () => {
  const r = runIn(X.emptyTmp, 'capacity', '220000', X.codexMillion)
  assert.equal(r.code, 0, JSON.stringify(r))
  assert.match(r.out, /^accept window 1000000 from rollout load 17401 tier 220000\b/)
})

test('capacity 160000 on low-first.jsonl (94999 then 100000) at window 200000: exit 0, accept load 94999 tier 160000', () => {
  const r = run('capacity', '160000', X.lowFirst)
  assert.equal(r.code, 0, JSON.stringify(r))
  assert.match(r.out, /^accept window 200000 from bridge load 94999 tier 160000\b/)
})

test('capacity 160000 on high-first.jsonl (100000 then 94999) at window 200000: exit 1, refuse load 100000', () => {
  const r = run('capacity', '160000', X.highFirst)
  assert.equal(r.code, 1, JSON.stringify(r))
  assert.match(r.out, /^refuse window 200000 from bridge load 100000\b/)
})

test('capacity 160000 on no-usage.jsonl and on absent.jsonl, each with a bridge reading: exit 1, the load is unknown', () => {
  const r = run('capacity', '160000', X.noUsage)
  const m = run('capacity', '160000', X.absent)
  assert.equal(r.code, 1, JSON.stringify(r))
  assert.match(r.out, /load is unknown/)
  assert.equal(m.code, 1, JSON.stringify(m))
  assert.match(m.out, /load is unknown/)
})

test('capacity with tier lots on orch.jsonl: exit 1, refuse with resolveTier\'s malformed tier error', () => {
  const r = run('capacity', 'lots', X.orch)
  assert.equal(r.code, 1, JSON.stringify(r))
  assert.match(r.out, /malformed tier/)
})

test('capacity 60% on orch.jsonl at window 1000000: exit 0, tier 600000', () => {
  const r = run('capacity', '60%', X.orch)
  assert.equal(r.code, 0, JSON.stringify(r))
  assert.match(r.out, /tier 600000\b/)
})

test('capacity with the tier missing, and the old form capacity some-model 220000 <transcript>: each exit 2 with empty stdout', () => {
  const r = run('capacity', X.orch)
  const old = run('capacity', 'some-model', '220000', X.orch)
  assert.equal(r.code, 2, JSON.stringify(r))
  assert.equal(r.rawOut, '')
  assert.equal(old.code, 2, JSON.stringify(old))
  assert.equal(old.rawOut, '')
})

test('capacity on low-first.jsonl at window 200000: tier 190000 (above 90%) exit 1, refuse with the configuration error; tier 180000 exit 0, accept load 94999 tier 180000', () => {
  // 190,000 in 200,000: within the window and above the load plus margin, so only resolveTier's 90% rule refuses it.
  const r = run('capacity', '190000', X.lowFirst)
  const ok = run('capacity', '180000', X.lowFirst)
  assert.equal(r.code, 1, JSON.stringify(r))
  assert.match(r.out, /^refuse\b/)
  assert.match(r.out, /configuration error/)
  assert.equal(ok.code, 0, JSON.stringify(ok))
  assert.match(ok.out, /^accept window 200000 from bridge load 94999 tier 180000\b/)
})

test('capacity default on orch-session.jsonl with a fresh bridge file at 1000000: exit 0, accept window 1000000 from bridge load 101825 (E15-D256)', () => {
  const r = runIn(X.fresh.dir, 'capacity', 'default', X.hostStart)
  assert.equal(r.code, 0, JSON.stringify(r))
  assert.match(r.out, /^accept window 1000000 from bridge load 101825\b/)
})

const NO_READING = [['stale', 'older than the expiry'], ['garbled', 'that does not parse'], ['textWindow', 'whose window is not a number'], ['otherSession', 'naming another session']]
test('the no-bridge-reading table holds the stale, garbled, text-window and other-session cases', () => assert.equal(NO_READING.length, 4))
for (const [k, what] of NO_READING) {
  test(`capacity default on orch-session.jsonl with a bridge file ${what}: exit 1, refuse window unknown, naming no window (E15-D256)`, () => {
    assertUnknownWindow(runIn(X[k].dir, 'capacity', 'default', X.hostStart))
  })
}

test('capacity default on ran-session.jsonl, whose entry names some-future-model-9, with a fresh bridge file at 1000000: exit 0, accept window 1000000 from bridge load 101825', () => {
  const r = runIn(X.fresh.dir, 'capacity', 'default', X.ranAny)
  assert.equal(r.code, 0, JSON.stringify(r))
  assert.match(r.out, /^accept window 1000000 from bridge load 101825\b/)
})

test('capacity 220000 on the no-window rollout and on the no-count rollout: each exit 1, refuse window unknown, naming no window', () => {
  assertUnknownWindow(runIn(X.emptyTmp, 'capacity', '220000', X.codexNoWindow))
  assertUnknownWindow(runIn(X.emptyTmp, 'capacity', '220000', X.codexNoCount))
})

test('capacity 220000 on the grown rollout (window 258400, then 1000000): exit 0, accept window 1000000 from rollout load 17401 tier 220000', () => {
  const r = runIn(X.emptyTmp, 'capacity', '220000', X.codexGrown)
  assert.equal(r.code, 0, JSON.stringify(r))
  assert.match(r.out, /^accept window 1000000 from rollout load 17401 tier 220000\b/)
})

test('capacity 220000 with no reading: on orch.jsonl the refusal names no fresh statusline bridge reading, letting the statusline draw once, where the bridge is not installed and node hooks/dctr-bridge.mjs install; on the no-window rollout it names carries no model_context_window yet and not bridge', () => {
  const b = runIn(X.emptyTmp, 'capacity', '220000', X.orch), w = runIn(X.emptyTmp, 'capacity', '220000', X.codexNoWindow)
  assertUnknownWindow(b)
  for (const s of ['no fresh statusline bridge reading for this session', 'let the statusline draw once', 'where the bridge is not installed', 'node hooks/dctr-bridge.mjs install']) assert.ok(b.out.includes(s), `${s}: ${b.out}`)
  assertUnknownWindow(w)
  assert.ok(w.out.includes('carries no model_context_window yet'), w.out)
  assert.ok(!w.out.includes('bridge'), w.out)
})

test('after every capacity run above, the fixture tree holds the same files with the same bytes and mtimes as before them: absent.jsonl still absent, the empty TMPDIR still empty, the fresh, other-session, ran-session and arithmetic bridge files younger than 300000 ms and the stale one older', () => {
  assert.deepEqual(snapshot(), BEFORE)
  const age = (f) => Date.now() - fs.statSync(f).mtimeMs
  for (const f of [X.fresh.f, X.otherSession.f, X.ranBridge, ...Object.values(X.arithFiles)]) assert.ok(age(f) < EXPIRY_MS, f)
  assert.ok(age(X.stale.f) > EXPIRY_MS)
  assert.equal(fs.existsSync(X.absent), false)
  assert.deepEqual(fs.readdirSync(X.emptyTmp), [])
})

// ---------------------------------------------------------------- launch-flags

test('launch-flags under a config dir that does not exist: in herdr TUI pane w1:p7, exit 0 printing launchFlags of <config dir>/doctrine/modes/pane-w1_p7.mode; with no HERDR_PANE_ID, exit 0 printing an empty line; the config dir is not created', () => {
  const pane = 'w1:p7', modeCfg = path.join(tmp, 'config-mode')
  const flags = (env) => { const r = sp(process.execPath, [cli, 'launch-flags'], { encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: modeCfg, ...env } }); return { code: r.status, out: r.stdout } }
  const want = launchFlags(modeFileUnder(modeCfg, pane))
  const TUI = { HERDR_ENV: '1', TERM_PROGRAM: 'herdr', HC_TERMINAL_ID: '' }
  const on = flags({ ...TUI, HERDR_PANE_ID: pane }), off = flags({ ...TUI, HERDR_PANE_ID: '' })
  assert.equal(on.code, 0)
  assert.equal(on.out, `${want}\n`)
  assert.ok(want.includes(shq(path.join(modeCfg, 'doctrine', 'modes', 'pane-w1_p7.mode'))), want)
  assert.equal(off.code, 0)
  assert.equal(off.out, '\n')
  assert.equal(fs.existsSync(modeCfg), false)
})

// herdr-core, measured 2026-11-21: a core first started from a herdr TUI pane hands that pane's HERDR_* to every terminal it runs.
const CORE = { HC_TERMINAL_ID: 't17', TERM_PROGRAM: 'ghostty', HERDR_ENV: '1', HERDR_PANE_ID: 'w2Z:p1', HERDR_WORKSPACE_ID: 'w2Z' }

test('launch-flags in herdr-core with the leaked HERDR_* and the leaked pane\'s mode file reading bypassPermissions: exit 0 printing an empty line; the env carries HC_TERMINAL_ID, TERM_PROGRAM ghostty, HERDR_ENV=1 and the pane id, and the mode file reads bypassPermissions', () => {
  const coreCfg = path.join(tmp, 'config-core')
  const leaked = modeFileUnder(coreCfg, CORE.HERDR_PANE_ID)
  fs.mkdirSync(path.dirname(leaked), { recursive: true }); fs.writeFileSync(leaked, 'bypassPermissions\n')
  const r = sp(process.execPath, [cli, 'launch-flags'], { encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: coreCfg, ...CORE } })
  assert.equal(r.status, 0, JSON.stringify([r.status, r.stdout, r.stderr]))
  assert.equal(r.stdout, '\n')
  // Without the command: the herdr-core env and the leaked pane's mode file.
  assert.ok(Boolean(CORE.HC_TERMINAL_ID))
  assert.notEqual(CORE.TERM_PROGRAM, 'herdr')
  assert.equal(CORE.TERM_PROGRAM, 'ghostty')
  assert.equal(CORE.HERDR_ENV, '1')
  assert.equal(CORE.HERDR_PANE_ID, 'w2Z:p1')
  assert.equal(fs.readFileSync(leaked, 'utf8'), 'bypassPermissions\n')
})

// ---------------------------------------------------------------- start (E15-D269, E15-D270, E15-D280)
//
// A herdr shim on PATH logs every call to shim.log: `tab create` answers a new pane, `pane get` of it reads busy with a
// session until its BUSY-th read and from then with no session, reading agent_status unknown or the status resetShim
// names, and `pane run` refuses a line over 1,024 bytes and otherwise runs the line by /bin/sh -c in an empty
// environment, as a fresh pane's shell would. A claude stub first on PATH logs its argv, cwd and the environment the
// launch gave it.

const BUSY = 3
const SHIM = String.raw`#!/usr/bin/env node
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process')
const dir = path.dirname(__dirname), st = path.join(dir, 'shim.json'), a = process.argv.slice(2)
const s = JSON.parse(fs.readFileSync(st, 'utf8')), entry = { argv: a }
const out = (o, code = 0) => { fs.appendFileSync(path.join(dir, 'shim.log'), JSON.stringify(entry) + '\n'); fs.writeFileSync(st, JSON.stringify(s)); if (code) process.stderr.write(o + '\n'); else process.stdout.write(JSON.stringify(o) + '\n'); process.exit(code) }
// fail 'tab': a tab create fails as a reply that never came; fail 'after': a pane run runs the line and then fails the
// same way; fail 'before': it fails so without running it. herdr cannot tell start which of the last two happened.
const TIMEOUT = 'herdr: no reply from the server within 10000ms'
if (a[0] === 'tab' && a[1] === 'create' && s.fail === 'tab') { entry.failed = true; out(TIMEOUT, 1) }
if (a[0] === 'tab' && a[1] === 'create') { const id = 'w1:p' + (++s.n); s.reads[id] = 0; entry.made = id; out({ result: { tab: { tab_id: 't' + s.n }, root_pane: { pane_id: id } } }) }
if (a[0] === 'pane' && a[1] === 'get') {
  const fresh = ++s.reads[a[2]] >= s.busy; entry.fresh = fresh
  out({ result: { pane: { pane_id: a[2], agent_status: fresh ? s.freshStatus : 'working', agent_session: fresh ? null : { value: 'booting' } } } })
}
if (a[0] === 'pane' && a[1] === 'run') {
  entry.bytes = Buffer.byteLength(a[3])
  if (entry.bytes > 1024) { entry.failed = true; out('herdr: the line is over the 1024-byte limit', 1) }
  if (s.fail === 'before') { entry.failed = true; out(TIMEOUT, 1) }
  entry.status = spawnSync('/bin/sh', ['-c', a[3]], { env: {}, encoding: 'utf8' }).status
  if (s.fail === 'after') { entry.failed = true; out(TIMEOUT, 1) }
}
out({ result: {} })
`
const STUB = String.raw`#!/usr/bin/env node
require('fs').appendFileSync(__dirname + '/../claude.log', JSON.stringify({ cwd: process.cwd(), argv: process.argv.slice(2), role: process.env.DCTR_ROLE ?? null, caller: process.env.DCTR_CALLER ?? null, run: process.env.DCTR_RUN ?? null, path: process.env.PATH ?? null, cfg: process.env.CLAUDE_CONFIG_DIR ?? null, tmp: process.env.TMPDIR ?? null }) + '\n')
`
// HOME is under the temp root too, since herdr's echoed tab create argv carries HISTFILE under it.
const sx = path.join(tmp, 'start'), sbin = path.join(sx, 'bin'), stmp = path.join(sx, 'tmp'), scfg = path.join(sx, 'cfg'), shome = path.join(sx, 'home')
fs.mkdirSync(sbin, { recursive: true }); fs.mkdirSync(stmp); fs.mkdirSync(shome)
fs.writeFileSync(path.join(sbin, 'herdr'), SHIM, { mode: 0o755 }); fs.writeFileSync(path.join(sbin, 'claude'), STUB, { mode: 0o755 })
const resetShim = (busy = BUSY, freshStatus = 'unknown', fail = null) => { fs.writeFileSync(path.join(sx, 'shim.json'), JSON.stringify({ n: 0, reads: {}, busy, freshStatus, fail })); fs.rmSync(path.join(sx, 'shim.log'), { force: true }); fs.rmSync(path.join(sx, 'claude.log'), { force: true }) }
const lines = (f) => { try { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) } catch { return [] } }
const shimCalls = () => lines(path.join(sx, 'shim.log')), stubStarts = () => lines(path.join(sx, 'claude.log'))
// The caller's GIT_* (GIT_DIR, GIT_INDEX_FILE and the rest) left out, so git writes only inside the fixture repo.
const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
const gitc = (cwd, ...a) => sp('git', ['-c', 'user.email=s@s', '-c', 'user.name=s', ...a], { cwd, env: { ...gitEnv, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } })
const repo = (name, files) => {
  const d = path.join(sx, name)
  for (const [f, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), body) }
  gitc(d, 'init', '-q'); gitc(d, 'add', '-A'); gitc(d, 'commit', '-q', '-m', 'base')
  return fs.realpathSync(d)
}
const proj = repo('proj', { 'README.md': 'x\n', 'docs/PROJECT.md': '# Selftest project\n\nRecords: .doctrine/records\n' })
const bare = repo('bare', { 'README.md': 'x\n' })
const sub = path.join(proj, 'docs')
const reqText = "--help is not wanted: run lanes a and b; the owner said 'go' and $HOME stays literal.\n"
const req = path.join(sx, 'request.md'); fs.writeFileSync(req, reqText)
// Long enough that a launch line carrying it would pass herdr's limit; the shim's bin first, so it names herdr and claude.
const SPATH = [sbin, path.dirname(process.execPath), ...Array.from({ length: 40 }, (_, i) => `/nonexistent/selftest/padding/dir-${String(i).padStart(2, '0')}`), '/usr/bin', '/bin'].join(':')
const sEnv = (over = {}) => {
  const e = { ...process.env, HOME: shome, HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1', TMPDIR: stmp, CLAUDE_CONFIG_DIR: scfg, PATH: SPATH, DCTR_START_TIMES: '{"poll":20,"ready":2000}', ...over }
  for (const k of ['DCTR_ROLE', 'DCTR_CALLER', 'DCTR_RUN', 'DCTR_VIEW_REQUEST_DIR', 'HERDR_PANE_ID']) if (!(k in over)) delete e[k]
  for (const [k, v] of Object.entries(e)) if (v === undefined) delete e[k]
  return e
}
const startIn = (cwd, args, over) => { const r = sp(process.execPath, [cli, 'start', ...args], { cwd, env: sEnv(over), encoding: 'utf8' }); return { code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim(), rawOut: r.stdout, rawErr: r.stderr } }
// The diagnostic cut at each given spelling, in the order given, then at the temp root (herdr's echoed argv carries the
// checkout, the launch file and HOME under it): an array of its literal text and { name: i } for the i-th spelling,
// { name: 't' } for the temp root. A comparison of two such arrays tells the spellings apart, quotes around them
// included, and no diagnostic text can pass for a name. A launch file goes in as its shq spelling first (herdr echoes
// the typed line) and then raw.
const parts = (s, ...spellings) => [...spellings.map((n, i) => [n, i]), [tmp, 't']].reduce((segs, [n, i]) =>
  segs.flatMap((x) => typeof x === 'string' ? x.split(n).flatMap((y, j) => j ? [{ name: i }, y] : [y]) : [x]), [s])
// The diagnostic's literal text alone, names and paths cut out, so a prose check reads only the prose.
const prose = (s, ...spellings) => parts(s, ...spellings).map((x) => typeof x === 'string' ? x : '·').join('')
// Nothing on stdout and exactly one line on stderr, read untrimmed.
const assertOneErrLine = (r) => { assert.equal(r.rawOut, '', JSON.stringify(r)); assert.match(r.rawErr, /^[^\n]*\S[^\n]*\n$/, JSON.stringify(r)) }
const tree = () => [sx, stmp].map((d) => fs.readdirSync(d, { recursive: true }).map(String).filter((f) => !/^(shim\.(json|log)|claude\.log)$/.test(f)).sort().join('\n')).join('\n--\n')
const runDir = path.join(proj, '.doctrine', 'records', 'orchestrate')
// The file in a typed line that is exactly `sh ${shq(file)}`, unquoted as data; undefined for any other line, a
// differently quoted spelling of the same file included.
const typedFile = (line) => {
  const m = /^sh ((?:'[^']*'|\\')+)$/.exec(line ?? '')
  const file = m?.[1].replace(/'([^']*)'|\\'/g, (_, a) => a ?? "'")
  return file !== undefined && line === `sh ${shq(file)}` ? file : undefined
}
const flagOf = (argv) => { const own = argv.includes('--') ? argv.slice(0, argv.indexOf('--')) : argv, i = own.indexOf('--permission-mode'); return i >= 0 ? `--permission-mode ${own[i + 1]}` : 'none' }
// Exit 1 with one refusal line on stderr and nothing on stdout, no herdr call, no new file, no claude start.
const assertRefusedClean = (r, t0, re) => {
  assert.equal(r.code, 1, JSON.stringify(r))
  assertOneErrLine(r)
  assert.match(r.rawErr, re)
  assert.deepEqual(shimCalls(), [])
  assert.equal(tree(), t0)
  assert.equal(stubStarts().length, 0)
}

test('start claude-opus-5-5 <request> under a PATH past 1024 bytes: exit 0 printing the pane; one tab in workspace w1; one typed line sh \'<file>\' within 1024 bytes after the first fresh pane get; the file exists outside the run and the checkout; claude starts once in the checkout with DCTR_ROLE and DCTR_CALLER orchestrator, DCTR_RUN <Records>/orchestrate, the caller\'s config dir, PATH and TMPDIR, --model claude-opus-5-5, and -- then the request text last', () => {
  resetShim()
  const r = startIn(proj, ['claude-opus-5-5', req])
  const calls = shimCalls(), creates = calls.filter((e) => e.argv[1] === 'create'), runs = calls.filter((e) => e.argv[1] === 'run')
  const pane = creates[0]?.made, firstFresh = calls.findIndex((e) => e.argv[1] === 'get' && e.argv[2] === pane && e.fresh)
  const typedAt = calls.findIndex((e) => e.argv[1] === 'run'), file = typedFile(runs[0]?.argv[3]), st = stubStarts()[0], at = st ? st.argv.indexOf('--model') : -1
  const ctx = JSON.stringify({ r, calls, st, PATH: Buffer.byteLength(SPATH) })
  assert.equal(r.code, 0, ctx)
  assert.equal(r.out, `dctr-orchestrate: started the orchestrator in ${pane}`)
  assert.equal(creates.length, 1, ctx)
  assert.ok(creates[0].argv.includes('--workspace'), ctx)
  assert.equal(creates[0].argv[creates[0].argv.indexOf('--workspace') + 1], 'w1')
  assert.equal(runs.length, 1, ctx)
  assert.equal(runs[0].argv[2], pane)
  assert.ok(Boolean(file), ctx)
  assert.equal(runs[0].argv[3], `sh ${shq(file)}`)
  assert.ok(runs[0].bytes <= 1024, ctx)
  assert.ok(!runs[0].failed, ctx)
  assert.ok(firstFresh >= 0, ctx)
  assert.ok(typedAt > firstFresh, ctx)
  assert.ok(fs.existsSync(file), file)
  assert.ok(!file.startsWith(runDir + path.sep), file)
  assert.ok(!file.startsWith(proj + path.sep), file)
  assert.equal(stubStarts().length, 1, ctx)
  assert.equal(fs.realpathSync(st.cwd), proj)
  assert.equal(st.role, 'orchestrator')
  assert.equal(st.caller, 'orchestrator')
  assert.equal(st.run, runDir)
  assert.equal(st.path, SPATH)
  assert.equal(st.cfg, scfg)
  assert.equal(st.tmp, stmp)
  assert.ok(at >= 0, ctx)
  assert.equal(st.argv[at + 1], 'claude-opus-5-5')
  assert.equal(st.argv.at(-2), '--')
  assert.equal(st.argv.at(-1), reqText)
})

test('start claude-opus-5-5 from the checkout\'s docs subdirectory with no request file: exit 0; claude starts once in the checkout\'s top level with DCTR_RUN <Records>/orchestrate, no -- and the model id last', () => {
  resetShim()
  const r = startIn(sub, ['claude-opus-5-5'])
  const st = stubStarts()[0]
  assert.equal(r.code, 0, JSON.stringify({ r, st }))
  assert.equal(stubStarts().length, 1)
  assert.equal(fs.realpathSync(st.cwd), proj)
  assert.equal(st.run, runDir)
  assert.ok(!st.argv.includes('--'), JSON.stringify(st.argv))
  assert.equal(st.argv.at(-1), 'claude-opus-5-5')
})

const REFUSALS = [
  ['DCTR_ROLE set', () => proj, { DCTR_ROLE: 'a' }],
  ['DCTR_VIEW_REQUEST_DIR set', () => proj, { DCTR_VIEW_REQUEST_DIR: path.join(sx, 'views') }],
  ['no HERDR_WORKSPACE_ID', () => proj, { HERDR_WORKSPACE_ID: undefined }],
  ['no docs/PROJECT.md', () => bare, {}],
]
test('the start refusal table holds DCTR_ROLE, DCTR_VIEW_REQUEST_DIR, no HERDR_WORKSPACE_ID and no docs/PROJECT.md', () => assert.equal(REFUSALS.length, 4))
for (const [name, cwd, over] of REFUSALS) {
  test(`start with ${name}: exit 1 with one line starting dctr-orchestrate: start refused, no herdr call, no new file, nothing typed, no claude start`, () => {
    resetShim()
    const t0 = tree(), r = startIn(cwd(), ['claude-opus-5-5', req], over)
    assertRefusedClean(r, t0, /^dctr-orchestrate: start refused/)
  })
}

test('start in herdr-core with the leaked HERDR_* (HC_TERMINAL_ID t17, TERM_PROGRAM ghostty, HERDR_ENV=1, pane w2Z:p1, workspace w2Z): exit 1 with one refused line naming herdr-core, no herdr call, no new file, nothing typed (#108); the environment start got carries those five values', () => {
  resetShim()
  const t0 = tree(), r = startIn(proj, ['claude-opus-5-5', req], CORE)
  assertRefusedClean(r, t0, /^dctr-orchestrate: start refused: .*herdr-core/)
  // Without start: the environment the refusal ran in.
  const e = sEnv(CORE)
  assert.equal(e.HC_TERMINAL_ID, 't17')
  assert.equal(e.TERM_PROGRAM, 'ghostty')
  assert.equal(e.HERDR_ENV, '1')
  assert.equal(e.HERDR_PANE_ID, 'w2Z:p1')
  assert.equal(e.HERDR_WORKSPACE_ID, 'w2Z')
})

test('start with no model id, and start claude-opus-5-5 <request> more: each exit 2 with empty stdout and the usage line naming start <model id> [<request file>]; no herdr call, no new file', () => {
  resetShim()
  const t0 = tree(), none = startIn(proj, []), extra = startIn(proj, ['claude-opus-5-5', req, 'more'])
  for (const r of [none, extra]) {
    assert.equal(r.code, 2, JSON.stringify(r))
    assertOneErrLine(r)
    assert.match(r.rawErr, /^usage: .*dctr-orchestrate\.mjs start <model id> \[<request file>\]/)
  }
  assert.deepEqual(shimCalls(), [])
  assert.equal(tree(), t0)
})

test('start with a request file that does not exist: exit 1 with one stderr line and empty stdout, no herdr call, no new file', () => {
  resetShim()
  const t0 = tree(), r = startIn(proj, ['claude-opus-5-5', path.join(sx, 'absent.md')])
  assert.equal(r.code, 1, JSON.stringify(r))
  assertOneErrLine(r)
  assert.deepEqual(shimCalls(), [])
  assert.equal(tree(), t0)
})

test('start where the new pane never reads fresh within the 2000 ms wait: exit 1 with one line naming the pane, left in place and the /launch.sh file; no pane run, no close, no claude start', () => {
  resetShim(1e9)
  const r = startIn(proj, ['claude-opus-5-5', req]), calls = shimCalls(), pane = calls.find((e) => e.argv[1] === 'create')?.made
  const ctx = JSON.stringify({ r, calls })
  assert.equal(r.code, 1, ctx)
  assertOneErrLine(r)
  assert.ok(Boolean(pane), ctx)
  assert.ok(r.err.includes(pane), ctx)
  assert.match(prose(r.rawErr, pane), /left in place/)
  assert.match(prose(r.rawErr, pane), /\/launch\.sh/)
  assert.ok(!calls.some((e) => e.argv[1] === 'run' || e.argv[1] === 'close'), ctx)
  assert.equal(stubStarts().length, 0)
})

test('start where the new pane answers no agent session while reading idle, not unknown: exit 1 with one line naming the pane; at least one sessionless pane get, no pane run, no claude start', () => {
  // Lane clause 1be's case: the new pane holds no agent session but reads idle, not unknown, so it is not yet fresh.
  resetShim(BUSY, 'idle')
  const r = startIn(proj, ['claude-opus-5-5', req]), calls = shimCalls(), pane = calls.find((e) => e.argv[1] === 'create')?.made
  const sessionless = calls.filter((e) => e.argv[1] === 'get' && e.argv[2] === pane && e.fresh).length
  const ctx = JSON.stringify({ r, calls })
  assert.equal(r.code, 1, ctx)
  assertOneErrLine(r)
  assert.ok(Boolean(pane), ctx)
  assert.ok(r.err.includes(pane), ctx)
  assert.ok(sessionless > 0, ctx)
  assert.ok(!calls.some((e) => e.argv[1] === 'run'), ctx)
  assert.equal(stubStarts().length, 0)
})

{
  // E15-D280: the calling pane's mode file, where modeFile puts it under the start call's config dir.
  const mf = modeFileUnder(scfg, 'w1:p9')
  const set = (v) => { if (v === null) fs.rmSync(mf, { force: true }); else { fs.mkdirSync(path.dirname(mf), { recursive: true }); fs.writeFileSync(mf, `${v}\n`) } }
  const MODES = [['bypassPermissions', '--permission-mode bypassPermissions'], ['default', 'none'], [null, 'none']]
  test('the mode table holds bypassPermissions, default and no mode file', () => assert.equal(MODES.length, 3))
  test('start from pane w1:p9 whose mode file reads bypassPermissions: exit 0, claude starts with --permission-mode bypassPermissions; reading default, or no mode file: exit 0, claude starts with no permission flag (E15-D280)', () => {
    try {
      for (const [v, want] of rows(MODES)) {
        resetShim(); set(v)
        const r = startIn(proj, ['claude-opus-5-5', req], { HERDR_PANE_ID: 'w1:p9' }), st = stubStarts()
        assert.equal(r.code, 0, JSON.stringify({ v, r }))
        assert.equal(st.length, 1, JSON.stringify({ v, st }))
        assert.equal(flagOf(st[0].argv), want, String(v))
      }
    } finally { set(null) }
  })
  test('the launch file start wrote from pane w1:p9 with its mode file at bypassPermissions, run again unchanged after the mode file reads default and then after it is removed: claude starts with --permission-mode bypassPermissions, then none, then none (E15-D265)', () => {
    try {
      resetShim(); set('bypassPermissions')
      startIn(proj, ['claude-opus-5-5', req], { HERDR_PANE_ID: 'w1:p9' })
      const file = typedFile(shimCalls().find((e) => e.argv[1] === 'run')?.argv[3])
      set('default'); sp('/bin/sh', [file], { env: {} })
      set(null); sp('/bin/sh', [file], { env: {} })
      assert.deepEqual(stubStarts().map((s) => flagOf(s.argv)), ['--permission-mode bypassPermissions', 'none', 'none'])
    } finally { set(null) }
  })
}

{
  // A send that reached the pane and then failed, and one that failed without reaching it: start cannot tell them apart.
  const send = (fail) => {
    resetShim(BUSY, 'unknown', fail)
    const r = startIn(proj, ['claude-opus-5-5', req]), calls = shimCalls(), pane = calls.find((e) => e.argv[1] === 'create')?.made
    const file = typedFile(calls.find((e) => e.argv[1] === 'run')?.argv[3])
    return { r, pane, file, starts: stubStarts().length, closes: calls.filter((e) => e.argv[1] === 'close').length, kept: Boolean(file) && fs.existsSync(file) }
  }
  const assertSaid = (x) => {
    const ctx = JSON.stringify(x)
    assert.equal(x.r.code, 1, ctx)
    assertOneErrLine(x.r)
    const said = prose(x.r.rawErr, shq(x.file), x.file, x.pane)
    assert.doesNotMatch(said, /not typed/)
    assert.match(said, /send of the launch line failed/)
    assert.match(said, /may have been typed/)
    assert.ok(x.r.err.includes(x.pane), ctx)
    assert.ok(x.r.err.includes(x.file), ctx)
    assert.match(said, /left in place/)
    assert.equal(x.closes, 0, ctx)
    assert.ok(x.kept, ctx)
  }
  let after1
  test('start whose launch line reached the pane before its send failed: exit 1 with one line saying the send of the launch line failed and the line may have been typed, never not typed, naming the pane and the launch file as left in place; nothing closed or removed; claude started once', () => {
    after1 = send('after')
    assertSaid(after1)
    assert.equal(after1.starts, 1)
  })
  test('start whose launch line send failed without reaching the pane: the same one line as the reached case, pane and file names aside; nothing closed or removed; claude not started', () => {
    const after = after1 ?? send('after'), before = send('before')
    assertSaid(before)
    assert.equal(before.starts, 0)
    assert.deepEqual(parts(before.r.rawErr, shq(before.file), before.file, before.pane), parts(after.r.rawErr, shq(after.file), after.file, after.pane))
  })
}

test('start whose tab create fails with no reply: exit 1 with one line saying the tab create failed and a tab may have been made, never made no tab, and that /launch.sh is left in place; exactly one herdr call; no claude start', () => {
  resetShim(BUSY, 'unknown', 'tab')
  const r = startIn(proj, ['claude-opus-5-5', req]), calls = shimCalls()
  const ctx = JSON.stringify({ r, calls })
  assert.equal(r.code, 1, ctx)
  assertOneErrLine(r)
  const said = prose(r.rawErr)
  assert.doesNotMatch(said, /made no tab/)
  assert.match(said, /tab create failed/)
  assert.match(said, /may have been made/)
  assert.match(said, /\/launch\.sh is left in place/)
  assert.equal(calls.length, 1, ctx)
  assert.equal(stubStarts().length, 0)
})

test('two starts, with claude-opus-5-5 and then claude-other-model: two different absolute launch files, each outside the run and the checkout, each naming its model, and the second leaves the first\'s bytes as they were', () => {
  // Two starts in one fixture, the second with another model, so a shared path would change the first file's bytes.
  resetShim()
  startIn(proj, ['claude-opus-5-5', req])
  const first = typedFile(shimCalls().find((e) => e.argv[1] === 'run')?.argv[3]), bytes = first && fs.readFileSync(first, 'utf8')
  resetShim()
  startIn(proj, ['claude-other-model', req])
  const second = typedFile(shimCalls().find((e) => e.argv[1] === 'run')?.argv[3])
  for (const f of [first, second]) {
    assert.ok(Boolean(f) && path.isAbsolute(f), String(f))
    assert.ok(!f.startsWith(runDir + path.sep), f)
    assert.ok(!f.startsWith(proj + path.sep), f)
  }
  assert.notEqual(first, second)
  assert.equal(fs.readFileSync(first, 'utf8'), bytes)
  assert.ok(bytes.includes('claude-opus-5-5'), bytes)
  assert.ok(fs.readFileSync(second, 'utf8').includes('claude-other-model'))
})

test('start from the docs subdirectory with TMPDIR reltmp, a relative path: exit 0, and the typed launch file path is absolute and exists', () => {
  // A relative TMPDIR: the pane starts elsewhere, so the typed path and the session's TMPDIR must not depend on start's cwd.
  resetShim()
  fs.mkdirSync(path.join(sub, 'reltmp'), { recursive: true })
  try {
    const r = startIn(sub, ['claude-opus-5-5', req], { TMPDIR: 'reltmp' }), file = typedFile(shimCalls().find((e) => e.argv[1] === 'run')?.argv[3])
    assert.equal(r.code, 0, JSON.stringify({ r, file }))
    assert.ok(Boolean(file) && path.isAbsolute(file), String(file))
    assert.ok(fs.existsSync(file), file)
  } finally { fs.rmSync(path.join(sub, 'reltmp'), { recursive: true, force: true }) }
})

// ---------------------------------------------------------------- start's fixtures, without start

const call = (...a) => sp(path.join(sbin, 'herdr'), a, { env: { ...process.env, PATH: SPATH }, encoding: 'utf8' })

test('fixture PATH is over 1024 bytes, and under it herdr and claude resolve to the shim and the stub', () => {
  const sh = sp('/bin/sh', ['-c', 'command -v herdr; command -v claude'], { env: { PATH: SPATH }, encoding: 'utf8' }).stdout.trim().split('\n')
  assert.ok(Buffer.byteLength(SPATH) > 1024)
  assert.equal(sh[0], path.join(sbin, 'herdr'))
  assert.equal(sh[1], path.join(sbin, 'claude'))
})

test('fixture shim: pane get answers a booting session on reads 1 and 2 and none on read 3; pane run refuses a 1025-byte line with exit 1 and runs one within the limit with exit 0', () => {
  resetShim()
  const pane = JSON.parse(call('tab', 'create', '--workspace', 'w1').stdout).result.root_pane.pane_id
  const reads = Array.from({ length: BUSY }, () => JSON.parse(call('pane', 'get', pane).stdout).result.pane.agent_session)
  const long = call('pane', 'run', pane, 'x'.repeat(1025)), short = call('pane', 'run', pane, `echo ok > ${shq(path.join(sx, 'ran'))}`)
  try {
    for (const s of reads.slice(0, BUSY - 1)) assert.equal(s?.value, 'booting')
    assert.equal(reads[BUSY - 1], null)
    assert.equal(long.status, 1)
    assert.equal(short.status, 0)
    assert.equal(fs.readFileSync(path.join(sx, 'ran'), 'utf8'), 'ok\n')
  } finally { fs.rmSync(path.join(sx, 'ran'), { force: true }) }
})

test('fixture shim in idle mode: the third pane get answers no agent session reading idle', () => {
  resetShim(BUSY, 'idle')
  const idlePane = JSON.parse(call('tab', 'create', '--workspace', 'w1').stdout).result.root_pane.pane_id
  const idle = Array.from({ length: BUSY }, () => JSON.parse(call('pane', 'get', idlePane).stdout).result.pane).at(-1)
  assert.equal(idle.agent_session, null)
  assert.equal(idle.agent_status, 'idle')
})

const SEND_FAILS = ['after', 'before']
test('the send failure table holds after and before', () => assert.equal(SEND_FAILS.length, 2))
for (const fail of SEND_FAILS) {
  test(`fixture shim in ${fail} mode: pane run exits 1 with empty stdout and no reply on stderr, ${fail === 'after' ? 'having run the line' : 'without running the line'}`, () => {
    resetShim(BUSY, 'unknown', fail)
    const p = JSON.parse(call('tab', 'create', '--workspace', 'w1').stdout).result.root_pane.pane_id
    const r = call('pane', 'run', p, `echo ok > ${shq(path.join(sx, 'ran'))}`), ran = fs.existsSync(path.join(sx, 'ran'))
    fs.rmSync(path.join(sx, 'ran'), { force: true })
    assert.equal(r.status, 1)
    assert.equal(r.stdout, '')
    assert.match(r.stderr, /no reply/)
    assert.equal(ran, fail === 'after')
  })
}

test('fixture shim in tab mode: tab create exits 1 with empty stdout and no reply on stderr', () => {
  resetShim(BUSY, 'unknown', 'tab')
  const t = call('tab', 'create', '--workspace', 'w1')
  assert.equal(t.status, 1)
  assert.equal(t.stdout, '')
  assert.match(t.stderr, /no reply/)
})

test('fixture request text opens with -; repo proj carries docs/PROJECT.md naming Records .doctrine/records, repo bare carries none, and each is a git top level', () => {
  assert.ok(reqText.startsWith('-'))
  assert.match(fs.readFileSync(path.join(proj, 'docs/PROJECT.md'), 'utf8'), /^Records: \.doctrine\/records$/m)
  assert.equal(fs.existsSync(path.join(bare, 'docs/PROJECT.md')), false)
  assert.ok(fs.existsSync(path.join(proj, '.git')))
  assert.ok(fs.existsSync(path.join(bare, '.git')))
})
