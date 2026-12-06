// node:test suite driving hooks/dctr-pane.mjs as the command it is, and the parts of its lock that need a real process.
// The launcher runs with a tripwire `herdr` on PATH that records every call, answers `pane process-info` with a live
// script(1) recorder (herdr's pane_not_found reply on stderr instead when DCTR_TEST_PROCINFO_GONE is set), fails `pane get` (with herdr's pane_not_found reply on stderr when DCTR_TEST_PANE_GONE is set)
// and answers layout, split and tab create: type's refusals before its recorder lookup (the TYPE_REFUSALS rows) and
// profile's refusal of a one-word description, each calling herdr zero times, a valid write
// reaching send-text, a write refused when the recorder lookup answers the pane gone, enter, own and read, the unread window, open's refusal on a lookup that failed, the session id,
// reopening a pane herdr reports gone, open from a Codex shell (CODEX_SESSION_ID with no CLAUDE_CODE_SESSION_ID), and
// overflow to a tab with its sweeps. Then the lock's renewal across a slow herdr call, in a sandbox where
// `bwrap --unshare-pid` runs and on this host otherwise; the launcher through a symlinked hooks directory; and one table
// over the fake host (hooks/dctr-host.fake.mjs), every row in the herdr TUI and in herdr-core, which needs python3 (the
// herdr-core rows type through it). Every child this file spawns gets this process's environment less the variables the
// launcher, the tripwire and the fake read (DCTR_*, HERDR_*, HC_*, TERM_PROGRAM, CODEX_SESSION_ID,
// CLAUDE_CODE_SESSION_ID), with only what the test sets put back; each launcher run also gets a TMPDIR the test
// controls, so no marker in the invoking shell's marker directory reaches it. The one exception is named below. A
// file reader here reads a missing file as absent and throws on any other error. A title names the case its fixture belongs to and that fixture's answer; arguments a title does
// not name are the test's own. Tests of one block run in order on the fixture state the block's earlier tests leave,
// as the clauses of the selftest they replace did. Fixture proofs read the fixture without the launcher. The skip
// conditions (bwrap absent, as the probe below reads it) are the old selftest's. Every child this file spawns runs
// under a timeout that kills it with SIGKILL, and a child that times out, fails to spawn or dies on a signal throws
// its error rather than failing an assertion, except the bwrap probe, whose failure is the skip, the python3 probe,
// whose failure to spawn is the fact it asserts, the opens of the 'within the bound' row, each killed at OPEN_BOUND_MS
// and its timeout asserted, since the bound is that row's outcome, the killed holder, whose entering its section is
// asserted before its ending is judged and whose SIGKILL from this file is asserted, and the live renewal holder, whose lock being broken under it is asserted before its ending is judged. One call spawns from this process through the code under test rather than through this file: the slow
// tripwire's one herdr call in the released-lock test, through dctr-state's herdr() under its own HERDR_TIMEOUT_MS and
// SIGTERM, whose error throws, and whose child inherits this process's whole environment, with PATH and
// DCTR_TEST_HERDR_SLEEP set by that test. The fake host's own children are not bounded, and its supervisors die with this process. Files go under a temp directory this file makes and removes in `after`; a test
// that moves TMPDIR puts it back in a finally. Every module-scope table, emptied, trips a test.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a test means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { SIDE_CAP, isSideSeat, shq } from './dctr-naming.mjs'
import { acquireLock, breakIfOrphaned, herdr, ownPidNs, panesDir, PIDLESS_STALE_FACTOR, releaseLock, stateDir } from './dctr-state.mjs'

// fileURLToPath, not `.pathname`, which percent-encodes: under a path containing a space the launcher's own isMain
// comparison failed and every subcommand became a silent exit-0 no-op.
const HERE = path.dirname(fileURLToPath(import.meta.url))
const LAUNCHER = path.join(HERE, 'dctr-pane.mjs')
// The tripwire's, the slow shim's and the fake's bins go first on PATH, which a ':' would split so an installed herdr,
// herdr-app or hc answered instead. Checked before anything is made.
const tmpRoot = fs.realpathSync(path.resolve(os.tmpdir()))
if (tmpRoot.includes(':')) throw new Error(`the temp directory ${JSON.stringify(tmpRoot)} holds a ':', which would split a bin's PATH entry and put the installed host CLIs on PATH`)
const tmp = fs.mkdtempSync(path.join(tmpRoot, 'dctr-pane-int-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const LIMIT = { killSignal: 'SIGKILL' }
// spawnSync bounded at ms; a timeout, a failed spawn or a death by signal throws, so it is never read as an assertion's failure.
const sp = (cmd, args, opts = {}, ms = 30000) => {
  const r = spawnSync(cmd, args, { ...opts, ...LIMIT, timeout: ms })
  if (r.error) throw r.error
  if (r.status === null) throw new Error(`${cmd} died on ${r.signal}`)
  return r
}
// Run fn with TMPDIR at tmp, and put TMPDIR back however fn ends.
const underTmp = (fn) => async () => {
  const old = process.env.TMPDIR
  process.env.TMPDIR = tmp
  try { return await fn() } finally { if (old === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = old }
}
const noDead = () => !fs.readdirSync(tmp).some((f) => f.includes('.dead.'))
// This process's environment less every variable the launcher, the tripwire or the fake host reads, so an inherited one
// cannot change a child's answer; a test sets what it means on top.
const SCRUBBED = /^(DCTR_|HERDR_|HC_)|^(TERM_PROGRAM|CODEX_SESSION_ID|CLAUDE_CODE_SESSION_ID)$/
const scrub = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k]) => !SCRUBBED.test(k)))
// A file's text, or `absent` when there is no such file; any other error throws.
const readOr = (f, absent) => { try { return fs.readFileSync(f, 'utf8') } catch (e) { if (e.code === 'ENOENT') return absent; throw e } }
// A file's mtime, or null when there is no such file; any other error throws.
const mtimeOr = (f) => { try { return fs.statSync(f).mtimeMs } catch (e) { if (e.code === 'ENOENT') return null; throw e } }

test('scrub on an environment carrying every variable the launcher, the tripwire and the fake read, and DCTR_SESSION_ID: only PATH and TMPDIR are left', () => {
  const planted = { PATH: '/p', TMPDIR: '/t', CODEX_SESSION_ID: 'c', CLAUDE_CODE_SESSION_ID: 's', DCTR_TEST_INJECT: 'i', DCTR_TEST_PANE_GONE: '1',
    DCTR_TEST_PROCINFO_GONE: '1', DCTR_TEST_HERDR_SLEEP: '9', DCTR_FAKE_FAIL: '{}', DCTR_FAKE_STATE: '/s', DCTR_FAKE_CALLS: '/c', DCTR_FAKE_OWNER: '1',
    DCTR_FAKE_TEE: '/e', DCTR_FAKE_FAIL_IN_PANE: '{}', DCTR_SESSION_ID: 'x', DCTR_VIEW_REQUEST_DIR: '/v', HC_TERMINAL_ID: 't1',
    HERDR_ENV: '1', HERDR_PANE_ID: 'p', HERDR_TAB_ID: 't', HERDR_WORKSPACE_ID: 'w', TERM_PROGRAM: 'herdr' }
  assert.deepStrictEqual(scrub(planted), { PATH: '/p', TMPDIR: '/t' })
})

// ---------------------------------------------------------------- the tripwire herdr

const bin = path.join(tmp, 'bin')
const calls = path.join(tmp, 'herdr-calls')
fs.mkdirSync(bin)
// The tripwire records every invocation. It ANSWERS `pane process-info` with a live `script` recorder and succeeds on a
// send, because a tripwire that fails everything makes a good write die in the recorder guard and never reach
// `send-text`. `pane get` still fails, because open's refusal on a lookup that failed needs a lookup that cannot answer.
fs.writeFileSync(path.join(bin, 'herdr'), `#!/usr/bin/env bash
echo "$@" >> ${shq(calls)}
case "$1 $2" in
  "pane process-info")
    # With DCTR_TEST_PROCINFO_GONE, herdr's real reply for a pane that no longer exists: exit 1, the code on stderr.
    if [ -n "$DCTR_TEST_PROCINFO_GONE" ]; then
      echo '{"error":{"code":"pane_not_found","message":"pane not found"},"id":"cli:pane:process-info"}' >&2; exit 1
    fi
    [ -n "$DCTR_TEST_INJECT" ] && printf '%s' '---(more)---' >> "$DCTR_TEST_INJECT"
    echo '{"result":{"process_info":{"foreground_processes":[{"name":"script"}]}}}'; exit 0 ;;
  # TWO ways a lookup can fail. Without DCTR_TEST_PANE_GONE this is a transport failure: exit 1, no output. With it,
  # this is herdr's real reply for a pane that does not exist, exit 1 WITH a code on STDERR, where the real herdr puts it.
  "pane get")
    if [ -n "$DCTR_TEST_PANE_GONE" ]; then
      echo '{"error":{"code":"pane_not_found","message":"pane not found"},"id":"cli:pane:get"}' >&2
    fi
    exit 1 ;;
  "pane layout") echo '{"result":{"layout":{"panes":[{"pane_id":"w1:p1"},{"pane_id":"w1:i0"},{"pane_id":"w1:i1"},{"pane_id":"w1:i2"},{"pane_id":"w1:i3"},{"pane_id":"w1:i4"},{"pane_id":"w1:i5"}]}}}'; exit 0 ;;
  "pane split") echo '{"result":{"pane":{"pane_id":"w1:pNEW"}}}'; exit 0 ;;
  # Workspace-PREFIXED, as herdr really answers: tabCreateArgs passes --workspace.
  "tab create") echo '{"result":{"tab":{"tab_id":"w1:t7"},"root_pane":{"pane_id":"w1:p7"}}}'; exit 0 ;;
  *) echo '{"result":{}}'; exit 0 ;;
esac
`)
fs.chmodSync(path.join(bin, 'herdr'), 0o755)
const callLog = () => readOr(calls, '').trim()
const herdrCalls = () => callLog().split('\n').filter(Boolean).length
const herdrSaw = (re) => re.test(callLog())

const tee = path.join(tmp, 'session.log')
const statePath = `${tee}.state.json`
const writeTee = (s) => fs.writeFileSync(tee, s)
const writeState = (o) => fs.writeFileSync(statePath, JSON.stringify(o))
const readState = () => JSON.parse(fs.readFileSync(statePath, 'utf8'))
const goodState = (over = {}) => ({
  paneId: 'w1:p2', tee, label: 'test', owner: 'agent',
  cursor: fs.statSync(tee).size,
  profile: 'x'.repeat(120),
  ...over,
})

/** Run the launcher with the tripwire herdr on PATH and TMPDIR at this file's temp directory, so its marker directory is
 *  the one the tests plant. CLAUDE_CODE_SESSION_ID is supplied here rather than inherited, and a key set to undefined in
 *  `env` is deleted. */
function run(args, env = {}) {
  const childEnv = {
    ...scrub(), PATH: `${bin}:${process.env.PATH}`, TMPDIR: tmp,
    HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1', HERDR_PANE_ID: 'w1:p1',
    CLAUDE_CODE_SESSION_ID: 'selftest-session', ...env,
  }
  for (const k of Object.keys(childEnv)) if (childEnv[k] === undefined) delete childEnv[k]
  const r = sp(process.execPath, [LAUNCHER, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: childEnv })
  return { code: r.status, err: String(r.stderr || ''), out: String(r.stdout || '') }
}

// ---------------------------------------------------------------- type refuses before its recorder lookup, and profile refuses, calling herdr zero times

// [title, the state over goodState, the text typed, the env, the refusal]
const TYPE_REFUSALS = [
  ['no profile', { profile: undefined }, 'uptime', {}, /no platform profile/],
  ["cursor '0' (a string)", { cursor: '0' }, 'uptime', {}, /not a byte offset/],
  ['cursor 999999, past the end of the 7-byte tee', { cursor: 999999 }, 'uptime', {}, /past the end/],
  ['cursor 0 with 7 unread bytes', { cursor: 0 }, 'uptime', {}, /unread output/],
  ['cursor 6 with 1 unread byte', { cursor: 6 }, 'uptime', {}, /^dctr-pane: 1 bytes of unread output/m],
  ["text 'show version\\rdelete all'", {}, 'show version\rdelete all', {}, /control characters/],
  ['owner user', { owner: 'user' }, 'uptime', {}, /the pane is the user's/],
  ['DCTR_VIEW_REQUEST_DIR set (contained)', {}, 'uptime', { DCTR_VIEW_REQUEST_DIR: tmp }, /contained session/],
]

test('the type refusal table holds its eight cases', () => {
  assert.equal(TYPE_REFUSALS.length, 8)
})

// The refusals run over one tee, written once by the first, as the old clauses did, so a refusal that changed it fails
// there and leaves the next case its state.
TYPE_REFUSALS.forEach(([title, over, text, env, re], i) => {
  test(`type on ${title}: exit 1 naming ${re.source}, herdr called zero times, the tee unchanged`, () => {
    if (i === 0) writeTee('banner\n')
    writeState(goodState(over))
    const before = herdrCalls()
    const r = run(['type', tee, text], env)
    assert.equal(r.code, 1, r.err)
    assert.match(r.err, re)
    assert.equal(herdrCalls(), before)
    assert.equal(fs.readFileSync(tee, 'utf8'), 'banner\n')
  })
})

test("type twice on owner user, over the same tee: no tee lock is left after the first refusal, and the second exits 1 naming the user's pane, the tee unchanged", () => {
  writeState(goodState({ owner: 'user' }))
  run(['type', tee, 'uptime'])
  assert.ok(!fs.existsSync(`${tee}.lock`))
  const again = run(['type', tee, 'uptime'])
  assert.equal(again.code, 1, again.err)
  assert.match(again.err, /the pane is the user's/)
  assert.equal(fs.readFileSync(tee, 'utf8'), 'banner\n')
})

test("profile 'linux' (one word), over the same tee: exit 1, is not one, herdr called zero times", () => {
  writeState(goodState({ profile: 'linux' }))
  const before = herdrCalls()
  const r = run(['profile', tee, 'linux'])
  assert.equal(r.code, 1, r.err)
  assert.match(r.err, /is not one/)
  assert.equal(herdrCalls(), before)
})

// ---------------------------------------------------------------- known good reaches the device

test('type uptime on a valid session: no guard refusal, herdr called, pane send-text recorded', () => {
  writeTee('banner\n')
  writeState(goodState())
  fs.writeFileSync(calls, '')
  const r = run(['type', tee, 'uptime'])
  assert.doesNotMatch(r.err, /(no platform profile|unread output|control characters|the pane is the user's|contained session|byte offset|past the end|recorder has exited|cannot read the pane)/)
  assert.ok(herdrCalls() > 0)
  assert.ok(herdrSaw(/pane send-text/), 'no send-text recorded')
})

test('profile with a substantive Proxmox description: exit 0', () => {
  const good = run(['profile', tee, 'Proxmox VE on Debian. Pager: systemctl and journalctl use less; suppress with --no-pager. Cancel: Ctrl-C, user presses it. Destructive: qm destroy, rm -rf.'])
  assert.equal(good.code, 0, good.err)
})

// ---------------------------------------------------------------- enter, own and read

test('type uptime on a valid session: send-text recorded, send-keys never', () => {
  writeTee('banner\n'); writeState(goodState()); fs.writeFileSync(calls, '')
  const t = run(['type', tee, 'uptime'])
  assert.ok(herdrSaw(/pane send-text/), t.err)
  assert.ok(!herdrSaw(/send-keys/), callLog())
})

test('enter on a valid session in pane w1:p2: pane send-keys w1:p2 enter recorded', () => {
  writeTee('banner\n'); writeState(goodState()); fs.writeFileSync(calls, '')
  const e = run(['enter', tee])
  assert.ok(herdrSaw(/pane send-keys w1:p2 enter/), callLog() || e.err)
})

test('enter with DCTR_VIEW_REQUEST_DIR set (contained): a non-zero exit, send-keys never recorded', () => {
  writeTee('banner\n'); writeState(goodState()); fs.writeFileSync(calls, '')
  const contained = run(['enter', tee], { DCTR_VIEW_REQUEST_DIR: tmp })
  assert.notEqual(contained.code, 0, contained.err)
  assert.ok(!herdrSaw(/send-keys/), callLog())
})

test("own agent on the user's pane with a line past the cursor: owner agent, cursor unchanged; type then refuses; read moves the cursor to the end it shows, the user's line", () => {
  writeTee('banner\n'); writeState(goodState({ owner: 'user' }))
  fs.appendFileSync(tee, 'the user typed this while holding the pane\n')
  const cursorBefore = readState().cursor
  const o = run(['own', tee, 'agent'])
  const afterOwn = readState()
  assert.equal(afterOwn.owner, 'agent', o.err)
  assert.equal(afterOwn.cursor, cursorBefore)
  const blocked = run(['type', tee, 'uptime'])
  assert.notEqual(blocked.code, 0, blocked.err)
  const end = fs.statSync(tee).size
  const rd = run(['read', tee])
  assert.equal(readState().cursor, end)
  assert.match(rd.out, /the user typed this/)
})

// ---------------------------------------------------------------- the unread window

test('type uptime while the recorder lookup appends ---(more)--- to the tee: exit 1, arrived while checking the session, send-text never recorded', () => {
  writeTee('banner\n')
  writeState(goodState())
  fs.writeFileSync(calls, '')
  const r = run(['type', tee, 'uptime'], { DCTR_TEST_INJECT: tee })
  assert.equal(r.code, 1, r.err)
  assert.match(r.err, /arrived while checking the session/)
  assert.ok(!herdrSaw(/pane send-text/))
})

test('the inject fixture really grows the tee during a pane process-info lookup, which exits 0, run without the launcher', () => {
  const sizeBefore = fs.statSync(tee).size
  const r = sp(path.join(bin, 'herdr'), ['pane', 'process-info', '--pane', 'w1:p2'], { env: { ...scrub(), DCTR_TEST_INJECT: tee }, stdio: 'ignore' })
  assert.equal(r.status, 0)
  assert.ok(fs.statSync(tee).size > sizeBefore)
})

// ---------------------------------------------------------------- the refusal fixtures, proved without the launcher

test("the bad-cursor fixture goodState({ cursor: '0' }), over the tee the inject left, really writes a string cursor", () => {
  writeState(goodState({ cursor: '0' }))
  assert.equal(typeof readState().cursor, 'string')
})

test('the unread fixture goodState({ cursor: 0 }) really leaves bytes past the cursor', () => {
  writeTee('banner\nmore output\n')
  writeState(goodState({ cursor: 0 }))
  assert.ok(fs.statSync(tee).size > readState().cursor)
})

test("the CR fixture 'show version\\rdelete all' really holds a carriage return", () => {
  assert.ok('show version\rdelete all'.includes('\r'))
})

test("the one-word profile fixture 'linux' really is under 80 characters", () => {
  assert.ok('linux'.length < 80)
})

// ---------------------------------------------------------------- open on a lookup that cannot answer

test("open over a transcript whose state records w1:pPRIOR, under this file's TMPDIR with no marker directory, pane get failing with no code: exit 1, could not be looked up, the transcript's bytes kept", () => {
  assert.ok(!fs.existsSync(path.join(tmp, path.basename(panesDir()))))
  writeTee('a live session transcript that must survive\n')
  const beforeBytes = fs.statSync(tee).size
  fs.writeFileSync(statePath, JSON.stringify({ paneId: 'w1:pPRIOR', tee, label: 'prior', owner: 'user', cursor: 0 }))
  const r = run(['open', 'prior', tee, 'ssh host'])
  assert.equal(r.code, 1, r.err)
  assert.match(r.err, /could not be looked up/)
  assert.equal(fs.statSync(tee).size, beforeBytes)
})

// ---------------------------------------------------------------- lock liveness across time

const STATE_MODULE = path.join(HERE, 'dctr-state.mjs')
// The window is wide against one fixture herdr call (a 0.3s sleep), because what a live holder's lock ages between
// renewals is that call plus the spawns around it.
const STALE = 500
const PIDLESS = STALE * PIDLESS_STALE_FACTOR
const OWN = ownPidNs()
const slowbin = path.join(tmp, 'slowbin')
fs.mkdirSync(slowbin)
fs.writeFileSync(path.join(slowbin, 'herdr'), `#!/bin/sh\nsleep "\${DCTR_TEST_HERDR_SLEEP:-0.3}"\necho '{}'\n`, { mode: 0o755 })
const BW = ['--ro-bind', '/', '/', '--dev', '/dev', '--bind', tmp, tmp, '--unshare-pid', '--die-with-parent']
// The probe: inside the sandbox the shell is pid 2 and the namespace link is readable. Its failure, to spawn or
// otherwise, is the skip, so it is not run through sp.
const probe = spawnSync('bwrap', [...BW, '--proc', '/proc', 'sh', '-c', 'echo $$; readlink /proc/self/ns/pid'], { encoding: 'utf8', env: scrub(), timeout: 30000, killSignal: 'SIGKILL' })
const [probePid, probeNs] = (probe.stdout || '').trim().split('\n')
const sandboxed = probe.status === 0 && probePid === '2' && /^pid:\[\d+\]$/.test(probeNs ?? '')
const NO_BWRAP = !sandboxed && `bwrap --unshare-pid does not run here (${probe.error?.code || (probe.stderr || '').trim().split('\n')[0] || `exit ${probe.status}`}); the namespace clauses are skipped and the renewal clauses use a written foreign namespace`

// One process in a sandbox (or on this host), running `body` with dctr-state's exports in scope.
const runState = (body, args, { proc = true, async = false } = {}) => {
  const script = `import fs from 'node:fs'; import path from 'node:path'; const S = await import(${JSON.stringify(pathToFileURL(STATE_MODULE).href)}); const argv = process.argv.slice(1); ${body}`
  const cmd = sandboxed ? 'bwrap' : process.execPath
  const argvFull = sandboxed ? [...BW, ...(proc ? ['--proc', '/proc'] : []), 'node', '--input-type=module', '-e', script, ...args] : ['--input-type=module', '-e', script, ...args]
  const opts = { encoding: 'utf8', env: { ...scrub(), PATH: `${slowbin}:${process.env.PATH}` } }
  return async ? spawn(cmd, argvFull, { ...opts, ...LIMIT, timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] }) : sp(cmd, argvFull, opts, 60000)
}
// The child's exit as { code, signal }; a failed spawn rejects with its error.
const exited = (child) => new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', (code, signal) => resolve({ code, signal })) })
const until = async (pred, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (pred()) return true; await new Promise((r) => setTimeout(r, 25)) } return pred() }

// The holder: take the lock, (off-sandbox) name a foreign namespace, then make `calls` herdr calls, each one slow. It
// reports whether the lock still carries its pid at the end.
const HOLDER = `if (!S.acquireLock(argv[0])) process.exit(3)
  if (argv[2]) { fs.rmSync(path.join(argv[0], 'ns'), { force: true }); fs.writeFileSync(path.join(argv[0], 'ns'), argv[2]) }
  fs.writeFileSync(argv[0] + '.entered', '')
  for (let i = 0; i < Number(argv[1]); i++) { try { S.herdr(['pane', 'list']) } catch { /* only the wait matters */ } }
  process.stdout.write(fs.readFileSync(path.join(argv[0], 'pid'), 'utf8') === String(process.pid) ? 'held' : 'lost')`
const FAKE = sandboxed ? '' : 'pid:[1]@0'

test('the bwrap argv table holds its ten arguments, --unshare-pid and --die-with-parent among them', () => {
  assert.equal(BW.length, 10)
  assert.ok(BW.includes('--unshare-pid'))
  assert.ok(BW.includes('--die-with-parent'))
})

test('inside the bwrap sandbox the command is pid 2 and the namespace link reads pid:[N]', { skip: NO_BWRAP }, () => {
  assert.equal(probe.status, 0)
  assert.equal(probePid, '2')
  assert.match(probeNs ?? '', /^pid:\[\d+\]$/)
})

test("the bwrap sandbox's namespace: not this process's", { skip: NO_BWRAP }, () => {
  assert.ok(!OWN || !OWN.startsWith(`${probeNs}@`), `${probeNs} vs ${OWN}`)
})

test('a holder in a bwrap pid namespace (without bwrap, one on this host whose ns file names pid:[1]@0) making 24 herdr calls of 0.3s, judged every 40ms at stale 500: its section outlasts two pid-less windows, never broken, it still holds the lock, and the lock mtime moved more than twice', async () => {
  const lk = path.join(tmp, 'renew-live.lock')
  const child = runState(HOLDER, [lk, '24', FAKE], { async: true })
  let out = '', err = ''; child.stdout.on('data', (d) => { out += d }); child.stderr.on('data', (d) => { err += d })
  const done = exited(child)
  const entered = await until(() => fs.existsSync(`${lk}.entered`), 20000)
  const t0 = Date.now()
  let broken = 0, finished = false
  const mtimes = new Set()
  done.then(() => { finished = true }, () => { finished = true })
  while (!finished) {
    const m = mtimeOr(lk); if (m !== null) mtimes.add(m)
    if (breakIfOrphaned(lk, STALE)) broken++
    await new Promise((r) => setTimeout(r, 40))
  }
  const section = Date.now() - t0
  const end = await done
  // A lock broken under the live holder ends the holder on its final pid read, so the theft is asserted before its exit
  // is judged: an observed theft fails here on the assertion, and a crash with no theft throws below.
  assert.equal(broken, 0, `broken ${broken} times, holder said ${JSON.stringify(out)}`)
  // Exit 3 is acquireLock refusing, a lock outcome the assertions below report; any other ending is the holder failing.
  if (end.signal || (end.code !== 0 && end.code !== 3)) throw new Error(`the holder ended by ${JSON.stringify(end)}: ${err}`)
  assert.ok(entered)
  assert.ok(section > PIDLESS * 2, `${section}ms vs ${PIDLESS}ms`)
  assert.equal(out, 'held')
  assert.ok(mtimes.size > 2, `${mtimes.size} distinct mtimes`)
  fs.rmSync(lk, { recursive: true, force: true }); fs.rmSync(`${lk}.entered`, { force: true })
})

test('a holder in a bwrap pid namespace (without bwrap, one on this host whose ns file names pid:[1]@0) killed with SIGKILL mid-section: its lock mtime stands still across a pid-less window, and breakIfOrphaned at stale 500 breaks it within 3s', async () => {
  const lk = path.join(tmp, 'renew-dead.lock')
  const child = runState(HOLDER, [lk, '1000', FAKE], { async: true })
  const done = exited(child)
  const entered = await until(() => fs.existsSync(`${lk}.entered`), 20000)
  child.kill('SIGKILL')
  const end = await done
  // A holder that never entered (acquireLock refusing, exit 3) is the old clause's failed observation, asserted before
  // its exit is judged; a holder that entered and then ended other than by this file's SIGKILL throws.
  assert.ok(entered)
  if (end.signal !== 'SIGKILL') throw new Error(`the holder ended by ${JSON.stringify(end)}, not by this file's SIGKILL`)
  await new Promise((r) => setTimeout(r, 400))
  const m1 = mtimeOr(lk)
  await new Promise((r) => setTimeout(r, PIDLESS + 200))
  const m2 = mtimeOr(lk)
  assert.notEqual(m1, null)
  assert.equal(m1, m2)
  const broke = await until(() => breakIfOrphaned(lk, STALE), 3000)
  assert.ok(broke)
  assert.ok(!fs.existsSync(lk))
})

test("a lock this process took and released, then re-made by this test as a directory naming pid 2 and ns pid:[1]@0, aged 60s: this process's next herdr call leaves its mtime unchanged", () => {
  const lk = path.join(tmp, 'renew-released.lock')
  const oldPath = process.env.PATH
  process.env.PATH = `${slowbin}:${oldPath}`; process.env.DCTR_TEST_HERDR_SLEEP = '0'
  let took, released, before
  try {
    took = acquireLock(lk)
    released = releaseLock(lk)
    fs.mkdirSync(lk); fs.writeFileSync(path.join(lk, 'ns'), 'pid:[1]@0'); fs.writeFileSync(path.join(lk, 'pid'), '2')
    const t = new Date(Date.now() - 60000); fs.utimesSync(lk, t, t)
    before = fs.statSync(lk).mtimeMs
    herdr(['pane', 'list'])
  } finally { process.env.PATH = oldPath; delete process.env.DCTR_TEST_HERDR_SLEEP }
  assert.equal(took, true)
  assert.ok(released)
  assert.equal(fs.statSync(lk).mtimeMs, before)
  fs.rmSync(lk, { recursive: true, force: true })
})

test("a sandboxed holder dead without releasing, judged by a later sandbox that rewrote the lock's ns link to its own: both are pid 2 and the lock names the judge's inode, the two inits started apart, holderAlive null, and the lock broken past the pid-less window", { skip: NO_BWRAP }, () => {
  const lk = path.join(tmp, 'reuse.lock')
  const initStart = `const st = fs.readFileSync('/proc/1/stat', 'utf8'); const start = st.slice(st.lastIndexOf(')') + 2).split(' ')[19]`
  const first = runState(`${initStart}; if (!S.acquireLock(argv[0])) process.exit(3); process.stdout.write(start); process.exit(0)`, [lk])
  // Exit 3 is acquireLock refusing, asserted below; any other non-zero exit is the holder failing.
  if (first.status !== 0 && first.status !== 3) throw new Error(`the first holder exited ${first.status}: ${first.stderr}`)
  // The judge reads what the first holder published, so the first holder's success is asserted before the judge runs.
  assert.equal(first.status, 0, first.stderr)
  const judge = runState(`${initStart}; const ns = path.join(argv[0], 'ns'); const mine = fs.readlinkSync('/proc/self/ns/pid')
    const published = fs.readFileSync(ns, 'utf8'); fs.rmSync(ns); fs.writeFileSync(ns, published.replace(/^pid:\\[\\d+\\]/, mine))
    const pid = fs.readFileSync(path.join(argv[0], 'pid'), 'utf8')
    const t = new Date(Date.now() - ${PIDLESS * 3}); fs.utimesSync(argv[0], t, t)
    const alive = S.holderAlive(S.lockHolder(argv[0]), S.ownPidNs())
    process.stdout.write(JSON.stringify({ self: process.pid, pid, mine, start, own: S.ownPidNs(), rewritten: fs.readFileSync(ns, 'utf8'), alive, broke: S.breakIfOrphaned(argv[0], ${STALE}) }))`, [lk])
  const j = JSON.parse(judge.stdout)
  assert.equal(j.self, 2)
  assert.equal(j.pid, '2')
  assert.equal(typeof j.rewritten, 'string')
  assert.ok(j.rewritten.startsWith(`${j.mine}`))
  assert.match(first.stdout, /^\d+$/)
  assert.match(j.start ?? '', /^\d+$/)
  assert.notEqual(first.stdout, j.start)
  assert.equal(j.alive, null)
  assert.equal(j.broke, true)
  assert.ok(!fs.existsSync(lk))
})

test("a sandbox given the host's /proc: /proc/self is not its pid 2, and its namespace identity is its link, @unknown: and a token, the same when asked twice", { skip: NO_BWRAP }, () => {
  const hostProc = runState(`let self = null; try { self = fs.readlinkSync('/proc/self') } catch {}
    process.stdout.write(JSON.stringify({ pid: process.pid, self, link: fs.readlinkSync('/proc/self/ns/pid'), own: S.ownPidNs(), again: S.ownPidNs() }))`, [], { proc: false })
  const h = JSON.parse(hostProc.stdout)
  assert.equal(h.pid, 2, hostProc.stdout + hostProc.stderr)
  assert.notEqual(h.self, null)
  assert.notEqual(h.self, '2')
  assert.equal(typeof h.own, 'string')
  assert.ok(h.own.startsWith(`${h.link}@unknown:`))
  assert.equal(h.own, h.again)
})

test('after the liveness tests: no .dead leftovers in the temp directory', () => {
  assert.ok(noDead())
})

// ---------------------------------------------------------------- the session id

test('open with no CLAUDE_CODE_SESSION_ID: exit 1, no CLAUDE_CODE_SESSION_ID, herdr called zero times', () => {
  writeTee('banner\n')
  writeState(goodState())
  fs.writeFileSync(calls, '')
  const r = run(['open', 'nosession', path.join(tmp, 'nosession.log'), 'true'], { CLAUDE_CODE_SESSION_ID: undefined })
  assert.equal(r.code, 1, r.err)
  assert.match(r.err, /no CLAUDE_CODE_SESSION_ID/)
  assert.equal(herdrCalls(), 0)
})

test('open with DCTR_SESSION_ID x and no CLAUDE_CODE_SESSION_ID: exit 1, no CLAUDE_CODE_SESSION_ID', () => {
  const alias = run(['open', 'aliased', path.join(tmp, 'aliased.log'), 'true'], { CLAUDE_CODE_SESSION_ID: undefined, DCTR_SESSION_ID: 'x' })
  assert.equal(alias.code, 1, alias.err)
  assert.match(alias.err, /no CLAUDE_CODE_SESSION_ID/)
})

test('the unset fixture really leaves a child without CLAUDE_CODE_SESSION_ID, the child exiting 0, run without the launcher', () => {
  const e = scrub()
  const r = sp(process.execPath, ['-e', 'process.stdout.write(String(process.env.CLAUDE_CODE_SESSION_ID))'], { encoding: 'utf8', env: e })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, 'undefined')
})

// ---------------------------------------------------------------- a pane herdr reports as gone

const reopenTee = path.join(tmp, 'reopen.log')

test("open reopen over a transcript whose state and marker name w1:pOLD: with pane get answering pane_not_found, exit 0 and pane=w1:pNEW; then over a rewritten transcript naming w1:pOLD with pane get failing with no code, exit 1, could not be looked up, its bytes kept", underTmp(() => {
  try {
    fs.mkdirSync(panesDir(), { recursive: true })
    fs.writeFileSync(path.join(panesDir(), 'w1_pOLD.json'), JSON.stringify({ paneId: 'w1:pOLD', tee: reopenTee, label: 'reopen' }))
    fs.writeFileSync(reopenTee, 'a transcript from a session the user has finished with\n')
    fs.writeFileSync(`${reopenTee}.state.json`, JSON.stringify({ paneId: 'w1:pOLD', tee: reopenTee, label: 'reopen', owner: 'user', cursor: 0 }))
    const reopened = run(['open', 'reopen', reopenTee, 'true'], { DCTR_TEST_PANE_GONE: '1' })
    assert.equal(reopened.code, 0, `${reopened.err.trim()} ${reopened.out.trim()}`)
    assert.match(reopened.out, /pane=w1:pNEW/)
    fs.writeFileSync(reopenTee, 'a transcript from a session that may still be running\n')
    fs.writeFileSync(`${reopenTee}.state.json`, JSON.stringify({ paneId: 'w1:pOLD', tee: reopenTee, label: 'reopen', owner: 'user', cursor: 0 }))
    const before = fs.statSync(reopenTee).size
    const opaque = run(['open', 'reopen', reopenTee, 'true'])
    assert.equal(opaque.code, 1, opaque.err)
    assert.match(opaque.err, /could not be looked up/)
    assert.equal(fs.statSync(reopenTee).size, before)
  } finally { fs.rmSync(panesDir(), { recursive: true, force: true }) }
}))

test('type with pane process-info answering pane_not_found (DCTR_TEST_PROCINFO_GONE=1): exit 1 naming the pane as no longer existing, one herdr call, the process-info lookup', () => {
  writeTee('banner\n')
  writeState(goodState())
  const before = herdrCalls()
  const r = run(['type', tee, 'uptime'], { DCTR_TEST_PROCINFO_GONE: '1' })
  assert.equal(r.code, 1, r.err)
  assert.match(r.err, /pane w1:p2 no longer exists: that session is over\. Not writing\./)
  assert.equal(herdrCalls(), before + 1)
  assert.match(callLog().split('\n').at(-1), /^pane process-info /)
})

test('the process-info gone fixture (DCTR_TEST_PROCINFO_GONE=1) really answers pane process-info with a pane_not_found code on stderr and exit 1, run without the launcher', () => {
  const r = sp('bash', ['-c', `${shq(path.join(bin, 'herdr'))} pane process-info --pane w1:p2 2>&1 1>/dev/null`], { encoding: 'utf8', env: { ...scrub(), DCTR_TEST_PROCINFO_GONE: '1' } })
  assert.equal(r.status, 1)
  assert.match(r.stdout, /pane_not_found/)
})

// Only the tripwire's stderr: `2>&1 1>/dev/null` proves the stream as well as the payload.
const errOnly = (gone) => sp('bash', ['-c', `${shq(path.join(bin, 'herdr'))} pane get x 2>&1 1>/dev/null || true`], { encoding: 'utf8', env: { ...scrub(), DCTR_TEST_PANE_GONE: gone } }).stdout

test('the gone fixture (DCTR_TEST_PANE_GONE=1) really answers pane get with a pane_not_found code on stderr', () => {
  assert.match(errOnly('1'), /pane_not_found/)
})

test('the opaque fixture (DCTR_TEST_PANE_GONE empty) really answers pane get with no code on stderr', () => {
  assert.doesNotMatch(errOnly(''), /pane_not_found/)
})

// ---------------------------------------------------------------- the overflow ruling, driven through open

const CWD_RE = process.cwd().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const sideMarkers = (md) => fs.readdirSync(md).filter((f) => /^w1_i\d\.json$/.test(f)).length
const fillColumn = (md, count) => { for (let i = 0; i < count; i += 1) fs.writeFileSync(path.join(md, `w1_i${i}.json`), JSON.stringify({ paneId: `w1:i${i}`, tee: `/t/i${i}.log`, label: `i${i}` })) }
const freshTee = (name) => { const t = path.join(tmp, name); fs.rmSync(`${t}.state.json`, { force: true }); fs.rmSync(t, { force: true }); return t }
const gatesDirHere = path.join(tmp, 'dctr-gates')
const movedGate = path.join(gatesDirHere, 'old.dctr-gate-1.json')

test('open underCap with no markers: exit 0, pane=w1:pNEW and no overflow=tab; the pane split carries --cwd of the launcher cwd', underTmp(() => {
  const md = panesDir()
  fs.rmSync(md, { recursive: true, force: true }); fs.mkdirSync(md, { recursive: true })
  const t1 = freshTee('underCap.log')
  fs.writeFileSync(calls, '')
  const pane = run(['open', 'underCap', t1, 'true'])
  assert.equal(pane.code, 0, pane.out.trim() || pane.err.trim())
  assert.match(pane.out, /pane=w1:pNEW/)
  assert.doesNotMatch(pane.out, /overflow=tab/)
  assert.ok(herdrSaw(new RegExp(`^pane split .* --cwd ${CWD_RE}( |$)`, 'm')), callLog())
}))

test('open codexShell with CLAUDE_CODE_SESSION_ID empty and CODEX_SESSION_ID codex-pane-s: exit 0, no missing-session refusal, the pane split recorded, and that Codex session\'s state directory made', underTmp(() => {
  const md = panesDir()
  fs.rmSync(md, { recursive: true, force: true }); fs.mkdirSync(md, { recursive: true })
  fs.rmSync(stateDir('codex-pane-s'), { recursive: true, force: true })
  const t = freshTee('codexShell.log')
  fs.writeFileSync(calls, '')
  const r = run(['open', 'codexShell', t, 'true'], { CLAUDE_CODE_SESSION_ID: '', CODEX_SESSION_ID: 'codex-pane-s' })
  assert.equal(r.code, 0, r.out.trim() || r.err.trim())
  assert.doesNotMatch(r.out + r.err, /no CLAUDE_CODE_SESSION_ID/)
  assert.ok(herdrSaw(/^pane split w1:p1 /m), callLog())
  assert.ok(fs.existsSync(stateDir('codex-pane-s')))
}))

test(`open router7 with ${SIDE_CAP} side markers the layout carries: exit 0, overflow=tab w1:t7, tab create carries --cwd of the launcher cwd, marker w1_p7.json holds tabId w1:t7 and is no side seat; the fixture really held ${SIDE_CAP} side markers`, underTmp(() => {
  const md = panesDir()
  fs.rmSync(md, { recursive: true, force: true }); fs.mkdirSync(md, { recursive: true })
  fillColumn(md, SIDE_CAP)
  const t2 = freshTee('overflow.log')
  fs.writeFileSync(calls, '')
  const tab = run(['open', 'router7', t2, 'true'])
  assert.equal(tab.code, 0, tab.out.trim() || tab.err.trim())
  assert.match(tab.out, /overflow=tab w1:t7/)
  assert.ok(herdrSaw(new RegExp(`^tab create .* --cwd ${CWD_RE}( |$)`, 'm')), callLog())
  const written = JSON.parse(fs.readFileSync(path.join(md, 'w1_p7.json'), 'utf8'))
  assert.equal(written.tabId, 'w1:t7', JSON.stringify(written))
  assert.equal(isSideSeat(written), false)
  assert.equal(sideMarkers(md), SIDE_CAP)
}))

test(`open later beside a closed overflow tab's marker w1_pTAB.json (tab w1:tOLD), pane get answering pane_not_found: the marker exists before and is swept, the ${SIDE_CAP} side markers the layout carries are kept`, underTmp(() => {
  const md = panesDir()
  fs.writeFileSync(path.join(md, 'w1_pTAB.json'), JSON.stringify({ paneId: 'w1:pTAB', tabId: 'w1:tOLD', tee: '/t/closed-tab.log', label: 'closed' }))
  assert.ok(fs.existsSync(path.join(md, 'w1_pTAB.json')))
  run(['open', 'later', freshTee('after-tab-closed.log'), 'true'], { DCTR_TEST_PANE_GONE: '1' })
  assert.ok(!fs.existsSync(path.join(md, 'w1_pTAB.json')), fs.readdirSync(md).join(','))
  assert.equal(sideMarkers(md), SIDE_CAP)
}))

test(`open movedGate with ${SIDE_CAP - 1} side markers and a moved gate whose pane w1:i${SIDE_CAP - 1} the layout carries: exit 0, overflow=tab, the moved gate kept; the fixture really held ${SIDE_CAP - 1} side markers`, underTmp(() => {
  const md = panesDir()
  fs.rmSync(gatesDirHere, { recursive: true, force: true }); fs.mkdirSync(gatesDirHere, { recursive: true })
  for (const f of fs.readdirSync(md)) fs.rmSync(path.join(md, f), { force: true })
  fillColumn(md, SIDE_CAP - 1)
  fs.writeFileSync(movedGate, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: `w1:i${SIDE_CAP - 1}`, tabId: null }))
  const counted = run(['open', 'movedGate', freshTee('moved-gate.log'), 'true'])
  assert.equal(counted.code, 0, counted.out.trim() || counted.err.trim())
  assert.match(counted.out, /overflow=tab/)
  assert.ok(fs.existsSync(movedGate))
  assert.equal(sideMarkers(md), SIDE_CAP - 1)
}))

test(`open movedGone with that moved gate, pane get answering pane_not_found: the moved gate dropped, and pane get w1:i${SIDE_CAP - 1} recorded`, underTmp(() => {
  try {
    fs.writeFileSync(calls, '')
    run(['open', 'movedGone', freshTee('moved-gate.log'), 'true'], { DCTR_TEST_PANE_GONE: '1' })
    assert.ok(!fs.existsSync(movedGate), callLog())
    assert.ok(herdrSaw(new RegExp(`^pane get w1:i${SIDE_CAP - 1}$`, 'm')), callLog())
  } finally {
    fs.rmSync(gatesDirHere, { recursive: true, force: true })
    fs.rmSync(panesDir(), { recursive: true, force: true })
  }
}))

// ---------------------------------------------------------------- through a symlinked hooks directory (ORC7-1)

test('dctr-pane.mjs with no arguments through a symlink to the hooks directory: the link is a symlink to it, and the launcher exits 1 printing its usage', () => {
  const linkDir = path.join(tmp, 'linked-hooks'); fs.symlinkSync(HERE, linkDir)
  const r = sp(process.execPath, [path.join(linkDir, 'dctr-pane.mjs')], { encoding: 'utf8', env: { ...scrub(), TMPDIR: tmp } })
  assert.ok(fs.lstatSync(linkDir).isSymbolicLink())
  assert.equal(fs.realpathSync(linkDir), fs.realpathSync(HERE))
  assert.equal(r.status, 1, r.stderr)
  assert.ok(r.stderr.includes('usage: dctr-pane.mjs open'), r.stderr)
})

// ---------------------------------------------------------------- both hosts, over the fake host (issue #111, phase B)

const fakeBin = path.join(tmp, 'fakebin'); fs.mkdirSync(fakeBin)
for (const name of ['herdr', 'herdr-app', 'hc']) fs.writeFileSync(path.join(fakeBin, name), `#!/bin/sh\nexec node ${shq(path.join(HERE, 'dctr-host.fake.mjs'))} "$0" "$@"\n`, { mode: 0o755 })
// script(1) in either argument shape, so the recorder does not depend on this host's own with no terminal on its stdin.
fs.writeFileSync(path.join(fakeBin, 'script'), '#!/bin/sh\nif [ "$2" = -F ]; then f=$3; shift 3; "$@" >> "$f" 2>&1; else sh -c "$4" >> "$5" 2>&1; fi\n', { mode: 0o755 })
// A PATH carrying every command the rows need except python3.
const bare = path.join(tmp, 'barebin'); fs.mkdirSync(bare)
for (const c of ['sh', 'bash', 'chmod', 'sleep', 'node', 'dirname']) fs.symlinkSync(c === 'node' ? process.execPath : sp('sh', ['-c', `command -v ${c}`], { encoding: 'utf8', env: scrub() }).stdout.trim(), path.join(bare, c))
const HOSTS = ['herdr', 'hc']
const ENV = {
  herdr: { TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'S1', HERDR_PANE_ID: 'P1', HERDR_TAB_ID: 'T1' },
  // The leaked TUI variables a core first started from a TUI pane hands every terminal.
  hc: { TERM_PROGRAM: 'ghostty', HC_TERMINAL_ID: 't1', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w2Z', HERDR_PANE_ID: 'w2Z:p1', HERDR_TAB_ID: 'w2Z:t1' },
}
const CREATE = { herdr: { split: 'herdr pane split', tab: 'herdr tab create' }, hc: { split: 'herdr-app do pane.split', tab: 'herdr-app do tab.new' } }
const LOOK = { herdr: 'herdr pane get', hc: 'herdr-app status' }
const READ_REC = { herdr: 'herdr pane process-info', hc: 'hc get' }, TYPE = { herdr: 'herdr pane send-text', hc: 'hc attach' }, ENTER = { herdr: 'herdr pane send-keys', hc: 'hc attach' }
const TAG = { herdr: {}, hc: { host: 'herdr-core' } }, OTHER = { herdr: { host: 'herdr-core', terminal: 't2', recorder: 'r' }, hc: {} }
let n = 0, W
const plant = (paneId, rest) => fs.writeFileSync(path.join(W.md, `${paneId.replace(':', '_')}.json`), JSON.stringify({ paneId, label: paneId, ...rest }))
/** A fresh model and TMPDIR: session pane P1 in tab T1, a second tab T2 holding P2, `stacked` panes X0.. beside the
 *  session, each with a marker of host `h`. */
const fresh = (h, stacked = 0, extra = {}) => {
  n += 1
  const dir = path.join(tmp, `both-${n}`); fs.mkdirSync(dir)
  W = { h, dir, state: path.join(dir, 'model'), calls: path.join(dir, 'calls'), md: path.join(dir, 'dctr-panes'), tee: path.join(dir, 'session.log') }
  fs.mkdirSync(W.md)
  const xs = Array.from({ length: stacked }, (_, i) => ({ pane: `X${i}`, terminal: `x${i}` }))
  fs.writeFileSync(W.state, JSON.stringify({ n: 1000 * n, exec: true, focus: { tab: 'T1', pane: 'P1' },
    spaces: [{ id: 'S1', name: 'proj', tabs: [{ id: 'T1', name: '1', panes: [{ pane: 'P1', terminal: 't1' }, ...xs] }, { id: 'T2', name: 'two', panes: [{ pane: 'P2', terminal: 't2' }] }] }],
    terminals: { t1: 'live', t2: 'live', ...Object.fromEntries(xs.map((x) => [x.terminal, 'live'])) }, ...extra }))
  fs.writeFileSync(W.calls, '')
  for (const x of xs) plant(x.pane, { ...TAG[h], tee: `/t/${x.pane}.log` })
}
const marker = (paneId) => { const t = readOr(path.join(W.md, `${paneId.replace(':', '_')}.json`), null); return t === null ? null : JSON.parse(t) }
const model = () => JSON.parse(fs.readFileSync(W.state, 'utf8'))
const allTabs = () => model().spaces.flatMap((x) => x.tabs)
const panes = (tab) => allTabs().find((t) => t.id === tab)?.panes ?? []
const callsOf = () => fs.readFileSync(W.calls, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const count = (what) => callsOf().filter((c) => `${c.bin} ${c.args.join(' ')}`.startsWith(what)).length
const creates = () => count(CREATE[W.h].split) + count(CREATE[W.h].tab)
// With `bound`, the one row whose outcome is the launcher's own bound: a child killed at `bound` returns timedOut true for an
// assertion, a failed spawn still throws. Without it, sp's 60-second limit throws as everywhere else.
const OPEN_BOUND_MS = 20000
const go = (args, { fail = {}, ...env } = {}, bound) => {
  const e = { ...scrub(), PATH: `${fakeBin}:${process.env.PATH}`, ...ENV[W.h], TMPDIR: W.dir, CLAUDE_CODE_SESSION_ID: 'both', DCTR_VIEW_REQUEST_DIR: '',
    DCTR_FAKE_STATE: W.state, DCTR_FAKE_CALLS: W.calls, DCTR_FAKE_OWNER: String(process.pid), DCTR_FAKE_FAIL: JSON.stringify(fail), DCTR_FAKE_TEE: W.tee, DCTR_FAKE_FAIL_IN_PANE: '{}', ...env }
  for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k]
  if (bound) {
    const r = spawnSync(process.execPath, [LAUNCHER, ...args], { encoding: 'utf8', cwd: tmp, env: e, ...LIMIT, timeout: bound })
    const timedOut = r.error?.code === 'ETIMEDOUT'
    if (r.error && !timedOut) throw r.error
    if (r.status === null && !timedOut) throw new Error(`the launcher died on ${r.signal}`)
    return { code: r.status, out: r.stdout, err: r.stderr, timedOut }
  }
  const r = sp(process.execPath, [LAUNCHER, ...args], { encoding: 'utf8', cwd: tmp, env: e }, 60000)
  return { code: r.status, out: r.stdout, err: r.stderr }
}
const readState_ = () => { const t = readOr(`${W.tee}.state.json`, null); return t === null ? null : JSON.parse(t) }
const putState = (o) => fs.writeFileSync(`${W.tee}.state.json`, JSON.stringify(o))
const teeText = () => readOr(W.tee, null)
const OLD = 'the last session, which nothing may lose\n'
/** A session already open in P2, profiled and the agent's, with nothing unread. */
const ready = (over = {}) => {
  fs.writeFileSync(W.tee, 'banner\n')
  putState({ paneId: 'P2', tee: W.tee, label: 'r', owner: 'agent', cursor: 7, profile: 'x'.repeat(120), ...(W.h === 'hc' ? { ...TAG.hc, terminal: 't2', recorder: 'script r' } : {}), ...over })
  if (W.h === 'hc') { const m = model(); m.spaces[0].tabs[1].panes[0].argv = ['sh', '-c', 'script r']; fs.writeFileSync(W.state, JSON.stringify(m)) }
}
const typedInto = () => (W.h === 'hc' ? readOr(`${W.state}.t2.typed`, null) : callsOf().find((c) => c.args[1] === 'send-text')?.args[3] ?? null)
const reap = () => { for (const x of allTabs().flatMap((t) => t.panes)) if (x.pid) try { process.kill(-x.pid, 'SIGKILL') } catch { /* gone */ } }
const raw = (b, a, fail = {}) => sp(path.join(fakeBin, b), a, { encoding: 'utf8', env: { ...scrub(), DCTR_FAKE_STATE: W.state, DCTR_FAKE_CALLS: W.calls, DCTR_FAKE_FAIL: JSON.stringify(fail) } })
const CONNECT = 'echo "it\'s a banner"; sleep 60'
// Each r in rs exits 1 with stderr matching re.
const allRefuse = (rs, re) => { for (const r of rs) { assert.equal(r.code, 1, r.err); assert.match(r.err, re) } }

// Each row runs in each host on a fresh model; `ok` asserts that host's answer.
const TABLE = [
  { row: 'open splits right beside the session, shows its label, records the pane and its host, and empties the last transcript',
    run(h) {
      fs.writeFileSync(W.tee, OLD); fs.chmodSync(W.tee, 0o644)
      putState({ paneId: 'GONE', tee: W.tee, label: 'x', owner: 'user', cursor: 0, ...(h === 'hc' ? { ...TAG.hc, terminal: 't9', recorder: 'r' } : {}) })
      return go(['open', "r'1", W.tee, CONNECT])
    },
    ok(r, h) {
      const x = panes('T1')[1], m = x ? marker(x.pane) : null, s = readState_()
      const shown = h === 'hc' ? fs.readFileSync(`${W.state}.${x?.pane}.out`, 'utf8').split('\n')[0] === "r'1" : x?.name === "r'1"
      assert.equal(r.code, 0, r.err)
      assert.equal(x?.split, 'right')
      assert.ok(shown)
      assert.equal(model().focus.pane, 'P1')
      assert.ok(r.out.includes("it's a banner"), r.out)
      assert.ok(!r.out.includes('last session'), r.out)
      assert.ok(teeText().includes("it's a banner"))
      assert.ok(!teeText().includes('last session'))
      assert.equal(fs.statSync(W.tee).mode & 0o777, 0o600)
      assert.equal(m?.tee, W.tee)
      assert.equal(m.tabId, null)
      assert.equal(s.owner, 'user')
      assert.equal(s.cursor, 0)
      assert.equal(s.paneId, x.pane)
      if (h === 'hc') {
        assert.equal(m.host, 'herdr-core'); assert.equal(m.terminal, x.terminal)
        assert.equal(s.host, 'herdr-core'); assert.equal(s.terminal, x.terminal); assert.equal(s.recorder, x.argv[2])
      } else {
        assert.ok(!('host' in m)); assert.ok(!('terminal' in m)); assert.ok(!('host' in s)); assert.ok(!('recorder' in s))
      }
    } },
  { row: 'five panes beside the session: open stacks down; six: it takes a named, unfocused tab in the session\'s space whose marker holds no slot',
    run(h) {
      fresh(h, SIDE_CAP - 1); const five = go(['open', 'six', W.tee, CONNECT]), down = panes('T1').filter((x) => x.split).map((x) => x.split); reap()
      fresh(h, SIDE_CAP); const six = go(['open', 'seven', W.tee, CONNECT])
      return { five, down, six }
    },
    ok: ({ five, down, six }) => {
      const tab = allTabs().find((t) => t.name === 'seven'), m = tab ? marker(tab.panes[0].pane) : null
      assert.equal(five.code, 0, five.err)
      assert.deepStrictEqual(down, ['down'])
      assert.equal(six.code, 0, six.err)
      assert.ok(six.out.includes(`overflow=tab ${tab?.id}`), six.out)
      assert.equal(panes('T1').length, SIDE_CAP + 1)
      assert.equal(m?.tabId, tab.id)
      assert.equal(isSideSeat(m), false)
      assert.equal(readState_().recorder, tab.panes[0].argv?.[2])
      assert.equal(model().focus.pane, 'P1')
    } },
  { row: 'a contained session refuses open, type and enter, and a shell with no session id refuses open, with no host call at all',
    run() {
      ready()
      const c = [['open', 'x', path.join(W.dir, 'c.log'), CONNECT], ['type', W.tee, 'x'], ['enter', W.tee]].map((a) => go(a, { DCTR_VIEW_REQUEST_DIR: W.dir }))
      return { c, none: go(['open', 'x', path.join(W.dir, 'c.log'), CONNECT], { CLAUDE_CODE_SESSION_ID: undefined, CODEX_SESSION_ID: undefined }) }
    },
    ok: ({ c, none }) => {
      allRefuse(c, /contained session/)
      assert.match(none.err, /no CLAUDE_CODE_SESSION_ID/)
      assert.equal(callsOf().length, 0)
    } },
  { row: 'a create call that failed opens nothing twice: the transcript is whole, no marker, one create, and no tab in its place',
    run(h) { const t = path.join(W.dir, 'old.log'); fs.writeFileSync(t, OLD)
      fs.writeFileSync(`${t}.state.json`, JSON.stringify({ paneId: 'GONE', tee: t, label: 'x', owner: 'user', cursor: 0, ...(h === 'hc' ? { ...TAG.hc, terminal: 't9', recorder: 'r' } : {}) }))
      const r = go(['open', 'x', t, CONNECT], { fail: { [CREATE[h].split]: 'transport' } }); return { r, t } },
    ok: ({ r, t }, h) => {
      assert.equal(r.code, 1, r.err)
      assert.equal(fs.readFileSync(t, 'utf8'), OLD)
      assert.equal(creates(), 1)
      assert.equal(fs.readdirSync(W.md).length, 0)
      assert.match(r.err, h === 'hc' ? /was not tried again/ : /nothing was opened/)
    } },
  { row: 'a split or a tab whose create call failed after it existed is made once, never retried, and on herdr-core the refusal says it may exist',
    run(h) {
      const a = go(['open', 'x', W.tee, CONNECT], { fail: { [CREATE[h].split]: 'after' } }), one = creates(); reap()
      fresh(h, SIDE_CAP); const b = go(['open', 'x', W.tee, CONNECT], { fail: { [CREATE[h].tab]: 'after' } })
      return { a, one, b, two: creates(), state: readState_() }
    },
    ok: ({ a, one, b, two, state }, h) => {
      assert.equal(a.code, 1, a.err)
      assert.equal(b.code, 1, b.err)
      assert.equal(one, 1)
      assert.equal(two, 1)
      assert.equal(state, null)
      if (h === 'hc') for (const r of [a, b]) { assert.match(r.err, /may exist all the same/); assert.match(r.err, /first line is "x"/) }
      else assert.match(a.err, /nothing was opened/)
    } },
  { row: 'on herdr-core a tab made whose pane cannot be named is reported as on screen and recorded nowhere, and no state is written; the herdr TUI, whose reply names the pane, opens it',
    // herdr-core only: the TUI's reply names its root pane. The TUI half runs the same open with no fault.
    run(h) { fresh(h, SIDE_CAP, h === 'hc' ? { lsJunk: [{ nopane: `P${1000 * (n + 1) + 2}` }] } : {}); return go(['open', 'x', W.tee, CONNECT]) },
    ok: (r, h) => {
      if (h === 'hc') {
        assert.equal(r.code, 1, r.err)
        assert.match(r.err, /pane in tab T\d+ was created and then the open failed \(its tab was made and the pane in it could not be read\)/)
        assert.equal(readState_(), null)
        assert.equal(creates(), 1)
      } else assert.equal(r.code, 0, r.err)
    } },
  { row: 'a session whose own pane cannot be named places nothing',
    run(h) { return go(['open', 'x', W.tee, CONNECT], h === 'hc' ? { fail: { 'herdr-app ls': 'transport' } } : { HERDR_PANE_ID: undefined }) },
    ok: (r, h) => {
      assert.equal(r.code, 1, r.err)
      assert.match(r.err, h === 'hc' ? /could not place this terminal/ : /no HERDR_PANE_ID/)
      assert.equal(creates(), 0)
    } },
  { row: 'a layout that could not be read, or is partial, places nothing',
    run(h) { fs.writeFileSync(W.tee, ''); const m = model(); m.lsJunk = h === 'hc' ? [{ tab: 'T2' }] : []; fs.writeFileSync(W.state, JSON.stringify(m)); return go(['open', 'x', W.tee, CONNECT], { fail: h === 'hc' ? {} : { 'herdr pane layout': 'empty' } }) },
    ok: (r) => {
      assert.equal(r.code, 1, r.err)
      assert.match(r.err, /not splitting blind/)
      assert.equal(creates(), 0)
    } },
  { row: 'a transcript a live pane records, by its state file or by a marker, is refused and kept whole; a lookup that failed or answered nothing is refused as not looked up',
    run(h) {
      const rec = { paneId: 'P2', tee: W.tee, label: 'x', owner: 'user', cursor: 0, ...(h === 'hc' ? { ...TAG.hc, terminal: 't2', recorder: 'r' } : {}) }
      fs.writeFileSync(W.tee, OLD); putState(rec)
      const open = (o) => go(['open', 'x', W.tee, CONNECT], o)
      const live = open(), failed = open({ fail: { [LOOK[h]]: 'transport' } }), empty = open({ fail: { [LOOK[h]]: 'empty' } })
      fs.rmSync(`${W.tee}.state.json`); plant('P2', { ...TAG[h], tee: W.tee })
      return { live, failed, empty, marked: open() }
    },
    ok: ({ live, failed, empty, marked }) => {
      for (const r of [live, marked]) assert.match(r.err, /recorded by live pane P2/)
      allRefuse([failed, empty], /could not be looked up/)
      assert.equal(teeText(), OLD)
      assert.ok(marker('P2'))
      assert.equal(creates(), 0)
    } },
  { row: 'the sweep takes this host\'s markers whose pane is gone, a tab\'s too, and keeps one it could not look up, one that is live elsewhere and the other host\'s',
    run(h) {
      // P1: is the session pane's workspace as a TUI pane id spells it; OTHERWS is a pane of another one.
      const all = ['P1:GONE', 'P1:GONETAB', 'P1:LIVE', 'P1:FOREIGN', 'OTHERWS']
      const m = model(); m.spaces[0].tabs[1].panes.push({ pane: 'P1:LIVE', terminal: 't3' }); fs.writeFileSync(W.state, JSON.stringify(m))
      plant(all[0], { ...TAG[h], tee: '/t/a' }); plant(all[1], { ...TAG[h], tabId: 'T9', tee: '/t/b' }); plant(all[2], { ...TAG[h], tee: '/t/c' }); plant(all[3], { ...OTHER[h], tee: '/t/d' }); plant(all[4], { ...TAG[h], tee: '/t/e' })
      const blind = h === 'hc' ? null : go(['open', 'x', path.join(W.dir, 'b.log'), CONNECT], { fail: { 'herdr pane get': 'transport' } })
      const empty = h === 'hc' ? null : go(['open', 'x', path.join(W.dir, 'c.log'), CONNECT], { fail: { 'herdr pane get': 'empty' } })
      const kept = all.filter(marker).length
      return { r: go(['open', 'x', W.tee, CONNECT]), blind, empty, kept, left: all.filter(marker) }
    },
    // herdr-core's one listing answers both the layout and the lookup, and one it cannot read places nothing at all. Its
    // ids are global, so a marker of another space is its to look up.
    ok: ({ r, kept, left }, h) => {
      assert.equal(r.code, 0, r.err)
      assert.equal(kept, 5)
      assert.deepStrictEqual(left, ['P1:LIVE', 'P1:FOREIGN', ...(h === 'hc' ? [] : ['OTHERWS'])])
    } },
  { row: 'a transcript the other host recorded is refused, never looked up and never swept, and its session is not typed into',
    run(h) {
      fs.writeFileSync(W.tee, OLD); putState({ paneId: 'GONE', tee: W.tee, label: 'x', owner: 'agent', cursor: 0, profile: 'x', ...OTHER[h] })
      const byState = go(['open', 'x', W.tee, CONNECT])
      fs.rmSync(`${W.tee}.state.json`); plant('GONE', { ...OTHER[h], tee: W.tee })
      const byMarker = go(['open', 'x', W.tee, CONNECT])
      const looked = count('herdr pane get GONE')
      ready(OTHER[h].host ? OTHER[h] : { host: undefined, terminal: undefined, recorder: undefined })
      const before = callsOf().length
      return { byState, byMarker, looked, type: go(['type', W.tee, 'x']), enter: go(['enter', W.tee]), quiet: callsOf().length === before, read: go(['read', W.tee]) }
    },
    ok: ({ byState, byMarker, looked, type, enter, quiet, read }) => {
      allRefuse([byState, byMarker], /other terminal host opened GONE/)
      assert.equal(looked, 0)
      assert.ok(marker('GONE'))
      assert.equal(creates(), 0)
      allRefuse([type, enter], /this session was opened in/)
      assert.ok(quiet)
      assert.equal(read.code, 0, read.err)
    } },
  { row: 'type types exactly the text with no Enter, enter sends Enter alone, once',
    run() { ready(); const text = 'echo "$HOME" | cat_x:(~+) &*'; const t = go(['type', W.tee, text]), at = typedInto(), keys = count('herdr pane send-keys'); return { t, text, at, keys, e: go(['enter', W.tee]), then: typedInto(), after: count('herdr pane send-keys') } },
    ok: ({ t, text, at, keys, e, then, after }, h) => {
      assert.equal(t.code, 0, t.err)
      assert.match(t.out, /ENTER NOT SENT/)
      assert.equal(at, text)
      assert.equal(keys, 0)
      assert.equal(e.code, 0, e.err)
      if (h === 'hc') { assert.equal(then, `${text}\r`); assert.equal(count('hc attach'), 2) } else assert.equal(after, 1)
    } },
  { row: 'type and enter refuse on unread output, the user\'s pane, no profile, an exited recorder and a recorder lookup that failed or answered nothing, and type on a control character, with nothing sent',
    run(h) {
      const each = (over, args = [['type', W.tee, 'x'], ['enter', W.tee]], o = {}) => { ready(over); return args.map((a) => go(a, o)) }
      const unread = each({ cursor: 0 }), user = each({ owner: 'user' }), bare_ = each({ profile: undefined }), cr = each({}, [['type', W.tee, 'a\rb']]), lost = each({}, undefined, { fail: { [READ_REC[h]]: 'transport' } }), blank = each({}, undefined, { fail: { [READ_REC[h]]: 'empty' } })
      ready(); const m = model(); m.recorderGone = true; fs.writeFileSync(W.state, JSON.stringify(m))
      const exited_ = [['type', W.tee, 'x'], ['enter', W.tee]].map((a) => go(a))
      return { unread, user, bare_, cr, lost, blank, exited: exited_ }
    },
    ok: (r) => {
      const want = { unread: /unread output/, user: /the pane is the user's/, bare_: /no platform profile/, cr: /control characters/, lost: /cannot read the pane's processes/, blank: /cannot read the pane's processes/, exited: /recorder has exited/ }
      for (const [k, re] of Object.entries(want)) allRefuse(r[k], re)
      assert.equal(count(TYPE[W.h]), 0)
      assert.equal(count(ENTER[W.h]), 0)
    } },
  { row: 'a type or enter whose call failed is refused, its call made once, and leaves the state as it was: one failing after its attach (herdr-core) or failing at all (the herdr TUI) says it may have been typed or sent, and one whose attach failed outright on herdr-core says nothing was typed or sent',
    run(h) {
      ready(); const before = fs.readFileSync(`${W.tee}.state.json`, 'utf8')
      const never = go(['type', W.tee, 'x'], { fail: { [TYPE[h]]: 'transport' } }), one = count(TYPE[h])
      const late = go(['type', W.tee, 'abc'], { fail: { [TYPE[h]]: h === 'hc' ? 'after' : 'transport' } }), two = count(TYPE[h])
      const noKey = go(['enter', W.tee], { fail: { [ENTER[h]]: 'transport' } }), three = count(ENTER[h])
      const key = go(['enter', W.tee], { fail: { [ENTER[h]]: h === 'hc' ? 'after' : 'transport' } })
      return { never, one, late, two, noKey, three, key, keys: count(ENTER[h]), same: fs.readFileSync(`${W.tee}.state.json`, 'utf8') === before }
    },
    ok: ({ never, one, late, two, noKey, three, key, keys, same }, h) => {
      for (const r of [never, late, noKey, key]) assert.equal(r.code, 1, r.err)
      assert.match(late.err, /may have been typed/)
      assert.match(late.err, /`read`/)
      assert.match(key.err, /may have been sent/)
      assert.match(never.err, h === 'hc' ? /nothing was typed/ : /may have been typed/)
      assert.match(noKey.err, h === 'hc' ? /nothing was sent/ : /may have been sent/)
      assert.equal(one, 1)
      assert.equal(two, 2)
      assert.equal(three, h === 'hc' ? 3 : 1)
      assert.equal(keys, three + 1)
      assert.ok(same)
    } },
  { row: 'on herdr-core output that arrives while the text is being attached is never typed over: nothing is typed, the state is as it was, the next read shows it, and a quiet session is typed into; a transcript that vanishes refuses; the herdr TUI, which types in one call, types each',
    // The TUI types in one call, with nothing to attach: its half is the same writes with no fault.
    run(h) {
      ready(); const before = fs.readFileSync(`${W.tee}.state.json`, 'utf8')
      const f = (x) => ({ fail: h === 'hc' ? { 'hc attach': x } : {} })
      const over = go(['type', W.tee, 'x'], f('output')), at = typedInto(), same = fs.readFileSync(`${W.tee}.state.json`, 'utf8') === before
      const shown = go(['read', W.tee]), quiet = go(['type', W.tee, 'y']), then = typedInto()
      const lost = go(['type', W.tee, 'z'], f('vanish'))
      return { over, at, same, shown, quiet, then, lost, gone: !fs.existsSync(W.tee) }
    },
    ok: ({ over, at, same, shown, quiet, then, lost, gone }, h) => {
      assert.equal(quiet.code, 0, quiet.err)
      if (h === 'hc') {
        assert.equal(over.code, 1, over.err)
        assert.match(over.err, /nothing was typed/)
        assert.match(over.err, /while attaching/)
        assert.equal(at, null)
        assert.ok(same)
        assert.match(shown.out, /---\(more\)---/)
        assert.equal(then, 'y')
        assert.equal(lost.code, 1, lost.err)
        assert.match(lost.err, /nothing was typed/)
        assert.ok(gone)
        assert.equal(typedInto(), 'y')
      } else { assert.equal(over.code, 0, over.err); assert.equal(lost.code, 0, lost.err) }
    } },
  { row: 'output that arrives while Enter is being attached stops it: nothing is sent, the state is as it was, the next read shows it, and a quiet session gets its Enter; the herdr TUI sends its key as it always did',
    run(h) {
      ready(); const before = fs.readFileSync(`${W.tee}.state.json`, 'utf8')
      const over = go(['enter', W.tee], { fail: h === 'hc' ? { 'hc attach': 'output' } : {} }), at = typedInto(), same = fs.readFileSync(`${W.tee}.state.json`, 'utf8') === before
      return { over, at, same, shown: go(['read', W.tee]), quiet: go(['enter', W.tee]), then: typedInto(), keys: count('herdr pane send-keys P2 enter') }
    },
    ok: ({ over, at, same, shown, quiet, then, keys }, h) => {
      assert.equal(quiet.code, 0, quiet.err)
      if (h === 'hc') {
        assert.equal(over.code, 1, over.err)
        assert.match(over.err, /nothing was sent/)
        assert.match(over.err, /then `enter` again/)
        assert.equal(at, null)
        assert.ok(same)
        assert.match(shown.out, /---\(more\)---/)
        assert.equal(then, '\r')
      } else { assert.equal(over.code, 0, over.err); assert.equal(keys, 2) }
    } },
  { row: 'a transcript whose pane is gone but whose terminal still runs (a parked pane) is refused and kept whole, and the sweep keeps its marker; a finished or removed terminal is gone, a failed look refuses; the herdr TUI has no park and reads the pane gone',
    run(h) {
      const T = h === 'hc' ? { ...TAG.hc, terminal: 't2', recorder: 'r' } : {}
      const set = (st) => { const m = model(); m.terminals.t2 = st; fs.writeFileSync(W.state, JSON.stringify(m)) }
      const open = (tee_ = W.tee, o) => { const r = go(['open', 'x', tee_, CONNECT], o); reap(); return r }
      fs.writeFileSync(W.tee, OLD); putState({ paneId: 'P2', tee: W.tee, label: 'x', owner: 'user', cursor: 0, ...T })
      if (h === 'hc') raw('herdr-app', ['do', 'terminal.park', '--terminal', 't2']); else raw('herdr', ['pane', 'close', 'P2'])
      const byState = open(), text1 = teeText()
      const mt = path.join(W.dir, 'marked.log'); plant('P1:PARK', { ...T, tee: mt }); fs.writeFileSync(mt, OLD)
      const byMarker = open(mt), text2 = fs.readFileSync(mt, 'utf8'), blind = open(mt, { fail: { 'hc get': 'transport' } })
      plant('P1:PARK', { ...T, tee: path.join(W.dir, 'parked.log') })
      const sweep = open(path.join(W.dir, 'other.log')), kept = Boolean(marker('P1:PARK'))
      // With hc unable to answer, the sweep keeps the marker too, and its own session opens all the same.
      const sweepBlind = open(path.join(W.dir, 'blind.log'), { fail: { 'hc get': 'transport' } }), keptBlind = Boolean(marker('P1:PARK'))
      const over = ['finished', 'removed', 'bare'].map((how, i) => {
        const t = path.join(W.dir, `over-${i}.log`); fs.writeFileSync(t, OLD)
        if (how === 'bare') set('live'); else set(how)
        // 'bare' names no terminal, so only its pane can be asked about.
        plant('P1:PARK', how === 'bare' ? { ...TAG[h], tee: t } : { ...T, tee: t })
        return { how, code: open(t).code, left: Boolean(marker('P1:PARK')) }
      })
      return { byState, text1, byMarker, text2, blind, sweep, kept, sweepBlind, keptBlind, over }
    },
    ok: (r, h) => {
      for (const o of r.over) { assert.equal(o.code, 0, o.how); assert.equal(o.left, false, o.how) }
      assert.equal(r.sweep.code, 0, r.sweep.err)
      if (h === 'hc') {
        for (const x of [r.byState, r.byMarker]) { assert.equal(x.code, 1, x.err); assert.match(x.err, /still running/); assert.match(x.err, /no pane shows it/) }
        assert.equal(r.text1, OLD)
        assert.equal(r.text2, OLD)
        assert.equal(r.blind.code, 1, r.blind.err)
        assert.match(r.blind.err, /could not be looked up/)
        assert.ok(r.kept)
        assert.equal(r.sweepBlind.code, 0, r.sweepBlind.err)
        assert.ok(r.keptBlind)
      } else {
        assert.equal(r.byState.code, 0, r.byState.err)
        assert.equal(r.byMarker.code, 0, r.byMarker.err)
        assert.ok(!r.kept)
      }
    } },
  { row: 'a split answered with no pane id is refused, recorded nowhere and names no tab that was never made: the herdr TUI reports it made, herdr-core says it may exist',
    run(h) { return go(['open', 'x', W.tee, CONNECT], { fail: { [CREATE[h].split]: 'noid' } }) },
    ok: (r, h) => {
      assert.equal(r.code, 1, r.err)
      assert.doesNotMatch(r.err, /tab null|undefined/)
      assert.equal(creates(), 1)
      assert.equal(readState_(), null)
      assert.equal(fs.readdirSync(W.md).length, 0)
      assert.match(r.err, h === 'hc' ? /may exist all the same/ : /was created and then the open failed \(the split was answered with no pane id\)/)
    } },
  { row: 'a text over 1000 bytes is refused on herdr-core with nothing typed, naming the limit; the herdr TUI types it',
    run() { ready(); return { long: go(['type', W.tee, 'y'.repeat(1001)]), at: typedInto() } },
    ok: ({ long, at }, h) => {
      if (h === 'hc') {
        assert.equal(long.code, 1, long.err)
        assert.match(long.err, /1000 bytes/)
        assert.match(long.err, /shorter pieces/)
        assert.equal(at, null)
        assert.equal(count('hc attach'), 0)
      } else { assert.equal(long.code, 0, long.err); assert.equal(at?.length, 1001) }
    } },
  { row: 'with no python3, herdr-core refuses to open, type or enter and names it, placing and sending nothing; the herdr TUI needs none',
    run() { ready(); const PATH = `${fakeBin}:${bare}`; const t = path.join(W.dir, 'p.log'); return { enter: go(['enter', W.tee], { PATH }), type: go(['type', W.tee, 'x'], { PATH }), open: go(['open', 'x', t, CONNECT], { PATH }) } },
    ok: ({ enter, type, open }, h) => {
      if (h === 'hc') {
        allRefuse([enter, type, open], /python3/)
        assert.equal(creates(), 0)
        assert.equal(typedInto(), null)
        assert.match(enter.err, /nothing was sent/)
      } else for (const r of [enter, type, open]) assert.equal(r.code, 0, r.err)
    } },
  { row: 'a pane whose recorder never empties the transcript is refused on herdr-core: the last session is not shown as this one\'s and no state is written; the herdr TUI empties it itself and opens',
    // `exec` off is a pane whose program never ran.
    run(h) {
      const m = model(); m.exec = false; fs.writeFileSync(W.state, JSON.stringify(m))
      fs.writeFileSync(W.tee, OLD); putState({ paneId: 'GONE', tee: W.tee, label: 'x', owner: 'user', cursor: 0, ...(h === 'hc' ? { ...TAG.hc, terminal: 't9', recorder: 'r' } : {}) })
      return go(['open', 'x', W.tee, CONNECT])
    },
    ok: (r, h) => {
      assert.ok(!r.out.includes('last session'), r.out)
      assert.ok(panes('T1')[1] && marker(panes('T1')[1].pane))
      if (h === 'hc') {
        assert.equal(r.code, 1, r.err)
        assert.match(r.err, /its recorder has not started/)
        assert.equal(readState_().paneId, 'GONE')
        assert.equal(teeText(), OLD)
      } else {
        assert.equal(r.code, 0, r.err)
        assert.equal(readState_().paneId, panes('T1')[1].pane)
        assert.equal(teeText(), '')
      }
    } },
  { row: 'open into a tab whose foreground names the recorder late returns once it does, and own, read, profile and type after it each exit 0; the herdr TUI looks up no recorder at open',
    run(h) {
      const lag = ['none', 'shell', 'shell']
      fresh(h, SIDE_CAP, h === 'hc' ? { lag } : {})
      const open = go(['open', 'late', W.tee, CONNECT]), looked = count(READ_REC[h]), left = model().lag?.length ?? 0
      const steps = [['own', W.tee, 'agent'], ['read', W.tee], ['profile', W.tee, 'x'.repeat(120)], ['type', W.tee, 'x']].map((a) => go(a))
      return { open, looked, left, steps }
    },
    ok: ({ open, looked, left, steps }, h) => {
      assert.equal(open.code, 0, open.err)
      assert.match(open.out, /overflow=tab/)
      assert.equal(left, 0)
      assert.equal(looked, h === 'hc' ? 4 : 0)
      for (const r of steps) assert.equal(r.code, 0, r.err)
    } },
  { row: 'open on a connection that ends at once, or whose recorder cannot be looked up, shows its output and writes its state within the bound; the herdr TUI does as it always did',
    run(h) {
      // Here the bound is the outcome under test, so each open's timeout is returned for an assertion rather than thrown.
      const t0 = Date.now(), one = (o) => { const r = go(['open', 'brief', W.tee, 'echo refused'], o, OPEN_BOUND_MS); return { r, s: readState_() } }
      fresh(h, 0, { recorderGone: true }); const ended = one({}); reap()
      fresh(h); const failed = one({ fail: { [READ_REC[h]]: 'transport' } }); reap()
      fresh(h); const empty = one({ fail: { [READ_REC[h]]: 'empty' } })
      return { all: [ended, failed, empty], ms: Date.now() - t0 }
    },
    ok: ({ all, ms }) => {
      assert.ok(ms < 55000, `${ms}ms`)
      for (const { r, s } of all) {
        assert.equal(r.timedOut, false, `open ran past ${OPEN_BOUND_MS}ms`)
        assert.equal(r.code, 0, r.err)
        assert.match(r.out, /refused/)
        assert.match(r.out, /owner=user/)
        assert.equal(s?.owner, 'user')
      }
    } },
  { row: 'a herdr-core record that names no terminal or no recorder is refused before any host call',
    run(h) { const bad = (over) => { ready(h === 'hc' ? over : { host: 'herdr-core', terminal: 't2', recorder: 'r', ...over }); return go(['type', W.tee, 'x']) }; return [bad({ terminal: '' }), bad({ recorder: undefined })] },
    ok: (rs) => {
      allRefuse(rs, /names no terminal or no recorder/)
      assert.equal(callsOf().length, 0)
    } },
]

test('the both-hosts table holds its 24 rows, and every per-host lookup names both hosts', () => {
  assert.equal(TABLE.length, 24)
  assert.deepStrictEqual(HOSTS, ['herdr', 'hc'])
  for (const t of [ENV, CREATE, LOOK, READ_REC, TYPE, ENTER, TAG, OTHER]) assert.deepStrictEqual(Object.keys(t), HOSTS)
})

for (const t of TABLE) {
  test(`${t.row} — in both hosts, each calling only its own`, () => {
    for (const h of HOSTS) {
      fresh(h)
      try {
        const r = t.run(h)
        t.ok(r, h)
        const bins = new Set(callsOf().map((c) => c.bin))
        if (h === 'hc') assert.ok(!bins.has('herdr'), [...bins].join(','))
        else { assert.ok(!bins.has('herdr-app'), [...bins].join(',')); assert.ok(!bins.has('hc'), [...bins].join(',')) }
      } finally { reap() }
    }
  })
}

// The python3 row's and the last rows' fixtures, and the fake's own answers the rows stand on, with no launcher.
test('the no-python3 PATH (the fake bin and the bare bin) really has no python3: its spawn fails ENOENT', () => {
  const r = spawnSync('python3', ['-V'], { env: { ...scrub(), PATH: `${fakeBin}:${bare}` }, timeout: 30000, killSignal: 'SIGKILL' })
  assert.equal(r.error?.code, 'ENOENT')
})

test('the fake really lists no pane GONE, answers herdr pane get GONE with exit 1, a transport-failed herdr-app status with exit 1 and an empty one as {}', () => {
  fresh('hc')
  assert.ok(!JSON.parse(raw('herdr-app', ['ls']).stdout).spaces[0].tabs.some((t) => t.terminals.some((x) => x.pane === 'GONE')))
  assert.equal(raw('herdr', ['pane', 'get', 'GONE']).status, 1)
  assert.equal(raw('herdr-app', ['status'], { 'herdr-app status': 'transport' }).status, 1)
  assert.equal(raw('herdr-app', ['status'], { 'herdr-app status': 'empty' }).stdout.trim(), '{}')
})

// This runs on the model the test above made, as old 1399 and 1405 ran on that one fresh('hc').
test("on that model, the fake's foreground for P2 running sh -c 'script r': script and sh, then with recorderGone zsh and /bin/zsh, in the herdr TUI and herdr-core; then, recorderGone deleted from the model that left and lag ['none', 'shell'] set, hc get t2 answers missing, then /bin/zsh, then sh", () => {
  const read = () => [JSON.parse(raw('herdr', ['pane', 'process-info', '--pane', 'P2']).stdout).result.process_info.foreground_processes[0].name, JSON.parse(raw('hc', ['get', 't2']).stdout).foreground.argv[0]]
  const m = model(); m.spaces[0].tabs[1].panes[0].argv = ['sh', '-c', 'script r']; fs.writeFileSync(W.state, JSON.stringify(m))
  const a = read(); m.recorderGone = true; fs.writeFileSync(W.state, JSON.stringify(m)); const b = read()
  assert.deepStrictEqual([a, b], [['script', 'sh'], ['zsh', '/bin/zsh']])
  const late = model(); delete late.recorderGone; late.lag = ['none', 'shell']; fs.writeFileSync(W.state, JSON.stringify(late))
  assert.deepStrictEqual([1, 2, 3].map(() => JSON.parse(raw('hc', ['get', 't2']).stdout).foreground?.argv[0] ?? null), [null, '/bin/zsh', 'sh'])
})

test("emptying a transcript with sh's ': >' really moves its modification time and leaves 0 bytes", () => {
  const order = fs.mkdtempSync(path.join(tmp, 'emptied-')), f = path.join(order, 't'); fs.writeFileSync(f, OLD)
  const mtime = fs.statSync(f, { bigint: true }).mtimeNs; sp('sh', ['-c', ': > "$1"', 'sh', f], { env: scrub() })
  assert.notEqual(fs.statSync(f, { bigint: true }).mtimeNs, mtime)
  assert.equal(fs.statSync(f).size, 0)
})
