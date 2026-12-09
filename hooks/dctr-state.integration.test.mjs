// node:test suite over the exports of hooks/dctr-state.mjs that need a real process, git or a stand-in host binary,
// the rest being tested in process in hooks/dctr-state.test.mjs. The calls that always exec `herdr` or a herdr-core
// binary (herdrText, hostExec, publishToken, waitReady, and alertPaused given a pane) run in a child node process per
// case that imports dctr-state.mjs, with a stub first on that child's PATH only, under the names herdr and hc: the stub
// logs each call as one JSON line { bin, args, stdin } and answers with the reply STUB_REPLIES lists at that call's
// index (the last one past the end), a reply being { out, err, code }. The child prints its result as JSON, which is
// compared whole. standDown runs in a child too, since it exits. treeHash runs in process over git repos under the temp
// dir, with GIT_CEILING_DIRECTORIES at it and no system or global git config; it carries the cases of
// hooks/dctr-cycle.selftest.mjs clauses 1m, 1m2, 1n and 1o. dropGoneGates' lock wait runs in process against a lock
// whose holder is a live child, and pidAlive, claimHeld and runLockDead read the pid of a child that has exited. Every
// HERDR_*, DCTR_* and GIT_* variable, HC_TERMINAL_ID and TERM_PROGRAM is cleared from this process's environment at
// load, and each child gets TMPDIR and CLAUDE_CONFIG_DIR under a fresh dir. Every fixture is proved as data without the
// unit. Titles name the inputs their test runs and the outcome asserted for them, nothing beyond those inputs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync, execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { treeHash, dropGoneGates, gatesDir, pidAlive, claimHeld, runLockDead, autoCycleDir } from './dctr-state.mjs'
import { treeExcludes } from './dctr-pauses.mjs'

for (const k of Object.keys(process.env)) if (/^(HERDR_|DCTR_|GIT_)/.test(k) || ['HC_TERMINAL_ID', 'TERM_PROGRAM'].includes(k)) delete process.env[k]

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-state-int-')))
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }))
if (root.includes(path.delimiter)) throw new Error(`the temp dir ${root} holds '${path.delimiter}', which would split it on PATH`)
// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
let nDir = 0
const fresh = () => { const d = path.join(root, `t${++nDir}`); fs.mkdirSync(d); return d }
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
// Runs fn with process.env holding `vars` (undefined deletes a key), then puts every key back as it was.
const withEnv = (vars, fn) => {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]))
  const set = (o) => { for (const [k, v] of Object.entries(o)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } }
  set(vars)
  try { return fn() } finally { set(saved) }
}

// ---------------------------------------------------------------- the stub and the child

const STUB = `#!/usr/bin/env node
import('node:fs').then((fs) => {
  let stdin = ''
  try { stdin = fs.readFileSync(0, 'utf8') } catch { /* no stdin */ }
  const log = process.env.STUB_LOG
  const n = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\\n').filter(Boolean).length : 0
  fs.appendFileSync(log, JSON.stringify({ bin: process.argv[1].split('/').pop(), args: process.argv.slice(2), stdin }) + '\\n')
  const replies = JSON.parse(process.env.STUB_REPLIES || '[{}]')
  const r = replies[Math.min(n, replies.length - 1)]
  process.stdout.write(r.out ?? '')
  process.stderr.write(r.err ?? '')
  process.exitCode = r.code ?? 0
})
`
const bin = path.join(root, 'bin')
fs.mkdirSync(bin)
for (const name of ['herdr', 'hc']) { fs.writeFileSync(path.join(bin, name), STUB); fs.chmodSync(path.join(bin, name), 0o755) }
const STATE = pathToFileURL(path.join(import.meta.dirname, 'dctr-state.mjs')).href

// The calls a stub log holds; none when there is no log.
const calls = (log) => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
// A case's environment: the stub's bin first on PATH, TMPDIR and CLAUDE_CONFIG_DIR under `dir`, the log in `dir`.
const caseEnv = (dir, replies = [{}]) => ({ ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, TMPDIR: dir, CLAUDE_CONFIG_DIR: path.join(dir, 'config'), STUB_LOG: path.join(dir, 'stub.log'), STUB_REPLIES: JSON.stringify(replies) })
// Runs `body` as an ES module in a child node with `S` the dctr-state module and `out(v)` printing v as JSON. Throws a
// plain Error, never an assertion, when the child did not exit on its own.
const child = (body, env) => {
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import * as S from ${JSON.stringify(STATE)}\nconst out = (v) => process.stdout.write(JSON.stringify(v))\n${body}`], { env, encoding: 'utf8', timeout: 60000 })
  if (r.error || r.signal || r.status === null) throw new Error(`the child did not exit: ${r.error?.message ?? `signal ${r.signal}`}`)
  return r
}
// A child's printed JSON, throwing with its stderr when it exited non-zero or printed nothing.
const result = (r) => { if (r.status !== 0 || !r.stdout) throw new Error(`the child exited ${r.status}: ${r.stderr}`); return JSON.parse(r.stdout) }
// A thrown error as the child prints it.
const CAUGHT = 'const caught = (e) => ({ threw: e.message.split("\\n")[0], status: e.status ?? null, stderr: String(e.stderr ?? "") })'

test('fixture proof: herdr and hc on a case\'s PATH are the stub, which logs { bin, args, stdin } per call and answers the reply at that call\'s index, the last past the end, run without dctr-state.mjs', () => {
  const dir = fresh(), env = caseEnv(dir, [{ out: 'one', code: 0 }, { out: 'two', err: 'e2', code: 3 }])
  assert.equal(env.PATH.split(path.delimiter).find((d) => fs.existsSync(path.join(d, 'herdr'))), bin)
  assert.equal(env.PATH.split(path.delimiter).find((d) => fs.existsSync(path.join(d, 'hc'))), bin)
  const a = spawnSync('herdr', ['pane', 'get'], { env, encoding: 'utf8' }), b = spawnSync('hc', ['ls'], { env, encoding: 'utf8', input: 'in' }), c = spawnSync('herdr', ['x'], { env, encoding: 'utf8' })
  assert.deepStrictEqual([a.stdout, a.status, b.stdout, b.stderr, b.status, c.stdout, c.status], ['one', 0, 'two', 'e2', 3, 'two', 3])
  assert.deepStrictEqual(calls(env.STUB_LOG), [{ bin: 'herdr', args: ['pane', 'get'], stdin: '' }, { bin: 'hc', args: ['ls'], stdin: 'in' }, { bin: 'herdr', args: ['x'], stdin: '' }])
})

// ---------------------------------------------------------------- herdrText, hostExec

test('herdrText([pane, read, w1:p1, --source, recent, --lines, 80]) returns the stub\'s stdout "line one\\n  {not json}\\n" as text, making that one call with no stdin', () => {
  const dir = fresh(), env = caseEnv(dir, [{ out: 'line one\n  {not json}\n' }])
  assert.deepStrictEqual(result(child(`out(S.herdrText(['pane', 'read', 'w1:p1', '--source', 'recent', '--lines', '80']))`, env)), 'line one\n  {not json}\n')
  assert.deepStrictEqual(calls(env.STUB_LOG), [{ bin: 'herdr', args: ['pane', 'read', 'w1:p1', '--source', 'recent', '--lines', '80'], stdin: '' }])
})
test('herdrText throws when herdr exits 1 with stderr boom, the error carrying status 1 and that stderr', () => {
  const dir = fresh(), env = caseEnv(dir, [{ err: 'boom', code: 1 }])
  assert.deepStrictEqual(result(child(`${CAUGHT}\ntry { S.herdrText(['pane', 'read', 'w1:p1']); out('returned') } catch (e) { out(caught(e)) }`, env)),
    { threw: 'Command failed: herdr pane read w1:p1', status: 1, stderr: 'boom' })
})
test('hostExec(hc, [get, t1]) returns hc\'s stdout with no stdin, and hostExec(hc, [attach, t1], "typed\\r") hands hc that input on stdin', () => {
  const dir = fresh(), env = caseEnv(dir, [{ out: '{"state":"live"}' }, { out: '' }])
  assert.deepStrictEqual(result(child(`out([S.hostExec('hc', ['get', 't1']), S.hostExec('hc', ['attach', 't1'], 'typed\\r')])`, env)), ['{"state":"live"}', ''])
  assert.deepStrictEqual(calls(env.STUB_LOG), [{ bin: 'hc', args: ['get', 't1'], stdin: '' }, { bin: 'hc', args: ['attach', 't1'], stdin: 'typed\r' }])
})
test('hostExec throws when hc exits 2 with stderr refused, the error carrying status 2 and that stderr', () => {
  const dir = fresh(), env = caseEnv(dir, [{ err: 'refused', code: 2 }])
  assert.deepStrictEqual(result(child(`${CAUGHT}\ntry { S.hostExec('hc', ['rm', 't1']); out('returned') } catch (e) { out(caught(e)) }`, env)),
    { threw: 'Command failed: hc rm t1', status: 2, stderr: 'refused' })
})
test('hostExec inside withDirLock, with the held lock\'s mtime set an hour back, leaves that mtime within 10s of the call', () => {
  const dir = fresh(), env = caseEnv(dir)
  const r = result(child(`import fs from 'node:fs'
const lockDir = ${JSON.stringify(path.join(dir, 'locked'))}
out(S.withDirLock(lockDir, () => {
  const lock = lockDir + '/placement.lock', old = new Date(Date.now() - 3600000)
  fs.utimesSync(lock, old, old)
  const aged = fs.statSync(lock).mtimeMs, t0 = Date.now()
  S.hostExec('hc', ['ls'])
  return { agedBy: t0 - aged > 3500000, renewed: Math.abs(fs.statSync(lock).mtimeMs - Date.now()) < 10000 }
}))`, env))
  assert.deepStrictEqual(r, { agedBy: true, renewed: true })
})

// ---------------------------------------------------------------- publishToken

const tokenArgs = (pane, value) => ['pane', 'report-metadata', pane, '--source', 'custom:autocycle', '--token', `autocycle=${value}`, '--ttl-ms', '86400000']
const PUBLISH = `const logs = []\nconst pub = (p, v) => S.publishToken(p, v, (m) => logs.push(m))`
test('publishToken(w1:p1) publishes v1 (true, one call), not v1 again (false, no call), then v2 (true, one call), and the token file holds "v2"; an empty pane is false with no call', () => {
  const dir = fresh(), env = caseEnv(dir)
  assert.deepStrictEqual(result(child(`${PUBLISH}\nout({ r: [pub('w1:p1', 'v1'), pub('w1:p1', 'v1'), pub('w1:p1', 'v2'), pub('', 'v3')], logs })`, env)), { r: [true, false, true, false], logs: [] })
  assert.deepStrictEqual(calls(env.STUB_LOG).map((c) => c.args), [tokenArgs('w1:p1', 'v1'), tokenArgs('w1:p1', 'v2')])
  assert.equal(fs.readFileSync(path.join(dir, 'dctr-autocycle', 'token-w1_p1.txt'), 'utf8'), '"v2"')
})
test('publishToken(w1:p1, v1) with herdr exiting 1 is false, logs "autocycle token not published (<first line of the error>)", writes no token file, and calls herdr again on the next try', () => {
  const dir = fresh(), env = caseEnv(dir, [{ err: 'no server', code: 1 }])
  const line = `autocycle token not published (Command failed: herdr ${tokenArgs('w1:p1', 'v1').join(' ')})`
  assert.deepStrictEqual(result(child(`${PUBLISH}\nout({ r: [pub('w1:p1', 'v1'), pub('w1:p1', 'v1')], logs })`, env)), { r: [false, false], logs: [line, line] })
  assert.equal(calls(env.STUB_LOG).length, 2)
  assert.equal(fs.existsSync(path.join(dir, 'dctr-autocycle', 'token-w1_p1.txt')), false)
})

// ---------------------------------------------------------------- alertPaused given a pane

const HEAD = '- State: Open\n- auto-cycle: on cap 10 tier 60%\n- auto-cycle: warned s 60%'
const R7R = 'waiting for your permission approval'
const toastArgs = ['notification', 'show', 'proj e8-fixture: doctrine auto-cycle paused', '--body', `${R7R}. approve or deny in the pane`, '--sound', 'request']
const ALERT = (rec) => `const logs = []\nconst alert = () => S.alertPaused({ recordPath: ${JSON.stringify(rec)}, repo: 'proj', phase: 'e8-fixture', paneId: 'w1:p1', sessionId: null, log: (m) => logs.push(m) })`
test('alertPaused given pane w1:p1 over a standing R7 publishes the paused token and raises one toast (true), then raises nothing (false, no call)', () => {
  const dir = fresh(), rec = path.join(dir, 'r.md'), env = caseEnv(dir)
  fs.writeFileSync(rec, `${HEAD}\n- auto-cycle paused: ${R7R}\n`)
  assert.deepStrictEqual(result(child(`${ALERT(rec)}\nout({ r: [alert(), alert()], logs })`, env)), { r: [true, false], logs: [] })
  assert.deepStrictEqual(calls(env.STUB_LOG).map((c) => c.args), [tokenArgs('w1:p1', `auto-cycle paused·${R7R}`), toastArgs])
})
test('alertPaused given pane w1:p1 over a standing R7 with herdr exiting 1 is still true and logs the token and the toast failures with each error\'s first line', () => {
  const dir = fresh(), rec = path.join(dir, 'r.md'), env = caseEnv(dir, [{ err: 'no server', code: 1 }])
  fs.writeFileSync(rec, `${HEAD}\n- auto-cycle paused: ${R7R}\n`)
  assert.deepStrictEqual(result(child(`${ALERT(rec)}\nout({ r: alert(), logs })`, env)), {
    r: true,
    logs: [`autocycle token not published (Command failed: herdr ${tokenArgs('w1:p1', `auto-cycle paused·${R7R}`).join(' ')})`, `auto-cycle toast not raised (Command failed: herdr ${toastArgs.join(' ')})`],
  })
})

// ---------------------------------------------------------------- waitReady

const paneReply = (pane) => ({ out: JSON.stringify({ result: { pane } }) })
const NOT_FOUND = { err: '{"error":{"code":"pane_not_found","message":"no pane w1:p1"}}', code: 1 }
// waitReady cases: the options, the stub's replies, and what the child sees: 'ready', or the message fail was called
// with; and the number of `pane get` calls. times are { poll: 10, ready: 50 }, so a wait that never reads ready polls 6 times.
const WAITS = {
  'fresh, a pane with no session reading unknown': [{ fresh: true }, [paneReply({ agent_status: 'unknown' })], 'ready', 1],
  'fresh, a pane holding session abc reading unknown': [{ fresh: true }, [paneReply({ agent_session: { value: 'abc' }, agent_status: 'unknown' })], 'the pane w1:p1 did not read ready for the launch line within 50ms', 6],
  'not fresh, working twice then idle': [{}, [paneReply({ agent_status: 'working' }), paneReply({ agent_status: 'working' }), paneReply({ agent_status: 'idle' })], 'ready', 3],
  'not fresh, done': [{}, [paneReply({ agent_status: 'done' })], 'ready', 1],
  'not fresh, always working': [{}, [paneReply({ agent_status: 'working' })], 'the pane w1:p1 did not read ready after the launch line within 50ms', 6],
  'not fresh, herdr exiting 1 with plain stderr': [{}, [{ err: 'transport', code: 1 }], 'the pane w1:p1 did not read ready after the launch line within 50ms', 6],
  'not fresh, herdr answering nothing': [{}, [{ out: '' }], 'the pane w1:p1 did not read ready after the launch line within 50ms', 6],
  'not fresh, pane_not_found': [{}, [NOT_FOUND], 'the pane w1:p1 is gone', 1],
  'resume, idle in session s-new, restore file naming s-new': [{ resume: true, restored: 's-new' }, [paneReply({ agent_session: { value: 's-new' }, agent_status: 'idle' })], 'ready', 1],
  'resume, idle in session s-new, restore file naming s-old': [{ resume: true, restored: 's-old' }, [paneReply({ agent_session: { value: 's-new' }, agent_status: 'idle' })], 'the pane w1:p1 did not read ready after /clear, its restore file naming the session herdr reports there, within 50ms', 6],
}
test('waitReady(w1:p1) at poll 10ms and ready 50ms: ready for a fresh pane with no session reading unknown, idle after two working readings, done, and on resume with the restore file naming the pane\'s session; fail named per case for a fresh pane holding a session, always working, a transport failure, an empty answer and a restore file naming another session (6 calls), and at once for pane_not_found', () => {
  for (const [name, [opts, replies, want, n]] of rows(WAITS)) {
    const dir = fresh(), env = caseEnv(dir, replies)
    if (opts.restored) write(path.join(dir, 'dctr-autocycle', 'pane-w1_p1.restored'), JSON.stringify({ session_id: opts.restored }))
    const body = `try { S.waitReady('w1:p1', { fresh: ${Boolean(opts.fresh)}, resume: ${Boolean(opts.resume)}, times: { poll: 10, ready: 50 }, fail: (m) => { throw Object.assign(new Error(m), { failed: true }) } }); out('ready') } catch (e) { if (!e.failed) throw e; out(e.message) }`
    assert.equal(result(child(body, env)), want, name)
    assert.deepStrictEqual(calls(env.STUB_LOG), Array.from({ length: n }, () => ({ bin: 'herdr', args: ['pane', 'get', 'w1:p1'], stdin: '' })), name)
  }
})
test('fixture proof: the WAITS table has 10 rows, its replies parse as herdr pane get answers or carry the pane_not_found code, read without waitReady', () => {
  assert.equal(Object.keys(WAITS).length, 10)
  for (const [name, [, replies]] of Object.entries(WAITS)) for (const r of replies) {
    if (r.out) assert.ok(JSON.parse(r.out).result.pane, name)
    if (r.err?.startsWith('{')) assert.equal(JSON.parse(r.err).error.code, 'pane_not_found', name)
  }
})

// ---------------------------------------------------------------- standDown

test('standDown(Stop, auto-cycle, a session read as s1 at the call) exits 0, prints "dctr: auto-cycle skipped — no record" on stderr and nothing after, and appends that stand-down to <TMPDIR>/dctr-s1/hook.log', () => {
  const dir = fresh(), env = caseEnv(dir)
  const r = child(`let sid = null\nconst sd = S.standDown('Stop', 'auto-cycle', () => sid)\nsid = 's1'\nsd('no record')\nprocess.stdout.write('after')`, env)
  assert.deepStrictEqual([r.status, r.stdout, r.stderr], [0, '', 'dctr: auto-cycle skipped — no record\n'])
  assert.match(fs.readFileSync(path.join(dir, 'dctr-s1', 'hook.log'), 'utf8'), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z Stop auto-cycle skipped — no record\n$/)
})
test('standDown with a session read as null exits 0, prints the stand-down on stderr, and writes no state dir', () => {
  const dir = fresh(), env = caseEnv(dir)
  const r = child(`S.standDown('SessionStart', 'restore', () => null)('unreadable payload')\nprocess.stdout.write('after')`, env)
  assert.deepStrictEqual([r.status, r.stdout, r.stderr], [0, '', 'dctr: restore skipped — unreadable payload\n'])
  assert.deepStrictEqual(fs.readdirSync(dir).filter((f) => f.startsWith('dctr-')), [])
})

// ---------------------------------------------------------------- pidAlive, claimHeld, runLockDead on an exited child

test('pidAlive, claimHeld and runLockDead read the pid of a child that has exited as dead: false, not held, dead', () => {
  const dir = fresh()
  const pid = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }).stdout
  fs.writeFileSync(path.join(dir, 'c.claim'), JSON.stringify({ pid: Number(pid) }))
  fs.writeFileSync(path.join(dir, 'run.lock'), `pid ${pid}\nns -\ntoken t\n`)
  assert.deepStrictEqual([pidAlive(pid), claimHeld(path.join(dir, 'c.claim')), runLockDead(path.join(dir, 'run.lock'))], [false, false, true])
})

// ---------------------------------------------------------------- dropGoneGates behind a live holder

test('dropGoneGates with the gates lock held by a live child, 20s old, logs "moved gates not dropped (lock on dctr-gates timed out after 5000ms); they stay" and keeps the gate answered not_found', async () => {
  const dir = fresh()
  const holder = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
  try {
    await new Promise((resolve, reject) => { holder.once('spawn', resolve); holder.once('error', reject) })
    withEnv({ TMPDIR: dir }, () => {
      write(path.join(gatesDir(), 's1.dctr-gate-1.json'), JSON.stringify({ tabId: '', paneId: 'w1:p1' }))
      const lock = path.join(gatesDir(), 'placement.lock')
      fs.mkdirSync(lock); fs.writeFileSync(path.join(lock, 'pid'), String(holder.pid))
      const old = new Date(Date.now() - 20000); fs.utimesSync(lock, old, old)
      assert.equal(pidAlive(String(holder.pid)), true)
      const logs = []
      dropGoneGates((m) => logs.push(m), () => 'not_found')
      assert.deepStrictEqual(logs, ['moved gates not dropped (lock on dctr-gates timed out after 5000ms); they stay'])
      assert.deepStrictEqual(fs.readdirSync(gatesDir()).sort(), ['placement.lock', 's1.dctr-gate-1.json'])
    })
  } finally { holder.kill('SIGKILL') }
})

// ---------------------------------------------------------------- treeHash (cycle selftest clauses 1m, 1m2, 1n, 1o)

const GIT_ENV = { GIT_CEILING_DIRECTORIES: root, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
Object.assign(process.env, GIT_ENV)
const git = (repo, ...args) => execFileSync('git', ['-C', repo, '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const repo = (dir, ignore) => {
  fs.mkdirSync(dir, { recursive: true })
  git(dir, 'init', '-q')
  write(path.join(dir, 'src.txt'), 'one\n'); write(path.join(dir, '.gitignore'), ignore)
  git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'init')
  return dir
}
const EX = (r) => treeExcludes(path.join(r, '.doctrine/records/r.md'), r)

test('treeHash (clauses 1m, 1m2, 1n, 1o) over one repo: a commit of the memory file, a handoff, the record, its run-state file and a removed stop file changes nothing; an edit changes it, as do a same-size same-mtime edit and a notes/run-state.md; the real index is left as it was; two repos give the sha1 of both ids, no git object in either; the repo named twice gives the one repo\'s id', () => {
  const tmp = fresh()
  withEnv({ TMPDIR: tmp }, () => {
    const h1 = repo(path.join(tmp, 'hash1'), '')
    write(path.join(h1, 'SESSION_MEMORY.md'), 'm1'); write(path.join(h1, 'docs/handoffs/a.md'), 'h1'); write(path.join(h1, '.doctrine/records/r.md'), 'r1')
    git(h1, 'add', '-A'); git(h1, 'commit', '-q', '-m', 'docs(session): one')
    write(path.join(h1, 'leftover.txt'), 'dirty')
    const indexView = () => `${git(h1, 'status', '--porcelain')}|${git(h1, 'diff', '--cached', '--name-only')}|${git(h1, 'ls-files', '--stage')}`
    const viewBefore = indexView()
    const hA = treeHash([h1], EX)
    const viewAfter = indexView()
    write(path.join(h1, 'SESSION_MEMORY.md'), 'm2'); write(path.join(h1, 'docs/handoffs/b.md'), 'h2'); write(path.join(h1, '.doctrine/records/r.md'), 'r2')
    write(path.join(h1, '.doctrine/auto-cycle.stop'), ''); write(path.join(h1, '.doctrine/records/r-run-state.md'), 'c')
    git(h1, 'add', '-A'); git(h1, 'commit', '-q', '-m', 'docs(session): two'); fs.rmSync(path.join(h1, '.doctrine/auto-cycle.stop'))
    const hB = treeHash([h1], EX)
    write(path.join(h1, 'src.txt'), 'two\n'); fs.utimesSync(path.join(h1, 'src.txt'), 1700000000, 1700000000)
    const hC = treeHash([h1], EX)
    git(h1, 'config', 'core.trustctime', 'false'); git(h1, 'add', 'src.txt')
    const srcStat = fs.statSync(path.join(h1, 'src.txt'))
    write(path.join(h1, 'src.txt'), 'six\n'); fs.utimesSync(path.join(h1, 'src.txt'), 1700000000, 1700000000)
    const hD = treeHash([h1], EX)
    write(path.join(h1, 'notes/run-state.md'), 'real work')
    const hE = treeHash([h1], EX)
    const h2 = repo(path.join(tmp, 'hash2'), 'SESSION_MEMORY.md\ndocs/handoffs/\n')
    const hTwo = treeHash([h1, h2], EX), hSecond = treeHash([h2], () => []), hTwice = treeHash([h1, h1], EX)
    const isObject = (r, id) => { try { git(r, 'cat-file', '-e', id); return true } catch { return false } }
    // clause 1m
    assert.match(hA, /^[0-9a-f]{40}$/)
    assert.deepStrictEqual([hA === hB, hB === hC], [true, false])
    // clause 1m2, with the fixture's same size and mtime checked
    assert.deepStrictEqual([hD === hC, hE === hD], [false, false])
    assert.deepStrictEqual([fs.statSync(path.join(h1, 'src.txt')).mtimeMs, fs.statSync(path.join(h1, 'src.txt')).size], [srcStat.mtimeMs, srcStat.size])
    // clause 1n
    assert.equal(viewAfter, viewBefore)
    assert.ok(viewBefore.startsWith('?? leftover.txt|'), viewBefore)
    // clause 1o
    assert.match(hTwo, /^[0-9a-f]{40}$/)
    assert.deepStrictEqual([hTwo === hE, hTwo === hSecond, isObject(h1, hTwo), isObject(h2, hTwo), isObject(h1, hE)], [false, false, false, false, true])
    assert.equal(hTwice, hE)
    assert.deepStrictEqual(fs.readdirSync(autoCycleDir()).filter((f) => f.startsWith('index.')), [])
  })
})
test('treeHash over a directory in no repo throws, and leaves no temporary index in the autocycle dir', () => {
  const tmp = fresh(), plain = path.join(tmp, 'plain')
  fs.mkdirSync(plain)
  withEnv({ TMPDIR: tmp }, () => {
    assert.throws(() => treeHash([plain], () => []), (e) => e.status === 128)
    assert.deepStrictEqual(fs.readdirSync(autoCycleDir()).filter((f) => f.startsWith('index.')), [])
  })
})
test('fixture proof: a repo made by repo() has one commit and a clean status, and a dir beside it under the ceiling is in no repo, read without treeHash', () => {
  const tmp = fresh(), r = repo(path.join(tmp, 'r'), ''), plain = path.join(tmp, 'plain')
  fs.mkdirSync(plain)
  assert.deepStrictEqual([git(r, 'rev-list', '--count', 'HEAD'), git(r, 'status', '--porcelain')], ['1', ''])
  assert.throws(() => git(plain, 'rev-parse', '--show-toplevel'))
})
